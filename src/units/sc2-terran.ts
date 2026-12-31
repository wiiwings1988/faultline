// PLACEHOLDER_SC2: StarCraft II (3.1.4 LotV) 3-Race (Terran, Zerg, Protoss) catalog, stats, weapons, upgrades and abilities.
// Units compiled into `sc2-gamedata.generated.ts` derive their base stats directly from official SC2 XMLs.
// Spatial conversion: 1.0 SC2 grid = 32 world units (2x 16-unit navigation cells).
// Temporal conversion: Faster real seconds * 20 Hz fixed simulation ticks.
import { WC3_KINDS, WC3_ROSTERS, WC3_DEPENDENCIES, WC3_UNIT_SPECS, WC3_UPGRADES, isWc3Kind, isWc3Race, type Wc3Race } from './wc3-catalog.ts'
import { SC_HERO_ALL_KINDS, SC_HERO_ALL_SPECS, scHeroTrainList, scHeroBuildingsFor, isScFacilityKind } from './sc-hero-catalog.ts'
import type { MarauderKit } from './missile-pods.ts'
import { GHOST, type GhostPhase } from './ghost.ts'
import {
  SC2_FASTER, SC2_GAMEDATA, SC2_GRID_SCALE,
  type Sc2EffectData, type Sc2UnitData,
} from './sc2-gamedata.generated.ts'
import { SC2_CAMPAIGN_KINDS, SC2_CAMPAIGN_STATS } from './sc2-campaign-units.ts'
import {sc2HasAmbushBurrow} from './sc2-autocast.ts'

export const SC2_SCALE = SC2_GRID_SCALE

export type NativeRace = 'terran' | 'zerg' | 'protoss'
export type Sc2Race = NativeRace | Wc3Race
export type MatchRules = 'starcraft' | 'warcraft'
export const FACTIONS = {
  terran: '泰伦帝国', zerg: '异虫', protoss: '星灵',
  wc_human: '联盟人族', wc_orc: '兽人', wc_undead: '亡灵', wc_nightelf: '暗夜精灵',
} as const
export function presentationRace(race: Sc2Race): NativeRace {
  if (race === 'wc_orc' || race === 'wc_undead') return 'zerg'
  if (race === 'wc_nightelf') return 'protoss'
  return race === 'wc_human' ? 'terran' : race
}

import type {Sc2WeaponSpec, Sc2Attribute, Sc2TargetLayer, Sc2SplashRing} from './weapon-spec.ts'
export type {Sc2WeaponSpec, Sc2Attribute, Sc2TargetLayer, Sc2SplashRing} from './weapon-spec.ts'

export interface Sc2UnitSpec {
  readonly id: Sc2TerranKind
  readonly name: string
  readonly race?: Sc2Race
  readonly r: number
  readonly hp: number
  readonly armor: number
  readonly shields?: number
  readonly shieldArmor?: number
  readonly energyMax?: number
  readonly energyStart?: number
  readonly cost: number
  readonly gas: number
  readonly time: number // Faster real seconds
  readonly pop: number
  readonly cap: number
  readonly speed: number // world units / sec
  readonly sight: number // world units
  readonly building: boolean
  readonly flying: boolean
  readonly cliffWalk?: boolean
  readonly permanentCloak?: boolean
  readonly detector?: boolean
  readonly cargoCap?: number
  readonly cargoSize?: number
  readonly attributes: readonly Sc2Attribute[]
  readonly armorGroup: 'infantry' | 'vehicle_ship' | 'building' | 'none'
  readonly weapons: readonly Sc2WeaponSpec[]
  readonly prereq?: readonly Sc2TerranKind[]
  readonly needsTechLab?: boolean
  readonly canLift?: boolean
  readonly canHaveAddon?: boolean
  readonly isAddon?: boolean
  readonly modelKey: string
  readonly voiceKey?: string
}

export const SC2_TERRAN_KINDS = [
  // --- Terran Units, Morphs & Summons ---
  'sc2_scv', 'sc2_mule',
  'sc2_marine', 'sc2_firebat', 'sc2_marauder', 'sc2_reaper', 'sc2_ghost',
  'sc2_hellion', 'sc2_hellbat', 'sc2_widow_mine',
  'sc2_siege_tank', 'sc2_siege_tank_sieged', 'sc2_cyclone', 'sc2_thor',
  'sc2_viking_fighter', 'sc2_viking_assault', 'sc2_medivac',
  'sc2_liberator', 'sc2_liberator_ag', 'sc2_raven', 'sc2_auto_turret',
  'sc2_banshee', 'sc2_battlecruiser',
  // --- Terran Structures, Morphs & Add-ons ---
  'sc2_command_center', 'sc2_orbital_command', 'sc2_planetary_fortress',
  'sc2_supply_depot', 'sc2_supply_depot_lowered', 'sc2_refinery',
  'sc2_barracks', 'sc2_engineering_bay', 'sc2_bunker', 'sc2_missile_turret',
  'sc2_sensor_tower', 'sc2_ghost_academy',
  'sc2_factory', 'sc2_armory', 'sc2_starport', 'sc2_fusion_core',
  'sc2_tech_lab', 'sc2_reactor',
  // --- Zerg Units, Morphs & Summons ---
  'sc2_larva', 'sc2_egg', 'sc2_drone', 'sc2_overlord', 'sc2_overseer',
  'sc2_zergling', 'sc2_baneling', 'sc2_queen',
  'sc2_roach', 'sc2_ravager', 'sc2_hydralisk', 'sc2_lurker', 'sc2_lurker_burrowed',
  'sc2_mutalisk', 'sc2_corruptor', 'sc2_brood_lord', 'sc2_broodling',
  'sc2_swarm_host', 'sc2_locust', 'sc2_infestor', 'sc2_viper', 'sc2_ultralisk',
  // --- Zerg Structures & Morphs ---
  'sc2_hatchery', 'sc2_lair', 'sc2_hive', 'sc2_extractor',
  'sc2_spawning_pool', 'sc2_evolution_chamber', 'sc2_roach_warren', 'sc2_baneling_nest',
  'sc2_spine_crawler', 'sc2_spore_crawler', 'sc2_hydralisk_den', 'sc2_lurker_den',
  'sc2_spire', 'sc2_greater_spire', 'sc2_infestation_pit', 'sc2_nydus_network',
  'sc2_ultralisk_cavern', 'sc2_creep_tumor',
  // --- Protoss Units, Morphs & Summons ---
  'sc2_probe', 'sc2_zealot', 'sc2_stalker', 'sc2_sentry', 'sc2_adept',
  'sc2_high_templar', 'sc2_dark_templar', 'sc2_archon',
  'sc2_observer', 'sc2_warp_prism', 'sc2_warp_prism_phasing',
  'sc2_immortal', 'sc2_colossus', 'sc2_disruptor',
  'sc2_phoenix', 'sc2_void_ray', 'sc2_oracle', 'sc2_tempest',
  'sc2_carrier', 'sc2_interceptor', 'sc2_mothership',
  // --- Protoss Structures & Morphs ---
  'sc2_nexus', 'sc2_pylon', 'sc2_assimilator', 'sc2_gateway', 'sc2_warpgate',
  'sc2_forge', 'sc2_photon_cannon', 'sc2_cybernetics_core',
  'sc2_twilight_council', 'sc2_templar_archive', 'sc2_dark_shrine',
  'sc2_robotics_facility', 'sc2_robotics_bay', 'sc2_stargate', 'sc2_fleet_beacon',
  // --- Neutral Resources ---
  'sc2_mineral', 'sc2_geyser',
  // --- PLACEHOLDER_SC2 Campaign Units ---
  ...SC2_CAMPAIGN_KINDS,
  ...WC3_KINDS, ...SC_HERO_ALL_KINDS,
] as const

export type Sc2TerranKind = typeof SC2_TERRAN_KINDS[number]

const G = (cells: number) => Math.round(cells * SC2_SCALE)

export const SC2_ACTIVE_HIDDEN_WEAPONS: ReadonlySet<string> = new Set([
  'Talons',
  'VolatileBurst',
  'InterceptorLaunch',
  'Oracle',
])

function findPrimaryDamageEffect(effectId: string | undefined, visited = new Set<string>()): Sc2EffectData | undefined {
  if (!effectId || visited.has(effectId)) return undefined
  if (effectId === 'VolatileBurst') return SC2_GAMEDATA.effects.VolatileBurstU
  visited.add(effectId)
  const eff = SC2_GAMEDATA.effects[effectId]
  if (!eff) return undefined
  if (eff.kind === 'CEffectDamage' && !eff.killFlag && (eff.amount ?? 0) > 0) return eff
  for (const sub of [
    eff.impactEffect,
    eff.initialEffect,
    eff.finalEffect,
    eff.defaultEffect,
    ...(eff.effects ?? []),
    ...(eff.periodicEffects ?? []),
    ...(eff.cases?.map(c => c.effect) ?? []),
    ...(eff.areas?.map(a => a.effect) ?? []),
  ]) {
    const found = findPrimaryDamageEffect(sub, visited)
    if (found) return found
  }
  return undefined
}

const WEAPON_ZH_OVERRIDE: Readonly<Record<string, string>> = {
  Spines: '利刺',
  Claws: '利爪',
  VolatileBurst: '自爆酸液囊',
  AcidSpines: '酸液尖刺',
  Talons: '虫后利爪',
  TalonsMissile: '防空酸液刺',
  AcidSaliva: '强酸唾液',
  RavagerWeapon: '等离子喷吐',
  NeedleSpines: '骨针脊刺',
  LurkerMP: '穿刺地刺',
  GlaiveWurm: '刃虫',
  ParasiteSpore: '寄生孢子',
  BroodlingStrike: '巢虫轰击',
  NeedleClaws: '毒刺爪',
  LocustMP: '酸液喷吐',
  KaiserBlades: '凯撒巨刃',
  ImpalerTentacle: '穿刺触手',
  AcidSpew: '强酸孢子',
  ParticleBeam: '粒子光束',
  PsiBlades: '灵能利刃',
  ParticleDisruptors: '粒子碎裂炮',
  DisruptionBeam: '碎裂光束',
  Adept: '灵能旋刃',
  WarpBlades: '曲光战刃',
  PsionicShockwave: '灵能冲击波',
  PhaseDisruptors: '相位碎裂炮',
  ThermalLances: '热能射线枪',
  IonCannons: '双联离子炮',
  VoidRaySwarm: '棱镜光束',
  Oracle: '脉冲射线',
  Tempest: '动能超载炮',
  TempestGround: '共振线圈炮',
  InterceptorLaunch: '拦截机弹射舱',
  InterceptorBeam: '双联等离子炮',
  MothershipBeam: '净化光束',
  PhotonCannon: '反物质光子炮',
}

function deriveWeaponsFromXml(u: Sc2UnitData): readonly Sc2WeaponSpec[] {
  const out: Sc2WeaponSpec[] = []
  for (const link of u.weapons) {
    const w = SC2_GAMEDATA.weapons[link.weapon]
    if (!w || (w.hidden && !SC2_ACTIVE_HIDDEN_WEAPONS.has(w.id))) continue
    const dmgEff = findPrimaryDamageEffect(w.effect)
    const amount = dmgEff?.amount ?? (w.id === 'InterceptorLaunch' ? 5 : 0)
    const attacks = w.id === 'InterceptorLaunch' ? 2 : Math.max(1, w.displayAttackCount || 1)
    const bonus: Partial<Record<Sc2Attribute, number>> | undefined = dmgEff?.attributeBonus
      ? (dmgEff.attributeBonus as Partial<Record<Sc2Attribute, number>>)
      : undefined
    const splash: Sc2SplashRing[] | undefined = dmgEff?.splash?.length
      ? dmgEff.splash.map(s => ({radius: Math.round(s.radius * SC2_SCALE), fraction: s.fraction}))
      : undefined
    out.push({
      id: w.id,
      name: WEAPON_ZH_OVERRIDE[w.id] ?? w.nameZh ?? w.nameEn,
      damage: amount,
      attacks,
      range: Math.round(w.range * SC2_SCALE),
      minRange: w.minRange > 0 ? Math.round(w.minRange * SC2_SCALE) : undefined,
      cd: Number((Math.max(0.05, w.period) / SC2_FASTER).toFixed(4)),
      target: w.targetFilters.layer,
      bonus,
      upgradeGroup: 'none',
      splash,
      fireWhileMoving: w.allowedMovement === 'Moving',
    })
  }
  return out
}

const SUPPLY_PROVIDERS = new Set<string>([
  'sc2_overlord', 'sc2_overseer', 'sc2_hatchery', 'sc2_lair', 'sc2_hive',
  'sc2_nexus', 'sc2_pylon',
])

function xmlUnitSpec(
  id: Sc2TerranKind,
  xmlId: string,
  name: string,
  race: Sc2Race,
  overrides: Partial<Sc2UnitSpec> = {},
): Sc2UnitSpec {
  const u = SC2_GAMEDATA.units[xmlId]
  const building = overrides.building ?? u.attributes.includes('Structure')
  const modelKey = overrides.modelKey ?? id.slice(4)
  const providesCap = SUPPLY_PROVIDERS.has(id)
  return {
    id,
    name,
    race,
    r: overrides.r ?? Math.max(8, Math.round(u.radius * SC2_SCALE)),
    hp: overrides.hp ?? u.lifeMax,
    armor: overrides.armor ?? u.lifeArmor,
    shields: overrides.shields ?? (u.shieldsMax > 0 ? u.shieldsMax : undefined),
    shieldArmor: overrides.shieldArmor ?? (u.shieldsMax > 0 ? u.shieldArmor : undefined),
    energyMax: overrides.energyMax ?? (u.energyMax > 0 ? u.energyMax : undefined),
    energyStart: overrides.energyStart ?? (u.energyStart > 0 ? u.energyStart : undefined),
    cost: overrides.cost ?? u.mineralCost,
    gas: overrides.gas ?? u.vespeneCost,
    time: overrides.time ?? Math.max(1, Number((u.buildTime / SC2_FASTER).toFixed(2))),
    pop: overrides.pop ?? (providesCap ? 0 : u.food),
    cap: overrides.cap ?? (providesCap ? u.food : 0),
    speed: overrides.speed ?? Number((u.speed * SC2_FASTER * SC2_SCALE).toFixed(2)),
    sight: overrides.sight ?? Math.round(u.sight * SC2_SCALE),
    building,
    flying: overrides.flying ?? (u.plane === 'air'),
    cliffWalk: overrides.cliffWalk || u.cliffJump || undefined,
    permanentCloak: overrides.permanentCloak,
    detector: overrides.detector,
    cargoCap: overrides.cargoCap,
    cargoSize: overrides.cargoSize ?? (u.cargoSize > 0 ? u.cargoSize : undefined),
    attributes: (overrides.attributes ?? u.attributes) as readonly Sc2Attribute[],
    armorGroup: overrides.armorGroup ?? (building ? 'building' : 'none'),
    weapons: overrides.weapons ?? deriveWeaponsFromXml(u),
    prereq: overrides.prereq,
    needsTechLab: overrides.needsTechLab,
    canLift: overrides.canLift,
    canHaveAddon: overrides.canHaveAddon,
    isAddon: overrides.isAddon,
    modelKey,
    voiceKey: overrides.voiceKey ?? (building ? undefined : modelKey),
  }
}

