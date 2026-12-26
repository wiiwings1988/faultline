import * as T from 'three'
import {MeshBasicNodeMaterial} from 'three/webgpu'
import {
  Fn,attribute,varying,positionGeometry,modelViewMatrix,modelWorldMatrix,cameraProjectionMatrix,
  texture,float,vec2,vec3,vec4,smoothstep,sin,cos,length,mix,max,abs
} from 'three/tsl'

const fires=32,crystals=48,tau=2*Math.PI
const {smoothstep:smooth}=T.MathUtils
const phaseOf=seed=>(Math.imul(seed^(seed>>>16),0x9e3779b1)>>>0)/4294967296
// The rotating GM turntable has no active battle wind.
const still={x:1,z:0,gust:0,baseGust:0}

// Filter a small, tileable random lattice at several frequencies. There is no
// external sprite, texture streaming delay or animation tied to wall time.
function lattice(){
  const bytes=new Uint8Array(64*64*4)
  let seed=137
  for(let i=0;i<bytes.length;i++){
    seed=(Math.imul(1664525,seed)+1013904223)>>>0
    bytes[i]=seed>>>24
  }
  const field=new T.DataTexture(bytes,64,64,T.RGBAFormat)
  field.wrapS=field.wrapT=T.RepeatWrapping
  field.magFilter=T.LinearFilter
  field.minFilter=T.LinearMipmapLinearFilter
  field.generateMipmaps=true
  field.needsUpdate=true
  return field
}

const falloff=(lo,hi,v)=>float(1).sub(smoothstep(lo,hi,v))

function material(kind,field){
  const base=attribute('wreckBase','vec3'),axis=attribute('wreckAxis','vec3')
  const shape=attribute('wreckShape','vec4')
  const corner=positionGeometry.xy
  const q=varying(corner,'vWreckCorner')
  const state=varying(shape.yzw,'vWreckState')
  const tint=varying(attribute('wreckTint','vec3'),'vWreckTint')
  const m=new MeshBasicNodeMaterial({
    transparent:true,depthTest:true,depthWrite:false,toneMapped:false,
    blending:kind==='spark'?T.AdditiveBlending:T.NormalBlending
  })

  // Smoke billows around its 3D centre. The other strips have two real
  // world-space endpoints so the tip can clear a ridge before the base.
  m.vertexNode=Fn(()=>{
    const a=modelViewMatrix.mul(vec4(base,1))
    const width=shape.x.mul(length(modelWorldMatrix.mul(vec4(1,0,0,0)).xyz))
    if(kind==='smoke'){
      return cameraProjectionMatrix.mul(vec4(a.xy.add(corner.mul(width)),a.z,a.w))
    }
    const d=modelViewMatrix.mul(vec4(axis,0)).xyz
    const right=vec2(d.y,d.x.negate()).div(max(.0001,length(d.xy)))
    const p=a.xyz.add(d.mul(corner.y.mul(.5).add(.5)))
    return cameraProjectionMatrix.mul(vec4(p.xy.add(right.mul(corner.x.mul(width))),p.z,1))
  })()

  const ink=Fn(()=>{
    const opacity=state.x,phase=state.y,seed=state.z
    const r=length(q)
    if(kind==='spark'){
      // Bright filament with a broad, dim corona. Round off both ends.
      const halo=falloff(0,1,abs(q.x)),core=falloff(.03,.36,abs(q.x))
      const alpha=halo.mul(.28).add(core.mul(.72)).mul(falloff(.61,1,abs(q.y)))
      return vec4(tint,mix(alpha,falloff(0,1,r),phase).mul(opacity))
    }
    const smoke=kind==='smoke'
    const position=smoke
      ?vec2(q.x.mul(cos(phase)).sub(q.y.mul(sin(phase))),q.y.mul(cos(phase)).add(q.x.mul(sin(phase))))
      :q
    const offset=smoke?seed.mul(.57):seed.mul(.57).sub(phase)
    const uv=position.mul(vec2(.033,.047)).add(vec2(seed,offset))
    // Integer octave offsets keep the flow continuous when phase wraps.
    const curl=texture(field,uv).rg.sub(.5)
    const folds=texture(field,uv.mul(2).add(curl.mul(.024))).rg.sub(.5)
    const detail=texture(field,uv.mul(5).add(folds.mul(.035))).r.sub(.5)
    const noise=curl.mul(.68).add(folds.mul(.34)).add(detail.mul(.17))
    if(smoke){
      const rim=length(q.add(noise.mul(.46)))
      const cloud=falloff(.02,.96,rim).mul(falloff(.69,1,r))
      const light=float(.94).add(noise.y.mul(.57)).add(q.y.mul(.24))
      return vec4(tint.mul(light),cloud.mul(opacity))
    }

    // Keep the hot throat attached to the engine. Distort the colder,
    // thinning plume more strongly than the base, including its silhouette.
    const h=q.y.mul(.5).add(.5)
    const width=mix(.84,.08,h).add(noise.y.mul(.41))
    const x=abs(q.x.add(noise.x.mul(h.mul(.82).add(.19))))
    const heat=width.sub(x)
    const alpha=smoothstep(-.13,.12,heat).mul(smoothstep(0,.15,h))
      .mul(falloff(.62,1,h)).mul(falloff(.82,1,abs(q.x)))
    const orange=mix(vec3(.69,.027,.002),vec3(1,.233,.006),smoothstep(-.06,.29,heat))
    const hot=mix(orange,vec3(1,.81,.28),smoothstep(.22,.65,heat).mul(falloff(.32,.76,h)))
    return vec4(hot,alpha.mul(opacity))
  })()
  m.colorNode=ink.rgb
  m.opacityNode=ink.a
  return m
}

