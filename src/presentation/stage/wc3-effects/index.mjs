import {playPkbAction} from './pkb-actions.mjs'
import {drawAuras,drawProc,procStyle} from './auras.mjs'
import {HZ,impaleTravelTicks,wcWaveProfile,wcWaveTicks,WC_POINT_WAVES} from '../../../domain/shared.ts'
import {searingAfterglow} from './searing-arrow.mjs'
import {wc3ProjectileArt} from '../../models/wc3/assets.ts'
import {ImpaleArt} from './impale-art.mjs'
import {HeroRelease,heroLife} from './hero-release.mjs'
import {WC3_UNIT_SPECS,WC3_ABILITIES} from '../../../units/wc3-catalog.ts'
import {attackWeapon} from '../../models/wc3/animation.mjs'
import {wcDeathMaterial} from '../../models/wc3/death-art.mjs'
import {Brush,point,sat} from './brush.mjs'
import {FrameEffectsCache} from './frame-cache.mjs'
import {CombatModels} from './models.mjs'
import {palette,spellStyle,weaponStyle} from './plans.mjs'
import {field} from './fields.mjs'
import {contact,projectile,spark} from './flight.mjs'
import {nativeAccents,groundResidue} from './emitters.mjs'
import {drawBladeTrack} from './weapon-art.mjs'
import {queueCampaignSpell,drawCampaignSpell} from './sc-spells.mjs'
export {hasCampaignStatus} from './sc-spells.mjs'

const meleeShapes=new Set(['slash','cleave','claw','twin'])
const instantShapes=new Set([...meleeShapes,'pierce','cannon','bullet','orb_ray'])
function shotModelKey(f,plan){
  const st=f.style, shape=plan.shape
  if(meleeShapes.has(shape) || shape==='orb' || shape==='orb_ray')return
  if(st==='wc_bounce'||st==='wc_glaive')return 'wcfx_uesen'
  if(st==='wc_pierce')return 'wcfx_uhgry'
  if(st==='wc_bomb')return 'wcfx_uhgyr'
  if(st==='wc_axe')return 'wcfx_uokod'
  if(st==='wc_web')return 'wcfx_uucry'
  if(st==='wc_flask')return 'wcfx_uotbr'
  if(st==='wc_spear')return 'wcfx_uohun'
  if(st==='wc_rocket')return 'wcfx_uhrtt'
  if(st==='wc_glaive_lob')return 'wcfx_uebal'
  if(st==='wc_plague_lob'||st==='wc_plague_stone')return 'wcfx_uumtw'
  if(st==='wc_grove_stone')return 'wcfx_uetrp'
  if(!f.sourceKind?.startsWith('wc3_'))return
  const raw=f.sourceKind.slice(4)
  if(raw==='hgyr' && shape!=='bomb')return
  if((raw==='hrtt'||raw==='hmtt') && shape!=='flame')return
  if((raw==='etrp'||raw==='ngst'||raw==='nggr') && shape!=='stone')return
  return 'wcfx_u'+raw
}

// Protect a live missile and its arrival, then the readable duration of a
// spell. Short-lived residue and secondary flashes may yield under load.
function priority(s,time){
  const age=time-s.born
  if(age>=s.life)return -1
  if(s.plan.warning && s.phase!=='hit')return 4
  if(s.plan.mode==='residue')return 0
  if(s.flight)return age<=s.travel+.085 ? 4 : 1
  if(s.plan.mode==='contact'||s.plan.mode==='proc')return age<.10?3:1
  if(s.plan.mode==='flash')return age<.14?3:1
  return 3
}

const moving=new Set(['hammer','coil','bolt'])
// Attack replacements keep the same socket, geometry and hit clock
// regardless of manual orders or autocast. Never infer one from item orbs.
const replacements=new Set(['AHfa','ANba','ANfa','ANia','Afak'])
const tails={AHfa:searingAfterglow,ANba:.70,ANfa:.67,ANia:.50,Afak:.90,
  ANab:1.5,AHtb:.65,ACtb:.65,AUdc:.67,Acor:.84,Aroc:.95,Abof:1.37,
  Afra:.90,Afr2:.90,Afrz:.55,Alit:.65}
