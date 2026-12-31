// PLACEHOLDER_SC2. Non-hero spell releases, confirmed impacts and visible
// buffs. Persistent hazard boundaries remain owned by TacticalFieldVfx.
import * as T from 'three'
import {D} from '../../domain/shared.ts'
import {sc2AbilityArtPack} from './ability-assets.ts'
import {loadAbilityM3} from './ability-m3.mjs'
import {cocoonFor} from './ability-rigs.mjs'

const {clamp}=T.MathUtils
const point=new T.Vector3(),end=new T.Vector3(),axis=new T.Vector3(),third=new T.Vector3()
const maxTransient=144
const pointOf=(a,out,height=0)=>{
  const body=a.body
  if(body?.root)body.root.getWorldPosition(out)
  else out.copy(a.base.position)
  out.y+=height
  return out
}
const radiusOf=e=>D[e.kind]?.r??20
const factor=(radius,base)=>clamp((radius??base)/base,.28,2.5)
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)
const yawOf=a=>a.body?.root?.rotation.y??0

export class Sc2AbilityArt {
  bursts=[]
  sustained=new Map()
  frame=0
  disposed=false

  constructor(loader){this.loader=loader}

  prepare(scene){
    if(this.disposed || !scene || !this.loader?.loadModule || !sc2AbilityArtPack)return
    if(this.job)return this.job
    this.job=this.loader.loadModule(sc2AbilityArtPack).then(async ({default:data})=>{
      if(this.disposed)return
      const art=await loadAbilityM3(scene,data)
      if(this.disposed){art.dispose();return}
      this.art=art
    }).catch(error=>{
      console.warn('星际非英雄技能资源不可用，保留原有战场表现',error)
    })
    return this.job
  }

  async warm(renderer,camera,scene,target){
    await this.prepare(scene)
    if(!this.disposed)await this.art?.warm(renderer,camera,scene,target)
  }

