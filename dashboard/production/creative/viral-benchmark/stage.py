import math
import sys
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

base = Path(__file__).resolve().parents[1]
mode = sys.argv[sys.argv.index('--') + 1]
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
library = base.parent / 'asset-vault/library/rocketbox-sports-male-01.blend'
with bpy.data.libraries.load(str(library)) as (available, loaded):
    loaded.collections = available.collections
group = loaded.collections[0]
scene.collection.children.link(group)
rig = next(obj for obj in group.objects if obj.type == 'ARMATURE')
rig.animation_data_clear()
for bone in rig.pose.bones:
    bone.matrix_basis.identity()
    bone.rotation_mode = "QUATERNION"
    for constraint in list(bone.constraints):
        bone.constraints.remove(constraint)
bpy.context.view_layer.update()
world = rig.matrix_world.copy()
inverse = world.inverted()
rest = {b.name: world @ b.matrix_local for b in rig.data.bones}
bones = rig.pose.bones

def name(part):
    return 'Bip01 ' + part

def point(part):
    return rest[name(part)].translation.copy()

def apply(part, matrix):
    bones[name(part)].matrix = inverse @ matrix
    bpy.context.view_layer.update()

def at(part, rotation, origin):
    matrix = rotation.to_matrix().to_4x4() @ rest[name(part)]
    matrix.translation = origin
    apply(part, matrix)

def rotate_chain(part, child, start, end):
    direction = point(child) - point(part)
    turn = direction.rotation_difference(end - start)
    at(part, turn, start)

def elbow_point(start, finish, upper, lower, pole):
    axis = finish - start
    distance = axis.length
    unit = axis.normalized()
    along = min(upper, (upper**2 + distance**2 - lower**2) / (2 * distance))
    offset = math.sqrt(max(0, upper**2 - along**2))
    outward = (pole - unit * pole.dot(unit)).normalized()
    return start + unit * along + outward * offset

def material(label, rgb, rough=.45, metal=0):
    mat = bpy.data.materials.new(label)
    mat.diffuse_color = (*rgb, 1)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value = (*rgb, 1)
    shader.inputs['Roughness'].default_value = rough
    shader.inputs['Metallic'].default_value = metal
    return mat

def block(label, loc, size, mat, radius=.02):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    obj = bpy.context.object
    obj.name = label
    obj.dimensions = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(mat)
    bevel = obj.modifiers.new('Rounded corners', 'BEVEL')
    bevel.width = radius
    bevel.segments = 3
    obj.modifiers.new('Weighted normals', 'WEIGHTED_NORMAL')
    return obj

def cylinder(label, radius, depth, mat):
    bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=radius, depth=depth)
    obj = bpy.context.object
    obj.name = label
    obj.data.materials.append(mat)
    bevel = obj.modifiers.new('Rounded edges', 'BEVEL')
    bevel.width = .004
    bevel.segments = 3
    obj.modifiers.new('Weighted normals', 'WEIGHTED_NORMAL')
    return obj

def key_bones(frame):
    for bone in rig.pose.bones:
        if 'Finger' in bone.name or any(term in bone.name for term in ('Lip', 'Eye', 'Cheek')):
            continue
        bone.keyframe_insert('location', frame=frame)
        bone.keyframe_insert('rotation_quaternion', frame=frame)

def basis(forward, across):
    x = forward.normalized()
    y = (across - x * across.dot(x)).normalized()
    return Matrix((x, y, x.cross(y))).transposed()

def hand_aim(part, forward, across):
    wrist = point(part('Hand'))
    along = point(part('Finger2')) - wrist
    span = point(part('Finger1')) - point(part('Finger4'))
    return (basis(forward, across) @ basis(along, span).transposed()).to_quaternion()

