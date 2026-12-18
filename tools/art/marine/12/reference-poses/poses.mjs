// PLACEHOLDER_SC2 • internal pose reference only. Run with Node from the repo root.
// The original meshes stay in the author's local library. No clips are exported.
import {mkdir, readFile, writeFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import {createCanvas,GlobalFonts,ImageData,loadImage} from '@napi-rs/canvas'
import {Vector3} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {ReferenceMotion,referenceClips} from '../../../../showcase/units/reference-motion.mjs'
import {PLACEHOLDER_SC2} from '../../../../showcase/units/sc2-reference.mjs'

const out=resolve('.work/marine12/poses')
await mkdir(out,{recursive:true})
const vec=(...p)=>new Vector3(...p)
const deg=Math.PI/180
const {sin,cos,min,max,round,abs,pow}=Math
const clamp=(x,a=0,b=1)=>max(a,min(b,x))
const parts=['armour','shoulder','helmet','rifle','shield','links','boot','back']
const liveTextures=new WeakMap()
async function source(path){
  const data=await readFile(path)
  const end=20+data.readUInt32LE(12)
  const gltf=JSON.parse(data.toString('utf8',20,end))
  const images=new Map()
  const loader=new GLTFLoader().register(parser=>({name:'ReferenceDrawing',beforeRoot(){
    // Keep the original UV / index / skin data. The projection shader uses
    // only the embedded base map as a surface-detail coefficient.
    for(const mesh of parser.json.meshes)for(const p of mesh.primitives)delete p.material
  }}))
  const result=await loader.parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),'')
  const meshes=[]
  result.scene.traverse(o=>{if(o.isMesh)meshes.push(o)})
  for(const mesh of meshes){
    const a=result.parser.associations.get(mesh)
    const primitive=gltf.meshes[a.meshes].primitives[a.primitives??0]
    const id=gltf.materials?.[primitive.material]?.pbrMetallicRoughness?.baseColorTexture?.index
    if(id===undefined)continue
    if(!images.has(id)){
      const asset=gltf.images[gltf.textures[id].source]
      const view=gltf.bufferViews[asset.bufferView],start=end+8+(view.byteOffset??0)
      const image=await loadImage(data.subarray(start,start+view.byteLength))
      const g=createCanvas(image.width,image.height).getContext('2d')
      g.drawImage(image,0,0)
      images.set(id,g.getImageData(0,0,image.width,image.height))
    }
    liveTextures.set(mesh,images.get(id))
  }
  return result
}
function classify(mesh){
  const {index,attributes:{position,skinIndex,skinWeight}}=mesh.geometry
  const count=position.count
  const links=Array.from({length:count},(_,i)=>i),positions=new Map()
  function leader(i){
    while(i!==links[i]){links[i]=links[links[i]];i=links[i]}
    return i
  }
  const join=(a,b)=>{links[leader(a)]=leader(b)}
  const primary=[]
  for(let i=0;i<count;i++){
    const key=vec().fromBufferAttribute(position,i).toArray().map(n=>round(n*1e5)).join('|')
    if(positions.has(key))join(i,positions.get(key))
    positions.set(key,i)
    let main=0
    for(let j=1;j<4;j++)if(skinWeight.getComponent(i,j)>skinWeight.getComponent(i,main))main=j
    primary.push(mesh.skeleton.bones[skinIndex.getComponent(i,main)].name)
  }
  const faces=index.array
  for(let i=0;i<faces.length;i+=3){
    join(faces[i],faces[i+1]);join(faces[i],faces[i+2])
  }
  const counts=new Map()
  for(let i=0;i<faces.length;i+=3){
    const id=leader(faces[i]);counts.set(id,(counts.get(id)??0)+1)
  }
  return primary.map((bone,i)=>{
    if(bone.startsWith('Shield'))return 4
    if(bone==='BoneHead')return 2
    const n=counts.get(leader(i))
    if(n===80&&/Hand/.test(bone))return 3
    if(n===18&&/Spine/.test(bone))return 7
    if(/Bone(Arm|Shoulder)/.test(bone))return 1
    if(/Foot/.test(bone))return 6
    if(/ForeArm|Waist|Hand/.test(bone))return 5
    return 0
  })
}
const reference=new ReferenceMotion(await source(PLACEHOLDER_SC2.live),await source(PLACEHOLDER_SC2.fall))
function sample(index,time){
  reference.sample(index,time)
  reference.root.updateMatrixWorld(true)
  const joints={},chunks=[]
  reference.root.traverseVisible(node=>{
    if(!node.isMesh){
      if(/^(Root|Bone|Ref_Weapon|Shield)/.test(node.name))joints[node.name]=node.getWorldPosition(vec())
      return
    }
    const labels=classify(node)
    const {attributes:a,index}=node.geometry
    const points=labels.map((_,i)=>node.getVertexPosition(i,vec()).applyMatrix4(node.matrixWorld))
    const tri=[]
    for(let i=0;i<index.count;i+=3){
      const [a,b,c]=index.array.subarray(i,i+3)
      const tag=labels[b]===labels[c]?labels[b]:labels[a]
      tri.push({a,b,c,tag})
    }
    const normals=points.map(()=>vec())
    for(const {a,b,c} of tri){
      const normal=points[b].clone().sub(points[a]).cross(points[c].clone().sub(points[a])).normalize()
      for(const k of [a,b,c])normals[k].add(normal)
    }
    for(const n of normals)n.normalize()
    chunks.push({points,labels,normals,tri,uv:a.uv,texture:liveTextures.get(node)})
  })
  return {key:referenceClips[index].key,time,joints,chunks}
}
const poses=[sample(0,1.30),sample(1,.15),sample(2,11/60),sample(3,1.20)]
const views=[
  [poses[0],0,4],[poses[1],-75,5],[poses[2],-76,6],
  [poses[3],-67,20],[poses[0],-42,40],[poses[0],138,40]
]
function projection([pose,yaw,elevation]){
  const a=yaw*deg,b=elevation*deg
  const right=vec(cos(a),0,-sin(a)),eye=vec(sin(a)*cos(b),sin(b),cos(a)*cos(b))
  const up=eye.clone().cross(right)
  const transform=p=>vec(p.dot(right),-p.dot(up),p.dot(eye))
  const points=pose.chunks.flatMap(chunk=>chunk.points.map(transform))
  const x=points.map(p=>p.x),y=points.map(p=>p.y)
  const midX=(min(...x)+max(...x))/2,midY=(min(...y)+max(...y))/2
  return {transform,pose,yaw,elevation,midX,midY,x0:min(...x),x1:max(...x),y0:min(...y),y1:max(...y)}
}
const views2D=views.map(projection)
const metrics=views2D.map(({pose,yaw,elevation,transform,midX,midY,x0,x1,y0,y1})=>({
  source:pose.key,time:pose.time,yaw,elevation,width:x1-x0,height:y1-y0,
  positions:Object.fromEntries(Object.entries(pose.joints).map(([name,p])=>{
    const q=transform(p)
    return [name,[q.x-midX,q.y-midY,p.y]]
  })),
  faces:pose.chunks.map(c=>Object.fromEntries(parts.map((part,k)=>[part,c.tri.filter(f=>f.tag===k).length]))),
  foot:pose.chunks.flatMap(c=>c.points.filter((p,i)=>c.labels[i]===6)).sort((a,b)=>a.y-b.y)[0]?.toArray()
}))
await writeFile(resolve(out,'landmarks.json'),JSON.stringify(metrics,null,2))

