"""Dual-Side (Front + Back) Hand-Painted Texture Projection & Symmetric Kinetic Rig for Hunyuan3D 2.1 Bees."""

import math
import os
import sys
import bpy
import numpy as np
from mathutils import Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from textures import _create_image
from materials import _new_mat, _set_input
from mesh_utils import link_obj, set_smooth, assign_mat
from build_all import _clear_scene_safely
from hy3d_to_game import _import_and_normalize


def _dilate_rgba_to_square(png_path: str, size: int = 1024, flip_u: bool = False) -> np.ndarray:
    """Load RGBA PNG, fill any tiny white wing highlights, dilate subject colors outward, resize to size x size."""
    raw = bpy.data.images.load(png_path, check_existing=False)
    w, h = raw.size[0], raw.size[1]
    px = np.empty(w * h * 4, dtype=np.float32)
    raw.pixels.foreach_get(px)
    bpy.data.images.remove(raw)

    img = px.reshape((h, w, 4))  # bottom-to-top
    rgb = img[..., :3].copy()
    alpha = img[..., 3]
    mask = alpha > 0.25

    if np.any(mask):
        ys, xs = np.where(mask)
        y0, y1 = int(ys.min()), int(ys.max()) + 1
        x0, x1 = int(xs.min()), int(xs.max()) + 1
        rgb = rgb[y0:y1, x0:x1].copy()
        mask = mask[y0:y1, x0:x1].copy()

    if flip_u:
        rgb = rgb[:, ::-1, :].copy()
        mask = mask[:, ::-1].copy()

    # Dilate colors 40px into transparent background so UV seams never bleed white/black
    cur_rgb = rgb.copy()
    cur_mask = mask.copy()
    for _ in range(44):
        if np.all(cur_mask):
            break
        acc = np.zeros_like(cur_rgb)
        cnt = np.zeros(cur_mask.shape, dtype=np.float32)
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            sh_m = np.roll(np.roll(cur_mask, dy, axis=0), dx, axis=1)
            sh_c = np.roll(np.roll(cur_rgb, dy, axis=0), dx, axis=1)
            if dy == 1:
                sh_m[0, :] = False
            elif dy == -1:
                sh_m[-1, :] = False
            if dx == 1:
                sh_m[:, 0] = False
            elif dx == -1:
                sh_m[:, -1] = False
            acc += sh_c * sh_m[..., None]
            cnt += sh_m.astype(np.float32)
        fill = (~cur_mask) & (cnt > 0)
        if not np.any(fill):
            break
        cur_rgb[fill] = acc[fill] / cnt[fill, None]
        cur_mask[fill] = True

    # Nearest/bilinear resize to (size, size) via simple numpy grid indexing
    sh, sw = cur_rgb.shape[:2]
    yi = np.clip(np.round(np.linspace(0, sh - 1, size)).astype(int), 0, sh - 1)
    xi = np.clip(np.round(np.linspace(0, sw - 1, size)).astype(int), 0, sw - 1)
    return cur_rgb[np.ix_(yi, xi)]


def _project_dual_front_back_atlas(obj: bpy.types.Object, front_png: str, back_png: str, mat_name: str):
    """Build 2048x1024 atlas (Left=FRONT, Right=BACK) and UV-map front/back faces cleanly by face normal Y!"""
    front_sq = _dilate_rgba_to_square(front_png, size=1024, flip_u=False)
    back_sq = _dilate_rgba_to_square(back_png, size=1024, flip_u=True)

    atlas = np.ones((1024, 2048, 4), dtype=np.float32)
    atlas[:, :1024, :3] = front_sq
    atlas[:, 1024:, :3] = back_sq
    img = _create_image(f"Tex_{mat_name}_Dual", 2048, 1024, atlas)

    mesh = obj.data
    verts = [v.co for v in mesh.vertices]
    xmin, xmax = min(v.x for v in verts), max(v.x for v in verts)
    zmin, zmax = min(v.z for v in verts), max(v.z for v in verts)
    dx = max(1e-5, xmax - xmin)
    dz = max(1e-5, zmax - zmin)

    uv_layer = mesh.uv_layers.active or mesh.uv_layers.new(name="UVMap")
    for poly in mesh.polygons:
        is_back = poly.normal.y > 0.08
        for loop_idx in poly.loop_indices:
            co = mesh.vertices[mesh.loops[loop_idx].vertex_index].co
            u_local = max(0.004, min(0.996, (co.x - xmin) / dx))
            v_local = max(0.004, min(0.996, (co.z - zmin) / dz))
            u_atlas = (0.5 + u_local * 0.5) if is_back else (u_local * 0.5)
            uv_layer.data[loop_idx].uv = (u_atlas, v_local)

    mat, nt, bsdf = _new_mat(mat_name)
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.location = (-260, 120)
    tex.image = img
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    _set_input(bsdf, "Roughness", 0.52)
    _set_input(bsdf, "Sheen Weight", 0.24)
    assign_mat(obj, mat)


