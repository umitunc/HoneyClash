"""Warrior Bee anatomy: head, face, eyes, mouth, fur ruff, striped body, limbs, antennae & wings."""

import math
import bpy
import bmesh
from mathutils import Vector

from mesh_utils import add_uv_sphere, add_tube, assign_mat, set_smooth, link_obj


def _build_head_and_face(col, mats) -> dict:
    parts = {}

    # Main chibi head (slightly wider at cheeks, soft tapered chin)
    head = add_uv_sphere(
        "Bee_Head", col, mats["face"],
        loc=(0.0, 0.0, 1.38), scale=(0.56, 0.52, 0.53), segments=40, rings=26
    )
    # Subtle cheek fullness & slight jaw taper in local mesh
    for v in head.data.vertices:
        if v.co.z < 0.0:
            v.co.x *= 1.0 + 0.06 * math.sin(-v.co.z * math.pi)
            v.co.y *= 0.96
    head.data.update()
    parts["head"] = head

    # Dark brown V-shaped forehead fur tuft right below helmet
    tuft = add_tube(
        "Bee_ForeheadTuft", col, mats["brown"],
        points=[(0.0, -0.49, 1.66), (0.0, -0.52, 1.59), (0.0, -0.515, 1.50)],
        radii=[0.11, 0.065, 0.008], segments=12
    )
    tuft.scale = (1.15, 0.45, 1.0)
    parts["forehead_tuft"] = tuft

    # Expressive 3D Angry Cartoon Eyes (Right = -X, Left = +X)
    for side, sx in (("R", -1.0), ("L", 1.0)):
        # White sclera dome sitting cleanly on the front cheek
        sclera = add_uv_sphere(
            f"Bee_EyeSclera_{side}", col, mats["eye_white"],
            loc=(sx * 0.21, -0.445, 1.39),
            scale=(0.155, 0.075, 0.175),
            rot=(0.05, sx * 0.08, -sx * 0.34),
            segments=28, rings=18,
        )
        # Chocolate brown iris
        iris = add_uv_sphere(
            f"Bee_EyeIris_{side}", col, mats["eye_iris"],
            loc=(sx * 0.185, -0.502, 1.385),
            scale=(0.095, 0.042, 0.125),
            rot=(0.05, sx * 0.08, -sx * 0.34),
            segments=24, rings=14,
        )
        # Dark pupil
        pupil = add_uv_sphere(
            f"Bee_EyePupil_{side}", col, mats["eye_pupil"],
            loc=(sx * 0.182, -0.528, 1.385),
            scale=(0.056, 0.025, 0.078),
            rot=(0.05, sx * 0.08, -sx * 0.34),
            segments=20, rings=12,
        )
        # Big upper-left white catchlight + small lower-right sparkle
        hl1 = add_uv_sphere(
            f"Bee_EyeHighlight1_{side}", col, mats["eye_white"],
            loc=(sx * 0.155 - 0.02, -0.548, 1.425),
            scale=(0.028, 0.015, 0.032), segments=14, rings=10,
        )
        hl2 = add_uv_sphere(
            f"Bee_EyeHighlight2_{side}", col, mats["eye_white"],
            loc=(sx * 0.205 + 0.015, -0.542, 1.345),
            scale=(0.014, 0.010, 0.015), segments=12, rings=8,
        )
        # Thick dark-brown angry slanted eyebrow / upper eyelid ridge!
        brow = add_tube(
            f"Bee_Eyebrow_{side}", col, mats["brown"],
            points=[
                (sx * 0.045, -0.535, 1.435),
                (sx * 0.165, -0.520, 1.505),
                (sx * 0.315, -0.445, 1.555),
                (sx * 0.365, -0.390, 1.515),
            ],
            radii=[0.024, 0.036, 0.038, 0.020], segments=12,
        )
        parts[f"eye_parts_{side}"] = [sclera, iris, pupil, hl1, hl2, brow]

    # Fierce clenched-teeth snarl mouth
    mouth_bg = add_uv_sphere(
        "Bee_MouthFrame", col, mats["mouth_inner"],
        loc=(0.04, -0.475, 1.155),
        scale=(0.175, 0.065, 0.072),
        rot=(0.18, -0.06, -0.08),
        segments=24, rings=14,
    )
    teeth = add_uv_sphere(
        "Bee_Teeth", col, mats["teeth"],
        loc=(0.042, -0.495, 1.158),
        scale=(0.145, 0.052, 0.052),
        rot=(0.18, -0.06, -0.08),
        segments=24, rings=14,
    )
    # Subtle dark tooth-line grooves on the clenched teeth
    tooth_lines = []
    for i, dx in enumerate((-0.055, 0.005, 0.065)):
        tl = add_tube(
            f"Bee_ToothLine_{i}", col, mats["mouth_inner"],
            points=[(0.04 + dx, -0.542, 1.195), (0.04 + dx, -0.546, 1.120)],
            radii=[0.005, 0.005], segments=8,
        )
        tooth_lines.append(tl)
    # Horizontal clench line across teeth
    clench = add_tube(
        "Bee_TeethClench", col, mats["mouth_inner"],
        points=[(-0.08, -0.528, 1.152), (0.04, -0.547, 1.158), (0.16, -0.524, 1.164)],
        radii=[0.004, 0.005, 0.004], segments=8,
    )
    parts["mouth"] = [mouth_bg, teeth, clench] + tooth_lines
    return parts


