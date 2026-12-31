import type {HotkeyPreset, Kind} from '../domain/shared.ts'
import type {Sc2AbilitySpec} from '../units/sc2-terran.ts'
import type {Control} from './contracts.ts'

// Physical 5x3 StarCraft II Grid keys by slot (row * 5 + col).
// Slot 14 (2,4) is reserved for Cancel/Clear ('X'); non-cancel commands at slot 14 (e.g. SCV Halt) use 'N'.
export const SC2_GRID_POS_KEYS = [
  'Q', 'W', 'E', 'R', 'T',
  'A', 'S', 'D', 'F', 'G',
  'Z', 'C', 'V', 'B', 'N',
] as const

const GRID_BUILD_SLOTS = ['Q', 'W', 'E', 'R', 'A', 'S', 'D', 'F'] as const

// Authentic StarCraft II: Legacy of the Void 3.1.4 `UnitData.xml` build submenu slots (row * 5 + col).
export const SC2_BUILD_SLOTS: Partial<Record<Kind, number>> = {
  // Terran Basic (TBl1)
  sc2_command_center: 0,
  sc2_refinery: 1,
  sc2_supply_depot: 2,
  sc2_barracks: 5,
  sc2_engineering_bay: 6,
  sc2_bunker: 10,
  sc2_missile_turret: 11,
  sc2_sensor_tower: 12,
  // Terran Advanced (TBl2)
  sc2_ghost_academy: 0,
  sc2_factory: 5,
  sc2_armory: 6,
  sc2_starport: 10,
  sc2_fusion_core: 11,
  // Zerg Basic (ZBl1)
  sc2_hatchery: 0,
  sc2_extractor: 1,
  sc2_spawning_pool: 5,
  sc2_evolution_chamber: 6,
  sc2_roach_warren: 7,
  sc2_baneling_nest: 8,
  sc2_spine_crawler: 10,
  sc2_spore_crawler: 11,
  // Zerg Advanced (ZBl2)
  sc2_hydralisk_den: 0,
  sc2_infestation_pit: 1,
  sc2_lurker_den: 2,
  sc2_spire: 5,
  sc2_nydus_network: 6,
  sc2_ultralisk_cavern: 10,
  // Protoss Basic (PBl1)
  sc2_nexus: 0,
  sc2_assimilator: 1,
  sc2_pylon: 2,
  sc2_gateway: 5,
  sc2_forge: 6,
  sc2_cybernetics_core: 10,
  sc2_photon_cannon: 11,
  // Protoss Advanced (PBl2)
  sc2_twilight_council: 0,
  sc2_stargate: 1,
  sc2_robotics_facility: 2,
  sc2_templar_archive: 5,
  sc2_fleet_beacon: 6,
  sc2_robotics_bay: 7,
  sc2_dark_shrine: 10,
}

// Authentic StarCraft II 3.1.4 `UnitData.xml` production/morph slots (row * 5 + col).
export const SC2_TRAIN_SLOTS: Partial<Record<Kind, number>> = {
  // Terran
  sc2_scv: 0,
  sc2_marine: 0,
  sc2_reaper: 1,
  sc2_marauder: 2,
  sc2_ghost: 3,
  firebat: 4,
  sc2_firebat: 4,
  medic: 5,
  sc2_camp_medic: 5,
  sc2_hellion: 0,
  sc2_widow_mine: 1,
  sc2_siege_tank: 2,
  sc2_cyclone: 3,
  sc2_hellbat: 5,
  sc2_thor: 6,
  sc2_viking_fighter: 0,
  sc2_medivac: 1,
  sc2_liberator: 2,
  sc2_raven: 3,
  sc2_banshee: 4,
  sc2_battlecruiser: 5,
  // Zerg Larva & Hatchery
  sc2_drone: 0,
  sc2_overlord: 1,
  sc2_queen: 1,
  sc2_zergling: 2,
  sc2_roach: 3,
  sc2_hydralisk: 5,
  sc2_mutalisk: 6,
  sc2_corruptor: 7,
  sc2_infestor: 8,
  sc2_swarm_host: 9,
  sc2_viper: 10,
  sc2_ultralisk: 11,
  // Protoss
  sc2_probe: 0,
  sc2_mothership: 1,
  sc2_zealot: 0,
  sc2_sentry: 1,
  sc2_stalker: 2,
  sc2_adept: 3,
  sc2_high_templar: 5,
  sc2_dark_templar: 6,
  sc2_observer: 0,
  sc2_warp_prism: 1,
  sc2_immortal: 2,
  sc2_colossus: 3,
  sc2_disruptor: 4,
  sc2_phoenix: 0,
  sc2_oracle: 1,
  sc2_void_ray: 2,
  sc2_tempest: 3,
  sc2_carrier: 4,
}

