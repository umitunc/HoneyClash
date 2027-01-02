"""Build silky-smooth, PNG-faithful Super-Mario-quality Warrior & Brawler Bees in Blender 5.3.

Matches the soft cuteness of public/assets/logo/left-bee.webp & right-bee.webp with:
  - 100% smooth shading & plump rounded proportions
  - Painted procedural textures from textures.py (face gradient, fuzzy stripes, veined wings, goggles, wood)
  - Glossy cartoon eyes with dual starlight catchlights & clean curved grin (no pig-nose or eye-bags)
  - Plush double-layer fur collar, beveled honeycomb shield, glossy boxing glove & DipperHoneyCap bone
"""

import math
import os
import sys
import bpy
import bmesh
from mathutils import Vector, Euler

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import textures as bee_tex
from cute_bee_parts import (
    make_mat, make_textured_mat, add_sphere, add_cyl, add_torus,
    add_tube, add_smooth_veined_wing, add_bone_weighted_group, join_objects,
)
from build_all import _clear_scene_safely
from subway_bake_utils import _view3d_override


def _make_mats() -> dict:
    tx = bee_tex.build_all_textures()
    return {
        "face": make_textured_mat("Mat_BeeFace", tx["face"], rough=0.62, sheen=0.0),
        "stripes": make_textured_mat("Mat_BeeStripes", tx["stripes"], rough=0.66, sheen=0.0),
        "wing": make_textured_mat("Mat_Wing", tx["wing"], rough=0.34, coat=0.0, sheen=0.0, alpha_from_img=True),
        "lens": make_textured_mat("Mat_GoggleGlass", tx["goggle"], rough=0.38, coat=0.0, sheen=0.0),
        "wood": make_textured_mat("Mat_WoodStaff", tx["wood"], rough=0.70, sheen=0.0),
        "cheek": make_mat("Mat_CuteCheek", "#FF7B8E", rough=0.68),
        "fur": make_mat("Mat_CuteFur", "#FCE286", rough=0.74),
        "fur_in": make_mat("Mat_CuteFurIn", "#FFF0B0", rough=0.74),
        "brown": make_mat("Mat_CuteChoco", "#3A190A", rough=0.64),
        "eye_white": make_mat("Mat_EyeWhite", "#FFFFFF", rough=0.40),
        "eye_iris": make_mat("Mat_EyeIris", "#6E2C08", rough=0.38),
        "eye_pupil": make_mat("Mat_EyePupil", "#120602", rough=0.38),
        "eyelid": make_mat("Mat_EyelidGold", "#F5B216", rough=0.62),
        "mouth": make_mat("Mat_MouthRim", "#3E180A", rough=0.62),
        "mouth_lip": make_mat("Mat_SipLip", "#E68218", rough=0.56),
        "straw": make_mat("Mat_HoneyStraw", "#FFD84A", rough=0.40, em_c="#FFA600", em_s=0.18),
        "teeth": make_mat("Mat_SmileIvory", "#FFFDF7", rough=0.42),
        "honey": make_mat("Mat_HoneyCap", "#FFA808", rough=0.42),
        "gold_trim": make_mat("Mat_GoldTrim", "#F5B71A", rough=0.48, metal=0.14),
        "helmet": make_mat("Mat_HelmetGold", "#E5921E", rough=0.58, metal=0.10),
        "leather": make_mat("Mat_Leather", "#6E3714", rough=0.70),
        "bronze": make_mat("Mat_Bronze", "#CFA042", rough=0.46, metal=0.45),
        "silver": make_mat("Mat_Silver", "#D0CCC4", rough=0.42, metal=0.55),
        "hex_bright": make_mat("Mat_HexBright", "#FFA808", rough=0.44),
        "hex_deep": make_mat("Mat_HexDeep", "#D46204", rough=0.48),
        "bandana": make_mat("Mat_BandanaRed", "#E63228", rough=0.66),
        "bandana_dk": make_mat("Mat_BandanaDk", "#B02018", rough=0.70),
        "turq": make_mat("Mat_TeamTurq", "#14B8E8", rough=0.54),
        "coral": make_mat("Mat_BoxingGlove", "#FF6B1A", rough=0.48),
        "coral_dk": make_mat("Mat_BoxingDk", "#CC3B10", rough=0.58),
        "spike": make_mat("Mat_BoneSpike", "#F0E4CA", rough=0.52, metal=0.18),
    }


