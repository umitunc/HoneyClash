"""Align & re-bake flower_shield.glb (rose) texture tightly to the Hunyuan3D 2.1 mesh silhouette."""

from __future__ import annotations

import os
import sys
import bpy
import numpy as np

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from build_all import _clear_scene_safely
from cute_bee_parts import add_sphere, make_mat
from fix_sunflower_texture import (
    _import_hy3d_flower,
    _dilate_rgb,
    _bilinear_sample,
    _smoothstep,
)
from subway_bake_utils import (
    _view3d_override,
    _create_packed_image,
    _build_triplanar_bake_material,
    _synthesize_roughness_map,
    _finalize_pbr_mat,
    remesh_and_unwrap_core,
)

DEFAULT_HY3D_GLB = r"d:\Works\2026\ComfyUI\output\flower_shield_hy3d.glb"
DEFAULT_CUTOUT_DIR = (
    r"C:\Users\umitu\.gemini\antigravity\brain\7738004c-2966-4b4c-862c-b283b136c8a2\scratch\flower_cutouts"
)
DEFAULT_OUT_GLB = os.path.abspath(
    os.path.join(SCRIPT_DIR, "..", "public", "assets", "models", "flower_shield.glb")
)
TARGET_HEIGHT = 1.45


def _load_rose_cutout(png_path: str, head_v_cut_min: float = 0.58):
    """Load RGBA cutout (row 0 = bottom), strip neutral white/gray halo, erode 2px AA fringe, crop."""
    raw = bpy.data.images.load(png_path, check_existing=False)
    w, h = raw.size[0], raw.size[1]
    px = np.empty(w * h * 4, dtype=np.float32)
    raw.pixels.foreach_get(px)
    bpy.data.images.remove(raw)

    img = px.reshape((h, w, 4))
    rgb = img[..., :3].copy()
    mask = img[..., 3] > 0.35

    ys, xs = np.where(mask)
    y0, y1 = int(ys.min()), int(ys.max()) + 1
    x0, x1 = int(xs.min()), int(xs.max()) + 1
    rgb = rgb[y0:y1, x0:x1].copy()
    mask = mask[y0:y1, x0:x1].copy()

    H, _ = mask.shape
    ys_norm = np.linspace(0.0, 1.0, H)[:, None]

    # Strip white/gray background pockets (keep bright pink highlights on petals)
    max_c = rgb.max(axis=-1)
    min_c = rgb.min(axis=-1)
    sat = (max_c - min_c) / np.maximum(max_c, 1e-4)
    is_bg_body = (ys_norm < head_v_cut_min) & (min_c > 0.52) & (sat < 0.24)
    is_bg_head = (ys_norm >= head_v_cut_min) & (min_c > 0.88) & (sat < 0.12)
    mask &= ~(is_bg_body | is_bg_head)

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

    return rgb, mask


