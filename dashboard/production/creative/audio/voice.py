"""Synthesize narration lines locally with Kokoro-82M (Apache-2.0 weights and voices).

Usage (run with the voice venv, -I so nothing is imported from the cwd):
  ~/.local/share/media-engine-voice/bin/python -I voice.py SPEC.json OUT_DIR

SPEC.json: {"voice": "am_michael", "speed": 1.0, "lang": "en-us",
            "lines": [{"id": "l1", "text": "...", "say": "optional pronunciation override"}]}
Writes OUT_DIR/<id>.wav (48 kHz mono, 24-bit) and OUT_DIR/lines.json with each line's duration.
Model files: $KOKORO_MODEL_DIR (default ~/.local/share/media-engine-voice/models).
"""
import hashlib
import json
import os
import subprocess
import sys

import numpy as np
import soundfile as sf
from kokoro_onnx import Kokoro

spec_path, out_dir = sys.argv[1], sys.argv[2]
spec = json.load(open(spec_path))
model_dir = os.environ.get("KOKORO_MODEL_DIR", os.path.expanduser("~/.local/share/media-engine-voice/models"))
onnx, voices = os.path.join(model_dir, "kokoro-v1.0.onnx"), os.path.join(model_dir, "voices-v1.0.bin")
kokoro = Kokoro(onnx, voices)
os.makedirs(out_dir, exist_ok=True)


def sha(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def trim(x, sr, thresh_db=-50.0, pad=0.03):
    """Trim leading/trailing near-silence, keep a short pad so consonants aren't clipped."""
    env = np.abs(x)
    thr = 10 ** (thresh_db / 20)
    idx = np.where(env > thr)[0]
    if len(idx) == 0:
        return x
    a = max(0, idx[0] - int(pad * sr))
    b = min(len(x), idx[-1] + int(pad * sr))
    return x[a:b]


out = {"voice": spec["voice"], "speed": spec.get("speed", 1.0), "lang": spec.get("lang", "en-us"),
       "model": {"onnx_sha256": sha(onnx), "voices_sha256": sha(voices), "name": "Kokoro-82M v1.0 (kokoro-onnx)", "license": "Apache-2.0"},
       "lines": []}
for line in spec["lines"]:
    text = line.get("say") or line["text"]
    samples, sr = kokoro.create(text, voice=line.get("voice", spec["voice"]), speed=line.get("speed", spec.get("speed", 1.0)), lang=spec.get("lang", "en-us"))
    samples = trim(np.asarray(samples, dtype=np.float32), sr)
    raw = os.path.join(out_dir, f"{line['id']}.raw.wav")
    wav = os.path.join(out_dir, f"{line['id']}.wav")
    sf.write(raw, samples, sr, subtype="FLOAT")
    # 48 kHz, gentle high-pass for small speakers; no loudness change here (the mix sets levels)
    subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-i", raw, "-af", "highpass=f=80,aresample=48000:resampler=soxr",
                    "-ac", "1", "-c:a", "pcm_s24le", wav], check=True)
    os.remove(raw)
    dur = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", wav],
                               capture_output=True, text=True, check=True).stdout)
    out["lines"].append({"id": line["id"], "text": line["text"], "say": text, "duration": round(dur, 3), "wav": wav, "sha256": sha(wav)})
    print(f"{line['id']}: {dur:.2f}s  {text}", file=sys.stderr)
json.dump(out, open(os.path.join(out_dir, "lines.json"), "w"), indent=2)
