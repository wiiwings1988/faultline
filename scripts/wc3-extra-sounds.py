#!/usr/bin/env python3
"""PLACEHOLDER_WC3. Offline P1/P2 4-race weapon & spell SFX builder and routing manifest generator.

Reads the supplied local WC3 CASC index/archive read-only, extracts only verified non-music,
non-dialogue weapon and spell SFX into .work/wc-full-1228/audio-cache/, trims dead silence
with click-free micro-fades, encodes compact browser-decodable mono MP3 data URIs, validates
disjointness against P0 (.work/wc-p0-1228/sounds.json) plus full coverage of 4-race weapon
slots and active spell presentation events, and writes .work/wc-full-1228/extra-sounds.json.
Never writes to shared reference directories or runtime source files.
"""
from __future__ import annotations

import sys

sys.dont_write_bytecode = True

import base64
import csv
import json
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
)

P0_JSON = ROOT / ".work/wc-p0-1228/sounds.json"
WEAPON_CSV = ROOT / ".work/wc-attack-audit-1228/四族武器槽.csv"

OUT_DIR = ROOT / ".work/wc-full-1228"
CACHE_DIR = OUT_DIR / "audio-cache"
RAW_CACHE = CACHE_DIR / "raw"
MP3_CACHE = CACHE_DIR / "mp3"
OUT_JSON = OUT_DIR / "extra-sounds.json"

SAMPLE_RATE = 44100
MP3_BITRATE = "56k"

