// PLACEHOLDER_SC2. Sample the reference armory pose in Three.js skinning order.
import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {AnimationClip,AnimationMixer,Vector3} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'

const dir=process.argv[2]
const bytes=readFileSync(join(dir,'sm_firebat.glb'))
// Geometry only. Image pixels are already embedded in the GLB and don't
// participate in ray casting. Skip their browser-only decode in Node.
globalThis.self=globalThis
globalThis.createImageBitmap=async()=>({width:1,height:1})
const glb=await new GLTFLoader().parseAsync(
  bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'')
const mixer=new AnimationMixer(glb.scene)
const stand=mixer.clipAction(AnimationClip.findByName(glb.animations,'Stand')).play()
stand.time=1.85
mixer.update(0)
glb.scene.updateMatrixWorld(true)

const points=[],normals=[],faces=[],parts=[]
glb.scene.traverse(mesh=>{
  if(!mesh.isSkinnedMesh)return
  const {geometry,skeleton}=mesh
  const {position,normal,skinIndex,skinWeight}=geometry.attributes
  const transforms=skeleton.bones.map((bone,i)=>
    bone.matrixWorld.clone().multiply(skeleton.boneInverses[i]))
  const start=points.length
  for(let i=0;i<position.count;i++){
    points.push(mesh.getVertexPosition(i,new Vector3()).applyMatrix4(mesh.matrixWorld).toArray())
    const v=new Vector3().fromBufferAttribute(normal,i).transformDirection(mesh.bindMatrix)
    const n=new Vector3()
    for(let j=0;j<4;j++){
      const w=skinWeight.getComponent(i,j)
      if(!w)continue
      const m=transforms[skinIndex.getComponent(i,j)]
      n.addScaledVector(v.clone().transformDirection(m),w)
    }
    normals.push(n.transformDirection(mesh.bindMatrixInverse).transformDirection(mesh.matrixWorld).toArray())
  }
  const idx=geometry.index.array
  for(let i=0;i<idx.length;i+=3)faces.push([start+idx[i],start+idx[i+1],start+idx[i+2]])
  parts.push([mesh.material.name,start,position.count])
})
writeFileSync(join(dir,'surface.json'),JSON.stringify({points,normals,faces,parts}))
