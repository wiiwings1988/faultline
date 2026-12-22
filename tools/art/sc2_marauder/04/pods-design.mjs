// 04A | dimensioned elevations drawn from the mount points before meshing.
// The projection diagram on the bottom right corrects the reversed mouths
// of the last panel of the concept turnaround. Missile exits follow +Z.
import {writeFile} from 'node:fs/promises'
import {createCanvas, GlobalFonts} from '@napi-rs/canvas'
import {POD} from './pods-layout.mjs'
GlobalFonts.registerFromPath('/System/Library/Fonts/Hiragino Sans GB.ttc','Han')
GlobalFonts.registerFromPath('/System/Library/Fonts/Menlo.ttc','Mono')

const W=2360,H=1728,canvas=createCanvas(W,H),c=canvas.getContext('2d')
const ink='#101923',bg='#142332',line='#42556a',chalk='#efeee7',dim='#9eb0c2'
const metal='#797c80',grey='#3d454f',ivory='#d1bfa5',black='#0b131d',deep='#233c65',blue='#305caa'
const amber='#ffb85e',mint='#81e1d3',slash='#efa431'
const rad=Math.PI/180
const txt=(x,y,value,size=20,tint=chalk,align='left',font='Han')=>{
  c.fillStyle=tint;c.font=size+'px '+font;c.textAlign=align;c.fillText(value,x,y)
}
function pen(color,w=1){c.strokeStyle=color;c.lineWidth=w;c.lineJoin='round';c.stroke()}
function fill(color,stroke=black,w=1.6){
  c.fillStyle=color;c.fill();if(stroke)pen(stroke,w)
}
function ln(points,color=line,w=1,dash=[]){
  c.setLineDash(dash);c.beginPath()
  points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));pen(color,w);c.setLineDash([])
}
function poly(pts,color,stroke,w){
  c.beginPath()
  pts.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y))
  c.closePath();fill(color,stroke,w)
}
function box(x,y,w,h,k,color,stroke,wt){
  const a=w/2,b=h/2
  poly([[-a+k,-b],[a-k,-b],[a,-b+k],[a,b-k],[a-k,b],[-a+k,b],[-a,b-k],[-a,-b+k]]
    .map(([i,j])=>[x+i,y+j]),color,stroke,wt)
}
function circle(x,y,r,color,stroke=black,w=1.6){
  c.beginPath();c.arc(x,y,r,0,Math.PI*2);fill(color,stroke,w)
}
function at(x,y,s,f,angle=0){c.save();c.translate(x,y);c.scale(s,s);c.rotate(angle);f();c.restore()}
function arrow(x,y,a,b,col=mint){
  ln([[x,y],[a,b]],col,2);const q=Math.atan2(b-y,a-x)
  at(a,b,1,()=>poly([[0,0],[-12,-5],[-12,5]],col,null),q)
}
function dimension(x,y,w,label,vert=false){
  at(x,y,1,()=>{
    ln([[-w/2,0],[w/2,0]],mint)
    for(const j of [-w/2,w/2])ln([[j-6,6],[j+6,-6]],mint,2)
    txt(0,-8,label,18,mint,'center','Mono')
  },vert?-Math.PI/2:0)
}
function panel(x,y,w,h,i,title,foot){
  c.fillStyle=bg;c.fillRect(x,y,w,h);c.strokeStyle=line;c.lineWidth=1.4;c.strokeRect(x,y,w,h)
  for(let a=28;a<w-20;a+=30)ln([[x+a,y+73],[x+a,y+h-71]],'#203345')
  for(let b=78;b<h-60;b+=30)ln([[x+22,y+b],[x+w-22,y+b]],'#203345')
  txt(x+26,y+46,'0'+i,22,amber,'left','Mono')
  txt(x+78,y+46,title,26)
  txt(x+26,y+h-24,foot,19,dim)
}
function screw(x,y){circle(x,y,4.3,grey,null);circle(x,y,2.1,ivory,null)}
function pivot(x,y,r){
  for(const [k,col] of [[1,black],[.85,metal],[.76,grey],[.59,ivory],[.49,'#ad7948'],[.31,grey],[.16,metal]])
    circle(x,y,r*k,col,ink,1)
}
function cover(){
  box(0,0,248,238,23,deep,ivory,2)
  box(0,0,230,223,21,blue,grey,2)
  box(0,0,167,187,17,deep,metal,2)
  for(const x of [-1,1])for(const y of [-1,1])screw(x*94,y*90)
  box(0,110,85,18,6,metal)
  box(0,-117,147,14,3,grey)
}
function face(){
  box(0,0,252,240,24,ivory)
  box(0,0,220,216,17,black,metal,3)
  for(const x of [-52,52])for(const y of [-52,52]){
    circle(x,y,50,metal)
    circle(x,y,45,black)
    circle(x,y,37,'#998367')
    circle(x-2,y-3,33,ivory,null)
    circle(x-13,y-18,12,chalk,null)
  }
  ln([[-106,0],[106,0]],metal,5);ln([[0,-104],[0,104]],metal,5)
  for(const x of [-1,1])for(const y of [-1,1])screw(x*110,y*98)
}
function caseSide(flank='outer'){
  box(0,0,240,630,28,metal)
  box(0,0,215,595,17,grey)
  box(0,-1,193,547,21,deep)
  box(-5,-1,162,511,21,blue,metal)
  box(0,-282,242,62,17,ivory)
  box(0,282,240,58,16,ivory)
  box(0,264,135,22,4,grey)
  box(0,-328,236,27,8,blue)
  box(5,-310,91,19,6,grey)
  for(const xx of [-97,97])for(const yy of [-278,278])screw(xx,yy)
  if(flank!=='inner'){
    for(const y of [-40,18])poly([[-71,y-28],[0,y+13],[71,y-28],[71,y+6],[0,y+48],[-71,y+6]],chalk,null)
    box(92,168,50,128,6,grey)
    for(let j=-1;j<=1;j++)at(92,165+27*j,1,()=>box(0,0,50,13,0,slash,null),.46)
    box(-96,-225,43,110,7,slash)
    box(-96,-225,31,69,5,grey)
    for(const y of [-186,205])ln([[-84,y],[-43,y],[5,y+10],[84,y+10]],deep,3)
  }else{
    box(0,-36,144,444,18,black)
    box(0,-110,112,219,18,grey)
    for(let i=0;i<5;i++)box(0,-164+22*i,81,11,2,black)
    box(0,190,162,121,13,grey)
    pivot(0,198,55)
  }
}
function lidSide(angle,shade=blue){
  at(-118,-315,1,()=>{
    box(117,-13,235,27,8,shade,ivory)
    box(118,-3,175,6,2,grey)
  },angle)
}
function cylinder(a,b){
  const p=[a,b]
  ln(p,black,62);ln(p,'#bb844b',38);ln(p,amber,11)
  const a1=[a[0]+.48*(b[0]-a[0]),a[1]+.48*(b[1]-a[1])]
  ln([a,a1],black,79);ln([a,a1],grey,68);ln([a,a1],metal,18)
  pivot(...a,57);pivot(...b,42)
}
const m=x=>x*1000
const A=POD.base,B=POD.tip,C=POD.stowed,T=POD.open
const mount=(o,a)=>[o[0],o[1]+B[1]*Math.cos(a)-B[2]*Math.sin(a),o[2]+B[1]*Math.sin(a)+B[2]*Math.cos(a)]
function assembly(t){
  const u=Math.min(1,t*1.7),a=POD.pitch*t
  const center=[C[0]+u*(T[0]-C[0]),C[1]+t*(T[1]-C[1]),C[2]+t*(T[2]-C[2])]
  const tip=mount(center,a)
  box(0,0,368,179,20,grey)
  box(0,0,168,137,14,metal);box(0,0,130,103,12,black)
  for(const s of [-1,1]){
    const x=m(center[0])*s,y=m(A[1]-center[1])
    cylinder([s*m(A[0]),0],[s*m(tip[0]),m(A[1]-tip[1])])
    at(x,y,1,()=>{
      if(t===0){caseSide('inner');return}
      const h=POD.length*1000*Math.cos(a),depth=240*Math.sin(a)
      box(0,0,248,h+depth,24,grey)
      box(0,h/2,219,depth,17,blue)
      at(0,-h/2,1,()=>{c.scale(1,Math.sin(a));face()})
      box(0,-(h+depth)/2-25,238,58,7,blue,ivory)
    })
  }
  box(0,-28,183,243,39,black,line);box(0,-60,145,65,19,amber,grey,7)
  for(const s of [-1,1])pivot(s*m(A[0]),0,51)
}
c.fillStyle=ink;c.fillRect(0,0,W,H)
txt(53,58,'04A    /    MISSILE INFANTRY      ·      MOUNTING STUDY',23,amber,'left','Mono')
txt(53,124,'劫掠者   ·   双联导弹巢装配设定',45)
txt(W-52,61,'左右对称安装    /    角色自身左侧为 +X    /    +Y 朝上    /    +Z 向前',21,chalk,'right')
txt(W-52,112,'尺寸单位 mm    ·    枢轴标定依据为中立绑定姿态    ·    方案图',21,dim,'right')

