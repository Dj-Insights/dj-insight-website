# Live telemetry format — `live_av_fused_v2`

Sent by `src/live/live_crowd_demo.py --out-udp <host>:<port>` (or `run_av_demo.py ... --out-udp <host>:<port>`):
**one JSON packet every 200 ms (5 Hz), over UDP**, one packet per datagram, UTF-8.
It combines the visual demo (faces, Focus) with Vasu's live audio (`live_audio_demo.py`, `live_av_v2`).
If the audio stops, packets keep coming with `audio_live: false` (visual only).

## Example

```json
{
  "schema_version": "live_av_fused_v2",
  "ts": 1798002253.928,
  "ts_rel_sec": 12.6,
  "room_focus": 66.4,
  "room_excitement": 46.0,
  "room_state": "Enthusiastic",
  "event_flag": "APPLAUSE_DETECTED",
  "event_label": "Applause Detected",
  "visual_excitement": 28.3,
  "audio_excitement": 53.0,
  "audio_live": true,
  "audio_state": "Applause",
  "stage": "from clap at 9 s (audio)",
  "faces_total": 27,
  "faces": [
    {"id": 14, "x": 0.933, "y": 0.5576, "w": 0.0258, "h": 0.0539,
     "state": "focused", "focus": 99.4, "excitement": 31.6},
    {"id": 31, "x": 0.412, "y": 0.4410, "w": 0.0141, "h": 0.0260,
     "state": "not_scored", "focus": null, "excitement": null}
  ]
}
```

## Fields

| Field | Type | Meaning |
|---|---|---|
| `schema_version` | string | always `live_av_fused_v2` |
| `ts` | number | Unix time in seconds (sender's clock) |
| `ts_rel_sec` | number | seconds since the demo started |
| `room_focus` | number 0–100 or null | share of the room watching the stage (%), smoothed |
| `room_excitement` | number 0–100 or null | room excitement (%): half audio + half visual when audio is live, else visual only |
| `room_state` | string | one of `Enthusiastic`, `Amused`, `Absorbed`, `Attentive`, `Neutral`, `Restless`, `-` (no faces yet) |
| `event_flag` | string or null | `APPLAUSE_DETECTED`, `LAUGHTER_BUZZ` or `SILENT_UNITY`; **sent once per event** (in one packet), null otherwise |
| `event_label` | string or null | ticker text: `Applause Detected`, `Laughter/Buzz`, `Silent Unity` |
| `visual_excitement` | number 0–100 or null | excitement from faces and movement only |
| `audio_excitement` | number 0–100 or null | Vasu's audio excitement; null when audio is not live |
| `audio_live` | bool | true when audio packets arrived in the last 1.5 s |
| `audio_state` | string or null | Vasu's audio room state: `Quiet/Absorbed`, `Speech`, `Laughter/Buzz`, `Applause` |
| `stage` | string | where the stage direction came from: `start`, or `from clap at N s (audio|video)` |
| `faces_total` | int | faces on screen |
| `faces[]` | list | one entry per face on screen |
| `faces[].id` | int | stays the same while the face is tracked |
| `faces[].x, y, w, h` | number 0–1 | box as a fraction of the picture width/height (top-left corner + size) |
| `faces[].state` | string | `focused` (green), `neutral` (yellow), `distracted` (red), `not_scored` (grey: too small) |
| `faces[].focus` | number 0–100 or null | that face's Focus; null when not scored |
| `faces[].excitement` | number 0–100 or null | that face's Excitement |

## Room state rules

| Room state | When |
|---|---|
| Enthusiastic | audio hears applause (or, without audio, visual excitement ≥ 50 %) |
| Amused | audio hears laughter / buzz |
| Absorbed | Focus ≥ 60 % and the room is quiet |
| Attentive | Focus ≥ 60 % (speech) |
| Neutral | Focus 40–60 % |
| Restless | Focus < 40 % |

## Receiving it (Python example)

```python
import json, socket
s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
s.bind(("127.0.0.1", 5006))
while True:
    pkt = json.loads(s.recvfrom(65535)[0])
    print(pkt["room_focus"], pkt["room_excitement"], pkt["room_state"], pkt["event_label"])
```

A browser page cannot read UDP directly: the website's server (or a small bridge) receives the
packets and passes them to the page, e.g. over a WebSocket. A WebSocket output from the demo itself
can be added if that is easier for the website.
