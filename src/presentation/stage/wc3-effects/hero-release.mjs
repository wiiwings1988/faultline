// PLACEHOLDER_WC3. Dispatch by the released ability, not the caster model.
// A cast, a projectile, and an attachment on a confirmed recipient have
// different clocks. They must never start one another by proximity.
import * as T from 'three'
import {HZ,wcWaveTicks,wcWaveHalfWidth} from '../../../domain/shared.ts'
import {eventArt,revivals} from './pkb-cues.mjs'
import {WC3_ABILITIES,WC3_UNIT_SPECS} from '../../../units/wc3-catalog.ts'
import {wc3HeroArt,wc3SpellAnchors} from '../../models/wc3/assets.ts'
import {HeroResources} from './hero-resources.mjs'
import {getObjectWorldMatrix} from '../../models/wc3/pose-cache.mjs'
import {hash} from './brush.mjs'
import {drawUnitSpell,unitTrail,unitContact} from './unit-release.mjs'

const bolt={AOcl:['CLPB','CLSB'],AOhw:['HWPB','HWSB'],ANfl:['FORK','FORK'],AEmb:['MBUR','MBUR']}
const trail={...unitTrail,ANba:'blackarrowmissile',ANfa:'nagacoldarrowmissile',
  ANia:'lordofflamemissile',AEsh:'shadowstrikemissile',AHtb:'stormboltmissile',
  ANab:'bottlemissile',AUdc:'deathcoilmissile'}
const moving={AOsh:'shockwavemissile',AUcs:'carrionswarmmissile',ANbf:'breathoffiremissile'}
const socketNodes=new WeakMap()
// Match the Targetattach names in AbilitySkin. Never retain a dead rig
// through a shared cache, or attach orbs to an unrelated morph form.
const sockets={
  Asph:['First','Second','Third'].map(n=>['Sprite '+n,'bloodelfball']),
  Asp1:[['Sprite First','spiritofvengeanceorbs1']],
  Atol:[['Origin','treeoflifeupgradetargetart'],['Hand Left','treeoflifeupgradetargetarthand'],
    ['Hand Right','treeoflifeupgradetargetarthand']],
  ANth:[['Chest Left','spikedshelltargetchestleft'],['Chest Right','spikedshelltargetchestright']],
}
const armorNodes=new WeakMap()
const armorSlots=['Chest Left','Chest Right','Chest Mount Left','Chest Mount Right'].map(name=>({
  node:T.PropertyBinding.sanitizeNodeName(name+' Ref'),
  key:'thornyshieldtarget'+name.toLowerCase().replaceAll(' ',''),
}))
const aura={Aakb:'drumscasterheal',ACac:'drumscasterheal',ACat:'trueshotaura',Apig:'immolationredtarget',
  Aspi:'spikebarrier',Arbr:'reinforcedtrollburrowtarget',Adts:'magicsentrycaster',Aap1:'plaguecloudcaster',
  recipient:'generalauratarget',AHab:'brilliance',AHad:'devotionaura',AOae:'commandaura',AEah:'thornsaura',
  AEar:'trueshotaura',AUau:'unholyaura',AUav:'vampiricaura'}
const summoned={Aawa:'awaken',Arai:'raiseskeleton',Aast:'reincarnationtarget',Avng:'feralspiritdone',AHmt:'massteleporttarget',AHre:'resurrecttarget',AUan:'animatedeadtarget',
  AOsf:'feralspiritdone',ANsg:'feralspiritdone',ANsq:'feralspiritdone',
  ANsw:'feralspiritdone',AEsv:'feralspiritdone',AHpx:'markofchaostarget'}
const spawnFlight={ANsy:'herotinkerfactorymissle',ANlm:'lavaspawnbirthmissile',AOmi:'mirrorimagemissile',
  AEst:'owl',AEsv:'spiritofvengeancebirthmissile'}
