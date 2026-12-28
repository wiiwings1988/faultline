import { detAtan2, detCos, detSin } from '../units/det-math.ts'
import { D, HZ, movingRadius, mapSize, type Kind, type Pos } from './shared.ts'
import { SC2_TERRAN_STATS, isSc2Kind } from '../units/sc2-terran.ts'
import { clearOf, distance, type Disk } from './path.ts'
import {
  airSepRadiusWorld, groundUnitsCollide, isFlyingReaper, obstaclePaddingFor,
} from './sc2-data/physics.ts'
import { point, type World } from './world.ts'
import type { Actor, Order } from './actor.ts'

const MOVE_RADIUS = 10
const ARRIVAL_SLACK = 64 // One grid square, for congested formation destinations only.
const spacing = (a:Pick<Actor,'kind'|'team'> & {uprooted?:boolean},b:Actor) => (movingRadius(a) + movingRadius(b)) * (a.team === b.team ? .93 : 1)
export const clamp = (n: number, max: number) => Math.max(16, Math.min(n, max - 16))

export class Movement {
  private readonly world: World
  constructor(world: World) { this.world = world }

  // Reserve a nearby traversable point if a requested slot is occupied.
  slot(x: number, y: number, assigned: Pos[] = [], occupied: Disk[] = [], obsClear = 20): Pos {
    for (let ring = 0; ring < 36; ring++) {
      const count = ring * 7 || 1
      for (let j = 0; j < count; j++) {
        const a = j * 2 * Math.PI / count
        const p = {x:x + ring * 17 * detCos(a), y:y + ring * 17 * detSin(a)}
        if (p.x < 16 || p.y < 16 || p.x > this.world.nav.width - 16 || p.y > this.world.nav.height - 16) continue
        if (this.world.nav.obstacles.some(b => (p.x-b.x)**2 + (p.y-b.y)**2 < (b.r+obsClear)**2)) continue
        if (this.world.map !== 'training' && !this.world.nav.clear(p,p,[],Math.max(16, obsClear - 2))) continue
        if (assigned.some(q => (p.x-q.x)**2 + (p.y-q.y)**2 < 34**2)) continue
        if (!clearOf(p,p,occupied)) continue
        return p
      }
    }
    if(this.world.map!=='training'){const p={x,y};this.world.nav.constrain(p,Math.max(16, obsClear - 2));return p}
    return {x,y}
  }

  /** New units have no movement step on their birth tick. Reserve a clear
   * position before insertion, even when the rally point is the factory exit. */
  spawn(kind: Kind, team: number, p: Pos): Pos {
    const obsClear = Math.max(20, Math.min(32, Math.round(D[kind].r)))
    this.world.nav.constrain(p, Math.max(16, obsClear - 2))
    const isLarva = kind === 'sc2_larva'
    const isColossus = kind === 'sc2_colossus'
    const occupied = this.world.actors
      .filter(e => {
        if (!e.mobile || e.hp <= 0 || isFlyingReaper(e) || e.flying || e.burrowed || e.garrisonId !== undefined || e.harvester?.inEntangledMine) return false
        if (isLarva) return e.kind === 'sc2_larva'
        if (e.kind === 'sc2_larva') return false
        if (isColossus) return e.kind === 'sc2_colossus'
        if (e.kind === 'sc2_colossus') return false
        return true
      })
      .map(e=>({x:e.x,y:e.y,r:spacing({kind,team},e)}))
    return clearOf(p,p,occupied) && this.world.nav.clear(p,p,[],Math.max(16,obsClear-2))
      ? p : this.slot(p.x,p.y,[],occupied,obsClear)
  }

  /** Pick the nearest open ground slot around a building rally flag so newly trained soldiers
   *  assemble in formation without marching onto already-parked teammates. */
  rallySlot(kind: Kind, team: number, p: Pos): Pos {
    const obsClear = Math.max(20, Math.min(32, Math.round(D[kind].r)))
    const isColossus = kind === 'sc2_colossus'
    const occupied = this.world.actors
      .filter(e => {
        if (!e.mobile || e.hp <= 0 || e.flying || isFlyingReaper(e) || e.burrowed || e.garrisonId !== undefined || e.harvester?.inEntangledMine) return false
        if (e.kind === 'sc2_larva') return false
        if (isColossus) return e.kind === 'sc2_colossus'
        if (e.kind === 'sc2_colossus') return false
        return true
      })
      .map(e => ({x: e.x, y: e.y, r: spacing({kind, team}, e)}))
    return this.slot(p.x, p.y, [], occupied, obsClear)
  }

