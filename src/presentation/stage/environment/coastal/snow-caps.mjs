import * as T from 'three'
import {W,H} from '../../../../domain/shared.ts'
import {smooth,wave} from '../terrain/surface.ts'
import {groundSnow} from '../terrain/snowpack.ts'

// Only the upward-facing triangles of the actual rock mesh catch powder.
// Sampling the rendered ledges also includes loose stones and the joins
// between outcrops. Keep the uppermost support wherever faces overlap.
const step=2,stride=Math.ceil(W/step)+1
function rockShelf(rocks){
 const p=rocks.attributes.position,index=rocks.index
 const bed=new Float32Array(stride*(Math.ceil(H/step)+1)),occupied=[]
 for(let i=0;i<index.count;i+=3){
  const a=index.getX(i),b=index.getX(i+1),c=index.getX(i+2)
  const ax=p.getX(a),az=p.getZ(a),ay=p.getY(a)
  const bx=p.getX(b),bz=p.getZ(b),cx=p.getX(c),cz=p.getZ(c)
  const det=(bx-ax)*(cz-az)-(bz-az)*(cx-ax)
  if(det>=-1e-6)continue
  const x0=Math.ceil(Math.min(ax,bx,cx)/step),x1=Math.floor(Math.max(ax,bx,cx)/step)
  const z0=Math.ceil(Math.min(az,bz,cz)/step),z1=Math.floor(Math.max(az,bz,cz)/step)
  for(let z=z0;z<=z1;z++)for(let x=x0;x<=x1;x++){
   const dx=x*step-ax,dz=z*step-az
   const u=(dx*(cz-az)-dz*(cx-ax))/det,v=(dz*(bx-ax)-dx*(bz-az))/det
   if(u<-.00001||v<-.00001||u+v>1.00001)continue
   const k=z*stride+x,h=ay+u*(p.getY(b)-ay)+v*(p.getY(c)-ay)
   if(h<=bed[k])continue
   if(!bed[k])occupied.push(k)
   bed[k]=h
  }
 }
 return {bed,occupied}
}

function makeCaps(rocks,occupiedByProp){
 const {bed,occupied}=rockShelf(rocks)
 const shelf=new Float32Array(bed.length),ids=new Uint32Array(bed.length)
 // Round off the small facets while preserving broad shelves. Steep faces
 // and unsupported edges tuck back inside the rock, closing the snow lip.
 const mean=(a,k,r)=>.4*a[k]+.15*(a[k-r]+a[k+r]+a[k-stride*r]+a[k+stride*r])
 for(const k of occupied)shelf[k]=mean(bed,k,2)
 const vertices=[],colours=[],faces=[],pack=[]
 for(const k of occupied){
  const h=bed[k]
  if(h<4)continue
  const x=(k%stride)*step,z=Math.floor(k/stride)*step
  if(occupiedByProp?.(x,z))continue
  const nx=(shelf[k-3]-shelf[k+3])/(6*step),nz=(shelf[k-3*stride]-shelf[k+3*stride])/(6*step)
  const up=1/Math.hypot(nx,1,nz),level=mean(shelf,k,2)
  const hold=smooth(.46,.89,up)*smooth(10,23,level)
  const load=hold*(5.4+4.2*wave(712,x/24,z/29)+1.3*wave(355,x/7,z/7))
  const shade=.79+.18*hold+.05*wave(623,x/3,z/3)
  ids[k]=vertices.length/3+1
  vertices.push(x,h,z)
  colours.push(shade,shade+.025,.98)
  pack.push(h,level-1.7*(1-hold),load,nx*up,nz*up)
 }
 for(const k of occupied){
  const a=ids[k]-1,b=ids[k+stride]-1,c=ids[k+stride+1]-1,d=ids[k+1]-1
  if(a<0||b<0||c<0||d<0)continue
  if(pack[a*5+2]+pack[b*5+2]+pack[c*5+2]+pack[d*5+2]>0)faces.push(a,b,c,a,c,d)
 }
 const geometry=new T.BufferGeometry()
 geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
 geometry.setAttribute('color',new T.Float32BufferAttribute(colours,3))
 geometry.setIndex(faces)
 geometry.computeBoundingSphere()
 geometry.boundingSphere.radius+=22
 return {geometry,pack:new Float32Array(pack)}
}

/** A single static shell. The stage's colour and shadow passes share the
 * same displaced vertices. Only changes to the settled pack reshape them. */
export class CoastalSnowCaps {
 constructor(root,rockGeometry){
  this.root=root
  this.rocks=rockGeometry
 }
 setBed(rocks,occupiedByProp){
  this.rocks=rocks
  this.occupiedByProp=occupiedByProp
  if(this.mesh){
   this.mesh.removeFromParent()
   this.mesh.geometry.dispose()
   this.mesh.material.dispose()
   this.mesh=this.pack=null
   this.depth=undefined
  }
 }
 update(settings){
  const {windDirection=-18,windStrength=.75}=settings
  const snowDepth=groundSnow(settings)
  if(snowDepth<=0){
   if(this.mesh)this.mesh.visible=false
   return
  }
  if(!this.mesh){
   const {geometry,pack}=makeCaps(this.rocks,this.occupiedByProp)
   const material=new T.MeshStandardMaterial({color:0xc6d2dd,roughness:.95,vertexColors:true})
   material.shadowSide=T.FrontSide
   this.pack=pack
   this.mesh=new T.Mesh(geometry,material)
   this.mesh.name='coastal.rock-snow-caps'
   this.mesh.castShadow=this.mesh.receiveShadow=true
   this.root.add(this.mesh)
  }
  this.mesh.visible=true
  if(this.depth===snowDepth&&this.angle===windDirection&&this.force===windStrength)return
  this.depth=snowDepth;this.angle=windDirection;this.force=windStrength
  const angle=windDirection*Math.PI/180,drift=.42*smooth(0,1.8,windStrength)
  const wx=drift*Math.cos(angle),wz=drift*Math.sin(angle)
  const geometry=this.mesh.geometry,p=geometry.attributes.position,s=this.pack
  for(let i=0,k=0;i<p.count;i++,k+=5){
   const h=s[k],fill=s[k+2]*snowDepth*(1+s[k+3]*wx+s[k+4]*wz)
   // Sheltered hollows fill before exposed knobs. Limit cover over deep
   // cracks so the snow cannot bridge an unsupported face.
   const top=Math.min(s[k+1]+fill-1.05,h+2.1*fill-3,h+19)
   p.setY(i,Math.max(h-5,top))
  }
  p.needsUpdate=true
  geometry.computeVertexNormals()
 }
}
