// PLACEHOLDER_SC2. T1's hand, nail and arm chains are solved in bone space.
// The door supplies the target, including the reflection of the higher leaf.
import * as T from 'three'

const vec=(x=0,y=0,z=0)=>new T.Vector3(x,y,z)
const quat=()=>new T.Quaternion()
const {clamp}=T.MathUtils

// Offset of the middle joint of a rigid two-link chain. Project the pole
// into the bend plane so neither elbows nor knuckles can flip on extension.
function hinge(){
  const axis=vec(),pole=vec()
  return (out,goal,a,b,guide)=>{
    const d=clamp(goal.length(),Math.abs(a-b)+1e-6,a+b-1e-6)
    const along=(a*a-b*b+d*d)/(2*d)
    axis.copy(goal).normalize()
    pole.copy(guide).addScaledVector(axis,-guide.dot(axis)).normalize()
    return out.copy(axis).multiplyScalar(along).addScaledVector(pole,Math.sqrt(Math.max(0,a*a-along*along)))
  }
}

function palmFrame(){
  const basis=new T.Matrix4(),normal=vec()
  return (rotation,length,width)=>{
    length.normalize()
    width.addScaledVector(length,-width.dot(length)).normalize()
    normal.crossVectors(length,width)
    return rotation.setFromRotationMatrix(basis.makeBasis(length,width,normal))
  }
}

// Nail ends measured on the T1 skin, relative to the last weighted joint.
// The terminal helper bones stop partway along the visible claws.
const fingers=[
  // name, distal offset on the right hand, rake direction, projected reach
  ['Pinky',[.0186,-.0099,.0571],[.27,1],.64],
  ['Ring',[.0199,-.0033,.0728],[.42,1],.65],
  ['Middle',[.0145,.0026,.0823],[.71,.83],.69],
  ['Index',[.018,.0083,.0745],[.96,.44],.72],
  ['Thumb',[.0139,.0223,.073],[1,.025],.73],
]

// Fit three phalanges to one score. The first knuckle arches towards the
// viewer and the last segment dives into the metal, opposing the thumb.
function digit(get,door,side,[name,[x,y,z],[dx,dy],spread]){
  const thumb=name==='Thumb'
  const chain=thumb?['01','02','03']:['02','03','04']
  const [base,mid,end]=chain.map(n=>get('hand'+name+'_'+n))
  const nail=vec(-side*x,y,z)
  const a=mid.position.length(),b=end.position.length(),c=nail.length()
  const toDoor=door.matrixWorld.clone().invert().multiply(base.parent.matrixWorld)
  const toBone=toDoor.clone().invert()
  const reach=vec(dx,dy,0).transformDirection(toBone).multiplyScalar((a+b+c)*spread)
  const contact=reach.add(base.position).applyMatrix4(toDoor)
  contact.x=clamp(contact.x,.19,1.76)
  contact.y=thumb?clamp(contact.y,-.39,-.12):clamp(contact.y,.31,1.39)
  function seat(){
    const target=contact.clone().applyMatrix4(toBone).sub(base.position)
    const front=vec(0,0,1).transformDirection(toBone)
    const bend=hinge()
    const arch=clamp((a+b)*.91,Math.abs(target.length()-c)+.0001,a+b-.0001)
    const knuckle=bend(vec(),target,arch,c,front)
    const first=bend(vec(),knuckle,a,b,front)
    const parent=quat()
    function aim(joint,axis,direction){
      const from=axis.clone().normalize().applyQuaternion(parent)
      const turn=quat().setFromUnitVectors(from,direction.normalize())
      joint.quaternion.copy(parent).invert().multiply(turn).multiply(parent)
      parent.premultiply(turn)
    }
    aim(base,mid.position,first.clone())
    aim(mid,end.position,knuckle.clone().sub(first))
    aim(end,nail,target.sub(knuckle))
  }
  return {contact,seat}
}

