import * as T from 'three'
import {ReaperFall} from './fall.mjs'
import {ReaperPowerLoss} from './power-loss.mjs'
import {brakeAt,cruiseAt,cruiseTime,glideAt,glideEnd,GlideTurn} from './glide.mjs'
import {Thrusters} from './thrusters.mjs'
import {ReaperFlight,previewSeconds} from './flight.mjs'

const SCALE=16.7
const jump=['Jump Start','Jump','Jump End']
const unload=['Unload','Unload End']
const {clamp}=T.MathUtils

// Both variants drive the same 01M joints. Preserve an unedited path to the
// PLACEHOLDER_SC2 takes for direct in-match comparison.
export class ReaperView {
  root=new T.Group()
  local=new T.Group()
  shot=-Infinity
  cast=-Infinity
  exit=-Infinity
  height=0
  fromHeight=0
  fromSway=0
  steering=new GlideTurn()
  lastTravel=-Infinity
  aimWeight=0
  aimPose=new T.Quaternion()
  dying=false
  constructor(asset,team,settings){
    this.settings=settings
    this.team=team
    this.variant=settings.variant
    this.root.name='reaper.01M'
    this.root.add(this.local)
    this.local.scale.setScalar(SCALE)
    this.rig=asset.rig.clone()
    const joint=name=>this.rig.getObjectByName(name)
    this.live=asset.names.map(joint)
    this.loss=asset.names.map(n=>joint(n.replace(/^Live_/,'Death_')))
    this.supports=asset.supports
    this.shoes=this.supports.filter(p=>p.sole)
    this.feet=['R','L'].map(s=>{
      const foot=joint('Live_Bone_Foot_'+s)
      return {foot,ends:foot.userData.sole.map(p=>new T.Vector3(...p))}
    })
    this.ports=['R','L'].map(s=>joint('Muzzle_'+s))
    this.current=this.ports[0]
    const skin=this.skin=new T.Skeleton(this.live.slice(),this.live.map(()=>new T.Matrix4()))
    const mesh=this.mesh=new T.SkinnedMesh(asset.geometry,asset.paint[team===1?1:0])
    mesh.name='Reaper'
    mesh.bindMode=T.DetachedBindMode
    mesh.bind(skin,new T.Matrix4())
    mesh.castShadow=mesh.receiveShadow=true
    mesh.boundingSphere=new T.Sphere(new T.Vector3(0,1,0),3.1)
    this.local.add(mesh)
    this.chest=joint('Live_Bone_Chest_Top')
    this.thrusters=new Thrusters(asset.thrusters,this.local,this.chest,
      this.feet,asset.tints[team===1?1:0],settings)
    this.mixer=new T.AnimationMixer(this.rig)
    const action=c=>{
      const a=this.mixer.clipAction(c).setLoop(T.LoopOnce,1)
      a.clampWhenFinished=true
      return a
    }
    this.actions=new Map(asset.clips.map(c=>[c.name,action(c)]))
    this.enhanced=new Map(asset.optimized.map(([key,c])=>[key,action(c)]))
    const upper=new Map(this.enhanced.get('Attack').getClip().tracks
      .filter(t=>/^Live_Bone_(Chest_Top|HEAD|Arm_[RL]|4arm_[RL]|Hand_[RL])\.quaternion$/.test(t.name))
      .map(t=>[t.name.split('.')[0],t.createInterpolant()]))
    this.joints=[]
    this.rig.traverse(o=>{
      if(/^Live_(Bone|Pod)/.test(o.name))this.joints.push({
        o,from:o.position.clone(),turn:o.quaternion.clone(),to:o.position.clone(),goal:o.quaternion.clone(),
        banks:asset.turns.map(pose=>pose.get(o.name)),aim:upper.get(o.name)
      })
    })
    this.vaultDuration=jump.reduce((d,n)=>d+this.duration(n),0)
    this.sample('Stand',0)
  }

