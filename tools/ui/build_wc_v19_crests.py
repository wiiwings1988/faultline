#!/usr/bin/env python3
"""
Bake the four Warcraft V19 die-cast metallic relief faction crests
(`assets/ui/v19/crest-wc-{human,orc,undead,nightelf}.webp`, 256x256 RGBA)
from `tools/ui/masters/wc_crest_*.jpg`, calibrated to the exact luminance
curve and 240px/256px bounding margin of `crest-{terran,zerg,protoss}.webp`.
"""
import os
import numpy as np
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../.."))
MASTERS = os.path.join(ROOT, "tools/ui/masters")
OUT_DIR = os.path.join(ROOT, "assets/ui/v19")

SOURCES = {
    "wc-human":    ("wc_crest_human.jpg",    82.0, 156.0),
    "wc-orc":      ("wc_crest_orc.jpg",      66.0, 132.0),
    "wc-undead":   ("wc_crest_undead.jpg",   74.0, 146.0),
    "wc-nightelf": ("wc_crest_nightelf.jpg", 78.0, 150.0),
}


def bake_crest(src_path: str, target_p50: float, target_p90: float) -> Image.Image:
    im = Image.open(src_path).convert("RGB")
    arr = np.asarray(im, dtype=np.float32)

    corners = np.concatenate([
        arr[:24, :24].reshape(-1, 3),
        arr[:24, -24:].reshape(-1, 3),
        arr[-24:, :24].reshape(-1, 3),
        arr[-24:, -24:].reshape(-1, 3),
    ], axis=0)
    bg = np.median(corners, axis=0)

    r, g, b = arr[..., 0], arr[..., 1], arr[..., 2]
    neutral_g = 0.56 * r + 0.44 * b
    bg_excess = float(bg[1] - (0.56 * bg[0] + 0.44 * bg[2]))
    excess = np.maximum(0.0, g - neutral_g)

    raw_a = 1.0 - excess / max(1.0, bg_excess - 8.0)
    alpha = np.clip((raw_a - 0.04) / 0.92, 0.0, 1.0)

    safe_a = np.maximum(alpha, 1e-3)
    rf = np.clip((r - (1.0 - alpha) * bg[0]) / safe_a, 0.0, 255.0)
    bf = np.clip((b - (1.0 - alpha) * bg[2]) / safe_a, 0.0, 255.0)
    gf_raw = np.clip((g - (1.0 - alpha) * bg[1]) / safe_a, 0.0, 255.0)
    gf_cap = np.where(alpha < 0.98, 0.56 * rf + 0.44 * bf, np.maximum(rf, bf))
    gf = np.minimum(gf_raw, gf_cap)
    rgb = np.stack([rf, gf, bf], axis=-1)

    solid = alpha > 0.75
    lum = 0.2126 * rgb[..., 0] + 0.7152 * rgb[..., 1] + 0.0722 * rgb[..., 2]
    cur_p50 = float(np.percentile(lum[solid], 50))
    cur_p90 = float(np.percentile(lum[solid], 90))
    scale = min(1.0, target_p90 / max(cur_p90, 1.0))
    rgb_n = np.clip(rgb / 255.0, 0.0, 1.0)
    mid_after_scale = (cur_p50 * scale) / 255.0
    gamma = np.clip(np.log(target_p50 / 255.0) / np.log(max(mid_after_scale, 1e-3)), 0.85, 1.35)
    rgb = np.clip(((rgb_n * scale) ** gamma) * 255.0, 0.0, 255.0)
    rgb[alpha <= 0.0] = 0.0

    ys, xs = np.where(alpha > 0.02)
    x0, x1 = int(xs.min()), int(xs.max()) + 1
    y0, y1 = int(ys.min()), int(ys.max()) + 1
    crop_rgb, crop_a = rgb[y0:y1, x0:x1], alpha[y0:y1, x0:x1]

    ch, cw = crop_a.shape
    s = 240.0 / max(cw, ch)
    nw, nh = max(1, int(round(cw * s))), max(1, int(round(ch * s)))

    pm = np.concatenate([crop_rgb * crop_a[..., None], crop_a[..., None] * 255.0], axis=-1)
    pm_u8 = np.clip(np.round(pm), 0, 255).astype(np.uint8)
    pm_resized = np.asarray(Image.fromarray(pm_u8, "RGBA").resize((nw, nh), Image.Resampling.LANCZOS), dtype=np.float32)

    ra = pm_resized[..., 3] / 255.0
    out_rgb = np.zeros((nh, nw, 3), dtype=np.float32)
    nz = ra > 1e-3
    out_rgb[nz] = np.clip(pm_resized[nz, :3] / ra[nz, None], 0.0, 255.0)

    canvas = np.zeros((256, 256, 4), dtype=np.uint8)
    ox, oy = (256 - nw) // 2, (256 - nh) // 2
    canvas[oy:oy + nh, ox:ox + nw, :3] = np.round(out_rgb).astype(np.uint8)
    canvas[oy:oy + nh, ox:ox + nw, 3] = np.round(ra * 255.0).astype(np.uint8)
    return Image.fromarray(canvas, "RGBA")


def main() -> None:
    for key, (fname, p50, p90) in SOURCES.items():
        out = bake_crest(os.path.join(MASTERS, fname), p50, p90)
        dest = os.path.join(OUT_DIR, f"crest-{key}.webp")
        out.save(dest, "WEBP", quality=92, method=6)
        print(f"Baked {dest} ({os.path.getsize(dest) / 1024:.1f} KB)")


if __name__ == "__main__":
    main()
