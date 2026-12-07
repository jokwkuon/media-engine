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