  // A cast owns only the art explicitly assigned to it. Delay secondary
  // fronts on the match clock rather than sleeping or mutating an actor.
  cast(scene,id,from,to,now,options={}){
    if(this.disposed)return false
    if(!this.art){this.prepare(scene);return false}
    const {radius,shooterId,targetId,sourceKind,style}=options
    const phase=options.scPhase??options.phase
    const aim=to??from
    const cue=(key,clip,at,duration,scale=1,extra={})=>{
      if(this.bursts.length>=maxTransient)this.bursts.shift()
      if(options.fixedImpact && extra.attach===targetId)extra.attach=undefined
      this.bursts.push({key,clip,at:new T.Vector3().copy(at),duration,scale,
        born:now+(options.delay??0)+(extra.delay??0),extra,state:{}})
    }
    const shot=(key,arc,duration,scale=1)=>{
      cue(key,'Stand',from,duration,scale,{to:new T.Vector3().copy(aim),arc})
    }
    const line=(key,width,tint,duration,pull=false)=>{
      cue(key,null,from,duration,1,{end:new T.Vector3().copy(aim),width,tint,pull})
    }
    const self=options.type==='ready' && options.tx==null ? from : aim
    switch(id){
      case 'lurker_spike':
        cue('LurkerMPAttackSpike','Attack',aim,.53,.88,{ground:true,speed:2.7,yaw:options.yaw})
        break
      case 'lurker_contact':
        cue('LurkerMPAttackSpikeImpact','Birth',aim,.63,.84)
        break
      case 'stimpack':
        cue(style==='stimpack_end'?'StimpackEndImpact':'StimpackStartImpact','Birth',from,.66,.8,{attach:shooterId})
        break
      case 'snipe':
        cue('GhostSnipeAttackLaunch','Birth',from,.4,.82)
        line('GhostSnipeAttackBeam',9,0xffc27a,.24)
        cue('GhostSnipeAttackImpact','Birth 02',aim,.54,.84,{attach:targetId})
        break
      case 'kd8_charge': {
        const d=options.travelSeconds??clamp(distance(from,aim)/430,.09,.42)
        if(phase!=='impact')shot('KD8ChargeWeapon',36,d,1.15)
        if(phase!=='depart')cue('KD8Charge','Death',aim,1.25,factor(radius,56),{delay:phase==='impact'?0:d})
        break
      }
      case 'anti_armor_missile': {
        // This data build predates Shredder. The Raven's original Hunter
        // Seeker and impact replace the former Widow Mine / Banshee pair.
        const d=clamp(distance(from,aim)/530,.08,.47)
        shot('HunterSeekerWeapon',19,d,.94)
        cue('HunterSeekerAttackImpact','Death',aim,.88,factor(radius,64),{delay:d})
        break
      }
      case 'tactical_jump':
      case 'psionic_transfer':
      case 'blink': {
        const out=id==='tactical_jump'?'HyperjumpLaunch':id==='psionic_transfer'?'AdeptSpiritOut':'BlinkOriginModel'
        const into=id==='tactical_jump'?'HyperjumpImpact':id==='psionic_transfer'?'AdeptSpiritIn':'BlinkStopModel'
        const clip=id==='blink'?'Stand':'Birth'
        const h=id==='tactical_jump'?54:0
        const scale=id==='tactical_jump' ? .76 : 1
        if(phase!=='arrive')cue(out,clip,from,1.1,scale,{lift:h,center:id==='tactical_jump'})
        if(phase!=='depart')cue(into,clip,aim,1.1,scale,{lift:h,center:id==='tactical_jump'})
        break
      }
      case 'auto_turret':
        cue('AutoTurretReleaseMissileImpact','Death',self,.92,1)
        break
      case 'calldown_mule':
        cue('DropPodFalling','Birth',self,1.2,.83,{speed:2.8,ground:true})
        break
      case 'extra_supplies':
        // The permanent SupplyDropModel is tied to the visible depot.
        if(shooterId==null)cue('SupplyDropModel','Birth',self,1.3,1,{speed:2.8,ground:true})
        else this.state('supply'+shooterId,now).called=now
        break
      case 'scanner_sweep':
        cue('ScannerSweepModel','Birth',aim,.62,.62*factor(radius,384),{ground:true})
        break
      case 'burrow_mine':
      case 'unburrow_mine':
      case 'burrow_lurker':
      case 'unburrow_lurker':
      case 'uproot_crawler':
      case 'root_crawler':
        cue(id.endsWith('mine')?'BurrowFXSmall':id.endsWith('crawler')?'BurrowFXLarge':'BurrowFXMedium',
          id.startsWith('unburrow')||id==='uproot_crawler'?'Unburrow':'Burrow',self,1,1,{ground:true})
        break
      case 'burrow_down':
      case 'burrow_up': {
        const small=sourceKind==='sc2_baneling'||sourceKind==='sc2_zergling'
        const large=sourceKind==='sc2_queen'||sourceKind==='sc2_ultralisk'
        cue(small?'BurrowFXSmall':large?'BurrowFXLarge':'BurrowFXMedium',
          id==='burrow_up'?'Unburrow':'Burrow',self,.85,1,{ground:true})
        break
      }
      case 'sentinel_missile': {
        // Both Swarm missile actors explicitly override their unit model
        // with TornadoMissileWeapon. Only the impact differs by target plane.
        const air=!!options.targetAir
        const d=options.travelSeconds??clamp(distance(from,aim)/640,.09,.36)
        cue('WidowMineAttackLaunch','Birth',from,.6,.78,{ground:true})
        shot('TornadoMissileWeapon',air?32:47,d,1.35)
        cue(air?'WidowMineAirAttackImpact':'WidowMineAttackImpact','Death',aim,1.2,
          .83*factor(radius,56),{delay:d})
        break
      }
      case 'medivac_heal':
        if(shooterId!=null && targetId!=null)this.state('heal'+shooterId,now).pulse=now
        break
      case 'unload_all':
        if(sourceKind==='sc2_warp_prism'||sourceKind==='sc2_warp_prism_phasing')
          cue('ShuttleTransportUnloadModel','Stand',self,.7,.9)
        else return false
        break
      case 'morph_baneling':case 'morph_ravager':case 'morph_overseer':
      case 'morph_brood_lord':case 'morph_lurker': {
        if(phase!=='impact')return false
        const shell=cocoonFor(sourceKind)??cocoonFor('sc2_'+id.slice(6))
        if(!shell)return false
        const air=shell==='BroodLordCocoon'||shell==='OverlordCocoon'
        cue(shell,'Death',self,.78,1,{ground:true,lift:air?62:0,speed:1.95})
        break
      }
      case 'spawn_larva':
        cue('SpawningMutantLarva','Birth',self,1.6,1.1,{attach:shooterId})
        if(shooterId!=null)this.state('inject'+shooterId,now).called=now
        break
      case 'transfusion':
        cue('SquibTransfusion','Birth',aim,1.65,.88,{attach:targetId})
        break
      case 'build_creep_tumor':
      case 'spread_creep_tumor':
        if(options.type==='shot')shot('CreepTumorMissile',42,.36,.83)
        else cue('QueenCreepBirth','Birth',self,1.4,.68,{ground:true})
        break
      case 'corrosive_bile':
        if(phase==='impact')cue('RavagerCorrosiveBileImpact','Death',aim,1.2,factor(radius,34),{ground:true})
        else {
          shot('RavagerCorrosiveBileMissile',186,1.7,1.2)
          cue('RavagerCorrosiveBilePrecursor','Birth',aim,.72,factor(radius,34),{ground:true})
        }
        break
      case 'spawn_locusts':
        cue('LocustMPEggAttackLaunchModel','Unburrow',self,.9,.84,{ground:true})
        break
      case 'fungal_growth':
        shot('FungalGrowthMissile',24,.18,.92)
        cue('FungalGrowthImpact','Birth',aim,.5,factor(radius,72),{delay:.16})
        break
      case 'abduct':
        cue('YoinkImpactModel','Birth',aim,.68,.87)
        line('YoinkTentacle',18,0xffbe86,.38,true)
        break
      case 'blinding_cloud':
        cue('BlindingCloud','Birth',aim,1,.82*factor(radius,64),{ground:true})
        break
      case 'chrono_boost':
        cue('TimeWarp','Birth',self,.5,.68,{attach:targetId??shooterId,ground:true})
        break
      case 'warp_in':
        cue('WarpTrainModel','Stand',self,1,.76,{ground:true})
        break
      case 'guardian_shield':
        cue('GuardianShield','Birth',self,.6,.76*factor(radius,144),{attach:shooterId,ground:true})
        break
      case 'time_warp': {
        const duration=options.seconds>0?options.seconds:4
        const size=.704*factor(radius,90)
        cue('TemporalFieldGrowingBubbleModel','Birth',aim,duration,size,{ground:true,speed:5/duration})
        cue('TemporalFieldImpactModel','Stand',aim,duration,size,{ground:true,loop:true,gain:.55})
        break
      }
      case 'psi_storm':
        if(phase==='impact')cue('HighTemplarPsiStormImpact','Birth',aim,.42,.57*factor(radius,56),{ground:true})
        else {
          const duration=options.seconds>0?options.seconds:undefined
          const size=.34*factor(radius,56)
          cue('HighTemplarPsiStormModel','Birth 01',aim,Math.min(duration??.34,.34),size,{ground:true})
          if(duration>.34)cue('HighTemplarPsiStormModel','Stand',aim,duration-.34,size,{ground:true,delay:.34,loop:true})
        }
        break
      case 'feedback':
        cue('FeedbackLaunch','Stand',from,.55,.58)
        cue('FeedbackImpact','Stand',aim,.76,.57,{attach:targetId})
        break
      case 'archon_warp':
        cue('ArchonMergeStart','Birth',self,.84,.74,{ground:true})
        cue('ArchonMerge','Birth',self,1.82,.7,{ground:true})
        break
      case 'purification_nova':
        if(phase==='impact')cue('PurificationNovaImpact','Birth',aim,.85,.86*factor(radius,52),{ground:true})
        else cue('PurificationNovaBirth','Stand 04',aim,1.5,.85*factor(radius,52),{ground:true})
        break
      case 'hallucination':
        cue(phase==='end'?'HallucinationDeath':'HallucinationBirth',phase==='end'?'Death':'Stand',aim,.9,1,{attach:targetId})
        break
      case 'cloak_toggle':
        if(style==='cloak_off')cue('CloakUnitImpact','Stand',self,.47,.62,{attach:shooterId})
        else cue('CloakUnitImpact','Stand',self,.72,.85,{attach:shooterId})
        break
      case 'lock_on': {
        // The lock indicator and its actual missile pulses have different
        // lifetimes. A lock alone must not produce a second attack.
        if(options.type!=='shot' || options.tx==null)break
        const d=clamp(distance(from,aim)/760,.07,.35)
        cue('CycloneMissileLaunch','Birth',from,.34,.8)
        shot('CycloneMissileLarge',11,d,1.6)
        cue('CycloneMissileImpactLarge','Death',aim,.65,.69,{delay:d,attach:targetId})
        break
      }
      case 'afterburners':case 'prismatic_alignment':
        // The observed buff owns these effects, including their end.
        break
      default:return false
    }
    return true
  }

