# Daily Report - 2026-12-18

## 5W1H

- **What:** Continued the live-proof website roadmap through the pre-8 PM implementation scope.
- **Who:** DJ Insight engineering; Disha Jain.
- **When:** December 18, 2026.
- **Where:** `Dj-Insights/dj-insight-website`.
- **Why:** Move the executive showcase closer to product-backed proof and separate marketing destinations.
- **How:** Vite build, static GitHub Pages pages, consent-gated browser webcam preview, and GitHub branch/PR preparation.

## Completed

- Updated non-emotion-inference/compliance copy.
- Added executive case-study cards with explicit source-data placeholders.
- Added Aaryan/Vasu highlight placeholders.
- Added separate Demo, Product, Use Cases, Partners, and Trust & FAQ pages.
- Replaced the webcam coming-soon interaction with a consent-gated MediaPipe preview and stop control.
- Reworded the disconnected demo booking UI as an Interactive Preview.
- Added form endpoint hooks, honeypot fields, and honest non-configured/error states.
- Configured pilot and PDF forms to submit through Formspree endpoint `https://formspree.io/f/xwlbnopd` (notification inbox: `jdisha286@gmail.com`).
- Sent an identifiable live Formspree test; endpoint returned HTTP 200 and submission delivery was confirmed in the destination inbox.
- Added mobile header handling for 390 px.
- Created and pushed `feat/live-proof-case-studies` (`2b44b90`).

## External blockers

- Real 2h 46m event telemetry and source exports were not present.
- Aaryan/Vasu videos were not provided.
- Live camera/MediaPipe CDN behavior requires browser verification.
- `gh` CLI was unavailable and stored GitHub API credentials were not available, so PR creation could not be completed from local tooling.
- Timesheet signature/manager sign-off requires an external person/system.

## Validation

- `npm run build` passes.
- `git diff --check` passes.
- Branch push succeeded.
- Formspree live test returned HTTP 200 and submission delivery was confirmed.
- Pull request can be opened from: https://github.com/Dj-Insights/dj-insight-website/pull/new/feat/live-proof-case-studies

## Summary

Today, the DJ Insight website was converted toward a Node.js/Vite + React structure, the existing design was preserved as a legacy page, and multiple visual directions were explored for the opening and AI visuals. The executive report/dashboard and GitHub Pages deployment setup were also addressed.

## React / Node.js setup

- Created a Vite + React application shell.
- Added [package.json](./package.json), [vite.config.js](./vite.config.js), [src/main.jsx](./src/main.jsx), and [src/styles.css](./src/styles.css).
- Preserved the original full site in [public/legacy.html](./public/legacy.html).
- Copied assets and `news.json` into the public build structure.
- Confirmed production builds pass with `npm run build`.

## Visual direction work

### AI-face replacement exploration

The following alternatives were discussed and/or trialed:

- Abstract attention field.
- Brand-mark-based processing visual.
- Anonymous, non-gendered head-and-shoulder avatars.
- Gesture/posture and gaze/signal visualization.
- Mixture of dot figures and signal threads.
- Real moments and report-led/research-style page concepts.
- Moment timeline for the hero area.

The final direction requested for the hero was a calm session-moment timeline rather than a central face or 3D visual.

### Hero timeline

- Replaced the hero’s central mark/face area with an animated session timeline.
- Added a moving cursor, attention-trend progress, timestamp/title updates, and selectable moments.
- Added automatic moment progression.
- Kept the surrounding page copy and spec cards.

### Opening screen

- Reviewed the opening animation and kept the no-face intro direction.
- The opening retains the brand, headline, rings/text presentation, and report-style options discussed.

### Classroom audience section

- Restored faces specifically for the classroom audience section.
- Trialed and refined several face styles:
  - 3D wireframe faces.
  - Softer rounded/silhouette portraits.
  - Calm pale rounded icon tiles with arc eyes and minimal mouths.
- The reference-style calm face tiles were implemented for the audience area.
- Existing 15-seat layout, engagement bars, flagged-seat blue treatment, telemetry cards, and callout remain.

### Partners / AI / Robotics section

- Restored the dark partners panel’s AI-bot/robot wireframe.
- Preserved the animated wireframe head, white grid lines, blue landmark points, and `HUMAN × AI × ROBOT INTERFACE` presentation.

## Report format

- Replaced the serrated thermal receipt with an executive insight dashboard/report.
- Added session/report heading, moment and engagement summary, attention trend, observed moments, recommended response, and privacy note.
- Updated report action labels and report download naming.
- Preserved the receipt/dashboard interactive data updates.

## Current deployment setup

- Added [.github/workflows/deploy-pages.yml](./.github/workflows/deploy-pages.yml) to build and deploy `dist` to GitHub Pages.
- Deployment runs on pushes to `main` or manual workflow dispatch.
- Configured the Vite project base as `/dj-insight-website/`.
- Updated the React entry to load `legacy.html` using the configured Vite base.
- Confirmed `npm run build` succeeds.
- GitHub repository Pages source should be set to **GitHub Actions** in repository Settings before deployment.

The repository also contains [.github/workflows/update-news.yml](./.github/workflows/update-news.yml), which schedules and commits news-feed updates.

## Accuracy / live-status notes

- The page is interactive, but most analytical outputs, classroom metrics, and report moments are illustrative/sample data.
- Forms are frontend demonstrations and do not send/record submissions to a backend in the visible code.
- The supplied videos and PDF are local supplied assets.
- News is loaded from [public/news.json](./public/news.json); in-browser fetch is not a direct external API integration.
- The robot canvas is a browser animation, not an operational live robot/AI connection.

## Validation

- `npm run build` completed successfully after the React Pages setup.
- No repository Git status output was available in the final workspace check, so this report should not be treated as a commit/deployment confirmation.
- GitHub Pages deployment still needs to be enabled and the workflow run observed in the repository’s Actions/Settings UI.
