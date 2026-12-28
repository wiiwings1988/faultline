"""Compile user-supplied PLACEHOLDER_WC3 melee metadata. Never edit the reference cache."""
from pathlib import Path
import json
import sys

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "参考/wc3-placeholder/data"
RAW = SOURCE.parent / "raw/war3.w3mod:units"
sys.dont_write_bytecode = True
sys.path.insert(0, str(ROOT / "参考/tools"))
from extract_wc3_casc import num_or, parse_slk, parse_wc3_ini_files, split_csv, str_or
SCALE = 0.375
BASES = {"Human": ("wc_human", "htow", "hpea"), "Orc": ("wc_orc", "ogre", "opeo"),
         "NightElf": ("wc_nightelf", "etol", "ewsp"), "Undead": ("wc_undead", "unpl", "uaco")}
CAMP_UNITS = "nmrm nftt nogr ngnb ngna nkot nwzg nkog nomg nmrl nmrr nftb nogm nkob ntrg ngst nfsh ngnw ngno ngnv nftk nggr ngrk nftr nrdk".split()
SUMMONS = ("ninf nba2 nqb1 nqb2 nqb3 ndr1 ndr2 ndr3 nwe1 nwe2 nwe3 ngz1 ngz2 ngz3 nlv1 nlv2 nlv3 "
           "nfac nfa1 nfa2 ncgb ncg1 ncg2 npn1 npn2 npn3 ntor").split()
FORMS = "Nrob npig nshe nshf nalb".split()


def read_table(name):
    return json.loads((SOURCE / (name + ".json")).read_text())


def kind(code):
    return "wc3_" + code


def compact(item):
    return json.dumps(item, ensure_ascii=False, separators=(",", ":"), allow_nan=False)


def melee_units():
    units = {u["id"]: u for u in read_table("catalog")["units"]}
    include = {u["id"] for u in units.values() if u["isMelee"] or
               (u["race"] in BASES and not u["isCampaign"])}
    include.update(s for s in SUMMONS + CAMP_UNITS + FORMS if s in units)
    for key in sorted(include):
        for link in ("trains", "builds", "sellUnits", "upgradesTo"):
            include.update(s for s in units[key]["techtree"][link] if s in units)
    return {k: units[k] for k in sorted(include)}


def weapon_spec(unit, raw, slot, missile_speeds):
    """The older catalog contains enabled attacks only. Research can unlock dormant slots."""
    code = unit["id"]
    def value(key, default=0):
        return num_or(raw.get(key + str(slot)), default)

    targets = split_csv(raw.get(f"targs{slot}"))
    if not targets or value("cool") <= 0:
        return None
    air = "air" in targets
    ground = "structure" in targets or "ground" in targets
    dice, sides = value("dice"), value("sides")
    plus = value("dmgplus")
    hero = unit["heroAttributes"]
    if hero:
        plus += hero.get((hero.get("primary") or "").lower(), 0)
    attack = str_or(raw.get(f"atkType{slot}"), "normal")
    speed = num_or(missile_speeds[slot-1] if len(missile_speeds) >= slot else next(iter(missile_speeds), 0))
    spec = dict(id=kind(code) + "_" + str(slot), name=attack, slot=slot,
                enabled=bool(int(num_or(raw.get("weapsOn"))) & slot),
                damage=plus+dice*(sides+1)/2, attacks=1, range=value("rangeN")*SCALE,
                minRange=num_or(raw.get("minRange"))*SCALE, targetsRaw=targets,
                cd=max(0.05, value("cool")), target="both" if ground and air else "air" if air else "ground",
                upgradeGroup="none", attackType=attack, weaponType=str_or(raw.get(f"weapTp{slot}"),"normal"),
                minDamage=plus+dice, maxDamage=plus+dice*sides, dice=dice, sides=sides,
                damagePoint=value("dmgpt"), missileSpeed=speed*SCALE,
                splashTargets=split_csv(raw.get(f"splashTargs{slot}")),
                halfFactor=value("Hfact",.5), quarterFactor=value("Qfact",.25),
                targetCount=value("targCount",1), damageLoss=value("damageLoss"),
                spillDist=value("spillDist")*SCALE, spillRadius=value("spillRadius")*SCALE)
    rings = []
    for name, fraction in [("Farea", 1), ("Harea", spec["halfFactor"]), ("Qarea", spec["quarterFactor"])]:
        if value(name) > 0:
            rings.append(dict(radius=value(name)*SCALE, fraction=fraction))
    if rings:
        spec["splash"] = rings
    return spec


