import * as T from 'three'
import {MeshBasicNodeMaterial} from 'three/webgpu'
import {
  Fn, uniform, attribute, varying, uv, positionGeometry, normalView, positionViewDirection,
  float, vec2, vec3, vec4,
  mix, smoothstep, clamp, abs, sin, cos, atan, fract, floor, mod, pow, exp, min, max, dot,
  normalize, length, fwidth, If, Discard, select,
} from 'three/tsl'
import {D} from '../../domain/shared.ts'
import {SC2_SCALE} from '../../units/sc2-terran.ts'
import {RENDER_ORDER} from '../render-order.mjs'

const MAX_DISCS = 40
const MAX_DOMES = 16
const MAX_PILLARS = 28

const tfHash21 = Fn(([pIn]) => {
  const p = fract(pIn.mul(vec2(123.34, 456.21))).toVar()
  p.addAssign(dot(p, p.add(45.32)))
  return fract(p.x.mul(p.y))
})

const tfNoise = Fn(([p]) => {
  const i = floor(p)
  const f0 = fract(p)
  const f = f0.mul(f0).mul(vec2(3.0).sub(f0.mul(2.0)))
  return mix(
    mix(tfHash21(i), tfHash21(i.add(vec2(1.0, 0.0))), f.x),
    mix(tfHash21(i.add(vec2(0.0, 1.0))), tfHash21(i.add(vec2(1.0, 1.0))), f.x),
    f.y,
  )
})

const hexGridDist = Fn(([p]) => {
  const s = vec2(1.0, 1.7320508)
  const hC0 = floor(p.div(s)).add(0.5)
  const hC1 = floor(p.sub(vec2(0.5, 1.0)).div(s)).add(0.5)
  const h0 = p.sub(hC0.mul(s))
  const h1 = p.sub(hC1.add(0.5).mul(s))
  const nearest = abs(select(dot(h0, h0).lessThan(dot(h1, h1)), h0, h1))
  return float(0.5).sub(max(dot(nearest, s.mul(0.5)), nearest.x))
})

