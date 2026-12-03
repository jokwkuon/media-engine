"""Measure the saved approval animation and sampled mesh-to-equipment distances."""
import json
import math
import statistics
import sys
from pathlib import Path

import bpy
from mathutils import Vector
from bpy_extras.object_utils import world_to_camera_view

scene = bpy.context.scene
mesh = next(o for o in scene.objects if o.type == "MESH" and any(m.type=="ARMATURE" for m in o.modifiers))
rig = next(o for o in scene.objects if o.type == "ARMATURE")
grip = bpy.data.objects.get("Grip center")
for modifier in mesh.modifiers:
    if modifier.type != "ARMATURE":
        modifier.show_viewport = False

groups = {g.index:g.name for g in mesh.vertex_groups}
left_hand = []
left_toe = []
left_fingers = []
for vertex in mesh.data.vertices:
    names = {groups[g.group] for g in vertex.groups if g.weight > .4}
    if "body" not in names:
        continue
    if "hand_l" in names:
        left_hand.append(vertex.index)
    if "ball_l" in names:
        left_toe.append(vertex.index)
    if any(name.endswith("_l") and name.startswith(("index","middle","ring","pinky","thumb")) for name in names):
        left_fingers.append(vertex.index)

samples = {}
series = {}
critical = {1, 12, 35, 43, 44, 45, 46, 47, 48, 49, 75, 79, 94, 100, 104, 105, 106, 107, 108, 109, 110, 120}
for frame in range(1,121):
    scene.frame_set(frame)
    points = {}
    for name in ("upperarm_l","lowerarm_l","hand_l","clavicle_l","foot_l","ball_l","pelvis"):
        bone = rig.pose.bones[name]
        points[name] = bone.head.copy()
        series.setdefault(name,[]).append(bone.matrix.to_quaternion())
    arm = points["upperarm_l"]-points["lowerarm_l"]
    forearm = points["hand_l"]-points["lowerarm_l"]
    row = {
        "frame":frame,"upper_m":arm.length,"lower_m":forearm.length,
        "elbow_flex_deg":180-math.degrees(arm.angle(forearm)),
        "wrist":list(points["hand_l"]),"toe_joint":list(points["ball_l"]),
    }
    if frame in critical:
        evaluated = mesh.evaluated_get(bpy.context.evaluated_depsgraph_get())
        coords = [evaluated.matrix_world @ v.co for v in evaluated.data.vertices]
        row["palm_min_z_m"] = min(coords[i].z for i in left_hand)
        row["finger_min_z_m"] = min(coords[i].z for i in left_fingers)
        row["toe_min_z_m"] = min(coords[i].z for i in left_toe)
        if grip:
            inverse = grip.matrix_world.inverted()
            grip_points = [inverse @ coords[i] for i in left_fingers+left_hand]
            radial = [math.hypot(v.y,v.z) for v in grip_points if abs(v.x) < .07]
            row["closest_grip_mesh_vertex_m"] = min(radial) if radial else None
            row["grip_vertex_inside_12mm_handle"] = sum(v < .012 for v in radial)
        for name in ("lowerarm_l","hand_l","upperarm_l","ball_l"):
            screen = world_to_camera_view(scene,scene.camera,points[name])
            row[name+"_screen"] = [screen.x,1-screen.y]
    samples[frame] = row

def extent(key):
    values = [x[key] for x in samples.values()]
    return [min(values),max(values)]

def angle_between(a,b):
    return math.degrees(2*math.acos(min(1,abs(a.dot(b)))))

def steps(key):
    return [angle_between(a,b) for a,b in zip(series[key],series[key][1:])]

path = Path(sys.argv[sys.argv.index("--")+1])
path.write_text(json.dumps({
    "bones_world_m": {key:extent(key) for key in ("upper_m","lower_m","elbow_flex_deg")},
    "left_wrist_drift_from_first_m":max((Vector(r["wrist"])-Vector(samples[1]["wrist"])).length for r in samples.values()),
    "left_toe_joint_drift_from_first_m":max((Vector(r["toe_joint"])-Vector(samples[1]["toe_joint"])).length for r in samples.values()),
    "max_angular_step_deg_per_frame":{key:max(steps(key)) for key in series},
    "median_angular_step_deg_per_frame":{key:statistics.median(steps(key)) for key in series},
    "critical_samples":[samples[i] for i in sorted(critical)]
},indent=2)+"\n")
