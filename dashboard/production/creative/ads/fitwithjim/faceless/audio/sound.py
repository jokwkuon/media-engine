"""Original sound design for the FitWithJim demos: synthesized from code, no samples, no third-party audio.

Usage (voice venv has numpy + soundfile):
  ~/.local/share/media-engine-voice/bin/python -I sound.py OUT_DIR DURATION_S [--seed N]
Writes 48 kHz stereo 24-bit WAVs:
  bed.wav      quiet music bed (F major, 96 BPM): warm pad + muted pluck + soft sub pulse, fades in/out
  tick.wav     soft wooden tick: confirmation cue (two short partials, 40 ms)
  impact.wav   short low impact: the set lands (pitch-dropping sine + filtered noise, 350 ms)
  whoosh.wav   soft air whoosh: camera pull-back / transition (band-swept noise, 600 ms)
  arrive.wav   two-note rising chime over a short whoosh: workout arrives in FitWithJim (900 ms)
  sting.wav    end-card chord pluck (F-A-C-E arpeggio, 1.4 s)
All cues are deliberately unlike Apple's Siri tones and ChatGPT's UI sounds: different pitches and envelopes, no imitation.
"""
import json
import os
import sys

import numpy as np
import soundfile as sf

SR = 48000
out_dir, dur = sys.argv[1], float(sys.argv[2])
seed = int(sys.argv[sys.argv.index("--seed") + 1]) if "--seed" in sys.argv else 7
rng = np.random.default_rng(seed)
os.makedirs(out_dir, exist_ok=True)


def t_axis(sec):
    return np.arange(int(sec * SR)) / SR


def onepole_lp(x, fc):
    a = np.exp(-2 * np.pi * fc / SR)
    y = np.empty_like(x)
    acc = 0.0
    for i, v in enumerate(x):  # small buffers only (cues); the bed uses the vectorised filter below
        acc = (1 - a) * v + a * acc
        y[i] = acc
    return y


def lp_fft(x, fc, order=2):
    """Zero-phase low-pass via FFT with a smooth roll-off (vectorised, fine for offline rendering)."""
    n = len(x)
    f = np.fft.rfftfreq(n, 1 / SR)
    h = 1 / np.sqrt(1 + (f / fc) ** (2 * order))
    return np.fft.irfft(np.fft.rfft(x) * h, n)


def bp_fft(x, lo, hi):
    n = len(x)
    f = np.fft.rfftfreq(n, 1 / SR)
    h = (1 / np.sqrt(1 + (lo / np.maximum(f, 1)) ** 4)) * (1 / np.sqrt(1 + (f / hi) ** 4))
    return np.fft.irfft(np.fft.rfft(x) * h, n)


def note(midi):
    return 440.0 * 2 ** ((midi - 69) / 12)


def stereo(x, width=0.0):
    """Mono -> stereo with an optional tiny Haas-style width (ms)."""
    if width <= 0:
        return np.stack([x, x], axis=1)
    d = int(width * SR / 1000)
    r = np.concatenate([np.zeros(d), x[:-d]]) if d else x
    return np.stack([x, r], axis=1)


def norm_peak(x, db):
    p = np.max(np.abs(x)) or 1.0
    return x / p * 10 ** (db / 20)


def write(name, x):
    path = os.path.join(out_dir, name)
    sf.write(path, x.astype(np.float32), SR, subtype="PCM_24")
    return path


# ---------------- music bed ----------------
bpm = 96.0
beat = 60.0 / bpm
bar = 4 * beat
T = dur
t = t_axis(T)
bed = np.zeros(len(t))
# Fmaj9 -> Dm9 -> Bbmaj9 -> Csus2, one chord per bar, voiced low-mid so it sits under a voice
chords = [[53, 57, 60, 64, 67], [50, 53, 57, 60, 64], [46, 50, 53, 57, 60], [48, 50, 55, 60, 62]]
for ci in range(int(np.ceil(T / bar)) + 1):
    start = ci * bar
    if start >= T:
        break
    seg = (t >= start) & (t < start + bar + 0.6)
    tt = t[seg] - start
    env = np.minimum(1, tt / 0.45) * np.exp(-np.maximum(0, tt - bar) / 0.25)  # slow swell, release into next chord
    for m in chords[ci % 4]:
        f = note(m)
        for det in (-0.12, 0.12):  # gentle chorus
            ph = rng.uniform(0, 2 * np.pi)
            bed[seg] += 0.045 * env * (np.sin(2 * np.pi * f * (1 + det / 100) * tt + ph) + 0.18 * np.sin(2 * np.pi * 2 * f * tt + ph))
