// Orthographic design for the human interface, independent of rendered meshes.
import {createCanvas,GlobalFonts} from '@napi-rs/canvas'
import {writeFile} from 'node:fs/promises'
import {Vector3} from 'three'
import {guide,sight,visor,beam,arms} from './body-layout.mjs'
GlobalFonts.registerFromPath('/System/Library/Fonts/Hiragino Sans GB.ttc','Han')
GlobalFonts.registerFromPath('/System/Library/Fonts/Menlo.ttc','Mono')
const W=2130,H=1470,board=createCanvas(W,H),g=board.getContext('2d')
const bg='#0e151e',paper='#162330',rule='#334a5e',outline='#0a1018',white='#e8eced',dim='#a2b7c8',steel='#76899b',plate='#c2b9ac',blue='#3465bf',navy='#23395d',amber='#ffbd5a',laser='#ff735d',mint='#7ddccb'
function label(x,y,s,px=22,c=white,align='left',mono=false){
  g.font=px+'px '+(mono?'Mono':'Han');g.textAlign=align;g.fillStyle=c;g.fillText(s,x,y)
}
function line(x,y,u,v,c=rule,w=1,dash=[]){
  g.beginPath();g.moveTo(x,y);g.lineTo(u,v);g.strokeStyle=c;g.lineWidth=w;g.setLineDash(dash);g.stroke();g.setLineDash([])
}
function poly(ps,c,w=2,edge=outline){
  g.beginPath();ps.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.closePath()
  g.fillStyle=c;g.fill();if(w){g.strokeStyle=edge;g.lineWidth=w;g.stroke()}
}
function rect(x,y,w,h,k,c,e=outline){
  poly([[x+k,y],[x+w-k,y],[x+w,y+k],[x+w,y+h-k],[x+w-k,y+h],[x+k,y+h],[x,y+h-k],[x,y+k]],c,2,e)
}
function circ(x,y,r,c,edge=outline){
  g.beginPath();g.arc(x,y,r,0,2*Math.PI);g.fillStyle=c;g.fill()
  if(edge){g.strokeStyle=edge;g.lineWidth=2;g.stroke()}
}
function cross(x,y,c=amber){
  line(x-16,y,x+16,y,c,2);line(x,y-16,x,y+16,c,2)
  g.beginPath();g.strokeStyle=c;g.lineWidth=2;g.arc(x,y,9,0,Math.PI*2);g.stroke()
}
function width(x,u,y,s){
  line(x,y,u,y,mint,1.4)
  for(const t of [x,u])line(t-6,y+7,t+6,y-7,mint,2)
  label((x+u)/2,y-9,s,19,mint,'center',true)
}
function panel(x,y,w,h,n,s,extra){
  g.fillStyle=paper;g.fillRect(x,y,w,h)
  for(let v=x+40;v<x+w;v+=40)line(v,y+65,v,y+h-58,'#1b3041')
  for(let v=y+68;v<y+h-58;v+=40)line(x,v,x+w,v,'#1b3041')
  line(x,y+65,x+w,y+65);line(x,y+h-57,x+w,y+h-57)
  label(x+23,y+42,n,22,amber,'left',true);label(x+80,y+43,s,26)
  label(x+22,y+h-20,extra,20,dim)
}
const V=p=>new Vector3(...p),ax=arms[0]
const S=V(ax.shoulder),E=V(ax.elbow),A=V(ax.wrist),G=V(guide),U=V(sight),B=V(beam),eye=V(visor)
const L1=S.distanceTo(E),L2=E.distanceTo(A)
const P=A.clone().sub(G).add(U)
const dir=P.clone().sub(S).normalize(),d=S.distanceTo(P)
const along=(L1*L1-L2*L2+d*d)/(2*d)
const pole=new Vector3(-.5,-1,.32)
pole.addScaledVector(dir,-dir.dot(pole)).normalize()
const elbow=S.clone().addScaledVector(dir,along).addScaledVector(pole,Math.sqrt(L1*L1-along*along))

