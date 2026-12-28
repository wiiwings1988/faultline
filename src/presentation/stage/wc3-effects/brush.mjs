import * as T from 'three'
import {battlePages} from './sheets.mjs'
import {RENDER_ORDER} from '../../render-order.mjs'

// Two dynamic world meshes for the entire battle. Vertex colour carries the
// outer fade on every strand. No canvas overlay or one draw per particle.
const colors=new Map()
function color(hex) {
  if(!colors.has(hex)) colors.set(hex,new T.Color(hex))
  return colors.get(hex)
}
const TAU=Math.PI*2
const facing=new T.Vector3(0,.643,.766)
const v=new T.Vector3()
export const point=(x,y,z)=>new T.Vector3(x,y,z)
export const polar=(p,r,a,h=0)=>point(p.x+Math.cos(a)*r,p.y+h,p.z+Math.sin(a)*r)
export const sat=n=>Math.max(0,Math.min(1,n))
export const hash=n=>{const h=Math.sin(n*113.27)*17351.11;return h-Math.floor(h)}

class Batch {
  count=0
  constructor(scene,cap,additive) {
    this.cap=this.limit=cap
    this.exposure=1
    const geo=this.geo=new T.BufferGeometry()
    this.pos=new T.BufferAttribute(new Float32Array(cap*3),3).setUsage(T.DynamicDrawUsage)
    this.rgb=new T.BufferAttribute(new Float32Array(cap*4),4).setUsage(T.DynamicDrawUsage)
    geo.setAttribute('position',this.pos)
    geo.setAttribute('color',this.rgb)
    const mat=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,transparent:true,
      blending:additive?T.AdditiveBlending:T.NormalBlending,depthWrite:false,toneMapped:false})
    mat.forceSinglePass=true
    this.mesh=new T.Mesh(geo,mat)
    this.mesh.name=additive?'Spell light and trails':'Spell shadows and pigments'
    this.mesh.visible=false
    this.mesh.frustumCulled=false
    this.mesh.renderOrder=additive?RENDER_ORDER.VFX_GLOW:RENDER_ORDER.VFX_SMOKE
    scene.add(this.mesh)
  }
  vertex(p,c,o){
    this.pos.setXYZ(this.count,p.x,p.y,p.z)
    this.rgb.setXYZW(this.count++,c.r,c.g,c.b,o*this.exposure)
  }
  tri(a,b,c,hex,x,y=x,z=x) {
    if(this.count+3>this.limit)return
    const col=color(hex)
    this.vertex(a,col,x);this.vertex(b,col,y);this.vertex(c,col,z)
  }
  quad(a,b,c,d,hex,start,end=start) {
    if(this.count+6>this.limit)return
    this.tri(a,b,c,hex,start,start,end)
    this.tri(a,c,d,hex,start,end,end)
  }
  link(a,b,width,hex,opacity,tip=width,fade=opacity) {
    v.subVectors(b,a).cross(facing).normalize()
    this.quad(a.clone().addScaledVector(v,-width),a.clone().addScaledVector(v,width),
      b.clone().addScaledVector(v,tip),b.clone().addScaledVector(v,-tip),hex,opacity,fade)
  }
  glow(p,r,hex,opacity,stretch=1) {
    if(opacity<=0 || r<=0) return
    let prev=point(p.x+r,p.y,p.z)
    const n=r>12?14:7
    for(let i=1;i<=n;i++) {
      const angle=TAU*i/n, h=Math.sin(angle)*r*stretch
      const next=point(p.x+Math.cos(angle)*r,p.y+h*facing.z,p.z-h*facing.y)
      this.tri(p,prev,next,hex,opacity,0,0)
      prev=next
    }
  }
  upload(){
    this.mesh.visible=this.count>0
    if(!this.count)return
    this.geo.setDrawRange(0,this.count)
    for(const attr of [this.pos,this.rgb]){
      attr.clearUpdateRanges()
      attr.addUpdateRange(0,this.count*attr.itemSize)
      attr.needsUpdate=true
    }
  }
  dispose(){
    this.mesh.removeFromParent()
    this.geo.dispose()
    this.mesh.material.dispose()
  }
}

