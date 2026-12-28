// PLACEHOLDER_SC2: the local build reuses existing meshes, skeletons, and voices.
// The hero and facility IDs have their own balance, abilities and build queues.
export interface HeroAction {
  id: string
  name: string
  description: string
  icon?: string
  targeting: 'instant' | 'point' | 'unit'
  aim?: 'ally' | 'enemy' | 'either' | 'point' | 'self' | 'passive'
  range?: number
  radius?: number
  cost: number
  cd: number
  disabled?: string
  level?: number
}

export interface HeroLoot {
  id: number
  x: number
  y: number
  item: string
  name: string
  expires: number
}

export interface HeroView {
  castWindup?: number
  netted?: 'Aens'|'Aweb'|'ACen'
  chemicalRage?: boolean
  defending?: boolean
  avatar?: boolean
  spinning?: boolean
  auraIds?: string[]
  /** Only visible buff/debuff categories; never the source or magnitude. */
  effectMarks?: string[]
  immolation?: boolean
  manaShield?: boolean
  wieldingTree?: boolean
  polymorph?: 'wc3_npig'|'wc3_nshe'|'wc3_nshf'|'wc3_nalb'
  level?: number
  xp?: number
  nextXp?: number
  points?: number
  inventory?: string[]
  // Only the owner receives the bag, progression and combat attributes.
  bag?: {capacity: number, slots: {id:string, charges:number}[]}
  attributes?: {strength:number, agility:number, intellect:number}
  levelStartXp?: number
  actions: HeroAction[]
}

export const SC_HERO_UNIT_KINDS = [
  'scx_hero_marshal', 'scx_hero_bastion', 'scx_hero_shade', 'scx_hero_cinder',
  'scx_hero_ram', 'scx_hero_thorn', 'scx_hero_matron', 'scx_hero_mind',
  'scx_hero_vow', 'scx_hero_flicker', 'scx_hero_oracle', 'scx_hero_weaver',
] as const
export const SC_HERO_BUILDINGS = [
  'scx_officer_corps', 'scx_supply_post',
  'scx_brood_cradle', 'scx_nutrient_vault',
  'scx_memory_spire', 'scx_prism_vault',
] as const
export const SC_HERO_ALL_KINDS = [...SC_HERO_UNIT_KINDS, ...SC_HERO_BUILDINGS] as const
export type ScHeroKind = typeof SC_HERO_UNIT_KINDS[number]
export type ScFacilityKind = typeof SC_HERO_BUILDINGS[number]
export type ScHeroRace = 'terran' | 'zerg' | 'protoss'
type ScHeroAttribute = 'Biological' | 'Mechanical' | 'Armored' | 'Massive' | 'Light' | 'Psionic' | 'Heroic' | 'Structure'

const heroKinds = new Set<string>(SC_HERO_UNIT_KINDS)
const facilityKinds = new Set<string>(SC_HERO_BUILDINGS)
export function isScHeroKind(kind: string): kind is ScHeroKind { return heroKinds.has(kind) }
export function isScFacilityKind(kind: string): kind is ScFacilityKind { return facilityKinds.has(kind) }

type ScHeroDesign = {
  name: string
  race: ScHeroRace
  prototype: `sc2_${string}`
  tint: string
  modelScale: number
  attributes: ScHeroAttribute[]
  r: number
  hp: number
  armor: number
  shields: number
  speed: number
  energyMax: number
  damage: number
  range: number
  cd: number
  abilities: [string, string, string, string]
}

