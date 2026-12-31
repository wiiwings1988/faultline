import * as T from 'three'
import {Fn, abs, clamp, float, floor, mix, select, sin, smoothstep, vec2, vec3} from 'three/tsl'
import emblemsAtlasUrl from '../../../../assets/environment/banners/01/emblems.webp'
import {displayColorForTeam, fieldAllyColorsActive, getAllyColorMode} from '../../team-palette.ts'
import {mutableEnvTexture} from './tsl-material.mjs'

const CELL = 256
const ATLAS_W = CELL * 3
const ATLAS_H = CELL

export const RACE_TO_BANNER_INDEX = Object.freeze({
  terran: 0,
  zerg: 1,
  protoss: 2,
})

const TOWN_HALL_KINDS = new Set([
  'hq',
  'sc2_command_center',
  'sc2_orbital_command',
  'sc2_planetary_fortress',
  'sc2_hatchery',
  'sc2_lair',
  'sc2_hive',
  'sc2_nexus',
])

const ALLY_CLOTH_PALETTE = [0x1e4e8c, 0x23579a, 0x1a457e, 0x275ea2]
const ENEMY_CLOTH_PALETTE = [0xb93820, 0xc54425, 0xa3321e, 0xbe4b29]
const RACE_CLOTH_UNDERTONE = [0x3d4854, 0x4b2434, 0x2b415e] // Terran steel, Zerg brood-wine, Protoss astral
const ALLY_HOIST_HEX = 0xdcc089
const ENEMY_HOIST_HEX = 0xc9935b

const atlasPixels = new Uint8Array(ATLAS_W * ATLAS_H * 4)

// Paint lightweight synchronous fallback silhouettes (R=relief, G=halo, B=mask, A=255)
// so headless Node checks and pre-decode frames always have valid data.
;(function seedFallbackAtlas() {
  for (let race = 0; race < 3; race++) {
    const ox = race * CELL
    for (let y = 0; y < CELL; y++) {
      const ny = (y / (CELL - 1)) * 2 - 1
      for (let x = 0; x < CELL; x++) {
        const nx = (x / (CELL - 1)) * 2 - 1
        const r = Math.hypot(nx, ny)
        let mask = 0
        if (race === 0) {
          const wing = Math.abs(ny + 0.08) < 0.42 - Math.abs(nx) * 0.32 && Math.abs(nx) < 0.78
          const crown = ny < -0.35 && ny > -0.78 && Math.abs(nx) < (ny + 0.82) * 0.75
          mask = wing || crown ? 255 : 0
        } else if (race === 1) {
          const ang = Math.atan2(ny, nx)
          const spiral = Math.abs(r - (0.34 + ((ang + Math.PI) / (Math.PI * 2)) * 0.34)) < 0.16
          mask = r < 0.78 && (spiral || r < 0.2) ? 255 : 0
        } else {
          const blade = Math.abs(nx) * 1.45 + Math.abs(ny) * 0.92 < 0.78 && !(Math.abs(nx) < 0.18 && Math.abs(ny) < 0.18)
          mask = blade ? 255 : 0
        }
        const idx = (y * ATLAS_W + ox + x) * 4
        atlasPixels[idx] = mask ? 210 : 0
        atlasPixels[idx + 1] = 0
        atlasPixels[idx + 2] = mask
        atlasPixels[idx + 3] = 255
      }
    }
  }
})()

const emblemTexture = new T.DataTexture(atlasPixels, ATLAS_W, ATLAS_H, T.RGBAFormat)
emblemTexture.name = 'environment.racial-banner-emblems'
emblemTexture.wrapS = T.ClampToEdgeWrapping
emblemTexture.wrapT = T.ClampToEdgeWrapping
emblemTexture.minFilter = T.LinearMipmapLinearFilter
emblemTexture.magFilter = T.LinearFilter
emblemTexture.generateMipmaps = true
emblemTexture.flipY = false
emblemTexture.colorSpace = T.NoColorSpace
emblemTexture.needsUpdate = true

let atlasBakePromise = null

