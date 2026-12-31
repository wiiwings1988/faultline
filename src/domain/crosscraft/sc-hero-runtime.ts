import type {Actor} from '../actor.ts'
import type {HeroView} from '../../units/sc-hero-catalog.ts'
import type {Talent} from './abilities.ts'
import type {SpellChannels} from './hero-channels.ts'
import {campaignSpell,formId,slotId,type CampaignSpell} from './sc-hero-skills.ts'
import {CampaignArmy,combatUnit} from './sc-hero-army.ts'
import {heroCue,isBiological,isPresent,isMassive,isUndead,isSummoned,spawnPoint,type HeroState,type HeroHost} from './hero-state.ts'
import {CAST_EXTENTS,D,HZ,hasRelief,stormRegion,type Pos,type Command} from '../shared.ts'
import {distance} from '../path.ts'
import {isSc2ZergKind,isSc2Kind,SC2_TERRAN_STATS} from '../../units/sc2-terran.ts'
import {hashMix,hashStr} from '../../units/det-math.ts'
import {deterministicUnitFloat} from '../sc2-data/state.ts'

interface Links {
  channels:SpellChannels
  magic:(a:Actor)=>boolean
  damage:(a:Actor,b:Actor,n:number,id:string)=>void
  stun:(a:Actor,time:number)=>number
  slow:(a:Actor,secs:number,move:number,attack:number)=>void
  heal:(a:Actor,n:number)=>void
  shield:(a:Actor,power:number,time:number)=>void
  immune:(a:Actor,time:number)=>void
  cleanse:(a:Actor)=>void
  blocked:(a:Actor)=>boolean
}
type Pending={a:Actor,id:string,t:CampaignSpell,at:Pos,team:number,next:number,period:number,left:number,b?:Actor}
type Transit={a:Actor,id:string,t:CampaignSpell,from:Pos,to:Pos,start:number,end:number,target?:Actor,struck?:Set<number>}
type Scan={until:number,signals:Pos[]}
const cdKey=(id:string)=>'hero:cast:'+slotId(id)
const point=(a:Pos):Pos=>({x:a.x,y:a.y})
const orderBy=(p:Pos)=>(a:Actor,b:Actor)=>distance(p,a)-distance(p,b)||a.id-b.id
const cdr=(a:Actor,id:string)=>a.abilityCds.get(cdKey(id))??0
const isFort=(a:Actor)=>D[a.kind].building
function offset(a:Pos,b:Pos,length:number){
  const d=distance(a,b)
  return d<.01?point(a):{x:a.x+(b.x-a.x)*length/d,y:a.y+(b.y-a.y)*length/d}
}

// The campaign layer borrows Warcraft's command queue, channel cancellation,
// damage, immunity and XP. Every schedule below is expressed in simulation ticks.
export class CampaignHeroes {
  private readonly w:HeroHost
  private readonly states:Map<number,HeroState>
  private readonly fx:Links
  private readonly army:CampaignArmy
  private readonly pending:Pending[]=[]
  private readonly transit=new Map<number,Transit>()
  private readonly scans =new Map<number,Scan>()
  private readonly broadcast=new Set<number>()
  private readonly fury=new Map<number,{count:number,drop:number}>()
  private readonly overdrive=new Map<number,{end:number,t:CampaignSpell}>()
  private readonly spinning=new Set<number>()
  private readonly cloak=new Set<number>()
  private readonly stormHits=new Map<number,number>()
  private readonly stationary=new Map<number,number>()
  private readonly rateAura=new Map<number,number>()
  private readonly poisonHit=new Map<number,number>()

