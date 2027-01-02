"""Sculpts HoneyClash v1.3.0 Floral Honeycomb Boost Gate (boost_ring.glb)
and zero-cliché 3D VFX Kit (fx_props.glb) via live Blender MCP.

Orientation invariant (glTF export_yup=True):
  Blender (X, Y, Z) -> Three.js (X, Z, -Y)
  - Boost Ring stands UPRIGHT in Blender XZ plane (fly-through along Blender Y -> Three.js Z).
  - FX_HoneyDroplet & FX_StingerBarb point their tip along Blender +Z -> Three.js +Y.
  - FX_DangerCrest stands UPRIGHT in Blender XZ plane facing -Y (Three.js +Z).
  - FX_SpeedWings sweeps backward along Blender +Y (Three.js -Z).

NEVER calls read_factory_settings() so the Blender Lab MCP add-on stays alive.
"""

import math
import os
import bpy
import bmesh
from mathutils import Vector

OUT_DIR = r"d:\Works\2026\BalArısı\public\assets\models"
RENDER_DIR = r"C:\Users\umitu\.gemini\antigravity\brain\42f0667c-34f7-4ca1-88df-41e3afed98b2\scratch\mcp_renders"
os.makedirs(OUT_DIR, exist_ok=True)
os.makedirs(RENDER_DIR, exist_ok=True)


def clear_scene_safe():
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    for col in list(bpy.data.collections):
        bpy.data.collections.remove(col, do_unlink=True)
    for block_dict in (
        bpy.data.meshes, bpy.data.curves, bpy.data.metaballs,
        bpy.data.materials, bpy.data.lights, bpy.data.cameras, bpy.data.images,
    ):
        for blk in list(block_dict):
            if blk.users == 0:
                block_dict.remove(blk)


def hex_lin(h: str, a: float = 1.0):
    h = h.lstrip("#")
    vals = [int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)]
    lin = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in vals]
    return (lin[0], lin[1], lin[2], a)


