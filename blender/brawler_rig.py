"""Full kinetic armature rig & looping hover/brawler animation for the Right Bee (BrawlerBee)."""

import math
import bpy
from mathutils import Vector

from mesh_utils import link_obj
from rig_animate import _add_bone, _parent_to_bone, _add_rot_limit
from facial_rig import (
    add_facial_edit_bones,
    add_facial_limits,
    parent_facial_meshes,
    keyframe_facial_and_feet,
)


def _skin_chain_2bone(obj, arm_obj, bone1, bone2, axis_fn):
    """Smoothly skin a mesh across 2 sequential bones using axis_fn(world_co) -> t in [0, 1]."""
    world_m = obj.matrix_world.copy()
    obj.parent = arm_obj
    obj.matrix_parent_inverse = arm_obj.matrix_world.inverted()
    obj.matrix_world = world_m
    mod = obj.modifiers.new("Armature", "ARMATURE")
    mod.object = arm_obj
    vg1 = obj.vertex_groups.new(name=bone1)
    vg2 = obj.vertex_groups.new(name=bone2)
    for v in obj.data.vertices:
        t = max(0.0, min(1.0, axis_fn(world_m @ v.co)))
        vg1.add([v.index], 1.0 - t, "REPLACE")
        vg2.add([v.index], t, "REPLACE")


