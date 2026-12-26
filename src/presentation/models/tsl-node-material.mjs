import * as T from 'three'
import {
  LineBasicNodeMaterial,
  MeshBasicNodeMaterial,
  MeshLambertNodeMaterial,
  MeshPhongNodeMaterial,
  MeshPhysicalNodeMaterial,
  MeshStandardNodeMaterial,
  SpriteNodeMaterial,
} from 'three/webgpu'
import {
  Fn,
  abs,
  bool,
  dFdx,
  dFdy,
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
  positionLocal,
  positionView,
  sin,
  smoothstep,
  uniform,
  vec2,
  vec3,
  vec4,
  vertexColor,
} from 'three/tsl'

// Live stage hemisphere tint for analytic sky-reflection shaders (mercury, mirror-plate, floating-lids, erosion).
export const STAGE_HEMI_UNIFORMS = Object.freeze({
  skyColor: uniform(new T.Color(0xc8dcf4)),
  groundColor: uniform(new T.Color(0x6c6860)),
})

export function syncStageHemiLight(hemi) {
  if (!hemi) return
  if (hemi.color) STAGE_HEMI_UNIFORMS.skyColor.value.copy(hemi.color)
  if (hemi.groundColor) STAGE_HEMI_UNIFORMS.groundColor.value.copy(hemi.groundColor)
}

// WeakMap metadata for TSL material chaining so live TSL nodes / uniforms never sit inside
// material.userData (NodeMaterial.copy runs JSON.parse(JSON.stringify(source.userData))).
const _tslMeta = new WeakMap()

export function getTslMeta(mat) {
  if (!mat) return {}
  let meta = _tslMeta.get(mat)
  if (!meta) {
    meta = {}
    _tslMeta.set(mat, meta)
  }
  return meta
}

export function setTslMeta(mat, patch) {
  if (!mat) return {}
  const meta = getTslMeta(mat)
  Object.assign(meta, patch)
  return meta
}

export function safeCopyMaterial(dst, src) {
  const savedUserData = src.userData
  src.userData = {}
  try {
    dst.copy(src)
  } finally {
    src.userData = savedUserData
  }
  dst.userData = savedUserData ? {...savedUserData} : {}
  if (src.bwParams) dst.bwParams = src.bwParams
  if (src.sc2TeamColor) dst.sc2TeamColor = src.sc2TeamColor
  if (src.sc2DissolveParams) dst.sc2DissolveParams = src.sc2DissolveParams
  if (src.sc2AddEmisMap) dst.sc2AddEmisMap = src.sc2AddEmisMap
  if (src.sc2AddEmisColor) dst.sc2AddEmisColor = src.sc2AddEmisColor
  const srcMeta = _tslMeta.get(src)
  if (srcMeta) _tslMeta.set(dst, {...srcMeta})
  return dst
}

