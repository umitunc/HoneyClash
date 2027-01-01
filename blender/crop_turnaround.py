"""Crop 100% isolated Front & Back views (largest connected RGBA component only, zero stray lines/text/props!)."""

from collections import deque
from pathlib import Path
import numpy as np
from PIL import Image

SRC = Path(r"C:\Users\umitu\.gemini\antigravity\brain\0d769ec9-da33-4f79-836f-45fc6ed76c63\.user_uploaded\media_1798762771503_125e6e4d.png")
OUT = Path(r"C:\Users\umitu\.gemini\antigravity\brain\0d769ec9-da33-4f79-836f-45fc6ed76c63\scratch\turnaround")
OUT.mkdir(parents=True, exist_ok=True)

img = Image.open(SRC).convert("RGBA")
W, H = img.size

boxes = {
    "p1_front": (0.015, 0.06, 0.275, 0.455),
    "p1_back":  (0.735, 0.06, 0.985, 0.455),
    "p2_front": (0.015, 0.56, 0.270, 0.955),
    "p2_back":  (0.735, 0.56, 0.985, 0.955),
}


def keep_largest_component(rgba: np.ndarray) -> np.ndarray:
    """Keep only the largest connected non-transparent subject (drops dashed lines, text, stray prop edges)."""
    h, w = rgba.shape[:2]
    # Also exclude pure-white/light-gray dashed lines even if alpha > 0
    r, g, b, a = rgba[..., 0], rgba[..., 1], rgba[..., 2], rgba[..., 3]
    is_dash = (np.abs(r.astype(int) - g.astype(int)) < 12) & (np.abs(g.astype(int) - b.astype(int)) < 12) & (r > 180)
    fg = (a > 40) & (~is_dash)

    # Downsample 2x for instant BFS labeling, then upsample mask
    fg_s = fg[::2, ::2]
    sh, sw = fg_s.shape
    visited = np.zeros_like(fg_s, dtype=bool)
    best_pixels = []
    for y in range(sh):
        for x in range(sw):
            if fg_s[y, x] and not visited[y, x]:
                comp = []
                q = deque([(y, x)])
                visited[y, x] = True
                while q:
                    cy, cx = q.popleft()
                    comp.append((cy, cx))
                    for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                        ny, nx = cy + dy, cx + dx
                        if 0 <= ny < sh and 0 <= nx < sw and fg_s[ny, nx] and not visited[ny, nx]:
                            visited[ny, nx] = True
                            q.append((ny, nx))
                if len(comp) > len(best_pixels):
                    best_pixels = comp

    keep_s = np.zeros_like(fg_s, dtype=bool)
    for cy, cx in best_pixels:
        keep_s[cy, cx] = True
    # Upsample & dilate 2px to preserve crisp anti-aliased outline
    keep = np.repeat(np.repeat(keep_s, 2, axis=0), 2, axis=1)[:h, :w]
    for _ in range(2):
        dil = keep.copy()
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            dil |= np.roll(np.roll(keep, dy, axis=0), dx, axis=1)
        keep = dil

    out = rgba.copy()
    out[~keep] = 0
    return out


for name, (x0, y0, x1, y1) in boxes.items():
    crop = img.crop((int(W * x0), int(H * y0), int(W * x1), int(H * y1)))
    cleaned = keep_largest_component(np.asarray(crop))
    ys, xs = np.where(cleaned[..., 3] > 20)
    pad = 16
    cy0, cy1 = max(0, int(ys.min()) - pad), min(cleaned.shape[0], int(ys.max()) + pad)
    cx0, cx1 = max(0, int(xs.min()) - pad), min(cleaned.shape[1], int(xs.max()) + pad)
    final_img = Image.fromarray(cleaned[cy0:cy1, cx0:cx1], mode="RGBA")
    p = OUT / f"{name}.png"
    final_img.save(p)
    print(f"Saved spotless {name}: {final_img.size}")