const spirits=['chenstormstoutfire_missile','chenstormstoutstorm_missile','chenstormstoutearth_missile']
const contact={...unitContact,
  AHtc:'stasistotemtarget',AOws:'thunderclaptarget',AHtb:'thunderclaptarget',AUim:'thunderclaptarget',
  AUin:'thunderclaptarget',ANcs:'thunderclaptarget',ANvc:'thunderclaptarget',AHbh:'thunderclaptarget',
  AHbz:'frostdamage',ANfa:'frostdamage',AUfn:'frostdamage',AEtq:'tranquilitytarget',AEsf:'starfalltarget',
  AHfs:'flamestrikedamagetarget',ANrf:'flamestrikedamagetarget',AUcs:'carrionswarmdamage',
  AEim:'immolationdamage',AUdd:'deathanddecaydamage',AOeq:'stasistotemtarget',AOvd:'voodooauratarget',
  AUfu:'frostarmordamage',ANbf:'breathoffiredamage',ANdh:'brewmastertarget',ANht:'howltarget',
  ANsi:'silencetarget',ANhs:'healtarget',ANab:'bottleimpact',ANso:'soulburnbuff',ANdo:'doomtarget',
  ANia:'incineratebuff',AEsh:'shadowstrike',
}
const requiredMark={ACbh:'stun',ANbh:'stun',Asta:'stun',ACtb:'stun',Awrs:'stun',ACtc:'weaken',Aasl:'weaken',Atsp:'cyclone',
  Aspl:'link',Aroa:'boost',Ara2:'boost',AHtc:'weaken',AHtb:'stun',AHbh:'stun',AOws:'stun',AUim:'stun',AUin:'stun',
  ANcs:'stun',ANvc:'stun',ANdh:'miss',ANht:'curse',ANsi:'silence',ANab:'armorBreak',
  ANso:'silence',AUfn:'weaken',ANfa:'weaken',AEsh:'weaken'}
const overhead=new Set(['thunderclaptarget','silencetarget','stasistotemtarget','howltarget'])
const attached=new T.Vector3(),point=new T.Vector3(),origin=new T.Vector3(),end=new T.Vector3(),forward=new T.Vector3()
const tau=2*Math.PI
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
const fraction=(t,d)=>Math.max(0,Math.min(1,t/d))
const above=(a,out,raise)=>out.copy(a.base.position).setY(a.base.position.y+(a.flyLift??0)+raise)
const offscreen=(p,b)=>b && (p.x<b.x-170||p.z<b.y-170||p.x>b.x+b.w+170||p.z>b.y+b.h+400)
const records=(id,level)=>WC3_ABILITIES[id]?.levelStats?.[(level??1)-1] ?? WC3_ABILITIES[id]?.levelStats?.[0]

export function heroLife(id,f,life) {
  if(f.phase==='hit')return id==='ANst' || id==='ANia' ? .9 : life
  if(moving[id])return wcWaveTicks(id,records(id,f.spellLevel))/HZ+.4
  if(id==='ANcs')return f.seconds || Number(records(id,f.spellLevel).data.F)
  if(id==='AHtc'||id==='AOws'||id==='Awrs'||id==='ACtc')return 1.3
  if(id==='Afla'||id==='AHta'||id==='Andt')return f.seconds||life
  if(id==='Aspl')return .52
  if(id==='Adef'||id==='Aast')return 1.5
  if(id==='AEbl'||id==='ANbl'||id==='ANch'||id==='ANtm')return 1.35
  if(id==='AOhw')return 1.83
  if(id==='AUin')return 1.55
  if(id==='AHhb')return 2.8
  if(id==='AEfk')return 1.6
  if(id==='AHmt'||id==='AHre')return 1.6
  return life
}

export class HeroRelease extends HeroResources {
  cues=[]
  constructor(scene,loader,actors,brush,models) {
    super(scene,loader)
    this.actors=actors
    this.brush=brush
    this.models=models
  }

  anchor(id,key,entity,fallback) {
    const role=wc3SpellAnchors[id]?.[key]
    if(!role || entity==null)return fallback
    const actor=this.actors.get(entity),body=actor?.body
    if(!actor?.base || !body)return fallback
    const at=body.sockets?.effect?.(body,role,attached)
    if(at)return at
    if(role==='overhead'||role==='head'){
      const y=Math.max(20,body.bounds?.maxY??34)
      return above(actor,attached,role==='overhead'?y+6:y*.85)
    }
    if(role==='chest'||role==='chest,mount')return body.impactWorld?.(attached)??above(actor,attached,16)
    return fallback
  }

