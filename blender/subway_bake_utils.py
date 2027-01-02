"""Subway Surfers PBR bake utilities: watertight remesh, Smart UV, 3-view triplanar albedo + warm Cycles AO + roughness."""

from __future__ import annotations

import math
import bpy
import numpy as np


def _ensure_uv_name(obj: bpy.types.Object, uv_name: str = "UVMap") -> bpy.types.MeshUVLoopLayer:
    mesh = obj.data
    if not mesh.uv_layers:
        return mesh.uv_layers.new(name=uv_name)
    uv = mesh.uv_layers[0]
    uv.name = uv_name
    mesh.uv_layers.active = uv
    return uv


def _create_packed_image(name: str, w: int, h: int, rgba: np.ndarray, colorspace: str = "sRGB") -> bpy.types.Image:
    old = bpy.data.images.get(name)
    if old is not None:
        bpy.data.images.remove(old)
    img = bpy.data.images.new(name=name, width=w, height=h, alpha=True, float_buffer=False)
    img.colorspace_settings.name = colorspace
    img.pixels.foreach_set(np.ascontiguousarray(np.clip(rgba, 0.0, 1.0), dtype=np.float32).ravel())
    img.pack()
    return img


def load_and_dilate_view(png_path: str, tex_name: str, size: int = 1024, flip_u: bool = False) -> bpy.types.Image:
    """Load RGBA cutout, tightly crop to subject, erode 2px AA fringe, dilate RGB 48px outward."""
    raw = bpy.data.images.load(png_path, check_existing=False)
    w, h = raw.size[0], raw.size[1]
    px = np.empty(w * h * 4, dtype=np.float32)
    raw.pixels.foreach_get(px)
    bpy.data.images.remove(raw)

    img = px.reshape((h, w, 4))  # bottom-to-top
    rgb, mask = img[..., :3].copy(), img[..., 3] > 0.25
    if np.any(mask):
        ys, xs = np.where(mask)
        y0, y1, x0, x1 = int(ys.min()), int(ys.max()) + 1, int(xs.min()), int(xs.max()) + 1
        rgb, mask = rgb[y0:y1, x0:x1].copy(), mask[y0:y1, x0:x1].copy()

    for _ in range(2):
        eroded = mask.copy()
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            eroded &= np.roll(np.roll(mask, dy, axis=0), dx, axis=1)
        if np.any(eroded):
            mask = eroded

    if flip_u:
        rgb, mask = rgb[:, ::-1, :].copy(), mask[:, ::-1].copy()

    cur_rgb, cur_mask = rgb.copy(), mask.copy()
    for _ in range(48):
        if np.all(cur_mask):
            break
        acc = np.zeros_like(cur_rgb)
        cnt = np.zeros(cur_mask.shape, dtype=np.float32)
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            sh_m = np.roll(np.roll(cur_mask, dy, axis=0), dx, axis=1)
            sh_c = np.roll(np.roll(cur_rgb, dy, axis=0), dx, axis=1)
            if dy == 1: sh_m[0, :] = False
            elif dy == -1: sh_m[-1, :] = False
            if dx == 1: sh_m[:, 0] = False
            elif dx == -1: sh_m[:, -1] = False
            acc += sh_c * sh_m[..., None]
            cnt += sh_m.astype(np.float32)
        fill = (~cur_mask) & (cnt > 0)
        if not np.any(fill):
            break
        cur_rgb[fill] = acc[fill] / cnt[fill, None]
        cur_mask[fill] = True

    sh, sw = cur_rgb.shape[:2]
    yi = np.clip(np.round(np.linspace(0, sh - 1, size)).astype(int), 0, sh - 1)
    xi = np.clip(np.round(np.linspace(0, sw - 1, size)).astype(int), 0, sw - 1)
    rgba = np.ones((size, size, 4), dtype=np.float32)
    rgba[..., :3] = cur_rgb[np.ix_(yi, xi)]
    return _create_packed_image(tex_name, size, size, rgba, colorspace="sRGB")


