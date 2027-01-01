"""Stylized Low-Poly Faceted Tree + Hanging Beehive matching the 3D Modeling Reference sheet 1-to-1."""

import math
import os
import sys
import bpy
import bmesh
from mathutils import Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from materials import _new_mat, _set_input, _hex_rgba
from mesh_utils import link_obj, assign_mat
from build_all import _clear_scene_safely


def _set_flat(obj: bpy.types.Object):
    if obj.type == "MESH" and obj.data:
        for p in obj.data.polygons:
            p.use_smooth = False


def _add_faceted_tube(name, col, mat, points, radii, segments=6) -> bpy.types.Object:
    """Crisp flat-shaded low-poly faceted polygonal limb/trunk/root."""
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    pts = [Vector(p) for p in points]
    n = len(pts)
    rings = []
    prev_up = Vector((0, 0, 1))
    for i, p in enumerate(pts):
        if i == 0:
            t = (pts[1] - pts[0]).normalized()
        elif i == n - 1:
            t = (pts[-1] - pts[-2]).normalized()
        else:
            t = (pts[i + 1] - pts[i - 1]).normalized()
        if abs(t.dot(prev_up)) > 0.94:
            prev_up = Vector((1, 0, 0)) if abs(t.x) < 0.9 else Vector((0, 1, 0))
        bn = t.cross(prev_up).normalized()
        nm = bn.cross(t).normalized()
        prev_up = nm
        r = radii[i]
        ring = []
        for s in range(segments):
            ang = (2.0 * math.pi * s) / segments + (0.25 if i % 2 else 0.0)
            ring.append(bm.verts.new(p + (nm * math.cos(ang) + bn * math.sin(ang)) * r))
        rings.append(ring)
    for i in range(n - 1):
        for s in range(segments):
            sn = (s + 1) % segments
            bm.faces.new((rings[i][s], rings[i][sn], rings[i + 1][sn], rings[i + 1][s]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    assign_mat(obj, mat)
    _set_flat(obj)
    link_obj(obj, col)
    return obj


def _add_lowpoly_canopy_puff(name, col, mat, loc, radius, seed) -> bpy.types.Object:
    """Crisp flat-shaded subdivided-2 icosphere (~80 rich faceted triangles per cluster, matching reference!)."""
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=radius)
    for v in bm.verts:
        p = v.co
        jitter = (
            1.0
            + 0.065 * math.sin(p.x * 2.2 + seed) * math.cos(p.y * 2.4 - seed)
            + 0.04 * math.sin(p.z * 3.1 + seed * 1.5)
        )
        v.co *= jitter
        if v.co.z < 0:
            v.co.z *= 0.88
    for f in bm.faces:
        f.smooth = False
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    assign_mat(obj, mat)
    _set_flat(obj)
    link_obj(obj, col)
    return obj


def _add_faceted_torus(name, col, mat, loc, rot=(0, 0, 0), maj=0.5, min_r=0.12, maj_seg=10, min_seg=6) -> bpy.types.Object:
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    rings = []
    for i in range(maj_seg):
        th = 2.0 * math.pi * i / maj_seg
        cx, cy = math.cos(th), math.sin(th)
        ring = []
        for j in range(min_seg):
            ph = 2.0 * math.pi * j / min_seg
            r = maj + min_r * math.cos(ph)
            z = min_r * math.sin(ph)
            ring.append(bm.verts.new((r * cx, r * cy, z)))
        rings.append(ring)
    for i in range(maj_seg):
        inext = (i + 1) % maj_seg
        for j in range(min_seg):
            jnext = (j + 1) % min_seg
            bm.faces.new((rings[i][j], rings[inext][j], rings[inext][jnext], rings[i][jnext]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    obj.rotation_euler = rot
    assign_mat(obj, mat)
    _set_flat(obj)
    link_obj(obj, col)
    return obj


def build_lowpoly_tree():
    _clear_scene_safely()
    root_col = bpy.context.scene.collection
    col = bpy.data.collections.new("StylizedLowPolyTree")
    studio_col = bpy.data.collections.new("Studio")
    root_col.children.link(col)
    root_col.children.link(studio_col)

    # Rich, Vibrant Stylized Low-Poly Palette (saturated & matte so it never blows out in sunlight!)
    def solid_mat(name, hex_c, rough=0.90):
        m, _nt, bsdf = _new_mat(name)
        _set_input(bsdf, "Base Color", _hex_rgba(hex_c))
        _set_input(bsdf, "Roughness", rough)
        _set_input(bsdf, "Specular IOR Level", 0.15)
        return m

    m_bark = solid_mat("Mat_LP_Bark", "#9E764A", 0.92)
    m_fol_top = solid_mat("Mat_LP_FoliageSun", "#78B833", 0.90)
    m_fol_mid = solid_mat("Mat_LP_FoliageMid", "#4E9424", 0.92)
    m_fol_dk = solid_mat("Mat_LP_FoliageDeep", "#2E6B1A", 0.94)
    m_rope = solid_mat("Mat_LP_Rope", "#7A4820", 0.90)
    m_hive1 = solid_mat("Mat_LP_HiveGold", "#DC9618", 0.56)
    m_hive2 = solid_mat("Mat_LP_HiveShade", "#B56F0C", 0.60)
    m_hole = solid_mat("Mat_LP_HiveHole", "#261004", 0.95)

    # 1. Crisp 10-sided Faceted Trunk with intermediate sculptural rings
    _add_faceted_tube(
        "Tree_Trunk", col, m_bark,
        [(0.0, 0.0, 0.0), (0.02, 0.0, 0.8), (0.05, 0.01, 1.8), (0.08, 0.02, 3.0), (0.05, 0.01, 4.2), (0.02, 0.0, 5.3), (0.0, 0.0, 6.4)],
        [0.94, 0.68, 0.52, 0.45, 0.41, 0.36, 0.24], segments=10,
    )

    # 5 Sharp Angular Low-Poly Flared Root Buttresses
    for i in range(5):
        ang = (2.0 * math.pi * i) / 5.0 + 0.22
        ca, sa = math.cos(ang), math.sin(ang)
        _add_faceted_tube(
            f"Tree_Root_{i}", col, m_bark,
            [(ca * 0.35, sa * 0.35, 1.25), (ca * 0.72, sa * 0.72, 0.68), (ca * 1.15, sa * 1.15, 0.28), (ca * 1.65, sa * 1.65, 0.04)],
            [0.44, 0.36, 0.24, 0.09], segments=7,
        )

    # 2. Angular Faceted Branches (8-sided for refined low-poly detail)
    _add_faceted_tube(
        "Tree_Branch_Left", col, m_bark,
        [(0.0, 0.0, 4.1), (-0.65, 0.02, 4.6), (-1.25, 0.05, 5.15), (-1.85, 0.08, 5.95)],
        [0.32, 0.26, 0.21, 0.14], segments=8,
    )
    _add_faceted_tube(
        "Tree_Branch_Hive", col, m_bark,
        [(0.06, 0.0, 3.65), (0.65, -0.01, 4.05), (1.20, -0.02, 4.35), (2.10, -0.02, 4.15), (2.75, 0.0, 4.78)],
        [0.30, 0.26, 0.22, 0.16, 0.08], segments=8,
    )
    _add_faceted_tube(
        "Tree_Branch_Back", col, m_bark,
        [(0.0, 0.05, 4.65), (0.14, 0.62, 5.22), (0.25, 1.15, 5.75)],
        [0.26, 0.20, 0.15], segments=8,
    )

    # 3. 13 Crisp Faceted Low-Poly Icosphere Canopy Clusters (subdivisions=2, lush layered silhouette!)
    canopy_specs = [
        (0.05, 0.00, 8.80, 1.85, m_fol_top),   # Crown top peak
        (-1.45, -0.20, 7.65, 1.48, m_fol_mid), # Upper-left
        (1.50, -0.20, 7.75, 1.45, m_fol_top),  # Upper-right
        (-2.35, 0.15, 6.25, 1.42, m_fol_dk),   # Far-left lower puff
        (2.40, 0.10, 6.45, 1.38, m_fol_mid),   # Far-right puff
        (-0.35, -1.25, 7.15, 1.45, m_fol_top), # Front-left prominent puff
        (1.15, -1.15, 6.45, 1.35, m_fol_mid),  # Front-right lower puff
        (-1.25, 1.20, 7.05, 1.45, m_fol_dk),   # Back-left
        (1.25, 1.25, 7.10, 1.48, m_fol_mid),   # Back-right
        (0.05, 1.55, 7.95, 1.50, m_fol_top),   # Back-top
        (0.00, -0.10, 6.45, 1.35, m_fol_dk),   # Inner underside core
        (-1.75, -0.85, 6.55, 1.22, m_fol_mid), # Extra front-left fullness
        (1.85, -0.75, 7.05, 1.20, m_fol_top),  # Extra front-right fullness
    ]
    for idx, (px, py, pz, r, mat) in enumerate(canopy_specs):
        _add_lowpoly_canopy_puff(f"Tree_Canopy_{idx:02d}", col, mat, (px, py, pz), r, idx * 2.1 + 0.5)

    # 4. Faceted Hanging Beehive on Right Branch (16-sided refined golden rings!)
    hx, hy = 2.08, -0.02
    _add_faceted_torus("Hive_RopeLoop", col, m_rope, loc=(hx, hy, 4.18), rot=(0.0, math.pi * 0.5, -0.15), maj=0.22, min_r=0.052, maj_seg=14, min_seg=8)
    _add_faceted_tube("Hive_RopeCord", col, m_rope, [(hx, hy, 4.02), (hx, hy, 3.55)], [0.055, 0.050], segments=8)

    tiers = [
        (3.48, 0.30, 0.095, m_hive1),
        (3.32, 0.48, 0.105, m_hive1),
        (3.14, 0.58, 0.110, m_hive2),
        (2.96, 0.56, 0.110, m_hive1),
        (2.79, 0.46, 0.100, m_hive2),
        (2.64, 0.32, 0.090, m_hive2),
    ]
    for i, (tz, maj, min_r, hmat) in enumerate(tiers):
        _add_faceted_torus(f"Hive_Tier_{i}", col, hmat, loc=(hx, hy, tz), maj=maj, min_r=min_r, maj_seg=16, min_seg=8)

    # Faceted dark beehive entrance hole (on outer +X/-Y side)
    _add_lowpoly_canopy_puff("Hive_Entrance", col, m_hole, (hx + 0.56, hy - 0.18, 2.98), 0.16, 1.0)

    import studio
    cam = studio.setup_studio(studio_col)
    target = Vector((0.35, 0.0, 5.0))
    cam.location = Vector((0.4, -17.5, 5.2))
    cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()

    return {"objects": len(col.objects), "collection": "StylizedLowPolyTree"}
