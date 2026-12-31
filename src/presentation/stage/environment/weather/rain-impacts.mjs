import * as T from 'three'
import {MeshBasicNodeMaterial} from 'three/webgpu'
import {
  Fn, uniform, texture, attribute, varying, positionGeometry, modelViewMatrix, cameraProjectionMatrix,
  float, vec2, vec3, vec4, mat3,
  mix, smoothstep, clamp, abs, sin, cos, atan, fract, floor, sqrt, min, max, dot, length, fwidth,
  If, Discard, select,
} from 'three/tsl'
import {createFlightTsl, rainCount, rainQuads, IMPACT_PHASE} from './flight.mjs'
import {oceanWaveHeightTsl} from '../water-surface.mjs'
import {createWetSurfaceSamplingTsl} from '../wet-surface-tsl.mjs'

const terrainHash = p => fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453))
const terrainNoise = Fn(([p]) => {
  const i = floor(p)
  const f0 = fract(p)
  const f = f0.mul(f0).mul(vec2(3.0).sub(f0.mul(2.0)))
  return mix(
    mix(terrainHash(i), terrainHash(i.add(vec2(1.0, 0.0))), f.x),
    mix(terrainHash(i.add(vec2(0.0, 1.0))), terrainHash(i.add(vec2(1.0, 1.0))), f.x),
    f.y,
  )
})
const mineralPuddle = p => smoothstep(0.57, 0.80, terrainNoise(p.mul(0.014)))

function makeDummyTex() {
  const tex = new T.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, T.RGBAFormat)
  tex.minFilter = tex.magFilter = T.LinearFilter
  tex.needsUpdate = true
  return tex
}

function makeSplashQuads(seedAttr) {
  // 3 camera-facing quads per drop (beads 0, 1, 2) so WebGPU renders full-size spray streaks!
  const pos = []
  const beadId = []
  const idx = []
  for (let b = 0; b < 3; b++) {
    const base = b * 4
    pos.push(-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0)
    beadId.push(b, b, b, b)
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3)
  }
  const geo = new T.InstancedBufferGeometry()
  geo.setIndex(idx)
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geo.setAttribute('aBead', new T.Float32BufferAttribute(beadId, 1))
  geo.setAttribute('aSeed', seedAttr)
  geo.instanceCount = rainCount
  return geo
}

export class RainImpacts {
  #dummyTex = makeDummyTex()
  #wetSource = null
  #wetU = null

