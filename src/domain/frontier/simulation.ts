// Frontier Defense unified 20 Hz deterministic simulation engine (F0–F5).
// Combines real physical economy & livable population (F1), weather-coupled
// energy & battery grid (F2), entity walls/gates/auto-garrison & breachable
// waves (F3), Hero squad RPG & finite POIs (F4), and Campaign/Endless stages
// with full JSON checkpoint/save serialization (F5).
import { detAtan2, detCos, detHypot, detSin } from '../../units/det-math.ts'
import {
  BUILD_DEFS,
  FRONTIER_HZ,
  FRONTIER_MAP_HEIGHT,
  FRONTIER_MAP_WIDTH,
  type FrontierArmoryMode,
  type FrontierArrivalPriority,
  type FrontierBuildKind,
  type FrontierBuildingFrame,
  type FrontierBuildingKind,
  type FrontierCargo,
  type FrontierCombatUnitFrame,
  type FrontierEnemyFrame,
  type FrontierEnemyRole,
  type FrontierFrame,
  type FrontierFxEvent,
  type FrontierGatePolicy,
  type FrontierHeroPerk,
  type FrontierMaterial,
  type FrontierMilestones,
  type FrontierMode,
  type FrontierPlacementResult,
  type FrontierPoiChoice,
  type FrontierPoiFrame,
  type FrontierPoint,
  type FrontierResidentFrame,
  type FrontierShipFrame,
  type FrontierSquadRole,
  type FrontierStock,
  type FrontierTruckFrame,
  type FrontierWaveSettlement,
  type FrontierWaveState,
  type FrontierWeatherKind,
  type FrontierWeatherWindow,
  type FrontierZoneId,
} from './types.ts'
import {
  DEFENSE_ZONES,
  FrontierNavGrid,
  HQ_SITE,
  LANDING_PAD_SITE,
  METAL_SITE,
  POI_SITES,
  ROCK_SITE,
  SPAWN_SITES,
  WAREHOUSE_SITE,
  WATER_SITE,
  WIND_RIDGE_SITE,
  canPlaceFrontier,
  distance,
  snapBuildPoint,
  wallLinePoints,
} from './map.ts'

type Building = FrontierBuildingFrame & {
  construction: number
  craftTicks: number
  crafting: boolean
  serviceTicks: number
  attackCooldown: number
  armoryToggle: number
  trainTicks: number
}

type FreightTask = FrontierCargo & {sourceId: number, destinationId: number}
type Truck = FrontierTruckFrame & {task: FreightTask | null, route: FrontierPoint[], wait: number}
type ResidentRole = 'arriving' | 'resident' | 'worker' | 'garrison' | 'squad'
type Resident = {
  id: number
  x: number
  y: number
  role: ResidentRole
  homeId: number
  jobId: number | null
  movingTo: FrontierPoint
}

type CombatUnit = FrontierCombatUnitFrame & {
  residentId: number | null
  route: FrontierPoint[]
  attackCooldown: number
  repathTicks: number
  homeX: number
  homeY: number
}

type EnemyUnit = FrontierEnemyFrame & {
  route: FrontierPoint[]
  breachId: number | null
  commitTicks: number
  attackCooldown: number
  homeX: number
  homeY: number
  repathTicks: number
}

type PoiState = {
  id: string
  kind: 'engineering' | 'recon' | 'supply'
  name: string
  description: string
  x: number
  y: number
  r: number
  state: 'locked' | 'guarded' | 'ready' | 'resolved'
  choice: FrontierPoiChoice | null
  outpostTicks: number
}

type ScheduledSpawn = {
  atTick: number
  lane: 'ne' | 'north' | 'se'
  role: FrontierEnemyRole
}

type WeatherSlot = {
  kind: FrontierWeatherKind
  label: string
  windStrength: number
  intensity: number
  windFactor: number
  throttled: boolean
  durationTicks: number
}

const WEATHER_CYCLE: readonly WeatherSlot[] = [
  {kind: 'clear', label: '晴朗微风', windStrength: 0.65, intensity: 0.22, windFactor: 0.45, throttled: false, durationTicks: 75 * FRONTIER_HZ},
  {kind: 'wind', label: '强风窗口', windStrength: 1.9, intensity: 0.68, windFactor: 1.0, throttled: false, durationTicks: 80 * FRONTIER_HZ},
  {kind: 'rain', label: '阵雨中风', windStrength: 1.15, intensity: 0.72, windFactor: 0.68, throttled: false, durationTicks: 60 * FRONTIER_HZ},
  {kind: 'sand', label: '沙尘暴·限功率', windStrength: 2.75, intensity: 0.92, windFactor: 0.18, throttled: true, durationTicks: 50 * FRONTIER_HZ},
]

const DOCK_TRANSFER_TICKS = Math.round(0.8 * FRONTIER_HZ)
const FLIGHT_PERIOD = 55 * FRONTIER_HZ
const APPROACH_TICKS = 7 * FRONTIER_HZ
const LANDED_TICKS = 7 * FRONTIER_HZ
const DEPART_TICKS = 5 * FRONTIER_HZ
const BASE_BEDS = 16
const BASE_SERVICE = 16
const BASE_POWER = 8
const TRUCK_CAPACITY = 4
const TRUCK_SPEED = 104 / FRONTIER_HZ
const RESIDENT_SPEED = 46 / FRONTIER_HZ
const UNIT_SPEED = 92 / FRONTIER_HZ
const SQUAD_SPEED = 110 / FRONTIER_HZ
const BATTERY_MAX = 320
const BATTERY_DISCHARGE = 5
const SKILL_COOLDOWN = 22 * FRONTIER_HZ
const SKILL_DURATION = 8 * FRONTIER_HZ
const HERO_DOWNED_TICKS = 20 * FRONTIER_HZ

const POWER_ORDER: readonly FrontierBuildKind[] = [
  'circulation', 'water', 'clinic', 'turret', 'barracks',
  'factory', 'smelter', 'armory', 'biomed', 'mine', 'metalmine',
]

const WORK_ORDER: readonly FrontierBuildKind[] = [
  'powerplant', 'circulation', 'water', 'clinic',
  'factory', 'smelter', 'armory', 'biomed', 'mine', 'metalmine',
]

const SQUAD_STATS: Readonly<Record<FrontierSquadRole, {maxHp: number, damage: number, range: number, cdTicks: number}>> = {
  hero: {maxHp: 240, damage: 22, range: 220, cdTicks: 11},
  marine: {maxHp: 115, damage: 13, range: 215, cdTicks: 12},
  firebat: {maxHp: 145, damage: 20, range: 110, cdTicks: 15},
  medic: {maxHp: 110, damage: 0, range: 165, cdTicks: 10},
}

const ENEMY_STATS: Readonly<Record<FrontierEnemyRole, {maxHp: number, damage: number, structMult: number, range: number, speed: number, cdTicks: number, xp: number}>> = {
  runner: {maxHp: 62, damage: 10, structMult: 0.9, range: 36, speed: 94 / FRONTIER_HZ, cdTicks: 14, xp: 8},
  breacher: {maxHp: 390, damage: 24, structMult: 3.0, range: 46, speed: 56 / FRONTIER_HZ, cdTicks: 24, xp: 34},
  spitter: {maxHp: 95, damage: 15, structMult: 1.25, range: 205, speed: 74 / FRONTIER_HZ, cdTicks: 22, xp: 15},
}

const PERK_META: Record<FrontierHeroPerk, {id: FrontierHeroPerk, label: string, detail: string}> = {
  suppression: {id: 'suppression', label: '火力压制冲击', detail: '施放战术号令时对周围220范围内敌群造成38点压制伤害并减速'},
  evac: {id: 'evac', label: '应急掩护撤离', detail: '施放战术号令时立即恢复全小队50点生命并提升35%移动速度'},
  fieldRepair: {id: 'fieldRepair', label: '前线快速抢修', detail: '施放战术号令时立即修复260范围内己方工事与炮台各140点耐久'},
}

function advancePoint(point: FrontierPoint, target: FrontierPoint, speed: number): boolean {
  const rem = distance(point, target)
  if (rem <= speed) {
    point.x = target.x
    point.y = target.y
    return true
  }
  point.x += (target.x - point.x) * speed / rem
  point.y += (target.y - point.y) * speed / rem
  return false
}

function makeBuilding(id: number, kind: FrontierBuildingKind, x: number, y: number): Building {
  const isHq = kind === 'hq'
  const def = isHq
    ? {width: 124, height: 100, workers: 1, power: 0, powerOutput: BASE_POWER, maxHp: 1600}
    : BUILD_DEFS[kind]
  return {
    id, kind, x, y, width: def.width, height: def.height,
    state: isHq ? 'running' : 'construction',
    progress: isHq ? 1 : 0,
    hp: isHq ? def.maxHp : Math.round(def.maxHp * 0.25),
    maxHp: def.maxHp,
    level: 1,
    input: 0, output: 0,
    workers: 0, workerNeed: def.workers,
    power: 0, powerNeed: def.power, powerYield: isHq ? BASE_POWER : 0,
    serviceActive: isHq, enabled: true,
    gatePolicy: 'auto', openRatio: kind === 'gate' ? 0.2 : 0,
    armoryMode: 'balanced',
    angle: -Math.PI / 2, firing: false,
    reason: isHq ? '殖民中枢 · 16床位、基础环控、8电力与接驳中心' : '正在施工',
    construction: isHq ? 1 : 0,
    craftTicks: 0, crafting: false, serviceTicks: 0,
    attackCooldown: 0, armoryToggle: 0, trainTicks: 0,
  }
}

function formationOffset(role: FrontierSquadRole, slot: number): FrontierPoint {
  if (role === 'hero') return {x: 0, y: -12}
  if (role === 'firebat') return {x: 24, y: 0}
  if (role === 'medic') return {x: 0, y: 24}
  return slot % 2 === 0 ? {x: -24, y: 4} : {x: 22, y: 18}
}

export class FrontierSimulation {
  private nav = new FrontierNavGrid()
  private tick = 0
  private rng = 0x5f3759df
  private mode: FrontierMode = 'campaign'
  private chapter = 1
  private stock: FrontierStock = {rock: 0, metal: 0, water: 6, material: 36, alloy: 10, meds: 2, gear: 2, heavy: 1}
  private buildings: Building[] = []
  private trucks: Truck[] = []
  private residents: Resident[] = []
  private units: CombatUnit[] = []
  private enemies: EnemyUnit[] = []
  private pois: PoiState[] = []
  private fx: FrontierFxEvent[] = []
  private nextId = 100
  private nextFxId = 1

  private rockRemaining = 420
  private metalRemaining = 360
  private arrivalPriority: FrontierArrivalPriority = 'balanced'
  private waitingPassengers = 6
  private cargoBudget = 12
  private arrivalTick = FLIGHT_PERIOD
  private lastArrivalTick = -FLIGHT_PERIOD
  private lastArrival = {passengers: 0, materials: 0}
  private batteryStored = 0
  private lastPowerSummary = {used: 0, capacity: BASE_POWER, base: BASE_POWER, wind: 0, batteryDischarge: 0}

  private targetGarrison = 4
  private zoneTargets: Record<FrontierZoneId, number> = {ne: 2, north: 1, reserve: 1}
  private turretBoost = false
  private reconBonus = false
  private hiveAlert = 0

  private waveState: FrontierWaveState = 'prepare'
  private waveNumber = 0
  private waveId = 'wave-0'
  private triggerId = ''
  private waveCountdown = 0
  private waveTotalEnemies = 0
  private waveSpawnQueue: ScheduledSpawn[] = []
  private waveSpawnLane: 'ne' | 'north' | 'se' = 'ne'
  private waveSecondaryLane: 'ne' | 'north' | 'se' | null = null
  private waveKnownRoles: FrontierEnemyRole[] = ['runner', 'breacher']
  private waveKilled = 0
  private waveLostSoldiers = 0
  private lastSettlement: FrontierWaveSettlement | null = null

  private heroLevel = 1
  private heroXp = 0
  private perks: FrontierHeroPerk[] = []
  private pendingPerkPick = false
  private skillCooldown = 0
  private skillActive = 0
  private downedHeroTimer = 0
  private squadOrder: 'idle' | 'move' | 'attack' | 'recall' | 'reinforce' | 'poi' = 'idle'
  private squadOrderX = HQ_SITE.x + 70
  private squadOrderY = HQ_SITE.y - 80
  private squadReinforceZone: FrontierZoneId | null = null
  private squadCarrying: {label: string, kind: 'module' | 'salvage' | 'supply', material: number, alloy: number, heavy: number, meds: number} | null = null

  private milestones: FrontierMilestones = {
    rockDelivered: 0, rockFedToFactory: 0, materialProduced: 0, materialDelivered: 0,
    alloyDelivered: 0, waterDelivered: 0, gearProduced: 0,
    immigrantsArrived: 0, immigrantsSettled: 0, poisResolved: 0, wavesCleared: 0,
  }
  private message = '殖民地已落地。建设产线、加固东北防线，或按 F1 派英雄小队外出探索。'
  private checkpointJson: string | null = null

  constructor(mode: FrontierMode = 'campaign') {
    this.initFresh(mode)
  }

  private rand(): number {
    this.rng = (Math.imul(1664525, this.rng) + 1013904223) >>> 0
    return this.rng / 0x100000000
  }

