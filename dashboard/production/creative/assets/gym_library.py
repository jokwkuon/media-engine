"""Import the pinned gym sources and render local asset inspection views."""
import hashlib
import json
import sys
import time
from itertools import product
from pathlib import Path
from zipfile import ZipFile

import bpy
from mathutils import Vector


MODELS = {
    "gym-studio-loaded-barbell": ("barbell", "barbell-loaded-33928ba8", "33563"),
    "gym-studio-power-rack": ("rack", "power-rack-f687de8e", "33574"),
    "gym-studio-flat-bench": ("bench", "flat-bench-7fd01050", "33575"),
    "gym-studio-hex-dumbbell": ("dumbbell", "dumbbell-single-ad7c4a83", "33560"),
    "gym-studio-starter": ("starter", None, "33602"),
}
CC0 = "https://creativecommons.org/publicdomain/zero/1.0/"


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def import_model(path, name):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    bpy.ops.import_scene.gltf(filepath=str(path))
    group = bpy.data.collections.new(name)
    scene.collection.children.link(group)
    for obj in tuple(scene.objects):
        for owner in tuple(obj.users_collection):
            owner.objects.unlink(obj)
        group.objects.link(obj)
    return scene, group


def bounds(group):
    corners = [obj.matrix_world @ Vector(corner) for obj in group.objects
               if obj.type == "MESH" for corner in obj.bound_box]
    axes = list(zip(*corners))
    return Vector([min(axis) for axis in axes]), Vector([max(axis) for axis in axes])


def surface(root, rubber, extent):
    archive_dir = root / "intake/ambientcg"
    material = bpy.data.materials.new("ambientCG Rubber004")
    material.use_nodes = True
    nodes = material.node_tree.nodes
    links = material.node_tree.links
    shader = nodes.get("Principled BSDF")
    with ZipFile(rubber) as archive:
        for channel in ("Color", "Roughness", "NormalGL"):
            filename = f"Rubber004_1K-JPG_{channel}.jpg"
            path = archive_dir / filename
            path.write_bytes(archive.read(filename))
            texture = nodes.new("ShaderNodeTexImage")
            texture.image = bpy.data.images.load(str(path))
            if channel != "Color":
                texture.image.colorspace_settings.name = "Non-Color"
            if channel == "NormalGL":
                normal = nodes.new("ShaderNodeNormalMap")
                links.new(texture.outputs["Color"], normal.inputs["Color"])
                links.new(normal.outputs["Normal"], shader.inputs["Normal"])
            else:
                links.new(texture.outputs["Color"], shader.inputs["Base Color" if channel == "Color" else channel])
    bpy.ops.mesh.primitive_plane_add(size=extent)
    floor = bpy.context.object
    floor.name = "Rubber004 inspection surface"
    floor.data.materials.append(material)
    for loop in floor.data.uv_layers.active.data:
        loop.uv *= extent / 0.75
    return floor


def previews(scene, group, root, asset_id, hdri, rubber, starter, device):
    low, high = bounds(group)
    center = (low + high) / 2
    extent = max(high - low)
    world = bpy.data.worlds.new("Poly Haven Studio Small 09")
    scene.world = world
    world.use_nodes = True
    env = world.node_tree.nodes.new("ShaderNodeTexEnvironment")
    env.image = bpy.data.images.load(str(hdri))
    background = world.node_tree.nodes.get("Background")
    background.inputs["Strength"].default_value = 0.65
    world.node_tree.links.new(env.outputs["Color"], background.inputs["Color"])
    scene.render.film_transparent = False
    if not starter:
        floor = surface(root, rubber, 16 * extent)
        floor.location = (center.x, center.y, low.z - 0.005)
    camera = bpy.data.objects.new("Inspection camera", bpy.data.cameras.new("Inspection camera"))
    scene.collection.objects.link(camera)
    scene.camera = camera
    camera.data.type = "ORTHO"
    scene.render.engine = "CYCLES"
    if device == "CUDA":
        prefs = bpy.context.preferences.addons["cycles"].preferences
        prefs.compute_device_type = "CUDA"
        prefs.refresh_devices()
        if not any(item.type == "CUDA" for item in prefs.devices):
            raise RuntimeError("No Cycles CUDA device")
        for item in prefs.devices:
            item.use = item.type == "CUDA"
        scene.cycles.device = "GPU"
    scene.cycles.samples = 8
    scene.cycles.use_denoising = True
    scene.render.resolution_x = 1080
    scene.render.resolution_y = 1920
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    bpy.ops.file.pack_all()
    paths = {}
    for label, direction, crop in (
        ("front", (0, -1, 0.28), 1.16),
        ("side", (1, 0, 0.3), 1.16),
        ("detail", (1, -1, 0.8), 0.70),
    ):
        if starter and label != "front":
            continue
        target = center.copy()
        if label == "detail" and asset_id.endswith("barbell"):
            target.x += 0.29 * extent
        camera.location = target + Vector(direction).normalized() * extent * 2
        orientation = (target - camera.location).to_track_quat("-Z", "Y")
        camera.rotation_euler = orientation.to_euler()
        projection = [orientation.inverted() @ (Vector(corner) - center)
                      for corner in product(*zip(low, high))]
        width = max(point.x for point in projection) - min(point.x for point in projection)
        height = max(point.y for point in projection) - min(point.y for point in projection)
        camera.data.ortho_scale = max(width * 1920 / 1080, height) * crop
        path = root / "previews" / f"{asset_id}-{label}.png"
        scene.render.filepath = str(path)
        if label == "front":
            bpy.ops.wm.save_as_mainfile(filepath=str(root / "library" / f"{asset_id}.blend"))
        started = time.perf_counter()
        bpy.ops.render.render(write_still=True)
        paths[label] = {"path": str(path.relative_to(root)), "seconds": round(time.perf_counter() - started, 3)}
    return paths


