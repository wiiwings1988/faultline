// Original construction drawings for Reaper 01J. All orthographic dimensions
// are design proposals in thousandths of helmet-to-sole height. No model input.
import {createCanvas,GlobalFonts} from '@napi-rs/canvas'
import {writeFile} from 'node:fs/promises'
GlobalFonts.registerFromPath('/System/Library/Fonts/Hiragino Sans GB.ttc','Han')
GlobalFonts.registerFromPath('/System/Library/Fonts/Menlo.ttc','Mono')
const dir=new URL('../../../../docs/units/sc2_reaper/',import.meta.url)
const W=2400,H=1650,TAU=Math.PI*2
const paper='#0e1723',ink='#060c13',steel='#b1aba4',ice='#edf4fb',fog='#9eb3c5',grid='#263648',gold='#ffc074',aqua='#5bdece'
const ring=105,bore=74,rotor=70,half=26,outerDepth=30,track=43
const rear=130,offset=120,sweep=Math.hypot(rotor,half),wingRear=40
const center=320,tip=920*.82,firingCenter=860
let cv,g
function at(x,y,s,theta,draw){
  g.save();g.translate(x,y);g.scale(s,s);g.rotate(theta);draw();g.restore()
}
function grad(x1,y1,x2,y2,...colors){
  const v=g.createLinearGradient(x1,y1,x2,y2)
  colors.forEach((c,i)=>v.addColorStop(i/(colors.length-1),c))
  return v
}
const metal=(r=100)=>grad(-r,-r,r*.5,r,'#e5e3df','#a6a19b','#706e70','#bdb7ae','#625f5d')
const copper=r=>grad(0,-r,0,r,'#ffe4b2','#d49154','#7c4929')
const blue=()=>grad(9,-27,55,8,'#0e379e','#1265ff','#5797ff')
function paint(fill,stroke,w=1){
  if(fill){g.fillStyle=fill;g.fill()}
  if(stroke){
    g.strokeStyle=stroke;g.lineWidth=w;g.lineJoin='round';g.lineCap='round';g.stroke()
  }
}
function box(x,y,w,h,f,e,t,r=0){
  g.beginPath();g.roundRect(x,y,w,h,r);paint(f,e,t)
}
function circ(x,y,r,f,e,w){
  g.beginPath();g.arc(x,y,r,0,TAU);paint(f,e,w)
}
function poly(p,f,e,w=1){
  g.beginPath();p.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y))
  g.closePath();paint(f,e,w)
}
function line(p,c,w=1,d=[]){
  g.beginPath();p.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y))
  g.setLineDash(d);paint(null,c,w);g.setLineDash([])
}
function dashedCircle(x,y,r,c,w=2,d=[8,9]){
  g.setLineDash(d);circ(x,y,r,null,c,w);g.setLineDash([])
}
function label(t,x,y,size=24,color=ice,align='left',bold=false,font='Han'){
  g.font=(bold?'700 ':'400 ')+size+'px '+font
  g.fillStyle=color;g.textAlign=align;g.textBaseline='middle';g.fillText(t,x,y)
}
const mono=(t,x,y,size=22,color=aqua,align='left')=>label(t,x,y,size,color,align,false,'Mono')
function arrow(x,y,theta,color,size=14){
  at(x,y,size,theta,()=>poly([[0,0],[-1,.4],[-.8,0],[-1,-.4]],color))
}
function run(p,c=aqua,w=3,d=[],size=16){
  line(p,c,w,d)
  const [x,y]=p.at(-1),[a,b]=p.at(-2)
  arrow(x,y,Math.atan2(y-b,x-a),c,size)
}
function dim(x1,x2,y,t,from,c=aqua){
  line([[x1,from],[x1,y+6]],c,1.4);line([[x2,from],[x2,y+6]],c,1.4)
  line([[x1,y],[x2,y]],c,1.6)
  arrow(x1,y,Math.PI,c);arrow(x2,y,0,c)
  const w=t.length*16+20
  box((x1+x2-w)/2,y-18,w,36,paper)
  mono(t,(x1+x2)/2,y,25,c,'center')
}
function leader(p,t,x,y,c=ice,align='left'){
  line(p,c,2);circ(...p[0],4.5,c,ink,1)
  label(t,x,y,24,c,align,true)
}
function title(n,t,x,y){
  mono(n,x,y,25,gold);label(t,x+61,y,30,ice,'left',true)
}
function sheet(name,n){
  cv=createCanvas(W,H);g=cv.getContext('2d')
  box(0,0,W,H,paper)
  for(let x=80;x<=W-80;x+=40)line([[x,188],[x,1544]],'#172433',1)
  for(let y=188;y<=1544;y+=40)line([[80,y],[W-80,y]],'#172433',1)
  box(80,52,48,6,aqua)
  label('断层前线    /    死神    /    01J     +     四翼猎鹰',151,56,24,fog)
  label(name,78,124,57,ice,'left',true)
  mono('R  —  0'+n+'   /   02',W-80,60,27,gold,'right')
  label('右下翼     ·     设计提案     /     尺寸单位  H ÷ 1000     /     H 为站立盔顶至靴底',W-80,130,25,fog,'right')
  for(const y of [188,1544])line([[80,y],[W-80,y]],'#496071',2)
}
function foot(t){
  label(t,80,1597,24,fog)
  mono('01H    /    82%     →     01J',W-80,1597,22,ice,'right')
}
async function save(k){await writeFile(new URL('Reaper-01J-'+k+'.png',dir),cv.toBuffer('image/png'))}
function pin(x,y,r){
  at(x,y,1,0,()=>{
    circ(0,0,r,'#34353a',ink,.9);circ(0,0,.8*r,copper(r),ink,.55)
    circ(0,0,.27*r,'#211d19','#d89a62',.42)
  })
}
function joint(x,y,a){
  at(x,y,1,a,()=>{
    poly([[-4,-11],[39,-8],[47,0],[39,8],[-4,11]],metal(15),ink,1.4)
    box(5,-9,6,18,'#393a3b',ink,.7)
    box(24,-10,5,20,'#58585e',ink,.7)
    circ(0,0,15,metal(16),ink,1.4);pin(0,0,10.2)
  })
}
function sector(r1,r2,a,f){
  g.beginPath();g.arc(0,0,r2,-a,a);g.arc(0,0,r1,a,-a,true);g.closePath();paint(f,ink,.75)
}
function ringFace(loaded=false){
  circ(0,0,ring,metal(),ink,2);circ(0,0,99,'#363537',ice,.6)
  circ(0,0,95,metal(),ink,.8);circ(0,0,81,'#4b494a',ink,.5)
  circ(0,0,78,'#282b31',steel,.7);circ(0,0,bore,loaded?ink:paper,ink,1)
  for(let i=0;i<12;i++)at(0,0,1,i*TAU/12,()=>{
    sector(97,105,.223,metal(70))
    line([[79,-21],[91,-24]],'#423f3d',.75)
    pin(87,0,2.8)
  })
  // The three dogs are retracted into the housing when the ring is empty.
  for(let i=0;i<3;i++)at(0,0,1,i*TAU/3,()=>{
    poly([[-17,-98],[-13,-103],[13,-103],[17,-98],[14,-82],[-14,-82]],'#544c45',ink,1)
    box(-9,-98,18,loaded?16:10,'#bd7b41',ink,.6,1.2)
    for(const x of [-6,0,6])box(x-1.7,loaded?-93:-89,3.4,loaded?23:14,'#efa760',ink,.5,.7)
  })
}
function fan(inner=false){
  circ(0,0,rotor,metal(68),ink,1.3)
  circ(0,0,65,'#3b3b3e',ink,.7)
  circ(0,0,62,metal(64),ink,.5)
  circ(0,0,54,'#192231',ink,.9)
  circ(0,0,51,'#05090f','#6f7477',.6)
  for(let i=0;i<8;i++)at(0,0,1,i*TAU/8,()=>{
    sector(63,69,.325,metal(62))
    pin(58,0,1.7)
    g.beginPath();g.moveTo(9,3)
    g.bezierCurveTo(21,5,39,0,50,-10)
    g.bezierCurveTo(49,-18,45,-26,41,-30)
    g.bezierCurveTo(33,-14,21,-9,9,-7);g.closePath()
    paint(blue(),'#090f1f',.65)
    line([[46,-8],[41,-5],[33,-2]],'#7dbbfc',.45)
  })
  if(inner)for(let i=0;i<3;i++)at(0,0,1,i*TAU/3,()=>{
    poly([[-3,-10],[-5,-53],[5,-53],[3,-10]],metal(13),ink,.8)
  })
  circ(0,0,16,'#383635',ink,1)
  circ(0,0,14,metal(12),ink,.7);pin(0,0,11)
  box(-7,-68,14,5,'#3b3329',ink,.8,1);box(-5,-67,10,2.4,gold)
}
function guns(open=false){
  for(const side of [-1,1])at(side*track,0,1,0,()=>{
    box(-8,-36,16,66,'#25272b',ink,1.3,2)
    box(-6.8,-34,13.6,62,metal(34),ink,.65,1.5)
    box(-5,-27,10,40,'#47474b',ink,.55)
    for(let j=0;j<3;j++)line([[-4,18+j*3],[4,18+j*3]],ink,1)
    if(open){
      box(-5,-65,10,49,metal(25),ink,.7)
      box(-3.6,-92,7.2,51,'#a19c99',ink,.85)
      box(-6,-98,12,13,metal(14),ink,.9,1)
      box(-4,-97,8,3,ink)
    }else box(-5,-34,10,9,'#bdc0c2',ink,.75,1.1)
    line([[0,-22],[0,5]],gold,1.2)
  })
}
function hatch(x,y,w,h){
  g.save();box(x,y,w,h,metal(40),ink,.6)
  g.clip()
  for(let t=-w;t<h;t+=4)line([[x,y+t],[x+w,y+t+w]],'#48474a',.36)
  g.restore()
}
function fixedSection(){
  for(const sign of [-1,1])at(0,0,1,sign===1?Math.PI:0,()=>{
    hatch(-outerDepth,-ring,2*outerDepth,ring-bore)
    line([[-25,-ring],[-25,-bore]],ink,.5)
    line([[25,-ring],[25,-bore]],ink,.5)
  })
}
function jaws(engage=true){
  box(-8,-100,16,27,'#22232a',ink,.6)
  box(-6,engage?-93:-103,12,28,copper(93),ink,.45)
  box(-4,engage?-101:-103,8,12,'#86603c',ink,.4)
  box(-13,-105,26,3,steel,ink,.4)
}
function coreSide(){
  box(-half,-rotor,2*half,2*rotor,'#222f3d',ink,.9,2)
  for(const sign of [-1,1])at(0,0,1,sign>0?0:Math.PI,()=>{
    hatch(-half,-rotor,2*half,16)
    if(sign>0)box(-7,-70.4,14,5.4,ink)
    poly([[2,-13],[-5,-49],[8,-51],[9,-13]],'#1265ff','#81adff',.55)
  })
  box(-20,-15,38,30,'#676669',ink,.8,3)
  box(-24,-8,46,16,copper(13),ink,.8,2)
  box(-15,-12,23,24,'#3d3c3e',ink,.8,2)
  for(const x of [-10,-4,2])box(x,-10,3,20,'#ba7f40',ink,.45)
}
function tag(t,x,y,c=ice){label(t,x,y,25,c,'center')}
function div(x,y,w,h){line([[x,y],[x+w,y+h]],'#34465a',2)}
function assembly(){
  sheet('下翼涡轮  /  入环装配',1)
  title('01','背面   ·   挂载',86,244)
  title('02','卸筒   ·   环座留在翼上',858,244)
  title('03','内面   ·   朝向身体',1628,244)
  div(812,226,0,688);div(1586,226,0,688)
  const a=444,b=1199,c=1970,y=552,k=2.34
  at(a,y,k,0,()=>{
    joint(-107,-16,-2.67);joint(107,-16,-.26);ringFace(true);fan()
  })
  at(b,y,k,0,()=>ringFace())
  at(c,y,k,0,()=>{g.scale(-1,1);fan(true);guns()})
  leader([[a-236,y-68],[181,387],[116,387]],'R5  翼臂',110,359)
  leader([[a+124,y+32],[660,699],[747,699]],'R2  叶轮筒',764,731,ice,'right')
  line([[a,272],[a,828]],'#b3d3e1',1.7,[16,7,3,7])
  for(const yy of [289,814])mono('A',a+16,yy,21,ice)
  leader([[b-144,y-179],[983,327],[876,327]],'R1  固定环',873,300)
  leader([[b+171,y+106],[1420,716],[1519,716]],'R3  锁爪',1520,747,gold,'right')
  mono('120° × 3',b,y-9,28,gold,'center')
  tag('等角分布',b,y+33,fog)
  for(const i of [0,1,2])at(b,y,1,i*TAU/3,()=>run([[0,-120],[0,-166]],gold,2,[6,6],13))
  leader([[c+100,y-75],[2185,369],[2298,369]],'R4  双炮',2298,338,ice,'right')
  run([[c-101,447],[c-101,331]],aqua,2.3,[8,7])
  run([[c+101,447],[c+101,331]],aqua,2.3,[8,7])
  dim(a-ring*k,a+ring*k,846,'Ø 210',y+77)
  dim(b-bore*k,b+bore*k,846,'Ø 148',y+8)
  dim(c-rotor*k,c+rotor*k,846,'Ø 140',y+15)
  tag('R5 把翼片与 R1 的载荷传回背架',a,908,fog)
  tag('三处锁爪完全退入环壁，净孔才可通行',b,908,fog)
  tag('两根短炮缩入内侧导轨，炮口朝上',c,908,fog)
  div(80,966,2240,0)
  title('04','A–A  轴向剖面',86,1020)
  title('05','上锁爪  ·  局部放大',726,1020)
  title('06','尺寸与动作约束',1460,1020)
  div(663,1000,0,501);div(1394,1000,0,501)
  const px=354,py=1280,scale=1.90
  at(px,py,scale,0,()=>{fixedSection();coreSide();jaws()})
  line([[118,py],[605,py]],fog,1.3,[12,8,3,8])
  tag('前',143,py-35,fog);tag('后',566,py-35,fog)
  leader([[394,1172],[470,1119],[594,1119]],'环厚 60',591,1093,aqua,'right')
  leader([[396,1387],[477,1442],[590,1442]],'筒厚 52',590,1472,aqua,'right')
  circ(px,1129,42,null,gold,2)
  run([[px-42,1129],[173,1129]],gold,2)
  label('放大',118,1130,21,gold)
  const tx=1002,ty=1895,z=7.5
  g.save();g.beginPath();g.rect(700,1063,666,421);g.clip()
  at(tx,ty,z,0,()=>{fixedSection();coreSide();jaws()})
  g.restore()
  box(tx+88,1144,99,152,paper,null,0,6)
  run([[tx+106,1163],[tx+106,1280]],gold,2.5,[9,6])
  label('锁入',tx+119,1218,22,gold)
  line([[1190,ty-bore*z],[1335,ty-bore*z]],aqua,1.5)
  line([[1190,ty-rotor*z],[1335,ty-rotor*z]],aqua,1.5)
  run([[1295,1290],[1295,ty-bore*z]],aqua,2)
  run([[1295,1420],[1295,ty-rotor*z]],aqua,2)
  mono('4',1321,ty-72*z,26,aqua)
  label('锁爪伸入筒壁凹槽',tx,1510,24,fog,'center')
  const props=[
    ['单边间隙','(148 − 140) ÷ 2 = 4','按收净后的最大外廓计算，炮管与护盖都须入筒。'],
    ['锁爪行程','10','从半径 75 进至 65，越过筒壁 5。三处同时合锁。'],
    ['双炮中距','86','炮管置于叶片前方独立层，转平后位于盘下。']
  ]
  props.forEach(([name,v,t],i)=>{
    const y=1106+i*144
    label(name,1463,y,28,ice,'left',true);mono(v,2289,y,26,aqua,'right')
    label(t,1463,y+52,25,fog)
    if(i<2)div(1460,y+97,835,0)
  })
  foot('01H 背视估读    H ≈ 687 px   /   下环外径 ≈ 140 px   /   左右环心距 ≈ 441 px。图示装配尺寸待试装。')
}
assembly()
await save('Section')

