// PLACEHOLDER_SC2 • Local reference measurements, not a production asset.
// Run with Node from the project root. All units below are millimetres.
import {readFile,writeFile,mkdir} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {createCanvas, GlobalFonts, ImageData} from '@napi-rs/canvas'
import {Vector3} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {localRig} from './local-rig.mjs'
import {Marine12Stage,Marine12Motion} from '../../../showcase/units/marine12.mjs'
import {PLACEHOLDER_SC2} from '../../../showcase/units/sc2-reference.mjs'

const file = new URL('../../../../assets/units/marine/12/Marine-12-B.glb',import.meta.url)
const out = new URL('../../../../output/Marine-12/B2/',import.meta.url)
const bytes=await readFile(file)
const ref=await localRig()
const asset=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'')
const stage=new Marine12Stage(asset),motion=new Marine12Motion(stage,ref)
const time=1.30
ref.sample(0,time)
ref.root.updateMatrixWorld(true)
motion.sample('Stand',time,false)
stage.root.updateMatrixWorld(true)
const vec=()=>new Vector3()
const mm=p=>p.multiplyScalar(1000).toArray()
const {abs,min,max,hypot,round,ceil,floor}=Math
const dec=(x,n=2)=>round(x*10**n)/10**n
const pretty=a=>a.map(x=>dec(x))
const bones={}
ref.live.root.traverse(node=>{
  if(node.isBone && /^(Root|Bone|Shield$|Ref_Weapon)/.test(node.name))
    bones[node.name]=mm(node.getWorldPosition(vec()))
})

