// PLACEHOLDER_SC2. Walk on the same 07 battle mesh, with and without
// the additional joints. Only transient posed 07 meshes reach Blender.
import {readFile,writeFile} from 'node:fs/promises'
import {registerHooks} from 'node:module'
import {join} from 'node:path'
import {Box3,Texture,Vector3} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {units} from '../../../showcase/catalog.mjs'
import {FIREBAT_REFERENCE} from '../../../showcase/units/sc2-reference.mjs'

const output=new URL('../../../../docs/units/firebat/Firebat-08-Toes.png',import.meta.url)
const width=1120,height=870
const {min,max,abs}=Math
const u32=n=>{const b=Buffer.alloc(4);b.writeUInt32LE(n);return b}

// Texture loading belongs to Blender. Load only material names and the
// original 07 vertex order in Node, as in the full-pose plate.
function load(data,reference=false){
  return new GLTFLoader().register(parser=>({name:'BootStudio',beforeRoot(){
    if(reference){
      for(const mesh of parser.json.meshes)for(const p of mesh.primitives)delete p.material
    }else{
      for(const m of parser.json.materials){
        delete m.pbrMetallicRoughness.baseColorTexture
        delete m.pbrMetallicRoughness.metallicRoughnessTexture
        delete m.normalTexture
      }
    }
  }})).parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.length),'')
}

async function freeze(dir,raw,batches,originalCount,motion,side,enabled){
  const name=side+'-'+Number(enabled)
  const yaw=side==='R'?-Math.PI/2:Math.PI/2
  const project=p=>side==='R'?p.z:-p.z
  const end=20+raw.readUInt32LE(12)
  const doc=JSON.parse(raw.toString('utf8',20,end))
  const chunks=[raw.subarray(end+8)]
  let offset=chunks[0].length
  // Append new mesh streams, preserving the embedded PBR images and UV
  // convention. All streams here are 32-bit so every view stays aligned.
  function append(values,type,extra={}){
    const ids=type==='SCALAR',data=ids?new Uint32Array(values):new Float32Array(values)
    const chunk=Buffer.from(data.buffer)
    chunks.push(chunk)
    const view={buffer:0,byteOffset:offset,byteLength:chunk.length,target:ids?34963:34962}
    offset+=chunk.length
    const bufferView=doc.bufferViews.push(view)-1
    const count=values.length/(ids?1:type==='VEC2'?2:3)
    return doc.accessors.push({bufferView,componentType:ids?5125:5126,count,type,...extra})-1
  }
  const root=motion.root,{attributes:a,index,userData}=root.geometry
  const bones=root.skeleton.bones
  const boneName=i=>bones[a.skinIndex.getX(i)].name
  const chosen=new Set(['Boot_','Shin_','Knee_','Thigh_'].map(p=>p+side))
  const p=new Vector3(),n=new Vector3(),box=new Box3()
  let lo=Infinity,hi=-Infinity,left=Infinity,right=-Infinity
  const originals=doc.meshes
  doc.nodes=[];doc.meshes=[]
  for(const {mesh,base,count} of batches){
    // New tread vertices follow the original packed stream. Any triangle
    // belongs to the same material as the edge from which it was cut.
    const local=new Map(),ids=[],positions=[],normals=[],uv=[],rgb=[]
    box.makeEmpty()
    function vertex(i){
      if(local.has(i))return local.get(i)
      const id=local.size
      local.set(i,id)
      p.fromBufferAttribute(a.position,i)
      n.fromBufferAttribute(a.normal,i).add(p)
      // Skin both endpoints of the normal with the vertex's actual weights.
      // Subtracting cancels all translations, including the toe correction.
      root.applyBoneTransform(i,p)
      root.applyBoneTransform(i,n).sub(p).normalize()
      positions.push(p.x,p.y,p.z);normals.push(n.x,n.y,n.z)
      uv.push(a.uv.getX(i),a.uv.getY(i))
      rgb.push(a.color.getX(i),a.color.getY(i),a.color.getZ(i))
      box.expandByPoint(p)
      if(boneName(i)==='Boot_'+side){
        left=min(left,project(p));right=max(right,project(p))
        lo=min(lo,p.y);hi=max(hi,p.y)
      }
      return id
    }
    for(let k=0;k<index.count;k+=3){
      const v=index.getX(k),source=v<originalCount?v:userData.sourceVertex?.[v]
      if(source==null)throw Error('前掌新增顶点缺少原材质归属 '+v)
      if(source<base||source>=base+count||!chosen.has(boneName(v)))continue
      ids.push(vertex(v),vertex(index.getX(k+1)),vertex(index.getX(k+2)))
    }
    if(!ids.length)continue
    const attributes={
      POSITION:append(positions,'VEC3',{min:box.min.toArray(),max:box.max.toArray()}),
      NORMAL:append(normals,'VEC3'),TEXCOORD_0:append(uv,'VEC2'),COLOR_0:append(rgb,'VEC3')
    }
    const material=originals[mesh].primitives[0].material
    const primitive={attributes,indices:append(ids,'SCALAR'),material}
    doc.nodes.push({mesh:doc.meshes.push({primitives:[primitive]})-1})
  }
  if(!Number.isFinite(lo))throw Error('缺少 07 靴底 '+side)
  doc.scenes=[{nodes:doc.nodes.map((_,i)=>i)}];doc.scene=0
  delete doc.animations
  for(const m of doc.materials){
    const brdf=m.pbrMetallicRoughness
    brdf.metallicFactor=(brdf.metallicFactor??1)*.72
    // SuitAsset has already multiplied the battle palette into vertex RGB.
    brdf.baseColorFactor=[1,1,1,1]
  }
  const binary=Buffer.concat(chunks)
  doc.buffers[0].byteLength=binary.length
  const json=Buffer.from(JSON.stringify(doc))
  const padded=Buffer.concat([json,Buffer.alloc((-json.length)&3,32)])
  await writeFile(join(dir,name+'.glb'),Buffer.concat([raw.subarray(0,8),u32(28+padded.length+binary.length),
    u32(padded.length),Buffer.from('JSON'),padded,u32(binary.length),Buffer.from('BIN\0'),binary]))
  const angle=enabled?abs(motion.toeInfo[side].angle):0
  return {name,yaw,left,right,lo,hi,angle}
}

