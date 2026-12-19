import * as T from 'three'
import {CREEP_CELL, D, coastalWalkable, hasRelief, mapSize, stormRegion} from '../../../../domain/shared.ts'
import {CreepState} from './state.ts'
import {groundSnow} from '../terrain/snowpack.ts'
import {disposeTree} from '../resources.mjs'
import {CreepSdfWorkspace, bakeVascularRosetteAtlas} from './bio-rosette.mjs'

const CHUNK_WORLD = 1024
const CHUNK_SEG = 128 // 8 world units per vertex — hugs Storm ramps & sculpts 3D vascular folds
const GROUND_SURFACE_RENDER_ORDER = 1 // Matches RENDER_ORDER.GROUND_SURFACE in src/presentation/render-order.mjs
const MAX_SOURCES = 20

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

function sourceExtentForEntity(e) {
  if (e.kind === 'sc2_hatchery' || e.kind === 'sc2_lair' || e.kind === 'sc2_hive') return 462
  if (e.kind === 'sc2_creep_tumor') return 378
  if ((e.kind === 'sc2_overlord' || e.kind === 'sc2_overseer') && e.generatingCreep) return 236
  if (e.kind === 'sc2_nydus_network' && (e.build ?? 1) >= 1) return 236
  return 0
}

function sourcePriority(extent) {
  return extent > 420 ? 3 : extent > 300 ? 2 : 1
}

