// PLACEHOLDER_SC2. The local reference contributes joint motion only.
// Freeze the same 07 production mesh and original texture buffers for both
// rows. The disposable GLBs exist inside the Blender driver's temp folder.
import {readFile,writeFile} from 'node:fs/promises'
import {registerHooks} from 'node:module'
import {resolve} from 'node:path'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {AnimationClip,Box3,Color,Matrix3,Texture,Vector3} from 'three'
import {FIREBAT_REFERENCE} from '../../../showcase/units/sc2-reference.mjs'
import {firebatStrideSeconds,units} from '../../../showcase/catalog.mjs'

const width=948,height=910
const output=new URL('../../../../docs/units/firebat/Firebat-08-Motion.png',import.meta.url)
const phases=[
  {clip:0,phase:.5,yaw:.28,title:'待机 · 正斜视'},
  {clip:1,phase:.26,yaw:-.67,title:'行走 26% · 右前斜视'},
  {clip:1,phase:.51,yaw:-Math.PI/2,title:'行走 51% · 正右侧'}
]
const {min,max,cos,sin}=Math
const u32=n=>{const b=Buffer.alloc(4);b.writeUInt32LE(n);return b}
const arrayBuffer=b=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)
function referenceShape(parser){
  return {name:'FirebatArmature',beforeRoot(){
    for(const mesh of parser.json.meshes)for(const prim of mesh.primitives)delete prim.material
  }}
}
function noMaps(parser){
  return {name:'PlateMaterials',beforeRoot(){
    // The Node pass only requires the original surface names and factors.
    // The untouched embedded images are used when Blender imports the poses.
    for(const mat of parser.json.materials){
      delete mat.pbrMetallicRoughness.baseColorTexture
      delete mat.pbrMetallicRoughness.metallicRoughnessTexture
      delete mat.normalTexture
    }
  }}
}
function palette(doc){
  // Same battle palette approximation as the paired art studio.
  const team=new Color(0x1265ff).toArray()
  for(const m of doc.materials){
    const brdf=m.pbrMetallicRoughness
    brdf.metallicFactor=(brdf.metallicFactor??1)*.72
    if(m.name==='cast')brdf.baseColorFactor=[...new Color(0x948f87).toArray(),1]
    if(m.name==='team'||m.name.includes('heat')){
      brdf.baseColorFactor=[...team,1]
      m.emissiveFactor=team.map(c=>m.name==='team'?c*.18:min(1,c*2.1+.085))
    }
    if(m.name==='Eyes'){
      brdf.baseColorFactor=[1,.07,.008,1]
      m.emissiveFactor=[1,.19,.012]
    }
  }
}

async function snapshot(dir,name,rig,asset,source,mapping,yaw){
  const end=20+source.readUInt32LE(12)
  const doc=JSON.parse(source.toString('utf8',20,end))
  const data=Buffer.from(source.subarray(end+8))
  const a=asset.geometry.attributes
  // SuitAsset uses identity inverse binds in its rigid joint-local streams.
  // Inverse-transpose normals matter for the scaled articulated hose links.
  rig.updateMatrixWorld(true)
  const joints=[]
  rig.traverse(node=>{if(node!==rig)joints.push(node)})
  const normals=joints.map(j=>new Matrix3().getNormalMatrix(j.matrixWorld))
  function attr(id){
    const field=doc.accessors[id],view=doc.bufferViews[field.bufferView]
    const offset=data.byteOffset+(view.byteOffset??0)+(field.byteOffset??0)
    return new Float32Array(data.buffer,offset,field.count*3)
  }
  const A=new Box3(),point=new Vector3(),boots={Boot_R:Infinity,Boot_L:Infinity}
  let left=Infinity,right=-Infinity
  const dx=cos(yaw),dz=-sin(yaw)
  doc.nodes=mapping.map(({index,base,count,label})=>{
    const fields=doc.meshes[index].primitives[0].attributes
    const pos=attr(fields.POSITION),normal=attr(fields.NORMAL)
    const box=new Box3()
    for(let i=0;i<count;i++){
      const v=i+base,bone=a.skinIndex.getX(v),j=joints[bone]
      point.fromBufferAttribute(a.position,v).applyMatrix4(j.matrixWorld)
      point.toArray(pos,i*3)
      box.expandByPoint(point)
      const x=dx*point.x+dz*point.z
      left=min(left,x);right=max(right,x)
      if(Object.hasOwn(boots,j.name))boots[j.name]=min(boots[j.name],point.y)
      point.fromBufferAttribute(a.normal,v).applyNormalMatrix(normals[bone]).toArray(normal,i*3)
    }
    A.union(box)
    Object.assign(doc.accessors[fields.POSITION],{min:box.min.toArray(),max:box.max.toArray()})
    return {mesh:index,name:label}
  })
  doc.scenes[doc.scene??0].nodes=doc.nodes.map((_,i)=>i)
  delete doc.animations
  palette(doc)
  const json=Buffer.from(JSON.stringify(doc))
  const padded=Buffer.concat([json,Buffer.alloc((-json.length)&3,32)])
  const bytes=Buffer.concat([source.subarray(0,8),u32(28+padded.length+data.length),
    u32(padded.length),Buffer.from('JSON'),padded,u32(data.length),Buffer.from('BIN\0'),data])
  await writeFile(resolve(dir,name+'.glb'),bytes)
  return {name,yaw,boots,left,right,low:A.min.y,high:A.max.y}
}

