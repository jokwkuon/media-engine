# FitWithJim ads: production handoff for Codex

Three 15-second 9:16 ads (TikTok first, then Reels and Shorts), built on the existing V2.2 scene engine (`production/creative/run scene`). Everything Codex needs is in **`ads_handoff.json`** (inputs, assets, shots, steps, acceptance criteria). This README is the short version.

**Status:** FitWithJim functionality checks and filming are **PENDING** the owner's confirmation. No footage exists yet. Jim records it with `FILMING_CHECKLIST.md` only after those checks pass (the home-test line logs correctly, and he reports whether the edit control and history screen exist). Nothing here posts, spends money, writes to the database, or creates a `marketing_posts` draft.

## Product truth (do not exceed)
Verified (2026-12-06, fitwithjim.com): iPhone app; say a set in your own words ("bench press, three sets of 8 at 185") and Jim formats it into an editable log (exercise, sets, reps, weight); works through the phone or headphone mic; iPhone only at launch; free download, 7-day trial then monthly (price TBC); coming December 2026; waitlist emails once at launch. Workout history is collected (privacy policy).
**Never in an ad:** Apple Watch, rep counting, last-session read-back, spoken corrections, RPE, coach voices, a price, an App Store listing, works-in-pocket/locked-phone, or any competitor name/UI. See `claims` in the JSON.

## Layout (all paths relative to the repo root)
```
dashboard/production/creative/ads/fitwithjim/
  README.md                  this file
  INTAKE.md                  git-ignored raw-footage drop, checksum manifest, unrun backup bucket
  FILMING_CHECKLIST.md       what Jim records, with exact filenames
  ads_handoff.json           machine-readable handoff (source of truth)
  assets.sources.json        asset ids -> kinds/files for the registry
  selections.template.json   take selection + in-points (copy to ASSET_ROOT/selections.json)
  manifests/                 V2.2 scene manifests: 3 ads + no-edit and no-history variants
  compositions/              HyperFrames HTML cards (1080x1920, 30 fps)
  scripts/                   intake.py, make-audio.sh, conform.sh, build-registry.mjs, make-captions.mjs, finish.sh, validate-handoff.mjs
```
Raw footage never enters Git. It stays in git-ignored `dashboard/production-intake/fitwithjim/<shoot-date>/` (`INTAKE.md`), using the checklist filenames. Conform reads that directory: `production-output/asset-vault/fwj-ads/<shoot-date>/raw` is a symlink to the intake folder, and `conform.sh` reads `$ASSET_ROOT/raw`. Conformed clips and renders stay in git-ignored `dashboard/production-output/` (`fwj-ads` for output). Never commit raw footage.

## Run order (from `dashboard/`)
See `pipeline_steps` in the JSON for the exact commands: place files in the intake directory and record and verify `intake-manifest.json` as described in `INTAKE.md` → make-audio → conform (reads the intake path) → select takes and mark owner-cleared takes `"approval": "approved"` → build-registry (validates manifests with the repo's Zod schemas; uncleared owner footage stays test-only, so its ads render only with `--use test`) → render ad 03 first, then 01 and 02 → captions + finish → QC → stop. `node production/creative/ads/fitwithjim/scripts/validate-handoff.mjs` checks the handoff itself (no footage needed).

## Engine facts that shaped the design
- Clips must be exactly 1080x1920 at 30/1 fps; `conform.sh` guarantees it (cameras are cover-cropped, screen recordings are contained at 1600 px tall on forest so UI stays out of TikTok's chrome).
- Manifest `evidence` must be `[]` (only catalog study URLs are approved). Complaint evidence links are in the JSON, not in manifests.
- Engine overlays (white text, translucent box) are all anchored **top** (y>=224). Spoken-word captions are burned afterwards by `finish.sh` at y=1440 baseline.
- Scene previews (`--preview`) don't work for clip shots; render at native scale.
- Ad 3's noisy-gym take uses `preserve-source` with no cues and no processing, so the gym noise is the proof.
