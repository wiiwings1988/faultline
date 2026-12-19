#!/usr/bin/env python3
"""
PLACEHOLDER_SC2: Offline StarCraft II (3.1.4 LotV + Liberty Campaign Firebat fallback)
GameData XML -> Web Data-Driven Compiler.

Reads the 5-layer SC2 multiplayer mod stack (core -> liberty -> swarm -> void -> voidmulti)
from `参考/sc2-placeholder/raw/`, with read-only CASC fallback to `campaigns/liberty.sc2campaign`
ONLY for campaign-exclusive IDs not present in multiplayer (such as `Firebat`), resolves:
  1. SC2 Galaxy class hierarchy defaults (<CWeapon default="1"> -> <CWeaponLegacy default="1">, etc.)
  2. Named abstract templates & parent="..." chains
  3. Token substitutions (##id##, ##unitName##, ##effectAttack##) and numeric index="N" array overrides

Given root CUnit IDs (default: all 40 Terran combat/support units & structures), automatically
extracts the transitive closure of:
  CUnit -> CWeapon* -> CTurret -> CEffect* (Damage, Set, Switch, Persistent, EnumArea, LaunchMissile,
           ApplyBehavior, RemoveBehavior) -> CMover* -> CBehavior* -> CValidator*
        -> CAbil* -> CRequirement / CRequirementNode* -> CUpgrade*
        -> CActorUnit / CActorMissile / CActorAction
and emits `src/units/sc2-gamedata.generated.ts` plus syncs upgrade-referenced wireframes.
"""
from __future__ import annotations

import argparse
import copy
import json
import re
import shutil
import subprocess
import tempfile
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Any

SCRIPT_DIR = Path(__file__).resolve().parent
WORKTREE_ROOT = SCRIPT_DIR.parent.parent
MAIN_REPO_ROOT = (
    WORKTREE_ROOT.parent.parent
    if (WORKTREE_ROOT.parent.name == ".work")
    else WORKTREE_ROOT
)
RAW_SC2_DIR = MAIN_REPO_ROOT / "参考/sc2-placeholder/raw"
PLACEHOLDER_PNG_DIR = MAIN_REPO_ROOT / "参考/sc2-placeholder/png/textures"
CASC_DIR = MAIN_REPO_ROOT / "参考/sc2-casc"
CASC_TOOL = MAIN_REPO_ROOT / "参考/tools/casc_tool"

MOD_CHAIN = [
    "mods/core.sc2mod",
    "mods/liberty.sc2mod",
    "mods/swarm.sc2mod",
    "mods/void.sc2mod",
    "mods/voidmulti.sc2mod",
]

ALL_TERRAN_UNIT_IDS = [
    "SCV", "MULE", "Marine", "Firebat", "Marauder", "Reaper", "Ghost",
    "Hellion", "HellionTank", "WidowMine", "SiegeTank", "SiegeTankSieged",
    "Cyclone", "Thor", "VikingFighter", "VikingAssault", "Medivac",
    "Liberator", "LiberatorAG", "Raven", "AutoTurret", "Banshee", "Battlecruiser",
    "CommandCenter", "OrbitalCommand", "PlanetaryFortress",
    "SupplyDepot", "SupplyDepotLowered", "Refinery", "Barracks",
    "EngineeringBay", "Bunker", "MissileTurret", "Factory", "Armory",
    "Starport", "FusionCore", "GhostAcademy", "TechLab", "Reactor",
]

ALL_ZERG_UNIT_IDS = [
    "Larva", "Egg", "Drone", "Overlord", "Overseer", "Zergling", "Baneling", "Queen",
    "Roach", "Ravager", "Hydralisk", "LurkerMP", "LurkerMPBurrowed",
    "Mutalisk", "Corruptor", "BroodLord", "Broodling",
    "SwarmHostMP", "LocustMP", "Infestor", "Viper", "Ultralisk",
    "Hatchery", "Lair", "Hive", "Extractor", "SpawningPool", "EvolutionChamber",
    "RoachWarren", "BanelingNest", "SpineCrawler", "SporeCrawler",
    "HydraliskDen", "LurkerDenMP", "Spire", "GreaterSpire",
    "InfestationPit", "NydusNetwork", "UltraliskCavern", "CreepTumorBurrowed",
]

ALL_PROTOSS_UNIT_IDS = [
    "Probe", "Zealot", "Stalker", "Sentry", "Adept", "HighTemplar", "DarkTemplar", "Archon",
    "Observer", "WarpPrism", "WarpPrismPhasing", "Immortal", "Colossus", "Disruptor",
    "Phoenix", "VoidRay", "Oracle", "Tempest", "Carrier", "Interceptor", "Mothership",
    "Nexus", "Pylon", "Assimilator", "Gateway", "WarpGate", "Forge", "PhotonCannon",
    "CyberneticsCore", "TwilightCouncil", "TemplarArchive", "DarkShrine",
    "RoboticsFacility", "RoboticsBay", "Stargate", "FleetBeacon",
]

ALL_SC2_UNIT_IDS = ALL_TERRAN_UNIT_IDS + ALL_ZERG_UNIT_IDS + ALL_PROTOSS_UNIT_IDS

CLASS_PARENTS: dict[str, str] = {
    "CWeaponLegacy": "CWeapon",
    "CWeaponStrafe": "CWeapon",
    "CAbilEffectInstant": "CAbilEffect",
    "CAbilEffectTarget": "CAbilEffect",
    "CAbilEffect": "CAbil",
    "CAbilBehavior": "CAbil",
    "CAbilAttack": "CAbil",
    "CAbilMove": "CAbil",
    "CAbilStop": "CAbil",
    "CAbilTrain": "CAbilQueueable",
    "CAbilResearch": "CAbilQueueable",
    "CAbilMorph": "CAbilQueueable",
    "CAbilQueueable": "CAbil",
    "CBehaviorBuff": "CBehavior",
    "CActorUnit": "CActorModel",
    "CActorMissile": "CActorUnit",
    "CActorModel": "CActorBearings",
    "CActorBearings": "CActorBase",
    "CActorAction": "CActorBase",
    "CActorBase": "CActor",
    "CMoverMissile": "CMover",
}

REPEATABLE_SCALAR_TAGS = {
    "WeaponArray",
    "TurretArray",
    "AbilArray",
    "BehaviorArray",
    "EffectArray",
    "CaseArray",
    "PeriodicEffectArray",
    "PeriodicOffsetArray",
    "PeriodicPeriodArray",
    "ValidatorArray",
    "ExcludeArray",
    "IncludeArray",
    "GlossaryStrongArray",
    "GlossaryWeakArray",
    "AssetArray",
    "OperandArray",
    "NodeArray",
    "AreaArray",
    "MotionPhases",
    "Movers",
    "Modification",
    "Cost",
    "CmdButtonArray",
    "On",
    "Wireframe",
    "GroupIcon",
    "DeathArray",
    "LaunchAssets",
    "ImpactMap",
}


def class_chain(tag: str) -> list[str]:
    chain = [tag]
    cur = tag
    while cur in CLASS_PARENTS:
        cur = CLASS_PARENTS[cur]
        chain.append(cur)
    if tag.startswith("CEffect") and tag != "CEffect" and "CEffect" not in chain:
        chain.append("CEffect")
    elif tag.startswith("CValidator") and tag != "CValidator" and "CValidator" not in chain:
        chain.append("CValidator")
    elif tag.startswith("CRequirement") and tag not in ("CRequirement", "CRequirementNode") and "CRequirementNode" not in chain:
        chain.append("CRequirementNode")
    chain.reverse()
    return chain


def apply_xml_element(rec: dict[str, Any], elem: ET.Element) -> None:
    fields: dict[str, Any] = rec["fields"]
    for child in elem:
        ctag = child.tag
        cattrs = dict(child.attrib)

        if cattrs.get("removed") == "1" and "index" not in cattrs:
            fields.pop(ctag, None)
            continue

        # Keyed flag/cost map: <Attributes index="Light" value="1"/>
        if (
            "index" in cattrs
            and "value" in cattrs
            and len(cattrs) == 2
            and len(child) == 0
            and not cattrs["index"].isdigit()
            and ctag not in REPEATABLE_SCALAR_TAGS
        ):
            d = fields.setdefault(ctag, {})
            if isinstance(d, dict):
                d[cattrs["index"]] = cattrs["value"]
                continue

        sub_children = []
        for sc in child:
            sc_entry: dict[str, Any] = {sc.tag: dict(sc.attrib)}
            if len(sc) > 0:
                sc_entry["_children"] = [{ssc.tag: dict(ssc.attrib)} for ssc in sc]
            sub_children.append(sc_entry)

        entry: dict[str, Any] = dict(cattrs)
        if sub_children:
            entry["_children"] = sub_children

        if list(cattrs.keys()) == ["value"] and not sub_children and ctag not in REPEATABLE_SCALAR_TAGS:
            fields[ctag] = cattrs["value"]
        else:
            lst = fields.setdefault(ctag, [])
            if not isinstance(lst, list):
                lst = [{"value": lst}] if isinstance(lst, str) else [lst]
                fields[ctag] = lst
            if "index" in cattrs and cattrs["index"].isdigit():
                idx = int(cattrs["index"])
                while len(lst) <= idx:
                    lst.append({})
                if cattrs.get("removed") == "1":
                    lst[idx] = {"_removed": "1"}
                else:
                    merged_item = dict(lst[idx]) if isinstance(lst[idx], dict) else {}
                    for k, v in entry.items():
                        if k != "index":
                            merged_item[k] = v
                    lst[idx] = merged_item
            else:
                lst.append(entry)


def load_merged_catalog(
    filename: str,
    tag_prefix: str,
    campaign_dir: Path | None = None,
) -> dict[str, dict[str, Any]]:
    class_defaults: dict[str, dict[str, Any]] = {}
    records: dict[str, dict[str, Any]] = {}

    def seed_from_class(tag: str) -> dict[str, Any]:
        rec: dict[str, Any] = {"_tag": tag, "_attrs": {}, "fields": {}}
        for cls_tag in class_chain(tag):
            if cls_tag in class_defaults:
                cdef = class_defaults[cls_tag]
                for k, v in cdef["fields"].items():
                    rec["fields"][k] = copy.deepcopy(v)
        return rec

    def ingest_xml_file(xp: Path, fallback_only: bool = False) -> None:
        if not xp.exists():
            return
        root = ET.parse(xp).getroot()
        for elem in root:
            if not elem.tag.startswith(tag_prefix):
                continue
            attrs = dict(elem.attrib)
            eid = attrs.get("id")
            is_default = attrs.get("default") == "1"

            if is_default and not eid:
                if fallback_only:
                    continue
                base = class_defaults.get(elem.tag)
                if base is None:
                    base = seed_from_class(elem.tag)
                    class_defaults[elem.tag] = base
                base["_attrs"].update(attrs)
                apply_xml_element(base, elem)
                continue

            if not eid:
                continue
            if fallback_only and eid in records:
                continue

            if eid in records:
                rec = records[eid]
                rec["_attrs"].update(attrs)
            else:
                parent_id = attrs.get("parent")
                if parent_id and parent_id in records:
                    rec = copy.deepcopy(records[parent_id])
                else:
                    rec = seed_from_class(elem.tag)
                rec["_tag"] = elem.tag
                rec["_attrs"].update(attrs)
                records[eid] = rec

            if "default" not in attrs:
                rec["_attrs"].pop("default", None)
            apply_xml_element(rec, elem)

    for mod in MOD_CHAIN:
        ingest_xml_file(RAW_SC2_DIR / mod / "base.sc2data/gamedata" / filename, fallback_only=False)

    if campaign_dir is not None:
        ingest_xml_file(campaign_dir / "campaigns/liberty.sc2campaign/base.sc2data/gamedata" / filename, fallback_only=True)

    return records


def load_gamestrings(locale_dir: str, campaign_dir: Path | None = None) -> dict[str, str]:
    out: dict[str, str] = {}
    if campaign_dir is not None:
        cp = campaign_dir / f"campaigns/liberty.sc2campaign/{locale_dir}/localizeddata/gamestrings.txt"
        if cp.exists():
            for line in cp.read_text(encoding="utf-8-sig", errors="replace").splitlines():
                if "=" in line:
                    k, v = line.split("=", 1)
                    out[k.strip()] = v.strip()
    for mod in MOD_CHAIN:
        p = RAW_SC2_DIR / mod / locale_dir / "localizeddata/gamestrings.txt"
        if not p.exists():
            continue
        for line in p.read_text(encoding="utf-8-sig", errors="replace").splitlines():
            if "=" in line:
                k, v = line.split("=", 1)
                out[k.strip()] = v.strip()
    return out


def expand_tokens(val: Any, tokens: dict[str, str]) -> Any:
    if isinstance(val, str):
        out = val
        for k, v in tokens.items():
            out = out.replace(f"##{k}##", v)
        return out
    if isinstance(val, list):
        return [expand_tokens(x, tokens) for x in val]
    if isinstance(val, dict):
        return {k: expand_tokens(v, tokens) for k, v in val.items()}
    return val


