import type {Actor} from '../actor.ts'
import {D,HZ,hyperionPath,CREEP_CELL,type Pos,type Kind} from '../shared.ts'
import {distance} from '../path.ts'
import {isSc2Kind,isSc2ZergKind,SC2_TERRAN_STATS} from '../../units/sc2-terran.ts'
import {hashMix,hashStr} from '../../units/det-math.ts'
import {heroCue,isPresent,isMassive,isSummoned,spawnPoint,temporaryUnit,type HeroHost,type HeroState} from './hero-state.ts'
import type {CampaignSpell} from './sc-hero-skills.ts'

export function combatUnit(b:Actor) {
  return isPresent(b)&&b.mobile&&b.ready&&!b.hero&&!b.factory&&!b.camp&&!b.harvester&&!b.morphTarget&&!b.uncommandable&&
    !b.hidden&&!b.paused&&!b.burrowed&&!isSummoned(b)&&!b.cargoIds.length&&!b.interceptorIds.length&&b.scControlOwner===undefined&&
    !b.scForm && D[b.kind].pop>0 && !b.revival && !b.rootTicks && !b.sacrificeId &&
    !(isSc2Kind(b.kind)&&SC2_TERRAN_STATS[b.kind].cargoCap)
}

function expire(a:Actor) {
  a.noKillCredit=true
  a.finish(true)
  a.accumulateDamage(a.hp+a.shields+a.barrierHp+1,'impact','timeout')
}
function move(a:Actor,p:Pos) {
  a.finish(true)
  a.x=p.x; a.y=p.y
  a.route.reset()
}
function changeTeam(w:HeroHost,b:Actor,team:number) {
  b.finish(true)
  b.sc2Data?.cancelWeaponSwing()
  b.focus=undefined
  b.team=team
  w.invalidateIndex()
  w.updateSight(b)
}
type Batch={team:number,id:string,members:Actor[],radius:number}
type Site={source:Actor,unit:Actor,start:number,id:string,t:CampaignSpell,next:number,wave:number,batch:Batch}
type Mutation={a:Actor,until:number,base:number,form:Actor['scForm']}
type Takeover={caster:Actor,b:Actor,original:number,until:number}
type Flight={a:Actor,caster:Actor,range:number,start:Pos,to:Pos,born:number,life:number}
type Bio={unit:Actor,stacks:{until:number,hp:number,rate:number}[]}

export class CampaignArmy {
  private readonly w:HeroHost
  private readonly states:Map<number,HeroState>
  private readonly groups:Batch[]=[]
  private readonly sites:Site[]=[]
  private readonly forms=new Map<number,Mutation>()
  private readonly control=new Map<number,Takeover>()
  private readonly flights:Flight[]=[]
  private readonly biomass=new Map<number,Bio>()
  constructor(w:HeroHost,states:Map<number,HeroState>){this.w=w;this.states=states}

  private group(team:number,id:string,limit:number,radius=0) {
    const old=this.groups.filter(b=>b.team===team&&b.id===id)
    while(old.length>=limit){
      const first=old.shift()!
      for(const member of first.members)if(member.hp>0)expire(member)
      this.groups.splice(this.groups.indexOf(first),1)
    }
    const batch:Batch={team,id,members:[],radius}
    this.groups.push(batch)
    return batch
  }

  private squad(kind:'scx_ling'|'scx_hunter'|'scx_trooper',batch:Batch,p:Pos,count:number,life:number,hp:number,damage:number) {
    for(let i=0;i<count;i++){
      const u=temporaryUnit(this.w,kind,batch.team,p,life)
      if(!u)continue
      u.hp=u.maxHp=hp
      u.scWeapon={...SC2_TERRAN_STATS[kind].weapons[0],damage}
      batch.members.push(u)
      if(batch.id==='scx_cinder_r'){
        u.uncommandable=true
        u.enqueue({action:'hold'})
      }
    }
  }