  /** Give the trailing units the near slots. Otherwise the front rank stops
   * across the entrance before the rear can pass. Keep Q lanes parallel. */
  formation(group: Actor[], p: Pos): Pos[] {
    if (group.some(isFlyingReaper)) {
      return this.world.sc2Data.physics.assignGroupDestinations(group, p, rest => this.formation(rest, p))
    }
    const slots: Pos[] = []
    const width = Math.ceil(Math.sqrt(group.length))
    const parallel = group.length > 1 && group.every(e => e.firebat?.mode === 'push')
    const cx = group.reduce((sum, e) => sum + e.x, 0) / group.length
    const cy = group.reduce((sum, e) => sum + e.y, 0) / group.length
    for (let i = 0; i < group.length; i++) {
      const row = Math.floor(i / width)
      const n = Math.min(width, group.length - row * width)
      const x = p.x + (parallel ? group[i].x - cx : (i % width - (n-1) / 2) * 39)
      const y = p.y + (parallel ? group[i].y - cy : (row - (Math.ceil(group.length/width)-1) / 2) * 36)
      slots.push(this.slot(clamp(x, this.world.nav.width), clamp(y, this.world.nav.height), slots))
    }
    if (parallel) return slots
    group.sort((a,b) => distance(b,p) - distance(a,p))
    return group.map(e => {
      slots.sort((a,b) => distance(a,e) - distance(b,e))
      return slots.shift()!
    })
  }

  moveToOrder(e: Actor, speedFactor = 1): void {
    const order = e.order
    if (!order || order.x === undefined || order.y === undefined) return
    if ((order.formation && this.settledInFormation(e, order.formation)) ||
        this.go(e, {x:order.x, y:order.y}, MOVE_RADIUS, speedFactor)) e.finish()
  }

  // Check before taking a step: separation can push the rear rank back to
  // its starting point despite the last movement step having succeeded.
  private settledInFormation(e: Actor, formation: NonNullable<Order['formation']>): boolean {
    const {route} = e
    if (!route.goal || (route.path.length && (this.world.tick + e.id) % (2 * HZ))) return false
    const previous = route.lastFormationPosition
    route.lastFormationPosition = point(e)
    if (route.path.length && (!previous || distance(previous, e) > D[e.kind].r)) return false

    // Accept an exhausted path or a stalled walker only in the arrival
    // area, on free ground next to an already settled member of this order.
    const {center, radius, members} = formation
    const range = radius + ARRIVAL_SLACK
    if (distance(e, center) > range) return false
    const pad = obstaclePaddingFor(e)
    return members.some(id => {
      const ally = this.world.find(id)
      return ally && ally !== e && !ally.order && !ally.moving && ally.team === e.team &&
        distance(e, ally) <= ARRIVAL_SLACK && distance(ally, center) <= range &&
        this.world.nav.clear(e, ally, [], pad)
    }) && this.world.nav.clear(e, e, this.standing(e), pad)
  }

  /** Only stationary bodies occupy the route. A new move order releases a
   * formation immediately, even before its last member has taken a step. */
  private standing(e: Actor): Disk[] {
    const disks: Disk[] = []
    for (const other of this.world.actors) {
      if (other === e || !other.mobile || other.hp <= 0 || other.flying || other.burrowed || other.sc2Data?.cliffJump || other.garrisonId !== undefined || other.harvester?.inEntangledMine) continue
      if (!groundUnitsCollide(e, other)) continue
      const action = other.order?.action
      const working = !other.moving && (other.focus !== undefined || other.healingTarget !== undefined || action === 'build' || action === 'repair')
      if (action && action !== 'hold' && !working && (other.moving || other.route.stuck === 0)) continue
      if (other.team !== e.team && distance(e,other) > D[e.kind].sight) continue
      disks.push({x:other.x, y:other.y, r:spacing(e,other)})
    }
    return disks
  }

  /** Pick an open approach to a mine, worksite or attack target. */
  private approach(e: Actor, p: Pos, reach: number, occupied: Disk[], pad = 16): Pos {
    const d = distance(e,p)
    const ratio = (d - reach + 2) / d
    const goal = {x:e.x + (p.x-e.x)*ratio, y:e.y + (p.y-e.y)*ratio}
    if (reach === MOVE_RADIUS || this.world.nav.clear(goal,goal,occupied,pad)) return goal
    const direction = detAtan2(e.y-p.y,e.x-p.x)
    for (let k=1;k<=24;k++) {
      const a = direction + Math.ceil(k/2)*(k%2?1:-1)*Math.PI/12
      const q = {x:p.x + (reach-2)*detCos(a),y:p.y + (reach-2)*detSin(a)}
      if (this.world.nav.clear(q,q,occupied,pad)) return q
    }
    return goal
  }

