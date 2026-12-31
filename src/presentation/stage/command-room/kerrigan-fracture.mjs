// Torn blast door, in the palm's frame. +x points into the door, +z towards
// the viewer. The steel skin splits independently of the recessed door core.
import * as T from 'three'
import {scorePanel} from './kerrigan-claws.mjs'

const {smoothstep}=T.MathUtils

// [height from palm, lateral deflection, depth, optional split].
// A split runs diagonally into the plate. Its signed roll picks the bank
// that buckled forward. Both banks share a vertex position at the crack tip.
function split(reach,rise,gap,roll){return {reach,rise,gap,roll}}

function profile(high){
  const lamp=high?[-2.87,-.29,.02]:[-2.32,-.41,.045]
  const fault=high?[-7.4,-.13,-.34,split(2.62,-.59,1.03,-.84)]
    :[-7.45,.04,-.44,split(3.28,.82,1.18,1.02)]
  const grip=high?[-1.09,-.21,.04,split(3.28,-.96,.71,1.25)]
    :[-.96,-.29,.08,split(2.62,-.68,.59,.92)]
  const crown=high?[2.34,-.32,.11,split(2.62,.73,.48,-.86)]
    :[1.93,-.36,.21,split(3.28,1.22,.81,-1.22)]
  // Leave a compressed seat for the palm between two kicked-out folds.
  // The long planes below it shear in different places on the two leaves.
  const rows=high?[
    [-30,1.54,-1.36],[-19.5,.46,-1.2],[-16.76,-.38,-.93],
    [-15.8,-.22,-.81,split(1.86,-.8,.49,.45)],[-14.2,-.48,-.74],
    [-10.6,-.27,-.12],[-9.13,-.17,.12],[-8.8,-.35,.09],
    fault,[-6.62,.02,-.37],[-5.05,-.35,-.06],
    [-4.3,-.43,.08,split(1.21,.42,.29,.53)],[-3.31,-.35,.03],
    lamp,[-2.51,-.24,.01],[-2.06,-.37,.19],grip,
    [-.52,-.16,.22],[.08,.055,.02],[.66,.04,.04],
    [1.12,-.09,.13],
    [1.54,-.22,.19],[1.83,-.32,.28],crown,[3.17,-.18,-.12],
    [4.36,.04,-.68],[7.1,.23,-.81],[19,.8,-1.41],
  ]:[
    [-28,1.6,-1.39],[-19,.26,-.93],[-16.8,-.61,-.83],
    [-13.1,-.34,-.32,split(2.62,.77,.62,-.7)],[-12.21,-.12,-.28],
    [-11.84,-.21,-.48],[-9.37,.04,-.75],[-8.4,-.16,-.66],
    fault,[-6.18,-.33,-.03],[-5.75,-.18,.16],[-5.44,-.32,.07],
    [-4.92,-.39,.12,split(1.86,-.55,.34,-.55)],[-3.17,-.49,.06],
    lamp,[-1.86,-.38,.05],grip,[-.42,-.14,.14],[.13,.065,.01],
    [.67,.015,.08],[.84,-.04,.05],
    [1.29,-.19,.17],crown,[3.18,-.42,.09],
    [3.54,-.35,-.21],[5.85,-.14,-.8],[7.37,.18,-.69],[20,.8,-1.3],
  ]
  const strips=high?new Map([
    [grip,[
      [-.22,-.32,.06,.49,-.39],[-.74,-.97,.24,.4,-.24],
      [-.95,-1.91,.03,.35,.24],[-1.12,-2.29,-.24,.23,.64],
      [-1.17,-3.19,-.74,.065,1.06],
    ]],
  ]):new Map([
    [crown,[
      [-.46,-.21,.15,.48,-.27],[-.67,-.69,.21,.37,.29],
      [-.77,-1.16,.12,.16,.74],
    ]],
    [fault,[
      [-.28,-.44,.15,.37,.24],[-.39,-1.45,.36,.27,.48],
      [-.26,-2.63,.16,.21,1.01],[-.48,-3.12,-.28,.085,1.22],
    ]],
  ])
  return {rows,lamp,fault,grip,crown,strips}
}