  private initFresh(mode: FrontierMode): void {
    this.tick = 0
    this.rng = mode === 'endless' ? 0x243f6a88 : 0x5f3759df
    this.mode = mode
    this.chapter = 1
    this.stock = {rock: 0, metal: 0, water: 6, material: 36, alloy: 10, meds: 2, gear: 2, heavy: 1}
    this.buildings = [makeBuilding(1, 'hq', HQ_SITE.x, HQ_SITE.y)]
    this.trucks = [
      {id: 11, x: HQ_SITE.x - 84, y: HQ_SITE.y + 76, targetX: HQ_SITE.x - 84, targetY: HQ_SITE.y + 76, cargo: null, state: 'idle', task: null, route: [], wait: 0},
      {id: 12, x: WAREHOUSE_SITE.x + 48, y: WAREHOUSE_SITE.y, targetX: WAREHOUSE_SITE.x + 48, targetY: WAREHOUSE_SITE.y, cargo: null, state: 'idle', task: null, route: [], wait: 0},
    ]
    this.residents = []
    this.units = []
    this.enemies = []
    this.fx = []
    this.nextId = 100
    this.nextFxId = 1
    this.rockRemaining = 420
    this.metalRemaining = 360
    this.arrivalPriority = 'balanced'
    this.waitingPassengers = 6
    this.cargoBudget = 12
    this.arrivalTick = FLIGHT_PERIOD
    this.lastArrivalTick = -FLIGHT_PERIOD
    this.lastArrival = {passengers: 0, materials: 0}
    this.batteryStored = 0
    this.targetGarrison = 4
    this.zoneTargets = {ne: 2, north: 1, reserve: 1}
    this.turretBoost = false
    this.reconBonus = false
    this.hiveAlert = 0
    this.waveState = 'prepare'
    this.waveNumber = 0
    this.waveId = 'wave-0'
    this.triggerId = ''
    this.waveCountdown = 0
    this.waveTotalEnemies = 0
    this.waveSpawnQueue = []
    this.waveSpawnLane = 'ne'
    this.waveSecondaryLane = null
    this.waveKnownRoles = ['runner', 'breacher']
    this.waveKilled = 0
    this.waveLostSoldiers = 0
    this.lastSettlement = null
    this.heroLevel = 1
    this.heroXp = 0
    this.perks = []
    this.pendingPerkPick = false
    this.skillCooldown = 0
    this.skillActive = 0
    this.downedHeroTimer = 0
    this.squadOrder = 'idle'
    this.squadOrderX = HQ_SITE.x + 115
    this.squadOrderY = HQ_SITE.y - 95
    this.squadReinforceZone = null
    this.squadCarrying = null
    this.milestones = {
      rockDelivered: 0, rockFedToFactory: 0, materialProduced: 0, materialDelivered: 0,
      alloyDelivered: 0, waterDelivered: 0, gearProduced: 0,
      immigrantsArrived: 0, immigrantsSettled: 0, poisResolved: 0, wavesCleared: 0,
    }
    this.checkpointJson = null

    // 12 civilian residents (1 logistics + 11 available) + 4 regular squad members = 16 HQ beds/service.
    for (let i = 0; i < 12; i++) this.addResident(1, 'resident')
    const baseSquadX = HQ_SITE.x + 115
    const baseSquadY = HQ_SITE.y - 95
    this.spawnCombatUnit('hero', true, null, baseSquadX, baseSquadY, 'reserve')
    const starterRoles: FrontierSquadRole[] = ['marine', 'marine', 'firebat', 'medic']
    starterRoles.forEach((role, idx) => {
      const res = this.addResident(1, 'squad')
      const off = formationOffset(role, idx)
      this.spawnCombatUnit(role, true, res.id, baseSquadX + off.x, baseSquadY + off.y, 'reserve')
    })

    // Initialize finite exploration POIs + local wild guards.
    this.pois = POI_SITES.map(site => ({
      id: site.id, kind: site.kind, name: site.name, description: site.description,
      x: site.x, y: site.y, r: site.r, state: 'guarded', choice: null, outpostTicks: 0,
    }))
    this.spawnWildGuards('poi-engineering', 560, 220, ['runner', 'runner', 'runner', 'runner'])
    this.spawnWildGuards('poi-recon', 1760, 320, ['runner', 'runner', 'runner', 'breacher'])
    this.spawnWildGuards('poi-supply', 1780, 1520, ['runner', 'runner', 'spitter', 'runner'])

    this.nav.markDirty()
    this.nav.sync(this.buildings, false)
    this.allocateWorkAndPower()
    this.message = mode === 'endless'
      ? '无尽模式已启动：发展产业与防线，随时探索外围并主动开启虫潮挑战。'
      : '第 1 章 · 建立前线：搭建建材/军工与东北防线，派小队探索北峡或东北高地。'
  }

  private spawnWildGuards(poiId: string, cx: number, cy: number, roles: FrontierEnemyRole[]): void {
    roles.forEach((role, i) => {
      const a = (i / roles.length) * Math.PI * 2 + 0.4
      const rad = 52 + (i % 2) * 18
      const st = ENEMY_STATS[role]
      const x = cx + detCos(a) * rad
      const y = cy + detSin(a) * rad
      this.enemies.push({
        id: this.nextId++, role, x, y, hp: st.maxHp, maxHp: st.maxHp,
        angle: Math.PI / 2, moving: false, attacking: false, wild: true, poiId,
        route: [], breachId: null, commitTicks: 0, attackCooldown: 0, homeX: x, homeY: y, repathTicks: 0,
      })
    })
  }

  private addResident(homeId: number, role: ResidentRole): Resident {
    const home = this.buildings.find(b => b.id === homeId) ?? this.buildings[0]
    const id = this.nextId++
    const dest = this.residentDestination(id, home, false)
    const resident: Resident = {
      id,
      x: role === 'arriving' ? LANDING_PAD_SITE.x + ((id % 4) - 1.5) * 10 : dest.x,
      y: role === 'arriving' ? LANDING_PAD_SITE.y - 26 : dest.y,
      role, homeId, jobId: null, movingTo: dest,
    }
    this.residents.push(resident)
    return resident
  }

  private spawnCombatUnit(
    role: FrontierSquadRole,
    squad: boolean,
    residentId: number | null,
    x: number,
    y: number,
    zone: FrontierZoneId,
  ): CombatUnit {
    const st = SQUAD_STATS[role]
    const unit: CombatUnit = {
      id: this.nextId++, role, squad, residentId, zone,
      x, y, hp: st.maxHp, maxHp: st.maxHp, angle: -Math.PI / 2,
      moving: false, firing: false, shotAt: -10, healingTarget: null,
      downed: false, commandBuff: false, route: [], attackCooldown: 0, repathTicks: 0,
      homeX: x, homeY: y,
    }
    this.units.push(unit)
    return unit
  }

  private pushFx(kind: FrontierFxEvent['kind'], x: number, y: number, tx = x, ty = y): void {
    this.fx.push({id: this.nextFxId++, kind, x, y, tx, ty, tick: this.tick})
    if (this.fx.length > 48) this.fx.shift()
  }

  // ---- Public Commands ----

  reset(mode: FrontierMode = this.mode): void {
    this.initFresh(mode)
  }

  setMode(mode: FrontierMode): void {
    if (mode !== 'campaign' && mode !== 'endless') return
    this.initFresh(mode)
  }

  canPlace(kind: FrontierBuildKind, x: number, y: number): FrontierPlacementResult {
    return canPlaceFrontier({buildings: this.buildings, trucks: this.trucks, stock: this.stock}, kind, x, y)
  }

  place(kind: FrontierBuildKind, rawX: number, rawY: number): FrontierPlacementResult {
    const check = this.canPlace(kind, rawX, rawY)
    if (!check.ok) return check
    const def = BUILD_DEFS[kind]
    const {x, y} = snapBuildPoint(kind, rawX, rawY)
    this.stock.material -= def.cost
    this.stock.alloy -= def.alloyCost
    this.stock.heavy -= def.heavyCost
    const id = this.nextId++
    this.buildings.push(makeBuilding(id, kind, x, y))
    this.nav.markDirty()
    this.reRouteActiveTrucks()
    this.hiveAlert = Math.min(100, this.hiveAlert + (def.tab === 'defense' ? 4 : 3))
    this.message = `已安排${def.name}施工。`
    return {ok: true, id}
  }

  placeWallLine(from: FrontierPoint, to: FrontierPoint): FrontierPlacementResult {
    const points = wallLinePoints(from, to, 14)
    const valid: FrontierPoint[] = []
    const def = BUILD_DEFS.wall
    let budget = this.stock.material
    for (const pt of points) {
      if (budget < def.cost) break
      const res = canPlaceFrontier({buildings: this.buildings, trucks: this.trucks, stock: this.stock}, 'wall', pt.x, pt.y, true)
      if (!res.ok) continue
      if (valid.some(v => Math.abs(v.x - pt.x) < def.width && Math.abs(v.y - pt.y) < def.height)) continue
      valid.push(pt)
      budget -= def.cost
    }
    if (!valid.length) return {ok: false, reason: '所选墙线无合法段位或建材不足'}
    const ids: number[] = []
    for (const pt of valid) {
      this.stock.material -= def.cost
      const id = this.nextId++
      this.buildings.push(makeBuilding(id, 'wall', pt.x, pt.y))
      ids.push(id)
    }
    this.nav.markDirty()
    this.reRouteActiveTrucks()
    this.hiveAlert = Math.min(100, this.hiveAlert + valid.length * 2)
    this.message = `已连续布设 ${valid.length} 段装甲墙，消耗 ${valid.length * def.cost} 建材。`
    return {ok: true, id: ids[0], ids}
  }

  upgradeBuilding(id: number): boolean {
    const b = this.buildings.find(x => x.id === id)
    if (!b || b.kind !== 'habitat' || b.state === 'construction' || b.state === 'ruined' || b.level >= 2) return false
    const hasService = this.buildings.some(x => x.kind === 'circulation' && x.serviceActive)
    const hasClinic = this.buildings.some(x => x.kind === 'clinic' && x.state === 'running')
    if (!hasService || !hasClinic) {
      this.message = '居住舱升级为社区住宅需要有效环控站与运行中的医务站。'
      return false
    }
    if (this.stock.material < 4 || this.stock.alloy < 1) {
      this.message = '升级社区住宅需要 4 建材与 1 合金。'
      return false
    }
    this.stock.material -= 4
    this.stock.alloy -= 1
    b.level = 2
    b.maxHp = 280
    b.hp = Math.min(b.maxHp, b.hp + 80)
    b.reason = '2级宜居社区 · 提供12个床位并提升移民意愿'
    this.message = '居住舱已原地升级为 12 床位社区住宅。'
    return true
  }

  setArrivalPriority(priority: FrontierArrivalPriority): void {
    if (priority !== 'people' && priority !== 'balanced' && priority !== 'materials') return
    this.arrivalPriority = priority
  }

  setEnabled(id: number, enabled: boolean): boolean {
    const b = this.buildings.find(x => x.id === id)
    if (!b || b.kind === 'hq' || b.kind === 'habitat' || b.kind === 'wall' || b.kind === 'gate') return false
    b.enabled = enabled
    return true
  }

  setGatePolicy(id: number, policy: FrontierGatePolicy): boolean {
    const b = this.buildings.find(x => x.id === id && x.kind === 'gate')
    if (!b) return false
    b.gatePolicy = policy
    this.nav.markDirty()
    this.reRouteActiveTrucks()
    this.message = `工业闸门已设为「${policy === 'auto' ? '战时自动封闭' : policy === 'locked' ? '强制锁闭' : '保持敞开'}」。`
    return true
  }

  setArmoryMode(id: number, mode: FrontierArmoryMode): boolean {
    const b = this.buildings.find(x => x.id === id && x.kind === 'armory')
    if (!b) return false
    b.armoryMode = mode
    this.message = `军工坊生产偏好切换为：${mode === 'gear' ? '步兵装具优先' : mode === 'heavy' ? '重型部件优先' : '均衡制造'}。`
    return true
  }

  setGarrisonPlan(targetGarrison: number, zoneTargets?: Partial<Record<FrontierZoneId, number>>): void {
    this.targetGarrison = Math.max(0, Math.min(16, Math.round(targetGarrison)))
    if (zoneTargets) {
      for (const k of ['ne', 'north', 'reserve'] as const) {
        if (zoneTargets[k] !== undefined) {
          this.zoneTargets[k] = Math.max(0, Math.min(12, Math.round(zoneTargets[k]!)))
        }
      }
    }
    this.reassignGarrisonZones()
  }

  repairAll(): void {
    const {material, alloy, count} = this.computeRepairNeeds()
    if (!count) {
      this.message = '所有城防与基地设施状态完好，无需抢修。'
      return
    }
    if (this.stock.material < material || this.stock.alloy < alloy) {
      this.message = `抢修物资不足（需 ${material} 建材、${alloy} 合金）。`
      return
    }
    this.stock.material -= material
    this.stock.alloy -= alloy
    let rebuilt = false
    for (const b of this.buildings) {
      if (b.state === 'ruined') {
        b.state = 'running'
        b.construction = 1
        b.progress = 1
        b.hp = b.maxHp
        b.reason = '已重建修复'
        rebuilt = true
      } else if (b.state !== 'construction' && b.hp < b.maxHp) {
        b.hp = b.maxHp
      }
    }
    if (rebuilt) this.nav.markDirty()
    this.message = `批量抢修完成（${count} 处设施恢复满耐久，消耗 ${material} 建材、${alloy} 合金）。`
  }