  private flyGo(e: Actor, p: Pos, reach: number, speedFactor: number): boolean {
    const d = distance(e, p)
    if (d <= reach + 1) { e.route.reset(); return true }
    const baseSpeed = D[e.kind].speed || (D[e.kind].building ? 48 : 100)
    const step = baseSpeed * speedFactor * (this.world.weather?.airFactor(e, p, d) ?? 1) / HZ
    if (d > .1) {
      e.angle = detAtan2(p.y - e.y, p.x - e.x)
      e.hullAngle = e.angle
    }
    const ratio = Math.min(1, step / Math.max(.001, d))
    e.x += (p.x - e.x) * ratio
    e.y += (p.y - e.y) * ratio
    const {width, height} = mapSize(this.world.map)
    const margin = D[e.kind].r + 16
    e.x = Math.max(margin, Math.min(width - margin, e.x))
    e.y = Math.max(margin, Math.min(height - margin, e.y))
    e.moving = true
    return distance(e, p) <= reach + 4
  }

  go(e: Actor, p: Pos, reach: number, speedFactor = 1): boolean {
    if (e.burrowed || (!e.flying && D[e.kind].speed <= 0)) return distance(e, p) <= reach + 4
    if ((e.kind === 'sc2_reaper' || e.kind === 'sc2_colossus') && e.sc2Data) {
      return this.world.sc2Data.physics.stepMoveTo(e, p, reach)
    }
    if (e.flying) {
      return this.flyGo(e, p, reach, speedFactor)
    }
    const nav = this.world.nav, route = e.route
    const obsPad = obstaclePaddingFor(e)
    const d = distance(e, p)
    if (d <= reach+1) { route.path = []; route.goal = undefined; return true }
    const occupied = this.standing(e)
    if (!route.goal || distance(route.goal,p) > 18 || nav.version !== route.revision ||
        !route.path.length || route.stuck > 18 || !clearOf(e,route.path[0],occupied)) {
      const goal = this.approach(e,p,reach,occupied,obsPad)
      const crowded = reach === MOVE_RADIUS && occupied.some(q => distance(q,p) <= q.r + ARRIVAL_SLACK)
      route.path = nav.route(e,goal,occupied,crowded ? ARRIVAL_SLACK : 0,obsPad)
      route.revision = nav.version
      route.goal = point(p)
      if (route.stuck > 18) route.stuck = 0
    }
    if (!route.path.length) return false
    // Keep the shared training path in sync with custom loadout speeds.
    const speed = (e.kind === 'sc2_marauder' || e.kind === 'sc2_ghost') && this.world.rosterFor(e.team) === 'custom'
      ? this.world.sc2Data.physics.effectiveMaxWorldSpeed(e)
      : D[e.kind].speed
    const step = speed * speedFactor * (this.world.weather?.groundFactor(e) ?? 1) / HZ
    // Passing a waypoint under crowd pressure is valid if the next segment is clear.
    if (route.path.length > 1 && distance(route.path[0],e) < 32 && nav.clear(e,route.path[1],occupied,obsPad)) route.path.shift()
    const pt = route.path[0]
    const delta = distance(pt,e)
    if ((this.world.tick + e.id) % 12 === 0) {
      if (route.waypoint && distance(route.waypoint,pt) < 1 && delta > route.remaining - 3) {
        if (reach === MOVE_RADIUS && d < 72) { route.goal = undefined; return true }
        route.stuck = 20
      }
      route.waypoint = pt
      route.remaining = delta
    }
    const ratio = Math.min(1, step / Math.max(.001,delta))
    const old = point(e)
    if (delta > .1) {
      e.angle = detAtan2(pt.y-e.y,pt.x-e.x)
      e.hullAngle = e.angle
    }
    e.x += (pt.x-e.x)*ratio
    e.y += (pt.y-e.y)*ratio
    nav.constrain(e,obsPad)
    if (delta <= step+.1) route.path.shift()
    e.moving = distance(old,e) > .05
    if (!e.moving) route.stuck++
    else if (route.stuck < 20) route.stuck = 0
    if (route.path.length) return false
    if (distance(e,p) < reach+4) return true
    if (reach !== MOVE_RADIUS || distance(e,pt) >= 6) return false
    if (d < 85) return true
    // A settled unit can completely cover a formation slot. Only accept the
    // reachable route endpoint when no point in the arrival disk is usable.
    return occupied.some(q => distance(q,p)+MOVE_RADIUS < q.r) && nav.clear(e,e,occupied,obsPad)
  }

