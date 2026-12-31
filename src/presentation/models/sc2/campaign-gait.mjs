// PLACEHOLDER_SC2. Distance per complete cycle in unscaled model units.
// Measure the planted foot (or claw) sweeping back in the local Walk clip.
// Some cinematic movementSpeed fields use different units or are zero.
import {DynamicDrawUsage, LinearInterpolant} from 'three'
import {tunnelCycles, tunnelLength} from './abathur-motion.mjs'

const travel = {
  scx_hero_marshal:1.48, scx_hero_bastion:1.28, scx_hero_shade:1.63,
  scx_hero_cinder:2, // hull suspension; the two belts have their own pitch
  scx_hero_thorn:1.20, scx_hero_matron:1.79, scx_hero_ram:3.06,
  scx_hero_mind:tunnelLength,
  scx_hero_weaver:2.78,
  scx_odin:2.62, scx_dragoon:.83, scx_brutalisk:1.51,
}

// These three rigs have a fast toe-off and a much slower planted section.
// Each entry is the rearward support speed over 1/20 of a normalized cycle,
// in model units per cycle. Bridge flight between supports monotonically.
const supportRates = {
  scx_hero_vow:[5.6,3.26,3.1,4.45,3.75,2.9,2.26,1.95,2.65,5.3,3.84,2.98,3.36,4.38,3.62,2.78,2.26,2.1,2.6,4.75],
  scx_hero_flicker:[2.23,2.62,2.35,2.24,2.06,1.56,1.49,2.65,3.79,2.96,2.12,2.17,2.04,2.02,2,2.04,1.92,2.38,4.15,3.05],
  scx_hero_oracle:[2.21,2.61,2.34,2.23,2.11,2.01,1.93,2.6,3.82,2.96,2.14,2.18,2.01,2,2.01,2.4,2.56,2.4,4.15,3.05],
}

export function campaignGait(key, walk) {
  if (Object.hasOwn(supportRates,key)) {
    const rates = supportRates[key], distance = [0], phase = [0]
    for (const speed of rates) {
      distance.push(distance.at(-1)+speed/rates.length)
      phase.push(phase.length/rates.length)
    }
    const gait = new GroundGait(walk,distance.at(-1))
    gait.timing = new LinearInterpolant(distance,phase,1)
    return gait
  }
  if (!Object.hasOwn(travel,key)) return null
  if (key === 'scx_hero_mind') return new GroundGait(
    {key:'burrow',names:['Tunnel','Stand B','Stand']},tunnelLength,tunnelCycles)
  return new GroundGait(walk,travel[key])
}

class GroundGait {
  constructor(pose, stride, cycles=1) {
    this.pose = {...pose, scrubProgress:0}
    this.stride = stride
    this.cycles = cycles
    this.progress = 0
  }

  get phase() {
    return (this.pose.scrubProgress * this.cycles) % 1
  }

  breakTravel() {
    this.x = this.y = undefined
  }

  walking(e) {
    return e.moving && !e.castWindup && !e.spell?.startsWith('Channel:') && !e.heroView?.spinning
  }

  sample(e, dt, scale, transit) {
    if (transit) return this.breakTravel()
    const x = this.x, y = this.y
    this.x = e.x
    this.y = e.y
    if (!this.walking(e) || e.halted || dt <= 0 || x === undefined) return
    const distance = Math.hypot(e.x - x, e.y - y)
    const stride = this.stride * scale
    // Exclude discontinuous positions (the stage samples offscreen at 4 Hz).
    if (distance > 0 && distance < stride) {
      this.progress = (this.progress + distance / (stride * this.cycles)) % 1
      this.pose.scrubProgress = this.timing ? this.timing.evaluate(this.progress * this.stride)[0] : this.progress
    }
  }
}

// The transport's Walk animates the suspension but has no tread bones.
// Its tread strips use opposite UV directions. Keep each vehicle's small
// strip geometries private so stopping one vehicle never freezes another.
export class TransportTracks {
  strips = []

  bind(mesh, name) {
    if (name !== 'Tank_Treads_L1' && name !== 'Tank_Treads_R1') return
    const source = mesh.geometry
    if (!source.attributes.uv) return
    const geometry = source.clone()
    const uv = geometry.attributes.uv
    uv.setUsage(DynamicDrawUsage)
    mesh.geometry = geometry
    this.strips.push({mesh,source,geometry,uv,side:name === 'Tank_Treads_L1'?1:-1,phase:0})
  }

  reset() {
    this.x = undefined
    for (const belt of this.strips) this.scroll(belt,0)
  }

  scroll(belt,phase) {
    if (phase===belt.phase) return
    const {uv,source} = belt
    for (let i=0;i<uv.count;i++) uv.setY(i,source.attributes.uv.getY(i)+phase)
    uv.needsUpdate=true
    belt.phase=phase
  }

  sample(e,dt,scale) {
    const angle=e.hullAngle??e.angle
    const x=this.x, y=this.y, heading=this.heading
    this.x=e.x
    this.y=e.y
    this.heading=angle
    if (x===undefined || !dt || e.halted || !(scale>0) || !Number.isFinite(angle+heading)) return
    const dx=e.x-x, dy=e.y-y
    const turn=Math.atan2(Math.sin(angle-heading),Math.cos(angle-heading))
    if ((!dx && !dy && !turn) || Math.hypot(dx,dy)>=2*scale) return
    const dir=heading+turn/2
    const forward=e.moving?(dx*Math.cos(dir)+dy*Math.sin(dir))/scale:0
    for (const belt of this.strips) {
      // The ground run spans 1.83 model units and 6.62 repeats. Half gauge .813.
      const advance=(forward+turn*.813*belt.side)*belt.side*(6.62/1.83)
      this.scroll(belt,(belt.phase+advance)%1)
    }
  }

  dispose() {
    for (const {mesh,geometry,source} of this.strips) {
      if (mesh.geometry===geometry) mesh.geometry=source
      geometry.dispose()
    }
    this.strips.length=0
  }
}
