// PLACEHOLDER_SC2. One local source pose, drawn with the B2 project mesh.
// No source mesh, animation or texture is written to production assets.
import {readFile,writeFile,mkdir} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {createCanvas,GlobalFonts,ImageData} from '@napi-rs/canvas'
import {Matrix3,Vector3} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {Marine12Stage,Marine12Motion} from '../../../showcase/units/marine12.mjs'
import {PLACEHOLDER_SC2} from '../../../showcase/units/sc2-reference.mjs'
import {localRig} from './local-rig.mjs'

const path='assets/units/marine/12/Marine-12-B2.glb'
const dir='output/Marine-12/CP5/body'
const hash=raw=>createHash('sha256').update(raw).digest('hex')
const {abs,ceil,floor,min,max,hypot,round}=Math
const vec=()=>new Vector3()
const mm=p=>p.multiplyScalar(1000).toArray()
const origin=m=>mm(vec().setFromMatrixPosition(m))
const r=x=>round(x*1000)/1000
const rounded=p=>p.map(r)
const delta=(p,q)=>p.map((x,i)=>x-q[i])
const span=(p,q)=>hypot(...delta(p,q))
const raw=await readFile(path)
const gltf=await new GLTFLoader().parseAsync(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.length),'')
const ref=await localRig()
const stage=new Marine12Stage(gltf)
const b2=stage.meshes[0].skeleton
const motion=new Marine12Motion(stage,ref)
const time=1.3
ref.sample(0,time)
ref.root.updateMatrixWorld(true)
motion.sample('Stand',time,false)
stage.root.updateMatrixWorld(true)
const reference=[]
ref.live.root.traverse(o=>{if(o.isSkinnedMesh)reference.push(o)})
const sc=reference[0].skeleton,pose=stage.meshes[0].skeleton

// In B2 the carry pose is the GLB bind. The original source's inverse binds
// instead describe the unposed skeleton. Do not label a projected arm as a bone.
const bind={},carry={},now={},tree={}
for(const [i,b] of b2.bones.entries()){
  const j=sc.bones.findIndex(item=>item.name===b.name)
  bind[b.name]=origin(ref.live.root.matrixWorld.clone().multiply(sc.boneInverses[j].clone().invert()))
  carry[b.name]=origin(b2.boneInverses[i].clone().invert())
  now[b.name]=origin(pose.bones[i].matrixWorld)
  tree[b.name]=b.parent?.isBone?b.parent.name:null
}
let ground=Infinity,crown=-Infinity
for(const o of reference){
  const {position,skinWeight,skinIndex}=o.geometry.attributes
  for(let i=0;i<position.count;i++){
    let slot=0
    for(let k=1;k<4;k++)if(skinWeight.getComponent(i,k)>skinWeight.getComponent(i,slot))slot=k
    const name=o.skeleton.bones[skinIndex.getComponent(i,slot)].name
    if(!/^Bone(Head|Foot[RL])$/.test(name))continue
    const y=o.getVertexPosition(i,vec()).applyMatrix4(o.matrixWorld).y*1000
    if(name==='BoneHead')crown=max(crown,y)
    else ground=min(ground,y)
  }
}
const H=crown-ground
const datum=[now.BoneWaist[0],ground,now.BoneWaist[2]]
const rel=p=>delta(p,datum)
const xyz=p=>Object.fromEntries(Object.entries(p).map(([name,q])=>[name,rounded(q)]))
const names=gltf.parser.json.meshes.map(mesh=>mesh.name)
const hide=new Set(['rifle','shield','mount'])
const chunks=[],ownership={}
const rotateNormal=new Matrix3()
for(const obj of stage.meshes){
  const id=gltf.parser.associations.get(obj).meshes
  const name=names[id]
  const {geometry,material}=obj
  const a=geometry.attributes,ix=geometry.index.array
  const p=[],normal=[],colors=[]
  let slot=-1
  // The fitting model assigns each vertex to a single rigid joint.
  for(let i=0;i<a.position.count;i++){
    const bone=a.skinIndex.getX(i)
    if(slot!==bone){
      slot=bone
      const mat=obj.matrixWorld.clone().multiply(obj.bindMatrixInverse)
        .multiply(pose.bones[slot].matrixWorld).multiply(pose.boneInverses[slot]).multiply(obj.bindMatrix)
      rotateNormal.getNormalMatrix(mat)
    }
    p.push(rel(mm(obj.getVertexPosition(i,vec()).applyMatrix4(obj.matrixWorld))))
    normal.push(vec().fromBufferAttribute(a.normal,i).applyNormalMatrix(rotateNormal).toArray())
    colors.push([a.color.getX(i),a.color.getY(i),a.color.getZ(i)].map((v,d)=>{
      const c=v*material.color.toArray()[d]
      return 255*(c<=.0031308?12.92*c:1.055*c**(1/2.4)-.055)
    }))
  }
  ownership[name]=pose.bones[slot].name
  chunks.push({name,id:id+1,p,normal,colors,ix,material:material.name})
}

