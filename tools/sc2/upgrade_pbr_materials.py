#!/usr/bin/env python3
"""
PLACEHOLDER_SC2: Calibrate SC2 M3 -> GLB PBR materials (V3 Physical PBR) toward `docs/units/Human-Materials.md`.

Key V3 physical PBR upgrades closing the rendering gap against authored assets (Firebat 07, Marine 12 B2, Marauder 02D, Medic 01C, SCV 01B):
  1. Physical Dielectric F0 (`KHR_materials_specular` recalibrated from 3.6x-10x plastic blowout down to <= 1.15 physical IOR):
     - Eliminates the whitewashed PVC/porcelain sheen on Terran armor, Protoss gold, and Zerg chitin.
  2. True Bimodal Metalness & Roughness Separation (no grey-soup 0.35-0.49 metalness):
     - Terran: matte recesses/rubber (M~0.06, R~0.78), baked armor enamel & team paint (M~0.18-0.22, R~0.44-0.54),
       conductive cast-iron/steel frames (M~0.72-0.80, R~0.36-0.44), bare worn steel bevels (M~0.88-0.94, R~0.22-0.28).
     - Protoss: true conductor 22k Khalai gold & forged alloy (M~0.78-0.94, R~0.18-0.36) reflecting the stage's HDR PMREM
       `BattlefieldIBL`, contrasted against matte dark obsidian crevices (M~0.08, R~0.74) & satin team inlays (M~0.26).
     - Zerg: pure dielectric organic flesh/chitin (M~0.01, R~0.20-0.78) with lifted shadow-readable deep oxblood/umber albedo,
       paired with runtime `MeshPhysicalMaterial` wet mucus clearcoat & sun-coupled subsurface wrap.
  3. Grounded Linear Albedo Ceilings Matching Firebat 07 / Marine 12 B2:
     - Anchors Terran outer plates around linear 0.415 (sRGB ~173) instead of chalky 0.565..0.88, keeping highlights crisp
       beneath the Main-Menu 0.654 soft-knee and letting HDR PMREM speculars carry surface readability.
"""
from __future__ import annotations

import argparse
import concurrent.futures
import hashlib
import io
import json
import os
import struct
import sys
import tempfile
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image

SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parent.parent
REF_DIR = REPO_ROOT / "参考"

sys.path.insert(0, str(SCRIPT_DIR))
sys.path.insert(0, str(REF_DIR / "tools"))
sys.path.insert(0, str(REF_DIR / "tools/m3lib"))

import build_actor_vfx_packs as pack_builder  # type: ignore  # noqa: E402
import m3  # type: ignore  # noqa: E402
import m3_to_glb  # type: ignore  # noqa: E402

MODEL_OUT = REPO_ROOT / "assets/placeholder-sc2/terran/models"

PILOT_STEMS: list[str] = [
    # Terran structures, addons & construction scaffolding
    "command_center",
    "planetary_fortress",
    "supply_depot",
    "barracks",
    "refinery",
    "bunker",
    "factory",
    "missile_turret",
    "tech_lab",
    "reactor",
    "terran_build",
    # Terran soldiers & vehicles
    "scv",
    "mule",
    "marine",
    "marine_death",
    "firebat",
    "marauder",
    "hellion",
    "hellbat",
    "hellion_morph",
    "siege_tank",
    "siege_tank_sieged",
    "siege_tank_morph",
    "viking_morph",
    "medivac",
    # Protoss opening base & squad sample
    "nexus",
    "pylon",
    "gateway",
    "probe",
    "zealot",
    "stalker",
    # Zerg opening base & squad sample
    "hatchery",
    "spawning_pool",
    "overlord",
    "drone",
    "zergling",
    "queen",
    # Pilot structure death wrecks & under-construction collapses
    "command_center_death",
    "orbital_command_death",
    "planetary_fortress_death",
    "supply_depot_death",
    "supply_depot_death_alt",
    "supply_depot_lowered_death",
    "supply_depot_lowered_death_alt",
    "barracks_death",
    "barracks_death_alt",
    "refinery_death",
    "refinery_death_alt",
    "bunker_death",
    "bunker_death_alt",
    "factory_death",
    "factory_death_alt",
    "missile_turret_death",
    "missile_turret_death_alt",
    "tech_lab_death",
    "reactor_death",
    "terran_large_building_death",
    "terran_building_death",
    "nexus_death",
    "pylon_death",
    "gateway_death",
    "warpgate_death",
    "hatchery_death",
    "lair_death",
    "hive_death",
    "spawning_pool_death",
    "zerg_large_building_death",
    "zerg_building_death",
]


def _resize_rgba_unpremultiplied(img: Image.Image, target_wh: tuple[int, int], resample: Image.Resampling) -> Image.Image:
    """Resize RGBA without PIL alpha-premultiplication wiping RGB where A==0 (e.g. team-mask & SC2 specular DDS)."""
    if img.mode == "RGBA":
        rgb = img.convert("RGB").resize(target_wh, resample)
        a = img.getchannel("A").resize(target_wh, resample)
        r, g, b = rgb.split()
        return Image.merge("RGBA", (r, g, b, a))
    return img.resize(target_wh, resample)


def _resize_max_hq(img: Image.Image, max_side: int) -> Image.Image:
    w, h = img.size
    if max(w, h) <= max_side:
        return img
    scale = max_side / float(max(w, h))
    target_wh = (max(1, int(round(w * scale))), max(1, int(round(h * scale))))
    return _resize_rgba_unpremultiplied(img, target_wh, Image.Resampling.LANCZOS)


def _resize_float(arr: np.ndarray, target_hw: tuple[int, int]) -> np.ndarray:
    if arr.shape[:2] == target_hw:
        return arr
    if arr.ndim == 2:
        im = Image.fromarray(np.clip(np.rint(arr * 255.0), 0, 255).astype(np.uint8), mode="L")
        im = im.resize((target_hw[1], target_hw[0]), Image.Resampling.BILINEAR)
        return np.array(im, dtype=np.float32) / 255.0
    im = Image.fromarray(np.clip(np.rint(arr * 255.0), 0, 255).astype(np.uint8), mode="RGBA")
    im = _resize_rgba_unpremultiplied(im, (target_hw[1], target_hw[0]), Image.Resampling.BILINEAR)
    return np.array(im, dtype=np.float32) / 255.0


def _png_bytes(arr_uint8: np.ndarray, mode: str, max_side: int) -> bytes:
    img = _resize_max_hq(Image.fromarray(arr_uint8, mode=mode), max_side)
    buf = io.BytesIO()
    img.save(buf, format="PNG", compress_level=6)
    return buf.getvalue()


def _srgb_to_linear(c: np.ndarray) -> np.ndarray:
    return np.where(c <= 0.04045, c / 12.92, np.power((c + 0.055) / 1.055, 2.4))


def _linear_to_srgb(c: np.ndarray) -> np.ndarray:
    c = np.clip(c, 0.0, 1.0)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(c, 1.0 / 2.4) - 0.055)


def infer_race_from_casc(casc_path: str, stem: str) -> str:
    low = casc_path.lower()
    if "/zerg/" in low or stem.startswith("zerg"):
        return "zerg"
    if "/protoss/" in low or stem.startswith("protoss"):
        return "protoss"
    return "terran"


def extract_spec_signal(rgba: np.ndarray, spec_chan: int) -> np.ndarray:
    if spec_chan == 2:
        return rgba[:, :, 3]
    if spec_chan == 3:
        return rgba[:, :, 0]
    if spec_chan == 4:
        return rgba[:, :, 1]
    if spec_chan == 5:
        return rgba[:, :, 2]
    rgb_lum = 0.2126 * rgba[:, :, 0] + 0.7152 * rgba[:, :, 1] + 0.0722 * rgba[:, :, 2]
    if float(rgb_lum.mean()) < 0.015 and float(rgba[:, :, 3].std()) > 0.01:
        return rgba[:, :, 3]
    return rgb_lum


def decode_normal_xy_and_curvature(
    norm_path: Path | None,
    target_hw: tuple[int, int],
) -> tuple[np.ndarray, np.ndarray]:
    if norm_path is None or not norm_path.exists():
        z = np.zeros(target_hw, dtype=np.float32)
        return z, z
    rgba = np.array(_resize_max_hq(Image.open(norm_path).convert("RGBA"), 1024), dtype=np.float32) / 255.0
    rgba = _resize_float(rgba, target_hw)
    if rgba[:, :, 2].mean() < 0.08 and rgba[:, :, 3].std() > 0.002:
        nx = rgba[:, :, 3] * 2.0 - 1.0
        ny = -(rgba[:, :, 1] * 2.0 - 1.0)
    else:
        nx = rgba[:, :, 0] * 2.0 - 1.0
        ny = -(rgba[:, :, 1] * 2.0 - 1.0)
    dnx_dx = 0.5 * (np.roll(nx, -1, axis=1) - np.roll(nx, 1, axis=1))
    dny_dy = 0.5 * (np.roll(ny, 1, axis=0) - np.roll(ny, -1, axis=0))
    curv = dnx_dx + dny_dy
    convex = np.clip(curv * 2.5, 0.0, 1.0)
    concave = np.clip(-curv * 2.7, 0.0, 1.0)
    return convex, concave


def build_pbr_normal_png(norm_path: Path) -> bytes:
    rgba = np.array(_resize_max_hq(Image.open(norm_path).convert("RGBA"), 1024), dtype=np.float32) / 255.0
    if rgba[:, :, 2].mean() < 0.08 and rgba[:, :, 3].std() > 0.002:
        nx = rgba[:, :, 3] * 2.0 - 1.0
        ny = -(rgba[:, :, 1] * 2.0 - 1.0)
    else:
        nx = rgba[:, :, 0] * 2.0 - 1.0
        ny = -(rgba[:, :, 1] * 2.0 - 1.0)
    nz = np.sqrt(np.clip(1.0 - nx * nx - ny * ny, 0.0, 1.0))
    length = np.sqrt(np.maximum(nx * nx + ny * ny + nz * nz, 1e-8))
    nx, ny, nz = nx / length, ny / length, nz / length
    out = np.empty((rgba.shape[0], rgba.shape[1], 3), dtype=np.uint8)
    out[:, :, 0] = np.clip(np.rint((nx * 0.5 + 0.5) * 255.0), 0, 255).astype(np.uint8)
    out[:, :, 1] = np.clip(np.rint((ny * 0.5 + 0.5) * 255.0), 0, 255).astype(np.uint8)
    out[:, :, 2] = np.clip(np.rint((nz * 0.5 + 0.5) * 255.0), 0, 255).astype(np.uint8)
    return _png_bytes(out, "RGB", 1024)


def resolve_m3_standard_or_composite(model: Any, mref_idx: int) -> Any | None:
    mrefs = getattr(model, "materialReferences", []) or []
    if mref_idx < 0 or mref_idx >= len(mrefs):
        return None
    mr = mrefs[mref_idx]
    if mr.materialType == 1:
        smats = getattr(model, "standardMaterials", []) or []
        return smats[mr.materialIndex] if mr.materialIndex < len(smats) else None
    if mr.materialType == 3:
        cmps = getattr(model, "compositeMaterials", []) or []
        if mr.materialIndex < len(cmps):
            cm = cmps[mr.materialIndex]
            for sec in getattr(cm, "sections", []) or []:
                sub_idx = int(getattr(sec, "materialReferenceIndex", -1))
                if 0 <= sub_idx < len(mrefs) and mrefs[sub_idx].materialType == 1:
                    smats = getattr(model, "standardMaterials", []) or []
                    mi = mrefs[sub_idx].materialIndex
                    if mi < len(smats):
                        return smats[mi]
    return None