export const SC2_TERRAN_STATS: Record<Sc2TerranKind, Sc2UnitSpec> = {
  sc2_scv: {
    id: 'sc2_scv', name: 'SCV 工程车', race: 'terran', r: 13, hp: 45, armor: 0,
    cost: 50, gas: 0, time: 12, pop: 1, cap: 0, speed: 118, sight: G(8),
    building: false, flying: false, cargoSize: 1,
    attributes: ['Light', 'Biological', 'Mechanical'], armorGroup: 'infantry',
    weapons: [{
      id: 'fusion_cutter', name: '聚变切割器', damage: 5, attacks: 1, range: 22, cd: 1.07,
      target: 'ground', upgradeGroup: 'none',
    }],
    modelKey: 'scv', voiceKey: 'scv',
  },
  sc2_mule: {
    id: 'sc2_mule', name: '矿骡', race: 'terran', r: 13, hp: 60, armor: 0,
    cost: 0, gas: 0, time: 1, pop: 0, cap: 0, speed: 118, sight: G(8),
    building: false, flying: false, cargoSize: 0,
    attributes: ['Light', 'Mechanical'], armorGroup: 'none',
    weapons: [], modelKey: 'mule', voiceKey: 'mule',
  },
  sc2_marine: (() => {
    const u = SC2_GAMEDATA.units.Marine
    const w = SC2_GAMEDATA.weapons[u.weapons[0].weapon]
    const eff = SC2_GAMEDATA.effects[w.effect]
    return {
      id: 'sc2_marine',
      name: '陆战队员',
      race: 'terran',
      r: Math.round(u.radius * SC2_SCALE),
      hp: u.lifeMax,
      armor: u.lifeArmor,
      cost: u.mineralCost,
      gas: u.vespeneCost,
      time: Number((u.buildTime / SC2_FASTER).toFixed(2)),
      pop: u.food,
      cap: 0,
      speed: Number((u.speed * SC2_FASTER * SC2_SCALE).toFixed(2)),
      sight: Math.round(u.sight * SC2_SCALE),
      building: false,
      flying: u.plane === 'air',
      cargoSize: u.cargoSize,
      attributes: u.attributes as readonly Sc2Attribute[],
      armorGroup: 'infantry',
      weapons: [{
        id: w.id,
        name: 'C-14 电磁步枪',
        damage: eff.amount ?? 6,
        attacks: w.displayAttackCount,
        range: Math.round(w.range * SC2_SCALE),
        cd: Number((w.period / SC2_FASTER).toFixed(4)),
        target: w.targetFilters.layer,
        upgradeGroup: 'infantry',
        upgradePerLevel: 1,
      }],
      modelKey: 'marine',
      voiceKey: 'marine',
    } satisfies Sc2UnitSpec
  })(),
  sc2_firebat: {
    id: 'sc2_firebat', name: '火蝠（原版）', race: 'terran', r: 16, hp: 100, armor: 1,
    cost: 100, gas: 25, time: 20, pop: 2, cap: 0, speed: 101, sight: G(8),
    building: false, flying: false, cargoSize: 2,
    attributes: ['Armored', 'Biological'], armorGroup: 'infantry',
    weapons: [{
      id: 'perdition_flamethrower', name: '炼狱火焰喷射器', damage: 8, attacks: 2, range: G(2.4), cd: 0.98,
      target: 'ground', bonus: {Light: 6}, upgradeGroup: 'infantry', upgradePerLevel: 1,
      coneSplashAngle: 0.72,
    }],
    modelKey: 'firebat', voiceKey: 'firebat',
  },
  sc2_marauder: {
    id: 'sc2_marauder', name: '劫掠者', race: 'terran', r: 18, hp: 125, armor: 1,
    cost: 100, gas: 25, time: 21, pop: 2, cap: 0, speed: 101, sight: G(10),
    building: false, flying: false, cargoSize: 2, needsTechLab: true,
    attributes: ['Armored', 'Biological'], armorGroup: 'infantry',
    weapons: [{
      id: 'punisher_grenades', name: '惩罚者榴弹', damage: 5, attacks: 2, range: G(6), cd: 1.07,
      target: 'ground', bonus: {Armored: 5}, upgradeGroup: 'infantry', upgradePerLevel: 1, slows: true,
    }],
    modelKey: 'marauder', voiceKey: 'marauder',
  },
  sc2_reaper: {
    id: 'sc2_reaper', name: '死神', race: 'terran', r: 13, hp: 60, armor: 0,
    cost: 50, gas: 50, time: 28, pop: 1, cap: 0, speed: 168, sight: G(9),
    building: false, flying: false, cliffWalk: true, cargoSize: 1,
    attributes: ['Light', 'Biological'], armorGroup: 'infantry',
    weapons: [{
      id: 'scythe_pistols', name: 'P-38 高斯手枪', damage: 4, attacks: 2, range: G(5), cd: 0.79,
      target: 'ground', upgradeGroup: 'infantry', upgradePerLevel: 1,
    }],
    modelKey: 'reaper', voiceKey: 'reaper',
  },
  sc2_ghost: {
    id: 'sc2_ghost', name: '幽灵', race: 'terran', r: 14, hp: 100, armor: 0, energyMax: 200, energyStart: 75,
    cost: 150, gas: 125, time: 29, pop: 2, cap: 0, speed: 126, sight: G(11),
    building: false, flying: false, cargoSize: 2, needsTechLab: true, prereq: ['sc2_ghost_academy'],
    attributes: ['Biological', 'Psionic'], armorGroup: 'infantry',
    weapons: [{
      id: 'canister_rifle', name: 'C-10 霰弹步枪', damage: 10, attacks: 1, range: G(6), cd: 1.07,
      target: 'both', bonus: {Light: 10}, upgradeGroup: 'infantry', upgradePerLevel: 1,
    }],
    modelKey: 'ghost', voiceKey: 'ghost',
  },
  sc2_hellion: {
    id: 'sc2_hellion', name: '恶火', race: 'terran', r: 20, hp: 90, armor: 0,
    cost: 100, gas: 0, time: 21, pop: 2, cap: 0, speed: 190, sight: G(10),
    building: false, flying: false, cargoSize: 2,
    attributes: ['Light', 'Mechanical'], armorGroup: 'vehicle_ship',
    weapons: [{
      id: 'infernal_flamethrower', name: '地狱火焰喷射器', damage: 8, attacks: 1, range: G(5), cd: 1.79,
      target: 'ground', bonus: {Light: 6}, upgradeGroup: 'vehicle', upgradePerLevel: 1, lineSplashWidth: 22,
    }],
    modelKey: 'hellion', voiceKey: 'hellion',
  },
  sc2_hellbat: {
    id: 'sc2_hellbat', name: '恶蝠（战狼）', race: 'terran', r: 21, hp: 135, armor: 0,
    cost: 100, gas: 0, time: 21, pop: 2, cap: 0, speed: 101, sight: G(10),
    building: false, flying: false, cargoSize: 4, prereq: ['sc2_armory'],
    attributes: ['Biological', 'Mechanical'], armorGroup: 'vehicle_ship',
    weapons: [{
      id: 'napalm_spray', name: '凝固汽油喷射', damage: 18, attacks: 1, range: G(2.2), cd: 1.43,
      target: 'ground', upgradeGroup: 'vehicle', upgradePerLevel: 2, coneSplashAngle: 0.85,
    }],
    modelKey: 'hellbat', voiceKey: 'hellbat',
  },
  sc2_widow_mine: {
    id: 'sc2_widow_mine', name: '寡妇雷', race: 'terran', r: 16, hp: 90, armor: 0,
    cost: 75, gas: 25, time: 21, pop: 2, cap: 0, speed: 126, sight: G(7),
    building: false, flying: false, cargoSize: 2,
    attributes: ['Light', 'Mechanical'], armorGroup: 'vehicle_ship',
    weapons: [], modelKey: 'widow_mine', voiceKey: 'widow_mine',
  },
  sc2_siege_tank: {
    id: 'sc2_siege_tank', name: '攻城坦克', race: 'terran', r: 28, hp: 175, armor: 1,
    cost: 150, gas: 125, time: 32, pop: 3, cap: 0, speed: 101, sight: G(11),
    building: false, flying: false, cargoSize: 4, needsTechLab: true,
    attributes: ['Armored', 'Mechanical'], armorGroup: 'vehicle_ship',
    weapons: [{
      id: '90mm_cannons', name: '90mm 加农炮', damage: 15, attacks: 1, range: G(7), cd: 0.74,
      target: 'ground', bonus: {Armored: 10}, upgradeGroup: 'vehicle', upgradePerLevel: 2,
    }],
    modelKey: 'siege_tank', voiceKey: 'siege_tank',
  },
  sc2_siege_tank_sieged: {
    id: 'sc2_siege_tank_sieged', name: '攻城坦克（攻城模式）', race: 'terran', r: 28, hp: 175, armor: 1,
    cost: 150, gas: 125, time: 32, pop: 3, cap: 0, speed: 0, sight: G(11),
    building: false, flying: false, cargoSize: 8,
    attributes: ['Armored', 'Mechanical'], armorGroup: 'vehicle_ship',
    weapons: [{
      id: 'crucio_shock_cannon', name: '克鲁西奥震击炮', damage: 40, attacks: 1,
      range: G(13), minRange: G(2), cd: 2.14,
      target: 'ground', bonus: {Armored: 30}, upgradeGroup: 'vehicle', upgradePerLevel: 4,
      splash: [{radius: 16, fraction: 1}, {radius: 26, fraction: 0.5}, {radius: 40, fraction: 0.25}],
    }],
    modelKey: 'siege_tank_sieged', voiceKey: 'siege_tank',
  },
  sc2_cyclone: {
    id: 'sc2_cyclone', name: '飓风飞弹车', race: 'terran', r: 24, hp: 120, armor: 1,
    cost: 150, gas: 100, time: 32, pop: 3, cap: 0, speed: 151, sight: G(11),
    building: false, flying: false, cargoSize: 4, needsTechLab: true,
    attributes: ['Armored', 'Mechanical'], armorGroup: 'vehicle_ship',
    weapons: [{
      id: 'typhoon_missile', name: '台风飞弹舱', damage: 18, attacks: 1, range: G(6), cd: 0.71,
      target: 'both', upgradeGroup: 'vehicle', upgradePerLevel: 2,
    }],
    modelKey: 'cyclone', voiceKey: 'cyclone',
  },
  sc2_thor: {
    id: 'sc2_thor', name: '雷神', race: 'terran', r: 32, hp: 400, armor: 1,
    cost: 300, gas: 200, time: 43, pop: 6, cap: 0, speed: 84, sight: G(11),
    building: false, flying: false, cargoSize: 8, needsTechLab: true, prereq: ['sc2_armory'],
    attributes: ['Armored', 'Mechanical', 'Massive'], armorGroup: 'vehicle_ship',
    weapons: [
      {
        id: 'thors_hammer', name: '雷神之锤', damage: 30, attacks: 2, range: G(7), cd: 0.91,
        target: 'ground', upgradeGroup: 'vehicle', upgradePerLevel: 3,
      },
      {
        id: 'javelin_missiles', name: '标枪防空导弹', damage: 6, attacks: 4, range: G(10), cd: 2.14,
        target: 'air', bonus: {Light: 6}, upgradeGroup: 'vehicle', upgradePerLevel: 1,
        splash: [{radius: 18, fraction: 1}],
      },
    ],
    modelKey: 'thor', voiceKey: 'thor',
  },
  sc2_viking_fighter: {
    id: 'sc2_viking_fighter', name: '维京战机（空战）', race: 'terran', r: 24, hp: 135, armor: 0,
    cost: 150, gas: 75, time: 30, pop: 2, cap: 0, speed: 123, sight: G(10),
    building: false, flying: true,
    attributes: ['Armored', 'Mechanical'], armorGroup: 'vehicle_ship',
    weapons: [{
      id: 'lanzer_torpedoes', name: '兰泽尔飞弹', damage: 10, attacks: 2, range: G(9), cd: 1.43,
      target: 'air', bonus: {Armored: 4}, upgradeGroup: 'ship', upgradePerLevel: 1,
    }],
    modelKey: 'viking_fighter', voiceKey: 'viking',
  },
  sc2_viking_assault: {
    id: 'sc2_viking_assault', name: '维京战机（突击）', race: 'terran', r: 24, hp: 135, armor: 0,
    cost: 150, gas: 75, time: 30, pop: 2, cap: 0, speed: 101, sight: G(10),
    building: false, flying: false, cargoSize: 2,
    attributes: ['Armored', 'Mechanical'], armorGroup: 'vehicle_ship',
    weapons: [{
      id: 'twin_gatling', name: '双联加特林机炮', damage: 12, attacks: 1, range: G(6), cd: 0.71,
      target: 'ground', bonus: {Mechanical: 8}, upgradeGroup: 'ship', upgradePerLevel: 1,
    }],
    modelKey: 'viking_assault', voiceKey: 'viking',
  },
  sc2_medivac: {
    id: 'sc2_medivac', name: '医疗运输机', race: 'terran', r: 24, hp: 150, armor: 1, energyMax: 200, energyStart: 50,
    cost: 100, gas: 100, time: 30, pop: 2, cap: 0, speed: 112, sight: G(11),
    building: false, flying: true, cargoCap: 8,
    attributes: ['Armored', 'Mechanical'], armorGroup: 'vehicle_ship',
    weapons: [], modelKey: 'medivac', voiceKey: 'medivac',
  },
  sc2_liberator: {
    id: 'sc2_liberator', name: '解放者（巡航）', race: 'terran', r: 24, hp: 180, armor: 0,
    cost: 150, gas: 125, time: 43, pop: 3, cap: 0, speed: 151, sight: G(10),
    building: false, flying: true,
    attributes: ['Armored', 'Mechanical'], armorGroup: 'vehicle_ship',
    weapons: [{
      id: 'lexington_rockets', name: '列克星敦飞弹', damage: 5, attacks: 2, range: G(5), cd: 1.29,
      target: 'air', upgradeGroup: 'ship', upgradePerLevel: 1, splash: [{radius: 24, fraction: 1}],
    }],
    modelKey: 'liberator', voiceKey: 'liberator',
  },
  sc2_liberator_ag: {
    id: 'sc2_liberator_ag', name: '解放者（防卫模式）', race: 'terran', r: 24, hp: 180, armor: 0,
    cost: 150, gas: 125, time: 43, pop: 3, cap: 0, speed: 0, sight: G(13),
    building: false, flying: true,
    attributes: ['Armored', 'Mechanical'], armorGroup: 'vehicle_ship',
    weapons: [{
      id: 'concord_cannon', name: '康科德重炮', damage: 75, attacks: 1, range: G(12), cd: 1.14,
      target: 'ground', upgradeGroup: 'ship', upgradePerLevel: 5,
    }],
    modelKey: 'liberator_ag', voiceKey: 'liberator',
  },
  sc2_raven: {
    id: 'sc2_raven', name: '渡鸦', race: 'terran', r: 20, hp: 140, armor: 1, energyMax: 200, energyStart: 50,
    cost: 100, gas: 150, time: 43, pop: 2, cap: 0, speed: 132, sight: G(11),
    building: false, flying: true, detector: true, needsTechLab: true,
    attributes: ['Light', 'Mechanical'], armorGroup: 'vehicle_ship',
    weapons: [], modelKey: 'raven', voiceKey: 'raven',
  },
  sc2_auto_turret: {
    id: 'sc2_auto_turret', name: '自动机炮台', race: 'terran', r: 24, hp: 150, armor: 1,
    cost: 0, gas: 0, time: 1, pop: 0, cap: 0, speed: 0, sight: G(7),
    building: true, flying: false,
    attributes: ['Armored', 'Mechanical', 'Structure'], armorGroup: 'building',
    weapons: [{
      id: 'auto_turret_gun', name: '12mm 高射机炮', damage: 18, attacks: 1, range: G(6), cd: 0.57,
      target: 'both', upgradeGroup: 'none',
    }],
    modelKey: 'auto_turret', voiceKey: 'auto_turret',
  },
  sc2_banshee: {
    id: 'sc2_banshee', name: '女妖轰炸机', race: 'terran', r: 24, hp: 140, armor: 0, energyMax: 200, energyStart: 50,
    cost: 150, gas: 100, time: 43, pop: 3, cap: 0, speed: 123, sight: G(10),
    building: false, flying: true, needsTechLab: true,
    attributes: ['Light', 'Mechanical'], armorGroup: 'vehicle_ship',
    weapons: [{
      id: 'backlash_rockets', name: '逆火火箭弹', damage: 12, attacks: 2, range: G(6), cd: 0.89,
      target: 'ground', upgradeGroup: 'ship', upgradePerLevel: 1,
    }],
    modelKey: 'banshee', voiceKey: 'banshee',
  },
  sc2_battlecruiser: {
    id: 'sc2_battlecruiser', name: '战列巡航舰', race: 'terran', r: 40, hp: 550, armor: 3,
    cost: 400, gas: 300, time: 64, pop: 6, cap: 0, speed: 84, sight: G(12),
    building: false, flying: true, needsTechLab: true, prereq: ['sc2_fusion_core'],
    attributes: ['Armored', 'Mechanical', 'Massive'], armorGroup: 'vehicle_ship',
    weapons: [
      {
        id: 'ats_laser', name: '对地激光炮组', damage: 8, attacks: 1, range: G(6), cd: 0.16,
        target: 'ground', upgradeGroup: 'ship', upgradePerLevel: 1, fireWhileMoving: true,
      },
      {
        id: 'ata_laser', name: '防空激光炮组', damage: 5, attacks: 1, range: G(6), cd: 0.16,
        target: 'air', upgradeGroup: 'ship', upgradePerLevel: 1, fireWhileMoving: true,
      },
    ],
    modelKey: 'battlecruiser', voiceKey: 'battlecruiser',
  },

  // --- Terran Structures ---
  sc2_command_center: {
    id: 'sc2_command_center', name: '指挥中心', race: 'terran', r: 80, hp: 1500, armor: 1,
    cost: 400, gas: 0, time: 71, pop: 0, cap: 15, speed: 0, sight: G(11),
    building: true, flying: false, canLift: true,
    attributes: ['Armored', 'Mechanical', 'Structure'], armorGroup: 'building',
    weapons: [], modelKey: 'command_center',
  },
  sc2_orbital_command: {
    id: 'sc2_orbital_command', name: '星轨指挥总部', race: 'terran', r: 80, hp: 1500, armor: 1,
    energyMax: 200, energyStart: 50,
    cost: 150, gas: 0, time: 25, pop: 0, cap: 15, speed: 0, sight: G(11),
    building: true, flying: false, canLift: true, prereq: ['sc2_barracks'],
    attributes: ['Armored', 'Mechanical', 'Structure'], armorGroup: 'building',
    weapons: [], modelKey: 'orbital_command',
  },
  sc2_planetary_fortress: {
    id: 'sc2_planetary_fortress', name: '行星要塞', race: 'terran', r: 80, hp: 1500, armor: 3,
    cost: 150, gas: 150, time: 36, pop: 0, cap: 15, speed: 0, sight: G(11),
    building: true, flying: false, prereq: ['sc2_engineering_bay'],
    attributes: ['Armored', 'Mechanical', 'Structure'], armorGroup: 'building',
    weapons: [{
      id: 'ibiks_cannon', name: '双联伊比克斯重炮', damage: 40, attacks: 1, range: G(6), cd: 1.43,
      target: 'ground', upgradeGroup: 'none',
      splash: [{radius: 20, fraction: 1}, {radius: 34, fraction: 0.5}],
    }],
    modelKey: 'planetary_fortress',
  },
  sc2_supply_depot: {
    id: 'sc2_supply_depot', name: '补给站', race: 'terran', r: 38, hp: 400, armor: 1,
    cost: 100, gas: 0, time: 21, pop: 0, cap: 8, speed: 0, sight: G(9),
    building: true, flying: false,
    attributes: ['Armored', 'Mechanical', 'Structure'], armorGroup: 'building',
    weapons: [], modelKey: 'supply_depot',
  },
  sc2_supply_depot_lowered: {
    id: 'sc2_supply_depot_lowered', name: '补给站（降下）', race: 'terran', r: 38, hp: 400, armor: 1,
    cost: 100, gas: 0, time: 21, pop: 0, cap: 8, speed: 0, sight: G(9),
    building: true, flying: false,
    attributes: ['Armored', 'Mechanical', 'Structure'], armorGroup: 'building',
    weapons: [], modelKey: 'supply_depot_lowered',
  },
  sc2_refinery: {
    id: 'sc2_refinery', name: '瓦斯精炼厂', race: 'terran', r: 46, hp: 500, armor: 1,
    cost: 75, gas: 0, time: 21, pop: 0, cap: 0, speed: 0, sight: G(9),
    building: true, flying: false,
    attributes: ['Armored', 'Mechanical', 'Structure'], armorGroup: 'building',
    weapons: [], modelKey: 'refinery',
  },
  sc2_barracks: {
    id: 'sc2_barracks', name: '兵营', race: 'terran', r: 54, hp: 1000, armor: 1,
    cost: 150, gas: 0, time: 46, pop: 0, cap: 0, speed: 0, sight: G(9),
    building: true, flying: false, canLift: true, canHaveAddon: true, prereq: ['sc2_supply_depot'],
    attributes: ['Armored', 'Mechanical', 'Structure'], armorGroup: 'building',
    weapons: [], modelKey: 'barracks',
  },
  sc2_engineering_bay: {
    id: 'sc2_engineering_bay', name: '工程站', race: 'terran', r: 44, hp: 850, armor: 1,
    cost: 125, gas: 0, time: 25, pop: 0, cap: 0, speed: 0, sight: G(9),
    building: true, flying: false, prereq: ['sc2_command_center'],
    attributes: ['Armored', 'Mechanical', 'Structure'], armorGroup: 'building',
    weapons: [], modelKey: 'engineering_bay',
  },
  sc2_bunker: {
    id: 'sc2_bunker', name: '地堡', race: 'terran', r: 40, hp: 400, armor: 1,
    cost: 100, gas: 0, time: 29, pop: 0, cap: 0, speed: 0, sight: G(10),
    building: true, flying: false, cargoCap: 4, prereq: ['sc2_barracks'],
    attributes: ['Armored', 'Mechanical', 'Structure'], armorGroup: 'building',
    weapons: [], modelKey: 'bunker',
  },
  sc2_missile_turret: {
    id: 'sc2_missile_turret', name: '防空导弹塔', race: 'terran', r: 28, hp: 250, armor: 0,
    cost: 100, gas: 0, time: 18, pop: 0, cap: 0, speed: 0, sight: G(11),
    building: true, flying: false, detector: true, prereq: ['sc2_engineering_bay'],
    attributes: ['Armored', 'Mechanical', 'Structure'], armorGroup: 'building',
    weapons: [{
      id: 'longbolt_missile', name: '长弩防空导弹', damage: 12, attacks: 2, range: G(7), cd: 0.61,
      target: 'air', upgradeGroup: 'none',
    }],
    modelKey: 'missile_turret',
  },
  sc2_sensor_tower: {
    id: 'sc2_sensor_tower', name: '感应塔', race: 'terran', r: 26, hp: 200, armor: 0,
    cost: 125, gas: 100, time: 18, pop: 0, cap: 0, speed: 0, sight: G(24),
    building: true, flying: false, prereq: ['sc2_engineering_bay'],
    attributes: ['Armored', 'Mechanical', 'Structure'], armorGroup: 'building',
    weapons: [], modelKey: 'sensor_tower',
  },
  sc2_ghost_academy: {
    id: 'sc2_ghost_academy', name: '幽灵军校', race: 'terran', r: 46, hp: 1250, armor: 1,
    cost: 150, gas: 50, time: 29, pop: 0, cap: 0, speed: 0, sight: G(9),
    building: true, flying: false, prereq: ['sc2_barracks'],
    attributes: ['Armored', 'Mechanical', 'Structure'], armorGroup: 'building',
    weapons: [], modelKey: 'ghost_academy',
  },
  sc2_factory: {
    id: 'sc2_factory', name: '重工厂', race: 'terran', r: 52, hp: 1250, armor: 1,
    cost: 150, gas: 100, time: 43, pop: 0, cap: 0, speed: 0, sight: G(9),
    building: true, flying: false, canLift: true, canHaveAddon: true, prereq: ['sc2_barracks'],
    attributes: ['Armored', 'Mechanical', 'Structure'], armorGroup: 'building',
    weapons: [], modelKey: 'factory',
  },
  sc2_armory: {
    id: 'sc2_armory', name: '军械库', race: 'terran', r: 44, hp: 750, armor: 1,
    cost: 150, gas: 100, time: 46, pop: 0, cap: 0, speed: 0, sight: G(9),
    building: true, flying: false, prereq: ['sc2_factory'],
    attributes: ['Armored', 'Mechanical', 'Structure'], armorGroup: 'building',
    weapons: [], modelKey: 'armory',
  },
  sc2_starport: {
    id: 'sc2_starport', name: '星港', race: 'terran', r: 52, hp: 1300, armor: 1,
    cost: 150, gas: 100, time: 36, pop: 0, cap: 0, speed: 0, sight: G(9),
    building: true, flying: false, canLift: true, canHaveAddon: true, prereq: ['sc2_factory'],
    attributes: ['Armored', 'Mechanical', 'Structure'], armorGroup: 'building',
    weapons: [], modelKey: 'starport',
  },
  sc2_fusion_core: {
    id: 'sc2_fusion_core', name: '聚变核心', race: 'terran', r: 46, hp: 750, armor: 1,
    cost: 150, gas: 150, time: 46, pop: 0, cap: 0, speed: 0, sight: G(9),
    building: true, flying: false, prereq: ['sc2_starport'],
    attributes: ['Armored', 'Mechanical', 'Structure'], armorGroup: 'building',
    weapons: [], modelKey: 'fusion_core',
  },
  sc2_tech_lab: {
    id: 'sc2_tech_lab', name: '科技实验室', race: 'terran', r: 30, hp: 400, armor: 1,
    cost: 50, gas: 25, time: 18, pop: 0, cap: 0, speed: 0, sight: G(9),
    building: true, flying: false, isAddon: true,
    attributes: ['Armored', 'Mechanical', 'Structure'], armorGroup: 'building',
    weapons: [], modelKey: 'tech_lab',
  },
  sc2_reactor: {
    id: 'sc2_reactor', name: '反应炉', race: 'terran', r: 30, hp: 400, armor: 1,
    cost: 50, gas: 50, time: 36, pop: 0, cap: 0, speed: 0, sight: G(9),
    building: true, flying: false, isAddon: true,
    attributes: ['Armored', 'Mechanical', 'Structure'], armorGroup: 'building',
    weapons: [], modelKey: 'reactor',
  },

  // --- Zerg Units, Morphs & Summons ---
  sc2_larva: xmlUnitSpec('sc2_larva', 'Larva', '幼虫', 'zerg', {r: 10, cost: 0, gas: 0, pop: 0}),
  sc2_egg: xmlUnitSpec('sc2_egg', 'Egg', '虫茧', 'zerg', {r: 16, cost: 0, gas: 0, pop: 0, speed: 0}),
  sc2_drone: xmlUnitSpec('sc2_drone', 'Drone', '工蜂', 'zerg', {r: 13}),
  sc2_overlord: xmlUnitSpec('sc2_overlord', 'Overlord', '王虫', 'zerg', {cargoCap: 8}),
  sc2_overseer: xmlUnitSpec('sc2_overseer', 'Overseer', '眼虫（监察王虫）', 'zerg', {
    cost: 50, gas: 50, detector: true, prereq: ['sc2_lair'],
  }),
  sc2_zergling: xmlUnitSpec('sc2_zergling', 'Zergling', '跳虫', 'zerg', {
    cost: 50, pop: 0.5, prereq: ['sc2_spawning_pool'],
  }),
  sc2_baneling: xmlUnitSpec('sc2_baneling', 'Baneling', '毒爆虫', 'zerg', {
    cost: 25, gas: 25, pop: 0.5, prereq: ['sc2_baneling_nest'],
  }),
  sc2_queen: xmlUnitSpec('sc2_queen', 'Queen', '虫后', 'zerg', {prereq: ['sc2_spawning_pool']}),
  sc2_roach: xmlUnitSpec('sc2_roach', 'Roach', '蟑螂', 'zerg', {prereq: ['sc2_roach_warren']}),
  sc2_ravager: xmlUnitSpec('sc2_ravager', 'Ravager', '破坏者（火蟑螂）', 'zerg', {
    cost: 25, gas: 75, prereq: ['sc2_roach_warren'],
  }),
  sc2_hydralisk: xmlUnitSpec('sc2_hydralisk', 'Hydralisk', '刺蛇', 'zerg', {prereq: ['sc2_hydralisk_den']}),
  sc2_lurker: xmlUnitSpec('sc2_lurker', 'LurkerMP', '潜伏者', 'zerg', {
    cost: 50, gas: 100, prereq: ['sc2_lurker_den'],
  }),
  sc2_lurker_burrowed: xmlUnitSpec('sc2_lurker_burrowed', 'LurkerMPBurrowed', '潜伏者（潜地）', 'zerg', {
    cost: 50, gas: 100, speed: 0, voiceKey: 'lurker',
  }),
  sc2_mutalisk: xmlUnitSpec('sc2_mutalisk', 'Mutalisk', '异龙（飞龙）', 'zerg', {prereq: ['sc2_spire']}),
  sc2_corruptor: xmlUnitSpec('sc2_corruptor', 'Corruptor', '腐化者', 'zerg', {prereq: ['sc2_spire']}),
  sc2_brood_lord: xmlUnitSpec('sc2_brood_lord', 'BroodLord', '巢虫领主', 'zerg', {
    cost: 150, gas: 150, prereq: ['sc2_greater_spire'],
  }),
  sc2_broodling: xmlUnitSpec('sc2_broodling', 'Broodling', '巢虫', 'zerg', {cost: 0, gas: 0, pop: 0}),
  sc2_swarm_host: xmlUnitSpec('sc2_swarm_host', 'SwarmHostMP', '百生兽（宿体）', 'zerg', {prereq: ['sc2_infestation_pit']}),
  sc2_locust: xmlUnitSpec('sc2_locust', 'LocustMP', '蝗虫', 'zerg', {cost: 0, gas: 0, pop: 0}),
  sc2_infestor: xmlUnitSpec('sc2_infestor', 'Infestor', '感染虫', 'zerg', {prereq: ['sc2_infestation_pit']}),
  sc2_viper: xmlUnitSpec('sc2_viper', 'Viper', '飞蛇', 'zerg', {prereq: ['sc2_hive']}),
  sc2_ultralisk: xmlUnitSpec('sc2_ultralisk', 'Ultralisk', '雷兽', 'zerg', {prereq: ['sc2_ultralisk_cavern']}),

  // --- Zerg Structures (incremental placement/morph costs excluding the 50m consumed Drone) ---
  sc2_hatchery: xmlUnitSpec('sc2_hatchery', 'Hatchery', '孵化场', 'zerg', {r: 76, cost: 300, gas: 0, building: true}),
  sc2_lair: xmlUnitSpec('sc2_lair', 'Lair', '虫穴', 'zerg', {
    r: 76, cost: 150, gas: 100, time: 57, building: true, prereq: ['sc2_spawning_pool'],
  }),
  sc2_hive: xmlUnitSpec('sc2_hive', 'Hive', '虫巢', 'zerg', {
    r: 76, cost: 200, gas: 150, time: 71, building: true, prereq: ['sc2_infestation_pit'],
  }),
  sc2_extractor: xmlUnitSpec('sc2_extractor', 'Extractor', '萃取场', 'zerg', {r: 46, cost: 25, gas: 0, building: true}),
  sc2_spawning_pool: xmlUnitSpec('sc2_spawning_pool', 'SpawningPool', '分裂池（血池）', 'zerg', {
    r: 48, cost: 200, gas: 0, building: true, prereq: ['sc2_hatchery'],
  }),
  sc2_evolution_chamber: xmlUnitSpec('sc2_evolution_chamber', 'EvolutionChamber', '进化腔', 'zerg', {
    r: 44, cost: 75, gas: 0, building: true, prereq: ['sc2_hatchery'],
  }),
  sc2_roach_warren: xmlUnitSpec('sc2_roach_warren', 'RoachWarren', '蟑螂巢', 'zerg', {
    r: 46, cost: 150, gas: 0, building: true, prereq: ['sc2_spawning_pool'],
  }),
  sc2_baneling_nest: xmlUnitSpec('sc2_baneling_nest', 'BanelingNest', '毒爆虫巢', 'zerg', {
    r: 46, cost: 100, gas: 50, building: true, prereq: ['sc2_spawning_pool'],
  }),
  sc2_spine_crawler: xmlUnitSpec('sc2_spine_crawler', 'SpineCrawler', '脊针爬虫', 'zerg', {
    r: 28, cost: 100, gas: 0, building: true, prereq: ['sc2_spawning_pool'],
  }),
  sc2_spore_crawler: xmlUnitSpec('sc2_spore_crawler', 'SporeCrawler', '孢子爬虫', 'zerg', {
    r: 28, cost: 75, gas: 0, building: true, detector: true, prereq: ['sc2_spawning_pool'],
  }),
  sc2_hydralisk_den: xmlUnitSpec('sc2_hydralisk_den', 'HydraliskDen', '刺蛇洞穴', 'zerg', {
    r: 46, cost: 100, gas: 100, building: true, prereq: ['sc2_lair'],
  }),
  sc2_lurker_den: xmlUnitSpec('sc2_lurker_den', 'LurkerDenMP', '潜伏者洞穴', 'zerg', {
    r: 46, cost: 100, gas: 150, time: 57, building: true, prereq: ['sc2_hydralisk_den'],
  }),
  sc2_spire: xmlUnitSpec('sc2_spire', 'Spire', '尖塔', 'zerg', {
    r: 36, cost: 200, gas: 200, building: true, prereq: ['sc2_lair'],
  }),
  sc2_greater_spire: xmlUnitSpec('sc2_greater_spire', 'GreaterSpire', '巨型尖塔', 'zerg', {
    r: 36, cost: 100, gas: 150, time: 71, building: true, prereq: ['sc2_hive'],
  }),
  sc2_infestation_pit: xmlUnitSpec('sc2_infestation_pit', 'InfestationPit', '感染深渊', 'zerg', {
    r: 46, cost: 100, gas: 100, building: true, prereq: ['sc2_lair'],
  }),
  sc2_nydus_network: xmlUnitSpec('sc2_nydus_network', 'NydusNetwork', '坑道网络', 'zerg', {
    r: 46, cost: 150, gas: 150, building: true, cargoCap: 16, prereq: ['sc2_lair'],
  }),
  sc2_ultralisk_cavern: xmlUnitSpec('sc2_ultralisk_cavern', 'UltraliskCavern', '雷兽窟', 'zerg', {
    r: 48, cost: 150, gas: 200, building: true, prereq: ['sc2_hive'],
  }),
  sc2_creep_tumor: xmlUnitSpec('sc2_creep_tumor', 'CreepTumorBurrowed', '菌毯肿瘤', 'zerg', {
    r: 20, cost: 0, gas: 0, time: 15, sight: G(11), building: true, permanentCloak: true,
  }),

  // --- Protoss Units, Morphs & Summons ---
  sc2_probe: xmlUnitSpec('sc2_probe', 'Probe', '探机', 'protoss', {r: 13}),
  sc2_zealot: xmlUnitSpec('sc2_zealot', 'Zealot', '狂热者', 'protoss'),
  sc2_stalker: xmlUnitSpec('sc2_stalker', 'Stalker', '追猎者', 'protoss', {prereq: ['sc2_cybernetics_core']}),
  sc2_sentry: xmlUnitSpec('sc2_sentry', 'Sentry', '哨兵', 'protoss', {prereq: ['sc2_cybernetics_core']}),
  sc2_adept: xmlUnitSpec('sc2_adept', 'Adept', '使徒', 'protoss', {prereq: ['sc2_cybernetics_core']}),
  sc2_high_templar: xmlUnitSpec('sc2_high_templar', 'HighTemplar', '高阶圣堂武士', 'protoss', {
    prereq: ['sc2_templar_archive'],
  }),
  sc2_dark_templar: xmlUnitSpec('sc2_dark_templar', 'DarkTemplar', '黑暗圣堂武士', 'protoss', {
    permanentCloak: true, prereq: ['sc2_dark_shrine'],
  }),
  sc2_archon: xmlUnitSpec('sc2_archon', 'Archon', '执政官', 'protoss', {cost: 0, gas: 0}),
  sc2_observer: xmlUnitSpec('sc2_observer', 'Observer', '观察者（叮当）', 'protoss', {
    detector: true, permanentCloak: true,
  }),
  sc2_warp_prism: xmlUnitSpec('sc2_warp_prism', 'WarpPrism', '折跃棱镜', 'protoss', {cargoCap: 8}),
  sc2_warp_prism_phasing: xmlUnitSpec('sc2_warp_prism_phasing', 'WarpPrismPhasing', '折跃棱镜（相位模式）', 'protoss', {
    cargoCap: 8, speed: 0, flying: true, voiceKey: 'warp_prism',
  }),
  sc2_immortal: xmlUnitSpec('sc2_immortal', 'Immortal', '不朽者', 'protoss'),
  sc2_colossus: xmlUnitSpec('sc2_colossus', 'Colossus', '巨像', 'protoss', {
    cliffWalk: true, prereq: ['sc2_robotics_bay'],
  }),
  sc2_disruptor: xmlUnitSpec('sc2_disruptor', 'Disruptor', '裂光球', 'protoss', {prereq: ['sc2_robotics_bay']}),
  sc2_phoenix: xmlUnitSpec('sc2_phoenix', 'Phoenix', '凤凰战机', 'protoss'),
  sc2_void_ray: xmlUnitSpec('sc2_void_ray', 'VoidRay', '虚空辉光舰', 'protoss'),
  sc2_oracle: xmlUnitSpec('sc2_oracle', 'Oracle', '先知', 'protoss'),
  sc2_tempest: xmlUnitSpec('sc2_tempest', 'Tempest', '风暴战舰', 'protoss', {prereq: ['sc2_fleet_beacon']}),
  sc2_carrier: xmlUnitSpec('sc2_carrier', 'Carrier', '航母', 'protoss', {prereq: ['sc2_fleet_beacon']}),
  sc2_interceptor: xmlUnitSpec('sc2_interceptor', 'Interceptor', '拦截机', 'protoss', {r: 9, cost: 0, gas: 0, pop: 0}),
  sc2_mothership: xmlUnitSpec('sc2_mothership', 'Mothership', '母舰', 'protoss', {prereq: ['sc2_fleet_beacon']}),

  // --- Protoss Structures ---
  sc2_nexus: xmlUnitSpec('sc2_nexus', 'Nexus', '星灵枢纽', 'protoss', {r: 76, building: true}),
  sc2_pylon: xmlUnitSpec('sc2_pylon', 'Pylon', '水晶塔', 'protoss', {r: 34, building: true}),
  sc2_assimilator: xmlUnitSpec('sc2_assimilator', 'Assimilator', '同化炉', 'protoss', {r: 46, building: true}),
  sc2_gateway: xmlUnitSpec('sc2_gateway', 'Gateway', '传送门', 'protoss', {
    r: 52, building: true, prereq: ['sc2_pylon'],
  }),
  sc2_warpgate: xmlUnitSpec('sc2_warpgate', 'WarpGate', '折跃门', 'protoss', {
    r: 52, building: true, prereq: ['sc2_cybernetics_core'],
  }),
  sc2_forge: xmlUnitSpec('sc2_forge', 'Forge', '锻炉', 'protoss', {
    r: 46, building: true, prereq: ['sc2_pylon'],
  }),
  sc2_photon_cannon: xmlUnitSpec('sc2_photon_cannon', 'PhotonCannon', '光子加农炮', 'protoss', {
    r: 32, building: true, detector: true, prereq: ['sc2_forge'],
  }),
  sc2_cybernetics_core: xmlUnitSpec('sc2_cybernetics_core', 'CyberneticsCore', '控制核心', 'protoss', {
    r: 46, building: true, prereq: ['sc2_gateway'],
  }),
  sc2_twilight_council: xmlUnitSpec('sc2_twilight_council', 'TwilightCouncil', '暮光议会', 'protoss', {
    r: 46, building: true, prereq: ['sc2_cybernetics_core'],
  }),
  sc2_templar_archive: xmlUnitSpec('sc2_templar_archive', 'TemplarArchive', '圣堂武士文献馆', 'protoss', {
    r: 46, building: true, prereq: ['sc2_twilight_council'],
  }),
  sc2_dark_shrine: xmlUnitSpec('sc2_dark_shrine', 'DarkShrine', '黑暗圣堂神殿', 'protoss', {
    r: 44, building: true, prereq: ['sc2_twilight_council'],
  }),
  sc2_robotics_facility: xmlUnitSpec('sc2_robotics_facility', 'RoboticsFacility', '机械台', 'protoss', {
    r: 48, building: true, prereq: ['sc2_cybernetics_core'],
  }),
  sc2_robotics_bay: xmlUnitSpec('sc2_robotics_bay', 'RoboticsBay', '机械研究所', 'protoss', {
    r: 48, building: true, prereq: ['sc2_robotics_facility'],
  }),
  sc2_stargate: xmlUnitSpec('sc2_stargate', 'Stargate', '星门', 'protoss', {
    r: 52, building: true, prereq: ['sc2_cybernetics_core'],
  }),
  sc2_fleet_beacon: xmlUnitSpec('sc2_fleet_beacon', 'FleetBeacon', '舰队航标', 'protoss', {
    r: 46, building: true, prereq: ['sc2_stargate'],
  }),

  // --- Neutral Resources ---
  sc2_mineral: {
    id: 'sc2_mineral', name: '晶矿簇', r: 20, hp: 1800, armor: 10,
    cost: 0, gas: 0, time: 0, pop: 0, cap: 0, speed: 0, sight: 0,
    building: true, flying: false,
    attributes: ['Structure'], armorGroup: 'none',
    weapons: [], modelKey: 'mineral_field',
  },
  sc2_geyser: {
    id: 'sc2_geyser', name: '高能瓦斯泉', r: 44, hp: 2250, armor: 10,
    cost: 0, gas: 0, time: 0, pop: 0, cap: 0, speed: 0, sight: 0,
    building: true, flying: false,
    attributes: ['Structure'], armorGroup: 'none',
    weapons: [], modelKey: 'vespene_geyser',
  },
  ...SC2_CAMPAIGN_STATS,
  ...WC3_UNIT_SPECS, ...SC_HERO_ALL_SPECS,
}

