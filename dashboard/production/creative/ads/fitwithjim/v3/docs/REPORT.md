# Final report: Creative Quality Overhaul and Production Benchmark (2026-12-07)

> **Superseding candidate: v15** (same day). The white card is removed, "Log sets by voice." is on frame 0, and the real timer reset runs in real time at 2.033 s with no waiting removed. See `08-v15-revision.md`. This report describes the v14 pass and is kept as it was for comparison.

## A. What was wrong

Siri V2 passed every technical gate and still looked amateur. Its problems:

- A timer as the first frame.
- The whole phone screen floating in a green void.
- A lime "✓ LOGGED" chip that read as fake UI.
- Corner labels explaining the edit.
- Small grey tutorial captions.
- About 7 s with no visual change.
- The wrong brand: a lowercase lime "jim" on green.

The causes were in the process: technical-only gates, no art direction or brand tokens, a tutorial mindset, no reference grammar, and no visual self-rejection. Details: `01-forensic-review.md`.

## B. What was learned

From 13 official films, with 6 time-coded (`02-reference-study.md`, `references.json`):

- Product truth at frame 0.
- One line per beat.
- Let the real value change on screen (WHOOP).
- Line, then the UI that proves it (Notion).
- One colour as the hero on black and white (Apple).
- Numerals as composition (Territory).
- A quiet end card with a sentence ask (Notion, Arc).

## C. What changed

**Creative.**
- Working FitWithJim art direction: the official J, black and white, Inter, a 124 px grid, the app's own blue as the only colour, real UI never painted over, a dry original score.
- Three distinct concepts. B was chosen and built to v14.

**Production.**
- `render.mjs`: an authorization gate, exact-text variants, frame-range targeted repair, verification on the encoded master, read-only media.
- `score.py`: original synthesis.
- `board.py`: storyboards labelled REAL / AD / MIX.
- Captions.
- A candidate recipe.

**Reusable.**
- The `media-engine-art-direction` skill, with brand files kept separate.
- An objective → technique → tool → validation map keyed to the resource registry.

## D. What was produced

All under `dashboard/production-output/creative-overhaul-2026-12-07/`; see its README.

- **Start here:** `00-WATCH/`.
- **Storyboards:** `02-storyboards/{a-the-interruption,b-say-the-set,c-more-training}-storyboard.jpg` and `directions-side-by-side.jpg`.
- **Motion studies:** `03-motion-studies/ms1…ms5.mp4`.
- **Candidate:** `04-candidate/b-say-the-set/v14/fwj-v3-b-say-the-set_v14_1080x1920_30fps.mp4`, 9.9 s, sha256 `342fd993…5b920`, with stems and captions.
- **Variant:** `04-candidate/b-say-the-set.one-answer/v14/`.

## E. What actually improved

Evidence: `05-review.md`, `05-before-after/`.

- **Better:**
  - Correct brand.
  - Real proof in frame: the timer jumps from 1:12 to 2:30 as "220×5" turns white.
  - Type at a professional scale.
  - No HUD or fake UI.
  - A clear ask.
  - Shorter.
- **Not yet good enough:**
  - Passive opening.
  - The proof is visible for too short a time.
  - "Voice" is named late.
  - Low cadence: 2.0 luma events per 10 s, against 7.7–8.8 for athletic references.
  - Screen only.
- **Blind review scores:** 58 → 62 → 64 out of 100. **That is below the internal bar of 80.**

## F. What was independently verified

