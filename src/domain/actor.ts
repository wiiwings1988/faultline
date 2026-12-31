import { FirebatCycle } from './firebat-cycle.ts'
import {appendPatrol, patrolArrival, startPatrol, type PatrolLeg} from './order-path.ts'
import type { GhostPost, GhostSite } from '../units/ghost.ts'
import type { CliffJump, Sc2ActorRuntimeState } from './sc2-data/state.ts'
import { SC2_TERRAN_STATS, isSc2Kind, isSc2WorkerKind, sc2TrainList } from '../units/sc2-terran.ts'
import {
  D, HZ, MEDIC, trainingSeconds, type MatchRules, defaultDeathTypeForCause, isGasExtractorKind,
  type Action, type DamageKind, type DeathType, type Kind, type Pos,
} from './shared.ts'

export type Order = {
  action: Extract<Action, 'move' | 'advance' | 'attack' | 'hold' | 'harvest' | 'return_cargo' | 'build' | 'patrol' | 'repair' | 'heal' | 'load' | 'ability'>
  x?: number, y?: number, target?: number, originX?: number, originY?: number, ability?: string, buildKind?: Kind
  formation?: {center: Pos, radius: number, members: readonly number[]}
  commandPoint?: Pos
  patrol?: PatrolLeg
}

export class Route {
  path: Pos[] = []
  // Ground approach is cancellable. The committed crossing lives on sc2Data.
  cliff?: CliffJump
  goal?: Pos
  revision = 0
  stuck = 0
  waypoint?: Pos
  remaining = Infinity
  lastFormationPosition?: Pos

  reset(): void {
    this.path = []
    this.cliff = undefined
    this.goal = this.waypoint = undefined
    this.stuck = 0
    this.remaining = Infinity
    this.lastFormationPosition = undefined
  }
}

/** Workers carry minerals or vespene gas. Interruption clears work progress, never carried cargo. */
export class Harvester {
  mine?: number
  // A depleted point disappears before the return trip can finish. Keep
  // the assignment so the worker looks for the same kind of work nearby.
  lastSource?: 'tree'|'mineral'|'deposit'
  // A bound worker owns its slot until it leaves or loses the resource.
  boundSlot?: number
  boundSource?: 'tree' | 'mine' | 'mineral' | 'haunted'
  get inEntangledMine() { return this.boundSource === 'mine' }

  channel(periodTicks:number, gateOpen=true):boolean {
    if (++this.ticks < periodTicks || !gateOpen) return false
    this.ticks = 0
    return true
  }
  cargo?: number
  gasCargo = 0
  chopping = false
  gasInsideTicks = 0
  idleTicks = 0
  activelyWorking = false
  private ticks = 0

  reset(): void {
    this.ticks = 0
    this.boundSlot = undefined
    this.boundSource = undefined
    this.chopping = false
    this.activelyWorking = false
  }

  extract(ore: Actor, yieldAmount = 8, durationSec = 1.45): boolean {
    const pulse = this.ticks % 5 === 0
    if (++this.ticks >= Math.round(HZ * durationSec)) {
      if (isGasExtractorKind(ore.kind) || ore.kind === 'sc2_geyser') {
        this.gasCargo = Math.min(ore.geyserReserve, yieldAmount)
        ore.geyserReserve = Math.max(0, ore.geyserReserve - this.gasCargo)
      } else {
        this.cargo = Math.min(ore.hp, yieldAmount)
        ore.hp -= this.cargo
      }
      this.reset()
    }
    return pulse
  }

  unload(): number {
    const delivered = this.cargo ?? 0
    this.cargo = 0
    this.reset()
    return delivered
  }

  unloadGas(): number {
    const delivered = this.gasCargo
    this.gasCargo = 0
    this.reset()
    return delivered
  }
}

/** Production belongs to the building. The queue reserves supply until spawn or cancellation. */
export class ProductionQueue {
  private readonly queue: Kind[] = []
  progress = 0
  /** Second parallel slot unlocked when attached to an SC2 Reactor. */
  reactorJob?: Kind
  reactorProgress = 0
  rally?: Pos

  get jobs(): readonly Kind[] { return this.queue }
  get full(): boolean { return this.queue.length >= 5 }

  enqueue(kind: Kind, maxQueue = 5): boolean {
    if (this.queue.length >= maxQueue) return false
    this.queue.push(kind)
    return true
  }

  cancel(): Kind | undefined {
    if (this.reactorJob && this.queue.length === 0) {
      const r = this.reactorJob
      this.reactorJob = undefined
      this.reactorProgress = 0
      return r
    }
    const last = this.queue.pop()
    if (!this.jobs.length) this.progress = 0
    return last
  }

