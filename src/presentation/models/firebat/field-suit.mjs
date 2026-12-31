// PLACEHOLDER_SC2. Use the native rig for locomotion, basic fire and falls.
// One visible 07 rig retains all the sockets used by exhaust and casualties.
import {MathUtils} from 'three'
import profile from '../../../../assets/units/firebat/07/Firebat-07-Motion.json'
import {Suit} from './suit.mjs'
import {FirebatPose} from './retarget.mjs'
import {FirebatForefeet} from './forefoot.mjs'
import {poseSampleDue} from '../field-pose.mjs'

const {clamp,smoothstep}=MathUtils

export class FieldSuit extends Suit {
  walkTime=0
  walking=0
  #lastPoseSample=-Infinity
  #lastPoseAge=0

  constructor(asset,tint,forefootAsset){
    super(asset,tint)
    this.original=this.mesh.skeleton
    this.geometry=asset.geometry
    this.pose=new FirebatPose(this.rig,asset.geometry,this.original.bones,profile)
    this.landing=profile.landing
    this.silentLanding=profile.silentLanding
    this.acidArms=profile.acidArms
    this.forefootAsset=forefootAsset
    this.mesh.boundingSphere.radius=3.2
    // These are the joints that both drivers overwrite on every sample.
    // Only the legs may ease into an attack. Aim and emitter positions
    // have to be correct on the first active tick.
    const legs=this.march.legs.flatMap(leg=>[leg.boot,leg.shin,leg.thigh,leg.cap])
    const body=[this.march.pelvis,...this.march.pose.map(item=>item.b)]
    this.transition=[...legs,...body].map(b=>({
      b,leg:legs.includes(b),p:b.position.clone(),q:b.quaternion.clone(),s:b.scale.clone()
    }))
  }

  switchDriver(driver,time){
    if(this.driver!==undefined){
      this.changeAt=time
      for(const {b,p,q,s} of this.transition){
        p.copy(b.position);q.copy(b.quaternion);s.copy(b.scale)
      }
    }
    if(driver!=='skill'&&this.current){
      // Restore the mixer base before releasing the 07 clip, including
      // petals and vents which are not channels of the walking skeleton.
      this.march.restore()
      this.current.stop()
      this.current=null
      this.march.capture()
    }
    // The legacy mixer must not try to release a Basic clip it never played.
    if(driver==='skill')this.lastMode=undefined
    this.driver=driver
  }

  settle(time){
    if(this.changeAt===undefined)return
    const blendBody=this.driver==='idle'||this.driver==='death'
    const weight=1-smoothstep(time-this.changeAt,0,this.driver==='idle' ? .15 : .10)
    if(!weight){this.changeAt=undefined;return}
    for(const {b,leg,p,q,s} of this.transition){
      if(!blendBody&&!leg)continue
      b.position.lerp(p,weight)
      b.quaternion.slerp(q,weight)
      b.scale.lerp(s,weight)
    }
    this.rig.updateMatrixWorld(true)
  }

  setFeet(enabled){
    if(enabled){
      this.feet??=new FirebatForefeet(this.geometry,this.original,this.forefootAsset)
      this.mesh.geometry=this.feet.geometry
      this.mesh.skeleton=this.feet.skin
      this.feet.update(true)
    }else if(this.mesh.skeleton!==this.original){
      this.feet.update(false)
      this.mesh.geometry=this.geometry
      this.mesh.skeleton=this.original
    }
  }

  update(entity,time,inView=true){
    const {mode}=entity.firebat
    const dt=Math.max(0,time-(this.previous??time))
    this.previous=time
    const driver=mode==='push'||mode==='vent'?'skill':mode
    const driverChanged=driver!==this.driver
    if(driverChanged)this.switchDriver(driver,time)
    const {source}=this.pose
    const [stand,walk]=source.clips
    const moving=Boolean(entity.moving)
    this.walking+=clamp(Number(moving)-this.walking,-dt*8,dt*8)
    if(moving)this.walkTime=(this.walkTime+dt*(entity.moveRate??1))%walk.duration
    let age
    if(driver!=='skill'){
      const modeChanged=this.lastMode!==mode
      if(modeChanged)this.since=time
      this.lastMode=mode
      age=Math.max(0,time-this.since)
      const offscreen=moving||driver==='basic'||this.changeAt!==undefined ? .016 : .032
      if(driverChanged||modeChanged||poseSampleDue(time,this.#lastPoseSample,inView,offscreen)){
        this.#lastPoseSample=time
        const breathing=(time+entity.id*.327)%stand.duration
        // Attack loops only on the source rig. Exhaust receives continuous
        // time from first ignition and stays attached to the single left port.
        if(driver==='basic')source.attack(breathing,age)
        else source.blend(breathing,this.walkTime,smoothstep(this.walking,0,1))
        this.pose.apply()
        this.settle(time)
      }
      // Maintain the input history for 07's directional walk during Push
      // without applying a second gait to the native pose.
      const march=this.march
      march.time=time
      march.x=entity.x
      march.y=entity.y
      march.strength=this.walking
      march.moving=moving
      march.phase=this.walkTime/walk.duration*2*Math.PI
      march.forward=1
      march.lateral=march.braking=0
      march.stoppedAt=undefined
      this.setFeet(driver==='idle'&&this.walking>0)
      this.#lastPoseAge=age
      return age
    }
    // March.step only owns local X pitch. Clear the preceding source
    // yaw/roll, including any remaining crossfade, before each solve.
    if(driverChanged||this.lastMode!==mode||poseSampleDue(time,this.#lastPoseSample,inView,.016)){
      this.#lastPoseSample=time
      for(const leg of this.march.legs)leg.boot.quaternion.identity()
      age=super.update(entity,time)
      this.settle(time)
      this.#lastPoseAge=age
    }else{
      age=this.#lastPoseAge+(time-this.#lastPoseSample)
    }
    this.setFeet(false)
    return age
  }

  prepareFall(){
    this.setFeet(false)
    if(this.driver==='skill')return
    // Collapse starts from the current 07 boots and the sampled knee poles.
    for(const [i,leg] of this.march.legs.entries()){
      leg.restPole.copy(this.pose.legs[i].leg.restPole)
      leg.walkPole.copy(leg.restPole)
    }
  }

  dispose(){
    this.setFeet(false)
    this.feet?.dispose()
    this.pose.dispose()
    super.dispose()
  }
}
