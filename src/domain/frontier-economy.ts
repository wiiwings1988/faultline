// Frontier Defense A0 economy prototype. All coordinates are world units in
// the local settlement plane; one call to step() advances one fixed 20 Hz tick.
import {stormRegion} from './shared.ts'

export const FRONTIER_HZ = 20
export const FRONTIER_MAP_WIDTH = 1024
export const FRONTIER_MAP_HEIGHT = 768
export const FRONTIER_TERRAIN_MAP = 'storm' as const
export const FRONTIER_TERRAIN_ORIGIN = Object.freeze({x: 4832, y: 6176})

export type FrontierPoint = {x: number, y: number}
export type FrontierMaterial = 'rock' | 'material' | 'water'
export type FrontierStock = Record<FrontierMaterial | 'alloy', number>
export type FrontierBuildKind = 'mine' | 'factory' | 'habitat' | 'circulation' | 'water'
export type FrontierBuildingKind = 'hq' | FrontierBuildKind
export type FrontierArrivalPriority = 'people' | 'balanced' | 'materials'
export type FrontierBuildingState = 'construction' | 'running' | 'waiting' | 'idle'
export type FrontierTruckState = 'idle' | 'toPickup' | 'loading' | 'toDelivery' | 'unloading'
export type FrontierShipState = 'away' | 'approach' | 'landed' | 'depart'

export type FrontierBuildDefinition = {
  name: string
  width: number
  height: number
  cost: number
  workers: number
  power: number
  buildSeconds: number
  description: string
}

export const BUILD_DEFS: Readonly<Record<FrontierBuildKind, Readonly<FrontierBuildDefinition>>> = Object.freeze({
  mine: Object.freeze({name: '岩矿采掘站', width: 80, height: 64, cost: 2, workers: 2, power: 1,
    buildSeconds: 5, description: '岩矿区 · 每15秒产2岩矿，由车辆取料'}),
  factory: Object.freeze({name: '建材加工厂', width: 100, height: 80, cost: 4, workers: 2, power: 2,
    buildSeconds: 8, description: '加工2岩矿为1结构建材，每15秒一批'}),
  habitat: Object.freeze({name: '标准居住舱', width: 70, height: 56, cost: 3, workers: 0, power: 0,
    buildSeconds: 5, description: '提供8个床位，实际入住受环控服务容量限制'}),
  circulation: Object.freeze({name: '环境保障站', width: 72, height: 60, cost: 3, workers: 1, power: 1,
    buildSeconds: 6, description: '提供8个环控服务名额，每30秒消耗1净水'}),
  water: Object.freeze({name: '净化取水站', width: 72, height: 60, cost: 3, workers: 1, power: 1,
    buildSeconds: 5, description: '水源区 · 每20秒产3净水，由车辆取料'}),
})

