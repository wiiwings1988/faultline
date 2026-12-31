// PLACEHOLDER_WC3. The local build resolves which CORN emitter is active,
// the source texture pages, and the BirthLink section times and surfaces.
// Sprite motion is a battlefield adaptation, not an embedded PKB runtime.
import * as T from 'three'
import {RENDER_ORDER} from '../../render-order.mjs'
import {getInverseObjectWorldMatrix,nodePositionInRoot,rigPointToRoot} from './pose-cache.mjs'

const right=new T.Vector3(1,0,0), up=new T.Vector3(0,Math.cos(.7),-Math.sin(.7))
const humanDust=new T.Color(0xe2d3b9), orcDust=new T.Color(0xdcb08d)
const pale=new T.Color(0xffe7ac), white=new T.Color(0xffffff), silver=new T.Color(0xd1f5ff)
const tau=2*Math.PI
const smooth=T.MathUtils.smoothstep
const cycle=value=>value-Math.floor(value)
const inactive={update(){},warmup(){},dispose(){}}

export function createFactionBirthFxAssets(raw) {
  if(!raw)return null
  const bytes=Uint8Array.fromBase64 ? Uint8Array.fromBase64(raw.rgba)
    : Uint8Array.from(atob(raw.rgba),c=>c.charCodeAt(0))
  const texture=new T.DataTexture(bytes,raw.width,raw.height)
  texture.magFilter=texture.minFilter=T.LinearFilter
  texture.needsUpdate=true
  const make=blending=>{
    const mat=new T.MeshBasicMaterial({map:texture,vertexColors:true,transparent:true,
      blending,side:T.DoubleSide,depthWrite:false,toneMapped:false})
    mat.forceSinglePass=true
    return mat
  }
  const smoke=make(T.NormalBlending), light=make(T.AdditiveBlending)
  const idle=[]
  return {
    raw,smoke,light,idle,disposed:false,
    dispose(){
      this.disposed=true
      for(const batch of idle)batch.dispose()
      idle.length=0
      smoke.dispose()
      light.dispose()
      texture.dispose()
    },
  }
}

// World-space, depth-tested quads. Each site reuses one smoke/debris draw
// and one light draw. Night Elf sites only submit light.
class Cards {
  constructor(material,atlas,capacity,order) {
    const geometry=new T.BufferGeometry()
    const buffer=n=>new T.BufferAttribute(new Float32Array(capacity*4*n),n).setUsage(T.DynamicDrawUsage)
    geometry.setAttribute('position',this.xyz=buffer(3))
    geometry.setAttribute('color',this.rgba=buffer(4))
    geometry.setAttribute('uv',this.uv=buffer(2))
    const indices=[]
    for(let i=0;i<capacity*4;i+=4)indices.push(i,i+1,i+2,i,i+2,i+3)
    geometry.setIndex(indices)
    geometry.boundingSphere=new T.Sphere(new T.Vector3(0,80,0),205)
    this.mesh=new T.Mesh(geometry,material)
    this.mesh.name='WC3 construction particles'
    this.mesh.visible=false
    this.mesh.userData.skipRemains=true
    this.mesh.raycast=()=>{}
    this.mesh.renderOrder=order
    this.atlas=atlas
  }

  quad(batch,key,frame,x,y,z,w,h,angle,color,alpha) {
    if(alpha<.003)return
    const [u,v,s,n]=this.atlas.pages[key]
    const i=Math.floor(frame)%(n*n)
    const left=u+(i%n)*s, top=v+Math.floor(i/n)*s
    const c=Math.cos(angle),sn=Math.sin(angle)
    const a=batch.right,b=batch.up
    for(let j=0;j<4;j++){
      const r=j===1||j===2, bot=j>=2
      const dx=(r ? .5 : -.5)*w,dy=(bot ? -.5 : .5)*h
      const px=c*dx-sn*dy,py=c*dy+sn*dx
      const offset=this.count*4+j
      this.xyz.setXYZ(offset,x+a.x*px+b.x*py,y+a.y*px+b.y*py,z+a.z*px+b.z*py)
      this.rgba.setXYZW(offset,color.r,color.g,color.b,alpha)
      this.uv.setXY(offset,(left+(r?s-.5:.5))/this.atlas.width,(top+(bot?s-.5:.5))/this.atlas.height)
    }
    this.count++
  }

