"""Prepare a recorded bench-press excerpt for the existing V2.3 shot renderer."""
import importlib.util
import json
import math
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Matrix, Quaternion, Vector

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parent / "scene")]
from assemble import collection
from gym_library import bounds, digest
walk_spec = importlib.util.spec_from_file_location("retarget_walk", HERE / "retarget-walk.py")
walk = importlib.util.module_from_spec(walk_spec)
walk_spec.loader.exec_module(walk)

OFFER = "https://andersonrohr.gumroad.com/l/mocap_pack6"
SOURCE = "intake/fitness-mocap/Mocap_Pack_06_Fitness_and_Workout/mocap/Rokoko_Default/21_Bench_Press.fbx"
FIRST, FRAMES = 340, 150
MAPPING = {f"Bip01 {target}": source for target, source in [
    ("Pelvis", "Hips"), ("Spine", "Spine1"), ("Spine1", "Spine2"),
    ("Spine2", "Spine4"), ("Neck", "Neck"), ("Head", "Head"),
]}
CHAINS = {}
for side, prefix in (("L", "Left"), ("R", "Right")):
    for target, source in [("Clavicle", "Shoulder"), ("UpperArm", "Arm"), ("Forearm", "ForeArm"),
                           ("Hand", "Hand"), ("Thigh", "Thigh"), ("Calf", "Shin"),
                           ("Foot", "Foot"), ("Toe0", "Toe")]:
        MAPPING[f"Bip01 {side} {target}"] = prefix + source
    for parent, child in [("UpperArm", "Forearm"), ("Forearm", "Hand"), ("Thigh", "Calf"),
                          ("Calf", "Foot"), ("Foot", "Toe0")]:
        CHAINS[f"Bip01 {side} {parent}"] = f"Bip01 {side} {child}"
    for finger in range(5):
        segments = ["Metacarpal", "Proximal", "Distal"] if finger == 0 else ["Proximal", "Medial", "Distal"]
        for suffix, segment in zip(("", "1", "2"), segments, strict=True):
            MAPPING[f"Bip01 {side} Finger{finger}{suffix}"] = f"{prefix}Finger{finger + 1}{segment}"


def write_library(root, identifier, datablock, entry):
    dest = root / "library" / f"{identifier}.blend"
    bpy.data.libraries.write(str(dest), {datablock}, fake_user=True, compress=True)
    return {**entry, "location": str(dest.relative_to(root)), "sha256": digest(dest),
            "permittedUses": ["test"]}


def load_group(root, scene, entry):
    return collection({**entry, "path": str(root / entry["location"])}, scene)


def equipment(root, scene, registry):
    output, measures = {}, {}
    for name, length, anchor_z in (("loaded-barbell", 2.2, 0.225),
                                    ("hex-dumbbell", 0.42, 0),
                                    ("flat-bench", None, 0),
                                    ("power-rack", None, 0)):
        old = registry[f"gym-studio-{name}"]
        group = load_group(root, scene, old)
        identifier = f"bench-review-{name}"
        group.name = identifier
        bpy.context.view_layer.update()
        low, high = bounds(group)
        factor = length / (high.x - low.x) if length else 1
        for obj in group.all_objects:
            if obj.type == "MESH":
                world = obj.matrix_world.copy()
                if name == "power-rack" and obj.name.split(".")[0] == "power-rack_3":
                    # The source rack has a parked bar and plates baked into its metal mesh.
                    # Preserve the pull-up grips and the separately modeled hooks.
                    model = bmesh.new()
                    model.from_mesh(obj.data)
                    parked = [v for v in model.verts if (point := world @ v.co).z < 1.70]
                    bmesh.ops.delete(model, geom=parked, context="VERTS")
                    model.to_mesh(obj.data)
                    model.free()
                obj.parent = None
                obj.matrix_world = Matrix.Diagonal((factor, 1, 1, 1)) @ Matrix.Translation((0, 0, -anchor_z)) @ world
        bpy.context.view_layer.update()
        lo, hi = bounds(group)
        measures[name] = {"min": list(lo), "max": list(hi)}
        if name == "loaded-barbell":
            metal = next(obj for obj in group.objects if obj.name.endswith("_0"))
            # The shaft has vertices only at its ends. Intersect edges at the grip plane.
            coords = [metal.matrix_world @ v.co for v in metal.data.vertices]
            center = [a.lerp(b, -a.x / (b.x - a.x)) for edge in metal.data.edges
                      if (a := coords[edge.vertices[0]]).x * (b := coords[edge.vertices[1]]).x < 0]
            measures[name]["gripDiameterMeters"] = 2 * max(math.hypot(p.y, p.z) for p in center)
        output[identifier] = write_library(root, identifier, group, {**old, "collection": group.name})
        scene.collection.children.unlink(group)
    return output, measures


