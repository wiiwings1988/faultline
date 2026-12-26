#!/usr/bin/env python3
"""
PLACEHOLDER_SC2: Offline converter for StarCraft II campaign-exclusive 3D models (.m3/.m3a -> .glb),
Mar Sara town/environment doodads, authentic 2D portraits (.dds -> .webp), event SFX (.wav),
and Terran campaign music (.ogg).

All heavy binary assets stay under `assets/placeholder-sc2/campaign/` and are packaged externally
into `out/campaign-dlc/*.cpk` by `npm run build:campaign` (downloaded on demand before missions).
Only tiny JSON-like manifests (`campaign-manifest.ts` & `campaign-doodad-manifest.ts`) stay in `src/`
pointing to virtual `campaign-dlc:*` pack IDs.
"""
from __future__ import annotations

import argparse
import json
import shutil
import struct
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any

from PIL import Image

ROOT = Path(__file__).resolve().parents[3]
REF_TOOLS = ROOT / "参考/tools"
CASC_DIR = ROOT / "参考/sc2-casc"
CASC_TOOL = REF_TOOLS / "casc_tool"

MODEL_OUT = ROOT / "assets/placeholder-sc2/campaign/models"
DOODAD_OUT = ROOT / "assets/placeholder-sc2/campaign/doodads"
PORTRAIT_OUT = ROOT / "assets/placeholder-sc2/campaign/portraits"
SFX_OUT = ROOT / "assets/placeholder-sc2/campaign/sfx"
MUSIC_OUT = ROOT / "assets/placeholder-sc2/campaign/music"

MANIFEST_OUT = ROOT / "src/presentation/sc2/campaign-manifest.ts"
DOODAD_MANIFEST_OUT = ROOT / "src/presentation/sc2/campaign-doodad-manifest.ts"

# Campaign-exclusive unit/hero/objective models for WoL Missions 1-3 (Mar Sara Arc) & shared mercs:
# (key, m3_rel, optional_m3a_rel, optional_anim_filter, optional_max_tex)
CAMPAIGN_MODELS: list[tuple[str, str, str | None, str | None, int]] = [
    ("camp_raynor", "assets/units/terran/marineraynor/marineraynor.m3", None, None, 0),
    ("camp_logistics_hq", "assets/doodads/traynor01radiotower/traynor01radiotower.m3", None, None, 0),
    ("camp_holoboard", "assets/doodads/billboardpropaganda/billboardpropaganda_00.m3", None, None, 0),
    ("camp_mengsk_statue", "assets/doodads/mengskstatue/mengskstatue.m3", None, None, 0),
    ("camp_mengsk_statue_alone", "assets/doodads/mengskstatuealone/mengskstatuealone.m3", None, None, 0),
    (
        "camp_civilian",
        "assets/units/terran/colonistmale/colonistmale_00.m3",
        "campaigns/liberty.sc2campaign/base.sc2assets/assets/units/terran/colonistmaleanim/colonistmaleanim.m3a",
        "stand,walk,attack,death,fidget,cheer,talk,spell",
        0,
    ),
    (
        "camp_civilian_female",
        "assets/units/terran/colonistfemale/colonistfemale_00.m3",
        "campaigns/liberty.sc2campaign/base.sc2assets/assets/units/terran/colonistfemale_requiredanims/colonistfemale_requiredanims.m3a",
        "stand,walk,attack,death,fidget,cheer,talk,spell",
        0,
    ),
    ("camp_colonist_transport", "assets/units/terran/colonisttransport/colonisttransport.m3", None, None, 0),
    ("camp_transport_truck", "assets/units/terran/transporttruck/transporttruck.m3", None, None, 0),
    ("camp_critter_cow", "assets/units/critters/cow/cow.m3", None, None, 0),
    ("camp_critter_dog", "assets/units/critters/dog/dog_00.m3", None, None, 0),
    ("camp_special_ops_dropship", "assets/units/terran/specialopsdropship/specialopsdropship.m3", None, None, 0),
    # Mission 2 (TRaynor02) & Mission 3 (TRaynor03) + Mercenaries
    ("camp_medic", "campaigns/liberty.sc2campaign/base.sc2assets/assets/units/terran/medic/medic.m3", None, None, 512),
    ("camp_war_pig", "campaigns/liberty.sc2campaign/base.sc2assets/assets/units/terran/marinemercenary/marinemercenary.m3", None, None, 512),
    ("camp_devil_dog", "campaigns/liberty.sc2campaign/base.sc2assets/assets/units/terran/firebatmercenary/firebatmercenary.m3", None, None, 512),
    ("camp_pallet_minerals", "campaigns/liberty.sc2campaign/base.sc2assets/assets/buildings/resources/palletminerals/palletminerals.m3", None, None, 256),
    ("camp_pallet_gas", "campaigns/liberty.sc2campaign/base.sc2assets/assets/buildings/resources/palletgas/palletgas.m3", None, None, 256),
    (
        "camp_miner",
        "campaigns/liberty.sc2campaign/base.sc2assets/assets/units/terran/minermale/minermale.m3",
        "campaigns/liberty.sc2campaign/base.sc2assets/assets/units/terran/colonistmaleanim/colonistmaleanim.m3a",
        "stand,walk,work,death,fidget,cheer",
        256,
    ),
    ("camp_hut", "mods/liberty.sc2mod/base.sc2assets/assets/doodads/colonisthut/colonisthut_00.m3", None, None, 256),
    ("camp_vulture", "campaigns/liberty.sc2campaign/base.sc2assets/assets/units/terran/vulture/vulture.m3", None, None, 512),
]

