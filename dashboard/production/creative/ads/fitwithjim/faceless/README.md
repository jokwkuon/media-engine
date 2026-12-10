# FitWithJim faceless demos

Private review cuts built from real FitWithJim screen recordings: no presenter, no voice-over. Large type explains what each beat shows, and a restrained camera moves inside a rounded phone window. Each cut is defined by one recipe in `recipes/`, which `render.mjs` renders.

| Recipe | Source | Length |
|---|---|---|
| `recipes/siri-say-the-set.json` | Bundle asset `f10_f11_siri_logging_demo_lb_nerd_siri_bench_220_video` (Demo data) | 15.2 s |
| `recipes/chatgpt-match-cut.json` | Owner screen recording, outside the bundle (Recorded example). Its path goes in `sources.local.json` | 13.7 s |

## Gates this keeps

- **Approval.** The renderer never reads or writes `approval` and does not build a scene registry. Bundle assets stay `review_required`. The V2.2 scene engine requires `permittedUses: production` (`scene/manifest.mjs`), and `build-registry.mjs` would grant it automatically. These demos therefore render outside the engine and are private review files only.
- **Labels.** Persona footage carries the `Demo data` pill. Owner recordings carry `Recorded example`, and rewritten prompts appear only in the cream `Demo prompt · rewritten` panel.
- **Privacy.** Masks are listed in each recipe with source timecodes. Every source is pinned by sha256 and checked before rendering.
- **Claims.** Each recipe lists `claims_supported` and `claims_not_supported`. Don't add Watch, adaptive targets, exercise replacement, or cross-unit PRs.

## Render (from `dashboard/`)

```bash
F=production/creative/ads/fitwithjim/faceless
node $F/render.mjs $F/recipes/siri-say-the-set.json --bundle ~/fwj-inbox/fitwithjim_capture_2026_12_07
node $F/render.mjs $F/recipes/chatgpt-match-cut.json            # needs production-output/fwj-faceless/sources.local.json
node $F/render.mjs $F/recipes/chatgpt-match-cut.json --variant alt-prompt-1
```

`sources.local.json` (git-ignored) maps a source key to a local path: `{ "chatgpt_recording": "/abs/path/to/recording.MP4" }`.

Output goes to `production-output/fwj-faceless/<recipe id>/<variant>/` (git-ignored): the MP4, the `.ass` captions, and `render.json`. `render.json` records the EDL with source in and out timecodes, hashes, and the exact ffmpeg commands.

## Two passes: text changes don't rebuild the video

1. **Plate** (about 30 s): segments, masks, camera, and layout. It is cached as `plate-<hash>.mp4` and rebuilt only when one of those fields changes.
2. **Text** (about 4 s): `overlays` become an ASS file, burned onto the plate with libass. Hooks, captions, prompts, labels, and variants change only this pass.

## What to edit

| Change | Where | Fields |
|---|---|---|
| Hook | recipe `overlays[]`, `id: "hook"` | `text` (also `start`, `end`, `size`) |
| Any caption | `overlays[]`, `type: "caption"` | `text`, `kicker`, `start`, `end` |
| Rewritten prompt | `variants.alt-prompt-N.overlays.demo_prompt` | `text` |
| New text variant | `variants.<name>.overlays.<overlay id>` | any overlay field; `enabled: false` hides one |
| One-off text change | CLI | `--set overlays.hook.text="New hook"` |
| Source clip or timing | `sources`, `segments[]` | `asset_id`/`sha256`, `in`, `out`, `hold` (rebuilds the plate) |
| Punch-in or pan | `camera[]` | `t`, `s` (window px per source px), `cx`, `cy` (source px at the window centre) |
| Privacy mask | `masks[]` | source px box and source-time `from`/`to` |

Times accept seconds or `segN` / `segN+0.5`, so text stays attached to a beat when you retime segments.

## Checks before a cut leaves your machine

`ffprobe` the result (1080×1920, 30/1, AAC track). Then review a 10 fps strip of the window top for status bars and notifications. Watch the whole cut on a phone at normal speed, muted. Both sources have no audio, so the export carries a silent track. Captions quote on-screen text only.

