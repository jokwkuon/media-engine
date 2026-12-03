"""Build the athletic MPFB variant from installed core assets."""
import sys
from pathlib import Path

import addon_utils
import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
if not addon_utils.enable("bl_ext.user_default.mpfb", default_set=True):
    raise RuntimeError("Set XDG_CONFIG_HOME to the run directory with the local MPFB extension installed.")
from bl_ext.user_default.mpfb.services.humanservice import HumanService
from bl_ext.user_default.mpfb.services.targetservice import TargetService

macros = TargetService.get_default_macro_info_dict()
macros.update(gender=.94, age=.48, muscle=.94, weight=.34, proportions=.63)
human = HumanService.create_human(macro_detail_dict=macros)
human.name = "Athletic MPFB study"
rig = HumanService.add_builtin_rig(human, "game_engine")
rig.name = "Athletic FK"
for polygon in human.data.polygons:
    polygon.use_smooth = True
smoothing = human.modifiers.new("Surface smoothing", "SUBSURF")
smoothing.levels = 1
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(Path(sys.argv[sys.argv.index("--")+1]).resolve()))
