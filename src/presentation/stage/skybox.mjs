import * as T from 'three'
import {MeshBasicNodeMaterial} from 'three/webgpu'
import {
  Fn, uniform, screenUV, positionLocal, float, vec2, vec3, vec4,
  mix, smoothstep, clamp, abs, sin, cos, atan, asin, fract, floor,
  pow, exp, max, dot, cross, normalize, length, fwidth, If,
} from 'three/tsl'

// Pure procedural fallback skybox (zero textures, zero PMREM/render-targets).
// Only visible on off-platform pixels (e.g. overview mode or depressed border cuts).
const skyHash21 = Fn(([p]) => {
  const p3 = fract(vec3(p.x, p.y, p.x).mul(vec3(0.1031, 0.1030, 0.0973))).toVar()
  p3.addAssign(dot(p3, vec3(p3.y, p3.z, p3.x).add(33.33)))
  return fract(p3.x.add(p3.y).mul(p3.z))
})

const skyHash22 = Fn(([p]) => {
  const p3 = fract(vec3(p.x, p.y, p.x).mul(vec3(0.1031, 0.1030, 0.0973))).toVar()
  p3.addAssign(dot(p3, vec3(p3.y, p3.z, p3.x).add(33.33)))
  return fract(vec2(p3.x.add(p3.y), p3.x.add(p3.z)).mul(vec2(p3.z, p3.y)))
})

const skyNoise = Fn(([p]) => {
  const i = floor(p)
  const f = fract(p)
  const u = f.mul(f).mul(float(3.0).sub(f.mul(2.0)))
  return mix(
    mix(skyHash21(i), skyHash21(i.add(vec2(1.0, 0.0))), u.x),
    mix(skyHash21(i.add(vec2(0.0, 1.0))), skyHash21(i.add(vec2(1.0, 1.0))), u.x),
    u.y,
  )
})

const rot2 = p => vec2(p.x.mul(0.80).add(p.y.mul(0.60)), p.x.mul(-0.60).add(p.y.mul(0.80)))

const skyFbm = Fn(([pIn]) => {
  const p = pIn.toVar()
  const sum = float(0.0).toVar()
  const amp = float(0.52).toVar()
  for (let i = 0; i < 4; i++) {
    sum.addAssign(amp.mul(skyNoise(p)))
    p.assign(rot2(p).mul(2.03).add(vec2(13.7, 7.9)))
    amp.mulAssign(0.50)
  }
  return sum
})

const starField = Fn(([ang, density, sizeScale, seed]) => {
  const grid = ang.mul(density).add(seed)
  const id = floor(grid)
  const local = fract(grid).sub(0.5)
  const rnd = skyHash21(id.add(seed))
  const px = max(length(fwidth(grid)), 0.0015)
  const out = vec3(0.0).toVar()
  If(rnd.greaterThanEqual(0.76), () => {
    const jitter = skyHash22(id.add(seed.mul(1.7))).sub(0.5).mul(0.66)
    const dist = length(local.sub(jitter))
    const mag = smoothstep(0.76, 0.998, rnd)
    const radius = max(px.mul(0.85), float(0.013).mul(sizeScale).mul(float(0.65).add(mag.mul(0.70))))
    const core = float(1.0).sub(smoothstep(radius.mul(0.35), radius.mul(1.35), dist))
    const halo = exp(dist.negate().div(max(px.mul(2.0), float(0.042).mul(sizeScale)))).mul(0.35).mul(mag)
    const temp = skyHash21(id.add(29.3))
    const tint = mix(
      vec3(0.66, 0.80, 1.00),
      mix(vec3(0.95, 0.97, 1.00), vec3(1.00, 0.82, 0.60), smoothstep(0.45, 0.95, temp)),
      smoothstep(0.10, 0.55, temp),
    )
    out.assign(tint.mul(core.mul(float(0.45).add(mag.mul(1.35))).add(halo)))
  })
  return out
})

