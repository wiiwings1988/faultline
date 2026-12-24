import type {HotkeyPreset, Kind} from '../domain/shared.ts'
import type {Sc2AbilitySpec} from '../units/sc2-terran.ts'
import type {Control} from './contracts.ts'

const GRID_BUILD_SLOTS = ['Q', 'W', 'E', 'R', 'A', 'S', 'D', 'F'] as const
const GRID_TRAIN_SLOTS = ['Q', 'W', 'E', 'R', 'T', 'A'] as const
const GRID_ZERG_TRAIN_SLOTS = ['Q', 'W', 'E', 'R', 'T', 'A', 'S', 'D', 'F', 'G', 'Z', 'C'] as const
const GRID_RESEARCH_STANDALONE = ['Q', 'W', 'E', 'R', 'T'] as const
const GRID_RESEARCH_ATTACHED = ['Z', 'C', 'B', 'N'] as const
const GRID_ABILITY_SLOTS = ['Q', 'W', 'E', 'R'] as const

const STANDARD_BUILD_KEYS: Partial<Record<Kind, string>> = {
  // Terran Basic
  sc2_command_center: 'C',
  sc2_supply_depot: 'S',
  sc2_refinery: 'R',
  sc2_barracks: 'B',
  sc2_engineering_bay: 'E',
  sc2_bunker: 'U',
  sc2_missile_turret: 'T',
  sc2_sensor_tower: 'N',
  // Terran Advanced
  sc2_factory: 'F',
  sc2_armory: 'A',
  sc2_starport: 'S',
  sc2_fusion_core: 'C',
  sc2_ghost_academy: 'G',
  // Zerg Basic
  sc2_hatchery: 'H',
  sc2_extractor: 'E',
  sc2_spawning_pool: 'S',
  sc2_evolution_chamber: 'V',
  sc2_roach_warren: 'R',
  sc2_baneling_nest: 'B',
  sc2_spine_crawler: 'C',
  sc2_spore_crawler: 'A',
  // Zerg Advanced
  sc2_hydralisk_den: 'H',
  sc2_lurker_den: 'D',
  sc2_infestation_pit: 'I',
  sc2_spire: 'S',
  sc2_nydus_network: 'N',
  sc2_ultralisk_cavern: 'U',
  // Protoss Basic
  sc2_nexus: 'N',
  sc2_pylon: 'E',
  sc2_assimilator: 'A',
  sc2_gateway: 'G',
  sc2_forge: 'F',
  sc2_cybernetics_core: 'Y',
  sc2_photon_cannon: 'C',
  // Protoss Advanced
  sc2_twilight_council: 'C',
  sc2_robotics_facility: 'R',
  sc2_stargate: 'S',
  sc2_templar_archive: 'T',
  sc2_dark_shrine: 'D',
  sc2_robotics_bay: 'B',
  sc2_fleet_beacon: 'F',
}

const STANDARD_TRAIN_KEYS: Partial<Record<Kind, string>> = {
  // Terran
  sc2_scv: 'S',
  sc2_marine: 'A',
  firebat: 'F',
  sc2_firebat: 'F',
  sc2_reaper: 'R',
  sc2_marauder: 'D',
  sc2_ghost: 'G',
  medic: 'E',
  sc2_hellion: 'E',
  sc2_widow_mine: 'D',
  sc2_siege_tank: 'S',
  sc2_cyclone: 'N',
  sc2_hellbat: 'R',
  sc2_thor: 'T',
  sc2_viking_fighter: 'E',
  sc2_medivac: 'D',
  sc2_liberator: 'N',
  sc2_raven: 'R',
  sc2_banshee: 'A',
  sc2_battlecruiser: 'B',
  // Zerg
  sc2_drone: 'D',
  sc2_overlord: 'V',
  sc2_zergling: 'Z',
  sc2_queen: 'Q',
  sc2_roach: 'R',
  sc2_hydralisk: 'H',
  sc2_mutalisk: 'T',
  sc2_corruptor: 'C',
  sc2_swarm_host: 'A',
  sc2_infestor: 'F',
  sc2_viper: 'E',
  sc2_ultralisk: 'U',
  // Protoss
  sc2_probe: 'E',
  sc2_mothership: 'M',
  sc2_zealot: 'Z',
  sc2_stalker: 'S',
  sc2_sentry: 'E',
  sc2_adept: 'H',
  sc2_high_templar: 'T',
  sc2_dark_templar: 'D',
  sc2_observer: 'B',
  sc2_warp_prism: 'A',
  sc2_immortal: 'I',
  sc2_colossus: 'C',
  sc2_disruptor: 'D',
  sc2_phoenix: 'P',
  sc2_void_ray: 'V',
  sc2_oracle: 'E',
  sc2_tempest: 'T',
  sc2_carrier: 'C',
}

