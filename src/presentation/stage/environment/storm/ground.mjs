import * as T from 'three'
import {labRoadCoordinates} from '../../../../domain/shared.ts'
import {smooth} from '../terrain/surface.ts'
import {makeStormMaterials} from './materials.mjs'
import {StormRiver} from './river.mjs'
import {StormSnow} from './ground-snow.mjs'
import {HaulMarks} from './haul-marks.mjs'
import {groundSnow} from '../terrain/snowpack.ts'
export {stormSurfaceSampling} from './materials.mjs'

const STEP=16,BLOCK=64
const byte=v=>Math.round(Math.max(0,Math.min(1,v))*255)
function fieldTexture(bytes,stride,rows){
 const texture=new T.DataTexture(bytes,stride,rows,T.RGBAFormat)
 texture.wrapS=texture.wrapT=T.ClampToEdgeWrapping
 texture.minFilter=texture.magFilter=T.LinearFilter
 texture.needsUpdate=true
 return texture
}
function hardstand(data,stride,rows,point,radius,amount){
 const x=point.x/STEP,z=point.y/STEP,r=radius/STEP
 for(let j=Math.max(0,Math.floor(z-r));j<rows&&j<=z+r;j++){
  for(let i=Math.max(0,Math.floor(x-r));i<stride&&i<=x+r;i++){
   const k=(j*stride+i)*4+3,d=Math.hypot(i-x,j-z)
   data[k]=Math.max(data[k],byte(amount*(1-smooth(.45*r,r,d))))
  }
 }
}

// Sample once. Neighbouring mesh blocks share the exact boundary positions
// and finite-difference normals, including their shadow silhouettes.
function survey({fieldAt,layout,vents},stride,rows){
 // Keep only the scalars shared across block borders. At maximum size
 // retaining a full query result for each of the million nodes is costly.
 const bed=new Float32Array(stride*rows),flow=new Float32Array(bed.length*2)
 const field=new Uint8Array(bed.length*4),shore=new Uint8Array(field.length)
 const protectedVertex=new Uint8Array(bed.length)
 const deck=layout.id==='lab'?new Float32Array(bed.length):null
 const level=fieldAt(0,0).water
 for(let z=0;z<rows;z++)for(let x=0;x<stride;x++){
  const i=z*stride+x,k=i*4
  const p=fieldAt(x*STEP,z*STEP)
  bed[i]=p.bed
  // The deck replaces the soil. Tuck its boundary under the model and
  // retain the surveyed surface for contact, weather and navigation.
  if(deck){
    deck[i]=labRoadCoordinates(x*STEP,z*STEP).inset
    bed[i]-=8*smooth(4,14,deck[i])
  }
  protectedVertex[i]=Number(p.walk||p.ramp)
  flow[i*2]=p.flowX
  flow[i*2+1]=p.flowZ
  field[k]=byte(p.grass)
  field[k+1]=byte(p.rock)
  field[k+2]=byte((p.bed+64)/320)
  field[k+3]=p.ramp?115:0
  // RainImpacts reads land in R and elevation in B. G is the wash zone.
  shore[k]=p.bed>=p.water?255:0
  shore[k+1]=byte(1-smooth(0,23,Math.abs(p.bed-p.water)))
  shore[k+2]=byte((Math.max(p.water,p.bed)+64)/320)
  shore[k+3]=255
 }
 for(const p of layout.starts)hardstand(field,stride,rows,p,204,.87)
 for(const p of layout.bays)hardstand(field,stride,rows,p,157,.76)
 for(const p of layout.ores)hardstand(field,stride,rows,p,79,.36)
 for(const p of vents)hardstand(field,stride,rows,p,76,.63)
 return {bed,flow,level,stride,rows,deck,protectedVertex,field:fieldTexture(field,stride,rows),shore:fieldTexture(shore,stride,rows)}
}