  flush() {
    this.mesh.visible=this.count>0
    if(this.count===0)return
    this.mesh.geometry.setDrawRange(0,this.count*6)
    this.xyz.needsUpdate=this.rgba.needsUpdate=this.uv.needsUpdate=true
  }
}

class BirthBatch {
  right=new T.Vector3()
  up=new T.Vector3()
  origin=new T.Vector3()
  constructor(data) {
    // Up to 8 simultaneous work points with 2 smoke layers and 4 chips each.
    this.smoke=new Cards(data.smoke,data.raw,48,RENDER_ORDER.VFX_SMOKE)
    // Eight leaf lights, six stone lights and twelve moving motes.
    this.light=new Cards(data.light,data.raw,32,RENDER_ORDER.VFX_GLOW)
  }

  begin(parent) {
    this.smoke.count=this.light.count=0
    const inverse=getInverseObjectWorldMatrix(parent)
    this.right.copy(right).transformDirection(inverse)
    this.up.copy(up).transformDirection(inverse)
  }

  dispose(){
    this.smoke.mesh.geometry.dispose()
    this.light.mesh.geometry.dispose()
  }
}

function surfaceAt(stages,ms) {
  for(let i=stages.length-1;i>0;i--)if(ms>=stages[i][0])return stages[i]
  return stages[0]
}

// Use the attachment's authored section changes to pick the actual working
// surfaces. Material indices are irrelevant to the fixed emitter positions.
function assembly(b,form,rig,parent,p,t,seed) {
  const orc=form.graph.startsWith('orc')
  const size=form.graph.endsWith('_large') ? 1.26 : form.graph.endsWith('_small') ? .76 : 1
  const count=Math.round(6*size)
  const dust=orc ? orcDust : humanDust
  const strength=(1-smooth(p,.96,1))*smooth(p,0,.008)
  const [ox,oy,oz]=form.pivot
  for(let i=0;i<count;i++){
    const rate=.68+(i%3)*.066
    const ticks=t*rate+i*.618034+seed
    const age=cycle(ticks)
    const seconds=age/rate
    const id=Math.floor(ticks)+i*13
    const section=surfaceAt(form.stages,p*form.duration-seconds*1000)
    const k=1+3*((id*3+i+Math.floor(seed*8))%8)
    const q=rigPointToRoot(parent,rig,section[k],section[k+1],section[k+2],b.origin)
    const angle=form.yaw+Math.atan2(q.z-oz,q.x-ox)+.27*Math.sin(id)
    const c=Math.cos(angle),s=Math.sin(angle)
    const x=q.x+c*2,z=q.z+s*2,y=Math.max(4,q.y+oy*.42)
    const cloud=(23+22*age)*size
    const f=strength*smooth(age,0,.09)*(1-smooth(age,.47,1))
    b.smoke.quad(b,'smoke',age*64,x+8*c*age,y+age*18,z+8*s*age,cloud,cloud*.85,.41*id,dust,.79*f)
    b.smoke.quad(b,'wisp',id,x+age*11*c,y+age*9,z+age*11*s,cloud*.94,cloud*.75,id+age*.51,dust,.46*f)
    // A brief tool glint where the chips separate, never a permanent light.
    b.light.quad(b,'flare',0,x,y+2,z,20,20,0,pale,.95*strength*(1-smooth(age,.012,.15)))
    for(let j=0;j<4;j++){
      // Keep each chip on a ballistic arc, then hold at its landing point.
      const v=24+4*j, gravity=350
      const land=(v+Math.sqrt(v*v+2*gravity*(y-1.5)))/gravity
      const flight=Math.min(land,seconds)
      const a=angle+.41*(j-1.5),d=flight*(19+5*j)*size
      const h=y+flight*(v-flight*gravity*.5)
      const key=j<2 ? 'wood' : orc ? (j===2?'iron':'stone') : 'gears'
      const w=size*(6+2*(j%2))
      b.smoke.quad(b,key,id+j,x+d*Math.cos(a),h,z+d*Math.sin(a),w,w,id+flight*(j%2?8:-9),white,
        strength*(1-smooth(seconds-land,.04,.19))*(1-smooth(age,.94,1)))
    }
  }
}

