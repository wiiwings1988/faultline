#!/usr/bin/env python3
"""
Build the 8x14 (512x896 @2x = 64x64 per cell) HD Retina 7-Race RTS Mouse Cursor Atlas
`assets/ui/v19/cursors-hd-atlas.png` for CrossCraft (feat/wc-sc-integration).

Covers all 7 playable races (`terran`, `zerg`, `protoss`, `wc_human`, `wc_orc`, `wc_undead`, `wc_nightelf`)
plus `lobby`, with bespoke Normal & Clicked primary pointers, pointing hands, open grips, clicked clenched fists,
and 8-direction racial edge-scroll chevrons:
- Row 0: 4 SC/Lobby Normal Arrows (Lobby, Terran, Zerg, Protoss) + Context-Lobby + 3 Hover Select Brackets
- Row 1: 5 Command Target Reticles + 3 Lobby Hands (Hyperlink, GripOpen, GripClosed)
- Row 2: 4 SC/Lobby Clicked Arrows (Lobby, Terran, Zerg, Protoss) + 3 SC Open Grips + Tactical I-Beam
- Row 3: 6 Bespoke SC Racial Pointing & Clicked Clenched Hands (Terran, Zerg, Protoss)
- Rows 4..6: Terran, Zerg, Protoss 8-way Edge-Scroll Chevrons
- Row 7: 8 Warcraft Racial Normal & Clicked Primary Pointers (Human, Orc, Undead, Night Elf)
- Row 8: 8 Warcraft Racial Pointing & Clicked Clenched Hands (Human, Orc, Undead, Night Elf)
- Row 9: 4 Warcraft Racial Open Grips (Human, Orc, Undead, Night Elf)
- Rows 10..13: Human, Orc, Undead, Night Elf 8-way Edge-Scroll Chevrons
"""
import math
import os
from collections import deque
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../.."))
MASTERS = os.path.join(ROOT, "tools/ui/masters")
OUT_ATLAS = os.path.join(ROOT, "assets/ui/v19/cursors-hd-atlas.png")


def largest_connected_component(mask: np.ndarray) -> np.ndarray:
    """Keep only the primary connected foreground object so stray dust/glint specks cannot shift hotspots."""
    h, w = mask.shape
    vis = np.zeros((h, w), dtype=bool)
    best_coords = []
    for y in range(h):
        for x in range(w):
            if mask[y, x] and not vis[y, x]:
                comp = []
                q = deque([(y, x)])
                vis[y, x] = True
                while q:
                    cy, cx = q.popleft()
                    comp.append((cy, cx))
                    for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                        ny, nx = cy + dy, cx + dx
                        if 0 <= ny < h and 0 <= nx < w and mask[ny, nx] and not vis[ny, nx]:
                            vis[ny, nx] = True
                            q.append((ny, nx))
                if len(comp) > len(best_coords):
                    best_coords = comp
    out = np.zeros((h, w), dtype=bool)
    for cy, cx in best_coords:
        out[cy, cx] = True
    return out


