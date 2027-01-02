"""Build cohesive adorable chibi low-poly Warrior (Gold) & Brawler (Turquoise) Bees in Blender 5.3.

Outputs:
  - public/assets/models/warrior_bee.glb
  - public/assets/models/brawler_bee.glb
  - Preview sheet rendered to scratch path passed via -- --preview-dir <dir>
"""

import math
import os
import sys
import bpy
from mathutils import Vector, Euler

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from cute_bee_parts import (
    make_mat, make_striped_bee_mat, add_ico, add_sphere, add_cyl,
    add_torus, add_tube, add_facet_wing, add_bone_weighted_group,
    join_objects, apply_abdomen_uv,
)
from build_all import _clear_scene_safely


def _make_shared_mats() -> dict:
    return {
        "face": make_mat("Mat_CuteFace", "#FFC832", rough=0.58),
        "cheek": make_mat("Mat_CuteCheek", "#FF7E8F", rough=0.66),
        "fur": make_mat("Mat_CuteFur", "#FFE596", rough=0.78),
        "brown": make_mat("Mat_CuteChoco", "#3A1B0C", rough=0.46),
        "eye_white": make_mat("Mat_EyeWhite", "#FFFFFF", rough=0.14, coat=0.7),
        "eye_dark": make_mat("Mat_EyeDark", "#1F0E06", rough=0.08, coat=1.0),
        "eye_amber": make_mat("Mat_EyeAmber", "#A64B14", rough=0.14, coat=0.8),
        "mouth": make_mat("Mat_Mouth", "#5E1F18", rough=0.52),
        "stripes": make_striped_bee_mat("Mat_BeeStripes", "#FFB921", "#3B1C0B"),
        "wing": make_mat("Mat_Wing", "#BCEEFF", rough=0.12, coat=0.8,
                         em_c="#9EE6FF", em_s=0.14, alpha=0.48),
        "wood": make_mat("Mat_WoodStaff", "#9E622B", rough=0.64),
        "honey": make_mat("Mat_HoneyCap", "#FFB80C", rough=0.14, coat=0.95,
                          em_c="#FF9F00", em_s=0.35),
        "gold_trim": make_mat("Mat_GoldTrim", "#F5B822", rough=0.32, metal=0.25, coat=0.5),
        "helmet": make_mat("Mat_HelmetGold", "#D4841A", rough=0.42, metal=0.18, coat=0.35),
        "leather": make_mat("Mat_Leather", "#733A16", rough=0.58),
        "bronze": make_mat("Mat_Bronze", "#CFA042", rough=0.28, metal=0.72),
        "lens": make_mat("Mat_GoggleLens", "#5CD6FF", rough=0.06, coat=1.0,
                         em_c="#33B5E5", em_s=0.22),
        "hex_bright": make_mat("Mat_HexBright", "#FFAE12", rough=0.20, coat=0.8,
                               em_c="#FF9500", em_s=0.22),
        "hex_deep": make_mat("Mat_HexDeep", "#DF7408", rough=0.22, coat=0.8),
        "turq": make_mat("Mat_BrawlerTurq", "#14B8E8", rough=0.52, em_c="#0EA5E9", em_s=0.08),
        "turq_dark": make_mat("Mat_BrawlerTurqDark", "#0B7EA8", rough=0.58),
        "coral": make_mat("Mat_BrawlerCoral", "#FF682C", rough=0.28, coat=0.65),
        "coral_dark": make_mat("Mat_BrawlerCoralDark", "#D44014", rough=0.42),
        "spike": make_mat("Mat_BoneSpike", "#F2E6CE", rough=0.32, metal=0.3),
    }


