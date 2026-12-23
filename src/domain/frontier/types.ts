// Frontier Defense shared deterministic domain contracts (F0–F5).
// Pure TypeScript: zero DOM, Worker, wall-clock or unseeded randomness.

export const FRONTIER_HZ = 20
export const FRONTIER_MAP_WIDTH = 2400
export const FRONTIER_MAP_HEIGHT = 1800
export const FRONTIER_TERRAIN_MAP = 'storm' as const
export const FRONTIER_TERRAIN_ORIGIN = Object.freeze({x: 4320, y: 5280})
export const WALL_GRID = 48

export type FrontierPoint = {x: number, y: number}
export type FrontierMode = 'campaign' | 'endless'

export type FrontierMaterial =
  | 'rock'
  | 'metal'
  | 'water'
  | 'material'
  | 'alloy'
  | 'meds'
  | 'gear'
  | 'heavy'

export type FrontierStock = Record<FrontierMaterial, number>

export type FrontierBuildTab = 'civic' | 'industry' | 'defense'

export type FrontierBuildKind =
  | 'mine'
  | 'factory'
  | 'metalmine'
  | 'smelter'
  | 'biomed'
  | 'armory'
  | 'barracks'
  | 'habitat'
  | 'circulation'
  | 'water'
  | 'clinic'
  | 'powerplant'
  | 'wind'
  | 'battery'
  | 'wall'
  | 'gate'
  | 'turret'

export type FrontierBuildingKind = 'hq' | FrontierBuildKind
export type FrontierArrivalPriority = 'people' | 'balanced' | 'materials'
export type FrontierBuildingState = 'construction' | 'running' | 'waiting' | 'idle' | 'ruined'
export type FrontierGatePolicy = 'auto' | 'locked' | 'open'
export type FrontierArmoryMode = 'balanced' | 'gear' | 'heavy'
export type FrontierTruckState = 'idle' | 'toPickup' | 'loading' | 'toDelivery' | 'unloading'
export type FrontierShipState = 'away' | 'approach' | 'landed' | 'depart'
export type FrontierWeatherKind = 'clear' | 'wind' | 'rain' | 'sand'
export type FrontierZoneId = 'ne' | 'north' | 'reserve'
export type FrontierWaveState = 'prepare' | 'warning' | 'assault' | 'combat' | 'cleanup' | 'recovery' | 'defeat'
export type FrontierEnemyRole = 'runner' | 'breacher' | 'spitter'
export type FrontierSquadRole = 'hero' | 'marine' | 'firebat' | 'medic'
export type FrontierHeroPerk = 'suppression' | 'evac' | 'fieldRepair'
export type FrontierPoiChoice = 'recover' | 'salvage' | 'repair'

export type FrontierBuildDefinition = {
  name: string
  tab: FrontierBuildTab
  width: number
  height: number
  cost: number
  alloyCost: number
  heavyCost: number
  workers: number
  power: number
  powerOutput: number
  buildSeconds: number
  maxHp: number
  gridSnap?: boolean
  dragLine?: boolean
  description: string
}

