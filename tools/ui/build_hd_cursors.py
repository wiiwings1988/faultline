#!/usr/bin/env python3
"""
Build the 8x6 (512x384 @2x = 64x64 per cell) HD Retina RTS Mouse Cursor Atlas
`assets/ui/v19/cursors-hd-atlas.png` for StarCraft: Ashen Echoes.

Covers all 42 StarCraft II core mouse states + 6 racial hand/context variants (48 slots total):
- Row 0: 4 Main Arrows (Lobby, Terran, Zerg, Protoss) + Context-Lobby + 3 Hover Select Brackets
- Row 1: 5 Command Target Reticles (Allied, Neutral, Enemy, Invalid, Invalid-Void) + 3 Lobby Hands (Hyperlink, GripOpen, GripClosed)
- Row 2: 7 Racial Hands/Grips (Terran/Zerg/Protoss Hyperlink & Grip) + Tactical I-Beam
- Row 3: Terran 8-way Edge-Scroll Chevrons (N, NE, E, SE, S, SW, W, NW)
- Row 4: Zerg 8-way Edge-Scroll Chevrons (N, NE, E, SE, S, SW, W, NW)
- Row 5: Protoss 8-way Edge-Scroll Chevrons (N, NE, E, SE, S, SW, W, NW)
"""
import math
import os
from collections import deque
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../.."))
MASTERS = os.path.join(ROOT, "tools/ui/masters")
OUT_ATLAS = os.path.join(ROOT, "assets/ui/v19/cursors-hd-atlas.png")


def extract_quadrant_cutout(img: Image.Image, qx: int, qy: int, bg_thresh: int = 26) -> Image.Image:
    w, h = img.size
    hw, hh = w // 2, h // 2
    sub = np.array(img.crop((qx * hw, qy * hh, (qx + 1) * hw, (qy + 1) * hh)).convert("RGBA"), dtype=np.float32)
    sh, sw = sub.shape[:2]
    max_c = sub[:, :, :3].max(axis=2)

    # Exterior BFS flood-fill from all 4 border edges so dark internal crevices remain 100% opaque
    ext = np.zeros((sh, sw), dtype=bool)
    q = deque()
    for x in range(sw):
        for y in (0, sh - 1):
            if not ext[y, x] and max_c[y, x] <= bg_thresh:
                ext[y, x] = True
                q.append((y, x))
    for y in range(sh):
        for x in (0, sw - 1):
            if not ext[y, x] and max_c[y, x] <= bg_thresh:
                ext[y, x] = True
                q.append((y, x))

    while q:
        y, x = q.popleft()
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            ny, nx = y + dy, x + dx
            if 0 <= ny < sh and 0 <= nx < sw and not ext[ny, nx] and max_c[ny, nx] <= bg_thresh:
                ext[ny, nx] = True
                q.append((ny, nx))

    # Also trim faint outer glow halo adjacent to exterior background (max_c < 48 within 8px of ext)
    ext_img = Image.fromarray((ext.astype(np.uint8) * 255), mode="L")
    near_ext = np.array(ext_img.filter(ImageFilter.MaxFilter(9))) > 0
    alpha = np.where(ext, 0.0, 255.0)
    fringe = (~ext) & near_ext
    alpha = np.where(fringe, np.clip((max_c - bg_thresh) / 28.0, 0.0, 1.0) * 255.0, alpha)

    # Clean largest connected component(s) and un-darken semi-transparent edge RGB
    out = np.zeros_like(sub, dtype=np.uint8)
    scale = np.where(alpha > 8, np.minimum(1.35, 255.0 / np.maximum(alpha, 64.0)), 1.0)
    for c in range(3):
        out[:, :, c] = np.clip(sub[:, :, c] * scale, 0, 255).astype(np.uint8)
    out[:, :, 3] = np.clip(alpha, 0, 255).astype(np.uint8)

    ys, xs = np.where(out[:, :, 3] > 20)
    pad = 4
    x0, x1 = max(0, xs.min() - pad), min(sw, xs.max() + pad + 1)
    y0, y1 = max(0, ys.min() - pad), min(sh, ys.max() + pad + 1)
    return Image.fromarray(out[y0:y1, x0:x1], mode="RGBA")