  playTransients(time,actors,heightAt){
    let write=0
    for(const slot of this.bursts){
      const {extra,duration,at,scale,key,clip,state}=slot
      const age=time-slot.born
      if(age>=duration)continue
      const owner=extra.attach!=null && actors.get(extra.attach)
      if(extra.attach!=null && !owner && state.followed)continue
      this.bursts[write++]=slot
      if(age<0)continue
      const u=age/duration
      point.copy(at)
      if(owner){
        const socket=!extra.ground && owner.body?.impactWorld?.()
        if(socket)point.copy(socket)
        else{
          pointOf(owner,point)
          // Preserve the caller's exact initial height and lateral offset
          // on custom rigs with no authored target socket.
          state.offset??=at.clone().sub(point)
          point.add(state.offset)
        }
        state.followed=true
      }
      if(extra.ground)point.y=heightAt?.(point.x,point.z)??0
      point.y+=extra.lift??0
      if(extra.end){
        end.copy(extra.end)
        if(extra.pull)end.lerp(point,clamp((u-.18)/.82,0,1))
        this.art.beams.draw(key,point,end,extra.width,extra.tint,1-u*u)
        continue
      }
      if(extra.to){
        point.lerp(extra.to,u)
        point.y+=4*extra.arc*u*(1-u)
        axis.subVectors(extra.to,at)
        axis.y+=4*extra.arc*(1-2*u)
        extra.dir=axis
      }
      this.art.play(state,key,clip,age*(extra.speed??1),time,point,scale,extra)
    }
    this.bursts.length=write
  }

