// PLACEHOLDER_WC3. Only combine sibling geosets of the same unit.
// Their native tracks, original meshes, skeletons and attachments survive.
import * as T from 'three'
import {paletteOwner} from './compact-palette.mjs'
import {enablePaddedCulling} from '../sc2/index.mjs'

const _sourceCanonicalKeyCache=new WeakMap()
const _rigBatchPlans=new WeakMap()

function texKey(tex) {
  if (!tex) return ''
  const o = tex.offset
  const r = tex.repeat
  const c = tex.center
  return `${tex.uuid}@${tex.channel ?? 0}:${o?.x ?? 0},${o?.y ?? 0}:${r?.x ?? 1},${r?.y ?? 1}:${tex.rotation ?? 0}:${c?.x ?? 0},${c?.y ?? 0}:${tex.wrapS ?? 0},${tex.wrapT ?? 0}:${tex.flipY ? 1 : 0}:${tex.colorSpace ?? ''}`
}

/**
 * Deterministic rendering signature of a parsed GLTF source material.
 * Collapses duplicate glTF material entries that reference identical textures and PBR/alpha state.
 */
export function canonicalWc3MaterialKey(source) {
  if (!source) return 'null'
  // Only the local GLTF converter's plain, immutable standard materials.
  // Do not coalesce custom node graphs, physical extensions or blending.
  if(source.type!=='MeshStandardMaterial'||source.isNodeMaterial||source.transparent||
    source.depthWrite===false||source.blending!==T.NormalBlending||source.stencilWrite||
    source.polygonOffset||source.displacementMap||source.lightMap||source.envMap||
    source.bumpMap||source.customProgramCacheKey!==T.Material.prototype.customProgramCacheKey)
    return source.uuid
  let cached = _sourceCanonicalKeyCache.get(source)
  if (cached !== undefined) return cached
  const ns = source.normalScale
  cached = [
    source.type ?? '',
    source.color ? source.color.toArray().join(",") : '',
    source.emissive ? source.emissive.toArray().join(",") : '',
    source.emissiveIntensity ?? 1,
    source.roughness ?? 1,
    source.metalness ?? 0,
    source.aoMapIntensity ?? 1,
    ns ? `${ns.x},${ns.y}` : '',
    source.opacity ?? 1,
    source.alphaTest ?? 0,
    source.transparent ? 1 : 0,
    source.depthWrite === false ? 0 : 1,
    source.depthTest === false ? 0 : 1,
    source.blending ?? T.NormalBlending,
    source.side ?? T.FrontSide,
    source.vertexColors ? 1 : 0,
    source.flatShading ? 1 : 0,
    source.normalMapType,source.shadowSide,source.depthFunc,source.alphaHash,
    source.alphaToCoverage,source.colorWrite,source.fog,source.wireframe,
    source.toneMapped === false ? 0 : 1,
    texKey(source.map),
    texKey(source.metalnessMap),
    texKey(source.roughnessMap),
    texKey(source.aoMap),
    texKey(source.normalMap),
    texKey(source.emissiveMap),
    texKey(source.alphaMap),
  ].join('|')
  _sourceCanonicalKeyCache.set(source, cached)
  return cached
}

function isBinaryScaleValue(x, y, z) {
  const zero = Math.abs(x) <= 1e-3 && Math.abs(y) <= 1e-3 && Math.abs(z) <= 1e-3
  if (zero) return true
  return Math.abs(x - 1) <= 1e-3 && Math.abs(y - 1) <= 1e-3 && Math.abs(z - 1) <= 1e-3
}

