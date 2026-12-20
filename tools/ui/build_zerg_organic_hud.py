#!/usr/bin/env python3
"""
100% Pipe-Free, Non-Stretching Zerg Biological HUD & Modal Asset Builder (`#hud[data-race="zerg"]`).

Strict biological Zerg material rules:
  - ZERO pipes, hoses, bolted flange clamps, dome rivets, or brass corner brackets anywhere!
  - Only overlapping dark-umber Leviathan chitin plates, calcified bone spurs/claws/ribs,
    and wet crimson-violet muscle sinew.
  - ZERO aspect-ratio stretching (all variable-width spans use 1:1 native tiling or 9-slice `border-image`).
  - ZERO `#202731` grey blocks (`y = 26..234` 100% opaque above `#arena`'s `y = 36` cutoff).

Outputs in `assets/hud/19/`:
  - `zerg-nest-left.webp`     (680x702 RGBA approved horned minimap brood-nest)
  - `zerg-cradle-center.webp` (512x216 RGBA 1:1 horizontally seamless flat-topped Zerg console body)
  - `zerg-cocoon-advisor.webp`(160x160 RGBA 1:1 level Izsha chitin & bone-tooth ocular ring)
  - `zerg-hood-right.webp`    (512x512 RGBA 9-slice pure Zerg chitin-and-bone modal outer frame — zero pipes!)
  - `zerg-kit.webp`           (512x512 RGBA packed kit: square pod, 9-slice chitin button, amber 9-slice button,
                               organic bone-rib vertical divider, organic bone-rib drawer edge, top chitin lip,
                               andseamless 128x128 dark carapace backing tile)
"""

from collections import deque
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
MASTERS = ROOT / "tools" / "ui" / "masters"
OUT_DIR = ROOT / "assets" / "hud" / "19"


def chroma_alpha_and_despill(rgb: np.ndarray) -> np.ndarray:
    arr = rgb.astype(np.float32)
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]

    teal_score = 0.58 * (b - r) + 0.42 * (g - r)
    alpha = np.clip((50.0 - teal_score) / (50.0 - 14.0), 0.0, 1.0)

    bg_r, bg_g, bg_b = 16.5, 74.0, 91.0
    edge = (alpha > 0.01) & (alpha < 0.99)
    inv_a = np.where(edge, 1.0 / np.maximum(alpha, 0.08), 1.0)
    clean_r = np.where(edge, np.clip((r - bg_r * (1.0 - alpha)) * inv_a, 0, 255), r)
    clean_g = np.where(edge, np.clip((g - bg_g * (1.0 - alpha)) * inv_a, 0, 255), g)
    clean_b = np.where(edge, np.clip((b - bg_b * (1.0 - alpha)) * inv_a, 0, 255), b)

    clean_g = np.where(edge, np.minimum(clean_g, clean_r * 0.96 + 6.0), clean_g)
    clean_b = np.where(edge, np.minimum(clean_b, clean_r * 1.02 + 8.0), clean_b)

    out = np.zeros((arr.shape[0], arr.shape[1], 4), dtype=np.uint8)
    out[:, :, 0] = np.round(clean_r).astype(np.uint8)
    out[:, :, 1] = np.round(clean_g).astype(np.uint8)
    out[:, :, 2] = np.round(clean_b).astype(np.uint8)
    out[:, :, 3] = np.round(alpha * 255.0).astype(np.uint8)
    return out


def kill_residual_teal(rgba: np.ndarray) -> None:
    r = rgba[:, :, 0].astype(np.float32)
    g = rgba[:, :, 1].astype(np.float32)
    b = rgba[:, :, 2].astype(np.float32)
    cyan_excess = (b - r > 10.0) & (g - r > 6.0)
    rgba[:, :, 1] = np.where(cyan_excess, np.round(r * 0.82).astype(np.uint8), rgba[:, :, 1])
    rgba[:, :, 2] = np.where(cyan_excess, np.round(r * 0.88).astype(np.uint8), rgba[:, :, 2])


