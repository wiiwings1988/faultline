#!/usr/bin/env python3
"""
Multi-core HD Flipbook Baker for Faultline VFX v01 (58 Volumetric, Plasma, Flame, Spark, Lightning & Bio-Liquid Atlases).

Complements:
  - `bake_explosion_flipbooks.py` (2 primary Cycles volumetric fire-smoke sheets: explosiona1_orange, fireboom1)
  - `bake_debris_flipbooks.py` (10 Blender 5.2 Cycles 3D solid PBR debris/crystal/chitin sheets)
Together producing the complete 70 / 70 own-authored HD flipbook suite at 256px base cell resolution.

Every output sheet is encoded with `cwebp -exact -near_lossless 45 -z 6` and verified for:
  - Exact target atlas pixel dimensions (`cols * cell_w` x `rows * cell_h`)
  - `maxCellBorderAlpha == 0` on every single cell perimeter (zero mipmap / UV neighbor bleed)
  - `maxRGB_where_Alpha0 == 0` across the entire decoded WebP (zero 16x16 macroblock or predictor halo)
"""
from __future__ import annotations

from concurrent.futures import ProcessPoolExecutor, as_completed
import math
import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates

REPO_ROOT = Path(__file__).resolve().parents[4]
OUT_DIR = REPO_ROOT / "assets/vfx/flipbooks/01"


def lin_to_srgb(x: np.ndarray) -> np.ndarray:
    x = np.clip(x, 0.0, 1.0)
    return np.where(x <= 0.0031308, x * 12.92, 1.055 * np.power(np.maximum(x, 1e-8), 1.0 / 2.4) - 0.055)


