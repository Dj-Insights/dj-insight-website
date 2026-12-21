# Daily Report - 2026-12-21

## 5W1H

- **What:** Continued website closure work and started the December 25 Live Crowd Sentiment Demo UI sprint.
- **Who:** DJ Insight engineering; Disha Jain.
- **When:** December 21, 2026.
- **Where:** `Dj-Insights/dj-insight-website`, branches `feat/live-proof-case-studies` and `feat/dec25-live-demo-ui`.
- **Why:** Replace case-study placeholders with supplied verified metrics, improve repository hygiene and deployment readiness, and establish a client-facing demo UI foundation.
- **How:** Static HTML/CSS/JavaScript updates, Vite builds, Git branch/commit/push operations, GitHub pull requests, and local HTTP preview validation.

## Work completed

### Verified case studies

- Updated `public/case-studies.html` with the roadmap's verified Tokyo Pitch Event metrics:
  - 2h 46m duration.
  - 68.6% mean focus.
  - 13 applause rounds.
  - 1.3–3.3× movement.
  - 45 multimodal moments.
- Updated the India vs. Japan Bias Audit metrics:
  - Face bias: 54% vs. 27%.
  - Voice bias: 83.8% vs. 54.4%.
  - Loudness gap: 3.6× closed to 11.6% vs. 13.5%.
- Replaced Card 3 with Expo Booth 1-on-1:
  - 59.4-minute pilot.
  - 201 segments.
  - 30.3% Curious visitors.
  - Automatic EU privacy and deployment objection capture.
- Removed the visible case-study placeholder/TBD presentation.
- Added available repository highlight media to the Tokyo event card.
- Clearly identified that only two supplied highlight assets were found locally, rather than fabricating the five assets named in the roadmap.

### Repository hygiene

- Added a root `.gitignore` for `node_modules/`, `dist/`, environment files, and local overrides.
- Moved root daily-report Markdown files into `docs/reports/`.
- Removed tracked `dist/` content from Git.
- Removed tracked `node_modules/` content from Git.
- Commit: `1fcb751` on `feat/live-proof-case-studies`.

### December 25 Live Crowd Sentiment Demo UI

- Created `public/live-crowd-demo.html`.
- Added:
  - Live camera/annotated-feed viewport.
  - Room-Wide Focus gauge.
  - Room-Wide Excitement gauge.
  - Rolling 60-second sparkline.
  - Crowd-state badge for Absorbed, Attentive, Enthusiastic, and Restless.
  - Mock-stream toggle.
  - Fallback replay toggle.
  - WebSocket query parameter support (`?ws=...`) and polling support (`?telemetry=...`).
- Added camera failure diagnostics for:
  - Insecure context.
  - Unsupported/blocked camera API.
  - Permission denial.
  - Missing camera.
  - Camera-in-use errors.
  - Browser/embedded-viewer security restrictions.
- Commits:
  - `f21fc30` - initial Live Crowd Sentiment Demo UI.
  - `437e918` - camera diagnostics and stop/retry handling.

### Git and pull requests

- Pushed `feat/live-proof-case-studies`.
- Pushed `feat/dec25-live-demo-ui`.
- Opened pull requests:
  - [PR #1 - Verified case studies and repo hygiene](https://github.com/Dj-Insights/dj-insight-website/pull/1).
  - [PR #2 - Dec 25 live crowd sentiment demo UI v0](https://github.com/Dj-Insights/dj-insight-website/pull/2).

## Validation

- `npm run build` passed.
- `git diff --check` passed.
- The local demo route was verified with HTTP 200:
  - `http://127.0.0.1:5199/live-crowd-demo.html`
- Vite base configuration in `vite.config.js` remains `/dj-insight-website/`.

## External blockers / not completed

The following roadmap items require inputs or actions outside the repository/tooling session:

- The five 15–18-second verified highlight MP4 assets and `docs/expo_booth_summary.md` were not found in the workspace/download location.
- Aaryan/Vasu's live 5 Hz telemetry schema and live stream were not available for direct synchronization.

## Known demo limitations

- The demo uses realistic mock telemetry until a WebSocket or polling endpoint is supplied.
- Camera access requires a normal browser tab over HTTPS or `localhost`/`127.0.0.1`; embedded previews or insecure network URLs may block it.
- Replay fallback depends on available repository media and is intended as a presenter fallback, not an identity or emotion-analysis implementation.

## Remaining next steps

- Obtain the remaining verified highlight media and expo booth summary.
- Wire and test Aaryan/Vasu's actual telemetry stream.
- Review and merge PR #1 and PR #2 as appropriate.
- Complete the four-day Dec 25 sprint work planned for December 22–24.
