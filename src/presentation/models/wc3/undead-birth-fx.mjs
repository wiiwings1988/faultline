// PLACEHOLDER_WC3. The local pack supplies the CORN pivots, motion and emission
// tracks, plus the original sheets referenced by the seven PopcornFX effects.
// Billboard sizes, trajectories and tint in this renderer are approximations.
import * as T from 'three'
import {RENDER_ORDER} from '../../render-order.mjs'
import {sampleBirthTrack as sample} from './birth-track.mjs'
import {getInverseObjectWorldMatrix} from './pose-cache.mjs'

const tau = 2*Math.PI
const cycle = n => n-Math.floor(n)
const smooth = T.MathUtils.smoothstep
const green = new T.Color(0x89ff63), mint = new T.Color(0xb3ffb0)
const pale = new T.Color(0xeeffe6), jade = new T.Color(0x52e388)
const axisX = new T.Vector3(1,0,0), axisY = new T.Vector3(0,1,0)
const cameraUp = new T.Vector3(0,Math.cos(.7),-Math.sin(.7))

export function createUndeadBirthFxAssets(raw) {
  if(!raw)return null
  const pixels=Uint8Array.fromBase64 ? Uint8Array.fromBase64(raw.rgba)
    : Uint8Array.from(atob(raw.rgba),c=>c.charCodeAt(0))
  const map=new T.DataTexture(pixels,raw.width,raw.height)
  map.minFilter=map.magFilter=T.LinearFilter
  map.needsUpdate=true
  const material=new T.MeshBasicMaterial({map,vertexColors:true,side:T.DoubleSide,
    blending:T.AdditiveBlending,transparent:true,depthWrite:false,toneMapped:false})
  material.forceSinglePass=true
  const idle=[]
  return {
    raw,material,idle,disposed:false,
    dispose(){
      this.disposed=true
      for(const batch of idle)batch.geometry.dispose()
      idle.length=0
      material.dispose()
      map.dispose()
    },
  }
}

// One indexed batch for the entire structure, including both light columns.
// All quads depth-test against the actual building, ground and nearby units.
class BirthBatch {
  right=new T.Vector3()
  up=new T.Vector3()
  radial=new T.Vector3()
  tangent=new T.Vector3()
  constructor(assets) {
    // Black Citadel has 3 splashes (7 cards each), 4 tower cards and
    // 2 upgrade emitters with 25 cards each, all in the same draw.
    const max=3*7+4+2*25
    const geometry=this.geometry=new T.BufferGeometry()
    const buffer=size=>new T.BufferAttribute(new Float32Array(max*4*size),size).setUsage(T.DynamicDrawUsage)
    geometry.setAttribute('position',this.position=buffer(3))
    geometry.setAttribute('color',this.color=buffer(4))
    geometry.setAttribute('uv',this.uv=buffer(2))
    const index=[]
    for(let i=0;i<4*max;i+=4)index.push(i,i+1,i+2,i,i+2,i+3)
    geometry.setIndex(index)
    geometry.boundingSphere=new T.Sphere(new T.Vector3(0,90,0),175)
    this.mesh=new T.Mesh(geometry,assets.material)
    this.mesh.name='WC3 undead construction emitters'
    this.mesh.userData.skipRemains=true
    this.mesh.renderOrder=RENDER_ORDER.VFX_GLOW
    this.mesh.raycast=()=>{}
    this.mesh.visible=false
    this.atlas=assets.raw
  }

  begin(parent){
    this.count=0
    const inverse=getInverseObjectWorldMatrix(parent)
    this.right.copy(axisX).transformDirection(inverse)
    this.up.copy(cameraUp).transformDirection(inverse)
  }

  quad(key,x,y,z,w,h,tint,alpha,frame=0,a=this.right,b=this.up) {
    if(alpha<.002)return
    const {pages,width,height}=this.atlas
    const [u,v,sx,sy,cols,rows]=pages[key]
    const idx=Math.floor(frame)%(cols*rows)
    const left=u+sx*(idx%cols),top=v+sy*Math.floor(idx/cols)
    for(let i=0;i<4;i++){
      const right=i===1||i===2, bottom=i>=2
      const dx=right?w*.5:-w*.5, dy=bottom?-h*.5:h*.5
      const j=this.count*4+i
      this.position.setXYZ(j,x+dx*a.x+dy*b.x,y+dx*a.y+dy*b.y,z+dx*a.z+dy*b.z)
      this.uv.setXY(j,(left+(right?sx-.5:.5))/width,(top+(bottom?sy-.5:.5))/height)
      this.color.setXYZW(j,tint.r,tint.g,tint.b,alpha)
    }
    this.count++
  }

  floor(key,x,y,z,size,angle,tint,alpha) {
    const c=Math.cos(angle),s=Math.sin(angle)
    this.radial.set(c,0,s)
    this.quad(key,x,y,z,size,size,tint,alpha,0,this.radial,this.tangent.set(-s,0,c))
  }
  beam(key,x,y,z,w,h,tint,alpha) {
    // The source strips peak at 80% of their height, near the pedestal.
    this.quad(key,x,y+h*.30,z,w,h,tint,alpha,0,this.right,axisY)
  }

  finish(){
    this.geometry.setDrawRange(0,this.count*6)
    this.mesh.visible=this.count>0
    if(!this.count)return
    this.position.needsUpdate=this.uv.needsUpdate=this.color.needsUpdate=true
  }
}

