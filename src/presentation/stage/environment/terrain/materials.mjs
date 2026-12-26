import * as T from 'three'
import {MeshStandardNodeMaterial} from 'three/webgpu'
import {
  Fn,
  If,
  abs,
  cameraViewMatrix,
  clamp,
  dot,
  float,
  floor,
  max,
  min,
  mix,
  normalWorld,
  normalWorldGeometry,
  normalize,
  output,
  positionWorld,
  pow,
  sin,
  smoothstep,
  texture,
  transformNormalByInverseViewMatrix,
  transformNormalByViewMatrix,
  uniform,
  vec2,
  vec3,
  vec4,
  vertexColor,
} from 'three/tsl'
import {W, H, rocks, ores, homes, bays} from '../../../../domain/shared.ts'
import basaltURL from '../../../../../assets/environment/terrain/01/basalt-albedo.png'
import {createWaterFilmTsl, filmUniforms} from '../wet-film.mjs'
import {
  STAGE_LIGHT_UNIFORMS,
  captureEnvShadowMask,
  envHash21Tsl,
  envNoise21Tsl,
  safeEnvMaterialColor,
  safeEnvMaterialEmissive,
  safeEnvMaterialMetalness,
  safeEnvMaterialNormal,
  safeEnvMaterialRoughness,
  setEnvMeta,
} from '../tsl-material.mjs'

// Static public map data bakes presentation masks only. It does not inspect
// hidden entities, alter paths, or add geometry above the ground plane.
function layoutTexture() {
  const cell = 8, columns = Math.ceil(W / cell) + 1, rows = Math.ceil(H / cell) + 1, data = new Uint8Array(columns * rows * 4)
  const smooth = (a, b, x) => {const q = Math.max(0, Math.min(1, (x - a) / (b - a))); return q * q * (3 - 2 * q)}
  for (let j = 0; j < rows; j++) for (let i = 0; i < columns; i++) {
    const x = i * cell, z = j * cell; let hard = 0, dust = 0, mineral = 0, lane = 0
    for (const p of [...homes, ...bays]) hard = Math.max(hard, 1 - smooth(homes.includes(p) ? 128 : 102, homes.includes(p) ? 194 : 150, Math.hypot(x - p.x, (z - p.y) * 1.10)))
    homes.forEach((p, k) => {
      const q = bays[k], dx = q.x - p.x, dz = q.y - p.y, length = dx * dx + dz * dz, u = Math.max(0, Math.min(1, ((x - p.x) * dx + (z - p.y) * dz) / length))
      lane = Math.max(lane, 1 - smooth(19, 53, Math.hypot(x - p.x - u * dx, z - p.y - u * dz)))
    })
    for (const p of rocks) {const d = Math.hypot(x - p.x, z - p.y) / p.r; dust = Math.max(dust, (1 - smooth(1.1, 1.7, d)) * 0.88)}
    for (const p of ores) mineral = Math.max(mineral, 1 - smooth(34, 83, Math.hypot(x - p.x, z - p.y)))
    const n = (j * columns + i) * 4; data[n] = Math.round(hard * 255); data[n + 1] = Math.round(dust * 255); data[n + 2] = Math.round(mineral * 255); data[n + 3] = Math.round(lane * 255)
  }
  const tex = new T.DataTexture(data, columns, rows, T.RGBAFormat)
  tex.minFilter = tex.magFilter = T.LinearFilter
  tex.needsUpdate = true
  return tex
}

export const mineralWetSampling = ''

export const terrainGrainTsl = Fn(([p]) => {
  return envNoise21Tsl(p.mul(0.11)).mul(0.51)
    .add(envNoise21Tsl(p.mul(0.39)).mul(0.29))
    .add(envNoise21Tsl(p.mul(1.21)).mul(0.20))
})

