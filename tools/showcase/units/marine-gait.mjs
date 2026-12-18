import * as T from 'three'
import {referenceClips} from './reference-motion.mjs'

// PLACEHOLDER_SC2. An in-memory fitting exercise for the local motion desk.
// Use spatial landmarks, never apply the source rig's local Euler channels
// to differently oriented A3 bones. Nothing here is exported to the match.
const duration=referenceClips[1].duration
const sides=['R','L']
const upper=.45,lower=.385
const gain=(upper+lower)/.4161
const pitch=(x,y=0,z=0)=>new T.Quaternion().setFromEuler(new T.Euler(x,y,z,'YXZ'))
const inverse=q=>q.clone().invert()
const limit=T.MathUtils.clamp

function readPose(source,t){
  source.sample('Walk',t)
  const root=source.root
  root.updateMatrixWorld(true)
  const point=id=>root.worldToLocal(root.getObjectByName(id).getWorldPosition(new T.Vector3()))
  const rotation=id=>root.getObjectByName(id).getWorldQuaternion(new T.Quaternion())
  const hips=sides.map(s=>point('BoneLeg'+s))
  return {
    center:hips[0].clone().lerp(hips[1],.5),axis:hips[1].sub(hips[0]),
    chest:rotation('BoneSpine02'),head:rotation('BoneHead'),
    feet:sides.map(s=>({point:point('BoneFoot'+s),rotation:rotation('BoneFoot'+s)}))
  }
}

function neutral(frames,key){
  const mean=frames[0][key].clone()
  frames.forEach((frame,i)=>mean.slerp(frame[key],1/(i+1)))
  return mean.invert()
}

function fitAnkle(foot,plant,side){
  // Measure boot pitch relative to the flat contact pose on that same leg.
  const delta=foot.rotation.clone().multiply(plant)
  const angle=2*Math.atan2(delta.x,delta.w)
  const roll=limit(Math.atan2(Math.sin(angle),Math.cos(angle))*.72,-.48,1.06)
  const p=foot.point
  const sole=.205*Math.cos(roll)+(roll>0 ? .345 : -.212)*Math.sin(roll)
  const ankle=new T.Vector3(side*.27+(p.x-side*.075)*gain,
    Math.max(sole,.205+gain*(p.y-.09)),gain*p.z)
  return {ankle,rotation:pitch(roll,side*.06)}
}

// A3 has a forward-bending hinge knee. Solve to the fitted ankle, preserving
// link lengths and counter-rotating the boot in the new parent's basis.
function leg(pose,suffix,hip,goal){
  const local=goal.ankle.clone().sub(pose['Pelvis.position'])
    .applyQuaternion(inverse(pose['Pelvis.quaternion'])).sub(hip)
  const d=limit(local.length(),Math.abs(upper-lower)+.001,upper+lower-.001)
  const knee=Math.acos(limit((d*d-upper*upper-lower*lower)/(2*upper*lower),-1,1))
  const lift=Math.atan2(lower*Math.sin(knee),upper+lower*Math.cos(knee))
    +Math.atan2(local.z,Math.hypot(local.x,local.y))
  const thigh=new T.Quaternion().setFromEuler(new T.Euler(-lift,0,Math.atan2(local.x,-local.y),'ZXY'))
  const shin=pitch(knee)
  pose['Thigh_'+suffix+'.quaternion']=thigh
  pose['Shin_'+suffix+'.quaternion']=shin
  pose['Boot_'+suffix+'.quaternion']=pose['Pelvis.quaternion'].clone()
    .multiply(thigh).multiply(shin).invert().multiply(goal.rotation)
}

function fit(frame,basis){
  const {center,axis}=frame
  const pelvis=pitch(0,-Math.atan2(axis.z,axis.x)*.76,Math.atan2(axis.y,axis.x)*.72)
  const position=new T.Vector3(center.x*gain,.995+(center.y-basis.top)*gain,center.z*gain)
  const torso=frame.chest.clone().multiply(basis.chest).multiply(pitch(.125))
  const head=frame.head.clone().multiply(basis.head).multiply(pitch(.031,-.168))
  const pose={
    'Pelvis.position':position,'Pelvis.quaternion':pelvis,
    'Chassis.quaternion':inverse(pelvis).multiply(torso),
    'Helmet.quaternion':inverse(torso).multiply(head)
  }
  const legs=sides.map((id,i)=>{
    const side=i?1:-1
    const hip=new T.Vector3(.24*side,0,0)
    const goal=fitAnkle(frame.feet[i],basis.plants[i],side)
    const offset=hip.clone().applyQuaternion(pelvis)
    const dx=goal.ankle.x-position.x-offset.x,dz=goal.ankle.z-position.z-offset.z
    // Lower the pelvis when needed so the supporting foot still reaches the floor.
    const reach=Math.sqrt(Math.max(0,(upper+lower-.002)**2-dx*dx-dz*dz))
    position.y=Math.min(position.y,goal.ankle.y+reach-offset.y)
    return {id,hip,goal}
  })
  for(const {id,hip,goal} of legs)leg(pose,id,hip,goal)
  return pose
}

export function previewGait(source,walk){
  const count=40
  const frames=Array.from({length:count},(_,i)=>readPose(source,i*duration/count))
  const basis={
    top:Math.max(...frames.map(f=>f.center.y)),
    chest:neutral(frames,'chest'),head:neutral(frames,'head'),
    // The two boot contacts are half a stride apart.
    plants:[inverse(frames[6].feet[0].rotation),inverse(frames[26].feet[1].rotation)]
  }
  const keys=frames.map(frame=>fit(frame,basis))
  keys.push(keys[0])
  const times=keys.map((_,i)=>duration*i/count)
  // Retain the suit's own shoulder, two-handed rifle grip and shield rig.
  const tracks=walk.tracks.map(track=>{
    if(!Object.hasOwn(keys[0],track.name))return track.clone().scale(duration/walk.duration)
    const values=keys.flatMap(key=>key[track.name].toArray())
    return new track.constructor(track.name,times,values)
  })
  return new T.AnimationClip('PreviewGait',duration,tracks)
}
