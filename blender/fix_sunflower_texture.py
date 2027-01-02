"""Align & re-bake flower_sunflower.glb texture tightly to the Hunyuan3D 2.1 mesh silhouette."""

from __future__ import annotations

import os
import sys
import math
import bpy
import numpy as np
from mathutils import Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from build_all import _clear_scene_safely
from cute_bee_parts import add_sphere, make_mat
from subway_bake_utils import (
    _view3d_override,
    _create_packed_image,
    _build_triplanar_bake_material,
    _synthesize_roughness_map,
    _finalize_pbr_mat,
    remesh_and_unwrap_core,
)

DEFAULT_HY3D_GLB = r"d:\Works\2026\ComfyUI\output\flower_sunflower_hy3d.glb"
DEFAULT_CUTOUT_DIR = (
    r"C:\Users\umitu\.gemini\antigravity\brain\7738004c-2966-4b4c-862c-b283b136c8a2\scratch\flower_cutouts"
)
DEFAULT_OUT_GLB = os.path.abspath(
    os.path.join(SCRIPT_DIR, "..", "public", "assets", "models", "flower_sunflower.glb")
)
TARGET_HEIGHT = 1.48


def _load_rgba_cropped(png_path: str, flip_u: bool = False, clean_white_halo: bool = True):
    """Load RGBA cutout (row 0 = bottom), strip white/gray background bleed, erode AA fringe, crop."""
    raw = bpy.data.images.load(png_path, check_existing=False)
    w, h = raw.size[0], raw.size[1]
    px = np.empty(w * h * 4, dtype=np.float32)
    raw.pixels.foreach_get(px)
    bpy.data.images.remove(raw)

    img = px.reshape((h, w, 4))
    rgb = img[..., :3].copy()
    mask = img[..., 3] > 0.35

    if clean_white_halo:
        # Remove faint gray/white background pockets stuck between stem and leaves.
        max_c = rgb.max(axis=-1)
        min_c = rgb.min(axis=-1)
        sat = (max_c - min_c) / np.maximum(max_c, 1e-4)
        is_bg_gray = (min_c > 0.58) & (sat < 0.22)
        mask &= ~is_bg_gray

    # Crop to valid subject bounds
    ys, xs = np.where(mask)
    y0, y1 = int(ys.min()), int(ys.max()) + 1
    x0, x1 = int(xs.min()), int(xs.max()) + 1
    rgb = rgb[y0:y1, x0:x1].copy()
    mask = mask[y0:y1, x0:x1].copy()

    # Erode 2px to drop bright anti-aliased fringe along leaf/stem cutouts
    for _ in range(2):
        eroded = mask.copy()
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            sh = np.roll(np.roll(mask, dy, axis=0), dx, axis=1)
            if dy == 1:
                sh[0, :] = False
            elif dy == -1:
                sh[-1, :] = False
            if dx == 1:
                sh[:, 0] = False
            elif dx == -1:
                sh[:, -1] = False
            eroded &= sh
        if np.any(eroded):
            mask = eroded

    if flip_u:
        rgb = rgb[:, ::-1, :].copy()
        mask = mask[:, ::-1].copy()

    return rgb, mask


def _dilate_rgb(rgb: np.ndarray, mask: np.ndarray, iters: int = 96) -> np.ndarray:
    """Inpaint/dilate valid RGB outward into transparent regions."""
    cur_rgb = rgb.copy()
    cur_mask = mask.copy()
    for _ in range(iters):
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
    return cur_rgb


def _bilinear_sample(img: np.ndarray, u: np.ndarray, v: np.ndarray) -> np.ndarray:
    """Sample HxWxC float array with normalized (u, v) in [0, 1], row 0 = v=0."""
    H, W = img.shape[:2]
    x = np.clip(u, 0.0, 1.0) * (W - 1)
    y = np.clip(v, 0.0, 1.0) * (H - 1)
    x0 = np.floor(x).astype(np.int32)
    y0 = np.floor(y).astype(np.int32)
    x1 = np.minimum(x0 + 1, W - 1)
    y1 = np.minimum(y0 + 1, H - 1)
    fx = (x - x0)[..., None] if img.ndim == 3 else (x - x0)
    fy = (y - y0)[..., None] if img.ndim == 3 else (y - y0)
    c00 = img[y0, x0]
    c10 = img[y0, x1]
    c01 = img[y1, x0]
    c11 = img[y1, x1]
    return (c00 * (1 - fx) + c10 * fx) * (1 - fy) + (c01 * (1 - fx) + c11 * fx) * fy