const STANDARD_UPGRADE_KEYS: Record<string, string> = {
  // Terran Tech Lab & Facilities
  stimpack: 'T',
  combat_shield: 'S',
  concussive_shells: 'V',
  reaper_flight: 'J',
  marauder_mirror_armor: 'M',
  infernal_preigniter: 'I',
  cloaking_field: 'F',
  personal_cloaking: 'C',
  weapon_refit: 'R',
  hisec_autotracking: 'H',
  building_armor: 'B',
  infantry_weapons_1: 'E', infantry_weapons_2: 'E', infantry_weapons_3: 'E',
  infantry_armor_1: 'A', infantry_armor_2: 'A', infantry_armor_3: 'A',
  vehicle_weapons_1: 'E', vehicle_weapons_2: 'E', vehicle_weapons_3: 'E',
  vehicle_plating_1: 'V', vehicle_plating_2: 'V', vehicle_plating_3: 'V',
  ship_weapons_1: 'S', ship_weapons_2: 'S', ship_weapons_3: 'S',
  // Zerg
  pneumatized_carapace: 'P',
  metabolic_boost: 'M',
  adrenal_glands: 'A',
  CentrificalHooks: 'C',
  glial_reconstitution: 'G',
  grooved_spines: 'G',
  muscular_augments: 'M',
  chitinous_plating: 'C',
  zerg_melee_1: 'M', zerg_melee_2: 'M', zerg_melee_3: 'M',
  zerg_missile_1: 'A', zerg_missile_2: 'A', zerg_missile_3: 'A',
  zerg_carapace_1: 'C', zerg_carapace_2: 'C', zerg_carapace_3: 'C',
  zerg_flyer_attack_1: 'A', zerg_flyer_attack_2: 'A', zerg_flyer_attack_3: 'A',
  zerg_flyer_carapace_1: 'C', zerg_flyer_carapace_2: 'C', zerg_flyer_carapace_3: 'C',
  // Protoss
  warpgate_research: 'G',
  charge: 'C',
  blink_tech: 'B',
  resonating_glaives: 'A',
  psi_storm_tech: 'T',
  extended_thermal_lance: 'E',
  ObserverGraviticBooster: 'B',
  GraviticDrive: 'G',
  protoss_ground_weapons_1: 'G', protoss_ground_weapons_2: 'G', protoss_ground_weapons_3: 'G',
  protoss_ground_armor_1: 'A', protoss_ground_armor_2: 'A', protoss_ground_armor_3: 'A',
  protoss_shields_1: 'S', protoss_shields_2: 'S', protoss_shields_3: 'S',
  protoss_air_weapons_1: 'E', protoss_air_weapons_2: 'E', protoss_air_weapons_3: 'E',
  protoss_air_armor_1: 'A', protoss_air_armor_2: 'A', protoss_air_armor_3: 'A',
}

const STANDARD_BUILDING_ABILITY_KEYS: Record<string, string> = {
  morph_orbital: 'B',
  morph_planetary: 'P',
  calldown_mule: 'E',
  scanner_sweep: 'C',
  extra_supplies: 'D',
  lower_depot: 'R',
  raise_depot: 'R',
  unload_all: 'D',
  salvage_bunker: 'V',
  build_tech_lab: 'Z',
  build_reactor: 'C',
  lift_off: 'L',
  land_building: 'L',
  morph_lair: 'L',
  morph_hive: 'L',
  morph_greater_spire: 'G',
  spread_creep_tumor: 'C',
  uproot_crawler: 'R',
  root_crawler: 'R',
  chrono_boost: 'C',
  morph_warpgate: 'G',
  morph_gateway: 'M',
}