def add_outline_and_shadow(icon: Image.Image, outline_rgb=(4, 6, 8), shadow_alpha=150) -> Image.Image:
    """Wrap a 64x64 RGBA cursor in a crisp 1px dark contrast rim + subtle drop shadow."""
    a = icon.split()[3]
    rim_a = a.filter(ImageFilter.MaxFilter(3))
    shd_a = a.filter(ImageFilter.GaussianBlur(1.3))

    canvas = Image.new("RGBA", icon.size, (0, 0, 0, 0))
    # Drop shadow offset (+1, +2)
    shd = Image.new("RGBA", icon.size, (0, 0, 0, 0))
    shd_arr = np.array(shd_a, dtype=np.float32) * (shadow_alpha / 255.0)
    shd_layer = Image.new("RGBA", icon.size, (0, 0, 0, 255))
    shd_layer.putalpha(Image.fromarray(np.clip(shd_arr, 0, 255).astype(np.uint8)))
    shd.paste(shd_layer, (1, 2))
    canvas.alpha_composite(shd)

    # Dark 1px high-contrast rim
    rim = Image.new("RGBA", icon.size, (*outline_rgb, 255))
    rim.putalpha(rim_a)
    canvas.alpha_composite(rim)

    # Crisp foreground icon
    canvas.alpha_composite(icon)
    return canvas


def place_arrow_64(cutout: Image.Image, target_span: int = 53, boost_glow=1.0) -> Image.Image:
    scale = min(target_span / cutout.width, target_span / cutout.height)
    nw, nh = max(1, round(cutout.width * scale)), max(1, round(cutout.height * scale))
    resized = cutout.resize((nw, nh), Image.LANCZOS)
    sharp = resized.filter(ImageFilter.UnsharpMask(radius=0.85, percent=95, threshold=2))
    sharp.putalpha(resized.split()[3])

    if boost_glow != 1.0:
        arr = np.array(sharp, dtype=np.float32)
        arr[:, :, :3] = np.clip(arr[:, :, :3] * boost_glow, 0, 255)
        sharp = Image.fromarray(arr.astype(np.uint8))

    # Align the exact top-left tip pixel (minimizing x + y among opaque pixels) to (4, 4) -> 1x hotspot (2, 2)!
    a = np.array(sharp.split()[3])
    ys, xs = np.where(a > 96)
    idx = np.argmin(xs + ys)
    tip_x, tip_y = int(xs[idx]), int(ys[idx])

    cell = Image.new("RGBA", (64, 64), (0, 0, 0, 0))
    ox, oy = 4 - tip_x, 4 - tip_y
    cell.alpha_composite(sharp, (ox, oy))
    return add_outline_and_shadow(cell)


