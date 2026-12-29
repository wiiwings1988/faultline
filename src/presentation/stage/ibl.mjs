import * as T from 'three'
import {pmremTexture, uniform} from 'three/tsl'
import {createPMREMGenerator, isWebGPUBackend, isWebGPURenderer} from './renderer.mjs'

let _nextPmremVersion = 1

// Unified HDR PMREM environment generator for the battlefield stage.
// Matches Lighting's key/sky/rim directions and adapts sky + ground bounce to
// the active biome and weather so authored units, SC2 placeholders, industrial
// buildings, and 209 atlas props share one coherent reflection environment.

const BIOME_PROFILES = Object.freeze({
  whitebox: {
    zenith: 0xd8e8f8, horizon: 0xe6edf4, ground: 0xb6aca2,
    sun: 0xfff2e0, rim: 0xc2e2ff, sunIntensity: 3.1, skyIntensity: 1.25, groundIntensity: 0.92,
  },
  default: {
    zenith: 0x99bddb, horizon: 0xc9d4dd, ground: 0x62655a,
    sun: 0xffe4be, rim: 0xb6dcff, sunIntensity: 3.6, skyIntensity: 1.22, groundIntensity: 0.88,
  },
  volcanic: {
    zenith: 0x7e8a9c, horizon: 0xb58670, ground: 0x4b312a,
    sun: 0xffd5a6, rim: 0xaec3dc, sunIntensity: 3.3, skyIntensity: 1.05, groundIntensity: 0.92,
    ember: 0xd95620, emberIntensity: 0.62,
  },
  desert: {
    zenith: 0x8cc0ea, horizon: 0xe5d0ac, ground: 0x94683e,
    sun: 0xffe2ae, rim: 0xbce0ff, sunIntensity: 4.0, skyIntensity: 1.25, groundIntensity: 1.08,
  },
  twilight: {
    zenith: 0x6077b2, horizon: 0x8690bb, ground: 0x353b60,
    sun: 0xd8e1ff, rim: 0x92b2ff, sunIntensity: 2.9, skyIntensity: 1.02, groundIntensity: 0.96,
  },
  glacier: {
    zenith: 0xb5d8f7, horizon: 0xdcebf9, ground: 0x8ea4ba,
    sun: 0xfff4e4, rim: 0xc8e7ff, sunIntensity: 3.5, skyIntensity: 1.38, groundIntensity: 1.18,
  },
  jungle: {
    zenith: 0x96c2dc, horizon: 0xc8d5be, ground: 0x4b5e3c,
    sun: 0xffe7bc, rim: 0xb0dcc6, sunIntensity: 3.6, skyIntensity: 1.18, groundIntensity: 0.94,
  },
  badlands: {
    zenith: 0x9ebcd2, horizon: 0xd4c1a7, ground: 0x745e48,
    sun: 0xffe1b5, rim: 0xbad4e8, sunIntensity: 3.7, skyIntensity: 1.20, groundIntensity: 0.96,
  },
  orbital: {
    zenith: 0x779bc4, horizon: 0x9ab2cb, ground: 0x434d5b,
    sun: 0xeaf1ff, rim: 0x9bc6ff, sunIntensity: 3.5, skyIntensity: 1.12, groundIntensity: 0.88,
  },
  facility: {
    zenith: 0x859fb9, horizon: 0xa6b6c6, ground: 0x364254,
    sun: 0xe2eeff, rim: 0x9bbce0, sunIntensity: 3.0, skyIntensity: 1.14, groundIntensity: 0.84,
  },
  tree: {
    zenith: 0x96c2dc, horizon: 0xc8d5be, ground: 0x4b5e3c,
    sun: 0xffe7bc, rim: 0xb0dcc6, sunIntensity: 3.6, skyIntensity: 1.18, groundIntensity: 0.94,
  },
  road: {
    zenith: 0x8ea9c0, horizon: 0xbac5cf, ground: 0x5c6672,
    sun: 0xffe5c4, rim: 0xb0d0ee, sunIntensity: 3.4, skyIntensity: 1.16, groundIntensity: 0.90,
  },
})

