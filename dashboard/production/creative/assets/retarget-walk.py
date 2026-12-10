"""Bake the licensed Mesh2Motion Walk to the two Rocketbox review rigs."""
import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, str(Path(__file__).parent))
from gym_library import digest


BODY = {
    "pelvis": "Pelvis", "spine_01": "Spine", "spine_02": "Spine1", "spine_03": "Spine2",
    "neck_01": "Neck", "head": "Head",
}
LIMBS = {
    "clavicle": "Clavicle", "upperarm": "UpperArm", "lowerarm": "Forearm", "hand": "Hand",
    "thigh": "Thigh", "calf": "Calf", "foot": "Foot", "ball": "Toe0",
}
MAPPING = {f"Bip01 {end}": start for start, end in BODY.items()}
for side in ("L", "R"):
    MAPPING.update({f"Bip01 {side} {end}": f"{start}_{side.lower()}" for start, end in LIMBS.items()})


ARM_CHAINS = {
    f"Bip01 {side} {bone}": f"Bip01 {side} {child}"
    for side in ("L", "R")
    for bone, child in (("UpperArm", "Forearm"), ("Forearm", "Hand"))
}


def body_axes(rig, left, right, hips, neck):
    def head(name):
        return rig.matrix_world @ rig.data.bones[name].head_local

    up = (head(neck) - head(hips)).normalized()
    left = (head(left) - head(right)).normalized()
    front = up.cross(left).normalized()
    left = front.cross(up).normalized()
    return Matrix((left, front, up)).transposed().to_quaternion()


def sample(scene, source, source_rate, start, end):
    frames = []
    for output in range(round((end - start) * 30 / source_rate) + 1):
        point = start + output * source_rate / 30
        scene.frame_set(math.floor(point), subframe=point % 1)
        frames.append({name: source.matrix_world @ source.pose.bones[name].matrix for name in MAPPING.values()})
    return frames


def bake(rig, source, frames, action, alignment, *, mapping=MAPPING, chains=ARM_CHAINS,
         pelvis="pelvis", thigh="thigh_l", stage_rotation=None, hip_anchor=None):
    rig.animation_data_clear()
    rig.animation_data_create().action = action
    source_rest = {name: (source.matrix_world @ source.data.bones[name].matrix_local).to_quaternion()
                   for name in mapping.values()}
    target_rest = {name: (rig.matrix_world @ rig.data.bones[name].matrix_local).to_quaternion()
                   for name in mapping}
    world_to_rig = rig.matrix_world.to_quaternion().inverted()
    first_hip = frames[0][pelvis].translation
    hip = rig.pose.bones["Bip01 Pelvis"]
    hip_rest = rig.matrix_world @ hip.bone.matrix_local
    # Runtime actions retain the source cadence. Hip displacement is scaled by thigh length.
    source_thigh = (source.matrix_world.to_3x3() @
                    (source.data.bones[thigh].tail_local - source.data.bones[thigh].head_local)).length
    target_thigh = (rig.matrix_world.to_3x3() @
                    (rig.data.bones["Bip01 L Thigh"].tail_local - rig.data.bones["Bip01 L Thigh"].head_local)).length
    ratio = target_thigh / source_thigh
    stage_rotation = stage_rotation or Matrix.Identity(3).to_quaternion()
    source_to_stage = stage_rotation @ alignment
    hip_anchor = hip_rest.translation if hip_anchor is None else hip_anchor
    previous = {}
    for number, frame in enumerate(frames, 1):
        posed = {}
        for bone in rig.pose.bones:
            rest = bone.bone.matrix_local
            parent = bone.parent
            if parent:
                matrix = posed[parent.name] @ parent.bone.matrix_local.inverted() @ rest
            else:
                matrix = rest.copy()
            if source_name := mapping.get(bone.name):
                delta = frame[source_name].to_quaternion() @ source_rest[source_name].inverted()
                world_rotation = source_to_stage @ delta @ alignment.inverted() @ target_rest[bone.name]
                rotation = world_to_rig @ world_rotation
                # Match the source shoulder-to-elbow and elbow-to-wrist directions
                # explicitly. A rest-pose delta alone carries the T/A-pose mismatch.
                if child_name := chains.get(bone.name):
                    child = rig.data.bones[child_name]
                    local_segment = rest.inverted() @ child.head_local
                    source_segment = frame[mapping[child_name]].translation - frame[source_name].translation
                    desired = world_to_rig @ source_to_stage @ source_segment
                    rotation = (rotation @ local_segment).rotation_difference(desired) @ rotation
                location = matrix.translation
                if bone == hip:
                    displacement = source_to_stage @ (frame[pelvis].translation - first_hip) * ratio
                    location = rig.matrix_world.inverted() @ (hip_anchor + displacement)
                matrix = Matrix.LocRotScale(location, rotation, Vector((1, 1, 1)))
                kwargs = {"parent_matrix": posed[parent.name], "parent_matrix_local": parent.bone.matrix_local} if parent else {}
                local = bone.bone.convert_local_to_pose(matrix, rest, invert=True, **kwargs)
                bone.rotation_mode = "QUATERNION"
                rotation = local.to_quaternion()
                if bone.name in previous:
                    rotation.make_compatible(previous[bone.name])
                previous[bone.name] = rotation.copy()
                bone.rotation_quaternion = rotation
                bone.keyframe_insert("rotation_quaternion", frame=number, group=bone.name)
                if bone == hip:
                    bone.location = local.translation
                    bone.keyframe_insert("location", frame=number, group=bone.name)
            posed[bone.name] = matrix
    channel = action.layers[0].strips[0].channelbag(rig.animation_data.action_slot)
    for curve in channel.fcurves:
        for key in curve.keyframe_points:
            key.interpolation = "LINEAR"
    return ratio