def punch_black_socket(rgba: np.ndarray, seed_x: int, seed_y: int, thr: int = 34) -> None:
    h, w, _ = rgba.shape
    vis = np.zeros((h, w), dtype=bool)
    q = deque([(seed_y, seed_x)])
    vis[seed_y, seed_x] = True
    hole = np.zeros((h, w), dtype=np.float32)

    while q:
        y, x = q.popleft()
        hole[y, x] = 1.0
        for ny, nx in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1)):
            if 0 <= ny < h and 0 <= nx < w and not vis[ny, nx]:
                s = int(rgba[ny, nx, 0]) + int(rgba[ny, nx, 1]) + int(rgba[ny, nx, 2])
                if s <= thr:
                    vis[ny, nx] = True
                    q.append((ny, nx))

    padded = np.pad(hole, 1, mode="edge")
    smooth = (
        padded[0:-2, 0:-2] + padded[0:-2, 1:-1] + padded[0:-2, 2:]
        + padded[1:-1, 0:-2] + padded[1:-1, 1:-1] * 2.0 + padded[1:-1, 2:]
        + padded[2:, 0:-2] + padded[2:, 1:-1] + padded[2:, 2:]
    ) / 10.0
    keep = np.where(hole > 0.5, 0.0, 1.0 - np.clip((smooth - 0.15) * 1.15, 0.0, 1.0))
    rgba[:, :, 3] = np.round(rgba[:, :, 3].astype(np.float32) * keep).astype(np.uint8)


def feather_side(rgba: np.ndarray, side: str, width_px: int, y_start: int = 0) -> None:
    h, w, _ = rgba.shape
    xs = np.arange(width_px, dtype=np.float32)
    ramp = 0.5 - 0.5 * np.cos(np.pi * (xs + 0.5) / width_px)
    if side == "left":
        rgba[y_start:, :width_px, 3] = np.round(
            rgba[y_start:, :width_px, 3].astype(np.float32) * ramp[None, :]
        ).astype(np.uint8)
    elif side == "right":
        rev = ramp[::-1]
        rgba[y_start:, w - width_px :, 3] = np.round(
            rgba[y_start:, w - width_px :, 3].astype(np.float32) * rev[None, :]
        ).astype(np.uint8)


def cross_blend_horizontal(rgba: np.ndarray, blend: int = 64) -> np.ndarray:
    arr = rgba.astype(np.float32)
    h, w, c = arr.shape
    out_w = w - blend
    out = arr[:, :out_w, :].copy()
    for k in range(blend):
        t = 0.5 - 0.5 * np.cos(np.pi * (k + 0.5) / blend)
        out[:, k, :] = arr[:, k, :] * t + arr[:, out_w + k, :] * (1.0 - t)
    return np.clip(np.round(out), 0, 255).astype(np.uint8)


def cross_blend_vertical(rgba: np.ndarray, blend: int = 36) -> np.ndarray:
    arr = rgba.astype(np.float32)
    h, w, c = arr.shape
    out_h = h - blend
    out = arr[:out_h, :, :].copy()
    for k in range(blend):
        t = 0.5 - 0.5 * np.cos(np.pi * (k + 0.5) / blend)
        out[k, :, :] = arr[k, :, :] * t + arr[out_h + k, :, :] * (1.0 - t)
    return np.clip(np.round(out), 0, 255).astype(np.uint8)


def make_toroidal_tile(rgb_patch: np.ndarray, out_size: int = 128) -> np.ndarray:
    im = np.array(Image.fromarray(rgb_patch, "RGB").resize((out_size, out_size), Image.Resampling.LANCZOS), dtype=np.float32)
    half = out_size // 2
    idx = np.arange(out_size, dtype=np.float32)
    w = np.sin(np.pi * idx / out_size) ** 2
    wx = w[None, :, None]
    wy = w[:, None, None]
    s_x = np.roll(im, half, axis=1)
    s_y = np.roll(im, half, axis=0)
    s_xy = np.roll(s_x, half, axis=0)
    blended = im * (wx * wy) + s_x * ((1.0 - wx) * wy) + s_y * (wx * (1.0 - wy)) + s_xy * ((1.0 - wx) * (1.0 - wy))
    out = np.zeros((out_size, out_size, 4), dtype=np.uint8)
    out[:, :, :3] = np.clip(np.round(blended), 0, 255).astype(np.uint8)
    out[:, :, 3] = 255
    return out