const MAX_CACHE = 12
const tmpColor = new T.Color()
const tmpZenith = new T.Color()
const tmpHorizon = new T.Color()
const tmpGround = new T.Color()
const tmpSun = new T.Color()
const tmpToneAcc = new T.Color()
const tmpDomTone = new T.Color()
const tmpModeTone = new T.Color()

function normalizeIblWeather(w) {
  return w === 'rain' || w === 'snow' || w === 'sand' ? w : 'clear'
}

function resolveKey(settings) {
  const whitebox = settings?.scene === 'whitebox'
  const biome = whitebox ? 'whitebox' : (BIOME_PROFILES[settings?.style] ? settings.style : 'default')
  const weather = whitebox ? 'clear' : normalizeIblWeather(settings?.weather ?? 'clear')
  const labLight = !whitebox && settings?.map === 'lab' ? (settings.labLight ?? 'day') : 'day'
  return {
    key: `${biome}|${weather}|${labLight}`,
    biome,
    weather,
    daylight:!whitebox&&settings?.daylight,
    labLight,
  }
}

function computeProfileTone({biome, weather, labLight}, out) {
  const base = BIOME_PROFILES[biome] ?? BIOME_PROFILES.default
  tmpZenith.setHex(base.zenith)
  tmpHorizon.setHex(base.horizon)
  tmpGround.setHex(base.ground)
  tmpSun.setHex(base.sun)
  let sunIntensity = base.sunIntensity
  let skyIntensity = base.skyIntensity
  let groundIntensity = base.groundIntensity

  if (weather === 'rain') {
    tmpZenith.lerp(tmpColor.setHex(0x6e889d), 0.62)
    tmpHorizon.lerp(tmpColor.setHex(0x8fa4b4), 0.58)
    tmpGround.multiplyScalar(0.76)
    tmpSun.lerp(tmpColor.setHex(0xd4e6f2), 0.72)
    sunIntensity = 1.65
    skyIntensity *= 0.96
  } else if (weather === 'snow') {
    tmpZenith.lerp(tmpColor.setHex(0xc8e0f5), 0.52)
    tmpHorizon.lerp(tmpColor.setHex(0xdeebf7), 0.55)
    tmpGround.lerp(tmpColor.setHex(0x9cb1c6), 0.64)
    tmpSun.lerp(tmpColor.setHex(0xfff5e8), 0.45)
    sunIntensity = 2.45
    skyIntensity *= 1.12
    groundIntensity = Math.max(groundIntensity, 1.12)
  } else if (weather === 'sand') {
    tmpZenith.lerp(tmpColor.setHex(0xb99d7a), 0.52)
    tmpHorizon.lerp(tmpColor.setHex(0xd8b07e), 0.64)
    tmpGround.lerp(tmpColor.setHex(0x8a643d), 0.60)
    tmpSun.lerp(tmpColor.setHex(0xffd296), 0.55)
    sunIntensity = 2.5
  }

  if (labLight === 'night') {
    tmpZenith.setHex(0x527384)
    tmpHorizon.setHex(0x3e525b)
    tmpGround.setHex(0x302a26)
    tmpSun.setHex(0xb6d9ee)
    sunIntensity = 1.16
    skyIntensity = .32
    groundIntensity = .36
  } else if (labLight === 'dusk') {
    tmpZenith.setHex(0x7c97cf)
    tmpHorizon.setHex(0xe59c6c)
    tmpSun.setHex(0xffac70)
    sunIntensity = 3.4
    skyIntensity = 0.95
  } else if (labLight === 'cloud') {
    tmpZenith.setHex(0xb2cadc)
    tmpHorizon.setHex(0xcad9e5)
    tmpSun.setHex(0xdcebf7)
    sunIntensity = 1.35
    skyIntensity = 1.35
  }

  return out.setRGB(
    tmpZenith.r * skyIntensity * 0.36 + tmpHorizon.r * skyIntensity * 0.34 + tmpSun.r * sunIntensity * 0.16 + tmpGround.r * groundIntensity * 0.14,
    tmpZenith.g * skyIntensity * 0.36 + tmpHorizon.g * skyIntensity * 0.34 + tmpSun.g * sunIntensity * 0.16 + tmpGround.g * groundIntensity * 0.14,
    tmpZenith.b * skyIntensity * 0.36 + tmpHorizon.b * skyIntensity * 0.34 + tmpSun.b * sunIntensity * 0.16 + tmpGround.b * groundIntensity * 0.14,
  )
}

