// Paired 04A launch packs. Pod, lid, telescopic arm and each visible tip
// are rigid on their own bone. Neutral pose has both pod axes pointing up.
import * as T from 'three'
import {POD,pack} from './pods-layout.mjs'
export {POD,pack,ports} from './pods-layout.mjs'

const V=p=>new T.Vector3(...p)
const back='BoneBack02'
function pin(s,b,x,y,z,side,r){
  const disc=(finish,l,h,width,sections)=>
    s.tube(b,finish,[x+side*l,y,z],[x+side*h,y,z],width,width,sections)
  disc('rubber',-.042,.047,r,12)
  disc('steel',.042,.060,.85*r,12)
  disc('brass',.059,.068,.63*r,10)
  disc('bolt',.068,.071,.32*r,6)
}

function carrier(s){
  s.box(back,'joint',[0,.940,-.151],[.372,.204,.073],.021)
  s.box(back,'steel',[0,.925,-.194],[.167,.204,.046],.011)
  s.box(back,'slot',[0,.930,-.218],[.117,.122,.009],0)
  for(const y of [.895,.925,.955])s.box(back,'steel',[0,y,-.224],[.106,.010,.014],0)
  for(const {id,side,base,mount} of pack){
    pin(s,back,...base,side,.063)
    const dir=V(mount).sub(V(base)).normalize()
    const cyl=(bone,mat,p,a,b,r,rr=r)=>
      s.tube(bone,mat,V(p).addScaledVector(dir,a).toArray(),V(p).addScaledVector(dir,b).toArray(),r,rr,9)
    cyl('Link'+id,'joint',base,.007,POD.linkLength,.042)
    cyl('Link'+id,'steel',base,.045,.127,.044)
    cyl('Link'+id,'edge',base,.125,.140,.045)
    cyl('Link'+id,'brass',base,.164,POD.linkLength,.044)
    cyl('Rod'+id,'brass',mount,-POD.rodLength,-.003,.030)
    pin(s,'Pod'+id,...mount,side,.047)
  }
}

// Sleeve end with a true hollow throat. Each ring can turn back inside
// the previous loop, preserving hard normals on the front chamfers.
function throat(s,b,mat,rows){
  const pts=[],ix=[]
  let prev
  for(const [y,w,d,k] of rows){
    const x=w/2,z=d/2
    const row=[[-x+k,z],[x-k,z],[x,z-k],[x,-z+k],[x-k,-z],[-x+k,-z],[-x,-z+k],[-x,z-k]]
      .map(([a,c])=>[a,y,c])
    if(prev)for(let i=0;i<8;i++){
      const j=(i+1)%8,n=pts.length/3
      pts.push(...prev[i],...prev[j],...row[j],...row[i])
      ix.push(n,n+1,n+2,n,n+2,n+3)
    }
    prev=row
  }
  const g=new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(pts,3)).setIndex(ix)
  g.computeVertexNormals()
  s.add(b,mat,g)
}

function muzzle(s,id,center,cells){
  const b='Pod'+id
  throat(s,b,'plate',[
    [.253,.232,.214,.023],[.265,.252,.240,.024],
    [.305,.252,.240,.024],[.315,.240,.233,.022],[.315,.223,.218,.018],
  ])
  throat(s,b,'joint',[[.315,.223,.218,.018],[.306,.216,.211,.014],[.261,.216,.211,.014]])
  s.loft(b,'bore',[[.256,0,0,.228,.222,.016],[.265,0,0,.228,.222,.016]])
  s.box(b,'steel',[0,.287,0],[.216,.045,.007],0)
  s.box(b,'steel',[0,.287,0],[.007,.045,.212],0)
  for(const [i,cell] of cells.entries()){
    const x=cell[0]-center[0],z=cell[2]-center[2]
    const revolve=(bone,material,sections)=>{
      const g=new T.LatheGeometry(sections.map(([r,h])=>new T.Vector2(r,h)),10)
      g.translate(x,0,z)
      s.add(bone,material,g)
    }
    revolve(b,'slot',[[.050,.263],[.050,.306],[.045,.308],[.044,.263]])
    revolve('Nose'+id+i,'light',[[.038,.260],[.038,.277],[.032,.290],[.018,.302],[.004,.306]])
    s.tube('Nose'+id+i,'light',[x,.303,z],[x,.306,z],.004,.004,6)
  }
}