/**
 * Multi-source dynamic 3D Zerg living-tissue creep renderer.
 * Combines a HalfFloat 2D Euclidean Signed Distance Field (C2-smooth perimeter, zero grid staircases)
 * with Environment-03.3's procedural multi-generation branching arterial rosettes, tapering 3D root tendrils,
 * translucent blister vesicles, colored wet-mucus specular, rain ripples/runoff, and staggered snow melting.
 */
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
  rememberedSources = new Map()

  constructor(scene) {
    this.scene = scene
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

    this.dummyRosette = new T.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1, T.RGBAFormat)
    this.dummyRosette.needsUpdate = true
    this.rosetteTexture = null

    this.uniforms = {
      uField: {value: this.fieldTexture},
      uRosette: {value: this.dummyRosette},
      uTime: {value: 0},
      uRain: {value: 0},
      uSnow: {value: 0},
      uSinceFall: {value: 0},
      uSnowMap: {value: this.dummyRosette},
      uSnowScale: {value: 0},
      uWorldSpan: {value: new T.Vector2(2560, 1664)},
      uSourceCount: {value: 0},
      uSourcePosScale: {value: Array.from({length: MAX_SOURCES}, () => new T.Vector4(0, 0, 1 / 462, 0))},
      uSourceRot: {value: Array.from({length: MAX_SOURCES}, () => new T.Vector2(1, 0))},
      uContactCount: {value: 0},
      uContacts: {value: Array.from({length: 32}, () => new T.Vector3())},
    }

    this.material = new T.MeshPhysicalMaterial({
      color: 0x573148,
      roughness: 0.41,
      metalness: 0.04,
      specularIntensity: 1.35,
      specularColor: new T.Color(0xb18cff),
      transparent: true,
      depthWrite: true,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      side: T.DoubleSide,
    })
    this.material.customProgramCacheKey = () => 'faultline-live-creep-03'
    this.material.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, this.uniforms)
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\n' + vertexCommon)
        .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' + normalVertex)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + displaceVertex)
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\n' + fragmentCommon)
        .replace('#include <color_fragment>', '#include <color_fragment>\n' + colorFragment)
        .replace(
          '#include <normal_fragment_maps>',
          '#include <normal_fragment_maps>\n' + normalFragment,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.46, 0.17, clamp(uRain * 0.82 + vWetFilm + vVeinGloss * 0.36, 0.0, 1.0));',
        )
    }

    this.depthMaterial = new T.MeshDepthMaterial({
      depthPacking: T.RGBADepthPacking,
      side: T.DoubleSide,
    })
    this.depthMaterial.customProgramCacheKey = () => 'faultline-live-creep-depth-03'
    this.depthMaterial.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, this.uniforms)
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\n' + vertexCommon)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + displaceVertex)
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          '#include <common>\n' + depthFragmentCommon,
        )
        .replace(
          '#include <alphatest_fragment>',
          '#include <alphatest_fragment>\nvec4 q = texture2D(uField, vFieldUv);\nvec4 ros = sampleVascularField(vTissueXZ);\nif (creepFrontWorld(q, ros, 0.0, vTissueXZ) <= 6.5) discard;',
        )
    }

    this.chunks = new Map()
    this.rawGrid = new Uint16Array(0)
    this.waterMask = new Uint8Array(0)
  }

  ensureRosette() {
    if (this.rosetteTexture) return
    this.rosetteTexture = bakeVascularRosetteAtlas()
    this.uniforms.uRosette.value = this.rosetteTexture
  }

  setMap(map) {
    if (this.map === map && this.chunks.size === 0) return
    this.map = map
    this.clearChunks()
    this.lastRevision = -1
    this.lastPadSignature = ''
    this.hasData = false
    this.rememberedSources.clear()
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
    this.hasData = false
    this.hasServerData = false
    this.previewKey = ''
    this.rememberedSources.clear()
    this.uniforms.uSourceCount.value = 0
    this.root.visible = false
    for (const chunk of this.chunks.values()) chunk.mesh.visible = false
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

  syncSources(frame, gmPreview) {
    const entities = frame?.entities
    if (entities) {
      for (let i = 0; i < entities.length; i++) {
        const e = entities[i]
        if (e.hp <= 0 || e.started === false) continue
        const extent = sourceExtentForEntity(e)
        if (extent <= 0) continue
        const idNum = Number(e.id) || (i + 1)
        const h1 = Math.imul(idNum, 2654435761) >>> 0
        const h2 = Math.imul(idNum, 1597334677) >>> 0
        const quadrant = h1 & 3
        const angle = ((h2 % 360) * Math.PI) / 180
        this.rememberedSources.set(idNum, {
          id: idNum,
          x: e.x,
          y: e.y,
          invExtent: 1 / extent,
          priority: sourcePriority(extent),
          quadrant,
          cosA: Math.cos(angle),
          sinA: Math.sin(angle),
        })
      }
    }

    // Prune remembered sources only after their creep footprint has completely decayed
    if (this.cols > 0 && this.rows > 0) {
      for (const [id, src] of this.rememberedSources) {
        const cx = Math.max(0, Math.min(this.cols - 1, Math.floor(src.x / this.cell)))
        const cy = Math.max(0, Math.min(this.rows - 1, Math.floor(src.y / this.cell)))
        if ((this.rawGrid[cy * this.cols + cx] & 63) === 0) {
          this.rememberedSources.delete(id)
        }
      }
    }

    const list = Array.from(this.rememberedSources.values())
    if (list.length === 0 && gmPreview && this.previewAnchor) {
      list.push({
        id: -1,
        x: this.previewAnchor.x,
        y: this.previewAnchor.y,
        invExtent: 1 / 462,
        priority: 3,
        quadrant: 0,
        cosA: 1,
        sinA: 0,
      })
    }

    list.sort((a, b) => b.priority - a.priority || a.id - b.id)
    const count = Math.min(MAX_SOURCES, list.length)
    this.uniforms.uSourceCount.value = count
    for (let i = 0; i < count; i++) {
      const s = list[i]
      this.uniforms.uSourcePosScale.value[i].set(s.x, s.y, s.invExtent, s.quadrant)
      this.uniforms.uSourceRot.value[i].set(s.cosA, s.sinA)
    }
  }

  accept(frame, gmPreview = false) {
    let snap = frame?.creep
    const hasServer = Boolean(snap && snap.runs && snap.runs.length > 0)
    this.hasServerData = hasServer
    if (!hasServer && gmPreview && frame?.rosterMode !== undefined) {
      snap = this.buildPreviewSnapshot(frame)
    }
    if (!snap || !snap.runs || snap.runs.length === 0) {
      if (this.hasData) {
        this.hasData = false
        this.lastRevision = -1
        this.lastPadSignature = ''
        this.previewKey = ''
        this.rememberedSources.clear()
        this.uniforms.uSourceCount.value = 0
        this.root.visible = false
        for (const chunk of this.chunks.values()) chunk.mesh.visible = false
      }
      return
    }

    this.ensureRosette()
    const {pads, signature} = this.collectZergPads(frame)
    if (
      snap.revision === this.lastRevision &&
      signature === this.lastPadSignature &&
      snap.cols === this.cols &&
      snap.rows === this.rows
    ) {
      this.syncSources(frame, gmPreview)
      return
    }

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

    this.syncSources(frame, gmPreview)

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
    const anchor = frame.entities?.find(e => e.team === 0 && D[e.kind]?.building)
      ?? frame.entities?.find(e => e.team === 0)
      ?? {x: width * 0.25, y: height * 0.65}
    this.previewAnchor = {x: anchor.x, y: anchor.y}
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
        const geo = new T.PlaneGeometry(spanX, spanZ, segX, segZ).rotateX(-Math.PI / 2)
        const centerX = x0 + spanX * 0.5
        const centerZ = z0 + spanZ * 0.5
        if (relief) {
          const pos = geo.attributes.position
          for (let i = 0; i < pos.count; i++) {
            const wx = centerX + pos.getX(i)
            const wz = centerZ + pos.getZ(i)
            pos.setY(i, relief.heightAt(wx, wz))
          }
          geo.computeVertexNormals()
        }
        const mesh = new T.Mesh(geo, this.material)
        mesh.position.set(centerX, 0, centerZ)
        mesh.receiveShadow = true
        mesh.castShadow = true
        mesh.customDepthMaterial = this.depthMaterial
        mesh.renderOrder = GROUND_SURFACE_RENDER_ORDER
        this.root.add(mesh)
        chunk = {mesh, x0, z0, x1: x0 + spanX, z1: z0 + spanZ}
        this.chunks.set(key, chunk)
      }
      chunk.mesh.visible = true
    }
  }

  update(time, settings, poses, surface) {
    if (!this.hasData) {
      this.root.visible = false
      return
    }
    this.root.visible = true
    const state = this.state.update(time, {...settings, creep: true})
    const u = this.uniforms
    const cover = groundSnow(settings)
    const hasSnowTex = !hasRelief(this.map) && surface?.snowTexture && surface?.snowSize
    u.uTime.value = time
    u.uRain.value = state.rain
    u.uSinceFall.value = state.sinceFall
    u.uSnow.value = state.snow * Math.min(1, Math.max(0.25, cover * 6), settings.snowDepth ?? 1)
    u.uSnowMap.value = hasSnowTex ? surface.snowTexture : this.dummyRosette
    u.uSnowScale.value = (hasSnowTex && cover > 0 && settings.scene === 'terrain') ? surface.snowSize.heightScale : 0

    // Compress living tissue underneath grounded units & structures near active creep
    const contacts = []
    if (poses && this.cols > 0) {
      for (let i = 0; i < poses.length && contacts.length < 32; i++) {
        const e = poses[i]
        if (e.flying || e.kind === 'ore' || e.kind === 'sc2_mineral' || e.kind === 'sc2_geyser') continue
        const cx = Math.floor(e.x / this.cell)
        const cy = Math.floor(e.y / this.cell)
        if (cx >= 0 && cy >= 0 && cx < this.cols && cy < this.rows && this.rawGrid[cy * this.cols + cx] > 0) {
          contacts.push(e)
        }
      }
    }
    u.uContactCount.value = contacts.length
    for (let i = 0; i < contacts.length; i++) {
      const e = contacts[i]
      u.uContacts.value[i].set(e.x, e.y, (D[e.kind]?.r ?? 16) * 1.42)
    }
  }

  ringClearance(x, z, r) {
    if (!this.root.visible || !this.hasData || this.cols === 0) return 0
    const minCx = Math.max(0, Math.floor((x - r) / this.cell))
    const maxCx = Math.min(this.cols - 1, Math.floor((x + r) / this.cell))
    const minCy = Math.max(0, Math.floor((z - r) / this.cell))
    const maxCy = Math.min(this.rows - 1, Math.floor((z + r) / this.cell))
    for (let cy = minCy; cy <= maxCy; cy++) {
      const off = cy * this.cols
      for (let cx = minCx; cx <= maxCx; cx++) {
        if ((this.rawGrid[off + cx] & 63) >= 8) return 4.6
      }
    }
    return 0
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    this.clearChunks()
    this.root.removeFromParent()
    this.depthMaterial.dispose()
    this.material.dispose()
    this.fieldTexture.dispose()
    this.dummyRosette.dispose()
    this.rosetteTexture?.dispose()
    disposeTree(this.root)
  }
}

