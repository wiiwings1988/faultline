// Local dimensional study, PLACEHOLDER_SC2. Draw only coarse bone-group
// envelopes and joint lines. Never export meshes, clip data or materials.
import {readFile,writeFile} from 'node:fs/promises'
import {AnimationClip,AnimationMixer,Bone,Box3,Group,Matrix4,Skeleton,Vector3} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {createCanvas,GlobalFonts} from '@napi-rs/canvas'
import {frame} from './source.mjs'

const root = new URL('../../../../',import.meta.url)
const read = path => readFile(new URL(path, root))
const target = ext => new URL('docs/units/sc2_reaper/Reaper-01J-Guide.'+ext,root)
const V=(...args)=>new Vector3(...args), round=n=>+n.toFixed(5), fmt=n=>n.toFixed(2)
const xyz=v=>v.toArray().map(round)
const box=points=>new Box3().setFromPoints(points.map(v=>v.point))
const sizes=points=>box(points).getSize(V())
const packName=/^(Pod_|OutterFin_|BackFin_|Bone_Back)/
const isPack=v=>packName.test(v.bone)
const fromSource=async (file,pattern)=>{
  const s=(await read(file)).toString().match(pattern)
  if(!s)throw Error('Cannot read scale in '+file)
  return Number(s[1])
}
const troop=await fromSource('src/presentation/models/marine/view.mjs',/const MARINE_SCALE\s*=\s*([\d.]+)/)
const scout=await fromSource('src/units/sc2-gamedata.generated.ts',/const SC2_GRID_SCALE\s*=\s*([\d.]+)/)

// The default B2 view uses a detached skeleton with identity bindMatrix;
// the live joint hierarchy, rest parent and clip have their own authored basis.
// Skip materials and textures. Runtime toe=1 and per-actor phases do not apply.
async function marine(){
  const path='assets/units/marine/12/Marine-12-B2'
  const {live}=JSON.parse(await read(path+'-Motion.json'))
  const source=await read(path+'.glb')
  const gltf=await new GLTFLoader().register(parser=>({name:'Bounds',beforeRoot(){
    for(const mesh of parser.json.meshes)for(const p of mesh.primitives)delete p.material
  }})).parseAsync(source.buffer.slice(source.byteOffset,source.byteOffset+source.byteLength),'')
  const basis=new Group(), skeleton=new Map()
  basis.matrixAutoUpdate=false
  basis.matrix.fromArray(live.parent)
  for(const j of live.joints){
    const bone=new Bone()
    bone.name=j.name
    bone.position.fromArray(j.position)
    bone.quaternion.fromArray(j.quaternion)
    bone.scale.fromArray(j.scale)
    const parent=j.parent?skeleton.get(j.parent):basis
    parent.add(bone)
    skeleton.set(j.name,bone)
  }
  const mixer=new AnimationMixer(basis)
  mixer.clipAction(AnimationClip.parse(live.clips.find(c=>c.name==='Stand'))).play()
  mixer.update(0)
  basis.updateMatrixWorld(true)
  const vertices=[],joints=new Map()
  for(const [name,node] of skeleton)joints.set(name,V().setFromMatrixPosition(node.matrixWorld))
  gltf.scene.traverse(mesh=>{
    if(!mesh.isSkinnedMesh)return
    const {bones,boneInverses}=mesh.skeleton
    mesh.bind(new Skeleton(bones.map(b=>skeleton.get(b.name)),boneInverses),new Matrix4())
    const {position,skinIndex,skinWeight}=mesh.geometry.attributes
    for(let i=0;i<position.count;i++){
      let j=i*4
      for(let k=j+1;k<i*4+4;k++)if(skinWeight.array[k]>skinWeight.array[j])j=k
      const bone=bones[skinIndex.array[j]].name
      vertices.push({point:mesh.getVertexPosition(i,V()),bone,group:mesh.uuid+'_'+bone})
    }
  })
  return {vertices,joints,box:box(vertices)}
}

const b2=await marine(),stand=frame('Stand'),bare={...stand,vertices:stand.vertices.filter(v=>!isPack(v))}
bare.box=box(bare.vertices)
const helmet=box(bare.vertices.filter(v=>v.bone==='Bone_HEAD')).max.y
const h=helmet-stand.box.min.y
const origin=stand.joints.get('Bone_Hip').clone()
origin.y=stand.box.min.y
const jointTable=(pose,names,offset=V(),scale=1)=>Object.fromEntries([...pose.joints]
  .filter(([key])=>names.test(key)).map(([key,pos])=>[key,xyz(pos.clone().sub(offset).multiplyScalar(scale))]))