def remesh_and_unwrap_core(obj: bpy.types.Object, target_faces: int = 11500) -> str:
    """Watertight voxel remesh -> Quadriflow (with Decimate+Smooth fallback) -> Smart UV Project."""
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj

    rem = obj.modifiers.new("VoxelRemesh", "REMESH")
    rem.mode = "VOXEL"
    rem.voxel_size = 0.011
    rem.use_smooth_shade = True
    bpy.ops.object.modifier_apply(modifier=rem.name)

    method = "quadriflow"
    try:
        res = bpy.ops.object.quadriflow_remesh(
            mode="FACES", target_faces=target_faces, use_preserve_sharp=True,
            use_preserve_boundary=False, use_mesh_symmetry=False,
            use_paint_symmetry=False, smooth_normals=True,
        )
        if "FINISHED" not in res or len(obj.data.polygons) < 1500:
            raise RuntimeError(f"Quadriflow returned {res} with {len(obj.data.polygons)} polys")
    except Exception:
        method = "decimate"
        dec = obj.modifiers.new("Decimate", "DECIMATE")
        dec.ratio = min(1.0, float(target_faces * 2) / max(1, len(obj.data.polygons)))
        bpy.ops.object.modifier_apply(modifier=dec.name)
        sm = obj.modifiers.new("Smooth", "SMOOTH")
        sm.factor, sm.iterations = 0.35, 2
        bpy.ops.object.modifier_apply(modifier=sm.name)

    obj.data.validate(clean_customdata=False)
    for p in obj.data.polygons:
        p.use_smooth = True

    _ensure_uv_name(obj, "UVMap")
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(
        angle_limit=math.radians(66.0), island_margin=0.006,
        area_weight=0.0, correct_aspect=True, scale_to_bounds=True,
    )
    bpy.ops.object.mode_set(mode="OBJECT")
    return f"{method}:{len(obj.data.polygons)}"


