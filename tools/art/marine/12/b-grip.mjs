// Marine B. Authored 2D instrument drawing, independent of any mesh or rig.
// Run from the project root with node tools/art/marine/12/b-grip.mjs
import {createCanvas,GlobalFonts} from '@napi-rs/canvas'
import {writeFileSync} from 'node:fs'
import {humanCrest} from '../../../../src/presentation/human-crest.mjs'

GlobalFonts.registerFromPath('/System/Library/Fonts/Hiragino Sans GB.ttc','Han')
GlobalFonts.registerFromPath('/System/Library/Fonts/Supplemental/DIN Alternate Bold.ttf','DIN')
const W=3072,H=1960
const canvas=createCanvas(W,H),g=canvas.getContext('2d')
const paper='#F1F2EF',text='#172f47',quiet='#506980',ink='#243342',rule='#b9c6cb'
const steel='#ada698',edge='#e1dacc',blue='#2357a6',orange='#df6426',black='#36404b'
const {sin,cos,round,PI}=Math
const deg=PI/180
g.lineCap='round';g.lineJoin='round'
function local(x,y,r,s,draw){
  g.save();g.translate(x,y);g.rotate(r);g.scale(s,s);draw();g.restore()
}
function gradient(x,y,x1,y1,...colors){
  const k=g.createLinearGradient(x,y,x1,y1)
  colors.forEach((color,i)=>k.addColorStop(i/(colors.length-1),color))
  return k
}
const alloy=(y1,y2)=>gradient(0,y1,0,y2,'#ece5d6','#c3bdaf','#a19c93','#7b7975','#bfb5a3')
const silver=(x1,x2)=>gradient(x1,0,x2,0,'#777b7e','#c1b9ac','#f0e6d5','#b0a89c','#767577')
const paint=(x,y,x1,y1)=>gradient(x,y,x1,y1,'#16335e','#2257a7','#4477b7','#234d94','#1a365b')
function fill(x,y,w,h,c){g.fillStyle=c;g.fillRect(x,y,w,h)}
function contour(points){
  g.beginPath();g.moveTo(...points[0])
  for(const p of points.slice(1))g.lineTo(...p)
}
function path(points,c,w=1,dash=[]){
  contour(points);g.strokeStyle=c;g.lineWidth=w;g.setLineDash(dash);g.stroke();g.setLineDash([])
}
function shape(points,c,stroke=ink,w=1.4){
  contour(points);g.closePath();g.fillStyle=c;g.fill()
  if(stroke){g.strokeStyle=stroke;g.lineWidth=w;g.stroke()}
}
function panel(x,y,w,h,r,c,stroke=ink,l=1.25){
  shape([[x+r,y],[x+w-r,y],[x+w,y+r],[x+w,y+h-r],[x+w-r,y+h],[x+r,y+h],[x,y+h-r],[x,y+r]],c,stroke,l)
}
function disk(x,y,r,c,stroke=null,w=1){
  g.beginPath();g.arc(x,y,r,0,2*PI);g.fillStyle=c;g.fill()
  if(stroke){g.lineWidth=w;g.strokeStyle=stroke;g.stroke()}
}
function screw(x,y,r){
  disk(x,y,r,black,'#f1e1cc',.65)
  const hex=Array.from({length:6},(_,i)=>[x+.76*r*cos(i*PI/3),y+.76*r*sin(i*PI/3)])
  shape(hex,alloy(y-r,y+r),ink,.5);disk(x,y,.31*r,'#48494c')
}
function label(value,x,y,size,c=text,font='Han',align='left',bold=false){
  g.font=size+'px '+font;g.textAlign=align;g.fillStyle=c
  if(bold){g.lineWidth=1.18;g.strokeStyle=c;g.strokeText(value,x,y)}
  g.fillText(value,x,y)
}
function center(t,x,y,size=24,c=text){label(t,x,y,size,c,'Han','center')}
function dot([x,y],kind){
  if(kind==='axis'){
    disk(x,y,13,paper,ink,2.2);disk(x,y,9.4,orange);disk(x,y,3.4,paper)
  }else if(kind==='palm'){
    disk(x,y,12,orange,ink,2);disk(x,y,7,paper);disk(x,y,3.6,orange)
  }else if(kind==='mount'){
    disk(x,y,7,blue,paper,2.3)
  }else{
    disk(x,y,12,paper,blue,3.6)
    path([[x-17,y],[x+17,y]],blue,2.1);path([[x,y-17],[x,y+17]],blue,2.1)
  }
}
function leader(p,x,y,caption,align='left',kind='axis',via=[]){
  const end=x+(align==='left'?-13:13),k=align==='left'?-34:34
  const line=[p,...via,[end+k,y],[end,y]]
  path(line,'#fffff4e8',5);path(line,quiet,2.05)
  dot(p,kind);label(caption,x,y+9,25,text,'Han',align,true)
}
function arrow(x,y,a,c=quiet){
  local(x,y,a,1,()=>shape([[0,0],[-15,-5],[-12,0],[-15,5]],c,null))
}
function measure([x,y],[xx,yy],title){
  const dist=Math.hypot(xx-x,yy-y)
  local(x,y,Math.atan2(yy-y,xx-x),1,()=>{
    path([[0,0],[dist,0]],quiet,1.7)
    for(const px of [0,dist])path([[px,-11],[px,11]],quiet,1.6)
    arrow(0,0,PI);arrow(dist,0,0)
    g.font='26px Han'
    const span=g.measureText(title).width+22
    fill((dist-span)/2,-18,span,36,paper)
    center(title,dist/2,9,26,quiet)
  })
}
function section(x,y,n,name,description){
  label(n,x,y,38,blue,'DIN')
  label(name,x+67,y,34,text,'Han','left',true)
  label(description,x+99+name.length*34,y-1,23,quiet)
}
fill(0,0,W,H,paper)
fill(78,46,10,108,blue)
label('双手握枪与左臂短盾安装',114,105,57,text,'Han','left',true)
label('机枪兵 12 B　 /　装配提案　 /　 H = 1000，按全身高度归一，枪盾不计入身高',116,154,26,quiet)
for(const [x,kind,t] of [[1804,'axis','关节轴心'],[2008,'palm','掌心'],[2176,'grip','枪体定位点'],[2405,'mount','装配面']]){
  dot([x,99],kind);label(t,x+27,108,26,quiet)
}
label('M 12  B     /     GRIP',W-76,109,30,blue,'DIN','right')
path([[78,194],[W-78,194]],text,3)
path([[1886,224],[1886,1810]],rule,2)
section(82,260,'01','水平顶视','画右为角色左侧，图下为前方')
section(1936,260,'02','短盾外形','左前臂外侧')
path([[80,292],[1842,292]],rule,1.6)
path([[1935,292],[W-78,292]],rule,1.6)

