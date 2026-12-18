import { Actor } from './actor.ts'
import { D, mapSize, hasRelief, stormRegion, mapLayout, coastalWalkable, visibleTo, type DamageKind, type Kind, type Pos, type FX, type MapId } from './shared.ts'
import { Navigation } from './path.ts'

export function point(p: Pos): Pos { return { x: p.x, y: p.y } }

/** Match-local state shared by rule components. No references to input or rendering. */
export class World {
  tick = 0
  winner: number | null = null
  readonly money = [240, 240]
  readonly kills = [0, 0]
  readonly nav:Navigation
  readonly map:MapId
  readonly events: FX[] = []
  actors: Actor[] = []
  note?: string
  private nextId = 1

  constructor(map:MapId='training'){
    this.map=map
    const {width,height}=mapSize(map)
    this.nav=new Navigation(width,height,hasRelief(map)?stormRegion(map).walkable:map==='coastal'?(p,padding)=>coastalWalkable(p,Math.max(24,padding)):undefined)
  }

  add(kind: Kind, team: number, p: Pos): Actor {
    const actor = new Actor(this.nextId++, kind, team, p)
    this.actors.push(actor)
    return actor
  }

  find(id?: number): Actor | undefined {
    return this.actors.find(e => e.id === id && e.hp > 0)
  }

  refresh(): void {
    const blockers = this.actors.filter(e => !e.mobile).map(e => ({ ...point(e), r: D[e.kind].r }))
    this.nav.reset([...mapLayout(this.map).rocks, ...blockers])
    for (const e of this.actors) if (e.mobile) this.nav.constrain(e)
  }

  sees(team: number, p: Pos): boolean {
    return visibleTo(team, p, this.actors)
  }

  population(team: number): { pop: number, cap: number } {
    let pop = 0, cap = 0
    for (const e of this.actors) {
      if (e.team !== team || e.hp <= 0) continue
      pop += D[e.kind].pop
      if (e.ready) cap += D[e.kind].cap
      if (e.factory) for (const k of e.factory.jobs) pop += D[k].pop
    }
    return { pop, cap }
  }

  emit(type: FX['type'], e: Actor, target?: Pos, cause: DamageKind = 'impact'): void {
    if (this.events.length >= 150) this.events.shift()
    const event: FX = {type, team:e.team, ...point(e)}
    if (type==='shot' && e.kind==='marine') event.shooterId=e.id
    if (type==='hit' || type==='blast') {
      event.subject = {id:e.id, kind:e.kind, angle:e.angle}
      event.cause = type==='blast' ? e.fatalCause : cause
    }
    if (target) { event.tx = target.x; event.ty = target.y }
    this.events.push(event)
  }
}
