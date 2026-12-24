import * as T from 'three'
import {MeshStandardNodeMaterial} from 'three/webgpu'
import {
  Fn,
  cameraViewMatrix,
  clamp,
  dot,
  float,
  fwidth,
  length,
  max,
  mix,
  normalize,
  positionGeometry,
  reflect,
  smoothstep,
  transformNormalByInverseViewMatrix,
  varying,
  vec2,
  vec3,
  vec4,
} from 'three/tsl'
import {bayDepressions} from './depressions.mjs'
import {createWetSurfaceSamplingTsl} from '../wet-surface-tsl.mjs'
import {
  asTextureNode,
  asUniformNode,
  captureEnvShadowMask,
  linearFromDisplay,
} from '../tsl-material.mjs'

// Keep the water plane local to depressions. The same two-unit survey
// samples define its waterline, the damp bank, rain contacts and reflections.
function waterGeometry({data, width, height}) {
  const p = [], indices = []
  const step = 8
  for (let j = 0; j < height - 1; j += step) for (let i = 0; i < width - 1; i += step) {
    const endX = Math.min(i + step, width - 1), endZ = Math.min(j + step, height - 1)
    let occupied = false
    for (let z = j; z <= endZ && !occupied; z++) for (let x = i; x <= endX; x++) {
      if (data[z * width + x]) {occupied = true; break}
    }
    if (!occupied) continue
    const n = p.length / 3
    p.push(2 * i, 0, 2 * j, 2 * i, 0, 2 * endZ, 2 * endX, 0, 2 * endZ, 2 * endX, 0, 2 * j)
    indices.push(n, n + 1, n + 2, n, n + 2, n + 3)
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(p, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

export function createPuddles(mats) {
  const depth = bayDepressions()
  mats.uniforms.bayDepth.value = depth
  mats.textures.push(depth)

  const uBayDepth = asTextureNode(mats.uniforms.bayDepth)
  const uNoiseMap = asTextureNode(mats.uniforms.noiseMap)
  const uMapSize = asUniformNode(mats.uniforms.coastalMapSize)
  const uStandingWater = asUniformNode(mats.uniforms.standingWater)
  const uTime = asUniformNode(mats.uniforms.terrainTime)
  const {cN, waterSlope} = createWetSurfaceSamplingTsl(mats.uniforms, {storm: false})

  const pitAt = p => uBayDepth.sample(p.add(1.0).div(uMapSize.add(2.0))).level(0).r
  const pitLevel = (p, level) => {
    const dry = float(1.0).sub(level)
    const edge = float(0.07).add(dry.mul(0.28)).add(dry.mul(dry).mul(0.23)).add(float(1.0).sub(smoothstep(0.0, 0.44, level)).mul(0.39))
    const grain = cN(p.mul(0.065)).sub(0.5).mul(0.013)
    return pitAt(p).sub(edge).add(grain)
  }
  const pitFill = level => smoothstep(0.012, 0.31, level)

  const material = new MeshStandardNodeMaterial({
    roughness: 0.32,
    blending: T.CustomBlending,
    blendSrc: T.SrcAlphaFactor,
    blendDst: T.OneMinusSrcAlphaFactor,
    blendSrcAlpha: T.OneFactor,
    blendDstAlpha: T.OneMinusSrcAlphaFactor,
  })

  const vPondXZ = varying(positionGeometry.xz, 'vPondXZ')
  const shadowMask = captureEnvShadowMask(material)

  material.maskNode = Fn(() => {
    const level = pitLevel(vPondXZ, uStandingWater)
    const aa = clamp(fwidth(level).mul(0.93).add(0.011), 0.017, 0.15)
    const fill = pitFill(uStandingWater).mul(smoothstep(aa.negate(), aa, level))
    return fill.greaterThanEqual(0.003)
  })()

  material.outputNode = Fn(() => {
    const p = vPondXZ
    const rain = uStandingWater
    const level = pitLevel(p, rain)
    const aa = clamp(fwidth(level).mul(0.93).add(0.011), 0.017, 0.15)
    const fill = pitFill(rain).mul(smoothstep(aa.negate(), aa, level))
    const depthVal = smoothstep(0.01, 0.47, level)
    const dx = vec2(2.0, 0.0)
    const dz = vec2(0.0, 2.0)
    const gradient = vec2(pitAt(p.add(dx)).sub(pitAt(p.sub(dx))), pitAt(p.add(dz)).sub(pitAt(p.sub(dz))))
    const inward = gradient.div(max(0.018, length(gradient)))
    const bank = dot(inward, vec2(-0.42, -0.91))
    const rim = float(1.0).sub(smoothstep(0.01, aa.add(0.096), level))
    const seam = float(1.0).sub(smoothstep(0.0, aa.add(0.039), level))
    const wave = waterSlope(p)
    const n = normalize(vec3(wave.x.mul(0.065), 1.0, wave.y.mul(0.085)))
    const eye = transformNormalByInverseViewMatrix(vec3(0.0, 0.0, 1.0), cameraViewMatrix)
    const ray = reflect(eye.negate(), n)
    const cloud = uNoiseMap.sample(p.mul(0.0062).add(ray.xz.mul(3.5)).add(vec2(uTime.mul(0.017), 0.0)).div(256.0)).level(0).r
    const sky = smoothstep(0.62, 0.69, ray.y.add(cloud.sub(0.5).mul(0.042)))
    const broken = uNoiseMap.sample(p.mul(vec2(0.064, 0.123)).add(wave.mul(0.54)).div(256.0)).level(0).r
    const shine = smoothstep(0.55, 0.81, broken).mul(smoothstep(0.0, 0.8, bank))
    let tint = mix(vec3(0.25, 0.345, 0.405), vec3(0.42, 0.55, 0.635), cloud.mul(0.36).add(sky.mul(0.64)))
    tint = tint.mul(float(0.93).add(depthVal.mul(0.07)))
    tint = tint.add(vec3(0.09, 0.118, 0.133).mul(smoothstep(0.57, 0.92, sky)).mul(broken))
    tint = tint.mul(float(1.0).sub(rim.mul(0.54).mul(smoothstep(-0.05, 0.91, bank.negate()))))
    tint = tint.add(vec3(0.20, 0.25, 0.27).mul(seam).mul(shine))
    tint = tint.mul(float(0.31).add(shadowMask.mul(0.69)))
    return vec4(linearFromDisplay(tint), fill.mul(float(0.45).add(depthVal.mul(0.28)).add(seam.mul(0.11))))
  })()

  const mesh = new T.Mesh(waterGeometry(depth.image), material)
  mesh.name = 'coastal.shallow-puddles'
  mesh.receiveShadow = true
  mesh.visible = false
  mesh.renderOrder = 1
  return mesh
}