def _build_chibi_core(col, m: dict, is_warrior: bool) -> tuple[dict, bpy.types.Object, bpy.types.Object]:
    groups = {k: [] for k in (
        "Body", "Head", "Antenna_R", "Antenna_L", "Abdomen",
        "Eyelid_R", "Eyelid_L", "Brow_R", "Brow_L",
        "Arm_R", "Arm_L", "Wing_Upper_R", "Wing_Upper_L", "Wing_Lower_R", "Wing_Lower_L",
    )}

    # 1. Soft sculpted chubby chibi head (NO pig nose or eye bags — smooth PNG curve!)
    head = add_sphere("Head_Main", col, m["face"], (0, -0.02, 1.38), (0.60, 0.54, 0.55), u=44, v=30)
    for v in head.data.vertices:
        if -0.55 < v.co.z < 0.08 and v.co.y < 0.12:
            cheek = math.exp(-((v.co.z + 0.25) ** 2) / 0.065)
            v.co.x *= 1.0 + 0.085 * cheek
            v.co.y -= 0.022 * cheek * max(0.0, -v.co.y)
    head.data.update()
    groups["Head"].append(head)

    # Separate modular Mouth_Grin_Mesh (default battle smile/grin) & Mouth_Sip_Mesh (cute straw-sipping "O" mouth!)
    mouth_rim = add_tube(
        "Mouth_Rim", col, m["mouth"],
        [(-0.155, -0.515, 1.19), (-0.075, -0.558, 1.158), (0.075, -0.558, 1.158), (0.155, -0.515, 1.19)],
        [0.026, 0.042, 0.042, 0.026], segs=14,
    )
    grin = add_tube(
        "Mouth_Grin", col, m["teeth"],
        [(-0.145, -0.542, 1.190), (-0.070, -0.582, 1.160), (0.070, -0.582, 1.160), (0.145, -0.542, 1.190)],
        [0.020, 0.034, 0.034, 0.020], segs=14,
    )
    mouth_grin_obj = join_objects([mouth_rim, grin], "Mouth_Grin_Mesh")

    # Pursed "O" sipping mouth + cute honey straw anchored flush at exact mouth position (0, -0.558, 1.170)
    sip_lip = add_torus("Sip_Lip", col, m["mouth_lip"], (0, -0.562, 1.170), (math.pi * 0.5, 0, 0), 0.056, 0.024, 20, 12)
    sip_in = add_sphere("Sip_Hole", col, m["mouth"], (0, -0.552, 1.170), (0.048, 0.026, 0.048), u=14, v=10)
    sip_straw = add_tube("Sip_Straw", col, m["straw"],
                         [(0, -0.568, 1.168), (0, -0.74, 1.07), (0, -0.88, 0.96)],
                         [0.017, 0.016, 0.019], segs=12)
    mouth_sip_obj = join_objects([sip_lip, sip_in, sip_straw], "Mouth_Sip_Mesh")
    # Set origin of Mouth_Sip_Mesh to the lip center so Three.js scaling pulses cleanly around the mouth!
    cur_bak = bpy.context.scene.cursor.location.copy()
    bpy.context.scene.cursor.location = Vector((0.0, -0.562, 1.170))
    bpy.ops.object.select_all(action="DESELECT")
    mouth_sip_obj.select_set(True)
    bpy.context.view_layer.objects.active = mouth_sip_obj
    with _view3d_override(mouth_sip_obj):
        bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
    bpy.context.scene.cursor.location = cur_bak

    # Expressive glossy eyes with soft blush ovals, real pivoting eyelids & sleek articulated brows
    for side, sx in (("R", -1.0), ("L", 1.0)):
        cheek = add_sphere(f"Cheek_{side}", col, m["cheek"],
                           (sx * 0.35, -0.455, 1.215), (0.105, 0.032, 0.056), rot=(0, 0, -sx * 0.48), u=18, v=12)
        sclera = add_sphere(f"EyeW_{side}", col, m["eye_white"],
                            (sx * 0.225, -0.478, 1.385), (0.155, 0.070, 0.174), rot=(0.06, 0, -sx * 0.34), u=30, v=20)
        iris = add_sphere(f"EyeI_{side}", col, m["eye_iris"],
                          (sx * 0.20, -0.532, 1.38), (0.106, 0.042, 0.130), rot=(0.06, 0, -sx * 0.34), u=26, v=18)
        pupil = add_sphere(f"EyeP_{side}", col, m["eye_pupil"],
                           (sx * 0.198, -0.556, 1.382), (0.068, 0.028, 0.088), rot=(0.06, 0, -sx * 0.34), u=22, v=14)
        hl1 = add_sphere(f"EyeH1_{side}", col, m["eye_white"],
                         (sx * 0.168 - 0.018, -0.578, 1.438), (0.034, 0.015, 0.038), u=14, v=10)
        hl2 = add_sphere(f"EyeH2_{side}", col, m["eye_white"],
                         (sx * 0.232 + 0.012, -0.572, 1.335), (0.016, 0.010, 0.018), u=12, v=8)
        lash = add_tube(f"Eyelash_{side}", col, m["brown"],
                        [(sx * 0.08, -0.528, 1.435), (sx * 0.20, -0.515, 1.522), (sx * 0.35, -0.425, 1.482)],
                        [0.018, 0.024, 0.016], segs=12)

        # Real pivoting curved eyelid shell wrapping tightly over eye sphere (upper hemisphere only!)
        lid = add_sphere(f"EyelidShell_{side}", col, m["eyelid"],
                         (sx * 0.222, -0.482, 1.388), (0.166, 0.098, 0.186), rot=(0.06, 0, -sx * 0.34), u=24, v=16)
        bm_l = bmesh.new()
        bm_l.from_mesh(lid.data)
        # Keep only the upper-front hood (z > 0.05 in local unit sphere) so rotating X closes smoothly over eye!
        del_l = [f for f in bm_l.faces if f.calc_center_median().z < 0.02 or f.calc_center_median().y > 0.25]
        bmesh.ops.delete(bm_l, geom=del_l, context="FACES")
        bmesh.ops.solidify(bm_l, geom=bm_l.faces[:], thickness=0.045)
        for f in bm_l.faces:
            f.smooth = True
        bm_l.to_mesh(lid.data)
        bm_l.free()
        groups[f"Eyelid_{side}"].append(lid)

        b_z = 1.49 if is_warrior else 1.48
        brow = add_tube(f"Brow_{side}", col, m["brown"],
                        [(sx * 0.055, -0.568, b_z - 0.025), (sx * 0.19, -0.552, b_z + 0.050),
                         (sx * 0.35, -0.465, b_z + 0.088)],
                        [0.028, 0.040, 0.022], segs=14)
        groups[f"Brow_{side}"].append(brow)
        groups["Head"].extend([cheek, sclera, iris, pupil, hl1, hl2, lash])

        # Smooth S-curved clubbed antennae
        pts = [(sx * (0.14 + 0.30 * (t ** 1.4)), -0.06 + 0.05 * t, 1.88 + 0.50 * math.sin(t * math.pi * 0.65))
               for t in [i / 9.0 for i in range(10)]]
        rads = [0.034 * (1 - 0.18 * (i / 9.0)) for i in range(10)]
        ant = add_tube(f"Ant_{side}", col, m["brown"], pts, rads, segs=14)
        club = add_sphere(f"AntClub_{side}", col, m["brown"], pts[-1], (0.068, 0.064, 0.066), u=18, v=12)
        groups[f"Antenna_{side}"].extend([ant, club])

    # 2. Metaball-fused plush cream-gold fur collar ruff + soft sculpted overlapping locks!
    mb = bpy.data.metaballs.new("BeeRuff_MB")
    mb.resolution = 0.085
    mb.render_resolution = 0.085
    mb.threshold = 0.62
    for i in range(12):
        ang = (2 * math.pi * i) / 12
        el = mb.elements.new(type="ELLIPSOID")
        el.co = (math.sin(ang) * 0.43, -math.cos(ang) * 0.40 + 0.04, 0.90 - 0.03 * (i % 2))
        el.radius = 0.145
        el.size_x = 1.15
        el.size_y = 1.15
        el.size_z = 0.85
    mobj = bpy.data.objects.new("BeeRuff_MBobj", mb)
    col.objects.link(mobj)
    bpy.context.view_layer.update()
    rmesh = bpy.data.meshes.new_from_object(mobj.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(mobj, do_unlink=True)
    bpy.data.metaballs.remove(mb, do_unlink=True)
    ruff_base = bpy.data.objects.new("Ruff_Fused", rmesh)
    ruff_base.data.materials.append(m["fur"])
    for p in ruff_base.data.polygons:
        p.use_smooth = True
    col.objects.link(ruff_base)
    groups["Body"].append(ruff_base)
    for i in range(10):
        ang = (2 * math.pi * (i + 0.5)) / 10
        cx, cy = math.sin(ang) * 0.44, -math.cos(ang) * 0.41 + 0.04
        tuft = add_tube(f"RuffLock_{i:02d}", col, m["fur_in"] if i % 2 == 0 else m["fur"],
                        [(cx * 0.86, cy * 0.86, 0.92), (cx * 1.15, cy * 1.15, 0.81), (cx * 1.24, cy * 1.24, 0.72)],
                        [0.088, 0.078, 0.022], segs=12)
        groups["Body"].append(tuft)

    # 3. Smooth plump striped torso & abdomen + fuzzy-edged bee stripes texture!
    torso = add_sphere("Torso", col, m["stripes"], (0, 0.06, 0.64), (0.42, 0.39, 0.38), u=32, v=20)
    groups["Body"].append(torso)

    abd = add_sphere("Abdomen", col, m["stripes"], (0, 0.38, 0.32), (0.47, 0.51, 0.62),
                     rot=(-0.92, 0, 0), u=40, v=26)
    for v in abd.data.vertices:
        if v.co.z < -0.25:
            t = (-v.co.z - 0.25) / 0.75
            s = max(0.20, 1.0 - 0.64 * (t ** 1.55))
            v.co.x *= s
            v.co.y *= s
    abd.data.update()
    stinger = add_cyl("Stinger", col, m["brown"], (0, 0.87, -0.02), rot=(2.05, 0, 0),
                      r1=0.085, r2=0.008, depth=0.34, segs=18)
    groups["Abdomen"].extend([abd, stinger])

    # Smooth bent chibi legs with rounded knee caps & plump feet
    for side, sx in (("R", -1.0), ("L", 1.0)):
        leg = add_tube(f"Leg_{side}", col, m["brown"],
                       [(sx * 0.21, 0.14, 0.34), (sx * 0.27, 0.07, 0.14), (sx * 0.25, 0.18, -0.04)],
                       [0.076, 0.064, 0.052], segs=14)
        foot = add_sphere(f"Foot_{side}", col, m["brown"], (sx * 0.25, 0.12, -0.07), (0.078, 0.108, 0.058), u=16, v=12)
        groups["Body"].extend([leg, foot])

    # 4. Smooth rounded translucent veined wings (separate SkinnedMesh with Mat_Wing!)
    groups["Wing_Upper_R"].append(add_smooth_veined_wing("WU_R", col, m["wing"], (-0.20, 0.40, 0.96), (1.12, 0.46, 0.54), 1.44, 0.64, -1))
    groups["Wing_Upper_L"].append(add_smooth_veined_wing("WU_L", col, m["wing"], (0.20, 0.40, 0.96), (1.12, -0.46, -0.54), 1.44, 0.64, 1))
    groups["Wing_Lower_R"].append(add_smooth_veined_wing("WL_R", col, m["wing"], (-0.20, 0.42, 0.74), (1.06, 0.10, 0.64), 1.02, 0.46, -1))
    groups["Wing_Lower_L"].append(add_smooth_veined_wing("WL_L", col, m["wing"], (0.20, 0.42, 0.74), (1.06, -0.10, -0.64), 1.02, 0.46, 1))
    return groups, mouth_grin_obj, mouth_sip_obj


def _add_dipper(col, m: dict, side_sign: float) -> tuple:
    base = Vector((side_sign * 0.64, -0.28, 0.38))
    axis = Vector((side_sign * 0.42, -0.10, 0.90)).normalized()
    rot_q = Vector((0, 0, 1)).rotation_difference(axis)
    rot_e = rot_q.to_euler("XYZ")
    along = lambda d: base + axis * d

    parts = [
        add_tube("Dipper_Shaft", col, m["wood"], [along(0.0), along(0.55), along(1.10)], [0.046, 0.048, 0.056], segs=18),
        add_sphere("Dipper_Pommel", col, m["wood"], along(-0.05), (0.092, 0.092, 0.092), u=20, v=14),
        add_cyl("Dipper_Core", col, m["wood"], along(1.14), rot_e, 0.11, 0.095, 0.36, segs=20),
    ]
    for i, (d, maj, min_r) in enumerate([(0.98, 0.128, 0.042), (1.06, 0.165, 0.044), (1.14, 0.180, 0.045),
                                        (1.22, 0.168, 0.044), (1.29, 0.140, 0.042)]):
        parts.append(add_torus(f"Dipper_Ring_{i}", col, m["wood"], along(d), rot_e, maj, min_r, 28, 14))

    tip_pos = along(1.26)
    cap_parts = [
        add_sphere("Cap_Main", col, m["honey"], tip_pos, (0.205, 0.195, 0.195), u=28, v=18),
        add_tube("Cap_Drip1", col, m["honey"],
                 [tip_pos + Vector((side_sign * 0.10, -0.06, -0.04)),
                  tip_pos + Vector((side_sign * 0.10, -0.06, -0.26)),
                  tip_pos + Vector((side_sign * 0.10, -0.06, -0.40))],
                 [0.056, 0.032, 0.052], segs=14),
        add_tube("Cap_Drip2", col, m["honey"],
                 [tip_pos + Vector((-side_sign * 0.05, -0.09, -0.06)),
                  tip_pos + Vector((-side_sign * 0.05, -0.09, -0.24))],
                 [0.042, 0.036], segs=12),
    ]
    cap_obj = join_objects(cap_parts, "DipperHoneyCap")
    cur_bak = bpy.context.scene.cursor.location.copy()
    bpy.context.scene.cursor.location = tip_pos
    bpy.ops.object.select_all(action="DESELECT")
    cap_obj.select_set(True)
    bpy.context.view_layer.objects.active = cap_obj
    with _view3d_override(cap_obj):
        bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
    bpy.context.scene.cursor.location = cur_bak
    return parts, cap_obj, tip_pos


def _build_warrior_gear(col, m: dict, g: dict):
    # Smooth Aviator Helmet dome with brow trim & cheek flaps
    helm = add_sphere("Helmet", col, m["helmet"], (0, 0.02, 1.42), (0.63, 0.59, 0.59), u=40, v=24)
    bm = bmesh.new()
    bm.from_mesh(helm.data)
    del_f = [f for f in bm.faces if (f.calc_center_median().y < -0.10 and f.calc_center_median().z < 0.25) or f.calc_center_median().z < -0.35]
    bmesh.ops.delete(bm, geom=del_f, context="FACES")
    bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=0.052)
    for f in bm.faces:
        f.smooth = True
    bm.to_mesh(helm.data)
    bm.free()
    g["Head"].append(helm)
    g["Head"].append(add_tube("Helm_Rim", col, m["helmet"],
                              [(-0.56, -0.18, 1.46), (-0.40, -0.44, 1.59), (0, -0.54, 1.64),
                               (0.40, -0.44, 1.59), (0.56, -0.18, 1.46)],
                              [0.036, 0.040, 0.042, 0.040, 0.036], segs=14))
    g["Head"].append(add_torus("Gog_Strap", col, m["leather"], (0, 0.02, 1.69), (0.30, 0, 0), 0.535, 0.036, 36, 12, (1.02, 0.96, 1.04)))
    for side, sx in (("R", -1.0), ("L", 1.0)):
        gx, gy, gz = sx * 0.23, -0.49, 1.81
        grot = (1.20, 0, -sx * 0.34)
        g["Head"].append(add_torus(f"GogRim_{side}", col, m["bronze"], (gx, gy, gz), grot, 0.168, 0.042, 28, 14))
        g["Head"].append(add_sphere(f"GogLens_{side}", col, m["lens"], (gx, gy - 0.02, gz), (0.155, 0.138, 0.062), grot, u=24, v=14))
        g["Head"].append(add_tube(f"EarFlap_{side}", col, m["leather"],
                                  [(sx * 0.56, -0.10, 1.38), (sx * 0.54, -0.15, 1.18), (sx * 0.49, -0.18, 1.02)],
                                  [0.042, 0.038, 0.026], segs=12))
    g["Head"].append(add_torus("Buckle", col, m["silver"], (-0.51, -0.18, 1.09), (0.12, 1.45, -0.22), 0.05, 0.016, 12, 8))

    # Leather X-chest harness + waist belt + golden hexagonal medallion (matches left-bee.webp!)
    g["Body"].append(add_torus("Harness_Belt", col, m["leather"], (0, 0.06, 0.52), (0.15, 0, 0), 0.385, 0.042, 32, 12))
    g["Body"].append(add_torus("Harness_X1", col, m["leather"], (0, 0.04, 0.68), (0.14, 0.58, 0.0), 0.415, 0.034, 30, 10))
    g["Body"].append(add_torus("Harness_X2", col, m["leather"], (0, 0.04, 0.68), (0.14, -0.58, 0.0), 0.415, 0.034, 30, 10))
    g["Body"].append(add_cyl("Chest_Hex", col, m["gold_trim"], (0, -0.375, 0.64), (1.42, 0, 0), 0.135, 0.125, 0.06, segs=6))
    g["Body"].append(add_cyl("Chest_Core", col, m["hex_bright"], (0, -0.40, 0.64), (1.42, 0, 0), 0.09, 0.085, 0.05, segs=6))

    # Right arm (-X): smooth heater shield with 3D glowing honeycomb cells & drips
    g["Arm_R"].append(add_tube("Arm_R", col, m["brown"], [(-0.32, 0.03, 0.70), (-0.50, -0.12, 0.60), (-0.64, -0.32, 0.55)], [0.072, 0.064, 0.058], segs=14))
    g["Arm_R"].append(add_sphere("Glove_R", col, m["gold_trim"], (-0.66, -0.35, 0.55), (0.115, 0.12, 0.11), u=20, v=14))
    s_piv, s_rot = Vector((-0.74, -0.44, 0.58)), Euler((0.12, -0.16, 0.52), "XYZ").to_matrix()
    def place_s(o, loc=(0, 0, 0), rot=(0, 0, 0)):
        o.location = s_piv + s_rot @ Vector(loc)
        o.rotation_euler = (s_rot @ Euler(rot, "XYZ").to_matrix()).to_euler("XYZ")
        g["Arm_R"].append(o)
    outline = [(0, 0.44), (0.31, 0.34), (0.33, 0.06), (0.23, -0.24), (0, -0.44), (-0.23, -0.24), (-0.33, 0.06), (-0.31, 0.34)]
    rim_pts = [(x, -0.04, z) for x, z in outline] + [(outline[0][0], -0.04, outline[0][1])]
    place_s(add_cyl("Shield_Plate", col, m["gold_trim"], r1=0.35, r2=0.34, depth=0.08, segs=12), loc=(0, 0.0, 0.0), rot=(math.pi * 0.5, 0, 0))
    place_s(add_tube("Shield_Rim", col, m["gold_trim"], rim_pts, [0.048] * len(rim_pts), segs=14, cap_ends=False))
    for r_i in range(-2, 3):
        for c_i in range(-2, 3):
            cx = c_i * 0.155 + (0.077 if r_i % 2 else 0.0)
            cz = r_i * 0.145
            if abs(cx) > 0.24 or cz > 0.30 or cz < -0.32:
                continue
            cell = add_cyl(f"Hex_{r_i}_{c_i}", col, m["hex_bright"] if (r_i + c_i) % 2 == 0 else m["hex_deep"],
                           r1=0.082, r2=0.075, depth=0.06, segs=6)
            place_s(cell, loc=(cx, -0.048, cz), rot=(math.pi * 0.5, 0, 0))
    place_s(add_tube("Shield_Drip", col, m["honey"], [(0.24, -0.07, -0.08), (0.25, -0.08, -0.24), (0.24, -0.08, -0.38)], [0.044, 0.028, 0.046], segs=14))

    g["Arm_L"].append(add_tube("Arm_L", col, m["brown"], [(0.32, 0.03, 0.70), (0.50, -0.10, 0.62), (0.65, -0.26, 0.58)], [0.072, 0.064, 0.058], segs=14))
    g["Arm_L"].append(add_sphere("Glove_L", col, m["gold_trim"], (0.66, -0.28, 0.58), (0.115, 0.115, 0.11), u=20, v=14))
    dp, cap_obj, tip_pos = _add_dipper(col, m, 1.0)
    g["Arm_L"].extend(dp)
    return cap_obj, tip_pos


