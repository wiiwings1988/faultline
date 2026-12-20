#!/usr/bin/env python3
"""PLACEHOLDER_SC2: Offline converter for StarCraft II (3.1.4 LotV) Terran 3D GLBs, UI icons/wireframes,
and Mandarin/English dual-language voice packs into lazy-loadable runtime modules.

All generated assets and modules carry PLACEHOLDER_SC2 markers for clean retirement.
"""

from __future__ import annotations

import concurrent.futures
import io
import json
import os
import re
import shutil
import struct
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
REF_DIR = ROOT / "参考"
SC2_DIR = REF_DIR / "sc2-placeholder"
CASC_DIR = REF_DIR / "sc2-casc"
CASC_TOOL = REF_DIR / "tools/casc_tool"

sys.path.insert(0, str(REF_DIR / "tools"))
import m3_to_glb  # type: ignore  # noqa: E402

ASSET_ROOT = ROOT / "assets/placeholder-sc2/terran"
MODEL_OUT = ASSET_ROOT / "models"
ICON_OUT = ASSET_ROOT / "icons"
WF_OUT = ASSET_ROOT / "wireframes"
VOICE_OUT = ASSET_ROOT / "voices"
PACK_SRC_OUT = ROOT / "src/presentation/sc2/packs"
SC2_PRES_OUT = ROOT / "src/presentation/sc2"


# --- 1. Customize M3 -> GLB textures for compact size + dynamic RGBA team-color mask ---

def _resize_max(img: Image.Image, max_side: int) -> Image.Image:
    w, h = img.size
    if max(w, h) <= max_side:
        return img
    scale = max_side / float(max(w, h))
    nw = max(1, int(round(w * scale)))
    nh = max(1, int(round(h * scale)))
    return img.resize((nw, nh), Image.Resampling.BILINEAR)


def _png_bytes(arr_uint8: np.ndarray, mode: str, max_side: int) -> bytes:
    img = Image.fromarray(arr_uint8, mode=mode)
    img = _resize_max(img, max_side)
    buf = io.BytesIO()
    img.save(buf, format="PNG", compress_level=6)
    return buf.getvalue()


def _custom_base_color_png(
    diff_path: Path,
    alpha_mask_path: Path | None,
    diff_chan_setting: int,
    alpha_chan_setting: int,
    blend_mode: int,
    cutout_thresh: int,
    team_color_rgb: np.ndarray | None,
    exposure: float,
) -> tuple[bytes, str, float | None]:
    rgba = np.array(_resize_max(Image.open(diff_path).convert("RGBA"), 512), dtype=np.float32) / 255.0
    rgb = rgba[:, :, :3] * exposure
    raw_a = rgba[:, :, 3]

    # Preserve inverse team-color mask in alpha channel of OPAQUE materials (0=full team color, 1=base armor)
    is_team_color_alpha = (
        (diff_chan_setting == 1) and (blend_mode == 0) and (cutout_thresh == 0) and (alpha_mask_path is None)
    )
    if is_team_color_alpha:
        out_a = raw_a
        alpha_mode, cutoff = "OPAQUE", None
    elif blend_mode == 0 and cutout_thresh == 0:
        out_a = np.ones_like(raw_a)
        alpha_mode, cutoff = "OPAQUE", None
    else:
        if alpha_mask_path is not None and alpha_mask_path.exists():
            am_img = Image.open(alpha_mask_path).convert("RGBA").resize(
                (rgb.shape[1], rgb.shape[0]), Image.Resampling.BILINEAR
            )
            am = np.array(am_img, dtype=np.float32) / 255.0
            out_a = am[:, :, 3] if alpha_chan_setting == 2 else np.max(am[:, :, :3], axis=2)
        elif blend_mode in (2, 3):
            out_a = np.clip(np.max(rgb, axis=2), 0.0, 1.0)
        else:
            out_a = raw_a

        if cutout_thresh > 0 and blend_mode == 0:
            alpha_mode, cutoff = "MASK", round(max(0.05, min(0.95, cutout_thresh / 255.0)), 4)
        else:
            alpha_mode, cutoff = "BLEND", None

    out = np.empty((rgb.shape[0], rgb.shape[1], 4), dtype=np.uint8)
    out[:, :, :3] = np.clip(np.rint(rgb * 255.0), 0, 255).astype(np.uint8)
    out[:, :, 3] = np.clip(np.rint(out_a * 255.0), 0, 255).astype(np.uint8)
    return _png_bytes(out, "RGBA", 512), alpha_mode, cutoff


