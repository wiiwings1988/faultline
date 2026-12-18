import * as T from 'three'
import {group,mesh,rod,surface,spow} from '../../../firebat/07/model/geo.mjs'
import {lengths} from './rig.mjs'

// Castings have hard breaks at their individual folds. On the boot the same
// construction interpolates around the last but keeps the welt edge sharp.
function strip(node,material,rows,soft=false){
  const n=rows[0].length
  const g=surface(n,rows.length-1,(u,v,i,j)=>rows[j][i%n],false,soft)
  if(soft)return mesh(node,g,material)
  const planes=g.toNonIndexed()
  planes.computeVertexNormals()
  return mesh(node,planes,material)
}
function fan(node,material,edge,centre,reverse=false){
  const p=[]
  for(let i=0;i<edge.length;i++){
    const a=edge[i],b=edge[(i+1)%edge.length]
    p.push(...centre,...(reverse?b:a),...(reverse?a:b))
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(p,3))
  g.computeVertexNormals()
  mesh(node,g,material)
}
function oval(n,w,d,y,z=0,power=2){
  return Array.from({length:n},(_,i)=>{
    const a=2*Math.PI*i/n
    return [w*spow(Math.sin(a),2/power),y,z+d*spow(Math.cos(a),2/power)]
  })
}
function lining(node,mat,n,rows){
  strip(node,mat,rows.map(([y,w,d,z])=>oval(n,w,d,y,z,2.35)),true)
}

// The outside cut of each wrap rises toward the hinge and drops under
// the load-bearing face. Contour stations run front to rear in XZ.
function wrap(node,mat,high,half,bottom,top,edge){
  const stations=[...half,...half.slice(1,-1).reverse().map(([x,...rest])=>[-x,...rest])]
  function rim(t,r,offset){
    return stations.map(([x,z,lo,hi])=>{
      const scale=r*(bottom+(top-bottom)*t)
      return [scale*x,lo+(hi-lo)*t+offset,scale*z]
    })
  }
  const a=rim(0,.995,.016),b=rim(1,1,-.017)
  strip(node,edge,[rim(0,.76,.003),rim(0,.93,0),a])
  strip(node,mat,high?[a,rim(.45,1.025,0),b]:[a,b])
  strip(node,edge,[b,rim(1,.937,0),rim(1,.72,-.012)])
}

function thighPlate(node,m,high){
  lining(node,m.iron,high?24:8,[
    [-lengths.thigh+.045,.142,.146],[-.341,.166,.169],[-.126,.18,.184],[.005,.154,.162]
  ])
  wrap(node,m.iron,high,[
    [0,.224,-.267,-.064],[.131,.19,-.318,-.068],[.205,.097,-.355,-.087],
    [.219,-.057,-.336,-.107],[.153,-.178,-.277,-.072],[0,-.202,-.243,-.069]
  ],.932,1,m.steel)
  if(high){
    for(const y of [-.386,-.359]){
      lining(node,m.rubber,18,[[y-.009,.167,.164],[y,.172,.174],[y+.009,.169,.165]])
    }
    for(const s of [-1,1]){
      for(const y of [-.266,-.132]){
        rod(node,m.steel,[s*.19,y,.04],[s*.216,y,.04],.012,8,.01)
      }
    }
  }
}

