#!/usr/bin/env python3
"""
live_crowd_demo.py - Live Crowd Sentiment Demo (v0, 21 Dec 2026).

Every face in a live camera (or a video played in real time) gets a smoothed Focus (0-100 %) and
Excitement (0-100 %) score, and the room gets one Focus and one Excitement gauge.

    python src/live/live_crowd_demo.py --source 0                          # webcam
    python src/live/live_crowd_demo.py --source data/processed/JP_PITCH_2HR_C07.mp4 --det-width 1920
    python src/live/live_crowd_demo.py --source 0 --device cuda            # YuNet on the GPU (ONNX Runtime)
    python src/live/live_crowd_demo.py --source clip.mp4 --headless --max-seconds 30   # telemetry only

Keys: q / Esc quit, c re-calibrate the stage direction, s save a screenshot.

Pipeline (three threads, so a slow model never freezes the picture):
  capture   reads the camera / video at its own rate and keeps ONLY the newest frame (stale frames
            are dropped, never queued, so there is no growing lag)
  inference takes the newest frame: YuNet faces -> IoU tracker (stable IDs, same tracker as v1.2)
            -> 5-point head pose (solvePnP, same as v1.2) -> MediaPipe Face Landmarker on the larger
            faces every N-th cycle (iris gaze + blendshapes) -> motion energy around each head
  render    main loop: draws the newest results on the newest frame at the display rate

Stability (the roadmap's "inconsistency" problem):
  - no raw single-frame value is ever shown: yaw, pitch, Focus and Excitement are One-Euro filtered
    per track (smooth when still, still responsive to real head turns)
  - a face's state (Focused / Distracted) flips only after 3 inference cycles in a row agree, with a
    dead band between 40 % and 60 % (hysteresis), so scores do not flicker
Fairness: Excitement is measured against each person's own rolling resting baseline (10th percentile
of the last 30 s), so naturally expressive or stoic faces do not skew the room.

Focus: angle between the face's (eye or head) direction and the stage direction. The stage
direction is learned in the first --calib seconds as the median direction of all faces (or the
camera, --stage camera, for a presenter-facing webcam). 100 % inside 15 deg, 0 % beyond 40 deg.
Excitement: 0.6 x expression (smile 0.45, jaw open 0.30, brow raise 0.15, cheek squint 0.10, above
the person's baseline) + 0.4 x head/shoulder motion above the person's baseline. Faces too small
for MediaPipe use motion only.
"""
from __future__ import annotations

import argparse
import collections
import csv
import json
import os
import socket
import math
import sys
import threading
import time
from pathlib import Path

import cv2
import numpy as np

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
for p in (ROOT / "src" / "gaze", ROOT / "src" / "gpu"):
    sys.path.insert(0, str(p))

import gaze_extractor as gx   # noqa: E402  (IoUTracker, head_pose, models, EyeGaze - unchanged v1.2 code)

YUNET = ROOT / "models" / "face_detection_yunet_2023mar.onnx"
EXPR_W = {"smile": 0.45, "jaw": 0.30, "brow": 0.15, "cheek": 0.10}
BS = {"smile": ["mouthSmileLeft", "mouthSmileRight"], "jaw": ["jawOpen"],
      "brow": ["browInnerUp", "browOuterUpLeft", "browOuterUpRight"], "cheek": ["cheekSquintLeft", "cheekSquintRight"]}


# =============================================================================== smoothing
class OneEuro:
    """One-Euro filter (Casiez et al. 2012): low cut-off when the signal is still (no jitter), higher
    cut-off when it moves fast (little lag). t in seconds."""

    def __init__(self, min_cutoff=1.0, beta=0.05, d_cutoff=1.0):
        self.min_cutoff, self.beta, self.d_cutoff = min_cutoff, beta, d_cutoff
        self.x = self.dx = self.t = None

    @staticmethod
    def _alpha(cutoff, dt):
        tau = 1.0 / (2 * math.pi * cutoff)
        return 1.0 / (1.0 + tau / max(dt, 1e-3))

    def __call__(self, x, t):
        if x is None or not np.isfinite(x):
            return self.x
        if self.x is None:
            self.x, self.dx, self.t = x, 0.0, t
            return x
        dt = max(t - self.t, 1e-3)
        dx = (x - self.x) / dt
        self.dx += self._alpha(self.d_cutoff, dt) * (dx - self.dx)
        cutoff = self.min_cutoff + self.beta * abs(self.dx)
        self.x += self._alpha(cutoff, dt) * (x - self.x)
        self.t = t
        return self.x


class Hysteresis:
    """Focused / Neutral / Distracted with a dead band; a new state must hold for at least `confirm`
    inference cycles AND `hold_s` seconds before it is shown (so it never flickers)."""

    def __init__(self, hi=0.65, lo=0.35, confirm=3, hold_s=1.0):
        self.hi, self.lo, self.confirm, self.hold_s = hi, lo, confirm, hold_s
        self.state, self.cand, self.count, self.since, self.flips = "neutral", None, 0, 0.0, 0

    def __call__(self, v, t):
        if v is None:
            return self.state
        want = "focused" if v >= self.hi else "distracted" if v <= self.lo else self.state
        if want == self.state:
            self.cand, self.count = None, 0
        elif want == self.cand:
            self.count += 1
            if self.count >= self.confirm and t - self.since >= self.hold_s:
                if self.state != "neutral":
                    self.flips += 1
                self.state, self.cand, self.count = want, None, 0
        else:
            self.cand, self.count, self.since = want, 1, t
        return self.state


