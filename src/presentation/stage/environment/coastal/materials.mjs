import * as T from 'three'
import {MeshStandardNodeMaterial} from 'three/webgpu'
import {
  Fn,
  If,
  Loop,
  abs,
  attribute,
  cameraViewMatrix,
  clamp,
  cos,
  cross,
  dFdx,
  dFdy,
  dot,
  exp,
  float,
  floor,
  fract,
  length,
  max,
  min,
  mix,
  mod,
  normalWorld,
  normalWorldGeometry,
  normalize,
  output,
  positionGeometry,
  positionLocal,
  positionWorld,
  pow,
  select,
  sign,
  sin,
  smoothstep,
  step,
  texture,
  textureSize,
  transformNormalByInverseViewMatrix,
  transformNormalByViewMatrix,
  uniform,
  varying,
  vec2,
  vec3,
  vec4,
  vertexColor,
} from 'three/tsl'
import {W, H, coastalTerrain, coastalToWorld, mapLayout} from '../../../../domain/shared.ts'
import landURL from '../../../../../assets/environment/coastal/02/land-source.png'
import apronURL from '../../../../../assets/environment/coastal/02/apron-source.jpg'
import {oceanWaveHeightTsl} from '../water-surface.mjs'
import {shoreGritTsl} from './powder.mjs'
import {createWaterFilmTsl, filmUniforms} from '../wet-film.mjs'
import {groundSnow} from '../terrain/snowpack.ts'
import {createWetSurfaceSamplingTsl, stormHashNoiseTsl} from '../wet-surface-tsl.mjs'
import {createWindTsl} from '../weather/wind-shader.mjs'
import {applyStormDriftVertex, createDriftHeightTsl, evalStormSnowReliefTsl} from '../storm/snowdrift.mjs'
import {industrialRiverSurface} from '../storm/river-surface.mjs'
import {
  STAGE_LIGHT_UNIFORMS,
  asTextureNode,
  asUniformNode,
  captureEnvShadowMask,
  envHash21Tsl,
  envNoise21Tsl,
  extractCombatPointLight,
  linearFromDisplay,
  mutableEnvTexture,
  safeEnvMaterialColor,
  safeEnvMaterialNormal,
  setEnvMeta,
} from '../tsl-material.mjs'

const smooth = (a, b, x) => {const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t)}

function layoutTexture() {
  const columns = 641, rows = 417, data = new Uint8Array(columns * rows * 4), map = mapLayout('coastal')
  const sites = coastalTerrain.bases.map(p => coastalToWorld(p.x, p.y))
  const pit = coastalToWorld(coastalTerrain.boss.x, coastalTerrain.boss.y)
  const lanes = []
  for (const signX of [1, -1]) {
    const x = v => signX === 1 ? v : 1000 - v
    for (const [a, b] of [
      [[170, 225], [300, 280]], [[170, 575], [300, 520]], [[300, 280], [380, 425]], [[300, 520], [380, 475]],
      [[300, 280], [325, 160]], [[325, 160], [500, 230]], [[300, 520], [360, 660]], [[170, 225], [170, 575]],
    ]) lanes.push([coastalToWorld(x(a[0]), a[1]), coastalToWorld(x(b[0]), b[1])])
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < columns; i++) {
    const x = i / (columns - 1) * W, z = j / (rows - 1) * H
    let hard = 0, dust = 0, mineral = 0, lane = 0
    for (const p of [...sites, ...map.bays]) hard = Math.max(hard, 1 - smooth(90, 155, Math.hypot(x - p.x, (z - p.y) * 1.1)))
    for (const p of map.rocks) dust = Math.max(dust, (1 - smooth(p.r, p.r * 1.8, Math.hypot(x - p.x, z - p.y))) * 0.75)
    const d = Math.hypot((x - pit.x) * 0.78, (z - pit.y) * 1.1)
    dust = Math.max(dust, (1 - smooth(140, 260, d)) * smooth(100, 190, d) * 0.8)
    for (const [a, b] of lanes) {
      const vx = b.x - a.x, vz = b.y - a.y
      const t = Math.max(0, Math.min(1, ((x - a.x) * vx + (z - a.y) * vz) / (vx * vx + vz * vz)))
      lane = Math.max(lane, 1 - smooth(18, 51, Math.hypot(x - a.x - vx * t, z - a.y - vz * t)))
    }
    for (const p of map.ores) mineral = Math.max(mineral, 1 - smooth(28, 78, Math.hypot(x - p.x, z - p.y)))
    const k = (j * columns + i) * 4
    data[k] = Math.round(hard * 255)
    data[k + 1] = Math.round(dust * 255)
    data[k + 2] = Math.round(mineral * 255)
    data[k + 3] = Math.round(lane * 255)
  }
  const tex = new T.DataTexture(data, columns, rows, T.RGBAFormat)
  tex.minFilter = tex.magFilter = T.LinearFilter
  tex.needsUpdate = true
  return tex
}

function noiseTexture() {
  const data = new Uint8Array(256 * 256)
  let seed = 0x891338
  for (let i = 0; i < data.length; i++) {
    seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5
    data[i] = seed & 255
  }
  const tex = new T.DataTexture(data, 256, 256, T.RedFormat)
  tex.minFilter = tex.magFilter = T.LinearFilter
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.colorSpace = T.NoColorSpace
  tex.needsUpdate = true
  return tex
}

const BASE_ANCHORS = coastalTerrain.bases.map(p => {
  const q = coastalToWorld(p.x, p.y)
  return {x: q.x, y: q.y, side: p.team ? -1 : 1}
})
const LAMP_POSITIONS = mapLayout('coastal').rocks.slice(0, 4).map(p => ({x: p.x, y: p.y}))

export const sunChartSampling = ''
export const coastalSurfaceSampling = ''

const cBand = (d, a, b) => float(1.0).sub(smoothstep(a, b, abs(d)))
const cLobe = (ndh, r) => {
  const a = float(r * r)
  const d = float(1.0).add(a.sub(1.0).mul(pow(clamp(ndh, 0.0, 1.0), 2.0)))
  return a.mul(a).div(max(0.00001, d.mul(d)))
}

export function createCoastalSunTsl(cFB, timeNode) {
  return Fn(([world]) => {
    const total = float(0.0).toVar()
    const weight = float(0.0).toVar()
    for (const a of BASE_ANCHORS) {
      const origin = vec2(a.x, a.y)
      const delta = world.sub(origin)
      const p = vec2(delta.x.mul(a.side), delta.y).add(vec2(333.0, 25.0))
      const warp = p.mul(vec2(0.008, 0.014)).add(vec2(-0.17, 0.093).mul(timeNode))
      const cloud = cFB(warp.add(vec2(cFB(warp.mul(1.6)).mul(0.29), 0.34)))
      const lane = p.x.mul(0.79).sub(p.y.mul(0.68)).sub(571.0).add(cloud.sub(0.5).mul(139.0))
      const w = exp(dot(delta, delta).negate().div(220000.0))
      total.addAssign(float(0.19).add(cBand(lane, 54.0, 162.0).mul(0.81)).mul(w))
      weight.addAssign(w)
    }
    return total.div(max(0.00001, weight))
  })
}

export function createStormSunTsl(cN, cFB, timeNode) {
  return Fn(([world]) => {
    const q = world.mul(vec2(0.00113, 0.00184)).add(vec2(-0.0021, 0.0012).mul(timeNode))
    const cloud = cFB(q.add(vec2(cN(q.mul(2.4)).mul(0.31), 0.25)))
    const wisp = cN(world.mul(vec2(0.008, 0.014)).add(vec2(-0.17, 0.093).mul(timeNode)))
    const d = cloud.add(wisp.sub(0.5).mul(0.09)).add(sin(dot(world, vec2(0.0044, -0.0037)).add(timeNode.mul(0.13))).mul(0.075))
    return float(0.19).add(smoothstep(0.435, 0.656, d).mul(0.81))
  })
}

