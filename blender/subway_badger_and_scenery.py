"""Subway Surfers Honey Badger Raider (21 exact joints!) + Organic Scenery Kit (11 exact nodes!)."""

from __future__ import annotations

import math, os, sys
import bpy
from mathutils import Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import studio
import build_mcp_badger as bdg
import build_mcp_scenery as scn
from build_all import _clear_scene_safely
from subway_bake_utils import remesh_and_unwrap_core, build_triplanar_ao_pbr_material, bake_cycles_warm_ao_atlas


def _import_glb(path: str, col, name: str, yaw_deg: float = 0.0) -> bpy.types.Object:
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    added = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in added if o.type == "MESH"]
    bpy.ops.object.select_all(action="DESELECT")
    for m in meshes: m.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1: bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    for o in added:
        if o != obj and o.name in bpy.data.objects: bpy.data.objects.remove(o, do_unlink=True)
    obj.name, obj.parent = name, None
    for c in list(obj.users_collection): c.objects.unlink(obj)
    col.objects.link(obj)
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True); bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if abs(yaw_deg) > 1e-3:
        obj.rotation_euler = (0.0, 0.0, math.radians(yaw_deg))
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
    return obj


def build_subway_badger(head_glb: str, front_png: str, side_png: str, back_png: str,
                        out_blend: str, out_glb: str, yaw_deg: float = 0.0) -> dict:
    # Start from exact 21-joint Badger hierarchy (BadgerKinematics.ts contract!)
    bdg.build_upgraded_badger()
    col = bpy.data.collections.get("HoneyBadger")
    neck = bpy.data.objects.get("Badger_Neck")

    # Remove old primitive head/eyes/snout/ears/jaw meshes ONLY (keep ALL 21 Empty joints untouched!)
    drop_prefixes = ("Badger_Head", "Badger_CrownWhite", "Badger_CheekRuff", "Badger_Snout",
                     "Badger_Nose", "Badger_Eye_", "Badger_Pupil_", "Badger_Glint_",
                     "Badger_Brow_", "Badger_Fang_", "Badger_EarMesh_", "Badger_EarRim_",
                     "Badger_JawMesh", "Badger_Mouth", "Badger_LFang_")
    for o in list(bpy.data.objects):
        if o.type == "MESH" and o.name.startswith(drop_prefixes):
            bpy.data.objects.remove(o, do_unlink=True)

    # Import & bake Hunyuan3D Subway-Surfers Honey Badger Head Bust onto Badger_Neck (world Z=+0.58)
    head = _import_glb(head_glb, col, "Badger_Head_Sculpt", yaw_deg=yaw_deg)
    vs = [v.co for v in head.data.vertices]
    cx = (min(v.x for v in vs) + max(v.x for v in vs)) * 0.5
    cy = (min(v.y for v in vs) + max(v.y for v in vs)) * 0.5
    zmin, zmax = min(v.z for v in vs), max(v.z for v in vs)
    scale = 0.86 / max(1e-5, zmax - zmin)
    for v in head.data.vertices:
        v.co = Vector(((v.co.x - cx) * scale, (v.co.y - cy) * scale - 0.14, (v.co.z - zmin) * scale + 0.44))
    head.data.update()

    topo = remesh_and_unwrap_core(head, target_faces=5000, voxel_size=0.012)
    build_triplanar_ao_pbr_material(
        head, front_png, side_png, back_png, "BadgerHead", size=1024,
        side_min_z_ratio=0.0, rough_mode="badger", coat=0.22, sheen=0.28, ao_samples=16,
    )
    bpy.context.view_layer.update()
    head.parent = neck
    head.matrix_parent_inverse = neck.matrix_world.inverted()

    # Snap diagonal harness brass buckle dead-center onto the leather strap front
    h_buckle = bpy.data.objects.get("Badger_HarnessBuckle")
    if h_buckle is not None:
        h_buckle.location = (-0.02, -0.535, 0.19)
        h_buckle.rotation_euler = (0.08, 0.66, 0.0)

    # Give body/leather vinyl sheen & slight Subway-Surfers clearcoat pop
    for mat in bpy.data.materials:
        if mat.name.startswith("Mat_Badger_") and mat.use_nodes:
            bsdf = mat.node_tree.nodes.get("Principled BSDF")
            if bsdf and "Coat Weight" in bsdf.inputs and "Leather" in mat.name:
                bsdf.inputs["Coat Weight"].default_value = 0.36

    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=out_blend)
    bpy.ops.object.select_all(action="DESELECT")
    for o in col.objects: o.select_set(True)
    kw = dict(filepath=out_glb, export_format="GLB", use_selection=True, export_yup=True, export_apply=False)
    try: bpy.ops.export_scene.gltf(**kw, export_image_format="WEBP")
    except TypeError: bpy.ops.export_scene.gltf(**kw)
    return {"name": "honey_badger", "topo": topo, "joints": sum(1 for o in col.objects if o.type == "EMPTY"), "kb": round(os.path.getsize(out_glb) / 1024, 1)}


