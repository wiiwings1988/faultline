import * as T from 'three'
import {MeshBasicNodeMaterial} from 'three/webgpu'
import {RENDER_ORDER} from '../render-order.mjs'
import {safeCompile} from '../stage/renderer.mjs'
const {clamp}=T.MathUtils
const smoothstep=(lo,hi,x)=>T.MathUtils.smoothstep(x,lo,hi)

// One linear falloff map, shared by the louvres, the scattering volume
// and the footprint. Horizontal ridges are the shadows of the door ribs.
export const LAMP=0, SHAFT=1, SPILL=2, HALO=3
const SUBDIV=96
function makeMask(){
  const n=SUBDIV,data=new Uint8Array(n*n*4*4)
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const u=x/(n-1)*2-1,v=y/(n-1),a=Math.abs(u),b=Math.abs(v*2-1)
    const side=1-smoothstep(.46-.18*v,1,a)
    const slit=1-.67*Math.exp(-((u-.31)**2)*450)-.4*Math.exp(-((u+.42)**2)*850)
    const taper=1-smoothstep(0,1,v)
    const louvre=.84+.16*Math.cos(22*u+.36)
    const values=[
      (1-smoothstep(.7,1,a))*(1-smoothstep(.38,1,b)),
      side*taper**1.55*slit*louvre,
      (1-smoothstep(.54-.27*v,1,a))*taper**1.4*(.38+.62*slit)*smoothstep(0,.17,v),
      Math.max(0,1-u*u-b*b)**3,
    ]
    for(let i=0;i<4;i++){
      const at=4*((i*n+y)*n+x)
      data[at]=data[at+1]=data[at+2]=Math.round(255*values[i])
      data[at+3]=255
    }
  }
  const map=new T.DataTexture(data,n,n*4)
  map.magFilter=map.minFilter=T.LinearFilter
  map.needsUpdate=true
  return map
}

// All visible doors share one dynamic draw. The colour buffer contains
// linear radiance. Preserve destination alpha used by the wet ground pass.
const QUADS=2048
function makeBatch(){
  const geometry=new T.BufferGeometry()
  for(const [name,width] of [['position',3],['color',3],['uv',2]]){
    geometry.setAttribute(name,new T.BufferAttribute(new Float32Array(QUADS*4*width),width).setUsage(T.DynamicDrawUsage))
  }
  const index=new Uint16Array(QUADS*6)
  for(let i=0;i<QUADS;i++){
    const k=i*4
    index.set([k,k+1,k+2,k+2,k+1,k+3],6*i)
  }
  geometry.setIndex(new T.BufferAttribute(index,1))
  const mat=new MeshBasicNodeMaterial({
    map:makeMask(),vertexColors:true,side:T.DoubleSide,transparent:true,
    depthWrite:false,depthTest:true,toneMapped:false,forceSinglePass:true,
    blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneFactor,
    blendSrcAlpha:T.ZeroFactor,blendDstAlpha:T.OneFactor,
  })
  const mesh=new T.Mesh(geometry,mat)
  mesh.name='field.building-lights'
  mesh.frustumCulled=false
  mesh.matrixAutoUpdate=false
  mesh.renderOrder=RENDER_ORDER.VFX_GLOW
  mesh.visible=false
  return mesh
}