def grade_hand(cutout: Image.Image, faction: str) -> Image.Image:
    """Grade the neutral gunmetal + cyan-glow armored gauntlet to faction materials."""
    arr = np.array(cutout, dtype=np.float32)
    r, g, b, a = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2], arr[:, :, 3]
    lum = 0.299 * r + 0.587 * g + 0.114 * b
    # Detect cyan holographic energy glow (high blue-red delta or very high lum)
    cyan_ness = np.clip((b - r) / 55.0 + np.clip((lum - 195.0) / 55.0, 0.0, 0.7), 0.0, 1.0)

    if faction == "lobby":
        # Brushed gunmetal + crisp ice-cyan & warm gold-rim energy
        nr = r * 0.96 + 8 * cyan_ness
        ng = g * 1.00 + 14 * cyan_ness
        nb = b * 1.04 + 18 * cyan_ness
    elif faction == "terran":
        # Dark cast-iron armor + glowing military phosphor-green (#36ff4a) energy plates
        metal_r, metal_g, metal_b = lum * 0.78 + 6, lum * 0.82 + 8, lum * 0.76 + 6
        glow_r, glow_g, glow_b = 75 + lum * 0.35, 225 + lum * 0.14, 78 + lum * 0.22
        nr = metal_r * (1 - cyan_ness) + glow_r * cyan_ness
        ng = metal_g * (1 - cyan_ness) + glow_g * cyan_ness
        nb = metal_b * (1 - cyan_ness) + glow_b * cyan_ness
    elif faction == "zerg":
        # Warm reddish-bronze chitin carapace + glowing bio-amber (#ff8620) nerve plates
        metal_r, metal_g, metal_b = lum * 0.96 + 18, lum * 0.56 + 6, lum * 0.38 + 3
        glow_r, glow_g, glow_b = 255, 138 + lum * 0.32, 30 + lum * 0.18
        nr = metal_r * (1 - cyan_ness) + glow_r * cyan_ness
        ng = metal_g * (1 - cyan_ness) + glow_g * cyan_ness
        nb = metal_b * (1 - cyan_ness) + glow_b * cyan_ness
    elif faction == "protoss":
        # Forged Khalai gold armor (#f0be52) + brilliant Khaydarin cyan (#30dcff) crystal plates
        metal_r, metal_g, metal_b = lum * 1.16 + 18, lum * 0.90 + 10, lum * 0.44 + 2
        glow_r, glow_g, glow_b = 58 + lum * 0.35, 218 + lum * 0.16, 255
        nr = metal_r * (1 - cyan_ness) + glow_r * cyan_ness
        ng = metal_g * (1 - cyan_ness) + glow_g * cyan_ness
        nb = metal_b * (1 - cyan_ness) + glow_b * cyan_ness
    else:
        nr, ng, nb = r, g, b

    out = np.stack([np.clip(nr, 0, 255), np.clip(ng, 0, 255), np.clip(nb, 0, 255), a], axis=-1).astype(np.uint8)
    return Image.fromarray(out, mode="RGBA")


def place_hand_64(cutout: Image.Image, faction: str, mode: str) -> Image.Image:
    graded = grade_hand(cutout, faction)
    target_h = 54 if mode == "point" else (52 if mode == "open" else 48)
    scale = min(54 / graded.width, target_h / graded.height)
    nw, nh = max(1, round(graded.width * scale)), max(1, round(graded.height * scale))
    resized = graded.resize((nw, nh), Image.LANCZOS)
    sharp = resized.filter(ImageFilter.UnsharpMask(radius=0.8, percent=90, threshold=2))
    sharp.putalpha(resized.split()[3])

    cell = Image.new("RGBA", (64, 64), (0, 0, 0, 0))
    if mode == "point":
        # Align top fingertip to exact @2x pixel (28, 4) -> 1x hotspot (14, 2)!
        a = np.array(sharp.split()[3])
        ys, xs = np.where(a > 96)
        min_y = int(ys.min())
        top_xs = xs[ys <= min_y + 3]
        tip_x = int(round(top_xs.mean()))
        ox = int(np.clip(28 - tip_x, 2, 62 - nw))
        oy = 4 - min_y
        cell.alpha_composite(sharp, (ox, oy))
    else:
        ox = (64 - nw) // 2
        oy = (64 - nh) // 2
        cell.alpha_composite(sharp, (ox, oy))
    return add_outline_and_shadow(cell)


def render_select_bracket_64(main_rgb, hi_rgb) -> Image.Image:
    """4x supersampled (256->64) SC2 double-bracket hover selection reticle `[ · ]` centered at (32, 32)."""
    S = 256
    base = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    dr = ImageDraw.Draw(base)

    def draw_pass(color, w_main, w_echo):
        # Inner main brackets `[` and `]`
        xL, xR = 62, S - 62
        yT, yB = 50, S - 50
        arm = 30
        for sgn, x in ((1, xL), (-1, xR)):
            pts = [(x + sgn * arm, yT), (x, yT), (x, yB), (x + sgn * arm, yB)]
            dr.line(pts, fill=color, width=w_main, joint="curve")
        # Outer echo brackets `(` and `)`
        exL, exR = 36, S - 36
        eyT, eyB = 68, S - 68
        earm = 18
        for sgn, x in ((1, exL), (-1, exR)):
            pts = [(x + sgn * earm, eyT), (x, eyT), (x, eyB), (x + sgn * earm, eyB)]
            dr.line(pts, fill=color, width=w_echo, joint="curve")
        # Center pip
        r = w_main * 0.72
        dr.ellipse([128 - r, 128 - r, 128 + r, 128 + r], fill=color)

    # Soft outer glow
    glow_layer = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    dr = ImageDraw.Draw(glow_layer)
    draw_pass((*main_rgb, 150), 22, 16)
    glow_layer = glow_layer.filter(ImageFilter.GaussianBlur(10))
    base.alpha_composite(glow_layer)

    # Dark armor casing -> main color -> bright specular core
    casing = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    dr = ImageDraw.Draw(casing)
    draw_pass((5, 8, 9, 250), 24, 18)
    draw_pass((*main_rgb, 255), 14, 9)
    draw_pass((*hi_rgb, 245), 6, 4)
    base.alpha_composite(casing)

    return base.resize((64, 64), Image.LANCZOS)