function buildDiscMaterial(uTfTime) {
  const vCentered = varying(uv().mul(2.0).sub(1.0), 'vTfDiscCentered')
  const vState = varying(attribute('aFieldState', 'vec4'), 'vTfDiscState')

  const out = Fn(() => {
    const r = length(vCentered)
    If(r.greaterThan(1.02), () => { Discard() })
    const mode = vState.x
    const prog = clamp(vState.y, 0.0, 1.0)
    const team = vState.z
    const phase = vState.w
    const fw = max(fwidth(r), 0.0045)
    const ang = atan(vCentered.y, vCentered.x)

    const col = vec3(0.0).toVar()
    const alpha = float(0.0).toVar()

    If(mode.lessThan(1.5), () => {
      const env = smoothstep(0.0, 0.08, prog).mul(float(1.0).sub(smoothstep(0.86, 1.0, prog)))
      const swirl = tfNoise(vCentered.mul(3.8).add(vec2(cos(uTfTime.mul(2.4)), sin(uTfTime.mul(2.4))).mul(1.3)).add(phase))
      const swirl2 = tfNoise(vCentered.mul(7.5).sub(vec2(sin(uTfTime.mul(3.7)), cos(uTfTime.mul(3.7))).mul(1.9)))
      const moat = float(1.0).sub(smoothstep(0.24, 0.99, r)).mul(float(0.68).add(swirl.mul(0.22)))
        .add(float(1.0).sub(smoothstep(0.0, 0.08, abs(r.sub(0.94)))).mul(0.56))
      const outerRim = float(1.0).sub(smoothstep(fw.mul(0.8), fw.mul(2.5), abs(r.sub(0.94))))
      const arcWave = abs(r.sub(float(0.26).add(fract(uTfTime.mul(1.45).add(phase)).mul(0.48)).add(swirl2.sub(0.5).mul(0.18))))
      const arcBolt = float(1.0).sub(smoothstep(0.0, fw.mul(2.6), arcWave)).mul(smoothstep(0.30, 0.76, swirl2))
      const spokes = pow(sin(ang.mul(7.0).add(swirl2.mul(9.5)).sub(uTfTime.mul(8.5))).mul(0.5).add(0.5), 4.8).mul(float(1.0).sub(smoothstep(0.10, 0.96, r)))
      const glow = outerRim.mul(0.95).add(arcBolt.mul(1.35)).add(spokes.mul(1.05))
      const voidIndigo = mix(vec3(0.008, 0.028, 0.16), vec3(0.018, 0.085, 0.36), swirl)
      const stormCyan = mix(vec3(0.08, 0.62, 1.0), vec3(0.72, 0.97, 1.0), clamp(arcBolt.mul(0.9).add(spokes.mul(0.7)), 0.0, 1.0))
      col.assign(mix(voidIndigo, stormCyan, clamp(glow.mul(0.92).div(max(0.05, moat.mul(0.72).add(glow))), 0.0, 1.0)))
      alpha.assign(clamp(moat.add(glow.mul(0.90)).mul(env), 0.0, 0.96))
    }).ElseIf(mode.lessThan(2.5), () => {
      const rimMoat = float(1.0).sub(smoothstep(0.0, 0.065, abs(r.sub(0.96)))).mul(0.74)
        .add(float(1.0).sub(smoothstep(0.55, 0.99, r)).mul(0.14))
      const outerLine = float(1.0).sub(smoothstep(fw.mul(0.7), fw.mul(2.4), abs(r.sub(0.96))))
      const seg = smoothstep(-0.2, 0.25, cos(ang.mul(6.0).sub(uTfTime.mul(1.8))))
      const innerHarm = float(1.0).sub(smoothstep(fw.mul(0.7), fw.mul(2.2), abs(r.sub(0.90)))).mul(0.68)
      const hexNodes = pow(cos(ang.mul(6.0).sub(uTfTime.mul(1.8))).mul(0.5).add(0.5), 10.0)
        .mul(float(1.0).sub(smoothstep(0.0, 0.045, abs(r.sub(0.96)))))
      const lineE = outerLine.mul(float(0.58).add(seg.mul(0.42))).add(innerHarm).add(hexNodes.mul(0.95))
      const lineCol = mix(vec3(0.05, 0.68, 1.0), vec3(0.62, 0.97, 1.0), clamp(hexNodes.add(outerLine.mul(0.45)), 0.0, 1.0))
      col.assign(mix(vec3(0.008, 0.042, 0.20), lineCol, clamp(lineE.mul(0.96).div(max(0.05, rimMoat.mul(0.65).add(lineE))), 0.0, 1.0)))
      alpha.assign(clamp(rimMoat.add(lineE.mul(0.92)), 0.0, 0.96))
    }).ElseIf(mode.lessThan(3.5), () => {
      const moat = float(1.0).sub(smoothstep(0.0, 0.11, abs(r.sub(0.84)))).mul(0.48)
      const rOuter = float(1.0).sub(smoothstep(fw.mul(0.7), fw.mul(2.2), abs(r.sub(0.90))))
      const rInner = float(1.0).sub(smoothstep(fw.mul(0.7), fw.mul(2.2), abs(r.sub(0.74))))
      const seg1 = smoothstep(-0.1, 0.25, cos(ang.mul(8.0).sub(uTfTime.mul(3.4))))
      const seg2 = smoothstep(-0.15, 0.25, cos(ang.mul(6.0).add(uTfTime.mul(4.2))))
      const dial = float(1.0).sub(smoothstep(0.0, 0.045, abs(sin(ang.mul(6.0).sub(uTfTime.mul(1.6))))))
        .mul(smoothstep(0.74, 0.78, r)).mul(float(1.0).sub(smoothstep(0.88, 0.92, r)))
      const cyanPart = rOuter.mul(float(0.4).add(seg1.mul(0.6))).add(dial.mul(0.75))
      const goldPart = rInner.mul(float(0.4).add(seg2.mul(0.6)))
      const tot = cyanPart.add(goldPart)
      const runeCol = mix(vec3(0.06, 0.62, 1.0), vec3(0.95, 0.62, 0.08), clamp(goldPart.div(max(0.04, tot)), 0.0, 1.0))
      col.assign(mix(vec3(0.010, 0.040, 0.14), runeCol, clamp(tot.mul(1.1).div(max(0.05, moat.add(tot))), 0.0, 1.0)))
      alpha.assign(clamp(moat.add(tot.mul(0.92)), 0.0, 0.94))
    }).ElseIf(mode.lessThan(4.5), () => {
      const contractR = mix(0.92, 0.18, prog)
      const outerRing = float(1.0).sub(smoothstep(fw.mul(0.7), fw.mul(2.3), abs(r.sub(0.94))))
      const lockRing = float(1.0).sub(smoothstep(fw.mul(0.8), fw.mul(2.6), abs(r.sub(contractR))))
      const coreGlow = exp(r.mul(-4.2)).mul(float(0.55).add(prog.mul(0.45)))
      const moat = float(1.0).sub(smoothstep(0.15, 0.96, r)).mul(0.34)
      const novaCol = mix(vec3(0.08, 0.64, 1.0), vec3(0.98, 0.56, 0.06), clamp(lockRing.add(coreGlow.mul(0.7)), 0.0, 1.0))
      const glow = outerRing.mul(0.72).add(lockRing.mul(1.15)).add(coreGlow)
      col.assign(mix(vec3(0.012, 0.042, 0.14), novaCol, clamp(glow.div(max(0.05, moat.add(glow))), 0.0, 1.0)))
      alpha.assign(clamp(moat.add(glow.mul(0.92)), 0.0, 0.95))
    }).ElseIf(mode.lessThan(5.5), () => {
      const countR = mix(0.92, 0.14, prog)
      const outerLine = float(1.0).sub(smoothstep(fw.mul(0.7), fw.mul(2.4), abs(r.sub(0.93))))
      const sweepLine = float(1.0).sub(smoothstep(fw.mul(0.8), fw.mul(2.9), abs(r.sub(countR))))
      const crossMark = float(1.0).sub(smoothstep(0.0, 0.05, min(abs(vCentered.x), abs(vCentered.y))))
        .mul(smoothstep(0.26, 0.34, r)).mul(float(1.0).sub(smoothstep(0.84, 0.92, r)))
      const moat = float(1.0).sub(smoothstep(0.14, 0.98, r)).mul(float(0.64).add(prog.mul(0.20)))
      const glow = outerLine.mul(0.95).add(sweepLine.mul(1.3)).add(crossMark.mul(0.82))
      const bileCol = mix(vec3(0.96, 0.28, 0.02), vec3(1.0, 0.80, 0.16), clamp(sweepLine, 0.0, 1.0))
      col.assign(mix(vec3(0.16, 0.028, 0.004), bileCol, clamp(glow.div(max(0.05, moat.mul(0.72).add(glow))), 0.0, 1.0)))
      alpha.assign(clamp(moat.add(glow.mul(0.92)), 0.0, 0.96))
    }).ElseIf(mode.lessThan(6.5), () => {
      const env = smoothstep(0.0, 0.08, prog).mul(float(1.0).sub(smoothstep(0.88, 1.0, prog)))
      const ca = cos(uTfTime.mul(0.7)), sa = sin(uTfTime.mul(0.7))
      const rotUv = vec2(ca.mul(vCentered.x).add(sa.mul(vCentered.y)), sa.negate().mul(vCentered.x).add(ca.mul(vCentered.y)))
      const n1 = tfNoise(rotUv.mul(3.6).add(phase))
      const n2 = tfNoise(rotUv.mul(7.2).sub(uTfTime.mul(0.9)))
      const cloud = smoothstep(0.14, 0.74, n1.mul(0.60).add(n2.mul(0.40))).mul(float(1.0).sub(smoothstep(0.46, 0.99, r)))
      const moat = float(1.0).sub(smoothstep(0.32, 0.98, r)).mul(0.58)
      const rim = float(1.0).sub(smoothstep(fw.mul(0.8), fw.mul(3.0), abs(r.sub(0.93)))).mul(0.78)
      col.assign(mix(vec3(0.016, 0.12, 0.018), vec3(0.30, 0.88, 0.05), clamp(n2.mul(0.82).add(rim.mul(0.7)), 0.0, 1.0)))
      alpha.assign(clamp(max(moat, cloud.mul(0.88)).add(rim.mul(0.7)).mul(env), 0.0, 0.95))
    }).ElseIf(mode.lessThan(7.5), () => {
      const moat = float(1.0).sub(smoothstep(0.0, 0.065, abs(r.sub(0.96)))).mul(0.68)
        .add(float(1.0).sub(smoothstep(0.25, 0.98, r)).mul(0.18))
      const outerR = float(1.0).sub(smoothstep(fw.mul(0.7), fw.mul(2.2), abs(r.sub(0.96))))
      const midR = float(1.0).sub(smoothstep(fw.mul(0.7), fw.mul(2.1), abs(r.sub(0.56)))).mul(0.68)
      const ticks = pow(cos(ang.mul(24.0)).mul(0.5).add(0.5), 12.0).mul(smoothstep(0.89, 0.92, r)).mul(float(1.0).sub(smoothstep(0.96, 0.98, r)))
      const sweepAng = uTfTime.mul(3.2)
      const dAng = mod(ang.sub(sweepAng).add(6.2831853), 6.2831853)
      const leadArm = float(1.0).sub(smoothstep(0.0, 0.042, dAng)).mul(float(1.0).sub(smoothstep(0.94, 0.98, r)))
      const fanTrail = smoothstep(1.25, 0.0, dAng).mul(0.54).mul(float(1.0).sub(smoothstep(0.90, 0.97, r)))
      const glow = outerR.mul(0.98).add(midR).add(ticks.mul(0.85)).add(leadArm.mul(1.25)).add(fanTrail)
      col.assign(mix(vec3(0.008, 0.14, 0.10), vec3(0.06, 0.92, 0.62), clamp(outerR.mul(0.85).add(midR.mul(0.7)).add(ticks).add(leadArm).add(fanTrail.mul(0.55)), 0.0, 1.0)))
      alpha.assign(clamp(moat.add(glow.mul(0.90)), 0.0, 0.95))
    }).Else(() => {
      const teamHi = select(team.lessThan(0.5), vec3(0.06, 0.64, 1.0), vec3(0.96, 0.16, 0.06))
      const teamLo = select(team.lessThan(0.5), vec3(0.008, 0.045, 0.18), vec3(0.18, 0.02, 0.01))
      const moat = float(1.0).sub(smoothstep(0.0, 0.065, abs(r.sub(0.95)))).mul(0.68)
        .add(float(1.0).sub(smoothstep(0.25, 0.97, r)).mul(0.24))
      const outerR = float(1.0).sub(smoothstep(fw.mul(0.7), fw.mul(2.3), abs(r.sub(0.95))))
      const dash = smoothstep(-0.1, 0.15, cos(ang.mul(12.0).add(uTfTime.mul(1.2))))
      const bracket = float(1.0).sub(smoothstep(fw.mul(0.7), fw.mul(2.3), abs(r.sub(0.84))))
        .mul(smoothstep(0.48, 0.70, cos(ang.mul(4.0).sub(uTfTime.mul(0.9)))))
      const reticle = float(1.0).sub(smoothstep(fw.mul(0.7), fw.mul(2.1), abs(r.sub(0.24)))).mul(0.65)
      const glow = outerR.mul(float(0.56).add(dash.mul(0.44))).add(bracket.mul(1.05)).add(reticle)
      col.assign(mix(teamLo, teamHi, clamp(glow.mul(1.05).div(max(0.05, moat.mul(0.6).add(glow))), 0.0, 1.0)))
      alpha.assign(clamp(moat.add(glow.mul(0.90)), 0.0, 0.95))
    })

    If(alpha.lessThan(0.006), () => { Discard() })
    return vec4(col, alpha)
  })()

  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    toneMapped: false,
    blending: T.NormalBlending,
    side: T.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
  })
  mat.colorNode = out.rgb
  mat.opacityNode = out.a
  return mat
}