const sharedVascularGlsl = `
uniform sampler2D uField;
uniform sampler2D uRosette;
uniform int uSourceCount;
uniform vec4 uSourcePosScale[${MAX_SOURCES}];
uniform vec2 uSourceRot[${MAX_SOURCES}];

float hashC(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}
vec2 hash2C(vec2 p) {
  return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453123);
}
float noiseC(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hashC(i), hashC(i + vec2(1.0, 0.0)), f.x),
    mix(hashC(i + vec2(0.0, 1.0)), hashC(i + 1.0), f.x),
    f.y
  );
}
float fbmC(vec2 p) {
  const mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  float v = 0.52 * noiseC(p);
  p = rot * p * 2.07;
  v += 0.31 * noiseC(p);
  p = rot * p * 2.13;
  v += 0.17 * noiseC(p);
  return v;
}

vec4 sampleRosetteQuadrant(vec2 localNorm, float quad) {
  vec2 qBase = vec2(mod(quad, 2.0), floor(quad * 0.5)) * 0.5;
  vec2 uv = qBase + clamp(localNorm * 0.5 + 0.5, 0.008, 0.992) * 0.5;
  return texture2D(uRosette, uv);
}

// Evaluate overlapping active Zerg creep sources (Hatcheries, Tumors, Overlords) with a seamless
// world-space jittered vascular rosette fallback for unscouted fog-edge creep or 20+ tumor macro games.
// Returns: R = arterial vessel cord (0..1), G = adhesive collar bed (0..1), B = 3D relief (0..1), A = clear vesicles (0..1)
vec4 sampleVascularField(vec2 p) {
  vec4 ros = vec4(0.0);
  float knownCov = 0.0;
  for (int i = 0; i < ${MAX_SOURCES}; i++) {
    if (i >= uSourceCount) break;
    vec4 src = uSourcePosScale[i];
    vec2 d = (p - src.xy) * src.z;
    float r2 = dot(d, d);
    if (r2 < 0.98) {
      vec2 cs = uSourceRot[i];
      vec2 rotD = vec2(cs.x * d.x - cs.y * d.y, cs.y * d.x + cs.x * d.y);
      vec4 s = sampleRosetteQuadrant(rotD, src.w);
      ros = max(ros, s);
      knownCov = max(knownCov, smoothstep(0.98, 0.64, sqrt(r2)));
    }
  }
  if (knownCov < 0.96) {
    vec4 lat = vec4(0.0);
    vec2 baseId = floor(p / 500.0 - 0.5);
    for (int jy = 0; jy <= 1; jy++) {
      for (int jx = 0; jx <= 1; jx++) {
        vec2 cid = baseId + vec2(float(jx), float(jy));
        vec2 rnd = hash2C(cid + 17.0);
        vec2 center = (cid + 0.5) * 500.0 + (rnd - 0.5) * 146.0;
        vec2 d = (p - center) * (1.0 / 452.0);
        if (dot(d, d) < 0.98) {
          float ang = 6.2831853 * hashC(cid + 61.0);
          float ca = cos(ang), sa = sin(ang);
          vec2 rotD = vec2(ca * d.x - sa * d.y, sa * d.x + ca * d.y);
          float quad = floor(hashC(cid + 103.0) * 4.0);
          lat = max(lat, sampleRosetteQuadrant(rotD, quad));
        }
      }
    }
    ros = max(ros, lat * (1.0 - knownCov));
  }
  return ros;
}

// Strict monotonic low-gradient bay undulation (|grad| < 0.56 < 1.0 -> mathematically zero floating islands)
// plus connected branching arterial root tendrils extending 16..35 world units ahead of scalloped bays.
float creepFrontWorld(vec4 q, vec4 ros, float fineCap, vec2 p) {
  float sdf = q.r;
  float shore = q.b;
  float macroBay = (fbmC(p * 0.0082 + 5.7) - 0.5) * 25.0
                 + (fbmC(p * 0.0215 + 19.3) - 0.5) * 10.5
                 + (noiseC(p * 0.145) - 0.5) * 1.7;
  float rootOutreach = shore * (ros.g * 12.5 + ros.r * 25.5 + fineCap * 4.2);
  return sdf + macroBay + rootOutreach;
}
`