def render_target_crosshair_64(main_rgb, hi_rgb, glow_alpha=155) -> Image.Image:
    """4x supersampled (256->64) SC2 notched tactical command crosshair `+` centered at (32, 32)."""
    S = 256
    base = Image.new("RGBA", (S, S), (0, 0, 0, 0))

    def draw_reticle(dr, color, w_arm, w_tick):
        c = 128
        gap = 28
        outer = 108
        tick_pos = 66
        tick_len = 22
        # 4 main arms + cross-bars
        for dx, dy in ((0, -1), (0, 1), (-1, 0), (1, 0)):
            x0, y0 = c + dx * gap, c + dy * gap
            x1, y1 = c + dx * outer, c + dy * outer
            dr.line([(x0, y0), (x1, y1)], fill=color, width=w_arm)
            tx, ty = c + dx * tick_pos, c + dy * tick_pos
            px, py = -dy, dx
            dr.line([(tx - px * tick_len, ty - py * tick_len), (tx + px * tick_len, ty + py * tick_len)],
                    fill=color, width=w_tick)
        # 4 outer corner framing ticks
        cb = 88
        cl = 20
        for sx in (-1, 1):
            for sy in (-1, 1):
                cx0, cy0 = c + sx * cb, c + sy * cb
                dr.line([(cx0 - sx * cl, cy0), (cx0, cy0), (cx0, cy0 - sy * cl)], fill=color, width=w_tick)
        # Center pip
        r = max(4, w_arm * 0.62)
        dr.ellipse([c - r, c - r, c + r, c + r], fill=color)

    if glow_alpha > 0:
        glow = Image.new("RGBA", (S, S), (0, 0, 0, 0))
        draw_reticle(ImageDraw.Draw(glow), (*main_rgb, glow_alpha), 20, 15)
        base.alpha_composite(glow.filter(ImageFilter.GaussianBlur(9)))

    fg = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(fg)
    draw_reticle(d, (5, 8, 9, 252), 22, 18)
    draw_reticle(d, (*main_rgb, 255), 12, 9)
    draw_reticle(d, (*hi_rgb, 245), 5, 4)
    base.alpha_composite(fg)
    return base.resize((64, 64), Image.LANCZOS)


