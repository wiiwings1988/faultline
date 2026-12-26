import {D, military, type Entity, type Kind} from '../domain/shared.ts'
import {sc2DataUnitForKind} from '../units/sc2-gamedata.generated.ts'

function subgroupPriorityOf(e: Entity): number {
  if (e.hero) return 120
  const dataUnit = sc2DataUnitForKind(e.kind)
  if (dataUnit) return dataUnit.subgroupPriority
  if (e.kind === 'firebat') return 82
  if (e.kind === 'medic') return 78
  if (e.kind === 'sc2_ghost' || e.kind === 'sc2_raven') return 89
  if (military(e)) return 60
  if (!D[e.kind].building) return 12
  return 5
}

export class Selection {
  private ids = new Set<number>()
  private subgroupKind?: Kind
  ownerTeam = 0
  readonly groups = new Map<string, number[]>()
  readonly groupSubgroups = new Map<string, Kind>()
  private rev = 0
  private cacheEntities?: Entity[]
  private cacheRev = -1
  private cacheSorted?: Entity[]
  private cacheCurrent?: Entity[]
  private cacheSubgroupKinds?: Kind[]
  private cacheActiveSubgroup?: Kind

  get revision(): number { return this.rev }

  private ensureCache(entities: Entity[]): void {
    if (this.cacheEntities === entities && this.cacheRev === this.rev) return
    this.cacheEntities = entities
    this.cacheRev = this.rev
    this.cacheSorted = undefined
    this.cacheCurrent = undefined
    this.cacheSubgroupKinds = undefined
    this.cacheActiveSubgroup = undefined
  }

  private syncMatchingGroupSubgroup(entities: Entity[]): void {
    const active = this.activeSubgroup(entities)
    if (!active || !this.ids.size) return
    const aliveSet = new Set(entities.filter(e => e.team === this.ownerTeam).map(e => e.id))
    for (const [k, ids] of this.groups) {
      const aliveIds = ids.filter(id => aliveSet.has(id))
      if (aliveIds.length === this.ids.size && aliveIds.every(id => this.ids.has(id))) {
        this.groupSubgroups.set(k, active)
      }
    }
  }

  private sorted(entities: Entity[]): Entity[] {
    this.ensureCache(entities)
    if (this.cacheSorted) return this.cacheSorted
    const out: Entity[] = []
    if (this.ids.size > 0) {
      for (let i = 0; i < entities.length; i++) {
        const e = entities[i]
        if (this.ids.has(e.id)) out.push(e)
      }
      if (out.length > 1 && (this.subgroupKind !== undefined || out.some(e => e.kind.startsWith('sc2_')))) {
        out.sort((a, b) => subgroupPriorityOf(b) - subgroupPriorityOf(a))
      }
    }
    this.cacheSorted = out
    return out
  }

  current(entities: Entity[]): Entity[] {
    this.ensureCache(entities)
    if (this.cacheCurrent) return this.cacheCurrent
    const out = this.sorted(entities)
    if (this.subgroupKind && out.some(e => e.kind === this.subgroupKind)) {
      this.cacheCurrent = [
        ...out.filter(e => e.kind === this.subgroupKind),
        ...out.filter(e => e.kind !== this.subgroupKind),
      ]
    } else {
      this.cacheCurrent = out
    }
    return this.cacheCurrent
  }

  subgroupKinds(entities: Entity[]): Kind[] {
    this.ensureCache(entities)
    if (this.cacheSubgroupKinds) return this.cacheSubgroupKinds
    const kinds: Kind[] = []
    const out = this.sorted(entities)
    for (let i = 0; i < out.length; i++) {
      const k = out[i].kind
      if (!kinds.includes(k)) kinds.push(k)
    }
    this.cacheSubgroupKinds = kinds
    return kinds
  }

  activeSubgroup(entities: Entity[]): Kind | undefined {
    this.ensureCache(entities)
    if (this.cacheSubgroupKinds && this.cacheActiveSubgroup !== undefined) return this.cacheActiveSubgroup
    const kinds = this.subgroupKinds(entities)
    if (!kinds.length) {
      this.cacheActiveSubgroup = undefined
      return undefined
    }
    this.cacheActiveSubgroup = this.subgroupKind && kinds.includes(this.subgroupKind) ? this.subgroupKind : kinds[0]
    return this.cacheActiveSubgroup
  }

