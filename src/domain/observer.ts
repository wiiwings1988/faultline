import type { Actor } from './actor.ts'
import type { Entity, Frame } from './shared.ts'
import { point, type World } from './world.ts'

/** Snapshot projection is the visibility and ownership boundary. Returned objects are detached. */
export class Observer {
  private describe(e: Actor, team: number): Entity {
    const {id, kind, hp, angle, moving, build} = e
    const view: Entity = {
      id, kind, hp: Math.ceil(hp), angle, moving, cargo:e.harvester?.cargo, build, team:e.team, ...point(e), firing:e.flash > 0
    }
    if (e.firebat) {
      view.firebat = e.firebat.snapshot()
      view.firing = e.firebat.firing
    }
    if (e.team === team) {
      if (!e.started) view.started = false
      view.order = e.order?.action || 'idle'
      view.target = e.focus ?? e.order?.target
      if (!e.mobile) {
        view.progress = e.factory?.progress ?? 0
        view.queue = e.factory?.jobs.slice() ?? []
        if (e.factory?.rally) view.rally = point(e.factory.rally)
      }
    }
    return view
  }

  frame(world: World, team: number): Frame {
    const entities: Entity[] = []
    for (const e of world.actors) {
      if (e.hp <= 0 || (e.team !== team && e.team !== 2 && !world.sees(team, e))) continue
      entities.push(this.describe(e, team))
    }
    const fx = world.events.filter(f => (f.team === team || world.sees(team, f)) &&
      (f.tx === undefined || world.sees(team, {x:f.tx, y:f.ty!})))
    const note = world.note
    world.events.length = 0
    world.note = undefined
    return {
      ...(world.map!=='training'?{map:world.map}:{}),
      tick:world.tick, entities, money:world.money[team], ...world.population(team),
      winner:world.winner, fx, note, kills:world.kills[team]
    }
  }
}