def build_brawler_rig_and_animation(col, body_parts: dict, gear_parts: dict) -> bpy.types.Object:
    arm_data = bpy.data.armatures.new("BrawlerBee_Armature")
    arm_data.display_type = "OCTAHEDRAL"
    arm_obj = bpy.data.objects.new("BrawlerBee_Rig", arm_data)
    arm_obj.show_in_front = True
    link_obj(arm_obj, col)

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

    # Antennae (2-segment kinetic wiggle)
    for side, sx in (("R", -1.0), ("L", 1.0)):
        _add_bone(eb, f"Antenna_{side}_01", (sx * 0.12, -0.08, 1.92), (sx * 0.27, -0.04, 2.29), "Head")
        _add_bone(eb, f"Antenna_{side}_02", (sx * 0.27, -0.04, 2.29), (sx * 0.50, -0.02, 2.36), f"Antenna_{side}_01")

    # Fluttering Bandana Tails (2-segment wind chains!)
    _add_bone(eb, "BandanaTail_Up_01", (0.52, 0.24, 1.58), (0.82, 0.40, 1.76), "Head")
    _add_bone(eb, "BandanaTail_Up_02", (0.82, 0.40, 1.76), (1.12, 0.54, 1.70), "BandanaTail_Up_01")
    _add_bone(eb, "BandanaTail_Lo_01", (0.52, 0.24, 1.54), (0.80, 0.40, 1.36), "Head")
    _add_bone(eb, "BandanaTail_Lo_02", (0.80, 0.40, 1.36), (1.08, 0.56, 1.28), "BandanaTail_Lo_01")

    # 4 Wings (rooted at upper back sockets)
    _add_bone(eb, "Wing_Upper_R", (-0.18, 0.42, 0.96), (-1.18, 1.05, 1.56), "Torso")
    _add_bone(eb, "Wing_Upper_L", (0.18, 0.42, 0.96), (1.18, 1.05, 1.56), "Torso")
    _add_bone(eb, "Wing_Lower_R", (-0.18, 0.44, 0.76), (-0.90, 0.96, 0.86), "Torso")
    _add_bone(eb, "Wing_Lower_L", (0.18, 0.44, 0.76), (0.90, 0.96, 0.86), "Torso")

    # Right Arm (-X) -> Honey Dipper Staff
    _add_bone(eb, "Shoulder_R", (-0.20, 0.04, 0.70), (-0.32, 0.04, 0.68), "Torso")
    _add_bone(eb, "UpperArm_R", (-0.32, 0.04, 0.68), (-0.50, -0.08, 0.60), "Shoulder_R")
    _add_bone(eb, "Forearm_R", (-0.50, -0.08, 0.60), (-0.72, -0.28, 0.58), "UpperArm_R")
    _add_bone(eb, "Hand_R", (-0.72, -0.28, 0.58), (-0.82, -0.34, 0.60), "Forearm_R")
    _add_bone(eb, "Staff_Bone", (-0.74, -0.31, 0.58), (-1.20, -0.41, 1.46), "Hand_R")

    # Left Arm (+X) -> Chunky Boxing Glove
    _add_bone(eb, "Shoulder_L", (0.20, 0.06, 0.70), (0.32, 0.08, 0.68), "Torso")
    _add_bone(eb, "UpperArm_L", (0.32, 0.08, 0.68), (0.56, 0.06, 0.62), "Shoulder_L")
    _add_bone(eb, "Forearm_L", (0.56, 0.06, 0.62), (0.48, -0.18, 0.49), "UpperArm_L")
    _add_bone(eb, "Hand_L", (0.48, -0.18, 0.49), (0.32, -0.42, 0.48), "Forearm_L")

    # Bent Hovering Legs
    for side, sx, knee_y, foot_y in (("R", -1.0, 0.10, 0.28), ("L", 1.0, -0.02, 0.16)):
        _add_bone(eb, f"Thigh_{side}", (sx * 0.20, 0.22, 0.16), (sx * 0.26, knee_y, -0.05), "Body_COG")
        _add_bone(eb, f"Shin_{side}", (sx * 0.26, knee_y, -0.05), (sx * 0.24, foot_y, -0.32), f"Thigh_{side}")
        _add_bone(eb, f"Foot_{side}", (sx * 0.24, foot_y, -0.32), (sx * 0.24, foot_y - 0.08, -0.44), f"Shin_{side}")

    bpy.ops.object.mode_set(mode="OBJECT")
    bpy.context.view_layer.update()

    pb = arm_obj.pose.bones
    for b in pb:
        b.rotation_mode = "XYZ"

    # Kinetic Joint Limits
    _add_rot_limit(pb["Head"], -25, 25, -20, 20, -35, 35)
    _add_rot_limit(pb["Abdomen_01"], -25, 25, -15, 15, -20, 20)
    add_facial_limits(pb, _add_rot_limit)
    for side in ("R", "L"):
        _add_rot_limit(pb[f"Wing_Upper_{side}"], -65, 65, -45, 45, -75, 75)
        _add_rot_limit(pb[f"Wing_Lower_{side}"], -55, 55, -35, 35, -65, 65)
        _add_rot_limit(pb[f"Antenna_{side}_01"], -35, 35, -25, 25, -35, 35)
        _add_rot_limit(pb[f"Antenna_{side}_02"], -40, 40, -25, 25, -40, 40)
        _add_rot_limit(pb[f"UpperArm_{side}"], -60, 60, -45, 45, -60, 60)
        _add_rot_limit(pb[f"Forearm_{side}"], -70, 70, -30, 30, -45, 45)
        _add_rot_limit(pb[f"Thigh_{side}"], -45, 45, -25, 25, -30, 30)
        _add_rot_limit(pb[f"Shin_{side}"], -65, 65, -15, 15, -15, 15)
    for tn in ("BandanaTail_Up_01", "BandanaTail_Up_02", "BandanaTail_Lo_01", "BandanaTail_Lo_02"):
        _add_rot_limit(pb[tn], -35, 35, -35, 35, -35, 35)

    # Parent meshes cleanly to bones (including detailed facial rig!)
    parent_facial_meshes(arm_obj, body_parts, _parent_to_bone)
    for obj in gear_parts["bandana_base"]:
        _parent_to_bone(obj, arm_obj, "Head")

    for obj in body_parts["neck_ruff"]:
        _parent_to_bone(obj, arm_obj, "Neck")

    _parent_to_bone(body_parts["torso"], arm_obj, "Torso")
    _parent_to_bone(body_parts["abdomen"], arm_obj, "Abdomen_01")
    for obj in body_parts["stinger"]:
        _parent_to_bone(obj, arm_obj, "Stinger")

    # 2-bone organic skinning for Antennae & Bandana Tails!
    for side in ("R", "L"):
        _skin_chain_2bone(
            body_parts["antennae"][side], arm_obj,
            f"Antenna_{side}_01", f"Antenna_{side}_02",
            lambda w: (w.z - 2.12) / 0.24,
        )
    _skin_chain_2bone(
        gear_parts["tail_upper"], arm_obj,
        "BandanaTail_Up_01", "BandanaTail_Up_02",
        lambda w: (w.x - 0.72) / 0.34,
    )
    _skin_chain_2bone(
        gear_parts["tail_lower"], arm_obj,
        "BandanaTail_Lo_01", "BandanaTail_Lo_02",
        lambda w: (w.x - 0.72) / 0.34,
    )

    # Wings
    _parent_to_bone(body_parts["wings"]["upper_r"], arm_obj, "Wing_Upper_R")
    _parent_to_bone(body_parts["wings"]["upper_l"], arm_obj, "Wing_Upper_L")
    _parent_to_bone(body_parts["wings"]["lower_r"], arm_obj, "Wing_Lower_R")
    _parent_to_bone(body_parts["wings"]["lower_l"], arm_obj, "Wing_Lower_L")

    # Arms, Dipper & Boxing Glove
    for obj in gear_parts["arm_r"]:
        _parent_to_bone(obj, arm_obj, "UpperArm_R")
    for obj in gear_parts["hand_r"]:
        _parent_to_bone(obj, arm_obj, "Hand_R")
    for obj in gear_parts["dipper"]:
        _parent_to_bone(obj, arm_obj, "Staff_Bone")

    for obj in gear_parts["arm_l"]:
        _parent_to_bone(obj, arm_obj, "UpperArm_L")
    for obj in gear_parts["boxing_glove"]:
        _parent_to_bone(obj, arm_obj, "Hand_L")

    # Legs
    limbs = body_parts["limbs"]
    for side in ("r", "l"):
        s_up = side.upper()
        for obj in limbs[f"thigh_{side}"]:
            _parent_to_bone(obj, arm_obj, f"Thigh_{s_up}")
        for obj in limbs[f"shin_{side}"]:
            _parent_to_bone(obj, arm_obj, f"Shin_{s_up}")
        for obj in limbs[f"foot_{side}"]:
            _parent_to_bone(obj, arm_obj, f"Foot_{s_up}")

    # Seamless 60-frame @ 30 FPS looping kinetic brawler hover animation!
    scene = bpy.context.scene
    scene.render.fps = 30
    scene.frame_start = 1
    scene.frame_end = 60

    action = bpy.data.actions.new("BrawlerBee_HoverIdle")
    arm_obj.animation_data_create()
    arm_obj.animation_data.action = action

    total_frames = 60
    for f in range(1, total_frames + 2):
        t = (f - 1) / total_frames
        w1 = 2.0 * math.pi * t
        w2 = 2.0 * math.pi * t * 2.0
        w3 = 2.0 * math.pi * t * 3.0
        wf = 2.0 * math.pi * t * 8.0

        # Body hover bob
        cog = pb["Body_COG"]
        cog.location = (0.0, 0.0, 0.08 * math.sin(w1))
        cog.rotation_euler = (0.05 * math.cos(w1), -0.03 * math.sin(w1), -0.04 * math.sin(w1))
        cog.keyframe_insert("location", frame=f)
        cog.keyframe_insert("rotation_euler", frame=f)

        # Head fighter bob
        pb["Head"].rotation_euler = (-0.04 * math.sin(w1), -0.04 * math.cos(w1), -0.05 * math.sin(w1))
        pb["Head"].keyframe_insert("rotation_euler", frame=f)

        # Abdomen pulse
        pb["Abdomen_01"].rotation_euler = (0.10 * math.sin(w1 - 0.5), 0.0, -0.04 * math.cos(w1))
        pb["Abdomen_01"].keyframe_insert("rotation_euler", frame=f)
        pb["Abdomen_02"].rotation_euler = (0.08 * math.sin(w1 - 1.0), 0.0, 0.0)
        pb["Abdomen_02"].keyframe_insert("rotation_euler", frame=f)

        # Wings rapid figure-8 flapping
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

        # Antennae wiggle
        pb["Antenna_R_01"].rotation_euler = (0.16 * math.sin(w2), 0.08 * math.cos(w1), 0.10 * math.sin(w2 + 0.4))
        pb["Antenna_R_02"].rotation_euler = (0.22 * math.sin(w2 - 0.65), 0.06 * math.sin(w1), 0.08 * math.cos(w2 - 0.65))
        pb["Antenna_L_01"].rotation_euler = (0.16 * math.sin(w2 + 0.5), -0.08 * math.cos(w1), -0.10 * math.sin(w2 + 0.9))
        pb["Antenna_L_02"].rotation_euler = (0.22 * math.sin(w2 - 0.15), -0.06 * math.sin(w1), -0.08 * math.cos(w2 - 0.15))
        for an in ("Antenna_R_01", "Antenna_R_02", "Antenna_L_01", "Antenna_L_02"):
            pb[an].keyframe_insert("rotation_euler", frame=f)

        # Bandana tails lively wind flutter!
        pb["BandanaTail_Up_01"].rotation_euler = (0.18 * math.sin(w3), 0.0, 0.14 * math.cos(w3))
        pb["BandanaTail_Up_02"].rotation_euler = (0.26 * math.sin(w3 - 0.8), 0.0, 0.20 * math.cos(w3 - 0.8))
        pb["BandanaTail_Lo_01"].rotation_euler = (0.16 * math.sin(w3 + 0.7), 0.0, -0.12 * math.cos(w3 + 0.7))
        pb["BandanaTail_Lo_02"].rotation_euler = (0.24 * math.sin(w3 - 0.2), 0.0, -0.18 * math.cos(w3 - 0.2))
        for tn in ("BandanaTail_Up_01", "BandanaTail_Up_02", "BandanaTail_Lo_01", "BandanaTail_Lo_02"):
            pb[tn].keyframe_insert("rotation_euler", frame=f)

        # Right arm honey dipper swing + Left boxing glove fighter bob/jab!
        pb["UpperArm_R"].rotation_euler = (-0.10 * math.sin(w1), 0.05 * math.cos(w1), -0.08 * math.sin(w1))
        pb["Hand_R"].rotation_euler = (0.09 * math.sin(w1 - 0.5), 0.0, -0.07 * math.cos(w1 - 0.5))
        pb["UpperArm_L"].rotation_euler = (0.12 * math.sin(w2), -0.08 * math.cos(w2), 0.10 * math.sin(w2))
        pb["Forearm_L"].rotation_euler = (-0.15 * math.sin(w2 - 0.4), 0.0, 0.08 * math.cos(w2))
        for jn in ("UpperArm_R", "Hand_R", "UpperArm_L", "Forearm_L"):
            pb[jn].keyframe_insert("rotation_euler", frame=f)

        # Hovering legs sway
        pb["Thigh_R"].rotation_euler = (0.14 * math.sin(w1 - 0.3), 0.0, 0.0)
        pb["Shin_R"].rotation_euler = (-0.18 * math.sin(w1 - 0.8), 0.0, 0.0)
        pb["Thigh_L"].rotation_euler = (0.14 * math.sin(w1 + 0.5), 0.0, 0.0)
        pb["Shin_L"].rotation_euler = (-0.18 * math.sin(w1), 0.0, 0.0)
        for ln in ("Thigh_R", "Shin_R", "Thigh_L", "Shin_L"):
            pb[ln].keyframe_insert("rotation_euler", frame=f)

        # Full Facial Expressions (Blink, Eye Look, Brow Furrow, Jaw Snarl, Nose Twitch, Ear Tufts) + Feet!
        keyframe_facial_and_feet(pb, f, t)

    scene.frame_set(1)
    return arm_obj