def num(val: Any, default: float = 0.0) -> float:
    if val is None:
        return default
    if isinstance(val, (int, float)):
        return float(val)
    if isinstance(val, str):
        try:
            return float(val.split(",")[0])
        except ValueError:
            return default
    return default


def clean_zh_name(raw: str, fallback: str) -> str:
    if not raw:
        return fallback
    return raw.split("///")[0].strip() or fallback


def parse_target_filters(raw: str) -> dict[str, Any]:
    if not raw:
        return {"layer": "both", "required": [], "excluded": []}
    parts = raw.split(";", 1)
    req = [x.strip() for x in parts[0].split(",") if x.strip() and x.strip() != "-"]
    exc = [x.strip() for x in (parts[1].split(",") if len(parts) > 1 else []) if x.strip() and x.strip() != "-"]
    layer = "both"
    if "Ground" in req or "Air" in exc:
        layer = "ground"
    elif "Air" in req or "Ground" in exc:
        layer = "air"
    return {"layer": layer, "required": req, "excluded": exc}


def dds_stem(path_str: str) -> str:
    if not path_str:
        return ""
    norm = path_str.replace("\\", "/").split("/")[-1]
    return re.sub(r"\.(dds|png|webp)$", "", norm, flags=re.IGNORECASE).lower()


def snake_case(camel: str) -> str:
    cleaned = re.sub(r"[^A-Za-z0-9]+", "_", camel).strip("_")
    s1 = re.sub(r"([A-Za-z])([A-Z][a-z]+)", r"\1_\2", cleaned)
    s2 = re.sub(r"([a-z0-9])([A-Z])", r"\1_\2", s1)
    return re.sub(r"_+", "_", s2).lower()


UNIT_KIND_MAP: dict[str, str] = {
    "Marine": "sc2_marine",
    "SCV": "sc2_scv",
    "MULE": "sc2_mule",
    "Firebat": "sc2_firebat",
    "Marauder": "sc2_marauder",
    "Reaper": "sc2_reaper",
    "Ghost": "sc2_ghost",
    "Hellion": "sc2_hellion",
    "HellionTank": "sc2_hellbat",
    "WidowMine": "sc2_widow_mine",
    "SiegeTank": "sc2_siege_tank",
    "SiegeTankSieged": "sc2_siege_tank_sieged",
    "Cyclone": "sc2_cyclone",
    "Thor": "sc2_thor",
    "VikingFighter": "sc2_viking_fighter",
    "VikingAssault": "sc2_viking_assault",
    "Medivac": "sc2_medivac",
    "Liberator": "sc2_liberator",
    "LiberatorAG": "sc2_liberator_ag",
    "Raven": "sc2_raven",
    "AutoTurret": "sc2_auto_turret",
    "Banshee": "sc2_banshee",
    "Battlecruiser": "sc2_battlecruiser",
    "CommandCenter": "sc2_command_center",
    "OrbitalCommand": "sc2_orbital_command",
    "PlanetaryFortress": "sc2_planetary_fortress",
    "SupplyDepot": "sc2_supply_depot",
    "SupplyDepotLowered": "sc2_supply_depot_lowered",
    "Refinery": "sc2_refinery",
    "Barracks": "sc2_barracks",
    "EngineeringBay": "sc2_engineering_bay",
    "Bunker": "sc2_bunker",
    "MissileTurret": "sc2_missile_turret",
    "Factory": "sc2_factory",
    "Armory": "sc2_armory",
    "Starport": "sc2_starport",
    "FusionCore": "sc2_fusion_core",
    "GhostAcademy": "sc2_ghost_academy",
    "TechLab": "sc2_tech_lab",
    "Reactor": "sc2_reactor",
    # Zerg
    "Larva": "sc2_larva",
    "Egg": "sc2_egg",
    "Drone": "sc2_drone",
    "Overlord": "sc2_overlord",
    "Overseer": "sc2_overseer",
    "Zergling": "sc2_zergling",
    "Baneling": "sc2_baneling",
    "Queen": "sc2_queen",
    "Roach": "sc2_roach",
    "Ravager": "sc2_ravager",
    "Hydralisk": "sc2_hydralisk",
    "LurkerMP": "sc2_lurker",
    "LurkerMPBurrowed": "sc2_lurker_burrowed",
    "Mutalisk": "sc2_mutalisk",
    "Corruptor": "sc2_corruptor",
    "BroodLord": "sc2_brood_lord",
    "Broodling": "sc2_broodling",
    "SwarmHostMP": "sc2_swarm_host",
    "LocustMP": "sc2_locust",
    "Infestor": "sc2_infestor",
    "Viper": "sc2_viper",
    "Ultralisk": "sc2_ultralisk",
    "Hatchery": "sc2_hatchery",
    "Lair": "sc2_lair",
    "Hive": "sc2_hive",
    "Extractor": "sc2_extractor",
    "SpawningPool": "sc2_spawning_pool",
    "EvolutionChamber": "sc2_evolution_chamber",
    "RoachWarren": "sc2_roach_warren",
    "BanelingNest": "sc2_baneling_nest",
    "SpineCrawler": "sc2_spine_crawler",
    "SporeCrawler": "sc2_spore_crawler",
    "HydraliskDen": "sc2_hydralisk_den",
    "LurkerDenMP": "sc2_lurker_den",
    "Spire": "sc2_spire",
    "GreaterSpire": "sc2_greater_spire",
    "InfestationPit": "sc2_infestation_pit",
    "NydusNetwork": "sc2_nydus_network",
    "UltraliskCavern": "sc2_ultralisk_cavern",
    "CreepTumorBurrowed": "sc2_creep_tumor",
    # Protoss
    "Probe": "sc2_probe",
    "Zealot": "sc2_zealot",
    "Stalker": "sc2_stalker",
    "Sentry": "sc2_sentry",
    "Adept": "sc2_adept",
    "HighTemplar": "sc2_high_templar",
    "DarkTemplar": "sc2_dark_templar",
    "Archon": "sc2_archon",
    "Observer": "sc2_observer",
    "WarpPrism": "sc2_warp_prism",
    "WarpPrismPhasing": "sc2_warp_prism_phasing",
    "Immortal": "sc2_immortal",
    "Colossus": "sc2_colossus",
    "Disruptor": "sc2_disruptor",
    "Phoenix": "sc2_phoenix",
    "VoidRay": "sc2_void_ray",
    "Oracle": "sc2_oracle",
    "Tempest": "sc2_tempest",
    "Carrier": "sc2_carrier",
    "Interceptor": "sc2_interceptor",
    "Mothership": "sc2_mothership",
    "Nexus": "sc2_nexus",
    "Pylon": "sc2_pylon",
    "Assimilator": "sc2_assimilator",
    "Gateway": "sc2_gateway",
    "WarpGate": "sc2_warpgate",
    "Forge": "sc2_forge",
    "PhotonCannon": "sc2_photon_cannon",
    "CyberneticsCore": "sc2_cybernetics_core",
    "TwilightCouncil": "sc2_twilight_council",
    "TemplarArchive": "sc2_templar_archive",
    "DarkShrine": "sc2_dark_shrine",
    "RoboticsFacility": "sc2_robotics_facility",
    "RoboticsBay": "sc2_robotics_bay",
    "Stargate": "sc2_stargate",
    "FleetBeacon": "sc2_fleet_beacon",
}

UPGRADE_KEY_TO_XML: dict[str, str] = {
    "stimpack": "Stimpack",
    "combat_shield": "ShieldWall",
    "concussive_shells": "PunisherGrenades",
    "infernal_preigniter": "HighCapacityBarrels",
    "cloaking_field": "BansheeCloak",
    "personal_cloaking": "PersonalCloaking",
    "weapon_refit": "BattlecruiserBehemothReactor",
    "hisec_autotracking": "HiSecAutoTracking",
    "building_armor": "TerranBuildingArmor",
    "infantry_weapons_1": "TerranInfantryWeaponsLevel1",
    "infantry_weapons_2": "TerranInfantryWeaponsLevel2",
    "infantry_weapons_3": "TerranInfantryWeaponsLevel3",
    "infantry_armor_1": "TerranInfantryArmorsLevel1",
    "infantry_armor_2": "TerranInfantryArmorsLevel2",
    "infantry_armor_3": "TerranInfantryArmorsLevel3",
    "vehicle_weapons_1": "TerranVehicleWeaponsLevel1",
    "vehicle_weapons_2": "TerranVehicleWeaponsLevel2",
    "vehicle_weapons_3": "TerranVehicleWeaponsLevel3",
    "vehicle_plating_1": "TerranVehicleAndShipArmorsLevel1",
    "vehicle_plating_2": "TerranVehicleAndShipArmorsLevel2",
    "vehicle_plating_3": "TerranVehicleAndShipArmorsLevel3",
    "ship_weapons_1": "TerranShipWeaponsLevel1",
    "ship_weapons_2": "TerranShipWeaponsLevel2",
    "ship_weapons_3": "TerranShipWeaponsLevel3",
    # Zerg upgrades
    "zerg_melee_1": "ZergMeleeWeaponsLevel1",
    "zerg_melee_2": "ZergMeleeWeaponsLevel2",
    "zerg_melee_3": "ZergMeleeWeaponsLevel3",
    "zerg_missile_1": "ZergMissileWeaponsLevel1",
    "zerg_missile_2": "ZergMissileWeaponsLevel2",
    "zerg_missile_3": "ZergMissileWeaponsLevel3",
    "zerg_carapace_1": "ZergGroundArmorsLevel1",
    "zerg_carapace_2": "ZergGroundArmorsLevel2",
    "zerg_carapace_3": "ZergGroundArmorsLevel3",
    "zerg_flyer_attack_1": "ZergFlyerWeaponsLevel1",
    "zerg_flyer_attack_2": "ZergFlyerWeaponsLevel2",
    "zerg_flyer_attack_3": "ZergFlyerWeaponsLevel3",
    "zerg_flyer_carapace_1": "ZergFlyerArmorsLevel1",
    "zerg_flyer_carapace_2": "ZergFlyerArmorsLevel2",
    "zerg_flyer_carapace_3": "ZergFlyerArmorsLevel3",
    "metabolic_boost": "zerglingmovementspeed",
    "adrenal_glands": "zerglingattackspeed",
    "centrifugal_hooks": "CentrifugalHooks",
    "glial_reconstitution": "GlialReconstitution",
    "grooved_spines": "hydraliskspeed",
    "muscular_augments": "HydraliskSpeedUpgrade",
    "chitinous_plating": "ChitinousPlating",
    "pneumatized_carapace": "overlordspeed",
    # Protoss upgrades
    "protoss_ground_weapons_1": "ProtossGroundWeaponsLevel1",
    "protoss_ground_weapons_2": "ProtossGroundWeaponsLevel2",
    "protoss_ground_weapons_3": "ProtossGroundWeaponsLevel3",
    "protoss_ground_armor_1": "ProtossGroundArmorsLevel1",
    "protoss_ground_armor_2": "ProtossGroundArmorsLevel2",
    "protoss_ground_armor_3": "ProtossGroundArmorsLevel3",
    "protoss_shields_1": "ProtossShieldsLevel1",
    "protoss_shields_2": "ProtossShieldsLevel2",
    "protoss_shields_3": "ProtossShieldsLevel3",
    "protoss_air_weapons_1": "ProtossAirWeaponsLevel1",
    "protoss_air_weapons_2": "ProtossAirWeaponsLevel2",
    "protoss_air_weapons_3": "ProtossAirWeaponsLevel3",
    "protoss_air_armor_1": "ProtossAirArmorsLevel1",
    "protoss_air_armor_2": "ProtossAirArmorsLevel2",
    "protoss_air_armor_3": "ProtossAirArmorsLevel3",
    "warpgate_research": "WarpGateResearch",
    "charge": "Charge",
    "blink_tech": "BlinkTech",
    "resonating_glaives": "AdeptPiercingAttack",
    "extended_thermal_lance": "ExtendedThermalLance",
    "psi_storm_tech": "PsiStormTech",
}
XML_TO_UPGRADE_KEY: dict[str, str] = {v: k for k, v in UPGRADE_KEY_TO_XML.items()}