const snares=new Set(['Aens','Aweb','ACen'])
const elementTones={death:'plague',holy:'sun',poison:'grove',frost:'ice'}
const fatalTones={squish:'earth',silentkill:'iron'}
const cutTones={metal:'iron',bone:'iron',stone:'earth',wood:'earth',spirit:'soul',ichor:'plague',blood:'blood'}
function fatalTone(f){
  if(f.deathType!=='eviscerate')return fatalTones[f.deathType]
  const spec=WC3_UNIT_SPECS[f.subject.kind]
  if(!spec)return 'blood'
  return spec.building ? 'earth' : cutTones[wcDeathMaterial(spec)]
}
const effectiveRadius=(n,mode)=>n>0?Math.min(mode==='field'||mode==='aura'?1024:360,n):mode==='field'||mode==='aura'?75:32
const followMarks={
  scx_bastion_w:'haste',
  Afrz:'stun',
  AUsl:'sleep',Aivs:'conceal',AOwk:'conceal',ANwk:'conceal',Ashm:'conceal',
  Aply:'polymorph',AOhx:'polymorph',AEer:'stun',Acyc:'cyclone',ACcy:'cyclone',
  AUfu:'frost',Ainf:'armor',ACif:'armor',Ablo:'haste',Absk:'haste',Auhf:'blood',
  ACbb:'haste',Afzy:'haste',AHbn:'banish',Acrs:'miss',ACcr:'miss',Aam2:'hex',
  Afae:'armorBreak',Afa2:'armorBreak',Acri:'weaken',Aslo:'weaken',ACsw:'weaken',
}
function lostVisibleMark(s,actor){
  const mark=followMarks[s.id]
  if(!mark || !actor?.e)return false
  const view=actor.e.heroView
  const active=mark==='polymorph'?view?.polymorph:view?.effectMarks?.includes(mark)
  if(active)s.sawMark=true
  return s.sawMark && !active
}

// Same rank-invariant horizontal extent as waveTargets. A close click
// selects an azimuth, not a shorter wave. Never steer it from a moving hand.
function alignWave(id,start,p,b,level=1){
  const row=WC3_ABILITIES[id]?.levelStats[level-1] ?? WC3_ABILITIES[id]?.levelStats[0]
  const dx=p.x-start.x,dz=p.z-start.z,d=Math.hypot(dx,dz)
  if(!row || !d)return
  const wave=wcWaveProfile(id,row)
  const {reach}=wave
  p.x=start.x+reach*dx/d
  p.z=start.z+reach*dz/d
  b.floor(p,1)
  return wave
}
function follows(plan,f){
  if(plan.mode==='aura')return f.shooterId
  if(plan.mode==='follow')return f.targetId??f.shooterId
  if(plan.mode==='tether')return f.targetId
}

/** The stage owns this layer. It consumes already filtered events and resolves
 * moving sockets only from ActorLayer's current set of visible poses. */
