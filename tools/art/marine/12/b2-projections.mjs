// PLACEHOLDER_SC2. Per-leg orthographic spans to compare with the turnaround.
// These are 2D projections with the other limbs removed, not physical sections.
import {writeFile,mkdir} from 'node:fs/promises'
import {Matrix4,Vector3} from 'three'
import {pathToFileURL} from 'node:url'
import {poseSet} from './b2-sections.mjs'
const v=()=>new Vector3()
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length
const round=n=>Math.round(n*1000)/1000

function outlines(root,view){
  const edges={R:[],L:[]}
  let hi=-Infinity,lo=Infinity
  root.traverseVisible(o=>{
    if(!o.isSkinnedMesh)return
    const {index,attributes:a}=o.geometry
    const flags=[],pts=[]
    for(let j=0;j<a.position.count;j++){
      let bi=0
      for(let i=1;i<4;i++)if(a.skinWeight.getComponent(j,i)>a.skinWeight.getComponent(j,bi))bi=i
      const b=o.skeleton.bones[a.skinIndex.getComponent(j,bi)].name
      flags.push(/^Bone(Leg|Calf|Foot|Hip)([LR])$/.exec(b)?.[2])
      const p=o.getVertexPosition(j,v()).applyMatrix4(o.matrixWorld).applyMatrix4(view)
      pts.push(p)
      if(b==='BoneHead')hi=Math.max(hi,p.y)
      if(b.startsWith('BoneFoot'))lo=Math.min(lo,p.y)
    }
    for(let i=0;i<index.count;i+=3){
      const ids=[index.getX(i),index.getX(i+1),index.getX(i+2)]
      for(const side of ['R','L']){
        if(!ids.some(j=>flags[j]===side))continue
        for(let k=0;k<3;k++)edges[side].push([pts[ids[k]],pts[ids[(k+1)%3]]])
      }
    }
  })
  return {edges,height:hi-lo}
}

function spans(root,view,edges,side,H){
  const pt=name=>root.getObjectByName(name+side).getWorldPosition(v()).applyMatrix4(view)
  const knee=pt('BoneCalf'),ankle=pt('BoneFoot')
  const axis=ankle.clone().sub(knee)
  axis.z=0
  axis.normalize()
  const cross=v().set(-axis.y,axis.x,0)
  function width(t){
    const mid=knee.clone().lerp(ankle,t)
    let lo=Infinity,hi=-Infinity
    for(const [p,q] of edges){
      const p1=p.clone().sub(mid),q1=q.clone().sub(mid)
      const a=p1.dot(axis),b=q1.dot(axis)
      if((a>0)===(b>0))continue
      const x=p1.lerp(q1,a/(a-b)).dot(cross)
      lo=Math.min(lo,x)
      hi=Math.max(hi,x)
    }
    return round((hi-lo)/H*100)
  }
  const pct=Array.from({length:17},(_,i)=>width(.5+i/100))
  return {samples:pct,mean:round(mean(pct))}
}

export function projections(roots){
  const frames={}
  for(const [name,yaw,tilt] of [['front',0,0],['side',Math.PI/2,0],['hero',-.39,.135]]){
    const view=new Matrix4().makeRotationX(tilt).multiply(new Matrix4().makeRotationY(yaw))
    const source=outlines(roots.SC2,view),H=source.height
    const result=frames[name]={yaw,tilt,H}
    for(const [id,root] of Object.entries(roots)){
      const parts=id==='SC2'?source:outlines(root,view)
      const R=spans(roots.SC2,view,parts.edges.R,'R',H),L=spans(roots.SC2,view,parts.edges.L,'L',H)
      result[id]={height:parts.height,L,R,mean:round(mean([L.mean,R.mean]))}
    }
  }
  return {method:'Stand 1.30 s，原模脚底到盔顶在对应视角的投影高度为共同 H（米）。按两侧腿独立投影，取主权重为腿、髋或靴的顶点所连面。膝踝投影连线上 50–66% 逐点作垂线，取最外缘跨度占 H 的百分比，再平均两腿。正侧为水平正交，主画方向仅估算。',frames}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const {roots,dispose}=await poseSet()
  const data=projections(roots)
  for(const [name,result] of Object.entries(data.frames))console.log(name,result.SC2.mean,result.B.mean)
  const out='output/Marine-12/B2'
  await mkdir(out,{recursive:true})
  await writeFile(out+'/projections.json',JSON.stringify(data,null,2)+'\n')
  dispose()
}