// All packed pages are sampled in world space. Floor runes are subdivided
// over the current surface; only free-flying particles face the fixed camera.
class TextureBatch extends Batch {
  constructor(scene,additive,texture) {
    super(scene,12000,additive)
    this.mesh.material.map=texture
    this.uv=new T.BufferAttribute(new Float32Array(this.cap*2),2).setUsage(T.DynamicDrawUsage)
    this.geo.setAttribute('uv',this.uv)
  }
  upload(){
    if(this.count){
      this.uv.clearUpdateRanges()
      this.uv.addUpdateRange(0,this.count*2)
      this.uv.needsUpdate=true
    }
    super.upload()
  }
  paint(name,frame,tint,o,steps,pos) {
    const page=battlePages.keys.indexOf(name)
    if(page<0||o<=0||this.count+steps*steps*6>this.limit)return false
    const n=({flame:2,blast:8,bat:4,cold:2,leaves:4,snow:2,whisp:8,dust:8,sparks:2,grit:3,amber:4,wispy:2,volts:2})[name]??1
    const rows=name==='lightning'?4:name==='amber'?2:n, index=Math.floor(frame)%(n*rows)
    const pageRows=Math.ceil(battlePages.keys.length/4)
    const pad=1.5/384
    const fill=(u,v)=>{
      const x=(index%n)/n + pad+u*(1/n-pad*2)
      const y=Math.floor(index/n)/rows + pad+v*(1/rows-pad*2)
      this.uv.setXY(this.count,(page%4+x)/4,1-(Math.floor(page/4)+y)/pageRows)
      this.vertex(pos(u,v),color(tint),o)
    }
    for(let i=0;i<steps;i++)for(let j=0;j<steps;j++){
      const x=i/steps,y=j/steps,r=(i+1)/steps,b=(j+1)/steps
      fill(x,y);fill(r,y);fill(r,b)
      fill(x,y);fill(r,b);fill(x,b)
    }
    return true
  }
}

export class Brush {
  constructor(scene,height,light){
    this.ink=new Batch(scene,24000,false)
    this.light=new Batch(scene,66000,true)
    this.height=height
    this.pool=light
    this.batches=[this.light,this.ink]
    if (battlePages.url) {
      this.texture=new T.TextureLoader().load(battlePages.url,()=>{this.ready=true})
      this.texture.minFilter=T.LinearFilter
      this.texture.generateMipmaps=false
      this.pigment=new TextureBatch(scene,false,this.texture)
      this.shine=new TextureBatch(scene,true,this.texture)
      this.batches.push(this.pigment,this.shine)
    }
  }
  exposure(value){
    // Only attenuate additive light. Keep mesh silhouettes, ink shadows,
    // range guides and depth testing independent of the glow budget.
    this.light.exposure=value
    if(this.shine)this.shine.exposure=value
  }
  reset(){
    this.exposure(1)
    for(const b of this.batches){b.count=0;b.limit=b.cap;b.mesh.visible=false}
  }
  // Reserve at least a core and a few strokes for every later visible
  // effect. Reuse the preallocated geometry; never grow buffers in a fight.
  reserve(remaining){
    this.light.limit=this.light.cap-remaining*228
    this.ink.limit=this.ink.cap-remaining*66
    if(this.shine)this.shine.limit=this.pigment.limit=this.shine.cap-remaining*12
  }
  finish(){for(const b of this.batches)b.upload()}
  dispose(){for(const b of this.batches)b.dispose();this.texture?.dispose()}
  sprite(name,p,width,height,frame,tint,o,angle=0,opaque=false) {
    const batch=opaque?this.pigment:this.shine
    if(!batch || !this.ready)return false
    const c=Math.cos(angle),s=Math.sin(angle)
    return batch.paint(name,frame,tint,o,1,(u,v)=>{
      const x=width*(u-.5),h=height*(.5-v)
      const rise=x*s+h*c
      return point(p.x+x*c-h*s,p.y+rise*facing.z,p.z-rise*facing.y)
    })
  }
  ground(name,p,radius,tint,o,rot=0) {
    if(!this.shine || !this.ready)return false
    const c=Math.cos(rot)*radius,s=Math.sin(rot)*radius
    return this.shine.paint(name,0,tint,o,8,(u,v)=>{
      const x=p.x+(2*u-1)*c-(2*v-1)*s,z=p.z+(2*u-1)*s+(2*v-1)*c
      return point(x,this.height(x,z)+1.65,z)
    })
  }
  lightning(a,b,tint,frame,o,width=38){
    if(!this.shine || !this.ready)return false
    const side=b.clone().sub(a).cross(facing).normalize()
    return this.shine.paint('lightning',frame,tint,o,1,(u,v)=>
      a.clone().lerp(b,u).addScaledVector(side,width*(.5-v)))
  }