function buildDomeMaterial(uTfTime) {
  const vLocalPos = varying(positionGeometry, 'vTfDomePos')
  const vState = varying(attribute('aDomeState', 'vec4'), 'vTfDomeState')

  const out = Fn(() => {
    const ndv = clamp(abs(dot(normalize(normalView), normalize(positionViewDirection))), 0.0, 1.0)
    const mode = vState.x
    const prog = vState.y
    const phase = vState.w
    const col = vec3(0.0).toVar()
    const alpha = float(0.0).toVar()

    If(mode.lessThan(1.5), () => {
      const fresnel = pow(float(1.0).sub(ndv), 1.68)
      const groundFade = smoothstep(0.0, 0.08, vLocalPos.y)
      const hexD = hexGridDist(vLocalPos.xz.mul(7.2).add(vec2(0.0, uTfTime.mul(0.14))))
      const hexFw = max(fwidth(hexD), 0.014)
      const hexSheath = float(1.0).sub(smoothstep(0.0, hexFw.mul(3.4), hexD)).mul(float(0.58).add(fresnel.mul(0.42)))
      const hexCore = float(1.0).sub(smoothstep(0.0, hexFw.mul(1.45), hexD)).mul(float(0.64).add(fresnel.mul(0.36)))
      const pulseBand = exp(pow(vLocalPos.y.sub(fract(uTfTime.mul(0.48).add(phase.mul(0.1)))).div(0.075), 2.0).negate()).mul(0.58)
      const crownRing = float(1.0).sub(smoothstep(0.0, 0.035, abs(length(vLocalPos.xz).sub(0.22))))
        .mul(smoothstep(0.75, 0.96, vLocalPos.y)).mul(0.85)
      const veil = float(0.20).add(fresnel.mul(0.64)).add(hexSheath.mul(0.42)).mul(groundFade)
      const glow = hexCore.mul(1.10).add(pulseBand.mul(0.72)).add(crownRing).add(fresnel.mul(0.52)).mul(groundFade)
      alpha.assign(clamp(veil.add(glow.mul(0.54)), 0.0, 0.92))
      const electricCyan = mix(vec3(0.04, 0.62, 1.0), vec3(0.64, 0.97, 1.0), clamp(hexCore.mul(0.85).add(crownRing), 0.0, 1.0))
      col.assign(mix(vec3(0.008, 0.052, 0.26), electricCyan, clamp(glow.mul(0.88).div(max(0.05, veil.mul(0.75).add(glow))), 0.0, 1.0)))
    }).ElseIf(mode.lessThan(2.5), () => {
      const coreAlpha = pow(ndv, 1.1).mul(0.92)
      const rim = pow(float(1.0).sub(ndv), 2.2).mul(0.95)
      const swirl = sin(vLocalPos.y.mul(12.0).sub(uTfTime.mul(8.0)).add(atan(vLocalPos.z, vLocalPos.x).mul(3.0))).mul(0.5).add(0.5)
      col.assign(mix(vec3(0.96, 0.48, 0.04), vec3(0.32, 0.88, 1.0), clamp(rim.add(swirl.mul(0.42)), 0.0, 1.0)))
      alpha.assign(clamp(coreAlpha.add(rim.mul(0.6)), 0.0, 0.95))
    }).Else(() => {
      const env = smoothstep(0.0, 0.08, prog).mul(float(1.0).sub(smoothstep(0.88, 1.0, prog)))
      const n1 = tfNoise(vLocalPos.xz.mul(3.8).add(vec2(uTfTime.mul(0.45), uTfTime.mul(-0.35))).add(phase))
      const n2 = tfNoise(vLocalPos.xz.mul(7.6).sub(vec2(uTfTime.mul(0.7), uTfTime.mul(0.5))))
      const billow = smoothstep(0.18, 0.76, n1.mul(0.6).add(n2.mul(0.4)))
      const groundFade = smoothstep(0.0, 0.14, vLocalPos.y)
      const fresnel = pow(float(1.0).sub(ndv), 1.8)
      alpha.assign(clamp(float(0.28).add(billow.mul(0.52)).add(fresnel.mul(0.28)).mul(groundFade).mul(env), 0.0, 0.88))
      col.assign(mix(vec3(0.014, 0.13, 0.018), vec3(0.34, 0.90, 0.06), clamp(billow.mul(0.78).add(fresnel.mul(0.4)), 0.0, 1.0)))
    })

    If(alpha.lessThan(0.006), () => { Discard() })
    return vec4(col, alpha)
  })()

  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    toneMapped: false,
    blending: T.NormalBlending,
    side: T.DoubleSide,
  })
  mat.colorNode = out.rgb
  mat.opacityNode = out.a
  return mat
}

