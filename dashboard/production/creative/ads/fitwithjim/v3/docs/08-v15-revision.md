# 08 · v15 revision: real-time proof edit (2026-12-07)

**Status:** ready for private review. The export checks pass. **Not approved:** final approval, footage approval for any use beyond internal review, the phone watch and the three-lifter test are all separate and pending.

| | |
|---|---|
| Master | `production-output/creative-overhaul-2026-12-07/04-candidate/b-say-the-set/v15/fwj-v3-b-say-the-set_v15_1080x1920_30fps.mp4` |
| sha256 | `7077108214251aa7c36132a7cbc19848d9e77afa8be795cd02ba99f7ee2c270b` |
| Duration | 9.400 s, 282 frames |
| Timer reset | **2.033 s** (export frame 61) = source 18.133 s (frame 544) |
| Baseline | v14 variant `one-answer`, sha256 `74917f47…697ce` (`04-candidate/b-say-the-set.one-answer/v14/`) |
| Footage | `f10_f11_siri_logging_demo_lb_nerd_siri_bench_220_video` (`siri_bench_220.mp4`, sha256 `f3f4b0ea…3576`), bundle approval `review_required`, privacy `reviewed`: internal review only (unchanged) |

## What changed from v14, and why

1. **The white card is gone.** v14 cut from Siri's prompt to a full-screen white iris with "Yes." or "One answer." (1.05 s), then to the ring. That card was the biggest, brightest thing in the film, and it carried no proof; the real result after it was on screen for about 0.28 s before the jump. v15 cuts from the real confirmation prompt straight to the real ring, so the timer reset is now the event of the film.
2. **Voice is named on frame 0.** "Log sets by voice." sits over the first shot (v14 first said "voice" at 7.5 s). The first shot is Siri's real "5 reps at 220 pounds? Say yes, or what changed." over the real rest timer, so the line, the question and the app are read together.
3. **Real time, no ellipsis.** The recording holds the prompt, 1:12 and the reset inside one continuous stretch (src 16.1–21.7). v15 uses it unbroken: export frame *k* = source frame 483 + *k*. The two cuts change framing only (wide → punch-in → wide). **Waiting removed: 0 s** (v14 removed 3.15 s). The label says so: "Demo account · real app recording, real time".
4. **Timing around the reset.** The punch-in starts 1 frame before Siri's prompt begins to leave (src frame 529), so 1:12 is held large for 0.53 s before the reset. That is all the recording holds: 1:12 is on screen 0.87 s in total, 0.33 s of it in the wide. 2:30 is then held 0.70 s on the large ring (src frames 544–564) before 2:29, and the countdown runs 0.27 s more before the cut back to the wide.
5. **Editorial result line.** "220 lb × 5 logged." arrives 2 frames after the reset (the real event lands first) and holds 3.5 s over the real "Logged 5 reps at 220 pounds…" banner. It uses the same type as the hook and is never drawn on the UI.
6. **"Back to your rest." removed.** The reset itself says it.
7. **"Rest" mask removed.** The wide is shifted 60 px right, so the app's own "Rest" label sits whole on the 124 px grid line, half under Siri's glass as on the phone. A soft mask notched the glass in W1 and ate "se" of "seconds." in W2, so it went. Nothing in the footage is masked or painted now.
8. **End card.** It is the same card, starting 1.3 s earlier. The address is 50 px (was 42) and the ask 56 px (was 54); the address is on screen from 6.45 s (fully in at 6.70) to 9.40, so 2.95 s (v14: 2.15 s).

## Before / after timeline

**v14 one-answer** (9.9 s):

| Export | Source | Picture | Sound |
|---|---|---|---|
| 0–2.35 | 12.0–14.35 | grey "Bench press · set 2 / 220×5" over Siri's prompt; ring below | tension fifth + heart pulse |
| 2.35–3.4 | (none: card) | white iris, "One answer." | silence; dry hit at 2.56 |
| 3.4–3.68 | 17.85–18.13 | ring, 1:12 (0.28 s) | |
| 3.683 | 18.133 | **reset 1:12 → 2:30**; "220×5" fills white | click + low fifth at 3.65 |
| 3.95–6.9 | 18.4–21.35 | pull up to the "Logged…" banner; "Back to your rest." 4.8–6.9 | air sweep 3.95; resolved bed |
| 6.9–9.9 | | J, wordmark, "Log sets by voice." (7.5), ask, url (7.75) | swell + low resolve on the J |

Waiting removed: 3.15 s (src 14.7 → 17.85).

**v15** (9.4 s):

