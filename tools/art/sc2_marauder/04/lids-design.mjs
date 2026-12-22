// 04A | Interface elevations drawn independently of the rendering meshes.
// Coordinates in millimetres. +Y runs forward along each box, +X to the left.
import {writeFile} from 'node:fs/promises'
import {createCanvas,GlobalFonts} from '@napi-rs/canvas'
import {POD} from './pods-layout.mjs'

GlobalFonts.registerFromPath('/System/Library/Fonts/Hiragino Sans GB.ttc','Han')
GlobalFonts.registerFromPath('/System/Library/Fonts/Menlo.ttc','Mono')
const W=2048,H=1332,C=createCanvas(W,H),g=C.getContext('2d')
const ink='#0c131c',fog='#93a9bf',white='#f1eee7',brass='#efaf64',aqua='#7ed8d0'
const blue='#2754a0',hull='#d9cbb8',steel='#69727d',dark='#2e3842',pale='#c5d5e7'
const text=(x,y,s,px=21,color=white,align='left',face='Han')=>{
  g.font=px+'px '+face;g.fillStyle=color;g.textAlign=align;g.fillText(s,x,y)
}
function at(x,y,scale,draw,angle=0){
  g.save();g.translate(x,y);g.rotate(angle);g.scale(scale,scale);draw();g.restore()
}
function line(x,y,u,v,color=fog,w=1){
  g.beginPath();g.moveTo(x,y);g.lineTo(u,v);g.strokeStyle=color;g.lineWidth=w;g.stroke()
}
function quad(x,y,w,h,k,fill,stroke=ink,l=1){
  g.beginPath()
  for(const [a,b] of [[-w/2+k,-h/2],[w/2-k,-h/2],[w/2,-h/2+k],[w/2,h/2-k],
    [w/2-k,h/2],[-w/2+k,h/2],[-w/2,h/2-k],[-w/2,-h/2+k]])g.lineTo(x+a,y+b)
  g.closePath()
  if(fill){g.fillStyle=fill;g.fill()}
  if(stroke){g.strokeStyle=stroke;g.lineWidth=l;g.stroke()}
}
function circle(x,y,r,color,stroke=ink){
  g.beginPath();g.arc(x,y,r,0,2*Math.PI);g.fillStyle=color;g.fill()
  if(stroke){g.strokeStyle=stroke;g.lineWidth=1.7;g.stroke()}
}
function gradient(x,y,x2,y2){
  const c=g.createLinearGradient(x,y,x2,y2)
  for(const [t,v] of [[0,'#0b1929'],[.14,'#7e9dc6'],[.25,'#effaff'],[.32,'#94aaca'],[.47,'#edf8ff'],
    [.49,'#253950'],[.54,'#010205'],[.76,'#14243b'],[.84,'#546980'],[.87,'#aec8e8'],[.93,'#1a2c43'],[1,'#070f1a']])c.addColorStop(t,v)
  return c
}
function panel(x,y,w,h,n,title,caption){
  quad(x+w/2,y+h/2,w,h,0,'#132332','#384e66',1.5)
  for(let i=32;i<w-20;i+=32)line(x+i,y+74,x+i,y+h-73,'#1b3043')
  for(let i=85;i<h-71;i+=32)line(x+18,y+i,x+w-18,y+i,'#1b3043')
  text(x+28,y+46,'0'+n,22,brass,'left','Mono')
  text(x+85,y+47,title,25)
  text(x+26,y+h-27,caption,18,fog)
}
function dimension(x,y,d,number,angle=0){
  at(x,y,1,()=>{
    line(-d/2,0,d/2,0,aqua)
    for(const k of [-.5,.5])line(d*k-6,7,d*k+6,-7,aqua)
    text(0,-8,number,18,aqua,'center','Mono')
  },angle)
}
const closed=64,ready=129,width=270
function lens(open,slot){
  const cells=POD.cells.map(([x,,z])=>[x*1000,z*1000])
  quad(0,0,252,240,24,hull)
  quad(0,0,226,220,17,dark)
  for(const [x,y] of cells){
    circle(x,y,50,steel);circle(x,y,46,ink)
    circle(x,y,36,hull);circle(x-10,y-12,14,white,null)
  }
  for(const x of [-1,1])for(const y of [-1,1])at(x*117,y*117,1,()=>{
    quad(0,-8,52,28,6,dark);quad(0,-1,48,13,4,steel)
    quad(0,4,32,7,1,brass)
    for(const j of [-1,1])circle(j*19,1,2,ink)
  },Math.atan2(y,x)-Math.PI/2)
  quad(0,0,width,width,50,gradient(-50,-145,37,145),white,1.6)
  quad(0,0,258,258,47,null,'#61768a',1)
  if(open){
    for(const [i,[x,y]] of cells.entries()){
      quad(x,y,67,67,14,ink,pale,2)
      if(i===slot)continue
      circle(x,y,28,gradient(x-17,y-33,x+14,y+38),steel)
      circle(x,y,21,'#ccbaa7',dark);circle(x-7,y-8,8,white,null)
    }
    if(slot!=null){
      const [x,y]=cells[slot]
      g.save()
      quad(0,0,265,265,49,null,null);g.clip()
      for(const w of [136,110,91]){
        quad(x,y,w,w,10,null,'#192637',6)
        quad(x,y,w,w,10,null,white,2)
      }
      g.restore()
      quad(x,y,74,74,10,ink,'#fdc680',4)
      const hot=g.createRadialGradient(x,y,0,x,y,34)
      hot.addColorStop(0,'#fffbd1');hot.addColorStop(.35,'#ffc06a');hot.addColorStop(1,'#af541100')
      circle(x,y,33,hot,null)
    }
  }
}
function profile(h){
  // +Y points upwards in the section, relative to the launch rim.
  quad(0,84,235,162,12,blue)
  quad(0,82,181,164,13,'#182432')
  for(const x of [-52,52]){
    quad(x,94,85,150,8,'#0d161e')
    quad(x,95,68,138,23,steel)
    quad(x,48,63,63,20,hull)
  }
  quad(0,26,244,51,6,hull)
  quad(0,36,248,10,3,steel)
  for(const x of [-108,108]){
    quad(x,-h*.5+34,14,h-18,2,steel)
    quad(x,-h+43,27,18,3,dark);quad(x,-h+37,19,11,2,brass)
    for(const n of [5,11,17])line(x-12,24+n,x+12,24+n,dark,2)
  }
  quad(0,-h,width,18,6,gradient(-122,-h,103,-h),white)
  line(-75,-h+10,75,-h+10,'#b5d7f5',1)
}
g.fillStyle=ink;g.fillRect(0,0,W,H)
text(55,54,'04A    /    MISSILE INFANTRY   ·   II',22,brass,'left','Mono')
text(55,109,'劫掠者   ·   悬浮镜面舱盖',44)
text(W-50,63,'导弹箱局部坐标    /    +Y 为出弹方向    /    尺寸单位 mm',20,pale,'right')
text(W-50,108,'左箱上排内侧先发    ·    右箱沿身体中线镜像',20,fog,'right')
const xs=[52,706,1360]
panel(xs[0],150,636,532,1,'收拢    /    俯视','镜面封闭。限位器固定在箱口四角，与黑银面留隙。')
panel(xs[1],150,636,532,2,'展开    /    沿发射轴看向箱内','镜片沿箱轴向外平移，四个方形通孔对应原发射管。')
panel(xs[2],150,636,532,3,'单孔出弹    /    左上格','方波从当次孔位扩散，另三枚维持待发。')
for(const [i,x] of xs.entries())at(x+318,417,1.22,()=>lens(i>0,i===2?0:null))
dimension(370,234,width*1.22,'270')
dimension(1024,234,104*1.22,'104')
panel(52,700,636,485,4,'贴背    /    箱口侧剖面','镜面距舱口基准面 64，四角黄铜夹块停在镜下。')
panel(706,700,636,485,5,'引导    /    箱口侧剖面','镜面距舱口 129。短推杆随开合抬升，镜片轻微浮动。')
for(const [i,offset] of [closed,ready].entries()){
  const x=xs[i]+294
  at(x,925,1.02,()=>profile(offset))
  dimension(x+184,925-offset*.51,offset*1.02,offset+'',-Math.PI/2)
  line(x-176,925,x+150,925,aqua)
  text(x-175,916,'+Y',16,aqua,'right','Mono')
}
panel(1360,700,636,485,6,'分件    /    拆装顺序','更换舱口组件，保留箱体、发射管与原有双臂安装轴。')
at(1534,819,.81,()=>{
  quad(0,0,width,37,10,gradient(-95,-2,60,23),white)
  for(const x of [-103,103]){
    quad(x,169,17,108,3,steel)
    quad(x,95,48,54,6,dark);quad(x,85,46,23,4,brass)
    g.setLineDash([6,5]);line(x,29,x,65,aqua);g.setLineDash([])
  }
  quad(0,285,240,115,17,blue,hull,7)
  quad(0,247,249,62,5,hull)
  quad(0,238,179,62,4,ink)
})
for(const [i,[name,description]] of [
  ['黑银镜片','无铆钉、无焊缝'],
  ['四角限位器','液压推杆与黄铜止块'],
  ['原发射面','弹孔轴心和队色保留']
].entries()){
  const y=820+i*98
  line(1658,y,1700,y,brass,2)
  text(1718,y+1,name,23,white)
  text(1718,y+34,description,18,fog)
}
text(54,1251,'机体端',21,brass)
text(171,1251,'保留四联装与实体导弹。每枚离架只驱动所属镜片。',21,pale)
text(54,1294,'接入端',21,brass)
text(171,1294,'局部形变与倒影随发射面运动，收拢后恢复连续镜面。',21,pale)
text(W-52,1284,'04A    /    FLOATING LID    ·    MOUNT STUDY',19,brass,'right','Mono')
await writeFile(new URL('../../../../docs/units/sc2_marauder/Marauder-04A-Lids.png',import.meta.url),C.toBuffer('image/png'))