// In this projection the drawing's x axis points to the wearer's left.
// A relative longitudinal dimension is converted along the rifle once.
const yaw=20*deg,length=650/cos(yaw),butt=[-295,127],O=[961,668],S=1.83
const point=([x,z])=>[O[0]+x*S,O[1]+z*S]
const onGun=(t,v=0)=>[butt[0]+t*cos(yaw)-v*sin(yaw),butt[1]+t*sin(yaw)+v*cos(yaw)]
const R=[[-202,0],[-300,27],[-263,130],[-215,164]]
const L=[[202,0],[250,84],[166,243],[127,257]]
const muzzle=onGun(length),trigger=onGun(136),support=onGun(449)
const plateNormal=[159/Math.hypot(159,84),84/Math.hypot(159,84)]
const shield0=[208+plateNormal[0]*83,163.5+plateNormal[1]*83]
const shoulderWidth=R[0][0]*-2
for(const x of [-202,202]){
  const X=point([x,0])[0]
  path([[X,344],[X,671]],'#91a4b2',1.6,[8,7])
}
measure([point(R[0])[0],355],[point(L[0])[0],355],'肩轴间距  '+shoulderWidth)
path([[O[0],391],[O[0],1356]],'#9aaeb9',1.25,[17,7,3,7])
path([[80,668],[1840,668]],'#ced5d5',1.25,[12,7])
path([[1751,351],[1751,426]],blue,3);arrow(1751,426,PI/2,blue)
center('前方',1692,394,26,blue)

