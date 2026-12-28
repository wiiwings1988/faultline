import {D,HZ,NEUTRAL_TEAM,mapLayout,stormRegion,wallRadius,type Kind,type Pos} from '../shared.ts'
import {SC2_TERRAN_STATS,isSc2Kind} from '../../units/sc2-terran.ts'
import {WC3_UNIT_SPECS} from '../../units/wc3-catalog.ts'
import {distance} from '../path.ts'
import type {Actor} from '../actor.ts'
import type {World} from '../world.ts'
import type {Sc2Engine} from '../sc2-economy.ts'

export type Expansion = {point:Pos,builder:number,until:number}
type Flight = {
  ship:number, passengers:number[], pickup:Pos, target:Pos, builder?:number,
  phase:'collect'|'board'|'cross'|'return', until:number, landing?:Pos,
}
const point=(p:Pos)=>({x:p.x,y:p.y})
const deck=(kind:Kind)=>isSc2Kind(kind) ? SC2_TERRAN_STATS[kind].cargoSize ?? 1 : kind==='medic' ? 1 : 2
export function transport(a:Actor){
  return a.flying && ['wc3_nzep','sc2_medivac','sc2_overlord','sc2_warp_prism'].includes(a.kind)
}

// Survey only immutable, public terrain. Using the live Navigation.free
// here would let an unseen building change which island the AI scouts.
export function surveyIslands(width:number,height:number,walkable:(p:Pos,r:number)=>boolean){
  const cols=Math.ceil(width/16),rows=Math.ceil(height/16)
  const labels=new Int32Array(cols*rows),queue=new Int32Array(labels.length)
  for(let y=1;y<rows;y++)for(let x=1;x<cols;x++){
    if(walkable({x:x*16,y:y*16},16))labels[x+y*cols]=-1
  }
  let next=0
  for(let i=0;i<labels.length;i++){
    if(labels[i]!==-1)continue
    let n=1
    queue[0]=i
    labels[i]=++next
    const visit=(k:number)=>{
      if(labels[k]===-1){labels[k]=next;queue[n++]=k}
    }
    for(let j=0;j<n;j++){
      const k=queue[j]
      visit(k-1);visit(k+1);visit(k-cols);visit(k+cols)
    }
  }
  // Public mines and shops can have non-walkable centres.
  return (p:Pos)=>{
    const x=Math.round(p.x/16),y=Math.round(p.y/16)
    for(let d=0;d<=8;d++){
      for(let z=Math.max(1,y-d);z<=Math.min(rows-1,y+d);z++){
        for(let u=Math.max(1,x-d);u<=Math.min(cols-1,x+d);u++){
          const c=labels[u+z*cols]
          if(c>0)return c
        }
      }
    }
    return 0
  }
}

const regions=new WeakMap<World,ReturnType<typeof surveyIslands>>()
export function localFleet(w:World){
  if(w.map!=='local')return
  const region=stormRegion('local')
  let sector=regions.get(w)
  if(!sector){
    sector=surveyIslands(region.size.width,region.size.height,region.walkable)
    regions.set(w,sector)
  }
  const starts=mapLayout(w.map).starts
  if(new Set([...starts,...region.vents].map(sector).filter(Boolean)).size<2)return
  const labs=w.localCrosscraft?.neutrals.filter(p=>p.kindId==='wc3_ngad' && p.role==='service') ?? []
  return new IslandFleet(sector,region.walkable,starts,labs)
}

function move(w:World,engine:Sc2Engine,a:Actor,p:Pos){
  const o=a.order
  if(o?.action==='move' && o.x!==undefined && o.y!==undefined && distance({x:o.x,y:o.y},p)<24 &&
     w.tick%(10*HZ)!==0)return
  engine.issue({ids:[a.id],action:'move',x:p.x,y:p.y},a.team)
}

export class IslandFleet {
  readonly sector:(p:Pos)=>number
  private readonly walkable:(p:Pos,r:number)=>boolean
  private readonly starts:readonly Pos[]
  private readonly labs:readonly Pos[]
  private readonly visited=new Map<Pos,number>()
  private flight?:Flight
  private buyer?:number
  private firstSortie=false
  private nextLaunch=0
  readonly assigned=new Set<number>()
  reserve?:Kind
  train?:Kind
  canExpand=false

  constructor(sector:(p:Pos)=>number,walkable:(p:Pos,r:number)=>boolean,starts:readonly Pos[],labs:readonly Pos[]){
    this.sector=sector
    this.walkable=walkable
    this.starts=starts
    this.labs=labs
  }

