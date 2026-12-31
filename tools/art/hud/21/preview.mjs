// Offline proof sheets only. Guide strokes are never part of the assets.
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {createCanvas,loadImage} from '@napi-rs/canvas'
import {root} from './artwork.mjs'
import {deckPixels} from './compose.mjs'
import {layout,slots} from './layout.mjs'

const folder=new URL('../../../../.work/hud-21/',import.meta.url)
const dir=new URL('21/',root)
const plates=JSON.parse(await readFile(new URL('plates.json',dir)))
const order=['terran','protoss','zerg','wc_human','wc_orc','wc_nightelf','wc_undead']
const names=['星际人族','神族','虫族','联盟人族','兽人部落','暗夜精灵','亡灵天灾']
const colors=['#a0bbd1','#e6be77','#e69fac','#95bdf1','#de995e','#c5a7ee','#7fd0d8']
const titles={starcraft:'星际规则',warcraft:'魔兽规则'}
const save=(canvas,name)=>writeFile(new URL(name+'.png',folder),canvas.toBuffer('image/png'))
const read=name=>loadImage(fileURLToPath(new URL(name+'.webp',dir)))

function page(w,h){
  const sheet=createCanvas(w,h),g=sheet.getContext('2d')
  g.fillStyle='#101721'
  g.fillRect(0,0,w,h)
  g.imageSmoothingQuality='high'
  const text=(s,x,y,size,color='#dee7ed',align='left')=>{
    g.font='bold '+size+'px "Hiragino Sans GB"'
    g.fillStyle=color
    g.textAlign=align
    g.fillText(s,x,y)
  }
  const rule=(x,y,width,color='#344252')=>{g.fillStyle=color;g.fillRect(x,y,width,2)}
  return {sheet,g,text,rule}
}

const cache=new WeakMap()
function pixels(im){
  if(!cache.has(im)){
    const ctx=createCanvas(im.width,im.height).getContext('2d')
    ctx.drawImage(im,0,0)
    cache.set(im,new Uint32Array(ctx.getImageData(0,0,im.width,im.height).data.buffer))
  }
  return cache.get(im)
}
const railImages={}
for(const key of order){
  const spec=plates.starcraft[key].rail
  const image=await read(spec.asset)
  railImages[spec.asset]={width:spec.width,pixels:pixels(image)}
}

function railImage(im,d,fit,w){
  const h=d.deck[3]-d.deck[2]
  const frame=createCanvas(w,h),c=frame.getContext('2d'),buf=c.createImageData(w,h)
  const raster=deckPixels(pixels(im),railImages[d.rail.asset],d,fit,w)
  buf.data.set(new Uint8ClampedArray(raster.buffer))
  c.putImageData(buf,0,0)
  return frame
}

function render(d,im,w,h,guide=false){
  const fit=layout(d,w,h),height=Math.ceil(h-fit.top)
  const frame=createCanvas(w,height),g=frame.getContext('2d')
  g.imageSmoothingQuality='high'
  g.drawImage(railImage(im,d,fit,w),0,height-h+fit.top,w,h-fit.top)
  if(!guide)return frame
  g.translate(0,height-h)
  guides(g,d,fit)
  return frame
}

