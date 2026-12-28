import * as T from 'three'
import {
  MeshBasicNodeMaterial,
  MeshLambertNodeMaterial,
  MeshPhongNodeMaterial,
  MeshPhysicalNodeMaterial,
  MeshStandardNodeMaterial,
} from 'three/webgpu'
import {
  Fn,
  bool,
  clamp,
  dot,
  float,
  floor,
  fract,
  materialColor,
  materialEmissive,
  materialMetalness,
  materialNormal,
  materialOpacity,
  materialRoughness,
  max,
  mix,
  normalView,
  output,
  pow,
  sin,
  texture,
  uniform,
  vec2,
  vec3,
  vec4,
  vertexColor,
} from 'three/tsl'

// Live stage lighting uniforms synced from Lighting.update() so custom-lit
// terrain, river, ocean, puddle, wet-deck, and foliage TSL materials share
// the exact active directional/hemisphere rig across WebGPU and WebGL2.
export const STAGE_LIGHT_UNIFORMS = Object.freeze({
  sunDir: uniform(new T.Vector3(-860, 1450, -620).normalize()),
  sunColor: uniform(new T.Color(0xffedd5)),
  sunIntensity: uniform(2.31),
  sunGain: uniform(1.0),
  daylight: uniform(0),
  exteriorShade: uniform(0),
  rimDir: uniform(new T.Vector3(50, 50, -100).normalize()),
  rimColor: uniform(new T.Color(0xbadfff)),
  rimIntensity: uniform(1.2),
  frontDir: uniform(new T.Vector3(0, 55, 150).normalize()),
  frontColor: uniform(new T.Color(0xe5f0ff)),
  frontIntensity: uniform(0.34),
  skyColor: uniform(new T.Color(0xe8f2ff)),
  groundColor: uniform(new T.Color(0xb3a396)),
  skyIntensity: uniform(1.46),
})

const _tmpDir = new T.Vector3()

export function syncStageLights(lighting, receiverSky) {
  if (!lighting) return
  STAGE_LIGHT_UNIFORMS.daylight.value = lighting.daylight ?? 0
  STAGE_LIGHT_UNIFORMS.exteriorShade.value = lighting.exteriorShade ?? 0
  if (lighting.key) {
    _tmpDir.copy(lighting.key.position).sub(lighting.key.target.position)
    if (_tmpDir.lengthSq() > 1e-6) STAGE_LIGHT_UNIFORMS.sunDir.value.copy(_tmpDir.normalize())
    STAGE_LIGHT_UNIFORMS.sunColor.value.copy(lighting.key.color)
    STAGE_LIGHT_UNIFORMS.sunIntensity.value = lighting.key.intensity
    const lum = (
      lighting.key.color.r * 0.234 +
      lighting.key.color.g * 0.658 +
      lighting.key.color.b * 0.108
    ) * lighting.key.intensity
    STAGE_LIGHT_UNIFORMS.sunGain.value = Math.max(0.45, Math.min(2.4, 0.65 + (0.35 * lum) / 2.4))
  }
  if (lighting.rim) {
    _tmpDir.copy(lighting.rim.position)
    if (_tmpDir.lengthSq() > 1e-6) STAGE_LIGHT_UNIFORMS.rimDir.value.copy(_tmpDir.normalize())
    STAGE_LIGHT_UNIFORMS.rimColor.value.copy(lighting.rim.color)
    STAGE_LIGHT_UNIFORMS.rimIntensity.value = lighting.rim.intensity
  }
  if (lighting.front) {
    _tmpDir.copy(lighting.front.position)
    if (_tmpDir.lengthSq() > 1e-6) STAGE_LIGHT_UNIFORMS.frontDir.value.copy(_tmpDir.normalize())
    STAGE_LIGHT_UNIFORMS.frontColor.value.copy(lighting.front.color)
    STAGE_LIGHT_UNIFORMS.frontIntensity.value = lighting.front.intensity
  }
  if (lighting.sky) {
    STAGE_LIGHT_UNIFORMS.skyColor.value.copy(lighting.sky.color)
    STAGE_LIGHT_UNIFORMS.groundColor.value.copy(lighting.sky.groundColor)
    // Used only by extractCombatPointLight. The irradiance subtracted there
    // includes broad environment light, beyond the physical sky's diffuse BRDF.
    STAGE_LIGHT_UNIFORMS.skyIntensity.value = receiverSky ?? lighting.sky.intensity
  }
}

const _envMeta = new WeakMap()

export function getEnvMeta(mat) {
  if (!mat) return {}
  let meta = _envMeta.get(mat)
  if (!meta) {
    meta = {}
    _envMeta.set(mat, meta)
  }
  return meta
}

export function setEnvMeta(mat, patch) {
  if (!mat) return {}
  const meta = getEnvMeta(mat)
  Object.assign(meta, patch)
  return meta
}

