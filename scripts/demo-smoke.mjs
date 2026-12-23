import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright';

const distDir = path.resolve('dist');
if (!fs.existsSync(distDir)) {
  console.error('dist/ not found. Run npm run build first.');
  process.exit(1);
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm'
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
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

function startMockTelemetry(wsPort) {
  const proc = spawn(process.execPath, ['scripts/mock-telemetry-server.mjs', '--port', String(wsPort)], {
    stdio: ['ignore', 'pipe', 'pipe']
  });
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Mock telemetry startup timeout')), 10_000);
    proc.stdout.on('data', chunk => {
      if (chunk.toString().includes('listening')) {
        clearTimeout(timer);
        resolve(proc);
      }
    });
    proc.on('exit', code => {
      clearTimeout(timer);
      if (code !== null && code !== 0) reject(new Error(`Mock telemetry exited with ${code}`));
    });
  });
}

const VIEWPORTS = [
  { width: 1920, height: 1080 },
  { width: 1440, height: 900 },
  { width: 1366, height: 768 },
  { width: 1280, height: 720 }
];

const wsPort = 8792;
const { server: httpServer, port: httpPort } = await startStaticServer(distDir);
let mockProc = await startMockTelemetry(wsPort);
let browser;
const failures = [];

try {
  browser = await chromium.launch({ headless: true });

  for (const vp of VIEWPORTS) {
    for (const presentation of [false, true]) {
      const label = `${vp.width}x${vp.height} (${presentation ? 'presentation' : 'normal'})`;
      const context = await browser.newContext({ viewport: vp });
      const page = await context.newPage();
      const errors = [];
      page.on('console', m => {
        if (m.type() === 'error') errors.push(m.text());
      });
      page.on('pageerror', e => errors.push(`pageerror: ${e.message}`));

      await page.goto(`http://127.0.0.1:${httpPort}/live-crowd-demo.html?ws=ws://127.0.0.1:${wsPort}`, {
        waitUntil: 'domcontentloaded'
      });
      await page.waitForFunction(() => document.querySelector('#mode-pill')?.textContent === 'Live', null, {
        timeout: 5000
      });
      await page.waitForTimeout(300);

      if (presentation) {
        await page.keyboard.press('f');
        await page.waitForFunction(() => document.body.classList.contains('presentation'), null, {
          timeout: 2000
        }).catch(() => {});
        await page.waitForTimeout(100);
      }

      const check = await page.evaluate(() => {
        const doc = document.documentElement;
        const scrollX = doc.scrollWidth > window.innerWidth;
        const scrollY = doc.scrollHeight > window.innerHeight;
        const clippedPanels = [];
        for (const el of document.querySelectorAll('.panel')) {
          const style = getComputedStyle(el);
          if (style.display === 'none' || style.visibility === 'hidden') continue;
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) continue;
          if (r.left < -1 || r.top < -1 || r.right > window.innerWidth + 1 || r.bottom > window.innerHeight + 1) {
            clippedPanels.push({ id: el.id || el.className, rect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom } });
          }
        }
        const focusTransition = getComputedStyle(document.querySelector('#focus-bar')).transitionDuration;
        const excTransition = getComputedStyle(document.querySelector('#excitement-bar')).transitionDuration;
        const compliance = document.querySelector('#compliance-note');
        const compRect = compliance.getBoundingClientRect();
        const compStyle = getComputedStyle(compliance);
        const complianceVisible =
          compStyle.display !== 'none' &&
          compStyle.visibility !== 'hidden' &&
          compRect.width > 0 &&
          compRect.height > 0 &&
          compRect.bottom <= window.innerHeight + 1 &&
          compRect.right <= window.innerWidth + 1;
        const debugHidden = getComputedStyle(document.querySelector('#debug-controls')).display === 'none';
        const isPresentation = document.body.classList.contains('presentation');
        return {
          scrollX,
          scrollY,
          scrollW: doc.scrollWidth,
          innerW: window.innerWidth,
          scrollH: doc.scrollHeight,
          innerH: window.innerHeight,
          clippedPanels,
          focusTransition,
          excTransition,
          complianceVisible,
          debugHidden,
          isPresentation
        };
      });

      const vpIssues = [];
      if (check.scrollX || check.scrollY) {
        vpIssues.push(`page scroll (${check.scrollW}x${check.scrollH} > ${check.innerW}x${check.innerH})`);
      }
      if (check.clippedPanels.length > 0) {
        vpIssues.push(`clipped panels: ${JSON.stringify(check.clippedPanels)}`);
      }
      if (parseFloat(check.focusTransition) <= 0 || parseFloat(check.excTransition) <= 0) {
        vpIssues.push(`missing gauge CSS transition (focus=${check.focusTransition}, exc=${check.excTransition})`);
      }
      if (!check.complianceVisible) vpIssues.push('compliance line not visible');
      if (presentation && (!check.isPresentation || !check.debugHidden)) {
        vpIssues.push(`presentation mode debug controls not hidden (isPresentation=${check.isPresentation}, debugHidden=${check.debugHidden})`);
      }
      if (errors.length > 0) vpIssues.push(`console errors: ${errors.join(' | ')}`);

      if (vpIssues.length > 0) {
        console.log(`FAIL ${label}: ${vpIssues.join('; ')}`);
        failures.push(`${label}: ${vpIssues.join('; ')}`);
      } else {
        console.log(`PASS ${label}`);
      }
      await context.close();
    }
  }

  // Test replay fallback within 5s when socket server is stopped
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await page.goto(`http://127.0.0.1:${httpPort}/live-crowd-demo.html?ws=ws://127.0.0.1:${wsPort}`, {
    waitUntil: 'domcontentloaded'
  });
  await page.waitForFunction(() => document.querySelector('#mode-pill')?.textContent === 'Live', null, {
    timeout: 5000
  });
  const t0 = Date.now();
  mockProc.kill();
  mockProc = null;
  try {
    await page.waitForFunction(() => document.querySelector('#mode-pill')?.textContent === 'Replay', null, {
      timeout: 5000
    });
    const elapsedMs = Date.now() - t0;
    console.log(`PASS replay fallback: switched to Replay in ${elapsedMs} ms`);
  } catch {
    const mode = await page.textContent('#mode-pill');
    const msg = `replay fallback did not switch to Replay within 5000 ms (mode=${mode})`;
    console.log(`FAIL replay fallback: ${msg}`);
    failures.push(msg);
  }
  await context.close();

  if (failures.length > 0) {
    console.error('DEMO SMOKE TEST FAILED');
    process.exitCode = 1;
  } else {
    console.log('DEMO SMOKE TEST PASSED');
  }
} finally {
  if (browser) await browser.close();
  if (mockProc) mockProc.kill();
  httpServer.close();
}
