// PLACEHOLDER_WC3. Pose only the private Edem rig. Its demon body and the
// two normal-form weapons are separate skins on the same bind skeleton.
import * as T from 'three'
import {hunterWind} from './moonwell-wind.mjs'
import {bladeScale,lightGlaive,eyeFire} from './moonwell-fire.mjs'

const {sin,cos}=Math
const vec=(x=0,y=0,z=0)=>new T.Vector3(x,y,z)
const quat=()=>new T.Quaternion()
const {smoothstep}=T.MathUtils

// In Edem the weapon drivers are siblings of the torso. Read the
// closed-hand pose once, before changing the hierarchy. The bind pose
// has open fingers and a different grip, especially at the thumb.
function grips(root,clip,bone){
  const mixer=new T.AnimationMixer(root)
  mixer.clipAction(clip).play()
  mixer.setTime(0)
  root.updateMatrixWorld(true)
  const hands=['left','right'].map((side,i)=>{
    const hand=bone('bone_hand_'+side),weapon=bone('weapon_0'+(i+1))
    const socket=hand.matrixWorld.clone().invert().multiply(weapon.matrixWorld)
    const fingers=[]
    hand.traverse(joint=>{
      if(joint.isBone)fingers.push([joint,joint.quaternion.clone()])
    })
    return {hand,weapon,socket,fingers}
  })
  mixer.stopAllAction()
  mixer.uncacheRoot(root)
  for(const {hand,weapon,socket,fingers} of hands){
    for(const [joint,rotation] of fingers){
      joint.quaternion.copy(rotation)
      // The demon mesh has much longer terminal claws than the normal
      // form. Ease just the final curl so the tips miss the wrist.
      if(/_finger_03_bind_jnt$/.test(joint.name))joint.quaternion.slerp(quat(),.24)
    }
    hand.add(weapon)
    socket.decompose(weapon.position,weapon.quaternion,weapon.scale)
    weapon.scale.multiplyScalar(bladeScale)
  }
  return hands
}

// Solve two rigid links with a preferred bend direction. Both the knees
// and the elbows use this in rig space, before the room transform.
function twoLink(first,second,maxReach=first+second-.01){
  const axis=vec(),upper=vec(),lower=vec(),pole=vec()
  function solve(base,tip,guide){
    axis.subVectors(tip,base)
    const reach=T.MathUtils.clamp(axis.length(),Math.abs(first-second)+.01,maxReach)
    axis.normalize()
    const along=(first*first+reach*reach-second*second)/(2*reach)
    pole.copy(guide).addScaledVector(axis,-guide.dot(axis)).normalize()
    upper.copy(axis).multiplyScalar(along).addScaledVector(pole,Math.sqrt(Math.max(0,first*first-along*along)))
    lower.copy(axis).multiplyScalar(reach).sub(upper).normalize()
    upper.normalize()
  }
  return {solve,axis,pole,upper,lower}
}

// Pin the hocks at different heights and depths. The hooves retain
// their pitch and yaw while the pelvis shifts above the two rock faces.
function leg(bone,pelvis,side,hock,guide,yaw,pitch){
  const thigh=bone(side+'leg_01'),knee=bone(side+'leg_02'),calf=bone(side+'leg_03')
  const hoof=bone(side==='L_'?'bone_leg_left':'bone_leg_right')
  const links=twoLink(knee.position.length(),calf.position.length())
  const thighAxis=knee.position.clone().normalize(),shinAxis=calf.position.clone().normalize()
  const hip=vec(),high=quat(),low=quat()
  // Narrow the whole distal assembly, including the heel and ankle
  // trim. The hock pivot, leg lengths and vertical scale stay unchanged.
  calf.scale.set(.9,1,.9)
  hoof.rotation.set(pitch,yaw,0,'YXZ')
  return {hoof,plant(){
    hip.copy(thigh.position).applyQuaternion(pelvis.quaternion).add(pelvis.position)
    links.solve(hip,hock,guide)
    high.setFromUnitVectors(thighAxis,links.upper)
    low.setFromUnitVectors(shinAxis,links.lower)
    thigh.quaternion.copy(pelvis.quaternion).invert().multiply(high)
    knee.quaternion.copy(high).invert().multiply(low)
    calf.quaternion.copy(low).invert()
  }}
}