export class Skybox {
  #lastTime = null
  #driftX = 0
  #driftY = 0
  #windChanged = false
  #lastWindX = 0.95
  #lastWindY = -0.31

  constructor(scene) {
    this.uniforms = {
      uResolution: uniform(new T.Vector2(1440, 900)),
      uPan: uniform(new T.Vector2(0, 0)),
      uZoomSpan: uniform(1),
      uTime: uniform(0),
      uWeatherMix: uniform(new T.Vector3(0, 0, 0)),
      uDayCycle: uniform(new T.Vector3(0, 0, 0)),
      uKeyDir: uniform(new T.Vector3(-.56, .58, -.59).normalize()),
      uWhitebox: uniform(1),
      uFlash: uniform(0),
      uDrift: uniform(new T.Vector2(0, 0)),
    }
    const {uResolution, uPan, uZoomSpan, uWeatherMix, uDayCycle, uKeyDir, uWhitebox, uFlash, uDrift} = this.uniforms

    this.geometry = new T.PlaneGeometry(2, 2)
    this.material = new MeshBasicNodeMaterial({
      name: 'FaultlineFallbackSkybox',
      depthTest: true,
      depthFunc: T.LessEqualDepth,
      depthWrite: false,
      toneMapped: false,
      fog: false,
    })
    this.material.vertexNode = vec4(positionLocal.xy, float(0.9999), float(1.0))
    this.material.colorNode = Fn(() => {
      const aspect = uResolution.x.div(max(uResolution.y, 1.0))
      // Match bottom-up NDC from original plane UV: screenUV.y=0 is top (+1), screenUV.y=1 is bottom (-1)
      const vUv = vec2(screenUV.x, screenUV.y.oneMinus())
      const ndc = vUv.sub(0.5).mul(2.0)

      const yaw = uPan.x.mul(0.18)
      const pitch = float(-0.34).sub(uPan.y.mul(0.12))
      const cy = cos(yaw), sy = sin(yaw)
      const cp = cos(pitch), sp = sin(pitch)
      const fwd = vec3(sy.mul(cp), sp, cy.negate().mul(cp))
      const right = vec3(cy, 0.0, sy)
      const up = cross(right, fwd)

      const span = uZoomSpan.mul(0.54)
      const dir = normalize(fwd.add(right.mul(ndc.x.mul(aspect).mul(span))).add(up.mul(ndc.y.mul(span))))
      const skyAng = vec2(atan(dir.x, dir.z.negate()), asin(clamp(dir.y, -1.0, 1.0)))

      const sunAlign = max(dot(dir, uKeyDir), 0.0)

      const horizonT = smoothstep(-0.60, 0.20, dir.y)
      const zenithT = smoothstep(-0.02, 0.56, dir.y)
      const morningW = uDayCycle.x
      const duskW = uDayCycle.y
      const nightW = uDayCycle.z
      const abyssCol = mix(vec3(0.013, 0.022, 0.038), vec3(0.007, 0.012, 0.024), nightW)
      const baseHorizon = mix(
        mix(vec3(0.036, 0.068, 0.114), vec3(0.088, 0.056, 0.044), morningW.mul(0.7)),
        vec3(0.180, 0.078, 0.038),
        duskW,
      )
      const horizonCol = mix(baseHorizon, vec3(0.010, 0.021, 0.047), nightW.mul(0.92))
      const baseZenith = mix(vec3(0.012, 0.022, 0.040), vec3(0.038, 0.024, 0.056), duskW.mul(0.72))
      const zenithCol = mix(baseZenith, vec3(0.005, 0.009, 0.018), nightW.mul(0.82))
      const col = mix(mix(abyssCol, horizonCol, horizonT), zenithCol, zenithT).toVar()

      const limbCurve = dir.y.add(0.14).add(dir.x.mul(dir.x).mul(0.10))
      const limbBand = exp(abs(limbCurve).mul(-6.5))
      col.addAssign(vec3(0.038, 0.095, 0.165).mul(limbBand).mul(float(0.55).add(sunAlign.mul(0.45))).mul(float(1.0).sub(duskW.mul(0.55))))
      // The same visible lobe changes from amber sunlight to silver moonlight.
      const halo = mix(vec3(.140, .082, .042), vec3(.058, .108, .210), nightW)
      col.addAssign(halo.mul(limbBand).mul(pow(sunAlign, 2.4)).mul(float(.55).add(morningW.mul(.65)).add(duskW.mul(1.85)).add(nightW.mul(.44))))
      col.addAssign(vec3(0.280, 0.105, 0.032).mul(limbBand).mul(duskW).mul(float(1.0).sub(nightW.mul(0.70))))

      const drift = uDrift
      const veil = skyFbm(skyAng.mul(vec2(2.0, 2.6)).add(drift.mul(0.35)))
      const veilMask = smoothstep(0.38, 0.86, veil)
      col.addAssign(mix(vec3(0.016, 0.042, 0.072), vec3(0.072, 0.034, 0.018), duskW).mul(veilMask).mul(0.75))

      const stars = starField(skyAng, float(28.0), float(1.05), float(4.1))
        .add(starField(skyAng, float(58.0), float(0.80), float(21.7)).mul(0.65))
        .add(starField(skyAng, float(112.0), float(0.58), float(53.9)).mul(0.38))
      const starVis = mix(float(0.34), float(1.18), nightW).mul(float(1.0).sub(duskW.mul(0.42)))
      col.addAssign(stars.mul(starVis).mul(float(1.0).sub(veilMask.mul(0.45))).mul(float(1.0).sub(limbBand.mul(0.35))))

      If(uWhitebox.lessThan(0.5), () => {
        const baseSky = col.toVar()
        const clearWeight = max(0.0, float(1.0).sub(uWeatherMix.x).sub(uWeatherMix.y).sub(uWeatherMix.z))
        const outSky = baseSky.mul(clearWeight).toVar()
        If(uWeatherMix.x.greaterThan(0.001), () => {
          const cloud = skyFbm(skyAng.mul(vec2(2.5, 3.6)).add(drift.mul(2.2)))
          const rainSky = mix(vec3(0.012, 0.021, 0.030), vec3(0.034, 0.056, 0.076), cloud)
          const rainCol = mix(baseSky.mul(0.45), rainSky, 0.78).toVar()
          If(uFlash.greaterThan(0.001), () => {
            rainCol.addAssign(vec3(0.30, 0.45, 0.64).mul(uFlash).mul(float(0.28).add(smoothstep(0.4, 0.88, cloud).mul(0.72))))
          })
          outSky.addAssign(rainCol.mul(uWeatherMix.x))
        })
        If(uWeatherMix.y.greaterThan(0.001), () => {
          const mist = skyFbm(skyAng.mul(vec2(2.1, 3.0)).add(drift.mul(1.1)))
          const snowCol = mix(baseSky, mix(vec3(0.062, 0.090, 0.125), vec3(0.145, 0.192, 0.248), mist.mul(0.6).add(horizonT.mul(0.4))), 0.58)
          outSky.addAssign(snowCol.mul(uWeatherMix.y))
        })
        If(uWeatherMix.z.greaterThan(0.001), () => {
          const dust = skyFbm(skyAng.mul(vec2(2.3, 3.1)).add(drift.mul(2.6)))
          const sandCol = mix(baseSky, mix(vec3(0.090, 0.058, 0.034), vec3(0.230, 0.155, 0.088), dust), 0.68)
          outSky.addAssign(sandCol.mul(uWeatherMix.z))
        })
        col.assign(outSky)
      }).ElseIf(uFlash.greaterThan(0.001), () => {
        col.addAssign(vec3(0.16, 0.25, 0.38).mul(uFlash).mul(0.42))
      })

      return max(col, vec3(0.0))
    })()

    this.mesh = new T.Mesh(this.geometry, this.material)
    this.mesh.name = 'stage.skybox'
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 1000
    scene.add(this.mesh)
  }

