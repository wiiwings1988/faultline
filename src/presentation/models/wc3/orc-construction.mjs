// PLACEHOLDER_WC3. Procedural Horde construction scaffolding, rawhide tarps,
// ground-fitted earth apron and lifecycle bursts sharing the stage clock,
// lighting, weather coat and real shadow pass (no PointLights or emitters).
import * as T from 'three'
import {RENDER_ORDER} from '../../render-order.mjs'
import {attachBattleWeatherCoat} from '../weather-coat.mjs'

const TAU = Math.PI * 2
const Y_AXIS = new T.Vector3(0, 1, 0)
const ENTRY_SECONDS = 0.92
const UPGRADE_KICK_SECONDS = 0.85
const FINISH_SECONDS = 1.05
const CANCEL_SECONDS = 0.85

const TEAM_WARPAINT = [
  [0x2b6dff, 0x163b96],
  [0xd92b18, 0x7c140a],
  [0xc7963b, 0x6f4f19],
]

// Tailored per-building framing so compact bunkers, tall narrow watchtowers,
// ritual totems and three-tier town halls each get proportional outer rigs.
const ORC_PROFILES = Object.freeze({
  ogre: {bays: 10, tarps: 5, lean: 0.25, pad: 1.03, ember: 0.85, tiers: 2},
  ostr: {bays: 10, tarps: 5, lean: 0.23, pad: 1.04, ember: 0.95, tiers: 3},
  ofrt: {bays: 10, tarps: 5, lean: 0.22, pad: 1.05, ember: 1.00, tiers: 3},
  obar: {bays: 8,  tarps: 4, lean: 0.26, pad: 1.02, ember: 0.72, tiers: 2},
  ofor: {bays: 8,  tarps: 4, lean: 0.24, pad: 1.03, ember: 1.00, tiers: 2},
  oalt: {bays: 8,  tarps: 4, lean: 0.25, pad: 1.03, ember: 0.88, tiers: 2},
  obea: {bays: 8,  tarps: 4, lean: 0.27, pad: 1.01, ember: 0.52, tiers: 2},
  osld: {bays: 8,  tarps: 4, lean: 0.22, pad: 1.03, ember: 0.68, tiers: 3},
  otto: {bays: 8,  tarps: 4, lean: 0.23, pad: 1.03, ember: 0.58, tiers: 2},
  ovln: {bays: 8,  tarps: 4, lean: 0.26, pad: 1.02, ember: 0.76, tiers: 2},
  otrb: {bays: 6,  tarps: 3, lean: 0.32, pad: 1.05, ember: 0.48, tiers: 1},
  owtw: {bays: 6,  tarps: 3, lean: 0.14, pad: 1.06, ember: 0.45, tiers: 3},
})

const DEFAULT_PROFILE = Object.freeze({bays: 8, tarps: 4, lean: 0.25, pad: 1.03, ember: 0.65, tiers: 2})

const _a = new T.Vector3()
const _b = new T.Vector3()
const _c = new T.Vector3()
const _axis = new T.Vector3()
const _q = new T.Quaternion()
const _s = new T.Vector3()
const _m = new T.Matrix4()
const _col = new T.Color()
const _euler = new T.Euler()

const COLOR_DUST = new T.Color(0xc89d6c)
const COLOR_EARTH = new T.Color(0x8e633d)
const COLOR_SMOKE = new T.Color(0x4b3b30)
const COLOR_EMBER = new T.Color(0xff7d29)

export function isOrcBuildingSpec(spec) {
  return Boolean(spec?.building && !spec.neutral && spec.race === 'wc_orc')
}

function detHash(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return x - Math.floor(x)
}

function fallbackDataTexture(size, fillFn) {
  const data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4
      fillFn(x / (size - 1), y / (size - 1), data, i)
    }
  }
  const tex = new T.DataTexture(data, size, size, T.RGBAFormat)
  tex.needsUpdate = true
  return tex
}

function createHideTexture(team) {
  const [primaryHex, darkHex] = TEAM_WARPAINT[team] ?? TEAM_WARPAINT[2]
  const primary = new T.Color(primaryHex)
  const dark = new T.Color(darkHex)
  if (typeof document === 'undefined') {
    return fallbackDataTexture(64, (u, v, out, i) => {
      const ragged = 0.08 + 0.06 * Math.sin(u * 29) * Math.cos(u * 13)
      if (v < ragged) {
        out[i + 3] = 0
        return
      }
      const band = v > 0.54 && v < 0.72
      out[i] = band ? Math.round(primary.r * 215) : 158
      out[i + 1] = band ? Math.round(primary.g * 215) : 114
      out[i + 2] = band ? Math.round(primary.b * 215) : 72
      out[i + 3] = 255
    })
  }
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const g = canvas.getContext('2d')
  const base = g.createLinearGradient(0, 0, 0, size)
  base.addColorStop(0, '#7d5636')
  base.addColorStop(0.35, '#a8794d')
  base.addColorStop(0.76, '#8f633c')
  base.addColorStop(1, '#5d3e25')
  g.fillStyle = base
  g.fillRect(0, 0, size, size)

  // Patchwork rawhide grain and dark stitched leather seams.
  for (let i = 0; i < 64; i++) {
    const x = detHash(i * 3.1) * size
    const y = detHash(i * 7.7) * size
    const r = 6 + detHash(i * 5.3) * 18
    g.fillStyle = i % 2 ? 'rgba(66,40,22,0.16)' : 'rgba(205,162,110,0.14)'
    g.beginPath()
    g.arc(x, y, r, 0, TAU)
    g.fill()
  }
  g.strokeStyle = 'rgba(42,25,14,0.58)'
  g.lineWidth = 2
  for (const sx of [38, 88]) {
    g.beginPath()
    g.moveTo(sx, 6)
    g.lineTo(sx + 4, size - 14)
    g.stroke()
    for (let y = 12; y < size - 18; y += 11) {
      g.beginPath()
      g.moveTo(sx - 4, y)
      g.lineTo(sx + 7, y + 3)
      g.stroke()
    }
  }

  // Clan warpaint band & Horde tooth chevrons across the hide curtain.
  const pCss = `rgb(${Math.round(primary.r * 255)},${Math.round(primary.g * 255)},${Math.round(primary.b * 255)})`
  const dCss = `rgb(${Math.round(dark.r * 255)},${Math.round(dark.g * 255)},${Math.round(dark.b * 255)})`
  g.globalAlpha = 0.76
  g.fillStyle = dCss
  g.fillRect(0, 30, size, 26)
  g.fillStyle = pCss
  g.fillRect(0, 34, size, 16)
  g.beginPath()
  for (let x = 8; x < size - 8; x += 24) {
    g.moveTo(x, 50)
    g.lineTo(x + 10, 70)
    g.lineTo(x + 20, 50)
  }
  g.fill()
  g.globalAlpha = 1

  // Top grommet holes & tattered bottom rawhide fringe (alpha-tested).
  g.globalCompositeOperation = 'destination-out'
  g.beginPath()
  g.moveTo(0, size)
  for (let x = 0; x <= size; x += 8) {
    const notch = 6 + (detHash(x * 1.9) * 13)
    g.lineTo(x, size - notch)
  }
  g.lineTo(size, size)
  g.closePath()
  g.fill()
  g.globalCompositeOperation = 'source-over'

  const tex = new T.CanvasTexture(canvas)
  tex.colorSpace = T.SRGBColorSpace
  return tex
}

