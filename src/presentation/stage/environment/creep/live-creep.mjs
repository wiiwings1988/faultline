import * as T from 'three'
import {
  Continue, Fn, If, Loop, attribute, bool, cos, dot, exp, float, floor, fract,
  length, max, mix, mod, positionWorld, sin, smoothstep, step, uniform, vec2, vec3,
} from 'three/tsl'
import {CREEP_CELL, D, HZ, coastalWalkable, hasRelief, mapSize, stormRegion} from '../../../../domain/shared.ts'
import {CreepState} from './state.ts'
import {groundSnow} from '../terrain/snowpack.ts'
import {CreepSdfWorkspace} from './bio-rosette.mjs'
import {chainEnvMask, mutableEnvTexture} from '../tsl-material.mjs'
import {createCreepMaterial, loadCreepImages} from './sc2-material.mjs'

const CHUNK_WORLD = 1024
const CHUNK_SEG = 80 // 12.8 world units per vertex — smooth ramp folds at 2.56x fewer tris than 128
const GROUND_SURFACE_RENDER_ORDER = 1 // Matches RENDER_ORDER.GROUND_SURFACE in src/presentation/render-order.mjs
const ZERG_PAD_KINDS = new Set([
  'sc2_hatchery',
  'sc2_lair',
  'sc2_hive',
  'sc2_spawning_pool',
  'sc2_evolution_chamber',
  'sc2_roach_warren',
  'sc2_baneling_nest',
  'sc2_hydralisk_den',
  'sc2_lurker_den',
  'sc2_infestation_pit',
  'sc2_spire',
  'sc2_greater_spire',
  'sc2_ultralisk_cavern',
  'sc2_nydus_network',
  'sc2_spine_crawler',
  'sc2_spore_crawler',
  'sc2_creep_tumor',
])

const hashC = Fn(([p]) => fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453123)))

const noiseC = Fn(([p]) => {
  const i = floor(p)
  const f0 = fract(p)
  const f = f0.mul(f0).mul(vec2(3.0).sub(f0.mul(2.0)))
  return mix(
    mix(hashC(i), hashC(i.add(vec2(1.0, 0.0))), f.x),
    mix(hashC(i.add(vec2(0.0, 1.0))), hashC(i.add(vec2(1.0, 1.0))), f.x),
    f.y,
  )
})