// Each quad owns its normals so the creases still catch the sky at grazing
// angles. The two buffers batch all of a leaf's steel and bright cut faces.
function facets(side,fault){
  const coords=[],colors=[],uv=[],index=[]
  function vertex([x,y,z],shade){
    // Soot around the short circuit stays on the plate, off the fresh cut.
    const scorch=fault?(1-smoothstep(Math.abs(y-fault[0]),.18,1.31))*(1-smoothstep(x,.65,2.9)):0
    const v=shade*(1-.71*scorch)
    colors.push(.84*v,.97*v,1.13*v)
    uv.push((x-.78*z)/12+side*.23,y/16+.028*x+side*.28)
    return coords.push(x,y,z)/3-1
  }
  function join(a,b,c,d){
    index.push(a,b,c,a,c,d)
  }
  function quad(a,b,c,d,shade){
    join(vertex(a,shade),vertex(b,shade),vertex(c,shade),vertex(d,shade))
  }
  function geometry(){
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(coords,3))
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    g.setIndex(index)
    g.computeVertexNormals()
    return g
  }
  return {quad,vertex,join,geometry}
}

// Deep armour behind the tears. The return is set back from the opening so
// it shows through the wide ends of the splits, leaving daylight at the lip.
const core=[
  [.54,-2.87,.55],[.54,-1.06,.85],[.63,-.82,1.8],
  [.84,-.79,.26],[1.09,-.91,.22],[1.2,-.68,.51],[2.71,-.68,.32],
  [3.4,-.43,.61],[4.3,-.22,.56],[4.3,.02,.88],
  [6.48,.02,.89],[7.41,-.43,.54],[7.6,-.43,.33],[7.9,-.24,1.1],
  [20,-.24,.64],[20,-3.6,.28],[1.33,-3.6,.52],[.81,-3.19,.76],
]
// Include every split's tip in the tessellation, including on the underside.
const skin=[
  [0,-.08,.74],[.062,0,1.6],[.26,.018,.72],[.49,-.065,.39],
  [.57,-.065,1.45],[.69,.014,.91],[1.21,.014,.86],[1.86,.014,.81],
  [2.39,.01,.91],[2.46,-.085,.39],[2.62,-.085,1.24],
  [2.82,.018,.82],[3.28,.02,.86],[4.3,.02,.84],
]

function backing([h,push,depth],[x,z]){
  const k=1-smoothstep(x,0,5.8)
  // Fan the compression ridges away from the hand into the surrounding
  // steel. Fade them out before the flat outer plate and the light bank.
  const fan=Math.tanh(h/1.6)*(1-smoothstep(Math.abs(h),1.8,5.8))
  const rise=.34*Math.max(0,x-.55)*(1-smoothstep(x,3.28,6.48))
  return [x+k*push,h+rise*fan,z+k*depth]
}

function face(row,x,z,bank){
  const p=backing(row,[x,z])
  const cut=row[3]
  if(!cut||x>=cut.reach)return p
  const t=x/cut.reach
  const open=1-t
  // A short step across the grain interrupts the long diagonal shear.
  const kink=(x<.49?0:x<1.21?.13:-.073)*open*Math.sign(cut.roll)*Math.min(1,2*cut.gap)
  const pull=bank*Math.sign(cut.roll)
  const fold=open*open*Math.abs(cut.roll)
  p[0]+=fold*(pull>0?.51:-.33)
  p[1]+=cut.rise*t*open*2.2+kink+bank*cut.gap*open*.5
  p[2]+=fold*(pull>0?1:-.21)
  return p
}

