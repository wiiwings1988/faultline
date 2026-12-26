import * as T from 'three'
import {MeshStandardNodeMaterial} from 'three/webgpu'
import {
  Fn,
  If,
  cameraViewMatrix,
  clamp,
  dFdx,
  dFdy,
  float,
  fwidth,
  length,
  max,
  mix,
  normalize,
  output,
  select,
  smoothstep,
  texture,
  transformNormalByViewMatrix,
  vec2,
  vec3,
  vec4,
} from 'three/tsl'
import {asTextureNode, asUniformNode, chainEnvMask, safeEnvMaterialColor} from '../tsl-material.mjs'

// Soil and snow sample the same patch of gravel. R is the height of exposed
// chips, G the amount of powder caught in the gaps, BA the short local slope.
// The low-frequency warp is fixed to the map, including when the camera moves.
export function shoreGritTsl(texNode, worldXZ, footprint) {
  const p = worldXZ
  const bend = vec2(
    texNode.sample(p.mul(0.041).add(53.0).div(256.0)).level(0).r,
    texNode.sample(vec2(p.y, p.x).mul(0.057).add(13.0).div(256.0)).level(0).r,
  )
  const pw = p.add(bend.sub(0.5).mul(7.0))
  const uv = vec2(pw.x.mul(0.84).sub(pw.y.mul(0.54)), pw.x.mul(0.54).add(pw.y.mul(0.84)))
  const island = texNode.sample(uv.mul(vec2(0.069, 0.094)).add(23.0).div(256.0)).level(0).r
  const st = uv.mul(0.198).add(19.0).div(256.0)
  const chip = texNode.sample(st).level(0).r
  const dx = texNode.sample(st.add(vec2(0.25 / 256.0, 0.0))).level(0).r.sub(chip)
  const dz = texNode.sample(st.add(vec2(0.0, 0.25 / 256.0))).level(0).r.sub(chip)
  const fine = texNode.sample(p.mul(0.43).add(uv.mul(0.21)).div(256.0)).level(0).r
  const detail = float(1.0).sub(smoothstep(0.85, 3.8, footprint))
  const height = mix(float(0.5), chip, float(1.0).sub(smoothstep(2.0, 7.0, footprint))).add(detail.mul(fine.sub(0.5)).mul(0.34))
  const stones = smoothstep(0.48, 0.83, height.add(bend.x.sub(0.5).mul(0.13)))
  const catchment = island.mul(0.52).add(height.oneMinus().mul(0.25)).add(bend.y.mul(0.23)).add(detail.mul(float(0.5).sub(fine)).mul(0.18))
  const slope = vec2(dx.mul(0.84).add(dz.mul(0.54)), dx.mul(-0.54).add(dz.mul(0.84))).mul(float(1.0).sub(smoothstep(2.0, 6.0, footprint)))
  return vec4(stones, catchment, slope.x, slope.y)
}

export const coastalGrit = ''

