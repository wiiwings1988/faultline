import { Actor } from './actor.ts'
import { CreepGrid } from './creep-grid.ts'
import { Sc2DataRuntime } from './sc2-data/index.ts'
import { isSc2Kind, SC2_TERRAN_STATS } from '../units/sc2-terran.ts'
import {
  D, isGasExtractorKind, mapSize, hasRelief, stormRegion, mapLayout, coastalWalkable, visibleTo,
  type DamageKind, type Kind, type Pos, type FX, type MapId, type Scenario,
  type RosterMode, type ScannerZone, type Sc2Race,
} from './shared.ts'
import { Navigation } from './path.ts'

export function point(p: Pos): Pos { return { x: p.x, y: p.y } }

export type ActiveSweep = ScannerZone & { ticksLeft: number }

/** Match-local state shared by rule components. No references to input or rendering. */
export class World {
  tick = 0
  winner: number | null = null
  readonly scenario: Scenario
  rosterMode: RosterMode = 'custom'
  readonly teamRaces: [Sc2Race, Sc2Race] = ['terran', 'terran']
  readonly money = [240, 240]
  readonly gas = [0, 0]
  readonly kills = [0, 0]
  readonly upgrades: [Set<string>, Set<string>] = [new Set(), new Set()]
  readonly sweeps: ActiveSweep[] = []
  readonly sc2Data: Sc2DataRuntime
  readonly creep: CreepGrid
  readonly nav: Navigation
  readonly map: MapId
  readonly events: FX[] = []
  actors: Actor[] = []
  note?: string
  private nextId = 1

  constructor(
    map: MapId = 'training',
    scenario: Scenario = 'classic',
    rosterMode: RosterMode = 'custom',
    playerRace: Sc2Race = 'terran',
    aiRace: Sc2Race = 'terran',
  ) {
    this.map = map
    this.scenario = scenario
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

  add(kind: Kind, team: number, p: Pos): Actor {
    const actor = new Actor(this.nextId++, kind, team, p)
    this.sc2Data.initActor(actor)
    this.actors.push(actor)
    return actor
  }

  find(id?: number): Actor | undefined {
    return this.actors.find(e => e.id === id && e.hp > 0 && e.garrisonId === undefined)
  }

  findAny(id?: number): Actor | undefined {
    return this.actors.find(e => e.id === id && e.hp > 0)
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
    const baseRocks = this.scenario === 'sc2' && this.map === 'local'
      ? mapLayout(this.map).rocks.filter(rk => !stormRegion('local').vents.some(v => Math.hypot(v.x - rk.x, v.y - rk.y) < 16))
      : mapLayout(this.map).rocks
    this.nav.reset([...baseRocks, ...blockers])
    for (const e of this.actors) {
      if (e.mobile && !e.flying && e.garrisonId === undefined) {
        this.nav.constrain(e)
      }
    }
  }

  isDetected(viewerTeam: number, target: Actor): boolean {
    if (!target.cloaked && target.fieldCloakTicks <= 0 && !target.burrowed) return true
    if (target.empRevealTicks > 0) return true
    for (const s of this.sweeps) {
      if (s.team === viewerTeam && (s.x - target.x) ** 2 + (s.y - target.y) ** 2 <= s.r ** 2) return true
    }
    for (const e of this.actors) {
      if (e.team !== viewerTeam || e.hp <= 0 || !e.ready || e.garrisonId !== undefined) continue
      if (isSc2Kind(e.kind) && SC2_TERRAN_STATS[e.kind].detector) {
        const sr = D[e.kind].sight
        if ((e.x - target.x) ** 2 + (e.y - target.y) ** 2 <= sr * sr) return true
      }
    }
    return false
  }

  sees(team: number, p: Pos): boolean {
    return visibleTo(
      team,
      p,
      this.actors.filter(e => e.garrisonId === undefined),
      this.scenario === 'sc2' ? this.map : undefined,
      this.sweeps,
    )
  }

  canTarget(viewerTeam: number, target: Actor): boolean {
    if (target.hp <= 0 || target.garrisonId !== undefined) return false
    if (!this.sees(viewerTeam, target)) return false
    if ((target.cloaked || target.fieldCloakTicks > 0 || target.burrowed) && !this.isDetected(viewerTeam, target)) return false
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

  emit(
    type: FX['type'],
    e: Actor,
    target?: Pos,
    cause: DamageKind = 'impact',
    style?: string,
    radius?: number,
    weaponEffect?: string,
  ): void {
    if (this.events.length >= 150) this.events.shift()
    const event: FX = {type, team: e.team, ...point(e)}
    if (type === 'shot' || type === 'mine') event.shooterId = e.id
    if (style) event.style = style
    if (radius) event.radius = radius
    if (weaponEffect) event.weaponEffect = weaponEffect
    if (type === 'hit' || type === 'blast') {
      const shielded = e.sc2Data && (e.team === 0 || e.team === 1)
        ? this.sc2Data.teamCatalogs[e.team].actorCoverCleared(e.sc2Data.unitId)
        : undefined
      event.subject = {
        id: e.id,
        kind: e.kind,
        angle: e.angle,
        ...(shielded !== undefined ? {shielded} : {}),
        ...(e.build < 1 ? {build: e.build} : {}),
      }
      event.cause = type === 'blast' ? e.fatalCause : cause
      if (type === 'blast') event.deathType = e.fatalDeathType
    }
    if (target) { event.tx = target.x; event.ty = target.y }
    this.events.push(event)
  }
}
