// Exact posed triangle pairs for the CP5 drafting sheet. Do not count
// coplanar contact or a single touching endpoint as a volume crossing.
import {Box3,Ray,Triangle,Vector3} from 'three'
const v=()=>new Vector3()
const components=['x','y','z']
const near=1e-7 // metres
export function posed(scene,full=false){
  const chunks={}
  for(const part of scene.children){
    if(part.isBone||(!full&&!/^(grip[LR]|pauldron[LR]|cuff[LR]|bicep[LR]|shield|mount|rifle|collar|helmet|breast|pack)$/.test(part.name)))continue
    const triangles=[]
    part.traverseVisible(obj=>{
      if(!obj.isMesh)return
      const geo=obj.geometry
      const points=Array.from({length:geo.attributes.position.count},(_,i)=>
        obj.getVertexPosition(i,v()).applyMatrix4(obj.matrixWorld))
      const indices=geo.index.array
      for(let i=0;i<indices.length;i+=3){
        const pts=[points[indices[i]],points[indices[i+1]],points[indices[i+2]]]
        triangles.push({pts,color:obj.material.name,box:new Box3().setFromPoints(pts)})
      }
    })
    chunks[part.name]=triangles
  }
  return chunks
}

export function bvh(tris){
  const box=new Box3()
  for(const t of tris)box.union(t.box)
  if(tris.length<=8)return {box,tris}
  const span=box.getSize(v())
  const d=components.reduce((a,b)=>span[a]>span[b]?a:b)
  const n=tris.length>>1
  tris.sort((a,b)=>a.box.min[d]+a.box.max[d]-b.box.min[d]-b.box.max[d])
  return {box,left:bvh(tris.slice(0,n)),right:bvh(tris.slice(n))}
}

const p=v(),r=new Ray(),delta=v()
function cut(a,b,hits){
  for(let i=0;i<3;i++){
    r.origin.copy(a[i])
    r.direction.subVectors(a[(i+1)%3],a[i])
    const len=r.direction.length()
    if(len<near)continue
    r.direction.multiplyScalar(1/len)
    if(!r.intersectTriangle(b[0],b[1],b[2],false,p))continue
    const t=delta.subVectors(p,r.origin).dot(r.direction)
    if(t>near&&t<len-near)hits.push(p.clone())
  }
}
export function cross(a,b,segments){
  if(!a.box.intersectsBox(b.box))return
  if(!a.tris){cross(a.left,b,segments);cross(a.right,b,segments);return}
  if(!b.tris){cross(a,b.left,segments);cross(a,b.right,segments);return}
  const hits=[]
  for(const t of a.tris)for(const u of b.tris){
    if(!t.box.intersectsBox(u.box))continue
    hits.length=0
    cut(t.pts,u.pts,hits);cut(u.pts,t.pts,hits)
    if(hits.length>1&&hits[0].distanceTo(hits[1])>near)segments.push([hits[0],hits[1],t.color+' / '+u.color])
  }
}

function separation(a,b){
  const dx=Math.max(0,a.min.x-b.max.x,b.min.x-a.max.x)
  const dy=Math.max(0,a.min.y-b.max.y,b.min.y-a.max.y)
  const dz=Math.max(0,a.min.z-b.max.z,b.min.z-a.max.z)
  return dx*dx+dy*dy+dz*dz
}
const tri=new Triangle(),q=v()
function distanceCore(a,b,best,edges){
  tri.set(...b)
  for(const pt of a){
    tri.closestPointToPoint(pt,p)
    best=Math.min(best,p.distanceToSquared(pt))
  }
  if(edges)for(let i=0;i<3;i++){
    const u=a[i],w=a[(i+1)%3]
    r.origin.copy(u)
    r.direction.subVectors(w,u).normalize()
    for(let j=0;j<3;j++){
      r.distanceSqToSegment(b[j],b[(j+1)%3],p,q)
      if(p.distanceToSquared(u)<=w.distanceToSquared(u))best=Math.min(best,p.distanceToSquared(q))
    }
  }
  return best
}
function nearest(a,b,best=Infinity){
  if(separation(a.box,b.box)>=best)return best
  if(!a.tris||!b.tris){
    if(a.tris)return nearest(b,a,best)
    const [l,r]=separation(a.left.box,b.box)<separation(a.right.box,b.box)?
      [a.left,a.right]:[a.right,a.left]
    return nearest(r,b,nearest(l,b,best))
  }
  for(const x of a.tris)for(const y of b.tris){
    if(separation(x.box,y.box)>=best)continue
    best=distanceCore(x.pts,y.pts,best,true)
    best=distanceCore(y.pts,x.pts,best,false)
  }
  return best
}

export function intersections(chunks,draw){
  const trees={}
  function tree(key){return trees[key]??=bvh(chunks[key].slice())}
  const pairs=[
    ['pauldronL','shield'],['pauldronL','mount'],['pauldronL','cuffL'],
    ['pauldronR','cuffR'],['pauldronL','helmet'],['pauldronR','helmet'],
    ['pauldronL','rifle'],['pauldronR','rifle'],['shield','rifle'],
    ['shield','gripL'],['cuffL','rifle'],['cuffR','rifle'],
    ['gripL','rifle'],['gripR','rifle']
  ]
  const contact={}
  for(const [one,two] of pairs){
    const a=tree(one),b=tree(two),segments=[]
    cross(a,b,segments)
    const record={crossingPairs:segments.length}
    if(segments.length){
      const box=new Box3(),materials={}
      for(const [x,y,color] of segments){
        box.expandByPoint(x).expandByPoint(y)
        materials[color]=(materials[color]??0)+1
      }
      record.materialPairs=materials
      if(draw)draw[one+'_'+two]=segments
      record.envelopeWorldMetres=[box.min.toArray(),box.max.toArray()]
      record.exampleWorldMetres=segments[0][0].toArray()
      record.gapMm=0
    }else if((one==='pauldronL'&&two==='shield')||one==='gripL'||one==='shield'){
      record.gapMm=Math.sqrt(nearest(a,b))*1000
    }
    contact[one+'_'+two]=record
  }
  return contact
}
