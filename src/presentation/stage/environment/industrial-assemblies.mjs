import * as T from 'three'
import {atlasSurface} from './industrial-surface.mjs'

// Alternative fits of the same clipped, blocked factory footprint. All
// positions use lab.road coordinates (u, height, v). The existing apron
// reaches the long face at v=-43 and the diagonal face at (-74,32).
export const industrialSets=Object.freeze({
  depot:'货运检修站',
  relay:'光伏中继站',
  shaft:'深井机房',
})

const steel=0x46515f,seal=0x1c2733,lip=0x6f7c85
const east=Math.PI/2
const foot=[[-167.4,-82],[-164,-85.4],[-74,-85.4],[-63.1,-79.9],
  [-63.1,21.9],[-84.3,43],[-164,43],[-167.4,39.6]]
const cap=[[-165.8,-81],[-162.9,-83.9],[-75,-83.9],[-64.5,-78.5],
  [-64.5,20.9],[-85.2,41.5],[-162.9,41.5],[-165.8,38.6]]
function corners(x0,z0,x1,z1,cut=1.2){
  return [[x0+cut,z0],[x1-cut,z0],[x1,z0+cut],[x1,z1-cut],
    [x1-cut,z1],[x0+cut,z1],[x0,z1-cut],[x0,z0+cut]]
}

function factory(assets,key){
  const root=new T.Group()
  root.name='lab.factory.'+key
  const finishes=new Map(),owned=new Set()
  const own=resource=>{owned.add(resource);return resource}
  root.userData.dispose=()=>{
    // Model buffers and atlas images belong to the site's AtlasAssets.
    for(const item of owned)item.dispose()
    owned.clear()
    root.clear()
  }
  function material(skin){
    if(!finishes.has(skin)){
      const mat=typeof skin==='string'?atlasSurface(assets,skin):
        new T.MeshStandardMaterial({color:skin,metalness:.54,roughness:.56})
      finishes.set(skin,own(mat))
    }
    return finishes.get(skin)
  }
  // The top face uses a continuous crop of one source tile, including
  // around cut corners and cut-outs. The sidewalls have their own finish.
  function deck(top,outline,bottom,y,trim=steel,hole){
    const path=points=>points.map(([x,z])=>new T.Vector2(x,-z))
    const shape=new T.Shape(path(outline))
    if(hole)shape.holes.push(new T.Path(path(hole)))
    const bevel=Math.min(.26,(y-bottom)*.24)
    const g=own(new T.ExtrudeGeometry(shape,{
      depth:y-bottom-2*bevel,bevelSize:bevel,bevelThickness:bevel,bevelSegments:1,
    }))
    g.rotateX(-Math.PI/2)
    g.translate(0,bottom+bevel,0)
    g.computeBoundingBox()
    const {position,uv}=g.attributes
    const {min,max}=g.boundingBox
    for(let i=0;i<position.count;i++){
      uv.setXY(i,(position.getX(i)-min.x)/(max.x-min.x),(max.z-position.getZ(i))/(max.z-min.z))
    }
    const mesh=new T.Mesh(g,[material(top),material(trim)])
    mesh.name=typeof top==='string'?'lab.deck.'+top:'lab.frame'
    if(typeof top==='string')mesh.userData.id=top
    mesh.castShadow=mesh.receiveShadow=true
    root.add(mesh)
  }
  // The package includes buried skirts on wall segments and seams. Fit
  // the measured underside, preserving every descendant's authored pivot.
  function part(id,x,z,bottom,width,{height,depth,yaw=0}={}){
    const model=assets.copy(id)
    const {size,center}=assets.extent(id)
    const unit=width/size.x
    const group=new T.Group()
    group.name='lab.mount.'+id
    group.userData.id=id
    group.position.set(x,bottom,z)
    group.rotation.y=yaw
    group.scale.set(unit,height?height/size.y:unit,depth?depth/size.z:unit)
    model.position.x-=center.x
    model.position.y-=center.y-size.y*.5
    model.position.z-=center.z
    group.add(model)
    root.add(group)
  }
  return {root,deck,part}
}