export const BUILD_DEFS: Readonly<Record<FrontierBuildKind, Readonly<FrontierBuildDefinition>>> = Object.freeze({
  mine: Object.freeze({
    name: '岩矿采掘站', tab: 'industry', width: 80, height: 64,
    cost: 2, alloyCost: 0, heavyCost: 0, workers: 2, power: 1, powerOutput: 0,
    buildSeconds: 5, maxHp: 220,
    description: '岩矿区 · 每12秒产2岩矿，货车自动取料',
  }),
  factory: Object.freeze({
    name: '建材加工厂', tab: 'industry', width: 100, height: 80,
    cost: 4, alloyCost: 0, heavyCost: 0, workers: 2, power: 2, powerOutput: 0,
    buildSeconds: 7, maxHp: 260,
    description: '每12秒将2岩矿加工为1结构建材',
  }),
  metalmine: Object.freeze({
    name: '金属采掘站', tab: 'industry', width: 80, height: 64,
    cost: 3, alloyCost: 0, heavyCost: 0, workers: 2, power: 1, powerOutput: 0,
    buildSeconds: 6, maxHp: 230,
    description: '金属矿脉 · 每14秒产2金属矿',
  }),
  smelter: Object.freeze({
    name: '合金冶炼厂', tab: 'industry', width: 96, height: 76,
    cost: 4, alloyCost: 1, heavyCost: 0, workers: 2, power: 2, powerOutput: 0,
    buildSeconds: 8, maxHp: 280,
    description: '每15秒将2金属矿冶炼为1工业合金',
  }),
  biomed: Object.freeze({
    name: '生物制药站', tab: 'industry', width: 76, height: 64,
    cost: 3, alloyCost: 1, heavyCost: 0, workers: 1, power: 1, powerOutput: 0,
    buildSeconds: 6, maxHp: 210,
    description: '每20秒以1净水合成1医疗物资，供医务站与伤员恢复',
  }),
  armory: Object.freeze({
    name: '军工坊', tab: 'industry', width: 96, height: 78,
    cost: 5, alloyCost: 1, heavyCost: 0, workers: 2, power: 2, powerOutput: 0,
    buildSeconds: 8, maxHp: 300,
    description: '制造步兵装具(1建材+1合金)与重型部件(1建材+2合金)',
  }),
  barracks: Object.freeze({
    name: '整备兵营', tab: 'industry', width: 92, height: 74,
    cost: 4, alloyCost: 0, heavyCost: 0, workers: 0, power: 1, powerOutput: 0,
    buildSeconds: 6, maxHp: 320,
    description: '消耗待业居民+步兵装具自动招募守备军与小队补员',
  }),
  habitat: Object.freeze({
    name: '标准居住舱', tab: 'civic', width: 70, height: 56,
    cost: 3, alloyCost: 0, heavyCost: 0, workers: 0, power: 0, powerOutput: 0,
    buildSeconds: 5, maxHp: 200,
    description: '+8床位；有环控与医务站时可原地升级为12床位社区',
  }),
  circulation: Object.freeze({
    name: '环境保障站', tab: 'civic', width: 72, height: 60,
    cost: 3, alloyCost: 0, heavyCost: 0, workers: 1, power: 1, powerOutput: 0,
    buildSeconds: 6, maxHp: 210,
    description: '每30秒消耗1净水，提供8个可入住环控名额',
  }),
  water: Object.freeze({
    name: '净化取水站', tab: 'civic', width: 72, height: 60,
    cost: 3, alloyCost: 0, heavyCost: 0, workers: 1, power: 1, powerOutput: 0,
    buildSeconds: 5, maxHp: 200,
    description: '水源区 · 每18秒产3净水，供环控与制药',
  }),
  clinic: Object.freeze({
    name: '医务站', tab: 'civic', width: 76, height: 62,
    cost: 4, alloyCost: 1, heavyCost: 0, workers: 1, power: 1, powerOutput: 0,
    buildSeconds: 6, maxHp: 230,
    description: '消耗医疗物资提升移民意愿，大幅加速小队与守军治疗',
  }),
  powerplant: Object.freeze({
    name: '基础发电站', tab: 'civic', width: 76, height: 64,
    cost: 5, alloyCost: 1, heavyCost: 0, workers: 1, power: 0, powerOutput: 6,
    buildSeconds: 6, maxHp: 250,
    description: '稳定提供6电力，不受天气衰减影响',
  }),
  wind: Object.freeze({
    name: '风电组件', tab: 'civic', width: 64, height: 64,
    cost: 4, alloyCost: 1, heavyCost: 0, workers: 0, power: 0, powerOutput: 6,
    buildSeconds: 5, maxHp: 190,
    description: '免用工 · 随风势产1–6电（风脊+2），沙尘暴自动限功率保护',
  }),
  battery: Object.freeze({
    name: '储能站', tab: 'civic', width: 68, height: 58,
    cost: 4, alloyCost: 1, heavyCost: 0, workers: 0, power: 0, powerOutput: 0,
    buildSeconds: 5, maxHp: 220,
    description: '自动储存富余电力(320容量·秒)，缺电或沙暴时补峰+5电',
  }),
  wall: Object.freeze({
    name: '装甲墙段', tab: 'defense', width: WALL_GRID, height: WALL_GRID,
    cost: 2, alloyCost: 0, heavyCost: 0, workers: 0, power: 0, powerOutput: 0,
    buildSeconds: 3.5, maxHp: 340, gridSnap: true, dragLine: true,
    description: '支持拖拽连续筑墙 · 实体阻隔地面虫群，击毁形成真实缺口',
  }),
  gate: Object.freeze({
    name: '工业闸门', tab: 'defense', width: WALL_GRID * 2, height: WALL_GRID,
    cost: 5, alloyCost: 1, heavyCost: 0, workers: 0, power: 0, powerOutput: 0,
    buildSeconds: 6, maxHp: 520, gridSnap: true,
    description: '宽2格通车闸门 · 平时自动放行货车小队，战时自动封闭',
  }),
  turret: Object.freeze({
    name: '火力平台', tab: 'defense', width: 64, height: 64,
    cost: 4, alloyCost: 1, heavyCost: 1, workers: 0, power: 1, powerOutput: 0,
    buildSeconds: 6, maxHp: 380,
    description: '重型自动防御炮台 · 需1重型部件，反轻群与破障虫主力火力',
  }),
})