def requirements(row, units, suffix=""):
    ids = split_csv(row.get("requires" + suffix))
    amounts = split_csv(row.get("requiresamount" + suffix))
    links = []
    for index, code in enumerate(ids):
        if code in units:
            links.append(kind(code))
        elif code.startswith("R"):
            rank = int(amounts[index]) if index < len(amounts) else 1
            links.append(code if rank == 1 else f"{code}_{rank}")
        elif code in ("TALT", "TWN2", "TWN3"):
            # Neutral heroes refer to whichever player's faction is recruiting.
            links.append(code)
        else:
            raise ValueError(f"Unresolved prerequisite {code}")
    return links


def dependencies(u, units, functions):
    tree = u["techtree"]
    data = functions.get(u["id"], {})
    deps = {}
    for key in ("trains", "builds", "sellUnits", "upgradesTo", "requires"):
        # orbr is the legacy reinforced burrow. 1.36.1 uses otrb + Rorb.
        normalized = ["otrb" if s == "orbr" else s for s in tree[key] if s != "TALT"]
        unknown = set(normalized) - units.keys()
        if unknown:
            raise ValueError(f"Missing {u['id']}.{key} references: {sorted(unknown)}")
        deps[key] = list(dict.fromkeys(kind(s) for s in normalized))
    for key in ("researches", "sellItems", "makeItems"):
        deps[key] = tree[key]
    deps["abilities"] = u["abilities"]["normal"]
    deps["heroAbilities"] = u["abilities"]["hero"]
    deps["alternatives"] = [kind(k) for k in split_csv(data.get("dependencyor")) if k in units]
    if u["isAltarHero"] or u["isTavernHero"]:
        deps["heroRequirements"] = [requirements(data, units, suffix) for suffix in ("", "1", "2")]
    return deps