  // Keep ancillary impacts out of the projectile budget. Each entry came
  // from a visible, already resolved recipient or a successful spawn.
  cue(f,time) {
    const id=f.spellId
    if(!this.enabled || (!wc3HeroArt[id] && !eventArt[id] && id!=='Arev'))return
    this.request(id)
    const start=this.brush.floor(new T.Vector3(f.x,0,f.y),1)
    const p=this.brush.floor(new T.Vector3(f.tx??f.x,0,f.ty??f.y),f.targetAir?62:1)
    const born=f.tick==null?time:f.tick/HZ
    const life=Math.min(120,Math.max(id==='Apxf'?1/HZ:.2,f.seconds??1))
    const seed=(f.tick??0)*65537+(f.targetId??0)*43+(f.shooterId??0)
    if (id==='Apxf' || id==='Advm'){
      const a=this.actors.get(f.shooterId)
      start.y+=(a?.flyLift??0)+20
    }
    const cue={id,kind:f.spellArt,index:f.missileIndex,start,p,born,life,seed,target:f.targetId,source:f.shooterId}
    if(cue.kind==='recipient' && cue.target!=null) {
      const previous=this.cues.findIndex(e=>e.id===id && e.target===cue.target && e.kind===cue.kind)
      if(previous>=0)this.cues.splice(previous,1)
    }
    if (this.cues.length>=192)this.cues.shift()
    this.cues.push(cue)
  }

  beginFrame(time,bounds){
    this.begin(time,bounds)
    let keep=0
    for(const c of this.cues) {
      const t=time-c.born
      if(t>=c.life)continue
      const actor=this.actors.get(c.target)
      if((c.kind==='recipient'||c.id==='Apxf') && !actor?.base)continue
      const mark=requiredMark[c.id]
      if (mark && actor?.e?.heroView?.effectMarks?.includes(mark)) c.marked=true
      else if (c.marked)continue
      if(c.kind==='recipient' && actor?.base)above(actor,c.p,1)
      this.cues[keep++]=c
      if(t<0 || offscreen(c.p,bounds))continue
      const {id,p,seed,life}=c
      if(id==='Arev' || eventArt[id]){
        const key=id==='Arev'?revivals[WC3_UNIT_SPECS[actor?.e?.kind]?.race]:eventArt[id]
        if(key)this.pkb.render(key,p,null,t,life,1,seed,actor?.body?.pkbTint)
        continue
      }
      if(id==='Aneu'||id==='Ane2'||id==='Aall'){
        this.render('aneucaster',this.anchor(id,'aneucaster',c.source,point.copy(c.start).setY(c.start.y+72)),null,t,life,1,seed)
        this.render('aneutarget',this.anchor(id,'aneutarget',c.target,point.copy(p).setY(p.y+(actor?.body?.bounds?.maxY??32)+5)),null,t,life,1,seed)
        continue
      }
      if(id==='Apxf'){
        const dest=actor.body?.impactWorld?.()??above(actor,p,16)
        if(c.kind==='pulse'){
          if(!c.launched){
            const muzzle=this.actors.get(c.source)?.body?.muzzleWorld?.()
            if(muzzle)c.start.copy(muzzle)
            c.launched=true
          }
          this.arc('phoenix_missile_mini',c.start,dest,t,life,seed,5)
        }else this.particles.render('phoenix_missile_mini',dest,null,t+.001,.001,1,seed)
        continue
      }
      if(id==='Advm'){
        const dest=this.actors.get(c.source)?.body?.impactWorld?.()??c.start
        this.arc('devourmagicbirthmissile',p,dest,t,Math.min(life,distance(p,dest)/450),seed,14)
      }
      if (c.kind==='spawn') {
        const missile=id==='ANef'?spirits[c.index]:spawnFlight[id]
        if(missile) {
          const travel=Math.min(life*.7,.48)
          this.arc(missile,c.start,p,t,travel,seed,id==='AOmi'?10:36)
        }
        const key=summoned[id]
        if(key)this.render(key,p,null,t,life,1,seed)
        if (id==='AUan') this.particles.render('plaguecloudcaster',p,null,t,life,1,seed)
        continue
      }
      if (c.kind==='expire'){
        const key=id==='ANdo'?'doomdeath':id==='AOmi'?'mirrorimagedeathcaster':
          id==='AUan'?'undeadlargedeathexplode':'volcanodeath'
        this.render(key,p,null,t,life,1,seed)
        continue
      }
      if (id==='AUls') {
        // A feeding locust travels out and back only on an actual drain.
        point.copy(c.start).lerp(p,Math.sin(t/life*Math.PI))
        point.y+=17+8*Math.sin(6*t)
        forward.subVectors(p,c.start).multiplyScalar(t<life*.5?1:-1)
        this.render('locust',point,forward,t,Infinity,1,seed)
        continue
      }
      const key=contact[id]
      if(!key)continue
      point.copy(p)
      if (overhead.has(key))point.y+=Math.max(28,actor?.body?.bounds?.maxY??34)+6
      else if (id==='Atsp')this.brush.floor(point,1)
      else if (id!=='AEsf' && id!=='AEtq' && id!=='ANhs' && id!=='AUcs' && id!=='Aasl' && id!=='Aoar')point.y+=13
      const socket=this.anchor(id,key,c.target,point)
      if(id==='AEsh') this.models.render('wcfx_sAEsh',socket,null,t,life)
      this.render(key,socket,null,t,life,1,seed)
    }
    this.cues.length=keep
  }