const stormBladesTsl = Fn(([p, pixel]) => {
  const q = p.div(8.0)
  const tile = floor(q)
  const local = fract(q)
  const leaf = float(0.0).toVar()
  const ridge = float(0.0).toVar()
  Loop({start: -1, end: 2, name: 'j'}, ({j}) => {
    Loop({start: -1, end: 2, name: 'i'}, ({i}) => {
      const dv = vec2(float(i), float(j))
      const id = tile.add(dv)
      const r = fract(vec3(id.x, id.y, id.x).mul(vec3(0.1031, 0.1030, 0.0973))).toVar()
      r.addAssign(dot(r, vec3(r.y, r.x, r.z).add(33.33)))
      r.assign(fract(vec3(r.x, r.x, r.y).add(vec3(r.y, r.x, r.x)).mul(vec3(r.z, r.y, r.x))))
      const d = local.sub(dv).sub(r.xy).mul(8.0)
      const a = r.z.mul(6.2831853)
      const axis = vec2(cos(a), sin(a))
      const s = dot(axis, d).div(float(3.6).add(r.y.mul(4.4)))
      const v = abs(dot(d, vec2(axis.y.negate(), axis.x)).add(r.x.sub(0.5).mul(0.85).mul(float(1.0).sub(s.mul(s)))))
      const w = float(0.65).add(r.x.mul(1.15)).mul(max(0.0, float(1.0).sub(abs(s).mul(abs(s)))))
      const coverage = float(1.0).sub(smoothstep(w.sub(pixel), w.add(pixel), v)).mul(float(1.0).sub(smoothstep(0.88, 1.0, abs(s))))
      leaf.assign(max(leaf, coverage.mul(float(0.4).add(r.y.mul(0.6)))))
      ridge.assign(max(ridge, coverage.mul(float(1.0).sub(smoothstep(0.05, pixel.add(0.37), v)))))
    })
  })
  return vec2(leaf, ridge)
})

/**
 * Unified TSL builder for Coastal, Storm, Theme, and Atlas surveyed ground/rock surfaces.
 * Retains 03.3 mineral bed, wet film, puddles, basalt strata, late-afternoon light,
 * dynamic combat point lights, real-time shadows, storm blades/drift/tracks, and
 * pluggable pre-snow substrate hooks without string splicing or onBeforeCompile.
 */