const vertexCommon = `
uniform sampler2D uSnowMap;
uniform float uTime, uSnowScale;
uniform vec2 uWorldSpan;
uniform int uContactCount;
uniform vec3 uContacts[32];
varying vec2 vFieldUv, vTissueXZ;
` + sharedVascularGlsl + `
float liveTissueHeight(vec2 uv, vec2 p) {
  vec4 q = texture2D(uField, uv);
  if (q.r < -56.0) return 0.0;
  vec4 ros = sampleVascularField(p);
  float front = creepFrontWorld(q, ros, 0.0, p);
  float body = smoothstep(1.5, 22.0, front);
  float rootCord = smoothstep(-1.5, 3.0, front) * ros.r;
  if (body <= 0.0001 && rootCord <= 0.0001) return 0.0;
  float breath = 0.08 * sin(1.48 * uTime - 16.0 * q.g) * clamp(q.a, 0.25, 1.0);
  return body * (2.65 + 1.55 * ros.b + 0.72 * ros.a + breath) + rootCord * 1.15 * (1.0 - body);
}
`

const normalVertex = `
vec3 wPosN = (modelMatrix * vec4(position, 1.0)).xyz;
vec2 pN = wPosN.xz;
vec2 uvN = pN / uWorldSpan;
float stepN = 6.0;
vec2 duX = vec2(stepN / uWorldSpan.x, 0.0);
vec2 duZ = vec2(0.0, stepN / uWorldSpan.y);
float hl = liveTissueHeight(uvN - duX, pN - vec2(stepN, 0.0));
float hr = liveTissueHeight(uvN + duX, pN + vec2(stepN, 0.0));
float hd = liveTissueHeight(uvN - duZ, pN - vec2(0.0, stepN));
float hu = liveTissueHeight(uvN + duZ, pN + vec2(0.0, stepN));
objectNormal = normalize(objectNormal + vec3((hl - hr) * 0.42, 0.0, (hd - hu) * 0.42));
`