bed = lp_fft(bed, 1400)
# muted pluck on 8ths (chord tones, up an octave), very quiet: gives pace without a drum kit
pl = np.zeros(len(t))
for k in range(int(T / (beat / 2)) + 1):
    st = k * beat / 2
    i0 = int(st * SR)
    if i0 >= len(t):
        break
    ch = chords[int(st // bar) % 4]
    f = note(ch[(k * 2) % len(ch)] + 12)
    n = min(len(t) - i0, int(0.22 * SR))
    tt = np.arange(n) / SR
    accent = 1.0 if k % 2 == 0 else 0.6
    pl[i0:i0 + n] += accent * 0.05 * np.exp(-tt / 0.07) * np.sin(2 * np.pi * f * tt)
pl = lp_fft(pl, 2600)
# soft sub pulse on beats 1 and 3
sub = np.zeros(len(t))
for k in range(int(T / (2 * beat)) + 1):
    i0 = int(k * 2 * beat * SR)
    if i0 >= len(t):
        break
    n = min(len(t) - i0, int(0.4 * SR))
    tt = np.arange(n) / SR
    f0 = note(chords[int(k * 2 * beat // bar) % 4][0] - 12)
    sub[i0:i0 + n] += 0.07 * np.exp(-tt / 0.16) * np.sin(2 * np.pi * f0 * tt)
mix = bed + pl + sub
fade_in, fade_out = 0.35, 0.9
env = np.minimum(1, t / fade_in) * np.minimum(1, np.maximum(0, (T - t) / fade_out))
mix = norm_peak(mix * env, -6.0)
write("bed.wav", stereo(mix, 0.0) * np.array([1.0, 0.97]))

# ---------------- cues ----------------
# tick: wooden, 40 ms
tt = t_axis(0.09)
tick = (0.8 * np.sin(2 * np.pi * 1320 * tt) + 0.45 * np.sin(2 * np.pi * 2710 * tt)) * np.exp(-tt / 0.012)
tick += 0.25 * bp_fft(rng.standard_normal(len(tt)), 1500, 6000) * np.exp(-tt / 0.004)
write("tick.wav", stereo(norm_peak(tick, -3.0)))

# impact: low thump, pitch drop 120 -> 46 Hz, plus a short felt-like noise layer
tt = t_axis(0.45)
f = 46 + 74 * np.exp(-tt / 0.05)
ph = 2 * np.pi * np.cumsum(f) / SR
thump = np.sin(ph) * np.exp(-tt / 0.13)
felt = bp_fft(rng.standard_normal(len(tt)), 180, 2200) * np.exp(-tt / 0.018) * 0.5
click = np.sin(2 * np.pi * 900 * tt) * np.exp(-tt / 0.006) * 0.25
impact = norm_peak(thump + felt + click, -1.0)
write("impact.wav", stereo(impact, 0.3))

# whoosh: noise swept up through a band-pass, swell then quick tail
tt = t_axis(0.6)
nz = rng.standard_normal(len(tt))
chunks = np.array_split(np.arange(len(tt)), 24)
wh = np.zeros(len(tt))
for i, idx in enumerate(chunks):
    c = 350 * (9 ** (i / 23))
    seg = bp_fft(nz, c * 0.6, c * 1.6)
    wh[idx] = seg[idx]
envw = np.sin(np.pi * np.clip(tt / 0.6, 0, 1)) ** 2
write("whoosh.wav", stereo(norm_peak(wh * envw, -6.0), 0.6))

# arrive: short whoosh into a two-note rising chime (A5 -> E6), bell-ish partials
tt = t_axis(0.9)
ch = np.zeros(len(tt))
for st, m in ((0.12, 81), (0.27, 88)):
    i0 = int(st * SR)
    u = tt[: len(tt) - i0]
    fq = note(m)
    ch[i0:] += (np.sin(2 * np.pi * fq * u) + 0.35 * np.sin(2 * np.pi * 2.01 * fq * u) + 0.12 * np.sin(2 * np.pi * 3.02 * fq * u)) * np.exp(-u / 0.28) * np.minimum(1, u / 0.004)
pre = bp_fft(rng.standard_normal(len(tt)), 800, 5000) * np.sin(np.pi * np.clip(tt / 0.3, 0, 1)) ** 2 * 0.35
write("arrive.wav", stereo(norm_peak(ch * 0.8 + pre, -3.0), 0.4))

# sting: F-A-C-E pluck arpeggio, soft
tt = t_axis(1.4)
sg = np.zeros(len(tt))
for k, m in enumerate((65, 69, 72, 76)):
    i0 = int(k * 0.055 * SR)
    u = tt[: len(tt) - i0]
    fq = note(m)
    sg[i0:] += (np.sin(2 * np.pi * fq * u) + 0.3 * np.sin(2 * np.pi * 2 * fq * u)) * np.exp(-u / 0.45) * np.minimum(1, u / 0.003)
write("sting.wav", stereo(norm_peak(lp_fft(sg, 5000), -3.0), 0.5))

json.dump({"generator": "faceless/audio/sound.py", "seed": seed, "duration_s": T, "sample_rate": SR,
           "rights": "Original synthesis in code by Media Engine; no samples, recordings or third-party compositions.",
           "files": sorted(os.listdir(out_dir))}, open(os.path.join(out_dir, "sound.json"), "w"), indent=2)
print(json.dumps({"out": out_dir, "duration": T}))