# P0 sound keys available for direct reuse in weapons/spells routing without re-packing audio bytes.
P0_KEYS = frozenset(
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

# P0 normalized asset stems (after war3.w3mod: / _hd.w3mod:) that must never be duplicated here.
P0_NORMALIZED_STEMS = frozenset(
    {
        "units/nightelf/herodemonhunter/herodemonhunterattack1.flac",
        "units/nightelf/herodemonhunter/herodemonhunterattack2.flac",
        "abilities/weapons/chimaeraacidmissile/chimaeraalternatemissilelaunch1.flac",
        "abilities/weapons/chimaeraacidmissile/chimaeraalternatemissilelaunch2.flac",
        "units/orc/heroblademaster/heroblademasterattack1.flac",
        "units/nightelf/herowarden/wardenattackeffort1.flac",
        "units/orc/heroblademaster/heroblademasterattack2.flac",
        "units/demon/heropitlord/heropitlordattack1.flac",
        "units/orc/herotaurenchieftain/herotaurenchieftainattack1.flac",
        "units/orc/herotaurenchieftain/herotaurenchieftainattack3.flac",
        "abilities/weapons/axe/axemissilelaunch1.flac",
        "abilities/weapons/harpymissile/harpymissilelaunch1.flac",
        "abilities/weapons/harpymissile/harpymissilelaunch2.flac",
        "abilities/weapons/cannontowermissile/cannontowermissilelaunch1.flac",
        "abilities/weapons/mortar/mortarimpact.flac",
        "abilities/spells/human/fragmentationshards/fragbombs.flac",
        "abilities/weapons/chimaeraacidmissile/chimaeraalternatemissilehit1.flac",
        "abilities/weapons/chimaeraacidmissile/chimaeraalternatemissilehit2.flac",
        "abilities/spells/nightelf/corrosivebreath/corrosivebreathmissiletarget1.flac",
        "abilities/spells/orc/lightningbolt/lightningbolt.flac",
        "abilities/weapons/farseermissile/farseermissile.flac",
        "abilities/weapons/sentinelmissile/huntressmissilelaunch.flac",
        "abilities/weapons/gryphonridermissile/gryphonridermissilelaunch1.flac",
        "abilities/weapons/gryphonridermissile/gryphonridermissilelaunch2.flac",
        "abilities/weapons/gryphonridermissile/gryphonridermissilelaunch3.flac",
        "sound/units/combat/metalheavyslicemetal1.flac",
        "sound/units/combat/metalheavyslicemetal2.flac",
        "sound/units/combat/metalheavyslicemetal3.flac",
        "sound/units/combat/metalheavyslicestone1.flac",
        "sound/units/combat/metalheavyslicestone2.flac",
        "sound/units/combat/metalheavyslicestone3.flac",
        "sound/units/combat/metalheavyslicewood1.flac",
        "sound/units/combat/metalheavyslicewood2.flac",
        "sound/units/combat/metalheavyslicewood3.flac",
        "sound/units/combat/metalheavysliceflesh1.flac",
        "sound/units/combat/metalheavysliceflesh2.flac",
        "sound/units/combat/metalheavysliceflesh3.flac",
    }
)

# Verified non-music, non-dialogue WC3 weapon & spell SFX (ear-checked to exclude spoken lines
# like Avatar "For Khaz Modan!", BerzerkerCaster vocal grunt, Sapper/Sacrifice/Silence screams,
# DruidOfTheClawMorph groan, and StrongDrinkTarget hiccup). Tightly trimmed for bundle control.
EXTRA_SOUND_SPECS: dict[str, list[tuple[str, float]]] = {
    # --- P1 4-Race Weapons (launch & distinguishable elemental/explosive impacts) ---
    "hammerSwing": [
        ("war3.w3mod:units/human/heromountainking/heromountainkingattack1.flac", 0.65),
        ("war3.w3mod:units/human/heropaladin/heropaladinattack1.flac", 0.60),
    ],
    "ancientSwing": [
        ("war3.w3mod:buildings/nightelf/ancientprotector/ancientprotectorattack2.flac", 0.74),
        ("war3.w3mod:buildings/nightelf/treeoflife/treeoflifeattack1.flac", 0.72),
    ],
    "rifle": [
        ("war3.w3mod:units/human/rifleman/riflemanattack1.flac", 0.52),
        ("war3.w3mod:units/human/rifleman/riflemanattack2.flac", 0.52),
    ],
    "gyroGun": [
        ("war3.w3mod:units/human/gyrocopter/gyrocopterimpacthit1.flac", 0.56),
    ],
    "steamCannon": [
        ("war3.w3mod:units/human/steamtank/steamtankattack1.flac", 0.84),
    ],
    "cannonLaunch": [
        ("war3.w3mod:_hd.w3mod:abilities/weapons/cannontowermissile/cannontowermissilelaunch2.flac", 0.70),
    ],
    "cannonHit": [
        ("war3.w3mod:abilities/weapons/cannontowermissile/cannontowermissile1.flac", 0.82),
    ],
    "mortarLaunch": [
        ("war3.w3mod:_hd.w3mod:units/human/mortarteam/mortarteamattack1.flac", 0.82),
    ],
    "rocketLaunch": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/other/tinkerrocket/tinkermissilelaunch1.flac", 0.65),
    ],
    "rocketHit": [
        ("war3.w3mod:abilities/spells/other/tinkerrocket/tinkermissiledeath1.flac", 0.76),
    ],
    "towerArrow": [
        ("war3.w3mod:_hd.w3mod:abilities/weapons/guardtowermissile/guardtowermissilelaunch1.flac", 0.56),
    ],
    "bowArrow": [
        ("war3.w3mod:abilities/weapons/arrow/arrowattack1.flac", 0.50),
        ("war3.w3mod:abilities/weapons/rangermissile/rangermissile1.flac", 0.52),
    ],
    "spearThrow": [
        ("war3.w3mod:_hd.w3mod:abilities/weapons/huntermissile/headhuntermissilelaunch.flac", 0.52),
        ("war3.w3mod:abilities/weapons/wyvernspear/wyvernspearmissile1.flac", 0.56),
    ],
    "poisonHit": [
        ("war3.w3mod:_hd.w3mod:abilities/weapons/poisonarrow/poisonarrowhit1.flac", 0.62),
    ],
    "fireballLaunch": [
        ("war3.w3mod:_hd.w3mod:abilities/weapons/fireballmissile/fireballmissilelaunch1.flac", 0.62),
    ],
    "fireballHit": [
        ("war3.w3mod:abilities/weapons/fireballmissile/fireballmissiledeath.flac", 0.78),
    ],
    "bloodMageLaunch": [
        ("war3.w3mod:abilities/weapons/bloodelfmissile/bloodmagerangedattack.flac", 0.66),
    ],
    "phoenixLaunch": [
        ("war3.w3mod:_hd.w3mod:abilities/weapons/phoenixmissile/phoenixattack.flac", 0.68),
    ],
    "waterBolt": [
        ("war3.w3mod:_hd.w3mod:abilities/weapons/waterelementalmissile/waterelementalmissile1.flac", 0.66),
    ],
    "priestCast": [
        ("war3.w3mod:abilities/weapons/priestmissile/priestcastattack1.flac", 0.60),
    ],
    "sorcLaunch": [
        ("war3.w3mod:_hd.w3mod:abilities/weapons/sorceressmissile/sorceressmissilelaunch1.flac", 0.58),
    ],
    "arcaneBolt": [
        ("war3.w3mod:_hd.w3mod:abilities/weapons/keepergrovemissile/keeperofthegrovemissilelaunch1.flac", 0.58),
    ],
    "feedbackHit": [
        ("war3.w3mod:abilities/spells/human/feedback/feedback.flac", 0.65),
    ],
    "farseerLaunch": [
        ("war3.w3mod:_hd.w3mod:abilities/weapons/farseermissile/farseermissilelaunch.flac", 0.62),
    ],
    "shadowHunterLaunch": [
        ("war3.w3mod:_hd.w3mod:abilities/weapons/shadowhuntermissile/heroshadowhuntermissilelaunch1.flac", 0.52),
    ],
    "witchDoctorLaunch": [
        ("war3.w3mod:_hd.w3mod:abilities/weapons/witchdoctormissile/witchdoctorcastattack1.flac", 0.62),
    ],
    "wardBolt": [
        ("war3.w3mod:_hd.w3mod:abilities/weapons/ancestralguardianmissile/ancestralguardianmissilelaunch.flac", 0.58),
    ],
    "batFireLaunch": [
        ("war3.w3mod:abilities/weapons/battrollmissile/trollbatridermissile1.flac", 0.62),
    ],
    "siegeLaunch": [
        ("war3.w3mod:_hd.w3mod:units/orc/catapult/catapultattack1.flac", 0.74),
    ],
    "catapultHit": [
        ("war3.w3mod:abilities/weapons/catapult/catapultmissile1.flac", 0.80),
    ],
    "meatWagonHit": [
        ("war3.w3mod:_hd.w3mod:abilities/weapons/meatwagonmissile/meatwagonmissilehit1.flac", 0.82),
    ],
    "frostBoltLaunch": [
        ("war3.w3mod:abilities/spells/other/frostbolt/frostboltlaunch1.flac", 0.62),
    ],
    "frostBreath": [
        ("war3.w3mod:units/undead/frostwyrm/frostwyrmattack1.flac", 0.78),
    ],
    "frostHit": [
        ("war3.w3mod:_hd.w3mod:abilities/weapons/lichmissile/lichmissilehit1.flac", 0.70),
    ],
    "zigguratLaunch": [
        ("war3.w3mod:_hd.w3mod:abilities/weapons/zigguratmissile/zigguratmissilelaunch1.flac", 0.60),
    ],
    "cryptFiendLaunch": [
        ("war3.w3mod:_hd.w3mod:abilities/weapons/cryptfiendmissile/cryptfiendmissilelaunch1.flac", 0.58),
    ],
    "gargoyleLaunch": [
        ("war3.w3mod:_hd.w3mod:abilities/weapons/gargoylemissile/gargoylemissilelaunch1.flac", 0.56),
    ],
    "bansheeLaunch": [
        ("war3.w3mod:_hd.w3mod:abilities/weapons/bansheemissile/bansheemissilelaunch1.flac", 0.60),
    ],
    "necroLaunch": [
        ("war3.w3mod:_hd.w3mod:abilities/weapons/necromancermissile/necromancermissilelaunch1.flac", 0.60),
    ],
    "destroyerLaunch": [
        ("war3.w3mod:abilities/weapons/avengermissile/destroyermissile.flac", 0.68),
    ],
    "orbCorruptLaunch": [
        ("war3.w3mod:abilities/spells/items/orbcorruption/orbofcorruptionmissile.flac", 0.62),
    ],
    "orbCorruptHit": [
        ("war3.w3mod:abilities/spells/items/orbcorruption/orbofcorruptiontarget.flac", 0.68),
    ],
    "demonChaosLaunch": [
        ("war3.w3mod:_hd.w3mod:abilities/weapons/demonhuntermissile/herodemonmissilelaunch1.flac", 0.68),
    ],
    "demonChaosHit": [
        ("war3.w3mod:_hd.w3mod:abilities/weapons/demonhuntermissile/demonhuntermissilehit1.flac", 0.76),
    ],
    "ballistaLaunch": [
        ("war3.w3mod:_hd.w3mod:units/nightelf/ballista/ballistaattackeffort1.flac", 0.74),
    ],
    "ballistaHit": [
        ("war3.w3mod:_hd.w3mod:abilities/weapons/guardtowermissile/guardtowermissilehit1.flac", 0.68),
    ],
    "talonLaunch": [
        ("war3.w3mod:_hd.w3mod:abilities/weapons/druidofthetalonmissile/druidofthetalonmissilelaunch1.flac", 0.58),
    ],
    "faerieLaunch": [
        ("war3.w3mod:_hd.w3mod:abilities/weapons/faeriedragonmissile/faeriedragonattack.flac", 0.64),
    ],
    "boulderLaunch": [
        ("war3.w3mod:_hd.w3mod:abilities/weapons/ancientprotectormissile/ancientprotectormissilelaunch1.flac", 0.68),
    ],
    "boulderHit": [
        ("war3.w3mod:_hd.w3mod:abilities/weapons/ancientprotectormissile/ancientprotectormissilehit1.flac", 0.78),
    ],

    # --- P2 Active & Event-Emitting Spells (Human / Orc / Undead / Night Elf / Tavern) ---
    "blizzardCast": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/human/blizzard/blizzardloop1.flac", 0.80),
    ],
    "blizzardWave": [
        ("war3.w3mod:abilities/spells/human/blizzard/blizzardtarget1.flac", 0.78),
    ],
    "flameStrike": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/human/flamestrike/flamestriketargetwavenonloop1.flac", 0.90),
    ],
    "holyLight": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/human/holybolt/holybolt.flac", 0.86),
    ],
    "divineShield": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/human/divineshield/divineshield.flac", 0.84),
    ],
    "resurrect": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/human/resurrect/resurrecttarget.flac", 0.94),
    ],
    "stormBoltLaunch": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/human/stormbolt/stormboltlaunch.flac", 0.66),
    ],
    "stormBoltHit": [
        ("war3.w3mod:abilities/spells/human/stormbolt/thunderboltmissiledeath.flac", 0.86),
    ],
    "thunderClap": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/human/thunderclap/thunderclapcaster.flac", 0.84),
    ],
    "summonWater": [
        ("war3.w3mod:_hd.w3mod:units/human/waterelemental/summonwaterelementalcaster.flac", 0.86),
    ],
    "massTeleport": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/human/massteleport/massteleporttarget.flac", 0.90),
    ],
    "banish": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/human/banish/banishcaster.flac", 0.80),
    ],
    "siphonMana": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/other/drain/siphonmana.flac", 0.78),
    ],
    "phoenixBirth": [
        ("war3.w3mod:_hd.w3mod:units/human/phoenix/phoenixbirth.flac", 0.86),
    ],
    "heal": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/human/heal/healtarget.flac", 0.76),
    ],
    "innerFire": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/human/innerfire/innerfirebirth.flac", 0.76),
    ],
    "dispelMagic": [
        ("war3.w3mod:abilities/spells/human/dispelmagic/dispelmagictarget.flac", 0.80),
    ],
    "slow": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/human/slow/slowtarget.flac", 0.76),
    ],
    "invisibility": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/human/invisibility/invisibilitytarget.flac", 0.76),
    ],
    "polymorph": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/human/polymorph/polymorphtarget1.flac", 0.82),
    ],
    "hexPoof": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/human/polymorph/polymorphdone.flac", 0.76),
    ],
    "spellSteal": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/human/spellsteal/spellstealtarget.flac", 0.76),
    ],
    "controlMagic": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/human/controlmagic/controlmagic.flac", 0.82),
    ],
    "defend": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/human/defend/defendcaster.flac", 0.62),
    ],
    "flare": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/human/flare/flaretarget1.flac", 0.80),
    ],
    "revealMap": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/other/andt/revealmap.flac", 0.78),
    ],
    "cloudFog": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/human/cloudoffog/cloudoffogloop1.flac", 0.78),
    ],
    "shackles": [
        ("war3.w3mod:abilities/spells/human/aerialshackles/magiclariatloop1.flac", 0.76),
    ],
    "callToArms": [
        ("war3.w3mod:abilities/spells/human/calltoarms/humancalltoarmswhat1.flac", 0.90),
    ],
    "windWalk": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/orc/windwalk/windwalk.flac", 0.74),
    ],
    "mirrorImage": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/orc/mirrorimage/mirrorimage.flac", 0.82),
    ],
    "criticalStrike": [
        ("war3.w3mod:units/orc/heroblademaster/criticalstrike.flac", 0.70),
    ],
    "whirlwind": [
        ("war3.w3mod:_hd.w3mod:units/orc/heroblademaster/blademasterwhirlwind.flac", 0.76),
    ],
    "feralSpirit": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/orc/feralspirit/feralspirittarget1.flac", 0.84),
    ],
    "earthquake": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/orc/earthquake/earthquakerock.flac", 0.88),
    ],
    "shockwave": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/orc/shockwave/shockwave.flac", 0.84),
    ],
    "warStomp": [
        ("war3.w3mod:units/orc/herotaurenchieftain/warstompbirth1.flac", 0.78),
    ],
    "reincarnation": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/orc/reincarnation/reincarnation.flac", 0.92),
    ],
    "healingWave": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/orc/healingwave/healingwave.flac", 0.78),
    ],
    "placeWard": [
        ("war3.w3mod:units/orc/healingward/placeancestralguardian.flac", 0.74),
    ],
    "voodoo": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/orc/voodoo/bigbadvoodoospellbirth1.flac", 0.88),
    ],
    "bloodlust": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/orc/bloodlust/bloodlusttarget.flac", 0.82),
    ],
    "lightningShield": [
        ("war3.w3mod:abilities/spells/orc/lightningshield/lightningshieldtarget.flac", 0.78),
    ],
    "purge": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/orc/purge/purgetarget1.flac", 0.78),
    ],
    "ensnareLaunch": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/orc/ensnare/ensnaremissile.flac", 0.62),
    ],
    "ensnareHit": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/orc/ensnare/ensnaretarget.flac", 0.68),
    ],
    "liquidFire": [
        ("war3.w3mod:abilities/spells/orc/liquidfire/trollbatriderliquidfire1.flac", 0.78),
    ],
    "berserk": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/orc/berserker/berserkertarget.flac", 0.78),
    ],
    "devour": [
        ("war3.w3mod:units/orc/kotobeast/devour.flac", 0.82),
    ],
    "spiritLink": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/orc/spiritlink/spiritlink1.flac", 0.78),
    ],
    "disenchant": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/orc/disenchant/disenchant.flac", 0.78),
    ],
    "ancestralSpirit": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/orc/ancestralspirit/ancestralspirit.flac", 0.88),
    ],
    "spiritMorph": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/orc/etherealform/spiritwalkermorph.flac", 0.82),
    ],
    "deathCoilLaunch": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/undead/deathcoil/deathcoilmissilelaunch1.flac", 0.68),
    ],
    "deathCoilHit": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/undead/deathcoil/deathcoilspecialart1.flac", 0.82),
    ],
    "deathPact": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/undead/deathpact/deathpacttargetbirth1.flac", 0.82),
    ],
    "raiseSkeleton": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/undead/raiseskeletonwarrior/raiseskeleton.flac", 0.86),
    ],
    "frostNova": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/undead/frostnova/frostnovatarget1.flac", 0.86),
    ],
    "frostArmor": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/undead/frostarmor/frostarmortarget1.flac", 0.78),
    ],
    "darkRitual": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/undead/darkritual/darkritualtarget1.flac", 0.84),
    ],
    "deathDecay": [
        ("war3.w3mod:abilities/spells/undead/deathanddecay/deathanddecaytarget1.flac", 0.86),
    ],
    "carrionSwarm": [
        ("war3.w3mod:abilities/spells/undead/carrionswarm/carrionswarmlaunch1.flac", 0.86),
    ],
    "sleep": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/undead/sleep/sleepbirth1.flac", 0.84),
    ],
    "infernal": [
        ("war3.w3mod:_hd.w3mod:units/demon/infernal/infernalbirth1.flac", 0.94),
    ],
    "impale": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/undead/impale/impalelaunch1.flac", 0.82),
    ],
    "impaleHit": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/undead/impale/impalehit.flac", 1.4),
    ],
    "thornsReflect": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/orc/spikebarrier/spikebarrieron.flac", 0.66),
    ],
    "scarabBirth": [
        ("war3.w3mod:_hd.w3mod:units/undead/scarab/scarabbirth.flac", 0.76),
    ],
    "locustSwarm": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/undead/locustswarm/locustswarmloop.flac", 0.82),
    ],
    "cannibalize": [
        ("war3.w3mod:_hd.w3mod:units/undead/ghoul/cannibalize.flac", 0.78),
    ],
    "webLaunch": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/undead/web/webmissilelaunch1.flac", 0.60),
    ],
    "webHit": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/undead/web/webtarget1.flac", 0.68),
    ],
    "burrow": [
        ("war3.w3mod:abilities/spells/undead/burrow/burrow.flac", 0.78),
    ],
    "stoneForm": [
        ("war3.w3mod:_hd.w3mod:units/undead/gargoyle/gargoylemorph1.flac", 0.82),
    ],
    "unholyFrenzy": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/undead/unholyfrenzy/unholyfrenzybirth1.flac", 0.82),
    ],
    "cripple": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/undead/cripple/crippletarget1.flac", 0.78),
    ],
    "curse": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/undead/curse/cursetarget1.flac", 0.78),
    ],
    "antiMagicShell": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/undead/antimagicshell/antimagicshellbirth1.flac", 0.78),
    ],
    "possessionLaunch": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/undead/possession/possessionmissilelaunch1.flac", 0.76),
    ],
    "possessionHit": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/undead/possession/possessionmissilehit1.flac", 0.80),
    ],
    "spiritTouch": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/undead/replenishmana/spirittouch.flac", 0.78),
    ],
    "obsidianMorph": [
        ("war3.w3mod:_hd.w3mod:units/undead/obsidianstatue/obsidianstatuemorph.flac", 0.86),
    ],
    "devourMagic": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/undead/devourmagic/devourmagic.flac", 0.82),
    ],
    "absorbMana": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/undead/absorbmana/absorbmana.flac", 0.78),
    ],
    "loadUnload": [
        ("war3.w3mod:abilities/spells/other/loadunload/loading.flac", 0.66),
    ],
    "unsummon": [
        ("war3.w3mod:abilities/spells/undead/unsummon/cityscapecrystalshield1.flac", 0.78),
    ],
    "manaBurn": [
        ("war3.w3mod:abilities/spells/nightelf/manaburn/manadraintarget1.flac", 0.82),
    ],
    "immolationOn": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/nightelf/immolation/immolationtarget1.flac", 0.78),
    ],
    "immolationOff": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/nightelf/immolation/immolationdecay1.flac", 0.70),
    ],
    "metamorphosis": [
        ("war3.w3mod:_hd.w3mod:units/nightelf/herodemonhunter/demonhuntermorph1.flac", 0.90),
    ],
    "entanglingRoots": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/nightelf/entanglingroots/entanglingrootstarget1.flac", 0.82),
    ],
    "forceOfNature": [
        ("war3.w3mod:_hd.w3mod:units/nightelf/ent/forceofnaturebirth1.flac", 0.86),
    ],
    "tranquility": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/nightelf/tranquility/tranquility.flac", 0.88),
    ],
    # Authored MDX events from ui/soundinfo/animsounds.slk. Keep attack
    # replacements separate from equipment and ordinary weapon surfaces.
    "blackArrowHit": [
        ("war3.w3mod:abilities/spells/other/blackarrow/theblackarrow.flac", 0.88),
    ],
    "frostArrowLaunch": [
        ("war3.w3mod:abilities/spells/other/frostarrows/frostarrowlaunch1.flac", 0.62),
    ],
    "frostArrowHit": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/other/frostarrows/frostarrowhit1.flac", 0.82),
    ],
    "incinerateHit": [
        ("war3.w3mod:abilities/weapons/lordofflamemissile/firelordmissiledeath1.flac", 0.80),
    ],
    "annihilationHit": [
        ("war3.w3mod:_hd.w3mod:abilities/weapons/keepergrovemissile/keeperofthegrovemissilehit1.flac", 0.76),
    ],
    "acidBombHit": [
        ("war3.w3mod:abilities/spells/other/acidbomb/alchemistacidburnmissiledeath1.flac", 0.86),
    ],
    "freezeHit": [
        ("war3.w3mod:abilities/spells/undead/freezingbreath/freezingbreathtarget1.flac", 0.91),
    ],
    "searingArrow": [
        ("war3.w3mod:_hd.w3mod:abilities/weapons/searingarrow/searingarrowmissilelaunch1.flac", 0.60),
        ("war3.w3mod:_hd.w3mod:abilities/weapons/searingarrow/searingarrowmissilelaunch2.flac", 0.60),
        ("war3.w3mod:_hd.w3mod:abilities/weapons/searingarrow/searingarrowmissilelaunch3.flac", 0.60),
    ],
    "searingArrowHit": [
        ("war3.w3mod:_hd.w3mod:abilities/weapons/searingarrow/searingarrowtarget1.flac", 0.90),
        ("war3.w3mod:_hd.w3mod:abilities/weapons/searingarrow/searingarrowtarget2.flac", 0.90),
        ("war3.w3mod:_hd.w3mod:abilities/weapons/searingarrow/searingarrowtarget3.flac", 0.90),
    ],
    "owlScout": [
        ("war3.w3mod:units/nightelf/owl/scoutlaunchbirth1.flac", 0.80),
    ],
    "starfall": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/nightelf/starfall/starfallcaster1.flac", 0.86),
    ],
    "rainOfFireHit": [
        ("war3.w3mod:abilities/spells/demon/rainoffire/rainoffiretarget1.flac", 0.78),
    ],
    "blink": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/nightelf/blink/blinkbirth1.flac", 0.70),
    ],
    "fanOfKnives": [
        ("war3.w3mod:units/nightelf/herowarden/fanofknives.flac", 0.78),
    ],
    "shadowStrikeLaunch": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/nightelf/shadowstrike/shadowstrikebirth1.flac", 0.72),
    ],
    "shadowStrikeHit": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/nightelf/shadowstrike/shadowstrikemissile1.flac", 0.74),
    ],
    "shadowMeld": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/nightelf/shadowmeld/shadowmeld1.flac", 0.72),
    ],
    "phaseShift": [
        ("war3.w3mod:abilities/spells/nightelf/faeriedragoninvis/phaseshift1.flac", 0.70),
    ],
    "manaFlare": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/human/manaflare/manaflarestrike.flac", 0.74),
    ],
    "wispDetonate": [
        ("war3.w3mod:_hd.w3mod:units/nightelf/wisp/wispdeath1.flac", 0.86),
    ],
    "battleRoar": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/nightelf/battleroar/battleroar.flac", 0.84),
    ],
    "rejuvenation": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/nightelf/rejuvenation/rejuvenationtarget1.flac", 0.78),
    ],
    "barkSkin": [
        ("war3.w3mod:abilities/spells/nightelf/barkskin/barkskintarget1.flac", 0.80),
    ],
    "crowMorph": [
        ("war3.w3mod:units/nightelf/druidofthetalon/druidofthetalonmorph1.flac", 0.82),
    ],
    "faerieFire": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/nightelf/faeriefire/faeriefirelaunch1.flac", 0.74),
    ],
    "cyclone": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/nightelf/cyclone/cyclonebirth1.flac", 0.82),
    ],
    "tameHippogryph": [
        ("war3.w3mod:abilities/spells/nightelf/hippogryphtaming/tamingtarget1.flac", 0.76),
    ],
    "taunt": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/nightelf/taunt/taunt.flac", 0.84),
    ],
    "rootAncient": [
        ("war3.w3mod:abilities/spells/nightelf/root/root.flac", 0.80),
    ],
    "eatTree": [
        ("war3.w3mod:abilities/spells/nightelf/eattree/eattreetarget1.flac", 0.80),
    ],
    "entangleMine": [
        ("war3.w3mod:abilities/spells/nightelf/entanglemine/treeoflifegoldminebirth1.flac", 0.84),
    ],
    # --- Distinct Tavern Hero ultimates/signatures (remaining Tavern/Creep spells reuse 4-race keys) ---
    "bottleThrow": [
        ("war3.w3mod:abilities/spells/other/strongdrink/strongdrinkmissile1.flac", 0.66),
    ],
    "transmute": [
        ("war3.w3mod:abilities/spells/other/transmute/alchemisttransmutedeath1.flac", 0.84),
    ],
    "stampedeCast": [
        ("war3.w3mod:abilities/spells/other/stampede/stampedecaster1.flac", 0.86),
    ],
    "manaShield": [
        ("war3.w3mod:abilities/spells/human/manashield/manashieldcaster1.flac", 0.76),
    ],
    "breathOfFire": [
        ("war3.w3mod:abilities/spells/other/breathoffire/breathoffire1.flac", 0.84),
    ],
    "pandaUlt": [
        ("war3.w3mod:abilities/spells/other/stormearthfire/pandarenultimate.flac", 0.92),
    ],
    "howlOfTerror": [
        ("war3.w3mod:abilities/spells/other/howlofterror/howlofterror.flac", 0.84),
    ],
    "doom": [
        ("war3.w3mod:abilities/spells/other/doom/doomtarget.flac", 0.86),
    ],
    "tinkerMorph": [
        ("war3.w3mod:units/creeps/herotinker/tinkermorph1.flac", 0.80),
    ],
}