def extract_quadrant_cutout(img: Image.Image, qx: int, qy: int, bg_thresh: int = 24) -> tuple[Image.Image, Image.Image]:
    """
    Extract (rgba_cutout, solid_core_mask) from a 512x512 master quadrant:
    - Morphological closing on bright pixels bridges all dark armor/bone/chitin joints
      while excluding faint outer glow halos; morphological opening trims thin 2px lens-flare whiskers.
    """
    w, h = img.size
    hw, hh = w // 2, h // 2
    sub = np.array(img.crop((qx * hw, qy * hh, (qx + 1) * hw, (qy + 1) * hh)).convert("RGBA"), dtype=np.float32)
    sh, sw = sub.shape[:2]
    max_c = sub[:, :, :3].max(axis=2)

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

    fg = ~ext

    bright_img = Image.fromarray(((fg & (max_c > 76)).astype(np.uint8) * 255), mode="L")
    closed = bright_img.filter(ImageFilter.MaxFilter(21)).filter(ImageFilter.MinFilter(21))
    opened = closed.filter(ImageFilter.MinFilter(7)).filter(ImageFilter.MaxFilter(7))
    solid_raw = fg & (np.array(opened) > 127)
    grouped = largest_connected_component(
        np.array(Image.fromarray((solid_raw.astype(np.uint8) * 255), mode="L").filter(ImageFilter.MaxFilter(15))) > 127
    )
    solid_mask = solid_raw & grouped
    if not solid_mask.any():
        solid_mask = fg

    ext_img = Image.fromarray((ext.astype(np.uint8) * 255), mode="L")
    near_ext = np.array(ext_img.filter(ImageFilter.MaxFilter(9))) > 0
    alpha = np.where(ext, 0.0, 255.0)
    fringe = fg & near_ext & (~solid_mask)
    alpha = np.where(fringe, np.clip((max_c - bg_thresh) / 34.0, 0.0, 1.0) * 225.0, alpha)
    aura_only = fg & (~solid_mask)
    alpha = np.where(aura_only, np.minimum(alpha, np.clip((max_c - bg_thresh) / 76.0, 0.0, 0.80) * 255.0), alpha)

    solid_img = Image.fromarray((solid_mask.astype(np.uint8) * 255), mode="L")
    keep_zone = np.array(solid_img.filter(ImageFilter.MaxFilter(25))) > 0
    alpha = np.where(keep_zone, alpha, 0.0)

    out = np.zeros_like(sub, dtype=np.uint8)
    scale = np.where(alpha > 8, np.minimum(1.32, 255.0 / np.maximum(alpha, 76.0)), 1.0)
    for c in range(3):
        out[:, :, c] = np.clip(sub[:, :, c] * scale, 0, 255).astype(np.uint8)
    out[:, :, 3] = np.clip(alpha, 0, 255).astype(np.uint8)

    ys, xs = np.where(alpha > 12)
    pad = 6
    x0, x1 = max(0, int(xs.min()) - pad), min(sw, int(xs.max()) + pad + 1)
    y0, y1 = max(0, int(ys.min()) - pad), min(sh, int(ys.max()) + pad + 1)
    return (
        Image.fromarray(out[y0:y1, x0:x1], mode="RGBA"),
        Image.fromarray((solid_mask[y0:y1, x0:x1].astype(np.uint8) * 255), mode="L"),
    )


def add_outline_and_shadow(
    icon: Image.Image,
    solid_alpha: Image.Image | None = None,
    outline_rgb=(4, 6, 8),
    shadow_alpha=155,
) -> Image.Image:
    """Wrap the solid body of a 64x64 RGBA cursor in a crisp 1px dark contrast rim + drop shadow."""
    base_a = solid_alpha if solid_alpha is not None else icon.split()[3]
    rim_a = base_a.filter(ImageFilter.MaxFilter(3))
    shd_a = base_a.filter(ImageFilter.GaussianBlur(1.35))

    canvas = Image.new("RGBA", icon.size, (0, 0, 0, 0))
    shd = Image.new("RGBA", icon.size, (0, 0, 0, 0))
    shd_arr = np.array(shd_a, dtype=np.float32) * (shadow_alpha / 255.0)
    shd_layer = Image.new("RGBA", icon.size, (0, 0, 0, 255))
    shd_layer.putalpha(Image.fromarray(np.clip(shd_arr, 0, 255).astype(np.uint8)))
    shd.paste(shd_layer, (1, 2))
    canvas.alpha_composite(shd)

    rim = Image.new("RGBA", icon.size, (*outline_rgb, 255))
    rim.putalpha(rim_a)
    canvas.alpha_composite(rim)

    canvas.alpha_composite(icon)
    return canvas


