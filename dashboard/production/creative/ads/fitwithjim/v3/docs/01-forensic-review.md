# 01 · Forensic review of FitWithJim Siri V2 (rejected)

**Artifact:** `dashboard/production-output/fwj-faceless-v2/fwj-v2-siri-demo/default/fwj-v2-siri-demo_default_1080x1920_30fps.mp4`. It is H.264, 1080×1920, 30 fps, bt709, 383 frames (12.77 s). It was made by `production/creative/ads/fitwithjim/faceless/produce.mjs` with the recipe `faceless/recipes/v2/siri-demo.json`, at commit `0c3cce6` ("faceless v2: narrated, sound-designed product demos").
**Owner verdict:** rejected as amateur (2026-12-07). **Technical status:** it passed every gate (decode, loudness, safe zone, captions). That's the point: none of those gates measures whether the film is good.

## What is on screen (time-coded, from 8 evenly spaced frames and the .ass captions)

| Time | Picture | Problem |
|---|---|---|
| 0–2 s | Whole phone screen in a forest-green void: a rest timer, Siri's banner in small text, the caption "Log a set by voice." | Frame 0 is a timer, not a hook. The product sits small inside a box. The key sentence is about 28 px at phone scale. |
| 0–12 s | A "DEMO DATA" lime tag and "Real app screen recording" in the corners | These are corner labels explaining the edit, which reads as a tutorial or a HUD. |
| 3–9 s | A lime "✓ LOGGED 220 lb × 5" chip over the UI, plus a lime ring highlight and box | It looks like app UI but isn't, so it blurs authentic and added. It recolours attention onto a non-brand lime. |
| 1–10 s | Small grey captions at the bottom ("Between sets.", "Siri checks what you lifted.", "220 for 5.", "Your rest timer restarts.") | These are tutorial captions describing what's on screen. They duplicate the narration. |
| 3–10 s | About 7 s of near-identical whole-screen states | The 1 fps cadence metric scored 0 major visual changes (largest diff 14.9 against a threshold of 18). Athletic references score 7.7–8.8 per 10 s. |
| 10.5–12.8 s | Lowercase lime "jim" on forest green, "Log your workout by voice.", url | Wrong brand identity: the official mark is a white italic J on black. |

## Root causes (process, not pixels)

1. **Only technical gates existed.** Nothing could reject a file that was correct but bad.
2. **No art direction.** There were no brand tokens, so the renderer's defaults (lime, Lato, green) became "the brand".
3. **A tutorial mindset.** The film annotated the UI instead of dramatising one moment.
4. **No reference grammar.** Nobody had studied how professional product and athletic films open, pace and close.
5. **No visual self-review.** Nobody looked at phone-scale frames before calling the work done.

## Remaining unknowns

The audio was never listened to, in V2 or here: this environment has no audio playback. Narration intelligibility and the mix balance in V2 are unverified by ear.
