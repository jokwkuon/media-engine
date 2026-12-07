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
export LD_LIBRARY_PATH=$(.venv-asr/bin/python -c 'import nvidia.cublas.lib, nvidia.cudnn.lib; print(list(nvidia.cublas.lib.__path__)[0] + ":" + list(nvidia.cudnn.lib.__path__)[0])')
.venv-asr/bin/python production/creative/transcribe/poc_evaluate.py /tmp/asr-test --model small.en --device cuda --out /tmp/asr-report-gpu.json
```

The `export` lasts for that terminal only. CPU is fast enough for 60 short clips.

## Test set and measurement

`poc_make_audio.py OUT` builds 60 permitted, fully synthetic clips: 5 workout lines × 3 eSpeak NG voices × 4 noise levels (clean, 20, 10, 5 dB SNR of pink noise plus synthetic plate clanks), each with a random 0.6–2.4 s lead-in, so the true onset is known to 10 ms. `poc_evaluate.py OUT --model small.en --out report.json` scores word error rate (after number normalization, so "one eighty-five" = "185"), whether the parsed slots match, and the onset error in frames at 30 fps. Proposed pass mark: within 2 frames, and the slots match.

`--engine stub` replaces Whisper with the true words plus ±150 ms jitter. It tests this harness, not Whisper.

## Status (2026-12-07)

**First real run (owner's PC, small.en, CPU, 60 eSpeak clips):** mean WER 0.511, slots matched on 8/60, Whisper-based onsets within 2 frames on 21/60 (median 8 frames off, worst 53). Whisper's own first-word time: 9/60 within 2 frames.

**Verdict.**
- *Transcripts:* WER was about the same on clean audio (0.475) as at 10 dB (0.439), so noise is not what breaks it. The robotic eSpeak voices are the most likely cause (not confirmed: per-clip transcripts were not inspected; the evaluation now prints them). A synthetic voice cannot measure accuracy. Next test: the owner's own voice via `--voice-dir`. Model size and a vocabulary prompt (`--prompt`) are decided after that run, not before. The prompt must never contain the expected line, or the line check would grade itself.
- *Onset:* Whisper word times are too loose for frame-accurate captions. `onset.py` now takes the start from Silero VAD (bundled with faster-whisper, no download), nudged to the nearest energy rise within 0.1 s, and keeps Whisper only for the transcript. On the same 60 synthetic clips this put 55/60 onsets within 2 frames (median 0, worst 5); by noise level 15/15 clean, 14/15 at 20 dB, 14/15 at 10 dB, 12/15 at 5 dB. Measured in the cloud sandbox with the stub transcriber, which does not affect the VAD onset. Synthetic pink noise and clanks are not a real gym: music and other voices may fool VAD.
- Nothing here is verified for FitWithJim footage.

## Next test: your own voice

Record each line once in a quiet room (Voice Memos is fine), with about 1 s of silence before speaking, and save them as `line0.m4a` … `line4.m4a` in the order of `LINES` in `poc_make_audio.py`:

0. Bench press, three sets of eight at one eighty-five.
1. Incline dumbbell press, three sets of ten at sixty.
2. Cable row, three sets of twelve at one hundred ten.
3. Squat, five sets of five at two twenty-five.
4. Deadlift, three sets of three at three fifteen.

```bash
.venv-asr/bin/python production/creative/transcribe/poc_make_audio.py /tmp/asr-own --voice-dir ~/asr-lines
.venv-asr/bin/python production/creative/transcribe/poc_evaluate.py /tmp/asr-own --model small.en --out /tmp/asr-own.json
```
