// Original kinematic drawings for the 01D, 01E and 01F reviews. No bitmaps, game
// assets, character animation data or in-game timing enter this diagram.
import {createCanvas,GlobalFonts} from '@napi-rs/canvas'
import {once} from 'node:events'
import {spawn} from 'node:child_process'
import {mkdir,writeFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
GlobalFonts.registerFromPath('/System/Library/Fonts/Hiragino Sans GB.ttc','Han')
GlobalFonts.registerFromPath('/System/Library/Fonts/Menlo.ttc','Mono')
const doc=new URL('../../../../docs/units/sc2_reaper/',import.meta.url)
const output=new URL('../../../../output/Reaper-01/',import.meta.url)
await mkdir(output,{recursive:true})
const iron=process.argv.includes('--01f')
const fourWing=iron||process.argv.includes('--01e')
const revision=iron?'01F':fourWing?'01E':'01D'
const red=iron&&process.argv.includes('--red')
const filename='Reaper-'+revision+'-Cycle'+(red?'-Red':'')
// 01F replaces the 01E yellow areas only. Both rows use the same
// short-vane and rotor enamel. All housings stay grey, even in flight.
const finish=iron?{
  shell:['#655f59','#968e83','#b1aba1','#dad9d2'],
  inset:['#938b81','#544f4c'], edge:'#ccccc6', seam:'#32302d',
  ring:['#c7c5bd','#837d75','#403e3d']
}:null
const enamel=red?{
  vane:['#b12717','#ff3419','#ff7d5a'], edge:'#ffb592', seam:'#580e07',
  rotor:['#9e1809','#ef3017','#ff4d2e','#ff9679']
}:{
  vane:['#073ab0','#1265ff','#61a1ff'], edge:'#9fccff', seam:'#061e53',
  rotor:['#123fbb','#1265ff','#3b8afa','#8bc4ff']
}
const TAU=Math.PI*2,{sin,cos}=Math
const dark='#071321',night='#101f30',line='#304358',white='#ecf5f9',grey='#91aec4',gold='#ffb751',cyan='#56ead5'
const W=1600,H=960,secs=12,fps=30
const film=createCanvas(W,H),sheet=createCanvas(2200,2260)
let g=film.getContext('2d')
function at(x,y,r,sx,sy,draw){
  g.save();g.translate(x,y);g.rotate(r);g.scale(sx,sy);draw();g.restore()
}
function gradient(x1,y1,x2,y2,...colors){
  const grad=g.createLinearGradient(x1,y1,x2,y2)
  colors.forEach((c,i)=>grad.addColorStop(i/(colors.length-1),c))
  return grad
}
function pen(color,width=1){g.lineWidth=width;g.strokeStyle=color;g.lineJoin='round';g.lineCap='round';g.stroke()}
function paint(color,border,width=1){
  if(color){g.fillStyle=color;g.fill()}
  if(border)pen(border,width)
}
function box(x,y,w,h,c,r=0,b=null,lw=1){
  g.beginPath();g.roundRect(x,y,w,h,r);paint(c,b,lw)
}
function dot(x,y,r,c,b=null,lw=1){
  g.beginPath();g.arc(x,y,r,0,TAU);paint(c,b,lw)
}
function points(v){
  g.beginPath();g.moveTo(...v[0])
  for(const p of v.slice(1))g.lineTo(...p)
}
function stroke(v,c,lw=1,d=[]){points(v);g.setLineDash(d);pen(c,lw);g.setLineDash([])}
function poly(v,c,b=null,lw=1){points(v);g.closePath();paint(c,b,lw)}
function text(t,x,y,size,c=white,bold=false,align='left',font='Han'){
  g.fillStyle=c;g.textAlign=align;g.textBaseline='middle'
  g.font=(bold?'700 ':'400 ')+size+'px '+font
  g.fillText(t,x,y)
}
function halo(x,y,r,c){
  const grad=g.createRadialGradient(x,y,0,x,y,r)
  grad.addColorStop(0,c+'aa');grad.addColorStop(.27,c+'4c');grad.addColorStop(1,c+'00')
  dot(x,y,r,grad)
}
function arc(r,a,b,c,w){g.beginPath();g.arc(0,0,r,a,b);pen(c,w)}
function metal(y,h){return iron?gradient(0,y,0,y+h,'#f3f1e8','#aaa79f','#817d79','#464647'):gradient(0,y,0,y+h,'#e1eced','#9eb0bd','#798f9f','#354a60')}
function brass(x,y,r){
  dot(x,y,r,'#263446','#bccbd0',1)
  dot(x,y,.74*r,gradient(x-r,y-r,x+r,y+r,'#795034','#ffda9c','#ae6631','#694529'),dark,1)
  dot(x,y,.26*r,'#283344')
}
function blade(x,y,l,rot,w){
  at(x,y,rot,1,1,()=>{
    poly([[0,-w*.45],[l*.72,-w*.48],[l-7,-w*.33],[l,0],[l-w*.69,w*.41],[53,w*.5],[0,w*.3]],metal(-w*.5,w),'#081522',3)
    poly([[18,-w*.25],[l*.71,-w*.32],[l*.83,0],[l*.68,w*.26],[25,w*.27]],'#425467','#182839',1.5)
    stroke([[30,-w*.29],[l*.7,-w*.34]],'#d7e2e8',1.8)
    poly([[l*.72,-w*.42],[l-11,-w*.29],[l-4,-1],[l-w*.72,w*.37],[l*.8,w*.34]],gradient(0,-26,0,18,'#4080ec','#194aa6','#143977'),'#5b93da',1)
    stroke([[l*.66,w*.31],[l*.72,w*.30]],gold,4)
    stroke([[l*.51,-w*.39],[l*.55,w*.38]],'#152533',1.5)
    brass(14,0,9)
  })
}
function yoke(side,unlock){
  at(0,0,0,side,1,()=>{
    // One continuous spar joins the spine to five fixed trailing plates.
    for(let i=4;i>=0;i--){
      const y=-52+29*i
      const start=188+Math.sqrt(121**2-(y/.90)**2)
      blade(start,y,325-12*i,-.069+.18*i,48)
    }
    poly([[0,-9],[78,-14],[100,-69],[118,-62],[92,-24],[83,48],[0,68]],metal(-71,122),dark,4)
    poly([[253,-92],[354,-91],[503,-135],[600,-198],[625,-219],[610,-161],[549,-114],[362,-54],[268,-47]],metal(-167,115),dark,4)
    poly([[513,-138],[620,-213],[599,-170],[564,-143]],'#2665c5','#9fbbe7',1.5)
    stroke([[543,-138],[567,-151]],gold,4)
    stroke([[344,-71],[493,-117],[521,-116]],'#42546a',4)
    for(const [x,y] of [[89,-28],[113,-51],[321,-76],[361,-74],[498,-128]])brass(x,y,7)
    at(196,0,0,1,.9,()=>ringSeat(unlock))
  })
}
function ringSeat(unlock){
  dot(0,0,122,null,dark,24)
  dot(0,0,119,null,metal(-125,257),16)
  dot(0,0,107,null,'#28394a',9)
  for(let i=0;i<16;i++){
    const a=TAU*i/16
    arc(120,a+.01,a+.337,iron?(i<8?'#877e75':'#ddd9cf'):(i<8?'#7890a5':'#d2dbda'),6)
    dot(120*cos(a),120*sin(a),2.6,'#172a3b')
  }
  for(let i=0;i<3;i++)at(0,0,Math.PI/2+i*TAU/3,1,1,()=>{
    box(94+unlock*17,-14,26,28,metal(-15,30),4,dark,2)
    box(94+unlock*17,-10,7,20,gold,1)
  })
  for(const a of [0,Math.PI])at(0,0,a,1,1,()=>{
    for(const y of [-15,0,15])box(97,y-5,10,10,'#ecaa54',1,'#332e26',1)
  })
  if(unlock>.8){
    g.setLineDash([5,10]);dot(0,0,85,null,'#91b0c54a',1.8);g.setLineDash([])
    stroke([[-8,0],[8,0]],grey,1.2);stroke([[0,-8],[0,8]],grey,1.2)
  }
}
function spine(){
  poly([[-63,-22],[-42,-61],[42,-61],[63,-22],[50,98],[36,147],[-36,147],[-50,98]],metal(-55,196),dark,4)
  box(-40,-36,80,148,iron?'#222225':'#122030',12,iron?'#aba79c':'#8197a8',4)
  for(let i=0;i<5;i++){
    box(-31,-29+i*26,62,21,iron?metal(-28+i*26,20):gradient(0,-28+i*26,0,-8+i*26,'#73869a','#31465d','#182a40'),4,dark,2)
    for(const side of [-1,1])dot(23*side,-18+i*26,2,'#b9ccdc')
  }
  box(-18,120,36,8,gold,2)
}
// 01E. Screen-space rear projection, facing away. Radius in the fan's
// own coordinates is 99, the fixed retaining ring is 119. Both groups
// hang from a central back brace; the ring transmits each feather load.
const upperHub={x:182,y:-78}, lowerHub={x:225,y:100}, hubScale=.54
function quill(x,y,tipX,tipY,width,flip=1){
  const l=Math.hypot(tipX-x,tipY-y)
  at(x,y,Math.atan2(tipY-y,tipX-x),l/230,width/56*flip,()=>{
    // Only the short secondary vanes inherit player color on 01F.
    for(const n of [0,1])at(65+n*46,6,-n*.04,1,1,()=>{
      poly([[0,4],[39,3],[79,47],[43,43]],gradient(0,1,72,46,...(iron?enamel.vane:['#bd6117','#f4a124','#ffda76'])),iron?enamel.seam:'#542e19',1.8)
      stroke([[44,42],[72,45]],iron?enamel.edge:'#fff0ad',1.7)
    })
    poly([[0,-16],[53,-29],[122,-29],[211,-10],[230,0],[213,12],[100,27],[40,26],[0,12]],
      iron?metal(-26,56):gradient(0,-26,0,30,'#748790','#36435a','#182439','#192941'),dark,3.5)
    poly([[20,-10],[48,-20],[113,-24],[210,-9],[218,-3],[167,4],[86,5],[60,15],[36,16]],
      gradient(24,-14,214,4,...(finish?.shell??['#152545','#244a8c','#1e54a7','#236bcd'])),finish?.edge??'#799ab9',1.5)
    poly([[21,6],[42,-4],[128,-6],[171,3],[198,5],[116,21],[70,21],[53,7]],
      gradient(68,-2,77,23,...(finish?.inset??['#29436c','#0f2146'])),finish?.seam??'#0c203b',1.6)
    stroke([[70,-25],[118,-27],[207,-8]],finish?.edge??'#abc6e9',2)
    stroke([[23,17],[63,21],[119,20]],finish?.edge??'#6783a2',1.5)
    stroke([[125,-18],[133,-8],[134,-3]],finish?.seam??'#102748',1.5)
    poly([[213,-9],[230,0],[213,12],[201,13]],metal(-10,25),dark,1.5)
    stroke([[202,-6],[196,3]],white,2.1)
    stroke([[39,4],[52,4],[72,14]],finish?.edge??'#6e8eb1',1.5)
    for(const u of [54,108,147])dot(u,-15+u/25,1.65,finish?.edge??'#95b8d5')
  })
}
function link(a,b,r){
  const d=Math.hypot(b[0]-a[0],b[1]-a[1])
  at(...a,Math.atan2(b[1]-a[1],b[0]-a[0]),1,1,()=>{
    box(0,-r,d,2*r,metal(-r,r*2),6,dark,3)
    box(d*.12,-r*.56,d*.76,r*1.12,iron?'#494848':'#2a3b53',3,dark,1)
    stroke([[d*.22,-r*.16],[d*.64,-r*.16]],iron?'#a49f95':'#778aa2',2)
    for(const u of [0,d])brass(u,0,r*1.26)
  })
}
function fourYoke(side,unlock){
  at(0,0,0,side,1,()=>{
    link([20,-30],[93,-76],18)
    link([86,-69],[111,-77],16)
    link([23,21],[120,23],18)
    link([116,23],[165,65],16)
    // The four upper and three lower panels form two distinct fans.
    quill(279,-170,341,-36,37,-1)
    quill(281,-174,500,-123,48,-1)
    quill(275,-175,522,-258,55)
    quill(271,-170,405,-341,64)
    quill(321,64,388,260,48)
    quill(320,61,502,239,56)
    quill(321,59,598,94,65)
    for(const [x,y] of [[275,-173],[320,61]]){
      poly([[x-39,y-12],[x-21,y-34],[x+13,y-37],[x+44,y-11],[x+36,y+21],[x+2,y+32],[x-34,y+15]],
        iron?metal(y-33,65):gradient(x-8,y-33,x+12,y+32,'#304b76','#142444','#0c1d31'),'#597392',2)
    }
    link([223,-131],[273,-174],17)
    link([286,70],[320,61],16)
    for(const [hub,open] of [[upperHub,0],[lowerHub,unlock]]){
      at(hub.x,hub.y,0,hubScale,hubScale*.9,()=>ringSeat(open))
    }
  })
}
function fourWingRotor(time,tilt){
  dot(0,0,99,gradient(-65,-88,92,80,...(finish?.ring??['#6d7f9e','#273955','#111d32'])),dark,3)
  dot(0,0,90,'#07101e','#5f6772',3)
  dot(0,0,85,iron?'#080b10':'#1b202b','#0b1118',3)
  for(let i=0;i<8;i++)at(0,0,TAU*i/8+time*2.12+tilt*1.6,1,1,()=>{
    g.beginPath();g.moveTo(15,-13)
    g.bezierCurveTo(33,-38,61,-39,78,-32)
    g.bezierCurveTo(82,-24,86,-4,84,8)
    g.bezierCurveTo(71,-3,45,-8,22,5)
    g.closePath()
    paint(gradient(16,3,75,-33,...(iron?enamel.rotor:['#8b4119','#d47a12','#ffbb20','#ffe277'])),iron?enamel.seam:'#412e20',1.7)
    g.beginPath();g.moveTo(23,-19);g.quadraticCurveTo(45,-40,76,-32);pen(iron?enamel.edge:'#fff0a1',1.6)
  })
  for(let i=0;i<12;i++)dot(94*cos(i*TAU/12),94*sin(i*TAU/12),2.5,'#b7854b',dark,.9)
  dot(0,0,29,iron?'#242324':'#111e31',iron?'#b9b4af':'#b9c6d5',2)
  brass(0,0,25);dot(0,0,14,iron?'#3a3633':'#27344a','#5f391b',3)
  poly([[-12,-100],[12,-100],[7,-90],[-7,-90]],white)
}
function fan(x,y,time,tilt,arms,extension,scale){
  // Orthographic projection of a circular turbine. It tips from a vertical
  // socket into a horizontal lifting position, keeping the blades intact.
  const pitch=tilt*Math.PI/2-.45
  const ratio=cos(pitch),thick=27*Math.abs(sin(pitch))
  at(x,y,0,scale,scale,()=>{
    if(tilt>.12){
      g.save();g.globalAlpha=tilt*.64
      const plume=gradient(0,20,0,171,'#67e3ffce','#3da9e540','#7ed8ff00')
      poly([[-57,18],[57,18],[81,165],[-81,165]],plume)
      for(let i=-3;i<=3;i++)stroke([[i*13,38],[i*17,140+9*sin(i+time*5)]],plume,3)
      g.restore()
    }
    for(let i=thick;i>0;i-=3)at(0,i,0,1,ratio,()=>dot(0,0,99,finish?.inset[1]??'#102643',finish?.seam??'#243b53',2))
    at(0,0,0,1,ratio,()=>{
      if(fourWing)fourWingRotor(time,tilt)
      else{
        dot(0,0,99,gradient(-60,-90,75,100,'#a8d5ff','#3877e0','#1849ba','#0b2658'),dark,3)
        dot(0,0,94,null,'#5a8de3',1)
        dot(0,0,80,'#0a121b','#ccd7df',2)
        const phases=time*2.6+tilt*1.8
        for(let i=0;i<16;i++)at(0,0,phases+TAU*i/16,1,1,()=>{
          poly([[15,-3],[75,-19],[78,4],[36,8],[15,4]],gradient(57,-15,61,6,'#94a7b3','#455565','#0c1421'),'#111f2d',1.8)
        })
        dot(0,0,27,'#abbacf',dark,3)
        dot(0,0,21,gradient(-17,-16,18,19,'#603720','#c4814b','#ffe6ad','#b96626','#422f22'),dark,1)
        for(let i=0;i<8;i++)dot(24*cos(TAU*i/8),24*sin(TAU*i/8),1.5,dark)
        for(const offset of [-10,2])poly([[offset,-84],[offset+7,-96],[offset+15,-96],[offset+8,-84]],white)
        for(let i=0;i<10;i++){
          const a=TAU*(i+.5)/10
          dot(87*cos(a),87*sin(a),2,'#d7e3ed')
        }
      }
    })
    box(-24,89*ratio-6,48,21,'#4c6172',4,dark,2)
    box(-16,89*ratio,32,5,gold,2)
    for(const side of [-1,1])at(0,0,0,side,1,()=>{
      if(arms>.001){
        g.save();g.globalAlpha=Math.min(1,arms*3)
        at(89-9*extension,8+thick*.4,0,1,1,()=>{
          const length=54*ratio+86*extension
          box(-15,0,30,length,iron?'#373839':'#172c43',4,'#0c1621',4)
          box(-10,1,20,length-6,finish?gradient(0,0,0,length,...finish.ring):metal(0,length),3)
          box(-6,8,12,length*.59,iron?'#414142':'#354659',2)
          box(-2,15,4,Math.max(1,33*extension),gold,1)
          box(-17,length-15,34,23,iron?'#aaa59e':'#8ea5b8',4,dark,2)
          box(-12,length-10,24,15,'#09121d',2)
        })
        g.restore()
      }
      at(94,0,-arms*.08,1,ratio+.27*tilt,()=>{
        for(const s of [-1,1])at(0,0,-s*arms*.68,1,s,()=>{
          poly([[-9,0],[-10,23],[-35,67],[-28,80],[-10,65],[10,39],[16,8],[14,0]],finish?gradient(0,0,0,77,...finish.ring):metal(0,77),dark,2)
          stroke([[4,20],[-16,60]],finish?.seam??'#364865',3)
          stroke([[1,32],[-6,46]],gold,3)
        })
        brass(6,0,12)
      })
    })
  })
}
const phases=fourWing?[
  [0,'松锁','右下环座解锁',iron?'三点锁扣松开，主羽与短副羽仍在翼梁上。':'三点锁扣松开，翼梁和深蓝主羽继续挂载。',1.23],
  [1.4,'脱舱','整台涡轮退出','右下扇盘沿轴线向后退出，再向右后方拉开。',2.86],
  [2.95,'翻平','扇面转向上方','脱离羽片扫掠范围，扇盘倾转，扇叶继续旋转。',3.76],
  [4.08,'展炮','双炮伸出','两侧护盖打开，炮管前伸，扇盘维持悬停。',5.67],
  [6.4,'收炮','停火并收拢护盖','先收回双炮，再闭合两侧护盖。',7.07],
  [7.65,'立扇','扇盘转回竖直','在右后方立起扇盘，定位标朝上。',8.79],
  [9,'对轴','对准右下环座','跟随右下环心，定位键对齐后沿轴线归位。',9.98],
  [10.65,'闭锁','三点闭锁','环座夹紧扇盘，四台涡轮重新就位。',11.72]
]:[
  [0,'松锁','三点解锁','长翼由银色外环承力，蓝色涡轮解除锁定。',1.25],
  [1.4,'脱舱','整盘退出','先沿轴线向背后退出，再向右后方拉开。',2.78],
  [2.95,'翻平','扇面朝上','离开翼梁范围后再倾转，扇叶继续旋转。',3.82],
  [4.08,'展炮','双炮展开','两侧弧形护盖外翻，炮口前伸，涡轮提供升力。',5.6],
  [6.4,'收炮','先收炮管','停止射击，两管缩回，弧形护盖合拢。',7.15],
  [7.65,'立扇','回到挂载姿态','在右后方把扇盘立起，双白斜纹转到上方。',8.92],
  [9,'对轴','追随右翼环座','对正本侧环心和定位键，最后一段只沿轴线送入。',9.96],
  [10.65,'闭锁','三点重新锁紧','卡爪闭合，扇盘重新固定，回收结束。',11.68]
]
function smooth(t,a,b){
  const x=Math.max(0,Math.min(1,(t-a)/(b-a)))
  return x*x*(3-2*x)
}
function motion(t){
  const S=(a,b)=>smooth(t,a,b),on=(a,b,c,d)=>S(a,b)-S(c,d)
  const latch=on(.5,1.38,10.68,11.35),out=on(1.42,2.28,9.97,10.64),free=on(2.25,3.39,8.7,10)
  const camera=on(.42,3.36,8.7,11.85)
  const scale=fourWing ? .86-camera*.115 : 1.05-camera*.2
  const tilt=on(2.97,4.05,7.68,8.86)
  const arms=on(4.08,4.7,6.88,7.56),extension=on(4.44,5.1,6.45,7.02)
  const body=on(4.8,6.6,10.1,11.76)
  const cx=792-175*camera+body*38*sin(t*2.1)
  const cy=401-38*camera+body*12*sin(t*3.2)
  const ax=cx+196*scale
  if(fourWing){
    const px=cx+lowerHub.x*scale,py=cy+lowerHub.y*scale+61
    const drift=on(2.22,2.93,9.04,9.99)
    // A short withdrawal along the projected dock normal precedes the
    // outboard arc. Pass behind the lower feather tips before pitching.
    const driftX=px+18*out,driftY=py+112*out
    const toward=smooth(drift,.02,.84),rise=smooth(drift,.75,1)
    const x=driftX*(1-toward)+toward*(1316+8*sin(t*2))
    const y=(driftY+37*sin(toward*Math.PI))*(1-rise)+rise*(489+8*cos(t*3))
    const idx=phases.findLastIndex(p=>p[0]<=t)
    return {t,idx,latch,out,free:drift,tilt,arms,extension,scale,cx,cy:cy+61,ax:px,ay:py,x,y,accent:t<6.4?gold:cyan}
  }
  const dockX=ax+80*out,dockY=cy+147*out
  const x=dockX*(1-free)+free*(1312+12*sin(2*t))
  const y=dockY*(1-free)+free*(510+14*cos(3*t))
  const idx=phases.findLastIndex(p=>p[0]<=t)
  return {t,idx,latch,out,free,tilt,arms,extension,scale,cx,cy,ax,x,y,accent:t<6.4?gold:cyan}
}
function target(x,y,r,c){
  at(x,y,0,1,1,()=>{
    for(let i=0;i<4;i++)arc(r,TAU*(i*.25+.06),TAU*(i*.25+.19),c,2.5)
    for(let i=0;i<4;i++)at(0,0,TAU*i/4,1,1,()=>stroke([[r-4,0],[r+5,0]],c,2))
  })
}
function arrow(a,b,c){
  const dx=b[0]-a[0],dy=b[1]-a[1],l=Math.hypot(dx,dy)
  if(l<30)return
  stroke([a,b],c,2.4,[7,6])
  at(b[0],b[1],Math.atan2(dy,dx),1,1,()=>poly([[2,0],[-13,6],[-9,0],[-13,-6]],c))
}
function drawFourPack(m){
  const {t,idx,latch,out,free,tilt,arms,extension,scale,cx,cy,ax,ay,x,y,accent}=m
  const size=scale*hubScale
  at(cx,cy,0,scale,scale,()=>{
    fourYoke(-1,0);fourYoke(1,latch)
    at(0,-32,0,.84,.89,spine)
  })
  for(const side of [-1,1]){
    fan(cx+side*upperHub.x*scale,cy+upperHub.y*scale,t,0,0,0,size)
  }
  fan(cx-lowerHub.x*scale,ay,t,0,0,0,size)
  if(latch>.1)target(ax,ay,135*size,accent)
  if(out>.05&&free<.82){
    for(const sign of [-1,1]){
      const a=[ax+sign*69*size,ay-sign*26*size]
      const b=[x+sign*69*size,y-sign*26*size]
      stroke([a,b],accent,2,[5,5])
      dot(...a,3,accent)
    }
  }
  if(idx===1||idx===6){
    let a=[ax-69,ay+42],b=[ax-56,ay+131]
    if(idx===6)[a,b]=[b,a]
    arrow(a,b,accent)
  }
  if(free>.9){
    stroke([[x-126,671],[x+126,671]],line,1.7)
    g.save();g.globalAlpha=Math.max(0,tilt*.43);at(x,671,0,1,.065,()=>halo(0,0,133,'#4ec9ee'));g.restore()
  }
  if(idx===2||idx===5){
    at(x,y,0,1,1,()=>{
      arc(138,3.35,4.83,accent,2.8)
      const a=idx===2?4.83:3.35
      at(138*cos(a),138*sin(a),a+(idx===2?1:-1)*Math.PI/2,1,1,()=>poly([[10,0],[-9,7],[-8,-7]],accent))
    })
  }
  fan(x,y,t,tilt,arms,extension,scale*hubScale+free*.55)
  if(idx===3||idx===4){
    for(const side of [-1,1]){
      let a=[x+side*148,y+9],b=[x+side*148,y+107]
      if(idx===4)[a,b]=[b,a]
      arrow(a,b,accent)
    }
  }
}
function drawPack(m){
  if(fourWing)return drawFourPack(m)
  const {t,idx,latch,out,free,tilt,arms,extension,scale,cx,cy,ax,x,y,accent}=m
  at(cx,cy,0,scale,scale,()=>{yoke(-1,0);yoke(1,latch);spine()})
  fan(cx-196*scale,cy,t,0,0,0,scale)
  // Projection of the current docking axis, tied to the live backpack.
  if(out>.08&&free<.76){
    for(const sign of [-1,1]){
      const shift=sign*73*scale
      const a=[ax+shift,cy-shift*.17],b=[x+shift,y-shift*.17]
      stroke([a,b],accent,1.8,[6,6])
      dot(...a,3.5,accent)
    }
  }
  if(latch>.2)target(ax,cy,97*scale,accent)
  if(idx===1||idx===6){
    let a=[ax-99*scale,cy+60],b=[ax-32*scale,cy+191]
    if(idx===6)[a,b]=[b,a]
    arrow(a,b,accent)
  }
  if(idx===2||idx===5){
    at(x,y,0,1,1,()=>{
      arc(149,3.32,4.74,accent,2.8)
      const a=idx===2?4.74:3.32
      at(149*cos(a),149*sin(a),a+(idx===2?1:-1)*Math.PI/2,1,1,()=>poly([[10,0],[-9,7],[-8,-7]],accent))
    })
  }
  if(free>.55){
    stroke([[x-125,678],[x+125,678]],line,1.5)
    g.save();g.globalAlpha=Math.max(0,tilt*.43);at(x,678,0,1,.065,()=>halo(0,0,133,'#4ec9ee'));g.restore()
  }
  fan(x,y,t,tilt,arms,extension,scale+out*.18)
  if(idx===3||idx===4){
    for(const side of [-1,1]){
      let a=[x+side*148,y+9],b=[x+side*148,y+107]
      if(idx===4)[a,b]=[b,a]
      arrow(a,b,accent)
    }
  }
}
// Diagrammatic section through the upper rim with a captive sliding dog.
// The amber contact plane must meet before the latch can close.
function section(m){
  const {out,latch,accent}=m,offset=out*157
  const y=-28-latch*19
  poly([[-195,-24],[-142,-24],[-127,-10],[-72,-10],[-72,14],[-125,14],[-147,32],[-195,32]],metal(-24,55),dark,2)
  box(-80,-12,9,28,gold,1)
  box(-68+offset,-15,93,35,iron?finish.inset[0]:fourWing?'#a78549':'#255eb6',4,iron?finish.edge:fourWing?'#e6b95e':'#76aeff',2)
  box(-67+offset,-13,7,31,'#c98231',1)
  box(-34+offset,-15,13,12,dark,1)
  box(-175,y,147,16,metal(y,16),3,'#132134',1)
  box(-34,y,12,24,accent,2)
  stroke([[-114,40],[193,40]],'#4e6e89',1.2,[6,6])
  if(offset>34){
    let a=[-55,3],b=[-80+offset,3]
    if(m.t>6.4)[a,b]=[b,a]
    arrow(a,b,accent)
  }
}
function backdrop(x,y,w,h){
  box(x,y,w,h,gradient(x,y,x+w,y+h,'#162c40','#102031','#0b1929'),10,line)
  for(let i=32;i<w;i+=32)stroke([[x+i,y+5],[x+i,y+h-5]],'#a8dcff0a')
  for(let i=32;i<h;i+=32)stroke([[x+5,y+i],[x+w-5,y+i]],'#a8dcff0a')
}
function filmFrame(t){
  const m=motion(t),{idx,accent}=m,phase=phases[idx]
  box(0,0,W,H,dark)
  box(54,47,9,45,accent)
  text('猎鹰翼   /   涡轮浮游炮',86,66,40,white,true)
  text(fourWing?'死神   '+revision+'     ·     右下翼动作示意':'死神   01D     ·     右翼动作示意',1544,66,25,grey,false,'right')
  backdrop(50,124,1500,592)
  text(iron?'后视投影    /    '+(red?'红队':'蓝队')+'涡轮识别色':fourWing?'后视投影    /    其余三台挂载':'后视投影    /    左侧保持挂载',79,161,21,grey)
  text(idx<4?'分离     DEPLOY':'回收     RECOVER',1520,161,23,accent,true,'right')
  drawPack(m)
  text(String(idx+1).padStart(2,'0'),58,775,42,accent,true,'left','Mono')
  text(phase[2],142,775,37,white,true)
  text(phase[3],59,833,25,'#b2c6d9')
  text('锁扣剖面',933,784,22,grey)
  text(m.latch<.05?'锁定':m.out>.05?'离座':'解锁',933,823,23,accent,true)
  at(1303,808,0,1.08,1.08,()=>section(m))
  const step=187
  phases.forEach(([atTime,tag],i)=>{
    const x=54+step*i,col=i<4?gold:cyan
    box(x,886,step-8,4,line,2)
    const k=Math.min(1,Math.max(0,(t-atTime)/((phases[i+1]?.[0]??secs)-atTime)))
    if(k>0)box(x,886,k*(step-8),4,col,2)
    text(tag,x,921,22,idx===i?col:grey,idx===i)
  })
}
function board(){
  g=sheet.getContext('2d')
  box(0,0,sheet.width,sheet.height,dark)
  text('死神    /    猎鹰翼    '+revision,54,62,43,white,true)
  text(fourWing?'右下涡轮的分离与回收     ·     顺序示意，非实机帧':'右翼涡轮的分离与回收     ·     顺序示意，非实机帧',2146,62,27,grey,false,'right')
  for(const [i,phase] of phases.entries()){
    const m=motion(phase[4]),col=m.accent
    const x=52+1060*(i%2),y=120+518*Math.floor(i/2)
    backdrop(x,y,1036,498)
    text('0'+(i+1),x+22,y+32,25,col,true,'left','Mono')
    text(phase[2],x+82,y+32,27,white,true)
    text(i<4?'分离':'回收',x+1011,y+32,22,col,true,'right')
    at(x+29,y-31,0,.61,.61,()=>drawPack(m))
    stroke([[x+22,y+405],[x+1014,y+405]],line,1.6)
    text(phase[3],x+22,y+450,23,'#bfd3e3')
    at(x+859,y+454,0,.74,.66,()=>section(m))
  }
  text(iron?'主羽、环壳与炮管保留金属色。短副羽和扇叶共用'+(red?'红':'蓝')+'队漆。每格右下角为锁扣剖面。':fourWing?'后视投影。其余三台保持挂载。每格右下角为锁扣剖面。':'左翼保持挂载。右下角为锁扣剖面，银色环座固定，蓝色涡轮离舱。',56,2218,22,grey)
  text(fourWing?'涡轮靠近时放大展示    /    时长与比例仅供设计讨论':'两侧分道返回    /    锁定后恢复越崖为候选规则',2145,2218,22,grey,false,'right')
}
if(process.argv.includes('--board')){
  board()
  await writeFile(new URL(filename+'.png',doc),sheet.toBuffer('image/png'))
}else{
  const path=fileURLToPath(new URL(filename+'.mp4',output))
  const child=spawn('ffmpeg',['-hide_banner','-loglevel','error','-y','-f','rawvideo','-pixel_format','rgba',
    '-video_size',W+'x'+H,'-framerate',String(fps),'-i','pipe:0','-c:v','libx264','-crf','16','-pix_fmt','yuv420p',
    '-movflags','+faststart',path],{stdio:['pipe','inherit','inherit']})
  const done=once(child,'close')
  for(let i=0;i<secs*fps;i++){
    filmFrame(i/fps)
    if(!child.stdin.write(film.data()))await once(child.stdin,'drain')
  }
  child.stdin.end()
  const [code]=await done
  if(code!==0)throw Error('ffmpeg export failed '+code)
  console.log(path)
}
