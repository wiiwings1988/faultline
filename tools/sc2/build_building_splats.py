#!/usr/bin/env python3
"""
PLACEHOLDER_SC2: Build 3-Race (Terran, Protoss, Zerg + Vespene Geyser) Building Ground-Contact Transition Splats.

Combines:
  1. Official SC2 CASC `assets/splats/splat_<building>/splat_<building>.m3` `PRJ_` terrain projection
     boxes (`boxLeftXOffset..boxRightXOffset`, `boxFrontYOffset..boxBackYOffset`) and exact RGBA channel
     masks (`TerranBuildingSplats1..4.dds`, `TechLab_Splat.dds`, `ProtossBuildingSplats1..2.dds`,
     `Gateway_Splat.dds`, `Nexus_Emissive.dds`, `PhotonCannonBase_Emissive.dds`, `Pylon_Emissive.dds`,
     `RoboticSupport_Emissive.dds`, `DarkObelisk_Splat.dds`, `Splat_Build_Diffuse.dds`).
  2. Exact bottom-contact (`Y < 0.48`) mesh silhouette rasterization + CASC `Goosplat_1.dds` /
     `Goosplat_2brown.dds` organic tendril fringe for Zerg structures & Vespene Geyser.
  3. Two-zone soft contact AO + feathered soot/dust outer transition (strictly zero alpha at UV borders
     so no rectangular quad seam can ever appear on bright Whitebox or natural terrains).

Outputs:
  - `assets/placeholder-sc2/terran/splats/<splat_key>.png` (256x256 RGBA PNGs)
  - `src/presentation/sc2/packs/building-splats.ts` (lazy-loaded pack with per-kind world dimensions & data URLs)
"""
from __future__ import annotations

import json
import struct
import sys
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parent.parent
REF_DIR = REPO_ROOT / "参考"

sys.path.insert(0, str(SCRIPT_DIR))
sys.path.insert(0, str(REF_DIR / "tools"))
sys.path.insert(0, str(REF_DIR / "tools/m3lib"))

import build_actor_vfx_packs as pack_builder  # type: ignore  # noqa: E402
import m3  # type: ignore  # noqa: E402
import m3_to_glb  # type: ignore  # noqa: E402

MODEL_DIR = REPO_ROOT / "assets/placeholder-sc2/terran/models"
SPLAT_OUT_DIR = REPO_ROOT / "assets/placeholder-sc2/terran/splats"
PACK_TS_OUT = REPO_ROOT / "src/presentation/sc2/packs/building-splats.ts"

