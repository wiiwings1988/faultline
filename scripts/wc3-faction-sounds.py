#!/usr/bin/env python3
"""PLACEHOLDER_WC3. Offline 4-race building, harvest, advisor VO & tactical UI SFX builder.

Reads the local WC3 CASC archive/index read-only, extracts verified non-music, non-campaign
4-race construction, repair, cancel, collapse, wood/gold harvesting, racial advisor alerts,
and common tactical feedback SFX into .work/wc-fight-1228/faction-cache/, trims dead silence
with click-free micro-fades (never clipping spoken advisor syllables), encodes compact mono
MP3 data URIs, validates full disjointness against unit command/ready voices (.work/wc3/media.json),
P0 (.work/wc-p0-1228/sounds.json), and weapon/spell SFX (.work/wc-full-1228/extra-sounds.json),
and writes .work/wc-fight-1228/faction-sounds.json.
Never writes to shared reference directories, main StarCraft trunk, or runtime source files.
"""
from __future__ import annotations

import sys

sys.dont_write_bytecode = True

import base64
import hashlib
import json
import re
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
REF = ROOT / "参考"
CASC_DIR = REF / "wc3-casc"
CASC_TOOL = REF / "tools/casc_tool"
CASC_LIST = REF / "wc3-placeholder/data/casc_all_files.txt"
READONLY_RAW_DIRS = (
    REF / "wc3-placeholder/raw",
    ROOT / ".work/wc3/raw",
    ROOT / ".work/wc-full-1228/audio-cache/raw",
)

MEDIA_JSON = ROOT / ".work/wc3/media.json"
P0_JSON = ROOT / ".work/wc-p0-1228/sounds.json"
EXTRA_JSON = ROOT / ".work/wc-full-1228/extra-sounds.json"

OUT_DIR = ROOT / ".work/wc-fight-1228"
CACHE_DIR = OUT_DIR / "faction-cache"
RAW_CACHE = CACHE_DIR / "raw"
MP3_CACHE = CACHE_DIR / "mp3"
OUT_JSON = OUT_DIR / "faction-sounds.json"

SAMPLE_RATE = 44100
SFX_BITRATE = "56k"
VO_BITRATE = "48k"

# Fallback P0 keys in case .work/wc-p0-1228/sounds.json is absent on a clean checkout.
P0_FALLBACK_KEYS = frozenset(
    {
        "edem1",
        "edem2",
        "acidLaunch",
        "blade1",
        "blade2",
        "axe",
        "claw",
        "drop",
        "bomb",
        "acid",
        "lightning",
        "glaive",
        "pierce",
        "metal",
        "stone",
        "wood",
        "flesh",
    }
)

REQUIRED_RACES = ("wc_orc", "wc_human", "wc_undead", "wc_nightelf")
REQUIRED_RACE_ROLES = (
    "place",
    "build",
    "complete",
    "cancel",
    "upgrade",
    "wood",
    "gold",
    "minerals",
    "gas",
    "supply",
    "attack",
    "baseAttack",
    "ready",
    "buildStart",
    "repair",
    "buildingDeath",
    "research",
    "energy",
    "buildError",
    "placeRule",
    "mineLow",
    "mineCollapsed",
    "heroDies",
    "inventoryFull",
    "revive",
    "levelUp",
    "dissipate",
    "eviscerate",
    "error",
    "alarm",
    "click",
    "select",
    "uiCancel",
    "autocast",
    "chat",
    "pause",
    "rally",
    "move",
    "ping",
    "upkeep",
    "itemGet",
    "itemDrop",
    "potion",
    "scroll",
    "tome",
)