const GRID_BUILDING_ABILITY_KEYS: Record<string, string> = {
  morph_orbital: 'W',
  morph_planetary: 'E',
  calldown_mule: 'E',
  extra_supplies: 'R',
  scanner_sweep: 'W',
  lower_depot: 'Q',
  raise_depot: 'Q',
  unload_all: 'R',
  salvage_bunker: 'Z',
  build_tech_lab: 'Z',
  build_reactor: 'C',
  lift_off: 'V',
  land_building: 'V',
  morph_lair: 'Z',
  morph_hive: 'Z',
  morph_greater_spire: 'V',
  spread_creep_tumor: 'Q',
  uproot_crawler: 'Q',
  root_crawler: 'Q',
  chrono_boost: 'E',
  morph_warpgate: 'Z',
  morph_gateway: 'Z',
}

const STANDARD_UNIT_ABILITY_KEYS: Record<string, string> = {
  // Terran
  stimpack: 'T',
  kd8_charge: 'E',
  snipe: 'R',
  emp_round: 'E',
  cloak_toggle: 'C',
  morph_hellbat: 'E',
  morph_hellion: 'E',
  burrow_mine: 'E',
  unburrow_mine: 'D',
  siege_mode: 'E',
  tank_mode: 'D',
  lock_on: 'C',
  assault_mode: 'D',
  fighter_mode: 'E',
  afterburners: 'B',
  unload_all: 'D',
  liberator_ag_mode: 'E',
  liberator_aa_mode: 'D',
  auto_turret: 'T',
  anti_armor_missile: 'R',
  yamato_cannon: 'Y',
  tactical_jump: 'J',
  repair_target: 'R',
  // Zerg
  morph_baneling: 'E',
  morph_ravager: 'V',
  corrosive_bile: 'C',
  morph_lurker: 'E',
  burrow_lurker: 'R',
  unburrow_lurker: 'D',
  morph_overseer: 'V',
  generate_creep: 'B',
  stop_generate_creep: 'B',
  morph_brood_lord: 'B',
  spawn_larva: 'V',
  build_creep_tumor: 'C',
  transfusion: 'T',
  uproot_crawler: 'R',
  root_crawler: 'R',
  spawn_locusts: 'C',
  fungal_growth: 'F',
  abduct: 'D',
  blinding_cloud: 'B',
  // Protoss
  blink: 'B',
  guardian_shield: 'G',
  psionic_transfer: 'F',
  psi_storm: 'T',
  feedback: 'F',
  archon_warp: 'C',
  warp_prism_phasing_mode: 'E',
  warp_prism_transport_mode: 'E',
  purification_nova: 'V',
  prismatic_alignment: 'E',
}

export function allocateUniqueKey(preferred: string, used: Set<string>, fallbacks: readonly string[]): string {
  if (!used.has(preferred)) {
    used.add(preferred)
    return preferred
  }
  for (const alt of fallbacks) {
    if (!used.has(alt)) {
      used.add(alt)
      return alt
    }
  }
  used.add(preferred)
  return preferred
}

export function combatOrdersForPreset(preset: HotkeyPreset): Control[] {
  if (preset === 'standard') {
    return [
      {key: 'A', id: 'advance', label: '攻击移动', tip: '向目标前进，沿途迎敌'},
      {key: 'M', id: 'move', label: '移动', tip: '直接前往目的地'},
      {key: 'S', id: 'stop', label: '停止', tip: '停止移动与当前交火指令'},
      {key: 'H', id: 'hold', label: '坚守', tip: '原地迎敌，不追击'},
      {key: 'P', id: 'patrol', label: '巡逻', tip: '在起点与目标点往返巡逻，遇敌交战', iconKey: 'patrol'},
    ]
  }
  return [
    {key: 'A', id: 'advance', label: '攻击移动', tip: '向目标前进，沿途迎敌'},
    {key: 'S', id: 'stop', label: '停止', tip: '停止移动与当前交火指令'},
    {key: 'D', id: 'hold', label: '坚守', tip: '原地迎敌，不追击'},
    {key: 'F', id: 'patrol', label: '巡逻', tip: '在起点与目标点往返巡逻，遇敌交战', iconKey: 'patrol'},
    {key: 'G', id: 'move', label: '移动', tip: '直接前往目的地（平时亦可直接右键移动）'},
  ]
}