# Static Mar Sara town & terrain doodads (compact 256px textures, no anim tracks)
CAMPAIGN_DOODADS: list[tuple[str, str, float]] = [
    ("dood_colonist_hut", "mods/liberty.sc2mod/base.sc2assets/assets/doodads/colonisthut/colonisthut_00.m3", 32.0),
    ("dood_colonist_hut_burnt", "mods/liberty.sc2mod/base.sc2assets/assets/doodads/colonisthutburntout/colonisthutburntout_00.m3", 32.0),
    ("dood_garage", "mods/liberty.sc2mod/base.sc2assets/assets/doodads/garage/garage_00.m3", 32.0),
    ("dood_garage_large", "mods/liberty.sc2mod/base.sc2assets/assets/doodads/garagelarge/garagelarge_00.m3", 32.0),
    ("dood_storefront", "mods/liberty.sc2mod/base.sc2assets/assets/doodads/storefrontcityprops/storefrontcityprops_00.m3", 32.0),
    ("dood_fence_diag", "mods/liberty.sc2mod/base.sc2assets/assets/doodads/chainlinkfencediagonal/chainlinkfencediagonal_00.m3", 32.0),
    ("dood_fence_post", "mods/liberty.sc2mod/base.sc2assets/assets/doodads/chainlinkfencepost/chainlinkfencepost.m3", 32.0),
    ("dood_sandbags", "campaigns/liberty.sc2campaign/base.sc2assets/assets/doodads/colonistsandbagscarried/colonistsandbagscarried_00.m3", 32.0),
    ("dood_sandbags_nf", "mods/liberty.sc2mod/base.sc2assets/assets/doodads/newfolsomsandbags/newfolsomsandbags_00.m3", 32.0),
    ("dood_barrier", "mods/liberty.sc2mod/base.sc2assets/assets/doodads/spaceplatformbarrier/spaceplatformbarrier_00.m3", 32.0),
    ("dood_barrels", "mods/liberty.sc2mod/base.sc2assets/assets/doodads/barrels/barrels_00.m3", 32.0),
    ("dood_pipes_corner", "mods/liberty.sc2mod/base.sc2assets/assets/doodads/pipescorner/pipescorner_00.m3", 32.0),
    ("dood_pipes_long", "mods/liberty.sc2mod/base.sc2assets/assets/doodads/pipeslong/pipeslong_00.m3", 32.0),
    ("dood_water_tank", "mods/liberty.sc2mod/base.sc2assets/assets/doodads/watertank/watertank_00.m3", 32.0),
    ("dood_water_tank_tall", "mods/liberty.sc2mod/base.sc2assets/assets/doodads/watertanktall/watertanktall_00.m3", 32.0),
    ("dood_streetlight", "mods/liberty.sc2mod/base.sc2assets/assets/doodads/streetlight/streetlight_00.m3", 32.0),
    ("dood_car", "mods/liberty.sc2mod/base.sc2assets/assets/doodads/civiliancars/civiliancars_00.m3", 32.0),
    ("dood_crate", "mods/liberty.sc2mod/base.sc2assets/assets/doodads/crate/crate_00.m3", 32.0),
    ("dood_sign_warning", "mods/liberty.sc2mod/base.sc2assets/assets/doodads/signswarning/signswarning_00.m3", 32.0),
    ("dood_outhouse", "campaigns/liberty.sc2campaign/base.sc2assets/assets/doodads/taurenouthouse/taurenouthouse.m3", 32.0),
    ("dood_powerline", "mods/liberty.sc2mod/base.sc2assets/assets/doodads/powerline/powerline_00.m3", 32.0),
    ("dood_tree", "mods/liberty.sc2mod/base.sc2assets/assets/doodads/marsaratree/marsaratree_00.m3", 32.0),
    ("dood_cactus", "mods/liberty.sc2mod/base.sc2assets/assets/doodads/marsaracactus/marsaracactus_00.m3", 32.0),
    ("dood_skeleton_large", "mods/liberty.sc2mod/base.sc2assets/assets/doodads/marsaraskeletonlarge/marsaraskeletonlarge_00.m3", 32.0),
    ("dood_skeleton_small", "mods/liberty.sc2mod/base.sc2assets/assets/doodads/marsaraskeletonsmall/marsaraskeletonsmall_00.m3", 32.0),
    ("dood_rock_formation", "mods/liberty.sc2mod/base.sc2assets/assets/doodads/rockformationlarge/rockformationlarge_00.m3", 32.0),
]