def render_prohibition_void_64() -> Image.Image:
    """4x supersampled (256->64) 3D-beveled Legacy of the Void crimson invalid-target circle-slash."""
    S = 256
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    dx, dy = xx - 127.5, yy - 127.5
    r = np.hypot(dx, dy)

    # Ring: r in [64, 96]; Slash (45 deg `\`): |dx - dy|/sqrt(2) <= 16 inside r <= 84
    ring_dist = np.abs(r - 80.0) - 16.0
    slash_perp = np.abs(dx - dy) / math.sqrt(2.0) - 15.0
    slash_dist = np.maximum(slash_perp, r - 82.0)
    sdf = np.minimum(ring_dist, slash_dist)

    # Height profile inside sdf < 0 for 3D bevel normal lighting
    inside = np.clip(-sdf / 14.0, 0.0, 1.0)
    gy, gx = np.gradient(inside)
    nz = 0.55
    norm = np.sqrt(gx * gx + gy * gy + nz * nz) + 1e-6
    nx, ny, nzz = -gx / norm, -gy / norm, nz / norm
    # Light from top-left (-0.55, -0.65, 0.52)
    ndotl = np.clip(nx * -0.55 + ny * -0.65 + nzz * 0.52, 0.0, 1.0)
    spec = np.power(np.clip(ndotl, 0.0, 1.0), 8.0)

    col_r = np.clip(155 + 95 * ndotl + 80 * spec, 0, 255)
    col_g = np.clip(16 + 38 * ndotl + 115 * spec, 0, 255)
    col_b = np.clip(16 + 30 * ndotl + 95 * spec, 0, 255)

    # Dark 7px casing outside sdf=0..7
    body_a = np.clip((1.5 - sdf) / 2.5, 0.0, 1.0)
    rim_a = np.clip((8.5 - sdf) / 2.5, 0.0, 1.0)

    out = np.zeros((S, S, 4), dtype=np.uint8)
    out[:, :, 0] = np.clip(6 * (1 - body_a) + col_r * body_a, 0, 255).astype(np.uint8)
    out[:, :, 1] = np.clip(8 * (1 - body_a) + col_g * body_a, 0, 255).astype(np.uint8)
    out[:, :, 2] = np.clip(9 * (1 - body_a) + col_b * body_a, 0, 255).astype(np.uint8)
    out[:, :, 3] = np.clip(rim_a * 255.0, 0, 255).astype(np.uint8)

    fg = Image.fromarray(out, mode="RGBA")
    glow = Image.new("RGBA", (S, S), (255, 36, 24, 0))
    glow.putalpha(Image.fromarray(np.clip(rim_a * 115, 0, 255).astype(np.uint8)))
    canvas = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    canvas.alpha_composite(glow.filter(ImageFilter.GaussianBlur(9)))
    canvas.alpha_composite(fg)
    return canvas.resize((64, 64), Image.LANCZOS)


def render_ibeam_64() -> Image.Image:
    S = 256
    base = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    for pass_col, w in [((5, 8, 9, 252), 24), ((92, 218, 255, 255), 12), ((224, 250, 255, 250), 5)]:
        dr = ImageDraw.Draw(base)
        dr.line([(128, 44), (128, 212)], fill=pass_col, width=w)
        dr.line([(92, 44), (164, 44)], fill=pass_col, width=w)
        dr.line([(92, 212), (164, 212)], fill=pass_col, width=w)
    return base.resize((64, 64), Image.LANCZOS)