// --- Upgrades ---

export interface Sc2UpgradeSpec {
  readonly id: string
  readonly name: string
  readonly description?: string
  readonly icon: string
  readonly key: string
  readonly cost: number
  readonly gas: number
  readonly time: number
  readonly prereqBuilding?: Sc2TerranKind
  readonly requires?: readonly string[]
  readonly prereqUpgrade?: string
  readonly customOnly?: boolean
}

export const MIRROR_ARMOR_CHANCE = 0.2

export const SC2_UPGRADES: Record<string, Sc2UpgradeSpec> = {
  Burrow: {id:'Burrow',name:'遁地',icon:'burrow_down',key:'B',cost:100,gas:100,time:100 / SC2_FASTER},
  march: {id:'march',name:'不息行军',description:'荒芜之外也可脱战恢复生命并提升移动速度',icon:'AUau',key:'G',cost:125,gas:50,time:30},
  insight: {id:'insight',name:'奥术研习',description:'提高部队法力恢复',icon:'AHab',key:'G',cost:125,gas:50,time:30},
  devotion: {id:'devotion',name:'氏族战歌',description:'提升全军恢复速度',icon:'AOae',key:'G',cost:125,gas:50,time:30},
  moon_blessing: {id:'moon_blessing',name:'月神祝福',description:'提高部队脱战治疗',icon:'AEar',key:'G',cost:125,gas:50,time:30},
  // Terran
  stimpack: {id: 'stimpack', name: '兴奋剂', icon: 'stimpack', key: 'Q', cost: 100, gas: 100, time: 100},
  combat_shield: {id: 'combat_shield', name: '战斗护盾（枪兵+10生命）', icon: 'combat_shield', key: 'W', cost: 100, gas: 100, time: 79},
  concussive_shells: {id: 'concussive_shells', name: '震撼弹（劫掠者减速）', icon: 'concussive_shells', key: 'E', cost: 50, gas: 50, time: 43},
  reaper_flight: {
    id: 'reaper_flight', name: '飞羽系统', icon: 'reaper', key: 'N',
    description: '需要星港。现有及新训练的死神永久升空，保留双枪对地和 KD8，下翼自动展开浮游炮对空。',
    cost: 100, gas: 100, time: 60, prereqBuilding: 'sc2_starport', customOnly: true,
  },
  marauder_mirror_armor: {
    id: 'marauder_mirror_armor', name: '镜面装甲', icon: 'marauder_mirror_armor', key: 'M',
    description: `砧式铁卫专属，需要军械库。每发敌方远程直接普攻有 ${MIRROR_ARMOR_CHANCE * 100}% 概率被完全吸收，不反弹。近战、范围、持续、技能与自伤除外。`,
    cost: 100, gas: 100, time: 60, prereqBuilding: 'sc2_armory', customOnly: true,
  },
  infernal_preigniter: {id: 'infernal_preigniter', name: '地狱预燃器（蓝火+轻甲伤害）', icon: 'infernal_preigniter', key: 'Q', cost: 100, gas: 100, time: 79},
  cloaking_field: {id: 'cloaking_field', name: '隐形力场（女妖隐形）', icon: 'cloak', key: 'Q', cost: 100, gas: 100, time: 79},
  personal_cloaking: {id: 'personal_cloaking', name: '单兵隐形（幽灵隐形）', icon: 'cloak', key: 'Q', cost: 150, gas: 150, time: 86},
  weapon_refit: {id: 'weapon_refit', name: '武器改装（大和炮）', icon: 'weapon_refit', key: 'Q', cost: 150, gas: 150, time: 43},
  hisec_autotracking: {id: 'hisec_autotracking', name: '高频自动追踪（炮台射程+1）', icon: 'hisec_autotracking', key: 'E', cost: 100, gas: 100, time: 57},
  building_armor: {id: 'building_armor', name: '新钢装甲（建筑护甲+2）', icon: 'building_armor', key: 'R', cost: 150, gas: 150, time: 100},
  infantry_weapons_1: {id: 'infantry_weapons_1', name: '步兵武器 Lv.1', icon: 'infantry_weapons_1', key: 'Q', cost: 100, gas: 100, time: 114},
  infantry_weapons_2: {id: 'infantry_weapons_2', name: '步兵武器 Lv.2', icon: 'infantry_weapons_2', key: 'Q', cost: 175, gas: 175, time: 136, prereqBuilding: 'sc2_armory', prereqUpgrade: 'infantry_weapons_1'},
  infantry_weapons_3: {id: 'infantry_weapons_3', name: '步兵武器 Lv.3', icon: 'infantry_weapons_3', key: 'Q', cost: 250, gas: 250, time: 157, prereqBuilding: 'sc2_armory', prereqUpgrade: 'infantry_weapons_2'},
  infantry_armor_1: {id: 'infantry_armor_1', name: '步兵护甲 Lv.1', icon: 'infantry_armor_1', key: 'W', cost: 100, gas: 100, time: 114},
  infantry_armor_2: {id: 'infantry_armor_2', name: '步兵护甲 Lv.2', icon: 'infantry_armor_2', key: 'W', cost: 175, gas: 175, time: 136, prereqBuilding: 'sc2_armory', prereqUpgrade: 'infantry_armor_1'},
  infantry_armor_3: {id: 'infantry_armor_3', name: '步兵护甲 Lv.3', icon: 'infantry_armor_3', key: 'W', cost: 250, gas: 250, time: 157, prereqBuilding: 'sc2_armory', prereqUpgrade: 'infantry_armor_2'},
  vehicle_weapons_1: {id: 'vehicle_weapons_1', name: '战车武器 Lv.1', icon: 'vehicle_weapons_1', key: 'Q', cost: 100, gas: 100, time: 114},
  vehicle_weapons_2: {id: 'vehicle_weapons_2', name: '战车武器 Lv.2', icon: 'vehicle_weapons_2', key: 'Q', cost: 175, gas: 175, time: 136, prereqUpgrade: 'vehicle_weapons_1'},
  vehicle_weapons_3: {id: 'vehicle_weapons_3', name: '战车武器 Lv.3', icon: 'vehicle_weapons_3', key: 'Q', cost: 250, gas: 250, time: 157, prereqUpgrade: 'vehicle_weapons_2'},
  vehicle_plating_1: {id: 'vehicle_plating_1', name: '战车与舰船装甲 Lv.1', icon: 'vehicle_plating_1', key: 'W', cost: 100, gas: 100, time: 114},
  vehicle_plating_2: {id: 'vehicle_plating_2', name: '战车与舰船装甲 Lv.2', icon: 'vehicle_plating_2', key: 'W', cost: 175, gas: 175, time: 136, prereqUpgrade: 'vehicle_plating_1'},
  vehicle_plating_3: {id: 'vehicle_plating_3', name: '战车与舰船装甲 Lv.3', icon: 'vehicle_plating_3', key: 'W', cost: 250, gas: 250, time: 157, prereqUpgrade: 'vehicle_plating_2'},
  ship_weapons_1: {id: 'ship_weapons_1', name: '星舰武器 Lv.1', icon: 'ship_weapons_1', key: 'E', cost: 100, gas: 100, time: 114},
  ship_weapons_2: {id: 'ship_weapons_2', name: '星舰武器 Lv.2', icon: 'ship_weapons_2', key: 'E', cost: 175, gas: 175, time: 136, prereqUpgrade: 'ship_weapons_1'},
  ship_weapons_3: {id: 'ship_weapons_3', name: '星舰武器 Lv.3', icon: 'ship_weapons_3', key: 'E', cost: 250, gas: 250, time: 157, prereqUpgrade: 'ship_weapons_2'},

  // Zerg
  metabolic_boost: {id: 'metabolic_boost', name: '代谢加速（跳虫移速）', icon: 'metabolic_boost', key: 'Q', cost: 100, gas: 100, time: 79},
  adrenal_glands: {id: 'adrenal_glands', name: '肾上腺素（跳虫攻速）', icon: 'adrenal_glands', key: 'W', cost: 200, gas: 200, time: 93, prereqBuilding: 'sc2_hive'},
  CentrificalHooks: {id: 'CentrificalHooks', name: '离心钩（毒爆移速+血量）', icon: 'CentrificalHooks', key: 'Q', cost: 150, gas: 150, time: 79, prereqBuilding: 'sc2_lair'},
  glial_reconstitution: {id: 'glial_reconstitution', name: '胶质重组（蟑螂移速）', icon: 'glial_reconstitution', key: 'Q', cost: 100, gas: 100, time: 79, prereqBuilding: 'sc2_lair'},
  grooved_spines: {id: 'grooved_spines', name: '沟槽脊刺（刺蛇射程）', icon: 'grooved_spines', key: 'Q', cost: 100, gas: 100, time: 50},
  muscular_augments: {id: 'muscular_augments', name: '肌肉强化（刺蛇移速）', icon: 'muscular_augments', key: 'W', cost: 100, gas: 100, time: 64},
  pneumatized_carapace: {id: 'pneumatized_carapace', name: '气动甲壳（王虫移速）', icon: 'pneumatized_carapace', key: 'T', cost: 100, gas: 100, time: 43},
  chitinous_plating: {id: 'chitinous_plating', name: '几丁质甲壳（雷兽护甲+2）', icon: 'chitinous_plating', key: 'Q', cost: 150, gas: 150, time: 79},
  zerg_melee_1: {id: 'zerg_melee_1', name: '异虫近战攻击 Lv.1', icon: 'zerg_melee_1', key: 'Q', cost: 100, gas: 100, time: 114},
  zerg_melee_2: {id: 'zerg_melee_2', name: '异虫近战攻击 Lv.2', icon: 'zerg_melee_2', key: 'Q', cost: 150, gas: 150, time: 136, prereqBuilding: 'sc2_lair', prereqUpgrade: 'zerg_melee_1'},
  zerg_melee_3: {id: 'zerg_melee_3', name: '异虫近战攻击 Lv.3', icon: 'zerg_melee_3', key: 'Q', cost: 200, gas: 200, time: 157, prereqBuilding: 'sc2_hive', prereqUpgrade: 'zerg_melee_2'},
  zerg_missile_1: {id: 'zerg_missile_1', name: '异虫远程攻击 Lv.1', icon: 'zerg_missile_1', key: 'W', cost: 100, gas: 100, time: 114},
  zerg_missile_2: {id: 'zerg_missile_2', name: '异虫远程攻击 Lv.2', icon: 'zerg_missile_2', key: 'W', cost: 150, gas: 150, time: 136, prereqBuilding: 'sc2_lair', prereqUpgrade: 'zerg_missile_1'},
  zerg_missile_3: {id: 'zerg_missile_3', name: '异虫远程攻击 Lv.3', icon: 'zerg_missile_3', key: 'W', cost: 200, gas: 200, time: 157, prereqBuilding: 'sc2_hive', prereqUpgrade: 'zerg_missile_2'},
  zerg_carapace_1: {id: 'zerg_carapace_1', name: '异虫地面甲壳 Lv.1', icon: 'zerg_carapace_1', key: 'E', cost: 150, gas: 150, time: 114},
  zerg_carapace_2: {id: 'zerg_carapace_2', name: '异虫地面甲壳 Lv.2', icon: 'zerg_carapace_2', key: 'E', cost: 225, gas: 225, time: 136, prereqBuilding: 'sc2_lair', prereqUpgrade: 'zerg_carapace_1'},
  zerg_carapace_3: {id: 'zerg_carapace_3', name: '异虫地面甲壳 Lv.3', icon: 'zerg_carapace_3', key: 'E', cost: 300, gas: 300, time: 157, prereqBuilding: 'sc2_hive', prereqUpgrade: 'zerg_carapace_2'},
  zerg_flyer_attack_1: {id: 'zerg_flyer_attack_1', name: '异虫飞行攻击 Lv.1', icon: 'zerg_flyer_attack_1', key: 'Q', cost: 100, gas: 100, time: 114},
  zerg_flyer_attack_2: {id: 'zerg_flyer_attack_2', name: '异虫飞行攻击 Lv.2', icon: 'zerg_flyer_attack_2', key: 'Q', cost: 175, gas: 175, time: 136, prereqUpgrade: 'zerg_flyer_attack_1'},
  zerg_flyer_attack_3: {id: 'zerg_flyer_attack_3', name: '异虫飞行攻击 Lv.3', icon: 'zerg_flyer_attack_3', key: 'Q', cost: 250, gas: 250, time: 157, prereqBuilding: 'sc2_hive', prereqUpgrade: 'zerg_flyer_attack_2'},
  zerg_flyer_carapace_1: {id: 'zerg_flyer_carapace_1', name: '异虫飞行甲壳 Lv.1', icon: 'zerg_flyer_carapace_1', key: 'W', cost: 150, gas: 150, time: 114},
  zerg_flyer_carapace_2: {id: 'zerg_flyer_carapace_2', name: '异虫飞行甲壳 Lv.2', icon: 'zerg_flyer_carapace_2', key: 'W', cost: 225, gas: 225, time: 136, prereqUpgrade: 'zerg_flyer_carapace_1'},
  zerg_flyer_carapace_3: {id: 'zerg_flyer_carapace_3', name: '异虫飞行甲壳 Lv.3', icon: 'zerg_flyer_carapace_3', key: 'W', cost: 300, gas: 300, time: 157, prereqBuilding: 'sc2_hive', prereqUpgrade: 'zerg_flyer_carapace_2'},

  // Protoss
  warpgate_research: {id: 'warpgate_research', name: '研究折跃门科技', icon: 'warpgate_research', key: 'E', cost: 50, gas: 50, time: 100},
  charge: {id: 'charge', name: '冲锋（狂热者突进）', icon: 'charge', key: 'Q', cost: 100, gas: 100, time: 100},
  blink_tech: {id: 'blink_tech', name: '闪烁（追猎者瞬移）', icon: 'blink_tech', key: 'W', cost: 150, gas: 150, time: 121},
  resonating_glaives: {id: 'resonating_glaives', name: '共鸣之刃（使徒攻速+45%）', icon: 'resonating_glaives', key: 'E', cost: 100, gas: 100, time: 100},
  psi_storm_tech: {id: 'psi_storm_tech', name: '灵能风暴', icon: 'psi_storm_tech', key: 'Q', cost: 200, gas: 200, time: 79},
  extended_thermal_lance: {id: 'extended_thermal_lance', name: '加长热能射线（巨像射程+2）', icon: 'extended_thermal_lance', key: 'Q', cost: 150, gas: 150, time: 100},
  ObserverGraviticBooster: {id: 'ObserverGraviticBooster', name: '重力助推器（观察者移速）', icon: 'ObserverGraviticBooster', key: 'W', cost: 100, gas: 100, time: 57},
  GraviticDrive: {id: 'GraviticDrive', name: '重力驱动（折跃棱镜移速）', icon: 'GraviticDrive', key: 'E', cost: 100, gas: 100, time: 57},
  protoss_ground_weapons_1: {id: 'protoss_ground_weapons_1', name: '星灵地面武器 Lv.1', icon: 'protoss_ground_weapons_1', key: 'Q', cost: 100, gas: 100, time: 114},
  protoss_ground_weapons_2: {id: 'protoss_ground_weapons_2', name: '星灵地面武器 Lv.2', icon: 'protoss_ground_weapons_2', key: 'Q', cost: 150, gas: 150, time: 136, prereqBuilding: 'sc2_twilight_council', prereqUpgrade: 'protoss_ground_weapons_1'},
  protoss_ground_weapons_3: {id: 'protoss_ground_weapons_3', name: '星灵地面武器 Lv.3', icon: 'protoss_ground_weapons_3', key: 'Q', cost: 200, gas: 200, time: 157, prereqBuilding: 'sc2_twilight_council', prereqUpgrade: 'protoss_ground_weapons_2'},
  protoss_ground_armor_1: {id: 'protoss_ground_armor_1', name: '星灵地面护甲 Lv.1', icon: 'protoss_ground_armor_1', key: 'W', cost: 100, gas: 100, time: 114},
  protoss_ground_armor_2: {id: 'protoss_ground_armor_2', name: '星灵地面护甲 Lv.2', icon: 'protoss_ground_armor_2', key: 'W', cost: 150, gas: 150, time: 136, prereqBuilding: 'sc2_twilight_council', prereqUpgrade: 'protoss_ground_armor_1'},
  protoss_ground_armor_3: {id: 'protoss_ground_armor_3', name: '星灵地面护甲 Lv.3', icon: 'protoss_ground_armor_3', key: 'W', cost: 200, gas: 200, time: 157, prereqBuilding: 'sc2_twilight_council', prereqUpgrade: 'protoss_ground_armor_2'},
  protoss_shields_1: {id: 'protoss_shields_1', name: '星灵等离子护盾 Lv.1', icon: 'protoss_shields_1', key: 'E', cost: 150, gas: 150, time: 114},
  protoss_shields_2: {id: 'protoss_shields_2', name: '星灵等离子护盾 Lv.2', icon: 'protoss_shields_2', key: 'E', cost: 225, gas: 225, time: 136, prereqBuilding: 'sc2_twilight_council', prereqUpgrade: 'protoss_shields_1'},
  protoss_shields_3: {id: 'protoss_shields_3', name: '星灵等离子护盾 Lv.3', icon: 'protoss_shields_3', key: 'E', cost: 300, gas: 300, time: 157, prereqBuilding: 'sc2_twilight_council', prereqUpgrade: 'protoss_shields_2'},
  protoss_air_weapons_1: {id: 'protoss_air_weapons_1', name: '星灵空中武器 Lv.1', icon: 'protoss_air_weapons_1', key: 'Q', cost: 100, gas: 100, time: 114},
  protoss_air_weapons_2: {id: 'protoss_air_weapons_2', name: '星灵空中武器 Lv.2', icon: 'protoss_air_weapons_2', key: 'Q', cost: 175, gas: 175, time: 136, prereqBuilding: 'sc2_fleet_beacon', prereqUpgrade: 'protoss_air_weapons_1'},
  protoss_air_weapons_3: {id: 'protoss_air_weapons_3', name: '星灵空中武器 Lv.3', icon: 'protoss_air_weapons_3', key: 'Q', cost: 250, gas: 250, time: 157, prereqBuilding: 'sc2_fleet_beacon', prereqUpgrade: 'protoss_air_weapons_2'},
  protoss_air_armor_1: {id: 'protoss_air_armor_1', name: '星灵空中护甲 Lv.1', icon: 'protoss_air_armor_1', key: 'W', cost: 150, gas: 150, time: 114},
  protoss_air_armor_2: {id: 'protoss_air_armor_2', name: '星灵空中护甲 Lv.2', icon: 'protoss_air_armor_2', key: 'W', cost: 225, gas: 225, time: 136, prereqBuilding: 'sc2_fleet_beacon', prereqUpgrade: 'protoss_air_armor_1'},
  protoss_air_armor_3: {id: 'protoss_air_armor_3', name: '星灵空中护甲 Lv.3', icon: 'protoss_air_armor_3', key: 'W', cost: 300, gas: 300, time: 157, prereqBuilding: 'sc2_fleet_beacon', prereqUpgrade: 'protoss_air_armor_2'},
}