export function buildCoastalSurfaceMaterial(uniforms, {
  rock = false,
  coastalSnowBed = false,
  stormMode = false,
  vertexColors = false,
  stormDrift = false,
  sourceSurvey = false,
  atlasSurveyed = false,
  atlasGround = false,
  atlasSourceEnabled = null,
  mineral = false,
  substrateHook = null,
} = {}) {
  const material = new MeshStandardNodeMaterial({
    color: 0xffffff,
    roughness: rock ? 0.75 : 0.83,
    metalness: 0.08,
    vertexColors: false, // Baked explicitly when vertexColors=true
  })

  const uNoiseMap = asTextureNode(uniforms.noiseMap)
  const uLandMap = asTextureNode(uniforms.landMap)
  const uApronMap = asTextureNode(uniforms.apronMap)
  const uCoastalLayout = asTextureNode(uniforms.coastalLayout)
  const uBayDepth = uniforms.bayDepth ? asTextureNode(uniforms.bayDepth) : null
  const uStormField = stormMode ? asTextureNode(uniforms.stormField) : null
  const uMapSize = asUniformNode(uniforms.coastalMapSize)
  const uTime = asUniformNode(uniforms.terrainTime)
  const uWet = asUniformNode(uniforms.terrainWet)
  const uCoastalSnow = asUniformNode(uniforms.coastalSnow)
  const uStandingWater = asUniformNode(uniforms.standingWater)
  const uStormPerennial = stormMode ? asUniformNode(uniforms.stormPerennial) : null

  const wetU = {
    noiseMap: uNoiseMap,
    apronMap: uApronMap,
    coastalLayout: uCoastalLayout,
    bayDepth: uBayDepth,
    stormField: uStormField,
    coastalMapSize: uMapSize,
    terrainTime: uTime,
    terrainWet: uWet,
    coastalSnow: uCoastalSnow,
    filmDrift: asUniformNode(uniforms.filmDrift),
    standingWater: uStandingWater,
    industrialStrength: mineral ? uniforms.industrialStrength : null,
  }

  const {cN, cFB, cFB2, rainCover, mineralCover, waterSlope} = createWetSurfaceSamplingTsl(wetU, {storm: stormMode})
  const {rainSky} = createWaterFilmTsl(wetU, cN)
  const coastalSun = stormMode ? createStormSunTsl(cN, cFB2, uTime) : createCoastalSunTsl(cFB2, uTime)
  const driftCtx = stormMode ? createDriftHeightTsl(uniforms) : null

  if (stormDrift && driftCtx) {
    applyStormDriftVertex(material, uniforms, driftCtx.driftHeight)
  }

  const legacyXZ = worldXZ => vec2(worldXZ.x, worldXZ.y.sub(uMapSize.y.mul(0.5)))
  const stormFieldAt = p => uStormField.sample(clamp(p, vec2(0.0), uMapSize).add(8.0).div(uMapSize.add(16.0))).level(0)

  const coastalSiteChart = stormMode
    ? Fn(([p]) => {
      const uv = p.div(uMapSize)
      const warp = vec2(cN(p.mul(0.0023).add(8.0)), cN(p.mul(0.0032).sub(9.0))).sub(0.5)
      return vec2(1152.0, 842.0).mul(uv.sub(vec2(0.0, 0.5)).add(warp.mul(0.032)))
    })
    : Fn(([worldXZ]) => {
      const chart = legacyXZ(worldXZ).toVar()
      const best = float(1e8).toVar()
      for (const a of BASE_ANCHORS) {
        const d = length(worldXZ.sub(vec2(a.x, a.y)))
        If(d.lessThan(best), () => {
          best.assign(d)
          chart.assign(vec2(worldXZ.x.sub(a.x).mul(a.side), worldXZ.y.sub(a.y)).add(vec2(333.0, 25.0)))
        })
      }
      return chart
    })

  const coastalApron = stormMode
    ? Fn(([p]) => {
      const field = stormFieldAt(p)
      const grain = cN(p.mul(0.048).add(vec2(37.2, 18.9)))
      return vec3(float(0.502).add(grain.sub(0.5).mul(0.022)).sub(field.a.mul(0.01)), 0.0, field.a.mul(0.78))
    })
    : Fn(([worldXZ]) => {
      const chart = legacyXZ(worldXZ).toVar()
      const best = float(1e8).toVar()
      const gate = float(0.0).toVar()
      for (const a of BASE_ANCHORS) {
        const d = length(worldXZ.sub(vec2(a.x, a.y)))
        If(d.lessThan(best), () => {
          best.assign(d)
          chart.assign(vec2(worldXZ.x.sub(a.x).mul(a.side), worldXZ.y.sub(a.y)).add(vec2(333.0, 25.0)))
          gate.assign(float(1.0).sub(smoothstep(260.0, 465.0, d)))
        })
      }
      const atlas = uApronMap.sample(clamp(vec2(chart.x.div(1152.0), float(0.5).add(chart.y.div(576.0))), vec2(0.0), vec2(1.0))).level(0).rgb
      const site = uCoastalLayout.sample(clamp(worldXZ.div(uMapSize), vec2(0.0), vec2(1.0))).level(0)
      const siteAlpha = coastalSnowBed ? site.a.mul(float(1.0).sub(smoothstep(0.0, 0.46, uCoastalSnow))) : site.a
      return vec3(
        mix(0.502, atlas.r, gate),
        atlas.g.mul(gate),
        max(atlas.b.mul(gate), clamp(siteAlpha.mul(0.45).add(site.r.mul(0.24)), 0.0, 1.0)),
      )
    })

  // Surface normal perturbation (plus Storm micro-relief when stormMode is active).
  material.normalNode = Fn(() => {
    const wp = positionWorld
    const g = legacyXZ(wp.xz)
    const gritX = cN(g.mul(0.8)).sub(0.5)
    const gritZ = cN(g.mul(0.73).add(0.21)).sub(0.5)
    const perturb = cameraViewMatrix.mul(vec4(gritX, 0.0, gritZ, 0.0)).xyz
    const wetDamp = float(1.0).sub(uWet.mul(0.45))
    const nView = normalize(safeEnvMaterialNormal().add(perturb.mul(rock ? 0.30 : 0.15).mul(wetDamp))).toVar()

    if (stormMode) {
      const normalW = transformNormalByInverseViewMatrix(nView, cameraViewMatrix)
      const snowMute = select(uStormPerennial.greaterThan(0.5), float(0.86), smoothstep(0.04, 0.42, uCoastalSnow).mul(0.85))
      const reliefWeight = float(1.0).sub(snowMute)
      If(reliefWeight.greaterThan(0.02), () => {
        const shelfUv = wp.xz.add(vec2(0.38, -0.46).mul(wp.y))
        const grainHeight = cN(shelfUv.mul(0.152)).mul(0.76).add(cN(shelfUv.mul(0.47).add(18.0)).mul(0.26))
        const shell = abs(cN(shelfUv.mul(0.076).add(grainHeight.mul(0.34))).sub(0.49))
        const bump = grainHeight.sub(cBand(shell, 0.016, 0.068).mul(0.18))
        const ex = dFdx(wp)
        const ez = dFdy(wp)
        const tangent = cross(ez, normalW)
        const bitangent = cross(normalW, ex)
        const det = dot(ex, tangent)
        const slopeGrad = tangent.mul(dFdx(bump)).add(bitangent.mul(dFdy(bump)))
        const raised = normalW.sub(slopeGrad.mul(sign(det)).mul(reliefWeight.div(max(0.0001, abs(det)))))
        nView.assign(normalize(transformNormalByViewMatrix(raised, cameraViewMatrix)))
      })
    }
    return nView
  })()

  const shadowMask = captureEnvShadowMask(material)
  const vColNode = vertexColors ? vertexColor().rgb : null

  material.outputNode = Fn(() => {
    const baseOut = output
    const world = positionWorld
    const N = normalize(normalWorld)
    const geomN = normalize(normalWorldGeometry)
    // All battlefield rays are parallel in the orthographic camera.
    // Match the water pass so a pan cannot drag a highlight over the bed.
    const eye = transformNormalByInverseViewMatrix(vec3(0, 0, 1), cameraViewMatrix)
    const light = STAGE_LIGHT_UNIFORMS.sunDir
    const rockLit = shadowMask
    const field = stormMode ? stormFieldAt(world.xz) : null
    const altitude = stormMode ? field.b.mul(320.0).sub(64.0) : float(0.0)
    const pixel = stormMode ? max(length(dFdx(world.xz)), length(dFdy(world.xz))) : float(0.0)

    const p = legacyXZ(world.xz)
    const g = vec2(p.x.add(world.y.mul(0.51 * 0.55)), p.y.sub(world.y.mul(0.413 * 0.55)))
    const rainy = uWet
    const sky = clamp(N.y.mul(0.54).add(0.46), 0.0, 1.0)
    const nl = clamp(dot(N, light), 0.0, 1.0)
    const nv = clamp(dot(N, eye), 0.0, 1.0)
    const H = normalize(light.add(eye))
    const skyC = mix(vec3(0.79, 0.86, 0.95), vec3(0.67, 0.83, 1.0), rainy)
    const key = mix(vec3(1.03, 0.87, 0.67), vec3(0.91, 0.92, 0.93), rainy)

    const signs = stormMode
      ? vec3(
        float(0.502).add(cN(world.xz.mul(0.048).add(vec2(37.2, 18.9))).sub(0.5).mul(0.022)).sub(field.a.mul(0.01)),
        0.0,
        field.a.mul(0.78),
      )
      : coastalApron(world.xz)
    const road = signs.b
    const paint = signs.g
    const snowCond = stormMode
      ? uCoastalSnow.greaterThan(0.001).or(uStormPerennial.greaterThan(0.5))
      : uCoastalSnow.greaterThan(0.001)

    const v = float(0.0).toVar()
    const crustMix = float(0.0).toVar()
    const fine = float(0.0).toVar()
    const grit = float(0.0).toVar()
    const needWet = uStandingWater.greaterThan(0.012).or(rainy.greaterThan(0.001))
    if (atlasSurveyed) {
      If(needWet.or(snowCond), () => {
        v.assign(cFB2(p.mul(0.009).add(vec2(0.06, -0.04))))
        fine.assign(cN(g.mul(0.772)))
        grit.assign(cFB2(g.mul(0.157)))
      })
      const needCrust = atlasGround && atlasSourceEnabled
        ? needWet.or(atlasSourceEnabled.lessThanEqual(0.5))
        : (!atlasGround ? needWet : null)
      if (needCrust) {
        If(needCrust, () => {
          crustMix.assign(cFB2(p.mul(0.034)))
        })
      } else {
        crustMix.assign(cFB2(p.mul(0.034)))
      }
    } else {
      v.assign(cFB(p.mul(0.009).add(vec2(0.06, -0.04))))
      crustMix.assign(cFB(p.mul(0.034)))
      fine.assign(cN(g.mul(0.772)))
      grit.assign(cFB(g.mul(0.157)))
    }
    const pits = crustMix.mul(0.63).add(grit.mul(0.22)).add(v.mul(0.15))

    const coat = vec3(0.0).toVar()
    const evalCoat = () => {
      if (!stormMode && uBayDepth) {
        const hasPits = vec2(textureSize(uBayDepth)).x.greaterThan(1.0)
        If(hasPits, () => {
          const rain = uStandingWater
          const dry = float(1.0).sub(rain)
          const edge = float(0.07).add(dry.mul(0.28)).add(dry.mul(dry).mul(0.23)).add(float(1.0).sub(smoothstep(0.0, 0.44, rain)).mul(0.39))
          const pGrain = cN(world.xz.mul(0.065)).sub(0.5).mul(0.013)
          const pit = uBayDepth.sample(world.xz.add(1.0).div(uMapSize.add(2.0))).level(0).r
          const line = pit.sub(edge).add(pGrain)
          const margin = smoothstep(-0.106, -0.015, line).mul(float(1.0).sub(smoothstep(0.01, 0.12, line)))
          const fill = smoothstep(0.012, 0.31, rain)
          coat.assign(vec3(rainy.mul(float(0.24).add(smoothstep(0.33, 0.62, pits).mul(0.40))), 0.0, margin.mul(fill).mul(1.92)))
        }).Else(() => {
          coat.assign(rainCover(world.xz, pits, road))
        })
      } else {
        coat.assign(rainCover(world.xz, pits, road))
      }
    }
    if (mineralCover) {
      if(!rock)If(needWet,()=>{coat.assign(mineralCover(world.xz))})
    } else if (atlasSurveyed) {
      If(needWet, evalCoat)
    } else {
      evalCoat()
    }

    const film = coat.x
    const pool = mineralCover ? coat.y : coat.y.mul(smoothstep(0.78, 0.98, N.y))
    const slope = rock
      ? float(1.0)
      : mineralCover ? smoothstep(.66,.985,geomN.y).oneMinus()
      : stormMode
        ? max(float(1.0).sub(smoothstep(0.61, 0.93, N.y)), smoothstep(0.22, 0.83, field.g.add(crustMix.sub(0.5).mul(0.23))))
        : smoothstep(0.42, 8.9, abs(world.y))
    const sun = coastalSun(world.xz)
    const colour = vec3(0.0).toVar()

    const evalCoastalBase = () => {
      const sunbeam = stormMode
        ? float(0.39).add(sun.mul(0.53)).add(v.mul(0.20))
        : (() => {
          const slant = p.x.add(p.y.mul(0.51)).add(v.sub(0.52).mul(44.0))
          const diagonal = cBand(slant.sub(605.0), 37.0, 188.0).add(cBand(slant.sub(246.0), 21.0, 105.0).mul(0.53))
          return float(0.36).add(diagonal.mul(0.59)).add(v.mul(0.20))
        })()

      const siteChart = coastalSiteChart(world.xz)
      const grain = uLandMap.sample(clamp(vec2(siteChart.x.div(1152.0), float(0.5).add(siteChart.y.div(842.0))), vec2(0.0), vec2(1.0))).level(0).rgb
      const stone = smoothstep(0.28, 0.72, crustMix.mul(0.68).add(v.mul(0.32)))
      const sandy = smoothstep(0.42, 0.67, v.mul(0.6).add(crustMix.mul(0.4)))

      let bed = mix(vec3(0.238, 0.248, 0.256), vec3(0.348, 0.311, 0.267), sandy).mul(mix(0.79, 1.14, stone))
      bed = mix(bed, vec3(0.349, 0.353, 0.361).mul(float(0.88).add(crustMix.mul(0.22))), road.mul(0.78))
      bed = bed.mul(float(0.69).add(min(0.41, dot(grain, vec3(0.234, 0.658, 0.108)).mul(1.16))).add(grit.mul(0.20)).add(fine.sub(0.5).mul(0.12)))
      bed = bed.mul(float(0.74).add(signs.r.sub(0.302).mul(1.26)))
      bed = mix(bed, vec3(0.81, 0.61, 0.285), paint.mul(float(0.51).add(grit.mul(0.29))))
      const crack = abs(cFB(p.mul(0.026).add(grit.mul(0.51))).sub(0.485))
      bed = bed.mul(float(1.0).sub(cBand(crack, 0.001, 0.012).mul(0.13).mul(float(1.0).sub(road.mul(0.72)))))
      bed = bed.mul(float(1.0).sub(rainy.mul(0.12)).sub(film.mul(0.086)))

      const asphalt = bed.mul(skyC.mul(0.643).add(key.mul(nl.mul(0.78).mul(rockLit).mul(sunbeam)))).mul(float(0.641).add(rockLit.mul(0.352))).toVar()
      asphalt.mulAssign(float(1.0).sub(coat.z.mul(0.16)))
      If(max(max(film, pool), rainy).greaterThan(0.001), () => {
        const dome = cBand(siteChart.x.sub(siteChart.y.mul(0.56)).add(crustMix.sub(0.46).mul(55.0)).sub(574.0), 12.0, 192.0)
        const glow = cBand(siteChart.x.add(siteChart.y.mul(0.18)).sub(941.0), 23.0, 137.0)
        const scatter = cFB(vec2(0.074, 0.37).mul(p).add(vec2(-0.042, 0.10).mul(uTime)))
        const reflection = mix(vec3(0.12, 0.18, 0.241), vec3(0.42, 0.53, 0.59), dome.mul(0.86))
          .add(vec3(0.47, 0.17, 0.036).mul(glow).mul(float(0.36).add(stone.mul(0.7))))
          .add(vec3(0.15, 0.24, 0.28).mul(cBand(p.x.sub(p.y.mul(0.31)).sub(161.0), 11.0, 56.0)))
        const bright = clamp(float(0.79).add(scatter.mul(0.43)).add(fine.sub(0.5).mul(0.15)), 0.42, 1.26)
        asphalt.assign(mix(asphalt, reflection.mul(bright), pool.mul(0.18).add(film.mul(0.105)).mul(float(0.38).add(rockLit.mul(0.62)))))
        if (!rock) {
          If(max(film, pool).greaterThan(0.001), () => {
            const toEye = transformNormalByInverseViewMatrix(vec3(0.0, 0.0, 1.0), cameraViewMatrix)
            const water = vec2(film.mul(float(0.72).add(stone.mul(0.28))), pool)
            const returnLight = rainSky(world.xz, N, toEye, light, rockLit, water)
            asphalt.addAssign(returnLight.mul(float(0.83).add(road.mul(0.19)).add(stone.mul(0.09))))
          })
        }
        asphalt.addAssign(vec3(0.127, 0.19, 0.24).mul(rainy).mul(clamp(scatter.sub(0.49).mul(3.8), 0.0, 1.0)).mul(film).mul(float(0.34).add(dome)).mul(rockLit))
      })
      asphalt.addAssign(vec3(0.078, 0.091, 0.094).mul(sunbeam).mul(rockLit).mul(smoothstep(0.74, 0.94, fine)).mul(crustMix))
      if (!stormMode) {
        let beam = float(0.0)
        for (const lp of LAMP_POSITIONS) {
          const D = world.xz.sub(vec2(lp.x, lp.y))
          beam = beam.add(exp(dot(D, D).mul(-0.00028)))
        }
        asphalt.addAssign(vec3(0.354, 0.197, 0.059).mul(beam).mul(float(0.58).add(film.mul(0.76))).mul(float(0.5).add(crustMix)))
      }

      // 03.3 basalt faces (skipped on flat soil pixels where slope <= 0.001)
      colour.assign(asphalt)
      If(slope.greaterThan(0.001), () => {
        const fault = abs(cFB(g.mul(vec2(0.034, 0.043))).sub(0.524))
        const strata = float(0.5).add(sin(world.y.mul(0.25).add(cFB(p.mul(0.045)).mul(4.0))).mul(0.5))
        const rockCol = vec3(0.086, 0.106, 0.14).mul(float(0.22).add(grit.mul(0.87)).add(fine.mul(0.55))).mul(float(0.40).add(sky.mul(0.54)).add(nl.mul(0.89).mul(rockLit))).toVar()
        rockCol.addAssign(vec3(0.105, 0.14, 0.176).mul(cLobe(dot(N, H), 0.33)).mul(float(0.21).add(rainy.mul(0.59))).mul(rockLit))
        If(rainy.greaterThan(0.001), () => {
          const ridgeLight = pow(clamp(dot(N, H), 0.0, 1.0), 44.0)
          rockCol.addAssign(vec3(0.13, 0.185, 0.23).mul(rainy).mul(rockLit).mul(ridgeLight).mul(float(0.46).add(grit.mul(0.82))))
        })
        rockCol.addAssign(vec3(0.039, 0.068, 0.096).mul(pow(float(1.0).sub(nv), 2.0)).mul(sky))
        rockCol.addAssign(vec3(0.08, 0.59, 0.81).mul(smoothstep(11.0, 71.0, world.y.negate())).mul(float(0.045).add(crustMix.mul(0.18))))
        rockCol.mulAssign(float(0.84).add(strata.mul(0.22)))
        rockCol.mulAssign(float(1.0).sub(cBand(fault, 0.001, 0.017).mul(0.18)))

        if (stormMode) {
          const face = vec2(world.x.mul(0.78).add(world.z.mul(0.46)), world.y)
          const belt = face.y.add(face.x.mul(0.084)).add(cN(world.xz.mul(0.012)).mul(13.0)).add(grit.mul(1.7))
          const cleavage = abs(fract(belt.mul(0.034).add(cFB(face.mul(vec2(0.015, 0.038))).mul(0.32))).sub(0.5))
          const seam = cBand(cleavage, 0.008, 0.074).mul(smoothstep(0.29, 0.61, crustMix))
          const shelf = smoothstep(0.66, 0.98, N.y)
          const rust = smoothstep(0.51, 0.77, cFB(g.mul(0.018)).add(strata.mul(0.14)))
          rockCol.mulAssign(float(1.0).sub(seam.mul(0.38)))
          rockCol.addAssign(vec3(0.112, 0.06, 0.018).mul(rust).mul(float(0.17).add(seam.mul(0.83))).mul(sky.add(nl.mul(0.6))))
          rockCol.addAssign(vec3(0.051, 0.076, 0.025).mul(shelf).mul(smoothstep(0.47, 0.75, grit)).mul(field.r))
          const watered = float(1.0).sub(smoothstep(-36.0, -26.0, world.y.add(crustMix.mul(2.0))))
          rockCol.assign(mix(rockCol, rockCol.mul(vec3(0.53, 0.70, 0.77)).add(vec3(0.009, 0.039, 0.042).mul(grit)), watered))
          if (rock) {
            const nearAlt = abs(world.y.sub(altitude))
            If(nearAlt.lessThan(3.2).and(field.g.lessThan(0.5)), () => {
              rockCol.assign(mix(rockCol.mul(0.93), asphalt.mul(0.83), 0.51))
              rockCol.addAssign(vec3(0.089, 0.106, 0.117).mul(sky).mul(rockLit).mul(float(1.0).sub(smoothstep(1.37, 3.14, nearAlt))))
            })
          }
        } else if (rock) {
          If(world.y.greaterThan(-0.8).and(world.y.lessThan(3.2)), () => {
            rockCol.assign(mix(rockCol.mul(0.93), asphalt.mul(0.83), 0.51))
            rockCol.addAssign(vec3(0.089, 0.106, 0.117).mul(sky).mul(rockLit).mul(float(1.0).sub(smoothstep(1.37, 3.14, world.y))))
          })
        }
        colour.assign(mix(asphalt, rockCol, slope))
      })

      // 03.3 look1 afternoon light & moss staining
      const clearWeather = float(1.0).sub(rainy).mul(float(1.0).sub(uCoastalSnow))
      If(clearWeather.greaterThan(0.001), () => {
        const gust = cFB(p.mul(vec2(0.021, 0.179)).add(vec2(-0.71, 0.13).mul(uTime)))
        const moss = mix(vec3(0.165, 0.17, 0.103), vec3(0.477, 0.452, 0.231), smoothstep(0.295, 0.724, cFB(p.mul(0.043)).add(gust.sub(0.49).mul(0.19))))
        const cover = smoothstep(0.46, 0.7, cFB(p.mul(0.033)).mul(0.77).add(gust.mul(0.23)))
        const mossWeight = stormMode ? cover.mul(0.61).mul(float(1.0).sub(slope)) : cover.mul(0.61)
        let afternoon = mix(colour, moss.mul(float(0.6).add(rockLit.mul(0.38))).mul(float(0.5).add(sky)), mossWeight)
        afternoon = afternoon.mul(mix(vec3(0.657, 0.81, 1.024), vec3(1.32, 1.122, 0.86), sun.mul(float(0.37).add(rockLit.mul(0.63)))))
        afternoon = afternoon.add(vec3(1.0, 0.792, 0.444).mul(0.21).mul(nl).mul(rockLit).mul(sun))
        colour.assign(mix(colour, afternoon, clearWeather.mul(float(1.0).sub(pool.mul(rock ? 0.0 : 0.72)))))
      })

      // Storm procedural ground blades
      if (stormMode && !rock) {
        const root = field.r.mul(float(1.0).sub(field.g)).mul(float(1.0).sub(field.a))
        If(root.greaterThanEqual(0.008), () => {
          const q = world.xz
          const patchiness = cFB(q.mul(0.062))
          const tuft = cN(q.mul(0.183))
          const tone = clamp(patchiness.mul(0.50).add(crustMix.mul(0.27)).add(tuft.mul(0.23)), 0.0, 1.0)
          const edge = root.add(tone.sub(0.5).mul(0.64)).add(grit.sub(0.5).mul(0.39))
          If(edge.greaterThanEqual(0.05), () => {
            const leaf = vec2(0.34, 0.065).toVar()
            If(pixel.lessThan(2.25), () => {
              leaf.assign(mix(stormBladesTsl(q, clamp(pixel.mul(0.43), 0.10, 0.85)), leaf, smoothstep(0.95, 2.25, pixel)))
            })
            const bladeCover = smoothstep(0.19, 0.61, edge.add(leaf.x.sub(0.32).mul(0.29))).mul(smoothstep(0.45, 0.84, N.y))
            let shade = mix(vec3(0.091, 0.148, 0.079), vec3(0.26, 0.342, 0.154), tone)
            shade = shade.mul(float(0.62).add(leaf.x.mul(0.53)).add(leaf.y.mul(0.13)).add(grit.mul(0.32)))
            shade = mix(shade, shade.mul(vec3(1.29, 0.95, 0.74)), float(1.0).sub(smoothstep(0.21, 0.54, root)).mul(0.56))
            shade = shade.mul(float(0.62).add(rockLit.mul(0.32)).add(nl.mul(0.29).mul(rockLit)))
            shade = shade.mul(mix(mix(vec3(0.77, 0.87, 1.0), vec3(1.17, 1.08, 0.81), sun), vec3(0.85, 0.93, 0.95), rainy))
            shade = shade.add(vec3(0.05, 0.08, 0.104).mul(rainy).mul(leaf.y).mul(rockLit))
            colour.assign(mix(colour, shade, bladeCover))
          })
        })
      }
    }

    // The atlas hook owns its reflected sky. Keep it separate from the
    // display-space pigment, so blending the soil cannot erase the reflection.
    const atlasSpecular = atlasSurveyed ? vec3(0).toVar() : null
    if (!atlasSurveyed && !mineralCover) evalCoastalBase()

    // Pluggable pre-snow substrate hook (ThemeMaterials / AtlasMaterials)
    const atlasPowderVar = float(0.0).toVar()
    const diffuseBed = atlasSurveyed ? float(0).toVar() : float(1)
    let reflectionWeight
    if (substrateHook) {
      const ripples=vec2(0).toVar()
      if(mineralCover&&!rock)If(needWet,()=>{ripples.assign(waterSlope(world.xz))})
      reflectionWeight=substrateHook({
        world, N, geomN, light, eye, H, sky, nl, rockLit, sun, rainy, film, pool, road, slope,
        field, colour, wetNoise: cN, terrainTime: uTime, atlasPowderVar, diffuseBed, poolEdge:coat.z,stormFieldAt,
        waterSlope:ripples, rainSky, atlasSpecular, crustMix, grit,
      })
    }

    // Atlas, industrial and coastal substrates each supply their own sky
    // fill. Shape the diffuse term here, before snow, reflected light and
    // combat lights are added. The wet-film channel remains independent.
    const lee = smoothstep(.06, .72, nl.mul(rockLit)).oneMinus()
    const dryBed = clamp(max(film, pool).mul(1.3).add(atlasPowderVar), 0, 1).oneMinus()
    const shade = lee.mul(dryBed).mul(STAGE_LIGHT_UNIFORMS.daylight)
    colour.mulAssign(vec3(1).sub(vec3(.13,.105,.072).mul(shade)))

    // Snow composition
    If(snowCond, () => {
      const flurry = cFB2(p.mul(vec2(0.016, 0.047)).add(vec2(0.52, 0.13).mul(cN(p.mul(0.024)))))
      const drift = cFB2(vec2(0.0048, 0.013).mul(p).add(flurry.mul(0.28)))
      const rim = cFB2(p.mul(0.085))
      const dusting = smoothstep(0.27, 0.65, drift.mul(0.38).add(flurry.mul(0.36)).add(v.mul(0.26)))
      const amount = smoothstep(0.27, 0.875, N.y.add(flurry.mul(0.54).add(drift.mul(0.19)).add(rim.mul(0.19)).sub(0.52).mul(0.54)))
        .mul(0.87)
        .mul(float(1.0).sub(smoothstep(3.0, 32.0, world.y.negate()).mul(0.76)))
      const crystal = mix(vec3(0.308, 0.451, 0.661), vec3(0.904, 0.963, 1.0), sky.mul(float(0.29).add(rockLit.mul(0.71))).mul(float(0.69).add(nl.mul(0.31))))
        .mul(float(0.733).add(dusting.mul(0.219)).add(cFB2(p.mul(vec2(0.022, 0.103))).sub(0.52).mul(0.126)).add(cN(p.mul(0.64)).sub(0.48).mul(0.091)))

      if (stormMode && driftCtx) {
        colour.assign(evalStormSnowReliefTsl({
          uniforms,
          driftHeight: driftCtx.driftHeight,
          world,
          geomN,
          light,
          rockLit,
          altitude,
          pixel,
          grit,
          fine,
          amount,
          crystalIn: crystal,
          colourIn: colour,
          fixedSnow: sourceSurvey ? atlasPowderVar : float(0.0),
        }))
      } else if (coastalSnowBed) {
        const rime = float(rock ? 1.0 : 0.0).mul(smoothstep(0.36, 0.85, N.y)).mul(smoothstep(0.31, 0.69, rim.mul(0.58).add(grit.mul(0.42))))
        const substrate = colour.mul(vec3(0.85, 0.91, 0.96)).add(vec3(0.029, 0.048, 0.066)).toVar()
        if (!rock) {
          const footprint = max(length(dFdx(world.xz)), length(dFdy(world.xz)))
          const gravel = shoreGritTsl(uNoiseMap, world.xz, footprint)
          const facet = clamp(dot(gravel.zw, light.xz).mul(-3.4), -0.36, 0.42)
          const slate = smoothstep(0.26, 0.74, crustMix.mul(0.57).add(grit.mul(0.43)))
          const rockTint = mix(vec3(1.09, 0.98, 0.88), vec3(0.86, 0.98, 1.09), slate)
          substrate.mulAssign(rockTint.mul(float(0.91).add(gravel.x.mul(0.21)).add(grit.sub(0.5).mul(0.45))))
          substrate.addAssign(vec3(0.11, 0.13, 0.15).mul(gravel.x).mul(float(0.3).add(rockLit.mul(float(0.47).add(facet)))))
          substrate.mulAssign(float(1.0).add(facet.mul(rockLit).mul(float(0.35).add(gravel.x.mul(0.65)))))
        }
        colour.assign(mix(colour, mix(substrate, crystal, amount.mul(rime).mul(0.46)), uCoastalSnow))
      } else {
        colour.assign(mix(colour.mul(vec3(0.72, 0.862, 0.973)).add(vec3(0.072, 0.112, 0.151)), crystal, amount.mul(uCoastalSnow)))
      }
    })

    const oldColour = max(vec3(0.002), colour)
    const gained = vColNode ? oldColour.mul(STAGE_LIGHT_UNIFORMS.sunGain).mul(vColNode) : oldColour.mul(STAGE_LIGHT_UNIFORMS.sunGain)
    const diffuse = linearFromDisplay(gained).toVar()
    let lin = diffuse
    if (atlasSpecular) {
      const snowCover = max(atlasPowderVar, smoothstep(.015, .32, uCoastalSnow))
      lin = lin.add(atlasSpecular.mul(snowCover.oneMinus()))
    }
    const combat = extractCombatPointLight(baseOut.rgb, N, shadowMask, 0.92)
    const cAlbedo = clamp(lin.mul(1.55).add(0.04), 0.04, 0.86)
    if (!rock) {
      // Shape the sunlit floor in linear light. Keep both the original
      // point-light response above and the independently added specular.
      const peak = max(diffuse.r, max(diffuse.g, diffuse.b))
      const mid = smoothstep(.045, .16, peak).mul(smoothstep(.38, .72, peak).oneMinus())
      const litBed = lee.oneMinus().mul(smoothstep(.62, .95, geomN.y))
        .mul(dryBed).mul(diffuseBed).mul(smoothstep(.015, .32, uCoastalSnow).oneMinus())
      const existing = mid.mul(litBed).mul(STAGE_LIGHT_UNIFORMS.daylight).mul(.16)
      // Darken exposed dry soil in linear space. Retain the toe and leave
      // the actual environment reflections and light receiver unscaled.
      const exposed = smoothstep(.012, .105, peak).mul(smoothstep(.48, .91, peak).oneMinus())
      const coolShade = vec3(.56,.46,.29).mul(exposed).mul(litBed).mul(STAGE_LIGHT_UNIFORMS.exteriorShade)
      lin = lin.sub(diffuse.mul(coolShade.mul(existing.oneMinus()).add(existing)))
    }
    // The low residual includes the renderer's broad environment fill.
    // Reflect that through the actual rough bed, retaining high-energy flashes.
    const flashGain = atlasSpecular
      ? mix(vec3(.042), vec3(.18), smoothstep(.18,.75,max(combat.r,max(combat.g,combat.b))))
      : vec3(.18)
    lin = lin.add(combat.mul(cAlbedo.mul(1.55).add(flashGain)))
    // Only opaque ground receivers use the spare alpha of the offscreen
    // colour attachment. Opaque foreground surfaces overwrite it with one.
    // The final display pass consumes RGB and writes its own opaque output.
    if(stormMode&&!rock&&reflectionWeight){
      const receive=reflectionWeight.mul(smoothstep(.015,.32,uCoastalSnow).oneMinus())
      return vec4(lin,clamp(receive,0,1).oneMinus())
    }
    return vec4(lin, baseOut.a)
  })()

  setEnvMeta(material, {
    coastalSurfaceConfig: {uniforms, rock, coastalSnowBed, stormMode, vertexColors, stormDrift},
  })
  return material
}

