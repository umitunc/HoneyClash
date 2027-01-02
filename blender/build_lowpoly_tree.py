"""Silky-smooth Super-Mario & docs/logo/tree.png Storybook Tree + Glossy Golden Beehive (Blender 5.3)."""

import math
import os
import sys
import bpy
import bmesh
import numpy as np
from mathutils import Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from textures import _create_image, _hex
from cute_bee_parts import make_mat, make_textured_mat, add_sphere, add_tube, add_torus
from build_all import _clear_scene_safely


def _make_mario_bark_img() -> bpy.types.Image:
    w, h = 512, 512
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    u, v = x / (w - 1), y / (h - 1)
    swirl = 0.5 + 0.30 * np.sin(u * 2 * np.pi * 8 + 1.2 * np.sin(v * 2 * np.pi * 2)) + 0.18 * np.sin(u * 2 * np.pi * 17 + v * 6.0)
    t = np.clip(swirl, 0.0, 1.0)[..., None]
    col = _hex("#B88954") * (1.0 - t) + _hex("#E7C692") * t
    rgba = np.ones((h, w, 4), dtype=np.float32)
    rgba[..., :3] = col
    return _create_image("Tex_MarioBark", w, h, rgba)


def _make_mario_canopy_img() -> bpy.types.Image:
    """Warm sunlit lime-gold top -> vibrant Nintendo spring green mid -> cool jade underside."""
    w, h = 256, 256
    y, _x = np.mgrid[0:h, 0:w].astype(np.float32)
    v = (y / (h - 1))[..., None]
    c_bot, c_mid, c_top = _hex("#2D7824"), _hex("#62C632"), _hex("#C8EC56")
    t1 = np.clip(v / 0.52, 0.0, 1.0)
    t2 = np.clip((v - 0.52) / 0.48, 0.0, 1.0)
    col = c_bot * (1.0 - t1) + c_mid * t1
    col = col * (1.0 - t2) + c_top * t2
    rgba = np.ones((h, w, 4), dtype=np.float32)
    rgba[..., :3] = col
    return _create_image("Tex_MarioCanopy", w, h, rgba)


def _add_smooth_puff(name, col, mat, loc, radius, seed):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=32, v_segments=22, radius=radius, calc_uvs=True)
    uv = bm.loops.layers.uv.get("UVMap") or bm.loops.layers.uv.verify()
    for v in bm.verts:
        p = v.co
        bump = 1.0 + 0.065 * math.sin(p.x * 1.9 + seed) * math.cos(p.y * 2.1 - seed) + 0.035 * math.sin(p.z * 2.7 + seed * 1.3)
        v.co *= bump
        if v.co.z < 0:
            v.co.z *= 0.86
    for f in bm.faces:
        f.smooth = True
        for lp in f.loops:
            co = lp.vert.co
            lp[uv].uv = ((math.atan2(co.y, co.x) / (2 * math.pi)) + 0.5, max(0.02, min(0.98, (co.z / radius) * 0.5 + 0.5)))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    obj.data.materials.append(mat)
    col.objects.link(obj)
    return obj