function isEligibleBatchGeometry(geo) {
  if (!geo || !geo.index || geo.groups.length > 0) return false
  if (geo.drawRange.start !== 0) return false
  if (geo.drawRange.count !== Infinity && geo.drawRange.count < geo.index.count) return false
  if (Object.keys(geo.morphAttributes).length > 0) return false
  const pos = geo.attributes.position
  const skinIdx = geo.attributes.skinIndex
  const skinWgt = geo.attributes.skinWeight
  if (!pos || !skinIdx || !skinWgt || pos.count <= 0) return false
  for (const attr of Object.values(geo.attributes)) {
    if (
      !attr ||
      attr.isInterleavedBufferAttribute ||
      attr.isInstancedBufferAttribute ||
      attr.isFloat16BufferAttribute ||
      attr.count !== pos.count
    ) {
      return false
    }
  }
  if (
    geo.index.isInterleavedBufferAttribute ||
    !geo.index.array ||
    geo.index.count <= 0 ||
    geo.index.count % 3 !== 0
  ) {
    return false
  }
  return true
}

function geometryAttributeLayoutKey(geo) {
  const names = Object.keys(geo.attributes).sort()
  const parts = []
  for (let i = 0; i < names.length; i++) {
    const name = names[i]
    const attr = geo.attributes[name]
    parts.push(`${name}:${attr.array?.constructor?.name ?? ''}:${attr.itemSize}:${attr.normalized ? 1 : 0}:${attr.gpuType ?? 0}`)
  }
  return parts.join(';')
}

function mergeCompatibleGeometries(geometries) {
  const ref = geometries[0]
  const attrNames = Object.keys(ref.attributes).sort()
  let totalVerts = 0
  let totalIndices = 0
  let forceUint32 = false
  for (let i = 0; i < geometries.length; i++) {
    const g = geometries[i]
    totalVerts += g.attributes.position.count
    totalIndices += g.index.count
    if (g.index.array instanceof Uint32Array) forceUint32 = true
  }

  const merged = new T.BufferGeometry()
  for (let a = 0; a < attrNames.length; a++) {
    const name = attrNames[a]
    const refAttr = ref.attributes[name]
    const ArrayCtor = refAttr.array.constructor
    const itemSize = refAttr.itemSize
    const outArray = new ArrayCtor(totalVerts * itemSize)
    let offset = 0
    for (let i = 0; i < geometries.length; i++) {
      const srcArr = geometries[i].attributes[name].array
      outArray.set(srcArr, offset)
      offset += srcArr.length
    }
    const mergedAttr = new T.BufferAttribute(outArray, itemSize, refAttr.normalized)
    mergedAttr.gpuType = refAttr.gpuType
    merged.setAttribute(name, mergedAttr)
  }

  const IndexCtor = forceUint32 || totalVerts > 65535 ? Uint32Array : Uint16Array
  const outIndices = new IndexCtor(totalIndices)
  let vertOffset = 0
  let idxOffset = 0
  for (let i = 0; i < geometries.length; i++) {
    const g = geometries[i]
    const srcIdx = g.index.array
    const count = g.index.count
    for (let k = 0; k < count; k++) {
      outIndices[idxOffset + k] = srcIdx[k] + vertOffset
    }
    vertOffset += g.attributes.position.count
    idxOffset += count
  }
  merged.setIndex(new T.BufferAttribute(outIndices, 1))
  merged.computeBoundingBox()
  merged.computeBoundingSphere()
  return merged
}

function analyzeAnimationMeshTracks(gltfScene, animations) {
  const forbiddenTargets = new Set()
  const standClips = []
  const standScaleByClip = []

  if (Array.isArray(animations)) {
    for (let c = 0; c < animations.length; c++) {
      const clip = animations[c]
      if (!clip) continue
      const lower = (clip.name ?? '').toLowerCase()
      const isStandForm = lower.startsWith('stand') && !/\bhit\b/.test(lower)
      let standMap = null
      if (isStandForm) {
        standMap = new Map()
        standClips.push(clip)
        standScaleByClip.push(standMap)
      }
      const tracks = clip.tracks ?? []
      for (let t = 0; t < tracks.length; t++) {
        const track = tracks[t]
        const dotIdx = track.name.lastIndexOf('.')
        if (dotIdx < 0) continue
        const target = track.name.slice(0, dotIdx)
        const prop = track.name.slice(dotIdx + 1)
        if (prop !== 'scale') {
          forbiddenTargets.add(target)
          continue
        }
        const vals = track.values
        const stride = track.getValueSize ? track.getValueSize() : 3
        if (stride !== 3 || !vals || vals.length < 3) {
          forbiddenTargets.add(target)
          continue
        }
        for (let k = 0; k < vals.length; k += 3) {
          if (!isBinaryScaleValue(vals[k], vals[k + 1], vals[k + 2])) {
            forbiddenTargets.add(target)
            break
          }
        }
        if (standMap && !standMap.has(target)) {
          standMap.set(target, vals[0] > 0.001 ? 1 : 0)
        }
      }
    }
  }

  return {forbiddenTargets, standScaleByClip}
}

