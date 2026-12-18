#!/usr/bin/env python3
"""PLACEHOLDER_SC2:
1. Fixes .m3 -> .glb STC concurrent timeline overflow by clamping/interpolating every
   glTF AnimationClip sampler to its authoritative M3 (seq.animEndInMS - seq.animStartInMS)
   duration (eliminating the end-of-loop freeze on Marine, Raven, Hellion, AutoTurret).
2. Extracts authentic StarCraft II Terran weapon/ability SFX + Battle.net Glue UI SFX (.mp3)
   and the full SC2 Battle.net out-of-game UI skin (TopNav chrome, multi-state chamfered
   EndCap Orange/Blue buttons, 9-slice metallic/holo frames, radar map frame, trilogy
   commander & header key art, Versus race plates, Score Screen panoramic splashes/icons,
   official SC2 golden crest, and authentic Koprulu 3D main-menu planet/ring/stardust maps)
   from local 参考/sc2-casc/ into assets/placeholder-sc2/terran/.
"""

from __future__ import annotations

import json
import struct
import subprocess
import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
REF_DIR = ROOT / "参考"
sys.path.insert(0, str(REF_DIR / "tools"))
sys.path.insert(0, str(REF_DIR / "tools/m3lib"))
import m3  # type: ignore  # noqa: E402
import m3_to_glb  # type: ignore  # noqa: E402
from build_terran_packs import ASSET_ROOT, MODEL_OUT, MODEL_TARGETS, PACK_SRC_OUT, SC2_PRES_OUT  # noqa: E402

SFX_OUT = ASSET_ROOT / "sfx"
UI_OUT = ASSET_ROOT / "ui"


