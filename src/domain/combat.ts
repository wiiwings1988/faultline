import { detAtan2 } from '../units/det-math.ts'
import type { FirebatCycle } from './firebat-cycle.ts'
import { mirrorPenalty } from './mirror-erosion.ts'
import { D, HZ, military, type DamageKind } from './shared.ts'
import { distance } from './path.ts'
import type { Actor } from './actor.ts'
import type { World } from './world.ts'
import type { Movement } from './movement.ts'

const bearing = (a: Actor, b: Actor) => detAtan2(b.y - a.y, b.x - a.x)
const gap = (a: Actor, b: Actor) => distance(a,b) - D[b.kind].r

export class Combat {
  private readonly world: World
  private readonly movement: Movement
  private readonly nextAlarm = new Map<number, number>()

  constructor(world: World, movement: Movement) {
    this.world = world
    this.movement = movement
  }

  /** Accumulate damage. Health is committed after every actor has had its turn. */
  private hit(target: Actor, amount: number, cause: DamageKind, continuous = false): void {
    if (!continuous) {
      if (target.kind === 'medic') amount = Math.max(0.5, amount - this.world.sc2Data.armorOf(target,'damage'))
      else if (target.shields <= 0) amount += mirrorPenalty(target,this.world.tick)
    }
    target.accumulateDamage(amount,cause)
    if (!continuous || this.world.tick % 4 === 0) this.world.emit('hit', target, undefined, cause)
    const next = this.nextAlarm.get(target.team) ?? 0
    if (target.team !== 2 && this.world.tick >= next) {
      this.world.emit('hurt', target)
      this.nextAlarm.set(target.team, this.world.tick + 7 * HZ)
    }
  }

  private acquire(e: Actor, pinned: boolean): Actor | undefined {
    if (e.kind === 'worker') return
    let target: Actor | undefined
    let best = Infinity
    const s = D[e.kind]
    for (const other of this.world.actors) {
      if (!this.world.isEnemy(e.team, other.team) || other.hp <= 0) continue
      const d = distance(other,e)
      const edge = d - D[other.kind].r
      if (d > s.sight || edge > (pinned ? s.range : Math.max(s.range,196))) continue
      const priority = military(other) || other.kind === 'turret' ? 0 : other.kind === 'worker' ? 100 : 145
      const score = edge - (e.focus === other.id ? 24 : 0) + priority
      if (score < best) { best = score; target = other }
    }
    return target
  }

  engage(e: Actor): void {
    const action = e.order?.action
    const s = D[e.kind]
    const pinned = action === 'hold' || s.building
    let target: Actor | undefined
    if (action === 'attack') {
      target = this.world.find(e.order?.target)
      if (!target || !this.world.sees(e.team,target)) {
        e.finish()
        if (e.firebat) this.flame(e,e.firebat)
        return
      }
    } else if (action !== 'move') {
      // Only an explicit attack makes a firebat pursue an enemy out of range.
      target = this.acquire(e, pinned || !!e.firebat)
    }
    e.focus = target?.id
    if (e.firebat) return this.flame(e,e.firebat,target)
    if (!target) {
      if (action === 'advance') this.movement.moveToOrder(e)
      return
    }
    if (gap(e,target) > s.range) {
      if (!pinned) this.movement.go(e,target,D[target.kind].r + s.range - 3)
      return
    }
    e.angle = bearing(e,target)
    if (e.cooldown <= 0) {
      e.cooldown = Math.round(s.cd * HZ)
      e.flash = 4
      this.world.emit('shot',e,target)
      this.hit(target,s.damage,'impact')
    }
  }

  private flame(e: Actor, state: FirebatCycle, target?: Actor): void {
    const action = e.order?.action
    const reach = D[e.kind].range
    const near = target && gap(e,target) <= reach
    const damage = state.step(1/HZ, near ? bearing(e,target) : null)
    // Move before testing the area so the centre used by this tick matches the pose.
    const speed = state.mobility
    if (speed > 0) {
      if (action === 'move' || (action === 'advance' && (!near || state.mode !== 'idle'))) {
        this.movement.moveToOrder(e,speed)
      } else if (action === 'attack' && target && !near) {
        this.movement.go(e,target,D[target.kind].r + reach - 3,speed)
      }
    }
    if (damage <= 0) return
    e.angle = state.yaw
    for (const other of this.world.actors) {
      if (!this.world.isEnemy(e.team, other.team) || other.hp <= 0) continue
      if (state.covers(other.x-e.x, other.y-e.y, D[other.kind].r)) this.hit(other,damage,'fire',true)
    }
  }
}
