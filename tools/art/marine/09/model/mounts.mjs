import {Euler,Quaternion,Vector3,MathUtils} from 'three'
const vec=(...args)=>new Vector3(...args)
const world=b=>b.getWorldPosition(vec())
const rotation=b=>b.getWorldQuaternion(new Quaternion())
const pose=(x,y,z)=>new Quaternion().setFromEuler(new Euler(x,y,z,'YXZ'))

// Shell pivots are exported as local transforms on the parent arm. Both the
// authored keys and the optional reference driver solve the same bearings.
function place(child,frame,point,attitude){
  const parent=child.parent
  child.position.copy(parent.worldToLocal(frame.localToWorld(point)))
  child.quaternion.copy(rotation(parent).invert().multiply(rotation(frame)).multiply(attitude))
}

export function setMantle(b,s,rise=0,swing=0){
  const chest=b.BoneSpine02,sign=s==='R'?-1:1
  const arm=chest.worldToLocal(world(b['BoneArm'+s]))
  // Allow limited travel within the saddle when the collarbone advances.
  const seat=vec(sign*.635,.846+rise,(s==='R'?.055:.085)-swing*sign*.019)
  seat.y+=MathUtils.clamp((arm.y-.67)*.18,-.033,.024)
  seat.z+=MathUtils.clamp((arm.z-.16)*.25,-.055,.07)
  place(b['Shoulder_'+s],chest,seat,pose(-.027+.041*swing,.047*sign,.046*sign))
}

export function setGuard(b,release=0){
  const chest=b.BoneSpine02
  const pivot=world(b.BoneForeArmL).lerp(world(b.BoneHandL),.39)
  const seat=chest.worldToLocal(pivot)
  // The shield clamp is below its centre. Keep the long edge upright on
  // the outside of the forearm rather than inheriting wrist pronation.
  const travel=MathUtils.clamp((seat.z-.56)*.25,-.09,.09)
  const yaw=1.33+travel
  const q=pose(-.115,yaw,-.082)
  const offset=vec(0,.298,.254).applyQuaternion(q)
  seat.add(offset)
  if(release){
    // The arm is free after impact. Let the plate roll out to the side
    // with the arm, moderated by the bearing as it meets the deck.
    const forearm=rotation(chest).invert().multiply(rotation(b.BoneForeArmL))
    q.slerp(forearm.multiply(pose(-.26,1.14,-.28)),.29*release)
  }
  place(b.Shield_L,chest,seat,q)
}
