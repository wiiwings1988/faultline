#!/usr/bin/env python3
"""
Deterministic calibrator & packer for V19-grade photorealistic Zerg and Protoss HUD mother plates
and 3x3 discrete photorealistic CGI racial advisor sprite sheets.
"""

from collections import deque
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
MASTERS = ROOT / "tools" / "ui" / "masters"
OUT_DIR = ROOT / "assets" / "hud" / "19"

DIES = {
    "zerg": [
        (104, 88, 411, 404),  # Die 0: Bone-fang Leviathan chitin radar frame
        (99, 87, 414, 408),   # Die 1: Wet crimson sinew-artery portrait frame
        (92, 90, 421, 410),   # Die 2: Tarnished bone-rimmed carapace bezel
        (85, 78, 426, 425),   # Die 3: Solid tight-bevel scarred carapace button cap
        (103, 75, 422, 408),  # Die 4: Bone-clamped crimson artery + gill-vent frame
        (64, 58, 450, 452),   # Die 5: Scarred dark Leviathan chitin base plate
    ],
    "protoss": [
        (98, 100, 413, 412),  # Die 0: Forged Aiur gold & Khaydarin crystal radar frame
        (111, 95, 403, 417),  # Die 1: Faceted Khaydarin crystal pylon portrait frame
        (92, 92, 419, 420),   # Die 2: Sculpted gold & crystal diamond bezel
        (86, 82, 426, 428),   # Die 3: Solid gold-trimmed midnight-obsidian button cap
        (111, 92, 419, 420),  # Die 4: Left Khaydarin crystal conduit + golden louver frame
        (66, 62, 446, 450),   # Die 5: Battle-scratched midnight-obsidian & gold-clasp base plate
    ],
}

HOLLOW_IDS = {0, 1, 2, 4}


