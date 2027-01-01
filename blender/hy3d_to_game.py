"""Hybrid Hunyuan3D 2.1 -> Blender 5.3 pipeline: decimate, edge-dilated hand-painted texture projection, rig & export GLB."""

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


def _load_and_dilate_png(png_path: str, tex_name: str, flip_u: bool = False) -> bpy.types.Image:
    """Load original PNG, crop tightly to subject, dilate edge colors into background to prevent white seams."""
    raw = bpy.data.images.load(png_path, check_existing=False)
    w, h = raw.size[0], raw.size[1]
    px = np.empty(w * h * 4, dtype=np.float32)
    raw.pixels.foreach_get(px)
    bpy.data.images.remove(raw)

    img = px.reshape((h, w, 4))  # bottom-to-top!
    rgb = img[..., :3]
    alpha = img[..., 3]

    # Subject mask: non-transparent AND not near-white background (erode 2px to remove AA fringe!)
    is_white = (rgb[..., 0] > 0.92) & (rgb[..., 1] > 0.92) & (rgb[..., 2] > 0.92)
    mask = (alpha > 0.35) & (~is_white)
    if np.any(mask):
        ys, xs = np.where(mask)
        y0, y1 = int(ys.min()), int(ys.max()) + 1
        x0, x1 = int(xs.min()), int(xs.max()) + 1
        rgb = rgb[y0:y1, x0:x1].copy()
        mask = mask[y0:y1, x0:x1].copy()

    # Erode mask by 2px so anti-aliased dark/white border pixels get replaced by clean interior paint!
    for _ in range(2):
        eroded = mask.copy()
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            eroded &= np.roll(np.roll(mask, dy, axis=0), dx, axis=1)
        if np.any(eroded):
            mask = eroded

    if flip_u:
        rgb = rgb[:, ::-1, :].copy()
        mask = mask[:, ::-1].copy()

    # Fast 4-neighbor color dilation (48 iterations) so side/grazing faces get rich edge colors, NEVER white!
    cur_rgb = rgb.copy()
    cur_mask = mask.copy()
    for _ in range(48):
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

    ch, cw = cur_rgb.shape[:2]
    rgba = np.ones((ch, cw, 4), dtype=np.float32)
    rgba[..., :3] = cur_rgb
    return _create_image(tex_name, cw, ch, rgba)


def _import_and_normalize(glb_path: str, col, obj_name: str, target_height: float, yaw_deg: float = 0.0) -> bpy.types.Object:
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=glb_path)
    imported = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in imported if o.type == "MESH"]
    if not meshes:
        raise RuntimeError(f"No mesh imported from {glb_path}")

    bpy.ops.object.select_all(action="DESELECT")
    for m in meshes:
        m.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    mesh_obj = bpy.context.view_layer.objects.active

    # Remove any extra empty/armature wrappers from import
    for o in imported:
        if o != mesh_obj and o.name in bpy.data.objects:
            bpy.data.objects.remove(o, do_unlink=True)

    mesh_obj.name = obj_name
    mesh_obj.parent = None
    link_obj(mesh_obj, col)

    # Apply existing transforms, then optional yaw alignment so front faces -Y
    bpy.ops.object.select_all(action="DESELECT")
    mesh_obj.select_set(True)
    bpy.context.view_layer.objects.active = mesh_obj
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    if abs(yaw_deg) > 1e-3:
        mesh_obj.rotation_euler = (0.0, 0.0, math.radians(yaw_deg))
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)

    # Center X/Y and place bottom at Z=0, scale cleanly to target_height
    verts = [v.co for v in mesh_obj.data.vertices]
    xs = [v.x for v in verts]
    ys = [v.y for v in verts]
    zs = [v.z for v in verts]
    cx, cy, zmin, zmax = (min(xs) + max(xs)) * 0.5, (min(ys) + max(ys)) * 0.5, min(zs), max(zs)
    scale = target_height / max(1e-5, zmax - zmin)

    for v in mesh_obj.data.vertices:
        v.co.x = (v.co.x - cx) * scale
        v.co.y = (v.co.y - cy) * scale
        v.co.z = (v.co.z - zmin) * scale
    mesh_obj.data.update()
    set_smooth(mesh_obj)
    return mesh_obj


