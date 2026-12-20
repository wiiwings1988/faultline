import { HZ, homes, mapLayout, military, siteAllowed, type Command, type Kind, type Pos } from './shared.ts'
import { distance } from './path.ts'
import { point, type World } from './world.ts'
import type { Actor } from './actor.ts'
import type { Orders } from './orders.ts'

/** A computer player can only issue the same commands as a human player. */
export class Opponent {
  private nextWave = 75
  private waves = 0
  private nextTrain = 9
  private built = 0
  private scoutIndex = 0
  private startTick = 0
  private started = false
  private lastKnown: Pos = point(homes[0])

  constructor(initiallyActive = true) {
    this.started = initiallyActive
  }

  activateAt(nowTick: number): void {
    if (!this.started) {
      this.started = true
      this.startTick = nowTick
    }
  }

  think(world: World, orders: Orders): void {
    if (!this.started) this.activateAt(world.tick)
    const layout=mapLayout(world.map)
    if(world.map!=='training'&&(world.tick-this.startTick)<=HZ)this.lastKnown=point(layout.homes[0])
    const t = Math.max(0, (world.tick - this.startTick) / HZ)
    const own = world.actors.filter(e => e.team === 1 && e.hp > 0)
    const workers = own.filter(e => e.kind === 'worker')
    const hq = own.find(e => e.kind === 'hq' && e.ready)
    const bay = own.find(e => e.kind === 'bay' && e.ready)
    const relay = own.filter(e => e.kind === 'relay')
    const force = own.filter(military)
    const {pop,cap} = world.population(1)
    const issue = (c: Command) => orders.issue(c,1)
    const train = (e: Actor, kind: Kind) => issue({ids:[e.id], action:'train', kind})
    const builder = workers.find(e => e.order?.action !== 'build')
    if (hq && !hq.factory?.jobs.length && workers.length < 7) train(hq,'worker')
    if (builder) {
      const build = (kind: Kind, x: number, y: number) => issue({ids:[builder.id], action:'build', kind,x,y})
      if (!own.some(e => e.kind === 'bay')) build('bay',layout.bays[1].x,layout.bays[1].y)
      else if ((t >= 20 && !relay.length) || (pop >= cap-3 && relay.every(e => e.ready))) {
        const site = layout.relaySpots.find(p => siteAllowed('relay',p,world.actors,1,world.map))
        if (site) build('relay',site.x,site.y)
      } else if (t >= 65 && !own.some(e => e.kind === 'turret')) build('turret',layout.turret.x,layout.turret.y)
    }
    if (bay && t >= this.nextTrain && force.length < 25 && !bay.factory?.jobs.length) {
      const kind = relay.some(e => e.ready) && this.built % 3 !== 0 ? 'ranger' : 'striker'
      train(bay,kind)
      if (bay.factory?.jobs.length) {
        this.built++
        this.nextTrain = t + (t < 100 ? 11 : t < 185 ? 9 : 7)
      }
    }
    const found = world.actors.find(e => e.team === 0 && e.kind === 'hq' && world.sees(1,e))
    if (found) this.lastKnown = point(found)
    else if (world.sees(1,this.lastKnown)) {
      const patrol = layout.patrol
      this.lastKnown = patrol[this.scoutIndex++ % patrol.length]
      this.nextWave = Math.min(this.nextWave,t+3)
    }
    if (t < this.nextWave) return
    const troops = force.filter(e => !e.order || e.order.action === 'hold')
      .sort((a,b) => distance(a,layout.homes[0]) - distance(b,layout.homes[0]))
      .slice(0,3+this.waves*2)
    if (troops.length) {
      issue({action:'advance', ids:troops.map(e => e.id), ...this.lastKnown})
      this.waves++
      this.nextWave = t + Math.max(38,65-this.waves*4)
    }
  }
}