function box(match){
  const low=[Infinity,Infinity,Infinity],high=low.map(x=>-x)
  let faces=0
  for(const {p,ix,name} of chunks){
    if(!match(name))continue
    faces+=ix.length/3
    for(const pt of p)for(let i=0;i<3;i++){
      low[i]=min(low[i],pt[i]);high[i]=max(high[i],pt[i])
    }
  }
  const size=delta(high,low)
  return {faces,min:rounded(low),max:rounded(high),size:rounded(size),per1000:rounded(size.map(v=>v*1000/H))}
}
const parts=Object.fromEntries(names.map(name=>[name,box(k=>k===name)]))
const torso=k=>['pack','collar','breast'].includes(k)
const waist=k=>['hips','belt','hipR','hipL'].includes(k)
const groups={
  body:box(k=>!hide.has(k)),all:box(()=>true),
  bothShoulders:box(k=>k.startsWith('pauldron')),waistAndHips:box(waist),
  upperTorso:box(torso),upperAndLowerTorso:box(k=>waist(k)||torso(k)),
  solesAndBoots:box(k=>k.startsWith('boot'))
}
const section=(y,match)=>{
  const low=[Infinity,y,Infinity],high=[-Infinity,y,-Infinity]
  let count=0
  for(const {p,ix,name} of chunks){
    if(!match(name))continue
    for(let k=0;k<ix.length;k+=3)for(let e=0;e<3;e++){
      const a=p[ix[k+e]],b=p[ix[k+(e+1)%3]]
      if((a[1]>y)===(b[1]>y))continue
      const f=(y-a[1])/(b[1]-a[1])
      count++
      for(const d of [0,2]){
        const x=a[d]+f*(b[d]-a[d])
        low[d]=min(low[d],x);high[d]=max(high[d],x)
      }
    }
  }
  return {height:r(y),min:rounded(low),max:rounded(high),size:rounded(delta(high,low)),intersections:count}
}
const sections={chest:section(H*.78,torso),waist:section(rel(now.BoneWaist)[1],k=>waist(k)||torso(k))}
const skeleton={}
for(const [child,parent] of Object.entries(tree)){
  if(!parent)continue
  const [x,y,z]=delta(now[child],now[parent])
  skeleton[child]={
    parent,sourceBind3d:r(span(bind[child],bind[parent])),b2Carry3d:r(span(carry[child],carry[parent])),
    stand3d:r(hypot(x,y,z)),standXY:r(hypot(x,y)),standYZ:r(hypot(y,z)),standDelta:rounded([x,y,z])
  }
}
const paired={}
for(const bone of ['BoneShoulder','BoneArm','BoneForeArm','BoneHand','BoneHip','BoneLeg','BoneCalf','BoneFoot']){
  const pair=j=>delta(j[bone+'L'],j[bone+'R'])
  paired[bone]={bindX:r(pair(bind)[0]),bind3d:r(hypot(...pair(bind))),carry3d:r(hypot(...pair(carry))),
    standX:r(pair(now)[0]),stand3d:r(hypot(...pair(now))),standDelta:rounded(pair(now))}
}
const landmark={
  overallBodyHeight:groups.body.size[1],crown:parts.helmet.max[1],backCrown:parts.pack.max[1],
  neckRimPeak:parts.collar.max[1],headToCollarLevelOverlap:r(parts.collar.max[1]-parts.helmet.min[1])
}
for(const s of ['R','L']){
  const shoulder=parts['pauldron'+s],boot=parts['boot'+s],ankle=rel(now['BoneFoot'+s])
  landmark[s]={
    shoulderLevel:shoulder.max[1],
    crownOverShoulder:r(landmark.crown-shoulder.max[1]),
    shoulderAboveAxis:r(shoulder.max[1]-rel(now['BoneArm'+s])[1]),
    ankleHeight:r(ankle[1]),bottom:boot.min[1],ankleToBottom:r(ankle[1]-boot.min[1]),
    bootBoundsCentreXZ:rounded([(boot.min[0]+boot.max[0])/2,(boot.min[2]+boot.max[2])/2])
  }
}
const report={
  body:{file:path,sha256:hash(raw),source:'PLACEHOLDER_SC2',sourceSha256:hash(await readFile(PLACEHOLDER_SC2.live)),
    pose:'Stand',seconds:time,hidden:[...hide],H_mm:r(H),datum:rounded(datum)},
  method:[
    '长度单位为毫米。SC2 原生 Stand 第 1.30 秒，共用关节对象和展示台标尺。姿势含原持枪手势，只隐藏枪、短盾和盾座。',
    '世界 +X 为角色左，+Y 向上，+Z 向前。包络坐标原点为腰轴的地面投影。地平取同帧 SC2 双靴最低点，H 为该点至原模盔顶，排除背包、枪盾。B2 未另行缩放或重新落地。',
    'sourceBind3d 取 SC2 逆绑定矩阵还原的父子关节世界距离；b2Carry3d 取 B2 文件的持枪装配逆绑定；stand3d 取同帧驱动矩阵。standX 为左右轴横距，standXY、standYZ 是单段的正侧投影长。',
    '肩轴采用 BoneArm，髋轴采用 BoneLeg，即上臂及大腿的近端，不用胸中共点的 BoneShoulder 或骨盆下的 BoneHip。左右均以角色自身为准。',
    '包络在蒙皮后求轴向最小与最大值，数组依次为 X、Y、Z。胸截面为 0.78H，取胸甲、背包和领圈三角形的水平交点；腰截面过腰轴，另含髋甲和腰带。',
    '靴底为 boot 分件最低点。头盔与领圈在高度方向可有重叠，不能用该差值断言三维相交。盔缘遮挡量取可见最前层和头盔单独投影的同像素覆盖差。'
  ],
  hierarchy:tree,owners:ownership,sourceBindWorld:xyz(bind),b2CarryWorld:xyz(carry),standWorld:xyz(now),
  standRelative:xyz(Object.fromEntries(Object.entries(now).map(([k,v])=>[k,rel(v)]))),
  skeleton,paired,landmark,groups,sections,parts,
  proposal:['高低模共用关节层级、骨长、装配空间与足底接触位置。','维持已看样肩冠、低背桥和 B2 胫甲外轮廓。','领口、头盔和肩甲需看转头、跨步与点射极限。单帧覆盖不代表碰撞或动态验收。']
}
await mkdir(dir,{recursive:true})

