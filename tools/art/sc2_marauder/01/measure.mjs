// PLACEHOLDER_SC2. Offline measurements of the existing development reference.
// No mesh, animation tracks, image bytes or game definitions are written.
import {readFile,writeFile} from 'node:fs/promises'
import {AnimationMixer,Box3,LoopOnce,Vector3} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'

const library=new URL('../../../../assets/placeholder-sc2/terran/models/',import.meta.url)
const dest=new URL('../../../../docs/units/sc2_marauder/Marauder-01B-Dimensions.json',import.meta.url)
const round=x=>+x.toFixed(5)
const xyz=p=>p.toArray().map(round)
const mean=(ids,point)=>ids.reduce((sum,i)=>sum.add(point(i)),new Vector3()).divideScalar(ids.length)
const sides=['R','L']
const refs={R:'Ref_Weapon_Right',L:'Ref_Weapon_Left'}

// Each cap has duplicated vertices at UV seams. Use each distinct corner
// once. The tips are paired with the rear ring of the same exterior tube.
// The smaller of the two structures is not assumed to be a firing port.
const rings={
  R:{major:{tip:[551,554,555,557,559],base:[567,568,571,573,575]},
     minor:{tip:[436,439,440,442,444],base:[452,453,456,458,460]}},
  L:{major:{tip:[793,794,796,799,802],base:[808,809,812,815,818]},
     minor:{tip:[927,928,930,932,934],base:[941,942,945,948,951]}}
}

async function load(file){
  const bytes=await readFile(new URL(file,library))
  const loader=new GLTFLoader().register(parser=>({name:'MeasureShell',beforeRoot(){
    for(const mesh of parser.json.meshes)for(const p of mesh.primitives)delete p.material
  }}))
  const {scene,animations}=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'')
  // The independent death asset contains four extra fragment primitives.
  // The complete body is the only primitive with the live topology's count.
  const bodies=[]
  scene.traverse(o=>{if(o.isSkinnedMesh&&o.geometry.attributes.position.count===1580)bodies.push(o)})
  if(bodies.length!==1)throw Error('Re-identify the intact body and rim vertices for '+file)
  const [mesh]=bodies
  const {position,skinIndex,skinWeight}=mesh.geometry.attributes
  const {bones,boneInverses}=mesh.skeleton
  const indices=mesh.geometry.index.array
  const dominant=Array.from({length:position.count},(_,i)=>{
    let slot=0
    for(let k=1;k<4;k++)if(skinWeight.getComponent(i,k)>skinWeight.getComponent(i,slot))slot=k
    return bones[skinIndex.getComponent(i,slot)].name
  })
  const bind=new Map(bones.map((b,i)=>[b.name,new Vector3().setFromMatrixPosition(boneInverses[i].clone().invert())]))
  const clips=new Map(animations.map(c=>[c.name,c]))
  const mixer=new AnimationMixer(scene)
  let current
  function sample(name,t){
    const clip=clips.get(name)
    if(!clip)throw Error('Missing motion '+name)
    if(current?.getClip()!==clip){
      mixer.stopAllAction()
      current=mixer.clipAction(clip).reset().setLoop(LoopOnce,1).play()
      current.clampWhenFinished=true
    }
    current.time=t
    mixer.update(0)
    scene.updateMatrixWorld(true)
  }
  const node=name=>scene.getObjectByName(name)
  const joint=name=>new Vector3().setFromMatrixPosition(node(name).matrixWorld)
  const vertex=i=>mesh.getVertexPosition(i,new Vector3()).applyMatrix4(mesh.matrixWorld)
  return {file,clips,bind,indices,dominant,sample,joint,node,vertex,points:()=>dominant.map((_,i)=>vertex(i))}
}

const body=await load('marauder.glb'),death=await load('marauder_death.glb')
body.sample('Stand',0)
const stand=body.points()
const H=new Box3().setFromPoints(stand).getSize(new Vector3()).y
const framed=box=>({
  min:xyz(box.min),max:xyz(box.max),size:xyz(box.getSize(new Vector3())),
  sizeOverH:xyz(box.getSize(new Vector3()).divideScalar(H))
})
const envelope=points=>framed(new Box3().setFromPoints(points))
const groups={
  armR:['BoneArmR'],armL:['BoneArmL'],
  launcherR:['BoneForeArmR','Object02','Mesh01'],launcherL:['BoneForeArmL','Object03'],
  outerR:['Mesh01'],outerL:['Object03'],
  shoulders:['BoneArmR','BoneArmL','Box_RtShoulder','Box_LftShoulder'],
  head:['BoneHead','Bone06'],chest:['BoneBack01','BoneBack02'],
  pack:['BoneBackPack01','BoneBackPack02','Box10','Cylinder10','Cylinder13','Bone_HoseRt','Bone_HoseLft'],
  hip:['BoneWaist','DickProtector','connectBone01','connectBone02']
}
for(const s of sides){
  groups['thigh'+s]=['BoneLeg'+s]
  groups['shin'+s]=['BoneCalf'+s]
  groups['boot'+s]=['BoneFoot'+s,'BoneToe'+s]
}
function extent(parts){
  const points=stand.filter((_,i)=>parts.includes(body.dominant[i]))
  return {parts,vertexCount:points.length,...envelope(points)}
}

