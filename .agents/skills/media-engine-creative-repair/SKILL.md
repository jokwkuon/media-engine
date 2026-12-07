---
name: media-engine-creative-repair
description: Repair Media Engine visuals through typed shot edits and check rendered evidence for regressions.
---

Use the failed copy-only V2.1 repair and rejected FormLab compositions documented in V2.2.md. Map the issue to a camera, action, light, material, equipment, layout or full-shot change. Audit dependencies and preserve unaffected checkpoints. Compare frame evidence and avoid accepting a revision with persistent critical defects, a new regression or increased uncertainty.

Run from `dashboard/` or substitute the actual assets and paths.

```sh
node tests/creative-scene.mjs --render
```