// All sites share three draws: smoke, flame and the additive filaments.
class Batch{
  constructor(parent,kind,order,capacity,field){
    const g=this.geometry=new T.InstancedBufferGeometry()
    g.setIndex([0,1,2,0,2,3])
    g.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3))
    for(const [name,size] of [['wreckBase',3],['wreckAxis',3],['wreckShape',4],['wreckTint',3]]){
      const a=new T.InstancedBufferAttribute(new Float32Array(capacity*size),size)
      g.setAttribute(name,a.setUsage(T.DynamicDrawUsage))
    }
    this.capacity=capacity
    const mesh=this.mesh=new T.Mesh(g,material(kind,field))
    mesh.name='environment.aftermath.'+kind
    mesh.renderOrder=order
    mesh.visible=false
    g.instanceCount=0
    mesh.frustumCulled=false // the environment culls the emitting sites
    parent.add(mesh)
  }
  begin(){this.geometry.instanceCount=0}
  put(x,y,z,dx,dy,dz,radius,opacity,phase,seed,r=1,g=1,b=1){
    const geom=this.geometry
    if(geom.instanceCount>=this.capacity||opacity<.003)return
    const i=geom.instanceCount++,a=geom.attributes
    a.wreckBase.setXYZ(i,x,y,z)
    a.wreckAxis.setXYZ(i,dx,dy,dz)
    a.wreckShape.setXYZW(i,radius,opacity,phase,seed)
    a.wreckTint.setXYZ(i,r,g,b)
  }
  finish(){
    const n=this.geometry.instanceCount
    this.mesh.visible=n>0
    if(!n)return
    for(const a of Object.values(this.geometry.attributes)){
      if(!a.isInstancedBufferAttribute)continue
      a.clearUpdateRanges()
      a.addUpdateRange(0,n*a.itemSize)
      a.needsUpdate=true
    }
  }
  dispose(){
    this.mesh.removeFromParent()
    this.geometry.dispose()
    this.mesh.material.dispose()
  }
}