  summon(a:Actor,id:string,p:Pos,t:CampaignSpell) {
    const w=this.w
    if(id==='scx_marshal_r'){
      const {start,to}=hyperionPath(a,p,t.power,w.nav.width,w.nav.height)
      const u=w.add('scx_hyperion',a.team,start)
      u.scForm='hyperion';u.uncommandable=true
      // Hidden telegraph phase skips stepActor, so only count time in flight.
      u.timedLifeTicks=u.timedLifeMax=t.seconds*HZ+1
      u.enqueue({action:'hold'})
      u.hidden=true
      this.flights.push({a:u,caster:a,range:t.radius,start,to,born:w.tick+t.secondary*HZ,life:t.seconds*HZ})
      return true
    }
    if(id==='scx_cinder_q'){
      const batch=this.group(a.team,id,1)
      this.squad('scx_trooper',batch,p,t.power,t.seconds,t.secondary,9+t.rank)
      for(const u of batch.members)heroCue(w,a,id,u,'spawn',.56)
      return !!batch.members.length
    }
    const site:Kind=id==='scx_matron_q'?'scx_pod':id==='scx_matron_e'?'scx_tumor':id==='scx_mind_w'?'scx_mine':'scx_emitter'
    const point=spawnPoint(w,site,p)
    if(!point || distance(p,point)>60||!w.sees(a.team,point)||
        w.actors.some(u=>isPresent(u)&&!u.mobile&&distance(u,point)<D[site].r+D[u.kind].r))return false
    const batch=this.group(a.team,id,site==='scx_pod'?2:site==='scx_tumor'?t.power:site==='scx_mine'?3:1,t.radius)
    const unit=w.add(site,a.team,point)
    // Carry the legal spawn, including any collision offset, into cast FX.
    p.x=point.x;p.y=point.y
    unit.uncommandable=true
    batch.members.push(unit)
    if(site==='scx_tumor')unit.hp=unit.maxHp=t.secondary
    if(site==='scx_emitter'){unit.hp=unit.maxHp=t.power;w.refresh()}
    const onCreep=site==='scx_pod'&&w.creep.hasCreepAt(point.x,point.y)&&w.actorsForTeam(a.team).some(u=>
      u.creepRings>0&&distance(u,point)<=(u.creepRings+.5)*CREEP_CELL)
    const delay=site==='scx_pod'?(onCreep?1:2.5):site==='scx_emitter'?3:site==='scx_mine'?1.5:2
    unit.timedLifeMax=unit.timedLifeTicks=site==='scx_tumor'?0x3fffffff:HZ*(site==='scx_mine'?45:site==='scx_pod'?delay+1:t.seconds)+1
    this.sites.push({unit,source:a,id,start:w.tick,t,next:w.tick+delay*HZ,wave:0,batch})
    return true
  }

  exit(a:Actor,b:Actor) {
    return a.team===b.team && b.ready && !b.morphTarget && (b.kind==='scx_tumor' ? b.scCreepRadius>0 :
      isSc2ZergKind(b.kind)&&D[b.kind].building&&!b.timedLifeMax&&b.kind!=='sc2_creep_tumor')
  }

  tunnel(a:Actor,b:Actor,t:CampaignSpell){
    const units=this.w.actorsForTeam(a.team).filter(u=>u!==a&&!u.flying&&combatUnit(u)&&distance(a,u)<=t.radius)
      .sort((u,v)=>distance(a,u)-distance(a,v)||u.id-v.id)
    const dest=spawnPoint(this.w,a.kind,b)
    if(!dest)return false
    move(a,dest)
    let pop=0,count=0
    for(const u of units){
      if(pop+D[u.kind].pop>t.power||count>=t.secondary)continue
      const p=spawnPoint(this.w,u.kind,b)
      if(!p)continue
      move(u,p);pop+=D[u.kind].pop;count++
      this.w.emit('ready',u,undefined,'impact','jump')
    }
    return true
  }

  clones(a:Actor,b:Actor,id:string,t:CampaignSpell){
    const mirror=id==='scx_oracle_w'
    const batch=this.group(a.team,id,1)
    for(let i=0;i<t.power;i++){
      const u=temporaryUnit(this.w,b.kind,a.team,b,t.seconds)
      if(!u)continue
      // A Dehaka copy is neither a second hero nor a source of resurrection or XP.
      this.states.delete(u.id);u.hero=false
      u.scIllusion=true;u.sc2Data=undefined
      u.energy=u.maxEnergy=0
      if(mirror){
        u.maxHp=b.maxHp;u.hp=b.hp
        u.shields=b.shields;u.maxShields=b.maxShields
        u.scDamageScale=t.secondary/100
        heroCue(this.w,a,id,u,'spawn',.9)
      }else{
        const bonus=this.states.get(a.id)?.bonuses
        const str=bonus?.str??0,agi=bonus?.agi??0
        u.hp=u.maxHp=Math.round((D[a.kind].hp+25*str)*.45)
        u.scWeapon={id:'scx_ram_echo',name:'原始分身',damage:(D[a.kind].damage+str)*t.secondary/100,attacks:1,
          range:48,cd:2.1/(1+.02*(11+agi)),target:'ground',upgradeGroup:'none'}
        u.ugcArmorDelta=.3*agi
        heroCue(this.w,a,id,u,'spawn',.68)
      }
      batch.members.push(u)
    }
    return !!batch.members.length
  }

