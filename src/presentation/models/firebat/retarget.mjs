// PLACEHOLDER_SC2. The field and the motion desk use the same attachment
// matrices. This driver never changes the native clips or the 07 bind rig.
import {Quaternion,Vector3} from 'three'
import {Leg} from './leg.mjs'
import {FirebatSource} from './sc2-source.mjs'

const v=(...x)=>new Vector3(...x)
const quat=()=>new Quaternion()
const Y=v(0,1,0),down=v(0,-1,0)

// The 07 pipe is a chain of short steel/rubber sleeves in chassis space.
// Preserve its formed curve and both fittings. The animated hose helper
// contributes movement around the middle; the last segment must follow
// the *07* nozzle, not the reference's differently sized wrist.
class Pipe {
  last=v()
  next=v()
  axis=v()
  constructor(rig,side,elbow){
    this.links=Array.from({length:19},(_,i)=>rig.getObjectByName('Flex_'+side+'_'+i))
    this.inverse=elbow.matrix.clone().invert()
    this.endTransform=elbow.matrix.clone()
    this.junctions=[]
    for(const link of this.links){
      const half=v(0,.5*link.scale.y/1.034,0).applyQuaternion(link.quaternion)
      if(!this.junctions.length)this.junctions.push(link.position.clone().sub(half))
      this.junctions.push(link.position.clone().add(half))
    }
  }
  fit(elbow,helper,up){
    elbow.updateMatrix()
    const {last,next,axis,endTransform}=this
    endTransform.multiplyMatrices(elbow.matrix,this.inverse)
    last.copy(this.junctions[0])
    for(let i=0;i<this.links.length;i++){
      const link=this.links[i]
      const t=(i+1)/this.links.length,bend=t*t*(3-2*t)
      const rest=this.junctions[i+1]
      next.copy(rest).applyMatrix4(endTransform).lerp(rest,1-bend)
      next.addScaledVector(helper,4*t*(1-t))
      // During a fall the moving fittings stay fixed. Let only the hose
      // between them flex against the ground (95 mm sleeve radius).
      if(up&&t<1){
        const height=elbow.parent.matrixWorld.elements[13]+next.dot(up)
        if(height<.095)next.addScaledVector(up,.095-height)
      }
      axis.subVectors(next,last)
      link.position.lerpVectors(last,next,.5)
      link.scale.y=axis.length()*1.034
      link.quaternion.setFromUnitVectors(Y,axis.normalize())
      last.copy(next)
    }
  }
}

class Burner {
  up=v()
  offset=v()
  direction=v()
  axis=v()
  correction=quat()
  constructor(rig,side,source){
    const by=name=>rig.getObjectByName(name)
    this.upper=by('Upper_'+side)
    this.elbow=by('Elbow_'+side)
    this.pad=by(side==='R'?'Cobalt_shell':'Cast_iron_shell')
    this.pipe=new Pipe(rig,side,this.elbow)
    this.from=source.node('BoneArm'+side)
    this.to=source.node('BoneForeArm'+side)
    this.collar=source.node('BoneShoulder'+side)
    this.hose=source.node(side==='R'?'Bone_HoseRt':'Bone_HoseLft')
    this.weapon=source.node(side==='R'?'Ref_Weapon_Right':'Ref_Weapon_Left')
    this.socket=this.upper.position.clone()
    this.caseOffset=this.pad.position.clone().sub(this.socket)
    this.length=this.socket.distanceTo(this.elbow.position)
    this.restArm=this.upper.quaternion.clone()
    this.restBurner=this.elbow.quaternion.clone()
    this.centre=source.node('BoneBack02')
    this.shoulderOffset=this.from.bind.clone().sub(this.centre.bind)
    this.hoseOffset=this.hose.bind.clone().sub(this.centre.bind)
    this.gain=this.length/this.from.bind.distanceTo(this.to.bind)
  }
  fit(chestInverse,elevation,reaction){
    const {upper,elbow,pad,from,to,centre}=this
    // Source shoulder translation relative to the current thorax.
    const drift=this.offset.subVectors(from.position,centre.position).applyQuaternion(chestInverse).sub(this.shoulderOffset)
    upper.position.copy(this.socket).addScaledVector(drift,this.gain)
    const shaft=this.direction.subVectors(to.position,from.position).applyQuaternion(chestInverse).normalize()
    if(reaction)shaft.lerp(reaction.shaft,reaction.mix).normalize()
    elbow.position.copy(upper.position).addScaledVector(shaft,this.length)
    // Use the source twist; align the longitudinal axis to the physical
    // shoulder-elbow line and the flame outlet of the target suit.
    upper.quaternion.copy(chestInverse).multiply(from.turn).multiply(this.restArm)
    upper.quaternion.premultiply(this.correction.setFromUnitVectors(this.axis.copy(down).applyQuaternion(upper.quaternion),shaft))
    const barrel=this.direction.subVectors(this.weapon.position,to.position).applyQuaternion(chestInverse).normalize()
    if(reaction)barrel.lerp(reaction.barrel,reaction.mix).normalize()
    elbow.quaternion.copy(chestInverse).multiply(to.turn).multiply(this.restBurner)
    elbow.quaternion.premultiply(this.correction.setFromUnitVectors(this.axis.copy(down).applyQuaternion(elbow.quaternion),barrel))
    const up=elevation===undefined?null:this.up.copy(Y).applyQuaternion(chestInverse)
    if(elevation>0){
      this.axis.crossVectors(barrel,up).normalize()
      elbow.quaternion.premultiply(this.correction.setFromAxisAngle(this.axis,elevation))
    }
    // Keep the shoulder dome seated on the socket during axial arm twist.
    pad.quaternion.copy(chestInverse).multiply(this.collar.turn)
    pad.position.copy(this.caseOffset).applyQuaternion(pad.quaternion).add(upper.position)
    const wave=this.offset.subVectors(this.hose.position,centre.position).applyQuaternion(chestInverse).sub(this.hoseOffset)
    this.pipe.fit(elbow,wave.multiplyScalar(this.gain),up)
  }
}

