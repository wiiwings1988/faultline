#!/usr/bin/env python3
"""
Bake the 3 V19 racial crests (`Terran`, `Zerg`, `Protoss`) into a single
768x256 lossless RGB WebP atlas (`assets/environment/banners/01/emblems.webp`)
for 3D wind-blown battlefield banners (`src/presentation/stage/environment/racial-banners.mjs`).

Channel encoding (opaque RGB, A=255 to avoid Canvas 2D premultiplied-alpha loss):
  R: Normalized 3D relief luminance ([p08..p94] mapped to 0.18..1.0 with gamma 0.85)
  G: 4.5px Euclidean-dilated outer shadow halo (separates crest cleanly from blue/red cloth)
  B: Crisp anti-aliased crest silhouette mask
"""

from pathlib import Path
import math
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[3]
SOURCES = [
    ROOT / "assets/ui/v19/crest-terran.webp",
    ROOT / "assets/ui/v19/crest-zerg.webp",
    ROOT / "assets/ui/v19/crest-protoss.webp",
]
OUT_PATH = ROOT / "assets/environment/banners/01/emblems.webp"

CELL = 256
PAD = 20
BOX = CELL - PAD * 2
HALO_RADIUS = 5


def resize_rgba_unpremultiplied(img: Image.Image, target_w: int, target_h: int) -> np.ndarray:
    rgba = img.convert("RGBA")
    r, g, b, a = rgba.split()
    r_s = np.asarray(r.resize((target_w, target_h), Image.Resampling.LANCZOS), dtype=np.float32) / 255.0
    g_s = np.asarray(g.resize((target_w, target_h), Image.Resampling.LANCZOS), dtype=np.float32) / 255.0
    b_s = np.asarray(b.resize((target_w, target_h), Image.Resampling.LANCZOS), dtype=np.float32) / 255.0
    a_s = np.asarray(a.resize((target_w, target_h), Image.Resampling.LANCZOS), dtype=np.float32) / 255.0
    return np.stack([r_s, g_s, b_s, a_s], axis=-1)


def bake_cell(src_path: Path) -> np.ndarray:
    with Image.open(src_path) as im:
        iw, ih = im.size
        scale = min(BOX / max(1, iw), BOX / max(1, ih))
        dw = max(1, int(round(iw * scale)))
        dh = max(1, int(round(ih * scale)))
        scaled = resize_rgba_unpremultiplied(im, dw, dh)

    canvas = np.zeros((CELL, CELL, 4), dtype=np.float32)
    ox = (CELL - dw) // 2
    oy = (CELL - dh) // 2
    canvas[oy : oy + dh, ox : ox + dw] = scaled

    lum = 0.299 * canvas[..., 0] + 0.587 * canvas[..., 1] + 0.114 * canvas[..., 2]
    alpha = canvas[..., 3]

    opaque_samples = lum[alpha > 0.25]
    if opaque_samples.size > 16:
        lo = float(np.percentile(opaque_samples, 8.0))
        hi = float(np.percentile(opaque_samples, 94.0))
    else:
        lo, hi = 0.10, 0.85
    span = max(0.08, hi - lo)

    norm_relief = np.clip((lum - lo) / span, 0.0, 1.0)
    curved_relief = 0.18 + 0.82 * np.power(norm_relief, 0.85)

    max_neighbor = alpha.copy()
    padded = np.pad(alpha, HALO_RADIUS, mode="constant", constant_values=0.0)
    for dy in range(-HALO_RADIUS, HALO_RADIUS + 1):
        for dx in range(-HALO_RADIUS, HALO_RADIUS + 1):
            d2 = dx * dx + dy * dy
            if d2 == 0 or d2 > HALO_RADIUS * HALO_RADIUS:
                continue
            falloff = 1.0 - math.sqrt(d2) / (HALO_RADIUS + 0.75)
            shifted = padded[
                HALO_RADIUS + dy : HALO_RADIUS + dy + CELL,
                HALO_RADIUS + dx : HALO_RADIUS + dx + CELL,
            ] * falloff
            max_neighbor = np.maximum(max_neighbor, shifted)

    halo = np.clip((max_neighbor - alpha * 0.85) * 1.35, 0.0, 1.0)
    mask = np.clip(alpha * 1.08, 0.0, 1.0)

    out = np.zeros((CELL, CELL, 3), dtype=np.uint8)
    out[..., 0] = np.round(curved_relief * 255.0).astype(np.uint8)
    out[..., 1] = np.round(halo * 255.0).astype(np.uint8)
    out[..., 2] = np.round(mask * 255.0).astype(np.uint8)
    return out


def main() -> None:
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    cells = [bake_cell(p) for p in SOURCES]
    atlas = np.concatenate(cells, axis=1)
    img = Image.fromarray(atlas, mode="RGB")
    img.save(OUT_PATH, format="WEBP", lossless=True, quality=100, method=6)
    print(f"Wrote {OUT_PATH.relative_to(ROOT)} ({atlas.shape[1]}x{atlas.shape[0]}, {OUT_PATH.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
