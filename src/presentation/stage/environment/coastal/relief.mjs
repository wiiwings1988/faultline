import * as T from 'three'
import {W,H,coastalTerrain,coastalToWorld,coastalWalkable,mapLayout} from '../../../../domain/shared.ts'
import {wave,seeded,smooth} from '../terrain/surface.ts'

export const coastalSeaLevel=-42
// Forge's historical vertex colours were numeric RGB values, without an
// sRGB-to-linear conversion. Preserve that data instead of darkening it twice.
const legacyColor=hex=>new T.Color().setRGB((hex>>16&255)/255,(hex>>8&255)/255,(hex&255)/255)

// This is the public land outline, including the lagoon's open outlet. The
// bridge and dyke remain separate Y=0 decks above the rejected water shape.
export function coastalOutline(){
 const {island,lagoon,outlet}=coastalTerrain,left=outlet.x,right=outlet.x+outlet.w
 const hit=x=>{
  let found
  island.forEach((a,i)=>{const b=island[(i+1)%island.length];if(a.x===b.x||x<Math.min(a.x,b.x)||x>Math.max(a.x,b.x))return;const y=a.y+(b.y-a.y)*(x-a.x)/(b.x-a.x);if(y>=outlet.y&&(!found||y>found.y))found={i,x,y}})
  return found
 }
 const a=hit(right),b=hit(left)
 if(!a||!b||a.i!==b.i)throw Error('Coastal outlet must meet one southern shore segment')
 const near=(x,y)=>lagoon.reduce((best,p,i)=>Math.hypot(p.x-x,p.y-y)<Math.hypot(lagoon[best].x-x,lagoon[best].y-y)?i:best,0)
 const first=near(right,outlet.y),last=near(left,outlet.y),points=[]
 island.forEach((p,i)=>{points.push(p);if(i===a.i){points.push(a);for(let j=first;;j=(j+lagoon.length-1)%lagoon.length){points.push(lagoon[j]);if(j===last)break}points.push(b)}})
 return points.map(p=>coastalToWorld(p.x,p.y))
}

const outline=coastalOutline(),edges=[]
let perimeter=0
outline.forEach((a,i)=>{
 const b=outline[(i+1)%outline.length],dx=b.x-a.x,dz=b.y-a.y,length=Math.hypot(dx,dz)
 edges.push({a,b,dx,dz,length,start:perimeter,nx:dz/length,nz:-dx/length});perimeter+=length
})
function boundary(x,z){
 let inside=false,distance=Infinity,nearest
 for(const e of edges){
  const {a,b,dx,dz}=e
  if((a.y>z)!==(b.y>z)&&x<(b.x-a.x)*(z-a.y)/(b.y-a.y)+a.x)inside=!inside
  const u=Math.max(0,Math.min(1,((x-a.x)*dx+(z-a.y)*dz)/(e.length*e.length))),qx=a.x+u*dx,qz=a.y+u*dz,d=Math.hypot(x-qx,z-qz)
  if(d<distance){distance=d;nearest={x:qx,z:qz,u,edge:e}}
 }
 return {...nearest,distance:inside?-distance:distance}
}

/** The 03.3 grotto recipe, measured outwards from the authoritative coast.
 * Multi-scale erosion produces continuous slopes and seams, not equal-height
 * rings. Northern rejected water carries the old rear-wall mass. Walkable
 * land and both crossing decks retain the simulation's Y=0 surface. */
export function coastalReliefHeight(x,z){
 const q=boundary(x,z),d=q.distance
 if(d<=.0001)return 0
 const a=wave(12,x/95,z/72),b=wave(69,x/40,z/41),c=wave(6,x/13,z/19),e=wave(7,x/4,z/5)
 const fall=-Math.min(1,d/10)*(4.5+d*(1.1+a)+7*b+25*c+8*e)
 const north=(1-smooth(H*.055,H*.145,q.z))*smooth(.1,.6,-q.edge.nz)*smooth(W*.08,W*.20,q.x)*(1-smooth(W*.80,W*.92,q.x))
 if(north<=0||coastalWalkable({x,y:z}))return fall
 const rise=smooth(0,31,d)*(4+(a-.35)*21+b*20+c*17+e*9+Math.min(d*.44,82)*(.45+b*1.45))
 const wall=rise*(1-smooth(92,190,d))+fall*smooth(92,190,d)
 return fall+(wall-fall)*north
}

