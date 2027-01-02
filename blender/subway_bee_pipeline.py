"""Subway Surfers Hybrid Bee Pipeline: Hunyuan3D core + Triplanar AO PBR + modular props + 13-bone rig."""

from __future__ import annotations

import math, os, sys
import bpy
from mathutils import Vector, Euler

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import textures as bee_tex
import studio
from build_all import _clear_scene_safely
from cute_bee_parts import (
    make_mat, make_textured_mat, add_sphere, add_cyl, add_torus,
    add_tube, add_smooth_veined_wing, add_bone_weighted_group, join_objects,
)
from subway_bake_utils import _view3d_override, remesh_and_unwrap_core, build_triplanar_ao_pbr_material, bake_cycles_warm_ao_atlas
from subway_bee_face_morphs import add_bee_face_morphs, build_sip_straw


def _make_prop_mats() -> dict:
    return {
        "wing": make_textured_mat("Mat_Wing", bee_tex.make_wing_texture(), rough=0.34, sheen=0.0, coat=0.0,
                                  alpha_from_img=True),
        "wood": make_textured_mat("Mat_WoodStaff", bee_tex.make_wood_texture(), rough=0.68, sheen=0.0),
        "honey": make_mat("Mat_HoneyCap", "#F59E0B", rough=0.40),
        "honey_deep": make_mat("Mat_HoneyDeep", "#C46204", rough=0.46),
        "gold_trim": make_mat("Mat_GoldTrim", "#E5A014", rough=0.44, metal=0.22),
        "bronze_rim": make_mat("Mat_BronzeRim", "#9C5B14", rough=0.52, metal=0.32),
        "shield_bg": make_mat("Mat_ShieldBg", "#7A3B08", rough=0.64),
        "hex_bright": make_mat("Mat_HexBright", "#FFB612", rough=0.42),
        "strap": make_mat("Mat_ShieldStrap", "#4D220B", rough=0.72),
        "hex_deep": make_mat("Mat_HexDeep", "#CC5A04", rough=0.48),
    }


def _import_core_normalized(glb_path: str, col, obj_name: str, yaw_deg: float, height: float = 2.38, z_base: float = -0.08):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=glb_path)
    imported = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in imported if o.type == "MESH"]
    bpy.ops.object.select_all(action="DESELECT")
    for m in meshes: m.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1: bpy.ops.object.join()
    core = bpy.context.view_layer.objects.active
    for o in imported:
        if o != core and o.name in bpy.data.objects: bpy.data.objects.remove(o, do_unlink=True)

    core.name, core.parent = obj_name, None
    for c in list(core.users_collection): c.objects.unlink(core)
    col.objects.link(core)

    bpy.ops.object.select_all(action="DESELECT")
    core.select_set(True)
    bpy.context.view_layer.objects.active = core
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if abs(yaw_deg) > 1e-3:
        core.rotation_euler = (0.0, 0.0, math.radians(yaw_deg))
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)

    vs = [v.co for v in core.data.vertices]
    cx = (min(v.x for v in vs) + max(v.x for v in vs)) * 0.5
    cy = (min(v.y for v in vs) + max(v.y for v in vs)) * 0.5
    zmin, zmax = min(v.z for v in vs), max(v.z for v in vs)
    scale = height / max(1e-5, zmax - zmin)
    for v in core.data.vertices:
        v.co.x, v.co.y, v.co.z = (v.co.x - cx) * scale, (v.co.y - cy) * scale, (v.co.z - zmin) * scale + z_base
    # Re-center Y on the head/upper body first so rear tail length never offsets tuck or wing roots!
    head_ys = [v.co.y for v in core.data.vertices if v.co.z > z_base + 0.55 * height]
    if head_ys:
        hy_mid = (min(head_ys) + max(head_ys)) * 0.5
        for v in core.data.vertices:
            v.co.y -= hy_mid
    if "Warrior" in obj_name:
        for v in core.data.vertices:
            if v.co.y > 0.24 and v.co.z < 1.02:
                extra = v.co.y - 0.24
                t = max(0.0, min(1.0, (1.02 - v.co.z) / 0.22))
                compressed = 0.24 + 0.28 * math.tanh(extra / 0.28)
                v.co.y = v.co.y * (1.0 - t) + compressed * t
                v.co.z += 0.05 * t * math.tanh(extra / 0.28)
    core.data.update()
    return core