def material(name, color, roughness):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*color, 1)
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Sheen Weight"].default_value = 0.24
    return mat


def garment(mesh, group, name, face_ids, mat, offset, hem=None):
    cloth = mesh.copy()
    cloth.data = mesh.data.copy()
    cloth.name = name
    group.objects.link(cloth)
    model = bmesh.new()
    model.from_mesh(cloth.data)
    bmesh.ops.delete(model, geom=[face for face in model.faces if face.index not in face_ids], context="FACES")
    if hem is not None:
        inverse = mesh.matrix_world.inverted()
        plane_point = inverse @ Vector((0, 0, hem))
        plane_normal = mesh.matrix_world.to_3x3().transposed() @ Vector((0, 0, 1))
        bmesh.ops.bisect_plane(model, geom=[*model.verts, *model.edges, *model.faces], dist=0.001,
                              plane_co=plane_point, plane_no=plane_normal.normalized(), clear_inner=True)
    bmesh.ops.delete(model, geom=[vertex for vertex in model.verts if not vertex.link_faces], context="VERTS")
    model.normal_update()
    for vertex in model.verts:
        vertex.co += vertex.normal * offset
    for face in model.faces:
        face.material_index = 0
    model.to_mesh(cloth.data)
    model.free()
    cloth.data.materials.clear()
    cloth.data.materials.append(mat)
    edge = cloth.modifiers.new("Garment edge thickness", "SOLIDIFY")
    edge.thickness = offset * 0.6


def wardrobe(mesh, group, number):
    """Replace branded body textures and fit garment regions to the skinned body topology."""
    skin = material("Warm skin", (0.36, 0.17, 0.095), 0.61)
    upper = material("Training jersey", [(0.025, 0.15, 0.17), (0.24, 0.06, 0.038)][number - 1], 0.82)
    shorts = material("Graphite training shorts", (0.025, 0.031, 0.045), 0.8)
    shoes = material("Slate trainer uppers", (0.055, 0.067, 0.082), 0.73)
    soles = material("Trainer rubber", (0.29, 0.31, 0.33), 0.85)
    body_slot = next(i for i, slot in enumerate(mesh.material_slots) if slot.name.endswith("_body"))
    mesh.data.materials[body_slot] = skin
    start = len(mesh.data.materials)
    for mat in (upper, shorts, shoes, soles):
        mesh.data.materials.append(mat)
    selected = [set(), set()]
    for polygon in mesh.data.polygons:
        if polygon.material_index != body_slot:
            continue
        x, _, z = mesh.matrix_world @ polygon.center
        if 0.94 < z < 1.51 and abs(x) < 0.34:
            polygon.material_index = start
            selected[0].add(polygon.index)
        elif 0.62 < z <= 0.94 and abs(x) < 0.32:
            heights = [(mesh.matrix_world @ mesh.data.vertices[index].co).z for index in polygon.vertices]
            if max(heights) > 0.70:
                selected[1].add(polygon.index)
                if min(heights) >= 0.70:
                    polygon.material_index = start + 1
        elif z < 0.13:
            polygon.material_index = start + (2 if z > 0.027 else 3)
    garment(mesh, group, "Training jersey shell", selected[0], upper, 0.5)
    garment(mesh, group, "Training shorts shell", selected[1], shorts, 0.45, hem=0.70)


