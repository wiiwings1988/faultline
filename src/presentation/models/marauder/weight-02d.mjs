// 02D. The Marauder mixer owns all non-locomotion clips. Thor supplies the
// entire walk, including the two independent pad controllers.
// Measurements here are relative to the soldier, before its heading and scale.
// The animation mixer, weapon event and terrain keep their original clocks.
import {Vector3,Quaternion,Euler,MathUtils} from 'three'
import {ThorWalk} from './thor-walk.mjs'

const {clamp,smoothstep,damp}=MathUtils
const vec=()=>new Vector3()
const quat=()=>new Quaternion()
const angles=new Euler()
const tmp=quat(),to=quat(),axisRotation=quat(),origin=vec(),delta=vec()
const a=vec(),b=vec(),line=vec(),pole=vec(),joint=vec(),tip=vec(),axis=vec()
const identity={p:vec(),q:quat(),scale:1}

// A small parent-first cache for the two leg chains, spine and arms. The
// visual root and the actor's world placement are deliberately outside it.
class Joint {
  p=vec()
  q=quat()
  rawP=vec()
  rawQ=quat()
  localP=vec()
  localQ=quat()
  bind=quat()
  rest=vec()
  constructor(node,parent,inverseBind){
    this.node=node
    this.parent=parent
    inverseBind.decompose(origin,this.bind,delta)
    this.bind.invert()
    this.rest.setFromMatrixPosition(inverseBind.clone().invert())
  }
  read(){
    const {node,parent}=this
    this.p.copy(node.position).multiplyScalar(parent.scale).applyQuaternion(parent.q).add(parent.p)
    this.q.multiplyQuaternions(parent.q,node.quaternion)
    this.scale=parent.scale*node.scale.x
  }
  take(){
    this.localP.copy(this.node.position)
    this.localQ.copy(this.node.quaternion)
    this.read()
    this.rawP.copy(this.p)
    this.rawQ.copy(this.q)
  }
  restore(){
    this.node.position.copy(this.localP)
    this.node.quaternion.copy(this.localQ)
  }
  setRotation(q){
    this.node.quaternion.copy(this.parent.q).invert().multiply(q)
    this.read()
  }
  // Blend in model space using the pose cached before moving the parent.
  // Convert back to local space once, in hierarchy order.
  follow(rotation,weight,position=null){
    tmp.copy(this.parent.q).invert()
    if(position){
      this.node.position.copy(this.p).lerp(position,weight).sub(this.parent.p)
        .applyQuaternion(tmp).divideScalar(this.parent.scale)
    }
    to.multiplyQuaternions(rotation,this.bind)
    // A packed bind rotation is only approximately unit length. Keep
    // inverse rotations valid through the full hip-to-toe chain, including
    // when the firing pose switches slerp between its two branches.
    this.node.quaternion.copy(this.q).slerp(to,weight).premultiply(tmp).normalize()
    this.read()
  }
  brace(pitch,yaw,roll,amount){
    to.setFromEuler(angles.set(pitch,yaw,roll,'YXZ')).multiply(this.bind)
    this.setRotation(tmp.copy(this.rawQ).slerp(to,amount))
  }
  aim(from,target){
    this.setRotation(tmp.setFromUnitVectors(from.normalize(),target.normalize()).multiply(this.rawQ))
  }
  // The 02D barrel and arm are outboard of the original character joints.
  // Match the two drawings of the same axle after the rotation was solved.
  pinTo(host,pin){
    origin.copy(pin.onHost).multiplyScalar(host.scale).applyQuaternion(host.q).add(host.p)
    delta.copy(pin.onPart).multiplyScalar(this.scale).applyQuaternion(this.q)
    this.node.position.copy(origin).sub(delta).sub(this.parent.p)
      .applyQuaternion(tmp.copy(this.parent.q).invert()).divideScalar(this.parent.scale)
    this.read()
  }
}

