// PLACEHOLDER_SC2. Offline study drawings from the local motion desk.
// Run from the project root. No animation or 3D asset is written.
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {Vector3} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {createCanvas,GlobalFonts,ImageData} from '@napi-rs/canvas'
import {Marine12Stage,Marine12Motion} from '../../../showcase/units/marine12.mjs'
import {pathToFileURL} from 'node:url'
import {localRig} from './local-rig.mjs'

const v=(...x)=>new Vector3(...x)
const {min,max,abs,round,ceil,floor,sqrt}=Math
export const baselineFile='assets/units/marine/12/Marine-12-B.glb'
export const atTime=1.3

// Use the original B file even if the live showcase has since switched
// models. Importing these operators from CP4 must not run the CP2 drawing.
export async function poseSet(files={B:baselineFile}){
  const ref=await localRig()
  ref.sample(0,atTime)
  ref.root.updateMatrixWorld(true)
  const roots={SC2:ref.live.root},instances=[]
  for(const [name,path] of Object.entries(files)){
    const data=await readFile(path)
    const gltf=await new GLTFLoader().parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.length),'')
    const asset=new Marine12Stage(gltf),motion=new Marine12Motion(asset,ref)
    motion.sample('Stand',atTime,false)
    asset.root.updateMatrixWorld(true)
    roots[name]=asset.root
    instances.push({asset,motion})
  }
  return {roots,dispose(){
    for(const {asset,motion} of instances){
      motion.dispose()
      asset.dispose()
    }
    ref.dispose()
  }}
}

// Use weights to identify anatomical triangles, including blended joints.
// Pose every vertex with the complete original set of skin influences.
export function collect(root){
  const leg={R:[],L:[]}
  root.traverseVisible(mesh=>{
    if(!mesh.isSkinnedMesh)return
    const {index,attributes:{position,skinIndex,skinWeight}}=mesh.geometry
    const kinds=mesh.skeleton.bones.map(({name})=>/^Bone(Hip|Leg|Calf|Foot)([LR])$/.exec(name))
    const vertices=Array.from({length:position.count},(_,i)=>{
      const weights=[]
      for(let c=0;c<4;c++){
        const w=skinWeight.getComponent(i,c),k=kinds[skinIndex.getComponent(i,c)]
        if(k&&w>0)weights.push([k[1],k[2],w])
      }
      const p=mesh.getVertexPosition(i,v()).applyMatrix4(mesh.matrixWorld).multiplyScalar(1000)
      return {p,weights}
    })
    for(let i=0;i<(index?.count??position.count);i+=3){
      const t=[0,1,2].map(k=>vertices[index?index.getX(i+k):i+k])
      const votes={R:0,L:0},groups={}
      for(const vert of t)for(const [name,side,w] of vert.weights){
        votes[side]+=w
        groups[name]=(groups[name]??0)+w
      }
      const side=votes.R>votes.L?'R':'L'
      if(votes[side]<1.5)continue
      const group=Object.keys(groups).sort((a,b)=>groups[b]-groups[a])[0]
      leg[side].push({pts:t.map(a=>a.p),group})
    }
  })
  return leg
}

