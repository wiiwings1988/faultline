// PLACEHOLDER_SC2. Local geometric study, no runtime output or baked tracks.
// Run from the project root with node tools/art/marine/12/cp5-legs.mjs.
import {readFile,mkdir,writeFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {Vector3,Matrix4,Ray} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {Marine12Stage,Marine12Motion} from '../../../showcase/units/marine12.mjs'
import {referenceClips} from '../../../showcase/units/reference-motion.mjs'
import {localRig} from './local-rig.mjs'

const out='output/Marine-12/CP5/legs'
const paths={B:'assets/units/marine/12/Marine-12-B.glb',B2:'assets/units/marine/12/Marine-12-B2.glb'}
const v=(...c)=>new Vector3(...c),matrix=()=>new Matrix4()
const {min,max,abs,round,PI}=Math
const r=n=>round(n*100)/100
const sides=['R','L'],ids=['B','B2']
const ref=await localRig(),source={}
const pair=(keys,fn)=>Object.fromEntries(keys.map(k=>[k,fn(k)]))
const parts={Calf:'shin',Leg:'thigh',Foot:'boot'}
const hard=new Set(['armor','steel','brass','blue','white'])
const eps=.0001  // mm. Exclude tangencies and zero-length contacts.

function newSegment(){
  return {geometry:[],tri:[],inverse:null}
}
function readLegs(asset){
  const legs=pair(sides,()=>pair(['shin','thigh','boot'],newSegment))
  for(const mesh of asset.meshes){
    const g=mesh.geometry,a=g.attributes
    const slot=a.skinIndex.getX(0),name=mesh.skeleton.bones[slot].name
    const match=/^Bone(Leg|Calf|Foot)([LR])$/.exec(name)
    if(!match)continue
    const obj=legs[match[2]][parts[match[1]]]
    obj.joint=name
    obj.inverse=mesh.skeleton.boneInverses[slot]
    const points=[]
    for(let i=0;i<a.position.count;i++){
      if(a.skinIndex.getX(i)!==slot||a.skinWeight.getX(i)<.9999)throw Error('This instrument requires rigid armour on '+name)
      const p=v().fromBufferAttribute(a.position,i)
      points.push({p,origin:p.clone(),key:p.toArray().join('/')})
    }
    obj.geometry.push(points)
    const material=mesh.material.name
    for(let t=0;t<g.index.count;t+=3){
      const tri=[0,1,2].map(k=>points[g.index.getX(t+k)])
      obj.tri.push({a:tri[0].p,b:tri[1].p,c:tri[2].p,material,part:parts[match[1]],
        signature:material+'|'+tri.map(p=>p.key).sort().join('|'),normal:v(),changed:false})
    }
  }
  return legs
}

for(const id of ids){
  const bytes=await readFile(paths[id])
  const asset=new Marine12Stage(await new GLTFLoader().parseAsync(
    bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),''))
  source[id]={asset,motion:new Marine12Motion(asset,ref),legs:readLegs(asset),
    sha256:createHash('sha256').update(bytes).digest('hex')}
}
for(const side of sides){
  // B and B2 share the original knee cap, pivot and some under-suit. Only
  // compare the triangles of the old and replacement shin casings proper.
  for(const id of ids){
    const others=new Set(source[id==='B'?'B2':'B'].legs[side].shin.tri.map(t=>t.signature))
    for(const t of source[id].legs[side].shin.tri)t.changed=!others.has(t.signature)
  }
}
function pose(index,time){
  ref.sample(index,time)
  const root=(index===3?ref.fall:ref.live).root
  root.updateWorldMatrix(true,true)
  for(const id of ids)source[id].motion.sample(referenceClips[index].key,time,false)
  return root
}
// The foot's local X points down and forward. Recover the authored +Z
// sole direction from the live bind instead of treating X as the toe axis.
ref.root.updateMatrixWorld(true)
let originalSkin
ref.live.root.traverse(node=>{if(node.isSkinnedMesh)originalSkin??=node.skeleton})
const toe=pair(sides,k=>{
  const i=originalSkin.bones.findIndex(o=>o.name==='BoneFoot'+k)
  const bind=ref.live.root.matrixWorld.clone().multiply(originalSkin.boneInverses[i].clone().invert())
  return v(0,0,1).transformDirection(bind.invert())
})
function axesAt(root,side){
  const pos=prefix=>root.getObjectByName('Bone'+prefix+side).getWorldPosition(v())
  const hip=pos('Leg'),k=pos('Calf'),a=pos('Foot'),d=a.clone().sub(k).normalize()
  const x=v().setFromMatrixColumn(root.getObjectByName('BoneCalf'+side).matrixWorld,1).projectOnPlane(d).normalize()
  const z=d.clone().cross(x).normalize()
  const map=matrix().set(x.x,x.y,x.z,-x.dot(k),d.x,d.y,d.z,-d.dot(k),z.x,z.y,z.z,-z.dot(k),0,0,0,1)
  map.premultiply(matrix().makeScale(1000,1000,1000))
  const t=toe[side].clone().transformDirection(root.getObjectByName('BoneFoot'+side).matrixWorld).transformDirection(map)
  return {root,map,length:k.distanceTo(a)*1000,knee:r(hip.sub(k).negate().angleTo(d)*180/PI),
    pitch:r(Math.atan2(-t.y,t.z)*180/PI)}
}
function update(obj,frame){
  const m=matrix().multiplyMatrices(frame.map,frame.root.getObjectByName(obj.joint).matrixWorld).multiply(obj.inverse)
  for(const list of obj.geometry)for(const {origin,p} of list)p.copy(origin).applyMatrix4(m)
  for(const face of obj.tri){
    const {a,b,c}=face
    face.normal.subVectors(b,a).cross(tmp.subVectors(c,a)).normalize()
    face.minX=min(a.x,b.x,c.x);face.maxX=max(a.x,b.x,c.x)
    face.minY=min(a.y,b.y,c.y);face.maxY=max(a.y,b.y,c.y)
    face.minZ=min(a.z,b.z,c.z);face.maxZ=max(a.z,b.z,c.z)
  }
  if(!obj.tree)obj.tree=tree(obj.tri.slice())
  else refit(obj.tree)
}
const tmp=v()
function refit(n){
  let a
  if(n.group)a=n.group
  else {refit(n.l);refit(n.r);a=[n.l,n.r]}
  n.minX=n.minY=n.minZ=Infinity
  n.maxX=n.maxY=n.maxZ=-Infinity
  for(const t of a){
    n.minX=min(n.minX,t.minX);n.maxX=max(n.maxX,t.maxX)
    n.minY=min(n.minY,t.minY);n.maxY=max(n.maxY,t.maxY)
    n.minZ=min(n.minZ,t.minZ);n.maxZ=max(n.maxZ,t.maxZ)
  }
  return n
}
function tree(list){
  const n=refit({group:list})
  if(list.length<=7)return n
  const sizes=[n.maxX-n.minX,n.maxY-n.minY,n.maxZ-n.minZ]
  const k='XYZ'[sizes.indexOf(max(...sizes))],a='min'+k,b='max'+k
  list.sort((l,r)=>l[a]+l[b]-r[a]-r[b])
  n.l=tree(list.slice(0,list.length>>1));n.r=tree(list.slice(list.length>>1))
  n.group=null
  return n
}
function overlaps(a,b){
  return a.minX<=b.maxX&&a.maxX>=b.minX&&a.minY<=b.maxY&&a.maxY>=b.minY&&a.minZ<=b.maxZ&&a.maxZ>=b.minZ
}

