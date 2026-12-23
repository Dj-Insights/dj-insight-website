# Live Crowd Demo Telemetry Schema (`public/live-crowd-demo.html`)

This document describes the packet contract currently accepted by `normalizePacket(raw)` and `enterReplay()` in [live-crowd-demo.html](file:///d:/Self%20Projects/dj-insight-website/public/live-crowd-demo.html).

## Envelope

The page accepts either a flat JSON object or `{ "data": { ... } }`.

## Top-Level Fields

| Field | Accepted Type / Rule | Fallback / Behavior | Confirmation |
|---|---|---|---|
| `ts` | Finite number in epoch milliseconds (`>= 1e11`) or epoch seconds (`0 < ts < 1e11`, multiplied by `1000`). | Defaults to `Date.now()` if missing/invalid. | **TO CONFIRM WITH AARYAN/VASU**: Exact timestamp unit (ms vs. s) and clock sync expectation. |
| `room_focus` | Finite number. Values `<= 1` are treated as `0–1` and multiplied by `100`; values `> 1` are treated as `0–100`. Clamped to `[0, 100]`. | Required. Packets with `null`, `""`, boolean, or non-finite `room_focus` are dropped (`invalidSince` recorded). | **TO CONFIRM WITH AARYAN/VASU**: Whether live stream emits `0–1` or `0–100` (note: `1` is scaled to `100%`, `1.5` stays `1.5%`). |
| `room_excitement` | Finite number. Same `0–1` vs. `0–100` rule and `[0, 100]` clamp as `room_focus`. | Required. Packets with invalid `room_excitement` are dropped. | **TO CONFIRM WITH AARYAN/VASU**: Whether live stream emits `0–1` or `0–100`. |
| `room_state` | String in `['Absorbed', 'Attentive', 'Enthusiastic', 'Restless']`. | If missing or unknown, falls back to `crowdState(room_focus, room_excitement)`. | **TO CONFIRM WITH AARYAN/VASU**: Exact list of room state labels emitted by the pipeline. |
| `faces` | Array of face objects. | If missing or non-array, defaults to `[]` (`0` faces, `0%` split). | **TO CONFIRM WITH AARYAN/VASU**: Whether `faces` is always present or omitted when empty. |
| `event_flag` | String or array of strings, filtered to `['Applause Detected', 'Laughter/Buzz', 'Silent Unity']`. | If missing, `null`, or unrecognized, ignored (no ticker item). Deduplicated per event name for `3000 ms`. | **TO CONFIRM WITH AARYAN/VASU**: Exact event string names and single-string vs. array format. |

## Face Object (`faces[]`)

| Field | Accepted Type / Rule | Fallback / Behavior | Confirmation |
|---|---|---|---|
| `id` | String or number. | Defaults to array index `i` (displayed as `F{i+1}` if `id` is nullish in `updateFaces`). | **TO CONFIRM WITH AARYAN/VASU**: Track ID format (`F1` vs. numeric track ID). |
| `focus` | Finite number (`0–1` or `0–100` rule, clamped `[0, 100]`). | `null` renders bar width `0%` and label `0`. | **TO CONFIRM WITH AARYAN/VASU**: Per-face score range (`0–1` vs. `0–100`). |
| `excitement` | Finite number (`0–1` or `0–100` rule, clamped `[0, 100]`). | Stored on normalized face object. | **TO CONFIRM WITH AARYAN/VASU**: Whether per-face excitement is emitted. |
| `state` | String (case-insensitive substring match: `distract` -> Distracted, `focus` or `attent` -> Focused, else Neutral). | Defaults to `'Neutral'`. | **TO CONFIRM WITH AARYAN/VASU**: Exact per-face state strings. |
| `box` | `{ x, y, w, h }` with finite numeric values in `%` (`w > 0`, `h > 0`). | If missing or invalid, no `.face-box` is drawn for that face. Up to 32 boxes rendered. | **TO CONFIRM WITH AARYAN/VASU**: Bounding box coordinate format (`%` `0–100` vs. normalized `0–1` vs. pixels). |
