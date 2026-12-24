import type { MarauderKit } from '../units/missile-pods.ts'
import { GHOST } from '../units/ghost.ts'
import { Actor } from './actor.ts'
import { createCheatState, type CheatState } from './cheats.ts'
import { CreepGrid } from './creep-grid.ts'
import { Sc2DataRuntime } from './sc2-data/index.ts'
import { anvilSide, anvilWeapon } from './sc2-data/anvil.ts'
import { obstaclePaddingFor } from './sc2-data/physics.ts'
import { isSc2Kind, SC2_TERRAN_STATS } from '../units/sc2-terran.ts'
import {
  D, isGasExtractorKind, mapSize, hasRelief, stormRegion, mapLayout, coastalWalkable, visibleTo,
  type DamageKind, type Kind, type Pos, type FX, type MapId, type PodCue, type Scenario,
  type RosterMode, type ScannerZone, type Sc2Race, type VisionZone,
} from './shared.ts'
import { Navigation, distance } from './path.ts'

export function point(p: Pos): Pos { return { x: p.x, y: p.y } }

export type ActiveSweep = ScannerZone & { ticksLeft: number }
export type ActiveVisionRemnant = VisionZone & { ticksLeft: number }

/** Match-local state shared by rule components. No references to input or rendering. */
export class World {
  tick = 0
  winner: number | null = null
  readonly scenario: Scenario
  readonly marauderKit: MarauderKit
  rosterMode: RosterMode = 'custom'
  readonly teamRaces: [Sc2Race, Sc2Race] = ['terran', 'terran']
  readonly money = [240, 240]
  readonly gas = [0, 0]
  readonly kills = [0, 0]
  readonly upgrades: [Set<string>, Set<string>] = [new Set(), new Set()]
  readonly sweeps: ActiveSweep[] = []
  readonly visionRemnants: ActiveVisionRemnant[] = []
  readonly cheats: CheatState = createCheatState()
  readonly sc2Data: Sc2DataRuntime
  readonly creep: CreepGrid
  readonly nav: Navigation
  readonly map: MapId
  readonly events: FX[] = []
  /** AI may investigate the same coarse area shown on the opponent's radar. */
  readonly lastAmbush = new Map<number, Pos & {r: number, until: number}>()
  private readonly ghostAudience = new WeakMap<FX, number>()
  actors: Actor[] = []
  private readonly byId = new Map<number, Actor>()
  private indexedActors: Actor[] | null = null
  private indexedCount = -1
  note?: string
  private nextId = 1

  constructor(
    map: MapId = 'training',
    scenario: Scenario = 'classic',
    rosterMode: RosterMode = 'custom',
    playerRace: Sc2Race = 'terran',
    aiRace: Sc2Race = 'terran',
    marauderKit: MarauderKit = '04A',
  ) {
    this.map = map
    this.scenario = scenario
    this.marauderKit = marauderKit
    this.rosterMode = rosterMode
    this.teamRaces = [playerRace, aiRace]
    this.sc2Data = new Sc2DataRuntime(this)
    this.creep = new CreepGrid(map)
    const {width, height} = mapSize(map)
    this.nav = new Navigation(
      width,
      height,
      hasRelief(map)
        ? stormRegion(map).walkable
        : map === 'coastal'
          ? (p, padding) => coastalWalkable(p, Math.max(24, padding))
          : undefined,
    )
  }

  /** Only the historical Anvil can absorb a round, even with stale team research. */
  hasMirrorArmor(unit: Actor): boolean {
    return this.rosterMode === 'custom' && this.marauderKit === 'anvil' &&
      unit.kind === 'sc2_marauder' && unit.sc2Data?.anvil === true &&
      (unit.team === 0 || unit.team === 1) && this.upgrades[unit.team].has('marauder_mirror_armor')
  }

  /** Production, combat drops and GM placement must agree on the movement layer. */
  spawnsFlying(kind: Kind, team: number): boolean {
    if (kind === 'sc2_reaper') {
      return this.rosterMode === 'custom' && (team === 0 || team === 1) && this.upgrades[team].has('reaper_flight')
    }
    return isSc2Kind(kind) && SC2_TERRAN_STATS[kind].flying
  }

  /** Share the GM air-drop spacing with simultaneous winged spawns and unloads. */
  airSpawn(kind: Kind, at: Pos): Pos {
    const minAirSep = Math.max(18, D[kind].r * 1.35)
    const bounded = (x: number, y: number): Pos => ({
      x: Math.max(32, Math.min(this.nav.width - 32, x)),
      y: Math.max(32, Math.min(this.nav.height - 32, y)),
    })
    for (let ring = 0; ring < 12; ring++) {
      const slots = ring * 6 || 1
      for (let j = 0; j < slots; j++) {
        const angle = (j * 2 * Math.PI) / slots
        const p = bounded(at.x + ring * 26 * Math.cos(angle), at.y + ring * 26 * Math.sin(angle))
        if (!this.actors.some(e => e.hp > 0 && e.flying && distance(e, p) < minAirSep)) return p
      }
    }
    return bounded(at.x, at.y)
  }

