import {DataTexture,LinearFilter,Vector4} from 'three'

const sat=n=>Math.min(1,Math.max(0,n))
const blue=[.065,.52,1],green=[.13,1,.19]
const byte=n=>Math.round(sat(n)*255)
const sampleCount=[0,3,5,8,12]
const rates=[0,10,15,25,30]
const edges=[24,40,64,88,112]
const spiralX=Float64Array.from({length:Math.max(...sampleCount)},(_,k)=>Math.cos(k*2.39996))
const spiralZ=Float64Array.from({length:Math.max(...sampleCount)},(_,k)=>Math.sin(k*2.39996))

// Move a small, texel-snapped irradiance grid with the view. Radiance is
// emitted by the illuminated surface patches, not by another point light.
// The alpha channel carries receiver heights for rejecting airborne objects.
export class LocalBounce {
  window=new Vector4()
  lastTime=-Infinity
  updates=0
  emitters=0
  patches=0
  uploads=0
  #steady=false
  #deposits=[]
  constructor(field,quality){
    this.field=field
    this.quality=quality
    const side=this.side=edges[quality]
    this.bytes=new Uint8Array(side*side*4)
    this.local=new DataTexture(this.bytes,side,side)
    this.local.name='indirect.local'
    this.local.minFilter=this.local.magFilter=LinearFilter
    this.indices=new Int32Array(side*side)
    this.energy=new Float32Array(side*side*3)
  }
  index(x,z){
    const {cols,rows,width,height}=this.field
    return Math.min(rows-1,Math.max(0,Math.floor(z*rows/height)))*cols+
      Math.min(cols-1,Math.max(0,Math.floor(x*cols/width)))
  }
  align(bounds){
    const n=this.side
    const pitch=2*Math.ceil(Math.max(bounds.w,bounds.h+230)/(2*(n-6)))
    const x=pitch*(Math.floor((bounds.x+bounds.w*.5)/pitch)-n/2)
    const z=pitch*(Math.floor((bounds.y+bounds.h*.5+74)/pitch)-n/2)
    if(this.pitch===pitch&&this.window.x===x&&this.window.y===z)return false
    this.pitch=pitch
    this.window.set(x,z,1/(pitch*n),1/(pitch*n))
    const {heights}=this.field
    for(let j=0,k=0;j<n;j++)for(let i=0;i<n;i++,k++){
      const b=this.index(x+(i+.5)*pitch,z+(j+.5)*pitch)
      this.indices[k]=b
      this.bytes[k*4+3]=byte((heights[b]+64)/320)
    }
    return true
  }
  // Direct incident flux is multiplied by the hit surface's albedo and
  // diluted over the solid angle of the patch. Block steep intervening
  // ledges in both the incoming and outgoing legs of the bounce.
  occluded(x,y,z,u,h,v,dist){
    const {step,heights}=this.field
    // Trace the sloping segment, not the higher endpoint. Allow a small
    // receiver bias for the discretised height of the illuminated patch.
    const spans=Math.max(2,Math.min(8,Math.ceil(dist/step)))
    for(let j=1;j<spans;j++){
      const t=j/spans
      if(heights[this.index(x+(u-x)*t,z+(v-z)*t)]>y+(h-y)*t+2.5)return true
    }
    return false
  }
  scatter(x,y,z,range,red,green,blue,power){
    const {heights,albedo,width,height,step}=this.field
    const {pitch,window,side:n,quality,energy,indices}=this
    const reach=Math.min(235,range*1.42)
    const end=n*pitch
    if(x<window.x-reach||x>window.x+end+reach||z<window.y-reach||z>window.y+end+reach)return
    this.emitters++
    const count=sampleCount[quality]
    const spread=Math.max(22,Math.min(107,range*.61))
    const radius=spread/pitch
    // Deterministic spiral quadrature, no temporal jitter when paused.
    for(let k=0;k<count;k++){
      const r=range*.65*Math.sqrt((k+.22)/count)
      const u=x+spiralX[k]*r,v=z+spiralZ[k]*r
      if(u<0||v<0||u>=width||v>=height)continue
      const b=this.index(u,v),floor=heights[b]
      if(floor< -32)continue
      const dy=y-floor
      if(dy<=0||this.occluded(x,y,z,u,floor,v,r))continue
      const sq=r*r+dy*dy
      if(sq>=range*range)continue
      const nx=heights[this.index(u-step,v)]-heights[this.index(u+step,v)]
      const nz=heights[this.index(u,v-step)]-heights[this.index(u,v+step)]
      const incidence=sat((nx*(x-u)+nz*(z-v)+2*step*dy)/Math.sqrt((nx*nx+nz*nz+4*step*step)*sq))
      if(incidence<.01)continue
      const flux=power*incidence*(1-sq/(range*range))**2*2.8/count
      const a=flux*red*albedo[b*3]/255,g=flux*green*albedo[b*3+1]/255,c=flux*blue*albedo[b*3+2]/255
      const cx=(u-window.x)/pitch-.5,cz=(v-window.y)/pitch-.5
      const lo=Math.max(0,Math.ceil(cx-radius)),hi=Math.min(n-1,Math.floor(cx+radius))
      const top=Math.max(0,Math.ceil(cz-radius)),bottom=Math.min(n-1,Math.floor(cz+radius))
      this.patches++
      for(let j=top;j<=bottom;j++)for(let i=lo;i<=hi;i++){
        const idx=j*n+i,h=heights[indices[idx]]
        const d=((i-cx)**2+(j-cz)**2)/(radius*radius)
        if(d>=1||h< -32||Math.abs(h-floor)>spread)continue
        if(d>.05&&this.occluded(u,floor+3,v,window.x+(i+.5)*pitch,h+7,window.y+(j+.5)*pitch,spread*Math.sqrt(d)))continue
        const w=(1-d)**2/(1+2*d+Math.abs(h-floor)/spread)
        energy[3*idx]+=a*w
        energy[3*idx+1]+=g*w
        energy[3*idx+2]+=c*w
      }
    }
  }
  update(time,bounds,lights,entities){
    const moved=this.align(bounds)
    const q=this.quality
    if(!moved&&(!q||(time>=this.lastTime&&time-this.lastTime<1/rates[q])))return
    this.lastTime=time
    this.updates++
    // Keep the original accumulation order (point lights first, then
    // deposits) and Float32 rounding. The previous grid is already a
    // complete static cache whenever there was no local dynamic light.
    const previous=this.patches
    const deposits=this.#deposits
    const {window,pitch,side}=this
    const end=pitch*side
    let dirty=moved||!this.#steady
    let count=0
    if(q)for(const e of entities){
      if(e.hp<=0||e.started===false)continue
      const vent=e.kind==='sc2_geyser'
      if(!vent&&e.kind!=='sc2_mineral'&&e.kind!=='ore')continue
      const reach=(vent?105:87)*1.42
      if(e.x<window.x-reach||e.x>window.x+end+reach||e.y<window.y-reach||e.y>window.y+end+reach)continue
      if(deposits[count]!==e.x||deposits[count+1]!==e.y||deposits[count+2]!==vent)dirty=true
      deposits[count++]=e.x
      deposits[count++]=e.y
      deposits[count++]=vent
    }
    if(deposits.length!==count){deposits.length=count;dirty=true}
    let dynamic=false
    if(q)for(const l of lights){
      if(!l.isPointLight||!l.visible||!(l.intensity>.01)||l.distance<=1)continue
      const {x,y,z}=l.position
      const range=Math.min(260,l.distance),reach=Math.min(235,range*1.42)
      if(x<window.x-reach||x>window.x+end+reach||z<window.y-reach||z>window.y+end+reach)continue
      if(!dynamic){
        dynamic=true
        this.energy.fill(0)
        this.patches=this.emitters=0
      }
      const power=l.decay===0?l.intensity:l.intensity/Math.max(1,(l.distance*.3)**l.decay)
      this.scatter(x,y,z,range,l.color.r,l.color.g,l.color.b,Math.min(6,power))
    }
    if(!dynamic){
      if(!dirty)return
      this.energy.fill(0)
      this.patches=this.emitters=0
    }
    this.#steady=!dynamic
    for(let i=0;i<count;i+=3){
      const x=deposits[i],z=deposits[i+1],vent=deposits[i+2]
      const color=vent?green:blue
      const h=this.field.heights[this.index(x,z)]
      this.scatter(x,h+(vent?30:24),z,vent?105:87,color[0],color[1],color[2],vent?1.85:1.25)
    }
    if(!moved&&!previous&&!this.patches)return
    // Stationary resource deposits are steady emitters. Updating them
    // must not queue a GPU texture write until their footprint changes.
    let changed=moved
    for(let i=0,j=0;i<this.bytes.length;i+=4,j+=3){
      const r=byte(this.energy[j]),g=byte(this.energy[j+1]),b=byte(this.energy[j+2])
      if(this.bytes[i]===r&&this.bytes[i+1]===g&&this.bytes[i+2]===b)continue
      this.bytes[i]=r
      this.bytes[i+1]=g
      this.bytes[i+2]=b
      changed=true
    }
    if(changed){
      this.local.needsUpdate=true
      this.uploads++
    }
  }
  dispose(){this.local.dispose()}
}
