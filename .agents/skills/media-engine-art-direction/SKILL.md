---
name: media-engine-art-direction
description: Art-direct a Media Engine ad or product demo before and after rendering. Use when turning a brief into references, a brand-correct visual system, storyboards and motion studies, and when reviewing a render at phone scale to reject amateur work or plan a targeted repair. Brand-aware: loads the brand's own token file and never applies one brand's look to another.
---

# Media Engine art direction

Technical gates (decode, loudness, safe zone) prove a file plays. They say nothing about whether it is good: FitWithJim Siri V2 passed all of them and was rejected as amateur. This skill is the creative half. Follow the steps in order; each ends in an artifact a person can look at.

Layers, kept separate (never let a lower one leak into a higher one):

| Layer | Where it lives |
|---|---|
| Universal principles | this file, `references/principles.md` |
| Brand rules | `brands/<brand>.json` (tokens, proof rules, claims) and the brand's context in `dashboard/src/lib/brand-context.ts` |
| Format (9:16 ad, demo, carousel) | `references/formats.md` |
| Platform UI | HyperFrames `check` (`outside_safe_zone`) and the `hyperframes` skill's `references/types/vertical.md` |
| Rendering | the `hyperframes` / `hyperframes-cli` skills, or the existing renderer the recipe names |

Related skills, not repeated here: `media-engine-visual-criticism` (critic benchmarks for scene-engine shots), `media-engine-creative-repair` (typed shot edits in the scene engine), `media-engine-motion-graphics` (overlays on moving subjects), `media-engine-sound-design`.

## 1. Read the brief and the truth

- Write down: objective (e.g. waitlist signups), audience, the single message, and the verified claim with its evidence file. If a claim has no recording or document behind it, it is not a claim. Mark what the evidence does not show (e.g. how Siri was invoked, what the user said).
- Load `brands/<brand>.json`. No file → stop and build one from the brand's official assets with the owner; do not borrow another brand's.
- Find the previous attempts and their rejection notes (vault: `Production/`, repo: `production/creative/ads/<brand>/`). List what was rejected and why before designing anything.

## 2. Study references (real, official, accessible)

- At least 12 official films across the brand's category and adjacent craft (category leaders, product-UI films, editorial type). Record each in the reference-record shape in `references/reference-record.md`.
- Time-code at least 6: hook (0–1 s), first proof, each state change, payoff, end card. Measure cadence (state changes per 10 s) the same way for references and your own cut.
- Extract principles, never expression: no copied footage, music, logos, layouts or distinctive creator styles.

## 3. Art direction

Decide, in writing, before any render: palette (from the brand file only), type family and roles, grid (one left line, a safe column), the hero object and its scale (≥ 40 % of frame when it matters), what is authentic product footage vs. advertising type, motion language (eases by role, one signature move), sound direction (cues, not a bed of noise). Write a BANNED list for this brand on top of the universal one in `references/principles.md`.

## 4. Concepts and storyboards

- Three directions with different strategies, not three layouts of one idea. Each answers the seven questions in `references/concept-questions.md`.
- Storyboard each as 6–8 frames from the real composition (`hyperframes snapshot`), captioned with time, purpose and source kind: REAL (authentic recording), AD (advertising graphics), MIX (side by side, never on top). A board without those labels can pass concept art off as product UI.
- Put the three side by side and choose with reasons.

## 5. Motion studies, then the full cut

- Render 2–4 s studies of the risky moments (hook, proof transition, sign-off) before the full piece. Inspect at 5–10 fps strips: seams, black gaps, half-legible text, crops cutting words.
- Keep all beat times in one table in the composition; the audio cue file follows it.

## 6. Review at phone scale, then reject or repair

- Sheets at 2–4 fps, ~180 px wide (a phone at arm's length). Read every word at that size.
- Run the hard-reject list in `references/review.md` first, then the rubric. Score honestly; a score never overrides the owner.
- Get a review from a separate context when the user allows one; otherwise label your second pass as non-independent.
- Repair the smallest thing: a text patch (`--variant`), a frame-range re-render spliced into the previous picture (`--repair-from … --frames A B`), or a beat-table retime. Compare before/after and check for regressions.

## 7. Record what was learned

Vault notes for the rejection, references, art direction, experiments and next actions; update the brand file and recipe. A lesson that is only in a chat is lost.
