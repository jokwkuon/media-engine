# Data trail

**Status:** candidate · **Observed in:** `ref-2026-12-07-motion-loop` · **Template:** `trail()` in `templates/product-panel`

A single marker moves along a hairline of steps; finished steps turn to full ink, the next step is a ring, later steps stay dim. It shows progress or change over time with almost no chart furniture.

| Attribute | Value |
|---|---|
| subject | ordered steps or readings (sets, scans, days, versions) |
| motion (video) | marker travels step to step; each value fills from dim to ink as it is reached |
| typography | small uppercase step labels; values only when each one is verified |
| visual comparison | before → after along one line |

**Slots:** `steps[]` with `label` and `state` (`done` · `next` · `todo`), optional verified `value` per step.

**Proof rules:** draw values only for readings that exist in evidence. Unknown steps get a label and no value; never interpolate.

**Fails when:** it becomes a full chart (axes, gridlines, legends), or the values are illustrative.

**Tools:** registry `mk-line-graph` (series draws on with dots and value labels riding the draw front), `chart-story`, `decline-chart`.