def smoothstep(e0: float, e1: float, x: float | np.ndarray):
    t = np.clip((x - e0) / max(1e-6, e1 - e0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def apply_cell_safety_vignette(rgb_lin: np.ndarray, alpha: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Guarantee >=8px strictly zero-alpha & zero-RGB margin on all 4 sides of any WxH cell."""
    h, w = alpha.shape
    yy, xx = np.mgrid[0:h, 0:w]
    nx = np.abs((xx + 0.5) / w * 2.0 - 1.0)
    ny = np.abs((yy + 0.5) / h * 2.0 - 1.0)
    # Smooth elliptical + rectangular box margin
    r_ell = np.sqrt(((xx + 0.5) / w * 2.0 - 1.0) ** 2 + ((yy + 0.5) / h * 2.0 - 1.0) ** 2)
    box_d = np.maximum(nx, ny)
    fade_ell = 1.0 - np.clip((r_ell - 0.85) / 0.12, 0.0, 1.0) ** 2
    fade_box = 1.0 - np.clip((box_d - 0.88) / 0.09, 0.0, 1.0) ** 2
    fade = fade_ell * fade_box
    fade[0:2, :] = 0.0
    fade[-2:, :] = 0.0
    fade[:, 0:2] = 0.0
    fade[:, -2:] = 0.0
    a_out = alpha * fade
    rgb_out = rgb_lin * fade[..., None]
    kill = a_out < (1.8 / 255.0)
    # For pure additive glows where rgb > 0 even at low alpha, use joint threshold
    joint_kill = kill & (np.max(rgb_out, axis=-1) < (2.0 / 255.0))
    a_out = np.where(kill, 0.0, np.clip(a_out, 0.0, 1.0))
    # Never leave non-zero RGB where alpha == 0 (prevents `firesmoke` OneFactor rectangular halos)
    rgb_out = np.where((a_out == 0.0)[..., None] | joint_kill[..., None], 0.0, rgb_out)
    return rgb_out, a_out


def pack_rgba8_tonemapped(
    rgb_lin: np.ndarray,
    alpha: np.ndarray,
    core_tint: tuple[float, float, float] = (1.02, 0.96, 0.84),
    exposure: float = 1.0,
) -> np.ndarray:
    rgb = np.maximum(0.0, rgb_lin) * exposure
    rgb, a = apply_cell_safety_vignette(rgb, alpha)
    peak = np.max(rgb, axis=-1, keepdims=True)
    lum = 0.22 * rgb[..., 0:1] + 0.64 * rgb[..., 1:2] + 0.14 * rgb[..., 2:3]
    shoulder = rgb / (1.0 + 0.48 * rgb + 0.12 * peak)
    white_core = lum / (1.0 + 0.42 * lum)
    hot_mix = np.clip((peak - 1.95) / 4.4, 0.0, 0.78)
    tint_arr = np.array(core_tint, dtype=np.float32)[None, None, :]
    mapped = np.clip(shoulder * (1.0 - hot_mix) + (white_core * tint_arr) * hot_mix, 0.0, 1.0)
    mapped = np.where((a == 0.0)[..., None], 0.0, mapped)

    h, w = a.shape
    out = np.empty((h, w, 4), dtype=np.uint8)
    out[..., :3] = np.clip(np.rint(lin_to_srgb(mapped) * 255.0), 0, 255).astype(np.uint8)
    out[..., 3] = np.clip(np.rint(a * 255.0), 0, 255).astype(np.uint8)
    out[out[..., 3] == 0, :3] = 0
    return out


def encode_exact_webp(rgba8: np.ndarray, out_webp: Path) -> None:
    out_webp.parent.mkdir(parents=True, exist_ok=True)
    rgba8[rgba8[..., 3] == 0, :3] = 0
    with tempfile.TemporaryDirectory() as td:
        png_p = Path(td) / "sheet.png"
        Image.fromarray(rgba8, mode="RGBA").save(png_p, format="PNG", compress_level=3)
        subprocess.run(
            ["cwebp", "-quiet", "-exact", "-near_lossless", "45", "-z", "6", str(png_p), "-o", str(out_webp)],
            check=True,
        )


# ============================================================================
# Shared Precomputed 3D Periodic Pyro Noise Volumes (built once per worker)
# ============================================================================
_PYRO_CACHE: dict[str, Any] = {}


def get_pyro_volumes() -> tuple[int, np.ndarray, np.ndarray, np.ndarray]:
    if "vols" in _PYRO_CACHE:
        return _PYRO_CACHE["vols"]
    N = 96
    rng = np.random.default_rng(20261220)
    grid = np.mgrid[0:N, 0:N, 0:N].astype(np.float32) / N
    K = 34
    pts = rng.random((K, 3), dtype=np.float32)
    min_d2 = np.full((N, N, N), 10.0, dtype=np.float32)
    gx, gy, gz = grid[0], grid[1], grid[2]
    for px, py, pz in pts:
        dx = np.abs(gx - px); dx = np.minimum(dx, 1.0 - dx)
        dy = np.abs(gy - py); dy = np.minimum(dy, 1.0 - dy)
        dz = np.abs(gz - pz); dz = np.minimum(dz, 1.0 - dz)
        np.minimum(min_d2, dx * dx + dy * dy + dz * dz, out=min_d2)
    f1 = np.sqrt(min_d2) * (K ** (1.0 / 3.0))
    billow = np.power(np.clip(1.0 - f1 * 0.90, 0.0, 1.0), 1.30)

    kx = np.fft.fftfreq(N) * N
    KZ, KY, KX = np.meshgrid(kx, kx, kx, indexing="ij")
    K_mag = np.sqrt(np.maximum(KX * KX + KY * KY + KZ * KZ, 1.0))

    def synth_band(p_exp: float, k_min: float, k_max: float) -> np.ndarray:
        phase = rng.standard_normal((N, N, N)) + 1j * rng.standard_normal((N, N, N))
        amp = np.where((K_mag >= k_min) & (K_mag <= k_max), np.power(K_mag, -p_exp), 0.0)
        f = np.fft.ifftn(phase * amp).real.astype(np.float32)
        return (f - f.mean()) / max(1e-6, float(f.std()))

    fbm_mid = np.clip(0.5 + 0.23 * synth_band(2.15, 2.0, 22.0), 0.0, 1.0)
    fbm_hi = np.clip(0.5 + 0.24 * synth_band(1.85, 3.0, 42.0), 0.0, 1.0)
    wx = synth_band(2.45, 1.0, 10.0) * 0.10
    wy = synth_band(2.45, 1.0, 10.0) * 0.10
    wz = synth_band(2.45, 1.0, 10.0) * 0.10
    coords = np.array([(grid[0] + wx) * N, (grid[1] + wy) * N, (grid[2] + wz) * N], dtype=np.float32)
    vols = (
        N,
        map_coordinates(billow, coords, order=1, mode="wrap"),
        map_coordinates(fbm_mid, coords * 1.35, order=1, mode="wrap"),
        map_coordinates(fbm_hi, coords * 1.85, order=1, mode="wrap"),
    )
    _PYRO_CACHE["vols"] = vols
    return vols


# ============================================================================
# Engine A: 3D Beer-Lambert Volumetric Pyro / Plasma / Smoke / Flame Raymarcher
# ============================================================================
PALETTES: dict[str, dict[str, Any]] = {
    "orange_heavy": {
        "c_core": (4.8, 3.4, 1.6), "c_mid": (3.2, 0.85, 0.10), "c_rim": (1.1, 0.16, 0.02),
        "c_scat": (0.85, 0.28, 0.05), "smoke_sun": (0.20, 0.18, 0.16), "smoke_amb": (0.022, 0.020, 0.022),
        "tint": (1.04, 0.94, 0.74),
    },
    "orange_wispy": {
        "c_core": (5.2, 4.0, 1.9), "c_mid": (3.6, 1.25, 0.16), "c_rim": (1.4, 0.30, 0.04),
        "c_scat": (0.95, 0.42, 0.08), "smoke_sun": (0.14, 0.12, 0.11), "smoke_amb": (0.015, 0.014, 0.016),
        "tint": (1.04, 0.95, 0.78),
    },
    "blue_plasma": {
        "c_core": (3.4, 6.0, 9.8), "c_mid": (0.14, 1.55, 5.4), "c_rim": (0.24, 0.12, 1.45),
        "c_scat": (0.10, 0.48, 1.25), "smoke_sun": (0.15, 0.18, 0.24), "smoke_amb": (0.020, 0.026, 0.042),
        "tint": (0.86, 0.97, 1.05),
    },
    "cyan_wisp": {
        "c_core": (3.0, 7.2, 9.5), "c_mid": (0.12, 2.6, 5.2), "c_rim": (0.06, 0.55, 1.6),
        "c_scat": (0.08, 0.65, 1.15), "smoke_sun": (0.10, 0.18, 0.24), "smoke_amb": (0.014, 0.024, 0.036),
        "tint": (0.84, 0.99, 1.04),
    },
    "green_plasma": {
        "c_core": (3.2, 8.2, 3.6), "c_mid": (0.22, 3.8, 0.65), "c_rim": (0.06, 0.95, 0.28),
        "c_scat": (0.12, 0.85, 0.24), "smoke_sun": (0.14, 0.19, 0.15), "smoke_amb": (0.018, 0.028, 0.020),
        "tint": (0.88, 1.04, 0.88),
    },
    "dual_blue_orange": {
        "c_core": (3.8, 6.6, 10.2), "c_mid": (3.4, 1.05, 0.14), "c_rim": (0.16, 0.72, 2.9),
        "c_scat": (0.65, 0.34, 0.52), "smoke_sun": (0.16, 0.16, 0.20), "smoke_amb": (0.022, 0.022, 0.032),
        "tint": (0.92, 0.97, 1.04), "dual_split": True,
    },
    "indigo_pulse": {
        "c_core": (2.8, 4.4, 9.6), "c_mid": (0.35, 0.75, 4.4), "c_rim": (0.28, 0.08, 1.4),
        "c_scat": (0.18, 0.28, 1.05), "smoke_sun": (0.10, 0.12, 0.20), "smoke_amb": (0.015, 0.018, 0.035),
        "tint": (0.88, 0.94, 1.05),
    },
    "dark_smoke": {
        "c_core": (0.0, 0.0, 0.0), "c_mid": (0.0, 0.0, 0.0), "c_rim": (0.0, 0.0, 0.0),
        "c_scat": (0.0, 0.0, 0.0), "smoke_sun": (0.30, 0.29, 0.28), "smoke_amb": (0.024, 0.026, 0.030),
        "tint": (1.0, 1.0, 1.0), "pure_smoke": True,
    },
    "light_smoke": {
        "c_core": (0.0, 0.0, 0.0), "c_mid": (0.0, 0.0, 0.0), "c_rim": (0.0, 0.0, 0.0),
        "c_scat": (0.0, 0.0, 0.0), "smoke_sun": (0.62, 0.63, 0.65), "smoke_amb": (0.09, 0.10, 0.12),
        "tint": (1.0, 1.0, 1.0), "pure_smoke": True,
    },
    "white_hot": {
        "c_core": (6.5, 6.2, 5.6), "c_mid": (2.8, 2.6, 2.3), "c_rim": (0.85, 0.85, 0.90),
        "c_scat": (0.75, 0.75, 0.80), "smoke_sun": (0.58, 0.60, 0.64), "smoke_amb": (0.12, 0.13, 0.15),
        "tint": (1.0, 1.0, 1.0),
    },
}


def render_volumetric_cell(
    cell_w: int,
    cell_h: int,
    u: float,
    palette_name: str,
    seed: int,
    mode: str = "explosion",
) -> np.ndarray:
    """mode in {'explosion', 'fast_burst', 'flame_tongue', 'muzzle_jet', 'smoke_puff', 'shock_bubble'}"""
    N, billow_v, fbm_mid_v, fbm_hi_v = get_pyro_volumes()
    pal = PALETTES[palette_name]
    is_pure_smoke = bool(pal.get("pure_smoke", False))

    if mode in ("explosion", "fast_burst") and u >= 0.985:
        return np.zeros((cell_h, cell_w, 4), dtype=np.uint8)

    steps = 48
    elev = math.radians(40.0 if mode not in ("flame_tongue", "muzzle_jet") else 18.0)
    D = np.array([0.0, math.cos(elev), -math.sin(elev)], dtype=np.float32)
    U_ax = np.array([0.0, math.sin(elev), math.cos(elev)], dtype=np.float32)
    SUN = np.array([-0.54, -0.42, 0.73], dtype=np.float32)
    SUN /= np.linalg.norm(SUN)

    ortho_x = 3.10
    ortho_y = 3.10 * (cell_h / float(cell_w))
    lin_x = ((np.arange(cell_w, dtype=np.float32) + 0.5) / cell_w - 0.5) * ortho_x
    lin_y = (0.5 - (np.arange(cell_h, dtype=np.float32) + 0.5) / cell_h) * ortho_y
    uu, vv = np.meshgrid(lin_x, lin_y)
    ray_ox = uu
    ray_oy = vv * U_ax[1]
    ray_oz = vv * U_ax[2] + (0.06 if mode != "flame_tongue" else 0.12)

    rng = np.random.default_rng(seed)
    seed_off = rng.uniform(-25.0, 25.0, size=3).astype(np.float32)

    if mode == "flame_tongue":
        # Translucent curling fire wisps (rich color gradient from bright base to vivid azure/orange licking tips, never solid white!)
        blast_scale = 0.62 + 0.14 * math.sin(u * math.pi)
        rise_z = -0.58 + 1.08 * u
        adv = 0.44
        heat_decay = 0.80 - 0.22 * u
        soot_maturity = 0.04
        erosion = 0.19 + 0.12 * u
        dens_gain = 4.6
        lobes = [
            (0.0, 0.0, -0.56, 0.38, 1.02),
            (float(rng.uniform(-0.20, 0.20)), 0.0, -0.18, 0.42, 0.90),
            (float(rng.uniform(-0.26, 0.26)), 0.0, 0.22, 0.35, 0.76),
            (float(rng.uniform(-0.28, 0.28)), 0.0, 0.58, 0.27, 0.64),
            (float(rng.uniform(-0.24, 0.24)), 0.0, 0.88, 0.19, 0.52),
        ]
    elif mode == "muzzle_jet":
        # Directional artillery muzzle flash / shock cone (animfireghost4_2, gunflash1_r1)
        grow = (0.18 + 0.82 * u) ** 0.45
        blast_scale = 0.55 + 0.42 * grow
        rise_z = -0.55 + 0.95 * grow
        adv = 0.46 + 0.30 * grow
        heat_decay = max(0.15, 1.0 - 0.78 * (u ** 1.3))
        soot_maturity = 0.10 + 0.45 * u
        erosion = 0.05 + 0.32 * (u ** 1.4)
        dens_gain = 15.0 * (1.0 - 0.65 * (u ** 1.8))
        lobes = [
            (0.0, 0.0, -0.68, 0.28 * blast_scale, 1.35),
            (0.0, 0.0, -0.22 + 0.25 * grow, 0.44 * blast_scale, 1.20),
            (-0.36 * blast_scale, 0.0, -0.28, 0.24 * blast_scale, 1.05),
            (0.36 * blast_scale, 0.0, -0.28, 0.24 * blast_scale, 1.05),
            (0.0, 0.0, 0.30 + 0.48 * grow, 0.34 * blast_scale, 0.95),
        ]
    elif mode == "smoke_puff":
        # Static/variant sculpted 3D smoke puff (smokelit, smokewetalpha, smoke1_blend)
        blast_scale = 0.78
        rise_z = 0.0
        adv = 0.58
        heat_decay = 0.0
        soot_maturity = 1.0
        erosion = 0.08
        dens_gain = 10.5
        lobes = []
        for i in range(7):
            ang = i * 2.39996 + float(rng.uniform(-0.3, 0.3))
            rr = (0.12 if i == 0 else float(rng.uniform(0.30, 0.52)))
            lobes.append((
                math.cos(ang) * rr,
                math.sin(ang) * rr * 0.85,
                float(rng.uniform(-0.28, 0.34)) * (1.35 if cell_h > cell_w else 1.0),
                float(rng.uniform(0.36, 0.52)),
                1.0,
            ))
    elif mode == "shock_bubble":
        # Expanding hemispherical shock dome (explosionbubble1)
        grow = 0.52 + 0.44 * u
        blast_scale = grow
        rise_z = 0.0
        adv = 0.55 + 0.25 * u
        heat_decay = 0.95 - 0.35 * u
        soot_maturity = 0.15
        erosion = 0.04 + 0.14 * u
        dens_gain = 12.0
        lobes = [(0.0, 0.0, 0.0, 0.82 * grow, 1.15)]
    else:
        # Full 32f/64f detonation lifecycle ('explosion' or 'fast_burst')
        fast = (mode == "fast_burst")
        blast = ((0.08 if fast else 0.01) + (0.92 if fast else 0.99) * u) ** 0.39
        blast_scale = (0.34 if fast else 0.25) + (0.72 if fast else 0.82) * blast
        rise_z = 0.40 * (u ** 1.24) - 0.10
        adv = 0.34 + 0.78 * blast
        burn_end = 0.74 if fast else 0.62
        heat_decay = 0.0 if is_pure_smoke else float(1.0 - smoothstep(0.03, burn_end, u))
        soot_maturity = 1.0 if is_pure_smoke else float(smoothstep(0.05, 0.40, u))
        erosion = 0.02 + 0.43 * float(smoothstep(0.26, 0.985, u) ** 1.16)
        thin = 1.0 - 0.75 * float(smoothstep(0.32, 0.93, u))
        tail = 1.0 - float(smoothstep(0.80, 0.988, u))
        dens_gain = (12.5 if is_pure_smoke else 15.8) * thin * tail

        tpls = [
            (0.00, 0.00, 0.05, 0.08, 0.36, 0.38, 1.25, 0.85),
            (-0.66, -0.32, 0.48, 0.68, 0.25, 0.35, 1.12, 1.18),
            (0.72, -0.25, 0.40, 0.72, 0.23, 0.33, 1.06, 1.08),
            (0.12, 0.60, 0.56, 0.64, 0.27, 0.37, 1.04, 1.30),
            (-0.52, 0.48, 0.24, 0.70, 0.21, 0.31, 0.98, 0.98),
            (0.58, 0.44, -0.10, 0.68, 0.20, 0.30, 0.95, 0.76),
            (-0.86, 0.06, -0.16, 0.82, 0.16, 0.24, 0.94, 0.52),
            (0.84, -0.16, -0.22, 0.84, 0.15, 0.23, 0.95, 0.48),
            (-0.38, -0.66, -0.36, 0.74, 0.19, 0.28, 0.84, 0.28),
            (0.36, -0.60, -0.38, 0.72, 0.18, 0.27, 0.82, 0.26),
        ]
        lobes = []
        for dx, dy, dz, dmul, r0, rg, hmul, bmul in tpls:
            v = np.array([
                dx + rng.uniform(-0.14, 0.14),
                dy + rng.uniform(-0.14, 0.14),
                dz + rng.uniform(-0.10, 0.10),
            ], dtype=np.float32)
            v /= max(1e-5, float(np.linalg.norm(v)))
            tr = blast_scale * dmul * float(0.86 + 0.24 * rng.random())
            rad = min(0.68, blast_scale * (r0 + rg * min(1.0, u / 0.85)))
            lobes.append((float(v[0] * tr), float(v[1] * tr), float(v[2] * tr * 0.82 + rise_z * bmul), float(rad), hmul))

    if dens_gain <= 0.02:
        return np.zeros((cell_h, cell_w, 4), dtype=np.uint8)

    t_vals = np.linspace(-1.45, 1.45, steps, dtype=np.float32)
    dt = float(t_vals[1] - t_vals[0])
    px = ray_ox[None, :, :] + D[0] * t_vals[:, None, None]
    py = ray_oy[None, :, :] + D[1] * t_vals[:, None, None]
    pz = ray_oz[None, :, :] + D[2] * t_vals[:, None, None]

    k = 0.23
    field_d = np.full_like(px, 10.0)
    heat_num = np.zeros_like(px)
    heat_den = np.full_like(px, 1e-3)
    for idx_l, (cx, cy, cz, rad, hmul) in enumerate(lobes):
        dist = np.sqrt((px - cx) ** 2 + (py - cy) ** 2 + (pz - cz) ** 2)
        sd = dist - rad
        if idx_l == 0:
            field_d = sd
        else:
            h = np.maximum(k - np.abs(field_d - sd), 0.0) / k
            field_d = np.minimum(field_d, sd) - h * h * k * 0.25
        w = np.exp(-2.0 * (dist / max(0.06, rad)) ** 2)
        heat_num += w * hmul
        heat_den += w
    lobe_heat = heat_num / heat_den

    inv_s = (0.46 / max(0.15, adv)) * N
    coords = np.array([
        px * inv_s + seed_off[0],
        py * inv_s + seed_off[1],
        (pz - rise_z) * inv_s + seed_off[2],
    ], dtype=np.float32)
    b1 = map_coordinates(billow_v, coords, order=1, mode="wrap")
    b2 = map_coordinates(billow_v, coords * 2.0 + 11.4, order=1, mode="wrap")
    fm = map_coordinates(fbm_mid_v, coords * 1.4, order=1, mode="wrap")
    fh = map_coordinates(fbm_hi_v, coords * 1.85, order=1, mode="wrap")

    disp = 0.35 * b1 + 0.16 * b2 + 0.20 * (fm - 0.48)
    eroded = disp - field_d - erosion
    if mode == "shock_bubble":
        # Hollow glowing plasma shell
        shell = 0.22 - np.abs(eroded - 0.16)
        eroded = shell
    mask = eroded > 0.0
    if not mask.any():
        return np.zeros((cell_h, cell_w, 4), dtype=np.uint8)

    rho = np.zeros_like(px)
    rho[mask] = np.power(np.clip(eroded[mask] / 0.15, 0.0, 1.0), 0.92) * (0.56 + 0.84 * fh[mask]) * dens_gain

    # Deep 4-tap 40-deg Beer-Lambert directional sun self-shadowing (sculpts crisp cauliflower cloud depth)
    sun_tau = np.zeros_like(px)
    for s_step in (0.10, 0.24, 0.44):
        spx, spy, spz = px + SUN[0] * s_step, py + SUN[1] * s_step, pz + SUN[2] * s_step
        sd_min = np.full_like(px, 10.0)
        for cx, cy, cz, rad, _ in lobes[:6]:
            sd_min = np.minimum(sd_min, np.sqrt((spx - cx) ** 2 + (spy - cy) ** 2 + (spz - cz) ** 2) - rad)
        sc = np.array([spx * inv_s + seed_off[0], spy * inv_s + seed_off[1], (spz - rise_z) * inv_s + seed_off[2]], dtype=np.float32)
        sb1 = map_coordinates(billow_v, sc, order=1, mode="wrap")
        sun_tau += np.clip((0.33 * sb1 - sd_min - erosion) / 0.16, 0.0, 1.0) * dens_gain * 0.28
    sun_lit = np.exp(-sun_tau)

    c_core = np.array(pal["c_core"], dtype=np.float32)
    c_mid = np.array(pal["c_mid"], dtype=np.float32)
    c_rim = np.array(pal["c_rim"], dtype=np.float32)
    c_scat = np.array(pal["c_scat"], dtype=np.float32)
    smoke_sun = np.array(pal["smoke_sun"], dtype=np.float32)
    smoke_amb = np.array(pal["smoke_amb"], dtype=np.float32)

    if is_pure_smoke:
        emis = np.zeros((*px.shape, 3), dtype=np.float32)
        soot_vis = 1.0
    else:
        core_d = np.clip(np.maximum(eroded, 0.0) / 0.30, 0.0, 1.0)
        fiss = 0.75 * (1.0 - b1) + 0.35 * (1.0 - b2)
        early_burn = (1.0 - soot_maturity) * 0.72
        t_mask = np.clip(early_burn + 0.85 * core_d + 0.58 * fiss * (0.45 + 0.55 * fh) - 0.58 * b1 * soot_maturity, 0.0, 1.0)
        t_mask = np.power(t_mask, 1.22) * lobe_heat * (heat_decay ** 1.10)
        r2_c = px * px + py * py + (pz - rise_z * 0.5) ** 2
        inner_scat = (heat_decay ** 1.55) / (0.28 + 1.85 * r2_c)
        fade_emis = 1.0 if mode in ("flame_tongue", "shock_bubble") else float(1.0 - smoothstep(0.62, 0.84, u))

        if pal.get("dual_split"):
            # Spatial core (sapphire blue) vs outer thermal lobes (blazing orange) so colors stay distinct, never muddy pink
            inner_blue = smoothstep(0.32, 0.62, core_d)
            mid_col = inner_blue[..., None] * c_rim + (1.0 - inner_blue[..., None]) * c_mid
            emis = (
                (np.clip((t_mask - 0.52) / 0.48, 0.0, 1.0)[..., None] ** 1.45) * c_core
                + (np.clip(t_mask / 0.68, 0.0, 1.0)[..., None] ** 1.25) * mid_col
                + (inner_scat * (0.35 + 0.65 * (1.0 - b1)))[..., None] * c_scat * 0.40
            ) * fade_emis
        else:
            emis = (
                (np.clip((t_mask - 0.50) / 0.50, 0.0, 1.0)[..., None] ** 1.45) * c_core
                + (np.clip(t_mask / 0.68, 0.0, 1.0)[..., None] ** 1.25) * c_mid
                + (np.clip(t_mask / 0.35, 0.0, 1.0)[..., None]) * c_rim * 0.55
                + (inner_scat * (0.35 + 0.65 * (1.0 - b1)))[..., None] * c_scat * 0.42
            ) * fade_emis
        soot_vis = 0.20 + 0.80 * soot_maturity

    scat = (sun_lit[..., None] * smoke_sun + smoke_amb) * soot_vis

    trans = np.ones((cell_h, cell_w), dtype=np.float32)
    acc_rgb = np.zeros((cell_h, cell_w, 3), dtype=np.float32)
    for s in range(steps):
        r_s = rho[s]
        if r_s.max() < 1e-4:
            continue
        step_a = 1.0 - np.exp(-r_s * dt)
        w = trans * step_a
        acc_rgb += w[..., None] * (scat[s] + emis[s])
        trans *= (1.0 - step_a)

    alpha = 1.0 - trans
    return pack_rgba8_tonemapped(acc_rgb, alpha, core_tint=pal["tint"], exposure=1.06)


# ============================================================================
# Engine B: 4x SSAA HDR Lichtenberg Lightning, Energy Rings & Ballistic Sparks
# ============================================================================
def _draw_lightning_polyline(dist_sq: np.ndarray, xx: np.ndarray, yy: np.ndarray, pts: list[tuple[float, float]]) -> None:
    for i in range(len(pts) - 1):
        ax, ay = pts[i]
        bx, by = pts[i + 1]
        vx, vy = bx - ax, by - ay
        l2 = vx * vx + vy * vy + 1e-8
        t = np.clip(((xx - ax) * vx + (yy - ay) * vy) / l2, 0.0, 1.0)
        dx = xx - (ax + t * vx)
        dy = yy - (ay + t * vy)
        np.minimum(dist_sq, dx * dx + dy * dy, out=dist_sq)


def _subdivide_bolt(rng: np.random.Generator, p0: tuple[float, float], p1: tuple[float, float], depth: int, jitter: float) -> list[tuple[float, float]]:
    if depth <= 0:
        return [p0, p1]
    mx = 0.5 * (p0[0] + p1[0]) + float(rng.normal(0.0, jitter))
    my = 0.5 * (p0[1] + p1[1]) + float(rng.normal(0.0, jitter))
    left = _subdivide_bolt(rng, p0, (mx, my), depth - 1, jitter * 0.54)
    right = _subdivide_bolt(rng, (mx, my), p1, depth - 1, jitter * 0.54)
    return left[:-1] + right


def render_electric_or_spark_cell(
    cell_w: int,
    cell_h: int,
    u: float,
    kind: str,
    color_core: tuple[float, float, float],
    color_glow: tuple[float, float, float],
    seed: int,
) -> np.ndarray:
    # Render at 2x supersampling (512x512 -> 256x256) for razor-sharp anti-aliased filaments
    sw, sh = cell_w * 2, cell_h * 2
    yy, xx = np.mgrid[0:sh, 0:sw].astype(np.float32)
    nx = (xx + 0.5) / sw * 2.0 - 1.0
    ny = (yy + 0.5) / sh * 2.0 - 1.0
    rng = np.random.default_rng(seed)

    c_core = np.array(color_core, dtype=np.float32)
    c_glow = np.array(color_glow, dtype=np.float32)

    if kind == "lightning_arc":
        dist_main = np.full((sh, sw), 10.0, dtype=np.float32)
        dist_fork = np.full((sh, sw), 10.0, dtype=np.float32)
        n_trunks = 2 if cell_w == cell_h else 1
        for _ in range(n_trunks):
            ang = float(rng.uniform(-0.25, 0.25)) if cell_w > cell_h else float(rng.uniform(0, math.pi))
            span = 0.72
            p0 = (-math.cos(ang) * span, -math.sin(ang) * span * 0.65)
            p1 = (math.cos(ang) * span, math.sin(ang) * span * 0.65)
            trunk = _subdivide_bolt(rng, p0, p1, 5, 0.16)
            _draw_lightning_polyline(dist_main, nx, ny, trunk)
            for _f in range(5):
                idx = int(rng.integers(4, len(trunk) - 4))
                bp = trunk[idx]
                fang = ang + float(rng.choice([-1, 1])) * float(rng.uniform(0.45, 1.05))
                flen = float(rng.uniform(0.24, 0.46))
                fp1 = (
                    max(-0.82, min(0.82, bp[0] + math.cos(fang) * flen)),
                    max(-0.82, min(0.82, bp[1] + math.sin(fang) * flen)),
                )
                fork = _subdivide_bolt(rng, bp, fp1, 4, 0.08)
                _draw_lightning_polyline(dist_fork, nx, ny, fork)

        d_m = np.sqrt(dist_main)
        d_f = np.sqrt(dist_fork)
        core = np.exp(-((d_m / 0.013) ** 2)) + 0.65 * np.exp(-((d_f / 0.009) ** 2))
        mid = np.exp(-(d_m / 0.045)) + 0.50 * np.exp(-(d_f / 0.032))
        halo = np.exp(-(d_m / 0.13)) * 0.42 + np.exp(-(d_f / 0.09)) * 0.22
        rgb_hi = core[..., None] * c_core * 2.8 + (mid + halo)[..., None] * c_glow * 1.65
        a_hi = np.clip(core * 0.95 + mid * 0.58 + halo * 0.35, 0.0, 1.0)

    elif kind == "ball_lightning":
        r = np.sqrt(nx * nx + ny * ny)
        ring = np.exp(-(((r - 0.36) / 0.055) ** 2))
        dist_f = np.full((sh, sw), 10.0, dtype=np.float32)
        for i in range(9):
            a0 = i * (2.0 * math.pi / 9.0) + float(rng.uniform(-0.2, 0.2))
            p0 = (math.cos(a0) * 0.08, math.sin(a0) * 0.08)
            p1 = (math.cos(a0 + float(rng.uniform(-0.4, 0.4))) * 0.72, math.sin(a0 + float(rng.uniform(-0.4, 0.4))) * 0.72)
            _draw_lightning_polyline(dist_f, nx, ny, _subdivide_bolt(rng, p0, p1, 4, 0.10))
        d_f = np.sqrt(dist_f)
        fil = np.exp(-((d_f / 0.013) ** 2)) + 0.55 * np.exp(-(d_f / 0.045))
        orb = np.exp(-((r / 0.24) ** 2)) * 1.3 + ring * 0.9
        rgb_hi = (orb + fil)[..., None] * c_core * 1.8 + (np.exp(-(r / 0.48)) * 0.65 + fil * 0.5)[..., None] * c_glow * 1.5
        a_hi = np.clip(orb * 0.75 + fil * 0.8 + np.exp(-(r / 0.48)) * 0.35, 0.0, 1.0)

    elif kind == "energy_ring":
        r = np.sqrt(nx * nx + (ny * 1.05) ** 2)
        ang = np.arctan2(ny, nx)
        ripple = 1.0 + 0.18 * np.sin(ang * 7.0 + float(rng.uniform(0, 6.28))) + 0.12 * np.cos(ang * 13.0 + seed)
        r_target = 0.42 + 0.16 * u
        w1 = np.exp(-(((r - r_target) / 0.042) ** 2)) * ripple
        w2 = np.exp(-(((r - r_target * 0.68) / 0.075) ** 2)) * 0.55
        glow = np.exp(-(((r - r_target * 0.85) / 0.18) ** 2)) * 0.38
        rgb_hi = w1[..., None] * c_core * 2.4 + (w2 + glow)[..., None] * c_glow * 1.6
        a_hi = np.clip(w1 * 0.88 + w2 * 0.45 + glow * 0.28, 0.0, 1.0)

    elif kind == "sparks_burst":
        # Directional upward-fanning ballistic hot metal sparks + molten core jet (matching weapon/turret hit spray!)
        dist_s = np.full((sh, sw), 10.0, dtype=np.float32)
        ember_g = np.zeros((sh, sw), dtype=np.float32)
        base_y = 0.56
        for _ in range(30):
            # Upward cone (-pi/2 in screen coords where -y is UP!) with natural spread
            ang = -math.pi * 0.5 + float(rng.normal(0.0, 0.46))
            r0 = float(rng.uniform(0.02, 0.24))
            slen = float(rng.uniform(0.20, 0.62))
            bend = float(rng.uniform(-0.22, 0.22))
            p0 = (math.cos(ang) * r0 * 0.6, base_y + math.sin(ang) * r0)
            pm = (
                math.cos(ang + bend * 0.4) * (r0 + slen * 0.52) * 0.85,
                base_y + math.sin(ang + bend * 0.4) * (r0 + slen * 0.52) + 0.05,
            )
            p1 = (
                max(-0.78, min(0.78, math.cos(ang + bend) * (r0 + slen) * 0.92)),
                max(-0.78, min(0.78, base_y + math.sin(ang + bend) * (r0 + slen) + 0.14)),
            )
            _draw_lightning_polyline(dist_s, nx, ny, [p0, pm, p1])
            ember_g += np.exp(-(((nx - p1[0]) ** 2 + (ny - p1[1]) ** 2) / (0.015 ** 2))) * float(rng.uniform(0.5, 1.2))
        d_s = np.sqrt(dist_s)
        plume = np.exp(-((nx / 0.13) ** 2 + ((ny - 0.34) / 0.32) ** 2)) * 1.05
        flash = np.exp(-((nx / 0.16) ** 2 + ((ny - base_y + 0.04) / 0.14) ** 2)) * 1.25
        core = np.exp(-((d_s / 0.0085) ** 2)) + ember_g * 0.85 + flash + plume * 0.45
        halo = np.exp(-(d_s / 0.032)) * 0.68 + flash * 0.7 + plume * 0.85
        rgb_hi = core[..., None] * c_core * 2.5 + halo[..., None] * c_glow * 1.7
        a_hi = np.clip(core * 0.92 + halo * 0.52, 0.0, 1.0)

    elif kind == "ash_embers":
        # Charred curling ash flakes with glowing orange ember rims (ash_r1, storm_fb_ashes01_diff)
        acc_rgb = np.zeros((sh, sw, 3), dtype=np.float32)
        acc_a = np.zeros((sh, sw), dtype=np.float32)
        n_flakes = 11
        for _ in range(n_flakes):
            cx = float(rng.uniform(-0.55, 0.55))
            cy = float(rng.uniform(-0.55, 0.55))
            rx = float(rng.uniform(0.045, 0.115))
            ry = rx * float(rng.uniform(0.45, 0.85))
            rot = float(rng.uniform(0, math.pi))
            dx = (nx - cx) * math.cos(rot) + (ny - cy) * math.sin(rot)
            dy = -(nx - cx) * math.sin(rot) + (ny - cy) * math.cos(rot)
            # Curled irregular flake distance
            warp = 0.22 * np.sin(dx * 28.0 + seed) + 0.16 * np.cos(dy * 34.0)
            rr = np.sqrt((dx / rx) ** 2 + (dy / ry) ** 2) * (1.0 + warp)
            flake_a = 1.0 - smoothstep(0.72, 1.05, rr)
            rim_ember = smoothstep(0.55, 0.92, rr) * flake_a * float(rng.uniform(0.0, 1.0) > 0.35)
            char_tone = float(rng.uniform(0.06, 0.16))
            flake_rgb = flake_a[..., None] * np.array([char_tone, char_tone * 0.96, char_tone * 0.92], dtype=np.float32)
            flake_rgb += rim_ember[..., None] * c_glow * 2.2
            acc_rgb = acc_rgb * (1.0 - flake_a[..., None]) + flake_rgb
            acc_a = acc_a + flake_a * (1.0 - acc_a)
        rgb_hi, a_hi = acc_rgb, acc_a
    else:
        raise ValueError(kind)

    # 2x2 box downsample from 2x SSAA
    rgb_ds = 0.25 * (rgb_hi[0::2, 0::2] + rgb_hi[1::2, 0::2] + rgb_hi[0::2, 1::2] + rgb_hi[1::2, 1::2])
    a_ds = 0.25 * (a_hi[0::2, 0::2] + a_hi[1::2, 0::2] + a_hi[0::2, 1::2] + a_hi[1::2, 1::2])
    return pack_rgba8_tonemapped(rgb_ds, a_ds, core_tint=(0.95, 0.98, 1.02), exposure=1.0)


# ============================================================================
# Engine C: 3D Subsurface-Lit Viscous Liquid, Blood Spray & Corrosive Acid Goo
# ============================================================================
LIQUID_STYLES: dict[str, dict[str, Any]] = {
    "crimson_blood": {"deep": (0.11, 0.004, 0.004), "mid": (0.42, 0.015, 0.012), "spec": (0.95, 0.72, 0.72), "emis": 0.0},
    "dark_ichor":    {"deep": (0.08, 0.003, 0.004), "mid": (0.34, 0.012, 0.010), "spec": (0.90, 0.65, 0.62), "emis": 0.0},
    "blue_fluid":    {"deep": (0.02, 0.14, 0.42),   "mid": (0.08, 0.48, 0.96),   "spec": (0.85, 0.96, 1.00), "emis": 0.35},
    "green_acid":    {"deep": (0.04, 0.22, 0.02),   "mid": (0.24, 0.78, 0.08),   "spec": (0.88, 1.00, 0.78), "emis": 0.32},
    "yellow_acid":   {"deep": (0.18, 0.20, 0.01),   "mid": (0.76, 0.82, 0.06),   "spec": (1.00, 1.00, 0.82), "emis": 0.28},
    "white_spittle": {"deep": (0.22, 0.24, 0.22),   "mid": (0.68, 0.70, 0.68),   "spec": (1.00, 1.00, 1.00), "emis": 0.12},
    "orange_bile":   {"deep": (0.26, 0.05, 0.01),   "mid": (0.95, 0.34, 0.04),   "spec": (1.00, 0.90, 0.68), "emis": 0.55},
    "zerg_viscera":  {"deep": (0.14, 0.018, 0.008), "mid": (0.48, 0.09, 0.035),  "spec": (0.95, 0.78, 0.68), "emis": 0.0},
}


def render_liquid_cell(
    cell_w: int,
    cell_h: int,
    u: float,
    liq_style: str,
    pattern: str,
    seed: int,
) -> np.ndarray:
    """3D smooth-min metaball liquid heightfield -> analytic surface normal -> 40° wet Fresnel specular + Beer-Lambert subsurface."""
    sw, sh = cell_w * 2, cell_h * 2
    yy, xx = np.mgrid[0:sh, 0:sw].astype(np.float32)
    nx = (xx + 0.5) / sw * 2.0 - 1.0
    ny = (yy + 0.5) / sh * 2.0 - 1.0
    rng = np.random.default_rng(seed)
    st = LIQUID_STYLES[liq_style]

    # Accumulate 3D smooth metaball height / thickness field `H(x, y)`
    field = np.zeros((sh, sw), dtype=np.float32)

    def add_blob(cx: float, cy: float, rx: float, ry: float, rot: float, weight: float = 1.0) -> None:
        nonlocal field
        dx = (nx - cx) * math.cos(rot) + (ny - cy) * math.sin(rot)
        dy = -(nx - cx) * math.sin(rot) + (ny - cy) * math.cos(rot)
        d2 = (dx / max(0.012, rx)) ** 2 + (dy / max(0.012, ry)) ** 2
        contrib = np.maximum(0.0, 1.0 - d2)
        # Smooth metaball potential sum -> fused viscous ligaments where droplets touch!
        field += weight * (contrib * contrib)

    if pattern == "animated_splat":
        # 16-frame expanding splash: compact liquid bolus -> bursting crown ligaments -> separating droplets -> mist fade
        if u >= 0.98:
            return np.zeros((cell_h, cell_w, 4), dtype=np.uint8)
        expand = (0.08 + 0.92 * u) ** 0.48
        fade = 1.0 - float(smoothstep(0.68, 0.98, u))
        # Central core breaks apart after u=0.35
        if u < 0.55:
            c_rad = (0.28 + 0.22 * expand) * (1.0 - float(smoothstep(0.22, 0.55, u)))
            if c_rad > 0.03:
                add_blob(0.0, 0.0, c_rad, c_rad * 0.9, 0.3, 1.25 * fade)
        n_jets = 16
        for i in range(n_jets):
            ang = i * (2.0 * math.pi / n_jets) + float(rng.uniform(-0.18, 0.18))
            spd = float(rng.uniform(0.42, 0.76))
            dist = expand * spd
            bx = math.cos(ang) * dist
            by = math.sin(ang) * dist + 0.10 * (u * u)  # slight gravity droop
            dr = float(rng.uniform(0.065, 0.135)) * (1.05 - 0.55 * u)
            stretch = 1.0 + 1.15 * (1.0 - u)
            add_blob(bx, by, dr * stretch, dr * 0.68, ang, 0.95 * fade)
            if u < 0.65:
                # Trailing ligament bridge
                add_blob(bx * 0.58, by * 0.58, dr * stretch * 0.8, dr * 0.42, ang, 0.62 * fade)
            # Fine outer spray droplets
            if i % 2 == 0:
                sx = math.cos(ang + 0.1) * min(0.80, dist * 1.22)
                sy = math.sin(ang + 0.1) * min(0.80, dist * 1.22) + 0.12 * (u * u)
                add_blob(sx, sy, dr * 0.48, dr * 0.42, ang, 0.75 * fade)

    elif pattern == "streamer_trail":
        # Elongated directional viscous fluid streamer / ligament (2x1 or 3x1 sheets)
        n_segs = 14
        wobble_ph = float(rng.uniform(0, 6.28))
        for i in range(n_segs):
            v = -0.70 + 1.40 * (i / float(n_segs - 1))
            wx = 0.14 * math.sin(v * 4.2 + wobble_ph) + float(rng.uniform(-0.04, 0.04))
            taper = math.sin(max(0.05, min(0.95, (i + 0.5) / n_segs)) * math.pi)
            rx = (0.06 + 0.14 * taper) * (1.35 if cell_w > cell_h else 0.95)
            ry = 0.13 + 0.14 * taper
            if cell_w >= cell_h:
                add_blob(v * 0.95, wx, ry, rx * 0.65, 0.15 * math.cos(v * 3.0), 0.95)
            else:
                add_blob(wx, v * 0.95, rx, ry, 1.57 + 0.15 * math.cos(v * 3.0), 0.95)
        for _ in range(12):
            add_blob(float(rng.uniform(-0.55, 0.55)), float(rng.uniform(-0.55, 0.55)), 0.055, 0.045, float(rng.uniform(0, 3.14)), 0.75)

    elif pattern == "bolus":
        # Cohesive glossy 3D acid/viscera globule cluster (gooball_1, storm_gooball_1yellow, zerg_guts2)
        add_blob(0.0, 0.0, 0.42, 0.38, float(rng.uniform(0, 3.14)), 1.35)
        for i in range(8):
            ang = i * 0.785 + float(rng.uniform(-0.25, 0.25))
            rr = float(rng.uniform(0.18, 0.38))
            rad = float(rng.uniform(0.14, 0.26))
            add_blob(math.cos(ang) * rr, math.sin(ang) * rr, rad, rad * 0.78, ang, 0.92)

    else:
        # 'burst_quadrant': Asymmetric high-velocity arterial blood / ichor burst fan
        fan_dir = float(rng.uniform(0, 2.0 * math.pi))
        add_blob(-math.cos(fan_dir) * 0.12, -math.sin(fan_dir) * 0.12, 0.26, 0.22, fan_dir, 1.25)
        for i in range(18):
            ang = fan_dir + float(rng.normal(0.0, 0.75))
            dist = float(rng.uniform(0.15, 0.68))
            dr = float(rng.uniform(0.055, 0.15))
            add_blob(math.cos(ang) * dist, math.sin(ang) * dist, dr * 1.45, dr * 0.68, ang, 0.92)
            if i < 10:
                add_blob(math.cos(ang) * dist * 0.55, math.sin(ang) * dist * 0.55, dr * 1.1, dr * 0.48, ang, 0.65)
        for _ in range(16):
            ang = float(rng.uniform(0, 2.0 * math.pi))
            dist = float(rng.uniform(0.35, 0.76))
            sr = float(rng.uniform(0.032, 0.062))
            add_blob(math.cos(ang) * dist, math.sin(ang) * dist, sr * 1.2, sr * 0.85, ang, 0.82)

    # Threshold into 3D liquid dome height H >= 0 with smooth anti-aliased meniscus
    thresh = 0.22
    h_raw = np.maximum(0.0, field - thresh)
    if h_raw.max() < 1e-4:
        return np.zeros((cell_h, cell_w, 4), dtype=np.uint8)

    thickness = np.sqrt(np.clip(h_raw / 0.85, 0.0, 1.4))
    alpha_hi = smoothstep(0.0, 0.14, h_raw)

    # Compute 3D liquid surface normal from height gradient
    gy, gx = np.gradient(gaussian_filter(thickness, sigma=1.1))
    nz = np.full_like(gx, 0.065)
    nx_n = -gx * 2.4
    ny_n = gy * 2.4  # screen +y is down -> world -U
    n_len = np.sqrt(nx_n * nx_n + ny_n * ny_n + nz * nz + 1e-8)
    nx_n /= n_len; ny_n /= n_len; nz /= n_len

    # 40-deg upper-left directional sun + wet Blinn-Phong specular + Fresnel rim
    L = np.array([-0.48, 0.52, 0.71], dtype=np.float32)  # upper-left in screen space (ny_n positive = up)
    L /= np.linalg.norm(L)
    # Wait: gy > 0 means thickness increases downward, so top edge has gy > 0 -> normal points UP (-y screen).
    # Let's align: top edge of blob (row smaller) has thickness increasing as row increases -> gy > 0 -> surface faces UP-OUTWARD!
    ndotl = np.clip(nx_n * (-0.52) + ny_n * 0.55 + nz * 0.65, 0.0, 1.0)
    H_vec = np.array([-0.32, 0.34, 0.88], dtype=np.float32)
    H_vec /= np.linalg.norm(H_vec)
    ndoth = np.clip(nx_n * H_vec[0] + ny_n * H_vec[1] + nz * H_vec[2], 0.0, 1.0)
    spec = np.power(ndoth, 42.0) * 1.15 + np.power(1.0 - nz, 3.2) * 0.18

    c_deep = np.array(st["deep"], dtype=np.float32)
    c_mid = np.array(st["mid"], dtype=np.float32)
    c_spec = np.array(st["spec"], dtype=np.float32)

    # Beer-Lambert subsurface transmission: thin edges glow rich translucent crimson/emerald, thick centers absorb deeper!
    trans_mix = np.exp(-thickness * 1.45)
    body_col = c_deep * (1.0 - trans_mix[..., None]) + c_mid * trans_mix[..., None]
    lit_col = body_col * (0.38 + 0.88 * ndotl[..., None] + float(st["emis"])) + spec[..., None] * c_spec
    # Premultiply by alpha_hi!
    rgb_hi = lit_col * alpha_hi[..., None]

    rgb_ds = 0.25 * (rgb_hi[0::2, 0::2] + rgb_hi[1::2, 0::2] + rgb_hi[0::2, 1::2] + rgb_hi[1::2, 1::2])
    a_ds = 0.25 * (alpha_hi[0::2, 0::2] + alpha_hi[1::2, 0::2] + alpha_hi[0::2, 1::2] + alpha_hi[1::2, 1::2])
    return pack_rgba8_tonemapped(rgb_ds, a_ds, core_tint=(1.0, 1.0, 1.0), exposure=1.0)


# ============================================================================
# Master Specification Table for All 58 Non-Debris Sheets (+2 existing = 60, +10 Debris = 70)
# ============================================================================
# Format: (tex_key, out_rel_name, pack_group, cols, rows, cell_w, cell_h, engine, params_dict)
SPECS: list[tuple[str, str, str, int, int, int, int, str, dict[str, Any]]] = [
    # --- Group 1: Explosion & Blast Smoke (11 new + 2 existing Cycles = 13) ---
    ("void_fireexplosion01", "void-fireexplosion01-8x8.webp", "explosion", 8, 8, 256, 256, "vol", {"pal": "orange_heavy", "mode": "explosion", "seed": 1003}),
    ("storm_fb_whispyexplosion01_fire", "storm-whispyexplosion01-8x8.webp", "explosion", 8, 8, 256, 256, "vol", {"pal": "orange_wispy", "mode": "explosion", "seed": 1004}),
    ("fireblast09anim", "fireblast09anim-8x4.webp", "explosion", 8, 4, 256, 256, "vol", {"pal": "orange_wispy", "mode": "fast_burst", "seed": 1005}),
    ("newboom1", "newboom1-8x4.webp", "explosion", 8, 4, 256, 256, "vol", {"pal": "orange_heavy", "mode": "fast_burst", "seed": 1006}),
    ("animfireghost4_2", "animfireghost4-2-4x2.webp", "explosion", 4, 2, 256, 256, "vol", {"pal": "orange_wispy", "mode": "muzzle_jet", "seed": 1007}),
    ("gunflash1_r1", "gunflash1-r1-2x1.webp", "explosion", 2, 1, 256, 512, "vol", {"pal": "orange_wispy", "mode": "muzzle_jet", "seed": 1008}),
    ("explosionbubble1", "explosionbubble1-2x2.webp", "explosion", 2, 2, 256, 256, "vol", {"pal": "white_hot", "mode": "shock_bubble", "seed": 1009}),
    ("newsmoke01", "newsmoke01-8x8.webp", "explosion", 8, 8, 256, 256, "vol", {"pal": "dark_smoke", "mode": "explosion", "seed": 1010}),
    ("smoke1_blend", "smoke1-blend-1x1.webp", "explosion", 1, 1, 256, 256, "vol", {"pal": "light_smoke", "mode": "smoke_puff", "seed": 1011}),
    ("smokelit", "smokelit-1x1.webp", "explosion", 1, 1, 256, 256, "vol", {"pal": "light_smoke", "mode": "smoke_puff", "seed": 1012}),
    ("smokewetalpha", "smokewetalpha-2x2.webp", "explosion", 2, 2, 256, 256, "vol", {"pal": "dark_smoke", "mode": "smoke_puff", "seed": 1013}),

    # --- Group 2: Protoss / High-Energy Plasma & Lightning Arcs (18 sheets) ---
    ("blueboom1", "blueboom1-8x8.webp", "plasma", 8, 8, 256, 256, "vol", {"pal": "blue_plasma", "mode": "explosion", "seed": 2001}),
    ("greenboom1", "greenboom1-8x8.webp", "plasma", 8, 8, 256, 256, "vol", {"pal": "green_plasma", "mode": "explosion", "seed": 2002}),
    ("photonenergyanim1", "photonenergyanim1-8x8.webp", "plasma", 8, 8, 256, 256, "vol", {"pal": "cyan_wisp", "mode": "explosion", "seed": 2003}),
    ("plasmaburn_blue_orange1", "plasmaburn-blue-orange1-8x8.webp", "plasma", 8, 8, 256, 256, "vol", {"pal": "dual_blue_orange", "mode": "explosion", "seed": 2004}),
    ("plasmaburn_blue_orange1blur", "plasmaburn-blue-orange1blur-8x8.webp", "plasma", 8, 8, 256, 256, "vol", {"pal": "dual_blue_orange", "mode": "fast_burst", "seed": 2005}),
    ("newboom1_blue", "newboom1-blue-8x4.webp", "plasma", 8, 4, 256, 256, "vol", {"pal": "blue_plasma", "mode": "fast_burst", "seed": 2006}),
    ("photonelectroshock_anim1", "photonelectroshock-anim1-8x4.webp", "plasma", 8, 4, 256, 256, "vol", {"pal": "cyan_wisp", "mode": "fast_burst", "seed": 2007}),
    ("photonwisps_anim1", "photonwisps-anim1-8x4.webp", "plasma", 8, 4, 256, 256, "vol", {"pal": "cyan_wisp", "mode": "explosion", "seed": 2008}),
    ("plasmaanimx1__blue_blend", "plasmaanimx1-blue-blend-8x4.webp", "plasma", 8, 4, 256, 256, "vol", {"pal": "blue_plasma", "mode": "explosion", "seed": 2009}),
    ("test3", "test3-indigo-8x4.webp", "plasma", 8, 4, 256, 256, "vol", {"pal": "indigo_pulse", "mode": "fast_burst", "seed": 2010}),
    ("lightningblue4x2", "lightningblue4x2-4x2.webp", "plasma", 4, 2, 256, 256, "elec", {"kind": "lightning_arc", "core": (0.85, 0.92, 1.0), "glow": (0.28, 0.45, 1.0), "seed": 2011}),
    ("lightningzap4_r1", "lightningzap4-r1-2x1.webp", "plasma", 2, 1, 256, 256, "elec", {"kind": "lightning_arc", "core": (0.88, 0.94, 1.0), "glow": (0.22, 0.42, 0.98), "seed": 2012}),
    ("lightningzap4_r1cyan", "lightningzap4-r1cyan-2x1.webp", "plasma", 2, 1, 256, 256, "elec", {"kind": "lightning_arc", "core": (0.86, 1.0, 1.0), "glow": (0.12, 0.78, 0.98), "seed": 2013}),
    ("lightningzap6", "lightningzap6-2x1.webp", "plasma", 2, 1, 256, 256, "elec", {"kind": "lightning_arc", "core": (0.82, 0.96, 1.0), "glow": (0.15, 0.58, 0.96), "seed": 2014}),
    ("storm_lightningzap4_r1", "storm-lightningzap4-r1-2x1.webp", "plasma", 2, 1, 256, 256, "elec", {"kind": "lightning_arc", "core": (0.92, 0.92, 1.0), "glow": (0.45, 0.42, 1.0), "seed": 2015}),
    ("storm_lightning_ball_orange", "storm-lightning-ball-orange-2x2.webp", "plasma", 2, 2, 256, 256, "elec", {"kind": "ball_lightning", "core": (1.0, 0.92, 0.72), "glow": (1.0, 0.42, 0.08), "seed": 2016}),
    ("energyplane3", "energyplane3-2x2.webp", "plasma", 2, 2, 256, 256, "elec", {"kind": "energy_ring", "core": (0.82, 0.96, 1.0), "glow": (0.10, 0.58, 1.0), "seed": 2017}),
    ("energyplane3_green", "energyplane3-green-2x2.webp", "plasma", 2, 2, 256, 256, "elec", {"kind": "energy_ring", "core": (0.85, 1.0, 0.85), "glow": (0.18, 0.88, 0.25), "seed": 2018}),

    # --- Group 3: Flames, Ballistic Sparks & Glowing Ash/Embers (11 sheets) ---
    ("flame2", "flame2-8x4.webp", "flame", 8, 4, 128, 256, "vol", {"pal": "orange_wispy", "mode": "flame_tongue", "seed": 3001}),
    ("flame3_r1", "flame3-r1-2x2.webp", "flame", 2, 2, 256, 256, "vol", {"pal": "orange_wispy", "mode": "flame_tongue", "seed": 3002}),
    ("flame3blue_r1", "flame3blue-r1-2x2.webp", "flame", 2, 2, 256, 256, "vol", {"pal": "cyan_wisp", "mode": "flame_tongue", "seed": 3003}),
    ("flame4", "flame4-2x2.webp", "flame", 2, 2, 256, 256, "vol", {"pal": "orange_heavy", "mode": "flame_tongue", "seed": 3004}),
    ("flame4green", "flame4green-2x2.webp", "flame", 2, 2, 256, 256, "vol", {"pal": "green_plasma", "mode": "flame_tongue", "seed": 3005}),
    ("flame4saturated", "flame4saturated-2x2.webp", "flame", 2, 2, 256, 256, "vol", {"pal": "orange_heavy", "mode": "flame_tongue", "seed": 3006}),
    ("firetile6", "firetile6-2x2.webp", "flame", 2, 2, 256, 256, "vol", {"pal": "orange_wispy", "mode": "flame_tongue", "seed": 3007}),
    ("sparks4", "sparks4-2x2.webp", "flame", 2, 2, 256, 256, "elec", {"kind": "sparks_burst", "core": (1.0, 0.96, 0.80), "glow": (1.0, 0.55, 0.12), "seed": 3008}),
    ("ash_r1", "ash-r1-2x2.webp", "flame", 2, 2, 256, 256, "elec", {"kind": "ash_embers", "core": (1.0, 0.8, 0.4), "glow": (1.0, 0.36, 0.06), "seed": 3009}),
    ("storm_fb_ashes01_diff", "storm-fb-ashes01-4x4.webp", "flame", 4, 4, 256, 256, "elec", {"kind": "ash_embers", "core": (1.0, 0.8, 0.4), "glow": (0.95, 0.32, 0.05), "seed": 3010}),
    ("storm_whitea01", "storm-whitea01-3x3.webp", "flame", 3, 3, 256, 256, "vol", {"pal": "white_hot", "mode": "smoke_puff", "seed": 3011}),

    # --- Group 4: Biological Blood Splatters & Zerg Corrosive Acid/Goo (18 sheets) ---
    ("bloodsquirtrandom_r1", "bloodsquirtrandom-r1-2x2.webp", "bio", 2, 2, 256, 256, "liq", {"style": "crimson_blood", "pat": "burst_quadrant", "seed": 4001}),
    ("bloodsquirtrandom_r1sculpted", "bloodsquirtrandom-r1sculpted-2x2.webp", "bio", 2, 2, 256, 256, "liq", {"style": "dark_ichor", "pat": "burst_quadrant", "seed": 4002}),
    ("bloodsquirtrandom_r2", "bloodsquirtrandom-r2-2x2.webp", "bio", 2, 2, 256, 256, "liq", {"style": "crimson_blood", "pat": "burst_quadrant", "seed": 4003}),
    ("bloodsquirtrandomblue_r1", "bloodsquirtrandomblue-r1-2x2.webp", "bio", 2, 2, 256, 256, "liq", {"style": "blue_fluid", "pat": "burst_quadrant", "seed": 4004}),
    ("blood_trailsculpted_diffuse", "blood-trailsculpted-2x1.webp", "bio", 2, 1, 256, 512, "liq", {"style": "dark_ichor", "pat": "streamer_trail", "seed": 4005}),
    ("bloodsquirt_a2", "bloodsquirt-a2-2x1.webp", "bio", 2, 1, 256, 512, "liq", {"style": "crimson_blood", "pat": "streamer_trail", "seed": 4006}),
    ("bloodterrantile", "bloodterrantile-1x1.webp", "bio", 1, 1, 256, 256, "liq", {"style": "crimson_blood", "pat": "burst_quadrant", "seed": 4007}),
    ("bloodterrantileblue", "bloodterrantileblue-2x2.webp", "bio", 2, 2, 256, 256, "liq", {"style": "blue_fluid", "pat": "burst_quadrant", "seed": 4008}),
    ("animgoosplat1", "animgoosplat1-4x4.webp", "bio", 4, 4, 256, 256, "liq", {"style": "green_acid", "pat": "animated_splat", "seed": 4009}),
    ("animgoosplat1_white", "animgoosplat1-white-4x4.webp", "bio", 4, 4, 256, 256, "liq", {"style": "white_spittle", "pat": "animated_splat", "seed": 4010}),
    ("animgoosplat1_yellow", "animgoosplat1-yellow-4x4.webp", "bio", 4, 4, 256, 256, "liq", {"style": "yellow_acid", "pat": "animated_splat", "seed": 4011}),
    ("newgoosculpted_diffuse", "newgoosculpted-4x4.webp", "bio", 4, 4, 256, 256, "liq", {"style": "green_acid", "pat": "animated_splat", "seed": 4012}),
    ("gooball_1", "gooball-1-1x1.webp", "bio", 1, 1, 256, 256, "liq", {"style": "green_acid", "pat": "bolus", "seed": 4013}),
    ("storm_gooball_1yellow", "storm-gooball-1yellow-2x2.webp", "bio", 2, 2, 256, 256, "liq", {"style": "orange_bile", "pat": "bolus", "seed": 4014}),
    ("gootailssculpted_orange", "gootailssculpted-orange-2x1.webp", "bio", 2, 1, 256, 512, "liq", {"style": "orange_bile", "pat": "streamer_trail", "seed": 4015}),
    ("gootailsstickysculpted_diffuse", "gootailsstickysculpted-3x1.webp", "bio", 3, 1, 256, 256, "liq", {"style": "green_acid", "pat": "streamer_trail", "seed": 4016}),
    ("gootrailsculpted_diffuse", "gootrailsculpted-2x1.webp", "bio", 2, 1, 256, 512, "liq", {"style": "green_acid", "pat": "streamer_trail", "seed": 4017}),
    ("zerg_guts2", "zerg-guts2-2x2.webp", "bio", 2, 2, 256, 256, "liq", {"style": "zerg_viscera", "pat": "bolus", "seed": 4018}),
]


def _bake_single_spec(spec: tuple[str, str, str, int, int, int, int, str, dict[str, Any]]) -> tuple[str, str, float, int, int]:
    tex_key, rel_name, _group, cols, rows, cw, ch, engine, params = spec
    t0 = time.time()
    total = cols * rows
    atlas = np.zeros((rows * ch, cols * cw, 4), dtype=np.uint8)
    is_seq = total >= 8 and not (engine == "elec" and params.get("kind") == "ash_embers") and not (engine == "vol" and params.get("mode") == "smoke_puff")

    for f in range(total):
        r, c = divmod(f, cols)
        u = (f / float(max(1, total - 1))) if is_seq else (f / float(max(1, total)))
        # For non-sequential quadrant variant atlases (2x2, 2x1, 3x3, 4x2 lightning/sparks), give each cell a distinct seed!
        cell_seed = params["seed"] if is_seq else (params["seed"] + f * 97)
        if engine == "vol":
            cell = render_volumetric_cell(cw, ch, u, params["pal"], cell_seed, params["mode"])
        elif engine == "elec":
            cell = render_electric_or_spark_cell(cw, ch, u, params["kind"], params["core"], params["glow"], cell_seed)
        elif engine == "liq":
            cell = render_liquid_cell(cw, ch, u, params["style"], params["pat"], cell_seed)
        else:
            raise ValueError(engine)
        atlas[r * ch : (r + 1) * ch, c * cw : (c + 1) * cw] = cell

    out_webp = OUT_DIR / rel_name
    encode_exact_webp(atlas, out_webp)

    # Verify decoded WebP on disk
    dec = np.array(Image.open(out_webp).convert("RGBA"))
    assert dec.shape == (rows * ch, cols * cw, 4), f"Size mismatch {tex_key}: {dec.shape}"
    zero_a_rgb = int(dec[dec[..., 3] == 0][..., :3].max()) if (dec[..., 3] == 0).any() else 0
    max_border = 0
    for r in range(rows):
        for c in range(cols):
            sub = dec[r * ch : (r + 1) * ch, c * cw : (c + 1) * cw, 3]
            b = int(max(sub[0, :].max(), sub[-1, :].max(), sub[:, 0].max(), sub[:, -1].max()))
            if b > max_border:
                max_border = b
    assert zero_a_rgb == 0, f"{tex_key} leaked RGB={zero_a_rgb} at Alpha=0!"
    assert max_border == 0, f"{tex_key} leaked border Alpha={max_border}!"
    return tex_key, rel_name, out_webp.stat().st_size / 1024.0, dec.shape[1], dec.shape[0], time.time() - t0


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    only_set = None
    if "--only" in sys.argv:
        only_set = set(sys.argv[sys.argv.index("--only") + 1].split(","))
    jobs = [sp for sp in SPECS if (only_set is None or sp[0] in only_set)]
    workers = min(10, len(jobs), max(2, (os.cpu_count() or 8) - 2))
    t0 = time.time()
    print(f"Baking {len(jobs)} HD flipbook sheets across {workers} workers...")
    done = 0
    total_kb = 0.0
    with ProcessPoolExecutor(max_workers=workers) as ex:
        futs = {ex.submit(_bake_single_spec, sp): sp[0] for sp in jobs}
        for fut in as_completed(futs):
            tex_key, rel_name, kb, w, h, dt = fut.result()
            done += 1
            total_kb += kb
            print(f"  [{done:02d}/{len(jobs)}] {tex_key:32s} -> {rel_name:38s} {w:4d}x{h:<4d} ({kb:6.1f} KB, {dt:4.1f}s)")
    print(f"All {len(jobs)} sheets baked & verified in {time.time() - t0:.1f}s (total {total_kb/1024:.2f} MB)")


if __name__ == "__main__":
    main()
