#!/usr/bin/env python3
"""Split 3-view orthographic turnaround sheets (Front | Side | Back) into isolated 1024x1024 RGBA PNGs.

Usage:
  python blender/prepare_turnaround_views.py \
    --warrior-sheet <path> --brawler-sheet <path> --out-dir <dir>
"""

from __future__ import annotations

import argparse
from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image


def _remove_bg_to_rgba(img: Image.Image) -> Image.Image:
    """Remove solid white/near-white background via rembg (with white-threshold fallback)."""
    try:
        from rembg import remove  # type: ignore

        out = remove(img.convert("RGBA"))
    except Exception:
        arr = np.asarray(img.convert("RGBA")).copy()
        rgb = arr[..., :3].astype(np.int16)
        is_bg = (rgb[..., 0] > 238) & (rgb[..., 1] > 238) & (rgb[..., 2] > 238)
        arr[is_bg, 3] = 0
        out = Image.fromarray(arr, mode="RGBA")

    arr = np.asarray(out).copy()
    arr[arr[..., 3] < 20, 3] = 0
    return Image.fromarray(arr, mode="RGBA")


def _keep_largest_component(rgba: np.ndarray) -> np.ndarray:
    """Keep only the largest connected foreground component (drops stray specks/lines)."""
    h, w = rgba.shape[:2]
    fg = rgba[..., 3] > 24
    fg_s = fg[::2, ::2]
    sh, sw = fg_s.shape
    visited = np.zeros_like(fg_s, dtype=bool)
    best: list[tuple[int, int]] = []

    for y in range(sh):
        for x in range(sw):
            if fg_s[y, x] and not visited[y, x]:
                comp: list[tuple[int, int]] = []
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
                if len(comp) > len(best):
                    best = comp

    if not best:
        return rgba

    keep_s = np.zeros_like(fg_s, dtype=bool)
    for cy, cx in best:
        keep_s[cy, cx] = True
    keep = np.repeat(np.repeat(keep_s, 2, axis=0), 2, axis=1)[:h, :w]
    for _ in range(3):
        dil = keep.copy()
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            dil |= np.roll(np.roll(keep, dy, axis=0), dx, axis=1)
        keep = dil

    out = rgba.copy()
    out[~keep, 3] = 0
    return out


def _find_three_spans(fg_mask: np.ndarray) -> list[tuple[int, int]]:
    """Find 3 horizontal character spans separated by whitespace valleys."""
    col_counts = fg_mask.sum(axis=0)
    w = len(col_counts)
    threshold = max(3, int(fg_mask.shape[0] * 0.012))
    active = col_counts > threshold

    spans: list[tuple[int, int]] = []
    in_run = False
    start = 0
    for x in range(w):
        if active[x] and not in_run:
            start = x
            in_run = True
        elif not active[x] and in_run:
            if x - start > int(w * 0.06):
                spans.append((start, x))
            in_run = False
    if in_run and w - start > int(w * 0.06):
        spans.append((start, w))

    if len(spans) == 3:
        return spans

    # Fallback: merge adjacent narrow runs if > 3 (e.g. gap between antenna & body), or valley-split
    if len(spans) > 3:
        merged = sorted(spans, key=lambda s: s[1] - s[0], reverse=True)[:3]
        return sorted(merged, key=lambda s: s[0])

    # Valley split around 1/3 and 2/3 width
    lo1, hi1 = int(w * 0.24), int(w * 0.44)
    lo2, hi2 = int(w * 0.56), int(w * 0.76)
    s1 = lo1 + int(np.argmin(col_counts[lo1:hi1]))
    s2 = lo2 + int(np.argmin(col_counts[lo2:hi2]))
    return [(0, s1), (s1, s2), (s2, w)]


def _center_on_square_rgba(rgba: np.ndarray, size: int = 1024, pad_ratio: float = 0.08) -> Image.Image:
    ys, xs = np.where(rgba[..., 3] > 20)
    if not len(xs):
        return Image.new("RGBA", (size, size), (0, 0, 0, 0))
    crop = Image.fromarray(rgba[int(ys.min()):int(ys.max()) + 1, int(xs.min()):int(xs.max()) + 1], mode="RGBA")
    cw, ch = crop.size
    inner = int(size * (1.0 - 2.0 * pad_ratio))
    scale = inner / float(max(cw, ch))
    nw, nh = max(1, int(round(cw * scale))), max(1, int(round(ch * scale)))
    resized = crop.resize((nw, nh), Image.Resampling.LANCZOS)
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    canvas.paste(resized, ((size - nw) // 2, (size - nh) // 2), resized)
    return canvas


def split_sheet(sheet_path: Path, prefix: str, out_dir: Path, size: int = 1024) -> None:
    print(f"[INFO] Processing {prefix} sheet: {sheet_path}")
    img = Image.open(sheet_path).convert("RGB")
    arr_rgb = np.asarray(img)
    non_white = (arr_rgb[..., 0] < 244) | (arr_rgb[..., 1] < 244) | (arr_rgb[..., 2] < 244)
    spans = _find_three_spans(non_white)
    print(f"[INFO] Detected {prefix} spans: {spans} (width={img.width})")

    pad_x = max(8, int(img.width * 0.012))
    views = ("front", "side", "back")
    for view_name, (x0, x1) in zip(views, spans):
        cx0 = max(0, x0 - pad_x)
        cx1 = min(img.width, x1 + pad_x)
        view_crop = img.crop((cx0, 0, cx1, img.height))
        rgba = _remove_bg_to_rgba(view_crop)
        cleaned = _keep_largest_component(np.asarray(rgba))
        final_img = _center_on_square_rgba(cleaned, size=size, pad_ratio=0.08)
        out_path = out_dir / f"{prefix}_{view_name}.png"
        final_img.save(out_path, format="PNG")
        print(f"[OK] Saved {out_path} ({final_img.size[0]}x{final_img.size[1]})")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--warrior-sheet", type=Path)
    parser.add_argument("--brawler-sheet", type=Path)
    parser.add_argument("--out-dir", type=Path, required=True)
    parser.add_argument("--size", type=int, default=1024)
    args = parser.parse_args()

    args.out_dir.mkdir(parents=True, exist_ok=True)
    if args.warrior_sheet:
        split_sheet(args.warrior_sheet, "warrior", args.out_dir, size=args.size)
    if args.brawler_sheet:
        split_sheet(args.brawler_sheet, "brawler", args.out_dir, size=args.size)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
