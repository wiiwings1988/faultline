// PLACEHOLDER_SC2: campaign models and voice banks. Keep seat, training and replay slot identifiers stable.
// The prototype remains a fallback for silhouettes without an authored campaign clip.
export interface HeroAction {
  id: string
  name: string
  description: string
  icon?: string
  targeting: 'instant' | 'point' | 'unit'
  aim?: 'ally' | 'enemy' | 'either' | 'point' | 'self' | 'passive'
  range?: number
  radius?: number
  indicatorId?: string
  pathLength?: number
  minRange?: number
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
  scForm?: 'odin'|'dragoon'|'brutalisk'|'leviathan'|'hyperion'
  scRadar?: {x:number,y:number}[]
  castWindup?: number
  netted?: 'Aens'|'Aweb'|'ACen'
  chemicalRage?: boolean
  defending?: boolean
  avatar?: boolean
  spinning?: boolean
  auraIds?: string[]
  auraRecipient?: true
  spikedCarapace?: true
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
  passives?: {id: string, name: string, description: string, level: number, icon?: string}[]
  actions: HeroAction[]
}

export const SC_HERO_UNIT_KINDS = [
  'scx_hero_marshal', 'scx_hero_bastion', 'scx_hero_shade', 'scx_hero_cinder',
  'scx_hero_thorn', 'scx_hero_matron', 'scx_hero_mind', 'scx_hero_ram',
  'scx_hero_vow', 'scx_hero_flicker', 'scx_hero_oracle', 'scx_hero_weaver',
] as const
export const SC_HERO_BUILDINGS = [
  'scx_officer_corps', 'scx_supply_post',
  'scx_brood_cradle', 'scx_nutrient_vault',
  'scx_memory_spire', 'scx_prism_vault',
] as const
const supportKinds = ['scx_trooper','scx_hyperion','scx_ling','scx_hunter','scx_emitter','scx_pod','scx_mine','scx_tumor'] as const
export const SC_HERO_ALL_KINDS = [...SC_HERO_UNIT_KINDS, ...SC_HERO_BUILDINGS,...supportKinds] as const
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
  heroAttributes: {primary:'STR'|'INT'|'AGI',str:number,agi:number,int:number,strPlus:number,agiPlus:number,intPlus:number}
  minDamage:number
  maxDamage:number
  damagePoint:number
  regen:number
  damage: number
  range: number
  cd: number
  abilities: [string, string, string, string]
}

