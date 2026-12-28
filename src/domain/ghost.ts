import { detAtan2 } from '../units/det-math.ts'
import { GHOST, GhostPost, ghostDirection, ghostSearch, inGhostSector } from '../units/ghost.ts'
import type { Actor } from './actor.ts'
import { distance } from './path.ts'
import { actorAttributes } from './sc2-data/effects.ts'
import { directImpact } from './crosscraft/combat-impact.ts'
import { ruleAbilityScale } from './crosscraft/battle.ts'
import { D, mapSize, type Pos } from './shared.ts'
import type { World } from './world.ts'

/** Stationary fire is a separate weapon cycle, not an auto-cast of manual snipe. */
export function orderGhostPost(world: World, selected: readonly Actor[], point: Pos | undefined, pack: boolean): boolean {
  const units = selected.filter(e => world.isCustomGhost(e) && e.ready &&
    e.garrisonId === undefined && (pack ? e.ghost !== undefined && e.ghost.phase !== 'pack' : !e.ghost))
  if (!units.length) return false
  if (pack) {
    for (const unit of units) unit.ghost!.pack()
    return true
  }
  const direction = point && ghostDirection(units, point.x, point.y)
  if (direction === undefined) return false
  for (const e of units) {
    e.finish(true)
    e.sc2Data?.cancelWeaponSwing()
    if (e.sc2Data) {
      e.sc2Data.currentSpeed = 0
      e.sc2Data.stepDirX = e.sc2Data.stepDirY = 0
    }
    e.spellTicks = e.flash = 0
    e.spellAnim = undefined
    e.moving = false
    e.angle = e.hullAngle = direction
    // A cooldown belongs to the weapon. A warning history belongs to this site.
    if (!e.ghostSite || distance(e, e.ghostSite) >= GHOST.refreshDistance) {
      e.ghostSite = {x: e.x, y: e.y, shots: 0, nextShot: e.ghostSite?.nextShot ?? 0}
    }
    e.ghost = new GhostPost(direction, e.ghostSite, world.tick)
  }
  return true
}

function inSightLine(world: World, e: Actor, foe: Actor, direction: number): boolean {
  return world.isEnemy(e.team, foe.team) && foe.garrisonId === undefined &&
    foe.hp > 0 && foe.damage < foe.hp + foe.shields && !D[foe.kind].building &&
    inGhostSector(e, direction, foe) && actorAttributes(foe).includes('Biological')
}

/** Use the same target priorities for choosing an AI direction and firing in that direction. */
export function ghostPriority(e: Actor, foe: Actor): number {
  const caster = foe.maxEnergy > 0 || actorAttributes(foe).includes('Psionic')
  const cost = D[foe.kind].cost + (D[foe.kind].gas ?? 0) * 2
  return (caster ? 2000 : 0) + cost - distance(e, foe) / GHOST.range
}

/** Respect already committed shots when several units acquire on the same step. */
function acquire(world: World, e: Actor, post: GhostPost): Actor | undefined {
  let best: Actor | undefined
  let bestScore = -Infinity
  const shotDmg = GHOST.damage * ruleAbilityScale(false, world.rules)
  const incoming = new Map<number, number>()
  for (const ally of world.actors) {
    const id = ally.ghost?.target
    if (id !== undefined && ally.team === e.team && ally.hp > 0) {
      incoming.set(id, (incoming.get(id) ?? 0) + shotDmg)
    }
  }
  for (const foe of world.actors) {
    if (!inSightLine(world, e, foe, post.direction)) continue
    if ((incoming.get(foe.id) ?? 0) >= foe.hp + foe.shields - foe.damage) continue
    const score = ghostPriority(e, foe)
    if (score > bestScore && world.canTarget(e.team, foe)) { bestScore = score; best = foe }
  }
  return best
}

function shoot(world: World, shooter: Actor, post: GhostPost, foe: Actor): void {
  post.site.nextShot = world.tick + GHOST.periodTicks
  post.site.shots++
  post.loseTarget()
  shooter.flash = 3
  world.emit('shot', shooter, foe, 'impact', 'snipe')
  const shotDmg = GHOST.damage * ruleAbilityScale(false, world.rules)
  if (world.rules) {
    directImpact(world, shooter, foe, shotDmg, 'impact', 'silentkill')
  } else {
    foe.accumulateDamage(shotDmg, 'impact', 'silentkill')
    world.emit('hit', foe, undefined, 'impact')
  }

  // Preserve a direction but never give the recipient an exact ray to intersect.
  const step = Math.PI / 8
  const bearing = Math.round(detAtan2(shooter.y - foe.y, shooter.x - foe.x) / step) * step
  const level = post.site.shots === 1 ? 1 : post.site.shots === 2 ? 2 : 3
  const size = mapSize(world.map)
  const search = level === 3 ? ghostSearch(post.site, size.width, size.height) : undefined
  world.warnAmbush(foe, bearing, level, search)
}

export function stepGhostPost(world: World, e: Actor, post: GhostPost): void {
  // Normal weapon swings are suppressed, but existing buffs and cooldowns keep advancing.
  e.sc2Data?.stepBehaviorsAndCooldowns()
  e.angle = e.hullAngle = post.direction
  if (e.order) post.pack()
  if (post.phase === 'pack') {
    if (++post.elapsed >= GHOST.packTicks) e.ghost = undefined
    return
  }
  if (post.phase === 'deploy') {
    if (++post.elapsed >= GHOST.deployTicks) {
      post.phase = 'prone'
      post.lastOpportunity = world.tick
    }
    return
  }
  // Aim overlaps the last part of the cooldown, so a continuous target
  // takes exactly periodTicks between confirmed shots.
  if (world.tick + GHOST.aimTicks <= post.site.nextShot) return
  let foe = post.target !== undefined ? world.find(post.target) : undefined
  if (!foe || !inSightLine(world, e, foe, post.direction) || !world.canTarget(e.team, foe)) {
    post.loseTarget()
    foe = acquire(world, e, post)
    if (!foe) return
    post.target = foe.id
  }
  post.lastOpportunity = world.tick
  post.aim = detAtan2(foe.y - e.y, foe.x - e.x)
  if (++post.focusTicks >= GHOST.aimTicks && world.tick >= post.site.nextShot) shoot(world, e, post, foe)
}