// TeamColor_NBirth uses three flare sheets. Follow the actual growing
// canopy and the emerging stones, with no additional leaves or tree meshes.
const socketCache=new WeakMap()
function nightSockets(rig) {
  if(!rig)return []
  if(!socketCache.has(rig)){
    const sockets=[]
    rig.traverse(node=>{
      if(node.isBone && /^(?:canopy_0[1-8]|rock_(?:01|04|07|10|13|16))_bind_jnt$/.test(node.name))sockets.push(node)
    })
    socketCache.set(rig,sockets)
  }
  return socketCache.get(rig)
}

function nightBirth(b,form,rig,parent,sockets,team,p,t,seed) {
  const alpha=smooth(p,0,.025)*(1-smooth(p,.93,1))
  for(let i=0;i<sockets.length;i++){
    const pos=nodePositionInRoot(parent,sockets[i],b.origin)
    if(!pos || pos.y<1)continue
    const w=sockets[i].name.startsWith('rock') ? 31 : 40
    const pulse=.63+.23*Math.sin(t*3+i*2.4)
    b.light.quad(b,'halo',0,pos.x,pos.y+5,pos.z,w,w,0,team,alpha*pulse)
  }
  const center=rigPointToRoot(parent,rig,form.pivot[0],form.pivot[1],form.pivot[2],b.origin)
  for(let i=0;i<12;i++){
    const u=cycle(i*.618034+t*(.31+.037*(i%4))+seed)
    const a=i*2.4+t*.48+u*1.7,r=49+9*Math.cos(i+u*tau)
    const x=center.x+r*Math.cos(a), y=center.y+4+u*95, z=center.z+r*Math.sin(a)
    const f=alpha*Math.sin(Math.PI*u)
    b.light.quad(b,'flare',0,x,y,z,16,16,0,team,f)
    if(i%2===0)b.light.quad(b,'point',0,x,y,z,6,8,0,silver,.73*f)
  }
}

export function createFactionBirthFx(parent,code,data,teamColor=silver,body) {
  const form=data?.raw.forms[code]
  if(!form)return inactive
  const rig=body.birth?.link?.rig ?? parent
  const night=form.graph==='teamcolor_nbirth'
  const sockets=night ? nightSockets(rig) : null
  const seed=cycle((body.entity?.id ?? 0)*.618034)
  const b=data.idle.pop() ?? new BirthBatch(data)
  if(!night)parent.add(b.smoke.mesh)
  parent.add(b.light.mesh)
  let disposed=false
  return {
    update(progress,time) {
      if(disposed)return
      b.begin(parent)
      if(!body.entity?.halted) {
        if(night)nightBirth(b,form,rig,parent,sockets,teamColor,progress,time,seed)
        else assembly(b,form,rig,parent,progress,time,seed)
      }
      b.smoke.flush()
      b.light.flush()
    },
    warmup(){
      this.update(.58,.21)
      // A flare can be between pulses; include both pipelines in prewarm.
      if(!b.light.count){
        b.light.quad(b,'flare',0,0,10,0,12,12,0,white,.1)
        b.light.flush()
      }
    },
    dispose(){
      if(disposed)return
      disposed=true
      b.smoke.mesh.removeFromParent()
      b.light.mesh.removeFromParent()
      b.smoke.mesh.visible=b.light.mesh.visible=false
      if(data.disposed || data.idle.length>=6)b.dispose()
      else data.idle.push(b)
    },
  }
}
