import * as T from 'three'
import {LightScheduler} from './light-scheduler.mjs'
import {PointLightNode} from 'three/webgpu'
import {If} from 'three/tsl'

const POOL_SIZE = 8
const PARK_Y = -9000

/**
 * WebGPU/TSL PointLightNode with a warp-uniform zero-intensity skip and per-fragment
 * cutoff skip. Prevents the 8 permanently mounted battlefield pool lights from running
 * 8x full GGX + Clearcoat BRDF evaluations on every unit, building, and terrain pixel
 * when idle or out of range (replacing the WebGL1/2 ShaderChunk string patch).
 */
class GuardedPointLightNode extends PointLightNode {
  static get type() {
    return 'GuardedPointLightNode'
  }

  setup(builder) {
    this.colorNode = this.baseColorNode || this.colorNode

    if (this.light.castShadow) {
      if (builder.object.receiveShadow) {
        this.setupShadow(builder)
      }
    } else if (this.shadowNode !== null) {
      this.disposeShadow()
    }

    const colorSum = this.colorNode.r.add(this.colorNode.g).add(this.colorNode.b)
    If(colorSum.greaterThan(0.0), () => {
      const directLightData = this.setupDirect(builder)
      if (directLightData) {
        const litSum = directLightData.lightColor.r.add(directLightData.lightColor.g).add(directLightData.lightColor.b)
        If(litSum.greaterThan(0.0), () => {
          builder.lightsNode.setupDirectLight(builder, this, directLightData)
        })
      }
    })
  }
}

let pointLightGuardInstalled = false
function installPointLightZeroGuard() {
  if (pointLightGuardInstalled) return
  pointLightGuardInstalled = true
  const chunk = T.ShaderChunk?.lights_fragment_begin
  if (typeof chunk !== 'string' || chunk.includes('faultline-point-light-guard')) return
  const needle = `		pointLight = pointLights[ i ];
		getPointLightInfo( pointLight, geometryPosition, directLight );
		#if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_POINT_LIGHT_SHADOWS )
		pointLightShadow = pointLightShadows[ i ];
		directLight.color *= ( directLight.visible && receiveShadow ) ? getPointShadow( pointShadowMap[ i ], pointLightShadow.shadowMapSize, pointLightShadow.shadowIntensity, pointLightShadow.shadowBias, pointLightShadow.shadowRadius, vPointShadowCoord[ i ], pointLightShadow.shadowCameraNear, pointLightShadow.shadowCameraFar ) : 1.0;
		#endif
		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );`
  if (!chunk.includes(needle)) return
  // Skip point-light distance math and full GGX/clearcoat BRDF when a parked pool
  // light is off (warp-uniform) or the fragment lies outside its cutoff radius.
  const guarded = `		/* faultline-point-light-guard */
		pointLight = pointLights[ i ];
		if ( dot( pointLight.color, vec3( 1.0 ) ) > 0.0 ) {
			getPointLightInfo( pointLight, geometryPosition, directLight );
			if ( directLight.visible ) {
				#if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_POINT_LIGHT_SHADOWS )
				pointLightShadow = pointLightShadows[ i ];
				directLight.color *= ( directLight.visible && receiveShadow ) ? getPointShadow( pointShadowMap[ i ], pointLightShadow.shadowMapSize, pointLightShadow.shadowIntensity, pointLightShadow.shadowBias, pointLightShadow.shadowRadius, vPointShadowCoord[ i ], pointLightShadow.shadowCameraNear, pointLightShadow.shadowCameraFar ) : 1.0;
				#endif
				RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
			}
		}`
  T.ShaderChunk.lights_fragment_begin = chunk.replace(needle, guarded)
}
installPointLightZeroGuard()

/**
 * Zero-recompilation 8-light transient & frame-pulsed battlefield PointLight pool.
 *
 * All 8 lights stay permanently mounted and `visible = true` (parked at `intensity = 0` when idle)
 * so Three.js `NUM_POINT_LIGHTS` never changes mid-battle and never triggers a shader recompile hitch.
 * Uses `decay = 0` so Three.js's `(1 - (d / distance)^4)^2` window matches `DirectionalLight(2.31)` lux directly.
 */
export class BattlefieldLightPool {
  #lights = []
  #slots = []
  #frameCursor = 0
  #buildings = new LightScheduler()
  #available = []
  #enabled = false