def _build_brawler_gear(col, m: dict, g: dict):
    # Faithful to right-bee.webp: crimson-red tied martial-arts bandana (no turquoise stripe!)
    g["Head"].append(add_torus("Bandana", col, m["bandana"], (0, -0.01, 1.64), (0.14, 0, 0), 0.548, 0.078, 38, 16, (1.04, 0.96, 1.24)))
    g["Head"].append(add_torus("Bandana_Fold", col, m["bandana_dk"], (0, -0.01, 1.60), (0.16, 0, 0), 0.562, 0.018, 36, 10, (1.04, 0.96, 1.0)))
    g["Head"].append(add_sphere("Band_Knot", col, m["bandana_dk"], (0.52, 0.22, 1.58), (0.115, 0.10, 0.105), u=18, v=12))
    g["Head"].append(add_tube("Band_Tail1", col, m["bandana"], [(0.54, 0.24, 1.60), (0.82, 0.40, 1.74), (1.12, 0.54, 1.70)], [0.064, 0.084, 0.024], segs=14))
    g["Head"].append(add_tube("Band_Tail2", col, m["bandana_dk"], [(0.54, 0.24, 1.55), (0.80, 0.40, 1.40), (1.06, 0.56, 1.30)], [0.060, 0.076, 0.022], segs=14))

    g["Body"].append(add_torus("Martial_Belt", col, m["leather"], (0, 0.06, 0.52), (0.15, 0, 0), 0.39, 0.044, 32, 12))
    g["Arm_L"].append(add_tube("Arm_L", col, m["brown"], [(0.32, 0.06, 0.70), (0.54, 0.04, 0.62), (0.49, -0.22, 0.50)], [0.072, 0.064, 0.058], segs=14))
    g["Arm_L"].append(add_torus("Box_Cuff", col, m["coral_dk"], (0.49, -0.20, 0.51), (0.25, 1.35, -0.45), 0.11, 0.055, 24, 12))
    g["Arm_L"].append(add_sphere("Box_Fist", col, m["coral"], (0.36, -0.36, 0.50), (0.225, 0.205, 0.19), u=28, v=20))
    g["Arm_L"].append(add_torus("Box_Seam", col, m["coral_dk"], (0.36, -0.36, 0.50), (0.15, 0.12, -0.3), 0.205, 0.015, 28, 10))
    g["Arm_L"].append(add_sphere("Box_Thumb", col, m["coral"], (0.24, -0.31, 0.60), (0.095, 0.115, 0.082), u=20, v=14))

    g["Arm_R"].append(add_tube("Arm_R", col, m["brown"], [(-0.32, 0.04, 0.70), (-0.52, -0.10, 0.62), (-0.65, -0.26, 0.58)], [0.072, 0.064, 0.058], segs=14))
    g["Arm_R"].append(add_torus("Spike_Cuff", col, m["leather"], (-0.59, -0.18, 0.59), (0.2, 1.3, 0.4), 0.095, 0.042, 22, 12))
    for i in range(5):
        ang = (2 * math.pi * i) / 5
        g["Arm_R"].append(add_sphere(f"Stud_{i}", col, m["spike"],
                                     (-0.60, -0.18 + math.cos(ang) * 0.125, 0.59 + math.sin(ang) * 0.125),
                                     (0.032, 0.032, 0.032), u=12, v=8))
    g["Arm_R"].append(add_sphere("Glove_R", col, m["coral_dk"], (-0.66, -0.28, 0.58), (0.11, 0.11, 0.105), u=20, v=14))
    dp, cap_obj, tip_pos = _add_dipper(col, m, -1.0)
    g["Arm_R"].extend(dp)
    return cap_obj, tip_pos