  constructor(world:HeroHost,states:Map<number,HeroState>,effects:Links){
    this.w=world;this.states=states;this.fx=effects
    this.army=new CampaignArmy(world,states)
  }
  private learned(a:Actor,id:string){
    const rank=this.states.get(a.id)?.ranks.get(id)
    return rank ? campaignSpell(id,rank) : undefined
  }
  private cooldown(a:Actor,id:string,t:CampaignSpell){
    if(a.team===0&&this.w.cheats?.freeCast)return
    a.abilityCds.set(cdKey(id),Math.round(t.cooldown*HZ))
  }
  private hit(a:Actor,id:string,p:Pos,r:number,b?:Actor,sec=.45,origin:Pos=a) {
    this.w.emitSpell(a,id,p,sec,r,b,'hit',origin)
  }
  private enemy(a:Actor,b:Actor){
    return isPresent(b)&&this.w.isEnemy(a.team,b.team)&&this.fx.magic(b)
  }
  private area(a:Actor,p:Pos,r:number,ground=false,buildings=false){
    return this.w.actors.filter(b=>this.enemy(a,b)&&(!ground||!b.flying)&&(buildings||!isFort(b))&&distance(b,p)<=r)
  }
  private blast(a:Actor,id:string,targets:Actor[],amount:(b:Actor)=>number,limit=6,cap=Infinity) {
    let total=0
    const values=targets.map(b=>{const n=amount(b);total+=n;return n})
    const factor=Math.min(1,limit/Math.max(1,targets.length),cap/Math.max(1,total))
    targets.forEach((b,i)=>this.fx.damage(a,b,values[i]*factor,id))
  }
  private line(a:Actor,to:Pos,width:number,ground:boolean,buildings=false){
    const d=Math.max(.01,distance(a,to)),dx=(to.x-a.x)/d,dy=(to.y-a.y)/d
    return this.area(a,a,d+width,ground,buildings).filter(b=>{
      const x=b.x-a.x,y=b.y-a.y,along=dx*x+dy*y
      return along>=0&&along<=d&&Math.abs(dy*x-dx*y)<=width
    }).sort((u,v)=>(u.x-v.x)*dx+(u.y-v.y)*dy||u.id-v.id)
  }
  private slide(b:Actor,from:Pos,amount:number) {
    if(isFort(b)||b.flying||isMassive(b)||b.invulnerable)return
    const d=distance(b,from)
    for(let n=amount;Math.abs(n)>3;n-=Math.sign(n)*4){
      const p=offset(from,b,d+n),r=D[b.kind].r
      if(p.x<r||p.y<r||p.x>this.w.nav.width-r||p.y>this.w.nav.height-r||!this.w.nav.clear(b,p,[],r))continue
      b.x=p.x;b.y=p.y;b.route.reset();return
    }
  }
  private schedule(a:Actor,id:string,t:CampaignSpell,at:Pos,delay:number,left=1,period=delay,b?:Actor) {
    this.pending.push({a,id,t,at:point(at),team:a.team,next:this.w.tick+Math.round(delay*HZ),
      period:Math.max(1,Math.round(period*HZ)),left,b})
  }

  action(a:Actor,id:string,t:CampaignSpell):CampaignSpell {
    if(id==='scx_bastion_w'&&this.overdrive.has(a.id)||id==='scx_shade_e'&&this.cloak.has(a.id))
      return {...t,name:'关闭'+t.name,wind:0,mana:0,cooldown:0}
    return t
  }
  blocked(a:Actor,id:string) {
    if(id==='scx_oracle_r'&&a.shields<30)return '需要至少 30 点护盾'
    if(a.scInTransit)return '位移中'
    if((id==='scx_bastion_r'&&a.scForm==='odin')||(id==='scx_weaver_r'&&a.scForm==='dragoon'))return '已经变身'
    if(id.startsWith('scx_')&&formId(slotId(id),a.scForm)!==id)return '形态已改变'
  }
  valid(a:Actor,id:string,t:Talent,cmd:Command):boolean{
    const w=this.w
    if(this.blocked(a,id)||!this.states.get(a.id)?.ranks.has(slotId(id))||t.aim==='passive')return false
    if(t.aim==='self')return true
    if(t.aim==='point'){
      const p={x:cmd.x!,y:cmd.y!}
      if(!Number.isFinite(p.x)||!Number.isFinite(p.y)||p.x<0||p.y<0||p.x>w.nav.width||p.y>w.nav.height||!w.sees(a.team,p))return false
      const d=distance(a,p)
      // Shift orders are resumed without append at the actual cast origin.
      const queued=cmd.append && a.mobile && a.order && a.order.action!=='hold'
      if(id==='scx_flicker_q')return (!!queued || d>=t.power) && w.nav.clear(p,p,[],D[a.kind].r)
      if(!queued && ['scx_marshal_q','scx_marshal_r','scx_oracle_r','scx_vow_q'].includes(id)&&d<1)return false
      if(id==='scx_thorn_q'||id==='scx_vow_q')return w.nav.clear(p,p,[],D[a.kind].r)
      return true
    }
    const b=w.find(cmd.target)
    if(!b||!isPresent(b)||!b.ready)return false
    if(t.aim==='ally'){
      if(!w.isAlly(a.team,b.team)||!w.sees(a.team,b))return false
      switch(id){
        case 'scx_matron_w':return b!==a&&isBiological(b)&&!isUndead(b)&&b.hp<b.maxHp&&(!isFort(b)||b.team===a.team)
        case 'scx_matron_r':return this.army.exit(a,b)
        case 'scx_mind_q':return b.mobile&&!b.harvester&&!b.scIllusion
        case 'scx_mind_r':return b.team===a.team&&combatUnit(b)&&isSc2ZergKind(b.kind)&&!b.sc2Data?.cliffJump
        case 'scx_oracle_w':return combatUnit(b)
      }
      return false
    }
    if(isFort(b)||!this.enemy(a,b)||!w.canTarget(a.team,b))return false
    switch(id) {
      case 'scx_shade_q':return b.scForm!=='odin'&&b.scForm!=='dragoon'&&!(isSc2Kind(b.kind)&&SC2_TERRAN_STATS[b.kind].attributes.includes('Mechanical'))
      case 'scx_shade_w':return combatUnit(b)&&!isMassive(b)&&!b.godMode&&D[b.kind].pop<=(t as CampaignSpell).power
      case 'scx_ram_q':return !b.flying&&w.nav.clear(a,b,[],4)
      case 'scx_flicker_w':case 'scx_weaver_q':return !b.flying
      case 'scx_oracle_e':return b.energy>0
      case 'scx_weaver_dq':case 'scx_weaver_dw':return true
    }
    return false
  }

