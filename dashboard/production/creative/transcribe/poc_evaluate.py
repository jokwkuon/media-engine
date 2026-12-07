"""Score caption timing and transcript accuracy on the synthetic set.

Usage:
  python poc_evaluate.py TEST_DIR --model small.en --out report.json
  python poc_evaluate.py TEST_DIR --engine stub --out report.json   # checks this harness only

Pass criteria (proposed, from the integration plan): onset within 2 frames (67 ms at 30 fps) of
truth, and the exercise/sets/reps/weight slots match the expected line.
"""
import argparse, json, random, statistics, sys, time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from spoken import normalize  # noqa: E402
import onset  # noqa: E402


def wer(ref, hyp):
    r, h = ref.split(), hyp.split()
    d = list(range(len(h) + 1))
    for i in range(1, len(r) + 1):
        prev, d[0] = d[0], i
        for j in range(1, len(h) + 1):
            cur = min(d[j] + 1, d[j - 1] + 1, prev + (r[i - 1] != h[j - 1]))
            prev, d[j] = d[j], cur
    return d[len(h)] / max(1, len(r))


class Stub:
    """Fake engine: returns the true words with ±150 ms jitter. Proves the scoring, not Whisper."""
    def __init__(self, truth): self.truth = {t["file"]: t for t in truth}; self.rnd = random.Random(1)
    def words(self, path):
        t = self.truth[Path(path).name]; s = t["onset_s"] + self.rnd.uniform(-0.15, 0.15)
        return [{"word": w, "start": round(s + 0.3 * i, 3), "end": round(s + 0.3 * i + 0.25, 3), "probability": 1.0}
                for i, w in enumerate(t["line"].split())]


def main():
    p = argparse.ArgumentParser(); p.add_argument("dir"); p.add_argument("--engine", default="faster-whisper")
    p.add_argument("--model", default="small.en"); p.add_argument("--model-dir"); p.add_argument("--out", required=True)
    p.add_argument("--prompt", help="vocabulary-only initial prompt (never the expected line)")
    p.add_argument("--device", default="cpu", choices=["cpu", "cuda", "auto"])
    p.add_argument("--compute-type", default=None, help="default int8 on cpu, float16 on cuda")
    a = p.parse_args(); d = Path(a.dir); truth = json.loads((d / "truth.json").read_text())
    onset.PROMPT = a.prompt
    if a.engine == "stub":
        stub = Stub(truth); onset.transcribe = lambda _m, path, language="en": stub.words(path); model = None
    else:
        print(f"loading {a.model} on {a.device} (first run downloads the model)...", flush=True)
        t0 = time.time(); model = onset.load_model(a.model, a.model_dir, a.device,
                                                   a.compute_type or ("float16" if a.device == "cuda" else "int8")); load_s = time.time() - t0
    rows = []
    for n, t in enumerate(truth, 1):
        t0 = time.time(); r = onset.analyse(model, d / t["file"], t["line"]); secs = time.time() - t0
        hyp = r.get("transcript", "")
        for key in ("whisperOnsetS", "refinedOnsetS"):
            pass
        w_err = None if r.get("whisperOnsetS") is None else round((r["whisperOnsetS"] - t["onset_s"]) * 30, 2)
        s_err = None if r.get("suggestedSpeechOnsetFrame") is None else r["suggestedSpeechOnsetFrame"] - t["onset_frame"]
        rows.append({**t, "transcript": hyp, "wer": round(wer(normalize(t["line"]), normalize(hyp)), 3),
                     "lineMatches": r.get("lineMatches"), "whisperErrFrames": w_err,
                     "refined": r.get("refinedOnsetS") is not None, "suggestedErrFrames": s_err,
                     "seconds": round(secs, 2)})
        print(f"{n}/{len(truth)} {t['file']} {secs:.1f}s onset err {s_err} frames, match={r.get('lineMatches')} | {hyp}", flush=True)
    def summ(sel):
        rs = [x for x in rows if sel(x)]
        errs = [abs(x["suggestedErrFrames"]) for x in rs if x["suggestedErrFrames"] is not None]
        werrs = [abs(x["whisperErrFrames"]) for x in rs if x["whisperErrFrames"] is not None]
        return {"clips": len(rs), "meanWER": round(statistics.mean(x["wer"] for x in rs), 3),
                "lineMatchRate": round(sum(bool(x["lineMatches"]) for x in rs) / len(rs), 3),
                "suggestedWithin2Frames": round(sum(e <= 2 for e in errs) / len(rs), 3),
                "suggestedMedianAbsErrFrames": statistics.median(errs) if errs else None,
                "suggestedMaxAbsErrFrames": max(errs) if errs else None,
                "whisperOnlyWithin2Frames": round(sum(e <= 2 for e in werrs) / len(rs), 3),
                "whisperOnlyMedianAbsErrFrames": statistics.median(werrs) if werrs else None}
    report = {"engine": a.engine, "model": None if a.engine == "stub" else a.model, "device": a.device, "prompt": a.prompt,
              "modelLoadSeconds": None if a.engine == "stub" else round(load_s, 1),
              "overall": summ(lambda x: True),
              "bySnr": {str(s): summ(lambda x, s=s: x["snr_db"] == s) for s in sorted({x["snr_db"] for x in rows}, key=lambda v: -1 if v is None else v)},
              "rows": rows}
    Path(a.out).write_text(json.dumps(report, indent=2) + "\n")
    print(json.dumps({k: report[k] for k in ("engine", "model", "overall", "bySnr")}, indent=2))


if __name__ == "__main__":
    main()
