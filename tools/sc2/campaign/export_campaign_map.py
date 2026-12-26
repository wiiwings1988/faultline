#!/usr/bin/env python3
"""
PLACEHOLDER_SC2: StarCraft II Campaign `.SC2Map` Offline Exporter.

Reads any campaign map directly from `参考/sc2-casc/` using `参考/tools/casc_tool` and emits:
  1. Lazy map data pack: `src/presentation/sc2/campaign-packs/<id>-map.ts`
     (terrain walk/elevation/ramps/water/heights, placed units, points, regions, cameras,
      simplified Chinese + English strings, tileset -> biome mapping)
  2. Lazy bilingual voice packs:
     `src/presentation/sc2/campaign-packs/<id>-voices-zh.ts`
     `src/presentation/sc2/campaign-packs/<id>-voices-en.ts`
     (with raw `.ogg` clips extracted into `assets/placeholder-sc2/campaign/<id>/voices/{zh,en}/`)
  3. Transpiled pure-TS 20 Hz coroutine script:
     `src/domain/sc2-campaign/missions/<id>.generated.ts`
"""
from __future__ import annotations

import argparse
import base64
import json
import math
import re
import shutil
import struct
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET
import zlib
from pathlib import Path
from typing import Any

SCRIPT_DIR = Path(__file__).resolve().parent
ROOT = SCRIPT_DIR.parents[2]
CASC_DIR = ROOT / "参考/sc2-casc"
CASC_TOOL = ROOT / "参考/tools/casc_tool"
CASC_LIST = ROOT / "参考/sc2-placeholder/data/casc_all_files.txt"

sys.path.insert(0, str(SCRIPT_DIR))
from tc2sc import tc_to_sc  # noqa: E402
from transpile_galaxy import transpile_galaxy_file  # noqa: E402

SC2_GRID_SCALE = 32.0  # 1 SC2 tile = 32 Faultline world units (= 2x2 FieldSurvey 16-wu cells)

TILESET_TO_BIOME: dict[str, str] = {
    "MarSara": "badlands",
    "Redstone": "volcanic",
    "Char": "volcanic",
    "Typhon": "volcanic",
    "Agria": "jungle",
    "BelShir": "jungle",
    "Haven": "jungle",
    "Meinhoff": "badlands",
    "Monlyth": "desert",
    "Xil": "desert",
    "Tarsonis": "facility",
    "PortZion": "badlands",
    "Valhalla": "facility",
    "Korhal": "facility",
    "Castanar": "facility",
    "NewFolsom": "volcanic",
    "Avernus": "orbital",
    "Tyrador": "orbital",
    "BraxisAlpha": "glacier",
    "Ulnar": "twilight",
    "Ulaan": "twilight",
    "ZhakulDas": "twilight",
    "Aiur": "jungle",
    "Shakuras": "twilight",
}


def load_casc_index() -> list[str]:
    paths: list[str] = []
    with CASC_LIST.open(encoding="utf-8", errors="ignore") as f:
        for line in f:
            if "[unavailable]" in line:
                continue
            parts = line.strip().split()
            if len(parts) >= 2:
                paths.append(parts[1].replace("\\", "/"))
    return paths


def find_map_prefix(casc_paths: list[str], mission_id: str) -> str:
    needle = f"/{mission_id.lower()}.sc2map/"
    for p in casc_paths:
        low = p.lower()
        idx = low.find(needle)
        if idx != -1 and low.startswith("campaigns/"):
            return p[: idx + len(needle) - 1]
    raise FileNotFoundError(f"Campaign map {mission_id}.SC2Map not found in CASC index")


def casc_batch_extract(paths: list[str], out_dir: Path) -> None:
    if not paths:
        return
    out_dir.mkdir(parents=True, exist_ok=True)
    lst = out_dir / "_extract_list.txt"
    lst.write_text("\n".join(paths) + "\n", encoding="utf-8")
    res = subprocess.run(
        [str(CASC_TOOL), "batch", str(CASC_DIR), str(lst), str(out_dir)],
        capture_output=True,
        text=True,
        check=True,
    )
    if res.stderr.strip():
        print(res.stderr.strip())


