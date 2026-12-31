// PLACEHOLDER_WC3. Only spells which create a fixed new field rig. Corpse
// revival depends on the victim. Locust Swarm is drawn as a field effect.
import {WC3_ABILITIES,WC3_DEPENDENCIES} from '../../../units/wc3-catalog.ts'

const summons=new Set(['AHwe','AHpx','AOsf','AOsw','AEfn','AEst','AEsv','AUin','AUcb','AEme',
  'ANba','ANdo','ANlm','ANsg','ANsq','ANsw','ANsy','ANrg','ANto'])
export const hexForm=kind=>kind==='wc3_npig' || kind==='wc3_nalb' || kind==='wc3_nshe' || kind==='wc3_nshf'

function spellRigs(id,rank,request) {
  if (id==='ANef') {
    for (const kind of ['wc3_npn1','wc3_npn2','wc3_npn3']) request(kind)
    return
  }
  if (!summons.has(id)) return
  const row=WC3_ABILITIES[id]?.levelStats[rank-1]
  const code=id==='AUcb' ? row?.data.C : row?.unitId
  if (!code) return
  request('wc3_'+code)
  if (id==='ANsy') request('wc3_'+row.data.B)
  if (id==='AHpx') request('wc3_hpxe')
  if (id==='AEsv') request('wc3_even')
}

export function openingSpellRigs(heroes,packs) {
  const result=new Map()
  function add(kind,teams) {
    if (!kind || !packs[kind]) return
    if (!result.has(kind)) result.set(kind,new Set())
    for (const team of teams) result.get(kind).add(team)
  }
  for (const [kind,teams] of heroes) {
    for (const id of WC3_DEPENDENCIES[kind]?.heroAbilities ?? []) {
      if (id==='AOhx') {
        // Hero Hex uses pig on the ground and albatross in the air, in
        // the *victim's* colours. Do not anticipate the identity of a target.
        const victims=Array.from(teams,team=>team===0 ? 1 : 0)
        add('wc3_npig',victims)
        add('wc3_nalb',victims)
      } else if (WC3_ABILITIES[id]?.reqLevel===1) spellRigs(id,1,target=>add(target,teams))
    }
  }
  return result
}

// Inspect only the owner's visible skill menu. Leave unlearnable ultimates,
// unchosen ranks and other players' plans out of the background load queue.
export function learnableSpellRigs(hero,request) {
  const ids=WC3_DEPENDENCIES[hero.kind]?.heroAbilities
  if (!ids?.length) return
  for (const action of hero.heroView?.actions ?? []) {
    const learn=action.id.startsWith('hero:learn:')
    if (learn ? action.disabled : !action.id.startsWith('hero:cast:')) continue
    const id=action.id.slice(learn ? 11 : 10)
    if (!ids.includes(id)) continue
    spellRigs(id,action.level ?? 1,request)
  }
}
