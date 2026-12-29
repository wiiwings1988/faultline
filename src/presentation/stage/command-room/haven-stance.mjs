// PLACEHOLDER_WC3. Hjai has separate torso, pelvis and staff roots. Solve
// the legs in their common bind frame, before turntable and stage scale.
import * as T from 'three'
import {attribute,vec3,vec4} from 'three/tsl'
import {consumeBaseColor,ensureNodeMaterial,getBaseEmissive} from '../../models/tsl-node-material.mjs'

const {degToRad,clamp}=T.MathUtils
const up=new T.Vector3(0,1,0),right=new T.Vector3(1,0,0),forward=new T.Vector3(0,0,1)

function plantedLeg(get,side,angle) {
  const hip=get(side+'_leg_01_bind_jnt')
  const knee=get(side+'_leg_02_bind_jnt')
  const foot=get('bone_leg_'+(side==='L'?'left':'right'))
  const origin=new T.Vector3(),thigh=new T.Vector3(),shin=new T.Vector3()
  const target=new T.Vector3(),axis=new T.Vector3(),bend=new T.Vector3()
  const hipQ=new T.Quaternion(),kneeQ=new T.Quaternion(),footQ=new T.Quaternion()
  const delta=new T.Quaternion()
  let a,b,reach
  function reachFrom(pelvis,shift) {
    origin.copy(hip.position).applyQuaternion(pelvis.quaternion)
    hipQ.multiplyQuaternions(pelvis.quaternion,hip.quaternion)
    kneeQ.multiplyQuaternions(hipQ,knee.quaternion)
    footQ.multiplyQuaternions(kneeQ,foot.quaternion)
    thigh.copy(knee.position).applyQuaternion(hipQ)
    shin.copy(foot.position).applyQuaternion(kneeQ)
    // Move the hip above the planted boot, not the entire leg and boot.
    target.copy(thigh).add(shin).sub(shift)
    a=thigh.length()
    b=shin.length()
    reach=a*a+b*b+2*a*b*Math.cos(degToRad(angle))
    return height()
  }
  function height() {
    return target.y+Math.sqrt(Math.max(0,reach-target.x**2-target.z**2))
  }
  function relocate(pelvis) {
    target.add(origin).sub(axis.copy(hip.position).applyQuaternion(pelvis.quaternion))
    return height()
  }
  function plant(pelvis,rise) {
    target.y-=rise
    const span=target.length()
    axis.copy(target).normalize()
    // Retain the source knee plane and anatomical segment lengths.
    const along=(a*a+span*span-b*b)/(2*span)
    bend.copy(thigh).addScaledVector(axis,-axis.dot(thigh)).normalize()
      .multiplyScalar(Math.sqrt(Math.max(0,a*a-along*along))).addScaledVector(axis,along)
    hipQ.premultiply(delta.setFromUnitVectors(thigh.normalize(),axis.copy(bend).normalize()))
    kneeQ.premultiply(delta.setFromUnitVectors(shin.normalize(),axis.subVectors(target,bend).normalize()))
    hip.quaternion.copy(pelvis.quaternion).invert().multiply(hipQ)
    knee.quaternion.copy(hipQ).invert().multiply(kneeQ)
    foot.quaternion.copy(kneeQ).invert().multiply(footQ)
  }
  return {origin,reachFrom,relocate,plant}
}

// Hjai's eyes, skin and armour share main_geo. Warm the neckline's
// albedo only, keeping the icy catchlight on the moving eye spheres.
function portraitDetails(rig){
  const face=rig.meshes.find(n=>n.name.includes('main_geo')&&
    n.skeleton?.bones.some(b=>b.name==='L_eye_bind_jnt'))
  if(!face)return
  const {geometry,skeleton}=face
  const {position,skinIndex,skinWeight,uv}=geometry.attributes
  const mask=new Float32Array(position.count),p=new T.Vector3()
  const flush=new Float32Array(position.count)
  const eyes=new Set(skeleton.bones.flatMap((bone,i)=>/^[LR]_eye_bind_jnt$/.test(bone.name)?[i]:[]))
  for(let i=0;i<position.count;i++){
    // A soft ellipse within the torso UV island follows the skinned
    // surface. The plate, trim and collar use different parts of the atlas.
    const u=(uv.getX(i)-.636)/.132,v=(uv.getY(i)-.89)/.056
    const height=position.getY(i)/.375
    if(height>74&&height<85&&position.getZ(i)>0){
      flush[i]=1-T.MathUtils.smoothstep(u*u+v*v,0,1)
    }
    for(let k=0;k<4;k++){
      const joint=skinIndex.getComponent(i,k)
      if(!eyes.has(joint)||skinWeight.getComponent(i,k)<.95)continue
      p.fromBufferAttribute(position,i).applyMatrix4(skeleton.boneInverses[joint]).normalize()
      mask[i]=T.MathUtils.smoothstep(p.z,.75,.97)*(.46+.54*T.MathUtils.smoothstep(p.y,-.1,.34))
    }
  }
  geometry.setAttribute('irisLight',new T.BufferAttribute(mask,1))
  geometry.setAttribute('necklineFlush',new T.BufferAttribute(flush,1))
  const original=face.material
  const m=face.material=ensureNodeMaterial(original)
  const tint=vec3(1).add(vec3(.135,-.18,-.055).mul(attribute('necklineFlush','float')))
  m.colorNode=consumeBaseColor(m).mul(vec4(tint,1))
  m.emissiveNode=getBaseEmissive(m).add(vec3(.025,.33,.66).mul(attribute('irisLight','float')))
  if(original!==m) original.dispose()
}