# Each spec entry is (casc_path_lowercase, max_dur_sec, is_voice).
# Spoken VO lines use is_voice=True so trailing consonants are never clipped and truncation raises an error.
FACTION_SOUND_SPECS: dict[str, list[tuple[str, float, bool]]] = {
    # --- Building Placement, Construction / Summon / Growth, Repair, Cancel & Collapse ---
    "buildPlace": [
        ("war3.w3mod:_hd.w3mod:sound/buildings/shared/buildingplacement.flac", 0.90, False),
    ],
    "orcBuild": [
        ("war3.w3mod:_hd.w3mod:sound/buildings/orc/orcbuildingbirthwhat1.flac", 1.50, False),
    ],
    "humanBuild": [
        ("war3.w3mod:_hd.w3mod:sound/buildings/shared/buildingconstruction.flac", 1.50, False),
    ],
    "undeadBirthStart": [
        ("war3.w3mod:sound/buildings/undead/undeadbuildingbirth1.flac", 1.50, False),
    ],
    "undeadBuild": [
        ("war3.w3mod:sound/buildings/undead/undeadbuildingbirthwhat1.flac", 1.55, False),
    ],
    "undeadBirthEnd": [
        ("war3.w3mod:sound/buildings/undead/undeadbuildingbirth4.flac", 1.45, False),
    ],
    "nightelfWorking": [
        ("war3.w3mod:_hd.w3mod:sound/buildings/nightelf/nightelfworking.flac", 1.40, False),
    ],
    "nightelfBuild": [
        ("war3.w3mod:_hd.w3mod:sound/buildings/nightelf/nightelfbuildingloop.flac", 1.50, False),
    ],
    "peonRepair": [
        ("war3.w3mod:abilities/spells/other/repair/peonrepair1.flac", 0.35, False),
        ("war3.w3mod:abilities/spells/other/repair/peonrepair2.flac", 0.35, False),
        ("war3.w3mod:abilities/spells/other/repair/peonrepair3.flac", 0.35, False),
    ],
    "undeadRestore": [
        ("war3.w3mod:abilities/spells/undead/restore/cityscapecrystallamploop1.flac", 1.15, False),
    ],
    "nightelfRenew": [
        ("war3.w3mod:abilities/spells/nightelf/renew/cityscapemagicrunesloop1.flac", 1.10, False),
    ],
    "orcCancel": [
        ("war3.w3mod:_hd.w3mod:sound/buildings/death/orcbuildingdeathsmall1.flac", 1.40, False),
    ],
    "humanCancel": [
        ("war3.w3mod:_hd.w3mod:sound/buildings/death/hcancelbuilding.flac", 1.40, False),
    ],
    "undeadCancel": [
        ("war3.w3mod:_hd.w3mod:sound/buildings/death/undeadbuildingdeathsmall.flac", 1.40, False),
    ],
    "nightelfCancel": [
        ("war3.w3mod:_hd.w3mod:sound/buildings/death/nightelfbuildingdeathsmall1.flac", 1.40, False),
    ],
    "orcCollapse": [
        ("war3.w3mod:_hd.w3mod:sound/buildings/death/buildingdeathlargeorc.flac", 1.60, False),
    ],
    "humanCollapse": [
        ("war3.w3mod:_hd.w3mod:sound/buildings/death/buildingdeathlargehuman.flac", 1.60, False),
    ],
    "undeadCollapse": [
        ("war3.w3mod:_hd.w3mod:sound/buildings/death/undeadbuildingdeathlarge1.flac", 1.60, False),
    ],
    "nightelfCollapse": [
        ("war3.w3mod:_hd.w3mod:sound/buildings/death/nightelfbuildingdeathlarge1.flac", 1.60, False),
    ],
    "ancientCollapse": [
        ("war3.w3mod:_hd.w3mod:sound/buildings/death/ancientuprootdeath1.flac", 1.60, False),
    ],

    # --- 4-Race Wood & Gold Harvesting ---
    "axeChop": [
        ("war3.w3mod:sound/units/combat/axemediumchopwood1.flac", 0.45, False),
        ("war3.w3mod:sound/units/combat/axemediumchopwood2.flac", 0.45, False),
        ("war3.w3mod:sound/units/combat/axemediumchopwood3.flac", 0.45, False),
    ],
    "ghoulChop": [
        ("war3.w3mod:_hd.w3mod:sound/units/combat/metalmediumslicewood1.flac", 0.65, False),
        ("war3.w3mod:_hd.w3mod:sound/units/combat/metalmediumslicewood2.flac", 0.70, False),
    ],
    "wispWood": [
        ("war3.w3mod:abilities/spells/nightelf/targetartlumber/wispharvestlumber1.flac", 1.30, False),
    ],
    "goldCoin": [
        ("war3.w3mod:sound/interface/receivegold.flac", 0.65, False),
    ],
    "acolyteMine": [
        ("war3.w3mod:abilities/spells/undead/undeadmine/acolytemining.flac", 1.40, False),
    ],
    "wispMine": [
        ("war3.w3mod:abilities/spells/nightelf/entanglemine/wispentanglemine.flac", 1.35, False),
    ],

    # --- 4-Race Building / Upgrade / Research Completion & Advisor Broadcasts (enUS, uncapped VO) ---
    "orcComplete": [
        ("war3.w3mod:_hd.w3mod:_locales/enus.w3mod:sound/buildings/orc/peonjobdone.flac", 4.0, True),
    ],
    "humanComplete": [
        ("war3.w3mod:_hd.w3mod:_locales/enus.w3mod:sound/buildings/human/peasantbuildingcomplete1.flac", 4.0, True),
    ],
    "undeadComplete": [
        ("war3.w3mod:_hd.w3mod:_locales/enus.w3mod:sound/buildings/undead/acolytebuildingcomplete1.flac", 4.0, True),
    ],
    "nightelfComplete": [
        ("war3.w3mod:_hd.w3mod:_locales/enus.w3mod:sound/buildings/nightelf/huntressbuildingcomplete1.flac", 4.0, True),
    ],
    "orcUpgrade": [
        ("war3.w3mod:_hd.w3mod:_locales/enus.w3mod:sound/buildings/orc/gruntupgradecomplete1.flac", 4.0, True),
    ],
    "humanUpgrade": [
        ("war3.w3mod:_hd.w3mod:_locales/enus.w3mod:sound/buildings/human/knightupgradecomplete1.flac", 4.0, True),
    ],
    "undeadUpgrade": [
        ("war3.w3mod:_hd.w3mod:_locales/enus.w3mod:sound/buildings/undead/necromancerupgradecomplete1.flac", 4.0, True),
    ],
    "nightelfUpgrade": [
        ("war3.w3mod:_hd.w3mod:_locales/enus.w3mod:sound/buildings/nightelf/sentinelupgradecomplete1.flac", 4.0, True),
    ],
    "orcResearch": [
        ("war3.w3mod:_hd.w3mod:_locales/enus.w3mod:sound/buildings/orc/gruntresearchcomplete1.flac", 4.0, True),
    ],
    "humanResearch": [
        ("war3.w3mod:_hd.w3mod:_locales/enus.w3mod:sound/buildings/human/knightresearchcomplete1.flac", 4.0, True),
    ],
    "undeadResearch": [
        ("war3.w3mod:_hd.w3mod:_locales/enus.w3mod:sound/buildings/undead/necromancerresearchcomplete1.flac", 4.0, True),
    ],
    "nightelfResearch": [
        ("war3.w3mod:_hd.w3mod:_locales/enus.w3mod:sound/buildings/nightelf/sentinelresearchcomplete1.flac", 4.0, True),
    ],
    "orcNoGold": [
        ("war3.w3mod:_hd.w3mod:_locales/enus.w3mod:sound/interface/warning/orc/gruntnogold1.flac", 4.0, True),
    ],
    "humanNoGold": [
        ("war3.w3mod:_hd.w3mod:_locales/enus.w3mod:sound/interface/warning/human/knightnogold1.flac", 4.0, True),
    ],
    "undeadNoGold": [
        ("war3.w3mod:_hd.w3mod:_locales/enus.w3mod:sound/interface/warning/undead/necromancernogold1.flac", 4.0, True),
    ],
    "nightelfNoGold": [
        ("war3.w3mod:_hd.w3mod:_locales/enus.w3mod:sound/interface/warning/nightelf/sentinelnogold1.flac", 4.0, True),
    ],
    "orcNoLumber": [
        ("war3.w3mod:_hd.w3mod:_locales/enus.w3mod:sound/interface/warning/orc/gruntnolumber1.flac", 4.0, True),
    ],
    "humanNoLumber": [
        ("war3.w3mod:_hd.w3mod:_locales/enus.w3mod:sound/interface/warning/human/knightnolumber1.flac", 4.0, True),
    ],
    "undeadNoLumber": [
        ("war3.w3mod:_hd.w3mod:_locales/enus.w3mod:sound/interface/warning/undead/necromancernolumber1.flac", 4.0, True),
    ],
    "nightelfNoLumber": [
        ("war3.w3mod:_hd.w3mod:_locales/enus.w3mod:sound/interface/warning/nightelf/sentinelnolumber1.flac", 4.0, True),
    ],
    "orcNoFood": [
        ("war3.w3mod:_hd.w3mod:_locales/enus.w3mod:sound/interface/warning/orc/gruntnofood1.flac", 4.0, True),
    ],
    "humanNoFood": [
        ("war3.w3mod:_hd.w3mod:_locales/enus.w3mod:sound/interface/warning/human/knightnofood1.flac", 4.0, True),
    ],
    "undeadNoFood": [
        ("war3.w3mod:_hd.w3mod:_locales/enus.w3mod:sound/interface/warning/undead/necromancernofood1.flac", 4.0, True),
    ],
    "nightelfNoFood": [
        ("war3.w3mod:_hd.w3mod:_locales/enus.w3mod:sound/interface/warning/nightelf/huntressnofood1.flac", 4.0, True),
    ],
    "orcNoMana": [
        ("war3.w3mod:_hd.w3mod:_locales/enus.w3mod:sound/interface/warning/orc/gruntnoenergy1.flac", 4.0, True),
    ],
    "humanNoMana": [
        ("war3.w3mod:_hd.w3mod:_locales/enus.w3mod:sound/interface/warning/human/knightnoenergy1.flac", 4.0, True),
    ],
    "undeadNoMana": [
        ("war3.w3mod:_hd.w3mod:_locales/enus.w3mod:sound/interface/warning/undead/necromancernoenergy1.flac", 4.0, True),
    ],
    "nightelfNoMana": [
        ("war3.w3mod:_hd.w3mod:_locales/enus.w3mod:sound/interface/warning/nightelf/sentinelnoenergy1.flac", 4.0, True),
    ],
    "orcAttack": [
        ("war3.w3mod:_hd.w3mod:_locales/enus.w3mod:sound/interface/warning/orc/gruntunitattack1.flac", 4.0, True),
    ],
    "humanAttack": [
        ("war3.w3mod:_hd.w3mod:_locales/enus.w3mod:sound/interface/warning/human/knightunitattack1.flac", 4.0, True),
    ],
    "undeadAttack": [
        ("war3.w3mod:_hd.w3mod:_locales/enus.w3mod:sound/interface/warning/undead/necromancerunitattack1.flac", 4.0, True),
    ],
    "nightelfAttack": [
        ("war3.w3mod:_hd.w3mod:_locales/enus.w3mod:sound/interface/warning/nightelf/sentinelunitattack1.flac", 4.0, True),
    ],
    "orcBaseAttack": [
        ("war3.w3mod:_hd.w3mod:_locales/enus.w3mod:sound/interface/warning/orc/grunttownattack1.flac", 4.0, True),
    ],
    "humanBaseAttack": [
        ("war3.w3mod:_hd.w3mod:_locales/enus.w3mod:sound/interface/warning/human/knighttownattack1.flac", 4.0, True),
    ],
    "undeadBaseAttack": [
        ("war3.w3mod:_hd.w3mod:_locales/enus.w3mod:sound/interface/warning/undead/necromancertownattack1.flac", 4.0, True),
    ],
    "nightelfBaseAttack": [
        ("war3.w3mod:_hd.w3mod:_locales/enus.w3mod:sound/interface/warning/nightelf/sentineltownattack1.flac", 4.0, True),
    ],
    "orcCantBuild": [
        ("war3.w3mod:_hd.w3mod:_locales/enus.w3mod:sound/interface/warning/orc/peoncannotbuildthere1.flac", 4.0, True),
    ],
    "humanCantBuild": [
        ("war3.w3mod:_hd.w3mod:_locales/enus.w3mod:sound/interface/warning/human/peasantcannotbuildthere1.flac", 4.0, True),
    ],
    "undeadCantBuild": [
        ("war3.w3mod:_hd.w3mod:_locales/enus.w3mod:sound/interface/warning/undead/acolytecannotbuildthere1.flac", 4.0, True),
    ],
    "nightelfCantBuild": [
        ("war3.w3mod:_hd.w3mod:_locales/enus.w3mod:sound/interface/warning/nightelf/huntresscannotbuildthere1.flac", 4.0, True),
    ],
    "undeadOffBlight": [
        ("war3.w3mod:_hd.w3mod:_locales/enus.w3mod:sound/interface/warning/undead/acolyteplacedoffblight1.flac", 4.5, True),
    ],
    "nightelfCantRoot": [
        ("war3.w3mod:_hd.w3mod:_locales/enus.w3mod:sound/interface/warning/nightelf/sentinelnorootthere1.flac", 4.0, True),
    ],
    "orcMineLow": [
        ("war3.w3mod:_hd.w3mod:_locales/enus.w3mod:sound/interface/warning/orc/gruntgoldminelow1.flac", 4.0, True),
    ],
    "humanMineLow": [
        ("war3.w3mod:_hd.w3mod:_locales/enus.w3mod:sound/interface/warning/human/knightgoldminelow1.flac", 4.0, True),
    ],
    "undeadMineLow": [
        ("war3.w3mod:_hd.w3mod:_locales/enus.w3mod:sound/interface/warning/undead/necromancergoldminenearlyempty1.flac", 4.0, True),
    ],
    "nightelfMineLow": [
        ("war3.w3mod:_hd.w3mod:_locales/enus.w3mod:sound/interface/warning/nightelf/huntressgoldminelow1.flac", 4.0, True),
    ],
    "orcMineCollapse": [
        ("war3.w3mod:_hd.w3mod:_locales/enus.w3mod:sound/interface/warning/orc/gruntgoldminecollapsed1.flac", 4.0, True),
    ],
    "humanMineCollapse": [
        ("war3.w3mod:_hd.w3mod:_locales/enus.w3mod:sound/interface/warning/human/knightgoldminecollapsed1.flac", 4.0, True),
    ],
    "undeadMineCollapse": [
        ("war3.w3mod:_hd.w3mod:_locales/enus.w3mod:sound/interface/warning/undead/necromancergoldminecollapsed1.flac", 4.0, True),
    ],
    "nightelfMineCollapse": [
        ("war3.w3mod:_hd.w3mod:_locales/enus.w3mod:sound/interface/warning/nightelf/huntressgoldminecollapsed1.flac", 4.0, True),
    ],
    "orcHeroDies": [
        ("war3.w3mod:_hd.w3mod:_locales/enus.w3mod:sound/interface/warning/orc/gruntherodies1.flac", 4.0, True),
    ],
    "humanHeroDies": [
        ("war3.w3mod:_hd.w3mod:_locales/enus.w3mod:sound/interface/warning/human/knightherodies1.flac", 4.0, True),
    ],
    "undeadHeroDies": [
        ("war3.w3mod:_hd.w3mod:_locales/enus.w3mod:sound/interface/warning/undead/necromancerherodies1.flac", 4.0, True),
    ],
    "nightelfHeroDies": [
        ("war3.w3mod:_hd.w3mod:_locales/enus.w3mod:sound/interface/warning/nightelf/sentinelherodies1.flac", 4.0, True),
    ],
    "orcBagFull": [
        ("war3.w3mod:_hd.w3mod:_locales/enus.w3mod:sound/interface/warning/orc/gruntinventoryfull1.flac", 4.0, True),
    ],
    "humanBagFull": [
        ("war3.w3mod:_hd.w3mod:_locales/enus.w3mod:sound/interface/warning/human/knightinventoryfull1.flac", 4.0, True),
    ],
    "undeadBagFull": [
        ("war3.w3mod:_hd.w3mod:_locales/enus.w3mod:sound/interface/warning/undead/necromancerinventoryfull1.flac", 4.0, True),
    ],
    "nightelfBagFull": [
        ("war3.w3mod:_hd.w3mod:_locales/enus.w3mod:sound/interface/warning/nightelf/sentinelinventoryfull1.flac", 4.0, True),
    ],

    # --- Hero Progression, Death/Dissipate Gaps, Burrow Battle Stations & Common Tactical UI ---
    "readyChime": [
        ("war3.w3mod:sound/interface/questactivatewhat1.flac", 0.60, False),
    ],
    "heroLevelUp": [
        ("war3.w3mod:abilities/spells/other/levelup/levelupcaster.flac", 1.75, False),
    ],
    "orcRevive": [
        ("war3.w3mod:abilities/spells/orc/reviveorc/reviveorc.flac", 1.75, False),
    ],
    "humanRevive": [
        ("war3.w3mod:abilities/spells/human/revivehuman/revivehuman.flac", 1.75, False),
    ],
    "undeadRevive": [
        ("war3.w3mod:abilities/spells/undead/reviveundead/reviveundead.flac", 1.75, False),
    ],
    "nightelfRevive": [
        ("war3.w3mod:abilities/spells/nightelf/revivenightelf/revivenightelf.flac", 1.75, False),
    ],
    "soulDissipate": [
        ("war3.w3mod:sound/units/human/humandissipate1.flac", 1.50, False),
    ],
    "undeadDissipate": [
        ("war3.w3mod:_hd.w3mod:sound/units/undead/dissipate/undeaddissipate2.flac", 1.55, False),
    ],
    "corpseExplode": [
        ("war3.w3mod:sound/units/death/artillerycorpseexplodedeath1.flac", 1.35, False),
    ],
    "orcBattleStations": [
        ("war3.w3mod:abilities/spells/orc/battlestations/orcburrowbattlestationswhat1.flac", 1.80, False),
    ],
    "uiError": [
        ("war3.w3mod:_hd.w3mod:sound/interface/error.flac", 0.65, False),
    ],
    "uiWarning": [
        ("war3.w3mod:_hd.w3mod:sound/interface/warning.flac", 1.45, False),
    ],
    "uiClick": [
        ("war3.w3mod:_hd.w3mod:sound/interface/mouseclick1.flac", 0.30, False),
    ],
    "uiSubselect": [
        ("war3.w3mod:sound/interface/subgroupselectionchange1.flac", 0.25, False),
    ],
    "uiCancelBtn": [
        ("war3.w3mod:_hd.w3mod:sound/interface/bigbuttonclick.flac", 0.42, False),
    ],
    "uiAutocast": [
        ("war3.w3mod:_hd.w3mod:sound/interface/autocastbuttonclick1.flac", 0.90, False),
    ],
    "uiChat": [
        ("war3.w3mod:_hd.w3mod:sound/interface/ingamechatwhat1.flac", 0.35, False),
    ],
    "uiPause": [
        ("war3.w3mod:_hd.w3mod:sound/interface/gamepause.flac", 0.85, False),
    ],
    "uiRally": [
        ("war3.w3mod:sound/interface/rallypointplace1.flac", 0.85, False),
    ],
    "uiWaypoint": [
        ("war3.w3mod:_hd.w3mod:sound/interface/waypointbling.flac", 0.40, False),
    ],
    "uiPing": [
        ("war3.w3mod:_hd.w3mod:sound/interface/mapping.flac", 1.20, False),
    ],
    "uiUpkeep": [
        ("war3.w3mod:sound/interface/upkeepring.flac", 1.30, False),
    ],
    "itemPickup": [
        ("war3.w3mod:sound/interface/pickupitem.flac", 0.30, False),
    ],
    "itemDrop": [
        ("war3.w3mod:_hd.w3mod:sound/interface/herodropitem1.flac", 0.65, False),
    ],
    "itemPotion": [
        ("war3.w3mod:abilities/spells/items/aima/manapotion.flac", 1.30, False),
    ],
    "itemScroll": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/items/aida/scrollofprotection.flac", 1.25, False),
    ],
    "itemTome": [
        ("war3.w3mod:abilities/spells/items/aiam/tomes.flac", 1.40, False),
    ],
}

