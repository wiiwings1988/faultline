import {
  W, H, HZ, D, homes, bays, ores, ALL_DEATH_TYPES,
  type Command, type DamageKind, type DeathType, type Pos, type Kind, type Frame, type Scenario, type MapId, type RosterMode, type Sc2Race,
} from './shared.ts'
import { distance } from './path.ts'
import type { Actor } from './actor.ts'
import { World } from './world.ts'
import { Movement } from './movement.ts'
import { Economy } from './economy.ts'
import { Combat } from './combat.ts'
import { Orders } from './orders.ts'
import { Observer } from './observer.ts'
import { Opponent } from './opponent.ts'
import { Sc2Engine } from './sc2-economy.ts'
import { Sc2Combat } from './sc2-combat.ts'
import { Sc2Opponent } from './sc2-opponent.ts'
import { setupStorm } from './storm-setup.ts'
import { setupLocal } from './local-setup.ts'
import { setupCoastal } from './coastal-setup.ts'

/** Single clock, fixed order of operations. No rule depends on display frame rate. */
export class Sim {
  private debugLoss = false
  private readonly drops: {team: 0 | 1, at: Pos, kind?: 'firebat'}[] = []
  private readonly world: World
  private readonly movement: Movement
  private readonly economy: Economy
  private readonly combat: Combat
  private readonly orders: Orders
  private readonly sc2Engine?: Sc2Engine
  private readonly sc2Combat?: Sc2Combat
  private readonly sc2Opponent?: Sc2Opponent
  private readonly observer = new Observer()
  private readonly opponent = new Opponent()

  constructor(
    scenario: Scenario = 'classic',
    map: MapId = 'training',
    rosterMode: RosterMode = 'custom',
    playerRace: Sc2Race = 'terran',
    aiRace: Sc2Race = 'terran',
  ) {
    this.world = new World(map, scenario, rosterMode, playerRace, aiRace)
    this.movement = new Movement(this.world)
    this.economy = new Economy(this.world, this.movement)
    this.combat = new Combat(this.world, this.movement)
    this.orders = new Orders(this.world, this.economy, this.movement)

    if (scenario === 'sc2') {
      this.sc2Engine = new Sc2Engine(this.world, this.movement)
      this.sc2Combat = new Sc2Combat(this.world, this.movement)
      this.sc2Opponent = new Sc2Opponent()
      this.sc2Engine.setupMatch()
      this.world.creep.seedOpeningSources(this.world.actors)
      return
    }

    if (map === 'local') { setupLocal(this.world, this.economy, scenario); return }
    if (map === 'storm') { setupStorm(this.world, this.economy, scenario); this.refresh(); return }
    if (map === 'coastal') { setupCoastal(this.world, this.economy, scenario); this.refresh(); return }
    const fields = ores.map(p => this.add('ore', 2, p))
    for (const team of [0, 1]) {
      const local = (x: number, y: number) => team ? {x: W - x, y: H - y} : {x, y}
      const h = homes[team]
      this.add('hq', team, h)
      this.add('bay', team, bays[team])
      for (let j = 0; j < 5; j++) {
        const ore = fields[2 * j + team]
        const worker = this.add('worker', team, {x: (ore.x + h.x) * .5, y: (ore.y + h.y) * .5})
        this.economy.harvest(worker, ore)
      }
      this.add('striker', team, local(720, 1170)).angle = team ? -2.51 : .63
      this.add('striker', team, local(799, 1152)).angle = team ? -2.51 : .63
      this.add('ranger', team, local(764, 1208)).angle = team ? -2.51 : .63
    }
    if (scenario === 'training') {
      for (const y of [1080, 1140, 1200]) this.add('firebat', 0, {x: 900, y}).angle = 0
    }
    this.refresh()
  }

  get tick(): number { return this.world.tick }
  get winner(): number | null { return this.world.winner }

  command(c: Command, team = 0): void {
    if (this.sc2Engine) this.sc2Engine.issue(c, team)
    else this.orders.issue(c, team)
  }

  frame(team = 0): Frame { return this.observer.frame(this.world, team) }
  surrender(team = 0): void {
    if (this.world.winner === null && (team === 0 || team === 1)) this.world.winner = 1 - team
  }

  debugMarine(team: 0 | 1, at: Pos, kind?: 'firebat'): void {
    if (this.winner !== null || (team !== 0 && team !== 1) || !Number.isFinite(at?.x) || !Number.isFinite(at?.y)) return
    if (kind !== undefined && (kind !== 'firebat' || team !== 0)) return
    this.drops.push({team, at: {x: at.x, y: at.y}, kind})
  }

  private deployMarine(team: 0 | 1, at: Pos, requested?: 'firebat'): void {
    const w = this.world
    const race = w.teamRaces[team]
    const kind: Kind = requested === 'firebat' ? 'firebat' : w.scenario === 'sc2'
      ? (race === 'zerg' ? 'sc2_zergling' : race === 'protoss' ? 'sc2_zealot' : 'sc2_marine')
      : 'marine'
    const p = this.movement.spawn(kind, team, {...at})
    if (!w.sees(0, at) || !w.sees(0, p) || distance(at, p) > 112 || !w.nav.clear(p, p) ||
        w.actors.some(e => e.hp > 0 && !e.flying && distance(e, p) < D[e.kind].r + D[kind].r)) {
      w.note = '请将镜头移到己方视野内的空地'
      return
    }
    const m = w.add(kind, team, p)
    m.angle = m.hullAngle = team ? -Math.PI / 2 : Math.PI * .4
  }