g.fillStyle=bg;g.fillRect(0,0,W,H)
label(46,53,'04A    /    WOODPECKER       HUMAN INTERFACE    •    01',23,amber,'left',true)
label(46,111,'啄木鸟   ·   双目引导器 · 右手携行与左手接镜',43)
label(W-46,57,'步兵班组  /  反装甲导弹兵',24,white,'right')
label(W-46,106,'绑定空间     +Y 向上     +Z 向前     自身右手 -X     ·     单位 mm',21,dim,'right')
panel(46,145,814,580,'01','正视   /   光路与握把','锁定时左手接回外侧护套，右手始终握持。')
panel(876,145,1208,580,'02','俯视   /   肩、肘、腕与仪器','向下为角色正前方。装配图只标注上肢，胸背和弹箱略去。')
panel(46,741,814,641,'03','自身右侧   /   低持与眼前瞄准','虚线为举镜轨迹。攻击时引导器后端与面屏之间保留间隙。')
panel(876,741,1208,641,'04','装配轴线   /   共用安装基准','右手与出光点随镜体。左手跑动摆臂，举镜时回握。头盔独立转向。')

const x0=453,y0=452,k=1.78
const xf=x=>x0+x*k,yf=y=>y0-y*k
function front(x,y,w,h,m,c){rect(xf(x-w/2),yf(y+h/2),w*k,h*k,m*k,c)}
front(0,0,245,99,17,'#4b5667')
front(0,0,223,82,10,'#222f3d')
for(const sign of [-1,1]){
  front(sign*126,0,46,98,10,steel)
  front(sign*155,-11,56,90,9,navy)
  for(let i=0;i<4;i++){
    front(sign*139,23-i*21,43,19,4,'#676970')
    front(sign*132,24-i*21,20,12,3,plate)
  }
  front(sign*90,42,30,12,6,plate)
  for(const [r,c] of [[45,steel],[39,outline],[32,'#635170'],[25,'#2f284a']])circ(xf(sign*55),y0,k*r,c)
  circ(xf(sign*55-11),y0-k*9,k*6,'#a199b5',null)
}
front(0,51,66,51,9,steel)
circ(x0,yf(57),k*19,outline)
circ(x0,yf(57),k*11,laser)
line(x0,244,x0,625,dim,1,[7,6]);line(116,y0,786,y0,dim,1,[7,6])
width(xf(-125),xf(125),595,'250   /   GRIP')
width(xf(-55),xf(55),276,'110')
for(const a of arms)cross(xf(1000*a.wrist[0]),yf(1000*(a.wrist[1]-guide[1])))
label(167,290,'R',25,amber,'center',true);label(739,290,'L',25,amber,'center',true)

const pt=([x,,z])=>[1480+x*1115,288+z*815]
const link=(pt1,pt2,w,c)=>{
  line(...pt1,...pt2,outline,w+7);line(...pt1,...pt2,c,w)
}
line(1480,230,1480,650,dim,1,[7,6])
rect(1224,260,512,120,39,'#243344',rule)
label(1480,346,'CHEST',18,dim,'center',true)
for(const arm of arms){
  const shoulder=pt(arm.shoulder),el=pt(arm.elbow),wrist=pt(arm.wrist),grip=pt(arm.grip)
  link(shoulder,el,108,blue);link(el,wrist,114,plate);link(wrist,grip,81,'#454b55')
  for(const [c,r] of [[shoulder,49],[el,41],[wrist,32]]){
    circ(...c,r,navy)
    cross(...c)
  }
  label(shoulder[0],shoulder[1]-58,arm.id+'   S',20,amber,'center',true)
  const sign=arm.side
  label(el[0]+sign*81,el[1]+10,'E',21,amber,'center',true)
  label(wrist[0]+sign*104,wrist[1]+44,'W',21,amber,'center',true)
}
const centre=pt(guide)
rect(1346,centre[1]-59,268,113,18,steel)
for(const arm of arms){
  const h=pt(arm.grip)
  rect(h[0]-35,h[1]-33,70,76,12,'#555e68')
  cross(...h,mint)
  rect(1480+arm.side*61-45,centre[1]+29,90,45,8,'#363f51')
  line(1480+arm.side*61,centre[1]+48,1480+arm.side*61,650,mint,1,[6,4])
}
rect(1451,centre[1]-20,58,89,11,navy)
line(1480,centre[1]+68,1480,663,laser,3)
width(pt(arms[0].wrist)[0],pt(arms[1].wrist)[0],639,'300   /   WRISTS')

