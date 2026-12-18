// PLACEHOLDER_SC2. CP4 same-frame section and projection measurements.
// Run with: node tools/art/marine/12/b2-fit.mjs   (from the project root)
import {mkdir,writeFile} from 'node:fs/promises'
import {createCanvas,GlobalFonts} from '@napi-rs/canvas'
import {atTime,baselineFile,poseSet,collect,frame,local,section} from './b2-sections.mjs'
import {projections} from './b2-projections.mjs'

const out='output/Marine-12/B2/fit'
const files={B:baselineFile,B2:'assets/units/marine/12/Marine-12-B2.glb'}
const ids=['SC2','B','B2'],sides=['R','L']
const stations=[20,40,50,60,70]
const innerStations=[40,50,60,70]
const round=n=>Math.round(n*100)/100
const keyed=(keys,get)=>Object.fromEntries(keys.map(k=>[k,get(k)]))
const axes=['width','depth','outside','inside','rear','front']
const largerMagnitude=(a,b)=>Math.abs(a)>Math.abs(b)?a:b
function measurements(model,side,y){
  const m=section(model,y).measures
  const [a,b]=m.x
  return {...m,outside:side==='R'?-a:b,inside:side==='R'?b:-a,rear:-m.z[0],front:m.z[1]}
}
function difference(measures){
  return keyed(axes,k=>round(measures.B2[k]-measures.SC2[k]))
}
function sections(roots){
  const legs=keyed(ids,id=>collect(roots[id]))
  const report={
    pose:'Stand',seconds:atTime,unit:'mm',files:{SC2:'PLACEHOLDER_SC2.live',...files},
    method:[
      '三件模型共用 localRig 和 Marine12Motion 的待机关节矩阵，按各自的逆绑定和权重还原到世界坐标，米换算成毫米。',
      '保留同侧腿、髋、脚骨权重合计占一半及以上的三角面，包含软连接、甲片和紧固件。按髋膝踝所在侧分开计算，排除武器、盾与另一条腿。',
      '以 BoneCalf 至 BoneFoot 为轴。宽向取 BoneCalf 本地 Y 在截面上的投影，正向指向角色左，厚向为膝踝方向叉乘宽向。宽厚为截线端点的极差，四边距离由轴心起算。',
      '取 20%、40%、50%、60%、70% 五道切面。四道均值只取后四道等权计算。差值一律为 B2 减同侧原模，百分比变化除以同侧原模。',
      '80% 处与足骨附件相交，在 ankleCheck 单列，不纳入胫甲五道控制截面和均值。前后、内外的标签沿用角色自身方向。'
    ],
    data:{shin:{}}
  }
  for(const side of sides){
    const f=frame(roots.SC2,side)
    const tris=keyed(ids,id=>local(legs[id][side],f))
    const measure=percent=>{
      const y=f.length*percent/100
      const samples=keyed(ids,id=>measurements(tris[id],side,y))
      return {percent,axialDistance:round(y),...samples,deltaMm:difference(samples)}
    }
    const rows=stations.map(measure)
    const mid=rows.filter(row=>innerStations.includes(row.percent))
    const average40to70=keyed(axes,key=>{
      const values=keyed(ids,id=>mid.reduce((sum,row)=>sum+row[id][key],0)/mid.length)
      return {...keyed(ids,id=>round(values[id])),deltaMm:round(values.B2-values.SC2),
        changePct:round(100*(values.B2/values.SC2-1))}
    })
    report.data.shin[side]={
      length:round(f.length),from:f.start.toArray(),to:f.end.toArray(),
      axisUnit:f.down.toArray(),xUnit:f.x.toArray(),depthUnit:f.z.toArray(),
      triangles:keyed(ids,id=>tris[id].length),sections:rows,average40to70,ankleCheck:measure(80)
    }
  }
  report.maxAbsDeltaMm=keyed(axes,k=>Math.abs(sides.flatMap(side=>report.data.shin[side].sections)
    .map(row=>row.deltaMm[k]).reduce(largerMagnitude)))
  return report
}

