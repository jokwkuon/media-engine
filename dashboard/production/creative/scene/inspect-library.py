"""Inventory a locally acquired Blender file with embedded scripting disabled."""
import hashlib
import json
import sys
from pathlib import Path

import bpy

path = Path(bpy.data.filepath)
with path.open("rb") as source:
    sha256 = hashlib.file_digest(source, "sha256").hexdigest()
inventory = {
    "filename": path.name,
    "sha256": sha256,
    "collections": sorted(item.name for item in bpy.data.collections),
    "rigs": [{"name": obj.name, "bones": len(obj.pose.bones),
              "constraints": sum(len(bone.constraints) for bone in obj.pose.bones),
              "ikConstraints": sum(item.type == "IK" for bone in obj.pose.bones for item in bone.constraints)}
             for obj in bpy.data.objects if obj.type == "ARMATURE"],
    "meshes": [{"name": obj.name, "vertices": len(obj.data.vertices),
                "materialSlots": len(obj.material_slots),
                "shapeKeys": len(obj.data.shape_keys.key_blocks) if obj.data.shape_keys else 0}
               for obj in bpy.data.objects if obj.type == "MESH" and not obj.hide_render],
    "actions": sorted(action.name for action in bpy.data.actions),
    "embeddedScripts": sorted(item.name for item in bpy.data.texts if item.use_module),
    "imageCount": len(bpy.data.images),
    "missingImages": [item.filepath for item in bpy.data.images
                      if item.source == "FILE" and not item.packed_file
                      and not Path(bpy.path.abspath(item.filepath)).is_file()]
}
Path(sys.argv[-1]).write_text(json.dumps(inventory, indent=2) + "\n")