// One immutable set of boot vertices per LOD, shared by the formation.
const soles=new WeakMap()
function solePoints(geometry,index,ankle){
  let byBone=soles.get(geometry)
  if(!byBone)soles.set(geometry,byBone=new Map())
  if(!byBone.has(index)){
    const list=[],{position,skinIndex}=geometry.attributes
    for(let i=0;i<position.count;i++){
      if(skinIndex.getX(i)===index)list.push(v().fromBufferAttribute(position,i).sub(ankle))
    }
    if(!list.length)throw Error('07 战靴缺少蒙皮 '+index)
    byBone.set(index,list)
  }
  return byBone.get(index)
}

// The receiver stores its feet, knees and thighs in model space. Native
// ankle travel and foot roll supply the gait. Refit the physical boot sole
// to the source support plane before solving the two rigid leg segments.
class Stride {
  hipPosition=v()
  row=v()
  unroll=quat()
  tip=v()
  heel=v()
  constructor(rig,side,source,geometry,bones){
    const sign=side==='R'?-1:1
    const leg=this.leg=new Leg(rig,sign)
    this.hip=source.node('BoneLeg'+side)
    this.knee=source.node('BoneCalf'+side)
    this.foot=source.node('BoneFoot'+side)
    this.toe=source.node('BoneToe'+side)
    // Distal tread extrema in the source's bind axes. The toe joint is
    // 161 mm behind the actual tip; its height alone overstates swing lift.
    this.frontContact=v(sign*.019,-.004,.161)
    this.rearContact=v(sign*.019,-.119,-.127)
    this.reach=Math.sqrt(leg.upperSq)+Math.sqrt(leg.lowerSq)
    this.gain=this.reach/(this.knee.bind.distanceTo(this.hip.bind)+this.foot.bind.distanceTo(this.knee.bind))
    this.unturn=quat().setFromAxisAngle(Y,sign<0?.095:-.321)
    this.target=v()
    this.sole=solePoints(geometry,bones.indexOf(leg.boot),leg.bindAnkle)
  }
  position(pelvis){
    const {leg,hip,knee,foot,target}=this
    const h=this.hipPosition.copy(leg.bindHip).applyQuaternion(pelvis.quaternion).add(pelvis.position)
    target.subVectors(foot.position,hip.position).multiplyScalar(this.gain).add(h)
    leg.boot.quaternion.copy(foot.turn).multiply(this.unturn)
    const row=this.row.copy(Y).applyQuaternion(this.unroll.copy(leg.boot.quaternion).invert())
    let bottom=Infinity
    for(const p of this.sole)bottom=Math.min(bottom,p.dot(row))
    const heel=this.heel.copy(this.rearContact).applyQuaternion(foot.turn).add(foot.position)
    const tip=this.tip.copy(this.frontContact).applyQuaternion(this.toe.turn).add(this.toe.position)
    const clearance=Math.max(0,Math.min(heel.y,tip.y))
    target.y=clearance*this.gain-bottom
    leg.walkPole.subVectors(knee.position,foot.position).normalize()
    // Never stretch a shell to a source limb of a different length.
    const horizontal=(target.x-h.x)**2+(target.z-h.z)**2
    return h.y-target.y-Math.sqrt(Math.max(0,(this.reach-.001)**2-horizontal))
  }
  apply(pelvis){
    const {leg,target}=this
    leg.boot.position.copy(leg.bindAnkle).applyQuaternion(leg.boot.quaternion).negate().add(target)
    // Leg.solve normally blends the two 07 knee poles. Here its only
    // input pole is the native knee, without a phase or generated stride.
    leg.restPole.copy(leg.walkPole)
    leg.solve(pelvis,0)
  }
  fall(pelvis){
    // The toes are no longer a constraint. Reconstruct the two rigid
    // segments along the sampled hip/knee/ankle axes, including axial twist.
    const {leg,hip,knee,foot,row}=this
    const {thigh,shin,cap,boot,direction}=leg
    leg.hip.copy(leg.bindHip).applyQuaternion(pelvis.quaternion).add(pelvis.position)
    direction.subVectors(hip.position,knee.position).normalize()
    leg.knee.copy(leg.hip).addScaledVector(direction,-Math.sqrt(leg.upperSq))
    row.copy(leg.up).applyQuaternion(hip.turn)
    thigh.quaternion.setFromUnitVectors(row,direction).multiply(hip.turn)
    direction.subVectors(foot.position,knee.position).normalize()
    leg.ankle.copy(leg.knee).addScaledVector(direction,Math.sqrt(leg.lowerSq))
    row.copy(leg.down).applyQuaternion(knee.turn)
    shin.quaternion.setFromUnitVectors(row,direction).multiply(knee.turn)
    cap.quaternion.slerpQuaternions(thigh.quaternion,shin.quaternion,.5)
    leg.pivot(thigh)
    leg.pivot(shin)
    leg.pivot(cap)
    boot.quaternion.copy(foot.turn).multiply(this.unturn)
    boot.position.copy(leg.bindAnkle).applyQuaternion(boot.quaternion).negate().add(leg.ankle)
  }
}

