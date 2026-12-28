import * as T from 'three'
import {box, mesh, randomStream} from './workshop.mjs'
import {ashlar} from './entry-masonry.mjs'

const landing = 17.4
const edgeOfLanding = landing - 12.85
const tread = .634
const riser = .16

// Each block has a chipped perimeter, a ring of facets and a slightly crowned
// top. Coloured edges catch the kitchen and door light on the way up the steps.
function pavingBlock(rand, width, depth) {
  const w = width / 2
  const d = depth / 2
  const chip = () => Math.min(.13, Math.min(w,d)*(.08+.26*rand()))
  const points = [
    [-w+chip(),-d],[w-chip(),-d],[w,-d+chip()],[w,d-chip()],
    [w-chip(),d],[-w+chip(),d],[-w,d-chip()],[-w,-d+chip()]
  ]
  const geometry = new T.BufferGeometry()
  const positions = [], coords = [], colors = []
  const originU = rand(), originV = rand()
  const tone = .85 + rand()*.36
  const corners = points.map(([x,z]) => {
    const rim = .036 + rand()*.041
    const y = -.015*rand()
    return [
      [x*.976,-.288,z*.976,.32],
      [x,y-rim,z,.77],
      [x*(1-rim/w),y,z*(1-rim/d),1.03+.39*rand()]
    ]
  })
  const centre = [w*(rand()-.5)*.35,.002,d*(rand()-.5)*.43,.95]
  function triangle(a,b,c) {
    for(const [x,y,z,shade] of [a,b,c]){
      positions.push(x,y,z)
      coords.push(originU+x*.317,originV+(y-z)*.317)
      colors.push(tone*shade, tone*shade, tone*shade)
    }
  }
  for(let i=0; i<corners.length; ++i) {
    const a = corners[i], b = corners[(i+1)%corners.length]
    for(let j=0; j<2; ++j) {
      triangle(a[j],a[j+1],b[j])
      triangle(b[j],a[j+1],b[j+1])
    }
    triangle(centre,b[2],a[2])
  }
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geometry.setAttribute('uv',new T.Float32BufferAttribute(coords,2))
  geometry.computeVertexNormals()
  return geometry
}

// Short tufts grow in the recessed joints. Cupped fallen leaves collect
// against the risers, with a clear strip in the centre of the approach.
function stepLitter(facade) {
  const rand=randomStream(10325)
  const positions=[],colors=[]
  const palette=[0x706428,0x999141,0x695428,0xab5516,0xc89237,0xe09326].map(c=>new T.Color(c))
  function face(a,b,c,tint,light){
    positions.push(...a,...b,...c)
    for(const q of [.47,light,light*.88])colors.push(tint.r*q,tint.g*q,tint.b*q)
  }
  for(let i=0;i<6;i++){
    const lip=edgeOfLanding+i*tread
    const y=-riser*Math.min(i+1,5)
    for(const side of [-1,1])for(let j=0;j<16;j++){
      const x=side*(.62+rand()*5.99)
      const z=lip+.033+rand()*.037
      const tuft=.045+rand()*.095
      for(let n=0;n<6;n++){
        const u=x+rand()*.22
        face([u,y-.037,z],[u+.032,y-.016,z+.024],[u+.24*(rand()-.5),y+tuft*rand(),z+.046*rand()],
          palette[n%3],1.13)
      }
      if(rand()>.37)continue
      const col=palette[3+Math.floor(rand()*3)]
      const l=.097+.122*rand(),a=rand()*Math.PI
      const at=(s,t,h)=>[x+l*(s*Math.cos(a)-t*Math.sin(a)),y+h,z+.142+l*(s*Math.sin(a)+t*Math.cos(a))]
      const stem=at(-.46,0,.009),tip=at(.58,0,.042),rib=at(.035,0,.013)
      for(const d of [-1,1]){
        const lobe=at(.04,.267*d,.042)
        face(stem,lobe,rib,col,.9+.22*d)
        face(rib,lobe,tip,col,1.33+.27*d)
      }
    }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geo.computeVertexNormals()
  mesh(facade,geo,new T.MeshStandardMaterial({side:T.DoubleSide,roughness:.88,vertexColors:true}))
}

export function buildForecourt(facade,m) {
  const rand = randomStream(3147)
  const paving = m.k.paving
  function course(z, depth, half, y, size) {
    box(facade,m.ash,0,y-.61,z,half*2-.07,1.016,depth+.012)
    let left = -half
    while(left<half-.01) {
      let right = left + size*(.74+.53*rand())
      if(right>half-size*.44) right=half
      const block = mesh(facade,pavingBlock(rand,right-left-.014,depth-.012),paving,
        (right+left)*.5,y,z)
      block.userData.dressed = true
      left = right
    }
  }
  const depth = edgeOfLanding/8
  const shoulder=z=>9.83-z*.483
  for(let i=0;i<8;i++) course((i+.5)*depth,depth,shoulder((i+.5)*depth),0,.75)
  for(let i=0;i<5;i++) course(edgeOfLanding+(i+.5)*tread,tread,7.396-i*.318,-riser*(i+1),1.26)
  for(let i=0;i<4;i++) course(edgeOfLanding+5*tread+(i+.5)*.685,.685,5.89-i*.34,-.8,.85)
  stepLitter(facade)
  for(const side of [-1,1]) {
    // The floating forecourt narrows with the stair. Broken rock tips and
    // short overhangs project beyond the coursed masonry against the clouds.
    for(let i=0;i<11;i++){
      const z=.314+i*.699
      const top=.074-riser*Math.max(0,i-6)
      const x=side*(shoulder(z)-.461)
      const stone=m.granite[i%5]
      const rock=ashlar(facade,stone,rand,x,top-.598,z,1.155,1.21,.937)
      rock.rotation.y=side*(.183+rand()*.28)
      rock.rotation.z=side*(.09+rand()*.14)
      const shard=mesh(facade,new T.DodecahedronGeometry(1),stone,x,top-1.04,z)
      shard.scale.set(.61,1.09+rand()*1.37,.535)
      shard.rotation.z=side*(.098+.156*rand())
      shard.position.y=top-shard.scale.y-.172
    }
    m.k.shade(facade,side*6.52,.015,.778,7.72,1.38,.7)
  }
  m.k.shade(facade,0,.011,.247,8.95,1.106,.57)
}

