---
name: media-engine-sound-design
description: Create Media Engine room tone and contact Foley, and check timing, continuity and licensing.
---

Use the authorized Caminandes measurements in V2.2.md. Treat energy onsets as timing evidence and listen before assigning a source. The V2 synthetic default pulse is the failed example. Spot room tone, grip changes and rack contact separately. Document recording provenance. Bind action-driven Foley to manifest phases and audition the assembled mix at cuts.

Run from `dashboard/` or substitute the actual assets and paths.

```sh
ffmpeg -i VIDEO.mp4 -vn -af ebur128=peak=true -f null -
```