**Technical, measured on the files:**
- Full decode with `-xerror`.
- 1080×1920, 30/1, 297 frames.
- H.264 High yuv420p, bt709 primaries, transfer and matrix, tv range.
- AAC-LC 48 kHz stereo.
- −14.0 LUFS and −1.8 dBTP on the **encoded** MP4.
- No black frames; the only freeze is the end-card hold.
- `hyperframes check`: 0 errors and no safe-zone findings.
- A hand check of words inside the footage against the rail and the 1248 px limit.
- Caption timing: no overlaps. One cue runs at 38.6 characters per second (Siri's full sentence), which is recorded as a limit.
- Authorization gate: 4 negative tests.
- Reproducibility: a rebuilt picture was pixel-identical; the repair matched a full render (PSNR 57.2 dB).
- All 19 earlier masters still match their sha256.

**Creative:** three blind reviews in separate agent contexts. They are **not human reviewers**, and they had no audio.

## G. What remains unverified

- **Audio has never been heard** by a person, or by me: this environment can't play sound.
- No full-speed playback on a phone.
- No human comprehension test (the kit is ready: `06-comprehension-test-kit.md`).
- **No owner approvals:** the v14 verdict, the footage asset (`review_required`), the exact artifact, the Inter typeface, and the working copy ("Log sets by voice.", "Back to your rest.").
- Whether "Yes." is acceptable, given the reply's wording isn't recorded.

## H. Engineering changes

**Branch:** `creative/fwj-art-direction-v3`.

**Commits:**
- `58c235c`, `0c3cce6`: faceless v1 and v2, earlier local work now pushed after inspection.
- `cdbb69d`: v3, the skill and docs.
- `a57b9f6`: the review fixes.

**Draft PR:** #22, base `feature/product-intelligence-scaffold` (#20, feeding #18).

**Safety.** All outgoing files were inspected: text only, no media, no credentials, no personal data. A machine-specific logo path was turned into a required environment variable. No force-push, no merge, no branch closed, no hosted changes, no migrations. The PR #21 registry fix was left as it is. The new render path enforces the same approval rule independently and has no publish path.

**Tests.** No shared application code changed, so the app's tests weren't run. The pipeline checks are listed in F.

## I. Knowledge retention

**Skill:** `.agents/skills/media-engine-art-direction/`. Its files:
- `SKILL.md`
- `references/{principles,concept-questions,review,formats,reference-record,production-map}.md`
- `brands/fitwithjim.json`
- a `.claude/skills` symlink

**Recipe:** `v3/recipe.json`, a candidate, not frozen.

**Vault notes:**
- `Production/FitWithJim Siri V2 rejection`
- `Production/FitWithJim art direction`
- `Production/FitWithJim v3 creative overhaul`
- `Production/Creative production lessons`
- `Research/Reference study 2026-12-07 product and athletic films`
- `Research/Amendment proposal 2026-12-07 creative quality gates`. This is a proposal only; the spec is unchanged.
- Links added to `Production memory` and the V2 note.

**Fresh-agent test** (Lock Screen controls; `08-learning-test/REPORT.md`). Result: **partially demonstrated**.
- The fresh agent found the brand file, the V2 rejection, the references, the lessons and the recipe, and it repeated none of the V2 failures.
- Its first motion study sliced a UI row mid-move, the same class of defect B had. Its own review caught and fixed it.
- It found real data problems: the manifest says Lock Screen is "verified", but the bundle docs say "not yet verified". The footage also shows the 45 lb bug (fwj-015).
- This is one run, not proof that learning persists.

## J. Economics

- **Provider spend:** $0.
- **Compute:** local CPU. 30 recorded candidate renders (`render.json`) took 931 s in total, 838 s of it picture rendering. On top of that came 5 motion studies (83 s) and storyboard snapshots. A full picture takes about 35 s; sound plus master plus verify about 3 s.
- **Targeted repair:** 10–19 s, against about 35 s (and 43 s with a variant).
- **Blind review:** about 2–3 minutes per round, from a separate agent.
- **Human review time spent so far:** 0.
- **Repeat effort for a new cut in this recipe:** retime or retext the beat table, re-render (under 1 min), review sheets, one blind review (about 3 min), then owner review.

## K. Remaining actions that need you

1. Watch `00-WATCH/1…v14` and `2…One answer` on your phone, with sound. Give a verdict and choose "Yes." or "One answer.".
2. Decide whether `siri_bench_220` may be used beyond internal review.
3. Run the comprehension test with 3 lifters, using the kit.
4. Approve or replace the Inter typeface and the working copy.
5. Settle whether Lock Screen (f12_f13) is verified: the manifest and the bundle docs disagree. The footage also needs a re-shoot (45 lb bug fwj-015).
6. Review draft PR #22 when you review #20 and #18.

## L. Verdict

**INTERNAL REVIEW: NOT READY FOR OWNER APPROVAL AS FINAL.** v14 is a materially better, truthful, on-brand candidate that's worth your eyes. Its blind scores (58 → 64) are below the 80 bar, and the opening and proof timing need one more creative pass, which I'd run after your verdict on the direction.
