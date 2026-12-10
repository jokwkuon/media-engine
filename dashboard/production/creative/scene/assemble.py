"""Build a shot from local, registry-approved Blender libraries."""
import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector


def load(path, category, name):
    with bpy.data.libraries.load(path, link=False) as (source, target):
        if name not in getattr(source, category):
            raise ValueError(f"Missing {category} entry {name}")
        setattr(target, category, [name])
    return getattr(target, category)[0]


def collection(asset, scene):
    group = load(asset["path"], "collections", asset["collection"])
    scene.collection.children.link(group)
    return group


def instance(scene, asset, spec, name):
    group = load(asset["path"], "collections", asset["collection"])
    root = bpy.data.objects.new(name, None)
    scene.collection.objects.link(root)
    root.instance_type = "COLLECTION"
    root.instance_collection = group
    root.location = spec["position"]
    root.rotation_euler.z = math.radians(spec["yaw"])
    return root


def character(scene, assets, spec):
    group = collection(assets[spec["asset"]], scene)
    authored_name = assets[spec["asset"]]["armature"]
    # Appended copies can have a Blender-generated numeric suffix.
    (rig,) = [obj for obj in group.all_objects
              if obj.type == "ARMATURE" and
              (obj.name == authored_name or obj.name.rpartition(".")[0] == authored_name)]
    root = bpy.data.objects.new(spec["id"], None)
    scene.collection.objects.link(root)
    root.location = spec["position"]
    root.rotation_euler.z = math.radians(spec["yaw"])
    for obj in group.all_objects:
        if obj.parent is None:
            obj.parent = root
    source = assets[spec["action"]]
    action = load(source["path"], "actions", source["action"])
    start, end = action.frame_range
    if end <= start or any(offset > end - start for offset in source["verifiedPhases"].values()):
        raise ValueError("Invalid authored action range")
    data = rig.animation_data_create()
    data.action = None
    for track in list(data.nla_tracks):
        data.nla_tracks.remove(track)
    strip = data.nla_tracks.new().strips.new(action.name, spec["actionStart"] + 1, action)
    strip.scale = 1 / spec["rate"]
    strip.extrapolation = "HOLD"
    if "lookAt" in spec:
        target = bpy.data.objects.new(spec["id"] + "-look", None)
        scene.collection.objects.link(target)
        target.location = spec["lookAt"]
        constraint = rig.pose.bones[assets[spec["asset"]]["gazeBone"]].constraints.new("DAMPED_TRACK")
        constraint.target = target
        constraint.track_axis = "TRACK_Y"
    for expression in spec["expressions"]:
        blocks = [obj.data.shape_keys.key_blocks for obj in group.all_objects
                  if obj.type == "MESH" and obj.data.shape_keys]
        controls = [block[expression["control"]] for block in blocks if expression["control"] in block]
        if not controls:
            raise ValueError("Missing expression control " + expression["control"])
        for control in controls:
            control.value = expression["value"]
            control.keyframe_insert("value", frame=expression["frame"] + 1)
    return rig