def pushup(frame, width, hands_z, feet_z, dip):
    ankle_y = .79
    ankle_height = feet_z + .173
    wrist_left = Vector((width,-.54,hands_z+.021))
    shoulder_from_hip = point('L UpperArm')-point('Pelvis')

    def plank(angle):
        orient = Matrix.Rotation(math.pi/2-angle, 3, 'X').to_quaternion()
        origin = Vector((0,ankle_y-.785*math.cos(angle)-.100*dip,
                         ankle_height+.785*math.sin(angle)))
        return orient, origin

    bottom_tilt = math.asin((hands_z+.245-ankle_height)/1.33)
    lower_angle, upper_angle = bottom_tilt, .77
    for _ in range(20):
        angle = (lower_angle+upper_angle)/2
        orient, origin = plank(angle)
        if (origin+orient@shoulder_from_hip-wrist_left).length > .555:
            upper_angle = angle
        else:
            lower_angle = angle
    tilt = (1-dip)*lower_angle+dip*bottom_tilt
    rotation, pelvis = plank(tilt)
    at('Pelvis', rotation, pelvis)
    for side, sign in [('L', 1), ('R', -1)]:
        part = lambda n: side + ' ' + n
        shoulder = world @ bones[name(part('UpperArm'))].head
        wrist = Vector((sign*width, -.54, hands_z+.021))
        upper = (point(part('Forearm')) - point(part('UpperArm'))).length
        lower = (point(part('Hand')) - point(part('Forearm'))).length
        elbow = elbow_point(shoulder, wrist, upper, lower, Vector((sign*(.47 if width>.25 else .22), .78, 0)))
        rotate_chain(part('UpperArm'), part('Forearm'), shoulder, elbow)
        rotate_chain(part('Forearm'), part('Hand'), elbow, wrist)
        hand_turn = hand_aim(part, Vector((.10*sign,-1,-.09)), Vector((-sign,0,0)))
        at(part('Hand'), hand_turn, wrist)
        hip = world @ bones[name(part('Thigh'))].head
        ankle = Vector((sign*.13, ankle_y, ankle_height))
        thigh = (point(part('Calf')) - point(part('Thigh'))).length
        calf = (point(part('Foot')) - point(part('Calf'))).length
        knee = elbow_point(hip, ankle, thigh, calf, Vector((0, 0, -1)))
        rotate_chain(part('Thigh'), part('Calf'), hip, knee)
        rotate_chain(part('Calf'), part('Foot'), knee, ankle)
        at(part('Foot'), Matrix.Rotation(.72, 3, 'X').to_quaternion(), ankle)
        toe = world @ bones[name(part('Toe0'))].head
        at(part('Toe0'), Matrix.Rotation(.08, 3, 'X').to_quaternion(), toe)

    key_bones(frame)

def curl(frame, flex, equipment):
    for side, sign in [('L', 1), ('R', -1)]:
        part = lambda n: side + ' ' + n
        shoulder = point(part('UpperArm'))
        upper = (point(part('Forearm')) - shoulder).length
        lower = (point(part('Hand')) - point(part('Forearm'))).length
        elbow = shoulder + Vector((sign*.18, .02-.12*flex, -1)).normalized()*upper
        angle = .12 + 2.4*flex
        wrist = elbow + Vector((sign*.09, -math.sin(angle), -math.cos(angle))).normalized()*lower
        rotate_chain(part('UpperArm'), part('Forearm'), shoulder, elbow)
        rotate_chain(part('Forearm'), part('Hand'), elbow, wrist)
        direction = (wrist-elbow).normalized()
        at(part('Hand'), hand_aim(part, direction, Vector((sign,0,0))), wrist)
        palm_side = Vector((0,-math.cos(angle),math.sin(angle)))
        for j in range(1, 5):
            for segment, forward, bend in (('',.28,.96),('1',-.77,.64),('2',-.94,-.34)):
                finger = bones[name(part(f'Finger{j}{segment}'))]
                matrix = world @ finger.matrix
                origin = matrix.translation.copy()
                if segment == '2':
                    current = (matrix.to_3x3() @ Vector((0,1,0))).normalized()
                else:
                    child = bones[name(part(f'Finger{j}'+('1' if segment == '' else '2')))]
                    current = (world @ child.head-origin).normalized()
                target = (forward*direction+bend*palm_side).normalized()
                turn = current.rotation_difference(target).to_matrix().to_4x4()
                matrix = turn @ matrix
                matrix.translation = origin
                finger.matrix = inverse @ matrix
                bpy.context.view_layer.update()
                finger.keyframe_insert('rotation_quaternion', frame=frame)
        center = wrist + direction*.081 + palm_side*.024
        for obj, offset in equipment[side]:
            obj.location = center + Vector((offset, 0, 0))
            obj.keyframe_insert('location', frame=frame)
    key_bones(frame)

def target(obj, p):
    obj.rotation_euler = (Vector(p) - obj.location).to_track_quat('-Z','Y').to_euler()

def light(label, p, focus, energy, size, color):
    data = bpy.data.lights.new(label, 'AREA')
    data.energy = energy
    data.shape = 'DISK'
    data.size = size
    data.color = color
    obj = bpy.data.objects.new(label, data)
    scene.collection.objects.link(obj)
    obj.location = p
    target(obj, focus)