  update(fieldCamera, settings, time = 0, flash = 0) {
    const rect = fieldCamera?.rect
    if (rect && rect.width > 0 && rect.height > 0) {
      this.uniforms.uResolution.value.set(rect.width, rect.height)
    }
    const mapW = Math.max(1, fieldCamera?.size?.width ?? 4096)
    const mapH = Math.max(1, fieldCamera?.size?.height ?? 4096)
    const cx = fieldCamera?.center?.x ?? mapW * 0.5
    const cy = fieldCamera?.center?.y ?? mapH * 0.5
    this.uniforms.uPan.value.set(cx / mapW - 0.5, cy / mapH - 0.5)

    const normal = fieldCamera?.normal || 1
    const scale = fieldCamera?.scale || normal
    const zoomRatio = Math.max(0.45, Math.min(2.6, normal / Math.max(scale, 1e-4)))
    this.uniforms.uZoomSpan.value = 0.82 + 0.30 * (zoomRatio - 1)

    const whitebox = settings?.scene === 'whitebox'
    const blend = settings?.weatherBlend
    const weather = settings?.weather ?? 'clear'
    const wRain = whitebox ? 0 : (blend ? blend.weights.rain : (weather === 'rain' ? 1 : 0))
    const wSnow = whitebox ? 0 : (blend ? blend.weights.snow : (weather === 'snow' ? 1 : 0))
    const wSand = whitebox ? 0 : (blend ? blend.weights.sand : (weather === 'sand' ? 1 : 0))
    const dc = !whitebox && settings?.map !== 'lab' ? settings?.dayCycle : null
    this.uniforms.uWhitebox.value = whitebox ? 1 : 0
    this.uniforms.uWeatherMix.value.set(wRain, wSnow, wSand)
    this.uniforms.uDayCycle.value.set(dc?.morning ?? 0, dc ? (settings.duskGlow ?? dc.dusk) : 0, dc?.night ?? 0)
    if (dc && settings.keyDirection) this.uniforms.uKeyDir.value.copy(settings.keyDirection)
    else this.uniforms.uKeyDir.value.set(-.56, .58, -.59).normalize()
    this.uniforms.uTime.value = time
    this.uniforms.uFlash.value = flash

    const rad = (((blend ? blend.windDirection : (settings?.windDirection ?? -18)) * Math.PI) / 180)
    const strength = Math.max(0.15, blend ? blend.windStrength : (settings?.windStrength ?? 0.75))
    const wx = Math.cos(rad) * strength
    const wy = Math.sin(rad) * strength
    if (this.#lastTime === null || time < this.#lastTime) {
      this.#lastTime = time
      this.#lastWindX = wx
      this.#lastWindY = wy
      this.#windChanged = false
      this.#driftX = (wx * 0.003 + 0.0014) * time
      this.#driftY = (wy * 0.003 - 0.0009) * time
    } else {
      if (Math.abs(wx - this.#lastWindX) > 1e-6 || Math.abs(wy - this.#lastWindY) > 1e-6) {
        this.#windChanged = true
        this.#lastWindX = wx
        this.#lastWindY = wy
      }
      if (!this.#windChanged) {
        this.#lastTime = time
        this.#driftX = (wx * 0.003 + 0.0014) * time
        this.#driftY = (wy * 0.003 - 0.0009) * time
      } else if (time > this.#lastTime) {
        const dt = time - this.#lastTime
        this.#lastTime = time
        this.#driftX += (wx * 0.003 + 0.0014) * dt
        this.#driftY += (wy * 0.003 - 0.0009) * dt
      }
    }
    this.uniforms.uDrift.value.set(this.#driftX, this.#driftY)
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    this.mesh.removeFromParent()
    this.geometry.dispose()
    this.material.dispose()
  }
}