// A low resting crouch, a slow transfer of weight and a brief coil
// before recovery. Different joints sample the same gesture with a lag.
function coil(t){
  const phase=T.MathUtils.euclideanModulo(t,12.8)
  return smoothstep(phase,4.3,5.67)*(1-smoothstep(phase,6.32,8.89))
}

function breath(t){
  const phase=1.58*t+.37*sin(.64*t)
  return .84*sin(phase)+.16*sin(phase*2-.65)
}

// On the inside of the demon elbow adjacent rows with almost identical
// positions have sharply different skin weights. Blend along the arm in
// bind space, keeping the two weights' sum and the rigid armour intact.
function softenElbow(meshes,shoulder,elbow,along,inside){
  const {smoothstep,lerp}=T.MathUtils
  const p=vec()
  for(const mesh of meshes){
    if(!mesh.name.includes('df_main_geo'))continue
    const {skeleton,geometry}=mesh
    const upper=skeleton.bones.indexOf(shoulder),lower=skeleton.bones.indexOf(elbow)
    if(upper<0||lower<0)continue
    const {position,skinIndex,skinWeight}=geometry.attributes
    const toElbow=skeleton.boneInverses[lower].clone().multiply(mesh.bindMatrix)
    for(let i=0;i<position.count;i++){
      p.fromBufferAttribute(position,i).applyMatrix4(toElbow)
      const run=p.dot(along)-.4
      if(Math.abs(run)>=2.35)continue
      const blend=smoothstep(p.dot(inside),.35,1.8)*(1-smoothstep(Math.abs(run),1.12,2.35))
      if(blend===0)continue
      let a=-1,b=-1
      for(let k=0;k<4;k++){
        if(skinWeight.getComponent(i,k)<=0)continue
        const joint=skinIndex.getComponent(i,k)
        if(joint===upper)a=k
        if(joint===lower)b=k
      }
      if(a<0||b<0)continue
      const w=skinWeight.getComponent(i,b),total=w+skinWeight.getComponent(i,a)
      const weight=lerp(w,total*smoothstep(run,-2.05,2.05),blend)
      skinWeight.setComponent(i,a,total-weight)
      skinWeight.setComponent(i,b,weight)
    }
    skinWeight.needsUpdate=true
  }
}

// Match the elbow hinge shared by Edem's bind and idle poses. Align
// the upper arm to the plane of the reach before flexing the elbow.
// The pole defines the plane even at near-full extension.
function leftElbow(meshes,shoulder,elbow,upperAxis,rollAxis){
  const hinge=vec().crossVectors(upperAxis,rollAxis).normalize()
  const along=upperAxis.clone().add(rollAxis).normalize()
  softenElbow(meshes,shoulder,elbow,along,vec().crossVectors(hinge,along))
  const restFlex=upperAxis.angleTo(rollAxis)
  const frame=new T.Matrix4(),inside=vec(),normal=vec()
  const bind=quat().setFromRotationMatrix(
    frame.makeBasis(upperAxis,inside.crossVectors(hinge,upperAxis),hinge)
  ).invert()
  return (upperQ,bend,lower,pole,axis)=>{
    normal.crossVectors(pole,axis).normalize()
    inside.crossVectors(normal,bend)
    upperQ.setFromRotationMatrix(frame.makeBasis(bend,inside,normal)).multiply(bind)
    elbow.quaternion.setFromAxisAngle(hinge,bend.angleTo(lower)-restFlex)
  }
}

