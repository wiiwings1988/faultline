import {
  Color, Matrix4, Mesh, Vector3, Vector4
} from 'three'
import {uniform, texture3D} from 'three/tsl'
import {fireProfile,FIREBAT} from '../../../units/firebat.ts'
import {RENDER_ORDER} from '../../render-order.mjs'
import {createFirebatVolumeMaterial} from './volume.mjs'
import {VaporTrail} from './vapor-trail.mjs'

export const UNITS_PER_METRE=FIREBAT.unitsPerMetre
const up = new Vector3(0,1,0)
const stillAir = new Vector3()
const clamp = n=>Math.max(0,Math.min(1,n))

function outlet(rig,name) {
  const node = rig.getObjectByName(name)
  if(!node?.userData.fxDirection) throw new Error('Missing Firebat attachment '+name)
  return {node,dir:new Vector3(...node.userData.fxDirection)}
}

function volumeMaterial(uniforms,vapor=false) {
  return createFirebatVolumeMaterial(uniforms,vapor)
}

// A detached plume keeps the last firing pose even if the suit immediately
// turns or vents. Allocate at most one per arm, sharing the box and noise map.
class Embers {
  world = new Matrix4()
  constructor(live) {
    this.inputs = {}
    for(const [key,uNode] of Object.entries(live.material.uniforms)) {
      if(key==='noiseMap') this.inputs[key] = texture3D(uNode.value)
      else if(uNode.value?.isVector4) this.inputs[key] = uniform(new Vector4().copy(uNode.value))
      else if(uNode.value?.isColor) this.inputs[key] = uniform(uNode.value.clone())
      else this.inputs[key] = uniform(uNode.value)
    }
    this.mesh = new Mesh(live.geometry,volumeMaterial(this.inputs))
    this.mesh.name = live.name.replace('Plume_', 'Embers_')
    this.mesh.renderOrder = RENDER_ORDER.VFX_FLAME
    this.mesh.matrixAutoUpdate = false
    this.mesh.raycast = ()=>{}
    live.parent.add(this.mesh)
  }
  release(inputs,world,time,basic) {
    for(const [key,{value}] of Object.entries(inputs)) {
      if(value?.isVector4) this.inputs[key].value.copy(value)
      else this.inputs[key].value = value
    }
    this.world.copy(world)
    this.since = time
    this.startPower = inputs.power.value
    this.startHead = inputs.head.value
    this.duration = basic ? .20 : .26+.03*inputs.heatLevel.value
    this.mesh.visible = true
  }
  update(clock) {
    if(!this.mesh.visible) return
    const t = (clock-this.since)/this.duration
    if(t<0 || t>=1) {
      this.mesh.visible = false
      return
    }
    const u = this.inputs
    u.clock.value = clock
    // A tap leaves a short puff. It cannot grow to full range on release.
    u.head.value = Math.min(1.10,this.startHead+.28*t*(2-t))
    u.tail.value = .055+.96*t
    u.power.value = this.startPower*.92*(1-t*t)
    this.mesh.matrix.copy(this.mesh.parent.matrixWorld).invert().multiply(this.world)
    this.mesh.matrixWorldNeedsUpdate = true
  }
  dispose() {
    this.mesh.removeFromParent()
    this.mesh.material.dispose()
  }
}