// Authentic StarCraft II 3.1.4 `UnitData.xml` research slots (row * 5 + col) by upgrade family.
export const SC2_RESEARCH_SLOTS: Readonly<Record<string, number>> = {
  // Terran
  combat_shield: 0,
  stimpack: 1,
  concussive_shells: 2,
  reaper_flight: 3,
  marauder_mirror_armor: 4,
  infernal_preigniter: 0,
  cloaking_field: 4,
  personal_cloaking: 0,
  weapon_refit: 0,
  infantry_weapons_1: 0,
  infantry_armor_1: 1,
  hisec_autotracking: 5,
  building_armor: 7,
  vehicle_weapons_1: 0,
  vehicle_plating_1: 1,
  ship_weapons_1: 5,
  // Zerg
  pneumatized_carapace: 5,
  metabolic_boost: 0,
  adrenal_glands: 1,
  CentrificalHooks: 0,
  glial_reconstitution: 0,
  grooved_spines: 0,
  muscular_augments: 1,
  chitinous_plating: 0,
  zerg_melee_1: 0,
  zerg_missile_1: 1,
  zerg_carapace_1: 2,
  zerg_flyer_attack_1: 0,
  zerg_flyer_carapace_1: 1,
  // Protoss
  protoss_ground_weapons_1: 0,
  protoss_ground_armor_1: 1,
  protoss_shields_1: 2,
  protoss_air_weapons_1: 0,
  protoss_air_armor_1: 1,
  warpgate_research: 10,
  charge: 0,
  blink_tech: 1,
  resonating_glaives: 2,
  psi_storm_tech: 0,
  ObserverGraviticBooster: 0,
  GraviticDrive: 1,
  extended_thermal_lance: 2,
}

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
  morph_orbital: 'R',
  morph_planetary: 'T',
  calldown_mule: 'Z',
  extra_supplies: 'C',
  scanner_sweep: 'V',
  lower_depot: 'Z',
  raise_depot: 'Z',
  unload_all: 'V',
  salvage_bunker: 'B',
  build_tech_lab: 'Z',
  build_reactor: 'C',
  lift_off: 'B',
  land_building: 'B',
  morph_lair: 'Z',
  morph_hive: 'Z',
  morph_greater_spire: 'Z',
  spread_creep_tumor: 'Z',
  uproot_crawler: 'Z',
  root_crawler: 'Z',
  chrono_boost: 'Z',
  morph_warpgate: 'Z',
  morph_gateway: 'C',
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
  sentinel_missile: 'T',
  medivac_heal: 'E',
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
  const std = preset === 'standard'
  return [
    {key: std ? 'M' : 'Q', id: 'move', slot: 0, label: '移动', tip: '直接前往目的地（平时亦可直接右键移动）'},
    {key: std ? 'S' : 'W', id: 'stop', slot: 1, label: '停止', tip: '停止移动与当前交火指令'},
    {key: std ? 'H' : 'E', id: 'hold', slot: 2, label: '坚守', tip: '原地迎敌，不追击'},
    {key: std ? 'P' : 'R', id: 'patrol', slot: 3, label: '巡逻', tip: '在起点与目标点往返巡逻，遇敌交战', iconKey: 'patrol'},
    {key: std ? 'A' : 'T', id: 'advance', slot: 4, label: '攻击移动', tip: '向目标前进，沿途迎敌'},
  ]
}

