# Local caption timing (faster-whisper proof of concept)

Today `ads/fitwithjim/scripts/make-captions.mjs` needs `speechOnsetFrame` typed by hand after watching each take. `onset.py` suggests that frame and checks that the take says the expected line (exercise, sets, reps, weight). It writes suggestions only. A person confirms each frame before it goes into `selections.json`.

```bash
python -m venv .venv && .venv/bin/pip install -r production/creative/transcribe/requirements.txt
.venv/bin/python production/creative/transcribe/onset.py --model small.en \
  --expect "Bench press, three sets of eight at one eighty-five." \
  --out onset-suggestions.json CONFORMED_TAKE.mp4
```

## Test set and measurement

`poc_make_audio.py OUT` builds 60 permitted, fully synthetic clips: 5 workout lines × 3 eSpeak NG voices × 4 noise levels (clean, 20, 10, 5 dB SNR of pink noise plus synthetic plate clanks), each with a random 0.6–2.4 s lead-in, so the true onset is known to 10 ms. `poc_evaluate.py OUT --model small.en --out report.json` scores word error rate (after number normalization, so "one eighty-five" = "185"), whether the parsed slots match, and the onset error in frames at 30 fps. Proposed pass mark: within 2 frames, and the slots match.

`--engine stub` replaces Whisper with the true words plus ±150 ms jitter. It tests this harness, not Whisper.

## Status (2026-12-07)

- Harness: built and run with the stub on all 60 clips. Slot parsing matched 60/60. The energy refinement put the onset within 2 frames on 15/15 clean clips; 15/15 at 20 dB, 12/15 at 10 dB and 11/15 at 5 dB (largest miss 7 frames), because clanks near speech look like onsets. The stub's raw times alone landed within 2 frames on 25/60.
- faster-whisper 1.2.1 installs from PyPI, but its models download from huggingface.co, which the cloud sandbox blocks. **No Whisper accuracy or timing has been measured yet.** Run the evaluation where huggingface.co is reachable (the owner's PC), or point `--model-dir` at a local CTranslate2 model.
- FitWithJim footage: not tested. Nothing about real takes is verified.