function createApronTexture() {
  if (typeof document === 'undefined') {
    return fallbackDataTexture(64, (u, v, out, i) => {
      const dx = u * 2 - 1, dz = v * 2 - 1
      const d = Math.hypot(dx, dz)
      const a = Math.max(0, 1 - T.MathUtils.smoothstep(d, 0.55, 0.96))
      out[i] = 74
      out[i + 1] = 48
      out[i + 2] = 28
      out[i + 3] = Math.round(a * 210)
    })
  }
  const size = 256
  const half = size * 0.5
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const g = canvas.getContext('2d')

  // Churned red-ochre construction dirt, trench ring and woodchip scatter.
  const base = g.createRadialGradient(half, half, 12, half, half, half - 8)
  base.addColorStop(0, 'rgba(38,24,14,0.82)')
  base.addColorStop(0.52, 'rgba(68,44,26,0.74)')
  base.addColorStop(0.76, 'rgba(92,60,35,0.48)')
  base.addColorStop(0.92, 'rgba(72,47,28,0.14)')
  base.addColorStop(1, 'rgba(58,38,22,0)')
  g.fillStyle = base
  g.fillRect(0, 0, size, size)

  // Irregular dug trench patches and trampled mud lobes around the stake line.
  for (let i = 0; i < 42; i++) {
    const ang = (i / 42) * TAU + detHash(i * 4.7) * 0.2
    const rad = (0.42 + detHash(i * 9.1) * 0.34) * (half - 16)
    const x = half + Math.cos(ang) * rad
    const y = half + Math.sin(ang) * rad
    const rx = 8 + detHash(i * 2.3) * 16
    const ry = 5 + detHash(i * 6.1) * 11
    g.save()
    g.translate(x, y)
    g.rotate(ang + 0.6)
    g.fillStyle = i % 3 === 0 ? 'rgba(26,16,10,0.34)' : 'rgba(116,79,46,0.24)'
    g.beginPath()
    g.ellipse(0, 0, rx, ry, 0, 0, TAU)
    g.fill()
    g.restore()
  }

  // Scattered pale woodchips & stone grit inside the work ring.
  for (let i = 0; i < 56; i++) {
    const ang = detHash(i * 11.3) * TAU
    const rad = (0.34 + detHash(i * 5.9) * 0.44) * (half - 18)
    const x = half + Math.cos(ang) * rad
    const y = half + Math.sin(ang) * rad
    g.save()
    g.translate(x, y)
    g.rotate(detHash(i * 3.7) * Math.PI)
    g.fillStyle = i % 4 === 0 ? 'rgba(142,126,108,0.42)' : 'rgba(182,135,84,0.46)'
    g.fillRect(-3, -1.1, 6, 2.2)
    g.restore()
  }

  // Guarantee zero UV border bleed on terrain slopes.
  g.globalCompositeOperation = 'destination-in'
  const mask = g.createRadialGradient(half, half, half * 0.54, half, half, half - 6)
  mask.addColorStop(0, 'rgba(255,255,255,1)')
  mask.addColorStop(0.82, 'rgba(255,255,255,0.72)')
  mask.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = mask
  g.fillRect(0, 0, size, size)
  g.clearRect(0, 0, size, 3)
  g.clearRect(0, size - 3, size, 3)
  g.clearRect(0, 0, 3, size)
  g.clearRect(size - 3, 0, 3, size)

  const tex = new T.CanvasTexture(canvas)
  tex.colorSpace = T.SRGBColorSpace
  tex.wrapS = tex.wrapT = T.ClampToEdgeWrapping
  return tex
}

function createPuffTexture() {
  if (typeof document === 'undefined') {
    return fallbackDataTexture(32, (u, v, out, i) => {
      const d = Math.hypot(u * 2 - 1, v * 2 - 1)
      const a = Math.max(0, 1 - T.MathUtils.smoothstep(d, 0.15, 0.95))
      out[i] = out[i + 1] = out[i + 2] = 255
      out[i + 3] = Math.round(a * a * 220)
    })
  }
  const size = 96
  const c = size * 0.5
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const g = canvas.getContext('2d')
  const grad = g.createRadialGradient(c, c, 2, c, c, c - 2)
  grad.addColorStop(0, 'rgba(255,250,240,0.92)')
  grad.addColorStop(0.34, 'rgba(242,226,205,0.62)')
  grad.addColorStop(0.68, 'rgba(210,188,162,0.22)')
  grad.addColorStop(1, 'rgba(180,156,132,0)')
  g.fillStyle = grad
  g.fillRect(0, 0, size, size)
  const tex = new T.CanvasTexture(canvas)
  tex.colorSpace = T.SRGBColorSpace
  return tex
}

export class OrcConstructionAssets {
  tarpMaterials = new Map()
  hideTextures = new Map()

  constructor() {
    this.timberGeo = new T.CylinderGeometry(0.46, 0.74, 1, 6)
    this.bandGeo = new T.CylinderGeometry(0.58, 0.62, 1, 6)
    this.puffGeo = new T.PlaneGeometry(1, 1)
    this.apronTex = createApronTexture()
    this.puffTex = createPuffTexture()

    this.timberMat = attachBattleWeatherCoat(
      new T.MeshStandardMaterial({color: 0x825536, roughness: 0.93, metalness: 0.04}),
      {structure: true, archetypeKey: 'wc3_orc_scaffold_timber'},
    )
    this.accentMat = attachBattleWeatherCoat(
      new T.MeshStandardMaterial({color: 0x3f332b, roughness: 0.79, metalness: 0.26}),
      {structure: true, archetypeKey: 'wc3_orc_scaffold_iron'},
    )
    this.puffMat = new T.MeshBasicMaterial({
      map: this.puffTex,
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      toneMapped: false,
    })
  }

  tarpMaterial(team = 2) {
    const key = team ?? 2
    if (!this.tarpMaterials.has(key)) {
      const tex = createHideTexture(key)
      this.hideTextures.set(key, tex)
      const mat = attachBattleWeatherCoat(
        new T.MeshStandardMaterial({
          map: tex,
          roughness: 0.91,
          metalness: 0.03,
          alphaTest: 0.22,
          side: T.DoubleSide,
        }),
        {structure: true, archetypeKey: 'wc3_orc_scaffold_hide'},
      )
      this.tarpMaterials.set(key, mat)
    }
    return this.tarpMaterials.get(key)
  }