function creepWeather(u) {
  const rainReliefB = Fn(([p]) => {
    const cell = floor(p.div(19.0))
    const ripple = vec3(0.0).toVar()
    Loop({start: -1, end: 2, name: 'j'}, ({j}) => {
      Loop({start: -1, end: 2, name: 'i'}, ({i}) => {
        const id = cell.add(vec2(float(i), float(j)))
        const seed = hashC(id)
        const period = float(2.3).add(seed.mul(1.1))
        const age = mod(u.uTime.add(seed.mul(13.7)), period)
        const center = id.add(vec2(float(0.19).add(hashC(id.add(13.0)).mul(0.62)), float(0.19).add(hashC(id.add(37.0)).mul(0.62)))).mul(19.0)
        const off = p.sub(center)
        const r = max(length(off), 0.01)
        const radius = age.mul(7.4)
        const delta = r.sub(radius)
        const envelope = smoothstep(0.0, 0.10, age).mul(float(1.0).sub(smoothstep(0.54, 1.03, age)))
        const bell = exp(float(-0.57).mul(delta).mul(delta)).mul(envelope)
        const wave = sin(delta.mul(3.5))
        const h = float(0.092).mul(bell).mul(wave)
        const derivative = float(0.092).mul(bell).mul(cos(delta.mul(3.5)).mul(3.5).sub(delta.mul(1.14).mul(wave)))
        const grad = off.mul(derivative.div(r))
        ripple.addAssign(vec3(h, grad.x, grad.y))
      })
    })
    return ripple
  })

  const snowPatchesB = Fn(([p]) => {
    // 2x2 neighborhood around floor(p/13 - 0.5) covers every overlapping 6.5u patch at 2.25x lower GPU cost than 3x3.
    const cell = floor(p.div(13.0).sub(0.5))
    const cover = vec3(0.0).toVar()
    const flux = float(1.0).add(sin(u.uTime.mul(0.45)).mul(0.39)).add(cos(u.uTime.mul(1.2)).mul(0.14)).div(1.53)
    Loop(2, ({i: j}) => {
      Loop(2, ({i}) => {
        const id = cell.add(vec2(float(i), float(j)))
        const seed = hashC(id)
        const period = float(7.2).add(seed.mul(2.1))
        const age = mod(u.uTime.add(seed.mul(21.3)), period)
        If(age.lessThan(u.uSinceFall), () => { Continue() })
        const cycle = floor(u.uTime.add(seed.mul(21.3)).div(period))
        const random = hashC(id.add(cycle.mul(0.731)))
        If(hashC(id.mul(1.31).add(cycle.mul(1.19)).add(83.0)).greaterThan(0.36), () => { Continue() })
        const center = id.add(vec2(
          float(0.06).add(hashC(id.add(cycle).add(7.0)).mul(0.88)),
          float(0.06).add(hashC(id.sub(cycle).add(29.0)).mul(0.88)),
        )).mul(13.0)
        const off = p.sub(center)
        // Early-reject cells beyond max snow-patch + edge-noise reach (~10.7u) before trig/noise ALU.
        If(dot(off, off).greaterThan(115.0), () => { Continue() })
        const angle = hashC(id.add(cycle).add(57.0)).mul(6.2831853)
        const ca = cos(angle)
        const sa = sin(angle)
        const local = vec2(ca.mul(off.x).sub(sa.mul(off.y)), sa.mul(off.x).add(ca.mul(off.y)))
        const stretch = float(0.72).add(hashC(id.sub(cycle).add(43.0)).mul(0.85))
        const attach = smoothstep(0.0, 0.45, age)
        const melt = smoothstep(1.85, 5.15, age)
        const larger = float(1.0).add(step(0.83, random).mul(0.22))
        const radius = float(3.65).add(random.mul(2.9)).mul(larger).mul(attach).mul(float(1.0).sub(melt.mul(0.93)))
        const broad = noiseC(p.mul(0.205).add(id.mul(7.1)))
        const torn = noiseC(p.mul(0.74).add(id.mul(13.7)))
        const edgeNoise = broad.sub(0.5).mul(3.35).add(torn.sub(0.5).mul(1.95))
        const r = length(local.mul(vec2(stretch, float(1.0).div(stretch))))
        const edge = r.sub(radius).add(edgeNoise.mul(attach).mul(float(1.0).sub(melt.mul(0.58))))
        const life = float(1.0).sub(smoothstep(4.45, 5.35, age)).mul(smoothstep(0.0, 0.17, age))
        const broken = smoothstep(float(0.16).add(melt.mul(0.35)), float(0.39).add(melt.mul(0.35)), broad.mul(0.58).add(torn.mul(0.42)))
        const powder = float(1.0).sub(smoothstep(-0.68, 0.58, edge)).mul(life).mul(broken).mul(float(0.73).add(smoothstep(0.17, 0.79, torn).mul(0.27)))
        const rim = exp(float(-1.8).mul(edge).mul(edge)).mul(smoothstep(0.80, 2.65, age)).mul(float(1.0).sub(smoothstep(4.8, 5.7, age))).mul(float(0.54).add(broken.mul(0.46)))
        const film = float(1.0).sub(smoothstep(4.1, 6.45, age)).mul(smoothstep(1.65, 3.15, age))
          .mul(float(1.0).sub(smoothstep(float(3.7).add(random.mul(2.7)), float(6.3).add(random.mul(2.7)), r.add(edgeNoise.mul(0.65)))))
        const supply = smoothstep(0.12, 0.65, flux.add(seed.mul(0.20)))
        cover.assign(max(cover, vec3(powder, rim, film).mul(supply)))
      })
    })
    return cover
  })

  return {rainReliefB, snowPatchesB}
}

