// PLACEHOLDER_WC3. Layer the left-hand gesture and coastal wind over Hjai's
// own cinematic breathing, planted feet and grip. Values are in rig space.
import * as T from 'three'
import {commandingStance} from './haven-stance.mjs'
import {windblownCloth} from './haven-cloth.mjs'

const {sin,cos}=Math
const {smoothstep,degToRad}=T.MathUtils
const Y=new T.Vector3(0,1,0),Z=new T.Vector3(0,0,1)
const direction=(x,y,z)=>new T.Vector3(x,y,z).normalize()

// The same vector drives all three silhouettes. A negative world X is
// screen-left; the wind stays in the harbour when the turntable moves.
export function seaWind(t) {
  const gust=(.5+.5*sin(t*.92+.34*sin(t*.45)))**3
  return {x:-(.68+.91*gust+.12*sin(t*2.01)),z:.17+.12*gust+.064*cos(t*1.4)}
}

function frame(forward,across) {
  const z=forward.normalize()
  const y=new T.Vector3().crossVectors(z,across).normalize()
  const x=new T.Vector3().crossVectors(y,z)
  return new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(x,y,z))
}

function castingArm(get){
  const upper=get('L_upr_arm_bind_jnt'),elbow=get('L_lwr_arm_bind_jnt')
  const twist1=get('L_lwr_arm_twist_01_bind_jnt'),twist2=get('L_lwr_arm_twist_02_bind_jnt')
  const hand=get('bone_hand_left')
  const first=get('L_ind_finger_01_bind_jnt'),little=get('L_pnk_finger_01_bind_jnt')
  const forward=get('L_mid_finger_01_bind_jnt').position.clone().normalize()
  const across=first.position.clone().sub(little.position)
  const hinge=across.clone().addScaledVector(forward,-forward.dot(across)).normalize().negate()
  const fromPalm=frame(forward,across).invert()
  const upperAxis=elbow.position.clone().normalize(), lowerAxis=twist1.position.clone().normalize()
  const digits=['ind','mid','rng','pnk'].map(f=>[1,2,3].map(i=>get('L_'+f+'_finger_0'+i+'_bind_jnt')))
  const thumb=get('L_tmb_01_bind_jnt')
  const shoulder=new T.Quaternion(), upperQ=new T.Quaternion(), lowerQ=new T.Quaternion()
  const pivotQ=new T.Quaternion(),roll=new T.Quaternion(),offset=new T.Quaternion()
  const v=new T.Vector3(),rel=new T.Quaternion()
  return (root,t,lift,unfurl)=>{
    // Aim the two segments independently without scaling or translating joints.
    root.getWorldQuaternion(pivotQ)
    upper.parent.getWorldQuaternion(shoulder)
    upperQ.setFromUnitVectors(upperAxis,direction(9+2*lift,-12+3*lift,3.3+sin(t*.95)))
    lowerQ.setFromUnitVectors(lowerAxis,direction(.55+.1*lift,.12+.52*lift,.79-.18*lift))
    upper.quaternion.copy(shoulder).invert().multiply(pivotQ).multiply(upperQ)
    elbow.quaternion.copy(upperQ).invert().multiply(lowerQ)
    const target=frame(direction(.64+.1*lift,.1+.09*unfurl,.76),direction(.76,.08,-.64)).multiply(fromPalm)
    rel.copy(lowerQ).invert().multiply(target)
    // Distribute supination over the two forearm twist joints. The knuckles
    // turn with the wrist instead of winding the sleeve around a single joint.
    const d=v.set(rel.x,rel.y,rel.z).dot(lowerAxis)
    v.copy(lowerAxis).multiplyScalar(d)
    roll.set(v.x,v.y,v.z,rel.w).normalize()
    offset.identity().slerp(roll,.39)
    twist1.quaternion.copy(offset)
    twist2.quaternion.copy(offset)
    hand.quaternion.copy(offset).multiply(offset).invert().multiply(rel)
    for (let i=0;i<digits.length;i++) {
      const curl=degToRad(16+4*i-11*unfurl+1.5*sin(t*1.63+i))
      const fingers=digits[i]
      fingers[0].quaternion.setFromAxisAngle(hinge,curl*.48)
        .multiply(offset.setFromAxisAngle(Y,degToRad((1.5-i)*(4+unfurl*3))))
      fingers[1].quaternion.setFromAxisAngle(hinge,curl*.86)
      fingers[2].quaternion.setFromAxisAngle(hinge,curl*.45)
    }
    thumb.quaternion.setFromAxisAngle(Z,degToRad(-16-5*unfurl))
  }
}

export function createMageMotion(scene,rig){
  const overlays=new Map()
  function get(name){
    const bone=rig.root.getObjectByName(name)
    if(!bone)throw Error('联盟整备缺少角色关节 '+name)
    overlays.set(bone,{position:bone.position.clone(),rotation:bone.quaternion.clone()})
    return bone
  }
  const poseArm=castingArm(get)
  const stance=commandingStance(get,rig)
  const cloth=windblownCloth(scene,rig,get,seaWind)
  let sampled=false
  return {
    // The mixer skips unchanged tracks. Strip last frame's offsets before
    // sampling, including at a loop boundary or after leaving this faction.
    restore(){
      if (!sampled) return
      for(const [bone,base] of overlays){
        bone.position.copy(base.position)
        bone.quaternion.copy(base.rotation)
      }
    },
    update(t) {
      for(const [bone,base] of overlays){
        base.position.copy(bone.position)
        base.rotation.copy(bone.quaternion)
      }
      sampled=true
      const phase=t%11.8
      const lift=1-smoothstep(phase,3.15,5.94)+smoothstep(phase,7.12,10.42)
      const look=smoothstep(phase,4.55,6.68)-smoothstep(phase,8.23,10.42)
      const open=1-smoothstep(phase,3.72,6.42)+smoothstep(phase,6.82,9.8)
      stance(t,look)
      poseArm(rig.root,t,lift,open)
      cloth(t)
      return {lift,open}
    },
  }
}
