#!/usr/bin/env python3
"""
PLACEHOLDER_SC2: Extract and transcode in-game UI, click-order confirmation,
and 3-race building selection ('what' + under-construction + unpowered) SFX
from local SC2 reference archives into browser-safe mono MP3s, and emit the
lazy audio pack `src/presentation/sc2/packs/sfx-interaction.ts`.

All generated files are temporary development placeholders and must be replaced
with original audio assets before public release.
"""
from __future__ import annotations

import os
import pathlib
import shutil
import subprocess
import tempfile

ROOT = pathlib.Path(__file__).resolve().parents[2]
SC2_RAW = ROOT / "参考" / "sc2-placeholder" / "raw"
SC2_CASC = ROOT / "参考" / "sc2-casc"
CASC_TOOL = ROOT / "参考" / "tools" / "casc_tool"
FFMPEG = pathlib.Path("/opt/homebrew/bin/ffmpeg")
FFPROBE = pathlib.Path("/opt/homebrew/bin/ffprobe")

OUT_ASSET_DIR = ROOT / "assets" / "placeholder-sc2" / "interaction" / "sfx"
OUT_PACK_TS = ROOT / "src" / "presentation" / "sc2" / "packs" / "sfx-interaction.ts"

# 1. In-game tactical UI & battlefield click-operation cues (short crisp clips)
UI_AND_ORDER_CUES: dict[str, list[str]] = {
    "ui_click": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/uni/ui/battlenet_ui/ui_bnetdefaultclick.wav",
    ],
    "ui_hover": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/uni/ui/battlenet_ui/ui_bnetselect02_1.wav",
    ],
    "ui_nav": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/uni/ui/battlenet_ui/ui_bnetpaneltransition.wav",
    ],
    "ui_play": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/uni/ui/battlenet_ui/ui_bnet_gamemodebig.ogg",
    ],
    "ui_popup": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/uni/ui/battlenet_ui/ui_bnetwindowopen.wav",
    ],
    "ui_score": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/uni/ui/battlenet_ui/ui_bnet_scorescreenwipe1.ogg",
    ],
    "ui_error": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/uni/ui/battlenet_ui/ui_bnetselectnegative_1.wav",
    ],
    "ui_cmd": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/uni/ui/ui_commandcardbuttonselect.wav",
    ],
    "ui_action": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/uni/ui/ui_actionbuttonselect0.wav",
    ],
    "ui_group": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/uni/ui/ui_controlgroupbuttonselect.wav",
    ],
    "ui_subselect": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/uni/ui/ui_infopanelunitselect.wav",
    ],
    "ui_idle_worker": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/uni/ui/ui_idleworkerselect.wav",
    ],
    "ui_minimap": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/uni/ui/ui_minimappanelbuttonselect.wav",
    ],
    "ui_tab": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/uni/ui/ui_info_card_change_page_1.wav",
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/uni/ui/ui_info_card_change_page_3.wav",
    ],
    "ui_close": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/uni/ui/battlenet_ui/ui_bnetclosewindow_1.wav",
    ],
    "ui_ingame_error": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/uni/ui/ui_error.wav",
    ],
    "order_select": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/uni/ui/ui_select_type03.wav",
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/uni/ui/ui_select_type04.wav",
    ],
    "order_move": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/uni/ui/ui_greenreticle1.wav",
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/uni/ui/ui_greenreticle2.wav",
    ],
    "order_rally": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/uni/ui/ui_greenreticle2.wav",
    ],
    "order_attack": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/uni/ui/ui_greenreticle1.wav",
    ],
}