// The disk centre is part of the weather profile, never the time-of-day
// cache key. Rotate the lookup from this exact axis rather than rebaking.
const profileSun = [-10.2, 17.2, -7.4]
const vertical = new T.Vector3(0, 1, 0)
function sunAxis(weather, daylight) {
  return daylight && weather === 'clear' && daylight[1] !== 1450 ? daylight : profileSun
}

function bakeProfile(pmrem, {biome, weather, daylight, labLight}) {
  const base = BIOME_PROFILES[biome] ?? BIOME_PROFILES.default
  const zenith = new T.Color(base.zenith)
  const horizon = new T.Color(base.horizon)
  const ground = new T.Color(base.ground)
  const sun = new T.Color(base.sun)
  const rim = new T.Color(base.rim)
  let sunIntensity = base.sunIntensity
  let skyIntensity = base.skyIntensity
  let groundIntensity = base.groundIntensity
  const axis = sunAxis(weather, daylight)
  const radiusScale = 21 / Math.hypot(...axis)
  let sunPos = axis === profileSun ? axis : axis.map(n => n * radiusScale)

  if (weather === 'rain') {
    zenith.lerp(tmpColor.setHex(0x6e889d), 0.62)
    horizon.lerp(tmpColor.setHex(0x8fa4b4), 0.58)
    ground.multiplyScalar(0.76)
    sun.lerp(tmpColor.setHex(0xd4e6f2), 0.72)
    sunIntensity = 1.65
    skyIntensity *= 0.96
  } else if (weather === 'snow') {
    zenith.lerp(tmpColor.setHex(0xc8e0f5), 0.52)
    horizon.lerp(tmpColor.setHex(0xdeebf7), 0.55)
    ground.lerp(tmpColor.setHex(0x9cb1c6), 0.64)
    sun.lerp(tmpColor.setHex(0xfff5e8), 0.45)
    sunIntensity = 2.45
    skyIntensity *= 1.12
    groundIntensity = Math.max(groundIntensity, 1.12)
  } else if (weather === 'sand') {
    zenith.lerp(tmpColor.setHex(0xb99d7a), 0.52)
    horizon.lerp(tmpColor.setHex(0xd8b07e), 0.64)
    ground.lerp(tmpColor.setHex(0x8a643d), 0.60)
    sun.lerp(tmpColor.setHex(0xffd296), 0.55)
    sunIntensity = 2.5
  }

  if (labLight === 'night') {
    sunPos = [5, 12, -16.8]
    zenith.setHex(0x527384)
    horizon.setHex(0x3e525b)
    ground.setHex(0x302a26)
    sun.setHex(0xb6d9ee)
    rim.setHex(0x537987)
    sunIntensity = 1.16
    skyIntensity = .32
    groundIntensity = .36
  } else if (labLight === 'dusk') {
    sunPos = [15.6, 9.0, -9.3]
    zenith.setHex(0x7c97cf)
    horizon.setHex(0xe59c6c)
    sun.setHex(0xffac70)
    sunIntensity = 3.4
    skyIntensity = 0.95
  } else if (labLight === 'cloud') {
    zenith.setHex(0xb2cadc)
    horizon.setHex(0xcad9e5)
    sun.setHex(0xdcebf7)
    sunIntensity = 1.35
    skyIntensity = 1.35
  }

  const envScene = new T.Scene()
  envScene.background = horizon.clone().multiplyScalar(0.78)

  const geometries = []
  const materials = []
  const addPanel = (w, h, color, intensity, pos, lookAt = [0, 0, 0]) => {
    const geo = new T.PlaneGeometry(w, h)
    const mat = new T.MeshBasicMaterial({
      color: color.clone().multiplyScalar(intensity),
      side: T.DoubleSide,
      toneMapped: false,
    })
    const mesh = new T.Mesh(geo, mat)
    mesh.position.set(pos[0], pos[1], pos[2])
    mesh.lookAt(lookAt[0], lookAt[1], lookAt[2])
    envScene.add(mesh)
    geometries.push(geo)
    materials.push(mat)
  }

  // Broad sky dome overhead & front fill matching the 40.1 deg camera angle
  addPanel(38, 38, zenith, skyIntensity, [0, 20, 0])
  addPanel(32, 14, horizon, skyIntensity * 0.92, [0, 7, 20])
  addPanel(32, 14, horizon, skyIntensity * 0.84, [0, 7, -20])
  addPanel(32, 14, horizon, skyIntensity * 0.86, [-20, 7, 0])
  addPanel(32, 14, horizon, skyIntensity * 0.86, [20, 7, 0])

  // HDR key sun disk & soft corona aligned with Lighting.key
  addPanel(6.5, 6.5, sun, sunIntensity, sunPos)
  addPanel(14.5, 14.5, sun, sunIntensity * 0.42, [sunPos[0] * 1.05, sunPos[1] * 1.05, sunPos[2] * 1.05])

  // Opposite cool rim sky opening aligned with Lighting.rim & camera front bounce
  addPanel(16, 10, rim, weather === 'rain' ? 0.95 : 1.25, [11, 11, -17])
  addPanel(16, 9, rim, weather === 'rain' ? 0.85 : 0.72, [12, 12, 14])

  // Ground bounce plane + lower horizon skirt so downward metallic facets reflect active biome
  addPanel(44, 44, ground, groundIntensity, [0, -14, 0])
  addPanel(36, 10, ground, groundIntensity * 0.85, [0, -5, 19])
  addPanel(36, 10, ground, groundIntensity * 0.85, [0, -5, -19])

  if (base.ember && weather !== 'snow') {
    const emberColor = new T.Color(base.ember)
    addPanel(20, 8, emberColor, base.emberIntensity, [-6, -7, -14])
    addPanel(18, 7, emberColor, base.emberIntensity * 0.72, [10, -8, 10])
  }

  const target = pmrem.fromScene(envScene, 0.035)
  target.texture.pmremVersion = ++_nextPmremVersion
  for (const g of geometries) g.dispose()
  for (const m of materials) m.dispose()
  return target
}

