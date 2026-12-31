"""Warrior & Brawler Bee body anatomy: detailed face, double-layer fur ruff, striped abdomen, articulated limbs, antennae & wings."""

import math
import bpy
import bmesh
from mathutils import Vector

from geometry_face import build_detailed_face
from mesh_utils import add_uv_sphere, add_tube, add_torus, assign_mat, set_smooth, link_obj


def _build_neck_ruff(col, mats) -> list:
    """Double-layered fluffy golden-cream fur collar (24 tufts for lush volume!)."""
    tufts = []
    # Outer main layer (16 rich pointed tufts)
    for i in range(16):
        ang = (2.0 * math.pi * i) / 16
        cx = math.sin(ang) * 0.35
        cy = -math.cos(ang) * 0.32 + 0.04
        length = 0.25 if math.cos(ang) > -0.25 else 0.18
        droop = -0.15 - 0.04 * (i % 2)
        p0 = (cx * 0.72, cy * 0.72, 0.96)
        p1 = (cx * 1.14, cy * 1.14, 0.91 + droop * 0.45)
        p2 = (cx * (1.14 + length * 1.4), cy * (1.14 + length * 1.4), 0.87 + droop)
        tufts.append(add_tube(
            f"Bee_NeckTuftOuter_{i:02d}", col, mats["fur"],
            points=[p0, p1, p2], radii=[0.076, 0.090, 0.012], segments=10,
        ))
    # Inner upper collar layer (8 shorter overlapping tufts for plush thickness)
    for i in range(8):
        ang = (2.0 * math.pi * (i + 0.5)) / 8
        cx = math.sin(ang) * 0.33
        cy = -math.cos(ang) * 0.30 + 0.03
        p0 = (cx * 0.75, cy * 0.75, 1.00)
        p1 = (cx * 1.10, cy * 1.10, 0.95)
        p2 = (cx * 1.32, cy * 1.32, 0.88)
        tufts.append(add_tube(
            f"Bee_NeckTuftInner_{i:02d}", col, mats["fur"],
            points=[p0, p1, p2], radii=[0.065, 0.072, 0.012], segments=10,
        ))
    return tufts


def _build_torso_and_abdomen(col, mats) -> dict:
    """Plump striped bee torso + curved abdomen + stinger sheath & sharp stinger."""
    torso = add_uv_sphere(
        "Bee_Torso", col, mats["stripes"],
        loc=(0.0, 0.08, 0.64), scale=(0.38, 0.36, 0.36), segments=36, rings=22,
    )
    abdomen = add_uv_sphere(
        "Bee_Abdomen", col, mats["stripes"],
        loc=(0.0, 0.36, 0.26), scale=(0.44, 0.48, 0.60),
        rot=(-0.92, 0.0, 0.0), segments=44, rings=28,
    )
    for v in abdomen.data.vertices:
        if v.co.z < -0.25:
            t = (-v.co.z - 0.25) / 0.75
            s = max(0.18, 1.0 - 0.65 * (t ** 1.6))
            v.co.x *= s
            v.co.y *= s
    abdomen.data.update()

    # Glossy stinger sheath collar + sharp dark-brown stinger
    sheath = add_torus(
        "Bee_StingerSheath", col, mats["brown"],
        loc=(0.0, 0.72, -0.02), rot=(1.12, 0.0, 0.0),
        major_radius=0.078, minor_radius=0.024, major_seg=20, minor_seg=10,
    )
    stinger = add_tube(
        "Bee_Stinger", col, mats["brown"],
        points=[(0.0, 0.72, -0.02), (0.0, 0.88, -0.10), (0.0, 1.04, -0.17)],
        radii=[0.072, 0.036, 0.004], segments=16,
    )
    return {"torso": torso, "abdomen": abdomen, "stinger": [sheath, stinger]}


