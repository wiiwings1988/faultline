import {D,HZ,isCombatTeam,isFactionBase,mapLayout,military,type AiProfile,type Pos} from '../shared.ts'
import {isSc2Kind,SC2_TERRAN_STATS} from '../../units/sc2-terran.ts'
import {distance} from '../path.ts'
import type {Actor} from '../actor.ts'
import type {World} from '../world.ts'
import type {Sc2Engine} from '../sc2-economy.ts'
import type {Expansion, IslandFleet} from './opponent-ferry.ts'

type Intelligence={
  known:Map<number,Pos>
  checked:Map<string,number>
  fleet?:IslandFleet
  expansion?:Expansion
}
const key=(p:Pos)=>p.x+','+p.y
const fraction=(a:Actor)=>(a.hp+a.shields)/Math.max(1,a.maxHp+a.maxShields)
const nearest=<T extends Pos>(items:T[],p:Pos)=>items.sort((a,b)=>distance(a,p)-distance(b,p))[0]
const busy=(a:Actor,w:World)=>a.castAbility || a.morphTarget || a.attackWindup || a.order?.action==='load' ||
  a.rootTicks || a.paused || a.uncommandable || w.heroes.casting(a)

function weapon(a:Actor,air:boolean){
  return isSc2Kind(a.kind) ? SC2_TERRAN_STATS[a.kind].weapons.find(v=>v.target!==(air?'ground':'air')) : undefined
}
function fights(a:Actor,air=false){
  return isSc2Kind(a.kind)?!!weapon(a,air):D[a.kind].damage>0 && !air
}

// Food and remaining durability are public. Count a single egg's pair by
// actual unit supply, and do not let temporary copies launch a new wave.
export function fieldStrength(units:readonly Actor[],own=false){
  let total=0
  for(const a of units){
    const mass=a.hero?3:Math.min(5,Math.max(.5,D[a.kind].pop))
    total+=mass*(.4+.6*fraction(a))*(fights(a)?1:.35)*(own && a.timedLifeMax ? .35 : 1)
  }
  return total
}

function visibleCamp(w:World,army:Actor[],enemies:Actor[],intel:Intelligence){
  const leader=army.find(a=>a.hero && fraction(a)>.58 && (w.heroes.snapshot(a,a.team)?.level??5)<5)
  if(!leader || enemies.some(e=>isCombatTeam(e.team) && distance(leader,e)<490))return
  const party=army.filter(a=>distance(a,leader)<=340)
  if(party.filter(a=>fights(a) && !a.timedLifeMax).length<3)return
  const seen=enemies.filter(e=>e.camp && e.camp.tier<=2 && distance(e,leader)<460 &&
    !intel.fleet?.across(leader,e))
  const strength=fieldStrength(party,true)
  for(const guard of seen.sort((a,b)=>a.camp!.tier-b.camp!.tier || distance(a,leader)-distance(b,leader))){
    const pack=enemies.filter(b=>b.camp && distance(b,guard)<=180)
    if(!party.some(a=>fights(a,guard.flying)) || strength<fieldStrength(pack)*1.35)continue
    return {guard,party}
  }
}

// One controller per seat. No enemy Actor is retained across decisions.
// Only locations already observed by stepCrossAi and public map sites enter
// strategic orders. An individual attack always uses a current visible unit.
export class FieldCommander {
  private pushUntil=0
  private lastCamp=0
  private readonly withdraw=new Map<number,number>()
  private scout?:{id:number,site:Pos,until:number}
  private readonly halls=new Map<number,Pos>()
  private perimeter:Pos[]=[]

  // An empty town centre is not proof that the entire base is gone. Keep
  // only observed hall coordinates and survey the ring where construction
  // is legal. No unit or structure from the fog enters this route.
  private survey(w:World,team:number,enemies:Actor[]) {
    for (const a of enemies) if (isFactionBase(a.kind)) this.halls.set(a.id,{x:a.x,y:a.y})
    for (const [id,p] of this.halls) {
      if (!w.sees(team,p) || enemies.some(a=>a.id===id)) continue
      this.halls.delete(id)
      this.scout=undefined
      // Start on the outer flank, farthest from the middle of the map.
      // The outer construction ring is 419 units from the hall. A probe
      // inside that ring can be visible even while a tower behind it is not.
      const offsets=[[480,0],[444,184],[339,339],[184,444],[0,480],[-184,444],[-339,339],[-444,184],
        [-480,0],[-444,-184],[-339,-339],[-184,-444],[0,-480],[184,-444],[339,-339],[444,-184]]
      const centre={x:w.nav.width/2,y:w.nav.height/2}
      const ring=offsets.map(([x,y])=>({x:p.x+x,y:p.y+y}))
        .filter(q=>q.x>=32 && q.y>=32 && q.x<w.nav.width-32 && q.y<w.nav.height-32)
        .sort((a,b)=>distance(b,centre)-distance(a,centre))
      this.perimeter=[...ring,...this.perimeter].slice(0,32)
    }
    if(this.perimeter.length)this.perimeter=this.perimeter.filter(p=>!w.sees(team,p))
  }