// Orthographic software projection of the posed triangles. The isolated
// helmet buffer is kept even where the shoulder is nearer to the viewer.
const W=3000,height=1900,ss=2,S=898/H,bottom=1195,w=832*ss,h=955*ss
const planes=[
 {title:'正面',key:'front',cx:567,map:([x,y,z])=>[x,-y,z]},
 {title:'角色右侧',key:'right',cx:1455,map:([x,y,z])=>[z,-y,-x]},
 {title:'背面',key:'rear',cx:2400,map:([x,y,z])=>[-x,-y,-z]}
]
function render(plane){
  const z=new Float32Array(w*h).fill(-1e7),id=new Uint8Array(w*h)
  const hp=new Float32Array(w*h).fill(-1e7),gold=new Uint8Array(w*h)
  const pixels=new Uint8ClampedArray(w*h*4)
  for(const chunk of chunks){
    if(hide.has(chunk.name))continue
    const head=chunk.name==='helmet',isGold=chunk.material==='gold'
    const {colors:rgb,ix}=chunk
    const pts=chunk.p.map(p=>{
      const [x,y,z]=plane.map(p)
      return [w*.5+x*S*ss,h-ss*20+y*S*ss,z]
    })
    const norms=chunk.normal.map(plane.map)
    for(let t=0;t<ix.length;t+=3){
      const i=ix[t],j=ix[t+1],k=ix[t+2]
      const [x,y,d]=pts[i],[a,b,c]=pts[j],[u,v,f]=pts[k]
      const x1=a-x,x2=u-x,y1=b-y,y2=v-y,det=x1*y2-x2*y1
      if(abs(det)<1e-7)continue
      const loX=max(1,ceil(min(x,a,u))),hiX=min(w-2,floor(max(x,a,u)))
      const loY=max(1,ceil(min(y,b,v))),hiY=min(h-2,floor(max(y,b,v)))
      const na=norms[i],nb=norms[j],nc=norms[k],ca=rgb[i],cb=rgb[j],cc=rgb[k]
      for(let r1=loY;r1<=hiY;r1++)for(let s=loX;s<=hiX;s++){
        const q=((s-x)*y2-(r1-y)*x2)/det
        if(q<0||q>1)continue
        const l=(x1*(r1-y)-y1*(s-x))/det,o=1-l-q
        if(l<0||o<0)continue
        const depth=d*o+c*q+f*l,p=r1*w+s
        if(head&&depth>hp[p]){hp[p]=depth;gold[p]=isGold?1:0}
        if(depth<z[p])continue
        z[p]=depth
        id[p]=chunk.id
        const nx=na[0]*o+nb[0]*q+nc[0]*l,ny=na[1]*o+nb[1]*q+nc[1]*l,nz=na[2]*o+nb[2]*q+nc[2]*l
        const inv=1/max(1e-5,hypot(nx,ny,nz))
        const sun=max(-.55,(-.45*nx-.66*ny+.60*nz)*inv)
        const shine=max(0,(-.226*nx-.367*ny+.902*nz)*inv)
        const edge=max(0,(.7*nx-.65*ny-.25*nz)*inv)
        const brightness=.81+.42*sun+.075*edge
        const glint=(isGold?142:51)*shine**(isGold?36:16)+37*edge**3+4
        const g=p*4
        for(let channel=0;channel<3;channel++)
          pixels[g+channel]=(ca[channel]*o+cb[channel]*q+cc[channel]*l)*brightness+glint
        pixels[g+3]=255
      }
    }
  }
  const headId=names.indexOf('helmet')+1
  let total=0,visible=0,goldTotal=0,goldVisible=0
  const blocked={}
  const near=[-1,1,-w,w]
  const around=[-3,3,-3*w,3*w,-2*w+2,2*w+2,-2*w-2,2*w-2]
  for(let i=0;i<w*h;i++){
    const head=hp[i]>-1e6
    if(head){
      total++;goldTotal+=gold[i]
      if(id[i]===headId){visible++;goldVisible+=gold[i]}
      else {
        const name=names[id[i]-1]
        blocked[name]=(blocked[name]??0)+1
      }
    }
    if(!id[i])continue
    const offset=i*4
    if(around.some(t=>id[i+t]===0)){
      pixels.set([25,48,62,255],offset)
    }else{
      let dim=1
      for(const t of near){
        if(z[i+t]-z[i]>15||id[i]!==id[i+t])dim*=.8
        if(z[i+14*t]-z[i]>65)dim*=.94
      }
      for(let d=0;d<3;d++)pixels[offset+d]*=dim
    }
    if(head&&around.some(t=>hp[i+t]<-1e6)&&id[i]!==headId)
      pixels.set([255,199,96,255],offset)
  }
  const pct=(v,den=total)=>den?r(100*v/den):null
  const coverage={
    samplePxPerMm:r(ss*S),helmetPixels:total,helmetVisible:visible,helmetVisiblePct:pct(visible),
    goldPixels:goldTotal,goldVisible,goldVisiblePct:pct(goldVisible,goldTotal),blockedPixels:blocked,
    blockedPct:Object.fromEntries(Object.entries(blocked).map(([k,n])=>[k,pct(n)]))
  }
  const layer=createCanvas(w,h)
  layer.getContext('2d').putImageData(new ImageData(pixels,w,h),0,0)
  return {layer,coverage}
}
const cards=planes.map(render)
report.helmetProjection=Object.fromEntries(planes.map((p,i)=>[p.key,cards[i].coverage]))
await writeFile(dir+'/body.json',JSON.stringify(report,null,2)+'\n')