  step(rate = 1, rules?:MatchRules, canFinish?:(kind:Kind)=>boolean): Kind | undefined {
    const job = this.jobs[0]
    if (!job) return
    this.progress = Math.min(1, this.progress + rate / (Math.max(1, trainingSeconds(job,rules)) * HZ))
    if (this.progress < .999999) return
    // A blocked exit keeps the paid job, its supply and its place in line.
    if (canFinish && !canFinish(job)) { this.progress = 1; return }
    this.progress = 0
    return this.queue.shift()
  }

  stepWithReactor(hasReactor: boolean, rate = 1, rules?:MatchRules, canFinish?:(kind:Kind)=>boolean): Kind[] {
    const finished: Kind[] = []
    if (hasReactor && !this.reactorJob && this.queue.length >= 2) {
      const second = this.queue[1]
      const reactorEligible = !isSc2Kind(second) || !SC2_TERRAN_STATS[second].needsTechLab
      if (reactorEligible) {
        this.reactorJob = second
        this.queue.splice(1, 1)
        this.reactorProgress = 0
      }
    }
    const primary = this.step(rate,rules,canFinish)
    if (primary) finished.push(primary)
    if (this.reactorJob) {
      this.reactorProgress = Math.min(1, this.reactorProgress + rate / (Math.max(1, trainingSeconds(this.reactorJob,rules)) * HZ))
      if (this.reactorProgress >= .999999 && (!canFinish || canFinish(this.reactorJob))) {
        finished.push(this.reactorJob)
        this.reactorJob = undefined
        this.reactorProgress = 0
      }
    }
    return finished
  }
}

export class Actor {
  readonly id: number
  kind: Kind
  team: number
  x: number
  y: number
  angle: number
  hullAngle: number
  hp: number
  maxHp: number
  sight?: number
  resource?: import('../units/crosscraft-map-types.ts').MapResource
  goldReadyAt = 0
  startingHall = false
  militiaTicks = 0
  unsummoning = 0
  sacrificeId?: number
  sacrificeTicks = 0
  freeRecruit?: Kind
  revival?: {kind:Kind, cost:number, start:number, end:number}
  eatTreeTicks = 0
  rootTicks = 0
  autoRepair = false
  sc2Autocast?: import('../units/sc2-autocast.ts').Sc2AutocastOverrides
  preferAir = false
  shadowHold = false
  shadowTicks = 0
  camp?: import('../units/crosscraft-map-types.ts').CampState
  build = 1
  started = true
  moving = false
  moveRate = 1
  // Temporary campaign hero effects belong to this match, never to the shared catalogue.
  scForm?: 'odin'|'dragoon'|'brutalisk'|'leviathan'|'hyperion'
  scWeapon?: import('../units/weapon-spec.ts').Sc2WeaponSpec
  scShot?: {target:number, due:number, form?:Actor['scForm']}
  scDamageScale = 1
  scIllusion = false
  scControlOwner?: number
  scSilenceDetection = 0
  scCreepRadius = 0
  scInTransit = false
  scRevivedAt = -1
  damage = 0
  lastHitDamage = 0
  lastHitAngle?: number
  lastHitTeam?: number
  lastHitSourceId?: number
  lastHitTick = -1
  lastHitType?: DeathType
  hitElement?: 'frost'|'poison'|'death'|'holy'
  corpseUntil?: number
  fatalCause: DamageKind = 'impact'
  fatalDeathType: DeathType = 'normal'
  fatalPodAdjacencyTick?: number
  noKillCredit = false
  godMode = false
  private protectedByEffect = false
  get invulnerable():boolean {
    return this.protectedByEffect || !!this.harvester?.inEntangledMine
  }
  set invulnerable(value:boolean) { this.protectedByEffect = value }
  paused = false
  hidden = false
  unselectable = false
  uncommandable = false
  hero = false
  scale = 1
  customName?: string
  ugcRawcode?: string
  ugcModel?: string
  ugcIcon?: string
  ugcAttackDelta = 0
  ugcArmorDelta = 0
  ugcRangeOverride?: number
  ugcCooldownOverride?: number
  ugcFlyHeight = 0
  ugcAlpha = 255
  ugcTint?: readonly [number, number, number]
  ugcTimeScale = 1
  ugcAcquireRange = 600
  ugcLastOrderId = 0
  ugcTask?: {name: string, progress: number}
  scriptAnim?: string
  speedBonus = 1
  molotovEnabled = false
  sc2ObjectId?: number
  sc2UnitType?: string
  kills = 0
  helpTargetId?: number
  helpTicks = 0
  flash = 0
  cooldown = 0
  cooldownAir = 0
  focus?: number

