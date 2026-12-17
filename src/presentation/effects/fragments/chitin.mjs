import {BufferGeometry, Float32BufferAttribute} from 'three'
import {pack} from './geometry.mjs'

const shell=0x4a2c40, ridge=0x99534b, joint=0x291b32, ivory=0xf1daa3
const tendon=0x74852b, ichor=0xd0e744, marrow=0xa55352

// Sweep elliptical sections along the silhouette in the ground plane.
// Each section specifies x, z, half-width, half-thickness and optional elevation.
function sweep(colour,...sections) {
  const sides=8, vertices=[], indices=[]
  for(let i=0;i<sections.length;i++) {
    const [x,z,w,h,y=0]=sections[i]
    const a=sections[i-1]??sections[i], b=sections[i+1]??sections[i]
    const heading=Math.atan2(b[1]-a[1],b[0]-a[0])
    for(let j=0;j<sides;j++) {
      const angle=j*Math.PI*2/sides, offset=Math.cos(angle)*w
      vertices.push(x-Math.sin(heading)*offset,y+h*Math.sin(angle),z+Math.cos(heading)*offset)
      if(!i) continue
      const p=(i-1)*sides+j, q=(i-1)*sides+(j+1)%sides
      indices.push(p,p+sides,q+sides, p,q+sides,q)
    }
  }
  const end=(sections.length-1)*sides
  for(let i=1;i<sides-1;i++) indices.push(0,i,i+1, end,end+i+1,end+i)
  const geometry=new BufferGeometry()
  geometry.setAttribute('position',new Float32BufferAttribute(vertices,3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return [geometry,colour]
}

function sickle() {
  return pack([
    sweep(ichor,[-8,1,.6,.5],[-6.5,1.4,1.45,1.1],[-5,1,1.3,.8]),
    sweep(shell,[-6.6,1.3,1.7,1.3],[-5,-.5,2.2,1.8],[-2,-2.1,2.35,1.5],[1,-2.5,1.5,.9]),
    sweep(ridge,[-5.8,-.1,.5,.5,1.3],[-3,-2.2,.84,.55,1.35],[1,-3,.3,.2,.75]),
    sweep(ivory,[-.7,-2.5,1.7,.98],[2,-2.6,1.63,.85],[5,-1,1.08,.6],[7,1.6,.53,.35],[7.6,4,.05,.06]),
    sweep(ivory,[-3,-1,.68,.6],[-2.6,.6,.57,.48],[-1.4,1.8,.06,.05])
  ])
}

function mandible() {
  return pack([
    sweep(tendon,[-6,.5,1.4,1.1],[-4,-.25,2.3,1.6],[-2,-.3,1.8,1.4]),
    sweep(shell,[-5.1,0,1.85,1.6],[-3,0,3.35,2.45],[-.6,0,2.4,1.5]),
    sweep(ridge,[-3.7,0,.3,.3,2],[-1.8,-2.3,1.4,1.2,1], [.8,-3.3,1.1,1,.2]),
    sweep(ivory,[-.3,-3,1.25,1.1,.3],[2.8,-3.55,1.13,.9],[5.2,-2.8,.65,.6],[6.3,-.8,.04,.04]),
    sweep(shell,[-2.5,1.3,1.6,1.55],[-.7,2.5,1.6,1.28],[1.6,3.2,.92,.82]),
    sweep(ivory,[.4,2.9,1.14,.95],[3.2,3,1,.78],[5.2,1,.05,.05]),
    sweep(ivory,[-1.8,-.3,.82,.68],[1.4,-.6,.05,.05])
  ])
}

function leg() {
  return pack([
    sweep(ichor,[-7.5,2.6,.5,.4],[-6,1.4,1.16,.8],[-5,.5,.9,.8]),
    sweep(ridge,[-6.3,1.6,1.29,1.2],[-4.5,-.5,1.95,1.58],[-2,-3.2,1.19,1.15]),
    sweep(joint,[-3.3,-2.5,.9,.9],[-1.6,-3.55,1.63,1.57],[.6,-2,.9,.96]),
    sweep(shell,[-.9,-3.4,1.3,1.32],[1.6,-1.5,1.48,1.33],[4.8,2.5,.7,.6]),
    sweep(ridge,[.65,-2.4,.68,.54,.9],[1.5,-4.9,.06,.05,1.3]),
    sweep(joint,[3.9,1.45,.65,.63],[5.1,2.5,1.03,.98],[6.8,2.5,.56,.53]),
    sweep(ivory,[6.1,2.5,.72,.61],[7.4,2.8,.43,.4],[8,4.2,.05,.05])
  ])
}

function scute() {
  // Uneven split edge, raised keel and swept-back lateral spikes.
  return pack([
    sweep(shell,[-4.3,0,3.95,.95],[-2,0,5.65,2.05],[1.5,0,4.6,2.23],[4,.6,2.35,1.15],[7,1,.07,.06]),
    sweep(ridge,[-4.4,0,.9,.55,.8],[-2,0,1.42,.97,1.7],[1.6,0,1.22,.82,1.96],[6,.9,.06,.09,.47]),
    sweep(ridge,[-2.8,4,.78,.64],[-.5,4.45,1.1,.81],[4.6,5.3,.05,.05]),
    sweep(ridge,[-3.1,-3.4,.83,.67],[-.6,-4.6,1,.79],[3.9,-5.55,.05,.05]),
    sweep(ivory,[-6.25,1.1,.06,.05],[-4.2,1.55,1.36,.75],[-3,1.4,1,.59]),
    sweep(tendon,[-5.3,-2.6,.36,.26],[-4.15,-1.75,1.75,.9],[-3,-1.6,1.2,.78])
  ])
}

function abdomen() {
  const layers=[sweep(tendon,[-6,0,1.28,1],[-4,.4,2.87,2],[1,0,3,2.2],[5,-.6,1.35,1])]
  for(let i=0;i<3;i++) {
    const x=i*2.9-4, z=.45-i*.45, r=3.9-i*.56
    layers.push(
      sweep(shell,[x,z,r*.74,1.9],[x+1.1,z,r,2.65],[x+2.7,z-.4,r*.74,1.8]),
      sweep(ridge,[x+.7,z,r*.89,2.28],[x+1.2,z,r*1.03,2.81,.15],[x+1.62,z-.1,r*.88,2.24])
    )
  }
  layers.push(sweep(ichor,[4,-.5,1.45,1],[5.3,-.65,1.8,1.48],[6.6,.4,.39,.42]))
  return pack(layers)
}

function tornSac() {
  return pack([
    sweep(marrow,[-4,0,1.32,.9],[-2,0,3.02,2.28],[.3,0,2.74,2],[2.5,.8,1.8,1.54]),
    sweep(ichor,[-2.8,.8,.76,.59,1],[-.7,1.55,1.86,1.65,1.3],[1.5,1.95,1.1,1,.72],[4.7,3,.14,.14]),
    sweep(tendon,[-1,-1.55,1.17,.98,1],[1,-1.9,1.32,1.36,1.1],[3,-.6,.7,.73],[5.7,-1.5,.16,.12]),
    sweep(ichor,[-5.95,-2.1,.17,.2],[-3.9,-1.9,.67,.69],[-1,-.5,.71,.62,1.85]),
    sweep(joint,[-5.3,1.9,.28,.24],[-3.55,1.28,1.34,1.24],[-2.6,.6,.74,.73])
  ])
}

export function chitinParts() {
  return [
    {name:'ChitinSickle',geometry:sickle(),hard:true},
    {name:'ChitinMandible',geometry:mandible(),hard:true},
    {name:'ChitinLeg',geometry:leg(),hard:true},
    {name:'ChitinScute',geometry:scute(),hard:true},
    {name:'ChitinAbdomen',geometry:abdomen(),hard:false},
    {name:'ChitinSac',geometry:tornSac(),hard:false}
  ]
}
