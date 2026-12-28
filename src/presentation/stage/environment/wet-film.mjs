import * as T from 'three'
import {
  Fn,
  If,
  cameraViewMatrix,
  clamp,
  dot,
  float,
  max,
  mix,
  normalWorld,
  normalize,
  positionWorld,
  pow,
  reflect,
  smoothstep,
  transformNormalByInverseViewMatrix,
  uniform,
  vec2,
  vec3,
  vec4,
} from 'three/tsl'
import {
  STAGE_LIGHT_UNIFORMS,
  asTextureNode,
  asUniformNode,
  captureEnvShadowMask,
  ensureEnvNodeMaterial,
  getEnvBaseOutput,
  getEnvBaseRoughness,
  setEnvMeta,
} from './tsl-material.mjs'

// Use the integrated prevailing wind for slow motion on the surface. The
// puddle outlines themselves never move with wind, time, or the camera.
export function filmUniforms() {
  return {filmDrift: uniform(new T.Vector2()), standingWater: uniform(0)}
}

// Rain sets an equilibrium, not the visible water level. The first part
// of the supply wets the bed and can survive a brief break in the rain.
const heavyRain = 0.60, downpour = 0.85, soilCapacity = 0.18
function targetLevel(amount) {
  if (amount < heavyRain) return 0
  if (amount < downpour) return 0.14 + 0.50 * (amount - heavyRain) / (downpour - heavyRain)
  return 0.64 + 0.36 * (amount - downpour) / (1 - downpour)
}

export class PuddleState {
  constructor() {this.reset()}
  reset() {this.stored = 0; this.lastTime = null}
  get level() {return Math.max(0, this.stored - soilCapacity)}
  update(time, {weather, intensity, weatherBlend}) {
    if (this.lastTime !== null && time < this.lastTime) this.reset()
    const dt = this.lastTime === null ? 0 : time - this.lastTime
    this.lastTime = time
    if (dt === 0) {
      if ((weather === 'snow' || weather === 'sand') && (!weatherBlend || !weatherBlend.transitioning)) {
        this.stored = 0
        return 0
      }
      return this.level
    }
    const rain = weatherBlend ? weatherBlend.rain : (weather === 'rain' ? intensity : 0)
    const dryFast = weatherBlend
      ? (weatherBlend.snow > 0.05 || weatherBlend.sand > 0.05) && rain < heavyRain
      : (weather === 'snow' || weather === 'sand')
    if (dryFast) {
      this.stored = Math.max(0, this.stored - dt / 6.5)
      return this.level
    }
    const target = rain >= heavyRain ? soilCapacity + targetLevel(rain) : 0
    if (this.stored < target) {
      const inflow = 0.02 + 0.16 * (rain - heavyRain) + 0.10 * Math.max(0, rain - downpour)
      this.stored = Math.min(target, this.stored + inflow * dt)
    } else {
      const outflow = (1 - 0.4 * rain) / 30
      this.stored = Math.max(target, this.stored - outflow * dt)
    }
    return this.level
  }
}

export function setFilmDrift(uniforms, settings, travel) {
  const a = settings.windDirection * Math.PI / 180
  uniforms.filmDrift.value.set(Math.cos(a) * travel * 0.065, Math.sin(a) * travel * 0.065)
}