def place_arrow_64(
    cutout_pair: tuple[Image.Image, Image.Image],
    target_span: int = 53,
    boost_glow: float = 1.0,
    click_spark_rgb: tuple[int, int, int] | None = None,
) -> Image.Image:
    cutout, solid = cutout_pair
    s_arr = np.array(solid)
    sys, sxs = np.where(s_arr > 127)
    solid_w = max(1, int(sxs.max() - sxs.min() + 1))
    solid_h = max(1, int(sys.max() - sys.min() + 1))
    scale = min(target_span / solid_w, target_span / solid_h)

    nw, nh = max(1, round(cutout.width * scale)), max(1, round(cutout.height * scale))
    resized = cutout.resize((nw, nh), Image.LANCZOS)
    solid_resized = solid.resize((nw, nh), Image.LANCZOS)

    sharp = resized.filter(ImageFilter.UnsharpMask(radius=0.85, percent=95, threshold=2))
    sharp.putalpha(resized.split()[3])

    if boost_glow != 1.0:
        arr = np.array(sharp, dtype=np.float32)
        arr[:, :, :3] = np.clip(arr[:, :, :3] * boost_glow, 0, 255)
        sharp = Image.fromarray(arr.astype(np.uint8))

    tip_probe = np.array(solid_resized.filter(ImageFilter.MinFilter(3)))
    ys, xs = np.where(tip_probe > 110)
    if len(xs) == 0:
        ys, xs = np.where(np.array(solid_resized) > 96)
    idx = np.argmin(xs + ys)
    tip_x, tip_y = int(xs[idx]), int(ys[idx])

    cell = Image.new("RGBA", (64, 64), (0, 0, 0, 0))
    solid_cell = Image.new("L", (64, 64), 0)
    ox, oy = 4 - tip_x, 4 - tip_y
    cell.alpha_composite(sharp, (ox, oy))
    solid_cell.paste(solid_resized, (ox, oy))

    out = Image.new("RGBA", (64, 64), (0, 0, 0, 0))
    if click_spark_rgb is not None:
        glow_l = Image.new("RGBA", (64, 64), (0, 0, 0, 0))
        ImageDraw.Draw(glow_l).ellipse([3, 3, 17, 17], fill=(*click_spark_rgb, 150))
        out.alpha_composite(glow_l.filter(ImageFilter.GaussianBlur(2.2)))

    out.alpha_composite(add_outline_and_shadow(cell, solid_cell))
    out_arr = np.array(out, dtype=np.float32)
    ramp = np.minimum(np.arange(64, dtype=np.float32), np.arange(63, -1, -1, dtype=np.float32))
    edge_fade = np.clip(ramp / 2.0, 0.0, 1.0)
    out_arr[:, :, 3] *= np.minimum(edge_fade[None, :], edge_fade[:, None])
    return Image.fromarray(out_arr.astype(np.uint8), mode="RGBA")


def grade_mechanical_hand(cutout: Image.Image, faction: str, clicked: bool = False) -> Image.Image:
    arr = np.array(cutout, dtype=np.float32)
    r, g, b, a = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2], arr[:, :, 3]
    lum = 0.299 * r + 0.587 * g + 0.114 * b
    cyan_ness = np.clip((b - r) / 55.0 + np.clip((lum - 195.0) / 55.0, 0.0, 0.7), 0.0, 1.0)
    flare = 1.28 if clicked else 1.0

    if faction == "lobby":
        nr = r * 0.96 + (26 if clicked else 8) * cyan_ness
        ng = g * 1.00 + (34 if clicked else 14) * cyan_ness * flare
        nb = b * 1.04 + (42 if clicked else 18) * cyan_ness * flare
    elif faction == "terran":
        metal_r, metal_g, metal_b = lum * 0.78 + 6, lum * 0.82 + 8, lum * 0.76 + 6
        glow_r = (115 if clicked else 75) + lum * 0.35
        glow_g = (255 if clicked else 225) + lum * 0.14
        glow_b = (96 if clicked else 78) + lum * 0.22
        nr = metal_r * (1 - cyan_ness) + glow_r * cyan_ness
        ng = metal_g * (1 - cyan_ness) + glow_g * cyan_ness
        nb = metal_b * (1 - cyan_ness) + glow_b * cyan_ness
    else:
        nr, ng, nb = r, g, b

    out = np.stack([np.clip(nr, 0, 255), np.clip(ng, 0, 255), np.clip(nb, 0, 255), a], axis=-1).astype(np.uint8)
    return Image.fromarray(out, mode="RGBA")