def _build_chibi_core(col, m: dict, is_warrior: bool) -> tuple:
    """Build shared super-cute chibi bee body, big eyes, rosy cheeks, ruff, striped tummy, wings & dipper."""
    groups = {k: [] for k in (
        "Body", "Head", "Antenna_R", "Antenna_L", "Abdomen",
        "Arm_R", "Arm_L", "Wing_Upper_R", "Wing_Upper_L", "Wing_Lower_R", "Wing_Lower_L",
    )}

    # 1. Big adorable rounded chibi Head (~42% of character!)
    head = add_ico("Head_Main", col, m["face"], (0, -0.02, 1.38), (0.62, 0.56, 0.56), subdiv=2)
    nose = add_ico("Head_Nose", col, m["face"], (0, -0.58, 1.29), (0.068, 0.055, 0.048), subdiv=1)
    smile = add_tube("Head_Smile", col, m["mouth"],
                     [(-0.14, -0.53, 1.18), (-0.06, -0.57, 1.14), (0.06, -0.57, 1.14), (0.14, -0.53, 1.18)],
                     [0.018, 0.022, 0.022, 0.018], segs=6)
    groups["Head"].extend([head, nose, smile])

    # Soft rosy cheek blushes + oversized glossy chibi eyes with dual white catchlights!
    for side, sx in (("R", -1.0), ("L", 1.0)):
        cheek = add_ico(f"Cheek_{side}", col, m["cheek"],
                        (sx * 0.36, -0.46, 1.22), (0.115, 0.045, 0.068), rot=(0, 0, -sx * 0.5), subdiv=1)
        sclera = add_ico(f"EyeW_{side}", col, m["eye_white"],
                         (sx * 0.24, -0.49, 1.38), (0.152, 0.068, 0.174), rot=(0.06, 0, -sx * 0.36), subdiv=2)
        pupil = add_ico(f"EyeP_{side}", col, m["eye_dark"],
                        (sx * 0.22, -0.545, 1.385), (0.112, 0.040, 0.132), rot=(0.06, 0, -sx * 0.36), subdiv=2)
        iris = add_ico(f"EyeA_{side}", col, m["eye_amber"],
                       (sx * 0.22, -0.562, 1.320), (0.072, 0.022, 0.046), rot=(0.12, 0, -sx * 0.36), subdiv=1)
        hl1 = add_ico(f"EyeH1_{side}", col, m["eye_white"],
                      (sx * 0.185 - 0.02, -0.585, 1.442), (0.036, 0.016, 0.038), subdiv=1)
        hl2 = add_ico(f"EyeH2_{side}", col, m["eye_white"],
                      (sx * 0.255 + 0.01, -0.580, 1.335), (0.018, 0.012, 0.020), subdiv=1)
        brow_tilt = 0.28 if is_warrior else 0.36
        brow = add_tube(f"Brow_{side}", col, m["brown"],
                        [(sx * 0.08, -0.54, 1.51 - 0.02 * brow_tilt),
                         (sx * 0.22, -0.52, 1.565),
                         (sx * 0.37, -0.43, 1.585 + 0.02 * brow_tilt)],
                        [0.026, 0.034, 0.022], segs=6)
        groups["Head"].extend([cheek, sclera, pupil, iris, hl1, hl2, brow])

        # Bouncy clubbed low-poly antennae
        ant = add_tube(f"Ant_{side}", col, m["brown"],
                       [(sx * 0.16, -0.05, 1.88), (sx * 0.26, -0.04, 2.15), (sx * 0.40, 0.0, 2.34)],
                       [0.036, 0.030, 0.026], segs=6)
        club = add_ico(f"AntClub_{side}", col, m["brown"], (sx * 0.42, 0.01, 2.36), (0.072, 0.072, 0.072), subdiv=1)
        groups[f"Antenna_{side}"].extend([ant, club])

    # 2. Fluffy faceted cream-gold neck fur collar (12 plump tufts!)
    for i in range(12):
        ang = (2.0 * math.pi * i) / 12.0
        cx, cy = math.sin(ang) * 0.40, -math.cos(ang) * 0.36 + 0.02
        tuft = add_tube(f"Ruff_{i:02d}", col, m["fur"],
                        [(cx * 0.72, cy * 0.72, 0.94), (cx * 1.15, cy * 1.15, 0.87),
                         (cx * 1.42, cy * 1.42, 0.73 - 0.04 * (i % 2))],
                        [0.095, 0.11, 0.022], segs=6)
        groups["Body"].append(tuft)

    # 3. Plump striped torso & cute bouncy rear abdomen + crisp geometric dark-chocolate bee stripes!
    torso = add_ico("Torso", col, m["face"], (0, 0.06, 0.64), (0.44, 0.40, 0.38), subdiv=2)
    torso_stripe = add_torus("Torso_Stripe", col, m["brown"], (0, 0.06, 0.56), (0.08, 0, 0), 0.37, 0.058, 14, 6, (1.06, 0.98, 0.85))
    groups["Body"].extend([torso, torso_stripe])

    abd = add_sphere("Abdomen", col, m["face"], (0, 0.38, 0.34), (0.48, 0.52, 0.62),
                     rot=(-0.92, 0, 0), u=14, v=12, flat=True)
    for v in abd.data.vertices:
        if v.co.z < -0.25:
            t = (-v.co.z - 0.25) / 0.75
            s = max(0.22, 1.0 - 0.62 * (t ** 1.5))
            v.co.x *= s
            v.co.y *= s
    abd.data.update()
    # Assign crisp alternating honey-gold & espresso stripe bands directly to abdomen faces!
    abd.data.materials.append(m["brown"])
    for poly in abd.data.polygons:
        zc = poly.center.z
        if (-0.12 < zc < 0.14) or (-0.54 < zc < -0.32) or (zc < -0.76):
            poly.material_index = 1
        else:
            poly.material_index = 0
    stinger = add_cyl("Stinger", col, m["brown"], (0, 0.86, 0.02), rot=(2.05, 0, 0),
                      r1=0.095, r2=0.008, depth=0.34, segs=7)
    groups["Abdomen"].extend([abd, stinger])

    # Cute stubby hovering chibi legs
    for side, sx in (("R", -1.0), ("L", 1.0)):
        leg = add_tube(f"Leg_{side}", col, m["brown"],
                       [(sx * 0.22, 0.12, 0.36), (sx * 0.27, 0.08, 0.14), (sx * 0.25, 0.16, -0.02)],
                       [0.08, 0.068, 0.056], segs=6)
        foot = add_ico(f"Foot_{side}", col, m["brown"], (sx * 0.25, 0.12, -0.05), (0.082, 0.11, 0.06), subdiv=1)
        groups["Body"].extend([leg, foot])

    # 4. 4 Crystal-Faceted Translucent Low-Poly Wings (separate SkinnedMesh with Mat_Wing!)
    groups["Wing_Upper_R"].append(add_facet_wing("WU_R", col, m["wing"], (-0.22, 0.38, 0.96), (1.08, 0.42, 0.56), 1.38, 0.64, -1))
    groups["Wing_Upper_L"].append(add_facet_wing("WU_L", col, m["wing"], (0.22, 0.38, 0.96), (1.08, -0.42, -0.56), 1.38, 0.64, 1))
    groups["Wing_Lower_R"].append(add_facet_wing("WL_R", col, m["wing"], (-0.22, 0.40, 0.74), (1.02, 0.12, 0.66), 0.96, 0.46, -1))
    groups["Wing_Lower_L"].append(add_facet_wing("WL_L", col, m["wing"], (0.22, 0.40, 0.74), (1.02, -0.12, -0.66), 0.96, 0.46, 1))

    return groups