function buildPillarMaterial(uTfTime) {
  const vUv = uv()
  const vAzimuth = varying(atan(positionGeometry.z, positionGeometry.x), 'vTfPillarAz')
  const vState = varying(attribute('aPillarState', 'vec4'), 'vTfPillarState')

  const out = Fn(() => {
    const ndv = clamp(abs(dot(normalize(normalView), normalize(positionViewDirection))), 0.0, 1.0)
    const edgeFade = smoothstep(0.04, 0.45, ndv)
    const vertFade = smoothstep(0.0, 0.08, vUv.y).mul(float(1.0).sub(smoothstep(0.48, 1.0, vUv.y)))
    const mode = vState.x
    const prog = vState.y
    const variant = vState.z
    const phase = vState.w

    const col = vec3(0.0).toVar()
    const alpha = float(0.0).toVar()

    If(mode.lessThan(1.5), () => {
      const hCyan = pow(sin(vAzimuth.mul(4.0).sub(vUv.y.mul(8.0)).add(uTfTime.mul(5.6)).add(phase)).mul(0.5).add(0.5), 3.4)
      const hGold = pow(sin(vAzimuth.mul(3.0).add(vUv.y.mul(10.0)).sub(uTfTime.mul(4.8)).add(phase)).mul(0.5).add(0.5), 3.8)
      const ringY = fract(uTfTime.mul(0.85).add(phase))
      const timeBand = exp(pow(vUv.y.sub(ringY).div(0.055), 2.0).negate()).mul(float(1.0).sub(smoothstep(0.75, 1.0, vUv.y)))
      const glow = hCyan.mul(0.76).add(hGold.mul(0.72)).mul(vertFade).add(timeBand.mul(0.65))
      const veil = vertFade.mul(0.16)
      const ribbonCol = mix(vec3(0.06, 0.62, 1.0), vec3(0.95, 0.62, 0.08), clamp(hGold.div(max(0.04, hCyan.add(hGold))), 0.0, 1.0))
      col.assign(mix(vec3(0.010, 0.042, 0.15), ribbonCol, clamp(glow.mul(1.15).div(max(0.04, veil.add(glow))), 0.0, 1.0)))
      alpha.assign(clamp(veil.add(glow.mul(0.84)).mul(edgeFade), 0.0, 0.90))
    }).ElseIf(mode.lessThan(2.5), () => {
      const env = smoothstep(0.0, 0.08, prog).mul(float(1.0).sub(smoothstep(0.86, 1.0, prog)))
      const jag = sin(vUv.y.mul(26.0).add(uTfTime.mul(19.0)).add(phase.mul(6.0))).mul(0.34).add(cos(vUv.y.mul(43.0).sub(uTfTime.mul(23.0))).mul(0.20))
      const bolt1 = exp(pow(sin(vAzimuth.mul(2.0).add(jag).sub(uTfTime.mul(4.5))).mul(4.2), 2.0).negate())
      const bolt2 = exp(pow(sin(vAzimuth.mul(3.0).sub(jag.mul(1.2)).add(uTfTime.mul(6.0))).mul(4.8), 2.0).negate())
      const glow = bolt1.mul(1.15).add(bolt2.mul(0.92)).mul(vertFade)
      const veil = vertFade.mul(0.38)
      col.assign(mix(vec3(0.010, 0.038, 0.22), mix(vec3(0.08, 0.62, 1.0), vec3(0.78, 0.98, 1.0), bolt1), clamp(glow.mul(1.05).div(max(0.05, veil.mul(0.8).add(glow))), 0.0, 1.0)))
      alpha.assign(clamp(veil.add(glow.mul(0.92)).mul(edgeFade).mul(env), 0.0, 0.96))
    }).Else(() => {
      const h1 = pow(sin(vAzimuth.mul(5.0).sub(vUv.y.mul(9.0)).add(uTfTime.mul(5.0)).add(phase)).mul(0.5).add(0.5), 2.6)
      const veil = vertFade.mul(0.22)
      const glow = h1.mul(0.92).mul(vertFade)
      const bio = mix(vec3(0.02, 0.16, 0.015), vec3(0.32, 0.90, 0.06), clamp(glow.mul(1.2), 0.0, 1.0))
      const prism = mix(vec3(0.02, 0.22, 0.58), vec3(0.56, 0.96, 1.0), clamp(glow.mul(1.2), 0.0, 1.0))
      col.assign(select(variant.lessThan(0.5), bio, prism))
      alpha.assign(clamp(veil.add(glow).mul(edgeFade), 0.0, 0.90))
    })

    If(alpha.lessThan(0.006), () => { Discard() })
    return vec4(col, alpha)
  })()

  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    toneMapped: false,
    blending: T.NormalBlending,
    side: T.DoubleSide,
  })
  mat.colorNode = out.rgb
  mat.opacityNode = out.a
  return mat
}

