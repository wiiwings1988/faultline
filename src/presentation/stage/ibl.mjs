import * as T from 'three'
import {createPMREMGenerator} from './renderer.mjs'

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

function resolveKey(settings) {
  const whitebox = settings?.scene === 'whitebox'
  const biome = whitebox ? 'whitebox' : (BIOME_PROFILES[settings?.style] ? settings.style : 'default')
  const weather = whitebox ? 'clear' : (settings?.weather ?? 'clear')
  const labLight = !whitebox && settings?.map === 'lab' ? (settings.labLight ?? 'day') : 'day'
  return {
    key: `${biome}|${weather}|${labLight}`,
    biome,
    weather,
    labLight,
  }
}

function bakeProfile(pmrem, {biome, weather, labLight}) {
  const base = BIOME_PROFILES[biome] ?? BIOME_PROFILES.default
  const zenith = new T.Color(base.zenith)
  const horizon = new T.Color(base.horizon)
  const ground = new T.Color(base.ground)
  const sun = new T.Color(base.sun)
  const rim = new T.Color(base.rim)
  let sunIntensity = base.sunIntensity
  let skyIntensity = base.skyIntensity
  let groundIntensity = base.groundIntensity
  let sunPos = [-10.2, 17.2, -7.4]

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

  if (labLight === 'dusk') {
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
  for (const g of geometries) g.dispose()
  for (const m of materials) m.dispose()
  return target
}

export class BattlefieldIBL {
  #pmrem = null
  #cache = new Map()
  #currentKey = null
  #currentTex = null

  update(renderer, settings) {
    if (!renderer) return null
    const spec = resolveKey(settings)
    if (spec.key === this.#currentKey && this.#currentTex) return this.#currentTex
    let target = this.#cache.get(spec.key)
    if (!target) {
      if (!this.#pmrem) {
        this.#pmrem = createPMREMGenerator(renderer)
      }
      target = bakeProfile(this.#pmrem, spec)
      this.#cache.set(spec.key, target)
      if (this.#cache.size > MAX_CACHE) {
        const oldestKey = this.#cache.keys().next().value
        if (oldestKey !== spec.key) {
          this.#cache.get(oldestKey)?.dispose()
          this.#cache.delete(oldestKey)
        }
      }
    } else {
      // Refresh LRU ordering
      this.#cache.delete(spec.key)
      this.#cache.set(spec.key, target)
    }
    this.#currentKey = spec.key
    this.#currentTex = target.texture
    return this.#currentTex
  }

  get texture() {
    return this.#currentTex
  }

  dispose() {
    for (const target of this.#cache.values()) target.dispose()
    this.#cache.clear()
    this.#pmrem?.dispose()
    this.#pmrem = null
    this.#currentKey = null
    this.#currentTex = null
  }
}