// Each chunk starts as an indexed PlaneGeometry with contiguous Float32
// attributes. Preserve Three's triangle order and round after every face
// addition so a shared edge keeps exactly the same vertex normals.
function fitCreepChunk(geo, relief, centerX, centerZ) {
  const p = geo.attributes.position.array
  for (let i = 0; i < p.length; i += 3) {
    p[i+1] = relief.heightAt(centerX + p[i], centerZ + p[i+2])
  }
  const index = geo.index.array, n = geo.attributes.normal.array
  n.fill(0)
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i]*3, b = index[i+1]*3, c = index[i+2]*3
    const ux = p[c]-p[b], uy = p[c+1]-p[b+1], uz = p[c+2]-p[b+2]
    const vx = p[a]-p[b], vy = p[a+1]-p[b+1], vz = p[a+2]-p[b+2]
    const x = uy*vz-uz*vy, y = uz*vx-ux*vz, z = ux*vy-uy*vx
    n[a] += x; n[a+1] += y; n[a+2] += z
    n[b] += x; n[b+1] += y; n[b+2] += z
    n[c] += x; n[c+1] += y; n[c+2] += z
  }
  for (let i = 0; i < n.length; i += 3) {
    const x = n[i], y = n[i+1], z = n[i+2]
    const s = 1 / (Math.sqrt(x*x + y*y + z*z) || 1)
    n[i] = x*s; n[i+1] = y*s; n[i+2] = z*s
  }
  geo.attributes.normal.needsUpdate = true
}

// The player snapshot controls the footprint. All sources share a single
// world-space material, including the GM sample in a match without creep.
export class LiveCreep {
  root = new T.Group()
  state = new CreepState()
  sdfWorkspace = new CreepSdfWorkspace()
  map = 'training'
  lastRevision = -1
  lastPadSignature = ''
  hasData = false
  hasServerData = false
  previewKey = ''
  cols = 0
  rows = 0
  cell = CREEP_CELL
  upsample = 4
  texCols = 0
  texRows = 0
  maps = []

  constructor(scene) {
    this.root.name = 'live-creep-surface'
    this.root.visible = false
    scene.add(this.root)

    const emptyHalf = T.DataUtils.toHalfFloat(-64)
    const zeroHalf = T.DataUtils.toHalfFloat(0)
    this.fieldTexture = new T.DataTexture(
      new Uint16Array([emptyHalf, zeroHalf, zeroHalf, zeroHalf]),
      1,
      1,
      T.RGBAFormat,
      T.HalfFloatType,
    )
    this.fieldTexture.wrapS = T.ClampToEdgeWrapping
    this.fieldTexture.wrapT = T.ClampToEdgeWrapping
    this.fieldTexture.minFilter = T.LinearFilter
    this.fieldTexture.magFilter = T.LinearFilter
    this.fieldTexture.flipY = false
    this.fieldTexture.generateMipmaps = false
    this.fieldTexture.needsUpdate = true

    this.empty = new T.DataTexture(new Uint8Array(4), 1, 1)
    this.empty.needsUpdate = true
    this.uniforms = {
      uField: mutableEnvTexture(this.fieldTexture),
      uTime: uniform(0),
      uRain: uniform(0),
      uSnow: uniform(0),
      uSinceFall: uniform(0),
      uSnowMap: mutableEnvTexture(this.empty),
      uSnowScale: uniform(0),
      uWorldSpan: uniform(new T.Vector2(2560, 1664)),
      uCreepVisible: uniform(0).onRenderUpdate(() => (this.root.visible && this.material.visible ? 1 : 0)),
    }
    this.surface = createCreepMaterial(this.uniforms, creepWeather(this.uniforms), this.empty)
    this.material = this.surface.material
    this.chunks = new Map()
    this.rawGrid = new Uint16Array(0)
    this.waterMask = new Uint8Array(0)
    this.lastBuildAt = -Infinity
    this.pendingBuild = null
  }

  load() {
    return this.ready ??= loadCreepImages().then(images => {
      if (!this.disposed) this.maps = this.surface.bind(images)
    })
  }

  // Cut away only metal buried beneath an opaque part of the membrane.
  coverLandingPad(material) {
    if (!material?.isNodeMaterial) return
    const {uField, uWorldSpan, uCreepVisible} = this.uniforms
    const keepMask = Fn(() => {
      const keep = bool(true).toVar()
      If(uCreepVisible.greaterThan(0.5), () => {
        const p = positionWorld.xz
        const q = uField.sample(p.div(uWorldSpan)).level(0)
        keep.assign(this.surface.covers(p, q).not())
      })
      return keep
    })()
    chainEnvMask(material, keepMask)
  }