def _build_neck_ruff(col, mats) -> list:
    """Fluffy spiky golden-cream fur collar wrapping around the neck."""
    tufts = []
    count = 18
    for i in range(count):
        ang = (2.0 * math.pi * i) / count
        cx = math.sin(ang) * 0.34
        cy = -math.cos(ang) * 0.31 + 0.04
        # Longer puffs in front/sides, slightly tucked in back
        length = 0.23 if math.cos(ang) > -0.2 else 0.17
        droop = -0.14 - 0.04 * (i % 2)
        p0 = (cx * 0.72, cy * 0.72, 0.96)
        p1 = (cx * 1.12, cy * 1.12, 0.91 + droop * 0.45)
        p2 = (cx * (1.12 + length * 1.4), cy * (1.12 + length * 1.4), 0.87 + droop)
        tuft = add_tube(
            f"Bee_NeckTuft_{i:02d}", col, mats["fur"],
            points=[p0, p1, p2],
            radii=[0.075, 0.088, 0.014], segments=10,
        )
        tufts.append(tuft)
    return tufts


def _build_torso_and_abdomen(col, mats) -> dict:
    """Plump striped bee torso + curved abdomen + sharp rear stinger."""
    # Upper torso (covered mostly by leather harness)
    torso = add_uv_sphere(
        "Bee_Torso", col, mats["stripes"],
        loc=(0.0, 0.08, 0.64),
        scale=(0.38, 0.36, 0.36),
        segments=32, rings=20,
    )

    # Plump curved abdomen extending down-back (+Y, -Z)
    abdomen = add_uv_sphere(
        "Bee_Abdomen", col, mats["stripes"],
        loc=(0.0, 0.36, 0.26),
        scale=(0.44, 0.48, 0.60),
        rot=(-0.92, 0.0, 0.0),
        segments=40, rings=26,
    )
    # Taper the rear tip toward the stinger for authentic bee abdomen silhouette
    for v in abdomen.data.vertices:
        if v.co.z < -0.25:
            t = (-v.co.z - 0.25) / 0.75
            s = max(0.18, 1.0 - 0.65 * (t ** 1.6))
            v.co.x *= s
            v.co.y *= s
    abdomen.data.update()

    # Sharp dark-brown stinger at the rear tip of the abdomen
    stinger = add_tube(
        "Bee_Stinger", col, mats["brown"],
        points=[(0.0, 0.72, -0.02), (0.0, 0.88, -0.10), (0.0, 1.02, -0.16)],
        radii=[0.072, 0.036, 0.005], segments=14,
    )
    return {"torso": torso, "abdomen": abdomen, "stinger": stinger}


