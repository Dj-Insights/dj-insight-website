import { WebSocketServer } from 'ws';

const args = process.argv.slice(2);
const option = name => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const port = Number(option('--port') || process.env.PORT || 8787);
const dropAfter = Number(option('--drop-after') || 0);
const emptyFaces = args.includes('--empty-faces');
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
  const faces = emptyFaces ? [] : Array.from({ length: 12 }, (_, i) => {
    const col = i % 4;
    const row = Math.floor(i / 4);
    const swayX = Math.sin(t * 0.7 + i) * 0.8;
    const swayY = Math.cos(t * 0.5 + i) * 0.6;
    return {
      id: `F${i + 1}`,
      state: i % 5 === 0 ? 'Distracted' : i % 3 === 0 ? 'Focused' : 'Neutral',
      focus: 55 + (i * 7) % 40,
      excitement: 50 + (i * 9) % 45,
      box: {
        x: Number((cols[col] + swayX).toFixed(2)),
        y: Number((rows[row] + swayY).toFixed(2)),
        w: 11,
        h: 16
      }
    };
  });
  return {
    ts: Date.now(),
    room_focus: invalidPackets ? 'invalid' : focus,
    room_excitement: invalidPackets ? 'invalid' : excitement,
    room_state: states[Math.floor((t / 3) % states.length)],
    faces,
    event_flag: events[Math.floor(t) % events.length]
  };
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