# Authentic SC2 static character portraits (extracted DDS -> 160px WebP)
CAMPAIGN_PORTRAITS: list[tuple[str, str]] = [
    ("raynor", "campaigns/liberty.sc2campaign/base.sc2assets/assets/textures/raynormarineportrait_static.dds"),
    ("mengsk", "campaigns/liberty.sc2campaign/base.sc2assets/assets/textures/mengskhologramportrait_static.dds"),
    ("adjutant", "mods/liberty.sc2mod/base.sc2assets/assets/textures/adjutantportrait_l_static.dds"),
    ("dominion", "campaigns/liberty.sc2campaign/base.sc2assets/assets/textures/dominionmarine1portrait_static.dds"),
    ("marine", "mods/core.sc2mod/base.sc2assets/assets/textures/marineportrait_static.dds"),
    ("colonist", "campaigns/liberty.sc2campaign/base.sc2assets/assets/textures/colonistmale1portrait_static.dds"),
    ("colonist_f", "campaigns/liberty.sc2campaign/base.sc2assets/assets/textures/colonistfemale1portrait_static.dds"),
    ("tychus", "campaigns/liberty.sc2campaign/base.sc2assets/assets/textures/tychusportrait_static.dds"),
    ("medic", "campaigns/liberty.sc2campaign/base.sc2assets/assets/textures/medicportrait_static.dds"),
    ("scv", "mods/liberty.sc2mod/base.sc2assets/assets/textures/scvportrait_static.dds"),
]

# Authentic SC2 mission event SFX
CAMPAIGN_SFX: list[tuple[str, str]] = [
    ("Dog_Bark", "mods/liberty.sc2mod/base.sc2assets/assets/sounds/uni/units/dog/dog_bark0.wav"),
    ("Dog_Howl", "mods/liberty.sc2mod/base.sc2assets/assets/sounds/uni/units/dog/dog_howl0.wav"),
    ("Emitter_CrowdSmallCheering", "campaigns/liberty.sc2campaign/base.sc2assets/assets/sounds/uni/emitters/emitter_crowdsmallcheering.wav"),
    ("Emitter_CrowdSmallDiscussion", "campaigns/liberty.sc2campaign/base.sc2assets/assets/sounds/uni/emitters/emitter_crowdsmalldiscussion.wav"),
    ("Emitter_CrowdGasp", "campaigns/liberty.sc2campaign/base.sc2assets/assets/sounds/uni/emitters/emitter_crowdgasp0.wav"),
    ("TUIWarningPing", "mods/liberty.sc2mod/base.sc2assets/assets/sounds/uni/ui/ui_warningping.wav"),
    ("UI_TerranKlaxonAlert", "mods/liberty.sc2mod/base.sc2assets/assets/sounds/uni/ui/ui_klaxonalert.wav"),
    ("DropPod_Drop", "mods/liberty.sc2mod/base.sc2assets/assets/sounds/terran/droppod/droppod_drop0.wav"),
    ("DropPod_Impact", "mods/liberty.sc2mod/base.sc2assets/assets/sounds/terran/droppod/droppod_impact0.wav"),
    ("TRaynor01RadioTower_Death", "campaigns/liberty.sc2campaign/base.sc2assets/assets/sounds/uni/units/traynor01radiotower/traynor01radiotower_death.wav"),
]