def place_hand_64(
    cutout_pair: tuple[Image.Image, Image.Image],
    mode: str,
    mechanical_grade: str | None = None,
    boost_glow: float = 1.0,
) -> Image.Image:
    cutout, solid = cutout_pair
    if mechanical_grade is not None:
        cutout = grade_mechanical_hand(cutout, mechanical_grade, clicked=(mode == "closed"))

    s_arr = np.array(solid)
    sys, sxs = np.where(s_arr > 127)
    solid_w = max(1, int(sxs.max() - sxs.min() + 1))
    solid_h = max(1, int(sys.max() - sys.min() + 1))

    target_h = 54 if mode == "point" else (52 if mode == "open" else 47)
    scale = min(54 / solid_w, target_h / solid_h)
    nw, nh = max(1, round(cutout.width * scale)), max(1, round(cutout.height * scale))
    resized = cutout.resize((nw, nh), Image.LANCZOS)
    solid_resized = solid.resize((nw, nh), Image.LANCZOS)

    sharp = resized.filter(ImageFilter.UnsharpMask(radius=0.8, percent=92, threshold=2))
    sharp.putalpha(resized.split()[3])

    if boost_glow != 1.0:
        arr = np.array(sharp, dtype=np.float32)
        arr[:, :, :3] = np.clip(arr[:, :, :3] * boost_glow, 0, 255)
        sharp = Image.fromarray(arr.astype(np.uint8))

    cell = Image.new("RGBA", (64, 64), (0, 0, 0, 0))
    solid_cell = Image.new("L", (64, 64), 0)

    if mode == "point":
        probe = np.array(solid_resized.filter(ImageFilter.MinFilter(3)))
        ys, xs = np.where(probe > 120)
        if len(xs) == 0:
            ys, xs = np.where(np.array(solid_resized) > 96)
        min_y = int(ys.min())
        top_xs = xs[ys <= min_y + 3]
        tip_x = int(round(top_xs.mean()))
        ox = int(np.clip(28 - tip_x, 1, 63 - nw))
        oy = 4 - min_y
    else:
        ys, xs = np.where(np.array(solid_resized) > 96)
        cx = int(round(0.5 * (xs.min() + xs.max())))
        cy = int(round(0.5 * (ys.min() + ys.max())))
        ox = 32 - cx
        oy = 32 - cy

    cell.alpha_composite(sharp, (ox, oy))
    solid_cell.paste(solid_resized, (ox, oy))
    return add_outline_and_shadow(cell, solid_cell)


def render_select_bracket_64(main_rgb, hi_rgb) -> Image.Image:
    S = 256
    base = Image.new("RGBA", (S, S), (0, 0, 0, 0))

    def draw_pass(dr, color, w_main, w_echo):
        xL, xR = 62, S - 62
        yT, yB = 50, S - 50
        arm = 30
        for sgn, x in ((1, xL), (-1, xR)):
            pts = [(x + sgn * arm, yT), (x, yT), (x, yB), (x + sgn * arm, yB)]
            dr.line(pts, fill=color, width=w_main, joint="curve")
        exL, exR = 36, S - 36
        eyT, eyB = 68, S - 68
        earm = 18
        for sgn, x in ((1, exL), (-1, exR)):
            pts = [(x + sgn * earm, eyT), (x, eyT), (x, eyB), (x + sgn * earm, eyB)]
            dr.line(pts, fill=color, width=w_echo, joint="curve")
        r = w_main * 0.72
        dr.ellipse([128 - r, 128 - r, 128 + r, 128 + r], fill=color)

    glow_layer = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    draw_pass(ImageDraw.Draw(glow_layer), (*main_rgb, 150), 22, 16)
    base.alpha_composite(glow_layer.filter(ImageFilter.GaussianBlur(10)))

    casing = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    dr = ImageDraw.Draw(casing)
    draw_pass(dr, (5, 8, 9, 250), 24, 18)
    draw_pass(dr, (*main_rgb, 255), 14, 9)
    draw_pass(dr, (*hi_rgb, 245), 6, 4)
    base.alpha_composite(casing)

    return base.resize((64, 64), Image.LANCZOS)