panel(52,163,850,741,1,'箱体与承力面','同尺度正投影    ·    右箱沿人体中线镜像    ·    箱顶封盖另计')
for(const [i,label] of ['外侧','背侧','内侧安装面'].entries()){
  const x=235+i*247
  at(x,514,.778,()=>caseSide(i===2?'inner':'outer'))
  txt(x,792,label,22,ivory,'center')
}
dimension(111,514,.778*630,'630',true)
dimension(235,837,.778*240,'240')

panel(922,163,620,741,2,'四联装发射面','上排靠内为 0 号管    ·    每列间距 104    ·    近头侧先出弹')
at(1232,376,.86,cover)
txt(1232,519,'收拢    /    封盖顶视',21,ivory,'center')
at(1232,673,.86,face)
dimension(1232,551,252*.86,'252')
dimension(1087,673,240*.86,'240',true)
for(const [x,y] of [[-1,-1],[1,-1],[-1,1],[1,1]]){
  const i=(x===1?1:0)+(y===1?2:0)
  const xx=1232+x*44.72,yy=673+y*44.72
  ln([[xx,yy],[xx+x*98,yy],[xx+x*123,yy+24*y]],mint)
  txt(xx+145*x,yy+24*y+7,'0'+i,19,mint,'center','Mono')
}
txt(1232,826,'展开    /    左箱口正视',21,ivory,'center')