const scoutKeys=/^(Bone_|Pod_|Ref_Weapon_)/
const sample=frame('Spell',.198)
const shoulder=sample.joints.get('Bone_Arm_R')
const muzzle=(f,side='Right')=>f.joints.get('Ref_Weapon_'+side)
const change=muzzle(sample).y-muzzle(sample,'Left').y
const delta=muzzle(sample).clone().sub(shoulder)
const flySamples=Array.from({length:45},(_,i)=>frame('Spell',i*.009))
const height=f=>muzzle(f).y
const top=flySamples.reduce((a,b)=>height(a)>height(b)?a:b)
const envelope=(profile,k)=>({scale:k,raw:xyz(sizes(profile.vertices)),battle:xyz(sizes(profile.vertices).multiplyScalar(k))})
const data={
  purpose:'01J development reference / orthographic pose measurements, no game assets',
  convention:'Stand 0 s / +X character left, +Y up, +Z forward / dimensions width, height, depth',
  reference:'PLACEHOLDER_SC2',
  camera:{front:[-35,40],rear:[145,40],spellFront:[0,0],spellRight:[-90,0],axes:'azimuth and elevation in degrees'},
  scalePaths:['src/presentation/models/marine/view.mjs','src/presentation/models/sc2/index.mjs',
    'src/units/sc2-terran.ts','src/units/sc2-gamedata.generated.ts'],
  marine:{skin:'custom B2 / toe=0 / Stand 0 s',...envelope(b2,troop),
    asset:'assets/units/marine/12/Marine-12-B2.glb',clip:'Marine-12-B2-Motion.json',
    jointsRaw:jointTable(b2,/^(Bone|Ref_Weapon)/)},
  reaper:{asset:'assets/placeholder-sc2/terran/models/reaper.glb',...envelope(stand,scout),
    bareWithGuns:envelope(bare,scout),hiddenByPrincipalWeight:packName.source,
    hDefinition:'top of head group minus lowest sole point, Stand 0 s, old pack excluded',
    h:round(h),hBattle:round(h*scout),originRaw:xyz(origin),jointsRaw:jointTable(stand,scoutKeys),
    jointsRelativeToHipGroundInH:jointTable(stand,scoutKeys,origin,1/h),
    spell:{seconds:sample.seconds,jointsRaw:jointTable(sample,scoutKeys),rightMuzzleMinusLeftHeight:round(change),
      rightShoulderToMuzzle:xyz(delta),sampleRange:[0,.396],sampleInterval:.009,
      highestRightMuzzleSample:{seconds:round(top.seconds),raw:xyz(muzzle(top))}}},
  notes:'Per-joint projected convex hulls. Figures repositioned by translation, old rig only. No armor clearance, height adjustment, on-screen scaling or runtime playback verified.'
}
await writeFile(target('json'),JSON.stringify(data,null,2)+'\n')