  squadMove(x: number, y: number, attackMove = false): void {
    if (this.downedHeroTimer > 0 && !this.units.some(u => u.squad && !u.downed)) return
    this.squadOrder = attackMove ? 'attack' : 'move'
    this.squadOrderX = Math.max(36, Math.min(FRONTIER_MAP_WIDTH - 36, x))
    this.squadOrderY = Math.max(36, Math.min(FRONTIER_MAP_HEIGHT - 36, y))
    this.squadReinforceZone = null
    this.routeSquadTo(this.squadOrderX, this.squadOrderY)
    this.message = attackMove ? '英雄小队正在前往目标区域清剿敌群。' : '英雄小队正在向指定坐标机动。'
  }

  squadRecall(zone?: FrontierZoneId): void {
    if (zone && zone !== 'reserve') {
      const z = DEFENSE_ZONES[zone]
      this.squadOrder = 'reinforce'
      this.squadReinforceZone = zone
      this.squadOrderX = z.x
      this.squadOrderY = z.y + 30
      this.routeSquadTo(this.squadOrderX, this.squadOrderY)
      this.message = `英雄小队正在增援「${z.name}」。`
      return
    }
    this.squadOrder = 'recall'
    this.squadReinforceZone = null
    this.squadOrderX = HQ_SITE.x + 100
    this.squadOrderY = HQ_SITE.y - 70
    this.routeSquadTo(this.squadOrderX, this.squadOrderY)
    this.message = '英雄小队正撤回殖民中枢休整与交付物资。'
  }

  squadSkill(): boolean {
    const hero = this.units.find(u => u.role === 'hero' && !u.downed)
    if (!hero || this.skillCooldown > 0) return false
    this.skillCooldown = SKILL_COOLDOWN
    this.skillActive = SKILL_DURATION
    this.pushFx('command', hero.x, hero.y, hero.x, hero.y)
    let extra = ''
    if (this.perks.includes('suppression')) {
      for (const e of this.enemies) {
        if (distance(hero, e) <= 230) {
          e.hp -= 38
          this.pushFx('hit', e.x, e.y)
        }
      }
      extra += ' · 压制冲击生效'
    }
    if (this.perks.includes('evac')) {
      for (const u of this.units) {
        if (u.squad && !u.downed) u.hp = Math.min(u.maxHp, u.hp + 50)
      }
      extra += ' · 应急掩护回血'
    }
    if (this.perks.includes('fieldRepair')) {
      let fixed = 0
      for (const b of this.buildings) {
        if (b.state !== 'ruined' && b.state !== 'construction' && b.hp < b.maxHp && distance(hero, b) <= 270) {
          b.hp = Math.min(b.maxHp, b.hp + 140)
          fixed++
        }
      }
      if (fixed > 0) extra += ` · 前线抢修 ${fixed} 处工事`
    }
    this.message = `英雄施放「战术号令」：周边友军射速 +45%、减伤 30%${extra}！`
    return true
  }

  choosePerk(perk: FrontierHeroPerk): boolean {
    if (!this.pendingPerkPick || this.perks.includes(perk) || !Object.hasOwn(PERK_META, perk)) return false
    this.perks.push(perk)
    this.pendingPerkPick = false
    this.message = `英雄已解锁成长专精：「${PERK_META[perk].label}」。`
    return true
  }

  resolvePoi(poiId: string, choice: FrontierPoiChoice): boolean {
    const poi = this.pois.find(p => p.id === poiId)
    if (!poi || poi.state !== 'ready') return false
    const center = this.squadCenter()
    if (distance(center, poi) > poi.r + 110) {
      this.squadOrder = 'poi'
      this.squadOrderX = poi.x
      this.squadOrderY = poi.y
      this.routeSquadTo(poi.x, poi.y)
      this.message = `英雄小队正在前往「${poi.name}」，抵达后即可执行处分。`
      return false
    }
    if (poi.kind === 'engineering') {
      if (choice === 'repair') {
        if (this.stock.material < 4) {
          this.message = '原地修复废弃工程站需要 4 结构建材。'
          return false
        }
        this.stock.material -= 4
        poi.state = 'resolved'
        poi.choice = 'repair'
        this.grantHeroXp(55)
        this.milestones.poisResolved++
        this.pushFx('loot', poi.x, poi.y)
        this.message = '废弃工程站已原地修复！每 25 秒自动向基地输运 1 工业合金。'
        return true
      }
      poi.state = 'resolved'
      poi.choice = choice
      this.grantHeroXp(55)
      this.milestones.poisResolved++
      this.pushFx('loot', poi.x, poi.y)
      if (choice === 'recover') {
        this.squadCarrying = {label: '完整工程模块（回基地永久强化炮台）', kind: 'module', material: 0, alloy: 0, heavy: 1, meds: 0}
        this.squadRecall()
        this.message = '小队已携带「重型工程模块」返航！抵达基地后解锁炮台射速与射程强化 +1 重型部件。'
      } else {
        this.squadCarrying = {label: '工程站拆解料（+10建材 +6合金）', kind: 'salvage', material: 10, alloy: 6, heavy: 0, meds: 0}
        this.squadRecall()
        this.message = '小队已拆解工程站并携带 10 建材、6 合金返航！'
      }
      return true
    }
    if (poi.kind === 'recon') {
      poi.state = 'resolved'
      poi.choice = 'recover'
      this.reconBonus = true
      this.grantHeroXp(55)
      this.milestones.poisResolved++
      this.pushFx('loot', poi.x, poi.y)
      // Rescue 2 survivors who walk back to HQ.
      for (let i = 0; i < 2; i++) {
        const res = this.addResident(this.homeForNextResident(), 'arriving')
        res.x = poi.x + (i ? 20 : -20)
        res.y = poi.y + 30
        this.milestones.immigrantsArrived++
      }
      this.message = '高地侦察完成！已锁定下波敌军完整编制与侧翼路线，防线火力 +20%，2 名工程幸存者正护送回基地！'
      return true
    }
    if (poi.kind === 'supply') {
      poi.state = 'resolved'
      poi.choice = 'salvage'
      this.grantHeroXp(45)
      this.milestones.poisResolved++
      this.pushFx('loot', poi.x, poi.y)
      this.squadCarrying = {label: '轨道补给舱（+8合金 +2重件 +3医疗）', kind: 'supply', material: 4, alloy: 8, heavy: 2, meds: 3}
      this.squadRecall()
      this.message = '小队已开启东南补给舱，正护送合金、重型部件与医疗物资返回基地！'
      return true
    }
    return false
  }

  startWave(): boolean {
    if (this.waveState !== 'prepare' && this.waveState !== 'recovery') return false
    // Save deterministic pre-wave checkpoint before committing wave state!
    this.checkpointJson = this.exportSave(true)
    this.waveNumber++
    this.waveId = `${this.mode}-w${this.waveNumber}-${this.tick}`
    this.triggerId = this.mode === 'campaign' ? `chapter-${this.chapter}` : `endless-${this.waveNumber}`
    this.waveState = 'warning'
    this.waveCountdown = 90 * FRONTIER_HZ
    this.waveKilled = 0
    this.waveLostSoldiers = 0
    this.hiveAlert = 0
    this.prepareWavePlan(this.waveNumber)
    this.nav.markDirty()
    this.message = `虫潮预警（第 ${this.waveNumber} 波）：主攻来自「${SPAWN_SITES[this.waveSpawnLane].name}」${this.waveSecondaryLane && this.reconBonus ? `，次路侧翼来自「${SPAWN_SITES[this.waveSecondaryLane].name}」` : ''}，90 秒后抵达（准备完毕可提前迎战）。`
    return true
  }

  triggerEarlyWave(): boolean {
    if (this.waveState !== 'warning') return false
    this.waveCountdown = 0
    this.beginWaveAssault()
    return true
  }

  advanceChapter(): boolean {
    if (this.mode !== 'campaign' || this.waveState !== 'recovery') return false
    if (this.chapter < 3) {
      this.chapter++
      this.waveState = 'prepare'
      // Unlock/refresh a bonus supply wave challenge cleanly while preserving the exact colony.
      if (this.chapter === 2) {
        this.message = '进入第 2 章 · 峡谷防线：下一轮虫潮将从东北与北峡双路夹击，请修补防线并备齐重火力。'
      } else {
        this.message = '进入第 3 章 · 重型接驳高潮：最终虫潮将在风暴窗口中三路来袭，稳住中枢即可完成本篇战役！'
      }
      return true
    }
    this.mode = 'endless'
    this.waveState = 'prepare'
    this.message = '战役三章全部守成！殖民地已无缝转入无尽模式，可继续扩建并挑战更高波次。'
    return true
  }

  retryCheckpoint(): boolean {
    if (!this.checkpointJson) return false
    const res = this.importSave(this.checkpointJson)
    if (res.ok) this.message = '已从战前检查点恢复殖民地与小队状态，可重新布防。'
    return res.ok
  }

  exportSave(omitCheckpoint = false): string {
    return JSON.stringify({
      version: 1,
      tick: this.tick,
      rng: this.rng,
      mode: this.mode,
      chapter: this.chapter,
      stock: this.stock,
      buildings: this.buildings,
      trucks: this.trucks,
      residents: this.residents,
      units: this.units,
      enemies: this.enemies,
      pois: this.pois,
      nextId: this.nextId,
      rockRemaining: this.rockRemaining,
      metalRemaining: this.metalRemaining,
      arrivalPriority: this.arrivalPriority,
      waitingPassengers: this.waitingPassengers,
      cargoBudget: this.cargoBudget,
      arrivalTick: this.arrivalTick,
      lastArrivalTick: this.lastArrivalTick,
      lastArrival: this.lastArrival,
      batteryStored: this.batteryStored,
      targetGarrison: this.targetGarrison,
      zoneTargets: this.zoneTargets,
      turretBoost: this.turretBoost,
      reconBonus: this.reconBonus,
      hiveAlert: this.hiveAlert,
      waveState: this.waveState,
      waveNumber: this.waveNumber,
      waveId: this.waveId,
      triggerId: this.triggerId,
      waveCountdown: this.waveCountdown,
      waveTotalEnemies: this.waveTotalEnemies,
      waveSpawnQueue: this.waveSpawnQueue,
      waveSpawnLane: this.waveSpawnLane,
      waveSecondaryLane: this.waveSecondaryLane,
      waveKnownRoles: this.waveKnownRoles,
      waveKilled: this.waveKilled,
      waveLostSoldiers: this.waveLostSoldiers,
      lastSettlement: this.lastSettlement,
      heroLevel: this.heroLevel,
      heroXp: this.heroXp,
      perks: this.perks,
      pendingPerkPick: this.pendingPerkPick,
      skillCooldown: this.skillCooldown,
      skillActive: this.skillActive,
      downedHeroTimer: this.downedHeroTimer,
      squadOrder: this.squadOrder,
      squadOrderX: this.squadOrderX,
      squadOrderY: this.squadOrderY,
      squadReinforceZone: this.squadReinforceZone,
      squadCarrying: this.squadCarrying,
      milestones: this.milestones,
      message: this.message,
      checkpointJson: omitCheckpoint ? null : this.checkpointJson,
    })
  }

  importSave(raw: string): {ok: boolean, reason?: string} {
    try {
      const data = JSON.parse(raw)
      if (!data || data.version !== 1 || !Array.isArray(data.buildings)) {
        return {ok: false, reason: '存档格式不兼容或已损坏'}
      }
      this.tick = data.tick
      this.rng = data.rng
      this.mode = data.mode
      this.chapter = data.chapter
      this.stock = {...data.stock}
      this.buildings = data.buildings
      this.trucks = data.trucks
      this.residents = data.residents
      this.units = data.units
      this.enemies = data.enemies
      this.pois = data.pois
      this.fx = []
      this.nextId = data.nextId
      this.rockRemaining = data.rockRemaining
      this.metalRemaining = data.metalRemaining
      this.arrivalPriority = data.arrivalPriority
      this.waitingPassengers = data.waitingPassengers
      this.cargoBudget = data.cargoBudget
      this.arrivalTick = data.arrivalTick
      this.lastArrivalTick = data.lastArrivalTick
      this.lastArrival = data.lastArrival
      this.batteryStored = data.batteryStored
      this.targetGarrison = data.targetGarrison
      this.zoneTargets = data.zoneTargets
      this.turretBoost = data.turretBoost
      this.reconBonus = data.reconBonus
      this.hiveAlert = data.hiveAlert
      this.waveState = data.waveState
      this.waveNumber = data.waveNumber
      this.waveId = data.waveId
      this.triggerId = data.triggerId
      this.waveCountdown = data.waveCountdown
      this.waveTotalEnemies = data.waveTotalEnemies
      this.waveSpawnQueue = data.waveSpawnQueue
      this.waveSpawnLane = data.waveSpawnLane
      this.waveSecondaryLane = data.waveSecondaryLane
      this.waveKnownRoles = data.waveKnownRoles
      this.waveKilled = data.waveKilled
      this.waveLostSoldiers = data.waveLostSoldiers
      this.lastSettlement = data.lastSettlement
      this.heroLevel = data.heroLevel
      this.heroXp = data.heroXp
      this.perks = data.perks
      this.pendingPerkPick = data.pendingPerkPick
      this.skillCooldown = data.skillCooldown
      this.skillActive = data.skillActive
      this.downedHeroTimer = data.downedHeroTimer
      this.squadOrder = data.squadOrder
      this.squadOrderX = data.squadOrderX
      this.squadOrderY = data.squadOrderY
      this.squadReinforceZone = data.squadReinforceZone
      this.squadCarrying = data.squadCarrying
      this.milestones = data.milestones
      this.message = '存档已加载，殖民地从原模拟时刻无缝继续。'
      this.checkpointJson = data.checkpointJson ?? this.checkpointJson
      this.nav.markDirty()
      this.nav.sync(this.buildings, this.isWaveActive())
      return {ok: true}
    } catch {
      return {ok: false, reason: '存档解析失败'}
    }
  }