export function buildCoastalBridgeMaterial(wetUniform, {
  color = 0x53656a,
  roughness = 0.72,
  metalness = 0.55,
  vertexColors = false,
  side = T.FrontSide,
} = {}) {
  const mat = new MeshStandardNodeMaterial({color, roughness, metalness, vertexColors: false, side})
  const uWet = asUniformNode(wetUniform)
  mat.colorNode = Fn((_, builder) => {
    if (builder.material?.isShadowPassMaterial) return vec4(1.0)
    const wp = positionWorld
    const panel = floor(wp.xz.div(vec2(55.0, 36.0)))
    const grid = mod(wp.xz, vec2(55.0, 36.0))
    const rust = smoothstep(0.61, 0.91, envNoise21Tsl(wp.xz.mul(0.21)).add(envNoise21Tsl(wp.xz.mul(0.67)).mul(0.20)))
    const seam = max(float(1.0).sub(smoothstep(0.3, 1.1, grid.x)), float(1.0).sub(smoothstep(0.3, 0.9, grid.y)))
    const steelGrain = envNoise21Tsl(wp.xz.mul(1.4))
    let rgb = vertexColors ? safeEnvMaterialColor().rgb.mul(vertexColor().rgb) : safeEnvMaterialColor().rgb
    rgb = rgb.mul(float(0.85).add(envHash21Tsl(panel).mul(0.16)).add(steelGrain.mul(0.07)))
    rgb = mix(rgb, vec3(0.24, 0.11, 0.047), rust.mul(0.18))
    rgb = rgb.mul(float(1.0).sub(seam.mul(0.42)))
    rgb = rgb.mul(float(1.0).sub(uWet.mul(0.21)))
    return vec4(rgb, 1.0)
  })()
  mat.roughnessNode = Fn(() => {
    const wp = positionWorld
    const rust = smoothstep(0.61, 0.91, envNoise21Tsl(wp.xz.mul(0.21)).add(envNoise21Tsl(wp.xz.mul(0.67)).mul(0.20)))
    return mix(float(0.58).add(rust.mul(0.32)), float(0.24), uWet.mul(0.65))
  })()
  return mat
}

