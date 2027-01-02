"""Subway Surfers Floral Honeycomb Boost Ring Gate + Glossy Vinyl VFX Kit (Blender 5.3)."""

from __future__ import annotations

import math, os, sys
import bpy
from mathutils import Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import studio
import build_mcp_fx_and_ring as fx_src
from build_all import _clear_scene_safely
from subway_bake_utils import _view3d_override, remesh_and_unwrap_core, build_triplanar_ao_pbr_material


def build_boost_ring_subway(core_glb: str, front_png: str, back_png: str,
                            out_blend: str, out_glb: str, yaw_deg: float = 0.0) -> dict:
    _clear_scene_safely()
    col = bpy.data.collections.new("BoostRing")
    bpy.context.scene.collection.children.link(col)

    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=core_glb)
    imported = [o for o in bpy.data.objects if o not in before]
    wreath = [o for o in imported if o.type == "MESH"][0]
    for o in imported:
        if o != wreath and o.name in bpy.data.objects: bpy.data.objects.remove(o, do_unlink=True)
    wreath.name, wreath.parent = "Wreath_Arch", None
    for c in list(wreath.users_collection): c.objects.unlink(wreath)
    col.objects.link(wreath)

    bpy.ops.object.select_all(action="DESELECT")
    wreath.select_set(True); bpy.context.view_layer.objects.active = wreath
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if abs(yaw_deg) > 1e-3:
        wreath.rotation_euler = (0.0, 0.0, math.radians(yaw_deg))
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)

    # Normalize centered upright in XZ plane (~3.82m tall/wide outer ring)
    vs = [v.co for v in wreath.data.vertices]
    cx = (min(v.x for v in vs) + max(v.x for v in vs)) * 0.5
    cy = (min(v.y for v in vs) + max(v.y for v in vs)) * 0.5
    cz = (min(v.z for v in vs) + max(v.z for v in vs)) * 0.5
    span = max(max(v.x for v in vs) - min(v.x for v in vs), max(v.z for v in vs) - min(v.z for v in vs))
    scale = 3.82 / max(1e-5, span)
    for v in wreath.data.vertices:
        v.co = Vector(((v.co.x - cx) * scale, (v.co.y - cy) * scale * 0.72, (v.co.z - cz) * scale))
    wreath.data.update()

    # Only punch a watertight Boolean hole if an inner film blocks the portal
    min_r = min(math.hypot(v.co.x, v.co.z) for v in wreath.data.vertices)
    if min_r < 0.55:
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=32, radius=0.82, depth=4.0,
            location=(0.0, 0.0, 0.0), rotation=(math.pi * 0.5, 0.0, 0.0),
        )
        cutter = bpy.context.view_layer.objects.active
        cutter.name = "_RingHoleCutter"
        b_mod = wreath.modifiers.new("PortalHole", "BOOLEAN")
        b_mod.operation = "DIFFERENCE"
        b_mod.object = cutter
        bpy.ops.object.select_all(action="DESELECT")
        wreath.select_set(True); bpy.context.view_layer.objects.active = wreath
        with _view3d_override(wreath):
            bpy.ops.object.modifier_apply(modifier=b_mod.name)
        bpy.data.objects.remove(cutter, do_unlink=True)

    topo = remesh_and_unwrap_core(wreath, target_faces=5000, voxel_size=0.025)
    build_triplanar_ao_pbr_material(
        wreath, front_png, None, back_png, "BoostRing", size=1024,
        side_min_z_ratio=0.0, rough_mode="ring", coat=0.38, sheen=0.14, em_hex="#FF9E00", em_str=0.12, ao_samples=16,
    )

    # Use sculpted honey drips directly from ring_core.glb (no redundant procedural tubes)
    wreath_full = wreath

    # Separate rotating glowing aqua wind streamers (material name MUST include 'Wind'!)
    m_wind = fx_src.make_mat("Ring_Wind", "#66F0FF", rough=0.08, coat=1.0, em_hex="#20D4FF", em_str=0.92, alpha=0.68)
    wind_parts = []
    for k in range(3):
        a0 = (2 * math.pi * k) / 3
        pts, ws, ths = [], [], []
        for s in range(16):
            t = s / 15.0; a = a0 + t * 1.75
            rr = 0.88 - 0.06 * math.sin(t * math.pi)
            pts.append((math.cos(a) * rr, math.sin(t * math.pi * 1.5) * 0.14, math.sin(a) * rr))
            ws.append(0.05 + 0.22 * math.sin(t * math.pi))
            ths.append(0.045 * math.sin(t * math.pi) + 0.015)
        wind_parts.append(fx_src.ribbon_to_mesh(f"WindRib_{k}", pts, ws, ths, m_wind, col, up_hint=(0, 1, 0), twist_fn=lambda t: t * 0.5))
    streamers = fx_src.join_objects(wind_parts, "Wind_Streamers", col, (0, 0, 0))

    root = bpy.data.objects.new("Boost_Ring_Root", None)
    col.objects.link(root)
    wreath_full.parent = root
    streamers.parent = root

    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=out_blend)
    bpy.ops.object.select_all(action="DESELECT")
    for o in (root, wreath_full, streamers): o.select_set(True)
    bpy.context.view_layer.objects.active = root
    kw = dict(filepath=out_glb, export_format="GLB", use_selection=True, export_yup=True, export_materials="EXPORT")
    try: bpy.ops.export_scene.gltf(**kw, export_image_format="WEBP")
    except TypeError: bpy.ops.export_scene.gltf(**kw)
    return {"name": "boost_ring", "topo": topo, "polys": len(wreath_full.data.polygons), "kb": round(os.path.getsize(out_glb) / 1024, 1)}