// Sections are taken after skinning. Project world X into the cutting plane
// for its width basis. The transverse direction is not always world depth.
function profile(parts,a,b){
  const dir=b.clone().sub(a).normalize()
  const width=new Vector3(1,0,0).addScaledVector(dir,-dir.x).normalize()
  const thickness=dir.clone().cross(width)
  const length=a.distanceTo(b)
  const local=stand.map(p=>{
    const d=p.clone().sub(a)
    return new Vector3(d.dot(width),d.dot(thickness),d.dot(dir)/length)
  })
  const faces=[]
  const allowed=body.dominant.map(bone=>Number(parts.includes(bone)))
  for(let i=0;i<body.indices.length;i+=3){
    const [u,v,w]=body.indices.subarray(i,i+3)
    if(allowed[u]+allowed[v]+allowed[w]>=2)faces.push([local[u],local[v],local[w]])
  }
  function cut(t){
    const box=new Box3(),point=new Vector3()
    let hits=0
    for(const tri of faces){
      let crossed=false
      for(let i=0;i<3;i++){
        const c=tri[i],d=tri[(i+1)%3]
        if(t<Math.min(c.z,d.z)||t>Math.max(c.z,d.z))continue
        if(c.z===d.z)box.expandByPoint(c).expandByPoint(d)
        else box.expandByPoint(point.lerpVectors(c,d,(t-c.z)/(d.z-c.z)))
        crossed=true
      }
      if(crossed)hits++
    }
    if(box.isEmpty())return {t,width:null,thickness:null,faces:0}
    const size=box.getSize(point)
    return {t,width:round(size.x),thickness:round(size.y),faces:hits}
  }
  const series=Array.from({length:101},(_,i)=>cut(i/100))
  const covered=series.filter(x=>x.faces)
  const interior=covered.filter(x=>x.t>=.10&&x.t<=.90)
  function extremes(key){
    const hi=covered.reduce((a,b)=>!a||b[key]>a[key]?b:a,null)
    const lo=interior.reduce((a,b)=>!a||b[key]<a[key]?b:a,null)
    return {max:hi&&{t:hi.t,value:hi[key]},interiorMin:lo&&{t:lo.t,value:lo[key]}}
  }
  return {parts,start:xyz(a),end:xyz(b),length:round(length),widthAxis:xyz(width),thicknessAxis:xyz(thickness),
    extrema:{width:extremes('width'),thickness:extremes('thickness')},
    missed:series.filter(x=>!x.faces).map(x=>x.t),stations:series.filter((x,i)=>i%5===0)}
}