export function createCoastalSourceMaps() {
  const noise = noiseTexture()
  const placeholder = new T.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1, T.RGBAFormat)
  placeholder.needsUpdate = true
  const uniforms = {
    noiseMap: mutableEnvTexture(noise),
    landMap: mutableEnvTexture(placeholder),
  }
  const shared = {
    noise,
    placeholder,
    uniforms,
    landTex: null,
    disposed: false,
    ready: null,
    dispose() {
      if (this.disposed) return
      this.disposed = true
      this.noise.dispose()
      this.placeholder.dispose()
      this.landTex?.dispose()
      this.landTex = null
    },
  }
  const loader = new T.TextureLoader()
  shared.ready = loader.loadAsync(landURL).then(tex => {
    if (shared.disposed) { tex.dispose(); return }
    tex.flipY = false
    tex.colorSpace = T.NoColorSpace
    tex.minFilter = T.LinearMipmapLinearFilter
    tex.magFilter = T.LinearFilter
    tex.anisotropy = 8
    tex.needsUpdate = true
    shared.landTex = tex
    uniforms.landMap.value = tex
  })
  return shared
}

export class CoastalMaterials {
  constructor({coastalSnowBed = false, sharedMaps = null} = {}) {
    const layout = layoutTexture()
    const ownsShared = !sharedMaps
    const noise = sharedMaps ? sharedMaps.noise : noiseTexture()
    const placeholder = new T.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1, T.RGBAFormat)
    placeholder.needsUpdate = true
    this.uniforms = {
      ...filmUniforms(),
      noiseMap: sharedMaps ? sharedMaps.uniforms.noiseMap : mutableEnvTexture(noise),
      landMap: sharedMaps ? sharedMaps.uniforms.landMap : mutableEnvTexture(placeholder),
      apronMap: mutableEnvTexture(placeholder),
      coastalLayout: mutableEnvTexture(layout),
      bayDepth: mutableEnvTexture(placeholder),
      coastalMapSize: uniform(new T.Vector2(W, H)),
      terrainTime: uniform(0),
      terrainWet: uniform(0),
      coastalSnow: uniform(0),
    }
    this.surface = {
      uniforms: this.uniforms,
      layout,
      soil: buildCoastalSurfaceMaterial(this.uniforms, {rock: false, coastalSnowBed}),
      rock: buildCoastalSurfaceMaterial(this.uniforms, {rock: true, coastalSnowBed, vertexColors: false}),
    }
    this.noise = noise
    this.ownsNoise = ownsShared
    this.placeholder = placeholder
    this.textures = []
    const loader = new T.TextureLoader()
    const jobs = []
    if (sharedMaps) {
      jobs.push(sharedMaps.ready)
    } else {
      jobs.push(loader.loadAsync(landURL).then(tex => {
        if (this.disposed) {tex.dispose(); return}
        tex.flipY = false
        tex.colorSpace = T.NoColorSpace
        tex.minFilter = T.LinearMipmapLinearFilter
        tex.magFilter = T.LinearFilter
        tex.anisotropy = 8
        tex.needsUpdate = true
        this.textures.push(tex)
        this.uniforms.landMap.value = tex
      }))
    }
    jobs.push(loader.loadAsync(apronURL).then(tex => {
      if (this.disposed) {tex.dispose(); return}
      tex.flipY = false
      tex.colorSpace = T.NoColorSpace
      tex.minFilter = T.LinearMipmapLinearFilter
      tex.magFilter = T.LinearFilter
      tex.anisotropy = 8
      tex.needsUpdate = true
      this.textures.push(tex)
      this.uniforms.apronMap.value = tex
    }))
    this.ready = Promise.all(jobs)

