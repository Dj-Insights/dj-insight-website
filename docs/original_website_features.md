# Original website features: proposals

Author: Disha Jain, DJ Insight intern. Date: 2026-12-24. Status: proposal for manager review (nothing here is built on `main`).

**Audience:** international B2B visitors, event organizers and enterprise buyers.
**Rules every idea follows:** group-level, non-verbal attention, engagement and vocal/interaction signals only. No emotion inference, no identity inference, no per-person scoring. Footer line stays exactly: "Aggregate non-verbal attention, engagement and vocal/interaction signals. No emotion or identity inference."

What the site already has (so these ideas do not repeat it): a live demo page, static Case Studies (Tokyo Pitch Event, India vs. Japan Bias Audit, Expo Booth 1-on-1), Use Cases, Product, Partners, and Trust & FAQ. All of them are read-only text and cards. None lets a visitor *do* anything with the data.

---

## Feature 1: Engagement Replay Studio (recommended, prototype built)

**Core idea & target buyer.** An interactive page where a visitor scrubs a whole event timeline, sees the room's attention curve, and jumps to automatically picked moments ("highest sustained attention", "sustained dip"). In a pilot, each moment links to the matching clip. Buyer: event organizers and conference producers who need to prove which sessions worked to sponsors and executives.

**Why it wins attention and drives pilots.** It shows the *output of a pilot* instead of describing it. An organizer can immediately picture their own keynote on the same screen. The call to action is natural: "Get this report for your event". It also answers the first question buyers ask ("what do I actually get?") without a sales call.

**UX in under 30 seconds.**
1. Page opens with the full 2 h 46 min Tokyo pitch event curve already drawn (0 s).
2. Visitor taps a moment card or drags the scrubber (5 s): the readout shows time, attention index and gaze convergence.
3. A plain-language line explains what that window is and what to check (10 s).
4. "Discuss a Pilot" button (20 s).

**Compliance fit.** Only aggregate focus and gaze-convergence numbers are shown; no faces, no per-person data, no emotion words. The page states the limits itself (the single highest second is a spike at about 20 tracked people, not "99.7% of people focused").

**Implementation scope & assets.**
- Built as a prototype: `public/replay-studio.html` (single file, no dependencies) and `public/assets/pitch-event-timeline.json` (4.7 KB; 30-second averages of Aaryan's `PITCH_EVENT_2HR` visual timeline plus 6 auto-picked moments and the peak).
- To ship: link from Case Studies and Product; add clips per moment once Aaryan's highlight clips and public-use permission arrive; add a second event for comparison. About 1 to 2 days.
- Open points: permission to publish the aggregate curve; confirm that the later part of the event (attention index falls after about 2 h) reflects the audience and not a camera-view change, before showing it to a customer.

---

## Feature 2: Privacy Flight Check

**Core idea & target buyer.** A "what leaves this device?" panel. A visitor starts the live demo on their own webcam and a live data-flow diagram shows, packet by packet, that the video stays in their browser and only a few aggregate numbers are ever produced. Includes a one-click, procurement-ready one-page summary (data collected, retention, lawful-use boundaries). Buyer: enterprise legal, security and procurement teams, and EU or Japanese works-council stakeholders.

**Why it wins attention and drives pilots.** The biggest blocker for this product category is trust, not features. Letting the reviewer *see* the privacy claim hold removes weeks from a security review, and the one-pager is something an internal champion can forward.

**UX in under 30 seconds.** Open the demo, allow camera (5 s), watch "frames kept: 0, faces stored: 0, numbers sent: 5 per second" update (10 s), press "Download privacy summary" (20 s).

**Compliance fit.** This is the compliance story itself. It must repeat only what is verifiably true of the engine, so Aaryan has to confirm what the engine stores and sends before any claim is published (the current `--out-udp` path sends aggregate JSON plus per-face boxes locally; face boxes must be described accurately).

**Implementation scope & assets.** Extends the existing live demo page (counters already exist in the telemetry); one new panel and a static PDF. Needs a written privacy statement signed off by the founders. About 2 days, mostly review time.

---

## Feature 3: Room Signal Planner (pilot estimator)

**Core idea & target buyer.** A three-question planner: event type (keynote, expo booth, training, seminar), audience size and number of sessions. It returns what a pilot would look like: camera placement diagram, which signals are measured, sample report pages, timeline (set-up, event, report) and what the organizer needs to prepare (signage, consent notice). Buyer: event organizers and enterprise L&D buyers evaluating a first pilot.

**Why it wins attention and drives pilots.** It turns a vague "interesting technology" into a concrete, low-risk plan the buyer can screenshot into an internal proposal, and it pre-qualifies the lead (the form submission carries event type, size and date).

**UX in under 30 seconds.** Pick event type (5 s), drag audience-size slider (10 s), plan appears with sample report thumbnail (15 s), "Send this plan to my team" opens the pilot form pre-filled (25 s).

**Compliance fit.** Includes the consent-signage and notice step in every plan; never suggests individual-level reports; excludes workplace and school settings where EU rules forbid inferring emotions, offering only attention-level, group reporting there.

**Implementation scope & assets.** Static page plus a small rules table; reuses the existing Formspree pilot form. Needs three to four sample report images from the Sample Classroom Report and the pitch-event report. About 1 to 2 days.

---

## Feature 4 (bonus): Culture Lens, a generic-emotion-AI audit explorer

**Core idea & target buyer.** An interactive version of the India vs. Japan Bias Audit: pick a culture group and compare how a generic emotion-AI classifier's labels diverge, against DJ Insight's attention signal. It is framed as a critique of generic emotion AI, not as a product feature. Buyer: international enterprise buyers and research partners worried about cross-cultural bias.

**Why it wins attention and drives pilots.** It is a distinctive, evidence-led story no competitor can tell, and it positions DJ Insight as the safe alternative for global rollouts.

**UX in under 30 seconds.** Toggle JP / IN (5 s), see divergence bars animate (15 s), read the one-line takeaway (25 s).

**Compliance fit.** Highest wording risk of the four: the page must never display emotion labels as a product output. Show only aggregate divergence statistics, and say the measures are proxies with no human labels yet (n = 13 JP vs 8 IN clips). Do not build until the founders approve the framing.

**Implementation scope & assets.** Uses Aaryan's `summary.json` and the four charts. Needs permission to publish and a wording review. About 2 days.

---

## Recommendation

Build **Feature 1** first: it is already prototyped with real aggregate data, it needs the least new content, and it is the most direct pilot driver. Do Feature 2 next for enterprise reviews. Feature 3 is the cheapest lead-qualification win. Hold Feature 4 until the framing is approved.

## What the prototype does and does not show

- It uses real aggregate numbers from `PITCH_EVENT_2HR_visual.json`: 9,981 one-second rows averaged to 333 half-minute points. Mean attention index 55. Peak 99.7 at 1:00:02 (verified in the source file).
- It has no video, no faces and no audio. Clips will only be added after Aaryan sends the cut highlights and public-use permission is confirmed.
- Not yet tested on a real phone or in Safari; tested in headless Chromium at 1280 px and 390 px wide.

## Number to reconcile before this goes public

The Tokyo card on `case-studies.html` says **68.6% mean focus**. The source file received from Aaryan (`PITCH_EVENT_2HR_visual.json`, z-scored within the event) has a **mean attention index of 55**. They may be different metrics or different exports; the prototype shows only the file's own numbers and calls them "attention index". Ask Aaryan which one the card should use.