// Keep the original leg lengths when settling into a brace or aligning
// the narrow 04A tread. Never retime the ankle's fore/aft travel.
function support({hip,knee,ankle,toe,sign},brace,correction){
  hip.read()
  const upper=a.subVectors(knee.rawP,hip.rawP).length()
  const lower=b.subVectors(ankle.rawP,knee.rawP).length()
  tip.copy(ankle.rawP)
  tip.y+=correction
  line.subVectors(tip,hip.p)
  const reach=clamp(line.length(),Math.abs(upper-lower)+.0001,upper+lower-.0001)
  line.normalize()
  tip.copy(hip.p).addScaledVector(line,reach)
  const along=(upper*upper-lower*lower+reach*reach)/(2*reach)
  // Bias the source knee outwards very slightly so the greaves clear
  // the centre plate. Use the source bend plane even during a turn.
  pole.copy(a).addScaledVector(line,-a.dot(line))
  pole.x+=sign*.022*brace
  pole.z+=.027*brace
  pole.addScaledVector(line,-pole.dot(line)).normalize()
  joint.copy(hip.p).addScaledVector(line,along)
    .addScaledVector(pole,Math.sqrt(Math.max(0,upper*upper-along*along)))
  hip.aim(a,axis.subVectors(joint,hip.p))
  knee.aim(b,axis.subVectors(tip,joint))
  ankle.setRotation(ankle.rawQ)
  toe.read()
}

// One fixed registration for both variants. Thor's thigh spans .785 units,
// ours .249. Narrow the tracks to the suit's hip sockets and place the
// .321-high pad spindle at our .1165-high ankle. All axes use one scale.
const size=.312
const axleY=.1165-.321*size
function legPivot(mount,sign){
  origin.copy(mount.p).multiplyScalar(size)
  origin.x-=sign*.109
  origin.y+=axleY
  return origin
}

function registerSide(s,driver){
  s.driver=driver
  // The upper arm and thigh point in different directions at bind.
  s.thighAxis=quat().setFromUnitVectors(a.subVectors(s.knee.rest,s.hip.rest).normalize(),
    b.subVectors(driver.knee.rest,driver.hip.rest).normalize())
  s.armAxis=quat().setFromUnitVectors(a.set(0,-.167,-.003).normalize(),
    b.subVectors(driver.gun.rest,driver.arm.rest).normalize())
  // The receiver's cannon points down at bind. Set its fixed saddle angle
  // so the original arm rotation carries the muzzle just below horizontal.
  s.gunAxis=quat().setFromAxisAngle(a.set(1,0,0),-.99)
  s.shinAxis=vec().subVectors(s.ankle.rest,s.knee.rest).normalize()
  s.toeOffset=vec().subVectors(s.toe.rest,s.ankle.rest)
}

// Both intact rigs use the same physical axle centres. Resolve them against
// each rig's own inverses; the joint numbers differ in the casualty asset.
function armPins(rig,sign,spine,arm,gun){
  const local=(point,node)=>point.clone().applyMatrix4(rig.boneInverses[rig.bones.indexOf(node)])
  const pin=(point,host,part)=>({onHost:local(point,host),onPart:local(point,part)})
  return {
    trunnion:pin(new Vector3(sign*.465,.817,.009),spine,arm),
    elbow:pin(new Vector3(sign*.465,.650,.006),arm,gun),
  }
}

// Only adjust translations for the intact falling shell. Keep the original
// fall rotations, parentage, ragdoll timing and root motion untouched.
export function alignFallArms(rig){
  const spine=rig.getBoneByName('BoneBack02')
  const links=[]
  for(const [side,sign] of [['R',-1],['L',1]]){
    const arm=rig.getBoneByName('BoneArm'+side),gun=rig.getBoneByName('BoneForeArm'+side)
    const {trunnion,elbow}=armPins(rig,sign,spine,arm,gun)
    links.push({host:spine,part:arm,pin:trunnion},{host:arm,part:gun,pin:elbow})
  }
  return ()=>{
    for(const {host,part,pin} of links){
      origin.copy(pin.onHost)
      if(host!==part.parent){
        host.localToWorld(origin)
        part.parent.worldToLocal(origin)
      }
      delta.copy(pin.onPart).multiply(part.scale).applyQuaternion(part.quaternion)
      part.position.copy(origin).sub(delta)
    }
  }
}

