// PLACEHOLDER_SC2. The source and 07 contact data are always sampled at
// the same take time. Per-cause overlays never edit a shared track.
import {MathUtils,Vector3} from 'three'
const {smoothstep,clamp,lerp}=MathUtils

class AcidReaction {
  arms=[0,1].map(()=>({shaft:new Vector3(),barrel:new Vector3(),mix:0}))
  next=new Vector3()
  constructor({hz,takes},id){
    this.hz=hz
    this.take=takes[Math.abs(id)%takes.length]
  }
  sample(age){
    const {frames}=this.take
    const t=age*this.hz
    if(t>=frames.length-1)return
    const i=Math.floor(t),alpha=t-i
    const mix=.82*smoothstep(age,0,.18)*(1-smoothstep(age,.77,1.18))
    for(let k=0;k<2;k++){
      const arm=this.arms[k]
      arm.mix=mix
      arm.shaft.fromArray(frames[i],k*6).lerp(this.next.fromArray(frames[i+1],k*6),alpha).normalize()
      arm.barrel.fromArray(frames[i],k*6+3).lerp(this.next.fromArray(frames[i+1],k*6+3),alpha).normalize()
    }
    return this.arms
  }
}

export class NativeCollapse {
  lift=[0,0]
  constructor(suit,type,id){
    this.suit=suit
    this.type=type
    this.silent=type==='silentkill'
    this.ground=this.silent?suit.silentLanding:suit.landing
    this.side=Math.sign(this.ground.contact[0])
    this.contact=new Vector3().fromArray(this.ground.contact)
    this.speed=type==='squish'?3.5:type==='eat'?1.85:1
    this.impact=this.ground.impact/this.speed
    this.endPoseTime=(this.silent?2.45:2.1)/this.speed
    if(type==='disintegrate')this.reaction=new AcidReaction(suit.acidArms,id)
    this.valves=[]
    if(suit.current){
      for(const bone of suit.original.bones){
        if(/^(Petal_|Louvre_)/.test(bone.name))this.valves.push({bone,from:bone.quaternion.clone()})
      }
    }
    // Save the incoming movement/weapon pose before stopping the 07 mixer.
    suit.switchDriver('death',0)
    for(const v of this.valves)v.rest=v.bone.quaternion.clone()
    suit.mesh.boundingSphere.radius=4.8
  }
  update(age){
    const {suit,lift,ground}=this
    const {hz,offset,barrelLift}=ground
    const seconds=Math.min(age*this.speed,(offset.length-1)/hz)
    const frame=clamp(seconds*hz,0,offset.length-1)
    const i=Math.min(Math.floor(frame),offset.length-2)
    const sample=values=>lerp(values[i],values[i+1],frame-i)
    const mix=smoothstep(age,0,.10)
    suit.pose.source.death(seconds,this.silent)
    suit.rig.scale.setScalar(1)
    suit.rig.position.y=sample(offset)*mix
    lift[0]=sample(barrelLift[0])
    lift[1]=sample(barrelLift[1])
    for(const v of this.valves)v.bone.quaternion.slerpQuaternions(v.from,v.rest,mix)
    suit.pose.apply(true,lift,this.reaction?.sample(age))
    suit.settle(age)
    if(this.type==='electrocute'){
      // Two brief, damped discharges. Rotate the chest with its fittings
      // and the helmet about their own pivots before the knees give way.
      const wave=(Math.sin(65*age)+.43*Math.sin(107*age))*smoothstep(age,0,.04)
      const jolt=wave*(1-smoothstep(age,.17,.44)+.75*smoothstep(age,.46,.57)*(1-smoothstep(age,.61,.89)))
      suit.pose.chest.rotateZ(.054*jolt)
      suit.pose.head.rotateX(-.12*jolt)
      suit.rig.updateMatrixWorld(true)
    }else if(this.type==='squish'){
      // The pressure arrives after the knees fold. Preserve the contact
      // plane when the shell buckles and rebounds under the load.
      const press=smoothstep(seconds,.96,1.5)
      const after=Math.max(0,seconds-1.5)
      const rebound=.09*Math.sin(15*after)*Math.exp(-5*after)
      suit.rig.scale.set(1+.16*press,1-.81*press+rebound,1+.08*press)
      suit.rig.position.y*=suit.rig.scale.y
      suit.rig.updateMatrixWorld(true)
    }
  }
}