class Builder {
 p=[];n=[];c=[];ix=[]
 face(points,tone,normal){
  if(points.length<3)return
  const color=tone instanceof T.Color?tone:new T.Color(tone),base=this.p.length/3
  const N=normal??new T.Vector3().subVectors(new T.Vector3(...points[1]),new T.Vector3(...points[0])).cross(new T.Vector3().subVectors(new T.Vector3(...points[2]),new T.Vector3(...points[0]))).normalize()
  for(const p of points){this.p.push(...p);this.n.push(N.x,N.y,N.z);this.c.push(color.r,color.g,color.b)}
  for(let j=1;j<points.length-1;j++)this.ix.push(base,base+j,base+j+1)
 }
 geometry(){const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(this.p,3));g.setAttribute('normal',new T.Float32BufferAttribute(this.n,3));g.setAttribute('color',new T.Float32BufferAttribute(this.c,3));g.setIndex(this.ix);g.computeBoundingSphere();return g}
}

// Clip the original height-field mesh at the exact public coast. Geometry is
// dense around erosion, while the submerged apron disappears below the sea.
export function coastalShoreGeometry(step=10){
 const margin=230,shape=new T.Shape([[-margin,-margin],[W+margin,-margin],[W+margin,H+margin],[-margin,H+margin]].map(([x,z])=>new T.Vector2(x,-z)))
 shape.holes.push(new T.Path(outline.map(p=>new T.Vector2(p.x,-p.y))))
 const flat=new T.ShapeGeometry(shape).rotateX(-Math.PI/2),pos=flat.attributes.position,idx=flat.index
 const p=[],n=[],c=[],uv=[],indices=[],known=new Map()
 const clip=(input,axis,value,greater)=>{
  const out=[]
  for(let i=0;i<input.length;i++){
   const a=input[i],b=input[(i+1)%input.length],ia=greater?a[axis]>=value:a[axis]<=value,ib=greater?b[axis]>=value:b[axis]<=value
   if(ia)out.push(a)
   if(ia!==ib){const u=(value-a[axis])/(b[axis]-a[axis]);out.push({x:a.x+(b.x-a.x)*u,z:a.z+(b.z-a.z)*u})}
  }
  return out
 }
 const vertex=q=>{
  const key=Math.round(q.x*10000)+':'+Math.round(q.z*10000)
  if(known.has(key))return known.get(key)
  const i=p.length/3,h=coastalReliefHeight(q.x,q.z),u=2.4
  const normal=new T.Vector3(coastalReliefHeight(q.x-u,q.z)-coastalReliefHeight(q.x+u,q.z),u*2,coastalReliefHeight(q.x,q.z-u)-coastalReliefHeight(q.x,q.z+u)).normalize()
  const tone=new T.Color().setRGB(.80+.12*wave(18,q.x/22,q.z/19),.8,.8)
  p.push(q.x,h-.12,q.z);n.push(normal.x,normal.y,normal.z);c.push(tone.r,tone.g,tone.b);uv.push(q.x/W,q.z/H);known.set(key,i);return i
 }
 const emit=polygon=>{
  if(polygon.length<3)return
  // Entirely submerged cells need no rendered seabed. Its open edge is below
  // even the highest surface waves, so it cannot leave a visible coastline gap.
  if(polygon.every(q=>coastalReliefHeight(q.x,q.z)<coastalSeaLevel-14))return
  for(let j=1;j<polygon.length-1;j++){
   const a=polygon[0],b=polygon[j],d=polygon[j+1],signed=(b.x-a.x)*(d.z-a.z)-(b.z-a.z)*(d.x-a.x)
   if(Math.abs(signed)<.00001)continue
   indices.push(...(signed<0?[a,b,d]:[a,d,b]).map(vertex))
  }
 }
 for(let t=0;t<idx.count;t+=3){
  const tri=[0,1,2].map(j=>({x:pos.getX(idx.getX(t+j)),z:pos.getZ(idx.getX(t+j))})),minX=Math.floor(Math.min(...tri.map(q=>q.x))/step)*step,maxX=Math.max(...tri.map(q=>q.x)),minZ=Math.floor(Math.min(...tri.map(q=>q.z))/step)*step,maxZ=Math.max(...tri.map(q=>q.z))
  for(let z=minZ;z<maxZ;z+=step)for(let x=minX;x<maxX;x+=step){
   const poly=clip(clip(clip(clip(tri,'x',x,true),'x',x+step,false),'z',z,true),'z',z+step,false)
   emit(poly)
  }
 }
 flat.dispose()
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setAttribute('normal',new T.Float32BufferAttribute(n,3));g.setAttribute('color',new T.Float32BufferAttribute(c,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(indices);g.computeBoundingSphere();return g
}

// Original Forge rock construction, broadened into tilted, fractured masses.
// Every vertex of a map outcrop is clipped back into its real blocking disk.
function rock(builder,rnd,x,y,z,r,h,{disk,aspect=1,yaw=0}={}){
 const sides=5+Math.floor(rnd()*3),phase=rnd()*5,dx=(rnd()-.5)*r*.55,dz=(rnd()-.5)*r*.35,rings=[],ca=Math.cos(yaw),sa=Math.sin(yaw)
 const color=legacyColor([0x46505e,0x55565d,0x625c5d,0x49515c,0x6a6766][Math.floor(rnd()*5)])
 const jitter=Array.from({length:sides},()=>.76+rnd()*.23)
 for(let band=0;band<5;band++){
  const level=[0,.22,.45,.75,1][band],spread=[1,.98,.94,.79,.83][band],ring=[]
  for(let j=0;j<sides;j++){
   const a=phase+j*Math.PI*2/sides,u=Math.cos(a)*r*spread*jitter[j],v=Math.sin(a)*r*aspect*spread*jitter[j]
   let X=x+u*ca-v*sa+dx*level,Z=z+u*sa+v*ca+dz*level
   if(disk){const d=Math.hypot(X-disk.x,Z-disk.y),limit=disk.r*.976;if(d>limit){X=disk.x+(X-disk.x)/d*limit;Z=disk.y+(Z-disk.y)/d*limit}}
   const broken=band===0?0:level*(.11*Math.sin(a*2.1+j)+.06*Math.cos(j*3.8+x))
   ring.push([X,y+h*(level+broken),Z])
  }
  rings.push(ring)
 }
 for(let band=0;band<4;band++)for(let j=0;j<sides;j++){
  const k=(j+1)%sides,tone=color.clone().multiplyScalar((band===1?.72:1)*(.83+rnd()*.24))
  builder.face([rings[band][j],rings[band+1][j],rings[band+1][k],rings[band][k]],tone)
 }
 builder.face([...rings[4]].reverse(),color.clone().multiplyScalar(1.13))
}
// Trace only exposed circular arcs. Intersections are explicit vertices, so
// chords stay INSIDE the public disk union, including its concave joins.
// The small inset absorbs Float32 rounding at an authoritative blocker edge.
function rockUnionLoops(rocks){
 const circles=rocks.map(p=>({...p,r:Math.max(1,p.r-.45)})),tau=Math.PI*2,arcs=[]
 const key=p=>Math.round(p.x*10000)+':'+Math.round(p.z*10000)
 circles.forEach((p,index)=>{
  const angles=[0,tau];let covered=false
  for(const [j,q]of circles.entries()){
   if(j===index)continue
   const d=Math.hypot(q.x-p.x,q.y-p.y)
   if(d+p.r<=q.r+.000001&&(p.r<q.r||j<index)){covered=true;break}
   if(d<=Math.abs(p.r-q.r)||d>=p.r+q.r)continue
   const angle=Math.atan2(q.y-p.y,q.x-p.x),offset=Math.acos(Math.max(-1,Math.min(1,(p.r*p.r+d*d-q.r*q.r)/(2*p.r*d))))
   for(const a of [angle-offset,angle+offset])angles.push((a%tau+tau)%tau)
  }
  if(covered)return
  angles.sort((a,b)=>a-b)
  const sorted=angles.filter((a,i)=>!i||a-angles[i-1]>.0000001)
  for(let i=1;i<sorted.length;i++){
   const a=sorted[i-1],e=sorted[i],mid=(a+e)*.5,x=p.x+Math.cos(mid)*p.r,z=p.y+Math.sin(mid)*p.r
   if(circles.some((q,j)=>j!==index&&Math.hypot(x-q.x,z-q.y)<q.r-.000001))continue
   const count=Math.max(1,Math.ceil((e-a)*p.r/4)),points=[]
   for(let j=0;j<=count;j++){const angle=a+(e-a)*j/count;points.push({x:p.x+Math.cos(angle)*p.r,z:p.y+Math.sin(angle)*p.r})}
   arcs.push({points,start:key(points[0]),end:key(points.at(-1)),used:false})
  }
 })
 const starts=new Map()
 for(const arc of arcs){const list=starts.get(arc.start)??[];list.push(arc);starts.set(arc.start,list)}
 const loops=[]
 for(const first of arcs){
  if(first.used)continue
  const points=[];let arc=first
  for(let count=0;count<=arcs.length;count++){
   arc.used=true;points.push(...arc.points.slice(0,-1))
   if(arc.end===first.start){loops.push(points);break}
   const next=starts.get(arc.end)?.find(a=>!a.used)
   if(!next)throw Error('Cannot close public rock union contour')
   arc=next
  }
 }
 return loops
}
function rockField(x,z,rocks){
 let depth=-Infinity,radius=1
 for(const p of rocks){const d=p.r-.45-Math.hypot(x-p.x,z-p.y);if(d>depth){depth=d;radius=p.r}}
 if(depth<=0)return 0
 // These are the original grotto wavelengths. The signed distance now comes
 // from the entire blocking union, so touching circles form one eroded ridge.
 const a=wave(12,x/95,z/72),b=wave(69,x/40,z/41),c=wave(6,x/13,z/19),e=wave(7,x/4,z/5)
 const edge=smooth(0,13,depth),size=.60+.40*Math.min(1,radius/75)
 let height=(9+(a-.28)*24+b*26+c*20+e*7+Math.min(depth*.65,86)*(.45+b*1.15))*size
 // Inclined bedding survives between differently sized noise features. These
 // ledges follow the height field; no whole disk receives a single flat cap.
 const tilt=x*.035+z*.060,level=(height+tilt)/10.5,f=level-Math.floor(level)
 height=Math.floor(level)*10.5+smooth(.27,.83,f)*10.5-tilt
 const cut=1-smooth(.025,.12,Math.abs(wave(77,x/31,(z+x*.18)/36)-.5))
 height-=cut*(3+10*smooth(5,65,depth))
 return Math.max(0,height)*edge
}
/** Same continuous bedrock field as the mesh; excludes small loose chips. */
export function coastalRockHeight(x,z,rocks=mapLayout('coastal').rocks){return rockField(x,z,rocks)}
export function coastalRockGeometry(rocks=mapLayout('coastal').rocks){
 const b=new Builder(),rnd=seeded(734),step=6,loops=rockUnionLoops(rocks),known=new Map()
 const area=ring=>ring.reduce((s,p,i)=>{const q=ring[(i+1)%ring.length];return s+p.x*q.z-q.x*p.z},0)*.5
 const contains=(ring,q)=>{let inside=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const a=ring[j],d=ring[i];if((a.z>q.z)!==(d.z>q.z)&&q.x<(d.x-a.x)*(q.z-a.z)/(d.z-a.z)+a.x)inside=!inside}return inside}
 const outer=loops.filter(p=>area(p)>0),holes=loops.filter(p=>area(p)<0)
 const shapes=outer.map(ring=>{
  const shape=new T.Shape(ring.map(p=>new T.Vector2(p.x,-p.z)))
  for(const hole of holes)if(contains(ring,hole[0]))shape.holes.push(new T.Path(hole.map(p=>new T.Vector2(p.x,-p.z))))
  return shape
 })
 const flat=new T.ShapeGeometry(shapes).rotateX(-Math.PI/2),pos=flat.attributes.position,idx=flat.index
 const clip=(input,axis,value,greater)=>{
  const out=[]
  for(let i=0;i<input.length;i++){
   const a=input[i],d=input[(i+1)%input.length],ia=greater?a[axis]>=value:a[axis]<=value,id=greater?d[axis]>=value:d[axis]<=value
   if(ia)out.push(a)
   if(ia!==id){const u=(value-a[axis])/(d[axis]-a[axis]);out.push({x:a.x+(d.x-a.x)*u,z:a.z+(d.z-a.z)*u})}
  }
  return out
 }
 const vertex=q=>{
  const key=Math.round(q.x*10000)+':'+Math.round(q.z*10000)
  if(known.has(key))return known.get(key)
  const i=b.p.length/3,h=rockField(q.x,q.z,rocks),u=2.5
  const n=new T.Vector3(rockField(q.x-u,q.z,rocks)-rockField(q.x+u,q.z,rocks),2*u,rockField(q.x,q.z-u,rocks)-rockField(q.x,q.z+u,rocks)).normalize()
  const shade=.80+.12*wave(42,q.x/11,q.z/14)
  b.p.push(q.x,h,q.z);b.n.push(n.x,n.y,n.z);b.c.push(shade,.80,.80);known.set(key,i);return i
 }
 const emit=poly=>{
  for(let j=1;j<poly.length-1;j++){
   const a=poly[0],d=poly[j],e=poly[j+1],signed=(d.x-a.x)*(e.z-a.z)-(d.z-a.z)*(e.x-a.x)
   if(Math.abs(signed)<.00001)continue
   b.ix.push(...(signed<0?[a,d,e]:[a,e,d]).map(vertex))
  }
 }
 for(let t=0;t<idx.count;t+=3){
  const tri=[0,1,2].map(j=>({x:pos.getX(idx.getX(t+j)),z:pos.getZ(idx.getX(t+j))})),minX=Math.floor(Math.min(...tri.map(q=>q.x))/step)*step,maxX=Math.max(...tri.map(q=>q.x)),minZ=Math.floor(Math.min(...tri.map(q=>q.z))/step)*step,maxZ=Math.max(...tri.map(q=>q.z))
  for(let z=minZ;z<maxZ;z+=step)for(let x=minX;x<maxX;x+=step)emit(clip(clip(clip(clip(tri,'x',x,true),'x',x+step,false),'z',z,true),'z',z+step,false))
 }
 flat.dispose()
 // Only small, partly buried pieces use Forge. The terrain above is the
 // continuous primary mass, rather than a collection of capped solid columns.
 for(const disk of rocks)for(let j=0;j<Math.max(12,Math.round(disk.r*.28));j++){
  const a=rnd()*Math.PI*2,d=disk.r*(.24+.64*Math.sqrt(rnd())),x=disk.x+Math.cos(a)*d,z=disk.y+Math.sin(a)*d,r=1.9+rnd()*5.4,h=2.5+rnd()*8.5
  rock(b,rnd,x,rockField(x,z,rocks)-h*.55,z,r,h,{disk,aspect:.65+rnd()*.35,yaw:rnd()*Math.PI})
 }
 return b.geometry()
}
function waterDisk(x,z,r){
 if(coastalWalkable({x,y:z}))return false
 for(let j=0;j<10;j++){const a=j*Math.PI/5;if(coastalWalkable({x:x+Math.cos(a)*r,y:z+Math.sin(a)*r}))return false}
 return true
}
export function coastalScreeGeometry(){
 const b=new Builder(),rnd=seeded(23734)
 // Shore rock scale/density follows 03.3. Candidate footprints are wholly in
 // rejected water; broken silhouettes never silently obstruct walkable land.
 for(const edge of edges){
  const count=Math.max(1,Math.round(edge.length/9.5))
  for(let j=0;j<count;j++){
   const u=(j+.12+rnd()*.76)/count,r=2.2+Math.pow(rnd(),1.7)*12,d=r+2+rnd()*23,x=edge.a.x+edge.dx*u+edge.nx*d,z=edge.a.y+edge.dz*u+edge.nz*d
   if(!waterDisk(x,z,r*1.06))continue
   const h=coastalReliefHeight(x,z)
   if(h<coastalSeaLevel-24)continue
   rock(b,rnd,x,h-r*.30,z,r,6+r*1.55,{aspect:.64+rnd()*.38,yaw:rnd()*Math.PI})
  }
 }
 // Low chips are surface detail, below a unit's ankle. The source's mineral
 // work areas stay open; these do not become independent collision objects.
 const map=mapLayout('coastal'),sites=[...map.homes,...map.starts,...map.bays]
 for(let i=0;i<11500;i++){
  const x=rnd()*W,z=rnd()*H
  if(!coastalWalkable({x,y:z},4)||sites.some(p=>Math.hypot(p.x-x,p.y-z)<145)||map.ores.some(p=>Math.hypot(p.x-x,p.y-z)<26)||map.rocks.some(p=>Math.hypot(p.x-x,p.y-z)<p.r+3))continue
  const size=.35+Math.pow(rnd(),3)*2.7,h=size*(.12+rnd()*.17),tone=legacyColor([0x535960,0x77777a,0x3c434d,0x626365][i%4])
  const a=[x-size,-.03,z],d=[x+size*.8,-.03,z-size*.84],e=[x+size*.5,-.03,z+size],p=[x+.14*size,h,z]
  b.face([a,p,d],tone);b.face([d,p,e],tone);b.face([e,p,a],tone)
 }
 return b.geometry()
}

/** Create once per terrain instance. All resources belong to the caller. */
export function createCoastalRelief({step=10,rocks=mapLayout('coastal').rocks}={}){
 const heightAt=(x,z)=>coastalWalkable({x,y:z})?0:coastalReliefHeight(x,z)
 const rockHeightAt=(x,z)=>coastalRockHeight(x,z,rocks)
 return {shore:coastalShoreGeometry(step),rocks:coastalRockGeometry(rocks),scree:coastalScreeGeometry(),seaLevel:coastalSeaLevel,heightAt,rockHeightAt}
}
