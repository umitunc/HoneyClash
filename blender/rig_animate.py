"""Full kinetic armature rig, joint limits, bone parenting & looping hover animation."""

import math
import bpy
from mathutils import Vector

from mesh_utils import link_obj
from facial_rig import (
    add_facial_edit_bones,
    add_facial_limits,
    parent_facial_meshes,
    keyframe_facial_and_feet,
)


def _add_bone(edit_bones, name, head, tail, parent_name=None, roll=0.0):
    b = edit_bones.new(name)
    b.head = Vector(head)
    b.tail = Vector(tail)
    b.roll = roll
    if parent_name:
        b.parent = edit_bones[parent_name]
    return b


def _parent_to_bone(obj: bpy.types.Object, arm_obj: bpy.types.Object, bone_name: str):
    """Parent an object directly to an armature bone while preserving its exact world transform."""
    world_mat = obj.matrix_world.copy()
    obj.parent = arm_obj
    obj.parent_type = "BONE"
    obj.parent_bone = bone_name
    # Compute exact inverse so object stays locked in world space at rest pose
    pose_bone = arm_obj.pose.bones[bone_name]
    bone_tail_mat = arm_obj.matrix_world @ pose_bone.matrix
    # Blender bone parenting originates at the bone's TAIL (0, length, 0) in bone space
    tail_offset = Vector((0.0, pose_bone.length, 0.0))
    bone_mat = bone_tail_mat.copy()
    bone_mat.translation = bone_tail_mat @ tail_offset
    obj.matrix_parent_inverse = bone_mat.inverted()
    obj.matrix_world = world_mat


def _add_rot_limit(pbone, min_x=None, max_x=None, min_y=None, max_y=None, min_z=None, max_z=None):
    con = pbone.constraints.new("LIMIT_ROTATION")
    con.owner_space = "LOCAL"
    con.use_transform_limit = True
    if min_x is not None and max_x is not None:
        con.use_limit_x = True
        con.min_x = math.radians(min_x)
        con.max_x = math.radians(max_x)
    if min_y is not None and max_y is not None:
        con.use_limit_y = True
        con.min_y = math.radians(min_y)
        con.max_y = math.radians(max_y)
    if min_z is not None and max_z is not None:
        con.use_limit_z = True
        con.min_z = math.radians(min_z)
        con.max_z = math.radians(max_z)