def build_coupled_base_and_mr(
    diff_path: Path | None,
    alpha_mask_path: Path | None,
    spec_path: Path | None,
    norm_path: Path | None,
    diff_chan_setting: int,
    alpha_chan_setting: int,
    spec_chan_setting: int,
    spec_mult: float,
    specularity: float,
    blend_mode: int,
    cutout_thresh: int,
    race: str,
    exposure: float = 1.85,
    mat_name: str = "",
) -> tuple[tuple[bytes, str, float | None] | None, bytes | None, np.ndarray | None]:
    """
    Jointly synthesizes 1024px `baseColor` and 512px `metallicRoughness` so value tiers
    (Terran industrial bone-ivory/cast-iron, Protoss 22k Khalai gold & psionic crystals,
    Zerg dark wet visceral flesh/chitin, faceted Mineral crystals, and volcanic Vespene Geysers)
    share consistent albedo, cavity AO, roughness, and metalness.
    """
    spec_norm_full: np.ndarray | None = None
    spec_hw: tuple[int, int] | None = None
    if spec_path is not None and spec_path.exists() and blend_mode in (0, 1):
        s_rgba = np.array(_resize_max_hq(Image.open(spec_path).convert("RGBA"), 512), dtype=np.float32) / 255.0
        spec_hw = s_rgba.shape[:2]
        sig = extract_spec_signal(s_rgba, spec_chan_setting)
        nz = sig > 0.01
        p92 = float(np.percentile(sig[nz], 92)) if np.count_nonzero(nz) > 64 else 0.25
        spec_norm_full = np.clip((sig / max(p92, 0.08)) * min(1.28, 0.72 + 0.15 * spec_mult), 0.0, 1.0)

    if diff_path is None or not diff_path.exists():
        mr_bytes = None
        if spec_norm_full is not None and spec_hw is not None:
            shininess_bonus = np.clip((specularity - 20.0) / 80.0, 0.0, 0.10)
            rough = np.clip(0.64 - spec_norm_full * 0.34 - shininess_bonus * 0.5, 0.24, 0.76)
            metal = np.clip(0.22 + spec_norm_full * 0.48, 0.14, 0.72) if race != "zerg" else np.clip(0.02 + spec_norm_full * 0.08, 0.0, 0.10)
            mr_u8 = np.empty((spec_hw[0], spec_hw[1], 3), dtype=np.uint8)
            mr_u8[:, :, 0] = 255
            mr_u8[:, :, 1] = np.clip(np.rint(rough * 255.0), 0, 255).astype(np.uint8)
            mr_u8[:, :, 2] = np.clip(np.rint(metal * 255.0), 0, 255).astype(np.uint8)
            mr_bytes = _png_bytes(mr_u8, "RGB", 512)
        return None, mr_bytes, None

    rgba = np.array(_resize_max_hq(Image.open(diff_path).convert("RGBA"), 1024), dtype=np.float32) / 255.0
    raw_rgb = rgba[:, :, :3]
    raw_a = rgba[:, :, 3]
    hw = raw_rgb.shape[:2]
    diff_stem = diff_path.stem.lower()

    if "resourcecrystaldiff" in diff_stem:
        # Faceted Sky-Sapphire Mineral Crystal PBR:
        #   - Deep royal-sapphire crevices between crystal stalks for crisp 3D cluster separation
        #   - Vibrant translucent sky-azure / cyan prism faces (never clipped flat #0548FF blob)
        #   - Razor-sharp ice-cyan / white-cyan bevel ridges from `trev_Crystal_Norms.dds` curvature
        convex, concave = decode_normal_xy_and_curvature(norm_path, hw)
        spec_c = _resize_float(spec_norm_full, hw) if spec_norm_full is not None else np.full(hw, 0.5, dtype=np.float32)
        t_thick = np.clip((raw_a - 0.12) / 0.27, 0.0, 1.0)
        edge = np.clip(convex * (0.55 + 0.85 * spec_c), 0.0, 1.0)
        crevice = np.clip(concave * 1.15 + (1.0 - spec_c) * 0.25, 0.0, 1.0)
        face_t = np.clip(0.52 * spec_c + 0.48 * t_thick, 0.0, 1.0)

        c_deep = np.array([0.002, 0.015, 0.115], dtype=np.float32)   # deep sapphire root/crevice #06225E
        c_mid = np.array([0.012, 0.245, 0.760], dtype=np.float32)    # rich azure prism body #1C8BE0
        c_cyan = np.array([0.065, 0.560, 0.960], dtype=np.float32)   # translucent sky-cyan #46C4FC
        c_ridge = np.array([0.620, 0.950, 1.000], dtype=np.float32)  # gleaming ice-cyan ridge #CFFAFF

        lin_c = c_mid[None, None, :] * (1.0 - face_t[:, :, None]) + c_cyan[None, None, :] * face_t[:, :, None]
        lin_c = lin_c * (1.0 - crevice[:, :, None] * 0.78) + c_deep[None, None, :] * (crevice[:, :, None] * 0.78)
        lin_c = lin_c * (1.0 - edge[:, :, None] * 0.76) + c_ridge[None, None, :] * (edge[:, :, None] * 0.76)
        rgb = _linear_to_srgb(np.clip(lin_c, 0.0, 1.0))

        out = np.empty((hw[0], hw[1], 4), dtype=np.uint8)
        out[:, :, :3] = np.clip(np.rint(rgb * 255.0), 0, 255).astype(np.uint8)
        out[:, :, 3] = 255

        rough_c = np.clip(0.14 - spec_c * 0.07 - edge * 0.04 + concave * 0.22, 0.05, 0.34)
        metal_c = np.clip(0.04 + spec_c * 0.06 + edge * 0.04, 0.03, 0.14)
        ao_c = np.clip(1.0 - crevice * 0.78, 0.13, 1.0)
        mr_hw = (min(512, hw[0]), min(512, hw[1]))
        mr_u8 = np.empty((mr_hw[0], mr_hw[1], 3), dtype=np.uint8)
        mr_u8[:, :, 0] = np.clip(np.rint(_resize_float(ao_c, mr_hw) * 255.0), 0, 255).astype(np.uint8)
        mr_u8[:, :, 1] = np.clip(np.rint(_resize_float(rough_c, mr_hw) * 255.0), 0, 255).astype(np.uint8)
        mr_u8[:, :, 2] = np.clip(np.rint(_resize_float(metal_c, mr_hw) * 255.0), 0, 255).astype(np.uint8)
        return (_png_bytes(out, "RGBA", 1024), "OPAQUE", None), _png_bytes(mr_u8, "RGB", 512), None

    mat_low = mat_name.lower()
    is_protoss_crystal = (
        blend_mode in (0, 1)
        and race == "protoss"
        and "crystal" in mat_low
    )
    if is_protoss_crystal:
        # Faceted Psionic Cyan Gem (Nexus top crystal, Pylon crystal, Gateway warp crystal):
        # High-clarity opaque/dense gem so dark soil never muddies the crystal, with bright ice-cyan ridges
        convex, concave = decode_normal_xy_and_curvature(norm_path, hw)
        spec_c = _resize_float(spec_norm_full, hw) if spec_norm_full is not None else np.full(hw, 0.55, dtype=np.float32)
        lin_raw = _srgb_to_linear(np.clip(raw_rgb, 0.0, 1.0))
        lum_raw = 0.2126 * lin_raw[:, :, 0] + 0.7152 * lin_raw[:, :, 1] + 0.0722 * lin_raw[:, :, 2]
        t_val = np.clip(lum_raw * 3.2 + spec_c * 0.38, 0.0, 1.0)
        edge = np.clip(convex * (0.50 + 0.85 * spec_c), 0.0, 1.0)
        seam_ao = 1.0 - 0.52 * concave

        c_base = np.array([0.006, 0.085, 0.320], dtype=np.float32)
        c_bright = np.array([0.065, 0.580, 0.960], dtype=np.float32)
        c_edge = np.array([0.650, 0.960, 1.000], dtype=np.float32)
        lin_c = (c_base[None, None, :] * (1.0 - t_val[:, :, None]) + c_bright[None, None, :] * t_val[:, :, None]) * seam_ao[:, :, None]
        lin_c = lin_c * (1.0 - edge[:, :, None] * 0.72) + c_edge[None, None, :] * (edge[:, :, None] * 0.72)
        rgb = _linear_to_srgb(np.clip(lin_c, 0.0, 1.0))

        out = np.empty((hw[0], hw[1], 4), dtype=np.uint8)
        out[:, :, :3] = np.clip(np.rint(rgb * 255.0), 0, 255).astype(np.uint8)
        out[:, :, 3] = 255

        rough_c = np.clip(0.14 - spec_c * 0.07 - edge * 0.04 + concave * 0.18, 0.05, 0.30)
        metal_c = np.clip(0.05 + spec_c * 0.08, 0.04, 0.16)
        ao_c = np.clip(1.0 - concave * 0.72, 0.18, 1.0)
        mr_hw = (min(512, hw[0]), min(512, hw[1]))
        mr_u8 = np.empty((mr_hw[0], mr_hw[1], 3), dtype=np.uint8)
        mr_u8[:, :, 0] = np.clip(np.rint(_resize_float(ao_c, mr_hw) * 255.0), 0, 255).astype(np.uint8)
        mr_u8[:, :, 1] = np.clip(np.rint(_resize_float(rough_c, mr_hw) * 255.0), 0, 255).astype(np.uint8)
        mr_u8[:, :, 2] = np.clip(np.rint(_resize_float(metal_c, mr_hw) * 255.0), 0, 255).astype(np.uint8)
        return (_png_bytes(out, "RGBA", 1024), "OPAQUE", None), _png_bytes(mr_u8, "RGB", 512), None

    if blend_mode == 0 and ("geyser_diffuse" in diff_stem or "rocks_diffuse" in diff_stem):
        # Volcanic Basalt & Vespene Vent PBR (grounded earthy basalt rock + glowing emerald vent throat, zero 1.85x chalk blowout)
        convex, concave = decode_normal_xy_and_curvature(norm_path, hw)
        spec_g = _resize_float(spec_norm_full, hw) if spec_norm_full is not None else np.full(hw, 0.25, dtype=np.float32)
        lin = _srgb_to_linear(np.clip(raw_rgb, 0.0, 1.0))
        srgb_lum = 0.2126 * raw_rgb[:, :, 0] + 0.7152 * raw_rgb[:, :, 1] + 0.0722 * raw_rgb[:, :, 2]
        nz = srgb_lum > 0.02
        vals = srgb_lum[nz] if np.count_nonzero(nz) > 64 else np.array([0.18, 0.30, 0.42], dtype=np.float32)
        q15, q50, q85 = [float(x) for x in np.percentile(vals, [15, 50, 85])]
        xp = np.array([0.0, max(0.02, q15), max(q15 + 0.03, q50), max(q50 + 0.04, q85), 1.0], dtype=np.float32)
        fp = np.array([0.003, 0.014, 0.068, 0.165, 0.30], dtype=np.float32)
        rock_lum = np.interp(srgb_lum, xp, fp).astype(np.float32)
        seam_ao = 1.0 - 0.58 * concave
        ridge = np.clip(convex * 0.65, 0.0, 1.0)
        rock_lum = np.clip(rock_lum * seam_ao + ridge * 0.032, 0.003, 0.34)

        lum_lin = np.maximum(0.2126 * lin[:, :, 0] + 0.7152 * lin[:, :, 1] + 0.0722 * lin[:, :, 2], 1e-5)
        rock_lin = lin * (rock_lum / lum_lin)[:, :, None] * np.array([0.96, 0.94, 0.90], dtype=np.float32)[None, None, :]

        # Enrich emerald-green vespene sulfur crust inside the 3 crater throats (replacing chalky pale yellow-white rim)
        green_throat = np.clip((raw_rgb[:, :, 1] - np.maximum(raw_rgb[:, :, 0] * 0.98, raw_rgb[:, :, 2] * 1.24)) / 0.11, 0.0, 1.0)
        c_emerald = np.array([0.022, 0.340, 0.042], dtype=np.float32) * (0.55 + 0.95 * np.clip(srgb_lum * 2.0, 0.0, 1.2))[:, :, None]
        out_lin = rock_lin * (1.0 - green_throat[:, :, None] * 0.78) + c_emerald * (green_throat[:, :, None] * 0.78)
        rgb = _linear_to_srgb(np.clip(out_lin, 0.0, 1.0))

        out = np.empty((hw[0], hw[1], 4), dtype=np.uint8)
        out[:, :, :3] = np.clip(np.rint(rgb * 255.0), 0, 255).astype(np.uint8)
        out[:, :, 3] = 255

        rough_g = np.clip(0.74 - spec_g * 0.18 - ridge * 0.08 + concave * 0.14 - green_throat * 0.34, 0.24, 0.88)
        metal_g = np.clip(0.04 + spec_g * 0.06, 0.02, 0.12)
        ao_g = np.clip((1.0 - concave * 0.65) * np.clip((srgb_lum / max(q50 * 0.78, 0.08)) ** 0.68, 0.18, 1.0), 0.15, 1.0)
        mr_hw = (min(512, hw[0]), min(512, hw[1]))
        mr_u8 = np.empty((mr_hw[0], mr_hw[1], 3), dtype=np.uint8)
        mr_u8[:, :, 0] = np.clip(np.rint(_resize_float(ao_g, mr_hw) * 255.0), 0, 255).astype(np.uint8)
        mr_u8[:, :, 1] = np.clip(np.rint(_resize_float(rough_g, mr_hw) * 255.0), 0, 255).astype(np.uint8)
        mr_u8[:, :, 2] = np.clip(np.rint(_resize_float(metal_g, mr_hw) * 255.0), 0, 255).astype(np.uint8)
        return (_png_bytes(out, "RGBA", 1024), "OPAQUE", None), _png_bytes(mr_u8, "RGB", 512), None

    is_opaque_body = (blend_mode == 0) and (cutout_thresh <= 10)
    has_team_mask = (diff_chan_setting == 1) or (
        ("_diffuse" in diff_stem or "_diff" in diff_stem)
        and "geyser" not in diff_stem
        and "rocks_" not in diff_stem
        and "gasblob" not in diff_stem
        and "terranbuild" not in diff_stem
        and "zergbuildingbirth" not in diff_stem
        and "dronebuilding" not in diff_stem
        and float(raw_a.std()) > 0.02
    )

    # Non-opaque / decal / VFX layers keep exact original alpha & exposure behavior
    if not (is_opaque_body and "geyser" not in diff_stem and "splat_" not in diff_stem):
        rgb = np.clip(raw_rgb * exposure, 0.0, 1.0)
        if is_opaque_body:
            out_a = raw_a if has_team_mask else np.ones_like(raw_a)
            alpha_mode, cutoff = "OPAQUE", None
        else:
            if "splat_" in diff_stem:
                out_a = raw_a
            elif alpha_mask_path is not None and alpha_mask_path.exists():
                am_img = _resize_rgba_unpremultiplied(
                    Image.open(alpha_mask_path).convert("RGBA"),
                    (hw[1], hw[0]),
                    Image.Resampling.BILINEAR,
                )
                am = np.array(am_img, dtype=np.float32) / 255.0
                out_a = am[:, :, 3] if alpha_chan_setting == 2 else np.max(am[:, :, :3], axis=2)
                if diff_stem == "green" and "tronsquare" in alpha_mask_path.stem.lower():
                    out_a = np.clip(out_a * 0.72 + 0.36, 0.36, 1.0)
            elif blend_mode in (2, 3):
                out_a = np.clip(np.max(rgb, axis=2), 0.0, 1.0)
            else:
                out_a = raw_a

            if "geysersteam" in diff_stem:
                base_wisp = out_a if (alpha_mask_path is not None and alpha_mask_path.exists()) else np.max(rgb, axis=2)
                rgb = np.clip(raw_rgb * np.array([0.55, 1.65, 0.52], dtype=np.float32)[None, None, :], 0.0, 1.0)
                out_a = np.clip(raw_a * base_wisp * 0.52, 0.0, 0.48)
                alpha_mode, cutoff = "BLEND", None
            elif cutout_thresh > 0 and blend_mode == 0:
                alpha_mode, cutoff = "MASK", round(max(0.05, min(0.95, cutout_thresh / 255.0)), 4)
            else:
                alpha_mode, cutoff = "BLEND", None

        # Zerg wet translucent organs (Overlord/Corruptor Sacs, Spawning Pool Surface, Baneling Nest Top Sac & Webbing,
        # Zerg Build birth membrane): apply hemoglobin flesh/acid grading while preserving authentic alpha transparency.
        bio_wet_sac: np.ndarray | None = None
        is_zerg_wet_sac = (
            race == "zerg"
            and blend_mode == 1
            and norm_path is not None
            and spec_path is not None
            and not any(tok in diff_stem or tok in mat_low for tok in ("smoke", "fire", "dirt", "crack", "rock", "debris"))
        )
        if is_zerg_wet_sac:
            lin_s = _srgb_to_linear(np.clip(raw_rgb, 0.0, 1.0))
            lum_s = 0.2126 * lin_s[:, :, 0] + 0.7152 * lin_s[:, :, 1] + 0.0722 * lin_s[:, :, 2]
            green_s = np.clip((raw_rgb[:, :, 1] - np.maximum(raw_rgb[:, :, 0] * 1.02, raw_rgb[:, :, 2] * 1.12)) / 0.09, 0.0, 1.0)
            target_s = np.clip(lum_s * 1.85, 0.008, 0.22)
            scaled_s = lin_s * (target_s / np.maximum(lum_s, 1e-5))[:, :, None]
            # Subtle bruised venous plum-umber membrane (never bright strawberry/tomato red); keep emerald acid sacs vivid
            hemo_r = scaled_s[:, :, 0] * 1.12 + target_s * 0.03
            hemo_g = scaled_s[:, :, 1] * 0.74
            hemo_b = scaled_s[:, :, 2] * 0.92 + scaled_s[:, :, 0] * 0.10
            hemo_s = np.stack([hemo_r, hemo_g, hemo_b], axis=2)
            hemo_lum = np.maximum(0.2126 * hemo_s[:, :, 0] + 0.7152 * hemo_s[:, :, 1] + 0.0722 * hemo_s[:, :, 2], 1e-5)
            hemo_s = np.clip(hemo_s * (target_s / hemo_lum)[:, :, None], 0.0, 0.48)
            acid_s = np.clip(scaled_s * np.array([0.82, 1.24, 0.68], dtype=np.float32)[None, None, :], 0.0, 0.72)
            out_s_lin = hemo_s * (1.0 - green_s[:, :, None]) + acid_s * green_s[:, :, None]
            rgb = _linear_to_srgb(out_s_lin)
            bio_wet_sac = np.full((min(512, hw[0]), min(512, hw[1])), 0.92, dtype=np.float32)

        out = np.empty((hw[0], hw[1], 4), dtype=np.uint8)
        out[:, :, :3] = np.clip(np.rint(rgb * 255.0), 0, 255).astype(np.uint8)
        out[:, :, 3] = np.clip(np.rint(out_a * 255.0), 0, 255).astype(np.uint8)
        return (_png_bytes(out, "RGBA", 1024), alpha_mode, cutoff), None, bio_wet_sac

    # --- Opaque Primary Unit / Structure Body: Coupled 3-Tier S-Curve + Normal Curvature PBR ---
    out_a = raw_a if has_team_mask else np.ones_like(raw_a)
    team_mask = (1.0 - out_a) if has_team_mask else np.zeros_like(raw_a)
    convex, concave = decode_normal_xy_and_curvature(norm_path, hw)
    spec_at_diff = _resize_float(spec_norm_full, hw) if spec_norm_full is not None else np.full(hw, 0.35, dtype=np.float32)

    lin = _srgb_to_linear(np.clip(raw_rgb, 0.0, 1.0))
    lum = 0.2126 * lin[:, :, 0] + 0.7152 * lin[:, :, 1] + 0.0722 * lin[:, :, 2]
    srgb_lum = 0.2126 * raw_rgb[:, :, 0] + 0.7152 * raw_rgb[:, :, 1] + 0.0722 * raw_rgb[:, :, 2]
    max_s = np.max(raw_rgb, axis=2)
    min_s = np.min(raw_rgb, axis=2)
    sat_srgb = (max_s - min_s) / np.maximum(max_s, 0.04)

    shininess_bonus = float(np.clip((specularity - 20.0) / 80.0, 0.0, 0.10))

    if race == "terran":
        valid = (srgb_lum > 0.025) & (sat_srgb < 0.32) & (team_mask < 0.20)
        if np.count_nonzero(valid) < 256:
            valid = srgb_lum > 0.025
        vals = srgb_lum[valid] if np.count_nonzero(valid) > 64 else np.array([0.08, 0.14, 0.22], dtype=np.float32)
        q18, q50, q82, q95 = [float(x) for x in np.percentile(vals, [18, 50, 82, 95])]
        q50 = max(q50, q18 + 0.02)
        q82 = max(q82, q50 + 0.03)
        q95 = max(q95, q82 + 0.02)

        # Human-Materials.md 3-tier S-curve:
        #   <= q18: deep matte charcoal recesses & joints (#1E2228..#272B30, sRGB ~18..38)
        #   ~ q50:  warm cast-iron structural frames (#948F87, sRGB ~136..146)
        #   ~ q82:  bone-ivory / warm light steel primary outer plates (#D3C1A5, sRGB ~194..206)
        #   >= q95: worn bright steel bevels (#E0DDD4, sRGB ~224..232)
        xp = np.array([0.0, q18 * 0.65, q18, q50, q82, q95, 1.0], dtype=np.float32)
        fp = np.array([0.003, 0.010, 0.022, 0.175, 0.415, 0.560, 0.680], dtype=np.float32)
        neutral_lin = np.interp(srgb_lum, xp, fp).astype(np.float32)

        edge_wear = np.clip(convex * (0.42 + 0.72 * spec_at_diff), 0.0, 1.0)
        seam_ao = 1.0 - 0.50 * concave
        neutral_lin = np.clip(neutral_lin * seam_ao + edge_wear * 0.13, 0.003, 0.70)

        t_mid = np.clip((neutral_lin - 0.035) / 0.16, 0.0, 1.0)
        t_high = np.clip((neutral_lin - 0.19) / 0.25, 0.0, 1.0)
        t_edge = np.clip(edge_wear * 0.85 + (neutral_lin - 0.50) / 0.18, 0.0, 1.0)

        c_dark = np.array([0.90, 0.96, 1.08], dtype=np.float32)   # cool gunmetal recess
        c_cast = np.array([1.05, 1.00, 0.91], dtype=np.float32)   # warm cast-iron #948F87
        c_ivory = np.array([1.10, 1.01, 0.83], dtype=np.float32)  # bone-ivory #D3C1A5
        c_edge = np.array([1.02, 1.00, 0.96], dtype=np.float32)   # worn bright steel #D4D5D3

        tint = c_dark[None, None, :] * (1.0 - t_mid[:, :, None]) + c_cast[None, None, :] * t_mid[:, :, None]
        tint = tint * (1.0 - t_high[:, :, None]) + c_ivory[None, None, :] * t_high[:, :, None]
        tint = tint * (1.0 - t_edge[:, :, None]) + c_edge[None, None, :] * t_edge[:, :, None]
        graded_neutral_lin = neutral_lin[:, :, None] * tint

        # Preserve colorful hazard yellow stripes, orange Refinery arms & decals with crisp cavity AO
        accent_gain = np.clip(4.2 / (1.0 + 4.4 * lum), 1.2, 4.2)
        graded_accent_lin = np.clip(lin * accent_gain[:, :, None] * seam_ao[:, :, None], 0.0, 0.72)

        is_neutral = (1.0 - np.clip((sat_srgb - 0.16) / 0.22, 0.0, 1.0)) * (1.0 - np.clip(team_mask * 1.8, 0.0, 1.0))
        team_under_lin = np.clip(neutral_lin * 1.12, 0.016, 0.68)[:, :, None] * np.ones((1, 1, 3), dtype=np.float32)
        team_w = np.clip((team_mask - 0.06) / 0.16, 0.0, 1.0)[:, :, None]

        out_lin = graded_accent_lin * (1.0 - is_neutral[:, :, None]) + graded_neutral_lin * is_neutral[:, :, None]
        out_lin = out_lin * (1.0 - team_w) + team_under_lin * team_w
        rgb = _linear_to_srgb(out_lin)

        # True Bimodal Industrial Roughness & Metalness (4 physical classes, eliminating middle-grey soup):
        #   1. Recesses/rubber/seals:  M ~0.06, R ~0.78
        #   2. Painted armor enamel:   M ~0.18-0.22, R ~0.44-0.54
        #   3. Cast-iron/steel frames: M ~0.70-0.82, R ~0.36-0.45
        #   4. Bare worn steel bevels: M ~0.86-0.94, R ~0.22-0.28
        is_recess = 1.0 - np.clip((neutral_lin - 0.016) / 0.055, 0.0, 1.0)
        is_painted_plate = np.clip(t_high * (1.0 - t_edge) * is_neutral + (1.0 - is_neutral) * (1.0 - is_recess), 0.0, 1.0)
        spec_metal_step = np.clip((spec_at_diff - 0.26) / 0.22, 0.0, 1.0)
        spec_metal_step = spec_metal_step * spec_metal_step * (3.0 - 2.0 * spec_metal_step)
        is_metal_frame = np.clip((1.0 - is_recess) * (1.0 - is_painted_plate) * spec_metal_step, 0.0, 1.0)
        bare_steel = np.clip(
            np.maximum(t_edge * 0.95, np.clip((spec_at_diff - 0.56) / 0.26, 0.0, 1.0) * (1.0 - is_recess)),
            0.0, 1.0,
        )

        metal_full = np.full(hw, 0.18, dtype=np.float32)
        rough_full = 0.55 - spec_at_diff * 0.14 - shininess_bonus * 0.35
        metal_full = metal_full * (1.0 - is_metal_frame) + (0.72 + 0.12 * spec_at_diff) * is_metal_frame
        rough_full = rough_full * (1.0 - is_metal_frame) + (0.44 - 0.10 * spec_at_diff) * is_metal_frame
        metal_full = metal_full * (1.0 - bare_steel) + (0.86 + 0.08 * spec_at_diff) * bare_steel
        rough_full = rough_full * (1.0 - bare_steel) + (0.28 - 0.06 * spec_at_diff) * bare_steel
        recess_w = np.clip(np.maximum(is_recess, concave * 0.85), 0.0, 1.0)
        metal_full = metal_full * (1.0 - recess_w) + 0.06 * recess_w
        rough_full = rough_full * (1.0 - recess_w) + (0.76 + 0.08 * concave) * recess_w
        team_2d = team_w[:, :, 0]
        metal_full = metal_full * (1.0 - team_2d) + (0.22 * (1.0 - concave * 0.60)) * team_2d
        rough_full = rough_full * (1.0 - team_2d) + (0.48 - 0.10 * spec_at_diff + 0.16 * concave) * team_2d
        rough_full = np.clip(rough_full, 0.20, 0.88)
        metal_full = np.clip(metal_full, 0.04, 0.94)

    elif race == "protoss":
        # Protoss 22k Khalai Gold, Silver Trim & Clean Neutralized Team Inlays:
        valid = (srgb_lum > 0.025) & (team_mask < 0.25)
        if np.count_nonzero(valid) < 256:
            valid = srgb_lum > 0.025
        vals = srgb_lum[valid] if np.count_nonzero(valid) > 64 else np.array([0.15, 0.38, 0.54], dtype=np.float32)
        q15, q50, q85 = [float(x) for x in np.percentile(vals, [15, 50, 85])]
        q50 = max(q50, q15 + 0.04)
        q85 = max(q85, q50 + 0.05)

        xp = np.array([0.0, q15 * 0.65, q15, q50, q85, 1.0], dtype=np.float32)
        fp = np.array([0.004, 0.014, 0.032, 0.260, 0.560, 0.740], dtype=np.float32)
        target_lum = np.interp(srgb_lum, xp, fp).astype(np.float32)
        edge_wear = np.clip(convex * (0.45 + 0.75 * spec_at_diff), 0.0, 1.0)
        seam_ao = 1.0 - 0.50 * concave
        target_lum = np.clip(target_lum * seam_ao + edge_wear * 0.12, 0.004, 0.78)

        scaled_lin = lin * (target_lum / np.maximum(lum, 1e-5))[:, :, None]
        # Rich metallic F0 gold chroma (conductors reflect baseColor directly from HDR PMREM!)
        gold_w = (
            np.clip((raw_rgb[:, :, 0] - raw_rgb[:, :, 2]) / 0.12, 0.0, 1.0)
            * np.clip((raw_rgb[:, :, 1] - raw_rgb[:, :, 2] * 0.95) / 0.10, 0.0, 1.0)
            * (1.0 - np.clip(team_mask * 1.8, 0.0, 1.0))
        )
        c_khalai = np.array([1.26, 0.94, 0.40], dtype=np.float32)
        c_champagne = np.array([1.04, 0.92, 0.64], dtype=np.float32)
        gold_lin = target_lum[:, :, None] * c_khalai[None, None, :]
        gold_lin = gold_lin * (1.0 - edge_wear[:, :, None] * 0.48) + (c_champagne[None, None, :] * np.maximum(target_lum, 0.52)[:, :, None]) * (edge_wear[:, :, None] * 0.48)
        out_lin = scaled_lin * (1.0 - gold_w[:, :, None] * 0.76) + gold_lin * (gold_w[:, :, None] * 0.76)

        team_under_lin = np.clip(target_lum, 0.030, 0.66)[:, :, None] * np.ones((1, 1, 3), dtype=np.float32)
        team_w = np.clip((team_mask - 0.06) / 0.16, 0.0, 1.0)[:, :, None]
        out_lin = np.clip(out_lin * (1.0 - team_w) + team_under_lin * team_w, 0.0, 0.86)
        rgb = _linear_to_srgb(out_lin)

        # True bimodal Protoss metallurgy: solid conductive gold/titanium (M 0.78..0.94, R 0.16..0.38)
        # contrasted against matte dark obsidian crevices/cloth (M 0.08, R 0.62..0.84) & satin team inlays (M 0.26).
        is_recess = 1.0 - np.clip((target_lum - 0.022) / 0.075, 0.0, 1.0)
        alloy_mask = np.clip(
            np.maximum(gold_w * 0.95, np.clip((spec_at_diff - 0.16) / 0.42, 0.0, 1.0))
            * (1.0 - is_recess * 0.90) * (1.0 - concave * 0.65),
            0.0, 1.0,
        )
        gloss_floor = float(np.clip((2.0 / (max(specularity, 14.0) + 2.0)) ** 0.5, 0.16, 0.30))
        rough_metal = np.clip(gloss_floor + 0.14 - spec_at_diff * 0.16 - edge_wear * 0.07, 0.16, 0.38)
        rough_matte = np.clip(0.62 + is_recess * 0.18 + concave * 0.14, 0.56, 0.86)
        rough_full = rough_matte * (1.0 - alloy_mask) + rough_metal * alloy_mask
        metal_full = 0.08 * (1.0 - alloy_mask) + np.clip(0.78 + spec_at_diff * 0.12 + gold_w * 0.04, 0.76, 0.94) * alloy_mask
        team_2d = team_w[:, :, 0]
        metal_full = metal_full * (1.0 - team_2d) + 0.26 * team_2d
        rough_full = rough_full * (1.0 - team_2d) + np.clip(0.38 - 0.08 * spec_at_diff + 0.16 * concave, 0.28, 0.56) * team_2d
        rough_full = np.clip(rough_full, 0.16, 0.86)
        metal_full = np.clip(metal_full, 0.05, 0.94)

    else:
        # Zerg V4 Visceral Biological Flesh, Sinew, Chitin & Bone PBR:
        #   - Breaks away from muddy brown leather/clay (`[112,67,39]`) and flat grey Roach rock (`[77,68,65]`)
        #   - 4-class biological segmentation per pixel:
        #       1. Exposed Flesh / Sinew / Folds: hemoglobin green-absorption -> living arterial oxblood-crimson &
        #          deep coagulated wine-blood crevices, soft subsurface dermis roughness (0.50..0.72) under razor-sharp
        #          runtime wet mucus clearcoat (0.068..0.13) + chromatic SSS wrap.
        #       2. Hard Chitin Carapace: dark glossy organic plum-mahogany exoskeleton (R ~0.24..0.38) framing the flesh.
        #       3. Dry Bone / Claws / Horns / Teeth: crisp warm bone-ivory keratin (R ~0.48..0.62, clearcoat suppressed).
        #       4. Toxic Acid / Bioluminescent Organs (Baneling/Spawning Pool): vivid protected emerald-lime (R ~0.18..0.28).
        #   - Exports per-pixel biological wetness/fleshness mask (`bio_wet_512`) into `specularColorTexture.a`.
        bio_wet_full: np.ndarray | None = None
        is_zerg_mineral_debris = any(tok in diff_stem or tok in mat_low for tok in ("rock", "dirt", "debris", "crack"))
        valid = (srgb_lum > 0.020) & (team_mask < 0.25)
        if np.count_nonzero(valid) < 256:
            valid = srgb_lum > 0.020
        vals = srgb_lum[valid] if np.count_nonzero(valid) > 64 else np.array([0.08, 0.14, 0.24], dtype=np.float32)
        q16, q50, q85, q98 = [float(x) for x in np.percentile(vals, [16, 50, 85, 98])]
        q50 = max(q50, q16 + 0.025)
        q85 = max(q85, q50 + 0.035)
        q98 = max(q98, q85 + 0.035)

        lin_q50 = float(_srgb_to_linear(np.array([q50], dtype=np.float32))[0])
        lin_q85 = float(_srgb_to_linear(np.array([q85], dtype=np.float32))[0])
        lin_q98 = float(_srgb_to_linear(np.array([q98], dtype=np.float32))[0])
        # Grounded dark visceral Zerg values harmonized with dark Live Creep & Zerg HUD carapace (never bright pink/lobster)
        t50 = float(np.clip(lin_q50 * 2.10, 0.028, 0.082))
        t85 = float(np.clip(lin_q85 * 2.15, max(t50 + 0.036, 0.074), 0.175))
        t98 = float(np.clip(max(lin_q98 * 2.45, t85 + 0.09), 0.22, 0.52))

        xp = np.array([0.0, q16 * 0.65, q16, q50, q85, q98, 1.0], dtype=np.float32)
        fp = np.array([0.002, 0.006, 0.012, t50, t85, t98, 0.62], dtype=np.float32)
        target_lum = np.interp(srgb_lum, xp, fp).astype(np.float32)

        ridge = np.clip(convex * (0.34 + 0.66 * spec_at_diff), 0.0, 1.0)
        fold_ao = 1.0 - 0.50 * concave
        target_lum = np.clip(target_lum * fold_ao + ridge * 0.032, 0.003, 0.72)

        scaled_lin = lin * (target_lum / np.maximum(lum, 1e-5))[:, :, None]
        team_w = np.clip((team_mask - 0.05) / 0.14, 0.0, 1.0)[:, :, None]
        team_2d_z = team_w[:, :, 0]

        if is_zerg_mineral_debris:
            # Keep burrowing/death rock debris earthy matte basalt rather than wet flesh
            bio_lin = np.clip(scaled_lin, 0.0, 0.68)
            rough_full = np.clip(0.76 - spec_at_diff * 0.14 + concave * 0.12, 0.56, 0.90)
            bio_wet_full = np.full(hw, 0.08, dtype=np.float32)
        else:
            # 1) Acid/bioluminescent green organs (Baneling sac, Spawning Pool goo)
            green_guard = np.clip(
                (raw_rgb[:, :, 1] - np.maximum(raw_rgb[:, :, 0] * 1.02, raw_rgb[:, :, 2] * 1.12)) / 0.09,
                0.0, 1.0,
            ) * (1.0 - team_2d_z)

            # 2) Dry warm-ivory bone / claws / horns / teeth / Kaiser blades (excludes dark/purple Hatchery flesh ridges)
            q82_b, q94_b = [float(x) for x in np.percentile(vals, [82, 94])]
            warm_pale = np.clip((raw_rgb[:, :, 1] - raw_rgb[:, :, 2] * 1.02) / 0.055, 0.0, 1.0)
            lum_rel = np.clip((srgb_lum - q82_b) / max(q94_b - q82_b, 0.04), 0.0, 1.0)
            lum_abs = np.clip((srgb_lum - 0.19) / 0.11, 0.0, 1.0)
            is_bone = np.clip(
                lum_rel * (0.40 + 0.60 * lum_abs) * warm_pale * (1.0 - green_guard) * (1.0 - team_2d_z),
                0.0, 1.0,
            )
            if "bone" in mat_low or "bone" in diff_stem:
                is_bone = np.clip(np.maximum(is_bone, 0.85 * (1.0 - team_2d_z)), 0.0, 1.0)

            # 3) Hardened chitin carapace plates vs 4) Exposed soft visceral flesh / sinew / concave folds
            spec_q62 = float(np.percentile(spec_at_diff[valid], 62)) if np.count_nonzero(valid) > 64 else 0.48
            chitin_raw = np.clip((spec_at_diff - (spec_q62 - 0.11)) / 0.34 + convex * 0.34 - concave * 0.58, 0.0, 1.0)
            chitin_w = (chitin_raw * chitin_raw * (3.0 - 2.0 * chitin_raw)) * (1.0 - is_bone) * (1.0 - green_guard) * (1.0 - team_2d_z)
            # Explicitly visceral meat/gut/structure-membrane materials stay predominantly exposed flesh
            is_pure_meat = any(tok in mat_low or tok in diff_stem for tok in ("meat", "gut", "flesh", "blood", "ribbon", "pool", "hatchery", "nydus", "infestor"))
            if is_pure_meat:
                chitin_w *= 0.45
            flesh_w = np.clip((1.0 - is_bone) * (1.0 - green_guard) * (1.0 - team_2d_z) * (1.0 - chitin_w * 0.68), 0.0, 1.0)

            # --- Restrained Bruised-Flesh & Dark Chitin Biological Grading ---
            # Exposed soft flesh & sinew: deep bruised venous umber-plum / dark organ flesh (aligned to Live Creep & Zerg HUD,
            # NOT bright tomato/strawberry red!)
            f_r = scaled_lin[:, :, 0] * 1.12 + target_lum * 0.045
            f_g = scaled_lin[:, :, 1] * 0.72 + target_lum * 0.008
            f_b = scaled_lin[:, :, 2] * 0.90 + scaled_lin[:, :, 0] * 0.10 + target_lum * 0.018
            flesh_raw = np.stack([f_r, f_g, f_b], axis=2)
            flesh_lum = np.maximum(0.2126 * flesh_raw[:, :, 0] + 0.7152 * flesh_raw[:, :, 1] + 0.0722 * flesh_raw[:, :, 2], 1e-5)
            flesh_lin = flesh_raw * (target_lum * 0.96 / flesh_lum)[:, :, None]
            # Deep anatomical folds darken into bruised dark venous wine-umber (never bright crimson crease)
            coag_blood = np.array([0.028, 0.0065, 0.0115], dtype=np.float32)[None, None, :]
            fold_blood_w = np.clip(concave * 0.62 + (1.0 - np.clip(target_lum / max(t50, 0.032), 0.0, 1.0)) * 0.28, 0.0, 0.64)
            flesh_lin = flesh_lin * (1.0 - fold_blood_w[:, :, None]) + (coag_blood * (0.45 + 0.85 * np.clip(target_lum / 0.04, 0.0, 1.1))[:, :, None]) * fold_blood_w[:, :, None]

            # Hard chitin carapace: preserves SC2's dark menacing organic umber / charcoal-plum exoskeleton (zero lobster red!)
            c_r = scaled_lin[:, :, 0] * 0.98 + target_lum * 0.02
            c_g = scaled_lin[:, :, 1] * 0.88 + target_lum * 0.015
            c_b = scaled_lin[:, :, 2] * 0.98 + scaled_lin[:, :, 0] * 0.07 + target_lum * 0.025
            chitin_raw_lin = np.stack([c_r, c_g, c_b], axis=2)
            chitin_lum = np.maximum(0.2126 * chitin_raw_lin[:, :, 0] + 0.7152 * chitin_raw_lin[:, :, 1] + 0.0722 * chitin_raw_lin[:, :, 2], 1e-5)
            chitin_lin = chitin_raw_lin * (target_lum * 0.82 / chitin_lum)[:, :, None]

            # Dry warm bone / claws / horns / teeth (natural ivory-amber keratin)
            bone_tint = np.array([1.15, 0.99, 0.70], dtype=np.float32)[None, None, :]
            bone_lin = scaled_lin * 0.35 + (target_lum[:, :, None] * bone_tint) * 0.65

            # Protected toxic emerald-lime acid sacs
            cur_lum = (0.2126 * scaled_lin[:, :, 0] + 0.7152 * scaled_lin[:, :, 1] + 0.0722 * scaled_lin[:, :, 2])[:, :, None]
            acid_lin = np.clip(cur_lum + (scaled_lin - cur_lum) * 1.32, 0.0, 0.84)

            bio_lin = chitin_lin * (1.0 - flesh_w[:, :, None]) + flesh_lin * flesh_w[:, :, None]
            bio_lin = bio_lin * (1.0 - is_bone[:, :, None]) + bone_lin * is_bone[:, :, None]
            bio_lin = bio_lin * (1.0 - green_guard[:, :, None]) + acid_lin * green_guard[:, :, None]
            bio_lin = np.clip(bio_lin, 0.0, 0.82)

            # Bimodal biological base roughness (CRITICAL for dual-lobe wet mucus clearcoat!):
            #   - Soft exposed flesh/sinew: matte-to-satin subsurface dermis (0.50..0.72) under razor-sharp clearcoat
            #   - Hard chitin carapace: glossy hardened exoskeleton (0.24..0.38)
            #   - Dry bone/claws/teeth: porous keratin/bone (0.48..0.62, clearcoat suppressed by bio_wet_full)
            #   - Toxic acid membranes: glossy stretched sac (0.18..0.28)
            rough_flesh = np.clip(0.58 - ridge * 0.08 + concave * 0.16, 0.46, 0.76)
            rough_chitin = np.clip(0.36 - spec_at_diff * 0.12 - ridge * 0.06 + concave * 0.12, 0.22, 0.44)
            rough_bone = np.clip(0.54 - ridge * 0.06 + concave * 0.10, 0.44, 0.66)
            rough_acid = np.clip(0.24 - spec_at_diff * 0.06 + concave * 0.08, 0.16, 0.34)
            rough_full = rough_chitin * (1.0 - flesh_w) + rough_flesh * flesh_w
            rough_full = rough_full * (1.0 - is_bone) + rough_bone * is_bone
            rough_full = rough_full * (1.0 - green_guard) + rough_acid * green_guard
            rough_full = np.clip(rough_full, 0.16, 0.78)

            # Biological fleshness/wetness mask (packed losslessly into specularColorTexture.a):
            #   0.08 dry bone/claws | 0.56 wet chitin carapace | 0.94 raw wet exposed flesh/sinew/crevices | 0.92 acid sac
            bio_wet_full = 0.56 * (1.0 - flesh_w) + (0.88 + 0.10 * np.clip(concave * 0.7 + (1.0 - spec_at_diff) * 0.3, 0.0, 1.0)) * flesh_w
            bio_wet_full = bio_wet_full * (1.0 - is_bone) + 0.08 * is_bone
            bio_wet_full = bio_wet_full * (1.0 - green_guard) + 0.92 * green_guard
            bio_wet_full = bio_wet_full * (1.0 - team_2d_z) + 0.64 * team_2d_z
            bio_wet_full = np.clip(bio_wet_full, 0.05, 1.0)

        team_under_lin = np.clip(0.06 + target_lum * 1.40, 0.055, 0.58)[:, :, None] * np.ones((1, 1, 3), dtype=np.float32)
        out_lin = np.clip(bio_lin * (1.0 - team_w) + team_under_lin * team_w, 0.0, 0.82)
        rgb = _linear_to_srgb(out_lin)
        metal_full = np.full(hw, 0.01, dtype=np.float32)

    out_base = np.empty((hw[0], hw[1], 4), dtype=np.uint8)
    out_base[:, :, :3] = np.clip(np.rint(rgb * 255.0), 0, 255).astype(np.uint8)
    out_base[:, :, 3] = np.clip(np.rint(out_a * 255.0), 0, 255).astype(np.uint8)
    base_tuple = (_png_bytes(out_base, "RGBA", 1024), "OPAQUE", None)

    # Real Cavity Ambient Occlusion in ORM Red channel (gentler floor 0.24 so recesses stay sculpted, not crushed #000)
    q_ao = float(np.percentile(vals, 36)) if len(vals) > 0 else 0.16
    ao_diff = np.clip((srgb_lum / max(q_ao, 0.06)) ** 0.68, 0.26, 1.0)
    ao_norm = 1.0 - 0.58 * concave
    team_2d = team_w[:, :, 0]
    ao_full = np.clip(ao_norm * (ao_diff * (1.0 - team_2d * 0.76) + 0.90 * (team_2d * 0.76)), 0.22, 1.0)

    mr_hw = (min(512, hw[0]), min(512, hw[1]))
    ao_512 = _resize_float(ao_full, mr_hw)
    r_512 = _resize_float(rough_full, mr_hw)
    m_512 = _resize_float(metal_full, mr_hw)
    mr_u8 = np.empty((mr_hw[0], mr_hw[1], 3), dtype=np.uint8)
    mr_u8[:, :, 0] = np.clip(np.rint(ao_512 * 255.0), 0, 255).astype(np.uint8)
    mr_u8[:, :, 1] = np.clip(np.rint(r_512 * 255.0), 0, 255).astype(np.uint8)
    mr_u8[:, :, 2] = np.clip(np.rint(m_512 * 255.0), 0, 255).astype(np.uint8)
    mr_bytes = _png_bytes(mr_u8, "RGB", 512)
    bio_wet_512 = _resize_float(bio_wet_full, mr_hw) if (race == "zerg" and bio_wet_full is not None) else None

    return base_tuple, mr_bytes, bio_wet_512


