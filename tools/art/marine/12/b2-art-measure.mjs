// Read the original pixels without changing any artwork. Landmarks are
// hand-picked hinge centres, not inferred joint coordinates or wall thicknesses.
import {loadImage,createCanvas} from '@napi-rs/canvas'
import {writeFile} from 'node:fs/promises'
const dir='docs/units/marine/', output='output/Marine-12/B2/'
const sheets=[
  [dir+'Marine-12-B-Elevations.png',648,[[265,465,239,608],[463,465,496,608],[827,444,812,606],[1346,444,1369,606]]],
  [dir+'Marine-12-Concept-B.png',1095,[[423,832,381,1062],[782,833,854,1086]]],
  [output+'study-four.png',648,[[265,465,239,608],[463,465,496,608],[827,444,812,606],[1346,444,1369,606]]],
  [output+'study-hero.png',1095,[[423,832,381,1062],[782,833,839,1086]]],
  [output+'refine-four.png',648,[[265,465,239,608],[463,465,496,608],[827,444,812,606],[1346,444,1369,606]]],
  [output+'refine-hero.png',1095,[[423,832,381,1062],[782,833,850,1086]]],
  [dir+'Marine-12-B2-Elevations.png',648,[[265,465,239,608],[463,465,496,608],[827,444,812,606],[1346,444,1369,606]]],
  [dir+'Marine-12-B2-Hero.png',1095,[[423,832,381,1062],[782,833,839,1086]]]
]
const round=x=>Number(x.toFixed(2))
const mean=arr=>arr.reduce((a,b)=>a+b,0)/arr.length
async function measure([file,height,knees]){
  const im=await loadImage(file)
  const ct=createCanvas(im.width,im.height).getContext('2d')
  ct.drawImage(im,0,0)
  const px=ct.getImageData(0,0,im.width,im.height).data
  function leg([x,y,u,v]){
    const w=Math.hypot(u-x,v-y),co=(v-y)/w,si=(x-u)/w
    function sample(t,thr){
      const xx=x+(u-x)*t,yy=y+(v-y)*t
      let left=0,right=0
      for(let k=-Math.round(.145*height);k<=Math.round(.145*height);k++){
        const off=4*(Math.round(xx+co*k)+im.width*Math.round(yy+si*k))
        if(px[off+2]<thr||px[off+2]-px[off]<-5){
          left=Math.min(left,k)
          right=Math.max(right,k)
        }
      }
      return right-left+1
    }
    const proportion=(start,threshold)=>100*mean(Array.from({length:17},(_,k)=>sample((start+k)/100,threshold)))/height
    return {axis:[x,y,u,v],percentH:round(proportion(50,185)),
      thresholdRange:[170,195].map(t=>round(proportion(50,t))),
      landmarkRange:[46,54].map(start=>round(proportion(start,185))),
      spans:[.4,.5,.6,.7].map(t=>sample(t,185))}
  }
  const views=knees.map(leg)
  const pairs=[]
  for(let i=0;i<views.length;i+=2)pairs.push(round(mean(views.slice(i,i+2).map(v=>v.percentH))))
  console.log(file,pairs,views.map(v=>v.spans))
  return {file,height,views,pairs}
}
const records=[]
for (const sheet of sheets)records.push(await measure(sheet))
await writeFile(output+'art.json',JSON.stringify({
  method:'脚底至盔顶为 H，按图逐腿人工取膝、踝标志点。取连线 50% 至 66%，每隔 1% 作一条垂线。浅灰背景以蓝通道小于 185 或红比蓝高出 5 为前景，记录两侧最外缘间像素数均值占 H 百分比。正面两腿均值与左右侧面均值分列，主画仅记两腿均值。阈值范围 170 至 195，另观察量段上下移动 4 个百分点。透视、地线、遮挡及手选标记使结果仅可作读图估算。spans 对应 40/50/60/70% 宽度（像素）。',
  records},null,2)+'\n')
