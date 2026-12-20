// GM only. Extract the five authored clips from the actual airborne rig.
// Keep every joint and its original animation. No ground rig or texture copy.
import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js'
import {readFile,writeFile} from 'node:fs/promises'
import {deflateSync} from 'node:zlib'
import {finish} from '../../firebat/07/model/finish.mjs'
import {reduce} from '../../firebat/07/model/low.mjs'

const dir=new URL('../../../../assets/',import.meta.url)
const source=await readFile(new URL('showcase/reaper/Reaper-01M.glb',dir))
const {scene,animations}=await new GLTFLoader().parseAsync(source.buffer.slice(source.byteOffset,source.byteOffset+source.length),'')
const air=scene.getObjectByName('ReaperAir')
air.removeFromParent()
air.scale.setScalar(1)
const clips=['lift','hover','strafe','intercept','recall'].map(name=>{
  const clip=T.AnimationClip.findByName(animations,name)
  if(!clip)throw Error('Missing 01M flight clip '+name)
  // Drop only the showcase visibility keys. They toggle unrelated branches.
  clip.tracks=clip.tracks.filter(t=>!/^Reaper(Ground|Air)\.scale$/.test(t.name))
  return clip
})
const bones=[]
air.traverse(o=>{if(/^R\d+_/.test(o.name))bones.push(o)})
// Use the first, upright lift pose for planar UVs and occlusion. The matrices
// of this pose are also the inverse binds of the final rigid skinned mesh.
const mixer=new T.AnimationMixer(air)
mixer.clipAction(clips[0]).play()
mixer.update(0)
air.updateMatrixWorld(true)
finish(air,bones,true)
const parts=[]
for(const [joint,bone] of bones.entries()){
  const meshes=bone.children.filter(o=>o.isMesh)
  const metal=meshes.filter(o=>!['team','teamDark','white','amber','orange'].includes(o.material.name.slice(4)))
  const count=metal.reduce((s,o)=>s+o.geometry.index.count/3,0)
  const fraction=/Visor/.test(bone.name)?.48:/Elbow|Pistol|Sole|Shin|Housing|gimbal/.test(bone.name)?.21:.125
  if(count>100)reduce(metal,Math.ceil(count*fraction))
  for(const mesh of meshes){
    mesh.removeFromParent()
    if(mesh.geometry.index.count)parts.push({joint,mesh})
  }
}

// One draw call. Store the same palette selectors used by the field material.
const vertices=parts.reduce((s,p)=>s+p.mesh.geometry.attributes.position.count,0)
const meshData=new T.BufferGeometry()
function attribute(name,w,Type=Float32Array,normalized=false){
  const a=new Type(vertices*w)
  meshData.setAttribute(name,new T.BufferAttribute(a,w,normalized))
  return a
}
const position=attribute('position',3),normal=attribute('normal',3),uv=attribute('uv',2)
const color=attribute('color',3,Uint8Array,true),coat=attribute('coat',4)
const joints=attribute('skinIndex',4,Uint16Array),weights=attribute('skinWeight',4)
const indices=[]
let base=0
for(const {joint,mesh}of parts){
  const matrix=bones[joint].matrixWorld
  const geo=mesh.geometry.applyMatrix4(matrix)
  const a=geo.attributes,m=mesh.material,name=m.name.slice(4)
  const group={team:1,teamDark:2,amber:3}[name]??0
  const paint=group===1||group===2?[1,1,1]:m.color.toArray()
  const surface=[m.roughness,m.metalness,group,({iron:1,steel:.52,team:.8,teamDark:.8,white:.28})[name]??.54]
  position.set(a.position.array,base*3);normal.set(a.normal.array,base*3);uv.set(a.uv.array,base*2)
  const ix=geo.index.array,flip=matrix.determinant()<0
  for(let i=0;i<ix.length;i+=3){
    indices.push(base+ix[i],base+ix[i+(flip?2:1)],base+ix[i+(flip?1:2)])
  }
  for(let j=0;j<a.position.count;j++){
    const v=base+j
    joints[4*v]=joint;weights[4*v]=1;coat.set(surface,4*v)
    for(let k=0;k<3;k++)color[3*v+k]=Math.round(255*paint[k]*(.24+.76*a.color.array[3*j+k]))
  }
  base+=a.position.count
}
meshData.setIndex(indices)
const mesh=new T.SkinnedMesh(meshData,new T.MeshStandardMaterial({vertexColors:true}))
mesh.name='ReaperAirShell'
mesh.bind(new T.Skeleton(bones),new T.Matrix4())
const model=new T.Group()
model.name='ReaperAirStudy'
model.add(air,mesh)
globalThis.FileReader=class{
  async readAsArrayBuffer(blob){this.result=await blob.arrayBuffer();this.onloadend?.()}
}
const glb=await new GLTFExporter().parseAsync(model,{binary:true,animations:clips,trs:true})
const data=deflateSync(new Uint8Array(glb),{level:9})
await writeFile(new URL('units/sc2_reaper/01/Reaper-01M-Air.bin',dir),data)
console.log('Reaper GM air',indices.length/3,'triangles',bones.length,'joints',data.length,'bytes',clips.map(c=>c.name+' '+c.duration.toFixed(3)).join(' / '))
