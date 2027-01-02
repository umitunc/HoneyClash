"""Subway Surfers Vinyl-Toy Flower Suite: 7 Gemini 3-View + Hunyuan3D 2.1 Triplanar PBR flowers + animated Carnivore."""

from __future__ import annotations

import os
import sys
import bpy
from mathutils import Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import studio
import build_flowers as flw
from build_all import _clear_scene_safely
from cute_bee_parts import join_objects, add_sphere, make_mat
from subway_bake_utils import (
    _view3d_override,
    remesh_and_unwrap_core,
    build_triplanar_ao_pbr_material,
    bake_cycles_warm_ao_atlas,
)

# (height, core_offset_xyz, core_scale, core_hex, core_em_hex, core_em_str)
HY3D_FLOWER_SPECS = {
    "poppy":     (1.42, (0.0, -0.02, 1.02), (0.036, 0.036, 0.036), "#FFD426", "#FFA600", 0.30),
    "daisy":     (1.42, (0.0, -0.02, 1.02), (0.036, 0.036, 0.036), "#FFE047", "#FFB703", 0.28),
    "rainbow":   (1.50, (0.0,  0.00, 1.02), (0.032, 0.032, 0.032), "#FFE438", "#FFB000", 0.32),
    "sunflower": (1.48, (0.0, -0.02, 1.06), (0.040, 0.032, 0.040), "#6B3414", "#4A2008", 0.08),
    "magnet":    (1.42, (0.0,  0.00, 1.06), (0.042, 0.042, 0.042), "#9CF8FF", "#22D3EE", 0.42),
    "shield":    (1.45, (0.0,  0.00, 1.16), (0.036, 0.036, 0.036), "#FFE047", "#FFB703", 0.28),
    "lavender":  (1.12, (0.0,  0.00, 0.62), (0.036, 0.036, 0.036), "#A878FF", "#7C3AED", 0.24),
}


def _import_hy3d_flower(glb_path: str, col, obj_name: str, height: float) -> bpy.types.Object:
    before = set(bpy.data.objects)
    with _view3d_override():
        bpy.ops.import_scene.gltf(filepath=glb_path)
    imported = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in imported if o.type == "MESH"]
    bpy.ops.object.select_all(action="DESELECT")
    for m in meshes:
        m.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        with _view3d_override(meshes[0]):
            bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    for o in imported:
        if o != obj and o.name in bpy.data.objects:
            bpy.data.objects.remove(o, do_unlink=True)

    obj.name, obj.parent = obj_name, None
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    col.objects.link(obj)

    with _view3d_override(obj):
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    vs = [v.co for v in obj.data.vertices]
    cx = (min(v.x for v in vs) + max(v.x for v in vs)) * 0.5
    cy = (min(v.y for v in vs) + max(v.y for v in vs)) * 0.5
    zmin, zmax = min(v.z for v in vs), max(v.z for v in vs)
    scale = height / max(1e-5, zmax - zmin)
    for v in obj.data.vertices:
        v.co.x = (v.co.x - cx) * scale
        v.co.y = (v.co.y - cy) * scale
        v.co.z = (v.co.z - zmin) * scale
    obj.data.update()
    return obj


def _export_hy3d_flower(kind: str, hy3d_dir: str, cutouts_dir: str, models_dir: str) -> dict:
    _clear_scene_safely()
    col = bpy.data.collections.new(f"Flower_{kind}")
    bpy.context.scene.collection.children.link(col)

    height, core_loc, core_scale, core_hex, core_em, core_em_s = HY3D_FLOWER_SPECS[kind]
    src_glb = os.path.join(hy3d_dir, f"flower_{kind}_hy3d.glb")
    body = _import_hy3d_flower(src_glb, col, f"Flower_{kind}_Body", height=height)
    topo = remesh_and_unwrap_core(body, target_faces=5200, voxel_size=0.012)

    front_png = os.path.join(cutouts_dir, f"{kind}_front.png")
    back_png = os.path.join(cutouts_dir, f"{kind}_back.png")
    build_triplanar_ao_pbr_material(
        body, front_png, None, back_png,
        f"Flw_{kind}", size=1024, side_min_z_ratio=0.0,
        rough_mode="prop", coat=0.0, sheen=0.0, ao_samples=12,
    )

    # Subtle glowing pollen/nectar FlowerCore preserving un-applied origin for syncFlowerRig scaling
    c_mat = make_mat(f"Flw_{kind}_Core", core_hex, rough=0.44, em_c=core_em, em_s=core_em_s)
    add_sphere("FlowerCore", col, c_mat, core_loc, core_scale, u=18, v=12)

    out_glb = os.path.join(models_dir, f"flower_{kind}.glb")
    kw = dict(filepath=out_glb, export_format="GLB", use_selection=False, export_yup=True, export_materials="EXPORT")
    with _view3d_override(body):
        try:
            bpy.ops.export_scene.gltf(**kw, export_image_format="WEBP")
        except TypeError:
            bpy.ops.export_scene.gltf(**kw)
    return {"kind": kind, "topo": topo, "kb": round(os.path.getsize(out_glb) / 1024, 1)}