def _detect_anchors(core: bpy.types.Object) -> dict:
    vs = [v.co for v in core.data.vertices]
    xmin, xmax = min(v.x for v in vs), max(v.x for v in vs)
    zmin, zmax = min(v.z for v in vs), max(v.z for v in vs)
    h = zmax - zmin
    mean_v = lambda pts, fb: (sum(pts, Vector((0, 0, 0))) / float(len(pts))) if pts else Vector(fb)

    # Lower closed fist centers strictly below wrist cuff (z in 0.20*h..0.30*h)
    hr = [v for v in vs if v.x < -0.45 and zmin + 0.20 * h < v.z < zmin + 0.30 * h]
    hl = [v for v in vs if v.x > 0.45 and zmin + 0.20 * h < v.z < zmin + 0.30 * h]
    back_hi = sorted(v.y for v in vs if abs(v.x) < 0.16 and zmin + 0.40 * h < v.z < zmin + 0.46 * h and v.y > 0.0)
    back_lo = sorted(v.y for v in vs if abs(v.x) < 0.16 and zmin + 0.32 * h < v.z < zmin + 0.39 * h and v.y > 0.0)
    abd_pts = sorted([v for v in vs if v.y > 0.18 and zmin + 0.10 * h < v.z < zmin + 0.34 * h], key=lambda p: p.y, reverse=True)[:24]
    pick_y = lambda arr, fb: min(0.28, arr[int(len(arr) * 0.75)]) if arr else fb
    return {
        "xmin": xmin, "xmax": xmax, "zmin": zmin, "zmax": zmax, "h": h,
        "hand_r": mean_v(hr, (-0.60, -0.22, zmin + 0.26 * h)),
        "hand_l": mean_v(hl, (0.60, -0.22, zmin + 0.26 * h)),
        "back_y_hi": pick_y(back_hi, 0.22),
        "back_y_lo": pick_y(back_lo, 0.22),
        "wing_z_hi": zmin + 0.43 * h, "wing_z_lo": zmin + 0.35 * h,
        "neck_z": zmin + 0.47 * h, "head_top_z": zmin + 0.84 * h,
        "abd_tail": mean_v(abd_pts, (0.0, 0.72, zmin + 0.18 * h)),
    }


def _smoothstep(edge0: float, edge1: float, x: float) -> float:
    t = max(0.0, min(1.0, (x - edge0) / (edge1 - edge0))) if abs(edge1 - edge0) > 1e-6 else 0.0
    return t * t * (3.0 - 2.0 * t)


def _pose_fist_for_staff(core: bpy.types.Object, s: float) -> tuple[Vector, Vector]:
    """Bend wand-arm fist slightly forward/outward (post-bake so UVs stay crisp) and return (grip_center, axis)."""
    piv = Vector((s * 0.50, -0.14, 0.68))
    for v in core.data.vertices:
        if s * v.co.x > 0.36 and v.co.z < 0.78:
            w = _smoothstep(0.74, 0.56, v.co.z) * _smoothstep(0.36, 0.48, s * v.co.x)
            if w > 1e-4:
                rot = Euler((-0.36 * w, s * 0.20 * w, -s * 0.16 * w), "XYZ").to_matrix()
                v.co = piv + rot @ (v.co - piv)
    core.data.update()
    fpts = [v.co for v in core.data.vertices if s * v.co.x > 0.46 and v.co.z < 0.62]
    grip_center = (sum(fpts, Vector((0, 0, 0))) / float(len(fpts))) if fpts else Vector((s * 0.61, -0.26, 0.52))
    axis = Vector((s * 0.26, -0.40, 0.88)).normalized()
    grip = grip_center + Vector((-s * 0.015, -0.025, 0.0))
    return grip, axis