def make_spec(u, deps, balance, weapon_data, unit_func, unit_data, skills, skin):
    s = u["stats"]
    code = u["id"]
    building = u["isStructure"]
    types = {v.lower() for v in u["unitTypes"]}
    attributes = ["Armored" if s["armorType"] in ("large", "fort", "heavy") or building else "Light"]
    if "mechanical" in types:
        attributes.append("Mechanical")
    else:
        attributes.append("Biological")
    if building:
        attributes.append("Structure")
    if u["isHero"]:
        attributes.append("Heroic")
    if code in ("ufro", "emtg", "otau", "echm", "ninf", "hmtt", "hrtt"):
        attributes.append("Massive")
    if code in SUMMONS or code in "hwat hwt2 hwt3 hphx efon espv even osw1 osw2 osw3 uske uskm ucs1 ucs2 ucs3".split():
        attributes.append("Summoned")
    race = BASES.get(u["race"], (None,))[0]
    speeds = split_csv(unit_func.get("missilespeed"))
    slots = [w for slot in (1,2) if (w := weapon_spec(u,weapon_data,slot,speeds))]
    tags = split_csv(unit_func.get("animprops", "").lower())
    detector = next((a for a in deps["abilities"] if skills[a]["code"] in ("Atru","Adet","Adts","Agyv")), None)
    unit = dict(id=kind(code), rawcode=code, name=u["nameZh"] or u["nameEn"], nameEn=u["nameEn"],
                r=max(8, s["collision"] * SCALE), hp=max(1, s["hpMax"]), armor=s["armor"],
                armorPerUpgrade=num_or(balance.get("defUp")), upgrades=split_csv(balance.get("upgrades")),
                autoCast=u["abilities"]["autoCast"], acquire=s["acquireRange"]*SCALE,
                energyMax=s["manaMax"], energyStart=min(s["manaMax"], s["manaInitial"]),
                cost=s["goldCost"], gas=s["lumberCost"], time=max(1, s["buildTimeSec"]),
                repairCost=num_or(balance.get("goldRep"), s["goldCost"]),
                repairLumber=num_or(balance.get("lumberRep"), s["lumberCost"]),
                repairTime=num_or(balance.get("reptm"), s["buildTimeSec"]),
                stockMax=num_or(balance.get("stockMax")), stockInitial=num_or(balance.get("stockInitial")),
                stockStartSec=num_or(balance.get("stockStart")), stockRegenSec=num_or(balance.get("stockRegen")),
                deathFlags=int(num_or(unit_data.get("deathType"))),
                castPointSec=num_or(weapon_data.get("castpt")),
                pathTexture=str_or(unit_data.get("pathTex")), cargoSize=num_or(unit_data.get("cargoSize"), 1),
                pop=s["foodUsed"], cap=s["foodProvided"], speed=s["speed"] * SCALE,
                walkSpeed=num_or(skin.get("walk"),s["speed"]) * SCALE,
                runSpeed=num_or(skin.get("run"),s["speed"]) * SCALE,
                hoverHeight=num_or(unit_data.get("moveHeight")) * SCALE if unit_data.get("movetp") == "hover" else 0,
                blendTime=num_or(skin.get("blend"),.15),
                sight=s["sightDay"] * SCALE, sightNight=s["sightNight"] * SCALE,
                armorType=s["armorType"], building=building, flying=u["isFlyer"],
                attributes=attributes, armorGroup="building" if building else "none",
                weapons=[w for w in slots if w["enabled"] and w["damage"] > 0], weaponSlots=slots,
                prereq=deps["requires"], modelKey=kind(code), modelScale=s["modelScale"], voiceKey=kind(code),
                hero=u["isHero"], neutral=not race or code == "ndfl", worker="peon" in types,
                undead="undead" in types, ancient="ancient" in types, regen=s["hpRegen"],
                regenType=s["hpRegenType"], manaRegen=s["manaRegen"], level=s["level"],
                heroAttributes=u["heroAttributes"], detector=bool(detector), animationTags=tags)
    if detector:
        unit["detectorRange"] = skills[detector]["levelStats"][0]["castRange"] * SCALE
        if required := skills[detector]["requires"]:
            unit["detectorUpgrade"] = required[0]
    if race:
        unit["race"] = race
    if "Agho" in deps["abilities"]:
        unit["permanentCloak"] = True
    if code == "otrb":
        unit["cargoCap"] = 4
    for ability in deps["abilities"]:
        if skills[ability]["code"] == "Acar":
            unit["cargoCap"] = int(skills[ability]["levelStats"][0]["data"]["A"])
    return unit


