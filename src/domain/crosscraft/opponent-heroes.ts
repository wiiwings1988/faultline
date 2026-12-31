import {D,HZ,isCombatTeam,isFactionBase,military,type AiProfile,type Pos} from '../shared.ts'
import {distance} from '../path.ts'
import type {Actor} from '../actor.ts'
import type {World} from '../world.ts'
import {isSc2Kind,isSc2ZergKind,SC2_TERRAN_STATS} from '../../units/sc2-terran.ts'
import {scHeroTrainList,type ScHeroKind} from '../../units/sc-hero-catalog.ts'
import {combatUnit} from './sc-hero-army.ts'
import {isBiological,isMassive,isUndead} from './hero-state.ts'
import type {Talent} from './abilities.ts'

// The first pick is recognizable even before scouting. After contact, select
// among the actual legal altar options, not a hidden opponent tech tree.
export function campaignRecruit(w:World,team:number,altar:string,profile:AiProfile,first:boolean,
  army:readonly Actor[],enemies:readonly Actor[]){
  const choices=scHeroTrainList(altar).filter(kind=>w.heroes.canTrain(team,kind))
  if(!choices.length)return
  const rush=profile==='aggressive'
  const pick=(...order:ScHeroKind[])=>order.find(kind=>choices.includes(kind))??choices[0]
  if(first){
    if(!rush)return choices[0]
    return pick('scx_hero_bastion','scx_hero_ram','scx_hero_weaver')
  }
  const line=enemies.filter(b=>isCombatTeam(b.team)&&b.mobile&&military(b))
  const dense=line.filter(b=>!b.flying && D[b.kind].pop<=2).length>=4
  const casters=line.some(b=>b.energy>=60&&!b.hero)
  switch(w.teamRaces[team]){
    case 'terran':
      if(dense)return pick('scx_hero_bastion','scx_hero_marshal','scx_hero_cinder')
      if(casters || rush)return pick('scx_hero_shade','scx_hero_marshal')
      return pick('scx_hero_bastion','scx_hero_cinder','scx_hero_shade')
    case 'zerg':
      if(rush)return pick('scx_hero_thorn','scx_hero_matron')
      if(army.some(b=>b.kind==='sc2_mutalisk'||b.kind==='sc2_ultralisk'))
        return pick('scx_hero_mind','scx_hero_matron')
      return pick('scx_hero_matron','scx_hero_ram')
    case 'protoss':
      if(dense||casters)return pick('scx_hero_oracle','scx_hero_flicker')
      if(rush)return pick('scx_hero_flicker','scx_hero_vow')
      return pick('scx_hero_weaver','scx_hero_oracle')
  }
}

// Each position is one skill point. Reconcile by next *legal* skill rank so
// that a pre-levelled or previously human-controlled hero can also catch up.
const builds:Record<ScHeroKind,string>={
  scx_hero_marshal:'qwqeqrwwee',scx_hero_bastion:'qeqwqreeww',
  scx_hero_shade:'qeqwqrewew',scx_hero_cinder:'qwqeqrwwee',
  scx_hero_thorn:'qwqeqrewew',scx_hero_matron:'qweqqrwwee',
  scx_hero_mind:'wqwewrqqee',scx_hero_ram:'qwqeqrwwee',
  scx_hero_vow:'qwwqwrqeee',scx_hero_flicker:'wqwewrqqee',
  scx_hero_oracle:'qeqwqreeww',scx_hero_weaver:'qwqewrqwee',
}
export function campaignLearnRank(kind:ScHeroKind,id:string,rank:number){
  const slot=id.slice(-1)
  const path=builds[kind]
  for(let i=0;i<path.length;i++)if(path[i]===slot && --rank===0)return path.length-i
  return 0
}

const ratio=(a:Actor)=>(a.hp+a.shields)/Math.max(1,a.maxHp+a.maxShields)
const ground=(b:Actor)=>!b.flying
const armyUnit=(b:Actor)=>b.mobile && military(b)
const body=(b:Actor)=>!D[b.kind].building
const threat=(b:Actor)=>b.hero || D[b.kind].damage>0
const player=(b:Actor)=>isCombatTeam(b.team)
const weight=(b:Actor)=>b.hero ? 2.25 : isFactionBase(b.kind)?3 : D[b.kind].building?1.5:armyUnit(b)?1:.55
const lost=(b:Actor)=>b.maxHp-b.hp
const missing=(b:Actor)=>lost(b)+b.maxShields-b.shields
const best=(pool:readonly Actor[],rank:(b:Actor)=>number,min=0)=>{
  let picked:Actor|undefined,score=min
  for(const b of pool){
    const s=rank(b)
    if(s>score){score=s;picked=b}
  }
  return picked
}
const countAt=(pool:readonly Actor[],at:Pos,r:number)=>pool.reduce((n,b)=>n+Number(distance(at,b)<=r),0)
const bestVictim=(b:Actor)=>weight(b)+(1-ratio(b))*.9+(b.energy>60?.35:0)

