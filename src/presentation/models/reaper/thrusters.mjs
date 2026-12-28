import {BoxGeometry,Color,Float32BufferAttribute,InstancedMesh,LatheGeometry,
  Matrix4,Mesh,MeshStandardMaterial,Quaternion,Vector2,Vector3} from 'three'
import {MeshBasicNodeMaterial} from 'three/webgpu'
import {
  Fn, uniform, varying, positionGeometry, positionViewDirection, modelViewMatrix, instanceIndex,
  referenceAttribute,
  float, vec2, vec3, vec4, mat3, mat4,
  mix, smoothstep, step, abs, sin, cos, exp, min, max, dot, normalize,
  If, Loop, select,
} from 'three/tsl'
import {RENDER_ORDER} from '../../render-order.mjs'
import {JetDust} from './jet-dust.mjs'

function buildThrusterMaterial(tintHex) {
  const tintU = uniform(new Color(tintHex))
  const clockU = uniform(0)
  const bootCutU = uniform(new Vector2(1, 1))

  const jetSpanVert = select(
    instanceIndex.greaterThanEqual(3),
    float(-1.0),
    select(instanceIndex.equal(0), float(1.0), select(instanceIndex.equal(1), bootCutU.x, bootCutU.y)),
  )
  const vJetSpan = varying(jetSpanVert, 'vThrusterSpan')
  const vEntry = varying(positionGeometry, 'vThrusterEntry')
  const rayVert = Fn((_, builder) => {
    const obj = builder.object
    const instMat = obj?.instanceMatrix ? referenceAttribute('instanceMatrix', 'mat4') : mat4()
    const mv = modelViewMatrix.mul(instMat)
    return mat3(mv).inverse().mul(positionViewDirection.negate())
  })()
  const vRay = varying(rayVert, 'vThrusterRay')

  const out = Fn(() => {
    const d = normalize(vRay)
    const edge = mix(vec3(-1.0, -1.0, 0.0), vec3(1.0), step(vec3(0.0), d))
    const span = abs(edge.sub(vEntry)).div(max(abs(d), vec3(0.00001)))
    const distanceInside = min(span.x, min(span.y, span.z))
    const res = vec4(0.0).toVar()

    If(vJetSpan.lessThan(0.0), () => {
      const q = vEntry.add(d.mul(distanceInside.mul(0.5)))
      const heat = exp(dot(q.xy, q.xy).mul(-5.2))
      res.assign(vec4(mix(tintU, vec3(1.0), heat.mul(0.46)), heat.mul(0.58).mul(min(1.0, distanceInside))))
    }).Else(() => {
      const stepSize = distanceInside.mul(0.1)
      const p = vEntry.add(d.mul(stepSize.mul(0.5))).toVar()
      const hot = float(0.0).toVar()
      const fuel = float(0.0).toVar()
      const haze = float(0.0).toVar()
      Loop(10, () => {
        const z = p.z.mul(vJetSpan)
        const pulse = sin(z.mul(31.0).sub(clockU.mul(37.0)))
        const bend = vec2(sin(z.mul(16.0).sub(clockU.mul(26.0))), cos(z.mul(22.0).sub(clockU.mul(33.0)))).mul(z.mul(z).mul(0.115))
        const uv2 = p.xy.add(bend)
        const tip = select(vJetSpan.lessThan(1.0), float(1.0).sub(smoothstep(0.76, 1.0, p.z)), float(1.0))
        const fall = float(1.0).sub(smoothstep(0.2, 1.0, z)).mul(tip)
        const w = float(0.47).mul(float(1.0).sub(z.mul(0.76)).add(pulse.mul(0.06))).mul(mix(0.46, 1.0, smoothstep(0.0, 0.16, z)))
        const r2 = dot(uv2, uv2).div(w.mul(w))
        hot.addAssign(exp(r2.mul(-4.6)).mul(float(1.0).sub(smoothstep(0.12, 0.72, z))).mul(tip))
        fuel.addAssign(exp(r2.mul(-1.1)).mul(fall).mul(float(1.0).add(pulse.mul(0.17))))
        haze.addAssign(exp(dot(uv2, uv2).mul(-4.0)).mul(fall))
        p.addAssign(d.mul(stepSize))
      })
      const core = float(1.0).sub(exp(hot.negate().mul(stepSize).mul(7.0)))
      const glow = float(1.0).sub(exp(fuel.mul(6.2).add(haze.mul(1.08)).negate().mul(stepSize)))
      res.assign(vec4(mix(tintU.mul(1.45), vec3(1.0), core), glow))
    })
    return res
  })()

  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    toneMapped: false,
  })
  mat.uniforms = {tint: tintU, clock: clockU, bootCut: bootCutU}
  mat.colorNode = out.rgb
  mat.opacityNode = out.a
  return mat
}
const forward=new Vector3(0,0,1)
// Mount and vectoring pivot from the 01L study in 01M chest bone space.
const seat=new Vector3(-.035225,-.005728,-.237069)
const pivot=new Vector3(-.105441,-.005728,-.315400)

