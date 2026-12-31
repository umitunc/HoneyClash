"""Brawler Bee gear: red-orange fighter bandana with fluttering tails, spiked cuff + dipper, boxing glove."""

import math
import bpy
from mathutils import Vector

from materials import _new_mat, _set_input, _hex_rgba, _add_noise_bump
from mesh_utils import add_uv_sphere, add_tube, add_cylinder, add_torus, link_obj


def build_brawler_materials() -> dict:
    mats = {}

    # Fighter Red-Orange Headband / Bandana cloth
    mat, nt, bsdf = _new_mat("Mat_BandanaRed")
    _set_input(bsdf, "Base Color", _hex_rgba("#D64218"))
    _set_input(bsdf, "Roughness", 0.62)
    _set_input(bsdf, "Sheen Weight", 0.55)
    _add_noise_bump(nt, bsdf, scale=42.0, strength=0.08)
    mats["bandana"] = mat

    # Glossy Orange-Red Boxing Glove leather
    mat, nt, bsdf = _new_mat("Mat_BoxingGlove")
    _set_input(bsdf, "Base Color", _hex_rgba("#EB6212"))
    _set_input(bsdf, "Roughness", 0.24)
    _set_input(bsdf, "Coat Weight", 0.65)
    _add_noise_bump(nt, bsdf, scale=28.0, strength=0.04)
    mats["boxing_glove"] = mat

    # Darker Red-Orange Boxing Cuff & Fighter Glove
    mat, nt, bsdf = _new_mat("Mat_FighterGloveRed")
    _set_input(bsdf, "Base Color", _hex_rgba("#C83A14"))
    _set_input(bsdf, "Roughness", 0.36)
    _add_noise_bump(nt, bsdf, scale=30.0, strength=0.06)
    mats["fighter_glove"] = mat

    # Metallic Bone/Silver Spikes on wrist cuff
    mat, nt, bsdf = _new_mat("Mat_CuffSpike")
    _set_input(bsdf, "Base Color", _hex_rgba("#E0D2BC"))
    _set_input(bsdf, "Metallic", 0.45)
    _set_input(bsdf, "Roughness", 0.28)
    mats["spike"] = mat

    return mats


def _build_bandana(col, b_mats, base_mats) -> dict:
    """Red-orange martial-arts headband wrapped around forehead with back knot & 2 flowing tails."""
    # Main headband ring hugging the forehead snugly + sculpted cloth crease ridge
    band = add_torus(
        "Brawler_BandanaWrap", col, b_mats["bandana"],
        loc=(0.0, 0.0, 1.59),
        rot=(0.14, 0.0, 0.0),
        major_radius=0.535, minor_radius=0.068, major_seg=44, minor_seg=14,
    )
    band.scale = (1.03, 0.96, 1.38)
    crease = add_torus(
        "Brawler_BandanaCrease", col, b_mats["fighter_glove"],
        loc=(0.0, 0.0, 1.56),
        rot=(0.16, 0.0, 0.0),
        major_radius=0.552, minor_radius=0.016, major_seg=40, minor_seg=10,
    )
    crease.scale = (1.03, 0.96, 1.0)

    # Dark brown crown fur accent flush on top of head above bandana
    crown = add_uv_sphere(
        "Brawler_CrownStripe", col, base_mats["brown"],
        loc=(0.0, 0.02, 1.80),
        scale=(0.39, 0.36, 0.115),
        segments=28, rings=14,
    )

    # Knot tied on the side-back (+X, +Y side so fluttering tails silhouette cleanly!)
    knot = add_uv_sphere(
        "Brawler_BandanaKnot", col, b_mats["bandana"],
        loc=(0.50, 0.22, 1.57),
        scale=(0.10, 0.09, 0.09),
        segments=18, rings=12,
    )

    # Upper fluttering bandana ribbon tail streaming outward & back
    tail_up_pts = []
    tail_up_rads = []
    for i in range(10):
        t = i / 9.0
        x = 0.52 + 0.58 * t
        y = 0.24 + 0.28 * t + 0.05 * math.sin(t * math.pi)
        z = 1.58 + 0.22 * math.sin(t * math.pi * 0.80) + 0.08 * t
        r = 0.058 * (0.75 + 0.45 * math.sin(t * math.pi)) * (1.0 - 0.32 * t)
        tail_up_pts.append((x, y, z))
        tail_up_rads.append(max(0.018, r))
    tail_up = add_tube("Brawler_BandanaTail_Upper", col, b_mats["bandana"], tail_up_pts, tail_up_rads, segments=10)
    tail_up.scale = (1.0, 0.42, 1.0)
    tail_up.location = (0.0, 0.24 * (1.0 - 0.42), 0.0)

    # Lower fluttering bandana ribbon tail streaming outward & slightly down
    tail_lo_pts = []
    tail_lo_rads = []
    for i in range(10):
        t = i / 9.0
        x = 0.52 + 0.54 * t
        y = 0.24 + 0.30 * t
        z = 1.54 - 0.24 * math.sin(t * math.pi * 0.72) - 0.10 * t
        r = 0.054 * (0.75 + 0.45 * math.sin(t * math.pi)) * (1.0 - 0.32 * t)
        tail_lo_pts.append((x, y, z))
        tail_lo_rads.append(max(0.016, r))
    tail_lo = add_tube("Brawler_BandanaTail_Lower", col, b_mats["bandana"], tail_lo_pts, tail_lo_rads, segments=10)
    tail_lo.scale = (1.0, 0.42, 1.0)
    tail_lo.location = (0.0, 0.24 * (1.0 - 0.42), 0.0)

    return {
        "bandana_base": [band, crease, crown, knot],
        "tail_upper": tail_up,
        "tail_lower": tail_lo,
    }


