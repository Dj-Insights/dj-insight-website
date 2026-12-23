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

## Real stream (Dec 23–25)

- **URL parameter format:** `live-crowd-demo.html?ws=ws://HOST:PORT` (or `?telemetry=http://HOST:PORT/telemetry` for 5 Hz HTTP polling).
- **HTTPS / mixed-content caveat:** An `https://` page (such as GitHub Pages) may block a plain `ws://` WebSocket endpoint due to browser mixed-content rules. On the presentation laptop, open the page from `http://127.0.0.1:4173/dj-insight-website/live-crowd-demo.html?ws=ws://HOST:PORT` (`npm run preview`) or via the local Vite dev server (`npm run dev`, port `5173`), or serve the live stream over `wss://`.
- **Presentation laptop checklist:** Follow the **Dec 24–25 Laptop Presentation Checklist** above (100% browser zoom, display scaling verified, Do Not Disturb on, sleep off, AC power plugged in).
- **Offline fallback:** If the real stream or Wi-Fi drops, `live-crowd-demo.html` automatically enters Replay mode using local `public/assets/` clips (or C07 synchronized replay once `public/assets/C07_demo_2min_720p.mp4` + `public/assets/c07-telemetry.json` are added). Press `M` (when no `?ws=`/`?telemetry=` param is set) for local mock mode.
- **START COMMAND:** TO BE FILLED IN BY AARYAN
- **ENDPOINT:** TO BE FILLED IN
- **AUDIO FUSION NOTE FROM VASU:** TO BE FILLED IN
