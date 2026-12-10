# Hero number

**Status:** candidate · **Observed in:** `ref-2026-12-07-motion-loop` · **Template:** layout `hero-number`

One verified number fills the frame; a short label says what it is; the real screen that produced it sits beside it as proof.

| Attribute | Value |
|---|---|
| hook family | concrete figure |
| subject | one number from the product or a cited source |
| framing | numeral ≥ 20 % of frame height, tabular figures, left grid line |
| motion (video) | count to the value and land; no bounce; the unit arrives after |
| typography | display black numeral, bold unit, small uppercase label |
| payoff | the number is the payoff; the screen confirms it |

**Slots:** `numeral`, `unit`, `kicker` (label), `line` (what happens next), `screens[0]`.

**Proof rules:** the number must appear in the pinned recording or a cited source, with the same unit. Never round up, never add a "+" or a trend that isn't measured. GymScience-type brands also need the source on screen.

**Fails when:** the number is decorative (big but meaningless), unverified, or competes with a second number.

**Tools:** registry `count-up`, `number-wheel`, `number-pop-in`, `mk-progress-stat` (big numeral, label and progress track).