CAMPAIGN_MUSIC: list[tuple[str, str]] = [
    ("terran_main", "mods/liberty.sc2mod/base.sc2assets/assets/music/terransc2-01.ogg"),
    ("terran_victory", "mods/liberty.sc2mod/base.sc2assets/assets/music/terransc2-victory.ogg"),
    ("terran_defeat", "mods/liberty.sc2mod/base.sc2assets/assets/music/terransc2-defeat.ogg"),
]


def inspect_glb(glb_path: Path) -> dict[str, Any]:
    data = glb_path.read_bytes()
    jlen = struct.unpack_from("<I", data, 12)[0]
    gltf = json.loads(data[20 : 20 + jlen].decode("utf-8"))
    anims = [a.get("name", "") for a in gltf.get("animations", []) if a.get("name")]
    min_y = 0.0
    max_y = 1.0
    ys_min: list[float] = []
    ys_max: list[float] = []
    for mesh in gltf.get("meshes", []):
        for prim in mesh.get("primitives", []):
            pos_idx = prim.get("attributes", {}).get("POSITION")
            if pos_idx is not None:
                acc = gltf["accessors"][pos_idx]
                if "min" in acc and len(acc["min"]) >= 2:
                    ys_min.append(float(acc["min"][1]))
                if "max" in acc and len(acc["max"]) >= 2:
                    ys_max.append(float(acc["max"][1]))
    if ys_min:
        min_y = round(min(ys_min), 3)
    if ys_max:
        max_y = round(max(ys_max), 3)
    return {"minY": min_y, "maxY": max_y, "animations": anims}


def casc_extract(paths: list[str], tmp_dir: Path) -> None:
    if not paths:
        return
    req = tmp_dir / "_req.txt"
    req.write_text("\n".join(paths) + "\n", encoding="utf-8")
    subprocess.run(
        [str(CASC_TOOL), "batch", str(CASC_DIR), str(req), str(tmp_dir)],
        check=True,
        stdout=subprocess.DEVNULL,
    )


def build_unit_models(force_keys: set[str]) -> None:
    MODEL_OUT.mkdir(parents=True, exist_ok=True)
    manifest: dict[str, Any] = {}
    for key, m3_rel, m3a_rel, anim_filter, max_tex in CAMPAIGN_MODELS:
        out_glb = MODEL_OUT / f"{key}.glb"
        if not out_glb.exists() or key in force_keys or "all" in force_keys:
            cmd = [
                sys.executable,
                str(REF_TOOLS / "m3_to_glb.py"),
                m3_rel,
                "--team-color",
                "none",
                "-o",
                str(out_glb),
            ]
            if m3a_rel:
                cmd += ["--m3a", m3a_rel]
            if anim_filter:
                cmd += ["--anim-filter", anim_filter]
            if max_tex > 0:
                cmd += ["--max-tex-size", str(max_tex)]
            print(f"Converting {key} <- {m3_rel}" + (f" + {Path(m3a_rel).name}" if m3a_rel else ""))
            subprocess.run(cmd, check=True)
        info = inspect_glb(out_glb)
        manifest[key] = {
            "minY": info["minY"],
            "maxY": info["maxY"],
            "animations": info["animations"],
            "pack": f"campaign-dlc:models/{key}",
        }
        print(f"  OK {out_glb.name} ({out_glb.stat().st_size // 1024} KiB, {len(info['animations'])} clips)")

    MANIFEST_OUT.write_text(
        "// PLACEHOLDER_SC2: Auto-generated StarCraft II campaign-exclusive 3D model pack manifest (external DLC)\n"
        "import type { Sc2ModelPackInfo } from './manifest.ts'\n\n"
        f"export const SC2_CAMPAIGN_MODEL_PACKS: Record<string, Sc2ModelPackInfo> = {json.dumps(manifest, indent=2, ensure_ascii=False)}\n",
        encoding="utf-8",
    )