export function campaignPriority(a:Actor,id:string){
  if(ratio(a)<.4){
    if(['scx_shade_e','scx_flicker_q','scx_thorn_q','scx_vow_q','scx_matron_r'].includes(id))return 13
    if(['scx_ram_w','scx_vow_w','scx_mind_q'].includes(id))return 12
  }
  if(id==='scx_thorn_r'||id==='scx_shade_r'||id==='scx_oracle_r')return 10
  if(id==='scx_vow_w'||id==='scx_ram_w'||id==='scx_matron_w')return 9
  if(id.endsWith('_r'))return 8
  if(['scx_thorn_w','scx_shade_w','scx_oracle_e','scx_flicker_w','scx_weaver_w','scx_mind_q'].includes(id))return 7
  if(id==='scx_bastion_oq'||id==='scx_weaver_dw')return 6
  return id.endsWith('_e')?2:4
}

// Both points and units go back through the normal ability command. Never
// search for a landing point using live obstacles or undiscovered enemies.
export type SpellTarget=Pos & {id?:number}
function toward(w:World,a:Actor,b:Pos,offset:number):Pos|undefined{
  const d=distance(a,b)
  if(d<1)return
  const s=offset/d
  const p={x:a.x+(b.x-a.x)*s,y:a.y+(b.y-a.y)*s}
  const margin=D[a.kind].r
  return p.x>margin&&p.y>margin&&p.x<w.nav.width-margin&&p.y<w.nav.height-margin&&w.sees(a.team,p)?p:undefined
}
function escape(w:World,a:Actor,foes:Actor[],friends:Actor[],r:number){
  const pressure=best(foes,b=>threat(b)?255-distance(a,b):0)
  if(!pressure || ratio(a)>.39)return
  const base=best(friends,b=>isFactionBase(b.kind)&&distance(a,b)>r?1/distance(a,b):0)
  const p=base && toward(w,a,base,r*.9)
  if(p && distance(p,pressure)>distance(a,pressure)+30)return p
  return toward(w,a,pressure,-r*.9)??toward(w,a,pressure,-r*.55)
}

function cluster(foes:Actor[],friends:Actor[],r:number,threshold:number,friendlyFire=false){
  return best(foes,b=>{
    const pressure=foes.reduce((v,e)=>distance(b,e)<=r?v+weight(e):v,0)
    const risk=friendlyFire?friends.reduce((v,f)=>body(f)&&distance(b,f)<=r?v+1.3*weight(f):v,0):0
    return pressure-risk
  },threshold)
}
function line(a:Actor,foes:Actor[],reach:number,radius:number,min:number){
  return best(foes,b=>{
    const d=distance(a,b)
    if(d<1)return 0
    const dx=(b.x-a.x)/d,dy=(b.y-a.y)/d
    let score=0
    for(const e of foes){
      const x=e.x-a.x,y=e.y-a.y,proj=dx*x+dy*y
      if(proj>0 && proj<=reach && Math.abs(x*dy-y*dx)<=radius)score+=weight(e)
    }
    return score
  },min)
}

function tunnel(a:Actor,t:Talent,friends:Actor[],enemies:Actor[]){
  const injured=ratio(a)<.36
  if(!injured && countAt(friends.filter(b=>b.team===a.team&&ground(b)&&combatUnit(b)),a,t.radius)<2)return
  const exits=friends.filter(b=>!b.morphTarget&&distance(a,b)>390&&b.team===a.team&&
    (b.kind==='scx_tumor'?b.scCreepRadius>0:isSc2ZergKind(b.kind)&&D[b.kind].building&&!b.timedLifeMax&&b.kind!=='sc2_creep_tumor'))
  const invaders=enemies.filter(b=>player(b)&&threat(b))
  if(injured && invaders.some(b=>distance(a,b)<255))
    return best(exits,b=>isFactionBase(b.kind)&&!countAt(invaders,b,295)?1/distance(a,b):0)
  if(countAt(invaders,a,200))return
  return best(exits,b=>countAt(invaders,b,245)+(isFactionBase(b.kind)?.45:0),1.25)
}

