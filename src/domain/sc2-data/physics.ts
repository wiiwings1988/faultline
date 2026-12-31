// PLACEHOLDER_SC2: SC2 CUnit kinematics (Speed, Acceleration, TurningRate) & PushPriority soft separation.
import { detAtan2, detCos, detHypot, detSin } from '../../units/det-math.ts'
import type { Actor } from '../actor.ts'
import { ANVIL } from '../../units/anvil.ts'
import { GHOST } from '../../units/ghost.ts'
import { sc2AutocastEnabled } from '../../units/sc2-autocast.ts'
import { clearOf, distance, type Disk } from '../path.ts'
import { D, movingRadius, HZ, REAPER_VAULT_SPEED_SCALE, hasRelief, isCombatTeam, isOnSc2Creep, mapSize, stormRegion, type Pos } from '../shared.ts'
import { SC2_GAMEDATA, type Sc2TurretData, type Sc2UnitData } from '../../units/sc2-gamedata.generated.ts'
import {
  DT_REAL, copyPos, gameAccelToWorld, gameSpeedToWorld, gameTurnToRadPerTick, gridToWorld, wrapAngle,
  type CliffJump, type Sc2WorldHost,
} from './state.ts'
import type { Sc2TeamCatalog } from './team-catalog.ts'

type WorldRef = Sc2WorldHost<Actor>

const MOVE_ARRIVE_RADIUS = 9
// The historical 03 melee suit has its own chassis. Both ranged loadouts
// use the data-driven Marauder speed, including its normal modifiers.
const ANVIL_GAME_SPEED = ANVIL.speed / gameSpeedToWorld(1)
const GHOST_GAME_SPEED = GHOST.speed / gameSpeedToWorld(1)
const CROWD_ARRIVAL_SLACK = 54
const FOOTPRINT = 16 // Navigation's full ground clearance, including both ledges.
const PROBE = 8 // Half a survey cell.
const MAX_VAULT = 320 // A Storm shelf has a ~154-wide lip before clearance and obliquity.

function clampCoord(n: number, max: number, margin = 16): number {
  return Math.max(margin, Math.min(n, max - margin))
}

export function isFlyingReaper(e: Actor): boolean {
  return e.kind === 'sc2_reaper' && e.flying
}

export function sepRadiusWorld(e: Actor): number {
  if (e.kind === 'sc2_larva') return D.sc2_larva.r * 0.85
  if (e.sc2Data) {
    const u = SC2_GAMEDATA.units[e.sc2Data.unitId]
    if (u) {
      const xmlR = gridToWorld(u.radius)
      return e.harvester ? Math.max(xmlR, D[e.kind].r * 0.96) : xmlR
    }
  }
  return movingRadius(e) * 0.93
}

export function airSepRadiusWorld(e: Actor): number {
  if (e.sc2Data) {
    const u = SC2_GAMEDATA.units[e.sc2Data.unitId]
    if (u) return gridToWorld(u.separationRadius || u.radius)
  }
  return D[e.kind].r * 0.9
}

export function obstaclePaddingFor(e: Actor): number {
  // A walking ancient is a broad moving trunk. The normal infantry cap
  // would let it clip a wall even if the centre had a clear route.
  if (e.uprooted && e.kind.startsWith('wc3_')) return movingRadius(e)
  const r = sepRadiusWorld(e)
  return Math.max(6, Math.min(30, Math.floor(r * 0.92)))
}

const GROUND_COLLIDE_BITS: Record<string, number> = {
  Ground: 1,
  Colossus: 2,
  Larva: 4,
  Locust: 8,
}
const DEFAULT_GROUND_COLLIDE_MASK = 1 | 8
const UNIT_COLLIDE_MASK_CACHE = new Map<string, number>()

function groundCollideMask(e: Actor): number {
  if (!e.sc2Data) return DEFAULT_GROUND_COLLIDE_MASK
  const uid = e.sc2Data.unitId
  const cached = UNIT_COLLIDE_MASK_CACHE.get(uid)
  if (cached !== undefined) return cached
  const u = SC2_GAMEDATA.units[uid]
  let mask = DEFAULT_GROUND_COLLIDE_MASK
  if (u && u.collide.length > 0) {
    mask = 0
    for (let i = 0; i < u.collide.length; i++) {
      mask |= GROUND_COLLIDE_BITS[u.collide[i]] ?? 0
    }
  }
  UNIT_COLLIDE_MASK_CACHE.set(uid, mask)
  return mask
}

export function groundUnitsCollide(a: Actor, b: Actor): boolean {
  return (groundCollideMask(a) & groundCollideMask(b)) !== 0
}

function pushPriorityOf(e: Actor): number {
  if (e.sc2Data) {
    const u = SC2_GAMEDATA.units[e.sc2Data.unitId]
    if (u) return u.pushPriority
  }
  return 10
}

/** True when `other` is planted on the ground (idle, holding, shooting, or working) and must be pathed around. */
function isStationaryBlocker(other: Actor): boolean {
  if (other.moving) return false
  const act = other.order?.action
  if (
    (act === 'move' || act === 'advance' || act === 'patrol') &&
    other.focus === undefined &&
    other.route.stuck === 0
  ) {
    return false
  }
  return true
}

export class Sc2Physics {
  private readonly world: WorldRef
  private readonly teamCatalogs: readonly Sc2TeamCatalog[]

  constructor(world: WorldRef, teamCatalogs: readonly Sc2TeamCatalog[]) {
    this.world = world
    this.teamCatalogs = teamCatalogs
  }

