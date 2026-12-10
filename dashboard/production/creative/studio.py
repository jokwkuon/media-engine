"""Editable Cycles stages and reproducible FK movement loops for the V2.1 films."""

import argparse
import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Quaternion, Vector


def material(name, rgb, roughness=0.45, metallic=0):
    item = bpy.data.materials.new(name)
    item.diffuse_color = (*rgb, 1)
    item.use_nodes = True
    surface = item.node_tree.nodes.get("Principled BSDF")
    surface.inputs["Base Color"].default_value = (*rgb, 1)
    surface.inputs["Roughness"].default_value = roughness
    surface.inputs["Metallic"].default_value = metallic
    return item


def point_at(obj, target):
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat("-Z", "Y").to_euler()


def camera(location, target, lens):
    bpy.ops.object.camera_add(location=location)
    result = bpy.context.object
    result.data.lens = lens
    point_at(result, target)
    bpy.context.scene.camera = result
    return result


def lamp(name, location, target, power, color, size):
    bpy.ops.object.light_add(type="AREA", location=location)
    item = bpy.context.object
    item.name = name
    item.data.energy = power
    item.data.color = color
    item.data.shape = "DISK"
    item.data.size = size
    point_at(item, target)


def box(name, pos, size, surface, bevel=0.02):
    bpy.ops.mesh.primitive_cube_add(size=1, location=pos)
    item = bpy.context.object
    item.name = name
    item.dimensions = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    item.data.materials.append(surface)
    edge = item.modifiers.new("Rounded edges", "BEVEL")
    edge.width = bevel
    edge.segments = 3
    item.modifiers.new("Corner normals", "WEIGHTED_NORMAL")
    return item


def cylinder(name, pos, radius, depth, surface, sides=64):
    bpy.ops.mesh.primitive_cylinder_add(vertices=sides, radius=radius, depth=depth,
                                       location=pos, rotation=(0, math.pi / 2, 0))
    item = bpy.context.object
    item.name = name
    item.data.materials.append(surface)
    edge = item.modifiers.new("Turned edge", "BEVEL")
    edge.width = 0.007
    edge.segments = 3
    item.modifiers.new("Corner normals", "WEIGHTED_NORMAL")
    return item


def rotate(bone, axis, angle, frame):
    local_axis = bone.bone.matrix_local.to_3x3().inverted() @ Vector(axis)
    bone.rotation_mode = "QUATERNION"
    bone.rotation_quaternion = Quaternion(local_axis, math.radians(angle))
    bone.keyframe_insert(data_path="rotation_quaternion", frame=frame, group=bone.name)


