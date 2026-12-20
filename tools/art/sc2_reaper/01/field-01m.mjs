// 01M battlefield fitting. Keep the native bone hierarchy and clip times.
// Remove the airborne study, bake only stationary plates into their driving
// joint coordinates and share those rigid batches with the death armature.
import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js'
import {readFile,writeFile,mkdir,rename} from 'node:fs/promises'
import {createCanvas,ImageData} from '@napi-rs/canvas'
import {finish,materials} from '../../firebat/07/model/finish.mjs'
import {reduce} from '../../firebat/07/model/low.mjs'

globalThis.ImageData=ImageData
globalThis.document={createElement(){
  const c=createCanvas(1,1)
  c.toBlob=fn=>fn(new Blob([c.toBuffer('image/png')],{type:'image/png'}))
  return c
}}
globalThis.FileReader=class{
  async readAsArrayBuffer(blob){this.result=await blob.arrayBuffer();this.onloadend?.()}
  async readAsDataURL(blob){this.result='data:'+blob.type+';base64,'+Buffer.from(await blob.arrayBuffer()).toString('base64');this.onloadend?.()}
}
const root=new URL('../../../../',import.meta.url)
const source=await readFile(new URL('assets/showcase/reaper/Reaper-01M.glb',root))
const gltf=await new GLTFLoader().parseAsync(source.buffer.slice(source.byteOffset,source.byteOffset+source.length),'')
const {scene,animations,parser}=gltf
const live=scene.getObjectByName('ReaperGround'),death=scene.getObjectByName('ReaperDeath')
if(!live||!death)throw Error('Missing 01M ground armatures')
const rig=new T.Group()
rig.name='Reaper01M'
rig.userData={asset:'Reaper 01M',role:'field-study',unit:'metre',heightAxis:'+Y',faceAxis:'+Z',
  motionSource:'PLACEHOLDER_SC2',teamChannels:['team','teamDark'],level:'Low'}
rig.add(live,death)
death.scale.setScalar(1)
const clips=animations.filter((c,i)=>parser.json.animations[i].extras.source==='PLACEHOLDER_SC2')
for(const c of clips){
  // Only the old viewer's visibility controls were added to the Death take.
  c.tracks=c.tracks.filter(t=>!/^Reaper(Ground|Death)\.scale$/.test(t.name))
}
const atlas=materials().ivory
const palette=new Map()
function enamel(m){
  const name=m.name.slice(4)
  if(!palette.has(name)){
    const material=new T.MeshStandardMaterial({name,color:m.color,roughness:m.roughness,metalness:m.metalness,
      emissive:m.emissive,emissiveIntensity:m.emissiveIntensity,vertexColors:true,side:T.DoubleSide})
    if(name!=='amber')Object.assign(material,{map:atlas.map,normalMap:atlas.normalMap,roughnessMap:atlas.roughnessMap,metalnessMap:atlas.metalnessMap})
    palette.set(name,material)
  }
  return palette.get(name)
}
const mixer=new T.AnimationMixer(rig)
mixer.clipAction(clips.find(c=>c.name==='Stand')).play()
mixer.update(0);rig.updateMatrixWorld(true)
const bones=[],drop=[],anchors=[]
// Static 01M parts are below native bones. Flatten them only in bind space.
live.traverse(obj=>{
  if(/^Live_(Bone_|Pod_)/.test(obj.name))bones.push(obj)
  if(/^Live_R\d+_Pistol_[RL]$/.test(obj.name)){
    const side=obj.name.at(-1)
    const parent=live.getObjectByName('Live_Bone_Hand_'+side)
    const local=parent.matrixWorld.clone().invert().multiply(obj.matrixWorld)
    const muzzle=new T.Object3D()
    muzzle.name='Muzzle_'+side
    muzzle.position.set(0,-153,-51).applyMatrix4(local)
    muzzle.userData.fxDirection=new T.Vector3(0,-1,0).transformDirection(local).toArray()
    anchors.push([parent,muzzle])
  }
  if(!obj.isMesh)return
  obj.material=enamel(obj.material)
  if(obj.matrixWorld.determinant()<0){
    const g=obj.geometry=obj.geometry.clone(),ix=g.index.array
    for(let j=0;j<ix.length;j+=3)[ix[j+1],ix[j+2]]=[ix[j+2],ix[j+1]]
  }
})
for(const [p,a]of anchors)p.add(a)
for(const side of ['R','L']){
  const foot=live.getObjectByName('Live_Bone_Foot_'+side)
  const heel=new T.Vector3(0,-87,49),toe=new T.Vector3(0,-87,-118)
  const sole=foot.children.find(o=>/_Sole_[RL]$/.test(o.name))
  const toBone=foot.matrixWorld.clone().invert().multiply(sole.matrixWorld)
  foot.userData.sole=[heel.applyMatrix4(toBone).toArray(),toe.applyMatrix4(toBone).toArray()]
}
finish(live,bones,true)
// Keep team vane boundaries, emblems and emissive lenses. Simplify hard metal
// surfaces separately for every joint, never welding across a moving hinge.
for(const bone of bones){
  const meshes=bone.children.filter(o=>o.isMesh&&!['team','teamDark','white','amber','orange'].includes(o.material.name))
  const triangles=meshes.reduce((n,m)=>n+m.geometry.index.count/3,0)
  const ratio=/HEAD/.test(bone.name)?.48:/Hand|Foot|Shin/.test(bone.name)?.22:/Pod_/.test(bone.name)?.085:.15
  if(triangles>100)reduce(meshes,Math.ceil(triangles*ratio))
  for(const mesh of meshes)if(!mesh.geometry.index.count)mesh.removeFromParent()
}
for(const branch of [live,death])branch.traverse(o=>{
  if(!o.isMesh&&/^(Live|Death)_R\d+_/.test(o.name))drop.push(o)
})
for(const obj of drop)obj.removeFromParent()
mixer.stopAllAction()
rig.updateMatrixWorld(true)
const bounds=new T.Box3().setFromObject(live,true)
rig.position.y=-bounds.min.y
rig.updateMatrixWorld(true)
const metrics=new T.Box3().setFromObject(live,true)
const data=Buffer.from(await new GLTFExporter().parseAsync(rig,{binary:true,animations:clips,trs:true}))
const json=JSON.parse(data.subarray(20,20+data.readUInt32LE(12)))
const primitives=json.meshes.flatMap(m=>m.primitives)
const triangles=primitives.reduce((n,p)=>n+json.accessors[p.indices].count/3,0)
const dest=new URL('assets/units/sc2_reaper/01/',root)
await mkdir(dest,{recursive:true})
const file=new URL('Reaper-01M-Field.glb',dest)
const temp=new URL('Reaper-01M-Field.'+process.pid+'.tmp',dest)
await writeFile(temp,data);await rename(temp,file)
console.log('01M ground',metrics.min.toArray(),metrics.max.toArray(),data.length,'bytes',primitives.length,'batches',triangles,'triangles',json.materials.map(m=>m.name),json.images.length,'textures',clips.map(c=>c.name),anchors.map(([,o])=>o.name))
