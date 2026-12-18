import {group,mesh,plate,rod,surface} from '../../../firebat/07/model/geo.mjs'

// A3 minus the arm and joint. Each station is a plane parallel to the
// sagittal plane. The crown and the two returns of the cast lip share the
// exact same spring line. Positive x is outboard on either arm.
// x, half depth, lower lip, upper lip, crown (mm)
const stations=[
  [-226,208,-21, 96,211],[-187,272,-16,112,256],
  [-142,311,-26,105,274],[-100,330,-38, 91,282],
  [ -70,334,-48, 82,281],[  57,329,-92, 35,252],
  [  96,315,-108,22,227],[ 169,271,-222,-94,156],
  [ 199,232,-233,-109,111],[236,156,-235,-121,35],
  [ 251, 95,-235,-124,-28],[260,0,-235,-128,-128]
]
const sections=stations.map(row=>row.map(x=>x*.001))
const saddleEnd=3
const arch=([x,z,lo,hi,top],a,raise=0)=>[
  x,hi+(top-hi+raise)*Math.sin(a),(z+raise)*Math.cos(a)
]

// Split the rim at bends so each strikes the light independently, even in
// the low mesh. Do not interpolate normals from its broad face to the bevel.
function strip(parent,mat,points,flip=false){
  const g=surface(points[0].length-1,points.length-1,(u,v,i,j)=>points[j][i],flip)
    .toNonIndexed()
  g.computeVertexNormals()
  mesh(parent,g,mat)
}

function casting(parent,m,high,s){
  const slices=high?32:9
  function crown(mat,rows,offset) {
    const skin=surface(rows.length-1,slices,(u,v,i)=>{
      const [x,y,z]=arch(rows[i],v*Math.PI,offset)
      return [s*x,y,z]
    },s<0)
    mesh(parent,skin,mat)
  }
  crown(m.team,sections.slice(saddleEnd),0)

  // The pale arch is a separate casting with a steel seat on the inside,
  // a chamfer around its ridge, and a thin dark seam against the blue cap.
  const band=sections.slice(0,saddleEnd+1)
  const raised=(row,x,h)=>[x,row[1]+h,row[2],row[3],row[4]+h]
  const inc=band.at(-1)
  const inner=band[0]
  const ribs=[
    raised(inner,inner[0],.004),
    raised(inner,inner[0]+.011,.025),
    raised(band[1],band[1][0],.031),
    raised(band[2],band[2][0],.032),
    raised(inc,inc[0]-.009,.033),
    raised(inc,inc[0],.024),
    raised(inc,inc[0],0)
  ]
  for(let j=1;j<ribs.length;j++){
    crown(j===ribs.length-1?m.steel:m.ivory,[ribs[j-1],ribs[j]],0)
  }
  if(high){
    crown(m.iron,[raised(inc,-.100,.006),raised(inc,-.094,.004)],0)
    crown(m.steel,[raised(inc,-.094,.004),raised(inc,-.089,.003)],0)
  }

  // The rim steps down sharply by the elbow. Return it under the shell far
  // enough for an underside to be visible beside the round joint.
  const rows=ribs.slice(0,-1).concat(sections.slice(saddleEnd+1))
  for(const end of [-1,1]){
    const path=(level,spread,dy=0)=>rows.map(([x,z,lo,hi])=>[
      s*x*spread,lo+(hi-lo)*level+dy,end*z*spread
    ])
    const layers=[
      [m.iron,path(.18,.51,-.025)],
      [m.iron,path(0,.94,-.019)],
      [m.steel,path(0,1)],
      [m.ivory,path(0,1.032,.012)],
      [m.ivory,path(1,1.032,-.013)],
      [m.ivory,path(1,1)],
      [m.steel,path(1,.955,.002)]
    ]
    for(let i=1;i<layers.length;i++){
      strip(parent,layers[i][0],[layers[i-1][1],layers[i][1]],s*end<0)
    }
    if(high){
      for(const i of [2,4,7,9,11]){
        const [x,z,lo,hi]=rows[i]
        const seat=group(parent,'',s*x,lo+.23*(hi-lo),end*z*1.032)
        const [a,b]=rows[i-1], [c,d]=rows[i+1]
        seat.rotation.y=(end<0?Math.PI:0)-s*end*Math.atan2(d-b,c-a)
        bolt(seat,m,0,0,0,.008)
      }
    }
  }
  // Close the inboard cheek down to the armpit, including the small
  // crescent above the chest plate when the rifle is shouldered.
  const face=ribs[0]
  const cheek=Array.from({length:slices+1},(_,i)=>{
    const [x,y,z]=arch(face,i/slices*Math.PI)
    return [s*x,y,z]
  })
  strip(parent,m.iron,[cheek,cheek.map(([x,y,z])=>[x,face[2],z])],s<0)
}

function bolt(parent,m,x,y,z,r){
  rod(parent,m.brass,[x,y,z-.004],[x,y,z+.002],r,10)
  rod(parent,m.iron,[x,y,z+.001],[x,y,z+.003],r*.54,6)
}

// Replaceable collision blocks are seated on the upper and lower slopes
// independently. Their dark hex sockets point forwards and outwards.
function bumpers(parent,m,high){
  const shape=[[-.103,-.029],[-.077,-.063],[.071,-.063],[.104,-.033],
    [.104,.041],[.072,.063],[-.074,.063],[-.103,.028]]
  for(const [x,y,z,pitch,yaw] of [[-.025,.192,.239,-.68,-.35],[-.123,.056,.295,-.27,-.52]]){
    const g=group(parent,'',x,y,z)
    g.rotation.set(pitch,yaw,.18,'YXZ')
    plate(g,m.iron,shape,-.087,.102,high?.007:0)
    plate(g,m.ivory,shape,.012,.052,high?.007:0)
    const pin=(mat,b,t,r,n)=>rod(g,mat,[.046,-.002,b],[.046,-.002,t],r,n)
    pin(m.iron,.061,.069,.034,high?20:8)
    pin(m.steel,.068,.074,.027,high?20:8)
    pin(m.rubber,.073,.075,.02,6)
    if(high){
      pin(m.iron,.075,.076,.012,6)
      bolt(g,m,-.071,.029,.064,.007)
      bolt(g,m,-.071,-.03,.064,.007)
    }
  }
}

export function mantle(parent,m,high,s){
  casting(parent,m,high,s)
  if(s<0)bumpers(parent,m,high)
}