const displaceVertex = `
vec3 wPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
vTissueXZ = wPos.xz;
vFieldUv = vTissueXZ / uWorldSpan;
float contact = 0.0;
for (int i = 0; i < 32; i++) {
  if (i >= uContactCount) break;
  float r = uContacts[i].z;
  contact = max(contact, 1.0 - smoothstep(r * 0.88, r * 1.20, distance(vTissueXZ, uContacts[i].xy)));
}
float snowLift = 0.0;
if (uSnowScale > 0.0) {
  vec2 pixel = 1.0 / vec2(textureSize(uSnowMap, 0));
  vec2 snowUv = clamp(vFieldUv, 0.0, 1.0) * (1.0 - pixel) + 0.5 * pixel;
  vec2 snowBed = texture2D(uSnowMap, snowUv).rg;
  contact = snowBed.g;
  snowLift = snowBed.r * uSnowScale;
}
float hTissue = liveTissueHeight(vFieldUv, vTissueXZ);
transformed.y += snowLift + hTissue * (1.0 - 0.93 * contact) + (hTissue > 0.001 ? 0.06 : 0.0);
`

const depthFragmentCommon = `
varying vec2 vFieldUv, vTissueXZ;
` + sharedVascularGlsl

const fragmentCommon = `
uniform float uTime, uRain, uSnow, uSinceFall;
uniform vec2 uWorldSpan;
varying vec2 vFieldUv, vTissueXZ;
float vWetFilm = 0.0;
float vVeinGloss = 0.0;
vec2 vMicroGrad = vec2(0.0);
` + sharedVascularGlsl + `
// Subtle drifting capillary filament web between major branching vessels (bio-field.mjs lines 80-88, 105-106)
vec2 capillarySubNet(vec2 p) {
  vec2 warp = vec2(fbmC(p * 0.022 + 13.1), fbmC(p * 0.022 + vec2(41.9, 23.7))) - 0.5;
  vec2 wp = p * vec2(0.048, 0.056) + warp * 0.82;
  vec2 ip = floor(wp), fp = fract(wp);
  float d1 = 8.0, d2 = 8.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 o = 0.12 + 0.76 * hash2C(ip + g);
      vec2 r = g + o - fp;
      float d = dot(r, r);
      if (d < d1) { d2 = d1; d1 = d; }
      else if (d < d2) { d2 = d; }
    }
  }
  float delta = sqrt(d2) - sqrt(d1);
  float fine = clamp(1.0 - delta / 0.155, 0.0, 1.0);
  return vec2(fine * fine, clamp(delta / 0.46, 0.0, 1.0));
}

float pixelRelief(vec2 p, vec2 uv) {
  vec4 q = texture2D(uField, uv);
  vec4 ros = sampleVascularField(p);
  float front = creepFrontWorld(q, ros, 0.0, p);
  float lip = smoothstep(-1.5, 16.0, front);
  return lip * (0.65 + 1.35 * ros.b + 0.55 * ros.r + 0.60 * ros.a) + smoothstep(-1.8, 2.2, front) * ros.r * 0.55;
}

vec3 rainReliefB(vec2 p) {
  vec2 cell = floor(p / 19.0);
  vec3 ripple = vec3(0.0);
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 id = cell + vec2(float(i), float(j));
      float seed = hashC(id), period = 2.3 + seed * 1.1;
      float age = mod(uTime + seed * 13.7, period);
      vec2 center = (id + vec2(0.19 + 0.62 * hashC(id + 13.0), 0.19 + 0.62 * hashC(id + 37.0))) * 19.0;
      vec2 off = p - center;
      float r = max(length(off), 0.01), radius = age * 7.4;
      float delta = r - radius;
      float envelope = smoothstep(0.0, 0.10, age) * (1.0 - smoothstep(0.54, 1.03, age));
      float bell = exp(-0.57 * delta * delta) * envelope;
      float wave = sin(delta * 3.5);
      float h = 0.092 * bell * wave;
      float derivative = 0.092 * bell * (3.5 * cos(delta * 3.5) - 1.14 * delta * wave);
      ripple += vec3(h, derivative * off / r);
    }
  }
  return ripple;
}

vec3 snowPatchesB(vec2 p) {
  vec2 cell = floor(p / 13.0);
  vec3 cover = vec3(0.0);
  float flux = (1.0 + 0.39 * sin(0.45 * uTime) + 0.14 * cos(1.2 * uTime)) / 1.53;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 id = cell + vec2(float(i), float(j));
      float seed = hashC(id), period = 7.2 + 2.1 * seed;
      float age = mod(uTime + seed * 21.3, period);
      if (age < uSinceFall) continue;
      float cycle = floor((uTime + seed * 21.3) / period);
      float random = hashC(id + cycle * 0.731);
      if (hashC(id * 1.31 + cycle * 1.19 + 83.0) > 0.28) continue;
      vec2 center = (id + vec2(0.06 + 0.88 * hashC(id + cycle + 7.0), 0.06 + 0.88 * hashC(id - cycle + 29.0))) * 13.0;
      vec2 off = p - center;
      float angle = 6.2831853 * hashC(id + cycle + 57.0);
      float ca = cos(angle), sa = sin(angle);
      vec2 local = vec2(ca * off.x - sa * off.y, sa * off.x + ca * off.y);
      float stretch = 0.72 + 0.85 * hashC(id - cycle + 43.0);
      float attach = smoothstep(0.0, 0.45, age);
      float melt = smoothstep(1.85, 5.15, age);
      float larger = 1.0 + 0.22 * step(0.83, random);
      float radius = (3.65 + 2.9 * random) * larger * attach * (1.0 - 0.93 * melt);
      float broad = noiseC(p * 0.205 + id * 7.1);
      float torn = noiseC(p * 0.67 + id * 13.7);
      float fine = noiseC(p * 1.73 + id * 2.3);
      float edgeNoise = 3.35 * (broad - 0.5) + 1.65 * (torn - 0.5) + 0.47 * (fine - 0.5);
      float r = length(local * vec2(stretch, 1.0 / stretch));
      float edge = r - radius + edgeNoise * attach * (1.0 - 0.58 * melt);
      float life = (1.0 - smoothstep(4.45, 5.35, age)) * smoothstep(0.0, 0.17, age);
      float broken = smoothstep(0.16 + 0.35 * melt, 0.39 + 0.35 * melt, 0.52 * broad + 0.34 * torn + 0.14 * fine);
      float powder = (1.0 - smoothstep(-0.68, 0.58, edge)) * life * broken;
      powder *= 0.73 + 0.27 * smoothstep(0.17, 0.79, fine);
      float rim = exp(-1.8 * edge * edge) * smoothstep(0.80, 2.65, age) * (1.0 - smoothstep(4.8, 5.7, age));
      rim *= 0.54 + 0.46 * broken;
      float film = (1.0 - smoothstep(4.1, 6.45, age)) * smoothstep(1.65, 3.15, age);
      film *= 1.0 - smoothstep(3.7 + random * 2.7, 6.3 + random * 2.7, r + edgeNoise * 0.65);
      float supply = smoothstep(0.12, 0.65, flux + 0.20 * seed);
      cover = max(cover, vec3(powder, rim, film) * supply);
    }
  }
  return cover;
}
`