def parse_localized_strings(path: Path) -> dict[str, str]:
    out: dict[str, str] = {}
    if not path.exists():
        return out
    for raw in path.read_text(encoding="utf-8-sig", errors="replace").splitlines():
        if "=" not in raw:
            continue
        k, v = raw.split("=", 1)
        k = k.strip()
        # SC2 zhTW strings often include ` /// English comment` suffix
        if " /// " in v:
            v = v.split(" /// ", 1)[0]
        # Strip SC2 rich-text tags like <c val="...">...</c>, <s ...>, <n/>
        v = v.replace("<n/>", "\n").replace("<n />", "\n")
        v = re.sub(r"</?(?:c|s|d|img|a)\b[^>]*>", "", v)
        out[k] = v.strip()
    return out


def parse_terrain(map_dir: Path) -> dict[str, Any]:
    txml = (map_dir / "t3terrain.xml").read_text(encoding="utf-8", errors="replace")
    m_ts = re.search(r'tileSet="([^"]+)"', txml)
    tileset = m_ts.group(1) if m_ts else "MarSara"

    clif_raw = (map_dir / "t3syncclifflevel").read_bytes()
    _, _, w, h = struct.unpack_from("<4sIII", clif_raw, 0)
    clif_vals = struct.unpack_from(f"<{w * h}H", clif_raw, 32)

    cf_raw = (map_dir / "t3cellflags").read_bytes()
    cf_vals = cf_raw[32 : 32 + w * h]

    # Sync heightmap: (w+1) x (h+1) int32 fixed point (/4096) at offset 64
    smap_raw = (map_dir / "t3syncheightmap").read_bytes()
    _, _, sw, sh = struct.unpack_from("<4sIII", smap_raw, 0)
    smap_off = len(smap_raw) - sw * sh * 4
    smap_vals = struct.unpack_from(f"<{sw * sh}i", smap_raw, smap_off)

    # Extract Bridge doodads (e.g. TRaynor03 East/West bridges over lvl=0 gorges) so bridge decks are walkable!
    bridges: list[tuple[float, float, float]] = []
    obj_path = map_dir / "objects"
    if obj_path.exists():
        try:
            oroot = ET.parse(obj_path).getroot()
            for el in oroot:
                if el.tag != "ObjectDoodad":
                    continue
                dtype = el.attrib.get("Type", "")
                if "bridge" in dtype.lower():
                    pos = [float(v) for v in el.attrib.get("Position", "0,0,0").split(",")]
                    rot = float(el.attrib.get("Rotation", "0"))
                    bridges.append((pos[0], pos[1], rot))
        except Exception:
            pass

    # Pre-decode per-tile SC2 cliff level and ramp flags
    tile_lvl = [min(7, clif_vals[i] >> 6) for i in range(w * h)]
    tile_ramp = [1 if (clif_vals[i] & 63) != 0 else 0 for i in range(w * h)]
    tile_walk = [1 if (tile_ramp[i] or tile_lvl[i] >= 1) else 0 for i in range(w * h)]

    # Block vertical cliff seams (adjacent tiles with different cliff level and neither tile on/adjacent to a ramp)
    tile_walk_final = list(tile_walk)
    for sy in range(h):
        for sx in range(w):
            i = sy * w + sx
            if not tile_walk[i] or tile_ramp[i]:
                continue
            near_ramp = False
            for dy in (-1, 0, 1):
                for dx in (-1, 0, 1):
                    nx, ny = sx + dx, sy + dy
                    if 0 <= nx < w and 0 <= ny < h and tile_ramp[ny * w + nx]:
                        near_ramp = True
                        break
                if near_ramp:
                    break
            if near_ramp:
                continue
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nx, ny = sx + dx, sy + dy
                if 0 <= nx < w and 0 <= ny < h:
                    ni = ny * w + nx
                    if not tile_ramp[ni] and tile_lvl[ni] != tile_lvl[i]:
                        tile_walk_final[i] = 0
                        break

    # Stamp walkable bridge decks across canyons (oriented along rot + pi/2)
    bridge_tiles: set[int] = set()
    for bx, by, rot in bridges:
        ux, uy = math.cos(rot + math.pi / 2.0), math.sin(rot + math.pi / 2.0)
        vx, vy = -uy, ux
        half_len, half_wid = 7.8, 3.0
        for sy in range(max(0, int(by - 10)), min(h, int(by + 11))):
            for sx in range(max(0, int(bx - 10)), min(w, int(bx + 11))):
                dx = (sx + 0.5) - bx
                dy = (sy + 0.5) - by
                along = abs(dx * ux + dy * uy)
                across = abs(dx * vx + dy * vy)
                if along <= half_len and across <= half_wid:
                    idx = sy * w + sx
                    tile_walk_final[idx] = 1
                    tile_ramp[idx] = 1
                    if tile_lvl[idx] == 0:
                        tile_lvl[idx] = 1
                    bridge_tiles.add(idx)

    # Convert to FieldSurvey 2x2 subcells per SC2 tile (step = 16 wu -> 1 SC2 tile = 32 wu)
    # Pad columns/rows up to multiple of 4 (and >= 128)
    cols = max(128, ((w * 2 + 3) // 4) * 4)
    rows = max(128, ((h * 2 + 3) // 4) * 4)
    n = cols * rows
    walk = bytearray(n)
    elevation = bytearray(n)
    ramps = bytearray(n)
    water = bytearray(n)

    # Flip Y: SC2 sy=0 is South -> Faultline row = (h - 1 - sy) * 2
    for sy in range(h):
        fy_base = (h - 1 - sy) * 2
        for sx in range(w):
            sidx = sy * w + sx
            lvl = tile_lvl[sidx]
            is_ramp = tile_ramp[sidx]
            is_walk = tile_walk_final[sidx]
            fx_base = sx * 2
            for dy in range(2):
                fy = fy_base + dy
                if fy >= rows:
                    continue
                row_off = fy * cols
                for dx in range(2):
                    fx = fx_base + dx
                    if fx >= cols:
                        continue
                    c = row_off + fx
                    walk[c] = is_walk
                    elevation[c] = lvl
                    ramps[c] = is_ramp

    # Compute continuous reference heights (uint16 quantized in 0.5 world units -> 0..32767 wu)
    # SC2 height unit: 1 cliff level = 2.0 SC2 height units -> Faultline 72 wu (36 wu per SC2 height unit)
    min_h = min(smap_vals) / 4096.0
    v_stride = cols + 1
    v_rows = rows + 1
    # Sample SC2 (w+1)x(h+1) onto (cols+1)x(rows+1) bilinearly
    heights_q = bytearray(v_stride * v_rows * 2)
    idx_out = 0
    for vr in range(v_rows):
        # Faultline vertex vr -> SC2 vertex sy = h - vr * 0.5
        sy_f = max(0.0, min(float(h), h - vr * 0.5))
        sy0 = min(h - 1, int(sy_f))
        fy_t = sy_f - sy0
        for vc in range(v_stride):
            sx_f = max(0.0, min(float(w), vc * 0.5))
            sx0 = min(w - 1, int(sx_f))
            fx_t = sx_f - sx0
            h00 = smap_vals[sy0 * sw + sx0] / 4096.0
            h10 = smap_vals[sy0 * sw + sx0 + 1] / 4096.0
            h01 = smap_vals[(sy0 + 1) * sw + sx0] / 4096.0
            h11 = smap_vals[(sy0 + 1) * sw + sx0 + 1] / 4096.0
            h_sc2 = (
                (h00 * (1.0 - fx_t) + h10 * fx_t) * (1.0 - fy_t)
                + (h01 * (1.0 - fx_t) + h11 * fx_t) * fy_t
            )
            # Map SC2 sync heightmap (1 cliff level = 16.0 SC2 height units) to Faultline's 0..200 wu relief scale
            # (~56 wu per cliff level -> 3 levels = 168 wu, cleanly within FieldCamera's 210 wu ground raycast ceiling)
            h_wu = min(200.0, max(0.0, (h_sc2 - min_h) * 3.5))
            q = min(65535, int(round(h_wu * 4.0)))
            struct.pack_into("<H", heights_q, idx_out, q)
            idx_out += 2

    def pack_b64(buf: bytes | bytearray) -> str:
        return base64.b64encode(zlib.compress(bytes(buf), 9)).decode("ascii")

    return {
        "sc2Width": w,
        "sc2Height": h,
        "columns": cols,
        "rows": rows,
        "worldWidth": cols * 16,
        "worldHeight": rows * 16,
        "tileset": tileset,
        "biome": TILESET_TO_BIOME.get(tileset, "badlands"),
        "walkB64": pack_b64(walk),
        "elevationB64": pack_b64(elevation),
        "rampsB64": pack_b64(ramps),
        "waterB64": pack_b64(water),
        "heightsQ4B64": pack_b64(heights_q),
    }


def sc2_to_world(sx: float, sy: float, sc2_h: int) -> tuple[float, float]:
    return (round(sx * SC2_GRID_SCALE, 2), round((sc2_h - sy) * SC2_GRID_SCALE, 2))


DOODAD_TYPE_TO_KEY: dict[str, str] = {
    "ColonistHutDoodad": "dood_colonist_hut",
    "ColonistHut": "dood_colonist_hut",
    "ColonistHutBurntOut": "dood_colonist_hut_burnt",
    "Garage": "dood_garage",
    "GarageLarge": "dood_garage_large",
    "StoreFrontCityProps": "dood_storefront",
    "ChainLinkFenceDiagonal": "dood_fence_diag",
    "ChainLinkFenceStraight": "dood_fence_diag",
    "ChainLinkFencePost": "dood_fence_post",
    "ColonistSandbagsCarried": "dood_sandbags",
    "NewFolsomSandbags": "dood_sandbags_nf",
    "SpacePlatformBarrier": "dood_barrier",
    "BraxisAlphaBarrels": "dood_barrels",
    "Barrels": "dood_barrels",
    "PipesCorner": "dood_pipes_corner",
    "PipesLong": "dood_pipes_long",
    "PipesStack": "dood_pipes_long",
    "WaterTank": "dood_water_tank",
    "WaterTankTall": "dood_water_tank_tall",
    "Streetlight": "dood_streetlight",
    "CivilianCars": "dood_car",
    "Crate": "dood_crate",
    "SignsWarning": "dood_sign_warning",
    "Outhouse": "dood_outhouse",
    "PowerLine": "dood_powerline",
    "MarSaraTree": "dood_tree",
    "MarSaraTreeDead": "dood_tree",
    "MarSaraCactus": "dood_cactus",
    "MarSaraSkeletonLarge": "dood_skeleton_large",
    "MarSaraSkeletonSmall": "dood_skeleton_small",
    "RockFormationLarge": "dood_rock_formation",
}


def parse_objects(map_dir: Path, sc2_h: int) -> dict[str, Any]:
    root = ET.parse(map_dir / "objects").getroot()
    units: list[dict[str, Any]] = []
    doodads: list[dict[str, Any]] = []
    points: dict[int, dict[str, Any]] = {}
    cameras: dict[int, dict[str, Any]] = {}

    for el in root:
        tag = el.tag
        if tag == "ObjectUnit":
            oid = int(el.attrib["Id"])
            utype = el.attrib.get("UnitType", "")
            player = int(el.attrib.get("Player", "0"))
            pos = [float(v) for v in el.attrib.get("Position", "0,0,0").split(",")]
            wx, wy = sc2_to_world(pos[0], pos[1], sc2_h)
            rot = float(el.attrib.get("Rotation", "0"))
            # Flip angle across Y axis
            angle = round(-rot, 4)
            scale_s = el.attrib.get("Scale", "1,1,1").split(",")
            scale = round(float(scale_s[0]), 3)
            units.append({
                "id": oid,
                "unitType": utype,
                "player": player,
                "x": wx,
                "y": wy,
                "angle": angle,
                **({"scale": scale} if abs(scale - 1.0) > 0.02 else {}),
            })
        elif tag == "ObjectPoint":
            oid = int(el.attrib["Id"])
            pos = [float(v) for v in el.attrib.get("Position", "0,0,0").split(",")]
            wx, wy = sc2_to_world(pos[0], pos[1], sc2_h)
            rot = float(el.attrib.get("Rotation", "0"))
            points[oid] = {
                "id": oid,
                "name": el.attrib.get("Name", ""),
                "x": wx,
                "y": wy,
                "angle": round(-rot, 4),
            }
        elif tag == "ObjectCamera":
            oid = int(el.attrib["Id"])
            raw_tgt = (
                el.attrib.get("CameraTarget")
                or el.attrib.get("Target")
                or el.attrib.get("Position")
                or "0,0"
            )
            tgt = [float(v) for v in raw_tgt.split(",")]
            wx, wy = sc2_to_world(tgt[0], tgt[1], sc2_h)
            dist = 34.0
            pitch = 56.0
            yaw = 90.0
            for val_el in list(el.findall("CameraValue")) + list(el.findall("Value")):
                k = val_el.attrib.get("Index") or val_el.attrib.get("Type")
                v = float(val_el.attrib.get("Value", "0"))
                if k == "Distance":
                    dist = v
                elif k == "Pitch":
                    pitch = v
                elif k == "Yaw":
                    yaw = v
            cameras[oid] = {
                "id": oid,
                "name": el.attrib.get("Name", ""),
                "x": wx,
                "y": wy,
                "distance": round(dist, 2),
                "pitch": round(pitch, 2),
                "yaw": round(yaw, 2),
            }
        elif tag == "ObjectDoodad":
            dtype = el.attrib.get("Type", "")
            dkey = DOODAD_TYPE_TO_KEY.get(dtype)
            if not dkey:
                continue
            pos = [float(v) for v in el.attrib.get("Position", "0,0,0").split(",")]
            wx, wy = sc2_to_world(pos[0], pos[1], sc2_h)
            rot = float(el.attrib.get("Rotation", "0"))
            scale_s = el.attrib.get("Scale", "1,1,1").split(",")
            scale = round(float(scale_s[0]), 2)
            doodads.append({
                "t": dkey,
                "x": round(wx, 1),
                "y": round(wy, 1),
                "r": round(-rot, 3),
                "s": scale,
            })

    return {"units": units, "doodads": doodads, "points": points, "cameras": cameras}


def parse_regions(map_dir: Path, sc2_h: int) -> dict[int, dict[str, Any]]:
    p = map_dir / "regions"
    if not p.exists():
        return {}
    root = ET.parse(p).getroot()
    regions: dict[int, dict[str, Any]] = {}
    for reg in root.findall("region"):
        rid = int(reg.attrib["id"])
        name_el = reg.find("name")
        name = name_el.attrib.get("value", "").strip('"') if name_el is not None else ""
        shapes: list[dict[str, Any]] = []
        for sh in reg.findall("shape"):
            stype = sh.attrib.get("type", "")
            neg = sh.find("negative") is not None
            if stype == "circle":
                c_el = sh.find("center")
                r_el = sh.find("radius")
                if c_el is None or r_el is None:
                    continue
                cx, cy = [float(v) for v in c_el.attrib["value"].split(",")]
                wx, wy = sc2_to_world(cx, cy, sc2_h)
                rad = round(float(r_el.attrib["value"]) * SC2_GRID_SCALE, 2)
                shapes.append({"type": "circle", "x": wx, "y": wy, "r": rad, **({"neg": True} if neg else {})})
            elif stype == "rect":
                q_el = sh.find("quad")
                if q_el is None:
                    continue
                x1, y1, x2, y2 = [float(v) for v in q_el.attrib["value"].split(",")]
                wx1, wy1 = sc2_to_world(x1, y1, sc2_h)
                wx2, wy2 = sc2_to_world(x2, y2, sc2_h)
                shapes.append({
                    "type": "rect",
                    "minX": min(wx1, wx2),
                    "minY": min(wy1, wy2),
                    "maxX": max(wx1, wx2),
                    "maxY": max(wy1, wy2),
                    **({"neg": True} if neg else {}),
                })
        regions[rid] = {"id": rid, "name": name, "shapes": shapes}
    return regions


def export_mission_voices(
    mission_id: str,
    galaxy_src: str,
    casc_paths: list[str],
    tmp_dir: Path,
) -> dict[str, list[str]]:
    """Extract all zhTW & enUS .ogg voice lines referenced by this mission's SoundLink calls."""
    slinks = sorted(set(re.findall(r'SoundLink\("([^"]+)"', galaxy_src)))
    slink_low = {s.lower(): s for s in slinks}

    # Index available campaign .ogg files by stem (lowercase) for zhTW and enUS
    by_loc: dict[str, dict[str, str]] = {"zh": {}, "en": {}}
    for cp in casc_paths:
        low = cp.lower()
        if not low.endswith(".ogg"):
            continue
        stem = low.rsplit("/", 1)[-1][:-4]
        if stem not in slink_low:
            continue
        if "/zhtw.sc2assets/" in low:
            by_loc["zh"][slink_low[stem]] = cp
        elif "/enus.sc2assets/" in low:
            by_loc["en"][slink_low[stem]] = cp

    to_extract = list(by_loc["zh"].values()) + list(by_loc["en"].values())
    casc_batch_extract(to_extract, tmp_dir)

    mid = mission_id.lower()
    exported: dict[str, list[str]] = {"zh": [], "en": []}
    voice_index: dict[str, str] = {}
    for loc in ("zh", "en"):
        voice_dir = ROOT / "assets/placeholder-sc2/campaign" / mid / "voices" / loc
        voice_dir.mkdir(parents=True, exist_ok=True)
        for sname, cpath in sorted(by_loc[loc].items()):
            src = tmp_dir / cpath
            if not src.exists():
                continue
            stem = sname.lower()
            dst = voice_dir / f"{stem}.ogg"
            shutil.copy2(src, dst)
            voice_index[stem] = sname
            exported[loc].append(sname)

    idx_path = ROOT / "assets/placeholder-sc2/campaign" / mid / "voices/_index.json"
    idx_path.parent.mkdir(parents=True, exist_ok=True)
    idx_path.write_text(json.dumps(voice_index, indent=2, ensure_ascii=False), encoding="utf-8")
    return exported


def export_mission(mission_id: str) -> None:
    mid = mission_id.lower()
    casc_paths = load_casc_index()
    prefix = find_map_prefix(casc_paths, mission_id)
    map_files = [p for p in casc_paths if p.lower().startswith(prefix.lower() + "/")]
    print(f"Exporting {mission_id} from {prefix} ({len(map_files)} files)...")

    with tempfile.TemporaryDirectory(prefix=f"sc2_export_{mid}_") as td:
        tmp = Path(td)
        casc_batch_extract(map_files, tmp)
        map_dir = tmp / prefix

        terrain = parse_terrain(map_dir)
        objs = parse_objects(map_dir, terrain["sc2Height"])
        regions = parse_regions(map_dir, terrain["sc2Height"])

        # Strings: zhTW -> Simplified Chinese + enUS fallback
        en_game = parse_localized_strings(map_dir / "enus.sc2data/localizeddata/gamestrings.txt")
        en_trig = parse_localized_strings(map_dir / "enus.sc2data/localizeddata/triggerstrings.txt")
        zh_game = parse_localized_strings(map_dir / "zhtw.sc2data/localizeddata/gamestrings.txt")
        zh_trig = parse_localized_strings(map_dir / "zhtw.sc2data/localizeddata/triggerstrings.txt")

        en_strings = {**en_trig, **en_game}
        zh_strings: dict[str, str] = {}
        for k, v in en_strings.items():
            raw_zh = zh_game.get(k) or zh_trig.get(k)
            zh_strings[k] = tc_to_sc(raw_zh) if raw_zh else v
        for k, v in {**zh_trig, **zh_game}.items():
            if k not in zh_strings:
                zh_strings[k] = tc_to_sc(v)

        # Also pull mission conversation subtitles & ConversationData.xml from Story campaign mod
        camp_root = prefix.split("/")[1].lower() if "/" in prefix else "liberty.sc2campaign"
        story_root = (
            "swarmstory.sc2campaign" if "swarm" in camp_root
            else "voidstory.sc2campaign" if "void" in camp_root
            else "libertystory.sc2campaign"
        )
        story_want = {
            f"campaigns/{story_root}/zhtw.sc2data/localizeddata/gamestrings.txt",
            f"campaigns/{story_root}/enus.sc2data/localizeddata/gamestrings.txt",
            f"campaigns/{camp_root}/zhtw.sc2data/localizeddata/gamestrings.txt",
            f"campaigns/{camp_root}/enus.sc2data/localizeddata/gamestrings.txt",
            f"campaigns/{story_root}/base.sc2data/gamedata/conversationdata.xml",
            f"campaigns/{camp_root}/base.sc2data/gamedata/conversationdata.xml",
        }
        story_files = [p for p in casc_paths if p.lower() in story_want]
        gal_path = map_dir / "mapscript.galaxy"
        gal_text = gal_path.read_text(encoding="utf-8", errors="replace")
        ref_keys = set(re.findall(r'StringExternal\("([^"]+)"\)', gal_text))
        slink_set = set(re.findall(r'SoundLink\("([^"]+)"', gal_text))

        if story_files:
            casc_batch_extract(story_files, tmp)
            # Index SoundLink -> Conversation text key from ConversationData.xml
            sound_to_text_key: dict[str, str] = {}
            for conv_rel in [
                f"campaigns/{story_root}/base.sc2data/gamedata/conversationdata.xml",
                f"campaigns/{camp_root}/base.sc2data/gamedata/conversationdata.xml",
            ]:
                cp = tmp / conv_rel
                if not cp.exists():
                    continue
                try:
                    croot = ET.fromstring(cp.read_text(encoding="utf-8", errors="replace"))
                except ET.ParseError:
                    continue
                for conv in croot.findall("CConversation"):
                    cid = conv.attrib.get("id", "")
                    for ln in conv.findall("Lines"):
                        snd_el = ln.find("Sound")
                        txt_el = ln.find("Text")
                        lid_el = ln.find("Id")
                        snd = snd_el.attrib.get("value") if snd_el is not None else None
                        lid = lid_el.attrib.get("value") if lid_el is not None else None
                        txt = (
                            txt_el.attrib.get("value")
                            if txt_el is not None
                            else (f"Conversation/{cid}/{lid}" if cid and lid else None)
                        )
                        if snd and txt:
                            sound_to_text_key[snd.lower()] = txt

            parsed_story_en: dict[str, str] = {}
            parsed_story_zh: dict[str, str] = {}
            for rel_loc, target_dict, pool_dict, convert in [
                (f"campaigns/{camp_root}/enus.sc2data/localizeddata/gamestrings.txt", en_strings, parsed_story_en, False),
                (f"campaigns/{story_root}/enus.sc2data/localizeddata/gamestrings.txt", en_strings, parsed_story_en, False),
                (f"campaigns/{camp_root}/zhtw.sc2data/localizeddata/gamestrings.txt", zh_strings, parsed_story_zh, True),
                (f"campaigns/{story_root}/zhtw.sc2data/localizeddata/gamestrings.txt", zh_strings, parsed_story_zh, True),
            ]:
                sp = tmp / rel_loc
                if not sp.exists():
                    continue
                parsed = parse_localized_strings(sp)
                pool_dict.update(parsed)
                for k in ref_keys:
                    if k in parsed and (k not in target_dict or not target_dict[k]):
                        target_dict[k] = tc_to_sc(parsed[k]) if convert else parsed[k]
                pfx = f"Conversation/{mission_id}/"
                for k, v in parsed.items():
                    if k.lower().startswith(pfx.lower()) or k.lower().startswith(f"sound/{mid}"):
                        if k not in target_dict:
                            target_dict[k] = tc_to_sc(v) if convert else v

            # Resolve every SoundLink referenced by the mission script -> authentic subtitle!
            for sl in slink_set:
                tk = sound_to_text_key.get(sl.lower())
                if not tk:
                    # Fallback: e.g. TRaynor01DominionMarine900027 -> Conversation/TRaynor01/Line00027
                    m_num = re.search(r"(\d{5})$", sl)
                    if m_num and sl.lower().startswith(mid):
                        cand = f"Conversation/{mission_id}/Line{m_num.group(1)}"
                        if cand in parsed_story_zh or cand in parsed_story_en:
                            tk = cand
                if tk:
                    if tk in parsed_story_zh and parsed_story_zh[tk]:
                        zh_strings[sl] = tc_to_sc(parsed_story_zh[tk])
                    if tk in parsed_story_en and parsed_story_en[tk]:
                        en_strings[sl] = parsed_story_en[tk]
                    if sl not in zh_strings and sl in en_strings:
                        zh_strings[sl] = en_strings[sl]

        def keep_key(k: str) -> bool:
            return (
                k in ref_keys
                or k.startswith("DocInfo/")
                or k.startswith("MapInfo/")
                or k in slink_set
            )

        zh_slim = {k: v for k, v in zh_strings.items() if keep_key(k)}
        en_slim = {k: v for k, v in en_strings.items() if keep_key(k)}

        # Transpile MapScript.galaxy -> pure TS 20 Hz coroutine module
        ts_mission_out = ROOT / "src/domain/sc2-campaign/missions" / f"{mid}.generated.ts"
        tstats = transpile_galaxy_file(gal_path, ts_mission_out, mission_id)
        print(f"  Transpiled Galaxy -> {ts_mission_out.relative_to(ROOT)}: {tstats}")

        # Export voices
        vstats = export_mission_voices(mission_id, gal_text, casc_paths, tmp)
        print(f"  Exported voices: zh={len(vstats['zh'])}, en={len(vstats['en'])}")

        # Emit external DLC map JSON (packaged into out/campaign-dlc/mission-<id>.cpk)
        payload = {
            "id": mission_id,
            "titleZh": zh_slim.get("DocInfo/Name", mission_id),
            "titleEn": en_slim.get("DocInfo/Name", mission_id),
            "terrain": terrain,
            "units": objs["units"],
            "doodads": objs["doodads"],
            "points": objs["points"],
            "cameras": objs["cameras"],
            "regions": regions,
            "stringsZh": zh_slim,
            "stringsEn": en_slim,
            "voicePackZh": f"campaign-dlc:voices/{mid}/zh",
            "voicePackEn": f"campaign-dlc:voices/{mid}/en",
        }
        map_json_out = ROOT / "assets/placeholder-sc2/campaign/maps" / f"{mid}.json"
        map_json_out.parent.mkdir(parents=True, exist_ok=True)
        map_json_out.write_text(
            json.dumps(payload, ensure_ascii=False, separators=(",", ":")),
            encoding="utf-8",
        )
        print(
            f"  Wrote map DLC JSON -> {map_json_out.relative_to(ROOT)} "
            f"({map_json_out.stat().st_size // 1024} KiB, "
            f"{len(objs['units'])} units, {len(objs['doodads'])} doodads, {len(objs['points'])} points, "
            f"{len(regions)} regions, {len(objs['cameras'])} cameras, "
            f"{len(zh_slim)} strings)"
        )


def main() -> None:
    ap = argparse.ArgumentParser(description="Export SC2 campaign .SC2Map into Web lazy packs + TS coroutines")
    ap.add_argument("--mission", default="TRaynor01", help="SC2 campaign map ID (e.g. TRaynor01)")
    args = ap.parse_args()
    export_mission(args.mission)


if __name__ == "__main__":
    main()