COMMON_UI_ROLES: dict[str, str] = {
    "ready": "readyChime",
    "levelUp": "heroLevelUp",
    "eviscerate": "corpseExplode",
    "error": "uiError",
    "alarm": "uiWarning",
    "click": "uiClick",
    "select": "uiSubselect",
    "uiCancel": "uiCancelBtn",
    "autocast": "uiAutocast",
    "chat": "uiChat",
    "pause": "uiPause",
    "rally": "uiRally",
    "move": "uiWaypoint",
    "ping": "uiPing",
    "upkeep": "uiUpkeep",
    "itemGet": "itemPickup",
    "itemDrop": "itemDrop",
    "potion": "itemPotion",
    "scroll": "itemScroll",
    "tome": "itemTome",
}

RACE_ROUTES: dict[str, dict[str, str]] = {
    "wc_orc": {
        "place": "buildPlace",
        "build": "orcBuild",
        "complete": "orcComplete",
        "cancel": "orcCancel",
        "upgrade": "orcUpgrade",
        "wood": "axeChop",
        "gold": "goldCoin",
        "minerals": "orcNoGold",
        "gas": "orcNoLumber",
        "supply": "orcNoFood",
        "attack": "orcAttack",
        "baseAttack": "orcBaseAttack",
        **COMMON_UI_ROLES,
        "buildStart": "orcBuild",
        "repair": "peonRepair",
        "buildingDeath": "orcCollapse",
        "research": "orcResearch",
        "energy": "orcNoMana",
        "buildError": "orcCantBuild",
        "placeRule": "orcCantBuild",
        "mineLow": "orcMineLow",
        "mineCollapsed": "orcMineCollapse",
        "heroDies": "orcHeroDies",
        "inventoryFull": "orcBagFull",
        "revive": "orcRevive",
        "dissipate": "soulDissipate",
        "battleStations": "orcBattleStations",
    },
    "wc_human": {
        "place": "buildPlace",
        "build": "humanBuild",
        "complete": "humanComplete",
        "cancel": "humanCancel",
        "upgrade": "humanUpgrade",
        "wood": "axeChop",
        "gold": "goldCoin",
        "minerals": "humanNoGold",
        "gas": "humanNoLumber",
        "supply": "humanNoFood",
        "attack": "humanAttack",
        "baseAttack": "humanBaseAttack",
        **COMMON_UI_ROLES,
        "buildStart": "humanBuild",
        "repair": "peonRepair",
        "buildingDeath": "humanCollapse",
        "research": "humanResearch",
        "energy": "humanNoMana",
        "buildError": "humanCantBuild",
        "placeRule": "humanCantBuild",
        "mineLow": "humanMineLow",
        "mineCollapsed": "humanMineCollapse",
        "heroDies": "humanHeroDies",
        "inventoryFull": "humanBagFull",
        "revive": "humanRevive",
        "dissipate": "soulDissipate",
    },
    "wc_undead": {
        "place": "buildPlace",
        "build": "undeadBuild",
        "complete": "undeadComplete",
        "cancel": "undeadCancel",
        "upgrade": "undeadUpgrade",
        "wood": "ghoulChop",
        "gold": "acolyteMine",
        "minerals": "undeadNoGold",
        "gas": "undeadNoLumber",
        "supply": "undeadNoFood",
        "attack": "undeadAttack",
        "baseAttack": "undeadBaseAttack",
        **COMMON_UI_ROLES,
        "buildStart": "undeadBirthStart",
        "summonEnd": "undeadBirthEnd",
        "repair": "undeadRestore",
        "buildingDeath": "undeadCollapse",
        "research": "undeadResearch",
        "energy": "undeadNoMana",
        "buildError": "undeadCantBuild",
        "placeRule": "undeadOffBlight",
        "mineLow": "undeadMineLow",
        "mineCollapsed": "undeadMineCollapse",
        "heroDies": "undeadHeroDies",
        "inventoryFull": "undeadBagFull",
        "revive": "undeadRevive",
        "dissipate": "undeadDissipate",
    },
    "wc_nightelf": {
        "place": "buildPlace",
        "build": "nightelfBuild",
        "complete": "nightelfComplete",
        "cancel": "nightelfCancel",
        "upgrade": "nightelfUpgrade",
        "wood": "wispWood",
        "gold": "wispMine",
        "minerals": "nightelfNoGold",
        "gas": "nightelfNoLumber",
        "supply": "nightelfNoFood",
        "attack": "nightelfAttack",
        "baseAttack": "nightelfBaseAttack",
        **COMMON_UI_ROLES,
        "buildStart": "nightelfWorking",
        "repair": "nightelfRenew",
        "buildingDeath": "nightelfCollapse",
        "uprootDeath": "ancientCollapse",
        "research": "nightelfResearch",
        "energy": "nightelfNoMana",
        "buildError": "nightelfCantBuild",
        "placeRule": "nightelfCantRoot",
        "mineLow": "nightelfMineLow",
        "mineCollapsed": "nightelfMineCollapse",
        "heroDies": "nightelfHeroDies",
        "inventoryFull": "nightelfBagFull",
        "revive": "nightelfRevive",
        "dissipate": "soulDissipate",
    },
}


