#!/usr/bin/env node
// Simulates Aaryan's engine for rehearsal: sends live_av_fused_v2 packets (docs/live_telemetry_format.md) over UDP at 5 Hz.
//   node scripts/send-sample-udp.mjs [--port 5006] [--host 127.0.0.1] [--faces 27] [--drop-after SECONDS]
import dgram from 'node:dgram';

const args = process.argv.slice(2);
const opt = (name, fallback) => { const i = args.indexOf(name); return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : fallback; };
const host = opt('--host', '127.0.0.1');
const port = Number(opt('--port', 5006));
const faceCount = Math.max(0, Number(opt('--faces', 27)));
const dropAfter = Number(opt('--drop-after', 0));

const STATES = ['Absorbed', 'Attentive', 'Amused', 'Neutral', 'Enthusiastic', 'Restless'];
const EVENTS = [['APPLAUSE_DETECTED', 'Applause Detected'], ['LAUGHTER_BUZZ', 'Laughter/Buzz'], ['SILENT_UNITY', 'Silent Unity']];
const COLS = 9;
const sock = dgram.createSocket('udp4');
const t0 = Date.now();
let tick = 0, eventIdx = 0, lastEventTick = -1000;

function faces() {
  return Array.from({ length: faceCount }, (_, i) => {
    const col = i % COLS, row = Math.floor(i / COLS);
    const scored = i % 5 !== 4;                       // every 5th face is too small to score
    const w = scored ? 0.03 : 0.014, h = scored ? 0.06 : 0.026;
    const focus = scored ? Math.round((40 + ((i * 17 + tick) % 55)) * 10) / 10 : null;
    return {
      id: 10 + i,
      x: Math.round((0.06 + col * 0.1 + 0.004 * Math.sin(tick / 10 + i)) * 10000) / 10000,
      y: Math.round((0.2 + row * 0.16) * 10000) / 10000,
      w, h,
      state: !scored ? 'not_scored' : focus >= 65 ? 'focused' : focus <= 45 ? 'distracted' : 'neutral',
      focus,
      excitement: scored ? Math.round((30 + ((i * 11 + tick * 2) % 50)) * 10) / 10 : null,
    };
  });
}

function packet() {
  const sec = tick / 5;
  const noFacesYet = sec < 2;                          // engine has not seen faces yet: room values are null
  const audioLive = !(sec >= 20 && sec < 30);          // audio drops out for 10 s
  let flag = null, label = null;
  if (!noFacesYet && tick - lastEventTick >= 40) {     // one event about every 8 s
    [flag, label] = EVENTS[eventIdx++ % EVENTS.length];
    lastEventTick = tick;
  }
  const f = faces();
  return {
    schema_version: 'live_av_fused_v2',
    ts: Math.round(Date.now()) / 1000,
    ts_rel_sec: Math.round((Date.now() - t0) / 10) / 100,
    room_focus: noFacesYet ? null : Math.round((62 + 10 * Math.sin(sec / 4)) * 10) / 10,
    room_excitement: noFacesYet ? null : Math.round((48 + 20 * Math.sin(sec / 5 + 1)) * 10) / 10,
    room_state: noFacesYet ? '-' : STATES[Math.floor(sec / 3) % STATES.length],
    event_flag: flag,
    event_label: label,
    visual_excitement: noFacesYet ? null : 35.0,
    audio_excitement: audioLive && !noFacesYet ? 55.0 : null,
    audio_live: audioLive,
    audio_state: audioLive ? 'Speech' : null,
    stage: 'start',
    faces_total: noFacesYet ? 0 : f.length,
    faces: noFacesYet ? [] : f,
  };
}

const timer = setInterval(() => {
  if (dropAfter && tick / 5 >= dropAfter) { console.log('Sender stopped (--drop-after).'); clearInterval(timer); sock.close(); return; }
  sock.send(JSON.stringify(packet()), port, host);
  tick++;
}, 200);
console.log(`Sending live_av_fused_v2 sample packets to udp://${host}:${port} at 5 Hz (${faceCount} faces). Ctrl+C to stop.`);
process.on('SIGINT', () => { clearInterval(timer); sock.close(); process.exit(0); });
process.on('SIGTERM', () => { clearInterval(timer); sock.close(); process.exit(0); });