  /** Rotate chassis hull toward desired angle respecting CUnit TurningRate / StationaryTurningRate.
   *  For units without an independent turret, `angle` and `hullAngle` turn together; for turreted
   *  units (`SiegeTank`, `Cyclone`, `Hellion`, `Battlecruiser`, etc.), hull turns independently while
   *  idle turret optionally follows movement (`ResetIfMoving` / `FollowMovement`). */
  turnToward(e: Actor, desiredAngle: number, stationary: boolean): number {
    const state = e.sc2Data
    if (!state) {
      e.angle = desiredAngle
      e.hullAngle = desiredAngle
      return 0
    }
    const unit = SC2_GAMEDATA.units[state.unitId]
    if (!unit) {
      e.angle = desiredAngle
      e.hullAngle = desiredAngle
      return 0
    }
    const primaryTurretId = state.weapons[0]?.turretId
    const turret: Sc2TurretData | undefined = primaryTurretId ? SC2_GAMEDATA.turrets[primaryTurretId] : undefined
    const rateDeg = stationary ? unit.stationaryTurningRate : unit.turningRate
    const maxStep = gameTurnToRadPerTick(rateDeg > 0 ? rateDeg : 720)
    const baseHeading = turret ? e.hullAngle : e.angle
    const diff = wrapAngle(desiredAngle - baseHeading)
    const nextHull = Math.abs(diff) <= maxStep
      ? desiredAngle
      : wrapAngle(baseHeading + (diff > 0 ? maxStep : -maxStep))
    e.hullAngle = nextHull
    if (!turret) {
      e.angle = nextHull
    } else if (e.focus === undefined && (turret.idle === 'ResetIfMoving' || turret.idle === 'FollowMovement')) {
      const tStep = gameTurnToRadPerTick(turret.yawIdleRate > 0 ? turret.yawIdleRate : turret.yawRate)
      const tDiff = wrapAngle(nextHull - e.angle)
      e.angle = Math.abs(tDiff) <= tStep ? nextHull : wrapAngle(e.angle + (tDiff > 0 ? tStep : -tStep))
    }
    return Math.abs(wrapAngle(desiredAngle - nextHull))
  }

  /** Rotate weapon aim (`e.angle`) toward target using `CTurret` (`YawRate` & `YawArc`) if mounted on a turret,
   *  or full body turn if body-mounted. Returns remaining aim error in radians. */
  turnWeaponAimToward(e: Actor, desiredYaw: number, stationary: boolean, turretId?: string): number {
    const turret: Sc2TurretData | undefined = turretId ? SC2_GAMEDATA.turrets[turretId] : undefined
    if (!turret) {
      return this.turnToward(e, desiredYaw, stationary)
    }
    // If turret has a limited firing cone (e.g. Battlecruiser YawArc = 90) and target is outside cone,
    // also turn the chassis hull when not actively marching on a Move order.
    if (turret.yawArc < 359 && !e.moving) {
      const halfCone = (turret.yawArc * 0.5) * (Math.PI / 180)
      if (Math.abs(wrapAngle(desiredYaw - e.hullAngle)) > halfCone) {
        this.turnToward(e, desiredYaw, stationary)
      }
    }
    const maxTurretStep = gameTurnToRadPerTick(turret.yawRate > 0 ? turret.yawRate : 720)
    const diff = wrapAngle(desiredYaw - e.angle)
    let nextAim = Math.abs(diff) <= maxTurretStep
      ? desiredYaw
      : wrapAngle(e.angle + (diff > 0 ? maxTurretStep : -maxTurretStep))
    if (turret.yawArc < 359) {
      const halfCone = (turret.yawArc * 0.5) * (Math.PI / 180)
      const rel = wrapAngle(nextAim - e.hullAngle)
      if (Math.abs(rel) > halfCone) {
        nextAim = wrapAngle(e.hullAngle + (rel > 0 ? halfCone : -halfCone))
      }
    }
    e.angle = nextAim
    return Math.abs(wrapAngle(desiredYaw - e.angle))
  }