  step(w:World,engine:Sc2Engine,team:number,intel:Intelligence,army:Actor[],bases:Actor[],
    enemies:Actor[],deposits:Actor[],profile:AiProfile){
    const home=bases[0]??army[0]
    if(!home || !army.length)return
    const reachable=(a:Actor,p:Pos)=>a.flying || !intel.fleet?.across(a,p)
    const enemyArmy=enemies.filter(a=>isCombatTeam(a.team))
    this.survey(w,team,enemyArmy)
    const held=new Set<number>()
    const movable=(a:Actor)=>!held.has(a.id) && !busy(a,w)
    const dispatch=(list:Actor[],p:Pos,action:'move'|'advance'='advance')=>{
      const ids:number[]=[]
      for(const a of list){
        if(!movable(a) || !reachable(a,p))continue
        held.add(a.id)
        if(action==='advance' && a.focus && enemies.some(b=>b.id===a.focus && distance(a,b)<320))continue
        const o=a.order
        if(o?.action===action && o.x!==undefined && o.y!==undefined && distance({x:o.x,y:o.y},p)<100)continue
        ids.push(a.id)
      }
      if(ids.length)engine.issue({action,ids,x:p.x,y:p.y},team)
    }

    // Let a critically wounded hero disengage. Do not reissue a march
    // one second later, or strand a landing party across a denied channel.
    for(const [id,until] of this.withdraw)if(w.tick>=until || !w.find(id))this.withdraw.delete(id)
    for(const a of army){
      if(!a.hero || !movable(a))continue
      if(this.withdraw.has(a.id) && fraction(a)<.65){held.add(a.id);continue}
      if(fraction(a)>.27 || !enemies.some(e=>distance(a,e)<270))continue
      const shelter=nearest(bases.filter(b=>reachable(a,b)),a)
      if(!shelter || distance(a,shelter)<230)continue
      this.withdraw.set(a.id,w.tick+10*HZ)
      dispatch([a],shelter,'move')
    }

    // A scout has completed its job once contact is made. If isolated,
    // withdraw with the sighting rather than charge into an entire army.
    const scout=army.find(a=>a.id===this.scout?.id)
    if(scout && this.scout && this.pushUntil<=w.tick && reachable(scout,home) &&
       distance(scout,home)>480 && enemyArmy.some(e=>distance(e,scout)<330) &&
       !army.some(a=>a!==scout && distance(a,scout)<340)){
      intel.checked.set(key(this.scout.site),w.tick)
      this.scout=undefined
      this.withdraw.set(scout.id,w.tick+8*HZ)
      dispatch([scout],home,'move')
    }
    for(const a of army)if(!a.hero && this.withdraw.has(a.id))held.add(a.id)

    // The nearest capable defenders respond first. A single enemy scout
    // should not pull an entire expedition away from a besieged town.
    for(const base of bases){
      const nearby=enemyArmy.filter(e=>distance(e,base)<500)
      if(!nearby.length)continue
      const raiders=nearby.filter(e=>e.hero || D[e.kind].damage>0)
      const threat=nearest(raiders.length?raiders:nearby,base)
      const need=Math.max(1.5,fieldStrength(nearby)*1.25)
      const defenders=army.filter(a=>movable(a) && reachable(a,base) &&
        (fights(a,threat.flying) || a.hero)).sort((a,b)=>distance(a,threat)-distance(b,threat))
      const response:Actor[]=[]
      for(const a of defenders){
        if(distance(a,base)>750 && nearby.length===1 && a.focus)continue
        response.push(a)
        if(fieldStrength(response,true)>=need)break
      }
      dispatch(response,threat)
    }

    // Assign close ranged finishers only to targets they can already hit.
    // Do not cancel an attack windup or send all shooters after one weak foe.
    const allocated=new Map<number,number>()
    for(const a of army){
      if(!movable(a) || D[a.kind].range<90 || a.order?.action==='attack')continue
      let target:Actor|undefined, best=0
      for(const e of enemyArmy){
        const gun=weapon(a,e.flying)
        if(!gun || distance(a,e)<(gun.minRange??0)+D[e.kind].r || distance(a,e)>gun.range+D[e.kind].r || (allocated.get(e.id)??0)>=e.hp+e.shields)continue
        if(!e.hero && (!military(e) || fraction(e)>.5))continue
        const score=(e.hero?1:0)+(1-fraction(e))*3
        if(score>best){target=e;best=score}
      }
      if(!target)continue
      held.add(a.id)
      allocated.set(target.id,(allocated.get(target.id)??0)+D[a.kind].damage)
      if(a.focus!==target.id)engine.issue({action:'attack',ids:[a.id],target:target.id},team)
    }

    if(w.tick%(4*HZ))return
    const free=()=>army.filter(a=>!held.has(a.id))
    if(intel.expansion){
      const site=intel.expansion.point
      const guard=nearest(enemies.filter(a=>distance(a,site)<360),site)
      const cap=w.rules==='warcraft'?(guard?6:4):(guard?3:2)
      const escort=free().filter(a=>!a.focus && reachable(a,site) && (a.hero || fights(a,!!guard?.flying)))
        .sort((a,b)=>Number(!!b.hero)-Number(!!a.hero) || distance(a,site)-distance(b,site)).slice(0,cap)
      dispatch(escort,guard??site)
    }
    const available=free()
    if(!available.length)return
    const target=nearest([...intel.known.values()].filter(p=>available.some(a=>reachable(a,p))),home)
    if(w.rules==='warcraft' && !target && w.tick>=this.lastCamp){
      const camp=visibleCamp(w,available,enemies,intel)
      if(camp){
        dispatch(camp.party,camp.guard)
        this.lastCamp=w.tick+6*HZ
      }
    }

    // Scout before committing. Never substitute a start's occupant or an
    // actual site assignment for the public point, even for an empty slot.
    const map=mapLayout(w.map)
    const starts=map.starts.length?map.starts:map.homes
    if(this.scout && (!w.find(this.scout.id) || w.tick>=this.scout.until || w.sees(team,this.scout.site))){
      intel.checked.set(key(this.scout.site),w.tick)
      this.scout=undefined
    }
    const column=free()
    if(!column.length)return
    // Revisit public sites normally after the finite perimeter sweep.
    const sector=!target && this.perimeter.find(p=>column.some(a=>fights(a) && reachable(a,p)) &&
      (intel.checked.get(key(p))??-Infinity)+60*HZ<w.tick)
    let objective:Pos|undefined=target ?? (sector || this.scout?.site)
    if(!objective){
      let best=Infinity
      for(const p of [...starts,...deposits]){
        if(w.sees(team,p)){intel.checked.set(key(p),w.tick);continue}
        if(!column.some(a=>reachable(a,p)))continue
        const score=(intel.checked.get(key(p))??0)+(starts.some(s=>s===p)?0:1000)+distance(home,p)/32
        if(score<best){best=score;objective=p}
      }
    }
    if(!objective)return
    const point=objective
    const travellers=column.filter(a=>reachable(a,point) && !busy(a,w))
    if(!travellers.length)return
    const armed=travellers.filter(a=>fights(a) && !a.timedLifeMax)
    const mass=fieldStrength(armed)
    const needed=profile==='aggressive'?4:w.tick>240*HZ?4:6
    const contact=enemyArmy.some(e=>travellers.some(a=>distance(e,a)<300))
    const ready=mass>=needed && (armed.length>=3 || w.tick>480*HZ && armed.length>=1)
    if(ready && !contact && this.pushUntil<=w.tick){
      // Do not count distant reinforcements and a lone scout as one group.
      // Assemble at a real occupied position, never a midpoint in a cliff.
      const rally=nearest([...armed],home)
      const nearby=armed.filter(a=>distance(a,rally)<=360)
      if(fieldStrength(nearby)<needed*.8 && w.tick<300*HZ){
        dispatch(travellers,rally)
        return
      }
    }
    if(ready)this.pushUntil=w.tick+24*HZ
    if(!ready && this.pushUntil<=w.tick && !contact && !(target && w.tick>300*HZ)){
      if(target || (!sector && travellers.length<2))return
      const scout=travellers.find(a=>a.id===this.scout?.id) ?? travellers.find(a=>a.flying && !a.hero) ??
        travellers.find(a=>!a.hero && fights(a)) ?? (sector?travellers.find(a=>fights(a)):undefined)
      if(!scout)return
      if(this.scout?.id!==scout.id || this.scout.site!==point)this.scout={id:scout.id,site:point,until:w.tick+60*HZ}
      dispatch([scout],point)
      return
    }
    if(!target && this.scout?.site!==point)this.scout={id:travellers[0].id,site:point,until:w.tick+60*HZ}

    // Screen ranged troops without issuing separate destinations to every
    // unit. The normal move engine handles collision and formation slots.
    const front=travellers.filter(a=>D[a.kind].range<90 && fights(a))
    const rear=travellers.filter(a=>!front.includes(a))
    dispatch(front,point)
    if(front.length && rear.length && distance(home,point)>300){
      const gap=Math.min(80,Math.max(48,Math.min(...rear.map(a=>D[a.kind].range))*.48))
      const d=distance(home,point)
      const behind={x:point.x+(home.x-point.x)*gap/d,y:point.y+(home.y-point.y)*gap/d}
      dispatch(rear,behind)
    }else dispatch(rear,point)
  }
}
