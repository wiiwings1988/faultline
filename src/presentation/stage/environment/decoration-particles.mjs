import * as T from 'three'
import {MeshBasicNodeMaterial} from 'three/webgpu'
import {
  Fn, attribute, varying, positionGeometry, modelViewMatrix, modelWorldMatrix, cameraProjectionMatrix,
  float, vec2, vec3, vec4,
  smoothstep, sin, cos, length, If, Discard,
} from 'three/tsl'

// One camera-facing batch per active layer. Centres are in the same space as
// the terrain (or the isolated model on the GM turntable), with real depth.
const limit=384
const turn=Math.PI*2
const palette={
  vent:new T.Color(0xb4cbd1),mist:new T.Color(0xabdbbf),
  spore:new T.Color(0xd6ff91),pollen:new T.Color(0xffdb7c),ember:new T.Color(0xff934a)
}

function buildDecorationParticleMaterial() {
  const aOrigin = attribute('origin', 'vec3')
  const aTint = attribute('tint', 'vec3')
  const aShape = attribute('shape', 'vec4')

  const s = sin(aShape.z), c = cos(aShape.z)
  const quadVert = positionGeometry.xy
  const discVert = vec2(c.mul(quadVert.x).sub(s.mul(quadVert.y)), s.mul(quadVert.x).add(c.mul(quadVert.y)))
  const vQuad = varying(quadVert, 'vDecoQuad')
  const vDisc = varying(discVert, 'vDecoDisc')
  const vInk = varying(vec4(aTint, aShape.y), 'vDecoInk')
  const vVapor = varying(aShape.w, 'vDecoVapor')

  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    depthTest: true,
    depthWrite: false,
  })
  mat.vertexNode = Fn(() => {
    const p = modelViewMatrix.mul(vec4(aOrigin, 1.0))
    const worldScale = length(modelWorldMatrix.mul(vec4(1.0, 0.0, 0.0, 0.0)).xyz)
    return cameraProjectionMatrix.mul(vec4(p.xy.add(quadVert.mul(aShape.x).mul(worldScale)), p.z, p.w))
  })()
  const out = Fn(() => {
    const r = length(vQuad)
    If(r.greaterThanEqual(1.0), () => { Discard() })
    const alpha = float(0.0).toVar()
    const light = vInk.rgb.toVar()
    If(vVapor.greaterThan(0.5), () => {
      const curl = sin(vec2(vDisc.y, vDisc.x).mul(7.0).add(sin(vDisc.mul(5.0))))
      const density = length(vDisc.add(curl.mul(0.105)))
      alpha.assign(float(1.0).sub(smoothstep(0.06, 1.0, density)).mul(float(1.0).sub(smoothstep(0.74, 1.0, r))))
      light.mulAssign(float(0.89).add(curl.x.mul(0.11)))
    }).Else(() => {
      const core = float(1.0).sub(smoothstep(0.16, 0.55, length(vDisc.mul(vec2(1.25, 0.94)))))
      alpha.assign(float(1.0).sub(smoothstep(0.0, 1.0, r)).mul(0.29).add(core.mul(0.71)))
      light.mulAssign(float(1.0).add(core.mul(0.63)))
    })
    return vec4(light, alpha.mul(vInk.a))
  })()
  mat.colorNode = out.rgb
  mat.opacityNode = out.a
  return mat
}

export class DecorationParticles {
  constructor(root){
    const g=new T.InstancedBufferGeometry()
    g.setIndex([0,1,2,0,2,3])
    g.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3))
    for(const [name,n] of [['origin',3],['shape',4],['tint',3]]){
      g.setAttribute(name,new T.InstancedBufferAttribute(new Float32Array(limit*n),n).setUsage(T.DynamicDrawUsage))
    }
    this.mesh=new T.Mesh(g,buildDecorationParticleMaterial())
    this.mesh.name='environment.decorations.air'
    this.mesh.frustumCulled=false
    this.mesh.visible=false
    root.add(this.mesh)
    this.begin()
  }
  begin(){this.mesh.geometry.instanceCount=0}
  finish(){
    const g=this.mesh.geometry
    this.mesh.visible=g.instanceCount>0
    if(this.mesh.visible)for(const name of ['origin','shape','tint']){
      const a=g.attributes[name]
      a.clearUpdateRanges()
      a.addUpdateRange(0,g.instanceCount*a.itemSize)
      a.needsUpdate=true
    }
  }
  // A short jet entrains a wider, slower cloud. Free motes keep their own
  // launch position and drift after the cap or valve has sprung back.
  emit(socket,time,span,wind){
    const {kind,point,normal,born,seed,amount,drift}=socket
    const spores=kind==='spore',steam=kind==='vent',hot=kind==='ember'
    const g=this.mesh.geometry,{origin,shape,tint}=g.attributes
    const n=steam?6:spores?12:hot?5:7
    const size=span*amount
    for(let i=0;i<n&&g.instanceCount<limit;i++){
      const fog=steam||(spores&&i<3)
      const launch=born+i*(steam?.058:.018)
      const t=time-launch
      const angle=seed+i*2.39996
      const v=.5+.5*Math.sin(7.33*angle)
      const life=(fog?(steam?1.46:.88):hot?1.02:1.84)*(.77+.36*v)
      if(t<=0||t>=life)continue
      const u=t/life,drag=1-Math.exp(-3.1*t)
      const jet=size*drag*(steam?.14:hot?.108:.084)*(.78+.38*v)
      const spread=size*(fog?.061:.159)*drag*(.37+.63*v)
      const lift=size*t*(fog?.115:hot?.21-.14*t:.185-.059*t)*(.74+v*.44)
      const breeze=(t-drag/3.1)*size*.126
      const pulse=wind?.events.length?wind.particle(time,socket.xz,point.y-socket.base,launch,'dust'):null
      const j=g.instanceCount++
      origin.setXYZ(j,
        point.x+normal.x*jet+spread*Math.cos(angle+u*.58)+drift.x*breeze+(pulse?.x??0),
        point.y+normal.y*jet+lift+(pulse?.y??0),
        point.z+normal.z*jet+spread*Math.sin(angle+u*.58)+drift.z*breeze+(pulse?.z??0))
      const alpha=T.MathUtils.smoothstep(u,0,.11)*(1-T.MathUtils.smoothstep(u,.38,1))
      const radius=size*(fog?.032+.096*u:(.013+.012*v)*(1-.35*u))
      // A signed 32-bit seed can be billions of radians. Reduce in JS
      // before the Float32 upload, preserving the sub-radian spin and
      // keeping the GPU sin/cos in range even on Metal's fast path.
      const spin=(angle+t*(v-.5)*2)%turn
      shape.setXYZW(j,radius,alpha*(fog?.32:.94),spin,fog?1:0)
      const color=palette[fog&&spores?'mist':kind]
      tint.setXYZ(j,color.r,color.g,color.b)
    }
  }
  dispose(){
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}
