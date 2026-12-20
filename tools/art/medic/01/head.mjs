// 01C. The origin is the neck pivot. All sections below are in local mm,
// +Y up, +Z forward. Keep the face and visor as separate curved surfaces.
import * as T from 'three'
import {mesh,rod,pipe,surface} from '../../firebat/07/model/geo.mjs'

const {abs,sin,cos,exp,sqrt,PI,pow,max}=Math
const {lerp,smoothstep}=T.MathUtils
const mm=p=>p.map(v=>v*.001)
const sq=x=>x*x
const bell=(x,w)=>exp(-sq(x/w))
const signs=[-1,1]

function skin(parent,material,name,n,k,point,closed=false){
  const g=surface(n,k,(u,v,i,j)=>mm(point(u,v,i,j)),false,closed)
  return mesh(parent,g,material,name)
}

function cable(parent,material,pts,r,steps=10,sides=5){
  return pipe(parent,material,pts.map(mm),r*.001,steps,sides)
}

// One jaw-to-temple mesh. The longitudinal sections define the jaw,
// chin, cheekbone and forehead, with the features wrapping around them.
// y, half-width, depth on the centreline, depth at the ramus.
const sections=[
  [26,9,145,121],[30,35,160,99],[39,57,175,74],[51,75,181,47],
  [63,88,180,30],[72,95,178,22],[81,100,182,18],[90,104,185,13],
  [101,109,184,8],[114,113,181,4],[124,116,179,2],[131,118,177,1],
  [137,120,176,0],[144,122,175,-1],[151,124,174,-2],[164,125,174,-3],
  [177,126,175,-3],[191,127,175,-3],[205,128,176,-3],[218,129,179,-3],
  [231,130,183,-4],[245,131,184,-5],[267,134,181,-6],
  [291,135,172,-7],[324,126,137,-10],[353,91,91,-13],[368,9,0,-12]
]

function rowAt(y){
  const i=sections.findIndex(r=>r[0]>=y)
  if(i<=0)return sections[0]
  const a=sections[i-1],b=sections[i]
  return a.map((v,k)=>lerp(v,b[k],(y-a[0])/(b[0]-a[0])))
}

function relief(x,y){
  const a=abs(x)
  const ridge=bell(x,15+bell(y-146,19)*4)
  const nose=ridge*(25*bell(y-164,42)+22*bell(y-145,13)-4*bell(y-122,6))
    +15*bell(a-19,9)*bell(y-136,9)
  const cheeks=11*bell(a-76,36)*bell(y-156,34)
    -8*bell(a-54,31)*bell(y-197,19)+4*bell(a-51,30)*bell(y-223,12)
  const jaw=6*bell(x,32)*bell(y-55,18)
    -3*bell(a-45,10)*bell(y-92,13)+2*bell(a-7,4)*bell(y-116,10)
  return nose+cheeks+jaw
}
function faceZ(x,y,row=rowAt(y)){
  const [,w,front,side]=row
  return side+(front-side)*pow(max(0,1-sq(x/w)),.34)+relief(x,y)
}

// Features sit on the same anatomical surface as the underlying cheeks.
// Horizontal coordinate is normalised on each feature, bottom edge first.
function feature(parent,material,name,n,x0,x1,span,depth,rows=2){
  skin(parent,material,name,n,rows,(u,v)=>{
    const x=lerp(x0,x1,u),t=2*u-1
    const [low,high]=span(t,x),y=lerp(low,high,v)
    return [x,y,faceZ(x,y)+depth(t,v,x)]
  })
}
function buildFace(parent,m){
  // Concentrate samples around the bridge of the nose rather than behind
  // the helmet. The cheek profile has a vertical tangent at the temples.
  skin(parent,m.skin,'Face',48,sections.length-1,(u,v,i,j)=>{
    const a=2*u-1
    const theta=PI*(a*.45+.55*a*a*a)
    const row=sections[j],[y,w,,side]=row
    const x=sin(theta)*w,c=cos(theta)
    return [x,y,c>0?faceZ(x,y,row):side+c*(w+4)]
  },true)
  // Two tapered surfaces form the lips, a single narrow seam gives the
  // mouth a neutral expression without darkening the entire lower face.
  const seam=t=>91+2.3*sq(t)+.9*bell(t,.28)
  feature(parent,m.lips,'Upper lip',18,-43,43,t=>{
    const y=seam(t)
    return [y,y+(1-sq(t))*(8.7+3*bell(abs(t)-.32,.2))]
  },(t,v)=>.8+(1-sq(t))*(4+5*sin(v*PI)-3*v),3)
  feature(parent,m.lips,'Lower lip',18,-43,43,t=>{
    const y=seam(t)
    return [y-(1-sq(t))*12.4,y]
  },(t,v)=>.8+(1-sq(t))*(4*v+5*sin(v*PI)),3)
  feature(parent,m.shadowSkin,'Lip seam',18,-43,43,t=>{
    const y=seam(t),w=(1-sq(t))*1.2
    return [y-w,y+w]
  },t=>1.3+6*(1-sq(t)),1)
  for(const s of signs){
    feature(parent,m.shadowSkin,'Nostril',8,15*s-6,15*s+6,
      t=>[130+s*t*2-1.6*(1-t*t),130+s*t*2+2.1*(1-t*t)],()=>1.3,1)
    const lid=(t)=>199+3*s*t
    feature(parent,m.pale,'Eye',14,s*53-28,s*53+28,
      t=>[lid(t)-7.5*(1-t*t),lid(t)+10*(1-t*t)],
      (t,v)=>1.6+5.5*(1-t*t)*sin(PI*v),3)
    feature(parent,m.iris,'Iris',10,s*52-9,s*52+9,
      t=>[201-9*sqrt(1-t*t),201+8*sqrt(1-t*t)],
      (t,v)=>7.4+1.4*sin(PI*v),2)
    feature(parent,m.recess,'Pupil',6,s*52-5,s*52+5,
      t=>[201-5*sqrt(1-t*t),201+5*sqrt(1-t*t)],()=>9.3,1)
    feature(parent,m.hair,'Lid',16,s*53-29,s*53+29,t=>{
      const y=lid(t)+9.3*(1-t*t)
      return [y-1.6,y+2.9]
    },()=>4.2,1)
    feature(parent,m.hair,'Brow',14,s*56-37,s*56+37,t=>{
      const y=222+7*sin(PI*(.41+.52*t*s))
      return [y,y+9*(1-.54*sq(t)-.32*t*s)]
    },()=>2.5,1)
  }
}