  // ---- Internal Helpers ----

  private isWaveActive(): boolean {
    return this.waveState === 'warning' || this.waveState === 'assault' || this.waveState === 'combat' || this.waveState === 'cleanup'
  }

  private weatherAt(tick: number): {slot: WeatherSlot, timeLeftTicks: number, forecast: FrontierWeatherWindow[]} {
    const cycleTotal = WEATHER_CYCLE.reduce((s, w) => s + w.durationTicks, 0)
    const offset = tick % cycleTotal
    let acc = 0, idx = 0
    for (let i = 0; i < WEATHER_CYCLE.length; i++) {
      if (offset < acc + WEATHER_CYCLE[i].durationTicks) { idx = i; break }
      acc += WEATHER_CYCLE[i].durationTicks
    }
    const slot = WEATHER_CYCLE[idx]
    const timeLeftTicks = acc + slot.durationTicks - offset
    const forecast: FrontierWeatherWindow[] = []
    let starts = timeLeftTicks
    for (let k = 1; k <= 2; k++) {
      const next = WEATHER_CYCLE[(idx + k) % WEATHER_CYCLE.length]
      forecast.push({
        kind: next.kind,
        label: next.label,
        windStrength: next.windStrength,
        intensity: next.intensity,
        startsIn: Math.ceil(starts / FRONTIER_HZ),
        duration: Math.round(next.durationTicks / FRONTIER_HZ),
      })
      starts += next.durationTicks
    }
    return {slot, timeLeftTicks, forecast}
  }

  private capacity(): {beds: number, service: number, attraction: number} {
    let beds = BASE_BEDS, service = BASE_SERVICE, attraction = 2
    for (const b of this.buildings) {
      if (b.state === 'ruined' || b.construction < 1) continue
      if (b.kind === 'habitat') {
        beds += b.level >= 2 ? 12 : 8
        if (b.level >= 2) attraction += 2
      }
      if (b.kind === 'circulation' && b.serviceActive) service += 8
      if (b.kind === 'clinic' && b.serviceActive) attraction += 4
    }
    return {beds, service, attraction}
  }

  private manifest(): {passengers: number, materials: number} {
    const {beds, service} = this.capacity()
    const demand = Math.min(this.waitingPassengers, Math.max(0, Math.min(beds, service) - this.residents.length))
    let passengers = 0, materials = 0
    const people = (n: number) => Math.min(demand - passengers, n)
    const goods = (n: number) => Math.min(this.cargoBudget - materials, n)
    if (this.arrivalPriority === 'materials') {
      materials = goods(4)
      passengers = people(4 - materials)
    } else if (this.arrivalPriority === 'people') {
      passengers = people(4)
      materials = goods(4 - passengers)
    } else {
      passengers = people(2)
      materials = goods(2)
      passengers += people(4 - passengers - materials)
      materials += goods(4 - passengers - materials)
    }
    return {passengers, materials}
  }

  private homeForNextResident(): number {
    const homes = this.buildings.filter(b => b.state !== 'ruined' && (b.kind === 'hq' || (b.kind === 'habitat' && b.construction >= 1)))
    return homes.find(h => {
      const cap = h.kind === 'hq' ? BASE_BEDS : h.level >= 2 ? 12 : 8
      return this.residents.filter(r => r.homeId === h.id).length < cap
    })?.id ?? 1
  }

  private residentDestination(id: number, building: Building, working: boolean): FrontierPoint {
    const slot = id % 16
    const xOffset = ((slot % 4) - 1.5) * 10
    const yOffset = (Math.floor(slot / 4) % 3) * 8
    return {x: building.x + xOffset, y: building.y + building.height / 2 + (working ? 11 : 17) + yOffset}
  }

  private allocateWorkAndPower(): void {
    const {slot} = this.weatherAt(this.tick)
    const civilians = this.residents.filter(r => r.role === 'resident' || r.role === 'worker')
    for (const r of civilians) { r.jobId = null; r.role = 'resident' }
    for (const b of this.buildings) {
      b.workers = 0
      b.power = 0
      b.powerYield = 0
    }
    const hq = this.buildings[0]
    if (hq && hq.state !== 'ruined') {
      const driver = civilians.shift()
      if (driver) { driver.jobId = hq.id; driver.role = 'worker'; hq.workers = 1 }
      hq.powerYield = BASE_POWER
    }

    // Step 1: Allocate workers by priority order (powerplants first so stable power stays online!).
    for (const kind of WORK_ORDER) {
      const def = BUILD_DEFS[kind]
      if (!def.workers) continue
      for (const b of this.buildings) {
        if (b.kind !== kind || b.construction < 1 || b.state === 'ruined' || !b.enabled) continue
        if (!civilians.length) break
        const n = Math.min(civilians.length, def.workers)
        for (let i = 0; i < n; i++) {
          const w = civilians.shift()!
          w.jobId = b.id
          w.role = 'worker'
        }
        b.workers = n
      }
    }

    // Step 2: Compute live power generation (Base + Powerplants + Weather-driven Wind).
    let basePower = hq && hq.state !== 'ruined' ? BASE_POWER : 0
    let windPower = 0
    let batteryCount = 0
    for (const b of this.buildings) {
      if (b.construction < 1 || b.state === 'ruined' || !b.enabled) continue
      if (b.kind === 'powerplant' && b.workers > 0) {
        b.powerYield = Math.round(BUILD_DEFS.powerplant.powerOutput * (b.workers / BUILD_DEFS.powerplant.workers))
        basePower += b.powerYield
      } else if (b.kind === 'wind') {
        const onRidge = distance(b, WIND_RIDGE_SITE) <= WIND_RIDGE_SITE.r
        const raw = slot.throttled ? 1 : Math.max(1, Math.round((5 + (onRidge ? 2 : 0)) * slot.windFactor))
        b.powerYield = raw
        windPower += raw
      } else if (b.kind === 'battery') {
        batteryCount++
      }
    }
    const maxStored = batteryCount * BATTERY_MAX
    this.batteryStored = Math.min(this.batteryStored, maxStored)

    // Calculate total demand to decide battery discharge vs charging.
    let totalDemand = 0
    for (const kind of POWER_ORDER) {
      const def = BUILD_DEFS[kind]
      if (!def.power) continue
      for (const b of this.buildings) {
        if (b.kind !== kind || b.construction < 1 || b.state === 'ruined' || !b.enabled) continue
        if (def.workers > 0 && b.workers === 0) continue
        totalDemand += def.power
      }
    }
    const generated = basePower + windPower
    let batteryDischarge = 0
    if (generated < totalDemand && batteryCount > 0 && this.batteryStored > 0) {
      const needed = Math.min(totalDemand - generated, batteryCount * BATTERY_DISCHARGE)
      const maxFromStore = this.batteryStored * FRONTIER_HZ
      batteryDischarge = Math.min(needed, maxFromStore)
      this.batteryStored = Math.max(0, this.batteryStored - batteryDischarge / FRONTIER_HZ)
    } else if (generated > totalDemand && maxStored > this.batteryStored) {
      const surplus = generated - totalDemand
      const chargeRate = Math.min(surplus * 0.85, batteryCount * 4)
      this.batteryStored = Math.min(maxStored, this.batteryStored + chargeRate / FRONTIER_HZ)
    }

    const totalCapacity = generated + batteryDischarge
    let remaining = totalCapacity
    let used = 0
    for (const kind of POWER_ORDER) {
      const def = BUILD_DEFS[kind]
      if (!def.power) continue
      for (const b of this.buildings) {
        if (b.kind !== kind || b.construction < 1 || b.state === 'ruined' || !b.enabled) continue
        if (def.workers > 0 && b.workers === 0) continue
        if (remaining >= def.power) {
          b.power = def.power
          remaining -= def.power
          used += def.power
        }
      }
    }
    this.lastPowerSummary = {
      used,
      capacity: Math.round(totalCapacity * 10) / 10,
      base: basePower,
      wind: windPower,
      batteryDischarge: Math.round(batteryDischarge * 10) / 10,
    }
  }

  private buildFacilities(): void {
    for (const b of this.buildings) {
      if (b.kind === 'hq' || b.state === 'ruined' || b.construction >= 1) continue
      const def = BUILD_DEFS[b.kind]
      b.construction = Math.min(1, b.construction + 1 / (def.buildSeconds * FRONTIER_HZ))
      b.progress = b.construction
      b.hp = Math.min(b.maxHp, Math.round(def.maxHp * (0.25 + 0.75 * b.construction)))
      if (b.construction >= 1) {
        b.state = 'idle'
        b.hp = b.maxHp
        b.reason = '施工完成'
        this.nav.markDirty()
        this.message = `${def.name}已建成投入使用。`
      }
    }
  }

  private operateBuilding(b: Building): void {
    if (b.kind === 'hq' || b.state === 'ruined' || b.construction < 1) return
    if (b.kind === 'wall') {
      b.state = 'running'
      b.progress = b.hp / b.maxHp
      b.reason = `实体装甲墙 · 耐久 ${Math.ceil(b.hp)}/${b.maxHp}`
      return
    }
    if (b.kind === 'gate') {
      b.state = 'running'
      const waveLock = b.gatePolicy === 'locked' || (b.gatePolicy === 'auto' && this.isWaveActive())
      const wantOpen = b.gatePolicy === 'open' || (!waveLock && this.hasFriendlyNear(b, 105))
      const target = wantOpen ? 1 : 0
      b.openRatio += Math.max(-0.08, Math.min(0.08, target - b.openRatio))
      b.progress = b.hp / b.maxHp
      b.reason = waveLock ? '战备锁闭 · 阻挡敌军' : wantOpen ? '自动开启放行友军' : '待命 · 友军接近自动开启'
      return
    }
    if (b.kind === 'habitat') {
      b.state = 'running'
      b.progress = 1
      b.reason = b.level >= 2 ? '2级宜居社区 · 12床位' : '标准居住舱 · 8床位（有环控与医务站可升级）'
      return
    }
    if (b.kind === 'battery') {
      const cap = Math.max(1, this.buildings.filter(x => x.kind === 'battery' && x.construction >= 1 && x.state !== 'ruined').length * BATTERY_MAX)
      b.state = 'running'
      b.progress = this.batteryStored / cap
      b.reason = `储能 ${Math.round(this.batteryStored)}/${cap} 容量·秒`
      return
    }
    if (b.kind === 'wind') {
      const {slot} = this.weatherAt(this.tick)
      b.state = b.enabled ? 'running' : 'waiting'
      b.progress = b.powerYield / 7
      b.reason = !b.enabled ? '已暂停' : slot.throttled ? '沙暴限功率保护 · 输出 1 电' : `实时风电输出 ${b.powerYield} 电`
      return
    }
    if (b.kind === 'powerplant') {
      b.state = b.enabled && b.workers > 0 ? 'running' : 'waiting'
      b.progress = b.workers > 0 ? 1 : 0
      b.reason = b.workers > 0 ? `稳定输出 ${b.powerYield} 电力` : '等待操作工人'
      return
    }
    b.serviceActive = false
    if (!b.enabled) { b.state = 'waiting'; b.reason = '已暂停'; return }
    const def = BUILD_DEFS[b.kind]
    if (def.workers > 0 && !b.workers) { b.state = 'waiting'; b.reason = '等待劳动力'; return }
    if (def.power > 0 && b.power < def.power) { b.state = 'waiting'; b.reason = '电力不足，可增建风电/电站/储能'; return }
    b.state = 'running'

    if (b.kind === 'turret') {
      this.operateTurret(b)
      return
    }
    if (b.kind === 'barracks') {
      this.operateBarracks(b)
      return
    }
    if (b.kind === 'circulation') {
      if (!b.serviceTicks) {
        if (b.input < 1) { b.state = 'waiting'; b.reason = '等待净水配送'; return }
        b.input--
        b.serviceTicks = 30 * FRONTIER_HZ
      }
      b.serviceActive = true
      b.progress = b.serviceTicks / (30 * FRONTIER_HZ)
      b.serviceTicks--
      b.reason = '正常运行 · 开放 8 个环控名额'
      return
    }
    if (b.kind === 'clinic') {
      if (!b.serviceTicks) {
        if (b.input < 1) {
          if (this.stock.meds >= 1) {
            this.stock.meds--
            b.serviceTicks = 40 * FRONTIER_HZ
          } else {
            b.state = 'waiting'; b.reason = '等待医疗物资（建生物制药站）'; return
          }
        } else {
          b.input--
          b.serviceTicks = 40 * FRONTIER_HZ
        }
      }
      b.serviceActive = true
      b.progress = b.serviceTicks / (40 * FRONTIER_HZ)
      b.serviceTicks--
      b.reason = '医疗运行中 · 提升移民意愿并加速回营治疗'
      return
    }
    if (b.kind === 'armory') {
      const wantHeavy = b.armoryMode === 'heavy' || (b.armoryMode === 'balanced' && b.armoryToggle % 2 === 1)
      const period = (wantHeavy ? 22 : 14) * FRONTIER_HZ
      if (b.output >= 6) { b.state = 'waiting'; b.reason = '军备出货区已满，等待货车转运'; return }
      if (!b.crafting) {
        const needAlloy = wantHeavy ? 2 : 1
        if (this.stock.material < 1 || this.stock.alloy < needAlloy) {
          b.state = 'waiting'
          b.reason = wantHeavy ? '等待 1建材+2合金 造重型部件' : '等待 1建材+1合金 造步兵装具'
          return
        }
        this.stock.material -= 1
        this.stock.alloy -= needAlloy
        b.crafting = true
      }
      b.craftTicks += b.workers / def.workers
      if (b.craftTicks >= period) {
        if (wantHeavy) this.stock.heavy++
        else { this.stock.gear++; this.milestones.gearProduced++ }
        b.craftTicks = 0
        b.crafting = false
        b.armoryToggle++
      }
      b.progress = b.craftTicks / period
      b.reason = wantHeavy ? '正在装配重型部件 (1建材+2合金)' : '正在制造步兵装具 (1建材+1合金)'
      return
    }

    // Standard material producers: mine, factory, metalmine, smelter, water, biomed
    const periodSec = b.kind === 'mine' || b.kind === 'factory' ? 12
      : b.kind === 'metalmine' ? 14
      : b.kind === 'smelter' ? 15
      : b.kind === 'water' ? 18 : 20
    const period = periodSec * FRONTIER_HZ
    const output = b.kind === 'mine' ? Math.min(2, this.rockRemaining)
      : b.kind === 'metalmine' ? Math.min(2, this.metalRemaining)
      : b.kind === 'water' ? 3 : 1
    const limit = b.kind === 'water' ? 9 : 8
    if (!output) { b.state = 'waiting'; b.reason = '矿脉储量已耗尽'; return }
    if (b.output + output > limit) { b.state = 'waiting'; b.reason = '出料仓已满，等待货车拉运'; return }
    if (!b.crafting) {
      if (b.kind === 'factory' || b.kind === 'smelter') {
        if (b.input < 2) {
          b.state = 'waiting'
          b.reason = b.kind === 'factory' ? '等待货车送入岩矿' : '等待货车送入金属矿'
          return
        }
        b.input -= 2
      } else if (b.kind === 'biomed') {
        if (b.input < 1) { b.state = 'waiting'; b.reason = '等待货车送入净水'; return }
        b.input -= 1
      }
      b.crafting = true
    }
    b.craftTicks += b.workers / def.workers
    if (b.craftTicks >= period) {
      b.output += output
      if (b.kind === 'mine') this.rockRemaining -= output
      if (b.kind === 'metalmine') this.metalRemaining -= output
      if (b.kind === 'factory') this.milestones.materialProduced += output
      b.craftTicks = 0
      b.crafting = false
    }
    b.progress = b.craftTicks / period
    b.reason = b.kind === 'mine' ? '采掘建筑岩矿'
      : b.kind === 'metalmine' ? '采掘金属原矿'
      : b.kind === 'factory' ? '加工结构建材'
      : b.kind === 'smelter' ? '冶炼工业合金'
      : b.kind === 'water' ? '净水采集处理'
      : '生物培养制药'
  }

