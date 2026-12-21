// 01B2. Restrict the existing suit to a low, forward two-gun carry. All
// measurements here are relative to the soldier, before its heading and scale.
// The animation mixer, weapon event and terrain keep their original clocks.
import {Vector3,Quaternion,Euler,MathUtils} from 'three'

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

// Keep each source ankle in place under load. Only lower an airborne boot,
// flattening the trailing heel as the knee folds. No extra world-space stride.
function support({hip,knee,ankle,sign},walk){
  hip.read()
  const upper=a.subVectors(knee.rawP,hip.rawP).length()
  const lower=b.subVectors(ankle.rawP,knee.rawP).length()
  const swing=walk*smoothstep(ankle.rawP.y,.153,.32)
  tip.copy(ankle.rawP)
  tip.y-=.082*swing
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
  pole.addScaledVector(line,-pole.dot(line)).normalize()
  joint.copy(hip.p).addScaledVector(line,along)
    .addScaledVector(pole,Math.sqrt(Math.max(0,upper*upper-along*along)))
  hip.aim(a,axis.subVectors(joint,hip.p))
  knee.aim(b,axis.subVectors(tip,joint))
  ankle.setRotation(tmp.copy(ankle.rawQ).slerp(ankle.bind,swing*.54))
}

export class MarauderWeight {
  #nodes=[]
  #applied=false
  #walk=0
  #ready=0
  #stop=1
  #moving=false
  #clock
  #shots={right:Infinity,left:Infinity}
  #stridePhase=0
  #heading
  #turnLag=0
  walkTime=0
  constructor(rig){
    const nodes=new Map()
    const add=node=>{
      if(!node || node===rig.bones[0].parent)return identity
      if(nodes.has(node))return nodes.get(node)
      const index=rig.bones.indexOf(node)
      if(index<0)throw Error('01B2 missing parent bind '+node.name)
      const j=new Joint(node,add(node.parent),rig.boneInverses[index])
      this.#nodes.push(j)
      nodes.set(node,j)
      return j
    }
    const get=name=>{
      const node=rig.bones.find(b=>b.name===name)
      if(!node)throw Error('01B2 missing movement joint '+name)
      return add(node)
    }
    this.root=get('Root')
    this.spine=get('BoneBack02')
    this.piston=get('Object02')
    const rest=rig.boneInverses[rig.bones.indexOf(this.piston.node)].clone().invert()
    const parentInverse=rig.boneInverses[rig.bones.indexOf(this.piston.node.parent)]
    this.pistonHome=vec().setFromMatrixPosition(rest.premultiply(parentInverse))
    this.sides=['R','L'].map((k,i)=>({
      name:i?'left':'right',sign:i?1:-1,
      hip:get('BoneLeg'+k),knee:get('BoneCalf'+k),ankle:get('BoneFoot'+k),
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
  apply(entity,time,key,action){
    if(!action)return
    const moving=key==='walk',firing=key.startsWith('attack')
    const dt=clamp(time-(this.#clock??time),0,.12)
    if(entity.halted && this.#clock!==undefined){
      const paused=Math.max(0,time-this.#clock)
      for(const side of this.sides)this.#shots[side.name]+=paused
    }
    const elapsed=entity.halted?0:dt
    this.#clock=Math.max(this.#clock??time,time)
    if(moving){
      this.walkTime=action.time
      this.#stridePhase=this.walkTime/action.getClip().duration
    }
    if(!entity.halted){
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
    this.#walk=damp(this.#walk,Number(moving),17,elapsed)
    this.#ready=damp(this.#ready,Number(firing||!!entity.combatReady),13,elapsed)
    for(const j of this.#nodes)j.take()
    this.#applied=true
    const walk=this.#walk
    // Original Walk: right/left heel contact around 1/8 and 5/8. Peak
    // compression follows contact, then the armour settles over the foot.
    const phase=this.#stridePhase
    const beat=((phase+.39)%.5)*2
    const press=walk*smoothstep(beat,0,.17)*(1-smoothstep(beat,.17,.59))
    const transfer=walk*Math.cos((phase-.20)*Math.PI*2)
    const stop=smoothstep(this.#stop,0,.058)*(1-smoothstep(this.#stop,.058,.215))
    const clock=this.#clock
    let recoil=0
    for(const s of this.sides){
      const age=Math.max(0,clock-this.#shots[s.name])
      const engaged=Number(Number.isFinite(this.#shots[s.name]))
      s.kick=engaged*smoothstep(age,0,.055)*(1-smoothstep(age,.055,.30))
      s.aim=engaged*(1-smoothstep(age,.09,.27))
      recoil=Math.max(recoil,s.kick)
    }
    const sink=clamp(.037+.022*press+.017*stop+.010*recoil+
      walk*.53*(this.root.rawP.y-.578),.012,.089)
    this.root.node.position.y-=sink/this.root.parent.scale
    // Propagate the lower centre of mass, then anchor the original supports.
    for(const j of this.#nodes)j.read()
    for(const s of this.sides)support(s,walk)
    const lag=this.#turnLag*(1-Math.max(this.sides[0].aim,this.sides[1].aim))
    this.spine.brace(.11+.082*walk+.057*stop-.09*recoil,.016*transfer+lag,.026*transfer,.63)
    for(const s of this.sides){
      // The shoulder pivots below the backpack, and the upper arm carries
      // the impact backwards. Both gun sockets stay on their actual barrels.
      s.shoulder.parent.read()
      s.shoulder.brace(.04,.018*transfer+lag,.021*transfer,.67)
      s.arm.brace(-.15+.40*s.kick+.026*transfer*s.sign,0,.044*s.sign,.72)
      const carry=1.17+.126*walk+.156*this.#ready-.043*press-.078*stop+.027*transfer*s.sign
      const elevation=carry+(1.60-carry)*s.aim+.073*s.kick
      s.gun.brace(-elevation,s.sign*.02+lag,s.sign<0 ? .178 : -.123,.86+.095*s.aim)
    }
    // The old right recoil ram travels past the front of the shorter 01B2
    // housing. Limit its stroke in rig units; the elbow takes the rest.
    this.piston.node.position.sub(this.pistonHome).clampLength(0,.026/this.piston.parent.scale)
      .add(this.pistonHome)
  }
}