// A full triangle of clearance between a lifted vertex and traversable
// cells protects selection rings at cliff lips. Both sides of block seams
// consult the same neighbours. Taper to zero at the water and on steep rock.
function driftRoom(data,x,z,up){
 const {stride,rows,protectedVertex,level,bed}=data
 const i=z*stride+x
 if(protectedVertex[i]||bed[i]<=level+6||up<.43)return 0
 let room=1
 for(let j=Math.max(0,z-2);j<=Math.min(rows-1,z+2);j++){
  for(let k=Math.max(0,x-2);k<=Math.min(stride-1,x+2);k++){
   if(!protectedVertex[j*stride+k])continue
   if(Math.max(Math.abs(j-z),Math.abs(k-x))<=1)return 0
   room=.32
  }
 }
 return room*smooth(.43,.9,up)*smooth(6,29,bed[i]-level)
}

function geometry(positions,normals,indices){
 const shape=new T.BufferGeometry()
 shape.setAttribute('position',new T.BufferAttribute(positions,3))
 shape.setAttribute('normal',new T.BufferAttribute(normals,3))
 shape.setIndex(new T.BufferAttribute(Uint16Array.from(indices),1))
 shape.computeBoundingSphere()
 return shape
}
function section(root,shape,material,name,castShadow){
 const mesh=new T.Mesh(shape,material)
 mesh.name=name
 mesh.castShadow=castShadow
 mesh.receiveShadow=true
 mesh.matrixAutoUpdate=false
 mesh.updateMatrix()
 root.add(mesh)
 return mesh
}
function block(root,data,X,Z,soil,water,depthMaterial){
 const {bed,flow:velocity,level,stride,rows}=data
 const n=Math.min(BLOCK+1,stride-X),m=Math.min(BLOCK+1,rows-Z)
 const count=n*m,land=[],channel=[]
 const positions=new Float32Array(count*3),normals=new Float32Array(count*3)
 const room=new Float32Array(count)
 const at=(x,z)=>bed[Math.max(0,Math.min(rows-1,z))*stride+Math.max(0,Math.min(stride-1,x))]
 for(let j=0;j<m;j++)for(let i=0;i<n;i++){
  const a=j*n+i,k=a*3,x=X+i,z=Z+j,h=bed[z*stride+x]
  positions[k]=x*STEP
  positions[k+1]=h
  positions[k+2]=z*STEP
  const dx=at(x-1,z)-at(x+1,z),dz=at(x,z-1)-at(x,z+1)
  const length=Math.hypot(dx,STEP*2,dz)
  normals[k]=dx/length
  normals[k+1]=STEP*2/length
  normals[k+2]=dz/length
  room[a]=driftRoom(data,x,z,normals[k+1])
  if(i===n-1||j===m-1)continue
  // Only discard fully covered quads. This opens the full-depth shaft
  // without cutting a staircase of holes along the rotated outer edge.
  if(data.deck){
    const k=z*stride+x,d=data.deck
    if(Math.min(d[k],d[k+1],d[k+stride],d[k+stride+1])>1)continue
  }
  // This diagonal is also used by the height query and the pointer ray.
  const b=a+n,e=at(x+1,z),s=at(x,z+1),se=at(x+1,z+1)
  const highest=Math.max(h,e,s,se),lowest=Math.min(h,e,s,se)
  // Allow more overlap than the maximum wind displacement. The shared
  // depth buffer cuts the irregular shoreline, without a separate decal.
  if(highest>=level-7)land.push(a,b,a+1,a+1,b,b+1)
  if(lowest<=level+7)channel.push(a,b,a+1,a+1,b,b+1)
 }
 if(land.length){
  const terrace=geometry(positions,normals,land)
  terrace.setAttribute('driftRoom',new T.BufferAttribute(room,1))
  terrace.boundingSphere.radius+=30
  const terraceMesh=section(root,terrace,soil,'storm.terrace',true)
  if(depthMaterial)terraceMesh.customDepthMaterial=depthMaterial
 }
 if(!channel.length)return
 const surface=new Float32Array(count*3),up=new Float32Array(count*3)
 const flow=new Float32Array(count*4)
 for(let j=0;j<m;j++)for(let i=0;i<n;i++){
  const x=X+i,z=Z+j,p=z*stride+x,k=j*n+i
  surface[k*3]=x*STEP
  surface[k*3+1]=level
  surface[k*3+2]=z*STEP
  up[k*3+1]=1
  const depth=level-bed[p]
  flow[k*4]=velocity[p*2]
  flow[k*4+1]=velocity[p*2+1]
  flow[k*4+2]=depth
  flow[k*4+3]=smooth(0,34,depth)
 }
 const sheet=geometry(surface,up,channel)
 sheet.setAttribute('current',new T.BufferAttribute(flow,4))
 sheet.boundingSphere.radius+=7
 section(root,sheet,water,'storm.river',false)
}

