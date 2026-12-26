import * as T from 'three'
import {HZ} from '../../../domain/shared.ts'
import {RENDER_ORDER} from '../../render-order.mjs'
import {MARINE_BURST_PULSES,MARINE_CLIP_FASTER,RIFLE_PULSES,marineRecoilPoseAge} from './flash.mjs'
export const MARINE_SCALE=14
const {smoothstep,clamp}=T.MathUtils

// The only time input is interpolated match time. Sampling all motions on one
// rig keeps the shield, transparent lens and muzzle locked through blends.
export class MarineView {
  root=new T.Group()
  local=new T.Group()
  contactDecal=false
  lastShot=-Infinity
  stride=0
  walking=0
  #lastBoneSample=-Infinity
  constructor(asset,flashes,team){
    const {suit,visor,additional}=asset.palette(team)
    this.root.name=asset.variant?'marine.'+asset.variant:'marine.08'
    this.root.add(this.local)
    this.local.scale.setScalar(MARINE_SCALE)
    this.rig=asset.rig.clone()
    this.native=asset.bindNative?.(this.rig)
    const joints=[]
    if(!this.native)this.rig.traverse(node=>joints.push(node))
    this.body=new T.SkinnedMesh(asset.geometry,suit)
    this.body.bindMode=T.DetachedBindMode
    this.body.bind(this.native?.skin??new T.Skeleton(joints,joints.map(()=>new T.Matrix4())),new T.Matrix4())
    this.body.boundingSphere=new T.Sphere(new T.Vector3(0,1,0),2.55)
    this.body.castShadow=this.body.receiveShadow=true
    this.helmet=this.rig.getObjectByName('Helmet')
    this.chest=this.rig.getObjectByName('Chassis')
    this.socket=this.rig.getObjectByName('Muzzle')
    this.mount=new T.Group()
    this.mount.matrixAutoUpdate=false
    this.local.add(this.body,this.mount)
    // B2 has separate PBR layers. They share the
    // detached skeleton, shot clock and shadow pose of the first batch.
    if(additional)for(const {geometry,material} of additional){
      const layer=new T.SkinnedMesh(geometry,material)
      layer.bindMode=T.DetachedBindMode
      layer.bind(this.body.skeleton,new T.Matrix4())
      layer.boundingSphere=this.body.boundingSphere
      layer.castShadow=layer.receiveShadow=true
      this.local.add(layer)
    }
    if(asset.glass){
      this.lens=new T.Mesh(asset.glass,visor)
      this.lens.renderOrder=RENDER_ORDER.MODEL_TRANSPARENT
      this.lens.matrixAutoUpdate=false
      this.local.add(this.lens)
    }
    this.flash=flashes.create(this.mount,this.native?MARINE_BURST_PULSES:RIFLE_PULSES)
    if(this.native)this.muzzleWorld=()=>{
      this.mount.updateWorldMatrix(true,false)
      return this.mount.getWorldPosition(new T.Vector3())
    }
    this.mixer=new T.AnimationMixer(this.rig)
    this.actions={}
    for(const clip of asset.clips){
      const action=this.mixer.clipAction(clip)
      action.clampWhenFinished=true
      this.actions[clip.name]=action.setLoop(T.LoopOnce,1).play()
    }
    this.sample(0,0,0)
    if(this.native){
      this.raiseFrom=0
      this.lowerFrom=0
      this.lowerAt=-Infinity
      this.clipAge=0
      this.shotClock=-Infinity
    }
  }
  sample(idle,attack,age){
    const {Idle,Walk,Basic,Fall}=this.actions
    Idle.time=idle%Idle.getClip().duration
    Walk.time=this.stride*Walk.getClip().duration
    Basic.time=clamp(age,0,Basic.getClip().duration)
    const walk=this.native?smoothstep(this.walking,0,1):this.walking
    Idle.setEffectiveWeight((1-attack)*(1-walk))
    Walk.setEffectiveWeight((1-attack)*walk)
    Basic.setEffectiveWeight(attack)
    Fall.setEffectiveWeight(0)
    this.apply()
  }
  apply(){
    this.mixer.update(0)
    this.rig.updateMatrixWorld(true)
    this.native?.toes?.update(this.actions.Walk.getEffectiveWeight())
    if(this.lens){
      this.lens.matrix.copy(this.helmet.matrixWorld)
      this.lens.matrixWorldNeedsUpdate=true
    }
    // The source socket carries its parent's conversion to metres. Effects
    // already use metres, so only take the muzzle position and orientation.
    if(this.native)this.mount.matrix.extractRotation(this.socket.matrixWorld).copyPosition(this.socket.matrixWorld)
    else this.mount.matrix.copy(this.socket.matrixWorld)
    this.mount.matrixWorldNeedsUpdate=true
  }
  healingPoint(out){
    if(!this.chest)return this.local.localToWorld(out.set(0,1.4,0))
    return this.local.localToWorld(out.setFromMatrixPosition(this.chest.matrixWorld))
  }
  fire(time){
    if(this.native&&this.lastShot!==time){
      this.raiseFrom=this.actions.Basic.getEffectiveWeight()
      this.clipAge=0
      this.shotClock=time
    }
    this.lastShot=time
  }
  update(e,time,_wind,_hasShield,inView=true){
    const elapsed=Math.max(0,time-(this.previous??time))
    const dt=Math.min(elapsed,.15)
    this.previous=time
    const distance=this.x===undefined?0:Math.hypot(e.x-this.x,e.y-this.z)
    this.x=e.x;this.z=e.y
    if(e.moving){
      // Walk on the same source clock as the review desk. The merged
      // three-race simulation supplies movement modifiers (e.g. stim).
      const phase=this.native?elapsed*(e.moveRate??1)/this.actions.Walk.getClip().duration:distance/43
      this.stride=(this.stride+phase)%1
      if(this.native&&this.lastShot!==-Infinity){
        this.lowerFrom=this.actions.Basic.getEffectiveWeight()
        this.lowerAt=time
      }
      this.lastShot=-Infinity
    }
    this.walking+=clamp((e.moving?1:0)-this.walking,-dt*8,dt*8)
    const age=Math.max(0,time-this.lastShot)
    if(this.native){
      // A shot is known when the snapshot arrives. Lift onto the shoulder in
      // the pre-shot tick, then drive 3 evenly-paced damped recoil kicks
      // locked 1:1 to the 3 thick Gauss tracers across the 0.615s cycle.
      const active=this.lastShot!==-Infinity
      const rawAtkRate=e.attackRate??(e.stimmed?1.5:1)
      const clipRate=MARINE_CLIP_FASTER*Math.max(1,rawAtkRate)
      if(active){
        if(time<=this.lastShot){
          this.clipAge=0
          this.shotClock=this.lastShot
        }else{
          const step=Math.max(0,time-Math.max(this.shotClock,this.lastShot))
          this.clipAge+=Math.min(step,.15)*clipRate
          this.shotClock=time
        }
      }
      const hold=this.actions.Basic.getClip().duration
      const holdWindow=e.combatReady?hold+.35:hold
      const poseAge=marineRecoilPoseAge(this.clipAge)
      const attack=active?
        T.MathUtils.lerp(this.raiseFrom,1,smoothstep(time-this.lastShot,-1/HZ,.012))*(1-smoothstep(this.clipAge,holdWindow,holdWindow+.26)):
        this.lowerFrom*(1-smoothstep(time-this.lowerAt,0,.18))
      const boneCadence=!inView?0.085:(!e.moving&&!active&&this.walking<0.01&&attack<0.01?0.032:0.0155)
      const freshShot=active&&Math.abs(time-this.lastShot)<0.004
      if(freshShot||time<this.#lastBoneSample||time-this.#lastBoneSample>=boneCadence){
        this.#lastBoneSample=time
        this.sample(time+e.id*.319,attack,active?poseAge:this.actions.Basic.time)
      }
      this.flash.update(active&&time>=this.lastShot?this.clipAge:Infinity,e.id)
      return
    }
    // Stay shouldered between consecutive bursts. Only release the stance
    // after a full interval with no further command to fire.
    const attack=this.raised?smoothstep(1.12-age,0,.24):
      smoothstep(age,0,.045)*(1-smoothstep(age,.88,1.12))
    this.raised=attack===1
    const boneCadence=!inView?0.085:(!e.moving&&attack<0.01&&this.walking<0.01?0.032:0.0155)
    if(time<this.#lastBoneSample||time-this.#lastBoneSample>=boneCadence){
      this.#lastBoneSample=time
      this.sample(time+e.id*.319,attack,age)
    }
    this.flash.update(age,e.id)
  }
  fall(event){
    this.flash.update(Infinity,event.subject.id)
    // All material layers share this skeleton. The original death take
    // has its own Root basis and starts at source frame zero.
    this.native?.fall()
    const {Fall,...base}=this.actions
    const weights=Object.values(base).map(action=>[action,action.getEffectiveWeight()])
    // The aimed rifle has further to travel than the low carry. Ease out of
    // the frozen live pose without firing again or snapping the shield across.
    const release=.18+.18*base.Basic.getEffectiveWeight()
    const duration=Fall.getClip().duration
    let last=-1
    return {
      skin:this.local,scale:MARINE_SCALE,impact:.77,
      origin:new T.Vector3(0,1.55,.08),contact:new T.Vector3(0,.035,-.84),
      update:age=>{
        const t=clamp(age,0,duration)
        if(t<=last)return
        last=t
        const blend=this.native?1:smoothstep(t,0,release)
        for(const [action,initial] of weights)action.setEffectiveWeight(initial*(1-blend))
        Fall.time=t
        Fall.setEffectiveWeight(blend)
        this.apply()
      }
    }
  }
  dispose(){
    this.flash.dispose()
    this.mixer.stopAllAction()
    this.mixer.uncacheRoot(this.rig)
    this.body.skeleton.dispose()
    this.root.removeFromParent()
    this.root.clear()
  }
}