def normalize_casc_stem(path_str: str) -> str:
    low = path_str.lower().replace("\\", "/")
    for prefix in ("参考/wc3-placeholder/raw/", ".work/wc3/raw/", ".work/wc-full-1228/audio-cache/raw/"):
        if low.startswith(prefix):
            low = low[len(prefix) :]
    if ":_hd.w3mod:" in low:
        low = low.split(":_hd.w3mod:", 1)[1]
    elif low.startswith("war3.w3mod:"):
        low = low.split("war3.w3mod:", 1)[1]
    if low.startswith("_locales/"):
        low = low.split(":", 1)[1]
    return low


def load_casc_case_map() -> dict[str, str]:
    if not CASC_LIST.is_file():
        raise FileNotFoundError(f"Missing CASC file index: {CASC_LIST}")
    by_lower: dict[str, str] = {}
    for line in CASC_LIST.read_text(errors="replace").splitlines():
        if not line or line.endswith(" [unavailable]"):
            continue
        parts = line.strip().split(None, 1)
        if len(parts) == 2:
            by_lower[parts[1].lower()] = parts[1]
    return by_lower


def ensure_private_extracted(casc_paths: list[str]) -> dict[str, Path]:
    RAW_CACHE.mkdir(parents=True, exist_ok=True)
    found: dict[str, Path] = {}
    for key in casc_paths:
        low = key.lower()
        if "music/" in low or "sound/dialogue/" in low or "movies/" in low or "_teen.w3mod" in low:
            raise ValueError(f"Forbidden music/campaign-dialogue/movie path: {key}")
        if "_locales/" in low and "_locales/enus.w3mod:" not in low:
            raise ValueError(f"Unexpected locale archive path: {key}")
        for ro_dir in READONLY_RAW_DIRS:
            candidate = ro_dir / key
            if candidate.is_file():
                found[key] = candidate
                break
        else:
            cached = RAW_CACHE / key
            if cached.is_file():
                found[key] = cached

    missing = sorted(set(casc_paths) - found.keys())
    if missing:
        if not CASC_DIR.is_dir() or not CASC_TOOL.is_file():
            raise FileNotFoundError("Missing local WC3 CASC archive or casc_tool for extraction")
        with TemporaryDirectory(dir=CACHE_DIR) as temp:
            temp_dir = Path(temp)
            req = temp_dir / "requests.txt"
            req.write_text("\n".join(missing) + "\n", encoding="utf-8")
            subprocess.run(
                [str(CASC_TOOL), "batch", str(CASC_DIR), str(req), str(temp_dir)],
                check=True,
                stdout=subprocess.DEVNULL,
            )
            for key in missing:
                extracted = temp_dir / key
                if extracted.is_file():
                    dest = RAW_CACHE / key
                    dest.parent.mkdir(parents=True, exist_ok=True)
                    extracted.replace(dest)
                    found[key] = dest
    return found