def build_rig_and_animation(col, body_parts: dict, gear_parts: dict) -> bpy.types.Object:
    arm_data = bpy.data.armatures.new("WarriorBee_Armature")
    arm_data.display_type = "OCTAHEDRAL"
    arm_obj = bpy.data.objects.new("WarriorBee_Rig", arm_data)
    arm_obj.show_in_front = True
    link_obj(arm_obj, col)

    # Switch to edit mode on the new armature
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm_data.edit_bones

    # Spine & Core
    _add_bone(eb, "Root", (0.0, 0.0, 0.0), (0.0, 0.0, 0.35))
    _add_bone(eb, "Body_COG", (0.0, 0.08, 0.55), (0.0, 0.08, 0.80), "Root")
    _add_bone(eb, "Torso", (0.0, 0.08, 0.60), (0.0, 0.04, 0.94), "Body_COG")
    _add_bone(eb, "Neck", (0.0, 0.04, 0.94), (0.0, 0.02, 1.08), "Torso")
    _add_bone(eb, "Head", (0.0, 0.02, 1.08), (0.0, 0.00, 1.88), "Neck")
    add_facial_edit_bones(eb, _add_bone)

    # Abdomen & Stinger
    _add_bone(eb, "Abdomen_01", (0.0, 0.14, 0.54), (0.0, 0.42, 0.24), "Torso")
    _add_bone(eb, "Abdomen_02", (0.0, 0.42, 0.24), (0.0, 0.72, -0.02), "Abdomen_01")
    _add_bone(eb, "Stinger", (0.0, 0.72, -0.02), (0.0, 1.02, -0.16), "Abdomen_02")

    # Antennae (2-segment kinetic chains for springy secondary motion)
    for side, sx in (("R", -1.0), ("L", 1.0)):
        _add_bone(eb, f"Antenna_{side}_01", (sx * 0.12, -0.08, 1.92), (sx * 0.27, -0.04, 2.29), "Head")
        _add_bone(eb, f"Antenna_{side}_02", (sx * 0.27, -0.04, 2.29), (sx * 0.50, -0.02, 2.36), f"Antenna_{side}_01")

    # 4 Wings (rooted at upper back sockets)
    _add_bone(eb, "Wing_Upper_R", (-0.18, 0.42, 0.96), (-1.18, 1.05, 1.56), "Torso")
    _add_bone(eb, "Wing_Upper_L", (0.18, 0.42, 0.96), (1.18, 1.05, 1.56), "Torso")
    _add_bone(eb, "Wing_Lower_R", (-0.18, 0.44, 0.76), (-0.90, 0.96, 0.86), "Torso")
    _add_bone(eb, "Wing_Lower_L", (0.18, 0.44, 0.76), (0.90, 0.96, 0.86), "Torso")

    # Right Arm -> Shield (-X)
    _add_bone(eb, "Shoulder_R", (-0.20, 0.04, 0.72), (-0.32, 0.02, 0.70), "Torso")
    _add_bone(eb, "UpperArm_R", (-0.32, 0.02, 0.70), (-0.48, -0.10, 0.60), "Shoulder_R")
    _add_bone(eb, "Forearm_R", (-0.48, -0.10, 0.60), (-0.60, -0.30, 0.54), "UpperArm_R")
    _add_bone(eb, "Hand_R", (-0.60, -0.30, 0.54), (-0.70, -0.44, 0.56), "Forearm_R")
    _add_bone(eb, "Shield_Bone", (-0.70, -0.44, 0.56), (-0.70, -0.44, 0.96), "Hand_R")

    # Left Arm -> Honey Dipper Staff (+X)
    _add_bone(eb, "Shoulder_L", (0.20, 0.04, 0.72), (0.32, 0.02, 0.70), "Torso")
    _add_bone(eb, "UpperArm_L", (0.32, 0.02, 0.70), (0.50, -0.08, 0.62), "Shoulder_L")
    _add_bone(eb, "Forearm_L", (0.50, -0.08, 0.62), (0.72, -0.26, 0.60), "UpperArm_L")
    _add_bone(eb, "Hand_L", (0.72, -0.26, 0.60), (0.82, -0.32, 0.62), "Forearm_L")
    _add_bone(eb, "Staff_Bone", (0.74, -0.29, 0.60), (1.20, -0.39, 1.48), "Hand_L")

    # Bent Hovering Legs
    for side, sx, knee_y, foot_y in (("R", -1.0, 0.10, 0.28), ("L", 1.0, -0.02, 0.16)):
        _add_bone(eb, f"Thigh_{side}", (sx * 0.20, 0.22, 0.16), (sx * 0.26, knee_y, -0.05), "Body_COG")
        _add_bone(eb, f"Shin_{side}", (sx * 0.26, knee_y, -0.05), (sx * 0.24, foot_y, -0.32), f"Thigh_{side}")
        _add_bone(eb, f"Foot_{side}", (sx * 0.24, foot_y, -0.32), (sx * 0.24, foot_y - 0.08, -0.44), f"Shin_{side}")

    bpy.ops.object.mode_set(mode="OBJECT")
    bpy.context.view_layer.update()

    # Set Euler rotation mode & kinetic joint limits on pose bones
    pb = arm_obj.pose.bones
    for b in pb:
        b.rotation_mode = "XYZ"

    _add_rot_limit(pb["Head"], -25, 25, -20, 20, -35, 35)
    _add_rot_limit(pb["Neck"], -15, 15, -15, 15, -20, 20)
    add_facial_limits(pb, _add_rot_limit)
    _add_rot_limit(pb["Abdomen_01"], -25, 25, -15, 15, -20, 20)
    _add_rot_limit(pb["Abdomen_02"], -20, 20, -10, 10, -15, 15)
    for side in ("R", "L"):
        _add_rot_limit(pb[f"Wing_Upper_{side}"], -65, 65, -45, 45, -75, 75)
        _add_rot_limit(pb[f"Wing_Lower_{side}"], -55, 55, -35, 35, -65, 65)
        _add_rot_limit(pb[f"Antenna_{side}_01"], -35, 35, -25, 25, -35, 35)
        _add_rot_limit(pb[f"Antenna_{side}_02"], -40, 40, -25, 25, -40, 40)
        _add_rot_limit(pb[f"UpperArm_{side}"], -60, 60, -45, 45, -60, 60)
        _add_rot_limit(pb[f"Forearm_{side}"], -70, 70, -30, 30, -45, 45)
        _add_rot_limit(pb[f"Thigh_{side}"], -45, 45, -25, 25, -30, 30)
        _add_rot_limit(pb[f"Shin_{side}"], -65, 65, -15, 15, -15, 15)

    # Parent all meshes cleanly to their owning bones (including detailed facial rig!)
    parent_facial_meshes(arm_obj, body_parts, _parent_to_bone)
    for obj in gear_parts["helmet"]:
        _parent_to_bone(obj, arm_obj, "Head")

    for obj in body_parts["neck_ruff"]:
        _parent_to_bone(obj, arm_obj, "Neck")

    for obj in [body_parts["torso"]] + gear_parts["harness"]:
        _parent_to_bone(obj, arm_obj, "Torso")

    _parent_to_bone(body_parts["abdomen"], arm_obj, "Abdomen_01")
    for obj in body_parts["stinger"]:
        _parent_to_bone(obj, arm_obj, "Stinger")

    # Antennae -> smooth 2-bone vertex-group skinning so they bend organically!
    for side in ("R", "L"):
        ant = body_parts["antennae"][side]
        world_m = ant.matrix_world.copy()
        ant.parent = arm_obj
        ant.matrix_parent_inverse = arm_obj.matrix_world.inverted()
        ant.matrix_world = world_m
        mod = ant.modifiers.new("Armature", "ARMATURE")
        mod.object = arm_obj
        vg1 = ant.vertex_groups.new(name=f"Antenna_{side}_01")
        vg2 = ant.vertex_groups.new(name=f"Antenna_{side}_02")
        for v in ant.data.vertices:
            wz = (world_m @ v.co).z
            t = max(0.0, min(1.0, (wz - 2.12) / 0.24))
            vg1.add([v.index], 1.0 - t, "REPLACE")
            vg2.add([v.index], t, "REPLACE")

    # Wings
    _parent_to_bone(body_parts["wings"]["upper_r"], arm_obj, "Wing_Upper_R")
    _parent_to_bone(body_parts["wings"]["upper_l"], arm_obj, "Wing_Upper_L")
    _parent_to_bone(body_parts["wings"]["lower_r"], arm_obj, "Wing_Lower_R")
    _parent_to_bone(body_parts["wings"]["lower_l"], arm_obj, "Wing_Lower_L")

    # Arms, Hands, Shield & Honey Dipper
    limbs = body_parts["limbs"]
    for obj in limbs["arm_r"]:
        _parent_to_bone(obj, arm_obj, "UpperArm_R")
    for obj in limbs["hand_r"]:
        _parent_to_bone(obj, arm_obj, "Hand_R")
    for obj in gear_parts["shield"]:
        _parent_to_bone(obj, arm_obj, "Shield_Bone")

    for obj in limbs["arm_l"]:
        _parent_to_bone(obj, arm_obj, "UpperArm_L")
    for obj in limbs["hand_l"]:
        _parent_to_bone(obj, arm_obj, "Hand_L")
    for obj in gear_parts["dipper"]:
        _parent_to_bone(obj, arm_obj, "Staff_Bone")

    # Legs
    for side in ("r", "l"):
        s_up = side.upper()
        for obj in limbs[f"thigh_{side}"]:
            _parent_to_bone(obj, arm_obj, f"Thigh_{s_up}")
        for obj in limbs[f"shin_{side}"]:
            _parent_to_bone(obj, arm_obj, f"Shin_{s_up}")
        for obj in limbs[f"foot_{side}"]:
            _parent_to_bone(obj, arm_obj, f"Foot_{s_up}")

    # Create seamless 60-frame @ 30 FPS looping kinetic hover animation!
    scene = bpy.context.scene
    scene.render.fps = 30
    scene.frame_start = 1
    scene.frame_end = 60

    action = bpy.data.actions.new("WarriorBee_HoverIdle")
    arm_obj.animation_data_create()
    arm_obj.animation_data.action = action

    total_frames = 60
    for f in range(1, total_frames + 2):  # 1..61 so frame 61 closes the loop seamlessly
        t = (f - 1) / total_frames  # 0.0 -> 1.0
        w1 = 2.0 * math.pi * t       # 1 cycle per 2s (hover/body/limbs)
        w2 = 2.0 * math.pi * t * 2.0 # 2 cycles per 2s (antennae bounce)
        wf = 2.0 * math.pi * t * 8.0 # 8 wingbeats per 2s (4 Hz rapid crisp flapping!)

        # 1. Body hovering bob & subtle pitch
        cog = pb["Body_COG"]
        cog.location = (0.0, 0.0, 0.08 * math.sin(w1))
        cog.rotation_euler = (0.05 * math.cos(w1), 0.03 * math.sin(w1), 0.04 * math.sin(w1))
        cog.keyframe_insert("location", frame=f)
        cog.keyframe_insert("rotation_euler", frame=f)

        # 2. Head alert micro-tilt
        head_b = pb["Head"]
        head_b.rotation_euler = (-0.04 * math.sin(w1), 0.05 * math.cos(w1), 0.05 * math.sin(w1))
        head_b.keyframe_insert("rotation_euler", frame=f)

        # 3. Abdomen breathing & stinger pulse
        abd1 = pb["Abdomen_01"]
        abd1.rotation_euler = (0.10 * math.sin(w1 - 0.5), 0.0, 0.04 * math.cos(w1))
        abd1.keyframe_insert("rotation_euler", frame=f)
        abd2 = pb["Abdomen_02"]
        abd2.rotation_euler = (0.08 * math.sin(w1 - 1.0), 0.0, 0.0)
        abd2.keyframe_insert("rotation_euler", frame=f)

        # 4. Wings rapid figure-8 flapping (clean rear arc, zero cheek clipping!)
        flap_up = 0.52 * math.sin(wf)
        twist_up = 0.20 * math.cos(wf)
        flap_lo = 0.42 * math.sin(wf - 0.45)
        twist_lo = 0.15 * math.cos(wf - 0.45)

        pb["Wing_Upper_R"].rotation_euler = (flap_up, twist_up, 0.16 * math.sin(wf))
        pb["Wing_Upper_L"].rotation_euler = (flap_up, -twist_up, -0.16 * math.sin(wf))
        pb["Wing_Lower_R"].rotation_euler = (flap_lo, twist_lo, 0.12 * math.sin(wf - 0.45))
        pb["Wing_Lower_L"].rotation_euler = (flap_lo, -twist_lo, -0.12 * math.sin(wf - 0.45))
        for wn in ("Wing_Upper_R", "Wing_Upper_L", "Wing_Lower_R", "Wing_Lower_L"):
            pb[wn].keyframe_insert("rotation_euler", frame=f)

        # 5. Antennae lively independent wiggle with tip follow-through!
        pb["Antenna_R_01"].rotation_euler = (0.16 * math.sin(w2), 0.08 * math.cos(w1), 0.10 * math.sin(w2 + 0.4))
        pb["Antenna_R_02"].rotation_euler = (0.22 * math.sin(w2 - 0.65), 0.06 * math.sin(w1), 0.08 * math.cos(w2 - 0.65))
        pb["Antenna_L_01"].rotation_euler = (0.16 * math.sin(w2 + 0.5), -0.08 * math.cos(w1), -0.10 * math.sin(w2 + 0.9))
        pb["Antenna_L_02"].rotation_euler = (0.22 * math.sin(w2 - 0.15), -0.06 * math.sin(w1), -0.08 * math.cos(w2 - 0.15))
        for an in ("Antenna_R_01", "Antenna_R_02", "Antenna_L_01", "Antenna_L_02"):
            pb[an].keyframe_insert("rotation_euler", frame=f)

        # 6. Arms, Shield & Honey Dipper combat-ready motion
        pb["UpperArm_R"].rotation_euler = (0.08 * math.sin(w1 + 0.3), 0.04 * math.cos(w1), 0.06 * math.sin(w1))
        pb["Hand_R"].rotation_euler = (0.05 * math.cos(w1), 0.06 * math.sin(w1 - 0.4), 0.0)
        pb["UpperArm_L"].rotation_euler = (-0.10 * math.sin(w1), -0.05 * math.cos(w1), 0.08 * math.sin(w1))
        pb["Hand_L"].rotation_euler = (0.09 * math.sin(w1 - 0.5), 0.0, 0.07 * math.cos(w1 - 0.5))
        for jn in ("UpperArm_R", "Hand_R", "UpperArm_L", "Hand_L"):
            pb[jn].keyframe_insert("rotation_euler", frame=f)

        # 7. Bent hovering legs gentle flight sway
        pb["Thigh_R"].rotation_euler = (0.14 * math.sin(w1 - 0.3), 0.0, 0.0)
        pb["Shin_R"].rotation_euler = (-0.18 * math.sin(w1 - 0.8), 0.0, 0.0)
        pb["Thigh_L"].rotation_euler = (0.14 * math.sin(w1 + 0.5), 0.0, 0.0)
        pb["Shin_L"].rotation_euler = (-0.18 * math.sin(w1), 0.0, 0.0)
        for ln in ("Thigh_R", "Shin_R", "Thigh_L", "Shin_L"):
            pb[ln].keyframe_insert("rotation_euler", frame=f)

        # 8. Full Facial Expressions (Blink, Eye Look, Brow Furrow, Jaw Snarl, Nose Twitch, Ear Tufts) + Feet!
        keyframe_facial_and_feet(pb, f, t)

    scene.frame_set(1)
    return arm_obj