  /** Cohesive SC2 group destination assignment:
   *  - Long-distance move / stutter-step kite preserves tight relative bio-ball offsets ("magic box")
   *    so every unit moves immediately in parallel without crossing paths.
   *  - Short-distance click packs units into compact SeparationRadius rings around the cursor. */
  assignGroupDestinations(group: readonly Actor[], target: Pos, otherFormation?: (others: Actor[]) => Pos[]): Pos[] {
    // A research-enabled wing may converge over a cliff, building or mineral
    // patch. Never give one of its unconstrained destinations to a ground unit.
    const air = group.filter(isFlyingReaper)
    if (air.length && air.length !== group.length) {
      const rest = group.filter(e => !isFlyingReaper(e))
      const airborne = this.assignGroupDestinations(air, target)
      const other = otherFormation ? otherFormation(rest) : this.assignGroupDestinations(rest, target)
      // The legacy formation routine sorts its input before returning slots.
      const slots = new Map<Actor, Pos>()
      air.forEach((e, i) => slots.set(e, airborne[i]))
      rest.forEach((e, i) => slots.set(e, other[i]))
      return group.map(e => slots.get(e)!)
    }
    const freeFlight = air.length > 0
    if (group.length <= 1 && !freeFlight) return [copyPos(target)]
    const {width, height} = mapSize(this.world.map)
    const margin = freeFlight ? D.sc2_reaper.r + 16 : 16
    const slot = (x: number, y: number): Pos => ({
      x: clampCoord(x, width, margin),
      y: clampCoord(y, height, margin),
    })
    if (group.length === 1) return [slot(target.x, target.y)]
    let cx = 0
    let cy = 0
    let sumSep = 0
    for (const e of group) {
      cx += e.x
      cy += e.y
      sumSep += sepRadiusWorld(e)
    }
    cx /= group.length
    cy /= group.length
    const avgSep = sumSep / group.length
    const avgDiameter = avgSep * 2 * 1.06

    const groupIds = new Set(group.map(e => e.id))
    const outsideBlockers: Disk[] = freeFlight
      ? []
      : this.world.actors
          .filter(
            o => !groupIds.has(o.id) && o.hp > 0 && o.mobile && !o.flying &&
              !o.burrowed && !o.sc2Data?.cliffJump && o.garrisonId === undefined && !o.harvester?.inEntangledMine &&
              isStationaryBlocker(o) && group.some(g => groundUnitsCollide(g, o)),
          )
          .map(o => ({x: o.x, y: o.y, r: avgSep + sepRadiusWorld(o)}))

    const maxPad = freeFlight ? 16 : Math.max(16, ...group.map(obstaclePaddingFor))
    const isSlotOpen = (cand: Pos, assigned: readonly Pos[]): boolean => {
      if (freeFlight) return true
      if (this.world.nav.obstacles.some(b => (cand.x - b.x) ** 2 + (cand.y - b.y) ** 2 < (b.r + maxPad) ** 2)) return false
      if (this.world.map !== 'training' && !this.world.nav.clear(cand, cand, [], maxPad)) return false
      if (!clearOf(cand, cand, outsideBlockers)) return false
      const minSq = (avgDiameter * 0.9) ** 2
      if (assigned.some(q => (cand.x - q.x) ** 2 + (cand.y - q.y) ** 2 < minSq)) return false
      return true
    }

    let maxSpread = 0
    for (const e of group) {
      const d = detHypot(e.x - cx, e.y - cy)
      if (d > maxSpread) maxSpread = d
    }

    const clickDist = detHypot(target.x - cx, target.y - cy)
    const compactRadius = Math.sqrt(group.length) * avgDiameter * 0.58

    // Cohesive parallel translation when kiting / marching further than cluster radius
    if (clickDist > Math.max(76, compactRadius * 1.15)) {
      const compress = maxSpread > compactRadius * 1.25 ? (compactRadius * 1.25) / maxSpread : 1
      const assigned: Pos[] = []
      return group.map(e => {
        let p = slot(target.x + (e.x - cx) * compress, target.y + (e.y - cy) * compress)
        if (!freeFlight && !isSlotOpen(p, assigned)) {
          let found: Pos | undefined
          for (let ring = 1; ring <= 18 && !found; ring++) {
            const count = ring * 6
            const rad = ring * avgDiameter * 0.96
            for (let j = 0; j < count; j++) {
              const ang = (j * 2 * Math.PI) / count + (ring % 2) * 0.26
              const cand = slot(p.x + rad * detCos(ang), p.y + rad * detSin(ang))
              if (isSlotOpen(cand, assigned)) {
                found = cand
                break
              }
            }
          }
          if (found) p = found
          else if (this.world.map !== 'training' && !this.world.nav.clear(p, p)) this.world.nav.constrain(p)
        }
        assigned.push(p)
        return p
      })
    }

    // Convergent hex-ring packing when clicking close to gather the ball
    const slots: Pos[] = []
    for (let ring = 0; slots.length < group.length && ring < 32; ring++) {
      const count = ring === 0 ? 1 : ring * 6
      const rad = ring * avgDiameter
      for (let j = 0; j < count && slots.length < group.length; j++) {
        const ang = (j * 2 * Math.PI) / count + (ring % 2) * 0.26
        const cand = slot(target.x + rad * detCos(ang), target.y + rad * detSin(ang))
        if (!isSlotOpen(cand, slots)) continue
        slots.push(cand)
      }
    }
    while (slots.length < group.length) {
      const fallback = slot(target.x, target.y)
      if (!freeFlight && this.world.map !== 'training') this.world.nav.constrain(fallback)
      slots.push(fallback)
    }

    // Match each unit greedily from farthest-to-target to nearest slot to avoid path crossing
    const indices = group.map((_, idx) => idx).sort(
      (ia, ib) => distance(group[ib], target) - distance(group[ia], target),
    )
    const result = new Array<Pos>(group.length)
    const remaining = slots.slice()
    for (const idx of indices) {
      const u = group[idx]
      let bestK = 0
      let bestD = Infinity
      for (let k = 0; k < remaining.length; k++) {
        const d = distance(u, remaining[k])
        if (d < bestD) { bestD = d; bestK = k }
      }
      result[idx] = remaining.splice(bestK, 1)[0]
    }
    return result
  }