// Split connected components on the source bind positions. The gun and
// the right palm are both driven by BoneHandR, but form separate islands.
function sourceLabels(node){
  const {position:p,skinIndex:j,skinWeight:w}=node.geometry.attributes
  const faces=node.geometry.index.array
  const parent=Array.from({length:p.count},(_,i)=>i),seams=new Map(),main=[]
  const leader=i=>{
    while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i]}
    return i
  }
  const join=(a,b)=>parent[leader(a)]=leader(b)
  for(let i=0;i<p.count;i++){
    const key=vec().fromBufferAttribute(p,i).toArray().map(x=>round(x*1e5)).join('/')
    if(seams.has(key))join(i,seams.get(key))
    seams.set(key,i)
    let slot=0
    for(let k=1;k<4;k++)if(w.getComponent(i,k)>w.getComponent(i,slot))slot=k
    main.push(node.skeleton.bones[j.getComponent(i,slot)].name)
  }
  for(let k=0;k<faces.length;k+=3){
    join(faces[k],faces[k+1]);join(faces[k],faces[k+2])
  }
  const sizes=new Map()
  for(let k=0;k<faces.length;k+=3){
    const id=leader(faces[k]);sizes.set(id,(sizes.get(id)??0)+1)
  }
  return main.map((name,i)=>{
    const count=sizes.get(leader(i)),side=name.at(-1)
    if(name==='Shield')return 'shield'
    if(count===80&&name==='BoneHandR')return 'rifle'
    if(count===18&&name==='BoneSpine02')return 'bridge'
    if(name==='BoneHead')return 'helmet'
    if(name.startsWith('BoneSpine'))return 'trunk'
    if(/^Bone(Shoulder|Arm)/.test(name))return 'upper'+side
    if(name.startsWith('BoneForeArm'))return 'cuff'+side
    if(name.startsWith('BoneHand'))return 'grip'+side
    if(name.startsWith('BoneLeg'))return 'thigh'+side
    if(name.startsWith('BoneCalf'))return 'shin'+side
    if(name.startsWith('BoneFoot'))return 'boot'+side
    if(/^Bone(Waist|Hip)/.test(name))return 'pelvis'
    throw Error('Unknown body joint '+name)
  })
}
function read(root,isSource){
  const pts=[],groups=[],triangles=[],counts={}
  root.traverseVisible(node=>{
    if(!node.isSkinnedMesh)return
    const group=isSource?null:asset.parser.json.meshes[asset.parser.associations.get(node).meshes].name
    const start=pts.length
    const g=node.geometry, count=g.attributes.position.count
    const ids=isSource?sourceLabels(node):Array(count).fill(group)
    for(let i=0;i<count;i++){
      pts.push(mm(node.getVertexPosition(i,vec()).applyMatrix4(node.matrixWorld)))
      groups.push(ids[i])
    }
    const idx=g.index.array
    for(let i=0;i<idx.length;i+=3){
      const a=idx[i],b=idx[i+1],c=idx[i+2]
      const part=ids[b]===ids[c]?ids[b]:ids[a]
      triangles.push([a+start,b+start,c+start,part])
      counts[part]=(counts[part]??0)+1
    }
  })
  return {pts,groups,triangles,counts}
}
const models={sc2:read(ref.live.root,true),b12:read(stage.root,false)}
const body=k=>!['rifle','shield','mount'].includes(k)
const arm=k=>/^(upper|pauldron|bicep|cuff|grip)/.test(k)
const trunk=k=>/^(bridge|trunk|pack|collar|breast)$/.test(k)
const hip=k=>/^(pelvis|hips|hipR|hipL|belt)$/.test(k)
const leg=k=>/^(thigh|shin)/.test(k)
const filters={
  body,equipped:()=>true,helmet:k=>k==='helmet',
  upperWithShoulders:k=>/^(upper|bicep|pauldron)/.test(k),
  shouldersOnlyB:k=>k.startsWith('pauldron'),chestBack:trunk,
  bridgeOnlySource:k=>k==='bridge',packOnlyB:k=>k==='pack',collarOnlyB:k=>k==='collar',
  chestOnlyB:k=>k==='breast',waistAndHips:hip,allArms:arm,legsWithoutBoots:leg,
  bothBoots:k=>k.startsWith('boot'),rifle:k=>k==='rifle',shield:k=>k==='shield',
  shieldWithMount:k=>k==='mount'||k==='shield'
}
for(const s of ['R','L']){
  const side=match=>k=>k.endsWith(s)&&match(k)
  for(const [label,match] of Object.entries({
    arm:arm,upperWithShoulder:filters.upperWithShoulders,shoulderOnlyB:filters.shouldersOnlyB,
    forearmAndHand:k=>/^(cuff|grip)/.test(k),forearm:k=>k.startsWith('cuff'),
    hand:k=>k.startsWith('grip'),leg:leg,thigh:k=>k.startsWith('thigh'),
    shin:k=>k.startsWith('shin'),boot:k=>k.startsWith('boot')
  }))filters[label+s]=side(match)
}
function bounds(points){
  if(!points.length)return null
  const lo=[Infinity,Infinity,Infinity],hi=lo.map(()=>-Infinity)
  for(const p of points)for(let i=0;i<3;i++){
    lo[i]=min(lo[i],p[i]);hi[i]=max(hi[i],p[i])
  }
  return {lo,hi,size:hi.map((x,i)=>x-lo[i])}
}
function sample({pts,groups},match){
  return bounds(pts.filter((p,i)=>match(groups[i])))
}
const refBounds=sample(models.sc2,body),H=sample(models.sc2,filters.helmet).hi[1]-refBounds.lo[1]
const O=[bones.BoneWaist[0],refBounds.lo[1],bones.BoneWaist[2]]
const rel=p=>p.map((x,k)=>x-O[k])
const normalized=p=>p.map(x=>dec(1000*x/H))
function measures(box){
  if(!box)return null
  const lo=rel(box.lo),hi=rel(box.hi),size=box.size
  return {mm:{min:pretty(lo),max:pretty(hi),size:pretty(size)},
          per1000:{min:normalized(lo),max:normalized(hi),size:normalized(size)}}
}
function section(m,y){
  // Retain the whole thoracic / pelvic surface, excluding shoulder, arm,
  // thigh and equipment triangles, before intersecting the horizontal plane.
  const hits=[]
  for(const [i,j,k,part] of m.triangles){
    if(!trunk(part)&&!hip(part))continue
    const t=[m.pts[i],m.pts[j],m.pts[k]]
    for(let a=0;a<3;a++){
      const p=t[a],q=t[(a+1)%3]
      if((p[1]>y)===(q[1]>y))continue
      const u=(y-p[1])/(q[1]-p[1])
      hits.push(p.map((x,axis)=>x+(q[axis]-x)*u))
    }
  }
  return measures(bounds(hits))
}
const joints=Object.fromEntries(Object.entries(bones).map(([name,p])=>[name,
  {mm:pretty(rel(p)),per1000:normalized(rel(p))}]))