def render_edgescroll_chevron_64(race: str, angle_deg: float) -> Image.Image:
    """
    4x supersampled (256->64) 3D-lit 3-stacked racial Edge-Scroll chevron cursor!
    angle_deg: 0=North(Up), 45=NE, 90=East(Right), 135=SE, 180=South(Down), 225=SW, 270=West(Left), 315=NW.
    """
    S = 256
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    # Transform screen coords into canonical North-pointing frame (u = right, v = up toward screen edge)
    rad = math.radians(angle_deg)
    dx, dy = xx - 127.5, yy - 127.5
    # Screen up is -dy, screen right is +dx. For angle_deg clockwise from North:
    # forward unit vector = (sin(rad), -cos(rad)), right unit vector = (cos(rad), sin(rad))
    fx, fy = math.sin(rad), -math.cos(rad)
    rx, ry = math.cos(rad), math.sin(rad)
    u = dx * rx + dy * ry
    v = dx * fx + dy * fy  # +v points toward the target screen edge!

    # Push the stack slightly forward toward +v so tip sits close to the screen edge hotspot
    v_shifted = v - 12.0

    # Build 3 stacked chevron SDFs (idx 0 = outer leading chevron, 1 = middle, 2 = inner trailing)
    au = np.abs(u)
    sdfs = []
    for idx, (v_center, half_span, thick, slope, curve) in enumerate([
        (54.0, 68.0, 10.5, 0.58, 0.0022 if race == "zerg" else (0.0012 if race == "protoss" else 0.0)),
        (8.0,  58.0,  9.5, 0.58, 0.0022 if race == "zerg" else (0.0012 if race == "protoss" else 0.0)),
        (-36.0, 48.0, 8.5, 0.58, 0.0022 if race == "zerg" else (0.0012 if race == "protoss" else 0.0)),
    ]):
        spine_v = v_center - slope * au - curve * (au ** 2)
        # Vertical thickness converted to perpendicular distance
        perp = np.abs(v_shifted - spine_v) / math.hypot(1.0, slope)
        end_cut = au - half_span
        if race == "zerg":
            # Taper tips to razor organic talons
            local_thick = thick * np.clip(1.12 - 0.58 * (au / half_span), 0.25, 1.15)
        elif race == "protoss":
            # Flared wing crest
            local_thick = thick * (0.92 + 0.22 * np.sin(np.clip(au / half_span, 0, 1) * math.pi))
        else:
            local_thick = thick
        d_chev = np.maximum(perp - local_thick, end_cut)
        sdfs.append(d_chev)

    sdf_all = np.minimum(np.minimum(sdfs[0], sdfs[1]), sdfs[2])
    is_lead = (sdfs[0] <= sdfs[1]) & (sdfs[0] <= sdfs[2])

    # 3D bevel normals computed in SCREEN SPACE so top-left light never inverts!
    height = np.clip(-sdf_all / 9.5, 0.0, 1.0)
    gy, gx = np.gradient(height)
    nz = 0.52
    norm = np.sqrt(gx * gx + gy * gy + nz * nz) + 1e-6
    nx, ny, nzz = -gx / norm, -gy / norm, nz / norm
    ndotl = np.clip(nx * -0.55 + ny * -0.65 + nzz * 0.52, 0.0, 1.0)
    spec = np.power(ndotl, 7.0)
    core = np.clip(-sdf_all / 7.5, 0.0, 1.0)

    if race == "terran":
        # Phosphor-green illuminated chevrons in dark cast-iron bevels
        col_r = 22 + 52 * ndotl + 95 * core * spec
        col_g = 128 + 110 * core + 55 * spec
        col_b = 26 + 48 * core + 80 * spec
        glow_rgb = (46, 238, 68)
        rim_rgb = (5, 9, 7)
    elif race == "zerg":
        # Chitinous dark brown-crimson outer ridge + fiery bio-amber core
        col_r = 135 + 118 * core + 40 * spec
        col_g = 36 + 112 * (core ** 1.25) + 65 * spec
        col_b = 8 + 26 * core + 35 * spec
        glow_rgb = (255, 112, 20)
        rim_rgb = (22, 7, 3)
    else:
        # Protoss: SC2 authentic! Outer leading chevron = Khalai forged gold; inner 2 = Khaydarin cyan-blue!
        gold_r = 158 + 88 * ndotl + 65 * spec
        gold_g = 108 + 84 * ndotl + 62 * spec
        gold_b = 22 + 38 * ndotl + 55 * spec

        cyan_r = 16 + 75 * core + 110 * spec
        cyan_g = 135 + 105 * core + 60 * spec
        cyan_b = 215 + 40 * core + 40 * spec

        col_r = np.where(is_lead, gold_r, cyan_r)
        col_g = np.where(is_lead, gold_g, cyan_g)
        col_b = np.where(is_lead, gold_b, cyan_b)
        glow_rgb = (36, 188, 255)
        rim_rgb = (7, 10, 16)

    body_a = np.clip((1.4 - sdf_all) / 2.4, 0.0, 1.0)
    rim_a = np.clip((8.0 - sdf_all) / 2.5, 0.0, 1.0)

    out = np.zeros((S, S, 4), dtype=np.uint8)
    out[:, :, 0] = np.clip(rim_rgb[0] * (1 - body_a) + col_r * body_a, 0, 255).astype(np.uint8)
    out[:, :, 1] = np.clip(rim_rgb[1] * (1 - body_a) + col_g * body_a, 0, 255).astype(np.uint8)
    out[:, :, 2] = np.clip(rim_rgb[2] * (1 - body_a) + col_b * body_a, 0, 255).astype(np.uint8)
    out[:, :, 3] = np.clip(rim_a * 255.0, 0, 255).astype(np.uint8)

    fg = Image.fromarray(out, mode="RGBA")
    glow = Image.new("RGBA", (S, S), (*glow_rgb, 0))
    glow.putalpha(Image.fromarray(np.clip(rim_a * 110, 0, 255).astype(np.uint8)))
    canvas = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    canvas.alpha_composite(glow.filter(ImageFilter.GaussianBlur(8)))
    canvas.alpha_composite(fg)
    return canvas.resize((64, 64), Image.LANCZOS)