function base({deck,part}){
  // Recess the skirt under the existing apron, leave a visible dark
  // contact lip around all six faces and keep both thresholds clear.
  deck(seal,foot,-2.1,.61,seal)
  deck(steel,cap,.55,1.13,lip)
  // Personnel airlock on the clipped corner. Its pad and lamp stay
  // behind the diagonal u+v=-40.15 that bounds the surveyed obstruction.
  deck(steel,[[-93,15],[-75,14],[-66,16],[-89,39],[-93,39]],1.05,20.72,seal)
  part('D43-01',-76.9,29.3,.29,20.8,{depth:9.3,height:17.8,yaw:east/2})
  part('D44-02',-76.2,30.1,18,16.9,{depth:6.4,height:2.25,yaw:east/2})
}

function depot({deck,part}){
  // The cargo shutter meets the road-facing sill. Its recessed opening
  // has a dark backing, with a separate bumper wall on the right.
  deck(seal,[[-164,-82],[-73,-82],[-73,15],[-94,36],[-164,36]],1,20.6,seal)
  part('E06-03',-69.7,-43,.25,61,{height:20.8,depth:13,yaw:east})
  part('E06-01',-69.7,2,.25,29.1,{height:20.8,depth:13,yaw:east})
  part('D31-02',-69.6,-75.5,4,13.1,{height:14})
  part('E08-01',-126.6,36.7,.25,76.9,{height:20.8,depth:11.1})
  deck('G06-01',cap,20.56,22.2,lip)
  // The cargo hoist spans only the roof's service bay. Its rails sit
  // outside the crate stack and the trolley has clearance over it.
  deck('G07-01',corners(-158,-78,-91,-18,3),22.14,22.83,seal)
  part('D45-02',-125,-46,22.8,61.6)
  part('D36-02',-130,-46,22.81,14.4)
  part('D19-03',-114,-65,22.45,17)
  part('D19-02',-125,-30,22.56,14)
  part('E05-01',-125,-14.7,21.98,64,{depth:9})
  part('E07-01',-78,-48,22.06,56,{yaw:east,depth:20})
  part('D43-02',-78,-50,23.07,15.5)
  part('D49-02',-78,-19,22.13,19)
  // Upper sorting cabin with a turned corner, a small closed cargo
  // gate and a stair between the two service deck levels.
  deck('G06-02',corners(-159,-9,-108,17,3),22.1,33.4,steel)
  part('E06-02',-120.9,14.4,22.08,33.4,{height:11.9,depth:17.6})
  part('D25-02',-149.3,18.4,22.09,19.4,{height:12,depth:9})
  part('D24-01',-95,4,22.12,21,{depth:27,height:17.4,yaw:east})
  part('D37-03',-146,2.7,33.35,17)
  part('D49-01',-124,-6.9,33.39,25)
  part('D36-03',-127,32.3,22.13,39)
}

