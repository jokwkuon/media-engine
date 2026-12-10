"""Render missing source plates for a saved four-second approval scene."""
import argparse
import sys
from pathlib import Path

import bpy

parser = argparse.ArgumentParser()
parser.add_argument("output", type=Path)
parser.add_argument("--limit", type=int, default=120)
args = parser.parse_args(sys.argv[sys.argv.index("--")+1:])
scene = bpy.context.scene
if scene.frame_start != 1 or scene.frame_end != 120 or scene.render.fps != 30:
    raise RuntimeError("Expected a four-second 30 FPS approval scene.")
scene.render.resolution_percentage = 38
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.compression = 15
scene.cycles.samples = 4
scene.cycles.max_bounces = 2
scene.render.use_persistent_data = True
out = args.output.resolve()
missing = [frame for frame in range(1,121) if not (out/f"frame-{frame:04d}.png").exists()]
for frame in missing[:args.limit]:
    scene.frame_set(frame)
    temporary = out/f"rendering-{frame:04d}.png"
    scene.render.filepath = str(temporary)
    bpy.ops.render.render(write_still=True)
    temporary.replace(out/f"frame-{frame:04d}.png")
