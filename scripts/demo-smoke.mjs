import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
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

function startMockTelemetry(wsPort, extraArgs = []) {
  const proc = spawn(process.execPath, ['scripts/mock-telemetry-server.mjs', '--port', String(wsPort), ...extraArgs], {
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
      await page.waitForFunction(() => document.querySelectorAll('#face-layer .face-box').length > 0, null, {
        timeout: 2000
      }).catch(() => {});
      await page.waitForTimeout(200);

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
        const feedRect = document.querySelector('#feed').getBoundingClientRect();
        const chipHidden = getComputedStyle(document.querySelector('#simulated-chip')).display === 'none';
        const boxes = [...document.querySelectorAll('#face-layer .face-box')].map(b => b.getBoundingClientRect());
        let overlappingBoxes = 0;
        for (let i = 0; i < boxes.length; i++) {
          for (let j = i + 1; j < boxes.length; j++) {
            const a = boxes[i], b = boxes[j];
            if (a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top) overlappingBoxes++;
          }
        }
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
          isPresentation,
          feedW: Math.round(feedRect.width),
          feedH: Math.round(feedRect.height),
          chipHidden,
          boxCount: boxes.length,
          overlappingBoxes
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
      if (!check.chipHidden) vpIssues.push('simulated-chip should be hidden in live mode');
      if (check.boxCount === 0) vpIssues.push('expected face boxes from mock-telemetry-server in live mode');
      if (check.overlappingBoxes > 0) vpIssues.push(`overlapping face boxes: ${check.overlappingBoxes}`);
      if (errors.length > 0) vpIssues.push(`console errors: ${errors.join(' | ')}`);

      if (vpIssues.length > 0) {
        console.log(`FAIL ${label}: ${vpIssues.join('; ')}`);
        failures.push(`${label}: ${vpIssues.join('; ')}`);
      } else {
        console.log(`PASS ${label} [feed=${check.feedW}x${check.feedH}, boxes=${check.boxCount}]`);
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

  // Mock mode (no ?ws=): zero .face-box elements and "Simulated data" chip visible
  {
    const mockCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const mockPage = await mockCtx.newPage();
    await mockPage.goto(`http://127.0.0.1:${httpPort}/live-crowd-demo.html`, { waitUntil: 'domcontentloaded' });
    await mockPage.waitForTimeout(500);
    const mockCheck = await mockPage.evaluate(() => ({
      boxCount: document.querySelectorAll('#face-layer .face-box').length,
      chipVisible: getComputedStyle(document.querySelector('#simulated-chip')).display !== 'none',
      chipText: document.querySelector('#simulated-chip')?.textContent?.trim()
    }));
    if (mockCheck.boxCount !== 0 || !mockCheck.chipVisible || mockCheck.chipText !== 'Simulated data') {
      const msg = `mock mode check failed: ${JSON.stringify(mockCheck)}`;
      console.log(`FAIL mock mode: ${msg}`);
      failures.push(msg);
    } else {
      console.log('PASS mock mode: 0 face boxes, "Simulated data" chip visible');
    }
    await mockCtx.close();
  }

  // Camera check with fake media device (allow + stop) and denied context
  const camBrowser = await chromium.launch({
    headless: true,
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream']
  });
  try {
    for (const [vp, minPct] of [
      [{ width: 1920, height: 1080 }, 0.45],
      [{ width: 1280, height: 720 }, 0.40]
    ]) {
      const camCtx = await camBrowser.newContext({ viewport: vp, permissions: ['camera'] });
      const camPage = await camCtx.newPage();
      const camErrors = [];
      camPage.on('console', m => { if (m.type() === 'error') camErrors.push(m.text()); });
      camPage.on('pageerror', e => camErrors.push(e.message));
      await camPage.addInitScript(() => {
        window.__trackedMediaTracks = [];
        const orig = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
        navigator.mediaDevices.getUserMedia = async c => {
          const s = await orig(c);
          window.__trackedMediaTracks.push(...s.getTracks());
          return s;
        };
      });
      await camPage.goto(`http://127.0.0.1:${httpPort}/live-crowd-demo.html`, { waitUntil: 'domcontentloaded' });
      await camPage.click('#camera-button');
      await camPage.waitForFunction(() => {
        const v = document.querySelector('#camera');
        return v && v.srcObject && v.videoWidth > 0 && v.videoHeight > 0;
      }, null, { timeout: 5000 });
      await camPage.waitForTimeout(300);

      const camCheck = await camPage.evaluate(() => {
        const v = document.querySelector('#camera');
        const feed = document.querySelector('#feed').getBoundingClientRect();
        const vr = v.getBoundingClientRect();
        const style = getComputedStyle(v);
        return {
          objectFit: style.objectFit,
          mirrored: v.classList.contains('mirror'),
          videoW: v.videoWidth,
          videoH: v.videoHeight,
          elemW: Math.round(vr.width),
          elemH: Math.round(vr.height),
          feedW: Math.round(feed.width),
          feedH: Math.round(feed.height),
          boxCount: document.querySelectorAll('#face-layer .face-box').length,
          btnText: document.querySelector('#camera-button').textContent.trim()
        };
      });

      const shotPath = path.join(os.tmpdir(), `live-crowd-demo-cam-${vp.width}x${vp.height}.png`);
      await camPage.screenshot({ path: shotPath });

      // Stop camera check
      await camPage.click('#camera-button');
      await camPage.waitForTimeout(150);
      const stopCheck = await camPage.evaluate(() => ({
        btnText: document.querySelector('#camera-button').textContent.trim(),
        placeholderVisible: !document.querySelector('#feed-placeholder').classList.contains('hidden'),
        srcObjectCleared: document.querySelector('#camera').srcObject === null,
        allTracksEnded: window.__trackedMediaTracks.length > 0 && window.__trackedMediaTracks.every(t => t.readyState === 'ended')
      }));

      const issues = [];
      if (camCheck.objectFit !== 'contain') issues.push(`object-fit=${camCheck.objectFit}`);
      if (!camCheck.mirrored) issues.push('camera not mirrored');
      if (camCheck.btnText !== 'Stop camera') issues.push(`button="${camCheck.btnText}"`);
      if (camCheck.videoW <= 0 || camCheck.videoH <= 0) issues.push('missing video dimensions');
      if (camCheck.feedH < vp.height * minPct) issues.push(`#feed height ${camCheck.feedH} < ${minPct * 100}% of ${vp.height}`);
      if (camCheck.boxCount !== 0) issues.push(`expected 0 .face-box with camera on, got ${camCheck.boxCount}`);
      if (camErrors.length > 0) issues.push(`console errors: ${camErrors.join(' | ')}`);
      if (stopCheck.btnText !== 'Enable camera' || !stopCheck.placeholderVisible || !stopCheck.srcObjectCleared || !stopCheck.allTracksEnded) {
        issues.push(`stop camera failed: ${JSON.stringify(stopCheck)}`);
      }

      if (issues.length > 0) {
        console.log(`FAIL camera ${vp.width}x${vp.height}: ${issues.join('; ')}`);
        failures.push(`camera ${vp.width}x${vp.height}: ${issues.join('; ')}`);
      } else {
        console.log(`PASS camera ${vp.width}x${vp.height} [feed=${camCheck.feedW}x${camCheck.feedH} (${((camCheck.feedH / vp.height) * 100).toFixed(1)}%), video=${camCheck.videoW}x${camCheck.videoH}, tracksEnded=true]`);
      }
      await camCtx.close();
    }

    // Denied camera context
    const denyCtx = await camBrowser.newContext({ viewport: { width: 1440, height: 900 }, permissions: [] });
    const denyPage = await denyCtx.newPage();
    await denyPage.addInitScript(() => {
      navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('Permission denied', 'NotAllowedError'));
    });
    await denyPage.goto(`http://127.0.0.1:${httpPort}/live-crowd-demo.html`, { waitUntil: 'domcontentloaded' });
    await denyPage.click('#camera-button');
    await denyPage.waitForTimeout(300);
    const focusBefore = await denyPage.textContent('#focus-value');
    await denyPage.waitForTimeout(450);
    const denyCheck = await denyPage.evaluate(() => ({
      detail: document.querySelector('#feed-detail').textContent.trim(),
      btnDisabled: document.querySelector('#camera-button').disabled,
      btnText: document.querySelector('#camera-button').textContent.trim(),
      focusAfter: document.querySelector('#focus-value').textContent.trim()
    }));
    if (!denyCheck.detail.includes('NotAllowedError') || denyCheck.btnDisabled || denyCheck.btnText !== 'Enable camera' || !/^\d+%$/.test(denyCheck.focusAfter)) {
      const msg = `camera deny failed: ${JSON.stringify({ focusBefore, ...denyCheck })}`;
      console.log(`FAIL camera deny: ${msg}`);
      failures.push(msg);
    } else {
      console.log(`PASS camera deny: detail="${denyCheck.detail}", mock still updating (${denyCheck.focusAfter})`);
    }
    await denyCtx.close();
  } finally {
    await camBrowser.close();
  }

  // Offline check: serve public/ locally, block all non-localhost requests
  {
    const { server: pubServer, port: pubPort } = await startStaticServer(path.resolve('public'));
    try {
      const offCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const offPage = await offCtx.newPage();
      const blocked = [];
      const offErrors = [];
      await offPage.route('**/*', route => {
        const u = route.request().url();
        if (u.startsWith(`http://127.0.0.1:${pubPort}`) || u.startsWith(`http://localhost:${pubPort}`) || u.startsWith('data:') || u.startsWith('blob:')) {
          route.continue();
        } else {
          blocked.push(u);
          route.abort();
        }
      });
      offPage.on('console', m => { if (m.type() === 'error') offErrors.push(m.text()); });
      offPage.on('pageerror', e => offErrors.push(e.message));
      await offPage.goto(`http://127.0.0.1:${pubPort}/live-crowd-demo.html`, { waitUntil: 'networkidle' });
      const offCheck = await offPage.evaluate(() => ({
        headerDisplay: getComputedStyle(document.querySelector('header')).display,
        btnRadius: getComputedStyle(document.querySelector('#presentation-button')).borderRadius,
        fontFamily: getComputedStyle(document.body).fontFamily
      }));
      if (blocked.length > 0 || offErrors.length > 0 || offCheck.headerDisplay !== 'flex' || offCheck.btnRadius !== '9999px' || !offCheck.fontFamily.includes('sans-serif')) {
        const msg = `offline check failed: blocked=${JSON.stringify(blocked)}, errors=${JSON.stringify(offErrors)}, styles=${JSON.stringify(offCheck)}`;
        console.log(`FAIL offline: ${msg}`);
        failures.push(msg);
      } else {
        console.log(`PASS offline: 0 external requests, 0 console errors, tailwind.css applied, font="${offCheck.fontFamily}"`);
      }
      await offCtx.close();
    } finally {
      pubServer.close();
    }
  }

  // Telemetry robustness cases via mock-telemetry-server
  const telemetryCases = [
    { name: 'omit-faces-and-event', args: ['--omit-faces', '--omit-event'], expectedFaces: 0 },
    { name: 'unit-range-0-1', args: ['--unit-range'], expectedFaces: 12 },
    { name: 'unknown-room-state', args: ['--unknown-state'], expectedFaces: 12 },
    { name: 'ts-in-seconds', args: ['--ts-seconds'], expectedFaces: 12 },
    { name: '32-faces', args: ['--faces-count', '32'], expectedFaces: 32 },
    { name: '0-faces', args: ['--empty-faces'], expectedFaces: 0 }
  ];
  for (let idx = 0; idx < telemetryCases.length; idx++) {
    const tc = telemetryCases[idx];
    const pPort = 8794 + idx;
    const pProc = await startMockTelemetry(pPort, tc.args);
    try {
      const tCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const tPage = await tCtx.newPage();
      const tErrors = [];
      tPage.on('console', m => { if (m.type() === 'error') tErrors.push(m.text()); });
      tPage.on('pageerror', e => tErrors.push(e.message));
      await tPage.goto(`http://127.0.0.1:${httpPort}/live-crowd-demo.html?ws=ws://127.0.0.1:${pPort}`, { waitUntil: 'domcontentloaded' });
      await tPage.waitForFunction(() => document.querySelector('#mode-pill')?.textContent === 'Live', null, { timeout: 5000 });
      await tPage.waitForTimeout(450);
      const res = await tPage.evaluate(() => ({
        focus: document.querySelector('#focus-value').textContent.trim(),
        exc: document.querySelector('#excitement-value').textContent.trim(),
        state: document.querySelector('#state-badge').textContent.trim(),
        faces: Number(document.querySelector('#face-count').textContent.trim())
      }));
      const ok = !tErrors.length && /^\d+%$/.test(res.focus) && /^\d+%$/.test(res.exc) && res.state && !res.state.includes('NaN') && res.faces === tc.expectedFaces;
      if (!ok) {
        const msg = `telemetry ${tc.name} failed: ${JSON.stringify({ ...res, tErrors })}`;
        console.log(`FAIL ${msg}`);
        failures.push(msg);
      } else {
        console.log(`PASS telemetry ${tc.name}: focus=${res.focus}, exc=${res.exc}, state=${res.state}, faces=${res.faces}`);
      }
      await tCtx.close();
    } finally {
      pProc.kill();
    }
  }

  // Shortcuts F, R, M and projector readability at 1920x1080 and 1440x900
  fs.mkdirSync(path.resolve('docs/qa'), { recursive: true });
  for (const vp of [{ width: 1920, height: 1080 }, { width: 1440, height: 900 }]) {
    const sCtx = await browser.newContext({ viewport: vp });
    const sPage = await sCtx.newPage();
    // Test M disabled in ?ws= mode
    await sPage.goto(`http://127.0.0.1:${httpPort}/live-crowd-demo.html?ws=ws://127.0.0.1:8799`, { waitUntil: 'domcontentloaded' });
    const mBeforeWs = await sPage.textContent('#mock-toggle');
    await sPage.keyboard.press('m');
    const mAfterWs = await sPage.textContent('#mock-toggle');
    const mHiddenWs = await sPage.evaluate(() => getComputedStyle(document.querySelector('#mock-toggle')).display === 'none');
    if (!mHiddenWs || mBeforeWs !== mAfterWs) {
      failures.push(`shortcut M should be disabled in ?ws= mode at ${vp.width}x${vp.height}`);
    }

    // Test M, R, F in mock mode + font sizes in presentation mode
    await sPage.goto(`http://127.0.0.1:${httpPort}/live-crowd-demo.html`, { waitUntil: 'domcontentloaded' });
    await sPage.keyboard.press('m');
    const mOff = await sPage.textContent('#mock-toggle');
    await sPage.keyboard.press('m');
    const mOn = await sPage.textContent('#mock-toggle');
    if (mOff !== 'Mock stream: Off' || mOn !== 'Mock stream: On') {
      failures.push(`shortcut M toggle failed at ${vp.width}x${vp.height}: ${mOff} / ${mOn}`);
    }

    await sPage.keyboard.press('r');
    await sPage.waitForFunction(() => document.querySelector('#mode-pill')?.textContent === 'Replay', null, { timeout: 3000 });
    await sPage.keyboard.press('r');
    await sPage.waitForFunction(() => document.querySelector('#mode-pill')?.textContent === 'Mock', null, { timeout: 3000 });

    await sPage.keyboard.press('f');
    await sPage.waitForFunction(() => document.body.classList.contains('presentation'), null, { timeout: 2000 });
    await sPage.waitForTimeout(200);
    await sPage.screenshot({ path: path.resolve(`docs/qa/presentation-${vp.width}x${vp.height}.png`) });

    const fontAudit = await sPage.evaluate(() => {
      const small = [];
      let minPx = Infinity;
      for (const el of document.querySelectorAll('body *')) {
        const st = getComputedStyle(el);
        if (st.display === 'none' || st.visibility === 'hidden' || st.opacity === '0') continue;
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        const directText = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim().length > 0);
        if (!directText) continue;
        const px = parseFloat(st.fontSize);
        if (px < minPx) minPx = px;
        if (px < 12) small.push({ id: el.id || el.tagName.toLowerCase(), px, text: el.textContent.trim().slice(0, 40) });
      }
      return { minPx, small };
    });
    console.log(`PASS shortcuts & presentation ${vp.width}x${vp.height}: minFont=${fontAudit.minPx}px, under12px=${JSON.stringify(fontAudit.small)}`);
    await sCtx.close();
  }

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
