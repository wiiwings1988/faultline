import {MathUtils,Quaternion,Vector3} from 'three'

const {clamp,smoothstep}=MathUtils
const along=q=>new Vector3(0,-1,0).applyQuaternion(q)
const outward=q=>new Vector3(1,0,0).applyQuaternion(q)

// In the S01 bind pose the shield is upright, not parallel to the cuff.
// Transport its long axis with the cuff and find the closest point of the
// 328 x 836 mm plate to the bell. No hand or weapon rotation enters here.
function clearShield(seat,swing,elbow,forearm,rest,lengthScale){
  const normal=outward(forearm)
  const vertical=new Vector3(0,-1,.105).projectOnPlane(outward(rest)).normalize()
    .applyQuaternion(rest.clone().invert()).applyQuaternion(forearm)
  const across=normal.clone().cross(vertical)
  const delta=elbow.clone().addScaledVector(along(forearm),.236*lengthScale)
    .addScaledVector(normal,.262).addScaledVector(vertical,-.072*lengthScale).sub(seat)
  delta.addScaledVector(vertical,-clamp(delta.dot(vertical),-.418*lengthScale,.418*lengthScale))
  delta.addScaledVector(across,-clamp(delta.dot(across),-.164,.164))
  // When the support elbow folds the top back, retract the skirt just
  // behind its corner. Preserve the inboard clearance against the visor.
  delta.applyQuaternion(swing.clone().invert())
  const width=.374
  const front=.505*Math.sqrt(Math.max(0,1-(delta.x/width)**2))
  const overlap=(1-smoothstep(Math.abs(delta.y),.249,.385))*smoothstep(delta.z,.02,.19)
  const retreat=overlap*clamp(front-delta.z,0,.189)
  seat.add(new Vector3(0,0,-retreat).applyQuaternion(swing))
}

// Pure S01 fitting. Both views use BoneSpine02 > BoneShoulder > BoneArm
// > Shoulder_. Work in chest space, then return the upper-arm-local pose.
// orientation contains the *model-space* rotations of the assembled bind.
export function pauldron11(bones,side,orientation,shielded=true,width=1){
  const sign=side==='L'?1:-1
  const upper=bones['BoneShoulder'+side].quaternion.clone()
    .multiply(bones['BoneArm'+side].quaternion)
  const forearm=upper.clone().multiply(bones['BoneForeArm'+side].quaternion)
  const rest=along(orientation['BoneArm'+side]),arm=along(upper)
  const lift=smoothstep(arm.y-rest.y,0,.72)
  const flare=smoothstep(sign*(arm.x-rest.x),0,.62)
  const advance=smoothstep(arm.z-rest.z,0,.32)

  // Follow elbow swing, but leave axial spin inside the bearing. Limit the
  // arc when an unbraced arm falls behind the back or crosses the chest.
  const turn=new Quaternion().setFromUnitVectors(rest,arm)
  const angle=2*Math.acos(clamp(turn.w,0,1))
  const follow=Math.min(.60+.25*lift+.08*flare,.94/Math.max(angle,.001))
  const swing=new Quaternion().slerp(turn,follow)
  const seat=new Vector3(sign*(.043*flare+.021*lift),.055*lift+.028*flare,
                         .046*advance+.019*lift)

  const elbow=arm.multiplyScalar(bones['BoneForeArm'+side].position.length())
  const lengthScale=bones['BoneHand'+side].position.length()/.536
  const inverse=swing.clone().invert()
  const anchor=bones['BoneArm'+side].position.clone()
    .applyQuaternion(bones['BoneShoulder'+side].quaternion)
    .add(bones['BoneShoulder'+side].position)
  // Two overlapping sections of the helmet. Move the shoulder bearing
  // radially away from the pressure shell, without displacing the hand.
  for(const [z,r] of [[.036,.281],[.225,.205]]){
    const head=new Vector3(0,0,z).applyQuaternion(bones.BoneHead.quaternion)
      .add(bones.BoneHead.position).sub(anchor).sub(seat).applyQuaternion(inverse)
    const k=Math.pow((head.x/(.373*width+r*(1+width)/2))**4+(head.z/(.458+r))**4,.25)
    if(k>=1||k<1e-5)continue
    const travel=clamp((1-k)*.72,0,.168)*(1-smoothstep(Math.abs(head.y),.33,.62))
    head.y=0
    seat.addScaledVector(head.normalize().applyQuaternion(swing),-travel)
  }

  if(shielded&&side==='L')clearShield(seat,swing,elbow,forearm,orientation.BoneForeArmL,lengthScale)

  // Project each flared sleeve ring on the actual tilted skirt normal.
  // Raise the bearing along that normal rather than the world vertical.
  const sleeve=elbow.clone().sub(seat).applyQuaternion(inverse)
  const axis=along(forearm).applyQuaternion(inverse)
  const radial=Math.hypot(axis.x,axis.z)
  let rise=0
  for(const [t,r] of [[0,.129],[.043,.17],[.102,.193],[.195,.173],[.34,.148],[.46,.145]]){
    const point=sleeve.clone().addScaledVector(axis,t*lengthScale)
    const cover=(1-smoothstep(Math.abs(point.x),.315,.486))*
                (1-smoothstep(Math.abs(point.z),.45,.605))
    rise=Math.max(rise,cover*(point.y+radial*r+.313))
  }
  seat.add(new Vector3(0,Math.min(rise,.174),0).applyQuaternion(swing))

  const parentInverse=upper.invert()
  return {position:seat.applyQuaternion(parentInverse),quaternion:parentInverse.multiply(swing)}
}