  // SC2 extended state
  shields = 0
  maxShields = 0
  energy = 0
  healingTarget?: number
  maxEnergy = 0
  flying = false
  cloaked = false
  ghost?: GhostPost
  ghostSite?: GhostSite
  fieldCloakTicks = 0
  burrowed = false
  stimTicks = 0
  afterburnerTicks = 0
  slowTicks = 0
  armorDebuffTicks = 0
  // Unrelated abilities share the numerical slow and armor modifiers.
  fungalUntil = 0
  antiArmorUntil = 0
  /** One exposure shared by all 04A shooters. All times use world ticks. */
  mirrorErosion?: {peak: number, lastHit: number, effectiveFrom: number}
  mirrorHitSeq = 0
  empRevealTicks = 0
  chronoTicks = 0
  guardianShieldTicks = 0
  prismaticTicks = 0
  barrierTicks = 0
  barrierHp = 0
  larvaTicks = 120
  injectTicks = 0
  eggTarget?: Kind
  eggCount = 1
  readonly interceptorIds: number[] = []
  interceptorStock?: number
  interceptorBuildTicks = 0
  outOfCombatTicks = 200
  timedLifeTicks = 0
  timedLifeMax = 0
  spellAnim?: string
  spellTicks = 0
  // Only timing data goes to the observer. Attack targets remain private.
  attackWindup?: {due:number,rate:number,slot:1|2}
  extraSupply = false
  geyserReserve = 2250
  hostGeyserId?: number
  entangledBy?: number
  activeMinerId?: number
  builderId?: number
  buildSpotIdx = 0
  buildRoamTicks = 0
  addonId?: number
  parentId?: number
  garrisonId?: number
  readonly cargoIds: number[] = []
  researchJob?: string
  researchProgress = 0
  morphTarget?: Kind
  morphTicks = 0
  morphTotal = 0
  readonly abilityCds = new Map<string, number>()
  lockTargetId?: number
  lockTicks = 0
  castAbility?: string
  castTargetId?: number
  castPoint?: Pos
  castTicks = 0
  liberatorZone?: {x: number, y: number, r: number}
  creepRings = 0
  creepTickAcc = 0
  tumorSpent = false
  generatingCreep = false
  uprooted = false
  offCreepTicks = 0

  readonly harvester?: Harvester
  readonly route = new Route()
  private readonly commands: Order[] = []
  readonly factory?: ProductionQueue
  firebat?: FirebatCycle
  sc2Data?: Sc2ActorRuntimeState

  constructor(id: number, kind: Kind, team: number, p: Pos) {
    this.id = id
    this.kind = kind
    this.team = team
    this.x = p.x
    this.y = p.y
    this.angle = team ? 2.5 : -.64
    this.hullAngle = this.angle
    this.hp = D[kind].hp
    this.maxHp = D[kind].hp
    if (
      kind === 'worker' || isSc2WorkerKind(kind) || kind === 'sc2_mule' || kind === 'wc3_ugho'
    ) {
      this.harvester = new Harvester()
    }
    if (
      kind === 'hq' || kind === 'bay' || (D[kind].building && !kind.startsWith('sc2_') && sc2TrainList(kind).length > 0) ||
      kind === 'sc2_command_center' || kind === 'sc2_orbital_command' || kind === 'sc2_planetary_fortress' ||
      kind === 'sc2_barracks' || kind === 'sc2_factory' || kind === 'sc2_starport' ||
      kind === 'sc2_hatchery' || kind === 'sc2_lair' || kind === 'sc2_hive' ||
      kind === 'sc2_nexus' || kind === 'sc2_gateway' || kind === 'sc2_warpgate' ||
      kind === 'sc2_robotics_facility' || kind === 'sc2_stargate'
    ) {
      this.factory = new ProductionQueue()
    }
    if (kind === 'firebat') this.firebat = new FirebatCycle()
    if (kind === 'medic') {
      this.energy = MEDIC.energyStart
      this.maxEnergy = MEDIC.energyMax
    }
    if (isSc2Kind(kind)) {
      const spec = SC2_TERRAN_STATS[kind]
      this.flying = spec.flying
      if (spec.shields) {
        this.maxShields = spec.shields
        this.shields = spec.shields
      }
      if (spec.permanentCloak) this.cloaked = true
      if (spec.energyMax) {
        this.maxEnergy = spec.energyMax
        this.energy = spec.energyStart ?? 50
      }
    }
  }

