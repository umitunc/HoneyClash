"""Sculpts HoneyClash v1.3.0 Organic Storybook Scenery Kit (env_scenery.glb)
via live Blender MCP using Metaballs, multi-octave ridge displacement,
chamfered staves/planks, Bezier vines, and beveled toadstools.

All exported root objects rest cleanly at base Z=0 in Blender -> Y=0 in Three.js.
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


def make_mat(name, color_hex, rough=0.72, metal=0.0, coat=0.0, sheen=0.0, em_hex=None, em_str=0.0):
    old = bpy.data.materials.get(name)
    if old:
        bpy.data.materials.remove(old)
    m = bpy.data.materials.new(name=name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = hex_lin(color_hex)
    bsdf.inputs["Roughness"].default_value = max(0.55, rough)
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
        bsdf.inputs["Emission Strength"].default_value = em_str
    return m


def link_to(obj, col):
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    col.objects.link(obj)


def smooth_obj(obj):
    if obj.type == "MESH" and obj.data:
        for p in obj.data.polygons:
            p.use_smooth = True


def apply_mods_and_join(objs, name, col, zero_base_z=True):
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
    if zero_base_z:
        xs = [v.co.x for v in joined.data.vertices]
        ys = [v.co.y for v in joined.data.vertices]
        zs = [v.co.z for v in joined.data.vertices]
        cx = (min(xs) + max(xs)) * 0.5
        cy = (min(ys) + max(ys)) * 0.5
        min_z = min(zs)
        for v in joined.data.vertices:
            v.co.x -= cx
            v.co.y -= cy
            v.co.z -= min_z
        joined.data.update()
    joined.location = (0, 0, 0)
    smooth_obj(joined)
    link_to(joined, col)
    return joined


def metaball_cluster_to_mesh(name, balls, res, mat, col, smooth_iters=4, flatten_bottom=None):
    """Fuses organic lobes seamlessly via Blender Metaballs -> Mesh -> Smooth."""
    mb = bpy.data.metaballs.new(name + "_MB")
    mb.resolution = res
    mb.render_resolution = res
    mb.threshold = 0.62
    for (x, y, z, r, sx, sy, sz) in balls:
        el = mb.elements.new(type="ELLIPSOID")
        el.co = (x, y, z)
        el.radius = r
        el.size_x = sx
        el.size_y = sy
        el.size_z = sz
    mobj = bpy.data.objects.new(name + "_MBobj", mb)
    link_to(mobj, col)
    bpy.context.view_layer.update()
    eval_obj = mobj.evaluated_get(bpy.context.evaluated_depsgraph_get())
    mesh = bpy.data.meshes.new_from_object(eval_obj)
    mesh.name = name + "_Mesh"
    bpy.data.objects.remove(mobj, do_unlink=True)
    bpy.data.metaballs.remove(mb, do_unlink=True)
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat)
    link_to(obj, col)
    if flatten_bottom is not None:
        for v in obj.data.vertices:
            if v.co.z < flatten_bottom:
                v.co.z = flatten_bottom + (v.co.z - flatten_bottom) * 0.18
        obj.data.update()
    sm = obj.modifiers.new("Smooth", "SMOOTH")
    sm.factor = 0.55
    sm.iterations = smooth_iters
    smooth_obj(obj)
    return obj


def build_mountain(name, rock_hex, snow_hex, col, peaks, base_rx=1.0, base_ry=0.72):
    """Asymmetric sculpted storybook alpine mountain massif with undulating snow saddle."""
    m_rock = make_mat(f"Mat_{name}_Rock", rock_hex, rough=0.86, sheen=0.06)
    m_snow = make_mat(f"Mat_{name}_Snow", snow_hex, rough=0.72, sheen=0.14, em_hex="#E2F2FF", em_str=0.14)
    nx, ny = 28, 22
    bm = bmesh.new()
    verts = []
    for iy in range(ny):
        row = []
        v = (iy / (ny - 1)) * 2.0 - 1.0
        for ix in range(nx):
            u = (ix / (nx - 1)) * 2.0 - 1.0
            # Multi-peak ridge elevation
            h = 0.0
            for (px, py, ph, sx, sy, ridge_ang) in peaks:
                du, dv = u - px, v - py
                ca, sa = math.cos(ridge_ang), math.sin(ridge_ang)
                ru = du * ca - dv * sa
                rv = du * sa + dv * ca
                d2 = (ru / sx) ** 2 + (rv / sy) ** 2
                # Soft sculpted ridge crease along ru
                ridge = 0.10 * math.exp(-abs(ru) * 6.0) * math.exp(-d2 * 1.4)
                h = max(h, ph * math.exp(-d2 * 1.85) + ridge)
            # Smooth alpine ridge elevation + radial circular skirt (zero flat square corners!)
            rad_dist = math.hypot(u / 0.96, v / 0.96)
            edge = max(0.0, 1.0 - max(0.0, rad_dist - 0.35) / 0.65)
            edge = edge * edge * (3.0 - 2.0 * edge)
            undul = (0.045 * math.sin(u * 9.0 + v * 5.0) + 0.025 * math.cos(u * 14.0 - v * 11.0)) * edge
            z = max(0.0, (h + undul) * edge)
            row.append(bm.verts.new((u * base_rx, v * base_ry, z)))
        verts.append(row)
    for iy in range(ny - 1):
        for ix in range(nx - 1):
            bm.faces.new((verts[iy][ix], verts[iy][ix + 1], verts[iy + 1][ix + 1], verts[iy + 1][ix]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        f.smooth = True
    mesh = bpy.data.meshes.new(name + "_Rock")
    coords_grid = [[v.co.copy() for v in row] for row in verts]
    bm.to_mesh(mesh)
    bm.free()
    rock_obj = bpy.data.objects.new(name + "_Rock", mesh)
    rock_obj.data.materials.append(m_rock)
    link_to(rock_obj, col)

    # Undulating scalloped snow-cap mantle riding the upper peaks
    bm_s = bmesh.new()
    s_verts = {}
    max_h = max(v.co.z for v in rock_obj.data.vertices)
    for iy in range(ny):
        for ix in range(nx):
            co = coords_grid[iy][ix]
            ang = math.atan2(co.y, co.x)
            snow_line = max_h * (0.58 + 0.085 * math.sin(ang * 5.0 + 0.7) + 0.045 * math.cos(co.x * 8.0))
            if co.z >= snow_line * 0.88:
                lift = 0.042 if co.z >= snow_line else 0.008
                s_verts[(ix, iy)] = bm_s.verts.new((co.x * 1.015, co.y * 1.015, co.z + lift))
    for iy in range(ny - 1):
        for ix in range(nx - 1):
            keys = [(ix, iy), (ix + 1, iy), (ix + 1, iy + 1), (ix, iy + 1)]
            if all(k in s_verts for k in keys):
                bm_s.faces.new([s_verts[k] for k in keys])
    bmesh.ops.recalc_face_normals(bm_s, faces=bm_s.faces)
    for f in bm_s.faces:
        f.smooth = True
    smesh = bpy.data.meshes.new(name + "_Snow")
    bm_s.to_mesh(smesh)
    bm_s.free()
    snow_obj = bpy.data.objects.new(name + "_Snow", smesh)
    snow_obj.data.materials.append(m_snow)
    link_to(snow_obj, col)
    sm_mod = snow_obj.modifiers.new("Smooth", "SMOOTH")
    sm_mod.factor = 0.5
    sm_mod.iterations = 3

    return apply_mods_and_join([rock_obj, snow_obj], name, col, zero_base_z=True)


def build_hill_ridge(col):
    m_grass = make_mat("Mat_HillGrass", "#62CE3C", rough=0.84, sheen=0.12)
    m_grass_lt = make_mat("Mat_HillGrassLt", "#82E650", rough=0.80, sheen=0.14)
    nx, ny = 24, 14
    bm = bmesh.new()
    verts = []
    for iy in range(ny):
        row = []
        v = (iy / (ny - 1)) * 2.0 - 1.0
        for ix in range(nx):
            u = (ix / (nx - 1)) * 2.0 - 1.0
            swell = (
                0.72 * math.exp(-((u + 0.35) ** 2) * 3.0 - v * v * 2.4)
                + 0.92 * math.exp(-((u - 0.18) ** 2) * 2.6 - (v + 0.08) ** 2 * 2.2)
                + 0.56 * math.exp(-((u - 0.68) ** 2) * 3.8 - v * v * 2.8)
            )
            edge = max(0.0, 1.0 - max(0.0, math.hypot(u * 0.9, v) - 0.62) / 0.42)
            row.append(bm.verts.new((u * 2.2, v * 1.15, swell * edge)))
        verts.append(row)
    for iy in range(ny - 1):
        for ix in range(nx - 1):
            f = bm.faces.new((verts[iy][ix], verts[iy][ix + 1], verts[iy + 1][ix + 1], verts[iy + 1][ix]))
            f.smooth = True
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("Env_Hill_Ridge")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("Env_Hill_Ridge", mesh)
    obj.data.materials.append(m_grass)
    link_to(obj, col)
    # Add subtle sunlit clover crest puff
    crest = metaball_cluster_to_mesh("HillCrest", [(-0.7, 0.0, 0.54, 0.42, 1.4, 0.85, 0.42), (0.4, -0.1, 0.68, 0.46, 1.5, 0.9, 0.44)],
                                     0.16, m_grass_lt, col, smooth_iters=3, flatten_bottom=0.28)
    crest.location = (0, 0, -0.14)
    return apply_mods_and_join([obj, crest], "Env_Hill_Ridge", col, zero_base_z=True)


def build_clouds(col):
    m_cloud = make_mat("Mat_Cloud", "#FFFDF7", rough=0.88, sheen=0.35, em_hex="#FFF2D6", em_str=0.28)
    c1 = metaball_cluster_to_mesh(
        "Env_Cloud_A",
        [(-1.25, 0.0, 0.12, 0.68, 1.25, 0.95, 0.82), (-0.42, 0.06, 0.48, 0.86, 1.15, 0.98, 1.05),
         (0.48, -0.05, 0.34, 0.78, 1.15, 0.92, 0.96), (1.30, 0.02, 0.08, 0.62, 1.20, 0.90, 0.78),
         (0.0, -0.25, 0.16, 0.66, 1.35, 0.95, 0.72)],
        0.16, m_cloud, col, smooth_iters=4, flatten_bottom=-0.22,
    )
    c1 = apply_mods_and_join([c1], "Env_Cloud_A", col, zero_base_z=True)
    c2 = metaball_cluster_to_mesh(
        "Env_Cloud_B",
        [(-0.95, 0.04, 0.10, 0.64, 1.20, 0.92, 0.78), (-0.05, 0.0, 0.42, 0.84, 1.25, 0.96, 1.02),
         (0.92, -0.04, 0.14, 0.68, 1.18, 0.92, 0.84)],
        0.16, m_cloud, col, smooth_iters=4, flatten_bottom=-0.18,
    )
    c2 = apply_mods_and_join([c2], "Env_Cloud_B", col, zero_base_z=True)
    return c1, c2


def add_beveled_box(name, mat, col, loc, size, rot=(0, 0, 0), bevel=0.04):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co.x *= size[0]
        v.co.y *= size[1]
        v.co.z *= size[2]
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=2, affect="EDGES", clamp_overlap=True)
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


def build_arch_bridge(col):
    m_wood = make_mat("Br_Wood", "#BA7438", rough=0.58, sheen=0.12)
    m_wood_dk = make_mat("Br_WoodDk", "#8A5024", rough=0.64)
    m_stone = make_mat("Br_Stone", "#B8B6AE", rough=0.80)
    m_moss = make_mat("Br_Moss", "#5AC432", rough=0.82)
    m_lantern = make_mat("Br_Lantern", "#FFD95A", rough=0.18, em_hex="#FFAA10", em_str=0.85)
    m_rope = make_mat("Br_Rope", "#D9BA7C", rough=0.85)
    parts = []
    span = 5.6
    # Stone abutments at both bridge ends
    for end in (-1, 1):
        for sx in (-1.2, 0.0, 1.2):
            parts.append(add_beveled_box(f"Ab_{end}_{sx}", m_stone, col, (sx, end * (span * 0.50), 0.24),
                                         (1.05, 0.72, 0.48), (0.0, 0.0, 0.04 * sx), bevel=0.12))
        parts.append(add_beveled_box(f"AbMoss_{end}", m_moss, col, (1.15 * end, end * (span * 0.50), 0.48),
                                     (0.75, 0.42, 0.16), bevel=0.07))
    # Cambered arch beams + irregular chamfered wooden planks
    for i in range(-5, 6):
        t = i / 5.0
        py = t * (span * 0.47)
        arch_z = 0.28 + math.cos(t * math.pi * 0.46) * 0.88
        tilt = math.sin(t * math.pi * 0.46) * 0.26
        jitter = 0.06 * math.sin(i * 2.1)
        parts.append(add_beveled_box(f"Plank_{i}", m_wood if i % 2 == 0 else m_wood_dk, col,
                                     (jitter, py, arch_z), (3.15 + 0.12 * math.cos(i), 0.44, 0.16),
                                     (-tilt, 0.0, 0.02 * math.sin(i)), bevel=0.045))
    # Twin side arch beams & rope-wrapped lantern posts
    for side in (-1, 1):
        cd = bpy.data.curves.new(f"Beam_{side}", type="CURVE")
        cd.dimensions = "3D"
        cd.bevel_depth = 0.11
        cd.bevel_resolution = 4
        sp = cd.splines.new("NURBS")
        sp.points.add(10)
        for i in range(11):
            t = (i / 10.0) * 2.0 - 1.0
            sp.points[i].co = (side * 1.48, t * span * 0.48, 0.22 + math.cos(t * math.pi * 0.46) * 0.88, 1.0)
        sp.use_endpoint_u = True
        bo = bpy.data.objects.new(f"BeamObj_{side}", cd)
        link_to(bo, col)
        bpy.context.view_layer.update()
        mesh = bpy.data.meshes.new_from_object(bo.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        bpy.data.objects.remove(bo, do_unlink=True)
        bpy.data.curves.remove(cd, do_unlink=True)
        bm_o = bpy.data.objects.new(f"BeamM_{side}", mesh)
        bm_o.data.materials.append(m_wood_dk)
        smooth_obj(bm_o)
        link_to(bm_o, col)
        parts.append(bm_o)
        # Handrail curve
        cd2 = bpy.data.curves.new(f"Rail_{side}", type="CURVE")
        cd2.dimensions = "3D"
        cd2.bevel_depth = 0.075
        cd2.bevel_resolution = 4
        sp2 = cd2.splines.new("NURBS")
        sp2.points.add(6)
        for i in range(7):
            t = (i / 6.0) * 2.0 - 1.0
            sp2.points[i].co = (side * 1.48, t * span * 0.46, 1.18 + math.cos(t * math.pi * 0.46) * 0.88, 1.0)
        sp2.use_endpoint_u = True
        ro = bpy.data.objects.new(f"RailObj_{side}", cd2)
        link_to(ro, col)
        bpy.context.view_layer.update()
        rmesh = bpy.data.meshes.new_from_object(ro.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        bpy.data.objects.remove(ro, do_unlink=True)
        bpy.data.curves.remove(cd2, do_unlink=True)
        rm_o = bpy.data.objects.new(f"RailM_{side}", rmesh)
        rm_o.data.materials.append(m_wood)
        smooth_obj(rm_o)
        link_to(rm_o, col)
        parts.append(rm_o)
        for idx, t in enumerate((-0.90, -0.35, 0.35, 0.90)):
            py = t * span * 0.48
            az = 0.28 + math.cos(t * math.pi * 0.46) * 0.88
            parts.append(add_beveled_box(f"Post_{side}_{idx}", m_wood_dk, col, (side * 1.48, py, az + 0.56),
                                         (0.20, 0.20, 1.24), bevel=0.055))
            parts.append(add_beveled_box(f"Rope_{side}_{idx}", m_rope, col, (side * 1.48, py, az + 0.92),
                                         (0.25, 0.25, 0.10), bevel=0.04))
            if idx in (0, 3):
                bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=10, radius=0.16, location=(side * 1.48, py, az + 1.30))
                ln = bpy.context.active_object
                ln.data.materials.append(m_lantern)
                smooth_obj(ln)
                link_to(ln, col)
                parts.append(ln)
    return apply_mods_and_join(parts, "Env_ArchBridge", col, zero_base_z=True)


def build_rustic_fence(col):
    m_wood = make_mat("Fn_Wood", "#C27C3E", rough=0.62)
    m_wood_dk = make_mat("Fn_WoodDk", "#8D5224", rough=0.68)
    m_stone = make_mat("Fn_Stone", "#B4B4AA", rough=0.82)
    m_leaf = make_mat("Fn_Leaf", "#58C832", rough=0.52)
    parts = [
        add_beveled_box("FnP_L", m_wood_dk, col, (-1.45, 0, 0.66), (0.24, 0.22, 1.32), (0.04, -0.05, 0.08), bevel=0.06),
        add_beveled_box("FnP_R", m_wood_dk, col, (1.45, 0, 0.68), (0.24, 0.22, 1.36), (-0.03, 0.04, -0.06), bevel=0.06),
        add_beveled_box("FnR_Top", m_wood, col, (0.0, 0.03, 0.96), (3.25, 0.14, 0.19), (0.0, 0.02, 0.02), bevel=0.05),
        add_beveled_box("FnR_Bot", m_wood, col, (0.0, -0.02, 0.48), (3.18, 0.14, 0.18), (0.0, -0.015, -0.01), bevel=0.05),
        add_beveled_box("FnStone", m_stone, col, (-1.52, -0.18, 0.14), (0.42, 0.34, 0.28), (0, 0, 0.3), bevel=0.10),
        add_beveled_box("FnSprout", m_leaf, col, (-1.35, -0.18, 0.32), (0.22, 0.10, 0.06), (0.3, 0.4, 0.6), bevel=0.025),
    ]
    return apply_mods_and_join(parts, "Env_RusticFence", col, zero_base_z=True)


def build_toadstool_cluster(col):
    m_stem = make_mat("Ts_Stem", "#FFF1D4", rough=0.58)
    m_gill = make_mat("Ts_Gill", "#F2DEC0", rough=0.68)
    m_red = make_mat("Ts_Red", "#FF384C", rough=0.30, coat=0.55)
    m_gold = make_mat("Ts_Gold", "#FFC81C", rough=0.28, coat=0.60, em_hex="#FF9C00", em_str=0.22)
    m_spot = make_mat("Ts_Spot", "#FFFDF6", rough=0.40)

    def one_mush(prefix, offset, tilt, sc, cap_mat):
        ps = []
        # Curved organic stem
        cd = bpy.data.curves.new(prefix + "_Stm", type="CURVE")
        cd.dimensions = "3D"
        cd.bevel_depth = 1.0
        cd.bevel_resolution = 6
        sp = cd.splines.new("NURBS")
        sp.points.add(3)
        for i, (x, z, r) in enumerate([(0, 0, 0.22 * sc), (0.04 * sc, 0.24 * sc, 0.18 * sc), (-0.02 * sc, 0.48 * sc, 0.14 * sc), (0, 0.64 * sc, 0.15 * sc)]):
            sp.points[i].co = (x, 0, z, 1.0)
            sp.points[i].radius = r
        sp.use_endpoint_u = True
        so = bpy.data.objects.new(prefix + "_SObj", cd)
        link_to(so, col)
        bpy.context.view_layer.update()
        smesh = bpy.data.meshes.new_from_object(so.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        bpy.data.objects.remove(so, do_unlink=True)
        bpy.data.curves.remove(cd, do_unlink=True)
        stm = bpy.data.objects.new(prefix + "_Stem", smesh)
        stm.data.materials.append(m_stem)
        smooth_obj(stm)
        link_to(stm, col)
        ps.append(stm)
        # Wavy sculpted cap dome
        bm = bmesh.new()
        rings, segs = 10, 22
        rv = []
        for i in range(1, rings + 1):
            t = i / rings
            phi = t * math.pi * 0.56
            rad = math.sin(phi) * 0.52 * sc
            z = 0.60 * sc + math.cos(phi) * 0.36 * sc
            ring = []
            for s in range(segs):
                a = (2 * math.pi * s) / segs
                wave = (0.04 * math.sin(a * 5.0) + 0.02 * math.cos(a * 3.0)) * t * sc
                ring.append(bm.verts.new((math.cos(a) * (rad + wave), math.sin(a) * (rad + wave), z + wave * 0.5)))
            rv.append(ring)
        apex = bm.verts.new((0, 0, 0.96 * sc))
        for s in range(segs):
            sn = (s + 1) % segs
            bm.faces.new((apex, rv[0][s], rv[0][sn]))
        for i in range(len(rv) - 1):
            for s in range(segs):
                sn = (s + 1) % segs
                bm.faces.new((rv[i][s], rv[i + 1][s], rv[i + 1][sn], rv[i][sn]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        for f in bm.faces:
            f.smooth = True
        cmesh = bpy.data.meshes.new(prefix + "_Cap")
        bm.to_mesh(cmesh)
        bm.free()
        cap = bpy.data.objects.new(prefix + "_Cap", cmesh)
        cap.data.materials.append(cap_mat)
        link_to(cap, col)
        ps.append(cap)
        # Gill disc underside
        bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=0.45 * sc, depth=0.06 * sc, location=(0, 0, 0.56 * sc))
        gill = bpy.context.active_object
        gill.data.materials.append(m_gill)
        smooth_obj(gill)
        link_to(gill, col)
        ps.append(gill)
        # Softly raised cream spots
        for sx, sy, sz in [(0, 0, 0.94), (0.28, 0.14, 0.80), (-0.26, 0.16, 0.82), (0.04, -0.30, 0.80), (-0.12, 0.30, 0.78)]:
            bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=0.095 * sc, location=(sx * sc, sy * sc, sz * sc))
            sp_o = bpy.context.active_object
            sp_o.scale = (1.1, 1.1, 0.55)
            sp_o.data.materials.append(m_spot)
            smooth_obj(sp_o)
            link_to(sp_o, col)
            ps.append(sp_o)
        one = apply_mods_and_join(ps, prefix, col, zero_base_z=True)
        one.location = offset
        one.rotation_euler = tilt
        return one

    m1 = one_mush("Ts_Hero", (0, 0, 0), (0.06, -0.04, 0.2), 1.0, m_red)
    m2 = one_mush("Ts_Baby1", (0.48, -0.18, 0), (-0.18, 0.22, 1.1), 0.62, m_gold)
    m3 = one_mush("Ts_Baby2", (-0.42, 0.16, 0), (0.14, -0.24, -0.8), 0.50, m_red)
    return apply_mods_and_join([m1, m2, m3], "Env_ToadstoolCluster", col, zero_base_z=True)


def build_honey_barrel(col):
    m_wood = make_mat("Brl_Wood", "#B87236", rough=0.58)
    m_iron = make_mat("Brl_Iron", "#4A525C", rough=0.38, metal=0.68)
    m_honey = make_mat("Brl_Honey", "#FFBA0C", rough=0.08, coat=1.0, em_hex="#FF9C00", em_str=0.32)
    parts = []
    n_staves = 12
    for i in range(n_staves):
        a = (2 * math.pi * i) / n_staves
        st = add_beveled_box(f"Stave_{i}", m_wood, col, (math.cos(a) * 0.44, math.sin(a) * 0.44, 0.54),
                             (0.11, 0.235, 1.08), (0, 0, a), bevel=0.025)
        parts.append(st)
    for hz in (0.24, 0.84):
        bpy.ops.mesh.primitive_torus_add(major_segments=24, minor_segments=10, major_radius=0.495, minor_radius=0.036, location=(0, 0, hz))
        hp = bpy.context.active_object
        hp.data.materials.append(m_iron)
        smooth_obj(hp)
        link_to(hp, col)
        parts.append(hp)
    # Wooden spigot tap + glowing overflowing honey pool & drip
    parts.append(add_beveled_box("Spigot", m_iron, col, (0, -0.54, 0.34), (0.10, 0.20, 0.10), bevel=0.03))
    bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=0.41, depth=0.08, location=(0, 0, 1.05))
    pool = bpy.context.active_object
    pool.data.materials.append(m_honey)
    smooth_obj(pool)
    link_to(pool, col)
    parts.append(pool)
    for i, a in enumerate((0.2, 1.6, 4.3, 5.1)):
        dr = add_beveled_box(f"Overflow_{i}", m_honey, col, (math.cos(a) * 0.505, math.sin(a) * 0.505, 0.88 - (i % 2) * 0.06),
                             (0.095, 0.16, 0.36 - (i % 2) * 0.08), (0, 0, a), bevel=0.042)
        parts.append(dr)
    return apply_mods_and_join(parts, "Env_HoneyBarrel", col, zero_base_z=True)


def build_flowering_bush(col):
    m_leaf = make_mat("Bsh_Leaf", "#48BF2C", rough=0.72, sheen=0.18)
    m_pk = make_mat("Bsh_Pink", "#FF86BE", rough=0.32, coat=0.45)
    m_wh = make_mat("Bsh_White", "#FFFDF4", rough=0.32, coat=0.42)
    m_core = make_mat("Bsh_Core", "#FFC818", rough=0.25)
    bush = metaball_cluster_to_mesh(
        "Bush_Body",
        [(-0.55, 0.0, 0.38, 0.62, 1.15, 0.95, 0.85), (0.18, 0.05, 0.56, 0.72, 1.18, 1.0, 0.92),
         (0.76, -0.10, 0.34, 0.54, 1.08, 0.90, 0.80), (-0.1, -0.36, 0.32, 0.50, 1.1, 0.88, 0.75)],
        0.14, m_leaf, col, smooth_iters=3, flatten_bottom=0.02,
    )
    parts = [bush]
    for idx, (fx, fy, fz, pm) in enumerate([(-0.48, -0.52, 0.66, m_pk), (0.12, -0.60, 0.88, m_wh), (0.68, -0.44, 0.58, m_pk), (-0.10, 0.42, 0.82, m_wh)]):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=10, ring_count=8, radius=0.075, location=(fx, fy, fz))
        cr = bpy.context.active_object
        cr.data.materials.append(m_core)
        smooth_obj(cr)
        link_to(cr, col)
        parts.append(cr)
        for p in range(5):
            pa = (2 * math.pi * p) / 5
            bpy.ops.mesh.primitive_uv_sphere_add(segments=8, ring_count=6, radius=0.072, location=(fx + math.cos(pa) * 0.11, fy - 0.02, fz + math.sin(pa) * 0.11))
            po = bpy.context.active_object
            po.scale = (1.1, 0.45, 1.1)
            po.data.materials.append(pm)
            smooth_obj(po)
            link_to(po, col)
            parts.append(po)
    return apply_mods_and_join(parts, "Env_FloweringBush", col, zero_base_z=True)


def build_mossy_boulder(col):
    m_rock = make_mat("Rk_Stone", "#9FA8B2", rough=0.78)
    m_moss = make_mat("Rk_Moss", "#5AC830", rough=0.80, sheen=0.14)
    rock = metaball_cluster_to_mesh(
        "Rk_Body",
        [(-0.24, 0.0, 0.28, 0.60, 1.25, 0.96, 0.72), (0.34, 0.12, 0.22, 0.48, 1.10, 0.88, 0.62)],
        0.14, m_rock, col, smooth_iters=2, flatten_bottom=0.0,
    )
    moss = metaball_cluster_to_mesh(
        "Rk_MossCap",
        [(-0.26, 0.02, 0.54, 0.56, 1.25, 0.90, 0.52), (0.30, 0.10, 0.40, 0.42, 1.05, 0.82, 0.45)],
        0.12, m_moss, col, smooth_iters=2,
    )
    moss.scale = (0.95, 0.90, 0.46)
    moss.location = (0.0, 0.0, 0.10)
    return apply_mods_and_join([rock, moss], "Env_MossyBoulder", col, zero_base_z=True)


def render_showcase(objs, out_png):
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
        bg.inputs["Color"].default_value = hex_lin("#7CC8F2")
        bg.inputs["Strength"].default_value = 0.85
    for nm, ltype, loc, rot, en in [("Sun", "SUN", (6, -8, 9), (0.85, 0.1, 0.5), 2.9), ("Fill", "AREA", (-6, 5, 6), (1.0, 0, -2.2), 180.0)]:
        ld = bpy.data.lights.new(nm, type=ltype)
        ld.energy = en
        lo = bpy.data.objects.new(nm, ld)
        lo.location = loc
        lo.rotation_euler = rot
        scene.collection.objects.link(lo)
    cd = bpy.data.cameras.new("Cam")
    cd.lens = 34
    co = bpy.data.objects.new("Cam", cd)
    co.location = (0.0, -15.5, 4.8)
    co.rotation_euler = (Vector((0.0, 0.0, 0.8)) - co.location).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(co)
    scene.camera = co
    bpy.ops.render.render(write_still=True)


def main():
    clear_scene_safe()
    col = bpy.data.collections.new("EnvScenery")
    bpy.context.scene.collection.children.link(col)

    mtn_a = build_mountain("Env_Mountain_A", "#7EB8DC", "#F7FCFF", col,
                           [(-0.20, 0.04, 1.18, 0.58, 0.54, 0.35), (0.34, -0.05, 0.82, 0.48, 0.46, -0.4)])
    mtn_b = build_mountain("Env_Mountain_B", "#94AEE6", "#F7FCFF", col,
                           [(0.12, 0.06, 1.28, 0.54, 0.52, -0.25), (-0.40, -0.08, 0.86, 0.46, 0.42, 0.55)])
    hill = build_hill_ridge(col)
    cloud_a, cloud_b = build_clouds(col)
    bridge = build_arch_bridge(col)
    fence = build_rustic_fence(col)
    toad = build_toadstool_cluster(col)
    barrel = build_honey_barrel(col)
    bush = build_flowering_bush(col)
    boulder = build_mossy_boulder(col)

    all_objs = [mtn_a, mtn_b, hill, cloud_a, cloud_b, bridge, fence, toad, barrel, bush, boulder]
    bpy.ops.object.select_all(action="DESELECT")
    for o in all_objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = all_objs[0]
    out_glb = os.path.join(OUT_DIR, "env_scenery.glb")
    bpy.ops.export_scene.gltf(filepath=out_glb, use_selection=True, export_format="GLB", export_apply=True, export_yup=True)

    # Arrange showcase for visual verification
    mtn_a.location = (-4.5, 4.0, 0.0); mtn_a.scale = (2.6, 2.6, 2.6)
    mtn_b.location = (3.8, 4.2, 0.0); mtn_b.scale = (2.5, 2.5, 2.5)
    cloud_a.location = (-3.2, 3.0, 3.8); cloud_a.scale = (0.9, 0.9, 0.9)
    cloud_b.location = (3.0, 3.0, 4.0); cloud_b.scale = (0.9, 0.9, 0.9)
    hill.location = (0.0, 1.8, 0.0)
    bridge.location = (-3.8, -1.8, 0.0); bridge.scale = (0.68, 0.68, 0.68); bridge.rotation_euler = (0, 0, 1.15)
    fence.location = (0.4, -1.2, 0.0)
    toad.location = (3.5, -1.6, 0.0)
    barrel.location = (5.0, -1.5, 0.0)
    bush.location = (-1.1, -3.2, 0.0)
    boulder.location = (1.6, -3.2, 0.0)

    out_png = os.path.join(RENDER_DIR, "env_scenery.png")
    render_showcase(all_objs, out_png)
    return {"env_scenery_bytes": os.path.getsize(out_glb), "render": out_png, "objects": [o.name for o in all_objs]}


if __name__ == "__main__":
    result = main()
