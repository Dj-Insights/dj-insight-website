"""Audio + visual live demo with one command.

Starts Vasu's audio demo (src/live/live_audio_demo.py, unchanged) in the background and the visual
demo (live_crowd_demo.py --audio) in front. Audio packets go over UDP 127.0.0.1:<port>, 5 per second.
If the audio part fails or is missing, the visual demo keeps running visual-only.
Closing the visual demo (q / Esc / Ctrl+C) also stops the audio demo.

  Recorded clip (audio and video from the same file, both played at real time):
    python src\\live\\run_av_demo.py --source data\\demo\\C07_demo_2min_720p.mp4
  Same, and hear the clip on the speakers:
    python src\\live\\run_av_demo.py --source data\\demo\\C07_demo_2min_720p_av.mp4 --play-sound
  Webcam + microphone:
    python src\\live\\run_av_demo.py --source 0 --stage camera
  Anything after the known options is passed on to the visual demo, e.g.
    python src\\live\\run_av_demo.py --source data\\demo\\C07_demo_2min_720p.mp4 --headless --record reports\\live\\av.mp4

Needs: ffmpeg on PATH to read the audio of an .mp4 (Vasu's replay mode); `sounddevice` for a live microphone.
"""
import argparse
import os
import subprocess
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]

ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
ap.add_argument("--source", default="0", help="camera index (0) or a video file with sound")
ap.add_argument("--audio-port", type=int, default=5005)
ap.add_argument("--mic-device", type=int, help="sounddevice input index for live mode (Vasu's --device)")
ap.add_argument("--play-sound", action="store_true", help="play the clip's sound on the speakers while it runs (needs ffplay)")
ap.add_argument("--audio-log", action="store_true", help="also save Vasu's audio telemetry CSV")
a, visual_args = ap.parse_known_args()

audio_script = HERE / "live_audio_demo.py"
is_file = not str(a.source).isdigit()
audio_cmd = [sys.executable, str(audio_script), "--udp-host", "127.0.0.1", "--udp-port", str(a.audio_port)]
if is_file:
    audio_cmd += ["--replay", str(a.source)]
elif a.mic_device is not None:
    audio_cmd += ["--device", str(a.mic_device)]
if a.audio_log:
    audio_cmd += ["--log-csv"]

audio = None
(ROOT / "reports" / "live").mkdir(parents=True, exist_ok=True)
if audio_script.exists():
    # its meter line would fight with the visual demo's output, so it goes to a log file
    log = open(ROOT / "reports" / "live" / "audio_console.log", "w", encoding="utf-8")
    env = dict(os.environ, PYTHONIOENCODING="utf-8", PYTHONUTF8="1")   # Windows: his meter prints █ characters
    audio = subprocess.Popen(audio_cmd, cwd=ROOT, stdout=log, stderr=subprocess.STDOUT, env=env)
    print(f"[ok] audio demo started (pid {audio.pid}) -> UDP 127.0.0.1:{a.audio_port}; its output: reports/live/audio_console.log")
    time.sleep(0.3)
    if audio.poll() is not None:
        print("[warn] the audio demo stopped right away - see reports/live/audio_console.log. Continuing visual-only.")
        audio = None
else:
    print(f"[warn] {audio_script} not found - visual only")

player = None
if a.play_sound and is_file:
    import shutil
    if shutil.which("ffplay"):
        player = subprocess.Popen(["ffplay", "-nodisp", "-autoexit", "-loglevel", "quiet", str(a.source)], cwd=ROOT)
    else:
        print("[warn] ffplay not found (it comes with ffmpeg): no sound on the speakers")

visual_cmd = [sys.executable, str(HERE / "live_crowd_demo.py"), "--source", str(a.source),
              "--audio", "--audio-port", str(a.audio_port)] + visual_args
try:
    subprocess.call(visual_cmd, cwd=ROOT)
except KeyboardInterrupt:
    pass
finally:
    if player is not None and player.poll() is None:
        player.terminate()
    if audio is not None and audio.poll() is not None and audio.returncode not in (0, None):
        print(f"[warn] the audio demo had stopped (code {audio.returncode}) - see reports/live/audio_console.log")
    if audio is not None and audio.poll() is None:
        audio.terminate()
        try:
            audio.wait(timeout=5)
        except subprocess.TimeoutExpired:
            audio.kill()
        print("[ok] audio demo stopped")
