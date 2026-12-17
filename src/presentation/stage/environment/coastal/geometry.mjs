import * as T from 'three'
import {W,H,coastalWalkable,coastalTerrain,coastalToWorld} from '../../../../domain/shared.ts'
import {coastalOutline,coastalShoreGeometry,coastalRockGeometry} from './relief.mjs'
export {createCoastalRelief,coastalSeaLevel,coastalRockHeight} from './relief.mjs'

// The southern channel opens the lagoon into the outer polygon. Derive its
// two intersections rather than maintaining a second outline beside map data.
export function shoreline(){
 return coastalOutline()
}
export function landGeometry(){
 const points=shoreline(),shape=new T.Shape(points.map(p=>new T.Vector2(p.x,-p.y)))
 return new T.ShapeGeometry(shape).rotateX(-Math.PI/2)
}

/** Dense deformation mesh with exact coastline triangles at its perimeter. */
export function snowGeometry(step=8){
 const nx=Math.ceil(W/step),nz=Math.ceil(H/step),dx=W/nx,dz=H/nz,edgeCells=new Set()
 const decks=[coastalTerrain.bridge,coastalTerrain.dyke].map(rectWorld)
 const markEdge=(a,b)=>{
  const count=Math.ceil(Math.hypot(b.x-a.x,b.y-a.y)/(step*.45))
  for(let i=0;i<=count;i++){
   const x=Math.floor((a.x+(b.x-a.x)*i/count)/dx),z=Math.floor((a.y+(b.y-a.y)*i/count)/dz)
   for(let j=-1;j<=1;j++)for(let k=-1;k<=1;k++)if(x+k>=0&&x+k<nx&&z+j>=0&&z+j<nz)edgeCells.add((z+j)*nx+x+k)
  }
 }
 const outline=shoreline();outline.forEach((p,i)=>markEdge(p,outline[(i+1)%outline.length]))
 for(const r of decks){const corners=[{x:r.x,y:r.z},{x:r.x+r.w,y:r.z},{x:r.x+r.w,y:r.z+r.h},{x:r.x,y:r.z+r.h}];corners.forEach((p,i)=>markEdge(p,corners[(i+1)%4]))}
 const base=landGeometry(),attr=base.attributes.position,index=base.index,triangles=[]
 for(let i=0;i<index.count;i+=3){const p=[0,1,2].map(k=>{const n=index.getX(i+k);return {x:attr.getX(n),z:attr.getZ(n)}});triangles.push({p,minX:Math.min(...p.map(q=>q.x)),maxX:Math.max(...p.map(q=>q.x)),minZ:Math.min(...p.map(q=>q.z)),maxZ:Math.max(...p.map(q=>q.z))})}
 base.dispose()
 const clip=(input,axis,value,greater)=>{
  const out=[];if(!input.length)return out
  for(let i=0;i<input.length;i++){
   const a=input[i],b=input[(i+1)%input.length],inside=q=>greater?q[axis]>=value:q[axis]<=value,ia=inside(a),ib=inside(b)
   if(ia)out.push(a)
   if(ia!==ib){const t=(value-a[axis])/(b[axis]-a[axis]);out.push({x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t})}
  }
  return out
 }
 const positions=[],uv=[],indices=[]
 // Share regular vertices at the contact field's four-unit resolution.
 // Keep the exact clipped triangles at the shore and deck boundaries.
 const lattice=new Int32Array((nx+1)*(nz+1)).fill(-1)
 const corner=(i,j)=>{
  const k=j*(nx+1)+i
  if(lattice[k]>=0)return lattice[k]
  lattice[k]=positions.length/3
  positions.push(i*dx,0,j*dz);uv.push(i/nx,j/nz)
  return lattice[k]
 }
 const emit=polygon=>{
  for(let k=1;k<polygon.length-1;k++){
   const a=polygon[0],b=polygon[k],c=polygon[k+1],signed=(b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x)
   if(Math.abs(signed)<.00001)continue
   for(const p of signed<0?[a,b,c]:[a,c,b]){indices.push(positions.length/3);positions.push(p.x,0,p.z);uv.push(p.x/W,p.z/H)}
  }
 }
 for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){
  const x=i*dx,z=j*dz
  if(!edgeCells.has(j*nx+i)){
   // Adjacent water polygons share a mathematical boundary, not a strip of
   // land. Require nonzero area clearance before emitting a whole snow cell.
   if(coastalWalkable({x:x+dx*.5,y:z+dz*.5},.01)){
    const a=corner(i,j),b=corner(i,j+1),c=corner(i+1,j+1),d=corner(i+1,j)
    indices.push(a,b,c,a,c,d)
   }
   continue
  }
  for(const t of triangles){
   if(t.maxX<x||t.minX>x+dx||t.maxZ<z||t.minZ>z+dz)continue
   emit(clip(clip(clip(clip(t.p,'x',x,true),'x',x+dx,false),'z',z,true),'z',z+dz,false))
  }
  for(const r of decks){const minX=Math.max(x,r.x),maxX=Math.min(x+dx,r.x+r.w),minZ=Math.max(z,r.z),maxZ=Math.min(z+dz,r.z+r.h);if(maxX>minX&&maxZ>minZ)emit([{x:minX,z:minZ},{x:minX,z:maxZ},{x:maxX,z:maxZ},{x:maxX,z:minZ}])}
 }
 const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geometry.setIndex(indices);geometry.computeVertexNormals();geometry.computeBoundingSphere();return geometry
}