export class FirebatPose {
  travel=v()
  delta=v()
  waistInverse=quat()
  chestInverse=quat()
  constructor(rig,geometry,bones,input){
    const src=this.source=new FirebatSource(input)
    this.rig=rig
    rig.updateMatrixWorld(true)
    this.pelvis=this.rig.getObjectByName('F07')
    this.chest=this.rig.getObjectByName('Chassis')
    this.head=this.rig.getObjectByName('Helmet')
    this.headMount=this.head.quaternion.clone()
    this.legs=['R','L'].map(side=>new Stride(this.rig,side,src,geometry,bones))
    this.arms=['R','L'].map(side=>new Burner(this.rig,side,src))
    this.centre=this.legs[0].leg.bindHip.clone().lerp(this.legs[1].leg.bindHip,.5)
    this.gain=(this.legs[0].gain+this.legs[1].gain)/2
    this.back=src.node('BoneBack02')
    this.waist=src.node('BoneWaist')
    const hipCentre=this.legs[0].hip.bind.clone().lerp(this.legs[1].hip.bind,.5)
    this.origin=this.waist.bind.clone().sub(hipCentre).multiplyScalar(this.gain).add(this.centre)
    this.backOffset=this.chest.position.clone().sub(this.origin)
      .sub(this.back.bind.clone().sub(this.waist.bind).multiplyScalar(this.gain))
  }
  apply(falling=false,barrelLift,reaction){
    const {source,pelvis,chest,back,waist,waistInverse,chestInverse}=this
    const travel=this.travel.subVectors(waist.position,waist.bind).multiplyScalar(this.gain)
    pelvis.quaternion.copy(waist.turn)
    pelvis.position.copy(this.origin).applyQuaternion(pelvis.quaternion).negate().add(this.origin).add(travel)
    if(falling){
      for(const leg of this.legs)leg.fall(pelvis)
    }else{
      const drop=Math.max(0,this.legs[0].position(pelvis),this.legs[1].position(pelvis))
      pelvis.position.y-=drop
      for(const leg of this.legs)leg.apply(pelvis)
    }
    const delta=this.delta.subVectors(back.position,waist.position).multiplyScalar(this.gain)
    waistInverse.copy(waist.turn).invert()
    // Carry the heavy chest mounting offset around with the falling waist.
    if(!falling)delta.add(this.backOffset)
    chest.position.copy(this.origin).add(delta.applyQuaternion(waistInverse))
    if(falling)chest.position.add(this.backOffset)
    chest.quaternion.copy(waistInverse).multiply(back.turn)
    chestInverse.copy(back.turn).invert()
    this.head.quaternion.copy(chestInverse).multiply(source.node('BoneHead').turn).multiply(this.headMount)
    if(barrelLift)this.arms[0].elbow.parent.updateWorldMatrix(true,false)
    this.arms[0].fit(chestInverse,barrelLift?.[0],reaction?.[0])
    this.arms[1].fit(chestInverse,barrelLift?.[1],reaction?.[1])
    this.rig.updateMatrixWorld(true)
  }
  dispose(){this.source.dispose()}
}