async function decodeImageSource(url) {
  if (typeof createImageBitmap === 'function' && typeof fetch === 'function') {
    try {
      const res = await fetch(url)
      const blob = await res.blob()
      return await createImageBitmap(blob)
    } catch {
      // Fall back to HTMLImageElement below
    }
  }
  if (typeof Image !== 'undefined') {
    return await new Promise((resolve, reject) => {
      const img = new Image()
      img.onload = () => resolve(img)
      img.onerror = reject
      img.src = url
    })
  }
  return null
}

export function getRacialEmblemTexture() {
  return emblemTexture
}

export function ensureRacialEmblemAtlas() {
  if (typeof document === 'undefined') return Promise.resolve(emblemTexture)
  if (atlasBakePromise) return atlasBakePromise
  atlasBakePromise = (async () => {
    const img = await decodeImageSource(emblemsAtlasUrl).catch(() => null)
    if (!img) return emblemTexture

    const canvas = document.createElement('canvas')
    canvas.width = ATLAS_W
    canvas.height = ATLAS_H
    const ctx = canvas.getContext('2d', {willReadFrequently: true})
    if (!ctx) return emblemTexture

    ctx.clearRect(0, 0, ATLAS_W, ATLAS_H)
    ctx.drawImage(img, 0, 0, ATLAS_W, ATLAS_H)
    atlasPixels.set(ctx.getImageData(0, 0, ATLAS_W, ATLAS_H).data)
    if (typeof img.close === 'function') {
      try { img.close() } catch {}
    }
    emblemTexture.needsUpdate = true
    return emblemTexture
  })()
  return atlasBakePromise
}

/**
 * Shared TSL fragment evaluator for 3D wind-blown frayed war banners (`67 x 24` cloth aspect ratio).
 * Renders an unstretched 1:1 square racial emblem (`Terran` / `Zerg` / `Protoss`) on the intact hoist field,
 * flanked by subtle heraldic trim bars and woven canvas grain.
 */
export function evalRacialBannerClothTsl(vCol, vChart, vBannerRace) {
  const emblemNode = mutableEnvTexture(emblemTexture)
  return Fn(() => {
    const u = vChart.x
    const v = vChart.y
    const raceIdx = clamp(floor(vBannerRace.add(0.5)), 0.0, 2.0)

    // Physical cloth is ~67 wide x 24 tall (~2.79:1). Map a 21.1 x 21.1 square on the intact hoist field
    // (u in [0.095, 0.410], v in [0.060, 0.940]) clear of mast grommets (u < 0.05) and frayed tail tears (u > 0.51).
    const localU = u.sub(0.095).div(0.315)
    const localV = v.sub(0.060).div(0.880)
    const inBox = smoothstep(0.0, 0.025, localU)
      .mul(float(1.0).sub(smoothstep(0.975, 1.0, localU)))
      .mul(smoothstep(0.0, 0.025, localV))
      .mul(float(1.0).sub(smoothstep(0.975, 1.0, localV)))

    const atlasUv = vec2(
      raceIdx.add(clamp(localU, 0.004, 0.996)).div(3.0),
      clamp(localV, 0.004, 0.996),
    )
    const samp = emblemNode.sample(atlasUv)
    const relief = samp.r
    const halo = samp.g.mul(inBox)
    const crestMask = samp.b.mul(inBox)

    // Per-race metallic/chitinous dye gradient driven by normalized 3D sculpture relief
    const isTerran = raceIdx.lessThan(0.5)
    const isZerg = raceIdx.greaterThanEqual(0.5).and(raceIdx.lessThan(1.5))

    const inkLo = select(
      isTerran,
      vec3(0.34, 0.22, 0.09),
      select(isZerg, vec3(0.36, 0.19, 0.14), vec3(0.28, 0.26, 0.15)),
    )
    const inkHi = select(
      isTerran,
      vec3(0.98, 0.81, 0.47),
      select(isZerg, vec3(0.96, 0.87, 0.71), vec3(0.99, 0.91, 0.57)),
    )
    const emblemInk = mix(inkLo, inkHi, relief)

    // Subtle heraldic vertical border bars framing the crest field on the banner cloth
    const vMargin = smoothstep(0.08, 0.14, v).mul(float(1.0).sub(smoothstep(0.86, 0.92, v)))
    const hoistBar = float(1.0).sub(smoothstep(0.004, 0.011, abs(u.sub(0.072)))).mul(0.52)
    const flyBar = float(1.0).sub(smoothstep(0.004, 0.012, abs(u.sub(0.436)))).mul(0.44)
    const trimMask = clamp(hoistBar.add(flyBar), 0.0, 1.0).mul(vMargin)

    const weave = float(0.90).add(sin(u.mul(141.0).add(sin(v.mul(233.0)))).mul(0.09))
    const shadowedCloth = vCol.mul(float(1.0).sub(halo.mul(0.62)))
    const trimmedCloth = mix(shadowedCloth, inkHi.mul(0.82), trimMask.mul(0.48))
    // Retain slight underlying cloth mottling & lighting through the dyed crest so it breathes with fabric folds
    const dyed = mix(trimmedCloth, emblemInk.mul(float(0.82).add(weave.mul(0.20))), crestMask.mul(0.94))
    return dyed.mul(weave)
  })()
}

