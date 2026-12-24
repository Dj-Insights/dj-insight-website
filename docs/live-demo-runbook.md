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

## Dec 24–25 Laptop Presentation Checklist

### 1. Display, Browser & OS Prep
- **Browser zoom:** Set to **100%** (`Ctrl+0` / `Cmd+0`).
- **Display scaling:** Verify OS display scaling (e.g., Windows 100% or 125% at 1080p/1440p) so panels fit without clipping; test `live-crowd-demo.html` on the presentation monitor/projector before going live.
- **Notifications & Sleep:** Turn **Do Not Disturb / Focus Assist** on, disable OS sleep/screen-lock, and close chat/email apps.
- **Battery & Power:** Plug in the AC adapter and set power mode to **Best Performance** so CPU/WebGL/video decoding does not throttle.

### 2. Network: Wi-Fi vs. Offline Behaviour
- **With Wi-Fi / Live Stream:** Connect to the venue network and verify the WebSocket (`?ws=wss://...` or `?ws=ws://localhost:PORT`) or polling (`?telemetry=...`) endpoint is reachable.
- **Offline / Venue Wi-Fi Failure:** `live-crowd-demo.html` works offline when served locally (`npm run preview` or `vite`)—the sample replay clip (`assets/debug_gaze_JP_PITCH_A_60-90s-h264.mp4`) and mock mode (`M`) are bundled locally in `public/assets/` with no external CDN dependency. (Note: the separate "Try it yourself" browser webcam modal on `legacy.html` loads MediaPipe from CDN and requires internet access.)

### 3. Starting the Stream
- **Mock server (local rehearsal / fallback):**
  ```powershell
  node scripts/mock-telemetry-server.mjs --port 8787
  ```
  Then open:
  `http://127.0.0.1:5173/dj-insight-website/live-crowd-demo.html?ws=ws://localhost:8787`
- **Real stream:** Point `?ws=` to the live telemetry WebSocket URL (use `wss://` when opening the HTTPS GitHub Pages site):
  `https://dj-insights.github.io/dj-insight-website/live-crowd-demo.html?ws=wss://<YOUR_STREAM_HOST>`

### 4. Keyboard Shortcuts During Presentation
- **`F`**: Enter **Presentation Full-Screen** mode (hides header, `#debug-controls`, and technical footer while keeping the compliance notice visible). Press `Esc` to exit.
- **`R`**: Toggle **Replay** fallback on/off manually.
- **`M`**: Toggle **Mock stream** on/off (available when no `?ws=` or `?telemetry=` query parameter is set).

### 5. Stream Drop & Recovery
- **If the live stream drops:** After 3 s with no packets (or 3 failed reconnect attempts), the page automatically switches to **Replay** mode (`Mode: Replay`) and plays the local fallback clip so the screen never freezes.
- **Returning to live:** While in Replay, the page continues reconnecting in the background. When the live WebSocket reconnects, a prompt appears at the bottom right: **"Live stream back - switch?"**. Click **`switch?`** (or press `R` to leave Replay) to return to the live feed without losing presentation layout.

## Real stream (Dec 23-25)

The engine (owner of the AV stream: **Aaryan**; the audio part is included in his engine) sends **UDP**, the page needs a **WebSocket**, so a small bridge sits in between. Packet details: `docs/telemetry-schema.md`, `docs/live_telemetry_format.md`.

### Start-up order (three programs)