// Cut both triangles by each other's plane and intersect their collinear
// intervals. A positive shared length with a transverse cut of both interiors
// is a crossing, not a depth or volume measurement.
const p=v(),q=v(),u=v(),w=v(),axis=v()
function cut(tri,plane,lo,hi){
  const {a,b,c}=tri,n=plane.normal
  const x=tmp.subVectors(a,plane.a).dot(n)
  const y=tmp.subVectors(b,plane.a).dot(n)
  const z=tmp.subVectors(c,plane.a).dot(n)
  if(min(x,y,z)>=-eps||max(x,y,z)<=eps)return false
  if((x>0)!==(y>0)){
    lo.lerpVectors(a,b,x/(x-y))
    if((x>0)!==(z>0))hi.lerpVectors(a,c,x/(x-z))
    else hi.lerpVectors(b,c,y/(y-z))
  }else{
    lo.lerpVectors(a,c,x/(x-z))
    hi.lerpVectors(b,c,y/(y-z))
  }
  return true
}
function crossing(a,b){
  if(!cut(a,b,p,q)||!cut(b,a,u,w))return
  const len=axis.subVectors(q,p).length()
  if(len<eps)return
  axis.normalize()
  const s=u.sub(p).dot(axis),t=w.sub(p).dot(axis)
  const start=max(min(s,t),0),end=min(max(s,t),len)
  if(end-start<=eps)return
  return {a:p.clone().addScaledVector(axis,start),b:p.clone().addScaledVector(axis,end),
    from:a.material,to:b.material}
}
function intersect(tri,n,hits){
  if(!overlaps(tri,n))return
  if(n.group){
    for(const b of n.group)if(overlaps(tri,b)){
      const hit=crossing(tri,b)
      if(hit)hits.push(hit)
    }
  }else{
    intersect(tri,n.l,hits);intersect(tri,n.r,hits)
  }
}
const hitPoint=v(),ray=new Ray()
function blocked(n){
  let near=0,far=Infinity
  for(const [axis,k] of [['x','X'],['y','Y'],['z','Z']]){
    const dir=ray.direction[axis],o=ray.origin[axis]
    if(abs(dir)<1e-12){
      if(o<n['min'+k]||o>n['max'+k])return false
    }else{
      const a=(n['min'+k]-o)/dir,b=(n['max'+k]-o)/dir
      near=max(near,min(a,b));far=min(far,max(a,b))
      if(near>far)return false
    }
  }
  if(!n.group)return blocked(n.l)||blocked(n.r)
  return n.group.some(t=>ray.intersectTriangle(t.a,t.b,t.c,false,hitPoint)&&hitPoint.distanceTo(ray.origin)>.025)
}
function visible(hit,leg,directions){
  ray.origin.lerpVectors(hit.a,hit.b,.5)
  return directions.some(d=>{
    ray.direction.copy(d)
    return !blocked(leg.shin.tree)&&!blocked(leg.thigh.tree)&&!blocked(leg.boot.tree)
  })
}
function stats(hits){
  if(!hits.length)return null
  let y0=Infinity,y1=-Infinity,z0=Infinity,z1=-Infinity,x0=Infinity,x1=-Infinity,length=0
  const pairs=new Set()
  for(const h of hits){
    pairs.add(h.from+'/'+h.to)
    for(const p of [h.a,h.b]){
      x0=min(x0,p.x);x1=max(x1,p.x)
      y0=min(y0,p.y);y1=max(y1,p.y)
      z0=min(z0,p.z);z1=max(z1,p.z)
    }
    length+=h.a.distanceTo(h.b)
  }
  return {pairs:hits.length,segmentSum:r(length),x:[r(x0),r(x1)],y:[r(y0),r(y1)],z:[r(z0),r(z1)],materials:[...pairs].sort()}
}
function compare(leg,side,region){
  const knee=region==='knee',hits=[]
  const target=knee?leg.thigh:leg.boot
  for(const tri of leg.shin.tri){
    if(!tri.changed)continue
    if(knee?tri.minZ>=0:tri.maxZ<=0)continue
    intersect(tri,target.tree,hits)
  }
  const inZone=[]
  for(const h of hits){
    const s=knee?-1:1
    if(max(s*h.a.z,s*h.b.z)<=eps)continue
    if(h.a.z*h.b.z<0){
      const cut=h.a.clone().lerp(h.b,h.a.z/(h.a.z-h.b.z))
      if(h.a.z*s<0)h.a=cut;else h.b=cut
    }
    if(h.a.distanceTo(h.b)>eps)inZone.push(h)
  }
  const bare=inZone.filter(h=>hard.has(h.from)&&hard.has(h.to))
  const elastic=inZone.filter(h=>h.from==='rubber'||h.to==='rubber')
  const other=inZone.filter(h=>h.from!=='rubber'&&h.to!=='rubber'&&(!hard.has(h.from)||!hard.has(h.to)))
  const x=side==='R'?-1:1,z=knee?-1:1
  const directions=[v(x,0,0),v(-x,0,0),v(0,0,z),v(x,-.38,z).normalize(),v(-x,-.38,z).normalize(),
    v(0,-.84,z).normalize(),v(0,.84,z).normalize()]
  const exposed=bare.filter(h=>visible(h,leg,directions))
  const features=exposed.filter(h=>knee?(h.a.y+h.b.y)*.5>=.20*leg.length:
    (h.a.z+h.b.z)*.5>=155&&(h.a.y+h.b.y)*.5<.77*leg.length)
  const blue=bare.filter(h=>h.to==='blue')
  return {data:{hard:stats(bare),visibleHard:stats(exposed),primaryZone:stats(features),
    bootBlue:stats(blue),soft:stats(elastic),mixed:stats(other)},
    contacts:{all:inZone,hard:bare,exposed}}
}
function move(index,time,collectDrawings=false){
  const root=pose(index,time)
  const rows=[]
  for(const side of sides){
    const f=axesAt(root,side)
    for(const id of ids){
      const leg=source[id].legs[side]
      for(const name of ['boot','thigh','shin'])update(leg[name],f)
      leg.length=f.length
      const row={id,side,time:round(time*1e6)/1e6,kneeAngle:f.knee,toeAngle:f.pitch}
      for(const zone of ['knee','ankle']){
        const {data,contacts}=compare(leg,side,zone)
        row[zone]=data
        if(collectDrawings)row[zone].segments=contacts
      }
      rows.push(row)
    }
  }
  return rows
}