def main():
    request = json.loads(Path(sys.argv[sys.argv.index("--") + 1]).read_text())
    shot, assets = request["shot"], request["assets"]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    collection(assets[shot["environment"]], scene)
    collection(assets[shot["lighting"]], scene)
    rigs = {actor["id"]: character(scene, assets, actor) for actor in shot["actors"]}
    contacts = []
    equipment = {}
    specs = {actor["id"]: actor for actor in shot["actors"]}
    for prop in shot["props"]:
        obj = instance(scene, assets[prop["asset"]], prop, prop["id"])
        equipment[prop["id"]] = obj
        # Independent implement motion lets both hands follow one bar, without a cyclic
        # dependency between an attached bar and the same rig's IK controls.
        if motion := prop.get("motion"):
            obj.rotation_mode = "XYZ"
            for key in motion:
                obj.location = key["position"]
                obj.rotation_euler = tuple(math.radians(angle) for angle in key["rotationDegrees"])
                obj.keyframe_insert(data_path="location", frame=key["frame"] + 1)
                obj.keyframe_insert(data_path="rotation_euler", frame=key["frame"] + 1)
        if attachment := prop.get("attachment"):
            rig = rigs[attachment["actor"]]
            if attachment["bone"] not in rig.pose.bones:
                raise ValueError("Missing attachment bone")
            obj.parent = rig
            obj.parent_type = "BONE"
            obj.parent_bone = attachment["bone"]
            obj.location = attachment["offset"]
        for contact in prop.get("contacts", []):
            rig = rigs[contact["actor"]]
            asset = assets[specs[contact["actor"]]["asset"]]
            control = asset["contactControls"][contact["control"]]
            target = bpy.data.objects.new(prop["id"] + "-" + contact["control"], None)
            scene.collection.objects.link(target)
            target.parent = obj
            target.location = contact["offset"]
            constraint = rig.pose.bones[control["ikBone"]].constraints.new("COPY_LOCATION")
            constraint.target = target
            for frame, influence in ((0, 0), (max(contact["start"] - 1, 0), 0),
                                     (contact["start"], 1), (contact["end"] - 1, 1), (contact["end"], 0)):
                constraint.influence = influence
                constraint.keyframe_insert("influence", frame=frame + 1)
            contacts.append((contact, rig, control, target))
    if any(item.library for item in bpy.data.objects):
        raise ValueError("Registry collections must be self-contained")
    images = [image for image in bpy.data.images if image.users and image.source in {"FILE", "TILED", "MOVIE", "SEQUENCE"}]
    if any(not image.packed_files or image.source in {"MOVIE", "SEQUENCE"} for image in images):
        raise ValueError("Registry image dependencies must be packed")

    camera = bpy.data.objects.new("ShotCamera", bpy.data.cameras.new("ShotCamera"))
    scene.collection.objects.link(camera)
    scene.camera = camera
    camera.data.lens = shot["camera"]["lens"]
    camera.rotation_mode = "QUATERNION"
    previous = None
    for key in shot["camera"]["keys"]:
        camera.location = key["position"]
        rotation = (Vector(key["target"]) - camera.location).to_track_quat("-Z", "Y")
        if previous is not None:
            rotation.make_compatible(previous)
        camera.rotation_quaternion = rotation
        previous = rotation
        for property_name in ("location", "rotation_quaternion"):
            camera.keyframe_insert(property_name, frame=key["frame"] + 1)
    scene.render.engine = "CYCLES"
    scene.cycles.samples = request["samples"]
    if request["device"] == "CUDA":
        preferences = bpy.context.preferences.addons["cycles"].preferences
        preferences.compute_device_type = "CUDA"
        preferences.refresh_devices()
        devices = [device for device in preferences.devices if device.type == "CUDA"]
        if not devices:
            raise RuntimeError("No Cycles CUDA device")
        for device in preferences.devices:
            device.use = device in devices
        scene.cycles.device = "GPU"
        scene.cycles.denoising_use_gpu = True
        scene.render.use_persistent_data = True
    scene.cycles.use_denoising = request["samples"] >= 8
    scene.render.resolution_x = 1080
    scene.render.resolution_y = 1920
    scene.render.resolution_percentage = request["scale"]
    scene.render.fps = 30
    scene.frame_end = shot["frames"]
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = "//frame-"
    if shot["materialPreset"] == "clay-review":
        scene.view_layers[0].material_override = bpy.data.materials.new("Clay review")
    contact_results = []
    if contacts:
        for frame in range(shot["frames"]):
            scene.frame_set(frame + 1)
            for spec, rig, control, target in contacts:
                if spec["start"] <= frame < spec["end"]:
                    effector = rig.pose.bones[control["effectorBone"]]
                    distance = ((rig.matrix_world @ effector.matrix).translation - target.matrix_world.translation).length
                    if distance > spec["tolerance"]:
                        contact_results.append({"frame": frame, "actor": spec["actor"], "control": spec["control"],
                                                "distance": distance, "tolerance": spec["tolerance"]})
    (Path(request["output"]) / "contacts.json").write_text(json.dumps(contact_results, indent=2) + "\n")
    samples = []
    for frame in sorted({0, shot["frames"] - 1, *(phase["frame"] for phase in shot["phases"])}):
        scene.frame_set(frame + 1)
        samples.append({"frame": frame,
                        "bones": {name: {bone.name: {"head": list(rig.matrix_world @ bone.head), "tail": list(rig.matrix_world @ bone.tail)}
                                         for bone in rig.pose.bones if bone.bone.use_deform}
                                  for name, rig in rigs.items()},
                        "camera": list(camera.location),
                        "equipment": {name: list(obj.matrix_world.translation) for name, obj in equipment.items()}})
    (Path(request["output"]) / "geometry.json").write_text(json.dumps(samples, indent=2) + "\n")
    scene.frame_set(1)
    bpy.ops.wm.save_as_mainfile(filepath=str(Path(request["output"]) / "shot.blend"))
    bpy.ops.render.render(animation=True)


if __name__ == "__main__":
    main()