# Map canonical splat_key -> official CASC `splat_*.m3` path (for Terran & Protoss structures)
OFFICIAL_SPLAT_M3: dict[str, str] = {
    # Terran
    "command_center": "mods/liberty.sc2mod/base.sc2assets/assets/splats/splat_commandcenter/splat_commandcenter.m3",
    "supply_depot": "mods/liberty.sc2mod/base.sc2assets/assets/splats/splat_supplydepot/splat_supplydepot.m3",
    "barracks": "mods/liberty.sc2mod/base.sc2assets/assets/splats/splat_barracks/splat_barracks.m3",
    "refinery": "mods/liberty.sc2mod/base.sc2assets/assets/splats/splat_refinery/splat_refinery.m3",
    "bunker": "mods/liberty.sc2mod/base.sc2assets/assets/splats/splat_bunker/splat_bunker.m3",
    "engineering_bay": "mods/liberty.sc2mod/base.sc2assets/assets/splats/splat_engineeringbay/splat_engineeringbay.m3",
    "missile_turret": "mods/liberty.sc2mod/base.sc2assets/assets/splats/splat_missileturret/splat_missileturret.m3",
    "sensor_tower": "mods/liberty.sc2mod/base.sc2assets/assets/splats/splat_sensortower/splat_sensortower.m3",
    "ghost_academy": "mods/liberty.sc2mod/base.sc2assets/assets/splats/splat_shadowops/splat_shadowops.m3",
    "factory": "mods/liberty.sc2mod/base.sc2assets/assets/splats/splat_factory/splat_factory.m3",
    "armory": "mods/liberty.sc2mod/base.sc2assets/assets/splats/splat_armory/splat_armory.m3",
    "starport": "mods/liberty.sc2mod/base.sc2assets/assets/splats/splat_starport/splat_starport.m3",
    "fusion_core": "mods/liberty.sc2mod/base.sc2assets/assets/splats/splat_fusioncore/splat_fusioncore.m3",
    "tech_lab": "mods/liberty.sc2mod/base.sc2assets/assets/splats/splat_techlab/splat_techlab.m3",
    "reactor": "mods/liberty.sc2mod/base.sc2assets/assets/splats/splat_reactor/splat_reactor.m3",
    # Protoss
    "nexus": "mods/liberty.sc2mod/base.sc2assets/assets/splats/splat_nexus/splat_nexus.m3",
    "pylon": "mods/liberty.sc2mod/base.sc2assets/assets/splats/splat_pylon/splat_pylon.m3",
    "gateway": "mods/liberty.sc2mod/base.sc2assets/assets/splats/splat_gateway/splat_gateway.m3",
    "assimilator": "mods/liberty.sc2mod/base.sc2assets/assets/splats/splat_assimilator/splat_assimilator.m3",
    "forge": "mods/liberty.sc2mod/base.sc2assets/assets/splats/splat_forge/splat_forge.m3",
    "cybernetics_core": "mods/liberty.sc2mod/base.sc2assets/assets/splats/splat_cyberneticscore/splat_cyberneticscore.m3",
    "photon_cannon": "mods/liberty.sc2mod/base.sc2assets/assets/splats/splat_photoncannon/splat_photoncannon.m3",
    "robotics_facility": "mods/liberty.sc2mod/base.sc2assets/assets/splats/splat_roboticsfacility/splat_roboticsfacility.m3",
    "robotics_bay": "mods/liberty.sc2mod/base.sc2assets/assets/splats/splat_roboticssupportbay/splat_roboticssupportbay.m3",
    "stargate": "mods/liberty.sc2mod/base.sc2assets/assets/splats/splat_stargate/splat_stargate.m3",
    "twilight_council": "mods/liberty.sc2mod/base.sc2assets/assets/splats/splat_twilightcouncil/splat_twilightcouncil.m3",
    "templar_archive": "mods/liberty.sc2mod/base.sc2assets/assets/splats/splat_templararchives/splat_templararchives.m3",
    "dark_shrine": "mods/liberty.sc2mod/base.sc2assets/assets/splats/splat_darkobelisk/splat_darkobelisk.m3",
    "fleet_beacon": "mods/liberty.sc2mod/base.sc2assets/assets/splats/splat_fleetbeacon/splat_fleetbeacon.m3",
}