// One effect stream per arm. Its local coordinate system is the animated
// socket in metres, so this component never reads the camera or screen size.
class Stream {
  origin = new Vector3()
  axis = new Vector3()
  x = new Vector3()
  y = new Vector3()
  ventDrift = new Vector4(0,0,0,1)
  releasePoint = new Vector3()
  lastWorld = new Matrix4()
  firingMode = null
  embers = null
  constructor(asset,rig,tint,side) {
    this.side = side
    const suffix = side ? 'L' : 'R'
    this.arm = outlet(rig,'Flare_'+suffix)
    this.chest = outlet(rig,'Vent_'+suffix)
    this.inputs = {
      noiseMap:texture3D(asset.field), tint:uniform(new Color(tint)),
      clock:uniform(0), seed:uniform(0), power:uniform(0), head:uniform(0), tail:uniform(0),
      curveSide:uniform(side?1:-1), height:uniform(new Vector4()),
      reachCoord:uniform(new Vector4()), lateralCoord:uniform(new Vector4()),
      heatLevel:uniform(0), originRatio:uniform(0), arcRatio:uniform(0), inward:uniform(0)
    }
    this.flame = volumeMaterial(this.inputs)
    this.vapor = volumeMaterial({...this.inputs,ventDrift:uniform(this.ventDrift)},true)
    this.mesh = new Mesh(asset.box,this.flame)
    this.mesh.renderOrder = RENDER_ORDER.VFX_FLAME
    this.mesh.matrixAutoUpdate = false
    this.mesh.visible = false
    this.mesh.name = 'Plume_'+suffix
    this.mesh.raycast = ()=>{}
  }
  bendSmoke(drift) {
    const {x,y,axis,ventDrift} = this
    // Project into the original vent basis. A headwind may shorten the
    // plume along the nozzle axis, while keeping full crosswind deflection
    // and upward pauldron clearance without folding back through the chest.
    const rawAlong = drift.dot(axis)/axis.lengthSq()
    const along = Math.max(-.55,rawAlong)
    const dx = drift.dot(x)/x.lengthSq()
    const dy = drift.dot(y)/y.lengthSq()+(rawAlong<-.35 ? Math.min(.55,(-.35-rawAlong)*.38) : 0)
    // The VAPOR centreline lags its chord by at most 4/27 of the
    // transverse drift. Pad both sides without diluting the near jet.
    const scale = 1+.31*Math.max(Math.abs(dx),Math.abs(dy))
    ventDrift.set(dx,dy,along,scale)
    // Release on the same curve that the shader draws past the shoulder.
    const p = .52, lag = p*(1-p)**2, z = p+along*lag, step = p-lag
    this.releasePoint.copy(this.origin).addScaledVector(axis,z+along*step)
      .addScaledVector(x,-this.inputs.curveSide.value*.321*(1-Math.exp(-7.55*z))+dx*step)
      .addScaledVector(y,.13*z*z+dy*step)
    axis.multiplyScalar(1+along).addScaledVector(x,dx).addScaledVector(y,dy)
    x.multiplyScalar(scale)
    y.multiplyScalar(scale)
  }
  update(entity,clock,age,profile,drift) {
    const {mode,heat} = entity.firebat
    const steam = mode==='vent', basic = mode==='basic'
    const active = mode==='push' || (basic && this.side===1)
    if(clock<this.inputs.clock.value) {
      this.firingMode = null
      if(this.embers) this.embers.mesh.visible = false
    }
    if(this.firingMode && this.firingMode!==mode) {
      this.embers ??= new Embers(this.mesh)
      this.embers.release(this.inputs,this.lastWorld,clock,this.firingMode==='basic')
    }
    this.embers?.update(clock)
    this.firingMode = active ? mode : null
    this.mesh.visible = active || steam
    if(!this.mesh.visible) return
    const u = this.inputs
    this.mesh.material = steam ? this.vapor : this.flame
    this.mesh.renderOrder = steam ? RENDER_ORDER.VFX_SMOKE : RENDER_ORDER.VFX_FLAME
    u.clock.value = clock
    u.seed.value = this.side*.47+(steam ? .63 : 0)+entity.id*.113
    // A fast first surge, then a visibly widening front. Only the shader
    // uses this age, so the combat profile remains available immediately.
    const progress = clamp(age/(basic ? .18 : .23))
    // The first puff must clear the shoulders. Keep feeding both outlets
    // until the vent state ends, even on the last cooldown tick.
    u.head.value = steam ? .56+.47*clamp(age/.22)
      : .12+.98*progress*(1.32-.32*progress)
    u.heatLevel.value = steam||basic ? 0 : heat
    u.inward.value = steam||basic ? 0 : .4*(1-heat)**2
    const level = steam ? 1-.18*clamp(age/.4) :
      basic ? .71*clamp((age+.016)/.043) :
      (.73+.27*heat)*clamp((age+.02)/.075)
    u.power.value = Math.sqrt(level)

    const {node,dir} = steam ? this.chest : this.arm
    const {x,y,origin,axis} = this
    origin.setFromMatrixPosition(node.matrixWorld)
    axis.copy(dir).transformDirection(node.matrixWorld)
    const reach = profile.reach / UNITS_PER_METRE
    const half = profile.halfWidth / UNITS_PER_METRE
    let width, thickness
    if (steam) {
      axis.multiplyScalar(3.25)
      width = thickness = 3.12
    } else {
      // The two arms stay parallel during the push. The left-only stream
      // converges on the centre line. Both end at the logic profile's range.
      const pitch = axis.y / Math.max(.001,Math.hypot(axis.x,axis.z))
      u.originRatio.value=basic ? 1 : Math.max(FIREBAT.minOriginHalfWidth/profile.halfWidth,FIREBAT.originRatio)
      u.arcRatio.value=basic ? half/reach : 0
      axis.set(basic ? -origin.x : 0,0,reach-origin.z)
      axis.y = Math.max(.014-origin.y,axis.length()*pitch)
      width = basic ? half*2.87 : Math.max(half*2.02,(half-Math.abs(origin.x))*3.23)
      thickness = basic ? half*2.39 : (.97+.4*heat)*half*1.37
    }
    x.crossVectors(up,axis).normalize().multiplyScalar(width)
    y.crossVectors(axis,x).normalize().multiplyScalar(thickness)
    if(steam) this.bendSmoke(drift)
    this.mesh.matrix.makeBasis(x,y,axis).setPosition(
      origin.x+.5*axis.x,origin.y+.5*axis.y,origin.z+.5*axis.z
    )
    this.mesh.matrixWorldNeedsUpdate = true
    if(active) this.lastWorld.multiplyMatrices(this.mesh.parent.matrixWorld,this.mesh.matrix)
    u.height.value.set(x.y,y.y,axis.y,origin.y)
    u.reachCoord.value.set(x.z,y.z,axis.z,origin.z).divideScalar(reach)
    u.lateralCoord.value.set(x.x,y.x,axis.x,origin.x).divideScalar(half)
  }
  dispose() {
    this.embers?.dispose()
    this.vapor.dispose()
    this.flame.dispose()
  }
}

