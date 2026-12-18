import {D, military, type Entity} from '../domain/shared.ts'
import {sc2DataUnitForKind} from '../units/sc2-gamedata.generated.ts'

function subgroupPriorityOf(e: Entity): number {
  const dataUnit = sc2DataUnitForKind(e.kind)
  if (dataUnit) return dataUnit.subgroupPriority
  if (e.kind === 'firebat') return 82
  if (e.kind === 'sc2_ghost' || e.kind === 'sc2_raven') return 89
  if (military(e)) return 60
  if (!D[e.kind].building) return 12
  return 5
}

export class Selection {
  private ids = new Set<number>()
  readonly groups = new Map<string,number[]>()

  current(entities:Entity[]) {
    const out = entities.filter(e=>this.ids.has(e.id))
    if (out.length > 1 && out.some(e => e.kind.startsWith('sc2_'))) {
      out.sort((a, b) => subgroupPriorityOf(b) - subgroupPriorityOf(a))
    }
    return out
  }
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