export type FrontierPlacementResult = {ok: boolean, reason?: string, id?: number}
export type FrontierBuildingFrame = FrontierPoint & {
  id: number
  kind: FrontierBuildingKind
  width: number
  height: number
  state: FrontierBuildingState
  progress: number
  input: number
  output: number
  workers: number
  workerNeed: number
  power: number
  powerNeed: number
  serviceActive: boolean
  enabled: boolean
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
export type FrontierMilestones = {
  /** Actual mined rock unloaded at its first destination (no counting subsequent transfers). */
  rockDelivered: number
  /** Actual ore delivered into a processing facility. */
  rockFedToFactory: number
  /** Actual material output created by a processing facility. */
  materialProduced: number
  /** Actual processed material unloaded into the colony's warehouse. */
  materialDelivered: number
  /** Actual clean water unloaded into an environment station. */
  waterDelivered: number
  immigrantsArrived: number
  immigrantsSettled: number
}
export type FrontierFrame = {
  tick: number
  time: number
  stock: FrontierStock
  population: number
  beds: number
  service: number
  power: {used: number, capacity: number}
  jobs: {employed: number, available: number, arriving: number, needed: number}
  waitingPassengers: number
  nextArrival: number
  nextPassengers: number
  nextMaterials: number
  arrivalPriority: FrontierArrivalPriority
  cargoBudget: number
  buildings: FrontierBuildingFrame[]
  trucks: FrontierTruckFrame[]
  residents: FrontierResidentFrame[]
  terrain: {rock: FrontierPoint & {r: number, remaining: number}, water: FrontierPoint & {r: number}, warehouse: FrontierPoint & {r: number}}
  landingPad: FrontierPoint & {r: number}
  ship: FrontierShipFrame
  milestones: FrontierMilestones
  message: string
}

type Building = FrontierBuildingFrame & {
  construction: number
  craftTicks: number
  crafting: boolean
  serviceTicks: number
}
type FreightTask = FrontierCargo & {sourceId: number, destinationId: number}
type Truck = FrontierTruckFrame & {task: FreightTask | null, route: FrontierPoint[], wait: number}
type Resident = FrontierResidentFrame & {homeId: number, movingTo: FrontierPoint}
type Manifest = {passengers: number, materials: number}

const HQ: FrontierPoint = {x: 512, y: 390}
const ROCK_SITE = {x: 175, y: 205, r: 100}
const WATER_SITE = {x: 845, y: 205, r: 95}
const PAD = {x: 512, y: 575, r: 65}
const WAREHOUSE = {x: 620, y: 480, r: 38}
const DOCK_TRANSFER_TICKS = FRONTIER_HZ
const FLIGHT_PERIOD = 75 * FRONTIER_HZ
const APPROACH_TICKS = 8 * FRONTIER_HZ
const LANDED_TICKS = 8 * FRONTIER_HZ
const DEPART_TICKS = 6 * FRONTIER_HZ
const BASE_BEDS = 16
const BASE_SERVICE = 16
const BASE_POWER = 8
const TRUCK_CAPACITY = 4
const TRUCK_SPEED = 90 / FRONTIER_HZ
const RESIDENT_SPEED = 38 / FRONTIER_HZ
const GRID = 16
const WORK_ORDER: readonly FrontierBuildKind[] = ['circulation', 'water', 'factory', 'mine', 'habitat']

function distance(a: FrontierPoint, b: FrontierPoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

function terrainPoint(point: FrontierPoint): FrontierPoint {
  return {x: FRONTIER_TERRAIN_ORIGIN.x + point.x, y: FRONTIER_TERRAIN_ORIGIN.y + point.y}
}

function advancePoint(point: FrontierPoint, target: FrontierPoint, speed: number): boolean {
  const remaining = distance(point, target)
  if (remaining <= speed) {
    point.x = target.x
    point.y = target.y
    return true
  }
  point.x += (target.x - point.x) * speed / remaining
  point.y += (target.y - point.y) * speed / remaining
  return false
}

function circleHitsRectangle(center: FrontierPoint & {r: number}, rect: FrontierPoint & {width: number, height: number}, margin = 0): boolean {
  const dx = Math.max(0, Math.abs(center.x - rect.x) - rect.width / 2)
  const dy = Math.max(0, Math.abs(center.y - rect.y) - rect.height / 2)
  return Math.hypot(dx, dy) < center.r + margin
}

function makeBuilding(id: number, kind: FrontierBuildingKind, x: number, y: number): Building {
  const def = kind === 'hq' ? {width: 124, height: 100, workers: 1, power: 0} : BUILD_DEFS[kind]
  return {
    id, kind, x, y, width: def.width, height: def.height,
    state: kind === 'hq' ? 'running' : 'construction', progress: kind === 'hq' ? 1 : 0,
    input: 0, output: 0, workers: 0, workerNeed: def.workers, power: 0, powerNeed: def.power,
    enabled: true, serviceActive: kind === 'hq', reason: kind === 'hq' ? '基础生命保障、港口与供电' : '正在施工',
    construction: kind === 'hq' ? 1 : 0, craftTicks: 0, crafting: false, serviceTicks: 0,
  }
}

/** Deterministic placement preview. The Worker validates again against its current state. */
export function canPlaceFrontier(
  state: Pick<FrontierFrame, 'buildings' | 'trucks' | 'stock'>,
  kind: FrontierBuildKind,
  x: number,
  y: number,
): FrontierPlacementResult {
  if (!Object.hasOwn(BUILD_DEFS, kind) || !Number.isFinite(x) || !Number.isFinite(y)) {
    return {ok: false, reason: '无效的设施或建筑坐标'}
  }
  const def = BUILD_DEFS[kind]
  const rect = {x, y, width: def.width, height: def.height}
  if (x < def.width / 2 + 20 || x > FRONTIER_MAP_WIDTH - def.width / 2 - 20 ||
      y < def.height / 2 + 20 || y > FRONTIER_MAP_HEIGHT - def.height / 2 - 20) {
    return {ok: false, reason: '超出殖民地建设边界'}
  }
  if (!stormRegion(FRONTIER_TERRAIN_MAP).buildable(terrainPoint(rect), Math.max(def.width, def.height) / 2)) {
    return {ok: false, reason: '地形不适合部署此设施'}
  }
  if (state.buildings.some(b => Math.abs(x - b.x) < (def.width + b.width) / 2 + 22 &&
                               Math.abs(y - b.y) < (def.height + b.height) / 2 + 22)) {
    return {ok: false, reason: '与已有设施重叠或没有装卸空间'}
  }
  if (circleHitsRectangle(PAD, rect, 12)) return {ok: false, reason: '接驳坪需保持畅通'}
  if (circleHitsRectangle(WAREHOUSE, rect, 16)) return {ok: false, reason: '货场需保留物料装卸空间'}
  if (kind === 'mine') {
    if (distance(rect, ROCK_SITE) > ROCK_SITE.r) return {ok: false, reason: '必须部署在岩矿区'}
  } else if (circleHitsRectangle(ROCK_SITE, rect, 8)) {
    return {ok: false, reason: '此处保留为岩矿采掘区'}
  }
  if (kind === 'water') {
    if (distance(rect, WATER_SITE) > WATER_SITE.r) return {ok: false, reason: '必须部署在水源区'}
  } else if (circleHitsRectangle(WATER_SITE, rect, 8)) {
    return {ok: false, reason: '此处保留为水源区'}
  }
  if (state.trucks.some(t => Math.abs(t.x - x) < def.width / 2 + 10 && Math.abs(t.y - y) < def.height / 2 + 10)) {
    return {ok: false, reason: '货车正在经过，稍等再施工'}
  }
  if (state.stock.material < def.cost) return {ok: false, reason: `建材不足，需要${def.cost}`}
  return {ok: true}
}

export class FrontierEconomy {
  private tick = 0
  private stock: FrontierStock = {rock: 0, material: 18, water: 6, alloy: 4}
  private buildings: Building[] = [makeBuilding(1, 'hq', HQ.x, HQ.y)]
  private trucks: Truck[] = [
    {id: 101, x: HQ.x - 82, y: HQ.y + 78, targetX: HQ.x - 82, targetY: HQ.y + 78,
      cargo: null, state: 'idle', task: null, route: [], wait: 0},
    {id: 102, x: WAREHOUSE.x + 48, y: WAREHOUSE.y, targetX: WAREHOUSE.x + 48, targetY: WAREHOUSE.y,
      cargo: null, state: 'idle', task: null, route: [], wait: 0},
  ]
  private residents: Resident[] = []
  private rockRemaining = 240
  private nextBuildingId = 2
  private nextResidentId = 201
  private arrivalPriority: FrontierArrivalPriority = 'balanced'
  private waitingPassengers = 6
  private cargoBudget = 8
  private arrivalTick = FLIGHT_PERIOD
  private lastArrivalTick = -FLIGHT_PERIOD
  private lastArrival: Manifest = {passengers: 0, materials: 0}
  private milestones: FrontierMilestones = {
    rockDelivered: 0, rockFedToFactory: 0, materialProduced: 0, materialDelivered: 0,
    waterDelivered: 0, immigrantsArrived: 0, immigrantsSettled: 0,
  }
  private message = '建立采掘站和建材加工厂，或先扩建居住舱。'

  constructor() {
    for (let i = 0; i < 12; i++) this.addResident(1, false)
    this.allocateWork()
  }

  /** Validate a proposed facility without making a reservation or deducting stock. */
  canPlace(kind: FrontierBuildKind, x: number, y: number): FrontierPlacementResult {
    return canPlaceFrontier({buildings: this.buildings, trucks: this.trucks, stock: this.stock}, kind, x, y)
  }

  placement(kind: FrontierBuildKind, x: number, y: number): FrontierPlacementResult {
    return this.canPlace(kind, x, y)
  }

  place(kind: FrontierBuildKind, x: number, y: number): FrontierPlacementResult {
    const check = this.canPlace(kind, x, y)
    if (!check.ok) return check
    const def = BUILD_DEFS[kind]
    this.stock.material -= def.cost
    const id = this.nextBuildingId++
    this.buildings.push(makeBuilding(id, kind, x, y))
    this.message = `已安排${def.name}施工，消耗${def.cost}建材。`
    // A newly placed building occupies land immediately. Re-route any active
    // truck that would otherwise drive through its construction footprint.
    for (const truck of this.trucks) {
      if (truck.state === 'toPickup' || truck.state === 'toDelivery') {
        truck.route = this.route(truck, {x: truck.targetX, y: truck.targetY})
      }
    }
    return {ok: true, id}
  }

  setArrivalPriority(priority: FrontierArrivalPriority): void {
    if (priority !== 'people' && priority !== 'balanced' && priority !== 'materials') return
    this.arrivalPriority = priority
  }

  setEnabled(id: number, enabled: boolean): boolean {
    const b = this.buildings.find(x => x.id === id)
    if (!b || b.kind === 'hq' || b.kind === 'habitat') return false
    b.enabled = enabled
    return true
  }

  private capacity(): {beds: number, service: number} {
    let beds = BASE_BEDS, service = BASE_SERVICE
    for (const b of this.buildings) {
      if (b.kind === 'habitat' && b.construction >= 1) beds += 8
      if (b.kind === 'circulation' && b.construction >= 1 && b.serviceActive) service += 8
    }
    return {beds, service}
  }

  private manifest(): Manifest {
    const {beds, service} = this.capacity()
    const demand = Math.min(this.waitingPassengers, Math.max(0, Math.min(beds, service) - this.residents.length))
    let passengers = 0, materials = 0
    const people = (available: number) => Math.min(demand - passengers, available)
    const goods = (available: number) => Math.min(this.cargoBudget - materials, available)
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

  private flight(): FrontierShipFrame {
    const since = this.tick - this.lastArrivalTick
    const until = this.arrivalTick - this.tick
    const entrance = {x: FRONTIER_MAP_WIDTH + 120, y: PAD.y + 95}
    if (since >= 0 && since < LANDED_TICKS) {
      return {...PAD, state: 'landed', progress: since / LANDED_TICKS, ...this.lastArrival}
    }
    if (since >= LANDED_TICKS && since < LANDED_TICKS + DEPART_TICKS) {
      const t = (since - LANDED_TICKS) / DEPART_TICKS
      return {x: PAD.x + (entrance.x - PAD.x) * t, y: PAD.y + (entrance.y - PAD.y) * t,
        state: 'depart', progress: t, passengers: 0, materials: 0}
    }
    if (until <= APPROACH_TICKS) {
      const t = Math.max(0, 1 - until / APPROACH_TICKS)
      return {x: entrance.x + (PAD.x - entrance.x) * t, y: entrance.y + (PAD.y - entrance.y) * t,
        state: 'approach', progress: t, ...this.manifest()}
    }
    return {...entrance, state: 'away', progress: 0, passengers: 0, materials: 0}
  }

  private homeForNextResident(): number {
    const homes = this.buildings.filter(b => b.kind === 'hq' || (b.kind === 'habitat' && b.construction >= 1))
    return homes.find(h => this.residents.filter(r => r.homeId === h.id).length < (h.kind === 'hq' ? BASE_BEDS : 8))?.id ?? 1
  }

  private residentDestination(resident: Resident, building: Building, working: boolean): FrontierPoint {
    const slot = resident.id - 201
    const xOffset = ((slot % 4) - 1.5) * 9
    const yOffset = (Math.floor(slot / 4) % 3) * 7
    return {x: building.x + xOffset, y: building.y + building.height / 2 + (working ? 11 : 17) + yOffset}
  }

  private addResident(homeId: number, arriving: boolean): void {
    const home = this.buildings.find(b => b.id === homeId) ?? this.buildings[0]
    const id = this.nextResidentId++
    const resident: Resident = {id, x: 0, y: 0, kind: arriving ? 'arriving' : 'resident', homeId,
      jobId: null, movingTo: {x: 0, y: 0}}
    resident.movingTo = this.residentDestination(resident, home, false)
    if (arriving) {
      resident.x = PAD.x + ((id - 201) % 4 - 1.5) * 9
      resident.y = PAD.y - 30
    } else {
      resident.x = resident.movingTo.x
      resident.y = resident.movingTo.y
    }
    this.residents.push(resident)
  }

  private handleArrivals(): void {
    const {beds, service} = this.capacity()
    if (this.tick % (20 * FRONTIER_HZ) === 0 && Math.min(beds, service) > this.residents.length) {
      this.waitingPassengers = Math.min(12, this.waitingPassengers + 2)
    }
    if (this.tick < this.arrivalTick) return
    const arrival = this.manifest()
    this.lastArrival = arrival
    this.lastArrivalTick = this.tick
    this.arrivalTick += FLIGHT_PERIOD
    for (let i = 0; i < arrival.passengers; i++) this.addResident(this.homeForNextResident(), true)
    this.milestones.immigrantsArrived += arrival.passengers
    this.waitingPassengers -= arrival.passengers
    this.stock.material += arrival.materials
    this.cargoBudget -= arrival.materials
    this.message = arrival.passengers || arrival.materials
      ? `接驳船实际抵达：${arrival.passengers}人、${arrival.materials}建材。`
      : '本班接驳无新增人员或货物，可扩建住宅与环控以开放入住名额。'
  }

  private allocateWork(): void {
    const available = this.residents.filter(r => r.kind !== 'arriving')
    for (const resident of available) resident.jobId = null
    for (const b of this.buildings) {
      b.workers = 0
      b.power = 0
    }
    // The two starter trucks share one logistics position at the HQ.
    const transport = available.shift()
    if (transport) {
      transport.jobId = 1
      this.buildings[0].workers = 1
    }
    let remainingPower = BASE_POWER
    for (const kind of WORK_ORDER) {
      const def = BUILD_DEFS[kind]
      for (const b of this.buildings) {
        if (b.kind !== kind || b.construction < 1 || !b.enabled || !def.workers) continue
        if (remainingPower < def.power || !available.length) continue
        const count = Math.min(available.length, def.workers)
        for (let i = 0; i < count; i++) available.shift()!.jobId = b.id
        b.workers = count
        b.power = def.power
        remainingPower -= def.power
      }
    }
  }

  private moveResidents(): void {
    for (const resident of this.residents) {
      // An arriving civilian walks through the landing apron to the allocated
      // home before becoming a usable worker, even after being counted present.
      let building = this.buildings.find(b => b.id === resident.homeId) ?? this.buildings[0]
      if (resident.kind !== 'arriving') {
        if (resident.jobId !== null) {
          building = this.buildings.find(b => b.id === resident.jobId) ?? building
          resident.kind = 'worker'
        } else resident.kind = 'resident'
        resident.movingTo = this.residentDestination(resident, building, resident.kind === 'worker')
      }
      if (advancePoint(resident, resident.movingTo, RESIDENT_SPEED) && resident.kind === 'arriving') {
        resident.kind = 'resident'
        if (this.milestones.immigrantsSettled === 0) {
          this.message = '首位接驳居民已经入住，可以加入殖民地劳动力。'
        }
        this.milestones.immigrantsSettled++
      }
    }
  }

  private buildFacilities(): void {
    for (const b of this.buildings) {
      if (b.kind === 'hq' || b.construction >= 1) continue
      b.construction = Math.min(1, b.construction + 1 / (BUILD_DEFS[b.kind].buildSeconds * FRONTIER_HZ))
      b.progress = b.construction
      if (b.construction >= 1) {
        b.state = 'idle'
        b.reason = '施工完成'
        this.message = `${BUILD_DEFS[b.kind].name}已建成。`
      }
    }
  }

  private waiting(b: Building, reason: string): void {
    b.state = 'waiting'
    b.reason = reason
  }

  private operate(b: Building): void {
    if (b.kind === 'hq' || b.construction < 1) return
    if (b.kind === 'habitat') {
      b.state = 'running'
      b.progress = 1
      b.reason = '提供8个居住床位'
      return
    }
    b.serviceActive = false
    if (!b.enabled) return this.waiting(b, '已暂停')
    const def = BUILD_DEFS[b.kind]
    if (b.power < def.power) return this.waiting(b, '等待人员或可用电力')
    if (!b.workers) return this.waiting(b, '等待劳动力')
    b.state = 'running'
    if (b.kind === 'circulation') {
      if (!b.serviceTicks) {
        if (b.input < 1) return this.waiting(b, '等待净水配送')
        b.input--
        b.serviceTicks = 30 * FRONTIER_HZ
      }
      b.serviceActive = true
      b.progress = b.serviceTicks / (30 * FRONTIER_HZ)
      b.serviceTicks--
      b.reason = '实际供水，开放8个环控服务名额'
      return
    }
    const period = (b.kind === 'water' ? 20 : 15) * FRONTIER_HZ
    const output = b.kind === 'mine' ? Math.min(2, this.rockRemaining) : b.kind === 'water' ? 3 : 1
    const outputLimit = b.kind === 'water' ? 9 : 8
    if (!output) return this.waiting(b, '可采岩矿已耗尽')
    if (b.output + output > outputLimit) return this.waiting(b, '待配送：设施物料暂存已满')
    if (!b.crafting) {
      if (b.kind === 'factory') {
        if (b.input < 2) return this.waiting(b, '等待岩矿配送')
        b.input -= 2
      }
      b.crafting = true
    }
    b.craftTicks += b.workers / def.workers
    if (b.craftTicks >= period) {
      b.output += output
      if (b.kind === 'mine') this.rockRemaining -= output
      if (b.kind === 'factory') this.milestones.materialProduced += output
      b.craftTicks = 0
      b.crafting = false
    }
    b.progress = b.craftTicks / period
    b.reason = b.kind === 'mine' ? '采掘实际岩矿' : b.kind === 'water' ? '取水净化' : '加工岩矿为结构建材'
  }

  private sourceMaterial(b: Building, kind: FrontierMaterial): number {
    if (b.kind === 'hq') return this.stock[kind]
    if (b.kind === 'mine' && kind === 'rock' || b.kind === 'water' && kind === 'water' ||
        b.kind === 'factory' && kind === 'material') return b.output
    return 0
  }

  private reservedSource(id: number, kind: FrontierMaterial): number {
    let reserved = 0
    for (const truck of this.trucks) {
      if (truck.task?.sourceId === id && truck.task.kind === kind && !truck.cargo) reserved += truck.task.amount
    }
    return reserved
  }

  private reservedDestination(id: number, kind: FrontierMaterial): number {
    let reserved = 0
    for (const truck of this.trucks) {
      if (truck.task?.destinationId === id && truck.task.kind === kind) reserved += truck.task.amount
    }
    return reserved
  }

  private capacityForDelivery(b: Building, kind: FrontierMaterial): number {
    if (b.kind === 'hq') {
      return kind === 'material' ? 10000 : Math.max(0, (kind === 'rock' ? 6 : 12) - this.stock[kind])
    }
    if (b.kind === 'factory' && kind === 'rock') return Math.max(0, 8 - b.input)
    if (b.kind === 'circulation' && kind === 'water') return Math.max(0, 3 - b.input)
    return 0
  }

  private taskFor(truck: Truck): FreightTask | null {
    const completed = this.buildings.filter(b => b.construction >= 1)
    const hq = completed[0]
    const find = (kind: FrontierMaterial, destinations: Building[]): FreightTask | null => {
      // Deterministic nearest-source selection, with a reservation for the
      // actual pickup amount and destination buffer made by the assigned truck.
      let best: FreightTask | null = null, bestDistance = Infinity
      for (const destination of destinations) {
        const room = this.capacityForDelivery(destination, kind) - this.reservedDestination(destination.id, kind)
        if (room <= 0) continue
        for (const source of completed) {
          if (source.id === destination.id) continue
          const quantity = Math.min(TRUCK_CAPACITY, Math.floor(room),
            this.sourceMaterial(source, kind) - this.reservedSource(source.id, kind))
          if (quantity <= 0) continue
          const cost = distance(truck, source) + distance(source, destination)
          if (cost < bestDistance) {
            best = {kind, amount: quantity, sourceId: source.id, destinationId: destination.id}
            bestDistance = cost
          }
        }
      }
      return best
    }
    const byKind = (kind: FrontierBuildKind) => completed.filter(b => b.enabled && b.kind === kind)
    return find('material', [hq]) ??
      find('water', byKind('circulation')) ??
      find('rock', byKind('factory')) ??
      find('water', [hq]) ??
      find('rock', [hq])
  }

  private blocked(point: FrontierPoint): boolean {
    if (point.x < 10 || point.x > FRONTIER_MAP_WIDTH - 10 || point.y < 10 || point.y > FRONTIER_MAP_HEIGHT - 10) return true
    if (!stormRegion(FRONTIER_TERRAIN_MAP).walkable(terrainPoint(point), 8)) return true
    if (distance(point, WAREHOUSE) < WAREHOUSE.r - 4) return true
    return this.buildings.some(b => Math.abs(point.x - b.x) < b.width / 2 + 5 && Math.abs(point.y - b.y) < b.height / 2 + 5)
  }

  private clearSegment(a: FrontierPoint, b: FrontierPoint): boolean {
    const steps = Math.max(1, Math.ceil(distance(a, b) / 8))
    for (let i = 1; i <= steps; i++) {
      const t = i / steps
      if (this.blocked({x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t})) return false
    }
    return true
  }

  private dock(b: Building, from: FrontierPoint): FrontierPoint {
    const candidates = (b.kind === 'hq' ? [
      {x: WAREHOUSE.x + WAREHOUSE.r + 10, y: WAREHOUSE.y},
      {x: WAREHOUSE.x, y: WAREHOUSE.y + WAREHOUSE.r + 10},
      {x: WAREHOUSE.x, y: WAREHOUSE.y - WAREHOUSE.r - 10},
      {x: WAREHOUSE.x - WAREHOUSE.r - 10, y: WAREHOUSE.y},
    ] : [
      {x: b.x, y: b.y + b.height / 2 + 14}, {x: b.x + b.width / 2 + 14, y: b.y},
      {x: b.x, y: b.y - b.height / 2 - 14}, {x: b.x - b.width / 2 - 14, y: b.y},
    ]).filter(p => !this.blocked(p))
    candidates.sort((a, c) => distance(a, from) - distance(c, from))
    return candidates[0] ?? {x: b.x, y: b.y + b.height / 2 + 14}
  }

  /** Uniform-grid routing for the two industrial vehicles, around facility footprints. */
  private route(start: FrontierPoint, target: FrontierPoint): FrontierPoint[] {
    if (this.clearSegment(start, target)) return [target]
    const columns = Math.floor(FRONTIER_MAP_WIDTH / GRID)
    const rows = Math.floor(FRONTIER_MAP_HEIGHT / GRID)
    const count = columns * rows
    const nodePoint = (i: number): FrontierPoint => ({x: (i % columns + .5) * GRID, y: (Math.floor(i / columns) + .5) * GRID})
    const walkable = new Uint8Array(count)
    for (let i = 0; i < count; i++) walkable[i] = this.blocked(nodePoint(i)) ? 0 : 1
    const nearest = (from: FrontierPoint): number => {
      let best = -1, bestDistance = Infinity
      for (let i = 0; i < count; i++) {
        if (!walkable[i]) continue
        const p = nodePoint(i), d = distance(p, from)
        if (d < bestDistance && d <= GRID * 3 && this.clearSegment(from, p)) { best = i; bestDistance = d }
      }
      return best
    }
    const first = nearest(start), last = nearest(target)
    if (first < 0 || last < 0) return []
    const predecessor = new Int32Array(count).fill(-1)
    predecessor[first] = first
    const queue = [first]
    const dirs = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]
    for (let head = 0; head < queue.length && predecessor[last] < 0; head++) {
      const node = queue[head], x = node % columns, y = Math.floor(node / columns)
      for (const [dx, dy] of dirs) {
        const nx = x + dx, ny = y + dy
        if (nx < 0 || ny < 0 || nx >= columns || ny >= rows) continue
        const next = ny * columns + nx
        if (!walkable[next] || predecessor[next] >= 0) continue
        if (!this.clearSegment(nodePoint(node), nodePoint(next))) continue
        predecessor[next] = node
        queue.push(next)
      }
    }
    if (predecessor[last] < 0) return []
    const raw: FrontierPoint[] = [target]
    for (let i = last; ; i = predecessor[i]) {
      raw.push(nodePoint(i))
      if (i === first) break
    }
    raw.reverse()
    // Trim intermediate grid turns wherever the direct segment is clear.
    const path: FrontierPoint[] = []
    let from = start
    for (let i = 0; i < raw.length;) {
      let farthest = i
      for (let j = raw.length - 1; j > i; j--) {
        if (this.clearSegment(from, raw[j])) { farthest = j; break }
      }
      path.push(raw[farthest])
      from = raw[farthest]
      i = farthest + 1
    }
    return path
  }

  private routeTruck(truck: Truck, building: Building): boolean {
    const dock = this.dock(building, truck)
    truck.targetX = dock.x
    truck.targetY = dock.y
    truck.route = this.route(truck, dock)
    return truck.route.length > 0
  }

  private moveTruck(truck: Truck): boolean {
    if (!truck.route.length) return false
    if (advancePoint(truck, truck.route[0], TRUCK_SPEED)) truck.route.shift()
    return !truck.route.length
  }

  private pickup(source: Building, truck: Truck, task: FreightTask): void {
    const amount = Math.min(task.amount, this.sourceMaterial(source, task.kind))
    if (source.kind === 'hq') this.stock[task.kind] -= amount
    else source.output -= amount
    task.amount = amount
    truck.cargo = amount ? {kind: task.kind, amount} : null
  }

  private deliver(destination: Building, truck: Truck): void {
    if (!truck.cargo) return
    const {kind, amount} = truck.cargo
    const sourceId = truck.task?.sourceId
    const fromMine = kind === 'rock' && this.buildings.some(b => b.id === sourceId && b.kind === 'mine')
    const firstRock = fromMine && this.milestones.rockDelivered === 0
    if (fromMine) this.milestones.rockDelivered += amount
    if (destination.kind === 'hq') {
      this.stock[kind] += amount
      const label = kind === 'rock' ? '岩矿' : kind === 'material' ? '结构建材' : '净水'
      this.message = `货车卸载${amount}${label}，物资已入库。`
      if (kind === 'material' && this.buildings.some(b => b.id === sourceId && b.kind === 'factory')) {
        if (this.milestones.materialDelivered === 0) {
          this.message = `首批自产结构建材（${amount}）实际入库，可以继续建造。`
        }
        this.milestones.materialDelivered += amount
      } else if (firstRock) this.message = `首批自产岩矿（${amount}）已运入货场。`
    } else {
      destination.input += amount
      if (destination.kind === 'factory' && kind === 'rock') {
        if (this.milestones.rockFedToFactory === 0) this.message = `首批岩矿（${amount}）已运抵建材加工厂。`
        this.milestones.rockFedToFactory += amount
      } else if (destination.kind === 'circulation' && kind === 'water') {
        if (this.milestones.waterDelivered === 0) this.message = `首批净水（${amount}）已运抵环境保障站。`
        this.milestones.waterDelivered += amount
      }
    }
    truck.cargo = null
  }

  private resetTruck(truck: Truck): void {
    truck.task = null
    truck.route = []
    truck.state = 'idle'
    truck.targetX = truck.x
    truck.targetY = truck.y
    truck.wait = 0
  }

  private operateTruck(truck: Truck): void {
    if (truck.state === 'idle') {
      const task = this.taskFor(truck)
      if (!task) return
      const source = this.buildings.find(b => b.id === task.sourceId)!
      if (!this.routeTruck(truck, source)) { this.resetTruck(truck); return }
      truck.task = task
      truck.state = 'toPickup'
      return
    }
    const task = truck.task!
    const source = this.buildings.find(b => b.id === task.sourceId)!
    const destination = this.buildings.find(b => b.id === task.destinationId)!
    if (truck.state === 'toPickup') {
      if (!truck.route.length && !this.routeTruck(truck, source)) { this.resetTruck(truck); return }
      if (this.moveTruck(truck)) {
        truck.state = 'loading'
        truck.wait = DOCK_TRANSFER_TICKS
      }
    } else if (truck.state === 'loading') {
      if (--truck.wait > 0) return
      this.pickup(source, truck, task)
      if (!truck.cargo) { this.resetTruck(truck); return }
      truck.state = 'toDelivery'
      this.routeTruck(truck, destination)
    } else if (truck.state === 'toDelivery') {
      if (!truck.route.length && !this.routeTruck(truck, destination)) return
      if (this.moveTruck(truck)) {
        truck.state = 'unloading'
        truck.wait = DOCK_TRANSFER_TICKS
      }
    } else if (truck.state === 'unloading' && --truck.wait <= 0) {
      this.deliver(destination, truck)
      this.resetTruck(truck)
    }
  }

  step(ticks = 1): void {
    if (!Number.isSafeInteger(ticks) || ticks < 0) throw new RangeError('Invalid Frontier tick count')
    for (let i = 0; i < ticks; i++) {
      this.tick++
      this.buildFacilities()
      this.allocateWork()
      for (const b of this.buildings) this.operate(b)
      for (const truck of this.trucks) this.operateTruck(truck)
      this.handleArrivals()
      this.moveResidents()
    }
  }

  snapshot(): FrontierFrame {
    const {beds, service} = this.capacity()
    const employed = this.residents.filter(r => r.jobId !== null).length
    const arriving = this.residents.filter(r => r.kind === 'arriving').length
    const needed = this.buildings.reduce((count, b) => count + (b.construction >= 1 && b.enabled ? b.workerNeed : 0), 0)
    const next = this.manifest()
    return {
      tick: this.tick, time: this.tick / FRONTIER_HZ, stock: {...this.stock}, population: this.residents.length,
      beds, service, power: {used: this.buildings.reduce((sum, b) => sum + b.power, 0), capacity: BASE_POWER},
      jobs: {employed, available: this.residents.length - employed - arriving, arriving, needed},
      waitingPassengers: this.waitingPassengers, nextArrival: Math.max(0, (this.arrivalTick - this.tick) / FRONTIER_HZ),
      nextPassengers: next.passengers, nextMaterials: next.materials, arrivalPriority: this.arrivalPriority, cargoBudget: this.cargoBudget,
      buildings: this.buildings.map(b => ({
        id: b.id, kind: b.kind, x: b.x, y: b.y, width: b.width, height: b.height, state: b.state, progress: b.progress,
        input: b.input, output: b.output, workers: b.workers, workerNeed: b.workerNeed, power: b.power, powerNeed: b.powerNeed,
        serviceActive: b.serviceActive, enabled: b.enabled, reason: b.reason,
      })),
      trucks: this.trucks.map(t => ({id: t.id, x: t.x, y: t.y, targetX: t.targetX, targetY: t.targetY,
        cargo: t.cargo ? {...t.cargo} : null, state: t.state})),
      residents: this.residents.map(r => ({id: r.id, x: r.x, y: r.y, kind: r.kind, jobId: r.jobId})),
      terrain: {rock: {...ROCK_SITE, remaining: this.rockRemaining}, water: {...WATER_SITE}, warehouse: {...WAREHOUSE}},
      landingPad: {...PAD}, ship: this.flight(), milestones: {...this.milestones}, message: this.message,
    }
  }
}