  arc(key,from,to,t,duration,seed,height) {
    duration=Math.max(1/HZ,duration)
    const u=fraction(t,duration)
    point.copy(from).lerp(to,u)
    point.y+=4*u*(1-u)*height
    forward.subVectors(to,from)
    forward.y+=4*height*(1-2*u)
    const flightKey='flight-'+key
    if(this.particles.has(flightKey)){
      this.particles.render(flightKey,point,forward,t,t<duration?Infinity:duration,1,seed)
      return
    }
    if(t<duration)this.render(key,point,forward,t,Infinity,1,seed)
    else {
      this.particles.render(key,point,forward,t,duration,1,seed)
      if (this.meshes.has(key))this.meshes.render(key,point,forward,t,duration,1)
    }
  }

  // Weapon-owned autocast and manual projectiles use one motion track.
  // Keep the existing flight pass for its nine already installed meshes.
  travel(s,p,dir,age) {
    const id=s.attackSpellId ?? s.id
    const key=trail[id]
    if(!key || !this.has(key))return false
    if(id==='AHtb'||id==='AUdc'||id==='ANab'){
      const model=s.key && this.models?.render(s.key,p,dir,age,s.travel,1)
      if(!model)return false
      this.particles.render(key,p,dir,age,Infinity,1,s.seed)
      return true
    }
    return this.render(key,p,dir,age,Infinity,1,s.seed)
  }

  landing(s,p,age){
    const id=s.attackSpellId ?? s.id
    const key=trail[id]
    if(!key || s.missed)return false
    const hd=s.projectileKey && this.particles.has(s.projectileKey)
    if (this.has(key) && s.travel>0 && !hd) {
      forward.subVectors(p,s.start)
      this.particles.render(key,p,forward,s.travel+age,s.travel,1,s.seed)
    }
    if(id==='Alit' && !s.missed){
      this.render('boltimpact',p,null,age,.35,1,s.seed)
      if(this.beams.beam('CHIM',s.start,p,age,.24,s.seed))return true
    }
    if(id==='AUdc' && this.has('deathcoilspecialart')) {
      this.render('deathcoilspecialart',p,null,age,.65,1,s.seed)
      return true
    }
    // Only replay a released missile's Death emitters. Suppress the
    // ordinary arrow, artillery and orb landing that would otherwise follow.
    return !!hd || this.particles.has(key) || (id==='Aens'||id==='ACen') && this.has(key)
  }