  dispose() {
    this.timberGeo.dispose()
    this.bandGeo.dispose()
    this.puffGeo.dispose()
    this.apronTex.dispose()
    this.puffTex.dispose()
    this.timberMat.dispose()
    this.accentMat.dispose()
    this.puffMat.dispose()
    for (const tex of this.hideTextures.values()) tex.dispose()
    for (const mat of this.tarpMaterials.values()) mat.dispose()
    this.hideTextures.clear()
    this.tarpMaterials.clear()
  }
}

function sampleLocalGround(fit, x, z, rootScale) {
  if (!fit) return 0
  const [wx, wy, wz, yaw, sample] = fit
  if (typeof sample !== 'function') return 0
  const c = Math.cos(yaw), s = Math.sin(yaw)
  const sx = x * rootScale.x, sz = z * rootScale.z
  return (sample(wx + c * sx + s * sz, wz + c * sz - s * sx) - wy) / Math.max(0.001, rootScale.y)
}

function setSegmentMatrix(mesh, index, ax, ay, az, bx, by, bz, radiusA, radiusB = radiusA) {
  _a.set(ax, ay, az)
  _b.set(bx, by, bz)
  _axis.subVectors(_b, _a)
  const len = Math.max(0.001, _axis.length())
  _c.addVectors(_a, _b).multiplyScalar(0.5)
  _q.setFromUnitVectors(Y_AXIS, _axis.multiplyScalar(1 / len))
  const r = (radiusA + radiusB) * 0.5
  _s.set(r, len, r)
  _m.compose(_c, _q, _s)
  mesh.setMatrixAt(index, _m)
}

/**
 * Full-lifecycle Horde construction site rig:
 * - survey (`started === false`): staked perimeter pegs & layout cords
 * - entry (`started: false -> true` / initial dive): stake-slam, dust wave & earth apron
 * - working (`0 <= build < 1` or `evolving`): A-frame palisade logs, wind-rippled rawhide
 *   tarps, rhythmic Peon hammer jolts, gravity-settling woodchips & hearth smoke wisps
 * - finishing (`build -> 1` or upgrade complete): tarp drop, pole retraction & radial dust
 * - cancelling / collapse: inward/outward timber drop, settling splinters & dust settle
 */
export class OrcConstructionRig {
  group = new T.Group()
  mode = 'idle'
  entryAt = -1
  upgradeAt = -1
  finishAt = -1
  cancelAt = -1
  lastProgress = 0
  lastEvolving = false
  #apronDirty = true
  #torchLocal = new T.Vector3()
  #hasTorch = false

  constructor(body, assets, spec, bounds, team = 2) {
    this.body = body
    this.assets = assets
    this.spec = spec
    this.team = team
    this.seed = (body.entity?.id ?? 1) * 1.6180339
    this.profile = ORC_PROFILES[spec.rawcode] ?? DEFAULT_PROFILE
    this.fitSnapshot = body.lastFit ?? null

    const r = Math.max(12, spec.r ?? 36)
    this.cx = bounds?.centerX ?? 0
    this.cz = bounds?.centerZ ?? 0
    this.rx = Math.max(r * 0.86, (bounds?.halfX ?? r)) * this.profile.pad
    this.rz = Math.max(r * 0.86, (bounds?.halfZ ?? r)) * this.profile.pad
    this.height = Math.max(24, (bounds ? bounds.maxY - Math.max(-6, bounds.minY) : r * 1.6))
    this.radius = Math.min(this.rx, this.rz)

    this.bays = []
    const n = this.profile.bays
    for (let i = 0; i < n; i++) {
      // Offset angles so front 3/4 doorway stays open and readable at -45 deg yaw.
      const a = ((i + 0.5) / n) * TAU + (detHash(i * 5.1 + this.seed) - 0.5) * 0.14
      const ca = Math.cos(a), sa = Math.sin(a)
      const jitter = 0.96 + detHash(i * 9.7 + this.seed) * 0.08
      const x = this.cx + ca * this.rx * jitter
      const z = this.cz + sa * this.rz * jitter
      const pegDist = 1.18 + detHash(i * 3.3) * 0.07
      const px = this.cx + ca * this.rx * pegDist
      const pz = this.cz + sa * this.rz * pegDist
      this.bays.push({i, a, ca, sa, x, z, px, pz, topX: x, topY: 0, topZ: z, baseY: 0, pegY: 0})
    }

    // Batch 1: Hewn timber poles, diagonal braces, horizontal ledgers, ground pegs & woodchips.
    this.maxTimber = n * 4 + 12
    this.timber = new T.InstancedMesh(assets.timberGeo, assets.timberMat, this.maxTimber)
    this.timber.instanceMatrix.setUsage(T.DynamicDrawUsage)
    this.timber.castShadow = this.timber.receiveShadow = true
    this.timber.count = 0
    this.group.add(this.timber)

    // Batch 2: Iron/rope lashing collars, stake caps & taut guy-ropes.
    this.maxAccent = n * 3 + 4
    this.accent = new T.InstancedMesh(assets.bandGeo, assets.accentMat, this.maxAccent)
    this.accent.instanceMatrix.setUsage(T.DynamicDrawUsage)
    this.accent.castShadow = this.accent.receiveShadow = true
    this.accent.count = 0
    this.group.add(this.accent)

    // Mesh 3: Stretched clan rawhide tarps across alternating scaffold bays (3 cols x 2 rows per tarp).
    this.tarpPairs = []
    const step = Math.max(1, Math.floor(n / this.profile.tarps))
    for (let t = 0; t < this.profile.tarps; t++) {
      const aIdx = (t * step) % n
      const bIdx = (aIdx + 1) % n
      this.tarpPairs.push([aIdx, bIdx])
    }
    const cols = 3, rows = 2
    const vertsPerTarp = (cols + 1) * (rows + 1)
    const trisPerTarp = cols * rows * 2
    this.tarpCols = cols
    this.tarpRows = rows
    this.tarpPos = new Float32Array(this.tarpPairs.length * vertsPerTarp * 3)
    const tarpUv = new Float32Array(this.tarpPairs.length * vertsPerTarp * 2)
    const tarpIdx = []
    for (let t = 0; t < this.tarpPairs.length; t++) {
      const vBase = t * vertsPerTarp
      for (let rIdx = 0; rIdx <= rows; rIdx++) {
        for (let cIdx = 0; cIdx <= cols; cIdx++) {
          const k = vBase + rIdx * (cols + 1) + cIdx
          tarpUv[k * 2] = cIdx / cols
          tarpUv[k * 2 + 1] = 1 - rIdx / rows
        }
      }
      for (let rIdx = 0; rIdx < rows; rIdx++) {
        for (let cIdx = 0; cIdx < cols; cIdx++) {
          const i0 = vBase + rIdx * (cols + 1) + cIdx
          const i1 = i0 + 1
          const i2 = i0 + (cols + 1)
          const i3 = i2 + 1
          tarpIdx.push(i0, i2, i1, i1, i2, i3)
        }
      }
    }
    this.tarpGeo = new T.BufferGeometry()
    this.tarpGeo.setAttribute('position', new T.BufferAttribute(this.tarpPos, 3).setUsage(T.DynamicDrawUsage))
    this.tarpGeo.setAttribute('uv', new T.BufferAttribute(tarpUv, 2))
    this.tarpGeo.setIndex(tarpIdx)
    this.tarpGeo.setDrawRange(0, trisPerTarp * 3 * this.tarpPairs.length)
    this.tarpMesh = new T.Mesh(this.tarpGeo, assets.tarpMaterial(team))
    this.tarpMesh.castShadow = this.tarpMesh.receiveShadow = true
    this.tarpMesh.visible = false
    this.group.add(this.tarpMesh)

    // Mesh 4: Terrain-conforming dug-earth & woodchip construction apron.
    const apronW = Math.max(this.rx, this.rz) * 2.48
    this.apronGeo = new T.PlaneGeometry(apronW, apronW, 16, 16).rotateX(-Math.PI / 2)
    this.apronMat = new T.MeshBasicMaterial({
      map: assets.apronTex,
      transparent: true,
      depthWrite: false,
      opacity: 0,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -3,
    })
    this.apronMesh = new T.Mesh(this.apronGeo, this.apronMat)
    this.apronMesh.position.set(this.cx, 0.36, this.cz)
    this.apronMesh.renderOrder = RENDER_ORDER.GROUND_DECAL
    this.apronMesh.userData.skipRemains = true
    this.apronMesh.visible = false
    this.group.add(this.apronMesh)

    // Batch 5: Low-count deterministic dust kicks, hearth smoke & ember glints (max 14).
    this.maxPuffs = 14
    this.puffs = new T.InstancedMesh(assets.puffGeo, assets.puffMat, this.maxPuffs)
    this.puffs.instanceMatrix.setUsage(T.DynamicDrawUsage)
    this.puffs.instanceColor = new T.InstancedBufferAttribute(new Float32Array(this.maxPuffs * 3), 3)
    this.puffs.instanceColor.setUsage(T.DynamicDrawUsage)
    this.puffs.renderOrder = RENDER_ORDER.VFX_SMOKE
    this.puffs.castShadow = this.puffs.receiveShadow = false
    this.puffs.frustumCulled = false
    this.puffs.count = 0
    this.puffs.visible = false
    this.group.add(this.puffs)

    this.group.userData.skipRemains = true
    body.root.add(this.group)
  }

