"""Build the Storybook Stylized Tree + Hanging Beehive in Blender 5.3 matching the reference art."""

import math
import os
import sys
import random
import bpy
import bmesh
import numpy as np
from mathutils import Vector, Euler

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from textures import _create_image, _hex
from materials import _new_mat, _set_input, _hex_rgba, _add_noise_bump
from mesh_utils import add_uv_sphere, add_tube, add_torus, assign_mat, set_smooth, link_obj
from build_all import _clear_scene_safely


def _make_bark_texture() -> bpy.types.Image:
    """Warm creamy-tan painterly stylized wood bark with flowing vertical grooves."""
    w, h = 512, 512
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    u = x / (w - 1)
    v = y / (h - 1)

    wave = (
        0.5
        + 0.28 * np.sin(u * 2.0 * np.pi * 10.0 + 1.4 * np.sin(v * 2.0 * np.pi * 1.5))
        + 0.14 * np.sin(u * 2.0 * np.pi * 23.0 - 0.9 * np.cos(v * 2.0 * np.pi * 2.5))
        + 0.08 * np.cos(u * 2.0 * np.pi * 47.0 + v * 6.0)
    )
    wave = np.clip(wave, 0.0, 1.0)[..., None]
    dk = _hex("#9E7447")
    mid = _hex("#CFA670")
    lt = _hex("#EED0A0")
    col = np.where(wave < 0.5, dk + (mid - dk) * (wave * 2.0), mid + (lt - mid) * ((wave - 0.5) * 2.0))

    rgba = np.ones((h, w, 4), dtype=np.float32)
    rgba[..., :3] = col
    return _create_image("Tex_StorybookBark", w, h, rgba)


def _make_foliage_texture() -> bpy.types.Image:
    """Painterly sunlit lime-top -> fresh meadow green -> deep forest underside canopy gradient."""
    w, h = 512, 512
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    u = x / (w - 1)
    v = y / (h - 1)

    # Organic leaf-cluster dapple in UV space
    dapple = (
        0.07 * np.sin(u * 2.0 * np.pi * 9.0 + v * 7.0)
        + 0.05 * np.cos(u * 2.0 * np.pi * 17.0 - v * 13.0)
    )
    vt = np.clip(v + dapple, 0.0, 1.0)[..., None]

    deep = _hex("#275A26")
    mid = _hex("#62A332")
    sun = _hex("#C2DE4C")
    col = np.where(vt < 0.52, deep + (mid - deep) * (vt / 0.52), mid + (sun - mid) * ((vt - 0.52) / 0.48))

    rgba = np.ones((h, w, 4), dtype=np.float32)
    rgba[..., :3] = col
    return _create_image("Tex_StorybookFoliage", w, h, rgba)


def _build_tree_materials():
    mats = {}

    bark_img = _make_bark_texture()
    mat, nt, bsdf = _new_mat("Mat_TreeBark")
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = bark_img
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    _set_input(bsdf, "Roughness", 0.82)
    _add_noise_bump(nt, bsdf, scale=14.0, strength=0.08)
    mats["bark"] = mat

    fol_img = _make_foliage_texture()
    mat, nt, bsdf = _new_mat("Mat_TreeFoliage")
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = fol_img
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    _set_input(bsdf, "Roughness", 0.78)
    mats["foliage"] = mat

    for name, hex_c in (("leaf_sun", "#BCDD48"), ("leaf_mid", "#6BA934"), ("leaf_dark", "#356F29")):
        mat, _nt, bsdf = _new_mat(f"Mat_{name}")
        _set_input(bsdf, "Base Color", _hex_rgba(hex_c))
        _set_input(bsdf, "Roughness", 0.74)
        mats[name] = mat

    mat, _nt, bsdf = _new_mat("Mat_HiveRope")
    _set_input(bsdf, "Base Color", _hex_rgba("#8A5A2B"))
    _set_input(bsdf, "Roughness", 0.85)
    mats["rope"] = mat

    mat, _nt, bsdf = _new_mat("Mat_HiveGold")
    _set_input(bsdf, "Base Color", _hex_rgba("#E8A424"))
    _set_input(bsdf, "Roughness", 0.44)
    _set_input(bsdf, "Coat Weight", 0.25)
    mats["hive_gold"] = mat

    mat, _nt, bsdf = _new_mat("Mat_HiveHole")
    _set_input(bsdf, "Base Color", _hex_rgba("#2B1306"))
    _set_input(bsdf, "Roughness", 0.90)
    mats["hive_hole"] = mat

    mat, _nt, bsdf = _new_mat("Mat_HiveHoney")
    _set_input(bsdf, "Base Color", _hex_rgba("#FFB810"))
    _set_input(bsdf, "Roughness", 0.06)
    _set_input(bsdf, "Coat Weight", 1.0)
    _set_input(bsdf, "Emission Color", _hex_rgba("#FFA200"))
    _set_input(bsdf, "Emission Strength", 0.35)
    mats["honey"] = mat

    return mats