  across(a:Pos,b:Pos){
    return this.sector(a)!==this.sector(b)
  }

  private lab(w:World,engine:Sc2Engine,team:number,home:Actor,units:Actor[],army:Actor[]){
    const lab=this.labs.filter(p=>!this.across(p,home)).sort((a,b)=>distance(a,home)-distance(b,home))[0]
    if(!lab || army.length<2)return false
    const opening=WC3_UNIT_SPECS.wc3_nzep.stockStartSec*HZ
    if(w.tick<opening-45*HZ)return false
    this.reserve='wc3_nzep'
    if(w.tick<opening-14*HZ)return true
    const eligible=units.filter(a=>a.mobile && !a.flying && !a.uncommandable && !a.timedLifeMax &&
      !a.morphTarget && !w.heroes.casting(a) && a.order?.action!=='build' && !this.across(a,lab))
    const buyer=eligible.find(a=>a.id===this.buyer) ??
      eligible.filter(a=>army.includes(a)).sort((a,b)=>distance(a,lab)-distance(b,lab))[0]
    if(!buyer)return true
    this.buyer=buyer.id
    this.assigned.add(buyer.id)
    const vendor=w.actorsForTeam(NEUTRAL_TEAM).find(a=>a.kind==='wc3_ngad' && distance(lab,a)<32 && w.sees(team,a))
    const offer=vendor && w.heroes.snapshot(buyer,team)?.actions.find(a=>a.id==='hero:buy:'+vendor.id+':wc3_nzep')
    if(!offer)move(w,engine,buyer,lab)
    else if(!offer.disabled && !offer.cd){
      engine.issue({ids:[buyer.id],action:'ability',ability:offer.id},team)
      if(w.actorsForTeam(team).some(a=>a.kind==='wc3_nzep' && a.hp>0)){
        this.reserve=undefined
        this.buyer=undefined
      }
    }
    return true
  }

  private objective(w:World,team:number,home:Actor,known:Map<number,Pos>,bases:Actor[]){
    const away=(p:Pos)=>this.across(p,home) && !bases.some(b=>distance(p,b)<400)
    const target=[...known.values()].filter(away).sort((a,b)=>distance(home,a)-distance(home,b))[0]
    if(target)return target
    for(const p of this.starts)if(w.sees(team,p))this.visited.set(p,w.tick)
    return this.starts.filter(p=>away(p) && !w.sees(team,p) && (this.visited.get(p)??-Infinity)+80*HZ<w.tick)
      .sort((a,b)=>distance(home,a)-distance(home,b))[0]
  }

  // The ordinary unload command searches around a point south of the
  // carrier. Choose a clear bank on the intended landmass for that point.
  private pad(target:Pos,near:Pos,visible:Actor[],pickup=false){
    let best:Pos|undefined,score=Infinity
    const region=this.sector(target)
    for(let i=-5;i<=5;i++)for(let j=-5;j<=5;j++){
      const p={x:target.x+i*56,y:target.y+j*56}
      const gap=distance(p,target)
      if(gap>(pickup?226:300) || gap<100 || !this.walkable(p,52) || this.sector(p)!==region)continue
      if(visible.some(a=>!a.mobile && !a.flying && !a.uprooted && distance(a,p)<(a.resource?.radius??wallRadius(a.kind))+54))continue
      const rank=distance(p,near)+Math.abs(gap-(pickup?156:220))*.75
      if(rank<score){score=rank;best=p}
    }
    return best
  }

