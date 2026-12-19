// PLACEHOLDER_SC2: SC2 CUnit kinematics (Speed, Acceleration, TurningRate) & PushPriority soft separation.
import type { Actor } from '../actor.ts'
import { clearOf, distance, type Disk } from '../path.ts'
import { D, HZ, hasRelief, isOnSc2Creep, mapSize, stormRegion, type Pos } from '../shared.ts'
import { SC2_GAMEDATA, type Sc2TurretData, type Sc2UnitData } from '../../units/sc2-gamedata.generated.ts'
import {
  DT_REAL, copyPos, gameAccelToWorld, gameSpeedToWorld, gameTurnToRadPerTick, gridToWorld, wrapAngle,
  type Sc2WorldHost,
} from './state.ts'
import type { Sc2TeamCatalog } from './team-catalog.ts'

type WorldRef = Sc2WorldHost<Actor>

const MOVE_ARRIVE_RADIUS = 9
const CROWD_ARRIVAL_SLACK = 54

function clampCoord(n: number, max: number): number {
  return Math.max(16, Math.min(n, max - 16))
}

function sepRadiusWorld(e: Actor): number {
  if (e.sc2Data) {
    const u = SC2_GAMEDATA.units[e.sc2Data.unitId]
    if (u) return gridToWorld(u.separationRadius)
  }
  return D[e.kind].r * 0.93
}

function pushPriorityOf(e: Actor): number {
  if (e.sc2Data) {
    const u = SC2_GAMEDATA.units[e.sc2Data.unitId]
    if (u) return u.pushPriority
  }
  return 10
}

function isPinnedStance(e: Actor): boolean {
  if (!e.mobile || e.order?.action === 'hold') return true
  if (!e.moving && (e.order?.action === 'harvest' || e.order?.action === 'build' || e.order?.action === 'repair')) {
    return true
  }
  return false
}

export class Sc2Physics {
  private readonly world: WorldRef
  private readonly teamCatalogs: readonly [Sc2TeamCatalog, Sc2TeamCatalog]