XML_TO_ABIL_KEY: dict[str, str] = {
    "Stimpack": "stimpack",
    "StimpackMarauder": "stimpack",
    "MedivacSpeedBoost": "afterburners",
    "BansheeCloak": "cloak_toggle",
    "GhostCloak": "cloak_toggle",
    "Snipe": "snipe",
    "ChannelSnipe": "snipe",
    "EMP": "emp_round",
    "KD8Charge": "kd8_charge",
    "Yamato": "yamato_cannon",
    "Hyperjump": "tactical_jump",
    "LockOn": "lock_on",
    "BuildAutoTurret": "auto_turret",
    "SeekerMissile": "anti_armor_missile",
    "RavenShredderMissile": "anti_armor_missile",
    "CalldownMULE": "calldown_mule",
    "ScannerSweep": "scanner_sweep",
    "SupplyDrop": "extra_supplies",
    "SupplyDepotLower": "lower_depot",
    "SupplyDepotRaise": "raise_depot",
    "SalvageBunkerRefund": "salvage_bunker",
    "SiegeMode": "siege_mode",
    "Unsiege": "tank_mode",
    "AssaultMode": "assault_mode",
    "FighterMode": "fighter_mode",
    "MorphToHellionTank": "morph_hellbat",
    "MorphToHellion": "morph_hellion",
    "WidowMineBurrow": "burrow_mine",
    "WidowMineUnburrow": "unburrow_mine",
    "LiberatorAGTarget": "liberator_ag_mode",
    "LiberatorMorphtoAA": "liberator_aa_mode",
    "UpgradeToOrbital": "morph_orbital",
    "UpgradeToPlanetaryFortress": "morph_planetary",
}

WIREFRAME_STEM_TO_KEY: dict[str, str] = {
    "wireframe-terran-marine": "marine",
    "wireframe-terran-marine-shield": "marine_shield",
    "wireframe-terran-scv": "scv",
    "wireframe-terran-mule": "mule",
    "wireframe-terran-firebat": "firebat",
    "wireframe-terran-marauder": "marauder",
    "wireframe-terran-reaper": "reaper",
    "wireframe-terran-ghost": "ghost",
    "wireframe-terran-hellion": "hellion",
    "wireframe-terran-hellionbattlemode": "hellbat",
    "wireframe-terran-widowmine": "widow_mine",
    "wireframe-terran-siegetank": "siege_tank",
    "wireframe-terran-siegetank-sieged": "siege_tank_sieged",
    "wireframe-terran-cyclone": "cyclone",
    "wireframe-terran-thor": "thor",
    "wireframe-terran-viking-fighter": "viking_fighter",
    "wireframe-terran-viking-assault": "viking_assault",
    "wireframe-terran-medivac": "medivac",
    "wireframe-terran-liberator": "liberator",
    "wireframe-terran-liberator-ag": "liberator_ag",
    "wireframe-terran-raven": "raven",
    "wireframe-terran-autoturret": "auto_turret",
    "wireframe-terran-banshee": "banshee",
    "wireframe-terran-battlecruiser": "battlecruiser",
}

SOUND_LINK_TO_ENGINE_KEY: dict[str, str] = {
    "Marine_AttackLaunch": "sc2:gauss",
    "MarineAttackLaunch": "sc2:gauss",
    "Marine_BunkerAttackLaunch": "sc2:gauss",
    "Marine_AttackImpact": "sc2:bullet_impact",
    "MarineAttackImpact": "sc2:bullet_impact",
    "Marine_DeathFXBloodSpray": "sc2:death_blood",
    "Marine_DeathFXFire": "sc2:death_fire",
    "Uni_DeathFXFire": "sc2:death_fire",
    "Uni_DeathFXAcid": "sc2:death_acid",
    "Marine_DeathFXAcid": "sc2:death_acid",
    "Ghost_DeathFXAcid": "sc2:death_acid",
    "Marine_DeathFXEviscerate": "sc2:death_eviscerate",
    "Marauder_DeathFXEviscerate": "sc2:death_eviscerate",
    "Ghost_DeathFXEviscerate": "sc2:death_eviscerate",
    "Uni_DeathFXEviscerate": "sc2:death_eviscerate",
    "Uni_DeathFXSilentKill": "sc2:death_silent",
    "Marine_DeathFXEat": "sc2:death_eat",
    "Uni_DeathFXEat": "sc2:death_eat",
}

DEATH_XML_TO_ENGINE: dict[str, str] = {
    "Normal": "normal",
    "Blast": "blast",
    "Fire": "fire",
    "Disintegrate": "disintegrate",
    "Eviscerate": "eviscerate",
    "Silentkill": "silentkill",
    "Electrocute": "electrocute",
    "Eat": "eat",
    "Squish": "squish",
    "Timeout": "timeout",
    "UnderConstruction": "under_construction",
    "Salvage": "salvage",
    "Remove": "remove",
}