# =============================================================================== per-track state
class Track:
    def __init__(self, tid):
        self.tid = tid
        self.f_yaw, self.f_pitch = OneEuro(0.8, 0.02), OneEuro(0.8, 0.02)
        self.f_focus, self.f_exc = OneEuro(0.2, 0.3), OneEuro(0.3, 0.3)
        self.state = Hysteresis()
        self.expr_hist = collections.deque(maxlen=600)          # ~30 s at 20 inference cycles/s
        self.motion_hist = collections.deque(maxlen=600)
        self.box = None
        self.px = 0.0
        self.tier = "presence"
        self.yaw = self.pitch = None
        self.focus = self.exc = None
        self.expr = None
        self.last_seen = 0.0
        self.prev_patch = None
        # looking down, judged against this person's OWN normal (23 Dec): mesh head pitch + eyes-down score
        self.pitch_hist = collections.deque(maxlen=300)
        self.eyes_hist = collections.deque(maxlen=300)
        self.down_t = -1e9                 # when the mesh last saw this face
        self.gaze_hist = collections.deque(maxlen=300)   # eye-gaze pitch (head + iris), faces with clear eyes
        self.gaze_t = -1e9
        self.looking_down = False


def baseline(hist, q):
    return float(np.percentile(hist, q)) if len(hist) >= 10 else None