  get enabled(){ return this.#enabled }
  configure(enabled,tier){
    if(this.#enabled!==enabled)this.#buildings.reset()
    this.#enabled=enabled
    this.#buildings.setTier(tier)
  }
  near(x,y,z,r){return this.#buildings.inView(x,y,z,r)}
  setView(bounds){this.#buildings.setView(bounds)}
  offer(x,y,z,color,intensity,radius,group,key){
    if(this.#enabled)this.#buildings.offer(x,y,z,color,intensity,radius,group,key)
  }
  buildingStats(){return {enabled:this.#enabled,...this.#buildings.stats()}}

  constructor(scene) {
    installPointLightZeroGuard()
    for (let i = 0; i < POOL_SIZE; i++) {
      const light = new T.PointLight(0xffffff, 0, 0.01, 0)
      light._lightNode = GuardedPointLightNode
      light.castShadow = false
      light.position.set(0, PARK_Y, 0)
      scene.add(light)
      this.#lights.push(light)
      this.#slots.push({
        active: false,
        frameOnly: false,
        born: 0,
        life: 0.25,
        peak: 0,
        radius: 100,
        x: 0,
        y: PARK_Y,
        z: 0,
        colorHex: 0xffffff,
      })
    }
  }

  /** Spawn a short-lived detonation / muzzle / impact illumination flash in match time. */
  flash(x, y, z, colorHex, peakIntensity, radius, time, duration = 0.30) {
    if (peakIntensity <= 0.05 || radius <= 1) return
    // Reserve last 2 slots preferentially for continuous frame lights (Firebat / Medic) unless needed
    let bestIdx = -1
    let lowestScore = Infinity
    for (let i = 0; i < POOL_SIZE; i++) {
      const s = this.#slots[i]
      if (!s.active) {
        bestIdx = i
        break
      }
      const age = Math.max(0, time - s.born)
      const rem = s.frameOnly ? 0.15 : Math.max(0, 1 - age / Math.max(0.05, s.life))
      const score = s.peak * rem + (i >= POOL_SIZE - 2 ? 4.0 : 0)
      if (score < lowestScore) {
        lowestScore = score
        bestIdx = i
      }
    }
    if (bestIdx < 0) return
    const slot = this.#slots[bestIdx]
    slot.active = true
    slot.frameOnly = false
    slot.born = time
    slot.life = Math.max(0.05, duration)
    slot.peak = peakIntensity
    slot.radius = radius
    slot.x = x
    slot.y = y
    slot.z = z
    slot.colorHex = colorHex
  }

  /** Emit a single-frame continuous light (e.g. active Firebat flamethrower stream or Medic beam). */
  pulseFrame(x, y, z, colorHex, intensity, radius) {
    if (intensity <= 0.05 || radius <= 1) return
    // Prefer dedicated tail slots [6, 7] first, then borrow any idle transient slot [0..5] for multi-Firebat flame walls
    const n = this.#frameCursor++
    let idx = -1
    if (n < 2) {
      idx = POOL_SIZE - 2 + n
    } else {
      for (let i = 0; i < POOL_SIZE - 2; i++) {
        if (!this.#slots[i].active) {
          idx = i
          break
        }
      }
      if (idx < 0) return
    }
    const slot = this.#slots[idx]
    slot.active = true
    slot.frameOnly = true
    slot.peak = intensity
    slot.radius = radius
    slot.x = x
    slot.y = y
    slot.z = z
    slot.colorHex = colorHex
  }

  update(time) {
    this.#frameCursor = 0
    for (let i = 0; i < POOL_SIZE; i++) {
      const s = this.#slots[i]
      const light = this.#lights[i]
      if (!s.active) {
        if (light.intensity !== 0) {
          light.intensity = 0
          light.distance = 0.01
          light.position.y = PARK_Y
        }
        continue
      }
      if (s.frameOnly) {
        light.color.setHex(s.colorHex)
        light.position.set(s.x, s.y, s.z)
        light.distance = s.radius
        light.intensity = s.peak
        // Auto-clear after this draw pass unless refreshed next frame
        s.active = false
        s.frameOnly = false
        continue
      }
      const age = time - s.born
      if (age < -0.002) {
        light.intensity = 0
        continue
      }
      if (age >= s.life) {
        s.active = false
        light.intensity = 0
        light.distance = 0.01
        light.position.y = PARK_Y
        continue
      }
      const u = Math.max(0, age) / s.life
      // Fast 18ms ignition ramp -> punchy supersonic spike + smooth exponential ember tail
      const attack = Math.min(1, Math.max(0, age) / 0.018)
      const spike = Math.exp(-u * 7.5) * 0.55
      const body = (1 - u) * (1 - u) * 0.65
      const jitter = 0.94 + 0.06 * Math.sin(age * 95 + i * 2.1)
      light.color.setHex(s.colorHex)
      light.position.set(s.x, s.y, s.z)
      light.distance = s.radius * (0.88 + 0.18 * Math.min(1, u * 3))
      light.intensity = s.peak * attack * Math.min(1.15, spike + body) * jitter
    }
    // Preserve all shots, spells and one-frame beams. A frame-only slot
    // already cleared its active flag above but still has nonzero intensity.
    if (this.#enabled) {
      const free = this.#available
      free.length = 0
      for (const light of this.#lights) if (light.intensity === 0) free.push(light)
      this.#buildings.update(time,free)
    }
  }

  reset() {
    this.#available.length = 0
    this.#buildings.reset()
    this.#frameCursor = 0
    for (let i = 0; i < POOL_SIZE; i++) {
      this.#slots[i].active = false
      this.#slots[i].frameOnly = false
      this.#lights[i].intensity = 0
      this.#lights[i].distance = 0.01
      this.#lights[i].position.set(0, PARK_Y, 0)
    }
  }

  dispose() {
    this.reset()
    for (const light of this.#lights) {
      light.removeFromParent()
      light.dispose?.()
    }
    this.#lights.length = 0
    this.#slots.length = 0
  }
}
