"""Build a permitted, fully synthetic test set with exact speech onsets.

Speech: espeak-ng (the program is GPL; its audio output is ours to use). Noise: FFmpeg
pink/brown noise plus synthetic plate clanks. Nothing here is real footage or a real voice,
so passing this test says nothing about FitWithJim takes until those are run too.

Usage: python poc_make_audio.py OUT_DIR
"""
import json, random, subprocess, sys, wave
from array import array
from pathlib import Path

RATE = 16000
LINES = [
    "Bench press, three sets of eight at one eighty-five.",
    "Incline dumbbell press, three sets of ten at sixty.",
    "Cable row, three sets of twelve at one hundred ten.",
    "Squat, five sets of five at two twenty-five.",
    "Deadlift, three sets of three at three fifteen.",
]
VOICES = [("en-us", 165), ("en-gb", 175), ("en-us+f3", 150)]
SNRS = [None, 20, 10, 5]  # None = clean


def read(path):
    with wave.open(str(path)) as w:
        a = array("h"); a.frombytes(w.readframes(w.getnframes())); return [s / 32768 for s in a]


def write(path, x):
    a = array("h", (max(-32768, min(32767, int(s * 32767))) for s in x))
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(RATE); w.writeframes(a.tobytes())


def first_sound(x, thresh=0.01):
    """Ground-truth onset in clean speech: first 10 ms block whose peak exceeds 1% FS."""
    for i in range(0, len(x), 160):
        if max(abs(s) for s in x[i:i + 160]) > thresh:
            return i
    return 0


def noise(n, seed):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i",
                          f"anoisesrc=d={n / RATE + 0.1}:c=pink:r={RATE}:a=0.3:seed={seed}",
                          "-f", "s16le", "-ac", "1", "-"], check=True, capture_output=True).stdout
    a = array("h"); a.frombytes(raw); x = [s / 32768 for s in a][:n]
    rnd = random.Random(seed)
    for _ in range(int(n / RATE * 1.5)):  # ~1.5 clanks per second
        at = rnd.randrange(0, n); f = rnd.uniform(400, 1800); amp = rnd.uniform(0.3, 0.9)
        import math
        for k in range(min(2400, n - at)):
            x[at + k] += amp * math.exp(-k / 400) * math.sin(2 * math.pi * f * k / RATE)
    return x


def power(x):
    return sum(s * s for s in x) / max(1, len(x))


def main(out):
    out = Path(out); out.mkdir(parents=True, exist_ok=True)
    rnd = random.Random(7); truth = []
    for li, line in enumerate(LINES):
        for vi, (voice, wpm) in enumerate(VOICES):
            tmp = out / f"_tts-{li}-{vi}.wav"
            subprocess.run(["espeak-ng", "-v", voice, "-s", str(wpm), "-w", str(tmp), line], check=True)
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(tmp), "-ar", str(RATE), "-ac", "1",
                            str(tmp.with_suffix(".16k.wav"))], check=True)
            speech = read(tmp.with_suffix(".16k.wav")); tmp.unlink(); tmp.with_suffix(".16k.wav").unlink()
            peak = max(abs(s) for s in speech) or 1; speech = [s / peak * 0.5 for s in speech]
            for snr in SNRS:
                pad = rnd.uniform(0.6, 2.4)
                lead = int(pad * RATE)
                x = [0.0] * lead + speech + [0.0] * int(1.0 * RATE)
                onset = (lead + first_sound(speech)) / RATE
                if snr is not None:
                    nz = noise(len(x), seed=li * 100 + vi * 10 + snr)
                    speech_p = power(speech); nz_p = power(nz)
                    g = (speech_p / (nz_p * 10 ** (snr / 10))) ** 0.5
                    x = [a + g * b for a, b in zip(x, nz)]
                m = max(abs(s) for s in x)
                if m > 0.99: x = [s / m * 0.99 for s in x]
                name = f"l{li}-v{vi}-snr{'clean' if snr is None else snr}.wav"
                write(out / name, x)
                truth.append({"file": name, "line": line, "voice": voice, "snr_db": snr,
                              "onset_s": round(onset, 4), "onset_frame": int(onset * 30)})
    (out / "truth.json").write_text(json.dumps(truth, indent=2) + "\n")
    print(f"{len(truth)} clips -> {out}")


if __name__ == "__main__":
    main(sys.argv[1])