  state(id,time){
    let s=this.sustained.get(id)
    if(!s){
      s={born:time}
      this.sustained.set(id,s)
    }
    s.frame=this.frame
    return s
  }

  attachments(a,e,actors,time){
    const body=a.body.abilityRig
    const r=radiusOf(e),yaw=yawOf(a)
    if(e.kind==='sc2_medivac' && e.healingTarget!=null){
      const patient=actors.get(e.healingTarget)
      if(patient && patient.e?.hp>0){
        const current=this.state('heal'+e.id,time)
        if(current.patient!==patient.e.id){
          current.patient=patient.e.id
          current.born=time
          current.contact={}
          current.channel={}
        }
        const launch=body&&this.art.anchor(body,'Ref_Center')
        const receiver=patient.body?.abilityRig
        const impact=receiver&&this.art.anchor(receiver,'Ref_Center')
        if(launch)launch.getWorldPosition(point)
        else pointOf(a,point,5)
        if(impact)impact.getWorldPosition(end)
        else pointOf(patient,end,Math.max(9,radiusOf(patient.e)*.85))
        const age=time-current.born
        const opacity=.71+.24*Math.max(0,1-(time-(current.pulse??current.born))/.21)
        this.art.beams.draw('MedivacHealBeam',point,end,12,0x62ff94,opacity)
        this.art.play(current.channel,'MedivacHealBeam',age<.234?'Birth':'Stand',age,time,end,.78,
          {loop:age>=.234,center:true})
        this.art.play(current.contact,'MedicHealModel','Birth',age,time,end,.73,{loop:true})
      }
    }
    if(e.kind==='sc2_ultralisk' && body && !a.body.workerAction &&
        (e.burrowed || e.spell==='Unburrow' || e.spell==='Burrow')){
      // UltraliskEx1 supplies these motions through RequiredAnims.m3a.
      // No other source animations or geometry are changed.
      const state=this.state('ultra'+e.id,time)
      if(state.model!==body){
        state.release?.()
        state.model=body
        state.mixer=new T.AnimationMixer(body)
        state.release=()=>{state.mixer.stopAllAction();state.mixer.uncacheRoot(body)}
        state.clip=null
      }
      const mode=e.spell==='Burrow'||e.spell==='Unburrow'?e.spell:'Stand Burrow'
      const clip=this.art.burrow.get(mode)
      if(state.clip!==clip){
        state.mixer.stopAllAction()
        state.clip=clip
        state.born=time
        state.action=state.mixer.clipAction(clip)
        state.action.reset().play()
        state.action.paused=true
      }
      state.action.time=mode==='Stand Burrow'?(time-state.born)%clip.duration:
        clamp((time-state.born)/.7,0,.999)*clip.duration
      state.mixer.update(0)
    }
    const cocoon=cocoonFor(e.morphTarget)
    if(cocoon && e.kind!=='sc2_egg' && body){
      const state=this.state('cocoon'+e.id,time)
      const phase=e.morphProgress??0
      const t=time-state.born
      const birth=phase<.2 && t<1.1
      pointOf(a,point)
      this.art.play(state,cocoon,birth?'Birth':'Stand',birth?t*2.72:t,time,point,1,{replace:a.body,loop:!birth})
    }
    if(e.morphTarget==='sc2_archon' && e.morphProgress>=.4){
      const state=this.state('merge'+e.id,time)
      pointOf(a,point)
      this.art.play(state,'ArchonMerge','Stand 01',time-state.born,time,point,.78,{loop:true,yaw})
    }
    if(e.barrierActive && e.kind==='sc2_immortal'){
      const state=this.state('barrier'+e.id,time)
      state.turret??=body?.getObjectByName('BONE_Turret')
      if(state.turret)state.turret.getWorldPosition(point)
      else pointOf(a,point,10)
      this.art.play(state,'ImmortalOverload','Stand',time-state.born,time,point,1,{loop:true,yaw})
    }
    if(e.guardianShield){
      const state=this.state('guardian'+e.id,time)
      const age=time-state.born
      pointOf(a,point)
      if(age>=.6)this.art.play(state,'GuardianShield','Stand 01',age,time,point,.76,{loop:true,yaw})
    }
    if(e.afterburning || (e.spell==='Charge' && e.kind==='sc2_zealot')){
      const state=this.state('thrust'+e.id,time)
      pointOf(a,point)
      this.art.play(state,e.afterburning?'Medivac':'Zealot',e.afterburning?'Spell B':'Walk Spell',
        time-state.born,time,point,1,{anchor:body,yaw,loop:true})
    }
    if(e.abilityCharge){
      const state=this.state('charge'+e.id,time)
      pointOf(a,point,9)
      if(e.abilityCharge==='yamato_cannon'){
        point.x+=Math.sin(yaw)*r
        point.z+=Math.cos(yaw)*r
        this.art.play(state,'BattlecruiserYamatoAttackChargeModel','Stand',time-state.born,time,point,.94,{loop:true,yaw})
      }else{
        this.art.play(state,'HyperjumpLaunch','Birth',(time-state.born)*.36,time,point,.46,{yaw,gain:.34})
      }
    }
    if(e.lockTargetId!=null || e.armorDebuffed){
      const enemy=e.lockTargetId!=null?actors.get(e.lockTargetId):a
      if(enemy && enemy.e?.hp>0){
        const state=this.state('target'+e.id,time)
        pointOf(enemy,end,radiusOf(enemy.e)*.8)
        this.art.play(state,'CycloneTargetingBeam','Stand',time-state.born,time,end,.82,{loop:true,center:true})
        if(enemy!==a){
          pointOf(a,point,r*.85)
          this.art.beams.draw('CycloneTargetingBeam',point,end,6,0xff8554,.82)
        }
      }
    }
    if(e.extraSupply){
      const state=this.state('supply'+e.id,time)
      const age=time-(state.called??state.born)
      pointOf(a,point)
      const lowered=e.kind==='sc2_supply_depot_lowered'
      const drop=state.called!=null && age<1.24
      if(state.lowered!=null && state.lowered!==lowered)state.changed=time
      state.lowered=lowered
      const moving=state.changed!=null && time-state.changed<.72
      const clip=drop?'Birth':moving?(lowered?'Burrow':'Unburrow'):lowered?'Stand Burrow':'Stand'
      this.art.play(state,'SupplyDropModel',clip,
        drop?age*3:moving?(time-state.changed)*3.7:age,time,point,1,{yaw,loop:!drop&&!moving})
    }
    if(e.injecting){
      const state=this.state('inject'+e.id,time)
      pointOf(a,point,r*.56)
      point.x+=Math.sin(yaw)*r*.6
      point.z+=Math.cos(yaw)*r*.6
      this.art.play(state,'LarvaSuperEgg',state.called!=null && time-state.called<.85?'Birth':'Stand 01',
        (time-state.born)*3.5,time,point,.85,{yaw,loop:true})
    }
    if(e.generatingCreep && !e.moving){
      const state=this.state('creep'+e.id,time)
      pointOf(a,point,-12)
      this.art.play(state,'OverlordGenerateCreepModel','Stand',time-state.born,time,point,.82,{loop:true,yaw})
    }
    if(e.fungalSlowed){
      const state=this.state('fungal'+e.id,time)
      pointOf(a,point,r*.5)
      this.art.play(state,'FungalGrowth','Stand',time-state.born,time,point,clamp(r/30,.34,1.14),{loop:true})
    }
    if(e.chronoBoosted){
      const state=this.state('chrono'+e.id,time)
      pointOf(a,point)
      this.art.play(state,'TimeWarp','Stand 01',time-state.born,time,point,clamp(r/68,.42,1.12),{loop:true})
    }
    if(e.prismatic){
      pointOf(a,point,8)
      end.copy(point)
      end.x+=Math.sin(yaw)*32
      end.z+=Math.cos(yaw)*32
      for(let i=0;i<3;i++){
        const angle=time*5+i*2.0944
        third.set(point.x+Math.cos(yaw)*Math.sin(angle)*16,point.y+Math.cos(angle)*16,
          point.z-Math.sin(yaw)*Math.sin(angle)*16)
        this.art.beams.draw('VoidRayChargeBase',third,end,7,0x83e9ff,.92)
      }
    }
  }