  fitGround() {
    this.fitSnapshot = this.body?.lastFit ?? this.fitSnapshot
    this.#apronDirty = true
  }

  groundAt(x, z) {
    const scale = this.body?.root?.scale ?? _s.set(1, 1, 1)
    return sampleLocalGround(this.body?.lastFit ?? this.fitSnapshot, x, z, scale)
  }

  #syncApronRelief() {
    if (!this.#apronDirty) return
    this.#apronDirty = false
    const pos = this.apronGeo.attributes.position
    for (let i = 0; i < pos.count; i++) {
      const lx = this.cx + pos.getX(i)
      const lz = this.cz + pos.getZ(i)
      pos.setY(i, this.groundAt(lx, lz))
    }
    pos.needsUpdate = true
    this.apronGeo.computeBoundingSphere()
  }

  triggerEntry(time) {
    if (this.entryAt < 0 || time < this.entryAt - 0.05) this.entryAt = time
  }

  triggerUpgrade(time) {
    if (this.upgradeAt < 0 || time < this.upgradeAt - 0.05) this.upgradeAt = time
  }

  startCompletion(time, fromUpgrade = false) {
    this.mode = 'finishing'
    this.finishAt = time
    this.lastProgress = 1
    this.lastEvolving = fromUpgrade
  }

  startCancel(time, progress = this.lastProgress, evolving = this.lastEvolving) {
    this.mode = 'cancelling'
    this.cancelAt = time
    this.lastProgress = Math.max(0.14, T.MathUtils.clamp(progress, 0, 1))
    this.lastEvolving = evolving
  }

