// PLACEHOLDER_WC3. Private Ogrh cinematic skeleton, in its original rig units.
// Positive Z faces the camera. The chief's right hand is on the viewer's left.
import * as T from 'three'
import {dressChief} from './warsong-wind.mjs'
import {attribute,dot,mix,smoothstep,vec3,vec4} from 'three/tsl'
import {shapeTeeth,openJaw} from './warsong-face.mjs'
import {consumeBaseColor,ensureNodeMaterial} from '../../models/tsl-node-material.mjs'

const v=(...a)=>new T.Vector3(...a)
const q=(...a)=>new T.Quaternion(...a).normalize()
const {sin,cos}=Math
const facing=.11
const worldQ=joint=>joint.getWorldQuaternion(q())

// Author the upper arm and wrist in the same space. Keep elbow flexion
// at the hinge and split pronation across the two collinear twist joints.
function arm(bone,side,upper,forearm,wrist){
  const shoulder=bone(side+'_upr_arm'),elbow=bone(side+'_lwr_arm')
  const first=bone(side+'_lwr_arm_twist_01'),second=bone(side+'_lwr_arm_twist_02')
  const hand=bone(side==='R'?'bone_hand_right':'bone_hand_left')
  if(side==='R'){
    // Extend along the original shoulder-to-wrist line using the actual
    // bone offsets. The bind axes differ, so a zero Euler elbow is bent.
    const a=elbow.position.clone().applyQuaternion(upper)
    const b=first.position.clone().add(second.position).applyQuaternion(forearm)
    const reach=a.clone().add(b).normalize()
    const grip=forearm.clone().multiply(wrist)
    upper.premultiply(q().setFromUnitVectors(a.normalize(),reach))
    forearm.premultiply(q().setFromUnitVectors(b.normalize(),reach))
    wrist.copy(forearm).invert().multiply(grip)
  }
  const turn=upper.clone().invert().multiply(forearm)
  const axis=first.position.clone().normalize()
  const spin=axis.multiplyScalar(axis.dot(v(turn.x,turn.y,turn.z)))
  const twist=q(spin.x,spin.y,spin.z,turn.w)
  const part=q().slerp(twist,.39)
  shoulder.quaternion.copy(worldQ(shoulder.parent).invert()).multiply(upper)
  elbow.quaternion.copy(turn).multiply(part.clone().invert()).multiply(part.clone().invert())
  first.quaternion.copy(part)
  second.quaternion.copy(part)
  hand.quaternion.premultiply(wrist)
}

// Push the armoured shoulder toward the lens and lift the flag side.
// Spread the turn across the spine and counterturn the neck to keep the
// gaze nearly frontal. Each offset is relative to the cinematic key.
function commandStance(bone){
  const turn=(name,x,y,z)=>{
    const offset=q().setFromEuler(new T.Euler(x,y,z,'YXZ'))
    bone(name).quaternion.premultiply(offset)
  }
  turn('bone_turret',-.038,.078,-.026)
  turn('spine_02',-.06,.09,-.034)
  turn('bone_chest',-.101,.14,.047)
  turn('R_shoulder',-.08,.65,.045)
  // Raise the forward lip over the extended deltoid. The whole shell,
  // trim and fur move together in the clavicle frame.
  turn('R_pauldron',-.38553,-.317275,-.322732)
  bone('R_pauldron').position.add(v(-2.72,.5,-.76))
  turn('L_shoulder',0,-.075,.29)
  bone('L_shoulder').quaternion.premultiply(q().setFromAxisAngle(v(0,0,1),T.MathUtils.degToRad(-13)))
  // Retract the neck and lift the chin without lifting the shoulders.
  turn('neck',-.14,-.148,.018)
  turn('hd_anim',-.167,-.121,.078)
}

// Pose the weapon by its two visible directions. The socket, edge and
// fingers all use the same leather-wrap centreline, oblique in this GLB.
function gripAxe(bone,hand,axe){
  const wrist=worldQ(hand)
  const haft=v(-.21,.17,1).normalize()
  const before=haft.clone().applyQuaternion(axe.quaternion)
  const palm=axe.position.clone()
  const towardCamera=v(-.18,-.038,.965).normalize().applyAxisAngle(v(0,1,0),-facing)
  const aim=q().setFromUnitVectors(haft,towardCamera)
  const edge=v(-13.2,-5.04,19.29).projectOnPlane(haft).normalize().applyQuaternion(aim)
  const down=v(0,-1,0).projectOnPlane(towardCamera).normalize()
  const roll=Math.atan2(towardCamera.dot(v().crossVectors(edge,down)),edge.dot(down))
  const bevel=q().setFromAxisAngle(towardCamera,roll+T.MathUtils.degToRad(9))
  axe.quaternion.copy(wrist.invert()).multiply(bevel).multiply(aim)
  // Register the palm against the centre of the leather wrap in
  // weapon bind space. The shaft curves just before the blade collar.
  const contact=v(-1.327026,.867036,5.635751)
  axe.position.copy(palm).sub(contact.multiply(axe.scale).applyQuaternion(axe.quaternion))

  // Keep the native four-finger curl. Aim the knuckles around the
  // common contact, then close the thumb against the index finger.
  const axis=haft.clone().applyQuaternion(axe.quaternion)
  const settle=q().slerp(q().setFromUnitVectors(before,axis),.74)
  for(const digit of ['ind_finger','mid_finger','rng_finger','pnk_finger','tmb']){
    const joint=bone('R_'+digit+'_01')
    joint.position.sub(palm).applyQuaternion(settle).add(palm)
    joint.quaternion.premultiply(settle)
  }
  const curl=[-7,-8,-4]
  for(let i=0;i<curl.length;i++){
    const joint=bone('R_tmb_0'+(i+1))
    joint.quaternion.premultiply(q().setFromAxisAngle(axis,T.MathUtils.degToRad(curl[i])))
    axis.applyQuaternion(joint.quaternion.clone().invert())
  }
}