// --- Active Abilities ---

export interface Sc2AbilitySpec {
  readonly id: string
  readonly name: string
  readonly icon: string
  readonly key: string
  readonly targeting: 'instant' | 'point' | 'unit'
  readonly energy?: number
  readonly cd?: number
  readonly range?: number
  readonly radius?: number
  readonly reqUpgrade?: string
  readonly reqBuilding?: Sc2TerranKind
}

export const SC2_ABILITIES: Record<string, Sc2AbilitySpec> = {
  // Terran
  stimpack: {id: 'stimpack', name: '注射兴奋剂', icon: 'stimpack', key: 'T', targeting: 'instant', reqUpgrade: 'stimpack'},
  kd8_charge: {id: 'kd8_charge', name: 'KD8 爆破炸药', icon: 'attack', key: 'E', targeting: 'point', cd: 14, range: G(5), radius: 56},
  snipe: {id: 'snipe', name: '精准狙击（170生物伤害）', icon: 'snipe', key: 'R', targeting: 'unit', energy: 50, range: G(10)},
  ghost_deploy: {id: 'ghost_deploy', name: '部署狙击阵位', icon: 'ghost_deploy', key: 'V', targeting: 'point', range: GHOST.range},
  ghost_pack: {id: 'ghost_pack', name: '收起狙击阵位', icon: 'ghost_pack', key: 'V', targeting: 'instant'},
  emp_round: {id: 'emp_round', name: 'EMP 电磁弹', icon: 'emp', key: 'E', targeting: 'point', energy: 75, range: G(10), radius: 56},
  cloak_toggle: {id: 'cloak_toggle', name: '隐形开关', icon: 'cloak', key: 'C', targeting: 'instant'},
  morph_hellbat: {id: 'morph_hellbat', name: '变形为恶蝠', icon: 'hellbat', key: 'E', targeting: 'instant', reqBuilding: 'sc2_armory'},
  morph_hellion: {id: 'morph_hellion', name: '变形为恶火', icon: 'hellion', key: 'E', targeting: 'instant'},
  burrow_mine: {id: 'burrow_mine', name: '潜地激活诡雷', icon: 'activate_mine', key: 'E', targeting: 'instant'},
  unburrow_mine: {id: 'unburrow_mine', name: '钻出解除诡雷', icon: 'deactivate_mine', key: 'E', targeting: 'instant'},
  sentinel_missile: {id:'sentinel_missile',name:'哨兵导弹',icon:'sentinel_missile',key:'T',targeting:'unit',cd:29,range:G(5)},
  medivac_heal: {id:'medivac_heal',name:'治疗',icon:'medivac_heal',key:'E',targeting:'unit',range:G(4.5)},
  siege_mode: {id: 'siege_mode', name: '攻城模式', icon: 'siege_mode', key: 'E', targeting: 'instant'},
  tank_mode: {id: 'tank_mode', name: '坦克模式', icon: 'tank_mode', key: 'E', targeting: 'instant'},
  lock_on: {id: 'lock_on', name: '目标锁定', icon: 'lock_on', key: 'E', targeting: 'unit', cd: 6, range: G(7)},
  sap_structure: {id:'sap_structure',name:'攻击建筑',icon:'sap_structure',key:'G',targeting:'unit',range:G(5)},
  burrow_down: {id:'burrow_down',name:'潜地',icon:'burrow_down',key:'R',targeting:'instant',reqUpgrade:'Burrow'},
  burrow_up: {id:'burrow_up',name:'钻出地面',icon:'burrow_up',key:'R',targeting:'instant'},
  charge_target: {id:'charge_target',name:'冲锋',icon:'charge',key:'C',targeting:'unit',cd:7,range:G(4.5),reqUpgrade:'charge'},
  immortal_barrier: {id:'immortal_barrier',name:'屏障',icon:'immortal_barrier',key:'B',targeting:'instant',cd:32},
  build_interceptors: {id:'build_interceptors',name:'生产拦截机',icon:'interceptor',key:'I',targeting:'instant'},
  assault_mode: {id: 'assault_mode', name: '降落突击模式', icon: 'assault_mode', key: 'E', targeting: 'instant'},
  fighter_mode: {id: 'fighter_mode', name: '起飞空战模式', icon: 'fighter_mode', key: 'E', targeting: 'instant'},
  afterburners: {id: 'afterburners', name: '点燃推进器', icon: 'medivac', key: 'T', targeting: 'instant', cd: 14},
  unload_all: {id: 'unload_all', name: '全员卸载/空投', icon: 'unload', key: 'F', targeting: 'instant'},
  liberator_ag_mode: {id: 'liberator_ag_mode', name: '部署防卫圈', icon: 'liberator_ag_mode', key: 'E', targeting: 'point', range: G(9), radius: G(5)},
  liberator_aa_mode: {id: 'liberator_aa_mode', name: '恢复巡航模式', icon: 'liberator_aa_mode', key: 'E', targeting: 'instant'},
  auto_turret: {id: 'auto_turret', name: '部署自动机炮台', icon: 'auto_turret', key: 'Q', targeting: 'point', energy: 50, range: G(3)},
  anti_armor_missile: {id: 'anti_armor_missile', name: '反装甲飞弹（护甲-3）', icon: 'attack', key: 'E', targeting: 'unit', energy: 75, range: G(10), radius: 64},
  yamato_cannon: {id: 'yamato_cannon', name: '大和炮（240伤害）', icon: 'yamato', key: 'E', targeting: 'unit', cd: 71, range: G(10), reqUpgrade: 'weapon_refit'},
  tactical_jump: {id: 'tactical_jump', name: '战术折跃', icon: 'tactical_jump', key: 'T', targeting: 'point', cd: 71},
  morph_orbital: {id: 'morph_orbital', name: '升级星轨指挥总部 (150矿)', icon: 'orbital_command', key: 'W', targeting: 'instant', reqBuilding: 'sc2_barracks'},
  morph_planetary: {id: 'morph_planetary', name: '升级行星要塞 (150矿/150气)', icon: 'planetary_fortress', key: 'E', targeting: 'instant', reqBuilding: 'sc2_engineering_bay'},
  calldown_mule: {id: 'calldown_mule', name: '空投矿骡 (50能量)', icon: 'mule', key: 'E', targeting: 'point', energy: 50},
  scanner_sweep: {id: 'scanner_sweep', name: '雷达扫描反隐 (50能量)', icon: 'scanner_sweep', key: 'C', targeting: 'point', energy: 50, radius: G(12)},
  extra_supplies: {id: 'extra_supplies', name: '空投额外补给 (50能量)', icon: 'extra_supplies', key: 'F', targeting: 'unit', energy: 50},
  lower_depot: {id: 'lower_depot', name: '降下补给站（允许通行）', icon: 'supply_depot_lowered', key: 'E', targeting: 'instant'},
  raise_depot: {id: 'raise_depot', name: '升起补给站（阻挡通行）', icon: 'supply_depot', key: 'E', targeting: 'instant'},
  salvage_bunker: {id: 'salvage_bunker', name: '回收地堡（退还75%晶体）', icon: 'salvage', key: 'Z', targeting: 'instant'},
  build_tech_lab: {id: 'build_tech_lab', name: '加挂科技实验室 (50矿/25气)', icon: 'tech_lab', key: 'Z', targeting: 'instant'},
  build_reactor: {id: 'build_reactor', name: '加挂反应炉 (50矿/50气)', icon: 'reactor', key: 'C', targeting: 'instant'},
  lift_off: {id: 'lift_off', name: '建筑起飞', icon: 'liftoff', key: 'L', targeting: 'instant'},
  land_building: {id: 'land_building', name: '建筑降落', icon: 'land', key: 'L', targeting: 'point'},
  repair_target: {id: 'repair_target', name: '维修机械/建筑', icon: 'repair', key: 'F', targeting: 'unit'},

  // Zerg
  morph_baneling: {id: 'morph_baneling', name: '变异毒爆虫 (25矿/25气)', icon: 'baneling', key: 'E', targeting: 'instant', reqBuilding: 'sc2_baneling_nest'},
  morph_ravager: {id: 'morph_ravager', name: '变异破坏者 (25矿/75气)', icon: 'ravager', key: 'E', targeting: 'instant'},
  morph_lurker: {id: 'morph_lurker', name: '变异潜伏者 (50矿/100气)', icon: 'lurker', key: 'E', targeting: 'instant', reqBuilding: 'sc2_lurker_den'},
  burrow_lurker: {id: 'burrow_lurker', name: '潜地伏击（地刺攻击）', icon: 'lurker_burrowed', key: 'E', targeting: 'instant'},
  unburrow_lurker: {id: 'unburrow_lurker', name: '钻出地面', icon: 'lurker', key: 'E', targeting: 'instant'},
  morph_overseer: {id: 'morph_overseer', name: '变异眼虫 (50矿/50气)', icon: 'overseer', key: 'E', targeting: 'instant', reqBuilding: 'sc2_lair'},
  morph_brood_lord: {id: 'morph_brood_lord', name: '变异巢虫领主 (150矿/150气)', icon: 'brood_lord', key: 'E', targeting: 'instant', reqBuilding: 'sc2_greater_spire'},
  morph_lair: {id: 'morph_lair', name: '升级虫穴 (150矿/100气)', icon: 'lair', key: 'L', targeting: 'instant', reqBuilding: 'sc2_spawning_pool'},
  morph_hive: {id: 'morph_hive', name: '升级虫巢 (200矿/150气)', icon: 'hive', key: 'L', targeting: 'instant', reqBuilding: 'sc2_infestation_pit'},
  morph_greater_spire: {id: 'morph_greater_spire', name: '升级巨型尖塔 (100矿/150气)', icon: 'greater_spire', key: 'E', targeting: 'instant', reqBuilding: 'sc2_hive'},
  spawn_larva: {id: 'spawn_larva', name: '孵化幼虫 (+3幼虫)', icon: 'larva', key: 'V', targeting: 'unit', energy: 25, range: G(4)},
  transfusion: {id: 'transfusion', name: '输血 (+125生物生命)', icon: 'queen', key: 'T', targeting: 'unit', energy: 50, range: G(7)},
  build_creep_tumor: {id: 'build_creep_tumor', name: '铺设菌毯肿瘤', icon: 'creep_tumor', key: 'C', targeting: 'point', energy: 25, range: G(10)},
  spread_creep_tumor: {id: 'spread_creep_tumor', name: '繁殖子菌毯肿瘤（单次消耗）', icon: 'creep_tumor', key: 'C', targeting: 'point', range: G(10)},
  generate_creep: {id: 'generate_creep', name: '排泄菌毯（静止时铺毯）', icon: 'overlord', key: 'C', targeting: 'instant', reqBuilding: 'sc2_lair'},
  stop_generate_creep: {id: 'stop_generate_creep', name: '停止排泄菌毯', icon: 'overlord', key: 'C', targeting: 'instant'},
  uproot_crawler: {id: 'uproot_crawler', name: '拔根移动（毯上2.5倍移速）', icon: 'spine_crawler', key: 'R', targeting: 'instant'},
  root_crawler: {id: 'root_crawler', name: '扎根菌毯（恢复攻击形态）', icon: 'spine_crawler', key: 'R', targeting: 'point'},
  corrosive_bile: {id: 'corrosive_bile', name: '腐蚀胆汁 (60范围伤害)', icon: 'ravager', key: 'C', targeting: 'point', cd: 7, range: G(9), radius: 34},
  spawn_locusts: {id: 'spawn_locusts', name: '孵化蝗虫 x2', icon: 'locust', key: 'C', targeting: 'point', cd: 28, range: G(14)},
  fungal_growth: {id: 'fungal_growth', name: '真菌增生 (减速+30伤害)', icon: 'infestor', key: 'F', targeting: 'point', energy: 75, range: G(10), radius: 72},
  abduct: {id: 'abduct', name: '绑架拉拽', icon: 'viper', key: 'E', targeting: 'unit', energy: 75, range: G(9)},
  blinding_cloud: {id: 'blinding_cloud', name: '致盲毒云', icon: 'viper', key: 'T', targeting: 'point', energy: 100, range: G(11), radius: 64},

  // Protoss
  chrono_boost: {id: 'chrono_boost', name: '星空加速 (+50%产能)', icon: 'nexus', key: 'C', targeting: 'unit', energy: 50, range: G(200)},
  morph_warpgate: {id: 'morph_warpgate', name: '变形为折跃门', icon: 'warpgate', key: 'G', targeting: 'instant', reqUpgrade: 'warpgate_research'},
  morph_gateway: {id: 'morph_gateway', name: '还原为传送门', icon: 'gateway', key: 'G', targeting: 'instant'},
  warp_prism_phasing_mode: {id: 'warp_prism_phasing_mode', name: '相位模式（展开能量场）', icon: 'warp_prism_phasing', key: 'E', targeting: 'instant'},
  warp_prism_transport_mode: {id: 'warp_prism_transport_mode', name: '运输模式', icon: 'warp_prism', key: 'E', targeting: 'instant'},
  blink: {id: 'blink', name: '闪烁瞬移', icon: 'blink_tech', key: 'B', targeting: 'point', cd: 7.1, range: G(8), reqUpgrade: 'blink_tech'},
  guardian_shield: {id: 'guardian_shield', name: '守护者之盾 (远程减伤2)', icon: 'sentry', key: 'G', targeting: 'instant', energy: 75, radius: G(4.5)},
  psionic_transfer: {id: 'psionic_transfer', name: '灵能传送突进', icon: 'adept', key: 'F', targeting: 'point', cd: 11, range: G(9)},
  psi_storm: {id: 'psi_storm', name: '灵能风暴 (80范围伤害)', icon: 'psi_storm_tech', key: 'T', targeting: 'point', energy: 75, range: G(9), radius: 56, reqUpgrade: 'psi_storm_tech'},
  feedback: {id: 'feedback', name: '反馈（抽干能量并造伤）', icon: 'high_templar', key: 'F', targeting: 'unit', energy: 50, range: G(10)},
  archon_warp: {id: 'archon_warp', name: '合体召唤执政官（需选中2名圣堂）', icon: 'archon', key: 'C', targeting: 'instant'},
  purification_nova: {id: 'purification_nova', name: '净化新星 (145范围爆炸)', icon: 'disruptor', key: 'V', targeting: 'point', cd: 21, range: G(11), radius: 52},
  prismatic_alignment: {id: 'prismatic_alignment', name: '棱镜校准（对重甲+6）', icon: 'void_ray', key: 'E', targeting: 'instant', cd: 43},
}

