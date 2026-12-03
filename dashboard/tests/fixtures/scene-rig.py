"""Authored mechanical fixture for Blender assembly tests."""
import sys
from pathlib import Path

import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def group(name):
    collection = bpy.data.collections.new(name)
    scene.collection.children.link(collection)
    return collection


def move(obj, destination):
    for collection in tuple(obj.users_collection):
        collection.objects.unlink(obj)
    destination.objects.link(obj)


def cube(destination, position, size, color):
    bpy.ops.mesh.primitive_cube_add(size=1, location=position)
    obj = bpy.context.object
    obj.scale = size
    material = bpy.data.materials.new("Fixture surface")
    material.diffuse_color = (*color, 1)
    material.use_nodes = True
    material.node_tree.nodes.get("Principled BSDF").inputs["Base Color"].default_value = (*color, 1)
    obj.data.materials.append(material)
    move(obj, destination)
    return obj


environment = group("Environment")
cube(environment, (0, 0, -0.15), (6, 6, 0.3), (0.12, 0.2, 0.3))
lighting = group("Lighting")
data = bpy.data.lights.new("Softbox", "AREA")
data.energy, data.shape, data.size = 750, "DISK", 5
key = bpy.data.objects.new("Softbox", data)
lighting.objects.link(key)
key.location = (0, -1, 4)

actors = group("Fixture")
armature = bpy.data.armatures.new("Fixture rig")
rig = bpy.data.objects.new("FixtureRig", armature)
actors.objects.link(rig)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode="EDIT")
bone = armature.edit_bones.new("Lever")
bone.head = (0, 0, 0.3)
bone.tail = (0, 0, 1.2)
bpy.ops.object.mode_set(mode="OBJECT")
cube(actors, (0, 0, 0.15), (0.5, 0.5, 0.3), (0.12, 0.6, 0.45)).parent = rig
lever = cube(actors, (0, 0, -0.45), (0.12, 0.9, 0.15), (0.3, 0.7, 0.8))
lever.parent = rig
lever.parent_type = "BONE"
lever.parent_bone = "Lever"
control = rig.pose.bones["Lever"]
control.rotation_mode = "XYZ"
for name, endpoint in (("Swing", 0.7), ("Hold", 0.0)):
    rig.animation_data_clear()
    for frame, angle in ((1, 0.0), (7, endpoint), (15, 0.0)):
        control.rotation_euler.x = angle
        control.keyframe_insert("rotation_euler", frame=frame)
    action = rig.animation_data.action
    action.name = name
    action.use_fake_user = True
rig.animation_data_clear()
prop = group("Counterweight")
cube(prop, (0, 0, 0), (0.24, 0.24, 0.24), (0.9, 0.45, 0.04))
bpy.ops.wm.save_as_mainfile(filepath=str(Path(sys.argv[-1]).resolve()))