def _add_faceted_puff(name, col, mat, loc, radius, seed) -> bpy.types.Object:
    """Create a cute low-poly faceted foliage puff with clean vertical gradient UVs."""
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=radius)
    uv_layer = bm.loops.layers.uv.verify()

    for v in bm.verts:
        p = v.co
        bump = (
            1.0
            + 0.11 * math.sin(p.x * 1.9 + seed) * math.cos(p.y * 1.8 - seed)
            + 0.07 * math.sin(p.z * 2.4 + seed * 1.7)
        )
        v.co *= bump
        if v.co.z < 0:
            v.co.z *= 0.84

    for f in bm.faces:
        f.smooth = False  # crisp painterly low-poly facets matching reference!
        for loop in f.loops:
            co = loop.vert.co
            u = (math.atan2(co.y, co.x) / (2.0 * math.pi)) + 0.5
            v_coord = max(0.0, min(1.0, (co.z / max(0.001, radius)) * 0.52 + 0.50))
            loop[uv_layer].uv = (u, v_coord)

    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    assign_mat(obj, mat)
    link_obj(obj, col)
    return obj


def _add_leaf_sprig(name, col, mat, loc, direction: Vector, scale=1.0) -> bpy.types.Object:
    """Cute flat diamond-leaf cluster poking out of the canopy silhouette."""
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    # 2 crossed curved diamond leaf blades
    for yaw in (-0.35, 0.35):
        cy, sy = math.cos(yaw), math.sin(yaw)
        pts = [
            Vector((0.0, 0.0, 0.0)),
            Vector((0.20 * cy, 0.20 * sy, 0.32)),
            Vector((0.0, 0.0, 0.78)),
            Vector((-0.20 * cy, -0.20 * sy, 0.32)),
        ]
        verts = [bm.verts.new(p * scale) for p in pts]
        bm.faces.new(verts)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    obj.rotation_euler = Vector((0, 0, 1)).rotation_difference(direction.normalized()).to_euler("XYZ")
    assign_mat(obj, mat)
    link_obj(obj, col)
    return obj


