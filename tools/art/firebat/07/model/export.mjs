// node model/export.mjs [both|high|low] from experiments/firebat-play
import * as T from 'three'
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {buildActor,durations} from './actor.mjs'
import {paintArmour} from './enamel.mjs'
import {writeLegParts} from './leg-parts.mjs'
import {EFFECT_SPAN} from './fx.mjs'
import {keyframes,sampleRate} from './clips.mjs'
import {createCanvas,ImageData,loadImage} from '@napi-rs/canvas'
import {mkdirSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'

// Use the same binary exporter and canvas path as the studio model.
globalThis.ImageData=ImageData
globalThis.document={createElement(){
 const c=createCanvas(1,1)
 c.toBlob=(fn,mime)=>fn(new Blob([c.toBuffer('image/png')],{type:mime}))
 return c
}}
globalThis.FileReader=class {
 async readAsArrayBuffer(blob){this.result=await blob.arrayBuffer();this.onloadend?.()}
 async readAsDataURL(blob){this.result='data:'+blob.type+';base64,'+Buffer.from(await blob.arrayBuffer()).toString('base64');this.onloadend?.()}
}
globalThis.self=globalThis
globalThis.createImageBitmap=async blob=>loadImage(Buffer.from(await blob.arrayBuffer()))
const anchors=['Flare_R','Flare_L','Vent_R','Vent_L']
function prune(o){
 for(const c of [...o.children]){
  prune(c)
  if(!c.isMesh&&!c.children.length&&!anchors.includes(c.name))c.removeFromParent()
 }
}
async function build(level){
 const actor=buildActor(true),{root}=actor
 if(level==='Low'){
  const {simplifyActor}=await import('./low.mjs')
  simplifyActor(actor)
 }
 paintArmour(root)
 actor.team(0x1354ff)
 const clips=keyframes(actor)
 prune(root)
 root.userData={
  asset:'Firebat 07',level,effectSpan:EFFECT_SPAN,unit:'metre',teamChannels:['team','Player • heat'],
  effects:'Runtime',heightAxis:'+Y',faceAxis:'+Z',timing:{durations,basicEnd:.25,ventRest:.4,sampleRate}
 }
 for(const side of ['R','L']){
  root.getObjectByName('Flare_'+side).userData={fxDirection:[0,-1,0],fxSpan:EFFECT_SPAN}
  root.getObjectByName('Vent_'+side).userData={fxDirection:[side==='L' ? .44 : -.44,.096,-.886]}
 }
 const bytes=await new GLTFExporter().parseAsync(root,{binary:true,animations:clips,trs:true})
 return {bytes,...await verify(bytes,actor,clips)}
}

const digest=bytes=>createHash('sha256').update(bytes).digest('hex')
function flattened(root){const a=[];root.traverse(o=>a.push(o));return a}
function checkMesh(g,source,name){
 const n=g.attributes.position.count,ix=g.index.array
 assert.ok(n>2&&ix.length>0&&ix.length%3===0&&ix.every(i=>i<n),name+' indices')
 for(const k of ['position','normal','color','uv']){
  const attr=g.attributes[k],src=source.attributes[k]
  assert.equal(attr.count,n,name+' '+k)
  assert.equal(attr.itemSize,k==='uv'?2:3)
  assert.ok(attr.array.every((x,i)=>Number.isFinite(x)&&x===src.array[i]),name+' '+k)
 }
 assert.deepEqual(ix,source.index.array,name+' roundtrip indices')
 const a=new T.Vector3(),b=a.clone(),c=a.clone(),seen=new Set(),pointIds=new Map()
 const id=p=>{
  const key=p.x+','+p.y+','+p.z
  if(!pointIds.has(key))pointIds.set(key,pointIds.size)
  return pointIds.get(key)
 }
 for(let i=0;i<n;i++)assert.ok(Math.abs(a.fromBufferAttribute(g.attributes.normal,i).lengthSq()-1)<1e-5,name+' unit normal')
 for(let i=0;i<ix.length;i+=3){
  a.fromBufferAttribute(g.attributes.position,ix[i])
  b.fromBufferAttribute(g.attributes.position,ix[i+1])
  c.fromBufferAttribute(g.attributes.position,ix[i+2])
  const face=[id(a),id(b),id(c)].sort((x,y)=>x-y).join('/')
  assert.ok(!seen.has(face),name+' duplicate triangle')
  seen.add(face)
  assert.ok(b.sub(a).cross(c.sub(a)).lengthSq()>1e-22,name+' degenerate triangle')
 }
}
// Re-import the exact bytes the field will use. Sample all authored keys in
// engine space, including nonuniform scales of moving flexible segments.
async function verify(bytes,actor,clips){
 const gltf=await new GLTFLoader().parseAsync(bytes,''),json=gltf.parser.json
 const root=gltf.scene.children[0],nodes=flattened(root),original=flattened(actor.root)
 assert.equal(nodes.length,original.length)
 assert.equal(nodes.length,json.nodes.length)
 assert.deepEqual(gltf.animations.map(anim=>anim.name),Object.keys(durations))
 for(const name of anchors)assert.ok(root.getObjectByName(name).userData.fxDirection)
 const textures=new Set(),relief={}
 let triangles=0,vertices=0,meshes=0,geometryBytes=0
 for(let i=0;i<nodes.length;i++){
  const obj=nodes[i],src=original[i]
  assert.equal(obj.userData.name,src.name)
  if(!obj.isMesh)continue
  const g=obj.geometry,m=obj.material
  checkMesh(g,src.geometry,src.name)
  assert.equal(m.name,src.material.name)
  assert.equal(m.roughness,src.material.roughness)
  assert.equal(m.metalness,src.material.metalness)
  if(src.material.map){
   assert.equal(m.metalnessMap,m.roughnessMap)
   for(const tex of [m.map,m.normalMap,m.roughnessMap]){
    assert.equal(tex.image.width,1024)
    assert.equal(tex.image.height,1024)
    textures.add(tex)
   }
  }
  if(['gold','brass','oxidised'].includes(m.name)&&src.parent.name==='Cast iron shell'){
   relief[m.name]=[g.index,...Object.values(g.attributes)].map(a=>digest(a.array))
  }
  meshes++;triangles+=g.index.count/3;vertices+=g.attributes.position.count
  for(const attr of [g.index,...Object.values(g.attributes)])geometryBytes+=attr.array.byteLength
 }
 assert.equal(Object.keys(relief).length,3)
 assert.equal(textures.size,3)
 assert.ok(meshes<=144)
 const mixer=new T.AnimationMixer(root)
 const sockets=anchors.map(name=>root.getObjectByName(name))
 const blades=nodes.filter(o=>!o.isMesh&&o.name.startsWith('Louvre_'))
 const petals=nodes.filter(o=>!o.isMesh&&o.name.startsWith('Petal_'))
 assert.equal(blades.length,6)
 assert.equal(petals.length,7)
 const bounds=[],tracks={},starts={}
 const petalRest=petals.map(node=>node.quaternion.clone())
 function checkBoundary(expected,actual,label){
  for(let i=0;i<nodes.length;i++){
   const a=actual[i].elements,b=expected[i].elements
   assert.ok(a.every((v,j)=>Math.abs(v-b[j])<1e-5),nodes[i].name+' '+label)
  }
 }
 for(const [index,anim] of gltf.animations.entries()){
  const name=anim.name
  assert.equal(anim.tracks.length,clips[index].tracks.length)
  assert.equal(anim.duration,durations[name])
  tracks[name]=anim.tracks.map(t=>[t.name,digest(t.times),digest(t.values)])
  const action=mixer.clipAction(anim)
  action.clampWhenFinished=true
  action.setLoop(T.LoopOnce,1).reset().play()
  for(let k=0;k<=anim.duration*sampleRate;k++){
   const t=k/sampleRate
   actor.pose(t,name)
   mixer.setTime(t)
   root.updateMatrixWorld(true)
   const next=nodes.map(o=>o.matrixWorld.clone())
   for(let i=0;i<nodes.length;i++){
    const goal=original[i].matrixWorld.elements
    assert.ok(next[i].elements.every((v,j)=>Math.abs(v-goal[j])<1e-5),nodes[i].name+' matrix @ '+name+' '+t)
   }
   if(k===0){
    starts[name]=next
    if(name==='Vent')checkBoundary(starts.Push,next,'Push → Vent')
   }
   if(t===anim.duration){
    const target=name==='Vent'?'Idle':name
    checkBoundary(starts[target],next,name+' → '+target)
   }
   for(const [i,o] of petals.entries()){
    const offset=o.quaternion.angleTo(petalRest[i])
    if(name==='Push')assert.ok(offset>.65,'Open crown')
    if(name==='Idle'||name==='Basic'||(name==='Vent'&&t>=.4))assert.ok(offset<1e-3,'Closed crown')
   }
   if(name==='Vent'&&t>=.4&&t<=1.5)for(const o of blades)assert.ok(o.rotation.x<-.5,'Open vents')
   const [r,l,vr,vl]=sockets.map(o=>new T.Vector3().fromArray(o.userData.fxDirection).transformDirection(o.matrixWorld))
   assert.ok(vr.z<-.85&&vl.z<-.85&&vr.x<-.39&&vl.x>.39,'Rear-facing exhaust')
   if(name==='Push')assert.ok(r.z>.98&&l.z>.98,'Forward push')
   if(name==='Basic'&&t<=.25)assert.ok(r.y<-.95&&l.z>.95&&l.x<-.14,'Left arm only')
   if(name==='Vent'&&t>=.4)assert.ok(r.y<-.95&&l.y<-.95,'Lowered arms')
   if(k%10===0){
    const bb=new T.Box3().setFromObject(root,true)
    bounds.push([...bb.min.toArray(),...bb.max.toArray()])
   }
  }
  mixer.stopAllAction()
 }
 const bin=28+new DataView(bytes).getUint32(12,true)
 const images=json.images.map(({bufferView})=>{
  const view=json.bufferViews[bufferView]
  return new Uint8Array(bytes,bin+view.byteOffset,view.byteLength)
 })
 const rig=json.nodes.map(({extras,...n})=>{
  if(!extras)return n
  const {level,...rest}=extras
  return {...n,extras:rest}
 })
 const common={rig,tracks,relief,images:images.map(digest),materials:json.materials,samplers:json.samplers,textures:json.textures}
 const stats={triangles,vertices,meshes,nodes:nodes.length,tracks:Object.fromEntries(Object.entries(tracks).map(([key,rows])=>[key,rows.length])),materials:json.materials.length,
  geometryBytes,imageBytes:images.reduce((n,b)=>n+b.length,0),bytes:bytes.byteLength,idleBounds:bounds[0].map(n=>+n.toFixed(5))}
 return {common,bounds,stats}
}

const lod=process.argv[2]||'both'
assert.ok(['high','low','both'].includes(lod),'Usage: node model/export.mjs [high|low|both]')
const levels=lod==='both'?['High','Low']:[lod==='high'?'High':'Low']
const results=await Promise.all(levels.map(build))
if(results.length===2){
 const [high,low]=results
 assert.deepEqual(high.common,low.common,'rig, animation, shoulder emblem, textures and materials must match')
 assert.ok(low.stats.triangles<high.stats.triangles)
 const bounds=low.bounds.flat()
 const maxDelta=Math.max(...high.bounds.flat().map((v,i)=>Math.abs(v-bounds[i])))
 assert.ok(maxDelta<.02,'LOD bounds diverged by more than 2 cm')
 const samples=Object.values(durations).reduce((sum,seconds)=>sum+sampleRate*seconds+1,0)
 console.log('Verified both rigs at',samples,'keys. Max AABB face shift over',high.bounds.length,'poses (m):',maxDelta)
}
const dir=new URL('../../../../../assets/units/firebat/07/',import.meta.url)
mkdirSync(dir,{recursive:true})
for(const [index,level] of levels.entries()){
 const {bytes,stats}=results[index],name='Firebat-07-'+level+'.glb'
 assert.ok(stats.triangles<=(level==='Low'?16000:150000))
 if(level==='Low')writeLegParts(bytes)
 writeFileSync(new URL(name,dir),new Uint8Array(bytes))
 console.log(name,stats)
}