function knee(node,m,high,s){
  // Cant the whole pressing back against the shin angle. The peak stays
  // above the hinge, the pointed lower return overlaps the greave.
  const cup=group(node,'',0,-.003,.012)
  cup.rotation.x=-.315
  cup.rotation.z=-s*.068
  // Vary the depth of the rim to follow the bearing. The two swept sides
  // run around the knee instead of leaving a visible spherical joint.
  const outline=[
    [0,.174,.177],[-.122,.145,.155],[-.191,.084,.117],[-.203,-.017,.098],
    [-.148,-.121,.145],[-.041,-.18,.183],[.041,-.18,.183],
    [.148,-.121,.145],[.203,-.017,.098],[.191,.084,.117],[.122,.145,.155]
  ]
  const lip=(scale,push)=>outline.map(([x,y,z])=>[x*scale,y*scale,z+push])
  const back=outline.map(([x,y,z])=>[x*1.08,y*.85,z*.4-.115])
  const edge=lip(1,.005)
  strip(cup,m.iron,high?[back,lip(1.091,-.087),lip(1.048,-.022),edge]:
    [back,lip(1.078,-.061),edge])
  fan(cup,m.iron,back,[0,0,-.105],true)
  // A pale bevel, narrow recessed seat, then the folded face of the shield.
  const band=lip(.834,.045),inset=lip(.786,.035)
  strip(cup,m.steel,high?[edge,lip(.965,.029),lip(.922,.039),band]:[edge,lip(.951,.033),band])
  strip(cup,m.iron,[band,inset])
  const face=lip(.735,.048)
  strip(cup,m.steel,[inset,face])
  fan(cup,m.steel,face,[.022*s,.004,.279])
  if(high){
    // Two diagonal returns along the sides, with recessed fixing pins.
    for(const k of [-1,1]){
      const bevel=group(cup,'',k*.206,-.006,.013)
      bevel.rotation.z=-k*.09
      rod(bevel,m.rubber,[-k*.022,0,0],[k*.018,0,0],.029,12)
      rod(bevel,m.steel,[k*.017,0,0],[k*.024,0,0],.022,8,.019)
      rod(bevel,m.iron,[k*.022,0,0],[k*.025,0,0],.01,6)
    }
  }
}

function shinPlate(node,m,high){
  lining(node,m.iron,high?22:8,[
    [-lengths.shin+.028,.142,.147],[-.291,.163,.165],[-.179,.18,.178],[-.033,.16,.152]
  ])
  // Wide shoulders below the knee and a long central keel. The rear
  // scallop leaves room for the boot when the ankle rolls up onto the toe.
  wrap(node,m.iron,high,[
    [0,.221,-.356,-.12],[.105,.197,-.325,-.123],[.18,.122,-.293,-.071],
    [.211,.003,-.311,-.04],[.183,-.127,-.324,-.096],
    [.102,-.184,-.295,-.123],[0,-.19,-.267,-.126]
  ],.897,1.01,m.steel)
  if(high){
    lining(node,m.navy,18,[[-.186,.167,.184],[-.168,.177,.186],[-.145,.181,.179]])
    for(const s of [-1,1]){
      rod(node,m.steel,[s*.174,-.182,-.074],[s*.204,-.18,-.074],.012,8,.009)
      rod(node,m.steel,[s*.155,-.268,-.082],[s*.19,-.266,-.082],.01,8,.008)
    }
  }
}