  /** Effective world speed (world units / real-sec) from CUnit.Speed + upgrades + active CBehaviorBuffs + Zerg Creep / Zealot Charge.
   * Pure read-only by default so Observer snapshot projection (`describePresentation`) never mutates simulation state. */
  effectiveMaxWorldSpeed(e: Actor, allowChargeTrigger = false): number {
    const state = e.sc2Data
    const unit = state && SC2_GAMEDATA.units[state.unitId]
    const ghost01A = e.kind === 'sc2_ghost' && this.world.rosterFor(e.team) === 'custom'
    if (!state || !unit) {
      if (ghost01A) return GHOST.speed
      return state?.anvil ? ANVIL.speed : D[e.kind].speed
    }
    // Scale only the chassis so team upgrades, buffs and slows still apply once.
    const chassis = ghost01A ? GHOST_GAME_SPEED / unit.speed
      : state.anvil ? ANVIL_GAME_SPEED / unit.speed : 1
    const baseSpeed = isCombatTeam(e.team)
      ? this.teamCatalogs[e.team].unitSpeed(unit.id)
      : unit.speed
    let gameSpeed = Math.max(0, baseSpeed * chassis * state.moveSpeedMultiplier + state.moveSpeedBonus)
    // Uprooted Spine / Spore Crawlers walk at CUnit.Speed = 1.0 (2.5x on Zerg creep)
    if (e.uprooted && (e.kind === 'sc2_spine_crawler' || e.kind === 'sc2_spore_crawler')) {
      gameSpeed = this.world.creep.hasCreepAt(e.x, e.y) ? 2.5 : 1.0
    } else if (!e.flying && unit.speedMultiplierCreep > 1 && isOnSc2Creep(e, this.world.actors, this.world.creep)) {
      // Zerg ground units receive their compiled CUnit.SpeedMultiplierCreep on creep (e.g. 1.3x / 2.67x Queen)
      gameSpeed *= unit.speedMultiplierCreep
    }
    // Protoss Zealot Charge sprint when closing on an enemy with Charge researched
    if (unit.id === 'Zealot' && e.focus !== undefined && isCombatTeam(e.team)) {
      if (allowChargeTrigger && e.order?.action !== 'hold' && e.order?.action !== 'move' &&
          sc2AutocastEnabled(e, 'charge_target')) {
        const foe = this.world.find(e.focus)
        if (foe) this.startZealotCharge(e, foe)
      }
      if (e.spellAnim === 'Charge' && e.spellTicks > 0) {
        gameSpeed = Math.max(gameSpeed * 2.1, 4.725)
      }
    }
    if (e.prismaticTicks > 0) gameSpeed *= 0.75
    // Concussive Shells publishes slowTicks to the HUD and also runs the
    // XML Slow behavior. Count the shared slow only once in a mixed match.
    const externalSlow = e.slowTicks > 0 && !(this.world.rules && state.hasBehavior('Slow')) ? 0.5 : 1
    return gameSpeedToWorld(gameSpeed) * externalSlow * e.speedBonus
  }

  startZealotCharge(zealot: Actor, target: Actor): boolean {
    const world = this.world
    if (zealot.kind !== 'sc2_zealot' || !zealot.ready || zealot.paused || zealot.rootTicks ||
        zealot.garrisonId !== undefined || zealot.spellAnim === 'Charge' && zealot.spellTicks > 0 ||
        !isCombatTeam(zealot.team)) return false
    if (!this.teamCatalogs[zealot.team].hasXmlUpgrade('Charge') &&
        !(zealot.team === 0 && world.cheats?.freeTech)) return false
    if ((zealot.abilityCds.get('charge_target') ?? zealot.abilityCds.get('charge') ?? 0) > 0 &&
        !(zealot.team === 0 && world.cheats?.freeCast)) return false
    const distanceToTarget = distance(zealot, target)
    if (target.flying || distanceToTarget < 26 || distanceToTarget > gridToWorld(4.5) ||
        !world.isEnemy(zealot.team, target.team) || !world.canTarget(zealot.team, target)) return false

    zealot.spellAnim = 'Charge'
    zealot.spellTicks = Math.round(1.6 * HZ)
    zealot.abilityCds.set('charge_target', 7 * HZ)
    return true
  }

  // A slowed heavy can legitimately advance less than .25 per tick. Use
  // the same progress floor for separation and the 12-tick route check.
  private minimumProgress(e: Actor, speed: number): number {
    if (e.kind !== 'sc2_marauder' || this.world.rosterFor(e.team) !== 'custom' || speed <= 0) return 0.25
    return Math.min(0.25, speed * DT_REAL * 0.5)
  }