// A bias-cut fringe tucks underneath the brow. The tapered sections
// follow the skull rather than lying on the plane of the glasses.
function hair(parent,m){
  skin(parent,m.hair,'Hair at nape',24,5,(u,v)=>{
    const t=PI*(.27+1.46*u),wave=cos(13*t+1.7*v)
    const r=149+5*wave-17*sq(2*v-1)
    return [sin(t)*r,59+v*207+7*wave+47*max(0,cos(t)),r*cos(t)-22]
  })
  // Overlapping swept sheets with shallow ridges at the part.
  function lock(a,b,c,w,h,material){
    skin(parent,material,'Swept hair',5,8,(u,t)=>{
      const x=sq(1-t)*a[0]+2*(1-t)*t*b[0]+sq(t)*c[0]
      const y=sq(1-t)*a[1]+2*(1-t)*t*b[1]+sq(t)*c[1]
      const dx=lerp(b[0]-a[0],c[0]-b[0],t)
      const dy=lerp(b[1]-a[1],c[1]-b[1],t)
      const d=w*(1-t*t)*(1-2*u)/Math.hypot(dx,dy)
      const xx=x-dy*d,yy=y+dx*d
      const z=faceZ(xx,yy)+h*(1-t*.68)+7*sin(PI*u)*(1-t*t)
      return [xx,yy,z]
    })
  }
  lock([50,314],[-25,262],[-114,263],32,7,m.hair)
  lock([38,314],[-38,311],[-103,220],30,8,m.hair)
  lock([41,309],[4,241],[-92,248],20,10,m.hair)
  lock([40,300],[-10,253],[-81,255],9,14,m.hairLight)
  lock([47,304],[20,248],[-22,241],11,11,m.hair)
  lock([53,311],[104,294],[118,182],26,8,m.hair)
  lock([49,303],[90,256],[111,246],12,12,m.hairLight)
  for(const s of signs){
    cable(parent,m.hair,[[s*105,267,116],[s*125,250,88],[s*134,189,71],[s*119,140,59]],15,8,6)
    cable(parent,m.hairLight,[[s*115,239,110],[s*130,195,87],[s*116,159,74],[s*114,130,62]],6,7,5)
    cable(parent,m.hair,[[s*102,100,-96],[s*82,79,-144],[s*30,82,-161],[s*10,69,-147]],26,7,6)
  }
}

