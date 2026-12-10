"""Render a saved local shot or test. Existing complete frames are checkpoints."""
import sys
from pathlib import Path
import bpy

directory, mode, device = sys.argv[sys.argv.index('--')+1:]
out = Path(directory).resolve()
out.mkdir(parents=True, exist_ok=True)
scene = bpy.context.scene
if device == 'cuda':
    preferences = bpy.context.preferences.addons['cycles'].preferences
    preferences.compute_device_type = 'CUDA'
    preferences.get_devices()
    for entry in preferences.devices:
        entry.use = entry.type == 'CUDA'
    scene.cycles.device = 'GPU'
    scene.cycles.denoiser = "OPENIMAGEDENOISE"
    scene.cycles.denoising_use_gpu = True
scene.cycles.samples = 7 if mode == "review" else (8 if mode in ("master", "revised") else 6)
scene.render.resolution_percentage = 42 if mode == "review" else (100 if mode in ("master", "revised") else 34)
scene.render.image_settings.color_mode = 'RGB'
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.compression = 5
scene.render.use_persistent_data = True
for i in range(1, 79, 3 if mode == "motion" else 1):
    dest = out / f'{i:04}.png'
    if dest.exists() and dest.stat().st_size > 1024:
        continue
    scene.frame_set(i)
    stage = dest.with_name(f'{i:04}.partial.png')
    scene.render.filepath = str(stage)
    bpy.ops.render.render(write_still=True)
    stage.replace(dest)
