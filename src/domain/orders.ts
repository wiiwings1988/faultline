import { groupPushYaw } from '../units/firebat.ts'
import { D, isCombatTeam, type Command, type Pos } from './shared.ts'
import { clamp, type Movement } from './movement.ts'
import { distance } from './path.ts'
import { orderHeal } from './medic.ts'
import type { Actor } from './actor.ts'
import type { World } from './world.ts'
import type { Economy } from './economy.ts'

/** Both human and computer commands must pass ownership, visibility and capability checks. */
export class Orders {
  private readonly world: World
  private readonly economy: Economy
  private readonly movement: Movement
  constructor(world: World, economy: Economy, movement: Movement) {
    this.world = world
    this.economy = economy
    this.movement = movement
  }

  issue(c: Command, team: number): void {
    if (this.world.winner !== null || !isCombatTeam(team)) return
    const units = this.world.actors.filter(e => e.team === team && e.hp > 0 && c.ids.includes(e.id))
    if (!units.length) return
    const {action,kind} = c
    const p = Number.isFinite(c.x) && Number.isFinite(c.y)
      ? {x:clamp(c.x!, this.world.nav.width), y:clamp(c.y!, this.world.nav.height)} : undefined
    const report = (message?: string) => {
      if (message && this.world.humanTeams.has(team)) this.world.setNote(team, message)
    }
    switch (action) {
      case 'train':
        if (kind && Object.hasOwn(D,kind) && !D[kind].building && D[kind].time>0) report(this.economy.enqueue(team,units,kind))
        return
      case 'build':
        if (kind && p && D[kind]?.building && kind !== 'ore') {
          report(this.economy.reserve(team,units,kind,p,c.append))
        }
        return
      case 'cancel': return this.economy.cancel(units)
      case 'rally':
        if (p) for (const u of units) if (u.factory) u.factory.rally = p
        return
      case 'push':
        if (p) this.push(units,{x:c.x!, y:c.y!})
        return
      case 'cease':
        for (const u of units) u.firebat?.cease()
        return
      case 'heal': return orderHeal(units, this.world.find(c.target), c.append)
      case 'attack': case 'advance': case 'move': case 'hold': case 'stop': case 'harvest': case 'patrol':
        break
      default: return
    }

    const group = units.filter(u => u.mobile && (action !== 'patrol' || u.kind === 'medic'))
    if (!group.length) return
    const target = this.world.find(c.target)
    if (action === 'attack' && (!target || !this.world.isEnemy(team, target.team) || !this.world.sees(team,target))) return
    if (action === 'harvest' && target?.kind !== 'ore') return
    const travel = action === 'move' || action === 'advance' || action === 'patrol'
    if (travel && !p) return
    const slots = travel && p ? this.movement.formation(group,p) : []
    const formation = action === 'move' && p && slots.length > 1 && group.every(unit => !unit.sc2Data && !unit.flying) ? {
      center: p,
      radius: slots.reduce((r, slot) => Math.max(r, distance(p, slot)), 0),
      members: group.map(unit => unit.id),
    } : undefined
    for (const [index,e] of group.entries()) {
      if (action === 'attack' && e.kind === 'medic') continue
      if (action === 'harvest' && !e.harvester) continue
      if (!c.append || e.order?.action === 'harvest' || action === 'stop') {
        if ((e.sc2Data?.anvil || e.sc2Data?.pods) && (action === 'stop' || action === 'move')) e.sc2Data.cancelWeaponSwing()
        if (e.harvester) this.economy.interrupt(e)
        else e.finish(true)
      }
      if (action === 'stop' || e.busy) continue
      if (action === 'harvest') this.economy.harvest(e,target)
      else if (action === 'patrol') e.enqueue({action, ...slots[index], originX:e.x, originY:e.y})
      else if (formation) e.enqueue({action, target:c.target, ...slots[index], formation})
      else e.enqueue({action, target:c.target, ...slots[index]})
    }
  }

  private push(units: Actor[], p: Pos): void {
    const yaw = groupPushYaw(units,p.x,p.y)
    if (yaw === null) return
    for (const u of units) {
      if (!u.firebat) continue
      u.firebat.push(yaw)
      if (u.firebat.mode === 'push') u.angle = u.firebat.yaw
    }
  }
}