def _add_dipper(col, m: dict, side_sign: float) -> tuple:
    """Attach a chunky wooden honey dipper + separate glowing DipperHoneyCap mesh for runtime swelling!"""
    base = Vector((side_sign * 0.66, -0.26, 0.42))
    axis = Vector((side_sign * 0.42, -0.10, 0.90)).normalized()
    rot_q = Vector((0, 0, 1)).rotation_difference(axis)
    rot_e = rot_q.to_euler("XYZ")
    along = lambda d, off=(0, 0, 0): base + axis * d + rot_q @ Vector(off)

    parts = [
        add_tube("Dipper_Shaft", col, m["wood"], [along(-0.04), along(0.55), along(1.12)], [0.052, 0.054, 0.064], segs=7),
        add_ico("Dipper_Pommel", col, m["wood"], along(-0.08), (0.095, 0.095, 0.095), subdiv=1),
    ]
    for i, (d, maj, min_r) in enumerate([(0.98, 0.13, 0.045), (1.08, 0.17, 0.048), (1.18, 0.16, 0.048), (1.27, 0.12, 0.042)]):
        parts.append(add_torus(f"Dipper_Ring_{i}", col, m["wood"], along(d), rot_e, maj, min_r, 10, 6))

    # Separate named DipperHoneyCap sitting cleanly atop the wooden dipper rings!
    tip_pos = along(1.26)
    cap_parts = [
        add_ico("Cap_Main", col, m["honey"], tip_pos, (0.215, 0.205, 0.205), subdiv=2),
        add_tube("Cap_Drip1", col, m["honey"],
                 [tip_pos + Vector((side_sign * 0.12, -0.06, -0.08)),
                  tip_pos + Vector((side_sign * 0.12, -0.06, -0.36))], [0.062, 0.042], segs=7),
        add_ico("Cap_Drop", col, m["honey"], tip_pos + Vector((side_sign * 0.12, -0.06, -0.41)), (0.055, 0.055, 0.065), subdiv=1),
    ]
    cap_obj = join_objects(cap_parts, "DipperHoneyCap")
    # Re-center origin directly at tip_pos so scaling grows uniformly from the dipper bulb!
    cursor_bak = bpy.context.scene.cursor.location.copy()
    bpy.context.scene.cursor.location = tip_pos
    bpy.ops.object.select_all(action="DESELECT")
    cap_obj.select_set(True)
    bpy.context.view_layer.objects.active = cap_obj
    bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
    bpy.context.scene.cursor.location = cursor_bak
    return parts, cap_obj, tip_pos