function summon(b,fx,ms,t) {
  const [x,base,z]=fx.center
  const y=base+sample(fx.lift,ms)+1.5
  const ring=sample(fx.ring,ms), column=sample(fx.column,ms), second=sample(fx.second,ms)
  // PortalLoop_UBirth. Keep the centre and moving rim aligned to the
  // original dark portal plane. The rune mesh belongs to the MDX itself.
  const pulse=cycle(t*.78)
  b.floor('ring',x,y,z,94+2.5*Math.sin(3.6*t),t*.4,pale,.69*ring)
  b.floor('wave',x,y+.35,z,60+78*pulse,-t*.23,mint,2.4*(1-pulse)*ring)
  b.floor('green',x,y+.6,z,99,0,pale,.47*ring)
  for(let i=0;i<6;i++){
    const angle=t*.6+i*tau/6, u=cycle(t*.64+i*.381966)
    b.beam('beam',x+Math.cos(angle)*33,y,z+Math.sin(angle)*33,13,48+34*u,pale,
      ring*(.28+.32*Math.sin(Math.PI*u)))
  }

  // PillarOfLight_UBirth: a spiral rising through the two sky-rune planes.
  b.beam('spike',x,y,z,82,198,pale,.69*column)
  b.quad('halo',x,y+9,z,55,42,green,.50*column)
  for(let i=0;i<5;i++){
    const u=cycle(t*.54+i/5)
    b.floor('spiral',x,y+3+125*u,z,80-34*u,t*2.7-5*u,pale,.58*column*Math.sin(Math.PI*u))
  }
  // SecondPillar_UBirth has a separate, later peak and fade.
  b.beam('ray',x,y,z,28,169,mint,.52*second)
  for(let i=0;i<12;i++){
    const u=cycle(t*(.45+.047*(i%4))+i*.618034)
    const angle=i*2.4+2.8*u, radius=17+14*Math.sin(i+u*3)
    const f=Math.sin(u*Math.PI)
    b.quad('point',x+radius*Math.cos(angle),y+137*u,z+radius*Math.sin(angle),
      3+4*f,9+13*f,mint,.82*second*f)
  }
  if(fx.splash)splash(b,fx.splash,t,sample(fx.water,ms))
}

function splash(b,origin,t,opacity) {
  if(opacity<.002)return
  const [x,y,z]=origin
  const u=cycle(t*1.13)
  b.quad('liquid',x,y+5,z,18,14,green,.86*opacity,64*u)
  b.quad('mist',x,y+7,z,26,17,green,.58*opacity,64*cycle(t*.71))
  b.floor('glow',x,y+1,z,16,0,green,.45*opacity)
  for(let i=0;i<4;i++){
    const age=cycle(u+i*.25), angle=i*2.4+t*.63
    b.quad('spark',x+9*age*Math.cos(angle),y+1+24*age*(1-age),z+9*age*Math.sin(angle),
      4,6,mint,opacity*(1-age),8*age)
  }
}

function upgrade(b,fx,ms,t,teamColor) {
  for(let i=0;i<fx.splashes.length;i++)splash(b,fx.splashes[i],t+i*.41,1)
  const [x,base,z]=fx.top
  const y=base+sample(fx.lift,ms)
  // Necropolis_Tower declares Game.TeamColor. Stagger the two short-lived
  // wisps so a new one rises as the other loses its luminous tip.
  b.quad('glow',x,y,z,42,41,teamColor,.75)
  b.quad('point',x,y,z,19,29,mint,.79)
  for(let i=0;i<2;i++){
    const u=cycle(t*.89+i*.5)
    b.quad('whisp',x,y+4+u*19,z,44,56,teamColor,smooth(u,0,.08),64*u)
  }
  // The Necropolis also emits during both Upgrade sequences. Black Citadel
  // adds a second origin on the attached Birth model.
  for(let i=0;i<fx.fires.length;i++){
    const [cx,cy,cz]=fx.fires[i]
    const a=t*(i?-.85:.94)
    b.quad('glow',cx,cy,cz,155,164,jade,.24+.05*Math.sin(3*t+i))
    for(let j=0;j<12;j++){
      const u=cycle(t*.61+j*.381966+i*.5), angle=a+j*tau/12
      const r=(i?43:62)+14*Math.sin(u*Math.PI)
      const px=cx+Math.cos(angle)*r, pz=cz+Math.sin(angle)*r
      const py=cy+u*79-23+i*22
      const energy=smooth(u,0,.09)*(1-smooth(u,.65,1))
      b.quad('flame',px,py,pz,56,87,pale,energy,u*64)
      b.quad('glow',px,py-8,pz,24,32,jade,.37*energy)
    }
  }
}

const inactive={update(){},warmup(){},dispose(){}}

export function createUndeadBirthFx(parent,code,data,teamColor=jade) {
  if(!data || code==='uzg1' || code==='uzg2')return inactive
  const fx=data.raw[code] ?? data.raw.base
  const draw=fx.top ? upgrade : summon
  const batch=data.idle.pop() ?? new BirthBatch(data)
  parent.add(batch.mesh)
  let disposed=false
  return {
    update(progress,time) {
      if(disposed)return
      batch.begin(parent)
      const ms=progress*60000
      draw(batch,fx,ms,time,teamColor)
      if(code==='ugol'){
        const {point,alpha}=data.raw.mine
        batch.quad('glow',point[0],point[1],point[2],37,37,jade,
          sample(alpha,ms)*(.65+.12*Math.sin(4.5*time)))
      }
      batch.finish()
    },
    warmup() { this.update(.65,.2) },
    dispose() {
      if(disposed)return
      disposed=true
      batch.mesh.removeFromParent()
      batch.mesh.visible=false
      if(data.disposed || data.idle.length>=6)batch.geometry.dispose()
      else data.idle.push(batch)
    },
  }
}
