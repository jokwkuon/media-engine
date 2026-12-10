# Product panel

**Status:** candidate · **Observed in:** `ref-2026-12-07-run-app-carousel` · **Template:** `templates/product-panel` layouts `panel`, `carousel`

One verb per beat, a real product screen showing the state that verb names, and one graphic thread that runs through every
beat so a swipe or a cut reads as one object.

| Attribute (spec §3.3) | Value |
|---|---|
| hook family | action command (imperative verb) |
| narrative structure | 3 states of one flow: start → proof → result |
| subject | the product's real UI, one state per beat |
| framing | phone tilted 4–7°, ≥ 35 % of panel height, may bleed off an edge; type never on the screen |
| motion (video) | thread draws through; phone settles with a short ease; verb lands on the cut |
| typography | heaviest display weight, brand case, 1–2 words per beat, the last word full ink, earlier ones dim |
| visual comparison | state change between panels, not inside one |
| payoff | the final state (result) is the last panel or the end card |
| CTA | brand ask and URL from tokens, end card only |

**Slots:** `verbs[]` (one per state), `screens[]` (pinned recording + source time per state), brand `tokens`.

**Proof rules:** every screen is a real capture pinned by sha256; the verb must describe what that screen shows; label the footage per the brand file. No invented UI, no type or chips painted over the screen.

**Why it works (hypothesis, not proven):** the verb tells the viewer what to look for before they read the UI; the thread gives continuity, so three stills read as one story; the tilt adds depth without a 3D tool.

**Fails when:** the verbs are generic ("Discover. Engage. Grow."), the screens don't change between panels, the phone sits small in the centre of an empty frame, or the screens are mockups.

**Tools already available:** this template for stills and carousels; for video, HyperFrames registry `device-frame-stage` (phone as prop with a screen slot), `offset-path-traveler` (something riding the thread), `carousel-path-*` (cards along a path). Verify each with `hyperframes catalog --query … --json` before use.