| Export | Frames | Source | Picture | Sound |
|---|---|---|---|---|
| 0.000–1.500 | 0–44 | 16.100–17.567 | **W1** "Log sets by voice." (from frame 0) + label; Siri's real prompt over the real timer, 1:14 → 1:13 → **1:12 at 1.167** (frame 35 = src 518); slow push 0.75 → 0.77 | tension fifth + pulse, `tension_gain` 0.45 |
| 1.500–2.033 | 45–60 | 17.600–18.100 | **P** cut to the ring at 1.15: 1:12 large | the bed stops at 1.98 |
| **2.033** | **61** | **18.133** (frame 544) | **real reset 1:12 → 2:30**; hook out over 0.06 s | **the one accented cue:** click + low fifth + dry hit |
| 2.100–3.000 | 63–89 | 18.2–19.1 | "220 lb × 5 logged." in; 2:30 until 2.733 (frame 82 = 2:29) | resolved bed, `rest_gain` 0.5 |
| 3.000–5.600 | 90–167 | 19.100–21.667 | **W2** cut back to the wide: Siri's real "Logged 5 reps at 220 pounds. Next is Barbell Bench Press, set 3 of 4. Rest 150 seconds." over the timer counting 2:29 → 2:27; caption held; 45 % dip from 5.5 | |
| 5.600–9.400 | 168–281 | | 2 black frames, then the J (5.65), wordmark (6.0), "Log sets by voice." (6.2), "Join the waitlist" (6.35), **fitwithjim.com (6.45)** | swell from 5.30, low resolve on the J at 5.65 |

**What the clip supports.** Siri's Shortcut asks to confirm 5 reps at 220 lb. The app logs it, shows "Logged 5 reps at 220 pounds…", moves Up next to set 3 (W2), and restarts the rest timer at 2:30. **What it doesn't support.** What the user said, or that anything was said aloud: the recording is silent. So v15 shows no reply and no voice, and the sound is score only.

## Checks (all on the encoded master)

| Check | Result | How |
|---|---|---|
| Decode | pass | `ffmpeg -v error -xerror -i … -f null -`, no errors |
| Format | 1080×1920, 30/1, 282 frames (counted by decode), 9.400 s; H.264 High yuv420p bt709 tv; AAC-LC 48 kHz stereo about 263 kb/s | ffprobe, `render.json` |
| Loudness | **−14.0 LUFS integrated, −2.0 dBTP true peak, LRA 5.4 LU** | ebur128 Summary on the MP4 |
| Reset cue audible as an event | momentary loudness: opening about −16.8, reset window **−13.8**, rest bed −15.8 to −17.2, J resolve −9.9 | ebur128 M, 0.3 s steps |
| Cue placement | sfx onsets at 2.02–2.04 s (reset) and 5.64 s (J) only; none at the old card time (2.56) | 20 ms RMS onset scan of the stems |
| Freeze / black | the only freeze is the end-card hold from 6.63 s; 2 black frames (168–169) at the dip, deliberate | freezedetect, blackdetect, per-frame YAVG |
| Reset frame | frame 60 shows 1:12 and frame 61 shows 2:30 on both sides of the reset; 2:29 at frame 82 | `09-v15-review/v15-reset-frames-58-64.jpg` (frames 58–64) |
| Continuity / ellipsis | export frames 35 (1:12, wide) and 61 (2:30, punch-in) equal source frames 518 and 544; offset 483 in both shots, so **0 s removed** | frame-by-frame crops against the source |
| Safe areas (words, including footage) | above y 840: x 127–881 (limit 120–888); 840–1248: x 252–678 (limit 120–780); nothing bright above y 288 or below 1248. The only pixels past the limits are 2–4 px glass highlights at y 605–645, not text | per-frame scan of all 168 footage frames, luma > 170 |
| `hyperframes check` | 0 errors; no safe-zone, contrast or type-floor findings; 2 structural warnings (track density, nested end card) | HyperFrames 0.9.104 |
| Private information | none visible: the status bar and the orange privacy dot (src y 97) sit above the window top (src y 132); synthetic demo account; the "fitwithjim" Shortcut chip is the product's own | frame review |
| App text readable | the prompt is set at about 29 px (source 38 px at 0.75–0.77 scale); the timer digits are about 90 px (wide) and 138 px (punch-in); the "Logged…" banner's first clause reads, the full 21 words don't in 2.6 s | phone-scale sheet `09-v15-review/v15-4fps-phone-scale.jpg` |
| Reproducibility | the patched `score.py` still writes v14's stems bit-for-bit from v14's cue table | `cmp` |

**Playback versus frame review.** No one has watched v15 at normal speed with sound: this environment can't play audio or video to a person. Every check above is a measurement or a frame review. **Audio: measured, not listened to.** Physical phone playback is pending.