function chest(){
  panel(-155,-132,310,156,28,alloy(-139,12))
  panel(-141,-124,282,146,20,black)
  for(const s of [-1,1]){
    local(77*s,-94,0,1,()=>{
      panel(-54,-29,108,59,11,'#54595b')
      for(let i=-2;i<=2;i++)panel(-43,9*i-2,86,5,1.5,'#b48b53',ink,.7)
    })
  }
  panel(-177,-87,354,202,43,alloy(-88,104))
  panel(-165,-80,330,183,48,'#575951')
  panel(-133,-64,266,196,47,'#8e897e')
  for(const s of [-1,1]){
    local(109*s,-80,-s*.12,1,()=>{
      panel(-31,-60,62,138,13,silver(-32,32))
      panel(-26,-52,52,76,8,paint(-26,-50,30,28))
      panel(-21,27,42,32,6,steel)
      for(const dx of [-1,1])screw(dx*17,-39,3.5)
    })
  }
  for(const [r,c] of [[111,'#222c3b'],[103,steel],[98,'#263448'],[89,'#3c424a'],[79,ink]])disk(0,22,r,c,ink,1)
  const gold=g.createRadialGradient(-17,62,2,0,54,79)
  gold.addColorStop(0,'#fff4cc');gold.addColorStop(.32,'#eab04a');gold.addColorStop(.75,'#95501e');gold.addColorStop(1,'#5b3927')
  disk(0,39,73,gold,ink,2)
  shape([[-76,29],[-62,-27],[-32,-48],[32,-48],[62,-27],[76,29],[54,18],[17,12],[-17,12],[-54,18]],
    paint(-62,-25,68,18))
  for(const s of [-1,1]){
    panel(66*s-9,-1,18,50,5,alloy(0,38))
    screw(66*s,11,5)
  }
  for(const [y,w] of [[112,39],[122,35],[132,29]])panel(-w,y,2*w,9,3,'#5c6061')
}
function shoulder(sign){
  g.save();g.scale(sign,1)
  const shell=[[-85,-85],[-49,-121],[17,-124],[79,-100],[127,-35],[135,31],[112,84],[64,116],
    [21,112],[-41,89],[-82,51],[-97,0]]
  shape(shell,alloy(-110,120))
  shape(shell.map(([x,y])=>[x*.938,y*.92-3]),paint(-105,-85,115,65))
  for(const [x,y,l] of [[70,-55,17],[73,-49,8],[81,42,11],[-55,-36,10]]){
    path([[x,y],[x+l,y-l*.78]],'#88a0be',1.1)
  }
  for(const [x,y] of [[-58,64],[119,-30],[90,91]])screw(x,y,3.1)
  if(sign<0){
    for(const y of [2,45])local(15,y,.15,1,()=>{
      panel(-48,-15,95,30,7,'#e5d7bc')
      screw(-27,0,8);screw(35,0,3.4)
    })
  }else local(-7,27,-.07,1,()=>{
    for(const plate of humanCrest.plates){
      shape(plate.map(([x,y])=>[x*1.56,-y*1.56]),'#f3e5cb',ink,.65)
    }
  })
  g.restore()
}
function connecting(a,b,draw){
  local(a[0],a[1],Math.atan2(b[1]-a[1],b[0]-a[0]),1,()=>draw(Math.hypot(a[0]-b[0],a[1]-b[1])))
}
function sleeve([shoulder,elbow,wrist,palm]){
  connecting(shoulder,elbow,d=>{
    panel(-11,-42,d+31,84,16,black)
    for(let x=27;x<d;x+=12)panel(x,-43,7,86,3,alloy(-42,42),ink,1)
  })
  disk(...elbow,50,alloy(elbow[1]-47,elbow[1]+47),ink,2)
  disk(...elbow,44,black,ink,1.5)
  connecting(elbow,wrist,d=>{
    panel(-3,-47,d+22,94,12,'#383d43')
    for(const [a,b,r] of [[-.11,.21,53],[.25,.61,50],[.68,.91,44]]){
      const x=a*d,w=(b-a)*d
      panel(x,-r,w,r*2,8,alloy(-r,r))
      panel(x+2,-r+11,w-5,r*.8,5,silver(x,x+w),'#645e55',.9)
      path([[x+3,r-8],[x+w-3,r-8]],edge,1)
      screw(x+w*.45,-r*.62,3.6)
    }
    panel(d*.938,-39,11,78,3,black)
  })
  connecting(wrist,palm,d=>{
    panel(-14,-33,d+29,66,13,'#383d43')
    panel(-10,-37,31,74,11,alloy(-32,36))
    path([[3,-32],[3,32]],'#534d45',2.4)
  })
}
function guard(){
  const a=Math.atan2(plateNormal[1],plateNormal[0])
  local(...shield0,a,1,()=>{
    for(const dz of [-24,24]){
      panel(-41,dz-9,42,18,4,alloy(dz-9,dz+9))
      screw(-26,dz,4.5)
    }
    panel(-11,-88,25,176,9,alloy(-88,88))
    panel(-3,-80,15,160,5,blue)
    panel(3,-36,3.5,72,1.6,ink)
    for(const y of [-62,62])screw(5,y,4)
  })
}
function weapon(){
  const m=length
  panel(0,-24,m-15,48,10,alloy(-22,24))
  panel(8,-29,157,58,12,black)
  panel(2,-30,19,60,5,steel)
  panel(90,-36,467,72,12,alloy(-34,34))
  panel(166,-29,185,58,12,'#6d6660')
  panel(205,-21,117,40,9,steel)
  panel(240,-11,66,22,4,'#c89449')
  panel(344,-31,m-374,62,9,alloy(-34,32))
  for(const s of [-1,1]){
    panel(363,s*27-3.5,276,7,2,steel)
    for(const x of [191,333,385,628])screw(x,22*s,3)
  }
  for(let i=0;i<3;i++){
    local(560+i*29,0,.32,1,()=>panel(-6,-21,12,42,3,black))
  }
  panel(m-35,-35,19,70,5,alloy(-32,32))
  panel(m-16,-29,16,58,5,'#776d61')
  panel(m-4,-22,4,44,1,'#211f21')
  path([[5,0],[m+44,0]],'#fbf9ebb1',1.2,[8,5])
}
function hands(){
  local(...R[3],-.79,1,()=>{
    panel(-40,-32,61,64,10,'#6e6a63')
    for(let j=0;j<4;j++){
      const y=-25+j*16
      panel(-8,y-7,45-(j===3?5:0),14,4,alloy(y-7,y+7))
      panel(23,y-6,20-(j===3?5:0),13,3,'#3a4045')
    }
  })
  local(...L[3],yaw,1,()=>{
    for(let j=0;j<4;j++){
      const x=-35+j*20
      panel(x-8,29,17,26,5,'#474645')
      panel(x-7,33,16,11,4,'#827b73')
    }
  })
}
local(...O,0,S,()=>{
  chest()
  sleeve(R);sleeve(L)
  local(...R[0],0,1,()=>shoulder(-1));local(...L[0],0,1,()=>shoulder(1))
  guard()
  local(...butt,yaw,1,weapon)
  hands()
})
for(const p of [R,L]){
  const pts=p.map(point)
  path(pts,'#fffdf3dd',7);path(pts,orange,3.6)
  pts.forEach((v,i)=>dot(v,i===3?'palm':'axis'))
}
leader(point(R[0]),178,463,'右肩','right')
leader(point(L[0]),1724,535,'左肩')
leader(point(R[1]),193,766,'右肘','right')
leader(point(L[1]),1757,833,'左肘')
leader(point(R[2]),183,940,'右腕','right')
leader(point(R[3]),231,1090,'右掌心','right','palm')
leader(point(L[2]),1754,1060,'左腕')
leader(point(L[3]),1725,1132,'左掌心','left','palm')
leader(point(shield0),1702,962,'左臂短盾','left','mount')
leader(point(trigger),564,1260,'扳机','right','grip')
leader(point(support),1115,1330,'护木承托点','right','grip')
leader(point(muzzle),1772,1386,'枪口','left','grip')
const [mx,mz]=point(muzzle),[bx,bz]=point(butt)
path([[bx,bz+57],[bx,1445]],'#8093a1',1.5,[6,6]);path([[mx,mz+50],[mx,1445]],'#8093a1',1.5,[6,6])
measure([bx,1430],[mx,1430],'正面横向投影  650')
const pivot=[737,1227]
path([pivot,[pivot[0]+266,pivot[1]]],'#6785a8',2,[9,7])
const end=[pivot[0]+263*cos(yaw),pivot[1]+263*sin(yaw)]
path([pivot,end],blue,2.5);arrow(...end,yaw,blue)
const fan=Array.from({length:32},(_,i)=>[pivot[0]+140*cos(yaw*i/31),pivot[1]+140*sin(yaw*i/31)])
path(fan,'#416b9d',3)
label('前偏 20°',pivot[0]+157,pivot[1]+38,25,blue,'Han','left',true)