def build_specular_color_rgba_png(
    spec_path: Path,
    spec_chan: int,
    spec_mult: float,
    race: str,
    is_crystal: bool = False,
    evio_mask_path: Path | None = None,
    evio_mask_chan: int = 2,
    bio_wet_mask: np.ndarray | None = None,
) -> tuple[bytes, list[float], float]:
    """
    Preserves SC2 M3's authentic Colored Specular RGB map (`Hatchery_Specular` cool blue-violet,
    `Nexus_Specular` champagne gold & silver, `resourcecrystalspec_blue` ice-cyan, etc.) for glTF
    `KHR_materials_specular`, packing optional `evioMaskLayer` (`UV0`) into Alpha!
    """
    s_rgba = np.array(_resize_max_hq(Image.open(spec_path).convert("RGBA"), 512), dtype=np.float32) / 255.0
    hw = s_rgba.shape[:2]
    rgb_raw = s_rgba[:, :, :3]
    rgb_lum = 0.2126 * rgb_raw[:, :, 0] + 0.7152 * rgb_raw[:, :, 1] + 0.0722 * rgb_raw[:, :, 2]

    use_rgb = (spec_chan == 0) and not (float(rgb_lum.mean()) < 0.015 and float(s_rgba[:, :, 3].std()) > 0.01)
    if use_rgb:
        nz = rgb_lum > 0.01
        p96 = float(np.percentile(rgb_raw[nz], 96)) if np.count_nonzero(nz) > 64 else float(np.max(rgb_raw))
        gain = float(np.clip(0.88 / max(p96, 0.12), 0.85, 3.0))
        norm_rgb = np.clip(rgb_raw * gain, 0.0, 1.0)
        # Keep physical dielectric specular energy smooth (0.45..1.0) with subtle restrained hue
        # so dark crevices are softly damped while exposed dielectrics hold crisp physical F0 ~0.04.
        norm_lum = (0.2126 * norm_rgb[:, :, 0] + 0.7152 * norm_rgb[:, :, 1] + 0.0722 * norm_rgb[:, :, 2])[:, :, None]
        chroma_keep = 0.65 if is_crystal else (0.54 if race == "zerg" else 0.30)
        spec_rgb = np.clip(0.45 + 0.55 * (norm_lum + (norm_rgb - norm_lum) * chroma_keep), 0.42, 1.0)
    else:
        sig = extract_spec_signal(s_rgba, spec_chan)
        nz = sig > 0.01
        p95 = float(np.percentile(sig[nz], 95)) if np.count_nonzero(nz) > 64 else 0.25
        val = np.clip(sig * min(2.85, 0.86 / max(p95, 0.08)), 0.0, 1.0)
        if is_crystal:
            tint = np.array([0.82, 0.95, 1.00], dtype=np.float32)
        elif race == "zerg":
            tint = np.array([0.92, 0.90, 1.00], dtype=np.float32)
        elif race == "protoss":
            tint = np.array([1.00, 0.97, 0.91], dtype=np.float32)
        else:
            tint = np.array([0.97, 0.98, 1.00], dtype=np.float32)
        spec_rgb = np.clip((0.45 + 0.55 * val[:, :, None]) * tint[None, None, :], 0.42, 1.0)

    out_a = np.ones(hw, dtype=np.float32)
    if evio_mask_path is not None and evio_mask_path.exists():
        em_rgba = np.array(_resize_max_hq(Image.open(evio_mask_path).convert("RGBA"), 512), dtype=np.float32) / 255.0
        em_rgba = _resize_float(em_rgba, hw)
        out_a = np.clip(extract_spec_signal(em_rgba, evio_mask_chan), 0.0, 1.0)
    elif race == "zerg" and bio_wet_mask is not None:
        out_a = np.clip(_resize_float(bio_wet_mask, hw), 0.05, 1.0)

    out_u8 = np.empty((hw[0], hw[1], 4), dtype=np.uint8)
    out_u8[:, :, :3] = np.clip(np.rint(spec_rgb * 255.0), 0, 255).astype(np.uint8)
    out_u8[:, :, 3] = np.clip(np.rint(out_a * 255.0), 0, 255).astype(np.uint8)

    # Physical dielectric F0 calibration (prevents 3.6x-10x plastic/porcelain whitewash):
    #   - Crystals: high-IOR faceted mineral/psionic crystal (~IOR 1.75-1.90)
    #   - Zerg: physical wet bio dielectric (~IOR 1.50, subtle cool-lavender chitin sky sheen paired with wet mucus clearcoat)
    #   - Protoss: physical dielectric F0 on non-metal crevices; gold/alloy uses true metalness 0.78..0.94
    #   - Terran: physical enamel/rubber dielectric F0 ~0.04 matching Firebat 07 & Marine 12 B2
    if is_crystal:
        cfac = [1.32, 1.52, 1.72]
        sfac = round(float(np.clip(1.15 + 0.16 * spec_mult, 1.15, 1.45)), 3)
    elif race == "zerg":
        cfac = [0.95, 0.93, 1.08]
        sfac = round(float(np.clip(0.92 + 0.16 * spec_mult, 0.92, 1.15)), 3)
    elif race == "protoss":
        cfac = [1.06, 1.02, 0.95]
        sfac = round(float(np.clip(0.90 + 0.12 * spec_mult, 0.90, 1.10)), 3)
    else:
        cfac = [1.0, 1.0, 1.0]
        sfac = round(float(np.clip(0.84 + 0.12 * spec_mult, 0.84, 1.02)), 3)

    return _png_bytes(out_u8, "RGBA", 512), cfac, sfac


