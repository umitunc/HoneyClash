#!/usr/bin/env python3
"""Split 2-, 3-, or 4-column isolated white-background sheets into 1024x1024 RGBA PNGs.

Usage:
  python blender/subway_crop_sheets.py --sheet path.jpg --names front,back --out-dir dir
"""

from __future__ import annotations

import argparse
from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image


def _remove_bg_to_rgba(img: Image.Image) -> Image.Image:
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


def _find_n_spans(fg_mask: np.ndarray, n: int) -> list[tuple[int, int]]:
    col_counts = fg_mask.sum(axis=0)
    w = len(col_counts)
    threshold = max(3, int(fg_mask.shape[0] * 0.010))
    active = col_counts > threshold
    spans: list[tuple[int, int]] = []
    in_run, start = False, 0
    for x in range(w):
        if active[x] and not in_run:
            start, in_run = x, True
        elif not active[x] and in_run:
            if x - start > int(w * 0.05):
                spans.append((start, x))
            in_run = False
    if in_run and w - start > int(w * 0.05):
        spans.append((start, w))
    if len(spans) == n:
        return spans
    if len(spans) > n:
        top = sorted(spans, key=lambda s: s[1] - s[0], reverse=True)[:n]
        return sorted(top, key=lambda s: s[0])
    # Valley fallback splitting into n equal-ish buckets
    cuts = [0]
    for i in range(1, n):
        center = int(w * i / n)
        lo, hi = max(cuts[-1] + 20, center - int(w * 0.12)), min(w - 20, center + int(w * 0.12))
        cuts.append(lo + int(np.argmin(col_counts[lo:hi])))
    cuts.append(w)
    return [(cuts[i], cuts[i + 1]) for i in range(n)]


def _center_rgba(rgba: np.ndarray, size: int = 1024, pad_ratio: float = 0.08) -> Image.Image:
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


def split_sheet(sheet_path: Path, names: list[str], out_dir: Path, size: int = 1024, keep_holes: bool = False) -> None:
    print(f"[INFO] Splitting {sheet_path.name} -> {names}")
    img = Image.open(sheet_path).convert("RGB")
    arr = np.asarray(img)
    non_white = (arr[..., 0] < 244) | (arr[..., 1] < 244) | (arr[..., 2] < 244)
    spans = _find_n_spans(non_white, len(names))
    print(f"[INFO] Spans: {spans} (width={img.width})")
    pad_x = max(8, int(img.width * 0.012))
    out_dir.mkdir(parents=True, exist_ok=True)
    for name, (x0, x1) in zip(names, spans):
        crop = img.crop((max(0, x0 - pad_x), 0, min(img.width, x1 + pad_x), img.height))
        rgba = _remove_bg_to_rgba(crop)
        raw_arr = np.asarray(rgba).copy()
        if keep_holes:
            # Ensure bright white center hole inside hollow rings stays transparent
            rgb = raw_arr[..., :3].astype(np.int16)
            sat = rgb.max(axis=-1) - rgb.min(axis=-1)
            is_white = (rgb[..., 0] > 236) & (rgb[..., 1] > 236) & (rgb[..., 2] > 236) & (sat < 16)
            raw_arr[is_white, 3] = 0
        cleaned = _keep_largest_component(raw_arr)
        out_img = _center_rgba(cleaned, size=size, pad_ratio=0.08)
        out_path = out_dir / f"{name}.png"
        out_img.save(out_path, format="PNG")
        print(f"[OK] {out_path} ({out_img.size[0]}x{out_img.size[1]})")


def main() -> int:
    p = argparse.ArgumentParser()
    p.add_argument("--sheet", type=Path, required=True)
    p.add_argument("--names", required=True, help="Comma-separated output names")
    p.add_argument("--out-dir", type=Path, required=True)
    p.add_argument("--size", type=int, default=1024)
    p.add_argument("--keep-holes", action="store_true")
    args = p.parse_args()
    split_sheet(args.sheet, [s.strip() for s in args.names.split(",") if s.strip()], args.out_dir, args.size, args.keep_holes)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
