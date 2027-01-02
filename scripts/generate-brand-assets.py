"""Generate cohesive HoneyClash composite logo, PWA icons, favicons, OG banner, and store/portal artwork."""

import os
import math
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOGO_DIR = os.path.join(ROOT, "docs", "logo")
PUBLIC_BRAND = os.path.join(ROOT, "public", "assets", "brand")
PUBLIC_ICONS = os.path.join(ROOT, "public", "icons")
STORE_DIR = os.path.join(ROOT, "store-assets")

for d in (PUBLIC_BRAND, PUBLIC_ICONS, STORE_DIR):
    os.makedirs(d, exist_ok=True)


def load_rgba(name: str) -> Image.Image:
    p = os.path.join(LOGO_DIR, name)
    img = Image.open(p).convert("RGBA")
    bbox = img.getbbox()
    return img.crop(bbox) if bbox else img


def fit_width(img: Image.Image, w: int) -> Image.Image:
    h = max(1, int(img.height * (w / img.width)))
    return img.resize((w, h), Image.Resampling.LANCZOS)


def make_sunlit_bg(w: int, h: int, opaque: bool = True) -> Image.Image:
    img = Image.new("RGBA", (w, h), (255, 224, 102, 255))
    draw = ImageDraw.Draw(img)
    # Warm sunlit sky-to-honey gradient
    for y in range(h):
        t = y / max(1, h - 1)
        if t < 0.55:
            k = t / 0.55
            r = int(56 + (135 - 56) * k)
            g = int(172 + (226 - 172) * k)
            b = int(255 + (255 - 255) * k)
        else:
            k = (t - 0.55) / 0.45
            r = int(135 + (255 - 135) * k)
            g = int(226 + (214 - 226) * k)
            b = int(255 + (88 - 255) * k)
        draw.line([(0, y), (w, y)], fill=(r, g, b, 255))

    # Subtle glowing sunburst rays from center
    cx, cy = w // 2, int(h * 0.48)
    max_r = int(math.hypot(w, h) * 0.72)
    ray_layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    rd = ImageDraw.Draw(ray_layer)
    for i in range(18):
        a0 = (i / 18) * math.pi * 2
        a1 = a0 + math.pi / 18
        pts = [(cx, cy), (cx + math.cos(a0) * max_r, cy + math.sin(a0) * max_r),
               (cx + math.cos(a1) * max_r, cy + math.sin(a1) * max_r)]
        rd.polygon(pts, fill=(255, 248, 195, 42))
    img = Image.alpha_composite(img, ray_layer)

    # Subtle honeycomb hexagons floating near corners
    hx_layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    hd = ImageDraw.Draw(hx_layer)
    r_hex = max(18, int(min(w, h) * 0.065))
    for rx, ry in [(0.12, 0.2), (0.88, 0.22), (0.14, 0.8), (0.86, 0.78), (0.5, 0.12)]:
        px, py = w * rx, h * ry
        pts = [(px + math.cos(k * math.pi / 3) * r_hex, py + math.sin(k * math.pi / 3) * r_hex) for k in range(6)]
        hd.polygon(pts, outline=(255, 215, 70, 95), width=max(2, r_hex // 12))
    img = Image.alpha_composite(img, hx_layer)
    return img.convert("RGB").convert("RGBA") if opaque else img


def build_composite_logo() -> Image.Image:
    """Build crisp 1024x900 transparent composite logo matching the parallax intro layout."""
    cw, ch = 1024, 900
    canvas = Image.new("RGBA", (cw, ch), (0, 0, 0, 0))

    bg = fit_width(load_rgba("honey-clash-bg.png"), 880)
    bl = fit_width(load_rgba("left-bee.png"), 385)
    br = fit_width(load_rgba("right-bee.png"), 375)
    title = fit_width(load_rgba("honey-clash-font-type.png"), 645)
    online = fit_width(load_rgba("online.png"), 420)

    def paste_centered(img, cx, cy, shadow=False):
        x, y = int(cx - img.width / 2), int(cy - img.height / 2)
        if shadow:
            sh = Image.new("RGBA", img.size, (52, 22, 2, 130))
            sh.putalpha(img.split()[3].point(lambda a: int(a * 0.42)))
            sh = sh.filter(ImageFilter.GaussianBlur(12))
            canvas.alpha_composite(sh, (x, y + 12))
        canvas.alpha_composite(img, (x, y))

    paste_centered(bg, cw * 0.5, ch * 0.48, shadow=True)
    paste_centered(bl, cw * 0.30, ch * 0.30, shadow=True)
    paste_centered(br, cw * 0.69, ch * 0.27, shadow=True)
    paste_centered(title, cw * 0.50, ch * 0.55, shadow=True)
    paste_centered(online, cw * 0.50, ch * 0.78, shadow=True)
    return canvas


def place_banner(w: int, h: int, logo: Image.Image, scale_h: float, out_path: str, rgb: bool = True):
    bg = make_sunlit_bg(w, h, opaque=True)
    target_h = int(min(h * scale_h, w * 0.78))
    lg = logo.copy()
    lg.thumbnail((int(w * 0.9), target_h), Image.Resampling.LANCZOS)
    bg.alpha_composite(lg, ((w - lg.width) // 2, (h - lg.height) // 2))
    out = bg.convert("RGB") if rgb else bg
    out.save(out_path, optimize=True)


def main():
    print("Building composite logo...")
    logo = build_composite_logo()
    logo.save(os.path.join(PUBLIC_BRAND, "logo-composite.png"), optimize=True)
    logo.save(os.path.join(PUBLIC_BRAND, "logo-composite.webp"), "WEBP", quality=92)

    # App Icons (1024 opaque for Apple App Store, 512, 192, maskable, apple-touch, favicon)
    icon_1024 = make_sunlit_bg(1024, 1024, opaque=True)
    lg_full = logo.copy()
    lg_full.thumbnail((940, 940), Image.Resampling.LANCZOS)
    icon_1024.alpha_composite(lg_full, ((1024 - lg_full.width) // 2, (1024 - lg_full.height) // 2))
    icon_1024_rgb = icon_1024.convert("RGB")
    icon_1024_rgb.save(os.path.join(PUBLIC_ICONS, "icon-1024.png"), optimize=True)
    icon_1024_rgb.resize((512, 512), Image.Resampling.LANCZOS).save(os.path.join(PUBLIC_ICONS, "icon-512.png"), optimize=True)
    icon_1024_rgb.resize((192, 192), Image.Resampling.LANCZOS).save(os.path.join(PUBLIC_ICONS, "icon-192.png"), optimize=True)
    icon_1024_rgb.resize((180, 180), Image.Resampling.LANCZOS).save(os.path.join(PUBLIC_ICONS, "apple-touch-icon.png"), optimize=True)
    icon_1024_rgb.resize((32, 32), Image.Resampling.LANCZOS).save(os.path.join(PUBLIC_ICONS, "favicon-32x32.png"), optimize=True)
    icon_1024_rgb.resize((64, 64), Image.Resampling.LANCZOS).save(os.path.join(ROOT, "public", "favicon.ico"), format="ICO", sizes=[(16, 16), (32, 32), (48, 48), (64, 64)])

    # Maskable icon (extra safe-zone padding so Android adaptive masks never clip!)
    mask_1024 = make_sunlit_bg(1024, 1024, opaque=True)
    lg_mask = logo.copy()
    lg_mask.thumbnail((720, 720), Image.Resampling.LANCZOS)
    mask_1024.alpha_composite(lg_mask, ((1024 - lg_mask.width) // 2, (1024 - lg_mask.height) // 2))
    mask_1024.convert("RGB").resize((512, 512), Image.Resampling.LANCZOS).save(os.path.join(PUBLIC_ICONS, "maskable-icon-512.png"), optimize=True)

    # OG Banner & Store / Portal artwork
    place_banner(1200, 630, logo, 0.90, os.path.join(PUBLIC_BRAND, "og-banner-1200x630.png"))
    place_banner(1024, 500, logo, 0.88, os.path.join(STORE_DIR, "feature-graphic-1024x500.png"))
    place_banner(1920, 1080, logo, 0.84, os.path.join(STORE_DIR, "ms-store-hero-1920x1080.png"))
    place_banner(720, 1080, logo, 0.62, os.path.join(STORE_DIR, "ms-store-poster-720x1080.png"))
    place_banner(630, 500, logo, 0.88, os.path.join(STORE_DIR, "portal-cover-630x500.png"))
    place_banner(1280, 720, logo, 0.86, os.path.join(STORE_DIR, "portal-banner-1280x720.png"))
    place_banner(512, 512, logo, 0.90, os.path.join(STORE_DIR, "portal-thumb-512x512.png"))
    place_banner(512, 384, logo, 0.88, os.path.join(STORE_DIR, "portal-thumb-512x384.png"))
    print("All brand, PWA, OG, and store/portal graphics generated!")


if __name__ == "__main__":
    main()