async function freeze(dir){
  // The app's JSON imports are normally handled by esbuild.
  const hooks=registerHooks({resolve(s,ctx,next){
    if(s.endsWith('/leg-parts.json'))return {...next(s,ctx),importAttributes:{type:'json'}}
    return next(s,ctx)
  }})
  const {SuitAsset}=await import('../../../../src/presentation/models/firebat/asset.mjs')
  const {Suit}=await import('../../../../src/presentation/models/firebat/suit.mjs')
  const {makeFirebat}=await import('../../../../src/units/firebat.ts')
  const {FirebatMotion}=await import('../../../showcase/units/firebat-motion.mjs')
  hooks.deregister()
  const raw=await readFile(units.firebat.models.low)
  const local=await readFile(FIREBAT_REFERENCE)
  const gltf=await new GLTFLoader().register(noMaps).parseAsync(arrayBuffer(raw),'')
  const reference=await new GLTFLoader().register(referenceShape).parseAsync(arrayBuffer(local),'')
  const mapping=[]
  let base=0
  gltf.scene.traverse(node=>{
    if(!node.isMesh)return
    const index=gltf.parser.associations.get(node).meshes,count=node.geometry.attributes.position.count
    mapping.push({index,base,count,label:node.name})
    base+=count
    if(node.material.name==='cast'){
      // SuitAsset expects a complete atlas both when packing and disposing.
      const m=node.material
      m.map??=new Texture({})
      m.normalMap??=new Texture({})
      m.metalnessMap??=new Texture({})
      m.roughnessMap=m.metalnessMap
    }
  })
  const asset=new SuitAsset(gltf)
  const original=new Suit(asset,0x1265ff)
  const trial=new FirebatMotion(asset,reference)
  const periods=[
    [AnimationClip.findByName(gltf.animations,'Idle').duration,firebatStrideSeconds],
    trial.source.clips.map(clip=>clip.duration)
  ]
  const columns=[]
  for(const [index,{phase,yaw,title,clip}] of phases.entries()){
    const moving=clip===1
    const times=periods.map(p=>phase*p[clip])
    // Match FirebatPreview.pose: the time shown is the preview playhead.
    // Idle keeps Suit's own id-dependent breathing offset on the source row.
    const entity={id:1,x:0,y:0,angle:0,moving,firebat:makeFirebat()}
    Object.assign(entity.firebat,{mode:'idle',timer:0,heat:0})
    original.march.moving=moving
    original.march.strength=Number(moving)
    original.march.phase=moving?2*Math.PI*times[0]/periods[0][1]:0
    original.lastMode='idle';original.since=0
    original.update(entity,times[0])
    const a=await snapshot(dir,'original-'+index,original.rig,asset,raw,mapping,yaw)
    trial.sample(clip,times[1])
    const b=await snapshot(dir,'trial-'+index,trial.rig,asset,raw,mapping,yaw)
    const left=min(a.left,b.left),right=max(a.right,b.right)
    columns.push({title,clip,times,poses:[a,b],cx:(left+right)/2,span:right-left})
  }
  const frames=columns.flatMap(c=>c.poses)
  // One zoom and one real Y=0 across the entire plate. No root correction.
  const bottom=min(0,...frames.map(s=>s.low))-.114
  const top=max(...frames.map(s=>s.high))+.122
  const span=max(max(...columns.map(c=>c.span))/.92,(top-bottom)*width/height)
  const cy=(top+bottom)/2
  original.dispose()
  trial.dispose?.()
  asset.dispose()
  process.stdout.write(JSON.stringify({columns,width,height,periods,span,cy}))
}