def _decimate_mesh(obj: bpy.types.Object, target_tris: int):
    import bmesh
    # Weld surface-net disconnected vertices so Decimate collapses cleanly to target_tris!
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.004)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.validate(clean_customdata=False)

    cur_polys = len(obj.data.polygons)
    if cur_polys <= target_tris:
        set_smooth(obj)
        return
    ratio = max(0.015, min(1.0, target_tris / float(cur_polys)))
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    mod = obj.modifiers.new("Decimate", "DECIMATE")
    mod.ratio = ratio
    bpy.ops.object.modifier_apply(modifier=mod.name)
    obj.data.validate(clean_customdata=False)
    set_smooth(obj)


def _project_planar_uv_and_material(obj: bpy.types.Object, png_path: str, mat_name: str, flip_u: bool = False):
    """Project crisp front-orthographic UVs matching the tightly cropped PNG silhouette."""
    mesh = obj.data
    verts = [v.co for v in mesh.vertices]
    xmin, xmax = min(v.x for v in verts), max(v.x for v in verts)
    zmin, zmax = min(v.z for v in verts), max(v.z for v in verts)
    dx = max(1e-5, xmax - xmin)
    dz = max(1e-5, zmax - zmin)

    uv_layer = mesh.uv_layers.active or mesh.uv_layers.new(name="UVMap")
    for poly in mesh.polygons:
        for loop_idx in poly.loop_indices:
            co = mesh.vertices[mesh.loops[loop_idx].vertex_index].co
            u = (co.x - xmin) / dx
            v = (co.z - zmin) / dz
            uv_layer.data[loop_idx].uv = (max(0.002, min(0.998, u)), max(0.002, min(0.998, v)))

    img = _load_and_dilate_png(png_path, f"Tex_{mat_name}", flip_u=flip_u)
    mat, nt, bsdf = _new_mat(mat_name)
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.location = (-260, 120)
    tex.image = img
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    _set_input(bsdf, "Roughness", 0.56)
    _set_input(bsdf, "Sheen Weight", 0.22)
    assign_mat(obj, mat)


