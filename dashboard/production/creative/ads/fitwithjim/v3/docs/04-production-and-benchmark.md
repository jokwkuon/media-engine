# 04 · Toolchain, production and measured economics

## Toolchain inspected (2026-12-07, this machine)

| Tool | State | Used here | Why / why not |
|---|---|---|---|
| HyperFrames 0.9.104 (CLI, 448 catalog items, vendored GSAP 3.14.2) | working | yes: compositions, `check`, `snapshot`, `render`, range render | Deterministic type, layout and masked camera moves over real footage. Blocks checked: ui-focus-zoom, device-frame-stage, svg-mask-reveal, number-pop-in, logo-brand-close, caption-editorial-emphasis. Their *techniques* (clip-path window, camera reframe, number emphasis) are re-expressed in ~120 lines per concept instead of importing blocks styled for other looks. |
| GSAP 3.14.2 | working (vendored by HyperFrames) | yes | Timeline with one beat table |
| FFmpeg / ffprobe 8.0.1 | working | yes | All-intra conform (bt601 → bt709), mix, loudnorm, mux, verification, review sheets |
| Playwright (in the main checkout) | installed | indirectly (HyperFrames' own Chrome) | Not needed separately |
| Python numpy + soundfile (voice venv) | working | yes: `audio/score.py` | Original synthesis, no samples |
| Kokoro TTS | used by v2 `produce.mjs`; not in the voice venv checked here | no | The hero has no narration (muted-first; avoids narrator versus Siri confusion) |
| Whisper / faster-whisper | not installed in the venv checked | no | No speech to time; the captions transcribe on-screen text |
| Blender | not on PATH | no | 3D adds nothing to a UI-truth film |
| ComfyUI / Qwen-VL | not found | no | Generative imagery is less convincing than real footage, and its rights would need review |
| GPU: RTX 3060 | present | no (`--no-browser-gpu` for determinism) | — |
| v2 `faceless/produce.mjs` | working | no | Its look (lime, HUD chip, phone box) was the rejected one |
| Scene engine + `build-registry.mjs` | working; PR #21 fixes asset approval | no | Built for the 3D or character pipeline, not for screen-recording ads |

**Paid generation used: none. Provider spend: $0.**

## Files (source, committed)

- `v3/prepare.mjs`: verifies pinned inputs (`inputs.lock.json`), builds the all-intra footage and the J alpha, and links assets into each concept.
- `v3/concepts/{a-the-interruption,b-say-the-set,c-more-training}/index.html`: the compositions.
- `v3/render.mjs`: authorization gate → picture → sound → mix → master → verify → `render.json`. Options:
  - `--variant NAME`: applies the exact-text patches in `variants/<id>.<NAME>.json`.
  - `--repair-from PICTURE --frames A B`: re-renders only frames [A,B) and splices them in.
- `v3/audio/score.py` and `audio/cues.b-say-the-set.json`: original score; the beat times follow the composition's `const T`.
- `v3/board.py` and `storyboards.json`: captioned storyboard boards (REAL / AD / MIX).
- `v3/captions/b-say-the-set.{srt,vtt}`: sidecar captions.

## Measured times (wall clock, this machine, 30 fps, 1080×1920)

| Job | Time |
|---|---|
| Storyboard snapshots, 8 frames per concept | ~20–30 s each |
| Motion study, 3–4.4 s range | 12.6–22.0 s |
| Full picture render, 9.9–12.5 s film | 33.4–49.5 s (first run 49.5, then 33–39) |
| Sound, mix, two-pass loudnorm, mux, full verification | ~3 s |
| Variant (text patch) plus full re-render | 42.9–43.9 s |
| **Targeted repair**, 28-frame range, re-render plus splice plus master | **10.0–13.0 s** |
| Targeted repair, 80-frame range | 19.0 s |

The targeted repair matched a full re-render: PSNR averaged 57.2 dB, with a minimum of 51.4 dB on unchanged frames (one extra x264 generation). The rebuilt v8 picture decodes pixel-identical to the v8 master (PSNR ∞), so the pipeline is reproducible. No "8-second re-render" is claimed: a whole film still takes about 35 s.

## Version history of the hero (all kept; nothing overwritten)

| Version | Change | Why |
|---|---|---|
| v1 | first full cut, 12.5 s | — |
| v2 | one beat table; hook 2.95 → 2.35 s; no black gap; shorter rest hold | my own motion-study review |
| v3–v4 | text moved out of the TikTok rail; frame 0 shows the prompt; end card centred | `check` warnings, my review |
| v5–v9 | footage words out of the rail; label moved onto footage; **real timer restart in frame**; no sideways word cuts; waitlist ask; label never crosses the banner (v9 by targeted repair) | blind review, round 1 (58/100, reject) |
| v10–v13 | screen below the platform band removed; "est" fragment hidden; edit disclosed ("edited for time"); room tone instead of digital silence; stronger ask (v13 by targeted repair) | blind review, round 2 (62/100, revise) |

Variant `one-answer` ("One answer." instead of "Yes.") exists at every version from v2. A blank-card `no-yes` variant was rejected because it left a 1 s empty frame.

## Incident: overwritten intermediate pictures

Review-sheet commands like `ffmpeg -y -i dir/*.mp4 … out.png` expanded the glob to two files. ffmpeg treated the second, `picture.mp4`, as an output and overwrote it. This affected the intermediate pictures of v2 (variant) and v4–v8. **Every master was only ever an input; all 19 still match their recorded sha256.**

- The first base repair (v9) used a clobbered base. It's kept as `v9-REJECTED-bad-splice-base`, and the repair was redone from a clean rebuild.
- Fix: `render.mjs` now makes rendered media read-only.
- Rule: never glob a render folder into ffmpeg `-i`.