export class AftermathFX{
  plumes=new Map()
  constructor(parent,wind,order){
    this.wind=wind
    this.field=lattice()
    this.smoke=new Batch(parent,'smoke',order.VFX_SMOKE,fires*8,this.field)
    this.flame=new Batch(parent,'flame',order.VFX_FLAME,fires*3,this.field)
    this.spark=new Batch(parent,'spark',order.VFX_GLOW,fires*7+crystals*8,this.field)
    this.layers=[this.smoke,this.flame,this.spark]
  }
  update(time,settings,emitters){
    const blend=settings?.weatherBlend
    const wet=blend?(blend.rain+blend.snow*.68):((settings?.weather==='rain'?1:settings?.weather==='snow'?.68:0)*(settings?.intensity??0))
    let hot=0,cold=0
    for(const plume of this.plumes.values())plume.visible=false
    for(const layer of this.layers)layer.begin()
    for(const site of emitters){
      if(site.kind==='fire'&&hot++<fires)this.burn(site,time,wet)
      if(site.kind==='spark'&&cold++<crystals)this.arc(site,time)
    }
    for(const [seed,plume] of this.plumes)if(!plume.visible)this.plumes.delete(seed)
    for(const layer of this.layers)layer.finish()
  }
  burn({x,y,z,size,seed},time,wet){
    const phase=phaseOf(seed),angle=tau*phase
    let plume=this.plumes.get(seed)
    if(!plume||plume.pos[0]!==x||plume.pos[1]!==z){
      plume={pos:[x,z],particles:[]}
      this.plumes.set(seed,plume)
    }
    plume.visible=true
    const pos=plume.pos,air=this.wind?.sample(time,pos)??still
    const h=size*(1-.35*wet),bend=Math.min(.88,.21*air.gust)
    this.spark.put(x,y-.42*h,z,0,1.23*h,0,.61*h,.17+.045*Math.sin(time*11+angle),1,0,1,.23,.025)
    for(let i=0;i<3;i++){
      const a=angle+2.4*i
      const height=h*(i===0?1:.68)*(.96+.14*Math.sin(8*time+a)+.09*Math.sin(17*time+3*a))
      const px=i?.165*h*Math.cos(a):0,pz=i?.165*h*Math.sin(a):0
      const lean=height*(bend+.069*Math.sin(5*time+a))
      this.flame.put(x+px,y-.09*h,z+pz,air.x*lean+px*.35,height,air.z*lean+pz*.35,
        h*(i?.26:.39),i?.83:.99,(time*(.091+i*.012))%1,phase+.28*i)
    }

    for(let i=0;i<14;i++){
      const smoke=i<8
      const life=smoke?2.46:1.19
      const cycle=time/life+phase+(smoke?i/8:i/6)
      const generation=Math.floor(cycle)
      const u=cycle-generation,age=u*life,born=time-age
      const a=angle+i*2.4+generation*1.41
      const rnd=.5+.5*Math.sin(5.7*a)
      // Store the launch velocity so changing GM wind cannot pull an
      // already released plume to the other side of its source.
      let flow=plume.particles[i]
      if(flow?.generation!==generation){
        const dir=this.wind?.sample(born)??still
        const gust=this.wind?.sample(born,pos).baseGust??0
        flow=plume.particles[i]={generation,x:dir.x,z:dir.z,gust}
      }
      // Integrate the local impulse once using the same birth time as
      // the plume. Using total gust here would apply blast motion twice.
      const pulse=this.wind?.events.length?this.wind.particle(time,pos,h*.48,born,'dust'):null
      const drift=size*flow.gust*.87*(age-(1-Math.exp(-3*age))/3)
      const radius=size*(smoke?.12+.31*u:.12+.48*u)
      const X=x+flow.x*drift+Math.cos(a+u)*radius+(pulse?.x??0)
      const Z=z+flow.z*drift+Math.sin(a+u)*radius+(pulse?.z??0)
      const Y=y+h*(smoke?.47+u*(2.42+.42*rnd):.36+u*(1.99+.81*rnd)-.67*u*u)+(pulse?.y??0)
      const alpha=smooth(u,0,.13)*(1-smooth(u,.43,1))
      if(smoke){
        const soot=.025+.079*u+.031*rnd+.033*wet
        this.smoke.put(X,Y,Z,0,0,0,size*(.34+.57*u),alpha*(.61-.15*wet),
          (a+age*(rnd-.5)*1.5)%tau,rnd,soot+.094*(1-u)**7,soot*.94,soot*(.85+.26*u))
      }else{
        this.spark.put(X,Y,Z,size*.036*flow.x,size*(.069+.084*rnd),size*.036*flow.z,
          Math.max(.64,size*.04),alpha*(1-.74*wet)*(.64+.34*Math.sin(23*time+a)),0,0,1.5,.41+.27*rnd,.049)
      }
    }
  }
  arc({x,y,z,size,seed},time){
    const phase=phaseOf(seed),period=5.2+3.7*phase
    const t=(time+period*phase)%period
    if(t>.34)return
    const pulse=Math.max(0,1-Math.abs(t-.08)/.08,.71-Math.abs(t-.26)/.103)
    const a=phase*tau+Math.floor((time+period*phase)/period)*2.37
    let X=x,Y=y,Z=z
    this.spark.put(x,y-size*.38,z,0,size*.96,0,size*.42,pulse*.48,1,0,.047,.54,1)
    for(let i=1;i<=7;i++){
      const u=i/7,jitter=Math.sin(27*i+Math.floor(t*21)+a)*size*.14
      const nx=x+size*u*Math.cos(a)-jitter*Math.sin(a)
      const ny=y+size*(.2*u+.52*Math.sin(u*Math.PI))+jitter
      const nz=z+size*u*Math.sin(a)+jitter*Math.cos(a)
      this.spark.put(X,Y,Z,nx-X,ny-Y,nz-Z,Math.max(.77,.127*size),pulse,0,0,.19,1.13,1.56)
      X=nx;Y=ny;Z=nz
    }
  }
  dispose(){
    this.plumes.clear()
    for(const layer of this.layers)layer.dispose()
    this.field.dispose()
  }
}