def _build_triplanar_bake_material(
    obj: bpy.types.Object, f_img, s_img, b_img, asym_gloves: bool = False,
) -> bpy.types.Material:
    """Blend dilated Front (-Y), Side (+-X), and Back (+Y) views using power-3+ normal weights."""
    vs = [v.co for v in obj.data.vertices]
    xmin, xmax = min(v.x for v in vs), max(v.x for v in vs)
    ymin, ymax = min(v.y for v in vs), max(v.y for v in vs)
    zmin, zmax = min(v.z for v in vs), max(v.z for v in vs)

    mat = bpy.data.materials.new(name="_TmpTriplanarBake")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    emit = nt.nodes.new("ShaderNodeEmission")
    nt.links.new(emit.outputs["Emission"], out.inputs["Surface"])

    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep_p = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Object"], sep_p.inputs["Vector"])

    def norm_axis(src_sock, lo, hi, to_min=0.0, to_max=1.0):
        mr = nt.nodes.new("ShaderNodeMapRange")
        mr.clamp = True
        mr.inputs["From Min"].default_value, mr.inputs["From Max"].default_value = lo, hi
        mr.inputs["To Min"].default_value, mr.inputs["To Max"].default_value = to_min, to_max
        nt.links.new(src_sock, mr.inputs["Value"])
        return mr.outputs["Result"]

    def sample(img, u_sock, v_sock):
        comb = nt.nodes.new("ShaderNodeCombineXYZ")
        nt.links.new(u_sock, comb.inputs["X"])
        nt.links.new(v_sock, comb.inputs["Y"])
        tx = nt.nodes.new("ShaderNodeTexImage")
        tx.image, tx.extension = img, "EXTEND"
        nt.links.new(comb.outputs["Vector"], tx.inputs["Vector"])
        return tx.outputs["Color"]

    def mnode(op, a_sock=None, b_val=None, b_sock=None):
        m = nt.nodes.new("ShaderNodeMath")
        m.operation = op
        if a_sock is not None: nt.links.new(a_sock, m.inputs[0])
        if b_sock is not None: nt.links.new(b_sock, m.inputs[1])
        elif b_val is not None: m.inputs[1].default_value = b_val
        return m.outputs["Value"]

    vz = norm_axis(sep_p.outputs["Z"], zmin, zmax, 0.0, 1.0)
    col_f = sample(f_img, norm_axis(sep_p.outputs["X"], xmin, xmax, 0.0, 1.0), vz)
    col_b = sample(b_img, norm_axis(sep_p.outputs["X"], xmin, xmax, 1.0, 0.0), vz)
    col_s = sample(s_img, norm_axis(sep_p.outputs["Y"], ymin, ymax, 1.0, 0.0), vz)

    geom = nt.nodes.new("ShaderNodeNewGeometry")
    sep_n = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(geom.outputs["Normal"], sep_n.inputs["Vector"])

    w_f = mnode("POWER", mnode("MAXIMUM", mnode("MULTIPLY", sep_n.outputs["Y"], -1.0), 0.001), 2.8)
    w_b = mnode("POWER", mnode("MAXIMUM", sep_n.outputs["Y"], 0.001), 2.8)
    w_s = mnode("POWER", mnode("MAXIMUM", mnode("ABSOLUTE", sep_n.outputs["X"]), 0.001), 4.6)

    # Keep the front face completely clean of side-profile eye sclera bleed
    not_front_y = norm_axis(sep_p.outputs["Y"], ymin + 0.10 * (ymax - ymin), ymin + 0.42 * (ymax - ymin), 0.08, 1.0)
    below_head = norm_axis(sep_p.outputs["Z"], zmin + 0.46 * (zmax - zmin), zmin + 0.56 * (zmax - zmin), 1.0, 0.0)
    w_s = mnode("MULTIPLY", w_s, b_sock=mnode("MAXIMUM", not_front_y, b_sock=below_head))

    # Universal A-pose arm/glove mask: prevent side-profile abdomen stripes from bleeding onto protruding arms/gloves
    arm_x_mask = norm_axis(mnode("ABSOLUTE", sep_p.outputs["X"]), 0.28 * xmax, 0.44 * xmax, 1.0, 0.0)
    above_neck = norm_axis(sep_p.outputs["Z"], zmin + 0.48 * (zmax - zmin), zmin + 0.58 * (zmax - zmin), 0.0, 1.0)
    w_s = mnode("MULTIPLY", w_s, b_sock=mnode("MAXIMUM", arm_x_mask, b_sock=above_neck))

    sum_fb = mnode("ADD", w_f, b_sock=w_b)
    mix_fb = nt.nodes.new("ShaderNodeMix")
    mix_fb.data_type = "RGBA"
    nt.links.new(mnode("DIVIDE", w_b, b_sock=mnode("ADD", sum_fb, 1e-4)), mix_fb.inputs["Factor"])
    nt.links.new(col_f, mix_fb.inputs[6])
    nt.links.new(col_b, mix_fb.inputs[7])

    mix_all = nt.nodes.new("ShaderNodeMix")
    mix_all.data_type = "RGBA"
    nt.links.new(mnode("DIVIDE", w_s, b_sock=mnode("ADD", mnode("ADD", sum_fb, b_sock=w_s), 1e-4)), mix_all.inputs["Factor"])
    nt.links.new(mix_fb.outputs[2], mix_all.inputs[6])
    nt.links.new(col_s, mix_all.inputs[7])
    nt.links.new(mix_all.outputs[2], emit.inputs["Color"])
    return mat


def _synthesize_roughness_map(alb_rgba: np.ndarray, ao_gray: np.ndarray) -> np.ndarray:
    rgb = alb_rgba[..., :3]
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    max_c, min_c = np.maximum(np.maximum(r, g), b), np.minimum(np.minimum(r, g), b)
    sat = (max_c - min_c) / np.maximum(max_c, 1e-4)

    rough = np.full(r.shape, 0.48, dtype=np.float32)
    rough[(b > r + 0.10) & (b > 0.30)] = 0.08  # glossy sky-blue goggle glass
    rough[(min_c > 0.78) & (sat < 0.18)] = 0.16  # glossy eye whites / teeth
    rough[(r > 0.68) & (g > 0.56) & (b > 0.28) & (b < 0.58) & (sat < 0.55)] = 0.68  # fur collar
    rough[max_c < 0.22] = 0.44  # dark chitin / stripes
    rough = np.clip(rough + (1.0 - ao_gray) * 0.16, 0.06, 0.85)
    out = np.ones((r.shape[0], r.shape[1], 4), dtype=np.float32)
    out[..., 0] = out[..., 1] = out[..., 2] = rough
    return out