const dimensions={}
for(const [id,m] of Object.entries(models)){
  const zones=Object.fromEntries(Object.entries(filters).map(([name,test])=>[name,measures(sample(m,test))]))
  const chest=section(m,O[1]+.78*H),waist=section(m,bones.BoneWaist[1])
  const bodyFaces=m.triangles.reduce((s,[,,,type])=>s+Number(body(type)),0)
  dimensions[id]={bodyFaces,triangles:m.counts,zones,sections:{chest780:chest,waist}}
}
const specs=[
 ['含背包全高',q=>q.body.mm.size[1]],['头盔外宽',q=>q.helmet.mm.size[0]],
 ['头盔外高',q=>q.helmet.mm.size[1]],['双肩外宽',q=>q.upperWithShoulders.mm.size[0]],
 ['盔顶高出右肩',q=>q.helmet.mm.max[1]-q.upperWithShoulderR.mm.max[1]],
 ['胸部截宽',(q,t)=>t.chest780.mm.size[0]],['胸背截深',(q,t)=>t.chest780.mm.size[2]],
 ['腰部截宽',(q,t)=>t.waist.mm.size[0]],
 ['腰髋外宽',q=>q.waistAndHips.mm.size[0]],['右臂全宽',q=>q.armR.mm.size[0]],
 ['右前臂及手高',q=>q.forearmAndHandR.mm.size[1]],['右大腿宽',q=>q.thighR.mm.size[0]],
 ['右小腿宽',q=>q.shinR.mm.size[0]],['右靴前后深',q=>q.bootR.mm.size[2]],
 ['枪身横向投影',q=>q.rifle.mm.size[0]],['盾板纵向投影',q=>q.shield.mm.size[1]]
]
const table=specs.map(([label,get])=>{
  const [a,b]=Object.values(dimensions).map(({zones,sections})=>get(zones,sections))
  return {label,sc2_mm:dec(a),b12_mm:dec(b),delta_mm:dec(b-a),
          sc2_per1000:dec(a/H*1000),b12_per1000:dec(b/H*1000),delta_per1000:dec((b-a)/H*1000)}
})
const landmarks={}
for(const [id,{zones:z}] of Object.entries(dimensions)){
  const data={
    soleHeight:z.body.mm.min[1],crownHeight:z.helmet.mm.max[1],
    dorsalPeakHeight:z.chestBack.mm.max[1],dorsalOverCrown:z.chestBack.mm.max[1]-z.helmet.mm.max[1],
    headAxisToCrown:z.helmet.mm.max[1]-joints.BoneHead.mm[1],
    shoulderRiseR:z.upperWithShoulderR.mm.max[1]-joints.BoneArmR.mm[1],
    shoulderRiseL:z.upperWithShoulderL.mm.max[1]-joints.BoneArmL.mm[1],
    rearTrunkOffset:joints.BoneSpine02.mm[2]-z.chestBack.mm.min[2],
    frontTrunkOffset:z.chestBack.mm.max[2]-joints.BoneSpine02.mm[2]
  }
  landmarks[id]=Object.fromEntries(Object.entries(data).map(([name,n])=>[name,{mm:dec(n),per1000:dec(1000*n/H)}]))
}
const sha=b=>createHash('sha256').update(b).digest('hex')
const report={
  pose:{key:'Stand',seconds:time,source:'PLACEHOLDER_SC2',adapter:'local-rig.mjs / Marine12Motion',
        inputs:{'Marine.glb':sha(await readFile(PLACEHOLDER_SC2.live)),'Marine-12-B.glb':sha(bytes)}},
  reference:{H_mm:dec(H,5),worldOrigin_mm:pretty(O),axes:'X 向角色左，Y 向上，Z 向前。各项 min / max / size 均按 X、Y、Z 排列。',
    alignment:'两模共用同一批活动关节与同一世界坐标，水平零点取 BoneWaist，垂直零点取 SC2 不含装备的最低点。H 为同帧 SC2 脚底至盔顶高度，背桥可高于 H。千分值=毫米/H×1000。没有分别缩放、落地或按包围盒重新居中。'},
  method:[
    '按蒙皮后的模型空间顶点和实际关节矩阵量测，同一帧正交投影。毫米为展示台统一标尺的模型单位，不代表现实尺寸。尺寸均是当前姿势下的轴向包络，不能当作局部骨长、体积或净空。',
    '本体包括手和靴，排除枪、盾和 B 版短盾座。原模按绑定位置取整至 1e-5 识别连通岛，枪为右手骨独立的 80 面岛，盾为独立 Shield 组。12 B 按实际 GLB 网格名分区。',
    '原模分区取各点最高权重骨。上臂与肩壳合并，肩轴点纳入同侧上臂。胸背包括两块独立背桥和上、下脊柱。B 版对应 breast、collar 和 pack。原模无法把背包、胸甲和领圈全部分开。',
    '右臂包括肩甲、上臂、前臂与手套，排除枪。腰髋合并腰和髋骨区域，腿排除双靴。分区边缘可能受混权、软接缝及不同装配层次影响；独立分件只提供单侧数据，不能直接互比。',
    '截面来自胸背及腰髋组原三角形与水平面的交点，原模跨骨三角形按至少两点主标签一致归类，三点不同时按索引首点。胸部为 0.78H、腰部过 BoneWaist。截深包含背部。',
    '武器按世界 X、盾板按世界 Y 的投影视距。原模型护盾随左肩链，12 B 短盾随左前臂；盾座不含在独立盾板的读数中。差异含装备形状与安装方向。'
  ],
  pending:['待核对参考胸背与裤腰混权交界、肩壳与上臂分界。','待按其他动作极限、盾座避让和实机镜头核对，当前仅记录 Stand 1.30 s。'],
  joints,dimensions,landmarks,table
}
await mkdir(out,{recursive:true})
await writeFile(new URL('body.json',out),JSON.stringify(report,null,2)+'\n')