# 2. 3-Race Building selection ('what') + construction/unpowered cues
BUILDING_CUES: dict[str, list[str]] = {
    # Terran & Faultline facility selection
    "bldg_command_center": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/terran/commandcenter/commandcenter_what.ogg",
    ],
    "bldg_orbital_command": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/terran/orbitalcommand/orbitalcommand_what.ogg",
    ],
    "bldg_planetary_fortress": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/terran/planetaryfortress/planetaryfortress_what.ogg",
    ],
    "bldg_supply_depot": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/terran/supplydepot/supplydepot_what.ogg",
    ],
    "bldg_refinery": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/terran/refinery/refinery_what.ogg",
    ],
    "bldg_barracks": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/terran/barracks/barracks_what.ogg",
    ],
    "bldg_engineering_bay": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/terran/engineeringbay/engineeringbay_what.ogg",
    ],
    "bldg_bunker": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/terran/bunker/bunker_what.ogg",
    ],
    "bldg_missile_turret": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/terran/missileturret/missileturret_what.ogg",
    ],
    "bldg_sensor_tower": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/terran/sensortower/sensortower_what.ogg",
    ],
    "bldg_ghost_academy": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/terran/ghostacademy/ghostacademy_what.ogg",
    ],
    "bldg_factory": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/terran/factory/factory_what.ogg",
    ],
    "bldg_armory": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/terran/armory/armory_what.ogg",
    ],
    "bldg_starport": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/terran/starport/starport_what.ogg",
    ],
    "bldg_fusion_core": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/terran/fusioncore/fusioncore_what.ogg",
    ],
    "bldg_tech_lab": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/terran/techlab/techlab_what.ogg",
    ],
    "bldg_reactor": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/terran/reactor/reactor_what.ogg",
    ],
    "bldg_auto_turret": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/terran/raven/raven_autoturretwhat0.wav",
    ],
    "bldg_terran_construct": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/terran/sharedeffects/construction/terran_constructionwhat0.wav",
    ],
    # Zerg structures
    "bldg_hatchery": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/zerg/hatchery/hatchery_what0.ogg",
    ],
    "bldg_lair": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/zerg/lair/lair_what0.ogg",
    ],
    "bldg_hive": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/zerg/hive/hive_what0.ogg",
    ],
    "bldg_extractor": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/zerg/extractor/extractor_what0.ogg",
    ],
    "bldg_spawning_pool": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/zerg/spawningpool/spawningpool_what0.ogg",
    ],
    "bldg_evolution_chamber": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/zerg/evolutionchamber/evolutionchamber_what0.ogg",
    ],
    "bldg_roach_warren": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/zerg/roachwarren/roachwarren_what0.ogg",
    ],
    "bldg_baneling_nest": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/zerg/banelingnest/banelingnest_what0.ogg",
    ],
    "bldg_spine_crawler": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/zerg/spinecrawler/spinecrawler_what00.ogg",
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/zerg/spinecrawler/spinecrawler_what01.ogg",
    ],
    "bldg_spore_crawler": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/zerg/sporecrawler/sporecrawler_what0.ogg",
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/zerg/sporecrawler/sporecrawler_what1.ogg",
    ],
    "bldg_hydralisk_den": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/zerg/hydraliskden/hydraliskden_what0.ogg",
    ],
    "bldg_lurker_den": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/zerg/lurkerden/lurkerden_what0.ogg",
    ],
    "bldg_infestation_pit": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/zerg/infestationpit/infestationpit_what0.ogg",
    ],
    "bldg_spire": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/zerg/spire/spire_what0.ogg",
    ],
    "bldg_greater_spire": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/zerg/greaterspire/greaterspire_what0.ogg",
    ],
    "bldg_nydus_network": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/zerg/nydusnetwork/nydusnetwork_what0.ogg",
    ],
    "bldg_ultralisk_cavern": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/zerg/ultraliskcavern/ultraliskcavern_what0.ogg",
    ],
    "bldg_creep_tumor": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/zerg/creeptumor/creeptumor_what0.ogg",
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/zerg/creeptumor/creeptumor_what1.ogg",
    ],
    "bldg_zerg_construct": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/zerg/sharedeffects/construction/zerg_buildingmorphwhat0.wav",
    ],
    # Protoss structures
    "bldg_nexus": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/protoss/nexus/nexus_what0.wav",
    ],
    "bldg_pylon": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/protoss/pylon/pylon_what.ogg",
    ],
    "bldg_assimilator": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/protoss/assimilator/assimilator_what.ogg",
    ],
    "bldg_gateway": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/protoss/gateway/gateway_what.ogg",
    ],
    "bldg_warpgate": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/protoss/warpgate/warpgate_what.ogg",
    ],
    "bldg_forge": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/protoss/forge/forge_what.ogg",
    ],
    "bldg_photon_cannon": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/protoss/photoncannon/photoncannon_what.ogg",
    ],
    "bldg_cybernetics_core": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/protoss/cyberneticscore/cyberneticscore_what.ogg",
    ],
    "bldg_twilight_council": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/protoss/twilightcouncil/twilightcouncil_what.ogg",
    ],
    "bldg_templar_archive": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/protoss/templararchives/templararchives_what.ogg",
    ],
    "bldg_dark_shrine": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/protoss/darkshrine/darkshrine_what.ogg",
    ],
    "bldg_robotics_facility": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/protoss/roboticsfacility/roboticsfacility_what.ogg",
    ],
    "bldg_robotics_bay": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/protoss/roboticsbay/roboticsbay_what.ogg",
    ],
    "bldg_stargate": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/protoss/stargate/stargate_what.ogg",
    ],
    "bldg_fleet_beacon": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/protoss/fleetbeacon/fleetbeacon_what.ogg",
    ],
    "bldg_protoss_construct": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/protoss/sharedeffects/construction/protoss_constructionwhat0.wav",
    ],
    "bldg_protoss_unpowered": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/protoss/sharedeffects/construction/protoss_powereddownwhat0.ogg",
    ],
}


def probe_duration(path: pathlib.Path) -> float:
    out = subprocess.check_output(
        [
            str(FFPROBE),
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "default=noprint_wrappers=1:nokey=1",
            str(path),
        ]
    ).decode().strip()
    return float(out)


