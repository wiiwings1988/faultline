// PLACEHOLDER_SC2. World-space M3 emitters. The field camera supplies the
// billboard basis. Trails align with their projected velocity. Type 7 remains
// parallel to the ground. One atlas and two draws cover all visible sites.
import * as T from 'three'
import {RENDER_ORDER} from '../render-order.mjs'

const {lerp}=T.MathUtils
const capacity=1536
const tau=2*Math.PI
const right=new T.Vector3(),up=new T.Vector3()
const origin=new T.Vector3(),velocity=new T.Vector3()
const horizontal=new T.Vector3(1,0,0),depth=new T.Vector3(0,0,-1)
const noise=()=>Math.random()-.5
const pick=range=>lerp(range[0],range[1],Math.random())

function batch(map,additive) {
  const geometry=new T.BufferGeometry()
  const indices=new Uint16Array(capacity*6)
  for(let i=0,j=0;i<capacity;i++){
    const k=4*i
    indices[j++]=k;indices[j++]=k+1;indices[j++]=k+2
    indices[j++]=k+2;indices[j++]=k+1;indices[j++]=k+3
  }
  geometry.setIndex(new T.BufferAttribute(indices,1))
  const dynamic=(name,n)=>{
    const attr=new T.BufferAttribute(new Float32Array(capacity*4*n),n).setUsage(T.DynamicDrawUsage)
    geometry.setAttribute(name,attr)
    return attr
  }
  const position=dynamic('position',3),uv=dynamic('uv',2),color=dynamic('color',4)
  const material=new T.MeshBasicMaterial({
    map,transparent:true,vertexColors:true,toneMapped:false,depthWrite:false,
    blending:additive?T.AdditiveBlending:T.NormalBlending,
  })
  const mesh=new T.Mesh(geometry,material)
  mesh.name=additive?'sc2.work.sparks':'sc2.work.smoke'
  mesh.renderOrder=additive?RENDER_ORDER.VFX_GLOW:RENDER_ORDER.VFX_SMOKE
  mesh.visible=false
  mesh.frustumCulled=false
  mesh.raycast=()=>{}
  const attrs=[position,uv,color]
  return {mesh,position,uv,color,count:0,flush(){
    mesh.visible=this.count>0
    if (!mesh.visible) return
    geometry.setDrawRange(0,this.count*6)
    for(const a of attrs){
      a.clearUpdateRanges()
      a.addUpdateRange(0,this.count*4*a.itemSize)
      a.needsUpdate=true
    }
    this.count=0
  },dispose(){
    mesh.removeFromParent()
    geometry.dispose()
    material.dispose()
  }}
}

function envelope(a,b,c,mid,t) {
  return t<mid ? lerp(a,b,t/mid) : lerp(b,c,(t-mid)/Math.max(.0001,1-mid))
}

function write(batch,item,age,atlas){
  const p=item.emitter,t=age/item.life
  const colors=p.colors,mid=p.middle
  const alpha=envelope(colors[0][3],colors[1][3],colors[2][3],mid[2],t)*item.gain
  if(alpha<.005)return
  const half=envelope(item.a,item.b,item.c,mid[0],t)*item.scale*.5
  if(half<.01)return
  const x=item.x+item.dx*age,y=item.y+item.dy*age+.5*item.g*age*age,z=item.z+item.dz*age
  const axis=p.type===7?horizontal:right,vertical=p.type===7?depth:up
  const stretch=p.type===1?Math.min(12,p.ratio):1
  let angle=item.angle
  if(p.type===1){
    velocity.set(item.dx,item.dy+item.g*age,item.dz)
    angle=Math.atan2(-velocity.dot(axis),velocity.dot(vertical))
  }
  const s=half*Math.sin(angle),c=half*Math.cos(angle)
  const ax=axis.x*c+vertical.x*s,ay=axis.y*c+vertical.y*s,az=axis.z*c+vertical.z*s
  const bx=(vertical.x*c-axis.x*s)*stretch,by=(vertical.y*c-axis.y*s)*stretch,bz=(vertical.z*c-axis.z*s)*stretch
  const rect=atlas.rects[p.texture],f=p.frames
  const phase=t<f[4]?0:2
  const frac=phase===0?t/f[4]:(t-f[4])/(1-f[4])
  const total=rect.cols*rect.rows
  const frame=(item.frame+Math.floor(lerp(f[phase],Math.min(total-1,f[phase+1])+1,frac)))%total
  const cellW=rect.w/rect.cols,cellH=rect.h/rect.rows
  const u=rect.x+frame%rect.cols*cellW,v=rect.y+Math.floor(frame/rect.cols)*cellH
  const left=(u+.5)/atlas.size,top=(v+.5)/atlas.size
  const rightEdge=(u+cellW-.5)/atlas.size,bottom=(v+cellH-.5)/atlas.size
  const r=envelope(colors[0][0],colors[1][0],colors[2][0],mid[1],t)
  const g=envelope(colors[0][1],colors[1][1],colors[2][1],mid[1],t)
  const b=envelope(colors[0][2],colors[1][2],colors[2][2],mid[1],t)
  const k=batch.count++*4
  batch.position.setXYZ(k,x-ax-bx,y-ay-by,z-az-bz)
  batch.position.setXYZ(k+1,x+ax-bx,y+ay-by,z+az-bz)
  batch.position.setXYZ(k+2,x-ax+bx,y-ay+by,z-az+bz)
  batch.position.setXYZ(k+3,x+ax+bx,y+ay+by,z+az+bz)
  batch.uv.setXY(k,left,bottom)
  batch.uv.setXY(k+1,rightEdge,bottom)
  batch.uv.setXY(k+2,left,top)
  batch.uv.setXY(k+3,rightEdge,top)
  for(let j=k;j<k+4;j++)batch.color.setXYZW(j,r,g,b,alpha)
}

