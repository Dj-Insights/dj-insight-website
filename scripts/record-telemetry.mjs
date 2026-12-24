#!/usr/bin/env node
// Records the live packets (through the bridge) so the page's C07 replay can use them.
//   1) node scripts/udp-ws-bridge.mjs
//   2) node scripts/record-telemetry.mjs --ws ws://127.0.0.1:8787 --out public/assets/c07-telemetry.json --seconds 125
//   3) on the engine machine: run_av_demo.py --source <C07 clip> --headless --out-udp 127.0.0.1:5006   (start it right after step 2)
// Output: {"offset_s":0,"packets":[ ...raw packets, unchanged... ]}
import { WebSocket } from 'ws';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const opt = (name, fallback) => { const i = args.indexOf(name); return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : fallback; };
const url = opt('--ws', 'ws://127.0.0.1:8787');
const out = opt('--out', 'public/assets/c07-telemetry.json');
const seconds = Number(opt('--seconds', 125));

const packets = [];
let saved = false;
function save(reason) {
  if (saved) return; saved = true;
  if (!packets.length) { console.error(`No packets recorded (${reason}). Nothing written.`); process.exit(1); }
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify({ offset_s: 0, packets }));
  const first = packets[0].ts_rel_sec, last = packets.at(-1).ts_rel_sec;
  console.log(`Saved ${packets.length} packets (${first} s -> ${last} s) to ${out} (${reason}).`);
  process.exit(0);
}
const ws = new WebSocket(url);
ws.on('open', () => console.log(`Recording from ${url} for ${seconds} s ...`));
ws.on('message', (data) => { try { const p = JSON.parse(data.toString()); if (p && typeof p === 'object') packets.push(p); } catch { /* skip */ } });
ws.on('error', (e) => { console.error(`Cannot connect to ${url}: ${e.message}. Is the bridge running?`); process.exit(1); });
ws.on('close', () => save('connection closed'));
setTimeout(() => save('time reached'), seconds * 1000);
process.on('SIGINT', () => save('stopped'));