  // Flatten the entire blade from its root. Keep banners and pennants intact.
  coverFoliage(material, {rootAttr, kindAttr = null} = {}) {
    if (!material?.isNodeMaterial || !material.positionNode || !rootAttr) return
    const prevPos = material.positionNode
    const {uField, uWorldSpan, uCreepVisible} = this.uniforms
    material.positionNode = Fn(() => {
      const pos = vec3(prevPos).toVar()
      const root = attribute(rootAttr, 'vec3')
      const isGrass = kindAttr ? attribute(kindAttr, 'float').lessThan(0.5) : bool(true)
      If(uCreepVisible.greaterThan(0.5).and(isGrass), () => {
        const q = uField.sample(root.xz.div(uWorldSpan)).level(0)
        const bury = smoothstep(0.22, 0.53, this.surface.coverage(root.xz, q))
        pos.assign(mix(pos, root.sub(vec3(0, 3, 0)), bury))
      })
      return pos
    })()
  }

  coverGroundMask(material) {
    if (!material?.isNodeMaterial) return
    const {uField, uWorldSpan, uCreepVisible} = this.uniforms
    const keepMask = Fn(() => {
      const keep = bool(true).toVar()
      If(uCreepVisible.greaterThan(0.5), () => {
        const p = positionWorld.xz
        const q = uField.sample(p.div(uWorldSpan)).level(0)
        keep.assign(this.surface.coverage(p, q).lessThan(0.5))
      })
      return keep
    })()
    chainEnvMask(material, keepMask)
  }

  // Fast O(1) CPU query against the 8u-resolution signed distance field so low placed
  // ground shrubs/ferns (D06/D07) hide cleanly when covered by active creep.
  isCoveredAt(x, z, margin = 4) {
    if (!this.root.visible || !this.hasData || !this.texCols || !this.texRows) return false
    const sdf = this.sdfWorkspace.sdf
    if (!sdf || sdf.length < this.texCols * this.texRows) return false
    const spanW = this.uniforms.uWorldSpan.value.x
    const spanH = this.uniforms.uWorldSpan.value.y
    if (spanW <= 0 || spanH <= 0) return false
    const tx = Math.floor((x / spanW) * this.texCols)
    const ty = Math.floor((z / spanH) * this.texRows)
    if (tx < 0 || tx >= this.texCols || ty < 0 || ty >= this.texRows) return false
    return sdf[ty * this.texCols + tx] > -margin
  }

  setMap(map) {
    this.map = map
    this.clearChunks()
    this.reset()
    this.waterMask = new Uint8Array(0)
    const {width, height} = mapSize(map)
    this.uniforms.uWorldSpan.value.set(width, height)
  }

  clearChunks() {
    for (const chunk of this.chunks.values()) {
      this.root.remove(chunk.mesh)
      chunk.mesh.geometry.dispose()
    }
    this.chunks.clear()
  }

  reset() {
    this.state.reset()
    this.lastRevision = -1
    this.lastPadSignature = ''
    this.lastBuildAt = -Infinity
    this.pendingBuild = null
    this.hasData = false
    this.hasServerData = false
    this.previewKey = ''
    this.root.visible = false
    for (const chunk of this.chunks.values()) chunk.mesh.visible = false
  }

  // Shoreline and texture storage depend only on the map, not on explored
  // terrain. Never infer a source, touch visibility or advance creep here.
  prewarmShore(frame) {
    if (this.hasData || (frame?.aiRace !== 'zerg' && frame?.playerRace !== 'zerg')) return
    const {width, height} = mapSize(this.map)
    const cols = Math.max(1, Math.ceil(width / CREEP_CELL))
    const rows = Math.max(1, Math.ceil(height / CREEP_CELL))
    // Keep larger custom layouts on demand.
    if (cols * rows > 65536) return
    this.cell = CREEP_CELL
    this.privateEnsureBuffers(cols, rows)
    if (width >= CHUNK_WORLD && height >= CHUNK_WORLD) this.prepareChunkPlane()
  }

  prepareChunkPlane() {
    return this.chunkPlane ??= new T.PlaneGeometry(CHUNK_WORLD, CHUNK_WORLD, CHUNK_SEG, CHUNK_SEG).rotateX(-Math.PI / 2)
  }