def _smoothstep(edge0: float, edge1: float, x: np.ndarray) -> np.ndarray:
    t = np.clip((x - edge0) / max(1e-6, edge1 - edge0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def register_sunflower_view(
    png_path: str,
    tex_name: str,
    v_mesh_knots: list[float],
    v_cut_knots: list[float],
    head_u_mesh: tuple[float, float],
    head_u_cut: tuple[float, float],
    head_v_cut_min: float,
    body_u_mesh: tuple[float, float],
    body_u_cut: tuple[float, float],
    size: int = 1024,
    is_front: bool = True,
) -> bpy.types.Image:
    """Warp a sunflower cutout into exact mesh (U, V) space and dilate cleanly."""
    rgb, mask = _load_rgba_cropped(png_path, flip_u=not is_front, clean_white_halo=True)
    # Remove any stray yellow bleed below the flower head in the cutout BEFORE warping
    H, W = mask.shape
    if is_front:
        ys = np.linspace(0.0, 1.0, H)[:, None]
        is_yellow = (rgb[..., 0] > 0.65) & (rgb[..., 1] > 0.45) & (rgb[..., 2] < 0.35)
        mask &= ~((ys < head_v_cut_min) & is_yellow)

    # First compute warped destination mask and RGB on the grid
    v_dst = np.linspace(0.0, 1.0, size, dtype=np.float32)
    u_dst = np.linspace(0.0, 1.0, size, dtype=np.float32)
    uu, vv = np.meshgrid(u_dst, v_dst)

    # Piecewise-linear monotone V remap: mesh V -> cutout V
    src_v = np.interp(vv, v_mesh_knots, v_cut_knots).astype(np.float32)

    # Smooth transition between flower-head horizontal transform and stem/leaf horizontal transform
    head_w = _smoothstep(0.63, 0.67, vv)

    # Linear U remap inside head box vs body (stem+leaves) box
    mu0, mu1 = head_u_mesh
    cu0, cu1 = head_u_cut
    u_head = cu0 + (uu - mu0) / max(1e-5, mu1 - mu0) * (cu1 - cu0)

    bu0, bu1 = body_u_mesh
    bcu0, bcu1 = body_u_cut
    u_body = bcu0 + (uu - bu0) / max(1e-5, bu1 - bu0) * (bcu1 - bcu0)

    src_u = u_body * (1.0 - head_w) + u_head * head_w

    # Dilate source head & body separately so green leaves never bleed yellow petals across the neck
    # and petals never bleed green upward. Also strip any stray green/stem pixels inside head_mask
    # and stray yellow/brown pixels inside body_mask.
    ys_grid = np.linspace(0.0, 1.0, H)[:, None]
    is_yellow_or_brown = (rgb[..., 0] > rgb[..., 1] * 0.92) & (rgb[..., 0] > rgb[..., 2] * 1.45)
    head_mask_src = mask & (ys_grid >= head_v_cut_min)
    body_mask_src = mask & (ys_grid < head_v_cut_min) & ~is_yellow_or_brown

    head_rgb_dil = _dilate_rgb(rgb, head_mask_src, iters=96)
    body_rgb_dil = _dilate_rgb(rgb, body_mask_src, iters=96)

    sampled_head = _bilinear_sample(head_rgb_dil, src_u, src_v)
    sampled_body = _bilinear_sample(body_rgb_dil, src_u, src_v)

    blend = _smoothstep(0.635, 0.665, vv)[..., None]
    warped_rgb = sampled_body * (1.0 - blend) + sampled_head * blend

    # Keep the thin upper neck stem (just beneath the front disc) clean stem-green
    # instead of catching yellow/brown petal bleed from the front view.
    if is_front:
        neck_x = np.exp(-((uu - 0.548) / 0.048) ** 2)
        neck_y = _smoothstep(0.56, 0.59, vv) * (1.0 - _smoothstep(0.665, 0.695, vv))
        neck_mask = (neck_x * neck_y)[..., None]
        warped_rgb = warped_rgb * (1.0 - neck_mask) + sampled_body * neck_mask

    # Sample original valid mask to also clean any residual low-sat bright spots inside body
    rgba = np.ones((size, size, 4), dtype=np.float32)
    rgba[..., :3] = np.clip(warped_rgb, 0.0, 1.0)
    return _create_packed_image(tex_name, size, size, rgba, colorspace="sRGB")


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

    obj.name = obj_name
    obj.parent = None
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


def _measure_mesh_and_cutout_u(obj: bpy.types.Object):
    vs = np.array([[v.co.x, v.co.y, v.co.z] for v in obj.data.vertices])
    xmin, xmax = vs[:, 0].min(), vs[:, 0].max()
    zmin, zmax = vs[:, 2].min(), vs[:, 2].max()
    u = (vs[:, 0] - xmin) / max(1e-5, xmax - xmin)
    v = (vs[:, 2] - zmin) / max(1e-5, zmax - zmin)
    head_u = u[v > 0.64]
    body_u = u[v <= 0.62]
    return (float(head_u.min()), float(head_u.max())), (float(body_u.min()), float(body_u.max()))


def bake_aligned_sunflower(
    hy3d_glb: str = DEFAULT_HY3D_GLB,
    cutout_dir: str = DEFAULT_CUTOUT_DIR,
    out_glb: str = DEFAULT_OUT_GLB,
    size: int = 1024,
    ao_samples: int = 12,
) -> dict:
    _clear_scene_safely()
    col = bpy.data.collections.new("Flower_sunflower")
    bpy.context.scene.collection.children.link(col)

    body = _import_hy3d_flower(hy3d_glb, col, "Flower_sunflower_Body", height=TARGET_HEIGHT)
    topo = remesh_and_unwrap_core(body, target_faces=5200, voxel_size=0.012)

    head_u_mesh, body_u_mesh = _measure_mesh_and_cutout_u(body)

    # Exact silhouette-matched vertical knots (measured from hy3d_front_sil vs front_cut/back_cut):
    #   0.00 -> stem bottom
    #   0.18 -> lower leaves start on mesh (0.06 on cutout)
    #   0.42 -> trough between upper & lower leaves (0.28 on cutout)
    #   0.625 -> neck pinch right below flower head (0.495 on cutout)
    #   0.81 -> center of flower head disc (0.745 on cutout)
    #   1.00 -> top petal tips
    v_mesh_knots = [0.00, 0.18, 0.42, 0.625, 0.81, 1.00]
    v_cut_knots  = [0.00, 0.06, 0.28, 0.495, 0.745, 1.00]

    front_png = os.path.join(cutout_dir, "sunflower_front.png")
    back_png = os.path.join(cutout_dir, "sunflower_back.png")

    # Note: flip_u=False for front; flip_u=True for back because _build_triplanar_bake_material
    # samples back image with U flipped (1.0 -> 0.0).
    f_img = register_sunflower_view(
        front_png, "_Src_Flw_sunflower_F",
        v_mesh_knots=v_mesh_knots, v_cut_knots=v_cut_knots,
        head_u_mesh=head_u_mesh, head_u_cut=(0.125, 0.975),
        head_v_cut_min=0.51,
        body_u_mesh=body_u_mesh, body_u_cut=(0.00, 1.00),
        size=1024, is_front=True,
    )
    # For back image, since we already flip_u=True inside register_sunflower_view,
    # un-flip U once in _build_triplanar_bake_material? Better: pass flip_u=False
    # so back matches _build_triplanar_bake_material's norm_axis(X, xmin, xmax, 1.0, 0.0)!
    # Let's register back in its natural (unflipped) orientation with back's measured head_u_cut!
    b_rgb_check, b_mask_check = _load_rgba_cropped(back_png, flip_u=False, clean_white_halo=True)
    Hb, Wb = b_mask_check.shape
    by_hi = b_mask_check[int(Hb * 0.55):, :]
    bxs = np.where(np.any(by_hi, axis=0))[0]
    back_head_u_raw = (float(bxs.min()) / Wb, float(bxs.max()) / Wb)
    # Since _build_triplanar_bake_material samples back with U = 1.0 - mesh_u,
    # flip mesh_u targets for back image:
    back_head_u_mesh = (1.0 - head_u_mesh[1], 1.0 - head_u_mesh[0])
    back_body_u_mesh = (1.0 - body_u_mesh[1], 1.0 - body_u_mesh[0])

    # Register back with flip_u=False (is_front=False bypassed via explicit helper call)
    b_img = _register_back_unflipped(
        back_png, "_Src_Flw_sunflower_B",
        v_mesh_knots=v_mesh_knots, v_cut_knots=v_cut_knots,
        head_u_mesh=back_head_u_mesh, head_u_cut=back_head_u_raw,
        head_v_cut_min=0.49,
        body_u_mesh=back_body_u_mesh, body_u_cut=(0.00, 1.00),
        size=1024,
    )

    tmp_mat = _build_triplanar_bake_material(body, f_img, None, b_img, side_min_z_ratio=0.0)
    nt = tmp_mat.node_tree

    albedo_img = bpy.data.images.new("Tex_Flw_sunflower_Albedo_Tmp", width=size, height=size, alpha=False)
    albedo_img.colorspace_settings.name = "sRGB"
    ao_img = bpy.data.images.new("Tex_Flw_sunflower_AO_Tmp", width=size, height=size, alpha=False)
    ao_img.colorspace_settings.name = "Non-Color"

    target = nt.nodes.new("ShaderNodeTexImage")
    target.select = True
    nt.nodes.active = target
    body.data.materials.clear()
    body.data.materials.append(tmp_mat)
    bpy.ops.object.select_all(action="DESELECT")
    body.select_set(True)
    bpy.context.view_layer.objects.active = body

    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.use_denoising = False
    scene.render.bake.margin = 10
    scene.render.bake.use_clear = True

    with _view3d_override(body):
        scene.cycles.samples = 1
        target.image = albedo_img
        bpy.ops.object.bake(type="EMIT", margin=10)
        scene.cycles.samples = ao_samples
        target.image = ao_img
        bpy.ops.object.bake(type="AO", margin=10)

    alb_px = np.empty(size * size * 4, dtype=np.float32)
    ao_px = np.empty(size * size * 4, dtype=np.float32)
    albedo_img.pixels.foreach_get(alb_px)
    ao_img.pixels.foreach_get(ao_px)
    alb = alb_px.reshape((size, size, 4))
    ao = np.clip(ao_px.reshape((size, size, 4))[..., 0], 0.0, 1.0)

    # Match exact warm AO + vibrant satin-matte color grading of subway_bake_utils.py
    rgb = np.clip(alb[..., :3], 0.0, 1.0)
    luma = 0.2126 * rgb[..., 0] + 0.7152 * rgb[..., 1] + 0.0722 * rgb[..., 2]
    over = np.maximum(0.0, luma - 0.68)
    comp_luma = 0.68 + 0.16 * np.tanh(over / 0.18)
    scale_hi = np.where(luma > 1e-4, np.minimum(1.0, comp_luma / np.maximum(luma, 1e-4)), 1.0)
    rgb = np.power(np.clip(rgb * scale_hi[..., None], 0.0, 1.0), 1.18)
    luma2 = (0.2126 * rgb[..., 0] + 0.7152 * rgb[..., 1] + 0.0722 * rgb[..., 2])[..., None]
    rgb = np.clip(luma2 + (rgb - luma2) * 1.18, 0.0, 1.0)
    warm_shift = 1.0 - 0.16 * (1.0 - ao[..., None]) * np.array([0.0, 0.18, 0.36], dtype=np.float32)
    alb_final = np.ones((size, size, 4), dtype=np.float32)
    alb_final[..., :3] = np.clip(rgb * (0.60 + 0.40 * ao[..., None]) * warm_shift, 0.0, 1.0)
    rough_arr = _synthesize_roughness_map(alb, ao, mode="prop")

    for img in (albedo_img, ao_img, f_img, b_img):
        if img.name in bpy.data.images:
            bpy.data.images.remove(img)
    if tmp_mat.name in bpy.data.materials:
        bpy.data.materials.remove(tmp_mat)

    final_alb = _create_packed_image("Tex_Flw_sunflower_Albedo", size, size, alb_final, colorspace="sRGB")
    final_rgh = _create_packed_image("Tex_Flw_sunflower_Rough", size, size, rough_arr, colorspace="Non-Color")
    _finalize_pbr_mat(body, "Mat_Flw_sunflower", final_alb, final_rgh, coat=0.0, sheen=0.0)

    # Preserve FlowerCore placed cleanly inside the recessed center disc of the sunflower head
    c_mat = make_mat("Flw_sunflower_Core", "#6B3414", rough=0.44, em_c="#4A2008", em_s=0.08)
    add_sphere("FlowerCore", col, c_mat, (0.04, -0.06, 1.16), (0.040, 0.032, 0.040), u=18, v=12)

    kw = dict(filepath=out_glb, export_format="GLB", use_selection=False, export_yup=True, export_materials="EXPORT")
    with _view3d_override(body):
        try:
            bpy.ops.export_scene.gltf(**kw, export_image_format="WEBP")
        except TypeError:
            bpy.ops.export_scene.gltf(**kw)

    return {
        "topo": topo,
        "head_u_mesh": head_u_mesh,
        "body_u_mesh": body_u_mesh,
        "back_head_u_raw": back_head_u_raw,
        "kb": round(os.path.getsize(out_glb) / 1024, 1),
    }


def _register_back_unflipped(
    png_path: str,
    tex_name: str,
    v_mesh_knots: list[float],
    v_cut_knots: list[float],
    head_u_mesh: tuple[float, float],
    head_u_cut: tuple[float, float],
    head_v_cut_min: float,
    body_u_mesh: tuple[float, float],
    body_u_cut: tuple[float, float],
    size: int = 1024,
) -> bpy.types.Image:
    rgb, mask = _load_rgba_cropped(png_path, flip_u=False, clean_white_halo=True)
    H, _ = mask.shape

    v_dst = np.linspace(0.0, 1.0, size, dtype=np.float32)
    u_dst = np.linspace(0.0, 1.0, size, dtype=np.float32)
    uu, vv = np.meshgrid(u_dst, v_dst)

    src_v = np.interp(vv, v_mesh_knots, v_cut_knots).astype(np.float32)
    head_w = _smoothstep(0.60, 0.65, vv)

    mu0, mu1 = head_u_mesh
    cu0, cu1 = head_u_cut
    u_head = cu0 + (uu - mu0) / max(1e-5, mu1 - mu0) * (cu1 - cu0)

    bu0, bu1 = body_u_mesh
    bcu0, bcu1 = body_u_cut
    u_body = bcu0 + (uu - bu0) / max(1e-5, bu1 - bu0) * (bcu1 - bcu0)

    src_u = u_body * (1.0 - head_w) + u_head * head_w

    ys_grid = np.linspace(0.0, 1.0, H)[:, None]
    head_mask_src = mask & (ys_grid >= head_v_cut_min)
    body_mask_src = mask & (ys_grid < head_v_cut_min)

    head_rgb_dil = _dilate_rgb(rgb, head_mask_src, iters=96)
    body_rgb_dil = _dilate_rgb(rgb, body_mask_src, iters=96)

    sampled_head = _bilinear_sample(head_rgb_dil, src_u, src_v)
    sampled_body = _bilinear_sample(body_rgb_dil, src_u, src_v)

    blend = _smoothstep(0.615, 0.640, vv)[..., None]
    warped_rgb = sampled_body * (1.0 - blend) + sampled_head * blend

    rgba = np.ones((size, size, 4), dtype=np.float32)
    rgba[..., :3] = np.clip(warped_rgb, 0.0, 1.0)
    return _create_packed_image(tex_name, size, size, rgba, colorspace="sRGB")


if __name__ == "__main__":
    res = bake_aligned_sunflower()
    print("SUNFLOWER_BAKE_RESULT:", res)