// Use the shaft as the roll reference, retaining the closed grip.
function arm(bone,side,{hand,weapon},meshes){
  const shoulder=bone(side+'upr_arm'),elbow=bone(side+'lwr_arm')
  const twist=bone(side+'lwr_arm_twist_01'),end=bone(side+'lwr_arm_twist_02')
  const wrist=twist.position.clone().add(end.position)
  const humerus=elbow.position.length(),forearm=wrist.length()
  const upperAxis=elbow.position.clone().normalize()
  const rollAxis=wrist.normalize()
  const left=side==='L_'
  const flex=left?leftElbow(meshes,shoulder,elbow,upperAxis,rollAxis):null
  const maxReach=left
    ? Math.sqrt(humerus*humerus+forearm*forearm+2*humerus*forearm*Math.cos(T.MathUtils.degToRad(14)))
    : humerus+forearm-.01
  const shaft=vec(0,0,1).applyQuaternion(weapon.quaternion).applyQuaternion(hand.quaternion)
  shaft.addScaledVector(rollAxis,-shaft.dot(rollAxis)).normalize()
  // In this three-quarter pose the left hand presents the engraved
  // guard low in front. The right hand holds the other blade edge-on
  // behind the opposite thigh. Both use the original grip transforms.
  const hinge=vec().crossVectors(rollAxis,shaft).normalize()
  hand.quaternion.premultiply(quat().setFromAxisAngle(shaft,left ? -.349 : -.284))
    .premultiply(quat().setFromAxisAngle(hinge,left ? -.528 : .172))
  const links=twoLink(humerus,forearm,maxReach)
  const {axis,pole,upper:bend,lower}=links
  const socket=vec(),target=vec()
  const guide=left?vec(.995,.095,.014):vec(.42,.344,-.84)
  const upperQ=quat(),world=quat(),inverse=quat(),roll=quat()
  const desired=vec(),across=vec()
  let angle=0
  return {update(t,rootInverse,unturn){
    shoulder.getWorldPosition(socket).applyMatrix4(rootInverse)
    const delay=t-(left ? .21 : .34)
    const settle=coil(delay),lift=breath(delay),swing=sin(delay*1.04+(left?0:1.1))
    // Shoulder-relative reaches and shaft directions are fitted to
    // the two tip chords at the current 1.3x blade size. Keep the near
    // blade in front of the knees and below the line of sight.
    if(left){
      target.set(1.01+.21*swing,-11.58+.15*lift+.24*settle,6.92+.18*settle)
      desired.set(-.992,.021*swing,-.129+.022*lift)
    }else{
      target.set(-8.76-.17*swing,-7.28-.19*lift,-7.36-.28*settle)
      desired.set(.211,-.192+.028*lift,.958+.022*swing)
    }
    links.solve(socket,target.add(socket),guide)
    if(flex)flex(upperQ,bend,lower,pole,axis)
    else {
      upperQ.setFromUnitVectors(upperAxis,bend)
      elbow.quaternion.setFromUnitVectors(rollAxis,lower.applyQuaternion(inverse.copy(upperQ).invert()))
    }
    shoulder.parent.getWorldQuaternion(world)
    shoulder.quaternion.copy(unturn).multiply(world).invert().multiply(upperQ)
    desired.applyQuaternion(inverse.copy(upperQ).invert())
    desired.applyQuaternion(inverse.copy(elbow.quaternion).invert())
    desired.addScaledVector(rollAxis,-desired.dot(rollAxis)).normalize()
    // Share roll along the collinear twist chain. Unwrap it before
    // splitting, so crossing the angle seam cannot flip the helper bones.
    const principal=Math.atan2(across.crossVectors(shaft,desired).dot(rollAxis),shaft.dot(desired))
    angle=principal+Math.round((angle-principal)/(2*Math.PI))*2*Math.PI
    // Preserve the left elbow hinge while the lowered blade rolls.
    const elbowRoll=left?0:angle*.30
    if(!left)elbow.quaternion.multiply(roll.setFromAxisAngle(rollAxis,elbowRoll))
    twist.quaternion.setFromAxisAngle(rollAxis,(angle-elbowRoll)*.5)
    end.quaternion.copy(twist.quaternion)
  }}
}

function wing(bone,side,s){
  const root=bone(side+'wing_01'),fold=bone(side+'wing_02'),wrist=bone(side+'wing_03')
  const web=['B','C','D'].map(id=>bone(side+'wing_'+id+'_01'))
  const world=quat(),euler=new T.Euler(0,0,0,'YXZ')
  // Keep the tall wrist spurs inside the common frame and fan the
  // leading finger up independently of the lower membrane.
  root.scale.set(.77,.65,.84)
  return (t,gust,chestQ)=>{
    const beat=sin(.86*t+.31*s),flex=sin(t*1.27+.6*s)
    // Lift at the shoulder first, then carry the flex to the wing tips.
    const flare=coil(t-.18)
    world.setFromEuler(euler.set(-.065+.035*beat+.052*flare,
      .14+s*(.475-.058*flare)+.031*flex,s*(.013+.018*beat)+.033))
    root.quaternion.copy(chestQ).invert().multiply(world)
    fold.rotation.x=.067*beat+.064*coil(t-.35)
    wrist.rotation.z=s*(.043*flex-.047*gust+.074*coil(t-.52))
    web.forEach((joint,i)=>{
      const lag=t-.68-i*.1
      joint.rotation.x=.043*sin(lag*1.68+s)+.042*gust-.067*coil(lag)
      joint.rotation.y=s*.052*sin(lag*1.08)
      joint.rotation.z=s*(.174-.064*i+.029*coil(lag))
    })
  }
}