def build_evio_sphere_png(evio_path: Path) -> bytes:
    rgba = np.array(_resize_max_hq(Image.open(evio_path).convert("RGB"), 256), dtype=np.uint8)
    return _png_bytes(rgba, "RGB", 256)


def _inject_m3_vertex_tangents(
    model: Any,
    g: dict[str, Any],
    new_bin: bytearray,
    new_bvs: list[dict[str, Any]],
) -> int:
    """
    Recovers exact per-vertex M3 `tangent` + symmetric UV mirror handedness `sign = ±1` into glTF `TANGENT` (VEC4),
    eliminating screen-space derivative normal blurring and inverted bumps on mirrored building/unit halves.
    """
    if not model.getNamedBit("vFlags", "hasVertices") or len(model.vertices) == 0:
        return 0
    v_cls_name = "VertexFormat" + hex(model.vFlags)
    if v_cls_name not in m3.structures:
        return 0
    v_desc = m3.structures[v_cls_name].getVersion(0)
    field_off: dict[str, int] = {}
    off = 0
    for f in v_desc.fields:
        field_off[f.name] = off
        off += f.size
    if "tangent" not in field_off or "normal" not in field_off:
        return 0

    num_verts = len(model.vertices) // v_desc.size
    if num_verts <= 0:
        return 0
    raw_v = np.frombuffer(model.vertices, dtype=np.uint8, count=num_verts * v_desc.size).reshape(num_verts, v_desc.size)
    n_off = field_off["normal"]
    t_off = field_off["tangent"]
    n_m3 = (raw_v[:, n_off : n_off + 3].astype(np.float32) / 255.0) * 2.0 - 1.0
    t_m3 = (raw_v[:, t_off : t_off + 3].astype(np.float32) / 255.0) * 2.0 - 1.0
    if "sign" in field_off:
        s_m3 = (raw_v[:, field_off["sign"]].astype(np.float32) / 255.0) * 2.0 - 1.0
    else:
        s_m3 = np.ones(num_verts, dtype=np.float32)

    n_gl = np.stack([n_m3[:, 0], n_m3[:, 2], -n_m3[:, 1]], axis=1)
    t_gl = np.stack([t_m3[:, 0], t_m3[:, 2], -t_m3[:, 1]], axis=1)
    n_len = np.linalg.norm(n_gl, axis=1, keepdims=True)
    n_gl = np.where(n_len > 1e-6, n_gl / np.maximum(n_len, 1e-6), np.array([[0.0, 1.0, 0.0]], dtype=np.float32))

    # Gram-Schmidt orthogonalize T against N
    t_gl = t_gl - n_gl * np.sum(n_gl * t_gl, axis=1, keepdims=True)
    t_len = np.linalg.norm(t_gl, axis=1, keepdims=True)
    degen = (t_len[:, 0] < 1e-4)
    if np.any(degen):
        axis = np.where(np.abs(n_gl[degen, 0:1]) < 0.9, np.array([[1.0, 0.0, 0.0]], dtype=np.float32), np.array([[0.0, 0.0, 1.0]], dtype=np.float32))
        fb = np.cross(axis, n_gl[degen])
        fb /= np.maximum(np.linalg.norm(fb, axis=1, keepdims=True), 1e-6)
        t_gl[degen] = fb
        t_len = np.linalg.norm(t_gl, axis=1, keepdims=True)
    t_gl = t_gl / np.maximum(t_len, 1e-6)

    # M3 `cross(N, T) * sign` points along DirectX +V (+row); glTF 2.0 MikkTSpace OpenGL +Y points along -V (-row) -> w = -sign
    w_gl = np.where(s_m3 >= 0.0, -1.0, 1.0).astype(np.float32)
    tan4_all = np.concatenate([t_gl, w_gl[:, None]], axis=1).astype(np.float32)

    valid_slices: list[tuple[int, int]] = []
    for div in model.divisions:
        div_faces = np.asarray(div.faces, dtype=np.uint32)
        for obj in div.objects:
            reg = div.regions[obj.regionIndex]
            if reg.numberOfVertices == 0 or reg.numberOfFaceVertexIndices < 3:
                continue
            v_start = reg.firstVertexIndex
            v_end = v_start + reg.numberOfVertices
            f_start = reg.firstFaceVertexIndexIndex
            f_end = f_start + reg.numberOfFaceVertexIndices
            local_indices = div_faces[f_start:f_end].copy()
            if reg.structureDescription.structureVersion <= 2:
                local_indices = local_indices - v_start
            tris = local_indices.reshape(-1, 3)
            valid_mask = (tris[:, 0] != tris[:, 1]) & (tris[:, 1] != tris[:, 2]) & (tris[:, 0] != tris[:, 2])
            valid_mask &= (tris[:, 0] < reg.numberOfVertices) & (tris[:, 1] < reg.numberOfVertices) & (tris[:, 2] < reg.numberOfVertices)
            if np.count_nonzero(valid_mask) == 0:
                continue
            valid_slices.append((v_start, v_end))

    prims = g.get("meshes", [{}])[0].get("primitives", [])
    if len(prims) != len(valid_slices):
        return 0

    accessors = g.setdefault("accessors", [])
    injected = 0
    for prim, (v_start, v_end) in zip(prims, valid_slices):
        pos_acc_idx = prim.get("attributes", {}).get("POSITION")
        if pos_acc_idx is None or accessors[pos_acc_idx]["count"] != (v_end - v_start):
            continue
        sub_tan = np.ascontiguousarray(tan4_all[v_start:v_end], dtype=np.float32)
        raw_t = sub_tan.tobytes()
        pad = (4 - (len(new_bin) % 4)) % 4
        if pad:
            new_bin.extend(b"\x00" * pad)
        bv_idx = len(new_bvs)
        new_bvs.append({"buffer": 0, "byteOffset": len(new_bin), "byteLength": len(raw_t), "target": 34962})
        new_bin.extend(raw_t)
        acc_idx = len(accessors)
        accessors.append({
            "bufferView": bv_idx,
            "componentType": 5126,
            "count": int(sub_tan.shape[0]),
            "type": "VEC4",
        })
        prim["attributes"]["TANGENT"] = acc_idx
        injected += 1
    return injected