export type FrontierPlacementResult = {ok: boolean, reason?: string, id?: number, ids?: number[]}

export type FrontierBuildingFrame = FrontierPoint & {
  id: number
  kind: FrontierBuildingKind
  width: number
  height: number
  state: FrontierBuildingState
  progress: number
  hp: number
  maxHp: number
  level: number
  input: number
  output: number
  workers: number
  workerNeed: number
  power: number
  powerNeed: number
  powerYield: number
  serviceActive: boolean
  enabled: boolean
  gatePolicy: FrontierGatePolicy
  openRatio: number
  armoryMode: FrontierArmoryMode
  angle: number
  firing: boolean
  reason: string
}

export type FrontierCargo = {kind: FrontierMaterial, amount: number}
export type FrontierTruckFrame = FrontierPoint & {
  id: number
  targetX: number
  targetY: number
  cargo: FrontierCargo | null
  state: FrontierTruckState
}

export type FrontierResidentFrame = FrontierPoint & {
  id: number
  kind: 'resident' | 'worker' | 'arriving'
  jobId: number | null
}

export type FrontierShipFrame = FrontierPoint & {
  state: FrontierShipState
  progress: number
  passengers: number
  materials: number
}

export type FrontierCombatUnitFrame = FrontierPoint & {
  id: number
  role: FrontierSquadRole
  squad: boolean
  zone: FrontierZoneId
  hp: number
  maxHp: number
  angle: number
  moving: boolean
  firing: boolean
  shotAt: number
  healingTarget: number | null
  downed: boolean
  commandBuff: boolean
}

export type FrontierEnemyFrame = FrontierPoint & {
  id: number
  role: FrontierEnemyRole
  hp: number
  maxHp: number
  angle: number
  moving: boolean
  attacking: boolean
  wild: boolean
  poiId: string | null
}

export type FrontierPoiFrame = FrontierPoint & {
  id: string
  kind: 'engineering' | 'recon' | 'supply'
  name: string
  description: string
  r: number
  state: 'locked' | 'guarded' | 'ready' | 'resolved'
  choice: FrontierPoiChoice | null
  guardsAlive: number
  canInteract: boolean
  choices: {id: FrontierPoiChoice, label: string, detail: string}[]
}

export type FrontierWeatherWindow = {
  kind: FrontierWeatherKind
  label: string
  windStrength: number
  intensity: number
  startsIn: number
  duration: number
}

export type FrontierWeatherFrame = {
  current: FrontierWeatherKind
  label: string
  windStrength: number
  intensity: number
  windFactor: number
  throttled: boolean
  timeLeft: number
  forecast: FrontierWeatherWindow[]
}

export type FrontierZoneFrame = {
  id: FrontierZoneId
  name: string
  x: number
  y: number
  target: number
  assigned: number
  present: number
}

