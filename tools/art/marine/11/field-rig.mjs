// Convert the sculpt into joint-local geometry before fitting the tactical
// skeleton. Only --inspection uses the local PLACEHOLDER_SC2 driver.
import {marine11Rig,attachments} from '../../../showcase/units/marine11-rig.mjs'

const source=marine11Rig()
const inspection=process.argv.includes('--inspection')
function fitRig(full){
  const [width,upper,cuff,leg,trunk]=full?[1,1,1,1,1]:[.85,.92,.85,1.11,.915]
  const profile=marine11Rig(width)
  const b=profile.bones

  // A longer stride chain starts higher at the hip. Compress the distance
  // from belt to collar so the helmet and backpack stay at the same scale.
  b.Root.position.y+=(.494+.476)*(leg-1)
  for(const name of ['BoneSpine01','BoneSpine02','BoneHead','BoneShoulderL','BoneShoulderR']){
    b[name].position.y*=trunk
  }
  for(const side of ['R','L']){
    b['BoneForeArm'+side].position.multiplyScalar(upper)
    b['BoneHand'+side].position.multiplyScalar(cuff)
    b['BoneCalf'+side].position.multiplyScalar(leg)
    b['BoneFoot'+side].position.multiplyScalar(leg)
  }
  profile.arm={upper:b.BoneForeArmR.position.length(),forearm:b.BoneHandR.position.length()}
  profile.leg={thigh:b.BoneCalfR.position.length(),shin:b.BoneFootR.position.length(),sole:profile.leg.sole}
  b.Root.updateMatrixWorld(true)

  return {profile,width,upper,cuff,leg,trunk}
}

const {profile,width,upper,cuff,leg,trunk}=fitRig(inspection)
const b=profile.bones
function section(name){
  if(inspection)return [1,1,1]
  if(name==='Rifle'||name.startsWith('BoneHand'))return [1,1,1]
  if(name==='BoneHead')return [.92,.96,.96]
  if(name.startsWith('BoneArm'))return [.91,upper,.91]
  if(name.startsWith('BoneForeArm'))return [.91,cuff,.91]
  if(name.startsWith('BoneCalf')||name.startsWith('BoneLeg'))return [width,leg,1]
  if(name.startsWith('BoneSpine')||name==='BoneWaist')return [width,trunk,1]
  return [width,1,1]
}

// Keep the normal field export independent of the local reference library.
// Missing references must stop an inspection build, never swap in field poses.
const review=inspection?await import('./review-motion.mjs'):null
const clips=inspection
  ?await review.reviewMotion()
  :(await import('./field-motion.mjs')).fieldMotion(profile)
const lowClips=inspection?await review.reviewMotion(fitRig(false).profile):undefined
// Bind in the closed two-hand carry so a consumer can recover the rigid
// support socket from the rest transforms before playing any animation.
for(const t of clips.find(c=>c.name==='Idle').tracks){
  const value=t.path==='rotation'?b[t.name].quaternion:b[t.name].position
  value.fromArray(t.values[0])
}
b.Root.updateMatrixWorld(true)
const joints=Object.entries(b).map(([name,bone])=>({
  name,parent:bone.parent?.name,translation:bone.position.toArray(),
  rotation:bone.quaternion.toArray(),inverse:source.bones[name].matrixWorld.clone().invert().toArray(),
  bind:bone.matrixWorld.toArray(),section:section(name),
  parts:attachments[name]??[]
}))
process.stdout.write(JSON.stringify({joints,clips,lowClips,
  motionSource:inspection?'PLACEHOLDER_SC2':'field'}))