def build_doodad_models(force: bool) -> None:
    DOODAD_OUT.mkdir(parents=True, exist_ok=True)
    manifest: dict[str, Any] = {}
    for key, m3_rel, world_scale in CAMPAIGN_DOODADS:
        out_glb = DOODAD_OUT / f"{key}.glb"
        if not out_glb.exists() or force:
            cmd = [
                sys.executable,
                str(REF_TOOLS / "m3_to_glb.py"),
                m3_rel,
                "--team-color",
                "none",
                "--no-anim",
                "--skip-vfx",
                "--max-tex-size",
                "256",
                "-o",
                str(out_glb),
            ]
            try:
                subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL)
            except subprocess.CalledProcessError:
                cmd_retry = [c for c in cmd if c != "--skip-vfx"]
                subprocess.run(cmd_retry, check=True, stdout=subprocess.DEVNULL)
        info = inspect_glb(out_glb)
        manifest[key] = {
            "minY": info["minY"],
            "maxY": info["maxY"],
            "scale": world_scale,
            "pack": f"campaign-dlc:doodads/{key}",
        }
        print(f"  DOODAD {out_glb.name} ({out_glb.stat().st_size // 1024} KiB, minY={info['minY']})")

    DOODAD_MANIFEST_OUT.write_text(
        "// PLACEHOLDER_SC2: Auto-generated StarCraft II campaign static doodad GLB pack manifest (external DLC)\n"
        "export interface Sc2DoodadPackInfo {\n"
        "  readonly minY: number\n"
        "  readonly maxY: number\n"
        "  readonly scale: number\n"
        "  readonly pack: string\n"
        "}\n\n"
        f"export const SC2_CAMPAIGN_DOODAD_PACKS: Record<string, Sc2DoodadPackInfo> = {json.dumps(manifest, indent=2, ensure_ascii=False)}\n",
        encoding="utf-8",
    )


def build_portraits_and_audio() -> None:
    PORTRAIT_OUT.mkdir(parents=True, exist_ok=True)
    SFX_OUT.mkdir(parents=True, exist_ok=True)
    MUSIC_OUT.mkdir(parents=True, exist_ok=True)

    with tempfile.TemporaryDirectory(prefix="sc2_camp_media_") as td:
        tmp = Path(td)
        all_paths = [p for _, p in CAMPAIGN_PORTRAITS] + [p for _, p in CAMPAIGN_SFX] + [p for _, p in CAMPAIGN_MUSIC]
        casc_extract(all_paths, tmp)

        p_count = 0
        for key, rel in CAMPAIGN_PORTRAITS:
            src = tmp / rel
            if not src.exists():
                continue
            im = Image.open(src).convert("RGB")
            im.thumbnail((160, 160), Image.Resampling.LANCZOS)
            im.save(PORTRAIT_OUT / f"{key}.webp", format="WEBP", quality=84)
            p_count += 1
        print(f"  Portraits exported: {p_count}")

        sfx_index: dict[str, str] = {}
        for key, rel in CAMPAIGN_SFX:
            src = tmp / rel
            if not src.exists():
                continue
            stem = key.lower()
            shutil.copy2(src, SFX_OUT / f"{stem}.wav")
            sfx_index[stem] = key
        (SFX_OUT / "_index.json").write_text(json.dumps(sfx_index, indent=2, ensure_ascii=False), encoding="utf-8")
        print(f"  Event SFX exported: {len(sfx_index)}")

        for key, rel in CAMPAIGN_MUSIC:
            src = tmp / rel
            if not src.exists():
                continue
            shutil.copy2(src, MUSIC_OUT / f"{key}.ogg")
            print(f"  Music {key}.ogg: {src.stat().st_size // 1024} KiB")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--force-units", default="", help="Comma-separated unit keys to rebuild, or 'all'")
    ap.add_argument("--force-doodads", action="store_true")
    args = ap.parse_args()
    force_keys = {k.strip() for k in args.force_units.split(",") if k.strip()}
    build_unit_models(force_keys)
    build_doodad_models(args.force_doodads)
    build_portraits_and_audio()


if __name__ == "__main__":
    main()
