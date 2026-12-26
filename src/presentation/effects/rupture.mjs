import {Color, DynamicDrawUsage, InstancedMesh, MeshBasicMaterial, Object3D, Vector3} from 'three'
import {RENDER_ORDER} from '../render-order.mjs'
import {cloudMaterial, releaseCloudMaterial} from './cloud.mjs'

const up=new Vector3(0,1,0)
const burstCount=17, sparkCount=28, clouds=12
const gravity=14
const _sharedSparkMat=new MeshBasicMaterial({toneMapped:false})
function batch(parent,box,name,material,count) {
  const mesh=new InstancedMesh(box,material,count)
  mesh.name=name
  mesh.instanceMatrix.setUsage(DynamicDrawUsage)
  mesh.frustumCulled=false
  mesh.visible=false
  mesh.raycast=()=>{}
  parent.add(mesh)
  return mesh
}
function publish(mesh,count) {
  mesh.count=count
  mesh.visible=count>0
  if(!count) return
  mesh.instanceMatrix.needsUpdate=true
  if(mesh.instanceColor) mesh.instanceColor.needsUpdate=true
}

// Coordinates stay in the stationary frame of the impact. Only
// the skeleton collapses. Earlier smoke and sparks cannot turn with it.
export class Rupture {
  active=true
  sample=new Object3D()
  colour=new Color()
  velocity=new Vector3()
  drift=new Vector3()
  states=new Float32Array(2*clouds)
  last=0
  constructor(asset,parent,id,port,contact,impact,style) {
    this.impact=impact
    this.port=port
    this.contact=contact
    this.explode=style==='explode'
    this.charred=style==='char'
    this.phase=id*2.39996
    parent.updateWorldMatrix(true,false)
    this.toLocal=parent.matrixWorld.clone().invert()
    this.smoke=batch(parent,asset.box,'Soot',cloudMaterial(asset,this.charred?0x5c5652:0x302c29,this.states,style),clouds)
    this.smoke.renderOrder=RENDER_ORDER.VFX_SMOKE
    if(this.charred) return
    this.sparks=batch(parent,asset.box,'HotFragments',_sharedSparkMat,sparkCount)
    this.sparks.renderOrder=RENDER_ORDER.VFX_GLOW
    this.traces=Array.from({length:sparkCount},(_,i)=>{
      const low=i>=burstCount, source=low?this.contact:port
      const seed=(id*.131+i*.618034)%1
      const phi=this.phase+i*2.4
      const speed=(this.explode?8:low?4.3:3.2)*(1+.73*seed)
      const vy=low ? .95+1.75*seed : 1.2+2.7*seed
      const hit=(vy+Math.sqrt(vy*vy+2*gravity*source.y))/gravity
      return {source,birth:(low?impact:0)+.064*seed,hit,vy,
        vx:Math.cos(phi)*speed,vz:Math.sin(phi)*speed,life:low?hit+.1:.34+.34*seed}
    })
  }
  update(age,wind) {
    if(!this.active) return
    const {sample:o,velocity:v,colour,drift}=this
    let n=0
    for(const {source,birth,hit,vy,vx,vz,life} of this.traces??[]) {
      const t=age-birth
      if(t<0 || t>=life) continue
      const f=t/life, bounce=t>=hit, arc=bounce?t-hit:t
      const rise=bounce?(gravity*hit-vy)*.32:vy
      const y=(bounce?0:source.y)+rise*arc-.5*gravity*arc*arc
      const d=(1-Math.exp(-2.1*t))/2.1
      o.position.set(source.x+vx*d,Math.max(.024,y),source.z+vz*d)
      v.set(vx*(1-2.1*d),rise-gravity*arc,vz*(1-2.1*d))
      const width=.024+.038*(1-f)
      o.scale.set(width,width+v.length()*.072*(1-f),width)
      o.quaternion.setFromUnitVectors(up,v.normalize())
      o.updateMatrix()
      this.sparks.setMatrixAt(n,o.matrix)
      this.sparks.setColorAt(n++,colour.setRGB(1.5-f,.015+.82*(1-f)**3,.11*(1-f)**5))
    }
    if(this.sparks) publish(this.sparks,n)

    const dt=age-this.last
    this.last=age
    if(wind?.gust>0) {
      const factor=dt*2.2*wind.gust/(1+.4*wind.gust)
      v.set(wind.x,0,wind.z).transformDirection(this.toLocal)
      drift.addScaledVector(v,factor)
    }
    o.quaternion.identity()
    n=0
    const count=this.charred?(this.impact?6:4):clouds
    for(let i=0;i<count;i++) {
      const dust=i>=(this.charred?4:5), seed=.1+((i*.618+this.phase)%1)
      const birth=dust?this.impact:(this.charred ? .215 : .026)*i
      const t=age-birth
      const f=t/(dust ? .51+.19*seed : 1.04+.34*seed)
      if(f<0 || f>=1) continue
      const phi=this.phase+i*2.4
      const dist=dust ? .2+1.9*(1-(1-f)**3) : (.19+.73*f)*seed
      const size=dust ? .47+1.4*f : this.explode ? 1.2+2.95*Math.sqrt(f) : this.charred ? .32+1.1*f : .48+1.53*Math.sqrt(f)
      o.position.copy(dust?this.contact:this.port)
      if(this.charred&&!dust && this.impact>0) {
        // Release subsequent ash wisps closer to the fallen body.
        const fall=Math.min(1,birth/this.impact)
        o.position.lerp(this.contact,.79*fall*fall)
      }
      o.position.x+=Math.cos(phi)*dist
      o.position.z+=Math.sin(phi)*dist
      o.position.y+=dust ? .23*f : .13+1.55*t
      if(!dust) o.position.addScaledVector(drift,t/Math.max(.001,age))
      o.scale.set(size,size*(dust ? .4 : this.charred ? 1.65 : 1.18),size)
      o.updateMatrix()
      this.smoke.setMatrixAt(n,o.matrix)
      this.states[2*n]=f
      this.states[2*n+1]=dust?-seed:seed
      n++
    }
    publish(this.smoke,n)
    // Landing dust is born at the model's actual impact, which can be
    // later than the old cut-off. Retire only after emitting an empty frame.
    if(age>Math.max(this.impact,this.charred?2.5:1.65)&&!this.smoke.visible&&!this.sparks?.visible){
      this.active=false
    }
  }
  dispose() {
    if(this.smoke) {
      this.smoke.removeFromParent()
      releaseCloudMaterial(this.smoke.material)
      this.smoke.dispose()
    }
    if(this.sparks) {
      this.sparks.removeFromParent()
      this.sparks.dispose()
    }
  }
}