def _build_limbs(col, mats) -> dict:
    """Arms with golden warrior gloves + bent insect legs with rounded feet."""
    limbs = {}

    # Right Arm (-X): holding the honeycomb shield in front-right
    arm_r = add_tube(
        "Bee_Arm_R", col, mats["brown"],
        points=[(-0.30, 0.02, 0.70), (-0.48, -0.10, 0.60), (-0.56, -0.24, 0.56)],
        radii=[0.072, 0.062, 0.056], segments=14,
    )
    glove_r_cuff = add_tube(
        "Bee_GloveCuff_R", col, mats["gloves"],
        points=[(-0.50, -0.14, 0.58), (-0.58, -0.26, 0.55)],
        radii=[0.088, 0.082], segments=14,
    )
    glove_r_hand = add_uv_sphere(
        "Bee_GloveHand_R", col, mats["gloves"],
        loc=(-0.62, -0.34, 0.53), scale=(0.095, 0.11, 0.095), segments=18, rings=12,
    )
    limbs["arm_r"] = [arm_r]
    limbs["hand_r"] = [glove_r_cuff, glove_r_hand]

    # Left Arm (+X): extended forward-left gripping the honey dipper staff!
    arm_l = add_tube(
        "Bee_Arm_L", col, mats["brown"],
        points=[(0.30, 0.02, 0.70), (0.50, -0.08, 0.62), (0.64, -0.20, 0.60)],
        radii=[0.072, 0.062, 0.056], segments=14,
    )
    glove_l_cuff = add_tube(
        "Bee_GloveCuff_L", col, mats["gloves"],
        points=[(0.56, -0.13, 0.61), (0.68, -0.22, 0.60)],
        radii=[0.088, 0.082], segments=14,
    )
    glove_l_hand = add_uv_sphere(
        "Bee_GloveHand_L", col, mats["gloves"],
        loc=(0.74, -0.27, 0.61), scale=(0.10, 0.10, 0.095), segments=18, rings=12,
    )
    # 4 curled fingers gripping the staff
    fingers_l = []
    for i in range(4):
        z_off = 0.052 - i * 0.034
        f = add_uv_sphere(
            f"Bee_Finger_L_{i}", col, mats["gloves"],
            loc=(0.79, -0.32, 0.61 + z_off), scale=(0.048, 0.035, 0.024), segments=12, rings=8,
        )
        fingers_l.append(f)
    thumb_l = add_uv_sphere(
        "Bee_Thumb_L", col, mats["gloves"],
        loc=(0.73, -0.34, 0.67), scale=(0.042, 0.034, 0.028), segments=12, rings=8,
    )
    limbs["arm_l"] = [arm_l]
    limbs["hand_l"] = [glove_l_cuff, glove_l_hand, thumb_l] + fingers_l

    # Bent flying legs (Right = -X, Left = +X) with smooth 4-point profiles for clean normals
    for side, sx, knee_y, foot_y in (("R", -1.0, 0.10, 0.28), ("L", 1.0, -0.02, 0.16)):
        p_hip = Vector((sx * 0.20, 0.22, 0.16))
        p_knee = Vector((sx * 0.26, knee_y, -0.05))
        p_ankle = Vector((sx * 0.24, foot_y, -0.32))
        thigh = add_tube(
            f"Bee_Thigh_{side}", col, mats["brown"],
            points=[p_hip, p_hip.lerp(p_knee, 0.2), p_hip.lerp(p_knee, 0.8), p_knee],
            radii=[0.070, 0.072, 0.058, 0.054], segments=14,
        )
        shin = add_tube(
            f"Bee_Shin_{side}", col, mats["brown"],
            points=[p_knee, p_knee.lerp(p_ankle, 0.15), p_knee.lerp(p_ankle, 0.85), p_ankle],
            radii=[0.054, 0.052, 0.044, 0.042], segments=14,
        )
        foot = add_uv_sphere(
            f"Bee_Foot_{side}", col, mats["brown"],
            loc=(sx * 0.24, foot_y - 0.04, -0.39),
            scale=(0.068, 0.115, 0.055),
            rot=(0.45, 0.0, 0.0),
            segments=16, rings=10,
        )
        limbs[f"thigh_{side.lower()}"] = [thigh]
        limbs[f"shin_{side.lower()}"] = [shin]
        limbs[f"foot_{side.lower()}"] = [foot]

    return limbs