// Orthographic CPU projector. Keep a second head depth buffer to trace
// the hidden helmet contour without moving the helmet or shoulder shell.
const pixel=260,sub=2,edge=780,N=edge*sub
function luminance(image,u,v){
  const {width:w,height:h,data}=image,x=u*(w-1),y=v*(h-1)
  const ix=Math.floor(x),iy=Math.floor(y),wx=x-ix,wy=y-iy
  const tone=i=>data[i]*.28+data[i+1]*.52+data[i+2]*.20
  const a=(iy*w+ix)*4,b=a+(ix+1<w?4:0),dy=iy+1<h?w*4:0
  return (tone(a)*(1-wx)+tone(b)*wx)*(1-wy)+(tone(a+dy)*(1-wx)+tone(b+dy)*wx)*wy
}
const palette=[[116,133,148],[35,99,202],[240,163,35],[81,98,114],[66,104,163],[91,106,120],[98,117,130],[119,134,151]]
function relief({pose,transform},px=pixel,dimension=N,markHelmet=true){
  const N=dimension,pixel=px
  const depth=new Float32Array(N*N).fill(-Infinity),mask=new Uint8Array(N*N)
  const light=new Float32Array(N*N),caps=new Uint8Array(N*N)
  const points=pose.chunks.flatMap(chunk=>chunk.points.map(transform))
  const xs=points.map(p=>p.x),ys=points.map(p=>p.y)
  const mid=vec((min(...xs)+max(...xs))/2,(min(...ys)+max(...ys))/2,0)
  function project(p){return transform(p).sub(mid).multiplyScalar(pixel*sub).add(vec(N/2,N/2,0))}
  const key=vec(-.42,-.75,.57).normalize(),half=key.clone().add(vec(0,0,1)).normalize()
  for(const chunk of pose.chunks){
    const pos=chunk.points.map(project),norm=chunk.normals.map(transform)
    const {texture,uv}=chunk
    for(const {a,b,c,tag} of chunk.tri){
      const p=pos[a],q=pos[b],r=pos[c]
      const x1=q.x-p.x,y1=q.y-p.y,x2=r.x-p.x,y2=r.y-p.y
      const det=x1*y2-x2*y1
      if(abs(det)<.001)continue
      const left=max(0,Math.ceil(min(p.x,q.x,r.x))),right=min(N-1,Math.floor(max(p.x,q.x,r.x)))
      const top=max(0,Math.ceil(min(p.y,q.y,r.y))),bottom=min(N-1,Math.floor(max(p.y,q.y,r.y)))
      const flat=q.clone().sub(p).cross(r.clone().sub(p)).normalize()
      if(flat.z<0)flat.negate()
      const [A,B,C]=[a,b,c].map(i=>{
        const n=norm[i].clone()
        if(n.dot(flat)<0)n.negate()
        return n.lerp(flat,tag===2?.08:.31).normalize()
      })
      const n=vec()
      for(let y=top;y<=bottom;y++)for(let x=left;x<=right;x++){
        const k=((x-p.x)*y2-(y-p.y)*x2)/det,j=((y-p.y)*x1-(x-p.x)*y1)/det,i=1-k-j
        if(k<-.000001||j<-.000001||i<-.000001)continue
        const at=y*N+x,z=p.z*i+q.z*k+r.z*j
        if(tag===2)caps[at]=1
        if(z<depth[at])continue
        n.copy(A).multiplyScalar(i).addScaledVector(B,k).addScaledVector(C,j).normalize()
        let grain=1
        if(texture&&uv){
          const u=clamp(uv.getX(a)*i+uv.getX(b)*k+uv.getX(c)*j)
          const v=clamp(uv.getY(a)*i+uv.getY(b)*k+uv.getY(c)*j)
          grain=.74+.65*clamp(luminance(texture,u,v)/156)
        }
        const spec=pow(max(n.dot(half),0),tag===2?21:46)
        depth[at]=z
        mask[at]=tag+1
        light[at]=(.61+.62*max(0,n.dot(key))+.10*max(-n.y,0))*grain+.28*spec
      }
    }
  }
  const rgba=new Uint8ClampedArray(N*N*4)
  for(let i=0;i<depth.length;i++){
    const id=mask[i]
    if(!id)continue
    const base=palette[id-1]
    let shade=light[i],outline=false,helmet=false,occlusion=0
    for(const d of [-1,1,-N,N]){
      if(!mask[i+2*d]||depth[i]-depth[i+2*d]>14)outline=true
      if(markHelmet&&caps[i]&&!caps[i+d*5]&&id!==3)helmet=true
      const z=depth[i+d*14]-depth[i]
      occlusion+=clamp((z-7)/28)
    }
    shade*=1-occlusion*.078
    const spec=clamp((shade-1.15)*.62)
    for(let c=0;c<3;c++){
      const value=base[c]*shade*(1-spec)+spec*242
      rgba[i*4+c]=helmet?[255,205,90][c]:outline?[29,49,67][c]:value
    }
    rgba[i*4+3]=255
  }
  const layer=createCanvas(N,N)
  layer.getContext('2d').putImageData(new ImageData(rgba,N,N),0,0)
  return layer
}

