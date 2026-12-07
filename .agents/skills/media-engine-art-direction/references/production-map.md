# From creative objective to a validated render

Tools and their install, verification, cost and licence state live in the resource registry: `dashboard/production/resources/registry.json` (100 entries; query with `node production/resources/find.mjs --style … | --text … | --horizon v0`). This map adds what the registry doesn't hold: which technique serves which objective, and how the result is checked. Use registry IDs and don't copy registry facts here.

| Objective | Technique | Required assets | Tool (registry id) | Recipe | Validation |
|---|---|---|---|---|---|
| Product demo, short ad | Authentic screen capture, cropped to meaning; one state change per beat; ad type beside the UI | Screen recording pinned by sha256 and approved for the use; brand file; licensed font | `hyperframes` + `ffmpeg` | `dashboard/production/creative/ads/fitwithjim/v3/recipe.json` (**candidate**, not approved) | `hyperframes check`; hand check of words inside footage against the rail; phone-scale sheets; hard rejects; blind review; owner approval of the sha256 |
| Kinetic typography | Time-coded words, one idea per beat, blur-in or fill | Copy, font, beat table, cue file | `hyperframes` (GSAP) | v3 concepts A and C (concept stage) | Read every word at 150 px width; 0.5 s + 0.3 s per word; `check` |
| Educational comparison | Structured side by side with factual labels | Verified data and sources | Existing scene renderer (`production/creative/scene`) | Scene recipes in `production/creative/` | Fact check against sources plus visual review (`media-engine-visual-criticism`) |
| Exercise demonstration | Recorded movement or 3D with a rig | Licensed footage or a mocap clip plus rig | Blender pipeline entries in the registry (check `installation` first) | `production/creative/FITNESS-MOCAP.md` | Anatomical and motion review (`media-engine-fitness-visualization`) |
| Product carousel or end card, any brand | Product panel, hero number, data trail (`production/creative/techniques/`) | Real screens pinned by sha256; brand `tokens` block | `production/creative/templates/product-panel/render.mjs` (Playwright stills) | `templates/product-panel/specs/*.json` (**candidate**) | Three stills before motion; placeholder stills never shown as footage; `stills.json` records approval state |
| Brand sign-off | Official mark with signature motion; one line; the ask | Official mark (alpha), wordmark, URL | `hyperframes` | v3 S5 | Held ≥ 2 s; inside the safe area; mark unaltered |
| Original sound | Synthesized cues following the beat table | Cue JSON | numpy + soundfile (voice venv); `ffmpeg` loudnorm | `v3/audio/score.py` | EBU R128 on the **encoded** file; −14 LUFS; true peak ≤ −1.5 dBTP; a human listen (cannot be done by the agent) |

**Previously acceptable output:** none yet. A recipe becomes "approved example" only after the owner accepts an exact artifact. Record that acceptance in the recipe and in the registry entry's `evidence`.
