import {CAMP_TEAM, D, HZ, NEUTRAL_TEAM, type MatchRules, type Pos} from '../shared.ts'
import type {Actor} from '../actor.ts'
import type {World} from '../world.ts'
import {isSc2Kind} from '../../units/sc2-terran.ts'
import {crosscraftMapPlan} from './map-rules.ts'

export function setupCrosscraftMap(world: World, rules: MatchRules, occupiedStarts: readonly Pos[]): Actor[] {
  const hasNightElf = world.activeTeams.some(team => world.teamRaces[team] === 'wc_nightelf')
  const plan = crosscraftMapPlan(world.map, rules, occupiedStarts, {hasNightElf})
  const resources = plan.resources.map(resource => {
    const isMine = resource.shape === 'deposit'
    const a = world.add(isMine ? 'sc2_geyser' : 'sc2_mineral', NEUTRAL_TEAM, resource)
    a.resource = resource
    a.invulnerable = true
    if (isMine) a.geyserReserve = resource.capacity
    else a.hp = a.maxHp = resource.capacity
    a.customName = resource.appearance === 'tree'
      ? (resource.treeStyle === 'xeno' ? '异星林木' : '林木')
      : resource.appearance === 'goldMine' ? '金矿' : D[a.kind].name
    return a
  })
  for (const service of plan.services) {
    if (isSc2Kind(service.kindId) && D[service.kindId].building) {
      world.add(service.kindId, NEUTRAL_TEAM, service).invulnerable = true
    }
  }
  if (plan.camps.length) {
    for (const team of world.activeTeams) {
      world.setDiplomacy(CAMP_TEAM, team, 'enemy')
      world.setDiplomacy(team, CAMP_TEAM, 'enemy')
    }
  }
  for (const [campId, camp] of plan.camps.entries()) {
    for (const unit of camp.units) {
      const kind = isSc2Kind(unit.kindId) && !D[unit.kindId].building && D[unit.kindId].damage > 0
        ? unit.kindId : camp.tier === 3 ? 'sc2_ultralisk' : camp.tier === 2 ? 'sc2_roach' : 'sc2_zergling'
      const a = world.add(kind, CAMP_TEAM, unit)
      a.camp = {campId, home: {x: unit.x, y: unit.y}, tier: camp.tier, alertUntil: 0, returning: false,
        ...(unit.drops?.length ? {drops: unit.drops} : {})}
      a.scale = 1 + (camp.tier - 1) * .12
      a.customName = 'Lv.' + (camp.tier * 2 - 1) + ' ' + D[kind].name
    }
  }
  world.refresh()
  return resources
}

/** Sleeping guardians do not acquire distant workers. A single hit alerts
 * the surrounding camp. Use real movement orders to return after a chase. */
export function stepCamp(actor: Actor, world: World): boolean {
  const c = actor.camp
  if (!c) return false
  const d2 = (actor.x - c.home.x) ** 2 + (actor.y - c.home.y) ** 2
  if (d2 > 330 ** 2) c.returning = true
  if (c.returning) {
    if (d2 > 35 ** 2) {
      if (actor.order?.action !== 'move') {
        actor.finish(true)
        actor.enqueue({action: 'move', ...c.home})
      }
      return false
    }
    actor.finish(true)
    c.returning = false
    c.alertUntil = 0
    actor.hp = actor.maxHp
    actor.shields = actor.maxShields
  }
  if (actor.outOfCombatTicks === 0) {
    for (const ally of world.actorsForTeam(CAMP_TEAM)) {
      if (!ally.camp || (ally.x - actor.x) ** 2 + (ally.y - actor.y) ** 2 > 180 ** 2) continue
      ally.camp.alertUntil = world.tick + HZ * 5
    }
  }
  if (c.alertUntil > world.tick) return false
  if (!world.isNight()) {
    for (const team of world.activeTeams) {
      for (const target of world.actorsForTeam(team)) {
        if ((target.x - actor.x) ** 2 + (target.y - actor.y) ** 2 > 104 ** 2) continue
        if (!world.canTarget(CAMP_TEAM, target)) continue
        c.alertUntil = world.tick + HZ * 3
        return false
      }
    }
  }
  if (d2 > 35 ** 2) {
    c.returning = true
    actor.finish(true)
    actor.enqueue({action: 'move', ...c.home})
    return false
  }
  actor.focus = undefined
  actor.moving = false
  actor.flash = Math.max(0, actor.flash - 1)
  actor.cooldown = Math.max(0, actor.cooldown - 1)
  actor.cooldownAir = Math.max(0, actor.cooldownAir - 1)
  return true
}
