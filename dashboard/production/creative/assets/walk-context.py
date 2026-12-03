"""Save a local stage with packed floor material and neutral light for rig review."""
import json
import sys
from pathlib import Path

import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).parent))
from gym_library import CC0, digest, surface

root = Path(sys.argv[sys.argv.index("--") + 1]).resolve()
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
rubber = root / "intake/ambientcg/Rubber004_1K-JPG.zip"
floor = surface(root, rubber, 20)
stage = bpy.data.collections.new("Walk review floor")
scene.collection.objects.unlink(floor)
scene.collection.children.link(stage)
stage.objects.link(floor)
lights = bpy.data.collections.new("Walk review lighting")
scene.collection.children.link(lights)
target = Vector((0, 0, 1))
for name, position, color, intensity, width in (
    ("Key", (0, -4, 5), (0.86, 0.92, 1), 950, 5),
    ("Fill", (4, -1, 3), (1, 0.87, 0.78), 450, 4),
    ("Back", (-2, 3, 4), (0.75, 0.87, 1), 900, 4),
):
    data = bpy.data.lights.new(name, "AREA")
    light = bpy.data.objects.new(name, data)
    lights.objects.link(light)
    light.location = position
    light.rotation_euler = (target - light.location).to_track_quat("-Z", "Y").to_euler()
    data.energy, data.color, data.size = intensity, color, width
bpy.ops.file.pack_all()
library = root / "library/walk-review-stage.blend"
bpy.ops.wm.save_as_mainfile(filepath=str(library))
props = {"location": str(library.relative_to(root)), "sha256": digest(library),
         "licenseUrl": CC0, "license": "CC0 1.0 Universal", "permittedUses": ["test"],
         "redistribution": "Local review stage with CC0 assets", "version": "1"}
registry = {"version": 1, "assets": {
    "walk-review-floor": {**props, "kind": "environment", "description": "Rubber004 inspection floor",
                          "origin": "https://ambientcg.com/view?id=Rubber004", "author": "ambientCG",
                          "attribution": "Rubber004 by Lennart Demes", "collection": stage.name},
    "walk-review-lights": {**props, "kind": "lighting", "description": "Neutral review area lighting",
                           "origin": "https://github.com/jokwkuon/media-engine", "author": "Media Engine",
                           "attribution": "", "collection": lights.name},
}}
(root / "walk-stage-registry.json").write_text(json.dumps(registry, indent=2) + "\n")
