import {D,isCombatTeam,military,type Kind} from '../shared.ts'
import type {Actor} from '../actor.ts'
import {isSc2Kind,SC2_TERRAN_STATS} from '../../units/sc2-terran.ts'

// Use only the army actually available to the commander. Hero food, temporary
// images, workers, passengers and eggs cannot stand in for the first escort.
export function lineFood(army:readonly Actor[]):number {
  return army.reduce((sum,a)=>sum+(a.ready && a.garrisonId===undefined && !a.hidden &&
    !a.morphTarget && !a.timedLifeMax && !a.hero && military(a) ? D[a.kind].pop : 0),0)
}

export function hasAirWeapon(k:Kind) {
  return isSc2Kind(k) && SC2_TERRAN_STATS[k].weapons.some(w=>w.target!=='ground')
}
function airOnlyFighter(k:Kind) {
  return k==='sc2_viking_fighter' || k==='sc2_corruptor' || k==='sc2_phoenix'
}
function flyingStrike(k:Kind) {
  return isSc2Kind(k) && SC2_TERRAN_STATS[k].flying && SC2_TERRAN_STATS[k].weapons.some(w=>w.target!=='air')
}

const siege=new Set<Kind>(['wc3_ocat','wc3_ebal','wc3_hmtm','wc3_umtw'])
const support=new Set<Kind>(['wc3_hmpr','wc3_hsor','wc3_unec','wc3_edot','wc3_oshm','wc3_uobs','sc2_medivac','medic'])

// The production plan sees the same currently visible units as fieldOrders.
// A scout Overlord alone doesn't justify replacing the army with anti-air.
// Composition follows battlefield roles, never the opposing player's race.
export function productionOrder(choices:readonly Kind[],army:readonly Actor[],enemies:readonly Actor[],
  counts:(kind:Kind)=>number,islands:boolean,fortified:boolean):Kind[] {
  const force=army.filter(a=>!a.hero && !a.timedLifeMax)
  const food=lineFood(force)
  const air= lineFood(enemies.filter(a=>isCombatTeam(a.team) && a.flying && D[a.kind].damage>0))
  const lightGround=lineFood(enemies.filter(a=>isCombatTeam(a.team) && !a.flying && D[a.kind].damage>0 &&
    isSc2Kind(a.kind) && SC2_TERRAN_STATS[a.kind].attributes.includes('Light')))
  const aa=lineFood(force.filter(a=>hasAirWeapon(a.kind)))
  const front=lineFood(force.filter(a=>!a.flying && a.kind!=='sc2_hellion' && D[a.kind].range<95 && D[a.kind].damage>0))
  const shooters=lineFood(force.filter(a=>D[a.kind].range>=95 && !siege.has(a.kind) && !support.has(a.kind)))
  const healing=lineFood(force.filter(a=>support.has(a.kind)))
  const siegedTanks=force.filter(a=>a.kind==='sc2_siege_tank_sieged').length
  const effectiveCount=(k:Kind)=>counts(k)+(k==='sc2_siege_tank'?siegedTanks:0)
  const needSiege=fortified && food>=9 && !force.some(a=>siege.has(a.kind))
  const rating=(k:Kind)=>{
    if(islands && flyingStrike(k) && effectiveCount(k)<3)return 8
    if(air>0 && aa<Math.min(air+2,Math.max(3,food*.6)) && hasAirWeapon(k))return 7
    if(!islands && air===0 && airOnlyFighter(k))return -1
    if(k==='sc2_hellion')return lightGround>=5 && effectiveCount(k)<2?3:-1
    if(siege.has(k))return needSiege?5:-1
    if(k==='sc2_medivac' && effectiveCount(k)>=Math.min(2,Math.floor(food/6)))return -1
    if((k==='wc3_hmpr' || k==='wc3_hsor') && effectiveCount(k)>=2)return -1
    if(support.has(k))return food>=6 && healing<food*.22?4:-1
    if(k==='sc2_marauder' && effectiveCount(k)*2<Math.max(2,food*.36))return 3
    if(food && front<food*.32 && D[k].range<95)return 3
    if(food && shooters<food*.36 && D[k].range>=95)return 3
    return 1
  }
  return choices.filter(k=>rating(k)>0).sort((a,b)=>rating(b)-rating(a) ||
    effectiveCount(a)*D[a].pop - effectiveCount(b)*D[b].pop)
}

// Pick the next order before applying the current wallet filter. Otherwise
// the cheapest melee order consumes every delivery before the first ranged
// or support unit can ever be afforded. Counts include work in progress.
export function escortRecruit(line:Kind, counts:(k:Kind)=>number, available:(k:Kind)=>boolean,
  air:boolean,defending:boolean,surplusPrimary = false):Kind|undefined {
  if(line==='wc3_usep'){
    const fiends=counts('wc3_ucry'), ghouls=counts('wc3_ugho')
    if(!ghouls || (surplusPrimary && ghouls<8))return 'wc3_ugho'
    if(available('wc3_ucry') && (air || ghouls>=2) && fiends<Math.max(2,Math.ceil(ghouls/2)))return 'wc3_ucry'
    if(fiends && !counts('wc3_uobs') && available('wc3_uobs'))return 'wc3_uobs'
    if(fiends && !counts('wc3_unec') && available('wc3_unec'))return 'wc3_unec'
    if(fiends>=2 && !counts('wc3_uabo') && available('wc3_uabo'))return 'wc3_uabo'
  }
  if(line==='sc2_spawning_pool'){
    const lings=counts('sc2_zergling'), roaches=counts('sc2_roach'), hydras=counts('sc2_hydralisk')
    if(!lings && !roaches && defending && !air)return 'sc2_zergling'
    if(available('sc2_hydralisk') && (air || roaches>=2) && hydras<Math.max(2,roaches))return 'sc2_hydralisk'
    if(available('sc2_roach') && roaches<Math.max(2,Math.ceil(lings/4)))return 'sc2_roach'
    if(!air && available('sc2_hydralisk') && hydras<2 && roaches)return 'sc2_hydralisk'
  }
}