  floor(p,h=1){p.y=this.height(p.x,p.z)+h;return p}
  glow(p,size,hex,alpha,stretch=1){
    // Keep the base of the falloff above the terrain. Wide upright flares
    // otherwise clip to a bright straight stripe along the ground plane.
    const clearance=Math.max(1.2,p.y-this.height(p.x,p.z)-.5)
    this.light.glow(p,size,hex,alpha,Math.min(stretch,clearance/(size*facing.z)))
  }
  line(a,b,r,hex,alpha,r2=r,fade=alpha){this.light.link(a,b,r,hex,alpha,r2,fade)}
  arc(p,r,start,end,width,hex,o,lift=0,followGround=false) {
    const n=Math.min(64,Math.max(6,Math.ceil((end-start)*Math.sqrt(r)*1.15)))
    let a,b
    for(let i=0;i<=n;i++) {
      const angle=start+(end-start)*i/n
      const c=polar(p,r-width,angle,lift),d=polar(p,r+width,angle,lift)
      if(followGround) {
        c.y=this.height(c.x,c.z)+lift+1.3
        d.y=this.height(d.x,d.z)+lift+1.3
      }
      if(i) this.light.quad(a,b,d,c,hex,o)
      a=c;b=d
    }
  }
  // Each rune sits on its local patch of terrain, including on ramps.
  seal(p,r,phase,pal,alpha,n=8) {
    if(r<8 || alpha<=0)return
    const [edge,hot]=pal
    this.arc(p,r,0,TAU,1.1,edge,alpha*.52,0,true)
    for(let i=0;i<n;i++) {
      const a=TAU*i/n+phase
      this.arc(p,r*.92,a,a+3.6/n,1,edge,alpha*.7,0,true)
      const l=this.floor(polar(p,r*.98,a-.075),2), right=this.floor(polar(p,r*.98,a+.075),2)
      const inner=this.floor(polar(p,r*.8,a),2), outer=this.floor(polar(p,r*1.06,a),2)
      this.light.tri(inner,l,right,edge,0,alpha,alpha)
      this.light.tri(outer,l,right,hot,alpha,alpha*.5,alpha*.5)
      this.glow(outer,5,edge,.65*alpha)
    }
  }
  shard(a,b,r,pal,alpha) {
    const [edge,hot,dark]=pal,c=a.clone().lerp(b,.24)
    let prev=polar(c,r,0)
    for(let i=1;i<=5;i++) {
      const next=polar(c,r,TAU*i/5)
      this.ink.tri(b,prev,next,i%2?edge:dark,alpha)
      this.ink.tri(a,prev,next,dark,alpha)
      this.light.tri(b,prev,next,i%3?edge:hot,.94*alpha,.05*alpha,.28*alpha)
      prev=next
    }
    this.line(c,b,r*.12,hot,.8*alpha,.14)
  }
  pulse(p,color,intensity,reach=92) {
    intensity*=this.light.exposure
    if(intensity>.08) this.pool?.pulseContinuousLight(p.x,p.y+7,p.z,color,intensity,reach)
  }
}
