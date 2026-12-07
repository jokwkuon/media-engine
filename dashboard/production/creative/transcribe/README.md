# Local caption timing (faster-whisper proof of concept)

Today `ads/fitwithjim/scripts/make-captions.mjs` needs `speechOnsetFrame` typed by hand after watching each take. `onset.py` suggests that frame and checks that the take says the expected line (exercise, sets, reps, weight). It writes suggestions only. A person confirms each frame before it goes into `selections.json`.

```bash
python -m venv .venv && .venv/bin/pip install -r production/creative/transcribe/requirements.txt
.venv/bin/python production/creative/transcribe/onset.py --model small.en \
  --expect "Bench press, three sets of eight at one eighty-five." \
  --out onset-suggestions.json CONFORMED_TAKE.mp4
```

Both scripts run on the CPU by default (`--device cpu`). `--device auto` lets CTranslate2 pick a GPU when it sees one, and fails if the CUDA libraries are missing (`libcublas.so.12 is not found`).

### Optional: GPU (NVIDIA, e.g. RTX 3060 under WSL)

CTranslate2 4.x needs CUDA 12 cuBLAS and cuDNN 9. They can come from pip, inside the same venv:

```bash
.venv-asr/bin/pip install nvidia-cublas-cu12 "nvidia-cudnn-cu12==9.*"
export LD_LIBRARY_PATH=$(.venv-asr/bin/python -c 'import os, nvidia.cublas.lib, nvidia.cudnn.lib; print(os.path.dirname(nvidia.cublas.lib.__file__) + ":" + os.path.dirname(nvidia.cudnn.lib.__file__))')
.venv-asr/bin/python production/creative/transcribe/poc_evaluate.py /tmp/asr-test --model small.en --device cuda --out /tmp/asr-report-gpu.json
```

The `export` lasts for that terminal only. CPU is fast enough for 60 short clips.

## Test set and measurement

`poc_make_audio.py OUT` builds 60 permitted, fully synthetic clips: 5 workout lines × 3 eSpeak NG voices × 4 noise levels (clean, 20, 10, 5 dB SNR of pink noise plus synthetic plate clanks), each with a random 0.6–2.4 s lead-in, so the true onset is known to 10 ms. `poc_evaluate.py OUT --model small.en --out report.json` scores word error rate (after number normalization, so "one eighty-five" = "185"), whether the parsed slots match, and the onset error in frames at 30 fps. Proposed pass mark: within 2 frames, and the slots match.

`--engine stub` replaces Whisper with the true words plus ±150 ms jitter. It tests this harness, not Whisper.

## Status (2026-12-07)

- Harness: built and run with the stub on all 60 clips. Slot parsing matched 60/60. The energy refinement put the onset within 2 frames on 15/15 clean clips; 15/15 at 20 dB, 12/15 at 10 dB and 11/15 at 5 dB (largest miss 7 frames), because clanks near speech look like onsets. The stub's raw times alone landed within 2 frames on 25/60.
- faster-whisper 1.2.1 installs from PyPI, but its models download from huggingface.co, which the cloud sandbox blocks. **No Whisper accuracy or timing has been measured yet.** Run the evaluation where huggingface.co is reachable (the owner's PC), or point `--model-dir` at a local CTranslate2 model.
- FitWithJim footage: not tested. Nothing about real takes is verified.
