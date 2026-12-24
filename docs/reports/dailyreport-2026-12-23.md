# Daily Report - 2026-12-23

## 5W1H

- **What:** Day-3 QA, C07 replay readiness, telemetry robustness/schema documentation, offline/webcam/shortcut verification, compliance word scan, live-site check, and runbook updates for the December 25 live demo.
- **Who:** DJ Insight engineering.
- **When:** December 23, 2026.
- **Where:** `Dj-Insights/dj-insight-website`, branch `chore/dec23-qa` (following `chore/dec23-cleanup` and `fix/demo-camera-panel`).
- **Why:** Complete pre-freeze QA and operational readiness for the December 25 live presentation without fabricating missing assets or endpoints.
- **How:** Code/bug fixes in `public/live-crowd-demo.html`, Playwright automated checks in `scripts/demo-smoke.mjs`, compliance/live-site Node scripts (`scripts/check-words.mjs`, `scripts/check-live.mjs`), and documentation updates.

## Verified locally

- **C07 replay loader (`public/live-crowd-demo.html`):**
  - Extended `findC07()` to check `assets/C07_demo_2min_720p.mp4` and `.webm` in addition to `c07.mp4|webm`, `C07.mp4|webm`, and `c07-telemetry.json`.
  - Replaced `"Replay · Sample clip (C07 pending)"` with `"Replay · Sample clip"`; verified no visible `"pending"` text remains on `live-crowd-demo.html`.
  - Fixed mixed-unit (`s` vs. `ms`) timestamp handling in `enterReplay()` and cleared `v.ontimeupdate` in `leaveReplay()`.
  - Verified with temporary synthetic `C07_demo_2min_720p.mp4` and `c07-telemetry.json` (mixed seconds/ms timestamps): status showed `"Replay · C07 synchronized"`, seeking to `12s` updated Room Excitement to `91%`, and rendered one `"Applause Detected"` ticker item.
- **Telemetry robustness & schema (`public/live-crowd-demo.html`, `docs/telemetry-schema.md`):**
  - Fixed `finiteNumber()` so `null`, `""`, and booleans are rejected instead of coerced to `0`.
  - Added `docs/telemetry-schema.md` documenting accepted fields and marking assumptions `"TO CONFIRM WITH AARYAN/VASU"`.
  - Extended `scripts/mock-telemetry-server.mjs` and `scripts/demo-smoke.mjs`; verified no crashes or `NaN` for missing `faces[]`/`event_flag`, `0–1` unit range, unknown `room_state`, `ts` in seconds, `32` faces, and `0` faces.
- **Offline & URL audit (`scripts/demo-smoke.mjs`):**
  - Verified zero `http(s)://` or `//` URLs in `public/live-crowd-demo.html`.
  - Verified serving `public/` with all non-localhost requests aborted: `0` blocked requests, `0` console errors, `tailwind.css` applied, and clean font fallback (`"Inter, system-ui, sans-serif"`).
- **Webcam permission flows (`scripts/demo-smoke.mjs`):**
  - Verified `allow` (stream starts, `"Stop camera"`, `0` `.face-box` elements, `0` console errors), `stop` (all tracks `readyState === 'ended'`, placeholder restored, `"Enable camera"`), and `deny` (`NotAllowedError: Permission denied` in `#feed-detail`, mock telemetry continues updating, button stays enabled).
- **Shortcuts & projector readability (`scripts/demo-smoke.mjs`, `docs/qa/`):**
  - Verified `F`, `R`, and `M` shortcuts (`M` disabled when `?ws=` is set) at `1920x1080` and `1440x900`.
  - Saved presentation-mode screenshots (`docs/qa/presentation-1920x1080.png`, `docs/qa/presentation-1440x900.png`) and recorded elements under `12px` (`9px–10px` labels/chips/compliance note).
- **Compliance word scan (`scripts/check-words.mjs`):**
  - Added `npm run check:words`; flagged only the 2 known `"Live Crowd Sentiment"` occurrences (`public/live-crowd-demo.html:6`, `public/live-crowd-demo.html:49`) for manager decision.
- **Live-site check (`scripts/check-live.mjs`):**
  - Checked `https://dj-insights.github.io/dj-insight-website/`: all 9 HTML pages + `assets/tailwind.css` returned HTTP `200`; `live-crowd-demo.html` on live still serves `"C07 pending"` because `chore/dec23-qa` is not yet merged.
- **Runbook (`docs/live-demo-runbook.md`):**
  - Added `"Real stream (Dec 23–25)"` section with `?ws=ws://HOST:PORT`, mixed-content `https://` vs. `localhost` caveat, offline fallback, and `TO BE FILLED IN` placeholders for Aaryan and Vasu.
- **Build & smoke:** `npm run build`, `npm run check:links`, `npm run test:demo`, and `git diff --check` all passed.

## Pending / blocked

- **Real C07 assets:** `public/assets/C07_demo_2min_720p.mp4` (or `c07.mp4`) and `public/assets/c07-telemetry.json` not yet supplied.
- **Real 5 Hz stream:** Aaryan/Vasu start command, live endpoint, and schema confirmation (`docs/telemetry-schema.md`) pending.
- **Joint AV test:** End-to-end audio/video + live stream rehearsal pending.
- **Manager review:** Decision on `"Live Crowd Sentiment"` title/heading (`public/live-crowd-demo.html`) and PR approval.
- **30-minute soak:** Only a 3-minute soak was run earlier (`docs/soak-report-2026-12-23.md`); full 30-minute run pending.
- **Timesheet:** External sign-off pending.
- **`scripts/encode-highlights.sh`:** Full `ffmpeg` with `libx264` is not installed on this Windows host (only Playwright's stripped `ffmpeg` build without `libx264`/`preset`), so encoding could not complete locally.