export function campaignTarget(w:World,a:Actor,id:string,t:Talent,friends:Actor[],enemies:Actor[]):SpellTarget|undefined{
  if(id==='scx_matron_r')return tunnel(a,t,friends,enemies)
  const reach=t.range,r=t.radius
  const vicinity=enemies.filter(b=>distance(a,b)<=Math.max(390,reach+r)&&w.heroes.magicAllowed(b))
  const inRange=vicinity.filter(b=>distance(a,b)<=reach+(t.aim==='enemy'?D[b.kind].r:0))
  const units=inRange.filter(body)
  const enemiesOnGround=units.filter(ground)
  const near=vicinity.filter(b=>distance(a,b)<260)
  const party=friends.filter(b=>armyUnit(b)&&distance(a,b)<=275)
  const safe=ratio(a)>.46 && near.filter(threat).length<=party.length+1
  const engaged=near.some(threat)
  const major=near.some(b=>player(b)&&(b.hero||D[b.kind].building)) || near.filter(player).length>=3
  const retreat=()=>escape(w,a,vicinity,friends,reach)
  switch(id){
    case 'scx_marshal_q':return line(a,units,reach,r,0)
    case 'scx_marshal_w':return cluster(enemiesOnGround,party.filter(ground),r,1.4,true)
    case 'scx_marshal_r':return cluster(inRange.filter(player),[],r,2.4)
    case 'scx_bastion_q':return cluster(enemiesOnGround,[],r,.5)
    case 'scx_bastion_w':return ratio(a)>.3 && near.some(b=>distance(a,b)<D[a.kind].range+25)?a:undefined
    case 'scx_bastion_r':return major && ratio(a)>.3?a:undefined
    case 'scx_bastion_oq':return cluster(inRange.filter(ground),[],r,1.3)
    case 'scx_shade_q':return best(units.filter(b=>b.scForm!=='odin' && b.scForm!=='dragoon' &&
      (!isSc2Kind(b.kind)||!SC2_TERRAN_STATS[b.kind].attributes.includes('Mechanical'))),bestVictim)
    case 'scx_shade_w':return best(units.filter(b=>combatUnit(b)&&!isMassive(b)&&!b.godMode&&D[b.kind].pop<=t.power),
      b=>D[b.kind].pop+ratio(b)+Number(b.energy>=60))
    case 'scx_shade_e':return !a.concealed && engaged && ratio(a)<.48?a:undefined
    case 'scx_shade_r':return ratio(a)>.52 && !near.some(b=>threat(b)&&distance(a,b)<145)
      ?cluster(inRange.filter(b=>player(b)&&(!b.moving||D[b.kind].building)),[],r,2.6):undefined
    case 'scx_cinder_q':{
      const victim=best(near,b=>threat(b)?300-distance(a,b):0)
      if(!victim || friends.some(b=>b.team===a.team&&b.kind==='scx_trooper'&&b.timedLifeTicks>4*HZ))return
      return toward(w,a,victim,reach*.76)??a
    }
    case 'scx_cinder_w':return cluster(inRange.filter(ground),[],r,1.3)
    case 'scx_cinder_r':{
      if(!major)return
      const victim=cluster(inRange.filter(player),[],r,1.5)
      return victim && toward(w,a,victim,Math.max(35,distance(a,victim)-90))
    }
    case 'scx_thorn_q':
      return retreat()??(safe?best(enemiesOnGround,b=>bestVictim(b)+(distance(a,b)>80?.4:0)):undefined)
    case 'scx_thorn_w':return cluster(units,[],r,1.7)
    case 'scx_thorn_r':{
      const pack=near.filter(b=>player(b)&&body(b)&&distance(a,b)<r*.86)
      return pack.length>=3||pack.some(b=>b.hero&&distance(a,b)<80)?a:undefined
    }
    case 'scx_matron_q':{
      const victim=best(near.filter(ground),b=>300-distance(a,b))
      return victim && (toward(w,a,victim,Math.min(reach*.63,distance(a,victim)*.55))??a)
    }
    case 'scx_matron_w':return best(friends.filter(b=>b!==a&&(body(b)||b.team===a.team)&&distance(a,b)<=reach&&isBiological(b)&&!isUndead(b)),
      b=>lost(b)>=Math.min(t.power*.6,b.maxHp*.36)?lost(b)*(b.hero?1.6:1):0)
    case 'scx_matron_e':{
      const edge=best(vicinity,b=>390-distance(a,b))
      if(!edge || !safe || friends.some(b=>b.team===a.team&&b.kind==='scx_tumor'&&distance(a,b)<r))return
      return toward(w,a,edge,Math.min(reach*.6,distance(a,edge)*.45))
    }
    case 'scx_mind_q':return engaged ? best(party.filter(b=>distance(a,b)<=reach&&!b.harvester&&!b.scIllusion),b=>
      (1-ratio(b))*3+Number(b.hero)+Number(b.flash>0)+1/(1+distance(a,b))):undefined
    case 'scx_mind_w':{
      const victim=best(near.filter(ground),b=>275-distance(a,b))
      if(!victim)return
      const at=toward(w,a,victim,Math.min(reach*.85,distance(a,victim)*.65))
      return at && !friends.some(b=>b.kind==='scx_mine'&&distance(at,b)<r)?at:undefined
    }
    case 'scx_mind_r':return major ? best(party.filter(b=>b.team===a.team&&isSc2ZergKind(b.kind)&&combatUnit(b)&&
        !b.sc2Data?.cliffJump&&distance(a,b)<=reach),
      b=>ratio(b)>.6?ratio(b)+Number(b.flying)*.3-D[b.kind].pop*.04:0):undefined
    case 'scx_ram_q':return best(enemiesOnGround.filter(b=>!isMassive(b)&&distance(a,b)>55),
      b=>bestVictim(b)+Number(D[b.kind].range>=90))
    case 'scx_ram_w':return (lost(a)>t.power*.7||party.filter(b=>distance(a,b)<=r&&lost(b)>40&&isBiological(b)&&!isUndead(b)).length>=2)?a:undefined
    case 'scx_ram_r':return major && near.some(b=>ground(b)&&distance(a,b)<140)?a:undefined
    case 'scx_vow_q':{
      const exit=retreat()
      if(exit||!safe)return exit
      const enemy=line(a,enemiesOnGround,reach,r,0)
      // Aim through the enemy, not at the closest edge of its collision disc.
      return enemy && (toward(w,a,enemy,Math.min(reach-1,distance(a,enemy)+45))??enemy)
    }
    case 'scx_vow_w':return party.reduce((total,b)=>distance(a,b)<=r?total+Math.min(t.power,missing(b)):total,0)>t.power*.72?a:undefined
    case 'scx_flicker_q':{
      const exit=retreat()
      if(exit||!safe)return exit
      const isolated=best(enemiesOnGround,b=>distance(a,b)>95&&countAt(vicinity,b,95)===1?bestVictim(b):0)
      return isolated&&toward(w,a,isolated,distance(a,isolated)-37)
    }
    case 'scx_flicker_w':return best(enemiesOnGround,b=>bestVictim(b)+Number(countAt(vicinity,b,95)===1))
    case 'scx_flicker_r':{
      if(!major)return
      const targets=units.filter(player)
      // Keep at least one exposed combatant for the squad to focus.
      return best(targets,b=>countAt(targets,b,r)>=targets.length ? 0 :
        targets.reduce((v,e)=>distance(b,e)<=r?v+weight(e)+Number(e.energy>50):v,0),1.9)
    }
    case 'scx_oracle_q':return cluster(units,friends,r,1.4,true)
    case 'scx_oracle_w':return engaged && !friends.some(b=>b.team===a.team&&b.scIllusion&&b.timedLifeTicks>3*HZ)
      ?best(party.filter(b=>combatUnit(b)&&distance(a,b)<=reach),b=>b.hp+b.shields):undefined
    case 'scx_oracle_e':return best(units,b=>Math.min(t.power,b.energy)+Number(b.hero&&b.energy>=40)*15,35)
    case 'scx_oracle_r':return a.shields>=30&&ratio(a)>.52?line(a,inRange.filter(player),reach,r,2.5):undefined
    case 'scx_weaver_q':return safe?cluster(enemiesOnGround,[],r,.5):undefined
    case 'scx_weaver_w':return countAt(near.filter(ground).filter(body),a,r)>0?a:undefined
    case 'scx_weaver_r':return major&&near.some(b=>b.flying||distance(a,b)>125)?a:undefined
    case 'scx_weaver_dq':return best(units,bestVictim)
    case 'scx_weaver_dw':return cluster(units,[],r,1.5)
  }
}