  // Local GM action only. It is deliberately outside the player/AI order
  // protocol. Resolve on the next fixed step so tick zero remains a reset.
  debugDeath(ids: readonly number[], cause: DamageKind, deathType?: DeathType): void {
    if (this.winner !== null || !Array.isArray(ids) || !['impact', 'fire', 'explosive'].includes(cause)) return
    if (deathType !== undefined && !ALL_DEATH_TYPES.includes(deathType)) return
    const selected = new Set(ids)
    for (const actor of this.world.actors) {
      if (!selected.has(actor.id) || actor.hp <= 0 || actor.team === 2 || actor.damage >= actor.hp + actor.shields) continue
      if (actor.team !== 0 && !this.world.sees(0, actor)) continue
      actor.barrierTicks = 0
      actor.barrierHp = 0
      actor.accumulateDamage(actor.hp + actor.shields, cause, deathType)
      this.debugLoss = true
    }
  }

  // Scenario setup only. The command protocol cannot spawn entities or bypass production.
  private add(kind: Kind, team: number, p: Pos): Actor { return this.world.add(kind, team, p) }
  private refresh(): void { this.world.refresh() }

  step(): void {
    if (this.world.winner !== null) return
    this.world.tick++
    if (this.debugLoss) {
      this.debugLoss = false
      this.resolve()
      if (this.world.winner !== null) return
    }
    for (const drop of this.drops) this.deployMarine(drop.team, drop.at, drop.kind)
    this.drops.length = 0
    if (this.sc2Engine && this.sc2Combat && this.sc2Opponent) {
      this.world.creep.step(this.world.actors)
      this.sc2Engine.stepTimers()
      if (this.world.tick % HZ === 0) this.sc2Opponent.think(this.world, this.sc2Engine)
      const stepCombat = (a: Actor) => this.sc2Combat!.engage(a)
      const stepPassives = (a: Actor) => this.sc2Combat!.stepSpecialPassives(a)
      for (const e of this.world.actors.slice()) {
        if (e.hp > 0 && e.garrisonId === undefined) this.sc2Engine.stepActor(e, stepCombat, stepPassives)
      }
      this.movement.separate()
      this.resolve()
      return
    }
    if (this.world.tick % HZ === 0) this.opponent.think(this.world, this.orders)
    // Units spawned while processing factories act for the first time next tick.
    for (const e of this.world.actors.slice()) {
      if (e.hp > 0) this.update(e)
    }
    this.movement.separate()
    this.resolve()
  }

  private update(e: Actor): void {
    e.moving = false
    e.flash = Math.max(0, e.flash - 1)
    e.cooldown = Math.max(0, e.cooldown - 1)
    if (!e.ready) return this.economy.construct(e)
    if (!e.mobile) {
      if (e.kind === 'turret') this.combat.engage(e)
      else if (e.factory) this.economy.produce(e)
      return
    }
    const action = e.order?.action
    if (action === 'harvest' || action === 'build') return this.economy.work(e)
    if (action === 'move' && !e.firebat) return this.movement.moveToOrder(e)
    this.combat.engage(e)
  }

  private resolve(): void {
    const w = this.world
    let refresh = false
    for (const e of w.actors) {
      if (e.damage > 0) {
        if (e.shields > 0) {
          const absorbed = Math.min(e.shields, e.damage)
          e.shields -= absorbed
          e.damage -= absorbed
        }
        e.hp -= e.damage
        e.damage = 0
      }
      if (e.hp > 0) continue
      if (!e.mobile) refresh = true
      if (e.team === 2) continue
      if (!e.noKillCredit && !e.ready && D[e.kind].building && e.build < 1) {
        e.fatalDeathType = 'under_construction'
      }
      if (e.fatalDeathType !== 'remove') {
        if (!e.noKillCredit && e.fatalDeathType !== 'timeout' && e.fatalDeathType !== 'salvage') {
          w.kills[1 - e.team]++
        }
        w.emit('blast', e)
      }
      if (this.sc2Engine) {
        this.sc2Engine.onActorDestroyed(e)
        if (e.kind === 'sc2_bunker' && e.cargoIds.length > 0) {
          this.sc2Engine.unloadAllCargo(e)
        } else if (e.cargoIds.length > 0) {
          for (const cid of e.cargoIds) {
            const p = w.findAny(cid)
            if (p) { p.hp = 0; w.kills[1 - p.team]++ }
          }
          e.cargoIds.length = 0
        }
        if (e.interceptorIds.length > 0) {
          for (const iid of e.interceptorIds) {
            const ic = w.findAny(iid)
            if (ic) { ic.noKillCredit = true; ic.fatalDeathType = 'remove'; ic.hp = 0 }
          }
          e.interceptorIds.length = 0
        }
        if (e.addonId !== undefined) {
          const addon = w.find(e.addonId)
          if (addon) addon.parentId = undefined
        }
        if (e.parentId !== undefined) {
          const parent = w.find(e.parentId)
          if (parent) parent.addonId = undefined
        }
      } else if (e.harvester) {
        this.economy.abandon(e)
      }
    }
    w.actors = w.actors.filter(e => e.hp > 0)
    if (refresh) this.refresh()
    if (w.scenario === 'sc2') {
      const alive = [0, 1].map(t => w.actors.some(
        e => e.team === t && D[e.kind].building && e.started &&
          e.kind !== 'sc2_auto_turret' && e.kind !== 'sc2_creep_tumor',
      ))
      if (!alive[0] || !alive[1]) w.winner = alive[0] ? 0 : 1
    } else {
      const alive = [0, 1].map(t => w.actors.some(e => e.team === t && e.kind === 'hq' && e.started))
      if (!alive[0] || !alive[1]) w.winner = alive[0] ? 0 : 1
    }
  }
}
