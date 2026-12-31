// PLACEHOLDER_WC3. Two persistent dynamic batches per loaded atlas. Ribbons,
// heads, stretched tails and floor runes share the same world-space vertices.
import * as T from 'three'
import {RENDER_ORDER} from '../../render-order.mjs'

const capacity=1536
const p0=new T.Vector3(),p1=new T.Vector3(),p2=new T.Vector3(),p3=new T.Vector3()
const corners=[p0,p1,p2,p3]
const axis=new T.Vector3(1,0,0),up=new T.Vector3(0,.766,-.643)
const side=new T.Vector3(),delta=new T.Vector3()

class ParticleBatch {
  cursor=0

  constructor(scene,map,add) {
    const geo=new T.BufferGeometry()
    const attr=(name,width)=>{
      const data=new T.BufferAttribute(new Float32Array(4*capacity*width),width)
      geo.setAttribute(name,data.setUsage(T.DynamicDrawUsage))
      return data
    }
    this.pos=attr('position',3)
    this.tint=attr('color',4)
    this.uv=attr('uv',2)
    this.attributes=[this.pos,this.tint,this.uv]
    const indices=[]
    for(let i=0;i<capacity*4;i+=4)indices.push(i,i+1,i+2,i,i+2,i+3)
    geo.setIndex(indices)
    const material=new T.MeshBasicMaterial({
      transparent:true,depthWrite:false,map,toneMapped:false,vertexColors:true,
      blending:add?T.AdditiveBlending:T.NormalBlending,side:T.DoubleSide,
    })
    material.forceSinglePass=true
    const mesh=this.mesh=new T.Mesh(geo,material)
    mesh.name=add?'wc3.hero.glow':'wc3.hero.particles'
    mesh.renderOrder=add?RENDER_ORDER.VFX_GLOW:RENDER_ORDER.VFX_SMOKE
    mesh.raycast=()=>{}
    mesh.frustumCulled=false
    mesh.visible=false
    this.w=map.image.width
    this.h=map.image.height
    scene.add(mesh)
  }

  get full(){return this.cursor>=capacity*4}

  quad(layer,index,a,b,c,d,color,alpha,start=0,end=1) {
    if(this.full || alpha<.004)return
    const {rect,rows,cols}=layer
    const cw=rect[2]/cols,ch=rect[3]/rows
    const x=rect[0]+index%cols*cw+.5
    const y=rect[1]+Math.floor(index/cols)*ch+.5
    const u0=(x+start*(cw-1))/this.w,u1=(x+end*(cw-1))/this.w
    const v0=y/this.h,v1=(y+ch-1)/this.h
    const i=this.cursor
    this.pos.setXYZ(i,a.x,a.y,a.z)
    this.pos.setXYZ(i+1,b.x,b.y,b.z)
    this.pos.setXYZ(i+2,c.x,c.y,c.z)
    this.pos.setXYZ(i+3,d.x,d.y,d.z)
    this.uv.setXY(i,u0,v0)
    this.uv.setXY(i+1,u1,v0)
    this.uv.setXY(i+2,u1,v1)
    this.uv.setXY(i+3,u0,v1)
    for(let j=i;j<i+4;j++)this.tint.setXYZW(j,color.r,color.g,color.b,alpha)
    this.cursor+=4
  }

  sprite(layer,index,p,width,height,angle,color,alpha,floor=false) {
    if(this.full || width<=.01 || height<=.01 || alpha<.004)return
    const s=Math.sin(angle),c=Math.cos(angle)
    for(let i=0;i<4;i++) {
      const dx=(i===1||i===2 ? .5 : -.5)*width,dy=(i<2 ? .5 : -.5)*height
      const h=dx*s+dy*c
      if(floor)corners[i].set(p.x+dx*c-dy*s,p.y,p.z-h)
      else corners[i].copy(p).addScaledVector(axis,dx*c-dy*s).addScaledVector(up,h)
    }
    this.quad(layer,index,p0,p1,p2,p3,color,alpha)
  }

  tail(layer,index,p,q,width,color,alpha) {
    if(this.full || width<.01 || alpha<.004)return
    delta.subVectors(p,q)
    const dx=delta.dot(axis),dy=delta.dot(up)
    const inv=.5*width/Math.max(.001,Math.hypot(dx,dy))
    side.copy(axis).multiplyScalar(dy*inv).addScaledVector(up,-dx*inv)
    p0.copy(p).sub(side)
    p1.copy(p).add(side)
    p2.copy(q).add(side)
    p3.copy(q).sub(side)
    this.quad(layer,index,p0,p1,p2,p3,color,alpha)
  }

  finish() {
    this.mesh.visible=this.cursor>0
    if(!this.cursor)return
    this.mesh.geometry.setDrawRange(0,this.cursor*1.5)
    for(const a of this.attributes) {
      a.clearUpdateRanges()
      a.addUpdateRange(0,this.cursor*a.itemSize)
      a.needsUpdate=true
    }
  }

  dispose(){
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}

export async function loadParticlePack(data,scene) {
  const image=new Image()
  image.src=data.atlas.url
  await image.decode()
  const map=new T.Texture(image)
  map.colorSpace=T.SRGBColorSpace
  map.flipY=false
  map.generateMipmaps=false
  map.minFilter=map.magFilter=T.LinearFilter
  map.needsUpdate=true
  const alpha=new ParticleBatch(scene,map,false)
  const glow=new ParticleBatch(scene,map,true)
  const models=new Map()
  for(const [key,rows] of Object.entries(data.models)) {
    // Do not mutate module data. Two matches may be loading the same pack.
    const layers=rows.map(row=>{
      const layer={...row,batch:row.add?glow:alpha,rect:data.atlas.rects[row.image]}
      if(row.source==='CORN'||row.source==='MISSILE')layer.color=new T.Color(row.tint)
      if(row.source==='RIBB')layer.color=new T.Color().fromArray(row.rgb)
      return layer
    })
    models.set(key,layers)
  }
  return {
    models,
    warm(holder,upload) {
      if(this.warmed)return
      upload(map)
      this.warmed=true
      for(const {mesh} of [alpha,glow]){
        const copy=new T.Mesh(mesh.geometry,mesh.material)
        copy.frustumCulled=false
        holder.add(copy)
      }
    },
    begin(camera){
      if(camera?.matrixWorld){
        axis.setFromMatrixColumn(camera.matrixWorld,0).normalize()
        up.setFromMatrixColumn(camera.matrixWorld,1).normalize()
      }else{
        axis.set(1,0,0)
        up.set(0,.766,-.643)
      }
      alpha.cursor=glow.cursor=0
    },
    finish(){alpha.finish();glow.finish()},
    dispose(){alpha.dispose();glow.dispose();map.dispose()},
  }
}
