"""Build editable approval shots and render only stills or bounded motion tests."""
import argparse
import csv
import math
import sys
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from studio import box, cylinder, lamp, material, point_at

parser = argparse.ArgumentParser()
parser.add_argument("shot", choices=["daily", "science", "ink", "sculpture", "load"])
parser.add_argument("output", type=Path)
parser.add_argument("--motion", action="store_true")
parser.add_argument("--scene-only", action="store_true")
parser.add_argument("--extended-top", action="store_true")
args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
if args.motion and args.shot not in {"daily", "science", "load"}:
    parser.error("Only approval exercise studies have timelines.")

out = args.output.resolve() / args.shot
out.mkdir(parents=True, exist_ok=True)
scene = bpy.context.scene
human = next(o for o in scene.objects if o.type == "MESH")
rig = next(o for o in scene.objects if o.type == "ARMATURE")
rig.animation_data_clear()
bones = rig.pose.bones
rest = {b.name: b.matrix_local.copy() for b in rig.data.bones}
for bone in bones:
    bone.rotation_mode = "QUATERNION"
    bone.matrix_basis.identity()
    for constraint in list(bone.constraints):
        bone.constraints.remove(constraint)
for mod in human.modifiers:
    if mod.type == "ARMATURE":
        mod.use_deform_preserve_volume = True

def p(name):
    return rest[name].translation

def place(name, rotation, origin):
    matrix = rotation.to_matrix().to_4x4() @ rest[name]
    matrix.translation = origin
    bones[name].matrix = matrix
    bpy.context.view_layer.update()

def basis(forward, across):
    along = forward.normalized()
    across = (across - along * along.dot(across)).normalized()
    return Matrix((along, across, along.cross(across))).transposed()

def turn(name, child, start, end, across=None, reference=None):
    direction = p(child) - p(name)
    if across is None:
        rotation = direction.rotation_difference(end-start)
    else:
        rotation = (basis(end-start, across) @ basis(direction, reference).transposed()).to_quaternion()
    place(name, rotation, start)

def joint(start, end, a, b, pole):
    axis = (end-start).normalized()
    distance = (end-start).length
    along = (a*a + distance*distance - b*b) / (2*distance)
    away = (pole - axis * axis.dot(pole)).normalized()
    return start + axis*along + away*math.sqrt(max(0, a*a-along*along))

def hand_rotation(side, direction, span):
    start = p("hand_"+side)
    across = p("index_01_"+side) - p("pinky_01_"+side)
    forward = p("middle_01_"+side) - start
    return (basis(direction, span) @ basis(forward, across).transposed()).to_quaternion()

def finger_pose(side, direction, down, grip):
    bends = (.13, .07, .04) if not grip else (.74, 1.92, 2.70)
    for label in ("index", "middle", "ring", "pinky"):
        for i, angle in enumerate(bends, 1):
            name = f"{label}_{i:02d}_{side}"
            bone = bones[name]
            destination = direction*math.cos(angle) + down*math.sin(angle)
            aim_finger(bone, destination)
    if not grip and args.shot in {"daily", "ink"}:
        for i in range(1,4):
            thumb = bones[f"thumb_{i:02d}_{side}"]
            direction = thumb.tail - thumb.head
            direction.z = .002
            aim_finger(thumb, direction)

def aim_finger(bone, destination):
    matrix = bone.matrix.copy()
    origin = matrix.translation.copy()
    rotation = (bone.tail-bone.head).rotation_difference(destination)
    matrix = rotation.to_matrix().to_4x4() @ matrix
    matrix.translation = origin
    bone.matrix = matrix
    bpy.context.view_layer.update()

def key():
    for bone in bones:
        bone.keyframe_insert("location", group=bone.name)
        bone.keyframe_insert("rotation_quaternion", group=bone.name)