def add_grip_controls(rig):
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    for side in ("L", "R"):
        for parent, child in (("UpperArm", "Forearm"), ("Forearm", "Hand"),
                              ("Thigh", "Calf"), ("Calf", "Foot")):
            first = rig.data.edit_bones[f"Bip01 {side} {parent}"]
            second = rig.data.edit_bones[f"Bip01 {side} {child}"]
            first.tail = second.head
            second.use_connect = True
        hand = rig.data.edit_bones[f"Bip01 {side} Hand"]
        control = rig.data.edit_bones.new(f"Bar grip {side}")
        control.head, control.tail = hand.head, hand.tail
        control.use_deform = False
    bpy.ops.object.mode_set(mode="OBJECT")
    for side in ("L", "R"):
        arm = rig.pose.bones[f"Bip01 {side} Forearm"]
        constraint = arm.constraints.new("IK")
        constraint.target = rig
        constraint.subtarget = f"Bar grip {side}"
        constraint.chain_count = 2
        constraint.use_stretch = False
        constraint.mute = True
    return {f"{label}-grip": {"ikBone": f"Bar grip {side}", "effectorBone": f"Bip01 {side} Hand"}
            for side, label in (("L", "left"), ("R", "right"))}


def plant_feet(rig, group, points, ankle_height):
    for side, label in (("L", "leftFoot"), ("R", "rightFoot")):
        ankle = rig.pose.bones[f"Bip01 {side} Foot"]
        target = bpy.data.objects.new(f"Floor plant {side}", None)
        group.objects.link(target)
        target.matrix_basis = Matrix.LocRotScale(Vector((*points[label][:2], ankle_height)),
                                                (rig.matrix_world @ ankle.matrix).to_quaternion(), None)
        leg = rig.pose.bones[f"Bip01 {side} Calf"].constraints.new("IK")
        leg.target = target
        leg.chain_count = 2
        leg.use_stretch = False
        rotation = ankle.constraints.new("COPY_ROTATION")
        rotation.target = target