async function publish(dir){
  const {createCanvas,GlobalFonts,loadImage}=await import('@napi-rs/canvas')
  GlobalFonts.registerFromPath('/System/Library/Fonts/Hiragino Sans GB.ttc','Han')
  GlobalFonts.registerFromPath('/System/Library/Fonts/Menlo.ttc','Mono')
  let txt=''
  for await(const chunk of process.stdin)txt+=chunk
  const {columns,periods,span,cy}=JSON.parse(txt)
  const left=244,head=237,foot=89,rowH=height+77,W=left+3*width+35,H=head+rowH*2+foot
  const page=createCanvas(W,H),g=page.getContext('2d')
  const paper='#f1f2ef',ink='#142e43',muted='#506875',blue='#21598d',amber='#a6531b'
  function text(str,x,y,sz=26,c=ink,align='left',mono=false){
    g.font=(mono?'500 ':'600 ')+sz+'px '+(mono?'Mono':'Han')
    g.fillStyle=c;g.textAlign=align;g.textBaseline='middle';g.fillText(str,x,y)
  }
  function fill(x,y,w,h,c){g.fillStyle=c;g.fillRect(x,y,w,h)}
  const seconds=t=>t.toFixed(3)+' s'
  const millimetres=t=>Math.abs(t)<.00005?'0.0':(t>0?'+':'')+(1000*t).toFixed(1)
  fill(0,0,W,H,paper)
  text('火蝠 07   /   双脚与全身姿势',62,63,49)
  text('上下两排共用 07 战场低模和材质。各取待机中点，行走按相同周期百分比对齐。',67,121,27,muted)
  text('07 行走周期  '+seconds(periods[0][1])+'      /      SC2 Walk 周期  '+seconds(periods[1][1]),W-56,65,30,blue,'right')
  text('同尺度正投影，朝向按角色自身左右标注。',W-56,121,26,muted,'right')
  fill(49,155,W-94,2,ink)
  for(const [i,c] of columns.entries()){
    const x=left+width*i
    text(c.title,x+width/2,head-42,33,ink,'center')
    for(const [row,shot] of c.poses.entries()){
      const y=head+row*rowH,ground=y+height/2+cy*width/span
      const col=row?amber:blue
      if(i===0){
        text(row?'换骨试装':'现役 07',left/2,y+height*.44,34,col,'center')
        text(row?'SC2':'07',left/2,y+height*.5,31,muted,'center',true)
        text(row?'骨骼映射':'自有动作',left/2,y+height*.545,25,muted,'center')
        fill(x-8,y,6,height,col)
      }
      const gradient=g.createLinearGradient(0,y,0,y+height)
      gradient.addColorStop(0,'#d7e0e4');gradient.addColorStop(.66,'#f1f3f2');gradient.addColorStop(1,'#dce4e6')
      fill(x,y,width,height,gradient)
      fill(x,ground,width,y+height-ground,'#d0dade')
      fill(x,ground-1,width,2,'#698491')
      const image=await loadImage(resolve(dir,shot.name+'.png'))
      g.drawImage(image,x,y)
      text('Y = 0',x+15,ground-17,18,muted,'left',true)
      const key=c.clip?'Walk':row?'Stand':'Idle'
      text(key+'    '+seconds(c.times[row]),x+32,y+height+37,26,col,'left',true)
      text('靴底最低点   右 '+millimetres(shot.boots.Boot_R)+'    左 '+millimetres(shot.boots.Boot_L)+' mm',
        x+width-28,y+height+37,24,muted,'right')
    }
    if(i)fill(x-2,head,4,rowH*2-77,paper)
  }
  fill(53,H-foot,W-106,2,ink)
  text('时间取展示台播放头。下排按原动作的脚跟与趾端高度匹配 07 靴底。地线统一为 Y = 0。',58,H-45,25,muted)
  text('离线摄影棚   /   同一周期进度下比较双脚支撑',W-55,H-45,24,muted,'right')
  await writeFile(output,page.toBuffer('image/png'))
  console.log(output.pathname)
}

if(process.argv[2]==='--publish')await publish(process.argv[3])
else await freeze(process.argv[2])