    const uWet = this.uniforms.terrainWet
    this.concrete = new MeshStandardNodeMaterial({color: 0x77817d, roughness: 0.86, metalness: 0.08})
    this.concrete.colorNode = Fn((_, builder) => {
      if (builder.material?.isShadowPassMaterial) return vec4(1.0)
      const wp = positionWorld
      const aggregate = envNoise21Tsl(wp.xz.mul(0.71))
      const wear = envNoise21Tsl(wp.xz.mul(0.036))
      const pore = step(0.955, envHash21Tsl(floor(wp.xz.mul(1.7))))
      let rgb = safeEnvMaterialColor().rgb.mul(float(0.73).add(wear.mul(0.20)).add(aggregate.mul(0.15)).sub(pore.mul(0.16)))
      rgb = rgb.mul(float(1.0).sub(uWet.mul(0.27)))
      return vec4(rgb, 1.0)
    })()
    this.concrete.roughnessNode = Fn(() => {
      const wear = envNoise21Tsl(positionWorld.xz.mul(0.036))
      return mix(float(0.9), float(0.32), uWet.mul(smoothstep(0.45, 0.75, wear)))
    })()

    this.bridge = buildCoastalBridgeMaterial(uWet)
    this.steel = new MeshStandardNodeMaterial({color: 0x3e4c50, roughness: 0.51, metalness: 0.68})
    this.ochre = new MeshStandardNodeMaterial({color: 0x85694b, roughness: 0.77, metalness: 0.49})
    this.rail = new MeshStandardNodeMaterial({color: 0xaaa58c, roughness: 0.64, metalness: 0.54})
  }
  update(time, settings) {
    this.uniforms.terrainTime.value = time
    this.uniforms.terrainWet.value = settings.weatherBlend
      ? settings.weatherBlend.surfaceWet
      : (settings.weather === 'rain' ? (settings.intensity ?? 0.75) : 0)
    this.uniforms.coastalSnow.value = Math.min(1, groundSnow(settings))
  }
  dispose() {
    if (this.disposed) return
    this.disposed = true
    for (const m of [this.surface.soil, this.surface.rock, this.concrete, this.bridge, this.steel, this.ochre, this.rail]) m.dispose()
    const ownedTex = [this.surface.layout, this.placeholder, ...this.textures]
    if (this.ownsNoise) ownedTex.push(this.noise)
    for (const t of ownedTex) t.dispose()
  }
}