// Independent carrying trajectory projected on the shoulder and grip plan.
const trail=[[.369,.516,.006],[.354,.606,.159],[.290,.820,.328]]
for(let i=0;i<trail.length;i++){
  const t=pt(trail[i])
  if(i>0)line(...pt(trail[i-1]),...t,amber,3,[7,5])
  circ(...t,7,amber)
}
line(...pt(trail[2]),...pt(arms[1].wrist),mint,3,[6,6])
label(1844,578,'摆臂',19,amber)
label(1687,623,'接镜',19,mint)
const side=([,y,z])=>[257+z*757,886+(1.093-y)*779]
const ps=v=>side(v.toArray())
rect(158,852,206,159,37,steel)
rect(268,879,106,28,9,'#e8ac4e')
rect(120,992,247,198,48,'#303d50')
rect(157,1191,133,109,24,'#303d50')
g.beginPath();g.moveTo(...ps(G));g.bezierCurveTo(590,1158,603,924,...ps(U))
g.strokeStyle=dim;g.lineWidth=2;g.setLineDash([8,6]);g.stroke();g.setLineDash([])
for(const [joint,wrist,datum,c,tag] of [[E,A,G,'#999283','CARRY'],[elbow,P,U,blue,'AIM']]){
  for(const [a,b] of [[S,joint],[joint,wrist],[wrist,datum]])link(ps(a),ps(b),29,c)
  const [x,y]=ps(datum)
  rect(x-58,y-44,117,89,11,navy)
  rect(x-58,y-51,126,21,7,steel)
  const L=ps(B.clone().sub(G).add(datum))
  circ(...L,6,laser)
  if(tag==='AIM')line(...L,817,L[1],laser,2)
  for(const ax of [S,joint,wrist])cross(...ps(ax))
  label(x+105,y+8,tag,20,mint,'left',true)
}
cross(...ps(eye),white);label(105,1270,'+Z   →',21,dim,'left',true)

const fmt=v=>v.map(n=>String(Math.round(1000*n)).padStart(4)).join('   ')
const locs=[['右肩','S',ax.shoulder],['右肘','E',ax.elbow],['右腕','W',ax.wrist],['右握把','G',ax.grip],['低持中点','C',guide],['瞄准中点','A',sight],['面屏中点','V',visor],['低持出光','L',beam]]
label(921,855,'右臂与引导仪',22,dim)
label(1140,855,'   X      Y      Z',21,dim,'left',true)
for(const [n,[name,code,v]] of locs.entries()){
  const yy=907+n*49
  line(919,yy+12,1400,yy+12)
  label(921,yy,name,21);label(1074,yy,code,21,amber,'left',true);label(1137,yy,fmt(v),21,white,'left',true)
}
const notes=[
  ['A','两侧上臂与前臂','肩轴至肘轴   '+(L1*1000).toFixed(1)+'   /   肘轴至腕轴   '+(L2*1000).toFixed(1)],
  ['B','右手携行','镜心靠向自身右胸，镜片略向外下方倾斜。'],
  ['C','光路','左右目镜的中心高度与面屏重合。'],
  ['D','左手动作','随右膝前摆，回握时从外侧绕过胸甲。'],
]
for(const [i,[k,title,s]] of notes.entries()){
  const y=869+i*111
  label(1464,y,k,21,amber,'left',true);label(1508,y,title,24)
  label(1508,y+40,s,20,dim)
}
label(46,1431,'行军单手持镜    /    中型动力甲    /    双目激光引导',20,dim)
label(W-46,1431,'04A    +    FRONT    /    TOP    /    RIGHT',21,amber,'right',true)
await writeFile(new URL('../../../../docs/units/sc2_marauder/Marauder-04A-Grip.png',import.meta.url),board.toBuffer('image/png'))
