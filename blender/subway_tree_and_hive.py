"""Subway Surfers Storybook Tree + Standalone Hanging Golden Hive (Blender 5.3)."""

from __future__ import annotations

import math, os, sys
import bpy
from mathutils import Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import studio
from build_all import _clear_scene_safely
from cute_bee_parts import make_mat, add_tube, add_sphere, add_torus, join_objects
from subway_bake_utils import remesh_and_unwrap_core, build_triplanar_ao_pbr_material


def _import_glb_mesh(glb_path: str, col, obj_name: str, yaw_deg: float = 0.0) -> bpy.types.Object:
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=glb_path)
    imported = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in imported if o.type == "MESH"]
    bpy.ops.object.select_all(action="DESELECT")
    for m in meshes: m.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1: bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    for o in imported:
        if o != obj and o.name in bpy.data.objects: bpy.data.objects.remove(o, do_unlink=True)
    obj.name, obj.parent = obj_name, None
    for c in list(obj.users_collection): c.objects.unlink(obj)
    col.objects.link(obj)
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True); bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if abs(yaw_deg) > 1e-3:
        obj.rotation_euler = (0.0, 0.0, math.radians(yaw_deg))
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
    return obj


def _normalize_bbox(obj: bpy.types.Object, target_height: float, z_top: float | None = None, z_base: float | None = 0.0, center_xy: bool = True):
    vs = [v.co for v in obj.data.vertices]
    cx = (min(v.x for v in vs) + max(v.x for v in vs)) * 0.5
    cy = (min(v.y for v in vs) + max(v.y for v in vs)) * 0.5
    zmin, zmax = min(v.z for v in vs), max(v.z for v in vs)
    scale = target_height / max(1e-5, zmax - zmin)
    for v in obj.data.vertices:
        if center_xy:
            v.co.x = (v.co.x - cx) * scale
            v.co.y = (v.co.y - cy) * scale
        else:
            v.co.x *= scale; v.co.y *= scale
        if z_top is not None:
            v.co.z = (v.co.z - zmax) * scale + z_top
        else:
            v.co.z = (v.co.z - zmin) * scale + (z_base or 0.0)
    obj.data.update()


def build_golden_hive(core_glb: str, front_png: str, side_png: str, back_png: str,
                      out_blend: str, out_glb: str, yaw_deg: float = 0.0) -> dict:
    _clear_scene_safely()
    col = bpy.data.collections.new("GoldenHive")
    bpy.context.scene.collection.children.link(col)

    hive = _import_glb_mesh(core_glb, col, "GoldenHive_Body", yaw_deg=yaw_deg)
    # Pivot contract: rope loop center at (0,0,0), top ~ +0.16, belly center ~ -1.45, drips ~ -2.55
    _normalize_bbox(hive, target_height=2.65, z_top=0.18, z_base=None, center_xy=True)
    topo = remesh_and_unwrap_core(hive, target_faces=4500, voxel_size=0.016)
    build_triplanar_ao_pbr_material(
        hive, front_png, side_png, back_png, "GoldenHive", size=1024,
        side_min_z_ratio=0.0, rough_mode="hive", coat=0.45, sheen=0.08, em_hex="#FF9E00", em_str=0.08, ao_samples=16,
    )

    # Rotate -90 deg around Z so hive entrance (-Y front) faces +X (inward toward arena!)
    bpy.ops.object.select_all(action="DESELECT")
    hive.select_set(True); bpy.context.view_layer.objects.active = hive
    hive.rotation_euler = (0.0, 0.0, math.radians(-90.0))
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)

    # Entrance & main sculpted honey drips come directly from Hunyuan3D + Triplanar Cycles AO!
    hive_full = hive
    hive_full.name = "GoldenHive_Root"
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)

    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=out_blend)
    bpy.ops.object.select_all(action="DESELECT"); hive_full.select_set(True)
    kw = dict(filepath=out_glb, export_format="GLB", use_selection=True, export_yup=True, export_materials="EXPORT")
    try: bpy.ops.export_scene.gltf(**kw, export_image_format="WEBP")
    except TypeError: bpy.ops.export_scene.gltf(**kw)
    return {"name": "golden_hive", "topo": topo, "polys": len(hive_full.data.polygons), "kb": round(os.path.getsize(out_glb) / 1024, 1)}