def trim_glb_animations_to_m3(glb_path: Path, m3_path: Path) -> int:
    """Trim glTF animation sampler inputs/outputs to [0, (seq.animEndInMS - seq.animStartInMS)/1000]."""
    raw = glb_path.read_bytes()
    jlen = struct.unpack_from("<I", raw, 12)[0]
    g = json.loads(raw[20 : 20 + jlen])
    anims = g.get("animations")
    if not anims:
        return 0

    model = m3.loadModel(str(m3_path))
    if len(model.sequences) != len(model.sequenceTransformationGroups):
        return 0

    seq_durations: dict[str, float] = {}
    used_names: set[str] = set()
    for seq_idx, seq in enumerate(model.sequences):
        start_ms = float(seq.animStartInMS)
        end_ms = float(seq.animEndInMS)
        if end_ms <= start_ms:
            continue
        raw_cname = (seq.name or f"Anim_{seq_idx}").strip()
        cname = raw_cname
        csuf = 1
        while cname in used_names:
            cname = f"{raw_cname}_{csuf}"
            csuf += 1
        used_names.add(cname)
        seq_durations[cname] = (end_ms - start_ms) / 1000.0

    bin_chunk = bytearray(raw[20 + jlen + 8 :])
    accessors = g["accessors"]
    buffer_views = g["bufferViews"]

    def read_acc(idx: int) -> np.ndarray:
        a = accessors[idx]
        bv = buffer_views[a["bufferView"]]
        off = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
        cnt = a["count"]
        width = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[a["type"]]
        arr = np.frombuffer(bin_chunk, dtype=np.float32, count=cnt * width, offset=off).copy()
        return arr.reshape((cnt, width)) if width > 1 else arr

    def append_acc(arr: np.ndarray, acc_type: str, with_minmax: bool = False) -> int:
        arr = np.ascontiguousarray(arr, dtype=np.float32)
        pad = (4 - (len(bin_chunk) % 4)) % 4
        if pad:
            bin_chunk.extend(b"\x00" * pad)
        offset = len(bin_chunk)
        data = arr.tobytes()
        bin_chunk.extend(data)
        bv_idx = len(buffer_views)
        buffer_views.append({"buffer": 0, "byteOffset": offset, "byteLength": len(data)})
        acc: dict = {
            "bufferView": bv_idx,
            "componentType": 5126,
            "count": int(arr.shape[0]),
            "type": acc_type,
        }
        if with_minmax:
            acc["min"] = [float(np.min(arr))]
            acc["max"] = [float(np.max(arr))]
        acc_idx = len(accessors)
        accessors.append(acc)
        return acc_idx

    trimmed_samplers = 0
    for anim in anims:
        dur = seq_durations.get(anim["name"])
        if dur is None or dur <= 0:
            continue
        sampler_paths: dict[int, str] = {}
        for ch in anim.get("channels", []):
            sampler_paths[ch["sampler"]] = ch["target"]["path"]

        for s_idx, s in enumerate(anim.get("samplers", [])):
            times = read_acc(s["input"])
            if times.shape[0] == 0 or float(times[-1]) <= dur + 1e-3:
                continue
            vals = read_acc(s["output"])
            out_type = accessors[s["output"]]["type"]
            is_quat = sampler_paths.get(s_idx) == "rotation"

            keep = times < dur - 1e-5
            kept_t = times[keep]
            kept_v = vals[keep]

            idx_after = int(np.searchsorted(times, dur))
            if idx_after == 0:
                end_v = vals[0].copy()
            elif idx_after >= len(times):
                end_v = vals[-1].copy()
            else:
                t0, t1 = float(times[idx_after - 1]), float(times[idx_after])
                v0, v1 = vals[idx_after - 1].astype(np.float64), vals[idx_after].astype(np.float64)
                alpha = 0.0 if t1 <= t0 else (dur - t0) / (t1 - t0)
                if is_quat:
                    if float(np.dot(v0, v1)) < 0.0:
                        v1 = -v1
                    q = (1.0 - alpha) * v0 + alpha * v1
                    n = float(np.linalg.norm(q))
                    end_v = (q / n if n > 1e-9 else np.array([0.0, 0.0, 0.0, 1.0])).astype(np.float32)
                else:
                    end_v = ((1.0 - alpha) * v0 + alpha * v1).astype(np.float32)

            if len(kept_t) == 0:
                new_t = np.array([0.0, dur], dtype=np.float32)
                new_v = np.stack([vals[0], end_v], axis=0)
            else:
                new_t = np.concatenate([kept_t, np.array([dur], dtype=np.float32)])
                new_v = np.concatenate([kept_v, end_v[None, ...]], axis=0)

            s["input"] = append_acc(new_t, "SCALAR", with_minmax=True)
            s["output"] = append_acc(new_v, out_type, with_minmax=False)
            trimmed_samplers += 1

    if trimmed_samplers == 0:
        return 0

    pad = (4 - (len(bin_chunk) % 4)) % 4
    if pad:
        bin_chunk.extend(b"\x00" * pad)
    g["buffers"][0]["byteLength"] = len(bin_chunk)
    json_bytes = json.dumps(g, separators=(",", ":")).encode("utf-8")
    jpad = (4 - (len(json_bytes) % 4)) % 4
    if jpad:
        json_bytes += b" " * jpad

    total_len = 12 + 8 + len(json_bytes) + 8 + len(bin_chunk)
    out = bytearray()
    out.extend(struct.pack("<4sII", b"glTF", 2, total_len))
    out.extend(struct.pack("<II", len(json_bytes), 0x4E4F534A))
    out.extend(json_bytes)
    out.extend(struct.pack("<II", len(bin_chunk), 0x004E4942))
    out.extend(bin_chunk)
    glb_path.write_bytes(bytes(out))
    return trimmed_samplers