export function workerOrdersForPreset(preset: HotkeyPreset): Control[] {
  if (preset === 'standard') {
    return [
      {key: 'A', id: 'advance', label: '攻击', tip: '向目标移动或攻击'},
      {key: 'M', id: 'move', label: '移动', tip: '直接前往目的地'},
      {key: 'S', id: 'stop', label: '停止', tip: '停止采集或移动'},
      {key: 'H', id: 'hold', label: '坚守', tip: '原地待命'},
      {key: 'P', id: 'patrol', label: '巡逻', tip: '往返巡逻', iconKey: 'patrol'},
    ]
  }
  return [
    {key: 'A', id: 'advance', label: '攻击', tip: '向目标移动或攻击'},
    {key: 'S', id: 'stop', label: '停止', tip: '停止采集或移动'},
    {key: 'D', id: 'hold', label: '坚守', tip: '原地待命'},
    {key: 'F', id: 'patrol', label: '巡逻', tip: '往返巡逻', iconKey: 'patrol'},
    {key: 'G', id: 'move', label: '移动', tip: '直接前往目的地'},
  ]
}

export function medicOrdersForPreset(preset: HotkeyPreset): Control[] {
  if (preset === 'standard') {
    return [
      {key: 'A', id: 'advance', label: '推进', tip: '向指定地点推进，沿途停下救治伤员'},
      {key: 'M', id: 'move', label: '移动', tip: '移动到指定位置'},
      {key: 'S', id: 'stop', label: '停止', tip: '停止移动，清除优先目标，恢复自动治疗'},
      {key: 'H', id: 'hold', label: '坚守', tip: '留在原地，自动治疗范围内的友军'},
      {key: 'P', id: 'patrol', label: '巡逻', tip: '在起点与目标点之间往返救治', iconKey: 'patrol'},
    ]
  }
  return [
    {key: 'A', id: 'advance', label: '推进', tip: '向指定地点推进，沿途停下救治伤员'},
    {key: 'S', id: 'stop', label: '停止', tip: '停止移动，清除优先目标，恢复自动治疗'},
    {key: 'D', id: 'hold', label: '坚守', tip: '留在原地，自动治疗范围内的友军'},
    {key: 'F', id: 'patrol', label: '巡逻', tip: '在起点与目标点之间往返救治', iconKey: 'patrol'},
    {key: 'G', id: 'move', label: '移动', tip: '移动到指定位置'},
  ]
}

export function medicHealKey(preset: HotkeyPreset): string {
  return preset === 'standard' ? 'E' : 'Q'
}

export function workerRootKeys(preset: HotkeyPreset) {
  if (preset === 'standard') {
    return {basic: 'B', advanced: 'V', gather: 'G', repair: 'R', halt: 'T', cargo: 'C'} as const
  }
  return {basic: 'Q', advanced: 'W', gather: 'E', repair: 'R', halt: 'T', cargo: 'C'} as const
}

export function buildSubmenuKey(kind: Kind, index: number, preset: HotkeyPreset, fallback: string): string {
  if (preset === 'standard') return STANDARD_BUILD_KEYS[kind] ?? fallback
  return GRID_BUILD_SLOTS[index] ?? fallback
}

export function trainSlotKey(
  buildingKind: Kind,
  unitKind: Kind,
  index: number,
  preset: HotkeyPreset,
  fallback: string,
): string {
  if (preset === 'standard') return STANDARD_TRAIN_KEYS[unitKind] ?? fallback
  if (
    buildingKind === 'sc2_larva' ||
    buildingKind === 'sc2_hatchery' ||
    buildingKind === 'sc2_lair' ||
    buildingKind === 'sc2_hive'
  ) {
    return GRID_ZERG_TRAIN_SLOTS[index] ?? fallback
  }
  return GRID_TRAIN_SLOTS[index] ?? fallback
}