  private operateTurret(b: Building): void {
    b.firing = false
    if (b.attackCooldown > 0) b.attackCooldown--
    const range = this.turretBoost ? 345 : 290
    const cd = this.turretBoost ? 9 : 13
    const dmg = Math.round((this.turretBoost ? 28 : 22) * (this.reconBonus ? 1.2 : 1))
    let best: EnemyUnit | null = null, bestScore = Infinity
    for (const e of this.enemies) {
      const d = distance(b, e)
      if (d > range) continue
      const score = d - (e.role === 'breacher' ? 95 : 0)
      if (score < bestScore) { bestScore = score; best = e }
    }
    if (best) {
      b.angle = detAtan2(best.y - b.y, best.x - b.x)
      if (b.attackCooldown <= 0) {
        b.attackCooldown = cd
        b.firing = true
        best.hp -= dmg
        this.pushFx('turret', b.x, b.y, best.x, best.y)
      }
      b.reason = this.turretBoost ? '工程模块增幅开火中 (+35% 射速)' : '自动防空/反虫交战中'
    } else {
      b.reason = this.turretBoost ? '已强化警戒 · 射程 345' : '自动警戒待命 · 射程 290'
    }
    b.progress = b.hp / b.maxHp
  }

  private operateBarracks(b: Building): void {
    // Priority 1: replace fallen regular squad members (max 4 non-hero).
    const regularSquad = this.units.filter(u => u.squad && u.role !== 'hero')
    const needSquadRole: FrontierSquadRole | null = regularSquad.length < 4
      ? (!regularSquad.some(u => u.role === 'medic') ? 'medic'
        : !regularSquad.some(u => u.role === 'firebat') ? 'firebat' : 'marine')
      : null
    const garrisonCount = this.units.filter(u => !u.squad).length
    const needGarrison = garrisonCount < this.targetGarrison
    if (!needSquadRole && !needGarrison) {
      b.progress = 0
      b.trainTicks = 0
      b.reason = `编制已满（守备 ${garrisonCount}/${this.targetGarrison}）`
      return
    }
    const candidate = this.residents.find(r => r.role === 'resident')
    if (!candidate) { b.state = 'waiting'; b.reason = '等待空闲待业居民入伍'; return }
    if (this.stock.gear < 1) { b.state = 'waiting'; b.reason = '等待军工坊产出步兵装具'; return }
    b.trainTicks++
    const trainPeriod = 10 * FRONTIER_HZ
    b.progress = b.trainTicks / trainPeriod
    b.reason = needSquadRole ? `正在整备小队补员（${needSquadRole}）` : `正在训练守备士兵 (${garrisonCount}/${this.targetGarrison})`
    if (b.trainTicks >= trainPeriod) {
      b.trainTicks = 0
      this.stock.gear--
      if (needSquadRole) {
        candidate.role = 'squad'
        candidate.jobId = null
        const c = this.squadCenter()
        this.spawnCombatUnit(needSquadRole, true, candidate.id, b.x, b.y + b.height / 2 + 18, 'reserve')
        this.routeSquadTo(c.x, c.y)
        this.message = '整备兵营已为英雄小队补充一名新队员！'
      } else {
        candidate.role = 'garrison'
        candidate.jobId = null
        const zone = this.pickZoneForNewGarrison()
        this.spawnCombatUnit('marine', false, candidate.id, b.x, b.y + b.height / 2 + 18, zone)
        this.message = `新守备士兵已完成整备，正前往「${DEFENSE_ZONES[zone].name}」。`
      }
    }
  }

  private pickZoneForNewGarrison(): FrontierZoneId {
    const order: FrontierZoneId[] = ['ne', 'north', 'reserve']
    for (const z of order) {
      const assigned = this.units.filter(u => !u.squad && u.zone === z).length
      if (assigned < this.zoneTargets[z]) return z
    }
    return 'ne'
  }

  private reassignGarrisonZones(): void {
    const guards = this.units.filter(u => !u.squad)
    let i = 0
    for (const z of ['ne', 'north', 'reserve'] as const) {
      for (let k = 0; k < this.zoneTargets[z] && i < guards.length; k++, i++) {
        guards[i].zone = z
      }
    }
    while (i < guards.length) guards[i++].zone = 'reserve'
  }

  private hasFriendlyNear(b: Building, radius: number): boolean {
    for (const t of this.trucks) if (distance(t, b) <= radius) return true
    for (const u of this.units) if (!u.downed && distance(u, b) <= radius) return true
    return false
  }

  // ---- Freight & Truck Logistics ----

  private sourceMaterial(b: Building, kind: FrontierMaterial): number {
    if (b.kind === 'hq') return this.stock[kind]
    if (b.kind === 'mine' && kind === 'rock') return b.output
    if (b.kind === 'metalmine' && kind === 'metal') return b.output
    if (b.kind === 'water' && kind === 'water') return b.output
    if (b.kind === 'factory' && kind === 'material') return b.output
    if (b.kind === 'smelter' && kind === 'alloy') return b.output
    if (b.kind === 'biomed' && kind === 'meds') return b.output
    return 0
  }

  private reservedSource(id: number, kind: FrontierMaterial): number {
    let n = 0
    for (const t of this.trucks) if (t.task?.sourceId === id && t.task.kind === kind && !t.cargo) n += t.task.amount
    return n
  }

  private reservedDest(id: number, kind: FrontierMaterial): number {
    let n = 0
    for (const t of this.trucks) if (t.task?.destinationId === id && t.task.kind === kind) n += t.task.amount
    return n
  }

  private capacityForDelivery(b: Building, kind: FrontierMaterial): number {
    if (b.kind === 'hq') {
      if (kind === 'material' || kind === 'alloy' || kind === 'meds') return 10000
      return Math.max(0, (kind === 'water' ? 14 : 8) - this.stock[kind])
    }
    if (b.kind === 'factory' && kind === 'rock') return Math.max(0, 8 - b.input)
    if (b.kind === 'smelter' && kind === 'metal') return Math.max(0, 8 - b.input)
    if (b.kind === 'circulation' && kind === 'water') return Math.max(0, 4 - b.input)
    if (b.kind === 'biomed' && kind === 'water') return Math.max(0, 4 - b.input)
    if (b.kind === 'clinic' && kind === 'meds') return Math.max(0, 4 - b.input)
    return 0
  }

  private taskFor(truck: Truck): FreightTask | null {
    const ready = this.buildings.filter(b => b.construction >= 1 && b.state !== 'ruined')
    const hq = ready[0]
    if (!hq) return null
    const find = (kind: FrontierMaterial, dests: Building[]): FreightTask | null => {
      let best: FreightTask | null = null, bestDist = Infinity
      for (const dest of dests) {
        const room = this.capacityForDelivery(dest, kind) - this.reservedDest(dest.id, kind)
        if (room <= 0) continue
        for (const src of ready) {
          if (src.id === dest.id) continue
          const qty = Math.min(TRUCK_CAPACITY, Math.floor(room), this.sourceMaterial(src, kind) - this.reservedSource(src.id, kind))
          if (qty <= 0) continue
          const cost = distance(truck, src) + distance(src, dest)
          if (cost < bestDist) {
            best = {kind, amount: qty, sourceId: src.id, destinationId: dest.id}
            bestDist = cost
          }
        }
      }
      return best
    }
    const ofKind = (k: FrontierBuildKind) => ready.filter(b => b.enabled && b.kind === k)
    return find('material', [hq])
      ?? find('alloy', [hq])
      ?? find('meds', ofKind('clinic'))
      ?? find('meds', [hq])
      ?? find('water', ofKind('circulation'))
      ?? find('water', ofKind('biomed'))
      ?? find('rock', ofKind('factory'))
      ?? find('metal', ofKind('smelter'))
      ?? find('water', [hq])
      ?? find('rock', [hq])
      ?? find('metal', [hq])
  }

  private dockPoint(b: Building, from: FrontierPoint): FrontierPoint {
    const pts = b.kind === 'hq' ? [
      {x: WAREHOUSE_SITE.x + WAREHOUSE_SITE.r + 14, y: WAREHOUSE_SITE.y},
      {x: WAREHOUSE_SITE.x, y: WAREHOUSE_SITE.y + WAREHOUSE_SITE.r + 14},
      {x: WAREHOUSE_SITE.x - WAREHOUSE_SITE.r - 14, y: WAREHOUSE_SITE.y},
      {x: WAREHOUSE_SITE.x, y: WAREHOUSE_SITE.y - WAREHOUSE_SITE.r - 14},
    ] : [
      {x: b.x, y: b.y + b.height / 2 + 16},
      {x: b.x + b.width / 2 + 16, y: b.y},
      {x: b.x, y: b.y - b.height / 2 - 16},
      {x: b.x - b.width / 2 - 16, y: b.y},
    ]
    const open = pts.filter(p => this.nav.isWalkable(p, false))
    open.sort((a, c) => distance(a, from) - distance(c, from))
    return open[0] ?? pts[0]
  }

  private reRouteActiveTrucks(): void {
    this.nav.sync(this.buildings, this.isWaveActive())
    for (const truck of this.trucks) {
      if (truck.state === 'toPickup' || truck.state === 'toDelivery') {
        truck.route = this.nav.route(truck, {x: truck.targetX, y: truck.targetY}, false)
      }
    }
  }