def main():
    root_arg, *flags = sys.argv[sys.argv.index("--") + 1:]
    if flags not in ([], ["--full-capture"]):
        raise ValueError("Usage: bench-review.py ASSET_ROOT [--full-capture]")
    full = bool(flags)
    root = Path(root_arg).resolve()
    inventory = json.loads((HERE.parent / "evidence/v24/fitness-intake.json").read_text())
    expected = inventory["files"]["mocap/Rokoko_Default/21_Bench_Press.fbx"]["sha256"]
    if digest(root / SOURCE) != expected:
        raise ValueError("Bench press FBX fails the intake hash")
    registry = json.loads((root / "registry.json").read_text())["assets"]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = 60
    bpy.ops.import_scene.fbx(filepath=str(root / SOURCE), anim_offset=0)
    (source,) = [obj for obj in scene.objects if obj.type == "ARMATURE"]
    action_range = source.animation_data.action.frame_range
    start = math.ceil(action_range[0]) if full else FIRST
    end = math.floor(action_range[1]) + 1 if full else FIRST + FRAMES * 2
    if not full and end - 2 > action_range[1]:
        raise ValueError("Review interval exceeds the capture")
    frames = []
    for frame in range(start, end, 2):
        scene.frame_set(frame)
        frames.append({name: source.matrix_world @ source.pose.bones[name].matrix for name in MAPPING.values()})
    source_axes = walk.body_axes(source, "LeftThigh", "RightThigh", "Hips", "Neck")
    scene.render.fps = 30
    output, measures = ({}, {}) if full else equipment(root, scene, registry)
    tracks = {}
    for number in (1, 2):
        asset = f"rocketbox-sports-male-{number:02}"
        identifier = f"{asset}-bench"
        group = load_group(root, scene, registry[asset])
        group.name = identifier
        rig = next(obj for obj in group.objects if obj.type == "ARMATURE")
        mesh = next(obj for obj in group.objects if obj.type == "MESH")
        bpy.context.view_layer.update()
        if not full:
            wardrobe(mesh, group, number)
            controls = add_grip_controls(rig)
        target_axes = walk.body_axes(rig, "Bip01 L Thigh", "Bip01 R Thigh", "Bip01 Pelvis", "Bip01 Neck")
        alignment = target_axes @ source_axes.inverted()
        stage = None
        anchor = None
        if not full:
            direction = sum((frame["Head"].translation - frame["Hips"].translation for frame in frames), Vector())
            forward = alignment @ direction
            pitch = Quaternion((1, 0, 0), -0.11)
            stage = pitch @ Quaternion((0, 0, 1), math.pi / 2 - math.atan2(forward.y, forward.x))
            anchor = Vector((0, -0.37, 0.563))
        action = bpy.data.actions.new(identifier + ("-raw" if full else "-action"))
        walk.bake(rig, source, frames, action, alignment, mapping=MAPPING, chains=CHAINS,
             pelvis="Hips", thigh="LeftThigh", stage_rotation=stage, hip_anchor=anchor)
        scope = "full capture, unconstrained transfer" if full else "fitted exercise excerpt"
        output[action.name] = write_library(root, action.name, action, {
            "kind": "action", "action": action.name, "rig": asset if full else identifier, "verifiedPhases": {},
            "description": f"Anderson Rohr Pack 06 bench press, {scope}",
            "origin": OFFER, "licenseUrl": OFFER, "license": "Anderson Rohr Pack 06 project-use terms",
            "redistribution": "Standalone pack redistribution, resale and repackaging prohibited. Local action bake.",
            "author": "Anderson Rohr", "attribution": "Fitness and Workout Mocap Pack 06",
            "version": expected[:12] + " / 30 FPS review bake"})
        if full:
            scene.collection.children.unlink(group)
            continue
        track = []
        for i in range(FRAMES):
            scene.frame_set(i + 1)
            points = {label: list(rig.matrix_world @ rig.pose.bones[b].head) for label, b in
                      [("left", "Bip01 L Hand"), ("right", "Bip01 R Hand"), ("head", "Bip01 Head"),
                       ("leftFoot", "Bip01 L Foot"), ("rightFoot", "Bip01 R Foot")]}
            track.append(points)
        tracks[identifier] = track
        scene.frame_set(1)
        plant_feet(rig, group, track[0], 0.109 if number == 1 else 0.124)
        rig.animation_data_clear()
        for side in ("L", "R"):
            rig.pose.bones[f"Bip01 {side} Forearm"].constraints[0].mute = False
        output[identifier] = write_library(root, identifier, group, {**registry[asset], "collection": group.name,
            "rig": identifier, "contactControls": controls})
        scene.collection.children.unlink(group)
    registry_name = "bench-full-registry" if full else "bench-registry"
    preparation_name = "bench-full-preparation" if full else "bench-preparation"
    for name, data in ((registry_name, {"version": 1, "assets": output}),
                       (preparation_name, {"source": SOURCE, "sha256": expected,
                        "firstSourceFrame": start, "lastSourceFrame": range(start, end, 2)[-1],
                        "sourceFps": 60, "bakeFps": 30, "mappedBones": len(MAPPING),
                        "frames": len(frames), "equipment": measures, "wrists": tracks})):
        (root / (name + ".json")).write_text(json.dumps(data, indent=2) + "\n")


if __name__ == "__main__":
    main()
