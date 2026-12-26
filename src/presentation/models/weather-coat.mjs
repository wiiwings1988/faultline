import * as T from 'three'
import {
  Fn,
  If,
  clamp,
  dot,
  float,
  length,
  max,
  min,
  mix,
  modelWorldMatrix,
  normalWorld,
  positionLocal,
  positionWorld,
  smoothstep,
  uniform,
  vec2,
  vec3,
  vec4,
} from 'three/tsl'
import {
  bwNoise21Tsl,
  consumeBaseColor,
  ensureNodeMaterial,
  getBaseEmissive,
  getBaseMetalness,
  getBaseRoughness,
  getTslMeta,
  setTslMeta,
} from './tsl-node-material.mjs'

// Shared read-only battlefield environment uniforms for units and structures.
// Keeps authored units, procedural industrial foundry models, and SC2 assets
// visually coupled to the active rain/snow weather and biome ground colour
// without leaking domain state or breaking team-colour readability.

const BIOME_GROUND_TINT = Object.freeze({
  volcanic: 0x302320,
  desert:   0x7a5634,
  twilight: 0x2c3252,
  glacier:  0x7c90a6,
  jungle:   0x38462c,
  badlands: 0x5c4b39,
  orbital:  0x394250,
  facility: 0x2c3645,
  tree:     0x38462c,
  road:     0x4c545e,
  default:  0x484944,
})

export const BATTLE_WEATHER_UNIFORMS = Object.freeze({
  uBattleWet: uniform(0),
  uBattleSnow: uniform(0),
  uBattleGroundTint: uniform(new T.Color(0x484944)),
  uBattleGroundStrength: uniform(0),
})

export function updateBattleWeather(settings, snowCover = 0) {
  const whitebox = !settings || settings.scene === 'whitebox'
  if (whitebox) {
    BATTLE_WEATHER_UNIFORMS.uBattleWet.value = 0
    BATTLE_WEATHER_UNIFORMS.uBattleSnow.value = 0
    BATTLE_WEATHER_UNIFORMS.uBattleGroundStrength.value = 0
    return
  }
  const wet = Math.max(0, Math.min(1, settings.weatherBlend
    ? settings.weatherBlend.surfaceWet
    : (settings.weather === 'rain' ? (settings.intensity ?? 0.75) : 0)))
  const snow = Math.max(0, Math.min(1, snowCover))
  const tintHex = BIOME_GROUND_TINT[settings.style] ?? BIOME_GROUND_TINT.default
  BATTLE_WEATHER_UNIFORMS.uBattleWet.value = wet
  BATTLE_WEATHER_UNIFORMS.uBattleSnow.value = snow
  BATTLE_WEATHER_UNIFORMS.uBattleGroundTint.value.setHex(tintHex)
  BATTLE_WEATHER_UNIFORMS.uBattleGroundStrength.value = 1
}

// Shadow-pass-safe per-object weather coat parameters: vec4(snowWeight, wetWeight, groundDust, structure).
// Sharing one uniform + archetype node cache lets all 80+ SC2 units and buildings reuse ~10
// compiled WebGPU pipelines instead of compiling a separate 55-76 KB Metal PSO per model!
function resolveBwParams(object, material) {
  if (material?.bwParams) return material.bwParams
  const objMat = object?.material
  if (Array.isArray(objMat)) {
    for (let i = 0; i < objMat.length; i++) {
      if (objMat[i]?.bwParams) return objMat[i].bwParams
    }
  } else if (objMat?.bwParams) {
    return objMat.bwParams
  }
  return null
}

const _bwParamsRef = uniform(new T.Vector4(0.24, 1.0, 0.0, 0.0)).onObjectUpdate(({object, material}, self) => {
  const src = resolveBwParams(object, material)
  if (src) self.value.copy(src)
  else self.value.set(0.24, 1.0, 0.0, 0.0)
})

const _bwArchetypeCache = new Map()

/**
 * Chains battlefield rain-wetness, top-surface snow dusting, and optional
 * near-ground biome dust onto any MeshStandardMaterial / MeshPhysicalMaterial / NodeMaterial.
 */