// The shell returns down over the occiput and opens above both temples.
// A raised frontal bridge sits above a recessed graphite gasket.
function crown(theta,t,lift=0){
  const e=t*PI/2
  const brow=96+198*smoothstep(cos(theta),-.38,.94)
  const r=pow(max(.001,cos(e)),.88)
  return [(187*r+lift*cos(e))*sin(theta),
    lerp(brow,427,pow(sin(e),1.03))+lift*sin(e),
    (210*r+lift*cos(e))*cos(theta)-2]
}
function helmet(parent,m){
  const angle=u=>(u-.5)*PI*2
  skin(parent,m.black,'Inner rim',36,3,(u,v,i,j)=>{
    const t=angle(u),gap=[-39,-9,2,2][j]
    const [x,y,z]=crown(t,0,gap)
    return [x,y+[-9,-19,-14,2][j],z]
  },true)
  skin(parent,m.ivory,'Ceramic helmet',36,9,(u,v)=>crown(angle(u),v),true)
  skin(parent,m.dark,'Brow separator',18,5,(u,v)=>crown((u-.5)*1.19,.56*v,3))
  skin(parent,m.pale,'Brow plate',18,6,(u,v)=>crown((u-.5)*1.13,.54*v,6))
  // Conformal enamel cross, with the top stroke visible from an RTS camera.
  const mark=(s0,s1,t0,t1)=>skin(parent,m.teal,'Medical insignia',8,2,
    (u,v)=>crown(lerp(s0,s1,u),lerp(t0,t1,v),8))
  mark(-.25,.25,.212,.357)
  mark(-.086,.086,.069,.212)
  mark(-.086,.086,.357,.49)
  for(const s of signs){
    const theta=u=>s*lerp(.607,1.47,s>0?u:1-u)
    skin(parent,m.tile,'Temple gasket',8,4,(u,v)=>crown(theta(u),.105+.50*v,2))
    skin(parent,m.ivory,'Temple guard',8,4,(u,v)=>crown(theta(.03+.94*u),.138+.445*v,6))
    skin(parent,m.teal,'Service stripe',6,2,(u,v)=>crown(theta(.18+.36*u),.237+.17*v,9))
    cable(parent,m.dark,[.11,.37,.63,.85,1].map(t=>crown(s*.61,t,3.6)),3,9,4)
    cable(parent,m.steel,[[s*139,162,4],[s*164,253,12],[s*158,306,20],[s*116,363,24]],20,8,6)
  }
  // Segmented lower rear shell.
  for(let i=0;i<3;i++){
    const step=1.47/3
    skin(parent,m.tile,'Neck seal',7,2,(u,v)=>crown(PI-.735+step*(i+u),.025+.27*v,3))
    skin(parent,m.ivory,'Neck plate',7,2,(u,v)=>crown(PI-.735+step*(i+.025+.95*u),.038+.20*v,8))
  }
}

function goggles(parent,m){
  function lens(u,v){
    const t=(2*u-1)*1.46
    const x=163*sin(t)
    const bottom=173-36*bell(abs(x)-68,46)+12*bell(x,19)
    const top=244-26*sq(sin(t))+4*cos(3*t)
    return [x,lerp(bottom,top,v),64+cos(t)*(173+3*sin(PI*v))]
  }
  skin(parent,m.visor,'Aqua shield',28,4,lens)
  const seam=(v,dy,dz)=>Array.from({length:19},(_,i)=>{
    const [x,y,z]=lens(i/18,v)
    return [x,y+dy,z+dz]
  })
  cable(parent,m.black,seam(1,1,-4),6,20,5)
  cable(parent,m.aqua,seam(1,1,1),3.3,20,5)
  cable(parent,m.teal,seam(0,0,-1),2.2,20,4)
  for(const s of signs){
    cable(parent,m.dark,[[s*167,215,30],[s*164,211,57],[s*160,207,91]],12,4,5)
  }
}

function communications(parent,m){
  // Nested headset cups sandwich the rolled brow rim at the side joint.
  for(const s of signs){
    const disc=(material,x,end,r1,r2=r1,n=14)=>{
      rod(parent,material,mm([s*x,177,8]),mm([s*end,177,8]),r1*.001,n,r2*.001)
    }
    disc(m.black,132,178,77,83)
    disc(m.cast,172,195,85,84)
    disc(m.ivory,193,212,84,71)
    disc(m.tile,211,226,64,59)
    disc(m.black,222,231,51,46)
    disc(m.steel,230,237,43,38)
    disc(m.aqua,236,239,23,19,12)
    cable(parent,m.dark,[[s*174,157,23],[s*154,100,59],[s*115,59,99],
      [s*75,37,143],[s*36,32,177],[0,32,182]],11,10,6)
    cable(parent,m.steel,[[s*171,157,29],[s*150,102,67],[s*114,62,110],
      [s*73,41,151]],6,7,5)
  }
  const pivot=[-180,135,55]
  rod(parent,m.dark,mm(pivot),mm([-180,135,94]),.022,10,.019)
  rod(parent,m.badge,mm([-180,135,85]),mm([-180,135,97]),.015,10,.014)
  cable(parent,m.tile,[[-180,135,94],[-162,104,130],[-116,80,176],[-54,78,203]],6.2,9,6)
  rod(parent,m.dark,mm([-72,78,197]),mm([-33,78,211]),.014,9,.013)
  rod(parent,m.steel,mm([-42,78,207]),mm([-34,78,211]),.015,9,.014)
  rod(parent,m.aqua,mm([-34,78,211]),mm([-32,78,212]),.009,9)
}

export function buildHead(parent,m){
  buildFace(parent,m)
  hair(parent,m)
  helmet(parent,m)
  goggles(parent,m)
  communications(parent,m)
}