def _build_warrior_gear(col, m: dict, g: dict):
    """Gold aviator helmet, sky-blue goggles, honey harness, heater shield (-X), honey dipper (+X)."""
    # Helmet cap sitting snugly on chibi forehead
    helm = add_ico("Helmet_Dome", col, m["helmet"], (0, 0.03, 1.48), (0.67, 0.61, 0.56), subdiv=2)
    for f in [f for f in helm.data.polygons if f.center.y < -0.08 and f.center.z < 0.18]:
        pass
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(helm.data)
    del_f = [f for f in bm.faces if (f.calc_center_median().y < -0.10 and f.calc_center_median().z < 0.24) or f.calc_center_median().z < -0.38]
    bmesh.ops.delete(bm, geom=del_f, context="FACES")
    bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=0.055)
    bm.to_mesh(helm.data)
    bm.free()
    g["Head"].append(helm)
    g["Head"].append(add_torus("Goggle_Strap", col, m["leather"], (0, 0.02, 1.72), (0.30, 0, 0), 0.545, 0.042, 16, 6, (1.03, 0.96, 1.02)))
    for side, sx in (("R", -1.0), ("L", 1.0)):
        gx, gy, gz = sx * 0.24, -0.50, 1.84
        grot = (1.18, 0, -sx * 0.34)
        g["Head"].append(add_torus(f"GogRim_{side}", col, m["bronze"], (gx, gy, gz), grot, 0.175, 0.048, 12, 6))
        g["Head"].append(add_ico(f"GogLens_{side}", col, m["lens"], (gx, gy - 0.02, gz), (0.16, 0.15, 0.065), grot, subdiv=1))
        g["Head"].append(add_tube(f"EarFlap_{side}", col, m["leather"], [(sx * 0.60, -0.08, 1.40), (sx * 0.55, -0.16, 1.06)], [0.058, 0.042], segs=6))

    # Leather harness & golden hex chest badge
    g["Body"].append(add_torus("Harness_Belt", col, m["leather"], (0, 0.06, 0.54), (0.15, 0, 0), 0.41, 0.048, 14, 6))
    g["Body"].append(add_cyl("Chest_Hex", col, m["gold_trim"], (0, -0.37, 0.66), (1.42, 0, 0), 0.145, 0.13, 0.07, segs=6))
    g["Body"].append(add_cyl("Chest_HexCore", col, m["hex_bright"], (0, -0.40, 0.66), (1.42, 0, 0), 0.095, 0.09, 0.05, segs=6))

    # Right arm (-X) holding golden honeycomb heater shield
    g["Arm_R"].append(add_tube("Arm_R", col, m["brown"], [(-0.34, 0.04, 0.72), (-0.54, -0.14, 0.60), (-0.68, -0.34, 0.56)], [0.08, 0.07, 0.065], segs=6))
    g["Arm_R"].append(add_ico("Glove_R", col, m["gold_trim"], (-0.70, -0.36, 0.56), (0.125, 0.13, 0.12), subdiv=1))
    s_piv = Vector((-0.78, -0.46, 0.60))
    s_rot = Euler((0.12, -0.16, 0.48), "XYZ").to_matrix()
    def place_s(o, loc=(0, 0, 0), rot=(0, 0, 0)):
        o.location = s_piv + s_rot @ Vector(loc)
        o.rotation_euler = (s_rot @ Euler(rot, "XYZ").to_matrix()).to_euler("XYZ")
        g["Arm_R"].append(o)
    place_s(add_cyl("Shield_Body", col, m["gold_trim"], r1=0.38, r2=0.34, depth=0.09, segs=6), rot=(math.pi * 0.5, 0, 0))
    place_s(add_cyl("Shield_Core", col, m["hex_bright"], r1=0.29, r2=0.27, depth=0.095, segs=6), loc=(0, -0.025, 0), rot=(math.pi * 0.5, 0, 0))
    place_s(add_cyl("Shield_Ring", col, m["hex_deep"], r1=0.17, r2=0.16, depth=0.105, segs=6), loc=(0, -0.04, 0), rot=(math.pi * 0.5, 0, 0))
    place_s(add_tube("Shield_Drip", col, m["honey"], [(0.22, -0.06, -0.12), (0.22, -0.07, -0.36)], [0.055, 0.04], segs=6))

    # Left arm (+X) holding honey dipper
    g["Arm_L"].append(add_tube("Arm_L", col, m["brown"], [(0.34, 0.04, 0.72), (0.54, -0.12, 0.62), (0.68, -0.28, 0.58)], [0.08, 0.07, 0.065], segs=6))
    g["Arm_L"].append(add_ico("Glove_L", col, m["gold_trim"], (0.69, -0.29, 0.58), (0.125, 0.125, 0.12), subdiv=1))
    dip_parts, cap_obj, tip_pos = _add_dipper(col, m, 1.0)
    g["Arm_L"].extend(dip_parts)
    return cap_obj, tip_pos


