---
name: media-engine-visual-criticism
description: Review ordered Media Engine shot evidence and evaluate the critic against labeled controls.
---

Use the false-positive clean control and missed defects in dashboard/production/creative/evidence/defect-benchmark/results.json. Compare ordered native samples and the licensed reference notes in V2.2.md. Use uncertain when evidence cannot establish contact or motion. Record the frame range, affected asset, expectation and repair target. Check held-out precision, recall and uncertainty separately by category.

Run from `dashboard/` or substitute the actual assets and paths.

```sh
node tests/creative-artifact-benchmark.mjs MOTION_FIXTURE OUTPUT
```