// Side elevation of the receiver, with longitudinal stations measured from
// the butt plate along the weapon axis. No second handle at the handguard.
function receiver(){
  const m=length
  panel(0,-5,126,68,10,'#41454a')
  panel(1,-6,20,67,6,alloy(-6,61))
  shape([[38,-12],[211,-12],[185,53],[26,53],[17,42]],alloy(-8,56))
  shape([[56,5],[179,5],[169,41],[39,41]],ink)
  shape([[72,-4],[110,-4],[89,50],[61,50]],steel)
  for(let t=0;t<4;t++)path([[69+t*3,41-t*9],[86+t*3,41-t*9]],black,2.3)
  path([[140,2],[132,17],[134,24],[140,27]],'#ced3c7',5)
  panel(69,-56,m-102,60,8,black)
  shape([[95,-62],[233,-62],[252,-48],[m-63,-48],[m-45,-38],[m-32,-15],[m-38,8],
    [349,8],[324,46],[247,46],[222,8],[86,8]],alloy(-62,41))
  panel(167,-32,91,18,4,ink);panel(178,-28,69,9,3,'#dfa851')
  panel(279,-48,39,10,3,'#5a504a')
  shape([[245,1],[325,1],[310,37],[258,37]],'#454a50')
  panel(260,5,48,21,3,alloy(5,26))
  panel(350,-6,182,31,5,'#393f44')
  for(let x=366;x<521;x+=11)panel(x,1,5,20,1,'#8d867e')
  for(let x=535;x<612;x+=29)shape([[x,-18],[x+13,-41],[x+26,-41],[x+13,-18]],ink)
  panel(m-45,-46,35,60,9,alloy(-46,23))
  panel(m-10,-36,10,37,3,'#252c35')
  for(const x of [110,150,328,487,631])screw(x,-7,3)
}
path([[80,1500],[1842,1500]],rule,1.6)
label('握点沿枪轴展开',86,1564,29,text,'Han','left',true)
label('枪托起算',86,1610,24,quiet)
label('轴长约 692',86,1650,24,quiet)
label('位置为提案',86,1690,24,quiet)
const AX=480,AY=1662,scale=1.75
local(AX,AY,0,scale,receiver)
for(const [t,d,name,up] of [[0,0,'枪托',false],[86,10,'后握把',false],[136,17,'扳机',true],[449,16,'护木承托',false],[length,-16,'枪口',true]]){
  const x=AX+t*scale,y=AY+d*scale,to=up?1539:1810
  const color=t===0?quiet:blue
  path([[x,y],[x,to+(up?18:-31)]],paper,5)
  path([[x,y],[x,to+(up?18:-31)]],color,1.8)
  dot([x,y],t===0?'mount':'grip')
  center(name+' '+round(t),x,to,24,color)
}


