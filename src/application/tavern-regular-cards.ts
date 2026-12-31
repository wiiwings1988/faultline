import {hashStr} from '../units/det-math.ts'
import type {Sc2Race} from '../domain/shared.ts'
import type {TavernCard} from './tavern.ts'
import {regularProfiles, type hallGaits} from './tavern-regulars.ts'

// Presentation data for the named regulars only. These never become room
// participants, accounts, match results or personal head-to-head records.
const races:readonly Sc2Race[] = ['wc_human','terran','wc_orc','zerg','wc_undead','protoss','wc_nightelf']
const seats:Record<keyof typeof hallGaits,number> = {hrif:0,marine:1,opeo:2,zergling:3,ugho:4,reaver:5,esen:6}
const sayings:Record<Sc2Race,readonly string[]> = {
  wc_human:['先敲钟，再拉民兵。','塔造在家门口，心里踏实。'],
  terran:['坦克架好了，就等你了。','空投舱里还有一个位置。'],
  wc_orc:['打完这把就去砍树。','先来一杯，再去抢分矿。'],
  zerg:['再补一轮工蜂就出门。','第一只跳虫专门去探路。'],
  wc_undead:['夜深了，正好出门练级。','冰封王座旁，啤酒不用加冰。'],
  protoss:['水晶塔永远差一座。','想去的地方都有传送门。'],
  wc_nightelf:['月井还有水，今晚再来一局。','我把家种在了分矿旁。'],
}

// Use an independent stream per stable key. Nicknames, roster iteration order,
// reconnects and the hall's movement clock must never reroll an identity.
function dice(key:string) {
  let seed=hashStr(0x811c9dc5,key)
  return (limit:number)=>{
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    return Math.floor(seed/4294967296*limit)
  }
}

function shuffled<T>(items:readonly T[],roll:(n:number)=>number):T[] {
  const order=[...items]
  for(let i=order.length-1;i>0;i--){
    const j=roll(i+1)
    ;[order[i],order[j]]=[order[j],order[i]]
  }
  return order
}

function card(id:string):TavernCard {
  const profile=regularProfiles.get(id)!
  // Each suffix identifies one group of seven. Deal every faction exactly
  // once per group without making an avatar determine its favourite faction.
  const group=id.slice(id.lastIndexOf('-')+1)
  const favorite=shuffled(races,dice('regular-group-'+group))[seats[profile.avatar]]
  const roll=dice(id)
  const others=shuffled(races.filter(race=>race!==favorite),roll)
  const activity=5+roll(56)
  const weights=shuffled([5,3,2,1],roll)
  const skill=39+roll(25)
  const modes=weights.map((weight,i)=>{
    const games=activity*weight+roll(activity)
    const chance=skill+roll(13)-6
    let wins=0,streak=0
    for(let n=0;n<games;n++){
      if(roll(100)<chance){wins++;streak++}
      else streak=0
    }
    return {teamSize:i+1,games,wins,streak}
  })
  const total=modes.reduce((sum,mode)=>sum+mode.games,0)
  const first=Math.round(total*(46+roll(27))/100)
  const second=Math.round((total-first)*(56+roll(20))/100)
  const lines=sayings[favorite]
  return {
    ...profile, signature:lines[roll(lines.length)], level:1+Math.floor(total/10), modes,
    races:[{race:favorite,games:first},{race:others[0],games:second},{race:others[1],games:total-first-second}],
    rivalry:{games:0,wins:0,together:0},
  }
}

export const regularCards:ReadonlyMap<string,TavernCard> = new Map(
  Array.from(regularProfiles.keys(),id=>[id,card(id)] as const)
)
export const regularCardExamples:readonly TavernCard[] = races.map(race=>
  Array.from(regularCards.values()).find(c=>c.id.endsWith('-1')&&c.races[0].race===race)!
)