/** Shared TSL water-film builders (rainCover, waterSlope, rainSky). */
export function createWaterFilmTsl(uniforms, wetNoiseFn) {
  const uFilmDrift = asUniformNode(uniforms.filmDrift)
  const uStandingWater = asUniformNode(uniforms.standingWater)
  const uTerrainWet = asUniformNode(uniforms.terrainWet)
  const uTerrainTime = asUniformNode(uniforms.terrainTime)

  const rainCover = Fn(([p, depression, hard]) => {
    const amount = uStandingWater
    const surface = uTerrainWet.mul(float(0.23).add(smoothstep(0.31, 0.54, depression.add(hard.mul(0.014))).mul(0.77)))
    const out = vec3(surface, 0.0, 0.0).toVar()
    If(amount.greaterThanEqual(0.001), () => {
      const warp = vec2(wetNoiseFn(p.mul(0.016)), wetNoiseFn(vec2(p.y, p.x).mul(0.021).add(28.0))).sub(0.5)
      const pw = p.add(warp.mul(32.0))
      const q = vec2(pw.x.mul(0.91).sub(pw.y.mul(0.415)), pw.x.mul(0.415).add(pw.y.mul(0.91)))
      const basin = wetNoiseFn(q.mul(vec2(0.010, 0.017))).mul(0.64).add(wetNoiseFn(q.mul(0.031).add(17.0)).mul(0.36))
      const pocket = wetNoiseFn(q.mul(vec2(0.047, 0.062)).add(warp.mul(0.83)))
      const hollow = max(depression.mul(0.54).add(basin.mul(0.46)), depression.mul(0.50).add(pocket.mul(0.50)).sub(0.093))
      const level = hollow.add(hard.mul(0.014)).sub(float(0.618).sub(amount.mul(0.12)))
      const fill = smoothstep(0.015, 0.87, amount)
      const pool = fill.mul(smoothstep(-0.012, 0.019, level))
      const shore = fill.mul(smoothstep(-0.061, -0.016, level)).mul(float(1.0).sub(smoothstep(-0.01, 0.017, level)))
      out.assign(vec3(surface, pool, shore))
    })
    return out
  })

  const waterSlope = Fn(([p]) => {
    const warp = vec2(wetNoiseFn(p.mul(0.032)), wetNoiseFn(vec2(p.y, p.x).mul(0.026).add(43.0))).sub(0.5)
    const path = p.add(warp.mul(6.0)).sub(uFilmDrift)
    const longWave = wetNoiseFn(path.mul(vec2(0.054, 0.218)).add(vec2(0.041, 0.167).mul(uTerrainTime)))
    const rotPath = vec2(path.x.mul(0.87).sub(path.y.mul(0.49)), path.x.mul(0.49).add(path.y.mul(0.87)))
    const chop = wetNoiseFn(rotPath.mul(0.153).sub(vec2(0.22, 0.067).mul(uTerrainTime)))
    const grain = wetNoiseFn(p.mul(0.42).add(vec2(0.23, -0.29).mul(uTerrainTime)))
    return vec2(
      chop.mul(0.69).add(grain.mul(0.31)).sub(0.5),
      longWave.mul(0.76).add(grain.mul(0.24)).sub(0.5),
    ).mul(float(0.32).add(uTerrainWet.mul(0.68)))
  })

  const rainSky = Fn(([p, N, eye, key, shadow, cover]) => {
    const ripple = waterSlope(p)
    const film = cover.x
    const pool = cover.y
    const waterN = normalize(
      mix(N, vec3(0.0, 1.0, 0.0), film.mul(0.32).add(pool.mul(0.59)))
        .add(vec3(ripple.x, 0.0, ripple.y).mul(float(0.27).sub(pool.mul(0.135)))),
    )
    const ray = reflect(eye.negate(), waterN)
    const fresnel = pow(float(1.0).sub(clamp(dot(eye, waterN), 0.0, 1.0)), 4.0)
    const cloud = wetNoiseFn(p.mul(0.0067).add(ray.xz.mul(2.4)).add(vec2(0.0, uTerrainTime.mul(0.019))))
    const sky = smoothstep(0.14, 0.93, ray.y)
    const skylight = mix(vec3(0.20, 0.29, 0.37), vec3(0.57, 0.72, 0.84), sky.mul(float(0.52).add(cloud.mul(0.48))))
    const opening = normalize(vec3(key.x.mul(0.17), 0.65, -0.74))
    const silver = smoothstep(0.978, 0.9997, dot(ray, opening))
    const glint = pow(max(float(0.0), dot(reflect(eye.negate(), N), key)), 29.0)
    const reflection = skylight
      .mul(film.mul(0.11).add(pool.mul(0.19)).add(fresnel.mul(film).mul(0.36)))
      .add(
        vec3(0.77, 0.89, 0.98).mul(
          silver.mul(film.mul(0.075).add(pool.mul(0.082))).mul(float(0.36).add(cloud.mul(0.64)))
            .add(glint.mul(film).mul(0.21)),
        ),
      )
    return reflection.mul(float(0.36).add(shadow.mul(0.64)))
  })

  return {rainCover, waterSlope, rainSky}
}

export const waterFilm = ''

// A real metal deck has its own geometry and PBR material. Keep the
// original seams and markings, and add a patchy glossy top coat when wet.
export function wetDeck(material, uniforms, fitting = null) {
  const mat = ensureEnvNodeMaterial(material)
  const uTerrainWet = asUniformNode(uniforms.terrainWet)
  const noiseTex = asTextureNode(uniforms.noiseMap)
  const wetNoise = p => noiseTex.sample(p.div(256.0)).level(0).r
  const baseRough = getEnvBaseRoughness(mat)
  const shadowMask = captureEnvShadowMask(mat)
  const prevOut = getEnvBaseOutput(mat)
  // Curved fittings retain a film instead of a horizontal pool. They use
  // the same rain history, shadow, noise and PBR inputs as the deck.
  if (fitting) return fitting(mat, {wet: uTerrainWet, wetNoise, baseRough, shadowMask, prevOut})
  const {rainSky} = createWaterFilmTsl(uniforms, wetNoise)

  const coat = uTerrainWet.mul(
    smoothstep(0.2, 0.76, wetNoise(positionWorld.xz.mul(0.034)).add(wetNoise(positionWorld.xz.mul(0.24)).mul(0.18))),
  )
  setEnvMeta(mat, {wetDeckCoat: coat, wetNoise})

  mat.roughnessNode = mix(baseRough, float(0.23), coat)

  mat.outputNode = Fn(() => {
    const base = prevOut
    const outCol = base.rgb.toVar()
    If(uTerrainWet.greaterThan(0.001), () => {
      const wn = normalWorld
      const eye = transformNormalByInverseViewMatrix(vec3(0.0, 0.0, 1.0), cameraViewMatrix)
      const sheen = rainSky(positionWorld.xz, wn, eye, STAGE_LIGHT_UNIFORMS.sunDir, shadowMask, vec2(coat, coat.mul(0.32)))
      const skyGain = uniforms.deckSkyGain ?? float(1)
      outCol.addAssign(sheen.mul(vec3(0.22, 0.27, 0.32)).mul(skyGain).mul(smoothstep(0.48, 0.94, wn.y)))
    })
    return vec4(outCol, base.a)
  })()

  return mat
}
