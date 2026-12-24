import * as T from 'three'
import {CREEP_CELL, D, coastalWalkable, hasRelief, mapSize, stormRegion} from '../../../../domain/shared.ts'
import {CreepState} from './state.ts'
import {groundSnow} from '../terrain/snowpack.ts'
import {disposeTree} from '../resources.mjs'
import {CreepSdfWorkspace, bakeVascularRosettePair} from './bio-rosette.mjs'

const CHUNK_WORLD = 1024
const CHUNK_SEG = 128 // 8 world units per vertex — hugs Storm ramps & sculpts 3D vascular folds
const GROUND_SURFACE_RENDER_ORDER = 1 // Matches RENDER_ORDER.GROUND_SURFACE in src/presentation/render-order.mjs
const MAX_SOURCES = 20
const MAX_CONTACTS = 96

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
    this.rosetteFlowTexture = null

    this.uniforms = {
      uField: {value: this.fieldTexture},
      uRosette: {value: this.dummyRosette},
      uRosetteFlow: {value: this.dummyRosette},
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
      uContacts: {value: Array.from({length: MAX_CONTACTS}, () => new T.Vector3())},
    }

    this.material = new T.MeshPhysicalMaterial({
      color: 0x573148,
      roughness: 0.41,
      metalness: 0.04,
      envMapIntensity: 0.55,
      specularIntensity: 1.35,
      specularColor: new T.Color(0xb18cff),
      transparent: true,
      depthWrite: true,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      side: T.DoubleSide,
    })
    this.material.customProgramCacheKey = () => 'faultline-live-creep-09'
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
          '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.46, 0.11, clamp(uRain * 0.82 + vWetFilm + vVeinGloss * 0.45, 0.0, 1.0));',
        )
        .replace(
          '#include <lights_fragment_end>',
          `#include <lights_fragment_end>
          // Shadow-and-lighting-coupled translucent subsurface flush inside existing blood vessels (zero unlit floating VFX!)
          {
            float bloodLit = clamp(dot(reflectedLight.directDiffuse, vec3(0.2126, 0.7152, 0.0722)) * 5.2 + 0.16, 0.0, 1.20);
            reflectedLight.directDiffuse += vBloodSubsurface * bloodLit;
          }`,
        )
    }

    this.depthMaterial = new T.MeshDepthMaterial({
      depthPacking: T.RGBADepthPacking,
      side: T.DoubleSide,
    })
    this.depthMaterial.customProgramCacheKey = () => 'faultline-live-creep-depth-06'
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
          '#include <alphatest_fragment>\n' + depthFragment,
        )
    }

    this.chunks = new Map()
    this.rawGrid = new Uint16Array(0)
    this.waterMask = new Uint8Array(0)
    this.lastBuildAt = -Infinity
    this.pendingBuild = null
  }

  ensureRosette() {
    if (this.rosetteTexture) return
    const {rosette, flow} = bakeVascularRosettePair()
    this.rosetteTexture = rosette
    this.rosetteFlowTexture = flow
    this.uniforms.uRosette.value = rosette
    this.uniforms.uRosetteFlow.value = flow
  }

  // Workers compress the tissue below the metal steps. Clip only the buried
  // parts of the pad, using wetDeck's world coordinates before it writes depth.
  coverLandingPad(material) {
    const {root, uniforms} = this
    const previous = material.onBeforeCompile
    const key = material.customProgramCacheKey()
    material.onBeforeCompile = (shader, renderer) => {
      previous.call(material, shader, renderer)
      // Keep the uniform objects: the field texture is replaced on map resize.
      shader.uniforms.uField = uniforms.uField
      shader.uniforms.uWorldSpan = uniforms.uWorldSpan
      shader.uniforms.uCreepVisible = {get value() { return root.visible }}
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\n' + footprintGlsl + '\nuniform vec2 uWorldSpan;\nuniform bool uCreepVisible;')
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
          if (uCreepVisible && creepCovers(plateWorld.xz / uWorldSpan, plateWorld.xz)) discard;`)
    }
    material.customProgramCacheKey = () => key + '.creep-cover.1'
  }

  setMap(map) {
    if (this.map === map && this.chunks.size === 0) return
    this.map = map
    this.clearChunks()
    this.lastRevision = -1
    this.lastPadSignature = ''
    this.lastBuildAt = -Infinity
    this.pendingBuild = null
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
    this.lastBuildAt = -Infinity
    this.pendingBuild = null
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
        this.lastBuildAt = -Infinity
        this.pendingBuild = null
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
      this.pendingBuild = null
      this.syncSources(frame, gmPreview)
      return
    }

    const now = typeof performance !== 'undefined' ? performance.now() : Date.now()
    const structural = !this.hasData || signature !== this.lastPadSignature || snap.cols !== this.cols || snap.rows !== this.rows
    if (!structural && now - this.lastBuildAt < 140) {
      this.pendingBuild = {snap, pads, signature, frame, gmPreview}
      this.syncSources(frame, gmPreview)
      return
    }
    this.commitBuild(snap, pads, signature, frame, gmPreview, now)
  }

  commitBuild(snap, pads, signature, frame, gmPreview, now) {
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

  update(time, settings, poses, surface, camera = null, selected = null) {
    if (this.pendingBuild) {
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now()
      if (now - this.lastBuildAt >= 140) {
        const b = this.pendingBuild
        this.commitBuild(b.snap, b.pads, b.signature, b.frame, b.gmPreview, now)
      }
    }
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

    // Do not punch moving vertex-depression craters under grounded units: at 40° oblique view,
    // dropping an 8-unit mesh grid under moving units creates visible parallax spatial waves ("空间波动")
    // and moving Depth-AO halos. Grounded membrane thickness + selection-ring depth bias keep feet and rings clean.
    u.uContactCount.value = 0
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
    this.rosetteFlowTexture?.dispose()
    disposeTree(this.root)
  }
}

const footprintGlsl = `
uniform sampler2D uField;

float hashC(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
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

// Sample along the normal to the smooth gameplay footprint. A whole strip across
// the rim shares one scallop, so fine texture cannot punch holes in the sheet.
const float MAX_SCALLOP = 20.0; // (25 + 11 + 3.4) / 2, rounded up
const float BED_DEPTH = 24.0;
const float OPAQUE_DEPTH = 6.5;
struct CreepRim {
  float front;
  vec2 vesselXZ;
  float tipScale;
};
CreepRim creepRim(vec2 uv, vec2 p, vec4 q) {
  if (abs(q.r) > MAX_SCALLOP + BED_DEPTH) return CreepRim(q.r, p, 1.0);
  vec2 texel = 1.0 / vec2(textureSize(uField, 0));
  vec2 dx = vec2(texel.x, 0.0), dz = vec2(0.0, texel.y);
  vec2 slope = vec2(texture2D(uField, uv + dx).r - texture2D(uField, uv - dx).r,
                    texture2D(uField, uv + dz).r - texture2D(uField, uv - dz).r);
  // Damp the projection where opposing fronts meet or the slope flattens.
  vec2 inward = slope / max(8.0, length(slope));
  vec2 foot = p - inward * q.r;
  float bay = fbmC(foot * 0.0082 + 5.7) - 0.5;
  float lobe = smoothstep(0.12, 0.88, noiseC(foot * 0.033 + 19.3)) - 0.5;
  float fold = noiseC(foot * 0.094 + 7.5) - 0.5;
  float front = q.r + q.b * (25.0 * bay + 11.0 * lobe + 3.4 * fold);

  // Pull the last two units of real vessels out into curved tips. Sampling
  // unrelated atlas pixels beyond the lip would reveal a cropped artery mesh.
  float reach = max(2.0 - front, 0.0);
  vec2 tangent = vec2(-inward.y, inward.x);
  vec2 vesselXZ = p + reach * (inward + tangent * (0.5 * bay + 0.025 * reach * lobe));
  return CreepRim(front, vesselXZ, 0.76 + 0.48 * fold);
}

// Keep thin translucent edges over the original substrate. The solid bed
// covers the pad even when its height changes under a moving unit.
bool creepCovers(vec2 uv, vec2 p) {
  vec4 q = texture2D(uField, uv);
  if (q.r <= OPAQUE_DEPTH - MAX_SCALLOP) return false;
  if (q.r > OPAQUE_DEPTH + MAX_SCALLOP) return true;
  return creepRim(uv, p, q).front > OPAQUE_DEPTH;
}
`

const sharedVascularGlsl = footprintGlsl + `
uniform sampler2D uRosette;
uniform int uSourceCount;
uniform vec4 uSourcePosScale[${MAX_SOURCES}];
uniform vec2 uSourceRot[${MAX_SOURCES}];

vec2 hash2C(vec2 p) {
  return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453123);
}

vec4 sampleRosetteQuadrant(vec2 localNorm, float quad) {
  vec2 qBase = vec2(mod(quad, 2.0), floor(quad * 0.5)) * 0.5;
  vec2 uv = qBase + clamp(localNorm * 0.5 + 0.5, 0.008, 0.992) * 0.5;
  return texture2D(uRosette, uv);
}

// Evaluate overlapping sources. Fallback rosettes only fill the mature bed.
// Returns: R = arterial vessel cord (0..1), G = adhesive collar bed (0..1), B = 3D relief (0..1), A = clear vesicles (0..1)
vec4 sampleVascularField(CreepRim rim) {
  vec2 p = rim.vesselXZ;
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
      knownCov = max(knownCov, 1.0 - smoothstep(0.64, 0.98, sqrt(r2)));
    }
  }
  float fill = (1.0 - knownCov) * smoothstep(4.0, BED_DEPTH, rim.front);
  if (fill > 0.0) {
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
    ros = max(ros, lat * fill);
  }
  return ros;
}

