import type {Entity} from '../../../domain/shared.ts'

export type WireState = Pick<Entity,'shielded'|'flying'|'uprooted'|'heroView'|'gathering'|'resource'>

// Mirror the *visible* battlefield form. Do not let an invisible order, a
// pending upgrade, or a change in our own roster alter the selected wire.
export function wcWireKey(kind:string, state?:WireState):string|undefined {
  if (state?.resource?.appearance==='goldMine') return 'ngol'
  const view=state?.heroView
  if (view?.polymorph) return view.polymorph.slice(4)
  if (!kind.startsWith('wc3_')) return
  const raw=kind.slice(4)
  if (state?.uprooted) return raw+':mobile'
  if (raw==='hfoo' && view?.defending) return 'hfoo:guard'
  if (raw==='Hmkg' && view?.avatar) return 'Hmkg:avatar'
  if (raw==='Nalc' && view?.chemicalRage) return 'Nalc:rage'
  if (raw==='emtg' && view?.wieldingTree) return 'emtg:club'
  if (raw==='ewsp' && state?.gathering) return 'ewsp:work'
  return raw
}