def _build_brawler_gear(col, m: dict, g: dict):
    """Turquoise fighter headband + fluttering tails + turquoise sash, boxing glove (+X), honey dipper (-X)."""
    g["Head"].append(add_torus("Bandana", col, m["turq"], (0, 0.0, 1.62), (0.14, 0, 0), 0.585, 0.095, 16, 6, (1.06, 0.98, 1.18)))
    g["Head"].append(add_torus("Bandana_Trim", col, m["coral"], (0, 0.0, 1.56), (0.16, 0, 0), 0.615, 0.025, 16, 6, (1.06, 0.98, 1.0)))
    g["Head"].append(add_ico("Bandana_Knot", col, m["turq_dark"], (0.55, 0.24, 1.60), (0.12, 0.11, 0.11), subdiv=1))
    g["Head"].append(add_tube("Band_Tail1", col, m["turq"], [(0.56, 0.26, 1.62), (0.86, 0.44, 1.76), (1.14, 0.58, 1.72)], [0.075, 0.09, 0.032], segs=6))
    g["Head"].append(add_tube("Band_Tail2", col, m["turq_dark"], [(0.56, 0.26, 1.57), (0.84, 0.45, 1.44), (1.08, 0.60, 1.32)], [0.07, 0.082, 0.028], segs=6))

    # Matching turquoise chest/waist sash so Right Team reads unmistakably!
    g["Body"].append(add_torus("Fighter_Sash", col, m["turq"], (0, 0.06, 0.54), (0.15, 0, 0), 0.42, 0.062, 14, 6))
    g["Body"].append(add_cyl("Chest_Badge", col, m["turq_dark"], (0, -0.37, 0.66), (1.42, 0, 0), 0.135, 0.12, 0.065, segs=6))
    g["Body"].append(add_cyl("Chest_BadgeCore", col, m["coral"], (0, -0.40, 0.66), (1.42, 0, 0), 0.085, 0.08, 0.05, segs=6))

    # Left arm (+X) chunky coral-orange boxing glove
    g["Arm_L"].append(add_tube("Arm_L", col, m["brown"], [(0.34, 0.06, 0.72), (0.56, 0.02, 0.64), (0.50, -0.24, 0.52)], [0.08, 0.07, 0.065], segs=6))
    g["Arm_L"].append(add_torus("Box_Cuff", col, m["turq"], (0.50, -0.22, 0.53), (0.25, 1.3, -0.4), 0.12, 0.06, 10, 6))
    g["Arm_L"].append(add_ico("Box_Fist", col, m["coral"], (0.37, -0.39, 0.52), (0.23, 0.21, 0.195), subdiv=2))
    g["Arm_L"].append(add_ico("Box_Thumb", col, m["coral_dark"], (0.25, -0.34, 0.62), (0.105, 0.12, 0.09), subdiv=1))

    # Right arm (-X) spiked cuff + honey dipper
    g["Arm_R"].append(add_tube("Arm_R", col, m["brown"], [(-0.34, 0.04, 0.72), (-0.54, -0.12, 0.62), (-0.68, -0.28, 0.58)], [0.08, 0.07, 0.065], segs=6))
    g["Arm_R"].append(add_torus("Spike_Cuff", col, m["leather"], (-0.61, -0.20, 0.59), (0.2, 1.3, 0.4), 0.10, 0.045, 10, 6))
    for i in range(4):
        ang = i * (math.pi * 0.5)
        g["Arm_R"].append(add_cyl(f"Spike_{i}", col, m["spike"],
                                  (-0.62, -0.20 + math.cos(ang) * 0.12, 0.59 + math.sin(ang) * 0.12),
                                  (math.pi * 0.5 - ang, 0, 0), 0.028, 0.004, 0.07, segs=5))
    g["Arm_R"].append(add_ico("Glove_R", col, m["coral_dark"], (-0.69, -0.29, 0.58), (0.12, 0.12, 0.115), subdiv=1))
    dip_parts, cap_obj, tip_pos = _add_dipper(col, m, -1.0)
    g["Arm_R"].extend(dip_parts)
    return cap_obj, tip_pos