export function workerBatches(map,atlas) {
  const smoke=batch(map,false),sparks=batch(map,true)
  const pool=Array.from({length:capacity},()=>({}))
  let count=0
  return {
    meshes:[smoke.mesh,sparks.mesh],
    emit(p,amount,point,rotation,scale,gain,time,delivery=false){
      const rect=atlas.rects[p.texture]
      // Reserve headroom for unloads even during mass construction.
      const limit=delivery?capacity:capacity-160
      amount=Math.min(amount,p.limit,limit-count)
      for(let i=0;i<amount;i++){
        const item=pool[count++]
        const theta=Math.random()*tau
        const rx=Math.cos(theta),rz=Math.sin(theta)
        origin.set(0,0,0)
        if(p.area===1)origin.set(noise()*p.box[0],noise()*p.box[2],noise()*p.box[1])
        else if(p.area===2||p.area===5)origin.set(rx,noise()*2,rz).normalize().multiplyScalar(Math.cbrt(Math.random())*p.radius)
        else if(p.area===4)origin.set(rx,0,rz).multiplyScalar(Math.sqrt(Math.random())*p.radius)
        if(p.direction===1||p.direction===3){
          velocity.copy(origin)
          if(p.direction===3)velocity.y=0
          if(velocity.lengthSq()<.0001)velocity.set(rx,noise()*2,rz)
          velocity.normalize()
        } else {
          velocity.set(noise()*2*p.spread[0],1,noise()*2*p.spread[1]).normalize()
        }
        origin.multiplyScalar(scale).applyQuaternion(rotation).add(point)
        velocity.applyQuaternion(rotation).multiplyScalar(pick(p.speed)*scale)
        item.x=origin.x;item.y=origin.y;item.z=origin.z
        item.dx=velocity.x;item.dy=velocity.y;item.dz=velocity.z
        item.emitter=p;item.g=p.gravity*scale;item.scale=scale
        item.life=pick(p.life);item.at=time;item.gain=gain
        item.angle=p.ratio>1?0:Math.random()*tau
        item.frame=p.randomStart?Math.floor(Math.random()*rect.cols*rect.rows):0
        const f=Math.random(),a=p.sizes[0],b=p.sizes[1]
        item.a=lerp(a[0],b[0],f);item.b=lerp(a[1],b[1],f);item.c=lerp(a[2],b[2],f)
      }
    },
    draw(time,camera){
      if(camera){
        right.setFromMatrixColumn(camera.matrixWorld,0).normalize()
        up.setFromMatrixColumn(camera.matrixWorld,1).normalize()
      }else{
        right.set(1,0,0)
        up.set(0,.766,-.643)
      }
      for(let i=count-1;i>=0;i--){
        const item=pool[i],age=time-item.at
        if(age>=item.life){
          pool[i]=pool[--count]
          pool[count]=item
        }else if(age>=0){
          write(item.emitter.blend===2?sparks:smoke,item,age,atlas)
        }
      }
      smoke.flush()
      sparks.flush()
    },
    reset(){
      count=0
      smoke.mesh.visible=sparks.mesh.visible=false
    },
    dispose(){
      smoke.dispose()
      sparks.dispose()
    },
  }
}