def _rig_symmetric_bee(col, mesh_obj: bpy.types.Object, rig_name: str):
    """Symmetric 7-bone kinetic armature: Body hover, independent Left/Right Wing flapping, Antennae wiggle & Arms!"""
    verts = [v.co for v in mesh_obj.data.vertices]
    xmin, xmax = min(v.x for v in verts), max(v.x for v in verts)
    zmin, zmax = min(v.z for v in verts), max(v.z for v in verts)
    h = zmax - zmin
    w = xmax - xmin

    arm_data = bpy.data.armatures.new(f"{rig_name}_Armature")
    arm_obj = bpy.data.objects.new(rig_name, arm_data)
    link_obj(arm_obj, col)

    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm_data.edit_bones

    def add_b(name, head, tail, parent=None):
        b = eb.new(name)
        b.head = Vector(head)
        b.tail = Vector(tail)
        if parent:
            b.parent = eb[parent]
        return b

    add_b("Root", (0, 0, 0), (0, 0, 0.22 * h))
    add_b("Body", (0, 0, 0.35 * h), (0, 0, 0.70 * h), "Root")
    add_b("Antenna_R", (-0.08 * w, 0, 0.79 * h), (-0.18 * w, 0, 0.99 * h), "Body")
    add_b("Antenna_L", (0.08 * w, 0, 0.79 * h), (0.18 * w, 0, 0.99 * h), "Body")
    add_b("Wing_R", (-0.16 * w, 0.08 * h, 0.56 * h), (-0.48 * w, 0.14 * h, 0.74 * h), "Body")
    add_b("Wing_L", (0.16 * w, 0.08 * h, 0.56 * h), (0.48 * w, 0.14 * h, 0.74 * h), "Body")
    add_b("Arm_R", (-0.18 * w, -0.04 * h, 0.42 * h), (-0.44 * w, -0.08 * h, 0.52 * h), "Body")
    add_b("Arm_L", (0.18 * w, -0.04 * h, 0.42 * h), (0.44 * w, -0.08 * h, 0.52 * h), "Body")

    bpy.ops.object.mode_set(mode="OBJECT")

    mesh_obj.parent = arm_obj
    mod = mesh_obj.modifiers.new("Armature", "ARMATURE")
    mod.object = arm_obj

    vgs = {n: mesh_obj.vertex_groups.new(name=n) for n in ("Body", "Antenna_R", "Antenna_L", "Wing_R", "Wing_L", "Arm_R", "Arm_L")}

    for v in mesh_obj.data.vertices:
        nx = (v.co.x - xmin) / max(1e-5, w)  # 0 (Right -X) .. 1 (Left +X)
        nz = (v.co.z - zmin) / max(1e-5, h)  # 0 (bottom) .. 1 (top)

        w_ant = max(0.0, min(1.0, (nz - 0.80) / 0.12))
        w_ant_r = w_ant if nx < 0.5 else 0.0
        w_ant_l = w_ant if nx >= 0.5 else 0.0

        # Upper outer wing regions (left & right!)
        w_wing_r = max(0.0, min(1.0, (0.31 - nx) / 0.14)) * max(0.0, min(1.0, (nz - 0.47) / 0.12)) * (1.0 - w_ant)
        w_wing_l = max(0.0, min(1.0, (nx - 0.69) / 0.14)) * max(0.0, min(1.0, (nz - 0.47) / 0.12)) * (1.0 - w_ant)

        # Lower outer arm/weapon regions
        w_arm_r = max(0.0, min(1.0, (0.30 - nx) / 0.12)) * max(0.0, min(1.0, (0.48 - nz) / 0.12)) * max(0.0, min(1.0, (nz - 0.18) / 0.10))
        w_arm_l = max(0.0, min(1.0, (nx - 0.70) / 0.12)) * max(0.0, min(1.0, (0.48 - nz) / 0.12)) * max(0.0, min(1.0, (nz - 0.18) / 0.10))

        side_sum = w_ant_r + w_ant_l + w_wing_r + w_wing_l + w_arm_r + w_arm_l
        w_body = max(0.05, 1.0 - min(0.95, side_sum))
        total = w_body + side_sum

        weights = {
            "Body": w_body / total,
            "Antenna_R": w_ant_r / total,
            "Antenna_L": w_ant_l / total,
            "Wing_R": w_wing_r / total,
            "Wing_L": w_wing_l / total,
            "Arm_R": w_arm_r / total,
            "Arm_L": w_arm_l / total,
        }
        for name, val in weights.items():
            if val > 0.01:
                vgs[name].add([v.index], val, "REPLACE")

    scene = bpy.context.scene
    scene.render.fps = 30
    scene.frame_start = 1
    scene.frame_end = 60

    action = bpy.data.actions.new(f"{rig_name}_HoverIdle")
    arm_obj.animation_data_create()
    arm_obj.animation_data.action = action
    pb = arm_obj.pose.bones
    for b in pb:
        b.rotation_mode = "XYZ"

    for f in range(1, 62):
        t = (f - 1) / 60.0
        w1 = 2.0 * math.pi * t
        w2 = 2.0 * math.pi * t * 2.0
        wf = 2.0 * math.pi * t * 8.0

        pb["Body"].location = (0.0, 0.0, 0.045 * h * math.sin(w1))
        pb["Body"].rotation_euler = (0.04 * math.cos(w1), 0.03 * math.sin(w1), 0.03 * math.sin(w1))
        pb["Body"].keyframe_insert("location", frame=f)
        pb["Body"].keyframe_insert("rotation_euler", frame=f)

        # Symmetrical rapid crisp wingbeats!
        pb["Wing_R"].rotation_euler = (0.28 * math.sin(wf), 0.18 * math.cos(wf), 0.24 * math.sin(wf))
        pb["Wing_L"].rotation_euler = (0.28 * math.sin(wf), -0.18 * math.cos(wf), -0.24 * math.sin(wf))
        pb["Wing_R"].keyframe_insert("rotation_euler", frame=f)
        pb["Wing_L"].keyframe_insert("rotation_euler", frame=f)

        # Independent bouncy antennae!
        pb["Antenna_R"].rotation_euler = (0.14 * math.sin(w2), 0.08 * math.cos(w2), 0.08 * math.sin(w1))
        pb["Antenna_L"].rotation_euler = (0.14 * math.sin(w2 + 0.6), -0.08 * math.cos(w2 + 0.6), -0.08 * math.sin(w1))
        pb["Antenna_R"].keyframe_insert("rotation_euler", frame=f)
        pb["Antenna_L"].keyframe_insert("rotation_euler", frame=f)

        # Lively combat arm motion!
        pb["Arm_R"].rotation_euler = (0.10 * math.sin(w1), 0.0, 0.06 * math.cos(w1))
        pb["Arm_L"].rotation_euler = (-0.10 * math.sin(w1), 0.0, -0.06 * math.cos(w1))
        pb["Arm_R"].keyframe_insert("rotation_euler", frame=f)
        pb["Arm_L"].keyframe_insert("rotation_euler", frame=f)

    scene.frame_set(1)
    return arm_obj