def clean_center_cavity(tile: np.ndarray, threshold: int = 26) -> None:
    """Center-seeded BFS that zeroes JPEG dark noise inside hollow frame cavities."""
    h, w, _ = tile.shape
    vis = np.zeros((h, w), dtype=bool)
    q = deque([(h // 2, w // 2)])
    vis[h // 2, w // 2] = True
    while q:
        y, x = q.popleft()
        tile[y, x] = (0, 0, 0)
        for ny, nx in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1)):
            if 0 <= ny < h and 0 <= nx < w and not vis[ny, nx]:
                if int(tile[ny, nx, 0]) + int(tile[ny, nx, 1]) + int(tile[ny, nx, 2]) <= threshold:
                    vis[ny, nx] = True
                    q.append((ny, nx))


def cross_blend_rails(tile: np.ndarray, box: tuple[int, int, int, int], blend: int = 8) -> None:
    """Smoothly cross-blend opposite ends of straight 9-slice rails so tiling/stretching has zero step seams."""
    x0, y0, x1, y1 = box
    xl = x0 + 4
    xr = x1 - 4 - 1
    yt = y0 + 4
    yb = y1 - 4 - 1

    for y_start, y_end in ((0, yt), (yb + 1, 512)):
        for k in range(blend):
            t = 0.5 * (1.0 - k / blend)
            left_col = tile[y_start:y_end, xl + k].astype(np.float32)
            right_col = tile[y_start:y_end, xr - k].astype(np.float32)
            tile[y_start:y_end, xl + k] = np.clip(np.round(left_col * (1.0 - t) + right_col * t), 0, 255).astype(np.uint8)
            tile[y_start:y_end, xr - k] = np.clip(np.round(right_col * (1.0 - t) + left_col * t), 0, 255).astype(np.uint8)

    for x_start, x_end in ((0, xl), (xr + 1, 512)):
        for k in range(blend):
            t = 0.5 * (1.0 - k / blend)
            top_row = tile[yt + k, x_start:x_end].astype(np.float32)
            bot_row = tile[yb - k, x_start:x_end].astype(np.float32)
            tile[yt + k, x_start:x_end] = np.clip(np.round(top_row * (1.0 - t) + bot_row * t), 0, 255).astype(np.uint8)
            tile[yb - k, x_start:x_end] = np.clip(np.round(bot_row * (1.0 - t) + top_row * t), 0, 255).astype(np.uint8)


def calibrate_plate(race: str, src_path: Path, dst_path: Path) -> None:
    im = Image.open(src_path).convert("RGB").resize((1536, 1024), Image.Resampling.LANCZOS)
    arr = np.array(im, dtype=np.uint8)

    for die_id, box in enumerate(DIES[race]):
        ox = (die_id % 3) * 512
        oy = (die_id // 3) * 512
        tile = arr[oy : oy + 512, ox : ox + 512]
        if die_id in HOLLOW_IDS:
            clean_center_cavity(tile, threshold=26)
        cross_blend_rails(tile, box, blend=8)

    out_im = Image.fromarray(arr, mode="RGB")
    out_im.save(dst_path, format="WEBP", quality=93, method=6)
    print(f"Saved {dst_path.relative_to(ROOT)} ({dst_path.stat().st_size // 1024} KB)")


def align_and_pack_advisor_3x3(src_path: Path, dst_path: Path) -> None:
    """Pack 3x3 photorealistic CGI advisor sheet at 768x768 (256x256 per cell) with upper-crown registration."""
    S = 256
    im = Image.open(src_path).convert("RGB").resize((S * 3, S * 3), Image.Resampling.LANCZOS)
    arr = np.array(im, dtype=np.float32)

    # Align subtle 1-4px framing drift across the 9 cells using the rigid upper cranium/crown band (rows 18..112)
    ref_cell = arr[0:S, 0:S]
    ref_band = ref_cell[18:112, 36 : S - 36].mean(axis=2)
    out = np.zeros_like(arr, dtype=np.uint8)

    for idx in range(9):
        cx = (idx % 3) * S
        cy = (idx // 3) * S
        cell = arr[cy : cy + S, cx : cx + S]
        if idx == 0:
            out[cy : cy + S, cx : cx + S] = np.clip(np.round(cell), 0, 255).astype(np.uint8)
            continue

        best_dx, best_dy = 0, 0
        best_err = float("inf")
        # Exclude intentional head-turn cells (2 and 6) from horizontal lock override beyond +-2px
        max_shift = 2 if idx in (2, 6) else 5
        for dy in range(-max_shift, max_shift + 1):
            for dx in range(-max_shift, max_shift + 1):
                cand = cell[18 + dy : 112 + dy, 36 + dx : S - 36 + dx].mean(axis=2)
                err = float(np.mean(np.abs(cand - ref_band)))
                if err < best_err:
                    best_err = err
                    best_dx, best_dy = dx, dy

        shifted = np.zeros_like(cell)
        src_y0 = max(0, best_dy)
        src_y1 = min(S, S + best_dy)
        dst_y0 = max(0, -best_dy)
        dst_y1 = dst_y0 + (src_y1 - src_y0)

        src_x0 = max(0, best_dx)
        src_x1 = min(S, S + best_dx)
        dst_x0 = max(0, -best_dx)
        dst_x1 = dst_x0 + (src_x1 - src_x0)

        shifted[dst_y0:dst_y1, dst_x0:dst_x1] = cell[src_y0:src_y1, src_x0:src_x1]
        out[cy : cy + S, cx : cx + S] = np.clip(np.round(shifted), 0, 255).astype(np.uint8)

    Image.fromarray(out, mode="RGB").save(dst_path, format="WEBP", quality=92, method=6)
    print(f"Saved {dst_path.relative_to(ROOT)} ({dst_path.stat().st_size // 1024} KB)")


def main() -> None:
    MASTERS.mkdir(parents=True, exist_ok=True)
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    calibrate_plate("zerg", MASTERS / "zerg_hud_plate_master.jpg", OUT_DIR / "plate-zerg.webp")
    calibrate_plate("protoss", MASTERS / "protoss_hud_plate_master.jpg", OUT_DIR / "plate-protoss.webp")
    align_and_pack_advisor_3x3(MASTERS / "zerg_advisor_3x3_master.jpg", OUT_DIR / "advisor-zerg.webp")
    align_and_pack_advisor_3x3(MASTERS / "protoss_advisor_3x3_master.jpg", OUT_DIR / "advisor-protoss.webp")


if __name__ == "__main__":
    main()