  lightAnchor(out) {
    if (!this.#hasTorch || !this.group.visible) return false
    out.copy(this.#torchLocal)
    this.group.localToWorld(out)
    return true
  }

  updateSurvey(time) {
    this.mode = 'survey'
    this.#hasTorch = false
    this.#syncApronRelief()
    let tCount = 0, aCount = 0
    const pegR = Math.max(0.65, this.radius * 0.028)
    const pegH = Math.max(5.5, this.radius * 0.16)
    const pulse = 0.94 + 0.06 * Math.sin(time * 3.4 + this.seed)

    for (let i = 0; i < this.bays.length; i++) {
      const bay = this.bays[i]
      bay.baseY = this.groundAt(bay.x, bay.z)
      const topX = bay.x + bay.ca * pegH * 0.18
      const topZ = bay.z + bay.sa * pegH * 0.18
      const topY = bay.baseY + pegH * pulse
      bay.topX = topX
      bay.topY = topY
      bay.topZ = topZ
      setSegmentMatrix(this.timber, tCount++, bay.x, bay.baseY - 0.8, bay.z, topX, topY, topZ, pegR)
      setSegmentMatrix(this.accent, aCount++,
        bay.x + bay.ca * pegH * 0.12, bay.baseY + pegH * 0.68, bay.z + bay.sa * pegH * 0.12,
        topX, topY + pegR * 0.5, topZ, pegR * 1.24)
    }
    for (let i = 0; i < this.bays.length; i++) {
      const cur = this.bays[i]
      const nxt = this.bays[(i + 1) % this.bays.length]
      if (aCount < this.maxAccent) {
        setSegmentMatrix(this.accent, aCount++,
          cur.x, cur.baseY + pegH * 0.52, cur.z,
          nxt.x, nxt.baseY + pegH * 0.52, nxt.z,
          pegR * 0.34)
      }
    }

    this.timber.count = tCount
    this.accent.count = aCount
    this.#flushBatches(0, 0.24, 0.84)
    this.tarpMesh.visible = false
  }

  updateWorking(progress, time, wind, evolving = false, halted = false) {
    this.mode = 'working'
    const p = T.MathUtils.clamp(progress, 0, 1)
    if (evolving && !this.lastEvolving) this.triggerUpgrade(time)
    this.lastProgress = p
    this.lastEvolving = evolving
    this.#syncApronRelief()

    const entryAge = this.entryAt >= 0 ? Math.max(0, time - this.entryAt) : 99
    const entryT = T.MathUtils.clamp(entryAge / ENTRY_SECONDS, 0, 1)
    const upgradeAge = evolving && this.upgradeAt >= 0 ? Math.max(0, time - this.upgradeAt) : 99
    const upgradeT = T.MathUtils.clamp(upgradeAge / UPGRADE_KICK_SECONDS, 0, 1)

    const retract = 1 - T.MathUtils.smoothstep(p, 0.84, 0.995)
    const activeBeat = halted ? 0 : 1
    const poleRadius = Math.max(0.82, this.radius * (evolving ? 0.046 : 0.04)) * (0.45 + 0.55 * retract)

    let tCount = 0, aCount = 0
    this.#hasTorch = false

    // 1. Perimeter canted Horde timber poles, cross-braces, driven pegs & guy-ropes.
    const stageReach = evolving
      ? 0.44 + 0.54 * T.MathUtils.smoothstep(p, 0, 0.78)
      : 0.24 + 0.74 * T.MathUtils.smoothstep(p, 0, 0.80)

    for (let i = 0; i < this.bays.length; i++) {
      const bay = this.bays[i]
      const stagger = (i / this.bays.length) * 0.26
      const slam = entryT < 1 ? T.MathUtils.smoothstep(entryT, stagger * 0.65, stagger * 0.65 + 0.34) : 1
      const upSlam = upgradeT < 1 ? T.MathUtils.smoothstep(upgradeT, stagger * 0.5, stagger * 0.5 + 0.38) : 1
      const drive = slam * upSlam
      if (drive <= 0.02 || retract <= 0.02) {
        bay.topY = bay.baseY
        continue
      }

      // Rhythmic hammering vibration while the Peon works inside.
      // The audible strikes of the Orc construction take peak around
      // 0.16, 0.66 and 1.14 seconds. Their origin is the confirmed work cue.
      const age = time - (this.body?.workSoundAt ?? -10)
      const beat = Math.min(Math.abs(age-.16),Math.abs(age-.66),Math.abs(age-1.14))
      const jolt = activeBeat * Math.max(0,1-beat/.105)**2 * .045 * retract
      const bayGrow = T.MathUtils.clamp(stageReach + (detHash(i * 7.3) - 0.5) * 0.1, 0.18, 1.04)
      const h = this.height * bayGrow * drive * (0.35 + 0.65 * retract) * (1 + jolt)
      const lean = this.profile.lean * (evolving ? 0.82 : 1) + jolt * 0.5

      bay.baseY = this.groundAt(bay.x, bay.z)
      bay.pegY = this.groundAt(bay.px, bay.pz)
      const topX = bay.x + bay.ca * h * lean
      const topZ = bay.z + bay.sa * h * lean
      const topY = bay.baseY + h
      bay.topX = topX
      bay.topY = topY
      bay.topZ = topZ

      if (tCount < this.maxTimber) {
        setSegmentMatrix(this.timber, tCount++, bay.x, bay.baseY - 1.2, bay.z, topX, topY, topZ, poleRadius)
      }
      // Sharpened iron/bone lashing collar near pole summit.
      if (aCount < this.maxAccent) {
        const mx = T.MathUtils.lerp(bay.x, topX, 0.82)
        const my = T.MathUtils.lerp(bay.baseY, topY, 0.82)
        const mz = T.MathUtils.lerp(bay.z, topZ, 0.82)
        setSegmentMatrix(this.accent, aCount++, mx, my, mz, topX, topY + poleRadius * 0.9, topZ, poleRadius * 1.28)
      }
      // Driven exterior peg + diagonal brace + guy-rope.
      const pegH = Math.max(4.5, poleRadius * 4.4) * drive * retract
      if (tCount < this.maxTimber) {
        setSegmentMatrix(this.timber, tCount++,
          bay.px, bay.pegY - 0.8, bay.pz,
          bay.px + bay.ca * pegH * 0.28, bay.pegY + pegH, bay.pz + bay.sa * pegH * 0.28,
          poleRadius * 0.68)
      }
      if (tCount < this.maxTimber) {
        const bx = T.MathUtils.lerp(bay.x, topX, 0.66)
        const by = T.MathUtils.lerp(bay.baseY, topY, 0.66)
        const bz = T.MathUtils.lerp(bay.z, topZ, 0.66)
        setSegmentMatrix(this.timber, tCount++, bay.px, bay.pegY + pegH * 0.35, bay.pz, bx, by, bz, poleRadius * 0.56)
      }
      if (aCount < this.maxAccent) {
        setSegmentMatrix(this.accent, aCount++,
          bay.px, bay.pegY + pegH * 0.78, bay.pz,
          T.MathUtils.lerp(bay.x, topX, 0.86), T.MathUtils.lerp(bay.baseY, topY, 0.86), T.MathUtils.lerp(bay.z, topZ, 0.86),
          poleRadius * 0.24)
      }

      if (!this.#hasTorch && h > 6) {
        this.#torchLocal.set(topX, topY + 1.5, topZ)
        this.#hasTorch = true
      }
    }

    // Horizontal catwalk ledgers & crossed X-timbers linking neighboring bays.
    const tiers = Math.min(this.profile.tiers, p > 0.44 || evolving ? this.profile.tiers : 1)
    for (let i = 0; i < this.bays.length; i++) {
      if (i % 2 === 1 && !evolving) continue
      const left = this.bays[i]
      const right = this.bays[(i + 1) % this.bays.length]
      if (left.topY <= left.baseY + 2 || right.topY <= right.baseY + 2) continue
      for (let tier = 0; tier < tiers; tier++) {
        if (tCount >= this.maxTimber - 12) break
        const f = tiers === 1 ? 0.56 : 0.38 + (tier / Math.max(1, tiers - 1)) * 0.42
        const ax = T.MathUtils.lerp(left.x, left.topX, f)
        const ay = T.MathUtils.lerp(left.baseY, left.topY, f)
        const az = T.MathUtils.lerp(left.z, left.topZ, f)
        const bx = T.MathUtils.lerp(right.x, right.topX, f)
        const by = T.MathUtils.lerp(right.baseY, right.topY, f)
        const bz = T.MathUtils.lerp(right.z, right.topZ, f)
        setSegmentMatrix(this.timber, tCount++, ax, ay, az, bx, by, bz, poleRadius * 0.54)
      }
    }

    // 2. Gravity-arcing woodchips kicked from active hammering, landing & resting on ground!
    if (!halted && p < 0.94) {
      const chipCount = evolving ? 10 : 8
      const chipBaseR = Math.max(0.45, poleRadius * 0.42)
      for (let c = 0; c < chipCount && tCount < this.maxTimber; c++) {
        const age=time-(this.body?.workSoundAt??-10)
        const beat=c%3, onset=beat===0?.16:beat===1?.66:1.14
        const phase=(age-onset-.025*Math.floor(c/3))/.56
        if(phase<0 || phase>1)continue
        const cycle=Math.floor(Math.max(0,time-age)*20)+beat
        const bay = this.bays[(cycle + c * 3) % this.bays.length]
        if (bay.topY <= bay.baseY + 3) continue
        // First 62% of cycle is ballistic flight to ground; remaining 38% rests on ground before fading.
        const flight = Math.min(1, phase / 0.62)
        const restFade = 1 - T.MathUtils.smoothstep(phase, 0.80, 1.0)
        const spreadA = bay.a + (detHash(cycle * 3.1 + c * 7.9) - 0.5) * 0.85
        const outDist = (0.14 + 0.34 * flight) * this.radius
        const sx = bay.x * 0.86
        const sz = bay.z * 0.86
        const cx = sx + Math.cos(spreadA) * outDist
        const cz = sz + Math.sin(spreadA) * outDist
        const groundY = this.groundAt(cx, cz) + chipBaseR * 0.55
        const launchY = T.MathUtils.lerp(bay.baseY + 4, bay.topY, 0.72)
        const arcY = T.MathUtils.lerp(launchY, groundY, flight * flight) + Math.sin(flight * Math.PI) * (6 + (c % 3) * 2.5)
        const y = phase < 0.62 ? arcY : groundY
        const spin = phase < 0.62 ? flight * 7.5 + c : 7.5 + c
        const len = chipBaseR * 3.1 * restFade
        const rad = chipBaseR * restFade
        if (rad < 0.05) continue
        _c.set(cx, y, cz)
        _euler.set(phase < 0.62 ? spin : Math.PI * 0.48, spreadA, phase < 0.62 ? spin * 0.6 : 0.12)
        _q.setFromEuler(_euler)
        _s.set(rad, len, rad * 0.65)
        _m.compose(_c, _q, _s)
        this.timber.setMatrixAt(tCount++, _m)
      }
    }

    // 3. Stretched Horde rawhide tarps hoisting with the active frontier & billowing in wind.
    const tarpUnfurl = T.MathUtils.smoothstep(p, 0.02, 0.16) * (1 - T.MathUtils.smoothstep(p, 0.80, 0.97))
    this.#updateTarps(p, time, wind, tarpUnfurl, 0, activeBeat)

    // 4. Deterministic dust bursts (entry/upgrade kick + rhythmic hammering + hearth smoke & embers).
    const pCount = this.#buildWorkingPuffs(p, time, wind, entryT, upgradeT, evolving, halted)

    // 5. Dug-earth apron opacity & scale linked to entry, build progress and completion handoff.
    const apronScale = evolving
      ? T.MathUtils.lerp(0.96, 1.08, p)
      : T.MathUtils.lerp(0.74, 1.02, T.MathUtils.smoothstep(Math.max(p, entryT * 0.25), 0, 0.65))
    const apronAlpha = (evolving ? 0.46 : 0.76) *
      T.MathUtils.smoothstep(Math.max(p * 6, entryT), 0, 0.35) *
      (1 - T.MathUtils.smoothstep(p, 0.78, 0.99))

    this.timber.count = tCount
    this.accent.count = aCount
    this.#flushBatches(pCount, apronAlpha, apronScale)
  }

  updateTransition(time, wind) {
    const finishing = this.mode === 'finishing'
    const start = finishing ? this.finishAt : this.cancelAt
    const span = finishing ? FINISH_SECONDS : CANCEL_SECONDS
    const age = Math.max(0, time - start)
    const t = T.MathUtils.clamp(age / span, 0, 1)
    if (t >= 1) {
      this.group.visible = false
      return true
    }
    this.#hasTorch = false
    this.#syncApronRelief()

    const baseProgress = finishing ? 1 : this.lastProgress
    const poleRadius = Math.max(0.8, this.radius * 0.04) * (1 - T.MathUtils.smoothstep(t, 0.45, 1))
    let tCount = 0, aCount = 0

    // Poles unlash, tip outward (or buckle on cancel) and sink into the ground.
    const drop = t * t
    const flare = finishing ? 0.22 + 0.38 * t : 0.24 + 0.68 * t * (this.lastEvolving ? 0.8 : 1)
    for (let i = 0; !finishing && i < this.bays.length; i++) {
      const bay = this.bays[i]
      bay.baseY = this.groundAt(bay.x, bay.z)
      const sign = !finishing && i % 2 === 1 ? -0.45 : 1
      const h = this.height * (0.35 + 0.55 * baseProgress) * Math.max(0.04, 1 - drop * 0.92)
      const topX = bay.x + bay.ca * h * flare * sign
      const topZ = bay.z + bay.sa * h * flare * sign
      const topY = bay.baseY + h * (finishing ? 1 - drop * 0.45 : Math.max(0.05, 1 - drop * 0.78))
      bay.topX = topX
      bay.topY = topY
      bay.topZ = topZ
      if (poleRadius > 0.06 && tCount < this.maxTimber) {
        setSegmentMatrix(this.timber, tCount++, bay.x, bay.baseY - 1.5 * drop, bay.z, topX, topY, topZ, poleRadius)
      }
      if (poleRadius > 0.08 && aCount < this.maxAccent) {
        setSegmentMatrix(this.accent, aCount++,
          T.MathUtils.lerp(bay.x, topX, 0.8), T.MathUtils.lerp(bay.baseY, topY, 0.8), T.MathUtils.lerp(bay.z, topZ, 0.8),
          topX, topY + poleRadius * 0.6, topZ, poleRadius * 1.2)
      }
    }

    // Settling timber splinters on ground during cancel/finish.
    const chunkCount = finishing ? 6 : 10
    const chunkBase = Math.max(0.55, this.radius * 0.025)
    for (let c = 0; c < chunkCount && tCount < this.maxTimber; c++) {
      const flight = Math.min(1, t / 0.58)
      const fade = 1 - T.MathUtils.smoothstep(t, 0.66, 1)
      if (fade <= 0.02) continue
      const ang = (c / chunkCount) * TAU + this.seed
      const reach = (0.78 + (finishing ? 0.28 : 0.36) * Math.sin(flight * Math.PI * 0.5)) * this.radius
      const cx = this.cx + Math.cos(ang) * reach
      const cz = this.cz + Math.sin(ang) * reach
      const gy = this.groundAt(cx, cz) + chunkBase * 0.55 * fade
      const y0 = gy + this.height * baseProgress * (0.22 + (c % 3) * 0.12)
      const y = t < 0.58 ? T.MathUtils.lerp(y0, gy, flight * flight) + Math.sin(flight * Math.PI) * 4.5 : gy
      _c.set(cx, y, cz)
      _euler.set(Math.PI * 0.5 * flight, ang + 0.4, 0.2 * flight)
      _q.setFromEuler(_euler)
      _s.set(chunkBase * fade, chunkBase * 3.4 * fade, chunkBase * 0.75 * fade)
      _m.compose(_c, _q, _s)
      this.timber.setMatrixAt(tCount++, _m)
    }

    // Hide tarps drop rapidly toward the foundation as bindings release.
    // Completion follows the final retraction; never respawn the scaffold.
    this.#updateTarps(baseProgress,time,wind,finishing?0:1-T.MathUtils.smoothstep(t,.05,.62),drop,0)

    // Radial ground-hugging dust shockwave ring.
    const pCount = this.#buildBurstPuffs(t, time, wind, finishing)
    const apronAlpha = (finishing ? 0.42 : 0.62) * (1 - T.MathUtils.smoothstep(t, 0.15, 0.95))

    this.timber.count = tCount
    this.accent.count = aCount
    this.#flushBatches(pCount, apronAlpha, finishing ? 1.04 + 0.08 * t : 0.96)
    return false
  }

  collapse(progress, evolving, t) {
    this.mode = 'collapsing'
    this.#hasTorch = false
    const k = T.MathUtils.clamp(t, 0, 1)
    if (k >= 0.99) {
      this.group.visible = false
      return
    }
    this.group.visible = true
    const remain = 1 - k
    const p = T.MathUtils.clamp(progress, 0.1, 1)
    const poleRadius = Math.max(0.7, this.radius * 0.038) * remain
    let tCount = 0, aCount = 0
    for (let i = 0; i < this.bays.length; i++) {
      const bay = this.bays[i]
      bay.baseY = this.groundAt(bay.x, bay.z)
      const h = this.height * (0.28 + 0.66 * p) * remain
      const tilt = this.profile.lean + k * 0.72 * (i % 2 ? 1 : -0.6)
      bay.topX = bay.x + bay.ca * h * tilt
      bay.topZ = bay.z + bay.sa * h * tilt
      bay.topY = bay.baseY + h * (1 - 0.55 * k)
      if (tCount < this.maxTimber) {
        setSegmentMatrix(this.timber, tCount++, bay.x, bay.baseY, bay.z, bay.topX, bay.topY, bay.topZ, poleRadius)
      }
    }
    this.#updateTarps(p, 0, null, remain * 0.85, k, 0)
    this.timber.count = tCount
    this.accent.count = aCount
    this.#flushBatches(0, 0.5 * remain, 1)
  }

  #updateTarps(progress, time, wind, visibility, drop = 0, beat = 0) {
    if (visibility <= 0.03) {
      this.tarpMesh.visible = false
      return
    }
    this.tarpMesh.visible = true
    const cols = this.tarpCols, rows = this.tarpRows
    const vertsPerTarp = (cols + 1) * (rows + 1)
    const bandLow = T.MathUtils.lerp(0.06, 0.34, progress) * (1 - drop * 0.85)
    const bandHigh = T.MathUtils.lerp(0.58, 0.94, progress) * (1 - drop * 0.72)

    let windX = 0, windZ = 0
    if (typeof wind === 'function' && this.body?.lastFit) {
      const [wx, , wz] = this.body.lastFit
      const sample = wind(wx, wz, time)
      if (sample) {
        windX = (sample.x ?? sample[0] ?? 0) * (sample.gust ?? 1) * 0.32
        windZ = (sample.z ?? sample.y ?? sample[1] ?? 0) * (sample.gust ?? 1) * 0.32
      }
    }

    for (let t = 0; t < this.tarpPairs.length; t++) {
      const [aIdx, bIdx] = this.tarpPairs[t]
      const left = this.bays[aIdx]
      const right = this.bays[bIdx]
      const midAngle = Math.atan2((left.sa + right.sa) * 0.5, (left.ca + right.ca) * 0.5)
      const nx = Math.cos(midAngle), nz = Math.sin(midAngle)
      const vBase = t * vertsPerTarp

      for (let rIdx = 0; rIdx <= rows; rIdx++) {
        const rv = rIdx / rows
        const f = T.MathUtils.lerp(bandLow, bandHigh, rv) * visibility + bandLow * (1 - visibility)
        const lx = T.MathUtils.lerp(left.x, left.topX, f)
        const ly = T.MathUtils.lerp(left.baseY, left.topY, f)
        const lz = T.MathUtils.lerp(left.z, left.topZ, f)
        const rx = T.MathUtils.lerp(right.x, right.topX, f)
        const ry = T.MathUtils.lerp(right.baseY, right.topY, f)
        const rz = T.MathUtils.lerp(right.z, right.topZ, f)

        for (let cIdx = 0; cIdx <= cols; cIdx++) {
          const cu = cIdx / cols
          const arch = Math.sin(cu * Math.PI)
          const sag = arch * (1 - rv * 0.45) * (2.2 + drop * 6.5)
          const flutter = arch * (0.35 + 0.65 * (1 - rv)) * (
            Math.sin(time * 5.2 + t * 1.9 + cu * 3.1) * (1.4 + beat * 1.1) +
            (windX * nx + windZ * nz) * 2.4
          )
          const bulge = arch * (this.radius * 0.065 + flutter)
          const px = T.MathUtils.lerp(lx, rx, cu) + nx * bulge
          const pz = T.MathUtils.lerp(lz, rz, cu) + nz * bulge
          const floorY = this.groundAt(px, pz) + 0.6
          const py = Math.max(floorY, T.MathUtils.lerp(ly, ry, cu) - sag)

          const k = (vBase + rIdx * (cols + 1) + cIdx) * 3
          this.tarpPos[k] = px
          this.tarpPos[k + 1] = py
          this.tarpPos[k + 2] = pz
        }
      }
    }
    const attr = this.tarpGeo.attributes.position
    attr.needsUpdate = true
    this.tarpGeo.computeVertexNormals()
    this.tarpGeo.computeBoundingSphere()
  }

  #setPuff(index, x, y, z, size, color, yaw = 0) {
    _c.set(x, y, z)
    // Tilt billboard slightly back toward the ~40 deg isometric battle camera.
    _euler.set(-0.68, yaw, (index % 5) * 0.55)
    _q.setFromEuler(_euler)
    _s.set(size, size * 0.84, size)
    _m.compose(_c, _q, _s)
    this.puffs.setMatrixAt(index, _m)
    this.puffs.setColorAt(index, color)
  }