export function frame(root,side,segment='shin'){
  const joint=name=>root.getObjectByName(name)
  const point=name=>joint(name).getWorldPosition(v()).multiplyScalar(1000)
  const [a,b]=segment==='shin'?['Calf','Foot']:['Leg','Calf']
  const bone='Bone'+a+side
  const start=point(bone),end=point('Bone'+b+side)
  const down=end.clone().sub(start).normalize()
  const x=v().setFromMatrixColumn(joint(bone).matrixWorld,1).projectOnPlane(down).normalize()
  if(x.x<0)x.negate()
  const z=down.clone().cross(x).normalize()
  return {start,end,down,x,z,length:start.distanceTo(end)}
}
export function local(tris,f){
  return tris.map(({pts,group})=>({group,p:pts.map(p=>{
    const t=p.clone().sub(f.start)
    return [t.dot(f.x),t.dot(f.down),t.dot(f.z)]
  })}))
}
const rounded=x=>round(x*100)/100
const tuple=v=>v.toArray().map(rounded)
const avg=list=>list.reduce((a,b)=>a+b,0)/list.length
const lerp=(a,b,k)=>a+(b-a)*k
// Intersect a plane normal to the bone. Never infer spans from control
// points or a projected silhouette. The farthest crossing counts even if
// it belongs to a rivet rather than the primary casting.
export function section(tris,y){
  const lines=[]
  for(const {p,group} of tris){
    const q=[]
    for(let i=0;i<3;i++){
      const a=p[i],b=p[(i+1)%3]
      if((a[1]>y)===(b[1]>y))continue
      const t=(y-a[1])/(b[1]-a[1])
      q.push([lerp(a[0],b[0],t),lerp(a[2],b[2],t)])
    }
    if(q.length===2)lines.push({a:q[0],b:q[1],group})
  }
  if(!lines.length)throw Error('Missing section at '+y)
  function spans(fragments){
    const p=fragments.flatMap(seg=>[seg.a,seg.b])
    const vals=i=>p.map(p=>p[i]),x=vals(0),z=vals(1)
    return {width:rounded(max(...x)-min(...x)),depth:rounded(max(...z)-min(...z)),
      x:[min(...x),max(...x)].map(rounded),z:[min(...z),max(...z)].map(rounded)}
  }
  const byBone={}
  for(const group of new Set(lines.map(s=>s.group))){
    const pieces=lines.filter(line=>line.group===group)
    byBone[group]={segments:pieces.length,...spans(pieces)}
  }
  return {lines,measures:{...spans(lines),byBone}}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const dir='output/Marine-12/B2'
  await mkdir(dir,{recursive:true})
  const {roots,dispose}=await poseSet()
  const models={SC2:collect(roots.SC2),B:collect(roots.B)}
  const joint=name=>roots.SC2.getObjectByName(name)
  const shin=frame(roots.SC2,'R')
  const leg=Object.fromEntries(Object.keys(models).map(m=>[m,local(models[m].R,shin)]))
  GlobalFonts.registerFromPath('/System/Library/Fonts/Hiragino Sans GB.ttc','Han')
  GlobalFonts.registerFromPath('/System/Library/Fonts/Menlo.ttc','Tech')
  const paper='#f1f2ef',ink='#142e43',soft='#526b79',blue='#21598d',orange='#c16a24'
  const text=(g,t,x,y,n,col=ink,align='left',bold=500,font='Han')=>{
    g.fillStyle=col;g.textAlign=align;g.textBaseline='middle';g.font=bold+' '+n+'px '+font;g.fillText(t,x,y)
  }
  const rect=(g,x,y,w,h,color)=>{g.fillStyle=color;g.fillRect(x,y,w,h)}
  function line(g,x0,y0,x1,y1,color=ink,width=2,dash=[]){
    g.beginPath();g.moveTo(x0,y0);g.lineTo(x1,y1)
    g.lineWidth=width;g.strokeStyle=color;g.setLineDash(dash);g.stroke();g.setLineDash([])
  }
  const rgb=c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16))
  const angles={front:([x,y,z])=>[x,y,z],side:([x,y,z])=>[z,y,-x],back:([x,y,z])=>[-x,y,-z]}

  // Draw the orthographic projection with a depth buffer. The colours only
  // distinguish anatomical pieces and lighting. Source material is not used.
  function projection(tris,view,width,height,scale,cx,cy,colour){
    const N=width*height
    const depth=new Float32Array(N).fill(-Infinity)
    const image=new Uint8ClampedArray(N*4)
    const groups=colour?{Calf:colour,Leg:colour,Foot:colour,Hip:colour}:
      {Calf:'#a5b3bd',Foot:'#657c91',Leg:'#8d9ba5',Hip:'#637787'}
    const pal=Object.fromEntries(Object.entries(groups).map(([k,c])=>[k,rgb(c)]))
    for(const {p,group} of tris){
      const [a,b,c]=p.map(angles[view]).map(([x,y,z])=>[cx+x*scale,cy+y*scale,z])
      const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2]
      const vx=c[0]-a[0],vy=c[1]-a[1],vz=c[2]-a[2],det=ux*vy-uy*vx
      if(abs(det)<1e-7)continue
      const normal=v((uy*vz-uz*vy)*scale,(uz*vx-ux*vz)*scale,det)
        .normalize().multiplyScalar(Math.sign(det))
      const diffuse=max(0,-.47*normal.x-.6*normal.y+.645*normal.z)
      const shine=max(0,-.27*normal.x-.34*normal.y+.90*normal.z)**16
      const base=pal[group].map(k=>colour?k*(.65+.55*diffuse)+43*shine:
        k*(.49+.65*diffuse)+45*shine)
      const x0=max(0,ceil(min(a[0],b[0],c[0]))),x1=min(width-1,floor(max(a[0],b[0],c[0])))
      const y0=max(0,ceil(min(a[1],b[1],c[1]))),y1=min(height-1,floor(max(a[1],b[1],c[1])))
      for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
        const u=((x-a[0])*vy-(y-a[1])*vx)/det,w=((y-a[1])*ux-(x-a[0])*uy)/det
        if(u<-.0000001||w<-.0000001||u+w>1.0000001)continue
        const z=a[2]+u*uz+w*vz,i=y*width+x
        if(z<=depth[i])continue
        depth[i]=z
        for(let k=0;k<3;k++)image[4*i+k]=base[k]
        image[4*i+3]=255
      }
    }
    for(let i=width+1;i<N-width-1;i++)if(depth[i]>-Infinity){
      let occluded=false
      for(const o of [-1,1,width,-width])if(depth[i+o]<depth[i]-11)occluded=true
      if(occluded)for(let k=0;k<3;k++)image[4*i+k]*=.64
    }
    const result=createCanvas(width,height)
    result.getContext('2d').putImageData(new ImageData(image,width,height),0,0)
    return result
  }

  async function guide(){
    const width=2472,height=1470
    const canvas=createCanvas(width,height),g=canvas.getContext('2d')
    rect(g,0,0,width,height,'#f4f5f2')
    // Same pose. Remove only the heading of the right boot for the three
    // illustrations. The horizontal sole and the bend of the knee are retained.
    const x=v().setFromMatrixColumn(joint('BoneFootR').matrixWorld,1)
    x.y=0;x.normalize()
    if(x.x<0)x.negate()
    const footFrame={x,down:v(0,-1,0),z:v(-x.z,0,x.x),start:shin.start}
    const tris=local(models.SC2.R.filter(t=>t.group!=='Hip'),footFrame)
    const views=['front','side','back']
    for(let i=0;i<3;i++){
      const view=views[i],left=width/3*i
      const span=tris.flatMap(t=>t.p.map(p=>angles[view](p))).filter(p=>p[1]>-330)
      const x0=min(...span.map(a=>a[0])),x1=max(...span.map(a=>a[0]))
      const image=projection(tris,view,1600,2520,2.04,800-(x0+x1)*1.02,740)
      g.drawImage(image,left+12,72,800,1260)
      text(g,['FRONT','OUTER SIDE','BACK'][i],left+412,1400,32,soft,'center',600,'Tech')
    }
    await writeFile(dir+'/leg-guide.png',canvas.toBuffer('image/png'))
  }
  await guide()

  const levels=[20,40,50,60,70,80]
  const report={
    unit:'mm',pose:'Stand',seconds:atTime,
    files:{SC2:'PLACEHOLDER_SC2.live',B:baselineFile},
    method:[
      '两件模型使用 localRig 与 Marine12Motion 的同一关节矩阵，各用自己的逆绑定和权重，世界坐标（米）乘 1000。未按各自外壳高度再做归一化。',
      '只保留同一侧 BoneHip、BoneLeg、BoneCalf、BoneFoot 合计权重达到三角形三个顶点权重总量一半的面。排除头、身、另一腿、武器和盾。byBone 按三个顶点权重合计最多的骨划分。',
      '在膝轴 BoneCalf 至踝轴 BoneFoot、髋部大腿轴 BoneLeg 至膝轴的指定百分比处作垂直轴线的平面。宽向为起始骨本地 +Y 投影到切面后归一化并指向角色左侧，厚向为腿轴方向叉乘宽向。',
      '用切面与各个三角形相交线段端点的极差计算宽和厚。包含同侧各腿段、膝甲、紧固件、软接头和靴踝附件。所有值为该姿势的外廓，不代表壁厚、直径或可灌注面积。',
      'sections.png 画角色右腿同尺正、外侧投影及切面；leg-guide.png 仅用于形体参考，按右靴朝向排正并保留站姿的膝踝夹角。'
    ],
    eligibility:{},data:{}
  }
  const drawings=[]
  for(const id of Object.keys(models))report.eligibility[id]={R:models[id].R.length,L:models[id].L.length}
  for(const [segment,samples] of [['shin',levels],['thigh',[20,35,50,65,80]]]){
    const segmentData=report.data[segment]={}
    for(const side of ['R','L']){
      const f=frame(roots.SC2,side,segment)
      const block=segmentData[side]={from:tuple(f.start),to:tuple(f.end),length:rounded(f.length),
        xUnit:f.x.toArray(),depthUnit:f.z.toArray(),axisUnit:f.down.toArray(),sections:[]}
      const source=local(models.SC2[side],f),candidate=local(models.B[side],f)
      for(const level of samples){
        const y=f.length*level/100
        const base=section(source,y),b=section(candidate,y)
        if(side==='R'&&segment==='shin')drawings.push({level,y,sc2:base,b})
        const changePct={}
        for(const k of ['width','depth'])changePct[k]=rounded(100*(b.measures[k]/base.measures[k]-1))
        block.sections.push({percent:level,axialDistance:rounded(y),SC2:base.measures,B:b.measures,changePct})
      }
    }
  }
  for(const side of ['R','L']){
    const data=report.data.shin[side]
    const mid=data.sections.filter(d=>d.percent>=40&&d.percent<=70)
    data.average40to70={}
    for(const k of ['width','depth']){
      const SC2=avg(mid.map(s=>s.SC2[k])),B=avg(mid.map(s=>s.B[k]))
      data.average40to70[k]={SC2:rounded(SC2),B:rounded(B),changePct:rounded(100*(B/SC2-1))}
    }
  }
  await writeFile(dir+'/sections.json',JSON.stringify(report,null,2)+'\n')

  const W=3000,H=1900
  const sheet=createCanvas(W,H),g=sheet.getContext('2d')
  const label=(t,x,y,n,c=ink,a='left',w=500,f='Han')=>text(g,t,x,y,n,c,a,w,f)
  const tech=(t,x,y,n,c=ink,a='left',w=500)=>label(t,x,y,n,c,a,w,'Tech')
  const rule=(x,y,X,Y,col='#a6b7bd',w=2,dash=[])=>line(g,x,y,X,Y,col,w,dash)
  const circle=(x,y,r,fill)=>{
    g.beginPath();g.arc(x,y,r,0,2*Math.PI);g.fillStyle=fill;g.fill()
  }
  const percent=x=>(x<0?'-':'+')+abs(x).toFixed(1)+'%'
  const span=d=>round(d.width)+' × '+round(d.depth)
  const overall=report.data.shin.R.average40to70
  const delta=key=>((1-overall[key].B/overall[key].SC2)*100).toFixed(1)

  // Side and frontal outlines are taken from the two extrema at each axial
  // station. They share the same registration and scale. No 2D silhouette is
  // used to determine the measurements printed alongside the actual sections.
  function silhouette(tris,index,start,finish){
    const rows=ceil(finish-start)
    const lo=new Float64Array(rows).fill(Infinity),hi=new Float64Array(rows).fill(-Infinity)
    for(const {p} of tris)for(let i=0;i<3;i++){
      const a=p[i],b=p[(i+1)%3]
      const t0=max(0,ceil(min(a[1],b[1])-start))
      const t1=min(rows-1,floor(max(a[1],b[1])-start))
      if(t0>t1||abs(a[1]-b[1])<1e-10)continue
      for(let j=t0;j<=t1;j++){
        const x=lerp(a[index],b[index],(j+start-a[1])/(b[1]-a[1]))
        lo[j]=min(lo[j],x);hi[j]=max(hi[j],x)
      }
    }
    return {lo,hi}
  }
  const top=372,base=598,height=936
  const profiles=[['front',163,420,'正面'],['side',597,778,'外侧 · 脚尖朝右']]
  const extents=profiles.map(([view])=>{
    const edges=Object.values(leg).map(tris=>silhouette(tris,view==='front'?0:2,-360,1060))
    const x1=min(...edges.map(o=>min(...o.lo))),x2=max(...edges.map(o=>max(...o.hi)))
    return {span:x2-x1,mid:(x1+x2)/2}
  })
  const scale=min(.86,...profiles.map((p,i)=>(p[2]-20)/extents[i].span))
  function profile(view,begin,width,header){
    const front=view==='front'
    const centre=begin+width/2-extents[front?0:1].mid*scale
    label(header,begin+width/2,335,33,ink,'center',700)
    g.save()
    g.beginPath();g.rect(begin,top,width,height);g.clip()
    for(const [id,col] of [['SC2',blue],['B',orange]]){
      const shape=projection(leg[id],view,width*2,height*2,2*scale,(centre-begin)*2,(base-top)*2,col)
      g.globalAlpha=id==='B'?.59:.31
      g.drawImage(shape,begin,top,width,height)
    }
    g.globalAlpha=1
    for(const [id,col] of [['SC2',blue],['B',orange]]){
      const start=(top-base)/scale
      const {lo,hi}=silhouette(leg[id],front?0:2,start,start+height/scale)
      g.beginPath()
      for(const values of [lo,hi]){
        let pen=false
        for(let j=0;j<values.length;j++){
          if(!Number.isFinite(values[j])){pen=false;continue}
          const x=centre+values[j]*scale,y=top+j*scale
          if(pen)g.lineTo(x,y);else g.moveTo(x,y)
          pen=true
        }
      }
      g.setLineDash([]);g.strokeStyle=col;g.lineWidth=4.8;g.lineJoin='round';g.stroke()
    }
    const veil=g.createLinearGradient(0,top,0,top+80)
    veil.addColorStop(0,paper);veil.addColorStop(1,paper+'00')
    g.fillStyle=veil;g.fillRect(begin,top,width,80)
    g.restore()
    rule(centre,base,centre,base+shin.length*scale,paper,5)
    rule(centre,base,centre,base+shin.length*scale,ink,2,[10,9])
    for(const [p,word] of [[0,'膝'],[1,'踝']]){
      const y=base+p*shin.length*scale
      circle(centre,y,12,paper);circle(centre,y,7,ink)
      if(front){
        rule(167,y,centre-14,y,soft,1.5,[5,6])
        label(word+'心',152,y,27,ink,'right',600)
      }
    }
    for(const {level,y,sc2,b} of drawings){
      const h=base+y*scale
      const axis=front?'x':'z'
      const a=sc2.measures[axis],z=b.measures[axis]
      const selected=level===50||level===70
      const left=front?169:centre+min(a[0],z[0])*scale-33
      const right=centre+max(a[1],z[1])*scale+34
      rule(left,h,right,h,'#ffffffc0',selected?5:3)
      rule(left,h,right,h,selected?ink:'#526b79',selected?2.7:1.6,selected?[]:[9,7])
      for(const [ranges,col] of [[a,blue],[z,orange]])for(const dx of ranges){
        const p=centre+dx*scale
        circle(p,h,selected?7:5.4,paper);circle(p,h,selected?5:4,col)
      }
      if(front)tech(level+'%',152,h,selected?30:26,selected?ink:soft,'right',selected?700:500)
    }
  }
  function plotSection(record,x,y,k,col){
    // Thin paths are all the actual intersections, including liners. The
    // heavy line traces the visible exterior along rays from the joint axis.
    const lines=record.lines
    g.beginPath()
    for(const {a,b} of lines){
      g.moveTo(x+k*a[0],y+k*a[1]);g.lineTo(x+k*b[0],y+k*b[1])
    }
    g.strokeStyle=col+'68';g.lineWidth=1.6;g.setLineDash([]);g.stroke()
    const envelope=[]
    for(let i=0;i<=720;i++){
      const angle=2*Math.PI*i/720,dx=Math.cos(angle),dz=Math.sin(angle)
      let r=0
      for(const {a,b} of lines){
        const ux=b[0]-a[0],uz=b[1]-a[1],det=dx*uz-dz*ux
        if(abs(det)<1e-9)continue
        const u=(a[0]*dz-a[1]*dx)/det
        if(u<0||u>1)continue
        r=max(r,(a[0]*uz-a[1]*ux)/det)
      }
      envelope.push({x:x+dx*r*k,y:y+dz*r*k,r})
    }
    g.beginPath()
    for(let i=0;i<envelope.length;i++){
      const p=envelope[i]
      if(i&&p.r&&envelope[i-1].r&&abs(envelope[i-1].r-p.r)<14)g.lineTo(p.x,p.y)
      else g.moveTo(p.x,p.y)
    }
    g.strokeStyle=col;g.lineWidth=4.4;g.lineJoin='round';g.stroke()
    g.beginPath()
    for(const p of envelope)if(p.r)g.lineTo(p.x,p.y)
    g.closePath();g.fillStyle=col+'15';g.fill()
  }
  function panel({level,y,sc2,b},x,top){
    const width=474,centre=x+width/2,h=top+269,k=.596
    const highlight=level===50||level===70
    rect(g,x,top,width,628,highlight?'#fffef9':'#f9faf7')
    rect(g,x,top,width,highlight?5:2,highlight?ink:'#b7c6ca')
    tech(level+'%',x+26,top+46,39,ink,'left',700)
    label('距膝 '+round(y)+' mm',x+width-26,top+45,25,soft,'right')
    rule(centre-189,h,centre+189,h,'#aabdc5',1.5,[5,6])
    rule(centre,top+78,centre,top+460,'#aabdc5',1.5,[5,6])
    plotSection(sc2,centre,h,k,blue)
    plotSection(b,centre,h,k,orange)
    circle(centre,h,7,'#fffefa');circle(centre,h,4,ink)
    const a=sc2.measures,d=b.measures
    rule(x+24,top+468,x+width-24,top+468,'#c9d2d3',1.6)
    for(const [i,name,s,col] of [[0,'SC2',a,blue],[1,'12 B',d,orange]]){
      const yy=top+500+i*43
      tech(name,x+28,yy,28,col,'left',600)
      tech(span(s),x+width-28,yy,32,col,'right',600)
    }
    const ratio=key=>percent(100*(d[key]/a[key]-1))
    label('宽 '+ratio('width'),x+28,top+591,26,soft)
    label('厚 '+ratio('depth'),x+width-28,top+591,26,soft,'right')
  }

  rect(g,0,0,W,H,paper)
  rect(g,78,66,13,116,blue)
  label('小腿中下段，12 B 比原模窄 '+delta('width')+'%，前后厚度少 '+delta('depth')+'%',118,101,57,ink,'left',700)
  label('沿右腿膝心至踝心量取。取 40%、50%、60%、70% 四个截面的宽、厚均值。',119,174,31,soft)
  tech('SC2',2140,92,32,blue,'left',700)
  tech('12 B',2140,165,32,orange,'left',700)
  for(const [k,y,col] of [['SC2',92,blue],['B',165,orange]]){
    const t=round(overall.width[k])+' × '+round(overall.depth[k])+' mm'
    tech(t,2913,y,44,col,'right',700)
  }
  rule(80,232,2920,232,ink,3)
  label('右腿对照',81,283,39,ink,'left',700)
  label('胫骨轴竖直，两个模型同尺度叠放',319,284,28,soft)
  for(const [x,col,t] of [[969,blue,'SC2 原模'],[1205,orange,'12 B']]){
    rule(x,283,x+48,283,col,6)
    label(t,x+64,284,28,col,'left',600)
  }
  label('六处横截面',1450,283,39,ink,'left',700)
  label('从膝朝踝看，前方在下',1734,284,28,soft)
  label('宽 × 厚，单位 mm',2919,284,29,soft,'right')
  rule(1396,267,1396,1645,'#acbdc4',1.6)
  for(const p of profiles)profile(...p)
  for(let i=0;i<5;i++)rect(g,90+i*100*scale,1326,100*scale,13,i%2?'#94a8b2':ink)
  tech('500 mm',112+500*scale,1332,26,ink)
  label('两图以膝踝轴对齐，靴底随之倾斜。',1341,1331,28,soft,'right')
  for(const [i,d] of drawings.entries())panel(d,1448+(i%3)*498,332+Math.floor(i/3)*659)
  for(const [row,level,idx,side] of [[0,50,0,'后'],[1,70,1,'前']]){
    const y=1463+row*122
    const {sc2,b}=drawings.find(a=>a.level===level)
    const a=round(abs(sc2.measures.z[idx])),d=round(abs(b.measures.z[idx]))
    rule(82,y-49,1344,y-49,'#bcc9ce',1.6)
    tech(level+'%',87,y,35,ink,'left',700)
    label('轴心到'+side+'缘',224,y,32,ink,'left',600)
    tech(a+' mm',563,y,35,blue,'right',700)
    tech('→',619,y,33,soft,'center')
    tech(d+' mm',815,y,35,orange,'right',700)
    label('12 B '+(side==='后'?'后侧少':'前侧少')+round(abs(sc2.measures.z[idx]-b.measures.z[idx]))+' mm',1336,y,34,ink,'right',700)
  }
  rule(80,1680,2920,1680,ink,3)
  label('量法',81,1743,31,ink,'left',700)
  label('取同一骨架待机第 1.30 秒的姿势，垂直于膝踝轴（长 '+shin.length.toFixed(1)+' mm）切开两套网格，量取截线端点的左右跨度和前后跨度。',211,1743,30,soft)
  label('范围',81,1808,31,ink,'left',700)
  label('保留同侧腿部的护板、软接头和紧固件，排除武器和盾。80% 处也切到足部附件。细线表示内部截线。',211,1808,30,soft)
  tech('MARINE  /  B2',2914,1743,32,blue,'right',700)
  tech('STAND   1.30 s',2914,1808,28,soft,'right')
  await writeFile(dir+'/sections.png',sheet.toBuffer('image/png'))
  dispose()
}