  select(name){return (this.variant==='enhanced'&&this.enhanced.get(name))||this.actions.get(name)}
  duration(name){return this.select(name).getClip().duration}
  savePose(){
    this.fromHeight=this.height
    this.fromSway=this.rig.position.x
    for(const p of this.joints){
      p.from.copy(p.o.position);p.turn.copy(p.o.quaternion)
    }
  }
  sample(name,time,fallen=false,collapseBlend){
    const action=this.select(name)
    const changed=action!==this.action
    const crossfade=changed&&this.action&&!fallen&&this.variant==='enhanced'&&
      this.clock!=null&&this.activeName!==name&&!name.startsWith('Jump')
    if(crossfade){
      this.savePose()
      this.fadeStart=this.clock
    }else if(changed)this.fadeStart=undefined
    // Restore sampled local values before the mixer writes changed channels.
    // Otherwise paused blends accumulate on a repeated frame.
    if(this.blended)for(const p of this.joints){
      p.o.position.copy(p.to);p.o.quaternion.copy(p.goal)
    }
    this.blended=false
    if(action!==this.action){
      this.action?.stop()
      this.action=action.reset().play()
      this.activeName=name
      this.skin.bones=name==='Death'?this.loss:this.live
    }
    action.time=clamp(time,0,this.duration(name))
    this.mixer.update(0)
    const enhanced=this.variant==='enhanced'&&!fallen
    const steering=this.clock!=null&&this.mode==='walk'?this.steering.value:0
    const glide=enhanced&&name==='Walk'?glideAt(action.time,steering):null
    const corner=glide?.corner??0
    const progress=collapseBlend??(this.fadeStart==null||this.clock==null?1:
      T.MathUtils.smoothstep(this.clock-this.fadeStart,0,name==='Attack'?.075:name==='Walk'?.105:.135))
    const aim=glide?this.aimWeight:0
    if(progress<1||Math.abs(corner)>.001||aim>0){
      for(const p of this.joints){
        p.to.copy(p.o.position);p.goal.copy(p.o.quaternion)
        const bank=p.banks[corner>0?1:0]
        if(bank)p.o.quaternion.slerp(bank,Math.abs(corner))
        if(aim&&p.aim)p.o.quaternion.slerp(this.aimPose.fromArray(p.aim.evaluate(this.aimTime)),aim)
        p.o.position.lerp(p.from,1-progress);p.o.quaternion.slerp(p.turn,1-progress)
      }
      this.blended=true
    }
    this.rig.position.set(T.MathUtils.lerp(this.fromSway,glide?.sway??0,progress),0,0)
    this.rig.updateMatrixWorld(true)
    // Measure in the unit's own frame. The actor layer applies map height,
    // slope and facing to the outer group after the sole correction.
    let low=Infinity
    for(const {slot,points} of fallen?this.supports:this.shoes){
      const m=this.skin.bones[slot].matrixWorld.elements
      for(const p of points)low=Math.min(low,m[1]*p.x+m[5]*p.y+m[9]*p.z+m[13])
    }
    const plant=name==='Stand'||name==='Stand 01'||name==='Walk'||name==='Attack'||name==='Fidget'
    this.height=T.MathUtils.lerp(this.fromHeight,glide?.height??0,progress)
    this.rig.position.y=plant||collapseBlend!=null?this.height-low:Math.max(0,-low)
    this.rig.updateMatrixWorld(true)
    this.thrusters?.update(enhanced,glide,this.clock??action.time,
      this.height+this.local.position.y/SCALE,this.windAt)
  }
  sequence(names,seconds){
    for(const n of names){
      if(seconds<=this.duration(n)){this.sample(n,seconds);return}
      seconds-=this.duration(n)
    }
    const last=names.at(-1)
    this.sample(last,this.duration(last))
  }
  crossCliff(e,progress){
    if(!this.vault){
      this.vault=new ReaperFlight(this,e,this.clock??0)
      this.mesh.visible=false
      this.thrusters.update(false)
    }
    const [from,to,peak=Math.max(from,to)]=e.cliffHeights??[0,0,0]
    const floor=e.cliffHeights?(this.settings.surfaceHeightAt?.(e.x,e.y)??0):0
    const f=T.MathUtils.smoothstep
    // Gain height before the uphill lip (or narrow ridge crest). On the way down,
    // clear the edge first. Only the visible suit moves; the ring stays on the terrain.
    const travel=to>from?f(progress,0,.53):f(progress,.47,1)
    const ridgeLift=Math.max(0,peak-Math.max(from,to))
    const clearance=(26+ridgeLift)*f(progress,0,.26)*(1-f(progress,.74,1))
    this.local.position.y=.32*SCALE+Math.max(0,T.MathUtils.lerp(from,to,travel)+clearance-floor)
    const age=this.clock==null?progress*previewSeconds:Math.max(0,this.clock-this.vault.start)
    this.vault.cross(progress,age)
    this.mode='jump'
  }
  endVault(){
    if(!this.vault)return
    this.vault.dispose()
    this.vault=null
    this.mesh.visible=true
    this.local.position.y=0
  }
  preview(clip,seconds,variant){
    this.variant=variant
    this.clock=undefined
    this.fadeStart=undefined
    this.aimWeight=0
    if(clip.key==='vault'&&variant==='enhanced'){
      const u=clamp(seconds/previewSeconds,0,1)
      // A stationary GM copy has no terrain crossing or gameplay orders.
      this.crossCliff({id:0,team:this.team,x:0,y:0},u)
      return
    }
    this.endVault()
    if(clip.list)return this.sequence(clip.list,seconds)
    if(clip.key!=='drill')return this.sample(clip.key,seconds,clip.key.startsWith('Death'))
    // Evaluate the same upper-body overlay at an absolute time on GM seeks.
    const change=1.45,back=change+this.duration('Attack')
    const walk=this.duration('Walk')
    if(variant==='enhanced'){
      this.aimWeight=clamp((seconds-change)/.085,0,1)-clamp((seconds-back)/.16,0,1)
      this.aimTime=clamp(seconds-change,0,back-change)
      return this.sample('Walk',cruiseTime(seconds))
    }
    if(seconds<change)return this.sample('Walk',seconds%walk)
    if(seconds<back)return this.sample('Attack',seconds-change)
    this.sample('Walk',(seconds-back)%walk)
  }
  unload(time){this.exit=time}
  fire(time,style,targetAir=false){
    if(this.dying)return
    if(this.flight){
      this.flight.fire(time,targetAir)
      return
    }
    if(style==='kd8'){
      this.cast=time
      this.current=this.ports[0]
      return
    }
    // A staggered effect can send two shot events for one trigger pull.
    if(time-this.shot>.32){
      this.round=time-this.shot<1.15?1-(this.round??0):0
      this.shot=time
      if(this.mode!=='attack'&&this.variant==='original')this.sample('Attack',0)
      // The original clip alternates which pistol is extended. Do not
      // rewind a sustained attack when the next simulation volley arrives.
      const [r,l]=this.ports
      this.first=r.matrixWorld.elements[14]>=l.matrixWorld.elements[14]?r:l
      this.current=this.first
    }else this.current=this.first===this.ports[0]?this.ports[1]:this.ports[0]
  }
  healingPoint(out){
    const airborne=this.flight??this.vault
    if(airborne)return airborne.chest.localToWorld(out.set(0,138,-28))
    out.setFromMatrixPosition(this.chest.matrixWorld)
    out.y+=.13
    return this.local.localToWorld(out)
  }
  thrustLight(out){
    const air=this.flight??this.vault
    return air?air.rig.thrustLight(out):this.thrusters?.thrustLight(out)??0
  }
  muzzleWorld(){
    if(this.flight)return this.flight.muzzle(this.flight.shotAir)
    if(this.vault)return this.vault.muzzle(false)
    const p=new T.Vector3().setFromMatrixPosition(this.current.matrixWorld)
    return this.local.localToWorld(p)
  }
  update(e,time,windAt){
    if(this.dying)return
    this.clock=time
    this.windAt=windAt
    if(e.flying){
      if(!this.flight){
        if(this.vault){
          this.flight=this.vault
          this.vault=null
          this.flight.promote(time,this.local.position.y/SCALE)
        }else this.flight=new ReaperFlight(this,e,time)
        this.local.position.y=0
        this.mesh.visible=false
        this.thrusters?.dispose()
        this.thrusters=null
        this.mode='flight'
      }
      this.flight.update(e,time,clamp(time-(this.previous??time),0,.15),this.root.position.y/SCALE)
      this.previous=time
      return
    }
    if(this.variant!==this.settings.variant){
      const phase=this.mode==='walk'?(this.gait%this.duration('Walk'))/this.duration('Walk'):0
      this.variant=this.settings.variant
      this.gait=phase*this.duration('Walk')
      this.steering.reset(e)
    }
    const dt=clamp(time-(this.previous??time),0,.15)
    this.previous=time
    this.local.position.y=0
    if(e.cliffProgress!=null){
      const progress=clamp(e.cliffProgress,0,1)
      if(this.variant==='enhanced')return this.crossCliff(e,progress)
      this.endVault()
      this.mode='jump'
      if(e.cliffHeights){
        const [from,to,peak=Math.max(from,to)]=e.cliffHeights
        const arc=4*progress*(1-progress)
        const ridgeLift=Math.max(0,peak-Math.max(from,to))
        const at=T.MathUtils.lerp(from,to,progress)+arc*(26+.55*Math.abs(to-from)+ridgeLift)
        const floor=this.settings.surfaceHeightAt?.(e.x,e.y)??0
        this.local.position.y=Math.max(0,at-floor)
      }
      this.sequence(jump,progress*this.vaultDuration)
      return
    }
    if(this.vault){
      this.endVault()
      this.steering.reset(e)
      this.lastTravel=time
      this.gait=cruiseAt
      this.mode='walk'
      this.aimWeight=0
      this.fadeStart=undefined
    }
    if(e.spell==='Spell'&&!this.spelling&&time-this.cast>.3)this.cast=time
    this.spelling=e.spell==='Spell'
    const enhanced=this.variant==='enhanced'
    const aiming=e.firing||e.combatReady||time-this.shot<.88
    const casting=time-this.cast<this.duration('Spell')
    // A target moving around the range boundary generates 20 Hz stop/start
    // pulses. Keep the lower body airborne and aim with the existing gun
    // tracks. Neither the grace period nor the blend defers an actual shot.
    if(e.moving)this.lastTravel=time
    const chase=enhanced&&this.mode==='walk'&&!casting&&
      (time-this.lastTravel<.11||aiming||e.order==='attack'&&e.target!=null)
    if(e.moving||chase){
      this.exit=this.cast=-Infinity
      if(!enhanced)this.shot=-Infinity
      if(this.mode!=='walk'){
        this.steering.reset(e)
        this.gait=0
        this.aimWeight=this.mode==='attack'?1:0
        // A new order during the flare should not replay ignition in midair.
        if(this.mode==='brake'&&this.variant==='enhanced'){
          this.savePose()
          this.fadeStart=time
          if(this.height>.06)this.gait=cruiseAt
        }
      }
      this.mode='walk'
      if(enhanced){
        this.steering.advance(e,dt)
        const ready=aiming&&e.order!=='move'
        this.aimWeight=clamp(this.aimWeight+(ready?dt/.085:-dt/.16),0,1)
        const half=this.duration('Attack')*.5
        this.aimTime=(this.round??0)*half+clamp((time-this.shot)*(e.attackRate??1),0,half-.001)
      }
      const step=dt*(e.moveRate??1)
      this.gait+=step+(enhanced&&this.gait<cruiseAt?Math.min(step*1.6,cruiseAt-this.gait):0)
      this.sample('Walk',enhanced?cruiseTime(this.gait):this.gait%this.duration('Walk'))
      return
    }
    if(casting){
      this.mode='cast'
      this.sample('Spell',time-this.cast)
      return
    }
    if(e.firing||time-this.shot<.8){
      if(this.mode!=='attack')this.volley=0
      this.mode='attack'
      this.exit=-Infinity
      this.volley+=dt*(e.attackRate??1)
      const duration=this.duration('Attack')
      const age=Math.max(0,time-this.shot)
      const shotTime=(this.round??0)*duration*.5+Math.min(age*(e.attackRate??1),duration*.5-.001)
      this.sample('Attack',this.variant==='enhanced'&&age<.8?shotTime:this.volley%duration)
      return
    }
    if(time-this.exit<this.duration('Unload')+this.duration('Unload End')){
      this.mode='exit'
      this.sequence(unload,time-this.exit)
      return
    }
    // Only free stops play the brake. A shot, grenade, jump or new order
    // always takes priority, even if the feet have not touched down yet.
    if(this.variant==='enhanced'){
      if(this.mode==='walk'&&this.height>.06){
        this.savePose()
        this.fadeStart=this.stopping=time
        this.mode='brake'
      }
      const brakeTime=(time-this.stopping)*2.5
      if(this.mode==='brake'&&brakeTime<glideEnd-brakeAt){
        this.sample('Walk',brakeAt+brakeTime)
        return
      }
    }
    if(this.mode!=='idle')this.rest=time
    this.mode='idle'
    const age=time-this.rest
    const phase=(age+e.id*.731)%19
    const name=age>3&&phase<this.duration('Fidget')?'Fidget':
      age>3&&phase>11&&phase<11+this.duration('Stand 01')?'Stand 01':'Stand'
    const t=name==='Stand'?(age+e.id*.283)%this.duration(name):name==='Fidget'?phase:phase-11
    this.sample(name,t)
  }
  soles(){
    if(this.flight||this.mode==='jump'||this.height>.003||
      (this.mode==='walk'&&this.variant==='enhanced'))return []
    return this.feet.map(({foot,ends})=>{
      const [a,b]=ends.map(p=>p.clone().applyMatrix4(foot.matrixWorld).multiplyScalar(SCALE))
      return {x:(a.x+b.x)/2,z:(a.z+b.z)/2,width:.206*SCALE,length:Math.hypot(b.x-a.x,b.z-a.z),
        heel:a.y,toe:b.y,cut:1.1,yaw:Math.atan2(b.x-a.x,b.z-a.z)}
    })
  }
  fall(event,start,style){
    this.dying=true
    // A death in the crossing inherits the raised mesh and its actual
    // altitude. This hand-off does not change the victim's target layer.
    if(this.vault){
      this.flight=this.vault
      this.vault=null
      this.root.position.y+=this.local.position.y
      this.local.position.y=0
    }
    // The remains layer traverses every mesh under local, including hidden
    // ones. Remove the emitters before it takes ownership of the suit.
    this.flight?.rig.stopJets()
    this.thrusters?.dispose()
    this.thrusters=null
    this.local.visible=true
    if(event.deathType==='normal'||(!event.deathType&&style==='collapse')){
      return new ReaperPowerLoss(this,event)
    }
    this.local.position.y=0
    return new ReaperFall(this,event,style)
  }
  dispose(){
    this.vault?.dispose()
    this.flight?.dispose()
    this.thrusters?.dispose()
    this.mixer.stopAllAction();this.mixer.uncacheRoot(this.rig)
    this.skin.dispose()
    this.root.removeFromParent();this.root.clear()
  }
}