export class BattlefieldIBL {
  #pmrem = null
  #cache = new Map()
  #resident = null
  #currentKey = null
  #currentTex = null
  #pmremNode = null
  #tintNode = null
  #envNode = null
  #source = new T.Vector3()
  #aligned = new T.Vector3()
  #yaw = new T.Quaternion()
  #tilt = new T.Quaternion()

  #alignSky(scene, direction) {
    if (!scene.environmentRotation) return
    if (!direction) {
      scene.environmentRotation.set(0, 0, 0)
      return
    }
    // Pan first, then adjust elevation in the same vertical plane. A direct
    // shortest-arc rotation rolls the horizon during the sun/moon hand-off.
    const src = this.#source
    const yaw = Math.atan2(direction.x, direction.z) - Math.atan2(src.x, src.z)
    this.#yaw.setFromAxisAngle(vertical, yaw)
    this.#aligned.copy(src).applyQuaternion(this.#yaw)
    this.#tilt.setFromUnitVectors(this.#aligned, direction)
    scene.environmentRotation.setFromQuaternion(this.#tilt.multiply(this.#yaw))
  }

  #profile(renderer, spec) {
    let target = this.#cache.get(spec.key)
    if (!target) {
      this.#pmrem ??= createPMREMGenerator(renderer)
      target = bakeProfile(this.#pmrem, spec)
    } else {
      this.#cache.delete(spec.key)
    }
    this.#cache.set(spec.key, target)
    // Both background baking and foreground changes share the same limit.
    // Keep the current profile alive even when prewarming several weather fronts.
    const limit = MAX_CACHE - (this.#resident ? 1 : 0)
    if (this.#cache.size > limit) {
      for (const [key, old] of this.#cache) {
        if (key === this.#currentKey || key === spec.key) continue
        this.#cache.delete(key)
        old.dispose()
        break
      }
    }
    return target
  }

  update(renderer, settings) {
    if (!renderer) return null
    const spec = resolveKey(settings)
    if (spec.key === this.#currentKey && this.#currentTex) return this.#currentTex
    const target = this.#profile(renderer, spec)
    if (isWebGPUBackend(renderer)) {
      // Cached bind groups (including those of hidden meshes) can still name
      // an old texture after PMREMNode.value changes. Never expose an LRU
      // entry to them. Keep the first target as the scene's permanent cube.
      if (!this.#resident) {
        this.#cache.delete(spec.key)
        this.#resident = target
      } else {
        const box = new T.Box3(new T.Vector3(), new T.Vector3())
        const levels = target.texture.mipmaps
        for (let i = 0; i < levels.length; i++) {
          box.max.set(levels[i].width, levels[i].height, 6)
          renderer.copyTextureToTexture(target.texture, this.#resident.texture, box, null, i, i)
        }
      }
    }
    this.#source.fromArray(sunAxis(spec.weather, spec.daylight)).normalize()
    this.#currentKey = spec.key
    this.#currentTex = (this.#resident ?? target).texture
    if (this.#pmremNode && this.#pmremNode.value !== this.#currentTex) {
      this.#pmremNode.value = this.#currentTex
    }
    return this.#currentTex
  }

  /**
   * Apply IBL to `scene` using a single persistent `PMREMNode` multiplied by a continuous
   * radiant-energy tint uniform so switching weather (`clear <-> rain <-> snow <-> sand`)
   * crossfades specular intensity and colour temperature seamlessly with zero extra texture
   * bindings and zero shader recompilations.
   */
  apply(renderer, scene, settings) {
    const whitebox = settings?.scene === 'whitebox'
    const blend = !whitebox ? settings?.weatherBlend : null
    let effectiveSettings = settings
    if (blend) {
      const wClear = (blend.weights.clear ?? 0) + (blend.weights.wind ?? 0)
      const wRain = blend.weights.rain ?? 0
      const wSnow = blend.weights.snow ?? 0
      const wSand = blend.weights.sand ?? 0
      let domWeather = 'clear'
      let domWeight = wClear
      if (wRain > domWeight) { domWeather = 'rain'; domWeight = wRain }
      if (wSnow > domWeight) { domWeather = 'snow'; domWeight = wSnow }
      if (wSand > domWeight) { domWeather = 'sand'; domWeight = wSand }
      if (normalizeIblWeather(settings?.weather ?? 'clear') !== domWeather) {
        effectiveSettings = {...settings, weather: domWeather}
      }
    }
    const tex = this.update(renderer, effectiveSettings)
    if (!tex || !scene) return tex
    const dc = !whitebox && settings?.map !== 'lab' ? settings?.dayCycle : null
    this.#alignSky(scene, dc && settings.keyDirection)
    if (isWebGPURenderer(renderer)) {
      if (!this.#pmremNode) {
        this.#pmremNode = pmremTexture(tex)
        this.#tintNode = uniform(new T.Color(1, 1, 1))
        this.#envNode = this.#pmremNode.mul(this.#tintNode)
      } else if (this.#pmremNode.value !== tex) {
        this.#pmremNode.value = tex
      }
      if (blend && blend.transitioning) {
        const spec = resolveKey(effectiveSettings)
        const wClear = (blend.weights.clear ?? 0) + (blend.weights.wind ?? 0)
        const wRain = blend.weights.rain ?? 0
        const wSnow = blend.weights.snow ?? 0
        const wSand = blend.weights.sand ?? 0
        computeProfileTone(spec, tmpDomTone)
        tmpToneAcc.setRGB(0, 0, 0)
        if (wClear > 0) tmpToneAcc.add(computeProfileTone({...spec, weather: 'clear'}, tmpModeTone).multiplyScalar(wClear))
        if (wRain > 0) tmpToneAcc.add(computeProfileTone({...spec, weather: 'rain'}, tmpModeTone).multiplyScalar(wRain))
        if (wSnow > 0) tmpToneAcc.add(computeProfileTone({...spec, weather: 'snow'}, tmpModeTone).multiplyScalar(wSnow))
        if (wSand > 0) tmpToneAcc.add(computeProfileTone({...spec, weather: 'sand'}, tmpModeTone).multiplyScalar(wSand))
        this.#tintNode.value.setRGB(
          T.MathUtils.clamp(tmpToneAcc.r / Math.max(1e-4, tmpDomTone.r), 0.25, 2.5),
          T.MathUtils.clamp(tmpToneAcc.g / Math.max(1e-4, tmpDomTone.g), 0.25, 2.5),
          T.MathUtils.clamp(tmpToneAcc.b / Math.max(1e-4, tmpDomTone.b), 0.25, 2.5),
        )
      } else {
        this.#tintNode.value.setRGB(1, 1, 1)
      }
      if (dc && (dc.morning > 0 || dc.dusk > 0 || dc.night > 0)) {
        const rainAmt = blend ? blend.rain : (settings?.weather === 'rain' ? (settings?.intensity ?? 0.75) : 0)
        const snowAmt = blend ? blend.snow : (settings?.weather === 'snow' ? (settings?.intensity ?? 0.75) : 0)
        const sunVis = Math.max(0.32, 1 - 0.58 * rainAmt - 0.28 * snowAmt)
        const m = dc.morning * sunVis
        const d = settings.duskGlow ?? dc.dusk * sunVis
        const n = dc.night
        const tr = (1 + .11 * m + .40 * d) * (1 - .34 * n)
        const tg = (1 + .01 * m - .06 * d) * (1 - .09 * n)
        const tb = (1 - .12 * m - .46 * d) * (1 + .34 * (settings.moonlight ?? n))
        this.#tintNode.value.setRGB(
          T.MathUtils.clamp(this.#tintNode.value.r * tr, 0.2, 2.8),
          T.MathUtils.clamp(this.#tintNode.value.g * tg, 0.2, 2.8),
          T.MathUtils.clamp(this.#tintNode.value.b * tb, 0.2, 2.8),
        )
      }
      if (scene.environment !== null) scene.environment = null
      if (scene.environmentNode !== this.#envNode) scene.environmentNode = this.#envNode
    } else if (scene.environment !== tex) {
      scene.environment = tex
    }
    return tex
  }

  /** Pre-bake one uncached weather PMREM for the current biome during idle frames. */
  prewarmNextWeather(renderer, settings) {
    if (!renderer || !settings || settings.scene === 'whitebox') return false
    const baseSpec = resolveKey(settings)
    for (const weather of ['rain', 'snow', 'sand']) {
      const key = `${baseSpec.biome}|${weather}|${baseSpec.labLight}`
      if (key === this.#currentKey || this.#cache.has(key)) continue
      this.#profile(renderer, {...baseSpec, key, weather})
      return true
    }
    return false
  }

  get texture() {
    return this.#currentTex
  }

  dispose() {
    for (const target of this.#cache.values()) target.dispose()
    this.#cache.clear()
    this.#resident?.dispose()
    this.#resident = null
    this.#pmrem?.dispose()
    this.#pmrem = null
    this.#pmremNode?.dispose?.()
    this.#pmremNode = null
    this.#tintNode = null
    this.#envNode?.dispose?.()
    this.#envNode = null
    this.#currentKey = null
    this.#currentTex = null
  }
}