def pushup(depth):
    rx = lambda angle: Matrix.Rotation(angle, 3, "X").to_quaternion()
    angle = math.pi/2 - (.264 - .134*depth)
    rotation = rx(angle)
    wrist_y = -.55
    root = Vector((0, .68, .135)) - rotation @ (p("foot_l")-p("pelvis"))
    root.x = 0
    root.y -= .035*depth
    place("pelvis", rotation, root)
    if args.extended_top:
        collar = bones["clavicle_l"].head.copy()
        correction = Matrix.Rotation(.04 - .09*depth, 3, "Z").to_quaternion()
        shoulder = collar + correction @ rotation @ (p("upperarm_l") - p("clavicle_l"))
        wrist = Vector((.226, wrist_y, .024))
        reach = shoulder - wrist
        upper = (p("lowerarm_l") - p("upperarm_l")).length
        lower = (p("hand_l") - p("lowerarm_l")).length
        top_reach = math.sqrt(upper**2 + lower**2 + 2*upper*lower*math.cos(math.radians(5)))
        top_rise = math.sqrt(top_reach**2 - reach.x**2 - reach.y**2) - reach.z
        root.z += top_rise * (1-depth)**2
        place("pelvis", rotation, root)
    place("neck_01", rx(angle-.07), bones["neck_01"].head.copy())
    for side, sign in (("l", 1), ("r", -1)):
        suffix = "_"+side
        upper, lower, hand, hip, knee, foot, toe = [
            label + suffix for label in ("upperarm", "lowerarm", "hand", "thigh", "calf", "foot", "ball")
        ]
        clavicle = "clavicle"+suffix
        collar = bones[clavicle].head.copy()
        correction = Matrix.Rotation(sign*(.04-.09*depth), 3, "Z").to_quaternion()
        place(clavicle, correction @ rotation, collar)
        shoulder = bones[upper].head.copy()
        wrist = Vector((sign*.226, wrist_y, .024))
        elbow = joint(shoulder, wrist, (p(lower)-p(upper)).length, (p(hand)-p(lower)).length,
                      Vector((sign*.48, .94, 0)))
        span = Vector((-sign, 0, 0))
        turn(upper, lower, shoulder, elbow, span, Vector((-sign, -1, 0)))
        turn(lower, hand, elbow, wrist, span, Vector((-sign, -1, 0)))
        forward = Vector((sign*.13, -1, .185)).normalized()
        place(hand, hand_rotation(side, forward, span), wrist)
        finger_pose(side, forward, Vector((0, 0, -1)), False)
        ankle = Vector((sign*.153, .695, .140))
        top = bones[hip].head.copy()
        kneecap = joint(top, ankle, (p(knee)-p(hip)).length, (p(foot)-p(knee)).length, Vector((0,0,-1)))
        turn(hip, knee, top, kneecap, Vector((sign,0,0)), Vector((sign,0,0)))
        turn(knee, foot, kneecap, ankle, Vector((sign,0,0)), Vector((sign,0,0)))
        place(foot, rx(1.01), ankle)
        place(toe, rx(.10), bones[toe].head.copy())

def dumbbell(heavy):
    metal = material("Turned steel", (.38,.41,.46), .23, .82)
    rubber = material("Textured iron", (.026,.043,.040), .40, .42)
    cap = material("Ceramic end cap", (.27,.12,.04) if heavy else (.38,.25,.095), .32, .52)
    anchor = bpy.data.objects.new("Grip center", None)
    scene.collection.objects.link(anchor)
    def part(name, offset, radius, depth, mat, sides=64):
        obj = cylinder(name, (offset,0,0), radius, depth, mat, sides)
        obj.parent = anchor
    part("Handle", 0, .012, .206, metal)
    for sign in (-1,1):
        part("Plate", sign*.108, .091 if heavy else .058, .049 if heavy else .028, rubber, 48)
        part("End cap", sign*(.135 if heavy else .124), .032 if heavy else .024, .006, cap)
    return anchor

def curl(flex, handle):
    for side, sign in (("l",1),("r",-1)):
        upper, lower, hand = [label+"_"+side for label in ("upperarm","lowerarm","hand")]
        shoulder = bones[upper].head.copy()
        perform = flex if side == "l" else 0
        elbow = shoulder + Vector((sign*.27, .037-.13*perform, -1)).normalized()*(p(lower)-p(upper)).length
        angle = .13 + 2.25*perform
        direction = Vector((sign*.10, -math.sin(angle), -math.cos(angle))).normalized()
        palm = Vector((0, -math.cos(angle), math.sin(angle)))
        neutral = Vector((-sign,0,0))
        palm = (palm*(.57+.43*perform)+neutral*(.82-.82*perform)).normalized()
        span = direction.cross(palm)*sign
        wrist = elbow + direction*(p(hand)-p(lower)).length
        turn(upper, lower, shoulder, elbow, Vector((sign,0,0)), Vector((sign,-1,0)))
        turn(lower, hand, elbow, wrist, span, p("index_01_"+side)-p("pinky_01_"+side))
        place(hand, hand_rotation(side,direction,span), wrist)
        finger_pose(side, direction, palm, side=="l")
        if side == "l" and handle:
            palm_plane = (palm - direction*palm.dot(direction)).normalized()
            handle.location = wrist + direction*.077 + palm_plane*.047
            handle.rotation_euler = Vector((1,0,0)).rotation_difference(span.normalized()).to_euler()
            handle.keyframe_insert("location")
            handle.keyframe_insert("rotation_euler")