// The geometry, contact, selection clearance and track channels belong to
// SnowSurface. Here only the appearance of the coastal pack is specialised.
export function coastalPowder(noise, amount, snowCtx) {
  const material = new MeshStandardNodeMaterial({
    color: 0xc6d2dd,
    roughness: 0.95,
    blending: T.CustomBlending,
    blendSrc: T.SrcAlphaFactor,
    blendDst: T.OneMinusSrcAlphaFactor,
    blendSrcAlpha: T.OneFactor,
    blendDstAlpha: T.OneMinusSrcAlphaFactor,
  })
  const {uSnow, uSnowSize, uSnowTexel, vSnowUV, snowAt, depthScale} = snowCtx
  const noiseTex = noise?.isNode ? noise : texture(noise)
  const uSettled = asUniformNode(amount)
  const crystalNoise = p => noiseTex.sample(p.add(0.5).div(256.0)).level(0).r

  // Evaluate coastal powder ONCE per fragment via shared VarNodes and skip the 7-tap
  // shoreGritTsl gravel query completely on deep snow where fringe == 0.
  const packDataVar = uSnow.sample(vSnowUV).level(0).toVar('cpPackData')
  const powderGrainVar = Fn(() => {
    const metre = vSnowUV.sub(uSnowTexel.mul(0.5)).mul(uSnowSize).div(vec2(1.0).sub(uSnowTexel))
    const scatter = metre.add(vec2(crystalNoise(metre.mul(0.074)), crystalNoise(vec2(metre.y, metre.x).mul(0.053).add(18.0))).mul(3.0))
    const flake = crystalNoise(scatter.mul(0.56))
    const rotScat = vec2(scatter.x.mul(0.81).sub(scatter.y.mul(0.59)), scatter.x.mul(0.59).add(scatter.y.mul(0.81)))
    const crumbs = crystalNoise(rotScat.mul(0.22))
    const grit = crystalNoise(metre.mul(1.36))
    const crust = crumbs.mul(0.44).add(flake.mul(0.34)).add(grit.mul(0.22))
    return vec4(flake, crumbs, grit, crust)
  })().toVar('cpGrain')

  const powderSlopeVar = vec2(0.0).toVar('cpFlakeSlope')
  const powderStateVar = Fn(() => {
    const metre = vSnowUV.sub(uSnowTexel.mul(0.5)).mul(uSnowSize).div(vec2(1.0).sub(uSnowTexel))
    const crumbs = powderGrainVar.y
    const grit = powderGrainVar.z
    const crust = powderGrainVar.w
    const thickness = packDataVar.r.mul(depthScale)
    const pressed = max(packDataVar.g, packDataVar.b)
    const retained = thickness.add(pressed.mul(2.25))
    const footprint = max(length(dFdx(metre)), length(dFdy(metre)))
    const feather = clamp(fwidth(retained).mul(0.52).add(footprint.mul(0.085)), 0.10, 0.52)
    const fringe = float(1.0).sub(smoothstep(1.85, 3.3, retained)).mul(float(1.0).sub(smoothstep(0.06, 0.48, pressed)))
    const shell = max(float(0.09), float(0.61).add(crust.sub(0.5).mul(1.92)).add(grit.sub(0.5).mul(0.22)))
    const freshBase = smoothstep(0.12, 2.95, retained.sub(shell).add(crumbs.mul(0.32)))

    const coverage = float(1.0).toVar()
    const fresh = freshBase.toVar()
    powderSlopeVar.assign(vec2(0.0))
    If(fringe.greaterThan(0.001), () => {
      const gravel = shoreGritTsl(noiseTex, metre, footprint)
      const dust = smoothstep(0.0, 0.46, uSettled)
      const grainFade = float(1.0).sub(smoothstep(0.8, 2.6, footprint))
      const catchment = gravel.y.add(crust.sub(0.5).mul(0.29).mul(grainFade))
      const level = retained.add(catchment.sub(0.5).mul(3.65).mul(dust)).sub(gravel.x.mul(0.66))
      const rim = smoothstep(float(0.08).sub(feather), float(1.34).add(feather), level)
      const crumbsLeft = smoothstep(float(0.49).sub(feather.mul(0.17)), float(0.79).add(feather.mul(0.17)), catchment)
      const remnants = float(0.028).add(crumbsLeft.mul(0.51)).mul(dust).mul(float(1.0).sub(gravel.x.mul(0.81)))
      const chalk = smoothstep(0.25, 1.85, level.add(crumbsLeft.mul(0.32)))
      coverage.assign(mix(float(1.0), max(rim, remnants), fringe))
      fresh.assign(mix(freshBase, float(0.08).add(chalk.mul(0.69)), fringe))
      powderSlopeVar.assign(gravel.zw.mul(fringe.mul(0.86)))
    })
    return vec4(thickness, fringe, coverage, fresh)
  })().toVar('cpState')

  chainEnvMask(material, Fn(() => powderStateVar.z.greaterThanEqual(0.003))())

  material.colorNode = Fn((_, builder) => {
    if (builder.material?.isShadowPassMaterial) return vec4(1.0)
    const packData = packDataVar
    const grit = powderGrainVar.z
    const crust = powderGrainVar.w
    const thickness = powderStateVar.x
    const fringe = powderStateVar.y
    const fresh = powderStateVar.w
    const leftH = snowAt(vec2(-1.0, 0.0)), rightH = snowAt(vec2(1.0, 0.0))
    const nearH = snowAt(vec2(0.0, -1.0)), farH = snowAt(vec2(0.0, 1.0))
    const hollow = clamp(leftH.add(rightH).add(nearH).add(farH).sub(thickness.mul(4.0)).mul(0.093), 0.0, 1.0)

    let ice = mix(vec3(0.39, 0.45, 0.50), vec3(0.76, 0.81, 0.84), crust)
    ice = ice.mul(mix(vec3(1.0), vec3(0.81, 0.84, 0.86), fringe.mul(fresh.oneMinus())))
    const white = vec3(0.925, 0.949, 0.97).mul(float(0.92).add(crust.mul(0.16)).add(grit.sub(0.5).mul(0.052)))
    let rgb = safeEnvMaterialColor().rgb.mul(mix(ice, white, fresh))
    rgb = rgb.mul(mix(vec3(1.0), vec3(0.69, 0.79, 0.91), hollow.mul(packData.g.oneMinus())))
    rgb = rgb.mul(mix(vec3(1.0), vec3(0.67, 0.76, 0.86), packData.b.mul(0.91)))
    rgb = rgb.add(vec3(0.05, 0.053, 0.056).mul(packData.a))
    rgb = rgb.add(vec3(0.063, 0.071, 0.08).mul(smoothstep(0.86, 0.975, grit)).mul(fresh))
    return vec4(rgb, 1.0)
  })()

  material.normalNode = Fn(() => {
    const packData = packDataVar
    const flake = powderGrainVar.x
    const crumbs = powderGrainVar.y
    const fresh = powderStateVar.w
    const flakeSlope = powderSlopeVar.add(powderStateVar.z.mul(0.0))
    const leftH = snowAt(vec2(-1.0, 0.0)), rightH = snowAt(vec2(1.0, 0.0))
    const nearH = snowAt(vec2(0.0, -1.0)), farH = snowAt(vec2(0.0, 1.0))
    const grade = vec2(leftH.sub(rightH), nearH.sub(farH))
    const edge = smoothstep(1.3, 6.3, length(grade))
    const grainSlope = vec2(flake.sub(0.5), crumbs.sub(0.5)).mul(float(0.118).add(edge.mul(0.13)).add(fresh.oneMinus().mul(0.06)))
    const slopeXZ = grade.mul(float(0.078).add(edge.mul(0.05))).mul(float(1.0).sub(packData.g.mul(0.58))).add(grainSlope).add(flakeSlope)
    return normalize(transformNormalByViewMatrix(vec3(slopeXZ.x, 1.0, slopeXZ.y), cameraViewMatrix))
  })()

  material.roughnessNode = Fn(() => mix(float(0.96), float(0.74), packDataVar.b))()

  material.outputNode = Fn(() => {
    return vec4(output.rgb, powderStateVar.z)
  })()

  return material
}