// Flat stencil faces are authored in the local coordinates of the two
// broad protective plates, with the point of each chevron toward the tail.
function stencil(s,b,normal,material,project,points){
  const vertices=points.map(([u,v])=>project(u,v))
  const ix=T.ShapeUtils.triangulateShape(points.map(p=>new T.Vector2(...p)),[]).flat()
  const n=new T.Triangle(...ix.slice(0,3).map(k=>V(vertices[k]))).getNormal(new T.Vector3())
  if(n.dot(V(normal))<0)ix.reverse()
  const geo=new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(vertices.flat(),3)).setIndex(ix)
  geo.computeVertexNormals()
  s.add(b,material,geo)
}
function trim(s,b,side){
  // Retain the flank and rear marks in both configurations. The diagonal
  // cuts pick up light from the front at tactical elevation.
  for(const rear of [false,true]){
    const normal=rear?[0,0,-1]:[side,0,0]
    const plane=(u,v,k)=>rear?[side*u,v,-.114-k]:[side*(.12+k),v,u]
    const print=(paint,depth,pts)=>stencil(s,b,normal,paint,(u,v)=>plane(u,v,depth),pts)
    // Raised protective panel, including the lip under the firing ring.
    print('team',.001,[[-.080,-.225],[-.062,-.245],[.046,-.245],[.046,-.106],
      [.085,-.087],[.085,.203],[.061,.232],[-.048,.232],[-.049,.172],[-.080,.155]])
    for(const y of [-.046,.013])print('decal',.002,[
      [-.067,y+.020],[0,y-.020],[.067,y+.020],[.067,y-.011],[0,y-.051],[-.067,y-.011],
    ])
    for(const y of [-.200,.118])print('navy',.002,[
      [-.079,y],[-.045,y],[-.021,y-.012],[.046,y-.012],
      [.046,y-.016],[-.023,y-.016],[-.047,y-.004],[-.079,y-.004],
    ])
    print('joint',.002,[[.046,-.237],[.089,-.237],[.089,-.109],[.046,-.122]])
    for(let i=0;i<3;i++){
      const y=-.142-.024*i
      print('stripe',.003,[[.046,y],[.089,y-.021],[.089,y-.034],[.046,y-.013]])
    }
    print('stripe',.001,[[-.090,.181],[-.064,.171],[-.064,.247],[-.09,.247]])
    print('joint',.002,[[-.086,.185],[-.071,.181],[-.071,.239],[-.086,.239]])
    for(const y of [-.223,.205])for(const u of [-.045,.032])
      print('bolt',.003,[[u-.005,y],[u,y+.005],[u+.005,y],[u,y-.005]])
  }
}

function caseBody(s,p){
  const {id,side}=p,b='Pod'+id
  s.loft(b,'navy',[
    [-.263,0,0,.223,.209,.022],[-.244,0,0,.240,.228,.022],
    [.232,0,0,.240,.228,.022],[.262,0,0,.226,.216,.021],
  ])
  s.loft(b,'plate',[
    [-.315,0,0,.216,.207,.028],[-.303,0,0,.248,.236,.022],
    [-.263,0,0,.248,.236,.022],[-.245,0,0,.236,.226,.023],
  ])
  s.loft(b,'joint',[[-.3155,0,0,.178,.172,.021],[-.312,0,0,.190,.176,.023]])
  for(const z of [-.052,0,.052])s.box(b,'rubber',[0,-.316,z],[.132,.007,.018],0)
  for(const x of [-1,1])for(const z of [-1,1]){
    s.box(b,'steel',[x*.110,0,z*.104],[.032,.52,.026],0,[0,x*z*Math.PI/4,0])
    for(const y of [-.276,.28])s.box(b,'bolt',[x*.08,y,z*.120],[.009,.012,.006],0)
  }
  // Recess around the upper trunnion faces the user's back in transit.
  s.box(b,'joint',[0,-.197,.117],[.146,.095,.052],.014)
  s.box(b,'slot',[0,.043,.117],[.119,.257,.012],0)
  for(const y of [.033,.061,.089,.117,.145])s.box(b,'steel',[0,y,.124],[.1,.009,.010],0)
  trim(s,b,side)
  muzzle(s,id,p.center,p.cells)
}

function hatch(s,id){
  const b='Lid'+id
  s.loft(b,'navy',[
    [.316,0,0,.230,.221,.017],[.326,0,0,.246,.235,.021],
    [.336,0,0,.238,.228,.020],[.343,0,0,.222,.214,.019],
  ])
  s.loft(b,'team',[[.342,0,0,.183,.202,.020],[.345,0,0,.171,.190,.020]])
  s.loft(b,'joint',[[.3153,0,0,.177,.171,.015],[.317,0,0,.186,.180,.014]])
  for(const x of [-.094,.094])for(const z of [-.090,.090])
    s.box(b,'brass',[x,.344,z],[.012,.004,.012],0)
  s.tube(b,'joint',[-.076,.315,-.118],[.076,.315,-.118],.014,.014,8)
  s.tube(b,'steel',[-.048,.315,-.118],[.048,.315,-.118],.016,.016,8)
  s.box(b,'steel',[0,.321,.116],[.085,.012,.016],0)
}

export function pods(s){
  carrier(s)
  for(const p of pack){
    s.local(p.center,[0,0,0],()=>{
      caseBody(s,p)
      hatch(s,p.id)
    })
  }
}