def build_fx_props_subway(out_blend: str, out_glb: str) -> dict:
    _clear_scene_safely()
    col = bpy.data.collections.new("FxProps")
    bpy.context.scene.collection.children.link(col)
    fx_objs = fx_src.build_fx_props(col)
    bpy.ops.wm.save_as_mainfile(filepath=out_blend)
    bpy.ops.object.select_all(action="DESELECT")
    for o in fx_objs.values(): o.select_set(True)
    bpy.context.view_layer.objects.active = next(iter(fx_objs.values()))
    bpy.ops.export_scene.gltf(filepath=out_glb, export_format="GLB", use_selection=True, export_apply=True, export_yup=True)
    return {"name": "fx_props", "count": len(fx_objs), "kb": round(os.path.getsize(out_glb) / 1024, 1)}


def render_ring_and_fx_showcase(ring_glb: str, fx_glb: str, out_png: str) -> str:
    _clear_scene_safely()
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=ring_glb)
    for o in bpy.data.objects:
        if o not in before and o.parent is None:
            o.location = (-3.6, 0.0, 0.8)
    before2 = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=fx_glb)
    grid = {
        "FX_NectarGem": (-0.6, 0.0, 1.8), "FX_HoneyDroplet": (0.7, 0.0, 1.8),
        "FX_StingerBarb": (2.0, 0.0, 1.7), "FX_ShieldAegis": (3.9, 0.2, 1.3),
        "FX_MagnetCharm": (-0.3, 0.0, -0.4), "FX_SpeedWings": (1.6, 0.0, -0.3),
        "FX_FlowerSparkle": (3.0, 0.0, -0.5), "FX_DangerCrest": (4.2, 0.0, -0.6),
    }
    for obj in bpy.data.objects:
        if obj not in before2 and obj.parent is None:
            if obj.name in grid: obj.location = grid[obj.name]
            if obj.name == "FX_MagnetCharm": obj.rotation_euler = (math.pi * 0.42, 0, 0)
    st = bpy.data.collections.new("Studio"); bpy.context.scene.collection.children.link(st)
    cam = studio.setup_studio(st)
    sc = bpy.context.scene; sc.render.resolution_x, sc.render.resolution_y = 1280, 720
    for o in st.objects:
        if o.type == "LIGHT": o.data.energy *= 2.8; o.location *= 2.2
    cam.location = Vector((0.2, -14.2, 1.2))
    cam.rotation_euler = (Vector((0.2, 0.0, 0.65)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    os.makedirs(os.path.dirname(out_png), exist_ok=True)
    sc.render.filepath = out_png; bpy.ops.render.render(write_still=True)
    return out_png
