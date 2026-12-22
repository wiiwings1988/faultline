// PLACEHOLDER_SC2. Reuse the field Marine 12 B2's Walk on the 04A lower
// body. Cache one clip per donor/receiver pair, never an actor's pose.
import {AnimationClip,Matrix4,Quaternion,QuaternionKeyframeTrack,Vector3} from 'three'
import {profile} from '../marine/b2-motion.mjs'

// Ground speed of the narrow 04A soles during flat support, world units/s.
// Right 91.08, left 90.66. This controls only the mixer clock.
export const RUN_SPEED=90.9
const cache=new WeakMap()
const lower=/^(Root|BoneWaist|Bone(?:Leg|Calf|Foot)[RL])\.(position|quaternion)$/
const toe=/^BoneToe[RL]\.quaternion$/
const bindQ=(rig,name)=>{
  const i=rig.bones.indexOf(rig.getBoneByName(name))
  if(i<0)throw Error('04A missing run joint '+name)
  return new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(rig.boneInverses[i].clone().invert())).normalize()
}

export function infantryRun(original,rig){
  if(cache.has(original))return cache.get(original)
  const {live,boots}=profile
  const walk=live.clips.find(c=>c.name==='Walk')
  // Parent lengths are nearly identical in local space. B2 BoneHipL/R
  // and 04A connectBone02/01 have matching axes. Keep the 04A hip width,
  // bone lengths, bind scales and all the original (uneven) key times.
  const source=AnimationClip.parse({...walk,tracks:walk.tracks.filter(t=>lower.test(t.name))})
  const tracks=source.tracks
  const root=tracks.find(t=>t.name==='Root.position')
  // B2 uses a raised, uniformly scaled basis; the 04A Main node already
  // supplies its own scale. Only the floor datum must be converted.
  const floor=live.parent[13]/live.parent[5]
  for(let i=1;i<root.values.length;i+=3)root.values[i]+=floor
  const neutral=live.joints.find(j=>j.name==='Root').quaternion
  tracks.push(new QuaternionKeyframeTrack('Root.quaternion',[0],neutral))
  for(const {side,frame} of boots){
    const name='BoneFoot'+side
    const foot=tracks.find(t=>t.name===name+'.quaternion')
    const rest=bindQ(rig,name)
    const correction=new Quaternion().setFromRotationMatrix(
      new Matrix4().extractRotation(new Matrix4().fromArray(frame)),
    ).normalize().multiply(rest)
    const q=new Quaternion()
    for(let i=0;i<foot.values.length;i+=4){
      q.fromArray(foot.values,i).multiply(correction).normalize().toArray(foot.values,i)
    }
    // B2 has no authored toe track. Keep the 04A hinge at bind here;
    // its sole and heel pressure determine flex after blending.
    const toeRest=rest.clone().invert().multiply(bindQ(rig,'BoneToe'+side))
    tracks.push(new QuaternionKeyframeTrack('BoneToe'+side+'.quaternion',[0],toeRest.toArray()))
  }
  // The original chest counter-rotation has the same lead foot. Align
  // the two complete strides rather than running a second independent clock.
  for(const track of original.tracks){
    if(lower.test(track.name)||toe.test(track.name))continue
    tracks.push(track.clone().scale(walk.duration/original.duration))
  }
  const result=new AnimationClip('Walk',walk.duration,tracks)
  cache.set(original,result)
  return result
}

export const infantryClips=(clips,rig)=>clips.map(c=>c.name==='Walk'?infantryRun(c,rig):c)
