# 05 · Creative review, rejection checks and before/after

The reviews, verbatim, are in `production-output/creative-overhaul-2026-12-07/06-review/round{1,2,3}/blind-review.md`.

## How the reviews were run

Each round used a **separate agent context**, given only these inputs:

- the audience
- the intended benefit
- the brand and platform constraints
- the cut and the rejected V2
- six reference contact sheets
- the rubric and the hard-reject list

It was never given my scores or notes. Each round's reviewer was barred from earlier rounds' notes. They are separate model contexts, **not human reviewers**, and none could hear the audio. My own passes are labelled non-independent.

## Scores

| Category (weight) | R1: v4 | R2: v9 | R3: v13 | Mine, non-independent: v14 |
|---|---:|---:|---:|---:|
| Opening and attention (15) | 5 | 5 | 6 | 6 |
| Clarity of benefit (15) | 6 | 7 | 6 | 7 |
| Art direction and composition (15) | 6 | 6 | 7 | 7 |
| Typography and readability (10) | 6 | 6 | 6 | 7 |
| Motion and editing (15) | 5 | 6 | 6 | 6 |
| Product proof and authenticity (15) | 6 | 7 | 7 | 7 |
| Sound design (5, unheard) | 6 | 5 | 6 | 5 |
| Brand consistency (5) | 8 | 8 | 8 | 8 |
| Ending and CTA (5) | 6 | 6 | 6 | 7 |
| **Weighted total** | **58.0** | **62** | **64.0** | **66.5** |
| Verdict | reject | revise | revise | revise |

**The internal bar (80, no category below 7) is not met.** Scores were not adjusted to approach it.

## Hard rejects, current candidate v14

| Condition | Status | Evidence |
|---|---|---|
| Fabricated functionality | pass | All UI is the real recording. "Yes." is advertising type on its own white card. The *wording* of the reply is unrecorded; variant `one-answer` avoids it. |
| Essential text unreadable | pass, with a limit | Every essential line was read at 150 px width. Siri's full logged sentence (21 words, about 3 s) doesn't read in full; its first clause does. |
| Misleading evidence | pass | Demo label on the footage; "edited for time" discloses the 3.15 s cut. |
| Incorrect brand identity | pass | Official J and wordmark, black and white; R1–R3 all scored brand 8. |
| Private information | pass | Synthetic account; status bar and privacy dot cropped out. |
| Rights unresolved / footage permission | **open** | Footage is `review_required`: internal review only until the owner approves the asset version and this file. |
| Platform UI obstruction | pass after v14 | `check`: no `outside_safe_zone`. R2's breach (digits below y 1248, "est") was fixed in v10–v13; R3's (buttons at y 1201–1289, 4.3–4.6 s) in v14. Measured: nothing but the ring's lowest 4 px goes below y 1248. |
| Captions misrepresent speech | pass | No speech; sidecar captions transcribe on-screen text. |
| Broken audio or motion | pass (measured) | Full decode with `-xerror`; 297 frames; no black frames; the only freeze is the 2.1 s end-card hold; −14.0 LUFS, −1.8 dBTP on the encoded file; room tone replaced the 0.67 s digital silence. **Not listened to.** |
| Central message unclear | pass, per reviewers | All three reviewers described the product correctly from the ad alone (voice or Siri set logging). |

## What the reviewers agree still holds it back

- **Passive opening (0–2.35 s).** Grey numerals and a static prompt, with no person and no stakes.
- **Proof too brief.** The 1:12 → 2:30 jump is visible for about 0.25 s before it.
- **"Voice" named late (7 s),** and the iris can read as a tap.
- **Dead time.** "Back to your rest." holds too long.
- **Screen-only.** There's no gym or human context; licensed footage would be needed.
- **Small URL.**

These are creative revisions, not defects, and they need the owner's direction. See REPORT section K.

## Before and after

Sheets: `05-before-after/before-after.jpg` (8 evenly spaced frames each) and `before-after-moments.jpg` (first frame, first proof, payoff, end card). Measurements: `05-before-after/visual-change.json`.

| | Siri V2 (rejected) | v3 B v14 |
|---|---|---|
| Length | 12.8 s | 9.9 s |
| First frame | Whole phone in a green box; rest timer; "Log a set by voice." | "Bench press · set 2 / 220×5" (grey) over Siri's real question |
| First proof | 2.5 s: banner text in the whole-screen box | 3.65 s: the real timer jumps 1:12 → 2:30, full frame, as the numerals fill white |
| Payoff | Lime "✓ LOGGED" chip over the UI | Siri's real "Logged…" banner at 0.75 scale, plus "Back to your rest." |
| End card | Lime "jim" on green, grey url | Official J along its slant, FITWITHJIM, "Log sets by voice.", "Join the waitlist", fitwithjim.com |
| Typography | Lato, small grey captions | Inter Display, numerals at 236 px, one line per beat |
| Composition | Device in a void, corner labels | Cropped to meaning on a 124 px grid; text kept out of platform UI |
| Motion | Static screen, zoom box | Iris, numeral fill, camera pull from proof to context, the J's signature entrance |
| Luma events per 10 s (10 fps) | 0.8 | 2.0 |
| Audio (measured only) | narration plus bed, −14 LUFS | no narration; original cues; −14 LUFS |

**Honest reading:** brand, proof and type improved materially, and all three reviewers say so. Cadence and the opening haven't caught up with the references.