# Weapon slot routing: "rawcode:slot" -> {"launch": key, optional "impact": key}.
# "impact" is included ONLY when the weapon has a distinguishable explosion/elemental burst
# (artillery/bomb/cannon/rocket/frost/fireball/acid/chaos/venom/corruption/feedback),
# leaving generic melee/arrow/bullet/javelin/bolt surface hits to P0's metal/stone/wood/flesh layer.
WEAPON_ROUTES: dict[str, dict[str, str]] = {
    # --- Undead (33 CSV slots) ---
    "Ucrl:1": {"launch": "claw"},
    "Ucrl:2": {"launch": "orbCorruptLaunch", "impact": "orbCorruptHit"},
    "Udea:1": {"launch": "blade2"},
    "Udea:2": {"launch": "orbCorruptLaunch", "impact": "orbCorruptHit"},
    "Udre:1": {"launch": "claw"},
    "Udre:2": {"launch": "orbCorruptLaunch", "impact": "orbCorruptHit"},
    "Ulic:1": {"launch": "frostBoltLaunch", "impact": "frostHit"},
    "Ulic:2": {"launch": "frostBoltLaunch", "impact": "frostHit"},
    "uabo:1": {"launch": "axe"},
    "uaco:1": {"launch": "claw"},
    "uban:1": {"launch": "bansheeLaunch"},
    "ubsp:1": {"launch": "destroyerLaunch"},
    "ucry:1": {"launch": "cryptFiendLaunch"},
    "ucs1:1": {"launch": "claw"},
    "ucs2:1": {"launch": "claw"},
    "ucs3:1": {"launch": "claw"},
    "ufro:1": {"launch": "frostBreath", "impact": "frostHit"},
    "ufro:2": {"launch": "frostBreath", "impact": "frostHit"},
    "ugar:1": {"launch": "claw"},
    "ugar:2": {"launch": "gargoyleLaunch"},
    "ugho:1": {"launch": "claw"},
    "ugho:2": {"launch": "axe"},
    "uloc:1": {"launch": "bansheeLaunch"},
    "umtw:1": {"launch": "siegeLaunch", "impact": "meatWagonHit"},
    "umtw:2": {"launch": "siegeLaunch", "impact": "meatWagonHit"},
    "unec:1": {"launch": "necroLaunch"},
    "unp1:1": {"launch": "zigguratLaunch", "impact": "frostHit"},
    "unp2:1": {"launch": "zigguratLaunch", "impact": "frostHit"},
    "uobs:1": {"launch": "farseerLaunch"},
    "uske:1": {"launch": "blade1"},
    "uskm:1": {"launch": "necroLaunch"},
    "uzg1:1": {"launch": "zigguratLaunch"},
    "uzg2:1": {"launch": "zigguratLaunch", "impact": "frostHit"},

    # --- Human (36 CSV slots) ---
    "Hamg:1": {"launch": "fireballLaunch", "impact": "fireballHit"},
    "Hamg:2": {"launch": "fireballLaunch", "impact": "fireballHit"},
    "Hblm:1": {"launch": "bloodMageLaunch", "impact": "fireballHit"},
    "Hblm:2": {"launch": "bloodMageLaunch", "impact": "fireballHit"},
    "Hmkg:1": {"launch": "hammerSwing"},
    "Hmkg:2": {"launch": "fireballLaunch", "impact": "fireballHit"},
    "Hpal:1": {"launch": "hammerSwing"},
    "Hpal:2": {"launch": "fireballLaunch", "impact": "fireballHit"},
    "hatw:1": {"launch": "arcaneBolt", "impact": "feedbackHit"},
    "hctw:1": {"launch": "cannonLaunch", "impact": "cannonHit"},
    "hctw:2": {"launch": "cannonLaunch", "impact": "cannonHit"},
    "hdhw:1": {"launch": "sorcLaunch"},
    "hfoo:1": {"launch": "blade1"},
    "hgry:1": {"launch": "pierce"},
    "hgry:2": {"launch": "pierce"},
    "hgtw:1": {"launch": "towerArrow"},
    "hgyr:1": {"launch": "gyroGun"},
    "hgyr:2": {"launch": "drop", "impact": "bomb"},
    "hkni:1": {"launch": "blade2"},
    "hmil:1": {"launch": "blade1"},
    "hmpr:1": {"launch": "priestCast"},
    "hmtm:1": {"launch": "mortarLaunch", "impact": "bomb"},
    "hmtm:2": {"launch": "mortarLaunch", "impact": "bomb"},
    "hmtt:1": {"launch": "steamCannon", "impact": "cannonHit"},
    "hmtt:2": {"launch": "rocketLaunch", "impact": "rocketHit"},
    "hpea:1": {"launch": "axe"},
    "hpea:2": {"launch": "axe"},
    "hphx:1": {"launch": "phoenixLaunch", "impact": "fireballHit"},
    "hrif:1": {"launch": "rifle"},
    "hrtt:1": {"launch": "steamCannon", "impact": "cannonHit"},
    "hrtt:2": {"launch": "rocketLaunch", "impact": "rocketHit"},
    "hsor:1": {"launch": "sorcLaunch"},
    "hspt:1": {"launch": "priestCast", "impact": "feedbackHit"},
    "hwat:1": {"launch": "waterBolt"},
    "hwt2:1": {"launch": "waterBolt"},
    "hwt3:1": {"launch": "waterBolt"},

    # --- Orc (31 CSV slots) ---
    "Obla:1": {"launch": "blade1"},
    "Obla:2": {"launch": "farseerLaunch", "impact": "lightning"},
    "Ofar:1": {"launch": "farseerLaunch", "impact": "lightning"},
    "Ofar:2": {"launch": "farseerLaunch", "impact": "lightning"},
    "Oshd:1": {"launch": "shadowHunterLaunch"},
    "Oshd:2": {"launch": "shadowHunterLaunch", "impact": "lightning"},
    "Otch:1": {"launch": "axe"},
    "Otch:2": {"launch": "farseerLaunch", "impact": "lightning"},
    "ocat:1": {"launch": "siegeLaunch", "impact": "catapultHit"},
    "ocat:2": {"launch": "siegeLaunch", "impact": "catapultHit"},
    "odoc:1": {"launch": "witchDoctorLaunch"},
    "ogru:1": {"launch": "axe"},
    "ohun:1": {"launch": "spearThrow"},
    "okod:1": {"launch": "axe"},
    "opeo:1": {"launch": "axe"},
    "opeo:2": {"launch": "axe"},
    "orai:1": {"launch": "axe"},
    "oshm:1": {"launch": "farseerLaunch", "impact": "lightning"},
    "osp1:1": {"launch": "wardBolt"},
    "osp2:1": {"launch": "wardBolt"},
    "osp3:1": {"launch": "wardBolt"},
    "osp4:1": {"launch": "wardBolt"},
    "ospw:1": {"launch": "sorcLaunch"},
    "osw1:1": {"launch": "claw"},
    "osw2:1": {"launch": "claw"},
    "osw3:1": {"launch": "claw"},
    "otau:1": {"launch": "axe"},
    "otbk:1": {"launch": "spearThrow"},
    "otbr:1": {"launch": "batFireLaunch", "impact": "fireballHit"},
    "otrb:1": {"launch": "spearThrow"},
    "owtw:1": {"launch": "towerArrow"},
    "owyv:1": {"launch": "spearThrow", "impact": "poisonHit"},

    # --- Night Elf (46 CSV slots) ---
    "Edem:1": {"launch": "blade1"},
    "Edem:2": {"launch": "bowArrow", "impact": "poisonHit"},
    "Edmm:1": {"launch": "demonChaosLaunch", "impact": "demonChaosHit"},
    "Edmm:2": {"launch": "demonChaosLaunch", "impact": "demonChaosHit"},
    "Ekee:1": {"launch": "arcaneBolt"},
    "Ekee:2": {"launch": "arcaneBolt", "impact": "poisonHit"},
    "Emoo:1": {"launch": "bowArrow"},
    "Emoo:2": {"launch": "bowArrow", "impact": "poisonHit"},
    "Ewar:1": {"launch": "blade1"},
    "Ewar:2": {"launch": "glaive", "impact": "poisonHit"},
    "eaoe:1": {"launch": "ancientSwing"},
    "eaoe:2": {"launch": "ancientSwing"},
    "eaom:1": {"launch": "ancientSwing"},
    "eaom:2": {"launch": "ancientSwing"},
    "eaow:1": {"launch": "ancientSwing"},
    "eaow:2": {"launch": "ancientSwing"},
    "earc:1": {"launch": "bowArrow"},
    "ebal:1": {"launch": "ballistaLaunch", "impact": "ballistaHit"},
    "ebal:2": {"launch": "ballistaLaunch", "impact": "ballistaHit"},
    "echm:1": {"launch": "acidLaunch", "impact": "acid"},
    "echm:2": {"launch": "farseerLaunch", "impact": "lightning"},
    "edcm:1": {"launch": "claw"},
    "eden:1": {"launch": "ancientSwing"},
    "eden:2": {"launch": "ancientSwing"},
    "edoc:1": {"launch": "ancientSwing"},
    "edot:1": {"launch": "talonLaunch"},
    "edry:1": {"launch": "spearThrow", "impact": "poisonHit"},
    "edtm:1": {"launch": "talonLaunch"},
    "efdr:1": {"launch": "faerieLaunch"},
    "efon:1": {"launch": "claw"},
    "ehip:1": {"launch": "claw"},
    "ehpr:1": {"launch": "bowArrow"},
    "emtg:1": {"launch": "ancientSwing"},
    "emtg:2": {"launch": "ancientSwing"},
    "esen:1": {"launch": "glaive"},
    "espv:1": {"launch": "gargoyleLaunch"},
    "etoa:1": {"launch": "ancientSwing"},
    "etoa:2": {"launch": "ancientSwing"},
    "etoe:1": {"launch": "ancientSwing"},
    "etoe:2": {"launch": "ancientSwing"},
    "etol:1": {"launch": "ancientSwing"},
    "etol:2": {"launch": "ancientSwing"},
    "etrp:1": {"launch": "ancientSwing"},
    "etrp:2": {"launch": "boulderLaunch", "impact": "boulderHit"},
    "even:1": {"launch": "farseerLaunch"},

    # --- Summons, Tavern Heroes & Neutral Creeps in WC3_UNIT_SPECS (zero extra audio bytes) ---
    "Nalc:1": {"launch": "axe"},
    "Nalc:2": {"launch": "bottleThrow", "impact": "acid"},
    "Nbrn:1": {"launch": "bowArrow"},
    "Nbrn:2": {"launch": "bowArrow"},
    "Nbst:1": {"launch": "axe"},
    "Nbst:2": {"launch": "shadowHunterLaunch"},
    "Nfir:1": {"launch": "fireballLaunch", "impact": "fireballHit"},
    "Nfir:2": {"launch": "fireballLaunch", "impact": "fireballHit"},
    "Nngs:1": {"launch": "bowArrow"},
    "Nngs:2": {"launch": "bowArrow"},
    "Npbm:1": {"launch": "hammerSwing"},
    "Npbm:2": {"launch": "bottleThrow"},
    "Nplh:1": {"launch": "blade2"},
    "Nplh:2": {"launch": "demonChaosLaunch", "impact": "demonChaosHit"},
    "Nrob:1": {"launch": "hammerSwing"},
    "Nrob:2": {"launch": "rocketLaunch", "impact": "rocketHit"},
    "Ntin:1": {"launch": "hammerSwing"},
    "Ntin:2": {"launch": "rocketLaunch", "impact": "rocketHit"},
    "nba2:1": {"launch": "fireballLaunch", "impact": "fireballHit"},
    "nba2:2": {"launch": "blade2"},
    "ncg1:1": {"launch": "hammerSwing"},
    "ncg2:1": {"launch": "hammerSwing"},
    "ncgb:1": {"launch": "hammerSwing"},
    "ndr1:1": {"launch": "blade1"},
    "ndr2:1": {"launch": "blade1"},
    "ndr3:1": {"launch": "blade2"},
    "nfsh:1": {"launch": "fireballLaunch", "impact": "fireballHit"},
    "nfsp:1": {"launch": "fireballLaunch", "impact": "fireballHit"},
    "nftb:1": {"launch": "axe"},
    "nftk:1": {"launch": "axe"},
    "nftr:1": {"launch": "axe"},
    "nftt:1": {"launch": "axe"},
    "nggr:1": {"launch": "ancientSwing"},
    "nggr:2": {"launch": "boulderLaunch", "impact": "boulderHit"},
    "ngir:1": {"launch": "axe"},
    "ngir:2": {"launch": "axe"},
    "ngna:1": {"launch": "bowArrow"},
    "ngnb:1": {"launch": "hammerSwing"},
    "ngno:1": {"launch": "hammerSwing"},
    "ngnv:1": {"launch": "hammerSwing"},
    "ngnw:1": {"launch": "farseerLaunch"},
    "ngrk:1": {"launch": "ancientSwing"},
    "ngst:1": {"launch": "ancientSwing"},
    "ngst:2": {"launch": "boulderLaunch", "impact": "boulderHit"},
    "ngz1:1": {"launch": "claw"},
    "ngz2:1": {"launch": "claw"},
    "ngz3:1": {"launch": "claw"},
    "ninf:1": {"launch": "ancientSwing"},
    "nkob:1": {"launch": "axe"},
    "nkog:1": {"launch": "sorcLaunch"},
    "nkot:1": {"launch": "axe"},
    "nlv1:1": {"launch": "fireballLaunch", "impact": "fireballHit"},
    "nlv2:1": {"launch": "fireballLaunch", "impact": "fireballHit"},
    "nlv3:1": {"launch": "fireballLaunch", "impact": "fireballHit"},
    "nmrl:1": {"launch": "claw"},
    "nmrm:1": {"launch": "claw"},
    "nmrr:1": {"launch": "spearThrow"},
    "nogm:1": {"launch": "hammerSwing"},
    "nogr:1": {"launch": "hammerSwing"},
    "nomg:1": {"launch": "hammerSwing"},
    "npn1:1": {"launch": "blade1"},
    "npn2:1": {"launch": "talonLaunch"},
    "npn3:1": {"launch": "ancientSwing"},
    "nqb1:1": {"launch": "spearThrow"},
    "nqb2:1": {"launch": "spearThrow"},
    "nqb3:1": {"launch": "spearThrow"},
    "nrdk:1": {"launch": "fireballLaunch", "impact": "fireballHit"},
    "nrdk:2": {"launch": "fireballLaunch", "impact": "fireballHit"},
    "ntrg:1": {"launch": "claw"},
    "nwe2:1": {"launch": "farseerLaunch", "impact": "lightning"},
    "nwe3:1": {"launch": "farseerLaunch", "impact": "lightning"},
    "nwzg:1": {"launch": "sorcLaunch"},
}