  constructor(root, uniforms, wetSurface) {
    this.#wetSource = wetSurface?.uniforms ?? null
    const isStorm = Boolean(wetSurface?.uniforms?.stormField || wetSurface?.mask?.includes('stormWetMask'))
    const hasSurface = Boolean(wetSurface)

    const wetU = this.#wetU = {
      noiseMap: Object.assign(texture(this.#dummyTex), {mergeable: false}),
      apronMap: Object.assign(texture(this.#dummyTex), {mergeable: false}),
      coastalLayout: Object.assign(texture(this.#dummyTex), {mergeable: false}),
      bayDepth: Object.assign(texture(this.#dummyTex), {mergeable: false}),
      stormField: Object.assign(texture(this.#dummyTex), {mergeable: false}),
      coastalMapSize: uniform(new T.Vector2(2560, 1664)),
      terrainTime: uniform(0),
      terrainWet: uniform(0),
      coastalSnow: uniform(0),
      filmDrift: uniform(new T.Vector2()),
      standingWater: uniform(0),
      industrialStrength: uniforms.industrial,
    }
    const wetSampling = hasSurface ? createWetSurfaceSamplingTsl(wetU, {storm: isStorm}) : null
    const {buildFlight, landingInfo, landingSurface} = createFlightTsl(uniforms, {flake: false})

    const aSeed = attribute('aSeed', 'vec4')

    // 1. Expanding puddle/water impact ripple discs
    const vSpot = varying(vec2(0.0), 'vRainSpot')
    const vRipple = varying(vec4(0.0), 'vRainRipple')
    const vLightPair = varying(vec2(0.0), 'vRainLight')

    const rippleMat = new MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      forceSinglePass: true,
      toneMapped: false,
    })

    rippleMat.vertexNode = Fn(() => {
      const f = buildFlight(aSeed)
      const clipOut = vec4(2.0, 2.0, 2.0, 1.0).toVar()
      vSpot.assign(vec2(0.0))
      vRipple.assign(vec4(0.0))
      vLightPair.assign(vec2(0.0))

      If(f.phaseQ.greaterThanEqual(IMPACT_PHASE), () => {
        const hit = f.flightAt(f.fallTime).xz
        const domain = select(uniforms.reliefSize.x.greaterThan(0.0), uniforms.reliefSize, uniforms.extent)
        const inDomain = hit.x.greaterThanEqual(0.0).and(hit.y.greaterThanEqual(0.0))
          .and(hit.x.lessThanEqual(domain.x)).and(hit.y.lessThanEqual(domain.y))
        If(inDomain, () => {
          const bed = landingInfo(hit, uniforms.envTime)
          const centre = vec3(hit.x, bed.x, hit.y)
          const water = bed.y
          const progress = f.phaseQ.sub(IMPACT_PHASE).div(1.0 - IMPACT_PHASE)
          const energy = f.dropWeight.mul(0.72).add(f.variety.x.mul(0.28))

          let wetRaw = float(0.0)
          if (hasSurface && wetSampling) {
            if (isStorm) {
              wetRaw = wetSampling.stormWetMask(centre)
            } else {
              wetRaw = select(
                uniforms.coastalSurface.greaterThan(0.5),
                wetSampling.coastalWetMask(centre.xz),
                wetU.standingWater.mul(mineralPuddle(centre.xz)),
              )
            }
          }
          const wet = select(water.greaterThan(0.5), float(1.0), smoothstep(0.06, 0.68, wetRaw))
          const span = mix(3.4, 8.6, wet).add(water.mul(3.2))
            .mul(float(1).sub(uniforms.industrial.mul(water).mul(.33)))
          const radius = float(0.75).add(span.mul(sqrt(max(progress, 0.0)))).mul(float(0.68).add(energy.mul(0.65)))
          const spot = positionGeometry.xy.mul(radius.add(2.4))
          const p = centre.xz.add(spot)
          const h = select(
            water.greaterThan(0.5),
            select(uniforms.coastalSurface.greaterThan(2.5), centre.y,
              uniforms.seaLevel.add(oceanWaveHeightTsl(p, uniforms.envWind, uniforms.envTime))),
            select(
              uniforms.coastalSurface.greaterThan(1.5),
              centre.y.add(clamp(landingSurface(p, uniforms.envTime).sub(centre.y), -1.5, 1.5)),
              centre.y,
            ),
          )
          clipOut.assign(cameraProjectionMatrix.mul(modelViewMatrix.mul(vec4(p.x, h.add(0.71), p.y, 1.0))))
          vSpot.assign(spot)
          vRipple.assign(vec4(progress, radius, wet, f.variety.z.mul(6.2831853)))
          vLightPair.assign(vec2(float(0.38).add(energy.mul(0.62)).mul(float(0.52).add(uniforms.intensity.mul(0.48))).mul(smoothstep(0.0, 0.16, uniforms.intensity)), water))
        })
      })
      return clipOut
    })()

    const rippleFrag = Fn(() => {
      const u = vRipple.x, r = vRipple.y, wet = vRipple.z
      const d = length(vSpot)
      const radial = vSpot.div(max(0.01, d))
      const facing = dot(radial, vec2(-0.81, -0.586))
      const angle = atan(vSpot.y, vSpot.x.add(0.0001)).add(vRipple.w)
      const wobble = sin(angle.mul(3.0)).mul(0.14).add(cos(angle.mul(5.0)).mul(0.11))
      const aa = clamp(fwidth(d).mul(0.58), 0.36, 1.6)
      const fade = float(1.0).sub(smoothstep(0.02, float(0.56).add(wet.mul(0.44)), u))
      const arc = smoothstep(-0.56, 0.46, sin(angle.mul(2.0)).mul(0.7).add(cos(angle.mul(5.0)).mul(0.39)).add(wet.mul(0.33)))
      const rim = float(1.0).sub(smoothstep(0.06, aa.add(0.29), abs(d.sub(r).add(wobble))))
      const inner = float(1.0).sub(smoothstep(0.02, aa.add(0.22), abs(d.sub(r.mul(0.58)).sub(wobble))))
      const glint = float(1.0).sub(smoothstep(0.1, aa.add(1.65), d)).mul(float(1.0).sub(smoothstep(0.0, 0.29, u)))
      const crest = arc.mul(rim).mul(float(0.34).add(abs(facing).mul(0.66))).mul(float(0.28).add(wet.mul(0.72)))
      const echo = wet.mul(inner).mul(smoothstep(0.15, 0.4, u)).mul(float(0.18).add(vLightPair.y.mul(0.15)))
      const shade = float(1.0).sub(smoothstep(0.0, aa.add(0.51), abs(d.sub(r).add(0.88)))).mul(wet)
      const bright = glint.add(crest.mul(0.74)).add(echo)
      const sky = mix(vec3(0.74, 0.86, 0.95), vec3(0.49, 0.86, 1.0), vLightPair.y)
      const rgb = mix(vec3(0.012, 0.032, 0.052), sky, smoothstep(0.0, 0.14, bright))
      const alpha = vLightPair.x.mul(fade).mul(bright.mul(0.85).add(shade.mul(0.19)))
        .mul(float(1).sub(uniforms.industrial.mul(vLightPair.y.mul(.47).add(.21))))
      If(alpha.lessThan(0.008), () => { Discard() })
      return vec4(rgb, alpha)
    })()

    rippleMat.colorNode = rippleFrag
    this.material = rippleMat

    const quad = rainQuads(rainCount)
    this.mesh = new T.Mesh(quad, this.material)
    this.mesh.name = 'environment.rain.impacts'
    this.mesh.onBeforeRender = () => this.#syncWetUniforms()

    // 2. Ballistic splash beads (3 camera-facing quads per drop)
    const aBead = attribute('aBead', 'float')
    const vBeadQuad = varying(positionGeometry.xy, 'vSplashQuad')
    const vStreak = varying(vec2(0.0, 1.0), 'vSplashStreak')
    const vBright = varying(float(0.0), 'vSplashBright')

    const splashMat = new MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      side: T.DoubleSide,
      forceSinglePass: true,
    })

    splashMat.vertexNode = Fn(() => {
      const f = buildFlight(aSeed)
      const clipOut = vec4(2.0, 2.0, 2.0, 1.0).toVar()
      vBright.assign(0.0)
      vStreak.assign(vec2(0.0, 1.0))

      If(f.phaseQ.greaterThanEqual(IMPACT_PHASE), () => {
        const hit = f.flightAt(f.fallTime).xz
        const domain = select(uniforms.reliefSize.x.greaterThan(0.0), uniforms.reliefSize, uniforms.extent)
        const inDomain = hit.x.greaterThanEqual(0.0).and(hit.y.greaterThanEqual(0.0))
          .and(hit.x.lessThanEqual(domain.x)).and(hit.y.lessThanEqual(domain.y))
        If(inDomain, () => {
          const bed = landingInfo(hit, uniforms.envTime)
          const centre = vec3(hit.x, bed.x, hit.y)
          const water = bed.y
          const energy = f.dropWeight.mul(0.72).add(f.variety.x.mul(0.28))
          const bead = aBead
          If(energy.add(water.mul(0.12)).greaterThanEqual(float(0.30).add(bead.mul(0.18))), () => {
            const shape = fract(f.variety.w.add(bead.mul(0.381966)))
            const height = float(1.5).add(energy.mul(4.9)).add(water.mul(0.9)).mul(float(0.65).add(shape.mul(0.55)))
            const duration = sqrt(height.mul(8.0 / 3600.0))
            const elapsed = f.phaseQ.sub(IMPACT_PHASE).mul(f.fallTime).div(IMPACT_PHASE).sub(bead.mul(0.003))
            const t = elapsed.div(max(0.001, duration))
            If(t.greaterThanEqual(0.0).and(t.lessThan(1.0)), () => {
              const azimuth = f.variety.y.mul(6.2831853).add(bead.mul(2.4)).add(shape.mul(0.53))
              const radial = vec2(cos(azimuth), sin(azimuth))
              const incoming = centre.xz.sub(f.flightAt(f.fallTime.sub(0.025)).xz)
              const spread = radial.mul(float(2.5).add(shape.mul(4.0)).add(energy.mul(2.6))).add(incoming.mul(0.42))
              const beadPos = centre.add(vec3(spread.x.mul(t), float(0.72).add(height.mul(4.0).mul(t).mul(float(1.0).sub(t))), spread.y.mul(t)))
              const tangent = vec3(spread.x, height.mul(4.0).mul(float(1.0).sub(t.mul(2.0))), spread.y)
              const projected = mat3(modelViewMatrix).mul(tangent).xy
              vStreak.assign(projected.div(max(0.001, length(projected))))
              const projY = cameraProjectionMatrix.element(1).element(1)
              const scale = max(0.001, uniforms.viewport.y.mul(projY).mul(0.5))
              const ptPx = clamp(float(1.6).add(energy.mul(1.28)).add(abs(t.mul(2.0).sub(1.0)).mul(0.9)).mul(scale), 1.5, 7.0)
              const halfWorld = ptPx.mul(0.5).div(scale)
              vBright.assign(float(0.37).add(energy.mul(0.43)).mul(float(0.6).add(uniforms.intensity.mul(0.4))).mul(smoothstep(0.0, 0.16, uniforms.intensity)).mul(float(1.0).sub(smoothstep(0.45, 1.0, t))).mul(min(1.0, scale)))
              const mv = modelViewMatrix.mul(vec4(beadPos, 1.0))
              clipOut.assign(cameraProjectionMatrix.mul(vec4(mv.xy.add(positionGeometry.xy.mul(halfWorld)), mv.z, mv.w)))
            })
          })
        })
      })
      return clipOut
    })()

    const splashFrag = Fn(() => {
      const side = dot(vBeadQuad, vec2(vStreak.y.negate(), vStreak.x))
      const d = length(vec2(dot(vBeadQuad, vStreak), side.mul(1.68)))
      const alpha = vBright.mul(float(1.0).sub(smoothstep(0.18, 0.99, d)))
      If(alpha.lessThan(0.008), () => { Discard() })
      return vec4(0.84, 0.94, 1.0, alpha)
    })()

    splashMat.colorNode = splashFrag

    this.splash = new T.Mesh(makeSplashQuads(quad.attributes.aSeed), splashMat)
    this.splash.name = 'environment.rain.spray'
    this.splash.onBeforeRender = renderer => {
      renderer.getDrawingBufferSize(uniforms.viewport.value)
    }

    for (const object of [this.mesh, this.splash]) {
      object.frustumCulled = false
      object.renderOrder = 2
      object.visible = false
      root.add(object)
    }
  }

  #syncWetUniforms() {
    const src = this.#wetSource
    const u = this.#wetU
    if (!src || !u) return
    for (const k of ['noiseMap', 'apronMap', 'coastalLayout', 'bayDepth', 'stormField']) {
      if (src[k]?.value) u[k].value = src[k].value
    }
    if (src.coastalMapSize?.value) u.coastalMapSize.value.copy(src.coastalMapSize.value)
    if (src.filmDrift?.value) u.filmDrift.value.copy(src.filmDrift.value)
    if (src.terrainTime !== undefined) u.terrainTime.value = src.terrainTime.value ?? 0
    if (src.terrainWet !== undefined) u.terrainWet.value = src.terrainWet.value ?? 0
    if (src.coastalSnow !== undefined) u.coastalSnow.value = src.coastalSnow.value ?? 0
    if (src.standingWater !== undefined) u.standingWater.value = src.standingWater.value ?? 0
  }

  update(kind, count) {
    this.mesh.visible = this.splash.visible = kind === 'rain' && count > 0
    this.mesh.geometry.instanceCount = this.splash.geometry.instanceCount = count
  }

  dispose() {
    this.#dummyTex?.dispose()
    for (const object of [this.mesh, this.splash]) {
      object.removeFromParent()
      object.geometry.dispose()
      object.material.dispose()
    }
  }
}