export class ThrusterKit {
  constructor(){
    const dark=0x39424c,steel=0x979999,bronze=0xad733e
    const profile=[[.04,0,dark],[.047,.1,steel],[.034,.14,dark],[.034,.55,dark],
      [.046,.59,steel],[.044,.7,dark],[.049,.73,bronze],[.049,.79,bronze],
      [.043,.82,dark],[.052,.9,steel],[.052,1,steel],[.04,1,steel],[.034,.9,dark],[0,.89,0x141a21]]
    const g=this.nozzle=new LatheGeometry(profile.map(([r,z])=>new Vector2(r,z)),12)
    const colors=[]
    for(let i=0;i<g.attributes.position.count;i++)colors.push(...new Color(profile[i%profile.length][2]).toArray())
    g.setAttribute('color',new Float32BufferAttribute(colors,3))
    g.rotateX(Math.PI/2)
    this.alloy=new MeshStandardMaterial({vertexColors:true,metalness:.67,roughness:.39})
    this.volume=new BoxGeometry(2,2,1).translate(0,0,.5)
  }
  dispose(){
    this.nozzle.dispose()
    this.alloy.dispose()
    this.volume.dispose()
  }
}

// Both suits share the aperture and the same three team-coloured volumes.
// Only the ground suit needs two extra instances for surface contact.
class JetSet {
  origin=new Vector3()
  dir=new Vector3()
  size=new Vector3()
  rot=new Quaternion()
  matrix=new Matrix4()
  constructor(kit,parent,tint,count){
    const collar=this.collar=new Mesh(kit.nozzle,kit.alloy)
    const jets=this.jets=new InstancedMesh(kit.volume,buildThrusterMaterial(tint),count)
    collar.name='Reaper central nozzle'
    jets.name='Reaper thrust'
    jets.renderOrder=RENDER_ORDER.VFX_FLAME
    jets.frustumCulled=false
    jets.raycast=collar.raycast=()=>{}
    jets.visible=collar.visible=false
    parent.add(collar,jets)
  }
  // Pick the live exhaust instance, not a static copy of the authored port.
  thrustLight(out){
    const jets=this.jets
    if(!jets.visible||!jets.parent)return 0
    const m=jets.instanceMatrix.array
    const length=Math.hypot(m[8],m[9],m[10])
    if(length<.01)return 0
    jets.localToWorld(out.set(m[12],m[13],m[14]))
    return Math.min(1,length*1.3)
  }
  mount(frame,base,hinge){
    this.origin.copy(hinge).applyMatrix4(frame).addScaledVector(this.dir,.12)
    this.collar.position.copy(base).applyMatrix4(frame)
    const shaft=this.size.subVectors(this.origin,this.collar.position)
    this.collar.scale.z=shaft.length()
    this.collar.quaternion.setFromUnitVectors(forward,shaft.normalize())
  }
  place(slot,radius,length){
    this.rot.setFromUnitVectors(forward,this.dir)
    // A closed port must still provide an invertible transform for the ray.
    const r=Math.max(.0001,radius)
    this.size.set(r,r,Math.max(.0001,length))
    this.jets.setMatrixAt(slot,this.matrix.compose(this.origin,this.rot,this.size))
  }
  dispose(){
    this.collar.removeFromParent()
    this.jets.removeFromParent()
    this.jets.material.dispose()
    this.jets.dispose()
  }
}

const flickerAt=t=>1+.054*Math.sin(43*t)+.031*Math.sin(79*t)
// 01L air mounts in the authored rig's thousandths of standing height.
const airSeat=new Vector3(0,150,118),airPivot=new Vector3(0,130,215)
const airSole=new Vector3(0,-87,49-.36*167)