export function buildingAbilityKey(abilityId: string, preset: HotkeyPreset, fallback: string): string {
  if (preset === 'standard') return STANDARD_BUILDING_ABILITY_KEYS[abilityId] ?? fallback
  return GRID_BUILDING_ABILITY_KEYS[abilityId] ?? fallback
}

export function researchSlotKey(
  buildingKind: Kind,
  upgradeId: string,
  index: number,
  attachedToProducer: boolean,
  preset: HotkeyPreset,
  fallback: string,
): string {
  if (preset === 'standard') return STANDARD_UPGRADE_KEYS[upgradeId] ?? fallback
  if (buildingKind === 'sc2_hatchery' || buildingKind === 'sc2_lair' || buildingKind === 'sc2_hive') {
    return 'B'
  }
  if (attachedToProducer) {
    return GRID_RESEARCH_ATTACHED[index] ?? fallback
  }
  return GRID_RESEARCH_STANDALONE[index] ?? fallback
}

export function rallyKeyForPreset(preset: HotkeyPreset, usedKeys: Set<string>): string {
  if (preset === 'standard') {
    return allocateUniqueKey('Y', usedKeys, ['G', 'R', 'N'])
  }
  return allocateUniqueKey('G', usedKeys, ['C', 'N', 'Y'])
}

// Reserve the same physical slot through upgrades, cargo and stance changes.
// Most combat units have one active skill and use the first slot.
const SECONDARY_SLOTS: Readonly<Record<string, number>> = {
  emp_round: 1, anti_armor_missile: 1, tactical_jump: 1, blinding_cloud: 1,
  build_creep_tumor: 1, transfusion: 2, feedback: 1, archon_warp: 2,
  unload_all: 3, ghost_deploy: 3, ghost_pack: 3,
}

const REVERSE_OF: Readonly<Record<string, string>> = {
  ghost_pack: 'ghost_deploy',
  unburrow_mine: 'burrow_mine',
  stop_generate_creep: 'generate_creep',
  root_crawler: 'uproot_crawler',
}

function abilityColumn(kind: Kind, id: string): number {
  if (id === 'cloak_toggle') return kind === 'sc2_ghost' ? 2 : 0
  if (id === 'generate_creep' || id === 'stop_generate_creep') return kind === 'sc2_overlord' ? 1 : 0
  return SECONDARY_SLOTS[id] ?? 0
}

export function ghostStanceKey(preset: HotkeyPreset = 'grid', mixedPack = false): string {
  if (preset === 'standard') return mixedPack ? 'Z' : 'V'
  return mixedPack ? 'Shift+R' : GRID_ABILITY_SLOTS[3]
}

/** A mixed same-kind selection can expose both directions of a toggle.
 * Keep the ordinary key for the forward action and place the inverse below it.
 * Standard mode retains distinct native keys where the two actions have them. */
export function unitAbilityBindings(
  kind: Kind, abilities: ReadonlyMap<string, Sc2AbilitySpec>, preset: HotkeyPreset,
) {
  return [...abilities.values()].map(ab => {
    const column = abilityColumn(kind, ab.id)
    const forward = REVERSE_OF[ab.id]
    const mixed = !!forward && abilities.has(forward)
    const slot = column + (mixed ? 5 : 0)
    let key: string
    if (ab.id === 'ghost_deploy' || ab.id === 'ghost_pack') {
      key = ghostStanceKey(preset, mixed)
    } else if (preset === 'standard') {
      key = STANDARD_UNIT_ABILITY_KEYS[ab.id] ?? ab.key
      if (mixed && STANDARD_UNIT_ABILITY_KEYS[forward] === key) key = 'Shift+' + key
    } else {
      key = (mixed ? 'Shift+' : '') + GRID_ABILITY_SLOTS[column]
    }
    return {ab, key, slot}
  }).sort((a, b) => a.slot - b.slot)
}