function armour({rows,strips,grip,crown},steel,raw,scars){
  for(let i=1;i<rows.length;i++){
    const lo=rows[i-1],hi=rows[i]
    for(let j=0;j<core.length;j++){
      const a=core[j],b=core[(j+1)%core.length]
      steel.quad(backing(lo,a),backing(lo,b),backing(hi,b),backing(hi,a),a[2])
    }
    // Opposite banks part only at a split. Unbroken rows join exactly.
    const lower=skin.map(([x,z])=>[face(lo,x,z,1),face(lo,x,-.22,1)])
    const upper=skin.map(([x,z])=>[face(hi,x,z,-1),face(hi,x,-.22,-1)])
    const torn=lo[3]||hi[3]
    const contact=lo[0]>=grip[0]&&hi[0]<=crown[0]
    const divisions=Math.ceil((hi[0]-lo[0])/.037)
    const strip=strips.get(lo)
    if(strip)peel(steel,raw,lower,strip)
    raw.quad(lower[0][1],lower[0][0],upper[0][0],upper[0][1],torn?.46:.18)
    for(let j=1;j<skin.length;j++){
      const [a,e]=lower[j-1],[b,f]=lower[j],[c,g]=upper[j],[d,h]=upper[j-1]
      const [x,,shade]=skin[j-1]
      if(j===1)raw.quad(a,b,c,d,torn?1.37:.56)
      else if(contact){
        const span=skin[j][0]-x
        const fade=(u,v)=>smoothstep(x+u*span,.062,.21)*(1-smoothstep(x+u*span,3.78,4.3))*
          (lo===grip?smoothstep(v,0,.32):hi===crown?1-smoothstep(v,.8,1):1)
        scorePanel(steel,scars,a,b,c,d,shade,Math.ceil(span/.041),divisions,fade)
      }else steel.quad(a,b,c,d,shade)
      steel.quad(e,h,g,f,.38)
      if(lo[3]&&x<lo[3].reach&&!(strip&&j<=2))raw.quad(a,e,f,b,.44)
      if(hi[3]&&x<hi[3].reach)raw.quad(d,c,g,h,.78)
    }
  }
}

// A strip of the rolled seam is still attached to one bank. Cross-sections
// are [outward, up, forward, width, twist] relative to its torn root.
function peel(steel,raw,lower,sections){
  // Continue the first two facets of the open cut, keeping the same bevel
  // and underside. A detached strip would float clear of the lip on orbit.
  const [[a,b],[c,d],[e,f]]=lower
  const root=a
  let last=[a,c,e,f,d,b]
  for(const [u,h,z,w,angle] of sections){
    const x=root[0]+u,y=root[1]+h,depth=root[2]+z
    const cos=Math.cos(angle),sin=Math.sin(angle)
    const point=(along,thick)=>[x+cos*along-sin*thick,y,depth+sin*along+cos*thick]
    const next=[point(0,-.039),point(.22*w,0),point(w,0),
      point(w,-.085),point(.22*w,-.085),point(0,-.085)]
    for(let i=0;i<6;i++){
      const j=(i+1)%6
      if(i===1||i===3||i===4)steel.quad(next[i],next[j],last[j],last[i],i===1?1.54:.63)
      else raw.quad(next[i],next[j],last[j],last[i],.91)
    }
    last=next
  }
  raw.quad(last[0],last[5],last[4],last[1],.92)
  raw.quad(last[1],last[4],last[3],last[2],.92)
}

export function fracturedLeaf(side,scars){
  const shape=profile(side<0)
  const {lamp,fault,grip,crown}=shape
  const steel=facets(side,fault),raw=facets(side)
  armour(shape,steel,raw,scars)
  return {
    plate:steel.geometry(),edge:raw.geometry(),
    signal:backing(lamp,[.55,.044]),
    leads:[-1,1].map(bank=>face(fault,.69,-.16,bank)),
    // Take both contacts from actual opposing edges of the peeled steel.
    rips:[grip,crown,fault].map(row=>{
      const raised=Math.sign(row[3].roll)
      return [face(row,.57,-.065,raised),face(row,1.86,.014,-raised)]
    }),
  }
}