def extract_campaign_fallback_xmls(tmp_dir: Path) -> Path | None:
    if not CASC_TOOL.exists() or not CASC_DIR.exists():
        return None
    rels = [
        f"campaigns/liberty.sc2campaign/base.sc2data/gamedata/{fn}"
        for fn in (
            "unitdata.xml",
            "weapondata.xml",
            "effectdata.xml",
            "abildata.xml",
            "behaviordata.xml",
            "validatordata.xml",
            "upgradedata.xml",
            "actordata.xml",
            "modeldata.xml",
            "sounddata.xml",
        )
    ] + [
        "campaigns/liberty.sc2campaign/enus.sc2data/localizeddata/gamestrings.txt",
        "campaigns/liberty.sc2campaign/zhtw.sc2data/localizeddata/gamestrings.txt",
    ]
    for rel in rels:
        try:
            subprocess.run(
                [str(CASC_TOOL), "extract", str(CASC_DIR), rel, str(tmp_dir)],
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
        except subprocess.CalledProcessError:
            pass
    return tmp_dir


def compile_gamedata(target_unit_ids: list[str]) -> dict[str, Any]:
    with tempfile.TemporaryDirectory() as td:
        camp_dir = extract_campaign_fallback_xmls(Path(td)) if "Firebat" in target_unit_ids else None
        str_en = load_gamestrings("enus.sc2data", camp_dir)
        str_zh = load_gamestrings("zhtw.sc2data", camp_dir)

        units_xml = load_merged_catalog("unitdata.xml", "CUnit", camp_dir)
        weapons_xml = load_merged_catalog("weapondata.xml", "CWeapon", camp_dir)
        turrets_xml = load_merged_catalog("turretdata.xml", "CTurret", camp_dir)
        movers_xml = load_merged_catalog("moverdata.xml", "CMover", camp_dir)
        effects_xml = load_merged_catalog("effectdata.xml", "CEffect", camp_dir)
        abils_xml = load_merged_catalog("abildata.xml", "CAbil", camp_dir)
        behaviors_xml = load_merged_catalog("behaviordata.xml", "CBehavior", camp_dir)
        validators_xml = load_merged_catalog("validatordata.xml", "CValidator", camp_dir)
        reqs_xml = load_merged_catalog("requirementdata.xml", "CRequirement", camp_dir)
        reqnodes_xml = load_merged_catalog("requirementnodedata.xml", "CRequirement", camp_dir)
        upgrades_xml = load_merged_catalog("upgradedata.xml", "CUpgrade", camp_dir)
        actors_xml = load_merged_catalog("actordata.xml", "CActor", camp_dir)
        models_xml = load_merged_catalog("modeldata.xml", "CModel", camp_dir)
        sounds_xml = load_merged_catalog("sounddata.xml", "CSound", camp_dir)

        return _compile_from_catalogs(
            target_unit_ids,
            str_en,
            str_zh,
            units_xml,
            weapons_xml,
            turrets_xml,
            movers_xml,
            effects_xml,
            abils_xml,
            behaviors_xml,
            validators_xml,
            reqs_xml,
            reqnodes_xml,
            upgrades_xml,
            actors_xml,
            models_xml,
            sounds_xml,
        )


def _compile_from_catalogs(
    target_unit_ids: list[str],
    str_en: dict[str, str],
    str_zh: dict[str, str],
    units_xml: dict[str, dict[str, Any]],
    weapons_xml: dict[str, dict[str, Any]],
    turrets_xml: dict[str, dict[str, Any]],
    movers_xml: dict[str, dict[str, Any]],
    effects_xml: dict[str, dict[str, Any]],
    abils_xml: dict[str, dict[str, Any]],
    behaviors_xml: dict[str, dict[str, Any]],
    validators_xml: dict[str, dict[str, Any]],
    reqs_xml: dict[str, dict[str, Any]],
    reqnodes_xml: dict[str, dict[str, Any]],
    upgrades_xml: dict[str, dict[str, Any]],
    actors_xml: dict[str, dict[str, Any]],
    models_xml: dict[str, dict[str, Any]],
    sounds_xml: dict[str, dict[str, Any]],
) -> dict[str, Any]:
    build_times: dict[str, float] = {}
    for arec in abils_xml.values():
        f = arec["fields"]
        infos = f.get("InfoArray", [])
        if not isinstance(infos, list):
            continue
        for info in infos:
            if not isinstance(info, dict):
                continue
            u_target = info.get("Unit")
            t_val = info.get("Time")
            for ch in info.get("_children", []):
                if "Unit" in ch and "value" in ch["Unit"]:
                    u_target = ch["Unit"]["value"]
                if "Time" in ch and "value" in ch["Time"]:
                    t_val = ch["Time"]["value"]
            if u_target and t_val and u_target not in build_times:
                t_num = num(t_val, 0.0)
                if t_num > 0:
                    build_times[u_target] = t_num

    compiled_units: dict[str, Any] = {}
    compiled_weapons: dict[str, Any] = {}
    compiled_turrets: dict[str, Any] = {}
    compiled_movers: dict[str, Any] = {}
    compiled_effects: dict[str, Any] = {}
    compiled_behaviors: dict[str, Any] = {}
    compiled_abilities: dict[str, Any] = {}
    compiled_validators: dict[str, Any] = {}
    compiled_requirements: dict[str, Any] = {}
    compiled_req_nodes: dict[str, Any] = {}
    compiled_upgrades: dict[str, Any] = {}
    compiled_actors: dict[str, Any] = {}
    compiled_attack_actors: dict[str, Any] = {}

    def resolve_cmodel_info(model_link: str, race: str = "Terran") -> tuple[str | None, int]:
        if not model_link or model_link not in models_xml:
            return None, 1
        exp = expand_tokens(models_xml[model_link], {"id": model_link, "Race": race})
        mpath = exp["fields"].get("Model")
        var_cnt = max(1, int(num(exp["fields"].get("VariationCount"), 1)))
        if isinstance(mpath, str) and mpath.lower().endswith(".m3"):
            return mpath.replace("\\", "/"), var_cnt
        return None, 1

    def resolve_cmodel_m3(model_link: str, race: str = "Terran") -> str | None:
        return resolve_cmodel_info(model_link, race)[0]

    def resolve_csound_files(sound_link: str, depth: int = 0) -> list[str]:
        if not sound_link or depth > 4:
            return []
        # Sometimes LaunchAssets.Sound points to a CActorSound whose fields.Sound points to CSound!
        if sound_link not in sounds_xml and sound_link in actors_xml:
            af = expand_tokens(actors_xml[sound_link], {"id": sound_link})["fields"]
            inner = af.get("Sound")
            if isinstance(inner, str) and inner:
                return resolve_csound_files(inner, depth + 1)
        if sound_link not in sounds_xml:
            return []
        exp = expand_tokens(sounds_xml[sound_link], {"id": sound_link})
        out: list[str] = []
        for item in exp["fields"].get("AssetArray", []) if isinstance(exp["fields"].get("AssetArray"), list) else []:
            if isinstance(item, dict) and item.get("File"):
                out.append(str(item["File"]).replace("\\", "/"))
        return out

    def sound_engine_key(sound_link: str, files: list[str]) -> str | None:
        if not sound_link:
            return None
        if sound_link in SOUND_LINK_TO_ENGINE_KEY:
            return SOUND_LINK_TO_ENGINE_KEY[sound_link]
        if files:
            return "sc2:" + snake_case(sound_link)
        return None

    referenced_upgrades_from_reqs: set[str] = set()

    def ensure_req_node(nid: str) -> None:
        if not nid or nid in compiled_req_nodes or nid not in reqnodes_xml:
            return
        raw = expand_tokens(reqnodes_xml[nid], {"id": nid})
        tag = raw["_tag"]
        f = raw["fields"]
        ops: list[str] = []
        oa = f.get("OperandArray", [])
        if isinstance(oa, str):
            ops.append(oa)
        elif isinstance(oa, list):
            for item in oa:
                if isinstance(item, dict) and item.get("_removed") == "1":
                    continue
                oid = item.get("value") if isinstance(item, dict) else str(item)
                if oid:
                    ops.append(oid)

        node: dict[str, Any] = {"id": nid, "kind": tag}
        if ops:
            node["operands"] = ops
        if tag in ("CRequirementCountUpgrade", "CRequirementAllowUpgrade"):
            cnt = f.get("Count", [])
            if isinstance(cnt, list) and cnt and isinstance(cnt[-1], dict):
                link = cnt[-1].get("Link", "")
                state = cnt[-1].get("State", "CompleteOnly")
                node["link"] = link
                node["state"] = state
                if link:
                    referenced_upgrades_from_reqs.add(link)
        elif tag in ("CRequirementCountUnit", "CRequirementAllowUnit"):
            cnt = f.get("Count", [])
            if isinstance(cnt, list) and cnt and isinstance(cnt[-1], dict):
                node["link"] = cnt[-1].get("Link", "")
                node["state"] = cnt[-1].get("State", "CompleteOnly")
        elif tag == "CRequirementConst":
            node["value"] = num(f.get("Value"), 0.0)

        compiled_req_nodes[nid] = node
        for oid in ops:
            ensure_req_node(oid)

    def ensure_requirement(rid: str) -> None:
        if not rid or rid in compiled_requirements or rid not in reqs_xml:
            return
        raw = expand_tokens(reqs_xml[rid], {"id": rid})
        f = raw["fields"]
        use_node = ""
        show_node = ""
        for item in f.get("NodeArray", []) if isinstance(f.get("NodeArray"), list) else []:
            if isinstance(item, dict):
                idx = item.get("index", "")
                link = item.get("Link", "")
                if idx == "Use" and link:
                    use_node = link
                elif idx == "Show" and link:
                    show_node = link
        compiled_requirements[rid] = {
            "id": rid,
            "useNode": use_node or None,
            "showNode": show_node or None,
        }
        if use_node:
            ensure_req_node(use_node)
        if show_node:
            ensure_req_node(show_node)

    def ensure_validator(vid: str) -> None:
        if not vid or vid in compiled_validators or vid not in validators_xml:
            return
        raw = expand_tokens(validators_xml[vid], {"id": vid})
        tag = raw["_tag"]
        f = raw["fields"]
        entry: dict[str, Any] = {"id": vid, "kind": tag}
        if tag == "CValidatorUnitFilters":
            filters_raw = ""
            if isinstance(f.get("Filters"), str):
                filters_raw = f["Filters"]
            elif isinstance(f.get("Filters"), list) and f["Filters"]:
                filters_raw = f["Filters"][-1].get("value", "")
            entry["filters"] = parse_target_filters(filters_raw)
        elif tag == "CValidatorUnitCompareVital":
            entry["vital"] = f.get("Vital", "Life")
            entry["compare"] = f.get("Compare", "GT")
            entry["value"] = num(f.get("Value"), 0.0)
            entry["type"] = f.get("Type", "Current")
        elif tag == "CValidatorCombine":
            entry["combineType"] = f.get("Type", "And")
            children: list[str] = []
            for item in f.get("CombineArray", []) if isinstance(f.get("CombineArray"), list) else []:
                cid = item.get("value") if isinstance(item, dict) else str(item)
                if cid:
                    children.append(cid)
            entry["children"] = children
            compiled_validators[vid] = entry
            for cid in children:
                ensure_validator(cid)
            return
        elif tag == "CValidatorUnitCompareBehaviorCount":
            which = "Target"
            wu = f.get("WhichUnit", [])
            if isinstance(wu, list) and wu and isinstance(wu[-1], dict):
                which = wu[-1].get("Value", "Target")
            entry["behavior"] = f.get("Behavior", "")
            entry["compare"] = f.get("Compare", "Eq")
            entry["value"] = num(f.get("Value"), 0.0)
            entry["whichUnit"] = which
        elif tag == "CValidatorUnitCompareField":
            entry["field"] = str(f.get("Field", "Radius"))
            entry["compare"] = str(f.get("Compare", "LT"))
            entry["value"] = num(f.get("Value"), 0.0)
        elif tag == "CValidatorUnitType":
            entry["unitValue"] = str(f.get("Value", ""))
            entry["find"] = str(f.get("Find", "1")) == "1"
        elif tag == "CValidatorPlayerRequirement":
            req_val = str(f.get("Value", ""))
            entry["requirementValue"] = req_val
            entry["find"] = str(f.get("Find", "1")) == "1"
            if req_val:
                ensure_requirement(req_val)
                if req_val in upgrades_xml:
                    referenced_upgrades_from_reqs.add(req_val)
        compiled_validators[vid] = entry

    def ensure_behavior(bid: str) -> None:
        if not bid or bid in compiled_behaviors or bid not in behaviors_xml:
            return
        raw = expand_tokens(behaviors_xml[bid], {"id": bid})
        tag = raw["_tag"]
        f = raw["fields"]
        mods = f.get("Modification", [])
        mod_merged: dict[str, Any] = {}
        if isinstance(mods, list):
            for m in mods:
                if isinstance(m, dict):
                    for k, v in m.items():
                        if k != "_children":
                            mod_merged[k] = v
                    for ch in m.get("_children", []):
                        for ck, cv in ch.items():
                            if "value" in cv and len(cv) == 1:
                                mod_merged[ck] = cv["value"]
        compiled_behaviors[bid] = {
            "id": bid,
            "kind": tag,
            "alignment": f.get("Alignment", "Neutral"),
            "duration": num(f.get("Duration"), 0.0),
            "maxStackCount": int(num(f.get("MaxStackCount"), 1)),
            "moveSpeedMultiplier": num(mod_merged.get("MoveSpeedMultiplier"), 1.0),
            "moveSpeedBonus": num(mod_merged.get("MoveSpeedBonus"), 0.0),
            "attackSpeedMultiplier": num(mod_merged.get("AttackSpeedMultiplier"), 1.0),
            "lifeArmorBonus": num(mod_merged.get("LifeArmorBonus"), 0.0),
        }

    def ensure_mover(mid: str) -> float:
        if not mid or mid not in movers_xml:
            return 20.0
        if mid in compiled_movers:
            return float(compiled_movers[mid]["maxSpeed"])
        raw = expand_tokens(movers_xml[mid], {"id": mid})
        f = raw["fields"]
        spd = 0.0
        max_spd = 0.0
        accel = 3200.0
        for phase in f.get("MotionPhases", []) if isinstance(f.get("MotionPhases"), list) else []:
            if not isinstance(phase, dict) or phase.get("_removed") == "1":
                continue
            if "Speed" in phase:
                spd = max(spd, num(phase["Speed"], spd))
            if "MaxSpeed" in phase:
                max_spd = max(max_spd, num(phase["MaxSpeed"], max_spd))
            if "Acceleration" in phase:
                accel = num(phase["Acceleration"], accel)
            for ch in phase.get("_children", []):
                if "Speed" in ch and "value" in ch["Speed"]:
                    spd = max(spd, num(ch["Speed"]["value"], spd))
                if "MaxSpeed" in ch and "value" in ch["MaxSpeed"]:
                    max_spd = max(max_spd, num(ch["MaxSpeed"]["value"], max_spd))
                if "Acceleration" in ch and "value" in ch["Acceleration"]:
                    accel = num(ch["Acceleration"]["value"], accel)
        if max_spd <= 0:
            max_spd = spd if spd > 0 else 20.0
        if spd <= 0:
            spd = max_spd
        compiled_movers[mid] = {
            "id": mid,
            "speed": round(spd, 4),
            "maxSpeed": round(max_spd, 4),
            "acceleration": round(accel, 4),
        }
        return max_spd

    def ensure_turret(tid: str) -> None:
        if not tid or tid in compiled_turrets or tid not in turrets_xml:
            return
        raw = expand_tokens(turrets_xml[tid], {"id": tid})
        f = raw["fields"]
        compiled_turrets[tid] = {
            "id": tid,
            "yawArc": num(f.get("YawArc"), 360.0),
            "yawRate": num(f.get("YawRate"), 720.0),
            "yawIdleRate": num(f.get("YawIdleRate"), 0.0),
            "idle": str(f.get("Idle", "ResetIfMoving")),
        }

    def ensure_effect(eid: str) -> None:
        if not eid or eid in compiled_effects or eid not in effects_xml:
            return
        raw = expand_tokens(effects_xml[eid], {"id": eid})
        tag = raw["_tag"]
        f = raw["fields"]

        val_ids: list[str] = []
        va = f.get("ValidatorArray", [])
        if isinstance(va, str):
            if va:
                val_ids.append(va)
        elif isinstance(va, list):
            for item in va:
                if isinstance(item, dict) and item.get("_removed") == "1":
                    continue
                v = item.get("value") if isinstance(item, dict) else str(item)
                if v:
                    val_ids.append(v)

        no_markers = "noMarkers" in val_ids
        val_ids = [v for v in val_ids if v != "noMarkers"]

        entry: dict[str, Any] = {
            "id": eid,
            "kind": tag,
            "validators": val_ids,
        }
        if no_markers:
            entry["noMarkers"] = True

        if tag == "CEffectDamage":
            bonuses: dict[str, float] = {}
            ab = f.get("AttributeBonus", {})
            if isinstance(ab, dict):
                for k, v in ab.items():
                    nv = num(v, 0.0)
                    if nv != 0:
                        bonuses[k] = nv
            splash = []
            for area in f.get("AreaArray", []) if isinstance(f.get("AreaArray"), list) else []:
                if isinstance(area, dict) and area.get("_removed") != "1" and "Radius" in area:
                    splash.append({
                        "radius": num(area.get("Radius"), 0.0),
                        "fraction": num(area.get("Fraction"), 1.0),
                        **({"arc": num(area.get("Arc"), 360.0)} if "Arc" in area else {}),
                    })
            search_flags = f.get("SearchFlags", {}) if isinstance(f.get("SearchFlags"), dict) else {}
            dmg_flags = f.get("Flags", {}) if isinstance(f.get("Flags"), dict) else {}
            imp_loc = "Target"
            il = f.get("ImpactLocation", [])
            if isinstance(il, list) and il and isinstance(il[-1], dict):
                loc_v = str(il[-1].get("Value", ""))
                if "Source" in loc_v or "Caster" in loc_v:
                    imp_loc = "Source"
            exclude_outer = any(
                isinstance(ex, dict) and ex.get("Value") == "Outer"
                for ex in (f.get("ExcludeArray", []) if isinstance(f.get("ExcludeArray"), list) else [])
            )
            s_filters_raw = str(f.get("SearchFilters", ""))
            raw_death = str(f.get("Death") or "Normal")
            entry["amount"] = num(f.get("Amount"), 0.0)
            entry["armorReduction"] = num(f.get("ArmorReduction"), 1.0)
            entry["damageKind"] = f.get("Kind", "Normal")
            entry["deathType"] = DEATH_XML_TO_ENGINE.get(raw_death, "normal")
            entry["callForHelp"] = search_flags.get("CallForHelp") == "1"
            entry["splashOffsetByUnitRadius"] = search_flags.get("OffsetByUnitRadius") == "1"
            if imp_loc == "Source":
                entry["impactLocation"] = "Source"
            if exclude_outer:
                entry["excludeOuter"] = True
            if dmg_flags.get("Kill") == "1":
                entry["killFlag"] = True
            if dmg_flags.get("NoKillCredit") == "1":
                entry["noKillCredit"] = True
            if s_filters_raw:
                entry["searchFilters"] = parse_target_filters(s_filters_raw)
            entry["attributeBonus"] = bonuses
            entry["splash"] = splash
        elif tag == "CEffectApplyBehavior":
            beh = f.get("Behavior", eid)
            if isinstance(beh, list) and beh:
                beh = beh[-1].get("value", eid)
            which = "Target"
            wu = f.get("WhichUnit", [])
            if isinstance(wu, list) and wu and isinstance(wu[-1], dict):
                which = wu[-1].get("Value", "Target")
            entry["behavior"] = str(beh)
            entry["whichUnit"] = which
            entry["count"] = int(num(f.get("Count"), 1))
            ensure_behavior(str(beh))
        elif tag == "CEffectRemoveBehavior":
            which = "Target"
            wu = f.get("WhichUnit", [])
            if isinstance(wu, list) and wu and isinstance(wu[-1], dict):
                which = wu[-1].get("Value", "Target")
            entry["behaviorLink"] = str(f.get("BehaviorLink", ""))
            entry["whichUnit"] = which
            entry["count"] = int(num(f.get("Count"), 0))
        elif tag == "CEffectSet":
            children: list[str] = []
            for item in f.get("EffectArray", []) if isinstance(f.get("EffectArray"), list) else []:
                if isinstance(item, dict) and item.get("_removed") == "1":
                    continue
                cid = item.get("value") if isinstance(item, dict) else str(item)
                if cid:
                    children.append(cid)
            entry["effects"] = children
            compiled_effects[eid] = entry
            for v in val_ids:
                ensure_validator(v)
            for cid in children:
                ensure_effect(cid)
            return
        elif tag == "CEffectSwitch":
            cases: list[dict[str, Any]] = []
            for item in f.get("CaseArray", []) if isinstance(f.get("CaseArray"), list) else []:
                if isinstance(item, dict) and item.get("_removed") != "1" and item.get("Effect"):
                    cv = str(item.get("Validator", ""))
                    ce = str(item["Effect"])
                    cases.append({"effect": ce, **({"validator": cv} if cv else {})})
            default_eff = str(f.get("CaseDefault", "")) or None
            entry["cases"] = cases
            if default_eff:
                entry["defaultEffect"] = default_eff
            compiled_effects[eid] = entry
            for v in val_ids:
                ensure_validator(v)
            for c_item in cases:
                if c_item.get("validator"):
                    ensure_validator(c_item["validator"])
                ensure_effect(c_item["effect"])
            if default_eff:
                ensure_effect(default_eff)
            return
        elif tag == "CEffectCreatePersistent":
            init_eff = str(f.get("InitialEffect", "")) or None
            final_eff = str(f.get("FinalEffect", "")) or None
            periods: list[str] = []
            for item in f.get("PeriodicEffectArray", []) if isinstance(f.get("PeriodicEffectArray"), list) else []:
                if isinstance(item, dict) and item.get("_removed") == "1":
                    continue
                cid = item.get("value") if isinstance(item, dict) else str(item)
                if cid:
                    periods.append(cid)
            durations: list[float] = []
            raw_pers = f.get("PeriodicPeriodArray", [])
            if isinstance(raw_pers, str):
                durations.append(num(raw_pers, 0.0))
            elif isinstance(raw_pers, list):
                for item in raw_pers:
                    if isinstance(item, dict) and item.get("_removed") == "1":
                        continue
                    v = item.get("value") if isinstance(item, dict) else item
                    durations.append(num(v, 0.0))
            offsets: list[list[float]] = []
            raw_offs = f.get("PeriodicOffsetArray", [])
            if isinstance(raw_offs, str):
                parts = [float(x) for x in raw_offs.split(",")[:2] if x.strip()]
                if len(parts) >= 2:
                    offsets.append([parts[0], parts[1]])
            elif isinstance(raw_offs, list):
                for item in raw_offs:
                    if isinstance(item, dict) and item.get("_removed") == "1":
                        continue
                    sval = str(item.get("value") if isinstance(item, dict) else item)
                    parts = []
                    for tok in sval.split(",")[:2]:
                        try:
                            parts.append(float(tok))
                        except ValueError:
                            pass
                    if len(parts) >= 2:
                        offsets.append([parts[0], parts[1]])
            if init_eff:
                entry["initialEffect"] = init_eff
            if final_eff:
                entry["finalEffect"] = final_eff
            # Channeled beams (VoidRaySwarm / DisruptionBeam / Oracle) omit PeriodCount and fire InitialEffect on period 0
            raw_pcount = f.get("PeriodCount")
            if raw_pcount is None:
                pcount = 0 if (init_eff or final_eff) else (len(periods) or 1)
            else:
                pcount = int(num(raw_pcount, 0))
            entry["periodCount"] = pcount
            entry["periodicEffects"] = periods
            entry["periodicPeriods"] = durations
            if offsets:
                entry["periodicOffsets"] = offsets
            compiled_effects[eid] = entry
            for v in val_ids:
                ensure_validator(v)
            if init_eff:
                ensure_effect(init_eff)
            if final_eff:
                ensure_effect(final_eff)
            for cid in periods:
                ensure_effect(cid)
            return
        elif tag == "CEffectEnumArea":
            imp_loc = "Target"
            il = f.get("ImpactLocation", [])
            if isinstance(il, list) and il and isinstance(il[-1], dict):
                if "Source" in str(il[-1].get("Value", "")):
                    imp_loc = "Source"
            exc_target = False
            for ex in f.get("ExcludeArray", []) if isinstance(f.get("ExcludeArray"), list) else []:
                if isinstance(ex, dict) and ex.get("Value") == "Target":
                    exc_target = True
            inc_list = f.get("IncludeArray", [])
            if isinstance(inc_list, list) and any(isinstance(ix, dict) and ix.get("Value") == "Target" for ix in inc_list):
                exc_target = False
            areas: list[dict[str, Any]] = []
            sub_effs: list[str] = []
            for area in f.get("AreaArray", []) if isinstance(f.get("AreaArray"), list) else []:
                if isinstance(area, dict) and area.get("_removed") != "1" and "Radius" in area:
                    aeff = str(area.get("Effect", ""))
                    areas.append({
                        "radius": num(area.get("Radius"), 0.0),
                        "arc": num(area.get("Arc"), 360.0),
                        "fraction": num(area.get("Fraction"), 1.0),
                        **({"effect": aeff} if aeff else {}),
                    })
                    if aeff:
                        sub_effs.append(aeff)
            raw_max = num(f.get("MaxCount"), 0)
            entry["impactLocation"] = imp_loc
            entry["excludeTarget"] = exc_target
            if 0 < raw_max < 1000:
                entry["maxCount"] = int(raw_max)
            entry["searchFilters"] = parse_target_filters(str(f.get("SearchFilters", "")))
            entry["areas"] = areas
            compiled_effects[eid] = entry
            for v in val_ids:
                ensure_validator(v)
            for se in sub_effs:
                ensure_effect(se)
            return
        elif tag == "CEffectLaunchMissile":
            imp = str(f.get("ImpactEffect", ""))
            ammo = str(f.get("AmmoUnit", ""))
            mover_id = ""
            mvs = f.get("Movers", [])
            if isinstance(mvs, list) and mvs:
                for m_item in mvs:
                    if isinstance(m_item, dict) and m_item.get("Link"):
                        mover_id = str(m_item["Link"])
            if not mover_id and ammo and ammo in units_xml:
                ammo_exp = expand_tokens(units_xml[ammo], {"id": ammo})["fields"]
                mover_id = str(ammo_exp.get("Mover", ""))
            m_spd = ensure_mover(mover_id) if mover_id else 20.0
            entry["impactEffect"] = imp
            entry["ammoUnit"] = ammo
            if mover_id:
                entry["moverId"] = mover_id
            entry["missileSpeed"] = round(m_spd, 4)
            compiled_effects[eid] = entry
            for v in val_ids:
                ensure_validator(v)
            if imp:
                ensure_effect(imp)
            return

        compiled_effects[eid] = entry
        for v in val_ids:
            ensure_validator(v)

    def effect_tree_has_real_payload(eid: str, seen: set[str] | None = None) -> bool:
        if seen is None:
            seen = set()
        if not eid or eid in seen or eid not in compiled_effects:
            return False
        seen.add(eid)
        rec = compiled_effects[eid]
        k = rec["kind"]
        if k == "CEffectDamage":
            return float(rec.get("amount") or 0.0) > 0.0 or bool(rec.get("attributeBonus")) or bool(rec.get("killFlag"))
        if k in ("CEffectApplyBehavior", "CEffectRemoveBehavior", "CEffectUseMagazine"):
            return True
        if k == "CEffectLaunchMissile":
            return effect_tree_has_real_payload(rec.get("impactEffect", ""), seen)
        if k == "CEffectSet":
            return any(effect_tree_has_real_payload(c, seen) for c in rec.get("effects", []))
        if k == "CEffectSwitch":
            return any(effect_tree_has_real_payload(c["effect"], seen) for c in rec.get("cases", [])) or effect_tree_has_real_payload(rec.get("defaultEffect", ""), seen)
        if k == "CEffectCreatePersistent":
            return (
                effect_tree_has_real_payload(rec.get("initialEffect", ""), seen)
                or effect_tree_has_real_payload(rec.get("finalEffect", ""), seen)
                or any(effect_tree_has_real_payload(c, seen) for c in rec.get("periodicEffects", []))
            )
        if k == "CEffectEnumArea":
            return any(effect_tree_has_real_payload(a.get("effect", ""), seen) for a in rec.get("areas", []))
        return False

    def collect_effect_tree_ids(eid: str, out: list[str] | None = None) -> list[str]:
        if out is None:
            out = []
        if not eid or eid in out or eid not in compiled_effects:
            return out
        out.append(eid)
        rec = compiled_effects[eid]
        if rec.get("impactEffect"):
            collect_effect_tree_ids(rec["impactEffect"], out)
        if rec.get("initialEffect"):
            collect_effect_tree_ids(rec["initialEffect"], out)
        if rec.get("finalEffect"):
            collect_effect_tree_ids(rec["finalEffect"], out)
        if rec.get("defaultEffect"):
            collect_effect_tree_ids(rec["defaultEffect"], out)
        for sub in rec.get("effects", []):
            collect_effect_tree_ids(sub, out)
        for sub in rec.get("periodicEffects", []):
            collect_effect_tree_ids(sub, out)
        for c_item in rec.get("cases", []):
            collect_effect_tree_ids(c_item["effect"], out)
        for a_item in rec.get("areas", []):
            if a_item.get("effect"):
                collect_effect_tree_ids(a_item["effect"], out)
        return out

    def ensure_weapon(wid: str) -> bool:
        if not wid or wid not in weapons_xml:
            return False
        if wid in compiled_weapons:
            return True
        raw = expand_tokens(weapons_xml[wid], {"id": wid})
        tag = raw["_tag"]
        f = raw["fields"]
        eff_id = str(f.get("Effect") or f.get("DisplayEffect") or wid)
        ensure_effect(eff_id)
        # Magazine weapons like BroodlingStrike / InterceptorLaunch launch live sub-units!
        is_magazine_weapon = wid in ("BroodlingStrike", "InterceptorLaunch")
        if not is_magazine_weapon and not effect_tree_has_real_payload(eff_id):
            return False

        legacy_opts = f.get("LegacyOptions", {})
        opts = f.get("Options", {})
        face_in_cd = (
            isinstance(legacy_opts, dict)
            and legacy_opts.get("FaceTargetWhileInCooldown") == "1"
        )
        hidden = isinstance(opts, dict) and (opts.get("Hidden") == "1" or opts.get("Disabled") == "1")
        only_fire_at_attack_target = (
            not isinstance(opts, dict)
            or opts.get("OnlyFireAtAttackOrderTarget", "1") == "1"
        )
        linked_cooldown = (
            not isinstance(opts, dict)
            or opts.get("LinkedCooldown", "1") == "1"
        )

        # Battlecruiser turret batteries & Phoenix IonCannons fire seamlessly while moving
        allowed_mov = str(f.get("AllowedMovement", "None"))
        if wid in ("ATSLaserBattery", "ATALaserBattery", "IonCannons", "InterceptorBeam"):
            allowed_mov = "Moving"

        compiled_weapons[wid] = {
            "id": wid,
            "kind": tag,
            "nameZh": clean_zh_name(str_zh.get(f"Weapon/Name/{wid}", ""), wid),
            "nameEn": str_en.get(f"Weapon/Name/{wid}", wid),
            "range": num(f.get("Range"), 5.0),
            "rangeSlop": num(f.get("RangeSlop"), 1.0),
            "minRange": num(f.get("MinimumRange"), 0.0),
            "minScanRange": num(f.get("MinScanRange"), 5.0),
            "arc": num(f.get("Arc"), 0.0),
            "arcSlop": num(f.get("ArcSlop"), 11.25),
            "period": num(f.get("Period"), 0.8332),
            "damagePoint": num(f.get("DamagePoint"), 0.167),
            "backswing": num(f.get("Backswing"), 0.5),
            "randomDelayMin": num(f.get("RandomDelayMin"), 0.0),
            "randomDelayMax": num(f.get("RandomDelayMax"), 0.0),
            "displayAttackCount": max(1, int(num(f.get("DisplayAttackCount"), 1)) or 1),
            "targetFilters": parse_target_filters(str(f.get("TargetFilters", ""))),
            "allowedMovement": allowed_mov,
            "faceTargetWhileInCooldown": face_in_cd,
            "onlyFireAtAttackTarget": only_fire_at_attack_target,
            "linkedCooldown": linked_cooldown,
            "hidden": hidden,
            "effect": eff_id,
            "level": 0,
        }
        return True

    def ensure_ability(aid: str) -> None:
        if (
            not aid
            or aid in ("move", "stop", "attack", "Rally", "RallyCommand", "BuildInProgress")
            or aid.startswith("que5")
            or aid in compiled_abilities
            or aid not in abils_xml
        ):
            return
        raw = expand_tokens(abils_xml[aid], {"id": aid})
        tag = raw["_tag"]
        f = raw["fields"]

        eff_val = f.get("Effect", aid)
        if isinstance(eff_val, list) and eff_val:
            last = eff_val[-1]
            eff_id = last.get("value", aid) if isinstance(last, dict) else str(last)
        else:
            eff_id = str(eff_val)
        if eff_id in effects_xml:
            ensure_effect(eff_id)

        for ba in f.get("BehaviorArray", []) if isinstance(f.get("BehaviorArray"), list) else []:
            b_link = ba.get("value") if isinstance(ba, dict) else str(ba)
            if b_link in behaviors_xml:
                ensure_behavior(b_link)

        vital_life = 0.0
        vital_energy = 0.0
        cooldown_time = 0.0
        for c in f.get("Cost", []) if isinstance(f.get("Cost"), list) else []:
            if not isinstance(c, dict) or c.get("_removed") == "1":
                continue
            for ch in c.get("_children", []):
                if "Vital" in ch:
                    v = ch["Vital"]
                    if v.get("index") == "Life":
                        vital_life = num(v.get("value"), vital_life)
                    elif v.get("index") == "Energy":
                        vital_energy = num(v.get("value"), vital_energy)
                if "Cooldown" in ch and "TimeUse" in ch["Cooldown"]:
                    cooldown_time = num(ch["Cooldown"].get("TimeUse"), cooldown_time)

        req_id = ""
        for btn in f.get("CmdButtonArray", []) if isinstance(f.get("CmdButtonArray"), list) else []:
            if isinstance(btn, dict) and btn.get("Requirements"):
                req_id = str(btn["Requirements"])
        if req_id:
            ensure_requirement(req_id)

        flags = f.get("Flags", {}) if isinstance(f.get("Flags"), dict) else {}
        compiled_abilities[aid] = {
            "id": aid,
            "engineKey": XML_TO_ABIL_KEY.get(aid, snake_case(aid)),
            "kind": tag,
            "nameZh": clean_zh_name(str_zh.get(f"Abil/Name/{aid}", ""), aid),
            "nameEn": str_en.get(f"Abil/Name/{aid}", aid),
            "transient": flags.get("Transient") == "1",
            "costLife": vital_life,
            "costEnergy": vital_energy,
            "cooldown": cooldown_time,
            "range": num(f.get("Range"), 0.0),
            "rangeSlop": num(f.get("RangeSlop"), 1.0),
            "arc": num(f.get("Arc"), 360.0),
            "arcSlop": num(f.get("ArcSlop"), 11.25),
            "effect": eff_id if eff_id in effects_xml else None,
            "requirement": req_id or None,
        }

    # Index CActorUnit / CActorMissile (for cliff-jumping Reaper!) by unitName,
    # and CActorAction by effectAttack / effectLaunch / effectImpact / Effect.*.Start
    unit_actor_map: dict[str, tuple[str, dict[str, Any]]] = {}
    action_actor_map: dict[str, tuple[str, dict[str, Any]]] = {}
    for aid, arec in actors_xml.items():
        atag = arec["_tag"]
        if atag in ("CActorUnit", "CActorMissile"):
            uname = (arec["_attrs"].get("unitName") or aid).replace("##id##", aid)
            if uname not in unit_actor_map or aid == uname:
                unit_actor_map[uname] = (aid, arec)
        elif atag == "CActorAction":
            for k in ("effectAttack", "effectLaunch", "effectImpact"):
                ev = (arec["_attrs"].get(k) or "").replace("##id##", aid)
                if ev and ev not in action_actor_map:
                    action_actor_map[ev] = (aid, arec)
            for on_ev in arec["fields"].get("On", []) if isinstance(arec["fields"].get("On"), list) else []:
                if isinstance(on_ev, dict) and on_ev.get("Send") == "Create":
                    m_eff = re.search(r"Effect\.([A-Za-z0-9_]+)\.Start", str(on_ev.get("Terms", "")))
                    if m_eff and m_eff.group(1) not in action_actor_map:
                        action_actor_map[m_eff.group(1)] = (aid, arec)

    for uid in target_unit_ids:
        if uid not in units_xml:
            raise KeyError(f"CUnit '{uid}' not found in SC2 GameData XMLs")
        raw = expand_tokens(units_xml[uid], {"id": uid})
        f = raw["fields"]

        w_links: list[dict[str, str]] = []
        for w in f.get("WeaponArray", []) if isinstance(f.get("WeaponArray"), list) else []:
            if isinstance(w, dict) and w.get("_removed") != "1" and w.get("Link"):
                link = str(w["Link"])
                turret = str(w.get("Turret", ""))
                if ensure_weapon(link):
                    if turret:
                        ensure_turret(turret)
                    w_links.append({"weapon": link, **({"turret": turret} if turret else {})})

        for t_item in f.get("TurretArray", []) if isinstance(f.get("TurretArray"), list) else []:
            t_link = t_item.get("value") if isinstance(t_item, dict) else str(t_item)
            if t_link:
                ensure_turret(str(t_link))

        a_links: list[str] = []
        for a in f.get("AbilArray", []) if isinstance(f.get("AbilArray"), list) else []:
            if isinstance(a, dict) and a.get("_removed") != "1" and a.get("Link"):
                link = str(a["Link"])
                a_links.append(link)
                ensure_ability(link)
        # SC2 Campaign Firebat receives Stimpack in Barracks infantry roster
        if uid == "Firebat" and "Stimpack" not in a_links:
            a_links.append("Stimpack")
            ensure_ability("Stimpack")

        b_links: list[str] = []
        for b in f.get("BehaviorArray", []) if isinstance(f.get("BehaviorArray"), list) else []:
            if isinstance(b, dict) and b.get("_removed") != "1" and b.get("Link"):
                link = str(b["Link"])
                b_links.append(link)
                ensure_behavior(link)

        attrs_dict = f.get("Attributes", {})
        attributes = [k for k, v in attrs_dict.items() if v == "1"] if isinstance(attrs_dict, dict) else []

        collide_dict = f.get("Collide", {})
        collide = [k for k, v in collide_dict.items() if v == "1"] if isinstance(collide_dict, dict) else []

        cost_res = f.get("CostResource", {}) if isinstance(f.get("CostResource"), dict) else {}
        radius = num(f.get("Radius"), 0.5)
        sep_radius = num(f.get("SeparationRadius"), radius)
        inner_radius = num(f.get("InnerRadius"), radius)
        speed = num(f.get("Speed"), 0.0)
        turn_rate = num(f.get("TurningRate"), 720.0)
        stat_turn_rate = num(f.get("StationaryTurningRate"), turn_rate)

        fidget_min = 10.0
        fidget_max = 30.0
        fidget_raw = f.get("Fidget")
        if isinstance(fidget_raw, list):
            for fg in fidget_raw:
                if isinstance(fg, dict):
                    if "DelayMin" in fg:
                        fidget_min = num(fg.get("DelayMin"), fidget_min)
                    if "DelayMax" in fg:
                        fidget_max = num(fg.get("DelayMax"), fidget_max)

        subgroup_prio = int(num(f.get("SubgroupPriority"), 50))
        if uid == "Firebat" and subgroup_prio < 50:
            subgroup_prio = 75

        compiled_units[uid] = {
            "id": uid,
            "engineKind": UNIT_KIND_MAP.get(uid, f"sc2_{snake_case(uid)}"),
            "nameZh": clean_zh_name(str_zh.get(f"Unit/Name/{uid}", ""), uid),
            "nameEn": str_en.get(f"Unit/Name/{uid}", uid),
            "race": str(f.get("Race", "Terr")),
            "plane": "air" if f.get("Mover") == "Fly" else "ground",
            "attributes": attributes,
            "collide": collide,
            "lifeStart": num(f.get("LifeStart"), num(f.get("LifeMax"), 45.0)),
            "lifeMax": num(f.get("LifeMax"), 45.0),
            "lifeArmor": num(f.get("LifeArmor"), 0.0),
            "lifeArmorLevel": int(num(f.get("LifeArmorLevel"), 0.0)),
            "lifeRegenRate": num(f.get("LifeRegenRate"), 0.0),
            "shieldsStart": num(f.get("ShieldsStart"), 0.0),
            "shieldsMax": num(f.get("ShieldsMax"), 0.0),
            "shieldArmor": num(f.get("ShieldArmor"), 0.0),
            "shieldArmorLevel": int(num(f.get("ShieldArmorLevel"), 0.0)),
            "shieldRegenDelay": num(f.get("ShieldRegenDelay"), 10.0),
            "shieldRegenRate": num(f.get("ShieldRegenRate"), 2.0),
            "energyStart": num(f.get("EnergyStart"), 0.0),
            "energyMax": num(f.get("EnergyMax"), 0.0),
            "energyRegenRate": num(f.get("EnergyRegenRate"), 0.5625),
            "speed": speed,
            "speedMultiplierCreep": num(f.get("SpeedMultiplierCreep"), 1.0),
            "acceleration": num(f.get("Acceleration"), 1000.0),
            "deceleration": num(f.get("Deceleration"), 0.0),
            "lateralAcceleration": num(f.get("LateralAcceleration"), 46.0),
            "turningRate": turn_rate,
            "stationaryTurningRate": stat_turn_rate,
            "radius": radius,
            "separationRadius": sep_radius,
            "innerRadius": inner_radius,
            "pushPriority": int(num(f.get("PushPriority"), 10)),
            "attackTargetPriority": int(num(f.get("AttackTargetPriority"), 20)),
            "subgroupPriority": subgroup_prio,
            "fidgetDelayMin": fidget_min,
            "fidgetDelayMax": fidget_max,
            "cliffJump": "ReaperJump" in b_links,
            "sight": num(f.get("Sight"), 9.0),
            "mineralCost": int(num(cost_res.get("Minerals"), 0)),
            "vespeneCost": int(num(cost_res.get("Vespene"), 0)),
            "food": abs(num(f.get("Food"), 0.0)),
            "buildTime": build_times.get(uid, 18.0),
            "cargoSize": int(num(f.get("CargoSize"), 0)),
            "weapons": w_links,
            "abilities": a_links,
            "behaviors": b_links,
        }

        # Compile CActorUnit / CActorMissile metadata (with parent actor fallback for burrowed variants like LurkerMPBurrowed / CreepTumorBurrowed)
        actor_lookup_uid = uid if uid in unit_actor_map else (
            "LurkerMP" if uid == "LurkerMPBurrowed" else ("CreepTumor" if uid == "CreepTumorBurrowed" else uid)
        )
        if actor_lookup_uid in unit_actor_map:
            actor_id, raw_actor = unit_actor_map[actor_lookup_uid]
            exp_actor = expand_tokens(raw_actor, {"id": actor_id, "unitName": actor_lookup_uid})
            af = exp_actor["fields"]
            wf_stem = ""
            wf_list = af.get("Wireframe", [])
            if isinstance(wf_list, list):
                for wf in wf_list:
                    if isinstance(wf, dict):
                        for ch in wf.get("_children", []):
                            if "Image" in ch and ch["Image"].get("value"):
                                wf_stem = dds_stem(ch["Image"]["value"])
            if not wf_stem:
                wf_stem = f"wireframe-terran-{uid.lower()}"

            cover_cleared_by_upgrade: str | None = None
            has_ready_stance = False
            has_elevation_attack = False
            for on_ev in af.get("On", []) if isinstance(af.get("On"), list) else []:
                if not isinstance(on_ev, dict):
                    continue
                terms = str(on_ev.get("Terms", ""))
                send = str(on_ev.get("Send", ""))
                m_up = re.search(r"Upgrade\.([A-Za-z0-9_]+)\.Add", terms)
                if m_up and "AnimClear Cover" in send:
                    cover_cleared_by_upgrade = m_up.group(1)
                if "Abil.attack.ReadyStart" in terms and "Ready" in send:
                    has_ready_stance = True
                if "WeaponTargetElevation" in terms and "Superior" in send:
                    has_elevation_attack = True

            race_full = {"Terr": "Terran", "Zerg": "Zerg", "Prot": "Protoss"}.get(
                str(f.get("Race", "Terr")), "Terran"
            )
            deaths_out: dict[str, Any] = {}
            supported_death_indices = (
                "Normal",
                "Blast",
                "Fire",
                "Disintegrate",
                "Eviscerate",
                "Silentkill",
                "Electrocute",
                "Eat",
                "Squish",
                "UnderConstruction",
                "Timeout",
                "Salvage",
            )
            unit_model_link = str(af.get("Model") or actor_lookup_uid)
            unit_base_m3 = resolve_cmodel_m3(unit_model_link, race_full) or resolve_cmodel_m3(actor_lookup_uid, race_full)
            for d_entry in af.get("DeathArray", []) if isinstance(af.get("DeathArray"), list) else []:
                if not isinstance(d_entry, dict) or d_entry.get("_removed") == "1":
                    continue
                d_idx = str(d_entry.get("index", ""))
                if d_idx not in supported_death_indices:
                    continue
                mlink = str(d_entry.get("ModelLink", ""))
                slink = str(d_entry.get("SoundLink", ""))
                vlink = str(d_entry.get("VoiceLink", ""))
                aprops = str(d_entry.get("AnimProps", ""))
                m3_rel, var_cnt = resolve_cmodel_info(mlink, race_full) if mlink else (None, 1)
                # Ignore placeholder base-unit self-links (e.g. GenericUnitStandard sets Normal->ModelLink=##unitName## before Unit overrides it to ##unitName##Death)
                is_self_unit_model = (mlink == uid) or (m3_rel is not None and m3_rel == unit_base_m3)
                prev = deaths_out.get(d_idx, {})
                if mlink and m3_rel and not is_self_unit_model:
                    model_key = snake_case(mlink)
                    var_keys = [model_key, f"{model_key}_alt"] if var_cnt >= 2 else [model_key]
                else:
                    model_key = prev.get("modelKey")
                    var_keys = prev.get("variationModelKeys", [])
                    if is_self_unit_model:
                        m3_rel = prev.get("modelM3")
                        mlink = prev.get("modelLink") or ""

                sfiles = resolve_csound_files(slink) if slink else prev.get("soundFiles", [])
                sound_key = sound_engine_key(slink, sfiles) if slink else prev.get("soundKey")
                deaths_out[d_idx] = {
                    "modelLink": mlink or prev.get("modelLink"),
                    "modelM3": m3_rel or prev.get("modelM3"),
                    "modelKey": model_key,
                    "variationModelKeys": var_keys or [],
                    "animProps": aprops or prev.get("animProps") or None,
                    "soundLink": slink or prev.get("soundLink"),
                    "soundKey": sound_key,
                    "voiceLink": vlink or prev.get("voiceLink") or None,
                    "soundFiles": sfiles,
                }

            normal_death = deaths_out.get("Normal", {})
            if not normal_death.get("soundKey"):
                uc_death = deaths_out.get("UnderConstruction", {})
                if uc_death.get("soundKey"):
                    normal_death["soundLink"] = uc_death.get("soundLink")
                    normal_death["soundKey"] = uc_death.get("soundKey")
                    normal_death["soundFiles"] = uc_death.get("soundFiles", [])
                else:
                    morph_sound_fallbacks = {
                        "OrbitalCommand": "CommandCenter_Explode",
                        "Lair": "Hatchery_Explode",
                        "Hive": "Hatchery_Explode",
                    }
                    cand_slink = morph_sound_fallbacks.get(actor_lookup_uid, f"{actor_lookup_uid}_Explode")
                    cand_sfiles = resolve_csound_files(cand_slink)
                    if cand_sfiles:
                        normal_death["soundLink"] = cand_slink
                        normal_death["soundKey"] = sound_engine_key(cand_slink, cand_sfiles)
                        normal_death["soundFiles"] = cand_sfiles

            for d_idx, d_rec in deaths_out.items():
                if d_idx == "Normal":
                    continue
                if not d_rec.get("modelKey") and normal_death.get("modelKey"):
                    d_rec["modelLink"] = normal_death.get("modelLink")
                    d_rec["modelM3"] = normal_death.get("modelM3")
                    d_rec["modelKey"] = normal_death.get("modelKey")
                    d_rec["variationModelKeys"] = normal_death.get("variationModelKeys", [])
                if not d_rec.get("soundKey") and normal_death.get("soundKey"):
                    d_rec["soundLink"] = normal_death.get("soundLink")
                    d_rec["soundKey"] = normal_death.get("soundKey")
                    d_rec["soundFiles"] = normal_death.get("soundFiles", [])

            compiled_actors[uid] = {
                "id": actor_id,
                "unitId": uid,
                "unitModelM3": unit_base_m3,
                "walkAnimMoveSpeed": num(af.get("WalkAnimMoveSpeed"), speed or 2.25),
                "standAnimTurnTime": num(af.get("StandAnimTurnTime"), 4.0),
                "wireframe": WIREFRAME_STEM_TO_KEY.get(wf_stem, wf_stem),
                "coverClearedByUpgrade": cover_cleared_by_upgrade,
                "hasReadyStance": has_ready_stance,
                "hasElevationAttack": has_elevation_attack,
                "deaths": deaths_out,
            }

        # Compile CActorAction for each weapon effect tree on this unit
        for w_item in w_links:
            w_rec = compiled_weapons.get(w_item["weapon"])
            if not w_rec:
                continue
            eff_atk_id = w_rec["effect"]
            if eff_atk_id in compiled_attack_actors:
                continue
            matched_act: tuple[str, dict[str, Any], str] | None = None
            for cand_eff in collect_effect_tree_ids(eff_atk_id):
                if cand_eff in action_actor_map:
                    act_id, raw_act = action_actor_map[cand_eff]
                    matched_act = (act_id, raw_act, cand_eff)
                    break
            if not matched_act and f"{uid}Attack" in actors_xml:
                matched_act = (f"{uid}Attack", actors_xml[f"{uid}Attack"], eff_atk_id)
            if not matched_act:
                continue

            act_id, raw_act, bound_eff = matched_act
            exp_act = expand_tokens(
                raw_act,
                {
                    "id": act_id,
                    "effectAttack": bound_eff,
                    "effectLaunch": bound_eff,
                    "effectImpact": bound_eff,
                    "unitName": uid,
                },
            )
            aaf = exp_act["fields"]
            race_full = {"Terr": "Terran", "Zerg": "Zerg", "Prot": "Protoss"}.get(
                str(f.get("Race", "Terr")), "Terran"
            )

            launch_model_link = ""
            launch_sound_link = ""
            for la in aaf.get("LaunchAssets", []) if isinstance(aaf.get("LaunchAssets"), list) else []:
                if isinstance(la, dict):
                    if la.get("Model"):
                        launch_model_link = str(la["Model"])
                    if la.get("Sound"):
                        ls_cand = str(la["Sound"])
                        if resolve_csound_files(ls_cand) or not launch_sound_link:
                            launch_sound_link = ls_cand

            impact_model_link = ""
            impact_sound_link = ""
            flesh_model_link = ""
            for im in aaf.get("ImpactMap", []) if isinstance(aaf.get("ImpactMap"), list) else []:
                if not isinstance(im, dict):
                    continue
                idx_name = str(im.get("index", "None"))
                if idx_name == "None":
                    if im.get("Model"):
                        impact_model_link = str(im["Model"])
                    if im.get("Sound"):
                        is_cand = str(im["Sound"])
                        if resolve_csound_files(is_cand) or not impact_sound_link:
                            impact_sound_link = is_cand
                elif idx_name == "Flesh":
                    if im.get("ModelReaction"):
                        flesh_model_link = str(im["ModelReaction"])
                    elif im.get("Model"):
                        flesh_model_link = str(im["Model"])

            # Resolve CActorModel wrappers (e.g. MarineAttackLaunch -> Model MarineWeaponLaunch)
            if launch_model_link in actors_xml and launch_model_link not in models_xml:
                lm_f = expand_tokens(actors_xml[launch_model_link], {"id": launch_model_link})["fields"]
                if isinstance(lm_f.get("Model"), str):
                    launch_model_link = lm_f["Model"]
            if impact_model_link in actors_xml and impact_model_link not in models_xml:
                im_f = expand_tokens(actors_xml[impact_model_link], {"id": impact_model_link})["fields"]
                if isinstance(im_f.get("Model"), str):
                    impact_model_link = im_f["Model"]

            launch_m3 = resolve_cmodel_m3(launch_model_link, race_full)
            impact_m3 = resolve_cmodel_m3(impact_model_link, race_full)
            flesh_m3 = resolve_cmodel_m3(flesh_model_link, race_full)
            launch_sfiles = resolve_csound_files(launch_sound_link)
            impact_sfiles = resolve_csound_files(impact_sound_link)

            compiled_attack_actors[eff_atk_id] = {
                "id": act_id,
                "effectId": eff_atk_id,
                "weaponId": w_item["weapon"],
                "launchModelLink": launch_model_link or None,
                "launchModelM3": launch_m3,
                "launchModelKey": snake_case(launch_model_link) if (launch_m3 and uid == "Marine") else None,
                "launchSoundLink": launch_sound_link or None,
                "launchSoundKey": sound_engine_key(launch_sound_link, launch_sfiles) or "sc2:gauss",
                "launchSoundFiles": launch_sfiles,
                "impactModelLink": impact_model_link or None,
                "impactModelM3": impact_m3,
                "impactModelKey": snake_case(impact_model_link) if impact_m3 else None,
                "impactSoundLink": impact_sound_link or None,
                "impactSoundKey": sound_engine_key(impact_sound_link, impact_sfiles) or "sc2:bullet_impact",
                "impactSoundFiles": impact_sfiles,
                "fleshModelLink": flesh_model_link or None,
                "fleshModelM3": flesh_m3,
                "fleshModelKey": snake_case(flesh_model_link) if flesh_m3 else None,
            }

    # Discover all CUpgrades affecting any compiled Unit, Weapon, Effect, Actor, or Requirement
    target_targets = (
        {("Unit", u) for u in compiled_units}
        | {("Weapon", w) for w in compiled_weapons}
        | {("Effect", e) for e in compiled_effects}
        | {("Actor", a) for a in compiled_actors}
    )
    for up_key_xml in UPGRADE_KEY_TO_XML.values():
        referenced_upgrades_from_reqs.add(up_key_xml)

    for up_id, up_raw in upgrades_xml.items():
        if up_raw["_attrs"].get("default") == "1":
            continue
        if up_id.endswith("Skin") or up_id.startswith("Spray"):
            continue
        exp_up = expand_tokens(up_raw, {"id": up_id})
        uf = exp_up["fields"]
        relevant_effects: list[dict[str, Any]] = []
        for eff in uf.get("EffectArray", []) if isinstance(uf.get("EffectArray"), list) else []:
            if not isinstance(eff, dict) or eff.get("_removed") == "1" or "Reference" not in eff:
                continue
            ref = str(eff["Reference"])
            parts = ref.split(",", 2)
            if len(parts) != 3:
                continue
            catalog_type, target_id, field_path = parts[0].strip(), parts[1].strip(), parts[2].strip()
            if (catalog_type, target_id) not in target_targets:
                continue
            op = str(eff.get("Operation", "Add"))
            raw_val = str(eff.get("Value", "0"))
            val: Any = raw_val
            if op != "Set":
                val = num(raw_val, 0.0)
            elif field_path.startswith("Wireframe.Image"):
                stem = dds_stem(raw_val)
                sync_wireframe_png(stem)
                val = WIREFRAME_STEM_TO_KEY.get(stem, stem)
            else:
                val = dds_stem(raw_val) or raw_val
            relevant_effects.append({
                "catalog": catalog_type,
                "id": target_id,
                "field": field_path,
                "op": op,
                "value": val,
            })

        if relevant_effects or up_id in referenced_upgrades_from_reqs:
            compiled_upgrades[up_id] = {
                "id": up_id,
                "engineKey": XML_TO_UPGRADE_KEY.get(up_id, up_id),
                "nameZh": clean_zh_name(str_zh.get(f"Upgrade/Name/{up_id}", ""), up_id),
                "nameEn": str_en.get(f"Upgrade/Name/{up_id}", up_id),
                "effects": relevant_effects,
            }

    return {
        "meta": {
            "source": "StarCraft II 3.1.4.41219 CASC (core -> liberty -> swarm -> void -> voidmulti + liberty.sc2campaign Firebat)",
            "fasterMultiplier": 1.4,
            "worldScalePerGrid": 32,
            "compiledUnits": target_unit_ids,
        },
        "units": compiled_units,
        "weapons": compiled_weapons,
        "turrets": compiled_turrets,
        "movers": compiled_movers,
        "effects": compiled_effects,
        "abilities": compiled_abilities,
        "behaviors": compiled_behaviors,
        "validators": compiled_validators,
        "requirements": compiled_requirements,
        "requirementNodes": compiled_req_nodes,
        "upgrades": compiled_upgrades,
        "actors": compiled_actors,
        "attackActors": compiled_attack_actors,
    }


def sync_wireframe_png(dds_name_stem: str) -> None:
    if dds_name_stem not in WIREFRAME_STEM_TO_KEY:
        return
    short_key = WIREFRAME_STEM_TO_KEY[dds_name_stem]
    dst = WORKTREE_ROOT / "assets/placeholder-sc2/terran/wireframes" / f"{short_key}.png"
    if dst.exists():
        return
    src = PLACEHOLDER_PNG_DIR / f"{dds_name_stem}.png"
    if src.exists():
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src, dst)
        print(f"Synced upgrade wireframe asset: {src.name} -> {dst.relative_to(WORKTREE_ROOT)}")


