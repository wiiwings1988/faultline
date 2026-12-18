import {MeshStandardMaterial} from 'three'
import {mesh, surface, rod, box} from '../../../firebat/07/model/geo.mjs'

// Local millimetres. The bridge, alae, lips and chin are on one continuous
// skin. Both LODs sample the same anatomical landmarks through the eye line.
const lateral=[0,.106,.22,.395,.6,.794,.939,1]
const sections=[
  // y  half-width / nose /    cheek        / temple /
  [-148, 46,    90, 89, 88, 83, 74, 60, 43,  1],
  [-134, 66,   122,122,120,112,101, 83, 58, 10],
  [-113, 81,   140,141,138,127,114, 95, 68, 14],
  [ -98, 87,   138,138,136,129,116, 96, 70, 16],
  [ -86, 89,   128,130,130,125,114, 93, 67, 18],
  [ -75, 91,   142,141,136,125,110, 90, 65, 19],
  [ -66, 92,   139,140,135,126,111, 90, 65, 20],
  [ -59, 93,   145,145,140,127,111, 90, 66, 21],
  [ -43, 96,   137,139,134,124,114, 93, 69, 22],
  [ -36, 98,   151,143,144,123,116, 96, 70, 22],
  [ -29,101,   168,158,151,125,119,102, 75, 24],
  [ -20,103,   174,167,143,125,123,106, 79, 25],
  [  -6,105,   163,153,129,124,119,103, 79, 26],
  [   3,105,   156,147,125,117,113, 98, 74, 25],
  [  12,105,   149,140,120,114,110, 96, 71, 23],
  [  19,106,   146,139,128,121,116, 97, 70, 24],
  [  30,107,   145,147,145,139,130,109, 74, 24],
  [  44,108,   141,141,139,136,127,109, 74, 22],
  [  63,108,   137,137,136,131,121,105, 72, 18],
  [  91,104,   130,129,127,121,112, 98, 66, 12],
  [ 116, 97,   111,111,110,107, 99, 85, 58, 10],
  [ 137, 81,    82, 82, 79, 77, 69, 57, 37,  5]
]
const {sin,cos,PI,abs,floor,min,max,exp}=Math
const mix=(a,b,t)=>a+(b-a)*t
const bell=(x,s)=>exp(-(x*x)/(s*s))

function spline(knots,x){
  const end=knots.length-1
  const i=max(0,min(end-1,floor(x))), t=x-i
  const a=knots[max(0,i-1)], b=knots[i], c=knots[i+1], d=knots[min(end,i+2)]
  return b+.5*t*((c-a)+t*((2*a-5*b+4*c-d)+t*(3*(b-c)+d-a)))
}

// Localised folds follow the direction of the facial muscles. Keep the
// centre of the mouth slightly higher and lock both corners under tension.
function relief(x,y) {
  const a=abs(x)
  const fold=bell(a-28+.54*(y+31),4)*bell(y+49,25)
  const brow=bell(a-9-.16*(y-35),3.3)*bell(y-39,17)
  const bags=bell(y+3-.11*(a-43),2.7)*bell(a-46,21)
  const forehead=bell(y-56-.0025*x*x,3)*bell(a-24,34)
  return -3*fold-2.7*brow-2*bags-1.8*bell(x,4)*bell(y+51,7)
    +2*bell(a-46,18)*bell(y-33-.15*(a-36),7)-1.6*forehead
    -2.3*bell(a-38,7)*bell(y+68,6)+.85*sin(.052*x+.023*y)
}

function span(knots,x){
  let i=0
  while(i<knots.length-2&&x>knots[i+1])i++
  return i+max(0,min(1,(x-knots[i])/(knots[i+1]-knots[i])))
}
const levels=sections.map(r=>r[0])
const columns=sections[0].map((_,i)=>sections.map(row=>row[i]))
function atHeight(y){
  const row=span(levels,y)
  return columns.map(c=>spline(c,row))
}
function cheek(x,y){
  const [,w,...curve]=atHeight(y)
  return spline(curve,span(lateral,abs(x)/w))+relief(x,y)
}
const finish=(name,color,roughness=.78)=>new MeshStandardMaterial({
  name:'Pilot'+name,color,roughness,metalness:0,vertexColors:true
})