def _rig_and_animate(col, rig_name: str, body_obj, wings_obj, cap_obj, tip_pos: Vector, dipper_side: float):
    arm_data = bpy.data.armatures.new(f"{rig_name}_ArmData")
    arm_obj = bpy.data.objects.new(rig_name, arm_data)
    col.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm_data.edit_bones

    def b(name, head, tail, parent=None):
        bn = eb.new(name)
        bn.head, bn.tail = Vector(head), Vector(tail)
        if parent:
            bn.parent = eb[parent]

    b("Root", (0, 0, 0), (0, 0, 0.25))
    b("Body", (0, 0.06, 0.45), (0, 0.06, 0.85), "Root")
    b("Head", (0, -0.02, 0.96), (0, -0.02, 1.80), "Body")
    b("Antenna_R", (-0.16, -0.05, 1.86), (-0.42, 0.01, 2.36), "Head")
    b("Antenna_L", (0.16, -0.05, 1.86), (0.42, 0.01, 2.36), "Head")
    b("Abdomen", (0, 0.18, 0.50), (0, 0.82, 0.06), "Body")
    b("Wing_Upper_R", (-0.22, 0.38, 0.96), (-1.15, 0.85, 1.55), "Body")
    b("Wing_Upper_L", (0.22, 0.38, 0.96), (1.15, 0.85, 1.55), "Body")
    b("Wing_Lower_R", (-0.22, 0.40, 0.74), (-0.88, 0.85, 0.88), "Body")
    b("Wing_Lower_L", (0.22, 0.40, 0.74), (0.88, 0.85, 0.88), "Body")
    b("Arm_R", (-0.34, 0.04, 0.72), (-0.70, -0.32, 0.56), "Body")
    b("Arm_L", (0.34, 0.04, 0.72), (0.70, -0.32, 0.56), "Body")
    dip_parent = "Arm_L" if dipper_side > 0 else "Arm_R"
    b("DipperTip", tip_pos, tip_pos + Vector((0, 0, 0.25)), dip_parent)
    bpy.ops.object.mode_set(mode="OBJECT")

    for obj in (body_obj, wings_obj):
        obj.parent = arm_obj
        mod = obj.modifiers.new("Armature", "ARMATURE")
        mod.object = arm_obj

    # Bind DipperHoneyCap rigidly to DipperTip bone while keeping its own clean node name!
    wm = cap_obj.matrix_world.copy()
    cap_obj.parent = arm_obj
    cap_obj.parent_type = "BONE"
    cap_obj.parent_bone = "DipperTip"
    pb_tip = arm_obj.pose.bones["DipperTip"]
    bm = (arm_obj.matrix_world @ pb_tip.matrix).copy()
    bm.translation = bm @ Vector((0, pb_tip.length, 0))
    cap_obj.matrix_parent_inverse = bm.inverted()
    cap_obj.matrix_world = wm

    # Seamless 60-frame @ 30fps lively hover loop
    scene = bpy.context.scene
    scene.render.fps, scene.frame_start, scene.frame_end = 30, 1, 60
    action = bpy.data.actions.new(f"{rig_name}_HoverIdle")
    arm_obj.animation_data_create()
    arm_obj.animation_data.action = action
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
        pb["Abdomen"].rotation_euler = (0.09 * math.sin(w1 - 0.5), 0, 0)
        pb["Abdomen"].keyframe_insert("rotation_euler", frame=f)

        fu, fl = 0.52 * math.sin(wf), 0.42 * math.sin(wf - 0.4)
        for n, rx, rz in (("Wing_Upper_R", fu, 0.16 * math.sin(wf)),
                          ("Wing_Upper_L", fu, -0.16 * math.sin(wf)),
                          ("Wing_Lower_R", fl, 0.12 * math.sin(wf - 0.4)),
                          ("Wing_Lower_L", fl, -0.12 * math.sin(wf - 0.4))):
            pb[n].rotation_euler = (rx, 0, rz)
            pb[n].keyframe_insert("rotation_euler", frame=f)

        pb["Antenna_R"].rotation_euler = (0.16 * math.sin(w2), 0.07 * math.cos(w1), 0.08 * math.sin(w2))
        pb["Antenna_L"].rotation_euler = (0.16 * math.sin(w2 + 0.6), -0.07 * math.cos(w1), -0.08 * math.sin(w2 + 0.6))
        pb["Antenna_R"].keyframe_insert("rotation_euler", frame=f)
        pb["Antenna_L"].keyframe_insert("rotation_euler", frame=f)

        pb["Arm_R"].rotation_euler = (0.09 * math.sin(w1), 0, 0.06 * math.cos(w1))
        pb["Arm_L"].rotation_euler = (-0.09 * math.sin(w1), 0, -0.06 * math.cos(w1))
        pb["Arm_R"].keyframe_insert("rotation_euler", frame=f)
        pb["Arm_L"].keyframe_insert("rotation_euler", frame=f)
    scene.frame_set(1)
    return arm_obj


