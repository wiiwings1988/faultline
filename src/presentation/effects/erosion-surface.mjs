// Choose points on the visible shell in its current pose, but store them
// in the original mesh coordinates. One coordinate frame for all layers
// means a patch can cross adjoining panels without sliding on a joint.
import {Box3,Matrix4,Vector3} from 'three'
import {buildingSurface} from './erosion-building.mjs'

const tables=new WeakMap()
const a=new Vector3(), b=new Vector3(), c=new Vector3()
const indexAt=(g,i)=>g.index?g.index.getX(i):i
const bind=g=>g.attributes.suitBind??g.attributes.position

export function shellPaint(m){
  return m?.isMeshStandardMaterial && m.visible && m.depthWrite && !m.transparent &&
    !m.userData.sc2Additive && !m.userData.sc2Dissolve
}

// Area table is shared by all soldiers using the same geometry. Respect
// group ranges, hidden triangles (e.g. retracted tabs) and index buffers.
function areaTable(g,first,last){
  let ranges=tables.get(g)
  if(!ranges)tables.set(g,ranges=new Map())
  const key=first+'-'+last
  if(ranges.has(key))return ranges.get(key)
  const pos=bind(g),cdf=new Float64Array(Math.floor((last-first)/3))
  let area=0
  for(let n=0;n<cdf.length;n++){
    const j=first+3*n
    a.fromBufferAttribute(pos,indexAt(g,j))
    b.fromBufferAttribute(pos,indexAt(g,j+1)).sub(a)
    c.fromBufferAttribute(pos,indexAt(g,j+2)).sub(a)
    area+=b.cross(c).length()*.5
    cdf[n]=area
  }
  const table={first,area,cdf}
  ranges.set(key,table)
  return table
}

function faceAt({first,area,cdf},fraction){
  const v=area*fraction
  let lo=0,hi=cdf.length-1
  while(lo<hi){
    const mid=(lo+hi)>>>1
    if(cdf[mid]<=v)lo=mid+1
    else hi=mid
  }
  return first+lo*3
}

function sample(mesh,matrix,face,u,v){
  const g=mesh.geometry,p=bind(g)
  const i=indexAt(g,face),j=indexAt(g,face+1),k=indexAt(g,face+2)
  if(u+v>1){u=1-u;v=1-v}
  const rest=new Vector3().fromBufferAttribute(p,i).multiplyScalar(1-u-v)
    .addScaledVector(b.fromBufferAttribute(p,j),u)
    .addScaledVector(c.fromBufferAttribute(p,k),v).applyMatrix4(matrix)
  mesh.getVertexPosition(i,a)
  mesh.getVertexPosition(j,b)
  mesh.getVertexPosition(k,c)
  const live=a.clone().multiplyScalar(1-u-v).addScaledVector(b,u).addScaledVector(c,v)
    .applyMatrix4(mesh.matrixWorld)
  return {rest,live}
}

// A cheap depth grid over the sampled triangles rejects the back side and
// most internal surfaces. It is computed only on the first hit, never as a
// screen texture, and is independent of zoom and window resolution.
const eye=new Vector3(0,Math.sin(.70),Math.cos(.70))
const up=new Vector3(0,eye.z,-eye.y)
function exposed(samples){
  const bounds=new Box3(),grid=new Map()
  for(const p of samples){
    const {live}=p
    p.h=live.y
    live.set(live.x,up.dot(live),eye.dot(live))
    bounds.expandByPoint(live)
  }
  const step=Math.max(.001,...bounds.getSize(a).toArray().slice(0,2))/27
  for(const p of samples){
    const {x,y,z}=p.live
    const key=Math.floor((x-bounds.min.x)/step)+32*Math.floor((y-bounds.min.y)/step)
    if(!grid.has(key)||grid.get(key).live.z<z)grid.set(key,p)
  }
  return Array.from(grid.values())
}

function weighted(visible){
  const floor=Math.min(...visible.map(p=>p.h)),height=Math.max(.001,Math.max(...visible.map(p=>p.h))-floor)
  return visible.map(p=>({point:p.rest,weight:.55+1.65*(p.h-floor)/height,roof:p.roof}))
}

function sampleFaces(ranges,random){
  let total=0
  for(const range of ranges){
    range.table=areaTable(range.mesh.geometry,range.first,range.last)
    range.area=range.table.area*range.matrix.getMaxScaleOnAxis()**2
    total+=range.area
    range.end=total
  }
  if(!(total>0))return []
  const points=[]
  // Stratification prevents tiny, densely tessellated bolts dominating.
  for(let n=0,i=0;n<768;n++){
    const value=(n+random())*total/768
    while(i<ranges.length-1&&ranges[i].end<=value)i++
    const {mesh,matrix,table,area,end}=ranges[i]
    const face=faceAt(table,1-(end-value)/area)
    points.push(sample(mesh,matrix,face,random(),random()))
  }
  return points
}

export function sampleArmour(root,random,building=false){
  root.updateWorldMatrix(true,false)
  root.updateMatrixWorld(true)
  const local=new Matrix4().copy(root.matrixWorld).invert()
  const panels=new Map(),ranges=[]
  root.traverseVisible(mesh=>{
    if(!mesh.isMesh||mesh.isInstancedMesh||!mesh.geometry.attributes.position)return
    const g=mesh.geometry,slots=Array.isArray(mesh.material)
    const matrix=new Matrix4().multiplyMatrices(local,mesh.matrixWorld)
    const limit=g.index?.count??g.attributes.position.count
    const draw=g.drawRange
    for(const group of slots?g.groups:[{start:0,count:limit}]){
      const paint=slots?mesh.material[group.materialIndex]:mesh.material
      if(!shellPaint(paint))continue
      const first=Math.max(group.start,draw.start)
      const last=Math.min(group.start+group.count,draw.start+draw.count,limit)
      if(last-first<3)continue
      ranges.push({mesh,matrix,first,last,paint})
      panels.set(mesh,{matrix,attribute:bind(g)})
    }
  })
  if(!ranges.length)return null
  const projected=building?buildingSurface(root,ranges,panels,eye):[]
  const points=projected.length?projected:sampleFaces(ranges,random)
  if(!points.length)return null
  const bounds=new Box3()
  for(const p of points)bounds.expandByPoint(p.rest)
  const scale=1/Math.max(.001,...bounds.getSize(a).toArray())
  const origin=bounds.getCenter(b)
  const normalize=new Matrix4().makeScale(scale,scale,scale).setPosition(origin.multiplyScalar(-scale))
  for(const p of points)p.rest.applyMatrix4(normalize)
  for(const panel of panels.values())panel.matrix.premultiply(normalize)
  return {panels,points:weighted(projected.length?projected:exposed(points))}
}