export function attachBattleWeatherCoat(
  material,
  {structure = false, snowWeight = structure ? 0.72 : 0.24, wetWeight = 1.0, groundDust = structure ? 0.42 : 0.0, archetypeKey = ''} = {},
) {
  if (!material) return material
  if (!material.isMeshStandardMaterial && !material.isMeshStandardNodeMaterial) return material
  const mat = ensureNodeMaterial(material)
  if (getTslMeta(mat).battleWeatherAttached || mat.userData?.__battleWeatherAttached) return mat
  mat.userData = {...mat.userData, __battleWeatherAttached: true}
  setTslMeta(mat, {battleWeatherAttached: true})
  mat.bwParams = new T.Vector4(snowWeight, wetWeight, groundDust, structure ? 1.0 : 0.0)

  const hasDust = groundDust > 0.001
  const needsShadowAlpha = Boolean(mat.transparent || mat.alphaTest > 0 || mat.alphaMap)
  const cacheId = archetypeKey ? `${archetypeKey}|d${hasDust ? 1 : 0}|a${needsShadowAlpha ? 1 : 0}` : ''
  if (cacheId) {
    const cached = _bwArchetypeCache.get(cacheId)
    if (cached) {
      if (mat.vertexColors) mat.vertexColors = false
      mat.colorNode = cached.colorNode
      mat.roughnessNode = cached.roughnessNode
      mat.metalnessNode = cached.metalnessNode
      return mat
    }
  }

  const baseColor = consumeBaseColor(mat)
  const baseRough = getBaseRoughness(mat)
  const baseMetal = getBaseMetalness(mat)
  const baseEmis = getBaseEmissive(mat)

  const {uBattleWet, uBattleSnow, uBattleGroundTint, uBattleGroundStrength} = BATTLE_WEATHER_UNIFORMS
  const fSnowWeight = _bwParamsRef.x
  const fWetWeight = _bwParamsRef.y
  const fGroundDust = _bwParamsRef.z
  const fTopLo = mix(float(0.62), float(0.46), _bwParamsRef.w)
  const fFrostMax = mix(float(0.42), float(0.84), _bwParamsRef.w)
  const fHasDust = float(hasDust ? 1.0 : 0.0)
  // Evaluate weather coat ONCE per fragment via shared VarNode and short-circuit completely
  // in clear weather (0 noise hashes on every unit & building when wet=snow=dust=0).
  const coatVar = Fn(() => {
    const dust = float(0.0).toVar()
    const wet = float(0.0).toVar()
    const frost = float(0.0).toVar()
    const active = max(max(uBattleWet, uBattleSnow), uBattleGroundStrength.mul(fHasDust))
    If(active.greaterThan(0.001), () => {
      const wp = positionWorld
      const wn = normalWorld
      const emisLum = dot(baseEmis, vec3(0.2126, 0.7152, 0.0722))
      const coolMask = smoothstep(0.22, 0.68, emisLum).oneMinus()
      if (hasDust) {
        If(uBattleGroundStrength.greaterThan(0.001), () => {
          const localY = positionLocal.y.mul(length(modelWorldMatrix[1].xyz))
          const baseBand = float(1.0).sub(smoothstep(0.4, 8.5, max(0.0, localY)))
          const dustPatch = float(0.55).add(bwNoise21Tsl(wp.xz.mul(0.14)).mul(0.45))
          dust.assign(baseBand.mul(dustPatch).mul(fGroundDust).mul(uBattleGroundStrength).mul(coolMask))
        })
      }
      If(uBattleWet.greaterThan(0.001), () => {
        const wetPatch = float(0.58).add(bwNoise21Tsl(wp.xz.mul(0.085).add(vec2(3.7, -5.1))).mul(0.42))
        const up = smoothstep(-0.18, 0.72, wn.y)
        wet.assign(uBattleWet.mul(fWetWeight).mul(wetPatch).mul(float(0.28).add(up.mul(0.72))).mul(coolMask))
      })
      If(uBattleSnow.greaterThan(0.001), () => {
        const drift = bwNoise21Tsl(wp.xz.mul(0.058).add(vec2(11.3, 2.7)))
          .mul(0.55)
          .add(bwNoise21Tsl(wp.xz.mul(0.19).sub(vec2(4.2, 8.9))).mul(0.45))
        const top = smoothstep(fTopLo, 0.90, wn.y.add(drift.sub(0.5).mul(0.28)))
        frost.assign(clamp(
          uBattleSnow.mul(fSnowWeight).mul(top).mul(float(0.55).add(drift.mul(0.65))),
          0.0,
          fFrostMax,
        ).mul(coolMask))
      })
    })
    return vec3(dust, wet, frost)
  })().toVar('bwCoat')

  mat.colorNode = Fn((_, builder) => {
    if (builder.material?.isShadowPassMaterial) {
      return needsShadowAlpha ? vec4(1.0, 1.0, 1.0, baseColor.a) : vec4(1.0)
    }
    const dust = coatVar.x
    const wet = coatVar.y
    const frost = coatVar.z
    const rgb = baseColor.rgb.toVar()
    if (hasDust) {
      rgb.assign(mix(rgb, uBattleGroundTint, dust))
    }
    rgb.mulAssign(float(1.0).sub(wet.mul(0.15)))
    rgb.assign(mix(rgb, vec3(0.70, 0.78, 0.87), frost))
    return vec4(rgb, baseColor.a)
  })()

  mat.roughnessNode = Fn(() => {
    const dust = coatVar.x
    const wet = coatVar.y
    const frost = coatVar.z
    const r = baseRough.toVar()
    if (hasDust) {
      r.assign(mix(r, max(r, float(0.84)), dust.mul(0.75)))
    }
    r.assign(mix(r, min(r, float(0.21)), wet.mul(0.72)))
    r.assign(mix(r, float(0.87), frost))
    return r
  })()

  mat.metalnessNode = Fn(() => {
    const frost = coatVar.z
    return baseMetal.mul(float(1.0).sub(frost.mul(0.88)))
  })()

  if (cacheId) {
    _bwArchetypeCache.set(cacheId, {
      colorNode: mat.colorNode,
      roughnessNode: mat.roughnessNode,
      metalnessNode: mat.metalnessNode,
    })
  }

  return mat
}