  /** Step a data-driven unit toward destination `p` within `reach` using CUnit kinematics. */
  stepMoveTo(e: Actor, p: Pos, reach = MOVE_ARRIVE_RADIUS): boolean {
    const state = e.sc2Data
    if (!state) return false
    state.preStepX = e.x
    state.preStepY = e.y
    state.stepDirX = 0
    state.stepDirY = 0
    state.settleTicks = 0
    if (state.cliffJump) {
      this.advanceCliffJump(e)
      return false
    }
    const unit: Sc2UnitData | undefined = SC2_GAMEDATA.units[state.unitId]
    if (!unit || e.burrowed) return distance(e, p) <= reach + 4

    const baseSpeed = this.effectiveMaxWorldSpeed(e, true)
    if (baseSpeed <= 0) {
      state.currentSpeed = 0
      return distance(e, p) <= reach + 4
    }

    if (e.flying || unit.plane === 'air') {
      return this.stepAirMove(e, unit, p, reach, baseSpeed)
    }

    const maxSpeed = baseSpeed * (this.world.weather?.groundFactor(e) ?? 1)
    const nav = this.world.nav
    const route = e.route
    const d = distance(e, p)
    if (d <= reach + 1) {
      route.reset()
      this.decelerateOnStop(state, unit)
      return true
    }

    const obsPad = obstaclePaddingFor(e)
    const blockers = this.hardObstaclesFor(e, unit)
    const canCrossCliffs = (unit.cliffJump && e.kind === 'sc2_reaper') || e.kind === 'sc2_colossus'
    if (
      !route.goal ||
      distance(route.goal, p) > 18 ||
      nav.version !== route.revision ||
      (!route.path.length && !route.cliff) ||
      route.stuck > 16 ||
      (route.path.length > 0 && !clearOf(e, route.path[0], blockers)) ||
      (route.cliff && !clearOf(route.cliff.end, route.cliff.end, blockers))
    ) {
      // Look for a valid link BEFORE ordinary ground A* turns toward a ramp.
      const plan = canCrossCliffs ? this.cliffApproach(e, p, blockers) : undefined
      route.cliff = plan?.jump
      if (plan) {
        route.path = plan.path
      } else {
        const goal = this.approachPoint(e, p, reach, blockers, obsPad)
        const crowded = reach === MOVE_ARRIVE_RADIUS && blockers.some(q => distance(q, p) <= q.r + CROWD_ARRIVAL_SLACK)
        route.path = nav.route(e, goal, blockers, crowded ? CROWD_ARRIVAL_SLACK : 0, obsPad)
      }
      route.revision = nav.version
      route.goal = copyPos(p)
      if (route.stuck > 16) route.stuck = 0
    }

    if (route.cliff && distance(e, route.cliff.start) <= .2) {
      state.cliffJump = route.cliff
      route.reset()
      this.advanceCliffJump(e)
      return false
    }
    if (!route.path.length) {
      // Another unit can push a pilot off its launch point on the last
      // approach tick. Replan from there rather than launching from space.
      if (route.cliff) route.reset()
      this.decelerateOnStop(state, unit)
      return false
    }

    if (route.path.length > 1 && distance(route.path[0], e) < 28 && nav.clear(e, route.path[1], blockers, obsPad)) {
      route.path.shift()
    }

    const pt = route.path[0]
    const delta = distance(pt, e)
    if ((this.world.tick + e.id) % 12 === 0) {
      const required = 12 * this.minimumProgress(e, maxSpeed)
      if (route.waypoint && distance(route.waypoint, pt) < 1 && delta > route.remaining - required) {
        if (!route.cliff && reach === MOVE_ARRIVE_RADIUS && d < 64) {
          route.reset()
          this.decelerateOnStop(state, unit)
          return true
        }
        route.stuck = 18
      }
      route.waypoint = pt
      route.remaining = delta
    }

    let remAngle = 0
    if (delta > 0.1) {
      const desiredYaw = detAtan2(pt.y - e.y, pt.x - e.x)
      remAngle = this.turnToward(e, desiredYaw, false)
    }

    // Linear acceleration ramp from CUnit.Acceleration
    const accelWorld = gameAccelToWorld(unit.acceleration)
    state.currentSpeed = Math.min(maxSpeed, state.currentSpeed + accelWorld * DT_REAL)
    // Low-acceleration vehicles bank/slow slightly during sharp turns; high-accel infantry pivot at full speed
    const turnScale = unit.acceleration >= 400 || remAngle < 0.85
      ? 1
      : Math.max(0.35, detCos(remAngle * 0.65))
    const step = state.currentSpeed * turnScale * DT_REAL

    const ratio = Math.min(1, step / Math.max(0.001, delta))
    const prev = copyPos(e)
    e.x += (pt.x - e.x) * ratio
    e.y += (pt.y - e.y) * ratio
    nav.constrain(e, obsPad)

    if (delta <= step + 0.1) route.path.shift()
    const moved = distance(prev, e)
    e.moving = moved > 0.05
    // A launch point can lie between two physics steps. Spend the unused
    // part of this step on the crossing without applying acceleration twice.
    if (route.cliff && !route.path.length && distance(e,route.cliff.start)<.001 && step>moved) {
      state.cliffJump=route.cliff
      route.reset()
      this.advanceCliffJump(e,step-moved)
      return false
    }
    if (e.moving) {
      state.stepDirX = (e.x - prev.x) / moved
      state.stepDirY = (e.y - prev.y) / moved
      if (route.stuck < 18) route.stuck = 0
    } else {
      route.stuck++
    }

    if (route.cliff || route.path.length) return false
    if (distance(e, p) < reach + 4) {
      this.decelerateOnStop(state, unit)
      return true
    }
    if (reach !== MOVE_ARRIVE_RADIUS || distance(e, pt) >= 6) return false
    if (d < 74) {
      this.decelerateOnStop(state, unit)
      return true
    }
    return blockers.some(q => distance(q, p) + MOVE_ARRIVE_RADIUS < q.r) && nav.clear(e, e, blockers, obsPad)
  }