def trim_and_encode_mp3(
    src_flac: Path, dst_mp3: Path, max_dur_sec: float, is_voice: bool
) -> tuple[bytes, dict]:
    raw_pcm = subprocess.check_output(
        [
            "ffmpeg",
            "-v",
            "error",
            "-nostdin",
            "-i",
            str(src_flac),
            "-f",
            "f32le",
            "-ac",
            "1",
            "-ar",
            str(SAMPLE_RATE),
            "-",
        ]
    )
    samples = np.frombuffer(raw_pcm, dtype=np.float32).copy()
    if samples.size == 0:
        raise ValueError(f"Decoded empty audio from {src_flac}")

    raw_dur = samples.size / float(SAMPLE_RATE)
    peak = float(np.max(np.abs(samples)))
    if peak < 1e-4:
        raise ValueError(f"Silent audio asset rejected: {src_flac}")

    win = max(1, int(0.010 * SAMPLE_RATE))
    kernel = np.ones(win, dtype=np.float32) / float(win)
    rms_env = np.sqrt(np.convolve(samples * samples, kernel, mode="same"))
    max_rms = float(np.max(rms_env))
    if max_rms < 1e-5:
        raise ValueError(f"Near-silent RMS envelope rejected: {src_flac}")

    onset_ratio = 0.08 if is_voice else 0.14
    core_frames = np.where(rms_env >= max_rms * onset_ratio)[0]
    if core_frames.size == 0:
        raise ValueError(f"No core onset above RMS threshold in {src_flac}")

    first_core = int(core_frames[0])
    back_limit = max(0, first_core - int(0.055 * SAMPLE_RATE))
    onset_idx = first_core
    floor_rms = max(0.0020, max_rms * (0.018 if is_voice else 0.025))
    while onset_idx > back_limit and rms_env[onset_idx] > floor_rms:
        onset_idx -= 1
    start_idx = max(0, onset_idx - int(0.005 * SAMPLE_RATE))

    # Preserve quiet final plosives/fricatives ("-t", "-k", "-s") after stop closures on VO lines.
    tail_ratio = 0.018 if is_voice else 0.055
    tail_gate = max(0.0022, max_rms * tail_ratio) if is_voice else max_rms * tail_ratio
    tail_cores = np.where(rms_env[start_idx:] >= tail_gate)[0]
    last_core = start_idx + (
        int(tail_cores[-1]) if tail_cores.size else int(core_frames[-1]) - start_idx
    )
    fwd_limit = min(samples.size - 1, last_core + int(0.45 * SAMPLE_RATE))
    tail_idx = last_core
    tail_floor = max(0.0014, max_rms * (0.008 if is_voice else 0.012))
    while tail_idx < fwd_limit and rms_env[tail_idx] > tail_floor:
        tail_idx += 1

    post_pad = int((0.036 if is_voice else 0.022) * SAMPLE_RATE)
    max_samples = int(round(max_dur_sec * SAMPLE_RATE))
    natural_end = min(samples.size, tail_idx + post_pad)
    end_idx = min(natural_end, start_idx + max_samples)
    was_capped = (start_idx + max_samples) < natural_end
    if is_voice and was_capped:
        raise ValueError(f"Spoken advisor VO unexpectedly truncated ({raw_dur:.2f}s > {max_dur_sec:.2f}s): {src_flac}")

    clip = samples[start_idx:end_idx].copy()
    if clip.size < int(0.035 * SAMPLE_RATE):
        raise ValueError(f"Trimmed clip unexpectedly short ({clip.size} samples): {src_flac}")

    clip_peak = float(np.max(np.abs(clip)))
    target_peak = 0.86
    gain = (
        min(2.8, target_peak / clip_peak)
        if clip_peak < target_peak
        else (0.90 / clip_peak if clip_peak > 0.90 else 1.0)
    )
    clip *= gain

    fade_in_n = min(int(0.003 * SAMPLE_RATE), clip.size // 4)
    if fade_in_n > 1:
        clip[:fade_in_n] *= np.linspace(0.0, 1.0, fade_in_n, dtype=np.float32)
    fade_out_sec = 0.052 if was_capped else 0.014
    fade_out_n = min(int(fade_out_sec * SAMPLE_RATE), clip.size // 3)
    if fade_out_n > 1:
        t = np.linspace(0.0, np.pi, fade_out_n, dtype=np.float32)
        clip[-fade_out_n:] *= 0.5 * (1.0 + np.cos(t))

    # Very short percussive hammer taps (60-80ms) get a clean 24ms zero tail so MP3 frames decode cleanly in all browsers.
    min_mp3_samples = int(0.070 * SAMPLE_RATE)
    if clip.size < min_mp3_samples:
        clip = np.pad(clip, (0, min_mp3_samples - clip.size), mode="constant")

    bitrate = VO_BITRATE if is_voice else SFX_BITRATE
    dst_mp3.parent.mkdir(parents=True, exist_ok=True)
    tmp_mp3 = dst_mp3.with_suffix(".tmp.mp3")
    subprocess.run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-nostdin",
            "-y",
            "-f",
            "f32le",
            "-ar",
            str(SAMPLE_RATE),
            "-ac",
            "1",
            "-i",
            "pipe:0",
            "-map_metadata",
            "-1",
            "-c:a",
            "libmp3lame",
            "-b:a",
            bitrate,
            str(tmp_mp3),
        ],
        input=clip.astype(np.float32).tobytes(),
        check=True,
    )
    tmp_mp3.replace(dst_mp3)
    mp3_bytes = dst_mp3.read_bytes()

    verify_pcm = subprocess.check_output(
        [
            "ffmpeg",
            "-v",
            "error",
            "-nostdin",
            "-i",
            str(dst_mp3),
            "-f",
            "f32le",
            "-ac",
            "1",
            "-ar",
            str(SAMPLE_RATE),
            "-",
        ]
    )
    v_arr = np.frombuffer(verify_pcm, dtype=np.float32)
    if (
        v_arr.size < int(0.06 * SAMPLE_RATE)
        or not np.isfinite(v_arr).all()
        or float(np.max(np.abs(v_arr))) < 0.1
    ):
        raise RuntimeError(f"Round-trip decode validation failed for {dst_mp3}")

    stats = {
        "rawDurMs": round(raw_dur * 1000),
        "trimLeadMs": round(start_idx * 1000 / SAMPLE_RATE),
        "outDurMs": round(clip.size * 1000 / SAMPLE_RATE),
        "mp3Bytes": len(mp3_bytes),
        "isVoice": is_voice,
    }
    return mp3_bytes, stats


