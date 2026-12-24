#!/usr/bin/env node
// UDP -> WebSocket bridge for the live demo.
// Aaryan's engine sends one JSON packet per UDP datagram (live_av_fused_v2, 5 Hz) to 127.0.0.1:5006.
// A browser cannot read UDP, so this forwards every valid datagram UNCHANGED as one WebSocket text message.
//   node scripts/udp-ws-bridge.mjs [--udp-port 5006] [--ws-port 8787] [--host 127.0.0.1]
import dgram from 'node:dgram';
import { WebSocketServer } from 'ws';

const args = process.argv.slice(2);
const opt = (name, fallback) => { const i = args.indexOf(name); return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : fallback; };
const host = opt('--host', '127.0.0.1');
const udpPort = Number(opt('--udp-port', 5006));
const wsPort = Number(opt('--ws-port', 8787));

let packets = 0, invalid = 0, lastText = null, lastSchema = '-', perSecond = 0;
const udp = dgram.createSocket({ type: 'udp4', reuseAddr: true });
let wss;

function fail(what, port, err) {
  if (err.code === 'EADDRINUSE') console.error(`Port ${port} (${what}) is already in use. Close the other program or pick another port with --${what === 'UDP' ? 'udp' : 'ws'}-port.`);
  else console.error(`${what} error on port ${port}: ${err.message}`);
  process.exit(1);
}

udp.on('error', (err) => fail('UDP', udpPort, err));
udp.on('message', (msg) => {
  const text = msg.toString('utf8');
  let obj;
  try { obj = JSON.parse(text); } catch { invalid++; return; }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) { invalid++; return; }
  packets++; perSecond++; lastText = text; lastSchema = obj.schema_version || '(none)';
  if (!wss) return;
  for (const client of wss.clients) {
    if (client.readyState === 1) { try { client.send(text); } catch { /* client went away */ } }
  }
});

wss = new WebSocketServer({ host, port: wsPort });
wss.on('error', (err) => fail('WebSocket', wsPort, err));
wss.on('connection', (client) => {
  client.on('error', () => {});
  if (lastText) { try { client.send(lastText); } catch { /* ignore */ } }
});
wss.on('listening', () => {
  udp.bind(udpPort, host, () => {
    console.log(`Bridge ready: UDP ${host}:${udpPort}  ->  ws://${host}:${wsPort}`);
    console.log(`Open the page with ?ws=ws://${host}:${wsPort}`);
  });
});

setInterval(() => {
  console.log(`[bridge] ${perSecond} pkt/s | total ${packets} | invalid ${invalid} | clients ${wss.clients.size} | schema ${lastSchema}`);
  perSecond = 0;
}, 1000).unref();

const stop = () => { try { udp.close(); } catch { /* ignore */ } try { wss.close(); } catch { /* ignore */ } setTimeout(() => process.exit(0), 100); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