export class BuildingLightBatch {
  pending=[]
  hosts=new Map()
  color=new T.Color()
  anchor=new T.Vector3()
  count=0
  constructor(scene,lights,heightAt){
    this.lights=lights
    this.heightAt=heightAt
    this.mesh=makeBatch()
    this.attr=this.mesh.geometry.attributes
    scene.add(this.mesh)
  }
  prewarm(renderer,camera,scene,target){
    if(this.proxy)return
    const proxy=this.proxy=new T.Mesh(this.mesh.geometry,this.mesh.material)
    proxy.frustumCulled=false
    const holder=new T.Group()
    holder.add(proxy)
    return safeCompile(renderer,holder,camera,scene,target)
  }
  reset(){
    this.pending.length=0
    this.hosts.clear()
    this.count=0
    this.mesh.visible=false
  }
  dispose(){
    this.reset()
    this.mesh.removeFromParent()
    this.proxy?.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.map.dispose()
    this.mesh.material.dispose()
  }
  draw(time,env,overview){
    if(!this.pending.length||!this.lights.enabled||overview||env?.scene==='whitebox'){
      this.reset()
      return
    }
    const rain=env?.weatherBlend?.rain??(env?.weather==='rain'?env.intensity:0)
    this.wet=clamp(rain||0,0,1)
    this.count=0
    for(const actor of this.pending){
      // Keep space for both hangar openings and their work lamps. Do not
      // submit a point light if its geometry would be cut off mid-building.
      if(QUADS-this.count<38)break
      this.building(actor,time)
    }
    this.pending.length=0
    this.hosts.clear()
    this.mesh.visible=this.count>0
    if(!this.count)return
    this.mesh.geometry.setDrawRange(0,this.count*6)
    for(const name of ['position','color','uv']){
      const a=this.attr[name]
      a.clearUpdateRanges()
      a.addUpdateRange(0,this.count*4*a.itemSize)
      a.needsUpdate=true
    }
  }
  // A local cross-section perpendicular to the door normal. Its width
  // grows towards the apron. A null height follows the terrain, not Y=0.
  edge(i,x,y,z,w,v){
    const {position,uv}=this.attr
    const cx=this.cx+this.scale*(x*this.rx+z*this.nx)
    const cz=this.cz+this.scale*(x*this.rz+z*this.nz)
    const dx=w*.5*this.scale*this.rx,dz=w*.5*this.scale*this.rz
    const h=this.cy+y*this.scale
    position.setXYZ(i,cx-dx,y===null?this.heightAt(cx-dx,cz-dz)+.48:h,cz-dz)
    position.setXYZ(i+1,cx+dx,y===null?this.heightAt(cx+dx,cz+dz)+.48:h,cz+dz)
    uv.setXY(i,.5/SUBDIV,v)
    uv.setXY(i+1,1-.5/SUBDIV,v)
  }
  panel(mode,intensity,x,y,z,w,endX,endY,endZ,endW,v0=0,v1=1){
    if(this.count>=QUADS||intensity<=.0001)return
    const first=this.count++*4
    this.edge(first,x,y,z,w,(mode+(.5+v0*(SUBDIV-1))/SUBDIV)/4)
    this.edge(first+2,endX,endY,endZ,endW,(mode+(.5+v1*(SUBDIV-1))/SUBDIV)/4)
    const {r,g,b}=this.color
    for(let i=first;i<first+4;i++)this.attr.color.setXYZ(i,r*intensity,g*intensity,b*intensity)
  }
  face(mode,gain,x,y,z,w,h){
    this.panel(mode,gain,x,y+h*.5,z,w,x,y-h*.5,z,w)
  }
  aperture(flux,spread,bars,travel,x,y,z,w,h,sill,reach){
    // Narrow fluorescent tubes under the lintel. Dark interruptions keep
    // the frame readable even when the emitter itself reaches bloom.
    this.face(HALO,flux*.97,x,y,z,w*1.45,h*1.65)
    const section=w/bars
    for(let i=0;i<bars;i++){
      const offset=x+(i+.5)*section-w*.5
      const shutter=1-.72*Math.max(0,1-Math.abs(offset-x-travel*w)/section)
      this.face(LAMP,flux*shutter*.42,offset,y+h*.16,z,section*.93,h*.56)
      this.face(LAMP,flux*shutter*4.4,offset,y+h*.36,z+.32,section*.89,Math.min(h*.27,1.55))
    }
    // Integrate a short rectangular frustum with depth-tested slices.
    // Each slice starts inside the aperture, follows the ramp and fans
    // out at a slightly different height. Opaque doors and actors occlude it.
    const len=sill-z+reach*spread
    const scatter=flux*(.082+.042*this.wet)
    for(let j=0;j<6;j++){
      const t=(j+.5)/6
      this.panel(SHAFT,scatter,x,y+h*(t-.5),z,w,
        x-travel*2,t*6,z+len*(.82+.28*t),w+len*(.43+.12*t))
    }
    const throwZ=reach*spread
    for(let j=0;j<4;j++){
      const a=j/4,b=(j+1)/4
      const width=w+(sill-z)*.34
      this.panel(SPILL,flux*(.16+.08*this.wet),x,null,sill-6+throwZ*a,width+a*throwZ*.55,
        x,null,sill-6+throwZ*b,width+b*throwZ*.55,a,b)
    }
  }
  offer(a,x,y,z,color,intensity,range,priority='base'){
    this.lights.offer(this.cx+(x*this.rx+z*this.nx)*this.scale,
      this.cy+y*this.scale,this.cz+(x*this.rz+z*this.nz)*this.scale,
      color,intensity,range*this.scale,priority,a)
  }
}