  wave(s,t,key) {
    if(!this.has(key))return false
    const row=records(s.id,s.level),travel=s.waveSeconds ?? wcWaveTicks(s.id,row)/HZ
    const u=fraction(t,travel),w=s.wave
    const width=wcWaveHalfWidth(w,u*w.reach)
    forward.subVectors(s.p,s.start).setY(0).normalize()
    point.copy(s.start).lerp(s.p,u)
    this.brush.floor(point,s.id==='AOsh'?1:10)
    // Match the native horizontal silhouette to the front at this sample.
    // Half extents measured on the converted local X axis. Widen only
    // across the wave, never along the travel axis or in world height.
    const halfSpan=s.id==='AOsh'?62.5:s.id==='AUcs'?40.3:27.9
    const scale=s.id==='AOsh'?1:Math.max(.5,width/w.far)
    if(t<travel) {
      if(this.meshes.has(key))this.meshes.render(key,point,forward,t,Infinity,1,width/halfSpan)
      this.particles.render(key,point,forward,t,Infinity,scale,s.seed)
    } else this.particles.render(key,point,forward,t,travel,scale,s.seed)
    return true
  }

  shower(s,t,key) {
    if(!this.has(key))return false
    const row=records(s.id,s.level)
    const count=Math.max(1,Number(row.data.C))
    // The animated hail/fire projectile already falls for 0.767 s. Anchor
    // its Birth at ground height and let the original track supply the fall.
    for(let wave=Math.max(0,Math.floor(t)-1);wave<=Math.floor(t);wave++){
      for(let j=0;j<count;j++) {
        const age=t-wave-.11*j/count
        if(age<0 || age>=1.55)continue
        const seed=s.seed*256+wave*16+j
        const a=hash(seed)*tau,r=s.radius*.9*Math.sqrt(hash(seed+11))
        point.set(s.p.x+r*Math.cos(a),0,s.p.z+r*Math.sin(a))
        this.brush.floor(point,1)
        this.render(key,point,null,age,1.55,1,seed)
      }
    }
    return true
  }

  volley(s,t,key) {
    if(!this.has(key))return false
    const row=records(s.id,s.level)
    const interval=Math.max(1/HZ,Number(row.data.B))
    const count=s.id==='ANcs'?Number(row.data.C):1
    const travel=Math.min(interval,.54,Math.max(.15,distance(s.start,s.p)/(700*.375)))
    for(let v=Math.max(0,Math.floor((t-travel-.45)/interval));v<=Math.floor(t/interval);v++) {
      if (v*interval>=s.life-.01)continue
      for(let j=0;j<count;j++){
        const seed=s.seed*256+v*16+j
        const age=t-v*interval-j/count*(interval-travel)*.7
        if(age<0 || age>travel+.43)continue
        const a=hash(seed)*tau,r=s.radius*.84*Math.sqrt(hash(seed+27))
        end.set(s.p.x+r*Math.cos(a),0,s.p.z+r*Math.sin(a))
        this.brush.floor(end,2)
        this.arc(key,s.start,end,age,travel,seed,45)
      }
    }
    return true
  }

