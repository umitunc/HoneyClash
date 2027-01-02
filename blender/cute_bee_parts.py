"""Shared adorable chibi low-poly geometry & material helpers for HoneyClash bees."""

import math
import bpy
import bmesh
from mathutils import Vector, Euler


def hex_rgba(h: str, alpha: float = 1.0) -> tuple:
    h = h.lstrip("#")
    r, g, b = (int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4))
    lin = lambda c: c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return (lin(r), lin(g), lin(b), alpha)


def make_mat(name: str, hex_c: str, rough=0.58, metal=0.0, coat=0.0,
             em_c=None, em_s=0.0, alpha=1.0) -> bpy.types.Material:
    old = bpy.data.materials.get(name)
    if old:
        bpy.data.materials.remove(old)
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = hex_rgba(hex_c, 1.0)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.28 if coat == 0 else 0.55
    if coat > 0 and "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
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


def make_striped_bee_mat(name: str, gold_hex: str, stripe_hex: str) -> bpy.types.Material:
    """Create a crisp 512x512 horizontal striped UV/baked image material so GLB matches 1:1."""
    old_img = bpy.data.images.get(f"{name}_Img")
    if old_img:
        bpy.data.images.remove(old_img)
    w, h = 256, 256
    img = bpy.data.images.new(f"{name}_Img", width=w, height=h, alpha=False)
    gc = hex_rgba(gold_hex)
    sc = hex_rgba(stripe_hex)
    # Approximate sRGB for image buffer write
    def to_srgb(v):
        return 12.92 * v if v <= 0.0031308 else 1.055 * (v ** (1 / 2.4)) - 0.055
    g_rgb = tuple(to_srgb(c) for c in gc[:3])
    s_rgb = tuple(to_srgb(c) for c in sc[:3])
    pixels = []
    # Bands across V (height): warm gold head-end, 3 cozy espresso stripes, cute dark tail tip
    bands = [(0.0, 0.14, s_rgb), (0.14, 0.30, g_rgb), (0.30, 0.44, s_rgb),
             (0.44, 0.62, g_rgb), (0.62, 0.76, s_rgb), (0.76, 1.0, g_rgb)]
    for y in range(h):
        v = y / (h - 1)
        col = g_rgb
        for v0, v1, c in bands:
            if v0 <= v <= v1:
                col = c
                break
        row = (col[0], col[1], col[2], 1.0) * w
        pixels.extend(row)
    img.pixels.foreach_set(pixels)
    img.pack()

    old = bpy.data.materials.get(name)
    if old:
        bpy.data.materials.remove(old)
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = img
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.56
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.24
    return mat


def _finish(bm: bmesh.types.BMesh, name: str, col, mat, loc=(0, 0, 0),
            rot=(0, 0, 0), scale=(1, 1, 1), flat=True) -> bpy.types.Object:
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


def add_ico(name, col, mat, loc=(0, 0, 0), scale=(1, 1, 1), rot=(0, 0, 0),
            subdiv=2, flat=True) -> bpy.types.Object:
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=subdiv, radius=1.0)
    return _finish(bm, name, col, mat, loc, rot, scale, flat)


def add_sphere(name, col, mat, loc=(0, 0, 0), scale=(1, 1, 1), rot=(0, 0, 0),
               u=14, v=10, flat=False) -> bpy.types.Object:
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=u, v_segments=v, radius=1.0, calc_uvs=True)
    return _finish(bm, name, col, mat, loc, rot, scale, flat)


def add_cyl(name, col, mat, loc=(0, 0, 0), rot=(0, 0, 0), r1=0.1, r2=0.1,
            depth=0.2, segs=8, flat=True) -> bpy.types.Object:
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs,
                          radius1=r1, radius2=r2, depth=depth)
    return _finish(bm, name, col, mat, loc, rot, (1, 1, 1), flat)


