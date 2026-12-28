import type {Actor} from '../actor.ts'
import type {World} from '../world.ts'
import {D, siteAllowed, placementRadius, wallRadius, type Kind, type MatchRules, type Pos} from '../shared.ts'
import type {Wc3Race} from '../../units/wc3-catalog.ts'
import {detAtan2, detCos, detSin} from '../../units/det-math.ts'
import {distance} from '../path.ts'

// MeleeStartingUnits* in the supplied Reforged starting script. A host
// changes the resource assignment, never the race's starting composition.
export const startingParty = {
  wc_human:   {hall:'wc3_htow',worker:'wc3_hpea',workers:5,bell:true},
  wc_orc:     {hall:'wc3_ogre',worker:'wc3_opeo',workers:5},
  wc_undead:  {hall:'wc3_unpl',worker:'wc3_uaco',workers:3,escort:'wc3_ugho',mine:'wc3_ugol'},
  wc_nightelf:{hall:'wc3_etol',worker:'wc3_ewsp',workers:5,mine:'wc3_egol'},
} as const

type Assignment = {kind:Kind, at:Pos, resource?:Actor}
// Retain the authored start whenever possible. On a tight imported start
// shift the hall only, never a tree, mine or another player's start. The
// selected deposit must remain reachable by the initial entanglement.
export function openingHallPoint(w:World, start:Pos & {team:number}, kind:Kind, cover:Kind|undefined,
  starts:readonly (Pos & {team:number})[]):Pos {
  const mine=w.actors.find(a=>a.resource?.openingFor===start.team)
  const reserve=placementRadius(kind)
  const otherStarts=starts.filter(s=>s.team!==start.team)
  const reach=mine?.resource?.appearance==='goldMine'?336:704
  function fits(p:Pos){
    if (mine && cover){
      const gap=distance(mine,p)
      if (gap<reserve+placementRadius(cover)+12 || (cover==='wc3_egol' && gap>reach))return false
    }
    if (otherStarts.some(s=>distance(s,p)<reserve+112)) return false
    return siteAllowed(kind,p,w.actors,start.team,w.map,w.creep,true)
  }
  if (fits(start)) return start
  const dir=mine ? detAtan2(start.y-mine.y,start.x-mine.x) :
    detAtan2(w.nav.height/2-start.y,w.nav.width/2-start.x)
  for (let radius=8;radius<=160;radius+=8) for (let i=0;i<32;i++){
    const angle=dir+(i%2?1:-1)*Math.ceil(i/2)*Math.PI/16
    const p={x:Math.round(start.x+radius*detCos(angle)),y:Math.round(start.y+radius*detSin(angle))}
    if (fits(p))return p
  }
  // An imported layout may have no standard buildable footprint in this
  // start pocket. Preserve its authored start instead of shifting across
  // the map or clearing a player's resources.
  return start
}

const spacing=64*.375

function towards(origin:Pos,target:Pos,range:number){
  const ratio=range/Math.max(1,distance(origin,target))
  return {x:origin.x+(target.x-origin.x)*ratio,y:origin.y+(target.y-origin.y)*ratio}
}

export function mineApproach(hall:Pos,mine:Actor) {
  const span=distance(hall,mine)
  return towards(mine,hall,Math.min(320*.375,Math.max(wallRadius(mine.kind)+24,span-96)))
}

export function openingParty(race:Wc3Race, rules:MatchRules, hall:Actor, mine:Actor|undefined, patches:Actor[]):Assignment[] {
  const preset=startingParty[race]
  const undead=race==='wc_undead'
  const gold=rules==='warcraft'
  const first=mine??patches[0]??hall
  const span=distance(hall,first)
  // A wide SC mineral arc still needs a reachable waypoint on the near side
  // of the mine. Orient worker offsets in the local mine->hall frame so
  // mirrored spawn corners produce congruent opening formations.
  const nearMine=mineApproach(hall,first)
  const facing=detAtan2(hall.y-first.y,hall.x-first.x)
  const ux=detCos(facing),uy=detSin(facing)
  const around=undead?[[-.5,0],[.35,.65],[.35,-.65]]:[[-.55,0],[0,.95],[0,-.95],[.65,.6],[.65,-.6]]
  const party:Assignment[]=[]
  for(let i=0;i<preset.workers;i++){
    const scatter=gold? !undead && i===preset.workers-1 : i!==preset.workers-1
    const resource=scatter?patches[i%patches.length]:mine
    const [along,lateral]=around[i]
    const at=scatter && resource ? towards(hall,resource,Math.max(wallRadius(hall.kind)+D[preset.worker].r+5,Math.min(108,distance(hall,resource)*.6))) :
      {x:nearMine.x+(along*ux-lateral*uy)*spacing,y:nearMine.y+(along*uy+lateral*ux)*spacing}
    party.push({kind:preset.worker,resource,at})
  }
  if(undead) {
    const at=towards(hall,first,Math.min(288*.375,span*.5))
    const occupied=new Set(party.map(e=>e.resource?.id))
    const resource=patches.find(e=>!occupied.has(e.id))??patches[0]
    party.push({kind:startingParty.wc_undead.escort,at,resource})
  }
  return party
}