/**
 * Zero-allocation 3-draw-call GPU Instanced 3D Tactical & Persistent Ability Field Renderer:
 *   - Sentry Guardian Shield (`guardianShield`: 3D hexagonal Fresnel dome + ground conduit ring)
 *   - Nexus Chrono Boost (`chronoBoosted`: 3D golden-cyan temporal vortex + Khalai astrolabe ground ring)
 *   - High Templar Psi Storm (`psi_storm`: dark-indigo contrast storm moat + crackling lightning column)
 *   - Disruptor Purification Nova (`purification_nova`: contracting solar-cyan lock + 3D core orb)
 *   - Ravager Corrosive Bile (`corrosive_bile`: molten-amber impact countdown reticle)
 *   - Viper Blinding Cloud (`blinding_cloud`: volumetric churning emerald bio-miasma)
 *   - Orbital Command Scanner Sweep (`sweeps`: `fwidth` radar sweep sector fan + range rings)
 *   - Liberator Defender Zone (`liberatorZone`: `fwidth` team-colored artillery lock reticle)
 *   - Infestor Fungal Snare & Void Ray Prismatic Overcharge (`fungalSlowed` / `prismatic`)
 */
export class TacticalFieldVfx {
  #timeUniform = uniform(0)
  #discGeo
  #discMat
  #discMesh
  #discStates = new Float32Array(MAX_DISCS * 4)
  #discStateAttr

