// Run from the project root: node tools/art/sc2_scv/01/review-paint.mjs
// Before changing the livery, archive the original Field, Over and Top PNGs
// under docs/units/sc2_scv/01A/. studio.py owns the current views.
import {readFile,writeFile} from 'node:fs/promises'
import {createCanvas,GlobalFonts,loadImage} from '@napi-rs/canvas'

const root=new URL('../../../../',import.meta.url)
const card=new URL('docs/units/sc2_scv/',root)
const old=new URL('docs/units/sc2_scv/01A/',root)
const destination=new URL('SCV-01-Paint-Comparison.png',card)
const views=[
  {name:'Field',title:'前斜俯 · 载矿行驶',detail:'低模',pitch:'39°',time:'0.48 s'},
  {name:'Over',title:'后斜俯 · 待机',detail:'高模',pitch:'40°',time:'0.37 s'},
  {name:'Top',title:'正俯视 · 待机',detail:'高模',pitch:'90°',time:'0.37 s'},
]
for(const view of views){
  const frames=await Promise.all([old,card].map(async base=>{
    const data=await readFile(new URL('SCV-01-'+view.name+'.png',base))
    return loadImage(data)
  }))
  const [a,b]=frames
  if(a.width!==b.width||a.height!==b.height)throw Error('两版画幅不同，需按同一相机重新出图 '+view.name)
  view.frames=frames
}

GlobalFonts.registerFromPath('/System/Library/Fonts/Hiragino Sans GB.ttc','Han')
GlobalFonts.registerFromPath('/System/Library/Fonts/Menlo.ttc','Mono')
const W=2362,H=1662,pad=54,origin=204,col=688,gap=20,rows=[255,811]
const page=createCanvas(W,H),g=page.getContext('2d')
g.imageSmoothingEnabled=true
g.imageSmoothingQuality='high'
const paper='#f1f1ec',ink='#162a37',muted='#506477',rule='#aab3b5',blue='#205a97',warm='#9e4d17'
function text(str,x,y,size,color=ink,align='left',mono=false){
  g.font=(mono?'500 ':'600 ')+size+'px '+(mono?'Mono':'Han')
  g.textBaseline='middle'
  g.textAlign=align
  g.fillStyle=color
  g.fillText(str,x,y)
}
function rect(x,y,w,h,fill){g.fillStyle=fill;g.fillRect(x,y,w,h)}
function draw(im,x,y,width){
  // Preserve full framing. Fixed width and natural height on both rows.
  const height=Math.round(width*im.height/im.width)
  g.drawImage(im,x,y,width,height)
}
rect(0,0,W,H,paper)
text('SCV 01',pad,65,46,blue,'left',true)
rect(258,39,3,49,rule)
text('履带式维修机 · 队色与矿钻',300,64,51)
text('骨白车顶和前护罩让双肩的队色更清楚。钻头从 0.62 米加长至 0.90 米，刃缘加宽。',pad,133,30,muted)
text('断层前线    /    人族工程车',W-pad,63,29,ink,'right')
text('模型离线渲染    ·    Blender Cycles',W-pad,128,25,muted,'right')
rect(pad,173,W-pad*2,3,ink)
for(const [i,label] of ['原模型','调整后'].entries()){
  const y=rows[i],color=i?warm:blue
  rect(origin-10,y,6,535,color)
  text(i?'B':'A',pad+58,y+228,76,color,'center',true)
  text(label,pad+58,y+305,31,color,'center')
}
rect(pad,1381,W-pad*2,1,rule)
text('缩小对照',pad+58,1478,29,ink,'center')
for(const [i,v] of views.entries()){
  const x=origin+(col+gap)*i
  text(v.title,x,218,32)
  text(v.detail,x+col-278,218,25,muted)
  text(v.pitch+'  /  '+v.time,x+col,218,25,muted,'right',true)
  for(const [j,im] of v.frames.entries()){
    draw(im,x,rows[j],col)
    const cx=x+115+j*279
    text(j?'B':'A',cx,1478,29,j?warm:blue,'center',true)
    draw(im,cx+36,1416,160)
  }
  if(i)rect(x-10,1416,1,124,rule)
}
rect(pad,1578,W-pad*2,2,ink)
text('每列两版使用相同机位、画幅与动作时刻。钻臂俯角也有调整。',pad,1619,25,muted)
text('缩小图按每幅 160 像素宽排版，仅供辨认队色。',W-pad,1619,25,muted,'right')
await writeFile(destination,page.toBuffer('image/png'))
console.log(destination.pathname)
