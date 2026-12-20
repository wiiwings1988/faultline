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

/** StarCraft "Mineral Walk": workers actively gathering or returning cargo ignore unit-vs-unit collision. */
export function isMineralWalking(e: Actor): boolean {
  if (!e.harvester) return false
  const act = e.order?.action
  return act === 'harvest' || act === 'return_cargo'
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

/** True when `other` is planted on the ground (idle, holding, shooting, or working) and must be pathed around. */
function isStationaryBlocker(other: Actor): boolean {
  if (isMineralWalking(other)) return false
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
    const avgSep = sumSep / group.length
    const avgDiameter = avgSep * 2 * 1.06

    const groupIds = new Set(group.map(e => e.id))
    const outsideBlockers: Disk[] = this.world.actors
      .filter(
        o => !groupIds.has(o.id) && o.hp > 0 && o.mobile && !o.flying &&
          !o.burrowed && o.garrisonId === undefined && isStationaryBlocker(o),
      )
      .map(o => ({x: o.x, y: o.y, r: avgSep + sepRadiusWorld(o)}))

    const isSlotOpen = (cand: Pos, assigned: readonly Pos[]): boolean => {
      if (this.world.nav.obstacles.some(b => (cand.x - b.x) ** 2 + (cand.y - b.y) ** 2 < (b.r + 16) ** 2)) return false
      if (this.world.map !== 'training' && !this.world.nav.clear(cand, cand)) return false
      if (!clearOf(cand, cand, outsideBlockers)) return false
      const minSq = (avgDiameter * 0.9) ** 2
      if (assigned.some(q => (cand.x - q.x) ** 2 + (cand.y - q.y) ** 2 < minSq)) return false
      return true
    }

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
      const assigned: Pos[] = []
      return group.map(e => {
        const px = clampCoord(target.x + (e.x - cx) * compress, width)
        const py = clampCoord(target.y + (e.y - cy) * compress, height)
        let p: Pos = {x: px, y: py}
        if (!isSlotOpen(p, assigned)) {
          let found: Pos | undefined
          for (let ring = 1; ring <= 18 && !found; ring++) {
            const count = ring * 6
            const rad = ring * avgDiameter * 0.96
            for (let j = 0; j < count; j++) {
              const ang = (j * 2 * Math.PI) / count + (ring % 2) * 0.26
              const cand = {
                x: clampCoord(p.x + rad * Math.cos(ang), width),
                y: clampCoord(p.y + rad * Math.sin(ang), height),
              }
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
        const cand = {
          x: clampCoord(target.x + rad * Math.cos(ang), width),
          y: clampCoord(target.y + rad * Math.sin(ang), height),
        }
        if (!isSlotOpen(cand, slots)) continue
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
    state.preStepX = e.x
    state.preStepY = e.y
    state.stepDirX = 0
    state.stepDirY = 0
    state.settleTicks = 0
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
    const moved = distance(prev, e)
    e.moving = moved > 0.05
    if (e.moving) {
      state.stepDirX = (e.x - prev.x) / moved
      state.stepDirY = (e.y - prev.y) / moved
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

  /** Execute StarCraft non-penetration & walker separation:
   *  1. Stationary / firing / holding units (`!moving`) are 100% immovable (`weight = 0`) — never pushed along.
   *  2. Harvesting workers use Mineral Walk (`isMineralWalking`) and never collide with or push soldiers.
   *  3. Between two actively moving units, forward push along a front walker's velocity vector is clamped `<= 0`
   *     so rear or faster units brake/steer laterally around front ranks instead of pushing them forward. */
  stepCrowdSeparation(): void {
    const units = this.world.actors.filter(
      e => e.hp > 0 && e.mobile && !e.flying && e.sc2Data?.cliffJumpTicks === 0 &&
        e.garrisonId === undefined && !e.burrowed && !isMineralWalking(e),
    )
    if (units.length <= 1) return

    const hasAnyDataDriven = units.some(u => !!u.sc2Data)
    if (!hasAnyDataDriven) return

    for (let pass = 0; pass < 4; pass++) {
      let anyContact = false
      for (let i = 0; i < units.length; i++) {
        const a = units[i]
        for (let j = 0; j < i; j++) {
          const b = units[j]
          if (!a.moving && !b.moving) continue
          if (!a.sc2Data && !b.sc2Data) continue

          const ra = sepRadiusWorld(a)
          const rb = sepRadiusWorld(b)
          const minDist = (ra + rb) * (a.team === b.team ? 0.96 : 1.02)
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

          // Case A: One walker against one stationary unit -> stationary unit moves 0, walker slides out & around
          if (a.moving !== b.moving) {
            const mover = a.moving ? a : b
            const anchor = a.moving ? b : a
            const outSign = a.moving ? 1 : -1
            const pen = (minDist - d) * 0.88
            let mx = nx * outSign * pen
            let my = ny * outSign * pen

            if (mover.team === anchor.team) {
              const goalPt = mover.focus !== undefined
                ? this.world.find(mover.focus)
                : mover.route.path[0]
              if (goalPt) {
                const gx = goalPt.x - anchor.x
                const gy = goalPt.y - anchor.y
                const gd = Math.hypot(gx, gy)
                if (gd > 1) {
                  const px = -gy / gd
                  const py = gx / gd
                  const relDot = (mover.x - anchor.x) * px + (mover.y - anchor.y) * py
                  const side = Math.abs(relDot) > 0.4 ? (relDot > 0 ? 1 : -1) : (mover.id % 2 === 0 ? 1 : -1)
                  const slide = Math.min(minDist - d, 4.2) * 0.34 * side
                  mx += px * slide
                  my += py * slide
                }
              }
            }
            mover.x += mx
            mover.y += my
            continue
          }

          // Case B: Both units are actively walking -> brake rear walker & part laterally; NEVER push front walker forward
          const [wa, wb] = this.pushWeights(a, b)
          const overlap = Math.min(minDist - d, 5.0) * 0.52
          let ax = nx * overlap * wa
          let ay = ny * overlap * wa
          let bx = -nx * overlap * wb
          let by = -ny * overlap * wb

          const vax = a.sc2Data ? a.sc2Data.stepDirX : Math.cos(a.angle)
          const vay = a.sc2Data ? a.sc2Data.stepDirY : Math.sin(a.angle)
          const vbx = b.sc2Data ? b.sc2Data.stepDirX : Math.cos(b.angle)
          const vby = b.sc2Data ? b.sc2Data.stepDirY : Math.sin(b.angle)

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

          // Collinear same-direction march: peel the trailing walker laterally so columns fan into side lanes
          if (a.team === b.team && vax * vbx + vay * vby > 0.55) {
            if (rawDotA < -0.05 && rawDotB > 0.05) {
              const side = ((a.id + b.id) % 2 === 0) ? 1 : -1
              ax += (-vay) * overlap * 0.34 * side
              ay += vax * overlap * 0.34 * side
            } else if (rawDotB < -0.05 && rawDotA > 0.05) {
              const side = ((a.id + b.id) % 2 === 0) ? 1 : -1
              bx += (-vby) * overlap * 0.34 * side
              by += vbx * overlap * 0.34 * side
            }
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
          this.world.nav.constrain(u)
        }
      }
    }

    // Prevent treadmill walking-in-place when blocked by stationary units; trigger immediate A* reroute
    for (const u of units) {
      if (u.moving && u.sc2Data) {
        const net = Math.hypot(u.x - u.sc2Data.preStepX, u.y - u.sc2Data.preStepY)
        if (net < 0.25) {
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
   *  occupy pathfinding disks so moving soldiers steer cleanly around them instead of pushing them. */
  private hardObstaclesFor(e: Actor, unit: Sc2UnitData): Disk[] {
    if (isMineralWalking(e)) return []
    const myRadius = gridToWorld(unit.separationRadius)
    const sightWorld = gridToWorld(unit.sight)
    const disks: Disk[] = []
    for (const other of this.world.actors) {
      if (
        other === e || !other.mobile || other.hp <= 0 || other.flying ||
        (other.sc2Data?.cliffJumpTicks ?? 0) > 0 || other.garrisonId !== undefined || other.burrowed
      ) {
        continue
      }
      if (!isStationaryBlocker(other)) continue
      if (other.team !== e.team && distance(e, other) > sightWorld) continue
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