  // true means the original binding covers this draw. Otherwise leave
  // the old composition available for uninstalled or emitter-only cases.
  cast(s,t) {
    const {id,start,p,life,seed,phase}=s
    if(id==='AOww' && this.pkb.activeActors.has(s.source))return true
    if(id==='Ambt' || (id==='AIrc' && phase!=='hit')){
      if(this.pkb.render(eventArt[id],p,null,t,life,1,seed))return true
    }
    if(!this.enabled || !wc3HeroArt[id] || s.plan.shape==='interrupt')return false
    const hit=phase==='hit'
    const show=(key,at=p,scale=1)=>{
      if(!this.has(key))return false
      const owner=key==='manadraincaster'||key==='draincaster'?s.source:s.target??s.track
      this.render(key,this.anchor(id,key,owner,at),null,t,life,scale,seed)
      return true
    }
    if(s.wave && moving[id])return this.wave(s,t,moving[id])
    if(bolt[id] || id==='AHdr'||id==='ANdr') {
      const role=bolt[id]?.[hit?1:0] ?? (id==='ANdr'?'DRAL':'DRAM')
      const dest=s.center ?? end.copy(p).setY(p.y+18)
      const drawn=this.beams.beam(role,start,dest,t,life,seed)
      if (id==='AOcl' && !hit && t<.16 && this.has('lightningboltmissile'))
        this.arc('lightningboltmissile',start,dest,t,.14,seed,0)
      if(id==='AHdr'||id==='ANdr'){
        show(id==='AHdr'?'manadraincaster':'draincaster',start)
        show(id==='AHdr'?'manadraintarget':'draintarget',dest)
      } else show(id==='AEmb'?'manaburntarget':id==='AOhw'?'healingwavetarget':'boltimpact',dest)
      return drawn
    }
    origin.copy(start)
    this.brush.floor(origin,1)
    if(drawUnitSpell(this,s,t,origin))return true
    if(hit){
      if(id==='AOre')return false // countdown first, rebirth model on the confirmed return
      if(id==='ANca')return show('cleavedamagetarget')
      if(id==='AEah')return show('thornsauradamage')
      if(id==='AUav')return show('vampiricauratarget')
      if(id==='ANia')return show('firelorddeathexplode')
      if(id==='ANst')return show('stampedemissiledeath')
      if(id==='ANlm')return show('lavaspawnbirthmissile')
      return false
    }
    switch(id){
      case 'AHbz': return this.shower(s,t,'blizzardtarget')
      case 'ANrf': return this.shower(s,t,'rainoffiretarget')
      case 'ANcs': return this.volley(s,t,'tinkerrocketmissile')
      case 'ANhs': return this.volley(s,t,'healbottlemissile')
      case 'AHfs': {
        const base=show('flamestriketarget')
        show('flamestrikeembers')
        for(let j=0;j<3;j++){
          const a=seed+j*tau/3
          point.set(p.x+Math.cos(a)*s.radius*.42,0,p.z+Math.sin(a)*s.radius*.42)
          this.brush.floor(point,1)
          this.render(['flamestrike1','flamestrike2','flamestrike'][j],point,null,t-.1*j,life,1,seed*4+j)
        }
        return base
      }
      case 'AHmt': show('massteleportcaster',origin);return show('massteleportto')
      case 'AHre': return show('resurrectcaster',origin)
      case 'AHhb': return show('holyboltspecialart')
      case 'AHtc': return show('thunderclapcaster',origin,s.radius/68.3)
      case 'AHav': return show('avatarcaster',origin)
      case 'AHbn': return show('banishtarget')
      case 'AHds': return show('divineshieldtarget')
      case 'AEbl': case 'ANbl': show('blinkcaster',origin);return show('blinktarget')
      case 'AEfk': {
        // Both source clips carry their own blades. Place the second
        // radial set once, never another complete fan for every victim.
        const caster=show('fanofknivescaster',origin)
        const fan=show('fanofknivesmissile',end.copy(origin).setY(origin.y+23))
        return caster || fan
      }
      case 'AEer': case 'AOeq': case 'AUfn': {
        const key=id==='AEer'?'entanglingrootstarget':id==='AOeq'?'earthquaketarget':'frostnovatarget'
        const scale=id==='AEer'?1.14:Math.min(2.5,s.radius/(id==='AOeq'?95:40))
        const model=this.models.render('wcfx_s'+id,p,null,t,life,scale)
        this.particles.render(key,p,null,t,life,scale,seed)
        return model
      }
      case 'AEtq': return show('tranquility',p,s.radius/337.5)
      case 'AEsf': return show('starfallcaster')
      case 'AOre': return show('reincarnationtarget')
      case 'AOmi': show('levelupcaster',origin);return show('mirrorimagecaster',origin)
      case 'AOsf': return show('feralspirittarget',origin)
      case 'AOfs': return show('andt')
      case 'AOhx': return show('polymorphdoneground')
      case 'AOvd': return show('voodooaura')
      case 'AOws': return show('warstompcaster',origin,s.radius/66.8)
      case 'AUsl': show('sleepspecialart');return show('sleeptarget',end.copy(p).setY(p.y+42))
      case 'AUfu': return show('frostarmortarget')
      case 'AUin':
        if (!this.has('infernalbirth'))return false
        // Bring the 1067 ms ground key to Uin3's one-second contact.
        this.render('infernalbirth',p,null,t*1.067,life,1,seed)
        return true
      case 'AUdp': show('deathpactcaster',origin);return show('deathpacttarget')
      case 'AUdr': show('darkritualcaster',origin);return show('darkritualtarget')
      case 'AUdd': return show('deathanddecaytarget',p,s.radius/112.5)
      case 'AUls': return this.swarm(s,t)
      case 'ANef': return show(phase==='end'?'mirrorimagedeathcaster':'polymorphdoneground',origin)
      case 'ANtm': {
        if(!this.has('goldbottlemissile'))return false
        this.arc('goldbottlemissile',start,p,t,.36,seed,28)
        this.render('pileofgold',p,null,t-.36,life,1,seed)
        return true
      }
      case 'ANsi': return show('silenceareabirth')
      case 'ANht': return show('howlcaster',origin)
      case 'ANch': return show('charmtarget')
      case 'ANdh':
        if(!this.has('brewmastermissile'))return false
        this.arc('brewmastermissile',start,p,t,.37,seed,35)
        return true
      case 'AEim': case 'ANms':
        return this.has(id==='AEim'?'immolationtarget':'manashieldcaster')
      case 'ANso': case 'ANdo':
        return this.has(contact[id])
      case 'ANsg': case 'ANsq': case 'ANsw': case 'ANsy': case 'ANlm': case 'AEsv': case 'AHpx': case 'AEst':
        return this.has(spawnFlight[id] ?? summoned[id])
      case 'AUan': return this.has('animatedeadtarget')
      case 'ANvc': case 'ANst':return false // installed field and runner rigs
      default:return false
    }
  }