function alignBracer(bone){
  // The upper cuff has a separate pivot from the plates on the fist.
  // Move it along the forearm so its inner lip clears the pauldron.
  const cuff=bone('R_armpad')
  const axis=bone('R_lwr_arm_twist_01').position.clone().normalize()
  const turn=q().setFromAxisAngle(axis,T.MathUtils.degToRad(-78))
  cuff.position.applyQuaternion(turn).multiplyScalar(1.01).addScaledVector(axis,1.42)
  cuff.quaternion.premultiply(turn)
  cuff.scale.multiplyScalar(.932)
}

function weapons(bone){
  const right=bone('bone_hand_right'),left=bone('bone_hand_left'),axe=bone('weapon')
  // Preserve the closed fingers and the palm socket of the native key.
  right.attach(axe)
  left.traverse(joint=>{
    if(joint!==left&&!/^L_(tmb|\w+_finger)_/.test(joint.name))return
    const other=joint===left?right:bone(joint.name.replace(/^L_/,'R_'))
    const {x,y,z,w}=other.quaternion
    joint.quaternion.set(x,-y,-z,w)
  })
  // Keep the flag at the original mirrored grip.
  const grip=axe.position.clone()
  grip.x*=-1

  // Room-space arm keys fitted to the frontal and three-quarter views.
  // The left hand grips the upright standard at chest height.
  commandStance(bone)
  // Distribute the roll through the upper arm and forearm. Keep
  // the wrist close to its neutral rotation and the elbow extended.
  arm(bone,'R',q(-.59370513,.01597138,.07768519,.80076473),
    q(-.35414762,.12969485,.03237246,.92558669),q(-.0392086,-.0549097,.08552462,.99404887))
  arm(bone,'L',q(-.330569,-.086449,.082903,.936150),
    q(-.717089,-.109144,-.090982,.682344),q(-.083790,-.080250,-.042416,.992341))
  alignBracer(bone)
  gripAxe(bone,right,axe)
  return out=>left.localToWorld(out.copy(grip))
}

function step(bone,side,target,guide){
  const top=bone(side+'_leg_01'),knee=bone(side+'_leg_02')
  const foot=bone(side==='R'?'bone_leg_right':'bone_leg_left')
  const rotation=worldQ(foot)
  const axis=target.clone().sub(top.getWorldPosition(v()))
  const a=knee.position.length(),b=foot.position.length()
  const d=T.MathUtils.clamp(axis.length(),Math.abs(a-b)+.01,a+b-.01)
  const run=(a*a-b*b+d*d)/(2*d)
  axis.normalize()
  const bend=guide.addScaledVector(axis,-guide.dot(axis)).normalize()
  const thigh=axis.clone().multiplyScalar(run).addScaledVector(bend,Math.sqrt(a*a-run*run))
  const shin=axis.multiplyScalar(d).sub(thigh)
  const high=q().setFromUnitVectors(knee.position.clone().normalize(),thigh.normalize())
  const low=q().setFromUnitVectors(foot.position.clone().normalize(),shin.normalize())
  top.quaternion.copy(worldQ(top.parent).invert()).multiply(high)
  knee.quaternion.copy(high.invert()).multiply(low)
  foot.quaternion.copy(low.invert()).multiply(rotation)
  return foot
}

// Measure the skinned soles once. Foot joints sit above and behind
// the toes, and the left foot is turned out further than the right.
function contact(meshes,ankle){
  const box=new T.Box3(),p=v()
  for(const mesh of meshes){
    if(!mesh.isSkinnedMesh||!mesh.visible)continue
    const bones=new Set()
    ankle.traverse(n=>{if(n.isBone)bones.add(mesh.skeleton.bones.indexOf(n))})
    const {position,skinWeight,skinIndex}=mesh.geometry.attributes
    for(let i=0;i<position.count;i++){
      for(let k=0;k<4;k++){
        if(skinWeight.getComponent(i,k)<.25||!bones.has(skinIndex.getComponent(i,k)))continue
        box.expandByPoint(mesh.getVertexPosition(i,p).applyMatrix4(mesh.matrixWorld))
        break
      }
    }
  }
  const center=box.getCenter(v())
  return center.setY(box.min.y)
}