const designs: Record<ScHeroKind, ScHeroDesign> = {
  scx_hero_marshal: {
    name: '前线督军', race: 'terran', prototype: 'sc2_marine', tint: '#ffc978', modelScale: 1.36,
    attributes: ['Biological', 'Light'], r: 16, hp: 610, armor: 3, shields: 0,
    speed: 113, energyMax: 280, damage: 20, range: 176, cd: .88,
    abilities: ['burst', 'rally', 'fieldKit', 'barrage'],
  },
  scx_hero_bastion: {
    name: '铁壁', race: 'terran', prototype: 'sc2_marauder', tint: '#f6b48d', modelScale: 1.27,
    attributes: ['Biological', 'Armored'], r: 23, hp: 780, armor: 5, shields: 0,
    speed: 103, energyMax: 240, damage: 34, range: 170, cd: 1.45,
    abilities: ['shockRound', 'bunkerShield', 'hull', 'seismic'],
  },
  scx_hero_shade: {
    name: '夜哨', race: 'terran', prototype: 'sc2_ghost', tint: '#82dbc9', modelScale: 1.32,
    attributes: ['Biological', 'Psionic'], r: 18, hp: 505, armor: 2, shields: 0,
    speed: 128, energyMax: 390, damage: 32, range: 207, cd: 1.42,
    abilities: ['railShot', 'shroud', 'recon', 'blackout'],
  },
  scx_hero_cinder: {
    name: '炉心', race: 'terran', prototype: 'sc2_firebat', tint: '#ff835a', modelScale: 1.25,
    attributes: ['Biological', 'Armored'], r: 20, hp: 735, armor: 4, shields: 0,
    speed: 109, energyMax: 305, damage: 26, range: 80, cd: 1.14,
    abilities: ['fireline', 'cleanBurn', 'thermal', 'flashover'],
  },
  scx_hero_ram: {
    name: '裂山兽', race: 'zerg', prototype: 'sc2_ultralisk', tint: '#e3a96e', modelScale: 1.18,
    attributes: ['Biological', 'Armored', 'Massive'], r: 40, hp: 865, armor: 5, shields: 0,
    speed: 111, energyMax: 225, damage: 42, range: 35, cd: 1.58,
    abilities: ['charge', 'carapace', 'crush', 'stampede'],
  },
  scx_hero_thorn: {
    name: '棘刃', race: 'zerg', prototype: 'sc2_hydralisk', tint: '#f2bc78', modelScale: 1.3,
    attributes: ['Biological', 'Light'], r: 20, hp: 580, armor: 3, shields: 0,
    speed: 119, energyMax: 290, damage: 23, range: 186, cd: .98,
    abilities: ['acid', 'pin', 'barbs', 'quills'],
  },
  scx_hero_matron: {
    name: '育母', race: 'zerg', prototype: 'sc2_queen', tint: '#dd9cd2', modelScale: 1.22,
    attributes: ['Biological', 'Psionic'], r: 26, hp: 665, armor: 3, shields: 0,
    speed: 107, energyMax: 360, damage: 29, range: 170, cd: 1.4,
    abilities: ['mend', 'nest', 'nurture', 'hatchWave'],
  },
  scx_hero_mind: {
    name: '寄梦者', race: 'zerg', prototype: 'sc2_infestor', tint: '#a4d870', modelScale: 1.25,
    attributes: ['Biological', 'Psionic'], r: 23, hp: 525, armor: 2, shields: 0,
    speed: 113, energyMax: 415, damage: 21, range: 177, cd: 1.19,
    abilities: ['spores', 'leech', 'scoutSpore', 'hiveMind'],
  },
  scx_hero_vow: {
    name: '执誓者', race: 'protoss', prototype: 'sc2_zealot', tint: '#ffdd84', modelScale: 1.28,
    attributes: ['Biological', 'Light'], r: 21, hp: 475, armor: 4, shields: 260,
    speed: 123, energyMax: 265, damage: 31, range: 26, cd: 1.12,
    abilities: ['lunge', 'oath', 'riposte', 'sunblade'],
  },
  scx_hero_flicker: {
    name: '隙行者', race: 'protoss', prototype: 'sc2_stalker', tint: '#aa97ff', modelScale: 1.23,
    attributes: ['Mechanical', 'Armored'], r: 24, hp: 395, armor: 3, shields: 210,
    speed: 128, energyMax: 305, damage: 32, range: 196, cd: 1.36,
    abilities: ['phaseStep', 'phaseLance', 'overcharge', 'collapse'],
  },
  scx_hero_oracle: {
    name: '星谕师', race: 'protoss', prototype: 'sc2_high_templar', tint: '#95ebff', modelScale: 1.34,
    attributes: ['Biological', 'Psionic'], r: 17, hp: 335, armor: 2, shields: 168,
    speed: 107, energyMax: 445, damage: 24, range: 187, cd: 1.32,
    abilities: ['arc', 'nullWave', 'insight', 'tempest'],
  },
  scx_hero_weaver: {
    name: '织光者', race: 'protoss', prototype: 'sc2_sentry', tint: '#73ffcd', modelScale: 1.32,
    attributes: ['Mechanical', 'Psionic'], r: 19, hp: 360, armor: 3, shields: 225,
    speed: 115, energyMax: 395, damage: 18, range: 170, cd: 1.1,
    abilities: ['prism', 'mirrorHost', 'refraction', 'recall'],
  },
}