def camera(name, location, focus, lens):
    data = bpy.data.cameras.new(name)
    data.lens = lens
    data.sensor_fit = "HORIZONTAL"
    obj = bpy.data.objects.new(name,data)
    scene.collection.objects.link(obj)
    obj.location = location
    point_at(obj,focus)
    return obj

def paint(style):
    palette = {
        "stone": ((.36,.205,.127),(.75,.13,.043),(.052,.034,.025),.47,.04),
        "ink": ((.64,.66,.59),(.095,.27,.19),(.10,.13,.085),.73,0),
        "metal": ((.11,.16,.15),(.78,.32,.047),(.021,.034,.028),.4,.42),
    }
    base, muscle, garment, rough, metallic = palette[style]
    surface = material(style, base, rough, metallic)
    human.data.materials.clear()
    human.data.materials.append(surface)
    groups = {g.index:g.name for g in human.vertex_groups}
    suit = human.data.attributes.new("training_kit","FLOAT","POINT")
    mask = human.data.attributes.new("anatomy_region","FLOAT","POINT")
    stature_delta = p("upperarm_l").z - 1.264
    for vertex, kit, region in zip(human.data.vertices,suit.data,mask.data):
        x,y,z = vertex.co
        ax = abs(x)
        z -= stature_delta
        arm = sum(g.weight for g in vertex.groups if groups[g.group].startswith("upperarm"))
        chest = 1 - ((ax-.090)/.095)**2-((z-1.213-.28*(ax-.09))/.092)**2
        chest *= max(0,min(1,(-y-.037)/.038))
        arm_region = min(1, arm*1.4) * max(0,1-((z-1.164)/.088)**2) * max(0,min(1,(.005-y)/.056))
        if args.shot in {"science","load"}:
            chest = 0
        else:
            rear = min(1,arm*1.55) * max(0, 1-((z-1.173)/.082)**2) * max(0,min(1,(y-.014)/.044))
            arm_region = max(arm_region,rear)
        region.value = max(0,min(1,3*max(chest,arm_region)-.37))
        lower = max(0,min(1,(z-.56)/.025,(1.025-z)/.024,(.238-ax)/.032))
        top = max(0,min(1,(z-1.005)/.023,(1.222-z)/.016,(.174-ax)/.020))
        kit.value = max(lower, top if args.shot in {"daily","ink"} else 0)
    for poly in human.data.polygons:
        poly.material_index = 0
    tree = surface.node_tree
    shader = tree.nodes.get("Principled BSDF")
    def mix(label, c1, c2):
        attr = tree.nodes.new("ShaderNodeAttribute")
        attr.attribute_name = label
        node = tree.nodes.new("ShaderNodeMixRGB")
        node.inputs[1].default_value = (*c1,1)
        node.inputs[2].default_value = (*c2,1)
        tree.links.new(attr.outputs["Fac"],node.inputs[0])
        return node
    highlight = mix(mask.name, base, muscle)
    apparel = mix(suit.name, base, garment)
    tree.links.new(highlight.outputs[0],apparel.inputs[1])
    tree.links.new(apparel.outputs[0],shader.inputs["Base Color"])
    texture = tree.nodes.new("ShaderNodeTexNoise")
    texture.inputs["Scale"].default_value = 155
    texture.inputs["Detail"].default_value = 2
    bump = tree.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = .09
    bump.inputs["Distance"].default_value = .0017
    tree.links.new(texture.outputs["Fac"],bump.inputs["Height"])
    tree.links.new(bump.outputs[0],shader.inputs["Normal"])