  constructor(world: WorldRef, teamCatalogs: readonly [Sc2TeamCatalog, Sc2TeamCatalog]) {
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
  assignGroupDestinations(group: readonly Actor[], target: Pos): Pos[] {
    if (group.length <= 1) return [copyPos(target)]
    const {width, height} = mapSize(this.world.map)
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
    const avgDiameter = (sumSep / group.length) * 2 * 1.06

    let maxSpread = 0
    for (const e of group) {
      const d = Math.hypot(e.x - cx, e.y - cy)
      if (d > maxSpread) maxSpread = d
    }

    const clickDist = Math.hypot(target.x - cx, target.y - cy)
    const compactRadius = Math.sqrt(group.length) * avgDiameter * 0.58

    // Cohesive parallel translation when kiting / marching further than cluster radius
    if (clickDist > Math.max(76, compactRadius * 1.15)) {
      const compress = maxSpread > compactRadius * 1.25 ? (compactRadius * 1.25) / maxSpread : 1
      return group.map(e => {
        const px = clampCoord(target.x + (e.x - cx) * compress, width)
        const py = clampCoord(target.y + (e.y - cy) * compress, height)
        const p = {x: px, y: py}
        if (this.world.map !== 'training' && !this.world.nav.clear(p, p)) {
          this.world.nav.constrain(p)
        }
        return p
      })
    }

    // Convergent hex-ring packing when clicking close to gather the ball
    const slots: Pos[] = []
    for (let ring = 0; slots.length < group.length && ring < 24; ring++) {
      const count = ring === 0 ? 1 : ring * 6
      const rad = ring * avgDiameter
      for (let j = 0; j < count && slots.length < group.length; j++) {
        const ang = (j * 2 * Math.PI) / count + (ring % 2) * 0.26
        const cand = {
          x: clampCoord(target.x + rad * Math.cos(ang), width),
          y: clampCoord(target.y + rad * Math.sin(ang), height),
        }
        if (this.world.nav.obstacles.some(b => (cand.x - b.x) ** 2 + (cand.y - b.y) ** 2 < (b.r + 16) ** 2)) {
          continue
        }
        if (this.world.map !== 'training' && !this.world.nav.clear(cand, cand)) continue
        slots.push(cand)
      }
    }
    while (slots.length < group.length) {
      const fallback = {x: clampCoord(target.x, width), y: clampCoord(target.y, height)}
      if (this.world.map !== 'training') this.world.nav.constrain(fallback)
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

  /** Effective world speed (world units / real-sec) from CUnit.Speed + upgrades + active CBehaviorBuffs + Zerg Creep / Zealot Charge. */
  effectiveMaxWorldSpeed(e: Actor): number {
    const state = e.sc2Data
    if (!state) return D[e.kind].speed
    const unit = SC2_GAMEDATA.units[state.unitId]
    if (!unit) return D[e.kind].speed
    const baseSpeed = (e.team === 0 || e.team === 1)
      ? this.teamCatalogs[e.team].unitSpeed(unit.id)
      : unit.speed
    let gameSpeed = Math.max(0, baseSpeed * state.moveSpeedMultiplier + state.moveSpeedBonus)
    // Uprooted Spine / Spore Crawlers walk at CUnit.Speed = 1.0 (2.5x on Zerg creep)
    if (e.uprooted && (e.kind === 'sc2_spine_crawler' || e.kind === 'sc2_spore_crawler')) {
      gameSpeed = this.world.creep.hasCreepAt(e.x, e.y) ? 2.5 : 1.0
    } else if (!e.flying && unit.speedMultiplierCreep > 1 && isOnSc2Creep(e, this.world.actors, this.world.creep)) {
      // Zerg ground units receive their compiled CUnit.SpeedMultiplierCreep on creep (e.g. 1.3x / 2.67x Queen)
      gameSpeed *= unit.speedMultiplierCreep
    }
    // Protoss Zealot Charge sprint when closing on an enemy with Charge researched
    if (unit.id === 'Zealot' && e.focus !== undefined && (e.team === 0 || e.team === 1)) {
      if (e.spellAnim === 'Charge' && e.spellTicks > 0) {
        gameSpeed = Math.max(gameSpeed * 2.1, 4.725)
      } else if (
        this.teamCatalogs[e.team].hasXmlUpgrade('Charge') &&
        (e.abilityCds.get('charge') ?? 0) <= 0
      ) {
        const foe = this.world.find(e.focus)
        if (foe && !foe.flying) {
          const d = distance(e, foe)
          if (d >= 26 && d <= gridToWorld(4.5)) {
            e.spellAnim = 'Charge'
            e.spellTicks = Math.round(1.6 * HZ)
            e.abilityCds.set('charge', 7 * HZ)
            gameSpeed = Math.max(gameSpeed * 2.1, 4.725)
          }
        }
      }
    }
    if (e.prismaticTicks > 0) gameSpeed *= 0.75
    const externalSlow = e.slowTicks > 0 ? 0.5 : 1
    return gameSpeedToWorld(gameSpeed) * externalSlow
  }

  /** Step a data-driven unit toward destination `p` within `reach` using CUnit kinematics. */
  stepMoveTo(e: Actor, p: Pos, reach = MOVE_ARRIVE_RADIUS): boolean {
    const state = e.sc2Data
    if (!state) return false
    const unit: Sc2UnitData | undefined = SC2_GAMEDATA.units[state.unitId]
    if (!unit || e.burrowed) return distance(e, p) <= reach + 4

    const maxSpeed = this.effectiveMaxWorldSpeed(e)
    if (maxSpeed <= 0) {
      state.currentSpeed = 0
      return distance(e, p) <= reach + 4
    }

    if (e.flying || unit.plane === 'air') {
      return this.stepAirMove(e, unit, p, reach, maxSpeed)
    }

    // Reaper CBehaviorJump ('ReaperJump'): vault directly up/down relief cliffs when path crosses a cliff ledge!
    if (unit.cliffJump && hasRelief(this.world.map) && this.tryStepCliffJump(e, unit, p, maxSpeed)) {
      return distance(e, p) <= reach + 4
    }

    const nav = this.world.nav
    const route = e.route
    const d = distance(e, p)
    if (d <= reach + 1) {
      route.reset()
      this.decelerateOnStop(state, unit)
      state.settleTicks = Math.max(state.settleTicks, 10)
      return true
    }

    const blockers = this.hardObstaclesFor(e, unit)
    if (
      !route.goal ||
      distance(route.goal, p) > 18 ||
      nav.version !== route.revision ||
      !route.path.length ||
      route.stuck > 16 ||
      !clearOf(e, route.path[0], blockers)
    ) {
      const goal = this.approachPoint(e, p, reach, blockers)
      const crowded = reach === MOVE_ARRIVE_RADIUS && blockers.some(q => distance(q, p) <= q.r + CROWD_ARRIVAL_SLACK)
      route.path = nav.route(e, goal, blockers, crowded ? CROWD_ARRIVAL_SLACK : 0)
      route.revision = nav.version
      route.goal = copyPos(p)
      if (route.stuck > 16) route.stuck = 0
    }

    if (!route.path.length) {
      this.decelerateOnStop(state, unit)
      return false
    }

    if (route.path.length > 1 && distance(route.path[0], e) < 28 && nav.clear(e, route.path[1], blockers)) {
      route.path.shift()
    }

    const pt = route.path[0]
    const delta = distance(pt, e)
    if ((this.world.tick + e.id) % 12 === 0) {
      if (route.waypoint && distance(route.waypoint, pt) < 1 && delta > route.remaining - 3) {
        if (reach === MOVE_ARRIVE_RADIUS && d < 64) {
          route.reset()
          this.decelerateOnStop(state, unit)
          state.settleTicks = Math.max(state.settleTicks, 10)
          return true
        }
        route.stuck = 18
      }
      route.waypoint = pt
      route.remaining = delta
    }

    let remAngle = 0
    if (delta > 0.1) {
      const desiredYaw = Math.atan2(pt.y - e.y, pt.x - e.x)
      remAngle = this.turnToward(e, desiredYaw, false)
    }

    // Linear acceleration ramp from CUnit.Acceleration
    const accelWorld = gameAccelToWorld(unit.acceleration)
    state.currentSpeed = Math.min(maxSpeed, state.currentSpeed + accelWorld * DT_REAL)
    // Low-acceleration vehicles bank/slow slightly during sharp turns; high-accel infantry pivot at full speed
    const turnScale = unit.acceleration >= 400 || remAngle < 0.85
      ? 1
      : Math.max(0.35, Math.cos(remAngle * 0.65))
    const step = state.currentSpeed * turnScale * DT_REAL

    const ratio = Math.min(1, step / Math.max(0.001, delta))
    const prev = copyPos(e)
    e.x += (pt.x - e.x) * ratio
    e.y += (pt.y - e.y) * ratio
    nav.constrain(e)

    if (delta <= step + 0.1) route.path.shift()
    e.moving = distance(prev, e) > 0.05
    if (e.moving) {
      state.settleTicks = 10
      if (route.stuck < 18) route.stuck = 0
    } else {
      route.stuck++
    }

    if (route.path.length) return false
    if (distance(e, p) < reach + 4) {
      this.decelerateOnStop(state, unit)
      return true
    }
    if (reach !== MOVE_ARRIVE_RADIUS || distance(e, pt) >= 6) return false
    if (d < 74) {
      this.decelerateOnStop(state, unit)
      return true
    }
    return blockers.some(q => distance(q, p) + MOVE_ARRIVE_RADIUS < q.r) && nav.clear(e, e, blockers)
  }

  /** Execute SC2 SeparationRadius + PushPriority soft crowd pushing and concave firing-arc fan-out. */
  stepCrowdSeparation(): void {
    const units = this.world.actors.filter(
      e => e.hp > 0 && e.mobile && !e.flying && e.garrisonId === undefined && !e.burrowed,
    )
    if (units.length <= 1) {
      for (const u of units) if (u.sc2Data && !u.moving && u.sc2Data.settleTicks > 0) u.sc2Data.settleTicks--
      return
    }

    const hasAnyDataDriven = units.some(u => !!u.sc2Data)
    if (!hasAnyDataDriven) return

    for (let pass = 0; pass < 3; pass++) {
      let anyContact = false
      for (let i = 0; i < units.length; i++) {
        const a = units[i]
        const aActive = a.moving || (a.sc2Data ? a.sc2Data.settleTicks > 0 : false)
        for (let j = 0; j < i; j++) {
          const b = units[j]
          const bActive = b.moving || (b.sc2Data ? b.sc2Data.settleTicks > 0 : false)
          if (!aActive && !bActive) continue
          // Only apply soft SC2 push solver when at least one participant is data-driven
          if (!a.sc2Data && !b.sc2Data) continue

          const ra = sepRadiusWorld(a)
          const rb = sepRadiusWorld(b)
          const minDist = (ra + rb) * (a.team === b.team ? 0.98 : 1.03)
          const dx = a.x - b.x
          const dy = a.y - b.y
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
            nx = Math.cos(seedAng)
            ny = Math.sin(seedAng)
          }

          const [wa, wb] = this.pushWeights(a, b)
          if (wa === 0 && wb === 0) continue

          // Capped, critically damped overlap impulse per sub-pass -> zero jitter in choke points
          const overlap = Math.min(minDist - d, 5.2) * 0.46
          let ax = nx * overlap * wa
          let ay = ny * overlap * wa
          let bx = -nx * overlap * wb
          let by = -ny * overlap * wb

          // Concave firing-arc wrap: when a rear attacker bumps into a front teammate already engaging,
          // add a gentle tangential slide around the front rank so squads naturally form a crescent arc.
          if (a.team === b.team && (a.focus !== undefined || b.focus !== undefined)) {
            const mover = a.moving && !b.moving ? a : b.moving && !a.moving ? b : undefined
            const anchor = mover === a ? b : mover === b ? a : undefined
            const focusId = mover?.focus ?? anchor?.focus
            const foe = focusId !== undefined ? this.world.find(focusId) : undefined
            if (mover && anchor && foe) {
              const tx = foe.x - anchor.x
              const ty = foe.y - anchor.y
              const td = Math.hypot(tx, ty)
              if (td > 1) {
                // Perpendicular tangent to the enemy line of fire
                const px = -ty / td
                const py = tx / td
                const relX = mover.x - anchor.x
                const relY = mover.y - anchor.y
                const sideDot = relX * px + relY * py
                const sign = Math.abs(sideDot) > 0.5 ? (sideDot > 0 ? 1 : -1) : (mover.id % 2 === 0 ? 1 : -1)
                const slide = overlap * 0.38 * sign
                if (mover === a) {
                  ax += px * slide
                  ay += py * slide
                } else {
                  bx += px * slide
                  by += py * slide
                }
              }
            }
          }

          if (wa > 0) {
            a.x += ax
            a.y += ay
            if (a.sc2Data && !a.moving) a.sc2Data.settleTicks = Math.max(a.sc2Data.settleTicks, 5)
          }
          if (wb > 0) {
            b.x += bx
            b.y += by
            if (b.sc2Data && !b.moving) b.sc2Data.settleTicks = Math.max(b.sc2Data.settleTicks, 5)
          }
        }
      }
      if (!anyContact) break
      for (const u of units) {
        if (u.moving || (u.sc2Data && u.sc2Data.settleTicks > 0)) {
          this.world.nav.constrain(u)
        }
      }
    }

    for (const u of units) {
      if (u.sc2Data && !u.moving && u.sc2Data.settleTicks > 0) {
        u.sc2Data.settleTicks--
      }
    }
  }

  private pushWeights(a: Actor, b: Actor): [number, number] {
    const aPinned = isPinnedStance(a) || (a.sc2Data?.weapons.some(w => w.phase === 'preswing') ?? false)
    const bPinned = isPinnedStance(b) || (b.sc2Data?.weapons.some(w => w.phase === 'preswing') ?? false)

    // Enemy collisions never push stationary/holding enemies backward
    if (a.team !== b.team) {
      if (!a.moving && !b.moving) return [0, 0]
      if (a.moving && !b.moving) return [1, 0]
      if (!a.moving && b.moving) return [0, 1]
      return [0.5, 0.5]
    }

    if (aPinned && bPinned) return [0, 0]
    if (aPinned) return [0, 1]
    if (bPinned) return [1, 0]

    const pa = pushPriorityOf(a)
    const pb = pushPriorityOf(b)
    if (pa > pb) return [0.18, 0.82]
    if (pb > pa) return [0.82, 0.18]

    // Equal PushPriority friendly teammates: moving soldier nudges idle teammate aside!
    if (a.moving && !b.moving) return [0.28, 0.72]
    if (!a.moving && b.moving) return [0.72, 0.28]
    return [0.5, 0.5]
  }

  /** Only pinned teammates (Hold Position / actively harvesting) and visible stationary enemies
   *  block A* pathing; yieldable friendly soldiers are pushed smoothly by stepCrowdSeparation(). */
  private hardObstaclesFor(e: Actor, unit: Sc2UnitData): Disk[] {
    const myRadius = gridToWorld(unit.separationRadius)
    const myPrio = unit.pushPriority
    const disks: Disk[] = []
    for (const other of this.world.actors) {
      if (other === e || !other.mobile || other.hp <= 0 || other.flying || other.garrisonId !== undefined) continue
      if (other.team === e.team) {
        const otherYields = !isPinnedStance(other) && pushPriorityOf(other) <= myPrio
        if (otherYields) continue
      } else {
        if (other.moving) continue
        if (distance(e, other) > gridToWorld(unit.sight)) continue
      }
      disks.push({x: other.x, y: other.y, r: myRadius + sepRadiusWorld(other)})
    }
    return disks
  }

  private approachPoint(e: Actor, p: Pos, reach: number, blockers: Disk[]): Pos {
    const d = distance(e, p)
    if (d <= 0.001) return copyPos(p)
    const ratio = (d - reach + 2) / d
    const goal = {x: e.x + (p.x - e.x) * ratio, y: e.y + (p.y - e.y) * ratio}
    if (reach === MOVE_ARRIVE_RADIUS || this.world.nav.clear(goal, goal, blockers)) return goal
    const dir = Math.atan2(e.y - p.y, e.x - p.x)
    for (let k = 1; k <= 24; k++) {
      const a = dir + Math.ceil(k / 2) * (k % 2 ? 1 : -1) * (Math.PI / 12)
      const q = {x: p.x + (reach - 2) * Math.cos(a), y: p.y + (reach - 2) * Math.sin(a)}
      if (this.world.nav.clear(q, q, blockers)) return q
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
    if (d > 0.1) this.turnToward(e, Math.atan2(p.y - e.y, p.x - e.x), false)
    const accelWorld = gameAccelToWorld(unit.acceleration)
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

  /** Reaper cliff jump across relief elevation transitions on Storm Ridge / Local maps. */
  private tryStepCliffJump(e: Actor, unit: Sc2UnitData, goal: Pos, maxSpeed: number): boolean {
    const state = e.sc2Data!
    if (!hasRelief(this.world.map)) return false
    const reg = stormRegion(this.world.map)
    const distToGoal = distance(e, goal)
    if (distToGoal < 12) return false
    const yaw = Math.atan2(goal.y - e.y, goal.x - e.x)
    const probeNear = {x: e.x + Math.cos(yaw) * 24, y: e.y + Math.sin(yaw) * 24}
    // Only engage cliff vault when normal ground walkability ahead is blocked by a cliff wall
    if (reg.walkable(probeNear, 12) && state.cliffJumpTicks <= 0) return false

    if (state.cliffJumpTicks <= 0) {
      const hHere = reg.heightAt(e.x, e.y)
      let foundLanding = false
      for (const span of [56, 80, 104, 128]) {
        if (span > distToGoal + 32) break
        const land = {x: e.x + Math.cos(yaw) * span, y: e.y + Math.sin(yaw) * span}
        const hLand = reg.heightAt(land.x, land.y)
        if (Math.abs(hLand - hHere) >= 18 && reg.walkable(land, 12)) {
          const blockedByBuilding = this.world.actors.some(
            b => b.hp > 0 && !b.mobile && distance(b, land) < D[b.kind].r + 16,
          )
          if (!blockedByBuilding) {
            foundLanding = true
            break
          }
        }
      }
      if (!foundLanding) return false
      state.cliffJumpTicks = 10
      e.route.reset()
    }

    state.cliffJumpTicks--
    this.turnToward(e, yaw, false)
    state.currentSpeed = maxSpeed * 1.15
    const step = Math.min(distToGoal, state.currentSpeed * DT_REAL)
    const {width, height} = mapSize(this.world.map)
    const nx = clampCoord(e.x + Math.cos(yaw) * step, width)
    const ny = clampCoord(e.y + Math.sin(yaw) * step, height)
    const hitBuilding = this.world.actors.some(
      b => b.hp > 0 && !b.mobile && Math.hypot(b.x - nx, b.y - ny) < D[b.kind].r + gridToWorld(unit.radius),
    )
    if (hitBuilding) {
      state.cliffJumpTicks = 0
      return false
    }
    e.x = nx
    e.y = ny
    e.moving = true
    if (state.cliffJumpTicks === 0 && !reg.walkable(e, 10)) {
      this.world.nav.constrain(e)
    }
    return true
  }
}
