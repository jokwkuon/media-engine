"""Suggest speechOnsetFrame for FitWithJim takes and check the spoken line, locally.

Usage:
  python onset.py --expect "Bench press, three sets of eight at one eighty-five." \
      --model small.en --out onset-suggestions.json TAKE.mp4 [TAKE.mp4 ...]

Writes suggestions only. It never edits selections.json: a person confirms each frame by
watching the take, then copies it across. Frames are at 30 fps from the start of the file
given, so run it on the conformed clip that selections.json points at.
"""
import argparse, json, math, subprocess, sys, tempfile, wave
from array import array
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from spoken import normalize, parse_set  # noqa: E402

FPS = 30
RATE = 16000


def pcm(path):
    """Decode any audio/video file to 16 kHz mono float samples with FFmpeg."""
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-ac", "1", "-ar", str(RATE),
                          "-f", "s16le", "-"], check=True, capture_output=True).stdout
    a = array("h"); a.frombytes(raw)
    return [s / 32768 for s in a]


def rms_db(samples, hop=160):
    """10 ms RMS in dBFS."""
    out = []
    for i in range(0, len(samples) - hop + 1, hop):
        chunk = samples[i:i + hop]
        r = math.sqrt(sum(x * x for x in chunk) / hop) or 1e-9
        out.append(20 * math.log10(r))
    return out


def refine(samples, word_start, window=0.35, rise_db=8.0, hold=10):
    """Move Whisper's first-word time to the nearest sustained energy rise.

    Noise floor = 20th percentile of the 0.5 s before the window. Returns None when no rise
    clears the floor, which happens in loud rooms; callers then keep the Whisper time.
    """
    db = rms_db(samples)
    lo = max(0, int((word_start - window) * 100)); hi = min(len(db), int((word_start + window) * 100))
    pre = sorted(db[max(0, lo - 50):lo]) or sorted(db[:50])
    floor = pre[int(len(pre) * 0.2)] if pre else -90
    for i in range(lo, hi - hold):
        if all(d > floor + rise_db for d in db[i:i + hold]):
            return i / 100
    return None


def vad_onset(samples):
    """Start of the first speech region from Silero VAD (bundled with faster-whisper, no download).

    speech_pad_ms=0 so the start is not pulled early. Returns seconds or None.
    """
    import numpy as np
    from faster_whisper.vad import VadOptions, get_speech_timestamps
    ts = get_speech_timestamps(np.asarray(samples, dtype=np.float32),
                               VadOptions(threshold=0.5, speech_pad_ms=0, min_speech_duration_ms=150,
                                          min_silence_duration_ms=300))
    return ts[0]["start"] / RATE if ts else None


PROMPT = None  # optional initial prompt (vocabulary only, never the expected line)


def transcribe(model, path, language="en"):
    segments, info = model.transcribe(str(path), language=language, word_timestamps=True,
                                      vad_filter=False, beam_size=5, condition_on_previous_text=False,
                                      initial_prompt=PROMPT)
    words = [{"word": w.word.strip(), "start": round(w.start, 3), "end": round(w.end, 3),
              "probability": round(w.probability, 3)} for s in segments for w in (s.words or [])]
    return words


def analyse(model, path, expect=None):
    words = transcribe(model, path)
    text = " ".join(w["word"] for w in words)
    out = {"file": str(path), "transcript": text, "words": words}
    if not words:
        out["status"] = "no-speech"; return out
    samples = pcm(path)
    whisper_s = words[0]["start"]
    # Onset: Silero VAD start, nudged to the nearest sustained energy rise within 0.1 s.
    # Whisper's word times were a median 8 frames off on the synthetic set, so they are only a fallback.
    vad_s = vad_onset(samples)
    anchor = vad_s if vad_s is not None else whisper_s
    refined_s = refine(samples, anchor, window=0.1)
    onset_s = refined_s if refined_s is not None else anchor
    out.update({"whisperOnsetS": whisper_s, "vadOnsetS": vad_s, "refinedOnsetS": refined_s,
                "onsetMethod": ("vad" if vad_s is not None else "whisper") + ("+energy" if refined_s is not None else ""),
                "suggestedSpeechOnsetFrame": int(math.floor(onset_s * FPS)),
                "slots": parse_set(text)})
    if expect:
        want = parse_set(expect)
        out["expected"] = want
        out["lineMatches"] = all(out["slots"][k] == want[k] for k in want)
        out["normalizedEqual"] = normalize(text) == normalize(expect)
    out["status"] = "needs-human-confirmation"
    return out


def load_model(name, model_dir=None, device="cpu", compute_type="int8"):
    from faster_whisper import WhisperModel
    return WhisperModel(model_dir or name, device=device, compute_type=compute_type)


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("files", nargs="+")
    p.add_argument("--expect", help="the line the take should contain")
    p.add_argument("--model", default="small.en")
    p.add_argument("--model-dir", help="local CTranslate2 model folder (offline)")
    p.add_argument("--device", default="cpu", choices=["cpu", "cuda", "auto"],
                   help="cpu (default) works everywhere; cuda needs CUDA 12 cuBLAS + cuDNN 9 (see README)")
    p.add_argument("--compute-type", default="int8")
    p.add_argument("--prompt", help="vocabulary-only initial prompt, e.g. 'Workout log: exercise, sets, reps, pounds.'")
    p.add_argument("--out", required=True)
    a = p.parse_args()
    global PROMPT
    PROMPT = a.prompt
    model = load_model(a.model, a.model_dir, a.device, a.compute_type)
    results = [analyse(model, f, a.expect) for f in a.files]
    Path(a.out).write_text(json.dumps({"model": a.model, "fps": FPS, "results": results}, indent=2) + "\n")
    for r in results:
        print(f"{Path(r['file']).name}: frame {r.get('suggestedSpeechOnsetFrame')} "
              f"match={r.get('lineMatches')} \"{r['transcript']}\"")


if __name__ == "__main__":
    main()