panel(1562,163,746,741,3,'盖板行程与导弹净空','翻盖铰点位于后沿    ·    发射方向为箱体局部 +Y')
at(1874,697,.777,()=>{
  box(0,-30,240,230,10,deep)
  ln([[-118,59],[-19,59],[-11,37],[13,75],[23,59],[118,59]],ivory,2)
  box(0,-213,240,172,13,black)
  for(const x of [-52,52]){
    box(x,-205,90,203,11,grey)
    box(x,-200,74,188,14,ivory)
    circle(x,-269,37,ivory,null);circle(x-8,-282,12,chalk,null)
    arrow(x,-326,x,-490,mint)
  }
  box(0,-127,240,41,7,grey)
  for(const x of [-116,116])box(x,-290,24,57,5,ivory)
  lidSide(0,deep);lidSide(-53*rad,metal);lidSide(POD.lid)
  pivot(-118,-315,21)
  c.beginPath();c.arc(-118,-315,265,POD.lid,0);pen(amber,2.3)
})
txt(1986,316,'106.93°',23,amber,'left','Mono')
txt(2018,493,'盖轴',20,mint);txt(2018,528,'Y +315',19,ivory,'left','Mono')
txt(2018,557,'Z −118',19,ivory,'left','Mono')
ln([[1782,452],[1750,567],[1810,593],[2003,593]],mint,1.7,[6,5])
txt(2018,598,'相对箱心',18,dim)
txt(1874,808,'侧向剖面',20,ivory,'center')

panel(52,925,682,657,4,'行进    /    前向投影','支臂下垂    ·    箱口朝天    ·    盖板闭合')
at(393,1267,.654,()=>assembly(0))
dimension(393,1055,.654*450,'450')

panel(754,925,752,657,5,'外展与俯仰    /    左侧投影','先向外让开头盔，再抬箱翻盖。收回时先闭盖。')
at(1128,1348,.496,()=>{
  const side=(p)=>[m(p[2]+.16),m(.985-p[1])]
  const from=side(A),to=side(mount(T,POD.pitch))
  c.save();c.globalAlpha=.43
  at(...side(C),1,()=>box(0,0,240,630,23,blue,metal,4));c.restore()
  box(142,88,201,492,35,grey)
  box(151,-136,197,181,36,deep,ivory)
  box(222,-133,69,74,19,amber)
  at(...side(T),1,()=>{
    box(0,0,240,630,20,blue,ivory,6)
    box(0,-280,242,66,16,ivory);box(0,-309,201,12,2,black)
    lidSide(POD.lid)
    arrow(0,-326,0,-504)
  },POD.pitch)
  cylinder(from,to)
  c.beginPath();c.arc(from[0],from[1],357,-90*rad,-20*rad);pen(amber,3.4)
  arrow(251,275,536,275)
})
txt(1414,1492,'+Z',20,mint,'left','Mono')
txt(1237,1241,'70°',23,amber,'left','Mono')
txt(935,1331,'贴背',20,chalk,'center')

panel(1526,925,782,657,6,'引导    /    前向投影','双箱朝目标前上方    ·    头盔居中    ·    两侧独立抬升')
at(1917,1366,.566,()=>assembly(1))
dimension(1917,1039,946*.566,'946')
txt(1917,1491,'展开仰角 20°',21,mint,'center')
txt(52,1643,'A    背部承力轴',21,mint)
txt(52,1683,'±178    994    −120',19,chalk,'left','Mono')
txt(493,1643,'B    箱底安装轴    /    相对箱心',21,mint)
txt(493,1683,'0    −198    +138',19,chalk,'left','Mono')
txt(1056,1643,'C    箱心坐标    /    收拢 → 展开',21,mint)
txt(1056,1683,'±225   1020   −300     →     ±473   1300   −80',19,chalk,'left','Mono')
txt(W-52,1682,'04A    /    02 × 04',22,amber,'right','Mono')
await writeFile(new URL('../../../../docs/units/sc2_marauder/Marauder-04A-Mechanism.png',import.meta.url),canvas.toBuffer('image/png'))