export class WarcraftEffects {
  active=[]
  recent=new Map()
  fatals=new Map()
  confirmed=new Set()
  renderedHits=new Set()
  spellContacts=new Set()
  hasContact(f){
    const ref=f.wcContact
    return this.renderedHits.has(ref?.shot) || !!(ref?.spell && f.subject &&
      this.spellContacts.has(ref.spell+':'+f.subject.id+':'+f.tick))
  }
  visible=[]
  contacts=new Map()
  // respond() precedes shot() for the same frame. Match both an existing
  // projectile and a release delivered together with its confirmed hit.
  receiveHits(events){
    this.confirmed.clear()
    this.renderedHits.clear()
    this.spellContacts.clear()
    for(const f of events){
      if(f.type==='spell' && f.targetId!=null && f.spellId &&
          (f.phase==='land'||f.spellArt==='recipient'||f.spellArt==='pulse'||
          f.spellId.startsWith('scx_') && f.phase!=='end'))
        this.spellContacts.add(f.spellId+':'+f.targetId+':'+f.tick)
      if(f.type==='hit' && f.hitDamage>0 && f.wcContact?.shot!=null)this.confirmed.add(f.wcContact.shot)
    }
    if(!this.confirmed.size)return
    for(const s of this.active){
      if(this.confirmed.has(s.releaseId)){
        s.confirmed=true
        this.renderedHits.add(s.releaseId)
      }
    }
    for(const f of events)if(f.type==='shot' && !f.releaseOnly && this.confirmed.has(f.id)){
      this.renderedHits.add(f.id)
    }
  }
  bladeTracks=new Map()
  constructor(scene,height,light,loader,actors){
    this.b=new Brush(scene,height,light)
    this.impale=new ImpaleArt(scene,loader)
    this.models=new CombatModels(scene,loader)
    this.heroArt=new HeroRelease(scene,loader,actors,this.b,this.models)
    this.models.heroParticles=this.heroArt.particles
    this.impale.pkb=this.heroArt.pkb
    // The same offscreen curtain waits on pending before initialising the
    // atlas texture. Include its image decode, even for procedural spells.
    if (this.b.loading) {
      const loading=this.b.loading
      this.models.pending.add(loading)
      loading.finally(()=>this.models.pending.delete(loading))
    }
    this.actors=actors
    this.frameCache=new FrameEffectsCache()
  }
  setFrameAuraActors(actorsList){
    ;(this.frameCache ??= new FrameEffectsCache()).setFrameAuraActors(actorsList)
  }
  /** Optional bone-sampled blade tracks from ActorLayer (e.g. Demon Hunter
   * left/right warglaives). Suppresses the procedural twin-arc fallback for
   * that actor while retaining confirmed hit contact feedback. */
  bladeSweep(actorId,blades,time,tone='moon',meta){
    if(actorId==null)return
    if(!blades?.length || meta?.cleared){
      this.bladeTracks.delete(actorId)
      return
    }
    this.bladeTracks.set(actorId,{
      blades,time,pal:palette[tone]??palette.moon,slot:meta?.slot,style:meta?.style,
      bound:Boolean(this.actors?.has?.(actorId)),
    })
  }
  fatalAt(id,tick){
    if(id==null)return
    const hit=this.fatals.get(id)
    if(hit && (tick==null || hit.tick===tick))return hit.point
  }
  prepare(entities,frame){
    this.map=frame?.map
    this.heroArt?.observe(frame)
    ;(this.frameCache ??= new FrameEffectsCache()).prepareEntities(this.models,entities)
    if (!this.impaleRequested && frame?.rules!=='starcraft' && (
      frame?.playerRace==='wc_undead' || frame?.aiRace==='wc_undead' ||
      frame?.players?.some(p=>p.race==='wc_undead') ||
      entities?.some(e=>e.heroView?.actions?.some(a=>a.indicatorId==='AUim' || a.id==='hero:cast:AUim')))) {
      this.impaleRequested=true
      this.impale?.prepare()
    }
  }
  impaleWave(start,end,wave,born) {
    // One MissTarget already contains five individually animated spines.
    // Centre each cluster on its piece of the cast, independent of cursor distance.
    const ticks=impaleTravelTicks(WC3_ABILITIES.AUim.levelStats[0])
    const angle=Math.atan2(end.z-start.z,end.x-start.x)
    const groups=Math.max(1,Math.round(wave.reach/45))
    for (let i=0;i<groups;i++){
      const u=(i+.5)/groups
      this.impale.miss(start.x+(end.x-start.x)*u,start.z+(end.z-start.z)*u,angle,born+u*ticks/HZ,this.b.height)
    }
  }
  impaleHeight(actor,time) {
    const lift=actor.impaleLift
    if (!lift)return 0
    const age=time-lift.born
    if (age<0)return 0
    if (age>=lift.duration || actor.e.flying || actor.e.hp<=0 ||
        (actor.e.heroView && !actor.e.heroView.effectMarks?.includes('stun'))) {
      actor.impaleLift=undefined
      return 0
    }
    // Sprite First returns to the ground at 1067 ms. Time-fit this track
    // to the successful control interval, independent of locomotion.
    return this.impale.ready ? this.impale.lift(1.067*age/lift.duration) : 0
  }
  seen(f,time){
    if(f.id==null)return false
    if(this.recent.has(f.id))return true
    this.recent.set(f.id,time)
    if(this.recent.size>1024)this.recent.delete(this.recent.keys().next().value)
    return false
  }
  push(s){
    if(this.active.length>=160) {
      let idx=-1, lowest=priority(s,s.born)
      for(let i=0;i<this.active.length;i++){
        const rank=priority(this.active[i],s.born)
        if(rank<lowest || (rank===lowest && idx<0)){
          idx=i
          lowest=rank
          if(rank<0)break
        }
      }
      if(idx<0)return
      this.active.splice(idx,1)
    }
    this.active.push(s)
  }
  actorPoint(id,raise=0){
    const a=this.actors.get(id)
    if(!a?.base)return
    const p=a.base.position
    return point(p.x,p.y+(a.flyLift??0)+raise,p.z)
  }
  impactPoint(id){
    const a=this.actors.get(id)
    return a?.body?.impactWorld?.() ?? this.actorPoint(id,16)
  }
  launch(s,time) {
    // The draw follows pose interpolation. Read the hand once for missiles,
    // continuously for tethers. Never move an origin across a teleport or
    // replace a chain spell's previous victim with the original caster.
    const cache=this.frameCache
    const caster=cache?.inDraw ? cache.actor(s.source,this.actors) : this.actors.get(s.source)
    if(s.hand && caster?.base) {
      const {x,z}=caster.base.position
      if(Math.hypot(x-s.start.x,z-s.start.z)<30) {
        const hand=replacements.has(s.id)
          ? (cache?.inDraw ? cache.muzzlePoint(s.source,this.actors) : caster.body?.muzzleWorld?.())
          : (cache?.inDraw ? cache.castPoint(s.source,this.actors) : caster.body?.castWorld?.())
        if(hand)s.start.copy(hand)
      }
    }
    if(!replacements.has(s.id) && time-s.born<.24)this.b.pool?.emitMuzzleFlashLight(s.start.x,s.start.y,s.start.z,s.pal[0],5,94,s.born,.24)
    s.launch=false
  }
  // respond() runs before ActorLayer transfers the dying pose. Save the
  // visible socket offset at the confirmed death position, never the rig.
  fatalPoint(f,p,size) {
    const actor=this.actors.get(f.subject.id)
    const socket=actor?.body?.impactWorld?.()
    if(!socket || !actor.base)return point(p.x,p.y+size,p.z)
    const base=actor.base.position
    // The socket is already in world space, including lift and the pose's
    // vertical offset. Only transport it by the change in terrain elevation.
    const rise=this.b.height(p.x,p.z)-this.b.height(base.x,base.z)
    return point(p.x+socket.x-base.x,socket.y+rise,p.z+socket.z-base.z)
  }
  contact(f,time,height) {
    const fatal=f.type==='blast'
    const tone=elementTones[f.hitElement] ?? (fatal && fatalTone(f))
    const finish=fatal && f.hitDamage>0 && Number.isInteger(f.tick)
    if (!tone && !finish) return false
    if (tone && this.seen(f,time)) return true
    const p=this.b.floor(point(f.x,0,f.y),f.subject.flying?62:0)
    const size=Math.max(9,Math.min(26,height*.52))
    const target=f.subject.id
    const center=fatal ? this.fatalPoint(f,p,size) : this.impactPoint(target)
    if(finish) {
      this.fatals.set(target,{tick:f.tick,point:center.clone()})
      if(this.fatals.size>64)this.fatals.delete(this.fatals.keys().next().value)
      // Presentation can trail the simulation by one tick. Only an already
      // released, targeted missile due on this exact step may finish here.
      // Ground artillery has no target and keeps its original landing point.
      for(const shot of this.active) {
        if(!shot.flight || shot.landed || shot.target!==target || !shot.travel ||
           shot.plan.shape==='net' || Math.abs((shot.born+shot.travel)*HZ-f.tick)>1e-5)continue
        shot.p.copy(center)
        if(shot.plan.shape==='bomb')this.b.floor(shot.p,2)
        shot.landed=true
      }
    }
    // Ordinary weapon impacts still belong to the existing surface effects.
    if(!tone)return false
    this.push({p,start:p,center,target,plan:{mode:'contact'},born:time,life:.41,radius:size,
      pal:palette[tone],element:f.hitElement,reason:fatal?f.deathType:undefined,
      bearing:f.hitAngle,seed:f.id??target})
    return true
  }
  spell(f,time){
    if(this.seen(f,time))return
    const id=f.spellId
    if (f.spellArt && !id?.startsWith('scx_')) {this.heroArt?.cue(f,time);return}
    this.heroArt?.request(id)
    if (f.phase==='hit' && f.seconds>0 && (id==='AHbh'||id==='ANbh'||id==='ACbh'||id==='AUim')) {
      this.heroArt?.cue({...f,spellArt:'recipient',seconds:id==='AUim'?4:f.seconds},time)
    }
    if (id==='AUim' && f.phase==='hit') {
      const born=f.tick==null?time:f.tick/HZ
      const x=f.tx??f.x,z=f.ty??f.y
      this.impale.hit(x,z,f.impaleYaw ?? Math.atan2(z-f.y,x-f.x),born,this.b.height)
      const actor=this.actors.get(f.targetId)
      if (actor && f.seconds>0) actor.impaleLift={born,duration:f.seconds}
      return
    }
    if(f.phase==='land'){
      if(f.targetId==null)return
      for(const s of this.active){
        if(s.id===id && s.target===f.targetId && s.flight && Math.abs((s.born+s.travel)*HZ-f.tick)<1e-5){
          s.confirmed=true
          const fatal=this.fatalAt(f.targetId,f.tick)
          if(fatal && s.plan.shape!=='net'){
            s.p.copy(fatal)
            s.landed=true
          }
        }
      }
      return
    }
    const end=f.phase==='end'
    let plan=spellStyle(id)??{shape:'burst',tone:'sky',mode:'flash'}
    if(plan.sc){
      queueCampaignSpell(this,f,time,plan,palette[plan.tone])
      return
    }
    // ANto summons a mobile, controllable actor with its own wind column.
    // Only leave the short arrival flash at the original cast point.
    if (id==='ANto') plan={shape:'summon',tone:'storm',mode:'flash'}
    if(end || (f.phase!=='hit' && ['follow','aura','tether'].includes(plan.mode))) {
      let kept=0
      for(let i=0;i<this.active.length;i++){
        const s=this.active[i]
        let keep=true
        if(s.id===id && !s.flight && s.plan.mode!=='residue'){
          if (end && id==='ANvc' && f.shooterId!=null && s.source===f.shooterId)
            this.heroArt?.cue({...f,spellArt:'expire',tx:s.p.x,ty:s.p.z,seconds:1.2},time)
          // Two anonymous casts need not have the same caster. Do not clear
          // unrelated fields when projection strips the source.
          if(f.shooterId==null)keep=f.targetId==null || s.target!==f.targetId
          else if(s.source===f.shooterId){
            // Self auras and channels are caster-owned. Only independently
            // dispellable target buffs need an extra target check on end.
            keep=!(end && (s.plan.mode!=='follow'||f.targetId==null)) && s.target!==f.targetId
          }
        }
        if(keep)this.active[kept++]=s
      }
      this.active.length=kept
    }
    // Only surviving storm/earth/fire spirits issue this end event.
    if(end){
      if(f.interrupted && f.shooterId!=null){
        const p=this.actorPoint(f.shooterId)
        if(p)this.push({phase:'end',start:p,p,plan:{shape:'interrupt',mode:'flash',tone:plan.tone},
          radius:28,pal:palette[plan.tone],seed:f.id??1,life:.23,born:f.tick==null?time:f.tick/HZ})
      }else if(id==='ANef'){
        const p=this.b.floor(point(f.tx??f.x,0,f.ty??f.y),1)
        this.push({id,phase:'end',start:p,p,plan:{shape:'rejoin',mode:'flash',tone:'ember'},
          radius:35,pal:palette.ember,seed:f.id??1,life:.46,born:f.tick==null?time:f.tick/HZ})
      }
      return
    }
    if((id==='Apts'||id==='Abof') && f.phase==='hit'){
      if(f.seconds>0 && f.radius>0)this.push({id,plan:{mode:'residue'},
        p:this.b.floor(point(f.x,0,f.y)),seed:f.id??1,radius:f.radius,
        born:f.tick==null?time:f.tick/HZ,life:f.seconds})
      return
    }
    if(id==='ANst' && f.phase==='hit' && f.missileIndex!=null) {
      const herd=this.active.find(s=>s.id===id && s.source===f.shooterId && s.plan.mode!=='flash')
      if(herd) (herd.struck??=new Set()).add(f.missileIndex)
    }
    if(f.phase==='hit') {
      plan=id==='Aspl'?{shape:'link',tone:'grove',mode:'flash'}:{shape:['AOcl','ANfl','AOhw','Amfl','arc','Aroc'].includes(id)?'arc':'burst',tone:plan.tone,mode:'flash'}
    }
    const proc=f.phase==='hit' && procStyle(id,f.shooterId===f.targetId)
    if(proc)plan={shape:proc,mode:'proc',tone:'sun'}
    // The net itself belongs to the visible victim state. A cast alone
    // cannot tell us whether it hit, was resisted or has been dispelled.
    if(snares.has(id) && !f.travelSeconds)plan={shape:'burst',tone:plan.tone,mode:'flash'}
    const {shape,mode,tone}=plan
    const shooter=this.actors.get(f.shooterId)
    const p=this.b.floor(point(f.tx??f.x,0,f.ty??f.y),f.targetAir?62:1)
    const prior=f.fromId==null?undefined:this.fatalAt(f.fromId,f.tick)??this.impactPoint(f.fromId)
    const start=prior?.clone()??this.b.floor(point(f.x,0,f.y),21+(f.fromId==null?shooter?.flyLift??0:0))
    if (shape==='rail') {
      // A finisher replaces the previous instant tracer. Do not leave
      // the preceding red beam hanging at the rifle's old idle position.
      let kept=0
      for(let i=0;i<this.active.length;i++){
        const s=this.active[i]
        if(s.id!=='shade-rifle'||s.source!==f.shooterId)this.active[kept++]=s
      }
      this.active.length=kept
      const socket=shooter?.body?.muzzleWorld?.()
      if (socket) start.copy(socket)
    }
    const wave=WC_POINT_WAVES.includes(id) && f.phase!=='hit' ? alignWave(id,start,p,this.b,f.spellLevel) : undefined
    const pal=palette[tone], d=start.distanceTo(p)
    const launch=f.phase!=='hit'
    const legacy=moving.has(shape) && !f.sourceKind?.startsWith('wc3_')
    const travel=launch ? f.travelSeconds ?? (legacy?Math.max(.12,Math.min(.47,d/620)):0) : 0
    const flight=launch && (travel>0 || replacements.has(id) || moving.has(shape) && id!=='ANso' && id!=='ANdo')
    const seconds=f.seconds??0
    const baseLife=id==='AUim' ? 1.4+impaleTravelTicks(WC3_ABILITIES.AUim.levelStats[0])/HZ :
      id==='Ambt' ? 1.833 : proc ? (['AOre','AIrc','Afrz'].includes(id) && seconds>0?seconds:.46) : flight ? travel+.35 :mode==='flash'||!seconds?
      (shape==='arc'||shape==='rail'?.32:shape==='burst'?.52:1.02):Math.min(120,Math.max(.25,seconds))
    const life=flight ? travel+(tails[id]??.35) : heroLife(id,f,baseLife)
    const projectileKey=flight ? wc3ProjectileArt[id] : undefined
    const born=f.tick==null?time:f.tick/HZ
    if (id==='AUim' && wave) this.impaleWave(start,p,wave,born)
    if(launch && id==='Ambt')shooter?.body?.moonWell?.replenish(born,f.replenishLife,f.replenishMana)
    if(launch)shooter?.body?.spellRelease?.(id,born,travel>0)
    const radius=effectiveRadius(f.radius,mode)
    const cache=(this.frameCache ??= new FrameEffectsCache())
    const key=id==='AUim'||id==='AEsh'||replacements.has(id)?undefined:cache.spellKey(id)
    if (key) cache.loadModel(this.models,key)
    this.push({id,level:f.spellLevel,phase:f.phase,start,p,plan,pal,radius,life,travel,key,projectileKey,born,flight,launch:launch && id!=='Ambt' && id!=='AUim',
      replenishLife:f.replenishLife,replenishMana:f.replenishMana,
      needsHit:f.trackedMissile===true,
      wave,waveSeconds:wave ? wcWaveTicks(id,WC3_ABILITIES[id].levelStats[0])/HZ : undefined,
      hand:launch && id!=='Ambt' && !wave && shape!=='gate' && shape!=='rail',seed:f.id??f.shooterId??1,
      target:f.targetId,source:f.shooterId,track:id==='Ambt'||id==='Afrz'||id==='AHhb'||id==='ANch'?f.targetId:follows(plan,f),arch:replacements.has(id)?0:Math.min(34,d*.16)})
  }
  shot(f,start,end,time){
    if(f.scAbility)return false
    const shooter=f.shooterId!=null ? this.actors.get(f.shooterId) : undefined
    if (f.type==='shot' && f.style==='snipe' && shooter?.e?.kind==='scx_hero_shade') {
      const born=f.tick==null?time:f.tick/HZ
      const active=this.scxSnipes?.get(f.shooterId)
      if(active && active.target===f.targetId && Math.abs(active.born-born)<1e-6)return true
      const p=this.impactPoint(f.targetId)?.clone()??this.b.floor(end.clone(),f.targetAir?62:16)
      this.push({id:'shade-rifle',start:start.clone(),p,plan:{shape:'rail',mode:'flash'},pal:palette.blood,
        born,life:.18,travel:0,radius:12,source:f.shooterId,target:f.targetId,seed:f.id??f.shooterId})
      return true
    }
    if(f.type!=='shot'||(!f.sourceKind?.startsWith('wc3_')&&!f.style?.startsWith('wc_')))return false
    if(this.seen(f,time))return true
    const plan=weaponStyle(f),pal=palette[plan.tone]
    // A primary shot has no previous victim. Never try to clone the
    // boolean result of an absent fromId as if it were a vector.
    const previous=f.fromId==null ? undefined : this.impactPoint(f.fromId) ?? this.fatalAt(f.fromId,f.tick)
    const origin=(previous ?? start).clone()
    const due=f.tick==null?undefined:f.tick+Math.round((f.travelSeconds??0)*HZ)
    const fatal=this.fatalAt(f.targetId,due)
    const p=fatal ? fatal.clone() : end.clone()
    if(!fatal && f.targetAir)p.y+=62
    const spec=f.sourceKind?WC3_UNIT_SPECS[f.sourceKind]:undefined
    const weapon=spec?attackWeapon(spec,f.targetAir,f.weaponSlot,shooter?.e?.uprooted):undefined
    const artillery=weapon ? weapon.weaponType==='artillery'
      : (f.style==='wc_artillery'||f.style==='wc_plague_lob'||f.style==='wc_glaive_lob'||(f.style==='wc_lob'&&f.targetId==null))
    if(artillery)this.b.floor(p,1)
    else if(plan.shape==='bomb'){
      origin.y=Math.max(this.b.height(origin.x,origin.z)+26,origin.y-6)
      this.b.floor(p,2)
    }
    const distance=origin.distanceTo(p)
    const travel=plan.shape==='bounce'
      ? Math.min(.13,Math.max(.07,distance/920))
      : instantShapes.has(plan.shape) && !f.travelSeconds ? 0
      : f.travelSeconds ?? Math.min(.82,distance/360)
    const born=f.tick==null?time:f.tick/HZ
    const arch=replacements.has(f.attackSpellId)||plan.shape==='bomb'||plan.shape==='orb_ray'?0:
      plan.shape==='stone'?Math.min(100,distance*.39):
      plan.shape==='flask'||plan.shape==='axe'?Math.min(46,distance*.18):
      plan.shape==='arrow'||plan.shape==='spear'?Math.min(18,distance*.065):
      Math.min(26,distance*.09)
    if (f.attackSpellId)this.heroArt?.request(f.attackSpellId)
    const projectileKey=f.attackSpellId ? wc3ProjectileArt[f.attackSpellId] :
      f.sourceKind && travel>0 ? wc3ProjectileArt[f.sourceKind.slice(4)+':'+(f.weaponSlot??1)] : undefined
    const key=f.attackSpellId?undefined:shotModelKey(f,plan)
    if(key)(this.frameCache ??= new FrameEffectsCache()).loadModel(this.models,key)
    const life=f.attackSpellId?travel+(tails[f.attackSpellId]??.35):plan.shape==='pierce'?.26:plan.shape==='bounce'?.28:
      meleeShapes.has(plan.shape)?.24:(plan.shape==='cannon'||plan.shape==='orb_ray')?.28:travel+.35
    const target=(artillery || fatal || (f.targetId!=null && !this.actors.has(f.targetId))) ? undefined : f.targetId
    const body=shooter?.body
    const liveBlade=meleeShapes.has(plan.shape) && f.shooterId!=null &&
      ((plan.shape==='twin' && !!body?.glaive) ||
       Math.abs(time-(this.bladeTracks.get(f.shooterId)?.drawnAt??-9))<.09)
    this.push({start:origin,p,plan,pal,radius:f.radius??0,life,travel,key,projectileKey,born,flight:true,
      ugcRawcode:shooter?.e?.ugcRawcode,ugcModel:shooter?.e?.ugcModel,
      pkbTint:body?.pkbTint,weaponRaw:f.sourceKind?.slice(4),weaponSlot:f.weaponSlot,orb:f.orb,attackSpellId:f.attackSpellId,
      releaseId:f.id,confirmed:f.hitDamage>0||this.confirmed.has(f.id),
      needsHit:f.trackedMissile===true,
      landed:!!fatal,missed:f.releaseOnly||f.hitDamage===0,hop:f.missileIndex??0,boneRibbon:liveBlade,
      seed:f.id??f.shooterId??1,source:f.shooterId,target,arch})
    return true
  }
  draw(time,bounds){
    const b=this.b
    const cache=(this.frameCache ??= new FrameEffectsCache())
    b.reset()
    this.models.begin()
    this.heroArt?.beginFrame(time,bounds)
    this.impale?.draw(time,bounds)
    const visible=this.visible
    this.contacts.clear()
    visible.length=0
    cache.beginDraw(this.actors)
    try{
      for(const [actorId,entry] of this.bladeTracks){
        if(time-entry.time>.18 || (entry.bound && !cache.actor(actorId,this.actors))){
          this.bladeTracks.delete(actorId)
          continue
        }
        for(const track of entry.blades??[]){
          const tip=track?.at?.(-1)?.tip
          if(bounds && tip && (tip.x<bounds.x-160 || tip.x>bounds.x+bounds.w+160 ||
             tip.z<bounds.y-160 || tip.z>bounds.y+bounds.h+160))continue
          const span=entry.style==='hammer'?.36:entry.style==='claw'?.42:.56
          if(drawBladeTrack(b,track,entry.pal,{time,bladeSpan:span}))entry.drawnAt=time
        }
      }
      let kept=0
      for(const s of this.active) {
        let t=time-s.born
        if(t>=s.life)continue
        // The dedicated art owns the native animation and particle batch.
        // Use the procedural fallback only in builds without the local model.
        if(s.id==='AUim' && s.wave && this.impale?.ready)continue
        if (s.plan.shape==='rail') {
          const socket=cache.muzzlePoint(s.source,this.actors)
          if (socket) s.start.copy(socket)
        }
        if(t<0) {
          this.active[kept++]=s
          continue
        }
        if(s.track!=null && !s.flight){
          const tracked=cache.actor(s.track,this.actors)
          if(!tracked?.base || lostVisibleMark(s,tracked))continue
          const tp=tracked.base.position
          s.p.set(tp.x,tp.y+(tracked.flyLift??0),tp.z)
          if(s.plan.shape==='tornado')b.floor(s.p,0)
        }
        if(s.plan.mode==='tether'){
          const src=cache.castOrActorPoint(s.source,25,this.actors)
          if(!src)continue
          s.start.copy(src)
        }
        if(s.launch)this.launch(s,time)
        if(s.flight && s.target!=null && !s.landed){
          const dest=cache.impactPoint(s.target,this.actors)
          if(dest){
            s.p.copy(dest)
            if(s.plan.shape==='bomb')b.floor(s.p,2)
          }
          // A skipped render frame must not turn fog loss or an earlier
          // death into a hit at the previous (possibly stale) location.
          else if(s.travel>0 || s.plan.shape==='net')continue
          s.landed=t>=s.travel
        }
        if(s.plan.mode==='tether' || s.plan.shape==='rail'||s.plan.shape==='arc'||s.plan.shape==='link'){
          const imp=cache.impactPoint(s.target,this.actors)
          s.center=imp ? (s._centerVec ??= point(0,0,0)).copy(imp) : undefined
        }
        if(s.plan.mode==='contact' && !s.reason && t<.08){
          const imp=cache.impactPoint(s.target,this.actors)
          if(imp) s.center ? s.center.copy(imp) : (s.center=imp.clone())
        }
        this.active[kept++]=s
        if(bounds){
          const margin=s.radius+180+(s.flight||s.wave||s.plan.mode==='tether'||s.plan.sc?s.start.distanceTo(s.p):0)
          if(s.p.x<bounds.x-margin || s.p.x>bounds.x+bounds.w+margin ||
             s.p.z<bounds.y-margin || s.p.z>bounds.h+bounds.y+margin)continue
        }
        if(s.needsHit && t>=s.travel && !s.confirmed)continue
        // Count only simultaneous, already visible impacts on one victim.
        // A flight track should remain readable even in a crowded volley.
        if(s.target!=null && ((s.flight && t>=s.travel && !s.missed) || s.plan.mode==='contact')){
          this.contacts.set(s.target,(this.contacts.get(s.target)??0)+1)
        }
        visible.push(s)
      }
      this.active.length=kept
      // A dense 56-unit fight peaked below the old 48-effect threshold.
      // Preserve cast silhouettes and projectile cores, shed side particles.
      const crowded=visible.length>=28
      if(crowded){
        cache.sortVisible(visible,time,priority)
        if(this.heroArt?.pkb)this.heroArt.pkb.limit=Math.min(this.heroArt.pkb.limit,Math.max(80,Math.floor(8500/visible.length)))
      }
      for(let i=0;i<visible.length;i++){
        const s=visible[i],t=time-s.born
        const overlap=s.target!=null && (s.plan.mode==='contact'||s.flight && t>=s.travel)
          ? this.contacts.get(s.target)??1 : 1
        b.exposure(overlap>1?Math.max(.46,1/Math.sqrt(overlap)):1)
        s.reduced=crowded || overlap>=3 || b.light.count>b.light.cap*.62
        b.reserve(visible.length-i-1)
        if(s.plan.mode==='residue'){
          if(s.id==='Abof' && this.heroArt?.render('flamestrikeembers',s.p,null,t,s.life,s.radius/42,s.seed))continue
          groundResidue(b,s,t)
          continue
        }
        if(playPkbAction(this.heroArt?.pkb,s,s.p,null,t,s.life,s.seed))continue
        if(!s.flight && s.id && this.heroArt?.cast(s,t))continue
        if(s.plan.sc){
          drawCampaignSpell(b,s,t)
        }else if(s.plan.mode==='contact') {
          contact(b,s,t)
        }else if(s.plan.mode==='proc') {
          drawProc(b,s,s.p,t)
        }else if(s.flight){
          // A valid rig can still have a slow/hidden weapon in this clip.
          // Suppress the fallback only once its actual ribbon is visible.
          if(!s.boneRibbon && meleeShapes.has(s.plan.shape)){
            const ribbon=this.bladeTracks.get(s.source)
            if(ribbon?.drawnAt===time && (ribbon.slot==null||ribbon.slot===s.weaponSlot))s.boneRibbon=true
          }
          projectile(b,this.models,s,s.p,t,this.heroArt)
        }else{
          const alpha=sat((s.life-t)*3.6)
          if(s.hand && s.plan.shape!=='net' && t<.36 && s.start.distanceTo(s.p)>30)spark(b,s.start,s.pal,t/.36,18,s.seed,5)
          field(b,this.models,s,s.p,t,alpha)
        }
        if(!s.reduced && !s.pkbPlayed && !s.projectileKey && !s.attackSpellId && s.plan.shape!=='arrow' &&
            (s.id || s.weaponRaw) && s.id!=='AHfa')nativeAccents(b,s,t)
      }
      b.reserve(0)
      b.exposure(1)
      const auraActors=cache.consumeAuraActors(this.actors)
      if(auraActors?.values)drawAuras(b,auraActors,time,bounds,palette,this.models,crowded,this.heroArt)
      this.heroArt?.finish()
      b.finish()
    }finally{
      cache.endDraw()
    }
  }
  reset(){
    this.impale?.reset()
    this.heroArt?.reset()
    this.impaleRequested=false
    this.active.length=0
    this.recent.clear()
    this.scxSnipes?.clear()
    this.fatals.clear()
    this.visible.length=0
    this.confirmed.clear()
    this.contacts.clear()
    this.renderedHits.clear()
    this.spellContacts.clear()
    this.bladeTracks.clear()
    this.frameCache?.reset()
    this.models.begin()
    this.b.reset()
  }
  dispose(){this.reset();this.heroArt?.dispose();this.impale?.dispose();this.models.dispose();this.b.dispose()}
}