export function maskedGround(step=10,excludeDecks=false){
 const nx=Math.ceil(W/step),nz=Math.ceil(H/step),positions=[],uv=[],indices=[]
 for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++){positions.push(i/nx*W,0,j/nz*H);uv.push(i/nx,j/nz)}
 const allowed=(x,z)=>{
  if(!coastalWalkable({x,y:z}))return false
  if(excludeDecks){const a=x/W*1000,b=z/H*800;for(const r of [coastalTerrain.bridge,coastalTerrain.dyke])if(a>=r.x&&a<=r.x+r.w&&b>=r.y&&b<=r.y+r.h)return false}
  return true
 }
 for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){
  const x0=i/nx*W,x1=(i+1)/nx*W,z0=j/nz*H,z1=(j+1)/nz*H,a=j*(nx+1)+i,b=a+nx+1
  if(allowed(x0,z0)&&allowed(x0,z1)&&allowed(x1,z0))indices.push(a,b,a+1)
  if(allowed(x1,z0)&&allowed(x0,z1)&&allowed(x1,z1))indices.push(a+1,b,b+1)
 }
 const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geometry.setIndex(indices);geometry.computeVertexNormals();geometry.computeBoundingSphere();return geometry
}
export function coastalWalls(step=12){
 return coastalShoreGeometry(step)
}

/** Broad quarry plates; every raised vertex stays in an existing blocker. */
export function outcropGeometry(rocks){
 return coastalRockGeometry(rocks)
}
export function rectWorld(r){const p=coastalToWorld(r.x,r.y);return {x:p.x,z:p.y,w:r.w*W/1000,h:r.h*H/800}}
export function coastDistanceTexture(){
 const cell=8,columns=Math.ceil(W/cell)+1,rows=Math.ceil(H/cell)+1,bytes=new Uint8Array(columns*rows*4)
 for(let j=0;j<rows;j++)for(let i=0;i<columns;i++){
  const x=i*cell,z=j*cell,land=coastalWalkable({x,y:z});let foam=0
  if(!land)for(const [a,b]of [[16,0],[-16,0],[0,16],[0,-16],[28,18],[-28,-18]])if(coastalWalkable({x:x+a,y:z+b}))foam=Math.max(foam,1-Math.hypot(a,b)/45)
  const k=(j*columns+i)*4;bytes[k]=land?255:0;bytes[k+1]=Math.round(foam*255);bytes[k+3]=255
 }
 const t=new T.DataTexture(bytes,columns,rows,T.RGBAFormat);t.minFilter=t.magFilter=T.LinearFilter;t.needsUpdate=true;return t
}