float tissueBody(float front) {
  return smoothstep(-3.0, 19.0, front);
}
`

const vertexCommon = `
uniform sampler2D uSnowMap;
uniform float uTime, uSnowScale;
uniform vec2 uWorldSpan;
uniform int uContactCount;
uniform vec3 uContacts[${MAX_CONTACTS}];
varying vec2 vFieldUv, vTissueXZ;
` + sharedVascularGlsl + `
float liveTissueHeight(vec2 uv, vec2 p) {
  vec4 q = texture2D(uField, uv);
  if (q.r <= -MAX_SCALLOP - 3.0) return 0.0;
  CreepRim rim = creepRim(uv, p, q);
  float body = tissueBody(rim.front);
  if (body <= 0.0) return 0.0;
  vec4 ros = sampleVascularField(rim);
  float breath = 0.04 * sin(1.48 * uTime - 16.0 * q.g) * clamp(q.a, 0.25, 1.0);
  // Grounded physical membrane thickness (0.68..1.56u): preserves 3D edge lip & cast shadow while keeping
  // unit soles and selection rings clear without punching moving vertex craters underneath walking units.
  return body * (0.68 + 0.58 * ros.b + 0.26 * ros.a + breath);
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
objectNormal = normalize(objectNormal + vec3((hl - hr) * 0.65, 0.0, (hd - hu) * 0.65));
`

const displaceVertex = `
vec3 wPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
vTissueXZ = wPos.xz;
vFieldUv = vTissueXZ / uWorldSpan;
float snowContact = 0.0;
float snowLift = 0.0;
if (uSnowScale > 0.0) {
  vec2 pixel = 1.0 / vec2(textureSize(uSnowMap, 0));
  vec2 snowUv = clamp(vFieldUv, 0.0, 1.0) * (1.0 - pixel) + 0.5 * pixel;
  vec2 snowBed = texture2D(uSnowMap, snowUv).rg;
  snowContact = snowBed.g;
  snowLift = snowBed.r * uSnowScale;
}
float hTissue = liveTissueHeight(vFieldUv, vTissueXZ);
transformed.y += snowLift + hTissue * (1.0 - 0.52 * snowContact) + 0.08;
`

const depthFragmentCommon = `
varying vec2 vFieldUv, vTissueXZ;
` + footprintGlsl

const depthFragment = `
// Only the opaque bed casts a shadow. The translucent skirt lies on the ground.
if (!creepCovers(vFieldUv, vTissueXZ)) discard;
`

const fragmentCommon = `
uniform sampler2D uRosetteFlow;
uniform float uTime, uRain, uSnow, uSinceFall;
uniform vec2 uWorldSpan;
varying vec2 vFieldUv, vTissueXZ;
float vWetFilm = 0.0;
float vVeinGloss = 0.0;
float vBolusHeight = 0.0;
vec2 vMicroGrad = vec2(0.0);
vec3 vBloodSubsurface = vec3(0.0);
` + sharedVascularGlsl + `
struct VascularFlowSample {
  vec4 ros;
  float redLumen;
  float cyanLumen;
  vec2 redMeta;
  vec2 cyanMeta;
};

vec4 sampleFlowQuadrant(vec2 localNorm, float quad) {
  vec2 qBase = vec2(mod(quad, 2.0), floor(quad * 0.5)) * 0.5;
  vec2 uv = qBase + clamp(localNorm * 0.5 + 0.5, 0.008, 0.992) * 0.5;
  return texture2D(uRosetteFlow, uv);
}

// Jointly samples vessel geometry & per-vessel arterial/venous blood flow metadata across all active sources.
VascularFlowSample sampleVascularWithFlow(CreepRim rim) {
  vec2 p = rim.vesselXZ;
  VascularFlowSample outS;
  outS.ros = vec4(0.0);
  outS.redLumen = 0.0;
  outS.cyanLumen = 0.0;
  outS.redMeta = vec2(0.0);
  outS.cyanMeta = vec2(0.0);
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
      vec4 fl = sampleFlowQuadrant(rotD, src.w);
      outS.ros = max(outS.ros, s);
      if (fl.g > outS.redLumen) {
        outS.redLumen = fl.g;
        outS.redMeta = vec2(fl.r, fl.a);
      }
      if (fl.b > outS.cyanLumen) {
        outS.cyanLumen = fl.b;
        outS.cyanMeta = vec2(fl.r, fl.a);
      }
      knownCov = max(knownCov, 1.0 - smoothstep(0.64, 0.98, sqrt(r2)));
    }
  }
  float fill = (1.0 - knownCov) * smoothstep(4.0, BED_DEPTH, rim.front);
  if (fill > 0.0) {
    vec4 lat = vec4(0.0);
    float latR = 0.0, latC = 0.0;
    vec2 latRM = vec2(0.0), latCM = vec2(0.0);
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
          vec4 fl = sampleFlowQuadrant(rotD, quad);
          if (fl.g > latR) { latR = fl.g; latRM = vec2(fl.r, fl.a); }
          if (fl.b > latC) { latC = fl.b; latCM = vec2(fl.r, fl.a); }
        }
      }
    }
    outS.ros = max(outS.ros, lat * fill);
    if (latR * fill > outS.redLumen) { outS.redLumen = latR * fill; outS.redMeta = latRM; }
    if (latC * fill > outS.cyanLumen) { outS.cyanLumen = latC * fill; outS.cyanMeta = latCM; }
  }
  return outS;
}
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