## Review: v14 and v15 side by side (frame review, non-independent)

These are my own observations, not a blind review and not human results. Sheets: `09-v15-review/v14-vs-v15-moments.jpg`, `v14-one-answer-vs-v15-side-by-side_v15-audio.mp4` (side-by-side at half scale with v15's audio).

- **Frame 0.** v14 shows grey numerals and a prompt, with no benefit stated. v15 says "Log sets by voice." over the real prompt and timer.
- **Proof weight.** v14's white card outweighs the 0.28 s of 1:12 before the reset. In v15 the ring is 799 px wide (74 % of the frame) at the reset, 1:12 is visible 0.87 s, and 2:30 holds 0.70 s large.
- **Truth.** v15 needs no reply wording and no ellipsis disclosure. Both are now true by construction.
- **Still weak.** The opening is still screen-only, with no person or gym. The 1:12 hold can't be longer without slowing or freezing real footage, which I didn't do. The full logged sentence doesn't read in full. The 2-frame dip to black before the J may read as a flash. The J resolve is the loudest moment of the film (−9.9 LUFS momentary); judge it by ear.

## What was reused or changed

| File | Change | Why |
|---|---|---|
| `concepts/b-say-the-set/index.html` | Rewritten beat table and scenes: one video element in a continuous take, framing cuts by `tl.set`, a soft vertical-mask window helper, hook and caption, card, iris, numerals, "Back to your rest." and the mask removed, end card moved to 5.6 s, label "real time" | The edit itself; v14 is in git (`f3d27b4`) and in `v14/composition.snapshot.html` |
| `audio/score.py` | Optional cues: `tension_end`, `tension_gain`, `rest_gain`, `logged_hit`; "yes" hit and "pull" air only if their beats exist | Remove the card's cue, accent the real reset, keep the reset above the beds. v14's output is unchanged (verified) |
| `audio/cues.b-say-the-set.json` | The v15 table | Mirrors `const T` |
| `captions/b-say-the-set.{srt,vtt}` | v15 timings and text | Sidecar must match the cut |
| `recipe.json` | 0.2.0-candidate: v15 scene structure, continuity, editable text, limitations; v14 recorded as the previous example | Reproducibility |
| `README.md` | Variant note, this doc | The one-answer variant targets v14's card; `render.mjs` refuses it on v15 |
| `render.mjs`, `prepare.mjs`, `inputs.lock.json` | **unchanged** | The recipe could express the edit |

**Exact rerender command** (from `dashboard/`, after `prepare.mjs`):

```sh
node production/creative/ads/fitwithjim/v3/render.mjs b-say-the-set --version v15
```

The picture step it runs (`render.json` → `commands.picture`): `hyperframes render …/concepts/b-say-the-set --fps 30 --video-frame-format png --crf 14 --no-browser-gpu --quiet -o …/v15/picture.mp4`. The run took 31.3 s for the picture and about 2 s for everything else.

**Editable audio:** `v15/stems/music.wav`, `sfx.wav`, `mix.prenorm.wav`, `mix.wav`, and `stems/cues.v15.json` (the exact cue table). Mix: music × 0.8 + sfx × 1.0, then two-pass loudnorm to −14 LUFS / −2 dBTP (render.mjs).

**Narration:** none. No authorized voice asset or local TTS is installed (the voice venv has numpy and soundfile only), and the cut is built to read muted.

**Rejected on the way** (kept, read-only, never overwritten):
- `v15-REJECTED-reset-cue-masked`: `09317be7…`. Momentary loudness didn't rise at the reset (−14.3 vs a −13.3 bed).
- `v15-REJECTED-rest-bed-over-reset`: `aecdd9e6…`. The reset rose 4 LU, but the resolved bed after it was louder (−12.3).

Both share v15's picture byte for byte.

## Open decisions (owner)

1. Phone-watch v15 with sound. Verdict: proceed, revise, or reject.
2. Is "220 lb × 5 logged." wanted, or should the real banner carry the result alone?
3. Should the film use the footage beyond internal review? The asset is still `review_required`.
4. Run the three-lifter test: `production-output/creative-overhaul-2026-12-07/10-comprehension-test-v15/RUN-THIS-TEST.md`.
5. Inter, and the working copy, are still unapproved.

**What would trigger v16:**
- Fewer than 2 of 3 lifters say voice, or fewer than 2 of 3 say the timer restarted.
- Anyone believes something false.
- On the phone: the reset doesn't read as the peak, the prompt can't be read in 1.5 s, the dip flashes, or the sign-off is too loud.

The Lock Screen verification dispute is outside this revision and unchanged.