def _build_antennae(col, mats) -> dict:
    """Two smoothly curved dark-brown clubbed antennae emerging through the helmet."""
    antennae = {}
    for side, sx in (("R", -1.0), ("L", 1.0)):
        # Smooth 10-point cubic-like arc matching reference antennae
        pts = []
        rads = []
        for i in range(10):
            t = i / 9.0
            # Cubic curve rising up then arcing gracefully outward with club tip
            x = sx * (0.13 + 0.36 * (t ** 1.45))
            y = -0.08 + 0.06 * t
            z = 1.92 + 0.56 * math.sin(t * math.pi * 0.62)
            r = 0.032 * (1.0 - 0.15 * t) + (0.026 * math.exp(-((t - 0.88) ** 2) / 0.015))
            if i == 9:
                r = 0.032
            pts.append((x, y, z))
            rads.append(r)
        ant = add_tube(f"Bee_Antenna_{side}", col, mats["brown"], pts, rads, segments=16)
        antennae[side] = ant
    return antennae


def _create_wing_blade(name, col, mat, length=1.05, width=0.44, side_sign=1.0,
                       origin=(0, 0, 0), rot=(0, 0, 0)) -> bpy.types.Object:
    """Create a smoothly cambered teardrop wing blade with clean planar UVs for Tex_Wing_Veins."""
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")

    u_steps = 16
    v_steps = 8
    grid = []
    for i in range(u_steps + 1):
        u = i / u_steps  # 0 = root, 1 = tip
        # Organic teardrop profile: narrow root, wide at u=0.68, smooth rounded tip
        profile = math.sin(math.pow(u, 0.62) * math.pi)
        half_w = width * 0.5 * (0.14 + 0.86 * profile)
        # Slight upward curve along length
        camber_z = 0.06 * math.sin(u * math.pi)
        row = []
        for j in range(v_steps + 1):
            v = j / v_steps  # 0 = trailing edge, 1 = leading edge
            y_local = (v - 0.5) * 2.0 * half_w
            x_local = u * length * side_sign
            z_local = camber_z + 0.025 * math.sin(v * math.pi) * profile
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
    """Two pairs of translucent veined wings swept dramatically UP & BACK like the reference."""
    wings = {}
    # Upper wings (large, sweeping high & back with broad veined surface facing camera!)
    wings["upper_r"] = _create_wing_blade(
        "Bee_Wing_Upper_R", col, mats["wing"],
        length=1.42, width=0.60, side_sign=-1.0,
        origin=(-0.18, 0.42, 0.96), rot=(1.15, 0.55, 0.52),
    )
    wings["upper_l"] = _create_wing_blade(
        "Bee_Wing_Upper_L", col, mats["wing"],
        length=1.42, width=0.60, side_sign=1.0,
        origin=(0.18, 0.42, 0.96), rot=(1.15, -0.55, -0.52),
    )
    # Lower wings (smaller, fanned out behind and below upper wings)
    wings["lower_r"] = _create_wing_blade(
        "Bee_Wing_Lower_R", col, mats["wing"],
        length=1.00, width=0.44, side_sign=-1.0,
        origin=(-0.18, 0.44, 0.76), rot=(1.10, 0.08, 0.62),
    )
    wings["lower_l"] = _create_wing_blade(
        "Bee_Wing_Lower_L", col, mats["wing"],
        length=1.00, width=0.44, side_sign=1.0,
        origin=(0.18, 0.44, 0.76), rot=(1.10, -0.08, -0.62),
    )
    return wings


def build_bee_body(col, mats) -> dict:
    data = {}
    data.update(_build_head_and_face(col, mats))
    data["neck_ruff"] = _build_neck_ruff(col, mats)
    data.update(_build_torso_and_abdomen(col, mats))
    data["limbs"] = _build_limbs(col, mats)
    data["antennae"] = _build_antennae(col, mats)
    data["wings"] = _build_wings(col, mats)
    return data