  controlUnit(a:Actor,b:Actor,seconds:number){
    for(const row of this.control.values())if(row.caster===a)this.release(row.b)
    this.clearBio(b)
    const original=b.team
    this.control.set(b.id,{caster:a,b,original,until:this.w.tick+seconds*HZ})
    b.scControlOwner=original
    changeTeam(this.w,b,a.team)
  }
  release(b:Actor) {
    const row=this.control.get(b.id)
    if(!row)return
    this.control.delete(b.id);b.scControlOwner=undefined
    if(b.hp>0&&b.team===row.caster.team)changeTeam(this.w,b,row.original)
  }

  death(a:Actor){
    if(a.scIllusion)heroCue(this.w,a,a.scWeapon?.id==='scx_ram_echo'?'scx_ram_r':'scx_oracle_w',a,'expire',.9)
    this.release(a)
    for(const c of this.control.values())if(c.caster===a)this.release(c.b)
    this.biomass.delete(a.id)
  }

  transform(a:Actor,t:CampaignSpell,form:NonNullable<Actor['scForm']>){
    const dragoon=form==='dragoon',odin=form==='odin',brute=form==='brutalisk'
    if(!odin&&!dragoon)this.clearBio(a)
    const base=a.maxHp
    this.forms.set(a.id,{a,until:this.w.tick+t.seconds*HZ,base,form})
    a.scForm=form
    if(!odin&&!dragoon){
      const max=brute?1250:1000
      a.hp=max*a.hp/a.maxHp;a.maxHp=max
      a.finish(true);a.sc2Data?.cancelWeaponSwing()
      a.speedBonus=105/Math.max(1,D[a.kind].speed)
    }
    const damage=odin?D[a.kind].damage+t.secondary:dragoon?D[a.kind].damage+7:brute?52:45
    a.scWeapon={id:'scx_'+form,name:odin?'奥丁重炮':dragoon?'相位炮':brute?'莽兽利爪':'利维坦酸液',
      damage,attacks:1,range:odin?235:dragoon?t.power:brute?48:180,cd:odin?1.9:dragoon?t.secondary:1.5,
      target:brute?'ground':'both',upgradeGroup:'none'}
  }

  bioRate(a:Actor){return this.biomass.get(a.id)?.stacks.reduce((v,s)=>v+s.rate,0)??0}
  private clearBio(a:Actor,now=Infinity){
    const v=this.biomass.get(a.id)
    if(!v)return
    for(let i=v.stacks.length-1;i>=0;i--)if(v.stacks[i].until<=now){
      const boost=v.stacks.splice(i,1)[0].hp
      a.maxHp=Math.max(1,a.maxHp-boost)
      if(a.hp>0)a.hp=Math.max(1,a.hp-boost)
    }
    if(!v.stacks.length)this.biomass.delete(a.id)
  }
  recycle(source:Actor,dead:Actor,t:CampaignSpell) {
    const target=this.w.actorsForTeam(source.team).filter(b=>combatUnit(b)&&distance(b,dead)<=t.radius&&
      (this.biomass.get(b.id)?.stacks.length??0)<3).sort((a,b)=>distance(a,dead)-distance(b,dead)||a.id-b.id)[0]
    if(!target)return
    const v=this.biomass.get(target.id)??{unit:target,stacks:[] as {until:number,hp:number,rate:number}[]}
    v.stacks.push({until:this.w.tick+t.seconds*HZ,hp:t.power,rate:t.secondary/100})
    this.biomass.set(target.id,v)
    target.maxHp+=t.power;target.hp+=t.power
    this.w.emitSpell(source,'scx_mind_e',target,.6,14,target,'hit',target)
  }