def main():
    args = sys.argv[sys.argv.index("--") + 1:]
    root = Path(args[0]).resolve()
    device = args[1] if len(args) > 1 else "CPU"
    if device not in {"CPU", "CUDA"}:
        raise ValueError("Expected CPU or CUDA")
    for folder in ("library", "previews"):
        (root / folder).mkdir(exist_ok=True)
    source = root / "intake/gym-studio"
    manifest = json.loads((source / "manifest.json").read_text())["data"]
    hdri = root / "intake/poly-haven/studio_small_09_2k.exr"
    rubber = root / "intake/ambientcg/Rubber004_1K-JPG.zip"
    publisher = {str(entry["id"]): entry for entry in [*manifest["assets"], manifest["starterScene"]]}
    registry = {"version": 1, "assets": {}}
    evidence = {"blender": bpy.app.version_string, "device": device, "sources": {
        str(path.relative_to(root)): digest(path) for path in (source / "manifest.json", hdri, rubber)
    }, "assets": {}}
    for asset_id, (filename, slug, revision) in MODELS.items():
        entry = publisher[revision]
        if entry["license"]["slug"] != "cc0-1.0" or entry["cdnUrl"] != f"https://cdn.3dassets.dev/assets/{revision}/v1/model.glb":
            raise ValueError(f"Unexpected version or license for {asset_id}")
        if slug and entry["slug"] != "gym-and-fitness-studio-" + slug:
            raise ValueError(f"Unexpected item for {asset_id}")
        path = source / f"{filename}.glb"
        scene, group = import_model(path, asset_id)
        low, high = bounds(group)
        size = [round(axis, 4) for axis in high - low]
        preview = previews(scene, group, root, asset_id, hdri, rubber, slug is None, device)
        library = root / "library" / f"{asset_id}.blend"
        registry["assets"][asset_id] = {
            "kind": "prop" if slug else "environment",
            "description": entry["title"],
            "location": str(library.relative_to(root)),
            "sha256": digest(library),
            "origin": entry["url"],
            "author": "3D Assets",
            "license": "CC0 1.0 Universal",
            "licenseUrl": CC0,
            "attribution": "3D Assets. Review scene also uses Poly Haven Studio Small 09 and ambientCG Rubber004 (CC0).",
            "version": f"{revision}/v1",
            "permittedUses": ["test"],
            "redistribution": "Publisher dedicates source to CC0. Local review library.",
            "collection": group.name,
        }
        evidence["assets"][asset_id] = {
            "source": str(path.relative_to(root)), "sourceUrl": entry["cdnUrl"], "sourceSha256": digest(path),
            "boundsMeters": size, "lowMeters": list(low), "highMeters": list(high),
            "meshes": sum(obj.type == "MESH" for obj in group.objects),
            "triangles": sum(len(face.vertices) - 2 for obj in group.objects if obj.type == "MESH"
                             for face in obj.data.polygons),
            "previews": preview,
        }
    for filename, data in (("gym-registry.json", registry), ("gym-inspection.json", evidence)):
        (root / filename).write_text(json.dumps(data, indent=2) + "\n")


if __name__ == "__main__":
    main()