# Map engine `kind` -> `(splat_key, glb_stem_for_silhouette, race)`
KIND_TO_SPLAT: dict[str, tuple[str, str, str]] = {
    # Terran
    "sc2_command_center": ("command_center", "command_center", "terran"),
    "sc2_orbital_command": ("command_center", "command_center", "terran"),
    "sc2_planetary_fortress": ("command_center", "planetary_fortress", "terran"),
    "sc2_supply_depot": ("supply_depot", "supply_depot", "terran"),
    "sc2_supply_depot_lowered": ("supply_depot", "supply_depot", "terran"),
    "sc2_barracks": ("barracks", "barracks", "terran"),
    "sc2_refinery": ("refinery", "refinery", "terran"),
    "sc2_bunker": ("bunker", "bunker", "terran"),
    "sc2_engineering_bay": ("engineering_bay", "engineering_bay", "terran"),
    "sc2_missile_turret": ("missile_turret", "missile_turret", "terran"),
    "sc2_auto_turret": ("missile_turret", "auto_turret", "terran"),
    "sc2_sensor_tower": ("sensor_tower", "sensor_tower", "terran"),
    "sc2_ghost_academy": ("ghost_academy", "ghost_academy", "terran"),
    "sc2_factory": ("factory", "factory", "terran"),
    "sc2_armory": ("armory", "armory", "terran"),
    "sc2_starport": ("starport", "starport", "terran"),
    "sc2_fusion_core": ("fusion_core", "fusion_core", "terran"),
    "sc2_tech_lab": ("tech_lab", "tech_lab", "terran"),
    "sc2_reactor": ("reactor", "reactor", "terran"),
    # Protoss
    "sc2_nexus": ("nexus", "nexus", "protoss"),
    "sc2_pylon": ("pylon", "pylon", "protoss"),
    "sc2_gateway": ("gateway", "gateway", "protoss"),
    "sc2_warpgate": ("gateway", "gateway", "protoss"),
    "sc2_assimilator": ("assimilator", "assimilator", "protoss"),
    "sc2_forge": ("forge", "forge", "protoss"),
    "sc2_cybernetics_core": ("cybernetics_core", "cybernetics_core", "protoss"),
    "sc2_photon_cannon": ("photon_cannon", "photon_cannon", "protoss"),
    "sc2_robotics_facility": ("robotics_facility", "robotics_facility", "protoss"),
    "sc2_robotics_bay": ("robotics_bay", "robotics_bay", "protoss"),
    "sc2_stargate": ("stargate", "stargate", "protoss"),
    "sc2_twilight_council": ("twilight_council", "twilight_council", "protoss"),
    "sc2_templar_archive": ("templar_archive", "templar_archive", "protoss"),
    "sc2_dark_shrine": ("dark_shrine", "dark_shrine", "protoss"),
    "sc2_fleet_beacon": ("fleet_beacon", "fleet_beacon", "protoss"),
    # Zerg
    "sc2_hatchery": ("hatchery", "hatchery", "zerg"),
    "sc2_lair": ("lair", "hatchery", "zerg"),
    "sc2_hive": ("hive", "hatchery", "zerg"),
    "sc2_spawning_pool": ("spawning_pool", "spawning_pool", "zerg"),
    "sc2_extractor": ("extractor", "extractor", "zerg"),
    "sc2_evolution_chamber": ("evolution_chamber", "evolution_chamber", "zerg"),
    "sc2_roach_warren": ("roach_warren", "roach_warren", "zerg"),
    "sc2_baneling_nest": ("baneling_nest", "baneling_nest", "zerg"),
    "sc2_spine_crawler": ("spine_crawler", "spine_crawler", "zerg"),
    "sc2_spore_crawler": ("spore_crawler", "spore_crawler", "zerg"),
    "sc2_hydralisk_den": ("hydralisk_den", "hydralisk_den", "zerg"),
    "sc2_spire": ("spire", "spire", "zerg"),
    "sc2_greater_spire": ("spire", "spire", "zerg"),
    "sc2_infestation_pit": ("infestation_pit", "infestation_pit", "zerg"),
    "sc2_ultralisk_cavern": ("ultralisk_cavern", "ultralisk_cavern", "zerg"),
    "sc2_lurker_den": ("lurker_den", "lurker_den", "zerg"),
    "sc2_nydus_network": ("nydus_network", "nydus_network", "zerg"),
    "sc2_creep_tumor": ("creep_tumor", "creep_tumor", "zerg"),
    # Neutral Resource Volcano Base
    "sc2_geyser": ("vespene_geyser", "vespene_geyser", "geyser"),
}

OUT_SIZE = 256


def _val(v: Any) -> float:
    iv = getattr(v, "initValue", v)
    return float(iv) if iv is not None else 0.0


def _read_channel(rgba: np.ndarray, chan: int) -> np.ndarray:
    if chan == 2:
        return rgba[:, :, 3]
    if chan == 3:
        return rgba[:, :, 0]
    if chan == 4:
        return rgba[:, :, 1]
    if chan == 5:
        return rgba[:, :, 2]
    return np.max(rgba[:, :, :3], axis=2)


def _border_fade_mask(size: int, margin_frac: float = 0.09) -> np.ndarray:
    """Smoothly forces alpha -> 0 near the 4 UV edges so no square quad border can ever appear."""
    u = np.linspace(0.0, 1.0, size, dtype=np.float32)
    edge_1d = np.clip(np.minimum(u, 1.0 - u) / margin_frac, 0.0, 1.0)
    edge_1d = edge_1d * edge_1d * (3.0 - 2.0 * edge_1d)
    return edge_1d[:, None] * edge_1d[None, :]