export function buildOceanMaterial(mask, {
  stormRiver = false,
  air = null,
  size = null,
  sharedUniforms = null,
  liquidHook = null,
} = {}) {
  const ownsNoise = !sharedUniforms
  const noise = ownsNoise ? noiseTexture() : null
  const uniforms = sharedUniforms ?? {
    noiseMap: mutableEnvTexture(noise),
    coastalTime: uniform(0),
    coastalWet: uniform(0),
    coastalSnow: uniform(0),
    coastalWind: uniform(new T.Vector3(1, 0, 0.75)),
    coastalShore: mutableEnvTexture(mask),
    coastalSize: uniform(new T.Vector2(size ? size.width : W, size ? size.height : H)),
    ...(stormRiver ? {industrialStrength: uniform(0), industrialRain: uniform(0)} : {}),
  }
  const uTime = asUniformNode(uniforms.coastalTime)
  const uWet = asUniformNode(uniforms.coastalWet)
  const uSnow = asUniformNode(uniforms.coastalSnow)
  const uWind = asUniformNode(uniforms.coastalWind)
  const uShore = asTextureNode(uniforms.coastalShore)
  const uSize = asUniformNode(uniforms.coastalSize)
  const uNoise = asTextureNode(uniforms.noiseMap)
  const uIndustrial = stormRiver ? asUniformNode(uniforms.industrialStrength) : null
  const industrial = stormRiver
    ? industrialRiverSurface(uNoise, uTime, uWind, asUniformNode(uniforms.industrialRain), uSnow)
    : null

  const cN = stormRiver ? p => stormHashNoiseTsl(p) : p => uNoise.sample(p.div(256.0)).level(0).r
  const cFB = p => cN(p).mul(0.48)
    .add(cN(p.mul(2.41)).mul(0.26))
    .add(cN(p.mul(5.73)).mul(0.15))
    .add(cN(p.mul(13.0)).mul(0.11))
  const coastalSun = stormRiver ? createStormSunTsl(cN, cFB, uTime) : createCoastalSunTsl(cFB, uTime)

  const windTsl = stormRiver && air ? createWindTsl(air) : null
  const bankEddy = stormRiver
    ? Fn(([p, time]) => {
      const q = p.mul(0.008).add(vec2(0.031, -0.013).mul(time))
      const dx = vec2(0.106, 0.0)
      const dy = vec2(0.0, 0.106)
      const curl = vec2(cN(q.add(dy)).sub(cN(q.sub(dy))), cN(q.sub(dx)).sub(cN(q.add(dx))))
      return curl.mul(95.0)
    })
    : null
  const riverAdvection = stormRiver
    ? Fn(([p, velocity, t]) => {
      const phase = fract(t.div(2.8))
      const other = fract(phase.add(0.5))
      const w = abs(phase.mul(2.0).sub(1.0))
      const a = p.sub(velocity.mul(phase.sub(0.5).mul(2.8)))
      const b = p.sub(velocity.mul(other.sub(0.5).mul(2.8))).add(vec2(172.4, 58.1))
      const a1 = cFB(a.mul(vec2(0.019, 0.024)).add(vec2(0.03, -0.046).mul(t)))
      const b1 = cFB(b.mul(vec2(0.019, 0.024)).add(vec2(0.03, -0.046).mul(t)))
      const a2 = cFB(a.mul(0.110).add(vec2(a1.mul(2.0), t.mul(0.24))))
      const b2 = cFB(b.mul(0.110).add(vec2(b1.mul(2.0), t.mul(0.24))))
      return mix(vec2(a1, a2), vec2(b1, b2), w)
    })
    : null

  const material = new MeshStandardNodeMaterial({color: 0xffffff, roughness: 0.27, metalness: 0.28})
  if (industrial) {
    // Keep the secondary PBR light receiver dark. A white water albedo
    // causes the environment reflections to wash out the painted channel.
    material.colorNode = vec4(vec3(mix(1.0, 0.24, uIndustrial)), 1.0)
    material.roughnessNode = mix(0.27, 0.48, uIndustrial)
  }
  const vOceanXZ = varying(positionGeometry.xz, 'vOceanXZ')
  const vRiverData = stormRiver ? varying(attribute('current', 'vec4'), 'vRiverData') : null

  material.positionNode = Fn(() => {
    const waveY = oceanWaveHeightTsl(positionGeometry.xz, uWind, uTime)
    return positionLocal.add(vec3(0.0, waveY, 0.0))
  })()

  const oceanWaveVar = !stormRiver ? Fn(() => {
    const p = vec2(vOceanXZ.x, vOceanXZ.y.sub(uSize.y.mul(0.5)))
    const direction = uWind.xy
    const t = uTime.mul(0.48)
    const a = cFB(p.mul(vec2(0.015, 0.021)).add(direction.mul(t.mul(-0.19))).add(vec2(0.0, t.mul(0.35))))
    const b = cFB(p.mul(vec2(0.042, 0.096)).add(vec2(t.mul(-0.54), a.mul(2.0).add(t.mul(0.52)))))
    const x = cFB(p.mul(vec2(0.073, 0.33)).add(vec2(t.mul(-0.32), t.mul(0.71).add(a))))
    return vec3(a, b, x)
  })().toVar('oceanWaveFbm') : null

  material.normalNode = Fn(() => {
    let a, b, x
    if (oceanWaveVar) {
      a = oceanWaveVar.x
      b = oceanWaveVar.y
      x = oceanWaveVar.z
    } else {
      const p = vec2(vOceanXZ.x, vOceanXZ.y.sub(uSize.y.mul(0.5)))
      const direction = uWind.xy
      const t = uTime.mul(0.48)
      a = cFB(p.mul(vec2(0.015, 0.021)).add(direction.mul(t.mul(-0.19))).add(vec2(0.0, t.mul(0.35))))
      b = cFB(p.mul(vec2(0.042, 0.096)).add(vec2(t.mul(-0.54), a.mul(2.0).add(t.mul(0.52)))))
      x = cFB(p.mul(vec2(0.073, 0.33)).add(vec2(t.mul(-0.32), t.mul(0.71).add(a))))
    }
    const wn = normalize(vec3(a.sub(0.5).mul(0.31), 1.0, b.sub(0.5).mul(0.29).add(x.sub(0.5).mul(0.13))))
    if (industrial) {
      const activeN = vec3(0).toVar()
      If(uIndustrial.greaterThan(0.5), () => {
        activeN.assign(industrial.normal(vOceanXZ))
      }).Else(() => { activeN.assign(wn) })
      return normalize(transformNormalByViewMatrix(activeN, cameraViewMatrix))
    }
    return normalize(transformNormalByViewMatrix(wn, cameraViewMatrix))
  })()

  const shadowMask = captureEnvShadowMask(material)
  material.outputNode = Fn(() => {
    const baseOut = output
    const p = vec2(vOceanXZ.x, vOceanXZ.y.sub(uSize.y.mul(0.5))).toVar()
    const direction = uWind.xy
    const t = uTime.mul(0.48)

    let flowing = null, slip = null, depth = null, reach = null, curl = null
    if (stormRiver) {
      const downstream = vRiverData.xy.div(max(length(vRiverData.xy), 0.0001))
      const across = vec2(downstream.y.negate(), downstream.x)
      depth = max(0.0, vRiverData.z)
      reach = vRiverData.w
      curl = cFB(p.mul(0.016).add(vec2(-0.22, 0.093).mul(uTime))).sub(0.5)
      const turbulence = across.mul(curl.mul(17.0).mul(float(1.04).sub(reach.mul(0.68))))
      const velocity = downstream.mul(mix(7.0, 32.0, reach)).add(turbulence).add(bankEddy(p, uTime).mul(float(1.0).sub(reach)))
      const kicked = windTsl
        ? windTsl.envParticle(uTime, vOceanXZ, float(0.0), uTime.sub(1.55), vec3(0.31, 4.1, 0.015)).xz
        : vec2(0.0)
      flowing = riverAdvection(p.sub(kicked.mul(0.24)), velocity, uTime)
      slip = flowing.x.sub(0.5)
      p.addAssign(vec2(slip.mul(6.7), slip.mul(2.1)).add(turbulence.mul(0.46)))
    }

    let drift = oceanWaveVar
      ? oceanWaveVar.x
      : cFB(p.mul(vec2(0.015, 0.021)).add(direction.mul(t.mul(-0.19))).add(vec2(0.0, t.mul(0.35))))
    let q = oceanWaveVar
      ? oceanWaveVar.y
      : cFB(p.mul(vec2(0.042, 0.096)).add(vec2(t.mul(-0.54), drift.mul(2.0).add(t.mul(0.52)))))
    const chop = oceanWaveVar
      ? oceanWaveVar.z
      : cFB(p.mul(vec2(0.073, 0.33)).add(vec2(t.mul(-0.32), t.mul(0.71).add(drift))))
    const shoreUV = stormRiver
      ? clamp(vOceanXZ.add(8.0).div(uSize.add(16.0)), vec2(0.0), vec2(1.0))
      : clamp(vOceanXZ.div(uSize), vec2(0.0), vec2(1.0))
    const shore = uShore.sample(shoreUV).level(0)
    const bank = shore.g.mul(float(0.34).add(smoothstep(0.34, 0.73, chop.add(q.sub(0.42).mul(0.21))).mul(0.66)))
    const white = cFB(vec2(p.x.mul(0.035), p.y.mul(0.45)).add(cFB(p.mul(0.033)).mul(0.73)).sub(uTime))

    let foam = bank
    let wash = null
    if (stormRiver) {
      const margin = float(1.0).sub(smoothstep(0.0, 8.5, depth.add(slip.mul(6.0)).add(curl.mul(1.4))))
      wash = smoothstep(0.34, 0.74, flowing.y.mul(0.49).add(chop.mul(0.32)).add(q.mul(0.19)))
      foam = clamp(bank.mul(0.39).add(margin.mul(float(0.22).add(wash.mul(0.52)))).add(shore.g.mul(wash).mul(0.39)), 0.0, 1.0)
        .add(smoothstep(0.64, 0.79, flowing.y).mul(smoothstep(0.43, 0.68, flowing.x)).mul(0.31))
      drift = mix(drift, flowing.x, 0.72)
      q = mix(q, flowing.y, 0.64)
    }

    let oldColour = mix(vec3(0.022, 0.088, 0.122), vec3(0.069, 0.413, 0.467), smoothstep(0.30, 0.76, drift.mul(0.5).add(q.mul(0.34)).add(chop.mul(0.16))))
    oldColour = oldColour.add(vec3(0.19, 0.37, 0.40).mul(smoothstep(0.68, 0.86, chop)).mul(float(0.26).add(drift)))
    oldColour = oldColour.add(vec3(0.39, 0.61, 0.69).mul(foam))
    const beam = coastalSun(vOceanXZ)
    const clearLight = float(1.0).sub(uWet).mul(float(1.0).sub(uSnow.mul(0.36)))
    oldColour = oldColour.mul(mix(vec3(1.0), vec3(1.13, 1.28, 1.175), clearLight))
    oldColour = oldColour.add(vec3(0.72, 0.98, 0.985).mul(smoothstep(0.62, 0.8, white)).mul(0.76).mul(clearLight))
    oldColour = oldColour.add(vec3(1.0, 0.792, 0.444).mul(0.66).mul(beam).mul(smoothstep(0.34, 0.748, white)).mul(clearLight))
    oldColour = oldColour.mul(mix(vec3(1.0), vec3(0.632, 0.752, 0.925), uWet.mul(0.57)))

    if (stormRiver) {
      const sunlit = shadowMask
      const edge = float(1.0).sub(smoothstep(2.0, 37.0, depth))
      oldColour = oldColour.mul(mix(vec3(0.72, 0.78, 0.90), vec3(1.0), reach))
      oldColour = oldColour.add(vec3(0.022, 0.142, 0.112).mul(edge).mul(float(0.24).add(wash.mul(0.76))))
      oldColour = oldColour.add(vec3(0.13, 0.25, 0.29).mul(smoothstep(0.66, 0.82, flowing.y)).mul(float(0.26).add(reach.mul(0.53))))
      oldColour = oldColour.mul(float(0.64).add(sunlit.mul(0.36)))
      const glimmer = smoothstep(0.63, 0.80, white.mul(0.50).add(flowing.y.mul(0.50)))
      oldColour = oldColour.add(vec3(0.29, 0.37, 0.42).mul(glimmer).mul(sunlit))
    }
    oldColour = min(oldColour, vec3(4.0))

    if (industrial) {
      const regular = oldColour
      const channel = vec3(0).toVar()
      If(uIndustrial.greaterThan(0.5), () => {
        channel.assign(industrial.color(vOceanXZ, flowing, depth, shore.g, normalWorld, shadowMask, beam))
      }).Else(() => { channel.assign(regular) })
      oldColour = channel
    }

    if (liquidHook) {
      oldColour = liquidHook({
        pos: vOceanXZ,
        time: uTime,
        shoreAmount: shore.g,
        shadowAmount: shadowMask,
        oldColour,
        running: stormRiver ? flowing.sub(0.5) : vec2(drift, q).sub(0.5),
        riverData: vRiverData,
        slip,
        wash,
        sunlit: shadowMask,
      })
    }

    let lin = linearFromDisplay(oldColour)
    const albedo = industrial ? mix(0.72, 0.173, uIndustrial) : 0.72
    const combat = extractCombatPointLight(baseOut.rgb, normalize(normalWorld), shadowMask, albedo)
    const cAlbedo = clamp(lin.mul(1.4).add(0.05), 0.05, 0.82)
    const gain = industrial
      ? mix(1.0, smoothstep(.08, .43, max(combat.r, max(combat.g, combat.b))), uIndustrial)
      : float(1.0)
    lin = lin.add(combat.mul(cAlbedo.mul(1.4).add(0.28)).mul(gain))
    return vec4(lin, baseOut.a)
  })()

  if (ownsNoise && noise) {
    material.addEventListener('dispose', () => noise.dispose())
  }
  setEnvMeta(material, {
    liquidKind: stormRiver ? 'river' : 'ocean',
    oceanConfig: {mask, uniforms, stormRiver, air, size},
  })
  return {material, uniforms}
}

export function oceanMaterial(mask) {
  return buildOceanMaterial(mask)
}
