import {MathUtils,Quaternion,Vector3} from 'three'

const {clamp}=MathUtils
const vec=()=>new Vector3()
const quat=()=>new Quaternion()

// The field rig has rigid unit-scale bones. During a crossfade the mixer
// interpolates each local rotation independently, opening the two-hand chain.
// Keep the trigger wrist wherever possible and resolve only the broken chain.
export function grip11(rig){
  rig.updateMatrixWorld(true)
  const gun=rig.getObjectByName('Rifle')
  function chain(side){
    const upper=rig.getObjectByName('BoneArm'+side)
    const lower=rig.getObjectByName('BoneForeArm'+side)
    const hand=rig.getObjectByName('BoneHand'+side)
    const pad=rig.getObjectByName('Shoulder_'+side)
    const a=lower.position.length(),b=hand.position.length()
    const saved=[upper,lower,hand,pad].map(node=>({node,rotation:quat()}))
    const offset=vec()
    let changed=false
    return {
      upper,lower,hand,pad,a,b,min:Math.abs(a-b)+1e-6,max:a+b-1e-6,shoulder:vec(),
      save(){
        for(const {node,rotation} of saved)rotation.copy(node.quaternion)
        offset.copy(pad.position)
        changed=true
      },
      restore(){
        if(!changed)return
        for(const {node,rotation} of saved)node.quaternion.copy(rotation)
        pad.position.copy(offset)
        changed=false
      }
    }
  }
  const right=chain('R'),left=chain('L')
  const socket=vec().setFromMatrixPosition(left.hand.matrixWorld)
    .applyMatrix4(gun.matrixWorld.clone().invert())
  const aim=quat(),delta=vec(),trigger=vec(),support=vec()
  const axis=vec(),pole=vec(),target=vec(),bend=vec(),from=vec(),to=vec()
  const parent=quat(),oldUpper=quat(),upperQ=quat(),lowerQ=quat(),adjust=quat()

  function perpendicular(out,normal){
    if(Math.abs(normal.y)<.95)out.set(0,-1,0)
    else out.set(0,0,-1)
    return out.projectOnPlane(normal)
  }

  function align(arm,goal){
    const {upper,lower,hand,pad,a,b,shoulder}=arm
    arm.save()
    const distance=axis.subVectors(goal,shoulder).length()
    axis.normalize()
    const along=(a*a-b*b+distance*distance)/(2*distance)
    const offset=Math.sqrt(Math.max(0,a*a-along*along))
    // Preserve the bend plane of the blended elbow and the cuff's twist.
    from.setFromMatrixPosition(lower.matrixWorld).sub(shoulder)
    pole.copy(from).projectOnPlane(axis)
    if(pole.lengthSq()<1e-12)perpendicular(pole,axis)
    bend.copy(axis).multiplyScalar(along).addScaledVector(pole.normalize(),offset)
    oldUpper.setFromRotationMatrix(upper.matrixWorld)
    upperQ.setFromUnitVectors(from.normalize(),to.copy(bend).normalize()).multiply(oldUpper)
    from.setFromMatrixPosition(hand.matrixWorld).sub(target.setFromMatrixPosition(lower.matrixWorld))
    to.subVectors(goal,shoulder).sub(bend)
    lowerQ.setFromUnitVectors(from.normalize(),to.normalize())
      .multiply(parent.setFromRotationMatrix(lower.matrixWorld))
    upper.quaternion.copy(parent.setFromRotationMatrix(upper.parent.matrixWorld).invert()).multiply(upperQ)
    lower.quaternion.copy(upperQ).invert().multiply(lowerQ)
    hand.quaternion.copy(lowerQ).invert().multiply(aim)
    // Cancel the IK correction on the floating shell, including seat travel.
    adjust.copy(upperQ).invert().multiply(oldUpper)
    pad.quaternion.premultiply(adjust)
    pad.position.applyQuaternion(adjust)
    upper.updateMatrixWorld(true)
  }

  function lock(){
    aim.setFromRotationMatrix(gun.matrixWorld).normalize()
    trigger.setFromMatrixPosition(right.hand.matrixWorld)
    delta.copy(socket).applyQuaternion(aim)
    const r=right.shoulder.setFromMatrixPosition(right.upper.matrixWorld)
    const l=left.shoulder.setFromMatrixPosition(left.upper.matrixWorld)
    // Move the two grips together if the support hand cannot reach. Only
    // trim the gun's angle if the two reach spheres would be disjoint.
    const span=from.subVectors(l,r),reach=left.max+right.max
    const turned=span.distanceToSquared(delta)>reach*reach
    if(turned){
      const limit=Math.acos(clamp((span.lengthSq()+delta.lengthSq()-reach*reach)/
        (2*span.length()*delta.length()),-1,1))
      axis.crossVectors(delta,span)
      if(axis.lengthSq()<1e-12)perpendicular(axis,target.copy(span).normalize())
      adjust.setFromAxisAngle(axis.normalize(),delta.angleTo(span)-limit)
      aim.premultiply(adjust)
      delta.copy(socket).applyQuaternion(aim)
    }
    const center=to.subVectors(l,delta)
    const d=trigger.distanceTo(center)
    const moved=d<left.min||d>left.max
    if(moved){
      const radius=clamp(d,left.min,left.max)
      if(d<1e-9)trigger.copy(center).addScaledVector(axis.set(0,-1,0),radius)
      else trigger.sub(center).setLength(radius).add(center)
      const dr=trigger.distanceTo(r)
      if(dr<right.min||dr>right.max){
        // The closest common point lies on the circle of intersection.
        const rr=clamp(dr,right.min,right.max),gap=Math.max(r.distanceTo(center),1e-9)
        axis.subVectors(center,r).normalize()
        const x=(rr*rr-radius*radius+gap*gap)/(2*gap)
        pole.subVectors(trigger,r).projectOnPlane(axis)
        if(pole.lengthSq()<1e-12)perpendicular(pole,axis)
        trigger.copy(r).addScaledVector(axis,x)
          .addScaledVector(pole.normalize(),Math.sqrt(Math.max(0,rr*rr-x*x)))
      }
    }
    if(moved||turned)align(right,trigger)
    align(left,support.addVectors(trigger,delta))
  }

  return {
    // PropertyMixer can skip an unchanged channel. Restore its exact output
    // before the next evaluation so pauses and repeated times never drift.
    restore(){right.restore();left.restore()},
    lock
  }
}
