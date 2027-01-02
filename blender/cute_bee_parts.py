"""Smooth Super-Mario-style sculpted geometry & painted-texture helpers for HoneyClash."""

import math
import bpy
import bmesh
from mathutils import Vector


def hex_rgba(h: str, alpha: float = 1.0) -> tuple:
    h = h.lstrip("#")
    r, g, b = (int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4))
    lin = lambda c: c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return (lin(r), lin(g), lin(b), alpha)


def make_mat(name: str, hex_c: str, rough=0.46, metal=0.0, coat=0.0, sheen=0.0,
             em_c=None, em_s=0.0, alpha=1.0) -> bpy.types.Material:
    old = bpy.data.materials.get(name)
    if old:
        bpy.data.materials.remove(old)
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = hex_rgba(hex_c, 1.0)
    bsdf.inputs["Roughness"].default_value = max(0.38, rough) if alpha >= 1.0 else max(0.28, rough)
    bsdf.inputs["Metallic"].default_value = metal
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.18
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = 0.0
    if "Sheen Weight" in bsdf.inputs:
        bsdf.inputs["Sheen Weight"].default_value = 0.0
    _ = (coat, sheen)
    if em_c and em_s > 0:
        bsdf.inputs["Emission Color"].default_value = hex_rgba(em_c)
        bsdf.inputs["Emission Strength"].default_value = em_s
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        if hasattr(mat, "blend_method"):
            mat.blend_method = "BLEND"
        if hasattr(mat, "surface_render_method"):
            mat.surface_render_method = "BLENDED"
    return mat


def make_textured_mat(name: str, img: bpy.types.Image, rough=0.46, sheen=0.22,
                      coat=0.0, em_c=None, em_s=0.0, alpha_from_img=False) -> bpy.types.Material:
    """Create a smooth Principled BSDF material wired to a packed Blender image texture."""
    old = bpy.data.materials.get(name)
    if old:
        bpy.data.materials.remove(old)
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.location = (-280, 140)
    tex.image = img
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    if alpha_from_img:
        nt.links.new(tex.outputs["Alpha"], bsdf.inputs["Alpha"])
        if hasattr(mat, "blend_method"):
            mat.blend_method = "BLEND"
        if hasattr(mat, "surface_render_method"):
            mat.surface_render_method = "BLENDED"
    bsdf.inputs["Roughness"].default_value = max(0.28, rough) if alpha_from_img else max(0.38, rough)
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.18
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = 0.0
    if "Sheen Weight" in bsdf.inputs:
        bsdf.inputs["Sheen Weight"].default_value = 0.0
    _ = (coat, sheen)
    if em_c and em_s > 0:
        bsdf.inputs["Emission Color"].default_value = hex_rgba(em_c)
        bsdf.inputs["Emission Strength"].default_value = em_s
    return mat


def _ensure_uv_layer(bm: bmesh.types.BMesh):
    uv = bm.loops.layers.uv.get("UVMap")
    if uv is None:
        if bm.loops.layers.uv:
            uv = bm.loops.layers.uv[0]
            uv.name = "UVMap"
        else:
            uv = bm.loops.layers.uv.new("UVMap")
    return uv


def _finish(bm: bmesh.types.BMesh, name: str, col, mat, loc=(0, 0, 0),
            rot=(0, 0, 0), scale=(1, 1, 1), flat=False) -> bpy.types.Object:
    _ensure_uv_layer(bm)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        f.smooth = not flat
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    obj.rotation_euler = rot
    obj.scale = scale
    obj.data.materials.append(mat)
    col.objects.link(obj)
    return obj


def add_sphere(name, col, mat, loc=(0, 0, 0), scale=(1, 1, 1), rot=(0, 0, 0),
               u=32, v=20, radius=1.0, flat=False) -> bpy.types.Object:
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=u, v_segments=v, radius=radius, calc_uvs=True)
    uv = _ensure_uv_layer(bm)
    for f in bm.faces:
        for loop in f.loops:
            co = loop.vert.co
            uu = (math.atan2(co.y, co.x) / (2.0 * math.pi)) + 0.5
            vv = max(0.0, min(1.0, (co.z / max(1e-6, radius)) * 0.5 + 0.5))
            loop[uv].uv = (uu, vv)
    return _finish(bm, name, col, mat, loc, rot, scale, flat)


