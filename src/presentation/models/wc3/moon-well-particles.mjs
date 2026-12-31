// PLACEHOLDER_WC3. The HD emitters reference compiled PopcornFX programs.
// Use their source pages, with timing and size from the classic PRE2 layers.
// Directions, pulse layout and tint are local to the battlefield renderer.
import * as T from 'three'
import {RENDER_ORDER} from '../../render-order.mjs'
import {getInverseObjectWorldMatrix} from './pose-cache.mjs'

const sky=new T.Color(0x70d6ff),silver=new T.Color(0xdffaff),blue=new T.Color(0x688cff)
const horizontal=new T.Vector3(1,0,0),depth=new T.Vector3(0,0,1)
const up=new T.Vector3(0,Math.cos(.7),-Math.sin(.7))
const fract=n=>n-Math.floor(n)
const hash=n=>fract(Math.sin(n*113.27)*17351.11)
const tau=Math.PI*2

export function moonCurve(values,split,u) {
  const i=u<split?0:1
  return T.MathUtils.lerp(values[i],values[i+1],i?(u-split)/(1-split):u/split)
}

export class MoonWellParticles {
  right=new T.Vector3()
  rise=new T.Vector3()
  constructor(parent,assets) {
    this.source=assets.particles
    const pages=this.source.pages
    this.pages=Object.fromEntries(pages.map((key,i)=>[key,[(i%3)/3,Math.floor(i/3)/2]]))
    const capacity=80
    const geometry=this.geometry=new T.BufferGeometry()
    const buffer=n=>new T.BufferAttribute(new Float32Array(capacity*4*n),n).setUsage(T.DynamicDrawUsage)
    geometry.setAttribute('position',this.pos=buffer(3))
    geometry.setAttribute('color',this.color=buffer(4))
    geometry.setAttribute('uv',this.uv=buffer(2))
    const indices=[]
    for(let i=0;i<capacity*4;i+=4)indices.push(i,i+1,i+2,i,i+2,i+3)
    geometry.setIndex(indices)
    geometry.boundingSphere=new T.Sphere(new T.Vector3(0,84,0),125)
    this.mesh=new T.Mesh(geometry,assets.glow)
    this.mesh.name='MoonWellTarget + MoonWellCasterArt'
    this.mesh.userData.skipRemains=true
    this.mesh.renderOrder=RENDER_ORDER.VFX_GLOW
    this.mesh.raycast=()=>{}
    parent.add(this.mesh)
  }

  quad(name,x,y,z,w,h,tint,alpha,flat=false) {
    if(alpha<.002 || this.count>=this.pos.count)return
    const a=flat?horizontal:this.right, b=flat?depth:this.rise
    const page=this.pages[name]
    for(let i=0;i<4;i++){
      const right=i===1||i===2,bottom=i>=2
      const dx=right?w*.5:-w*.5,dy=bottom?-h*.5:h*.5
      this.pos.setXYZ(this.count,x+dx*a.x+dy*b.x,y+dx*a.y+dy*b.y,z+dx*a.z+dy*b.z)
      this.uv.setXY(this.count,page[0]+(right?.996:.004)/3,page[1]+(bottom?.996:.004)/2)
      this.color.setXYZW(this.count++,tint.r,tint.g,tint.b,alpha)
    }
  }

  pond(t,level,base,id) {
    const layer=this.source.idle
    const end=Math.floor(t*layer.rate)
    const fade=Math.min(1,level*4)
    for(let i=end;i>end-layer.life*layer.rate;i--){
      const age=t-i/layer.rate, u=age/layer.life
      const a=hash(i+id*47)*tau, r=layer.width*.46*Math.sqrt(hash(i+id*13))
      const x=r*Math.cos(a),z=r*Math.sin(a),y=base+age*layer.speed
      const size=moonCurve(layer.size,layer.split,u)
      const alpha=fade*moonCurve(layer.alpha,layer.split,u)
      this.quad('ring',x,y,z,size,size,sky,alpha,true)
      this.quad('spark',x,y+2,z,4,6,silver,alpha)
    }
    this.quad('beam',0,base+8,0,26,35,sky,fade*(.24+.07*Math.sin(t*2.1+id)))
  }

  burst(event,t,base,id) {
    const layer=this.source.cast
    const age=t-event.time
    if(age<0 || age>layer.end+layer.life)return
    const fade=Math.max(0,1-age/.72)
    const diameter=5+29*(1-fade)
    this.quad('corona',0,base+1,0,diameter,diameter,sky,2.8*fade,true)
    this.quad('wave',0,base+2,0,diameter*.83,diameter*.83,silver,2.3*fade,true)
    this.quad('glow',0,base+4,0,36,28,sky,.75*fade)
    // Subsample the original 100/s burst over its full emission interval.
    // Sampling by event age avoids catches after a pause or skipped frame.
    const count=Math.min(14,Math.ceil((layer.end-layer.start)*layer.rate))
    for(let i=0;i<count;i++){
      const seconds=age-layer.start-i*(layer.end-layer.start)/count
      if(seconds<0 || seconds>=layer.life)continue
      const seed=i+id*3+event.time,u=seconds/layer.life
      const size=moonCurve(layer.size,layer.split,u)
      const strength=moonCurve(layer.alpha,layer.split,u)
      const lift=layer.speed*seconds*(1+(2*hash(seed+5)-1)*layer.variance)
      const angle=seed*2.39996
      const r=layer.width*.48*Math.sqrt(hash(seed))+lift*Math.tan(layer.spread*hash(seed+9))
      const tint=event.mana>0 && (!(event.life>0) || i%2) ? blue : silver
      this.quad('spark',Math.cos(angle)*r,base+lift,Math.sin(angle)*r,size*1.4,size*2.1,tint,strength)
    }
  }

  draw(t,level,height,id,releases) {
    const inverse=getInverseObjectWorldMatrix(this.mesh.parent)
    this.right.copy(horizontal).transformDirection(inverse)
    this.rise.copy(up).transformDirection(inverse)
    this.count=0
    if(level>0)this.pond(t,level,level*height+.32,id)
    for(const event of releases)this.burst(event,t,Math.max(5,event.level*height),id)
    this.mesh.visible=this.count>0
    if(!this.count)return
    this.geometry.setDrawRange(0,this.count*1.5)
    for(const attribute of [this.pos,this.color,this.uv]){
      attribute.clearUpdateRanges()
      attribute.addUpdateRange(0,this.count*attribute.itemSize)
      attribute.needsUpdate=true
    }
  }

  dispose() {this.geometry.dispose()}
}