// Depth-test every original triangle at the shared camera, then compare the
// two silhouettes. Never fit a model individually to its image rectangle.
const W=3000,HEIGHT=1900,baseline=1080,silhouetteH=770,scale=silhouetteH/H
const SS=2,width=800*SS,height=846*SS
const planes=[
 {title:'正面',cx:593,project:([x,y,z])=>[x,-y,z]},
 {title:'角色右侧',cx:1448,project:([x,y,z])=>[z,-y,-x]},
 {title:'背面',cx:2360,project:([x,y,z])=>[-x,-y,-z]}
]
function raster(model,plane){
  const depth=new Float32Array(width*height).fill(-1e6)
  const shade=new Uint8Array(width*height)
  const parts=new Uint8Array(width*height)
  const pt=model.pts.map(p=>{
    const [x,y,z]=plane.project(rel(p))
    return [width/2+x*scale*SS,height-15*SS+y*scale*SS,z]
  })
  const tags=new Map()
  for(const [i,j,k,label] of model.triangles){
    if(!body(label))continue
    if(!tags.has(label))tags.set(label,tags.size+1)
    const tag=tags.get(label)
    const [x,y,z]=pt[i],[b,c,d]=pt[j],[e,f,g]=pt[k]
    const x1=b-x,y1=c-y,z1=d-z,x2=e-x,y2=f-y,z2=g-z,det=x1*y2-y1*x2
    if(abs(det)<.000001)continue
    const nx=(y1*z2-y2*z1)*scale*SS/det,ny=(z1*x2-z2*x1)*scale*SS/det
    const lambert=(.67-nx*.39-ny*.64)/hypot(nx,ny,1)
    const light=round(162+max(-.52,lambert)*62)
    const x0=max(1,ceil(min(x,b,e))),x3=min(width-2,floor(max(x,b,e)))
    const y0=max(1,ceil(min(y,c,f))),y3=min(height-2,floor(max(y,c,f)))
    for(let v=y0;v<=y3;v++)for(let u=x0;u<=x3;u++){
      const a=((u-x)*y2-(v-y)*x2)/det
      if(a<0||a>1)continue
      const h=((v-y)*x1-(u-x)*y1)/det
      if(h<0||h+a>1)continue
      const t=z+z1*a+z2*h,idx=v*width+u
      if(depth[idx]<t){depth[idx]=t;parts[idx]=tag;shade[idx]=light}
    }
  }
  return {depth,parts,shade}
}