  /** Execute StarCraft non-penetration & walker separation:
   *  1. Stationary / firing / holding / mining units (`!moving`) are 100% immovable (`weight = 0`) — never pushed along.
   *  2. Moving workers and soldiers all carry real physical hull collision and slide around stationary blockers.
   *  3. Between two actively moving units, forward push along a front walker's velocity vector is clamped `<= 0`,
   *     while opposing traffic parts laterally shoulder-past-shoulder without deadlocking. */
  stepCrowdSeparation(): void {
    const units = this.world.actors.filter(
      e => e.hp > 0 && e.mobile && !e.flying && !e.sc2Data?.cliffJump &&
        e.garrisonId === undefined && !e.burrowed && !e.harvester?.inEntangledMine,
    )
    if (units.length <= 1) return

    const hasAnyDataDriven = units.some(u => !!u.sc2Data)
    if (!hasAnyDataDriven && this.world.rules !== 'starcraft') return

    const n = units.length
    const radii = new Float64Array(n)
    const masks = new Uint8Array(n)
    let maxRadius = 0
    for (let i = 0; i < n; i++) {
      const r = sepRadiusWorld(units[i])
      radii[i] = r
      if (r > maxRadius) maxRadius = r
      masks[i] = groundCollideMask(units[i])
    }
    const maxPairDist = maxRadius * 2.04

    for (let pass = 0; pass < 4; pass++) {
      let anyContact = false
      for (let i = 0; i < n; i++) {
        const a = units[i]
        const ra = radii[i]
        const ma = masks[i]
        const aMov = a.moving
        const aSc2 = a.sc2Data
        for (let j = 0; j < i; j++) {
          const b = units[j]
          if (!aMov && !b.moving) continue
          if (!aSc2 && !b.sc2Data && this.world.rules !== 'starcraft') continue
          const dx = a.x - b.x
          if (dx > maxPairDist || dx < -maxPairDist) continue
          const dy = a.y - b.y
          if (dy > maxPairDist || dy < -maxPairDist) continue
          if ((ma & masks[j]) === 0) continue

          const rb = radii[j]
          const engagedPair = a.focus === b.id || b.focus === a.id
          const minDist = (ra + rb) * (a.team === b.team ? 0.98 : engagedPair ? 1.0 : 1.02)
          const dd = dx * dx + dy * dy
          if (dd >= minDist * minDist) continue

          anyContact = true
          const d = Math.sqrt(dd)
          let nx: number
          let ny: number
          if (d > 0.01) {
            nx = dx / d
            ny = dy / d
          } else {
            const seedAng = ((a.id * 73 + b.id * 37) % 360) * (Math.PI / 180)
            nx = detCos(seedAng)
            ny = detSin(seedAng)
          }

          // Case A: One walker against one stationary unit -> stationary unit moves 0, walker slides out & around
          if (a.moving !== b.moving) {
            const mover = a.moving ? a : b
            const anchor = a.moving ? b : a
            const outSign = a.moving ? 1 : -1
            const pen = (minDist - d) * 0.9
            let mx = nx * outSign * pen
            let my = ny * outSign * pen

            const goalPt = mover.focus !== undefined
              ? this.world.find(mover.focus)
              : (mover.route.path[0] ?? mover.route.goal)
            if (goalPt) {
              const gx = goalPt.x - anchor.x
              const gy = goalPt.y - anchor.y
              const gd = detHypot(gx, gy)
              if (gd > 1) {
                const px = -gy / gd
                const py = gx / gd
                const relDot = (mover.x - anchor.x) * px + (mover.y - anchor.y) * py
                const side = Math.abs(relDot) > 0.4 ? (relDot > 0 ? 1 : -1) : (mover.id % 2 === 0 ? 1 : -1)
                const slide = Math.min(minDist - d, 4.5) * 0.36 * side
                mx += px * slide
                my += py * slide
              }
            }
            mover.x += mx
            mover.y += my
            continue
          }

          // Case B: Both units are actively walking -> brake rear walker & part laterally; NEVER push front walker forward
          const [wa, wb] = this.pushWeights(a, b)
          const overlap = Math.min(minDist - d, 5.5) * 0.58
          let ax = nx * overlap * wa
          let ay = ny * overlap * wa
          let bx = -nx * overlap * wb
          let by = -ny * overlap * wb

          const aHasStep = Boolean(a.sc2Data && (a.sc2Data.stepDirX !== 0 || a.sc2Data.stepDirY !== 0))
          const bHasStep = Boolean(b.sc2Data && (b.sc2Data.stepDirX !== 0 || b.sc2Data.stepDirY !== 0))
          const vax = aHasStep ? a.sc2Data!.stepDirX : detCos(a.angle)
          const vay = aHasStep ? a.sc2Data!.stepDirY : detSin(a.angle)
          const vbx = bHasStep ? b.sc2Data!.stepDirX : detCos(b.angle)
          const vby = bHasStep ? b.sc2Data!.stepDirY : detSin(b.angle)

          const rawDotA = ax * vax + ay * vay
          const rawDotB = bx * vbx + by * vby
          if (rawDotA > 0) {
            ax -= rawDotA * vax
            ay -= rawDotA * vay
          }
          if (rawDotB > 0) {
            bx -= rawDotB * vbx
            by -= rawDotB * vby
          }

          const vDot = vax * vbx + vay * vby
          // Collinear same-direction march: peel the trailing walker laterally so columns fan into side lanes
          if (a.team === b.team && vDot > 0.55) {
            if (rawDotA < -0.05 && rawDotB > 0.05) {
              const side = ((a.id + b.id) % 2 === 0) ? 1 : -1
              ax += (-vay) * overlap * 0.36 * side
              ay += vax * overlap * 0.36 * side
            } else if (rawDotB < -0.05 && rawDotA > 0.05) {
              const side = ((a.id + b.id) % 2 === 0) ? 1 : -1
              bx += (-vby) * overlap * 0.36 * side
              by += vbx * overlap * 0.36 * side
            }
          } else if (vDot < -0.25) {
            // Opposing / head-on traffic (e.g. shuttling workers): steer laterally past each other with zero forward push
            const relPerpX = -(vay - vby)
            const relPerpY = vax - vbx
            const existing = dx * relPerpX + dy * relPerpY
            const side = Math.abs(existing) > 1.5 ? (existing > 0 ? 1 : -1) : 1
            const slip = overlap * 0.44
            ax += (-vay) * slip * wa * 2 * side
            ay += vax * slip * wa * 2 * side
            bx += (-vby) * slip * wb * 2 * side
            by += vbx * slip * wb * 2 * side
          }

          a.x += ax
          a.y += ay
          b.x += bx
          b.y += by
        }
      }
      if (!anyContact) break
      for (const u of units) {
        if (u.moving) {
          this.world.nav.constrain(u, obstaclePaddingFor(u))
        }
      }
    }

    // Prevent treadmill walking-in-place when blocked by stationary units; trigger immediate A* reroute
    for (const u of units) {
      if (u.moving && u.sc2Data) {
        const net = detHypot(u.x - u.sc2Data.preStepX, u.y - u.sc2Data.preStepY)
        if (net < this.minimumProgress(u, u.sc2Data.currentSpeed)) {
          u.moving = false
          u.route.stuck += 2
        }
      }
    }
  }

  private pushWeights(a: Actor, b: Actor): [number, number] {
    if (!a.moving && !b.moving) return [0, 0]
    if (a.moving && !b.moving) return [1, 0]
    if (!a.moving && b.moving) return [0, 1]
    if (a.team !== b.team) return [0.5, 0.5]

    const pa = pushPriorityOf(a)
    const pb = pushPriorityOf(b)
    if (pa > pb) return [0.25, 0.75]
    if (pb > pa) return [0.75, 0.25]
    return [0.5, 0.5]
  }