// The teeth share the dark violet body atlas. Lift the enamel albedo
// selectively so its highlights and shadows still follow the room lights.
function enamel(mesh,bone){
  const {skinIndex,skinWeight}=mesh.geometry.attributes
  const upper=mesh.skeleton.bones.indexOf(bone('df_upr_teeth'))
  const lower=mesh.skeleton.bones.indexOf(bone('df_lwr_teeth'))
  let tint
  for(let i=0;i<skinIndex.count;i++){
    let weight=0
    for(let k=0;k<4;k++){
      const joint=skinIndex.getComponent(i,k)
      if(joint===upper||joint===lower)weight+=skinWeight.getComponent(i,k)
    }
    if(!weight)continue
    tint??=new T.BufferAttribute(new Float32Array(skinIndex.count*3).fill(1),3)
    tint.setXYZ(i,1+1.8*weight,1+3.65*weight,1+6.35*weight)
  }
  if(!tint)return
  mesh.geometry.setAttribute('color',tint)
  mesh.material=mesh.material.clone()
  mesh.material.vertexColors=true
}

// The demon face has independent lip, chin and dental drivers under
// hd_anim. Retain the upper canines against the lifted lip and move the
// lower teeth with the jaw. Every offset starts at the bind position.
function snarl(bone){
  const offsets=[]
  function pull(name,x,y,z){
    const joint=bone('df_'+name)
    offsets.push({joint,rest:joint.position.clone(),delta:vec(x,y,z)})
  }
  for(const s of [-1,1]){
    const id=s>0?'L_':'R_'
    const lift=s>0?1.07:.95
    pull(id+'inr_eyebrow',-.075*s,-.38,.085)
    pull(id+'mid_eyebrow',-.053*s,-.19,.04)
    pull(id+'otr_eyebrow',.068*s,.086,-.023)
    pull(id+'nostril',.073*s,.045,.024)
    pull(id+'cheek_02',.075*s,.125,.058)
    pull(id+'cheek_03',.065*s,.115,-.062)
    pull(id+'lip_corner',.186*s,-.11,-.135)
    pull(id+'upr_lip',.074*s,.294*lift,-.055)
    pull(id+'upr_lip_02',.043*s,.234*lift,-.025)
    pull(id+'lwr_lip_01',.07*s,-.293,-.046)
    pull(id+'lwr_lip_02',.038*s,-.355,-.016)
  }
  pull('nose',0,.116,.039)
  pull('M_upr_lip',0,.19,-.014)
  pull('M_lwr_lip',0,-.38,.018)
  pull('upr_teeth',0,.026,.082)
  pull('lwr_teeth',0,-.127,-.021)
  pull('tongue_01',0,-.15,0)
  pull('chin',0,-.195,.108)
  const jaw=bone('df_jaw')
  return t=>{
    const tension=.9+.058*sin(t*1.6-.32)+.041*cos(t*3.2+.42)
    for(const {joint,rest,delta} of offsets)joint.position.copy(rest).addScaledVector(delta,tension)
    jaw.rotation.x=.097*tension
    return tension
  }
}