  #buildWorkingPuffs(progress, time, wind, entryT, upgradeT, evolving, halted) {
    let count = 0
    let wxDrift = 0, wzDrift = 0
    if (typeof wind === 'function' && this.body?.lastFit) {
      const [wx, , wz] = this.body.lastFit
      const w = wind(wx, wz, time)
      if (w) {
        wxDrift = (w.x ?? w[0] ?? 0) * (w.gust ?? 1) * 8
        wzDrift = (w.z ?? w.y ?? w[1] ?? 0) * (w.gust ?? 1) * 8
      }
    }

    // Peon foundation entry or tier-upgrade kickoff radial ground dust wave!
    const kickT = entryT < 1 ? entryT : (upgradeT < 1 ? upgradeT : -1)
    if (kickT >= 0) {
      const ringCount = 6
      const fade = (1 - T.MathUtils.smoothstep(kickT, 0.35, 1)) * T.MathUtils.smoothstep(kickT, 0, 0.14)
      for (let i = 0; i < ringCount && count < this.maxPuffs; i++) {
        const ang = (i / ringCount) * TAU + this.seed * 0.7
        const dist = (0.36 + 0.82 * Math.sin(kickT * Math.PI * 0.5)) * this.radius
        const px = this.cx + Math.cos(ang) * dist + wxDrift * kickT
        const pz = this.cz + Math.sin(ang) * dist + wzDrift * kickT
        const py = this.groundAt(px, pz) + 3.5 + kickT * 11
        const sz = Math.max(9, this.radius * 0.36) * (0.55 + 0.75 * kickT) * fade
        if (sz > 1.2) {
          _col.copy(i % 2 ? COLOR_DUST : COLOR_EARTH).multiplyScalar(0.75 + 0.25 * fade)
          this.#setPuff(count++, px, py, pz, sz, _col, ang)
        }
      }
    }

