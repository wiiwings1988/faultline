import {D, viewerTeamOf, type Command, type Frame, type Kind} from './shared.ts'

export type ProductionPlanValue = {
  enabled:boolean
  targets:Partial<Record<Kind,number>>
  priority:Kind[]
  reserve:number
}

const products = ['striker','ranger','firebat','worker'] as const
const limit = (n:number, max:number) => Number.isFinite(n) ? Math.max(0,Math.min(max,Math.trunc(n))) : 0

/** An optional player issuing ordinary orders from the same snapshot as the HUD. */
export class ProductionPlan {
  private targets:Partial<Record<Kind,number>> = {}
  private priority = new Set<Kind>()
  private reserve = 0
  private enabled = false
  private rotation:Kind[] = [...products]

  configure(value:ProductionPlanValue):void {
    for (const kind of products) this.targets[kind] = limit(value.targets[kind] ?? 0,99)
    this.priority = new Set(value.priority)
    this.reserve = limit(value.reserve,2000)
    this.enabled = value.enabled && products.some(kind => this.targets[kind])
  }

  due(tick:number):boolean { return this.enabled && tick % 5 === 0 }

  orders(frame:Frame):Command[] {
    if (!this.due(frame.tick) || frame.winner !== null) return []
    const need = {...this.targets}
    const idle:{hq:number[],bay:number[]} = {hq:[],bay:[]}
    let relay = false
    const selfTeam = viewerTeamOf(frame)
    for (const e of frame.entities) {
      if (e.team !== selfTeam || e.hp <= 0) continue
      const {kind} = e
      if (need[kind]) need[kind] -= 1
      if ((e.build ?? 1) < 1 || e.started === false) continue
      if (kind === 'relay') relay = true
      if (kind !== 'hq' && kind !== 'bay') continue
      if (!e.queue?.length) idle[kind].push(e.id)
      else for (const job of e.queue) if (need[job]) need[job] -= 1
    }

    // Population already includes all queued units. Reserve each new slot only once.
    let supply = frame.cap - frame.pop
    let available = frame.money - this.reserve
    const result:Command[] = []
    for (const urgent of [true,false]) {
      const candidates = this.rotation.filter(kind => this.priority.has(kind) === urgent)
      while (candidates.length) {
        const kind = candidates.shift()!
        const sites = kind === 'worker' ? idle.hq : idle.bay
        const spec = D[kind]
        if (!need[kind] || !sites.length || spec.pop > supply || (kind === 'ranger' && !relay)) continue
        if (spec.cost > available) {
          if (urgent) return result
          continue
        }
        result.push({action:'train',kind,ids:[sites.shift()!]})
        available -= spec.cost
        supply -= spec.pop
        need[kind] -= 1
        // A simultaneous HQ order must not reset the turn of a waiting factory product.
        this.rotation.splice(this.rotation.indexOf(kind),1)
        this.rotation.push(kind)
        if (need[kind] && sites.length) candidates.push(kind)
      }
    }
    return result
  }
}