def _build_limbs(col, mats) -> dict:
    """Articulated arms with elbow caps & detailed gloves + articulated legs with knee caps & 2-part feet."""
    limbs = {}

    # Right Arm (-X): holding the honeycomb shield in front-right
    arm_r = add_tube(
        "Bee_Arm_R", col, mats["brown"],
        points=[(-0.30, 0.02, 0.70), (-0.40, -0.04, 0.65), (-0.48, -0.10, 0.60), (-0.56, -0.24, 0.56)],
        radii=[0.072, 0.066, 0.062, 0.056], segments=14,
    )
    elbow_r = add_uv_sphere("Bee_Elbow_R", col, mats["brown"], loc=(-0.48, -0.10, 0.60), scale=(0.068, 0.068, 0.068), segments=14, rings=10)
    glove_r_cuff = add_tube(
        "Bee_GloveCuff_R", col, mats["gloves"],
        points=[(-0.50, -0.14, 0.58), (-0.58, -0.26, 0.55)],
        radii=[0.092, 0.084], segments=16,
    )
    glove_r_trim = add_torus(
        "Bee_GloveTrim_R", col, mats["shield_gold"],
        loc=(-0.51, -0.15, 0.58), rot=(0.45, 1.15, 0.0),
        major_radius=0.090, minor_radius=0.016, major_seg=20, minor_seg=10,
    )
    glove_r_hand = add_uv_sphere(
        "Bee_GloveHand_R", col, mats["gloves"],
        loc=(-0.62, -0.34, 0.53), scale=(0.098, 0.112, 0.096), segments=18, rings=12,
    )
    # 4 curled fingers + thumb gripping the shield handle
    fingers_r = [
        add_uv_sphere(
            f"Bee_Finger_R_{i}", col, mats["gloves"],
            loc=(-0.66, -0.39, 0.58 - i * 0.032), scale=(0.044, 0.034, 0.022), segments=12, rings=8,
        )
        for i in range(4)
    ]
    thumb_r = add_uv_sphere(
        "Bee_Thumb_R", col, mats["gloves"],
        loc=(-0.61, -0.40, 0.60), scale=(0.040, 0.032, 0.026), segments=12, rings=8,
    )
    limbs["arm_r"] = [arm_r, elbow_r]
    limbs["hand_r"] = [glove_r_cuff, glove_r_trim, glove_r_hand, thumb_r] + fingers_r

    # Left Arm (+X): extended forward-left gripping the honey dipper staff
    arm_l = add_tube(
        "Bee_Arm_L", col, mats["brown"],
        points=[(0.30, 0.02, 0.70), (0.41, -0.03, 0.66), (0.50, -0.08, 0.62), (0.64, -0.20, 0.60)],
        radii=[0.072, 0.066, 0.062, 0.056], segments=14,
    )
    elbow_l = add_uv_sphere("Bee_Elbow_L", col, mats["brown"], loc=(0.50, -0.08, 0.62), scale=(0.068, 0.068, 0.068), segments=14, rings=10)
    glove_l_cuff = add_tube(
        "Bee_GloveCuff_L", col, mats["gloves"],
        points=[(0.56, -0.13, 0.61), (0.68, -0.22, 0.60)],
        radii=[0.092, 0.084], segments=16,
    )
    glove_l_trim = add_torus(
        "Bee_GloveTrim_L", col, mats["shield_gold"],
        loc=(0.57, -0.14, 0.61), rot=(0.45, -1.15, 0.0),
        major_radius=0.090, minor_radius=0.016, major_seg=20, minor_seg=10,
    )
    glove_l_hand = add_uv_sphere(
        "Bee_GloveHand_L", col, mats["gloves"],
        loc=(0.74, -0.27, 0.61), scale=(0.102, 0.102, 0.096), segments=18, rings=12,
    )
    fingers_l = [
        add_uv_sphere(
            f"Bee_Finger_L_{i}", col, mats["gloves"],
            loc=(0.79, -0.32, 0.662 - i * 0.034), scale=(0.048, 0.036, 0.024), segments=12, rings=8,
        )
        for i in range(4)
    ]
    thumb_l = add_uv_sphere(
        "Bee_Thumb_L", col, mats["gloves"],
        loc=(0.73, -0.34, 0.675), scale=(0.044, 0.035, 0.028), segments=12, rings=8,
    )
    limbs["arm_l"] = [arm_l, elbow_l]
    limbs["hand_l"] = [glove_l_cuff, glove_l_trim, glove_l_hand, thumb_l] + fingers_l

    # Bent flying legs with rounded hip, knee, ankle caps & 2-part articulated heel + toe pad!
    for side, sx, knee_y, foot_y in (("R", -1.0, 0.10, 0.28), ("L", 1.0, -0.02, 0.16)):
        p_hip = Vector((sx * 0.20, 0.22, 0.16))
        p_knee = Vector((sx * 0.26, knee_y, -0.05))
        p_ankle = Vector((sx * 0.24, foot_y, -0.32))
        thigh = add_tube(
            f"Bee_Thigh_{side}", col, mats["brown"],
            points=[p_hip, p_hip.lerp(p_knee, 0.2), p_hip.lerp(p_knee, 0.8), p_knee],
            radii=[0.072, 0.074, 0.060, 0.056], segments=14,
        )
        knee_cap = add_uv_sphere(
            f"Bee_KneeCap_{side}", col, mats["brown"],
            loc=p_knee, scale=(0.062, 0.062, 0.062), segments=14, rings=10,
        )
        shin = add_tube(
            f"Bee_Shin_{side}", col, mats["brown"],
            points=[p_knee, p_knee.lerp(p_ankle, 0.15), p_knee.lerp(p_ankle, 0.85), p_ankle],
            radii=[0.056, 0.054, 0.044, 0.042], segments=14,
        )
        ankle = add_uv_sphere(
            f"Bee_Ankle_{side}", col, mats["brown"],
            loc=p_ankle, scale=(0.046, 0.046, 0.046), segments=12, rings=8,
        )
        foot_heel = add_uv_sphere(
            f"Bee_FootHeel_{side}", col, mats["brown"],
            loc=(sx * 0.24, foot_y - 0.03, -0.385),
            scale=(0.066, 0.095, 0.052), rot=(0.45, 0.0, 0.0), segments=16, rings=10,
        )
        foot_toe = add_uv_sphere(
            f"Bee_FootToe_{side}", col, mats["brown"],
            loc=(sx * 0.24, foot_y - 0.11, -0.435),
            scale=(0.052, 0.068, 0.040), rot=(0.55, 0.0, 0.0), segments=14, rings=10,
        )
        limbs[f"thigh_{side.lower()}"] = [thigh, knee_cap]
        limbs[f"shin_{side.lower()}"] = [shin, ankle]
        limbs[f"foot_{side.lower()}"] = [foot_heel, foot_toe]

    return limbs