  /** All stationary ground units (friendly idle, holding, shooting, working, and visible stationary enemies)
   *  occupy pathfinding disks so moving units steer cleanly around them instead of pushing them. */
  private hardObstaclesFor(e: Actor, unit: Sc2UnitData): Disk[] {
    const myRadius = sepRadiusWorld(e) || gridToWorld(unit.radius)
    const sightWorld = gridToWorld(unit.sight)
    const disks: Disk[] = []
    for (const other of this.world.actors) {
      if (
        other === e || (e.focus !== undefined && other.id === e.focus) ||
        !other.mobile || other.hp <= 0 || other.flying ||
        other.sc2Data?.cliffJump || other.garrisonId !== undefined || other.burrowed || other.harvester?.inEntangledMine
      ) {
        continue
      }
      if (!groundUnitsCollide(e, other)) continue
      if (!isStationaryBlocker(other)) continue
      if (other.team !== e.team && distance(e, other) > sightWorld) continue
      disks.push({x: other.x, y: other.y, r: myRadius + sepRadiusWorld(other)})
    }
    return disks
  }

  private approachPoint(e: Actor, p: Pos, reach: number, blockers: Disk[], pad = FOOTPRINT): Pos {
    const d = distance(e, p)
    if (d <= 0.001) return copyPos(p)
    const ratio = (d - reach + 2) / d
    const goal = {x: e.x + (p.x - e.x) * ratio, y: e.y + (p.y - e.y) * ratio}
    if (reach === MOVE_ARRIVE_RADIUS || this.world.nav.clear(goal, goal, blockers, pad)) return goal
    const dir = detAtan2(e.y - p.y, e.x - p.x)
    for (let k = 1; k <= 24; k++) {
      const a = dir + Math.ceil(k / 2) * (k % 2 ? 1 : -1) * (Math.PI / 12)
      const q = {x: p.x + (reach - 2) * detCos(a), y: p.y + (reach - 2) * detSin(a)}
      if (this.world.nav.clear(q, q, blockers, pad)) return q
    }
    return goal
  }

  private stepAirMove(e: Actor, unit: Sc2UnitData, p: Pos, reach: number, maxSpeed: number): boolean {
    const state = e.sc2Data!
    const d = distance(e, p)
    if (d <= reach + 1) {
      e.route.reset()
      this.decelerateOnStop(state, unit)
      return true
    }
    if (d > 0.1) this.turnToward(e, detAtan2(p.y - e.y, p.x - e.x), false)
    const accelWorld = gameAccelToWorld(unit.acceleration)
    maxSpeed *= this.world.weather?.airFactor(e, p, d) ?? 1
    state.currentSpeed = Math.min(maxSpeed, state.currentSpeed + accelWorld * DT_REAL)
    const step = state.currentSpeed * DT_REAL
    const ratio = Math.min(1, step / Math.max(0.001, d))
    e.x += (p.x - e.x) * ratio
    e.y += (p.y - e.y) * ratio
    const {width, height} = mapSize(this.world.map)
    const margin = gridToWorld(unit.radius) + 16
    e.x = Math.max(margin, Math.min(width - margin, e.x))
    e.y = Math.max(margin, Math.min(height - margin, e.y))
    e.moving = true
    return distance(e, p) <= reach + 4
  }

  private decelerateOnStop(state: NonNullable<Actor['sc2Data']>, unit: Sc2UnitData): void {
    if (unit.deceleration <= 0) {
      state.currentSpeed = 0
    } else {
      const decelWorld = gameAccelToWorld(unit.deceleration)
      state.currentSpeed = Math.max(0, state.currentSpeed - decelWorld * DT_REAL)
    }
  }

