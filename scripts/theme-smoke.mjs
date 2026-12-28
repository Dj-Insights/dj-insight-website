// Checks the light/dark switch on every public page: default from system setting, saved choice, toggle, persistence,
// dark backgrounds, and no horizontal scroll on a phone. Run after "npm run build".
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright';

const dist = path.resolve('dist');
if (!fs.existsSync(dist)) { console.error('dist/ not found. Run npm run build first.'); process.exit(1); }
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
const server = http.createServer((req, res) => {
  const rel = (req.url || '/').split('?')[0].replace(/^\/+/, '') || 'index.html';
  const f = path.resolve(dist, rel);
  if (!f.startsWith(dist) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end('nf'); return; }
  res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/`;
const PAGES = ['legacy.html', 'demo.html', 'product.html', 'use-cases.html', 'case-studies.html', 'partners.html', 'trust.html', 'about.html', 'members.html', 'replay-studio.html'];
let failed = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  ' + extra}`); if (!ok) failed++; };
const lum = rgb => { const [r, g, b] = rgb.match(/\d+(\.\d+)?/g).map(Number).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
const browser = await chromium.launch();
async function open(scheme, saved, vp = { width: 1280, height: 800 }) {
  const ctx = await browser.newContext({ colorScheme: scheme, viewport: vp });
  if (saved) await ctx.addInitScript(v => { try { localStorage.setItem('dj-theme', v); } catch (e) {} }, saved);
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', e => errs.push(String(e)));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(m.text()); });
  return { ctx, page, errs };
}
const theme = p => p.evaluate(() => document.documentElement.getAttribute('data-theme'));
const skipIntro = async p => { const s = await p.$('#openingSkip'); if (s && await s.isVisible()) { await s.click(); await p.waitForTimeout(1300); } };

for (const [scheme, expect] of [['light', 'light'], ['dark', 'dark']]) {
  const { ctx, page } = await open(scheme, null);
  await page.goto(base + 'product.html');
  check(`system ${scheme} -> ${expect} by default`, (await theme(page)) === expect);
  await ctx.close();
}
{ const { ctx, page } = await open('dark', 'light'); await page.goto(base + 'trust.html'); check('saved light beats system dark', (await theme(page)) === 'light'); await ctx.close(); }

for (const name of PAGES) {
  const { ctx, page, errs } = await open('light', null);
  await page.goto(base + name); await page.waitForTimeout(400); await skipIntro(page);
  const btn = page.locator('[data-theme-toggle]').first();
  check(`${name}: toggle present`, await btn.count() === 1);
  await btn.click();
  check(`${name}: click -> dark`, (await theme(page)) === 'dark');
  check(`${name}: aria-pressed true`, (await btn.getAttribute('aria-pressed')) === 'true');
  check(`${name}: choice saved`, (await page.evaluate(() => localStorage.getItem('dj-theme'))) === 'dark');
  await page.waitForTimeout(450); // colours fade in over 0.25 s
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const htmlBg = await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
  check(`${name}: dark page background is dark`, lum(bg.startsWith('rgba(0, 0, 0, 0)') ? htmlBg : bg) < .06, `${bg} / ${htmlBg}`);
  await page.reload(); await page.waitForTimeout(300);
  check(`${name}: dark survives reload`, (await theme(page)) === 'dark');
  await page.locator('[data-theme-toggle]').first().click();
  check(`${name}: click -> light again`, (await theme(page)) === 'light');
  check(`${name}: no console errors`, errs.length === 0, errs.slice(0, 2).join(' | '));
  await ctx.close();
}
{ // theme carries from one page to the next
  const { ctx, page } = await open('light', 'dark'); await page.goto(base + 'product.html'); await page.click('nav[aria-label="Primary"] a[href="trust.html"]'); await page.waitForURL('**/trust.html');
  check('dark carries to the next page', (await theme(page)) === 'dark'); await ctx.close();
}
for (const t of ['light', 'dark']) for (const name of PAGES.filter(n => n !== 'legacy.html')) {
  const { ctx, page } = await open('light', t, { width: 390, height: 844 });
  await page.goto(base + name); await page.waitForTimeout(300);
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check(`${name} [${t}] phone: no horizontal scroll`, over <= 1, `overflow ${over}px`);
  await ctx.close();
}
await browser.close(); server.close();
console.log(failed ? `\nTHEME TEST FAILED (${failed})` : '\nTHEME TEST PASSED');
process.exit(failed ? 1 : 0);
