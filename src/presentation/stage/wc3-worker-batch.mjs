// PLACEHOLDER_WC3. Two depth-tested field meshes for all workers, regardless
// of worker count. A sheet or frame switch only changes four UV pairs.
import * as T from 'three'
import {RENDER_ORDER} from '../render-order.mjs'

const eye=new T.Vector3(0,.643,.766)
const side=new T.Vector3(), xAxis=new T.Vector3(), yAxis=new T.Vector3()
const quad=[new T.Vector3(),new T.Vector3(),new T.Vector3(),new T.Vector3()]
const grid=Array.from({length:9},()=>new T.Vector3())
const tint=new T.Color()

export class WorkerBatch {
  constructor(scene,data,map,additive) {
    this.data=data
    this.limit=additive ? 3072 : 768
    this.count=0
    const geometry=new T.BufferGeometry()
    const indices=new Uint16Array(this.limit*6)
    for(let i=0;i<this.limit;i++){
      const n=i*4
      indices.set([n,n+1,n+2,n,n+2,n+3],i*6)
    }
    geometry.setIndex(new T.BufferAttribute(indices,1))
    const attr=(name,size)=>{
      const a=new T.BufferAttribute(new Float32Array(this.limit*4*size),size)
      a.setUsage(T.DynamicDrawUsage)
      geometry.setAttribute(name,a)
      return a
    }
    this.position=attr('position',3)
    this.color=attr('color',4)
    this.uv=attr('uv',2)
    this.attributes=[this.position,this.color,this.uv]
    const material=new T.MeshBasicMaterial({map,side:T.DoubleSide,transparent:true,
      vertexColors:true,depthWrite:false,toneMapped:false,
      blending:additive ? T.AdditiveBlending : T.NormalBlending})
    material.forceSinglePass=true
    this.mesh=new T.Mesh(geometry,material)
    this.mesh.name=additive?'WC3 work light and ribbons':'WC3 work debris'
    this.mesh.frustumCulled=false
    this.mesh.raycast=()=>{}
    this.mesh.renderOrder=additive ? RENDER_ORDER.VFX_GLOW : RENDER_ORDER.VFX_SMOKE
    this.mesh.visible=false
    scene.add(this.mesh)
  }

  warm(holder) {
    const proxy=new T.Mesh(this.mesh.geometry,this.mesh.material)
    proxy.frustumCulled=false
    holder.add(proxy)
  }

  vertex(i,point,u,v,alpha) {
    this.position.setXYZ(i,point.x,point.y,point.z)
    this.uv.setXY(i,u,v)
    this.color.setXYZW(i,tint.r,tint.g,tint.b,alpha)
  }

  paint(key,a,b,c,d,color,alpha,frame=0,u=0,v=0,r=1,s=1) {
    if(this.count>=this.limit || alpha<=0)return
    const [x,y,w,h,cols,rows]=this.data.pages[key]
    const ox=x+(frame%cols)*w+.5, oy=y+(Math.floor(frame/cols)%rows)*h+.5
    const left=(ox+u*(w-1))/this.data.width, top=(oy+v*(h-1))/this.data.height
    const right=(ox+r*(w-1))/this.data.width, bottom=(oy+s*(h-1))/this.data.height
    if(Array.isArray(color))tint.fromArray(color)
    else tint.setHex(color)
    const n=this.count++*4
    this.vertex(n,a,left,top,alpha)
    this.vertex(n+1,b,right,top,alpha)
    this.vertex(n+2,c,right,bottom,alpha)
    this.vertex(n+3,d,left,bottom,alpha)
  }

  sprite(key,p,width,height,color,alpha,angle=0,frame=0) {
    const c=Math.cos(angle),s=Math.sin(angle)
    xAxis.set(c,s*eye.z,-s*eye.y).multiplyScalar(width*.5)
    yAxis.set(-s,c*eye.z,-c*eye.y).multiplyScalar(height*.5)
    quad[0].copy(p).sub(xAxis).add(yAxis)
    quad[1].copy(p).add(xAxis).add(yAxis)
    quad[2].copy(p).add(xAxis).sub(yAxis)
    quad[3].copy(p).sub(xAxis).sub(yAxis)
    this.paint(key,quad[0],quad[1],quad[2],quad[3],color,alpha,frame)
  }

  strip(key,a,b,width,color,alpha,from=0,to=1) {
    side.subVectors(b,a).cross(eye).setLength(width*.5)
    quad[0].copy(a).sub(side)
    quad[1].copy(a).add(side)
    quad[2].copy(b).add(side)
    quad[3].copy(b).sub(side)
    this.paint(key,quad[0],quad[1],quad[2],quad[3],color,alpha,0,0,from,1,to)
  }

  ground(key,p,width,depth,color,alpha,angle,heightAt) {
    const c=Math.cos(angle),s=Math.sin(angle)
    for(let j=0;j<=2;j++)for(let i=0;i<=2;i++){
      const dx=(i-1)*width*.5,dz=(j-1)*depth*.5
      const x=p.x+dx*c-dz*s,z=p.z+dz*c+dx*s
      grid[j*3+i].set(x,(heightAt?.(x,z)??p.y)+1.2,z)
    }
    for(let j=0;j<2;j++)for(let i=0;i<2;i++){
      const n=j*3+i
      this.paint(key,grid[n],grid[n+1],grid[n+4],grid[n+3],color,alpha,
        0,i*.5,j*.5,(i+1)*.5,(j+1)*.5)
    }
  }

  finish() {
    this.mesh.visible=this.count>0
    if(!this.count)return
    this.mesh.geometry.setDrawRange(0,this.count*6)
    for(const a of this.attributes){
      a.clearUpdateRanges()
      a.addUpdateRange(0,this.count*4*a.itemSize)
      a.needsUpdate=true
    }
    this.count=0
  }

  dispose() {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}