def build_smooth_tree():
    _clear_scene_safely()
    col = bpy.data.collections.new("StorybookSmoothTree")
    studio_col = bpy.data.collections.new("Studio")
    bpy.context.scene.collection.children.link(col)
    bpy.context.scene.collection.children.link(studio_col)

    m_bark = make_textured_mat("Mat_MarioBark", _make_mario_bark_img(), rough=0.80, sheen=0.14)
    m_canopy = make_textured_mat("Mat_MarioCanopy", _make_mario_canopy_img(), rough=0.78, sheen=0.18)
    m_leaf_tip = make_mat("Mat_LeafSprig", "#8FE042", rough=0.72, sheen=0.18)
    m_moss = make_mat("Mat_RootMoss", "#6ED438", rough=0.82)
    m_blossom_pk = make_mat("Mat_TreeBlossomPink", "#FFADC8", rough=0.52, coat=0.25, em_c="#FF94BA", em_s=0.06)
    m_blossom_wh = make_mat("Mat_TreeBlossomWhite", "#FFFDF6", rough=0.52, coat=0.25)
    m_blossom_lav = make_mat("Mat_RootLav", "#C29DFF", rough=0.52)
    m_blossom_ct = make_mat("Mat_TreeBlossomCore", "#FFC824", rough=0.38, coat=0.5)
    m_rope = make_mat("Mat_LP_Rope", "#915826", rough=0.84)
    m_hive1 = make_mat("Mat_LP_HiveGold", "#F7BD28", rough=0.26, coat=0.75, em_c="#D98B00", em_s=0.10)
    m_hive2 = make_mat("Mat_LP_HiveShade", "#DC8E14", rough=0.30, coat=0.68)
    m_drip = make_mat("Mat_LP_HoneyDrip", "#FFBE0A", rough=0.08, coat=1.0, em_c="#FF9E00", em_s=0.30)
    m_hole = make_mat("Mat_LP_HiveHole", "#261004", rough=0.92)

    # 1. Silky-smooth curved trunk & 6 rounded flared root buttresses
    add_tube("Tree_Trunk", col, m_bark,
             [(0, 0, -0.05), (0.04, 0, 0.9), (0.10, 0.02, 2.0), (0.10, 0.02, 3.2),
              (0.05, 0.01, 4.4), (0.02, 0, 5.5), (0, 0, 6.6)],
             [1.04, 0.74, 0.56, 0.49, 0.44, 0.38, 0.25], segs=22)
    add_sphere("Tree_Knot", col, m_bark, (-0.34, -0.36, 2.15), (0.21, 0.16, 0.25), u=18, v=12)

    for i in range(6):
        ang = (2 * math.pi * i) / 6 + 0.22
        ca, sa = math.cos(ang), math.sin(ang)
        add_tube(f"Tree_Root_{i}", col, m_bark,
                 [(ca * 0.36, sa * 0.36, 1.38), (ca * 0.78, sa * 0.78, 0.68),
                  (ca * 1.26, sa * 1.26, 0.26), (ca * 1.76, sa * 1.76, 0.03)],
                 [0.48, 0.38, 0.25, 0.10], segs=14)
        add_sphere(f"Tree_Moss_{i}", col, m_moss, (ca * 1.36, sa * 1.36, 0.14), (0.48, 0.42, 0.20), u=16, v=10)
        # Cute mini smooth root daisies & lavender tufts matching docs/logo/tree.png!
        fx, fy = ca * 1.68 + sa * 0.26, sa * 1.68 - ca * 0.26
        pm = m_blossom_lav if i % 2 == 0 else m_blossom_wh
        add_sphere(f"RootFlwC_{i}", col, m_blossom_ct, (fx, fy, 0.28), (0.08, 0.08, 0.06), u=12, v=8)
        for p in range(5):
            pa = (2 * math.pi * p) / 5
            add_sphere(f"RootFlwP_{i}_{p}", col, pm, (fx + math.cos(pa) * 0.12, fy + math.sin(pa) * 0.12, 0.26), (0.09, 0.09, 0.04), u=10, v=8)

    # 2. Smooth organic branches
    add_tube("Tree_Branch_Left", col, m_bark,
             [(0, 0, 4.15), (-0.70, 0.02, 4.68), (-1.35, 0.05, 5.25), (-1.92, 0.08, 6.02)],
             [0.34, 0.28, 0.22, 0.14], segs=16)
    add_tube("Tree_Branch_Hive", col, m_bark,
             [(0.06, 0, 3.65), (0.72, -0.01, 4.10), (1.30, -0.02, 4.38), (2.14, -0.02, 4.18), (2.78, 0, 4.84)],
             [0.32, 0.27, 0.23, 0.17, 0.085], segs=16)
    add_tube("Tree_Branch_Back", col, m_bark,
             [(0, 0.05, 4.65), (0.14, 0.62, 5.22), (0.25, 1.15, 5.75)],
             [0.27, 0.21, 0.15], segs=14)

    # 3. Metaball-fused cohesive billowing storybook canopy (ZERO sphere-intersection seams!)
    canopy_specs = [
        (0.05, 0.00, 8.85, 1.94), (-1.48, -0.20, 7.68, 1.56), (1.52, -0.20, 7.78, 1.52),
        (-2.40, 0.15, 6.32, 1.48), (2.42, 0.10, 6.48, 1.44), (-0.35, -1.28, 7.18, 1.50),
        (1.18, -1.16, 6.50, 1.40), (-1.26, 1.22, 7.08, 1.50), (1.26, 1.26, 7.12, 1.52),
        (0.05, 1.58, 7.98, 1.54), (0.00, -0.10, 6.45, 1.40), (-1.80, -0.88, 6.58, 1.28),
        (1.88, -0.78, 7.08, 1.26), (0.4, 0.1, 7.55, 1.45),
    ]
    mb = bpy.data.metaballs.new("TreeCanopy_MB")
    mb.resolution = 0.24
    mb.render_resolution = 0.24
    mb.threshold = 0.62
    for (px, py, pz, r) in canopy_specs:
        el = mb.elements.new(type="BALL")
        el.co = (px, py, pz)
        el.radius = r * 1.08
    mb_obj = bpy.data.objects.new("TreeCanopy_MBobj", mb)
    col.objects.link(mb_obj)
    bpy.context.view_layer.update()
    cmesh = bpy.data.meshes.new_from_object(mb_obj.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(mb_obj, do_unlink=True)
    bpy.data.metaballs.remove(mb, do_unlink=True)
    canopy_obj = bpy.data.objects.new("Tree_Canopy_Fused", cmesh)
    canopy_obj.data.materials.append(m_canopy)
    # Assign sunlit-top -> jade-bottom gradient UVs across fused canopy
    bm_c = bmesh.new()
    bm_c.from_mesh(canopy_obj.data)
    uv_c = bm_c.loops.layers.uv.get("UVMap") or bm_c.loops.layers.uv.verify()
    zs = [v.co.z for v in bm_c.verts]
    z_min, z_max = min(zs), max(zs)
    z_span = max(0.01, z_max - z_min)
    for f in bm_c.faces:
        f.smooth = True
        for lp in f.loops:
            co = lp.vert.co
            uu = (math.atan2(co.y, co.x) / (2 * math.pi)) + 0.5
            vv = max(0.02, min(0.98, (co.z - z_min) / z_span))
            lp[uv_c].uv = (uu, vv)
    bmesh.ops.recalc_face_normals(bm_c, faces=bm_c.faces)
    bm_c.to_mesh(canopy_obj.data)
    bm_c.free()
    col.objects.link(canopy_obj)
    sm_c = canopy_obj.modifiers.new("Smooth", "SMOOTH")
    sm_c.factor = 0.55
    sm_c.iterations = 4
    bpy.context.view_layer.objects.active = canopy_obj
    bpy.ops.object.modifier_apply(modifier=sm_c.name)

    # 4. Cute smooth 5-petal spring blossoms & soft leaf sprigs snapped FLUSH onto fused canopy!
    bpy.context.view_layer.update()
    blossom_dirs = [
        (0, Vector((-0.6, -0.82, 0.28)), True), (0, Vector((0.55, -0.78, 0.42)), False),
        (5, Vector((-0.18, -0.95, 0.22)), True), (6, Vector((0.45, -0.90, 0.18)), False),
        (3, Vector((-0.88, -0.52, 0.20)), True), (4, Vector((0.90, -0.42, 0.18)), False),
        (1, Vector((-0.72, -0.58, 0.48)), False), (2, Vector((0.72, -0.55, 0.46)), True),
        (0, Vector((0.05, -0.25, 0.98)), True), (9, Vector((0.18, 0.85, 0.55)), False),
        (7, Vector((-0.68, 0.72, 0.24)), True), (8, Vector((0.70, 0.70, 0.26)), False),
    ]
    for idx, (c_idx, dir_v, is_pink) in enumerate(blossom_dirs):
        px, py, pz, r = canopy_specs[c_idx]
        d = dir_v.normalized()
        probe = Vector((px, py, pz)) + d * (r + 0.5)
        hit, loc, norm, _fi = canopy_obj.closest_point_on_mesh(probe)
        if not hit:
            loc, norm = Vector((px, py, pz)) + d * r, d
        bp = loc + norm * 0.03
        rot_e = Vector((0, 0, 1)).rotation_difference(norm).to_euler("XYZ")
        rot_m = rot_e.to_matrix()
        pm = m_blossom_pk if is_pink else m_blossom_wh
        add_sphere(f"Tree_BlC_{idx:02d}", col, m_blossom_ct, bp, (0.13, 0.13, 0.09), rot_e, u=14, v=10)
        for p in range(5):
            pa = (2 * math.pi * p) / 5
            add_sphere(f"Tree_BlP_{idx:02d}_{p}", col, pm,
                       bp + rot_m @ Vector((math.cos(pa) * 0.21, math.sin(pa) * 0.21, -0.015)),
                       (0.15, 0.14, 0.065), rot_e, u=12, v=8)

    # Plump smooth accent leaf sprigs snapped flush on crown silhouette
    for idx, (c_idx, ang_xy, elev) in enumerate([(0, 0.6, 0.7), (0, 2.5, 0.65), (1, 2.8, 0.4), (2, 0.3, 0.45),
                                                 (3, 3.2, 0.1), (4, 0.1, 0.15), (5, -1.8, 0.2), (6, -1.1, 0.15)]):
        px, py, pz, r = canopy_specs[c_idx]
        d = Vector((math.cos(ang_xy) * math.cos(elev), math.sin(ang_xy) * math.cos(elev), math.sin(elev))).normalized()
        probe = Vector((px, py, pz)) + d * (r + 0.5)
        hit, loc, norm, _fi = canopy_obj.closest_point_on_mesh(probe)
        if not hit:
            loc, norm = Vector((px, py, pz)) + d * r, d
        lp = loc - norm * 0.03
        rot_e = Vector((0, 0, 1)).rotation_difference(norm).to_euler("XYZ")
        add_sphere(f"LeafSprig_{idx}", col, m_leaf_tip, lp, (0.18, 0.12, 0.34), rot_e, u=12, v=10)

    # 5. Smooth glossy golden skep beehive (Hive_* prefix preserved!)
    hx, hy = 2.10, -0.02
    add_torus("Hive_RopeLoop", col, m_rope, (hx, hy, 4.20), (0, math.pi * 0.5, -0.15), 0.22, 0.058, 24, 14)
    add_tube("Hive_RopeCord", col, m_rope, [(hx, hy, 4.04), (hx, hy, 3.52)], [0.06, 0.055], segs=14)
    add_sphere("Hive_Core", col, m_hive2, (hx, hy, 3.04), (0.56, 0.56, 0.54), u=28, v=18)
    for i, (tz, maj, min_r, hm) in enumerate([
        (3.46, 0.32, 0.115, m_hive1), (3.29, 0.50, 0.125, m_hive1), (3.11, 0.60, 0.130, m_hive2),
        (2.92, 0.58, 0.130, m_hive1), (2.74, 0.48, 0.120, m_hive2), (2.59, 0.34, 0.105, m_hive2),
    ]):
        add_torus(f"Hive_Tier_{i}", col, hm, (hx, hy, tz), (0, 0, 0), maj, min_r, 32, 16)
    for idx, (dx, dy, len_d) in enumerate([(0.26, -0.22, 0.40), (-0.18, -0.28, 0.30), (0.04, 0.24, 0.26)]):
        add_tube(f"Hive_Drip_{idx}", col, m_drip, [(hx + dx, hy + dy, 2.72), (hx + dx, hy + dy, 2.72 - len_d)], [0.068, 0.036], segs=14)
        add_sphere(f"Hive_Drop_{idx}", col, m_drip, (hx + dx, hy + dy, 2.68 - len_d), (0.065, 0.065, 0.082), u=14, v=10)
    add_sphere("Hive_Entrance", col, m_hole, (hx + 0.60, hy - 0.16, 2.98), (0.16, 0.17, 0.19), u=18, v=14)
    return col, studio_col


if __name__ == "__main__":
    col, studio_col = build_smooth_tree()
    repo = os.path.dirname(SCRIPT_DIR)
    out_glb = os.path.join(repo, "public", "assets", "models", "storybook_tree.glb")
    bpy.ops.object.select_all(action="DESELECT")
    for o in col.objects:
        o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=out_glb, export_format="GLB", use_selection=True, export_yup=True)
    print(f"BUILT smooth tree: {out_glb} ({round(os.path.getsize(out_glb)/1024, 1)} KB)")
    if "--preview-dir" in sys.argv:
        pdir = sys.argv[sys.argv.index("--preview-dir") + 1]
        os.makedirs(pdir, exist_ok=True)
        import studio
        cam = studio.setup_studio(studio_col)
        target = Vector((0.4, 0, 4.9))
        cam.location = Vector((1.8, -16.8, 5.4))
        cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()
        sc = bpy.context.scene
        sc.render.resolution_x, sc.render.resolution_y = 640, 640
        sc.render.filepath = os.path.join(pdir, "preview_tree.png")
        bpy.ops.render.render(write_still=True)
