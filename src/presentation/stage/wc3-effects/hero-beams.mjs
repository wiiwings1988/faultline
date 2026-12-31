// PLACEHOLDER_WC3. The original LightningData rows select texture,
// primary/secondary width, tint, noise and scrolling direction.
import * as T from 'three'
import {wc3HeroBeams} from '../../models/wc3/assets.ts'
import {RENDER_ORDER} from '../../render-order.mjs'
import {hash} from './brush.mjs'

const max=2048
const view=new T.Vector3(),axis=new T.Vector3(),side=new T.Vector3(),p=new T.Vector3()
export class HeroBeams {
  count=0
  constructor(scene,loader) {this.scene=scene;this.loader=loader}
  prepare() {
    if (!wc3HeroBeams || !this.loader?.loadModule || this.disposed)return
    return this.job ??= this.load().catch(error=>console.warn('英雄闪电图集加载失败，保留原有光束',error))
  }
  async load() {
    const {default:data}=await this.loader.loadModule(wc3HeroBeams)
    const image=new Image()
    image.src=data.url
    await image.decode()
    if (this.disposed)return
    const map=this.map=new T.Texture(image)
    map.colorSpace=T.SRGBColorSpace
    map.wrapS=T.RepeatWrapping
    map.flipY=map.generateMipmaps=false
    map.minFilter=T.LinearFilter
    map.needsUpdate=true
    this.roles=data.roles
    this.rows=data.rows
    const g=new T.BufferGeometry(),indices=[]
    for(let i=0;i<max*4;i+=4) indices.push(i,i+1,i+2,i+2,i+1,i+3)
    g.setIndex(indices)
    for(const [key,size] of [['position',3],['uv',2],['color',4]])
      g.setAttribute(key,new T.BufferAttribute(new Float32Array(max*4*size),size).setUsage(T.DynamicDrawUsage))
    const mat=new T.MeshBasicMaterial({map,transparent:true,vertexColors:true,side:T.DoubleSide,
      depthWrite:false,toneMapped:false,blending:T.AdditiveBlending})
    mat.forceSinglePass=true
    const mesh=this.mesh=new T.Mesh(g,mat)
    mesh.renderOrder=RENDER_ORDER.VFX_PROJECTILE
    mesh.frustumCulled=mesh.visible=false
    mesh.raycast=()=>{}
    mesh.name='WC3 · LightningData'
    this.scene.add(mesh)
  }
  warmup(holder,upload) {
    if (!this.mesh || this.warm)return
    upload(this.map)
    const copy=new T.Mesh(this.mesh.geometry,this.mesh.material)
    copy.frustumCulled=false
    holder.add(copy)
    this.warm=true
  }
  begin(camera) {
    this.count=0
    if(camera) view.setFromMatrixColumn(camera.matrixWorld,2).normalize()
    else view.set(0,.643,.766)
  }
  beam(key,start,end,age,life,seed) {
    if(this.pkb?.beam(key,start,end,age,seed))return true
    const row=this.roles?.[key]
    if (!row)return false
    const length=axis.subVectors(end,start).length()
    const steps=Math.max(2,Math.min(36,Math.ceil(length/row.step)))
    if(length<1 || this.count+steps>max)return false
    const {position,uv,color}=this.mesh.geometry.attributes
    side.crossVectors(axis,view)
    if (side.lengthSq()<.00001)side.set(1,0,0)
    side.normalize()
    const width=row.width*.5,[r,g,b,a]=row.color
    const alpha=a*Math.min(1,Math.max(0,(life-age)*6))
    const u0=age*row.repeat*2
    const v0=(row.page+.02)/this.rows,v1=(row.page+.98)/this.rows
    const phase=age*21,frame=Math.floor(phase)
    const noise=j=>hash(seed+137*j)
    let leftX,leftY,leftZ,rightX,rightY,rightZ,prev
    for(let i=0;i<=steps;i++){
      const k=this.count*4,t=i/steps,u=u0+t*length*row.repeat/row.step
      const offset=(T.MathUtils.lerp(noise(i+frame*43),noise(i+(frame+1)*43),phase-frame)-.5)
        *Math.sin(Math.PI*t)*length*row.noise
      p.copy(start).addScaledVector(axis,t).addScaledVector(side,offset)
      if(i){
        position.setXYZ(k,leftX,leftY,leftZ)
        position.setXYZ(k+1,rightX,rightY,rightZ)
        uv.setXY(k,prev,v0);uv.setXY(k+1,prev,v1)
      }
      leftX=p.x+width*side.x;leftY=p.y+width*side.y;leftZ=p.z+width*side.z
      rightX=p.x-width*side.x;rightY=p.y-width*side.y;rightZ=p.z-width*side.z
      if(i){
        position.setXYZ(k+2,leftX,leftY,leftZ)
        position.setXYZ(k+3,rightX,rightY,rightZ)
        uv.setXY(k+2,u,v0);uv.setXY(k+3,u,v1)
        for(let j=0;j<4;j++)color.setXYZW(k+j,r,g,b,alpha)
        this.count++
      }
      prev=u
    }
    return true
  }
  finish() {
    if(!this.mesh)return
    this.mesh.visible=this.count>0
    if(!this.count)return
    const g=this.mesh.geometry
    g.setDrawRange(0,this.count*6)
    for(const attr of Object.values(g.attributes)){
      attr.clearUpdateRanges()
      attr.addUpdateRange(0,this.count*4*attr.itemSize)
      attr.needsUpdate=true
    }
  }
  reset(){this.count=0;if(this.mesh)this.mesh.visible=false}
  dispose(){
    this.disposed=true
    this.mesh?.removeFromParent()
    this.mesh?.material.dispose()
    this.mesh?.geometry.dispose()
    this.map?.dispose()
  }
}