def _custom_normal_png(norm_path: Path) -> bytes:
    rgba = np.array(_resize_max(Image.open(norm_path).convert("RGBA"), 256), dtype=np.float32) / 255.0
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
    return _png_bytes(out, "RGB", 256)


def _custom_mr_png(spec_path: Path) -> bytes:
    rgba = np.array(_resize_max(Image.open(spec_path).convert("RGBA"), 256), dtype=np.float32) / 255.0
    spec_lum = np.mean(rgba[:, :, :3], axis=2)
    rough = np.clip(0.88 - spec_lum * 0.62, 0.20, 0.92)
    metal = np.clip(spec_lum * 0.40, 0.0, 0.45)
    out = np.empty((rgba.shape[0], rgba.shape[1], 3), dtype=np.uint8)
    out[:, :, 0] = 255
    out[:, :, 1] = np.clip(np.rint(rough * 255.0), 0, 255).astype(np.uint8)
    out[:, :, 2] = np.clip(np.rint(metal * 255.0), 0, 255).astype(np.uint8)
    return _png_bytes(out, "RGB", 256)


def _custom_emissive_png(emis_path: Path) -> bytes:
    rgba = np.array(_resize_max(Image.open(emis_path).convert("RGBA"), 256), dtype=np.float32) / 255.0
    rgb = np.clip(np.rint(rgba[:, :, :3] * 255.0), 0, 255).astype(np.uint8)
    return _png_bytes(rgb, "RGB", 256)


m3_to_glb.build_base_color_png = _custom_base_color_png
m3_to_glb.build_normal_png = _custom_normal_png
m3_to_glb.build_metallic_roughness_png = _custom_mr_png
m3_to_glb.build_emissive_png = _custom_emissive_png


# --- 2. Target manifests ---

MODEL_TARGETS: list[tuple[str, str]] = [
    # Playable Terran Units & Morphs & Summons
    ("scv", "SCV"),
    ("mule", "MULE"),
    ("marine", "Marine"),
    ("firebat", "campaigns/liberty.sc2campaign/base.sc2assets/assets/units/terran/firebat/firebat.m3"),
    ("marauder", "Marauder"),
    ("reaper", "Reaper"),
    ("ghost", "Ghost"),
    ("hellion", "Hellion"),
    ("hellbat", "HellionTank"),
    ("widow_mine", "WidowMine"),
    ("siege_tank", "SiegeTank"),
    ("siege_tank_sieged", "SiegeTankSieged"),
    ("cyclone", "Cyclone"),
    ("thor", "Thor"),
    ("viking_fighter", "VikingFighter"),
    ("viking_assault", "VikingAssault"),
    ("medivac", "Medivac"),
    ("liberator", "Liberator"),
    ("liberator_ag", "LiberatorAG"),
    ("raven", "Raven"),
    ("auto_turret", "AutoTurret"),
    ("banshee", "Banshee"),
    ("battlecruiser", "Battlecruiser"),
    # Terran Structures & Morphs & Add-ons
    ("command_center", "CommandCenter"),
    ("orbital_command", "OrbitalCommand"),
    ("planetary_fortress", "PlanetaryFortress"),
    ("supply_depot", "SupplyDepot"),
    ("supply_depot_lowered", "SupplyDepotLowered"),
    ("refinery", "Refinery"),
    ("barracks", "Barracks"),
    ("engineering_bay", "EngineeringBay"),
    ("bunker", "Bunker"),
    ("missile_turret", "MissileTurret"),
    ("sensor_tower", "SensorTower"),
    ("ghost_academy", "GhostAcademy"),
    ("factory", "Factory"),
    ("armory", "Armory"),
    ("starport", "Starport"),
    ("fusion_core", "FusionCore"),
    ("tech_lab", "TechLab"),
    ("reactor", "Reactor"),
    # Resources
    ("mineral_field", "mods/swarm.sc2mod/base.sc2assets/assets/doodads/spacemineralcluster/spacemineralcluster_00.m3"),
    ("vespene_geyser", "VespeneGeyser"),
]