SFX_TARGETS: dict[str, str] = {
    # Terran Combat Weapons & Abilities
    "rifle": "mods/liberty.sc2mod/base.sc2assets/assets/sounds/terran/marine/marine_attacklaunch0.wav",
    "stimpack": "mods/liberty.sc2mod/base.sc2assets/assets/sounds/terran/marine/marine_stimpack0.wav",
    "grenade": "mods/liberty.sc2mod/base.sc2assets/assets/sounds/terran/marauder/marauder_attacklaunch0.wav",
    "tank": "mods/liberty.sc2mod/base.sc2assets/assets/sounds/terran/siegetank/siegetank_attacklaunch0.wav",
    "siege": "mods/liberty.sc2mod/base.sc2assets/assets/sounds/terran/siegetank/siegetank_siegeattacklaunch0.wav",
    "flame": "mods/liberty.sc2mod/base.sc2assets/assets/sounds/terran/hellion/hellion_attacklaunch0.wav",
    "snipe": "mods/liberty.sc2mod/base.sc2assets/assets/sounds/terran/ghost/ghost_snipeattacklaunch.wav",
    "emp": "mods/liberty.sc2mod/base.sc2assets/assets/sounds/terran/ghost/ghost_empattackimpact0.wav",
    "heal": "mods/liberty.sc2mod/base.sc2assets/assets/sounds/terran/medivac/medivac_healstart.wav",
    "missile": "mods/liberty.sc2mod/base.sc2assets/assets/sounds/terran/viking/viking_fighterattacklaunch0.wav",
    "laser": "mods/liberty.sc2mod/base.sc2assets/assets/sounds/terran/battlecruiser/battlecruiser_attacklaunch0.wav",
    "yamato": "mods/liberty.sc2mod/base.sc2assets/assets/sounds/terran/battlecruiser/battlecruiser_yamatoattacklaunch0.wav",
    "scanner": "mods/liberty.sc2mod/base.sc2assets/assets/sounds/terran/orbitalcommand/orbitalcommand_scannersweep.wav",
    "explode": "mods/liberty.sc2mod/base.sc2assets/assets/sounds/terran/marauder/marauder_explode0.wav",
    # Authentic SC2 Battle.net Glue Out-of-Game UI Cues
    "ui_click": "mods/liberty.sc2mod/base.sc2assets/assets/sounds/uni/ui/battlenet_ui/ui_bnetdefaultclick.wav",
    "ui_hover": "mods/liberty.sc2mod/base.sc2assets/assets/sounds/uni/ui/battlenet_ui/ui_bnetselect02_1.wav",
    "ui_nav": "mods/liberty.sc2mod/base.sc2assets/assets/sounds/uni/ui/battlenet_ui/ui_bnetpaneltransition.wav",
    "ui_play": "mods/liberty.sc2mod/base.sc2assets/assets/sounds/uni/ui/battlenet_ui/ui_bnet_gamemodebig.ogg",
    "ui_popup": "mods/liberty.sc2mod/base.sc2assets/assets/sounds/uni/ui/battlenet_ui/ui_bnetwindowopen.wav",
    "ui_score": "mods/liberty.sc2mod/base.sc2assets/assets/sounds/uni/ui/battlenet_ui/ui_bnet_scorescreenwipe1.ogg",
    "ui_error": "mods/liberty.sc2mod/base.sc2assets/assets/sounds/uni/ui/battlenet_ui/ui_bnetselectnegative_1.wav",
}