def _is_ignored_emissive_tex(casc_path: str) -> bool:
    low = Path(casc_path.replace("\\", "/")).stem.lower()
    return (
        low.startswith("decal_")
        or "enviorment" in low
        or "envirotest" in low
        or "cubemap" in low
    )


def build_mineral_crystal_emissive_png(
    diff_path: Path,
    spec_path: Path | None,
    norm_path: Path | None,
) -> bytes:
    rgba = np.array(_resize_max_hq(Image.open(diff_path).convert("RGBA"), 512), dtype=np.float32) / 255.0
    hw = rgba.shape[:2]
    convex, concave = decode_normal_xy_and_curvature(norm_path, hw)
    spec_c = np.full(hw, 0.5, dtype=np.float32)
    if spec_path is not None and spec_path.exists():
        s_rgba = np.array(_resize_max_hq(Image.open(spec_path).convert("RGBA"), 512), dtype=np.float32) / 255.0
        spec_c = _resize_float(np.max(s_rgba[:, :, :3], axis=2), hw)
    t_thick = np.clip((rgba[:, :, 3] - 0.13) / 0.26, 0.0, 1.0)
    edge = np.clip(convex * (0.50 + 0.80 * spec_c), 0.0, 1.0)
    core_glow = np.clip((t_thick * 0.42 + edge * 0.62 - concave * 0.70) * 0.85, 0.0, 1.0)
    emis_rgb = np.empty((hw[0], hw[1], 3), dtype=np.float32)
    emis_rgb[:, :, 0] = core_glow * 0.10 + (edge ** 1.4) * 0.35
    emis_rgb[:, :, 1] = core_glow * 0.62 + (edge ** 1.4) * 0.35
    emis_rgb[:, :, 2] = core_glow * 0.96 + (edge ** 1.4) * 0.25
    u8 = np.clip(np.rint(np.clip(emis_rgb, 0.0, 1.0) * 255.0), 0, 255).astype(np.uint8)
    return _png_bytes(u8, "RGB", 512)


def build_geyser_throat_emissive_png(diff_path: Path) -> bytes | None:
    rgb = np.array(_resize_max_hq(Image.open(diff_path).convert("RGB"), 512), dtype=np.float32) / 255.0
    green_throat = np.clip((rgb[:, :, 1] - np.maximum(rgb[:, :, 0] * 1.0, rgb[:, :, 2] * 1.26)) / 0.10, 0.0, 1.0) ** 1.35
    if float(green_throat.max()) < 0.08:
        return None
    hw = rgb.shape[:2]
    emis = np.empty((hw[0], hw[1], 3), dtype=np.float32)
    emis[:, :, 0] = green_throat * 0.14
    emis[:, :, 1] = green_throat * 0.82
    emis[:, :, 2] = green_throat * 0.16
    u8 = np.clip(np.rint(np.clip(emis, 0.0, 1.0) * 255.0), 0, 255).astype(np.uint8)
    return _png_bytes(u8, "RGB", 512)


def build_pbr_emissive_png(
    e1_entry: tuple[str, Any] | None,
    e2_entry: tuple[str, Any] | None,
    extracted_dds: dict[str, Path],
    race: str,
    allow_zero_bright: bool = False,
    emis_blend_type: int = 2,
) -> tuple[bytes | None, bool]:
    """
    Properly honors M3 `emissiveLayer` + `emissive2Layer` `colorChannelSetting` & `LAYR.flags` `invertColor` (`0x10`):
      - Filters out `Decal_*` clan decals and `Crystal_Enviorment*` / `EnviroTest*` spherical reflection maps.
      - Honors `LAYR.flags & 0x10` (`invertColor`), preventing `TerranBuild_Diffuse.dds` (98.7% alpha=1) and
        `GreaterSpire_Diffuse.dds` (97.3% alpha=1) from flooding the entire mesh with solid cyan/orange glow.
      - `chan == 2` reads ALPHA ONLY (with >0.16 noise floor); when `invertColor` + `emisBlendType == 4`
        (`TeamColorEmissiveAdd`) is active, outputs a grayscale mask tagged `sc2TeamEmissive` for runtime team tinting.
      - `chan == 0/1` reads RGB emissive (`Nexus_Emissive.dds`, `SpawningPool_Emissive.dds`, etc.).
    """
    valid_layers: list[tuple[Path, int, float, bool]] = []
    for entry in (e1_entry, e2_entry):
        if not entry or _is_ignored_emissive_tex(entry[0]):
            continue
        p = extracted_dds.get(entry[0])
        if p is None or not p.exists():
            continue
        lay = entry[1]
        br = float(getattr(getattr(lay, "brightMult", None), "initValue", 1.0) if hasattr(lay, "brightMult") else 1.0)
        if not allow_zero_bright and br <= 0.02:
            continue
        chan = int(getattr(lay, "colorChannelSetting", 0) or 0)
        inv = bool(int(getattr(lay, "flags", 0) or 0) & 0x10)
        valid_layers.append((p, chan, max(0.25, min(1.8, br if br > 0.02 else 1.0)), inv))

    if not valid_layers:
        return None, False

    is_team_emis = (emis_blend_type == 4) and any(inv and chan == 2 for _, chan, _, inv in valid_layers)

    target_hw: tuple[int, int] | None = None
    accum: np.ndarray | None = None

    if is_team_emis:
        alpha_tint = np.array([1.00, 1.00, 1.00], dtype=np.float32)  # runtime tinted by player team color
    elif race == "protoss":
        alpha_tint = np.array([0.22, 0.80, 1.00], dtype=np.float32)  # psionic cyan
    elif race == "zerg":
        alpha_tint = np.array([0.96, 0.48, 0.10], dtype=np.float32)  # bioluminescent amber-orange
    else:
        alpha_tint = np.array([0.38, 0.84, 1.00], dtype=np.float32)  # Terran visor/lamp cyan

    for p, chan, br, inv in valid_layers:
        rgba = np.array(_resize_max_hq(Image.open(p).convert("RGBA"), 512), dtype=np.float32) / 255.0
        if target_hw is None:
            target_hw = rgba.shape[:2]
            accum = np.zeros((target_hw[0], target_hw[1], 3), dtype=np.float32)
        elif rgba.shape[:2] != target_hw:
            rgba = _resize_float(rgba, target_hw)

        if chan == 2:
            # Alpha-only glow mask (eyes, crane indicator LEDs, bioluminescent pustules, psionic suit vents)
            raw_a = (1.0 - rgba[:, :, 3]) if inv else rgba[:, :, 3]
            mask = (np.clip((raw_a - 0.16) / 0.68, 0.0, 1.0) ** 1.35) * br
            contrib = mask[:, :, None] * alpha_tint[None, None, :]
        elif chan in (3, 4, 5):
            ch_v = rgba[:, :, chan - 3]
            if inv:
                ch_v = 1.0 - ch_v
            mask = (np.clip((ch_v - 0.12) / 0.75, 0.0, 1.0) ** 1.25) * br
            contrib = mask[:, :, None] * alpha_tint[None, None, :]
        else:
            rgb_v = (1.0 - rgba[:, :, :3]) if inv else rgba[:, :, :3]
            contrib = rgb_v * min(1.35, br)

        assert accum is not None
        accum = np.maximum(accum, np.clip(contrib, 0.0, 1.0))

    if accum is None or float(accum.max()) < 0.04:
        return None, False
    u8 = np.clip(np.rint(accum * 255.0), 0, 255).astype(np.uint8)
    return _png_bytes(u8, "RGB", 512), is_team_emis


def build_dissolve_mask_png(mask_path: Path, chan_setting: int, invert: bool) -> bytes:
    rgba = np.array(_resize_max_hq(Image.open(mask_path).convert("RGBA"), 256), dtype=np.float32) / 255.0
    if chan_setting == 2:
        sig = rgba[:, :, 3]
    elif chan_setting == 3:
        sig = rgba[:, :, 0]
    elif chan_setting == 4:
        sig = rgba[:, :, 1]
    elif chan_setting == 5:
        sig = rgba[:, :, 2]
    else:
        sig = np.max(rgba[:, :, :3], axis=2)
    if invert:
        sig = 1.0 - sig
    # Clamp [0.016, 0.996] so mid>=0, bright>=1 has zero pinholes and mid<=-1 dissolves 100% cleanly
    sig = np.clip(sig, 0.016, 0.996)
    u8 = np.clip(np.rint(sig * 255.0), 4, 254).astype(np.uint8)
    rgb = np.stack([u8, u8, u8], axis=2)
    return _png_bytes(rgb, "RGB", 256)


def _build_seq_stc_maps(model: Any) -> list[tuple[str, float, float, dict[int, tuple[int, list[int], list[Any]]]]]:
    """Return [(clip_name, start_ms, end_ms, anim_map)] matching m3_to_glb.py's exact clip naming order."""
    out: list[tuple[str, float, float, dict[int, tuple[int, list[int], list[Any]]]]] = []
    if len(getattr(model, "sequences", [])) != len(getattr(model, "sequenceTransformationGroups", [])):
        return out
    used_clip_names: set[str] = set()
    for seq_idx, seq in enumerate(model.sequences):
        start_ms = float(seq.animStartInMS)
        end_ms = float(seq.animEndInMS)
        if end_ms <= start_ms:
            continue
        raw_clip = (seq.name or f"Anim_{seq_idx}").strip()
        clip_name = raw_clip
        csuf = 1
        while clip_name in used_clip_names:
            clip_name = f"{raw_clip}_{csuf}"
            csuf += 1
        used_clip_names.add(clip_name)

        stg = model.sequenceTransformationGroups[seq_idx]
        amap: dict[int, tuple[int, list[int], list[Any]]] = {}
        for stc_idx in stg.stcIndices:
            if stc_idx < 0 or stc_idx >= len(model.sequenceTransformationCollections):
                continue
            stc = model.sequenceTransformationCollections[stc_idx]
            kf_lists = [
                stc.sdev, stc.sd2v, stc.sd3v, stc.sd4q, stc.sdcc, stc.sdr3,
                stc.unknownRef8, stc.sds6, stc.sdu6, stc.unknownRef11,
                stc.sdu3, stc.sdfg, stc.sdmb,
            ]
            for ai in range(len(stc.animIds)):
                aid = int(stc.animIds[ai])
                aref = int(stc.animRefs[ai])
                atype = aref >> 16
                aindx = aref & 0xFFFF
                if atype < len(kf_lists) and aindx < len(kf_lists[atype]):
                    entry = kf_lists[atype][aindx]
                    if len(entry.frames) > 0 and len(entry.frames) == len(entry.keys):
                        amap[aid] = (atype, list(entry.frames), list(entry.keys))
        out.append((clip_name, start_ms, end_ms, amap))
    return out


