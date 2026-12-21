// 01B3. Restrict the existing suit to a low, forward two-gun carry. All
// measurements here are relative to the soldier, before its heading and scale.
// The animation mixer, weapon event and terrain keep their original clocks.
import {Vector3,Quaternion,Euler,MathUtils} from 'three'
import {SiegeMarch} from './march.mjs'

const {clamp,smoothstep,damp}=MathUtils
const vec=()=>new Vector3()
const quat=()=>new Quaternion()
const angles=new Euler()
const tmp=quat(),to=quat(),origin=vec(),delta=vec()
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
  constructor(node,parent,inverseBind){
    this.node=node
    this.parent=parent
    inverseBind.decompose(origin,this.bind,delta)
    this.bind.invert()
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
  brace(pitch,yaw,roll,amount){
    to.setFromEuler(angles.set(pitch,yaw,roll,'YXZ')).multiply(this.bind)
    this.setRotation(tmp.copy(this.rawQ).slerp(to,amount))
  }
  aim(from,target){
    this.setRotation(tmp.setFromUnitVectors(from.normalize(),target.normalize()).multiply(this.rawQ))
  }
}

// One two-link solve for both the original planted poses and the new tread
// trajectory. Use the original bone lengths and allow no calf stretching.
function support({hip,knee,ankle,toe,sign,footX,footY,footZ,pitch,toePitch},walk){
  hip.read()
  const upper=a.subVectors(knee.rawP,hip.rawP).length()
  const lower=b.subVectors(ankle.rawP,knee.rawP).length()
  tip.copy(ankle.rawP)
  if(walk)tip.lerp(axis.set(footX,footY,footZ),walk)
  line.subVectors(tip,hip.p)
  const reach=clamp(line.length(),Math.abs(upper-lower)+.0001,upper+lower-.0001)
  line.normalize()
  tip.copy(hip.p).addScaledVector(line,reach)
  const along=(upper*upper-lower*lower+reach*reach)/(2*reach)
  // Bias the source knee outwards very slightly so the greaves clear
  // the centre plate. Use the source bend plane even during a turn.
  pole.copy(a).addScaledVector(line,-a.dot(line))
  pole.x+=sign*.022
  pole.z+=.027
  if(walk)pole.lerp(axis.set(sign*.059,0,.19),walk)
  pole.addScaledVector(line,-pole.dot(line)).normalize()
  joint.copy(hip.p).addScaledVector(line,along)
    .addScaledVector(pole,Math.sqrt(Math.max(0,upper*upper-along*along)))
  hip.aim(a,axis.subVectors(joint,hip.p))
  knee.aim(b,axis.subVectors(tip,joint))
  if(walk){
    ankle.brace(pitch,.057*sign,0,walk)
    toe.brace(toePitch,.057*sign,0,walk)
  }else{
    ankle.setRotation(ankle.rawQ)
    toe.read()
  }
}