def body_stage(kind):
    human = next(item for item in bpy.context.scene.objects if item.type == "MESH")
    rig = next(item for item in bpy.context.scene.objects if item.type == "ARMATURE")
    mobility = kind == "neck"
    cream = material("Warm ceramic" if mobility else "Cool porcelain",
                     (0.69, 0.42, 0.25) if mobility else (0.34, 0.56, 0.70), roughness=0.34)
    cloth = material("Clay training wear" if mobility else "Midnight training wear",
                     (0.19, 0.06, 0.035) if mobility else (0.023, 0.052, 0.087), roughness=0.81)
    human.data.materials.clear()
    human.data.materials.append(cream)
    suit_mask = human.data.attributes.new("suit_mask", "FLOAT", "POINT")
    for vertex, field in zip(human.data.vertices, suit_mask.data):
        point = human.matrix_world @ vertex.co
        boundary = min(point.z - 0.66, 1.24 - point.z, 0.198 - abs(point.x))
        field.value = max(0, min(1, (boundary + 0.018) / 0.036))
    nodes = cream.node_tree.nodes
    attr = nodes.new("ShaderNodeAttribute")
    attr.attribute_name = suit_mask.name
    mix = nodes.new("ShaderNodeMixRGB")
    mix.inputs[1].default_value = cream.diffuse_color
    mix.inputs[2].default_value = cloth.diffuse_color
    cream.node_tree.links.new(attr.outputs["Fac"], mix.inputs[0])
    cream.node_tree.links.new(mix.outputs["Color"], nodes.get("Principled BSDF").inputs["Base Color"])
    for polygon in human.data.polygons:
        polygon.material_index = 0
    floor = material("Warm terracotta stage" if mobility else "Blue stage",
                     (0.28, 0.115, 0.065) if mobility else (0.025, 0.052, 0.095), 0.82)
    box("Studio sweep", (0, 0, -0.05), (45, 45, 0.1), floor)
    if mobility:
        camera((0.21, -3.55, 1.48), (0, -0.04, 1.32), 73)
    else:
        camera((0.22, -4.85, 1.75), (0, 0, 0.79), 59)
    bpy.context.scene.camera.data.clip_end = 90
    lamp("Large softbox", (-2.6, -3.0, 4), (0, 0, 1), 570, (1, 0.84, 0.68), 2.9)
    lamp("Window fill", (3.3, -2.1, 2.5), (0, 0, 1), 480, (0.57, 0.75, 1), 2.5)
    lamp("Rim", (1, 2.4, 3), (0, 0, 1), 480, (1, 0.71, 0.48), 2)
    bones = rig.pose.bones
    for side in ("l", "r"):
        arm, forearm = (bones[name + "_" + side] for name in ("upperarm", "lowerarm"))
        upper = arm.bone.tail_local - arm.bone.head_local
        lower = forearm.bone.tail_local - forearm.bone.head_local
        adjustment = lower.rotation_difference(upper)
        rotate(forearm, adjustment.axis, math.degrees(adjustment.angle) * 0.62, 1)
    for frame in range(1, 122):
        phase = 2 * math.pi * (frame - 1) / 120
        angle = 37 - 77 * (1 + math.cos(phase)) / 2
        if mobility:
            angle = -40
            rotate(bones["neck_01"], (0, 1, 0), 8 * math.sin(phase), frame)
            rotate(bones["head"], (0, 1, 0), 5 * math.sin(phase), frame)
        rotate(bones["upperarm_l"], (0, -1, 0), angle, frame)
        rotate(bones["upperarm_r"], (0, 1, 0), angle, frame)
    angles = []
    stance = []
    for frame in range(1, 122):
        bpy.context.scene.frame_set(frame)
        upright = Vector((0, 0, 1)) if mobility else Vector((0, 0, -1))
        bone = bones["head" if mobility else "upperarm_l"]
        angles.append(math.degrees(upright.angle(bone.tail - bone.head)))
        stance.append([list(bones[name].head) for name in ("foot_l", "foot_r")])
    fixed_feet = all((Vector(frame[i]) - Vector(stance[0][i])).length < 1e-5
                     for frame in stance for i in range(2))
    return {
        "exercise": "gentle alternating lateral neck tilt" if mobility else "unloaded shoulder abduction",
        "frames": 120, "fps": 30, "segmentAngleMinDegrees": min(angles),
        "segmentAngleMaxDegrees": max(angles),
        "loopAngleSeamDegrees": abs(angles[0] - angles[-1]),
        "staticFootBones": fixed_feet, "equipment": None,
        "review": "FK geometry checks. Foot surface contact, deformation and movement cues require visual and specialist review."
    }


def gym_stage():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    black = material("Rubber", (0.019, 0.024, 0.023), roughness=0.79)
    copper = material("Oxidized copper", (0.38, 0.125, 0.043), 0.32, 0.68)
    steel = material("Gunmetal", (0.072, 0.092, 0.095), 0.34, 0.76)
    paper = material("Warm card stock", (0.76, 0.58, 0.34), 0.83)
    floor = material("Gym tile", (0.041, 0.034, 0.038), 0.84)
    box("Gym floor", (0, 0, -0.055), (15, 15, 0.1), floor)
    box("Back wall", (0, 2, 2.5), (12, 0.12, 5), black)
    for x in (-3, -2, -1, 0, 1, 2, 3):
        box("Wall panel seam", (x, 1.93, 2.5), (0.025, 0.02, 5), steel)
    box("Flat bench pad", (0, 0, 0.48), (1.55, 0.48, 0.11), black, 0.045)
    for x in (-0.61, 0.61):
        box("Bench upright", (x, 0, 0.24), (0.09, 0.10, 0.48), steel)
        box("Bench foot", (x, 0, 0.045), (0.13, 0.61, 0.09), steel)
    def reveal(item, at):
        item.hide_render = True
        item.keyframe_insert(data_path="hide_render", frame=at - 1)
        item.hide_render = False
        item.keyframe_insert(data_path="hide_render", frame=at)

    for index, (y, x) in enumerate([(-0.58, -0.44), (-0.70, 0.40)]):
        parts = [cylinder("Knurled grip", (x, y, 0.12), 0.033, 0.38, steel)]
        for side in (-1, 1):
            parts.append(cylinder("Hex dumbbell head", (x + side * 0.17, y, 0.12), 0.135, 0.105, black, 6))
            parts.append(cylinder("Copper end cap", (x + side * 0.229, y, 0.12), 0.075, 0.016, copper))
        if index == 1:
            for part in parts:
                reveal(part, 3)
    card = box("Folded note", (-0.10, -0.02, 0.544), (0.22, 0.14, 0.009), paper, 0.004)
    card.rotation_euler.z = 0.15
    bpy.ops.object.text_add(location=(-0.169, -0.036, 0.550))
    text = bpy.context.object
    text.name = "Handwritten invitation"
    text.rotation_euler.z = 0.15
    text.data.body = "6:00?"
    text.data.size = 0.039
    text.data.materials.append(black)
    reveal(card, 2)
    reveal(text, 2)
    lamp("Amber overhead", (-1.8, -0.4, 2.8), (0, 0, 0), 340, (1, 0.57, 0.29), 1.05)
    lamp("Blue doorway", (1.3, 1.2, 2.4), (0, -0.2, 0.2), 440, (0.35, 0.56, 1), 1.35)
    lamp("Note bounce", (0.4, -1.3, 2), (0, 0, 0.5), 70, (1, 0.87, 0.67), 1.5)
    cam = camera((2.8, -4.1, 2.1), (0, -0.23, 0.35), 57)
    shots = [
        ((2.8, -4.1, 2.1), (0, -0.23, 0.36), 57),
        ((0.19, -0.62, 1.52), (-0.10, -0.02, 0.53), 75),
        ((-2.0, -3.15, 1.35), (0, -0.52, 0.25), 66),
    ]
    for frame, (position, target, lens) in enumerate(shots, 1):
        cam.location = position
        point_at(cam, target)
        cam.data.lens = lens
        cam.keyframe_insert(data_path="location", frame=frame)
        cam.keyframe_insert(data_path="rotation_euler", frame=frame)
        cam.data.keyframe_insert(data_path="lens", frame=frame)


