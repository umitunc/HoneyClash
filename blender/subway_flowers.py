"""Subway Surfers Vinyl-Toy Flower Suite: All 8 flowers with Cycles-baked Warm AO + preserved FlowerCore/Jaw contracts."""

from __future__ import annotations

import math, os, sys
import bpy
from mathutils import Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import studio
import build_flowers as flw
from build_all import _clear_scene_safely
from cute_bee_parts import join_objects
from subway_bake_utils import bake_cycles_warm_ao_atlas


def _export_one_flower(kind: str, fn, mats: dict, models_dir: str) -> dict:
    _clear_scene_safely()
    col = bpy.data.collections.new(f"Flower_{kind}")
    bpy.context.scene.collection.children.link(col)
    fn(col, mats)

    # Separate FlowerCore (PRESERVE its local origin for syncFlowerRig scaling!)
    core = bpy.data.objects.get("FlowerCore")
    if kind == "carnivore":
        # Preserve CarnivoreJaw_L and CarnivoreJaw_R hinge empties at (0,0,0.94)!
        jaws = [bpy.data.objects.get("CarnivoreJaw_L"), bpy.data.objects.get("CarnivoreJaw_R")]
        bpy.context.view_layer.update()
        for jaw in jaws:
            if jaw is None: continue
            kids = [c for c in list(jaw.children) if c.type == "MESH"]
            if kids:
                # Preserve world transforms when unparenting children before baking AO
                for k in kids:
                    mw = k.matrix_world.copy()
                    k.parent = None
                    k.matrix_world = mw
                j_mesh = join_objects(kids, f"{jaw.name}_Mesh")
                bake_cycles_warm_ao_atlas(j_mesh, f"Flw_{jaw.name}", size=512, rough_base=0.68, coat=0.0, ao_samples=10)
                bpy.ops.object.select_all(action="DESELECT")
                j_mesh.select_set(True)
                bpy.context.view_layer.objects.active = j_mesh
                bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
                for v in j_mesh.data.vertices:
                    v.co -= jaw.location
                j_mesh.data.update()
                j_mesh.location = (0.0, 0.0, 0.0)
                j_mesh.parent = jaw
                j_mesh.matrix_parent_inverse.identity()
        stem_objs = [o for o in list(col.objects) if o.type == "MESH" and o != core and o.parent is None]
    else:
        stem_objs = [o for o in list(col.objects) if o.type == "MESH" and o != core]

    if stem_objs:
        body = join_objects(stem_objs, f"Flower_{kind}_Body")
        bake_cycles_warm_ao_atlas(body, f"Flw_{kind}", size=512, rough_base=0.68, coat=0.0, ao_samples=12)

    if core is not None:
        # Keep FlowerCore satin-matte without sheen/clearcoat wash while preserving origin!
        for p in core.data.polygons: p.use_smooth = True
        for mat in core.data.materials:
            if mat and mat.use_nodes:
                bsdf = mat.node_tree.nodes.get("Principled BSDF")
                if bsdf:
                    if "Coat Weight" in bsdf.inputs: bsdf.inputs["Coat Weight"].default_value = 0.0
                    if "Sheen Weight" in bsdf.inputs: bsdf.inputs["Sheen Weight"].default_value = 0.0
                    if "Specular IOR Level" in bsdf.inputs: bsdf.inputs["Specular IOR Level"].default_value = 0.18
                    if "Roughness" in bsdf.inputs: bsdf.inputs["Roughness"].default_value = max(0.58, bsdf.inputs["Roughness"].default_value)

    out_glb = os.path.join(models_dir, f"flower_{kind}.glb")
    bpy.ops.object.select_all(action="DESELECT")
    for o in col.objects: o.select_set(True)
    kw = dict(filepath=out_glb, export_format="GLB", use_selection=True, export_yup=True, export_materials="EXPORT")
    try: bpy.ops.export_scene.gltf(**kw, export_image_format="WEBP")
    except TypeError: bpy.ops.export_scene.gltf(**kw)
    return {"kind": kind, "kb": round(os.path.getsize(out_glb) / 1024, 1)}


def build_all_subway_flowers(models_dir: str, out_blend: str, preview_png: str) -> list[dict]:
    builders = [
        ("daisy", flw.build_daisy), ("lavender", flw.build_lavender),
        ("poppy", flw.build_poppy), ("sunflower", flw.build_sunflower),
        ("rainbow", flw.build_rainbow), ("magnet", flw.build_magnet),
        ("shield", flw.build_shield), ("carnivore", flw.build_carnivore),
    ]
    results = []
    for kind, fn in builders:
        mats = flw._make_mats()
        results.append(_export_one_flower(kind, fn, mats, models_dir))

    # Build combined showcase blend & render 8-flower verification grid
    _clear_scene_safely()
    for idx, (kind, _fn) in enumerate(builders):
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=os.path.join(models_dir, f"flower_{kind}.glb"))
        added = [o for o in bpy.data.objects if o not in before]
        col_x = (idx % 4 - 1.5) * 1.48
        col_y = -0.8 if idx < 4 else 0.8
        for o in added:
            if o.parent is None:
                o.location.x += col_x
                o.location.y += col_y
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=out_blend)

    st = bpy.data.collections.new("Studio"); bpy.context.scene.collection.children.link(st)
    cam = studio.setup_studio(st)
    sc = bpy.context.scene; sc.render.resolution_x, sc.render.resolution_y = 1120, 680
    cam.location = Vector((0.0, -7.2, 3.6))
    cam.rotation_euler = (Vector((0.0, 0.0, 0.55)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    os.makedirs(os.path.dirname(preview_png), exist_ok=True)
    sc.render.filepath = preview_png
    bpy.ops.render.render(write_still=True)
    return results
