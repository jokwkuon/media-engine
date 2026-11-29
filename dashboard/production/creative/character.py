"""Build and save an editable MPFB-based movement study in Blender."""

import importlib
import os
import sys
from pathlib import Path

import addon_utils
import bpy


def build_character():
    package = "bl_ext.user_default.mpfb"
    if not addon_utils.enable(package, default_set=True):
        raise RuntimeError("Install and enable the MPFB extension in the local Blender user repository")
    HumanService = importlib.import_module(package + ".services.humanservice").HumanService
    TargetService = importlib.import_module(package + ".services.targetservice").TargetService

    macros = TargetService.get_default_macro_info_dict()
    macros.update(gender=0.34, age=0.46, muscle=0.68, weight=0.44)
    human = HumanService.create_human(macro_detail_dict=macros)
    human.name = "Mara · anatomical studio model"
    rig = HumanService.add_builtin_rig(human, "game_engine")
    rig.name = "Mara · FK rig"
    for polygon in human.data.polygons:
        polygon.use_smooth = True
    smoothing = human.modifiers.new("Surface smoothing", "SUBSURF")
    smoothing.levels = 1
    return human, rig


if __name__ == "__main__":
    bpy.ops.wm.read_factory_settings(use_empty=True)
    output = Path(sys.argv[sys.argv.index("--") + 1])
    human, rig = build_character()
    for bone in rig.data.bones:
        print(bone.name, tuple(round(value, 3) for value in bone.head_local),
              tuple(round(value, 3) for value in bone.tail_local))
    output.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.fspath(output.resolve()))