export function buildBasaltMaterial(uniforms, {color, vertexColors = false, customFlatSubstrate = null} = {}) {
  const material = new MeshStandardNodeMaterial({
    color,
    roughness: 0.87,
    metalness: 0.10,
    envMapIntensity: 0.30,
    vertexColors: false,
  })
  const uAlbedo = uniforms.terrainAlbedo
  const uLayout = uniforms.terrainLayout
  const uMapSize = uniforms.terrainMapSize
  const uTime = uniforms.terrainTime
  const uWet = uniforms.terrainWet
  const uStanding = uniforms.standingWater
  const {rainSky} = createWaterFilmTsl(uniforms, envNoise21Tsl)

  const triPlanar = (p, n) => {
    const wRaw = pow(abs(n), vec3(4.0))
    const w = wRaw.div(max(float(0.0001), wRaw.x.add(wRaw.y).add(wRaw.z)))
    return uAlbedo.sample(p.zy.div(180.0)).rgb.mul(w.x)
      .add(uAlbedo.sample(p.xz.div(286.0)).rgb.mul(w.y))
      .add(uAlbedo.sample(p.xy.div(180.0)).rgb.mul(w.z))
  }

  // Shared per-fragment VarNodes so layout/grain/puddle evaluate ONCE across color/rough/normal/output hooks.
  const siteVar = uLayout.sample(clamp(positionWorld.xz.div(uMapSize), vec2(0.0), vec2(1.0))).level(0).toVar('basaltSite')
  const grainVar = terrainGrainTsl(positionWorld.xz).toVar('basaltGrain')
  const puddleVar = uStanding.mul(smoothstep(0.57, 0.80, envNoise21Tsl(positionWorld.xz.mul(0.014)))).mul(smoothstep(0.72, 0.98, normalWorldGeometry.y)).toVar('basaltPuddle')

  const evalBasalt = () => ({
    wp: positionWorld,
    wn: normalWorldGeometry,
    site: siteVar,
    grain: grainVar,
    puddle: puddleVar,
  })

  const baseColorExpr = Fn((_, builder) => {
    if (builder.material?.isShadowPassMaterial) return vec4(1.0)
    const {wp, wn, site, grain, puddle} = evalBasalt()
    const mineral = triPlanar(wp, wn)
    const fracture = float(1.0).sub(smoothstep(0.025, 0.067, abs(envNoise21Tsl(wp.xz.mul(0.069).add(grain)).sub(0.5))))
    let rgb = vertexColors ? safeEnvMaterialColor().rgb.mul(vertexColor().rgb) : safeEnvMaterialColor().rgb
    const minMul = vertexColors ? mineral.add(vec3(0.36)) : mineral.mul(2.45).add(vec3(0.07))
    rgb = rgb.mul(min(vec3(1.3), minMul)).mul(float(0.85).add(grain.mul(0.24)))
    rgb = rgb.mul(float(1.0).sub(fracture.mul(0.22)))
    if (vertexColors) {
      const strata = sin(wp.y.mul(0.24).add(envNoise21Tsl(wp.xz.mul(0.035)).mul(2.4))).mul(0.5).add(0.5)
      const chipped = terrainGrainTsl(vec2(dot(wp.xz, vec2(0.71, 0.69)), wp.y.mul(1.6)))
      rgb = rgb.mul(mix(float(0.86), float(1.06), smoothstep(0.18, 0.72, strata))).mul(float(0.91).add(chipped.mul(0.18)))
    } else {
      const work = clamp(site.r.mul(0.84).add(site.a.mul(0.66)), 0.0, 1.0).mul(float(0.80).add(envNoise21Tsl(wp.xz.mul(0.048)).mul(0.20)))
      const scrape = sin(wp.x.mul(0.23).add(envNoise21Tsl(wp.xz.mul(0.052)).mul(3.0))).mul(0.5).add(0.5)
      rgb = mix(rgb, rgb.mul(vec3(0.69, 0.77, 0.84)), work.mul(0.78))
      rgb = rgb.add(vec3(0.008, 0.010, 0.012).mul(scrape).mul(work))
      const dust = site.g.mul(float(0.64).add(terrainGrainTsl(wp.xz.mul(0.35)).mul(0.36)))
      rgb = mix(rgb, rgb.mul(vec3(1.30, 1.16, 0.93)).add(vec3(0.022, 0.019, 0.010)), dust.mul(0.72))
      const ore = site.b.mul(float(0.48).add(envNoise21Tsl(wp.xz.mul(0.18)).mul(0.52)))
      rgb = mix(rgb, rgb.mul(vec3(0.89, 1.15, 1.25)), ore.mul(0.61))
      const shard = smoothstep(0.985, 0.998, envHash21Tsl(floor(wp.xz.mul(1.2)))).mul(ore)
      rgb = rgb.add(vec3(0.014, 0.034, 0.042).mul(shard))
    }
    rgb = rgb.mul(float(1.0).sub(uWet.mul(0.14)))
    rgb = mix(rgb, vec3(0.05, 0.085, 0.105), puddle.mul(0.47))
    return vec4(rgb, 1.0)
  })

  const baseRoughExpr = Fn(() => {
    const {site, puddle} = evalBasalt()
    let r = mix(safeEnvMaterialRoughness(), float(0.18), puddle.mul(0.88))
    r = mix(r, float(0.58), uWet.mul(0.48))
    r = mix(r, float(0.96), site.g.mul(0.35))
    return r
  })

  const baseNormalExpr = Fn(() => {
    const {wp, wn, puddle} = evalBasalt()
    const dx = terrainGrainTsl(wp.xz.add(vec2(0.55, 0.0))).sub(terrainGrainTsl(wp.xz.sub(vec2(0.55, 0.0))))
    const dz = terrainGrainTsl(wp.xz.add(vec2(0.0, 0.55))).sub(terrainGrainTsl(wp.xz.sub(vec2(0.0, 0.55))))
    const dy = terrainGrainTsl(wp.xy.add(vec2(0.0, 0.55))).sub(terrainGrainTsl(wp.xy.sub(vec2(0.0, 0.55))))
    const grainWorld = vec3(dx.mul(-0.44), dy.mul(-0.23).mul(float(1.0).sub(abs(wn.y))), dz.mul(-0.44))
    const grainView = cameraViewMatrix.mul(vec4(grainWorld, 0.0)).xyz
    return normalize(safeEnvMaterialNormal().add(grainView.mul(float(1.0).sub(puddle.mul(0.87)))))
  })

  if (customFlatSubstrate) {
    const ctx = {
      uniforms,
      vertexColors,
      wetNoise: envNoise21Tsl,
      terrainTime: uTime,
      terrainWet: uWet,
      evalBasalt,
      baseColorExpr,
      baseRoughExpr,
      baseNormalExpr,
      baseMetal: safeEnvMaterialMetalness(),
      baseEmissive: safeEnvMaterialEmissive(),
    }
    const hooks = customFlatSubstrate(ctx)
    material.colorNode = hooks.colorNode ?? baseColorExpr()
    material.roughnessNode = hooks.roughnessNode ?? baseRoughExpr()
    if (hooks.metalnessNode) material.metalnessNode = hooks.metalnessNode
    if (hooks.emissiveNode) material.emissiveNode = hooks.emissiveNode
    material.normalNode = hooks.normalNode ?? baseNormalExpr()
  } else {
    material.colorNode = baseColorExpr()
    material.roughnessNode = baseRoughExpr()
    material.normalNode = baseNormalExpr()
  }

  const shadowMask = captureEnvShadowMask(material)
  material.outputNode = Fn(() => {
    const base = output
    const outCol = base.rgb.toVar()
    If(max(uWet, uStanding).greaterThan(0.001), () => {
      const {wp, grain, puddle} = evalBasalt()
      If(max(uWet, puddle).greaterThan(0.001), () => {
        const n = normalWorld
        const eye = transformNormalByInverseViewMatrix(vec3(0.0, 0.0, 1.0), cameraViewMatrix)
        const cover = vec2(uWet.mul(float(0.33).add(grain.mul(0.46))), puddle)
        outCol.addAssign(rainSky(wp.xz, n, eye, STAGE_LIGHT_UNIFORMS.sunDir, shadowMask, cover).mul(float(0.33).add(puddle.mul(0.26))))
      })
    })
    return vec4(outCol, base.a)
  })()

  setEnvMeta(material, {
    basaltConfig: {uniforms, color, vertexColors},
  })
  return material
}