1. **Engine** (Aaryan's repo, on the machine that has the models). Live webcam + microphone:
   `python src\live\run_av_demo.py --source 0 --stage camera --out-udp 127.0.0.1:5006`
   *(command taken from the instructions inside `run_av_demo.py`; Aaryan to confirm the final flags. Do NOT add `--normals` for a webcam: the seat normals are only valid for the C07 camera view.)*
   Recorded clip instead of the webcam: `--source data\demo\C07_demo_2min_720p_av.mp4` (the sound is read from the same file).
2. **Bridge** (this repo): `npm run bridge` -> prints `Bridge ready: UDP 127.0.0.1:5006 -> ws://127.0.0.1:8787` and one status line per second (`pkt/s` should be about 5).
3. **Page** (this repo, local build): `npm run build && npm run preview`, then open
   `http://127.0.0.1:4173/dj-insight-website/live-crowd-demo.html?ws=ws://127.0.0.1:8787` and press `F` for presentation mode.

An https page (the GitHub Pages site) cannot open a plain `ws://` socket, so always use the local preview on the demo laptop.

### Ports
- `5005` UDP: audio part -> Aaryan's engine (internal to the engine, leave alone).
- `5006` UDP: engine -> bridge (the fused packet).
- `8787` WebSocket: bridge -> page.
Windows may ask to allow Node/Python through the firewall: allow on private networks.

### Rehearse without the engine
`npm run bridge` in one terminal and `npm run sample` in another: the sample sender produces the same packet format (27 faces, all room states, one event about every 8 s, null values at the start, audio drop-out after 20 s). Open the page with `?ws=ws://127.0.0.1:8787`.

### Things to watch
- **Webcam**: a Windows webcam is usually usable by one program at a time. While the engine uses it, the page's own "Enable camera" button may fail. In live mode the left panel shows the **face map** (boxes at the camera's proportions), not a video.
- **Microphone calibration**: the audio engine calibrates in the first 5 s, keep the room quiet. The `r` (recalibrate) key does not work on Windows; restart the engine to recalibrate.
- **Stream drop**: after 3 s without packets the page switches to Replay; when the stream returns it offers "switch to live". Test it by stopping and restarting the bridge or the engine.
- **Audio**: the status text says "Live · audio + visual" or "Live · visual only".

### Recording the C07 replay (needs the engine on the C07 clip)
1. `npm run bridge`
2. `npm run record:c07 -- --ws ws://127.0.0.1:8787 --out public/assets/c07-telemetry.json --seconds 125`
3. Straight after, on the engine machine, with the same flags that made the annotated recording plus `--headless`:
   `python src\live\run_av_demo.py --source data\demo\C07_demo_2min_720p_av.mp4 --headless --out-udp 127.0.0.1:5006`
4. Put the clip at `public/assets/C07_demo_2min_720p.mp4` (a copy of `C07_demo_2min_720p_av.mp4`). `Replay · C07 synchronized` appears when both files exist. If the boxes are early/late against the video, edit `offset_s` in the JSON.
These two files are in `.gitignore` until the footage is cleared for public use (it shows identifiable people); remove the two lines in `.gitignore` to publish them. `npm run build` copies them into `dist/` for the local preview either way.

### Offline fallback
If the stream or Wi-Fi drops, the page enters Replay with local `public/assets/` clips. `M` (mock) only works when no `?ws=` / `?telemetry=` is set.

### Cold start in under 30 seconds (Dec 24 version)

Once, the day before (needs internet): `npm ci` and `npm run build`.

On the day, two terminals:

| Terminal | Command | What it does |
|---|---|---|
| 1 (this repo) | `npm run demo:up` | Starts the UDP-to-WebSocket bridge and the built site. Prints `READY` and the URL. |
| 2 (Aaryan's engine folder) | the START COMMAND below | Starts camera + microphone analysis and sends 5 Hz telemetry to `127.0.0.1:5006`. |

Then open the printed URL (`http://127.0.0.1:4173/dj-insight-website/live-crowd-demo.html?ws=ws://127.0.0.1:8787`) and press **F** for presentation mode. The webcam permission prompt appears once; choose Allow.

No engine yet? In terminal 2 run `npm run sample` for simulated telemetry in the same format. The page cannot tell the difference, which makes it a safe rehearsal.

If the engine stops or restarts during the demo (bridge still running): after about 3 seconds the page switches to the C07 replay by itself. When live data returns, a **"Live stream back - switch?"** prompt appears in the bottom right; click it (or press **R**) to return to live. Nothing else needs restarting.

If the bridge or the page is closed: restart `npm run demo:up`, reload the URL.

Soak checks (run by the engineer, not during the demo): `npm run soak -- --minutes 30 --real --presentation --drop-every 120` (see `docs/soak-report-2026-12-24.md`). Add `--no-gc` only to see raw heap numbers.

### To be filled in by Aaryan (sole owner of the AV stream)
- **START COMMAND (final):** TO BE CONFIRMED BY AARYAN
- **MICROPHONE `--device` NUMBER on the demo laptop:** TO BE FILLED IN BY AARYAN
- **AUDIO NOTES (thresholds / room setup):** TO BE FILLED IN BY AARYAN