  privateEnsureBuffers(cols, rows) {
    const upsample = cols * rows <= 8192 ? 4 : 2 // 8 world units/texel on 2560x1664, 16 on 8192x8192
    const texCols = cols * upsample
    const texRows = rows * upsample
    if (
      this.cols === cols &&
      this.rows === rows &&
      this.texCols === texCols &&
      this.texRows === texRows &&
      this.waterMask.length === texCols * texRows
    ) {
      return
    }
    this.cols = cols
    this.rows = rows
    this.upsample = upsample
    this.texCols = texCols
    this.texRows = texRows
    this.rawGrid = new Uint16Array(cols * rows)
    const texSize = texCols * texRows

    const spanW = cols * this.cell
    const spanH = rows * this.cell
    this.waterMask = new Uint8Array(texSize)
    const relief = hasRelief(this.map) ? stormRegion(this.map) : null
    for (let ty = 0; ty < texRows; ty++) {
      const wz = ((ty + 0.5) / texRows) * spanH
      for (let tx = 0; tx < texCols; tx++) {
        const wx = ((tx + 0.5) / texCols) * spanW
        let dry = 1
        if (this.map === 'coastal' && !coastalWalkable({x: wx, y: wz}, 0)) dry = 0
        else if (relief && relief.heightAt(wx, wz) <= relief.water + 2.5) dry = 0
        this.waterMask[ty * texCols + tx] = dry
      }
    }

    this.sdfWorkspace.ensure(texCols, texRows, this.waterMask)

    this.fieldTexture.dispose()
    const halfRgba = new Uint16Array(texSize * 4)
    this.fieldTexture = new T.DataTexture(halfRgba, texCols, texRows, T.RGBAFormat, T.HalfFloatType)
    this.fieldTexture.wrapS = T.ClampToEdgeWrapping
    this.fieldTexture.wrapT = T.ClampToEdgeWrapping
    this.fieldTexture.minFilter = T.LinearFilter
    this.fieldTexture.magFilter = T.LinearFilter
    this.fieldTexture.flipY = false
    this.fieldTexture.generateMipmaps = false
    this.fieldTexture.needsUpdate = true
    this.uniforms.uField.value = this.fieldTexture
  }

  collectZergPads(frame) {
    const pads = []
    const entities = frame?.entities
    if (!entities) return {pads, signature: ''}
    let sig = ''
    for (let i = 0; i < entities.length; i++) {
      const e = entities[i]
      if (e.hp <= 0 || e.started === false || e.flying || e.uprooted) continue
      if (!ZERG_PAD_KINDS.has(e.kind)) continue
      const r = D[e.kind]?.r ?? 36
      const rx = Math.round(e.x)
      const ry = Math.round(e.y)
      pads.push({x: rx, y: ry, r})
      sig += `${e.id}:${rx},${ry};`
    }
    return {pads, signature: sig}
  }

  accept(frame, gmPreview = false) {
    let snap = frame?.creep
    const hasServer = Boolean(snap && snap.runs && snap.runs.length > 0)
    const sourceChanged = hasServer !== this.hasServerData
    this.hasServerData = hasServer
    if (!hasServer && gmPreview && frame && (frame.rosterMode !== undefined || this.map === 'training')) {
      snap = this.buildPreviewSnapshot(frame)
    }
    if (!snap || !snap.runs || snap.runs.length === 0) {
      if (this.hasData) {
        this.hasData = false
        this.lastRevision = -1
        this.lastPadSignature = ''
        this.lastBuildAt = -Infinity
        this.pendingBuild = null
        this.previewKey = ''
        this.root.visible = false
        for (const chunk of this.chunks.values()) chunk.mesh.visible = false
      }
      return
    }

    const {pads, signature} = this.collectZergPads(frame)
    if (
      snap.revision === this.lastRevision &&
      signature === this.lastPadSignature &&
      snap.cols === this.cols &&
      snap.rows === this.rows
    ) {
      this.pendingBuild = null
      return
    }

    // Use the same match clock as the interpolated surface update. Pausing
    // the game must not age a pending upload or advance creep independently.
    const now = (frame.tick ?? 0) * 1000 / HZ
    const structural = sourceChanged || !this.hasData || signature !== this.lastPadSignature || snap.cols !== this.cols || snap.rows !== this.rows
    if (!structural && now >= this.lastBuildAt && now - this.lastBuildAt < 220) {
      this.pendingBuild = {snap, pads, signature}
      return
    }
    this.commitBuild(snap, pads, signature, now)
  }