  swarm(s,t){
    if(!this.meshes.has('locust'))return false
    const row=records(s.id,s.level)
    const n=Math.min(Number(row.data.A),s.reduced?8:20)
    for(let i=0;i<n;i++){
      const age=t-i*Number(row.data.B)
      if(age<0)break
      const a=age*2.7+i*2.4,r=(18+hash(i+7)*36)*Math.min(1,age*4,(s.life-t)*2)
      point.set(s.p.x+Math.cos(a)*r,s.p.y+15+9*hash(i)+6*Math.sin(age*5+i),s.p.z+Math.sin(a)*r)
      forward.set(-Math.sin(a),0,Math.cos(a))
      this.meshes.render('locust',point,forward,age,Infinity,1)
    }
    return true
  }

  carapace(actor,time) {
    const rig=actor.body?.rig
    if (!rig)return
    let slots=armorNodes.get(rig)
    if (!slots) {
      slots=armorSlots.map(slot=>({node:rig.getObjectByName(slot.node),key:slot.key}))
      armorNodes.set(rig,slots)
    }
    for (const {node,key} of slots) {
      if (!node || !this.has(key))continue
      const matrix=getObjectWorldMatrix(node)
      point.setFromMatrixPosition(matrix)
      forward.setFromMatrixColumn(matrix,2).normalize()
      this.render(key,point,forward,time,Infinity,1,actor.e.id)
    }
  }

  attachment(id,actor,p,time) {
    const rig=actor.body?.rig
    if(!rig)return false
    let slots=socketNodes.get(rig)
    if(!slots)socketNodes.set(rig,slots=new Map())
    if(!slots.has(id))slots.set(id,sockets[id].map(([name,key])=>({
      key,base:name==='Origin',node:rig.getObjectByName(T.PropertyBinding.sanitizeNodeName(name+' Ref')),
    })))
    let i=0,drawn=false
    for(const {key,node,base} of slots.get(id)){
      if(!this.has(key) || !node && !base)continue
      if(node){
        const m=getObjectWorldMatrix(node)
        point.setFromMatrixPosition(m)
        forward.setFromMatrixColumn(m,2).normalize()
      }else point.copy(p)
      drawn=this.render(key,point,node?forward:null,time,Infinity,1,actor.e.id*8+i++)||drawn
    }
    return drawn
  }
  aura(id,actor,p,time) {
    if(sockets[id])return this.attachment(id,actor,p,time)
    const key=aura[id] ?? (id==='AEim'?'immolationtarget':id==='ANms'?'manashieldcaster':null)
    if(!key || !this.has(key))return false
    const starts=actor.wcAuraBorn ??= new Map()
    const last=starts.get(id)
    if(!last || time<last.at || time-last.at>.35)starts.set(id,{born:time,at:time})
    else last.at=time
    this.render(key,this.anchor(id,key,actor.e.id,p),null,time-starts.get(id).born,Infinity,1,actor.e.id)
    return true
  }
  reset(){super.reset();this.cues.length=0}
}
