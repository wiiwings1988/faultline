import type { Wc3Kind } from './wc3-ids.generated.ts'
import type { Sc2Attribute, Sc2WeaponSpec } from './weapon-spec.ts'
export const WC3_RACES = ['wc_human','wc_orc','wc_undead','wc_nightelf'] as const
export type Wc3Race = typeof WC3_RACES[number]
export interface Wc3Weapon extends Sc2WeaponSpec {
  slot: 1 | 2
  enabled: boolean
  targetsRaw: readonly string[]
  splashTargets: readonly string[]
  halfFactor: number
  quarterFactor: number
  targetCount: number
  damageLoss: number
  spillDist: number
  spillRadius: number
  dice: number
  sides: number
  minRange: number
  attackType: string
  weaponType: string
  minDamage: number
  maxDamage: number
  damagePoint: number
  missileSpeed: number
}

export interface Wc3UnitSpec {
  id: Wc3Kind
  rawcode: string
  name: string
  nameEn: string
  race?: Wc3Race
  r: number
  hp: number
  armor: number
  armorPerUpgrade: number
  upgrades: readonly string[]
  autoCast: string | null
  armorType: string
  energyStart: number
  energyMax: number
  cost: number
  gas: number
  time: number
  repairCost: number
  repairLumber: number
  repairTime: number
  stockMax: number
  stockInitial: number
  stockStartSec: number
  stockRegenSec: number
  deathFlags: number
  castPointSec: number
  pathTexture: string
  cargoSize: number
  pop: number
  cap: number
  speed: number
  walkSpeed: number
  runSpeed: number
  hoverHeight: number
  blendTime: number
  sight: number
  sightNight: number
  acquire: number
  flying: boolean
  building: boolean
  detector: boolean
  detectorRange?: number
  detectorUpgrade?: string
  permanentCloak?: boolean
  cargoCap?: number
  attributes: readonly Sc2Attribute[]
  armorGroup: 'building' | 'none'
  weapons: readonly Wc3Weapon[]
  weaponSlots: readonly Wc3Weapon[]
  prereq: readonly Wc3Kind[]
  modelKey: string
  animationTags: readonly string[]
  modelScale: number
  voiceKey: string
  hero: boolean
  neutral: boolean
  worker: boolean
  ancient: boolean
  undead: boolean
  regen: number
  regenType: string
  manaRegen: number
  level: number
  heroAttributes: {
    primary: string
    str: number
    int: number
    agi: number
    strPlus: number
    intPlus: number
    agiPlus: number
  } | null
}

export interface Wc3Dependencies {
  alternatives: readonly Wc3Kind[]
  heroRequirements?: readonly (readonly string[])[]
  trains: readonly Wc3Kind[]
  builds: readonly Wc3Kind[]
  upgradesTo: readonly Wc3Kind[]
  sellUnits: readonly Wc3Kind[]
  requires: readonly Wc3Kind[]
  sellItems: readonly string[]
  makeItems: readonly string[]
  researches: readonly string[]
  abilities: readonly string[]
  heroAbilities: readonly string[]
}

export interface Wc3Roster {
  worker: Wc3Kind
  base: Wc3Kind
  kinds: readonly Wc3Kind[]
  heroes: readonly Wc3Kind[]
}

interface Wc3Record {
  id: string
  name: string
  nameEn: string
  nameZh: string
  cost: number
  gas: number
  time: number
}

export interface Wc3AbilityLevel {
  level: number
  cooldownSec: number
  manaCost: number
  castRange: number
  area: number
  durationSec: number
  heroDurationSec: number
  castTimeSec: number
  targets: string[]
  buffs: string[]
  effects: string[]
  unitId: string | null
  data: Partial<Record<string, string | number>>
}

export interface Wc3Ability extends Wc3Record {
  requires: readonly string[]
  animationNames: readonly string[]
  race: string
  code: string
  hotkey: string | null
  isHeroAbility: boolean
  isItemAbility: boolean
  reqLevel: number
  levelSkip: number
  levels: number
  levelStats: readonly Wc3AbilityLevel[]
}

export interface Wc3Upgrade extends Wc3Record {
  rankNames: readonly string[]
  requirements?: readonly (readonly string[])[]
  race: string
  maxLevel: number
  goldBase: number
  goldIncrement: number
  lumberBase: number
  lumberIncrement: number
  timeBaseSec: number
  timeIncrementSec: number
  effects: readonly { effect: string, base: number, mod: number, code: string }[]
}

export interface Wc3Item extends Wc3Record {
  hotkey: string | null
  class: string
  level: number
  oldLevel: number
  goldCost: number
  lumberCost: number
  uses: number
  prio: number
  usable: boolean
  perishable: boolean
  droppable: boolean
  pawnable: boolean
  sellable: boolean
  powerup: boolean
  stockMax: number
  stockRegenSec: number
  stockStartSec: number
  cooldownGroup: string | null
  abilities: readonly string[]
}