    if (halted) return count

    // Rhythmic Peon hammering sawdust clouds around the active construction ring.
    const dustSlots = 5
    for (let i = 0; i < dustSlots && count < this.maxPuffs - 3; i++) {
      const age=time-(this.body?.workSoundAt??-10)
      const beat=i%3, onset=beat===0?.16:beat===1?.66:1.14
      const phase=(age-onset+.045)/.58
      if(phase<0 || phase>1)continue
      const cycle=Math.floor(Math.max(0,time-age)*20)+beat
      const fade = Math.sin(phase * Math.PI)
      if (fade < 0.08) continue
      const bay = this.bays[(cycle * 2 + i * 3) % this.bays.length]
      const px = bay.x * (0.9 + 0.18 * phase) + wxDrift * phase
      const pz = bay.z * (0.9 + 0.18 * phase) + wzDrift * phase
      const workH = T.MathUtils.lerp(4, Math.max(8, bay.topY - bay.baseY), i % 2 === 0 ? 0.16 : 0.62)
      const py = this.groundAt(px, pz) + workH + phase * 9
      const sz = Math.max(7, this.radius * 0.26) * (0.45 + 0.7 * phase) * fade * (1 - 0.5 * progress)
      if (sz > 1.1) {
        _col.copy(i % 2 ? COLOR_DUST : COLOR_EARTH)
        this.#setPuff(count++, px, py, pz, sz, _col, bay.a)
      }
    }