// --- Pure Queries ---

for (const [id, upgrade] of Object.entries(WC3_UPGRADES)) {
  for (let rank = 0; rank < Math.max(upgrade.maxLevel,1); rank++) {
    const key = rank ? id + '_' + (rank + 1) : id
    SC2_UPGRADES[key] = {
      id:key, name:upgrade.rankNames[rank] ?? upgrade.name, icon:id, key:'R',
      cost:upgrade.cost + rank * upgrade.goldIncrement, gas:upgrade.gas + rank * upgrade.lumberIncrement,
      time:Math.max(1,upgrade.time + rank * upgrade.timeIncrementSec),
      requires:upgrade.requirements?.[rank],
      prereqUpgrade:rank > 1 ? id + '_' + rank : rank ? id : undefined,
    }
  }
}
const KIND_SET = new Set<string>(SC2_TERRAN_KINDS)

export function isSc2Kind(kind: string): kind is Sc2TerranKind {
  return KIND_SET.has(kind)
}

export function sc2RaceForKind(kind: string): Sc2Race {
  if (isSc2Kind(kind)) return SC2_TERRAN_STATS[kind].race ?? 'terran'
  return 'terran'
}

export function isSc2ZergKind(kind: string): kind is Sc2TerranKind {
  return isSc2Kind(kind) && SC2_TERRAN_STATS[kind].race === 'zerg'
}