function head(p,high){
  const skin=finish('Skin',0xd7a17e,.65)
  const dark=finish('Crease',0x352322),lip=finish('Lip',0xb77460)
  const brow=finish('Brow',0x3e2a23)
  const lashes=finish('Lashes',0x392424),white=finish('Sclera',0xae9d8a,.43)
  const iris=finish('Iris',0x273332,.32)
  const rows=levels.length-1,half=lateral.length-1
  mesh(p,surface(half*(high?8:2),rows*(high?3:1),(u,v)=>{
    const y=mixFloor(levels,v*rows),[,w,...curve]=atHeight(y)
    const t=(2*u-1)*half, x=Math.sign(t)*w*mixFloor(lateral,abs(t))
    return [x,y,spline(curve,abs(t))+relief(x,y)]
  }),skin)

  // The whole eye aperture stays above local Y=0 so the existing portrait
  // blink control closes both lids towards the same 10 mm sight line.
  const strip=(mat,side,n,point,rows=2)=>{
    mesh(p,surface(high?n*3:n,high?rows:1,(u,v)=>{
      const t=side>0?u:1-u
      const [a,y,w,z,rise=0]=point(t,sin(t*PI))
      const x=side*a,h=y+(v*2-1)*w
      return [x,h,cheek(x,h)+z+rise*sin(PI*v)]
    }),mat)
  }
  for(const s of [-1,1]){
    strip(dark,s,3,(t,b)=>[9+14*t,-34+2*t,.25+2.2*b,high?1.8:4])
    strip(brow,s,6,(t,b)=>[10+69*t,24+11*t+4*b-8*t**5+.7*s,1+4.5*b+2.5*(1-t),3.1,1.7])
    const eye=(t,b)=>[22+39*t,8.1+3*t+.25*s,.45+5.3*b,.9+3.8*b]
    strip(lashes,s,6,(t,b)=>{
      const [x,y,w,z]=eye(t,b)
      return [x,y+.62,w+.38+1.05*b,z+1,.85]
    })
    strip(white,s,6,(t,b)=>{
      const [x,y,w,z]=eye(t,b)
      return [x,y,w,z+2,1.3]
    })
    strip(iris,s,4,(t,b)=>{
      const [x,y,w,z]=eye((12+14*t)/39,cos((t-.5)*PI*.718))
      return [x,y+.45,w,z+4.65,1]
    })
    if(high){
      strip(iris,s,3,t=>[37+7*t,10,2+2.4*sin(t*PI),11])
      strip(white,s,3,t=>[40-2*s+2.5*t,11.2,.4+.89*sin(t*PI),12.5])
      strip(skin,s,7,(t,b)=>[21+43*t,7.7+4*t+8*b,.25+1.9*b,1.65+1.4*b,1.08])
      strip(skin,s,7,(t,b)=>[21+43*t,7+3*t-6.1*b,.16+1.8*b,1.3+2*b,1.2])
      strip(brow,s,5,(t,b)=>[14+57*t,27+11*t+4*b-8*t**5,.22+b*.57,4])
    }
  }
  strip(lip,1,10,(t,b)=>[-38+76*t,-71+1.4*b+.7*sin(2*PI*t),.25+4.6*b,2.4,1.4])
  strip(dark,1,10,(t,b)=>[-41+82*t,-69+3.5*b+.72*sin(5*PI*t),.25+1.48*b,4.3])
  if(high)stubble(p)
}

// The close-up has short tapered hairs on the cheek and chin, with the
// broader beard shadow in vertex colour on both versions of the head.
function stubble(p){
  const hair=finish('Stubble',0x503c34)
  let seed=47
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223)>>>0)/4294967296
  for(let i=0;i<228;i++){
    const s=i%2===0?1:-1
    const upper=i<60
    const x=s*(upper?3+random()*34:random()*73)
    const y=upper?-44-random()*9-.23*abs(x):-93+abs(x)*.34-random()*33
    const length=1.7+2.3*random(),lean=s*(random()*.9+.08*length)
    mesh(p,surface(1,1,(u,v)=>{
      const a=x+lean*v+(u-.5)*(.6+.64*v),b=y+v*length
      return [a,b,cheek(a,b)+1.25-.5*v]
    }),hair)
  }
}

function mixFloor(knots,t){
  const k=min(knots.length-2,floor(t))
  return mix(knots[k],knots[k+1],t-k)
}

function hair(p,high){
  const cap=finish('Hair',0x302422,.64), locks=finish('Locks',0x422f26,.61)
  // Curved temples and swept crest, with a shallow wave instead of a
  // horizontal fringe. The compressed back disappears inside the liner.
  mesh(p,surface(high?36:14,high?14:5,(u,v)=>{
    const t=u*2-1,a=t*PI*.56,sweep=sin(PI*v)
    const root=94-66*abs(t)**3+4*sin(a*7)+3*sin(a*16)
    return [(117-46*v*v+8*sweep)*sin(a),
      mix(root,69,v)+83*sweep,
      (135+26*sweep)*cos(a)-208*v*v]
  }),cap)
  const wisps=[[-92,40,11],[-71,68,18],[-48,76,8],[-24,71,14],[6,80,18],[36,67,15],[73,62,7]]
  for(const [i,[x,y,lean]] of wisps.entries()){
    if(!high&&i%2===0)continue
    mesh(p,surface(high?4:1,high?6:2,(u,t)=>{
      const px=x+lean*t-sin(PI*t)*6+(u-.5)*(t*23+1)
      const py=y+46*t, base=cheek(px,py)
      return [px,py,base+2+11*t+3*sin(u*PI)+3*sin(t*PI)]
    }),i%2===0?locks:cap)
  }
}

export function pilot(p,m,high){
  head(p,high)
  hair(p,high)
  rod(p,m.rubber,[0,-175,16],[0,-76,16],88,high?16:6,80)
  for(const s of [-1,1]){
    rod(p,m.rubber,[s*97,1,30],[s*147,1,30],66,high?20:7)
    if(high){
      rod(p,m.iron,[s*119,1,32],[s*151,1,32],54,18)
      rod(p,m.steel,[s*128,-3,38],[s*151,-3,38],32,14)
    }
  }
  // The left receiver carries a short articulated mic beside the jaw.
  rod(p,m.iron,[135,-12,57],[127,-49,97],13,high?12:5)
  rod(p,m.steel,[127,-49,97],[96,-55,135],9,high?10:5)
  box(p,m.iron,[94,-55,133],[47,24,24],high?5:0,1).rotation.y=.62
  rod(p,m.rubber,[69,-55,148],[88,-55,138],12,high?16:6)
  if(high){
    rod(p,m.steel,[68,-55,149],[72,-55,146],9,14)
    rod(p,m.rubber,[66,-55,150],[69,-55,148],6,12)
  }
  box(p,m.team,[101,-53,144],[13,10,7],0).rotation.y=.62
}