  separate(): void {
    // Run SC2 SeparationRadius + PushPriority soft crowd pushing for data-driven units first
    const hard = this.world.rules === 'warcraft'
    if (!hard) this.world.sc2Data.stepCrowdSeparation()

    const units = this.world.rules === 'starcraft' ? [] : this.world.actors.filter(
      e => (hard || !e.sc2Data) && !e.sc2Data?.cliffJump && e.mobile && !e.flying && e.garrisonId === undefined && !e.burrowed && !e.harvester?.inEntangledMine,
    )
    if (!this.world.rules && units.length <= 1) return
    // Crowds can squeeze a moving unit between two neighbours and a wall.
    // Split corrections between walkers, never translate a stationary unit,
    // and never push a front walker forward along its own movement direction.
    for (let pass=0; pass<3; pass++) {
      let contact = false
      for (let i=0;i<units.length;i++) {
        const a=units[i]
        for (let j=0;j<i;j++) {
          const b=units[j]
          if (!hard && (a.sc2Data || b.sc2Data)) continue
          if (!a.moving && !b.moving) continue
          if (!groundUnitsCollide(a, b)) continue
          const dx = a.x-b.x, dy = a.y-b.y, dd = dx*dx+dy*dy
          const limit = hard ? movingRadius(a) + movingRadius(b) : spacing(a,b)
          if (dd >= limit*limit) continue
          contact = true
          const d = Math.sqrt(dd)
          const strength = (limit-d) / (a.moving && b.moving ? 2 : 1)
          let ax = (dd ? dx/d : 1) * strength, ay = (dd ? dy/d : 0) * strength
          let bx = -ax, by = -ay
          if (a.moving && b.moving) {
            const vax = detCos(a.angle), vay = detSin(a.angle)
            const vbx = detCos(b.angle), vby = detSin(b.angle)
            const dotA = ax * vax + ay * vay
            const dotB = bx * vbx + by * vby
            if (dotA > 0) { ax -= dotA * vax; ay -= dotA * vay }
            if (dotB > 0) { bx -= dotB * vbx; by -= dotB * vby }
            if (vax * vbx + vay * vby < -0.25) {
              const relPerpX = -(vay - vby), relPerpY = vax - vbx
              const existing = dx * relPerpX + dy * relPerpY
              const side = Math.abs(existing) > 1.5 ? (existing > 0 ? 1 : -1) : 1
              const slip = Math.min(limit - d, 5.5) * 0.25 * side
              ax += (-vay) * slip; ay += vax * slip
              bx += (-vby) * slip; by += vbx * slip
            }
          }
          if (a.moving) { a.x += ax; a.y += ay }
          if (b.moving) { b.x += bx; b.y += by }
        }
      }
      if (!contact) break
      for (const a of units) if (a.moving) this.world.nav.constrain(a, obstaclePaddingFor(a))
    }
    // StarCraft air-layer "magic box" rest separation: moving flyers pass freely over units
    // without pushing them; co-located idle friendly mobile flyers fan out to CUnit.SeparationRadius.
    const flyers = this.world.actors.filter(
      e => e.flying && e.hp > 0 && e.mobile && !D[e.kind].building && !e.moving && e.order?.action !== 'hold',
    )
    if (flyers.length > 1) {
      const {width, height} = mapSize(this.world.map)
      for (let i = 0; i < flyers.length; i++) {
        const a = flyers[i]
        for (let j = 0; j < i; j++) {
          const b = flyers[j]
          if (a.team !== b.team) continue
          const dx = a.x - b.x, dy = a.y - b.y, dd = dx * dx + dy * dy
          const limit = (airSepRadiusWorld(a) + airSepRadiusWorld(b)) * 0.88
          if (dd >= limit * limit) continue
          const d = Math.sqrt(dd)
          const push = Math.min(limit - d, 6.0) * 0.28
          const seedAng = ((a.id * 73 + b.id * 37) % 360) * (Math.PI / 180)
          const ux = (d > 0.01 ? dx / d : detCos(seedAng)) * push
          const uy = (d > 0.01 ? dy / d : detSin(seedAng)) * push
          a.x = Math.max(40, Math.min(width - 40, a.x + ux))
          a.y = Math.max(40, Math.min(height - 40, a.y + uy))
          b.x = Math.max(40, Math.min(width - 40, b.x - ux))
          b.y = Math.max(40, Math.min(height - 40, b.y - uy))
        }
      }
    }
  }
}