  morphKind(next: Kind): void {
    const ratio = this.maxHp > 0 ? Math.min(1, this.hp / this.maxHp) : 1
    const shieldRatio = this.maxShields > 0 ? Math.min(1, this.shields / this.maxShields) : 1
    this.kind = next
    this.maxHp = D[next].hp
    this.hp = Math.max(1, Math.round(this.maxHp * ratio))
    if (isSc2Kind(next)) {
      const spec = SC2_TERRAN_STATS[next]
      this.flying = spec.flying
      this.cloaked = Boolean(spec.permanentCloak)
      if (spec.shields) {
        this.maxShields = spec.shields
        this.shields = Math.round(this.maxShields * shieldRatio)
      } else {
        this.maxShields = 0
        this.shields = 0
      }
      if (spec.energyMax && this.maxEnergy === 0) {
        this.maxEnergy = spec.energyMax
        this.energy = spec.energyStart ?? 50
      }
      if (
        !this.harvester && (
          isSc2WorkerKind(next) || next === 'sc2_mule' ||
          next === 'sc2_drone' || next === 'sc2_probe'
        )
      ) {
        ;(this as {harvester?: Harvester}).harvester = new Harvester()
      }
      if (
        !this.factory && (
          (D[next].building && sc2TrainList(next).length > 0) || next === 'sc2_lair' || next === 'sc2_hive' ||
          next === 'sc2_orbital_command' || next === 'sc2_planetary_fortress' ||
          next === 'sc2_gateway' || next === 'sc2_warpgate'
        )
      ) {
        ;(this as {factory?: ProductionQueue}).factory = new ProductionQueue()
      }
    }
  }

  get ready(): boolean { return this.build >= 1 && this.hp > 0 }
  get concealed(): boolean {
    return this.cloaked || this.fieldCloakTicks > 0 || this.ghost?.phase === 'prone'
  }
  get mobile(): boolean { return this.flying || this.uprooted || !D[this.kind].building }
  get orders(): readonly Order[] { return this.commands }
  get busy(): boolean { return this.commands.length >= 32 }
  get order(): Order | undefined { return this.orders[0] }

  // Sim resolves all damage together. Capture the first lethal crossing,
  // even if this particular hit has no visual event on the current tick.
  accumulateDamage(amount: number, cause: DamageKind, deathType?: DeathType, bypassGodMode = false): void {
    if ((this.godMode || this.invulnerable) && !bypassGodMode && deathType !== 'remove' && deathType !== 'timeout' && deathType !== 'salvage') {
      return
    }
    let remaining = amount * this.scDamageScale
    if (this.barrierTicks > 0 && this.barrierHp > 0) {
      const blocked = Math.min(this.barrierHp, remaining)
      this.barrierHp -= blocked
      remaining -= blocked
      if (remaining <= 0) {
        this.outOfCombatTicks = 0
        return
      }
    }
    const previous = this.damage
    this.damage += remaining
    this.outOfCombatTicks = 0
    const totalVitals = this.hp + this.shields
    if (previous < totalVitals && this.damage >= totalVitals) {
      this.fatalCause = cause
      this.fatalDeathType = deathType ?? defaultDeathTypeForCause(cause)
    }
  }

  private beginOrder(action: Order['action'], target?: number): void {
    this.healingTarget = undefined
    // A repeated focus-fire order replaces the queue but keeps the same
    // lock. Only an actual redirection cancels the unfired second round.
    const pods = this.sc2Data?.pods
    if (pods && (action !== 'attack' || target !== pods.targetId)) pods.interrupt()
  }

  enqueue(order: Order): void {
    if (this.busy) return
    if (!this.order) {
      this.beginOrder(order.action,order.target)
      if (order.patrol?.pending) startPatrol(order,this)
    }
    this.commands.push(order)
  }

  enqueuePatrol(destination: Pos, click: Pos, center?: Pos): void {
    if (this.busy) return
    if (!this.order) this.beginOrder('patrol')
    appendPatrol(this.commands,this,destination,click,center)
  }

  reachPatrolPoint(resetRoute=true): void {
    if (!patrolArrival(this.commands,this)) this.finish()
    else if (resetRoute) this.route.reset()
  }

  /** A passenger keeps the bunker/transport rules until its normal unload. */
  liftReaper(): void {
    if (this.kind !== 'sc2_reaper' || this.flying || this.hp <= 0 || this.garrisonId !== undefined) return
    this.flying = true
    this.sc2Data?.clearCliffJump()
    this.route.reset()
    // Only boarding becomes invalid. Retain the current target, KD8 and
    // weapon clocks and the relative order of all other queued commands.
    for (let i = this.commands.length - 1; i >= 0; i--) {
      if (this.commands[i].action === 'load') this.commands.splice(i, 1)
    }
    if (this.order?.patrol?.pending) startPatrol(this.order,this)
  }

  /** Complete one order or replace the entire queue. Aim and heat stay independent. */
  finish(all = false): void {
    if (all) this.commands.length = 0
    else {
      this.commands.shift()
      if (this.order?.patrol?.pending) startPatrol(this.order,this)
    }
    this.route.reset()
    this.focus = undefined
    this.healingTarget = undefined
    this.harvester?.reset()
  }
}
