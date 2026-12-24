import { WebSocketServer } from 'ws';

const args = process.argv.slice(2);
const option = name => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const port = Number(option('--port') || process.env.PORT || 8787);
const dropAfter = Number(option('--drop-after') || 0);
const emptyFaces = args.includes('--empty-faces');
const omitFaces = args.includes('--omit-faces');
const omitEvent = args.includes('--omit-event');
const unitRange = args.includes('--unit-range');
const unknownState = args.includes('--unknown-state');
const tsSeconds = args.includes('--ts-seconds');
const facesCount = emptyFaces ? 0 : Number(option('--faces-count') ?? 12);
const invalidPackets = args.includes('--invalid-packets');
const wss = new WebSocketServer({ port });
const states = ['Absorbed', 'Attentive', 'Enthusiastic', 'Restless'];
const events = [null, null, null, 'Applause Detected', null, 'Laughter/Buzz', null, 'Silent Unity'];
const started = Date.now();

function packet() {
  const t = (Date.now() - started) / 1000;
  const focus = 68 + 10 * Math.sin(t * 0.43) + 2 * Math.sin(t * 1.7);
  const excitement = 71 + 8 * Math.sin(t * 0.31 + 0.8) + 3 * Math.sin(t * 1.3);
  const cols = [8, 30, 53, 75];
  const rows = [14, 41, 68];
  const faces = Array.from({ length: Math.max(0, facesCount) }, (_, i) => {
    const col = i % 4;
    const row = Math.floor(i / 4) % 3;
    const swayX = Math.sin(t * 0.7 + i) * 0.8;
    const swayY = Math.cos(t * 0.5 + i) * 0.6;
    const fVal = 55 + (i * 7) % 40;
    const eVal = 50 + (i * 9) % 45;
    return {
      id: `F${i + 1}`,
      state: i % 5 === 0 ? 'Distracted' : i % 3 === 0 ? 'Focused' : 'Neutral',
      focus: unitRange ? Number((fVal / 100).toFixed(3)) : fVal,
      excitement: unitRange ? Number((eVal / 100).toFixed(3)) : eVal,
      box: i < 12 ? {
        x: Number((cols[col] + swayX).toFixed(2)),
        y: Number((rows[row] + swayY).toFixed(2)),
        w: 11,
        h: 16
      } : null
    };
  });
  const out = {
    ts: tsSeconds ? Math.floor(Date.now() / 1000) : Date.now(),
    room_focus: invalidPackets ? 'invalid' : (unitRange ? Number((focus / 100).toFixed(3)) : focus),
    room_excitement: invalidPackets ? 'invalid' : (unitRange ? Number((excitement / 100).toFixed(3)) : excitement),
    room_state: unknownState ? 'UnknownCustomState' : states[Math.floor((t / 3) % states.length)]
  };
  if (!omitFaces) out.faces = faces;
  if (!omitEvent) out.event_flag = events[Math.floor(t) % events.length];
  return out;
}

wss.on('connection', socket => {
  const timer = setInterval(() => {
    socket.send(JSON.stringify(packet()));
  }, 200);
  if (dropAfter > 0) {
    setTimeout(() => {
      socket.close(1001, 'Simulated drop');
      clearInterval(timer);
    }, dropAfter * 1000);
  }
  socket.on('close', () => clearInterval(timer));
});

console.log(`Mock telemetry WebSocket listening on ws://localhost:${port}`);