GlobalFonts.registerFromPath('/System/Library/Fonts/Hiragino Sans GB.ttc','Han')
GlobalFonts.registerFromPath('/System/Library/Fonts/Supplemental/DIN Alternate Bold.ttf','DIN')
const W=3168,H=2220
const sheet=createCanvas(W,H),g=sheet.getContext('2d')
const paper='#F1F2EF',text='#192f46',notes='#435d73',muted='#657b88',grid='#c2cdd0',blue='#1e57a7',fire='#da5b22',gold='#eaa624'
const fill=(x,y,w,h,c)=>{g.fillStyle=c;g.fillRect(x,y,w,h)}
function path(points,color,w=2,dash=[]){
  g.beginPath()
  for(const [x,y] of points)g.lineTo(x,y)
  g.lineJoin='round';g.lineCap='round';g.setLineDash(dash);g.lineWidth=w;g.strokeStyle=color;g.stroke();g.setLineDash([])
}
function circle(x,y,r,color,stroke=0){
  g.beginPath();g.arc(x,y,r,0,Math.PI*2)
  if(stroke){g.strokeStyle=color;g.lineWidth=stroke;g.stroke()}else{g.fillStyle=color;g.fill()}
}
function label(value,x,y,size,color=text,font='Han',align='left',bold=false){
  g.font=size+'px '+font
  g.textAlign=align;g.fillStyle=color
  if(bold){g.lineWidth=1.35;g.strokeStyle=color;g.strokeText(value,x,y)}
  g.fillText(value,x,y)
}
const row1=209,step=938
const data=[
  ['待机','正面','STAND   /   1.30 s','右手扣后握把，左手托护木。观察腕点与枪身的位置。'],
  ['跨步','右前侧','WALK   /   0.15 s','右靴贴近地面，左膝前送。留出护膝与枪身之间的空间。'],
  ['点射','右前侧','ATTACK   /   11/60 s','右肘后收，枪身低于肩峰。枪口沿角色前方伸出。'],
  ['倒地','右前斜视','DEATH   /   1.20 s','左手离开护木，右手仍握枪。盾板已脱离左肩。'],
  ['战场前视','右前斜俯 40°','STAND   /   1.30 s','观察盔顶露出量、双肩宽度及横枪投影。'],
  ['战场后视','左后斜俯 40°','STAND   /   1.30 s','观察背部双舱和左侧盾板的外轮廓。']
]
fill(0,0,W,H,paper)
fill(84,45,11,108,blue)
label('原模型 · 关键动作结构底图',122,103,60,text,'Han','left',true)
label('机枪兵　 /　 SC2 本地参考　 /　 原生骨架　 /　 统一比例正交投影',125,154,28,notes)
function swatch(x,color,title){
  fill(x,82,26,26,color);label(title,x+41,106,27,notes)
}
swatch(1865,blue,'肩部装甲')
swatch(2080,gold,'头盔')
circle(2267,94,12,fire);circle(2267,94,4,paper)
label('骨骼轴心',2294,106,27,notes)
path([[2482,94],[2530,94]],gold,4);label('受遮挡的盔缘',2550,106,27,notes)
label('M 12   /   POSE',3084,106,30,blue,'DIN','right')
path([[84,row1-12],[3084,row1-12]],text,3)
path([[84,row1+step-12],[3084,row1+step-12]],text,2)
for(const x of [1084,2084]){
  for(const row of [row1,row1+step])path([[x,row+20],[x,row+step-48]],grid,1.8)
}
const xbody=[0,4,0,0,0,0],ybody=[0,0,0,445,455,449]
for(const [i,view] of views2D.entries()){
  const row=i<3?row1:row1+step,x=84+(i%3)*1000
  const cx=x+500+xbody[i],cy=row+(i<3?761-view.y1*pixel+view.midY*pixel:ybody[i])
  const {pose,transform,midX,midY}=view
  const joint=name=>pose.joints[name]
  const xy=point=>{
    const p=transform(point)
    return [cx+(p.x-midX)*pixel,cy+(p.y-midY)*pixel]
  }
  const at=name=>xy(joint(name))
  const [title,angle,clock,comment]=data[i]
  label('0'+(i+1),x+30,row+61,42,blue,'DIN')
  label(title,x+108,row+59,35,text,'Han','left',true)
  label(angle,x+138+title.length*35,row+59,25,muted)
  label(clock,x+968,row+57,27,notes,'DIN','right')
  path([[x+30,row+91],[x+968,row+91]],grid,1.5)
  // Registration ticks, repeated at the same interval on all six views.
  for(const dx of [-350,350])for(const dy of [-300,-150,0,150,300]){
    path([[cx+dx-6,cy+dy],[cx+dx+6,cy+dy]],'#bbc7ca',1.5)
    path([[cx+dx,cy+dy-6],[cx+dx,cy+dy+6]],'#bbc7ca',1.5)
  }
  if(i<3)path([[x+60,row+761],[x+940,row+761]],'#adbdc4',1.5,[7,8])
  g.drawImage(relief(view),cx-edge/2,cy-edge/2,edge,edge)
  function jointMarker(name){
    const [a,b]=at(name)
    circle(a,b,12,text);circle(a,b,10.5,paper);circle(a,b,8,fire);circle(a,b,3,paper)
  }
  function chain(...names){
    const points=names.map(at)
    path(points,'#fffdf1db',7)
    path(points,fire,3.5)
    names.forEach(jointMarker)
  }
  function callout(target,side,y,caption,kind='joint'){
    const [a,b]=typeof target==='string'?at(target):xy(target)
    const height=row+y,outer=cx+side*464,inset=outer-side*(caption.length*26+15)
    const points=[[a,b],[inset-side*28,height],[inset,height]]
    path(points,'#fffdf2db',5)
    path(points,notes,2.2)
    if(kind==='joint')jointMarker(target)
    else if(kind==='socket'){
      circle(a,b,12,paper,4);circle(a,b,9,blue,3)
      path([[a-17,b],[a+17,b]],blue,2);path([[a,b-17],[a,b+17]],blue,2)
    }else{
      circle(a,b,7,paper);circle(a,b,4,blue)
    }
    label(caption,outer,height+9,25,text,'Han',side<0?'left':'right',true)
  }
  if(i===0){
    chain('BoneArmR','BoneForeArmR','BoneHandR')
    chain('BoneArmL','BoneForeArmL','BoneHandL')
    callout('BoneArmR',-1,185,'右肩')
    callout('BoneForeArmR',-1,338,'右肘')
    callout('BoneHandR',-1,500,'右腕')
    callout('BoneHandL',1,554,'左腕')
    callout('BoneHead',1,159,'头轴')
  }
  if(i===1){
    chain('BoneLegL','BoneCalfL','BoneFootL')
    chain('BoneLegR','BoneCalfR','BoneFootR')
    callout('BoneLegR',-1,418,'右髋')
    callout('BoneFootL',-1,555,'左踝')
    callout('BoneCalfL',1,531,'左膝')
    callout('BoneCalfR',1,643,'右膝')
    callout(vec(...metrics[i].foot),-1,720,'右靴底','part')
  }
  if(i===2){
    chain('BoneArmR','BoneForeArmR','BoneHandR')
    chain('BoneArmL','BoneForeArmL','BoneHandL')
    callout('BoneArmR',-1,233,'右肩')
    callout('BoneForeArmR',-1,337,'右肘')
    callout('BoneHandR',-1,486,'右腕')
    callout('Ref_Weapon',1,359,'枪口','socket')
    callout('BoneHandL',1,506,'左腕')
  }
  if(i===3){
    chain('BoneArmR','BoneForeArmR','BoneHandR')
    chain('BoneArmL','BoneForeArmL','BoneHandL')
    chain('BoneLegR','BoneCalfR','BoneFootR')
    callout('BoneHandL',1,178,'左腕')
    callout('BoneHandR',-1,650,'右腕')
    callout('BoneCalfR',-1,543,'右膝')
    callout('Shield02',1,469,'盾板轴','joint')
  }
  if(i===4){
    callout('BoneArmR',-1,285,'右肩')
    callout('BoneHead',1,188,'头轴')
    callout('Ref_Weapon',1,448,'枪口','socket')
  }
  if(i===5){
    callout('BoneArmR',1,166,'右肩')
    callout('Shield',-1,334,'盾板轴')
    callout('BoneFootL',-1,684,'左踝')
  }
  path([[x+30,row+820],[x+968,row+820]],grid,1.5)
  label(comment,x+32,row+877,26,notes)
}
path([[84,2080],[3084,2080]],text,2)
label('读图　 /　 左右以角色自身为准。腕点标出骨骼轴心，不等于手掌握点。被遮挡的关节仍投影在图上。',86,2145,27,notes)
label('PLACEHOLDER_SC2    •    MARINE    /    MARINEDEATHEX1',3084,2145,24,muted,'DIN','right')
await writeFile(resolve(out,'Marine-12-Reference-Poses.png'),sheet.toBuffer('image/png'))
// Matching camera for the art director's full-body pose guide. Separate
// from the panel above so no annotation obscures the support hand.
for(const [name,yaw,el] of [['Stand',.39/deg,.135/deg],['Face',0,0],['Side',-90,0],['Rear',180,0]]){
  const panel=relief(projection([poses[0],yaw,el]),410,2400,false)
  await writeFile(resolve(out,'Marine-12-Reference-'+name+'.png'),panel.toBuffer('image/png'))
}
reference.dispose()
