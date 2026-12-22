#!/usr/bin/env python3
"""
Deterministic Next-Gen HD Single-Frame Combat VFX Baker (v02).
Generates 34 high-resolution (256x1024, 256x512, 512x512) .webp textures under
`assets/vfx/flipbooks/02/singles/` replacing legacy 16x128 / 64x64 / 64x128 / 128x128
SC2 CASC single-frame sprites:
  - Supersonic Gauss & plasma tracers (`firestreak7*`, `firestreak8red`)
  - Continuous collimated beams (`lazerbeam1_*`, `energywave1_blue6`)
  - Self-contained tachyon & plasma bolts (`lazerbolt1_*`, `plasma_bolt1_blue`)
  - Supersonic Mach-diamond muzzle blast cone (`gunflash1`)
  - 2x SSAA recursive Lichtenberg electric & psionic arcs (`lightning*`)
  - Volumetric Beer-Lambert 40-deg self-shadowed smoke, Vespene vapor, dust, flares & rings
"""

from __future__ import annotations
import math
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter

REPO_ROOT = Path(__file__).resolve().parents[4]
OUT_DIR = REPO_ROOT / "assets/vfx/flipbooks/02/singles"


def smoothstep(e0: float, e1: float, x: np.ndarray) -> np.ndarray:
    if e0 > e1:
        t = np.clip((e0 - x) / max(1e-6, e0 - e1), 0.0, 1.0)
        return t * t * (3.0 - 2.0 * t)
    t = np.clip((x - e0) / max(1e-6, e1 - e0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def fbm2d(h: int, w: int, octaves: int = 5, base_freq: int = 4, seed: int = 1, periodic_y: bool = False) -> np.ndarray:
    rng = np.random.default_rng(seed)
    acc = np.zeros((h, w), dtype=np.float32)
    amp = 0.55
    total_amp = 0.0
    freq = base_freq
    for _ in range(octaves):
        gh = max(2, freq * (h // max(1, w)) if h > w else freq)
        gw = max(2, freq)
        grid = rng.random((gh, gw), dtype=np.float32)
        if periodic_y:
            grid = np.vstack([grid, grid[:1, :]])
        else:
            grid = np.pad(grid, ((0, 1), (0, 0)), mode="edge")
        grid = np.pad(grid, ((0, 0), (0, 1)), mode="edge")
        img = Image.fromarray((grid * 255.0).astype(np.uint8), mode="L").resize((w, h), resample=Image.Resampling.BICUBIC)
        acc += (np.asarray(img, dtype=np.float32) / 255.0) * amp
        total_amp += amp
        amp *= 0.52
        freq *= 2
    return acc / max(1e-6, total_amp)


def curl_warped_fbm(h: int, w: int, seed: int, warp_strength: float = 0.16, base_freq: int = 4) -> np.ndarray:
    base = fbm2d(h, w, octaves=6, base_freq=base_freq, seed=seed)
    wx = fbm2d(h, w, octaves=4, base_freq=base_freq, seed=seed + 31) - 0.5
    wy = fbm2d(h, w, octaves=4, base_freq=base_freq, seed=seed + 67) - 0.5
    yy, xx = np.meshgrid(np.arange(h, dtype=np.float32), np.arange(w, dtype=np.float32), indexing="ij")
    sx = np.clip(np.round(xx + wx * w * warp_strength).astype(np.int32), 0, w - 1)
    sy = np.clip(np.round(yy + wy * h * warp_strength).astype(np.int32), 0, h - 1)
    return 0.65 * base[sy, sx] + 0.35 * fbm2d(h, w, octaves=5, base_freq=base_freq * 2, seed=seed + 101)[sy, sx]


def finalize_rgba(
    rgb: np.ndarray,
    alpha: np.ndarray,
    premultiply: bool,
    zero_all_borders: bool = True,
) -> Image.Image:
    h, w = alpha.shape
    lat = np.ones((h, w), dtype=np.float32)
    bx = max(3, w // 32)
    tx = np.linspace(0.0, 1.0, bx, dtype=np.float32)
    fx = tx * tx * (3.0 - 2.0 * tx)
    lat[:, :bx] *= fx[None, :]
    lat[:, -bx:] *= fx[None, ::-1]
    if zero_all_borders:
        by = max(3, h // 32)
        ty = np.linspace(0.0, 1.0, by, dtype=np.float32)
        fy = ty * ty * (3.0 - 2.0 * ty)
        lat[:by, :] *= fy[:, None]
        lat[-by:, :] *= fy[::-1, None]

    a = np.clip(alpha * lat, 0.0, 1.0)
    a[:, 0] = 0.0
    a[:, -1] = 0.0
    if zero_all_borders:
        a[0, :] = 0.0
        a[-1, :] = 0.0

    c = np.clip(rgb, 0.0, 1.0)
    if premultiply:
        c = c * a[..., None]

    a_u8 = np.round(a * 255.0).astype(np.uint8)
    zero_mask = a_u8 == 0
    c_u8 = np.round(c * 255.0).astype(np.uint8)
    c_u8[zero_mask] = 0
    if premultiply:
        c_u8 = np.minimum(c_u8, a_u8[..., None])

    assert int(a_u8[:, 0].max()) == 0 and int(a_u8[:, -1].max()) == 0
    if zero_all_borders:
        assert int(a_u8[0, :].max()) == 0 and int(a_u8[-1, :].max()) == 0
    assert int(c_u8[zero_mask].max()) == 0 if zero_mask.any() else True

    rgba = np.dstack([c_u8, a_u8])
    return Image.fromarray(rgba, mode="RGBA")


def bake_tracer(core_rgb: tuple[float, float, float], halo_rgb: tuple[float, float, float], seed: int, hot_alpha: float = 1.0) -> Image.Image:
    w, h = 256, 1024
    # row 0 = V=1 (leading supersonic shock head), row h-1 = V=0 (decaying wake tail)
    v = 1.0 - np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None]
    u = np.abs(np.linspace(-1.0, 1.0, w, dtype=np.float32))[None, :]

    head_rise = smoothstep(1.0, 0.87, v)  # 0 at v=1.0 -> 1.0 peak at v=0.87
    tail_decay = np.power(smoothstep(0.0, 0.88, v), 1.55)
    long_env = head_rise * tail_decay

    # Tapered shock-cone width: bulbous near v=0.86, razor-thin wake toward v=0
    half_w = 0.09 + 0.34 * np.power(np.clip(v, 0.0, 1.0), 0.75) * smoothstep(1.0, 0.84, v * 0.98)
    rn = u / np.maximum(0.03, half_w)

    striation = fbm2d(h, w, octaves=4, base_freq=6, seed=seed)
    micro = 0.84 + 0.30 * striation

    core = np.exp(-np.power(rn * 3.1, 2.0)) * long_env
    inner = np.exp(-np.power(rn * 1.45, 1.75)) * long_env * micro
    corona = np.exp(-np.power(rn * 0.82, 1.55)) * np.power(long_env, 0.85) * (0.72 + 0.45 * striation)

    alpha = np.clip((core * 1.05 + inner * 0.72 + corona * 0.38) * hot_alpha, 0.0, 1.0)
    rgb = np.zeros((h, w, 3), dtype=np.float32)
    for ch in range(3):
        rgb[..., ch] = (
            halo_rgb[ch] * (0.45 + 0.55 * inner)
            + (core_rgb[ch] - halo_rgb[ch]) * np.clip(core * 1.35 + inner * 0.35, 0.0, 1.0)
        )
    return finalize_rgba(rgb, alpha, premultiply=False, zero_all_borders=True)


def bake_continuous_beam(
    core_rgb: tuple[float, float, float],
    mid_rgb: tuple[float, float, float],
    outer_rgb: tuple[float, float, float],
    seed: int,
    standing_wave: bool = False,
) -> Image.Image:
    w, h = 256, 1024
    v = np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None]
    x = np.linspace(-1.0, 1.0, w, dtype=np.float32)[None, :]
    u = np.abs(x)

    noise = fbm2d(h, w, octaves=5, base_freq=4, seed=seed, periodic_y=True)
    helix1 = np.exp(-np.power((x - 0.24 * np.sin(v * math.tau * 3.0)) * 7.5, 2.0))
    helix2 = np.exp(-np.power((x + 0.22 * np.sin(v * math.tau * 4.0 + 1.1)) * 8.0, 2.0))

    wave_mod = 1.0
    if standing_wave:
        wave_mod = 0.62 + 0.38 * (0.5 + 0.5 * np.cos(v * math.tau * 6.0))

    core = np.exp(-np.power(u * 6.2, 2.0)) * wave_mod
    sheath = np.exp(-np.power(u * 2.55, 1.75)) * (0.82 + 0.34 * noise) * wave_mod
    corona = np.exp(-np.power(u * 1.35, 1.65)) * (0.68 + 0.48 * noise)
    filaments = (helix1 * 0.42 + helix2 * 0.36) * (0.75 + 0.45 * noise)

    alpha = np.clip(core * 1.0 + sheath * 0.76 + filaments * 0.55 + corona * 0.34, 0.0, 1.0)
    rgb = np.zeros((h, w, 3), dtype=np.float32)
    t_mid = np.clip(sheath + filaments * 0.8, 0.0, 1.0)
    t_core = np.clip(core * 1.25 + filaments * 0.35, 0.0, 1.0)
    for ch in range(3):
        c = outer_rgb[ch] * (1.0 - t_mid) + mid_rgb[ch] * t_mid
        rgb[..., ch] = c * (1.0 - t_core) + core_rgb[ch] * t_core
    return finalize_rgba(rgb, alpha, premultiply=False, zero_all_borders=False)


def bake_laser_bolt_lines(
    core_rgb: tuple[float, float, float],
    line_rgb: tuple[float, float, float],
    outer_rgb: tuple[float, float, float],
    seed: int,
) -> Image.Image:
    w, h = 256, 1024
    v = 1.0 - np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None]
    x = np.linspace(-1.0, 1.0, w, dtype=np.float32)[None, :]
    u = np.abs(x)

    long_env = smoothstep(0.0, 0.14, v) * smoothstep(1.0, 0.88, v)
    line_env = smoothstep(0.05, 0.22, v) * smoothstep(0.97, 0.80, v)
    noise = fbm2d(h, w, octaves=4, base_freq=5, seed=seed)

    core = np.exp(-np.power(u * 6.8, 2.0)) * long_env
    side_lines = np.exp(-np.power((u - 0.34) * 14.5, 2.0)) * line_env * (0.82 + 0.32 * noise)
    sheath = np.exp(-np.power(u * 2.1, 1.7)) * long_env * (0.78 + 0.34 * noise)

    alpha = np.clip(core * 1.05 + side_lines * 0.85 + sheath * 0.56, 0.0, 1.0)
    rgb = np.zeros((h, w, 3), dtype=np.float32)
    t_line = np.clip(sheath * 0.7 + side_lines, 0.0, 1.0)
    t_core = np.clip(core * 1.2 + side_lines * 0.35, 0.0, 1.0)
    for ch in range(3):
        c = outer_rgb[ch] * (1.0 - t_line) + line_rgb[ch] * t_line
        rgb[..., ch] = c * (1.0 - t_core) + core_rgb[ch] * t_core
    return finalize_rgba(rgb, alpha, premultiply=False, zero_all_borders=True)


def bake_plasma_bolt_blue(seed: int) -> Image.Image:
    w, h = 256, 1024
    v = 1.0 - np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None]
    x = np.linspace(-1.0, 1.0, w, dtype=np.float32)[None, :]
    u = np.abs(x)

    # Bright comet head centered at v = 0.82 + turbulent ionized wake toward v = 0
    head_d = np.sqrt(np.power(u / 0.44, 2.0) + np.power((v - 0.82) / 0.13, 2.0))
    head = np.exp(-np.power(head_d * 1.65, 2.0))

    wake_env = smoothstep(0.0, 0.80, v) * smoothstep(0.95, 0.76, v)
    turb = curl_warped_fbm(h, w, seed=seed, warp_strength=0.14, base_freq=5)
    wake_w = 0.14 + 0.28 * np.power(np.clip(v / 0.84, 0.0, 1.0), 0.7)
    wake = np.exp(-np.power(u / wake_w, 1.8)) * np.power(wake_env, 1.25) * (0.62 + 0.65 * turb)

    alpha = np.clip(head * 1.05 + wake * 0.82, 0.0, 1.0)
    t_core = np.clip(np.exp(-np.power(head_d * 2.7, 2.0)) + wake * 0.28, 0.0, 1.0)
    rgb = np.zeros((h, w, 3), dtype=np.float32)
    outer = (0.14, 0.46, 0.98)
    core = (0.86, 0.98, 1.0)
    for ch in range(3):
        rgb[..., ch] = outer[ch] * (1.0 - t_core) + core[ch] * t_core
    return finalize_rgba(rgb, alpha, premultiply=False, zero_all_borders=True)


def bake_gunflash(seed: int) -> Image.Image:
    w, h = 512, 512
    # V=0 (row h-1) = barrel muzzle throat; V=1 (row 0) = forward supersonic flame needle tip
    v = 1.0 - np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None]
    x = np.linspace(-1.0, 1.0, w, dtype=np.float32)[None, :]
    u = np.abs(x)

    turb = curl_warped_fbm(h, w, seed=seed, warp_strength=0.10, base_freq=5)
    # Bell-to-needle supersonic blast envelope matching empirical CASC gunflash1 profile
    throat = smoothstep(0.0, 0.07, v)
    tip_fade = smoothstep(0.98, 0.72, v)
    plume_w = 0.56 * np.sin(np.clip(v / 0.96, 0.0, 1.0) * math.pi * 0.86 + 0.14) * (1.0 - 0.68 * smoothstep(0.45, 0.96, v))
    plume_w = np.maximum(0.035, plume_w)

    jet = np.exp(-np.power(u / plume_w, 1.85)) * throat * tip_fade * (0.76 + 0.42 * turb)
    # Two internal supersonic Mach shock diamonds at v=0.24 and v=0.48 + radial muzzle brake flash lobes at v=0.16
    d1 = np.exp(-np.power(u / 0.14, 2.0) - np.power((v - 0.24) / 0.10, 2.0))
    d2 = np.exp(-np.power(u / 0.10, 2.0) - np.power((v - 0.50) / 0.13, 2.0))
    lobe = np.exp(-np.power((v - 0.18) / 0.075, 2.0)) * np.exp(-np.power(u / 0.74, 2.2)) * 0.75
    needle = np.exp(-np.power(u / 0.055, 2.0)) * throat * smoothstep(0.99, 0.80, v)

    alpha = np.clip(jet * 0.86 + lobe + (d1 + d2 * 0.85 + needle * 0.9) * 0.95, 0.0, 1.0)
    heat = np.clip(d1 + d2 * 0.85 + needle + jet * 0.35, 0.0, 1.0)
    rgb = np.zeros((h, w, 3), dtype=np.float32)
    warm_outer = (1.0, 0.52, 0.14)
    hot_core = (1.0, 0.97, 0.86)
    for ch in range(3):
        rgb[..., ch] = warm_outer[ch] * (1.0 - heat) + hot_core[ch] * heat
    return finalize_rgba(rgb, alpha, premultiply=False, zero_all_borders=True)


def render_lichtenberg_arc(
    w: int,
    h: int,
    core_rgb: tuple[float, float, float],
    glow_rgb: tuple[float, float, float],
    seed: int,
    continuous_ends: bool,
    strands: int = 2,
    branch_prob: float = 0.35,
    peak_alpha: float = 1.0,
) -> Image.Image:
    # 2x SSAA distance-field accumulation for razor-sharp anti-aliased electric filaments
    sw, sh = w * 2, h * 2
    rng = np.random.default_rng(seed)
    segments: list[tuple[float, float, float, float, float]] = []

    def subdivide(x0: float, y0: float, x1: float, y1: float, disp: float, weight: float, depth: int) -> None:
        if depth <= 0:
            segments.append((x0, y0, x1, y1, weight))
            return
        mx = 0.5 * (x0 + x1) + float(rng.normal(0.0, disp))
        mx = float(np.clip(mx, 0.16 * sw, 0.84 * sw))
        my = 0.5 * (y0 + y1)
        subdivide(x0, y0, mx, my, disp * 0.54, weight, depth - 1)
        subdivide(mx, my, x1, y1, disp * 0.54, weight, depth - 1)
        if depth >= 3 and rng.random() < branch_prob:
            bx = float(np.clip(mx + rng.uniform(-0.26, 0.26) * sw, 0.12 * sw, 0.88 * sw))
            by = float(np.clip(my + (y1 - y0) * rng.uniform(0.32, 0.72), 0.06 * sh, 0.94 * sh))
            subdivide(mx, my, bx, by, disp * 0.42, weight * 0.56, depth - 2)

    y_start = 0.0 if continuous_ends else 0.09 * sh
    y_end = float(sh - 1) if continuous_ends else 0.91 * sh
    for s in range(strands):
        x_s = 0.5 * sw + (0.0 if continuous_ends else float(rng.uniform(-0.06, 0.06) * sw))
        x_e = 0.5 * sw + (0.0 if continuous_ends else float(rng.uniform(-0.06, 0.06) * sw))
        w0 = 1.0 if s == 0 else 0.68
        subdivide(x_s, y_start, x_e, y_end, disp=0.11 * sw, weight=w0, depth=6)

    yy, xx = np.meshgrid(np.arange(sh, dtype=np.float32), np.arange(sw, dtype=np.float32), indexing="ij")
    core_acc = np.zeros((sh, sw), dtype=np.float32)
    glow_acc = np.zeros((sh, sw), dtype=np.float32)

    core_r = max(1.6, sw * 0.0075)
    glow_r = max(7.0, sw * 0.048)

    for x0, y0, x1, y1, wt in segments:
        pad = glow_r * 2.6
        ix0 = max(0, int(min(x0, x1) - pad))
        ix1 = min(sw, int(max(x0, x1) + pad) + 1)
        iy0 = max(0, int(min(y0, y1) - pad))
        iy1 = min(sh, int(max(y0, y1) + pad) + 1)
        if ix0 >= ix1 or iy0 >= iy1:
            continue
        px = xx[iy0:iy1, ix0:ix1]
        py = yy[iy0:iy1, ix0:ix1]
        dx, dy = x1 - x0, y1 - y0
        seg_len2 = max(1e-4, dx * dx + dy * dy)
        t = np.clip(((px - x0) * dx + (py - y0) * dy) / seg_len2, 0.0, 1.0)
        dist2 = (px - (x0 + t * dx)) ** 2 + (py - (y0 + t * dy)) ** 2
        core_acc[iy0:iy1, ix0:ix1] = np.maximum(
            core_acc[iy0:iy1, ix0:ix1],
            wt * np.exp(-dist2 / (2.0 * (core_r * (0.65 + 0.35 * wt)) ** 2)),
        )
        glow_acc[iy0:iy1, ix0:ix1] += (wt * 0.42) * np.exp(-dist2 / (2.0 * (glow_r * (0.7 + 0.3 * wt)) ** 2))

    # 2x2 box downsample to target resolution
    core = core_acc.reshape(h, 2, w, 2).mean(axis=(1, 3))
    glow = np.clip(glow_acc.reshape(h, 2, w, 2).mean(axis=(1, 3)), 0.0, 1.25)
    alpha = np.clip((core * 1.05 + glow * 0.62) * peak_alpha, 0.0, 1.0)
    t_core = np.clip(core * 1.15, 0.0, 1.0)
    rgb = np.zeros((h, w, 3), dtype=np.float32)
    for ch in range(3):
        rgb[..., ch] = glow_rgb[ch] * (1.0 - t_core) + core_rgb[ch] * t_core
    return finalize_rgba(rgb, alpha, premultiply=False, zero_all_borders=not continuous_ends)


def bake_volumetric_smoke(
    lit_rgb: tuple[float, float, float],
    shadow_rgb: tuple[float, float, float],
    peak_alpha: float,
    seed: int,
    wispy: bool = False,
    premultiply: bool = True,
) -> Image.Image:
    w, h = 512, 512
    yy, xx = np.meshgrid(
        np.linspace(-1.0, 1.0, h, dtype=np.float32),
        np.linspace(-1.0, 1.0, w, dtype=np.float32),
        indexing="ij",
    )
    r = np.sqrt(xx * xx + yy * yy)
    ang = np.arctan2(yy, xx)

    turb = curl_warped_fbm(h, w, seed=seed, warp_strength=0.22 if wispy else 0.16, base_freq=4)
    fine = fbm2d(h, w, octaves=5, base_freq=9, seed=seed + 19)

    lobe_mod = 0.80 + 0.16 * np.sin(ang * 3.0 + seed) + 0.10 * np.cos(ang * 5.0 - seed * 0.7)
    rad_falloff = 1.0 - smoothstep(0.18, 0.88, r / lobe_mod)

    if wispy:
        ridges = 1.0 - np.abs(2.0 * turb - 1.0)
        density = np.power(np.clip(ridges * 0.78 + fine * 0.34 - 0.18, 0.0, 1.0), 1.45) * rad_falloff
    else:
        billow = np.clip(turb * 0.76 + fine * 0.28, 0.0, 1.0)
        density = smoothstep(0.20, 0.82, billow * (0.45 + 0.85 * rad_falloff)) * rad_falloff

    # 3D pseudo-height normal + 40-deg top-left Beer-Lambert directional self-shadowing
    z_dome = np.sqrt(np.clip(1.0 - np.minimum(1.0, r * 1.12) ** 2, 0.0, 1.0)) * 0.55 + density * 0.45
    gy, gx = np.gradient(z_dome)
    nx, ny, nz = -gx * 95.0, -gy * 95.0, np.ones_like(z_dome)
    nlen = np.sqrt(nx * nx + ny * ny + nz * nz)
    nx, ny, nz = nx / nlen, ny / nlen, nz / nlen
    # Stage key light from upper-left (-0.52, -0.58, 0.63)
    ndotl = np.clip(nx * (-0.52) + ny * (-0.58) + nz * 0.63, 0.0, 1.0)

    # Beer-Lambert optical thickness along key-light direction
    occ = np.zeros_like(density)
    for step in (6, 14, 26, 42):
        sy = np.clip(np.arange(h)[:, None] - int(step * 0.75), 0, h - 1)
        sx = np.clip(np.arange(w)[None, :] - int(step * 0.68), 0, w - 1)
        occ += density[sy, sx] * 0.25
    transmittance = np.exp(-occ * (1.65 if not wispy else 1.15))
    shade = np.clip(0.25 + 0.75 * (0.55 * ndotl + 0.45 * transmittance), 0.0, 1.0)

    alpha = np.clip(density * peak_alpha, 0.0, 1.0)
    rgb = np.zeros((h, w, 3), dtype=np.float32)
    for ch in range(3):
        rgb[..., ch] = shadow_rgb[ch] * (1.0 - shade) + lit_rgb[ch] * shade
    return finalize_rgba(rgb, alpha, premultiply=premultiply, zero_all_borders=True)


def bake_flare(core_rgb: tuple[float, float, float], halo_rgb: tuple[float, float, float], seed: int) -> Image.Image:
    w, h = 512, 512
    yy, xx = np.meshgrid(
        np.linspace(-1.0, 1.0, h, dtype=np.float32),
        np.linspace(-1.0, 1.0, w, dtype=np.float32),
        indexing="ij",
    )
    r = np.sqrt(xx * xx + yy * yy)
    ang = np.arctan2(yy, xx)

    rays = 0.82 + 0.18 * np.power(0.5 + 0.5 * np.cos(ang * 8.0 + seed), 3.0)
    anamorphic = np.exp(-np.power(yy * 13.0, 2.0)) * np.exp(-np.power(xx * 2.1, 2.0)) * 0.55
    star_v = np.exp(-np.power(xx * 16.0, 2.0)) * np.exp(-np.power(yy * 2.6, 2.0)) * 0.35
    core = np.exp(-np.power(r * 5.2, 2.0))
    halo = np.exp(-np.power(r * 2.05, 1.65)) * rays * (1.0 - smoothstep(0.68, 0.96, r))

    alpha = np.clip(core * 1.05 + halo * 0.68 + anamorphic + star_v, 0.0, 1.0) * (1.0 - smoothstep(0.76, 0.98, r))
    t_core = np.clip(core * 1.2 + (anamorphic + star_v) * 0.65, 0.0, 1.0)
    rgb = np.zeros((h, w, 3), dtype=np.float32)
    for ch in range(3):
        rgb[..., ch] = halo_rgb[ch] * (1.0 - t_core) + core_rgb[ch] * t_core
    return finalize_rgba(rgb, alpha, premultiply=False, zero_all_borders=True)


def bake_energy_ring(
    core_rgb: tuple[float, float, float],
    outer_rgb: tuple[float, float, float],
    ring_r: float,
    ring_sigma: float,
    seed: int,
) -> Image.Image:
    w, h = 512, 512
    yy, xx = np.meshgrid(
        np.linspace(-1.0, 1.0, h, dtype=np.float32),
        np.linspace(-1.0, 1.0, w, dtype=np.float32),
        indexing="ij",
    )
    r = np.sqrt(xx * xx + yy * yy)
    noise = fbm2d(h, w, octaves=5, base_freq=6, seed=seed)

    shock = np.exp(-np.power((r - ring_r) / ring_sigma, 2.0))
    wake = np.exp(-np.power((r - ring_r * 0.86) / (ring_sigma * 2.4), 2.0)) * (0.55 + 0.65 * noise)
    alpha = np.clip((shock * 0.95 + wake * 0.48) * (1.0 - smoothstep(0.84, 0.98, r)), 0.0, 1.0)
    t_core = np.clip(shock * 1.1, 0.0, 1.0)
    rgb = np.zeros((h, w, 3), dtype=np.float32)
    for ch in range(3):
        rgb[..., ch] = outer_rgb[ch] * (1.0 - t_core) + core_rgb[ch] * t_core
    return finalize_rgba(rgb, alpha, premultiply=True, zero_all_borders=True)


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    # (key, filename_stem, image, continuous_ends)
    specs: list[tuple[str, str, Image.Image, bool]] = [
        # 1. Supersonic tracers (256x1024)
        ("firestreak7", "firestreak7", bake_tracer((1.0, 0.96, 0.82), (0.98, 0.56, 0.16), seed=101), False),
        ("firestreak7blue", "firestreak7blue", bake_tracer((0.88, 0.98, 1.0), (0.14, 0.62, 1.0), seed=102), False),
        ("firestreak7green", "firestreak7green", bake_tracer((0.90, 1.0, 0.82), (0.24, 0.90, 0.22), seed=103), False),
        ("firestreak8red", "firestreak8red", bake_tracer((1.0, 0.88, 0.86), (0.96, 0.14, 0.16), seed=104), False),
        # 2. Continuous collimated beams (256x1024)
        ("lazerbeam1_blue1_blend7b", "lazerbeam1-blue1-blend7b", bake_continuous_beam((0.92, 0.99, 1.0), (0.22, 0.76, 1.0), (0.06, 0.34, 0.88), seed=201), True),
        ("lazerbeam1_orange1_blend6", "lazerbeam1-orange1-blend6", bake_continuous_beam((1.0, 0.97, 0.86), (1.0, 0.62, 0.20), (0.86, 0.28, 0.06), seed=202), True),
        ("energywave1_blue6", "energywave1-blue6", bake_continuous_beam((0.84, 0.97, 1.0), (0.18, 0.68, 0.98), (0.05, 0.26, 0.72), seed=203, standing_wave=True), True),
        # 3. Self-contained laser & plasma bolts (256x1024)
        ("lazerbolt1_blue_lines1", "lazerbolt1-blue-lines1", bake_laser_bolt_lines((0.92, 0.99, 1.0), (0.24, 0.76, 1.0), (0.08, 0.36, 0.92), seed=301), False),
        ("lazerbolt1_orange_lines1", "lazerbolt1-orange-lines1", bake_laser_bolt_lines((1.0, 0.96, 0.84), (1.0, 0.54, 0.18), (0.88, 0.24, 0.08), seed=302), False),
        ("plasma_bolt1_blue", "plasma-bolt1-blue", bake_plasma_bolt_blue(seed=303), False),
        # 4. Supersonic Mach muzzle flash cone (512x512)
        ("gunflash1", "gunflash1", bake_gunflash(seed=401), False),
        # 5. 2x SSAA Lichtenberg electric & psionic arcs
        ("lightning3", "lightning3", render_lichtenberg_arc(256, 512, (0.90, 0.99, 1.0), (0.16, 0.68, 0.98), seed=501, continuous_ends=True, strands=2), True),
        ("lightning3_orange", "lightning3-orange", render_lichtenberg_arc(256, 512, (1.0, 0.96, 0.82), (0.98, 0.56, 0.14), seed=502, continuous_ends=True, strands=2), True),
        ("lightning4b_purple", "lightning4b-purple", render_lichtenberg_arc(256, 1024, (0.95, 0.88, 1.0), (0.48, 0.26, 0.96), seed=503, continuous_ends=True, strands=2), True),
        ("lightning_6", "lightning-6", render_lichtenberg_arc(256, 512, (0.92, 0.98, 1.0), (0.36, 0.72, 0.98), seed=504, continuous_ends=True, strands=3, peak_alpha=0.88), True),
        ("lightning_7", "lightning-7", render_lichtenberg_arc(256, 512, (0.90, 0.92, 1.0), (0.32, 0.42, 0.96), seed=505, continuous_ends=False, strands=2, branch_prob=0.48), False),
        ("lightning_8", "lightning-8", render_lichtenberg_arc(256, 1024, (0.92, 0.99, 1.0), (0.20, 0.72, 1.0), seed=506, continuous_ends=True, strands=2), True),
        ("lightning_10b_swarm", "lightning-10b-swarm", render_lichtenberg_arc(256, 512, (0.82, 0.96, 1.0), (0.22, 0.58, 0.92), seed=507, continuous_ends=False, strands=2, branch_prob=0.55, peak_alpha=0.72), False),
        # 6. Vespene gas & geyser steam (512x512, calibrated to emitVespeneSmoke HDR c0..c2)
        ("geysersteam_diffuse", "geysersteam-diffuse", bake_volumetric_smoke((0.36, 0.54, 0.20), (0.16, 0.28, 0.09), peak_alpha=0.82, seed=601, wispy=False, premultiply=False), False),
        ("smokewispy9green", "smokewispy9green", bake_volumetric_smoke((0.34, 0.44, 0.26), (0.16, 0.22, 0.12), peak_alpha=0.58, seed=602, wispy=True, premultiply=False), False),
        # 7. Volumetric Beer-Lambert self-shadowed smoke, clouds & dust (512x512, premultiplied)
        ("smokewispy1", "smokewispy1", bake_volumetric_smoke((0.68, 0.70, 0.72), (0.34, 0.36, 0.38), peak_alpha=0.68, seed=701, wispy=True, premultiply=True), False),
        ("largesmoke1", "largesmoke1", bake_volumetric_smoke((0.58, 0.58, 0.59), (0.24, 0.25, 0.27), peak_alpha=0.86, seed=702, wispy=False, premultiply=True), False),
        ("largesmoke1b", "largesmoke1b", bake_volumetric_smoke((0.62, 0.62, 0.63), (0.27, 0.28, 0.30), peak_alpha=0.76, seed=703, wispy=False, premultiply=True), False),
        ("largesmoke2", "largesmoke2", bake_volumetric_smoke((0.54, 0.55, 0.56), (0.21, 0.22, 0.24), peak_alpha=0.90, seed=704, wispy=False, premultiply=True), False),
        ("smoke1", "smoke1", bake_volumetric_smoke((0.46, 0.46, 0.47), (0.20, 0.20, 0.22), peak_alpha=0.52, seed=705, wispy=False, premultiply=True), False),
        ("smoke2", "smoke2", bake_volumetric_smoke((0.47, 0.48, 0.48), (0.21, 0.22, 0.23), peak_alpha=0.52, seed=706, wispy=False, premultiply=True), False),
        ("smoke4", "smoke4", bake_volumetric_smoke((0.84, 0.85, 0.86), (0.48, 0.50, 0.53), peak_alpha=0.76, seed=707, wispy=False, premultiply=True), False),
        ("cloudsa1", "cloudsa1", bake_volumetric_smoke((0.36, 0.36, 0.38), (0.16, 0.16, 0.18), peak_alpha=0.38, seed=709, wispy=False, premultiply=True), False),
        ("dust3", "dust3", bake_volumetric_smoke((0.42, 0.39, 0.35), (0.20, 0.18, 0.16), peak_alpha=0.48, seed=710, wispy=False, premultiply=True), False),
        # 8. Anamorphic optical flares & shockwave energy rings (512x512)
        ("flare1_blue", "flare1-blue", bake_flare((0.92, 0.98, 1.0), (0.22, 0.58, 1.0), seed=801), False),
        ("flare1_orange4", "flare1-orange4", bake_flare((1.0, 0.96, 0.84), (0.98, 0.48, 0.16), seed=802), False),
        ("energyring1", "energyring1", bake_energy_ring((0.66, 0.94, 1.0), (0.08, 0.42, 0.86), ring_r=0.66, ring_sigma=0.055, seed=803), False),
        ("energyring3", "energyring3", bake_energy_ring((0.74, 0.96, 1.0), (0.14, 0.54, 0.92), ring_r=0.70, ring_sigma=0.042, seed=804), False),
    ]

    total_bytes = 0
    for key, stem, img, cont in specs:
        out_path = OUT_DIR / f"{stem}.webp"
        img.save(out_path, format="WEBP", lossless=True, exact=True, method=6)
        sz = out_path.stat().st_size
        total_bytes += sz
        dec = np.asarray(Image.open(out_path).convert("RGBA"))
        assert int(dec[..., 3].max()) >= 50, f"{key} peak alpha too low: {int(dec[..., 3].max())}"
        assert float(dec[..., 3].mean()) >= 2.0, f"{key} mean alpha too low: {float(dec[..., 3].mean())}"
        assert int(dec[:, 0, 3].max()) == 0 and int(dec[:, -1, 3].max()) == 0, f"{key} lateral border alpha != 0"
        if not cont:
            assert int(dec[0, :, 3].max()) == 0 and int(dec[-1, :, 3].max()) == 0, f"{key} vertical border alpha != 0"
        zmask = dec[..., 3] == 0
        assert (int(dec[zmask][..., :3].max()) == 0 if zmask.any() else True), f"{key} zero-alpha RGB leak!"
        print(f"[OK] {key:28s} -> {out_path.name:30s} {img.size[0]:4d}x{img.size[1]:<4d} peakA={int(dec[...,3].max()):3d} ({sz/1024:6.1f} KB)")

    print(f"\nBaked {len(specs)} lossless HD single-frame VFX textures ({total_bytes / (1024*1024):.2f} MB total).")


if __name__ == "__main__":
    main()
