import * as T from 'three'
import {MeshBasicNodeMaterial} from 'three/webgpu'
import {
  Fn, attribute, varying, positionGeometry, modelViewMatrix, cameraProjectionMatrix,
  float, vec2, vec3, vec4, mat3,
  mix, smoothstep, clamp, abs, sin, cos, pow, min, max, dot, length,
  If, Discard, select,
} from 'three/tsl'
import {createFlightTsl, rainQuads, rainCount, IMPACT_PHASE} from './flight.mjs'

const snowCount = 10400

function densityAt(u, p) {
  const w = p.sub(vec2(cos(u.bearing), sin(u.bearing)).mul(u.envTravel))
  const bank = sin(dot(w, vec2(0.013, 0.008)).add(sin(w.y.mul(0.017)).mul(0.74)))
  const pocket = sin(dot(w, vec2(-0.021, 0.016)).add(sin(w.x.mul(0.023)).mul(0.57)))
  return float(1.0).add(bank.mul(0.23)).add(pocket.mul(0.16))
}

export function buildRainMaterial(u, tintAt = null) {
  const {buildFlight, landingSurface} = createFlightTsl(u, {flake: false})
  const aSeed = attribute('aSeed', 'vec4')
  const vProfile = varying(vec2(0.0), 'vRainProfile')
  const vOpacity = varying(float(0.0), 'vRainOpacity')
  const vTint = varying(float(0.0), 'vRainTint')
  const vIncident = tintAt ? varying(vec3(0.0), 'vRainIncident') : null

  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    side: T.DoubleSide,
    forceSinglePass: true,
  })

  mat.vertexNode = Fn(() => {
    const f = buildFlight(aSeed)
    const clipOut = vec4(2.0, 2.0, 2.0, 1.0).toVar()
    vOpacity.assign(0.0)
    vTint.assign(0.0)
    if (vIncident) vIncident.assign(vec3(0))
    vProfile.assign(vec2(0.0))

    If(f.phaseQ.lessThan(IMPACT_PHASE), () => {
      const age = clamp(u.envTime.sub(f.born), 0.0, f.fallTime)
      const weight = f.dropWeight
      const exposure = float(0.017).add(f.variety.x.mul(0.028)).add(weight.mul(0.017)).add(u.intensity.mul(0.011))
        .mul(u.industrial?float(1).sub(u.industrial.mul(.23)):1)
      const head0 = f.flightAt(age)
      const tail0 = f.flightAt(max(0.0, age.sub(exposure)))
      const landing = f.flightAt(f.fallTime)
      const ground = landingSurface(landing.xz, f.born.add(f.fallTime))
      const head = vec3(head0.x, head0.y.add(ground).add(0.65), head0.z)
      if (vIncident) vIncident.assign(tintAt(head))
      const tail = vec3(tail0.x, tail0.y.add(ground).add(0.65), tail0.z)
      const a = modelViewMatrix.mul(vec4(head, 1.0)).xyz
      const b = modelViewMatrix.mul(vec4(tail, 1.0)).xyz
      const tangent = b.xy.sub(a.xy)
      const side = vec2(tangent.y, tangent.x.negate()).div(max(0.001, length(tangent)))
      const projY = cameraProjectionMatrix.element(1).element(1)
      const pixels = max(0.001, u.viewport.y.mul(projY).mul(0.5))
      const width = float(0.52).add(weight.mul(0.84)).add(f.variety.z.mul(0.37))
      const radius = clamp(width.mul(0.72).mul(pixels), 0.82, 2.25)
      const trail = float(0.5).add(positionGeometry.y.mul(0.5))
      const v = mix(a, b, trail).toVar()
      v.xy.addAssign(side.mul(positionGeometry.x.mul(radius).div(pixels)))
      clipOut.assign(cameraProjectionMatrix.mul(vec4(v, 1.0)))
      vProfile.assign(vec2(positionGeometry.x, trail))
      const tint = weight.mul(0.67).add(f.variety.x.mul(0.33))
      vTint.assign(tint)
      vOpacity.assign(
        smoothstep(0.0, 0.035, f.phaseQ)
          .mul(float(1.0).sub(smoothstep(IMPACT_PHASE - 0.019, IMPACT_PHASE, f.phaseQ)))
          .mul(float(0.24).add(tint.mul(0.31)))
          .mul(float(0.54).add(u.intensity.mul(0.46)))
          .mul(smoothstep(0.0, 0.16, u.intensity))
          .mul(densityAt(u, head.xz))
          .mul(u.industrial?float(1).sub(u.industrial.mul(.39)):1)
          .mul(min(1.0, width.mul(pixels))),
      )
    })
    return clipOut
  })()

  const frag = Fn(() => {
    const tail = vProfile.y
    const section = abs(vProfile.x).mul(mix(1.0, 1.56, tail))
    const core = float(1.0).sub(smoothstep(0.08, 1.0, section))
    const flash = float(1.0).sub(smoothstep(0.0, 0.18, abs(tail.sub(0.13))))
    const alpha = vOpacity.mul(core).mul(float(1.0).sub(tail.mul(0.79)).add(flash.mul(0.23)))
      .mul(smoothstep(0.0, 0.065, tail)).mul(float(1.0).sub(smoothstep(0.8, 1.0, tail)))
    If(alpha.lessThan(0.003), () => { Discard() })
    const daylight = mix(vec3(0.50, 0.66, 0.78), vec3(0.81, 0.9, 0.97), vTint)
    return vec4(vIncident ? daylight.mul(vIncident) : daylight, alpha)
  })()

  mat.colorNode = frag
  return mat
}