  private operateTruck(truck: Truck): void {
    if (truck.state === 'idle') {
      const task = this.taskFor(truck)
      if (!task) return
      const src = this.buildings.find(b => b.id === task.sourceId)
      if (!src) return
      const dock = this.dockPoint(src, truck)
      const route = this.nav.route(truck, dock, false)
      if (!route.length) return
      truck.task = task
      truck.targetX = dock.x
      truck.targetY = dock.y
      truck.route = route
      truck.state = 'toPickup'
      return
    }
    const task = truck.task
    const src = task ? this.buildings.find(b => b.id === task.sourceId) : undefined
    const dest = task ? this.buildings.find(b => b.id === task.destinationId) : undefined
    if (!task || !src || !dest || src.state === 'ruined' || dest.state === 'ruined') {
      if (truck.cargo) this.stock[truck.cargo.kind] += truck.cargo.amount
      truck.cargo = null; truck.task = null; truck.route = []; truck.state = 'idle'
      return
    }
    if (truck.state === 'toPickup') {
      if (!truck.route.length) { truck.state = 'idle'; truck.task = null; return }
      if (advancePoint(truck, truck.route[0], TRUCK_SPEED)) truck.route.shift()
      if (!truck.route.length) { truck.state = 'loading'; truck.wait = DOCK_TRANSFER_TICKS }
    } else if (truck.state === 'loading') {
      if (--truck.wait > 0) return
      const amt = Math.min(task.amount, this.sourceMaterial(src, task.kind))
      if (!amt) { truck.task = null; truck.state = 'idle'; return }
      if (src.kind === 'hq') this.stock[task.kind] -= amt
      else src.output -= amt
      truck.cargo = {kind: task.kind, amount: amt}
      const dock = this.dockPoint(dest, truck)
      truck.targetX = dock.x
      truck.targetY = dock.y
      truck.route = this.nav.route(truck, dock, false)
      truck.state = 'toDelivery'
    } else if (truck.state === 'toDelivery') {
      if (!truck.route.length) {
        const dock = this.dockPoint(dest, truck)
        truck.route = this.nav.route(truck, dock, false)
        if (!truck.route.length) return
      }
      if (advancePoint(truck, truck.route[0], TRUCK_SPEED)) truck.route.shift()
      if (!truck.route.length) { truck.state = 'unloading'; truck.wait = DOCK_TRANSFER_TICKS }
    } else if (truck.state === 'unloading' && --truck.wait <= 0) {
      if (truck.cargo) {
        const {kind, amount} = truck.cargo
        if (kind === 'rock' && src.kind === 'mine') this.milestones.rockDelivered += amount
        if (dest.kind === 'hq') {
          this.stock[kind] += amount
          if (kind === 'material' && src.kind === 'factory') this.milestones.materialDelivered += amount
          if (kind === 'alloy' && src.kind === 'smelter') this.milestones.alloyDelivered += amount
        } else {
          dest.input += amount
          if (dest.kind === 'factory' && kind === 'rock') this.milestones.rockFedToFactory += amount
          if (dest.kind === 'circulation' && kind === 'water') this.milestones.waterDelivered += amount
        }
      }
      truck.cargo = null; truck.task = null; truck.route = []; truck.state = 'idle'
    }
  }

  // ---- Arrivals & Residents ----

  private handleArrivals(): void {
    const {beds, service, attraction} = this.capacity()
    if (this.tick % (18 * FRONTIER_HZ) === 0 && Math.min(beds, service) > this.residents.length) {
      this.waitingPassengers = Math.min(14, this.waitingPassengers + Math.max(2, Math.floor(attraction / 2)))
    }
    if (this.tick < this.arrivalTick) return
    const arrival = this.manifest()
    this.lastArrival = arrival
    this.lastArrivalTick = this.tick
    this.arrivalTick += FLIGHT_PERIOD
    for (let i = 0; i < arrival.passengers; i++) this.addResident(this.homeForNextResident(), 'arriving')
    this.milestones.immigrantsArrived += arrival.passengers
    this.waitingPassengers = Math.max(0, this.waitingPassengers - arrival.passengers)
    this.stock.material += arrival.materials
    this.cargoBudget -= arrival.materials
    if (arrival.passengers || arrival.materials) {
      this.message = `接驳航船抵达：迁入 ${arrival.passengers} 名新居民、卸载 ${arrival.materials} 结构建材。`
    }
  }

  private flightFrame(): FrontierShipFrame {
    const since = this.tick - this.lastArrivalTick
    const until = this.arrivalTick - this.tick
    const entrance = {x: FRONTIER_MAP_WIDTH + 140, y: LANDING_PAD_SITE.y + 80}
    if (since >= 0 && since < LANDED_TICKS) {
      return {...LANDING_PAD_SITE, state: 'landed', progress: since / LANDED_TICKS, ...this.lastArrival}
    }
    if (since >= LANDED_TICKS && since < LANDED_TICKS + DEPART_TICKS) {
      const t = (since - LANDED_TICKS) / DEPART_TICKS
      return {
        x: LANDING_PAD_SITE.x + (entrance.x - LANDING_PAD_SITE.x) * t,
        y: LANDING_PAD_SITE.y + (entrance.y - LANDING_PAD_SITE.y) * t,
        state: 'depart', progress: t, passengers: 0, materials: 0,
      }
    }
    if (until <= APPROACH_TICKS) {
      const t = Math.max(0, 1 - until / APPROACH_TICKS)
      return {
        x: entrance.x + (LANDING_PAD_SITE.x - entrance.x) * t,
        y: entrance.y + (LANDING_PAD_SITE.y - entrance.y) * t,
        state: 'approach', progress: t, ...this.manifest(),
      }
    }
    return {...entrance, state: 'away', progress: 0, passengers: 0, materials: 0}
  }

  private moveResidents(): void {
    for (const r of this.residents) {
      if (r.role === 'garrison' || r.role === 'squad') continue
      let building = this.buildings.find(b => b.id === r.homeId && b.state !== 'ruined') ?? this.buildings[0]
      if (!building) continue
      if (r.role !== 'arriving') {
        if (r.jobId !== null) {
          building = this.buildings.find(b => b.id === r.jobId && b.state !== 'ruined') ?? building
        }
        r.movingTo = this.residentDestination(r.id, building, r.role === 'worker')
      }
      if (advancePoint(r, r.movingTo, RESIDENT_SPEED) && r.role === 'arriving') {
        r.role = 'resident'
        this.milestones.immigrantsSettled++
        if (this.milestones.immigrantsSettled === 1) {
          this.message = '首位接驳居民已正式入住，开始加入殖民地岗位或守备招募。'
        }
      }
    }
  }

  // ---- Squad, Garrison & Combat ----

  private squadCenter(): FrontierPoint {
    const live = this.units.filter(u => u.squad && !u.downed)
    if (!live.length) return {x: HQ_SITE.x + 100, y: HQ_SITE.y - 70}
    const hero = live.find(u => u.role === 'hero')
    if (hero) return {x: hero.x, y: hero.y}
    return {
      x: live.reduce((s, u) => s + u.x, 0) / live.length,
      y: live.reduce((s, u) => s + u.y, 0) / live.length,
    }
  }

  private routeSquadTo(tx: number, ty: number): void {
    this.nav.sync(this.buildings, this.isWaveActive())
    const members = this.units.filter(u => u.squad && !u.downed)
    members.forEach((u, idx) => {
      const off = formationOffset(u.role, idx)
      const dst = {
        x: Math.max(40, Math.min(FRONTIER_MAP_WIDTH - 40, tx + off.x)),
        y: Math.max(40, Math.min(FRONTIER_MAP_HEIGHT - 40, ty + off.y)),
      }
      u.homeX = dst.x
      u.homeY = dst.y
      u.route = this.nav.route(u, dst, false)
    })
  }

  private grantHeroXp(amount: number): void {
    this.heroXp += amount
    const nextXp = this.heroLevel === 1 ? 90 : this.heroLevel === 2 ? 210 : 9999
    if (this.heroLevel < 3 && this.heroXp >= nextXp) {
      this.heroLevel++
      this.pendingPerkPick = true
      const hero = this.units.find(u => u.role === 'hero')
      if (hero) {
        hero.maxHp += 40
        hero.hp = Math.min(hero.maxHp, hero.hp + 50)
      }
      this.message = `英雄升级至 Lv.${this.heroLevel}！请在右侧小队面板选择一项新专精。`
    }
  }

  private stepCombatUnits(): void {
    if (this.skillCooldown > 0) this.skillCooldown--
    if (this.skillActive > 0) this.skillActive--
    if (this.downedHeroTimer > 0) {
      this.downedHeroTimer--
      if (this.downedHeroTimer === 0) {
        const hero = this.units.find(u => u.role === 'hero')
        if (hero) {
          hero.downed = false
          hero.x = HQ_SITE.x + 100
          hero.y = HQ_SITE.y - 70
          hero.hp = Math.round(hero.maxHp * 0.8)
          this.message = '英雄已在基地医疗整备完成，重新归队！'
        }
      }
    }

    const clinicActive = this.buildings.some(b => b.kind === 'clinic' && b.serviceActive)
    const hero = this.units.find(u => u.role === 'hero' && !u.downed)

    // Deliver carried POI payload once squad returns near HQ.
    if (this.squadCarrying) {
      const sc = this.squadCenter()
      if (distance(sc, HQ_SITE) < 220) {
        const p = this.squadCarrying
        this.stock.material += p.material
        this.stock.alloy += p.alloy
        this.stock.heavy += p.heavy
        this.stock.meds += p.meds
        if (p.kind === 'module') {
          this.turretBoost = true
          this.message = '重型工程模块已送达中枢！所有火力平台射速 +35%、射程提升，并入库 +1 重型部件！'
        } else {
          this.message = `远征物资已入库：${p.label}。`
        }
        this.pushFx('loot', HQ_SITE.x, HQ_SITE.y)
        this.squadCarrying = null
      }
    }

    for (const u of this.units) {
      if (u.downed) continue
      u.firing = false
      u.moving = false
      u.healingTarget = null
      if (u.attackCooldown > 0) u.attackCooldown--
      const buffed = this.skillActive > 0 && hero != null && distance(u, hero) <= 260
      u.commandBuff = buffed
      const st = SQUAD_STATS[u.role]
      const speed = (u.squad ? SQUAD_SPEED : UNIT_SPEED) * (buffed && this.perks.includes('evac') ? 1.35 : 1)

      // Base/clinic healing when out of combat near HQ.
      if (distance(u, HQ_SITE) < 250 && u.hp < u.maxHp && this.tick % 10 === 0) {
        u.hp = Math.min(u.maxHp, u.hp + (clinicActive ? 6 : 2.5))
      }

      // Garrison zone positioning.
      if (!u.squad) {
        const z = DEFENSE_ZONES[u.zone]
        const slot = (u.id % 6)
        const desired = {x: z.x + ((slot % 3) - 1) * 38, y: z.y + Math.floor(slot / 3) * 34}
        u.homeX = desired.x
        u.homeY = desired.y
        if (!u.route.length && distance(u, desired) > 48 && ++u.repathTicks >= 20) {
          u.repathTicks = 0
          u.route = this.nav.route(u, desired, false)
        }
      }

      // Medic auto-heal injured squad/garrison member in range.
      if (u.role === 'medic') {
        let patient: CombatUnit | null = null, lowRatio = 0.96
        for (const ally of this.units) {
          if (ally.downed || ally.id === u.id) continue
          const ratio = ally.hp / ally.maxHp
          if (ratio < lowRatio && distance(u, ally) <= st.range) {
            lowRatio = ratio
            patient = ally
          }
        }
        if (patient) {
          u.angle = detAtan2(patient.y - u.y, patient.x - u.x)
          u.healingTarget = patient.id
          if (u.attackCooldown <= 0) {
            u.attackCooldown = st.cdTicks
            patient.hp = Math.min(patient.maxHp, patient.hp + (clinicActive ? 14 : 10))
            this.pushFx('heal', u.x, u.y, patient.x, patient.y)
          }
          continue
        }
      }

      // Movement along route unless stopping to engage (if move-only, keep walking unless very close; if attack/idle/reinforce, stop & shoot!).
      const engageRange = st.range
      let target: EnemyUnit | null = null, bestD = Infinity
      const allowFightWhileMoving = !u.squad || this.squadOrder !== 'move' && this.squadOrder !== 'recall'
      if (st.damage > 0 && (allowFightWhileMoving || !u.route.length)) {
        for (const e of this.enemies) {
          const d = distance(u, e)
          if (d <= engageRange && d < bestD) { bestD = d; target = e }
        }
      }

      if (target) {
        u.angle = detAtan2(target.y - u.y, target.x - u.x)
        if (u.attackCooldown <= 0) {
          const cdMult = buffed ? 0.68 : 1
          u.attackCooldown = Math.max(5, Math.round(st.cdTicks * cdMult))
          u.firing = true
          u.shotAt = this.tick / FRONTIER_HZ
          const bonus = (u.role === 'hero' ? 1 + (this.heroLevel - 1) * 0.2 : 1) * (this.reconBonus ? 1.15 : 1)
          const dmg = Math.round(st.damage * bonus)
          target.hp -= dmg
          if (u.role === 'firebat') {
            this.pushFx('flame', u.x, u.y, target.x, target.y)
            // Small flame cone splash!
            for (const other of this.enemies) {
              if (other.id !== target.id && distance(target, other) < 62) other.hp -= Math.round(dmg * 0.55)
            }
          } else {
            this.pushFx('shot', u.x, u.y, target.x, target.y)
          }
        }
      } else if (u.route.length) {
        const next = u.route[0]
        u.angle = detAtan2(next.y - u.y, next.x - u.x)
        u.moving = true
        if (advancePoint(u, next, speed)) u.route.shift()
      } else if (u.squad && this.squadOrder === 'attack') {
        // Chase nearby enemy within 260 of attack point.
        const near = this.enemies.find(e => distance(e, {x: this.squadOrderX, y: this.squadOrderY}) < 240)
        if (near && distance(u, near) > engageRange * 0.85) {
          u.angle = detAtan2(near.y - u.y, near.x - u.x)
          u.moving = true
          advancePoint(u, near, speed)
        }
      }
    }

    // Soft separation among friendly combat units so they read clearly in 3D.
    for (let i = 0; i < this.units.length; i++) {
      const a = this.units[i]
      if (a.downed) continue
      for (let j = i + 1; j < this.units.length; j++) {
        const b = this.units[j]
        if (b.downed) continue
        const dx = b.x - a.x, dy = b.y - a.y, d = detHypot(dx, dy)
        if (d > 0.1 && d < 24) {
          const push = (24 - d) * 0.12
          a.x -= (dx / d) * push; a.y -= (dy / d) * push
          b.x += (dx / d) * push; b.y += (dy / d) * push
        }
      }
    }
  }