def _build_antennae(col, mats) -> dict:
    """Two smoothly curved dark-brown clubbed antennae with base sockets."""
    antennae = {}
    for side, sx in (("R", -1.0), ("L", 1.0)):
        pts = []
        rads = []
        for i in range(12):
            t = i / 11.0
            x = sx * (0.13 + 0.36 * (t ** 1.45))
            y = -0.08 + 0.06 * t
            z = 1.90 + 0.58 * math.sin(t * math.pi * 0.62)
            r = 0.033 * (1.0 - 0.15 * t) + (0.028 * math.exp(-((t - 0.88) ** 2) / 0.015))
            if i == 11:
                r = 0.030
            pts.append((x, y, z))
            rads.append(r)
        ant = add_tube(f"Bee_Antenna_{side}", col, mats["brown"], pts, rads, segments=16)
        antennae[side] = ant
    return antennae


def _create_wing_blade(name, col, mat, length=1.05, width=0.44, side_sign=1.0,
                       origin=(0, 0, 0), rot=(0, 0, 0)) -> bpy.types.Object:
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")

    u_steps = 18
    v_steps = 10
    grid = []
    for i in range(u_steps + 1):
        u = i / u_steps
        profile = math.sin(math.pow(u, 0.62) * math.pi)
        half_w = width * 0.5 * (0.14 + 0.86 * profile)
        camber_z = 0.065 * math.sin(u * math.pi)
        row = []
        for j in range(v_steps + 1):
            v = j / v_steps
            y_local = (v - 0.5) * 2.0 * half_w
            x_local = u * length * side_sign
            z_local = camber_z + 0.028 * math.sin(v * math.pi) * profile
            row.append(bm.verts.new((x_local, y_local, z_local)))
        grid.append(row)

    for i in range(u_steps):
        u0, u1 = i / u_steps, (i + 1) / u_steps
        for j in range(v_steps):
            v0, v1 = j / v_steps, (j + 1) / v_steps
            v_a, v_b, v_c, v_d = grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]
            f = bm.faces.new((v_a, v_b, v_c, v_d) if side_sign > 0 else (v_d, v_c, v_b, v_a))
            if side_sign > 0:
                f.loops[0][uv_layer].uv = (u0, v0)
                f.loops[1][uv_layer].uv = (u1, v0)
                f.loops[2][uv_layer].uv = (u1, v1)
                f.loops[3][uv_layer].uv = (u0, v1)
            else:
                f.loops[0][uv_layer].uv = (u0, v1)
                f.loops[1][uv_layer].uv = (u1, v1)
                f.loops[2][uv_layer].uv = (u1, v0)
                f.loops[3][uv_layer].uv = (u0, v0)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    obj.location = origin
    obj.rotation_euler = rot
    assign_mat(obj, mat)
    set_smooth(obj)
    link_obj(obj, col)
    return obj


def _build_wings(col, mats) -> dict:
    return {
        "upper_r": _create_wing_blade(
            "Bee_Wing_Upper_R", col, mats["wing"],
            length=1.44, width=0.62, side_sign=-1.0,
            origin=(-0.18, 0.42, 0.96), rot=(1.15, 0.55, 0.52),
        ),
        "upper_l": _create_wing_blade(
            "Bee_Wing_Upper_L", col, mats["wing"],
            length=1.44, width=0.62, side_sign=1.0,
            origin=(0.18, 0.42, 0.96), rot=(1.15, -0.55, -0.52),
        ),
        "lower_r": _create_wing_blade(
            "Bee_Wing_Lower_R", col, mats["wing"],
            length=1.02, width=0.45, side_sign=-1.0,
            origin=(-0.18, 0.44, 0.76), rot=(1.10, 0.08, 0.62),
        ),
        "lower_l": _create_wing_blade(
            "Bee_Wing_Lower_L", col, mats["wing"],
            length=1.02, width=0.45, side_sign=1.0,
            origin=(0.18, 0.44, 0.76), rot=(1.10, -0.08, -0.62),
        ),
    }


def build_bee_body(col, mats) -> dict:
    data = build_detailed_face(col, mats)
    data["neck_ruff"] = _build_neck_ruff(col, mats)
    data.update(_build_torso_and_abdomen(col, mats))
    data["limbs"] = _build_limbs(col, mats)
    data["antennae"] = _build_antennae(col, mats)
    data["wings"] = _build_wings(col, mats)
    return data
