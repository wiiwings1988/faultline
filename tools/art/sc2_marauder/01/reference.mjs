// PLACEHOLDER_SC2. Read the local development library to draw static diagrams.
// Excludes all source materials. No meshes or animation clips are exported.
import {AnimationMixer,LoopOnce,Vector3,Box3} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {readFile} from 'node:fs/promises'

export const base=new URL('../../../../',import.meta.url)
const model=async file=>{
  const url=new URL('assets/placeholder-sc2/terran/models/'+file+'.glb',base)
  const bytes=await readFile(url)
  const loader=new GLTFLoader().register(parser=>({name:'NoPaint',beforeRoot(){
    for(const m of parser.json.meshes)for(const p of m.primitives)delete p.material
  }}))
  const {scene,animations}=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'')
  // The fifth primitive of the loss file is the continuous suit.
  let mesh
  scene.traverse(o=>{if(o.isSkinnedMesh&&o.geometry.attributes.position.count===1580)mesh=o})
  if(!mesh)throw Error('Expected 01B body in '+file)
  const mixer=new AnimationMixer(scene)
  const {position,skinIndex,skinWeight}=mesh.geometry.attributes
  const indices=mesh.geometry.index.array
  const bones=Array.from({length:position.count},(_,i)=>{
    const x=i*4
    let best=x
    for(let j=x+1;j<x+4;j++)if(skinWeight.array[j]>skinWeight.array[best])best=j
    return mesh.skeleton.bones[skinIndex.array[best]].name
  })
  const poses=new Map()
  return (key='Stand',time=0)=>{
    const id=key+'@'+time
    if(poses.has(id))return poses.get(id)
    mixer.stopAllAction()
    const clip=animations.find(c=>c.name===key)
    if(!clip)throw Error(key)
    const act=mixer.clipAction(clip).setLoop(LoopOnce,1).play()
    act.clampWhenFinished=true
    act.time=time;mixer.update(0);scene.updateMatrixWorld(true)
    const vertices=bones.map((_,i)=>mesh.getVertexPosition(i,new Vector3()).applyMatrix4(mesh.matrixWorld))
    const joints={}
    scene.traverse(o=>{if(!o.isMesh)joints[o.name]=o.getWorldPosition(new Vector3())})
    const frame={vertices,bones,indices,joints,box:new Box3().setFromPoints(vertices),key,time}
    poses.set(id,frame)
    return frame
  }
}
export const pose=await model('marauder')
export const death=()=>model('marauder_death')