  commitBuild(snap, pads, signature, now) {
    this.pendingBuild = null
    this.lastBuildAt = now
    this.lastRevision = snap.revision
    this.lastPadSignature = signature
    this.cell = snap.cell || CREEP_CELL
    const {cols, rows, runs} = snap
    this.privateEnsureBuffers(cols, rows)

    const {width, height} = mapSize(this.map)
    const spanW = cols * this.cell
    const spanH = rows * this.cell
    this.uniforms.uWorldSpan.value.set(spanW, spanH)

    const raw = this.rawGrid
    raw.fill(0)
    let p = 0
    while (p < runs.length) {
      const start = runs[p]
      const len = runs[p + 1]
      for (let k = 0; k < len; k++) {
        raw[start + k] = runs[p + 2 + k]
      }
      p += 2 + len
    }

    const chunksX = Math.max(1, Math.ceil(width / CHUNK_WORLD))
    const chunksZ = Math.max(1, Math.ceil(height / CHUNK_WORLD))
    const activeChunks = new Set()
    const texelWorld = this.cell / this.upsample

    this.sdfWorkspace.build({
      raw,
      cols,
      rows,
      upsample: this.upsample,
      texelWorld,
      waterMask: this.waterMask,
      zergPads: pads,
      outHalf: this.fieldTexture.image.data,
      chunkWorld: CHUNK_WORLD,
      chunksX,
      chunksZ,
      activeChunks,
    })

    this.fieldTexture.needsUpdate = true
    this.hasData = activeChunks.size > 0
    this.syncChunks(activeChunks, width, height)
  }

  buildPreviewSnapshot(frame) {
    const {width, height} = mapSize(this.map)
    const cols = Math.max(1, Math.ceil(width / CREEP_CELL))
    const rows = Math.max(1, Math.ceil(height / CREEP_CELL))
    const selfTeam = frame.viewerTeam ?? 0
    // Preserve the fixed training sample location outside roster matches.
    const anchor = frame.rosterMode === undefined ? {x: 1162, y: 978} : frame.entities?.find(e => e.team === selfTeam && D[e.kind]?.building)
      ?? frame.entities?.find(e => e.team === selfTeam)
      ?? {x: width * 0.25, y: height * 0.65}
    const ax = Math.round(anchor.x / CREEP_CELL)
    const ay = Math.round(anchor.y / CREEP_CELL)
    const key = `${this.map}:${ax}:${ay}`
    if (key === this.previewKey && this.cachedPreview) return this.cachedPreview
    this.previewKey = key
    const runs = []
    const rCells = 13
    for (let cy = Math.max(0, ay - rCells); cy <= Math.min(rows - 1, ay + rCells); cy++) {
      let start = -1
      const vals = []
      for (let cx = Math.max(0, ax - rCells); cx <= Math.min(cols - 1, ax + rCells); cx++) {
        const d = Math.hypot(cx - ax, cy - ay)
        if (d <= rCells + 0.35) {
          const idx = cy * cols + cx
          if (start < 0) start = idx
          const dist6 = Math.min(63, Math.round((d / rCells) * 63))
          vals.push(63 | (1 << 6) | (dist6 << 7))
        } else if (start >= 0) {
          runs.push(start, vals.length, ...vals)
          start = -1
          vals.length = 0
        }
      }
      if (start >= 0) runs.push(start, vals.length, ...vals)
    }
    this.cachedPreview = {cols, rows, cell: CREEP_CELL, revision: -900000 - ax * 512 - ay, runs}
    return this.cachedPreview
  }

