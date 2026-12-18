// Static assembly studies only. No changed animation, source mesh or pose
// is written back. All comparisons are in elbow coordinates, metres.
import {readFile,writeFile} from 'node:fs/promises'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {Matrix4,Vector3,Box3} from 'three'
import {localRig} from './local-rig.mjs'
import {Marine12Stage,Marine12Motion} from '../../../showcase/units/marine12.mjs'
import {referenceClips} from '../../../showcase/units/reference-motion.mjs'
import {bvh,cross} from './cp5-upper-mesh.mjs'
const out='output/Marine-12/CP5',load=async path=>JSON.parse(await readFile(out+'/'+path,'utf8'))
const meta=await load('upper/anchors.json')
const refs=await localRig(),bytes=await readFile(meta.input)
const file=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'')
const suit=new Marine12Stage(file)
const motion=new Marine12Motion(suit,refs)
const v=(...args)=>new Vector3(...args)
const mat=()=>new Matrix4()
const n=v(...meta.mountNormal.stand)
const elbow=meta.standMatrices.BoneForeArmL.slice(12,15)
const y=v(...meta.anchors.wristL.stand).sub(v(...elbow)).normalize()
const base=mat().makeBasis(y.clone().cross(n).normalize(),y,n).setPosition(...elbow)
const socket=mat().fromArray(meta.standMatrices.BoneForeArmL).invert().multiply(base)
const inverse=new Map()
const chunks={}
for(const part of suit.root.children){
  if(part.name==='Root')continue
  let joint
  const data=[]
  part.traverse(m=>{
    if(!m.isSkinnedMesh)return
    const g=m.geometry
    const index=g.attributes.skinIndex.getX(0)
    joint=m.skeleton.bones[index].name
    inverse.set(joint,m.skeleton.boneInverses[index])
    data.push({points:Array.from({length:g.attributes.position.count},(_,i)=>v().fromBufferAttribute(g.attributes.position,i)),
      material:m.material.name,indices:g.index.array})
  })
  const box=new Box3()
  for(const {points} of data)for(const p of points)box.expandByPoint(p)
  chunks[part.name]={data,joint,box}
}
const range=new Box3(v(-.34,-.155,-.20),v(.34,.535,.34))
function convert(key,transform,trim=true){
  const tris=[]
  if(trim&&!chunks[key].box.clone().applyMatrix4(transform).intersectsBox(range))return null
  for(const {points,indices,material} of chunks[key].data){
    const p=points.map(a=>a.clone().applyMatrix4(transform))
    for(let i=0;i<indices.length;i+=3){
      const pts=[p[indices[i]],p[indices[i+1]],p[indices[i+2]]]
      const box=new Box3().setFromPoints(pts)
      if(trim&&(box.min.y>.535||box.max.y<-.155||box.min.z>.34||box.max.z<-.20||
               box.min.x>.34||box.max.x<-.34))continue
      tris.push({pts,box,color:material})
    }
  }
  return tris.length?bvh(tris):null
}
const source=socket.clone().invert().multiply(inverse.get('BoneForeArmL'))
const roll=degrees=>mat().makeRotationY(degrees*Math.PI/180)
function count(a,b){
  if(!b)return 0
  const segments=[]
  cross(a,b,segments)
  return segments.length
}
const main=Object.keys(chunks).filter(k=>!['mount','shield','cuffL'].includes(k))
const candidates=[]
const angles=Array.from({length:28},(_,i)=>i*5-90)
for(const angle of angles){
  // Shape proposal: shorten the plate around its existing central seat.
  // Keep the bracket, wrist, grip, and animated forearm unchanged.
  for(const length of (angle<=-45||angle===0?[482,450,420,390,360]:[482])){
    const m=roll(angle)
    const trim=mat().makeTranslation(0,.186,0).multiply(mat().makeScale(1,length/482,1)).multiply(mat().makeTranslation(0,-.186,0))
    const shield=convert('shield',m.clone().multiply(trim).multiply(source),false)
    const mount=convert('mount',m.multiply(source),false)
    candidates.push({shield,mount,angle,length,cuff:count(shield,convert('cuffL',source,false)),hits:[]})
  }
}
const poses=(await load('upper/poses.json')).samples
const frames=[]
for(const [index,clip] of referenceClips.entries()){
  const times=new Set(poses.filter(a=>a.clip===clip.key).map(a=>a.time))
  for(let i=0;i<clip.duration*60;i++)times.add(i/60)
  if(index===3)for(const t of [2,3,4.5,6,8.333])times.add(t)
  times.add(clip.duration)
  for(const time of [...times].sort((a,b)=>a-b)){
    const root=index===3?refs.fall.root:refs.live.root
    refs.sample(index,time)
    root.updateWorldMatrix(true,true)
    const jointWorld=name=>root.getObjectByName(name).matrixWorld
    const local=jointWorld('BoneForeArmL').clone().multiply(socket).invert()
    const items=main.map(key=>{
      const name=chunks[key].joint
      const matrix=local.clone().multiply(jointWorld(name)).multiply(inverse.get(name))
      return [key,convert(key,matrix)]
    })
    const sample={clip:clip.key,time}
    frames.push(sample)
    for(const c of candidates){
      const parts={}
      for(const [key,tree] of items){
        const plate=count(c.shield,tree),base=count(c.mount,tree)
        if(plate||base)parts[key]={plate,base}
      }
      if(Object.keys(parts).length)c.hits.push({...sample,parts})
    }
  }
}
const summary=candidates.map(({angle,length,cuff,hits})=>({
  angle,length,cuff,frames:hits.length,byClip:Object.fromEntries(referenceClips.map(c=>[c.key,hits.filter(h=>h.clip===c.key).length])),
  byPart:Object.fromEntries(main.map(k=>[k,hits.filter(h=>h.parts[k]).length])),
  mount:hits.filter(h=>Object.values(h.parts).some(p=>p.base)).length
}))
await writeFile(out+'/shield-study.json',JSON.stringify({
  method:'围绕左前臂肘至腕的轴将盾座与盾板一起旋转。正角为绕肘至腕方向的右手正转。每秒 60 个时间点加审阅点，倒地前 1.8 秒按同样方法，余段取五个时刻。先按原盾板 482 毫米测角，再在部分角度以座心等比缩短盾板纵轴。所有调整只用于离线推演，未动原模型与动画。按相交三角面统计有交线的取姿数，另报盾板与同段臂甲的相交面片对数。安装柱的配合面及需另开的安装孔不参加判定。未计共面、相切、表面最小余量或帧间运动。',frames,summary,
  details:candidates.map(({angle,length,hits})=>({angle,length,hits}))
},null,2)+'\n')
console.log(frames.length,'poses')
for(const c of summary.filter(r=>r.angle===0||r.frames<6))console.log(c.angle,c.length,c.frames,c.cuff,Object.values(c.byClip).join('/'),c.byPart.rifle,c.byPart.pauldronL,c.mount)
motion.dispose();suit.dispose();refs.dispose()