def _rig_and_animate(col, rig_name: str, body_obj, wings_obj, cap_obj, mouth_grin_obj, mouth_sip_obj, tip_pos: Vector, dipper_side: float):
    arm_data = bpy.data.armatures.new(f"{rig_name}_ArmData")
    arm_obj = bpy.data.objects.new(rig_name, arm_data)
    col.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    with _view3d_override(arm_obj):
        bpy.ops.object.mode_set(mode="EDIT")
        eb = arm_data.edit_bones
        def b(name, head, tail, parent=None):
            bn = eb.new(name)
            bn.head, bn.tail = Vector(head), Vector(tail)
            if parent: bn.parent = eb[parent]
        b("Root", (0, 0, 0), (0, 0, 0.25))
        b("Body", (0, 0.06, 0.45), (0, 0.06, 0.85), "Root")
        b("Head", (0, -0.02, 0.96), (0, -0.02, 1.80), "Body")
        b("Eyelid_R", (-0.222, -0.482, 1.388), (-0.222, -0.58, 1.44), "Head")
        b("Eyelid_L", (0.222, -0.482, 1.388), (0.222, -0.58, 1.44), "Head")
        b("Brow_R", (-0.20, -0.53, 1.51), (-0.20, -0.62, 1.53), "Head")
        b("Brow_L", (0.20, -0.53, 1.51), (0.20, -0.62, 1.53), "Head")
        b("Antenna_R", (-0.14, -0.06, 1.88), (-0.42, 0.0, 2.34), "Head")
        b("Antenna_L", (0.14, -0.06, 1.88), (0.42, 0.0, 2.34), "Head")
        b("Abdomen", (0, 0.18, 0.50), (0, 0.82, 0.04), "Body")
        b("Wing_Upper_R", (-0.20, 0.40, 0.96), (-1.15, 0.85, 1.55), "Body")
        b("Wing_Upper_L", (0.20, 0.40, 0.96), (1.15, 0.85, 1.55), "Body")
        b("Wing_Lower_R", (-0.20, 0.42, 0.74), (-0.88, 0.85, 0.88), "Body")
        b("Wing_Lower_L", (0.20, 0.42, 0.74), (0.88, 0.85, 0.88), "Body")
        b("Arm_R", (-0.32, 0.04, 0.70), (-0.66, -0.30, 0.56), "Body")
        b("Arm_L", (0.32, 0.04, 0.70), (0.66, -0.30, 0.56), "Body")
        b("DipperTip", tip_pos, tip_pos + Vector((0, 0, 0.25)), "Arm_L" if dipper_side > 0 else "Arm_R")
        bpy.ops.object.mode_set(mode="OBJECT")

    for obj in (body_obj, wings_obj):
        obj.parent = arm_obj
        mod = obj.modifiers.new("Armature", "ARMATURE")
        mod.object = arm_obj

    def _parent_to_bone(child_obj, bone_name: str):
        wm = child_obj.matrix_world.copy()
        child_obj.parent = arm_obj
        child_obj.parent_type = "BONE"
        child_obj.parent_bone = bone_name
        pb_b = arm_obj.pose.bones[bone_name]
        bm = (arm_obj.matrix_world @ pb_b.matrix).copy()
        bm.translation = bm @ Vector((0, pb_b.length, 0))
        child_obj.matrix_parent_inverse = bm.inverted()
        child_obj.matrix_world = wm

    _parent_to_bone(cap_obj, "DipperTip")
    _parent_to_bone(mouth_grin_obj, "Head")
    _parent_to_bone(mouth_sip_obj, "Head")

    sc = bpy.context.scene
    sc.render.fps, sc.frame_start, sc.frame_end = 30, 1, 60
    arm_obj.animation_data_create()
    arm_obj.animation_data.action = bpy.data.actions.new(f"{rig_name}_HoverIdle")
    pb = arm_obj.pose.bones
    for bone in pb:
        bone.rotation_mode = "XYZ"
    for f in range(1, 62):
        t = (f - 1) / 60.0
        w1, w2, wf = 2 * math.pi * t, 4 * math.pi * t, 16 * math.pi * t
        pb["Body"].location = (0, 0, 0.08 * math.sin(w1))
        pb["Body"].rotation_euler = (0.04 * math.cos(w1), 0.03 * math.sin(w1), 0.03 * math.sin(w1))
        pb["Body"].keyframe_insert("location", frame=f)
        pb["Body"].keyframe_insert("rotation_euler", frame=f)
        pb["Head"].rotation_euler = (-0.04 * math.sin(w1), 0.04 * math.cos(w1), 0.04 * math.sin(w1))
        pb["Head"].keyframe_insert("rotation_euler", frame=f)
        # Natural sharp eye blink centered around frame 38 (t ~ 0.63): open = -1.10 (fully tucked), closed = +0.95 (shut)
        blink = max(0.0, 1.0 - (abs(t - 0.63) / 0.055) ** 2)
        lid_rx = -1.10 + 2.05 * blink
        for side in ("R", "L"):
            pb[f"Eyelid_{side}"].rotation_euler = (lid_rx, 0.0, 0.0)
            pb[f"Eyelid_{side}"].keyframe_insert("rotation_euler", frame=f)
            pb[f"Brow_{side}"].rotation_euler = (-0.06 * blink + 0.03 * math.sin(w1), 0.0, 0.0)
            pb[f"Brow_{side}"].keyframe_insert("rotation_euler", frame=f)
        pb["Abdomen"].rotation_euler = (0.09 * math.sin(w1 - 0.5), 0, 0)
        pb["Abdomen"].keyframe_insert("rotation_euler", frame=f)
        fu, fl = 0.52 * math.sin(wf), 0.42 * math.sin(wf - 0.4)
        for n, rx, rz in (("Wing_Upper_R", fu, 0.16 * math.sin(wf)), ("Wing_Upper_L", fu, -0.16 * math.sin(wf)),
                          ("Wing_Lower_R", fl, 0.12 * math.sin(wf - 0.4)), ("Wing_Lower_L", fl, -0.12 * math.sin(wf - 0.4))):
            pb[n].rotation_euler = (rx, 0, rz)
            pb[n].keyframe_insert("rotation_euler", frame=f)
        pb["Antenna_R"].rotation_euler = (0.15 * math.sin(w2), 0.06 * math.cos(w1), 0.08 * math.sin(w2))
        pb["Antenna_L"].rotation_euler = (0.15 * math.sin(w2 + 0.6), -0.06 * math.cos(w1), -0.08 * math.sin(w2 + 0.6))
        pb["Antenna_R"].keyframe_insert("rotation_euler", frame=f)
        pb["Antenna_L"].keyframe_insert("rotation_euler", frame=f)
        pb["Arm_R"].rotation_euler = (0.08 * math.sin(w1), 0, 0.05 * math.cos(w1))
        pb["Arm_L"].rotation_euler = (-0.08 * math.sin(w1), 0, -0.05 * math.cos(w1))
        pb["Arm_R"].keyframe_insert("rotation_euler", frame=f)
        pb["Arm_L"].keyframe_insert("rotation_euler", frame=f)
    sc.frame_set(1)