  syncChunks(activeKeys, mapW, mapH) {
    for (const [key, chunk] of this.chunks) {
      if (!activeKeys.has(key)) chunk.mesh.visible = false
    }
    const relief = hasRelief(this.map) ? stormRegion(this.map) : null
    for (const key of activeKeys) {
      let chunk = this.chunks.get(key)
      if (!chunk) {
        const cx = key % 1024
        const cz = (key - cx) / 1024
        const x0 = cx * CHUNK_WORLD
        const z0 = cz * CHUNK_WORLD
        const spanX = Math.min(CHUNK_WORLD, mapW - x0)
        const spanZ = Math.min(CHUNK_WORLD, mapH - z0)
        if (spanX <= 0 || spanZ <= 0) continue
        const segX = Math.max(8, Math.round((spanX / CHUNK_WORLD) * CHUNK_SEG))
        const segZ = Math.max(8, Math.round((spanZ / CHUNK_WORLD) * CHUNK_SEG))
        const geo = spanX === CHUNK_WORLD && spanZ === CHUNK_WORLD
          ? this.prepareChunkPlane().clone()
          : new T.PlaneGeometry(spanX, spanZ, segX, segZ).rotateX(-Math.PI / 2)
        const centerX = x0 + spanX * 0.5
        const centerZ = z0 + spanZ * 0.5
        if (relief) fitCreepChunk(geo, relief, centerX, centerZ)
        const mesh = new T.Mesh(geo, this.material)
        mesh.position.set(centerX, 0, centerZ)
        mesh.receiveShadow = true
        mesh.castShadow = false
        mesh.userData.skipFieldDepth = true
        mesh.matrixAutoUpdate = false
        mesh.updateMatrix()
        mesh.renderOrder = GROUND_SURFACE_RENDER_ORDER
        this.root.add(mesh)
        chunk = {mesh, x0, z0, x1: x0 + spanX, z1: z0 + spanZ}
        this.chunks.set(key, chunk)
      }
      chunk.mesh.visible = true
    }
  }

  update(time, settings, poses, surface, camera = null, selected = null) {
    if (this.pendingBuild) {
      const now = time * 1000
      if (now - this.lastBuildAt >= 220) {
        const b = this.pendingBuild
        this.commitBuild(b.snap, b.pads, b.signature, now)
      }
    }
    if (!this.hasData) {
      this.root.visible = false
      return
    }
    this.root.visible = true
    const state = this.state.update(time, settings)
    const u = this.uniforms
    const cover = groundSnow(settings)
    const hasSnowTex = !hasRelief(this.map) && surface?.snowTexture && surface?.snowSize
    u.uTime.value = time
    u.uRain.value = state.rain
    u.uSinceFall.value = state.sinceFall
    u.uSnow.value = state.snow * Math.min(1, Math.max(0.25, cover * 6), settings.snowDepth ?? 1)
    u.uSnowMap.value = hasSnowTex ? surface.snowTexture : this.empty
    u.uSnowScale.value = (hasSnowTex && cover > 0 && settings.scene === 'terrain') ? surface.snowSize.heightScale : 0
  }

  ringClearance(x, z, r) {
    if (!this.root.visible || !this.hasData || this.cols === 0) return 0
    const pad = r + 20
    const minCx = Math.max(0, Math.floor((x - pad) / this.cell))
    const maxCx = Math.min(this.cols - 1, Math.floor((x + pad) / this.cell))
    const minCy = Math.max(0, Math.floor((z - pad) / this.cell))
    const maxCy = Math.min(this.rows - 1, Math.floor((z + pad) / this.cell))
    for (let cy = minCy; cy <= maxCy; cy++) {
      const off = cy * this.cols
      for (let cx = minCx; cx <= maxCx; cx++) {
        if ((this.rawGrid[off + cx] & 63) > 0) return 1.65
      }
    }
    return 0
  }

  buildPrewarmMesh() {
    const geo = new T.PlaneGeometry(16, 16, 1, 1).rotateX(-Math.PI / 2)
    const mesh = new T.Mesh(geo, this.material)
    mesh.receiveShadow = true
    mesh.castShadow = false
    mesh.frustumCulled = false
    mesh.userData.skipFieldDepth = true
    return mesh
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    this.clearChunks()
    this.chunkPlane?.dispose()
    this.chunkPlane = null
    this.root.removeFromParent()
    this.material.dispose()
    this.fieldTexture.dispose()
    this.empty.dispose()
    for (const map of this.maps) map.dispose()
  }
}