const designs: Record<ScHeroKind, ScHeroDesign> = {
  scx_hero_marshal: {
    name: '雷诺', race:'terran', prototype:'sc2_marine', tint:'#ffd17f', modelScale:1,
    attributes:["Biological","Light"], r:14, hp:550, armor:3.7, shields:0,
    speed:112.5, energyMax:240, damage:26, minDamage:22, maxDamage:30, range:210, cd:2.25, damagePoint:0.3, regen:0.25,
    heroAttributes:{primary:'AGI',str:18,agi:19,int:16,strPlus:2.1,agiPlus:1.7,intPlus:2.2},
    abilities:['scx_marshal_q','scx_marshal_w','scx_marshal_e','scx_marshal_r'],
  },
  scx_hero_bastion: {
    name: '泰凯斯', race:'terran', prototype:'sc2_marauder', tint:'#ff965b', modelScale:1,
    attributes:["Biological","Armored"], r:16, hp:675, armor:2, shields:0,
    speed:108.75, energyMax:225, damage:21, minDamage:18, maxDamage:24, range:135, cd:1.6, damagePoint:0.25, regen:0.25,
    heroAttributes:{primary:'STR',str:23,agi:12,int:15,strPlus:2.9,agiPlus:1.6,intPlus:1.5},
    abilities:['scx_bastion_q','scx_bastion_w','scx_bastion_e','scx_bastion_r'],
  },
  scx_hero_shade: {
    name: '诺娃', race:'terran', prototype:'sc2_ghost', tint:'#80cfff', modelScale:1,
    attributes:["Biological","Light","Psionic"], r:13, hp:475, armor:3, shields:0,
    speed:116.25, energyMax:270, damage:27, minDamage:23, maxDamage:31, range:225, cd:2.4, damagePoint:0.4, regen:0.25,
    heroAttributes:{primary:'AGI',str:15,agi:20,int:18,strPlus:1.8,agiPlus:1.8,intPlus:2.4},
    abilities:['scx_shade_q','scx_shade_w','scx_shade_e','scx_shade_r'],
  },
  scx_hero_cinder: {
    name: '蒙斯克', race:'terran', prototype:'sc2_firebat', tint:'#ffc469', modelScale:1,
    attributes:["Mechanical","Armored"], r:22, hp:500, armor:2.9, shields:0,
    speed:105, energyMax:315, damage:24, minDamage:21, maxDamage:27, range:187.5, cd:2.15, damagePoint:0.35, regen:0.25,
    heroAttributes:{primary:'INT',str:17,agi:13,int:21,strPlus:2,agiPlus:1.1,intPlus:2.9},
    abilities:['scx_cinder_q','scx_cinder_w','scx_cinder_e','scx_cinder_r'],
  },
  scx_hero_thorn: {
    name: '凯瑞甘', race:'zerg', prototype:'sc2_hydralisk', tint:'#f092f5', modelScale:1,
    attributes:["Biological","Light","Psionic"], r:15, hp:575, armor:3.3, shields:0,
    speed:120, energyMax:225, damage:32, minDamage:24, maxDamage:40, range:42, cd:1.85, damagePoint:0.3, regen:0.38,
    heroAttributes:{primary:'AGI',str:19,agi:21,int:15,strPlus:2.35,agiPlus:1.7,intPlus:1.95},
    abilities:['scx_thorn_q','scx_thorn_w','scx_thorn_e','scx_thorn_r'],
  },
  scx_hero_matron: {
    name: '扎加拉', race:'zerg', prototype:'sc2_queen', tint:'#e78acd', modelScale:1,
    attributes:["Biological","Light","Psionic"], r:18, hp:525, armor:2.2, shields:0,
    speed:112.5, energyMax:300, damage:24, minDamage:21, maxDamage:27, range:187.5, cd:2.15, damagePoint:0.35, regen:0.38,
    heroAttributes:{primary:'INT',str:17,agi:14,int:20,strPlus:2.1,agiPlus:1.1,intPlus:2.8},
    abilities:['scx_matron_q','scx_matron_w','scx_matron_e','scx_matron_r'],
  },
  scx_hero_mind: {
    name: '阿巴瑟', race:'zerg', prototype:'sc2_infestor', tint:'#b3f894', modelScale:1,
    attributes:["Biological","Light","Psionic"], r:19, hp:500, armor:2.2, shields:0,
    speed:108.75, energyMax:315, damage:23, minDamage:20, maxDamage:26, range:187.5, cd:2.2, damagePoint:0.45, regen:0.38,
    heroAttributes:{primary:'INT',str:16,agi:14,int:21,strPlus:1.9,agiPlus:1,intPlus:3.1},
    abilities:['scx_mind_q','scx_mind_w','scx_mind_e','scx_mind_r'],
  },
  scx_hero_ram: {
    name: '德哈卡', race:'zerg', prototype:'sc2_ultralisk', tint:'#ffa576', modelScale:1,
    attributes:["Biological","Armored"], r:23, hp:725, armor:2.3, shields:0,
    speed:108.75, energyMax:225, damage:31, minDamage:26, maxDamage:36, range:48, cd:2.1, damagePoint:0.4, regen:0.38,
    heroAttributes:{primary:'STR',str:25,agi:11,int:15,strPlus:3.1,agiPlus:1.4,intPlus:1.5},
    abilities:['scx_ram_q','scx_ram_w','scx_ram_e','scx_ram_r'],
  },
  scx_hero_vow: {
    name: '阿塔尼斯', race:'protoss', prototype:'sc2_zealot', tint:'#ffdd91', modelScale:1,
    attributes:["Biological","Light","Psionic"], r:16, hp:500, armor:2.9, shields:125,
    speed:112.5, energyMax:255, damage:29, minDamage:24, maxDamage:34, range:37.5, cd:2.1, damagePoint:0.35, regen:0,
    heroAttributes:{primary:'STR',str:22,agi:13,int:17,strPlus:2.7,agiPlus:1.5,intPlus:1.8},
    abilities:['scx_vow_q','scx_vow_w','scx_vow_e','scx_vow_r'],
  },
  scx_hero_flicker: {
    name: '泽拉图', race:'protoss', prototype:'sc2_dark_templar', tint:'#9deeda', modelScale:1,
    attributes:["Biological","Light","Psionic"], r:14, hp:425, armor:3.6, shields:100,
    speed:120, energyMax:240, damage:33, minDamage:24, maxDamage:42, range:37.5, cd:1.85, damagePoint:0.3, regen:0,
    heroAttributes:{primary:'AGI',str:17,agi:22,int:16,strPlus:2,agiPlus:1.8,intPlus:2.2},
    abilities:['scx_flicker_q','scx_flicker_w','scx_flicker_e','scx_flicker_r'],
  },
  scx_hero_oracle: {
    name: '塔萨达尔', race:'protoss', prototype:'sc2_high_templar', tint:'#9de4ff', modelScale:1,
    attributes:["Biological","Light","Psionic"], r:14, hp:350, armor:2.8, shields:100,
    speed:112.5, energyMax:315, damage:26, minDamage:23, maxDamage:29, range:225, cd:2.25, damagePoint:0.45, regen:0,
    heroAttributes:{primary:'INT',str:14,agi:16,int:21,strPlus:1.8,agiPlus:1,intPlus:3.2},
    abilities:['scx_oracle_q','scx_oracle_w','scx_oracle_e','scx_oracle_r'],
  },
  scx_hero_weaver: {
    name: '菲尼克斯', race:'protoss', prototype:'sc2_zealot', tint:'#f7c572', modelScale:1,
    attributes:["Biological","Armored"], r:16, hp:500, armor:2.2, shields:150,
    speed:112.5, energyMax:210, damage:30, minDamage:25, maxDamage:35, range:37.5, cd:2.05, damagePoint:0.35, regen:0,
    heroAttributes:{primary:'STR',str:23,agi:14,int:14,strPlus:2.9,agiPlus:1.6,intPlus:1.5},
    abilities:['scx_weaver_q','scx_weaver_w','scx_weaver_e','scx_weaver_r'],
  },
}