async function collect(dir){
  const hooks=registerHooks({resolve(id,ctx,next){
    if(id.endsWith('/leg-parts.json'))return {...next(id,ctx),importAttributes:{type:'json'}}
    return next(id,ctx)
  }})
  const {SuitAsset}=await import('../../../../src/presentation/models/firebat/asset.mjs')
  const {FirebatMotion}=await import('../../../showcase/units/firebat-motion.mjs')
  hooks.deregister()
  const raw=await readFile(units.firebat.models.low)
  const gltf=await load(raw),reference=await load(await readFile(FIREBAT_REFERENCE),true)
  const batches=[]
  let base=0
  gltf.scene.traverse(node=>{
    if(!node.isMesh)return
    const count=node.geometry.attributes.position.count
    if(node.parent.name==='F07')batches.push({mesh:gltf.parser.associations.get(node).meshes,base,count})
    base+=count
    if(node.material.name==='cast'){
      const m=node.material
      m.map??=new Texture({})
      m.normalMap??=new Texture({})
      m.metalnessMap??=new Texture({})
      m.roughnessMap=m.metalnessMap
    }
  })
  const asset=new SuitAsset(gltf),motion=new FirebatMotion(asset,reference)
  const period=motion.source.clips[1].duration
  const columns=['R','L'].map(side=>({side,angle:0,poses:[]}))
  // Match the display's poseFrame clock. Each side has its own push-off.
  for(let frame=0;frame/60<period;frame++){
    motion.sample(1,frame/60,true)
    for(const col of columns){
      const angle=abs(motion.toeInfo[col.side].angle)
      if(angle>col.angle)Object.assign(col,{angle,frame})
    }
  }
  for(const col of columns){
    if(!col.angle)throw Error('未取得前掌弯折姿势 '+col.side)
    for(const enabled of [false,true]){
      motion.sample(1,col.frame/60,enabled)
      motion.root.updateMatrixWorld(true)
      col.poses.push(await freeze(dir,raw,batches,base,motion,col.side,enabled))
    }
    const left=min(...col.poses.map(p=>p.left)),right=max(...col.poses.map(p=>p.right))
    col.cx=(left+right)/2
    col.span=right-left
  }
  // Same magnification and world ground. Only pan horizontally per column.
  const poses=columns.flatMap(c=>c.poses)
  const bottom=min(-.078,...poses.map(p=>p.lo-.05))
  const top=max(.74,...poses.map(p=>p.hi+.12))
  const span=max((top-bottom)*width/height,...columns.map(c=>c.span+.165))
  const cy=bottom+.5*span*height/width
  motion.dispose();asset.dispose()
  process.stdout.write(JSON.stringify({columns,width,height,span,cy}))
}

