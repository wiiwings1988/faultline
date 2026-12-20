// PLACEHOLDER_SC2. Read only the local reference already used in the project.
// Return sampled positions and principal joint groups for orthographic drawings.
import * as T from 'three'
import {readFile} from 'node:fs/promises'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'

const path=new URL('../../../../assets/placeholder-sc2/terran/models/reaper.glb',import.meta.url)
const b=await readFile(path)
const {scene,animations}=await new GLTFLoader().register(parser=>({name:'Projections',beforeRoot(){
  for(const m of parser.json.meshes)for(const p of m.primitives)delete p.material
}})).parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.length),'')
const mesh=scene.getObjectByProperty('isSkinnedMesh',true), mixer=new T.AnimationMixer(scene)
const {position,skinWeight,skinIndex}=mesh.geometry.attributes
const weights=Array.from({length:position.count},(_,i)=>{
  let j=i*4
  for(let k=j+1;k<i*4+4;k++)if(skinWeight.array[k]>skinWeight.array[j])j=k
  return mesh.skeleton.bones[skinIndex.array[j]].name
})
export const indices=mesh.geometry.index.array
export const durations=Object.fromEntries(animations.map(a=>[a.name,+a.duration.toFixed(4)]))
export const nodeCount=mesh.skeleton.bones.length
// Read the current pose for an offline fit. The original clips and meshes
// stay in the local reference library.
export function jointRotation(name){
  return scene.getObjectByName(name).getWorldQuaternion(new T.Quaternion())
}
export function frame(name,seconds=0){
  mixer.stopAllAction()
  if(name!=='Bind'){
    const action=mixer.clipAction(T.AnimationClip.findByName(animations,name)).setLoop(T.LoopOnce,1)
    action.clampWhenFinished=true
    action.play()
    action.time=seconds
    mixer.update(0)
  }
  scene.updateMatrixWorld(true)
  const vertices=weights.map((bone,i)=>({bone,point:mesh.getVertexPosition(i,new T.Vector3()).applyMatrix4(mesh.matrixWorld)}))
  const box=new T.Box3().setFromPoints(vertices.map(v=>v.point))
  const joints=new Map()
  scene.traverse(o=>joints.set(o.name,new T.Vector3().setFromMatrixPosition(o.matrixWorld)))
  return {name,seconds,vertices,box,joints}
}

// Read the actual skin binding, not the node pose saved as the GLB default.
export const bindPivots=new Map(mesh.skeleton.bones.map((bone,i)=>[
  bone.name,new T.Vector3().setFromMatrixPosition(mesh.skeleton.boneInverses[i].clone().invert())
]))