def load_existing_pools() -> tuple[set[str], set[str]]:
    existing_keys: set[str] = set(P0_FALLBACK_KEYS)
    existing_stems: set[str] = set()

    if MEDIA_JSON.is_file():
        media = json.loads(MEDIA_JSON.read_text(encoding="utf-8"))
        for cues in media.get("voices", {}).values():
            for paths in cues.values():
                for p in paths:
                    existing_stems.add(normalize_casc_stem(p))

    for manifest in (P0_JSON, EXTRA_JSON):
        if manifest.is_file():
            data = json.loads(manifest.read_text(encoding="utf-8"))
            existing_keys |= set(data.get("sounds", {}).keys())
            for paths in data.get("sources", {}).values():
                for p in paths:
                    existing_stems.add(normalize_casc_stem(p))

    return existing_keys, existing_stems


def validate_manifest(
    sounds: dict[str, list[str]],
    sources: dict[str, list[str]],
    races: dict[str, dict[str, str]],
    extracted: dict[str, Path],
) -> None:
    existing_keys, existing_stems = load_existing_pools()

    key_re = re.compile(r"^[\w-]+$")
    uri_re = re.compile(r"^data:audio/mpeg;base64,[A-Za-z0-9+/]+=*$")

    for key, clips in sounds.items():
        if not key_re.match(key):
            raise ValueError(f"Invalid sound key identifier: {key}")
        if not clips or not all(uri_re.match(c) for c in clips):
            raise ValueError(f"Invalid MP3 data URI list for key: {key}")

    dup_keys = set(sounds.keys()) & existing_keys
    if dup_keys:
        raise ValueError(f"Sound keys collide with existing P0/extra sound bank: {sorted(dup_keys)}")

    seen_stems: dict[str, str] = {}
    seen_hashes: dict[str, tuple[str, str]] = {}
    for key, paths in sources.items():
        for p in paths:
            stem = normalize_casc_stem(p)
            if stem in existing_stems:
                raise ValueError(
                    f"Audio asset '{p}' in '{key}' duplicates existing unit/weapon/spell sound bank"
                )
            if stem in seen_stems and seen_stems[stem] != key:
                raise ValueError(
                    f"Audio asset '{p}' packed twice across '{seen_stems[stem]}' and '{key}'"
                )
            seen_stems[stem] = key

            raw_sha = hashlib.sha256(extracted[p].read_bytes()).hexdigest()
            if raw_sha in seen_hashes:
                prev_key, prev_path = seen_hashes[raw_sha]
                raise ValueError(
                    f"Byte-identical FLAC packed twice: '{p}' ({key}) == '{prev_path}' ({prev_key})"
                )
            seen_hashes[raw_sha] = (key, p)

    if tuple(races.keys()) != REQUIRED_RACES:
        raise ValueError(f"Expected exact 4 races {REQUIRED_RACES}, got {tuple(races.keys())}")

    referenced: set[str] = set()
    for race, mapping in races.items():
        missing_roles = [r for r in REQUIRED_RACE_ROLES if r not in mapping]
        if missing_roles:
            raise ValueError(f"Race '{race}' missing required roles: {missing_roles}")
        for role, skey in mapping.items():
            if not key_re.match(role):
                raise ValueError(f"Invalid role name '{role}' in '{race}'")
            if not isinstance(skey, str) or skey not in sounds:
                raise ValueError(f"Unknown sound key '{skey}' referenced by '{race}.{role}'")
            referenced.add(skey)

    unused = set(sounds.keys()) - referenced
    if unused:
        raise ValueError(f"Unreferenced sound keys would bloat bundle: {sorted(unused)}")