def build_storybook_tree():
    _clear_scene_safely()
    root_col = bpy.context.scene.collection
    col = bpy.data.collections.new("StorybookTree")
    studio_col = bpy.data.collections.new("Studio")
    root_col.children.link(col)
    root_col.children.link(studio_col)

    mats = _build_tree_materials()

    # 1. Graceful S-curved Sculpted Trunk (height ~6.0 before canopy)
    trunk_pts = [
        (0.00, 0.00, 0.00),
        (0.10, -0.05, 1.35),
        (0.28, 0.06, 2.85),
        (0.06, 0.02, 4.45),
        (-0.08, -0.04, 5.95),
        (0.04, 0.00, 7.20),
    ]
    trunk_rads = [1.05, 0.72, 0.56, 0.46, 0.38, 0.26]
    add_tube("Tree_Trunk", col, mats["bark"], trunk_pts, trunk_rads, segments=18)

    # 5 Flaring Stylized Root Buttresses gripping the meadow ground
    for i in range(5):
        ang = (2.0 * math.pi * i) / 5.0 + 0.35
        ca, sa = math.cos(ang), math.sin(ang)
        r_pts = [
            (ca * 0.45, sa * 0.45, 1.35),
            (ca * 0.95, sa * 0.95, 0.52),
            (ca * 1.55, sa * 1.55, 0.14),
            (ca * 1.95, sa * 1.95, -0.04),
        ]
        add_tube(f"Tree_Root_{i}", col, mats["bark"], r_pts, [0.46, 0.36, 0.22, 0.08], segments=12)

    # 2. Main Branches (including dedicated lower-left hive branch!)
    branches = [
        # Lower-left branch holding the hanging beehive (at x ~ -2.05, z ~ 4.45)
        ("Tree_Branch_Hive", [(0.12, 0.02, 3.85), (-0.95, -0.08, 4.55), (-2.05, -0.10, 4.78), (-2.85, -0.05, 5.25)], [0.34, 0.26, 0.20, 0.11]),
        # Upper-left support fork
        ("Tree_Branch_UL", [(-0.02, 0.00, 4.85), (-1.15, 0.18, 6.20), (-2.15, 0.25, 7.25)], [0.30, 0.22, 0.12]),
        # Right sweeping branch
        ("Tree_Branch_R", [(0.18, 0.04, 3.55), (1.35, -0.10, 4.35), (2.45, -0.15, 4.95), (3.10, 0.05, 5.65)], [0.34, 0.25, 0.18, 0.10]),
        # Back-center crown fork
        ("Tree_Branch_Back", [(0.02, 0.05, 5.35), (0.35, 1.15, 6.65), (0.55, 1.85, 7.60)], [0.28, 0.20, 0.11]),
        # Front-upper fork
        ("Tree_Branch_Front", [(0.02, -0.05, 5.55), (0.75, -1.05, 6.70), (1.15, -1.65, 7.45)], [0.26, 0.18, 0.10]),
    ]
    for b_name, b_pts, b_rads in branches:
        add_tube(b_name, col, mats["bark"], b_pts, b_rads, segments=12)

    # 3. Lush Faceted Storybook Canopy (15 overlapping foliage puffs + protruding leaf sprigs!)
    puffs = [
        (0.05, 0.00, 9.45, 2.35),   # crown top
        (-1.45, -0.45, 8.65, 1.85), # upper-left
        (1.55, -0.35, 8.45, 1.90),  # upper-right
        (-2.65, 0.15, 7.45, 1.75),  # mid-left
        (2.75, 0.25, 7.15, 1.80),   # mid-right
        (-3.55, -0.25, 6.15, 1.55), # far-left overhang
        (3.45, -0.35, 5.85, 1.65),  # far-right puff
        (-1.75, -1.25, 6.95, 1.65), # front-left
        (1.35, -1.35, 7.25, 1.75),  # front-right
        (0.15, 1.65, 8.25, 1.95),   # back-top
        (-2.15, 1.55, 6.85, 1.75),  # back-left
        (2.15, 1.55, 6.65, 1.75),   # back-right
        (0.00, -1.85, 8.15, 1.65),  # front-center
        (-0.85, 0.95, 9.10, 1.70),  # crown back-left
        (1.10, 0.95, 8.95, 1.65),   # crown back-right
    ]
    rng = random.Random(77)
    for idx, (px, py, pz, r) in enumerate(puffs):
        _add_faceted_puff(f"Tree_CanopyPuff_{idx:02d}", col, mats["foliage"], (px, py, pz), r, idx * 2.7 + 1.1)
        # 5 cute protruding leaf sprigs per puff
        for k in range(5):
            theta = rng.uniform(0.0, 2.0 * math.pi)
            phi = rng.uniform(0.25, 1.55)
            d = Vector((math.sin(phi) * math.cos(theta), math.sin(phi) * math.sin(theta), math.cos(phi)))
            l_mat = mats["leaf_sun"] if d.z > 0.35 else (mats["leaf_mid"] if d.z > -0.15 else mats["leaf_dark"])
            _add_leaf_sprig(
                f"Tree_LeafSprig_{idx:02d}_{k}", col, l_mat,
                Vector((px, py, pz)) + d * (r * 0.92), d, scale=rng.uniform(0.75, 1.25),
            )

    # 4. Hanging Golden Beehive on the Lower-Left Branch! (x = -2.05, y = -0.10)
    hx, hy = -2.05, -0.10
    # Coiled rope wrapped around branch + vertical suspension cord
    add_torus("Hive_RopeLoop1", col, mats["rope"], loc=(hx, hy, 4.78), rot=(0.0, math.pi * 0.5, 0.12), major_radius=0.25, minor_radius=0.055, major_seg=24, minor_seg=10)
    add_torus("Hive_RopeLoop2", col, mats["rope"], loc=(hx + 0.09, hy, 4.76), rot=(0.0, math.pi * 0.5, 0.12), major_radius=0.25, minor_radius=0.052, major_seg=24, minor_seg=10)
    add_tube("Hive_RopeCord", col, mats["rope"], [(hx, hy, 4.65), (hx, hy, 4.10)], [0.058, 0.054], segments=10)

    # 6 stacked golden ribbed beehive tiers
    tiers = [
        (4.02, 0.28, 0.11),
        (3.84, 0.44, 0.12),
        (3.64, 0.56, 0.13),
        (3.42, 0.59, 0.13),
        (3.20, 0.51, 0.12),
        (3.01, 0.36, 0.11),
    ]
    for i, (tz, maj, min_r) in enumerate(tiers):
        add_torus(f"Hive_Tier_{i}", col, mats["hive_gold"], loc=(hx, hy, tz), major_radius=maj, minor_radius=min_r, major_seg=28, minor_seg=12)
    add_uv_sphere("Hive_Core", col, mats["hive_gold"], loc=(hx, hy, 3.52), scale=(0.56, 0.56, 0.62), segments=24, rings=16)

    # Dark oval entrance hole cleanly in front of the golden hive ribs + glossy golden dripping honey!
    add_uv_sphere("Hive_Entrance", col, mats["hive_hole"], loc=(hx + 0.04, hy - 0.65, 3.44), scale=(0.22, 0.14, 0.27), segments=18, rings=12)
    add_tube(
        "Hive_HoneyDrip1", col, mats["honey"],
        [(hx + 0.05, hy - 0.72, 3.22), (hx + 0.07, hy - 0.74, 3.00), (hx + 0.06, hy - 0.74, 2.82)],
        [0.072, 0.034, 0.056], segments=12,
    )
    add_tube(
        "Hive_HoneyDrip2", col, mats["honey"],
        [(hx - 0.07, hy - 0.70, 3.24), (hx - 0.09, hy - 0.72, 3.06)],
        [0.050, 0.036], segments=10,
    )

    # Studio lighting & camera for visual verification render
    import studio
    cam = studio.setup_studio(studio_col)
    target = Vector((0.0, 0.0, 5.4))
    cam.location = Vector((0.4, -18.5, 5.8))
    cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()

    return {"objects": len(col.objects), "collection": "StorybookTree"}


if __name__ == "__main__":
    print(build_storybook_tree())
