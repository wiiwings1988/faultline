import {DynamicDrawUsage,InstancedMesh,Matrix4,Vector3} from 'three'
import {cloudMaterial, releaseCloudMaterial} from '../../effects/cloud.mjs'
import {RENDER_ORDER} from '../../render-order.mjs'

// One draw per venting suit. Alternate outlets and reuse a bounded pool.
// Positions and velocities are in battlefield units, independent of the rig.
const interval = 1/16, lifetime = 1.12, drag = 12
const capacity = Math.ceil(lifetime/interval)+2

export class VaporTrail {
  particles = Array.from({length:capacity},()=>({
    position:new Vector3(),velocity:new Vector3(),born:-Infinity,seed:0
  }))
  flow = new Vector3()
  previousPorts = [new Vector3(),new Vector3()]
  local = new Matrix4()
  transform = new Matrix4()
  states = new Float32Array(2*capacity)
  cursor = 0
  next = null
  remaining = 0

  constructor(asset,tint,parent,id) {
    this.id = id
    const material = cloudMaterial(asset,tint,this.states)
    this.mesh = new InstancedMesh(asset.box,material,capacity)
    this.mesh.name = 'VentTrail'
    this.mesh.renderOrder = RENDER_ORDER.VFX_SMOKE
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage)
    this.mesh.raycast = ()=>{}
    this.mesh.count = 0
    this.mesh.visible = false
    parent.add(this.mesh)
  }

  release(ports,world,back=0) {
    const side = this.cursor%2, port = ports[side]
    const puff = this.particles[this.cursor++ % capacity]
    puff.born = this.next
    puff.seed = (this.id*.131+this.cursor*.618034)%1
    puff.position.copy(port.releasePoint).applyMatrix4(world).lerp(this.previousPorts[side],back)
    // Smoke is already moving with the air as it clears the armour.
    puff.velocity.subVectors(port.releasePoint,port.origin).transformDirection(world)
      .multiplyScalar(17).add(this.flow)
  }

  update(time,wind,ports) {
    const mesh = this.mesh, world = mesh.parent.matrixWorld
    if(time<this.lastTime) {
      this.lastTime = time
      this.cursor = 0
      for(const puff of this.particles) puff.born = -Infinity
      this.next = null
    }
    // Give ordinary breezes more travel while limiting the reach of blasts.
    const flow = this.flow
    if(wind?.gust>0) flow.set(wind.x,0,wind.z).multiplyScalar(92*wind.gust/(1+.41*wind.gust))
    else flow.set(0,0,0)
    if(!ports) this.next = null
    else if(time!==this.lastTime) {
      // Open both vents together, then stagger the following wisps.
      if(this.next===null) {
        this.next = time
        this.release(ports,world)
      }
      // Retain the emission cadence across slow frames. Skip only puffs
      // that have already expired, then place each at its birth position.
      const expired = time-lifetime-this.next
      if(expired>0) this.next += Math.ceil(expired/interval)*interval
      while(this.next<=time) {
        const back = time>this.lastTime ? (time-this.next)/(time-this.lastTime) : 0
        this.release(ports,world,back)
        this.next += interval
      }
      for(let side=0;side<2;side++)
        this.previousPorts[side].copy(ports[side].releasePoint).applyMatrix4(world)
    }

    this.local.copy(world).invert()
    let count = 0
    this.remaining = 0
    for(const puff of this.particles) {
      const t = time-puff.born
      if(t>=lifetime) continue
      // Exact exponential drag over this frame, including partial first
      // frames. An old puff keeps its momentum when the wind changes.
      const dt = time-Math.max(puff.born,this.lastTime??time)
      const follow = 1-Math.exp(-drag*dt)
      const lift = 10+8*puff.seed
      puff.position.addScaledVector(puff.velocity,follow/drag).addScaledVector(flow,dt-follow/drag)
      puff.position.y += lift*dt
      puff.velocity.lerp(flow,follow)

      const age = t/lifetime, size = (13+23*age)*(.88+.24*puff.seed)
      this.remaining = Math.max(this.remaining,1-age)
      this.transform.makeScale(size,size*.86,size).setPosition(puff.position)
      mesh.setMatrixAt(count,this.transform.premultiply(this.local))
      this.states[2*count] = age
      this.states[2*count+1] = puff.seed
      count++
    }
    this.lastTime = time
    mesh.visible = count>0
    mesh.count = count
    if(count) {
      mesh.instanceMatrix.needsUpdate = true
      mesh.computeBoundingSphere()
    }
  }
  dispose() {
    this.mesh.removeFromParent()
    releaseCloudMaterial(this.mesh.material)
    this.mesh.dispose()
  }
}