GlobalFonts.registerFromPath('/System/Library/Fonts/Hiragino Sans GB.ttc','Han')
GlobalFonts.registerFromPath('/System/Library/Fonts/Menlo.ttc','Mono')
const canvas=createCanvas(W,height),g=canvas.getContext('2d')
const paper='#f1f2ef',ink='#142e43',blue='#21598d',ochre='#aa521b',orange='#d76323'
const gray='#506b7c',grid='#b4c4c8',bone='#fff6e3'
const fmt=x=>Number(x).toFixed(1)
function line(x,y,a,b,c=grid,d=1.5,dash=[]){
  g.strokeStyle=c;g.lineWidth=d;g.beginPath()
  g.setLineDash(dash);g.moveTo(x,y);g.lineTo(a,b);g.stroke();g.setLineDash([])
}
function text(label,x,y,size=27,col=ink,align='left',bold=false,mono=false){
  g.fillStyle=col;g.textAlign=align;g.textBaseline='middle'
  g.font=(bold?'700 ':'500 ')+size+'px '+(mono?'Mono':'Han')
  g.fillText(label,x,y)
}
function ring(x,y,r,fill,edge=null,w=1){
  g.fillStyle=fill;g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fill()
  if(edge){g.strokeStyle=edge;g.lineWidth=w;g.stroke()}
}
function pivot(p){
  ring(...p,8.8,paper,ink,1.15);ring(...p,6.9,orange);ring(...p,2.7,paper)
}
function label(p,x,y,word,side='left'){
  const e=x+(side==='left'?-12:12)
  const corner=e+(side==='left'?-24:24)
  for(const [color,w] of [[paper,5.1],[ink,1.85]]){
    line(...p,corner,y,color,w)
    line(corner,y,e,y,color,w)
  }
  ring(...p,4.7,ink,paper,1.5)
  text(word,x,y,26,ink,side,true)
}
function project(view,p){
  const [x,y]=planes[view].map(p)
  return [planes[view].cx+x*S,bottom+y*S]
}
function point(view,name){return project(view,rel(now[name]))}
function skeletonOverlay(view,sides){
  const chain=[]
  for(const s of sides){
    chain.push(['BoneArm'+s,'BoneForeArm'+s,'BoneHand'+s],['BoneLeg'+s,'BoneCalf'+s,'BoneFoot'+s])
  }
  if(view===0)chain.push(['BoneArmR','BoneShoulderR','BoneArmL'],
    ['BoneLegR','BoneHipR','BoneLegL'],['BoneHead','BoneSpine02','BoneWaist','BoneHipR'])
  const pairs=chain.flatMap(links=>links.slice(1).map((name,j)=>[point(view,links[j]),point(view,name)]))
  for(const [color,w] of [[bone,5],[orange,2.4]])for(const [p,q] of pairs)line(...p,...q,color,w)
  const key=new Set(['BoneHead','BoneWaist',...chain.flat()])
  for(const name of key)if(!name.startsWith('BoneShoulder')&&!name.startsWith('BoneHip'))
    pivot(point(view,name))
}
function projectPeak(view,name,axis=p=>p[1]){
  const peak=chunks.filter(c=>c.name===name).flatMap(c=>c.p).reduce((p,q)=>axis(p)>axis(q)?p:q)
  return project(view,peak)
}

