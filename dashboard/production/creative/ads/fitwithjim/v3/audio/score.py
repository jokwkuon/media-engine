"""Original score and effects for FitWithJim v3 · Direction B, synthesized in code: no samples, no third-party audio.

  ~/.local/share/media-engine-voice/bin/python -I score.py CUES.json OUT_DIR

CUES.json gives the film length and the beat times the sound follows (see cues.b-say-the-set.json). Optional beats:
"yes" (v14's white-card hit), "pull" (v14's camera-move air) and "tension_end" (default: "iris"); optional
"tension_gain" and "rest_gain" (default 1.0) scale the opening and resolved beds, "logged_hit" (gain) adds the dry hit to the "logged" cue, making the real timer reset the one accented cue (v15). Writes 48 kHz stereo
24-bit stems: music.wav (pulse and drone), sfx.wav (cues), plus sound.json with the rights statement.
Design: tension under the question (unresolved fifth, resting-heart pulse), silence on the answer, one dry hit,
a short low confirmation on "Logged" (deliberately not a chime, so it can't be mistaken for Siri or iOS),
a resolved half-time bed for "back to your rest", and one low resolve under the J.
"""
import json
import os
import sys

import numpy as np
import soundfile as sf

SR = 48000
cues = json.load(open(sys.argv[1]))
out = sys.argv[2]
os.makedirs(out, exist_ok=True)
rng = np.random.default_rng(cues.get("seed", 11))
N = int(cues["duration"] * SR)
t_all = np.arange(N) / SR


def hz(midi):
    return 440.0 * 2 ** ((midi - 69) / 12)


def env_ad(n, a, d):
    a_n, d_n = max(1, int(a * SR)), max(1, int(d * SR))
    e = np.zeros(n)
    e[:a_n] = np.linspace(0, 1, a_n)[: n]
    rest = n - a_n
    if rest > 0:
        e[a_n:] = np.exp(-np.arange(rest) / d_n)
    return e


def lowpass(x, fc):
    X = np.fft.rfft(x)
    f = np.fft.rfftfreq(len(x), 1 / SR)
    return np.fft.irfft(X / np.sqrt(1 + (f / fc) ** 4), len(x))


def bandpass(x, lo, hi):
    X = np.fft.rfft(x)
    f = np.fft.rfftfreq(len(x), 1 / SR)
    return np.fft.irfft(X * ((f > lo) & (f < hi)), len(x))


def place(buf, x, at, gain=1.0):
    i = int(at * SR)
    j = min(len(buf), i + len(x))
    if i < len(buf):
        buf[i:j] += gain * x[: j - i]


def thump(freq_hi=110, freq_lo=48, dur=0.32):
    n = int(dur * SR); t = np.arange(n) / SR
    f = freq_lo + (freq_hi - freq_lo) * np.exp(-t * 28)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * env_ad(n, 0.002, 0.09)


def click(dur=0.03):
    n = int(dur * SR)
    return bandpass(rng.standard_normal(n), 1800, 7000) * env_ad(n, 0.0005, 0.006)


def tone(midi, dur, a=0.004, d=0.18, partials=(1, 2.01, 3.02), amps=(1, 0.35, 0.12)):
    n = int(dur * SR); t = np.arange(n) / SR
    x = sum(am * np.sin(2 * np.pi * hz(midi) * p * t) for p, am in zip(partials, amps))
    return x * env_ad(n, a, d)


def drone(midis, start, end, fade_in=0.4, fade_out=0.25, level=1.0):
    i, j = int(start * SR), int(end * SR)
    t = np.arange(j - i) / SR
    x = sum(np.sin(2 * np.pi * hz(m) * t + rng.uniform(0, 6.28)) * (0.6 if k else 1.0) for k, m in enumerate(midis))
    x *= 1 + 0.08 * np.sin(2 * np.pi * 0.31 * t)  # slow movement, no audible wobble
    e = np.ones_like(t)
    fi, fo = int(fade_in * SR), int(fade_out * SR)
    e[:fi] = np.linspace(0, 1, fi)
    e[-fo:] *= np.linspace(1, 0, fo)
    y = np.zeros(N); y[i:j] = lowpass(x * e, 900) * level
    return y


music = np.zeros(N)
sfx = np.zeros(N)
c = cues["beats"]

