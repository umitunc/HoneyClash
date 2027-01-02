"""Upgraded Storybook Low-Poly Tree + Dripping Golden Beehive (Blender 5.3)."""

import math
import os
import sys
import bpy
import bmesh
from mathutils import Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from cute_bee_parts import make_mat, add_ico, add_tube, add_torus, add_cyl
from build_all import _clear_scene_safely


def _add_canopy_puff(name, col, mat, loc, radius, seed):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=radius)
    for v in bm.verts:
        p = v.co
        bump = (
            1.0
            + 0.068 * math.sin(p.x * 2.1 + seed) * math.cos(p.y * 2.3 - seed)
            + 0.042 * math.sin(p.z * 2.9 + seed * 1.4)
        )
        v.co *= bump
        if v.co.z < 0:
            v.co.z *= 0.86
    for f in bm.faces:
        f.smooth = False
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    obj.data.materials.append(mat)
    col.objects.link(obj)
    return obj


def build_lowpoly_tree():
    _clear_scene_safely()
    col = bpy.data.collections.new("StylizedLowPolyTree")
    studio_col = bpy.data.collections.new("Studio")
    bpy.context.scene.collection.children.link(col)
    bpy.context.scene.collection.children.link(studio_col)

    m_bark = make_mat("Mat_LP_Bark", "#B58450", rough=0.90)
    m_bark_hi = make_mat("Mat_LP_BarkHi", "#C7965E", rough=0.88)
    m_fol_top = make_mat("Mat_LP_FoliageSun", "#8CE03F", rough=0.88)
    m_fol_mid = make_mat("Mat_LP_FoliageMid", "#55BD2B", rough=0.90)
    m_fol_dk = make_mat("Mat_LP_FoliageDeep", "#308A1E", rough=0.92)
    m_blossom_pk = make_mat("Mat_TreeBlossomPink", "#FFB3CE", rough=0.72, em_c="#FF94BA", em_s=0.06)
    m_blossom_wh = make_mat("Mat_TreeBlossomWhite", "#FFFDF4", rough=0.72)
    m_blossom_ct = make_mat("Mat_TreeBlossomCore", "#FFC824", rough=0.55)
    m_rope = make_mat("Mat_LP_Rope", "#8C5424", rough=0.90)
    m_hive1 = make_mat("Mat_LP_HiveGold", "#F5B824", rough=0.40, coat=0.45, em_c="#D48800", em_s=0.10)
    m_hive2 = make_mat("Mat_LP_HiveShade", "#DC8E14", rough=0.44, coat=0.40)
    m_drip = make_mat("Mat_LP_HoneyDrip", "#FFBE0A", rough=0.12, coat=0.95, em_c="#FF9E00", em_s=0.28)
    m_hole = make_mat("Mat_LP_HiveHole", "#261004", rough=0.95)
    m_moss = make_mat("Mat_LP_Moss", "#7AD63B", rough=0.92)

    # 1. Warm Honey-Tan Faceted Trunk + Flared Cute Roots + Moss collar
    add_tube("Tree_Trunk", col, m_bark,
             [(0, 0, 0), (0.03, 0, 0.9), (0.08, 0.02, 2.0), (0.09, 0.02, 3.2),
              (0.05, 0.01, 4.4), (0.02, 0, 5.5), (0, 0, 6.5)],
             [0.98, 0.72, 0.56, 0.48, 0.43, 0.37, 0.25], segs=9)
    add_ico("Tree_Knot", col, m_bark_hi, (-0.32, -0.36, 2.15), (0.20, 0.16, 0.24), subdiv=1)

    for i in range(5):
        ang = (2.0 * math.pi * i) / 5.0 + 0.22
        ca, sa = math.cos(ang), math.sin(ang)
        add_tube(f"Tree_Root_{i}", col, m_bark,
                 [(ca * 0.36, sa * 0.36, 1.30), (ca * 0.76, sa * 0.76, 0.65),
                  (ca * 1.24, sa * 1.24, 0.26), (ca * 1.72, sa * 1.72, 0.03)],
                 [0.46, 0.36, 0.24, 0.09], segs=7)
        if i % 2 == 0:
            add_ico(f"Tree_Moss_{i}", col, m_moss, (ca * 1.24, sa * 1.24, 0.24), (0.36, 0.30, 0.16), subdiv=1)

    # 2. Expressive Storybook Branches
    add_tube("Tree_Branch_Left", col, m_bark,
             [(0, 0, 4.15), (-0.70, 0.02, 4.68), (-1.35, 0.05, 5.25), (-1.92, 0.08, 6.02)],
             [0.33, 0.27, 0.22, 0.14], segs=7)
    add_tube("Tree_Branch_Hive", col, m_bark,
             [(0.06, 0, 3.65), (0.70, -0.01, 4.08), (1.28, -0.02, 4.38),
              (2.14, -0.02, 4.18), (2.78, 0, 4.82)],
             [0.31, 0.27, 0.23, 0.17, 0.08], segs=7)
    add_tube("Tree_Branch_Back", col, m_bark,
             [(0, 0.05, 4.65), (0.14, 0.62, 5.22), (0.25, 1.15, 5.75)],
             [0.26, 0.20, 0.15], segs=7)

    # 3. Lush 3-Tone Spring-Meadow Faceted Canopy Clusters
    canopy_specs = [
        (0.05, 0.00, 8.85, 1.92, m_fol_top),
        (-1.48, -0.20, 7.68, 1.54, m_fol_mid),
        (1.52, -0.20, 7.78, 1.50, m_fol_top),
        (-2.40, 0.15, 6.32, 1.46, m_fol_dk),
        (2.42, 0.10, 6.48, 1.42, m_fol_mid),
        (-0.35, -1.28, 7.18, 1.48, m_fol_top),
        (1.18, -1.16, 6.50, 1.38, m_fol_mid),
        (-1.26, 1.22, 7.08, 1.48, m_fol_dk),
        (1.26, 1.26, 7.12, 1.50, m_fol_mid),
        (0.05, 1.58, 7.98, 1.52, m_fol_top),
        (0.00, -0.10, 6.45, 1.38, m_fol_dk),
        (-1.80, -0.88, 6.58, 1.26, m_fol_mid),
        (1.88, -0.78, 7.08, 1.24, m_fol_top),
    ]
    for idx, (px, py, pz, r, mat) in enumerate(canopy_specs):
        _add_canopy_puff(f"Tree_Canopy_{idx:02d}", col, mat, (px, py, pz), r, idx * 2.1 + 0.5)

    # 4. Cute Pink & White Low-Poly Spring Blossoms seated visibly on outer canopy surface!
    blossom_dirs = [
        (0, Vector((-0.6, -0.82, 0.28)), True),
        (0, Vector((0.55, -0.78, 0.42)), False),
        (5, Vector((-0.18, -0.95, 0.22)), True),
        (6, Vector((0.45, -0.90, 0.18)), False),
        (3, Vector((-0.88, -0.52, 0.20)), True),
        (4, Vector((0.90, -0.42, 0.18)), False),
        (1, Vector((-0.72, -0.58, 0.48)), False),
        (2, Vector((0.72, -0.55, 0.46)), True),
        (0, Vector((0.05, -0.25, 0.98)), True),
        (9, Vector((0.18, 0.85, 0.55)), False),
        (7, Vector((-0.68, 0.72, 0.24)), True),
        (8, Vector((0.70, 0.70, 0.26)), False),
    ]
    for idx, (c_idx, dir_v, is_pink) in enumerate(blossom_dirs):
        px, py, pz, r, _ = canopy_specs[c_idx]
        d = dir_v.normalized()
        bp = Vector((px, py, pz)) + d * (r + 0.08)
        rot_e = Vector((0, 0, 1)).rotation_difference(d).to_euler("XYZ")
        pmat = m_blossom_pk if is_pink else m_blossom_wh
        add_ico(f"Tree_BlossomCore_{idx:02d}", col, m_blossom_ct, bp, (0.14, 0.14, 0.10), rot=rot_e, subdiv=1)
        rot_m = rot_e.to_matrix()
        for p in range(5):
            pa = (2.0 * math.pi * p) / 5.0
            off = rot_m @ Vector((math.cos(pa) * 0.23, math.sin(pa) * 0.23, -0.02))
            add_ico(f"Tree_Blossom_{idx:02d}_{p}", col, pmat, bp + off, (0.16, 0.16, 0.07), rot=rot_e, subdiv=1)

    # 5. Charming Hanging Golden Beehive (Hive_* prefix preserved for ArenaMeshFactory!)
    hx, hy = 2.10, -0.02
    add_torus("Hive_RopeLoop", col, m_rope, (hx, hy, 4.20), (0, math.pi * 0.5, -0.15), 0.22, 0.055, 12, 7)
    add_tube("Hive_RopeCord", col, m_rope, [(hx, hy, 4.04), (hx, hy, 3.55)], [0.06, 0.055], segs=7)

    tiers = [
        (3.48, 0.32, 0.105, m_hive1), (3.31, 0.50, 0.115, m_hive1),
        (3.12, 0.60, 0.120, m_hive2), (2.93, 0.58, 0.120, m_hive1),
        (2.75, 0.48, 0.110, m_hive2), (2.60, 0.34, 0.095, m_hive2),
    ]
    for i, (tz, maj, min_r, hmat) in enumerate(tiers):
        add_torus(f"Hive_Tier_{i}", col, hmat, (hx, hy, tz), (0, 0, 0), maj, min_r, 14, 7)

    # Golden oozing honey drips under the skep hive!
    for idx, (dx, dy, len_d) in enumerate([(0.26, -0.22, 0.42), (-0.18, -0.28, 0.32), (0.04, 0.24, 0.28)]):
        add_tube(f"Hive_Drip_{idx}", col, m_drip,
                 [(hx + dx, hy + dy, 2.74), (hx + dx, hy + dy, 2.74 - len_d)], [0.07, 0.04], segs=6)
        add_ico(f"Hive_Drop_{idx}", col, m_drip, (hx + dx, hy + dy, 2.70 - len_d), (0.06, 0.06, 0.075), subdiv=1)

    add_ico("Hive_Entrance", col, m_hole, (hx + 0.58, hy - 0.18, 2.98), (0.17, 0.16, 0.18), subdiv=1)
    return col, studio_col


if __name__ == "__main__":
    col, studio_col = build_lowpoly_tree()
    repo = os.path.dirname(SCRIPT_DIR)
    out_glb = os.path.join(repo, "public", "assets", "models", "storybook_tree.glb")
    bpy.ops.object.select_all(action="DESELECT")
    for o in col.objects:
        o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=out_glb, export_format="GLB", use_selection=True, export_yup=True)
    print(f"BUILT tree: {out_glb} ({round(os.path.getsize(out_glb)/1024, 1)} KB)")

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