export function isSc2ProtossKind(kind: string): kind is Sc2TerranKind {
  return isSc2Kind(kind) && SC2_TERRAN_STATS[kind].race === 'protoss'
}

export function isSc2WorkerKind(kind: string): boolean {
  if (isWc3Kind(kind)) return WC3_UNIT_SPECS[kind].worker
  return kind === 'sc2_scv' || kind === 'sc2_drone' || kind === 'sc2_probe'
}

export function isSc2TerranUnit(kind: string): boolean {
  return isSc2Kind(kind) && !SC2_TERRAN_STATS[kind].building
}

export function isSc2TerranBuilding(kind: string): boolean {
  return isSc2Kind(kind) && SC2_TERRAN_STATS[kind].building && kind !== 'sc2_mineral' && kind !== 'sc2_geyser'
}

export function sc2PrereqMet(prereq: readonly Sc2TerranKind[] | undefined, ownedKinds: ReadonlySet<string>): boolean {
  if (!prereq || !prereq.length) return true
  for (const req of prereq) {
    if (isWc3Kind(req)) {
      const {upgradesTo:next,alternatives} = WC3_DEPENDENCIES[req]
      if (['wc3_halt','wc3_oalt','wc3_eate','wc3_uaod'].includes(req) && ownedKinds.has('rule:starcraft')) continue
      if (ownedKinds.has(req) || alternatives.some(k=>ownedKinds.has(k)) || next.some(k => ownedKinds.has(k) ||
          WC3_DEPENDENCIES[k].upgradesTo.some(t => ownedKinds.has(t)))) continue
      return false
    }
    if (req === 'sc2_command_center') {
      if (!ownedKinds.has('sc2_command_center') && !ownedKinds.has('sc2_orbital_command') && !ownedKinds.has('sc2_planetary_fortress')) return false
    } else if (req === 'sc2_supply_depot') {
      if (!ownedKinds.has('sc2_supply_depot') && !ownedKinds.has('sc2_supply_depot_lowered')) return false
    } else if (req === 'sc2_hatchery') {
      if (!ownedKinds.has('sc2_hatchery') && !ownedKinds.has('sc2_lair') && !ownedKinds.has('sc2_hive')) return false
    } else if (req === 'sc2_lair') {
      if (!ownedKinds.has('sc2_lair') && !ownedKinds.has('sc2_hive')) return false
    } else if (req === 'sc2_spire') {
      if (!ownedKinds.has('sc2_spire') && !ownedKinds.has('sc2_greater_spire')) return false
    } else if (req === 'sc2_gateway') {
      if (!ownedKinds.has('sc2_gateway') && !ownedKinds.has('sc2_warpgate')) return false
    } else if (!ownedKinds.has(req)) {
      return false
    }
  }
  return true
}