## v2: narrated product demos (`produce.mjs`)

`produce.mjs` builds a finished demo on top of the v1 plate pass (`render.mjs --plate-only`). Each stage caches on a content hash, so a text or caption edit re-encodes in about 8 s.

| Stage | Tool | Output (under `production-output/fwj-faceless-v2/<id>/`) |
|---|---|---|
| plate | `render.mjs --plate-only` (segments, masks, camera) | `plate-<hash>.mp4` |
| voice | `production/creative/audio/voice.py` (shared): Kokoro-82M (Apache-2.0) via kokoro-onnx, local | `voice-<hash>/l*.wav`, `lines.json` |
| alignment | HyperFrames `transcribe` (local whisper small.en), **one clip per line** | `align/<wav hash>/transcript.json` |
| sound | `audio/sound.py`: original numpy synthesis (bed + tick/impact/whoosh/arrive/sting) | `sound-<hash>/` |
| graphics | `graphics/*.html` (GSAP) rendered by HyperFrames: alpha MOV overlays, MP4 end card | `graphics/<id>-<hash>/` |
| captions | libass karaoke, script words timed by the aligned ASR words | `<variant>/<id>.<variant>.ass` |
| mix | voice + sidechain-ducked bed + cues, two-pass linear loudnorm (I −14, PCM TP −2.0) | `<variant>/stems/{voice,music,sfx,mix}.wav` |

```bash
# from dashboard/
node production/creative/ads/fitwithjim/faceless/produce.mjs production/creative/ads/fitwithjim/faceless/recipes/v2/siri-demo.json \
  --bundle ~/fwj-inbox/fitwithjim_capture_2026_12_07 [--variant voice-af_heart|hook-b]
node production/creative/ads/fitwithjim/faceless/produce.mjs production/creative/ads/fitwithjim/faceless/recipes/v2/chatgpt-demo.json \
  [--variant handoff-a|alt-prompt-1|alt-prompt-2]
# edits without touching the recipe:
#   --set overlays.hook.text="Mid-rest? Say it."   --set narration.l2.text="..."   --set narration.voice=af_heart
```

Recipe times accept numbers, `segN[+x]`, `tail[+x]`, `line:ID`, `lineEnd:ID` and `word:ID:WORD[+x]`. A word reference resolves to the aligned spoken word. For example, the Siri impact cue and chip landing use `word:l2:logged`, so they stay on the word if the voice changes.

Every `render.json` records the source hashes, EDL, the placed narration lines, the ASR text per line with its 1:1 or proportional mapping, cue times with their purpose, stem and final loudness, every command, and stage timings.

Setup (local, no paid calls):
- **Voice venv:** `python3 -m venv ~/.local/share/media-engine-voice && …/bin/pip install kokoro-onnx soundfile`. Put the model files from the kokoro-onnx `model-files-v1.0` release in `~/.local/share/media-engine-voice/models`.
- **Headless Chrome on WSL** needs `libnss3` and `libnspr4`. Without sudo, run `apt-get download libnss3 libnspr4` and `dpkg-deb -x` both into `~/.local/share/media-engine-chrome-libs/root`; `produce.mjs` adds that to `LD_LIBRARY_PATH` (override with `CHROME_LIBS`).
- **HyperFrames CLI** comes from `production/hyperframes/node_modules` in this checkout or `~/projects/media-engine` (override with `HYPERFRAMES_BIN`). Telemetry is turned off per call.

Gotchas found while building v2:
- Whisper timestamps drift across the silence between lines when the whole placed stem is transcribed. Align each line on its own clip and offset the words by the line's placement.
- AAC encoding overshoots the PCM true peak by about 0.1 dB. Mix to −2.0 dBTP so the delivered file stays under −1.5.
- Clamp each caption chunk to the start of the next chunk across lines, not only within a line.
- A plate render once stalled on a 9p read of the USB source. A timed retry completed in 12 s. Use `timeout` when running from `/mnt/*` sources.