# Catalog ID mapping for unit icons & wireframes
UNIT_CATALOG_IDS: dict[str, str] = {
    "scv": "SCV",
    "mule": "MULE",
    "marine": "Marine",
    "marauder": "Marauder",
    "reaper": "Reaper",
    "ghost": "Ghost",
    "hellion": "Hellion",
    "hellbat": "HellionTank",
    "widow_mine": "WidowMine",
    "siege_tank": "SiegeTank",
    "siege_tank_sieged": "SiegeTankSieged",
    "cyclone": "Cyclone",
    "thor": "Thor",
    "viking_fighter": "VikingFighter",
    "viking_assault": "VikingAssault",
    "medivac": "Medivac",
    "liberator": "Liberator",
    "liberator_ag": "LiberatorAG",
    "raven": "Raven",
    "auto_turret": "AutoTurret",
    "banshee": "Banshee",
    "battlecruiser": "Battlecruiser",
    "command_center": "CommandCenter",
    "orbital_command": "OrbitalCommand",
    "planetary_fortress": "PlanetaryFortress",
    "supply_depot": "SupplyDepot",
    "supply_depot_lowered": "SupplyDepotLowered",
    "refinery": "Refinery",
    "barracks": "Barracks",
    "engineering_bay": "EngineeringBay",
    "bunker": "Bunker",
    "missile_turret": "MissileTurret",
    "sensor_tower": "SensorTower",
    "ghost_academy": "GhostAcademy",
    "factory": "Factory",
    "armory": "Armory",
    "starport": "Starport",
    "fusion_core": "FusionCore",
    "tech_lab": "TechLab",
    "reactor": "Reactor",
    "mineral_field": "MineralField",
    "vespene_geyser": "VespeneGeyser",
}

EXTRA_ICONS: dict[str, str] = {
    # Abilities & Modes
    "stimpack": "btn-ability-terran-stimpack-color.png",
    "combat_shield": "btn-techupgrade-terran-combatshield-color.png",
    "concussive_shells": "btn-ability-terran-punishergrenade-color.png",
    "siege_mode": "btn-unit-terran-siegetanksiegemode.png",
    "tank_mode": "btn-unit-terran-siegetank.png",
    "assault_mode": "btn-unit-terran-vikingassault.png",
    "fighter_mode": "btn-unit-terran-vikingfighter.png",
    "liberator_ag_mode": "btn-ability-terran-dreadnought-agmode.png",
    "liberator_aa_mode": "btn-ability-terran-dreadnought-aamode.png",
    "cloak": "btn-ability-terran-cloak-color.png",
    "decloak": "btn-ability-terran-decloak-color.png",
    "snipe": "btn-ability-terran-snipe-color.png",
    "emp": "btn-ability-terran-emp-color.png",
    "yamato": "btn-ability-terran-yamatogun-color.png",
    "tactical_jump": "btn-ability-terran-hercules-tacticaljump.png",
    "scanner_sweep": "btn-ability-terran-scannersweep-color.png",
    "extra_supplies": "btn-ability-terran-calldownextrasupplies-color.png",
    "liftoff": "btn-ability-terran-liftoff.png",
    "land": "btn-ability-terran-land.png",
    "heal": "btn-ability-terran-heal-color.png",
    "repair": "btn-ability-terran-repair.png",
    "load": "btn-ability-terran-load.png",
    "unload": "btn-ability-terran-unloadall.png",
    "activate_mine": "btn-ability-terran-activatemine.png",
    "deactivate_mine": "btn-ability-terran-deactivatemine.png",
    "lock_on": "btn-ability-terran-lockon.png",
    "salvage": "btn-ability-terran-salvage.png",
    "patrol": "btn-command-patrol.png",
    "move": "btn-command-move.png",
    "stop": "btn-command-stop.png",
    "hold": "btn-command-holdposition.png",
    "attack": "btn-command-attack.png",
    "cancel": "btn-command-cancel.png",
    "rally": "btn-ability-terran-setrallypoint.png",
    "gather": "btn-ability-terran-gather.png",
    # Upgrades
    "infantry_weapons_1": "btn-upgrade-terran-infantryweaponslevel1.png",
    "infantry_weapons_2": "btn-upgrade-terran-infantryweaponslevel2.png",
    "infantry_weapons_3": "btn-upgrade-terran-infantryweaponslevel3.png",
    "infantry_armor_1": "btn-upgrade-terran-infantryarmorlevel1.png",
    "infantry_armor_2": "btn-upgrade-terran-infantryarmorlevel2.png",
    "infantry_armor_3": "btn-upgrade-terran-infantryarmorlevel3.png",
    "vehicle_weapons_1": "btn-upgrade-terran-vehicleweaponslevel1.png",
    "vehicle_weapons_2": "btn-upgrade-terran-vehicleweaponslevel2.png",
    "vehicle_weapons_3": "btn-upgrade-terran-vehicleweaponslevel3.png",
    "vehicle_plating_1": "btn-upgrade-terran-vehicleplatinglevel1.png",
    "vehicle_plating_2": "btn-upgrade-terran-vehicleplatinglevel2.png",
    "vehicle_plating_3": "btn-upgrade-terran-vehicleplatinglevel3.png",
    "ship_weapons_1": "btn-upgrade-terran-shipweaponslevel1.png",
    "ship_weapons_2": "btn-upgrade-terran-shipweaponslevel2.png",
    "ship_weapons_3": "btn-upgrade-terran-shipweaponslevel3.png",
    "infernal_preigniter": "btn-upgrade-terran-infernalpreigniter.png",
    "hisec_autotracking": "btn-upgrade-terran-hisecautotracking.png",
    "building_armor": "btn-upgrade-terran-buildingarmor.png",
    "weapon_refit": "btn-upgrade-terran-weaponrefit.png",
}