export function wcEvolutionCost(current:string, next:string, rules?:MatchRules) {
  if (!isWc3Kind(current) || !isWc3Kind(next) || !WC3_DEPENDENCIES[current].upgradesTo.includes(next)) return
  // Buildings in the source table include the investment in the previous tier.
  const from = WC3_UNIT_SPECS[current]
  const to = WC3_UNIT_SPECS[next]
  const deltaCost = Math.max(0,to.cost-from.cost)
  const deltaGas = Math.max(0,to.gas-from.gas)
  if (rules !== 'starcraft') return {cost:deltaCost, gas:deltaGas, time:to.time}
  const round5 = (n:number) => Math.round(n / 5) * 5
  const tower = current === 'wc3_hwtw' || current === 'wc3_uzig'
  return {
    cost: round5(deltaCost * (tower ? .8 : .75)),
    gas: tower ? (next === 'wc3_hctw' || next === 'wc3_hatw' ? round5(deltaGas * .5) : 0) : round5(deltaGas * .55),
    time: tower ? Math.max(10, Math.round(to.time * .65)) : Math.min(75, Math.round(to.time * .6)),
  }
}

export function missingResearch(up:Sc2UpgradeSpec, owned:ReadonlySet<string>, completed:ReadonlySet<string>):string {
  const requirements = [...up.requires ?? []]
  if (up.prereqUpgrade) requirements.push(up.prereqUpgrade)
  if (up.prereqBuilding) requirements.push(up.prereqBuilding)
  const missing:string[] = []
  for (const key of requirements) {
    if (isSc2Kind(key)) {
      if (!sc2PrereqMet([key],owned)) missing.push(SC2_TERRAN_STATS[key].name)
    } else if (!completed.has(key)) missing.push(SC2_UPGRADES[key]?.name ?? key)
  }
  return missing.length ? '需要' + missing.join('、') : ''
}

export function sc2BuildList(
  page: 'basic' | 'advanced',
  race: Sc2Race = 'terran',
  rules?: MatchRules,
): ReadonlyArray<{kind: Sc2TerranKind; key: string}> {
  const keys = 'QWERASDFZXCV'
  if (isWc3Race(race)) {
    const worker = WC3_ROSTERS[race].worker
    const buildings = WC3_DEPENDENCIES[worker].builds.filter(kind =>
      rules === 'warcraft' || !WC3_ROSTERS[race].heroes.some(hero => WC3_DEPENDENCIES[kind].trains.includes(hero)))
    return (page === 'basic' ? buildings.slice(0, 7) : buildings.slice(7)).map((kind, i) => ({kind, key: keys[i]}))
  }
  if (rules === 'warcraft') {
    // A first hero is opening tech. Keep the established advanced hotkeys as well.
    const original = sc2BuildList(page, race)
    const extras = scHeroBuildingsFor(race)
    return [...original, ...(page === 'basic' ? extras.slice(0,1) : extras).map((kind,i) => ({kind,key: ['G','H'][i]}))]
  }
  if (race === 'zerg') {
    if (page === 'basic') {
      return [
        {kind: 'sc2_hatchery', key: 'Q'},
        {kind: 'sc2_extractor', key: 'W'},
        {kind: 'sc2_spawning_pool', key: 'E'},
        {kind: 'sc2_evolution_chamber', key: 'R'},
        {kind: 'sc2_roach_warren', key: 'Z'},
        {kind: 'sc2_baneling_nest', key: 'C'},
        {kind: 'sc2_spine_crawler', key: 'T'},
        {kind: 'sc2_spore_crawler', key: 'Y'},
      ]
    }
    return [
      {kind: 'sc2_hydralisk_den', key: 'Q'},
      {kind: 'sc2_lurker_den', key: 'W'},
      {kind: 'sc2_infestation_pit', key: 'E'},
      {kind: 'sc2_spire', key: 'R'},
      {kind: 'sc2_nydus_network', key: 'Z'},
      {kind: 'sc2_ultralisk_cavern', key: 'C'},
    ]
  }
  if (race === 'protoss') {
    if (page === 'basic') {
      return [
        {kind: 'sc2_nexus', key: 'Q'},
        {kind: 'sc2_pylon', key: 'W'},
        {kind: 'sc2_assimilator', key: 'E'},
        {kind: 'sc2_gateway', key: 'R'},
        {kind: 'sc2_forge', key: 'Z'},
        {kind: 'sc2_cybernetics_core', key: 'C'},
        {kind: 'sc2_photon_cannon', key: 'T'},
      ]
    }
    return [
      {kind: 'sc2_twilight_council', key: 'Q'},
      {kind: 'sc2_robotics_facility', key: 'W'},
      {kind: 'sc2_stargate', key: 'E'},
      {kind: 'sc2_templar_archive', key: 'R'},
      {kind: 'sc2_dark_shrine', key: 'Z'},
      {kind: 'sc2_robotics_bay', key: 'C'},
      {kind: 'sc2_fleet_beacon', key: 'T'},
    ]
  }
  if (page === 'basic') {
    return [
      {kind: 'sc2_command_center', key: 'Q'},
      {kind: 'sc2_supply_depot', key: 'W'},
      {kind: 'sc2_refinery', key: 'E'},
      {kind: 'sc2_barracks', key: 'R'},
      {kind: 'sc2_engineering_bay', key: 'Z'},
      {kind: 'sc2_bunker', key: 'C'},
      {kind: 'sc2_missile_turret', key: 'T'},
      {kind: 'sc2_sensor_tower', key: 'Y'},
    ]
  }
  return [
    {kind: 'sc2_factory', key: 'Q'},
    {kind: 'sc2_armory', key: 'W'},
    {kind: 'sc2_starport', key: 'E'},
    {kind: 'sc2_fusion_core', key: 'R'},
    {kind: 'sc2_ghost_academy', key: 'Z'},
  ]
}

/** Melee rtma upgrades replace a production button in place. Issuing a
 * command for the old slot still recruits the team's current variant. */
export function wcTrainedKind<T extends string>(kind: T, completed: ReadonlySet<string>): T | 'wc3_hrtt' | 'wc3_otbk' {
  if (kind === 'wc3_hmtt' && completed.has('Rhrt')) return 'wc3_hrtt'
  if (kind === 'wc3_ohun' && completed.has('Robk')) return 'wc3_otbk'
  return kind
}

export function sc2TrainList(
  buildingKind: string,
  rosterMode: 'custom' | 'sc2' = 'custom',
  campaignEnabled?: readonly string[],
  completedUpgrades?: ReadonlySet<string>,
): ReadonlyArray<{kind: Sc2TerranKind | 'firebat' | 'medic'; key: string}> {
  if (isScFacilityKind(buildingKind)) return scHeroTrainList(buildingKind).map((kind,i) => ({kind, key: 'QWER'[i]}))
  if (isWc3Kind(buildingKind)) return WC3_DEPENDENCIES[buildingKind].trains
    .filter(kind=>kind !== 'wc3_hrtt' && kind !== 'wc3_otbk')
    .map((kind,i) => ({kind:completedUpgrades ? wcTrainedKind(kind,completedUpgrades) : kind, key:'QWERTY'[i]}))
  switch (buildingKind) {
    // Terran
    case 'sc2_command_center':
    case 'sc2_orbital_command':
    case 'sc2_planetary_fortress':
      return [{kind: 'sc2_scv', key: 'Q'}]
    case 'sc2_barracks': {
      const hasCampMedic = Boolean(campaignEnabled?.includes('sc2_camp_medic'))
      return [
        {kind: 'sc2_marine', key: 'Q'},
        {kind: rosterMode === 'custom' ? 'firebat' : 'sc2_firebat', key: 'F'},
        {kind: 'sc2_reaper', key: 'W'},
        {kind: 'sc2_marauder', key: 'E'},
        {kind: 'sc2_ghost', key: 'T'},
        ...(hasCampMedic
          ? [{kind: 'sc2_camp_medic' as const, key: 'Y'}]
          : rosterMode === 'custom'
            ? [{kind: 'medic' as const, key: 'Y'}]
            : []),
      ]
    }
    case 'sc2_factory':
      return [
        {kind: 'sc2_hellion', key: 'Q'},
        {kind: 'sc2_widow_mine', key: 'W'},
        {kind: 'sc2_siege_tank', key: 'E'},
        {kind: 'sc2_cyclone', key: 'T'},
        {kind: 'sc2_hellbat', key: 'F'},
        {kind: 'sc2_thor', key: 'Y'},
      ]
    case 'sc2_starport':
      return [
        {kind: 'sc2_viking_fighter', key: 'Q'},
        {kind: 'sc2_medivac', key: 'W'},
        {kind: 'sc2_liberator', key: 'E'},
        {kind: 'sc2_raven', key: 'T'},
        {kind: 'sc2_banshee', key: 'F'},
        {kind: 'sc2_battlecruiser', key: 'Y'},
      ]
    // Zerg
    case 'sc2_larva':
      return [
        {kind: 'sc2_drone', key: 'Q'},
        {kind: 'sc2_overlord', key: 'W'},
        {kind: 'sc2_zergling', key: 'E'},
        {kind: 'sc2_roach', key: 'R'},
        {kind: 'sc2_hydralisk', key: 'T'},
        {kind: 'sc2_mutalisk', key: 'Y'},
        {kind: 'sc2_corruptor', key: 'F'},
        {kind: 'sc2_swarm_host', key: 'G'},
        {kind: 'sc2_infestor', key: 'Z'},
        {kind: 'sc2_viper', key: 'C'},
        {kind: 'sc2_ultralisk', key: 'U'},
      ]
    case 'sc2_hatchery':
    case 'sc2_lair':
    case 'sc2_hive':
      return [
        {kind: 'sc2_drone', key: 'Q'},
        {kind: 'sc2_overlord', key: 'W'},
        {kind: 'sc2_zergling', key: 'E'},
        {kind: 'sc2_queen', key: 'R'},
        {kind: 'sc2_roach', key: 'T'},
        {kind: 'sc2_hydralisk', key: 'Y'},
        {kind: 'sc2_mutalisk', key: 'F'},
        {kind: 'sc2_corruptor', key: 'G'},
        {kind: 'sc2_infestor', key: 'Z'},
        {kind: 'sc2_viper', key: 'C'},
        {kind: 'sc2_ultralisk', key: 'U'},
      ]
    // Protoss
    case 'sc2_nexus':
      return [
        {kind: 'sc2_probe', key: 'Q'},
        {kind: 'sc2_mothership', key: 'W'},
      ]
    case 'sc2_gateway':
    case 'sc2_warpgate':
      return [
        {kind: 'sc2_zealot', key: 'Q'},
        {kind: 'sc2_stalker', key: 'W'},
        {kind: 'sc2_sentry', key: 'E'},
        {kind: 'sc2_adept', key: 'R'},
        {kind: 'sc2_high_templar', key: 'T'},
        {kind: 'sc2_dark_templar', key: 'Y'},
      ]
    case 'sc2_robotics_facility':
      return [
        {kind: 'sc2_observer', key: 'Q'},
        {kind: 'sc2_warp_prism', key: 'W'},
        {kind: 'sc2_immortal', key: 'E'},
        {kind: 'sc2_colossus', key: 'R'},
        {kind: 'sc2_disruptor', key: 'T'},
      ]
    case 'sc2_stargate':
      return [
        {kind: 'sc2_phoenix', key: 'Q'},
        {kind: 'sc2_void_ray', key: 'W'},
        {kind: 'sc2_oracle', key: 'E'},
        {kind: 'sc2_tempest', key: 'T'},
        {kind: 'sc2_carrier', key: 'Y'},
      ]
    default:
      return []
  }
}