function guides(g,d,fit){
  function group(box,cols,color,fill){
    const boxes=cols ? slots(box,cols,d.cell) : [box]
    for(const q of boxes){
      const [l,t,r,b]=fit.box(q),side=r-l
      if(Math.abs(side-(b-t))>.001)throw Error(d.asset+' distorted guide')
      g.beginPath()
      g.roundRect(l+.7,t+.7,side-1.4,side-1.4,cols?3*fit.scale:0)
      g.fillStyle=fill;g.fill()
      g.lineWidth=1.25*fit.scale;g.strokeStyle=color;g.stroke()
    }
  }
  group(d.radarPlot,0,'#78c7bb','#142929')
  group(d.commandGrid,d.commandCols,'#89adcc','#12212d')
  if(d.inventoryGrid)group(d.inventoryGrid,2,'#d3ac72','#33261b')
}
await mkdir(folder,{recursive:true})
const boards=[false,true].map(guide=>{
  const b=page(2688,3190)
  b.text(guide?'七族 HUD    /    方格与地图净空':'七族 HUD    /    双规则底板',42,65,42,'#f1dfb8')
  b.text(guide?'蓝色为指令格，金色为物品格，绿色为小地图。辅助线不写入底板。':'1280 × 800    ·    同一皮肤，两种对战规则',2645,62,25,'#b4c6d8','right')
  b.rule(42,96,2604)
  b.text('星际规则     /     右置肖像    ·    5 × 3 指令卡',42,146,29,'#9dc5e7')
  b.text('魔兽规则     /     左置肖像    ·    2 × 3 物品栏    ·    4 × 3 指令卡',1366,146,29,'#e7c58d')
  return b
})
const covers=page(2436,668)
const right=page(1940,7*364+116)
right.text('七族右侧开孔    /    星际规则与魔兽规则',35,51,35,'#f1dfb8')
right.text('蓝色为技能与指令格，金色为物品格。每格 49 × 49，间距 4。',1905,50,22,'#a9bdcf','right')
covers.text('魔兽规则    /    无背包状态',37,60,35,'#f1dfb8')
covers.text('按对应物品孔原位叠放',2400,57,23,'#a9bdcf','right')
covers.rule(36,86,2364)
const widths=[[1024,768],[1280,800],[1920,1080],[3440,1440],[5120,1440]]
const aspect=page(2072,2670)
aspect.text('同一皮肤下的宽高比适配    /    虫族',35,60,36,'#f1dfb8')
aspect.text('青色为地图，蓝色为指令格，金色为物品格',2034,58,24,'#a9bdcf','right')
let line=93
for(const [i,race] of order.entries()){
  const at=175+428*i
  for(const board of boards){
    board.rule(42,at,2604)
    board.rule(42,at,94,colors[i])
    board.text(names[i],42,at+42,26,colors[i])
  }
  for(const [j,rules] of Object.keys(titles).entries()){
    const d=plates[rules][race],im=await read(d.asset)
    for(const [g,board] of boards.entries()){
      const img=render(d,im,1280,800,!!g)
      board.g.drawImage(img,42+j*1324,at+411-img.height)
      if(g){
        const y=84+i*364
        if(!j){
          right.rule(35,y,1870)
          right.text(names[i],36,y+32,25,colors[i])
        }
        // Draw directly from the original atlas so the grid and the lip
        // stay crisp at this magnification. The right piece is rigid.
        const cx=34+j*948,cy=y+40,zoom=1.8
        const fit=layout(d,1280,800)
        const mid=(d.commandGrid[1]+d.commandGrid[3])/2
        const top=800-(d.deck[3]-mid)*d.pitch-90
        const ctx=right.g
        ctx.save()
        ctx.beginPath();ctx.rect(cx,cy,922,324);ctx.clip()
        ctx.translate(cx,cy);ctx.scale(zoom,zoom);ctx.translate(-768,-top)
        ctx.drawImage(im,1280-d.deck[1]*d.pitch,800-d.deck[3]*d.pitch,d.width*d.pitch,d.height*d.pitch)
        guides(ctx,d,fit)
        ctx.restore()
      }
    }
    if(rules==='warcraft'){
      const [l,t,r,b]=d.inventoryCover,cap=await read(d.asset+'-cover')
      const x=45+i*339
      covers.text(names[i],x+156,132,24,colors[i],'center')
      const sx=Math.round((l+r)/2)-154,sy=Math.round((t+b)/2)-238
      covers.g.drawImage(im,sx,sy,308,476,x,153,308,476)
      covers.g.drawImage(cap,x+l-sx,153+t-sy)
    }
    const sheet=page(2152,2350)
    sheet.text(names[i]+'    /    '+titles[rules],44,62,36,'#f1dfb8')
    sheet.text('辅助线标出地图与正方形按钮的位置',2100,61,23,'#b6c6d1','right')
    let y=94
    for(const [sw,sh] of widths){
      const img=render(d,im,sw,sh,true)
      const ratio=Math.min(1,2056/sw)
      sheet.rule(44,y,2056)
      sheet.text(sw+' × '+sh,44,y+39,23,colors[i])
      const height=img.height*ratio
      sheet.g.drawImage(img,44,y+52,sw*ratio,height)
      y+=height+76
      if(race==='zerg' && [1024,1920,3440].includes(sw)){
        const scale=Math.min(1,1980/sw)
        aspect.rule(36,line,1990)
        aspect.text(titles[rules]+'   ·   '+sw+' × '+sh,36,line+38,22,colors[i])
        aspect.g.drawImage(img,36,line+47,sw*scale,img.height*scale)
        line+=img.height*scale+62
      }
    }
    if(y+10>sheet.sheet.height)throw Error('Sheet height: '+y)
    const crop=createCanvas(sheet.sheet.width,Math.ceil(y+10))
    crop.getContext('2d').drawImage(sheet.sheet,0,0)
    await save(crop,rules+'-'+race)
  }
}
await save(boards[0].sheet,'plates')
await save(boards[1].sheet,'grid')
await save(right.sheet,'right-wells')
await save(covers.sheet,'covers')
if(line+16>aspect.sheet.height)throw Error("Aspect sheet too short")
const crop=createCanvas(aspect.sheet.width,Math.ceil(line+16))
crop.getContext('2d').drawImage(aspect.sheet,0,0)
await save(crop,'aspect')
console.log('Wrote HUD proof sheets to '+fileURLToPath(folder))