export function ensureNodeMaterial(mat, targetType = null) {
  if (!mat) return mat
  if (mat.isNodeMaterial) {
    if (targetType === 'physical' && !mat.isMeshPhysicalNodeMaterial) {
      const phys = safeCopyMaterial(new MeshPhysicalNodeMaterial(), mat)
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
  } else if (mat.isSpriteMaterial) {
    dst = new SpriteNodeMaterial()
  } else if (mat.isLineBasicMaterial) {
    dst = new LineBasicNodeMaterial()
  } else {
    return mat
  }
  return safeCopyMaterial(dst, mat)
}

export function safeCloneMaterial(src) {
  if (!src) return src
  if (src.isNodeMaterial) {
    const dst = new src.constructor()
    return safeCopyMaterial(dst, src)
  }
  return ensureNodeMaterial(src)
}

/**
 * Returns the current base color vec4 node (including vertexColor if vertexColors was true).
 * Clears `mat.vertexColors` once baked into the node graph so later hooks (snow, dust, mirror, chips)
 * never double-multiply or darken replacement albedo by vertex color.
 */
export const safeMaterialColor = Fn((_, builder) => (
  builder.material?.isShadowPassMaterial ? vec4(1.0) : materialColor
))

export const safeMaterialEmissive = Fn((_, builder) => (
  builder.material?.isShadowPassMaterial || !builder.material?.emissive ? vec3(0.0) : materialEmissive
))

export const safeMaterialRoughness = Fn((_, builder) => (
  builder.material?.isShadowPassMaterial || builder.material?.roughness === undefined ? float(1.0) : materialRoughness
))

export const safeMaterialMetalness = Fn((_, builder) => (
  builder.material?.isShadowPassMaterial || builder.material?.metalness === undefined ? float(0.0) : materialMetalness
))

export const safeMaterialOpacity = Fn((_, builder) => (
  builder.material?.isShadowPassMaterial || builder.material?.opacity === undefined ? float(1.0) : materialOpacity
))

export const safeMaterialNormal = Fn((_, builder) => (
  builder.material?.isShadowPassMaterial ? normalView : materialNormal
))

export function consumeBaseColor(mat) {
  if (mat.colorNode) {
    let base = vec4(mat.colorNode)
    if (mat.vertexColors) {
      base = vec4(base.rgb.mul(vertexColor().rgb), base.a)
      mat.vertexColors = false
    }
    return base
  }
  let base = safeMaterialColor()
  if (mat.vertexColors) {
    base = vec4(base.rgb.mul(vertexColor().rgb), base.a)
    mat.vertexColors = false
  }
  return base
}

export function getBaseEmissive(mat) {
  return mat.emissiveNode ? vec3(mat.emissiveNode) : safeMaterialEmissive()
}

export function getBaseRoughness(mat) {
  return mat.roughnessNode ? float(mat.roughnessNode) : safeMaterialRoughness()
}

export function getBaseMetalness(mat) {
  return mat.metalnessNode ? float(mat.metalnessNode) : safeMaterialMetalness()
}

export function getBaseNormal(mat) {
  return mat.normalNode ? vec3(mat.normalNode) : safeMaterialNormal()
}

export function getBaseOpacity(mat) {
  return mat.opacityNode ? float(mat.opacityNode) : safeMaterialOpacity()
}

export function getBaseOutput(mat) {
  return mat.outputNode ? vec4(mat.outputNode) : output
}

export function chainMaskNode(mat, condNode, {shadowOnly = false} = {}) {
  const cond = bool(condNode)
  if (shadowOnly) {
    const prev = mat.maskShadowNode || mat.maskNode
    mat.maskShadowNode = prev ? bool(prev).and(cond) : cond
    return
  }
  mat.maskNode = mat.maskNode ? bool(mat.maskNode).and(cond) : cond
  if (mat.maskShadowNode) {
    mat.maskShadowNode = bool(mat.maskShadowNode).and(cond)
  }
}

// Orthographic/tactical pixel-footprint normal-map anti-shimmer factor.
export function suitReliefFactor(lo = 0.16, hi = 0.52, minRelief = 0.32) {
  const suitPx = max(abs(dFdx(positionView.x)), abs(dFdy(positionView.y)))
  return mix(float(1.0), float(minRelief), smoothstep(float(lo), float(hi), suitPx))
}

// Local-space 3D hash cutout for WebGPU shadow-pass alpha-hash fade.
export function alphaHashShadowMask(coverageNode) {
  const h = fract(
    sin(dot(floor(positionLocal.mul(22.0)), vec3(12.9898, 78.233, 37.719))).mul(43758.5453),
  )
  return h.lessThan(float(coverageNode))
}

// Shared 2D value hash/noise/FBM (matches weather-coat & sc2 micro noise).
export const bwHash21Tsl = Fn(([p]) => {
  const q = fract(vec3(p.x, p.y, p.x).mul(vec3(0.1031, 0.1030, 0.0973))).toVar()
  q.addAssign(dot(q, vec3(q.y, q.z, q.x).add(33.33)))
  return fract(q.x.add(q.y).mul(q.z))
})

export const bwNoise21Tsl = Fn(([p]) => {
  const i = floor(p)
  const fRaw = fract(p)
  const f = fRaw.mul(fRaw).mul(float(3.0).sub(fRaw.mul(2.0)))
  return mix(
    mix(bwHash21Tsl(i), bwHash21Tsl(i.add(vec2(1.0, 0.0))), f.x),
    mix(bwHash21Tsl(i.add(vec2(0.0, 1.0))), bwHash21Tsl(i.add(vec2(1.0, 1.0))), f.x),
    f.y,
  )
})

export const sc2Hash21Tsl = Fn(([p]) => {
  return fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453))
})

export const sc2Noise21Tsl = Fn(([p]) => {
  const i = floor(p)
  const fRaw = fract(p)
  const f = fRaw.mul(fRaw).mul(float(3.0).sub(fRaw.mul(2.0)))
  return mix(
    mix(sc2Hash21Tsl(i), sc2Hash21Tsl(i.add(vec2(1.0, 0.0))), f.x),
    mix(sc2Hash21Tsl(i.add(vec2(0.0, 1.0))), sc2Hash21Tsl(i.add(vec2(1.0, 1.0))), f.x),
    f.y,
  )
})

export const sc2Fbm21Tsl = Fn(([p]) => {
  return sc2Noise21Tsl(p)
    .mul(0.56)
    .add(sc2Noise21Tsl(p.mul(2.37)).mul(0.30))
    .add(sc2Noise21Tsl(p.mul(5.71)).mul(0.14))
})

// Shared 3D coal noise used by Remains charred carbonisation and DeathSurface acid/eaten cutouts.
const coalCornersTsl = Fn(([cell]) => {
  const p = fract(vec4(cell, cell.add(1.0), cell.add(37.0), cell.add(38.0)).mul(0.1031)).toVar()
  p.mulAssign(p.add(33.33))
  return fract(p.mul(p.add(p)))
})

export const coalNoiseTsl = Fn(([p]) => {
  const cell = dot(floor(p), vec3(1.0, 37.0, 113.0))
  const uRaw = fract(p)
  const u = uRaw.mul(uRaw).mul(float(3.0).sub(uRaw.mul(2.0)))
  const xy = mix(coalCornersTsl(cell), coalCornersTsl(cell.add(113.0)), u.z)
  const y = mix(vec2(xy.x, xy.z), vec2(xy.y, xy.w), u.x)
  return mix(y.x, y.y, u.y)
})
