import { detAtan2, detCos, detSin } from '../units/det-math.ts'
import { D, HZ, mapLayout, siteAllowed, type Kind, type Pos } from './shared.ts'
import { distance } from './path.ts'
import type { Actor } from './actor.ts'
import type { World } from './world.ts'
import type { Movement } from './movement.ts'

/** Credits, construction reservations, production and worker jobs share one ledger. */
export class Economy {
  private readonly world: World
  private readonly movement: Movement
  constructor(world: World, movement: Movement) {
    this.world = world
    this.movement = movement
  }

  enqueue(team: number, selected: Actor[], kind: Kind): string | undefined {
    if (kind === 'medic') return '医疗兵仅由自定义编制的人族兵营训练'
    const producer = kind === 'worker' ? 'hq' : 'bay'
    const e = selected.filter(u => u.ready && u.kind === producer)
      .sort((a,b) => a.factory!.jobs.length - b.factory!.jobs.length)[0]
    if (!e?.factory) return '需要已完工的生产建筑'
    if (e.factory.full) return '生产队列已满'
    if (kind === 'ranger' && !(team === 0 && this.world.cheats.freeTech) && !this.world.actors.some(u => u.team === team && u.kind === 'relay' && u.ready)) {
      return '先建造供能塔解锁游隼战车'
    }
    const {pop,cap} = this.world.population(team)
    if (!(team === 0 && this.world.cheats.ignoreSupply) && pop + D[kind].pop > cap) return '人口已满，请建造供能塔'
    if (this.world.money[team] < D[kind].cost) return '辉晶不足'
    this.world.money[team] -= D[kind].cost
    e.factory.enqueue(kind)
  }

  reserve(team: number, selected: Actor[], kind: Kind, p: Pos, append = false): string | undefined {
    const worker = selected.filter(u => u.harvester)
      .sort((a,b) => distance(a,p) - distance(b,p))[0]
    if (!worker) return '请选择采掘车'
    if (this.world.money[team] < D[kind].cost) return '辉晶不足'
    if (!siteAllowed(kind, p, this.world.actors, team, this.world.map, undefined, team === 0 && this.world.cheats.mapRevealed, this.world.visionRemnants, this.world.allyTeamsOf(team))) return '地块被占用或超出视野'
    if (append && worker.busy) return '指令队列已满'
    // Harvest repeats indefinitely. A queued construction order must supersede it.
    if (!append || worker.order?.action === 'harvest') this.interrupt(worker)
    this.world.money[team] -= D[kind].cost
    const site = this.world.add(kind, team, p)
    site.started = false
    site.hp = D[kind].hp * .2
    site.build = 0
    worker.enqueue({action:'build', target:site.id})
    this.world.refresh()
  }

  private scrap(site: Actor): void {
    this.world.money[site.team] += Math.floor(D[site.kind].cost * (1 - site.build))
    this.world.actors = this.world.actors.filter(a => a !== site)
    this.world.refresh()
  }

  /** A construction site only depends on its worker until work has started. */
  interrupt(worker: Actor): void {
    for (const order of worker.orders) {
      if (order.action !== 'build') continue
      const site = this.world.find(order.target)
      if (site && !site.started) this.scrap(site)
    }
    worker.finish(true)
  }

  // A fallen builder releases unstarted reservations before the next actor settles.
  // Keep the sites in the list through settlement for the original loss accounting.
  abandon(worker: Actor): void {
    for (const order of worker.orders) {
      if (order.action !== 'build') continue
      const site = this.world.find(order.target)
      if (!site || site.started) continue
      site.hp = 0
      this.world.money[worker.team] += D[site.kind].cost
    }
  }

  cancel(selected: Actor[]): void {
    for (const e of selected) {
      if (!e.ready) return this.scrap(e)
      const last = e.factory?.cancel()
      if (last) {
        this.world.money[e.team] += D[last].cost
        return
      }
      if (e.mobile) this.interrupt(e)
    }
  }

  construct(e: Actor): void {
    if (!e.started) return
    const s = D[e.kind]
    const mult = e.team === 0 && this.world.cheats.fastBuild ? 20 : 1
    e.build = Math.min(1, e.build + mult / (HZ*s.time))
    if (e.build > .999999) {
      e.build = 1
      this.world.emit('ready', e)
    }
    e.hp = Math.min(s.hp, e.hp + s.hp*.8 * mult / (HZ*s.time))
  }

  harvest(e: Actor, ore?: Actor): void {
    ore ??= this.world.actors.filter(m => m.kind === 'ore' && m.hp > 0)
      .sort((a,b) => distance(e,a) - distance(e,b))[0]
    if (!ore || !e.harvester) return
    e.harvester.mine = ore.id
    e.enqueue({action:'harvest', target:ore.id})
  }

  work(e: Actor): void {
    const worker = e.harvester
    if (!worker) return
    const target = this.world.find(e.order?.target)
    if (e.order?.action === 'build') {
      if (target && target.build === 0) {
        if (!this.movement.go(e,target,D[target.kind].r+25)) return
        target.started = true
      }
      e.finish()
      if (!e.orders.length) this.harvest(e,this.world.find(worker.mine))
    } else if (worker.cargo) {
      const hq = this.world.actors.filter(a => a.kind === 'hq' && a.team === e.team && a.ready)
        .sort((a,b) => distance(e,a) - distance(e,b))[0]
      if (hq && this.movement.go(e,hq,D.hq.r+24)) {
        this.world.money[e.team] += worker.unload()
        e.route.goal = undefined
      }
    } else if (!target) {
      e.finish()
      if (!e.orders.length) this.harvest(e)
    } else if (this.movement.go(e,target,D.ore.r+23)) {
      e.angle = detAtan2(target.y-e.y,target.x-e.x)
      if (worker.extract(target)) this.world.emit('mine', e, target)
    }
  }

  produce(e: Actor): void {
    const mult = e.team === 0 && this.world.cheats.fastBuild ? 20 : 1
    const kind = e.factory?.step(mult)
    if (!kind) return
    const rally = e.factory?.rally
    const map=mapLayout(this.world.map)
    const side = this.world.sideOf(e.team)
    const dest = rally ?? (e.kind === 'hq' ? (map.workerRally[side] ?? map.workerRally[0]) : (map.homes[1 - side] ?? map.homes[0]))
    const angle = detAtan2(dest.y-e.y,dest.x-e.x)
    const r = D[e.kind].r+28
    const p = this.movement.spawn(kind,e.team,{x:e.x + detCos(angle)*r, y:e.y + detSin(angle)*r})
    const unit = this.world.add(kind,e.team,p)
    unit.angle = angle
    if (kind === 'worker' && !rally) {
      const ore = this.world.actors.filter(a => a.kind === 'ore' && a.hp > 0).map(a => ({
        ore:a, score:distance(e,a) + this.world.actors.filter(w => w.harvester?.mine === a.id).length*120
      })).sort((a,b) => a.score-b.score)[0]
      if (ore) this.harvest(unit,ore.ore)
    } else {
      const ore = rally && kind === 'worker'
        ? this.world.actors.find(a => a.kind === 'ore' && distance(a,rally) < 50)
        : undefined
      if (ore) this.harvest(unit,ore)
      else {
        const q = rally ?? {x:p.x + detCos(angle)*55, y:p.y + detSin(angle)*55}
        unit.enqueue({action:'advance', ...this.movement.rallySlot(kind, e.team, q)})
      }
    }
    this.world.emit('ready', unit)
  }
}