def glb_height_and_anims(glb_path: Path) -> tuple[float, float, list[str]]:
    data = glb_path.read_bytes()
    jlen = struct.unpack_from("<I", data, 12)[0]
    g = json.loads(data[20 : 20 + jlen])
    boff = 28 + jlen
    min_y = 1e9
    max_y = -1e9
    for prim in g["meshes"][0]["primitives"]:
        acc = g["accessors"][prim["attributes"]["POSITION"]]
        bv = g["bufferViews"][acc["bufferView"]]
        arr = np.frombuffer(
            data,
            dtype=np.float32,
            count=acc["count"] * 3,
            offset=boff + bv.get("byteOffset", 0) + acc.get("byteOffset", 0),
        ).reshape(-1, 3)
        min_y = min(min_y, float(arr[:, 1].min()))
        max_y = max(max_y, float(arr[:, 1].max()))
    anims = [a["name"] for a in g.get("animations", [])]
    return round(min_y, 3), round(max_y, 3), anims


def save_resized_png(src: Path, dst: Path, size: int) -> None:
    dst.parent.mkdir(parents=True, exist_ok=True)
    img = Image.open(src).convert("RGBA")
    if max(img.size) > size:
        img = _resize_max(img, size)
    img.save(dst, format="PNG", compress_level=6)


def transcode_mp3(job: tuple[Path, Path]) -> int:
    src, dst = job
    dst.parent.mkdir(parents=True, exist_ok=True)
    if dst.exists() and dst.stat().st_size > 200:
        return dst.stat().st_size
    subprocess.run(
        [
            "ffmpeg",
            "-nostdin",
            "-hide_banner",
            "-loglevel",
            "error",
            "-y",
            "-i",
            str(src),
            "-af",
            "volume=-5dB",
            "-ac",
            "1",
            "-ar",
            "44100",
            "-c:a",
            "libmp3lame",
            "-b:a",
            "48k",
            str(dst),
        ],
        check=True,
    )
    return dst.stat().st_size


def write_voice_packs(voice_pack_clips):
    voice_manifest: dict[str, dict[str, str]] = {"zh": {}, "en": {}}
    for (lang, vkey), cues in sorted(voice_pack_clips.items()):
        lines = [f"// PLACEHOLDER_SC2: Lazy {lang} voice pack for {vkey}"]
        imports = []
        obj_lines = ["export default {"]
        idx = 0
        for cue, rels in cues.items():
            vars_for_cue = []
            for rel in rels:
                vname = f"c_{idx}"
                idx += 1
                imports.append(f"import {vname} from '{rel}'")
                vars_for_cue.append(vname)
            obj_lines.append(f"  {cue}: [{', '.join(vars_for_cue)}],")
        obj_lines.append("}")
        pack_file = PACK_SRC_OUT / f"voice-{lang}-{vkey}.ts"
        pack_file.write_text("\n".join(lines + imports + [""] + obj_lines) + "\n")
        voice_manifest[lang][vkey] = f"presentation/sc2/packs/voice-{lang}-{vkey}.js"

    return voice_manifest


# PLACEHOLDER_SC2: only the supplied Liberty campaign ground Medic. The
# general substring matcher would also pick up Neural Parasite and other
# characters stored alongside her in the shared reference folder.
MEDIC_CUES = {
    "ready": ("ready", 1), "select": ("what", 6), "move": ("yes", 6),
    "attack": ("attack", 7), "repeat": ("pissed", 13), "death": ("death", 6),
    "skillStart": ("heal", 2), "skillExhausted": ("energylow", 1),
    "hurt": ("help", 1), "enterBunker": ("entbunk", 1), "exitBunker": ("exitbunk", 1),
}