def add_ico(name, col, mat, loc=(0, 0, 0), scale=(1, 1, 1), rot=(0, 0, 0),
            subdiv=3, flat=False) -> bpy.types.Object:
    """Smooth high-subdivision organic sphere replacement (never flat-faceted)."""
    return add_sphere(name, col, mat, loc, scale, rot, u=max(20, subdiv * 10), v=max(14, subdiv * 7), flat=flat)


def add_cyl(name, col, mat, loc=(0, 0, 0), rot=(0, 0, 0), r1=0.1, r2=0.1,
            depth=0.2, segs=20, flat=False) -> bpy.types.Object:
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs,
                          radius1=r1, radius2=r2, depth=depth, calc_uvs=True)
    return _finish(bm, name, col, mat, loc, rot, (1, 1, 1), flat)


def add_torus(name, col, mat, loc=(0, 0, 0), rot=(0, 0, 0), maj=0.4, min_r=0.08,
              maj_seg=28, min_seg=14, scale=(1, 1, 1), flat=False) -> bpy.types.Object:
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    rings = []
    for i in range(maj_seg):
        th = 2.0 * math.pi * i / maj_seg
        cx, cy = math.cos(th), math.sin(th)
        rings.append([
            bm.verts.new(((maj + min_r * math.cos(2.0 * math.pi * j / min_seg)) * cx,
                          (maj + min_r * math.cos(2.0 * math.pi * j / min_seg)) * cy,
                          min_r * math.sin(2.0 * math.pi * j / min_seg)))
            for j in range(min_seg)
        ])
    for i in range(maj_seg):
        inext = (i + 1) % maj_seg
        u0, u1 = i / maj_seg, (i + 1) / maj_seg
        for j in range(min_seg):
            jn = (j + 1) % min_seg
            v0, v1 = j / min_seg, (j + 1) / min_seg
            f = bm.faces.new((rings[i][j], rings[inext][j], rings[inext][jn], rings[i][jn]))
            f.loops[0][uv].uv = (u0, v0)
            f.loops[1][uv].uv = (u1, v0)
            f.loops[2][uv].uv = (u1, v1)
            f.loops[3][uv].uv = (u0, v1)
    return _finish(bm, name, col, mat, loc, rot, scale, flat)


def add_tube(name, col, mat, pts, radii, segs=16, cap_ends=True, flat=False) -> bpy.types.Object:
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    vs = [Vector(p) for p in pts]
    rings, prev_up = [], Vector((0, 0, 1))
    for i, p in enumerate(vs):
        t = (vs[1] - vs[0]).normalized() if i == 0 else (
            (vs[-1] - vs[-2]).normalized() if i == len(vs) - 1 else (vs[i + 1] - vs[i - 1]).normalized()
        )
        if abs(t.dot(prev_up)) > 0.94:
            prev_up = Vector((1, 0, 0)) if abs(t.x) < 0.9 else Vector((0, 1, 0))
        bn = t.cross(prev_up).normalized()
        nm = bn.cross(t).normalized()
        prev_up = nm
        r = radii[i]
        rings.append([
            bm.verts.new(p + (nm * math.cos(2 * math.pi * s / segs) + bn * math.sin(2 * math.pi * s / segs)) * r)
            for s in range(segs)
        ])
    for i in range(len(vs) - 1):
        v0, v1 = i / max(1, len(vs) - 1), (i + 1) / max(1, len(vs) - 1)
        for s in range(segs):
            sn = (s + 1) % segs
            u0, u1 = s / segs, (s + 1) / segs
            f = bm.faces.new((rings[i][s], rings[i][sn], rings[i + 1][sn], rings[i + 1][s]))
            f.loops[0][uv].uv = (u0, v0)
            f.loops[1][uv].uv = (u1, v0)
            f.loops[2][uv].uv = (u1, v1)
            f.loops[3][uv].uv = (u0, v1)
    if cap_ends:
        f0 = bm.faces.new(list(reversed(rings[0])))
        for lp in f0.loops:
            lp[uv].uv = (0.5, 0.0)
        f1 = bm.faces.new(rings[-1])
        for lp in f1.loops:
            lp[uv].uv = (0.5, 1.0)
    return _finish(bm, name, col, mat, flat=flat)