# Spell routing: "4-char spellId" -> {optional "cast": key, optional "hit": key, optional "end": key}.
# Covers all 197 WC3 4-letter spells that emit type:'spell' presentation events in src/domain/,
# plus Agyb/Aroc weapon-upgrade IDs. Pure silent stat auras (AHab, AHad, AEar, AOae, AUau) emit
# no presentation events and are intentionally omitted.
SPELL_ROUTES: dict[str, dict[str, str]] = {
    # --- Human (29 event-emitting spells + Agyb/Aroc) ---
    "AHav": {"cast": "stoneForm"},
    "AHbh": {"hit": "stormBoltHit"},
    "AHbn": {"cast": "banish"},
    "AHbz": {"cast": "blizzardCast", "hit": "blizzardWave"},
    "AHdr": {"cast": "siphonMana", "hit": "siphonMana"},
    "AHds": {"cast": "divineShield"},
    "AHfs": {"cast": "flameStrike"},
    "AHhb": {"cast": "holyLight"},
    "AHmt": {"cast": "massTeleport"},
    "AHpx": {"cast": "phoenixBirth"},
    "AHre": {"cast": "resurrect"},
    "AHta": {"cast": "revealMap"},
    "AHtb": {"cast": "stormBoltLaunch", "hit": "stormBoltHit"},
    "AHtc": {"cast": "thunderClap"},
    "AHwe": {"cast": "summonWater"},
    "Aclf": {"cast": "cloudFog"},
    "Acmg": {"cast": "controlMagic"},
    "Adef": {"cast": "defend", "end": "defend"},
    "Adis": {"cast": "dispelMagic"},
    "Afla": {"cast": "flare"},
    "Agyb": {"cast": "drop", "hit": "bomb"},
    "Ahea": {"cast": "heal"},
    "Ainf": {"cast": "innerFire"},
    "Aivs": {"cast": "invisibility"},
    "Amic": {"cast": "callToArms"},
    "Amil": {"cast": "defend"},
    "Amls": {"cast": "shackles"},
    "Aply": {"cast": "polymorph"},
    "Aroc": {"cast": "rocketLaunch", "hit": "rocketHit"},
    "Aslo": {"cast": "slow"},
    "Asps": {"cast": "spellSteal"},

    # --- Orc (30 event-emitting spells) ---
    "AOcl": {"cast": "lightning", "hit": "lightning"},
    "AOcr": {"hit": "criticalStrike"},
    "AOeq": {"cast": "earthquake"},
    "AOfs": {"cast": "revealMap"},
    "AOhw": {"cast": "healingWave", "hit": "healingWave"},
    "AOhx": {"cast": "hexPoof"},
    "AOmi": {"cast": "mirrorImage"},
    "AOre": {"cast": "reincarnation"},
    "AOsf": {"cast": "feralSpirit"},
    "AOsh": {"cast": "shockwave"},
    "AOsw": {"cast": "placeWard"},
    "AOvd": {"cast": "voodoo"},
    "AOwk": {"cast": "windWalk"},
    "AOws": {"cast": "warStomp"},
    "AOww": {"cast": "whirlwind"},
    "Aast": {"cast": "ancestralSpirit"},
    "Ablo": {"cast": "bloodlust"},
    "Abof": {"hit": "liquidFire"},
    "Absk": {"cast": "berserk"},
    "Acpf": {"cast": "spiritMorph"},
    "Adcn": {"cast": "disenchant"},
    "Adev": {"cast": "devour"},
    "Aens": {"cast": "ensnareLaunch", "hit": "ensnareHit"},
    "Aeye": {"cast": "placeWard"},
    "Ahwd": {"cast": "placeWard"},
    "Alsh": {"cast": "lightningShield"},
    "Apg2": {"cast": "purge"},
    "Aspl": {"cast": "spiritLink", "hit": "spiritLink"},
    "Asta": {"cast": "placeWard"},
    "Auco": {"cast": "bomb"},

    # --- Undead (40 event-emitting spells) ---
    "AUan": {"cast": "raiseSkeleton"},
    "AUav": {"hit": "heal"},
    "AUcb": {"cast": "scarabBirth"},
    "AUcs": {"cast": "carrionSwarm"},
    "AUdc": {"cast": "deathCoilLaunch", "hit": "deathCoilHit"},
    "AUdd": {"cast": "deathDecay"},
    "AUdp": {"cast": "deathPact"},
    "AUdr": {"cast": "darkRitual"},
    "AUfn": {"cast": "frostNova"},
    "AUfu": {"cast": "frostArmor"},
    "AUim": {"cast": "impale", "hit": "impaleHit"},
    "AUin": {"cast": "infernal"},
    "AUls": {"cast": "locustSwarm"},
    "AUsl": {"cast": "sleep"},
    "AUts": {"hit": "thornsReflect"},
    "Aabs": {"cast": "absorbMana"},
    "Aam2": {"cast": "antiMagicShell"},
    "Aave": {"cast": "obsidianMorph"},
    "Abu2": {"cast": "burrow"},
    "Abu3": {"cast": "burrow"},
    "Abur": {"cast": "burrow"},
    "Acan": {"cast": "cannibalize"},
    "Acn2": {"cast": "cannibalize"},
    "Acri": {"cast": "cripple"},
    "Acrs": {"cast": "curse"},
    "Advm": {"cast": "devourMagic"},
    "Afak": {"cast": "arcaneBolt", "hit": "annihilationHit"},
    "Afrz": {"cast": "frostBreath", "hit": "freezeHit"},
    "Acor": {"cast": "acidLaunch", "hit": "acid"},
    "Alit": {"cast": "farseerLaunch", "hit": "lightning"},
    "Alam": {"cast": "darkRitual"},
    "Amed": {"cast": "loadUnload"},
    "Amel": {"cast": "loadUnload"},
    "Aps2": {"cast": "possessionLaunch", "end": "possessionHit"},
    "Apts": {"hit": "meatWagonHit"},
    "Arai": {"cast": "raiseSkeleton"},
    "Arpl": {"cast": "heal"},
    "Arpm": {"cast": "spiritTouch"},
    "Asac": {"cast": "darkRitual"},
    "Astn": {"cast": "stoneForm"},
    "Auhf": {"cast": "unholyFrenzy"},
    "Auns": {"cast": "unsummon"},
    "Aweb": {"cast": "webLaunch", "hit": "webHit"},

    # --- Night Elf (40 event-emitting spells) ---
    "AEah": {"hit": "thornsReflect"},
    "AEbl": {"cast": "blink"},
    "AEer": {"cast": "entanglingRoots"},
    "AEev": {"hit": "shadowMeld"},
    "AEfk": {"cast": "fanOfKnives"},
    "AEfn": {"cast": "forceOfNature"},
    "AEim": {"cast": "immolationOn", "end": "immolationOff"},
    "AEmb": {"cast": "manaBurn"},
    "AEme": {"cast": "metamorphosis"},
    "AEsf": {"cast": "starfall", "hit": "rainOfFireHit"},
    "AEsh": {"cast": "shadowStrikeLaunch", "hit": "shadowStrikeHit"},
    "AEst": {"cast": "owlScout"},
    "AEsv": {"cast": "feralSpirit"},
    "AEtq": {"cast": "tranquility"},
    "AHfa": {"cast": "searingArrow", "hit": "searingArrowHit"},
    "Aadm": {"cast": "dispelMagic"},
    "Abrf": {"cast": "barkSkin"},
    "Aco2": {"cast": "tameHippogryph"},
    "Aco3": {"cast": "tameHippogryph"},
    "Acyc": {"cast": "cyclone"},
    "Adec": {"cast": "tameHippogryph"},
    "Adtn": {"cast": "wispDetonate"},
    "Aeat": {"cast": "eatTree"},
    "Aent": {"cast": "entangleMine"},
    "Aesn": {"cast": "owlScout"},
    "Afa2": {"cast": "faerieFire"},
    "Afae": {"cast": "faerieFire"},
    "Agra": {"cast": "rootAncient"},
    "Ambt": {"cast": "rejuvenation"},
    "Amfl": {"cast": "manaFlare", "hit": "manaFlare"},
    "Apsh": {"cast": "phaseShift"},
    "Ara2": {"cast": "battleRoar"},
    "Arav": {"cast": "crowMorph"},
    "Arej": {"cast": "rejuvenation"},
    "Aro1": {"cast": "rootAncient"},
    "Aro2": {"cast": "rootAncient"},
    "Aroa": {"cast": "battleRoar"},
    "Ashm": {"cast": "shadowMeld"},
    "Atau": {"cast": "taunt"},
    "Avng": {"cast": "feralSpirit"},

    # --- Items, Tavern Heroes & Neutral Creep event-emitting spells (58 spells) ---
    "AIrc": {"cast": "reincarnation"},
    "Ablp": {"cast": "darkRitual"},
    "ACbb": {"cast": "bloodlust"},
    "ACcr": {"cast": "curse"},
    "ACcy": {"cast": "cyclone"},
    "ACd2": {"cast": "dispelMagic"},
    "ACdm": {"cast": "dispelMagic"},
    "ACen": {"cast": "ensnareLaunch", "hit": "ensnareHit"},
    "ACif": {"cast": "innerFire"},
    "ACls": {"cast": "lightningShield"},
    "ACpu": {"cast": "purge"},
    "ACrf": {"cast": "rainOfFireHit", "hit": "rainOfFireHit"},
    "ACsw": {"cast": "slow"},
    "ACtb": {"cast": "boulderLaunch", "hit": "boulderHit"},
    "ACtc": {"cast": "thunderClap"},
    "ANab": {"cast": "bottleThrow", "hit": "acidBombHit"},
    "ANba": {"cast": "bowArrow", "hit": "blackArrowHit"},
    "ANbf": {"cast": "breathOfFire"},
    "ANca": {"hit": "axe"},
    "ANch": {"cast": "controlMagic"},
    "ANcr": {"cast": "berserk"},
    "ANcs": {"cast": "rocketLaunch", "hit": "rocketHit"},
    "ANdb": {"hit": "criticalStrike"},
    "ANdh": {"cast": "bottleThrow"},
    "ANdo": {"cast": "doom"},
    "ANdr": {"cast": "siphonMana"},
    "ANef": {"cast": "pandaUlt", "end": "hexPoof"},
    "ANeg": {"hit": "tinkerMorph"},
    "ANfa": {"cast": "frostArrowLaunch", "hit": "frostArrowHit"},
    "ANfl": {"cast": "lightning", "hit": "lightning"},
    "ANhs": {"cast": "rejuvenation"},
    "ANht": {"cast": "howlOfTerror"},
    "ANia": {"cast": "fireballLaunch", "hit": "incinerateHit"},
    "ANlm": {"cast": "fireballHit", "hit": "fireballHit"},
    "ANms": {"cast": "manaShield", "end": "manaShield"},
    "ANrf": {"cast": "rainOfFireHit", "hit": "rainOfFireHit"},
    "ANrg": {"cast": "tinkerMorph"},
    "ANsg": {"cast": "feralSpirit"},
    "ANsi": {"cast": "banish"},
    "ANso": {"cast": "flameStrike"},
    "ANsq": {"cast": "feralSpirit"},
    "ANst": {"cast": "stampedeCast", "hit": "warStomp"},
    "ANsw": {"cast": "feralSpirit"},
    "ANsy": {"cast": "tinkerMorph", "hit": "tinkerMorph"},
    "ANta": {"cast": "taunt"},
    "ANtm": {"cast": "transmute"},
    "ANto": {"cast": "cyclone"},
    "ANvc": {"cast": "earthquake", "hit": "catapultHit"},
    "ANwk": {"cast": "windWalk"},
    "Adsm": {"cast": "dispelMagic"},
    "Afzy": {"cast": "berserk"},
    "Anh1": {"cast": "heal"},
    "Anh2": {"cast": "heal"},
    "Asd2": {"hit": "bomb"},
    "Asd3": {"hit": "bomb"},
    "Asdg": {"hit": "bomb"},
    "Asds": {"cast": "bomb"},
    "Awrs": {"cast": "warStomp"},
}