def _blur_mask(mask: np.ndarray, radius_px: float) -> np.ndarray:
    im = Image.fromarray(np.clip(np.rint(mask * 255.0), 0, 255).astype(np.uint8), mode="L")
    im = im.filter(ImageFilter.GaussianBlur(radius=radius_px))
    return np.array(im, dtype=np.float32) / 255.0


def _rasterize_glb_ground_silhouette(
    glb_path: Path, size: int = OUT_SIZE, splat_key: str = ""
) -> tuple[np.ndarray, float, float]:
    """Rasterizes low-elevation (`Y < 0.55`) triangles of a building GLB into a 2D contact mask + (widthM3, depthM3)."""
    if not glb_path.exists():
        yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
        r = np.hypot((xx - size * 0.5) / (size * 0.34), (yy - size * 0.5) / (size * 0.34))
        return np.clip(1.0 - r, 0.0, 1.0), 3.0, 3.0

    raw = glb_path.read_bytes()
    jlen = struct.unpack_from("<I", raw, 12)[0]
    g = json.loads(raw[20 : 20 + jlen])
    bin_chunk = raw[20 + jlen + 8 :]

    verts_list, tris_list = [], []
    v_off = 0
    for mesh in g.get("meshes", []):
        for prim in mesh.get("primitives", []):
            mat_idx = prim.get("material", -1)
            mat = g["materials"][mat_idx] if 0 <= mat_idx < len(g.get("materials", [])) else {}
            mname = mat.get("name", "")
            if mat.get("alphaMode", "OPAQUE") != "OPAQUE" or mname.startswith("Material_") or mname.lower().startswith("splat_"):
                continue
            tex_name = ""
            pbr_info = mat.get("pbrMetallicRoughness", {})
            if "baseColorTexture" in pbr_info:
                ti = pbr_info["baseColorTexture"].get("index", -1)
                if 0 <= ti < len(g.get("textures", [])):
                    si = g["textures"][ti].get("source", -1)
                    if 0 <= si < len(g.get("images", [])):
                        tex_name = (g["images"][si].get("name") or "").lower()
            # Exclude stray clan decal quads and unmorphed Lair/Hive upgrade buttresses from Tier-1 Hatchery splat
            if "decal_" in tex_name:
                continue
            if splat_key in ("hatchery", "lair") and "hatchery_upgrade" in tex_name:
                continue
            if "POSITION" not in prim.get("attributes", {}) or "indices" not in prim:
                continue
            acc = g["accessors"][prim["attributes"]["POSITION"]]
            bv = g["bufferViews"][acc["bufferView"]]
            stride = bv.get("byteStride", 12)
            base = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
            buf = np.frombuffer(bin_chunk, dtype=np.uint8, count=acc["count"] * stride, offset=base).reshape(acc["count"], stride)
            pts = np.frombuffer(buf[:, :12].tobytes(), dtype=np.float32).reshape(-1, 3).copy()
            if splat_key == "hatchery":
                # Hatchery `Stand` retracts unmorphed outer claw tips inward relative to bind pose
                rad_xz = np.hypot(pts[:, 0], pts[:, 2])
                over = rad_xz > 2.42
                if np.any(over):
                    scale_r = (2.42 + (rad_xz[over] - 2.42) * 0.15) / np.maximum(rad_xz[over], 1e-4)
                    pts[over, 0] *= scale_r
                    pts[over, 2] *= scale_r

            iacc = g["accessors"][prim["indices"]]
            ibv = g["bufferViews"][iacc["bufferView"]]
            idt = np.uint16 if iacc["componentType"] == 5123 else (np.uint32 if iacc["componentType"] == 5125 else np.uint8)
            idx = np.frombuffer(
                bin_chunk, dtype=idt, count=iacc["count"], offset=ibv.get("byteOffset", 0) + iacc.get("byteOffset", 0)
            ).reshape(-1, 3)
            verts_list.append(pts)
            tris_list.append(idx.astype(np.int32) + v_off)
            v_off += len(pts)

    if not verts_list:
        yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
        r = np.hypot((xx - size * 0.5) / (size * 0.34), (yy - size * 0.5) / (size * 0.34))
        return np.clip(1.0 - r, 0.0, 1.0), 3.0, 3.0

    pts = np.concatenate(verts_list, axis=0)
    tris = np.concatenate(tris_list, axis=0)

    low_pts = pts[pts[:, 1] < 0.65]
    ref_pts = low_pts if len(low_pts) >= 12 else pts
    max_ax = max(0.75, float(np.max(np.abs(ref_pts[:, 0]))))
    max_az = max(0.75, float(np.max(np.abs(ref_pts[:, 2]))))
    # Leave 24% outer margin for soft AO & organic tendril transition feathering
    half_ext = max(max_ax, max_az) * 1.28

    im = Image.new("L", (size, size), 0)
    dr = ImageDraw.Draw(im)
    tri_min_y = pts[tris, 1].min(axis=1)
    if splat_key == "vespene_geyser":
        y_cut = 0.26 if np.count_nonzero(tri_min_y < 0.26) >= 8 else 0.55
    else:
        y_cut = 0.55 if np.count_nonzero(tri_min_y < 0.55) >= 8 else float(np.percentile(tri_min_y, 35))

    for ti in np.where(tri_min_y <= y_cut)[0]:
        i0, i1, i2 = tris[ti]
        poly = []
        for vi in (i0, i1, i2):
            u = (pts[vi, 0] / (2.0 * half_ext) + 0.5) * (size - 1)
            v = (pts[vi, 2] / (2.0 * half_ext) + 0.5) * (size - 1)
            poly.append((float(u), float(v)))
        dr.polygon(poly, fill=255)

    sil = np.array(im, dtype=np.float32) / 255.0
    return sil, round(half_ext * 2.0, 3), round(half_ext * 2.0, 3)