  private syncIndex(): void {
    if (this.indexedActors === this.actors && this.indexedCount === this.actors.length) return
    this.byId.clear()
    for (let i = 0; i < this.actors.length; i++) {
      const a = this.actors[i]
      this.byId.set(a.id, a)
    }
    this.indexedActors = this.actors
    this.indexedCount = this.actors.length
  }

  add(kind: Kind, team: number, p: Pos): Actor {
    const actor = new Actor(this.nextId++, kind, team, p)
    this.sc2Data.initActor(actor)
    if (team === 0 && this.cheats.godMode) actor.godMode = true
    if (kind === 'sc2_reaper' && this.spawnsFlying(kind, team)) actor.liftReaper()
    this.actors.push(actor)
    if (this.indexedActors === this.actors) {
      this.byId.set(actor.id, actor)
      this.indexedCount = this.actors.length
    }
    return actor
  }

  find(id?: number): Actor | undefined {
    if (id === undefined) return undefined
    this.syncIndex()
    const e = this.byId.get(id)
    return e && e.hp > 0 && e.garrisonId === undefined ? e : undefined
  }

  findAny(id?: number): Actor | undefined {
    if (id === undefined) return undefined
    this.syncIndex()
    const e = this.byId.get(id)
    return e && e.hp > 0 ? e : undefined
  }

  refresh(): void {
    const coveredGeyserIds = new Set<number>()
    for (const a of this.actors) {
      if (a.hp > 0 && isGasExtractorKind(a.kind) && a.hostGeyserId !== undefined) {
        coveredGeyserIds.add(a.hostGeyserId)
      }
    }
    const blockers = this.actors
      .filter(
        e => !e.mobile && e.hp > 0 && e.started &&
          !coveredGeyserIds.has(e.id) &&
          e.kind !== 'sc2_supply_depot_lowered' && e.kind !== 'sc2_creep_tumor',
      )
      .map(e => ({ ...point(e), r: D[e.kind].r }))
    const relief = hasRelief(this.map) ? stormRegion(this.map) : undefined
    const baseRocks = this.scenario === 'sc2' && relief && relief.vents.length > 0
      ? mapLayout(this.map).rocks.filter(rk => !relief.vents.some(v => Math.hypot(v.x - rk.x, v.y - rk.y) < 16))
      : mapLayout(this.map).rocks
    this.nav.reset([...baseRocks, ...blockers])
    for (const e of this.actors) {
      if (e.mobile && !e.flying && !e.sc2Data?.cliffJumpTicks && e.garrisonId === undefined) {
        this.nav.constrain(e, obstaclePaddingFor(e))
      }
    }
  }

  isDetected(viewerTeam: number, target: Actor): boolean {
    if (viewerTeam === 0 && this.cheats.mapRevealed) return true
    if (!target.concealed && !target.burrowed) return true
    if (target.empRevealTicks > 0) return true
    for (const s of this.sweeps) {
      if (s.team === viewerTeam && (s.x - target.x) ** 2 + (s.y - target.y) ** 2 <= s.r ** 2) return true
    }
    for (const e of this.actors) {
      if (e.team !== viewerTeam || e.hp <= 0 || !e.ready || e.garrisonId !== undefined) continue
      if (target.ghost?.phase === 'prone' && e.mobile && distance(e, target) <= GHOST.minRange) return true
      if (isSc2Kind(e.kind) && SC2_TERRAN_STATS[e.kind].detector) {
        const sr = D[e.kind].sight
        if ((e.x - target.x) ** 2 + (e.y - target.y) ** 2 <= sr * sr) return true
      }
    }
    return false
  }

  sees(team: number, p: Pos): boolean {
    if (team === 0 && this.cheats.mapRevealed) return true
    return visibleTo(
      team,
      p,
      this.actors,
      this.scenario === 'sc2' ? this.map : undefined,
      this.sweeps,
      this.visionRemnants,
    )
  }

  canTarget(viewerTeam: number, target: Actor): boolean {
    if (target.hp <= 0 || target.garrisonId !== undefined) return false
    if (!this.sees(viewerTeam, target)) return false
    if ((target.concealed || target.burrowed) && !this.isDetected(viewerTeam, target)) return false
    return true
  }

  population(team: number): { pop: number, cap: number } {
    let pop = 0, cap = 0
    for (const e of this.actors) {
      if (e.team !== team || e.hp <= 0) continue
      pop += D[e.kind].pop
      if (e.kind === 'sc2_egg' && e.eggTarget) {
        pop += D[e.eggTarget].pop * e.eggCount
      }
      if (e.ready) {
        cap += D[e.kind].cap + (e.extraSupply ? 8 : 0)
      }
      if (e.factory) {
        for (const k of e.factory.jobs) pop += D[k].pop
        if (e.factory.reactorJob) pop += D[e.factory.reactorJob].pop
      }
    }
    if (this.scenario === 'sc2') cap = Math.min(200, cap)
    return { pop: Math.ceil(pop), cap }
  }