def _export_carnivore(models_dir: str) -> dict:
    _clear_scene_safely()
    col = bpy.data.collections.new("Flower_carnivore")
    bpy.context.scene.collection.children.link(col)
    flw.build_carnivore(col, flw._make_mats())

    core = bpy.data.objects.get("FlowerCore")
    jaws = [bpy.data.objects.get("CarnivoreJaw_L"), bpy.data.objects.get("CarnivoreJaw_R")]
    bpy.context.view_layer.update()
    for jaw in jaws:
        if jaw is None:
            continue
        kids = [c for c in list(jaw.children) if c.type == "MESH"]
        if kids:
            for k in kids:
                mw = k.matrix_world.copy()
                k.parent = None
                k.matrix_world = mw
            j_mesh = join_objects(kids, f"{jaw.name}_Mesh")
            bake_cycles_warm_ao_atlas(j_mesh, f"Flw_{jaw.name}", size=512, rough_base=0.56, coat=0.0, ao_samples=10)
            with _view3d_override(j_mesh):
                bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
            for v in j_mesh.data.vertices:
                v.co -= jaw.location
            j_mesh.data.update()
            j_mesh.location = (0.0, 0.0, 0.0)
            j_mesh.parent = jaw
            j_mesh.matrix_parent_inverse.identity()

    stem_objs = [o for o in list(col.objects) if o.type == "MESH" and o != core and o.parent is None]
    if stem_objs:
        body = join_objects(stem_objs, "Flower_carnivore_Body")
        bake_cycles_warm_ao_atlas(body, "Flw_carnivore", size=512, rough_base=0.56, coat=0.0, ao_samples=12)

    if core is not None:
        for p in core.data.polygons:
            p.use_smooth = True
        for mat in core.data.materials:
            if mat and mat.use_nodes:
                bsdf = mat.node_tree.nodes.get("Principled BSDF")
                if bsdf:
                    if "Coat Weight" in bsdf.inputs: bsdf.inputs["Coat Weight"].default_value = 0.0
                    if "Sheen Weight" in bsdf.inputs: bsdf.inputs["Sheen Weight"].default_value = 0.0
                    if "Specular IOR Level" in bsdf.inputs: bsdf.inputs["Specular IOR Level"].default_value = 0.18
                    if "Roughness" in bsdf.inputs: bsdf.inputs["Roughness"].default_value = max(0.46, bsdf.inputs["Roughness"].default_value)

    out_glb = os.path.join(models_dir, "flower_carnivore.glb")
    first_obj = next(iter(col.objects), None)
    kw = dict(filepath=out_glb, export_format="GLB", use_selection=False, export_yup=True, export_materials="EXPORT")
    with _view3d_override(first_obj):
        try:
            bpy.ops.export_scene.gltf(**kw, export_image_format="WEBP")
        except TypeError:
            bpy.ops.export_scene.gltf(**kw)
    return {"kind": "carnivore", "topo": "procedural_jaws", "kb": round(os.path.getsize(out_glb) / 1024, 1)}


def build_all_subway_flowers(
    models_dir: str, out_blend: str, preview_png: str,
    hy3d_dir: str = r"d:\Works\2026\ComfyUI\output",
    cutouts_dir: str = r"C:\Users\umitu\.gemini\antigravity\brain\7738004c-2966-4b4c-862c-b283b136c8a2\scratch\flower_cutouts",
) -> list[dict]:
    order = ["daisy", "lavender", "poppy", "sunflower", "rainbow", "magnet", "shield", "carnivore"]
    results = []
    for kind in order:
        if kind == "carnivore":
            results.append(_export_carnivore(models_dir))
        else:
            results.append(_export_hy3d_flower(kind, hy3d_dir, cutouts_dir, models_dir))

    # Build combined showcase blend & render 8-flower verification grid
    _clear_scene_safely()
    for idx, kind in enumerate(order):
        before = set(bpy.data.objects)
        with _view3d_override():
            bpy.ops.import_scene.gltf(filepath=os.path.join(models_dir, f"flower_{kind}.glb"))
        added = [o for o in bpy.data.objects if o not in before]
        col_x = (idx % 4 - 1.5) * 1.55
        col_y = -0.90 if idx < 4 else 0.90
        for o in added:
            if o.parent is None:
                o.location.x += col_x
                o.location.y += col_y
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=out_blend)

    st = bpy.data.collections.new("Studio")
    bpy.context.scene.collection.children.link(st)
    cam = studio.setup_studio(st)
    sc = bpy.context.scene
    sc.render.resolution_x, sc.render.resolution_y = 1280, 720
    cam.location = Vector((0.0, -9.2, 2.9))
    cam.rotation_euler = (Vector((0.0, 0.0, 0.70)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    os.makedirs(os.path.dirname(preview_png), exist_ok=True)
    sc.render.filepath = preview_png
    bpy.ops.render.render(write_still=True)
    return results
