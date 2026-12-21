// Field asset, authored independently of the animation library. The application
// resolves the named rigid joints against each compatible animation rig.
import {readFile,writeFile} from 'node:fs/promises'
import {createCanvas,loadImage} from '@napi-rs/canvas'
import {Foundry} from './foundry.mjs'
import {cuirass} from './cuirass.mjs'
import {legs} from './legs.mjs'
import {heavyLegs} from './legs-01b3.mjs'
import {weapons,pauldrons,ports} from './ordnance.mjs'

const base=new URL('../../../../assets/units/',import.meta.url)
const s=new Foundry()
const legacy=process.argv.includes('--b2')
const version=legacy?'01B2':'01B3'
const name='Marauder'+version
const variant='Marauder-'+version
cuirass(s,legacy)
if(legacy)legs(s)
else heavyLegs(s)
weapons(s,legacy)
const bareCount=s.parts.reduce((total,{g})=>total+(g.index?.count??g.attributes.position.count),0)
pauldrons(s)
const {position,normal,colors,coat,rig,uv,indices,names}=s.finish()
const count=position.length/3
const views=[],accessors=[],chunks=[]
let size=0
function store(bytes,target){
  const index=views.length
  const padded=Buffer.alloc(Math.ceil(bytes.byteLength/4)*4)
  Buffer.from(bytes.buffer,bytes.byteOffset,bytes.byteLength).copy(padded)
  chunks.push(padded)
  views.push({buffer:0,byteOffset:size,byteLength:bytes.byteLength,target})
  size+=padded.length
  return index
}
function channel(arr,n,element=false,bounds={}){
  const typed=element?new Uint16Array(arr):new Float32Array(arr)
  const bufferView=store(typed,element?34963:34962)
  return accessors.push({type:n===1?'SCALAR':'VEC'+n,count:arr.length/n,componentType:element?5123:5126,bufferView,...bounds})-1
}
const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity]
for(let k=0;k<position.length;k++){
  const q=Math.fround(position[k]),j=k%3
  min[j]=Math.min(min[j],q)
  max[j]=Math.max(max[j],q)
}
// Default blue for DCC tools. The game restores the neutral substrate before
// assigning team colours. Team panels store their AO scale in _PANEL.w.
const color=colors.slice()
for(let i=0;i<count;i++)if(coat[4*i+2]===1){
  const j=3*i
  coat[4*i+3]=colors[j]
  color[j]*=.025;color[j+1]*=.134;color[j+2]*=.72
}
const attributes={
  POSITION:channel(position,3,false,{min,max}),NORMAL:channel(normal,3),
  TEXCOORD_0:channel(uv,2),COLOR_0:channel(color,3),
  _PANEL:channel(coat,4),_BIND:channel(rig,3)
}
const element=channel(indices,1,true)
const images=[]
for(const c of [0,1,2]){
  const img=await loadImage(await readFile(new URL('human-enamel-hd/micro-'+c+'.webp',base)))
  const canvas=createCanvas(img.width,img.height)
  canvas.getContext('2d').drawImage(img,0,0)
  images.push({bufferView:store(canvas.toBuffer('image/png')),mimeType:'image/png'})
}
const manifest={
  variant,unit:'metre',heightAxis:'+Y',faceAxis:'+Z',level:'Low',teamChannels:['team'],
  bindings:names,unarmouredIndices:bareCount,
  ports:ports.map(({side,joint,tip})=>({side:side<0?'right':'left',joint,tip,name:side<0?'Muzzle_R':'Muzzle_L'})),
  triangleCount:indices.length/3,vertexCount:count,bounds:{min,max}
}
const gltf={
  asset:{version:'2.0',generator:'Faultline / Marauder '+version+' foundry'},
  scene:0,scenes:[{nodes:[0]}],
  nodes:[{name,mesh:0,extras:manifest,children:[1,2]},
    ...manifest.ports.map(({name,tip,joint},i)=>{
      const dir=ports[i].axis
      return {name,translation:tip,extras:{joint,fxDirection:dir.map(x=>-x/Math.hypot(...dir))}}
    })],
  meshes:[{name,primitives:[{attributes,indices:element,material:0}]}],
  materials:[{name:'team',pbrMetallicRoughness:{
    baseColorTexture:{index:0},metallicRoughnessTexture:{index:1},roughnessFactor:.56,metallicFactor:.57
  },normalTexture:{index:2,scale:.55}}],
  textures:images.map((_,source)=>({source,sampler:0})),
  samplers:[{magFilter:9729,minFilter:9987,wrapS:10497,wrapT:10497}],
  buffers:[{byteLength:size}],bufferViews:views,accessors,images
}
const json=Buffer.from(JSON.stringify(gltf))
const meta=Buffer.alloc(Math.ceil(json.length/4)*4,32)
json.copy(meta)
const u32=n=>{const b=Buffer.alloc(4);b.writeUInt32LE(n);return b}
const glb=Buffer.concat([Buffer.from('glTF'),u32(2),u32(28+meta.length+size),
  u32(meta.length),Buffer.from('JSON'),meta,u32(size),Buffer.from('BIN\0'),...chunks])
await writeFile(new URL('sc2_marauder/01/'+variant+'-Low.glb',base),glb)
console.log(manifest.variant,count,'vertices',indices.length/3,'triangles, bare',bareCount/3,'bounds',min,max,glb.length,'bytes')