// Only the cores of vessels meeting the membrane continue past it. Raise the
// threshold towards the tip to narrow each strand as it loses opacity.
const float TIP_LENGTH = 15.0;
float rootProfile(CreepRim rim, float vessel, float shore) {
  float t = clamp(-rim.front / (TIP_LENGTH * rim.tipScale), 0.0, 1.0);
  float core = smoothstep(0.24 + 0.52 * t, 0.84 + 0.16 * t, vessel);
  return shore * core * (1.0 - smoothstep(0.08, 1.0, t));
}

float tissueRelief(float body, vec4 ros, float root) {
  float bed = 0.65 + 1.35 * ros.b + 1.10 * ros.r + 0.60 * ros.a;
  return mix(0.36 * root, bed, body);
}

float pixelRelief(vec2 p, vec2 uv) {
  vec4 q = texture2D(uField, uv);
  CreepRim rim = creepRim(uv, p, q);
  vec4 ros = sampleVascularField(rim);
  return tissueRelief(tissueBody(rim.front), ros, rootProfile(rim, ros.r, q.b));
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
if (q.r <= -MAX_SCALLOP - TIP_LENGTH) discard;
CreepRim rim = creepRim(vFieldUv, vTissueXZ, q);
if (rim.front <= -TIP_LENGTH) discard;

VascularFlowSample vFlow = sampleVascularWithFlow(rim);
vec4 ros = vFlow.ros;
float body = tissueBody(rim.front);
float root = rootProfile(rim, ros.r, q.b);
// A translucent collar carries each root out of the sheet. Cull the clear
// fringe before it can write depth over the ground or the snow underneath.
float film = smoothstep(-5.5, OPAQUE_DEPTH, rim.front + 2.6 * q.b * ros.g);
float coverage = mix(film, 1.0, 0.72 * root);
if (coverage < 0.012) discard;

vec2 cap = capillarySubNet(vTissueXZ) * body;
float eps = 1.4;
float hC = tissueRelief(body, ros, root) + cap.x * 0.14;
float hX = pixelRelief(vTissueXZ + vec2(eps, 0.0), vFieldUv + vec2(eps / uWorldSpan.x, 0.0));
float hZ = pixelRelief(vTissueXZ + vec2(0.0, eps), vFieldUv + vec2(0.0, eps / uWorldSpan.y));
vMicroGrad = vec2((hC - hX) * 0.62, (hC - hZ) * 0.62);

float strands = mix(root, clamp(0.21 * ros.g + 0.82 * ros.r + 0.25 * cap.x, 0.0, 1.0), body);

float grain = noiseC(vTissueXZ * 0.135);
float salt = noiseC(vTissueXZ * 0.37);
float heightTex = clamp(0.24 + 0.58 * ros.b + 0.10 * cap.y + 0.08 * cap.x + 0.14 * (fbmC(vTissueXZ * 0.032) - 0.5), 0.0, 1.0);
float vigor = clamp(q.a, 0.26, 1.0);
float pulse = pow(0.5 + 0.5 * sin(uTime * 3.33 - q.g * 22.0 + grain * 1.9), 4.0) * smoothstep(0.32, 0.95, vigor);
float alive = 0.64 + 0.36 * vigor;

vec3 meat = mix(vec3(0.113, 0.057, 0.121), vec3(0.269, 0.124, 0.215), clamp(0.36 * heightTex + 0.44 * grain + 0.20 * salt, 0.0, 1.0));
vec3 cord = mix(vec3(0.188, 0.078, 0.162), vec3(0.372, 0.154, 0.256), 0.56 * strands + 0.22 * pulse);
// Peristaltic arterial crimson (outward) & venous cyan-blue (counter-current) blood flowing INSIDE the existing vessel cords:
// zero unlit floating overlay — modulates the vessel's own lit PBR cord color, 3D swelling normal, wet tautness, and shadow-respecting subsurface.
float flowAlive = smoothstep(0.28, 0.94, vigor);
float vesselMask = mix(clamp(root * 1.10, 0.0, 1.0), smoothstep(0.10, 0.72, ros.r), body);
float redVessel = clamp(vFlow.redLumen * vesselMask, 0.0, 1.0);
float cyanVessel = clamp(vFlow.cyanLumen * vesselMask, 0.0, 1.0);

float rPhase = vFlow.redMeta.x * 13.5 - uTime * 1.55 + vFlow.redMeta.y * 6.28318;
float rWave = smoothstep(0.26, 0.98, 0.5 + 0.5 * sin(rPhase));
float rBolus = pow(rWave, 2.7) * flowAlive;

float cPhase = vFlow.cyanMeta.x * 12.0 + uTime * 1.28 + vFlow.cyanMeta.y * 6.28318;
float cWave = smoothstep(0.28, 0.98, 0.5 + 0.5 * sin(cPhase));
float cBolus = pow(cWave, 2.9) * flowAlive;

float redPulse = redVessel * rBolus;
float cyanPulse = cyanVessel * cBolus;
float peakPulse = max(redPulse, cyanPulse);

// Flush the existing vessel's own cord flesh directly (between pulses it stays identical to surrounding purple creep)
vec3 redCord = mix(cord, vec3(0.56, 0.072, 0.092), clamp(redVessel * (0.08 + 0.84 * rBolus), 0.0, 0.92));
vec3 flowCord = mix(redCord, vec3(0.082, 0.365, 0.455), clamp(cyanVessel * (0.08 + 0.84 * cBolus), 0.0, 0.92));
vec3 tissueColor = mix(meat, flowCord, strands * mix(0.88, 0.58, body));
float vesicles = smoothstep(0.14, 0.78, ros.a) * body;
tissueColor = mix(tissueColor, vec3(0.292, 0.108, 0.266) + vec3(0.102, 0.034, 0.060) * pulse, 0.46 * vesicles);
tissueColor *= (0.91 + 0.09 * grain) * alive;

// Physical peristaltic swelling of the existing vessel tube as blood pushes through (drives real moving sun specular!)
vBolusHeight = (redPulse + cyanPulse) * 0.95;
vMicroGrad *= 1.0 + peakPulse * 0.28;
vVeinGloss = clamp(strands * 0.62 + vesicles * 0.88 + (1.0 - body) * film * 0.28 + peakPulse * 0.38, 0.0, 1.0);

if (uRain > 0.0) {
  float stream = pow(0.5 + 0.5 * sin(vTissueXZ.x * 0.16 + vTissueXZ.y * 0.13 - uTime * 4.9 + heightTex * 15.0), 7.0);
  tissueColor *= mix(1.0, 0.86, uRain);
  tissueColor += vec3(0.026, 0.038, 0.048) * stream * strands * uRain;
}
float snowMask = 0.0;
if (uSnow > 0.0) {
  vec3 snow = snowPatchesB(vTissueXZ) * uSnow;
  tissueColor = mix(tissueColor, vec3(0.34, 0.48, 0.61), 0.31 * snow.y);
  tissueColor = mix(tissueColor, vec3(0.77, 0.855, 0.94), snow.x * 0.96);
  vWetFilm = snow.z + 0.38 * snow.y;
  snowMask = snow.x;
}
float bloodHide = coverage * (1.0 - snowMask * 0.88);
vBloodSubsurface = (
  vec3(0.22, 0.018, 0.020) * (redPulse * (0.45 + 0.55 * strands)) +
  vec3(0.014, 0.135, 0.190) * (cyanPulse * (0.45 + 0.55 * strands))
) * bloodHide;
diffuseColor.rgb = sRGBTransferEOTF(vec4(tissueColor, 1.0)).rgb;
diffuseColor.a *= 0.994 * coverage;
`

const normalFragment = `
vec3 microN = vec3(vMicroGrad.x, 0.0, vMicroGrad.y);
// Longitudinal peristaltic bulge normal on the existing vessel as each blood pulse passes
{
  vec2 dPosX = dFdx(vTissueXZ);
  vec2 dPosY = dFdy(vTissueXZ);
  float dBx = dFdx(vBolusHeight);
  float dBy = dFdy(vBolusHeight);
  float detB = dPosX.x * dPosY.y - dPosX.y * dPosY.x;
  if (abs(detB) > 1e-5) {
    vec2 bGrad = vec2(dBx * dPosY.y - dBy * dPosX.y, dPosX.x * dBy - dPosY.x * dBx) / detB;
    float gLen = length(bGrad);
    bGrad *= min(1.0, 0.85 / max(gLen, 1e-4));
    microN += vec3(-bGrad.x, 0.0, -bGrad.y) * 0.85;
  }
}
if (uRain > 0.001) {
  vec3 impacts = rainReliefB(vTissueXZ);
  microN += vec3(-impacts.y, 0.0, -impacts.z) * uRain;
}
normal = normalize(normal + mat3(viewMatrix) * microN);
`