  /** Locate a single dry ledge along the order, not an arbitrary shortcut
   * across nav blockers. Only the approach uses ground pathfinding. */
  private cliffApproach(e: Actor, goal: Pos, blockers: Disk[]): {jump: CliffJump, path: Pos[]} | undefined {
    if (!hasRelief(this.world.map)) return
    const reg = stormRegion(this.world.map)
    const nav = this.world.nav
    const length = distance(e, goal)
    if (length < 2 * FOOTPRINT || !reg.walkable(e, FOOTPRINT)) return
    const dx = (goal.x - e.x) / length, dy = (goal.y - e.y) / length
    const at = (d: number, offset: number): Pos => ({x:e.x+dx*d-dy*offset, y:e.y+dy*d+dx*offset})
    // Find the last fully supported sample before the first break in the
    // terrain. A clear line (including a normal ramp) needs no jump.
    let edge = 0
    while (edge + PROBE <= length && reg.walkable(at(edge + PROBE, 0), FOOTPRINT)) edge += PROBE
    if (edge + PROBE > length) return
    const tier = this.world.map === 'storm' ? 88 : 72
    const yaw = detAtan2(dy, dx)

    const cliffObsPad = Math.max(FOOTPRINT, obstaclePaddingFor(e))
    // On jagged rims and around mines the nearest perpendicular crossing
    // may be slightly to one side. Prefer the original bearing and only
    // consider a dry crossing that actually brings us closer to the order.
    approaches: for (const offset of [0, 48, -48, 96, -96, 144, -144]) {
      let d = edge
      while (d >= 0 && d >= edge - 144 && !reg.walkable(at(d,offset), FOOTPRINT)) d -= PROBE
      if (d < 0 || d < edge - 144) continue
      while (d < edge + 144 && d < length && reg.walkable(at(d+PROBE,offset), FOOTPRINT)) d += PROBE
      if (d >= edge + 144 || d >= length) continue
      const start = at(d,offset)
      const top = reg.fieldAt(start.x,start.y)
      if (top.ramp || top.flooded || !nav.clear(start,start,blockers,cliffObsPad)) continue
      const remaining = distance(start,goal)
      for (const angle of [0, 15, -15, 30, -30, 45, -45, 60, -60]) {
        const a = yaw + angle * Math.PI/180, ux = detCos(a), uy = detSin(a)
        let gap = false, farSide = false, landSpan = 0
        let peak = top.bed, trough = top.bed
        for (let span=PROBE; span<=Math.min(MAX_VAULT,remaining+48); span+=PROBE) {
          const end = {x:start.x+ux*span, y:start.y+uy*span}
          const cell = reg.fieldAt(end.x,end.y)
          if (cell.flooded || cell.ramp || (farSide && !cell.walk)) break
          if (cell.bed > peak) peak = cell.bed
          if (cell.bed < trough) trough = cell.bed
          if (!cell.walk) gap = true
          else if (gap) {
            farSide = true
            if (!landSpan) landSpan = span
          }
          if (!reg.walkable(end, FOOTPRINT)) continue
          if (!gap && span <= 2*FOOTPRINT) continue
          const rise = Math.abs(cell.bed - top.bed)
          const relief = Math.max(peak - Math.min(top.bed, cell.bed), Math.max(top.bed, cell.bed) - trough)
          const minStep = e.kind === 'sc2_reaper' ? relief : rise
          if (!gap || rise > tier*1.35 ||
            distance(end,goal) > remaining - PROBE ||
            !clearOf(start,end,nav.obstacles,cliffObsPad)) break
          if (minStep < tier*.65) continue
          if (!clearOf(end,end,blockers)) {
            if (landSpan && span - landSpan > 56) break
            continue
          }
          // Check the edges of the crossing as well. A diagonal ray can
          // otherwise miss the corner of a flooded 16-unit survey cell.
          let dry = true
          for (let q=PROBE; q<span; q+=PROBE) {
            const x=start.x+ux*q, y=start.y+uy*q
            if (reg.fieldAt(x-uy*PROBE,y+ux*PROBE).flooded || reg.fieldAt(x+uy*PROBE,y-ux*PROBE).flooded) {
              dry = false
              break
            }
          }
          if (!dry) break
          const path = nav.route(e,start,blockers,0,cliffObsPad)
          const last = path.at(-1)
          if (last && distance(last,start) < .1) return {jump:{start,end},path}
          // Pathfinding can return the nearest reachable point instead.
          // Another bearing from this unreachable start cannot help.
          continue approaches
        }
      }
    }
  }

  /** The crossing is atomic, even on a stop order or loss of the target.
   * Newly built structures can invalidate it; return to the dry side in
   * that case. The next step sees whatever order is now current. */
  advanceCliffJump(e: Actor, unusedStep?: number): void {
    const state = e.sc2Data
    if (!state?.cliffJump) return
    const {start,end} = state.cliffJump
    const nav = this.world.nav
    if (e.flying || e.hp <= 0) {
      state.clearCliffJump()
      return
    }
    const cliffObsPad = Math.max(FOOTPRINT, obstaclePaddingFor(e))
    if (!clearOf(e,end,nav.obstacles,cliffObsPad)) {
      e.x = start.x
      e.y = start.y
      nav.constrain(e, obstaclePaddingFor(e))
      state.currentSpeed = 0
      state.clearCliffJump()
      e.route.reset()
      return
    }
    const dx=end.x-start.x, dy=end.y-start.y
    const span=detHypot(dx,dy)
    const unit=SC2_GAMEDATA.units[state.unitId]
    const vaultScale=e.kind==='sc2_reaper'?REAPER_VAULT_SPEED_SCALE:1
    if(unusedStep===undefined){
      state.preStepX=e.x
      state.preStepY=e.y
      const maxSpeed=this.effectiveMaxWorldSpeed(e)*(this.world.weather?.groundFactor(e)??1)
      // A committed crossing cannot park over rock. Under total movement
      // lock carry the last launch momentum until a safe landing.
      if(maxSpeed>0)state.currentSpeed=Math.min(maxSpeed,state.currentSpeed+gameAccelToWorld(unit.acceleration)*DT_REAL)
    }
    const stride=state.currentSpeed*vaultScale*DT_REAL
    const budget=unusedStep!==undefined?unusedStep*vaultScale:stride
    const left=span*(1-state.cliffProgress)
    const landed=left<=budget+1e-7
    const t=landed?1:state.cliffProgress+budget/span
    this.turnToward(e,detAtan2(dy,dx),false)
    state.stepDirX=dx/span
    state.stepDirY=dy/span
    e.x = start.x+dx*t
    e.y = start.y+dy*t
    e.moving = true
    if(!landed){
      state.cliffProgress=t
      state.cliffJumpTicks=Math.ceil((left-budget)/stride)
      return
    }
    e.x=end.x
    e.y=end.y
    state.settleTicks=0
    state.clearCliffJump()
    e.route.reset()
    // Allow uninterrupted movement beyond the lip only on clear ground,
    // converting the remaining airborne tick fraction back to ground stride.
    const extra=(budget-left)/vaultScale,order=e.order
    if(extra>0 && (order?.action==='move'||order?.action==='advance'||order?.action==='patrol') &&
       order.x!==undefined && order.y!==undefined){
      const x=order.x-end.x,y=order.y-end.y,d=detHypot(x,y)
      if(d>MOVE_ARRIVE_RADIUS && x*dx+y*dy>0){
        const ratio=Math.min(extra/d,1)
        const next={x:end.x+x*ratio,y:end.y+y*ratio}
        if(nav.clear(end,next,this.hardObstaclesFor(e,unit),obstaclePaddingFor(e))){
          e.x=next.x
          e.y=next.y
        }
      }
    }
  }
}