def build_one_bee(kind: str, out_glb: str, preview_path: str = ""):
    _clear_scene_safely()
    col = bpy.data.collections.new("CuteBee")
    studio_col = bpy.data.collections.new("Studio")
    bpy.context.scene.collection.children.link(col)
    bpy.context.scene.collection.children.link(studio_col)

    is_warrior = kind == "warrior"
    mats = _make_shared_mats()
    groups = _build_chibi_core(col, mats, is_warrior)
    cap_obj, tip_pos = (_build_warrior_gear if is_warrior else _build_brawler_gear)(col, mats, groups)

    for bname, objs in groups.items():
        add_bone_weighted_group(objs, bname)

    body_parts = []
    wing_parts = []
    for bname, objs in groups.items():
        if bname.startswith("Wing_"):
            wing_parts.extend(objs)
        else:
            body_parts.extend(objs)

    body_obj = join_objects(body_parts, "Bee_Body")
    wings_obj = join_objects(wing_parts, "Bee_Wings")
    rig_name = "WarriorBee_Rig" if is_warrior else "BrawlerBee_Rig"
    _rig_and_animate(col, rig_name, body_obj, wings_obj, cap_obj, tip_pos, 1.0 if is_warrior else -1.0)

    os.makedirs(os.path.dirname(out_glb), exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    for o in col.objects:
        o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=out_glb,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_animations=True,
        export_skins=True,
        export_materials="EXPORT",
    )

    if preview_path:
        import studio
        cam = studio.setup_studio(studio_col)
        target = Vector((0, 0, 1.05))
        cam.location = Vector((1.65 if is_warrior else -1.65, -4.6, 1.45))
        cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()
        sc = bpy.context.scene
        sc.render.resolution_x, sc.render.resolution_y = 640, 640
        sc.render.filepath = preview_path
        bpy.ops.render.render(write_still=True)

    kb = round(os.path.getsize(out_glb) / 1024, 1)
    print(f"BUILT {kind}: {out_glb} ({kb} KB)")


if __name__ == "__main__":
    repo = os.path.dirname(SCRIPT_DIR)
    models_dir = os.path.join(repo, "public", "assets", "models")
    preview_dir = ""
    if "--preview-dir" in sys.argv:
        preview_dir = sys.argv[sys.argv.index("--preview-dir") + 1]
        os.makedirs(preview_dir, exist_ok=True)
    build_one_bee("warrior", os.path.join(models_dir, "warrior_bee.glb"),
                  os.path.join(preview_dir, "preview_warrior.png") if preview_dir else "")
    build_one_bee("brawler", os.path.join(models_dir, "brawler_bee.glb"),
                  os.path.join(preview_dir, "preview_brawler.png") if preview_dir else "")