    // Hearth / forge smoke & warm brazier ember glint rising from the interior core.
    const smokeSlots = this.profile.ember >= 0.7 ? 3 : 2
    for (let s = 0; s < smokeSlots && count < this.maxPuffs; s++) {
      const period = 1.65 + s * 0.38
      const raw = (time + s * 0.57 + this.seed) / period
      const phase = raw - Math.floor(raw)
      const fade = Math.sin(phase * Math.PI)
      const isEmber = s === 0 && this.profile.ember >= 0.68
      const ang = this.seed + s * 2.1 + time * 0.4
      const orbit = this.radius * (isEmber ? 0.22 : 0.18 + 0.14 * phase)
      const px = this.cx + Math.cos(ang) * orbit + wxDrift * phase * 1.3
      const pz = this.cz + Math.sin(ang) * orbit + wzDrift * phase * 1.3
      const baseH = this.groundAt(px, pz) + this.height * (0.22 + 0.52 * progress)
      const py = baseH + phase * (isEmber ? 15 : 26)
      const sz = isEmber
        ? Math.max(4.5, this.radius * 0.14) * fade * this.profile.ember
        : Math.max(8, this.radius * 0.28) * (0.5 + 0.8 * phase) * fade
      if (sz > 0.9) {
        _col.copy(isEmber ? COLOR_EMBER : COLOR_SMOKE)
        if (evolving && isEmber) _col.multiplyScalar(1.15)
        this.#setPuff(count++, px, py, pz, sz, _col, ang)
      }
    }

    return count
  }

  #buildBurstPuffs(t, time, wind, finishing) {
    let count = 0
    const fade = T.MathUtils.smoothstep(t, 0, 0.12) * (1 - T.MathUtils.smoothstep(t, 0.38, 1))
    if (fade <= 0.03) return 0
    let wxDrift = 0, wzDrift = 0
    if (typeof wind === 'function' && this.body?.lastFit) {
      const [wx, , wz] = this.body.lastFit
      const w = wind(wx, wz, time)
      if (w) {
        wxDrift = (w.x ?? w[0] ?? 0) * (w.gust ?? 1) * 10 * t
        wzDrift = (w.z ?? w.y ?? w[1] ?? 0) * (w.gust ?? 1) * 10 * t
      }
    }
    const n = 8
    const expand = Math.sin(t * Math.PI * 0.5)
    for (let i = 0; i < n && count < this.maxPuffs; i++) {
      const ang = (i / n) * TAU + this.seed * 0.5
      const dist = (finishing ? 0.78 + 0.52 * expand : 0.32 + 0.74 * expand) * this.radius
      const px = this.cx + Math.cos(ang) * dist + wxDrift
      const pz = this.cz + Math.sin(ang) * dist + wzDrift
      const py = this.groundAt(px, pz) + 4 + expand * (finishing ? 12 : 16)
      const sz = Math.max(10, this.radius * (finishing ? 0.38 : 0.42)) * (0.6 + 0.65 * expand) * fade
      _col.copy(i % 3 === 0 ? COLOR_EARTH : COLOR_DUST)
      this.#setPuff(count++, px, py, pz, sz, _col, ang)
    }
    return count
  }

  #flushBatches(puffCount, apronOpacity, apronScale) {
    this.group.visible = true
    this.timber.visible = this.timber.count > 0
    if (this.timber.visible) {
      this.timber.instanceMatrix.needsUpdate = true
      this.timber.computeBoundingSphere()
    }
    this.accent.visible = this.accent.count > 0
    if (this.accent.visible) {
      this.accent.instanceMatrix.needsUpdate = true
      this.accent.computeBoundingSphere()
    }
    this.puffs.count = puffCount
    this.puffs.visible = puffCount > 0
    if (this.puffs.visible) {
      this.puffs.instanceMatrix.needsUpdate = true
      if (this.puffs.instanceColor) this.puffs.instanceColor.needsUpdate = true
      this.puffs.computeBoundingSphere()
    }
    this.apronMesh.visible = apronOpacity > 0.015
    if (this.apronMesh.visible) {
      this.apronMat.opacity = apronOpacity
      // Preserve sampled relief. Only opacity changes as the apron disappears.
    }
  }

  /**
   * Detach onto `scene` as a self-cleaning 0.85s cancel teardown burst when
   * an active under-construction Orc building is scrapped and its actor removed.
   */
  detachCancelToScene(scene, worldOrigin, worldYaw, worldScale, time) {
    if (!scene || !worldOrigin) {
      this.dispose()
      return null
    }
    const anchor = new T.Group()
    anchor.name = 'OrcCancelTeardown'
    anchor.position.copy(worldOrigin)
    anchor.rotation.y = worldYaw
    if (worldScale) anchor.scale.copy(worldScale)
    this.fitSnapshot = this.body?.lastFit ?? this.fitSnapshot
    this.body = {lastFit: this.fitSnapshot, root: anchor}
    anchor.add(this.group)
    scene.add(anchor)
    this.startCancel(time, Math.max(0.18, this.lastProgress), this.lastEvolving)
    this.updateTransition(time, null)
    return {
      startTime: time,
      step: (now, wind) => {
        if (now < time - 0.05) return true
        return this.updateTransition(now, wind)
      },
      dispose: () => {
        anchor.removeFromParent()
        this.dispose()
      },
    }
  }

  dispose() {
    this.group.removeFromParent()
    this.timber.dispose()
    this.accent.dispose()
    this.puffs.dispose()
    this.tarpGeo.dispose()
    this.apronGeo.dispose()
    this.apronMat.dispose()
    this.body = null
  }
}
