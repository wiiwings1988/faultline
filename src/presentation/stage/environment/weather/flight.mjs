import * as T from 'three'
import {
  uniform, texture, float, vec2, vec3, vec4,
  mix, clamp, sin, cos, fract, floor, mod, min, dot, select,
} from 'three/tsl'
import {createWindTsl} from './wind-shader.mjs'
import {oceanWaveHeightTsl} from '../water-surface.mjs'

export const rainCount = 9200
export const IMPACT_PHASE = 0.78

let _dummyMask = null
export function getDummySurfaceMask() {
  if (!_dummyMask) {
    _dummyMask = new T.DataTexture(new Uint8Array([255, 0, 0, 255]), 1, 1, T.RGBAFormat)
    _dummyMask.minFilter = _dummyMask.magFilter = T.LinearFilter
    _dummyMask.needsUpdate = true
  }
  return _dummyMask
}

// A shared sampling volume for airborne particles and their ground contacts (TSL uniform nodes).
export function flightUniforms(wind, width, height) {
  return {
    ...wind,
    extent: uniform(new T.Vector2(width, height)),
    fieldOffset: uniform(new T.Vector2()),
    reliefSize: uniform(new T.Vector2()),
    surfaceMask: texture(getDummySurfaceMask()),
    seaLevel: uniform(0),
    coastalSurface: uniform(0),
    intensity: uniform(0.72),
    snowIntensity: uniform(0.72),
    industrial: uniform(0),
    viewport: uniform(new T.Vector2(1920, 1080)),
    bearing: uniform(0),
  }
}

export function particleSeeds(count, snow = false) {
  const data = new Float32Array(4 * count)
  let state = snow ? 19497 : 23794
  for (let i = 0; i < data.length; i++) {
    state = Math.imul(state, 1664525) + 1013904223 | 0
    data[i] = (state >>> 0) / 4294967296
  }
  return data
}

// Rain ribbons, snowflakes and wet rings share deterministic instanced quad geometry.
export function rainQuads(count, snow = false) {
  const geo = new T.InstancedBufferGeometry()
  geo.setIndex([0, 1, 2, 0, 2, 3])
  geo.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
  geo.setAttribute('aSeed', new T.InstancedBufferAttribute(particleSeeds(count, snow), 4))
  geo.instanceCount = count
  return geo
}

/**
 * Pure TSL flight evaluator for rain, snow, and rain impacts (compiles to WGSL & GLSL).
 */