export type FrontierWaveSettlement = {
  waveId: string
  waveNumber: number
  victory: boolean
  killed: number
  lostSoldiers: number
  structuresDamaged: number
  structuresRuined: number
  salvageMaterial: number
  salvageAlloy: number
  summary: string
}

export type FrontierWaveFrame = {
  state: FrontierWaveState
  waveId: string
  waveNumber: number
  triggerId: string
  countdown: number
  totalEnemies: number
  remainingEnemies: number
  spawnLane: string
  secondaryLane: string | null
  knownRoles: FrontierEnemyRole[]
  scouted: boolean
  canTriggerEarly: boolean
  lastSettlement: FrontierWaveSettlement | null
}

export type FrontierSquadFrame = {
  heroLevel: number
  heroXp: number
  heroNextXp: number
  perkChoices: {id: FrontierHeroPerk, label: string, detail: string}[]
  perks: FrontierHeroPerk[]
  skillCooldown: number
  skillMaxCooldown: number
  skillActive: number
  carrying: string | null
  order: 'idle' | 'move' | 'attack' | 'recall' | 'reinforce' | 'poi'
  orderX: number
  orderY: number
  reinforceZone: FrontierZoneId | null
  downedHeroTimer: number
  center: FrontierPoint
  members: FrontierCombatUnitFrame[]
}

export type FrontierFxEvent = {
  id: number
  kind: 'shot' | 'flame' | 'turret' | 'acid' | 'heal' | 'hit' | 'breach' | 'command' | 'loot'
  x: number
  y: number
  tx: number
  ty: number
  tick: number
}

export type FrontierMilestones = {
  rockDelivered: number
  rockFedToFactory: number
  materialProduced: number
  materialDelivered: number
  alloyDelivered: number
  waterDelivered: number
  gearProduced: number
  immigrantsArrived: number
  immigrantsSettled: number
  poisResolved: number
  wavesCleared: number
}

export type FrontierObjectiveFrame = {
  mode: FrontierMode
  chapter: number
  title: string
  summary: string
  canStartWave: boolean
  startLabel: string
  stageComplete: boolean
  defeated: boolean
  hasCheckpoint: boolean
  nextChapterLabel: string | null
  checklist: {label: string, done: boolean, detail: string}[]
}

export type FrontierFrame = {
  tick: number
  time: number
  mode: FrontierMode
  chapter: number
  stock: FrontierStock
  population: number
  beds: number
  service: number
  civicAttraction: number
  power: {
    used: number
    capacity: number
    base: number
    wind: number
    batteryDischarge: number
    stored: number
    maxStored: number
  }
  weather: FrontierWeatherFrame
  jobs: {employed: number, available: number, arriving: number, garrison: number, squad: number, needed: number}
  waitingPassengers: number
  nextArrival: number
  nextPassengers: number
  nextMaterials: number
  arrivalPriority: FrontierArrivalPriority
  cargoBudget: number
  buildings: FrontierBuildingFrame[]
  trucks: FrontierTruckFrame[]
  residents: FrontierResidentFrame[]
  garrisonUnits: FrontierCombatUnitFrame[]
  squad: FrontierSquadFrame
  enemies: FrontierEnemyFrame[]
  pois: FrontierPoiFrame[]
  defense: {
    zones: FrontierZoneFrame[]
    targetGarrison: number
    repairMaterial: number
    repairAlloy: number
    damagedCount: number
    ruinedCount: number
    turretBoost: boolean
    reconBonus: boolean
    hiveAlert: number
  }
  wave: FrontierWaveFrame
  objective: FrontierObjectiveFrame
  terrain: {
    rock: FrontierPoint & {r: number, remaining: number}
    metal: FrontierPoint & {r: number, remaining: number}
    water: FrontierPoint & {r: number}
    windRidge: FrontierPoint & {r: number}
    warehouse: FrontierPoint & {r: number}
  }
  landingPad: FrontierPoint & {r: number}
  spawns: {id: string, name: string, x: number, y: number, active: boolean}[]
  ship: FrontierShipFrame
  fx: FrontierFxEvent[]
  milestones: FrontierMilestones
  message: string
}