def _build_coaxial_honey_cap(col, mat, base: Vector, axis: Vector, s: float) -> bpy.types.Object:
    """Build a watertight coaxial viscous honey cap + 2 seamless single-piece teardrop drips along axis."""
    import bmesh
    up = axis.normalized()
    ref = Vector((0, -1, 0)) if abs(up.dot(Vector((0, -1, 0)))) < 0.9 else Vector((1, 0, 0))
    u_ax = up.cross(ref).normalized()
    v_ax = up.cross(u_ax).normalized()
    if v_ax.y > 0: u_ax, v_ax = -u_ax, -v_ax  # keep +v_ax facing front (-Y)

    # Lathe profile wrapping smoothly from wavy hem (d~1.11, r=0.228) over Ring_3/Ring_4 to dome apex (d=1.355)
    segs_t, rings_p = 36, 10
    bm = bmesh.new()
    ring_verts = []
    for ri in range(rings_p + 1):
        f = ri / float(rings_p)
        row = []
        for ti in range(segs_t):
            th = 2.0 * math.pi * ti / float(segs_t)
            wave = 0.032 * math.sin(3.0 * th + 0.6 * s) + 0.022 * math.cos(2.0 * th - 0.5)
            d_hem = 1.125 + wave
            if f < 0.12:
                # Smooth tucked underside lip closing into Dipper_Core
                lt = f / 0.12
                r, d = 0.095 + lt * (0.228 - 0.095), 1.155 + lt * (d_hem - 1.155)
            else:
                st = (f - 0.12) / 0.88
                ang = st * (math.pi * 0.5)
                r = max(0.002, 0.236 * math.cos(ang) ** 0.52)
                d = d_hem + (1.42 - d_hem) * math.sin(ang) ** 0.68
            pt = base + up * d + (u_ax * math.cos(th) + v_ax * math.sin(th)) * r
            row.append(bm.verts.new(pt))
        ring_verts.append(row)
    for ri in range(rings_p):
        for ti in range(segs_t):
            tn = (ti + 1) % segs_t
            bm.faces.new((ring_verts[ri][ti], ring_verts[ri][tn], ring_verts[ri + 1][tn], ring_verts[ri + 1][ti]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for face in bm.faces: face.smooth = True
    mesh = bpy.data.meshes.new("Cap_Main"); bm.to_mesh(mesh); bm.free()
    cap_main = bpy.data.objects.new("Cap_Main", mesh); cap_main.data.materials.append(mat); col.objects.link(cap_main)

    # Seamless single-piece teardrop honey drips rooted inside the wavy cap hem, curving straight down -Z
    def make_drip(name: str, th: float, length: float, scale_r: float):
        dir_r = (u_ax * math.cos(th) + v_ax * math.sin(th)).normalized()
        top = base + up * 1.165 + dir_r * 0.206
        p1 = top + dir_r * 0.014 + Vector((0, 0, -length * 0.14))
        pts = [top, p1] + [p1 + Vector((0, 0, -length * t)) for t in (0.18, 0.38, 0.56, 0.70, 0.82)]
        rads = [r * scale_r for r in (0.048, 0.040, 0.025, 0.022, 0.042, 0.050, 0.014)]
        return add_tube(name, col, mat, pts, rads, segs=16, cap_ends=True)

    d1 = make_drip("Cap_Drip1", 0.52 * s, 0.34, 1.0)
    d2 = make_drip("Cap_Drip2", 2.15 * s, 0.23, 0.84)
    tip = base + up * 1.22
    cap = join_objects([cap_main, d1, d2], "DipperHoneyCap")
    bake_cycles_warm_ao_atlas(cap, "DipperHoneyCap", size=512, rough_base=0.44, coat=0.0, ao_samples=12)
    cur_bak = bpy.context.scene.cursor.location.copy()
    bpy.context.scene.cursor.location = tip
    bpy.ops.object.select_all(action="DESELECT"); cap.select_set(True)
    bpy.context.view_layer.objects.active = cap
    with _view3d_override(cap):
        bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
    bpy.context.scene.cursor.location = cur_bak
    return cap, tip


def _add_dipper(col, m: dict, grip: Vector, axis: Vector, s: float):
    base = grip - axis * 0.34
    rot_e = Vector((0, 0, 1)).rotation_difference(axis).to_euler("XYZ")
    along = lambda d: base + axis * d
    parts = [
        add_tube("Dipper_Shaft", col, m["wood"], [along(0.0), along(0.62), along(1.22)], [0.043, 0.045, 0.050], segs=18),
        add_sphere("Dipper_Pommel", col, m["wood"], along(-0.05), (0.088, 0.088, 0.088), u=18, v=12),
        add_torus("Dipper_PommelRing", col, m["gold_trim"], along(0.02), rot_e, 0.062, 0.018, 22, 10),
        # Leather grip wrap + dual brass collars framing the fist
        add_cyl("Dipper_LeatherWrap", col, m["strap"], along(0.34), rot_e, 0.053, 0.053, 0.24, segs=18),
        add_torus("Dipper_CollarLo", col, m["gold_trim"], along(0.21), rot_e, 0.054, 0.014, 22, 10),
        add_torus("Dipper_CollarHi", col, m["gold_trim"], along(0.47), rot_e, 0.054, 0.014, 22, 10),
        add_cyl("Dipper_Core", col, m["wood"], along(1.11), rot_e, 0.102, 0.090, 0.30, segs=20),
    ]
    for i, (d, maj, min_r) in enumerate([(0.98, 0.122, 0.040), (1.06, 0.158, 0.042), (1.14, 0.174, 0.044), (1.22, 0.160, 0.042), (1.29, 0.132, 0.040)]):
        parts.append(add_torus(f"Dipper_Ring_{i}", col, m["wood"], along(d), rot_e, maj, min_r, 28, 14))
    shaft_obj = join_objects(parts, "Dipper_Staff_AO")
    bake_cycles_warm_ao_atlas(shaft_obj, "DipperStaff", size=512, rough_base=0.66, coat=0.0, ao_samples=12)
    cap, tip = _build_coaxial_honey_cap(col, m["honey"], base, axis, s)
    return [shaft_obj], cap, tip


def _add_shield(col, m: dict, fist_pos: Vector) -> list:
    import bmesh
    # Seat richly detailed beveled honeycomb heater shield with bronze rim, rivets, & Cycles Warm AO!
    piv, srot, parts = fist_pos + Vector((-0.02, -0.10, 0.06)), Euler((0.08, -0.10, 0.34), "XYZ").to_matrix(), []
    def place(o, loc=(0, 0, 0), rot=(0, 0, 0)):
        o.location = piv + srot @ Vector(loc)
        o.rotation_euler = (srot @ Euler(rot, "XYZ").to_matrix()).to_euler("XYZ")
        parts.append(o)
    outline = [(0, 0.43), (0.31, 0.33), (0.33, 0.06), (0.23, -0.24), (0, -0.43), (-0.23, -0.24), (-0.33, 0.06), (-0.31, 0.33)]
    bm = bmesh.new()
    vf = [bm.verts.new((x, -0.034, z)) for x, z in outline]
    vb = [bm.verts.new((x, 0.040, z)) for x, z in outline]
    bm.faces.new(vf); bm.faces.new(list(reversed(vb)))
    n = len(outline)
    for i in range(n): bm.faces.new((vf[i], vf[(i + 1) % n], vb[(i + 1) % n], vb[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    pmesh = bpy.data.meshes.new("Shield_Plate"); bm.to_mesh(pmesh); bm.free()
    plate = bpy.data.objects.new("Shield_Plate", pmesh); plate.data.materials.append(m["shield_bg"])
    for p in plate.data.polygons: p.use_smooth = True
    col.objects.link(plate); place(plate)

    # Double-stepped bronze outer border + bright gold inner bevel trim + 6 corner rivets
    rim_pts = [(x, -0.036, z) for x, z in outline] + [(outline[0][0], -0.036, outline[0][1])]
    place(add_tube("Shield_OuterRim", col, m["bronze_rim"], rim_pts, [0.052] * len(rim_pts), segs=16, cap_ends=False))
    in_rim = [(x * 0.87, -0.042, z * 0.87) for x, z in outline] + [(outline[0][0] * 0.87, -0.042, outline[0][1] * 0.87)]
    place(add_tube("Shield_InnerRim", col, m["gold_trim"], in_rim, [0.024] * len(in_rim), segs=12, cap_ends=False))
    for ri, (rx, rz) in enumerate([(0, 0.40), (0.28, 0.30), (0.30, 0.05), (0, -0.40), (-0.30, 0.05), (-0.28, 0.30)]):
        place(add_sphere(f"Shield_Rivet_{ri}", col, m["gold_trim"], (0, 0, 0), (0.028, 0.024, 0.028), u=12, v=8), loc=(rx, -0.068, rz))

    # Rear leather grip handle loop so fist visibly holds the shield
    strap_pts = [(-0.09, 0.03, -0.09), (-0.09, 0.185, -0.05), (0.0, 0.225, 0.02), (0.09, 0.185, 0.07), (0.09, 0.03, 0.09)]
    place(add_tube("Shield_GripStrap", col, m["strap"], strap_pts, [0.028] * len(strap_pts), segs=12, cap_ends=True))

    # Deep beveled honeycomb hex cells with bright honey centers
    for ri in range(-2, 3):
        for ci in range(-2, 3):
            cx, cz = ci * 0.138 + (0.069 if ri % 2 else 0.0), ri * 0.128
            max_w = 0.215 * (1.0 - max(0.0, (-cz - 0.02) / 0.34))
            if abs(cx) > max_w or cz > 0.25 or cz < -0.26: continue
            place(add_cyl(f"HexOuter_{ri}_{ci}", col, m["hex_deep"], r1=0.072, r2=0.064, depth=0.042, segs=6), loc=(cx, -0.044, cz), rot=(math.pi * 0.5, 0, 0))
            place(add_cyl(f"HexCore_{ri}_{ci}", col, m["hex_bright"] if (ri + ci) % 2 == 0 else m["honey_deep"], r1=0.050, r2=0.046, depth=0.026, segs=6), loc=(cx, -0.058, cz), rot=(math.pi * 0.5, 0, 0))

    # Continuous sculpted honey drips off the shield rim
    drip_pts = [(0.21, -0.055, -0.07), (0.21, -0.072, -0.14), (0.21, -0.076, -0.21), (0.21, -0.076, -0.28), (0.21, -0.076, -0.35), (0.21, -0.076, -0.38)]
    place(add_tube("Shield_Drip1", col, m["honey"], drip_pts, [0.044, 0.028, 0.020, 0.038, 0.042, 0.012], segs=14, cap_ends=True))
    drip2 = [(-0.17, -0.055, -0.15), (-0.17, -0.068, -0.24), (-0.17, -0.068, -0.31)]
    place(add_tube("Shield_Drip2", col, m["honey"], drip2, [0.032, 0.020, 0.030], segs=12, cap_ends=True))

    shield_obj = join_objects(parts, "Warrior_Shield_AO")
    bake_cycles_warm_ao_atlas(shield_obj, "WarriorShield", size=512, rough_base=0.52, coat=0.0, ao_samples=12)
    return [shield_obj]


def _weight_core_mesh(core: bpy.types.Object, a: dict):
    vgs = {n: core.vertex_groups.get(n) or core.vertex_groups.new(name=n) for n in ("Body", "Head", "Antenna_R", "Antenna_L", "Abdomen", "Arm_R", "Arm_L")}
    half_w = max(0.35, (a["xmax"] - a["xmin"]) * 0.5)
    for v in core.data.vertices:
        x, y, z = v.co.x, v.co.y, v.co.z
        w_head = max(0.0, min(1.0, (z - (a["neck_z"] - 0.08)) / 0.16))
        w_ant = max(0.0, min(1.0, (z - a["head_top_z"]) / 0.12))
        w_ar, w_al = (w_ant if x < 0.0 else 0.0), (w_ant if x >= 0.0 else 0.0)
        w_ho = w_head * (1.0 - w_ant)
        w_az = max(0.0, min(1.0, (abs(x) - half_w * 0.48) / (half_w * 0.24))) * (1.0 - w_head) * max(0.0, min(1.0, (z - (a["zmin"] + 0.16 * a["h"])) / 0.14))
        w_armr, w_arml = (w_az if x < 0.0 else 0.0), (w_az if x >= 0.0 else 0.0)
        w_abd = max(0.0, min(1.0, (y - 0.14) / 0.26)) * (1.0 - w_head) * (1.0 - w_az)
        w_body = max(0.02, 1.0 - min(0.98, w_ho + w_ar + w_al + w_armr + w_arml + w_abd))
        tot = w_body + w_ho + w_ar + w_al + w_armr + w_arml + w_abd
        for k, val in (("Body", w_body), ("Head", w_ho), ("Antenna_R", w_ar), ("Antenna_L", w_al), ("Abdomen", w_abd), ("Arm_R", w_armr), ("Arm_L", w_arml)):
            if val / tot > 0.01: vgs[k].add([v.index], val / tot, "REPLACE")


def _rig_and_animate(col, rig_name: str, body_obj, wings_obj, cap_obj, tip_pos: Vector, a: dict, dipper_side: float):
    arm_data = bpy.data.armatures.new(f"{rig_name}_ArmData")
    arm_obj = bpy.data.objects.new(rig_name, arm_data)
    col.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    with _view3d_override(arm_obj):
        bpy.ops.object.mode_set(mode="EDIT")
        eb = arm_data.edit_bones
        def b(name, head, tail, parent=None):
            bn = eb.new(name); bn.head, bn.tail = Vector(head), Vector(tail)
            if parent: bn.parent = eb[parent]
        wy_hi, wy_lo = a["back_y_hi"] - 0.11, a["back_y_lo"] - 0.11
        b("Root", (0, 0, 0), (0, 0, 0.24))
        b("Body", (0, 0.04, a["neck_z"] - 0.42), (0, 0.04, a["neck_z"] - 0.05), "Root")
        b("Head", (0, -0.02, a["neck_z"]), (0, -0.02, a["head_top_z"]), "Body")
        b("Antenna_R", (-0.16, -0.04, a["head_top_z"] + 0.05), (-0.36, 0.0, a["zmax"]), "Head")
        b("Antenna_L", (0.16, -0.04, a["head_top_z"] + 0.05), (0.36, 0.0, a["zmax"]), "Head")
        b("Abdomen", (0, 0.14, a["neck_z"] - 0.42), a["abd_tail"], "Body")
        b("Wing_Upper_R", (-0.16, wy_hi, a["wing_z_hi"]), (-1.10, wy_hi + 0.48, a["wing_z_hi"] + 0.56), "Body")
        b("Wing_Upper_L", (0.16, wy_hi, a["wing_z_hi"]), (1.10, wy_hi + 0.48, a["wing_z_hi"] + 0.56), "Body")
        b("Wing_Lower_R", (-0.16, wy_lo, a["wing_z_lo"]), (-0.82, wy_lo + 0.46, a["wing_z_lo"] + 0.14), "Body")
        b("Wing_Lower_L", (0.16, wy_lo, a["wing_z_lo"]), (0.82, wy_lo + 0.46, a["wing_z_lo"] + 0.14), "Body")
        b("Arm_R", (-0.34, 0.02, a["neck_z"] - 0.14), a["hand_r"], "Body")
        b("Arm_L", (0.34, 0.02, a["neck_z"] - 0.14), a["hand_l"], "Body")
        b("DipperTip", tip_pos, tip_pos + Vector((0, 0, 0.25)), "Arm_L" if dipper_side > 0 else "Arm_R")
        bpy.ops.object.mode_set(mode="OBJECT")

    for obj in (body_obj, wings_obj):
        obj.parent = arm_obj
        mod = obj.modifiers.new("Armature", "ARMATURE"); mod.object = arm_obj
    wm = cap_obj.matrix_world.copy()
    cap_obj.parent, cap_obj.parent_type, cap_obj.parent_bone = arm_obj, "BONE", "DipperTip"
    pb_tip = arm_obj.pose.bones["DipperTip"]
    bm = (arm_obj.matrix_world @ pb_tip.matrix).copy()
    bm.translation = bm @ Vector((0, pb_tip.length, 0))
    cap_obj.matrix_parent_inverse, cap_obj.matrix_world = bm.inverted(), wm

    sc = bpy.context.scene
    sc.render.fps, sc.frame_start, sc.frame_end = 30, 1, 60
    arm_obj.animation_data_create()
    arm_obj.animation_data.action = bpy.data.actions.new(f"{rig_name}_HoverIdle")
    pb = arm_obj.pose.bones
    for bone in pb: bone.rotation_mode = "XYZ"
    for f in range(1, 62):
        t = (f - 1) / 60.0
        w1, w2, wf = 2 * math.pi * t, 4 * math.pi * t, 16 * math.pi * t
        pb["Body"].location = (0, 0, 0.075 * math.sin(w1))
        pb["Body"].rotation_euler = (0.04 * math.cos(w1), 0.03 * math.sin(w1), 0.03 * math.sin(w1))
        pb["Body"].keyframe_insert("location", frame=f); pb["Body"].keyframe_insert("rotation_euler", frame=f)
        pb["Head"].rotation_euler = (-0.04 * math.sin(w1), 0.04 * math.cos(w1), 0.04 * math.sin(w1))
        pb["Head"].keyframe_insert("rotation_euler", frame=f)
        pb["Abdomen"].rotation_euler = (0.08 * math.sin(w1 - 0.5), 0, 0)
        pb["Abdomen"].keyframe_insert("rotation_euler", frame=f)
        fu, fl = 0.52 * math.sin(wf), 0.42 * math.sin(wf - 0.4)
        for n, rx, rz in (("Wing_Upper_R", fu, 0.16 * math.sin(wf)), ("Wing_Upper_L", fu, -0.16 * math.sin(wf)),
                          ("Wing_Lower_R", fl, 0.12 * math.sin(wf - 0.4)), ("Wing_Lower_L", fl, -0.12 * math.sin(wf - 0.4))):
            pb[n].rotation_euler = (rx, 0, rz); pb[n].keyframe_insert("rotation_euler", frame=f)
        pb["Antenna_R"].rotation_euler = (0.14 * math.sin(w2), 0.06 * math.cos(w1), 0.07 * math.sin(w2))
        pb["Antenna_L"].rotation_euler = (0.14 * math.sin(w2 + 0.6), -0.06 * math.cos(w1), -0.07 * math.sin(w2 + 0.6))
        pb["Antenna_R"].keyframe_insert("rotation_euler", frame=f); pb["Antenna_L"].keyframe_insert("rotation_euler", frame=f)
        pb["Arm_R"].rotation_euler = (0.07 * math.sin(w1), 0, 0.04 * math.cos(w1))
        pb["Arm_L"].rotation_euler = (-0.07 * math.sin(w1), 0, -0.04 * math.cos(w1))
        pb["Arm_R"].keyframe_insert("rotation_euler", frame=f); pb["Arm_L"].keyframe_insert("rotation_euler", frame=f)
    sc.frame_set(1)


def build_subway_bee(kind: str, core_glb: str, front_png: str, side_png: str, back_png: str,
                     out_blend: str, out_glb: str, render_dir: str, yaw_deg: float = 0.0, bake_size: int = 2048) -> dict:
    _clear_scene_safely()
    is_warrior = kind == "warrior"
    col, studio_col = bpy.data.collections.new("SubwayBee"), bpy.data.collections.new("Studio")
    bpy.context.scene.collection.children.link(col); bpy.context.scene.collection.children.link(studio_col)

    core = _import_core_normalized(core_glb, col, "Warrior_Core" if is_warrior else "Brawler_Core", yaw_deg=yaw_deg)
    topo_info = remesh_and_unwrap_core(core, target_faces=9000)
    build_triplanar_ao_pbr_material(core, front_png, side_png, back_png, "WarriorBee" if is_warrior else "BrawlerBee", size=bake_size, asym_gloves=not is_warrior)
    a = _detect_anchors(core)
    _weight_core_mesh(core, a)

    pm = _make_prop_mats()
    wy_hi, wy_lo = a["back_y_hi"] - 0.11, a["back_y_lo"] - 0.11
    # Sweep wings heroically BACKWARD (+Y) instead of forward across the cheeks!
    wing_objs = {
        "Wing_Upper_R": [add_smooth_veined_wing("WU_R", col, pm["wing"], (-0.16, wy_hi, a["wing_z_hi"]), (1.16, 0.44, -0.58), 1.38, 0.60, -1)],
        "Wing_Upper_L": [add_smooth_veined_wing("WU_L", col, pm["wing"], (0.16, wy_hi, a["wing_z_hi"]), (1.16, -0.44, 0.58), 1.38, 0.60, 1)],
        "Wing_Lower_R": [add_smooth_veined_wing("WL_R", col, pm["wing"], (-0.16, wy_lo, a["wing_z_lo"]), (1.10, 0.12, -0.66), 0.96, 0.42, -1)],
        "Wing_Lower_L": [add_smooth_veined_wing("WL_L", col, pm["wing"], (0.16, wy_lo, a["wing_z_lo"]), (1.10, -0.12, 0.66), 0.96, 0.42, 1)],
    }
    for bname, objs in wing_objs.items(): add_bone_weighted_group(objs, bname)
    wings_obj = join_objects([o for v in wing_objs.values() for o in v], "Bee_Wings")

    body_parts = [core]
    if is_warrior:
        grip, axis = _pose_fist_for_staff(core, 1.0)
        shield = _add_shield(col, pm, a["hand_r"]); add_bone_weighted_group(shield, "Arm_R"); body_parts.extend(shield)
        dp, cap_obj, tip_pos = _add_dipper(col, pm, grip, axis, 1.0); add_bone_weighted_group(dp, "Arm_L"); body_parts.extend(dp)
    else:
        grip, axis = _pose_fist_for_staff(core, -1.0)
        dp, cap_obj, tip_pos = _add_dipper(col, pm, grip, axis, -1.0); add_bone_weighted_group(dp, "Arm_R"); body_parts.extend(dp)

    body_obj = join_objects(body_parts, "Bee_Body")
    morph_stats = add_bee_face_morphs(body_obj, a)
    straw_obj = build_sip_straw(col, a)
    _rig_and_animate(col, "WarriorBee_Rig" if is_warrior else "BrawlerBee_Rig", body_obj, wings_obj, cap_obj, tip_pos, a, 1.0 if is_warrior else -1.0)
    # Parent SipStraw cleanly to Head bone
    arm_obj = bpy.data.objects.get("WarriorBee_Rig" if is_warrior else "BrawlerBee_Rig")
    wm_s = straw_obj.matrix_world.copy()
    straw_obj.parent, straw_obj.parent_type, straw_obj.parent_bone = arm_obj, "BONE", "Head"
    pb_h = arm_obj.pose.bones["Head"]
    bm_h = (arm_obj.matrix_world @ pb_h.matrix).copy()
    bm_h.translation = bm_h @ Vector((0, pb_h.length, 0))
    straw_obj.matrix_parent_inverse, straw_obj.matrix_world = bm_h.inverted(), wm_s

    bpy.ops.file.pack_all()
    os.makedirs(os.path.dirname(out_blend), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=out_blend)

    objs = list(col.objects)
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    exp_kw = dict(filepath=out_glb, export_format="GLB", use_selection=False, export_yup=True,
                  export_animations=True, export_skins=True, export_morph=True, export_materials="EXPORT")
    with _view3d_override(objs[0]):
        try: bpy.ops.export_scene.gltf(**exp_kw, export_image_format="WEBP")
        except TypeError: bpy.ops.export_scene.gltf(**exp_kw)

    straw_obj.hide_render = True
    os.makedirs(render_dir, exist_ok=True)
    cam, sc = studio.setup_studio(studio_col), bpy.context.scene
    sc.render.resolution_x, sc.render.resolution_y = 768, 768
    target, renders = Vector((0.0, 0.0, 1.08)), {}
    for vname, loc in {"hero": (1.95 if is_warrior else -1.95, -4.8, 1.48), "front": (0.0, -5.2, 1.18)}.items():
        cam.location = Vector(loc)
        cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()
        rp = os.path.join(render_dir, f"{kind}_{vname}.png")
        sc.render.filepath = rp; bpy.ops.render.render(write_still=True); renders[vname] = rp

    return {"kind": kind, "topo": topo_info, "polys": len(body_obj.data.polygons), "morphs": morph_stats, "glb_kb": round(os.path.getsize(out_glb) / 1024.0, 1), "renders": renders}