  #domeGeo
  #domeMat
  #domeMesh
  #domeStates = new Float32Array(MAX_DOMES * 4)
  #domeStateAttr

  #pillarGeo
  #pillarMat
  #pillarMesh
  #pillarStates = new Float32Array(MAX_PILLARS * 4)
  #pillarStateAttr

  #tmpMat = new T.Matrix4()
  #tmpPos = new T.Vector3()
  #tmpQuat = new T.Quaternion()
  #tmpScale = new T.Vector3()
  #prewarmed = false
  #surfaceHeightAt

  constructor(scene, surfaceHeightAt = () => 0) {
    this.#surfaceHeightAt = surfaceHeightAt

    // 1. Ground Tactical & Psionic Discs
    this.#discGeo = new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2)
    this.#discStateAttr = new T.InstancedBufferAttribute(this.#discStates, 4)
    this.#discStateAttr.setUsage(T.DynamicDrawUsage)
    this.#discGeo.setAttribute('aFieldState', this.#discStateAttr)
    this.#discMat = buildDiscMaterial(this.#timeUniform)
    this.#discMesh = new T.InstancedMesh(this.#discGeo, this.#discMat, MAX_DISCS)
    this.#discMesh.count = 0
    this.#discMesh.frustumCulled = false
    this.#discMesh.castShadow = false
    this.#discMesh.receiveShadow = false
    this.#discMesh.renderOrder = RENDER_ORDER.GROUND_GUIDE + 1
    this.#discMesh.name = 'vfx.tactical.discs'
    scene.add(this.#discMesh)

    // 2. 3D Protective & Singularity Domes
    this.#domeGeo = new T.SphereGeometry(1, 32, 18, 0, Math.PI * 2, 0, Math.PI * 0.52)
    this.#domeStateAttr = new T.InstancedBufferAttribute(this.#domeStates, 4)
    this.#domeStateAttr.setUsage(T.DynamicDrawUsage)
    this.#domeGeo.setAttribute('aDomeState', this.#domeStateAttr)
    this.#domeMat = buildDomeMaterial(this.#timeUniform)
    this.#domeMesh = new T.InstancedMesh(this.#domeGeo, this.#domeMat, MAX_DOMES)
    this.#domeMesh.count = 0
    this.#domeMesh.frustumCulled = false
    this.#domeMesh.castShadow = false
    this.#domeMesh.receiveShadow = false
    this.#domeMesh.renderOrder = RENDER_ORDER.MODEL_TRANSPARENT + 1
    this.#domeMesh.name = 'vfx.tactical.domes'
    scene.add(this.#domeMesh)

    // 3. 3D Vertical Temporal / Storm / Snare Pillars
    this.#pillarGeo = new T.CylinderGeometry(1, 1, 1, 24, 1, true)
    this.#pillarGeo.translate(0, 0.5, 0)
    this.#pillarStateAttr = new T.InstancedBufferAttribute(this.#pillarStates, 4)
    this.#pillarStateAttr.setUsage(T.DynamicDrawUsage)
    this.#pillarGeo.setAttribute('aPillarState', this.#pillarStateAttr)
    this.#pillarMat = buildPillarMaterial(this.#timeUniform)
    this.#pillarMesh = new T.InstancedMesh(this.#pillarGeo, this.#pillarMat, MAX_PILLARS)
    this.#pillarMesh.count = 0
    this.#pillarMesh.frustumCulled = false
    this.#pillarMesh.castShadow = false
    this.#pillarMesh.receiveShadow = false
    this.#pillarMesh.renderOrder = RENDER_ORDER.VFX_FLAME
    this.#pillarMesh.name = 'vfx.tactical.pillars'
    scene.add(this.#pillarMesh)
  }

  setSurfaceHeightAt(fn) {
    if (typeof fn === 'function') this.#surfaceHeightAt = fn
  }

  prewarm(renderer, camera, scene, fieldTarget = null) {
    if (this.#prewarmed || !renderer || !camera || !scene) return
    this.#prewarmed = true
    const tiny = this.#tmpMat.makeScale(0.0001, 0.0001, 0.0001)
    const discProxy = new T.InstancedMesh(this.#discGeo, this.#discMat, 1)
    const domeProxy = new T.InstancedMesh(this.#domeGeo, this.#domeMat, 1)
    const pillarProxy = new T.InstancedMesh(this.#pillarGeo, this.#pillarMat, 1)
    for (const p of [discProxy, domeProxy, pillarProxy]) {
      p.frustumCulled = false
      p.setMatrixAt(0, tiny)
    }
    const holder = new T.Group()
    holder.add(discProxy, domeProxy, pillarProxy)
    const done = () => {
      holder.clear()
      discProxy.dispose()
      domeProxy.dispose()
      pillarProxy.dispose()
    }

    const prevTarget = fieldTarget ? renderer.getRenderTarget() : null
    try {
      if (fieldTarget) renderer.setRenderTarget(fieldTarget)
      if (typeof renderer.compileAsync === 'function') {
        renderer.compileAsync(holder, camera, scene).then(done, done)
      } else {
        renderer.compile(holder, camera, scene)
        done()
      }
    } finally {
      if (fieldTarget) renderer.setRenderTarget(prevTarget)
    }
  }

  update(frame, timeSeconds, poses = null, battleLights = null) {
    this.#timeUniform.value = timeSeconds
    let discIdx = 0
    let domeIdx = 0
    let pillarIdx = 0

    const pushDisc = (x, y, z, radius, mode, progress, team, phase) => {
      if (discIdx >= MAX_DISCS) return
      this.#tmpPos.set(x, y + 0.65, z)
      this.#tmpScale.set(radius, 1, radius)
      this.#tmpMat.compose(this.#tmpPos, this.#tmpQuat, this.#tmpScale)
      this.#discMesh.setMatrixAt(discIdx, this.#tmpMat)
      const o = discIdx * 4
      this.#discStates[o] = mode
      this.#discStates[o + 1] = progress
      this.#discStates[o + 2] = team
      this.#discStates[o + 3] = phase
      discIdx++
    }

    const pushDome = (x, y, z, rx, ry, mode, progress, team, phase) => {
      if (domeIdx >= MAX_DOMES) return
      this.#tmpPos.set(x, y, z)
      this.#tmpScale.set(rx, ry, rx)
      this.#tmpMat.compose(this.#tmpPos, this.#tmpQuat, this.#tmpScale)
      this.#domeMesh.setMatrixAt(domeIdx, this.#tmpMat)
      const o = domeIdx * 4
      this.#domeStates[o] = mode
      this.#domeStates[o + 1] = progress
      this.#domeStates[o + 2] = team
      this.#domeStates[o + 3] = phase
      domeIdx++
    }

    const pushPillar = (x, y, z, radius, height, mode, progress, variant, phase) => {
      if (pillarIdx >= MAX_PILLARS) return
      this.#tmpPos.set(x, y, z)
      this.#tmpScale.set(radius, height, radius)
      this.#tmpMat.compose(this.#tmpPos, this.#tmpQuat, this.#tmpScale)
      this.#pillarMesh.setMatrixAt(pillarIdx, this.#tmpMat)
      const o = pillarIdx * 4
      this.#pillarStates[o] = mode
      this.#pillarStates[o + 1] = progress
      this.#pillarStates[o + 2] = variant
      this.#pillarStates[o + 3] = phase
      pillarIdx++
    }

    // 1. Active Ground/Air AoE Hazard Zones (`psi_storm`, `purification_nova`, `corrosive_bile`, `blinding_cloud`)
    if (frame?.hazardZones) {
      for (let i = 0; i < frame.hazardZones.length; i++) {
        const hz = frame.hazardZones[i]
        const gy = this.#surfaceHeightAt(hz.x, hz.y)
        const phase = ((Math.round(hz.x * 0.13 + hz.y * 0.17) & 255) / 255) * 6.28
        if (hz.kind === 'psi_storm') {
          pushDisc(hz.x, gy, hz.y, hz.r * 1.06, 1.0, hz.progress, hz.team, phase)
          pushPillar(hz.x, gy, hz.y, hz.r * 0.88, hz.r * 1.65, 2.0, hz.progress, 0, phase)
          battleLights?.pulse?.(`psi_${i}`, hz.x, gy + 26, hz.y, 0x2ca8ff, 0.65, hz.r * 2.2, 0.12)
        } else if (hz.kind === 'purification_nova') {
          pushDisc(hz.x, gy, hz.y, hz.r, 4.0, hz.progress, hz.team, phase)
          pushDome(hz.x, gy + 12, hz.y, 11, 11, 2.0, hz.progress, hz.team, phase)
          battleLights?.pulse?.(`nova_${i}`, hz.x, gy + 20, hz.y, 0xffaa28, 0.85, hz.r * 2.2, 0.12)
        } else if (hz.kind === 'corrosive_bile') {
          pushDisc(hz.x, gy, hz.y, hz.r, 5.0, hz.progress, hz.team, phase)
        } else if (hz.kind === 'blinding_cloud') {
          pushDisc(hz.x, gy, hz.y, hz.r * 1.05, 6.0, hz.progress, hz.team, phase)
          pushDome(hz.x, gy, hz.y, hz.r * 1.02, hz.r * 0.58, 3.0, hz.progress, hz.team, phase)
        }
      }
    }

    // 2. Orbital Command Scanner Sweeps (`frame.sweeps`)
    if (frame?.sweeps) {
      for (let i = 0; i < frame.sweeps.length; i++) {
        const s = frame.sweeps[i]
        if (s.team === 0) {
          const gy = this.#surfaceHeightAt(s.x, s.y)
          pushDisc(s.x, gy, s.y, s.r, 7.0, 0.5, 0, i * 1.1)
        }
      }
    }

    // 3. Entity-Anchored Persistent Fields (`guardianShield`, `chronoBoosted`, `liberatorZone`, `fungalSlowed`, `prismatic`)
    const entities = Array.isArray(poses) ? poses : frame?.entities
    if (entities) {
      for (let i = 0; i < entities.length; i++) {
        const e = entities[i]
        if (e.hp <= 0) continue
        const ex = e.x
        const ez = e.y
        const gy = this.#surfaceHeightAt(ex, ez)
        const phase = (e.id % 19) * 0.33

        if (e.guardianShield) {
          const shieldR = 4.5 * SC2_SCALE // 144 world units — matches `gridToWorld(4.5)` in `sc2-data/effects.ts`
          pushDisc(ex, gy, ez, shieldR, 2.0, 0.5, e.team, phase)
          pushDome(ex, gy, ez, shieldR, shieldR * 0.72, 1.0, 0.5, e.team, phase)
        }
        if (e.chronoBoosted) {
          const br = Math.max(28, (D[e.kind]?.r ?? 38) * 1.24)
          pushDisc(ex, gy, ez, br, 3.0, 0.5, e.team, phase)
          pushPillar(ex, gy, ez, br * 0.86, Math.max(58, br * 1.55), 1.0, 0.5, 0, phase)
        }
        if (e.liberatorZone) {
          const lz = e.liberatorZone
          const lgy = this.#surfaceHeightAt(lz.x, lz.y)
          pushDisc(lz.x, lgy, lz.y, lz.r, 8.0, 0.5, e.team, phase)
        }
        if (e.prismatic) {
          const ur = Math.max(16, (D[e.kind]?.r ?? 20) * 0.92)
          const flyY = gy + (e.flying ? 62 : 0)
          pushPillar(ex, flyY - 10, ez, ur, 28, 3.0, 0.5, 1.0, phase)
        } else if (e.fungalSlowed) {
          const ur = Math.max(11, (D[e.kind]?.r ?? 14) * 0.95)
          pushPillar(ex, gy, ez, ur, Math.max(22, ur * 1.6), 3.0, 0.5, 0.0, phase)
        }
      }
    }

    this.#discMesh.count = discIdx
    if (discIdx > 0) {
      this.#discMesh.instanceMatrix.needsUpdate = true
      this.#discStateAttr.needsUpdate = true
    }
    this.#domeMesh.count = domeIdx
    if (domeIdx > 0) {
      this.#domeMesh.instanceMatrix.needsUpdate = true
      this.#domeStateAttr.needsUpdate = true
    }
    this.#pillarMesh.count = pillarIdx
    if (pillarIdx > 0) {
      this.#pillarMesh.instanceMatrix.needsUpdate = true
      this.#pillarStateAttr.needsUpdate = true
    }
  }

  reset() {
    this.#discMesh.count = 0
    this.#domeMesh.count = 0
    this.#pillarMesh.count = 0
  }

  dispose() {
    this.reset()
    this.#discMesh.removeFromParent()
    this.#domeMesh.removeFromParent()
    this.#pillarMesh.removeFromParent()
    this.#discGeo.dispose()
    this.#domeGeo.dispose()
    this.#pillarGeo.dispose()
    this.#discMat.dispose()
    this.#domeMat.dispose()
    this.#pillarMat.dispose()
  }
}