export class MarauderWeight {
  #nodes=[]
  #applied=false
  #ready=0
  #stop=1
  #moving=false
  #clock
  #shots={right:Infinity,left:Infinity}
  #heading
  #turnLag=0
  constructor(rig,scale=32){
    this.march=new SiegeMarch(scale)
    const nodes=new Map()
    const add=node=>{
      if(!node || node===rig.bones[0].parent)return identity
      if(nodes.has(node))return nodes.get(node)
      const index=rig.bones.indexOf(node)
      if(index<0)throw Error('01B3 missing parent bind '+node.name)
      const j=new Joint(node,add(node.parent),rig.boneInverses[index])
      this.#nodes.push(j)
      nodes.set(node,j)
      return j
    }
    const get=name=>{
      const node=rig.bones.find(b=>b.name===name)
      if(!node)throw Error('01B3 missing movement joint '+name)
      return add(node)
    }
    this.root=get('Root')
    this.waist=get('BoneWaist')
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
  }
  // Restore even on dt=0. Three skips unchanged tracks and otherwise the
  // procedural offsets could feed back when paused or between commands.
  restore(){
    if(!this.#applied)return
    for(const node of this.#nodes)node.restore()
    this.#applied=false
  }
  fire(side,time){
    this.#shots[side]=time
  }
  // The stage applies heading and terrain slope. Supply the interpolated
  // local tread footprint only, including the independently rolling toe.
  soles(){
    if(!this.#applied)return []
    const scale=this.march.scale
    return this.sides.map(({ankle,toe,sign})=>{
      const heel=a.set(.060*sign,-.1165,-.154)
        .applyQuaternion(tmp.copy(ankle.bind).invert()).applyQuaternion(ankle.q).add(ankle.p)
      const front=b.set(.060*sign,-.00068,.123)
        .applyQuaternion(tmp.copy(toe.bind).invert()).applyQuaternion(toe.q).add(toe.p)
      return {x:(heel.x+front.x)*scale*.5,z:(heel.z+front.z)*scale*.5,
        width:.354*scale,length:Math.hypot(front.x-heel.x,front.z-heel.z)*scale,
        yaw:Math.atan2(front.x-heel.x,front.z-heel.z),cut:1.6,
        heel:heel.y*scale,toe:front.y*scale}
    })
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
    // Only interpolated frames advance distance and latch stop/turn events.
    if(!instant){
      this.#clock=Math.max(this.#clock??time,time)
      this.march.advance(entity,elapsed,moving)
    }
    if(!instant&&!entity.halted){
      if(!moving && this.#moving)this.#stop=0
      this.#moving=moving
      if(Number.isFinite(entity.angle)){
        const turn=entity.angle-(this.#heading??entity.angle)
        this.#heading=entity.angle
        // Positive command angles rotate the rendered actor around -Y.
        // Trail a turn by up to seven degrees, without delaying navigation.
        this.#turnLag=clamp(this.#turnLag+.32*Math.atan2(Math.sin(turn),Math.cos(turn)),-.125,.125)
      }
    }
    this.#turnLag=damp(this.#turnLag,0,10,elapsed)
    this.#stop+=elapsed
    this.#ready=damp(this.#ready,Number(firing||!!entity.combatReady),13,elapsed)
    for(const j of this.#nodes)j.take()
    this.#applied=true
    const {weight:walk,pressure:press,sway:transfer,twist}=this.march
    const stop=smoothstep(this.#stop,0,.058)*(1-smoothstep(this.#stop,.058,.215))
    const clock=instant?time:this.#clock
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
    if(walk){
      const parent=this.root.parent
      // Load over the new support before pushing off. Bring the asymmetric
      // idle hip back over the centreline without moving the actor itself.
      origin.set(.044*transfer,.563-.040*press-.012*stop,.012+.012*press+this.march.offset)
        .sub(parent.p).applyQuaternion(tmp.copy(parent.q).invert()).divideScalar(parent.scale)
      this.root.node.position.lerp(origin,walk)
      this.root.brace(.052,.10*twist,.013*transfer,walk)
      this.waist.brace(.025,.18*twist,.026*transfer,walk)
    }
    // Propagate the lower centre of mass, then anchor the original supports.
    for(const j of this.#nodes)j.read()
    for(const s of this.sides){
      if(walk)this.march.foot(s)
      support(s,walk)
    }
    const lag=this.#turnLag*(1-Math.max(this.sides[0].aim,this.sides[1].aim))
    this.spine.brace(.11+.055*walk+.074*press+.057*stop-.09*recoil,-.062*twist+lag,-.036*transfer,.63+.22*walk)
    for(const s of this.sides){
      // The shoulder pivots below the backpack, and the upper arm carries
      // the impact backwards. Both gun sockets stay on their actual barrels.
      s.shoulder.parent.read()
      s.shoulder.brace(.04+.045*press,-.052*twist+lag,-.027*transfer,.67+.15*walk)
      s.arm.brace(-.15+.40*s.kick+.026*transfer*s.sign,0,.044*s.sign,.72)
      const carry=1.17+.126*walk+.156*this.#ready-.043*press-.078*stop+.027*transfer*s.sign
      const elevation=carry+(1.60-carry)*s.aim+.073*s.kick
      s.gun.brace(-elevation,s.sign*.02+lag,s.sign<0 ? .178 : -.123,.86+.095*s.aim)
    }
    // The old right recoil ram travels past the front of the shorter 01B3
    // housing. Limit its stroke in rig units; the elbow takes the rest.
    this.piston.node.position.sub(this.pistonHome).clampLength(0,.026/this.piston.parent.scale)
      .add(this.pistonHome)
  }
}