function normalizeRace(race) {
  return race === 'zerg' || race === 'protoss' ? race : 'terran'
}

/**
 * Resolves each flag site's faction `(raceIdx, ally, customColor)` strictly from public map starts
 * and player-visible `Frame` snapshot data (never revealing unscouted enemy spawn slots in multi-spawn Fog of War).
 */
export function resolveBannerAssignments(flagSites, {layout, frame} = {}) {
  if (!flagSites?.length) return {sig: '', list: []}

  void ensureRacialEmblemAtlas()

  const viewerTeam = frame?.viewerTeam ?? 0
  const allySet = new Set([viewerTeam, ...(frame?.allyTeams ?? [])])
  const playerRace = normalizeRace(frame?.playerRace)
  const aiRace = normalizeRace(frame?.aiRace)

  const teamRace = new Map([[viewerTeam, playerRace]])
  const teamColor = new Map()
  const allyPaletteOn = fieldAllyColorsActive()
  const allyMode = getAllyColorMode()
  if (Array.isArray(frame?.players)) {
    for (const pl of frame.players) {
      if (pl && typeof pl.team === 'number') {
        teamRace.set(pl.team, normalizeRace(pl.race))
        if (allyPaletteOn) {
          teamColor.set(pl.team, displayColorForTeam(pl.team, frame))
        } else if (typeof pl.color === 'string' && pl.color.startsWith('#')) {
          teamColor.set(pl.team, pl.color)
        }
      }
    }
  }
  if (allyPaletteOn) {
    teamColor.set(viewerTeam, displayColorForTeam(viewerTeam, frame))
    const oppTeam = viewerTeam === 0 ? 1 : 0
    if (!teamColor.has(oppTeam)) teamColor.set(oppTeam, displayColorForTeam(oppTeam, frame))
  }
  const raceForTeam = team => teamRace.get(team) ?? (allySet.has(team) ? playerRace : aiRace)

  const visibleHalls = []
  let hasVisibleAlliedHall = false
  if (Array.isArray(frame?.entities)) {
    for (const e of frame.entities) {
      if (e && e.hp > 0 && TOWN_HALL_KINDS.has(e.kind)) {
        const ally = allySet.has(e.team)
        if (ally) hasVisibleAlliedHall = true
        visibleHalls.push({
          x: e.x,
          y: e.y,
          team: e.team,
          ally,
          race: raceForTeam(e.team),
          color: teamColor.get(e.team) || '',
        })
      }
    }
  }

  const rawStarts = layout?.starts?.length
    ? layout.starts
    : (layout?.homes ?? []).map((h, idx) => ({x: h.x, y: h.y, team: typeof h.team === 'number' ? h.team : idx}))

  const anchors = []
  const matchedHalls = new Set()

  for (const s of rawStarts) {
    let nearHall = null
    let bestD = 380
    for (const th of visibleHalls) {
      const d = Math.hypot(th.x - s.x, th.y - s.y)
      if (d <= bestD) {
        bestD = d
        nearHall = th
      }
    }
    if (nearHall) {
      matchedHalls.add(nearHall)
      anchors.push(nearHall)
    } else if (hasVisibleAlliedHall) {
      // Unscouted start slot in Fog of War: since all allied bases are visible in `frame.entities`,
      // any start without an allied base is opposing/non-allied — assign uniformly without leaking which slot spawned.
      anchors.push({
        x: s.x,
        y: s.y,
        team: viewerTeam === 0 ? 1 : 0,
        ally: false,
        race: aiRace,
        color: '',
      })
    } else {
      const fallbackTeam = typeof s.team === 'number' ? s.team : 0
      const ally = allySet.has(fallbackTeam)
      anchors.push({
        x: s.x,
        y: s.y,
        team: fallbackTeam,
        ally,
        race: raceForTeam(fallbackTeam),
        color: teamColor.get(fallbackTeam) || '',
      })
    }
  }

  // Also include visible expansion town halls outside initial start spots so captured expansions claim nearby flags
  for (const th of visibleHalls) {
    if (!matchedHalls.has(th)) anchors.push(th)
  }

  const list = []
  let sig = ''
  for (let i = 0; i < flagSites.length; i++) {
    const f = flagSites[i]
    const fx = f.x
    const fz = f.z ?? f.y ?? 0
    let pick = null
    let bestDist = Infinity
    for (const a of anchors) {
      const d = Math.hypot(fx - a.x, fz - a.y)
      if (d < bestDist) {
        bestDist = d
        pick = a
      }
    }
    const ally = pick ? pick.ally : i % 2 === 0
    const race = pick ? pick.race : (ally ? playerRace : aiRace)
    const raceIdx = RACE_TO_BANNER_INDEX[race] ?? 0
    const color = pick?.color || (allyPaletteOn ? displayColorForTeam(ally ? viewerTeam : (viewerTeam === 0 ? 1 : 0), frame) : '')
    list.push({ally, race, raceIdx, color})
    sig += `${i ? '|' : ''}${allyMode}:${ally ? 1 : 0}:${raceIdx}:${color}`
  }

  return {sig, list}
}