def main() -> None:
    SPLAT_OUT_DIR.mkdir(parents=True, exist_ok=True)
    PACK_TS_OUT.parent.mkdir(parents=True, exist_ok=True)

    resolver = m3_to_glb.CascAssetResolver()

    # 1. Batch-extract all official splat M3s + GooSplat organic textures
    needed_m3 = sorted(set(OFFICIAL_SPLAT_M3.values()))
    goo1_cp = resolver.resolve_texture_casc("Goosplat_1.dds")
    goo2_cp = resolver.resolve_texture_casc("Goosplat_2brown.dds")
    decal_t_cp = resolver.resolve_texture_casc("Decal_Terran_0001_01.dds")
    decal_p_cp = resolver.resolve_texture_casc("Decal_Protoss_0000_01.dds")
    extracted_m3 = resolver.ensure_extracted(needed_m3 + [c for c in (goo1_cp, goo2_cp, decal_t_cp, decal_p_cp) if c])

    # Inspect all official splat M3s to collect their referenced DDS textures
    splat_m3_parsed: dict[str, tuple[float, float, str | None, int, str | None, int]] = {}
    needed_dds: set[str] = set()
    for skey, m3_cp in OFFICIAL_SPLAT_M3.items():
        if m3_cp not in extracted_m3:
            continue
        model = m3.loadModel(str(extracted_m3[m3_cp]))
        prjs = getattr(model, "projections", []) or []
        if not prjs:
            continue
        pr = prjs[0]
        mref = model.materialReferences[pr.materialReferenceIndex]
        smat = model.standardMaterials[mref.materialIndex] if mref.materialType == 1 else None
        if smat is None:
            continue
        w_m3 = abs(_val(pr.boxRightXOffset) - _val(pr.boxLeftXOffset))
        d_m3 = abs(_val(pr.boxBackYOffset) - _val(pr.boxFrontYOffset))
        diff_lay = m3_to_glb.layer_first(smat, "diffuseLayer")
        amask_lay = m3_to_glb.layer_first(smat, "alphaMaskLayer")
        emis_lay = m3_to_glb.layer_first(smat, "emissiveLayer")

        diff_cp = resolver.resolve_texture_casc(diff_lay.imagePath) if diff_lay else None
        mask_lay = amask_lay or emis_lay or diff_lay
        mask_cp = resolver.resolve_texture_casc(mask_lay.imagePath) if mask_lay else None
        if diff_cp:
            needed_dds.add(diff_cp)
        if mask_cp:
            needed_dds.add(mask_cp)
        splat_m3_parsed[skey] = (
            round(w_m3, 3),
            round(d_m3, 3),
            diff_cp,
            int(diff_lay.colorChannelSetting) if diff_lay else 0,
            mask_cp,
            int(mask_lay.colorChannelSetting) if mask_lay else 2,
        )

    extracted_dds = resolver.ensure_extracted(sorted(needed_dds))
    extracted_dds.update(extracted_m3)

    goo_tex = np.ones((OUT_SIZE, OUT_SIZE), dtype=np.float32) * 0.5
    if goo2_cp and goo2_cp in extracted_dds:
        gim = Image.open(extracted_dds[goo2_cp]).convert("RGBA").resize((OUT_SIZE, OUT_SIZE), Image.Resampling.LANCZOS)
        goo_tex = np.array(gim, dtype=np.float32)[:, :, 3] / 255.0

    # Deterministic fine soil/soot grain for subtle micro-breakup on the outer feather skirt
    rng = np.random.default_rng(20261218)
    grain_raw = rng.uniform(0.0, 1.0, (OUT_SIZE, OUT_SIZE)).astype(np.float32)
    grain = _blur_mask(grain_raw, 1.6)
    border_fade = _border_fade_mask(OUT_SIZE, 0.085)

    # 2. Generate each unique splat PNG + record dimensions
    unique_splats: dict[str, tuple[float, float]] = {}  # skey -> (widthWorld, depthWorld)
    seen_keys: dict[str, tuple[str, str]] = {}
    for _kind, (skey, glb_stem, race) in sorted(KIND_TO_SPLAT.items()):
        seen_keys.setdefault(skey, (glb_stem, race))

    SC2_SCALE = 32.0

    for skey, (glb_stem, race) in sorted(seen_keys.items()):
        if skey in splat_m3_parsed:
            w_m3, d_m3, diff_cp, _diff_ch, mask_cp, mask_ch = splat_m3_parsed[skey]
            # Pad projection box slightly (+10%) so our soft outer transition halo never clips at UV border
            pad_factor = 1.10
            if mask_cp and mask_cp in extracted_dds:
                m_im = Image.open(extracted_dds[mask_cp]).convert("RGBA")
                m_arr = np.array(m_im, dtype=np.float32) / 255.0
                raw_mask = _read_channel(m_arr, mask_ch)
            else:
                raw_mask = np.zeros((OUT_SIZE, OUT_SIZE), dtype=np.float32)

            # Resize raw_mask into padded canvas so outer blur halo has breathing room
            inner_px = int(round(OUT_SIZE / pad_factor))
            off_px = (OUT_SIZE - inner_px) // 2
            canvas_mask = np.zeros((OUT_SIZE, OUT_SIZE), dtype=np.float32)
            resized_inner = np.array(
                Image.fromarray(np.clip(np.rint(raw_mask * 255.0), 0, 255).astype(np.uint8), mode="L").resize(
                    (inner_px, inner_px), Image.Resampling.LANCZOS
                ),
                dtype=np.float32,
            ) / 255.0
            canvas_mask[off_px : off_px + inner_px, off_px : off_px + inner_px] = resized_inner

            # Two-zone transition:
            #   - Core official SC2 contact AO & thruster scorch starbursts (`canvas_mask`)
            #   - Soft ambient dust/umbra halo (`halo_mid` + `halo_wide`) modulated by subtle soil grain
            tight = _blur_mask(canvas_mask, 1.3)
            halo_mid = _blur_mask(canvas_mask, 6.5)
            halo_wide = _blur_mask(canvas_mask, 15.0)
            grain_mod = 0.84 + 0.30 * grain

            if skey == "pylon":
                # Pylon splat in SC2 is a small base contact ring; supplement with GLB base silhouette AO
                sil, sw, sd = _rasterize_glb_ground_silhouette(MODEL_DIR / f"{glb_stem}.glb", OUT_SIZE)
                w_m3 = max(w_m3, sw)
                d_m3 = max(d_m3, sd)
                pad_factor = 1.0
                tight = np.maximum(tight * 0.65, _blur_mask(sil, 2.2))
                halo_mid = _blur_mask(tight, 7.0)
                halo_wide = _blur_mask(tight, 15.0)

            alpha = np.clip(tight * 0.56 + halo_mid * 0.24 * grain_mod + halo_wide * 0.13 * grain_mod, 0.0, 0.74)
            alpha *= border_fade

            rgb = np.zeros((OUT_SIZE, OUT_SIZE, 3), dtype=np.float32)
            if race == "protoss":
                # Cool dark slate contact AO transitioning to subtle warm-neutral ground dust
                fringe = np.clip(halo_wide - tight * 0.7, 0.0, 1.0)
                rgb[:, :, 0] = (13.0 + 18.0 * fringe) / 255.0
                rgb[:, :, 1] = (18.0 + 18.0 * fringe) / 255.0
                rgb[:, :, 2] = (26.0 + 15.0 * fringe) / 255.0
            else:
                # Terran: deep charcoal contact AO under feet + warm industrial soot/scorch outer skirt
                fringe = np.clip(halo_wide - tight * 0.65, 0.0, 1.0)
                if diff_cp and diff_cp in extracted_dds:
                    d_im = Image.open(extracted_dds[diff_cp]).convert("RGBA").resize((inner_px, inner_px), Image.Resampling.LANCZOS)
                    d_inner = np.array(d_im, dtype=np.float32)[:, :, :3] / 255.0
                    rgb[off_px : off_px + inner_px, off_px : off_px + inner_px] = d_inner * 0.45
                rgb[:, :, 0] = np.maximum(rgb[:, :, 0], (14.0 + 24.0 * fringe) / 255.0)
                rgb[:, :, 1] = np.maximum(rgb[:, :, 1], (17.0 + 20.0 * fringe) / 255.0)
                rgb[:, :, 2] = np.maximum(rgb[:, :, 2], (21.0 + 16.0 * fringe) / 255.0)

            w_world = round(w_m3 * pad_factor * SC2_SCALE, 2)
            d_world = round(d_m3 * pad_factor * SC2_SCALE, 2)
        else:
            # Zerg structures & Vespene Geyser: exact 3D ground-contact silhouette + CASC GooSplat organic fringe
            sil, w_m3, d_m3 = _rasterize_glb_ground_silhouette(MODEL_DIR / f"{glb_stem}.glb", OUT_SIZE, splat_key=skey)
            tight = _blur_mask(sil, 1.9)
            halo_mid = _blur_mask(sil, 5.5)
            halo_wide = _blur_mask(sil, 11.5)
            organic_fringe = 0.58 + 0.58 * goo_tex * (0.78 + 0.40 * grain)

            if race == "geyser":
                seam = _blur_mask(sil, 1.2)
                tight_g = _blur_mask(sil, 2.8)
                halo_mid_g = _blur_mask(sil, 6.6)
                halo_wide_g = _blur_mask(sil, 13.5)
                alpha = np.clip(
                    seam * 0.68
                    + tight_g * 0.26
                    + halo_mid_g * 0.20 * organic_fringe
                    + halo_wide_g * 0.10 * organic_fringe,
                    0.0,
                    0.88,
                )
                alpha *= border_fade
                fringe = np.clip(halo_wide_g - seam * 0.78, 0.0, 1.0)
                rgb = np.zeros((OUT_SIZE, OUT_SIZE, 3), dtype=np.float32)
                # Deep black building-grade contact-occlusion seam transitioning to dark volcanic soot umbra
                rgb[:, :, 0] = (6.0 + 13.0 * fringe) / 255.0
                rgb[:, :, 1] = (7.0 + 12.0 * fringe) / 255.0
                rgb[:, :, 2] = (9.0 + 11.0 * fringe) / 255.0
            else:
                alpha = np.clip(
                    tight * 0.44 + halo_mid * 0.19 * organic_fringe + halo_wide * 0.09 * organic_fringe,
                    0.0,
                    0.56,
                )
                alpha *= border_fade
                fringe = np.clip(halo_wide - tight * 0.65, 0.0, 1.0)
                rgb = np.zeros((OUT_SIZE, OUT_SIZE, 3), dtype=np.float32)
                # Zerg dark organic maroon-creep contact shadow (hugs true base without grey blotches)
                rgb[:, :, 0] = (28.0 + 18.0 * fringe) / 255.0
                rgb[:, :, 1] = (14.0 + 12.0 * fringe) / 255.0
                rgb[:, :, 2] = (22.0 + 16.0 * fringe) / 255.0

            w_world = round(w_m3 * SC2_SCALE, 2)
            d_world = round(d_m3 * SC2_SCALE, 2)

        out_rgba = np.empty((OUT_SIZE, OUT_SIZE, 4), dtype=np.uint8)
        out_rgba[:, :, :3] = np.clip(np.rint(rgb * 255.0), 0, 255).astype(np.uint8)
        out_rgba[:, :, 3] = np.clip(np.rint(alpha * 255.0), 0, 255).astype(np.uint8)
        out_png = SPLAT_OUT_DIR / f"{skey}.png"
        Image.fromarray(out_rgba, mode="RGBA").save(out_png, format="PNG", compress_level=6)
        unique_splats[skey] = (w_world, d_world)

    # 2b. Export clean ClampToEdge 256x256 UV1 hull stencil decals (Terran Dominion eagle & Protoss Khalai sigil)
    for d_label, d_cp in (("decal_terran", decal_t_cp), ("decal_protoss", decal_p_cp)):
        if d_cp and d_cp in extracted_dds:
            d_arr = np.array(
                Image.open(extracted_dds[d_cp]).convert("RGBA").resize((OUT_SIZE, OUT_SIZE), Image.Resampling.LANCZOS),
                dtype=np.uint8,
            )
        else:
            d_arr = np.zeros((OUT_SIZE, OUT_SIZE, 4), dtype=np.uint8)
        # Force 2px transparent outer border so ClampToEdgeWrapping never leaks outside UV1 [0, 1]
        d_arr[:2, :, :] = 0
        d_arr[-2:, :, :] = 0
        d_arr[:, :2, :] = 0
        d_arr[:, -2:, :] = 0
        Image.fromarray(d_arr, mode="RGBA").save(SPLAT_OUT_DIR / f"{d_label}.png", format="PNG", compress_level=6)

    # 3. Write lazy pack `src/presentation/sc2/packs/building-splats.ts`
    lines = [
        "// PLACEHOLDER_SC2: Generated 3-Race building ground-contact transition splat pack + UV1 hull stencil decals",
        "import decal_terran from '../../../../assets/placeholder-sc2/terran/splats/decal_terran.png'",
        "import decal_protoss from '../../../../assets/placeholder-sc2/terran/splats/decal_protoss.png'",
    ]
    sorted_skeys = sorted(unique_splats.keys())
    for idx, skey in enumerate(sorted_skeys):
        lines.append(f"import splat_{idx} from '../../../../assets/placeholder-sc2/terran/splats/{skey}.png'")

    lines.append("\nexport const SC2_HULL_DECALS = {terran: decal_terran, protoss: decal_protoss} as const\n")
    lines.append("export interface Sc2BuildingSplatEntry {")
    lines.append("  readonly tex: string")
    lines.append("  readonly w: number")
    lines.append("  readonly d: number")
    lines.append("}\n")

    skey_to_var = {skey: f"splat_{idx}" for idx, skey in enumerate(sorted_skeys)}
    lines.append("export const SC2_BUILDING_SPLATS: Record<string, Sc2BuildingSplatEntry> = {")
    for kind, (skey, _gstem, _race) in sorted(KIND_TO_SPLAT.items()):
        if skey not in unique_splats:
            continue
        w_w, d_w = unique_splats[skey]
        lines.append(f"  {json.dumps(kind)}: {{tex: {skey_to_var[skey]}, w: {w_w}, d: {d_w}}},")
    lines.append("}\n")
    lines.append("export default SC2_BUILDING_SPLATS\n")

    PACK_TS_OUT.write_text("\n".join(lines), encoding="utf-8")
    total_kb = sum(p.stat().st_size for p in SPLAT_OUT_DIR.glob("*.png")) / 1024.0
    print(f"[Building Splats] Generated {len(unique_splats)} unique PNGs ({total_kb:.1f} KB total) covering {len(KIND_TO_SPLAT)} building kinds -> {PACK_TS_OUT}")


if __name__ == "__main__":
    main()