def build_storybook_tree(core_glb: str, front_png: str, back_png: str,
                         out_blend: str, out_glb: str, yaw_deg: float = 0.0) -> dict:
    _clear_scene_safely()
    col = bpy.data.collections.new("StorybookTree")
    bpy.context.scene.collection.children.link(col)

    tree = _import_glb_mesh(core_glb, col, "StorybookTree_Main", yaw_deg=yaw_deg)
    _normalize_bbox(tree, target_height=9.0, z_top=None, z_base=0.0, center_xy=True)
    topo = remesh_and_unwrap_core(tree, target_faces=8000, voxel_size=0.055)
    build_triplanar_ao_pbr_material(
        tree, front_png, None, back_png, "StorybookTree", size=1024,
        side_min_z_ratio=0.0, rough_mode="tree", coat=0.14, sheen=0.22, ao_samples=16,
    )

    # Toggleable sturdy matching-bark Hive_Branch (shown on Hero trees, hidden on Backdrop valley trees!)
    # Contract: at 18m game height (2x scale), Hive_Branch passes through (1.90, 0, 3.525) -> (+3.80, 7.05) in Three.js!
    m_branch = make_mat("Mat_HiveBranchBark", "#C9965E", rough=0.72, sheen=0.12)
    b_pts = [(0.12, 0.0, 2.95), (0.85, 0.0, 3.38), (1.42, 0.0, 3.54), (1.90, 0.0, 3.525), (2.34, 0.0, 3.74)]
    branch = add_tube("Hive_Branch", col, m_branch, b_pts, [0.30, 0.25, 0.22, 0.19, 0.09], segs=16, cap_ends=True)
    # Add cute rounded sprout leaf at branch tip (named Hive_Leaf so it hides with Hive_Branch!)
    leaf = add_sphere("Hive_Leaf", col, make_mat("Mat_BranchLeaf", "#75C836", rough=0.58, coat=0.20),
                      (2.38, -0.02, 3.86), (0.20, 0.10, 0.12), (0.0, -0.65, 0.0), u=12, v=8)
    _ = (branch, leaf)

    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=out_blend)
    bpy.ops.object.select_all(action="DESELECT")
    for o in col.objects: o.select_set(True)
    kw = dict(filepath=out_glb, export_format="GLB", use_selection=True, export_yup=True, export_materials="EXPORT")
    try: bpy.ops.export_scene.gltf(**kw, export_image_format="WEBP")
    except TypeError: bpy.ops.export_scene.gltf(**kw)
    return {"name": "storybook_tree", "topo": topo, "polys": len(tree.data.polygons), "kb": round(os.path.getsize(out_glb) / 1024, 1)}


def render_tree_and_hive_showcase(tree_glb: str, hive_glb: str, out_png: str) -> str:
    _clear_scene_safely()
    bpy.ops.import_scene.gltf(filepath=tree_glb)
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=hive_glb)
    for obj in (o for o in bpy.data.objects if o not in before and o.parent is None):
        obj.location = (1.90, 0.0, 3.525)  # exact hook point on Hive_Branch!

    st = bpy.data.collections.new("Studio")
    bpy.context.scene.collection.children.link(st)
    cam = studio.setup_studio(st)
    sc = bpy.context.scene
    sc.render.resolution_x, sc.render.resolution_y = 960, 720
    # Boost studio sun slightly for large 9m tree
    for o in st.objects:
        if o.type == "LIGHT": o.data.energy *= 4.5; o.location *= 3.2
    cam.location = Vector((3.2, -14.8, 5.2))
    cam.rotation_euler = (Vector((0.6, 0.0, 4.4)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    os.makedirs(os.path.dirname(out_png), exist_ok=True)
    sc.render.filepath = out_png
    bpy.ops.render.render(write_still=True)
    return out_png