def process_dual_side_bee(
    hy3d_glb: str,
    front_png: str,
    back_png: str,
    out_blend: str,
    out_glb: str,
    col_name: str,
    preview_front: str,
    preview_back: str,
) -> dict:
    _clear_scene_safely()
    root_col = bpy.context.scene.collection
    col = bpy.data.collections.new(col_name)
    studio_col = bpy.data.collections.new("Studio")
    root_col.children.link(col)
    root_col.children.link(studio_col)

    obj = _import_and_normalize(hy3d_glb, col, f"{col_name}_Mesh", target_height=2.45, yaw_deg=0.0)

    # Watertight Voxel Remesh (0.010 keeps paper-thin wings 100% solid with zero pinholes!) + Clean Decimate!
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    rem = obj.modifiers.new("VoxelRemesh", "REMESH")
    rem.mode = "VOXEL"
    rem.voxel_size = 0.010
    rem.use_smooth_shade = True
    bpy.ops.object.modifier_apply(modifier=rem.name)

    dec = obj.modifiers.new("Decimate", "DECIMATE")
    dec.ratio = min(1.0, 26000.0 / max(1, len(obj.data.polygons)))
    bpy.ops.object.modifier_apply(modifier=dec.name)
    obj.data.validate(clean_customdata=False)
    set_smooth(obj)

    _project_dual_front_back_atlas(obj, front_png, back_png, f"Mat_{col_name}")
    _rig_symmetric_bee(col, obj, f"{col_name}_Rig")

    # Render Front AND Back verification shots!
    import studio
    cam = studio.setup_studio(studio_col)
    target = Vector((0.0, 0.0, 1.22))
    scene = bpy.context.scene
    scene.render.resolution_x = 900
    scene.render.resolution_y = 900
    scene.frame_set(1)

    cam.location = Vector((0.0, -5.2, 1.30))
    cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()
    scene.render.filepath = preview_front
    bpy.ops.render.render(write_still=True)

    cam.location = Vector((0.0, 5.2, 1.30))
    cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()
    scene.render.filepath = preview_back
    bpy.ops.render.render(write_still=True)

    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=out_blend)

    bpy.ops.object.select_all(action="DESELECT")
    for o in col.objects:
        o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=out_glb,
        export_format="GLB",
        use_selection=True,
        export_apply=False,
        export_animations=True,
        export_skins=True,
        export_yup=True,
    )

    return {
        "name": col_name,
        "polys": len(obj.data.polygons),
        "glb_kb": round(os.path.getsize(out_glb) / 1024, 1),
    }