async function publish(dir){
  const {createCanvas,loadImage,GlobalFonts}=await import('@napi-rs/canvas')
  GlobalFonts.registerFromPath('/System/Library/Fonts/Hiragino Sans GB.ttc','Han')
  GlobalFonts.registerFromPath('/System/Library/Fonts/Menlo.ttc','Mono')
  let source=''
  for await(const chunk of process.stdin)source+=chunk
  const {columns,span,cy}=JSON.parse(source)
  const left=245,top=239,rowH=height+83,W=left+2*width+43,H=top+2*rowH+95
  const page=createCanvas(W,H),g=page.getContext('2d')
  const ink='#162e42',muted='#486070',blue='#185d90',warm='#af511b',paper='#f4f4f0'
  function label(str,x,y,size,c=ink,align='left',mono=false){
    g.font=(mono?'500 ':'600 ')+size+'px '+(mono?'Mono':'Han')
    g.fillStyle=c;g.textAlign=align;g.textBaseline='middle';g.fillText(str,x,y)
  }
  function rect(x,y,w,h,c){g.fillStyle=c;g.fillRect(x,y,w,h)}
  rect(0,0,W,H,paper)
  label('火蝠 07    /    蹬地时的前掌弯折',60,61,53)
  label('同列使用同一帧、同一机位。只切换前掌骨骼。',64,120,30,muted)
  label('SC2    /    WALK',W-49,60,34,blue,'right',true)
  label('战场低模    ·    单腿外侧正投影',W-49,119,28,muted,'right')
  rect(47,157,W-92,2,ink)
  for(const [i,col] of columns.entries()){
    const x=left+i*width
    label(col.side==='R'?'右脚蹬地':'左脚蹬地',x+55,198,36)
    label('第 '+col.frame+' 帧',x+width/2,198,30,muted,'center')
    label((col.frame/60).toFixed(3)+' s',x+width-52,198,33,blue,'right',true)
    for(const [row,shot] of col.poses.entries()){
      const y=top+row*rowH,c=row?warm:blue,ground=y+height/2+cy*width/span
      if(!i){
        label(row?'实时前掌':'原整靴',left/2,y+height*.47,39,c,'center')
        label(row?'ON':'OFF',left/2,y+height*.47+56,29,c,'center',true)
        rect(x-8,y,7,height,c)
      }
      const grad=g.createLinearGradient(0,y,0,y+height)
      grad.addColorStop(0,'#d2dde3');grad.addColorStop(.7,'#ebefed');grad.addColorStop(1,'#dfe6e8')
      rect(x,y,width,height,grad)
      rect(x,ground,width,y+height-ground,'#cdd9df')
      rect(x,ground-1,width,2,'#486b84')
      g.drawImage(await loadImage(join(dir,shot.name+'.png')),x,y)
      label('Y = 0',x+24,ground+31,22,muted,'left',true)
      label('前掌弯折',x+46,y+height+39,29,muted)
      label(shot.angle.toFixed(1)+'°',x+204,y+height+39,37,c,'left',true)
      label('靴底最低点',x+width-450,y+height+39,29,muted)
      label((Math.round(shot.lo*10000)/10).toFixed(1)+' mm',x+width-48,y+height+39,32,ink,'right',true)
    }
    if(i)rect(x-3,top,6,2*rowH-5,paper)
  }
  rect(51,H-95,W-98,2,ink)
  label('分别取左右脚弯折最大的展示帧，按每秒 60 帧取样。角度为前掌相对靴身的转角。',62,H-48,27,muted)
  label('地线与缩放比例固定',W-53,H-48,27,muted,'right')
  await writeFile(output,page.toBuffer('image/png'))
  console.log(output.pathname)
}

if(process.argv[2]==='--publish')await publish(process.argv[3])
else await collect(process.argv[2])