function buildSnowMaterial(u) {
  // Instanced camera-facing quads so WebGPU (1px point limit) renders full-size detailed flakes!
  const {buildFlight, landingSurface} = createFlightTsl(u, {flake: true})
  const aSeed = attribute('aSeed', 'vec4')
  const vQuad = varying(positionGeometry.xy, 'vSnowQuad')
  const vProfile = varying(vec2(0.0), 'vSnowProfile')
  const vOpacity = varying(float(0.0), 'vSnowOpacity')
  const vTint = varying(float(0.0), 'vSnowTint')
  const vTilt = varying(vec2(1.0, 0.0), 'vSnowTilt')
  const vTrailAxis = varying(vec2(0.0, 1.0), 'vSnowAxis')
  const vElongation = varying(float(0.0), 'vSnowElong')

  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    side: T.DoubleSide,
    forceSinglePass: true,
  })

  mat.vertexNode = Fn(() => {
    const f = buildFlight(aSeed)
    const age = clamp(u.envTime.sub(f.born), 0.0, f.fallTime)
    const head0 = f.flightAt(age)
    const stepV = mat3(modelViewMatrix).mul(head0.sub(f.flightAt(max(0.0, age.sub(0.033)))))
    const landing = f.flightAt(f.fallTime)
    const head = vec3(head0.x, head0.y.add(landingSurface(landing.xz, u.envTime)).add(0.8), head0.z)

    const turn = f.variety.w.mul(6.2831853).add(age.mul(float(0.95).add(f.variety.z.mul(2.9))))
    const facing = sin(turn.mul(1.47).add(f.eddy.x)).mul(0.5).add(0.5)
    const size = pow(max(f.variety.z, 0.0), 1.65)
    const diameter = float(1.95).add(size.mul(4.45)).mul(float(0.88).add(facing.mul(0.22)))
    const projY = cameraProjectionMatrix.element(1).element(1)
    const pixels = max(0.001, u.viewport.y.mul(projY).mul(0.5))
    const motion = length(stepV.xy)
    const elongation = smoothstep(1.4, 6.8, motion).mul(float(0.35).add(f.variety.x.mul(0.49)))
    vElongation.assign(elongation)
    vTrailAxis.assign(select(motion.greaterThan(0.001), stepV.xy.div(motion), vec2(0.0, 1.0)))
    vTilt.assign(vec2(cos(turn), sin(turn)))
    vProfile.assign(vec2(float(0.58).add(facing.mul(0.42)), f.variety.y))
    const tint = size.mul(0.54).add(facing.mul(0.46))
    vTint.assign(tint)
    const pointPx = clamp(diameter.mul(pixels).mul(float(1.0).add(elongation.mul(0.66))), 1.4, 15.0)
    const halfWorld = pointPx.mul(0.5).div(pixels)
    const snowAmt = u.snowIntensity ?? u.intensity
    vOpacity.assign(
      smoothstep(0.0, 0.038, f.phaseQ)
        .mul(float(1.0).sub(smoothstep(0.94, 1.0, f.phaseQ)))
        .mul(float(0.35).add(tint.mul(0.46)))
        .mul(float(0.55).add(snowAmt.mul(0.45)))
        .mul(smoothstep(0.0, 0.16, snowAmt))
        .mul(densityAt(u, head.xz))
        .mul(min(1.0, diameter.mul(pixels).mul(0.75))),
    )
    const mv = modelViewMatrix.mul(vec4(head, 1.0))
    return cameraProjectionMatrix.mul(vec4(mv.xy.add(positionGeometry.xy.mul(halfWorld)), mv.z, mv.w))
  })()

  const frag = Fn(() => {
    const sideways = vec2(vTrailAxis.y.negate(), vTrailAxis.x)
    const p = vQuad.add(sideways.mul(dot(vQuad, sideways).mul(vElongation)))
    const q = vec2(dot(p, vTilt), dot(p, vec2(vTilt.y.negate(), vTilt.x)).div(max(0.01, vProfile.x)))
    const r0 = length(q)
    const lobe = length(q.sub(vec2(0.36, -0.22))).mul(float(1.33).add(vProfile.y.mul(0.55)))
    const r = mix(r0, min(r0, lobe), smoothstep(0.55, 0.95, vProfile.y))
    const alpha = vOpacity.mul(float(1.0).sub(smoothstep(float(0.13).add(vProfile.y.mul(0.20)), 1.0, r)))
    If(alpha.lessThan(0.004), () => { Discard() })
    return vec4(mix(vec3(0.69, 0.81, 0.94), vec3(0.99, 0.995, 1.0), vTint), alpha)
  })()

  mat.colorNode = frag
  return mat
}