  private beginMove(a:Actor,id:string,t:CampaignSpell,p:Pos,target?:Actor){
    const w=this.w
    const b=target??(id==='scx_thorn_q'?this.area(a,p,CAST_EXTENTS.scx_thorn_q.acquire,true).filter(u=>w.canTarget(a.team,u)&&distance(a,u)<=t.range+D[u.kind].r).sort(orderBy(p))[0]:undefined)
    const to=spawnPoint(w,a.kind,b??p,a)
    if(!to||distance(to,b??p)>D[a.kind].r+(b?D[b.kind].r:0)+40||
       id!=='scx_thorn_q'&&!w.nav.clear(a,to,[],D[a.kind].r))return false
    // Path contacts are resolved as the hero actually reaches the unit.
    a.scInTransit=true
    // Project the same legal landing point used by the seven simulation steps.
    p.x=to.x;p.y=to.y
    a.route.reset()
    this.transit.set(a.id,{a,id,t,from:point(a),to,start:w.tick,end:w.tick+7,target:b})
    return true
  }

  private strikeStun(a:Actor,id:string,t:CampaignSpell,b:Actor) {
    const before=b.damage
    this.fx.damage(a,b,t.power,id)
    if(b.damage>before)heroCue(this.w,a,id,b,'recipient',.28)
    if(isMassive(b))this.fx.slow(b,t.seconds,.30,0)
    else this.fx.stun(b,b.hero?t.secondary:t.seconds)
  }
  private progress(move:Transit){
    const {a,id,t,from,to,start,end,target:b}=move,w=this.w
    const stop=!isPresent(a)||this.fx.blocked(a)
    if(!stop){
      const last=point(a)
      const frac=Math.min(1,(w.tick-start)/(end-start))
      a.x=from.x+(to.x-from.x)*frac;a.y=from.y+(to.y-from.y)*frac
      if(id==='scx_vow_q'){
        const struck=move.struck??=new Set<number>()
        const span=distance(last,a)
        const start=distance(from,last),stop=distance(from,a),length=Math.max(.001,distance(from,to))
        for(const u of this.area(a,a,t.radius+span,true).sort(orderBy(last))){
          if(struck.size>=5)break
          const along=((u.x-from.x)*(to.x-from.x)+(u.y-from.y)*(to.y-from.y))/length
          // A unit walking into the wake is no longer crossing the charge.
          if(struck.has(u.id)||along<start||along>stop||distance(offset(from,to,along),u)>t.radius)continue
          struck.add(u.id)
          this.strikeStun(a,id,t,u)
        }
      }
    }
    if(!stop&&w.tick<end)return
    this.transit.delete(a.id);a.scInTransit=false
    w.nav.constrain(a,D[a.kind].r)
    if(stop){
      w.emitSpell(a,id,a,0,0,undefined,'end',a,undefined,undefined,true,{spellArt:'expire'})
      return
    }
    if(id==='scx_thorn_q'){
      if(b&&this.enemy(a,b)&&distance(a,b)<D[b.kind].r+D[a.kind].r+45){
        const before=b.damage
        this.fx.damage(a,b,t.power,id)
        if(b.damage>before)heroCue(w,a,id,b,'recipient',.32)
      }
    }
    if(id==='scx_weaver_q')for(const u of this.area(a,a,t.radius,true).sort(orderBy(a)).slice(0,4))this.strikeStun(a,id,t,u)
    // The actor's landing point may differ from the old lock position.
    // Only a confirmed contact gets the separate recipient cue.
    this.hit(a,id,a,t.radius,undefined,.4,from)
  }