# Local PLACEHOLDER_SC2 source sets supplied with this project. "Help" is
# the unit's alert while alive. Evac is not a cancel cue for the custom push.
BUNKER_CUES = {"enterBunker": ("enterbunker", 1), "exitBunker": ("exitbunker", 1)}
FIELD_CUES = {
    "firebat": {**BUNKER_CUES, "hurt": ("help", 1)},
    "marine": {**BUNKER_CUES, "hurt": ("help", 1)},
    "scv": {"hurt": ("help", 3)},
}


def local_voice_clips(resolver, groups):
    result, requests = {}, {}
    for lang, locale in (("zh", "zhtw"), ("en", "enus")):
        for key, mapping in groups.items():
            if key in ("medic", "firebat"):
                base = (f"campaigns/liberty.sc2campaign/{locale}.sc2assets/localizeddata/"
                        "sounds/terranvo/campaignunits/")
            else:
                base = f"mods/liberty.sc2mod/{locale}.sc2assets/localizeddata/sounds/terranunitvo/"
            cues = result[lang, key] = {}
            for cue, (stem, count) in mapping.items():
                cues[cue] = []
                ext = "wav" if stem == "death" else "ogg"
                for n in range(count):
                    source = resolver.by_lower_path[f"{base}{key}/{key}_{stem}{n:02d}.{ext}"]
                    dst = VOICE_OUT / lang / key / f"{cue}-{n + 1:02d}.mp3"
                    requests[source] = dst
                    cues[cue].append("../../../../" + dst.relative_to(ROOT).as_posix())

    previous = m3_to_glb.CACHE_DIR
    with tempfile.TemporaryDirectory(prefix="terran-voice-") as folder:
        try:
            m3_to_glb.CACHE_DIR = Path(folder)
            inputs = resolver.ensure_extracted(list(requests))
            jobs = [(inputs[source], dst) for source, dst in requests.items()]
            with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
                size = sum(pool.map(transcode_mp3, jobs))
        finally:
            m3_to_glb.CACHE_DIR = previous
    print(f"[PLACEHOLDER_SC2] {', '.join(groups)} zhTW/enUS: {len(requests)} local clips, {size} bytes")
    return result


def medic_voice_clips(resolver):
    result = local_voice_clips(resolver, {"medic": MEDIC_CUES})
    for cues in result.values():
        cues["stop"] = cues["select"][:1]
        cues["hold"] = cues["select"][-1:]
    return result


def build_medic_voices():
    # Leave all unrelated entries (including placement and VFX) intact.
    entries = write_voice_packs(medic_voice_clips(m3_to_glb.CascAssetResolver()))
    path = SC2_PRES_OUT / "manifest.ts"
    text = path.read_text()
    start = text.index(" = ", text.index("export const SC2_VOICE_PACKS:")) + 3
    manifest, length = json.JSONDecoder().raw_decode(text[start:])
    for lang, packs in entries.items():
        manifest[lang].update(packs)
        manifest[lang] = dict(sorted(manifest[lang].items()))
    path.write_text(text[:start] + json.dumps(manifest, indent=2) + text[start + length:])