def _rig_sculpted_bee(col, mesh_obj: bpy.types.Object, rig_name: str, wing_side_x: float):
    """Attach a smooth kinetic armature (hover body, flapping wings, wiggling antennae) to the sculpted bee."""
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

    add_b("Root", (0, 0, 0), (0, 0, 0.25 * h))
    add_b("Body", (0, 0, 0.35 * h), (0, 0, 0.70 * h), "Root")
    add_b("Antennae", (0, 0, 0.76 * h), (0, 0, 0.98 * h), "Body")
    add_b("Wings", (wing_side_x * 0.15 * w, 0.08 * h, 0.58 * h), (wing_side_x * 0.48 * w, 0.18 * h, 0.76 * h), "Body")
    add_b("Weapon", (-wing_side_x * 0.20 * w, -0.05 * h, 0.42 * h), (-wing_side_x * 0.46 * w, -0.10 * h, 0.64 * h), "Body")

    bpy.ops.object.mode_set(mode="OBJECT")

    # Smooth spatial vertex group weighting so wings flap & antennae bounce with zero tearing!
    mesh_obj.parent = arm_obj
    mod = mesh_obj.modifiers.new("Armature", "ARMATURE")
    mod.object = arm_obj

    vg_body = mesh_obj.vertex_groups.new(name="Body")
    vg_ant = mesh_obj.vertex_groups.new(name="Antennae")
    vg_wing = mesh_obj.vertex_groups.new(name="Wings")
    vg_weap = mesh_obj.vertex_groups.new(name="Weapon")

    for v in mesh_obj.data.vertices:
        nx = (v.co.x - xmin) / max(1e-5, w)  # 0..1 left-to-right
        nz = (v.co.z - zmin) / max(1e-5, h)  # 0..1 bottom-to-top

        # Antennae region: very top crown (nz > 0.78)
        w_ant = max(0.0, min(1.0, (nz - 0.78) / 0.14))

        # Wing region: upper back-wing side (wing_side_x < 0 means wings on left nx < 0.36; > 0 means right nx > 0.64)
        wing_x_dist = (0.36 - nx) / 0.22 if wing_side_x < 0 else (nx - 0.64) / 0.22
        w_wing = max(0.0, min(1.0, wing_x_dist)) * max(0.0, min(1.0, (nz - 0.44) / 0.16)) * (1.0 - w_ant)

        # Weapon/dipper region: opposite side
        weap_x_dist = (nx - 0.68) / 0.20 if wing_side_x < 0 else (0.32 - nx) / 0.20
        w_weap = max(0.0, min(1.0, weap_x_dist)) * max(0.0, min(1.0, (nz - 0.28) / 0.16)) * (1.0 - w_ant)

        w_body = max(0.05, 1.0 - min(0.95, w_ant + w_wing + w_weap))
        total = w_body + w_ant + w_wing + w_weap
        vg_body.add([v.index], w_body / total, "REPLACE")
        if w_ant > 0.01:
            vg_ant.add([v.index], w_ant / total, "REPLACE")
        if w_wing > 0.01:
            vg_wing.add([v.index], w_wing / total, "REPLACE")
        if w_weap > 0.01:
            vg_weap.add([v.index], w_weap / total, "REPLACE")

    # 60-frame @ 30 FPS seamless kinetic hover + wing flap + antenna wiggle loop!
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

        pb["Body"].location = (0.0, 0.0, 0.05 * h * math.sin(w1))
        pb["Body"].rotation_euler = (0.05 * math.cos(w1), 0.04 * math.sin(w1), 0.03 * math.sin(w1))
        pb["Body"].keyframe_insert("location", frame=f)
        pb["Body"].keyframe_insert("rotation_euler", frame=f)

        pb["Wings"].rotation_euler = (0.28 * math.sin(wf), 0.22 * math.cos(wf), 0.16 * math.sin(wf))
        pb["Wings"].keyframe_insert("rotation_euler", frame=f)

        pb["Antennae"].rotation_euler = (0.14 * math.sin(w2), 0.08 * math.cos(w2), 0.06 * math.sin(w1))
        pb["Antennae"].keyframe_insert("rotation_euler", frame=f)

        pb["Weapon"].rotation_euler = (0.10 * math.sin(w1 - 0.4), 0.06 * math.cos(w1), 0.0)
        pb["Weapon"].keyframe_insert("rotation_euler", frame=f)

    scene.frame_set(1)
    return arm_obj


def process_hy3d_asset(
    hy3d_glb: str,
    ref_png: str,
    out_blend: str,
    out_glb: str,
    col_name: str,
    target_height: float,
    target_tris: int,
    yaw_deg: float = 0.0,
    is_bee: bool = False,
    wing_side_x: float = -1.0,
    preview_png: str | None = None,
) -> dict:
    _clear_scene_safely()
    root_col = bpy.context.scene.collection
    col = bpy.data.collections.new(col_name)
    studio_col = bpy.data.collections.new("Studio")
    root_col.children.link(col)
    root_col.children.link(studio_col)

    obj = _import_and_normalize(hy3d_glb, col, f"{col_name}_Mesh", target_height, yaw_deg=yaw_deg)
    _decimate_mesh(obj, target_tris)
    _project_planar_uv_and_material(obj, ref_png, f"Mat_{col_name}")

    if is_bee:
        _rig_sculpted_bee(col, obj, f"{col_name}_Rig", wing_side_x=wing_side_x)

    if preview_png:
        import studio
        cam = studio.setup_studio(studio_col)
        target = Vector((0.0, 0.0, target_height * 0.50))
        cam.location = Vector((0.0, -target_height * 2.15, target_height * 0.54))
        cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()
        bpy.context.scene.render.resolution_x = 900
        bpy.context.scene.render.resolution_y = 900
        bpy.context.scene.frame_set(1)
        bpy.context.scene.render.filepath = preview_png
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
        export_animations=is_bee,
        export_skins=is_bee,
        export_yup=True,
    )

    return {
        "name": col_name,
        "polys": len(obj.data.polygons),
        "glb_kb": round(os.path.getsize(out_glb) / 1024, 1),
    }