  cycleSubgroup(entities: Entity[], reverse = false): Kind | undefined {
    const kinds = this.subgroupKinds(entities)
    if (kinds.length <= 1) return undefined
    const cur = this.subgroupKind && kinds.includes(this.subgroupKind) ? this.subgroupKind : kinds[0]
    const idx = kinds.indexOf(cur)
    const next = kinds[(idx + (reverse ? -1 : 1) + kinds.length) % kinds.length]
    this.subgroupKind = next
    this.rev++
    this.syncMatchingGroupSubgroup(entities)
    return next
  }

  focusSubgroup(kind: Kind, entities: Entity[]): boolean {
    const kinds = this.subgroupKinds(entities)
    if (!kinds.includes(kind)) return false
    this.subgroupKind = kind
    this.rev++
    this.syncMatchingGroupSubgroup(entities)
    return true
  }

  restoreGroupSubgroup(key: string, entities: Entity[]): void {
    const remembered = this.groupSubgroups.get(key)
    if (remembered) this.focusSubgroup(remembered, entities)
  }

  includes(e: Entity) { return this.ids.has(e.id) }

  choose(items: Entity[], entities: Entity[], append = false) {
    const selectable = items.filter(e => !e.unselectable)
    const prev = this.current(entities)[0]
    const compatible = prev && prev.team === this.ownerTeam && selectable.every(e => e.team === this.ownerTeam && D[e.kind].building === D[prev.kind].building)
    if (!append || !compatible) {
      this.ids.clear()
      this.subgroupKind = undefined
    }
    for (const item of selectable) {
      if (selectable.length === 1 && this.ids.has(item.id)) this.ids.delete(item.id)
      else this.ids.add(item.id)
    }
    this.rev++
    if (this.subgroupKind && !this.sorted(entities).some(e => e.kind === this.subgroupKind)) {
      this.subgroupKind = undefined
      this.rev++
    }
  }

  box(items: Entity[], entities: Entity[], append: boolean, includeWorkers: boolean) {
    const units = items.filter(e => e.team === this.ownerTeam && !e.unselectable && !D[e.kind].building)
    this.choose(!includeWorkers && units.some(military) ? units.filter(military) : units, entities, append)
  }

  save(key: string, entities: Entity[]) {
    this.groups.set(key, this.sorted(entities).filter(e => e.team === this.ownerTeam).map(e => e.id))
    const active = this.activeSubgroup(entities)
    if (active) this.groupSubgroups.set(key, active)
  }

  append(key: string, entities: Entity[]): Entity[] {
    const existing = this.group(key, entities).map(e => e.id)
    const added = this.sorted(entities).filter(e => e.team === this.ownerTeam).map(e => e.id)
    const merged = [...new Set([...existing, ...added])]
    if (merged.length) this.groups.set(key, merged)
    return this.group(key, entities)
  }

  steal(key: string, entities: Entity[]): Entity[] {
    const picked = this.sorted(entities).filter(e => e.team === this.ownerTeam).map(e => e.id)
    if (!picked.length) return []
    const removeSet = new Set(picked)
    for (const [k, ids] of this.groups) {
      if (k === key) continue
      const rest = ids.filter(id => !removeSet.has(id))
      if (rest.length) this.groups.set(k, rest)
      else this.groups.delete(k)
    }
    this.groups.set(key, picked)
    return this.group(key, entities)
  }

  group(key: string, entities: Entity[]) {
    const ids = this.groups.get(key)
    return entities.filter(e => e.team === this.ownerTeam && ids?.includes(e.id))
  }

  prune(entities: Entity[]) {
    const alive = new Set<number>()
    for (let i = 0; i < entities.length; i++) alive.add(entities[i].id)
    let changed = false
    for (const id of this.ids) if (!alive.has(id)) { this.ids.delete(id); changed = true }
    if (changed) this.rev++
    if (this.subgroupKind && !this.sorted(entities).some(e => e.kind === this.subgroupKind)) {
      this.subgroupKind = undefined
      this.rev++
    }
    for (const [key, ids] of this.groups) {
      if (!ids.every(id => alive.has(id))) this.groups.set(key, ids.filter(id => alive.has(id)))
    }
  }
}