def make_mat(name, color_hex, rough=0.30, metal=0.0, coat=0.0, sheen=0.0,
             em_hex=None, em_str=0.0, alpha=1.0):
    old = bpy.data.materials.get(name)
    if old:
        bpy.data.materials.remove(old)
    m = bpy.data.materials.new(name=name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = hex_lin(color_hex)
    bsdf.inputs["Roughness"].default_value = max(0.38, rough)
    bsdf.inputs["Metallic"].default_value = metal
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.18
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = 0.0
    if "Sheen Weight" in bsdf.inputs:
        bsdf.inputs["Sheen Weight"].default_value = 0.0
    _ = (coat, sheen)
    if em_hex and em_str > 0:
        bsdf.inputs["Emission Color"].default_value = hex_lin(em_hex)
        bsdf.inputs["Emission Strength"].default_value = em_str * 0.45
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        if hasattr(m, "blend_method"):
            m.blend_method = "BLEND"
        if hasattr(m, "surface_render_method"):
            m.surface_render_method = "BLENDED"
    return m


def link_to(obj, col):
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    col.objects.link(obj)


def smooth_obj(obj):
    if obj.type == "MESH" and obj.data:
        for p in obj.data.polygons:
            p.use_smooth = True


def curve_to_mesh(name, pts, radii, mat, col, cyclic=False, res=12, bevel_res=6):
    cd = bpy.data.curves.new(name + "_Crv", type="CURVE")
    cd.dimensions = "3D"
    cd.resolution_u = res
    cd.bevel_depth = 1.0
    cd.bevel_resolution = bevel_res
    cd.use_fill_caps = not cyclic
    sp = cd.splines.new("NURBS")
    sp.points.add(len(pts) - 1)
    for i, (p, r) in enumerate(zip(pts, radii)):
        sp.points[i].co = (p[0], p[1], p[2], 1.0)
        sp.points[i].radius = r
    sp.use_cyclic_u = cyclic
    sp.use_endpoint_u = not cyclic
    sp.order_u = min(4, len(pts))
    obj = bpy.data.objects.new(name, cd)
    link_to(obj, col)
    bpy.context.view_layer.update()
    eval_obj = obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
    mesh = bpy.data.meshes.new_from_object(eval_obj)
    mesh.name = name + "_Mesh"
    bpy.data.objects.remove(obj, do_unlink=True)
    bpy.data.curves.remove(cd, do_unlink=True)
    mobj = bpy.data.objects.new(name, mesh)
    mobj.data.materials.append(mat)
    smooth_obj(mobj)
    link_to(mobj, col)
    return mobj


def ribbon_to_mesh(name, center_pts, widths, thicks, mat, col, up_hint=(0, 1, 0), twist_fn=None):
    bm = bmesh.new()
    rings = []
    n = len(center_pts)
    hint = Vector(up_hint)
    for i in range(n):
        p = Vector(center_pts[i])
        t_dir = (Vector(center_pts[min(n - 1, i + 1)]) - Vector(center_pts[max(0, i - 1)])).normalized()
        ref = hint if abs(t_dir.dot(hint)) < 0.92 else Vector((0, 0, 1))
        side = t_dir.cross(ref).normalized()
        norm = side.cross(t_dir).normalized()
        if twist_fn:
            ang = twist_fn(i / max(1, n - 1))
            ca, sa = math.cos(ang), math.sin(ang)
            side, norm = side * ca + norm * sa, -side * sa + norm * ca
        w, th = widths[i] * 0.5, thicks[i] * 0.5
        sec = [p + side * w, p + norm * th, p - side * w, p - norm * th]
        rings.append([bm.verts.new(v) for v in sec])
    for i in range(n - 1):
        for s in range(4):
            sn = (s + 1) % 4
            bm.faces.new((rings[i][s], rings[i + 1][s], rings[i + 1][sn], rings[i][sn]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        f.smooth = True
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat)
    link_to(obj, col)
    mod = obj.modifiers.new("Subsurf", "SUBSURF")
    mod.levels = 1
    mod.render_levels = 1
    return obj


def join_objects(objs, name, col, target_origin=(0, 0, 0)):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        bpy.context.view_layer.objects.active = o
        o.select_set(True)
        for mod in list(o.modifiers):
            bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    joined = bpy.context.view_layer.objects.active
    joined.name = name
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    off = Vector(target_origin)
    for v in joined.data.vertices:
        v.co -= off
    joined.location = off
    joined.data.update()
    smooth_obj(joined)
    link_to(joined, col)
    return joined


def make_teardrop(name, mat, col, loc=(0, 0, 0), rot=(0, 0, 0), length=0.6, radius=0.22,
                  segs=20, rings=14, bend=0.0):
    bm = bmesh.new()
    ring_verts = []
    for i in range(1, rings):
        t = i / rings
        r = radius * math.sin(math.pow(t, 0.56) * math.pi) * (1.0 - 0.34 * t * t)
        z = (t - 0.36) * length
        x_off = bend * (t ** 2)
        ring = [bm.verts.new((math.cos(2 * math.pi * s / segs) * r + x_off,
                              math.sin(2 * math.pi * s / segs) * r, z)) for s in range(segs)]
        ring_verts.append(ring)
    v_bot = bm.verts.new((0, 0, -0.36 * length))
    v_top = bm.verts.new((bend, 0, 0.64 * length))
    for s in range(segs):
        sn = (s + 1) % segs
        bm.faces.new((v_bot, ring_verts[0][sn], ring_verts[0][s]))
    for i in range(len(ring_verts) - 1):
        for s in range(segs):
            sn = (s + 1) % segs
            bm.faces.new((ring_verts[i][s], ring_verts[i][sn], ring_verts[i + 1][sn], ring_verts[i + 1][s]))
    for s in range(segs):
        sn = (s + 1) % segs
        bm.faces.new((ring_verts[-1][s], ring_verts[-1][sn], v_top))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        f.smooth = True
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    obj.rotation_euler = rot
    obj.data.materials.append(mat)
    link_to(obj, col)
    return obj


def make_petal(name, mat, col, loc, rot, length=0.28, width=0.14, thick=0.055, cup=0.03):
    bm = bmesh.new()
    u_steps, s_segs = 8, 8
    rings = []
    for i in range(u_steps + 1):
        u = i / u_steps
        prof = math.sin(math.pow(max(0.0, min(1.0, u)), 0.62) * math.pi)
        w = max(0.005, width * 0.5 * (0.14 + 0.86 * prof))
        h = max(0.004, thick * 0.5 * (0.2 + 0.8 * prof))
        ring = [bm.verts.new((math.cos(2 * math.pi * s / s_segs) * w, u * length,
                              cup * math.sin(u * math.pi) + math.sin(2 * math.pi * s / s_segs) * h))
                for s in range(s_segs)]
        rings.append(ring)
    for i in range(u_steps):
        for s in range(s_segs):
            sn = (s + 1) % s_segs
            bm.faces.new((rings[i][s], rings[i + 1][s], rings[i + 1][sn], rings[i][sn]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        f.smooth = True
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    obj.rotation_euler = rot
    obj.data.materials.append(mat)
    link_to(obj, col)
    return obj


def make_hex_cell(name, mat, col, loc, rot=(0, 0, 0), radius=0.16, depth=0.10):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=6, radius1=radius, radius2=radius * 0.96, depth=depth)
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=min(radius, depth) * 0.16, segments=2, affect="EDGES", clamp_overlap=True)
    for f in bm.faces:
        f.smooth = True
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    obj.rotation_euler = rot
    obj.data.materials.append(mat)
    link_to(obj, col)
    return obj


def make_blossom(prefix, m_petal, m_core, m_leaf, col, center, normal_rot, scale=1.0):
    parts = []
    bpy.ops.mesh.primitive_uv_sphere_add(segments=14, ring_count=10, radius=0.11 * scale, location=(0, 0, 0.03 * scale))
    core = bpy.context.active_object
    core.scale = (1, 1, 0.68)
    core.data.materials.append(m_core)
    smooth_obj(core)
    link_to(core, col)
    parts.append(core)
    for i in range(5):
        a = (2 * math.pi * i) / 5
        parts.append(make_petal(f"{prefix}_P{i}", m_petal, col,
                                (math.cos(a) * 0.07 * scale, math.sin(a) * 0.07 * scale, 0),
                                (0.20, 0, a - math.pi * 0.5), 0.28 * scale, 0.18 * scale, 0.068 * scale, 0.035 * scale))
    for i in range(2):
        la = 0.65 + i * 2.9
        parts.append(make_petal(f"{prefix}_L{i}", m_leaf, col,
                                (math.cos(la) * 0.12 * scale, math.sin(la) * 0.12 * scale, -0.025 * scale),
                                (0.08, 0, la - math.pi * 0.5), 0.30 * scale, 0.15 * scale, 0.045 * scale, 0.03 * scale))
    b = join_objects(parts, prefix, col, (0, 0, 0))
    b.location = center
    b.rotation_euler = normal_rot
    return b


def build_boost_ring(col):
    """Built UPRIGHT in Blender XZ plane so fly-through is along Blender Y -> Three.js Z."""
    m_vine = make_mat("Ring_Vine", "#8E5220", rough=0.62, sheen=0.18)
    m_wax = make_mat("Ring_HoneyWax", "#F7B51C", rough=0.18, coat=0.85, em_hex="#FF9800", em_str=0.30)
    m_drip = make_mat("Ring_HoneyDrip", "#FFCC14", rough=0.06, coat=1.0, em_hex="#FFA800", em_str=0.48)
    m_leaf = make_mat("Ring_Leaf", "#48C428", rough=0.44, sheen=0.20)
    m_p_pink = make_mat("Ring_PetalPink", "#FF78B8", rough=0.28, coat=0.48, em_hex="#FF4FA0", em_str=0.14)
    m_p_white = make_mat("Ring_PetalWhite", "#FFFDF4", rough=0.28, coat=0.45)
    m_p_gold = make_mat("Ring_PetalCore", "#FFC814", rough=0.20, coat=0.65, em_hex="#FFA200", em_str=0.32)
    m_wind = make_mat("Ring_Wind", "#66F0FF", rough=0.10, coat=0.9, em_hex="#20D4FF", em_str=0.85, alpha=0.68)

    arch_parts = []
    R = 1.62
    n_pts = 40
    # Two intertwined twisted vines in XZ plane
    for k in range(2):
        phase = k * math.pi
        pts = []
        radii = []
        for i in range(n_pts):
            a = (2 * math.pi * i) / n_pts
            rr = R + math.sin(a * 6 + phase) * 0.095
            y_wob = math.cos(a * 6 + phase) * 0.115
            pts.append((math.cos(a) * rr, y_wob, math.sin(a) * rr))
            radii.append(0.14 if k == 0 else 0.115)
        arch_parts.append(curve_to_mesh(f"Vine_{k}", pts, radii, m_vine if k == 0 else m_wax, col, cyclic=True, res=8, bevel_res=6))

    # Sculpted hexagonal honeycomb wax clusters on left and right flanks
    hex_offsets = [(0, 0), (0.26, 0.16), (0.26, -0.16), (0.0, 0.30), (0.0, -0.30)]
    for side in (-1, 1):
        for idx, (ox, oz) in enumerate(hex_offsets):
            hx = side * (R + 0.08 + ox * 0.78)
            hz = oz * 1.15
            arch_parts.append(
                make_hex_cell(f"Hex_{side}_{idx}", m_wax, col, (hx, 0.0, hz),
                              (math.pi * 0.5, 0.0, 0.0), radius=0.165 if idx == 0 else 0.135, depth=0.18)
            )

    # 6 sculpted lush 5-petal blossoms facing outward toward camera (-Y & +Y)
    blossom_angles = [0.62, 1.32, 1.88, 2.52, 3.82, 5.58]
    for i, a in enumerate(blossom_angles):
        bx = math.cos(a) * (R + 0.04)
        bz = math.sin(a) * (R + 0.04)
        by = -0.16 if i % 2 == 0 else 0.14
        rot_x = math.pi * 0.5 if by < 0 else -math.pi * 0.5
        pm = m_p_pink if i % 2 == 0 else m_p_white
        arch_parts.append(
            make_blossom(f"WreathFlw_{i}", pm, m_p_gold, m_leaf, col, (bx, by, bz),
                         (rot_x, a, 0.0), scale=1.08 + (i % 2) * 0.22)
        )

    # Sculpted emerald vine leaves sprouting around top & sides
    for i in range(8):
        a = (2 * math.pi * i) / 8 + 0.28
        lx = math.cos(a) * (R + 0.12)
        lz = math.sin(a) * (R + 0.12)
        arch_parts.append(make_petal(f"ArchLeaf_{i}", m_leaf, col, (lx, -0.04 if i % 2 == 0 else 0.05, lz),
                                     (math.pi * 0.5, a - math.pi * 0.5, 0.28), 0.36, 0.20, 0.055, 0.035))

    # 3 juicy glossy golden honey drips hanging DOWNWARD (rot=(math.pi, 0, 0)) from lower arch
    for i, (dx, dz, ln, rad) in enumerate([(-0.46, -R + 0.02, 0.52, 0.13), (0.04, -R - 0.04, 0.64, 0.15), (0.50, -R + 0.03, 0.44, 0.12)]):
        arch_parts.append(
            make_teardrop(f"RingDrip_{i}", m_drip, col, (dx, -0.02, dz - ln * 0.38),
                          (math.pi, 0, 0), length=ln, radius=rad, segs=18, rings=12)
        )

    wreath = join_objects(arch_parts, "Wreath_Arch", col, (0, 0, 0))

    # Separate rotating inner curved sky-aqua wind-feather ribbons in XZ plane
    wind_parts = []
    for k in range(3):
        a0 = (2 * math.pi * k) / 3
        pts, ws, ths = [], [], []
        for s in range(16):
            t = s / 15.0
            a = a0 + t * 1.75
            rr = 1.24 - 0.09 * math.sin(t * math.pi)
            y = math.sin(t * math.pi * 1.5) * 0.16
            pts.append((math.cos(a) * rr, y, math.sin(a) * rr))
            ws.append(0.05 + 0.24 * math.sin(t * math.pi))
            ths.append(0.045 * math.sin(t * math.pi) + 0.015)
        wind_parts.append(ribbon_to_mesh(f"WindRib_{k}", pts, ws, ths, m_wind, col, up_hint=(0, 1, 0), twist_fn=lambda t: t * 0.5))
    streamers = join_objects(wind_parts, "Wind_Streamers", col, (0, 0, 0))

    root = bpy.data.objects.new("Boost_Ring_Root", None)
    link_to(root, col)
    wreath.parent = root
    streamers.parent = root
    return root, wreath, streamers


def build_fx_props(col):
    m_gold = make_mat("FX_Gold", "#FFD01A", rough=0.14, coat=1.0, em_hex="#FF9F00", em_str=0.45)
    m_honey = make_mat("FX_HoneyLiquid", "#FFBA08", rough=0.07, coat=1.0, em_hex="#FF9200", em_str=0.38)
    m_leaf = make_mat("FX_Sprout", "#4ED828", rough=0.40, sheen=0.22)
    m_obs = make_mat("FX_Obsidian", "#221512", rough=0.18, coat=0.9, em_hex="#FF6A00", em_str=0.42)
    m_amber_wing = make_mat("FX_AmberWing", "#FFD43B", rough=0.14, coat=0.85, em_hex="#FF9E00", em_str=0.78, alpha=0.82)
    m_rose = make_mat("FX_RoseWax", "#FF7AB8", rough=0.18, coat=0.90, em_hex="#FF4D9E", em_str=0.42)
    m_rose_mem = make_mat("FX_RoseMembrane", "#FFC8E6", rough=0.12, coat=0.65, em_hex="#FF75B8", em_str=0.26, alpha=0.22)
    m_cyan = make_mat("FX_Cyan", "#1EE0FF", rough=0.14, coat=0.90, em_hex="#0EA5E9", em_str=0.70)
    m_mag_red = make_mat("FX_MagRed", "#FF3B5C", rough=0.20, coat=0.80, em_hex="#FF2048", em_str=0.28)
    m_star = make_mat("FX_Star", "#FFF078", rough=0.16, coat=0.85, em_hex="#FFCE24", em_str=0.82)
    m_crimson = make_mat("FX_Crimson", "#FF342A", rough=0.18, coat=0.85, em_hex="#FF2418", em_str=0.68)

    fx_objs = {}

    # 1. FX_NectarGem: plump golden honey-gem teardrop + juicy dripping rim + twin curved leaves
    ng_parts = [make_teardrop("NG_Body", m_gold, col, (0, 0, 0), (0, 0, 0), length=0.88, radius=0.34, segs=22, rings=16)]
    for i in range(4):
        a = (2 * math.pi * i) / 4 + 0.4
        ng_parts.append(make_teardrop(f"NG_Drip{i}", m_honey, col, (math.cos(a) * 0.27, math.sin(a) * 0.27, -0.02),
                                      (math.pi + math.sin(a) * 0.14, -math.cos(a) * 0.14, 0), length=0.34, radius=0.095, segs=12, rings=10))
    ng_parts.append(make_petal("NG_LeafL", m_leaf, col, (0.0, 0.0, 0.44), (0.38, 0.12, 0.4), 0.34, 0.19, 0.055, 0.035))
    ng_parts.append(make_petal("NG_LeafR", m_leaf, col, (0.0, 0.0, 0.44), (0.42, -0.10, -2.5), 0.28, 0.16, 0.048, 0.03))
    fx_objs["FX_NectarGem"] = join_objects(ng_parts, "FX_NectarGem", col, (0, 0, 0))

    # 2. FX_HoneyDroplet: sleek elongated liquid teardrop pointing +Z (Three.js +Y)
    fx_objs["FX_HoneyDroplet"] = make_teardrop("FX_HoneyDroplet", m_honey, col, (0, 0, 0), (0, 0, 0),
                                               length=0.52, radius=0.16, segs=18, rings=14)

    # 3. FX_StingerBarb: sleek obsidian-amber stinger pointing +Z with attached glowing collar & swept arrow fins
    sb_parts = [make_teardrop("SB_Body", m_obs, col, (0, 0, 0.12), (0, 0, 0), length=1.18, radius=0.145, segs=20, rings=14, bend=0.03)]
    bpy.ops.mesh.primitive_torus_add(major_segments=20, minor_segments=10, major_radius=0.115, minor_radius=0.038, location=(0, 0, -0.22))
    col_ring = bpy.context.active_object
    col_ring.data.materials.append(m_gold)
    smooth_obj(col_ring)
    link_to(col_ring, col)
    sb_parts.append(col_ring)
    for k in range(3):
        a = (2 * math.pi * k) / 3
        fin = make_petal(f"SB_Fin_{k}", m_amber_wing, col, (math.cos(a) * 0.06, math.sin(a) * 0.06, -0.18),
                         (-math.pi * 0.62, 0.0, a - math.pi * 0.5), length=0.62, width=0.22, thick=0.045, cup=0.025)
        sb_parts.append(fin)
    fx_objs["FX_StingerBarb"] = join_objects(sb_parts, "FX_StingerBarb", col, (0, 0, 0))

    # 4. FX_ShieldAegis: connected royal rose-gold honeycomb dome + attached crown collar & jewel drops
    sh_parts = []
    R_sh = 1.24
    # Connected equatorial & upper/lower rings
    for lat, rr_t in ((-0.42, 0.058), (0.08, 0.062), (0.62, 0.055)):
        pts = [(math.cos(a) * math.cos(lat) * R_sh, math.sin(a) * math.cos(lat) * R_sh, math.sin(lat) * R_sh)
               for a in [2 * math.pi * i / 20 for i in range(20)]]
        sh_parts.append(curve_to_mesh(f"ShLat_{lat}", pts, [rr_t] * 20, m_rose, col, cyclic=True, res=6, bevel_res=5))
    # 6 meridian ribs curving smoothly from bottom ring to crown ring
    for k in range(6):
        ang = (2 * math.pi * k) / 6
        pts = [(math.cos(ang) * math.cos(phi) * R_sh, math.sin(ang) * math.cos(phi) * R_sh, math.sin(phi) * R_sh)
               for phi in [-0.72 + i * 0.21 for i in range(10)]]
        sh_parts.append(curve_to_mesh(f"ShLon_{k}", pts, [0.052] * 10, m_rose, col, cyclic=False, res=6, bevel_res=5))
    # Seated golden hex shield crests around equator
    for k in range(6):
        a = (2 * math.pi * k) / 6 + math.pi / 6
        sh_parts.append(make_hex_cell(f"ShHex_{k}", m_gold, col,
                                      (math.cos(a) * (R_sh * 0.99), math.sin(a) * (R_sh * 0.99), 0.10),
                                      (0, math.pi * 0.5, a), radius=0.22, depth=0.08))
    # Soft rose-tinted translucent shell
    bpy.ops.mesh.primitive_uv_sphere_add(segments=26, ring_count=16, radius=R_sh * 0.95)
    mem = bpy.context.active_object
    mem.data.materials.append(m_rose_mem)
    smooth_obj(mem)
    link_to(mem, col)
    sh_parts.append(mem)
    # Solid seated royal crown band on TOP apex (zero floating gap!)
    crown_z = R_sh * 0.94
    bpy.ops.mesh.primitive_torus_add(major_segments=24, minor_segments=10, major_radius=0.34, minor_radius=0.068, location=(0, 0, crown_z))
    cband = bpy.context.active_object
    cband.data.materials.append(m_gold)
    smooth_obj(cband)
    link_to(cband, col)
    sh_parts.append(cband)
    for i in range(5):
        ca = (2 * math.pi * i) / 5
        sh_parts.append(make_teardrop(f"ShCrn_{i}", m_gold, col,
                                      (math.cos(ca) * 0.34, math.sin(ca) * 0.34, crown_z + 0.14),
                                      (math.sin(ca) * 0.16, -math.cos(ca) * 0.16, 0), 0.32, 0.085, 12, 8))
    fx_objs["FX_ShieldAegis"] = join_objects(sh_parts, "FX_ShieldAegis", col, (0, 0, 0))

    # 5. FX_MagnetCharm: bold 3-arm glowing aqua vortex + glossy red horseshoe-magnet petal tips
    mg_parts = []
    for k in range(3):
        a0 = (2 * math.pi * k) / 3
        pts = [(math.cos(a0 + t * 2.0) * (1.38 - 0.18 * t), math.sin(a0 + t * 2.0) * (1.38 - 0.18 * t), math.sin(t * math.pi) * 0.20)
               for t in [i / 14.0 for i in range(15)]]
        ws = [0.06 + 0.30 * math.sin((i / 14.0) * math.pi) for i in range(15)]
        mg_parts.append(ribbon_to_mesh(f"MgRib_{k}", pts, ws, [0.075] * 15, m_cyan, col, up_hint=(0, 0, 1), twist_fn=lambda t: t * 0.9))
        hx, hy = math.cos(a0) * 1.38, math.sin(a0) * 1.38
        mg_parts.append(make_petal(f"MgGem_{k}", m_mag_red, col, (hx, hy, 0.04),
                                   (0.08, 0, a0 + math.pi * 0.5), 0.44, 0.26, 0.13, 0.05))
    fx_objs["FX_MagnetCharm"] = join_objects(mg_parts, "FX_MagnetCharm", col, (0, 0, 0))

    # 6. FX_SpeedWings: bold swept-back golden & aqua angel-breeze wing plumes (+Y back -> Three.js -Z)
    sw_parts = []
    for side in (-1, 1):
        for tier, mat_w, z_off, span in [(0, m_amber_wing, 0.18, 1.05), (1, m_cyan, -0.10, 0.85)]:
            pts = [
                (side * (0.42 + t * span), 0.05 + t * (1.15 - tier * 0.18), z_off + math.sin(t * math.pi) * 0.24)
                for t in [i / 11.0 for i in range(12)]
            ]
            ws = [0.10 + 0.38 * math.sin((i / 11.0) * math.pi) for i in range(12)]
            ths = [0.065 * math.sin((i / 11.0) * math.pi) + 0.025 for i in range(12)]
            sw_parts.append(ribbon_to_mesh(f"SwWing_{side}_{tier}", pts, ws, ths, mat_w, col, up_hint=(0, 0, 1), twist_fn=lambda t: side * 0.35))
    fx_objs["FX_SpeedWings"] = join_objects(sw_parts, "FX_SpeedWings", col, (0, 0, 0))

    # 7. FX_FlowerSparkle: plump cute 3D 4-point rounded star-blossom glint
    sp_parts = []
    for k in range(4):
        a = k * math.pi * 0.5
        sp_parts.append(make_teardrop(f"SpArm_{k}", m_star, col, (0, 0, 0),
                                      (math.pi * 0.5, 0, a), length=0.46, radius=0.13, segs=14, rings=10))
    sp_parts.append(make_teardrop("SpUp", m_star, col, (0, 0, 0.06), (0, 0, 0), 0.34, 0.115, 12, 8))
    fx_objs["FX_FlowerSparkle"] = join_objects(sp_parts, "FX_FlowerSparkle", col, (0, 0, 0))

    # 8. FX_DangerCrest: UPRIGHT in XZ plane (facing -Y camera / Three.js +Z)
    dc_parts = []
    for k in range(2):
        a0 = k * math.pi + 0.48
        pts = [(math.cos(a0 + t * 2.15) * 0.56, 0.0, math.sin(a0 + t * 2.15) * 0.56)
               for t in [i / 11.0 for i in range(12)]]
        ws = [0.05 + 0.19 * math.sin((i / 11.0) * math.pi) for i in range(12)]
        dc_parts.append(ribbon_to_mesh(f"DcArc_{k}", pts, ws, [0.08] * 12, m_crimson, col, up_hint=(0, 1, 0)))
    # Bold exclamation honey-drop inverted so plump part is at top, point down toward dot!
    dc_parts.append(make_teardrop("DcBang", m_gold, col, (0, -0.02, 0.14), (math.pi, 0, 0), 0.56, 0.155, 16, 12))
    bpy.ops.mesh.primitive_uv_sphere_add(segments=14, ring_count=10, radius=0.115, location=(0, -0.02, -0.28))
    dot = bpy.context.active_object
    dot.data.materials.append(m_crimson)
    smooth_obj(dot)
    link_to(dot, col)
    dc_parts.append(dot)
    fx_objs["FX_DangerCrest"] = join_objects(dc_parts, "FX_DangerCrest", col, (0, 0, 0))

    return fx_objs


def setup_studio_and_render(out_png):
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 720
    scene.render.filepath = out_png
    world = scene.world or bpy.data.worlds.new("World")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = hex_lin("#72C2EE")
        bg.inputs["Strength"].default_value = 0.85

    for nm, ltype, loc, rot, en, col_hex in [
        ("Key", "SUN", (4, -7, 7), (0.95, 0.1, 0.45), 3.0, "#FFF5DC"),
        ("Rim", "AREA", (-5, 5, 4), (1.1, 0, -2.4), 190.0, "#C0ECFF"),
    ]:
        ld = bpy.data.lights.new(nm, type=ltype)
        ld.energy = en
        ld.color = hex_lin(col_hex)[:3]
        lo = bpy.data.objects.new(nm, ld)
        lo.location = loc
        lo.rotation_euler = rot
        scene.collection.objects.link(lo)

    cd = bpy.data.cameras.new("Cam")
    cd.lens = 36
    co = bpy.data.objects.new("Cam", cd)
    co.location = (0.2, -10.8, 1.4)
    direction = Vector((0.2, 0.0, 0.7)) - co.location
    co.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(co)
    scene.camera = co

    bpy.ops.render.render(write_still=True)


def export_selected(objs, out_path):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        use_selection=True,
        export_format="GLB",
        export_apply=True,
        export_yup=True,
    )


def main():
    clear_scene_safe()
    col_ring = bpy.data.collections.new("BoostRing")
    col_fx = bpy.data.collections.new("FxProps")
    bpy.context.scene.collection.children.link(col_ring)
    bpy.context.scene.collection.children.link(col_fx)

    root, wreath, streamers = build_boost_ring(col_ring)
    fx_objs = build_fx_props(col_fx)

    export_selected([root, wreath, streamers], os.path.join(OUT_DIR, "boost_ring.glb"))
    export_selected(list(fx_objs.values()), os.path.join(OUT_DIR, "fx_props.glb"))

    root.location = (-3.5, 0.0, 1.0)
    grid = {
        "FX_NectarGem": (-0.6, 0.0, 2.0),
        "FX_HoneyDroplet": (0.7, 0.0, 2.0),
        "FX_StingerBarb": (2.0, 0.0, 1.9),
        "FX_ShieldAegis": (3.9, 0.2, 1.5),
        "FX_MagnetCharm": (-0.3, 0.0, -0.3),
        "FX_SpeedWings": (1.6, 0.0, -0.2),
        "FX_FlowerSparkle": (3.0, 0.0, -0.5),
        "FX_DangerCrest": (4.2, 0.0, -0.6),
    }
    fx_objs["FX_MagnetCharm"].rotation_euler = (math.pi * 0.42, 0, 0)
    for k, loc in grid.items():
        fx_objs[k].location = loc

    render_path = os.path.join(RENDER_DIR, "fx_and_ring.png")
    setup_studio_and_render(render_path)
    return {
        "boost_ring_bytes": os.path.getsize(os.path.join(OUT_DIR, "boost_ring.glb")),
        "fx_props_bytes": os.path.getsize(os.path.join(OUT_DIR, "fx_props.glb")),
        "render": render_path,
    }


if __name__ == "__main__":
    result = main()