def main():
    arrows_img = Image.open(os.path.join(MASTERS, "arrows_2x2.jpg"))
    hands_img = Image.open(os.path.join(MASTERS, "hands_2x2.jpg"))

    c_arrow_lobby = extract_quadrant_cutout(arrows_img, 0, 0)
    c_arrow_terran = extract_quadrant_cutout(arrows_img, 1, 0)
    c_arrow_zerg = extract_quadrant_cutout(arrows_img, 0, 1)
    c_arrow_protoss = extract_quadrant_cutout(arrows_img, 1, 1)

    c_hand_point = extract_quadrant_cutout(hands_img, 0, 0)
    c_hand_open = extract_quadrant_cutout(hands_img, 1, 0)
    c_hand_closed = extract_quadrant_cutout(hands_img, 0, 1)
    c_arrow_context = extract_quadrant_cutout(hands_img, 1, 1)

    atlas = Image.new("RGBA", (8 * 64, 6 * 64), (0, 0, 0, 0))

    def put(col: int, row: int, tile: Image.Image):
        assert tile.size == (64, 64)
        atlas.paste(tile, (col * 64, row * 64))

    # Row 0: 4 Main Arrows + Context Arrow + 3 Select Hover Brackets
    put(0, 0, place_arrow_64(c_arrow_lobby))
    put(1, 0, place_arrow_64(c_arrow_terran))
    put(2, 0, place_arrow_64(c_arrow_zerg))
    put(3, 0, place_arrow_64(c_arrow_protoss))
    put(4, 0, place_arrow_64(c_arrow_context, target_span=55))
    put(5, 0, render_select_bracket_64((46, 242, 68), (210, 255, 200)))
    put(6, 0, render_select_bracket_64((255, 206, 46), (255, 248, 196)))
    put(7, 0, render_select_bracket_64((255, 48, 36), (255, 196, 184)))

    # Row 1: 5 Target Reticles + 3 Lobby Gauntlet Hands
    put(0, 1, render_target_crosshair_64((46, 242, 68), (212, 255, 202)))
    put(1, 1, render_target_crosshair_64((178, 246, 56), (246, 255, 198)))
    put(2, 1, render_target_crosshair_64((255, 52, 34), (255, 204, 186)))
    put(3, 1, render_target_crosshair_64((146, 156, 162), (222, 228, 232), glow_alpha=50))
    put(4, 1, render_prohibition_void_64())
    put(5, 1, place_hand_64(c_hand_point, "lobby", "point"))
    put(6, 1, place_hand_64(c_hand_open, "lobby", "open"))
    put(7, 1, place_hand_64(c_hand_closed, "lobby", "closed"))

    # Row 2: Racial Hands & Grips (Terran, Zerg, Protoss) + Tactical I-Beam
    put(0, 2, place_hand_64(c_hand_point, "terran", "point"))
    put(1, 2, place_hand_64(c_hand_open, "terran", "open"))
    put(2, 2, place_hand_64(c_hand_closed, "terran", "closed"))
    put(3, 2, place_hand_64(c_hand_point, "zerg", "point"))
    put(4, 2, place_hand_64(c_hand_closed, "zerg", "closed"))
    put(5, 2, place_hand_64(c_hand_point, "protoss", "point"))
    put(6, 2, place_hand_64(c_hand_closed, "protoss", "closed"))
    put(7, 2, render_ibeam_64())

    # Rows 3, 4, 5: 8-Direction Edge-Scroll Chevrons (N, NE, E, SE, S, SW, W, NW)
    angles = [0, 45, 90, 135, 180, 225, 270, 315]
    for row, race in [(3, "terran"), (4, "zerg"), (5, "protoss")]:
        for col, ang in enumerate(angles):
            put(col, row, render_edgescroll_chevron_64(race, ang))

    os.makedirs(os.path.dirname(OUT_ATLAS), exist_ok=True)
    atlas.save(OUT_ATLAS, optimize=True)
    print(f"Saved {OUT_ATLAS} ({atlas.size[0]}x{atlas.size[1]}, {os.path.getsize(OUT_ATLAS)} bytes)")


if __name__ == "__main__":
    main()