# Tuple spec: (casc_path, max_side, fmt, transform_mode)
# transform_mode:
#   "raw"        -> standard RGBA (for PNG) or RGB (for WEBP)
#   "endcap_top" -> crop top half (0, 0, W, H//2) of Blizzard EndCap button texture so 45-deg chamfers work 1:1 with CSS border-image
#   "logo_alpha" -> crop golden STARCRAFT II crest from black loading screen and extract clean luminance alpha
#   "rgb_opaque" -> force RGB (ignore DDS alpha channel, e.g. mainmenuplanetcolor.dds where alpha is night mask)
#   "alpha_glow" -> extract inverted DDS ocean/night alpha channel into glowing warm lava/city-lights map
UI_TARGETS: dict[str, tuple[str, int, str, str]] = {
    # 1. Battle.net Top Navigation Chrome (ScreenNavigationSC2)
    "topnav_bg": ("mods/core.sc2mod/base.sc2assets/assets/textures/ui_battlenet_glues_topnav_bg.dds", 128, "png", "raw"),
    "topnav_hex": ("mods/core.sc2mod/base.sc2assets/assets/textures/ui_battlenet_glues_topnav_hexpattern.dds", 64, "png", "raw"),
    "topnav_divider": ("mods/core.sc2mod/base.sc2assets/assets/textures/ui_battlenet_glues_topnav_buttondivider.dds", 128, "png", "raw"),
    "topnav_hover": ("mods/core.sc2mod/base.sc2assets/assets/textures/ui_battlenet_glues_topnav_buttonhover.dds", 128, "png", "raw"),
    "topnav_selected": ("mods/core.sc2mod/base.sc2assets/assets/textures/ui_battlenet_glues_topnav_buttonselected.dds", 320, "png", "raw"),
    "topnav_selected_line": ("mods/core.sc2mod/base.sc2assets/assets/textures/ui_battlenet_glues_topnav_buttonselectedline.dds", 340, "png", "raw"),
    "topnav_home_up": ("mods/core.sc2mod/base.sc2assets/assets/textures/ui_battlenet_glues_topnav_home.dds", 64, "png", "raw"),
    "topnav_home_over": ("mods/core.sc2mod/base.sc2assets/assets/textures/ui_battlenet_glues_topnav_home_hover.dds", 64, "png", "raw"),
    "topnav_home_sel": ("mods/core.sc2mod/base.sc2assets/assets/textures/ui_battlenet_glues_topnav_home_selected.dds", 64, "png", "raw"),

    # 2. Multi-State Chamfered SC2 Buttons (Cropped EndCap Top-Half)
    "btn_orange_up": ("mods/core.sc2mod/base.sc2assets/assets/textures/ui_battlenet_glues_bluebuttons_alternate_largeup.dds", 288, "png", "endcap_top"),
    "btn_orange_over": ("mods/core.sc2mod/base.sc2assets/assets/textures/ui_battlenet_glues_bluebuttons_alternate_largeover.dds", 288, "png", "endcap_top"),
    "btn_orange_down": ("mods/core.sc2mod/base.sc2assets/assets/textures/ui_battlenet_glues_bluebuttons_alternate_largedown.dds", 288, "png", "endcap_top"),
    "btn_orange_disabled": ("mods/core.sc2mod/base.sc2assets/assets/textures/ui_battlenet_glues_bluebuttons_alternate_largedisabled.dds", 288, "png", "endcap_top"),

    "btn_blue_large_up": ("mods/core.sc2mod/base.sc2assets/assets/textures/ui_battlenet_glues_bluebuttons_largeup.dds", 288, "png", "endcap_top"),
    "btn_blue_large_over": ("mods/core.sc2mod/base.sc2assets/assets/textures/ui_battlenet_glues_bluebuttons_largeover.dds", 288, "png", "endcap_top"),
    "btn_blue_large_down": ("mods/core.sc2mod/base.sc2assets/assets/textures/ui_battlenet_glues_bluebuttons_largedown.dds", 288, "png", "endcap_top"),

    "btn_blue_med_up": ("mods/core.sc2mod/base.sc2assets/assets/textures/ui_battlenet_glues_bluebuttons_mediumup.dds", 204, "png", "endcap_top"),
    "btn_blue_med_over": ("mods/core.sc2mod/base.sc2assets/assets/textures/ui_battlenet_glues_bluebuttons_mediumover.dds", 204, "png", "endcap_top"),
    "btn_blue_med_down": ("mods/core.sc2mod/base.sc2assets/assets/textures/ui_battlenet_glues_bluebuttons_mediumdown.dds", 204, "png", "endcap_top"),
    "btn_blue_med_sel": ("mods/core.sc2mod/base.sc2assets/assets/textures/ui_battlenet_glues_bluebuttons_mediumselected.dds", 204, "png", "endcap_top"),

    "btn_blue_small_up": ("mods/core.sc2mod/base.sc2assets/assets/textures/ui_battlenet_glues_bluebuttons_smallup.dds", 142, "png", "endcap_top"),
    "btn_blue_small_over": ("mods/core.sc2mod/base.sc2assets/assets/textures/ui_battlenet_glues_bluebuttons_smallover.dds", 142, "png", "endcap_top"),
    "btn_blue_small_down": ("mods/core.sc2mod/base.sc2assets/assets/textures/ui_battlenet_glues_bluebuttons_smalldown.dds", 142, "png", "endcap_top"),

    # 3. Battle.net 9-Slice Metallic/Holo Containers, Borders, Radar Frame & List Items
    "panel_main_bg": ("mods/core.sc2mod/base.sc2assets/assets/textures/ui_battlenet_glues_pageassets_maincontainer.dds", 240, "png", "raw"),
    "panel_section_bg": ("mods/core.sc2mod/base.sc2assets/assets/textures/ui_battlenet_glues_pageassets_mediumsectionbg.dds", 160, "png", "raw"),
    "panel_border": ("mods/core.sc2mod/base.sc2assets/assets/textures/ui_battlenet_glues_pageassets_sectionborder_up.dds", 160, "png", "raw"),
    "panel_border_glow": ("mods/core.sc2mod/base.sc2assets/assets/textures/ui_battlenet_glues_pageassets_sectionglowborder.dds", 96, "png", "raw"),
    "portrait_frame": ("mods/core.sc2mod/base.sc2assets/assets/textures/sc2_ui_glues_pageassets_homeportraitframe.dds", 124, "png", "raw"),
    "map_frame": ("mods/core.sc2mod/base.sc2assets/assets/textures/ui_battlenet_glue_frame_mapcontainer.dds", 300, "png", "raw"),
    "listitem_up": ("mods/core.sc2mod/base.sc2assets/assets/textures/ui_battlenet_glues_pageassets_listitem_normal.dds", 64, "png", "raw"),
    "listitem_over": ("mods/core.sc2mod/base.sc2assets/assets/textures/ui_battlenet_glues_pageassets_listitem_hover.dds", 64, "png", "raw"),
    "listitem_sel": ("mods/core.sc2mod/base.sc2assets/assets/textures/ui_battlenet_glues_pageassets_listitem_selected.dds", 64, "png", "raw"),

    # 4. Official SC2 Wordmark, Home Mode Art, Campaign Trilogy Art/Headers & Versus Race Plates
    "sc2_logo": ("mods/core.sc2mod/base.sc2assets/assets/textures/ui_glues_voidlogoloadingscreen.dds", 420, "png", "logo_alpha"),
    "home_art_campaign": ("mods/core.sc2mod/base.sc2assets/assets/textures/ui_battlenet_glues_pageassets_homepanel_campaignupgrade.dds", 360, "webp", "rgb_opaque"),
    "race_art_terran": ("mods/core.sc2mod/base.sc2assets/assets/textures/ui_battlenet_glues_pageassets_homepanel_multiplayer_terr.dds", 360, "webp", "rgb_opaque"),
    "race_art_zerg": ("mods/core.sc2mod/base.sc2assets/assets/textures/ui_battlenet_glues_pageassets_homepanel_multiplayer_zerg.dds", 360, "webp", "rgb_opaque"),
    "race_art_protoss": ("mods/core.sc2mod/base.sc2assets/assets/textures/ui_battlenet_glues_pageassets_homepanel_multiplayer_prot.dds", 360, "webp", "rgb_opaque"),

    "camp_raynor": ("mods/core.sc2mod/base.sc2assets/assets/textures/ui_homepanel_commander_raynor.dds", 500, "webp", "rgb_opaque"),
    "camp_kerrigan": ("mods/core.sc2mod/base.sc2assets/assets/textures/ui_homepanel_commander_kerrigan.dds", 500, "webp", "rgb_opaque"),
    "camp_artanis": ("mods/core.sc2mod/base.sc2assets/assets/textures/ui_homepanel_commander_artanis.dds", 500, "webp", "rgb_opaque"),
    "camp_header_liberty": ("mods/core.sc2mod/base.sc2assets/assets/textures/ui_battlenet_glue_campaign_purchase_logo_liberty.dds", 480, "png", "raw"),
    "camp_header_swarm": ("mods/core.sc2mod/base.sc2assets/assets/textures/ui_battlenet_glue_campaign_purchase_logo_swarm.dds", 480, "png", "raw"),
    "camp_header_void": ("mods/core.sc2mod/base.sc2assets/assets/textures/ui_battlenet_glue_campaign_purchase_logo_void.dds", 480, "png", "raw"),
    "camp_aura": ("mods/core.sc2mod/base.sc2assets/assets/textures/ui_battlenet_glue_campaign_floatingraceicon_background.dds", 320, "png", "raw"),
    "camp_divider": ("mods/core.sc2mod/base.sc2assets/assets/textures/ui_battlenet_glue_campaign_floatingraceicon_divider.dds", 360, "png", "raw"),
    "camp_divider_hi": ("mods/core.sc2mod/base.sc2assets/assets/textures/ui_battlenet_glue_campaign_floatingraceicon_divider_highlight.dds", 360, "png", "raw"),
    "camp_border_line": ("mods/core.sc2mod/base.sc2assets/assets/textures/ui_battlenet_glue_campaign_panelborder.dds", 640, "png", "raw"),

    "crest_terran": ("mods/core.sc2mod/base.sc2assets/assets/textures/ui_battlenet_glue_campaign_floatingraceicon_terr.dds", 140, "png", "raw"),
    "crest_zerg": ("mods/core.sc2mod/base.sc2assets/assets/textures/ui_battlenet_glue_campaign_floatingraceicon_zerg.dds", 140, "png", "raw"),
    "crest_protoss": ("mods/core.sc2mod/base.sc2assets/assets/textures/ui_battlenet_glue_campaign_floatingraceicon_prot.dds", 140, "png", "raw"),
    "league_gm": ("mods/core.sc2mod/base.sc2assets/assets/textures/ui_glues_icons_league_matchmaking_grandmaster.dds", 112, "png", "raw"),

    # 5. Post-Match Score Screen Panoramic Splashes, Winged Divider & Category Icons
    "score_splash_victory": ("campaigns/liberty.sc2campaign/base.sc2assets/assets/textures/ui_scorescreen_splash_traynor01.dds", 880, "webp", "rgb_opaque"),
    "score_splash_defeat": ("campaigns/liberty.sc2campaign/base.sc2assets/assets/textures/ui_scorescreen_splash_thorner01.dds", 880, "webp", "rgb_opaque"),
    "victory_terran": ("mods/core.sc2mod/base.sc2assets/assets/textures/ui_gamemenu_victory_icons_terran.dds", 260, "png", "raw"),
    "score_ornament": ("campaigns/swarm.sc2campaign/base.sc2assets/assets/textures/ui_hots_shared_victorytitleholder.dds", 329, "png", "raw"),
    "score_cat_resource": ("mods/core.sc2mod/base.sc2assets/assets/textures/ui_scorescreen_categoryicon_resource.dds", 96, "png", "raw"),
    "score_cat_unit": ("mods/core.sc2mod/base.sc2assets/assets/textures/ui_scorescreen_categoryicon_unit.dds", 96, "png", "raw"),
    "score_cat_building": ("mods/core.sc2mod/base.sc2assets/assets/textures/ui_scorescreen_categoryicon_building.dds", 112, "png", "raw"),

    # 6. Authentic SC2 3D Main Menu Planet, Normal, Rings, Glow & Deep-Space Stardust
    "planet_color": ("mods/liberty.sc2mod/base.sc2assets/assets/textures/mainmenuplanetcolor.dds", 1024, "webp", "rgb_opaque"),
    "planet_normal": ("mods/liberty.sc2mod/base.sc2assets/assets/textures/mainmenuplanetnormal.dds", 512, "webp", "rgb_opaque"),
    "planet_glow": ("mods/liberty.sc2mod/base.sc2assets/assets/textures/mainmenuplanetglow.dds", 256, "png", "raw"),
    "planet_rings": ("mods/liberty.sc2mod/base.sc2assets/assets/textures/mainmenuplanetrings.dds", 512, "png", "raw"),
    "space_nebula": ("mods/core.sc2mod/base.sc2assets/assets/textures/mainmenuswarmnebula.dds", 768, "webp", "rgb_opaque"),
    "space_stardust": ("mods/liberty.sc2mod/base.sc2assets/assets/textures/mainmenustardust.dds", 768, "webp", "rgb_opaque"),
}