function tube(source,rim){
  const tip=mean(rim.tip,source.vertex),rear=mean(rim.base,source.vertex)
  const axis=tip.clone().sub(rear).normalize()
  const diameter=2*rim.tip.reduce((sum,i)=>sum+source.vertex(i).distanceTo(tip),0)/rim.tip.length
  return {tip,rear,axis,diameter}
}
const bindLengths={},sections={},ports={},pivots={}
for(const side of sides){
  const naming=['BoneShoulder','BoneArm','BoneForeArm','BoneLeg','BoneCalf','BoneFoot','BoneToe']
  const lengths=bindLengths[side]={}
  for(const [key,from,to] of [['shoulderLever',0,1],['upperArm',1,2],['thigh',3,4],['shin',4,5],['boot',5,6]]){
    const a=naming[from]+side,b=naming[to]+side
    lengths[key]={a,b,length:round(body.bind.get(a).distanceTo(body.bind.get(b)))}
    if(key!=='shoulderLever')sections[key+side]=profile(groups[(key==='upperArm'?'arm':key)+side],body.joint(a),body.joint(b))
  }
  const ref=refs[side],mount=body.node(ref)
  ports[side]={ref,parent:mount.parent.name,position:xyz(body.joint(ref)),
    keyedIn:[...body.clips].filter(([,c])=>c.tracks.some(t=>t.name.startsWith(ref+'.'))).map(([name])=>name)}
  for(const [size,rim] of Object.entries(rings[side])){
    const {tip,rear,axis,diameter}=tube(body,rim)
    ports[side][size]={tip:xyz(tip),rear:xyz(rear),forward:xyz(axis),length:round(tip.distanceTo(rear)),
      capCircumDiameter:round(diameter),distanceToRef:round(tip.distanceTo(body.joint(ref)))}
    if(size==='major'){
      const elbow=body.joint('BoneForeArm'+side)
      const start=tip.clone().addScaledVector(axis,elbow.clone().sub(tip).dot(axis))
      sections['launcher'+side]=profile(groups['launcher'+side],start,tip)
    }
  }
}
for(const key of ['Root','BoneWaist','BoneBack01','BoneBack02','BoneHead','Ref_Head','BoneBackPack01','BoneBackPack02',
  ...sides.flatMap(s=>['BoneShoulder','BoneArm','BoneForeArm','BoneLeg','BoneCalf','BoneFoot','BoneToe'].map(k=>k+s))]){
  pivots[key]={parent:body.node(key).parent.name,bind:xyz(body.bind.get(key)),stand:xyz(body.joint(key))}
}
const measurements={
  scope:'PLACEHOLDER_SC2 · 仅离线测量。坐标与长度使用本地 GLB 单位，+Y 向上，+Z 向前，角色自身右侧 -X。',
  basis:'H 取 Stand 0 秒完整蒙皮最低点至最高点，包含装备。未人为贴地。数组顺序为 X 宽、Y 高、Z 深。',
  source:body.file,vertexCount:stand.length,triangles:body.indices.length/3,skinJoints:body.bind.size,
  H:round(H),stand:envelope(stand),
  standWithoutPack:envelope(stand.filter((_,i)=>!groups.pack.includes(body.dominant[i]))),
  highestWeightGroup:body.dominant[stand.indexOf(stand.reduce((p,q)=>p.y>q.y?p:q))],
  lowestWeightGroup:body.dominant[stand.indexOf(stand.reduce((p,q)=>p.y<q.y?p:q))],
  measurementNotes:[
    '绑定枢轴取逆绑定矩阵的逆。待机位置来自实际关节树与蒙皮。上臂从 BoneArm 到 BoneForeArm。左右绑定各自量取，无独立手骨。',
    '组包围盒按逐顶点最大蒙皮权重分类。去背组只是排除指定权重，中央胸背高壳仍归 BoneBack02，不能据此还原真实卸装外形。',
    '截面在 Stand 0 秒切取，每面至少两顶点属该组。宽为 X 投影在法平面内的跨度，厚为其正交跨度。跨越多块外壳时包括中间空隙，内壁厚度未知。',
    '极值每 1% 采样，最宽取全轴，最窄限 10% 至 90% 避开切尖。每 5% 列一站，空切面为 null，稀疏截面仅供参考，非精确极值。',
    '发射器全组沿大端管中心线，起点为肘部投影，终点为大端面中心。大、小口仅描述两个五边外形，尺寸为端面平均外接直径，不能推断内膛或额外发射逻辑。',
    'Ref_Weapon 在根层，本体动作未给它独立轨迹。取随蒙皮变化的端面中心与根层标记分列，不能直接将标记当作随动炮口。',
    '姿态取样仅表示造型与动作幅度，不表示命中时刻。Death 只量与本体同顶点数的完整身体，不含独立碎块或可见性判定。'
  ],
  bindLengths,pivots,standGroups:Object.fromEntries(Object.entries(groups).map(([name,parts])=>[name,extent(parts)])),
  ports,sections
}

const sampleHz=240
function extreme(name,score){
  const duration=body.clips.get(name).duration
  let best=-Infinity,time=0
  for(let i=0;i<=Math.ceil(duration*sampleHz);i++){
    const t=Math.min(duration,i/sampleHz)
    body.sample(name,t)
    const value=score()
    if(value>best){best=value;time=t}
  }
  return {time,value:best}
}
function keyframe(rig,clip,seconds,reason){
  rig.sample(clip,seconds)
  const frame={clip,seconds:+seconds.toFixed(7),source:rig.file,reason,...envelope(rig.points()),
    head:xyz(rig.joint('BoneHead')),ankleDeltaZ:round(rig.joint('BoneFootL').z-rig.joint('BoneFootR').z)}
  if(rig===body)for(const side of sides){
    const {tip,axis}=tube(body,rings[side].major)
    frame[side]={elbow:xyz(body.joint('BoneForeArm'+side)),tip:xyz(tip),axis:xyz(axis),
      distanceToRef:round(tip.distanceTo(body.joint(refs[side])))}
  }
  return frame
}
const walk=extreme('Walk',()=>Math.abs(body.joint('BoneFootL').z-body.joint('BoneFootR').z))
measurements.sampleHz=sampleHz
measurements.durations=Object.fromEntries(['Stand','Walk','Attack Right','Attack Left','Death'].map(clip=>[
  clip,round((clip==='Death'?death:body).clips.get(clip).duration)]))
const poses=measurements.poses=[
  keyframe(body,'Stand',0,'全装比例基准'),
  keyframe(body,'Walk',walk.time,'两侧脚踝前后差最大')
]
for(const side of sides){
  const clip=side==='R'?'Attack Right':'Attack Left'
  const z=()=>mean(rings[side].major.tip,body.vertex).z
  const out=extreme(clip,z),back=extreme(clip,()=>-z())
  poses.push(keyframe(body,clip,out.time,'本侧大端面最前'),keyframe(body,clip,back.time,'本侧大端面最靠后'))
}
poses.push(keyframe(death,'Death',1.6,'倒地翻转'),keyframe(death,'Death',1.9,'倒地后姿态'))
await writeFile(dest,JSON.stringify(measurements,null,2)+'\n')
console.log('Marauder 01B · H',measurements.H,'·',poses.map(p=>p.clip+' '+p.seconds).join(' / '))