def add_torus(name, col, mat, loc=(0, 0, 0), rot=(0, 0, 0), maj=0.4, min_r=0.08,
              maj_seg=14, min_seg=7, scale=(1, 1, 1), flat=True) -> bpy.types.Object:
    bm = bmesh.new()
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
        for j in range(min_seg):
            jn = (j + 1) % min_seg
            bm.faces.new((rings[i][j], rings[inext][j], rings[inext][jn], rings[i][jn]))
    return _finish(bm, name, col, mat, loc, rot, scale, flat)


def add_tube(name, col, mat, pts, radii, segs=8, flat=True) -> bpy.types.Object:
    bm = bmesh.new()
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
        for s in range(segs):
            sn = (s + 1) % segs
            bm.faces.new((rings[i][s], rings[i][sn], rings[i + 1][sn], rings[i + 1][s]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    return _finish(bm, name, col, mat, flat=flat)


def add_facet_wing(name, col, mat, origin, rot, length=1.22, width=0.58, side=1.0) -> bpy.types.Object:
    """Create a charming crystal-faceted low-poly rounded bee wing blade."""
    bm = bmesh.new()
    u_steps, v_steps = 6, 4
    grid = []
    for i in range(u_steps + 1):
        u = i / u_steps
        prof = math.sin(math.pow(u, 0.56) * math.pi)
        hw = width * 0.5 * (0.14 + 0.86 * prof)
        camber = 0.04 * math.sin(u * math.pi)
        grid.append([
            bm.verts.new((u * length * side, (j / v_steps - 0.5) * 2.0 * hw,
                          camber + 0.015 * math.sin((j / v_steps) * math.pi) * prof))
            for j in range(v_steps + 1)
        ])
    for i in range(u_steps):
        for j in range(v_steps):
            a, b, c, d = grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]
            bm.faces.new((a, b, c, d) if side > 0 else (d, c, b, a))
    return _finish(bm, name, col, mat, origin, rot, (1, 1, 1), flat=True)


def add_bone_weighted_group(objs: list, bone_name: str):
    """Tag each mesh object with a 100% weight vertex group for clean single-SkinnedMesh export."""
    for obj in objs:
        if obj.type != "MESH":
            continue
        vg = obj.vertex_groups.get(bone_name) or obj.vertex_groups.new(name=bone_name)
        idxs = [v.index for v in obj.data.vertices]
        if idxs:
            vg.add(idxs, 1.0, "REPLACE")


def join_objects(objs: list, target_name: str) -> bpy.types.Object:
    """Join a list of mesh objects into one single object preserving materials and vertex groups."""
    valid = [o for o in objs if o is not None and o.type == "MESH"]
    bpy.ops.object.select_all(action="DESELECT")
    for o in valid:
        o.select_set(True)
    bpy.context.view_layer.objects.active = valid[0]
    if len(valid) > 1:
        bpy.ops.object.join()
    joined = bpy.context.view_layer.objects.active
    joined.name = target_name
    joined.data.name = target_name
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    return joined


def apply_abdomen_uv(obj: bpy.types.Object):
    """Assign clean longitudinal V coordinate along the abdomen axis for crisp stripes."""
    mesh = obj.data
    uv = mesh.uv_layers.active or mesh.uv_layers.new(name="UVMap")
    ys = [v.co.y for v in mesh.vertices]
    zs = [v.co.z for v in mesh.vertices]
    # Project along tilted abdomen axis (mostly -Z/+Y from waist to tail tip)
    vals = [(-v.co.z * 0.72 + v.co.y * 0.69) for v in mesh.vertices]
    vmin, vmax = min(vals), max(vals)
    span = max(1e-5, vmax - vmin)
    for poly in mesh.polygons:
        for li in poly.loop_indices:
            co = mesh.vertices[mesh.loops[li].vertex_index].co
            t = (-co.z * 0.72 + co.y * 0.69 - vmin) / span
            u = (math.atan2(co.x, co.y) / (2 * math.pi)) + 0.5
            uv.data[li].uv = (u, max(0.01, min(0.99, 1.0 - t)))