# tension: A1 + E2 open fifth (no third: unresolved) with a resting-heart double pulse every beat
tension_end = c.get("tension_end", c.get("iris"))
tg = cues.get("tension_gain", 1.0)  # v15: a quieter question so the reset is the loudest moment before the J
music += drone([33, 40], 0.0, tension_end, fade_in=0.06, fade_out=0.06, level=0.32 * tg)
beat = 60 / cues["bpm"]
k = 0
while k * beat < tension_end - 0.05:
    place(music, thump(96, 44, 0.28), k * beat, 0.55 * tg)
    place(music, thump(80, 42, 0.22), k * beat + 0.17, 0.30 * tg)
    k += 1

# the answer: silence from the iris, then one dry hit on "Yes."
if "yes" in c:
    place(sfx, thump(150, 46, 0.42) + 0.5 * np.pad(click(0.04), (0, int(0.38 * SR))), c["yes"], 0.95)

# logged: a woody click and a low perfect fifth (A2 -> E3), short; not a chime
place(sfx, click(0.03), c["logged"], 0.7)
place(sfx, tone(45, 0.5, d=0.12), c["logged"] + 0.01, 0.30)
place(sfx, tone(52, 0.6, d=0.16), c["logged"] + 0.09, 0.26)
if cues.get("logged_hit"):  # v15: the dry low hit moves from the deleted white card onto the real reset
    place(sfx, thump(150, 46, 0.42), c["logged"], cues["logged_hit"])

# back to rest: the drone resolves to A major (A1 E2 C#3 A3), pulse at half time, softer
rg = cues.get("rest_gain", 1.0)  # v15: the resolved bed sits under the reset hit, not above it
music += drone([33, 40, 49, 57], c["logged"] + 0.15, c["dip"], fade_in=0.6, fade_out=0.12, level=0.26 * rg)
k = 0
while c["logged"] + 0.5 + k * 2 * beat < c["dip"] - 0.1:
    place(music, thump(84, 42, 0.30), c["logged"] + 0.5 + k * 2 * beat, 0.32 * rg)
    k += 1

# the pull-back: a quiet band-swept air move across the camera move
if "pull" in c:
    n = int(cues["pull_dur"] * SR)
    air = bandpass(rng.standard_normal(n), 300, 3500) * np.sin(np.linspace(0, np.pi, n)) ** 2
    place(sfx, air, c["pull"], 0.10)

# sign-off: a short pre-swell into one low resolve under the J, ringing out
n = int(0.35 * SR)
swell = bandpass(rng.standard_normal(n), 200, 2500) * np.linspace(0, 1, n) ** 3
place(sfx, swell, c["j"] - 0.35, 0.12)
place(sfx, thump(120, 44, 0.5), c["j"], 0.85)
place(music, drone([33, 45, 52, 57], c["j"], cues["duration"], fade_in=0.02, fade_out=1.4, level=0.30), 0.0)


# room tone: a very low, dark air bed under the whole film, so the answer's silence reads as held breath, not a dropout
air_all = lowpass(rng.standard_normal(N), 700)
air_all *= 0.012 / (np.abs(air_all).max() + 1e-9)
fade = np.minimum(1, np.minimum(t_all / 0.3, (cues["duration"] - t_all) / 0.6))
music += air_all * np.clip(fade, 0, 1)


def stereo(x, width):
    d = int(0.011 * SR)
    r = np.concatenate([np.zeros(d), x[:-d]]) if width else x
    return np.stack([x, (1 - width) * x + width * r], 1)


music_st, sfx_st = stereo(music, 0.25), stereo(sfx, 0.0)
peak = max(np.abs(music_st).max(), np.abs(sfx_st).max(), 1e-9)
for name, x in (("music", music_st), ("sfx", sfx_st)):
    sf.write(os.path.join(out, f"{name}.wav"), (x / peak * 0.5).astype(np.float32), SR, subtype="PCM_24")
json.dump({"generator": "v3/audio/score.py", "cues": cues, "sample_rate": SR,
           "rights": "Original synthesis in code by Media Engine; no samples, recordings or third-party compositions.",
           "files": ["music.wav", "sfx.wav"]}, open(os.path.join(out, "sound.json"), "w"), indent=1)
print(json.dumps({"music": "music.wav", "sfx": "sfx.wav", "duration": cues["duration"]}))