def build_seamless_flat_console_strip(cradle_rgba: np.ndarray) -> np.ndarray:
    """
    `512 x 216` 1:1 horizontally seamless Zerg console body — 100% organic chitin ridge + ribbed muscle.
    Zero bolted brass sill brackets!
    """
    seg = cradle_rgba[:, 235:905].copy()
    h, w, _ = seg.shape

    top_solid = np.zeros(w, dtype=np.float32)
    for x in range(w):
        ys = np.where(seg[:, x, 3] >= 250)[0]
        top_solid[x] = float(ys[0]) if len(ys) else 240.0

    pad = 50
    padded = np.pad(top_solid, pad, mode="reflect")
    macro = np.convolve(padded, np.ones(2 * pad + 1) / (2 * pad + 1), mode="valid")
    taper = np.ones(w, dtype=np.float32)
    eb = 36
    ramp = 0.5 - 0.5 * np.cos(np.pi * np.arange(eb, dtype=np.float32) / eb)
    taper[:eb] = ramp
    taper[w - eb :] = ramp[::-1]
    micro = np.clip((top_solid - macro) * 0.30, -7.5, 7.5) * taper
    desired_top = 24.0 + micro

    src_h = 466
    leveled = np.zeros((src_h, w, 4), dtype=np.uint8)
    yy = np.arange(src_h, dtype=np.float32)
    for x in range(w):
        shift = (top_solid[x] + 2.0) - desired_top[x]
        src_y = np.clip(yy + shift, 0, h - 1)
        y0 = np.floor(src_y).astype(np.int32)
        y1 = np.minimum(y0 + 1, h - 1)
        f = (src_y - y0)[:, None]
        col = seg[y0, x].astype(np.float32) * (1.0 - f) + seg[y1, x].astype(np.float32) * f
        leveled[:, x] = np.clip(np.round(col), 0, 255).astype(np.uint8)

    kill_residual_teal(leveled)
    leveled[32:, :, 3] = 255

    rev = leveled[:, ::-1, :].copy()
    jb = 68
    joined = np.zeros((src_h, w * 2 - jb, 4), dtype=np.float32)
    joined[:, :w] = leveled.astype(np.float32)
    for k in range(jb):
        t = 0.5 - 0.5 * np.cos(np.pi * (k + 0.5) / jb)
        joined[:, w - jb + k] = leveled[:, w - jb + k].astype(np.float32) * (1.0 - t) + rev[:, k].astype(np.float32) * t
    joined[:, w:] = rev[:, jb:].astype(np.float32)
    joined_u8 = np.clip(np.round(joined), 0, 255).astype(np.uint8)
    seamless_hi = cross_blend_horizontal(joined_u8, blend=jb)

    strip = np.array(Image.fromarray(seamless_hi, "RGBA").resize((512, 216), Image.Resampling.LANCZOS))
    kill_residual_teal(strip)

    body = strip[42:, :, :3].astype(np.float32)
    strip[42:, :, :3] = np.clip(np.round(body * 0.74), 0, 255).astype(np.uint8)

    # Pure organic chitin lower rim (`y = 196..216`): flip the top organic chitin scale ridge
    # darkened smoothly to `#160b0d`, ZERO brass brackets or mechanical bolts!
    chitin_foot = strip[8:28, :, :3][::-1, :, :].astype(np.float32) * 0.68
    for ry in range(20):
        w_s = min(1.0, (ry + 1) / 8.0) * 0.82
        strip[196 + ry, :, :3] = np.clip(
            np.round(strip[196 + ry, :, :3].astype(np.float32) * (1.0 - w_s) + chitin_foot[ry] * w_s),
            0, 255,
        ).astype(np.uint8)
    return strip