def _extract_material_dissolve_curves(
    aml: Any,
    seq_maps: list[tuple[str, float, float, dict[int, tuple[int, list[int], list[Any]]]]],
) -> dict[str, dict[str, list[list[float]]]]:
    if aml is None:
        return {}
    mid_ref = getattr(aml, "midtoneOffset", None)
    br_ref = getattr(aml, "brightMult", None)
    mid_aid = int(getattr(getattr(mid_ref, "header", None), "animId", -1))
    br_aid = int(getattr(getattr(br_ref, "header", None), "animId", -1))
    init_mid = float(getattr(mid_ref, "initValue", 0.0) or 0.0)
    init_br = float(getattr(br_ref, "initValue", 1.0) if br_ref is not None else 1.0)

    seqs_out: dict[str, dict[str, list[list[float]]]] = {}
    for clip_name, start_ms, end_ms, amap in seq_maps:
        dur_s = max(0.01, (end_ms - start_ms) / 1000.0)
        has_mid = mid_aid in amap and amap[mid_aid][0] == 5
        has_br = br_aid in amap and amap[br_aid][0] == 5
        if not has_mid and not has_br:
            continue
        entry: dict[str, list[list[float]]] = {}
        if has_mid:
            _, fr, ks = amap[mid_aid]
            pts = [[round(max(0.0, min(dur_s, (f - start_ms) / 1000.0)), 4), round(float(k), 4)] for f, k in sorted(zip(fr, ks))]
            if any(abs(v - init_mid) > 1e-3 for _, v in pts) or init_mid < -0.05:
                entry["mid"] = pts
        if has_br:
            _, fr, ks = amap[br_aid]
            pts = [[round(max(0.0, min(dur_s, (f - start_ms) / 1000.0)), 4), round(float(k), 4)] for f, k in sorted(zip(fr, ks))]
            if any(abs(v - init_br) > 1e-3 for _, v in pts) or init_br < 0.95:
                entry["bright"] = pts
        if entry:
            seqs_out[clip_name] = entry
    return seqs_out


def _inject_bone_ar1_visibility_tracks(
    model: Any,
    g: dict[str, Any],
    new_bin: bytearray,
    new_bvs: list[dict[str, Any]],
    seq_maps: list[tuple[str, float, float, dict[int, tuple[int, list[int], list[Any]]]]],
) -> int:
    """Bake M3 `bone.ar1` [sdfg] 0/255 visibility toggles into glTF bone `scale` tracks."""
    if not getattr(model, "bones", None):
        return 0
    joint_node_offset = 2
    nodes = g.get("nodes", [])
    accessors = g.setdefault("accessors", [])
    anims_by_name = {a.get("name"): a for a in g.get("animations", [])}

    def append_acc(arr: np.ndarray, acc_type: str, with_minmax: bool = False) -> int:
        arr_c = np.ascontiguousarray(arr, dtype=np.float32)
        pad = (4 - (len(new_bin) % 4)) % 4
        if pad:
            new_bin.extend(b"\x00" * pad)
        raw_b = arr_c.tobytes()
        bv_idx = len(new_bvs)
        new_bvs.append({"buffer": 0, "byteOffset": len(new_bin), "byteLength": len(raw_b)})
        new_bin.extend(raw_b)
        acc_obj: dict[str, Any] = {
            "bufferView": bv_idx,
            "componentType": 5126,
            "count": int(arr_c.shape[0]),
            "type": acc_type,
        }
        if with_minmax and arr_c.shape[0] > 0:
            if arr_c.ndim == 1:
                acc_obj["min"] = [float(arr_c.min())]
                acc_obj["max"] = [float(arr_c.max())]
            else:
                acc_obj["min"] = [float(x) for x in arr_c.min(axis=0)]
                acc_obj["max"] = [float(x) for x in arr_c.max(axis=0)]
        idx = len(accessors)
        accessors.append(acc_obj)
        return idx

    injected = 0
    for bi, b in enumerate(model.bones):
        node_idx = joint_node_offset + bi
        if node_idx >= len(nodes):
            continue
        ar1_ref = getattr(b, "ar1", None)
        if ar1_ref is None:
            continue
        init_ar1 = int(getattr(ar1_ref, "initValue", 255))
        ar1_aid = int(getattr(getattr(ar1_ref, "header", None), "animId", -1))
        base_scl = np.array(m3_to_glb.convert_scale_m3_to_gltf(b.scale.initValue), dtype=np.float32)
        scl_aid = int(getattr(b.scale.header, "animId", -1))

        if init_ar1 == 0:
            nodes[node_idx]["scale"] = [0.0, 0.0, 0.0]

        for clip_name, start_ms, end_ms, amap in seq_maps:
            anim = anims_by_name.get(clip_name)
            if anim is None:
                continue
            has_ar1_anim = ar1_aid in amap and amap[ar1_aid][0] == 11  # 11 = sdfg
            if not has_ar1_anim and init_ar1 > 0:
                continue

            dur_s = max(0.02, (end_ms - start_ms) / 1000.0)
            # Build piecewise-constant visibility steps [(t_s, vis_float)]
            if has_ar1_anim:
                _, ar_frames, ar_keys = amap[ar1_aid]
                ar_pairs = sorted(
                    [(max(0.0, min(dur_s, (float(f) - start_ms) / 1000.0)), 1.0 if int(k) != 0 else 0.0) for f, k in zip(ar_frames, ar_keys)],
                    key=lambda x: x[0],
                )
            else:
                ar_pairs = [(0.0, 0.0), (dur_s, 0.0)]

            # Base scale curve before visibility mask
            has_scl_anim = scl_aid in amap and amap[scl_aid][0] == 2  # 2 = sd3v
            if has_scl_anim:
                _, sc_frames, sc_keys = amap[scl_aid]
                sc_pairs = sorted(
                    [(max(0.0, min(dur_s, (float(f) - start_ms) / 1000.0)), np.array(m3_to_glb.convert_scale_m3_to_gltf(k), dtype=np.float32)) for f, k in zip(sc_frames, sc_keys)],
                    key=lambda x: x[0],
                )
            else:
                sc_pairs = [(0.0, base_scl), (dur_s, base_scl)]

            def eval_base_scale(t_q: float) -> np.ndarray:
                if t_q <= sc_pairs[0][0]:
                    return sc_pairs[0][1].copy()
                if t_q >= sc_pairs[-1][0]:
                    return sc_pairs[-1][1].copy()
                for idx in range(1, len(sc_pairs)):
                    t0, v0 = sc_pairs[idx - 1]
                    t1, v1 = sc_pairs[idx]
                    if t_q <= t1 + 1e-6:
                        u = 0.0 if t1 <= t0 + 1e-6 else (t_q - t0) / (t1 - t0)
                        return ((1.0 - u) * v0 + u * v1).astype(np.float32)
                return sc_pairs[-1][1].copy()

            def eval_vis(t_q: float) -> float:
                cur = ar_pairs[0][1]
                for t_step, v_step in ar_pairs:
                    if t_q + 1e-6 >= t_step:
                        cur = v_step
                    else:
                        break
                return cur

            # Collect all timestamps with 0.5ms pre-step anchors so LINEAR behaves as crisp STEP on visibility flips
            t_points: list[float] = [0.0, dur_s]
            for t_sc, _ in sc_pairs:
                t_points.append(t_sc)
            prev_v = ar_pairs[0][1]
            for t_ar, v_ar in ar_pairs:
                if abs(v_ar - prev_v) > 0.1 and t_ar > 0.001:
                    t_points.append(max(0.0, t_ar - 0.0005))
                t_points.append(t_ar)
                prev_v = v_ar

            sorted_t = sorted(set(round(t, 5) for t in t_points))
            out_t: list[float] = []
            out_v: list[np.ndarray] = []
            for idx_t, t_val in enumerate(sorted_t):
                # For pre-step anchor just before a flip, use previous visibility!
                vis = eval_vis(t_val - 0.0002) if (idx_t + 1 < len(sorted_t) and sorted_t[idx_t + 1] - t_val < 0.0008) else eval_vis(t_val)
                out_t.append(t_val)
                out_v.append(eval_base_scale(t_val) * vis)

            t_acc = append_acc(np.array(out_t, dtype=np.float32), "SCALAR", with_minmax=True)
            v_acc = append_acc(np.stack(out_v, axis=0).astype(np.float32), "VEC3", with_minmax=False)

            samplers = anim.setdefault("samplers", [])
            channels = anim.setdefault("channels", [])
            existing_ch = next((ch for ch in channels if ch.get("target", {}).get("node") == node_idx and ch.get("target", {}).get("path") == "scale"), None)
            if existing_ch is not None:
                s_idx = existing_ch["sampler"]
                samplers[s_idx] = {"input": t_acc, "output": v_acc, "interpolation": "LINEAR"}
            else:
                s_idx = len(samplers)
                samplers.append({"input": t_acc, "output": v_acc, "interpolation": "LINEAR"})
                channels.append({"sampler": s_idx, "target": {"node": node_idx, "path": "scale"}})
            injected += 1
    return injected