function relay({deck,part}){
  // Two enclosed instrument rooms on a low hull surround a recessed
  // utility court. The walkway terminates on both roofs, above the pipes.
  deck('G09-01',[[-166,-81],[-162,-84],[-75,-84],[-71,-80],[-71,-32],[-65,-32],
    [-65,20],[-86,41],[-163,41],[-166,38]],1,5.9,seal)
  deck(seal,[[-163,-81],[-73,-81],[-73,-34],[-82,-34],[-89,-41],[-163,-41]],5.8,22,steel)
  part('E09-02',-70.4,-67.75,5.75,26,{depth:14.7,height:16.7,yaw:east})
  part('D43-01',-68.55,-44.3,.35,20.3,{depth:11,height:21.95,yaw:east})
  deck('G11-01',[[-165,-82],[-72,-82],[-65,-78],[-65,-34],[-82,-34],[-89,-41],[-165,-41]],21.98,23.1,lip)
  deck(seal,[[-164,13],[-67,13],[-67,19],[-82,33],[-164,33]],5.84,22.65,steel)
  part('E09-02',-125.4,36.25,5.78,72.3,{depth:12.6,height:17})
  deck('G11-02',[[-164,13],[-67,13],[-67,19],[-90,40],[-164,40]],22.6,23.1,lip)
  part('D49-03',-94,-13.9,5.86,55.2,{height:14.88,yaw:east})
  part('E09-01',-68,-5,5.82,37,{depth:6.3,yaw:east})
  // Span: z=-41..13. The two deck sockets have different cap profiles.
  // Their tread heights meet the bridge at y=23.1. The metal pan
  // underneath the grated strip keeps the span closed to the court.
  part('E10-02',-123,-14,5.86,26.5,{height:10.5,depth:11})
  part('D23-01',-123,-14,16.28,29.8,{depth:54.6,height:12.21})
  part('E10-01',-123,-46.7,20.12,27.5,{depth:11.6,height:4.22})
  part('D23-03',-123,21.6,17.69,32.5,{depth:17.4,height:12.15})
  deck('G13-01',corners(-131.5,-41,-114.5,13,.35),22.98,23.29,seal)
  // A fixed auxiliary collector and the independent tracking mount.
  deck('G12-01',corners(-161,-32,-142,5,1.3),5.84,8.13,lip)
  part('D41-01',-105,-65,23.03,58)
  part('D39-01',-151,-65,23.03,20.2)
  part('D38-01',-151,26,23.05,22.2)
  part('D44-01',-97,23.4,23.03,14.5)
  part('D49-01',-124,38,23.03,43)
}

function shaft({deck,part}){
  // The octagonal void is cut through the whole upper floor. Its lip
  // overlaps the well flange, leaving the actual service pipes and
  // machinery visible down to the independent lower plenum.
  const wellX=-113,wellZ=-20
  const ring=radius=>Array.from({length:8},(_,i)=>{
    const a=(i+.5)*Math.PI/4
    return [wellX+radius*Math.cos(a),wellZ+radius*Math.sin(a)]
  })
  deck(seal,cap,1,5,seal)
  deck('G11-02',[[-164,-82],[-77,-82],[-77,15],[-129,15],[-133,11],[-164,11]],4.9,24.5,steel,ring(24.4))
  part('E08-03',wellX,wellZ,4.86,54.2)
  // The imported well has its own blind bottom at 6.43. Seat the rust
  // facing above it, below the seven bosses and the luminous centre.
  deck('G10-01',ring(16),6.3,6.54,seal)
  // Seal the east cut. A side platform descends to a separate
  // maintenance pad behind the airlock, without extending the road.
  part('D25-01',-71,-43,.28,37,{depth:16.2,height:24.45,yaw:east})
  part('E08-01',-70.6,-4.9,4.88,39.2,{depth:14.8,height:19.8,yaw:east})
  part('E08-01',-70.6,-71,4.88,18.4,{depth:14.8,height:19.8,yaw:east})
  deck('G11-01',[[-164,10.4],[-102,10.4],[-93,22],[-93,26.4],[-107.1,35.6],
    [-125,35.6],[-128,39],[-164,39]],4.91,14.82,seal)
  part('E08-02',-105.9,28.9,4.9,38.8,{height:10.2,depth:23.9})
  part('E08-04',-147,24.8,14.6,24.6,{depth:29.6,height:13.17})
  part('E07-02',-118,-66,23.85,63.5,{depth:24})
  part('D22-03',-143,-66,25.39,9)
  part('D37-03',-117,-66,25.23,19.2)
  part('D50-01',-95,-66,25.23,13.2)
  part('D45-01',-136,-20,24.42,53.4)
  part('D49-01',-111,11,24.45,41.6)
  part('D43-03',-149,3.5,24.43,14.6)
  part('E05-02',-141,35.2,14.37,38,{depth:10})
  part('D19-01',-120.6,23.8,14.3,18)
}

export function arrangeFactory(key,site){
  if(!Object.hasOwn(industrialSets,key))throw Error('未登记的工业组合 '+key)
  base(site)
  const build={depot,relay,shaft}
  build[key](site)
}

export function buildIndustrialAssembly(key,assets){
  const site=factory(assets,key)
  try{
    arrangeFactory(key,site)
    return site.root
  }catch(error){
    site.root.userData.dispose()
    throw error
  }
}