def add_smooth_veined_wing(name, col, mat, origin, rot, length=1.42, width=0.64, side=1.0) -> bpy.types.Object:
    """Create a smooth rounded teardrop bee wing mapped cleanly to Tex_Wing_Veins."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    u_steps, v_steps = 18, 10
    grid = []
    for i in range(u_steps + 1):
        u = i / u_steps
        prof = math.sin(math.pow(u, 0.60) * math.pi)
        hw = width * 0.5 * (0.14 + 0.86 * prof)
        camber = 0.058 * math.sin(u * math.pi)
        grid.append([
            bm.verts.new((u * length * side, (j / v_steps - 0.5) * 2.0 * hw,
                          camber + 0.025 * math.sin((j / v_steps) * math.pi) * prof))
            for j in range(v_steps + 1)
        ])
    for i in range(u_steps):
        u0, u1 = i / u_steps, (i + 1) / u_steps
        for j in range(v_steps):
            v0, v1 = j / v_steps, (j + 1) / v_steps
            a, b, c, d = grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]
            if side > 0:
                f = bm.faces.new((a, b, c, d))
                f.loops[0][uv].uv = (u0, v0)
                f.loops[1][uv].uv = (u1, v0)
                f.loops[2][uv].uv = (u1, v1)
                f.loops[3][uv].uv = (u0, v1)
            else:
                f = bm.faces.new((d, c, b, a))
                f.loops[0][uv].uv = (u0, v1)
                f.loops[1][uv].uv = (u1, v1)
                f.loops[2][uv].uv = (u1, v0)
                f.loops[3][uv].uv = (u0, v0)
    return _finish(bm, name, col, mat, origin, rot, (1, 1, 1), flat=False)


def add_bone_weighted_group(objs: list, bone_name: str):
    for obj in objs:
        if obj.type != "MESH":
            continue
        vg = obj.vertex_groups.get(bone_name) or obj.vertex_groups.new(name=bone_name)
        idxs = [v.index for v in obj.data.vertices]
        if idxs:
            vg.add(idxs, 1.0, "REPLACE")


def join_objects(objs: list, target_name: str) -> bpy.types.Object:
    valid = [o for o in objs if o is not None and o.type == "MESH"]
    # Guarantee matching UVMap layer name on every mesh before join so no UVs drop!
    for o in valid:
        if not o.data.uv_layers:
            o.data.uv_layers.new(name="UVMap")
        else:
            o.data.uv_layers[0].name = "UVMap"
    bpy.ops.object.select_all(action="DESELECT")
    for o in valid:
        o.select_set(True)
    bpy.context.view_layer.objects.active = valid[0]
    from subway_bake_utils import _view3d_override
    if len(valid) > 1:
        wm = bpy.context.window_manager
        win = bpy.context.window or (wm.windows[0] if wm and wm.windows else None)
        screen = win.screen if win else bpy.context.screen
        area = next((a for a in (screen.areas if screen else ()) if a.type == "VIEW_3D"), None)
        region = next((r for r in (area.regions if area else ()) if r.type == "WINDOW"), None)
        ov = {"object": valid[0], "active_object": valid[0], "selected_objects": valid, "selected_editable_objects": valid}
        if win is not None: ov["window"] = win
        if screen is not None: ov["screen"] = screen
        if area is not None: ov["area"] = area
        if region is not None: ov["region"] = region
        with bpy.context.temp_override(**ov):
            bpy.ops.object.join()
    joined = bpy.context.view_layer.objects.active
    joined.name = target_name
    joined.data.name = target_name
    with _view3d_override(joined):
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    for p in joined.data.polygons:
        p.use_smooth = True
    return joined