/**
 * Builds and caches an immutable intra-body opaque/cutout submesh merge plan per GLTF scene.
 * Source `gltf.scene` geometries and materials are never mutated.
 */
export function getWc3RigBatchPlan(gltf) {
  const scene = gltf?.scene
  if (!scene) return null
  const existing = _rigBatchPlans.get(scene)
  if (existing !== undefined) return existing

  const templateMeshes = []
  scene.traverse(node => {
    if (node.isMesh) templateMeshes.push(node)
  })
  if (templateMeshes.length < 2) {
    _rigBatchPlans.set(scene, null)
    return null
  }

  const {forbiddenTargets, standScaleByClip} = analyzeAnimationMeshTracks(scene, gltf.animations)
  const buckets = new Map()

  for (let idx = 0; idx < templateMeshes.length; idx++) {
    const node = templateMeshes[idx]
    if (!node.isSkinnedMesh || (node.parent !== scene && node.parent?.parent !== scene) || node.children.length > 0) continue
    if (node.bindMode !== T.AttachedBindMode) continue
    if (Array.isArray(node.material) || !node.material) continue
    const mat = node.material
    if (mat.transparent || mat.depthWrite === false || (mat.blending ?? T.NormalBlending) !== T.NormalBlending) {
      continue
    }
    if (node.position.lengthSq() > 1e-10) continue
    if (
      Math.abs(node.quaternion.x) > 1e-6 ||
      Math.abs(node.quaternion.y) > 1e-6 ||
      Math.abs(node.quaternion.z) > 1e-6 ||
      Math.abs(node.quaternion.w - 1) > 1e-6
    ) {
      continue
    }
    if (!isBinaryScaleValue(node.scale.x, node.scale.y, node.scale.z)) continue
    if (forbiddenTargets.has(node.name) || forbiddenTargets.has(node.uuid)) continue
    if (!isEligibleBatchGeometry(node.geometry)) continue

    const restVis = node.scale.x > 0.001 ? 1 : 0
    let everStandVisible = restVis === 1
    let standSig = String(restVis)
    for (let s = 0; s < standScaleByClip.length; s++) {
      const sm = standScaleByClip[s]
      const v = sm.get(node.name) ?? sm.get(node.uuid) ?? restVis
      if (v === 1) everStandVisible = true
      standSig += v
    }
    // Pure corpse/decay-only geosets stay hidden throughout all live stances; never merge into live proxies.
    if (!everStandVisible) continue

    const bm = node.bindMatrix.elements
    let bmKey = ''
    for (let b = 0; b < 16; b++) bmKey += `${Math.round(bm[b] * 1e6)},`

    const groupKey = `${node.parent.uuid}##${canonicalWc3MaterialKey(mat)}##${geometryAttributeLayoutKey(node.geometry)}##${standSig}##${node.layers.mask}##${bmKey}`
    let list = buckets.get(groupKey)
    if (!list) {
      list = []
      buckets.set(groupKey, list)
    }
    list.push(idx)
  }

  const groups = []
  for (const indices of buckets.values()) {
    if (indices.length < 2) continue
    const geos = indices.map(i => templateMeshes[i].geometry)
    const geometry = mergeCompatibleGeometries(geos)
    groups.push({
      memberIndices: Int32Array.from(indices),
      geometry,
    })
  }

  if (!groups.length) {
    _rigBatchPlans.set(scene, null)
    return null
  }

  const anchorGeo = templateMeshes[0]?.geometry
  const plan = {
    meshCount: templateMeshes.length,
    groups,
    disposed: false,
    dispose() {
      if (this.disposed) return
      this.disposed = true
      anchorGeo?.removeEventListener('dispose', onAnchorDispose)
      for (let i = 0; i < this.groups.length; i++) {
        this.groups[i].geometry.dispose()
      }
      _rigBatchPlans.delete(scene)
    },
  }
  function onAnchorDispose() {
    plan.dispose()
  }
  anchorGeo?.addEventListener('dispose', onAnchorDispose)
  _rigBatchPlans.set(scene, plan)
  return plan
}