export class FlightThrusters extends JetSet {
  inverse=new Matrix4()
  frame=new Matrix4()
  counter=new Quaternion()
  constructor(kit,root,tint){
    super(kit,root,tint,3)
    this.chest=root.getObjectByName('R001_Thorax')
    this.feet=['R007_Sole_R','R069_Sole_L'].map(name=>root.getObjectByName(name))
    this.collar.visible=true
  }
  relative(node){
    node.updateWorldMatrix(true,false)
    return this.frame.multiplyMatrices(this.inverse,node.matrixWorld)
  }
  update(time,drive,rise,turn=0){
    const {jets,dir,origin}=this
    const root=jets.parent
    root.updateWorldMatrix(true,false)
    this.inverse.copy(root.matrixWorld).invert()
    // Cancel the flight controller's bank and pitch for vertical exhaust.
    // The animated chest and boots still own the three points of origin.
    this.counter.copy(root.quaternion).invert()
    dir.set(-.1*turn,-.21-.42*rise,-1).normalize().applyQuaternion(this.counter)
    this.mount(this.relative(this.chest),airSeat,airPivot)
    const power=Math.max(drive,rise)
    jets.visible=power>.01
    if(!jets.visible)return
    jets.material.uniforms.clock.value=time
    const flicker=flickerAt(time)
    const thrust=power*(1+.28*Math.abs(turn))
    this.place(0,.234*Math.sqrt(thrust),(.8+.375*rise)*thrust*flicker)
    dir.set(0,-1,0).applyQuaternion(this.counter)
    const gain=power*(1+.26*Math.abs(turn)+.35*rise)
    for(let i=0;i<this.feet.length;i++){
      origin.copy(airSole).applyMatrix4(this.relative(this.feet[i]))
      this.place(i+1,.145*Math.sqrt(gain),.46*gain*flicker)
    }
    jets.instanceMatrix.needsUpdate=true
  }
}

export class Thrusters extends JetSet {
  groundPoint=new Vector3()
  constructor(kit,parent,chest,feet,tint,{volume,surfaceHeightAt}){
    super(kit,parent,tint,5)
    this.chest=chest
    this.volume=volume
    this.surfaceHeightAt=surfaceHeightAt
    this.pads=feet.map(({foot,ends:[heel,toe]},i)=>({
      foot,sign:i===0?-1:1,point:heel.clone().lerp(toe,.36),contact:new Vector3()
    }))
  }
  update(enabled,glide,time,height,windAt){
    const {collar,jets,origin,dir}=this
    collar.visible=enabled
    jets.visible=false
    if(!enabled){
      if(this.dust?.mesh.visible)this.dust.reset()
      return
    }
    const mount=this.chest.matrixWorld
    const pitch=.21+.09*(glide?.push??0)+.5*(glide?.brake??0)
    const yaw=glide?.yaw??0
    dir.set(-Math.sin(yaw)*Math.cos(pitch),-Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch))
    this.mount(mount,seat,pivot)
    if(!glide||!(glide.power>.001||height>.003)){
      this.dust?.update(time,windAt,this.pads,0)
      return
    }
    jets.visible=true
    jets.material.uniforms.clock.value=time
    const flicker=flickerAt(time)
    const bend=Math.abs(glide.corner)
    const thrust=glide.power*(1+.28*bend)
    // Preserve the one physical nozzle. Increase projected plume length
    // and radius independently so the white core clears the folded wings.
    this.place(0,.13*1.8*Math.sqrt(thrust),(.32+.15*glide.push)*2.5*thrust*flicker)
    const amount=Math.min(1,height/.105)
    const gain=1+.26*bend+.35*glide.push
    const reach=(.46+.13*glide.brake)*gain*amount*flicker
    const radius=.145*Math.sqrt(amount*gain)
    // The actor's frame already follows the slope. Roll and ankle pitch
    // move the outlets, never the direction of the vertical lift jets.
    dir.set(0,-1,0)
    if(this.surfaceHeightAt)jets.parent.updateWorldMatrix(true,false)
    const world=jets.parent.matrixWorld
    for(let i=0;i<2;i++){
      const pad=this.pads[i]
      origin.copy(pad.point).applyMatrix4(pad.foot.matrixWorld)
      // The tilted plane through the actor centre can miss the ground at
      // either boot on a ramp. Sample the visual surface in battlefield units.
      let floor=0
      if(this.surfaceHeightAt){
        const p=this.groundPoint.set(origin.x,0,origin.z).applyMatrix4(world)
        floor=(this.surfaceHeightAt(p.x,p.z)-p.y)/Math.max(.001,world.elements[5])
      }
      const gap=Math.max(0,origin.y-floor-.045)
      const length=Math.min(gap,reach)
      jets.material.uniforms.bootCut.value.setComponent(i,length/Math.max(.0001,reach))
      this.place(i+1,radius,length)
      pad.contact.set(origin.x,floor+.043,origin.z)
      // Air still reaches the ground after the raised knee's visible flame
      // fades. Ease down the response rather than pulsing with the flicker.
      pad.pressure=amount*Math.min(1,gap/.045)*Math.max(0,Math.min(1,1+(.46*gain-gap)/.22))
      origin.copy(pad.contact)
      origin.y+=.034
      this.place(i+3,radius*2.36*pad.pressure,.064*pad.pressure)
    }
    jets.instanceMatrix.needsUpdate=true
    const force=amount*(.68+.42*glide.push+.34*bend+.58*glide.brake)
    if(force>.08&&this.volume)this.dust??=new JetDust(this.volume,jets.parent)
    this.dust?.update(time,windAt,this.pads,force>.08?force:0)
  }
  dispose(){
    this.dust?.dispose()
    super.dispose()
  }
}