const APRON_RINGS=[0,16,32,56,88,128,176,232,296,368,448,536,632,736]

function buildOuterBorderApron(root,data,size,soil,water,depthMaterial){
 const {bed,flow:velocity,level,stride,rows}=data
 const W=size.width,H=size.height
 const atCell=(ix,iz)=>bed[Math.max(0,Math.min(rows-1,iz))*stride+Math.max(0,Math.min(stride-1,ix))]
 const sampleBed=(px,pz)=>{
  const gx=Math.max(0,Math.min(stride-1,px/STEP)),gz=Math.max(0,Math.min(rows-1,pz/STEP))
  const x0=Math.floor(gx),z0=Math.floor(gz)
  const x1=Math.min(stride-1,x0+1),z1=Math.min(rows-1,z0+1)
  const fx=gx-x0,fz=gz-z0
  const a=atCell(x0,z0)*(1-fx)+atCell(x1,z0)*fx
  const b=atCell(x0,z1)*(1-fx)+atCell(x1,z1)*fx
  return a*(1-fz)+b*fz
 }
 const sampleFlow=(px,pz)=>{
  const ix=Math.max(0,Math.min(stride-1,Math.round(px/STEP)))
  const iz=Math.max(0,Math.min(rows-1,Math.round(pz/STEP)))
  const p=(iz*stride+ix)*2
  return [velocity[p],velocity[p+1]]
 }
 const heightAt=(wx,wz)=>{
  const cx=Math.max(0,Math.min(W,wx)),cz=Math.max(0,Math.min(H,wz))
  const outDist=Math.hypot(wx-cx,wz-cz)
  if(outDist===0)return atCell(Math.round(cx/STEP),Math.round(cz/STEP))
  const spread=Math.min(192,outDist*.45)
  const h0=sampleBed(cx,cz)
  const hA=sampleBed(Math.max(0,Math.min(W,cx-spread)),Math.max(0,Math.min(H,cz-spread)))
  const hB=sampleBed(Math.max(0,Math.min(W,cx+spread)),Math.max(0,Math.min(H,cz+spread)))
  const base=.5*h0+.25*(hA+hB)
  const t=smooth(0,112,outDist)
  const ridge=16*Math.sin(wx*.0067+wz*.0049)*Math.cos(wx*.0039-wz*.0077)+8*Math.sin(wx*.0173-wz*.0141)
  if(base<level-1.5)return Math.min(level-2,base+t*ridge*.28)
  return base+t*(ridge+smooth(48,480,outDist)*20)
 }
 const normalAt=(wx,wz)=>{
  if(wx>=0&&wx<=W&&wz>=0&&wz<=H){
   const ix=Math.round(wx/STEP),iz=Math.round(wz/STEP)
   const dx=atCell(ix-1,iz)-atCell(ix+1,iz),dz=atCell(ix,iz-1)-atCell(ix,iz+1)
   const len=Math.hypot(dx,STEP*2,dz)
   return [dx/len,STEP*2/len,dz/len]
  }
  const dx=heightAt(wx-STEP,wz)-heightAt(wx+STEP,wz)
  const dz=heightAt(wx,wz-STEP)-heightAt(wx,wz+STEP)
  const len=Math.hypot(dx,STEP*2,dz)
  return [dx/len,STEP*2/len,dz/len]
 }
 const emitStrip=(xs,zs,tag)=>{
  const n=xs.length,m=zs.length,count=n*m
  const positions=new Float32Array(count*3),normals=new Float32Array(count*3),heights=new Float32Array(count)
  const room=new Float32Array(count),land=[],channel=[]
  for(let j=0;j<m;j++)for(let i=0;i<n;i++){
   const a=j*n+i,k=a*3,wx=xs[i],wz=zs[j]
   const h=heights[a]=heightAt(wx,wz)
   const [nx,ny,nz]=normalAt(wx,wz)
   positions[k]=wx;positions[k+1]=h;positions[k+2]=wz
   normals[k]=nx;normals[k+1]=ny;normals[k+2]=nz
   const cx=Math.max(0,Math.min(W,wx)),cz=Math.max(0,Math.min(H,wz))
   const outDist=Math.hypot(wx-cx,wz-cz)
   room[a]=outDist===0
    ?driftRoom(data,Math.round(cx/STEP),Math.round(cz/STEP),ny)
    :smooth(24,96,outDist)*smooth(.43,.9,ny)*smooth(6,29,h-level)
  }
  for(let j=0;j<m-1;j++)for(let i=0;i<n-1;i++){
   const a=j*n+i,b=a+n
   const h=heights[a],e=heights[a+1],s=heights[b],se=heights[b+1]
   const highest=Math.max(h,e,s,se),lowest=Math.min(h,e,s,se)
   if(highest>=level-7)land.push(a,b,a+1,a+1,b,b+1)
   if(lowest<=level+7)channel.push(a,b,a+1,a+1,b,b+1)
  }
  if(land.length){
   const skirt=geometry(positions,normals,land)
   skirt.setAttribute('driftRoom',new T.BufferAttribute(room,1))
   skirt.boundingSphere.radius+=30
   const apronMesh=section(root,skirt,soil,'storm.apron.'+tag,false)
   if(depthMaterial)apronMesh.customDepthMaterial=depthMaterial
  }
  if(channel.length){
   const surface=new Float32Array(count*3),up=new Float32Array(count*3),flow=new Float32Array(count*4)
   for(let j=0;j<m;j++)for(let i=0;i<n;i++){
    const a=j*n+i,wx=xs[i],wz=zs[j],depth=level-heights[a]
    const [fx,fz]=sampleFlow(wx,wz)
    surface[a*3]=wx;surface[a*3+1]=level;surface[a*3+2]=wz
    up[a*3+1]=1
    flow[a*4]=fx;flow[a*4+1]=fz;flow[a*4+2]=depth;flow[a*4+3]=smooth(0,34,depth)
   }
   const sheet=geometry(surface,up,channel)
   sheet.setAttribute('current',new T.BufferAttribute(flow,4))
   sheet.boundingSphere.radius+=7
   section(root,sheet,water,'storm.river.apron.'+tag,false)
  }
 }
 const negRings=[...APRON_RINGS].reverse().slice(0,-1).map(d=>-d)
 const posRingsX=APRON_RINGS.slice(1).map(d=>W+d)
 const posRingsZ=APRON_RINGS.slice(1).map(d=>H+d)
 const innerXs=Array.from({length:stride},(_,i)=>i*STEP)
 const innerZs=Array.from({length:rows},(_,j)=>j*STEP)
 const fullXs=[...negRings,...innerXs,...posRingsX]
 for(let start=0;start<fullXs.length-1;start+=256){
  const sliceXs=fullXs.slice(start,Math.min(fullXs.length,start+257))
  emitStrip(sliceXs,[...negRings,0],'north.'+start)
  emitStrip(sliceXs,[H,...posRingsZ],'south.'+start)
 }
 for(let start=0;start<rows;start+=256){
  const sliceZs=innerZs.slice(start,Math.min(rows,start+256)+1)
  emitStrip([...negRings,0],sliceZs,'west.'+start)
  emitStrip([W,...posRingsX],sliceZs,'east.'+start)
 }
}