def configure(scene, kind, device, samples):
    scene.render.engine = "CYCLES"
    if device != "CPU":
        preferences = bpy.context.preferences.addons["cycles"].preferences
        preferences.compute_device_type = device
        preferences.refresh_devices()
        devices = [item for item in preferences.devices if item.type == device]
        if not devices:
            raise RuntimeError(f"No Cycles {device} device")
        for item in preferences.devices:
            item.use = item in devices
        scene.cycles.device = "GPU"
        print("Cycles devices:", [item.name for item in devices], flush=True)
    scene.cycles.samples = samples
    scene.render.use_persistent_data = True
    scene.cycles.use_denoising = kind == "gym"
    if device != "CPU" and scene.cycles.use_denoising:
        scene.cycles.denoiser = "OPTIX"
        scene.cycles.denoising_use_gpu = True
    if kind != "gym":
        scene.cycles.max_bounces = 3
        scene.cycles.diffuse_bounces = 2
    if not scene.world:
        scene.world = bpy.data.worlds.new("Stage ambient")
    scene.world.use_nodes = True
    scene.world.node_tree.nodes.get("Background").inputs["Strength"].default_value = 0.18
    scene.render.resolution_x, scene.render.resolution_y = (1080, 1920) if kind == "gym" else (720, 960)
    scene.render.resolution_percentage = 100
    scene.render.fps = 30
    scene.render.image_settings.file_format = "PNG"
    scene.frame_end = 3 if kind == "gym" else 120


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("kind", choices=["gym", "shoulder", "neck"])
    parser.add_argument("output", type=Path)
    parser.add_argument("--device", choices=["CPU", "CUDA", "OPTIX"], default="CPU")
    parser.add_argument("--samples", type=int, default=12)
    parser.add_argument("--start", type=int, default=1)
    parser.add_argument("--end", type=int)
    parser.add_argument("--preview", action="store_true")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    output = args.output.resolve()
    output.mkdir(parents=True, exist_ok=True)
    if args.kind == "gym":
        gym_stage()
    else:
        report = body_stage(args.kind)
        (output / "movement.json").write_text(json.dumps(report, indent=2) + "\n")
    scene = bpy.context.scene
    configure(scene, args.kind, args.device, args.samples)
    scene.frame_set(1)
    scene.render.filepath = str(output / "frame-")
    bpy.ops.wm.save_as_mainfile(filepath=str(output / (args.kind + ".blend")))
    if args.preview:
        scene.frame_set(2 if args.kind == "gym" else 31)
        scene.render.filepath = str(output / "preview.png")
        bpy.ops.render.render(write_still=True)
    else:
        end = args.end if args.end is not None else scene.frame_end
        if not 1 <= args.start <= end <= scene.frame_end:
            parser.error("Start and end must be within the render frame range")
        scene.frame_start = args.start
        scene.frame_end = end
        bpy.ops.render.render(animation=True)


if __name__ == "__main__":
    main()