  cast(a:Actor,id:string,t:CampaignSpell,b:Actor,p:Pos):boolean{
    const w=this.w,fx=this.fx,x=t.power,y=t.secondary,r=t.radius,sec=t.seconds
    const dmg=(u:Actor,n:number)=>fx.damage(a,u,n,id)
    const signature=()=>hashMix(hashMix(hashMix(a.id,t.rank),Math.round(p.x*16)),Math.round(p.y*16))
    const channel=(finish:()=>void,signal?:Pos)=>fx.channels.begin(a,id,sec,{signature,signal,finish:ok=>{if(ok)finish()}})
    const restore=(u:Actor,n:number)=>{
      const hp=u.hp
      fx.heal(u,n/2)
      if(u.hp>hp)heroCue(w,a,id,u,'recipient',.6)
      this.schedule(a,id,t,u,1,4,1,u)
    }
    switch(id) {
      case 'scx_marshal_q': {
        const to=offset(a,p,t.range)
        this.line(a,to,r,false).slice(0,5).forEach((u,i)=>{
          let amount=x
          for(let j=0;j<i;j++)amount*=1-y/100
          const before=u.damage
          dmg(u,amount)
          if(u.damage>before)heroCue(w,a,id,u,'pulse',.32)
        })
        p.x=to.x;p.y=to.y
        break
      }
      case 'scx_marshal_w':
        this.schedule(a,id,t,p,0,Math.round(sec*HZ),1/HZ)
        break
      case 'scx_marshal_r':case 'scx_cinder_q':case 'scx_cinder_r':
      case 'scx_matron_q':case 'scx_matron_e':case 'scx_mind_w':
        return this.army.summon(a,id,p,t)
      case 'scx_bastion_q':this.schedule(a,id,t,p,.45);break
      case 'scx_bastion_w':
        if(this.overdrive.delete(a.id))return true
        this.overdrive.set(a.id,{end:w.tick+sec*HZ,t})
        break
      case 'scx_bastion_r':this.army.transform(a,t,'odin');break
      case 'scx_bastion_oq':
        fx.channels.begin(a,id,sec,{signature,interval:Math.round(sec*HZ/y),valid:()=>a.scForm==='odin',pulse:()=>{
          if(a.scForm!=='odin')return false
          this.blast(a,id,this.area(a,p,r,true,true),u=>isFort(u)?x*.7:x,5)
          this.hit(a,id,p,r)
        }})
        break
      case 'scx_shade_q':dmg(b,x*(b.hero?y/100:1));break
      case 'scx_shade_w':
        fx.cleanse(b);this.army.controlUnit(a,b,sec);break
      case 'scx_shade_e':
        if(this.cloak.has(a.id))this.breakStealth(a,id)
        else {this.cloak.add(a.id);a.cloaked=true}
        break
      case 'scx_shade_r':
        channel(()=>{
          const targets = this.area(a,p,r,false,true)
          const raw=(u:Actor)=>distance(p,u)<=CAST_EXTENTS.scx_shade_r.inner?x:y
          this.blast(a,id,targets.filter(u=>!isFort(u)),u=>raw(u)*(u.hero ? .65 : 1),Infinity,2400)
          this.blast(a,id,targets.filter(isFort),u=>raw(u)*1.25,Infinity,1200)
          this.hit(a,id,p,r,undefined,.9,p)
        },p);break
      case 'scx_cinder_w':this.schedule(a,id,t,p,1,x,1);break
      case 'scx_thorn_q':case 'scx_vow_q':case 'scx_weaver_q':
        return this.beginMove(a,id,t,p,id==='scx_weaver_q'?b:undefined)
      case 'scx_thorn_w':{
        for(const u of this.area(a,p,r).filter(u=>!u.hero&&!isMassive(u)).sort(orderBy(p)).slice(0,5))fx.stun(u,sec)
        this.schedule(a,id,t,p,.5,Math.round(sec*2),.5)
        break
      }
      case 'scx_thorn_r':
        channel(()=>{
          this.blast(a,id,this.area(a,p,r,false,true),u=>(distance(p,u)<=CAST_EXTENTS.scx_thorn_r.inner?x:y)*(isFort(u) ? .35 : 1),Infinity,2100)
          this.hit(a,id,p,r)
        });break
      case 'scx_matron_w':fx.heal(b,x*(isFort(b)?y/100:1));break
      case 'scx_matron_r':
        fx.channels.begin(a,id,sec,{signature,signal:p,target:b,tether:65535,valid:()=>this.army.exit(a,b),
          finish:ok=>{if(ok&&this.army.tunnel(a,b,t))this.hit(a,id,a,r,undefined,.7,a)}})
        break
      case 'scx_mind_q':
        this.removeBond(a)
        this.removeBond(undefined,b)
        fx.shield(b,x,sec)
        this.schedule(a,id,t,b,2,Math.floor(sec/2),2,b)
        break
      case 'scx_mind_r':this.army.transform(b,t,b.flying?'leviathan':'brutalisk');break
      case 'scx_ram_q':{
        dmg(b,x)
        if(isMassive(b))fx.slow(b,sec,.3,0)
        else if(fx.stun(b,b.hero ? .75 : sec))this.slide(b,a,-Math.min(b.hero?y:t.range,Math.max(0,distance(a,b)-40)))
        break
      }
      case 'scx_ram_w':
        restore(a,x)
        for(const u of w.actors.filter(u=>u!==a&&u.mobile&&isPresent(u)&&w.isAlly(a.team,u.team)&&isBiological(u)&&!isUndead(u)&&distance(a,u)<=r)
          .sort((u,v)=>(v.maxHp-v.hp)-(u.maxHp-u.hp)||u.id-v.id).slice(0,4))restore(u,y)
        break
      case 'scx_ram_r':return this.army.clones(a,a,id,t)
      case 'scx_vow_w':{
        const valid=w.actors.filter(u=>isPresent(u)&&u.mobile&&w.isAlly(a.team,u.team)&&distance(a,u)<=r)
        const lack=(u:Actor)=>u.maxHp-u.hp+u.maxShields-u.shields
        let available=y
        for(const u of valid.sort((v,z)=>lack(z)-lack(v)||v.id-z.id).slice(0,5)){
          const n=Math.min(x,available,lack(u)),life=Math.min(n,u.maxHp-u.hp)
          fx.heal(u,life);u.shields+=n-life;available-=n
          if(n>0)heroCue(w,a,id,u,'recipient',.7)
        }
        break
      }
      case 'scx_flicker_q':{
        const to=spawnPoint(w,a.kind,p,a)
        if(!to||distance(p,to)>35||distance(a,to)>t.range+1)return false
        a.x=to.x;a.y=to.y;a.route.reset()
        break
      }
      case 'scx_flicker_w':{
        const covered=w.actors.some(u=>u!==b&&u.mobile&&isPresent(u)&&!u.invulnerable&&!u.harvester&&w.isAlly(b.team,u.team)&&distance(b,u)<=CAST_EXTENTS.scx_flicker_w.isolation)
        dmg(b,x+(covered?0:y));break
      }
      case 'scx_flicker_r':
        for(const u of this.area(a,p,r).sort(orderBy(p)).slice(0,y)){
          if(isMassive(u)){fx.slow(u,2,.4,0);continue}
          const time=fx.stun(u,u.hero?x:sec)
          if(time){fx.immune(u,time);u.scSilenceDetection=w.tick+time*HZ}
        }
        break
      case 'scx_oracle_q':this.schedule(a,id,t,p,.5,y,.5);break
      case 'scx_oracle_w':return this.army.clones(a,b,id,t)
      case 'scx_oracle_e':{
        const loss=Math.min(b.energy,b.hero?y:x)
        b.energy-=loss;dmg(b,loss);break
      }
      case 'scx_oracle_r':{
        const bonus=Math.min(y,a.shields*1.2)
        a.shields=0
        const to=offset(a,p,t.range)
        p.x=to.x;p.y=to.y
        fx.channels.begin(a,id,sec,{signature:()=>hashMix(signature(),Math.round(bonus*100)),finish:ok=>{
          if(!ok)return
          const units=this.line(a,p,r,false,true)
          this.blast(a,id,units,u=>(x+bonus)*(isFort(u)?1.5:1),Infinity,2200)
          for(const u of units)if(!u.hero)this.slide(u,a,65)
          this.hit(a,id,p,r)
        }})
        break
      }
      case 'scx_weaver_w':
        this.spinning.add(a.id)
        this.schedule(a,id,t,a,.5,y,.5)
        break
      case 'scx_weaver_r':
        this.spinning.delete(a.id)
        this.army.transform(a,t,'dragoon')
        break
      case 'scx_weaver_dq':dmg(b,x);break
      case 'scx_weaver_dw':
        dmg(b,x)
        for(const u of this.area(a,p,r).filter(u=>u!==b).sort(orderBy(p)).slice(0,5)){
          const before=u.damage
          dmg(u,x*y/100)
          if(u.damage>before)heroCue(w,a,id,u,'pulse',.35,b)
        }
        break
      default:return false
    }
    return true
  }