export function ugcCombatOrdersForPreset(preset: HotkeyPreset): Control[] {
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
  const std = preset === 'standard'
  return [
    {key: std ? 'M' : 'Q', id: 'move', slot: 0, label: '移动', tip: '直接前往目的地'},
    {key: std ? 'S' : 'W', id: 'stop', slot: 1, label: '停止', tip: '停止采集或移动'},
    {key: std ? 'H' : 'E', id: 'hold', slot: 2, label: '坚守', tip: '原地待命'},
    {key: std ? 'P' : 'R', id: 'patrol', slot: 3, label: '巡逻', tip: '往返巡逻', iconKey: 'patrol'},
    {key: std ? 'A' : 'T', id: 'advance', slot: 4, label: '攻击', tip: '向目标移动或攻击'},
  ]
}

export function medicOrdersForPreset(preset: HotkeyPreset): Control[] {
  const std = preset === 'standard'
  return [
    {key: std ? 'M' : 'Q', id: 'move', slot: 0, label: '移动', tip: '移动到指定位置'},
    {key: std ? 'S' : 'W', id: 'stop', slot: 1, label: '停止', tip: '停止移动，清除优先目标，恢复自动治疗'},
    {key: std ? 'H' : 'E', id: 'hold', slot: 2, label: '坚守', tip: '留在原地，自动治疗范围内的友军'},
    {key: std ? 'P' : 'R', id: 'patrol', slot: 3, label: '巡逻', tip: '在起点与目标点之间往返救治', iconKey: 'patrol'},
    {key: std ? 'A' : 'T', id: 'advance', slot: 4, label: '推进', tip: '向指定地点推进，沿途停下救治伤员'},
  ]
}

export function medicHealKey(preset: HotkeyPreset): string {
  return preset === 'standard' ? 'E' : 'Z'
}

export function workerRootKeys(preset: HotkeyPreset) {
  if (preset === 'standard') {
    return {basic: 'B', advanced: 'V', gather: 'G', repair: 'R', halt: 'T', cargo: 'C'} as const
  }
  return {basic: 'Z', advanced: 'C', gather: 'A', repair: 'V', halt: 'N', cargo: 'S'} as const
}

export function buildSubmenuKey(kind: Kind, index: number, preset: HotkeyPreset, fallback: string, slot?: number): string {
  if (preset === 'standard') return STANDARD_BUILD_KEYS[kind] ?? fallback
  if (slot !== undefined && slot >= 0 && slot < SC2_GRID_POS_KEYS.length) return SC2_GRID_POS_KEYS[slot]
  return GRID_BUILD_SLOTS[index] ?? fallback
}

export function trainSlotKey(
  _buildingKind: Kind,
  unitKind: Kind,
  index: number,
  preset: HotkeyPreset,
  fallback: string,
  slot?: number,
): string {
  if (preset === 'standard') return STANDARD_TRAIN_KEYS[unitKind] ?? fallback
  const resolvedSlot = slot ?? SC2_TRAIN_SLOTS[unitKind] ?? index
  return SC2_GRID_POS_KEYS[resolvedSlot] ?? fallback
}

export function buildingAbilityKey(abilityId: string, preset: HotkeyPreset, fallback: string, slot?: number): string {
  if (preset === 'standard') return STANDARD_BUILDING_ABILITY_KEYS[abilityId] ?? fallback
  if (slot !== undefined && slot >= 0 && slot < SC2_GRID_POS_KEYS.length) return SC2_GRID_POS_KEYS[slot]
  return GRID_BUILDING_ABILITY_KEYS[abilityId] ?? fallback
}

export function researchSlotKey(
  _buildingKind: Kind,
  upgradeId: string,
  index: number,
  _attachedToProducer: boolean,
  preset: HotkeyPreset,
  fallback: string,
  slot?: number,
): string {
  if (preset === 'standard') return STANDARD_UPGRADE_KEYS[upgradeId] ?? fallback
  const family = upgradeId.replace(/_[23]$/, '_1')
  const resolvedSlot = slot ?? SC2_RESEARCH_SLOTS[family] ?? SC2_RESEARCH_SLOTS[upgradeId] ?? index
  return SC2_GRID_POS_KEYS[resolvedSlot] ?? fallback
}