GlobalFonts.registerFromPath('/System/Library/Fonts/Hiragino Sans GB.ttc','Han')
GlobalFonts.registerFromPath('/System/Library/Fonts/Menlo.ttc','Mono')
const W=2400,H=1650,cv=createCanvas(W,H),g=cv.getContext('2d')
const paper='#0e1723',ink='#060c13',ice='#edf4fb',fog='#9eb3c5',line='#496071',gold='#ffc074',aqua='#5bdece',blue='#73b2ff'
const rect=(x,y,w,h,c)=>{g.fillStyle=c;g.fillRect(x,y,w,h)}
function word(t,x,y,size=24,c=ice,align='left',bold=false,font='Han'){
  g.font=(bold?'700 ':'400 ')+size+'px '+font
  g.textBaseline='middle';g.textAlign=align;g.fillStyle=c
  g.fillText(t,x,y)
}
const mono=(t,x,y,size=23,c=aqua,align='left')=>word(t,x,y,size,c,align,false,'Mono')
function path(p,c,w=1,fill=null,dash=[]){
  g.beginPath()
  for(let i=0;i<p.length;i++)i?g.lineTo(p[i].x,p[i].y):g.moveTo(p[i].x,p[i].y)
  if(fill){g.closePath();g.fillStyle=fill;g.fill()}
  g.strokeStyle=c;g.lineWidth=w;g.lineJoin='round';g.lineCap='round';g.setLineDash(dash);g.stroke();g.setLineDash([])
}
function disk({x,y},size,c,edge=paper,w=2){
  g.beginPath();g.arc(x,y,size,0,Math.PI*2);g.fillStyle=c;g.fill()
  g.strokeStyle=edge;g.lineWidth=w;g.stroke()
}
function bar(x,y,x2,y2,c=line,w=2,dash=[]){path([{x,y},{x:x2,y:y2}],c,w,null,dash)}
function title(n,text,x,y){mono(n,x,y,25,gold);word(text,x+61,y,30,ice,'left',true)}
function hull(list){
  const turn=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x)
  const half=src=>{
    const out=[]
    for(const p of src){
      while(out.length>=2&&turn(out.at(-2),out.at(-1),p)<=0)out.pop()
      out.push(p)
    }
    return out.slice(0,-1)
  }
  const sorted=list.slice().sort((a,b)=>a.x-b.x||a.y-b.y)
  return [...half(sorted),...half(sorted.reverse())]
}
const degree=Math.PI/180
function camera(azimuth,elevation,k,source,x,y,adjust=true){
  const a=azimuth*degree,e=elevation*degree
  const across=V(Math.cos(a),0,-Math.sin(a))
  const up=V(-Math.sin(a)*Math.sin(e),Math.cos(e),-Math.cos(a)*Math.sin(e))
  const view=V(Math.sin(a)*Math.cos(e),Math.sin(e),Math.cos(a)*Math.cos(e))
  const pr=p=>V(k*p.dot(across),-k*p.dot(up),k*p.dot(view))
  const b=new Box3().setFromPoints(source.vertices.map(v=>pr(v.point)))
  const shift=V(x-(b.max.x+b.min.x)/2,y-(adjust?(b.min.y+b.max.y)/2:b.max.y),0)
  return p=>pr(p).add(shift)
}
function outline(pose,project,mode){
  const groups=new Map()
  for(const v of pose.vertices){
    const name=v.group??v.bone
    if(!groups.has(name))groups.set(name,{points:[],bone:v.bone})
    groups.get(name).points.push(project(v.point))
  }
  const sorted=Array.from(groups.values(),group=>({
    bone:group.bone,hull:hull(group.points),
    center:new Box3().setFromPoints(group.points).getCenter(V())
  })).sort((a,b)=>a.center.z-b.center.z)
  for(const item of sorted){
    const {bone,hull:shape,center}=item
    if(shape.length<3)continue
    const tones=isPack(item)?['#c38844','#644026','#f6b875']:
      /Hand_R|4arm_R|Arm_R/.test(bone)?['#317cc8','#1a457f',blue]:
      /Hand_L|4arm_L|Arm_L/.test(bone)?['#1c9085','#105451',aqua]:
      /Foot|Leg|Shin|Hip|Calf/.test(bone)?['#638199','#31455e','#8eaabd']:
      ['#a2bdcc','#4b617b','#d1e1e8']
    const fade=g.createLinearGradient(center.x-36,center.y-36,center.x+40,center.y+56)
    fade.addColorStop(0,tones[0]);fade.addColorStop(1,tones[1])
    path(shape,ink,4.2,fade)
    path([...shape,shape[0]],tones[2],1.4)
  }
  if(mode==='b2')return
  const joints=pose.joints
  const point=n=>project(joints.get('Bone_'+n)??joints.get(n))
  const limb=(names,c=ice)=>{
    const ps=names.map(point)
    path(ps,paper,7);path(ps,c,2.3)
    for(const p of ps)disk(p,5.6,paper,c,2.7)
  }
  if(mode==='bare'){
    limb(['Hip','Stomach','Chest_Top','HEAD'])
    for(const side of ['L','R'])limb(['Hip','Leg_'+side,'Shin_'+side,'Foot_'+side])
  }
  for(const side of ['L','R']){
    if(mode==='spell'&&side==='L')continue
    const marker=side==='R'?'Ref_Weapon_Right':'Ref_Weapon_Left'
    const muzzlePoint=point(marker)
    limb(['Arm_'+side,'4arm_'+side,'Hand_'+side,marker],side==='R'?'#cfeaff':'#c4fcf2')
    disk(muzzlePoint,7.2,ice,paper)
    if(mode==='spell'&&side==='R')disk(muzzlePoint,12.5,'#00000000',gold,2.5)
  }
}
rect(0,0,W,H,paper)
for(let x=80;x<=W-80;x+=40)bar(x,188,x,1544,'#172433',1)
for(let y=188;y<=1544;y+=40)bar(80,y,2320,y,'#172433',1)
rect(80,52,48,6,aqua)
word('断层前线    /    死神    /    01J     +     四翼猎鹰',151,56,24,fog)
word('地面体量与右臂避让',78,124,57,ice,'left',true)
mono('A  —  01   /   01',W-80,60,27,gold,'right')
word('原姿测量     ·     待机首帧     /     关节分组包络     /     同族同尺',W-80,130,25,fog,'right')
for(const y of [188,829,1544])bar(80,y,2320,y)
bar(1200,188,1200,829);bar(1270,829,1270,1544)
const profiles=[[b2,troop,'机枪兵 B2','b2'],[stand,scout,'死神 · 旧双舱','full'],[bare,scout,'死神 · 卸舱','bare']]
for(const [i,az] of [-35,145].entries()){
  const x=i?1232:80
  title(i?'02':'01',i?'后斜俯视   40°':'前斜俯视   40°',x,241)
  mono('STAND    /    0.000 s',x+1088,241,21,fog,'right')
  const centerY=485
  bar(x,centerY,x+1088,centerY,'#2e4357',1.4,[9,7])
  profiles.forEach(([profile,scale,label,key],j)=>{
    const cx=x+179+j*365
    bar(cx,313,cx,655,'#2e4357',1.4,[9,7])
    const project=camera(az,40,8*scale,profile,cx,centerY)
    outline(profile,project,key)
    word(label,cx,706,26,ice,'center',true)
    const result=Array.from(sizes(profile.vertices).multiplyScalar(scale).toArray(),fmt)
    mono(result.join(' × '),cx,751,21,j===1?gold:fog,'center')
  })
}
word('宽 × 高 × 深，战场单位。两栏每格 5 单位，按各自投影中心平移。',80,795,22,fog)
for(const [idx,[name,color]] of [['右臂与手枪',blue],['左臂与手枪',aqua],['旧背舱与鳍',gold],['关节连线',ice]].entries()){
  const x=1233+idx*278
  rect(x,786,23,16,color)
  word(name,x+35,795,22,fog)
}
title('03','投弹时右枪如何让开',80,881)
mono('SPELL    /    0.198 s',1238,881,22,fog,'right')
for(const [i,az] of [0,-90].entries()){
  const x=i?681:80,cx=x+267
  const project=camera(az,0,9*scout,sample,cx,1155)
  const trace=flySamples.map(f=>project(muzzle(f)))
  outline(sample,project,'spell')
  path(trace,paper,7);path(trace,gold,3.3)
  for(let j=0;j<trace.length;j+=4)disk(trace[j],4.7,gold,paper,1.5)
  const keyPt=project(muzzle(sample))
  disk(keyPt,12.2,paper,gold,2.5);disk(keyPt,5.6,ice)
  const start=trace[0],end=trace.at(-1)
  for(const [k,p] of [start,end].entries()){
    disk(p,12.5,k?gold:paper,gold,2)
    mono(k?'B':'A',p.x,p.y+1,17,k?paper:gold,'center')
  }
  word(i?'角色右侧    /    朝右':'正面    /    角色右手在左',cx,1414,23,ice,'center',true)
}
word('金线为右枪口路径。A 起手，空心圈为所示帧，B 为挥下段采样终点。',80,1470,23,fog)
word('每 9 毫秒取一帧，从 0 至 0.396 秒。下栏每战场单位 9 像素。',80,1510,22,fog)
title('04','装配时要守住的空间',1304,881)
const measure=(label,value,x,y,color=aqua)=>{
  word(label,x,y,23,fog);mono(value,x,y+52,38,color)
}
measure('盔顶至靴底   /   死神',fmt(h*scout),1304,966)
measure('旧舱高出盔顶',fmt((stand.box.max.y-helmet)*scout),1650,966)
measure('两枪口高差   /   投弹',fmt(change*scout),1964,966,gold)
bar(1304,1076,2320,1076,line,1.5)
function note(t,body,x,y){
  word(t,x,y,27,ice,'left',true)
  body.forEach((line,i)=>word(line,x,y+45+i*37,24,fog))
}
note('地面收翼    /    先看肩外与腰侧',[
  '死神卸去旧舱后，盔顶到靴底比机枪兵全高多 '+fmt(h*scout-data.marine.battle[1])+'。以双枪和肘部',
  '的外廓为准，收起的下翼需让出摆臂通道。'],1304,1129)
note('投弹过顶    /    对照右上翼根',[
  '所示帧右枪口相对右肩向右 '+fmt(-delta.x*scout)+'、向上 '+fmt(delta.y*scout)+'、向前 '+fmt(delta.z*scout)+'。',
  '先核对右侧翼根与手肘，再核对投掷后枪口的回落路径。'],1304,1298)
word('图上重叠只提示风险。新翼厚度与实际动态间隙仍待试装。',1304,1496,24,gold)
word('按主导骨分组取投影凸包。沿用现有机枪兵与死神的缩放，仅用于比对结构。',80,1597,24,fog)
mono('B2   × '+troop+'    /    PLACEHOLDER_SC2   × '+scout,W-80,1597,22,ice,'right')
await writeFile(target('png'),cv.toBuffer('image/png'))