function shoe(node,m,high){
  // One broad last for sole, metal welt, toe and heel. The two ground
  // contact extrema are the same ones used by the heel/toe roll in pose.
  const floor=-lengths.sole,n=high?32:16
  const last=(y,w,d,z)=>oval(n,w,d,y,z,2.65)
  const ground=last(floor,.227,.329,.08)
  const sole=last(-.159,.238,.324,.08)
  fan(node,m.rubber,ground,[0,floor,.08],true)
  strip(node,m.rubber,[ground,last(floor+.012,.238,.329,.08),sole],true)
  if(high){
    // Shallow radial tread cuts leave the outsole continuous at the bottom.
    // The front/back projection is clamped to the rolling contact envelope.
    for(let j=0;j<n;j+=2){
      const patch=(height,scale,inset)=>{
        const p=last(height,.238,.325,.08)
        return [inset,1,2-inset].map(u=>{
          const k=Math.min(1,Math.floor(u)),t=u-k
          const [x1,,z1]=p[j+k],[x2,,z2]=p[(j+k+1)%n]
          const z=z1+(z2-z1)*t
          return [(x1+(x2-x1)*t)*scale,height,Math.max(-.249,Math.min(.409,(z-.08)*scale+.08))]
        })
      }
      const ribs=[patch(floor+.001,.935,.19),patch(floor+.007,1.032,.14),
        patch(-.174,1.032,.14),patch(-.166,.99,.2)]
      // Each lug only spans its two neighbouring stations.
      const g=surface(2,3,(u,v,i,k)=>ribs[k][i]).toNonIndexed()
      g.computeVertexNormals()
      mesh(node,g,m.iron)
      for(const i of [0,2]){
        const wall=surface(1,3,(u,v,c,k)=>{
          const [x,y,z]=ribs[k][i]
          return c?[x*.954,y,(z-.08)*.954+.08]:[x,y,z]
        },i===0)
        mesh(node,wall,m.iron)
      }
    }
  }
  const toe=last(-.111,.236,.313,.077)
  strip(node,m.steel,[sole,last(-.151,.244,.329,.08),
    last(-.128,.244,.326,.079),toe],true)
  const instep=last(.052,.18,.181,-.005)
  const rise=last(-.034,.213,.251,.032)
  strip(node,m.iron,[toe,last(-.088,.229,.305,.072),rise,instep],true)
  fan(node,m.iron,instep,[0,.09,-.011])
  if(high){
    strip(node,m.steel,[last(-.1,.236,.311,.076),last(-.095,.236,.308,.076),
      last(-.089,.23,.305,.073)],true)
  }
}

function ankleCover(node,m,high){
  // A single diagonal apron runs down from the ankle across the metatarsals.
  // The hem climbs at the front-side corners, then dips to the axle seat.
  const half=[[0,.307,-.036,.155],[.137,.254,-.047,.144],
    [.206,.135,-.087,.115],[.226,-.007,-.114,.119],
    [.196,-.136,-.078,.115],[.128,-.206,-.081,.128],[0,-.227,-.084,.137]]
  const arc=[...half,...half.slice(1,-1).reverse().map(([x,...rest])=>[-x,...rest])]
  function station(t,scale,dy){
    return arc.map(([x,z,lo,hi])=>[
      scale*x*(1-.107*t),lo+(hi-lo)*t+dy,
      scale*(z*(1-(z>0?.395:.18)*t)-.004*t)
    ])
  }
  const hem=station(0,1,0),neck=station(1,1,-.016)
  strip(node,m.iron,[station(0,.826,-.008),hem])
  strip(node,m.steel,[hem,station(.09,1.011,0)])
  strip(node,m.navy,[station(.09,1.011,0),station(.4,.992,0),neck])
  strip(node,m.steel,[neck,station(1,.936,0),station(1,.64,-.008)])
  // Flush, slotted locking disks at the sides of the gaiter.
  for(const k of [-1,1]){
    const p=group(node,'',k*.204,-.017,-.006)
    p.rotation.z=-k*Math.PI/2
    const n=high?24:8
    const disk=(r,y)=>oval(n,r,r,y)
    const face=disk(.055,.046)
    strip(p,m.iron,[disk(.08,-.018),disk(.08,.021),disk(.073,.029)],true)
    strip(p,m.steel,[disk(.073,.029),disk(.07,.041),face],true)
    fan(p,m.steel,face,[0,.046,0])
    if(high){
      strip(p,m.iron,[disk(.058,.045),disk(.058,.049),disk(.053,.05)],true)
      fan(p,m.steel,disk(.053,.05),[0,.05,0])
      const cut=surface(1,1,(u,v)=>[(u-.5)*.094,.0505,(.5-v)*.013])
      cut.rotateY(k*.81)
      mesh(p,cut,m.ink)
    }
  }
}

export function leg(thigh,shin,boot,m,high,s){
  thighPlate(thigh,m,high)
  shinPlate(shin,m,high)
  knee(shin,m,high,s)
  shoe(boot,m,high)
  ankleCover(boot,m,high)
}
