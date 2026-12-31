"""Procedural & numpy-painted textures for the Warrior Bee model."""

import bpy
import numpy as np


def _create_image(name: str, width: int, height: int, rgba: np.ndarray) -> bpy.types.Image:
    """Create or replace a Blender image from an (H, W, 4) float32 array in [0, 1]."""
    old = bpy.data.images.get(name)
    if old is not None:
        bpy.data.images.remove(old)
    img = bpy.data.images.new(name=name, width=width, height=height, alpha=True)
    # Blender stores pixels bottom-to-top, flat RGBA float32
    pixels = np.ascontiguousarray(np.clip(rgba, 0.0, 1.0), dtype=np.float32).ravel()
    img.pixels.foreach_set(pixels)
    img.pack()
    return img


def _srgb_to_linear(c: np.ndarray) -> np.ndarray:
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def _hex(h: str) -> np.ndarray:
    h = h.lstrip("#")
    return np.array([int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)], dtype=np.float32)


def make_face_texture() -> bpy.types.Image:
    """Warm golden yellow face gradient with subtle amber cheek/chin shading."""
    w, h = 512, 512
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    u = x / (w - 1)
    v = y / (h - 1)

    top_col = _hex("#FFD43B")
    mid_col = _hex("#FFBC22")
    bot_col = _hex("#E08A12")

    # Vertical golden gradient (v=0 bottom chin, v=1 top crown)
    t_low = np.clip(v / 0.45, 0.0, 1.0)[..., None]
    t_high = np.clip((v - 0.45) / 0.55, 0.0, 1.0)[..., None]
    col = bot_col * (1.0 - t_low) + mid_col * t_low
    col = col * (1.0 - t_high) + top_col * t_high

    # Subtle warm rosy-amber cheek blush
    cheek_r = np.exp(-(((u - 0.36) ** 2) / 0.008 + ((v - 0.43) ** 2) / 0.008))
    cheek_l = np.exp(-(((u - 0.64) ** 2) / 0.008 + ((v - 0.43) ** 2) / 0.008))
    blush = np.clip(cheek_r + cheek_l, 0.0, 1.0)[..., None] * 0.25
    col = col * (1.0 - blush) + _hex("#F27C1A") * blush

    rgba = np.ones((h, w, 4), dtype=np.float32)
    rgba[..., :3] = col
    return _create_image("Tex_BeeFace_Color", w, h, rgba)


def make_abdomen_stripes_texture() -> bpy.types.Image:
    """Alternating golden yellow and espresso-brown fuzzy bee stripes along V."""
    w, h = 512, 512
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    u = x / (w - 1)
    v = y / (h - 1)

    # Organic fur wave along stripe boundaries
    wave = (
        0.012 * np.sin(u * 2.0 * np.pi * 18.0)
        + 0.006 * np.sin(u * 2.0 * np.pi * 43.0 + 1.3)
        + 0.004 * np.cos(u * 2.0 * np.pi * 71.0)
    )
    vw = v + wave

    yellow_hi = _hex("#FFD438")
    yellow_lo = _hex("#EAA018")
    brown_dk = _hex("#341709")
    brown_hi = _hex("#5A2C12")

    # 3 distinct dark brown bands along the abdomen (v=0 tip/stinger, v=1 chest)
    s1 = 1.0 - np.clip((vw - 0.16) / 0.035, 0.0, 1.0)  # dark tail tip
    s2 = np.clip((vw - 0.34) / 0.03, 0.0, 1.0) * (1.0 - np.clip((vw - 0.52) / 0.03, 0.0, 1.0))
    s3 = np.clip((vw - 0.68) / 0.03, 0.0, 1.0) * (1.0 - np.clip((vw - 0.85) / 0.03, 0.0, 1.0))
    dark_mask = np.clip(s1 + s2 + s3, 0.0, 1.0)[..., None]

    # Subtle fur fiber micro-variation
    fiber = 0.5 + 0.5 * np.sin(u * 2.0 * np.pi * 90.0 + v * 12.0)
    y_col = yellow_lo * (1.0 - 0.6 * fiber[..., None]) + yellow_hi * (0.6 * fiber[..., None])
    b_col = brown_dk * (1.0 - 0.35 * fiber[..., None]) + brown_hi * (0.35 * fiber[..., None])

    col = y_col * (1.0 - dark_mask) + b_col * dark_mask
    rgba = np.ones((h, w, 4), dtype=np.float32)
    rgba[..., :3] = col
    return _create_image("Tex_BeeBody_Stripes", w, h, rgba)


def _dist_to_segment(px, py, x1, y1, x2, y2):
    dx, dy = x2 - x1, y2 - y1
    l2 = dx * dx + dy * dy + 1e-8
    t = np.clip(((px - x1) * dx + (py - y1) * dy) / l2, 0.0, 1.0)
    proj_x = x1 + t * dx
    proj_y = y1 + t * dy
    return np.hypot(px - proj_x, py - proj_y)