g.fillStyle=paper;g.fillRect(0,0,W,height)
g.imageSmoothingEnabled=true;g.imageSmoothingQuality='high'
text('机枪兵 12 B2',83,76,59,ink,'left',true)
line(528,45,528,104,grid,2)
text('高低模共用身体结构',578,76,53,ink,'left',true)
text('三向等尺正投影。隐藏枪、盾和盾座，保留双手的持枪姿势。单位为毫米。',86,148,29,gray)
text('STAND    /    1.30 s',2913,73,33,blue,'right',true,true)
pivot([1940,148]);text('关节轴心',1966,148,26,ink,'left',true)
line(2225,149,2277,149,'#e6a435',5);text('被遮挡的盔缘',2296,148,26,ink,'left',true)
text('检查点 5 · 待确认',2916,148,26,ochre,'right',true)
line(83,201,2917,201,ink,2.5)

const y=level=>bottom-level*S
for(let i=0;i<=20;i++){
  const v=y(i*H/20)
  line(i%2?169:155,v,184,v,gray,1.5)
  if(i%2===0){
    line(184,v,2803,v,'#c5d0d1',1.1,[9,9])
    text(String(i*50),141,v,22,gray,'right',false,true)
  }
}
text('H ‰',94,246,24,gray,'left',true)
line(184,y(H),184,bottom,gray,1.8)
for(const [i,projection] of planes.entries()){
  const x=projection.cx
  text(projection.title,x,249,34,ink,'center',true)
  line(x,280,x,bottom,grid,1.3,[18,6,3,6])
}
for(const [label,h1] of [['胸截面',sections.chest.height],['腰轴面',sections.waist.height]]){
  line(184,y(h1),2797,y(h1),'#7191a3',1.8,[15,9])
  text(label,2816,y(h1),25,blue,'left',true)
}
for(const [i,view] of planes.entries())
  g.drawImage(cards[i].layer,view.cx-w/(2*ss),bottom+20-h/ss,w/ss,h/ss)