# =============================================================================== the engine
class Engine:
    def __init__(self, a):
        self.a = a
        self.tracker = gx.IoUTracker(iou_thr=0.3, max_missing=a.max_missing)
        self.tracks: dict[int, Track] = {}
        self.eye = None
        if not a.no_mediapipe:
            try:
                self.eye = gx.EyeGaze()
            except Exception as e:                           # noqa: BLE001
                print(f"[warn] MediaPipe unavailable ({e.__class__.__name__}): head pose + motion only")
        self.det = None
        self.det_size = None
        self.gpu_det = None
        if a.device == "cuda":
            try:
                import gpu_frontend as gf
                self.gf = gf
                self.gpu_xp = gf.XP("torch", "cuda")
            except Exception as e:                           # noqa: BLE001
                print(f"[warn] GPU path unavailable ({e!r}): YuNet on the CPU")
                a.device = "cpu"
        self.anchor = None if a.stage == "auto" else (0.0, 0.0)
        self.zone_anchor = {}
        self.frame_w = 1
        self.frame_h = 1
        self.seat_cells, self.seat_res, self.seat_cell = {}, (1280, 720), 20
        if a.normals:
            nm = json.loads(Path(a.normals).read_text())
            self.seat_cells, self.seat_res, self.seat_cell = nm["cells"], tuple(nm["res"]), nm["cell_px"]
            print(f"[ok] seat normals: {len(self.seat_cells)} seats from {nm['event']} "
                  f"({nm['first_clap']['piece']} -> {nm['last_clap']['piece']})")
        self.calib = []
        self.calib_until = None
        # stage direction from the room's first clap (23 Dec): until then the first-seconds estimate is temporary
        self.clap_state, self.clap_run, self.clap_t, self.clap_samples = None, 0, None, []
        self.stage_src = "start"
        self.clap_by = "video"
        # audio (Vasu's live_audio_demo.py over UDP, see audio_link.py); None = visual only
        self.audio = None
        self.av = {"audio": False, "audio_exc": None, "audio_state": None, "visual_exc": None, "room_state": "-"}
        self.last_flag, self.last_flag_t = None, -1e9
        self.cycle = 0
        self.room_focus = OneEuro(0.3, 0.0)
        self.room_exc = OneEuro(0.3, 0.0)
        self.history = collections.deque(maxlen=600)
        self.prev_gray = None

    # ---- detection
    def _detect(self, frame):
        H, W = frame.shape[:2]
        s = min(1.0, self.a.det_width / W)
        img = frame if s == 1.0 else cv2.resize(frame, None, fx=s, fy=s, interpolation=cv2.INTER_AREA)
        h, w = img.shape[:2]
        if self.a.device == "cuda":
            if self.gpu_det is None or self.det_size != (w, h):
                self.gpu_det = self.gf.YuNetORT(w, h, self.a.score, 0.3, 5000, xp=self.gpu_xp, use_cuda=True)
                self.det_size = (w, h)
            faces = self.gpu_det.detect(self.gpu_xp.asarray(img, "uint8"))
        else:
            if self.det is None or self.det_size != (w, h):
                self.det = cv2.FaceDetectorYN.create(str(YUNET), "", (w, h), self.a.score, 0.3, 5000)
                self.det_size = (w, h)
            faces = self.det.detect(img)[1]
        if faces is None:
            return []
        faces = np.asarray(faces, dtype=np.float32).copy()
        faces[:, :14] /= s
        return faces

    # ---- one inference cycle
    def step(self, frame, t):
        self.cycle += 1
        H, W = frame.shape[:2]
        self.frame_w, self.frame_h = W, H
        K = gx.camera_matrix(W, H)
        faces = self._detect(frame)
        boxes = [tuple(f[:4].tolist()) for f in faces]
        ids = self.tracker.update(boxes)
        gray = cv2.cvtColor(cv2.resize(frame, (W // 4, H // 4), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY)
        cam = 0.0
        if self.prev_gray is not None and self.prev_gray.shape == gray.shape:
            cam = float(np.median(cv2.absdiff(gray, self.prev_gray)))      # whole-picture change (shake / lights)
        run_mp = self.eye is not None and (self.cycle % self.a.mp_every == 0)
        mp_faces = sorted(range(len(faces)), key=lambda i: -min(faces[i][2], faces[i][3]))[: self.a.mp_max]
        seen = set()
        for i, (f, tid) in enumerate(zip(faces, ids)):
            tr = self.tracks.setdefault(tid, Track(tid))
            seen.add(tid)
            x, y, w, h = f[:4]
            tr.box, tr.px, tr.last_seen = (x, y, w, h), float(min(w, h)), t
            yaw = pitch = None
            tr.tier = "presence"
            if tr.px >= gx.TIER2_MIN_PX:
                k = f[4:14].reshape(5, 2).astype(np.float64).copy()
                if k[0, 0] > k[1, 0]:
                    k[[0, 1]] = k[[1, 0]]
                if k[3, 0] > k[4, 0]:
                    k[[3, 4]] = k[[4, 3]]
                hy, hp, _ = gx.head_pose(gx.MODEL_5, k, K)
                if np.isfinite(hy):
                    yaw, pitch, tr.tier = hy, hp, "head"
                if run_mp and i in mp_faces and tr.px >= min(self.a.mp_min_px, self.a.down_min_px):
                    r = self.eye(frame, (x, y, w, h))
                    if r is not None:
                        mesh, bs = r
                        hy6, hp6, _ = gx.head_pose(gx.MODEL_6, mesh[gx.MESH_6], K)
                        if np.isfinite(hp6):                                  # per-person looking-down history
                            tr.pitch_hist.append(float(hp6))
                            ed = float(np.mean([bs.get("eyeLookDownLeft", 0.0), bs.get("eyeLookDownRight", 0.0)])) if bs else np.nan
                            tr.eyes_hist.append(ed)
                            tr.down_t = t
                        if np.isfinite(hy6) and tr.px >= self.a.mp_min_px:
                            ih, iv = gx.iris_offsets(mesh)
                            fade = float(np.clip(1 - (abs(hy6) - 30) / 30, 0, 1))
                            yaw = float(np.clip(hy6 + gx.EYE_YAW_GAIN * ih * fade, -85, 85))
                            pitch = float(np.clip(hp6 - gx.EYE_PITCH_GAIN * iv * fade, -70, 70))
                            tr.tier = "eye"
                            tr.gaze_hist.append(pitch)                      # where the EYES point, for looking down
                            tr.gaze_t = t
                        if bs and tr.px >= self.a.mp_min_px:
                            e = sum(EXPR_W[g] * np.mean([bs.get(n, 0.0) for n in BS[g]]) for g in BS)
                            tr.expr = float(e)
                            tr.expr_hist.append(tr.expr)
            # motion energy: change inside the head + shoulders box, minus the whole-picture change
            x0, x1 = int(max(0, (x - 0.2 * w) / 4)), int(min(gray.shape[1], (x + 1.2 * w) / 4))
            y0, y1 = int(max(0, (y - 0.2 * h) / 4)), int(min(gray.shape[0], (y + 1.3 * h) / 4))
            motion = None
            if x1 - x0 >= 2 and y1 - y0 >= 2 and self.prev_gray is not None and self.prev_gray.shape == gray.shape:
                d = cv2.absdiff(gray[y0:y1, x0:x1], self.prev_gray[y0:y1, x0:x1])
                motion = max(0.0, float(d.mean()) - cam)
                tr.motion_hist.append(motion)
            self._score(tr, yaw, pitch, motion, t)
        self.prev_gray = gray
        for tid in [k for k, tr in self.tracks.items() if t - tr.last_seen > self.a.forget_s]:
            del self.tracks[tid]
        flags = self.audio.take_flags() if self.audio is not None else []
        if flags:
            self.last_flag, self.last_flag_t = flags[-1], t
        if ("APPLAUSE_DETECTED" in flags and self.a.stage == "auto" and self.a.stage_from == "clap"
                and self.clap_state is None and t >= self.a.clap_after):          # the microphone heard the clap
            self.clap_state, self.clap_t, self.clap_samples, self.clap_by = "collecting", t, [], "audio"
            print(f"[stage] applause heard at {t:.1f} s (audio) - reading the stage direction")
        if self.a.stage == "auto" and self.a.stage_from == "clap" and self.clap_state != "locked":
            self._clap_watch(t, seen)
        self._room(t, seen)

    def _score(self, tr, yaw, pitch, motion, t):
        tr.yaw = tr.f_yaw(yaw, t) if yaw is not None else tr.yaw
        tr.pitch = tr.f_pitch(pitch, t) if pitch is not None else tr.pitch
        # stage direction: median of everyone in the first seconds (auto) or the camera
        if self.anchor is None:
            if self.calib_until is None:
                self.calib_until = t + self.a.calib
            if yaw is not None:
                self.calib.append((yaw, pitch, self._zone(tr)))
            if t >= self.calib_until and len(self.calib) >= 10:
                c = np.array(self.calib)
                self.anchor = (float(np.median(c[:, 0])), float(np.median(c[:, 1])))
                for z in range(self.a.zones):                  # each zone of the room has its own stage direction
                    cz = c[c[:, 2] == z]
                    if len(cz) >= 8:
                        self.zone_anchor[z] = (float(np.median(cz[:, 0])), float(np.median(cz[:, 1])))
        ref = self.zone_anchor.get(self._zone(tr), self.anchor) or (0.0, 0.0)
        if tr.yaw is not None and tr.tier != "presence":
            miss = math.hypot(tr.yaw - ref[0], tr.pitch - ref[1])
            raw = float(np.clip((self.a.cone_out - miss) / (self.a.cone_out - self.a.cone_in), 0, 1))
            floor = ref[1] if (self.anchor is not None and self.a.stage == "auto") else None   # webcam: no floor
            tr.looking_down = self._looking_down(tr, t, floor)
            if tr.looking_down:
                raw = 0.0
            tr.focus = tr.f_focus(raw, t)
        tr.state(tr.focus, t)
        parts, wts = [], []
        b = baseline(tr.expr_hist, 10)
        if tr.expr is not None and b is not None:
            parts.append(float(np.clip((tr.expr - b) / 0.25, 0, 1)))
            wts.append(0.6)
        mb = baseline(tr.motion_hist, 50)
        tr.mratio = motion / (mb + 0.3) if motion is not None and mb is not None else None   # movement vs own normal
        if motion is not None and mb is not None:
            parts.append(float(np.clip((motion / (mb + 0.3) - 1) / 3, 0, 1)))
            wts.append(0.4)
        if parts:
            tr.exc = tr.f_exc(float(np.dot(parts, wts) / sum(wts)), t)

    def _seat_normal(self, tr):
        """This seat's normal learned from the whole event (learn_seat_normals.py), or None."""
        if not self.seat_cells:
            return None
        x, y, w, h = tr.box
        sx, sy = self.seat_res[0] / self.frame_w, self.seat_res[1] / self.frame_h
        cx, cy = int((x + w / 2) * sx // self.seat_cell), int((y + h / 2) * sy // self.seat_cell)
        c = self.seat_cells.get(f"{cx},{cy}")
        if c is not None:
            return c
        near = [self.seat_cells.get(f"{cx + i},{cy + j}") for i in (-1, 0, 1) for j in (-1, 0, 1) if i or j]
        near = [n for n in near if n]
        if not near:
            return None
        out = {}
        for key, nk in (("head_up", "n_head"), ("gaze_up", "n_gaze")):
            v = [(n[key], n.get(nk, 1)) for n in near if key in n]
            if v:
                out[key] = sum(a * b for a, b in v) / sum(b for _, b in v)
        e = [n["eyes_norm"] for n in near if "eyes_norm" in n]
        if e:
            out["eyes_norm"] = float(np.median(e))
        return out or None

    def _looking_down(self, tr, t, stage_pitch=None):
        """Looking clearly lower than this person's normal.
        Normal = this seat's normal over the whole event (--normals), else the person's own readings so far.
        Faces with clear eyes (eye tier): only where the EYES point (head + iris) - a lowered head
        with eyes up at the stage is still watching. Smaller faces: head tilt + eyes-down score.
        Only for faces the MediaPipe mesh has read recently; others are judged as before."""
        sn = self._seat_normal(tr) or {}
        need = self.a.down_min_samples

        def upright(hist, key):
            if key in sn:
                up = sn[key]
            elif len(hist) >= need:
                up = float(np.percentile(np.array(hist), 80))
            else:
                return None
            return max(up, stage_pitch) if stage_pitch is not None else up

        if t - tr.gaze_t <= 2.0 and len(tr.gaze_hist) >= 3:
            up = upright(tr.gaze_hist, "gaze_up")
            if up is not None:
                return bool(up - np.median(list(tr.gaze_hist)[-3:]) >= self.a.down_deg)
        if t - tr.down_t > 2.0 or len(tr.pitch_hist) < 3:
            return False
        up = upright(tr.pitch_hist, "head_up")
        if up is not None and up - np.median(list(tr.pitch_hist)[-3:]) >= self.a.down_deg:
            return True
        e = np.array(tr.eyes_hist, dtype=float)
        e = e[np.isfinite(e)]
        if len(e) >= 3:
            norm = sn.get("eyes_norm", np.percentile(e, 20) if len(e) >= need else None)
            if norm is not None and np.median(e[-3:]) - norm >= self.a.eyes_rise:
                return True
        return False

    def _clap_watch(self, t, seen):
        """First clap = many faces suddenly moving far more than their own normal at the same time.
        Then take everyone's head direction for --clap-window seconds; the medians become the stage, fixed."""
        live = [tr for tid, tr in self.tracks.items() if tid in seen]
        if self.clap_state is None:
            rs = [tr.mratio for tr in live if getattr(tr, "mratio", None) is not None]
            if t < self.a.clap_after or len(rs) < self.a.clap_min_faces:
                return
            frac = float(np.mean([r >= self.a.clap_ratio for r in rs]))
            self.clap_run = self.clap_run + 1 if frac >= self.a.clap_frac else 0
            if self.clap_run >= 3:
                self.clap_state, self.clap_t, self.clap_samples, self.clap_by = "collecting", t, [], "video"
                print(f"[stage] clap detected at {t:.1f} s ({frac:.0%} of faces moving) - reading the stage direction")
            return
        for tr in live:                                    # collecting
            if tr.yaw is not None and tr.tier != "presence" and not tr.looking_down:
                self.clap_samples.append((tr.yaw, tr.pitch, self._zone(tr)))
        if t - self.clap_t < self.a.clap_window:
            return
        c = np.array(self.clap_samples)
        if len(c) < 10:
            self.clap_state, self.clap_run = None, 0      # too few faces: wait for the next clap
            return
        self.anchor = (float(np.median(c[:, 0])), float(np.median(c[:, 1])))
        self.zone_anchor = {}
        for z in range(self.a.zones):
            cz = c[c[:, 2] == z]
            if len(cz) >= 8:
                self.zone_anchor[z] = (float(np.median(cz[:, 0])), float(np.median(cz[:, 1])))
        self.clap_state, self.stage_src = "locked", f"from clap at {self.clap_t:.0f} s ({self.clap_by})"
        print(f"[stage] fixed from the clap: yaw {self.anchor[0]:+.0f}, pitch {self.anchor[1]:+.0f} "
              f"({len(c)} readings, {len(self.zone_anchor)} zones)")

    def _zone(self, tr):
        x, y, w, h = tr.box
        return int(np.clip((x + w / 2) / self.frame_w * self.a.zones, 0, self.a.zones - 1))

    def _room(self, t, seen):
        tw = {"eye": 1.0, "head": 0.6}
        fs = [(tr.focus, tw[tr.tier]) for tid, tr in self.tracks.items() if tid in seen and tr.focus is not None and tr.tier in tw]
        es = [tr.exc for tid, tr in self.tracks.items() if tid in seen and tr.exc is not None]
        rf = sum(v * w for v, w in fs) / sum(w for _, w in fs) if fs else None
        re_ = float(np.mean(es)) if es else None
        rf = self.room_focus(rf, t) if rf is not None else self.room_focus.x
        re_ = self.room_exc(re_, t) if re_ is not None else self.room_exc.x
        ap = self.audio.latest() if self.audio is not None else None
        ae = astate = None
        fused = re_
        if ap is not None:                                   # audio + visual excitement
            ae = float(np.clip(float(ap.get("audio_excitement", 0.0)) / 100.0, 0, 1))
            astate = ap.get("room_state")
            fused = ae if re_ is None else self.a.audio_weight * ae + (1 - self.a.audio_weight) * re_
        self.av = {"audio": ap is not None, "audio_exc": ae, "audio_state": astate, "visual_exc": re_,
                   "room_state": self._room_state(rf, fused, astate)}
        self.history.append((t, rf, fused))

    @staticmethod
    def _room_state(rf, ex, astate):
        """One label for the room (Vasu's crowd-emotion names). Audio decides applause/laughter;
        visual Focus decides attentive/absorbed vs restless. Without audio: visual only."""
        if astate == "Applause":
            return "Enthusiastic"
        if astate == "Laughter/Buzz":
            return "Amused"
        if astate is None and ex is not None and ex >= 0.5:
            return "Enthusiastic"
        if rf is None:
            return "-"
        if rf >= 0.6:
            return "Absorbed" if astate == "Quiet/Absorbed" else "Attentive"
        if rf < 0.4:
            return "Restless"
        return "Neutral"

    def snapshot(self, t_now):
        """What the display needs, copied once per cycle (the display never waits for the model)."""
        live = [tr for tr in self.tracks.values() if tr.box is not None and t_now - tr.last_seen < 0.5]
        return {"tracks": [(tr.box, tr.px, tr.state.state, tr.focus, tr.exc, tr.tier) for tr in live
                           ],
                "ids": [tr.tid for tr in live],
                "history": list(self.history)[-600:], "anchor": self.anchor, "stage_src": self.stage_src,
                "clap_state": self.clap_state, "av": dict(self.av), "flag": (self.last_flag, self.last_flag_t),
                "t": t_now,
                "n_tracks": sum(1 for tr in self.tracks.values() if t_now - tr.last_seen < 1e-6), "flips": sum(tr.state.flips for tr in self.tracks.values())}

    def recalibrate(self):
        self.anchor = None if self.a.stage == "auto" else (0.0, 0.0)
        self.zone_anchor = {}
        self.calib, self.calib_until = [], None
        self.clap_state, self.clap_run, self.clap_t, self.clap_samples = None, 0, None, []
        self.stage_src = "start"
        self.clap_by = "video"


# =============================================================================== threads
class Capture(threading.Thread):
    """Keeps only the newest frame. A video file is played at its own speed (like a camera)."""

    def __init__(self, src, loop=False):
        super().__init__(daemon=True)
        self.cap = cv2.VideoCapture(int(src) if str(src).isdigit() else str(src))
        if not self.cap.isOpened():
            raise IOError(f"cannot open {src}")
        self.is_file = not str(src).isdigit()
        self.fps = self.cap.get(cv2.CAP_PROP_FPS) or 30.0
        self.loop = loop
        self.lock = threading.Lock()
        self.frame, self.idx, self.t_cap = None, -1, 0.0
        self.running, self.ended = True, False
        self.dropped = 0

    def run(self):
        t0, n = time.perf_counter(), 0
        while self.running:
            ok, f = self.cap.read()
            if not ok:
                if self.is_file and self.loop:
                    self.cap.set(cv2.CAP_PROP_POS_FRAMES, 0)
                    t0, n = time.perf_counter(), 0
                    continue
                self.ended = True
                break
            n += 1
            if self.is_file:                                      # real-time playback
                wait = t0 + n / self.fps - time.perf_counter()
                if wait > 0:
                    time.sleep(wait)
            with self.lock:
                if self.frame is not None and self.idx > getattr(self, "consumed", -1):
                    self.dropped += 1
                self.frame, self.idx, self.t_cap = f, self.idx + 1, time.perf_counter()

    def latest(self):
        with self.lock:
            return self.frame, self.idx, self.t_cap


class Inference(threading.Thread):
    def __init__(self, cap: Capture, eng: Engine):
        super().__init__(daemon=True)
        self.cap, self.eng = cap, eng
        self.running = True
        self.lock = threading.Lock()
        self.result_idx, self.latency_ms, self.cycle_ms = -1, 0.0, 0.0
        self.times = collections.deque(maxlen=30)
        self.t0 = None
        self.snap = {"tracks": [], "history": [], "anchor": None, "n_tracks": 0, "flips": 0,
                     "av": {"audio": False, "room_state": "-"}, "flag": (None, -1e9), "t": 0.0}

    def run(self):
        last = -1
        while self.running:
            frame, idx, t_cap = self.cap.latest()
            if frame is None or idx == last:
                time.sleep(0.002)
                if self.cap.ended and idx == last:
                    break
                continue
            last = idx
            self.cap.consumed = idx
            if self.t0 is None:
                self.t0 = t_cap
            s = time.perf_counter()
            self.eng.step(frame, t_cap - self.t0)
            self.snap = self.eng.snapshot(t_cap - self.t0)          # one reference swap: no waiting
            e = time.perf_counter()
            self.cycle_ms = 1000 * (e - s)
            self.latency_ms = 1000 * (e - t_cap)
            self.times.append(e)
            self.result_idx = idx

    def fps(self):
        return (len(self.times) - 1) / (self.times[-1] - self.times[0]) if len(self.times) > 1 and self.times[-1] > self.times[0] else 0.0


# =============================================================================== drawing
COL = {"focused": (80, 200, 60), "neutral": (40, 200, 230), "distracted": (60, 60, 230)}


def bar(img, x, y, w, h, v, col, label):
    cv2.rectangle(img, (x, y), (x + w, y + h), (60, 60, 60), -1)
    if v is not None:
        cv2.rectangle(img, (x, y), (x + int(w * v), y + h), col, -1)
    cv2.putText(img, f"{label} {'--' if v is None else f'{100 * v:3.0f}%'}", (x + 6, y + h - 6),
                cv2.FONT_HERSHEY_SIMPLEX, 0.55, (255, 255, 255), 1, cv2.LINE_AA)


def draw(frame, eng: Engine, inf: Inference, render_fps, display_width=1280, show_labels_px=28):
    """Draws at display size (cheap): boxes, per-face Focus / Excitement bars, room panel, telemetry."""
    s = min(1.0, display_width / frame.shape[1])
    out = frame.copy() if s == 1.0 else cv2.resize(frame, None, fx=s, fy=s, interpolation=cv2.INTER_AREA)
    snap = inf.snap
    tracks, hist, anchor = snap["tracks"], snap["history"], snap["anchor"]
    for (x, y, w, h), px, st, fo, ex, tier in tracks:
        x, y, w, h = x * s, y * s, w * s, h * s
        c = COL[st] if tier != "presence" else (150, 150, 150)
        big = px >= show_labels_px
        cv2.rectangle(out, (int(x), int(y)), (int(x + w), int(y + h)), c, 2 if big else 1, cv2.LINE_AA)
        if big:
            bw = int(max(w, 40))
            for j, (v, col) in enumerate(((fo, (80, 200, 60)), (ex, (40, 140, 255)))):
                yy = int(y + h + 3 + 6 * j)
                cv2.rectangle(out, (int(x), yy), (int(x) + bw, yy + 4), (50, 50, 50), -1)
                if v is not None:
                    cv2.rectangle(out, (int(x), yy), (int(x) + int(bw * v), yy + 4), col, -1)
    H, W = out.shape[:2]
    pw, ph = 330, 192
    roi = out[10:10 + ph, 10:10 + pw]
    out[10:10 + ph, 10:10 + pw] = cv2.addWeighted(roi, 0.35, np.full_like(roi, 20), 0.65, 0)
    rf = hist[-1][1] if hist else None
    re_ = hist[-1][2] if hist else None
    cv2.putText(out, "ROOM", (22, 34), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (255, 255, 255), 1, cv2.LINE_AA)
    bar(out, 22, 44, pw - 24, 24, rf, (80, 200, 60), "Focus")
    av = snap.get("av", {})
    bar(out, 22, 74, pw - 24, 24, re_, (40, 140, 255), "Excitement (A+V)" if av.get("audio") else "Excitement")
    sx, sy, sw, sh = 22, 106, pw - 24, 40                     # sparkline, last 60 s
    cv2.rectangle(out, (sx, sy), (sx + sw, sy + sh), (45, 45, 45), -1)
    if len(hist) > 2:
        t_end = hist[-1][0]
        for k, col in ((1, (80, 200, 60)), (2, (40, 140, 255))):
            pts = [(int(sx + sw * (1 - (t_end - r[0]) / 60.0)), int(sy + sh * (1 - r[k])))
                   for r in hist if t_end - r[0] <= 60 and r[k] is not None]
            if len(pts) > 1:
                cv2.polylines(out, [np.array(pts, np.int32)], False, col, 1, cv2.LINE_AA)
    status = "calibrating stage..." if anchor is None else "stage calibrated"
    src, cst = snap.get("stage_src", "start"), snap.get("clap_state")
    if anchor is not None and eng.a.stage == "auto" and eng.a.stage_from == "clap":
        status = ("stage: " + src) if cst == "locked" else "stage: reading clap..." if cst == "collecting" \
            else "stage: start (waiting for clap)"
    cv2.putText(out, f"{len(tracks)} faces | {status}", (22, 162), cv2.FONT_HERSHEY_SIMPLEX, 0.45, (220, 220, 220), 1, cv2.LINE_AA)
    if eng.audio is not None:
        aud = (f"audio {av.get('audio_state')} {100 * av['audio_exc']:.0f}%" if av.get("audio") else "audio: no signal (visual only)")
    else:
        aud = "visual only"
    cv2.putText(out, f"Room: {av.get('room_state', '-')} | {aud}", (22, 184), cv2.FONT_HERSHEY_SIMPLEX, 0.45,
                (220, 220, 220), 1, cv2.LINE_AA)
    flag, flag_t = snap.get("flag", (None, -1e9))
    if flag and snap.get("t", 0) - flag_t < 3.0:                          # e.g. APPLAUSE_DETECTED from the audio
        txt = flag.replace("_DETECTED", "").replace("_", " ")
        (tw, th), _ = cv2.getTextSize(txt, cv2.FONT_HERSHEY_SIMPLEX, 1.1, 3)
        cv2.putText(out, txt, ((out.shape[1] - tw) // 2, 48), cv2.FONT_HERSHEY_SIMPLEX, 1.1, (0, 0, 0), 6, cv2.LINE_AA)
        cv2.putText(out, txt, ((out.shape[1] - tw) // 2, 48), cv2.FONT_HERSHEY_SIMPLEX, 1.1, (0, 220, 255), 3, cv2.LINE_AA)
    tele = f"display {render_fps:4.1f} fps | model {inf.fps():4.1f} fps | {inf.cycle_ms:4.0f} ms/cycle | latency {inf.latency_ms:4.0f} ms"
    cv2.putText(out, tele, (12, H - 12), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 0, 0), 3, cv2.LINE_AA)
    cv2.putText(out, tele, (12, H - 12), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (255, 255, 255), 1, cv2.LINE_AA)
    return out


# =============================================================================== main
EVENT_LABELS = {"APPLAUSE_DETECTED": "Applause Detected", "LAUGHTER_BUZZ": "Laughter/Buzz", "SILENT_UNITY": "Silent Unity"}


def add_sound(record, source):
    """Copy the source clip's sound into the recording (OpenCV writes pictures only). Needs ffmpeg."""
    import shutil
    import subprocess
    if shutil.which("ffmpeg") is None:
        print("[warn] ffmpeg not found: the recording has no sound")
        return
    tmp = str(record) + ".sound.mp4"
    r = subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(record), "-i", str(source), "-map", "0:v", "-map", "1:a?",
                        "-c:v", "copy", "-c:a", "aac", "-b:a", "128k", "-shortest", tmp], capture_output=True, text=True)
    if r.returncode == 0:
        os.replace(tmp, record)
        print(f"[ok] sound added to {record}")
    else:
        print(f"[warn] could not add sound: {r.stderr.strip()[:200]}")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--source", default="0", help="camera index (0) or a video file")
    ap.add_argument("--device", choices=["cpu", "cuda"], default="cpu", help="where YuNet runs")
    ap.add_argument("--det-width", type=int, default=1280, help="frames wider than this are shrunk for YuNet (1920 for wide crowd shots)")
    ap.add_argument("--score", type=float, default=0.6)
    ap.add_argument("--mp-every", type=int, default=3, help="MediaPipe every N-th inference cycle")
    ap.add_argument("--mp-max", type=int, default=8, help="MediaPipe on at most N faces per cycle (largest first)")
    ap.add_argument("--mp-min-px", type=int, default=50)
    ap.add_argument("--no-mediapipe", action="store_true")
    ap.add_argument("--audio", action="store_true", help="use Vasu's live audio packets (live_audio_demo.py, UDP)")
    ap.add_argument("--audio-host", default="127.0.0.1")
    ap.add_argument("--audio-port", type=int, default=5005)
    ap.add_argument("--audio-weight", type=float, default=0.5, help="share of audio in room Excitement when audio is live")
    ap.add_argument("--out-udp", help="send the room packet 5x/s to host:port (website), e.g. 127.0.0.1:5006 - format: docs/live_telemetry_format.md")
    ap.add_argument("--normals", help="seat normals from the whole event (learn_seat_normals.py); same camera view only")
    ap.add_argument("--down-min-px", type=int, default=20, help="read the mesh on faces this tall for the looking-down rule")
    ap.add_argument("--down-deg", type=float, default=10.0, help="head this many degrees below the person's own upright = looking down")
    ap.add_argument("--eyes-rise", type=float, default=0.25, help="eyes-down score this far above the person's own normal = looking down")
    ap.add_argument("--down-min-samples", type=int, default=10, help="mesh readings needed before a person's normal is known")
    ap.add_argument("--stage", choices=["auto", "camera"], default="auto")
    ap.add_argument("--stage-from", choices=["clap", "start"], default="clap",
                    help="clap: fix the stage direction at the room's first clap (start estimate until then)")
    ap.add_argument("--clap-ratio", type=float, default=2.0, help="a face 'claps' when it moves this many times its own normal")
    ap.add_argument("--clap-frac", type=float, default=0.35, help="share of faces moving at once that counts as a clap")
    ap.add_argument("--clap-min-faces", type=int, default=6)
    ap.add_argument("--clap-after", type=float, default=6.0, help="ignore claps in the first seconds (movement baselines not ready)")
    ap.add_argument("--clap-window", type=float, default=2.0, help="seconds of head directions read after the clap")
    ap.add_argument("--calib", type=float, default=5.0, help="seconds to learn the stage direction (auto)")
    ap.add_argument("--zones", type=int, default=6, help="left-to-right zones, each with its own stage direction (1 = one for the room)")
    ap.add_argument("--cone-in", type=float, default=15.0)
    ap.add_argument("--cone-out", type=float, default=40.0)
    ap.add_argument("--max-missing", type=int, default=10)
    ap.add_argument("--forget-s", type=float, default=2.0)
    ap.add_argument("--display-width", type=int, default=1280)
    ap.add_argument("--headless", action="store_true", help="no window; telemetry only")
    ap.add_argument("--record", help="save the annotated video here")
    ap.add_argument("--loop", action="store_true", help="loop a video file")
    ap.add_argument("--max-seconds", type=float)
    ap.add_argument("--threads", type=int, default=2, help="OpenCV threads (2 left the most room for capture + display in tests; 0 = OpenCV's default)")
    a = ap.parse_args()
    if a.threads:
        cv2.setNumThreads(a.threads)

    eng = Engine(a)
    if a.audio:
        from audio_link import AudioLink
        eng.audio = AudioLink(a.audio_host, a.audio_port)
        eng.audio.start()
        print(f"[ok] listening for audio packets on {a.audio_host}:{a.audio_port} (visual only until they arrive)")
    out_sock, out_addr, t_last_out, sent_flag_t = None, None, 0.0, None
    rnd = lambda v, n=3: None if v is None else round(float(v), n)   # noqa: E731  (plain floats for JSON)
    if a.out_udp:
        h_, p_ = a.out_udp.rsplit(":", 1)
        out_sock, out_addr = socket.socket(socket.AF_INET, socket.SOCK_DGRAM), (h_, int(p_))
    cap = Capture(a.source, a.loop)
    inf = Inference(cap, eng)
    cap.start()
    inf.start()
    log_dir = ROOT / "reports" / "live"
    log_dir.mkdir(parents=True, exist_ok=True)
    tele_path = log_dir / f"telemetry_{time.strftime('%Y%m%d_%H%M%S')}.csv"
    tele_f = open(tele_path, "w", newline="")
    tele = csv.writer(tele_f)
    tele.writerow(["t_s", "display_fps", "model_fps", "cycle_ms", "latency_ms", "faces", "room_focus", "room_excitement",
                   "state_flips_total", "visual_excitement", "audio_excitement", "audio_state", "room_state"])
    writer, frames_shown, t_start, t_last_log = None, collections.deque(maxlen=30), time.perf_counter(), 0.0
    shown_idx = -1
    try:
        while True:
            frame, idx, _ = cap.latest()
            now = time.perf_counter()
            if a.max_seconds and now - t_start > a.max_seconds:
                break
            if cap.ended and not inf.is_alive():
                break
            if frame is None or idx == shown_idx:
                time.sleep(0.003)
                continue
            shown_idx = idx
            frames_shown.append(now)
            rfps = (len(frames_shown) - 1) / (frames_shown[-1] - frames_shown[0]) if len(frames_shown) > 1 else 0.0
            if a.headless and not a.record:
                pass
            else:
                out = draw(frame, eng, inf, rfps, a.display_width)
                if a.record:
                    if writer is None:
                        rec_fps = cap.fps if cap.fps and cap.fps < 70 else 30.0
                        writer = cv2.VideoWriter(a.record, cv2.VideoWriter_fourcc(*"mp4v"), rec_fps, (out.shape[1], out.shape[0]))
                        t_rec0, n_rec = now, 0
                    # real-time length: repeat or skip frames so the file is as long as the run (sound can be added)
                    for _ in range(max(0, int(round((now - t_rec0) * rec_fps)) + 1 - n_rec)):
                        writer.write(out)
                        n_rec += 1
                if not a.headless:
                    cv2.imshow("TsutaeAI - Live Crowd Sentiment (v0)", out)
                    k = cv2.waitKey(1) & 0xFF
                    if k in (27, ord("q")):
                        break
                    if k == ord("c"):
                        eng.recalibrate()
                    if k == ord("s"):
                        cv2.imwrite(str(log_dir / f"screenshot_{time.strftime('%H%M%S')}.png"), out)
            if out_sock is not None and now - t_last_out >= 0.2:          # 5 Hz fused packet for the demo UI
                t_last_out = now
                sn = inf.snap
                hh = sn["history"][-1] if sn["history"] else (0, None, None)
                fw, fh = max(eng.frame_w, 1), max(eng.frame_h, 1)
                flag, flag_t = sn["flag"]
                new_flag = flag if flag and flag_t != sent_flag_t else None       # each event goes out once
                if new_flag:
                    sent_flag_t = flag_t
                pct = lambda v: None if v is None else round(100.0 * float(v), 1)   # noqa: E731  (0-100 %)
                pkt = {"schema_version": "live_av_fused_v2", "ts": round(time.time(), 3), "ts_rel_sec": round(now - t_start, 2),
                       "room_focus": pct(hh[1]), "room_excitement": pct(hh[2]), "room_state": sn["av"].get("room_state"),
                       "event_flag": new_flag, "event_label": EVENT_LABELS.get(new_flag) if new_flag else None,
                       "visual_excitement": pct(sn["av"].get("visual_exc")), "audio_excitement": pct(sn["av"].get("audio_exc")),
                       "audio_live": bool(sn["av"].get("audio", False)), "audio_state": sn["av"].get("audio_state"),
                       "stage": sn.get("stage_src"),
                       "faces_total": len(sn["tracks"]),
                       "faces": [{"id": int(fid), "x": rnd(b[0] / fw, 4), "y": rnd(b[1] / fh, 4), "w": rnd(b[2] / fw, 4), "h": rnd(b[3] / fh, 4),
                                  "state": "not_scored" if tier == "presence" else str(st),
                                  "focus": None if tier == "presence" else pct(fo), "excitement": pct(ex)}
                                 for fid, (b, px, st, fo, ex, tier) in zip(sn.get("ids", []), sn["tracks"])]}
                try:
                    out_sock.sendto(json.dumps(pkt).encode("utf-8"), out_addr)
                except OSError:
                    pass
            if now - t_last_log >= 1.0:
                t_last_log = now
                snap = inf.snap
                h = snap["history"][-1] if snap["history"] else (0, None, None)
                n, flips = snap["n_tracks"], snap["flips"]
                tele.writerow([round(now - t_start, 1), round(rfps, 1), round(inf.fps(), 1), round(inf.cycle_ms, 1),
                               round(inf.latency_ms, 1), n, None if h[1] is None else round(h[1], 3),
                               None if h[2] is None else round(h[2], 3), flips,
                               None if snap["av"].get("visual_exc") is None else round(snap["av"]["visual_exc"], 3),
                               None if snap["av"].get("audio_exc") is None else round(snap["av"]["audio_exc"], 3),
                               snap["av"].get("audio_state"), snap["av"].get("room_state")])
                tele_f.flush()
    except KeyboardInterrupt:                                   # Ctrl+C: stop cleanly
        pass
    finally:
        cap.running = inf.running = False
        inf.join(timeout=5)
        if writer is not None:
            writer.release()
            if cap.is_file and not a.loop:
                add_sound(a.record, a.source)
        tele_f.close()
        if not a.headless:
            cv2.destroyAllWindows()
    print(f"[ok] telemetry -> {tele_path}")


if __name__ == "__main__":
    main()