def make_wing_texture() -> bpy.types.Image:
    """Translucent icy-blue cartoon bee wing with crisp organic vein network."""
    w, h = 1024, 512
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    u = x / (w - 1)  # 0 = wing root, 1 = wing tip
    v = y / (h - 1)  # 0 = trailing edge, 1 = leading edge

    # Base pale ice-blue membrane with soft radial/edge tint
    center_col = _hex("#F2FAFD")
    edge_col = _hex("#8BC4DE")
    rim_col = _hex("#4A7D96")
    vein_col = _hex("#6296B0")

    edge_t = np.clip(np.abs(v - 0.52) * 1.9 + np.clip(u - 0.65, 0.0, 1.0) * 0.9, 0.0, 1.0)[..., None]
    col = center_col * (1.0 - edge_t * 0.65) + edge_col * (edge_t * 0.65)

    # Organic branching wing veins (defined in UV space)
    veins = [
        (0.02, 0.52, 0.42, 0.68, 0.011),
        (0.42, 0.68, 0.78, 0.74, 0.008),
        (0.78, 0.74, 0.95, 0.62, 0.006),
        (0.02, 0.48, 0.36, 0.45, 0.010),
        (0.36, 0.45, 0.68, 0.52, 0.008),
        (0.68, 0.52, 0.93, 0.48, 0.006),
        (0.36, 0.45, 0.58, 0.28, 0.007),
        (0.58, 0.28, 0.85, 0.24, 0.006),
        (0.42, 0.68, 0.55, 0.50, 0.007),
        (0.68, 0.52, 0.76, 0.72, 0.006),
        (0.58, 0.28, 0.70, 0.50, 0.006),
        (0.22, 0.55, 0.35, 0.82, 0.007),
        (0.55, 0.70, 0.66, 0.88, 0.006),
    ]
    vein_mask = np.zeros((h, w), dtype=np.float32)
    for x1, y1, x2, y2, thickness in veins:
        d = _dist_to_segment(u, v, x1, y1, x2, y2)
        m = np.clip(1.0 - (d - thickness * 0.5) / (thickness * 0.7), 0.0, 1.0)
        vein_mask = np.maximum(vein_mask, m)

    # Outer border contour darkening near v=0, v=1, u=1
    border = np.clip(1.0 - np.minimum(np.minimum(v, 1.0 - v), 1.0 - u) / 0.045, 0.0, 1.0)

    vm = vein_mask[..., None]
    bm = border[..., None]
    col = col * (1.0 - vm * 0.85) + vein_col * (vm * 0.85)
    col = col * (1.0 - bm * 0.85) + rim_col * (bm * 0.85)

    # Alpha: semi-transparent membrane (0.52), opaque veins (0.92), crisp rim (0.95)
    alpha = 0.50 + 0.14 * edge_t[..., 0]
    alpha = np.maximum(alpha, vein_mask * 0.90)
    alpha = np.maximum(alpha, border * 0.95)

    rgba = np.zeros((h, w, 4), dtype=np.float32)
    rgba[..., :3] = col
    rgba[..., 3] = np.clip(alpha, 0.0, 1.0)
    return _create_image("Tex_Wing_Veins", w, h, rgba)


def make_goggle_lens_texture() -> bpy.types.Image:
    """Sky-blue aviator goggle glass with diagonal white cartoon reflections."""
    w, h = 512, 512
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    u = x / (w - 1)
    v = y / (h - 1)

    top_blue = _hex("#A8E6F7")
    mid_blue = _hex("#6EC2DF")
    bot_blue = _hex("#3B89AD")

    t = np.clip(v, 0.0, 1.0)[..., None]
    col = bot_blue * (1.0 - t) + top_blue * t
    # Radial darken at lens edge
    r = np.hypot(u - 0.5, v - 0.5)
    vig = np.clip((r - 0.25) / 0.28, 0.0, 1.0)[..., None]
    col = col * (1.0 - 0.35 * vig) + mid_blue * (0.15 * vig)

    # Two crisp diagonal reflection bands (matching reference goggles!)
    diag = u * 0.72 + v * 0.68
    streak1 = np.clip(1.0 - np.abs(diag - 0.62) / 0.055, 0.0, 1.0)
    streak2 = np.clip(1.0 - np.abs(diag - 0.78) / 0.028, 0.0, 1.0)
    glint = np.clip(streak1 * 0.85 + streak2 * 0.65, 0.0, 1.0)[..., None]
    col = col * (1.0 - glint) + np.array([1.0, 1.0, 1.0], dtype=np.float32) * glint

    rgba = np.ones((h, w, 4), dtype=np.float32)
    rgba[..., :3] = col
    return _create_image("Tex_Goggle_Lens", w, h, rgba)


def make_wood_texture() -> bpy.types.Image:
    """Warm honey-brown wood grain texture for the honey dipper staff."""
    w, h = 512, 512
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    u = x / (w - 1)
    v = y / (h - 1)

    grain = (
        0.5
        + 0.30 * np.sin(u * 2.0 * np.pi * 12.0 + 0.8 * np.sin(v * 2.0 * np.pi * 2.0))
        + 0.15 * np.sin(u * 2.0 * np.pi * 29.0 + v * 5.0)
        + 0.05 * np.cos(u * 2.0 * np.pi * 63.0)
    )
    grain = np.clip(grain, 0.0, 1.0)[..., None]
    wood_lt = _hex("#B87034")
    wood_dk = _hex("#6B3A16")
    col = wood_dk * (1.0 - grain) + wood_lt * grain

    rgba = np.ones((h, w, 4), dtype=np.float32)
    rgba[..., :3] = col
    return _create_image("Tex_Wood_Dipper", w, h, rgba)


def build_all_textures() -> dict:
    return {
        "face": make_face_texture(),
        "stripes": make_abdomen_stripes_texture(),
        "wing": make_wing_texture(),
        "goggle": make_goggle_lens_texture(),
        "wood": make_wood_texture(),
    }