  sync(scene,frame,time,actors,heightAt){
    if(!this.art || this.disposed || !scene || !actors)return
    const art=this.art
    this.frame++
    art.begin()
    this.playTransients(time,actors,heightAt)
    for(const a of actors.values()){
      const e=a.e
      if(!e || e.hp<=0 || !a.body?.root)continue
      if(e.morphTarget || e.afterburning || e.spell==='Charge' || e.abilityCharge || e.barrierActive || e.guardianShield ||
          (e.kind==='sc2_medivac' && e.healingTarget!=null) || e.kind==='sc2_ultralisk' ||
          e.lockTargetId!=null || e.armorDebuffed || e.extraSupply || e.injecting ||
          e.generatingCreep || e.fungalSlowed || e.chronoBoosted || e.prismatic)
        this.attachments(a,e,actors,time)
    }
    if(frame?.hazardZones)for(const z of frame.hazardZones){
      const state=this.state(z.kind+':'+z.x+','+z.y+':'+z.team,time)
      point.set(z.x,heightAt?.(z.x,z.y)??0,z.y)
      const age=time-state.born
      const options={loop:true,gain:.53}
      if(z.kind==='blinding_cloud' && age>.8)
        art.play(state,'BlindingCloud','Stand',age,time,point,.75*factor(z.r,64),options)
      if(z.kind==='psi_storm' && age>.34)
        art.play(state,'HighTemplarPsiStormModel','Stand',age,time,point,.34*factor(z.r,56),options)
      if(z.kind==='corrosive_bile')
        art.play(state,'RavagerCorrosiveBilePrecursor','Stand',age,time,point,.76*factor(z.r,34),options)
      if(z.kind==='purification_nova')
        art.play(state,'PurificationNova','Birth',age,time,point,.67*factor(z.r,52),options)
    }
    if(frame?.sweeps)for(const z of frame.sweeps){
      if(z.spellId || z.team!==(frame.viewerTeam??0))continue
      const state=this.state('scan:'+z.x+','+z.y,time)
      point.set(z.x,heightAt?.(z.x,z.y)??0,z.y)
      if(time-state.born>=.6)art.play(state,'ScannerSweepModel','Stand',time-state.born,time,point,.8*factor(z.r,384),{loop:true,gain:.53})
    }
    for(const [key,state] of this.sustained)if(state.frame!==this.frame){
      state.release?.()
      this.sustained.delete(key)
    }
    art.finish(time)
  }

  reset(){
    for(const state of this.sustained.values())state.release?.()
    this.sustained.clear()
    this.bursts.length=0
    this.art?.reset()
  }
  dispose(){
    this.disposed=true
    this.reset()
    this.art?.dispose()
    this.art=this.job=null
  }
}