export function createFlightTsl(u, {flake = false} = {}) {
  const wind = createWindTsl(u)
  const {envTime, envWind, envTravelAt, envParticle} = wind

  const landingInfo = (p, t) => {
    const isRelief = u.coastalSurface.greaterThan(1.5)
    const sampleUv = select(
      isRelief,
      p.add(8.0).div(u.reliefSize.add(16.0)),
      clamp(p.div(u.extent), vec2(0.0), vec2(1.0)),
    )
    const shore = u.surfaceMask.sample(sampleUv).level(0)
    const landH = select(isRelief, shore.b.mul(320.0).sub(64.0), float(0.0))
    // Stepped pools use the local plane stored in the relief chart.
    const waterH = select(u.coastalSurface.greaterThan(2.5), landH, u.seaLevel.add(oceanWaveHeightTsl(p, envWind, t)))
    const isWater = shore.r.lessThan(0.5)
    const coastalInfo = select(isWater, vec2(waterH, 1.0), vec2(landH, 0.0))
    return select(u.coastalSurface.lessThan(0.5), vec2(0.0, 0.0), coastalInfo)
  }

  const landingSurface = (p, t) => landingInfo(p, t).x

  // Build per-instance trajectory state inside a vertex Fn
  const buildFlight = aSeed => {
    const life = flake ? float(5.05).add(aSeed.z.mul(5.3)) : float(0.65).add(aSeed.z.mul(0.53))
    const fallTime = flake ? life : life.mul(IMPACT_PHASE)
    const rawPhase = envTime.div(life).add(aSeed.w)
    const cycle = floor(rawPhase)
    const phaseQ = fract(rawPhase)
    const born = cycle.sub(aSeed.w).mul(life)
    const travelStart = envTravelAt(born)
    const rad = float(Math.PI / 180)
    const angle = u.bearing.add(sin(born.mul(0.11)).mul(5.0).add(sin(born.mul(0.027)).mul(2.0)).mul(envWind.z).mul(rad))
    const along = vec2(cos(angle), sin(angle))
    const across = vec2(along.y.negate(), along.x)
    const span = u.extent.add(vec2(500.0))
    const launch0 = fract(aSeed.xy.add(cycle.mul(vec2(0.754877666, 0.569840296)))).mul(span).sub(vec2(250.0))
    const variety = fract(
      vec4(aSeed.w, aSeed.x, aSeed.y, aSeed.z).mul(vec4(19.13, 31.71, 47.17, 67.57))
        .add(vec4(aSeed.z, aSeed.w, aSeed.x, aSeed.y).mul(11.51))
        .add(cycle.mul(vec4(0.513, 0.731, 0.317, 0.657))),
    )
    const eddy = vec2(
      dot(launch0, vec2(0.012, 0.018)).sub(born.mul(0.93)),
      dot(launch0, vec2(-0.023, 0.009)).add(born.mul(0.72)),
    )
    const peak = flake ? float(264.0).add(variety.y.mul(205.0)) : float(267.0).add(variety.w.mul(119.0))
    const dropWeight = float(0.52).mul(float(1.0).sub(aSeed.z)).add(variety.y.mul(0.48))

    const freeTravel = age => {
      const travel = envTravelAt(born.add(age)).sub(travelStart)
      const force = envWind.z
      const p = variety.y.mul(6.2831853)
      if (flake) {
        const flutter = float(1.2).add(variety.w.mul(1.85))
        const swing = p.add(age.mul(flutter))
        const strength = float(0.24).add(min(1.8, force)).mul(float(3.8).add(variety.z.mul(9.0)))
        const down = travel.mul(float(0.67).add(variety.x.mul(0.79))).add(strength.mul(sin(swing).sub(sin(p))))
        const side = travel.mul(variety.w.sub(0.5).mul(0.27))
          .add(strength.mul(cos(swing).sub(cos(p))))
          .add(float(3.0).add(force.mul(13.0)).mul(sin(eddy.x.add(age.mul(1.22))).sub(sin(eddy.x))))
        return along.mul(down).add(across.mul(side))
      }
      const fallSpeed = peak.div(fallTime)
      const response = mix(float(1.88).add(aSeed.z.mul(1.47)).add(variety.x.mul(0.62)), fallSpeed.mul(2.93 / 465.0), 0.24)
      const down = travel.mul(response).mul(float(1.0).add(sin(eddy.y).mul(0.15)))
      const side = travel.mul(variety.z.sub(0.5).mul(0.86).add(sin(eddy.x).mul(0.55)))
        .add(force.mul(5.1).mul(sin(eddy.y.add(age.mul(4.1))).sub(sin(eddy.y))))
      return along.mul(down).add(across.mul(side))
    }

    const headNow = launch0.add(freeTravel(clamp(envTime.sub(born), 0.0, fallTime)))
    const launch = launch0.add(mod(headNow.add(vec2(250.0)).sub(u.fieldOffset), span)).add(u.fieldOffset).sub(vec2(250.0)).sub(headNow)
    const pulseOrigin = launch.add(freeTravel(fallTime.mul(0.5)))

    const flightAt = age => {
      const q = age.div(fallTime)
      const p2 = launch.add(freeTravel(age))
      const h0 = peak.mul(float(1.0).sub(q))
      if (flake) {
        const h = h0.add(float(2.0).add(envWind.z.mul(3.6)).mul(sin(q.mul(3.14159265))).mul(sin(age.mul(float(1.8).add(variety.x)).add(eddy.y).add(variety.y.mul(6.28)))))
        const air = envParticle(born.add(age), pulseOrigin, peak.mul(0.4), born, vec3(1.15, 1.6, 0.14))
        return vec3(p2.x, h, p2.y).add(air)
      }
      const air = envParticle(born.add(age), pulseOrigin, peak.mul(0.4), born, vec3(0.42, 7.5, 0.015))
      return vec3(p2.x, h0, p2.y).add(air)
    }

    return {life, fallTime, phaseQ, born, variety, eddy, peak, dropWeight, flightAt}
  }

  return {buildFlight, landingInfo, landingSurface, wind}
}