const facilities = {
  scx_officer_corps: ['terran', '军官学院', 'sc2_ghost_academy', '#ffcf8c', 'recruit'],
  scx_supply_post: ['terran', '战地军需站', 'sc2_engineering_bay', '#9de9c5', 'supply'],
  scx_brood_cradle: ['zerg', '主宰孵育巢', 'sc2_infestation_pit', '#f1a186', 'recruit'],
  scx_nutrient_vault: ['zerg', '营养囊室', 'sc2_evolution_chamber', '#9add89', 'supply'],
  scx_memory_spire: ['protoss', '英灵圣殿', 'sc2_templar_archive', '#ffe799', 'recruit'],
  scx_prism_vault: ['protoss', '相位补给库', 'sc2_forge', '#8bebff', 'supply'],
} as const

// Warcraft rules only. Use the local melee altar and racial hero budgets.
// The first hero remains free in the match economy, including tavern hires.
// Eight 20 Hz ticks, rounding the mean of the 16 altar hero cast points.
const heroBudget = {cost:400,gas:100,time:55,pop:5,energyStart:100,castPointSec:.4} as const
const altarBudget = {cost:180,gas:50,time:60} as const

function heroSpec(id: ScHeroKind) {
  const d = designs[id]
  const key = d.prototype.slice(4)
  return {
    ...d, id, ...heroBudget, cap: 0,
    attributes: [...d.attributes, 'Heroic' as const], armorGroup: 'none' as const,
    sight: 395, flying: false, building: false, hero: true,
    weapons: [{
      id: id + '_attack', name: d.name + ' · 普攻', damage: d.damage, attacks: 1, range: d.range, cd: d.cd,
      target: d.range < 100 ? 'ground' as const : 'both' as const, upgradeGroup: 'none' as const,
    }],
    modelKey: key, voiceKey: key,
  }
}
function facilitySpec(id: ScFacilityKind) {
  const [race, name, prototype, tint, role] = facilities[id]
  const recruit = role === 'recruit'
  return {
    id, name, race, prototype, tint, role, modelScale: recruit ? 1.14 : 1.08, modelKey: prototype.slice(4),
    r: recruit ? 48 : 40, hp: race === 'protoss' ? 500 : 850, shields: race === 'protoss' ? 350 : 0,
    armor: 4, armorGroup: 'building' as const,
    ...(recruit ? altarBudget : {cost:100,gas:10,time:22}),
    pop: 0, cap: 0, speed: 0, sight: 310, building: true, flying: false,
    hero: false, attributes: ['Structure', 'Armored', race === 'zerg' ? 'Biological' : 'Mechanical'] as const,
    weapons: [], abilities: [],
  }
}

export const SC_HERO_SPECS = Object.fromEntries(SC_HERO_UNIT_KINDS.map(id => [id, heroSpec(id)])) as
  Record<ScHeroKind, ReturnType<typeof heroSpec>>
export const SC_HERO_FACILITIES = Object.fromEntries(SC_HERO_BUILDINGS.map(id => [id, facilitySpec(id)])) as
  Record<ScFacilityKind, ReturnType<typeof facilitySpec>>
export const SC_HERO_ALL_SPECS = {...SC_HERO_SPECS, ...SC_HERO_FACILITIES}

const raceBuildings = new Map<string, readonly ScFacilityKind[]>()
const recruitable = new Map<string, readonly ScHeroKind[]>()
for (const id of SC_HERO_BUILDINGS) {
  const {race, role} = SC_HERO_FACILITIES[id]
  raceBuildings.set(race, [...raceBuildings.get(race) ?? [], id])
  if (role === 'recruit') {
    recruitable.set(id, SC_HERO_UNIT_KINDS.filter(kind => SC_HERO_SPECS[kind].race === race))
  }
}
export function scHeroBuildingsFor(race: string): readonly ScFacilityKind[] {
  return raceBuildings.get(race) ?? []
}
export function scHeroTrainList(building: string): readonly ScHeroKind[] {
  return recruitable.get(building) ?? []
}