def main() -> None:
    MODEL_OUT.mkdir(parents=True, exist_ok=True)
    ICON_OUT.mkdir(parents=True, exist_ok=True)
    WF_OUT.mkdir(parents=True, exist_ok=True)
    VOICE_OUT.mkdir(parents=True, exist_ok=True)
    PACK_SRC_OUT.mkdir(parents=True, exist_ok=True)
    SC2_PRES_OUT.mkdir(parents=True, exist_ok=True)

    catalog = json.loads((SC2_DIR / "data/catalog.json").read_text())
    by_id = {u["id"]: u for u in catalog["units"]}
    casc_lines = [
        line.strip().split()[-1]
        for line in (SC2_DIR / "data/casc_all_files.txt").read_text().splitlines()
        if "[unavailable]" not in line and line.strip()
    ]

    # --- Step A: Convert 43 3D Models ---
    resolver = m3_to_glb.CascAssetResolver()
    resolved = []
    casc_to_pull = []
    for key, target in MODEL_TARGETS:
        label, local_p, casc_p = resolver.resolve_m3_target(target)
        resolved.append((key, label, local_p, casc_p))
        if casc_p:
            casc_to_pull.append(casc_p)

    # Also pull Firebat DDS icons + Swarm/Void/Campaign extra voice files in one CASC batch!
    firebat_btn_dds = "mods/liberty.sc2mod/base.sc2assets/assets/textures/btn-unit-terran-firebat.dds"
    firebat_wf_dds = "campaigns/liberty.sc2campaign/base.sc2assets/assets/textures/wireframe-terran-firebat.dds"
    casc_to_pull.extend([firebat_btn_dds, firebat_wf_dds])

    extra_vo_patterns = {
        "firebat": "campaigns/liberty.sc2campaign/{lang}.sc2assets/localizeddata/sounds/terranvo/campaignunits/firebat/",
        "hellbat": "mods/swarm.sc2mod/{lang}.sc2assets/localizeddata/sounds/vo/zvo_terranhellion_hellionsiege",
        "cyclone": "mods/void.sc2mod/{lang}.sc2assets/localizeddata/sounds/vo/terran/cyclone_",
        "liberator": "mods/void.sc2mod/{lang}.sc2assets/localizeddata/sounds/vo/terran/terranflyer_",
    }
    extra_vo_casc: dict[tuple[str, str], list[str]] = {}
    for vkey, pat in extra_vo_patterns.items():
        for lang, sc2_lang in [("zh", "zhtw"), ("en", "enus")]:
            pref = pat.format(lang=sc2_lang)
            matches = sorted(
                p for p in casc_lines if p.startswith(pref) and (p.endswith(".ogg") or p.endswith(".wav"))
            )
            extra_vo_casc[(vkey, lang)] = matches
            casc_to_pull.extend(matches)

    pulled = resolver.ensure_extracted(casc_to_pull)

    model_meta: dict[str, dict] = {}
    total_glb_bytes = 0
    for key, label, local_p, casc_p in resolved:
        m3_file = local_p if local_p else pulled[casc_p]
        out_glb = MODEL_OUT / f"{key}.glb"
        if not out_glb.exists():
            m3_to_glb.convert_m3_file_to_glb(
                m3_path=m3_file,
                model_label=key,
                out_glb_path=out_glb,
                resolver=resolver,
                team_color_rgb=None,
                exposure=1.85,
                include_animations=True,
                skip_vfx=False,
            )
        sz = out_glb.stat().st_size
        total_glb_bytes += sz
        min_y, max_y, anims = glb_height_and_anims(out_glb)
        model_meta[key] = {
            "minY": min_y,
            "maxY": max_y,
            "animations": anims,
            "pack": f"presentation/sc2/packs/model-{key}.js",
        }
        pack_ts = PACK_SRC_OUT / f"model-{key}.ts"
        pack_ts.write_text(
            f"// PLACEHOLDER_SC2: Lazy 3D GLB pack for {key}\n"
            f"import bytes from '../../../../assets/placeholder-sc2/terran/models/{key}.glb'\n"
            f"export default bytes\n"
        )
    print(f"[GLB] Ready: {len(model_meta)} models, total {total_glb_bytes / 1024 / 1024:.2f} MB")

    # --- Step B: Copy / Convert UI Icons & Wireframes ---
    tex_dir = SC2_DIR / "png/textures"
    icon_keys: list[str] = []
    wf_keys: list[str] = []

    # Firebat icon & wireframe from CASC DDS
    save_resized_png(pulled[firebat_btn_dds], ICON_OUT / "firebat.png", 64)
    save_resized_png(pulled[firebat_wf_dds], WF_OUT / "firebat.png", 96)
    icon_keys.append("firebat")
    wf_keys.append("firebat")

    for key, cid in UNIT_CATALOG_IDS.items():
        u = by_id[cid]
        u_icon = u["assets"].get("unitIcon")
        u_wf = u["assets"].get("wireframe")
        if u_icon and (SC2_DIR / u_icon).exists():
            save_resized_png(SC2_DIR / u_icon, ICON_OUT / f"{key}.png", 64)
            icon_keys.append(key)
        if u_wf and (SC2_DIR / u_wf).exists():
            save_resized_png(SC2_DIR / u_wf, WF_OUT / f"{key}.png", 96)
            wf_keys.append(key)

    for ikey, fname in EXTRA_ICONS.items():
        src = tex_dir / fname
        if not src.exists():
            alt = tex_dir / fname.replace("-color.png", ".png")
            src = alt if alt.exists() else src
        if src.exists():
            save_resized_png(src, ICON_OUT / f"{ikey}.png", 64)
            icon_keys.append(ikey)

    icon_keys = sorted(set(icon_keys))
    wf_keys = sorted(set(wf_keys))
    icons_lines = ["// PLACEHOLDER_SC2: SC2 Terran command/unit icons and wireframes"]
    for i, k in enumerate(icon_keys):
        icons_lines.append(f"import icon_{i} from '../../../assets/placeholder-sc2/terran/icons/{k}.png'")
    for i, k in enumerate(wf_keys):
        icons_lines.append(f"import wf_{i} from '../../../assets/placeholder-sc2/terran/wireframes/{k}.png'")
    icons_lines.append("\nexport const sc2Icons: Record<string, string> = {")
    for i, k in enumerate(icon_keys):
        icons_lines.append(f"  {json.dumps(k)}: icon_{i},")
    icons_lines.append("}\n\nexport const sc2Wireframes: Record<string, string> = {")
    for i, k in enumerate(wf_keys):
        icons_lines.append(f"  {json.dumps(k)}: wf_{i},")
    icons_lines.append("}\n")
    (SC2_PRES_OUT / "icons.ts").write_text("\n".join(icons_lines))
    print(f"[ICONS] Ready: {len(icon_keys)} icons, {len(wf_keys)} wireframes")

    # --- Step C: Build Dual-Language (zh & en) Voice Packs ---
    # Standard Liberty/Melee units from catalog.json + 4 CASC-extracted units
    voice_catalog_units = {
        "scv": "SCV",
        "mule": "MULE",
        "marine": "Marine",
        "marauder": "Marauder",
        "reaper": "Reaper",
        "ghost": "Ghost",
        "hellion": "Hellion",
        "widow_mine": "WidowMine",
        "siege_tank": "SiegeTank",
        "thor": "Thor",
        "viking": "VikingFighter",
        "medivac": "Medivac",
        "raven": "Raven",
        "banshee": "Banshee",
        "battlecruiser": "Battlecruiser",
        "auto_turret": "AutoTurret",
    }

    mp3_jobs: list[tuple[Path, Path]] = []
    # voice_pack_clips[(lang, vkey)][cue] = [rel_asset_path, ...]
    voice_pack_clips: dict[tuple[str, str], dict[str, list[str]]] = {}

    cue_limits = [
        ("ready", "ready", 1),
        ("select", "what", 3),
        ("move", "yes", 3),
        ("attack", "attack", 3),
        ("repeat", "pissed", 2),
    ]

    for vkey, cid in voice_catalog_units.items():
        u = by_id[cid]
        for lang, field in [("zh", "soundsZh"), ("en", "soundsEn")]:
            sdict = u["assets"].get(field, {})
            cues_out: dict[str, list[str]] = {}
            for target_cue, src_cue, limit in cue_limits:
                files = sdict.get(src_cue, [])[:limit]
                # Fallback attack -> yes if unit has no separate attack VO (e.g. Medivac/SCV)
                if not files and target_cue == "attack":
                    files = sdict.get("yes", [])[:2]
                for idx, rel in enumerate(files):
                    src_p = SC2_DIR / rel
                    if not src_p.exists():
                        continue
                    dst_p = VOICE_OUT / lang / vkey / f"{target_cue}-{idx + 1:02d}.mp3"
                    mp3_jobs.append((src_p, dst_p))
                    cues_out.setdefault(target_cue, []).append(
                        f"../../../../assets/placeholder-sc2/terran/voices/{lang}/{vkey}/{target_cue}-{idx + 1:02d}.mp3"
                    )
            if cues_out:
                if "select" in cues_out:
                    cues_out["stop"] = cues_out["select"][:1]
                    cues_out["hold"] = cues_out["select"][-1:]
                voice_pack_clips[(lang, vkey)] = cues_out

    # Extra CASC units: firebat, hellbat, cyclone, liberator
    for vkey in ["firebat", "hellbat", "cyclone", "liberator"]:
        for lang in ["zh", "en"]:
            files = extra_vo_casc[(vkey, lang)]
            by_cat: dict[str, list[Path]] = {"ready": [], "what": [], "yes": [], "attack": [], "pissed": [], "death": []}
            for cp in files:
                lp = pulled[cp]
                fn = lp.name.lower()
                if "ready" in fn or fn.endswith("_000.ogg"):
                    by_cat["ready"].append(lp)
                elif "what" in fn:
                    by_cat["what"].append(lp)
                elif "yes" in fn:
                    by_cat["yes"].append(lp)
                elif "attack" in fn:
                    by_cat["attack"].append(lp)
                elif "pissed" in fn:
                    by_cat["pissed"].append(lp)
                elif "death" in fn:
                    by_cat["death"].append(lp)
                elif "hellionsiege_" in fn:
                    # Numbered Swarm VO: 001..006 what, 007..013 yes, 014..019 attack, 020+ pissed
                    m = re.search(r"_(\d+)\.ogg$", fn)
                    num = int(m.group(1)) if m else 0
                    if num <= 1:
                        by_cat["ready"].append(lp)
                    elif num <= 7:
                        by_cat["what"].append(lp)
                    elif num <= 14:
                        by_cat["yes"].append(lp)
                    elif num <= 20:
                        by_cat["attack"].append(lp)
                    else:
                        by_cat["pissed"].append(lp)

            cues_out = {}
            spec = [
                ("ready", "ready", 1),
                ("select", "what", 3),
                ("move", "yes", 3),
                ("attack", "attack", 3),
                ("repeat", "pissed", 2),
                ("death", "death", 2),
            ]
            for target_cue, src_cat, limit in spec:
                picked = by_cat[src_cat][:limit]
                if not picked and target_cue == "attack":
                    picked = by_cat["yes"][:2]
                for idx, src_p in enumerate(picked):
                    dst_p = VOICE_OUT / lang / vkey / f"{target_cue}-{idx + 1:02d}.mp3"
                    mp3_jobs.append((src_p, dst_p))
                    cues_out.setdefault(target_cue, []).append(
                        f"../../../../assets/placeholder-sc2/terran/voices/{lang}/{vkey}/{target_cue}-{idx + 1:02d}.mp3"
                    )
            if cues_out:
                if "select" in cues_out:
                    cues_out["stop"] = cues_out["select"][:1]
                    cues_out["hold"] = cues_out["select"][-1:]
                if vkey == "firebat":
                    if "attack" in cues_out:
                        cues_out["skillStart"] = cues_out["attack"][:2]
                    if "repeat" in cues_out:
                        cues_out["skillExhausted"] = cues_out["repeat"][:1]
                    if "move" in cues_out:
                        cues_out["skillPeak"] = cues_out["move"][:1]
                    if "select" in cues_out:
                        cues_out["skillReady"] = cues_out["select"][:1]
                voice_pack_clips[(lang, vkey)] = cues_out

    total_vo_bytes = 0
    with concurrent.futures.ThreadPoolExecutor(max_workers=min(8, os.cpu_count() or 4)) as pool:
        for sz in pool.map(transcode_mp3, mp3_jobs):
            total_vo_bytes += sz

    voice_pack_clips.update(medic_voice_clips(resolver))
    for identity, cues in local_voice_clips(resolver, FIELD_CUES).items():
        voice_pack_clips[identity].update(cues)
    voice_manifest = write_voice_packs(voice_pack_clips)
    print(
        f"[VOICES] Ready: {len(mp3_jobs)} clips ({len(voice_manifest['zh'])} zh packs, "
        f"{len(voice_manifest['en'])} en packs), total {total_vo_bytes / 1024 / 1024:.2f} MB"
    )

    # --- Step D: Write Strongly-Typed Manifest ---
    manifest_ts = (
        "// PLACEHOLDER_SC2: Generated SC2 Terran asset pack manifest\n"
        "export interface Sc2ModelPackInfo {\n"
        "  readonly minY: number\n"
        "  readonly maxY: number\n"
        "  readonly animations: readonly string[]\n"
        "  readonly pack: string\n"
        "}\n\n"
        f"export const SC2_MODEL_PACKS: Record<string, Sc2ModelPackInfo> = {json.dumps(model_meta, indent=2)}\n\n"
        f"export const SC2_VOICE_PACKS: Record<'zh' | 'en', Record<string, string>> = {json.dumps(voice_manifest, indent=2)}\n"
    )
    (SC2_PRES_OUT / "manifest.ts").write_text(manifest_ts)
    print("[MANIFEST] Wrote src/presentation/sc2/manifest.ts")

    # --- Step E: Trim overflowing M3 STC tracks & extract CASC SFX + UI art ---
    import polish_terran_assets

    polish_terran_assets.main()


if __name__ == "__main__":
    if sys.argv[1:] == ["--medic-voices"]:
        build_medic_voices()
    elif sys.argv[1:] == ["--field-voices"]:
        # Rebuild these recordings only; keep existing death groups and other modules untouched.
        local_voice_clips(m3_to_glb.CascAssetResolver(), FIELD_CUES)
    elif not sys.argv[1:]:
        main()
    else:
        raise SystemExit("usage: build_terran_packs.py [--medic-voices | --field-voices]")