style = {"daily":"stone","science":"metal","load":"metal","sculpture":"stone","ink":"ink"}[args.shot]
paint(style)
stage_color = {"stone":(.086,.056,.041),"metal":(.024,.042,.036),"ink":(.62,.64,.49)}[style]
ground = material("Ground",stage_color,.75)
box("Studio floor", (0,0,-.03), (25,25,.06), ground)
box("Studio backdrop", (-4.1,3.2,3), (.12,14,6), ground)
box("Studio return", (0,4.7,3), (13,.12,6), ground)
scene.world = bpy.data.worlds.new("Bounce")
scene.world.use_nodes = True
scene.world.node_tree.nodes["Background"].inputs[0].default_value = (.49,.52,.56,1)
scene.world.node_tree.nodes["Background"].inputs[1].default_value = .18 if style!="ink" else .60
target = (0,-.15,.58 if args.shot in {"daily","ink"} else 1.12)
lamp("Directional key", (-1.45,-1.7,2.8), target, 390, (1,.86,.70), 1.25)
lamp("Controlled fill", (1.45,-1.8,1.4), target, 75, (.70,.87,1), 1.40)
lamp("Rim", (.3,1.1,2.0), target, 275, (1,.80,.57) if style=="stone" else (.58,.93,1), .85)
if args.shot == "daily":
    main = camera("Low three-quarter / contact", (1.37,-1.58,1.31), (0,.03,.32), 49)
    detail = camera("Front three-quarter / elbow path", (.81,-1.42,.93), (0,-.33,.34), 63)
elif args.shot == "ink":
    main = camera("Overhead / width", (.03,.07,2.55), (0,-.035,.20), 33)
elif args.shot == "sculpture":
    main = camera("Sculpture / chest and shoulder", (.51,-1.83,1.59), (0,-.025,1.19), 76)
    detail = camera("Sculpture / full figure", (.40,-2.9,1.53), (0,0,.86), 48)
else:
    main = camera("Three-quarter / handle arc", (1.00,-1.72,1.45), (.15,-.18,1.12), 62)
    detail = camera("Macro / upper arm and grip", (.97,-1.36,1.44), (.29,-.24,1.16), 79)
scene.camera = main
scene.render.fps = 30
scene.render.resolution_x = 1080
scene.render.resolution_y = 1920
scene.render.image_settings.file_format = "PNG"
if style == "ink":
    scene.render.film_transparent = True
    scene.render.image_settings.color_mode = "RGBA"
    for obj in scene.objects:
        if obj.name.startswith("Studio "):
            obj.hide_render = True
scene.view_settings.view_transform = "AgX"
scene.render.engine = "CYCLES"
scene.cycles.samples = 12
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 4
scene.frame_start = 1
scene.frame_end = 120 if args.motion else 1
handle = dumbbell(args.shot=="science") if args.shot in {"science","load"} else None

def ease(x):
    x = min(1,max(0,x))
    return x*x*x*(10+x*(-15+6*x))

def rep(t, low, high, end):
    return ease((t-low)/(high-low)) if t < high else 1-ease((t-high)/(end-high))

if not args.motion:
    if args.shot in {"daily","ink"}:
        pushup(.60 if args.shot=="daily" else .32)
    elif args.shot in {"load","science"}:
        curl(.61,handle)
    else:
        curl(.18,None)

if args.motion:
    with (out/"joints.csv").open("w") as stream:
        writer = csv.writer(stream)
        writer.writerow(["frame","bone","x","y","z","qw","qx","qy","qz"])
        for frame in range(1,121):
            t = (frame-1)/30
            scene.frame_set(frame)
            if args.shot == "daily":
                pushup(rep(t,.10,1.51,2.62) if t < 2.65 else rep(t,2.65,3.50,4.31))
            elif args.shot == "load":
                cycle = t % 1.99
                curl(rep(cycle,.03,.86,1.98),handle)
            else:
                curl(rep(t,.03,1.48,2.80) if t < 2.81 else rep(t,2.81,4.0,5.3),handle)
            key()
            for name in ("pelvis","neck_01","clavicle_l","upperarm_l","lowerarm_l","hand_l","foot_l","ball_l"):
                bone = bones[name]
                writer.writerow([frame,name,*bone.head,*bone.matrix.to_quaternion()])
            if handle:
                writer.writerow([frame,"grip",*handle.location,*handle.rotation_euler.to_quaternion()])
    scene.timeline_markers.new("Contact and setup",frame=1).camera = main
    scene.timeline_markers.new("Anatomical detail",frame=79 if args.shot=="daily" else 75).camera = detail
    scene.frame_set(1)

bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(out/("motion.blend" if args.motion else "style.blend")))
if args.scene_only:
    sys.exit(0)
if args.motion:
    scene.render.resolution_percentage = 38
    scene.cycles.samples = 4
    scene.cycles.max_bounces = 2
    scene.render.use_persistent_data = True
    scene.render.filepath = str(out/"frame-")
    bpy.ops.render.render(animation=True)
else:
    scene.render.filepath = str(out/"plate.png")
    bpy.ops.render.render(write_still=True)
    if args.shot=="sculpture":
        scene.camera = detail
        scene.render.filepath = str(out/"full.png")
        bpy.ops.render.render(write_still=True)