export function safeCopyEnvMaterial(dst, src) {
  const savedUserData = src.userData
  src.userData = {}
  try {
    dst.copy(src)
  } finally {
    src.userData = savedUserData
  }
  dst.userData = savedUserData ? {...savedUserData} : {}
  const srcMeta = _envMeta.get(src)
  if (srcMeta) _envMeta.set(dst, {...srcMeta})
  return dst
}

export function ensureEnvNodeMaterial(mat, targetType = null) {
  if (!mat) return mat
  if (mat.isNodeMaterial) {
    if (targetType === 'physical' && !mat.isMeshPhysicalNodeMaterial) {
      const phys = safeCopyEnvMaterial(new MeshPhysicalNodeMaterial(), mat)
      mat.dispose()
      return phys
    }
    return mat
  }
  let dst
  if (targetType === 'physical' || mat.isMeshPhysicalMaterial) {
    dst = new MeshPhysicalNodeMaterial()
  } else if (targetType === 'standard' || mat.isMeshStandardMaterial) {
    dst = new MeshStandardNodeMaterial()
  } else if (targetType === 'basic' || mat.isMeshBasicMaterial) {
    dst = new MeshBasicNodeMaterial()
  } else if (mat.isMeshLambertMaterial) {
    dst = new MeshLambertNodeMaterial()
  } else if (mat.isMeshPhongMaterial) {
    dst = new MeshPhongNodeMaterial()
  } else {
    return mat
  }
  return safeCopyEnvMaterial(dst, mat)
}

export function safeCloneEnvMaterial(src) {
  if (!src) return src
  if (src.isNodeMaterial) {
    return safeCopyEnvMaterial(new src.constructor(), src)
  }
  return ensureEnvNodeMaterial(src)
}

export const safeEnvMaterialColor = Fn((_, builder) => (
  builder.material?.isShadowPassMaterial ? vec4(1.0) : materialColor
))

export const safeEnvMaterialEmissive = Fn((_, builder) => (
  builder.material?.isShadowPassMaterial || !builder.material?.emissive ? vec3(0.0) : materialEmissive
))

export const safeEnvMaterialRoughness = Fn((_, builder) => (
  builder.material?.isShadowPassMaterial || builder.material?.roughness === undefined ? float(1.0) : materialRoughness
))

export const safeEnvMaterialMetalness = Fn((_, builder) => (
  builder.material?.isShadowPassMaterial || builder.material?.metalness === undefined ? float(0.0) : materialMetalness
))

export const safeEnvMaterialOpacity = Fn((_, builder) => (
  builder.material?.isShadowPassMaterial || builder.material?.opacity === undefined ? float(1.0) : materialOpacity
))

export const safeEnvMaterialNormal = Fn((_, builder) => (
  builder.material?.isShadowPassMaterial ? normalView : materialNormal
))

export function consumeEnvBaseColor(mat) {
  if (mat.colorNode) {
    let base = vec4(mat.colorNode)
    if (mat.vertexColors) {
      base = vec4(base.rgb.mul(vertexColor().rgb), base.a)
      mat.vertexColors = false
    }
    return base
  }
  let base = safeEnvMaterialColor()
  if (mat.vertexColors) {
    base = vec4(base.rgb.mul(vertexColor().rgb), base.a)
    mat.vertexColors = false
  }
  return base
}

export function getEnvBaseEmissive(mat) {
  return mat.emissiveNode ? vec3(mat.emissiveNode) : safeEnvMaterialEmissive()
}

export function getEnvBaseRoughness(mat) {
  return mat.roughnessNode ? float(mat.roughnessNode) : safeEnvMaterialRoughness()
}

export function getEnvBaseMetalness(mat) {
  return mat.metalnessNode ? float(mat.metalnessNode) : safeEnvMaterialMetalness()
}

export function getEnvBaseNormal(mat) {
  return mat.normalNode ? vec3(mat.normalNode) : safeEnvMaterialNormal()
}

export function getEnvBaseOpacity(mat) {
  return mat.opacityNode ? float(mat.opacityNode) : safeEnvMaterialOpacity()
}

export function getEnvBaseOutput(mat) {
  return mat.outputNode ? vec4(mat.outputNode) : output
}

export function chainEnvMask(mat, condNode, {shadowOnly = false} = {}) {
  const cond = bool(condNode)
  if (shadowOnly) {
    const prev = mat.maskShadowNode || mat.maskNode
    mat.maskShadowNode = prev ? bool(prev).and(cond) : cond
    return
  }
  mat.maskNode = mat.maskNode ? bool(mat.maskNode).and(cond) : cond
  if (mat.maskShadowNode) mat.maskShadowNode = bool(mat.maskShadowNode).and(cond)
}