def build_subway_scenery(barrel_glb: str, barrel_png: str, toad_glb: str, toad_png: str,
                         out_blend: str, out_glb: str, yaw_deg: float = 0.0) -> dict:
    _clear_scene_safely()
    col = bpy.data.collections.new("EnvScenery")
    bpy.context.scene.collection.children.link(col)

    mtn_a = scn.build_mountain("Env_Mountain_A", "#7EB8DC", "#F7FCFF", col, [(-0.20, 0.04, 1.18, 0.58, 0.54, 0.35), (0.34, -0.05, 0.82, 0.48, 0.46, -0.4)])
    mtn_b = scn.build_mountain("Env_Mountain_B", "#94AEE6", "#F7FCFF", col, [(0.12, 0.06, 1.28, 0.54, 0.52, -0.25), (-0.40, -0.08, 0.86, 0.46, 0.42, 0.55)])
    hill = scn.build_hill_ridge(col)
    cloud_a, cloud_b = scn.build_clouds(col)
    bridge = scn.build_arch_bridge(col)
    fence = scn.build_rustic_fence(col)
    bush = scn.build_flowering_bush(col)
    boulder = scn.build_mossy_boulder(col)

    # Bake warm Cycles AO onto key foreground vinyl props
    for prop, pref, rgh, ct in ((bridge, "ArchBridge", 0.54, 0.24), (fence, "RusticFence", 0.62, 0.16),
                                (bush, "FloweringBush", 0.58, 0.22), (boulder, "MossyBoulder", 0.66, 0.18)):
        bake_cycles_warm_ao_atlas(prop, pref, size=512, rough_base=rgh, coat=ct, ao_samples=10)

    # Replace Honey Barrel & Toadstool Cluster with Hunyuan3D Subway-Surfers sculpts!
    def build_hy_prop(glb_path: str, png_path: str, name: str, height: float, faces: int):
        obj = _import_glb(glb_path, col, name, yaw_deg=yaw_deg)
        vs = [v.co for v in obj.data.vertices]
        cx = (min(v.x for v in vs) + max(v.x for v in vs)) * 0.5
        cy = (min(v.y for v in vs) + max(v.y for v in vs)) * 0.5
        zmin, zmax = min(v.z for v in vs), max(v.z for v in vs)
        sc = height / max(1e-5, zmax - zmin)
        for v in obj.data.vertices:
            v.co = Vector(((v.co.x - cx) * sc, (v.co.y - cy) * sc, (v.co.z - zmin) * sc))
        obj.data.update()
        remesh_and_unwrap_core(obj, target_faces=faces, voxel_size=0.015)
        build_triplanar_ao_pbr_material(obj, png_path, None, png_path, name, size=512, side_min_z_ratio=0.0, rough_mode="prop", coat=0.35, sheen=0.10, ao_samples=12)
        return obj

    barrel = build_hy_prop(barrel_glb, barrel_png, "Env_HoneyBarrel", 1.15, 2200)
    toad = build_hy_prop(toad_glb, toad_png, "Env_ToadstoolCluster", 1.05, 2600)

    all_objs = [mtn_a, mtn_b, hill, cloud_a, cloud_b, bridge, fence, toad, barrel, bush, boulder]
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=out_blend)
    bpy.ops.object.select_all(action="DESELECT")
    for o in all_objs: o.select_set(True)
    bpy.context.view_layer.objects.active = all_objs[0]
    kw = dict(filepath=out_glb, use_selection=True, export_format="GLB", export_apply=True, export_yup=True, export_materials="EXPORT")
    try: bpy.ops.export_scene.gltf(**kw, export_image_format="WEBP")
    except TypeError: bpy.ops.export_scene.gltf(**kw)
    return {"name": "env_scenery", "objects": [o.name for o in all_objs], "kb": round(os.path.getsize(out_glb) / 1024, 1)}


def render_badger_and_scenery_showcase(badger_glb: str, scenery_glb: str, out_png: str) -> str:
    _clear_scene_safely()
    bpy.ops.import_scene.gltf(filepath=badger_glb)
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=scenery_glb)
    places = {"Env_HoneyBarrel": (-2.1, 0.2, -0.7), "Env_ToadstoolCluster": (1.8, 0.1, -0.7),
              "Env_FloweringBush": (-3.1, 1.4, -0.7), "Env_MossyBoulder": (3.1, 1.2, -0.7), "Env_RusticFence": (0.0, 2.4, -0.7)}
    for obj in list(bpy.data.objects):
        if obj not in before and obj.parent is None:
            if obj.name in places:
                obj.location = places[obj.name]
            else:
                obj.hide_render = True
    st = bpy.data.collections.new("Studio"); bpy.context.scene.collection.children.link(st)
    cam = studio.setup_studio(st)
    sc = bpy.context.scene; sc.render.resolution_x, sc.render.resolution_y = 1200, 680
    cam.location = Vector((1.6, -7.2, 2.0))
    cam.rotation_euler = (Vector((0.0, 0.2, 0.15)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    os.makedirs(os.path.dirname(out_png), exist_ok=True)
    sc.render.filepath = out_png; bpy.ops.render.render(write_still=True)
    return out_png
