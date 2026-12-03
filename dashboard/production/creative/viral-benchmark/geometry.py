"""Sample arm and leg geometry from the actual saved animation."""
import csv
import sys
from pathlib import Path
import bpy

scene = bpy.context.scene
rig = next(obj for obj in scene.objects if obj.type == 'ARMATURE')
output = Path(sys.argv[sys.argv.index('--')+1])
def position(side, part):
    return rig.matrix_world @ rig.pose.bones[f'Bip01 {side} {part}'].head

with output.open('w') as handle:
    writer = csv.writer(handle)
    writer.writerow(['frame','side','elbow_flex_deg','knee_flex_deg','arm_len_m','forearm_len_m',
                     'wrist_x_m','wrist_y_m','wrist_z_m','toe_joint_z_m'])
    for frame in range(1,79):
        scene.frame_set(frame)
        for side in ('L','R'):
            shoulder, elbow, wrist, hip, knee, ankle, toe = [
                position(side,part)
                for part in ('UpperArm','Forearm','Hand','Thigh','Calf','Foot','Toe0')
            ]
            arm, forearm = shoulder-elbow, wrist-elbow
            from math import degrees
            writer.writerow([frame,side,round(180-degrees(arm.angle(forearm)),2),
                             round(180-degrees((hip-knee).angle(ankle-knee)),2),
                             round(arm.length,4),round(forearm.length,4),
                             *[round(v,4) for v in wrist],round(toe.z,4)])
