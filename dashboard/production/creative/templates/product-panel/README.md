# Product panel template (any brand)

One HTML template that renders the [product panel](../../techniques/product-panel.md), [hero number](../../techniques/hero-number.md),
[data trail](../../techniques/data-trail.md) and single-word layouts, plus an N-panel carousel with one continuous thread.
It holds no brand: colours, fonts, wordmark, ask, URL and footage label come from the brand file's `tokens` block
(`.agents/skills/media-engine-art-direction/brands/<brand>.json`); copy and screens come from a job spec in `specs/`.

```sh
cd dashboard
# Stills with placeholders (anyone, anywhere):
node production/creative/templates/product-panel/render.mjs production/creative/templates/product-panel/specs/fitwithjim-end-card.json --fonts <Inter 4.1 extras/ttf>
# With the real recording (owner PC; sha256 checked against v3/inputs.lock.json) and the official J:
node production/creative/templates/product-panel/render.mjs production/creative/templates/product-panel/specs/fitwithjim-carousel.json \
  --fonts <fonts> --mark <work>/brand/j-mark-alpha.png --footage ~/fwj-inbox/fitwithjim_capture_2026_12_07/assets/f10_f11_siri_logging/demo_lb_nerd/siri_bench_220.mp4
```

Motion: `animate.mjs` turns each non-carousel job into a HyperFrames project (the same `index.html`, the spec inlined,
GSAP from the pinned 0.9.104 install), runs `hyperframes check --json` and renders 1080×1920 30 fps:

```sh
(cd production/hyperframes && npm ci)
node production/creative/templates/product-panel/animate.mjs production/creative/templates/product-panel/specs/fitwithjim-end-card.json \
  --fonts <fonts> --duration 5.5 [--mark <J png>] [--footage <siri_bench_220.mp4>]
```

The timeline follows the brand file's motion rules: blur-in words with no bounce, the last word filling from dim to ink
left to right, a count-up that lands on the verified number, and a held sign-off of at least 2 s. Direction C ends on a
sign-off beat that replaces the product, so its still (above) has no sign-off. Cloud run, placeholder screens: `check`
passes for all three with no errors. The remaining warnings are the footage label at the phone edge, one trail label
at the left rail, and C's URL held 1.8 s. Renders: 165 frames each, about 20 s per direction.

Output goes to `production-output/templates/product-panel/<spec>/` (git-ignored) with `stills.json`: template and brand
sha256, footage sha256 and approval state, and per-still `use`. Without `--footage`, files end in `-placeholder` and
must never be shown as product footage. The siri_bench_220 asset is `review_required`, so even real-frame stills are
review only (same rule as the rights gate in PR #21).

| Spec | What it proves |
|---|---|
| `fitwithjim-end-card.json` | Three directions of one end card: A product panel, B hero number + data trail, C single word |
| `fitwithjim-carousel.json` | 3-panel carousel from three real states of one recording (src 13.0, 19.0, 21.0 s) |
| `test-colour-ground-carousel.json` | The same layouts from a test token file (`_test-colour-ground`, not a real brand): reuse without code changes |

## What these stills do and don't show

- Built and looked at in the cloud at 1080×1920 / 1080×1350 with the pinned Inter 4.1 fonts (sha256 matched).
- Screens are **placeholders**: the capture bundle and the J mark live on the owner's PC. Judge layout, type and rhythm
  here; judge the work only after the `--footage` run.
- Source times 13.0 / 19.0 / 21.0 s come from the v3 scene spec (prompt 12.0–14.7 s, timer jump at 18.1 s, banner after).
  They have not been checked against the frames; adjust in the spec after the first real run.
- Silent. Sound cues follow the beat table in a later pass (`v3/audio/score.py` pattern).

## Why current output reads as slop (evidence, then cause)

| Seen | Evidence | Cause |
|---|---|---|
| End card is a centred text stack on a green ground, no product | `fwj-card-ad1-end-compare.png` (PR #19) | Each piece is designed from scratch; nothing says "show the product on the payoff" |
| Tutorial captions, HUD chips over the UI, phone small in a void | `ads/fitwithjim/v3/docs/01-forensic-review.md` | No technique library; renderer defaults became the look |
| Best current cut scores 64/100 in blind model reviews (bar 80) | `v3/docs/05-review.md` | One recording, type-only athletic register, no second asset type |
| Looks are hard-coded per renderer (`catalog.mjs` palettes, lime defaults) | `production/catalog.mjs`, `v3/concepts/*` | Brand look is not a swappable input, so every brand or format means new code |

What the three references share, and what this change adds for it:

1. **One idea per beat, in very large type.** → cards fix the word budget and type scale; template enforces display sizes from tokens.
2. **The real thing, big.** → product screen ≥ 35 % of the frame, never painted over.
3. **One visual system that links beats** (route line, marker line, repeated figure). → the thread and the data trail.
4. **Options before build.** → three stills per direction before motion (this folder), approval before animation.

Not addressed here: illustration or figure assets (the LOST/WON reference depends on them), sound, and motion. Those are the next steps, not V0 blockers.