  step(w:World,engine:Sc2Engine,team:number,bases:Actor[],ready:Actor[],army:Actor[],known:Map<number,Pos>,
    visible:Actor[],enemies:Actor[],expansion:Expansion|undefined,macroOnly:boolean){
    this.assigned.clear()
    this.reserve=this.train=undefined
    this.canExpand=false
    const home=bases[0]
    if(!home)return
    let flight=this.flight
    const ship=ready.find(a=>a.id===flight?.ship && transport(a)) ??
      ready.find(a=>a.kind==='wc3_nzep') ?? ready.find(transport)
    if(flight && flight.ship!==ship?.id)this.flight=flight=undefined
    if(!ship){
      if(!this.lab(w,engine,team,home,ready,army) && army.length>=3){
        const race=w.teamRaces[team]
        if(race==='terran')this.train='sc2_medivac'
        if(race==='protoss')this.train='sc2_warp_prism'
      }
      return
    }
    this.assigned.add(ship.id)
    const goal=macroOnly ? undefined : this.objective(w,team,home,known,bases)
    const worker=expansion && ready.find(a=>a.id===expansion.builder && this.across(a,expansion.point))
    this.canExpand=!flight && (this.firstSortie || !goal)
    if(!flight){
      if(w.tick<this.nextLaunch)return
      const target=worker && expansion ? expansion.point : goal
      if(!target)return
      const origin=worker ?? home
      const squad=army.filter(a=>!a.flying && !a.timedLifeMax && !a.burrowed && !a.focus && !a.castAbility &&
        a.kind!=='sc2_siege_tank_sieged' && !w.heroes.casting(a) && !this.across(a,origin))
        .sort((a,b)=>Number(!!b.hero)-Number(!!a.hero) || distance(a,origin)-distance(b,origin))
      if(!worker && squad.length<3)return
      const pickup=this.pad(home,worker??squad[0]??home,visible,true)
      if(!pickup)return
      let capacity=isSc2Kind(ship.kind) ? SC2_TERRAN_STATS[ship.kind].cargoCap ?? 0 : 0
      const passengers:number[]=[]
      for(const a of worker?[worker,...squad]:squad){
        if(deck(a.kind)>capacity)continue
        capacity-=deck(a.kind)
        passengers.push(a.id)
        if(passengers.length>=(worker?4:7))break
      }
      if(!passengers.length || worker && !passengers.includes(worker.id))return
      this.flight=flight={target:point(target),pickup,ship:ship.id,passengers,builder:worker?.id,
        phase:'collect',until:w.tick+HZ*100}
    }
    const {pickup,passengers,builder}=flight
    const action=(ability:string)=>engine.issue({ids:[ship.id],action:'ability',ability},team)
    const mission=flight
    const recall=()=>{
      mission.phase='return'
      if(distance(ship,pickup)>36)move(w,engine,ship,pickup)
      else{
        if(ship.cargoIds.length)action('unload_all')
        if(!ship.cargoIds.length)this.flight=undefined
        this.nextLaunch=w.tick+5*HZ
      }
    }
    if(flight.phase==='return' || w.tick>flight.until || builder && expansion?.builder!==builder){recall();return}
    if(flight.phase==='collect' || flight.phase==='board'){
      for(const id of passengers)this.assigned.add(id)
      if(flight.phase==='collect'){
        if(distance(ship,pickup)>26){move(w,engine,ship,pickup);return}
        flight.phase='board'
        flight.until=w.tick+16*HZ
      }
      const waiting=passengers.map(id=>w.find(id)).filter((a):a is Actor=>!!a)
      if(waiting.length && w.tick<flight.until){
        const ids=waiting.filter(a=>a.order?.action!=='load' || a.order.target!==ship.id).map(a=>a.id)
        if(ids.length)engine.issue({ids,action:'load',target:ship.id},team)
        return
      }
      if(!ship.cargoIds.length || builder && !ship.cargoIds.includes(builder)){recall();return}
      flight.phase='cross'
      flight.until=w.tick+HZ*165
    }
    if(!ship.cargoIds.length){this.flight=undefined;return}
    if(!builder && w.sees(team,flight.target) &&
       !enemies.some(a=>!a.camp && distance(a,mission.target)<465)){
      // A public starting location may be empty. Keep passengers aboard.
      if(!goal){recall();return}
      flight.target=point(goal)
      flight.landing=undefined
    }
    const target=flight.target
    if(!flight.landing && distance(ship,target)>310){move(w,engine,ship,target);return}
    const pad=flight.landing??this.pad(target,ship,visible)
    if(!pad){recall();return}
    flight.landing=pad
    const above={x:pad.x,y:pad.y-D[ship.kind].r-18}
    if(distance(ship,above)>24){move(w,engine,ship,above);return}
    if(!w.sees(team,pad))return
    const fighters=ship.cargoIds.filter(id=>id!==builder)
    action('unload_all')
    if(ship.cargoIds.length)return
    if(fighters.length)engine.issue({ids:fighters,action:'advance',...target},team)
    if(builder)engine.issue({ids:[builder],action:'move',...target},team)
    this.firstSortie=true
    this.nextLaunch=w.tick+12*HZ
    this.flight=undefined
    move(w,engine,ship,pickup)
  }
}