function outline(plane){
  const A=raster(models.sc2,plane),B=raster(models.b12,plane)
  const pixels=new Uint8ClampedArray(width*height*4)
  const steps=radius=>Array.from({length:16},(_,i)=>{
    const t=2*Math.PI*i/16
    return round(Math.cos(t)*radius)+width*round(Math.sin(t)*radius)
  })
  const outer=steps(4.2),inner=steps(2.8)
  const dirs=[1,-1,width,-width]
  const seam=(data,i)=>dirs.some(d=>data.parts[i+d]!==data.parts[i]||
    data.depth[i]-data.depth[i+d]>26)
  for(let i=0;i<width*height;i++){
    const a=A.parts[i]>0,b=B.parts[i]>0
    if(!(a||b))continue
    const light=a&&b ? .28*A.shade[i]+.72*B.shade[i] : a?A.shade[i]:B.shade[i]
    const v=light*.85+32
    let r=v-7,g=v,bv=v+4
    if(!a){r=241;g=169+light*.11;bv=97+light*.24}
    if(!b){r=79+light*.25;g=130+light*.24;bv=172+light*.20}
    if(a&&b){
      if(seam(A,i)){r-=34;g-=24;bv-=9}
      if(seam(B,i)){r-=14;g-=26;bv-=40}
    }
    if(a&&outer.some(d=>A.parts[i+d]===0)){r=33;g=89;bv=141}
    if(b&&inner.some(d=>B.parts[i+d]===0)){r=193;g=106;bv=36}
    const k=i*4
    pixels[k]=r;pixels[k+1]=g;pixels[k+2]=bv;pixels[k+3]=255
  }
  const layer=createCanvas(width,height)
  layer.getContext('2d').putImageData(new ImageData(pixels,width,height),0,0)
  return layer
}

GlobalFonts.registerFromPath('/System/Library/Fonts/Hiragino Sans GB.ttc','Han')
GlobalFonts.registerFromPath('/System/Library/Fonts/Menlo.ttc','Mono')
const page=createCanvas(W,HEIGHT),g=page.getContext('2d')
const paper='#f1f2ef',ink='#142e43',blue='#21598d',amber='#c16a24',muted='#536d7b',grid='#b5c3c6'
g.fillStyle=paper;g.fillRect(0,0,W,HEIGHT)
g.imageSmoothingEnabled=true;g.imageSmoothingQuality='high'
function text(str,x,y,size=28,color=ink,align='left',bold=false,mono=false){
  g.font=(bold?'700 ':'500 ')+size+'px '+(mono?'Mono':'Han')
  g.fillStyle=color;g.textAlign=align;g.textBaseline='middle'
  g.fillText(str,x,y)
}
function line(x,y,x2,y2,c=grid,w=1.4,dash=[]){
  g.strokeStyle=c;g.lineWidth=w;g.setLineDash(dash);g.beginPath()
  g.moveTo(x,y);g.lineTo(x2,y2);g.stroke();g.setLineDash([])
}
function box(x,y,w,h,col){g.fillStyle=col;g.fillRect(x,y,w,h)}
function pivot(x,y,r=7){
  g.beginPath();g.arc(x,y,r,0,Math.PI*2)
  g.fillStyle=ink;g.fill();g.strokeStyle=paper;g.lineWidth=2.4;g.stroke()
  g.beginPath();g.arc(x,y,1.9,0,Math.PI*2);g.fillStyle=paper;g.fill()
}
function signed(n){const d=round(n);return (d>0?'+':d<0?'−':'')+abs(d)}
text('机枪兵 12 B',83,76,59,ink,'left',true)
line(475,43,475,102,grid,2)
text('全身体量与轮廓对位',523,76,53,ink,'left',true)
text('共用原生骨架，移除枪、盾和盾座，保留双手。以 SC2 脚底至盔顶为统一基准 H = '+round(H)+' mm。',85,148,29,muted)
text('STAND   /   1.30 s',2918,70,33,blue,'right',true,true)
for(const [x,c,label] of [[1842,blue,'SC2 原模'],[2160,amber,'12 B'],[2398,'#b2bfc5','重叠区']]){
  box(x,138,48,19,c);text(label,x+66,148,27,ink,'left',true)
}
pivot(2670,147,10);text('共用关节轴心',2694,148,27,ink,'left',true)
line(82,199,2919,199,ink,2.6)
const Y=y=>baseline-scale*y
const guideY=r=>Y(H*r)
for(let i=0;i<=20;i++){
  const y=guideY(i/20)
  line(i%2?177:160,y,190,y,muted,1.4)
  if(i%2===0){
    text(String(i*50),147,y,22,muted,'right',false,true)
    line(192,y,2798,y,'#c5cfcf',1.1,[9,8])
  }
}
text('H ‰',95,254,24,muted,'left',true)
line(190,Y(0),190,Y(H),muted,1.4)
line(190,Y(0),2917,Y(0),ink,2.2)
for(const [y,name] of [[guideY(.78),'胸截面'],[Y(joints.BoneWaist.mm[1]),'腰轴面']]){
  line(190,y,2798,y,'#758e9c',1.55,[18,8])
  text(name,2816,y,25,ink,'left',true)
}

