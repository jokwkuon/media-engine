"""Measure evaluated mesh and equipment geometry on each frame of a saved review shot."""
import json
import math
import sys
from pathlib import Path

import bpy
from mathutils.bvhtree import BVHTree


def mesh_tree(vertices, polygons):
    return BVHTree.FromPolygons(vertices, polygons)


def instance_geometry(obj, depsgraph):
    vertices, polygons = [], []
    for item in depsgraph.object_instances:
        if not item.is_instance or not item.parent or item.parent.original != obj or item.object.type != "MESH":
            continue
        mesh = item.object.data
        offset = len(vertices)
        vertices.extend(item.matrix_world @ v.co for v in mesh.vertices)
        polygons.extend([offset + index for index in face.vertices] for face in mesh.polygons)
    if not polygons:
        raise ValueError(f"No evaluated geometry for {obj.name}")
    return vertices, polygons


def shaft_radius(bar, depsgraph):
    vertices, polygons = instance_geometry(bar, depsgraph)
    inverse = bar.evaluated_get(depsgraph).matrix_world.inverted()
    local = [inverse @ v for v in vertices]
    section = []
    for polygon in polygons:
        for a, b in zip(polygon, polygon[1:] + polygon[:1]):
            p, q = local[a], local[b]
            if p.x * q.x < 0:
                point = p.lerp(q, -p.x / (q.x - p.x))
                section.append(math.hypot(point.y, point.z))
    return max(section)


def regions(body):
    parts = {name: [] for name in ("leftSole", "rightSole", "hips", "upperBack", "head",
                                    "leftHand", "rightHand", "chest")}
    hand_groups = {
        label: {group.index for group in body.vertex_groups
                if group.name.startswith((f"Bip01 {side} Hand", f"Bip01 {side} Finger"))}
        for side, label in (("L", "left"), ("R", "right"))
    }
    for vertex in body.data.vertices:
        x, y, z = body.matrix_world @ vertex.co
        if z < 0.035:
            parts["leftSole" if x > 0 else "rightSole"].append(vertex.index)
        if y > 0.035 and abs(x) < 0.14:
            if 0.85 < z < 1.0:
                parts["hips"].append(vertex.index)
            if 1.25 < z < 1.5:
                parts["upperBack"].append(vertex.index)
            if z > 1.58:
                parts["head"].append(vertex.index)
        if y < -0.055 and abs(x) < 0.16 and 1.16 < z < 1.47:
            parts["chest"].append(vertex.index)
        for label, groups in hand_groups.items():
            if sum(item.weight for item in vertex.groups if item.group in groups) > 0.5:
                parts[label + "Hand"].append(vertex.index)
    if any(not points for points in parts.values()):
        raise ValueError("Missing body mesh sample region")
    return parts


def main():
    output = Path(sys.argv[sys.argv.index("--") + 1])
    scene = bpy.context.scene
    rig = next(obj for obj in scene.objects if obj.type == "ARMATURE")
    body = next(obj for obj in scene.objects if obj.type == "MESH" and obj.name.startswith(("m021_", "m301_")))
    rack, bar = (scene.objects[key] for key in ("rack", "bar"))
    shirt = next(obj for obj in scene.objects if obj.name.startswith("Training jersey shell"))
    parts = regions(body)
    scene.frame_set(1)
    depsgraph = bpy.context.evaluated_depsgraph_get()
    rack_tree = mesh_tree(*instance_geometry(rack, depsgraph))
    pad = max(v.z for v in instance_geometry(scene.objects["bench"], depsgraph)[0])
    radius = shaft_radius(bar, depsgraph)
    faces = [list(face.vertices) for face in body.data.polygons]
    hand_polygons = {}
    for label in ("left", "right"):
        ids = set(parts[label + "Hand"])
        hand_polygons[label] = {i for i, face in enumerate(faces) if len(ids.intersection(face)) >= 2}
    rows = []
    for frame in range(1, scene.frame_end + 1):
        scene.frame_set(frame)
        depsgraph = bpy.context.evaluated_depsgraph_get()
        mesh = body.evaluated_get(depsgraph)
        positions = [mesh.matrix_world @ vertex.co for vertex in mesh.data.vertices]
        def points(name):
            return [positions[index] for index in parts[name]]

        bar_obj = bar.evaluated_get(depsgraph)
        to_bar = bar_obj.matrix_world.inverted()
        bar_tree = mesh_tree(*instance_geometry(bar, depsgraph))
        row = {
            "frame": frame,
            "barCenter": list(bar_obj.matrix_world.translation),
            "barRackTriangleIntersections": len(bar_tree.overlap(rack_tree)),
            "soleMinZMeters": [min(point.z for point in points(name)) for name in ("leftSole", "rightSole")],
            "supportMinDeltaMeters": {name: min(point.z for point in points(name)) - pad
                                      for name in ("hips", "upperBack", "head")},
            "verticalShaftToChestMeters": bar_obj.matrix_world.translation.z - radius - max(p.z for p in points("chest")),
            "wristTargetErrorMeters": {},
            "nearestHandVertexToShaftSkinMeters": {},
        }
        for side, label in (("L", "left"), ("R", "right")):
            target = scene.objects[f"bar-{label}-grip"].evaluated_get(depsgraph)
            wrist = rig.matrix_world @ rig.pose.bones[f"Bip01 {side} Hand"].head
            row["wristTargetErrorMeters"][label] = (wrist - target.matrix_world.translation).length
            vertices = [to_bar @ point for point in points(label + "Hand")]
            row["nearestHandVertexToShaftSkinMeters"][label] = min(
                abs(math.hypot(p.y, p.z) - radius) for p in vertices)
        body_tree = mesh_tree(positions, faces)
        crossed_faces = [face for _, face in bar_tree.overlap(body_tree)]
        row["barHandTriangleIntersections"] = {
            label: sum(face in ids for face in crossed_faces) for label, ids in hand_polygons.items()
        }
        row["barOtherBodyTriangleIntersections"] = len(crossed_faces) - sum(
            row["barHandTriangleIntersections"].values())
        row["soleCenterXYMeters"] = [
            [sum(p[axis] for p in points(name)) / len(parts[name]) for axis in (0, 1)]
            for name in ("leftSole", "rightSole")]

        evaluated_shirt = shirt.evaluated_get(depsgraph)
        cloth_points = [evaluated_shirt.matrix_world @ v.co for v in evaluated_shirt.data.vertices]
        cloth_tree = mesh_tree(cloth_points, [list(face.vertices) for face in evaluated_shirt.data.polygons])
        row["shirtBodyTriangleIntersections"] = len(cloth_tree.overlap(body_tree))
        rows.append(row)
    output.write_text(json.dumps({
        "fps": scene.render.fps, "shaftRadiusMeters": radius, "padTopMeters": pad, "frames": rows,
        "limitations": "Sampled sole, back and hand vertices are geometric proxies. Pad deltas use the nominal top plane. Chest distance is a vertical envelope. BVH triangle tests do not establish containment, pressure, grasp, or dynamics.",
    }, indent=2) + "\n")


if __name__ == "__main__":
    main()