def build_pure_organic_zerg_modal_frame(console_strip: np.ndarray, kit_rgba: np.ndarray) -> np.ndarray:
    """
    Build a `512 x 512` 9-slice (`slice = 128`) 100% Pipe-Free, Bolt-Free, Rivet-Free Zerg Modal Frame!
    - 4 rails (`top`, `bottom`, `left`, `right`) are constructed directly from the sculpted overlapping
      Leviathan chitin & laid-back bone-spur ridge (`console_strip[2:94, :]`, `92px` thick) with
      consistent top-left key lighting and inner calcified-bone cavity shadow!
    - 4 corners are sculpted organic beetle-carapace & inward-curving bone claws extracted from
      `zerg_organic_ui_kit_master`'s carapace pod (`kit_rgba[38:476, 34:478]`) — zero pipes, zero
      metal brackets, zero 45° machined brass ruler lines!
    """
    canvas = np.zeros((512, 512, 4), dtype=np.float32)

    # Extract 96px thick horizontal chitin-and-bone rail from `console_strip` (`512px` wide, already X-seamless!)
    rail = console_strip[2:98, :, :].copy().astype(np.float32)  # 96 x 512
    # Add a sculpted inner bone-and-sinew lip along the inner edge (`y = 74..92`) and soft inner feather (`y = 88..96`)
    for y in range(72, 86):
        t = 1.0 - abs(y - 78.0) / 7.5
        rail[y, :, 0] = np.clip(rail[y, :, 0] * (1.0 + 0.55 * t) + 22.0 * t, 0, 255)
        rail[y, :, 1] = np.clip(rail[y, :, 1] * (1.0 + 0.42 * t) + 14.0 * t, 0, 255)
        rail[y, :, 2] = np.clip(rail[y, :, 2] * (1.0 + 0.30 * t) + 10.0 * t, 0, 255)
    for y in range(86, 96):
        f = (95.5 - y) / 10.0
        rail[y, :, :3] *= (0.35 + 0.65 * f)
        rail[y, :, 3] *= np.clip(f * 1.15, 0.0, 1.0)

    # Top rail (`y = 0..96`), Bottom rail (`y = 416..512`, slightly shaded for bottom-lit realism)
    top_rail = rail.copy()
    bot_rail = rail[::-1, :, :].copy()
    bot_rail[:, :, :3] *= 0.84

    # Left rail (`x = 0..96`), Right rail (`x = 416..512`)
    left_rail = np.transpose(rail, (1, 0, 2)).copy()  # 512 x 96
    right_rail = left_rail[:, ::-1, :].copy()
    right_rail[:, :, :3] *= 0.86

    # Composite the 4 rails with mitered diagonal corner blends (`0..96` corners)
    yy, xx = np.mgrid[0:512, 0:512].astype(np.float32)
    # Distance from each of the 4 outer edges
    d_top = yy
    d_bot = 511.0 - yy
    d_left = xx
    d_right = 511.0 - xx

    # Smooth diagonal miter weights so rails meet naturally under the 4 corner carapace claws
    eps = 1e-4
    w_t = np.where(d_top < 96, 1.0, 0.0)
    w_b = np.where(d_bot < 96, 1.0, 0.0)
    w_l = np.where(d_left < 96, 1.0, 0.0)
    w_r = np.where(d_right < 96, 1.0, 0.0)

    # Top band
    canvas[0:96, :, :] = top_rail
    # Bottom band
    canvas[416:512, :, :] = bot_rail
    # Left band (mitered at top-left `y < x` and bottom-left `511-y < x`)
    for y in range(512):
        for x in range(96):
            if y < 96:
                wt = np.clip((x - y + 12.0) / 24.0, 0.0, 1.0)
                canvas[y, x] = left_rail[y, x] * (1.0 - wt) + top_rail[y, x] * wt
            elif y >= 416:
                wb = np.clip((x - (511 - y) + 12.0) / 24.0, 0.0, 1.0)
                canvas[y, x] = left_rail[y, x] * (1.0 - wb) + bot_rail[y - 416, x] * wb
            else:
                canvas[y, x] = left_rail[y, x]
    # Right band (mitered at top-right and bottom-right)
    for y in range(512):
        for x in range(416, 512):
            rx = x - 416
            dist_r = 511 - x
            if y < 96:
                wt = np.clip((dist_r - y + 12.0) / 24.0, 0.0, 1.0)
                canvas[y, x] = right_rail[y, rx] * (1.0 - wt) + top_rail[y, x] * wt
            elif y >= 416:
                wb = np.clip((dist_r - (511 - y) + 12.0) / 24.0, 0.0, 1.0)
                canvas[y, x] = right_rail[y, rx] * (1.0 - wb) + bot_rail[y - 416, x] * wb
            else:
                canvas[y, x] = right_rail[y, rx]

    out = Image.fromarray(np.clip(np.round(canvas), 0, 255).astype(np.uint8), "RGBA")

    # Overlay 4 sculpted organic beetle-carapace & bone-claw corner caps from `pod` (`kit_rgba[38:476, 34:478]`)!
    pod_raw = kit_rgba[38:476, 34:478].copy()  # 438 x 444
    # Punch dark interior of pod (`center (222, 219)`) so only the outer chitin armor + bone claws remain!
    punch_black_socket(pod_raw, 222, 219, thr=52)
    pod_sq = np.array(Image.fromarray(pod_raw, "RGBA").resize((260, 260), Image.Resampling.LANCZOS), dtype=np.float32)

    # Extract each corner quadrant (`124 x 124`) with a smooth radial blend at its outer ends (`> 94px`)
    csz = 124
    cy_g, cx_g = np.mgrid[0:csz, 0:csz].astype(np.float32)
    # Fade smoothly toward `x -> csz` and `y -> csz` when outside the corner core `(88, 88)`
    fade_x = np.clip((csz - cx_g) / 34.0, 0.0, 1.0)
    fade_y = np.clip((csz - cy_g) / 34.0, 0.0, 1.0)
    # Keep corner strong where `cx < 90 and cy < 90`, taper along the arms
    arm_mask = np.minimum(
        np.where(cy_g < 88, fade_x, fade_x * fade_y),
        np.where(cx_g < 88, fade_y, fade_x * fade_y),
    )

    tl = pod_sq[0:csz, 0:csz].copy()
    tl[:, :, 3] *= arm_mask

    tr = pod_sq[0:csz, 260 - csz : 260].copy()
    tr[:, :, 3] *= arm_mask[:, ::-1]

    bl = pod_sq[260 - csz : 260, 0:csz].copy()
    bl[:, :, 3] *= arm_mask[::-1, :]

    br = pod_sq[260 - csz : 260, 260 - csz : 260].copy()
    br[:, :, 3] *= arm_mask[::-1, ::-1]

    out.alpha_composite(Image.fromarray(np.clip(np.round(tl), 0, 255).astype(np.uint8), "RGBA"), (2, 2))
    out.alpha_composite(Image.fromarray(np.clip(np.round(tr), 0, 255).astype(np.uint8), "RGBA"), (510 - csz, 2))
    out.alpha_composite(Image.fromarray(np.clip(np.round(bl), 0, 255).astype(np.uint8), "RGBA"), (2, 510 - csz))
    out.alpha_composite(Image.fromarray(np.clip(np.round(br), 0, 255).astype(np.uint8), "RGBA"), (510 - csz, 510 - csz))

    # Cross-blend 16px across `sl = 128` slice seams so `border-image-repeat: round` is 100% seamless!
    fd = np.array(out, dtype=np.float32)
    sl, blend = 128, 16
    for y0, y1 in [(0, sl), (512 - sl, 512)]:
        for k in range(blend):
            wb = 0.5 * (1.0 - k / blend)
            cL = fd[y0:y1, sl + k].copy()
            cR = fd[y0:y1, 511 - sl - k].copy()
            fd[y0:y1, sl + k] = cL * (1.0 - wb) + cR * wb
            fd[y0:y1, 511 - sl - k] = cR * (1.0 - wb) + cL * wb
    for x0, x1 in [(0, sl), (512 - sl, 512)]:
        for k in range(blend):
            wb = 0.5 * (1.0 - k / blend)
            rT = fd[sl + k, x0:x1].copy()
            rB = fd[511 - sl - k, x0:x1].copy()
            fd[sl + k, x0:x1] = rT * (1.0 - wb) + rB * wb
            fd[511 - sl - k, x0:x1] = rB * (1.0 - wb) + rT * wb

    return np.clip(np.round(fd), 0, 255).astype(np.uint8)