for(const [i,plane] of planes.entries()){
  const x=plane.cx
  text(plane.title,x,254,34,ink,'center',true)
  line(x,284,x,1088,'#91a7af',1.15,[8,7])
  const raster=outline(plane)
  g.drawImage(raster,x-width/SS/2,baseline+15-height/SS,width/SS,height/SS)
  const list=['BoneHead','BoneWaist','BoneArmR','BoneForeArmR','BoneHandR','BoneLegR','BoneCalfR','BoneFootR']
  if(i!==1)list.push('BoneArmL','BoneForeArmL','BoneHandL','BoneLegL','BoneCalfL','BoneFootL')
  for(const key of list){
    const [u,v]=plane.project(joints[key].mm)
    pivot(x+u*scale,baseline+v*scale,key==='BoneWaist'?8.5:6.3)
  }
}
const rearDelta=landmarks.b12.dorsalPeakHeight.mm-landmarks.sc2.dorsalPeakHeight.mm
const peakDelta=landmarks.b12.shoulderRiseR.mm-landmarks.sc2.shoulderRiseR.mm
const sternum=dimensions.b12.sections.chest780.mm.max[2]-dimensions.sc2.sections.chest780.mm.max[2]
const heightChange=n=>(n<0?'低 ':'高 ')+round(abs(n))+' mm'
const summary=[
  ['12 B 右肩峰'+heightChange(peakDelta),planes[0].cx],
  ['12 B 胸截面前缘'+(sternum<0?'后收 ':'前伸 ')+round(abs(sternum))+' mm',planes[1].cx],
  ['12 B 背桥顶'+heightChange(rearDelta),planes[2].cx]
]
for(const [s,x] of summary)text(s,x,1124,28,ink,'center',true)
line(82,1170,2919,1170,ink,2.3)

function list(x,items){
  const columns=[x,x+606,x+862,x+1106,x+1340]
  const headings=['同帧量测','SC2  /  mm','12 B  /  mm','差值  /  mm','差值  /  H ‰']
  headings.forEach((h,i)=>text(h,columns[i],1215,26,[ink,blue,amber,ink,muted][i],i?'right':'left',true))
  line(x,1251,x+1342,1251,grid,1.7)
  items.forEach((row,i)=>{
    const y=1282+i*52
    const vals=[row.label,String(round(row.sc2_mm)),String(round(row.b12_mm)),signed(row.delta_mm),signed(row.delta_per1000)]
    vals.forEach((v,i)=>text(v,columns[i],y,27,[ink,blue,amber,ink,muted][i],i?'right':'left',false,i!==0))
    if(i!==items.length-1)line(x,y+26,x+1342,y+26,'#d4dcda',1)
  })
}
list(91,table.slice(0,8));list(1565,table.slice(8))
line(1502,1200,1502,1674,grid,1.3)
line(83,1692,2917,1692,ink,2)
text('读图',91,1737,26,blue,'left',true)
text('差值为 12 B 减原模，按未取整数据计算。胸截面取 0.78 H，腰截面过腰轴。胸背合算，原模肩壳与上臂合算，右臂含手。',205,1737,26,ink)
text('范围',91,1792,26,blue,'left',true)
text('宽、高、深均为本帧的横、竖、前后投影。分区按原模主权重骨和 12 B 分件划分，关节交界待核。两款盾的安装骨和外形不同。',205,1792,26,ink)
text('本地结构参考   /   PLACEHOLDER_SC2',2915,1853,23,muted,'right')
text('身高与轮廓不做单独缩放，原模背桥可高于基准盔顶。',91,1853,24,muted)
await writeFile(new URL('body.png',out),page.toBuffer('image/png'))
motion.dispose();stage.dispose();ref.dispose()
