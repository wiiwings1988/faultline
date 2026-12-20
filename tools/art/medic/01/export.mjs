// Build 01C directly at field resolution from the authored suit and joint layout.
import * as T from 'three'
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js'
import {writeFile,mkdir} from 'node:fs/promises'
import {group,mesh} from '../../firebat/07/model/geo.mjs'
import {createCanvas,ImageData} from '@napi-rs/canvas'
import {reduce} from '../../firebat/07/model/low.mjs'
import {finish,materials} from '../../firebat/07/model/finish.mjs'
import {buildHead} from './head.mjs'
import {buildSuit} from './suit.mjs'
import {buildShield,buildShoulder,pack,armSleeve,forearm} from './gear.mjs'
import {motions} from './motion.mjs'
import {medicPaint,teamChannels} from '../../../../src/presentation/models/medic/paint.mjs'

globalThis.ImageData=ImageData
globalThis.document={createElement(){
  const c=createCanvas(1,1)
  c.toBlob=(fn,mime)=>fn(new Blob([c.toBuffer('image/png')],{type:mime}))
  return c
}}
globalThis.FileReader=class{
  async readAsArrayBuffer(blob){this.result=await blob.arrayBuffer();this.onloadend?.()}
  async readAsDataURL(blob){this.result='data:'+blob.type+';base64,'+Buffer.from(await blob.arrayBuffer()).toString('base64');this.onloadend?.()}
}
const m={}
const basePaint=medicPaint()
const palette={
  ivory:[0xf2f5f3,.34,.51],pale:[0xfff2dc,.22,.51],team:[null,.44,.46],
  dark:[0x515966,.65,.44],black:[0x242832,.29,.66],tile:[0x465362,.48,.55],recess:[0x151922,.33,.62],
  cast:[0x93897c,.7,.51],badge:[0xd6c9b7,.72,.44],edge:[0xe0e4e7,.72,.36],
  bronze:[0xad7541,.78,.42],brass:[0xefaa4b,.68,.43],steel:[0xadaaa1,.77,.46],gold:[0xe3b260,.83,.4],
  skin:[0xd79370,.01,.68],shadowSkin:[0xa75643,0,.67],lips:[0xb4544c,.01,.5],hair:[0x412722,.04,.58],
  hairLight:[0x654033,.09,.54],iris:[0x38211e,.02,.28],teal:[null,.36,.51],
  medDark:[null,.47,.51],aqua:[null,.15,.28],light:[null,.08,.30],
  vial:[null,.21,.25],visorDark:[0x133841,.18,.28],visor:[0x213341,.18,.16]
}
for(const [name,[pigment,metalness,roughness]] of Object.entries(palette)){
 const [color,emissive]=basePaint[name]??[pigment,0]
 m[name]=new T.MeshStandardMaterial({name,color,metalness,roughness,emissive,vertexColors:true,side:T.DoubleSide})
}
// A lighter finish on ceramic. No metal grain across the face, glass or lamps.
const {map,normalMap,roughnessMap,metalnessMap}=materials().ivory
for(const key of ['ivory','pale','team','teal','medDark','dark','cast','badge','steel','edge','bronze','tile','black','recess','gold','brass']){
 const scale=(key==='ivory'||key==='pale') ? .43 : .72
 Object.assign(m[key],{map,normalMap,roughnessMap,metalnessMap,normalScale:new T.Vector2(scale,scale)})
}
Object.assign(m.visor,{opacity:.78,transparent:true,depthWrite:false,vertexColors:false})
const root=group(null,'Medic01C'),bones=[]
function joint(parent,name,x=0,y=0,z=0){
 const b=group(parent,name,x,y,z);bones.push(b);return b
}
const pelvis=joint(root,'Pelvis',0,1.04)
const chest=joint(pelvis,'Chest',0,.30)
const head=joint(chest,'Head',0,.46,.026)
const legs=[],arms=[],packs=[],tubes=[]
for(const [side,s] of [['R',-1],['L',1]]){
 const thigh=joint(pelvis,'Thigh_'+side,s*.18,-.03)
 const shin=joint(thigh,'Shin_'+side,0,-.435)
 const boot=joint(shin,'Boot_'+side,0,-.393)
 boot.userData.sole=[.182,-.128,.255,.30]
 legs.push({s,side,thigh,shin,boot})
 const pad=joint(chest,'Shoulder_'+side,s*.382,.286)
 const upper=joint(chest,'Upper_'+side,s*.382,.286)
 const elbow=joint(upper,'Elbow_'+side,0,-.338)
 arms.push({side,s,pad,upper,elbow})
 buildShoulder(pad,m,s)
 pad.scale.set(.885,.90,.98)
 armSleeve(upper,m);forearm(elbow,m,s)
 const module=joint(chest,'Pack_'+side,s*.268,.319,-.302)
 packs.push(module);pack(module,m,s)
}
const shield=joint(arms[0].elbow,'RescueShield',0,0,.375)
buildShield(shield,m)
const tip=joint(arms[1].elbow,'HealEmitter',0,0,.464)
tip.userData.fxDirection=[0,0,1]
for(let i=0;i<9;i++){
 const link=joint(chest,'Line_'+i)
 tubes.push(link)
 mesh(link,new T.CylinderGeometry(.023,.023,1,7,1,true),i===0||i===8?m.bronze:m.black)
}
buildSuit({pelvis,chest,legs},m)
buildHead(head,m)
const clips=await motions({root,pelvis,chest,head,legs,arms,packs,tubes,shield},process.argv[2])
const visor=[]
root.traverse(o=>{if(o.isMesh&&o.material===m.visor)visor.push(o)})
for(const item of visor){
 const inv=head.matrixWorld.clone().invert().multiply(item.matrixWorld)
 item.geometry=item.geometry.clone().applyMatrix4(inv)
 item.removeFromParent()
 item.position.set(0,0,0);item.scale.setScalar(1);item.quaternion.identity()
}
finish(root,bones,true)
// Work in each joint's local space. Keep all anchors, hose links, markings,
// shield contour and gasket boundaries. Preserve the independent curved lens.
for(const bone of bones){
 const meshes=bone.children.filter(o=>o.isMesh&&!['teal','team','aqua','vial','light','iris','lips'].includes(o.material.name))
 const tris=meshes.reduce((sum,o)=>sum+o.geometry.index.count/3,0)
 if(tris<100)continue
 const ratio=bone===head ? .48 : bone===shield ? .92 : .64
 reduce(meshes,Math.ceil(tris*ratio))
}
for(const [i,pane] of visor.entries()){
 const g=pane.geometry
 g.setAttribute('color',new T.BufferAttribute(new Float32Array(g.attributes.position.count*3).fill(1),3))
 pane.name='Visor_'+i
 head.add(pane)
}
function tidy(parent){
 for(const child of [...parent.children]){
   if(!child.isMesh){
     tidy(child)
     if(!bones.includes(child)&&child.children.length===0)child.removeFromParent()
   }else if(['skin','shadowSkin','iris','hairLight','lips'].includes(child.material.name)){
     const colors=child.geometry.attributes.color
     if(colors)for(let i=0;i<colors.array.length;i++)colors.array[i]=.58+.42*colors.array[i]
   }
 }
}
tidy(root)
root.userData={asset:'Medic 01C',role:'field',unit:'metre',heightAxis:'+Y',faceAxis:'+Z',teamChannels,
 motionSource:'PLACEHOLDER_SC2',level:'Low'}
root.traverse(b=>{if(!b.isMesh)b.userData.rigidJoint=true})
const bounds=new T.Box3().setFromObject(root,true)
console.log('Metres',bounds.min.toArray(),bounds.max.toArray(),'seconds',Object.fromEntries(clips.map(c=>[c.name,c.duration])))
const glb=await new GLTFExporter().parseAsync(root,{binary:true,animations:clips,trs:true})
const folder='assets/units/medic/01/'
await mkdir(folder,{recursive:true})
const data=Buffer.from(glb)
await writeFile(folder+'Medic-01C-Low.glb',data)
const g=JSON.parse(data.toString('utf8',20,20+data.readUInt32LE(12)))
const triangles=g.meshes.reduce((s,o)=>s+o.primitives.reduce((n,p)=>n+g.accessors[p.indices??p.attributes.POSITION].count/3,0),0)
console.log('Medic 01C',data.length,'bytes',triangles,'triangles',g.meshes.length,'meshes',g.materials.length,'materials',bones.length,'joints',clips.map(c=>c.name).join(' / '))