def build_one_bee(kind: str, out_glb: str, preview_path: str = "", out_blend: str = ""):
    _clear_scene_safely()
    col = bpy.data.collections.new("SmoothBee")
    studio_col = bpy.data.collections.new("Studio")
    bpy.context.scene.collection.children.link(col)
    bpy.context.scene.collection.children.link(studio_col)
    is_warrior = kind == "warrior"
    mats = _make_mats()
    groups, mouth_grin_obj, mouth_sip_obj = _build_chibi_core(col, mats, is_warrior)
    cap_obj, tip_pos = (_build_warrior_gear if is_warrior else _build_brawler_gear)(col, mats, groups)
    for bname, objs in groups.items():
        add_bone_weighted_group(objs, bname)
    body_obj = join_objects([o for k, v in groups.items() if not k.startswith("Wing_") for o in v], "Bee_Body")
    wings_obj = join_objects([o for k, v in groups.items() if k.startswith("Wing_") for o in v], "Bee_Wings")
    _rig_and_animate(col, "WarriorBee_Rig" if is_warrior else "BrawlerBee_Rig",
                     body_obj, wings_obj, cap_obj, mouth_grin_obj, mouth_sip_obj, tip_pos, 1.0 if is_warrior else -1.0)
    if out_blend:
        bpy.ops.file.pack_all()
        bpy.ops.wm.save_as_mainfile(filepath=out_blend)
    os.makedirs(os.path.dirname(out_glb), exist_ok=True)
    objs = list(col.objects)
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    kw = dict(filepath=out_glb, export_format="GLB", use_selection=False, export_yup=True,
              export_animations=True, export_skins=True, export_materials="EXPORT")
    with _view3d_override(objs[0]):
        try: bpy.ops.export_scene.gltf(**kw, export_image_format="WEBP")
        except TypeError: bpy.ops.export_scene.gltf(**kw)
    if preview_path:
        # Hide sip mouth in hero battle preview so the clean smile/grin shows!
        mouth_sip_obj.hide_render = True
        import studio
        cam = studio.setup_studio(studio_col)
        target = Vector((0, 0, 1.05))
        cam.location = Vector((1.65 if is_warrior else -1.65, -4.6, 1.45))
        cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()
        sc = bpy.context.scene
        sc.render.resolution_x, sc.render.resolution_y = 768, 768
        sc.render.filepath = preview_path
        bpy.ops.render.render(write_still=True)
    print(f"BUILT modular {kind}: {round(os.path.getsize(out_glb)/1024, 1)} KB")
    return {"kind": kind, "kb": round(os.path.getsize(out_glb) / 1024, 1), "preview": preview_path}


if __name__ == "__main__":
    repo = os.path.dirname(SCRIPT_DIR)
    models_dir = os.path.join(repo, "public", "assets", "models")
    pdir = sys.argv[sys.argv.index("--preview-dir") + 1] if "--preview-dir" in sys.argv else ""
    if pdir: os.makedirs(pdir, exist_ok=True)
    build_one_bee("warrior", os.path.join(models_dir, "warrior_bee.glb"), os.path.join(pdir, "preview_warrior.png") if pdir else "")
    build_one_bee("brawler", os.path.join(models_dir, "brawler_bee.glb"), os.path.join(pdir, "preview_brawler.png") if pdir else "")