def main():
    root = Path(sys.argv[sys.argv.index("--") + 1]).resolve()
    original = root / "source-review/opengym3d/motions/cc0/mesh2motion/human-base-animations.glb"
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = 24
    bpy.ops.import_scene.gltf(filepath=str(original))
    (source,) = [obj for obj in scene.objects if obj.type == "ARMATURE"]
    action = bpy.data.actions["Walk"]
    start, end = action.frame_range
    for track in tuple(source.animation_data.nla_tracks):
        source.animation_data.nla_tracks.remove(track)
    source.animation_data.action = action
    source.animation_data.action_slot = action.slots[0]
    frames = sample(scene, source, 24, start, end)
    source_axes = body_axes(source, "thigh_l", "thigh_r", "pelvis", "neck_01")
    scene.render.fps = 30
    scene.frame_end = len(frames)
    registry = {"version": 1, "assets": {}}
    provenance = {"sourceSha256": digest(original), "sourceFrames": [start, end],
                  "sourceSamplingFps": 24, "bakeFps": 30, "keysPerMappedBone": len(frames), "targets": {}}
    for number in (1, 2):
        character_id = f"rocketbox-sports-male-{number:02}"
        action_id = f"{character_id}-walk"
        source_path = root / "library" / f"{character_id}.blend"
        with bpy.data.libraries.load(str(source_path), link=False) as (_, target):
            target.collections = [character_id]
        (collection,) = target.collections
        scene.collection.children.link(collection)
        (rig,) = [obj for obj in collection.objects if obj.type == "ARMATURE"]
        scene.frame_set(1)
        target_axes = body_axes(rig, "Bip01 L Thigh", "Bip01 R Thigh", "Bip01 Pelvis", "Bip01 Neck")
        resulting = bpy.data.actions.new(action_id)
        ratio = bake(rig, source, frames, resulting, target_axes @ source_axes.inverted())
        path = root / "library" / f"{action_id}.blend"
        bpy.data.libraries.write(str(path), {resulting}, fake_user=True, compress=True)
        registry["assets"][action_id] = {
            "kind": "action", "description": "Mesh2Motion Walk retargeted to Rocketbox for review",
            "location": str(path.relative_to(root)), "sha256": digest(path),
            "origin": "https://github.com/AssiamahS/opengym3d/tree/ea3a60130fdcfb3c4771e44d09f84ebab4ee9bae/motions/cc0/mesh2motion",
            "author": "Mesh2Motion and contributors", "license": "CC0 1.0 Universal",
            "licenseUrl": "https://creativecommons.org/publicdomain/zero/1.0/",
            "attribution": "Mesh2Motion Walk, distributed by OpenGym3D.",
            "version": "OpenGym3D ea3a60130fdcfb3c4771e44d09f84ebab4ee9bae",
            "redistribution": "CC0 source motion. Local review bake.",
            "permittedUses": ["test"], "action": resulting.name, "rig": character_id, "verifiedPhases": {},
        }
        foot_heights = []
        for frame in range(1, scene.frame_end + 1):
            scene.frame_set(frame)
            foot_heights.append([round((rig.matrix_world @ rig.pose.bones[name].head).z, 4)
                                 for name in ("Bip01 L Toe0", "Bip01 R Toe0")])
        provenance["targets"][character_id] = {"sha256": digest(path), "thighScale": ratio,
                                               "mappedBones": len(MAPPING), "toeJointZByFrame": foot_heights}
    for name, data in (("walk-registry.json", registry), ("walk-retarget.json", provenance)):
        (root / name).write_text(json.dumps(data, indent=2) + "\n")


if __name__ == "__main__":
    main()