def _build_brawler_arms_and_weapons(col, b_mats, base_mats) -> dict:
    """Right arm (-X): spiked cuff + red glove + honey dipper. Left arm (+X): chunky orange boxing glove."""
    out = {}

    # --- RIGHT ARM (-X): Gripping the Honey Dipper Staff ---
    arm_r = add_tube(
        "Brawler_Arm_R", col, base_mats["brown"],
        points=[(-0.30, 0.04, 0.68), (-0.50, -0.08, 0.60), (-0.64, -0.22, 0.58)],
        radii=[0.070, 0.060, 0.054], segments=14,
    )
    # Leather spiked wrist cuff
    cuff_r = add_tube(
        "Brawler_SpikedCuff_R", col, base_mats["leather"],
        points=[(-0.56, -0.14, 0.59), (-0.68, -0.24, 0.58)],
        radii=[0.090, 0.084], segments=16,
    )
    spikes = []
    for i in range(6):
        ang = (2.0 * math.pi * i) / 6.0
        sx = -0.62 + 0.015 * math.cos(ang)
        sy = -0.19 + 0.095 * math.cos(ang)
        sz = 0.585 + 0.095 * math.sin(ang)
        sp = add_cylinder(
            f"Brawler_CuffSpike_{i}", col, b_mats["spike"],
            loc=(sx, sy, sz),
            rot=(math.pi * 0.5 - ang, 0.0, 0.0),
            radius1=0.024, radius2=0.003, depth=0.055, segments=10,
        )
        spikes.append(sp)

    # Red-orange fighter glove & curled fingers gripping the dipper shaft
    hand_r = add_uv_sphere(
        "Brawler_GloveHand_R", col, b_mats["fighter_glove"],
        loc=(-0.74, -0.29, 0.59), scale=(0.10, 0.10, 0.095), segments=18, rings=12,
    )
    fingers_r = []
    for i in range(4):
        z_off = 0.052 - i * 0.034
        f = add_uv_sphere(
            f"Brawler_Finger_R_{i}", col, b_mats["fighter_glove"],
            loc=(-0.79, -0.34, 0.59 + z_off), scale=(0.048, 0.035, 0.024), segments=12, rings=8,
        )
        fingers_r.append(f)
    thumb_r = add_uv_sphere(
        "Brawler_Thumb_R", col, b_mats["fighter_glove"],
        loc=(-0.73, -0.36, 0.65), scale=(0.042, 0.034, 0.028), segments=12, rings=8,
    )
    out["arm_r"] = [arm_r]
    out["hand_r"] = [cuff_r, hand_r, thumb_r] + spikes + fingers_r

    # --- RIGHT-HAND HONEY DIPPER STAFF (-X side, matching reference!) ---
    dipper = []
    base_pt = Vector((-0.62, -0.32, 0.34))
    axis = Vector((-0.46, -0.10, 0.88)).normalized()
    rot_q = Vector((0, 0, 1)).rotation_difference(axis)
    rot_e = rot_q.to_euler("XYZ")

    def _along(dist: float, offset=(0, 0, 0)) -> Vector:
        return base_pt + axis * dist + rot_q @ Vector(offset)

    dipper.append(add_tube(
        "Brawler_DipperShaft", col, base_mats["wood"],
        points=[_along(0.0), _along(0.55), _along(1.05)],
        radii=[0.040, 0.044, 0.052], segments=16,
    ))
    dipper.append(add_uv_sphere(
        "Brawler_DipperPommel", col, base_mats["wood"],
        loc=_along(-0.04), scale=(0.088, 0.088, 0.088), segments=18, rings=12,
    ))
    ring_specs = [
        (0.98, 0.125, 0.038),
        (1.05, 0.165, 0.040),
        (1.12, 0.185, 0.042),
        (1.19, 0.175, 0.042),
        (1.26, 0.150, 0.040),
        (1.32, 0.110, 0.036),
    ]
    for idx, (d, maj_r, min_r) in enumerate(ring_specs):
        dipper.append(add_torus(
            f"Brawler_DipperRing_{idx}", col, base_mats["wood"],
            loc=_along(d), rot=rot_e,
            major_radius=maj_r, minor_radius=min_r, major_seg=28, minor_seg=12,
        ))
    dipper.append(add_cylinder(
        "Brawler_DipperCore", col, base_mats["wood"],
        loc=_along(1.15), rot=rot_e,
        radius1=0.11, radius2=0.095, depth=0.38, segments=18,
    ))
    dipper.append(add_uv_sphere(
        "Brawler_DipperHoneyCap", col, base_mats["honey_liquid"],
        loc=_along(1.24, (-0.06, -0.02, 0.0)),
        scale=(0.175, 0.165, 0.175), rot=rot_e, segments=26, rings=16,
    ))
    top_pos = _along(1.22, (-0.08, -0.02, 0.0))
    for idx, (start, length, tip_r) in enumerate([
        (top_pos + Vector((-0.06, -0.04, -0.02)), 0.44, 0.052),
        (top_pos + Vector((0.04, -0.09, -0.08)), 0.28, 0.040),
        (top_pos + Vector((-0.14, 0.02, -0.06)), 0.24, 0.036),
    ]):
        dipper.append(add_tube(
            f"Brawler_DipperDrip_{idx}", col, base_mats["honey_liquid"],
            points=[
                start,
                start + Vector((0, 0, -length * 0.45)),
                start + Vector((0, 0, -length * 0.85)),
                start + Vector((0, 0, -length)),
            ],
            radii=[tip_r * 0.85, tip_r * 0.42, tip_r * 1.05, tip_r * 0.35],
            segments=12,
        ))
    for idx, off in enumerate([(-0.24, -0.05, -0.28), (0.18, -0.10, 0.10), (-0.28, 0.04, 0.05), (-0.16, -0.12, -0.48)]):
        dipper.append(add_uv_sphere(
            f"Brawler_HoneyDrop_{idx}", col, base_mats["honey_liquid"],
            loc=top_pos + Vector(off), scale=(0.026, 0.026, 0.034), segments=10, rings=8,
        ))
    out["dipper"] = dipper

    # --- LEFT ARM (+X): Chunky Glossy Orange-Red Boxing Glove with seam & wrist laces! ---
    arm_l = add_tube(
        "Brawler_Arm_L", col, base_mats["brown"],
        points=[(0.30, 0.08, 0.68), (0.44, 0.07, 0.65), (0.56, 0.06, 0.62), (0.52, -0.14, 0.50)],
        radii=[0.072, 0.066, 0.062, 0.056], segments=14,
    )
    elbow_l = add_uv_sphere("Brawler_Elbow_L", col, base_mats["brown"], loc=(0.56, 0.06, 0.62), scale=(0.068, 0.068, 0.068), segments=14, rings=10)
    box_cuff = add_torus(
        "Brawler_BoxingCuff_L", col, b_mats["fighter_glove"],
        loc=(0.48, -0.18, 0.49), rot=(0.25, 1.35, -0.45),
        major_radius=0.105, minor_radius=0.052, major_seg=24, minor_seg=12,
    )
    box_laces = [
        add_tube(
            f"Brawler_BoxingLace_{i}", col, b_mats["spike"],
            points=[(0.48 + i * 0.012, -0.22 - i * 0.01, 0.55 - i * 0.03), (0.52 + i * 0.012, -0.20 - i * 0.01, 0.53 - i * 0.03)],
            radii=[0.008, 0.008], segments=8,
        )
        for i in range(3)
    ]
    box_fist = add_uv_sphere(
        "Brawler_BoxingFist_L", col, b_mats["boxing_glove"],
        loc=(0.35, -0.34, 0.48),
        scale=(0.22, 0.20, 0.185),
        rot=(0.10, 0.12, -0.30),
        segments=28, rings=18,
    )
    box_seam = add_torus(
        "Brawler_BoxingSeam_L", col, b_mats["fighter_glove"],
        loc=(0.35, -0.34, 0.48), rot=(0.15, 0.12, -0.30),
        major_radius=0.205, minor_radius=0.012, major_seg=28, minor_seg=8,
    )
    box_thumb = add_uv_sphere(
        "Brawler_BoxingThumb_L", col, b_mats["boxing_glove"],
        loc=(0.24, -0.30, 0.58),
        scale=(0.095, 0.115, 0.082),
        rot=(0.22, -0.35, 0.25),
        segments=18, rings=12,
    )
    out["arm_l"] = [arm_l, elbow_l]
    out["boxing_glove"] = [box_cuff, box_fist, box_seam, box_thumb] + box_laces

    return out


def build_brawler_gear(col, base_mats) -> dict:
    b_mats = build_brawler_materials()
    gear = {}
    gear.update(_build_bandana(col, b_mats, base_mats))
    gear.update(_build_brawler_arms_and_weapons(col, b_mats, base_mats))
    return gear