function sectionPoint(a,b,x){
  if((a.x>x)===(b.x>x))return
  const t=(x-a.x)/(b.x-a.x)
  return [a.z+(b.z-a.z)*t,a.y+(b.y-a.y)*t]
}
const choices=[
  ['Stand',1.3,'L','knee',-68],
  ['Walk',10/60,'L','knee',130],
  ['Walk',.3,'L','ankle',120],
  ['Attack',11/60,'R','ankle',-30],
  ['Death',1.2,'L','knee',-110]
]

function summarise(records){
  const stats={}
  const series=records.map(p=>p.time)
  for(const part of ['knee','ankle']){
    stats[part]=pair(['hard','visibleHard','primaryZone','bootBlue','mixed','soft'],metric=>{
      const matches=records.filter(row=>row[part][metric])
      const ranges=[]
      for(const row of matches){
        if(!ranges.length||row.time-ranges.at(-1)[1]>.017)ranges.push([row.time,row.time])
        else ranges.at(-1)[1]=row.time
      }
      const range=key=>[min(...matches.map(m=>m[key])),max(...matches.map(m=>m[key]))]
      const bounds=key=>[min(...matches.map(m=>m[part][metric][key][0])),max(...matches.map(m=>m[part][metric][key][1]))]
      return matches.length?{count:matches.length,ranges,kneeAngle:range('kneeAngle'),toeAngle:range('toeAngle'),
        x:bounds('x'),y:bounds('y'),z:bounds('z')}:{count:0}
    })
  }
  return {count:series.length,...stats}
}
const report={
  inputs:pair(ids,id=>({path:paths[id],sha256:source[id].sha256,
    shinFaces:pair(sides,side=>{
      const tris=source[id].legs[side].shin.tri
      return {all:tris.length,changed:tris.filter(t=>t.changed).length}
    })})),
  method:{
    units:'mm / s / degrees',
    poses:'本地 PLACEHOLDER_SC2 原生关节。Stand、Walk、Attack 全动作和 Death 前 1.8 秒按 60 Hz 取姿，含末端点。Death 余段在 tail 另记五个时刻，不计入主表。',
    legs:'同侧原生 BoneCalf、BoneLeg、BoneFoot，仅取完全单骨绑定。沿各自 GLB 的逆绑定矩阵和该时刻骨矩阵计算顶点。排除两款胫甲同材料、同三个顶点的共用面，包括原护膝和内芯。',
    frame:'以膝点为原点，y 正向指向踝点，x 为胫骨局部 Y 在截面上投影，z 为 y 叉乘 x，正向朝脚尖。kneeAngle 为大腿至小腿折角，伸直为零；toeAngle 为靴底前向相对 z 的矢状面仰角，正为抬脚尖。',
    zones:'knee 为改动胫甲在 z<0 与大腿相交。ankle 为改动胫甲在 z>0 与靴件相交。跨零点的交段在该处分割。',
    contact:'双方三角形分别跨过对方平面并在相交直线上有正长重合。排除共面和相切；公差 0.0001 mm。pairs 是相交三角面对数，segmentSum 为各三角面对的相交线段长度之和（不去重）。x、y、z 是交线各方向极值。均不能作为穿入深度、重叠体积或严重度排序。',
    material:'hard 只计两面材料均为 armor、steel、blue、brass、white。包括硬件边沿及附件；bootBlue 单列对蓝色靴面。soft 至少一侧是 rubber。mixed 涉及 iron、black、bore 等，可能是外部金属，也可能是暗层或搭接，不能一律认定为软材或无问题。',
    visibleHard:'从每个硬交段中点发射七条射线，至少一个方向未被同腿三组网格遮挡，忽略距起点 0.025 mm 内的自交。方向为左右、局部前（踝）或后（膝）、左右斜向、上下斜向。只代表孤立单腿的外露可能，未考虑另一条腿、枪和躯干，未验证战场视角。',
    primaryZone:'外露候选中，膝后距膝达 20% 骨长或更远；踝前距膝小于 77% 骨长且向前达 155 mm。以交段中点归类，用于将结构扩张与原有端部套接区分。仅作定位，不是通过阈值。',
    limits:'对逐个离散姿势的表面横交进行分析。未见交线不能排除包埋、采样间短暂接触和装配边缘重叠。两个版本不按面数作严重度比较。'
  },fps:60,summary:{},frames:{}
}
for(const [index,clip] of referenceClips.entries()){
  const times=[]
  for(let i=0;i/60<clip.duration-.0005;i++)times.push(i/60)
  times.push(clip.duration)
  const rows=times.flatMap(time=>move(index,time))
  report.frames[clip.key]=rows
  const summary=report.summary[clip.key]=pair(sides,side=>pair(ids,id=>
    summarise(rows.filter(row=>row.id===id&&row.side===side))))
  for(const side of sides)for(const id of ids){
    const row=summary[side][id]
    console.log(clip.key,side,id,row.count,...['knee','ankle'].map(zone=>
      ['hard','visibleHard','primaryZone','bootBlue','mixed','soft'].map(k=>row[zone][k].count).join('/')))
  }
}
report.tail=[2,3,4.5,6,8.333].flatMap(t=>move(3,t))
await mkdir(out,{recursive:true})

