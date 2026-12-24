import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright';

const args = process.argv.slice(2);
const option = name => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};

const minutes = Number(option('--minutes') || 30);
const dropEvery = Number(option('--drop-every') || 0);
// --real: drive the page through the REAL path (sample sender -> UDP -> bridge -> WebSocket) instead of the mock server.
// --presentation: press F (projector mode). --no-gc: do not force garbage collection before each heap reading.
const real = args.includes('--real');
const presentation = args.includes('--presentation');
const forceGc = !args.includes('--no-gc');
const outOption = option('--out');
const intervalMs = 10_000;
const distDir = path.resolve('dist');

if (!fs.existsSync(distDir)) {
  console.error('dist/ not found. Run npm run build first.');
  process.exit(1);
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.pdf': 'application/pdf'
};

function startStaticServer(rootDir) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const urlPath = (req.url || '/').split('?')[0];
      const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
      const filePath = path.resolve(rootDir, rel);
      if (!filePath.startsWith(rootDir + path.sep) && filePath !== rootDir) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        res.writeHead(404);
        res.end('Not Found');
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      fs.createReadStream(filePath).pipe(res);
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      resolve({ server, port: server.address().port });
    });
  });
}

function startMockTelemetry(wsPort, dropAfterSec) {
  const cmdArgs = ['scripts/mock-telemetry-server.mjs', '--port', String(wsPort)];
  if (dropAfterSec > 0) cmdArgs.push('--drop-after', String(dropAfterSec));
  const proc = spawn(process.execPath, cmdArgs, { stdio: ['ignore', 'pipe', 'pipe'] });
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Mock telemetry server startup timeout')), 10_000);
    proc.stdout.on('data', chunk => {
      if (chunk.toString().includes('listening')) {
        clearTimeout(timer);
        resolve(proc);
      }
    });
    proc.stderr.on('data', chunk => {
      process.stderr.write(`[mock-ws] ${chunk}`);
    });
    proc.on('exit', code => {
      clearTimeout(timer);
      if (code !== null && code !== 0) reject(new Error(`Mock telemetry exited with ${code}`));
    });
  });
}

