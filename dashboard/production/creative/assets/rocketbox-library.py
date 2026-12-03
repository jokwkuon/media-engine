"""Prepare and render the two pinned Rocketbox sports avatar candidates."""
import json
import sys
from pathlib import Path

import bpy

sys.path.insert(0, str(Path(__file__).parent))
from gym_library import bounds, digest, previews

REVISION = "0943055db6ec570bcef9f2c8b41c9e5467c808f9"
ORIGIN = f"https://github.com/microsoft/Microsoft-Rocketbox/tree/{REVISION}"
root_arg, *options = sys.argv[sys.argv.index("--") + 1:]
root = Path(root_arg).resolve()
device = options[0] if options else "CPU"
hdri = root / "intake/poly-haven/studio_small_09_2k.exr"
rubber = root / "intake/ambientcg/Rubber004_1K-JPG.zip"
source = root / "source-review/Microsoft-Rocketbox"
for name in ("library", "previews"):
    (root / name).mkdir(exist_ok=True)
registry = {"version": 1, "assets": {}}
evidence = {"device": device, "assets": {}}
rigs = []
for number in (1, 2):
    avatar = f"Sports_Male_{number:02}"
    asset_id = f"rocketbox-sports-male-{number:02}"
    folder = source / "Assets/Avatars/Professions" / avatar
    fbx = folder / "Export" / f"{avatar}_facial.fbx"
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=str(fbx), use_anim=False, use_image_search=False)
    scene = bpy.context.scene
    group = bpy.data.collections.new(asset_id)
    scene.collection.children.link(group)
    for obj in tuple(scene.objects):
        for owner in tuple(obj.users_collection):
            owner.objects.unlink(obj)
        group.objects.link(obj)
    (rig,) = [obj for obj in group.objects if obj.type == "ARMATURE"]
    for image in bpy.data.images:
        texture = folder / "Textures" / Path(image.filepath.replace("\\", "/")).name
        if not texture.is_file():
            raise ValueError(f"Missing Rocketbox texture {texture.name}")
        image.filepath = str(texture)
        image.reload()
    low, high = bounds(group)
    views = previews(scene, group, root, asset_id, hdri, rubber, False, device)
    library = root / "library" / f"{asset_id}.blend"
    hierarchy = {bone.name: bone.parent.name if bone.parent else None for bone in rig.data.bones}
    rigs.append(hierarchy)
    registry["assets"][asset_id] = {
        "kind": "character", "description": f"Rocketbox Sports Male {number:02}",
        "location": str(library.relative_to(root)), "sha256": digest(library),
        "origin": f"{ORIGIN}/Assets/Avatars/Professions/{avatar}", "author": "Microsoft Rocketbox",
        "license": "MIT", "licenseUrl": f"{ORIGIN.replace('/tree/', '/blob/')}/LICENSE.md",
        "attribution": "Copyright (c) 2020 Microsoft. Preserve the MIT copyright and permission notice.",
        "version": REVISION, "permittedUses": ["test"], "redistribution": "MIT with copyright and permission notice.",
        "collection": group.name, "armature": rig.name, "rig": asset_id,
    }
    mesh_data = [obj.data for obj in group.objects if obj.type == "MESH"]
    evidence["assets"][asset_id] = {
        "source": str(fbx.relative_to(root)), "sourceSha256": digest(fbx),
        "textureHashes": {path.name: digest(path) for path in sorted((folder / "Textures").glob("*.tga"))},
        "boundsMeters": [round(axis, 4) for axis in high - low], "armature": rig.name,
        "bones": hierarchy, "meshes": len(mesh_data),
        "triangles": sum(len(face.vertices) - 2 for mesh in mesh_data for face in mesh.polygons),
        "materials": [material.name for mesh in mesh_data for material in mesh.materials],
        "previews": views,
    }
evidence["matchingBoneHierarchy"] = rigs[0] == rigs[1]
for name, data in (("rocketbox-registry.json", registry), ("rocketbox-inspection.json", evidence)):
    (root / name).write_text(json.dumps(data, indent=2) + "\n")
