# 03 · Art direction and the three concepts

## Art direction (FitWithJim)

The tokens are in `.agents/skills/media-engine-art-direction/brands/fitwithjim.json`; this section explains them.

- **Identity.** The official white italic J on black and the FITWITHJIM wordmark (FITWITH light, JIM black, tracked 0.62 em). No lime, no green, no lowercase "jim".
- **Colour.** Black ground and white type, with greys only for hierarchy. The only colour in the film is the app's own blue rest ring, shown unaltered. As in Apple's black-and-white films, the one colour becomes the hero.
- **Type.** Inter 4.1 (OFL), a production choice since no brand typeface exists yet:
  - Display Black for numerals and single words.
  - Bold for the tag line.
  - Medium for labels.
  - Tabular numerals throughout.
  - The Black Italic matches the J's slant, which Direction C uses.
- **Grid.** One left line at x 124 px. Below y 840, text stays inside 124–780 (the TikTok rail); above it, up to 960. The rule also applies to words inside the real footage.
- **Hero object.** The set itself, "220×5", and the real UI that logs it.
- **Proof.**
  - Real recording, pinned by sha256, cropped and reframed only.
  - Labelled "Demo account · real app recording", with the label sitting on the footage.
  - Ad type sits beside the UI or on its own beat, never on top of it.
- **Motion.**
  - Blur-in words.
  - A white iris from the point of interaction.
  - Values fill from grey to white when they're logged.
  - Window and camera moves in source pixel space.
  - Signature: the J enters along its own slant.
- **Sound.** Dry and low:
  - Tension (an open fifth with a resting-heart pulse).
  - Silence for the answer, then one hit.
  - A short low confirmation, deliberately not a chime, so it can't be mistaken for Siri.
  - A resolved bed, then one low resolve under the J.
  - Original synthesis (`audio/score.py`).

## A · The interruption: friction first, then proof (12.9 s)

- **One sentence.** Logging a set is an eight-step interruption; one answer replaces it.
- **Audience.** Lifters who log sets on their phone, 18–40. The problem is breaking focus between sets to type numbers.
- **Evidence for the problem.** The app's own manual flow (rack, phone, unlock, app, set, type, type, save) against the Siri flow in the recording. There's no survey data; that's a gap.
- **Message.** Stop typing your sets.
- **Claim.** The Siri Shortcut asks, logs, and restarts rest (verified in the recording).
- **Shots.**

  | Time | Shot | Source |
  |---|---|---|
  | 0–0.9 s | "Last rep. / Now log it." | AD |
  | 0.9–3.9 s | Eight steps on white, each beat shorter (0.48 → 0.26 s) | AD |
  | 3.9–4.9 s | "Or answer one question." | AD |
  | 4.9–7.4 s | Siri's real question | REAL |
  | 7.4–9.9 s | Logged, then the pull-back, "Back to your rest." | MIX |
  | 9.9–12.9 s | J, wordmark, url | AD |

- **Risks.** The steps are representations rather than footage, so they must read as graphics. It's 4.9 s before the product appears, a weak hook for a feed.

## B · Say the set: the interaction is the ad (chosen, 9.9 s)

- **One sentence.** The verified voice-logging moment, cropped to the words and numbers that matter, is the whole ad.
- **Message.** Answer once and the set is logged.
- **Emotion.** Ease, and a small "that's it?" satisfaction.
- **Claim and evidence.** Recording `siri_bench_220` (demo_lb_nerd), sha256 `f3f4b0ea…3576`, src 12.0–14.7 s and 17.85–21.35 s.
- **Original contribution.**
  - The set rendered as type that turns from grey to white as the real timer restarts.
  - The white "Yes." beat born from Siri's "Say yes".
  - A single camera move from the proof to the world.
- **Reference influences.**
  - WHOOP: a value changes on screen.
  - Notion: line, then UI.
  - Apple: one colour on black and white.
  - Territory: numerals as composition.
- **Assets.** One real recording, the official J PNG, Inter. Method: HyperFrames, original synthesis, FFmpeg. Complexity: low to medium.
- **Risks.**
  - "Yes." voices a reply the silent recording doesn't show. The values logged equal the values prompted, so a confirming answer is certain, but its wording isn't. The `one-answer` variant removes the risk.
  - Siri's full logged sentence can't be read in its 3 s, though its first clause can.

