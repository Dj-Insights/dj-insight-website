# Live Crowd Demo Runbook

## Mock telemetry

From the repository root:

```powershell
node scripts/mock-telemetry-server.mjs --port 8787
```

Open:

`http://127.0.0.1:5173/dj-insight-website/live-crowd-demo.html?ws=ws://localhost:8787`

For Vite dev on another port, replace `5173` accordingly. GitHub Pages is HTTPS; use an appropriate secure WSS endpoint for deployed telemetry.

Server options:

- `--drop-after 5` closes the socket after 5 seconds.
- `--empty-faces` sends `faces: []`.
- `--invalid-packets` sends invalid room values.
- Combine flags as needed, for example:

```powershell
node scripts/mock-telemetry-server.mjs --port 8787 --drop-after 5 --empty-faces
```

Polling mode can be tested with:

`live-crowd-demo.html?telemetry=http://localhost:PORT/telemetry`

The polling endpoint must return the same 5 Hz packet contract and use CORS if hosted on another origin.

## Schema

The live packet is:

```json
{
  "ts": 1766380000123,
  "room_focus": 72,
  "room_excitement": 68,
  "room_state": "Absorbed",
  "faces": [
    { "id": "F1", "focus": 81, "excitement": 76, "state": "Focused" }
  ],
  "event_flag": "Applause Detected"
}
```

`ts` may be epoch milliseconds or seconds. Room values may be 0–100 or 0–1. `event_flag` may be a string or array containing `Applause Detected`, `Laughter/Buzz`, or `Silent Unity`.

## Manual checklist

1. **Disconnect:** run `--drop-after 5`; confirm reconnect status, three-attempt replay fallback, and no repeated error popups.
2. **Reconnect:** let the server run again or restart it; confirm “Live stream back - switch?” appears and the presentation remains in replay until accepted.
3. **Replay:** select C07 Replay fallback and confirm the honest “Sample clip (C07 pending)” status. There is no C07 asset in the repository.
4. **Full-screen:** press `F` or use the presentation button; confirm controls/status disappear and the room metrics remain readable.
5. **Mock:** press `M` to toggle mock telemetry.
6. **Replay:** press `R` to toggle replay.
7. **Invalid/empty:** run `--invalid-packets` or `--empty-faces`; confirm neutral/waiting behavior rather than NaN or accidental 0%.
8. **30-minute memory soak:** open in a supported browser, use live or mock 5 Hz data for 30 minutes, record heap/task-manager trend, and verify no continuously growing DOM, socket, or timer count.