  // ---- POIs & Enemies & Waves ----

  private prepareWavePlan(num: number): void {
    this.waveSpawnQueue = []
    this.waveSpawnLane = 'ne'
    this.waveSecondaryLane = num >= 2 ? 'north' : null
    const thirdLane = num >= 3 ? 'se' : null
    const roles: FrontierEnemyRole[] = ['runner', 'breacher']
    if (num >= 2) roles.push('spitter')
    this.waveKnownRoles = roles

    const runnerCount = 10 + num * 4
    const breacherCount = Math.min(4, num)
    const spitterCount = num >= 2 ? 2 + (num - 2) * 2 : 0
    const addBatch = (delaySec: number, lane: 'ne' | 'north' | 'se', role: FrontierEnemyRole, count: number) => {
      for (let i = 0; i < count; i++) {
        this.waveSpawnQueue.push({atTick: Math.round((delaySec + i * 0.45) * FRONTIER_HZ), lane, role})
      }
    }
    addBatch(0, 'ne', 'runner', Math.ceil(runnerCount * 0.5))
    addBatch(4, 'ne', 'breacher', Math.ceil(breacherCount * 0.5))
    if (spitterCount > 0) addBatch(7, 'ne', 'spitter', Math.ceil(spitterCount * 0.5))

    const secondLane = this.waveSecondaryLane ?? 'ne'
    addBatch(15, secondLane, 'runner', Math.floor(runnerCount * 0.5))
    if (breacherCount > 1) addBatch(18, secondLane, 'breacher', Math.floor(breacherCount * 0.5))
    if (spitterCount > 1) addBatch(20, thirdLane ?? secondLane, 'spitter', Math.floor(spitterCount * 0.5))
    if (thirdLane) addBatch(24, thirdLane, 'runner', 4 + num)

    this.waveSpawnQueue.sort((a, b) => a.atTick - b.atTick)
    this.waveTotalEnemies = this.waveSpawnQueue.length
  }

  private beginWaveAssault(): void {
    this.waveState = 'assault'
    const baseTick = this.tick
    for (const item of this.waveSpawnQueue) item.atTick += baseTick
    this.nav.markDirty()
    this.message = `第 ${this.waveNumber} 波虫潮已全面出击！闸门进入战备，守军与火力平台自动迎敌！`
  }

  private stepWavesAndPois(): void {
    // Repaired engineering outpost produces steady alloy trickle.
    for (const poi of this.pois) {
      if (poi.state === 'guarded') {
        const alive = this.enemies.filter(e => e.wild && e.poiId === poi.id).length
        if (alive === 0) {
          poi.state = 'ready'
          this.message = `「${poi.name}」守卫已肃清！可在小队面板执行处分与回收。`
        }
      } else if (poi.kind === 'engineering' && poi.state === 'resolved' && poi.choice === 'repair') {
        if (++poi.outpostTicks >= 25 * FRONTIER_HZ) {
          poi.outpostTicks = 0
          this.stock.alloy++
          this.milestones.alloyDelivered++
        }
      }
    }

    if (this.waveState === 'warning') {
      if (--this.waveCountdown <= 0) this.beginWaveAssault()
    } else if (this.waveState === 'assault') {
      while (this.waveSpawnQueue.length && this.waveSpawnQueue[0].atTick <= this.tick) {
        const item = this.waveSpawnQueue.shift()!
        const sp = SPAWN_SITES[item.lane]
        const st = ENEMY_STATS[item.role]
        const jx = (this.rand() - 0.5) * 90
        const jy = (this.rand() - 0.5) * 90
        this.enemies.push({
          id: this.nextId++, role: item.role,
          x: sp.x + jx, y: sp.y + jy,
          hp: st.maxHp, maxHp: st.maxHp,
          angle: Math.PI * 0.75, moving: false, attacking: false, wild: false, poiId: null,
          route: [], breachId: null, commitTicks: 0, attackCooldown: 0, homeX: HQ_SITE.x, homeY: HQ_SITE.y, repathTicks: 0,
        })
      }
      if (!this.waveSpawnQueue.length) this.waveState = 'combat'
    } else if (this.waveState === 'combat' || this.waveState === 'cleanup') {
      const waveAlive = this.enemies.filter(e => !e.wild).length
      if (waveAlive <= 3 && this.waveState === 'combat') this.waveState = 'cleanup'
      if (waveAlive === 0) {
        const salvageMat = 10 + this.waveNumber * 4
        const salvageAlloy = 4 + this.waveNumber * 2
        this.stock.material += salvageMat
        this.stock.alloy += salvageAlloy
        this.milestones.wavesCleared++
        this.grantHeroXp(65)
        const {count, ruined} = this.computeRepairNeeds()
        this.lastSettlement = {
          waveId: this.waveId, waveNumber: this.waveNumber, victory: true,
          killed: this.waveKilled, lostSoldiers: this.waveLostSoldiers,
          structuresDamaged: count, structuresRuined: ruined,
          salvageMaterial: salvageMat, salvageAlloy,
          summary: `击退第 ${this.waveNumber} 波！战场回收 +${salvageMat} 建材、+${salvageAlloy} 合金，英雄获得 65 经验。`,
        }
        this.waveState = 'recovery'
        this.nav.markDirty()
        this.checkpointJson = this.exportSave(true)
        this.message = this.lastSettlement.summary
      }
    }
  }

  private stepEnemies(): void {
    const hq = this.buildings[0]
    for (const e of this.enemies) {
      e.moving = false
      e.attacking = false
      if (e.attackCooldown > 0) e.attackCooldown--
      if (e.commitTicks > 0) e.commitTicks--
      const st = ENEMY_STATS[e.role]

      // Wild POI guards stay within leash around their POI unless defending against squad.
      if (e.wild) {
        const nearUnit = this.nearestFriendlyUnit(e, 240)
        if (nearUnit && distance(e, {x: e.homeX, y: e.homeY}) < 290) {
          const d = distance(e, nearUnit)
          if (d <= st.range) {
            this.enemyHitUnit(e, nearUnit, st)
          } else {
            e.angle = detAtan2(nearUnit.y - e.y, nearUnit.x - e.x)
            e.moving = true
            advancePoint(e, nearUnit, st.speed)
          }
        } else if (distance(e, {x: e.homeX, y: e.homeY}) > 26) {
          e.angle = detAtan2(e.homeY - e.y, e.homeX - e.x)
          e.moving = true
          advancePoint(e, {x: e.homeX, y: e.homeY}, st.speed * 0.85)
        }
        continue
      }

      // Wave enemies: engage nearby friendly soldier/turret OR committed wall breach OR march on HQ!
      const nearSoldier = this.nearestFriendlyUnit(e, e.role === 'breacher' ? 75 : Math.max(110, st.range))
      if (nearSoldier && distance(e, nearSoldier) <= st.range) {
        this.enemyHitUnit(e, nearSoldier, st)
        continue
      }

      // Check committed breach wall/gate or adjacent building.
      let bTarget: Building | undefined = e.breachId ? this.buildings.find(b => b.id === e.breachId && b.state !== 'ruined') : undefined
      if (!bTarget) {
        bTarget = this.buildings.find(b => b.state !== 'ruined' && this.distToBuilding(e, b) <= st.range + 10)
      }
      if (bTarget && this.distToBuilding(e, bTarget) <= st.range + 10) {
        this.enemyHitBuilding(e, bTarget, st)
        continue
      }

      if (nearSoldier && e.role !== 'breacher' && distance(e, nearSoldier) < 160) {
        e.angle = detAtan2(nearSoldier.y - e.y, nearSoldier.x - e.x)
        e.moving = true
        advancePoint(e, nearSoldier, st.speed)
        continue
      }

      if ((!e.route.length && !bTarget) || (e.commitTicks <= 0 && ++e.repathTicks >= 35)) {
        e.repathTicks = 0
        const plan = this.nav.routeEnemyWithBreach(e, hq ?? HQ_SITE, e.role === 'breacher')
        e.route = plan.path
        e.breachId = plan.breachId
        e.commitTicks = 60 // 3s commit lock prevents gate-juggling exploits
      }
      if (e.route.length) {
        const next = e.route[0]
        e.angle = detAtan2(next.y - e.y, next.x - e.x)
        e.moving = true
        if (advancePoint(e, next, st.speed)) e.route.shift()
      } else if (bTarget) {
        e.angle = detAtan2(bTarget.y - e.y, bTarget.x - e.x)
        e.moving = true
        advancePoint(e, bTarget, st.speed)
      } else if (hq) {
        e.angle = detAtan2(hq.y - e.y, hq.x - e.x)
        e.moving = true
        advancePoint(e, hq, st.speed)
      }
    }
  }

  private nearestFriendlyUnit(e: FrontierPoint, maxDist: number): CombatUnit | null {
    let best: CombatUnit | null = null, bestD = maxDist
    for (const u of this.units) {
      if (u.downed) continue
      const d = distance(e, u)
      if (d < bestD) { bestD = d; best = u }
    }
    return best
  }

  private distToBuilding(p: FrontierPoint, b: Building): number {
    const dx = Math.max(0, Math.abs(p.x - b.x) - b.width / 2)
    const dy = Math.max(0, Math.abs(p.y - b.y) - b.height / 2)
    return detHypot(dx, dy)
  }

  private enemyHitUnit(e: EnemyUnit, u: CombatUnit, st: typeof ENEMY_STATS[FrontierEnemyRole]): void {
    e.angle = detAtan2(u.y - e.y, u.x - e.x)
    e.attacking = true
    if (e.attackCooldown > 0) return
    e.attackCooldown = st.cdTicks
    const mult = u.commandBuff ? 0.7 : 1
    u.hp -= Math.round(st.damage * mult)
    this.pushFx(e.role === 'spitter' ? 'acid' : 'hit', e.x, e.y, u.x, u.y)
  }

  private enemyHitBuilding(e: EnemyUnit, b: Building, st: typeof ENEMY_STATS[FrontierEnemyRole]): void {
    e.angle = detAtan2(b.y - e.y, b.x - e.x)
    e.attacking = true
    if (e.attackCooldown > 0) return
    e.attackCooldown = st.cdTicks
    const dmg = Math.round(st.damage * st.structMult)
    b.hp = Math.max(0, b.hp - dmg)
    this.pushFx(e.role === 'spitter' ? 'acid' : 'hit', e.x, e.y, b.x, b.y)
    if (b.hp <= 0) {
      b.state = 'ruined'
      b.reason = '已损毁 · 可战后批量重建'
      this.nav.markDirty()
      this.pushFx('breach', b.x, b.y)
      if (b.kind === 'hq') {
        this.waveState = 'defeat'
        this.lastSettlement = {
          waveId: this.waveId, waveNumber: this.waveNumber, victory: false,
          killed: this.waveKilled, lostSoldiers: this.waveLostSoldiers,
          structuresDamaged: 1, structuresRuined: 1, salvageMaterial: 0, salvageAlloy: 0,
          summary: `第 ${this.waveNumber} 波攻破了殖民中枢！可从战前检查点重试或重新开局。`,
        }
        this.message = this.lastSettlement.summary
      } else if (b.kind === 'wall' || b.kind === 'gate') {
        this.message = `警报：防线${b.kind === 'gate' ? '闸门' : '装甲墙'}被击穿形成缺口！`
      }
    }
  }

