"""Original sound for product-panel end cards, synthesized in code: no samples, no third-party audio.

  python3 -I sound.py CUES.json OUT.wav

CUES.json comes from the job spec's "sound" block plus the timeline's beat times (animate.mjs writes it). Needs only
numpy and the standard library (48 kHz stereo 24-bit WAV). Loudness is set later, on the encoded file, by animate.mjs.

Voices follow a "dry, low, no chime" palette (FitWithJim's brand file; other brands pass their own root note and
can drop voices):
  bed      a quiet open fifth that swells in and resolves under the sign-off
  tick     a short, dark click for each tenth of a count-up, so the ticks slow down as the number lands
  hit      one dry low thump when the number lands
  step     a soft low pluck per progress dot, rising by scale degrees
  confirm  a short low fifth on the "what happens next" line (not a chime)
  resolve  a low root under the sign-off, with a ring-out to the end
"""
import json
import sys
import wave

import numpy as np

SR = 48000
cues = json.load(open(sys.argv[1]))
out = sys.argv[2]
rng = np.random.default_rng(cues.get("seed", 7))
N = int(cues["duration"] * SR)
root = cues.get("root_midi", 38)          # D2
voices = set(cues.get("voices", ["bed", "tick", "hit", "step", "confirm", "resolve"]))
L = np.zeros(N)
R = np.zeros(N)


def hz(m):
    return 440.0 * 2 ** ((m - 69) / 12)


def env(n, a, d):
    a_n = max(1, int(a * SR))
    e = np.exp(-np.arange(n) / max(1, int(d * SR)))
    e[:a_n] *= np.linspace(0, 1, a_n)[:n]
    return e


def lowpass(x, fc):
    X = np.fft.rfft(x)
    f = np.fft.rfftfreq(len(x), 1 / SR)
    return np.fft.irfft(X / np.sqrt(1 + (f / fc) ** 4), len(x))


def place(x, at, gain=1.0, pan=0.0):
    i = int(at * SR)
    j = min(N, i + len(x))
    if 0 <= i < N:
        L[i:j] += gain * (1 - max(0, pan)) * x[: j - i]
        R[i:j] += gain * (1 + min(0, pan)) * x[: j - i]


def tone(m, dur, a=0.004, d=0.2, partials=((1, 1), (2.0, 0.3), (3.0, 0.08))):
    n = int(dur * SR)
    t = np.arange(n) / SR
    return sum(am * np.sin(2 * np.pi * hz(m) * p * t) for p, am in partials) * env(n, a, d)


def tick():
    n = int(0.025 * SR)
    return lowpass(rng.standard_normal(n), 2200) * env(n, 0.0004, 0.004)


def thump(hi=120, lo=45, dur=0.4):
    n = int(dur * SR)
    t = np.arange(n) / SR
    f = lo + (hi - lo) * np.exp(-t * 30)
    body = np.sin(2 * np.pi * np.cumsum(f) / SR) * env(n, 0.002, 0.11)
    n2 = int(0.02 * SR)
    snap = np.zeros(n)
    snap[:n2] = lowpass(rng.standard_normal(n2), 3000) * env(n2, 0.0003, 0.003)
    return body + 0.25 * snap


b = cues["beats"]
if "bed" in voices:
    t = np.arange(N) / SR
    shape = np.clip(t / 0.6, 0, 1) * np.clip((cues["duration"] - t) / 0.6, 0, 1)
    fifth = np.sin(2 * np.pi * hz(root + 12) * t) + 0.6 * np.sin(2 * np.pi * hz(root + 19) * t + 1.3)
    third = 0.45 * np.sin(2 * np.pi * hz(root + 16) * t + 0.4) * np.clip((t - b.get("signoff", cues["duration"])) / 0.5, 0, 1)  # resolves to major
    bed = lowpass((fifth + third) * shape, 900) * 0.06
    L += bed
    R += bed * 0.97
if "tick" in voices and "count_start" in b:
    a, d = b["count_start"], b["count_dur"]
    for k in range(1, 10):                                 # power2.out: progress p = 1-(1-u)^2  ->  u = 1-sqrt(1-p)
        u = 1 - np.sqrt(1 - k / 10)
        place(tick(), a + u * d, 0.22, pan=(-0.25 if k % 2 else 0.25))
if "hit" in voices and "count_start" in b:
    place(thump(), b["count_start"] + b["count_dur"], 0.9)
for at in b.get("hits", []) if "hit" in voices else []:    # story layout: one dry thump per proof moment
    place(thump(), at, 0.7)
if "step" in voices and "steps" in b:
    scale = [0, 2, 4, 7]
    for i, at in enumerate(b["steps"]):
        place(tone(root + 24 + scale[i % 4], 0.35, d=0.09, partials=((1, 1), (2.0, 0.15))), at, 0.16, pan=-0.3 + 0.2 * i)
for at in ([b["line"]] if "line" in b else []) + b.get("confirms", []) if "confirm" in voices else []:
    place(tone(root + 12, 0.7, d=0.22) + 0.7 * tone(root + 19, 0.7, d=0.22), at, 0.22)
if "resolve" in voices and "signoff" in b:
    ring = cues["duration"] - b["signoff"]
    place(tone(root, ring, a=0.01, d=ring / 4) + 0.5 * tone(root + 12, ring, a=0.01, d=ring / 5), b["signoff"], 0.24)

mix = np.stack([L, R], axis=1)
mix /= max(1e-9, np.abs(mix).max()) / 0.7                  # headroom only; loudness is set on the encoded file
pcm = (np.clip(mix, -1, 1) * (2 ** 23 - 1)).astype("<i4")
raw = pcm.reshape(-1).view(np.uint8).reshape(-1, 4)[:, :3].tobytes()
with wave.open(out, "wb") as w:
    w.setnchannels(2)
    w.setsampwidth(3)
    w.setframerate(SR)
    w.writeframes(raw)