def render_target_crosshair_64(main_rgb, hi_rgb, glow_alpha=155) -> Image.Image:
    S = 256
    base = Image.new("RGBA", (S, S), (0, 0, 0, 0))

    def draw_reticle(dr, color, w_arm, w_tick):
        c = 128
        gap = 28
        outer = 108
        tick_pos = 66
        tick_len = 22
        for dx, dy in ((0, -1), (0, 1), (-1, 0), (1, 0)):
            x0, y0 = c + dx * gap, c + dy * gap
            x1, y1 = c + dx * outer, c + dy * outer
            dr.line([(x0, y0), (x1, y1)], fill=color, width=w_arm)
            tx, ty = c + dx * tick_pos, c + dy * tick_pos
            px, py = -dy, dx
            dr.line([(tx - px * tick_len, ty - py * tick_len), (tx + px * tick_len, ty + py * tick_len)],
                    fill=color, width=w_tick)
        cb = 88
        cl = 20
        for sx in (-1, 1):
            for sy in (-1, 1):
                cx0, cy0 = c + sx * cb, c + sy * cb
                dr.line([(cx0 - sx * cl, cy0), (cx0, cy0), (cx0, cy0 - sy * cl)], fill=color, width=w_tick)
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
    S = 256
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    dx, dy = xx - 127.5, yy - 127.5
    r = np.hypot(dx, dy)

    ring_dist = np.abs(r - 80.0) - 16.0
    slash_perp = np.abs(dx - dy) / math.sqrt(2.0) - 15.0
    slash_dist = np.maximum(slash_perp, r - 82.0)
    sdf = np.minimum(ring_dist, slash_dist)

    inside = np.clip(-sdf / 14.0, 0.0, 1.0)
    gy, gx = np.gradient(inside)
    nz = 0.55
    norm = np.sqrt(gx * gx + gy * gy + nz * nz) + 1e-6
    nx, ny, nzz = -gx / norm, -gy / norm, nz / norm
    ndotl = np.clip(nx * -0.55 + ny * -0.65 + nzz * 0.52, 0.0, 1.0)
    spec = np.power(np.clip(ndotl, 0.0, 1.0), 8.0)

    col_r = np.clip(155 + 95 * ndotl + 80 * spec, 0, 255)
    col_g = np.clip(16 + 38 * ndotl + 115 * spec, 0, 255)
    col_b = np.clip(16 + 30 * ndotl + 95 * spec, 0, 255)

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
    4x supersampled (256->64) 3D-lit 3-stacked racial Edge-Scroll chevron cursor across all 7 SC+WC races!
    """
    S = 256
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    rad = math.radians(angle_deg)
    dx, dy = xx - 127.5, yy - 127.5
    fx, fy = math.sin(rad), -math.cos(rad)
    rx, ry = math.cos(rad), math.sin(rad)
    u = dx * rx + dy * ry
    v = dx * fx + dy * fy
    v_shifted = v - 12.0

    au = np.abs(u)
    curve_map = {
        "terran": 0.0,
        "zerg": 0.0022,
        "protoss": 0.0012,
        "wc_human": 0.0005,
        "wc_orc": 0.0024,
        "wc_undead": -0.0010,
        "wc_nightelf": 0.0028,
    }
    curve = curve_map.get(race, 0.001)
    sdfs = []
    for v_center, half_span, thick, slope in [
        (54.0, 68.0, 10.5, 0.58),
        (8.0,  58.0,  9.5, 0.58),
        (-36.0, 48.0, 8.5, 0.58),
    ]:
        spine_v = v_center - slope * au - curve * (au ** 2)
        perp = np.abs(v_shifted - spine_v) / math.hypot(1.0, slope)
        end_cut = au - half_span
        t = np.clip(au / half_span, 0.0, 1.0)
        if race in ("zerg", "wc_orc"):
            local_thick = thick * np.clip(1.14 - 0.60 * t, 0.25, 1.18)
        elif race in ("protoss", "wc_human"):
            local_thick = thick * (0.94 + 0.22 * np.sin(t * math.pi))
        elif race == "wc_undead":
            # Gothic barbed necropolis bone-rib taper
            barb = 0.22 * np.exp(-((t - 0.52) / 0.14) ** 2)
            local_thick = thick * np.clip(1.08 - 0.52 * t + barb, 0.24, 1.25)
        elif race == "wc_nightelf":
            # Graceful Kaldorei crescent-blade taper
            local_thick = thick * np.clip(1.05 * np.cos(t * 1.18), 0.22, 1.12)
        else:
            local_thick = thick
        sdfs.append(np.maximum(perp - local_thick, end_cut))

    sdf_all = np.minimum(np.minimum(sdfs[0], sdfs[1]), sdfs[2])
    is_lead = (sdfs[0] <= sdfs[1]) & (sdfs[0] <= sdfs[2])

    height = np.clip(-sdf_all / 9.5, 0.0, 1.0)
    gy, gx = np.gradient(height)
    nz = 0.52
    norm = np.sqrt(gx * gx + gy * gy + nz * nz) + 1e-6
    nx, ny, nzz = -gx / norm, -gy / norm, nz / norm
    ndotl = np.clip(nx * -0.55 + ny * -0.65 + nzz * 0.52, 0.0, 1.0)
    spec = np.power(ndotl, 7.0)
    core = np.clip(-sdf_all / 7.5, 0.0, 1.0)

    if race == "terran":
        col_r = 22 + 52 * ndotl + 95 * core * spec
        col_g = 128 + 110 * core + 55 * spec
        col_b = 26 + 48 * core + 80 * spec
        glow_rgb = (46, 238, 68)
        rim_rgb = (5, 9, 7)
    elif race == "zerg":
        col_r = 135 + 118 * core + 40 * spec
        col_g = 36 + 112 * (core ** 1.25) + 65 * spec
        col_b = 8 + 26 * core + 35 * spec
        glow_rgb = (255, 112, 20)
        rim_rgb = (22, 7, 3)
    elif race == "protoss":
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
    elif race == "wc_human":
        # Alliance Royal Gold + Faceted Sapphire Blue
        gold_r = 168 + 82 * ndotl + 65 * spec
        gold_g = 126 + 86 * ndotl + 58 * spec
        gold_b = 34 + 44 * ndotl + 52 * spec
        blue_r = 22 + 62 * core + 125 * spec
        blue_g = 86 + 112 * core + 88 * spec
        blue_b = 195 + 58 * core + 45 * spec
        col_r = np.where(is_lead, gold_r, blue_r)
        col_g = np.where(is_lead, gold_g, blue_g)
        col_b = np.where(is_lead, gold_b, blue_b)
        glow_rgb = (56, 146, 255)
        rim_rgb = (8, 12, 22)
    elif race == "wc_orc":
        # Horde Ivory Bone-Tusk Leading Crest + Crimson-Iron & Molten Amber Core
        tusk_r = 156 + 78 * ndotl + 52 * spec
        tusk_g = 132 + 72 * ndotl + 48 * spec
        tusk_b = 86 + 52 * ndotl + 42 * spec
        fire_r = 152 + 102 * core + 45 * spec
        fire_g = 32 + 108 * (core ** 1.35) + 68 * spec
        fire_b = 12 + 22 * core + 34 * spec
        col_r = np.where(is_lead, tusk_r, fire_r)
        col_g = np.where(is_lead, tusk_g, fire_g)
        col_b = np.where(is_lead, tusk_b, fire_b)
        glow_rgb = (255, 96, 22)
        rim_rgb = (20, 7, 5)
    elif race == "wc_undead":
        # Scourge Bleached Necropolis Bone Leading Crest + Spectral Soulfire Cyan-Teal
        bone_r = 138 + 78 * ndotl + 48 * spec
        bone_g = 128 + 74 * ndotl + 48 * spec
        bone_b = 98 + 56 * ndotl + 46 * spec
        soul_r = 14 + 82 * core + 115 * spec
        soul_g = 156 + 92 * core + 55 * spec
        soul_b = 158 + 88 * core + 52 * spec
        col_r = np.where(is_lead, bone_r, soul_r)
        col_g = np.where(is_lead, bone_g, soul_g)
        col_b = np.where(is_lead, bone_b, soul_b)
        glow_rgb = (38, 242, 224)
        rim_rgb = (7, 13, 15)
    else:
        # Night Elf Kaldorei Moon-Silver Filigree Leading Crest + Radiant Amethyst Moonstone
        silv_r = 142 + 88 * ndotl + 58 * spec
        silv_g = 150 + 88 * ndotl + 58 * spec
        silv_b = 176 + 72 * ndotl + 48 * spec
        moon_r = 118 + 108 * core + 72 * spec
        moon_g = 52 + 96 * core + 95 * spec
        moon_b = 192 + 62 * core + 48 * spec
        col_r = np.where(is_lead, silv_r, moon_r)
        col_g = np.where(is_lead, silv_g, moon_g)
        col_b = np.where(is_lead, silv_b, moon_b)
        glow_rgb = (192, 108, 255)
        rim_rgb = (12, 8, 22)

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
    arrows_click_img = Image.open(os.path.join(MASTERS, "arrows_sc_click_2x2.jpg"))
    hands_img = Image.open(os.path.join(MASTERS, "hands_2x2.jpg"))
    hands_zp_img = Image.open(os.path.join(MASTERS, "hands_zerg_protoss_2x2.jpg"))
    hands_open_a_img = Image.open(os.path.join(MASTERS, "hands_open_a_2x2.jpg"))
    hands_open_b_img = Image.open(os.path.join(MASTERS, "hands_open_b_2x2.jpg"))
    wc_arrows_ho_img = Image.open(os.path.join(MASTERS, "wc_arrows_human_orc_2x2.jpg"))
    wc_arrows_un_img = Image.open(os.path.join(MASTERS, "wc_arrows_undead_nightelf_2x2.jpg"))
    wc_hands_ho_img = Image.open(os.path.join(MASTERS, "wc_hands_human_orc_2x2.jpg"))
    wc_hands_un_img = Image.open(os.path.join(MASTERS, "wc_hands_undead_nightelf_2x2.jpg"))

    c_arrow_lobby = extract_quadrant_cutout(arrows_img, 0, 0)
    c_arrow_terran = extract_quadrant_cutout(arrows_img, 1, 0)
    c_arrow_zerg = extract_quadrant_cutout(arrows_img, 0, 1)
    c_arrow_protoss = extract_quadrant_cutout(arrows_img, 1, 1)

    c_arrow_click_lobby = extract_quadrant_cutout(arrows_click_img, 0, 0)
    c_arrow_click_terran = extract_quadrant_cutout(arrows_click_img, 1, 0)
    c_arrow_click_zerg = extract_quadrant_cutout(arrows_click_img, 0, 1)
    c_arrow_click_protoss = extract_quadrant_cutout(arrows_click_img, 1, 1)

    c_hand_point = extract_quadrant_cutout(hands_img, 0, 0)
    c_hand_open = extract_quadrant_cutout(hands_img, 1, 0)
    c_hand_closed = extract_quadrant_cutout(hands_img, 0, 1)
    c_arrow_context = extract_quadrant_cutout(hands_img, 1, 1)

    c_zerg_point = extract_quadrant_cutout(hands_zp_img, 0, 0)
    c_zerg_closed = extract_quadrant_cutout(hands_zp_img, 1, 0)
    c_protoss_point = extract_quadrant_cutout(hands_zp_img, 0, 1)
    c_protoss_closed = extract_quadrant_cutout(hands_zp_img, 1, 1)

    c_zerg_open = extract_quadrant_cutout(hands_open_a_img, 0, 0)
    c_protoss_open = extract_quadrant_cutout(hands_open_a_img, 1, 0)
    c_human_open = extract_quadrant_cutout(hands_open_a_img, 0, 1)
    c_orc_open = extract_quadrant_cutout(hands_open_a_img, 1, 1)
    c_undead_open = extract_quadrant_cutout(hands_open_b_img, 0, 0)
    c_nightelf_open = extract_quadrant_cutout(hands_open_b_img, 1, 0)

    c_arrow_human = extract_quadrant_cutout(wc_arrows_ho_img, 0, 0)
    c_arrow_click_human = extract_quadrant_cutout(wc_arrows_ho_img, 1, 0)
    c_arrow_orc = extract_quadrant_cutout(wc_arrows_ho_img, 0, 1)
    c_arrow_click_orc = extract_quadrant_cutout(wc_arrows_ho_img, 1, 1)

    c_arrow_undead = extract_quadrant_cutout(wc_arrows_un_img, 0, 0)
    c_arrow_click_undead = extract_quadrant_cutout(wc_arrows_un_img, 1, 0)
    c_arrow_nightelf = extract_quadrant_cutout(wc_arrows_un_img, 0, 1)
    c_arrow_click_nightelf = extract_quadrant_cutout(wc_arrows_un_img, 1, 1)

    c_human_point = extract_quadrant_cutout(wc_hands_ho_img, 0, 0)
    c_human_closed = extract_quadrant_cutout(wc_hands_ho_img, 1, 0)
    c_orc_point = extract_quadrant_cutout(wc_hands_ho_img, 0, 1)
    c_orc_closed = extract_quadrant_cutout(wc_hands_ho_img, 1, 1)

    c_undead_point = extract_quadrant_cutout(wc_hands_un_img, 0, 0)
    c_undead_closed = extract_quadrant_cutout(wc_hands_un_img, 1, 0)
    c_nightelf_point = extract_quadrant_cutout(wc_hands_un_img, 0, 1)
    c_nightelf_closed = extract_quadrant_cutout(wc_hands_un_img, 1, 1)

    atlas = Image.new("RGBA", (8 * 64, 14 * 64), (0, 0, 0, 0))

    def put(col: int, row: int, tile: Image.Image):
        assert tile.size == (64, 64)
        atlas.paste(tile, (col * 64, row * 64))

    # Row 0: 4 Main Normal Arrows + Context Arrow + 3 Select Hover Brackets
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
    put(5, 1, place_hand_64(c_hand_point, "point", mechanical_grade="lobby"))
    put(6, 1, place_hand_64(c_hand_open, "open", mechanical_grade="lobby"))
    put(7, 1, place_hand_64(c_hand_closed, "closed", mechanical_grade="lobby"))

    # Row 2: 4 Clicked Primary Arrows + 3 SC Open Grips + Tactical I-Beam
    put(0, 2, place_arrow_64(c_arrow_click_lobby, target_span=50, boost_glow=1.08, click_spark_rgb=(96, 224, 255)))
    put(1, 2, place_arrow_64(c_arrow_click_terran, target_span=50, boost_glow=1.08, click_spark_rgb=(72, 255, 96)))
    put(2, 2, place_arrow_64(c_arrow_click_zerg, target_span=50, boost_glow=1.08, click_spark_rgb=(255, 152, 36)))
    put(3, 2, place_arrow_64(c_arrow_click_protoss, target_span=50, boost_glow=1.08, click_spark_rgb=(72, 228, 255)))
    put(4, 2, place_hand_64(c_hand_open, "open", mechanical_grade="terran"))
    put(5, 2, place_hand_64(c_zerg_open, "open"))
    put(6, 2, place_hand_64(c_protoss_open, "open"))
    put(7, 2, render_ibeam_64())

    # Row 3: Bespoke SC Racial Pointing & Clicked Clenched Hands (Terran, Zerg, Protoss)
    put(0, 3, place_hand_64(c_hand_point, "point", mechanical_grade="terran"))
    put(1, 3, place_hand_64(c_hand_closed, "closed", mechanical_grade="terran"))
    put(2, 3, place_hand_64(c_zerg_point, "point"))
    put(3, 3, place_hand_64(c_zerg_closed, "closed", boost_glow=1.12))
    put(4, 3, place_hand_64(c_protoss_point, "point"))
    put(5, 3, place_hand_64(c_protoss_closed, "closed", boost_glow=1.08))

    # Rows 4, 5, 6: SC 8-Direction Edge-Scroll Chevrons
    angles = [0, 45, 90, 135, 180, 225, 270, 315]
    for row, race in [(4, "terran"), (5, "zerg"), (6, "protoss")]:
        for col, ang in enumerate(angles):
            put(col, row, render_edgescroll_chevron_64(race, ang))

    # Row 7: Warcraft 4 Races Normal & Clicked Primary Pointers
    put(0, 7, place_arrow_64(c_arrow_human, target_span=54))
    put(1, 7, place_arrow_64(c_arrow_click_human, target_span=51, boost_glow=1.08, click_spark_rgb=(108, 196, 255)))
    put(2, 7, place_arrow_64(c_arrow_orc, target_span=54))
    put(3, 7, place_arrow_64(c_arrow_click_orc, target_span=51, boost_glow=1.08, click_spark_rgb=(255, 132, 32)))
    put(4, 7, place_arrow_64(c_arrow_undead, target_span=54))
    put(5, 7, place_arrow_64(c_arrow_click_undead, target_span=51, boost_glow=1.08, click_spark_rgb=(64, 248, 232)))
    put(6, 7, place_arrow_64(c_arrow_nightelf, target_span=54))
    put(7, 7, place_arrow_64(c_arrow_click_nightelf, target_span=51, boost_glow=1.08, click_spark_rgb=(218, 148, 255)))

    # Row 8: Warcraft 4 Races Interactive Pointing & Clicked Clenched Hands
    put(0, 8, place_hand_64(c_human_point, "point"))
    put(1, 8, place_hand_64(c_human_closed, "closed", boost_glow=1.08))
    put(2, 8, place_hand_64(c_orc_point, "point"))
    put(3, 8, place_hand_64(c_orc_closed, "closed", boost_glow=1.08))
    put(4, 8, place_hand_64(c_undead_point, "point"))
    put(5, 8, place_hand_64(c_undead_closed, "closed", boost_glow=1.08))
    put(6, 8, place_hand_64(c_nightelf_point, "point"))
    put(7, 8, place_hand_64(c_nightelf_closed, "closed", boost_glow=1.08))

    # Row 9: Warcraft 4 Races Open Grips
    put(0, 9, place_hand_64(c_human_open, "open"))
    put(1, 9, place_hand_64(c_orc_open, "open"))
    put(2, 9, place_hand_64(c_undead_open, "open"))
    put(3, 9, place_hand_64(c_nightelf_open, "open"))

    # Rows 10, 11, 12, 13: Warcraft 8-Direction Edge-Scroll Chevrons
    for row, race in [(10, "wc_human"), (11, "wc_orc"), (12, "wc_undead"), (13, "wc_nightelf")]:
        for col, ang in enumerate(angles):
            put(col, row, render_edgescroll_chevron_64(race, ang))

    os.makedirs(os.path.dirname(OUT_ATLAS), exist_ok=True)
    atlas.save(OUT_ATLAS, optimize=True)
    print(f"Saved {OUT_ATLAS} ({atlas.size[0]}x{atlas.size[1]}, {os.path.getsize(OUT_ATLAS)} bytes)")


if __name__ == "__main__":
    main()