skeletonOverlay(0,'RL')
skeletonOverlay(1,'R')
line(184,bottom,2917,bottom,ink,2.5)
label(projectPeak(0,'pauldronR'),329,280,'右肩峰','right')
label(projectPeak(0,'pauldronL'),793,280,'左肩峰')
label(point(1,'BoneHead'),1694,302,'头轴')
pivot(point(1,'BoneHead'))
label(point(1,'BoneArmR'),1218,407,'上臂轴','right')
pivot(point(1,'BoneArmR'))
label(projectPeak(2,'pack'),2173,307,'背桥','right')
label(projectPeak(2,'hips',p=>-p[2]),2760,742,'髋甲')
const {front,right,rear}=report.helmetProjection
for(const [i,v] of [front,right,rear].entries()){
  text('头盔可见 '+fmt(v.helmetVisiblePct)+'%',planes[i].cx,1240,27,blue,'center',true)
}
line(83,1282,2917,1282,ink,2.3)
for(const x of [1033,2014])line(x,1318,x,1771,grid,1.5)
function table(x,w,title,sub,rows){
  text(title,x,1342,34,ink,'left',true)
  text(sub,x+w,1342,23,gray,'right')
  line(x,1386,x+w,1386,grid,1.8)
  for(const [i,[label,a,b]] of rows.entries()){
    const y0=1419+i*55
    const numeric=/^[0-9]/.test(a)
    if(!numeric&&i>0)line(x,y0-28,x+w,y0-28,grid,1.6)
    text(label,x,y0,26,ink,'left',!numeric)
    text(a,x+w-228,y0,26,numeric?blue:gray,'right',!numeric,numeric)
    text(b,x+w,y0,26,numeric?ink:gray,'right',!numeric,numeric)
    if(i!==rows.length-1)line(x,y0+27,x+w,y0+27,'#ced9da',1.25)
  }
}
table(90,881,'绑定骨长与当帧高差','左右以角色自身为准',[
  ['三维绑定实长','右','左'],
  ...[['上臂','BoneForeArm'],['前臂','BoneHand'],['大腿','BoneCalf'],['小腿','BoneFoot']].map(([name,key])=>
    [name,fmt(skeleton[key+'R'].sourceBind3d),fmt(skeleton[key+'L'].sourceBind3d)]),
  ['盔顶高出肩峰 · 当帧',fmt(landmark.R.crownOverShoulder),fmt(landmark.L.crownOverShoulder)],
  ['踝轴至靴底 · 当帧',fmt(landmark.R.ankleToBottom),fmt(landmark.L.ankleToBottom)]
])
table(1094,860,'同帧横距与外廓','肩壳含护片，髋甲含腰带',[
  ['正面横向投影','两轴横距','组合外宽'],
  ['上臂轴 / 肩壳',fmt(paired.BoneArm.standX),fmt(groups.bothShoulders.size[0])],
  ['大腿轴 / 腰髋',fmt(paired.BoneLeg.standX),fmt(groups.waistAndHips.size[0])],
  ['躯干与背包','左右宽','前后深'],
  ['胸背截面 · 0.78 H',fmt(sections.chest.size[0]),fmt(sections.chest.size[2])],
  ['腰轴水平截面',fmt(sections.waist.size[0]),fmt(sections.waist.size[2])],
  ['背包整体外廓',fmt(parts.pack.size[0]),fmt(parts.pack.size[2])]
])
text('建议共用的形体',2075,1342,34,ink,'left',true)
line(2075,1386,2912,1386,grid,1.8)
text('保留原骨长和左右差异，两档共用肩座、踝轴和靴底。',2075,1424,26)
text('本帧整身宽 '+fmt(groups.body.size[0])+'、高 '+fmt(groups.body.size[1])+'，背桥低于盔顶 '+fmt(landmark.crown-landmark.backCrown)+'。',2075,1474,26)
text('待看 · 盔缘与肩甲',2075,1546,29,ochre,'left',true)
text('正面领圈遮住头盔 '+fmt(front.blockedPct.collar)+'%，右侧肩甲遮住 '+fmt(right.blockedPct.pauldronR)+'%。',2075,1603,26)
text('右侧金面罩仍可见 '+fmt(right.goldVisiblePct)+'%，需另看转头和举枪。',2075,1655,26)
text('左靴底高出右靴 '+fmt(landmark.L.bottom-landmark.R.bottom)+'，需在连续步态中核对接地。',2075,1734,25,gray)
line(84,1803,2916,1803,ink,2)
text('H = '+fmt(H)+' mm，取 SC2 同帧脚底至盔顶。头盔可见率按完整头盔单独投影计算，包含外壳。重叠不能判定穿模。',86,1852,25,gray)
text('原生待机 · 离线结构量测',2915,1852,24,gray,'right')
await writeFile(dir+'/body.png',canvas.toBuffer('image/png'))
motion.dispose();stage.dispose();ref.dispose()
