import * as T from 'three'
import {atlasSurface} from './industrial-surface.mjs'

// These are self-contained landmarks inside a single surveyed obstruction.
// Even the stone arch has two closed ends and no approach on the terrain.
export const ruinPalette=Object.freeze({
  jungle:['D23-02','D27-01'],
  twilight:['D23-02','D27-02'],
})

// The broken ledges follow the load-bearing masonry. Leave the joint under
// the arch open, even at ground level. Dimensions here are GLB local units.
const piers=[
  [[-47,-82],[-41,-91],[28,-93],[46,-82],[49,-54],[33,-44],[17,-49],
    [6,-43],[-16,-46],[-25,-41],[-44,-48],[-49,-66]],
  [[-48,53],[-31,44],[-18,48],[-6,41],[17,47],[24,42],[45,49],
    [48,76],[33,93],[-7,89],[-26,93],[-47,82]],
]
const roundFoot=[[-62,-69],[-54,-78],[20,-76],[30,-80],[54,-76],[61,-64],
  [60,-34],[54,-29],[62,-6],[56,25],[43,38],[36,36],[26,48],[-24,48],
  [-41,39],[-44,31],[-55,27],[-62,3],[-58,-18],[-65,-39]]
const squareFoot=[[-58,-44],[-47,-55],[43,-55],[58,-40],[58,39],[46,51],
  [25,51],[20,45],[-20,45],[-25,51],[-48,51],[-58,41]]
const seal=Array.from({length:20},(_,i)=>{
  const a=i*Math.PI/10
  return [14*Math.cos(a),14*Math.sin(a)]
})
const bridgeSeal=[[-28,-22],[-22,-28],[22,-28],[28,-22],[28,22],[22,28],[-22,28],[-28,22]]
const tablet=[[-13,1],[-10,-2],[10,-2],[13,1],[13,21],[10,24],[-10,24],[-13,21]]

// Eroded stone courses have thickness, a bevel and texture on the cut faces.
// Box-map the sides at the same texel density as the top. G20 contains a
// 2x2 field of carvings, so the cap takes just one complete motif.
function masonry(outline,base,top,carved){
  const bevel=Math.min(1.25,(top-base)*.27)
  const shape=new T.Shape(outline.map(([x,z])=>new T.Vector2(x,-z)))
  const geometry=new T.ExtrudeGeometry(shape,{
    depth:top-base-2*bevel,bevelSegments:1,bevelSize:bevel,bevelThickness:bevel,
  }).rotateX(-Math.PI/2).translate(0,base+bevel,0)
  geometry.computeBoundingBox()
  const center=geometry.boundingBox.getCenter(new T.Vector3())
  const size=geometry.boundingBox.getSize(new T.Vector3())
  const span=Math.max(size.x,size.z)
  const {position,normal,uv}=geometry.attributes
  const tile=carved?.5:1
  for(let i=0;i<position.count;i++){
    const x=position.getX(i)-center.x,y=position.getY(i)-center.y,z=position.getZ(i)-center.z
    const nx=normal.getX(i),nz=normal.getZ(i)
    let u=x,v=-z
    if(Math.abs(normal.getY(i))<.6){
      u=Math.abs(nx)>Math.abs(nz)?-Math.sign(nx)*z:Math.sign(nz)*x
      v=y
    }
    uv.setXY(i,tile*(.5+u/span),tile*(.5+v/span))
  }
  return geometry
}

// The GM catalogue reads this same assembly recipe without loading a GLB.
export function arrangeRuin(style,id,{course,seat}){
  const base=style==='jungle'?'G19-01':'G19-02'
  const inlay=style==='jungle'?'G20-01':'G20-02'
  if(id==='D23-02'){
    // The low point of the arch defines the origin. The authored piers
    // start at +10.8, the central deck at +51.8, between raised parapets.
    seat(id,0,0,0)
    for(const footing of piers)course(base,footing,0,13)
    course(inlay,bridgeSeal,50.6,53.3)
    seat('D26-02',0,50.5,-66,.51,.78,.53)
    seat('D26-03',0,50.1,57,.55,.61,.53,.09)
  }else if(id==='D27-01'){
    course(base,roundFoot,0,7)
    seat(id,0,6.4,0)
    // Fit inside the inner bronze ring. Preserve all eight dial marks.
    course(inlay,seal,30,31.6)
    seat('D24-02',0,0,60,.46,.89,.62)
    seat('D26-01',-36,6.2,-55,.56,.84,.56,-.14)
    seat('D26-02',26,6.2,-61,.48,.55,.51,.09)
  }else if(id==='D27-02'){
    course(base,squareFoot,0,8)
    seat(id,0,7.4,0)
    // The seven risers terminate between the two forward corner pins.
    seat('D24-02',0,0,51.5,.42,1.15,.57)
    seat('D29-02',0,38.6,-8.4,.56)
    course(inlay,tablet,39.1,42.5)
  }else throw Error('未知遗迹款号 '+id)
}

export function ruinAt(assets,style,id,span,limit,angle){
  const group=new T.Group(),assembly=new T.Group(),stone=new T.Group()
  const ids=new Set(),materials=new Map()
  assembly.add(stone)
  const inlay=style==='jungle'?'G20-01':'G20-02'
  function course(key,outline,bottom,top){
    ids.add(key)
    if(!materials.has(key))materials.set(key,atlasSurface(assets,key))
    const mesh=new T.Mesh(masonry(outline,bottom,top,key===inlay),materials.get(key))
    mesh.name=key+'.stonework'
    stone.add(mesh)
  }
  function seat(key,x,y,z,sx=1,sy=sx,sz=sx,yaw=0){
    ids.add(key)
    const object=assets.copy(key)
    object.scale.set(sx,sy,sz)
    object.position.set(x,y,z)
    object.rotation.y=yaw
    assembly.add(object)
  }
  arrangeRuin(style,id,{course,seat})
  if(id==='D23-02')assembly.rotation.y=Math.PI*.5

  // The GLBs already carry the scene's wet and snow passes. Only the new
  // courses need to be finished. Atlas texture ownership stays with assets.
  assets.finish(stone)
  const box=new T.Box3().setFromObject(assembly)
  const center=box.getCenter(new T.Vector3()),size=box.getSize(new T.Vector3())
  const scale=Math.min(span/Math.hypot(size.x,size.z),limit/size.y)
  assembly.position.set(-center.x,-box.min.y,-center.z)
  group.add(assembly)
  group.name='atlas.'+id
  group.scale.setScalar(scale)
  group.rotation.y=angle
  group.userData={id,ids:[...ids],plant:false,height:size.y*scale,dispose(){
    for(const mesh of stone.children)mesh.geometry.dispose()
    for(const material of materials.values())material.dispose()
    materials.clear()
    stone.clear()
  }}
  return group
}