def emit_typescript(bundle: dict[str, Any], out_path: Path) -> None:
    json_payload = json.dumps(bundle, indent=2, ensure_ascii=False)
    ts_code = f"""// PLACEHOLDER_SC2: Auto-generated by tools/sc2/compile_sc2_gamedata.py from SC2 3.1.4 LotV GameData XMLs.
// DO NOT EDIT BY HAND. Re-run `python3 tools/sc2/compile_sc2_gamedata.py` to update or add units.

export const SC2_FASTER = 1.4
export const SC2_GRID_SCALE = 32

export interface Sc2TargetFilterSpec {{
  readonly layer: 'ground' | 'air' | 'both'
  readonly required: readonly string[]
  readonly excluded: readonly string[]
}}

export interface Sc2UnitWeaponLink {{
  readonly weapon: string
  readonly turret?: string
}}

export interface Sc2UnitData {{
  readonly id: string
  readonly engineKind: string
  readonly nameZh: string
  readonly nameEn: string
  readonly race: string
  readonly plane: 'ground' | 'air'
  readonly attributes: readonly string[]
  readonly collide: readonly string[]
  readonly lifeStart: number
  readonly lifeMax: number
  readonly lifeArmor: number
  readonly lifeArmorLevel: number
  readonly lifeRegenRate: number
  readonly shieldsStart: number
  readonly shieldsMax: number
  readonly shieldArmor: number
  readonly shieldArmorLevel: number
  readonly shieldRegenDelay: number
  readonly shieldRegenRate: number
  readonly energyStart: number
  readonly energyMax: number
  readonly energyRegenRate: number
  readonly speed: number
  readonly speedMultiplierCreep: number
  readonly acceleration: number
  readonly deceleration: number
  readonly lateralAcceleration: number
  readonly turningRate: number
  readonly stationaryTurningRate: number
  readonly radius: number
  readonly separationRadius: number
  readonly innerRadius: number
  readonly pushPriority: number
  readonly attackTargetPriority: number
  readonly subgroupPriority: number
  readonly fidgetDelayMin: number
  readonly fidgetDelayMax: number
  readonly cliffJump: boolean
  readonly sight: number
  readonly mineralCost: number
  readonly vespeneCost: number
  readonly food: number
  readonly buildTime: number
  readonly cargoSize: number
  readonly weapons: readonly Sc2UnitWeaponLink[]
  readonly abilities: readonly string[]
  readonly behaviors: readonly string[]
}}

export interface Sc2WeaponData {{
  readonly id: string
  readonly kind: string
  readonly nameZh: string
  readonly nameEn: string
  readonly range: number
  readonly rangeSlop: number
  readonly minRange: number
  readonly minScanRange: number
  readonly arc: number
  readonly arcSlop: number
  readonly period: number
  readonly damagePoint: number
  readonly backswing: number
  readonly randomDelayMin: number
  readonly randomDelayMax: number
  readonly displayAttackCount: number
  readonly targetFilters: Sc2TargetFilterSpec
  readonly allowedMovement: string
  readonly faceTargetWhileInCooldown: boolean
  readonly onlyFireAtAttackTarget: boolean
  readonly linkedCooldown: boolean
  readonly hidden: boolean
  readonly effect: string
  readonly level: number
}}

export interface Sc2TurretData {{
  readonly id: string
  readonly yawArc: number
  readonly yawRate: number
  readonly yawIdleRate: number
  readonly idle: string
}}

export interface Sc2MoverData {{
  readonly id: string
  readonly speed: number
  readonly maxSpeed: number
  readonly acceleration: number
}}

export interface Sc2SplashAreaData {{
  readonly radius: number
  readonly fraction: number
  readonly arc?: number
}}

export interface Sc2EnumAreaEntry {{
  readonly radius: number
  readonly arc: number
  readonly fraction: number
  readonly effect?: string
}}

export interface Sc2SwitchCaseData {{
  readonly validator?: string
  readonly effect: string
}}

export interface Sc2EffectData {{
  readonly id: string
  readonly kind: string
  readonly validators: readonly string[]
  readonly noMarkers?: boolean
  readonly amount?: number
  readonly armorReduction?: number
  readonly damageKind?: string
  readonly deathType?: 'normal' | 'blast' | 'fire' | 'disintegrate' | 'eviscerate' | 'silentkill' | 'electrocute' | 'eat' | 'squish' | 'timeout' | 'under_construction' | 'salvage' | 'remove'
  readonly callForHelp?: boolean
  readonly splashOffsetByUnitRadius?: boolean
  readonly excludeOuter?: boolean
  readonly killFlag?: boolean
  readonly noKillCredit?: boolean
  readonly attributeBonus?: Readonly<Record<string, number>>
  readonly splash?: readonly Sc2SplashAreaData[]
  readonly behavior?: string
  readonly whichUnit?: string
  readonly count?: number
  readonly behaviorLink?: string
  readonly effects?: readonly string[]
  readonly cases?: readonly Sc2SwitchCaseData[]
  readonly defaultEffect?: string
  readonly initialEffect?: string
  readonly finalEffect?: string
  readonly periodCount?: number
  readonly periodicEffects?: readonly string[]
  readonly periodicPeriods?: readonly number[]
  readonly periodicOffsets?: readonly (readonly [number, number])[]
  readonly impactLocation?: 'Source' | 'Target'
  readonly excludeTarget?: boolean
  readonly maxCount?: number
  readonly searchFilters?: Sc2TargetFilterSpec
  readonly areas?: readonly Sc2EnumAreaEntry[]
  readonly impactEffect?: string
  readonly ammoUnit?: string
  readonly moverId?: string
  readonly missileSpeed?: number
}}

export interface Sc2AbilData {{
  readonly id: string
  readonly engineKey: string
  readonly kind: string
  readonly nameZh: string
  readonly nameEn: string
  readonly transient: boolean
  readonly costLife: number
  readonly costEnergy: number
  readonly cooldown: number
  readonly range: number
  readonly rangeSlop: number
  readonly arc: number
  readonly arcSlop: number
  readonly effect: string | null
  readonly requirement: string | null
}}

export interface Sc2BehaviorData {{
  readonly id: string
  readonly kind: string
  readonly alignment: string
  readonly duration: number
  readonly maxStackCount: number
  readonly moveSpeedMultiplier: number
  readonly moveSpeedBonus: number
  readonly attackSpeedMultiplier: number
  readonly lifeArmorBonus: number
}}

export interface Sc2ValidatorData {{
  readonly id: string
  readonly kind: string
  readonly filters?: Sc2TargetFilterSpec
  readonly vital?: string
  readonly compare?: string
  readonly value?: number
  readonly type?: string
  readonly combineType?: string
  readonly children?: readonly string[]
  readonly behavior?: string
  readonly whichUnit?: string
  readonly field?: string
  readonly unitValue?: string
  readonly requirementValue?: string
  readonly find?: boolean
}}

export interface Sc2RequirementData {{
  readonly id: string
  readonly useNode: string | null
  readonly showNode: string | null
}}

export interface Sc2RequirementNodeData {{
  readonly id: string
  readonly kind: string
  readonly operands?: readonly string[]
  readonly link?: string
  readonly state?: string
  readonly value?: number
}}

export interface Sc2UpgradeEffectMutation {{
  readonly catalog: 'Unit' | 'Weapon' | 'Effect' | 'Actor'
  readonly id: string
  readonly field: string
  readonly op: 'Add' | 'Subtract' | 'Multiply' | 'Divide' | 'Set'
  readonly value: number | string
}}

export interface Sc2UpgradeData {{
  readonly id: string
  readonly engineKey: string
  readonly nameZh: string
  readonly nameEn: string
  readonly effects: readonly Sc2UpgradeEffectMutation[]
}}

export interface Sc2DeathActorEntry {{
  readonly modelLink: string | null
  readonly modelM3: string | null
  readonly modelKey: string | null
  readonly variationModelKeys: readonly string[]
  readonly animProps: string | null
  readonly soundLink: string | null
  readonly soundKey: string | null
  readonly voiceLink: string | null
  readonly soundFiles: readonly string[]
}}

export interface Sc2ActorData {{
  readonly id: string
  readonly unitId: string
  readonly unitModelM3: string | null
  readonly walkAnimMoveSpeed: number
  readonly standAnimTurnTime: number
  readonly wireframe: string
  readonly coverClearedByUpgrade: string | null
  readonly hasReadyStance: boolean
  readonly hasElevationAttack: boolean
  readonly deaths: Readonly<Record<string, Sc2DeathActorEntry>>
}}

export interface Sc2AttackActorData {{
  readonly id: string
  readonly effectId: string
  readonly weaponId: string
  readonly launchModelLink: string | null
  readonly launchModelM3: string | null
  readonly launchModelKey: string | null
  readonly launchSoundLink: string | null
  readonly launchSoundKey: string | null
  readonly launchSoundFiles: readonly string[]
  readonly impactModelLink: string | null
  readonly impactModelM3: string | null
  readonly impactModelKey: string | null
  readonly impactSoundLink: string | null
  readonly impactSoundKey: string | null
  readonly impactSoundFiles: readonly string[]
  readonly fleshModelLink: string | null
  readonly fleshModelM3: string | null
  readonly fleshModelKey: string | null
}}

export interface Sc2CompiledCatalog {{
  readonly meta: {{
    readonly source: string
    readonly fasterMultiplier: number
    readonly worldScalePerGrid: number
    readonly compiledUnits: readonly string[]
  }}
  readonly units: Readonly<Record<string, Sc2UnitData>>
  readonly weapons: Readonly<Record<string, Sc2WeaponData>>
  readonly turrets: Readonly<Record<string, Sc2TurretData>>
  readonly movers: Readonly<Record<string, Sc2MoverData>>
  readonly effects: Readonly<Record<string, Sc2EffectData>>
  readonly abilities: Readonly<Record<string, Sc2AbilData>>
  readonly behaviors: Readonly<Record<string, Sc2BehaviorData>>
  readonly validators: Readonly<Record<string, Sc2ValidatorData>>
  readonly requirements: Readonly<Record<string, Sc2RequirementData>>
  readonly requirementNodes: Readonly<Record<string, Sc2RequirementNodeData>>
  readonly upgrades: Readonly<Record<string, Sc2UpgradeData>>
  readonly actors: Readonly<Record<string, Sc2ActorData>>
  readonly attackActors: Readonly<Record<string, Sc2AttackActorData>>
}}

export const SC2_GAMEDATA: Sc2CompiledCatalog = {json_payload}

const ENGINE_KIND_TO_UNIT_ID: Readonly<Record<string, string>> = Object.fromEntries(
  Object.values(SC2_GAMEDATA.units).map(u => [u.engineKind, u.id]),
)

const ENGINE_UPGRADE_TO_XML_ID: Readonly<Record<string, string>> = Object.fromEntries(
  Object.values(SC2_GAMEDATA.upgrades).map(u => [u.engineKey, u.id]),
)

const ENGINE_ABIL_TO_XML_IDS: Readonly<Record<string, readonly string[]>> = (() => {{
  const map: Record<string, string[]> = {{}}
  for (const a of Object.values(SC2_GAMEDATA.abilities)) {{
    ;(map[a.engineKey] ??= []).push(a.id)
  }}
  return map
}})()

export function sc2DataUnitForKind(kind: string): Sc2UnitData | undefined {{
  const uid = ENGINE_KIND_TO_UNIT_ID[kind]
  return uid ? SC2_GAMEDATA.units[uid] : undefined
}}

export function isSc2DataDrivenKind(kind: string): boolean {{
  return Object.hasOwn(ENGINE_KIND_TO_UNIT_ID, kind)
}}

export function sc2XmlUpgradeId(engineUpgradeKey: string): string | undefined {{
  return ENGINE_UPGRADE_TO_XML_ID[engineUpgradeKey]
}}

export function sc2XmlAbilityIds(engineAbilityKey: string): readonly string[] {{
  return ENGINE_ABIL_TO_XML_IDS[engineAbilityKey] ?? []
}}

export function sc2XmlAbilityId(engineAbilityKey: string): string | undefined {{
  return ENGINE_ABIL_TO_XML_IDS[engineAbilityKey]?.[0]
}}

export function sc2DataActorForKind(kind: string): Sc2ActorData | undefined {{
  const uid = ENGINE_KIND_TO_UNIT_ID[kind]
  return uid ? SC2_GAMEDATA.actors[uid] : undefined
}}

export function sc2AttackActorForWeapon(effectOrWeaponId: string): Sc2AttackActorData | undefined {{
  return SC2_GAMEDATA.attackActors[effectOrWeaponId]
}}
"""
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(ts_code, encoding="utf-8")
    print(
        f"Emitted {out_path.relative_to(WORKTREE_ROOT)}: "
        f"units={len(bundle['units'])}, weapons={len(bundle['weapons'])}, "
        f"turrets={len(bundle['turrets'])}, movers={len(bundle['movers'])}, "
        f"effects={len(bundle['effects'])}, abilities={len(bundle['abilities'])}, "
        f"behaviors={len(bundle['behaviors'])}, validators={len(bundle['validators'])}, "
        f"upgrades={len(bundle['upgrades'])}, actors={len(bundle['actors'])}, "
        f"attackActors={len(bundle['attackActors'])}"
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="Compile SC2 3.1.4 GameData XMLs into Web runtime catalog.")
    parser.add_argument(
        "--units",
        default=",".join(ALL_SC2_UNIT_IDS),
        help="Comma-separated SC2 CUnit IDs to compile into the data-driven catalog (default: all 115 Terran, Zerg & Protoss units & structures)",
    )
    parser.add_argument(
        "--out",
        default=str(WORKTREE_ROOT / "src/units/sc2-gamedata.generated.ts"),
        help="Output TypeScript file path",
    )
    args = parser.parse_args()
    unit_ids = [u.strip() for u in args.units.split(",") if u.strip()]
    bundle = compile_gamedata(unit_ids)
    emit_typescript(bundle, Path(args.out))


if __name__ == "__main__":
    main()
