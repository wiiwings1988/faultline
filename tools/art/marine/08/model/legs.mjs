// A3 articulated leg. All dimensions in metres in the individual joint spaces.
import * as T from 'three'
import {box, cyl, loft, mesh, rod, surface} from '../../../firebat/07/model/geo.mjs'

// The inner ends of sleeves terminate inside a solid joint. Leave those caps
// out so the field mesh spends its triangles on the exposed rolled edges.
function sleeve(parent,mat,rows,n,power=2) {
  const curve=x=>Math.sign(x)*Math.abs(x)**(2/power)
  return mesh(parent,surface(n,rows.length-1,(u,v,i,j)=>{
    const a=2*Math.PI*u
    const [y,w,d,z=0]=rows[j]
    return [w*curve(Math.sin(a)),y,z+d*curve(Math.cos(a))]
  },false,true),mat)
}

// A folded shell has independent top and bottom cuts at every bend. Draw each
// fold with separate normals to keep the small planes readable at RTS scale.
// Stations are [x, z, upper edge, lower edge] from front to back on the +X half.
function stamping(parent, m, half, bevel, high) {
  const contour = [...half, ...half.slice(1,-1).reverse().map(([x,z,t,b])=>[-x,z,t,b])]
  const n = contour.length
  const layers = high
    ? [[.864,.24],[.905,-.2],[.972,.15],[1,1],[1,-1],[.972,-.15],[.905,.2],[.864,-.24]]
    : [[.885,0],[1,1],[1,-1],[.885,0]]
  const positions=[], uv=[], indices=[]
  function vertex([x,y,z],u,v) {
    positions.push(x,y,z)
    uv.push(u,v)
    return positions.length / 3 - 1
  }
  function at(i,j) {
    const [x,z,top,bottom] = contour[i%n]
    const [scale,offset] = layers[j]
    const low = j < layers.length/2
    const y = (low ? bottom : top) + offset*bevel
    const taper = low ? .945 : 1
    return [x*scale*taper,y,z*scale*taper]
  }
  for (let j=1; j<layers.length; j++) {
    for (let i=0; i<n; i++) {
      const k=vertex(at(i,j-1),i/n,(j-1)/(layers.length-1))
      vertex(at(i+1,j-1),(i+1)/n,(j-1)/(layers.length-1))
      vertex(at(i+1,j),(i+1)/n,j/(layers.length-1))
      vertex(at(i,j),i/n,j/(layers.length-1))
      indices.push(k,k+1,k+2,k,k+2,k+3)
    }
  }
  for (const j of [0,layers.length-1]) {
    const y = contour.reduce((a,_,i)=>a+at(i,j)[1],0)/n
    const center=vertex([0,y,0],.5,.5)
    for (let i=0;i<n;i++) {
      const p=at(i,j)
      vertex(p,.5+2*p[0],.5+2*p[2])
    }
    for (let i=0;i<n;i++) {
      const a=center+1+i, b=center+1+(i+1)%n
      indices.push(center,j?a:b,j?b:a)
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.setIndex(indices)
  g.computeVertexNormals()
  mesh(parent,g,m.ivory)
  // Return the lower edge into a recessed gasket. Locate fasteners from
  // the actual folds so they follow the taper, including on the rear.
  if(high) {
    for(const [scale,y,depth,mat] of [[.91,-.006,.013,m.iron],[.948,-.001,.005,m.steel]]) {
      mesh(parent,surface(n,1,(u,v,i)=>{
        const [x,z,,bottom]=contour[i%n]
        const taper=(v ? scale : scale-.056)*.945
        return [x*taper,bottom+y+v*depth,z*taper]
      },false,true),mat)
    }
    for(const i of [1,2,half.length-3]) {
      const [x,z,top,bottom]=half[i]
      for(const s of [-1,1]) {
        for (const t of [.15,.85]) {
          const taper=.945+.055*t
          const y=bottom+bevel+t*(top-bottom-2*bevel)
          const pin=k=>[s*x*(taper+k),y,z*(taper+k)]
          rod(parent,m.brass,pin(-.063),pin(.012),.0068,6)
        }
      }
    }
  }
}

function upper(thigh,m,high) {
  sleeve(thigh,m.rubber,[
    [-.447,.105,.109],[-.319,.146,.142],[-.105,.158,.166],[.041,.139,.149]
  ],high?16:8,2.45)
  sleeve(thigh,m.iron,[
    [-.365,.12,.12],[-.335,.166,.164],[-.221,.165,.169],[-.208,.15,.155]
  ],high?16:8,2.5)
  // The scallop exposes the articulated rim above the circular kneecap.
  stamping(thigh,m,[
    [0,.207,-.089,-.269],[.083,.196,-.092,-.278],
    [.152,.142,-.109,-.354],[.193,.062,-.123,-.314],
    [.194,-.061,-.11,-.28],[.146,-.14,-.07,-.267],
    [.082,-.175,-.065,-.248],[0,-.18,-.072,-.239]
  ],.014,high)
  if (high) {
    for (const y of [-.415,-.39,-.37,-.079,-.048]) {
      const r=y<-.3?.133:.163
      cyl(thigh,m.iron,[0,y,0],r,.012,16)
    }
  }
}

// Axis housings are integral to the moving lower piece. The collar on each
// side projects past the dark hinge rather than floating above the outer plate.
function axle(parent,m,high,x,y,z,r) {
  const n=high?16:8
  for(const s of [-1,1]) {
    const hub=new T.Group()
    hub.position.set(s*x,y,z)
    hub.rotation.z=-s*Math.PI/2
    parent.add(hub)
    sleeve(hub,m.steel,[[-.069,r,r],[-.011,r,r],[0,r*.84,r*.84]],n)
    loft(hub,m.iron,[[-.002,r*.86,r*.86],[.004,r*.72,r*.72]],n)
    if(high) {
      for(const [a,b,v,mat] of [[-.036,-.027,1.035,m.rubber],[-.026,-.022,1.04,m.brass]]) {
        sleeve(hub,mat,[[a,r*v,r*v],[b,r*v,r*v]],n)
      }
      cyl(hub,m.rubber,[0,.004,0],r*.37,.005,12)
      cyl(hub,m.steel,[0,.006,0],r*.27,.005,6)
      for(let j=0;j<4;j++) {
        const a=j*Math.PI*.5+Math.PI*.25
        const u=y+Math.sin(a)*r*.54,v=z+Math.cos(a)*r*.54
        rod(parent,m.brass,[s*x,u,v],[s*(x+.008),u,v],.0045,6)
      }
    }
  }
}

function knee(shin,m,high) {
  const n=high?32:12
  sleeve(shin,m.rubber,[
    [-.148,.123,.125],[-.042,.151,.152],[.052,.148,.145],[.141,.111,.115]
  ],high?16:8)
  // Split the bearing, return bevel and impact cover. Each strip has its
  // own normals so the concentric highlight survives at field resolution.
  const pivot=new T.Group()
  pivot.rotation.x=Math.PI/2
  shin.add(pivot)
  function race(mat,profile) {
    sleeve(pivot,mat,profile.map(([z,r])=>[z,r,r*.98]),n)
  }
  race(m.iron,[[.012,.114],[.093,.151],[.145,.136]])
  race(m.steel,[[.145,.136],[.16,.127]])
  race(m.iron,[[.16,.127],[.18,.118],[.19,.103]])
  race(m.rubber,[[.19,.103],[.186,.087]])
  loft(pivot,m.iron,[
    [.179,.09,.088],[.199,.094,.092],[.218,.071,.069]
  ],high?24:12,2.4)
  axle(shin,m,high,.185,-.012,.021,.066)
  if(high) {
    race(m.steel,[[.102,.15],[.109,.148],[.111,.144]])
    race(m.steel,[[.187,.11],[.192,.105],[.192,.101]])
    race(m.steel,[[.197,.095],[.201,.094],[.203,.089]])
    for(let i=0;i<3;i++){
      const r=.142+.003*i
      const y=.055-i*.046
      sleeve(shin,m.iron,[[y-.022,r,r],[y-.011,r+.009,r+.009],[y+.006,r+.009,r+.009]],16)
    }
  }
  for(let j=0;j<6;j++) {
    const a=j*Math.PI/3
    const x=.111*Math.cos(a),y=.109*Math.sin(a)
    if(!high && j%3!==0)continue
    rod(shin,m.rubber,[x,y,.177],[x,y,.188],.009,high?10:6)
    rod(shin,m.steel,[x,y,.187],[x,y,.19],.006,6)
    if(high)rod(shin,m.iron,[x,y,.189],[x,y,.191],.003,6)
  }
}

function greave(shin,m,high,side) {
  sleeve(shin,m.rubber,[
    [-.404,.102,.101],[-.316,.126,.13],[-.222,.139,.144],
    [-.168,.159,.162],[-.084,.141,.145]
  ],high?16:8,2.45)
  sleeve(shin,m.iron,[
    [-.365,.103,.105],[-.348,.163,.165],[-.324,.161,.161],[-.311,.118,.119]
  ],high?16:8,2.35)
  // The top lip dips in front, climbs around each side of the knee, then
  // drops behind the joint. Cut back the sides to expose the ankle pistons.
  stamping(shin,m,[
    [0,.216,-.12,-.324],[.079,.204,-.115,-.334],[.142,.171,-.079,-.381],
    [.175,.105,-.071,-.26],[.192,.049,-.105,-.214],
    [.199,-.051,-.107,-.21],[.173,-.128,-.094,-.263],
    [.087,-.189,-.141,-.289],[0,-.198,-.15,-.287]
  ],.015,high)
  // A visible strip of actuator steel remains between the two castings.
  for (const s of [-1,1]) {
    rod(shin,m.steel,[s*.141,-.351,0],[s*.158,-.196,-.022],.026,high?16:6)
    if(high) {
      rod(shin,m.iron,[s*.146,-.277,-.009],[s*.157,-.196,-.022],.031,12)
      rod(shin,m.brass,[s*.146,-.281,-.009],[s*.147,-.271,-.01],.032,12)
    }
  }
  if(side===1) {
    const slash=box(shin,m.ochre,[.031,-.232,.207],[.018,.063,.004],0)
    slash.rotation.set(.064,.152,-.55,'YXZ')
  }
}

// A pair of overlapping steel saddles descending from the ankle to the toe.
// Sweep only the front part of the arc. Its tips tuck into the boot body.
function instep(boot,m,high,z,span) {
  const n=high?16:8
  function band(mat,edge,back) {
    mesh(boot,surface(n,1,(u,v)=>{
      const a=(u-.5)*2.78, fall=1-Math.cos(a)
      const [s,lift]=v ? back : edge
      const front=z-s*span
      const width=.18+(front-.18)*.115-.073*fall**4+Math.min(0,lift)
      return [width*Math.sin(a),.061-(front-.18)*.88-.099*fall+lift,front-.057*fall+lift]
    }),mat)
  }
  band(m.steel,[0,-.018],[.09,0])
  band(m.iron,[.09,0],[.86,.003])
  band(m.iron,[.86,.003],[1,-.021])
  if (high) {
    band(m.steel,[.74,.002],[.78,.004])
    band(m.steel,[.78,.004],[.82,.002])
  }
}

function foot(boot,m,high) {
  const n=high?24:12
  // Low, broad sole, with individual cleats that stay attached as the foot rolls.
  loft(boot,m.rubber,[
    [-.205,.19,.277,0,.075],[-.196,.203,.288,0,.075],[-.14,.199,.285,0,.075]
  ],n,3.15)
  sleeve(boot,m.steel,[
    [-.154,.197,.281,.075],[-.149,.21,.295,.075],[-.133,.203,.286,.075]
  ],n,3.15)
  const edge=v=>Math.sign(v)*Math.abs(v)**(2/3.15)
  // The forged toe and heel breaks carry the contour in either LOD.
  for(let i=0;i<16;i++) {
    if(!high && i%2)continue
    const angle=2*Math.PI*i/16
    const x=edge(Math.sin(angle)), z=edge(Math.cos(angle))
    const lug=box(boot,m.iron,[x*.197,-.18,z*.282+.075],[.07,.05,.032],0)
    lug.rotation.y=Math.atan2(x*Math.abs(x)**1.15/.197,z*Math.abs(z)**1.15/.282)
  }
  loft(boot,m.iron,[
    [-.143,.201,.286,0,.075],[-.077,.184,.25,0,.051],
    [.026,.157,.179,0,.004],[.081,.124,.134,0,-.013]
  ],n,2.9)
  // Toe cap and floating metatarsal guard break up the dark instep.
  loft(boot,m.ivory,[
    [-.137,.183,.11,0,.254],[-.125,.187,.115,0,.251],
    [-.068,.171,.096,0,.243],[-.049,.137,.068,0,.226]
  ],n,2.65)
  instep(boot,m,high,.286,.067)
  instep(boot,m,high,.217,.071)
  loft(boot,m.ivory,[
    [-.129,.171,.065,0,-.141],[-.094,.181,.067,0,-.136],[-.057,.168,.054,0,-.137]
  ],high?16:8,3.3)
  axle(boot,m,high,.193,.006,-.016,.054)
  if (high) {
    for(const s of [-1,1]) {
      rod(boot,m.steel,[s*.143,-.093,.298],[s*.149,-.093,.319],.008,8)
      for(const z of [-.168,-.131]) {
        rod(boot,m.iron,[s*.152,-.089,z],[s*.182,-.089,z],.006,6)
      }
    }
    for(let j=-2;j<=2;j++) {
      box(boot,m.iron,[0,-.2,.073+j*.102],[Math.abs(j)===2?.281:.361,.01,.049],0)
    }
  }
}

export function leg({thigh,shin,boot},m,high,side) {
  upper(thigh,m,high)
  knee(shin,m,high)
  greave(shin,m,high,side)
  foot(boot,m,high)
}