def normalize_casc_stem(casc_path: str) -> str:
    low = casc_path.lower()
    if ":_hd.w3mod:" in low:
        return low.split(":_hd.w3mod:", 1)[1]
    if low.startswith("war3.w3mod:"):
        return low.split("war3.w3mod:", 1)[1]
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
        if "_locales/" in low or "music/" in low or "dialogue/" in low:
            raise ValueError(f"Forbidden music/locale/dialogue path: {key}")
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


def trim_and_encode_mp3(src_flac: Path, dst_mp3: Path, max_dur_sec: float) -> tuple[bytes, dict]:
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

    core_frames = np.where(rms_env >= max_rms * 0.14)[0]
    if core_frames.size == 0:
        raise ValueError(f"No core onset above RMS threshold in {src_flac}")

    first_core = int(core_frames[0])
    back_limit = max(0, first_core - int(0.045 * SAMPLE_RATE))
    onset_idx = first_core
    floor_rms = max(0.0025, max_rms * 0.025)
    while onset_idx > back_limit and rms_env[onset_idx] > floor_rms:
        onset_idx -= 1
    start_idx = max(0, onset_idx - int(0.004 * SAMPLE_RATE))

    tail_cores = np.where(rms_env[start_idx:] >= max_rms * 0.06)[0]
    last_core = start_idx + (int(tail_cores[-1]) if tail_cores.size else int(core_frames[-1]) - start_idx)
    fwd_limit = min(samples.size - 1, last_core + int(0.45 * SAMPLE_RATE))
    tail_idx = last_core
    tail_floor = max(0.0018, max_rms * 0.012)
    while tail_idx < fwd_limit and rms_env[tail_idx] > tail_floor:
        tail_idx += 1
    post_pad = int(0.022 * SAMPLE_RATE)
    max_samples = int(round(max_dur_sec * SAMPLE_RATE))
    end_idx = min(samples.size, tail_idx + post_pad, start_idx + max_samples)
    was_capped = (start_idx + max_samples) < min(samples.size, tail_idx + post_pad)

    clip = samples[start_idx:end_idx].copy()
    if clip.size < int(0.06 * SAMPLE_RATE):
        raise ValueError(f"Trimmed clip unexpectedly short ({clip.size} samples): {src_flac}")

    clip_peak = float(np.max(np.abs(clip)))
    target_peak = 0.86
    gain = min(2.8, target_peak / clip_peak) if clip_peak < target_peak else (0.90 / clip_peak if clip_peak > 0.90 else 1.0)
    clip *= gain

    fade_in_n = min(int(0.003 * SAMPLE_RATE), clip.size // 4)
    if fade_in_n > 1:
        clip[:fade_in_n] *= np.linspace(0.0, 1.0, fade_in_n, dtype=np.float32)
    fade_out_sec = 0.048 if was_capped else 0.014
    fade_out_n = min(int(fade_out_sec * SAMPLE_RATE), clip.size // 3)
    if fade_out_n > 1:
        t = np.linspace(0.0, np.pi, fade_out_n, dtype=np.float32)
        clip[-fade_out_n:] *= 0.5 * (1.0 + np.cos(t))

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
            MP3_BITRATE,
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
    if v_arr.size < int(0.06 * SAMPLE_RATE) or not np.isfinite(v_arr).all() or float(np.max(np.abs(v_arr))) < 0.1:
        raise RuntimeError(f"Round-trip decode validation failed for {dst_mp3}")

    stats = {
        "rawDurMs": round(raw_dur * 1000),
        "trimLeadMs": round(start_idx * 1000 / SAMPLE_RATE),
        "outDurMs": round(clip.size * 1000 / SAMPLE_RATE),
        "mp3Bytes": len(mp3_bytes),
    }
    return mp3_bytes, stats


def validate_manifest(sounds: dict[str, list[str]], sources: dict[str, list[str]]) -> None:
    p0_keys = set(P0_KEYS)
    p0_stems = set(P0_NORMALIZED_STEMS)
    if P0_JSON.is_file():
        p0_data = json.loads(P0_JSON.read_text(encoding="utf-8"))
        p0_keys |= set(p0_data.get("sounds", {}).keys())
        for paths in p0_data.get("sources", {}).values():
            for p in paths:
                p0_stems.add(normalize_casc_stem(p))

    dup_keys = set(sounds.keys()) & p0_keys
    if dup_keys:
        raise ValueError(f"Duplicate sound keys colliding with P0: {sorted(dup_keys)}")

    seen_stems: dict[str, str] = {}
    for key, paths in sources.items():
        for p in paths:
            stem = normalize_casc_stem(p)
            if stem in p0_stems:
                raise ValueError(f"Audio asset '{p}' in key '{key}' duplicates P0 audio pool")
            if stem in seen_stems and seen_stems[stem] != key:
                raise ValueError(f"Audio asset '{p}' packed twice across '{seen_stems[stem]}' and '{key}'")
            seen_stems[stem] = key

    valid_keys = set(sounds.keys()) | p0_keys
    referenced_extra: set[str] = set()

    for slot_key, stages in WEAPON_ROUTES.items():
        parts = slot_key.split(":")
        if len(parts) != 2 or len(parts[0]) != 4 or parts[1] not in ("1", "2"):
            raise ValueError(f"Invalid weapon slot key format: {slot_key}")
        if not stages or "launch" not in stages:
            raise ValueError(f"Weapon slot '{slot_key}' missing required 'launch' stage")
        for st, skey in stages.items():
            if st not in ("launch", "impact"):
                raise ValueError(f"Invalid weapon stage '{st}' on '{slot_key}'")
            if skey not in valid_keys:
                raise ValueError(f"Unknown sound key '{skey}' referenced by weapon '{slot_key}.{st}'")
            if skey in sounds:
                referenced_extra.add(skey)

    for spell_id, stages in SPELL_ROUTES.items():
        if len(spell_id) != 4 or not stages:
            raise ValueError(f"Invalid spell entry: {spell_id}")
        for st, skey in stages.items():
            if st not in ("cast", "hit", "end"):
                raise ValueError(f"Invalid spell stage '{st}' on '{spell_id}'")
            if skey not in valid_keys:
                raise ValueError(f"Unknown sound key '{skey}' referenced by spell '{spell_id}.{st}'")
            if skey in sounds:
                referenced_extra.add(skey)

    unused = set(sounds.keys()) - referenced_extra
    if unused:
        raise ValueError(f"Unreferenced extra sound keys would bloat bundle: {sorted(unused)}")

    if WEAPON_CSV.is_file():
        with WEAPON_CSV.open(encoding="utf-8-sig") as fp:
            csv_slots = {f"{row['原始编号']}:{row['槽位']}" for row in csv.DictReader(fp)}
        missing_csv = sorted(csv_slots - set(WEAPON_ROUTES.keys()))
        if missing_csv:
            raise ValueError(f"Missing CSV weapon slots in WEAPON_ROUTES: {missing_csv}")


def build_extra_sounds() -> dict:
    # Publish only referenced outputs. Preserve other local takes and the
    # previous manifest until all replacement clips are ready.
    by_lower = load_casc_case_map()
    resolved_specs: dict[str, list[tuple[str, float]]] = {}
    all_casc_paths: list[str] = []

    for key, entries in EXTRA_SOUND_SPECS.items():
        group: list[tuple[str, float]] = []
        for low_path, max_dur in entries:
            exact = by_lower.get(low_path.lower())
            if not exact:
                raise FileNotFoundError(f"CASC asset not found for '{key}': {low_path}")
            group.append((exact, max_dur))
            all_casc_paths.append(exact)
        resolved_specs[key] = group

    extracted = ensure_private_extracted(all_casc_paths)

    sounds: dict[str, list[str]] = {}
    sources: dict[str, list[str]] = {}
    summary_rows: list[str] = []
    total_mp3_bytes = 0

    for key, entries in resolved_specs.items():
        uris: list[str] = []
        srcs: list[str] = []
        for idx, (casc_path, max_dur) in enumerate(entries, start=1):
            flac_file = extracted.get(casc_path)
            if flac_file is None or not flac_file.is_file():
                raise FileNotFoundError(f"Failed to extract CASC file: {casc_path}")
            mp3_file = MP3_CACHE / f"{key}-{idx:02d}.mp3"
            mp3_bytes, st = trim_and_encode_mp3(flac_file, mp3_file, max_dur)
            uri = "data:audio/mpeg;base64," + base64.b64encode(mp3_bytes).decode("ascii")
            uris.append(uri)
            srcs.append(casc_path)
            total_mp3_bytes += st["mp3Bytes"]
            summary_rows.append(
                f"  {key}-{idx:02d}: {casc_path} "
                f"(lead -{st['trimLeadMs']}ms, {st['rawDurMs']}ms -> {st['outDurMs']}ms, {st['mp3Bytes']} B)"
            )
        sounds[key] = uris
        sources[key] = srcs

    validate_manifest(sounds, sources)

    payload = {
        "version": 1,
        "sounds": sounds,
        "sources": sources,
        "weapons": WEAPON_ROUTES,
        "spells": SPELL_ROUTES,
    }
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    tmp_json = OUT_JSON.with_suffix(".json.tmp")
    tmp_json.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    tmp_json.replace(OUT_JSON)

    print(
        f"PLACEHOLDER_WC3 extra sounds: {len(sounds)} new categories, "
        f"{sum(len(v) for v in sounds.values())} clips, "
        f"{len(WEAPON_ROUTES)} weapon slots, {len(SPELL_ROUTES)} spells, "
        f"raw MP3 {total_mp3_bytes / 1024:.1f} KB, JSON {OUT_JSON.stat().st_size / 1024:.1f} KB"
    )
    for row in summary_rows:
        print(row)
    return payload


if __name__ == "__main__":
    build_extra_sounds()
