# FitWithJim v3: art-directed product ads (candidate)

v3 replaces the rejected faceless Siri V2 look. It has three concepts and one hero candidate (Direction B, "Say the set"), with a verified, reproducible render path. **Nothing here is approved for publishing.**

```sh
cd dashboard
node production/creative/ads/fitwithjim/v3/prepare.mjs                       # verify pinned inputs, build footage/J/fonts links
node production/creative/ads/fitwithjim/v3/render.mjs b-say-the-set --version v15
# variant one-answer patches v14's white card: check out the v14 composition (git f3d27b4) first; v15 has no card
# targeted repair: re-render frames [A,B) only and splice into an earlier picture
node production/creative/ads/fitwithjim/v3/render.mjs b-say-the-set --version v15 --repair-from <…/v14/picture.mp4> --frames 70 104
python3 production/creative/ads/fitwithjim/v3/board.py production/creative/ads/fitwithjim/v3/storyboards.json RAW OUT FONT.ttf
```

Outputs go to `production-output/creative-overhaul-2026-12-07/` (git-ignored). Each master has a `render.json` holding its sha256, encoded-file loudness, ffprobe format and colour, freeze and black detection, authorization record, timings and exact commands.

| Path | What |
|---|---|
| `docs/01-forensic-review.md` | Why Siri V2 failed |
| `docs/02-reference-study.md`, `docs/references.json` | 13 official references, 6 time-coded breakdowns, structured records |
| `docs/03-art-direction-and-concepts.md` | Art direction, three concepts, the seven questions, time-coded scene spec |
| `docs/04-production-and-benchmark.md` | Toolchain, measured times, version history, the overwrite incident |
| `docs/05-review.md` | Hard rejects, rubric, three blind reviews, before/after |
| `docs/06-comprehension-test-kit.md` | Owner-run viewer test (no answers invented) |
| `docs/07-assets-and-rights.md` | Asset and rights manifest |
| `docs/08-v15-revision.md` | v15: real-time proof edit, timeline, checks, sound, open decisions |
| `recipe.json` | Candidate product-demo recipe (not approved) |
| `concepts/*/index.html` | HyperFrames compositions (A, B, C) |
| `render.mjs`, `prepare.mjs`, `audio/score.py`, `board.py` | Production code |

Skill: `.agents/skills/media-engine-art-direction/` (brand tokens in `brands/fitwithjim.json`).