// Rearward and outboard legs are relative to the moving wing seat. On the plan
// view, the safety volume includes the foremost part of R4 when retracted.
function travel(){
  sheet('浮游炮  /  离舱与回收',2)
  title('01','退锁   ·   沿轴后移',86,244)
  title('02','转平   ·   叶轮朝上',858,244)
  title('03','翼外开炮   ·   仰视',1628,244)
  div(812,226,0,644);div(1586,226,0,644)
  const k=2.02,ax=285,ay=541,bx=ax+rear*k
  at(ax,ay,k,0,()=>{fixedSection();jaws(false)})
  at(bx,ay,k,0,()=>coreSide())
  line([[115,ay],[746,ay]],fog,1.4,[14,7,3,7])
  run([[ax+3,ay],[bx-half*k-20,ay]],aqua,4)
  label('向背后',365,ay-40,23,aqua,'center')
  label('R1',184,ay-116,26,ice,'right',true)
  label('R2',655,ay-116,26,ice,'left',true)
  dim(ax,bx,789,'130',ay+139)
  for(const x of [ax,bx])line([[x,ay],[x,ay+140]],aqua,1.6,[7,7])
  tag('三爪退净。保持与环面平行，整筒后抽。',443,855,fog)
  const x=1233,y=ay,bound=x-(rear-wingRear)*k
  box(bound-80,340,80,404,'#3b352d66')
  line([[bound,340],[bound,744]],gold,2,[9,7])
  label('翼臂',bound-25,ay-15,23,gold,'right')
  label('后缘',bound-25,ay+20,23,gold,'right')
  dashedCircle(x,y,sweep*k,aqua,2.5)
  for(const angle of [0,-Math.PI/4]){
    at(x,y,k,angle,()=>{
      g.globalAlpha=angle===0?.30:.56
      coreSide()
    })
  }
  at(x,y,k,-Math.PI/2,()=>coreSide())
  g.beginPath();g.arc(x,y,194,0,-Math.PI/2,true);paint(null,aqua,3)
  arrow(x,y-194,Math.PI,aqua,20)
  mono('90°',x+154,y-157,30,aqua)
  run([[x,y-88],[x,y-127]],ice,3)
  const gap=(rear-wingRear-sweep).toFixed(1)
  line([[x-sweep*k,y],[x-sweep*k,764]],aqua,1.7,[8,6])
  run([[bound-62,713],[bound,713]],aqua,2)
  run([[x-sweep*k+72,713],[x-sweep*k,713]],aqua,2)
  mono(gap,bound+15,777,26,aqua,'center')
  label('最小余量',bound+76,777,23,fog)
  tag('先向外移 120，再绕筒心横轴转平。',1200,855,fog)
  const cx=1928,cy=564
  at(cx,cy,k,0,()=>{g.scale(-1,1);fan(true);guns(true)})
  for(const side of [-1,1])run([[cx+side*track*k,344],[cx+side*track*k,292]],gold,3)
  leader([[cx+track*k,420],[2143,338],[2272,338]],'伸出',2272,309,gold,'right')
  leader([[cx+track*k,550],[2161,650],[2260,650]],'盘下导轨',2260,681)
  dim(cx-track*k,cx+track*k,777,'86',cy+72)
  tag('越过翼尖后，双炮沿盘下导轨前伸。',1960,855,fog)
  div(80,918,2240,0)
  title('04','俯视   ·   绕过翼尖，沿本侧返回',86,972)
  title('05','回收与避让',1584,972)
  div(1543,948,0,551)
  const s=1.37,xx=116,yy=1252,amt=center+offset
  const fire=firingCenter,fore=-61
  const X=d=>xx+s*d,Y=d=>yy+s*d
  const rearY=Y(rear)
  // The arm silhouette is only an exclusion zone. Hardware remains visible in plan view.
  at(xx,yy,s,0,()=>{
    const bound=[[4,-149],[205,-163],[271,-111],[278,-59],[198,-48],[2,-40]]
    poly(bound,'#49382c66');line([...bound,bound[0]],gold,1.8,[5,6])
    line([[0,-157],[0,75]],fog,1,[5,6])
    poly([[0,-26],[44,-29],[69,-18],[114,-14],[120,-27],[163,-28],[191,-10],[223,-8],[227,12],[180,10],[154,-5],[128,-5],[112,8],[63,5],[47,14],[0,23]],metal(130),ink,1.4)
    for(const [x,y] of [[49,-5],[155,-14],[218,0]])pin(x,y,15)
    box(center-ring,-outerDepth,2*ring,outerDepth*2,'#585654',ink,1.4,7)
    box(center-bore,-outerDepth,2*bore,outerDepth*2,'#252b35',ink,1.4)
    box(center-rotor,-half,rotor*2,2*half,null,fog,1)
    for(const x of [center-ring+8,center+bore+6])box(x,-outerDepth,17,60,metal(20),ink,.9,2)
    poly([[455,0],[543,-34],[673,-34],[648,-17],[547,-5],[465,14]],'#1265ff',ink,1.3)
    poly([[434,8],[506,-31],[636,-24],[tip,2],[703,14],[582,23],[469,26]],metal(680),ink,1.1)
    line([[476,12],[575,-9],[641,-5],[703,14]],'#615f60',1)
    poly([[412,-8],[467,-32],[557,-28],[583,-12],[500,14],[423,16]],metal(546),ink,1.3)
    pin(450,-4,18)
    line([[center-ring,wingRear],[tip,wingRear]],gold,1.2,[6,5])
    for(const x of [amt,fire])dashedCircle(x,rear,rotor,'#557382',1.3,[5,5])
    at(fire,fore,1,0,()=>{guns(true);fan()})
  })
  label('枪与肘部活动区',X(127),Y(-98),24,gold,'center')
  label('R5',X(103),Y(38),22,fog)
  mono('R1',X(center),Y(-62),25,ice,'center')
  label('朝前',X(480),Y(-144),23,fog)
  run([[X(461),Y(-100)],[X(461),Y(-164)]],fog,2)
  mono('X = '+fire,X(fire+78),Y(fore+31),19,aqua)
  tag('下翼尖',X(tip-75),Y(-79),fog)
  line([[X(tip-77),Y(-62)],[X(tip),Y(-49)],[X(tip),Y(-4)]],fog,1.5)
  run([[X(center),yy],[X(center),rearY],[X(amt),rearY]],aqua,4)
  run([[X(amt),rearY],[X(fire),rearY],[X(fire),Y(fore+74)]],aqua,4)
  line([[X(fire),Y(fore+73)],[X(fire),Y(fore)]],aqua,1.2,[4,6])
  arrow(X(center),Y(81),Math.PI/2,aqua,17)
  arrow(X(645),rearY,0,aqua,19)
  run([[X(fire+21),Y(fore+93)],[X(fire+21),rearY+21],[X(center)+23,rearY+21],[X(center)+23,Y(10)]],gold,2.6,[10,9])
  arrow(X(658),rearY+21,Math.PI,gold,18)
  mono('130',X(center-18),Y(80),23,aqua,'right')
  label('外移 120',X(380),Y(109),22,aqua,'center')
  label('转平',X(amt)+13,rearY-38,22,aqua)
  label('返航',X(fire+35),Y(95),22,gold)
  label('开火',X(fire+81),Y(fore),22,ice)
  label('X 自脊线向右量起',X(11),rearY-11,23,fog)
  label('右环心 X = 320',X(11),rearY+28,23,fog)
  label('中心越翼尖 '+(fire-tip).toFixed(1),X(639),rearY-38,22,aqua,'center')
  const points=[
    ['随行收炮','本体先撤，炮体停火，沿本侧追随移动中的环座。','急转或投弹时，先在翼外等待。'],
    ['先对轴，再入环','回到翼后，筒体转正。对齐定位键与环轴，','沿轴送回，三爪同步锁定。'],
    ['转动空间','筒体转动半径约 '+sweep.toFixed(1)+'，翼后缘暂按 40。','轴向余量约 130 - 40 - '+sweep.toFixed(1)+' = '+gap+'。']
  ]
  points.forEach(([name,a,b],i)=>{
    const y=1051+163*i
    label(name,1587,y,28,ice,'left',true)
    label(a,1587,y+47,24,fog)
    label(b,1587,y+87,24,fog)
    if(i<2)div(1586,y+124,721,0)
  })
  foot('青线表示部署，橙色虚线表示返航。两线错开方便读图，出入环共用一根轴线。枪肘范围为示意，急转净空待试装。')
}
travel()
await save('Travel')