def compile_catalog():
    units = melee_units()
    balance = parse_slk(RAW / "unitbalance.slk")
    weapons = parse_slk(RAW / "unitweapons.slk")
    unit_data = parse_slk(RAW / "unitdata.slk")
    functions = parse_wc3_ini_files([RAW / (name + "unitfunc.txt") for name in
                                     ("human", "orc", "undead", "nightelf", "neutral", "campaign")])
    research = parse_wc3_ini_files([RAW / (race.lower() + "upgradefunc.txt") for race in BASES])
    spells = parse_wc3_ini_files(sorted(RAW.glob("*abilityfunc.txt")))
    spell_skin = parse_wc3_ini_files([RAW / "abilityskin.txt"])
    unit_skin = parse_wc3_ini_files([RAW / "unitskin.txt"])
    skills = {row["id"]:row for row in read_table("abilities_stats")}
    localized = SOURCE.parent / "raw/war3.w3mod:_locales/zhcn.w3mod:units"
    labels = parse_wc3_ini_files(sorted(localized.glob("*upgradestrings.txt")))
    deps = {kind(k): dependencies(u, units, functions) for k, u in units.items()}
    # All four backpack abilities are in neutralabilityfunc. Do not gate
    # autonomous creeps on the human player's racial research.
    native_skills = {a for k, entry in deps.items() if units[k[4:]]["race"] in BASES
                     for a in entry["abilities"] + entry["heroAbilities"]}
    for code, skill in skills.items():
        skill["requires"] = requirements(spells.get(code, {}), units) if code in native_skills else []
        skill["animationNames"] = split_csv(spell_skin.get(code, {}).get("animnames","").lower())
    specs = {kind(k): make_spec(u, deps[kind(k)], balance[k], weapons[k], functions.get(k,{}), unit_data[k], skills, unit_skin.get(k,{}))
             for k, u in units.items()}
    rosters = {}
    for name, (race, base, worker) in BASES.items():
        roster = [u for u in units.values() if u["race"] == name and u["isMelee"] and u["id"] != "ndfl"]
        rosters[race] = dict(base=kind(base), worker=kind(worker), kinds=[kind(u["id"]) for u in roster],
                             heroes=[kind(u["id"]) for u in roster if u["isAltarHero"]])
    header = "// PLACEHOLDER_WC3. Local melee tables generated by scripts/wc3-catalog.py."
    ids = ROOT / "src/units/wc3-ids.generated.ts"
    ids.write_text(header + "\nexport const WC3_KINDS = " + compact(list(specs)) + " as const\n"
                   "export type Wc3Kind = typeof WC3_KINDS[number]\n")
    lines = [header, "import type { Wc3Kind } from './wc3-ids.generated.ts'",
             "import type { Wc3UnitSpec, Wc3Dependencies, Wc3Roster, Wc3Race, Wc3Ability, Wc3Upgrade, Wc3Item } from './wc3-types.ts'"]

    def emit(label, type_name, rows):
        lines.append(f"export const WC3_{label}: Readonly<Record<{type_name}>> = {{")
        lines.extend("  " + compact(k) + ": " + compact(v) + "," for k, v in rows.items())
        lines.append("}")

    emit("UNIT_SPECS", "Wc3Kind, Wc3UnitSpec", specs)
    emit("DEPENDENCIES", "Wc3Kind, Wc3Dependencies", deps)
    emit("ROSTERS", "Wc3Race, Wc3Roster", rosters)
    for table, label in [("abilities", "Ability"), ("upgrades", "Upgrade"), ("items", "Item")]:
        rows = {}
        for src in (skills.values() if table == "abilities" else read_table(table + "_stats")):
            record = {k: v for k, v in src.items() if k not in ("assets","tipEn","tipZh","ubertipEn","ubertipZh")}
            record.update(name=src["nameZh"] or src["nameEn"], cost=src.get("goldCost",src.get("goldBase",0)),
                          gas=src.get("lumberCost",src.get("lumberBase",0)), time=src.get("timeBaseSec",0))
            if table == "upgrades":
                tech = src["id"]
                limit = src["maxLevel"]
                localized_names = labels.get(tech, {})
                names = split_csv(localized_names.get("name:melee,v0", localized_names.get("name")))
                record["rankNames"] = names[:limit] or [record["name"]]
                row = research.get(tech,{})
                levels = [requirements(row, units, str(rank) if rank else "") for rank in range(limit)]
                if any(levels):
                    record["requirements"] = levels
            rows[src["id"]] = record
        emit(table.upper(), "string, Wc3" + label, rows)
    path = ROOT / "src/units/wc3-data.generated.ts"
    path.write_text("\n".join(lines) + "\n")
    print(f"PLACEHOLDER_WC3: {len(specs)} melee, neutral and summoned variants, {path.stat().st_size} B")


if __name__ == "__main__":
    compile_catalog()
