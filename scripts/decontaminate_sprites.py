"""Decontaminate white/grey cutout alpha-fringe halos on ultimate PNG sprites.

For every `public/assets/ultimate/sprites/*_alpha.png`:
  1. Zero RGB where alpha == 0.
  2. Detect pixels within 2px of transparent exterior (alpha < 40) that have low
     saturation (max-min < 24) and high brightness (> 175); attenuate their alpha
     (alpha *= 0.35) to remove 1-2px studio cutout sticker outlines.
  3. Dilate RGB from valid opaque interior pixels (alpha >= 215) outward over 6
     passes (3x3 neighborhood average) and assign decontaminated RGB to all
     pixels with alpha < 215 (preserving alpha). This eliminates white mipmap
     fringing in Three.js alphaTest shaders.
"""
from __future__ import annotations

import glob
import os
import numpy as np
from PIL import Image


def dilate_bool(mask: np.ndarray, radius: int = 2) -> np.ndarray:
    """Fast pure-NumPy 2D binary dilation using slice shifting."""
    out = mask.copy()
    h, w = mask.shape
    for _ in range(radius):
        cur = out.copy()
        if h > 1:
            out[1:, :] |= cur[:-1, :]
            out[:-1, :] |= cur[1:, :]
        if w > 1:
            out[:, 1:] |= cur[:, :-1]
            out[:, :-1] |= cur[:, 1:]
        if h > 1 and w > 1:
            out[1:, 1:] |= cur[:-1, :-1]
            out[1:, :-1] |= cur[:-1, 1:]
            out[:-1, 1:] |= cur[1:, :-1]
            out[:-1, :-1] |= cur[1:, 1:]
    return out


def bleed_rgb_outward(rgb: np.ndarray, valid: np.ndarray, passes: int = 6) -> np.ndarray:
    """Iteratively bleed valid foreground RGB into invalid border/transparent pixels."""
    out = rgb.astype(np.float32).copy()
    known = valid.copy()
    h, w = known.shape

    for _ in range(passes):
        unknown = ~known
        if not np.any(unknown):
            break

        acc = np.zeros_like(out, dtype=np.float32)
        cnt = np.zeros((h, w), dtype=np.float32)

        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                if dy == 0 and dx == 0:
                    continue
                sy0 = max(0, -dy)
                sy1 = h - max(0, dy)
                sx0 = max(0, -dx)
                sx1 = w - max(0, dx)
                ty0 = max(0, dy)
                ty1 = h - max(0, -dy)
                tx0 = max(0, dx)
                tx1 = w - max(0, -dx)

                m = known[sy0:sy1, sx0:sx1].astype(np.float32)
                acc[ty0:ty1, tx0:tx1, :] += out[sy0:sy1, sx0:sx1, :] * m[:, :, None]
                cnt[ty0:ty1, tx0:tx1] += m

        fill = unknown & (cnt > 0)
        if not np.any(fill):
            break
        out[fill] = acc[fill] / cnt[fill, None]
        known[fill] = True

    return np.clip(np.round(out), 0, 255).astype(np.uint8)


def process_sprite(path: str) -> tuple[list[float], list[float], int]:
    im = Image.open(path).convert("RGBA")
    arr = np.array(im, dtype=np.uint8)
    rgb = arr[:, :, :3].copy()
    alpha = arr[:, :, 3].copy()

    edge_before = (alpha > 80) & (alpha < 245)
    before_rgb = [round(float(x), 1) for x in (rgb[edge_before].mean(axis=0) if edge_before.any() else [0, 0, 0])]

    # 1. Zero RGB where alpha == 0
    rgb[alpha == 0] = 0

    # 2. Shave low-saturation bright cutout sticker outline within 2px of exterior
    exterior = alpha < 40
    near_exterior = dilate_bool(exterior, radius=2) & (alpha > 0)
    max_c = rgb.max(axis=2).astype(np.int16)
    min_c = rgb.min(axis=2).astype(np.int16)
    sat = max_c - min_c
    lum = (rgb[:, :, 0].astype(np.float32) * 0.299 +
           rgb[:, :, 1].astype(np.float32) * 0.587 +
           rgb[:, :, 2].astype(np.float32) * 0.114)
    halo_mask = near_exterior & (sat < 24) & (lum > 175)
    shaved_count = int(halo_mask.sum())
    alpha[halo_mask] = (alpha[halo_mask].astype(np.float32) * 0.35).astype(np.uint8)

    # 3. Bleed clean interior RGB (alpha >= 215) outward over 6 passes
    valid = alpha >= 215
    bled_rgb = bleed_rgb_outward(rgb, valid, passes=6)
    replace_mask = alpha < 215
    rgb[replace_mask] = bled_rgb[replace_mask]

    out_arr = np.dstack([rgb, alpha])
    Image.fromarray(out_arr, mode="RGBA").save(path, format="PNG", optimize=True)

    edge_after = (alpha > 80) & (alpha < 245)
    after_rgb = [round(float(x), 1) for x in (rgb[edge_after].mean(axis=0) if edge_after.any() else [0, 0, 0])]
    return before_rgb, after_rgb, shaved_count


def main() -> None:
    pattern = os.path.join("public", "assets", "ultimate", "sprites", "*_alpha.png")
    paths = sorted(glob.glob(pattern))
    if not paths:
        raise SystemExit(f"No sprites matched {pattern}")

    for p in paths:
        before, after, shaved = process_sprite(p)
        print(f"CLEANED {os.path.basename(p)}: edge_rgb {before} -> {after} (shaved={shaved}px)")


if __name__ == "__main__":
    main()
