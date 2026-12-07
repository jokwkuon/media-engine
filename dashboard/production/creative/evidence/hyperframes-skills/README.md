# HyperFrames skills install and Ad 1 end-card check (2026-12-07)

## Overlap check before install

The nine recovered V2.4 skills in `.agents/skills/media-engine-*` (carried into PR #18 by 6654fa0) are Media Engine judgment notes: Blender motion, characters, cameras, art direction, repair, fitness visualization, typography over moving subjects, sound and critic evaluation. None of them describes HyperFrames itself: no composition contract, no lint/check/render commands, no block registry. The closest pair is `media-engine-motion-graphics` (where an overlay should sit over a subject, and when) and `/hyperframes` (how to build and render it). They complement each other. No names collide.

## What was installed

`hyperframes skills update` from the pinned CLI (0.9.104) installed six skills, all from tag `v0.9.104`. Three were vendored into `.agents/skills/` with `.claude/skills/` symlinks: `hyperframes` (e2e394af), `hyperframes-cli` (6100aad9), `hyperframes-registry` (36c5ff18). `media-use`, `reverse-any-video` and `style-sampling` were left out: they lean on HeyGen-billed generation, Pro templates or remaking someone else's video. See `production/resources/registry.json`.

Two things the skills do by default that this repo overrides (`dashboard/AGENTS.md`): their launcher runs the newest published CLI rather than the pinned one, and they ask to send a usage beacon to HyperFrames.

## The edit

`/hyperframes` says vertical text must sit inside the area TikTok, Reels and Shorts all leave clear: 288–1248 px down, 120–888 px across, narrowing to 780 px below 840 px (`references/types/vertical.md`). `hyperframes check` on the unchanged card reported:

- `outside_safe_zone`: "Join the waitlist / fitwithjim.com" crosses the bottom edge (TikTok, Reels, Shorts); "iPhone · Coming December" crosses TikTok's action rail.
- `missing_timeline_registry` (error) and `missing_data_no_timeline` (warning) for a static card.

Change in `compositions/fwj-card-ad1-end.html`: text column moved from left 60 / width 880 / top 560 to left 120 / width 660 / top 470, and `data-no-timeline` added. Wording, colours and sizes are unchanged.

| | Before | After |
|---|---|---|
| `hyperframes check` | failed: 1 error, 3 warnings | passed: 0 errors, 0 warnings |
| Contrast (WCAG AA) | 20/20 | 20/20 |
| Render (same command as `scene/render.mjs`, pinned 0.9.104) | 6.3 s, 75 frames, 1080×1920, 30/1 | 5.8 s, 75 frames, 1080×1920, 30/1 |

![before and after at 1.25 s, red outline = shared safe area](fwj-card-ad1-end-compare.png)

Reports: `check-before.json`, `check-after.json`. MP4 previews are kept out of Git (project files: `hyperframes-skills/fwj-card-ad1-end-{before,after}.mp4`).

## Findings not acted on

- **Font.** The card asks for "DejaVu Sans"; HyperFrames swaps unknown system fonts for a bundled one, and the render log shows Inter. The burned-in captions use DejaVu Sans via FFmpeg, so cards and captions currently use different typefaces. Decide which one is intended.
- **The 45-second poll** the warning describes did not happen in this run (6.3 s before vs 5.8 s after).
- **Other cards** fail the same check: ad 2 and ad 3 end cards (text over TikTok's rail, ad 2 CTA at the bottom edge), keypad hook (bottom keypad row under platform UI), ad 3 readout (rows under the rail, 22 px text below the 28 px floor, which its spec intends as unreadable "other app" stats). Not changed: only Ad 1 was approved for this test.