def transcode_sfx(src: Path, dst: Path) -> None:
    dst.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        [
            "ffmpeg", "-nostdin", "-loglevel", "error", "-y",
            "-i", str(src),
            "-af", "volume=-4dB",
            "-ac", "1", "-ar", "44100",
            "-c:a", "libmp3lame", "-b:a", "48k",
            str(dst),
        ],
        check=True,
    )


def convert_ui_tex(src: Path, dst: Path, max_side: int, fmt: str, mode: str) -> None:
    dst.parent.mkdir(parents=True, exist_ok=True)
    raw_im = Image.open(src)
    if mode == "endcap_top":
        rgba = raw_im.convert("RGBA")
        w, h = rgba.size
        img = rgba.crop((0, 0, w, h // 2))
    elif mode == "logo_alpha":
        rgb = raw_im.convert("RGB").crop((200, 180, 1720, 900))
        arr = np.array(rgb, dtype=np.float32)
        lum = np.max(arr, axis=2)
        alpha = np.clip((lum - 14.0) * 1.48, 0, 255).astype(np.uint8)
        out_rgba = np.dstack([np.clip(arr * 1.08, 0, 255).astype(np.uint8), alpha])
        img = Image.fromarray(out_rgba, mode="RGBA")
        bbox = img.getbbox()
        if bbox:
            img = img.crop(bbox)
    elif mode == "rgb_opaque":
        img = raw_im.convert("RGB")
    else:
        img = raw_im.convert("RGBA")

    w, h = img.size
    if max(w, h) > max_side:
        sc = max_side / float(max(w, h))
        img = img.resize((max(1, round(w * sc)), max(1, round(h * sc))), Image.Resampling.LANCZOS)

    if fmt == "webp":
        img.convert("RGB").save(dst, format="WEBP", quality=84)
    else:
        img.save(dst, format="PNG", optimize=True)


def main() -> None:
    resolver = m3_to_glb.CascAssetResolver()

    # 1. Trim animations on all 43 GLB models against their authoritative M3 sequences
    casc_to_pull: list[str] = []
    resolved_m3: list[tuple[str, Path | None, str | None]] = []
    for key, target in MODEL_TARGETS:
        _, local_p, casc_p = resolver.resolve_m3_target(target)
        resolved_m3.append((key, local_p, casc_p))
        if casc_p:
            casc_to_pull.append(casc_p)

    casc_to_pull.extend(SFX_TARGETS.values())
    casc_to_pull.extend(v[0] for v in UI_TARGETS.values())
    pulled = resolver.ensure_extracted(casc_to_pull)

    fixed_models = 0
    for key, local_p, casc_p in resolved_m3:
        m3_file = local_p if local_p else pulled[casc_p]
        glb_file = MODEL_OUT / f"{key}.glb"
        if glb_file.exists() and m3_file.exists():
            n = trim_glb_animations_to_m3(glb_file, m3_file)
            if n > 0:
                fixed_models += 1
                print(f"[ANIM-FIX] {key}.glb: trimmed {n} overflowing STC samplers")
    print(f"[ANIM-FIX] Done ({fixed_models} models updated)")

    # 2. Extract & transcode SC2 combat + Battle.net Glue UI SFX into lazy pack
    SFX_OUT.mkdir(parents=True, exist_ok=True)
    sfx_keys = sorted(SFX_TARGETS.keys())
    for k in sfx_keys:
        src = pulled[SFX_TARGETS[k]]
        dst = SFX_OUT / f"{k}.mp3"
        transcode_sfx(src, dst)

    sfx_pack_lines = ["// PLACEHOLDER_SC2: Lazy SC2 Terran weapon, ability, and Battle.net Glue UI SFX pack"]
    for i, k in enumerate(sfx_keys):
        sfx_pack_lines.append(f"import sfx_{i} from '../../../../assets/placeholder-sc2/terran/sfx/{k}.mp3'")
    sfx_pack_lines.append("\nexport default {")
    for i, k in enumerate(sfx_keys):
        sfx_pack_lines.append(f"  {k}: [sfx_{i}],")
    sfx_pack_lines.append("}\n")
    (PACK_SRC_OUT / "sfx-terran.ts").write_text("\n".join(sfx_pack_lines))
    print(f"[SFX] Ready: {len(sfx_keys)} clips -> src/presentation/sc2/packs/sfx-terran.ts")

    # 3. Extract & slice full SC2 Battle.net out-of-game UI skin + Koprulu 3D planet pack
    UI_OUT.mkdir(parents=True, exist_ok=True)
    ui_lines = ["// PLACEHOLDER_SC2: Full StarCraft II Battle.net Glue out-of-game UI skin & 3D main-menu planet pack"]
    ui_keys = sorted(UI_TARGETS.keys())
    total_ui_bytes = 0
    for i, k in enumerate(ui_keys):
        cp, max_side, fmt, mode = UI_TARGETS[k]
        dst = UI_OUT / f"{k}.{fmt}"
        convert_ui_tex(pulled[cp], dst, max_side, fmt, mode)
        total_ui_bytes += dst.stat().st_size
        ui_lines.append(f"import ui_{i} from '../../../assets/placeholder-sc2/terran/ui/{k}.{fmt}'")
    ui_lines.append("\nexport const sc2UiArt = {")
    for i, k in enumerate(ui_keys):
        ui_lines.append(f"  {k}: ui_{i},")
    ui_lines.append("} as const\n")
    ui_lines.append(
        "let installed = false\n"
        "export function installSc2UiSkin(): void {\n"
        "  if (installed || typeof document === 'undefined') return\n"
        "  installed = true\n"
        "  const rules: string[] = []\n"
        "  for (const [k, url] of Object.entries(sc2UiArt)) {\n"
        "    rules.push(`--sc2-${k.replaceAll('_', '-')}:url(\"${url}\");`)\n"
        "  }\n"
        "  const tag = document.createElement('style')\n"
        "  tag.id = 'sc2-ui-skin-vars'\n"
        "  tag.textContent = `:root{${rules.join('')}}`\n"
        "  document.head.append(tag)\n"
        "}\n"
    )
    (SC2_PRES_OUT / "ui-art.ts").write_text("\n".join(ui_lines))
    print(f"[UI-ART] Ready: {len(ui_keys)} textures ({total_ui_bytes / 1024:.1f} KB) -> src/presentation/sc2/ui-art.ts")


if __name__ == "__main__":
    main()
