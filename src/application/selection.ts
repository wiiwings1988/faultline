import {D, military, type Entity} from '../domain/shared.ts'

export class Selection {
  private ids = new Set<number>()
  readonly groups = new Map<string,number[]>()

  current(entities:Entity[]) { return entities.filter(e=>this.ids.has(e.id)) }
  includes(e:Entity) { return this.ids.has(e.id) }

  choose(items:Entity[], entities:Entity[], append=false) {
    const prev = this.current(entities)[0]
    const compatible = prev && prev.team===0 && items.every(e=>e.team===0 && D[e.kind].building===D[prev.kind].building)
    if (!append || !compatible) this.ids.clear()
    for (const item of items) {
      if (items.length===1 && this.ids.has(item.id)) this.ids.delete(item.id)
      else this.ids.add(item.id)
    }
  }

  box(items:Entity[], entities:Entity[], append:boolean, includeWorkers:boolean) {
    const units = items.filter(e=>e.team===0 && !D[e.kind].building)
    this.choose(!includeWorkers && units.some(military)?units.filter(military):units,entities,append)
  }

  save(key:string, entities:Entity[]) {
    this.groups.set(key, this.current(entities).filter(e=>e.team===0).map(e=>e.id))
  }

  group(key:string, entities:Entity[]) {
    const ids = this.groups.get(key)
    return entities.filter(e=>e.team===0 && ids?.includes(e.id))
  }

  prune(entities:Entity[]) {
    const alive = new Set(entities.map(e=>e.id))
    for (const id of this.ids) if (!alive.has(id)) this.ids.delete(id)
    for (const [key,ids] of this.groups) {
      if (!ids.every(id=>alive.has(id))) this.groups.set(key,ids.filter(id=>alive.has(id)))
    }
  }
}