const facilities = {
  scx_officer_corps: ['terran', '军官祭坛', 'sc2_ghost_academy', '#ffcf8c', 'recruit'],
  scx_supply_post: ['terran', '战地军需站', 'sc2_engineering_bay', '#9de9c5', 'supply'],
  scx_brood_cradle: ['zerg', '主宰祭坛', 'sc2_infestation_pit', '#f1a186', 'recruit'],
  scx_nutrient_vault: ['zerg', '营养囊室', 'sc2_evolution_chamber', '#9add89', 'supply'],
  scx_memory_spire: ['protoss', '英灵祭坛', 'sc2_templar_archive', '#ffe799', 'recruit'],
  scx_prism_vault: ['protoss', '相位补给库', 'sc2_forge', '#8bebff', 'supply'],
} as const

// Warcraft rules only. Use the local melee altar and racial hero budgets.
// The first hero remains free in the match economy, including tavern hires.
// Eight 20 Hz ticks, rounding the mean of the 16 altar hero cast points.
const heroBudget = {cost:400,gas:100,time:55,pop:5,energyStart:100,castPointSec:.4} as const
const altarBudget = {cost:180,gas:50,time:60} as const

function heroSpec(id: ScHeroKind) {
  const d = designs[id]
  return {
    ...d, id, ...heroBudget, cap: 0,
    attributes: [...d.attributes, 'Heroic' as const], armorGroup: 'none' as const,
    sight: 675, flying: false, building: false, hero: true,
    weapons: [{
      id: id + '_attack', name: d.name + ' · 普攻', damage: d.damage, attacks: 1, range: d.range, cd: d.cd,
      target: d.range < 100 ? 'ground' as const : 'both' as const, upgradeGroup: 'none' as const,
    }],
    modelKey: id, voiceKey: id,
  }
}
function facilitySpec(id: ScFacilityKind) {
  const [race, name, prototype, tint, role] = facilities[id]
  const recruit = role === 'recruit'
  return {
    id, name, race, prototype, tint, role, modelScale: recruit ? (race==='protoss'?1.53:race==='zerg' ? .78 : .86) : 1.08,
    modelKey: recruit ? id : prototype.slice(4),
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
// Independent combat records avoid inheriting production, XML abilities or base army upgrades.
function support(id:typeof supportKinds[number],name:string,race:ScHeroRace,modelKey:string,r:number,hp:number,armor:number,
  speed=0,damage=0,cd=1,range=0,target:'ground'|'both'='both') {
  const building=speed===0, flying=id==='scx_hyperion'
  const attributes:(ScHeroAttribute|'Summoned')[]=[race==='zerg'?'Biological':id==='scx_trooper'?'Biological':'Mechanical','Summoned']
  if(building) attributes.push('Structure')
  return {id,name,race,modelKey,attributes,r,hp,armor,speed,building,flying,cap:0,pop:0,cost:0,gas:0,time:0,sight:building?95:250,
    voiceKey:building?undefined:flying?'battlecruiser':modelKey,armorGroup:'none' as const,
    weapons:damage?[{id:id+'_attack',name,damage,attacks:1,range,cd,target,upgradeGroup:'none' as const}]:[]}
}
const supportSpecs = {
  scx_trooper:support('scx_trooper','帝国征召兵','terran','marine',11,175,0,105,10,1.5,150),
  scx_hyperion:support('scx_hyperion','休伯利安号','terran','scx_hyperion',32,1100,3,24,43,1,165),
  scx_ling:support('scx_ling','临时跳虫','zerg','zergling',9,115,0,135,7,.95,28,'ground'),
  scx_hunter:support('scx_hunter','临时刺蛇','zerg','hydralisk',13,205,1,105,16,1.35,165),
  scx_emitter:support('scx_emitter','灵能发射器','terran','sensor_tower',22,550,2),
  scx_pod:support('scx_pod','战地虫卵','zerg','egg',14,140,0),
  scx_mine:support('scx_mine','剧毒巢穴','zerg','baneling',10,65,0),
  scx_tumor:support('scx_tumor','育母菌毯肿瘤','zerg','creep_tumor',12,100,0),
}
export const SC_HERO_ALL_SPECS = {...SC_HERO_SPECS, ...SC_HERO_FACILITIES,...supportSpecs}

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
