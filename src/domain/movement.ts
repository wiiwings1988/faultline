import { D, HZ, type Kind, type Pos } from './shared.ts'
import { clearOf, distance, type Disk } from './path.ts'
import { point, type World } from './world.ts'
import type { Actor } from './actor.ts'

const MOVE_RADIUS = 10
const ARRIVAL_SLACK = 64 // One grid square, for congested formation destinations only.
const spacing = (a:Pick<Actor,'kind'|'team'>,b:Actor) => (D[a.kind].r + D[b.kind].r) * (a.team === b.team ? .93 : 1)
export const clamp = (n: number, max: number) => Math.max(16, Math.min(n, max - 16))

export class Movement {
  private readonly world: World
  constructor(world: World) { this.world = world }

  // Reserve a nearby traversable point if a requested slot is occupied.
  slot(x: number, y: number, assigned: Pos[] = [], occupied: Disk[] = []): Pos {
    for (let ring = 0; ring < 36; ring++) {
      const count = ring * 7 || 1
      for (let j = 0; j < count; j++) {
        const a = j * 2 * Math.PI / count
        const p = {x:x + ring * 17 * Math.cos(a), y:y + ring * 17 * Math.sin(a)}
        if (p.x < 16 || p.y < 16 || p.x > this.world.nav.width - 16 || p.y > this.world.nav.height - 16) continue
        if (this.world.nav.obstacles.some(b => (p.x-b.x)**2 + (p.y-b.y)**2 < (b.r+20)**2)) continue
        if (this.world.map !== 'training' && !this.world.nav.clear(p,p)) continue
        if (assigned.some(q => (p.x-q.x)**2 + (p.y-q.y)**2 < 34**2)) continue
        if (!clearOf(p,p,occupied)) continue
        return p
      }
    }
    if(this.world.map!=='training'){const p={x,y};this.world.nav.constrain(p);return p}
    return {x,y}
  }

  /** New units have no movement step on their birth tick. Reserve a clear
   * position before insertion, even when the rally point is the factory exit. */
  spawn(kind: Kind, team: number, p: Pos): Pos {
    this.world.nav.constrain(p)
    const occupied = this.world.actors.filter(e=>e.mobile && e.hp>0)
      .map(e=>({x:e.x,y:e.y,r:spacing({kind,team},e)}))
    return clearOf(p,p,occupied) ? p : this.slot(p.x,p.y,[],occupied)
  }

  /** Give the trailing units the near slots. Otherwise the front rank stops
   * across the entrance before the rear can pass. Keep Q lanes parallel. */
  formation(group: Actor[], p: Pos): Pos[] {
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
    if (this.go(e, {x:order.x, y:order.y}, MOVE_RADIUS, speedFactor)) e.finish()
  }

  /** Only stationary bodies occupy the route. A new move order releases a
   * formation immediately, even before its last member has taken a step. */
  private standing(e: Actor): Disk[] {
    const disks: Disk[] = []
    for (const other of this.world.actors) {
      if (other === e || !other.mobile || other.hp <= 0) continue
      const action = other.order?.action
      const working = !other.moving && (other.focus !== undefined || action === 'harvest')
      if (action && action !== 'hold' && !working) continue
      if (other.team !== e.team && distance(e,other) > D[e.kind].sight) continue
      disks.push({x:other.x, y:other.y, r:spacing(e,other)})
    }
    return disks
  }

  /** Pick an open approach to a mine, worksite or attack target. */
  private approach(e: Actor, p: Pos, reach: number, occupied: Disk[]): Pos {
    const d = distance(e,p)
    const ratio = (d - reach + 2) / d
    const goal = {x:e.x + (p.x-e.x)*ratio, y:e.y + (p.y-e.y)*ratio}
    if (reach === MOVE_RADIUS || this.world.nav.clear(goal,goal,occupied)) return goal
    const direction = Math.atan2(e.y-p.y,e.x-p.x)
    for (let k=1;k<=24;k++) {
      const a = direction + Math.ceil(k/2)*(k%2?1:-1)*Math.PI/12
      const q = {x:p.x + (reach-2)*Math.cos(a),y:p.y + (reach-2)*Math.sin(a)}
      if (this.world.nav.clear(q,q,occupied)) return q
    }
    return goal
  }

  go(e: Actor, p: Pos, reach: number, speedFactor = 1): boolean {
    const nav = this.world.nav, route = e.route
    const d = distance(e, p)
    if (d <= reach+1) { route.path = []; route.goal = undefined; return true }
    const occupied = this.standing(e)
    if (!route.goal || distance(route.goal,p) > 18 || nav.version !== route.revision ||
        !route.path.length || route.stuck > 18 || !clearOf(e,route.path[0],occupied)) {
      const goal = this.approach(e,p,reach,occupied)
      const crowded = reach === MOVE_RADIUS && occupied.some(q => distance(q,p) <= q.r + ARRIVAL_SLACK)
      route.path = nav.route(e,goal,occupied,crowded ? ARRIVAL_SLACK : 0)
      route.revision = nav.version
      route.goal = point(p)
      if (route.stuck > 18) route.stuck = 0
    }
    if (!route.path.length) return false
    const step = D[e.kind].speed * speedFactor / HZ
    // Passing a waypoint under crowd pressure is valid if the next segment is clear.
    if (route.path.length > 1 && distance(route.path[0],e) < 32 && nav.clear(e,route.path[1],occupied)) route.path.shift()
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
    if (delta > .1) e.angle = Math.atan2(pt.y-e.y,pt.x-e.x)
    e.x += (pt.x-e.x)*ratio
    e.y += (pt.y-e.y)*ratio
    nav.constrain(e)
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
    return occupied.some(q => distance(q,p)+MOVE_RADIUS < q.r) && nav.clear(e,e,occupied)
  }

  separate(): void {
    const units = this.world.actors.filter(e => e.mobile)
    // Crowds can squeeze a moving unit between two neighbours and a wall.
    // Split corrections between walkers, but never translate a stationary unit.
    for (let pass=0; pass<3; pass++) {
      let contact = false
      for (let i=0;i<units.length;i++) {
        const a=units[i]
        for (let j=0;j<i;j++) {
          const b=units[j]
          if (!a.moving && !b.moving) continue
          const dx = a.x-b.x, dy = a.y-b.y, dd = dx*dx+dy*dy
          const limit = spacing(a,b)
          if (dd >= limit*limit) continue
          contact = true
          const d = Math.sqrt(dd)
          const strength = (limit-d) / (a.moving && b.moving ? 2 : 1)
          const x = (dd ? dx/d : 1) * strength, y = (dd ? dy/d : 0) * strength
          if (a.moving) { a.x += x; a.y += y }
          if (b.moving) { b.x -= x; b.y -= y }
        }
      }
      if (!contact) break
      for (const a of units) if (a.moving) this.world.nav.constrain(a)
    }
  }
}