function startProc(script, procArgs, readyText) {
  const proc = spawn(process.execPath, [script, ...procArgs], { stdio: ['ignore', 'pipe', 'pipe'] });
  proc.stderr.on('data', chunk => process.stderr.write(`[${path.basename(script)}] ${chunk}`));
  if (!readyText) return Promise.resolve(proc);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${script} startup timeout`)), 10_000);
    proc.stdout.on('data', chunk => { if (chunk.toString().includes(readyText)) { clearTimeout(timer); resolve(proc); } });
    proc.on('exit', code => { clearTimeout(timer); if (code) reject(new Error(`${script} exited with ${code}`)); });
  });
}

function hasSteadyGrowth(values) {
  if (values.length < 4) return false;
  const first = values[0];
  const last = values[values.length - 1];
  let increases = 0;
  let decreases = 0;
  for (let i = 1; i < values.length; i++) {
    if (values[i] > values[i - 1]) increases++;
    else if (values[i] < values[i - 1]) decreases++;
  }
  const netGrowth = last - first;
  const pctGrowth = first > 0 ? (netGrowth / first) * 100 : (netGrowth > 0 ? 100 : 0);
  return netGrowth > 5 && pctGrowth > 15 && increases > decreases * 2;
}

const wsPort = 8791;
const { server: httpServer, port: httpPort } = await startStaticServer(distDir);
const UDP_PORT = 5109;
let mockProc = null, bridgeProc = null, senderProc = null, dropTimer = null;
if (real) {
  bridgeProc = await startProc('scripts/udp-ws-bridge.mjs', ['--udp-port', String(UDP_PORT), '--ws-port', String(wsPort)], 'Bridge ready');
  senderProc = await startProc('scripts/send-sample-udp.mjs', ['--port', String(UDP_PORT), '--faces', '27'], null);
  if (dropEvery > 0) {
    // stream outage: the engine stops for 6 s every N seconds, then comes back
    dropTimer = setInterval(async () => {
      try { senderProc.kill(); await new Promise(r => setTimeout(r, 6000)); senderProc = await startProc('scripts/send-sample-udp.mjs', ['--port', String(UDP_PORT), '--faces', '27'], null); } catch (e) { console.error('drop cycle failed:', e.message); }
    }, dropEvery * 1000);
  }
} else {
  mockProc = await startMockTelemetry(wsPort, dropEvery);
}
let recoveries = 0;
let browser;

try {
  browser = await chromium.launch({
    headless: true,
    args: ['--enable-precise-memory-info', '--js-flags=--expose-gc']
  });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addInitScript(() => {
    const timeouts = new Set();
    const intervals = new Set();
    let openSockets = 0;
    let totalMessages = 0;

    const origSetTimeout = window.setTimeout.bind(window);
    const origClearTimeout = window.clearTimeout.bind(window);
    const origSetInterval = window.setInterval.bind(window);
    const origClearInterval = window.clearInterval.bind(window);

    window.setTimeout = (fn, delay, ...rest) => {
      let id;
      const wrapped = (...a) => {
        timeouts.delete(id);
        if (typeof fn === 'function') return fn(...a);
      };
      id = origSetTimeout(wrapped, delay, ...rest);
      timeouts.add(id);
      return id;
    };
    window.clearTimeout = id => {
      timeouts.delete(id);
      return origClearTimeout(id);
    };
    window.setInterval = (fn, delay, ...rest) => {
      const id = origSetInterval(fn, delay, ...rest);
      intervals.add(id);
      return id;
    };
    window.clearInterval = id => {
      intervals.delete(id);
      return origClearInterval(id);
    };

    const OrigWS = window.WebSocket;
    window.WebSocket = function (...wsArgs) {
      const ws = new OrigWS(...wsArgs);
      openSockets++;
      let closed = false;
      const dec = () => {
        if (!closed) {
          closed = true;
          openSockets = Math.max(0, openSockets - 1);
        }
      };
      ws.addEventListener('close', dec);
      ws.addEventListener('error', dec);
      ws.addEventListener('message', () => { totalMessages++; });
      return ws;
    };
    window.WebSocket.prototype = OrigWS.prototype;
    window.WebSocket.CONNECTING = OrigWS.CONNECTING;
    window.WebSocket.OPEN = OrigWS.OPEN;
    window.WebSocket.CLOSING = OrigWS.CLOSING;
    window.WebSocket.CLOSED = OrigWS.CLOSED;

    window.__soakMetrics = () => ({
      usedHeap: performance.memory ? performance.memory.usedJSHeapSize : null,
      totalHeap: performance.memory ? performance.memory.totalJSHeapSize : null,
      domNodes: document.getElementsByTagName('*').length,
      activeTimeouts: timeouts.size,
      activeIntervals: intervals.size,
      activeTimers: timeouts.size + intervals.size,
      openWebSockets: openSockets,
      totalMessages
    });
  });

  const page = await context.newPage();
  const consoleErrors = [];
  const missingAssets = new Set();
  page.on('response', res => { if (res.status() === 404) missingAssets.add(new URL(res.url()).pathname); });
  page.on('console', msg => {
    // the generic "Failed to load resource ... 404" line has no URL; the response handler above records which file it was
    if (msg.type() === 'error' && /status of 404/.test(msg.text())) return;
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', err => {
    consoleErrors.push(`pageerror: ${err.message}`);
  });

  const targetUrl = `http://127.0.0.1:${httpPort}/live-crowd-demo.html?ws=ws://127.0.0.1:${wsPort}`;
  await page.goto(targetUrl, { waitUntil: 'domcontentloaded' });
  if (presentation) { await page.waitForTimeout(500); await page.keyboard.press('f'); }

  const totalSamples = Math.max(1, Math.round((minutes * 60_000) / intervalMs));
  const samples = [];
  let prevMessages = 0;
  let prevTime = Date.now();

  for (let i = 1; i <= totalSamples; i++) {
    await new Promise(r => setTimeout(r, intervalMs));
    const now = Date.now();
    // an operator would click "switch to live" after an outage: do the same, and count it
    const switched = await page.evaluate(() => { const b = document.querySelector('#switch-live'); const prompt = document.querySelector('#recovery-prompt'); if (b && prompt && !prompt.classList.contains('hidden')) { b.click(); return true; } return false; });
    if (switched) recoveries++;
    const raw = await page.evaluate(() => window.__soakMetrics());
    if (forceGc) await page.evaluate(() => { if (typeof gc === 'function') { gc(); gc(); } });
    const m = await page.evaluate(() => window.__soakMetrics());
    const dtSec = Math.max(0.001, (now - prevTime) / 1000);
    const pps = Number(((m.totalMessages - prevMessages) / dtSec).toFixed(2));
    prevMessages = m.totalMessages;
    prevTime = now;

    const row = {
      tSec: i * (intervalMs / 1000),
      heapMB: m.usedHeap !== null ? Number((m.usedHeap / 1024 / 1024).toFixed(2)) : null,
      rawHeapMB: raw.usedHeap !== null ? Number((raw.usedHeap / 1024 / 1024).toFixed(2)) : null,
      domNodes: m.domNodes,
      activeTimers: m.activeTimers,
      openWS: m.openWebSockets,
      pps,
      errors: consoleErrors.length
    };
    samples.push(row);
    console.log(
      `[soak ${row.tSec}s] heap=${row.heapMB}MB (raw ${row.rawHeapMB}MB) dom=${row.domNodes} timers=${row.activeTimers} ws=${row.openWS} pps=${row.pps} errors=${row.errors}`
    );
  }

  // Warm-up: skip first 30s (3 samples) when enough samples exist
  const warmupCount = samples.length > 6 ? 3 : Math.min(1, samples.length - 1);
  const postWarmup = samples.slice(warmupCount);
  const baselineHeap = postWarmup[0]?.heapMB ?? 0;
  const finalHeap = postWarmup[postWarmup.length - 1]?.heapMB ?? 0;
  const maxHeap = Math.max(...postWarmup.map(s => s.heapMB ?? 0));
  const heapGrowthPct = baselineHeap > 0 ? Number((((finalHeap - baselineHeap) / baselineHeap) * 100).toFixed(2)) : 0;
  const domSteadyGrowth = hasSteadyGrowth(postWarmup.map(s => s.domNodes));
  const timerSteadyGrowth = hasSteadyGrowth(postWarmup.map(s => s.activeTimers));

  const failures = [];
  if (heapGrowthPct > 20) failures.push(`Heap grew ${heapGrowthPct}% after warm-up (limit 20%)`);
  if (domSteadyGrowth) failures.push('DOM node count grew steadily after warm-up');
  if (timerSteadyGrowth) failures.push('Active timer/interval count grew steadily after warm-up');
  // a 404 is only acceptable for the optional, gitignored C07 replay assets (replay falls back to the built-in sample)
  const unexpected404 = [...missingAssets].filter(u => !/\/assets\/(c07|C07)/i.test(u));
  if (unexpected404.length) failures.push(`Unexpected 404s: ${unexpected404.join(', ')}`);
  if (consoleErrors.length > 0) failures.push(`Console/page errors detected: ${consoleErrors.length}`);

  const dateStr = new Date().toISOString().slice(0, 10);
  const reportPath = outOption ? path.resolve(outOption) : path.resolve('docs', `soak-report-${dateStr}.md`);
  const md = [
    `# Soak Test Report (${dateStr})`,
    '',
    `- **Duration:** ${minutes} minute(s) (${samples.length} samples @ 10 s)`,
    `- **Drop interval:** ${dropEvery > 0 ? `${dropEvery} s` : 'None'}`,
    `- **URL:** \`${targetUrl}\``,
    `- **Source:** ${real ? 'real path: sample sender -> UDP -> udp-ws-bridge -> WebSocket (live_av_fused_v2, 27 faces)' : 'mock telemetry server'}`,
    `- **Presentation mode:** ${presentation ? 'yes (F)' : 'no'}`,
    `- **Heap reading:** ${forceGc ? 'after forced garbage collection (raw reading also logged)' : 'raw, no forced garbage collection'}`,
    `- **Optional files not found (404, expected when C07 assets are absent):** ${[...missingAssets].join(', ') || 'none'}`,
    `- **Stream outages recovered by "switch to live":** ${recoveries}`,
    `- **Machine:** ${process.platform} ${process.arch}, Node ${process.version}, headless Chromium (${browser.version()})`,
    `- **Result:** ${failures.length === 0 ? 'PASS' : 'FAIL'}`,
    `- **Warm-up baseline (sample #${warmupCount + 1}):** ${baselineHeap} MB`,
    `- **Final heap:** ${finalHeap} MB (${heapGrowthPct >= 0 ? '+' : ''}${heapGrowthPct}% vs warm-up)`,
    `- **Peak post-warmup heap:** ${maxHeap} MB`,
    `- **DOM steady growth:** ${domSteadyGrowth}`,
    `- **Timer steady growth:** ${timerSteadyGrowth}`,
    `- **Console/page errors:** ${consoleErrors.length}`,
    '',
    ...(failures.length ? ['## Failures', ...failures.map(f => `- ${f}`), ''] : []),
    ...(consoleErrors.length ? ['## Console Errors', ...consoleErrors.map(e => `- \`${e}\``), ''] : []),
    '## Samples',
    '',
    '| Time (s) | JS Heap after GC (MB) | Raw heap (MB) | DOM Nodes | Active Timers | Open WS | Packets/s | Errors |',
    '|---:|---:|---:|---:|---:|---:|---:|---:|',
    ...samples.map(s => `| ${s.tSec} | ${s.heapMB ?? 'n/a'} | ${s.rawHeapMB ?? 'n/a'} | ${s.domNodes} | ${s.activeTimers} | ${s.openWS} | ${s.pps} | ${s.errors} |`)
  ].join('\n');

  fs.mkdirSync(path.dirname(reportPath), { recursive: true });
  fs.writeFileSync(reportPath, md + '\n', 'utf8');
  console.log(`Wrote soak report to ${path.relative(process.cwd(), reportPath)}`);

  if (failures.length > 0) {
    console.error('SOAK TEST FAILED:', failures.join('; '));
    process.exitCode = 1;
  } else {
    console.log('SOAK TEST PASSED');
  }
} finally {
  if (dropTimer) clearInterval(dropTimer);
  if (browser) await browser.close();
  for (const proc of [mockProc, bridgeProc, senderProc]) { if (proc) proc.kill(); }
  httpServer.close();
}