def _register_rose_view(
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
    rgb, mask = _load_rose_cutout(png_path, head_v_cut_min=head_v_cut_min)
    H, _ = mask.shape

    v_dst = np.linspace(0.0, 1.0, size, dtype=np.float32)
    u_dst = np.linspace(0.0, 1.0, size, dtype=np.float32)
    uu, vv = np.meshgrid(u_dst, v_dst)

    src_v = np.interp(vv, v_mesh_knots, v_cut_knots).astype(np.float32)
    head_w = _smoothstep(0.69, 0.75, vv)

    mu0, mu1 = head_u_mesh
    cu0, cu1 = head_u_cut
    u_head = cu0 + (uu - mu0) / max(1e-5, mu1 - mu0) * (cu1 - cu0)

    bu0, bu1 = body_u_mesh
    bcu0, bcu1 = body_u_cut
    u_body = bcu0 + (uu - bu0) / max(1e-5, bu1 - bu0) * (bcu1 - bcu0)

    src_u = u_body * (1.0 - head_w) + u_head * head_w

    # Strictly separate rose blossom (pink/red) from brown stem + green leaves
    ys_grid = np.linspace(0.0, 1.0, H)[:, None]
    is_pink_red = (rgb[..., 0] > rgb[..., 1] * 1.45) & (rgb[..., 2] > rgb[..., 1] * 0.90) & (rgb[..., 0] > 0.35)
    head_mask_src = mask & (ys_grid >= head_v_cut_min)
    body_mask_src = mask & (ys_grid < head_v_cut_min) & ~is_pink_red

    head_rgb_dil = _dilate_rgb(rgb, head_mask_src, iters=96)
    body_rgb_dil = _dilate_rgb(rgb, body_mask_src, iters=96)

    sampled_head = _bilinear_sample(head_rgb_dil, src_u, src_v)
    sampled_body = _bilinear_sample(body_rgb_dil, src_u, src_v)

    blend = _smoothstep(0.71, 0.745, vv)[..., None]
    warped_rgb = sampled_body * (1.0 - blend) + sampled_head * blend

    rgba = np.ones((size, size, 4), dtype=np.float32)
    rgba[..., :3] = np.clip(warped_rgb, 0.0, 1.0)
    return _create_packed_image(tex_name, size, size, rgba, colorspace="sRGB")


def _measure_mesh_u_ranges(obj: bpy.types.Object):
    vs = np.array([[v.co.x, v.co.y, v.co.z] for v in obj.data.vertices])
    xmin, xmax = vs[:, 0].min(), vs[:, 0].max()
    zmin, zmax = vs[:, 2].min(), vs[:, 2].max()
    u = (vs[:, 0] - xmin) / max(1e-5, xmax - xmin)
    v = (vs[:, 2] - zmin) / max(1e-5, zmax - zmin)
    head_u = u[v > 0.74]
    body_u = u[v <= 0.65]
    return (float(head_u.min()), float(head_u.max())), (float(body_u.min()), float(body_u.max()))


def bake_aligned_shield(
    hy3d_glb: str = DEFAULT_HY3D_GLB,
    cutout_dir: str = DEFAULT_CUTOUT_DIR,
    out_glb: str = DEFAULT_OUT_GLB,
    size: int = 1024,
    ao_samples: int = 12,
) -> dict:
    _clear_scene_safely()
    col = bpy.data.collections.new("Flower_shield")
    bpy.context.scene.collection.children.link(col)

    body = _import_hy3d_flower(hy3d_glb, col, "Flower_shield_Body", height=TARGET_HEIGHT)
    topo = remesh_and_unwrap_core(body, target_faces=6200, voxel_size=0.011)

    head_u_mesh, body_u_mesh = _measure_mesh_u_ranges(body)

    # Exact silhouette-matched vertical knots (measured from flower_shield_hy3d.glb vs shield cutouts):
    #   0.00 -> stem bottom
    #   0.26 -> lower leaf center (0.18 on cutout)
    #   0.46 -> left branch leaf (0.38 on cutout)
    #   0.56 -> right branch leaf (0.45 on cutout)
    #   0.725 -> neck pinch right below rose blossom (0.585 on cutout)
    #   0.86 -> center of rose blossom (0.79 on cutout)
    #   1.00 -> top rose petal tips
    v_mesh_knots = [0.00, 0.26, 0.46, 0.56, 0.725, 0.86, 1.00]
    v_cut_knots  = [0.00, 0.18, 0.38, 0.45, 0.585, 0.79, 1.00]

    front_png = os.path.join(cutout_dir, "shield_front.png")
    back_png = os.path.join(cutout_dir, "shield_back.png")

    _, f_mask = _load_rose_cutout(front_png, head_v_cut_min=0.585)
    Hf, Wf = f_mask.shape
    f_hi = np.where(np.any(f_mask[int(Hf * 0.62):, :], axis=0))[0]
    f_lo = np.where(np.any(f_mask[:int(Hf * 0.54), :], axis=0))[0]
    f_head_u = (float(f_hi.min()) / Wf, float(f_hi.max()) / Wf)
    f_body_u = (float(f_lo.min()) / Wf, float(f_lo.max()) / Wf)

    _, b_mask = _load_rose_cutout(back_png, head_v_cut_min=0.585)
    Hb, Wb = b_mask.shape
    b_hi = np.where(np.any(b_mask[int(Hb * 0.62):, :], axis=0))[0]
    b_lo = np.where(np.any(b_mask[:int(Hb * 0.54), :], axis=0))[0]
    b_head_u = (float(b_hi.min()) / Wb, float(b_hi.max()) / Wb)
    b_body_u = (float(b_lo.min()) / Wb, float(b_lo.max()) / Wb)

    f_img = _register_rose_view(
        front_png, "_Src_Flw_shield_F",
        v_mesh_knots=v_mesh_knots, v_cut_knots=v_cut_knots,
        head_u_mesh=head_u_mesh, head_u_cut=f_head_u,
        head_v_cut_min=0.585,
        body_u_mesh=body_u_mesh, body_u_cut=f_body_u,
        size=1024,
    )

    back_head_u_mesh = (1.0 - head_u_mesh[1], 1.0 - head_u_mesh[0])
    back_body_u_mesh = (1.0 - body_u_mesh[1], 1.0 - body_u_mesh[0])
    b_img = _register_rose_view(
        back_png, "_Src_Flw_shield_B",
        v_mesh_knots=v_mesh_knots, v_cut_knots=v_cut_knots,
        head_u_mesh=back_head_u_mesh, head_u_cut=b_head_u,
        head_v_cut_min=0.585,
        body_u_mesh=back_body_u_mesh, body_u_cut=b_body_u,
        size=1024,
    )

    tmp_mat = _build_triplanar_bake_material(body, f_img, None, b_img, side_min_z_ratio=0.0)
    nt = tmp_mat.node_tree

    albedo_img = bpy.data.images.new("Tex_Flw_shield_Albedo_Tmp", width=size, height=size, alpha=False)
    albedo_img.colorspace_settings.name = "sRGB"
    ao_img = bpy.data.images.new("Tex_Flw_shield_AO_Tmp", width=size, height=size, alpha=False)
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

    final_alb = _create_packed_image("Tex_Flw_shield_Albedo", size, size, alb_final, colorspace="sRGB")
    final_rgh = _create_packed_image("Tex_Flw_shield_Rough", size, size, rough_arr, colorspace="Non-Color")
    _finalize_pbr_mat(body, "Mat_Flw_shield", final_alb, final_rgh, coat=0.0, sheen=0.0)

    c_mat = make_mat("Flw_shield_Core", "#FFE047", rough=0.44, em_c="#FFB703", em_s=0.28)
    add_sphere("FlowerCore", col, c_mat, (-0.06, -0.02, 1.24), (0.036, 0.036, 0.036), u=18, v=12)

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
        "f_head_u": f_head_u,
        "b_head_u": b_head_u,
        "kb": round(os.path.getsize(out_glb) / 1024, 1),
    }


if __name__ == "__main__":
    print("SHIELD_BAKE_RESULT:", bake_aligned_shield())