const colorFragment = `
vec4 q = texture2D(uField, vFieldUv);
if (q.r < -54.0) discard;

vec4 ros = sampleVascularField(vTissueXZ);
vec2 cap = capillarySubNet(vTissueXZ);
float frontWorld = creepFrontWorld(q, ros, cap.x, vTissueXZ);
if (frontWorld <= -2.1) discard;

// Per-pixel 3D relief normal gradient across +/-1.4 world units (smooth curved veins & beveled flesh edge)
float eps = 1.4;
float hC = smoothstep(-1.5, 16.0, frontWorld) * (0.65 + 1.35 * ros.b + 0.55 * ros.r + 0.60 * ros.a)
         + smoothstep(-1.8, 2.2, frontWorld) * ros.r * 0.55 + cap.x * 0.14;
float hX = pixelRelief(vTissueXZ + vec2(eps, 0.0), vFieldUv + vec2(eps / uWorldSpan.x, 0.0));
float hZ = pixelRelief(vTissueXZ + vec2(0.0, eps), vFieldUv + vec2(0.0, eps / uWorldSpan.y));
vMicroGrad = vec2((hC - hX) * 0.62, (hC - hZ) * 0.62);

// Feeding strands & root tendrils directly follow Environment-03.3 bio.frag (index.mjs lines 200-209)
float strands = clamp(0.21 * ros.g + 0.82 * ros.r + 0.25 * cap.x, 0.0, 1.0);
float body = smoothstep(1.8, 20.5, frontWorld);
float roots = smoothstep(0.10, 0.52, strands);
float opacity = smoothstep(-2.1, 2.1, frontWorld) * mix(0.23 + 0.74 * roots, 0.994, body);

float grain = noiseC(vTissueXZ * 0.135);
float salt = noiseC(vTissueXZ * 0.37);
float heightTex = clamp(0.24 + 0.58 * ros.b + 0.10 * cap.y + 0.08 * cap.x + 0.14 * (fbmC(vTissueXZ * 0.032) - 0.5), 0.0, 1.0);
float vigor = clamp(q.a, 0.26, 1.0);
float pulse = pow(0.5 + 0.5 * sin(uTime * 3.33 - q.g * 22.0 + grain * 1.9), 4.0) * smoothstep(0.32, 0.95, vigor);
float alive = 0.64 + 0.36 * vigor;

vec3 meat = mix(vec3(0.113, 0.057, 0.121), vec3(0.269, 0.124, 0.215), clamp(0.36 * heightTex + 0.44 * grain + 0.20 * salt, 0.0, 1.0));
vec3 cord = mix(vec3(0.188, 0.078, 0.162), vec3(0.372, 0.154, 0.256), 0.56 * strands + 0.22 * pulse);
vec3 tissueColor = mix(meat, cord, strands * mix(0.88, 0.50, body));
float vesicles = smoothstep(0.14, 0.78, ros.a);
tissueColor = mix(tissueColor, vec3(0.292, 0.108, 0.266) + vec3(0.102, 0.034, 0.060) * pulse, 0.46 * vesicles);
tissueColor *= (0.91 + 0.09 * grain) * alive;

vVeinGloss = clamp(strands * 0.62 + vesicles * 0.88 + (1.0 - body) * 0.28, 0.0, 1.0);

if (uRain > 0.0) {
  float stream = pow(0.5 + 0.5 * sin(vTissueXZ.x * 0.16 + vTissueXZ.y * 0.13 - uTime * 4.9 + heightTex * 15.0), 7.0);
  tissueColor *= mix(1.0, 0.86, uRain);
  tissueColor += vec3(0.026, 0.038, 0.048) * stream * strands * uRain;
}
if (uSnow > 0.0) {
  vec3 snow = snowPatchesB(vTissueXZ) * uSnow;
  tissueColor = mix(tissueColor, vec3(0.34, 0.48, 0.61), 0.31 * snow.y);
  tissueColor = mix(tissueColor, vec3(0.77, 0.855, 0.94), snow.x * 0.96);
  vWetFilm = snow.z + 0.38 * snow.y;
}
diffuseColor.rgb = sRGBTransferEOTF(vec4(tissueColor, 1.0)).rgb;
diffuseColor.a *= opacity;
`

const normalFragment = `
vec3 microN = vec3(vMicroGrad.x, 0.0, vMicroGrad.y);
if (uRain > 0.001) {
  vec3 impacts = rainReliefB(vTissueXZ);
  microN += vec3(-impacts.y, 0.0, -impacts.z) * uRain;
}
normal = normalize(normal + mat3(viewMatrix) * microN);
`