export class GroundMaterials {
  constructor() {
    this.layout = layoutTexture()
    const placeholder = new T.DataTexture(new Uint8Array([100, 105, 110, 255]), 1, 1)
    placeholder.needsUpdate = true
    this.placeholder = placeholder
    this.uniforms = {
      ...filmUniforms(),
      terrainAlbedo: Object.assign(texture(placeholder), {mergeable: false}),
      terrainLayout: Object.assign(texture(this.layout), {mergeable: false}),
      terrainMapSize: uniform(new T.Vector2(W, H)),
      terrainTime: uniform(0),
      terrainWet: uniform(0),
    }
    const loader = new T.TextureLoader()
    this.ready = loader.loadAsync(basaltURL).then(tex => {
      if (this.disposed) {tex.dispose(); return}
      tex.wrapS = tex.wrapT = T.RepeatWrapping
      tex.colorSpace = T.SRGBColorSpace
      tex.anisotropy = 8
      this.texture = tex
      this.uniforms.terrainAlbedo.value = tex
    })
    this.soil = buildBasaltMaterial(this.uniforms, {color: 0x999a96, vertexColors: false})
    this.rock = buildBasaltMaterial(this.uniforms, {color: 0xe1dfd6, vertexColors: true})
  }
  update(time, wet) {
    this.uniforms.terrainTime.value = time
    this.uniforms.terrainWet.value = wet
  }
  dispose() {
    if (this.disposed) return
    this.disposed = true
    this.soil.dispose(); this.rock.dispose()
    this.texture?.dispose(); this.placeholder.dispose(); this.layout.dispose()
  }
}