// Every marker comes from a second cut of an actual three-dimensional
// intersection segment. We don't infer a collision from a projected overlap.
function sectionDrawing([key,t,side,zone,x]){
  const rows=move(referenceClips.findIndex(c=>c.key===key),t,true)
  const panel={key,t,side,zone,x}
  for(const id of ids){
    const row=rows.find(row=>row.id===id&&row.side===side)
    const leg=source[id].legs[side],target=zone==='knee'?'thigh':'boot'
    const drawing=panel[id]={kneeAngle:row.kneeAngle,toeAngle:row.toeAngle,
      shin:[],opposing:[],liner:[],rubber:[],crossings:[]}
    for(const {a,b,from,to} of row[zone].segments.hard){
      const p=sectionPoint(a,b,x)
      if(p)drawing.crossings.push({p:p.map(r),from,to})
    }
    for(const part of ['shin',target])for(const tri of leg[part].tri){
      const {a,b,c,material,changed}=tri
      const points=[sectionPoint(a,b,x),sectionPoint(b,c,x),sectionPoint(c,a,x)].filter(Boolean)
      if(points.length!==2)continue
      const group=material==='rubber'?'rubber':
        !hard.has(material)?'liner':part===target?'opposing':changed?'shin':'liner'
      drawing[group].push(points.map(p=>p.map(r)))
    }
  }
  return panel
}
report.sections=choices.map(sectionDrawing)
await writeFile(out+'/report.json',JSON.stringify(report,null,2)+'\n')
for(const actor of Object.values(source)){actor.motion.dispose();actor.asset.dispose()}
ref.dispose()
const {makeBoard}=await import('./cp5-leg-board.mjs')
await makeBoard(report,out)