def build_triplanar_ao_pbr_material(
    obj: bpy.types.Object, front_png: str, side_png: str, back_png: str,
    tex_prefix: str, size: int = 2048, asym_gloves: bool = False,
) -> bpy.types.Material:
    """Bake 3-view triplanar Albedo + Cycles warm AO + regional PBR Roughness into packed textures."""
    scene = bpy.context.scene
    prev_engine, prev_samples = scene.render.engine, getattr(scene.cycles, "samples", 16)

    f_img = load_and_dilate_view(front_png, f"_Src_{tex_prefix}_F", size=1024)
    s_img = load_and_dilate_view(side_png, f"_Src_{tex_prefix}_S", size=1024)
    b_img = load_and_dilate_view(back_png, f"_Src_{tex_prefix}_B", size=1024)
    tmp_mat = _build_triplanar_bake_material(obj, f_img, s_img, b_img, asym_gloves=asym_gloves)
    nt = tmp_mat.node_tree

    albedo_img = bpy.data.images.new(f"Tex_{tex_prefix}_Albedo", width=size, height=size, alpha=False)
    albedo_img.colorspace_settings.name = "sRGB"
    ao_img = bpy.data.images.new(f"Tex_{tex_prefix}_AO", width=size, height=size, alpha=False)
    ao_img.colorspace_settings.name = "Non-Color"

    target = nt.nodes.new("ShaderNodeTexImage")
    target.select = True
    nt.nodes.active = target
    obj.data.materials.clear()
    obj.data.materials.append(tmp_mat)

    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj

    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.use_denoising = False
    scene.render.bake.margin = 12
    scene.render.bake.use_clear = True

    scene.cycles.samples = 1
    target.image = albedo_img
    bpy.ops.object.bake(type="EMIT", margin=12)

    scene.cycles.samples = 16
    target.image = ao_img
    bpy.ops.object.bake(type="AO", margin=12)

    alb_px = np.empty(size * size * 4, dtype=np.float32)
    ao_px = np.empty(size * size * 4, dtype=np.float32)
    albedo_img.pixels.foreach_get(alb_px)
    ao_img.pixels.foreach_get(ao_px)
    alb = alb_px.reshape((size, size, 4))
    ao = np.clip(ao_px.reshape((size, size, 4))[..., 0], 0.0, 1.0)

    warm_shift = 1.0 - 0.14 * (1.0 - ao[..., None]) * np.array([0.0, 0.18, 0.34], dtype=np.float32)
    alb_final = np.ones((size, size, 4), dtype=np.float32)
    alb_final[..., :3] = np.clip(alb[..., :3] * (0.68 + 0.32 * ao[..., None]) * warm_shift, 0.0, 1.0)
    rough_arr = _synthesize_roughness_map(alb, ao)

    for img in (albedo_img, ao_img, f_img, s_img, b_img):
        if img.name in bpy.data.images: bpy.data.images.remove(img)
    if tmp_mat.name in bpy.data.materials: bpy.data.materials.remove(tmp_mat)

    final_alb = _create_packed_image(f"Tex_{tex_prefix}_Albedo", size, size, alb_final, colorspace="sRGB")
    final_rgh = _create_packed_image(f"Tex_{tex_prefix}_Rough", size, size, rough_arr, colorspace="Non-Color")

    mat_name = f"Mat_{tex_prefix}"
    if bpy.data.materials.get(mat_name): bpy.data.materials.remove(bpy.data.materials[mat_name])
    mat = bpy.data.materials.new(name=mat_name)
    mat.use_nodes = True
    mnt = mat.node_tree
    bsdf = mnt.nodes.get("Principled BSDF")
    tc = mnt.nodes.new("ShaderNodeTexImage"); tc.image = final_alb; tc.location = (-320, 180)
    tr = mnt.nodes.new("ShaderNodeTexImage"); tr.image = final_rgh; tr.location = (-320, -140)
    mnt.links.new(tc.outputs["Color"], bsdf.inputs["Base Color"])
    mnt.links.new(tr.outputs["Color"], bsdf.inputs["Roughness"])
    bsdf.inputs["Metallic"].default_value = 0.0
    if "Specular IOR Level" in bsdf.inputs: bsdf.inputs["Specular IOR Level"].default_value = 0.48
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = 0.14
        bsdf.inputs["Coat Roughness"].default_value = 0.24
    if "Sheen Weight" in bsdf.inputs: bsdf.inputs["Sheen Weight"].default_value = 0.22

    obj.data.materials.clear()
    obj.data.materials.append(mat)
    scene.render.engine = prev_engine
    if hasattr(scene, "cycles"): scene.cycles.samples = prev_samples
    return mat
