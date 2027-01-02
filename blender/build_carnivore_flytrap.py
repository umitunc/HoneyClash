"""Stylized Venus Flytrap (etçil bitki) builder with curved clam-shell jaws, cilia teeth & baked warm-AO PBR."""

from __future__ import annotations

import math
import os
import sys
import bpy
import bmesh
from mathutils import Vector, Euler

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from build_all import _clear_scene_safely
from cute_bee_parts import make_mat, add_sphere, add_tube, join_objects
from subway_bake_utils import (
    _view3d_override,
    _ensure_uv_name,
    _create_packed_image,
    _finalize_pbr_mat,
)
import numpy as np

DEFAULT_OUT_GLB = os.path.abspath(
    os.path.join(SCRIPT_DIR, "..", "public", "assets", "models", "flower_carnivore.glb")
)
HINGE_Z = 0.92


def _make_vertex_color_mat(name: str, rough: float = 0.48) -> bpy.types.Material:
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    vcol = nt.nodes.new("ShaderNodeVertexColor")
    vcol.layer_name = "Col"
    nt.links.new(vcol.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = rough
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.22
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = 0.0
    if "Sheen Weight" in bsdf.inputs:
        bsdf.inputs["Sheen Weight"].default_value = 0.0
    return mat


def _srgb(r: float, g: float, b: float) -> tuple[float, float, float, float]:
    def c(v: float) -> float:
        v = max(0.0, min(1.0, v))
        return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
    return (c(r), c(g), c(b), 1.0)


def _lerp(a: float, b: float, t: float) -> float:
    return a + (b - a) * t


def _lerp_rgb(c0: tuple[float, float, float], c1: tuple[float, float, float], t: float) -> tuple[float, float, float]:
    t = max(0.0, min(1.0, t))
    return (_lerp(c0[0], c1[0], t), _lerp(c0[1], c1[1], t), _lerp(c0[2], c1[2], t))


def _bake_vcol_warm_ao(obj: bpy.types.Object, tex_prefix: str, size: int = 512, rough_base: float = 0.50, ao_samples: int = 12):
    """Smart-UV unwrap, bake Vertex Color + Cycles AO into a single crisp PBR Albedo + Roughness atlas."""
    scene = bpy.context.scene
    prev_engine = scene.render.engine
    prev_samples = getattr(scene.cycles, "samples", 16)
    _ensure_uv_name(obj, "UVMap")
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj

    with _view3d_override(obj):
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.uv.smart_project(
            angle_limit=math.radians(66.0), island_margin=0.012,
            area_weight=0.0, correct_aspect=True, scale_to_bounds=True,
        )
        bpy.ops.object.mode_set(mode="OBJECT")

    alb_img = bpy.data.images.new(f"Tex_{tex_prefix}_Diff", width=size, height=size, alpha=False)
    alb_img.colorspace_settings.name = "sRGB"
    ao_img = bpy.data.images.new(f"Tex_{tex_prefix}_AO", width=size, height=size, alpha=False)
    ao_img.colorspace_settings.name = "Non-Color"

    tmp_nodes = []
    for mat in obj.data.materials:
        if mat and mat.use_nodes:
            nt = mat.node_tree
            tn = nt.nodes.new("ShaderNodeTexImage")
            tn.select = True
            nt.nodes.active = tn
            tmp_nodes.append((nt, tn))

    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.use_denoising = False
    scene.render.bake.use_clear = True
    scene.render.bake.margin = 8
    scene.render.bake.use_pass_direct = False
    scene.render.bake.use_pass_indirect = False
    scene.render.bake.use_pass_color = True

    with _view3d_override(obj):
        scene.cycles.samples = 1
        for _, tn in tmp_nodes:
            tn.image = alb_img
        bpy.ops.object.bake(type="DIFFUSE", pass_filter={"COLOR"}, margin=8)

        scene.cycles.samples = ao_samples
        for _, tn in tmp_nodes:
            tn.image = ao_img
        bpy.ops.object.bake(type="AO", margin=8)

    for nt, tn in tmp_nodes:
        nt.nodes.remove(tn)

    alb_px = np.empty(size * size * 4, dtype=np.float32)
    ao_px = np.empty(size * size * 4, dtype=np.float32)
    alb_img.pixels.foreach_get(alb_px)
    ao_img.pixels.foreach_get(ao_px)
    alb = alb_px.reshape((size, size, 4))
    ao = np.clip(ao_px.reshape((size, size, 4))[..., 0], 0.0, 1.0)

    rgb = np.power(np.clip(alb[..., :3], 0.0, 1.0), 1.08)
    luma = (0.2126 * rgb[..., 0] + 0.7152 * rgb[..., 1] + 0.0722 * rgb[..., 2])[..., None]
    rgb = np.clip(luma + (rgb - luma) * 1.15, 0.0, 1.0)
    warm_shift = 1.0 - 0.12 * (1.0 - ao[..., None]) * np.array([0.0, 0.14, 0.30], dtype=np.float32)
    alb_final = np.ones((size, size, 4), dtype=np.float32)
    alb_final[..., :3] = np.clip(rgb * (0.78 + 0.22 * ao[..., None]) * warm_shift, 0.0, 1.0)

    rgh = np.ones((size, size, 4), dtype=np.float32)
    rgh[..., 0] = rgh[..., 1] = rgh[..., 2] = np.clip(rough_base + (1.0 - ao) * 0.16, 0.38, 0.90)

    bpy.data.images.remove(alb_img)
    bpy.data.images.remove(ao_img)

    fa = _create_packed_image(f"Tex_{tex_prefix}_Albedo", size, size, alb_final, colorspace="sRGB")
    fr = _create_packed_image(f"Tex_{tex_prefix}_Rough", size, size, rgh, colorspace="Non-Color")
    mat = _finalize_pbr_mat(obj, f"Mat_{tex_prefix}", fa, fr, coat=0.0, sheen=0.0)
    scene.render.engine = prev_engine
    if hasattr(scene, "cycles"):
        scene.cycles.samples = prev_samples
    return mat


def _build_curved_leaf(name: str, col, mat, loc, rot, length=0.72, width=0.34, thick=0.048, curl=0.18):
    """Broad, V-folded Venus Flytrap petiole leaf with lime midrib gradient."""
    bm = bmesh.new()
    u_steps, ring_segs = 18, 16
    rings = []
    uv_meta = []
    for i in range(u_steps + 1):
        u = i / u_steps
        # Petiole narrows near stem and flares smoothly like a Venus flytrap leaf stalk
        prof = math.sin(math.pow(max(0.0, min(1.0, u)), 0.78) * math.pi)
        w = max(0.008, width * 0.5 * (0.24 + 0.76 * prof))
        h = max(0.006, thick * 0.5 * (0.35 + 0.65 * prof))
        y_pos = u * length
        z_curve = curl * math.sin(u * math.pi * 0.85) - 0.10 * (u ** 2.0)
        ring = []
        rmeta = []
        for s in range(ring_segs):
            th = (2.0 * math.pi * s) / ring_segs
            x = math.cos(th) * w
            v_fold = 0.048 * abs(math.cos(th)) * prof
            z = z_curve + math.sin(th) * h + v_fold
            ring.append(bm.verts.new((x, y_pos, z)))
            rmeta.append((u, math.sin(th), abs(math.cos(th))))
        rings.append(ring)
        uv_meta.append(rmeta)

    for i in range(u_steps):
        for s in range(ring_segs):
            sn = (s + 1) % ring_segs
            bm.faces.new((rings[i][s], rings[i + 1][s], rings[i + 1][sn], rings[i][sn]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    # Vertex color layer
    col_layer = bm.loops.layers.color.new("Col")
    v_to_meta = {}
    for i, ring in enumerate(rings):
        for s, v in enumerate(ring):
            v_to_meta[v.index] = uv_meta[i][s]
    bm.verts.ensure_lookup_table()
    bm.verts.index_update()
    v_to_meta = {rings[i][s].index: uv_meta[i][s] for i in range(len(rings)) for s in range(len(rings[0]))}

    c_dark = (0.18, 0.56, 0.08)
    c_mid = (0.42, 0.78, 0.12)
    c_vein = (0.72, 0.90, 0.20)
    for f in bm.faces:
        f.smooth = True
        for loop in f.loops:
            u, up_f, edge_f = v_to_meta.get(loop.vert.index, (0.5, 0.0, 0.0))
            base = _lerp_rgb(c_dark, c_mid, 0.35 + 0.50 * max(0.0, up_f) + 0.15 * u)
            # Subtle bright midrib vein down the center of the top surface
            if up_f > 0.2 and edge_f < 0.24:
                base = _lerp_rgb(base, c_vein, (1.0 - edge_f / 0.24) * 0.65)
            # Warm sunlit rim
            if edge_f > 0.78:
                base = _lerp_rgb(base, c_vein, ((edge_f - 0.78) / 0.22) * 0.45)
            loop[col_layer] = _srgb(*base)

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    obj.rotation_euler = rot
    obj.data.materials.append(mat)
    col.objects.link(obj)
    return obj


def _build_stem_and_leaves(col, vc_mat):
    """Graceful S-curved Venus Flytrap stem with flared calyx cradle & 2 broad petiole leaves."""
    stem_pts = [
        (0.0, 0.0, 0.0),
        (0.028, 0.02, 0.30),
        (-0.022, -0.015, 0.62),
        (0.0, 0.0, HINGE_Z),
    ]
    stem = add_tube("Car_Stem", col, vc_mat, stem_pts, [0.068, 0.048, 0.042, 0.056], segs=20)
    # Vertex-color stem from deep emerald base to fresh chartreuse upper cradle
    bm = bmesh.new()
    bm.from_mesh(stem.data)
    col_layer = bm.loops.layers.color.new("Col")
    zs = [v.co.z for v in bm.verts]
    zmin, zmax = min(zs), max(zs)
    for f in bm.faces:
        f.smooth = True
        for loop in f.loops:
            t = (loop.vert.co.z - zmin) / max(1e-5, zmax - zmin)
            c = _lerp_rgb((0.14, 0.50, 0.07), (0.52, 0.84, 0.14), t)
            loop[col_layer] = _srgb(*c)
    bm.to_mesh(stem.data)
    bm.free()

    # Flared cradle cushion under the hinge
    calyx = add_sphere("Car_Calyx", col, vc_mat, (0.0, 0.0, HINGE_Z - 0.02), (0.115, 0.145, 0.070), u=22, v=14)
    bm = bmesh.new()
    bm.from_mesh(calyx.data)
    col_layer = bm.loops.layers.color.new("Col")
    for f in bm.faces:
        f.smooth = True
        for loop in f.loops:
            t = max(0.0, min(1.0, (loop.vert.co.z + 0.07) / 0.14))
            c = _lerp_rgb((0.36, 0.72, 0.12), (0.64, 0.88, 0.18), t)
            loop[col_layer] = _srgb(*c)
    bm.to_mesh(calyx.data)
    bm.free()

    leaf_l = _build_curved_leaf(
        "Car_Leaf_L", col, vc_mat,
        (-0.02, 0.0, 0.06), (0.72, 0.0, 1.38),
        length=0.72, width=0.35, thick=0.050, curl=0.17,
    )
    leaf_r = _build_curved_leaf(
        "Car_Leaf_R", col, vc_mat,
        (0.02, 0.0, 0.10), (0.64, 0.0, -1.68),
        length=0.64, width=0.32, thick=0.048, curl=0.15,
    )
    return [stem, calyx, leaf_l, leaf_r]


def _build_trap_lobe(name: str, col, vc_mat, sx: float) -> bpy.types.Object:
    """Sculpted cupped kidney/clam-shell Venus Flytrap jaw lobe with lime exterior & warm amber-red interior."""
    bm = bmesh.new()
    n_u = 26   # along the curved hinge -> outer jaw arc (0=hinge, 1=rim)
    n_v = 28   # across the lobe width (-1=front, +1=back)
    length_y = 0.44   # half-length along Y (front-back)
    height_z = 0.46   # lobe height from hinge to rim
    thickness_base = 0.052

    outer_grid = []
    inner_grid = []
    meta_map = {}

    for iu in range(n_u + 1):
        u = iu / n_u  # 0 at hinge, 1 at rim
        # Kidney-shaped width profile: narrow at hinge, widest around u=0.58, gently rounded at rim
        w_prof = math.sin(math.pow(u, 0.68) * math.pi * 0.96)
        w_y = length_y * (0.30 + 0.72 * w_prof)
        # Mild arch along the rim so lobe closes cleanly like a clam-shell
        rim_z = height_z * (0.04 + 0.96 * u)
        outer_row = []
        inner_row = []
        for iv in range(n_v + 1):
            vn = (iv / n_v) * 2.0 - 1.0  # -1..+1
            y = vn * w_y
            # Elliptical arc height reduction toward front/back corners
            arc = math.sqrt(max(0.0, 1.0 - (vn * 0.94) ** 2))
            z = rim_z * (0.36 + 0.64 * arc)
            # Subtle clam-shell bowl curvature (deepest around u=0.58, vn=0) with gentle outward open rest angle
            cup_x = sx * (0.04 + 0.20 * math.sin(u * math.pi * 0.88) * (0.35 + 0.65 * arc) + 0.14 * u)
            # Gentle outward lip flare at the rim
            if u > 0.80:
                flare = (u - 0.80) / 0.20
                cup_x += sx * 0.025 * (flare ** 1.3)
            # Delicate outer longitudinal ribbing
            rib = 0.008 * math.sin(vn * math.pi * 8.0) * math.sin(u * math.pi)
            thick = thickness_base * (0.55 + 0.45 * (1.0 - 0.45 * u)) * (0.55 + 0.45 * arc)

            v_out = bm.verts.new((cup_x + sx * (thick * 0.55 + rib), y, z))
            v_in = bm.verts.new((cup_x - sx * thick * 0.45, y, z))
            outer_row.append(v_out)
            inner_row.append(v_in)
            meta_map[v_out] = (u, vn, 1.0)   # 1.0 = outer
            meta_map[v_in] = (u, vn, 0.0)    # 0.0 = inner
        outer_grid.append(outer_row)
        inner_grid.append(inner_row)

    # Outer & inner faces
    for iu in range(n_u):
        for iv in range(n_v):
            bm.faces.new((outer_grid[iu][iv], outer_grid[iu + 1][iv], outer_grid[iu + 1][iv + 1], outer_grid[iu][iv + 1]))
            bm.faces.new((inner_grid[iu][iv], inner_grid[iu][iv + 1], inner_grid[iu + 1][iv + 1], inner_grid[iu + 1][iv]))

    # Stitch upper rim, bottom hinge, front/back side edges
    for iv in range(n_v):
        bm.faces.new((outer_grid[n_u][iv], inner_grid[n_u][iv], inner_grid[n_u][iv + 1], outer_grid[n_u][iv + 1]))
        bm.faces.new((outer_grid[0][iv], outer_grid[0][iv + 1], inner_grid[0][iv + 1], inner_grid[0][iv]))
    for iu in range(n_u):
        bm.faces.new((outer_grid[iu][0], inner_grid[iu][0], inner_grid[iu + 1][0], outer_grid[iu + 1][0]))
        bm.faces.new((outer_grid[iu][n_v], outer_grid[iu + 1][n_v], inner_grid[iu + 1][n_v], inner_grid[iu][n_v]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    # Rich reference-matched Venus Flytrap vertex coloring
    col_layer = bm.loops.layers.color.new("Col")
    c_ext_base = (0.36, 0.72, 0.10)    # rich green exterior base
    c_ext_mid  = (0.58, 0.84, 0.14)    # bright lime-green exterior
    c_rim      = (0.86, 0.90, 0.18)    # luminous chartreuse/golden rim
    c_in_edge  = (0.88, 0.62, 0.10)    # warm amber-gold inner edge
    c_in_core  = (0.78, 0.24, 0.08)    # fiery orange-crimson trap center
    c_in_deep  = (0.58, 0.12, 0.06)    # deep warm red-amber center pit

    for f in bm.faces:
        f.smooth = True
        for loop in f.loops:
            u, vn, is_out = meta_map.get(loop.vert, (0.5, 0.0, 1.0))
            dist_center = math.sqrt(((u - 0.56) / 0.42) ** 2 + (vn / 0.78) ** 2)
            rib_shade = 0.04 * math.sin(vn * math.pi * 8.0) * math.sin(u * math.pi)
            if is_out > 0.5:
                c = _lerp_rgb(c_ext_base, c_ext_mid, min(1.0, u * 1.15))
                if u > 0.76:
                    c = _lerp_rgb(c, c_rim, (u - 0.76) / 0.24)
                c = (c[0] + rib_shade, c[1] + rib_shade, c[2])
            else:
                # Inner digestive lobe: fiery crimson/orange pit fading into golden-yellow then lime rim
                if u > 0.86:
                    c = _lerp_rgb(c_in_edge, c_rim, (u - 0.86) / 0.14)
                else:
                    t_core = max(0.0, min(1.0, 1.0 - dist_center))
                    c = _lerp_rgb(c_in_edge, c_in_core, math.pow(t_core, 0.72))
                    if t_core > 0.55:
                        c = _lerp_rgb(c, c_in_deep, (t_core - 0.55) / 0.45)
            loop[col_layer] = _srgb(*c)

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(vc_mat)
    col.objects.link(obj)
    return obj


def _build_curved_tooth(name: str, col, vc_mat, base_pos: Vector, dir_vec: Vector, length: float, r_base: float, bend_vec: Vector):
    """Slender curved tapering marginal cilium (Venus Flytrap tooth)."""
    pts = []
    radii = []
    steps = 5
    for i in range(steps + 1):
        t = i / steps
        p = base_pos + dir_vec * (length * t) + bend_vec * (t ** 1.8)
        pts.append((p.x, p.y, p.z))
        radii.append(max(0.004, r_base * (1.0 - 0.84 * t)))
    tooth = add_tube(name, col, vc_mat, pts, radii, segs=8)

    bm = bmesh.new()
    bm.from_mesh(tooth.data)
    col_layer = bm.loops.layers.color.new("Col")
    for f in bm.faces:
        f.smooth = True
        for loop in f.loops:
            dist = (loop.vert.co - base_pos).length / max(1e-5, length)
            c = _lerp_rgb((0.76, 0.88, 0.18), (0.96, 0.96, 0.68), min(1.0, dist * 1.1))
            loop[col_layer] = _srgb(*c)
    bm.to_mesh(tooth.data)
    bm.free()
    return tooth


def _build_jaw(col, vc_mat, side: str, sx: float) -> tuple[bpy.types.Object, list[bpy.types.Object]]:
    jaw = bpy.data.objects.new(f"CarnivoreJaw_{side}", None)
    jaw.location = (0.0, 0.0, HINGE_Z)
    col.objects.link(jaw)

    lobe = _build_trap_lobe(f"Car_Lobe_{side}", col, vc_mat, sx)
    parts = [lobe]

    # 13 curved, tapering cilia teeth fanned gracefully along the entire curved rim (reference photo style)
    n_teeth = 13
    length_y = 0.44
    height_z = 0.46
    for ti in range(n_teeth):
        vn = -0.90 + 1.80 * (ti / (n_teeth - 1))
        # Match rim vertex coordinates of _build_trap_lobe at u=1.0
        w_y = length_y * (0.30 + 0.72 * math.sin(0.96 * math.pi))
        y = vn * w_y
        arc = math.sqrt(max(0.0, 1.0 - (vn * 0.94) ** 2))
        z = height_z * (0.36 + 0.64 * arc)
        x = sx * (0.04 + 0.20 * math.sin(0.88 * math.pi) * (0.35 + 0.65 * arc) + 0.14 + 0.025)
        base_pos = Vector((x, y, z))

        # Fan radially outward along the curved rim with gentle inward-curling tips
        side_offset = 0.025 if (side == "L" and ti % 2 == 0) else 0.0
        dir_vec = Vector((sx * 0.34, vn * 0.68 + side_offset, 0.76)).normalized()
        bend_vec = Vector((-sx * 0.055, vn * 0.020, 0.035))
        t_len = 0.155 + 0.045 * arc + (0.012 if ti % 2 == 0 else -0.008)
        parts.append(
            _build_curved_tooth(
                f"Car_Tooth_{side}_{ti}", col, vc_mat,
                base_pos, dir_vec, t_len, 0.0145, bend_vec,
            )
        )

    # 3 subtle tiny trigger hairs inside the digestive cup
    for hi, (hy, hz) in enumerate([(-0.12, 0.24), (0.0, 0.30), (0.12, 0.24)]):
        b_pos = Vector((sx * 0.17, hy, hz))
        parts.append(
            _build_curved_tooth(
                f"Car_Hair_{side}_{hi}", col, vc_mat,
                b_pos, Vector((-sx, 0.0, 0.18)).normalized(), 0.065, 0.006, Vector((0, 0, 0.01)),
            )
        )

    jaw_mesh = join_objects(parts, f"CarnivoreJaw_{side}_Mesh")
    _bake_vcol_warm_ao(jaw_mesh, f"Flw_CarnivoreJaw_{side}", size=512, rough_base=0.46, ao_samples=12)
    jaw_mesh.parent = jaw
    jaw_mesh.matrix_parent_inverse.identity()
    return jaw, [jaw_mesh]


def build_carnivore_flytrap(out_glb: str = DEFAULT_OUT_GLB) -> dict:
    _clear_scene_safely()
    col = bpy.data.collections.new("Flower_carnivore")
    bpy.context.scene.collection.children.link(col)

    vc_mat = _make_vertex_color_mat("_TmpCarVCol", rough=0.48)

    stem_parts = _build_stem_and_leaves(col, vc_mat)
    stem_mesh = join_objects(stem_parts, "Flower_carnivore_Body")
    _bake_vcol_warm_ao(stem_mesh, "Flw_carnivore_Stem", size=512, rough_base=0.50, ao_samples=12)

    _build_jaw(col, vc_mat, "L", -1.0)
    _build_jaw(col, vc_mat, "R", 1.0)

    # Subtle glowing honey-amber nectar core nestled cleanly inside the hinge cup
    c_mat = make_mat("Flw_carnivore_Core", "#FFD24A", rough=0.38, em_c="#FF9F1C", em_s=0.36)
    add_sphere("FlowerCore", col, c_mat, (0.0, 0.0, HINGE_Z + 0.09), (0.068, 0.068, 0.058), u=20, v=14)

    if "_TmpCarVCol" in bpy.data.materials:
        bpy.data.materials.remove(bpy.data.materials["_TmpCarVCol"])

    kw = dict(filepath=out_glb, export_format="GLB", use_selection=False, export_yup=True, export_materials="EXPORT")
    with _view3d_override(stem_mesh):
        try:
            bpy.ops.export_scene.gltf(**kw, export_image_format="WEBP")
        except TypeError:
            bpy.ops.export_scene.gltf(**kw)

    return {"kb": round(os.path.getsize(out_glb) / 1024, 1)}


if __name__ == "__main__":
    print("CARNIVORE_BUILD_RESULT:", build_carnivore_flytrap())