const _clothTmp = new T.Color()
const _undertoneTmp = new T.Color()
const _hoistTmp = new T.Color()
const _weatheredDark = new T.Color(0x1b2026)

/**
 * Updates vertex `color` and `bannerRace` buffers in-place for recorded flag vertex slices.
 */
export function applyBannerAssignments(geometry, flagRecords, assignments) {
  if (!geometry || !flagRecords?.length || !assignments?.length) return
  const colorAttr = geometry.getAttribute('color')
  const raceAttr = geometry.getAttribute('bannerRace')
  if (!colorAttr || !raceAttr) return

  const cArr = colorAttr.array
  const rArr = raceAttr.array

  for (let idx = 0; idx < flagRecords.length; idx++) {
    const rec = flagRecords[idx]
    const assign = assignments[idx] ?? assignments[0]
    const palette = assign.ally ? ALLY_CLOTH_PALETTE : ENEMY_CLOTH_PALETTE
    if (assign.color) {
      _clothTmp.set(assign.color).lerp(_weatheredDark, 0.28)
    } else {
      _clothTmp.setHex(palette[rec.variant % palette.length])
    }
    _undertoneTmp.setHex(RACE_CLOTH_UNDERTONE[assign.raceIdx] ?? RACE_CLOTH_UNDERTONE[0])
    _clothTmp.lerp(_undertoneTmp, 0.14)
    _hoistTmp.setHex(assign.ally ? ALLY_HOIST_HEX : ENEMY_HOIST_HEX)

    const {start, count, hoist, shades} = rec
    for (let k = 0; k < count; k++) {
      const v = start + k
      const shade = shades[k]
      const src = hoist[k] ? _hoistTmp : _clothTmp
      cArr[v * 3] = src.r * shade
      cArr[v * 3 + 1] = src.g * shade
      cArr[v * 3 + 2] = src.b * shade
      rArr[v] = assign.raceIdx
    }
  }

  colorAttr.needsUpdate = true
  raceAttr.needsUpdate = true
}