export function sc2ResearchList(
  buildingKind: string,
  attachedParentKind: string | undefined,
  completedUpgrades: ReadonlySet<string>,
  rosterMode: 'custom' | 'sc2' = 'custom',
  kit: MarauderKit = '04A',
): readonly Sc2UpgradeSpec[] {
  if (isWc3Kind(buildingKind)) {
    // Reinforced Defenses only switches the Warcraft armor class to Fortified.
    const scRules = completedUpgrades.has('rule:starcraft')
    const tech = WC3_DEPENDENCIES[buildingKind].researches.filter(id => !scRules || id !== 'Rorb')
    const leanTech:Record<string,string> = {wc3_ugrv:'march',wc3_hlum:'insight',wc3_ofor:'devotion',wc3_edob:'moon_blessing'}
    if (scRules && leanTech[buildingKind]) tech.push(leanTech[buildingKind])
    return tech.flatMap(id => {
      const next = [id, id + '_2', id + '_3'].find(key => SC2_UPGRADES[key] && !completedUpgrades.has(key))
      return next ? [SC2_UPGRADES[next]] : []
    })
  }
  const pickNext = (chain: readonly string[]): Sc2UpgradeSpec | null => {
    for (const id of chain) {
      if (!completedUpgrades.has(id)) return SC2_UPGRADES[id]
    }
    return null
  }
  const pushIfNew = (out: Sc2UpgradeSpec[], id: string) => {
    const upgrade = SC2_UPGRADES[id]
    if (upgrade && !completedUpgrades.has(id) && (!upgrade.customOnly || rosterMode === 'custom')) out.push(upgrade)
  }
  const out: Sc2UpgradeSpec[] = []
  // Terran
  if (buildingKind === 'sc2_engineering_bay') {
    const w = pickNext(['infantry_weapons_1', 'infantry_weapons_2', 'infantry_weapons_3'])
    const a = pickNext(['infantry_armor_1', 'infantry_armor_2', 'infantry_armor_3'])
    if (w) out.push(w)
    if (a) out.push(a)
    pushIfNew(out, 'hisec_autotracking')
    pushIfNew(out, 'building_armor')
  } else if (buildingKind === 'sc2_armory') {
    const vw = pickNext(['vehicle_weapons_1', 'vehicle_weapons_2', 'vehicle_weapons_3'])
    const vp = pickNext(['vehicle_plating_1', 'vehicle_plating_2', 'vehicle_plating_3'])
    const sw = pickNext(['ship_weapons_1', 'ship_weapons_2', 'ship_weapons_3'])
    if (vw) out.push(vw)
    if (vp) out.push(vp)
    if (sw) out.push(sw)
  } else if (buildingKind === 'sc2_ghost_academy') {
    pushIfNew(out, 'personal_cloaking')
  } else if (buildingKind === 'sc2_fusion_core') {
    pushIfNew(out, 'weapon_refit')
  } else if (buildingKind === 'sc2_tech_lab' || attachedParentKind) {
    const host = buildingKind === 'sc2_tech_lab' ? attachedParentKind : buildingKind
    if (host === 'sc2_barracks') {
      pushIfNew(out, 'stimpack')
      pushIfNew(out, 'combat_shield')
      if (rosterMode === 'sc2') pushIfNew(out, 'concussive_shells')
      if (rosterMode === 'custom') pushIfNew(out, 'reaper_flight')
      if (kit === 'anvil') pushIfNew(out, 'marauder_mirror_armor')
    } else if (host === 'sc2_factory') {
      pushIfNew(out, 'infernal_preigniter')
    } else if (host === 'sc2_starport') {
      pushIfNew(out, 'cloaking_field')
    }
  } else if (buildingKind === 'sc2_hatchery' || buildingKind === 'sc2_lair' || buildingKind === 'sc2_hive') {
    pushIfNew(out, 'pneumatized_carapace')
    pushIfNew(out, 'Burrow')
  } else if (buildingKind === 'sc2_spawning_pool') {
    pushIfNew(out, 'metabolic_boost')
    pushIfNew(out, 'adrenal_glands')
  } else if (buildingKind === 'sc2_baneling_nest') {
    pushIfNew(out, 'CentrificalHooks')
  } else if (buildingKind === 'sc2_roach_warren') {
    pushIfNew(out, 'glial_reconstitution')
  } else if (buildingKind === 'sc2_hydralisk_den') {
    pushIfNew(out, 'grooved_spines')
    pushIfNew(out, 'muscular_augments')
  } else if (buildingKind === 'sc2_evolution_chamber') {
    const m = pickNext(['zerg_melee_1', 'zerg_melee_2', 'zerg_melee_3'])
    const r = pickNext(['zerg_missile_1', 'zerg_missile_2', 'zerg_missile_3'])
    const c = pickNext(['zerg_carapace_1', 'zerg_carapace_2', 'zerg_carapace_3'])
    if (m) out.push(m)
    if (r) out.push(r)
    if (c) out.push(c)
  } else if (buildingKind === 'sc2_spire' || buildingKind === 'sc2_greater_spire') {
    const fa = pickNext(['zerg_flyer_attack_1', 'zerg_flyer_attack_2', 'zerg_flyer_attack_3'])
    const fc = pickNext(['zerg_flyer_carapace_1', 'zerg_flyer_carapace_2', 'zerg_flyer_carapace_3'])
    if (fa) out.push(fa)
    if (fc) out.push(fc)
  } else if (buildingKind === 'sc2_ultralisk_cavern') {
    pushIfNew(out, 'chitinous_plating')
  } else if (buildingKind === 'sc2_forge') {
    const gw = pickNext(['protoss_ground_weapons_1', 'protoss_ground_weapons_2', 'protoss_ground_weapons_3'])
    const ga = pickNext(['protoss_ground_armor_1', 'protoss_ground_armor_2', 'protoss_ground_armor_3'])
    const sh = pickNext(['protoss_shields_1', 'protoss_shields_2', 'protoss_shields_3'])
    if (gw) out.push(gw)
    if (ga) out.push(ga)
    if (sh) out.push(sh)
  } else if (buildingKind === 'sc2_cybernetics_core') {
    const aw = pickNext(['protoss_air_weapons_1', 'protoss_air_weapons_2', 'protoss_air_weapons_3'])
    const aa = pickNext(['protoss_air_armor_1', 'protoss_air_armor_2', 'protoss_air_armor_3'])
    if (aw) out.push(aw)
    if (aa) out.push(aa)
    pushIfNew(out, 'warpgate_research')
  } else if (buildingKind === 'sc2_twilight_council') {
    pushIfNew(out, 'charge')
    pushIfNew(out, 'blink_tech')
    pushIfNew(out, 'resonating_glaives')
  } else if (buildingKind === 'sc2_templar_archive') {
    pushIfNew(out, 'psi_storm_tech')
  } else if (buildingKind === 'sc2_robotics_bay') {
    pushIfNew(out, 'extended_thermal_lance')
    pushIfNew(out, 'ObserverGraviticBooster')
    pushIfNew(out, 'GraviticDrive')
  }
  return out
}

export function sc2UnitAbilities(
  kind: string,
  flying: boolean,
  burrowed: boolean,
  hasAddon: boolean,
  cargoCount: number,
  completedUpgrades: ReadonlySet<string>,
  opts?: {tumorSpent?: boolean; generatingCreep?: boolean; uprooted?: boolean; hasLair?: boolean;
    rosterMode?: 'custom' | 'sc2'; ghost?: {phase: GhostPhase}},
): readonly Sc2AbilitySpec[] {
  if (burrowed && sc2HasAmbushBurrow(kind)) return [SC2_ABILITIES.burrow_up]
  const burrow = sc2HasAmbushBurrow(kind) && completedUpgrades.has('Burrow') ? [SC2_ABILITIES.burrow_down] : []
  switch (kind) {
    case 'wc3_nzep':
      return cargoCount > 0 ? [SC2_ABILITIES.unload_all] : []
    // Terran
    case 'sc2_scv':
    case 'sc2_mule':
      return [SC2_ABILITIES.repair_target]
    case 'sc2_marine':
    case 'sc2_firebat':
    case 'sc2_marauder':
      return [SC2_ABILITIES.stimpack]
    case 'sc2_reaper':
      return [SC2_ABILITIES.kd8_charge]
    case 'sc2_ghost': {
      if (opts?.rosterMode === 'custom' && opts.ghost) {
        return opts.ghost.phase === 'pack' ? [] : [SC2_ABILITIES.ghost_pack]
      }
      const abilities = [SC2_ABILITIES.snipe, SC2_ABILITIES.emp_round]
      if (completedUpgrades.has('personal_cloaking')) abilities.push(SC2_ABILITIES.cloak_toggle)
      if (opts?.rosterMode === 'custom') abilities.push(SC2_ABILITIES.ghost_deploy)
      return abilities
    }
    case 'sc2_hellion':
      return [SC2_ABILITIES.morph_hellbat]
    case 'sc2_hellbat':
      return [SC2_ABILITIES.morph_hellion]
    case 'sc2_widow_mine':
      return burrowed ? [SC2_ABILITIES.unburrow_mine,SC2_ABILITIES.sentinel_missile] : [SC2_ABILITIES.burrow_mine]
    case 'sc2_siege_tank':
      return [SC2_ABILITIES.siege_mode]
    case 'sc2_siege_tank_sieged':
      return [SC2_ABILITIES.tank_mode]
    case 'sc2_cyclone':
      return [SC2_ABILITIES.lock_on]
    case 'sc2_viking_fighter':
      return [SC2_ABILITIES.assault_mode]
    case 'sc2_viking_assault':
      return [SC2_ABILITIES.fighter_mode]
    case 'sc2_medivac':
      return cargoCount > 0
        ? [SC2_ABILITIES.medivac_heal,SC2_ABILITIES.afterburners,SC2_ABILITIES.unload_all]
        : [SC2_ABILITIES.medivac_heal,SC2_ABILITIES.afterburners]
    case 'sc2_liberator':
      return [SC2_ABILITIES.liberator_ag_mode]
    case 'sc2_liberator_ag':
      return [SC2_ABILITIES.liberator_aa_mode]
    case 'sc2_raven':
      return [SC2_ABILITIES.auto_turret, SC2_ABILITIES.anti_armor_missile]
    case 'sc2_banshee':
      return completedUpgrades.has('cloaking_field') ? [SC2_ABILITIES.cloak_toggle] : []
    case 'sc2_battlecruiser':
      return [SC2_ABILITIES.yamato_cannon, SC2_ABILITIES.tactical_jump]
    case 'sc2_command_center':
      return flying
        ? [SC2_ABILITIES.land_building]
        : [SC2_ABILITIES.morph_orbital, SC2_ABILITIES.morph_planetary, SC2_ABILITIES.lift_off]
    case 'sc2_orbital_command':
      return flying
        ? [SC2_ABILITIES.land_building]
        : [SC2_ABILITIES.calldown_mule, SC2_ABILITIES.scanner_sweep, SC2_ABILITIES.extra_supplies, SC2_ABILITIES.lift_off]
    case 'sc2_supply_depot':
      return [SC2_ABILITIES.lower_depot]
    case 'sc2_supply_depot_lowered':
      return [SC2_ABILITIES.raise_depot]
    case 'sc2_bunker':
      return cargoCount > 0 ? [SC2_ABILITIES.unload_all, SC2_ABILITIES.salvage_bunker] : [SC2_ABILITIES.salvage_bunker]
    case 'sc2_barracks':
    case 'sc2_factory':
    case 'sc2_starport':
      if (flying) return [SC2_ABILITIES.land_building]
      return hasAddon
        ? [SC2_ABILITIES.lift_off]
        : [SC2_ABILITIES.build_tech_lab, SC2_ABILITIES.build_reactor, SC2_ABILITIES.lift_off]

    // Zerg
    case 'sc2_zergling':
      return [SC2_ABILITIES.morph_baneling,...burrow]
    case 'sc2_baneling':
      return [SC2_ABILITIES.sap_structure,...burrow]
    case 'sc2_roach':
      return [SC2_ABILITIES.morph_ravager,...burrow]
    case 'sc2_ravager':
      return [SC2_ABILITIES.corrosive_bile,...burrow]
    case 'sc2_hydralisk':
      return [SC2_ABILITIES.morph_lurker,...burrow]
    case 'sc2_lurker':
      return [SC2_ABILITIES.burrow_lurker]
    case 'sc2_lurker_burrowed':
      return [SC2_ABILITIES.unburrow_lurker]
    case 'sc2_overlord': {
      const list: Sc2AbilitySpec[] = [SC2_ABILITIES.morph_overseer]
      if (opts?.generatingCreep) list.push(SC2_ABILITIES.stop_generate_creep)
      else if (opts?.hasLair !== false) list.push(SC2_ABILITIES.generate_creep)
      if (cargoCount > 0) list.push(SC2_ABILITIES.unload_all)
      return list
    }
    case 'sc2_overseer':
      return opts?.generatingCreep
        ? [SC2_ABILITIES.stop_generate_creep]
        : [SC2_ABILITIES.generate_creep]
    case 'sc2_corruptor':
      return [SC2_ABILITIES.morph_brood_lord]
    case 'sc2_queen':
      return [SC2_ABILITIES.spawn_larva, SC2_ABILITIES.transfusion, SC2_ABILITIES.build_creep_tumor,...burrow]
    case 'sc2_creep_tumor':
      return opts?.tumorSpent ? [] : [SC2_ABILITIES.spread_creep_tumor]
    case 'sc2_spine_crawler':
    case 'sc2_spore_crawler':
      return [opts?.uprooted ? SC2_ABILITIES.root_crawler : SC2_ABILITIES.uproot_crawler]
    case 'sc2_swarm_host':
      return [SC2_ABILITIES.spawn_locusts]
    case 'sc2_infestor':
      return [SC2_ABILITIES.fungal_growth]
    case 'sc2_viper':
      return [SC2_ABILITIES.abduct, SC2_ABILITIES.blinding_cloud]
    case 'sc2_hatchery':
      return [SC2_ABILITIES.morph_lair]
    case 'sc2_lair':
      return [SC2_ABILITIES.morph_hive]
    case 'sc2_spire':
      return [SC2_ABILITIES.morph_greater_spire]
    case 'sc2_nydus_network':
      return cargoCount > 0 ? [SC2_ABILITIES.unload_all] : []

    // Protoss
    case 'sc2_zealot':
      return completedUpgrades.has('charge') ? [SC2_ABILITIES.charge_target] : []
    case 'sc2_immortal':
      return [SC2_ABILITIES.immortal_barrier]
    case 'sc2_carrier':
      return [SC2_ABILITIES.build_interceptors]
    case 'sc2_nexus':
      return [SC2_ABILITIES.chrono_boost]
    case 'sc2_gateway':
      return completedUpgrades.has('warpgate_research') ? [SC2_ABILITIES.morph_warpgate] : []
    case 'sc2_warpgate':
      return [SC2_ABILITIES.morph_gateway]
    case 'sc2_stalker':
      return completedUpgrades.has('blink_tech') ? [SC2_ABILITIES.blink] : []
    case 'sc2_sentry':
      return [SC2_ABILITIES.guardian_shield]
    case 'sc2_adept':
      return [SC2_ABILITIES.psionic_transfer]
    case 'sc2_high_templar':
      return completedUpgrades.has('psi_storm_tech')
        ? [SC2_ABILITIES.psi_storm, SC2_ABILITIES.feedback, SC2_ABILITIES.archon_warp]
        : [SC2_ABILITIES.feedback, SC2_ABILITIES.archon_warp]
    case 'sc2_dark_templar':
      return [SC2_ABILITIES.archon_warp]
    case 'sc2_warp_prism':
      return cargoCount > 0
        ? [SC2_ABILITIES.warp_prism_phasing_mode, SC2_ABILITIES.unload_all]
        : [SC2_ABILITIES.warp_prism_phasing_mode]
    case 'sc2_warp_prism_phasing':
      return cargoCount > 0
        ? [SC2_ABILITIES.warp_prism_transport_mode, SC2_ABILITIES.unload_all]
        : [SC2_ABILITIES.warp_prism_transport_mode]
    case 'sc2_disruptor':
      return [SC2_ABILITIES.purification_nova]
    case 'sc2_void_ray':
      return [SC2_ABILITIES.prismatic_alignment]

    default:
      return burrow
  }
}

export function sc2ModelKeyForEntity(kind: string, skinMode: 'custom' | 'sc2'): string | null {
  if (kind === 'sc2_scv') return skinMode === 'sc2' ? 'scv' : null
  if (kind === 'sc2_reaper') return skinMode === 'sc2' ? 'reaper' : null
  if (kind === 'firebat' || kind === 'sc2_firebat') {
    return skinMode === 'sc2' ? 'firebat' : null // null means use bespoke Firebat-07 factory!
  }
  if (kind === 'marine' || kind === 'sc2_marine') {
    return skinMode === 'sc2' ? 'marine' : null // null means use bespoke Marine-08 factory!
  }
  if (isSc2Kind(kind)) return SC2_TERRAN_STATS[kind].modelKey
  return null
}

export function sc2VoiceKeyForKind(kind: string): string | null {
  if (kind === 'medic') return 'medic' // PLACEHOLDER_SC2: Liberty campaign ground medic.
  if (kind === 'firebat' || kind === 'sc2_firebat') return 'firebat'
  if (kind === 'marine' || kind === 'sc2_marine') return 'marine'
  if (isSc2Kind(kind)) return SC2_TERRAN_STATS[kind].voiceKey ?? null
  return null
}
