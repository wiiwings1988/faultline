// Rebuild both 01 suits from the approved mechanical drawings and motion sources.
import * as T from 'three'
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js'
import {createCanvas,ImageData,loadImage} from '@napi-rs/canvas'
import {writeFile,mkdir} from 'node:fs/promises'
import {materials,finish} from '../../firebat/07/model/finish.mjs'
import {group,mesh,loft,box} from '../../firebat/07/model/geo.mjs'
import {buildCab} from './cab.mjs'
import {buildTracks} from './tracks.mjs'
import {buildArms} from './arms.mjs'
import {bakeMotion} from './motion.mjs'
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
const folder='assets/units/sc2_scv/01'
await mkdir(folder,{recursive:true})

function paints(){
  const m=materials()
  m.cast.color.set(0x948f87)
  m.team.color.set(0x245cc7)
  m.yellow=m.ivory.clone();m.yellow.name='yellow';m.yellow.color.set(0xf2ad28)
  m.visor=m.gold.clone();m.visor.name='visor';m.visor.color.set(0x664225)
  m.visor.roughness=.25
  for(const [key,color,emissive] of [['beacon',0xff9b1d,0xff6508],['glow',0xfff2bc,0xffde9c],['ore',0x18dcff,0x0b86ba],['gas',0x94f082,0x28b66b]]){
    m[key]=new T.MeshStandardMaterial({name:key,color,emissive,emissiveIntensity:1.06,metalness:.18,roughness:.31,side:T.DoubleSide})
  }
  m.amber=new T.MeshStandardMaterial({name:'amber',color:0xbc5f13,metalness:.065,roughness:.19,emissive:0xa44f0b,
    emissiveIntensity:.20,opacity:.28,transparent:true,depthWrite:false,side:T.DoubleSide})
  return m
}
function conduits(turret,m,high,bones){
  for(const s of ['R','L'])for(let i=0;i<8;i++){
    const link=group(turret,'Conduit_'+s+'_'+i)
    bones.push(link)
    mesh(link,new T.CylinderGeometry(.043,.043,1,high?12:6,1,true),m.black)
    if(high||i%3===0)mesh(link,new T.CylinderGeometry(.046,.046,.15,high?12:6,1,true),i===0||i===6?m.bronze:m.dark)
  }
}
function payload(root,m,bones,high){
  const grip=root.getObjectByName('Carry')
  const ore=group(grip,'Mineral'),gas=group(grip,'Gas')
  bones.push(ore,gas)
  for(const s of [-1,0,1]){
    const cut=group(ore,'',s*.162,s?-.018:0,s*.034)
    cut.rotation.z=s*-.38
    const shard=new T.OctahedronGeometry(s?.158:.20)
    shard.scale(.97,s?1.33:1.19,.96)
    mesh(cut,shard,m.ore)
    if(!s)mesh(cut,new T.OctahedronGeometry(.126).translate(-.043,-.014,.100),m.ore)
  }
  const n=high?18:8
  loft(gas,m.gas,[[-.235,.11,.11],[-.17,.185,.185],[.14,.185,.185],[.215,.12,.12]],n)
  for(const y of [-.17,.14])loft(gas,m.dark,[[y-.026,.191,.191],[y+.026,.191,.191]],n)
  loft(gas,m.steel,[[.19,.125,.125],[.23,.109,.109]],n)
  for(const x of [-.12,.12])box(gas,m.cast,[x,-.02,.145],[.029,.29,.025],0)
  return [ore,gas]
}
function makeRig(root,bones){
  const preserve=new Set([...bones,root])
  function prune(node){
    for(const child of [...node.children]){
      if(child.isMesh)continue
      prune(child)
      if(!preserve.has(child)&&child.children.length===0)child.removeFromParent()
    }
  }
  prune(root)
  root.traverse(o=>{if(!o.isMesh)o.userData.scvJoint=true})
}
// A part can carry different quantities of trim at the two detail levels.
// Store its materials as primitives of one mesh so the joint tree, animation
// indices and palette have exactly the same meaning in both exports.
function rigidBatches(buffer){
  const b=Buffer.from(buffer),end=20+b.readUInt32LE(12)
  const doc=JSON.parse(b.toString('utf8',20,end))
  const nodes=[],meshes=[],indices=new Map()
  const palette=doc.materials.slice().sort((a,b)=>a.name.localeCompare(b.name,'en'))
  const materialIndex=doc.materials.map(m=>palette.indexOf(m))
  function visit(id){
    const node=doc.nodes[id],key=nodes.push(node)-1
    indices.set(id,key)
    const children=[],primitives=[]
    for(const child of node.children??[]){
      const part=doc.nodes[child]
      if(part.mesh===undefined){children.push(visit(child));continue}
      if(part.children||part.rotation||part.translation||part.scale||part.matrix)throw Error('Unbaked mesh '+part.name)
      for(const p of doc.meshes[part.mesh].primitives){
        p.material=materialIndex[p.material]
        primitives.push(p)
      }
    }
    if(primitives.length){
      const name=node.name+'_Panels'
      children.push(nodes.push({name,mesh:meshes.push({name,primitives})-1})-1)
    }
    if(children.length)node.children=children
    return key
  }
  doc.scenes[doc.scene].nodes=doc.scenes[doc.scene].nodes.map(visit)
  for(const clip of doc.animations)for(const {target} of clip.channels)target.node=indices.get(target.node)
  doc.nodes=nodes;doc.meshes=meshes;doc.materials=palette
  const json=Buffer.from(JSON.stringify(doc))
  const padded=Buffer.concat([json,Buffer.alloc((-json.length)&3,32)])
  const result=Buffer.concat([b.subarray(0,20),padded,b.subarray(end)])
  result.writeUInt32LE(result.length,8);result.writeUInt32LE(padded.length,12)
  return result
}
async function build(level){
  const m=paints(),high=level==='High'
  const root=group(null,'SCV01'),bones=[]
  const bridge=group(root,'Bridge')
  bones.push(bridge)
  buildTracks(bridge,m,high,bones)
  const turret=group(root,'Turret',0,1,0)
  bones.push(turret)
  buildCab(turret,m,high,bones)
  buildArms(turret,m,high,bones)
  conduits(turret,m,high,bones)
  for(const name of ['DrillTip','WeldTip','Carry']){
    const b=root.getObjectByName(name)
    if(!b)throw Error('缺少工具挂点 '+name)
    if(!bones.includes(b))bones.push(b)
  }
  const animations=await bakeMotion(root,bones)
  // Keep transparent glass out of baked occlusion so the pilot remains lit.
  const panes=[]
  root.traverse(o=>{if(o.isMesh&&o.material===m.amber)panes.push(o)})
  const rel=turret.matrixWorld.clone().invert()
  for(const p of panes){
    p.geometry=p.geometry.clone().applyMatrix4(rel.clone().multiply(p.matrixWorld))
    p.removeFromParent()
    p.position.set(0,0,0);p.quaternion.identity();p.scale.setScalar(1)
  }
  finish(root,bones,true)
  for(const [i,p] of panes.entries()){p.name='AmberPane_'+i;turret.add(p)}
  // Batch the two loads separately to keep them out of the arm's AO bake.
  const temp=group(null,'Loads')
  group(temp,'Carry')
  const loads=payload(temp,m,[],high)
  finish(temp,loads,false)
  for(const load of loads){
    root.getObjectByName('Carry').add(load)
    bones.push(load)
    load.scale.setScalar(.0001)
    for(const clip of animations){
      const on=load.name==='Mineral'&&clip.name.includes('Gather')
      const k=on?1:.0001
      clip.tracks.push(new T.VectorKeyframeTrack(load.name+'.scale',[0,clip.duration],[k,k,k,k,k,k]))
    }
  }
  makeRig(root,bones)
  root.userData={...root.userData,asset:'SCV 01',revision:'01B',level,unit:'metre',heightAxis:'+Y',faceAxis:'+Z',
    motionSource:'PLACEHOLDER_SC2',actor:'sc2_scv',teamChannels:['team'],mounts:['WeldTip','DrillTip','Carry']}
  const bytes=await new GLTFExporter().parseAsync(root,{binary:true,animations,trs:true})
  const data=rigidBatches(bytes)
  await writeFile(folder+'/SCV-01-'+level+'.glb',data)
  const gltf=JSON.parse(data.toString('utf8',20,20+data.readUInt32LE(12)))
  const triangles=gltf.meshes.reduce((n,m)=>n+m.primitives.reduce((a,p)=>a+gltf.accessors[p.indices??p.attributes.POSITION].count/3,0),0)
  console.log(level,data.length,'bytes,',triangles,'triangles,',gltf.meshes.length,'batches,',gltf.nodes.length,'nodes')
}
for(const level of process.argv.length>2?process.argv.slice(2):['Low','High'])await build(level)
