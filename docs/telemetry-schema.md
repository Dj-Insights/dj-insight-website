# Live Crowd Demo Telemetry (`public/live-crowd-demo.html`)

Two things in this file: the **real packet** from Aaryan's engine (`live_av_fused_v2`), and the older **mock/legacy** format the page still accepts.
The authoritative description of the real packet is [live_telemetry_format.md](live_telemetry_format.md) (written by Aaryan).

## Data path

```
engine (Aaryan, Python)  --UDP 127.0.0.1:5006-->  scripts/udp-ws-bridge.mjs  --WebSocket ws://127.0.0.1:8787-->  page (?ws=ws://127.0.0.1:8787)
```

A browser cannot read UDP, so the bridge forwards each datagram **unchanged**. All interpretation happens in `normalizePacket()` in the page.

## Real packet (`schema_version` starts with `live_av`) - how the page reads it

| Field | Page behaviour |
|---|---|
| `ts` | Unix **seconds** (also accepts ms). Used for the latency pill only. |
| `ts_rel_sec` | Seconds since the engine started. Used to sync a recorded file to the video (replay). |
| `room_focus`, `room_excitement` | **0-100** (not rescaled, only clamped). `null` is valid = "no faces yet": gauges show "—", badge shows "Waiting for faces", the packet still counts as a heartbeat (no Replay fallback). |
| `room_state` | `Enthusiastic`, `Amused`, `Absorbed`, `Attentive`, `Neutral`, `Restless`, `-`. Display text comes from `ROOM_STATE_LABEL` (top of the script): `Amused` is shown as **"Laughter/Buzz"**, `-` as **"Waiting for faces"**, the rest unchanged. An unknown string is shown as-is and logged once with `console.warn`. |
| `event_flag` / `event_label` | `APPLAUSE_DETECTED`, `LAUGHTER_BUZZ`, `SILENT_UNITY` (or `event_label`: "Applause Detected", "Laughter/Buzz", "Silent Unity"). Sent **once per event**, so the page handles it the moment the packet arrives (not through the 190 ms screen throttle). 3 s duplicate guard per event type. |
| `audio_live` | `true` -> status "Live · audio + visual", `false` -> "Live · visual only". |
| `faces_total` | Shown as the face count (falls back to `faces.length`). |
| `faces[].x,y,w,h` | **Fractions 0-1** of the camera picture. Converted to % and drawn in a layer that is sized to the picture (the video's rectangle, or a centred 16:9 "face map" when there is no video). Up to 32 boxes. |
| `faces[].state` | `focused`, `neutral`, `distracted`, `not_scored`. `not_scored` faces are **excluded** from the Focused/Neutral/Distracted percentages, listed after the scored faces in the bars, and show "—". |
| `faces[].focus` | 0-100 or `null` (not scored). |
| `faces[].id` | Integer; shown as `F<id>`. |

Fields the page ignores (kept in recordings): `visual_excitement`, `audio_excitement`, `audio_state`, `stage`, `ts_rel_sec` (live).

## Legacy / mock packet (no `schema_version`)

`ts`, `room_focus`, `room_excitement` (0-100, or 0-1), `room_state`, `faces[]` (`id`, `focus`, `excitement`, `state`, `box:{x,y,w,h}` in %), `event_flag` (display names). `room_focus` / `room_excitement` are required (packet dropped if missing). Produced by `scripts/mock-telemetry-server.mjs`.

## Recorded replay (`public/assets/c07-telemetry.json`)

Created by `scripts/record-telemetry.mjs` (see the runbook). Format: `{"offset_s": 0, "packets": [ ...raw packets... ]}`; a plain array of packets is also accepted.
Sync rule: video time = `packet.ts_rel_sec - first.ts_rel_sec + offset_s` (falls back to `ts` differences). If the telemetry starts later or earlier than the video, change `offset_s` in the file.
The clip is `public/assets/C07_demo_2min_720p.mp4` (or `.webm`). Without both files the replay shows the sample clip.

## Still to confirm with Aaryan (sole owner of the AV stream)

- The demo-day start command (runbook has the one from `run_av_demo.py`'s own instructions).
- Whether the engine will also run a "clap" step at the start of a live demo (it fixes the stage direction at the first clap when `--stage auto`).
- If their `room_state` names ever change, update `ROOM_STATES` / `ROOM_STATE_LABEL` in the page.