// Wrap a plain `{value}` object or existing TSL UniformNode cleanly,
// keeping future `.value = ...` mutations live-synced to the TSL node.
const _wrappedUniform = new WeakMap()
export function asUniformNode(u) {
  if (!u) return uniform(0)
  if (u.isNode) return u
  let node = _wrappedUniform.get(u)
  if (!node) {
    node = uniform(u.value)
    const desc = Object.getOwnPropertyDescriptor(u, 'value')
    if (!desc || (desc.configurable && !desc.get)) {
      Object.defineProperty(u, 'value', {
        configurable: true,
        enumerable: true,
        get() { return node.value },
        set(v) { node.value = v },
      })
    }
    _wrappedUniform.set(u, node)
  }
  return node
}

let _dummyTex = null
export function getDummyEnvTexture() {
  if (!_dummyTex) {
    _dummyTex = new T.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1, T.RGBAFormat)
    _dummyTex.needsUpdate = true
  }
  return _dummyTex
}

export function mutableEnvTexture(tex, uvNode = null) {
  const node = uvNode !== null ? texture(tex, uvNode) : texture(tex)
  node.mergeable = false
  return node
}

const _wrappedTexture = new WeakMap()
export function asTextureNode(u, fallback = null) {
  if (!u) return mutableEnvTexture(fallback ?? getDummyEnvTexture())
  if (u.isNode) {
    u.mergeable = false
    return u
  }
  let node = _wrappedTexture.get(u)
  if (!node) {
    const fb = fallback ?? getDummyEnvTexture()
    let raw = u.value
    node = mutableEnvTexture(raw ?? fb)
    const desc = Object.getOwnPropertyDescriptor(u, 'value')
    if (!desc || (desc.configurable && !desc.get)) {
      Object.defineProperty(u, 'value', {
        configurable: true,
        enumerable: true,
        get() { return raw },
        set(v) { raw = v; node.value = v ?? fb },
      })
    }
    _wrappedTexture.set(u, node)
  }
  return node
}

// Captures real-time directional shadow mask (0..1) via MeshStandardNodeMaterial's
// official `receivedShadowNode` hook. Works identically on WebGPU and WebGL2.
export function captureEnvShadowMask(mat) {
  const meta = getEnvMeta(mat)
  if (meta.shadowMaskVar) return meta.shadowMaskVar
  const mask = float(1.0).toVar('envShadowMask')
  const prev = mat.receivedShadowNode
  mat.receivedShadowNode = Fn(([shadow]) => {
    const res = prev ? prev(shadow) : shadow
    mask.mulAssign(vec3(res).x)
    return res
  })
  meta.shadowMaskVar = mask
  return mask
}

// Isolates dynamic battlefield PointLight illumination (from battle-lights.mjs explosions,
// muzzle flashes, warp-in glow) computed by MeshStandardNodeMaterial into `output.rgb`,
// subtracting the deterministic baseline directional+hemisphere irradiance so custom-lit
// Coastal/Storm/Ocean shaders receive real-time dynamic PointLights without double-counting sun/sky.
export function extractCombatPointLight(pbrRgb, worldN, shadowMask, albedoScalar = 0.5) {
  const {sunDir, sunColor, sunIntensity, rimDir, rimColor, rimIntensity, frontDir, frontColor, frontIntensity, skyColor, groundColor, skyIntensity} = STAGE_LIGHT_UNIFORMS
  const invPi = float(1.0 / Math.PI)
  const kDiff = float(albedoScalar).mul(invPi)
  const dirKey = sunColor.mul(sunIntensity).mul(max(float(0.0), dot(worldN, sunDir))).mul(shadowMask)
  const dirRim = rimColor.mul(rimIntensity).mul(max(float(0.0), dot(worldN, rimDir)))
  const dirFront = frontColor.mul(frontIntensity).mul(max(float(0.0), dot(worldN, frontDir)))
  const hemi = mix(groundColor, skyColor, worldN.y.mul(0.5).add(0.5)).mul(skyIntensity).mul(float(albedoScalar))
  const baseline = dirKey.add(dirRim).add(dirFront).mul(kDiff).add(hemi)
  return max(vec3(0.0), pbrRgb.sub(baseline.mul(1.06)))
}

export const envHash21Tsl = Fn(([p]) => {
  return fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453))
})

export const envNoise21Tsl = Fn(([p]) => {
  const i = floor(p)
  const fRaw = fract(p)
  const f = fRaw.mul(fRaw).mul(float(3.0).sub(fRaw.mul(2.0)))
  return mix(
    mix(envHash21Tsl(i), envHash21Tsl(i.add(vec2(1.0, 0.0))), f.x),
    mix(envHash21Tsl(i.add(vec2(0.0, 1.0))), envHash21Tsl(i.add(vec2(1.0, 1.0))), f.x),
    f.y,
  )
})

export function linearFromDisplay(rgb) {
  return pow(max(vec3(0.001), rgb), vec3(2.2))
}

export function displayFromLinear(rgb) {
  return pow(max(vec3(0.0), rgb), vec3(1.0 / 2.2))
}

export function clamp01(x) {
  return clamp(x, 0.0, 1.0)
}