export function commandingStance(get,rig) {
  portraitDetails(rig)
  const pelvis=get('pelvis_bind_jnt'),torso=get('bone_turret')
  const spine=get('spine_02_bind_jnt'),chest=get('bone_chest')
  const staffArm=get('R_upr_arm_bind_jnt')
  const socket=new T.Vector3(),socketQ=new T.Quaternion(),shift=new T.Vector3()
  const left=plantedLeg(get,'L',11),rightLeg=plantedLeg(get,'R',6)
  const neck=get('neck_bind_jnt'),head=get('hd_anim_bind_jnt')
  const face=['L','R'].map(side=>({
    eye:get(side+'_eye_bind_jnt'),lid:get(side+'_upr_eyelid_bind_jnt'),lower:get(side+'_lwr_eyelid_bind_jnt'),
    brow:get(side+'_inr_eyebrow_bind_jnt'),arch:get(side+'_otr_eyebrow_bind_jnt'),
    corner:get(side+'_lip_corner_bind_jnt'),
  }))
  const rotation=new T.Quaternion(),axis=new T.Vector3(),view=new T.Vector3()
  return (t,glance)=>{
    // Preserve the staff-side upper-arm socket under its pauldron. The grip
    // and the independently animated weapon root keep their source alignment.
    staffArm.getWorldPosition(socket)
    staffArm.getWorldQuaternion(socketQ)
    const breath=Math.sin(t*.93)
    shift.set(-.62,0,1.72+.07*breath)
    const dl=left.reachFrom(pelvis,shift),dr=rightLeg.reachFrom(pelvis,shift)
    // Balance over the straighter supporting knee. The small pelvic roll
    // takes up the remaining difference instead of lifting either heel.
    const roll=clamp((dl-dr)/(left.origin.x-rightLeg.origin.x),-.07,.07)
    pelvis.quaternion.premultiply(rotation.setFromAxisAngle(forward,roll))
    const rise=Math.min(left.relocate(pelvis),rightLeg.relocate(pelvis))
    shift.y=rise
    pelvis.position.add(shift)
    torso.position.add(shift)
    left.plant(pelvis,rise)
    rightLeg.plant(pelvis,rise)

    // Counterbalance the forward hip with a gradual extension through the
    // lumbar and thoracic joints. Positive rig Z points towards the viewer.
    torso.quaternion.premultiply(rotation.setFromAxisAngle(right,degToRad(-5.4)))
      .premultiply(rotation.setFromAxisAngle(forward,degToRad(-3.8)))
    spine.quaternion.multiply(rotation.setFromAxisAngle(right,degToRad(-3.8)))
    chest.quaternion.multiply(rotation.setFromAxisAngle(right,degToRad(-2.4-.5*breath)))
    staffArm.position.copy(staffArm.parent.worldToLocal(socket))
    staffArm.quaternion.copy(staffArm.parent.getWorldQuaternion(rotation).invert()).multiply(socketQ)

    // Measure the actual gaze axis, so even the downward beat of the
    // cinematic take keeps a high chin. Only the eyes glance down at magic.
    neck.quaternion.multiply(rotation.setFromAxisAngle(up,degToRad(-5+glance*6)))
      .multiply(rotation.setFromAxisAngle(forward,degToRad(-3.2)))
    head.getWorldQuaternion(rotation)
    view.copy(forward).applyQuaternion(rotation)
    const elevation=degToRad(18.8+breath-.9*glance)
    axis.crossVectors(view,up).normalize()
    neck.parent.getWorldQuaternion(rotation).invert()
    axis.applyQuaternion(rotation)
    neck.quaternion.premultiply(rotation.setFromAxisAngle(axis,elevation-Math.asin(clamp(view.y,-1,1))))
    for(const [i,{eye,lid,lower,brow,arch,corner}] of face.entries()){
      eye.quaternion.multiply(rotation.setFromAxisAngle(up,degToRad(5+9*glance)))
        .multiply(rotation.setFromAxisAngle(right,elevation+degToRad(5.7+3*glance)))
      lid.quaternion.multiply(rotation.setFromAxisAngle(right,degToRad(i===0?8:10)))
      lower.quaternion.multiply(rotation.setFromAxisAngle(right,degToRad(-1.5)))
      brow.position.y-=i===0 ? .07:.124
      arch.position.y+=i===0 ? .147:.018
      corner.position.y+=i===0 ? .088+.028*glance:-.017
      if(i===0)corner.position.x+=.048
    }
  }
}