def convert_m3_with_calibrated_pbr(
    m3_path: Path,
    stem: str,
    race: str,
    out_glb_path: Path,
    resolver: m3_to_glb.CascAssetResolver,
) -> dict[str, Any]:
    model = m3.loadModel(str(m3_path))
    used_mat_refs: list[int] = []
    for div in model.divisions:
        for obj in div.objects:
            if obj.materialReferenceIndex not in used_mat_refs:
                used_mat_refs.append(obj.materialReferenceIndex)

    mat_specs: dict[int, tuple[Any, dict[str, tuple[str, Any]]]] = {}
    needed_casc: set[str] = set()
    for mref_idx in used_mat_refs:
        smat = resolve_m3_standard_or_composite(model, mref_idx)
        if smat is None:
            continue
        info: dict[str, tuple[str, Any]] = {}
        for lkey in (
            "diffuseLayer", "decalLayer", "normalLayer", "specularLayer",
            "emissiveLayer", "emissive2Layer", "evioLayer", "evioMaskLayer", "alphaMaskLayer",
        ):
            lay = m3_to_glb.layer_first(smat, lkey)
            if lay:
                cp = resolver.resolve_texture_casc(lay.imagePath)
                if cp:
                    needed_casc.add(cp)
                    info[lkey] = (cp, lay)
        mat_specs[mref_idx] = (smat, info)

    extracted_dds = resolver.ensure_extracted(sorted(needed_casc))

    m3_to_glb.convert_m3_file_to_glb(
        m3_path=m3_path,
        model_label=stem,
        out_glb_path=out_glb_path,
        resolver=resolver,
        team_color_rgb=None,
        exposure=1.85,
        include_animations=True,
        skip_vfx=False,
    )
    pack_builder.trim_glb_animations_to_m3(out_glb_path, m3_path)

    raw = out_glb_path.read_bytes()
    jlen = struct.unpack_from("<I", raw, 12)[0]
    g = json.loads(raw[20 : 20 + jlen])
    old_bin = raw[20 + jlen + 8 :]

    old_img_bvs = {img["bufferView"] for img in g.get("images", []) if "bufferView" in img}
    new_bin = bytearray()
    old_to_new_bv: dict[int, int] = {}
    new_bvs: list[dict[str, Any]] = []

    for old_idx, bv in enumerate(g.get("bufferViews", [])):
        if old_idx in old_img_bvs:
            continue
        pad = (4 - (len(new_bin) % 4)) % 4
        if pad:
            new_bin.extend(b"\x00" * pad)
        off = bv.get("byteOffset", 0)
        blen = bv["byteLength"]
        chunk = old_bin[off : off + blen]
        nbv: dict[str, Any] = {"buffer": 0, "byteOffset": len(new_bin), "byteLength": len(chunk)}
        if "target" in bv:
            nbv["target"] = bv["target"]
        if "byteStride" in bv:
            nbv["byteStride"] = bv["byteStride"]
        new_bin.extend(chunk)
        old_to_new_bv[old_idx] = len(new_bvs)
        new_bvs.append(nbv)

    for acc in g.get("accessors", []):
        if "bufferView" in acc:
            acc["bufferView"] = old_to_new_bv[acc["bufferView"]]

    seq_maps = _build_seq_stc_maps(model)
    ar1_tracks = _inject_bone_ar1_visibility_tracks(model, g, new_bin, new_bvs, seq_maps)
    tan_prims = _inject_m3_vertex_tangents(model, g, new_bin, new_bvs)
    extensions_used: set[str] = set(g.get("extensionsUsed") or [])

    new_images: list[dict[str, Any]] = []
    new_textures: list[dict[str, Any]] = []
    tex_cache: dict[str, Any] = {}
    png_hash_to_tex: dict[str, int] = {}

    def add_png_tex(png_bytes: bytes, name: str) -> int:
        digest = hashlib.sha256(png_bytes).hexdigest()
        if digest in png_hash_to_tex:
            return png_hash_to_tex[digest]
        pad = (4 - (len(new_bin) % 4)) % 4
        if pad:
            new_bin.extend(b"\x00" * pad)
        bv_idx = len(new_bvs)
        new_bvs.append({"buffer": 0, "byteOffset": len(new_bin), "byteLength": len(png_bytes)})
        new_bin.extend(png_bytes)
        img_idx = len(new_images)
        new_images.append({"name": name, "mimeType": "image/png", "bufferView": bv_idx})
        tex_idx = len(new_textures)
        new_textures.append({"sampler": 0, "source": img_idx, "name": name})
        png_hash_to_tex[digest] = tex_idx
        return tex_idx

    default_metal = 0.01 if race == "zerg" else (0.72 if race == "protoss" else 0.34)
    default_rough = 0.48 if race == "zerg" else (0.34 if race == "protoss" else 0.50)
    normal_scale = 1.12 if race == "zerg" else (1.08 if race == "protoss" else 1.12)

    new_materials: list[dict[str, Any]] = []
    for mref_idx in used_mat_refs:
        if mref_idx not in mat_specs:
            # Non-standard M3 passes (DIS_ heat-refraction discs, VOL_, CREP, STBM) carry no surface color
            new_materials.append({
                "name": f"Material_{mref_idx}",
                "alphaMode": "MASK",
                "alphaCutoff": 1.0,
                "pbrMetallicRoughness": {
                    "baseColorFactor": [0.0, 0.0, 0.0, 0.0],
                    "metallicFactor": 0.0,
                    "roughnessFactor": 1.0,
                },
            })
            continue

        smat, linfo = mat_specs[mref_idx]
        pbr: dict[str, Any] = {"metallicFactor": default_metal, "roughnessFactor": default_rough}
        gmat: dict[str, Any] = {"name": smat.name or f"Material_{mref_idx}", "pbrMetallicRoughness": pbr}
        if smat.flags & 0x8:
            gmat["doubleSided"] = True

        diff_entry = linfo.get("diffuseLayer")
        amask_entry = linfo.get("alphaMaskLayer")
        e1_entry = linfo.get("emissiveLayer")
        e2_entry = linfo.get("emissive2Layer")
        emis_fallback_for_base = (
            e1_entry if (e1_entry and not _is_ignored_emissive_tex(e1_entry[0]))
            else (e2_entry if (e2_entry and not _is_ignored_emissive_tex(e2_entry[0])) else (e1_entry or e2_entry))
        )
        norm_entry = linfo.get("normalLayer")
        spec_entry = linfo.get("specularLayer")

        base_entry = diff_entry or emis_fallback_for_base
        base_path = extracted_dds.get(base_entry[0]) if base_entry else None
        amask_path = extracted_dds.get(amask_entry[0]) if amask_entry else None
        spec_path = extracted_dds.get(spec_entry[0]) if spec_entry else None
        norm_path = extracted_dds.get(norm_entry[0]) if norm_entry else None

        diff_chan = int(getattr(base_entry[1], "colorChannelSetting", 0) or 0) if diff_entry and base_entry else 0
        amask_chan = int(getattr(amask_entry[1], "colorChannelSetting", 0) or 0) if amask_entry else 0
        spec_chan = int(getattr(spec_entry[1], "colorChannelSetting", 0) or 0) if spec_entry else 0
        spec_mult = float(getattr(smat, "specMult", 1.0) or 1.0)
        specularity = float(getattr(smat, "specularity", 20.0) or 20.0)
        exp = 1.85 if diff_entry else 1.0
        mat_label = smat.name or f"Material_{mref_idx}"
        diff_stem_low = base_path.stem.lower() if base_path is not None else ""

        dissolve_seqs = _extract_material_dissolve_curves(amask_entry[1], seq_maps) if (amask_entry and amask_path is not None) else {}
        has_dynamic_dissolve = len(dissolve_seqs) > 0
        effective_amask_for_base = None if has_dynamic_dissolve else amask_path

        coupled_key = (
            f"coupled:{base_entry[0] if base_entry else ''}:"
            f"{amask_entry[0] if (amask_entry and not has_dynamic_dissolve) else ''}:"
            f"{spec_entry[0] if spec_entry else ''}:"
            f"{norm_entry[0] if norm_entry else ''}:"
            f"{diff_chan}:{spec_chan}:{spec_mult:.2f}:{specularity:.1f}:"
            f"{smat.blendMode}:{smat.cutoutThresh}:{race}:{exp}:{int(has_dynamic_dissolve)}:{mat_label.lower()}"
        )
        if coupled_key not in tex_cache:
            base_res, mr_b, bio_wet_512 = build_coupled_base_and_mr(
                diff_path=base_path,
                alpha_mask_path=effective_amask_for_base,
                spec_path=spec_path,
                norm_path=norm_path,
                diff_chan_setting=diff_chan,
                alpha_chan_setting=amask_chan,
                spec_chan_setting=spec_chan,
                spec_mult=spec_mult,
                specularity=specularity,
                blend_mode=0 if (has_dynamic_dissolve and int(smat.blendMode) == 0) else int(smat.blendMode),
                cutout_thresh=0 if (has_dynamic_dissolve and int(smat.blendMode) == 0) else int(smat.cutoutThresh),
                race=race if diff_entry else "protoss",
                exposure=exp,
                mat_name=mat_label,
            )
            b_slot = None
            if base_res is not None and base_entry is not None:
                png_b, amode, acut = base_res
                t_idx = add_png_tex(png_b, Path(base_entry[0]).stem + "_baseColor")
                b_slot = (t_idx, amode, acut)
            m_slot = None
            if mr_b is not None:
                mr_stem = Path(spec_entry[0]).stem if spec_entry else (Path(base_entry[0]).stem if base_entry else f"mat_{mref_idx}")
                m_slot = add_png_tex(mr_b, mr_stem + "_mr")
            tex_cache[coupled_key] = (b_slot, m_slot, bio_wet_512)

        b_slot, m_slot, bio_wet_512 = tex_cache[coupled_key]
        if b_slot is not None:
            t_idx, amode, acut = b_slot
            pbr["baseColorTexture"] = {"index": t_idx}
            if amode != "OPAQUE":
                gmat["alphaMode"] = amode
                gmat["doubleSided"] = True
                if acut is not None:
                    gmat["alphaCutoff"] = acut
        if m_slot is not None and smat.blendMode in (0, 1):
            pbr["metallicRoughnessTexture"] = {"index": m_slot}
            pbr["metallicFactor"] = 1.0
            pbr["roughnessFactor"] = 1.0
            if not has_dynamic_dissolve:
                gmat["occlusionTexture"] = {"index": m_slot, "strength": 0.85}

        if norm_entry and norm_path is not None:
            nkey = f"norm:{norm_entry[0]}"
            if nkey not in tex_cache:
                nm_b = build_pbr_normal_png(norm_path)
                tex_cache[nkey] = add_png_tex(nm_b, Path(norm_entry[0]).stem + "_normal")
            gmat["normalTexture"] = {"index": tex_cache[nkey], "scale": normal_scale}

        is_prot_crystal_mat = (
            int(smat.blendMode) in (0, 1)
            and race == "protoss"
            and "crystal" in mat_label.lower()
        )
        is_any_crystal_mat = is_prot_crystal_mat or ("resourcecrystaldiff" in diff_stem_low)

        evio_entry = linfo.get("evioLayer")
        evio_mask_entry = linfo.get("evioMaskLayer")
        evio_path = extracted_dds.get(evio_entry[0]) if evio_entry else None
        evio_bright = (
            float(getattr(getattr(evio_entry[1], "brightMult", None), "initValue", 1.0) if hasattr(evio_entry[1], "brightMult") else 1.0)
            if evio_entry else 0.0
        )
        has_active_evio = bool(evio_entry and evio_path is not None and evio_path.exists() and evio_bright > 0.02 and int(smat.blendMode) in (0, 1))
        evio_mask_path = extracted_dds.get(evio_mask_entry[0]) if (has_active_evio and evio_mask_entry) else None
        evio_mask_chan = int(getattr(evio_mask_entry[1], "colorChannelSetting", 2) or 2) if (has_active_evio and evio_mask_entry) else 2

        # Export authentic SC2 Colored Specular RGB + specMult (`KHR_materials_specular`, natively supported by Three.js GLTFLoader)
        if spec_entry and spec_path is not None and spec_path.exists() and int(smat.blendMode) in (0, 1):
            bio_tag = f"{coupled_key}" if (race == "zerg" and bio_wet_512 is not None and evio_mask_path is None) else ""
            skey = (
                f"speccol:{spec_entry[0]}:{spec_chan}:{spec_mult:.2f}:{race}:{int(is_any_crystal_mat)}:"
                f"{evio_mask_entry[0] if (has_active_evio and evio_mask_entry) else ''}:{evio_mask_chan}:{bio_tag}"
            )
            if skey not in tex_cache:
                sp_png, cfac, sfac = build_specular_color_rgba_png(
                    spec_path=spec_path,
                    spec_chan=spec_chan,
                    spec_mult=spec_mult,
                    race=race,
                    is_crystal=is_any_crystal_mat,
                    evio_mask_path=evio_mask_path,
                    evio_mask_chan=evio_mask_chan,
                    bio_wet_mask=bio_wet_512 if (race == "zerg" and evio_mask_path is None) else None,
                )
                sp_idx = add_png_tex(sp_png, Path(spec_entry[0]).stem + "_specularColor")
                tex_cache[skey] = (sp_idx, cfac, sfac)
            sp_idx, cfac, sfac = tex_cache[skey]
            gmat.setdefault("extensions", {})["KHR_materials_specular"] = {
                "specularFactor": sfac,
                "specularColorFactor": cfac,
                "specularColorTexture": {"index": sp_idx},
            }
            extensions_used.add("KHR_materials_specular")

        if has_active_evio and evio_entry and evio_path is not None:
            evkey = f"evio:{evio_entry[0]}"
            if evkey not in tex_cache:
                ev_b = build_evio_sphere_png(evio_path)
                tex_cache[evkey] = add_png_tex(ev_b, Path(evio_entry[0]).stem + "_evio")
            gmat.setdefault("extensions", {})["KHR_materials_sheen"] = {
                "sheenColorFactor": [1.0, 1.0, 1.0],
                "sheenColorTexture": {"index": tex_cache[evkey]},
            }
            extensions_used.add("KHR_materials_sheen")

        if "resourcecrystaldiff" in diff_stem_low and base_path is not None:
            ekey = f"emis_crystal:{base_entry[0] if base_entry else ''}:{spec_entry[0] if spec_entry else ''}:{norm_entry[0] if norm_entry else ''}"
            if ekey not in tex_cache:
                em_b = build_mineral_crystal_emissive_png(base_path, spec_path, norm_path)
                tex_cache[ekey] = add_png_tex(em_b, "mineral_crystal_emissive")
            gmat["emissiveTexture"] = {"index": tex_cache[ekey]}
            gmat["emissiveFactor"] = [1.0, 1.0, 1.0]
        elif "geyser_diffuse" in diff_stem_low and base_path is not None:
            ekey = f"emis_geyser:{base_entry[0] if base_entry else ''}"
            if ekey not in tex_cache:
                em_b = build_geyser_throat_emissive_png(base_path)
                tex_cache[ekey] = add_png_tex(em_b, "geyser_throat_emissive") if em_b is not None else None
            if tex_cache[ekey] is not None:
                gmat["emissiveTexture"] = {"index": tex_cache[ekey]}
                gmat["emissiveFactor"] = [1.0, 1.0, 1.0]
        elif e1_entry or e2_entry:
            emis_bt = int(getattr(smat, "emisBlendType", 2) or 2)
            e1_key = (
                f"{e1_entry[0]}:{getattr(e1_entry[1], 'colorChannelSetting', 0)}:"
                f"{int(getattr(e1_entry[1], 'flags', 0) or 0) & 0x10}:"
                f"{getattr(e1_entry[1].brightMult, 'initValue', 1.0):.2f}"
                if e1_entry else ""
            )
            e2_key = (
                f"{e2_entry[0]}:{getattr(e2_entry[1], 'colorChannelSetting', 0)}:"
                f"{int(getattr(e2_entry[1], 'flags', 0) or 0) & 0x10}:"
                f"{getattr(e2_entry[1].brightMult, 'initValue', 1.0):.2f}"
                if e2_entry else ""
            )
            ekey = f"emis2:{e1_key}|{e2_key}|{race}|{int(diff_entry is None)}|{emis_bt}"
            if ekey not in tex_cache:
                em_b, is_team_em = build_pbr_emissive_png(
                    e1_entry, e2_entry, extracted_dds, race,
                    allow_zero_bright=(diff_entry is None),
                    emis_blend_type=emis_bt,
                )
                emis_name = Path((e2_entry or e1_entry)[0]).stem + "_emissive"  # type: ignore[index]
                tex_cache[ekey] = (add_png_tex(em_b, emis_name), is_team_em) if em_b is not None else (None, False)
            em_tex_idx, is_team_em = tex_cache[ekey]
            if em_tex_idx is not None:
                gmat["emissiveTexture"] = {"index": em_tex_idx}
                em_mult = float(getattr(smat, "emisMult", 1.0) or 1.0)
                fac = 1.0 if is_prot_crystal_mat else min(1.0, max(0.75, em_mult * 0.72))
                gmat["emissiveFactor"] = [fac, fac, fac]
                if is_team_em:
                    gmat.setdefault("extras", {})["sc2TeamEmissive"] = True

        extras_obj: dict[str, Any] = dict(gmat.get("extras") or {})
        if int(smat.blendMode) in (2, 3):
            extras_obj["sc2Additive"] = True
        if is_any_crystal_mat:
            extras_obj["sc2Crystal"] = True
        if has_active_evio:
            extras_obj["sc2Evio"] = round(min(1.5, evio_bright), 3)
        decal_entry = linfo.get("decalLayer")
        if decal_entry and int(smat.blendMode) == 0 and int(getattr(decal_entry[1], "uvSource", 0) or 0) == 1:
            dpath_low = decal_entry[0].lower()
            if "terran" in dpath_low:
                extras_obj["sc2Decal"] = "terran"
            elif "protoss" in dpath_low:
                extras_obj["sc2Decal"] = "protoss"
        if extras_obj:
            gmat["extras"] = extras_obj

        if has_dynamic_dissolve and amask_entry is not None and amask_path is not None:
            aml = amask_entry[1]
            inv_flag = bool(int(getattr(aml, "flags", 0) or 0) & 0x10)
            dkey = f"dissolve:{amask_entry[0]}:{amask_chan}:{int(inv_flag)}"
            if dkey not in tex_cache:
                dm_b = build_dissolve_mask_png(amask_path, amask_chan, inv_flag)
                tex_cache[dkey] = add_png_tex(dm_b, Path(amask_entry[0]).stem + "_dissolve")
            uv_src = int(getattr(aml, "uvSource", 0) or 0)
            uv_til = getattr(aml.uvTiling, "initValue", None)
            uv_off = getattr(aml.uvOffset, "initValue", None)
            uv_ang = getattr(aml.uvAngle, "initValue", None)
            gmat["occlusionTexture"] = {"index": tex_cache[dkey]}
            gmat["doubleSided"] = True
            ex_cur = dict(gmat.get("extras") or {})
            ex_cur["sc2Dissolve"] = {
                "uvSource": 1 if uv_src == 1 else 0,
                "uvTiling": [
                    round(float(getattr(uv_til, "x", 1.0)), 4),
                    round(float(getattr(uv_til, "y", 1.0)), 4),
                ],
                "uvOffset": [
                    round(float(getattr(uv_off, "x", 0.0)), 4),
                    round(float(getattr(uv_off, "y", 0.0)), 4),
                ],
                "uvRotZ": round(float(getattr(uv_ang, "z", 0.0)), 4),
                "cutout": round(max(0.012, int(smat.cutoutThresh) / 255.0), 4),
                "blend": int(smat.blendMode),
                "initMid": round(float(getattr(aml.midtoneOffset, "initValue", 0.0) or 0.0), 4),
                "initBright": round(float(getattr(aml.brightMult, "initValue", 1.0) if hasattr(aml, "brightMult") else 1.0), 4),
                "seqs": dissolve_seqs,
            }
            gmat["extras"] = ex_cur

        new_materials.append(gmat)

    if extensions_used:
        g["extensionsUsed"] = sorted(extensions_used)
    g["materials"] = new_materials
    g["bufferViews"] = new_bvs
    if new_images:
        g["images"] = new_images
        g["textures"] = new_textures
        g["samplers"] = [{
            "magFilter": 9729,
            "minFilter": 9987,
            "wrapS": 10497,
            "wrapT": 10497,
        }]
    else:
        g.pop("images", None)
        g.pop("textures", None)
        g.pop("samplers", None)

    pad = (4 - (len(new_bin) % 4)) % 4
    if pad:
        new_bin.extend(b"\x00" * pad)
    g["buffers"] = [{"byteLength": len(new_bin)}]

    json_bytes = json.dumps(g, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    jpad = (4 - (len(json_bytes) % 4)) % 4
    if jpad:
        json_bytes += b" " * jpad

    total_len = 12 + 8 + len(json_bytes) + 8 + len(new_bin)
    out = bytearray()
    out += struct.pack("<III", 0x46546C67, 2, total_len)
    out += struct.pack("<II", len(json_bytes), 0x4E4F534A)
    out += json_bytes
    out += struct.pack("<II", len(new_bin), 0x004E4942)
    out += new_bin
    out_glb_path.write_bytes(bytes(out))

    return {
        "stem": stem,
        "race": race,
        "sizeKB": round(len(out) / 1024.0, 1),
        "materials": len(new_materials),
        "textures": len(new_images),
        "ar1Tracks": ar1_tracks,
        "tangentPrims": tan_prims,
    }


def collect_all_m3_jobs() -> dict[str, str]:
    by_rel, _ = pack_builder.build_casc_lookup()
    gamedata = pack_builder.load_compiled_gamedata()

    def resolve_m3_single(rel_m3: str) -> str | None:
        norm = rel_m3.replace("\\", "/").lower()
        hit = by_rel.get(("base.sc2assets", norm))
        if hit:
            return hit[1]
        hit0 = by_rel.get(("base.sc2assets", f"{norm[:-3]}_00.m3"))
        return hit0[1] if hit0 else None

    def resolve_m3_variants(rel_m3: str, var_keys: list[str]) -> list[tuple[str, str]]:
        norm = rel_m3.replace("\\", "/").lower()
        out: list[tuple[str, str]] = []
        if len(var_keys) >= 2:
            stem = norm[:-3]
            for idx, vk in enumerate(var_keys):
                cand = f"{stem}_{idx:02d}.m3"
                hit = by_rel.get(("base.sc2assets", cand))
                if hit:
                    out.append((vk, hit[1]))
        else:
            single = resolve_m3_single(rel_m3)
            if single:
                out.append((var_keys[0], single))
        return out

    m3_jobs: dict[str, str] = {}
    casc_to_canonical: dict[str, str] = {}

    for uid, u in gamedata["units"].items():
        ekind = str(u["engineKind"])
        mkey = ekind[4:] if ekind.startswith("sc2_") else ekind
        act = gamedata["actors"].get(uid, {})
        um3 = act.get("unitModelM3")
        if um3:
            casc_cp = resolve_m3_single(um3)
            if casc_cp:
                if (MODEL_OUT / f"{mkey}.glb").exists():
                    m3_jobs[mkey] = casc_cp
                    casc_to_canonical.setdefault(casc_cp, mkey)
                elif casc_cp not in casc_to_canonical:
                    m3_jobs[mkey] = casc_cp
                    casc_to_canonical[casc_cp] = mkey

        for dv in act.get("deaths", {}).values():
            dm3 = dv.get("modelM3")
            dkey = dv.get("modelKey")
            if not dm3 or not dkey:
                continue
            vks = dv.get("variationModelKeys") or [dkey]
            for vk, casc_cp in resolve_m3_variants(dm3, vks):
                if (MODEL_OUT / f"{vk}.glb").exists():
                    m3_jobs[vk] = casc_cp
                    casc_to_canonical.setdefault(casc_cp, vk)
                elif casc_cp not in casc_to_canonical:
                    m3_jobs[vk] = casc_cp
                    casc_to_canonical[casc_cp] = vk

    for rkey, rcasc in pack_builder.EXTRA_RESOURCE_AND_BUILD_M3_JOBS.items():
        low = rcasc.replace("\\", "/").lower()
        if "/base.sc2assets/" in low:
            low = low.split("/base.sc2assets/", 1)[1]
        cp = resolve_m3_single(low)
        if cp:
            m3_jobs.setdefault(rkey, cp)

    # Ensure Sensor Tower (kept in manifest.ts & model-sensor_tower.ts) also receives V3 PBR calibration
    sensor_cp = resolve_m3_single("assets/buildings/terran/sensortower/sensortower.m3")
    if sensor_cp:
        m3_jobs.setdefault("sensor_tower", sensor_cp)

    return m3_jobs


def deduplicate_existing_glb_images(glb_path: Path) -> tuple[int, int, int, int]:
    """Losslessly deduplicate byte-identical embedded PNG images & textures inside an existing GLB v2."""
    raw = glb_path.read_bytes()
    if len(raw) < 28:
        return (0, 0, len(raw), len(raw))
    jlen = struct.unpack_from("<I", raw, 12)[0]
    g = json.loads(raw[20 : 20 + jlen])
    images = g.get("images") or []
    textures = g.get("textures") or []
    bvs = g.get("bufferViews") or []
    if len(images) <= 1 or not textures:
        return (len(images), len(images), len(raw), len(raw))

    old_bin = raw[20 + jlen + 8 :]
    img_bv_set = {img["bufferView"] for img in images if "bufferView" in img}

    # Check whether any duplicate image payloads exist before rewriting
    img_hashes: list[str] = []
    img_payloads: list[bytes] = []
    for img in images:
        bv = bvs[img["bufferView"]]
        off = bv.get("byteOffset", 0)
        chunk = old_bin[off : off + bv["byteLength"]]
        img_payloads.append(chunk)
        img_hashes.append(hashlib.sha256(chunk).hexdigest())

    if len(set(img_hashes)) == len(images):
        return (len(images), len(images), len(raw), len(raw))

    new_bin = bytearray()
    new_bvs: list[dict[str, Any]] = []
    old_to_new_bv: dict[int, int] = {}

    for old_idx, bv in enumerate(bvs):
        if old_idx in img_bv_set:
            continue
        pad = (4 - (len(new_bin) % 4)) % 4
        if pad:
            new_bin.extend(b"\x00" * pad)
        off = bv.get("byteOffset", 0)
        chunk = old_bin[off : off + bv["byteLength"]]
        nbv: dict[str, Any] = {"buffer": 0, "byteOffset": len(new_bin), "byteLength": len(chunk)}
        for k in ("target", "byteStride", "name"):
            if k in bv:
                nbv[k] = bv[k]
        new_bin.extend(chunk)
        old_to_new_bv[old_idx] = len(new_bvs)
        new_bvs.append(nbv)

    for acc in g.get("accessors") or []:
        if "bufferView" in acc:
            acc["bufferView"] = old_to_new_bv[acc["bufferView"]]
        if "sparse" in acc:
            sp = acc["sparse"]
            if "indices" in sp and "bufferView" in sp["indices"]:
                sp["indices"]["bufferView"] = old_to_new_bv[sp["indices"]["bufferView"]]
            if "values" in sp and "bufferView" in sp["values"]:
                sp["values"]["bufferView"] = old_to_new_bv[sp["values"]["bufferView"]]

    hash_to_new_img: dict[str, int] = {}
    old_to_new_img: dict[int, int] = {}
    new_images: list[dict[str, Any]] = []
    for old_img_idx, (img, h, payload) in enumerate(zip(images, img_hashes, img_payloads)):
        if h in hash_to_new_img:
            old_to_new_img[old_img_idx] = hash_to_new_img[h]
            continue
        pad = (4 - (len(new_bin) % 4)) % 4
        if pad:
            new_bin.extend(b"\x00" * pad)
        bv_idx = len(new_bvs)
        new_bvs.append({"buffer": 0, "byteOffset": len(new_bin), "byteLength": len(payload)})
        new_bin.extend(payload)
        new_img_idx = len(new_images)
        nimg: dict[str, Any] = {"mimeType": img.get("mimeType", "image/png"), "bufferView": bv_idx}
        if "name" in img:
            nimg["name"] = img["name"]
        new_images.append(nimg)
        hash_to_new_img[h] = new_img_idx
        old_to_new_img[old_img_idx] = new_img_idx

    key_to_new_tex: dict[tuple[Any, Any], int] = {}
    old_to_new_tex: dict[int, int] = {}
    new_textures: list[dict[str, Any]] = []
    for old_tex_idx, tex in enumerate(textures):
        new_src = old_to_new_img[tex["source"]]
        samp = tex.get("sampler")
        tkey = (new_src, samp)
        if tkey in key_to_new_tex:
            old_to_new_tex[old_tex_idx] = key_to_new_tex[tkey]
            continue
        ntex: dict[str, Any] = {"source": new_src}
        if samp is not None:
            ntex["sampler"] = samp
        if "name" in tex:
            ntex["name"] = tex["name"]
        new_tex_idx = len(new_textures)
        new_textures.append(ntex)
        key_to_new_tex[tkey] = new_tex_idx
        old_to_new_tex[old_tex_idx] = new_tex_idx

    def remap_tex_refs(obj: Any) -> None:
        if isinstance(obj, dict):
            for k, v in obj.items():
                if k.endswith("Texture") and isinstance(v, dict) and "index" in v:
                    v["index"] = old_to_new_tex[v["index"]]
                else:
                    remap_tex_refs(v)
        elif isinstance(obj, list):
            for item in obj:
                remap_tex_refs(item)

    remap_tex_refs(g.get("materials") or [])
    g["bufferViews"] = new_bvs
    g["images"] = new_images
    g["textures"] = new_textures

    pad = (4 - (len(new_bin) % 4)) % 4
    if pad:
        new_bin.extend(b"\x00" * pad)
    g["buffers"] = [{"byteLength": len(new_bin)}]

    json_bytes = json.dumps(g, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    jpad = (4 - (len(json_bytes) % 4)) % 4
    if jpad:
        json_bytes += b" " * jpad

    total_len = 12 + 8 + len(json_bytes) + 8 + len(new_bin)
    out = bytearray()
    out += struct.pack("<III", 0x46546C67, 2, total_len)
    out += struct.pack("<II", len(json_bytes), 0x4E4F534A)
    out += json_bytes
    out += struct.pack("<II", len(new_bin), 0x004E4942)
    out += new_bin
    glb_path.write_bytes(bytes(out))
    return (len(images), len(new_images), len(raw), len(out))


_WORKER_RESOLVER: m3_to_glb.CascAssetResolver | None = None


def _init_pbr_worker(cache_dir_str: str) -> None:
    global _WORKER_RESOLVER
    m3_to_glb.CACHE_DIR = Path(cache_dir_str)
    _WORKER_RESOLVER = m3_to_glb.CascAssetResolver()


def _run_pbr_worker(job: tuple[str, str, str, str]) -> tuple[str, float, dict[str, Any] | None, str | None]:
    stem, m3_str, race, dst_str = job
    assert _WORKER_RESOLVER is not None
    glb_dst = Path(dst_str)
    before_kb = round(glb_dst.stat().st_size / 1024.0, 1) if glb_dst.exists() else 0.0
    try:
        res = convert_m3_with_calibrated_pbr(Path(m3_str), stem, race, glb_dst, _WORKER_RESOLVER)
        return (stem, before_kb, res, None)
    except RuntimeError as exc:
        if "has no mesh vertices" in str(exc):
            return (stem, before_kb, None, str(exc))
        raise


def main() -> None:
    ap = argparse.ArgumentParser(description="Upgrade SC2 GLB PBR materials (V3) toward Human-Materials.md")
    ap.add_argument("stems", nargs="*", help="Explicit model stems to upgrade")
    ap.add_argument("--pilot", action="store_true", help="Upgrade representative pilot batch")
    ap.add_argument("--buildings", action="store_true", help="Upgrade ALL 3-race live structures, build rigs & building death GLBs")
    ap.add_argument("--zerg", action="store_true", help="Upgrade ALL Zerg units, structures, build rigs & Zerg death GLBs")
    ap.add_argument("--zp-resources", action="store_true", help="Upgrade ALL Zerg & Protoss units/structures/deaths + Mineral & Vespene resources")
    ap.add_argument("--all", action="store_true", help="Upgrade all unit, building, resource & death GLBs")
    ap.add_argument("--workers", type=int, default=min(os.cpu_count() or 4, 8), help="Parallel worker count")
    ap.add_argument("--dedup-existing", action="store_true", help="Losslessly deduplicate identical embedded PNG images in existing GLBs")
    args = ap.parse_args()

    if args.dedup_existing:
        changed = 0
        before_total = 0
        after_total = 0
        imgs_before = 0
        imgs_after = 0
        for gp in sorted(MODEL_OUT.glob("*.glb")):
            ib, ia, sb, sa = deduplicate_existing_glb_images(gp)
            before_total += sb
            after_total += sa
            imgs_before += ib
            imgs_after += ia
            if ia < ib:
                changed += 1
        print(
            f"[Dedup GLBs] Deduped {changed} GLBs | images: {imgs_before} -> {imgs_after} | "
            f"disk: {before_total / 1024 / 1024:.2f} MB -> {after_total / 1024 / 1024:.2f} MB "
            f"(saved {(before_total - after_total) / 1024 / 1024:.2f} MB)"
        )
        return

    m3_jobs = collect_all_m3_jobs()
    skip_projectiles = {"marine_attack_launch"}
    duplicate_morphs = {"orbital_command", "planetary_fortress", "supply_depot_lowered", "lair", "hive", "warpgate"}

    if args.zerg:
        z_targets: set[str] = set()
        for k, cp in m3_jobs.items():
            if k in skip_projectiles or k in duplicate_morphs:
                continue
            if (k.startswith("missile_") and k != "missile_turret") or k.endswith("_attack_launch"):
                continue
            if infer_race_from_casc(cp, k) == "zerg":
                z_targets.add(k)
        targets = sorted(k for k in z_targets if k in m3_jobs)
    elif args.zp_resources:
        zp_targets: set[str] = {
            "mineral_field", "mineral_field_alt1", "mineral_field_alt2", "mineral_field_alt3", "mineral_field_alt4",
            "carry_mineral", "carry_gas_terran", "carry_gas_protoss", "carry_gas_zerg", "vespene_geyser",
            "ghost", "ghost_academy",
        }
        for k, cp in m3_jobs.items():
            if k in skip_projectiles or k in duplicate_morphs:
                continue
            if (k.startswith("missile_") and k != "missile_turret") or k.endswith("_attack_launch"):
                continue
            r = infer_race_from_casc(cp, k)
            if r in ("zerg", "protoss"):
                zp_targets.add(k)
        targets = sorted(k for k in zp_targets if k in m3_jobs)
    elif args.buildings:
        gamedata = pack_builder.load_compiled_gamedata()
        b_stems: set[str] = set()
        for uid, u in gamedata["units"].items():
            if "Structure" not in u.get("attributes", []):
                continue
            ek = str(u["engineKind"])
            mk = ek[4:] if ek.startswith("sc2_") else ek
            if mk in m3_jobs:
                b_stems.add(mk)
            act = gamedata["actors"].get(uid, {})
            for dv in act.get("deaths", {}).values():
                for vk in (dv.get("variationModelKeys") or ([dv["modelKey"]] if dv.get("modelKey") else [])):
                    if vk in m3_jobs:
                        b_stems.add(vk)
        for extra_rig in ("terran_build", "zerg_build", "protoss_build"):
            if extra_rig in m3_jobs:
                b_stems.add(extra_rig)
        # Skip duplicate shared morph GLBs that point to canonical command_center / supply_depot / hatchery / gateway
        b_stems -= {"orbital_command", "planetary_fortress", "supply_depot_lowered", "lair", "hive", "warpgate"}
        targets = sorted(b_stems)
    elif args.all:
        targets = [
            k for k in sorted(m3_jobs.keys())
            if k not in skip_projectiles
            and k not in duplicate_morphs
            and not (k.startswith("missile_") and not k.startswith("missile_turret"))
            and not k.endswith("_attack_launch")
        ]
    elif args.stems:
        targets = args.stems
    else:
        targets = PILOT_STEMS

    resolver = m3_to_glb.CascAssetResolver()
    total_before_kb = 0.0
    total_after_kb = 0.0
    converted = 0

    with tempfile.TemporaryDirectory() as td:
        tmp = Path(td)
        cache_dir = tmp / "m3_cache"
        m3_to_glb.CACHE_DIR = cache_dir

        # Batch-extract all target M3 files and all referenced DDS textures once up front
        # so multi-process PBR baking hits local disk with zero CASC lock contention.
        valid_entries: list[tuple[str, str, str]] = []
        for stem in targets:
            casc_m3 = m3_jobs.get(stem)
            if not casc_m3:
                print(f"  [Skip unknown stem] {stem}")
                continue
            valid_entries.append((stem, casc_m3, infer_race_from_casc(casc_m3, stem)))

        extracted_m3s = resolver.ensure_extracted([cp for _, cp, _ in valid_entries])
        all_tex_casc: set[str] = set()
        layer_keys = (
            "diffuseLayer", "decalLayer", "normalLayer", "specularLayer",
            "emissiveLayer", "emissive2Layer", "evioLayer", "evioMaskLayer", "alphaMaskLayer",
        )
        worker_jobs: list[tuple[str, str, str, str]] = []
        for stem, casc_m3, race in valid_entries:
            local_m3 = extracted_m3s.get(casc_m3)
            if local_m3 is None or not local_m3.exists():
                local_m3 = pack_builder.extract_casc_file(casc_m3, tmp)
            model = m3.loadModel(str(local_m3))
            for smat in getattr(model, "standardMaterials", []) or []:
                for lk in layer_keys:
                    lay = m3_to_glb.layer_first(smat, lk)
                    if lay and getattr(lay, "imagePath", None):
                        cp = resolver.resolve_texture_casc(lay.imagePath)
                        if cp:
                            all_tex_casc.add(cp)
            worker_jobs.append((stem, str(local_m3), race, str(MODEL_OUT / f"{stem}.glb")))

        if all_tex_casc:
            print(f"[Batch CASC] Pre-extracted {len(worker_jobs)} M3s; extracting {len(all_tex_casc)} unique DDS textures...")
            resolver.ensure_extracted(sorted(all_tex_casc))

        n_workers = max(1, min(int(args.workers), len(worker_jobs)))
        if n_workers == 1:
            _init_pbr_worker(str(cache_dir))
            for job in worker_jobs:
                stem, before_kb, res, skip_msg = _run_pbr_worker(job)
                total_before_kb += before_kb
                if res is None:
                    print(f"  [Skip particle-only] {stem}: {skip_msg}")
                    continue
                total_after_kb += res["sizeKB"]
                converted += 1
                print(
                    f"  [{res['race']:7s}] {stem:22s} {before_kb:6.1f} KB -> {res['sizeKB']:6.1f} KB "
                    f"(mats={res['materials']}, tex={res['textures']})"
                )
        else:
            with concurrent.futures.ProcessPoolExecutor(
                max_workers=n_workers,
                initializer=_init_pbr_worker,
                initargs=(str(cache_dir),),
            ) as pool:
                for stem, before_kb, res, skip_msg in pool.map(_run_pbr_worker, worker_jobs):
                    total_before_kb += before_kb
                    if res is None:
                        print(f"  [Skip particle-only] {stem}: {skip_msg}")
                        continue
                    total_after_kb += res["sizeKB"]
                    converted += 1
                    if converted <= 15 or converted % 25 == 0 or converted == len(worker_jobs):
                        print(
                            f"  [{converted:3d}/{len(worker_jobs)}] [{res['race']:7s}] {stem:22s} "
                            f"{before_kb:6.1f} KB -> {res['sizeKB']:6.1f} KB (mats={res['materials']}, tex={res['textures']})"
                        )

    print(
        f"[Done] Upgraded {converted} GLBs | Total size: {total_before_kb / 1024.0:.2f} MB -> "
        f"{total_after_kb / 1024.0:.2f} MB"
    )


if __name__ == "__main__":
    main()