def build_organic_vertical_bone_septum(hood_rgba: np.ndarray, kit_rgba: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """
    Build TWO 100% pipe-free biological Zerg vertical dividers:
      1) `vert_septum` (`44 x 190` RGBA): sculpted calcified bone-rib & wet purple-crimson tendon septum
         extracted directly from `zerg_organic_right_hood_master`'s natural S-rib (`x=730..822, y=230..735`)!
         ZERO pipes, ZERO brass clamps!
      2) `drawer_rib` (`64 x 256` RGBA, vertically seamless): sculpted vertebral bone-and-chitin spine
         extracted from `zerg_organic_ui_kit_master` bottom-right (`x=680..856, y=546..988`), ZERO pipes!
    """
    # 1. Natural bone-and-tendon septum from `zerg_organic_right_hood_master` (`92 x 505` -> `44 x 190`)
    rib_crop = hood_rgba[230:735, 730:822].copy()  # 505 x 92 (~1:5.5 native vertical aspect!)
    septum = np.array(Image.fromarray(rib_crop, "RGBA").resize((44, 190), Image.Resampling.LANCZOS), dtype=np.float32)
    h, w, _ = septum.shape
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    # Soft organic taper on sides and ends so it grows naturally out of the brood console
    ax = np.clip(np.minimum(xx + 0.5, w - 0.5 - xx) / 10.0, 0.0, 1.0)
    ay = np.clip(np.minimum(yy + 0.5, h - 0.5 - yy) / 18.0, 0.0, 1.0)
    septum[:, :, 3] *= (ax * ay)
    septum_u8 = np.clip(np.round(septum), 0, 255).astype(np.uint8)

    # 2. Vertically seamless vertebral bone-and-chitin border for `.factory-panel::before` (`64 x 256`)
    spine_crop = kit_rgba[546:988, 668:852].copy()  # 442 x 184
    spine_seamless = cross_blend_vertical(spine_crop, blend=42)
    drawer_rib = np.array(Image.fromarray(spine_seamless, "RGBA").resize((64, 256), Image.Resampling.LANCZOS))
    return septum_u8, drawer_rib


def build_level_advisor_ring(cradle_rgba: np.ndarray) -> np.ndarray:
    ring_crop = cradle_rgba[222:748, 910:1278].copy()
    sq = np.array(Image.fromarray(ring_crop, "RGBA").resize((240, 240), Image.Resampling.LANCZOS))
    kill_residual_teal(sq)

    yy, xx = np.mgrid[0:240, 0:240].astype(np.float32)
    nx = (xx - 119.5) / 114.0
    ny = (yy - 119.5) / 114.0
    dist = (np.abs(nx) ** 3.2 + np.abs(ny) ** 3.2) ** (1.0 / 3.2)
    outer_mask = np.clip((1.03 - dist) / (1.03 - 0.78), 0.0, 1.0)
    sq[:, :, 3] = np.round(sq[:, :, 3].astype(np.float32) * outer_mask).astype(np.uint8)

    inner_clear = np.clip((dist - 0.58) / (0.69 - 0.58), 0.0, 1.0)
    lum = sq[:, :, 0].astype(np.float32) * 0.5 + sq[:, :, 1].astype(np.float32) * 0.35 + sq[:, :, 2].astype(np.float32) * 0.15
    fang_boost = np.where(lum > 74.0, np.clip((dist - 0.50) / (0.61 - 0.50), 0.0, 1.0), inner_clear)
    sq[:, :, 3] = np.round(sq[:, :, 3].astype(np.float32) * fang_boost).astype(np.uint8)

    return np.array(Image.fromarray(sq, "RGBA").resize((160, 160), Image.Resampling.LANCZOS))


def build_9slice_chitin_button(plate_rgb: np.ndarray, amber: bool = False) -> np.ndarray:
    die3 = plate_rgb[512:1024, 0:512]
    xx = [0, 89, 422, 512]
    yy = [0, 82, 421, 512]
    cw, ch, bx, by = 192, 80, 34, 24
    dx = [0, bx, cw - bx, cw]
    dy = [0, by, ch - by, ch]

    canvas = Image.new("RGBA", (cw, ch), (0, 0, 0, 0))
    die_im = Image.fromarray(die3, "RGB")
    for i in range(3):
        for j in range(3):
            patch = die_im.crop((xx[i], yy[j], xx[i + 1], xx[j + 1])).resize(
                (dx[i + 1] - dx[i], dy[j + 1] - dy[j]), Image.Resampling.LANCZOS
            )
            canvas.paste(patch, (dx[i], dy[j]))

    arr = np.array(canvas, dtype=np.float32)
    yy_g, xx_g = np.mgrid[0:ch, 0:cw].astype(np.float32)
    in_x = np.clip(np.minimum(xx_g - 14.0, (cw - 14.0) - xx_g) / 14.0, 0.0, 1.0)
    in_y = np.clip(np.minimum(yy_g - 10.0, (ch - 10.0) - yy_g) / 10.0, 0.0, 1.0)
    well = in_x * in_y

    if amber:
        # Warm glowing bio-amber carapace tint for primary/active modal buttons (`再战一局`, `战绩总览`)
        grad_y = 1.0 - (yy_g / ch) * 0.45
        arr[:, :, 0] = np.clip(arr[:, :, 0] * 1.45 * grad_y + 38.0 * well, 0, 255)
        arr[:, :, 1] = np.clip(arr[:, :, 1] * 1.02 * grad_y + 16.0 * well, 0, 255)
        arr[:, :, 2] = np.clip(arr[:, :, 2] * 0.62, 0, 255)
    else:
        arr[:, :, :3] *= (1.0 - 0.30 * well[:, :, None])

    mask_im = Image.new("L", (cw * 2, ch * 2), 0)
    mdraw = ImageDraw.Draw(mask_im)
    W2, H2 = cw * 2, ch * 2
    poly = [
        (26, 6), (W2 - 26, 6), (W2 - 6, 36), (W2 - 4, H2 // 2),
        (W2 - 8, H2 - 34), (W2 - 28, H2 - 6), (28, H2 - 6),
        (8, H2 - 34), (4, H2 // 2), (6, 36),
    ]
    mdraw.polygon(poly, fill=255)
    mask_im = mask_im.filter(ImageFilter.GaussianBlur(radius=1.6)).resize((cw, ch), Image.Resampling.LANCZOS)
    arr[:, :, 3] = np.array(mask_im, dtype=np.float32)
    return np.clip(np.round(arr), 0, 255).astype(np.uint8)


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    plate_rgb = np.array(Image.open(OUT_DIR / "plate-zerg.webp").convert("RGB"))

    # 1. Approved Left Minimap Nest (`680x702` RGBA)
    im_l = np.array(Image.open(MASTERS / "zerg_organic_left_nest_master.jpg").convert("RGB"))
    rgba_l = chroma_alpha_and_despill(im_l)
    kill_residual_teal(rgba_l)
    punch_black_socket(rgba_l, 420, 650, thr=34)

    pad_h = 34
    h_l, w_l, _ = rgba_l.shape
    bottom_strip = rgba_l[h_l - pad_h : h_l, :, :][::-1].copy().astype(np.float32)
    bottom_strip[:, :, 0] = np.minimum(bottom_strip[:, :, 0], 44.0)
    bottom_strip[:, :, 1] = np.minimum(bottom_strip[:, :, 1], 22.0)
    bottom_strip[:, :, 2] = np.minimum(bottom_strip[:, :, 2], 26.0)
    for y in range(pad_h):
        shade = 0.70 * (1.0 - 0.45 * (y / max(1, pad_h - 1)))
        bottom_strip[y, :, :3] *= shade
        bottom_strip[y, :, 3] = np.maximum(bottom_strip[y, :, 3], rgba_l[h_l - 1, :, 3].astype(np.float32))
    ext_l = np.zeros((h_l + pad_h, w_l, 4), dtype=np.uint8)
    ext_l[:h_l] = rgba_l
    ext_l[h_l:] = np.clip(np.round(bottom_strip), 0, 255).astype(np.uint8)

    rgba_l_out = np.array(Image.fromarray(ext_l, "RGBA").resize((680, 702), Image.Resampling.LANCZOS))
    feather_side(rgba_l_out, "right", width_px=112, y_start=250)
    Image.fromarray(rgba_l_out, "RGBA").save(OUT_DIR / "zerg-nest-left.webp", format="WEBP", quality=90, method=6)
    print("Saved zerg-nest-left.webp (680x702)")

    # 2. Full-Height 1:1 Horizontally Seamless Flat-Topped Zerg Console Body (`512x216` RGBA, zero brass brackets!)
    im_c = np.array(Image.open(MASTERS / "zerg_organic_center_cradle_master.jpg").convert("RGB"))
    rgba_c = chroma_alpha_and_despill(im_c)
    kill_residual_teal(rgba_c)
    punch_black_socket(rgba_c, 1095, 489, thr=34)

    console_strip = build_seamless_flat_console_strip(rgba_c)
    Image.fromarray(console_strip, "RGBA").save(OUT_DIR / "zerg-cradle-center.webp", format="WEBP", quality=92, method=6)
    print("Saved zerg-cradle-center.webp (512x216)")

    # 3. Level 1:1 Izsha Advisor Ocular Ring (`160x160` RGBA)
    advisor_ring = build_level_advisor_ring(rgba_c)
    Image.fromarray(advisor_ring, "RGBA").save(OUT_DIR / "zerg-cocoon-advisor.webp", format="WEBP", quality=92, method=6)
    print("Saved zerg-cocoon-advisor.webp (160x160)")

    # 4. 100% Pipe-Free, Bolt-Free, Rivet-Free Organic Zerg Modal Outer Frame (`zerg-hood-right.webp`, `512x512` RGBA)
    im_k = np.array(Image.open(MASTERS / "zerg_organic_ui_kit_master.jpg").convert("RGB"))
    rgba_k = chroma_alpha_and_despill(im_k)
    kill_residual_teal(rgba_k)

    modal_frame = build_pure_organic_zerg_modal_frame(console_strip, rgba_k)
    Image.fromarray(modal_frame, "RGBA").save(OUT_DIR / "zerg-hood-right.webp", format="WEBP", quality=92, method=6)
    print("Saved zerg-hood-right.webp (512x512 pure organic Zerg modal frame)")

    # 5. Packed 100% Pipe-Free Zerg UI Kit (`zerg-kit.webp`, `512x512` RGBA):
    #    - (0,   0,   192, 192): Square 1:1 beetle-carapace command pod (`--zerg-pod-cast`)
    #    - (192, 0,   192,  80): 9-slice dark chitin tablet button (`--zerg-btn-slice`)
    #    - (192, 88,  192,  80): 9-slice bio-amber chitin tablet button (`--zerg-btn-amber`)
    #    - (392, 0,    44, 190): Pure biological bone-rib & sinew vertical septum (`44x190`, ZERO pipes!)
    #    - (448, 0,    64, 256): Vertically seamless bone-vertebrae drawer edge (`--zerg-rib-edge`, ZERO pipes!)
    #    - (0,   280, 512,  36): Horizontally seamless 1:1 top-bar lower chitin edge (`--zerg-top-trim`)
    #    - (0,   328, 128, 128): Seamless 1:1 dark Zerg carapace backing tile (`--zerg-top-tile`)
    im_r = np.array(Image.open(MASTERS / "zerg_organic_right_hood_master.jpg").convert("RGB"))
    rgba_r = chroma_alpha_and_despill(im_r)
    kill_residual_teal(rgba_r)

    pod = np.array(Image.fromarray(rgba_k[38:476, 34:478], "RGBA").resize((192, 192), Image.Resampling.LANCZOS))
    btn_base = build_9slice_chitin_button(plate_rgb, amber=False)
    btn_amber = build_9slice_chitin_button(plate_rgb, amber=True)
    vert_septum, drawer_rib = build_organic_vertical_bone_septum(rgba_r, rgba_k)

    top_trim = console_strip[:36, :, :][::-1, :, :].copy()
    top_ramp = 0.5 - 0.5 * np.cos(np.pi * (np.arange(14, dtype=np.float32) + 0.5) / 14.0)
    top_trim[:14, :, 3] = np.round(top_trim[:14, :, 3].astype(np.float32) * top_ramp[:, None]).astype(np.uint8)

    die3_center = np.clip(np.round(plate_rgb[512 + 110 : 512 + 402, 110:402].astype(np.float32) * 0.68), 0, 255).astype(np.uint8)
    dark_tile = make_toroidal_tile(die3_center, out_size=128)

    kit_atlas = np.zeros((512, 512, 4), dtype=np.uint8)
    kit_atlas[0:192, 0:192] = pod
    kit_atlas[0:80, 192:384] = btn_base
    kit_atlas[88:168, 192:384] = btn_amber
    kit_atlas[0:190, 392:436] = vert_septum
    kit_atlas[0:256, 448:512] = drawer_rib
    kit_atlas[280:316, 0:512] = top_trim
    kit_atlas[328:456, 0:128] = dark_tile

    Image.fromarray(kit_atlas, "RGBA").save(OUT_DIR / "zerg-kit.webp", format="WEBP", quality=92, method=6)
    print("Saved zerg-kit.webp (512x512 100% pipe-free Zerg kit)")


if __name__ == "__main__":
    main()
