// One command for the presentation laptop: start the UDP->WebSocket bridge and the built site, then print the URL.
// Usage: npm run build (once, beforehand) && npm run demo:up
// The engine (Aaryan's run_av_demo.py ...) is started separately; this script only prepares the web side.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';

if (!existsSync('dist/live-crowd-demo.html')) {
  console.error('dist/ is missing. Run "npm run build" once first (needs internet only for npm install, not for the demo).');
  process.exit(1);
}
const started = Date.now();
const kids = [];
const run = (label, cmd, args) => {
  const p = spawn(process.execPath, [cmd, ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
  p.stderr.on('data', c => process.stderr.write(`[${label}] ${c}`));
  kids.push(p);
  return p;
};
const bridge = run('bridge', 'scripts/udp-ws-bridge.mjs', []);
const site = run('site', 'node_modules/vite/bin/vite.js', ['preview', '--host', '127.0.0.1', '--port', '4173', '--strictPort']);
let bridgeReady = false, siteReady = false;
const maybeReady = () => {
  if (bridgeReady && siteReady) {
    const s = ((Date.now() - started) / 1000).toFixed(1);
    console.log(`\nREADY in ${s}s`);
    console.log('Open:  http://127.0.0.1:4173/dj-insight-website/live-crowd-demo.html?ws=ws://127.0.0.1:8787');
    console.log('Then start the engine (see docs/live-demo-runbook.md). Press F for presentation mode. Ctrl+C here to stop.');
  }
};
bridge.stdout.on('data', c => { if (!bridgeReady && /Bridge ready|listening/i.test(c.toString())) { bridgeReady = true; maybeReady(); } });
site.stdout.on('data', c => { if (!siteReady && /127\.0\.0\.1:4173|Local:/i.test(c.toString())) { siteReady = true; maybeReady(); } });
for (const p of kids) p.on('exit', code => { if (code) { console.error(`A helper exited with code ${code}; stopping.`); stop(1); } });
function stop(code = 0) { for (const p of kids) p.kill(); process.exit(code); }
process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));