// The sunset would push the yellow-green albedo toward brown. Keep
// the cooler olive tones local to the skin, off the tusks and leather.
function skin(mesh){
  const source=mesh.material
  const m=mesh.material=ensureNodeMaterial(source)
  const base=consumeBaseColor(m)
  const olive=smoothstep(.009,.067,base.g.sub(base.r.mul(.88)))
    .mul(smoothstep(.016,.091,base.g.sub(base.b)))
  const tint=vec3(1).add(vec3(-.29,-.055,.21).mul(olive))
  const albedo=base.rgb.mul(tint)
  if(shapeTeeth(mesh)){
    const value=dot(base.rgb,vec3(.36,.53,.11))
    const ivory=vec3(1,.87,.69).mul(value.mul(1.26).add(.066))
    m.colorNode=vec4(mix(albedo,ivory,attribute('enamel','float')),base.a)
  }else m.colorNode=vec4(albedo,base.a)
  if(source!==m)source.dispose()
}

function expression(bone){
  for(const side of ['L_','R_']){
    bone(side+'inr_eyebrow').position.y-=.155
    bone(side+'mid_eyebrow').position.y+=side==='R_' ? .026:-.07
    if(side==='R_')bone(side+'otr_eyebrow').position.y+=.104
    bone(side+'upr_eyelid').rotation.x+=.12
    bone(side+'eye').rotateX(.286)
    bone(side+'upr_lip').position.y+=side==='R_' ? .25:.19
    bone(side+'lip_corner').position.x+=side==='R_' ? -.1:.1
    bone(side+'cheek_02').position.y+=.1
  }
  bone('M_upr_lip').position.y+=.195
  openJaw(bone)
}

function idle(bone,windMotion){
  // All rotations are relative to a saved key. No drift when leaving a
  // race and coming back.
  function joint(name){
    const node=bone(name),base=node.quaternion.clone(),euler=new T.Euler()
    return (x,y,z)=>node.quaternion.setFromEuler(euler.set(x,y,z,'YXZ')).multiply(base)
  }
  const chest=joint('bone_chest'),head=joint('hd_anim'),neck=joint('neck')
  const pendant=joint('necklace'),ring=joint('nose_ring')
  const leadingArm=joint('R_upr_arm')
  return (t,wind)=>{
    const inhale=sin(1.74*t+.32*sin(.81*t))
    const survey=Math.pow(.5+.5*sin(t*.76-.85),5)
    chest(-.019*inhale-.012*survey,.021*sin(.97*t),.009*inhale)
    // Sway the entire extended arm from the shoulder, keeping the elbow straight.
    leadingArm(.013*sin(1.74*t-.46),-.012*survey,-.008*inhale)
    neck(.014*inhale-.022*survey,-.068*survey,0)
    head(-.022*survey+.018*cos(1.74*t),-.053+.06*sin(.74*t),.018*survey)
    ring(.067*sin(2.6*t),0,-.041*wind)
    pendant(.028*sin(1.74*t-.67),0,-.039*wind)
    windMotion(t)
  }
}

export function poseChief(rig){
  const {root,meshes}=rig
  rig.pose(0)
  root.updateMatrixWorld(true)
  const bone=id=>root.getObjectByName(id)??root.getObjectByName(id+'_bind_jnt')
  for(const mesh of meshes){
    // The hand-held field standard replaces the original back pennant.
    if(mesh.name.includes('flag_geo'))mesh.visible=false
    const m=mesh.material
    if(mesh.name.includes('weapon_geo')){
      m.color.setHex(0xd2e2ff)
      m.roughness=.97
      m.metalness=.87
    }else if(mesh.name.includes('main_geo')){
      m.color.setHex(0xd6cdd9)
      skin(mesh)
    }else if(mesh.name.includes('armor_geo'))m.color.setHex(0xb7b7bd)
    else if(mesh.name.includes('claw_geo'))m.color.setHex(0xc5d4ee)
    else if(mesh.name.includes('hair_geo'))m.color.setHex(0xece8e5)
  }
  const grip=weapons(bone)
  // Advance the boot with the higher step so the shin stays under the
  // knee. Ground construction below uses the resulting skinned sole.
  const high=step(bone,'R',v(-9.1,14.45,9.16),v(-.52,.1,1))
  const low=step(bone,'L',v(8.91,4.67,-5.18),v(.46,.13,1))
  expression(bone)
  root.scale.setScalar(.49)
  root.rotation.y=facing
  root.position.x=1.18
  root.updateMatrixWorld(true)
  const feet=[contact(meshes,low),contact(meshes,high)]
  const offset=.58-feet[0].y
  root.position.y=offset
  for(const p of feet)p.y+=offset
  return {feet,grip,update:idle(bone,dressChief(rig,bone))}
}