  private queueEffect(event: FX): void {
    // Keep a confirmed sniper warning through a burst of ordinary weapon effects.
    // In a frame without warnings this is the usual bounded FIFO.
    if (this.events.length >= 150) {
      const index = this.events.findIndex(f => f.type !== 'ambush')
      if (index < 0 && event.type !== 'ambush') return
      this.events.splice(Math.max(0, index), 1)
    }
    this.events.push(event)
  }

  warnAmbush(victim: Actor, bearing: number, level: 1 | 2 | 3, search?: Pos & {r: number}): void {
    const team = victim.team
    if (search) this.lastAmbush.set(team, {...search, until: this.tick + GHOST.searchTicks})
    this.queueEffect({type: 'ambush', team, ...point(victim), bearing, level, ...(search && {search})})
  }

  /** Record concealment at emission, including when a hidden casualty is removed before projection. */
  eventAllowed(event: FX, viewer: number): boolean {
    if (event.type === 'ambush') return event.team === viewer
    const owner = this.ghostAudience.get(event)
    return owner === undefined || owner === viewer
  }

  emit(
    type: FX['type'],
    e: Actor,
    target?: Pos,
    cause: DamageKind = 'impact',
    style?: string,
    radius?: number,
    weaponEffect?: string,
    pod?: PodCue,
  ): void {
    const event: FX = {type, team: e.team, ...point(e)}
    if (type === 'shot' || type === 'mine') event.shooterId = e.id
    if (type === 'shot' && pod && 'podSide' in pod) Object.assign(event, pod)
    if (type === 'hit' && pod?.podAdjacency) event.podAdjacency = true
    // Observer discards the hit when its victim is removed on this tick.
    if (type === 'blast' && e.fatalPodAdjacencyTick === this.tick) event.podAdjacency = true
    if (type === 'shot' && weaponEffect === anvilWeapon.effect && e.sc2Data?.anvil) {
      event.anvilSide = anvilSide(e.sc2Data.weapons[0])
      event.cause = cause
    } else if (type === 'shot' && target instanceof Actor && this.hasMirrorArmor(target) &&
        e.team !== target.team && (weaponEffect || style === 'grenade' || style === 'gauss')) {
      event.mirrorTargetId = target.id
    }
    if (type === 'shot' && target instanceof Actor && target.flying &&
        (e.kind === 'sc2_reaper' || target.kind === 'sc2_reaper' || e.ghost)) event.targetAir = true
    if (type === 'ready' && !style && !D[e.kind].building) event.readyUnitId = e.id
    if (style === 'heal' && e.kind === 'medic' && target instanceof Actor) event.healTargetId = target.id
    if (style) event.style = style
    if (radius) event.radius = radius
    if (weaponEffect) event.weaponEffect = weaponEffect
    if (type === 'mirror') {
      event.subject = {id: e.id, kind: e.kind, angle: e.angle, ...(e.sc2Data?.anvil ? {anvil: true} : {})}
    } else if (type === 'hit' || type === 'blast') {
      const shielded = e.sc2Data && (e.team === 0 || e.team === 1)
        ? this.sc2Data.teamCatalogs[e.team].actorCoverCleared(e.sc2Data.unitId)
        : undefined
      event.subject = {
        id: e.id,
        kind: e.kind,
        angle: e.angle,
        ...(e.sc2Data?.anvil ? {anvil: true} : {}),
        ...(e.kind === 'sc2_reaper' && e.flying ? {flying: true} : {}),
        ...(type === 'blast' && this.hasMirrorArmor(e) ? {mirrorArmor: true} : {}),
        ...(shielded !== undefined ? {shielded} : {}),
        ...(e.build < 1 ? {build: e.build} : {}),
      }
      event.cause = type === 'blast' ? e.fatalCause : cause
      if (type === 'blast') event.deathType = e.fatalDeathType
    }
    if (event.subject && e.sc2Data?.pods) event.subject.podOpen = e.sc2Data.pods.open
    if (this.rosterMode === 'custom') {
      if (e.kind === 'sc2_ghost') {
        if (event.subject) {
          event.subject.ghostKit = true
          if (e.ghost) event.subject.ghost = e.ghost.snapshot(this.tick)
        }
        if (e.concealed && !this.isDetected(1 - e.team, e)) this.ghostAudience.set(event, e.team)
      }
      // An allied heal beam must not reveal a concealed patient to the other side.
      if (target instanceof Actor && target.kind === 'sc2_ghost' && target.concealed &&
          !this.isDetected(1 - target.team, target)) this.ghostAudience.set(event, target.team)
    }
    if (target) { event.tx = target.x; event.ty = target.y }
    this.queueEffect(event)
  }
}