def extract_missing_from_casc(needed_rels: list[str], tmp_dir: pathlib.Path) -> dict[str, pathlib.Path]:
    resolved: dict[str, pathlib.Path] = {}
    missing: list[str] = []
    for rel in needed_rels:
        candidate = SC2_RAW / rel
        if candidate.is_file():
            resolved[rel] = candidate
        else:
            missing.append(rel)

    if missing:
        for mask in [
            "*assets/sounds/uni/ui/*",
            "*assets/sounds/uni/ui/battlenet_ui/*",
            "*sharedeffects/construction/*what*",
        ]:
            subprocess.run(
                [str(CASC_TOOL), "extract", str(SC2_CASC), mask, str(tmp_dir)],
                check=True,
                stdout=subprocess.DEVNULL,
            )
        # Index extracted files case-insensitively by normalized forward-slash relative path
        extracted_index: dict[str, pathlib.Path] = {}
        for root_dir, _, files in os.walk(tmp_dir):
            for fname in files:
                full = pathlib.Path(root_dir) / fname
                rel_norm = full.relative_to(tmp_dir).as_posix().lower()
                extracted_index[rel_norm] = full
        for rel in missing:
            hit = extracted_index.get(rel.lower())
            if not hit:
                raise FileNotFoundError(f"Missing CASC audio asset: {rel}")
            resolved[rel] = hit

    return resolved


def transcode_clip(src: pathlib.Path, dst: pathlib.Path, is_building: bool) -> None:
    dur = probe_duration(src)
    cmd = [
        str(FFMPEG),
        "-y",
        "-v",
        "error",
        "-i",
        str(src),
    ]
    if is_building and dur > 2.35:
        cmd += ["-t", "2.30", "-af", "afade=t=out:st=1.82:d=0.48"]
        bitrate = "56k"
    else:
        bitrate = "64k"
    cmd += [
        "-ac",
        "1",
        "-ar",
        "44100",
        "-c:a",
        "libmp3lame",
        "-b:a",
        bitrate,
        str(dst),
    ]
    subprocess.run(cmd, check=True)


def main() -> None:
    OUT_ASSET_DIR.mkdir(parents=True, exist_ok=True)
    all_groups: list[tuple[str, list[str], bool]] = []
    for key, rels in sorted(UI_AND_ORDER_CUES.items()):
        all_groups.append((key, rels, False))
    for key, rels in sorted(BUILDING_CUES.items()):
        all_groups.append((key, rels, True))

    unique_rels = sorted({rel for _, rels, _ in all_groups for rel in rels})
    with tempfile.TemporaryDirectory(prefix="sc2_interaction_sfx_") as tmp:
        resolved = extract_missing_from_casc(unique_rels, pathlib.Path(tmp))

        # Deduplicate output MP3s when two cues share the same source file & trim mode
        rel_to_mp3: dict[tuple[str, bool], str] = {}
        cue_to_files: dict[str, list[str]] = {}

        for key, rels, is_bldg in all_groups:
            out_names: list[str] = []
            for idx, rel in enumerate(rels):
                cache_key = (rel, is_bldg)
                if cache_key in rel_to_mp3:
                    out_names.append(rel_to_mp3[cache_key])
                    continue
                fname = f"{key}.mp3" if len(rels) == 1 else f"{key}_{idx}.mp3"
                dst = OUT_ASSET_DIR / fname
                transcode_clip(resolved[rel], dst, is_bldg)
                rel_to_mp3[cache_key] = fname
                out_names.append(fname)
            cue_to_files[key] = out_names

    # Generate TypeScript lazy pack module
    unique_mp3s = sorted({fn for fns in cue_to_files.values() for fn in fns})
    var_for_mp3 = {fn: f"isx_{i}" for i, fn in enumerate(unique_mp3s)}

    lines = [
        "// PLACEHOLDER_SC2: Lazy in-game tactical UI, click-order confirmation & 3-race building selection SFX pack",
    ]
    for fn in unique_mp3s:
        lines.append(
            f"import {var_for_mp3[fn]} from '../../../../assets/placeholder-sc2/interaction/sfx/{fn}'"
        )
    lines.append("")
    lines.append("export default {")
    for key in sorted(cue_to_files.keys()):
        arr = ", ".join(var_for_mp3[fn] for fn in cue_to_files[key])
        lines.append(f"  {key}: [{arr}],")
    lines.append("}")
    lines.append("")

    OUT_PACK_TS.write_text("\n".join(lines), encoding="utf-8")

    total_bytes = sum((OUT_ASSET_DIR / fn).stat().st_size for fn in unique_mp3s)
    print(
        f"Generated {len(unique_mp3s)} MP3 clips ({total_bytes / 1024:.1f} KB) "
        f"across {len(cue_to_files)} cues -> {OUT_PACK_TS.relative_to(ROOT)}"
    )


if __name__ == "__main__":
    main()