  private settleDeaths(): void {
    // Enemy deaths
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i]
      if (e.hp > 0) continue
      this.enemies.splice(i, 1)
      this.pushFx('hit', e.x, e.y)
      if (!e.wild) this.waveKilled++
      this.grantHeroXp(ENEMY_STATS[e.role].xp)
    }

    // Friendly unit deaths / Hero downed
    for (let i = this.units.length - 1; i >= 0; i--) {
      const u = this.units[i]
      if (u.downed || u.hp > 0) continue
      if (u.role === 'hero') {
        u.downed = true
        u.hp = 0
        this.downedHeroTimer = HERO_DOWNED_TICKS
        this.squadRecall()
        this.message = '英雄重伤倒地！小队已紧急撤回基地，20 秒后完成救治归队。'
        continue
      }
      this.units.splice(i, 1)
      if (this.isWaveActive()) this.waveLostSoldiers++
      if (u.residentId !== null) {
        const idx = this.residents.findIndex(r => r.id === u.residentId)
        if (idx >= 0) this.residents.splice(idx, 1)
      }
      this.message = u.squad ? '一名小队队员阵亡（兵营有装具与待业人口时将自动补员）。' : '一名防线守备士兵阵亡。'
    }
  }

  private computeRepairNeeds(): {material: number, alloy: number, count: number, ruined: number} {
    let mat = 0, alloy = 0, count = 0, ruined = 0
    for (const b of this.buildings) {
      if (b.state === 'construction') continue
      if (b.state === 'ruined') {
        ruined++; count++
        if (b.kind !== 'hq') {
          mat += BUILD_DEFS[b.kind].cost
          alloy += BUILD_DEFS[b.kind].alloyCost
        }
      } else if (b.hp < b.maxHp) {
        count++
        const ratio = 1 - b.hp / b.maxHp
        const baseM = b.kind === 'hq' ? 8 : BUILD_DEFS[b.kind].cost
        const baseA = b.kind === 'hq' ? 2 : BUILD_DEFS[b.kind].alloyCost
        mat += Math.max(1, Math.ceil(baseM * ratio * 0.65))
        alloy += Math.ceil(baseA * ratio * 0.65)
      }
    }
    return {material: mat, alloy, count, ruined}
  }

  step(ticks = 1): void {
    if (!Number.isSafeInteger(ticks) || ticks < 0) throw new RangeError('Invalid Frontier tick count')
    for (let i = 0; i < ticks; i++) {
      if (this.waveState === 'defeat') return
      this.tick++
      // Prune stale FX events after 12 ticks (0.6s).
      while (this.fx.length && this.tick - this.fx[0].tick > 12) this.fx.shift()
      this.nav.sync(this.buildings, this.isWaveActive())
      this.buildFacilities()
      this.allocateWorkAndPower()
      for (const b of this.buildings) this.operateBuilding(b)
      for (const t of this.trucks) this.operateTruck(t)
      this.handleArrivals()
      this.moveResidents()
      this.stepCombatUnits()
      this.stepEnemies()
      this.settleDeaths()
      this.stepWavesAndPois()
    }
  }

  private buildObjective(): FrontierFrame['objective'] {
    const hasEconomy = this.buildings.some(b => b.kind === 'mine') && this.buildings.some(b => b.kind === 'factory')
    const hasFort = this.buildings.some(b => b.kind === 'wall' || b.kind === 'turret' || b.kind === 'barracks')
    const poiDone = this.milestones.poisResolved > 0
    const waveCleared = this.milestones.wavesCleared >= this.chapter
    const canStart = this.waveState === 'prepare' || (this.mode === 'endless' && this.waveState === 'recovery')
    const nextWave = this.waveNumber + 1
    if (this.mode === 'campaign') {
      const titles = [
        '第 1 章 · 建立前线',
        '第 2 章 · 峡谷防线',
        '第 3 章 · 重型接驳高潮',
      ]
      const summaries = [
        '建立基础建材产线与东北防线，派小队探索废弃工程站或高地侦察站，准备迎接第 1 波虫潮。',
        '虫潮将同时冲击东北主防线与北峡侧路！扩建合金/军工与第二道工事，击退第 2 波虫潮。',
        '风暴能源窗口下的三路大规模攻势！依托储能、重火力与满编英雄小队守住中枢。',
      ]
      return {
        mode: 'campaign',
        chapter: this.chapter,
        title: titles[this.chapter - 1] ?? '无尽开拓',
        summary: summaries[this.chapter - 1] ?? '',
        canStartWave: this.waveState === 'prepare',
        startLabel: `启动第 ${nextWave} 波预警（90秒）`,
        stageComplete: this.waveState === 'recovery' && waveCleared,
        defeated: this.waveState === 'defeat',
        hasCheckpoint: Boolean(this.checkpointJson),
        nextChapterLabel: this.chapter < 3 ? `进入第 ${this.chapter + 1} 章（保留当前基地）` : '战役胜利 · 无缝转入无尽模式',
        checklist: [
          {label: '建立基础产线（岩矿+建材）', done: hasEconomy, detail: hasEconomy ? '已运转' : '待部署'},
          {label: '构筑工事或军工整备', done: hasFort, detail: hasFort ? '已部署' : '墙/炮台/兵营'},
          {label: '小队完成 1 处外围探索', done: poiDone, detail: `${this.milestones.poisResolved} / 3`},
          {label: `守住第 ${this.chapter} 章虫潮`, done: waveCleared, detail: waveCleared ? '已击退' : `波次 ${this.milestones.wavesCleared}/${this.chapter}`},
        ],
      }
    }
    return {
      mode: 'endless',
      chapter: this.waveNumber + 1,
      title: `无尽边境 · 第 ${this.waveNumber + (this.waveState === 'recovery' ? 1 : 0) || 1} 阶段`,
      summary: '同一殖民地持续扩建发展。可自由探索、升级宜居社区与风光储能，并随时开启更高强度的虫潮挑战。',
      canStartWave: canStart,
      startLabel: `发起第 ${nextWave} 波虫潮挑战`,
      stageComplete: false,
      defeated: this.waveState === 'defeat',
      hasCheckpoint: Boolean(this.checkpointJson),
      nextChapterLabel: null,
      checklist: [
        {label: '已击退虫潮波次', done: this.milestones.wavesCleared > 0, detail: `${this.milestones.wavesCleared} 波`},
        {label: '外围探索与回收', done: this.milestones.poisResolved >= 2, detail: `${this.milestones.poisResolved} / 3`},
        {label: '英雄成长等级', done: this.heroLevel >= 2, detail: `Lv.${this.heroLevel}`},
      ],
    }
  }

  snapshot(): FrontierFrame {
    const {beds, service, attraction} = this.capacity()
    const {slot, timeLeftTicks, forecast} = this.weatherAt(this.tick)
    const employed = this.residents.filter(r => r.role === 'worker').length
    const available = this.residents.filter(r => r.role === 'resident').length
    const arriving = this.residents.filter(r => r.role === 'arriving').length
    const garrison = this.residents.filter(r => r.role === 'garrison').length
    const squadPop = this.residents.filter(r => r.role === 'squad').length
    const needed = this.buildings.reduce((s, b) => s + (b.construction >= 1 && b.state !== 'ruined' && b.enabled ? b.workerNeed : 0), 0)
    const next = this.manifest()
    const batteryCount = this.buildings.filter(b => b.kind === 'battery' && b.construction >= 1 && b.state !== 'ruined').length
    const repair = this.computeRepairNeeds()
    const sc = this.squadCenter()

    const zones = (['ne', 'north', 'reserve'] as const).map(id => {
      const z = DEFENSE_ZONES[id]
      const assigned = this.units.filter(u => !u.squad && u.zone === id)
      const present = assigned.filter(u => distance(u, z) < 170).length
      return {id, name: z.name, x: z.x, y: z.y, target: this.zoneTargets[id], assigned: assigned.length, present}
    })

    const pois: FrontierPoiFrame[] = this.pois.map(p => {
      const guardsAlive = this.enemies.filter(e => e.wild && e.poiId === p.id).length
      const canInteract = p.state === 'ready' && distance(sc, p) <= p.r + 125
      const choices = p.kind === 'engineering' ? [
        {id: 'recover' as const, label: '运回工程模块', detail: '炮台永久 +35% 射速/射程，+1 重型部件'},
        {id: 'salvage' as const, label: '拆解回收材料', detail: '小队带回 +10 建材、+6 合金'},
        {id: 'repair' as const, label: '原地修复工站', detail: '消耗 4 建材，每 25 秒自动产 1 合金'},
      ] : p.kind === 'recon' ? [
        {id: 'recover' as const, label: '接入侦察并救援', detail: '揭露敌潮编制 + 防线火力 +20% + 救回 2 人'},
      ] : [
        {id: 'salvage' as const, label: '回收轨道补给', detail: '带回 +4 建材、+8 合金、+2 重件、+3 医疗'},
      ]
      return {
        id: p.id, kind: p.kind, name: p.name, description: p.description,
        x: p.x, y: p.y, r: p.r, state: p.state, choice: p.choice,
        guardsAlive, canInteract, choices,
      }
    })

    const nextXp = this.heroLevel === 1 ? 90 : this.heroLevel === 2 ? 210 : 210
    const perkChoices = this.pendingPerkPick
      ? (Object.values(PERK_META).filter(p => !this.perks.includes(p.id)))
      : []

    return {
      tick: this.tick,
      time: this.tick / FRONTIER_HZ,
      mode: this.mode,
      chapter: this.chapter,
      stock: {...this.stock},
      population: this.residents.length,
      beds,
      service,
      civicAttraction: attraction,
      power: {
        ...this.lastPowerSummary,
        stored: Math.round(this.batteryStored),
        maxStored: batteryCount * BATTERY_MAX,
      },
      weather: {
        current: slot.kind,
        label: slot.label,
        windStrength: slot.windStrength,
        intensity: slot.intensity,
        windFactor: slot.windFactor,
        throttled: slot.throttled,
        timeLeft: Math.ceil(timeLeftTicks / FRONTIER_HZ),
        forecast,
      },
      jobs: {employed, available, arriving, garrison, squad: squadPop, needed},
      waitingPassengers: this.waitingPassengers,
      nextArrival: Math.max(0, (this.arrivalTick - this.tick) / FRONTIER_HZ),
      nextPassengers: next.passengers,
      nextMaterials: next.materials,
      arrivalPriority: this.arrivalPriority,
      cargoBudget: this.cargoBudget,
      buildings: this.buildings.map(b => ({
        id: b.id, kind: b.kind, x: b.x, y: b.y, width: b.width, height: b.height,
        state: b.state, progress: b.progress, hp: b.hp, maxHp: b.maxHp, level: b.level,
        input: b.input, output: b.output, workers: b.workers, workerNeed: b.workerNeed,
        power: b.power, powerNeed: b.powerNeed, powerYield: b.powerYield,
        serviceActive: b.serviceActive, enabled: b.enabled,
        gatePolicy: b.gatePolicy, openRatio: b.openRatio, armoryMode: b.armoryMode,
        angle: b.angle, firing: b.firing, reason: b.reason,
      })),
      trucks: this.trucks.map(t => ({
        id: t.id, x: t.x, y: t.y, targetX: t.targetX, targetY: t.targetY,
        cargo: t.cargo ? {...t.cargo} : null, state: t.state,
      })),
      residents: this.residents
        .filter(r => r.role === 'resident' || r.role === 'worker' || r.role === 'arriving')
        .map(r => ({id: r.id, x: r.x, y: r.y, kind: r.role as FrontierResidentFrame['kind'], jobId: r.jobId})),
      garrisonUnits: this.units.filter(u => !u.squad).map(u => ({
        id: u.id, role: u.role, squad: false, zone: u.zone, x: u.x, y: u.y,
        hp: u.hp, maxHp: u.maxHp, angle: u.angle, moving: u.moving, firing: u.firing,
        shotAt: u.shotAt, healingTarget: u.healingTarget, downed: u.downed, commandBuff: u.commandBuff,
      })),
      squad: {
        heroLevel: this.heroLevel,
        heroXp: this.heroXp,
        heroNextXp: nextXp,
        perkChoices,
        perks: [...this.perks],
        skillCooldown: Math.ceil(this.skillCooldown / FRONTIER_HZ),
        skillMaxCooldown: Math.round(SKILL_COOLDOWN / FRONTIER_HZ),
        skillActive: Math.ceil(this.skillActive / FRONTIER_HZ),
        carrying: this.squadCarrying?.label ?? null,
        order: this.squadOrder,
        orderX: this.squadOrderX,
        orderY: this.squadOrderY,
        reinforceZone: this.squadReinforceZone,
        downedHeroTimer: Math.ceil(this.downedHeroTimer / FRONTIER_HZ),
        center: sc,
        members: this.units.filter(u => u.squad).map(u => ({
          id: u.id, role: u.role, squad: true, zone: u.zone, x: u.x, y: u.y,
          hp: u.hp, maxHp: u.maxHp, angle: u.angle, moving: u.moving, firing: u.firing,
          shotAt: u.shotAt, healingTarget: u.healingTarget, downed: u.downed, commandBuff: u.commandBuff,
        })),
      },
      enemies: this.enemies.map(e => ({
        id: e.id, role: e.role, x: e.x, y: e.y, hp: e.hp, maxHp: e.maxHp,
        angle: e.angle, moving: e.moving, attacking: e.attacking, wild: e.wild, poiId: e.poiId,
      })),
      pois,
      defense: {
        zones,
        targetGarrison: this.targetGarrison,
        repairMaterial: repair.material,
        repairAlloy: repair.alloy,
        damagedCount: repair.count,
        ruinedCount: repair.ruined,
        turretBoost: this.turretBoost,
        reconBonus: this.reconBonus,
        hiveAlert: this.hiveAlert,
      },
      wave: {
        state: this.waveState,
        waveId: this.waveId,
        waveNumber: this.waveNumber,
        triggerId: this.triggerId,
        countdown: Math.ceil(this.waveCountdown / FRONTIER_HZ),
        totalEnemies: this.waveTotalEnemies,
        remainingEnemies: this.waveSpawnQueue.length + this.enemies.filter(e => !e.wild).length,
        spawnLane: SPAWN_SITES[this.waveSpawnLane].name,
        secondaryLane: this.waveSecondaryLane ? (this.reconBonus ? SPAWN_SITES[this.waveSecondaryLane].name : '未侦察侧翼（可能存在）') : null,
        knownRoles: this.reconBonus ? [...this.waveKnownRoles] : this.waveKnownRoles.slice(0, 2),
        scouted: this.reconBonus,
        canTriggerEarly: this.waveState === 'warning',
        lastSettlement: this.lastSettlement ? {...this.lastSettlement} : null,
      },
      objective: this.buildObjective(),
      terrain: {
        rock: {...ROCK_SITE, remaining: this.rockRemaining},
        metal: {...METAL_SITE, remaining: this.metalRemaining},
        water: {...WATER_SITE},
        windRidge: {...WIND_RIDGE_SITE},
        warehouse: {...WAREHOUSE_SITE},
      },
      landingPad: {...LANDING_PAD_SITE},
      spawns: [
        {...SPAWN_SITES.ne, active: this.isWaveActive() && this.waveSpawnLane === 'ne'},
        {...SPAWN_SITES.north, active: this.isWaveActive() && this.waveSecondaryLane === 'north'},
        {...SPAWN_SITES.se, active: this.isWaveActive() && this.waveNumber >= 3},
      ],
      ship: this.flightFrame(),
      fx: this.fx.map(f => ({...f})),
      milestones: {...this.milestones},
      message: this.message,
    }
  }
}