  step(detonate:(site:Site)=>boolean) {
    const w=this.w
    for(const [id,c] of this.control){
      if(c.until<=w.tick||!c.b.hp||!c.caster.hp||w.defeatedTeams.has(c.caster.team))this.release(c.b)
    }
    for(const b of this.biomass.values())this.clearBio(b.unit,b.unit.hp>0?w.tick:Infinity)
    for(const [id,v] of this.forms){
      const a=v.a
      if(w.tick<v.until&&a.hp>0)continue
      if(a.hp>0&&!a.hero){
        a.hp=Math.max(1,v.base*a.hp/a.maxHp);a.maxHp=v.base
        a.route.reset()
      }
      a.speedBonus=1
      a.scWeapon=undefined;a.scForm=undefined
      if(a.hp>0)heroCue(w,a,v.form==='odin'?'scx_bastion_r':v.form==='dragoon'?'scx_weaver_r':'scx_mind_r',a,'expire',.56)
      this.forms.delete(id)
    }
    for(let i=this.flights.length-1;i>=0;i--){
      const f=this.flights[i],u=f.a
      if(u.hp<=0){this.flights.splice(i,1);continue}
      if(f.born>w.tick)continue
      if(u.hidden){
        u.hidden=false;w.emit('ready',u)
        heroCue(w,f.caster,'scx_marshal_r',u,'spawn',.78)
      }
      const fraction=Math.min(1,(w.tick-f.born)/f.life)
      u.x=f.start.x+(f.to.x-f.start.x)*fraction;u.y=f.start.y+(f.to.y-f.start.y)*fraction
      const b=w.find(f.caster.focus)
      const target=b&&w.canTarget(u.team,b)&&w.isEnemy(u.team,b.team)&&distance(u,b)<=f.range+D[b.kind].r?b:undefined
      if(u.order?.target!==target?.id){u.finish(true);u.enqueue(target?{action:'attack',target:target.id}:{action:'hold'})}
    }
    for(let i=this.sites.length-1;i>=0;i--){
      const site=this.sites[i],{unit:u,source:a,id,t,batch}=site
      if(!isPresent(u)){this.sites.splice(i,1);continue}
      if(site.next>w.tick)continue
      if(u.kind==='scx_tumor'){
        u.scCreepRadius=t.radius
      }else if(u.kind==='scx_mine'){
        u.cloaked=true
        if(!detonate(site))continue
        expire(u)
      }else if(u.kind==='scx_pod'){
        this.squad('scx_ling',batch,u,t.power,t.seconds,t.secondary,6+t.rank)
        w.emitSpell(a,id,u,.55,42,u,'hit',u);expire(u)
      }else{
        const before=batch.members.length
        this.squad('scx_ling',batch,u,4,12,105,8)
        this.squad('scx_hunter',batch,u,1,12,205,16)
        if(batch.members.length>before)w.emitSpell(a,id,u,.65,65,u,'hit',u)
        if(++site.wave<t.secondary){site.next+=5*HZ;continue}
      }
      this.sites.splice(i,1)
    }
    for(let i=this.groups.length-1;i>=0;i--){
      const g=this.groups[i]
      g.members=g.members.filter(u=>u.hp>0)
      if(!g.members.length){this.groups.splice(i,1);continue}
      if(g.id!=='scx_cinder_r'||w.tick%5)continue
      const site=g.members.find(u=>u.kind==='scx_emitter')
      for(const unit of g.members){
        if(!unit.mobile)continue
        const anchor=site??unit
        const enemy=w.actors.filter(b=>isPresent(b)&&w.isEnemy(unit.team,b.team)&&w.canTarget(unit.team,b)&&
          (!b.flying||unit.kind==='scx_hunter')&&distance(anchor,b)<=g.radius).sort((x,y)=>distance(unit,x)-distance(unit,y)||x.id-y.id)[0]
        if(enemy&&unit.order?.target!==enemy.id){unit.finish(true);unit.enqueue({action:'attack',target:enemy.id})}
        else if(!enemy&&site&&distance(site,unit)>55&&unit.order?.action!=='move'){
          unit.finish(true);unit.enqueue({action:'move',x:site.x,y:site.y})
        }else if(!enemy&&unit.order?.action==='attack'){
          unit.finish(true);unit.enqueue({action:'hold'})
        }
      }
    }
  }

  stateHash(h:number) {
    const mix=(...vs:number[])=>{for(const n of vs)h=hashMix(h,n)}
    for(const g of this.groups){h=hashStr(h,g.id);mix(g.team,...g.members.map(a=>a.id))}
    for(const s of this.sites)mix(s.source.id,s.unit.id,s.t.rank,s.next,s.wave)
    for(const v of this.forms.values()){mix(v.a.id,v.until,v.base);h=hashStr(h,v.form??'')}
    for(const c of this.control.values())mix(c.caster.id,c.b.id,c.original,c.until)
    for(const f of this.flights)mix(f.a.id,f.caster.id,f.born,f.start.x*16,f.start.y*16,f.to.x*16,f.to.y*16)
    for(const v of this.biomass.values())for(const s of v.stacks)mix(v.unit.id,s.hp,s.until)
    return h
  }
}