export class Exhaust {
  constructor(asset,rig,tint,parent) {
    this.asset = asset
    this.tint = tint
    this.parent = parent
    this.streams = [0,1].map(side=>new Stream(asset,rig,tint,side))
    for (const stream of this.streams) parent.add(stream.mesh)
  }
  get drifting() { return this.trail?.mesh.visible===true }
  get ventTail() { return this.trail?.remaining??0 }
  // Views built before wind support supply only the first three arguments.
  // Use the calm pose on every such frame, including after a strong gust.
  update(entity,time,age,drift=stillAir,wind) {
    const profile = fireProfile(entity.firebat)
    const emit = entity.firebat.mode==='vent' && wind?.gust>0
    // The parent has its new pose before Three's render-time matrix update.
    if(emit || this.drifting || entity.firebat.mode==='basic' || entity.firebat.mode==='push' ||
       this.streams.some(s=>s.firingMode || s.embers?.mesh.visible)) {
      this.parent.updateWorldMatrix(true,false)
    }
    for (const stream of this.streams) stream.update(entity,time,age,profile,drift)
    if(emit || this.drifting) {
      this.trail ??= new VaporTrail(this.asset,this.tint,this.parent,entity.id)
      this.trail.update(time,wind,emit ? this.streams : null)
    }
  }
  dispose() {
    this.trail?.dispose()
    for (const stream of this.streams) stream.dispose()
  }
}