function drawing(measured,projected){
  const sideData=measured.data.shin
  GlobalFonts.registerFromPath('/System/Library/Fonts/Hiragino Sans GB.ttc','Han')
  GlobalFonts.registerFromPath('/System/Library/Fonts/Menlo.ttc','Tech')
  const page=createCanvas(3000,1900),g=page.getContext('2d')
  const paper='#f1f2ef',white='#fcfcf9',ink='#142e43',muted='#526b79',rule='#b1c2c8'
  const blue='#21598d',amber='#ae571d',teal='#10695f'
  const colours={SC2:blue,B:amber,B2:teal}
  function rect(x,y,w,h,c){g.fillStyle=c;g.fillRect(x,y,w,h)}
  function text(t,x,y,size=30,c=ink,anchor='left',weight=500,font='Han'){
    g.textAlign=anchor;g.textBaseline='middle';g.fillStyle=c
    g.font=weight+' '+size+'px '+font;g.fillText(t,x,y)
  }
  const tech=(t,x,y,n=30,c=ink,anchor='center',w=500)=>text(t,x,y,n,c,anchor,w,'Tech')
  const value=n=>n.toFixed(2)
  const pair=(a,b)=>value(a)+' × '+value(b)
  const sign=n=>(Math.abs(n)<.005?'0.00':(n>0?'+':'-')+value(Math.abs(n)))
  const gap=(a,b)=>sign(a)+' / '+sign(b)
  const maximum=k=>value(measured.maxAbsDeltaMm[k])
  rect(0,0,3000,1900,paper)
  rect(78,63,12,120,teal)
  text('B2 试装   /   左右小腿五道截面复量',120,98,59,ink,'left',700)
  text('两侧共十个位置，相对原模的最大绝对差为宽 '+maximum('width')+' mm、厚 '+maximum('depth')+' mm。',120,173,33,muted)
  tech('MARINE   /   CP4',2919,90,36,blue,'right',700)
  tech('STAND   1.30 s',2919,160,31,muted,'right')
  rect(80,229,2840,3,ink)

  function table(side,x){
    const title=side==='R'?'角色右腿':'角色左腿'
    const {sections,average40to70:mean}=sideData[side]
    const w=1384,loc=[101,345,646,947,1238]
    text(title,x,295,42,ink,'left',700)
    text('宽 × 厚，单位 mm',x+w,300,28,muted,'right')
    rect(x,351,w,84,ink)
    for(const [i,t] of ['距膝','SC2 原模','12 B','12 B2','宽差 / 厚差'].entries()){
      text(t,x+loc[i],394,29,white,'center',600)
    }
    for(const [i,row] of sections.entries()){
      const y=487+100*i
      rect(x,y-51,w,100,i%2?'#edf1ee':white)
      rect(x+800,y-51,296,100,i%2?'#e0ede8':'#edf6f2')
      tech(row.percent+'%',x+loc[0],y,32,ink,'center',600)
      for(const [j,id] of ids.entries()){
        tech(pair(row[id].width,row[id].depth),x+loc[j+1],y,29,colours[id],'center',id==='B2'?700:500)
      }
      tech(gap(row.deltaMm.width,row.deltaMm.depth),x+loc[4],y,27,ink)
      rect(x,y+49,w,1,rule)
    }
    const y=994
    rect(x,941,w,106,'#dce6e6')
    rect(x,938,w,3,ink)
    text('四道均值',x+loc[0],y,30,ink,'center',700)
    for(const [j,id] of ids.entries()){
      tech(pair(mean.width[id],mean.depth[id]),x+loc[j+1],y,29,colours[id],'center',700)
    }
    tech(gap(mean.width.deltaMm,mean.depth.deltaMm),x+loc[4],y,27,ink,'center',700)
  }
  table('R',80)
  table('L',1536)

  // The ranges at the two design landmarks expose an off-centre shell even
  // if the total width and depth happen to be close to the reference.
  text('后护板和踝甲的伸出量',80,1136,38,ink,'left',700)
  text('距胫骨轴心，单位 mm',1464,1138,27,muted,'right')
  text('正面与侧面投影',1536,1136,38,ink,'left',700)
  text('单腿跨度占原模投影高度 H 的比例',2920,1138,27,muted,'right')
  const left=[240,529,805,1081,1341],right=[1680,1992,2258,2524,2802]
  for(const [i,t] of ['截面与方向','SC2 原模','12 B','12 B2','差值'].entries()){
    text(t,left[i],1214,28,muted,'center',600)
  }
  for(const [i,t] of ['视角','SC2 原模','12 B','12 B2','差（百分点）'].entries()){
    text(t,right[i],1214,28,muted,'center',600)
  }
  rect(80,1248,1384,2,ink)
  rect(1536,1248,1384,2,ink)
  for(const [i,side] of sides.entries()){
    const sideName=side==='R'?'右腿':'左腿'
    for(const [j,[level,key,word]] of [[50,'rear','后缘'],[70,'front','前缘']].entries()){
      const row=sideData[side].sections.find(d=>d.percent===level)
      const y=1297+(i*2+j)*87
      if(!j)rect(80,y-45,1384,87,white)
      text(sideName+'  '+level+'%  '+word,left[0],y,28,ink,'center',600)
      for(const [k,id] of ids.entries())tech(value(row[id][key]),left[k+1],y,30,colours[id],'center',600)
      tech(sign(row.deltaMm[key]),left[4],y,29,ink)
      rect(80,y+42,1384,1,rule)
    }
    for(const [j,view] of ['front','side'].entries()){
      const values=projected.frames[view]
      const y=1297+(i*2+j)*87
      if(!j)rect(1536,y-45,1384,87,white)
      text(sideName+'  '+(j?'侧面':'正面'),right[0],y,28,ink,'center',600)
      for(const [k,id] of ids.entries()){
        tech(values[id][side].mean.toFixed(2)+'%',right[k+1],y,30,colours[id],'center',600)
      }
      const d=values.B2[side].mean-values.SC2[side].mean
      tech((d>0?'+':'')+d.toFixed(2),right[4],y,29,ink)
      rect(1536,y+42,1384,1,rule)
    }
  }
  rect(80,1653,2840,3,ink)
  const note=(title,detail,y)=>{
    text(title,80,y,30,ink,'left',700)
    text(detail,260,y,29,muted)
  }
  note('截面','从膝心到踝心按比例切面，计入甲片与附件。四道均值取 40%、50%、60%、70%。差值为 B2 减同侧原模，各项分别四舍五入。',1716)
  note('投影','按同一视角单独投影每条腿，取膝踝连线 50% 至 66% 的 17 处垂直跨度均值。H 从原模靴底量至盔顶。',1776)
  note('范围','80% 处已切入靴件，只作装配参考。本页只记录待机姿势下的尺寸，活动间隙和实战观感另验。',1836)
  return page.toBuffer('image/png')
}

const {roots,dispose}=await poseSet(files)
try{
  const measured=sections(roots),projected=projections(roots)
  const image=drawing(measured,projected)
  await mkdir(out,{recursive:true})
  await writeFile(out+'/sections.json',JSON.stringify(measured,null,2)+'\n')
  await writeFile(out+'/projections.json',JSON.stringify(projected,null,2)+'\n')
  await writeFile(out+'/fit.png',image)
  for(const side of sides){
    const {width,depth}=measured.data.shin[side].average40to70
    console.log(side,'四道均宽',width,'四道均厚',depth)
  }
  for(const [name,d] of Object.entries(projected.frames)){
    console.log(name,ids.map(id=>id+' '+d[id].mean+'%').join(' / '))
  }
  console.log('最大绝对差（mm）',measured.maxAbsDeltaMm)
}finally{
  dispose()
}