  private removeBond(caster?:Actor,host?:Actor){
    for(let i=this.pending.length-1;i>=0;i--){
      const f=this.pending[i]
      if(f.id!=='scx_mind_q'||(caster&&caster!==f.a)||(host&&f.b!==host))continue
      if(f.b&&f.b.barrierHp<=f.t.power)f.b.barrierTicks=f.b.barrierHp=0
      this.pending.splice(i,1)
    }
  }
  dispel(b:Actor,friendly:boolean){
    if(!friendly){
      this.removeBond(undefined,b)
      this.army.release(b)
      if(b.kind==='scx_hero_shade')this.breakStealth(b)
      this.overdrive.delete(b.id)
      this.fury.delete(b.id)
    }
  }
  private pulse(f:Pending){
    const {a,id,t,at,b}=f,w=this.w,x=t.power,y=t.secondary,r=t.radius
    switch(id){
      case 'scx_marshal_w':
        for(const u of w.actors){
          if(!u.mobile||u.flying||!isPresent(u)||!this.fx.magic(u)||distance(at,u)>r)continue
          const mul=u.hero ? .005 : .01
          this.fx.slow(u,.1,x*mul,y*mul)
        }
        break
      case 'scx_bastion_q':
        this.blast(a,id,this.area(a,at,r,true),u=>distance(u,at)<=CAST_EXTENTS.scx_bastion_q.inner?x:y)
        this.hit(a,id,at,r)
        break
      case 'scx_cinder_w':
        this.blast(a,id,this.area(a,at,r,true,true),u=>isFort(u)?y*.6:y,5)
        this.hit(a,id,at,r)
        break
      case 'scx_thorn_w':
        this.blast(a,id,this.area(a,at,r),()=>x/(2*t.seconds),5)
        break
      case 'scx_mind_q':{
        if(!b||!isPresent(b)||!w.isAlly(a.team,b.team)||!isPresent(a))return false
        const u=w.find(b.focus??b.order?.target)
        if(u&&!isFort(u)&&this.enemy(a,u)&&w.canTarget(a.team,u)&&distance(b,u)<=CAST_EXTENTS.scx_mind_q.attack+D[u.kind].r){
          this.fx.damage(a,u,y,id);this.hit(a,id,u,16,u,.4,b)
        }
        break
      }
      case 'scx_ram_w':
        if(b&&w.isAlly(a.team,b.team)){
          const hp=b.hp
          this.fx.heal(b,(a===b?x:y)/8)
          if(b.hp>hp)heroCue(w,a,id,b,'recipient',.55)
        }
        break
      case 'scx_oracle_q':{
        const units=w.actors.filter(u=>u.mobile&&isPresent(u)&&this.fx.magic(u)&&distance(u,at)<=r)
        const value=x*Math.min(1,6/Math.max(1,units.length))
        for(const u of units){
          // A second overlapping storm cannot provide an additional tick.
          if((this.stormHits.get(u.id)??0)>w.tick)continue
          if(this.pending.some(other=>other.id===id && other.t.power>x && distance(other.at,u)<=other.t.radius))continue
          this.stormHits.set(u.id,w.tick+HZ/2)
          this.fx.damage(a,u,value,id)
        }
        this.hit(a,id,at,r)
        break
      }
      case 'scx_weaver_w':
        if(!isPresent(a)||this.fx.blocked(a)||a.scForm==='dragoon'){this.spinning.delete(a.id);return false}
        this.blast(a,id,this.area(a,a,r,true),()=>x,5)
        this.hit(a,id,a,r)
        if(f.left===1)this.spinning.delete(a.id)
        break
    }
    return true
  }