// B uses a single slot and a pair of captive fasteners. The blue plate is
// a narrow, asymmetric clipped octagon with a continuous folded metal rim.
function shieldFace(short){
  const h=short?65:110
  const boundary=[[-41,-h+18],[-25,-h],[28,-h],[41,-h+15],[41,h-24],
    [25,h],[-28,h],[-41,h-19]]
  const inset=n=>boundary.map(([x,y])=>[x*(41-n)/41,y*(h-n)/h])
  shape(boundary,'#5a626a',ink,1.3)
  shape(inset(1.6),silver(-41,41),ink,.65)
  shape(inset(5.1),'#2a3542',ink,.8)
  shape(inset(7),paint(-39,-h*.8,43,h*.25),'#557cb2',.64)
  shape([[-34,-h+22],[-21,-h+7],[20,-h+7],[-2,-h+12]],'#6d8dba',null)
  const length=h*.705
  panel(-4.4,-length/2,8.8,length,2.4,'#7a95b8','#102446',.75)
  panel(-2.9,-length/2+1.3,5.8,length-2.6,1.4,'#0f2951',null)
  for(const s of [-1,1]){
    screw(0,s*h*.696,6.3)
    screw(-25,s*(h-24),2.38)
    screw(25,s*(h-25),2.38)
  }
}
center('外侧展开',2183,359,26,text)
center('正面投影',2770,359,26,text)
const faceScale=2.50
local(2183,692,0,faceScale,()=>shieldFace(false))
for(const y of [417,967])path([[2007,y],[2138,y]],'#a6b6c0',1.4,[6,6])
measure([2022,417],[2022,967],'建议板长  220')
measure([2183-41*faceScale,1013],[2183+41*faceScale,1013],'82')
leader([2183,684],2371,679,'单纵槽','left','mount')
leader([2183,501],2362,490,'上紧固件','left','mount')
leader([2183,883],2350,853,'下紧固件','left','mount')
leader([2281,769],2351,785,'钢包边','left','mount')
local(2770,690,0,faceScale,()=>{
  local(-49,0,.22,1,()=>{
    panel(-52,-91,88,180,24,'#3a4047')
    for(const [y,h] of [[-74,39],[-31,59],[36,31]]){
      panel(-51,y,90,h,7,silver(-51,39))
      path([[-44,y+h-4],[25,y+h-4]],'#534f45',1.4)
    }
    for(const y of [-23,23])panel(12,y-8,33,16,4,'#594f46')
  })
  local(2,0,.22,1,()=>shieldFace(true))
})
measure([2937,527.5],[2937,852.5],'约 130')
center('贴前臂外侧，手掌仍托枪',2770,1019,24,quiet)
path([[1934,1074],[W-78,1074]],rule,1.6)
section(1935,1140,'03','安装横截','沿前臂轴看，向外拆开')
const mid=1430
for(const y of [mid-57,mid+57])path([[2205,y],[2949,y]],'#7d96ad',2,[10,7])
for(const x of [2353,2674]){
  path([[x,mid],[x+84,mid]],blue,3);arrow(x+84,mid,0,blue)
}
local(2150,mid,0,1,()=>{
  const contour=[[-107,-126],[-58,-158],[48,-158],[126,-119],[154,-82],[154,82],
    [123,119],[61,154],[-70,154],[-130,109],[-162,31],[-161,-51]]
  const shrink=n=>contour.map(([x,y])=>[x*n,y*n])
  shape(contour,alloy(-158,154),ink,3)
  shape(shrink(.92),silver(-155,158),ink,1.5)
  shape(shrink(.82),black,ink,2)
  shape(shrink(.718),'#5a6269','#7c8080',2)
  shape(shrink(.658),'#212c39',ink,2)
  for(let j=0;j<30;j++){
    const t=j*PI/15
    path([[108*cos(t),106*sin(t)],[96*cos(t),94*sin(t)]],'#7a8087',2)
  }
  panel(122,-92,41,184,7,silver(122,163))
  for(const y of [-57,57])panel(134,y-11,31,22,2,ink)
  path([[-56,0],[56,0]],'#92a5b3',2,[9,7]);path([[0,-56],[0,56]],'#92a5b3',2,[9,7])
  dot([0,0],'axis')
})
local(2553,mid,0,1,()=>{
  panel(-53,-91,39,182,9,alloy(-91,91))
  panel(-37,-76,101,152,15,silver(-37,65))
  panel(-17,-33,67,66,9,'#3b4953')
  panel(-7,-27,47,54,7,alloy(-27,27))
  for(const dy of [-10,10])path([[3,dy],[30,dy]],'#524e4b',4)
  for(const s of [-1,1]){
    const h=57*s
    panel(-84,h-9,42,18,3,'#6f6d67')
    panel(-46,h-19,113,38,7,alloy(h-21,h+20))
    panel(-37,h-6,91,12,4,'#535453')
    for(const x of [-27,47])screw(x,h,7)
  }
  panel(57,-82,26,164,8,silver(57,83))
  panel(83,-72,10,144,3,'#5d6266')
})
local(2844,mid,0,1,()=>{
  const arc=(pos,depth)=>Array.from({length:33},(_,i)=>[pos-depth*((i-16)/16)**2,10*(i-16)])
  shape([...arc(33,26),...arc(-14,26).reverse()],silver(-22,33),ink,3)
  shape([...arc(33,26),...arc(22,26).reverse()],blue,ink,1.3)
  shape([...arc(-14,26),...arc(-24,26).reverse()],'#3a414b',ink,1.4)
  panel(-55,-84,31,168,8,alloy(-84,84))
  for(const s of [-1,1]){
    panel(-55,57*s-9,30,18,4,ink)
    panel(-44,153*s-12,57,24,7,steel)
  }
})
leader([2312,1386],2370,1257,'硬甲安装面','left','mount')
leader([2819,1420],2782,1257,'内衬','right','mount')
for(const [x,title] of [[2150,'前臂甲'],[2553,'短盾座'],[2844,'短盾板']])center(title,x,1673,28,text)
label('短盾座固定在同一段外甲上，避开肘窝、腕环与软接头。',1937,1750,26,quiet)
label('盾随前臂转动，左手只负责托枪，无独立盾握把。',1937,1794,26,quiet)

path([[78,1842],[W-78,1842]],text,2.5)
label('读图　 /　 肩轴间距取自 SC2 绑定姿势。枪盾投影按 B 主稿估算，前偏角、握点与盾座截面为提案。双臂投影长短受屈肘角度影响，建模时保持左右骨长一致。',80,1908,26,quiet)
label('B    /    ARM   +   SHIELD',W-78,1907,26,blue,'DIN','right')
writeFileSync('docs/units/marine/Marine-12-B-Grip.png',canvas.toBuffer('image/png'))