def build_faction_sounds() -> dict:
    by_lower = load_casc_case_map()
    resolved_specs: dict[str, list[tuple[str, float, bool]]] = {}
    all_casc_paths: list[str] = []

    for key, entries in FACTION_SOUND_SPECS.items():
        group: list[tuple[str, float, bool]] = []
        for low_path, max_dur, is_voice in entries:
            exact = by_lower.get(low_path.lower())
            if not exact:
                raise FileNotFoundError(f"CASC asset not found for '{key}': {low_path}")
            group.append((exact, max_dur, is_voice))
            all_casc_paths.append(exact)
        resolved_specs[key] = group

    extracted = ensure_private_extracted(all_casc_paths)

    sounds: dict[str, list[str]] = {}
    sources: dict[str, list[str]] = {}
    summary_rows: list[str] = []
    total_mp3_bytes = 0
    vo_mp3_bytes = 0
    sfx_mp3_bytes = 0

    for key, entries in resolved_specs.items():
        uris: list[str] = []
        srcs: list[str] = []
        for idx, (casc_path, max_dur, is_voice) in enumerate(entries, start=1):
            flac_file = extracted.get(casc_path)
            if flac_file is None or not flac_file.is_file():
                raise FileNotFoundError(f"Failed to extract CASC file: {casc_path}")
            mp3_file = MP3_CACHE / f"{key}-{idx:02d}.mp3"
            mp3_bytes, st = trim_and_encode_mp3(flac_file, mp3_file, max_dur, is_voice)
            uri = "data:audio/mpeg;base64," + base64.b64encode(mp3_bytes).decode("ascii")
            uris.append(uri)
            srcs.append(casc_path)
            total_mp3_bytes += st["mp3Bytes"]
            if is_voice:
                vo_mp3_bytes += st["mp3Bytes"]
            else:
                sfx_mp3_bytes += st["mp3Bytes"]
            kind_tag = "VO " if is_voice else "SFX"
            summary_rows.append(
                f"  [{kind_tag}] {key}-{idx:02d}: {casc_path} "
                f"(lead -{st['trimLeadMs']}ms, {st['rawDurMs']}ms -> {st['outDurMs']}ms, {st['mp3Bytes']} B)"
            )
        sounds[key] = uris
        sources[key] = srcs

    validate_manifest(sounds, sources, RACE_ROUTES, extracted)

    payload = {
        "version": 1,
        "sounds": sounds,
        "sources": sources,
        "races": RACE_ROUTES,
    }
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    tmp_json = OUT_DIR / "faction-sounds.json.tmp"
    tmp_json.write_text(
        json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n",
        encoding="utf-8",
    )
    tmp_json.replace(OUT_JSON)

    print(
        f"PLACEHOLDER_WC3 faction sounds: {len(sounds)} keys, "
        f"{sum(len(v) for v in sounds.values())} clips, "
        f"4 races ({len(REQUIRED_RACE_ROLES)} common roles/race), "
        f"raw MP3 {total_mp3_bytes / 1024:.1f} KB "
        f"(SFX {sfx_mp3_bytes / 1024:.1f} KB + VO {vo_mp3_bytes / 1024:.1f} KB), "
        f"JSON {OUT_JSON.stat().st_size / 1024:.1f} KB"
    )
    for row in summary_rows:
        print(row)
    return payload


if __name__ == "__main__":
    build_faction_sounds()
