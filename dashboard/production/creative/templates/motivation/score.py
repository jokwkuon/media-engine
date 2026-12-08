"""Original score for the motivation template (synthesised here, no samples, no licensed tracks): a dark A-minor pad,
sparse low piano notes, a low hit on every hard cut (line start + finale), a soft riser into the finale. The VO sits on top;
the bed ducks under it. Final mix: -14 LUFS integrated, true peak <= -1.5 dBTP. Muxes into each silent video given.

  <voice venv python> score.py <spec.json> <vo.json> <vo.wav> <out_dir> <video.silent.mp4>...
"""
import json, subprocess, sys
import numpy as np
import soundfile as sf
from scipy.signal import butter, sosfilt

SR = 48000
spec, vo = json.load(open(sys.argv[1])), json.load(open(sys.argv[2]))
vo_wav, out, videos = sys.argv[3], sys.argv[4], sys.argv[5:]
lead = spec.get('lead', 0.6)
starts = [l['start'] + lead for l in vo['lines']]
fin = vo['lines'][-1]['end'] + lead + 0.35
dur = fin + spec['finale']['seconds']
n = int(dur * SR)
t = np.arange(n) / SR
rng = np.random.default_rng(7)
lp = lambda x, f: sosfilt(butter(4, f, 'low', fs=SR, output='sos'), x)
hz = lambda m: 440 * 2 ** ((m - 69) / 12)

# pad: A minor -> F -> C -> G voicings, slow detuned saws, low-passed, 2 s crossfades per chord
chords = [[45, 52, 57, 60, 64], [41, 48, 53, 57, 60], [48, 55, 60, 64, 67], [43, 50, 55, 59, 62]]
pad = np.zeros(n)
cl = 6.0
for ci in range(int(dur / cl) + 1):
    a, b = ci * cl, min(dur, ci * cl + cl + 2)
    i0, i1 = int(a * SR), int(b * SR)
    tt = t[i0:i1] - a
    env = np.minimum(1, tt / 2) * np.minimum(1, (b - a - tt) / 2)
    for m in chords[ci % 4]:
        for d in (-0.07, 0.07):
            ph = 2 * np.pi * hz(m) * (1 + d / 100) * tt
            pad[i0:i1] += env * (2 * ((ph / (2 * np.pi)) % 1) - 1) * 0.05
pad = lp(pad, 900)

# piano-ish low notes on every second line: decaying sines with a little inharmonic partial
piano = np.zeros(n)
for k, s in enumerate(starts[::2]):
    m = [45, 41, 48, 43, 45][k % 5]
    i0 = int((s + 0.05) * SR); L = min(n - i0, int(4 * SR))
    tt = np.arange(L) / SR
    piano[i0:i0 + L] += (np.sin(2 * np.pi * hz(m) * tt) + .35 * np.sin(2 * np.pi * hz(m) * 2.01 * tt)) * np.exp(-tt * 1.4) * .22

# low hits on cuts: sine drop 70->38 Hz + filtered noise thump
hits = np.zeros(n)
for s in starts + [fin]:
    i0 = int(s * SR); L = min(n - i0, int(1.2 * SR))
    tt = np.arange(L) / SR
    f = 38 + 32 * np.exp(-tt * 9)
    hits[i0:i0 + L] += np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-tt * 3.2) * .7
    nz = lp(rng.standard_normal(L), 180) * np.exp(-tt * 14) * .5
    hits[i0:i0 + L] += nz

# riser into the finale
riser = np.zeros(n)
i0, i1 = int((fin - 2.5) * SR), int(fin * SR)
tt = np.linspace(0, 1, i1 - i0)
riser[i0:i1] = lp(rng.standard_normal(i1 - i0), 4000) * tt ** 2 * .12

# VO placed at lead; bed ducks to -9 dB under speech (envelope follower)
v, sr = sf.read(vo_wav, dtype='float32')
if v.ndim > 1: v = v.mean(axis=1)
assert sr == SR, sr
voice = np.zeros(n); j = int(lead * SR); voice[j:j + len(v)] = v[:n - j]
envl = np.convolve(np.abs(voice), np.ones(4800) / 4800, mode='same')
duck = 1 - 0.65 * np.clip(envl / (envl.max() * .15 + 1e-9), 0, 1)
duck = np.convolve(duck, np.ones(9600) / 9600, mode='same')
bed = (pad + piano + riser) * duck + hits * .8
mix = np.stack([bed * .9 + voice, bed * .9 + voice], axis=1)
mix /= max(1e-9, np.abs(mix).max()) / .8
raw = f'{out}/score-mix.wav'
sf.write(raw, mix.astype(np.float32), SR)
sf.write(f'{out}/score-bed.wav', np.stack([bed, bed], 1).astype(np.float32) / max(1e-9, np.abs(bed).max()) * .8, SR)
for vid in videos:
    dst = vid.replace('.silent.mp4', '.mp4')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', vid, '-i', raw, '-map', '0:v', '-map', '1:a', '-c:v', 'copy',
                    '-af', 'loudnorm=I=-14:TP=-1.5:LRA=9', '-ar', '48000', '-c:a', 'aac', '-b:a', '192k', '-shortest', dst], check=True)
    print('mixed', dst)