function expandBoundingSphereToMembers(proxy, members) {
  enablePaddedCulling(proxy)
  if (!proxy.boundingSphere) return
  const center = proxy.boundingSphere.center
  let radius = proxy.boundingSphere.radius
  for (let i = 0; i < members.length; i++) {
    const ms = members[i].boundingSphere ?? members[i].geometry?.boundingSphere
    if (!ms || !Number.isFinite(ms.radius)) continue
    const required = center.distanceTo(ms.center) + ms.radius
    if (required > radius) radius = required
  }
  proxy.boundingSphere.radius = radius
}

export class Wc3BodyBatch {
  groups = []
  proxies = []
  disposed = false

  constructor(body, groups) {
    this.body = body
    this.groups = groups
    for (let i = 0; i < groups.length; i++) {
      this.proxies.push(groups[i].proxy)
    }
  }

  /**
   * Idempotently reconciles batch proxy visibility against ground-truth member scales & materials.
   * Falls back instantaneously per group whenever partial visibility, non-unit scale,
   * ConstructionSection, or a transparent phase (cloaked/ethereal/vortex) occurs.
   */
  sync() {
    if (this.disposed) return
    const body = this.body
    if (!body?.rig) return
    const spin = Boolean(body.action === 'spin' && !body.dead)
    const allowBatch = !body.dead && !body.section && !body.phase && body.rig.visible !== false
    const groups = this.groups

    for (let g = 0; g < groups.length; g++) {
      const {proxy, members} = groups[g]
      const ref = members[0]
      const refMat = ref.material
      let canMerge =
        allowBatch &&
        Boolean(refMat) &&
        !Array.isArray(refMat) &&
        !refMat.transparent &&
        refMat.depthWrite !== false

      if (canMerge) {
        const refCast = ref.castShadow
        const refReceive = ref.receiveShadow
        const refOrder = ref.renderOrder
        const refSkel = paletteOwner(proxy.skeleton)
        for (let i = 0; i < members.length; i++) {
          const m = members[i]
          const s = m.scale
          const wantVis = spin || s.x > 0.001
          if (!wantVis) {
            canMerge = false
            break
          }
          if (
            s.x!==1 || s.y!==1 || s.z!==1 || m.parent!==proxy.parent ||
            m.position.lengthSq()!==0 || m.quaternion.x!==0 || m.quaternion.y!==0 ||
            m.quaternion.z!==0 || m.quaternion.w!==1 || m.layers.mask!==proxy.layers.mask
          ) {
            canMerge = false
            break
          }
          if (
            m.material !== refMat ||
            paletteOwner(m.skeleton) !== refSkel ||
            m.castShadow !== refCast ||
            m.receiveShadow !== refReceive ||
            m.renderOrder !== refOrder
          ) {
            canMerge = false
            break
          }
        }
      }

      if (canMerge) {
        if (proxy.material !== refMat) proxy.material = refMat
        proxy.castShadow = ref.castShadow
        proxy.receiveShadow = ref.receiveShadow
        proxy.renderOrder = ref.renderOrder
        proxy.scale.setScalar(1)
        proxy.visible = true
        for (let i = 0; i < members.length; i++) {
          members[i].visible = false
        }
      } else {
        proxy.scale.setScalar(0)
        proxy.visible = false
        for (let i = 0; i < members.length; i++) {
          const m = members[i]
          m.visible = spin || m.scale.x > 0.001
        }
      }
    }
  }

