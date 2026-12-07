"""Rank candidate handle centers using six poses of the saved curl scene."""
import math

import bpy
from mathutils import Vector

scene = bpy.context.scene
mesh = next(obj for obj in scene.objects if obj.type == "MESH" and any(
    mod.type == "ARMATURE" for mod in obj.modifiers
))
rig = next(obj for obj in scene.objects if obj.type == "ARMATURE")
grip = bpy.data.objects["Grip center"]
for modifier in mesh.modifiers:
    modifier.show_viewport = modifier.type == "ARMATURE"

group_names = {group.index: group.name for group in mesh.vertex_groups}
indices = []
for vertex in mesh.data.vertices:
    groups = {group_names[g.group] for g in vertex.groups if g.weight > .35}
    if "body" in groups and any(
        name.endswith("_l") and name.startswith(("hand","middle","ring","pinky","index","thumb"))
        for name in groups
    ):
        indices.append(vertex.index)

poses = []
for frame in (1, 25, 45, 58, 74, 109):
    scene.frame_set(frame)
    evaluated = mesh.evaluated_get(bpy.context.evaluated_depsgraph_get())
    wrist = rig.pose.bones["hand_l"].head
    elbow = rig.pose.bones["lowerarm_l"].head
    forward = (wrist - elbow).normalized()
    span = grip.rotation_euler.to_matrix() @ Vector((1, 0, 0))
    palm = span.cross(forward).normalized()
    projections = []
    for index in indices:
        relative = evaluated.data.vertices[index].co - wrist
        if abs(relative.dot(span)) < .075:
            projections.append((relative.dot(forward), relative.dot(palm)))
    poses.append(projections)

ranked = []
for forward_mm in range(65, 141, 2):
    for palm_mm in range(25, 85, 2):
        d = forward_mm / 1000
        h = palm_mm / 1000
        radii = [[math.hypot(u-d, v-h) for u, v in pose] for pose in poses]
        inner = [sum(r < .011 for r in pose) for pose in radii]
        near = [sum(.012 <= r < .019 for r in pose) for pose in radii]
        minima = [min(pose) for pose in radii]
        score = (sum(inner)*4 + max(inner)*6 + sum(max(0, 12-n) for n in near)*.5
                 + sum(abs(r-.012) for r in minima)*1300)
        ranked.append((round(score, 3), d, h, inner, near, [round(r, 4) for r in minima]))
print(*sorted(ranked)[:20], sep="\n")
