"""Measure the authored movement and sole positions in an existing Blender stage."""

import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector


def angle(bone, reference):
    return math.degrees(reference.angle(bone.tail - bone.head))


def floor_samples(human):
    evaluated = human.evaluated_get(bpy.context.evaluated_depsgraph_get())
    mesh = evaluated.to_mesh()
    try:
        vertices = [evaluated.matrix_world @ item.co for item in mesh.vertices]
        return [min(item.z for item in vertices if item.x * side > 0.05) for side in (-1, 1)]
    finally:
        evaluated.to_mesh_clear()


def validate(kind):
    scene = bpy.context.scene
    rig = next(item for item in scene.objects if item.type == "ARMATURE")
    human = next(item for item in scene.objects if item.parent == rig and item.type == "MESH")
    down = Vector((0, 0, -1))
    motion, floor, asymmetry, feet = [], [], [], []
    for frame in range(1, 122):
        scene.frame_set(frame)
        bones = rig.pose.bones
        if kind == "neck":
            head = bones["head"].tail - bones["head"].head
            motion.append(math.degrees(math.atan2(head.x, head.z)))
        else:
            left, right = (angle(bones["upperarm_" + side], down) for side in ("l", "r"))
            motion.append(left)
            asymmetry.append(abs(left - right))
        feet.append([rig.matrix_world @ bones["foot_" + side].head for side in ("l", "r")])
        if frame % 15 == 1:
            floor.extend(floor_samples(human))
    seam = abs(motion[0] - motion[-1])
    displacement = max((point - reference).length for pair in feet for point, reference in zip(pair, feet[0]))
    expected = (
        min(motion) <= -9 and max(motion) >= 9 and abs(motion[0]) < 1
        if kind == "neck" else min(motion) < 8 and 70 <= max(motion) <= 90 and max(asymmetry) < 1
    )
    return {
        "movement": kind, "framesChecked": 121, "framesPerLoop": 120, "fps": scene.render.fps,
        "angleMinDegrees": min(motion), "angleMaxDegrees": max(motion),
        "peakFrame": motion.index(max(motion)) + 1, "troughFrame": motion.index(min(motion)) + 1,
        "maxFrameStepDegrees": max(abs(a - b) for a, b in zip(motion, motion[1:])),
        "seamDegrees": seam, "maxLeftRightUpperArmDifferenceDegrees": max(asymmetry, default=None),
        "footBoneDisplacementMeters": displacement, "sampledSoleMinMeters": min(floor),
        "sampledSoleMaxMeters": max(floor),
        "rangeAndContinuityPass": expected and seam < 0.01 and displacement < 0.001,
        "sampledFloorContactWithin1Cm": all(abs(height) < 0.01 for height in floor),
        "equipment": "none",
        "specialistReview": "required"
    }


if __name__ == "__main__":
    kind, output = sys.argv[sys.argv.index("--") + 1:]
    if kind not in {"shoulder", "neck"}:
        raise ValueError("Choose shoulder or neck")
    Path(output).write_text(json.dumps(validate(kind), indent=2) + "\n")