export function rallyKeyForPreset(preset: HotkeyPreset, usedKeys: Set<string>): string {
  if (preset === 'standard') {
    return allocateUniqueKey('Y', usedKeys, ['G', 'R', 'N'])
  }
  return allocateUniqueKey('G', usedKeys, ['C', 'N', 'Y'])
}

// Authentic StarCraft II 3.1.4 `UnitData.xml` Row 2 column (0..3 -> slot 10..13).
const ABILITY_ROW2_COLUMNS: Readonly<Record<string, number>> = {
  emp_round: 1,
  morph_hellbat: 1,
  burrow_mine: 1,
  unburrow_mine: 2,
  sentinel_missile: 0,
  burrow_down: 3,
  burrow_up: 3,
  tank_mode: 1,
  assault_mode: 1,
  afterburners: 1,
  liberator_aa_mode: 1,
  anti_armor_missile: 2,
  tactical_jump: 1,
  burrow_lurker: 1,
  unburrow_lurker: 2,
  generate_creep: 1,
  stop_generate_creep: 1,
  morph_brood_lord: 1,
  spawn_larva: 1,
  transfusion: 2,
  fungal_growth: 1,
  abduct: 1,
  blinding_cloud: 2,
  guardian_shield: 1,
  psi_storm: 1,
  archon_warp: 3,
  warp_prism_transport_mode: 1,
  unload_all: 3,
  ghost_deploy: 3,
  ghost_pack: 3,
}

const REVERSE_OF: Readonly<Record<string, string>> = {
  ghost_pack: 'ghost_deploy',
  unburrow_mine: 'burrow_mine',
  burrow_up: 'burrow_down',
  stop_generate_creep: 'generate_creep',
  root_crawler: 'uproot_crawler',
}

function abilityColumn(kind: Kind, id: string): number {
  if (id === 'cloak_toggle') return kind === 'sc2_ghost' ? 2 : 0
  return ABILITY_ROW2_COLUMNS[id] ?? 0
}

export function ghostStanceKey(preset: HotkeyPreset = 'grid', mixedPack = false): string {
  if (preset === 'standard') return mixedPack ? 'Z' : 'V'
  return mixedPack ? 'Shift+B' : SC2_GRID_POS_KEYS[13]
}

/** A mixed same-kind selection can expose both directions of a toggle.
 * When both actions share the same Row 2 column (e.g. Ghost deploy/pack, Overlord creep, Crawler root),
 * keep the primary action on Row 2 (`10 + col`) and place the inverse directly above it on Row 1 (`5 + col`).
 * Actions that already occupy distinct native columns in SC2 (e.g. Widow Mine burrow (2,1) vs unburrow (2,2))
 * stay in their native Row 2 slots with distinct keys. */
export function unitAbilityBindings(
  kind: Kind, abilities: ReadonlyMap<string, Sc2AbilitySpec>, preset: HotkeyPreset,
) {
  return [...abilities.values()].map(ab => {
    const column = abilityColumn(kind, ab.id)
    const forward = REVERSE_OF[ab.id]
    const sameColConflict = !!forward && abilities.has(forward) && abilityColumn(kind, forward) === column
    const slot = (sameColConflict ? 5 : 10) + column
    let key: string
    if (ab.id === 'ghost_deploy' || ab.id === 'ghost_pack') {
      key = ghostStanceKey(preset, sameColConflict)
    } else if (preset === 'standard') {
      key = STANDARD_UNIT_ABILITY_KEYS[ab.id] ?? ab.key
      if (sameColConflict && STANDARD_UNIT_ABILITY_KEYS[forward] === key) key = 'Shift+' + key
    } else {
      key = (sameColConflict ? 'Shift+' : '') + SC2_GRID_POS_KEYS[10 + column]
    }
    return {ab, key, slot}
  }).sort((a, b) => a.slot - b.slot)
}