floor = material('Stage surface', (.014, .019, .023), .55)
rubber = material('Charcoal training rubber', (.037,.045,.05))
metal = material('Machined steel', (.28,.31,.33), .26, .75)
bpy.ops.mesh.primitive_plane_add(size=200, location=(0,0,-.012))
bpy.context.object.data.materials.append(floor)

mode_a = mode in ('standard','close','wide','incline','decline')
args = sys.argv[sys.argv.index('--') + 2:]
style = int(args[0]) if args else 0
shot = {
    'standard': (.25,0,0,'STANDARD','Hands near shoulder width.'),
    'close': (.15,0,0,'CLOSE GRIP','Bring your hands closer.'),
    'wide': (.40,0,0,'WIDER GRIP','Move your hands farther apart.'),
    'incline': (.25,.30,0,'HANDS ELEVATED','A lighter starting point.'),
    'decline': (.25,0,.25,'FEET ELEVATED','More load through your hands.'),
}
camera = bpy.data.objects.new('Camera', bpy.data.cameras.new('Camera'))
scene.collection.objects.link(camera)
scene.camera = camera
camera.data.type = 'ORTHO'
if mode_a:
    width,h,f,headline,caption = shot[mode]
    if h:
        block('Hand support', (0,-.58,h/2), (1.12,.47,h), rubber)
    if f:
        block('Foot support', (0,.89,f/2), (.72,.49,f), rubber)
    camera.location = [(3,-2.8,2.15),(2.9,.0,2.35),(1.5,-4.7,2.3)][style]
    focus = (0,-.03,.36)
    camera.data.ortho_scale = 3.70
    for frame in range(1, 80, 3):
        dip = .5-.5*math.cos(2*math.pi*(frame-1)/78)
        pushup(frame,width,h,f,dip)
else:
    equipment = {}
    heavy = mode == 'heavy'
    for side in ('L','R'):
        equipment[side] = []
        for label,r,d,off,mat in [('Handle',.014,.24,0,metal),
            ('Inner plate',.092 if heavy else .054,.055 if heavy else .032,-.087,rubber),
            ('Outer plate',.092 if heavy else .054,.055 if heavy else .032,.087,rubber)]:
            obj = cylinder(label,r,d,mat)
            obj.rotation_euler.y = math.pi/2
            equipment[side].append((obj,off))
    camera.location = [(2.9,-4.2,1.62),(4.2,-1.6,1.46),(1.1,-4.7,1.86)][style]
    focus = (0,-.095,.93)
    camera.data.ortho_scale = 2.70
    headline, caption = ('HEAVIER LOAD','Fewer reps per hard set.') if heavy else ('LIGHTER LOAD','More reps per hard set.')
    for frame in range(1, 80, 3):
        flex = .5-.5*math.cos(2*math.pi*(frame-1)/78)
        curl(frame, flex, equipment)
target(camera, focus)

palettes = [(1,.84,.69),(.72,.91,1),(1,.67,.44)]
light('Large directional key', (-2,-3,5), focus, 700, 3.1,palettes[style])
light('Window fill', (4,-1,2), focus, 180, 3.2,(.59,.74,1))
light('Edge', (-1.3,3,3.3), focus, 680, 2.5,(.54,.76,1))
scene.world = bpy.data.worlds.new('Ambient')
scene.world.use_nodes = True
scene.world.node_tree.nodes['Background'].inputs[0].default_value = (.13,.18,.23,1)
scene.world.node_tree.nodes['Background'].inputs[1].default_value = .32

scene.render.fps = 30
scene.render.resolution_x = 1080
scene.render.resolution_y = 1920
scene.render.resolution_percentage = 30
scene.render.engine = 'CYCLES'
scene.cycles.samples = 8
if 'cuda' in args:
    prefs = bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type = 'CUDA'
    prefs.get_devices()
    for device in prefs.devices:
        device.use = device.type == 'CUDA'
        print('Cycles device:', device.name, device.type, device.use)
    scene.cycles.device = 'GPU'

scene.cycles.use_denoising = True
scene.cycles.max_bounces = 3
scene.render.image_settings.file_format='PNG'
scene.frame_start = 1
scene.frame_end = 78
scene.frame_set(40 if mode_a else 31)
out = base / ('final-scenes' if mode_a else 'grip-revision') / f'{mode}-{style}'
out.mkdir(parents=True,exist_ok=True)
bpy.ops.file.pack_all()
bpy.ops.wm.save_as_mainfile(filepath=str(out/'scene.blend'))
scene.render.filepath = str(out/'style.png')
bpy.ops.render.render(write_still=True)
