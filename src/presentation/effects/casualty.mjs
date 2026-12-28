import {Group,MathUtils,Vector3} from 'three'
import {Remains} from './remains.mjs'
import {Rupture} from './rupture.mjs'

const _shadowMatPool = new WeakMap()
const _shadowMatOrigin = new WeakMap()

function acquireShadowMat(source) {
  const list = _shadowMatPool.get(source)
  if (list?.length) {
    const mat = list.pop()
    mat.opacity = 1
    return mat
  }
  const mat = source.clone()
  _shadowMatOrigin.set(mat, source)
  return mat
}

function releaseShadowMat(mat) {
  if (!mat) return
  const origin = _shadowMatOrigin.get(mat)
  if (origin) {
    let list = _shadowMatPool.get(origin)
    if (!list) {
      list = []
      _shadowMatPool.set(origin, list)
    }
    if (list.length < 24) {
      mat.opacity = 1
      if (!list.includes(mat)) list.push(mat)
      return
    }
  }
  mat.dispose()
}

// A unit can provide a fall pose with sockets and timed audio cues. The
// surface treatment and volumetric burst are independent of its skeleton.
export class Casualty {
  previous=-1
  opacity=1
  constructor(actor,event,start,style,height,asset) {
    const {body,base,shadow}=actor
    this.actor=actor
    this.event=event
    this.start=start
    this.motion=body.fall?.(event,start,style)
    const pose=this.motion
    this.explode=style==='explode' && !pose?.fullSequence
    this.impact=this.explode?0:pose?.impact??0
    this.failure=pose?.failureSound ?? (this.explode?'blast':undefined)
    this.charred=style==='char' && !pose?.keepColors
    this.life=pose?.duration ?? (this.explode?1.7:this.charred?6.4:3.45)
    this.soundTimeline=pose?.soundTimeline ?? null
    this.soundCursor=0
    if (!pose?.deferred) this.finish=new Remains(pose?.skin??body.root,this.charred,pose?.surface,pose?.keepLighting)
    if(shadow) shadow.material=acquireShadowMat(shadow.material)
    if((style!=='collapse'||pose?.origin) && !pose?.noRupture) {
      const local=new Group()
      local.rotation.y=body.root.rotation.y
      local.scale.setScalar(pose?.scale??height/3)
      base.add(local)
      this.effects=local
      this.burst=new Rupture(asset,local,event.subject.id,
        pose?.origin??new Vector3(0,1.48,0),
        this.impact?pose.contact:new Vector3(0,.055,0),this.impact,style)
    }
    if(pose?.extraRig) {
      this.extraRig=pose.extraRig
    }
  }

  update(time,windAt,playAt,ended) {
    if (!this.finish && !this.motion.deferred) {
      const pose=this.motion
      this.life=pose.duration
      this.finish=new Remains(pose.skin,this.charred,pose.surface,pose.keepLighting)
      this.previous=-1
    }
    // A match ending on the fatal tick has no later draw at which to show
    // the lost HQ or collapsed suit. Keep the end screen on an impact pose.
    const age=Math.max(ended?(this.explode ? .37 : this.motion?.endPoseTime??.96):0,time-this.start)
    if(age>=this.life) return false
    if(age===this.previous) return true
    const {event,actor,motion,impact}=this
    if(this.soundTimeline?.length) {
      while(this.soundCursor<this.soundTimeline.length && age>=this.soundTimeline[this.soundCursor][0]) {
        const [cueAt,cue]=this.soundTimeline[this.soundCursor++]
        if(cue && (age-cueAt<.55 || (ended && this.soundCursor===this.soundTimeline.length))) playAt?.(cue,event)
      }
      if(this.previous<0 && age<.5 && this.charred) playAt?.('burnout',event)
    } else {
      if(this.previous<0 && age<.5) {
        if(this.failure) playAt?.(this.failure,event)
        if(this.charred) playAt?.('burnout',event)
      }
      if(impact>0 && this.previous<impact && age>=impact && age<impact+.3 && motion.landingSound)
        playAt?.(motion.landingSound,event)
    }
    const wind=actor.body.ventTail || this.burst?.active ? windAt?.(event.x,event.y) : undefined
    motion?.update(age,wind)
    this.burst?.update(age,wind)
    if (this.extraRig && motion?.corpse && age>motion.effectDuration) {
      this.extraRig.dispose()
      this.extraRig=null
    }
    this.extraRig?.update(age,this.motion?.effectDuration ?? this.life)
    this.opacity=this.explode ? 1-MathUtils.smoothstep(age,.055,.31) : 1-MathUtils.smoothstep(age,this.life-.9,this.life)
    if (motion?.coverage!=null) this.opacity*=motion.coverage
    this.finish?.update(age,this.opacity)
    if(actor.shadow) actor.shadow.material.opacity=this.opacity
    if(!this.opacity) (motion?.skin??actor.body.root).visible=false
    this.previous=age
    return true
  }

  dispose() {
    this.burst?.dispose()
    this.extraRig?.dispose()
    this.effects?.removeFromParent()
    this.finish?.dispose()
    this.motion?.dispose?.()
    if(this.actor.shadow?.material) releaseShadowMat(this.actor.shadow.material)
    this.actor.body.dispose()
    this.actor.base.removeFromParent()
  }
}