export function perchHunter(rig,gltf,outcrop,resources){
  const {root,meshes}=rig
  const bone=name=>{
    const b=root.getObjectByName(name.startsWith('bone_')?name:name+'_bind_jnt')
    if(!b)throw Error('暗夜整备缺少关节 '+name)
    return b
  }
  const [left,right]=grips(root,gltf.animations.find(a=>a.name==='Stand 1'),bone)
  for(const mesh of meshes){
    const blade=mesh.name.includes('weapon_')
    mesh.visible=blade||mesh.name.includes('df_')
    if(!mesh.visible)continue
    mesh.scale.setScalar(1)
    const mat=mesh.material
    mat.side=T.DoubleSide
    if(blade){
      const isLeft=mesh.name.includes('weapon_01')
      lightGlaive(mesh,isLeft?left.weapon:right.weapon,isLeft?1:-1)
    }else {
      // Lift the dark violet demon albedo under the cold moonlight.
      mat.color.setRGB(2.26,2.04,2.68)
      mat.emissiveIntensity=1.36
      if(mesh.name.includes('df_main_geo'))enamel(mesh,bone)
    }
  }
  const arms=[arm(bone,'L_',left,meshes),arm(bone,'R_',right,meshes)]
  const wings=[wing(bone,'L_',1),wing(bone,'R_',-1)]
  const wind=hunterWind(outcrop.parent,bone)
  const pelvis=bone('pelvis'),torso=bone('bone_turret'),spine=bone('spine_02')
  const chest=bone('bone_chest'),neck=bone('neck'),head=bone('hd_anim')
  // The forward shoulder and planted front leg are on opposite sides.
  // Place the right foot downstage and keep the higher left foot back.
  const front=leg(bone,pelvis,'R_',vec(-5.43,7.18,3.52),vec(-.82,.21,.95),-.16,0)
  const rear=leg(bone,pelvis,'L_',vec(5.91,8.83,-5.89),vec(.8,.32,.71),.91,.075)
  const expression=snarl(bone)
  const inverse=new T.Matrix4(),chestQ=quat(),unturn=quat()
  const facing=new T.Group()
  facing.rotation.y=-.217
  outcrop.add(facing)
  facing.add(root)
  root.scale.setScalar(.505)
  root.position.set(.25,3.51,-.12)
  const eyes=eyeFire(head,resources),gaze=new T.Euler(0,0,0,'YXZ'),look=quat()
  function update(t,gust){
    const shift=.74*sin(t*.67)+.26*sin(t*.91+.43)
    const brace=coil(t),inhale=breath(t-.10)
    pelvis.position.set(.34*shift-.24*brace,16.18+.25*breath(t)-.56*brace,-1.35+.47*brace+.12*shift)
    pelvis.rotation.set(.03,.23+.032*shift,.08-.037*shift,'YXZ')
    front.plant()
    rear.plant()
    torso.position.copy(pelvis.position)
    const load=coil(t-.12)
    // Turn through the whole spine, dropping the nearer shoulder rather
    // than forcing the low reach through the wrist.
    torso.rotation.set(.46-.021*inhale+.035*load,-.16-.04*shift,-.04+.02*shift,'YXZ')
    spine.rotation.set(.33-.023*inhale+.034*load,-.27,-.12,'YXZ')
    chest.rotation.set(.245-.018*breath(t-.22),-.29+.035*shift,-.20+.016*inhale,'YXZ')
    chestQ.copy(torso.quaternion).multiply(spine.quaternion).multiply(chest.quaternion)
    neck.rotation.set(-.43-.036*load,.23,.21,'YXZ')
    look.setFromEuler(gaze.set(.155+.025*sin(.81*t)-.069*coil(t-.31),
      .07+.085*sin(.55*t)-.054*brace,-.055+.027*inhale,'YXZ'))
    head.quaternion.copy(chestQ).multiply(neck.quaternion).invert().multiply(look)
    for(const beat of wings)beat(t,gust,chestQ)
    wind(t,gust)
    root.getWorldQuaternion(unturn).invert()
    inverse.copy(root.matrixWorld).invert()
    for(const action of arms)action.update(t,inverse,unturn)
    eyes(t,gust,expression(t))
  }
  update(0,1)
  outcrop.updateMatrixWorld(true)
  // Partition by actual hoof weights. With a staggered pose either foot
  // can cross the centreline. Cloth, spurs and calf tips must not set the
  // support height. The legs stay planted throughout the breathing cycle.
  inverse.copy(outcrop.matrixWorld).invert()
  function sole(hoof){
    const points=[]
    for(const mesh of meshes){
      if(!mesh.name.includes('df_main_geo'))continue
      const id=mesh.skeleton.bones.indexOf(hoof)
      const {skinIndex,skinWeight,position}=mesh.geometry.attributes
      for(let i=0;i<position.count;i++){
        for(let slot=0;slot<4;slot++){
          if(skinIndex.getComponent(i,slot)!==id||skinWeight.getComponent(i,slot)<.5)continue
          const p=mesh.getVertexPosition(i,vec()).applyMatrix4(mesh.matrixWorld).applyMatrix4(inverse)
          points.push(p)
          break
        }
      }
    }
    if(!points.length)throw Error('恶魔猎手缺少足部落点 '+hoof.name)
    const floor=Math.min(...points.map(p=>p.y))
    return new T.Box3().setFromPoints(points.filter(p=>p.y<floor+.52))
  }
  return {feet:{front:sole(front.hoof),rear:sole(rear.hoof)},update}
}