  breakStealth(a:Actor,id?:string){
    if(a.kind==='scx_hero_shade'&&this.cloak.delete(a.id)){
      a.cloaked=false
      // Manually switching off already publishes an end from HeroCombat.
      if(id!=='scx_shade_e')this.w.emitSpell(a,'scx_shade_e',a,0,0,a,'end',a,
        undefined,undefined,false,{spellArt:'expire'})
      const t=this.learned(a,'scx_shade_e')
      if(t)this.cooldown(a,'scx_shade_e',t)
    }
    if(a.kind==='scx_hero_flicker'){
      const t=this.learned(a,'scx_flicker_e')
      if(t){
        a.cloaked=false
        const delay=id==='scx_flicker_q' ? .5 : t.power
        a.abilityCds.set('scx_shadow',Math.max(delay*HZ,a.abilityCds.get('scx_shadow')??0))
      }
    }
  }

  onStrike(a:Actor,b:Actor) {
    const t=this.learned(a,'scx_thorn_e')
    if(t&&!isFort(b)){
      const count=Math.min(t.secondary,1+(this.fury.get(a.id)?.count??0))
      this.fury.set(a.id,{count,drop:this.w.tick+HZ*t.seconds})
      this.hit(a,'scx_thorn_e',a,25,a,.3)
    }
  }
  splash(a:Actor){
    if(a.scForm==='brutalisk')return {radius:55,fraction:.3,count:3}
    const t=this.learned(a,'scx_bastion_e')
    if(t)return {radius:t.radius,fraction:t.power/100,count:t.secondary}
  }
  onDeath(a:Actor,killer?:number){
    this.overdrive.delete(a.id);this.cloak.delete(a.id);this.fury.delete(a.id)
    this.stationary.delete(a.id);this.scans.delete(a.id);this.broadcast.delete(a.id);this.spinning.delete(a.id)
    this.removeBond(a)
    this.army.death(a)
    if(killer===undefined||isSummoned(a)||isFort(a)||a.harvester||a.noKillCredit||!this.w.isEnemy(killer,a.team))return
    for(const [id,h] of this.states){
      if(!h.ranks.has('scx_mind_e'))continue
      const u=this.w.find(id),t=campaignSpell('scx_mind_e',h.ranks.get('scx_mind_e'))!
      if(u&&isPresent(u)&&u.team===killer&&distance(a,u)<=t.radius)this.army.recycle(u,a,t)
    }
  }
  settledDamage(a:Actor,oldShield:number){
    if(a.kind==='scx_hero_flicker')this.breakStealth(a)
    if(a.hp<=0){
      const id='scx_vow_r',t=this.learned(a,id)
      if(!t||cdr(a,id)||['timeout','remove','salvage','eat'].includes(a.fatalDeathType))return
      a.hp=Math.max(1,a.maxHp*t.power/100);a.shields=a.maxShields*t.secondary/100
      a.noKillCredit=false
      this.fx.immune(a,t.seconds);this.cooldown(a,id,t)
      for(const u of this.area(a,a,t.radius,true))if(!u.hero)this.slide(u,a,60)
      this.hit(a,id,a,t.radius,a,t.seconds)
    }else if(oldShield>0&&a.shields<=0){
      const id='scx_weaver_e',t=this.learned(a,id)
      if(!t||cdr(a,id))return
      a.shields=Math.min(t.secondary,a.maxShields*t.power/100)
      this.cooldown(a,id,t);this.hit(a,id,a,45,a,.65)
    }
  }
  private cliff(a:Actor,t:CampaignSpell){
    const w=this.w,o=a.order
    if(!o||!hasRelief(w.map)||cdr(a,'scx_ram_e')||this.fx.blocked(a)||a.scInTransit||w.tick%4)return
    const goal=o.action==='attack'?w.find(o.target):o.action==='move'||o.action==='advance'?{x:o.x!,y:o.y!}:undefined
    if(!goal||!Number.isFinite(goal.x)||!Number.isFinite(goal.y)||('id' in goal&&!w.canTarget(a.team,goal)))return
    const reg=stormRegion(w.map),start=reg.fieldAt(a.x,a.y)
    let gap=false
    for(let d=8;d<=Math.min(t.range,distance(a,goal));d+=8){
      const p=offset(a,goal,d),part=reg.fieldAt(p.x,p.y)
      if(part.flooded||part.ramp||w.actors.some(u=>!u.mobile&&u.hp>0&&distance(u,p)<D[u.kind].r+10))return
      if(!part.walk){gap=true;continue}
      if(!gap||Math.abs(part.bed-start.bed)<10||!reg.walkable(p,14)||!w.nav.clear(p,p,[],14))continue
      if(!w.sees(a.team,p))return
      // Do not use a ledge to enter a completely disconnected pocket.
      const route=w.nav.route(a,p,[],0,14)
      if(!route.length||distance(route[route.length-1],p)>16)return
      this.cooldown(a,'scx_ram_e',t)
      this.transit.set(a.id,{a,id:'scx_ram_e',t,from:point(a),to:p,start:w.tick,end:w.tick+7})
      a.scInTransit=true;a.route.reset()
      a.spellAnim='Jump';a.spellTicks=8
      w.emitSpell(a,'scx_ram_e',p,7/HZ,0,undefined,'cast',a,undefined,undefined,false,{spellArt:'pulse'})
      return
    }
  }
  private passive(a:Actor,h:HeroState){
    const w=this.w
    switch(a.kind){
      case 'scx_hero_marshal':{
        const t=this.learned(a,'scx_marshal_e')
        if(!t||cdr(a,'scx_marshal_e'))break
        this.cooldown(a,'scx_marshal_e',t)
        const signals=w.actors.filter(b=>b.moving&&b.mobile&&!b.concealed&&!b.burrowed&&isPresent(b)&&
          w.isEnemy(a.team,b.team)&&distance(a,b)<=t.radius).sort(orderBy(a)).slice(0,t.power)
          .map(b=>({x:Math.max(0,Math.min(w.nav.width,Math.round(b.x+(2*deterministicUnitFloat(w.tick,a.id,b.id)-1)*t.secondary))),
            y:Math.max(0,Math.min(w.nav.height,Math.round(b.y+(2*deterministicUnitFloat(w.tick,b.id,a.id)-1)*t.secondary)))}))
        this.scans.set(a.id,{signals,until:w.tick+t.seconds*HZ})
        break
      }
      case 'scx_hero_shade':{
        const t=this.learned(a,'scx_shade_e')
        if(!t||!this.cloak.has(a.id))break
        if(!a.cloaked){this.breakStealth(a);break}
        if(!(a.team===0&&w.cheats?.freeCast))a.energy=Math.max(0,a.energy-t.power/HZ)
        if(!a.energy)this.breakStealth(a)
        break
      }
      case 'scx_hero_cinder':{
        const t=this.learned(a,'scx_cinder_e')
        if(!t||a.moving||this.fx.blocked(a)){
          this.stationary.delete(a.id);this.broadcast.delete(a.id);break
        }
        if(!this.stationary.has(a.id))this.stationary.set(a.id,w.tick)
        if(w.tick-this.stationary.get(a.id)!>=t.secondary*HZ){
          this.broadcast.add(a.id)
          for(const u of w.actors){
            if(!isPresent(u)||!u.mobile||!w.isAlly(a.team,u.team)||distance(a,u)>t.radius)continue
            this.rateAura.set(u.id,Math.max(this.rateAura.get(u.id)??0,t.power/(u.hero?200:100)))
          }
        }
        break
      }
      case 'scx_hero_ram':{
        const t=this.learned(a,'scx_ram_e')
        if(t)this.cliff(a,t)
        break
      }
      case 'scx_hero_vow':{
        const t=this.learned(a,'scx_vow_e')
        if(t){
          const hp=a.hp,shields=a.shields
          this.fx.heal(a,t.power/HZ)
          if(a.outOfCombatTicks>=143)a.shields=Math.min(a.maxShields,a.shields+t.secondary/HZ)
          if((w.tick+a.id)%HZ===0 && (a.hp>hp || a.shields>shields))heroCue(w,a,'scx_vow_e',a,'recipient',.55)
        }
        break
      }
      case 'scx_hero_flicker':
        // Resolve the expiry on this step. Sc2Engine decrements cooldowns
        // after hero passives and before the resulting player snapshot.
        if(h.ranks.has('scx_flicker_e')){
          const wasCloaked=a.cloaked
          a.cloaked=(a.abilityCds.get('scx_shadow')??0)<=1&&!this.fx.blocked(a)
          if(!wasCloaked&&a.cloaked)heroCue(w,a,'scx_flicker_e',a,'spawn',.4)
        }
        break
    }
  }
  radar(a:Actor){const s=this.scans.get(a.id);return s&&s.until>this.w.tick?s.signals:undefined}
  view(a:Actor,v:Partial<HeroView>){
    if(a.scForm)v.scForm=a.scForm
    if(a.scSilenceDetection>this.w.tick)(v.effectMarks??=[]).push('prison')
    if(this.pending.some(f=>f.id==='scx_mind_q'&&f.b===a))(v.effectMarks??=[]).push('symbiote')
    if(this.broadcast.has(a.id))v.auraIds=['scx_cinder_e']
    if(this.spinning.has(a.id))v.spinning=true
    if(this.overdrive.has(a.id)||this.fury.has(a.id))(v.effectMarks??=[]).push('haste')
    if(a.scControlOwner!==undefined)(v.effectMarks??=[]).push('possession')
  }
  disarmed(a:Actor){return a.scInTransit||this.spinning.has(a.id)||a.scIllusion&&!a.scWeapon}
  rate(a:Actor,aura:number){
    const fury=this.fury.get(a.id)
    return Math.max(aura,this.rateAura.get(a.id)??0)+this.army.bioRate(a)+(this.overdrive.get(a.id)?.t.power??0)/100+
      (fury?fury.count*(this.learned(a,'scx_thorn_e')?.power??0)/100:0)
  }
  move(a:Actor,aura:number) {
    const buff=this.learned(a,'scx_ram_e')
    const fast=buff&&a.outOfCombatTicks>=buff.secondary*HZ?buff.power/100:0
    return Math.max(aura,fast)
  }
  speed(a:Actor) {
    const speed=a.scForm==='odin'?86.25:a.scForm==='dragoon'||a.scForm==='brutalisk'||a.scForm==='leviathan'?105:0
    return (speed?speed/Math.max(1,D[a.kind].speed):1)*(1-(this.overdrive.get(a.id)?.t.secondary??0)/100)
  }
  step(){
    const w=this.w
    if(w.rules!=='warcraft')return
    this.rateAura.clear()
    this.army.step(({unit:u,source:a,id,t})=>{
      const victims=this.area(a,u,t.radius,true)
      if(!victims.some(b=>distance(u,b)<=CAST_EXTENTS.scx_mind_w.trigger&&w.canTarget(a.team,b)))return false
      this.blast(a,id,victims,b=>(this.poisonHit.get(b.id)??0)>w.tick?0:t.power)
      for(const b of victims){this.poisonHit.set(b.id,w.tick+HZ);this.fx.slow(b,b.hero?1.5:t.seconds,t.secondary/100,0)}
      this.hit(a,id,u,t.radius,undefined,.45,u);return true
    })
    for(const move of this.transit.values())this.progress(move)
    for(const [id,stance] of this.overdrive)if(stance.end<=w.tick)this.overdrive.delete(id)
    for(const [id,v] of this.fury)if(v.drop<=w.tick){if(--v.count<=0)this.fury.delete(id);else v.drop+=HZ/2}
    for(const [id,h] of this.states){
      const a=w.find(id)
      if(a&&isPresent(a)&&!a.paused&&a.kind.startsWith('scx_hero_'))this.passive(a,h)
      else if(this.broadcast.delete(id))this.stationary.delete(id)
    }
    for(const map of [this.poisonHit,this.stormHits])for(const [id,due] of map)if(due<=w.tick)map.delete(id)
    // Highest storm tick wins when more than one expires at the same instant.
    this.pending.sort((a,b)=>Number(b.id==='scx_oracle_q')*b.t.power-Number(a.id==='scx_oracle_q')*a.t.power)
    for(let i=0;i<this.pending.length;){
      const f=this.pending[i]
      if(f.a.team!==f.team||f.next<=w.tick&&(!this.pulse(f)||--f.left<=0)){
        this.pending.splice(i,1);continue
      }
      if(f.next<=w.tick)f.next+=f.period
      i++
    }
  }
  stateHash(seed:number) {
    let h=this.army.stateHash(seed)
    const mix=(...n:number[])=>{for(const x of n)h=hashMix(h,Math.round(x*100))}
    for(const f of this.pending){h=hashStr(h,f.id);mix(f.a.id,f.b?.id??0,f.team,f.at.x,f.at.y,f.t.rank,f.next,f.left)}
    for(const v of this.transit.values()){h=hashStr(h,v.id);mix(v.a.id,v.target?.id??0,v.start,v.from.x,v.from.y,v.to.x,v.to.y,...v.struck??[])}
    for(const [k,v] of this.fury)mix(k,v.count,v.drop)
    for(const [id,v] of this.overdrive)mix(id,v.end,v.t.rank)
    for(const map of [this.stationary,this.stormHits,this.poisonHit])for(const [id,t] of map)mix(id,t)
    for(const id of this.cloak)mix(id)
    return h
  }
}