export function bindGrip(rig,door,side){
  const high=side<0
  function get(name){
    const id='KRI_'+name+'_'+(high?'R':'L')+'_SkinPoint'
    const bone=rig.getObjectByName(id)
    if(!bone)throw Error('凯瑞甘握门骨骼缺失 '+id)
    return bone
  }
  const clavicle=get('clavicle_01'),shoulder=get('arm_shoulder'),elbow=get('arm_elbow')
  const wrist=get('arm_wrist'),twist=get('arm_wristTwist')
  const reach=high?.99:1.023
  const a=elbow.position.length()*reach,b=wrist.position.length()*reach
  const upperAxis=elbow.position.clone().normalize(),foreAxis=wrist.position.clone().normalize()
  const upperRoll=quat().setFromAxisAngle(upperAxis,-.19*side)
  const foreRoll=quat().setFromAxisAngle(foreAxis,-.14*side)
  const atWrist=name=>wrist.worldToLocal(get('hand'+name+'_02').getWorldPosition(vec()))
  const frame=palmFrame()
  const rest=frame(quat(),atWrist('Middle').add(atWrist('Ring')),atWrist('Index').sub(atWrist('Pinky'))).invert()
  shoulder.scale.setScalar(reach)
  wrist.scale.setScalar((high?.87:.94)/reach)
  twist.quaternion.setFromAxisAngle(foreAxis,.064*side)

  // Fingers on the front, heel just inside the opening. Transform through
  // the complete clavicle inverse, including the non-uniform room scale.
  const anchor=high?vec(-.18,-.46,.55):vec(-.16,-.49,.56)
  const along=high?vec(.57,.84,-.08):vec(.48,.9,-.064)
  const across=high?vec(.84,-.53,.24):vec(.76,-.36,.49)
  const shoulderRest=shoulder.position.clone()
  const local=new T.Matrix4(),bend=hinge(),pole=vec(),goal=vec(),upper=vec(),lower=vec()
  const fore=quat(),palm=quat(),length=vec(),width=vec()
  function hold(load){
    clavicle.rotation.y=side*(.023+.014*load)
    clavicle.updateWorldMatrix(true,false)
    local.copy(clavicle.matrixWorld).invert().multiply(door.matrixWorld)
    goal.copy(anchor).applyMatrix4(local).sub(shoulderRest)
    // At full extension, protract the shoulder girdle to preserve the
    // lengths of both links and keep the wrist locked on the launch lift.
    const extra=Math.max(0,1-.994*(a+b)/goal.length())
    shoulder.position.copy(shoulderRest).addScaledVector(goal,extra)
    goal.multiplyScalar(1-extra)
    pole.set(0,high?-.76:-.46,.86-.16*load)
    bend(upper,goal,a,b,pole)
    lower.subVectors(goal,upper).normalize()
    shoulder.quaternion.setFromUnitVectors(upperAxis,upper.normalize()).multiply(upperRoll)
    fore.setFromUnitVectors(foreAxis,lower).multiply(foreRoll)
    elbow.quaternion.copy(shoulder.quaternion).invert().multiply(fore)
    frame(palm,length.copy(along).transformDirection(local),width.copy(across).transformDirection(local))
    wrist.quaternion.copy(fore).invert().multiply(palm).multiply(rest)
  }
  hold(0)
  wrist.updateWorldMatrix(true,true)
  const digits=fingers.map(spec=>digit(get,door,side,spec))
  // Once the scores exist, sample their actual floor once per claw. The
  // hand-to-door transform then stays rigid through breathing and rotation.
  function seat(plate){
    plate.updateWorldMatrix(true,false)
    const ray=new T.Raycaster()
    ray.ray.direction.set(0,0,-1).transformDirection(door.matrixWorld)
    for(const {contact,seat} of digits){
      ray.ray.origin.set(contact.x,contact.y,2.5).applyMatrix4(door.matrixWorld)
      const hit=ray.intersectObject(plate,false)[0]
      contact.z=hit?door.worldToLocal(hit.point).z-.022:0
      seat()
    }
    wrist.updateWorldMatrix(true,true)
  }
  return {hold,seat,contacts:digits.map(d=>d.contact)}
}