export class StormGround {
 constructor(parent,{wind,coastal,region,size}){
  this.root=new T.Group()
  this.root.name='storm.ground'
  this.region=region
  const cols=size.width/STEP,rows=size.height/STEP
  const data=survey(region,cols+1,rows+1)
  this.seaLevel=data.level
  this.shoreMask=data.shore
  this.snow=new StormSnow(size)
  const {uniforms,soil,rock,depth}=makeStormMaterials(coastal,data.field,this.snow,size,region.layout.id==='storm')
  this.depthMaterial=depth
  this.uniforms=uniforms
  this.rockMaterial=rock
  this.soilMaterial=soil
  this.river=new StormRiver(data.shore,wind,size)
  for(let z=0;z<rows;z+=BLOCK)for(let x=0;x<cols;x+=BLOCK){
   block(this.root,data,x,z,soil,this.river.material,depth)
  }
  buildOuterBorderApron(this.root,data,size,soil,this.river.material,depth)
  parent.add(this.root)
  this.root.updateMatrixWorld(true)
  this.root.matrixAutoUpdate=false
  this.root.matrixWorldAutoUpdate=false
 }
 prepareIndustrial(){
  this.marks??=new HaulMarks(this.region)
 }
 setIndustrial(enabled){
  const u=this.uniforms
  if(!u.industrialStrength)return
  u.industrialStrength.value=enabled?1:0
  if(enabled)this.prepareIndustrial()
  else {
   u.industrialRain.value=0
   this.marks?.stop()
  }
 }
 update(time,settings={},poses=[],camera){
  const intensity=settings.intensity??.75
  const blend=settings.weatherBlend
  const depth=T.MathUtils.clamp(groundSnow(settings),0,1.5)
  const falling=blend?blend.snow:(settings.weather==='snow'?intensity:0)
  const deposited=settings.snowStored??(depth>0)
  const active=deposited||!!settings.snowBed||(settings.snowDepth===0&&falling>0)
  if(active)this.snow.update(time,falling,poses,camera,deposited?undefined:settings.snowBed)
  else if(this.hadPack)this.snow.reset()
  this.hadPack=active
  this.uniforms.terrainTime.value=time
  this.uniforms.terrainWet.value=blend?blend.surfaceWet:(settings.weather==='rain'?intensity:0)
  if(this.uniforms.industrialStrength?.value){
    this.uniforms.industrialRain.value=blend?blend.rain:this.uniforms.terrainWet.value
    this.marks.update(time,poses)
  }
  this.uniforms.stormPackDepth.value=depth
  this.uniforms.stormPerennial.value=settings.snowBed?1:0
  this.uniforms.coastalSnow.value=smooth(0,.58,depth)
  const angle=(settings.windDirection??-18)*Math.PI/180
  this.uniforms.stormPrevailing.value.set(Math.cos(angle),Math.sin(angle),smooth(0,2,settings.windStrength??.75))
  this.river.update(time,this.uniforms)
 }
 reset(){this.hadPack=false;this.snow.reset();this.marks?.reset()}
 surfaceHeightAt(x,z){return this.region.heightAt(x,z)}
 dispose(){
  if(this.disposed)return
  this.disposed=true
  this.root.removeFromParent()
  this.releaseWarcraft?.()
  for(const mesh of this.root.children)mesh.geometry.dispose()
  this.root.clear()
  this.river.dispose()
  this.marks?.dispose()
  this.snow.dispose()
  this.uniforms.stormField.value.dispose()
  this.shoreMask.dispose()
  this.rockMaterial.dispose()
  this.soilMaterial.dispose()
  this.depthMaterial?.dispose()
 }
}