### Time-coded scene specification (v9, 30 fps, beat table `const T` in `concepts/b-say-the-set/index.html`)

| Scene | Time / frames | Purpose | Crop and camera (source px → frame px) | Motion and ease | Sound | Accept when |
|---|---|---|---|---|---|---|
| S1 Question | 0–2.35 s / 0–70 | Hook: the set, still grey; Siri asks | Prompt src (150,160) → (128,712) at 0.87, slow push to 0.9; window y ≥ 688, x 100–1050; screen fades out 1310–1690 | Push, linear | Open-fifth drone, double pulse at 120 BPM | Prompt is legible at frame 0; its second line ends above y 840 |
| S2 Answer | 2.35–3.4 s / 70–102 | The reply, as advertising type | White iris from (693,760), 0.26 s power3.in | "Yes." blur-in 0.14 s | Silence, then one dry hit at 2.56 | No product UI under the card; label hidden |
| S3 Proof | 3.4–3.95 s / 102–118 | The real timer jumps 1:12 → 2:30 (src 18.1); numerals fill white | Ring src (603,876) → (470,990) at 0.75; window y 700–1290 | Fill 0.3 s power2.inOut, from 3.61 | Woody click plus a low fifth at 3.65 | The jump is visible in frame; no banner sliced |
| S4 Back to rest | 3.95–6.9 s / 118–207 | Siri's real "Logged…" banner plus the ring counting down | Camera to src (603,205) → (540,356) at 0.75, 0.8 s power2.inOut; window top opens in 0.3 s power3.out; bottom to 1130 at 4.65 | "Back to your rest." blur-in at 4.8; label fades and moves to y 294 | Resolved A-major bed, half-time pulse, air sweep | "Logged 5 reps at 220 pounds" legible; banner words within x 189–889 above y 840 |
| S5 Sign-off | 6.9–9.9 s / 207–297 | Brand and the ask | J 416×520 at (124,392); wordmark 958; tag 1030; ask 1124; url 1184 (all left-aligned) | J along its slant 0.62 s expo.out; words staggered | Pre-swell, low resolve, 1.4 s ring-out | Held ≥ 2 s; everything inside x 124–780 |

## C · More training. Less tracking. (athletic manifesto, 11.6 s)

- **One sentence.** Training is the point; tracking should vanish into it.
- **Shots.**

  | Time | Shot | Source |
  |---|---|---|
  | 0–1 s | White ground: "MORE / TRAINING." in Black Italic on the J's 21° slant | AD |
  | 1–2 s | Black ground: "LESS / TRACKING." | AD |
  | 2–6.6 s | Proof in a window cut on the slant: Siri asks, then logs | MIX |
  | 6.6–8.6 s | The window floods white: "BACK / TO TRAINING." | AD |
  | 8.6–11.6 s | J plus the line | AD |

- **Copy.** Working copy from the brief, not approved.
- **Risks.**
  - Without athlete footage the "athletic" register rests on type alone.
  - The slanted window must not cut Siri's words; the first draft did, and it was fixed.

## The seven questions

| | A · Interruption | B · Say the set | C · Manifesto |
|---|---|---|---|
| Stop scrolling? | A relatable "now log it" moment | A big "220×5" plus a real Siri question at frame 0 | A loud italic slogan, white then black inversion |
| Keep watching? | The accelerating list builds tension | "Say yes": what happens when you do? | The slogan promises a payoff |
| Learn? | One answer replaces eight steps | Siri asks, you answer, it's logged and rest restarts | You can log by voice between sets |
| Proof? | Real prompt plus logged banner | The real timer jump, Siri's real logged sentence, demo label | Real prompt plus logged banner in the slanted window |
| Remember? | "Or answer one question." | 220×5 turning white; "Log sets by voice." | "More training. Less tracking." |
| Looks like FitWithJim? | Black and white, the J, Inter | Black and white, the J's slant in motion, only the app's own blue | The J's slant as a layout device |
| Better than V2? | Has a story, not a screen tour | Crops to meaning, one state change per beat, correct brand, no HUD | Has a point of view, correct brand |

**Choice: B.** It has the fastest comprehension, the product truth sits at frame 0, and the proof is a real on-screen change. A is held as a longer cut. C is held for when licensed training footage exists.
