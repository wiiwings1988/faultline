import * as T from 'three'
import {clone as cloneSkeleton} from 'three/addons/utils/SkeletonUtils.js'

// PLACEHOLDER_SC2. A death pack can contain the intact vehicle, the
// explosion pass and the settled wreck. Use the authored visibility keys
// of the selected frame, never the early body and late debris together.
function settled(mat,sequence,at){
  if(!mat?.map||mat.userData?.sc2Additive||mat.transparent)return false
  const keys=mat.userData?.sc2Dissolve?.seqs?.[sequence]?.mid
  if(!keys?.length)return true
  let mid=keys[0][1]
  for(const [t,value] of keys){
    if(t>at)break
    mid=value
  }
  return mid>=0
}

// The actor factory owns every mesh, index, UV and texture. One isolated
// skeleton per variant retains the pose, referenced by the field instances.
// No match actor, death timer, dissolve animation or combat event is created.
export function deathPose(gltf,{id,key,at,clip:sequence,rotation,sink},modelScale){
  const clip=gltf?.animations.find(c=>c.name===sequence)
  if(!clip||at<0||at>=clip.duration)throw Error('阵亡动作或采样时间不可用 '+key+' '+sequence+' @ '+at)
  const scene=cloneSkeleton(gltf.scene)
  const mixer=new T.AnimationMixer(scene)
  mixer.clipAction(clip).play()
  mixer.setTime(at)
  scene.updateMatrixWorld(true)
  const model=new T.Group(),bones=new Set()
  model.name=id
  scene.traverse(node=>{
    if(!node.isMesh||!settled(node.material,sequence,at))return
    const mesh=node.clone(false)
    mesh.matrix.copy(node.matrixWorld)
    mesh.matrix.decompose(mesh.position,mesh.quaternion,mesh.scale)
    if(mesh.isSkinnedMesh){
      mesh.bindMode=T.DetachedBindMode
      mesh.skeleton.update()
      bones.add(mesh.skeleton)
      mesh.computeBoundingBox()
      mesh.computeBoundingSphere()
      // Several glTF passes shrink their bones to zero at the burst.
      if(mesh.boundingSphere.radius<.01)return
    }
    model.add(mesh)
  })
  if(!model.children.length)throw Error('阵亡姿态没有可见残骸 '+key)
  // Some clips fade upright or airborne. Settle those poses before measuring
  // ground contacts, so the model, shadow, imprint and sockets agree.
  const pose=new T.Group()
  pose.scale.setScalar(modelScale)
  if(rotation)pose.rotation.set(...rotation,'YXZ')
  pose.add(model)
  const root=new T.Group()
  root.name=id
  root.add(pose)
  root.updateMatrixWorld(true)
  const bounds=new T.Box3().setFromObject(root,true)
  const center=bounds.getCenter(new T.Vector3()),size=bounds.getSize(new T.Vector3())
  if(bounds.isEmpty()||!Number.isFinite(size.length())||size.length()<1)throw Error('无效残骸尺寸 '+key)
  return {root,center,size,bones,ground:bounds.min.y+size.y*sink}
}