  suspend() {
    if (this.disposed) return
    const body = this.body
    const spin = Boolean(body?.action === 'spin' && !body?.dead)
    for (let g = 0; g < this.groups.length; g++) {
      const {proxy, members} = this.groups[g]
      proxy.scale.setScalar(0)
      proxy.visible = false
      for (let i = 0; i < members.length; i++) {
        const m = members[i]
        m.visible = spin || m.scale.x > 0.001
      }
    }
  }

  dispose() {
    if (this.disposed) return
    this.suspend()
    this.disposed = true
    for (let i = 0; i < this.proxies.length; i++) {
      this.proxies[i].removeFromParent()
    }
    this.groups.length = 0
    this.proxies.length = 0
  }
}

/**
 * Attaches intra-body submesh batching to a live `Wc3Body`.
 * Call after `visibleBounds` / `baseSplat` measurement on `body.rig`.
 * Buildings and LightSockets rigs skip submesh proxy creation to preserve per-geoset construction/socket indexing,
 */
export function attachWc3BodyBatch(body, gltf) {
  if (!body?.rig || !Array.isArray(body.meshes) || body.meshes.length === 0) return null

  // Buildings use LightSockets triangle anchors, ConstructionSection vertical attachment delays,
  // and tier-upgrade mesh set diffs; keep their submeshes 1:1.
  if (body.spec?.building || body.lightSockets)return null

  const plan = getWc3RigBatchPlan(gltf)
  if (!plan || plan.meshCount !== body.meshes.length)return null

  const originalCount = plan.meshCount
  const instanceGroups = []

  for (let g = 0; g < plan.groups.length; g++) {
    const spec = plan.groups[g]
    const indices = spec.memberIndices
    const refIdx = indices[0]
    const refMesh = body.meshes[refIdx]
    if (!refMesh?.isSkinnedMesh || (refMesh.parent!==body.rig && refMesh.parent?.parent!==body.rig) || !refMesh.skeleton) continue

    const members = []
    let compatible = true
    for (let i = 0; i < indices.length; i++) {
      const m = body.meshes[indices[i]]
      if (
        !m ||
        !m.isSkinnedMesh ||
        m.parent !== refMesh.parent ||
        m.skeleton !== refMesh.skeleton ||
        m.material !== refMesh.material ||
        m.bindMode !== refMesh.bindMode ||
        !m.bindMatrix.equals(refMesh.bindMatrix)
      ) {
        compatible = false
        break
      }
      members.push(m)
    }
    if (!compatible || members.length < 2) continue

    const proxy = new T.SkinnedMesh(spec.geometry, refMesh.material)
    proxy.name = `wc3_batch_${g}`
    proxy.isWcBatch = true
    proxy.wcImpact = body.flash
    proxy.skeleton = refMesh.skeleton
    proxy.bindMode = refMesh.bindMode
    proxy.bindMatrix.copy(refMesh.bindMatrix)
    proxy.bindMatrixInverse.copy(refMesh.bindMatrixInverse)
    proxy.castShadow = refMesh.castShadow
    proxy.receiveShadow = refMesh.receiveShadow
    proxy.renderOrder = refMesh.renderOrder
    proxy.layers.mask = refMesh.layers.mask
    proxy.scale.setScalar(0)
    proxy.visible = false
    expandBoundingSphereToMembers(proxy, members)

    refMesh.parent.add(proxy)
    body.meshes.push(proxy)
    if (Array.isArray(body.sources) && body.sources.length >= originalCount) {
      body.sources.push(body.sources[refIdx])
    }

    instanceGroups.push({proxy, members})
  }

  if (!instanceGroups.length) return null

  const batch = new Wc3BodyBatch(body, instanceGroups)
  batch.sync()
  return batch
}
