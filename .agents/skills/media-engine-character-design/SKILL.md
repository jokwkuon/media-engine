---
name: media-engine-character-design
description: Inspect and prepare Blender character assets for Media Engine shots, including faces, clothing, hands and feet.
---

Use the inspected Rain and Snow assets and attribution in V2.2.md. Separate garment geometry and corrective facial shapes are visible in their inventories. The material-masked uniform in production/creative/studio.py illustrates why silhouette, fabric seams and deformation need their own assets. Check full silhouette, close facial performance, packed textures, rig controls and collisions before registering a file hash.

Run from `dashboard/` or substitute the actual assets and paths.

```sh
blender -b --disable-autoexec INPUT.blend --python-exit-code 1 --python production/creative/scene/inspect-library.py -- REPORT.json
```