export class Precipitation {
  constructor(root, uniforms) {
    this.rainMaterial = buildRainMaterial(uniforms)
    this.snowMaterial = buildSnowMaterial(uniforms)
    this.rain = new T.Mesh(rainQuads(rainCount, false), this.rainMaterial)
    this.snow = new T.Mesh(rainQuads(snowCount, true), this.snowMaterial)
    this.rain.onBeforeRender = this.snow.onBeforeRender = renderer => {
      renderer.getDrawingBufferSize(uniforms.viewport.value)
    }
    this.rain.name = 'environment.rain.world'
    this.snow.name = 'environment.snow.world'
    this.rain.frustumCulled = this.snow.frustumCulled = false
    this.rain.renderOrder = this.snow.renderOrder = 24
    this.densityScale = 1
    root.add(this.rain, this.snow)
  }
  setDensityScale(scale) {
    this.densityScale = T.MathUtils.clamp(Number(scale) || 1, 0.2, 1)
  }
  update(kind, intensity, blend = null) {
    const rainAmt = blend ? blend.rain : (kind === 'rain' ? intensity : 0)
    const snowAmt = blend ? blend.snow : (kind === 'snow' ? intensity : 0)
    const rainInstances = rainAmt > 0.002 ? Math.round(rainCount * Math.pow(rainAmt, 1.2) * this.densityScale) : 0
    const snowInstances = snowAmt > 0.002 ? Math.round(snowCount * Math.pow(snowAmt, 1.2) * this.densityScale) : 0
    this.rain.visible = rainInstances > 0
    this.snow.visible = snowInstances > 0
    this.rain.geometry.instanceCount = rainInstances
    this.snow.geometry.instanceCount = snowInstances
  }
  dispose() {
    for (const n of [this.rain, this.snow]) {
      n.geometry.dispose()
      n.material.dispose()
      n.removeFromParent()
    }
  }
}