// Shared mount layout for the ranged 02D and the 03 gauntlets. Only the
// ranged suit owns a Thor mixer. The underlying walk and attacks are separate.
export class SuitRig {
  #nodes=[]
  #applied=false
  constructor(rig,scale){
    this.scale=scale
    const nodes=new Map()
    const add=node=>{
      if(!node || node===rig.bones[0].parent)return identity
      if(nodes.has(node))return nodes.get(node)
      const index=rig.bones.indexOf(node)
      if(index<0)throw Error('02D missing parent bind '+node.name)
      const j=new Joint(node,add(node.parent),rig.boneInverses[index])
      this.#nodes.push(j)
      nodes.set(node,j)
      return j
    }
    const get=name=>{
      const node=rig.bones.find(b=>b.name===name)
      if(!node)throw Error('02D missing movement joint '+name)
      return add(node)
    }
    this.root=get('Root')
    this.waist=get('BoneWaist')
    this.back=get('BoneBack01')
    this.spine=get('BoneBack02')
    this.piston=get('Object02')
    const rest=rig.boneInverses[rig.bones.indexOf(this.piston.node)].clone().invert()
    const parentInverse=rig.boneInverses[rig.bones.indexOf(this.piston.node.parent)]
    this.pistonHome=vec().setFromMatrixPosition(rest.premultiply(parentInverse))
    this.sides=['R','L'].map((k,i)=>({
      name:i?'left':'right',sign:i?1:-1,
      hip:get('BoneLeg'+k),knee:get('BoneCalf'+k),ankle:get('BoneFoot'+k),toe:get('BoneToe'+k),
      shoulder:get('BoneShoulder'+k),arm:get('BoneArm'+k),gun:get('BoneForeArm'+k),
    }))
    for(const s of this.sides)Object.assign(s,armPins(rig,s.sign,this.spine.node,s.arm.node,s.gun.node))
  }
  capture(){
    for(const j of this.#nodes)j.take()
    this.#applied=true
  }
  plant(brace=1){
    for(const j of this.#nodes)j.read()
    for(const s of this.sides)support(s,brace,s.soleLift??0)
  }
  dispose(){this.restore()}
  // Restore even on dt=0. Three skips unchanged tracks and otherwise the
  // procedural offsets could feed back when paused or between commands.
  restore(){
    if(!this.#applied)return
    for(const node of this.#nodes)node.restore()
    this.#applied=false
  }
  // The stage applies heading and terrain slope. Supply the interpolated
  // local tread footprint only, including the independently rolling toe.
  soles(){
    if(!this.#applied)return []
    const scale=this.scale,boot=this.boot
    return this.sides.map(({ankle,toe,sign})=>{
      const heel=a.set((boot?.offset??.043)*sign,-.1165,boot?.heel??-.154)
        .applyQuaternion(tmp.copy(ankle.bind).invert()).applyQuaternion(ankle.q).add(ankle.p)
      const front=b.set((boot?.offset??.043)*sign,-.00068,boot?.toe??.123)
        .applyQuaternion(tmp.copy(toe.bind).invert()).applyQuaternion(toe.q).add(toe.p)
      return {x:(heel.x+front.x)*scale*.5,z:(heel.z+front.z)*scale*.5,
        width:(boot?.width??.278)*scale,length:Math.hypot(front.x-heel.x,front.z-heel.z)*scale,
        yaw:Math.atan2(front.x-heel.x,front.z-heel.z),cut:1.6,
        heel:heel.y*scale,toe:front.y*scale}
    })
  }
}

export class MarauderWeight extends SuitRig {
  #ready=0
  #stop=1
  #moving=false
  #clock
  #shots={right:Infinity,left:Infinity}
  #heading
  #turnLag=0
  constructor(rig,scale=32,thorMotion){
    super(rig,scale)
    this.march=new ThorWalk(scale,thorMotion)
    for(const [i,s] of this.sides.entries())registerSide(s,this.march.sides[i])
  }
  dispose(){
    super.dispose()
    this.march.dispose()
  }
  fire(side,time){
    this.#shots[side]=time
  }
  apply(entity,time,key,action,instant=false){
    if(!action)return
    const moving=key==='walk',firing=key.startsWith('attack')
    const dt=instant?0:clamp(time-(this.#clock??time),0,.12)
    if(!instant && entity.halted && this.#clock!==undefined){
      const paused=Math.max(0,time-this.#clock)
      for(const side of this.sides)this.#shots[side.name]+=paused
    }
    const elapsed=entity.halted?0:dt
    // Shot events can evaluate the visible rig between two frame samples.
    // Only scene frames advance the donor clock and latch stop/turn events.
    if(!instant){
      this.#clock=Math.max(this.#clock??time,time)
      this.march.advance(entity,elapsed,moving)
    }
    if(!instant&&!entity.halted){
      if(!this.march.driving && this.#moving)this.#stop=0
      this.#moving=this.march.driving
      if(Number.isFinite(entity.angle)){
        const turn=entity.angle-(this.#heading??entity.angle)
        this.#heading=entity.angle
        // Positive command angles rotate the rendered actor around -Y.
        // Keep the wide bridge from swinging past the hips on turns.
        this.#turnLag=clamp(this.#turnLag+.19*Math.atan2(Math.sin(turn),Math.cos(turn)),-.067,.067)
      }
    }
    this.#turnLag=damp(this.#turnLag,0,10,elapsed)
    this.#stop+=elapsed
    this.#ready=damp(this.#ready,Number(firing||!!entity.combatReady),13,elapsed)
    this.capture()
    // Release the gun mounts on the launch frame, but let the legs
    // finish the same transition they would on an ordinary stop.
    const walk=this.march.weight
    const upper=firing?0:walk
    if(upper<1)this.#brace(instant?time:this.#clock)
    if(walk>0)this.#walk(walk,upper)
    // The old right recoil ram extends past the shorter 02D housing.
    this.piston.node.position.sub(this.pistonHome).clampLength(0,.026/this.piston.parent.scale)
      .multiplyScalar(1-upper).add(this.pistonHome)
  }

  #brace(clock){
    const stop=smoothstep(this.#stop,0,.058)*(1-smoothstep(this.#stop,.058,.215))
    let recoil=0
    for(const s of this.sides){
      const age=Math.max(0,clock-this.#shots[s.name])
      const engaged=Number(Number.isFinite(this.#shots[s.name]))
      s.kick=engaged*smoothstep(age,0,.055)*(1-smoothstep(age,.055,.30))
      s.aim=engaged*(1-smoothstep(age,.09,.27))
      recoil=Math.max(recoil,s.kick)
    }
    const sink=.037+.020*stop+.010*recoil
    this.root.node.position.y-=sink/this.root.parent.scale
    this.plant()
    const lag=this.#turnLag*(1-Math.max(this.sides[0].aim,this.sides[1].aim))
    this.spine.brace(.075+.057*stop-.09*recoil,lag,0,.63)
    for(const s of this.sides){
      s.shoulder.parent.read()
      s.shoulder.brace(.04,lag,0,.67)
      s.arm.brace(-.15+.40*s.kick,0,.044*s.sign,.72)
      s.arm.pinTo(this.spine,s.trunnion)
      const carry=1.17+.156*this.#ready-.078*stop
      const elevation=carry+(1.60-carry)*s.aim+.073*s.kick
      s.gun.brace(-elevation,s.sign*.02+lag,0,.86+.095*s.aim)
      s.gun.pinTo(s.arm,s.elbow)
    }
  }

  #walk(w,upper){
    const {pelvis,torso}=this.march
    // Both branches are animated children of the same translating root.
    // Keep their independent displacements and the suit's waist clearance.
    origin.copy(pelvis.p).multiplyScalar(size)
    origin.y+=axleY+.048-.333*size
    this.root.follow(identity.q,w,origin)
    this.waist.follow(pelvis.q,w,origin)
    this.back.follow(torso.q,w)
    origin.copy(torso.p).multiplyScalar(size)
    origin.y+=.032
    this.spine.follow(torso.q,upper,origin)
    for(const s of this.sides){
      const d=s.driver
      s.hip.parent.read()
      s.hip.follow(axisRotation.multiplyQuaternions(d.hip.q,s.thighAxis),w,legPivot(d.hip,s.sign))
      // Both ends come from Walk. Fit the rigid shin between its moving
      // axles, preserving the source twist. Neither endpoint is solved.
      a.copy(s.shinAxis).applyQuaternion(d.knee.q)
      b.subVectors(d.foot.p,d.knee.p).normalize()
      axisRotation.setFromUnitVectors(a,b).multiply(d.knee.q)
      s.knee.follow(axisRotation,w,legPivot(d.knee,s.sign))
      const ankleTarget=legPivot(d.foot,s.sign)
      s.ankle.follow(d.foot.q,w,ankleTarget)
      s.toe.follow(d.foot.q,w,delta.copy(s.toeOffset).applyQuaternion(d.foot.q).add(ankleTarget))
      if(!upper)continue
      s.shoulder.parent.read()
      s.shoulder.follow(torso.q,upper)
      s.arm.follow(axisRotation.multiplyQuaternions(d.arm.q,s.armAxis),upper)
      s.arm.pinTo(this.spine,s.trunnion)
      s.gun.follow(axisRotation.multiplyQuaternions(d.gun.q,s.gunAxis),upper)
      s.gun.pinTo(s.arm,s.elbow)
    }
  }
}
