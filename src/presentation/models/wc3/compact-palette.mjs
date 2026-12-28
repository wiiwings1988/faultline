// PLACEHOLDER_WC3. Lossless compact bone-palette remapping for non-building field units.
// Three.js r187 WebGPU/WebGL2 `skinning()` binds `referenceBuffer('skeleton.boneMatrices', 'mat4', N)`
// in `objectGroup` and executes `device.queue.writeBuffer` (full `N * 64` bytes) on every draw call
// (both main pass and shadow pass) because `Buffer.prototype.update()` unconditionally returns `true`.
// Re-indexing small geoset primitives onto bucketed sub-palettes `[16, 64, 160]` cuts per-draw bone
// UBO uploads from 10-16 KB down to 1-4 KB while keeping the full rig hierarchy, sockets, mixer tracks,
// zero-weight slots, dynamic visibility, death/remains shaders, and per-frame bone math 100% lossless.
import * as T from 'three'

export const DEFAULT_PALETTE_BUCKETS = Object.freeze([16, 64, 160, 256])
const FULL_SKELETON_BUCKETS = Object.freeze([64, 160, 256, 512])
const PAD_BONE_NAMES = new Set(['__sc2_pad_bone', '__wc3_pad_bone'])

const _SHARED_PAD_BONE = (() => {
  const b = new T.Bone()
  b.name = '__wc3_pad_bone'
  return b
})()
const _SHARED_PAD_INV = new T.Matrix4()
const _geometryAnalysisCache = new WeakMap()
const _remappedGeometryCache = new WeakMap()
const _sourceDisposeHooked = new WeakSet()
const _remappedToSource = new WeakMap()
const _appliedRecords = new WeakMap()
const masters = new WeakMap()

// The merged proxy and its fallback members have different local indices.
// Compare owner identity, not the compact buffers, when deciding to merge.
export function paletteOwner(skeleton) {
  return masters.get(skeleton) ?? skeleton
}

function normalizeBuckets(buckets) {
  if (!Array.isArray(buckets) || buckets.length === 0) return DEFAULT_PALETTE_BUCKETS
  if (buckets === DEFAULT_PALETTE_BUCKETS) return DEFAULT_PALETTE_BUCKETS
  const clean = []
  for (let i = 0; i < buckets.length; i++) {
    const v = Number(buckets[i])
    if (Number.isInteger(v) && v >= 4 && v <= 1024) clean.push(v)
  }
  if (!clean.length) return DEFAULT_PALETTE_BUCKETS
  clean.sort((a, b) => a - b)
  const dedup = [clean[0]]
  for (let i = 1; i < clean.length; i++) {
    if (clean[i] !== clean[i - 1]) dedup.push(clean[i])
  }
  return dedup
}

function countRealBones(skeleton) {
  const bones = skeleton?.bones
  if (!Array.isArray(bones) || bones.length === 0) return 0
  let end = bones.length
  while (end > 0) {
    const b = bones[end - 1]
    if (b && PAD_BONE_NAMES.has(b.name)) end--
    else break
  }
  return end
}

function resolveFullBucket(skeleton, realBoneCount) {
  if (realBoneCount <= 0) return 0
  const curLen = skeleton?.bones?.length ?? 0
  if (skeleton?.__sc2Padded && curLen >= realBoneCount) return curLen
  for (let i = 0; i < FULL_SKELETON_BUCKETS.length; i++) {
    if (realBoneCount <= FULL_SKELETON_BUCKETS[i]) return FULL_SKELETON_BUCKETS[i]
  }
  return Math.max(curLen, realBoneCount)
}

function selectCompactBucket(activeBoneCount, buckets, fullBucket) {
  const needed = Math.max(1, activeBoneCount)
  for (let i = 0; i < buckets.length; i++) {
    const b = buckets[i]
    if (b >= fullBucket) return fullBucket
    if (needed <= b) return b
  }
  return fullBucket
}

function fillIdentitySlots(matrices, startSlot, endSlot) {
  for (let s = startSlot; s < endSlot; s++) {
    const o = s << 4
    matrices[o] = 1; matrices[o + 1] = 0; matrices[o + 2] = 0; matrices[o + 3] = 0
    matrices[o + 4] = 0; matrices[o + 5] = 1; matrices[o + 6] = 0; matrices[o + 7] = 0
    matrices[o + 8] = 0; matrices[o + 9] = 0; matrices[o + 10] = 1; matrices[o + 11] = 0
    matrices[o + 12] = 0; matrices[o + 13] = 0; matrices[o + 14] = 0; matrices[o + 15] = 1
  }
}

/**
 * Checks whether a WC3 body / rig descriptor is eligible for compact bone palettes.
 * Strictly limited to ordinary non-building, non-ancient, non-UGC field units.
 */
export function supportsCompactPalette(target, options = {}) {
  if (!target && !options.rig) return false
  const rig = options.rig ?? target?.rig
  if (!rig) return false
  const spec = options.spec ?? target?.spec
  if (spec?.building || spec?.ancient) return false
  const entity = options.entity ?? target?.entity
  if (entity?.resource != null) return false
  const customRig = Boolean(options.customRig ?? target?.customRig ?? entity?.ugcModel)
  if (customRig) return false
  const kind = options.kind ?? target?.kind ?? spec?.id ?? ''
  if (kind === 'wc3_uplg' || kind === 'wc3_ntor' || kind === 'wc3_ngol' || kind === 'wc3_egol') {
    return false
  }
  return true
}

/**
 * WeakMap-cached static lossless joint-usage scan for a `BufferGeometry`.
 * Never drops small weights by threshold (`w !== 0` exact check).
 */
export function analyzeSkinnedGeometry(geometry) {
  if (!geometry?.isBufferGeometry) return {valid: false, reason: 'not-geometry'}
  if (_remappedToSource.has(geometry)) return {valid: false, reason: 'already-compacted'}
  const cached = _geometryAnalysisCache.get(geometry)
  if (cached !== undefined) return cached

  const skinIndex = geometry.getAttribute('skinIndex')
  const skinWeight = geometry.getAttribute('skinWeight')
  if (
    !skinIndex || !skinWeight ||
    skinIndex.itemSize !== 4 || skinWeight.itemSize !== 4 ||
    skinIndex.count <= 0 || skinIndex.count !== skinWeight.count ||
    geometry.getAttribute('skinIndex1') || geometry.getAttribute('skinWeight1') ||
    geometry.getAttribute('JOINTS_1') || geometry.getAttribute('WEIGHTS_1')
  ) {
    const invalid = Object.freeze({valid: false, reason: 'unsupported-attributes'})
    _geometryAnalysisCache.set(geometry, invalid)
    return invalid
  }

  const count = skinIndex.count
  const usedSet = new Set()
  let maxBoneIndex = -1
  let ok = true

  if (!skinIndex.isInterleavedBufferAttribute && !skinWeight.isInterleavedBufferAttribute && !skinIndex.normalized) {
    const idxArr = skinIndex.array
    const wArr = skinWeight.array
    const total = count * 4
    for (let i = 0; i < total; i++) {
      const w = wArr[i]
      if (!Number.isFinite(w)) {
        ok = false
        break
      }
      if (w !== 0) {
        const j = idxArr[i]
        if (!Number.isInteger(j) || j < 0 || j > 65534) {
          ok = false
          break
        }
        usedSet.add(j)
        if (j > maxBoneIndex) maxBoneIndex = j
      }
    }
  } else {
    for (let v = 0; v < count && ok; v++) {
      for (let c = 0; c < 4; c++) {
        const w = skinWeight.getComponent(v, c)
        if (!Number.isFinite(w)) {
          ok = false
          break
        }
        if (w !== 0) {
          const j = skinIndex.getComponent(v, c)
          if (!Number.isInteger(j) || j < 0 || j > 65534) {
            ok = false
            break
          }
          usedSet.add(j)
          if (j > maxBoneIndex) maxBoneIndex = j
        }
      }
    }
  }

  if (!ok) {
    const invalid = Object.freeze({valid: false, reason: 'invalid-joint-or-weight'})
    _geometryAnalysisCache.set(geometry, invalid)
    return invalid
  }

  const sorted = Array.from(usedSet).sort((a, b) => a - b)
  const result = Object.freeze({
    valid: true,
    usedBones: Uint16Array.from(sorted),
    maxBoneIndex,
    vertexCount: count,
  })
  _geometryAnalysisCache.set(geometry, result)
  return result
}

function getRemappedGeometry(sourceGeo, paletteBones, lut) {
  let perSource = _remappedGeometryCache.get(sourceGeo)
  if (!perSource) {
    perSource = new Map()
    _remappedGeometryCache.set(sourceGeo, perSource)
  }
  const paletteKey = paletteBones.join(',')
  const existing = perSource.get(paletteKey)
  if (existing) return existing

  const skinIndex = sourceGeo.getAttribute('skinIndex')
  const skinWeight = sourceGeo.getAttribute('skinWeight')
  const count = skinIndex.count
  const outIdx = new Uint16Array(count * 4)
  const lutLen = lut.length

  if (!skinIndex.isInterleavedBufferAttribute && !skinWeight.isInterleavedBufferAttribute && !skinIndex.normalized) {
    const idxArr = skinIndex.array
    const wArr = skinWeight.array
    const total = count * 4
    for (let i = 0; i < total; i++) {
      const j = idxArr[i]
      if (wArr[i] !== 0) {
        outIdx[i] = lut[j]
      } else {
        const mapped = (Number.isInteger(j) && j >= 0 && j < lutLen) ? lut[j] : -1
        outIdx[i] = mapped >= 0 ? mapped : 0
      }
    }
  } else {
    for (let v = 0; v < count; v++) {
      const base = v * 4
      for (let c = 0; c < 4; c++) {
        const j = skinIndex.getComponent(v, c)
        if (skinWeight.getComponent(v, c) !== 0) {
          outIdx[base + c] = lut[j]
        } else {
          const mapped = (Number.isInteger(j) && j >= 0 && j < lutLen) ? lut[j] : -1
          outIdx[base + c] = mapped >= 0 ? mapped : 0
        }
      }
    }
  }

  const remapped = new T.BufferGeometry()
  remapped.name = sourceGeo.name
  remapped.userData = sourceGeo.userData ? {...sourceGeo.userData} : {}
  if (sourceGeo.index !== null) remapped.setIndex(sourceGeo.index)
  for (const [name, attr] of Object.entries(sourceGeo.attributes)) {
    if (name !== 'skinIndex') remapped.setAttribute(name, attr)
  }
  remapped.setAttribute('skinIndex', new T.Uint16BufferAttribute(outIdx, 4))

  if (sourceGeo.morphAttributes) {
    for (const [name, list] of Object.entries(sourceGeo.morphAttributes)) {
      if (Array.isArray(list) && list.length) remapped.morphAttributes[name] = list.slice()
    }
    remapped.morphTargetsRelative = Boolean(sourceGeo.morphTargetsRelative)
  }
  if (Array.isArray(sourceGeo.groups) && sourceGeo.groups.length) {
    for (let i = 0; i < sourceGeo.groups.length; i++) {
      const g = sourceGeo.groups[i]
      remapped.addGroup(g.start, g.count, g.materialIndex)
    }
  }
  if (sourceGeo.drawRange) {
    remapped.setDrawRange(sourceGeo.drawRange.start, sourceGeo.drawRange.count)
  }
  if (!sourceGeo.boundingSphere && sourceGeo.getAttribute('position')) {
    sourceGeo.computeBoundingSphere()
  }
  if (sourceGeo.boundingSphere) remapped.boundingSphere = sourceGeo.boundingSphere.clone()
  if (sourceGeo.boundingBox) remapped.boundingBox = sourceGeo.boundingBox.clone()

  _remappedToSource.set(remapped, sourceGeo)
  perSource.set(paletteKey, remapped)

  if (!_sourceDisposeHooked.has(sourceGeo)) {
    _sourceDisposeHooked.add(sourceGeo)
    const onSourceDispose = () => {
      sourceGeo.removeEventListener('dispose', onSourceDispose)
      _sourceDisposeHooked.delete(sourceGeo)
      const map = _remappedGeometryCache.get(sourceGeo)
      if (!map) return
      _remappedGeometryCache.delete(sourceGeo)
      for (const derived of map.values()) derived.dispose()
      map.clear()
    }
    sourceGeo.addEventListener('dispose', onSourceDispose)
  }

  return remapped
}

// Per-rig shared bone skinning matrix cache (`bone.matrixWorld * boneInverse`).
// Guarantees each bone on a unit instance is multiplied at most ONCE whenever its
// world matrix changes, eliminating duplicate math across sibling sub-palettes and
// skipping static/resting bones across consecutive frames.
class RigBoneCache {
  constructor(bones, inverses, realBoneCount) {
    this.bones = bones
    this.inverses = inverses
    this.count = realBoneCount
    this.lastWorld = new Float64Array(realBoneCount * 16)
    this.lastWorld.fill(NaN)
    this.lastInverse = new Float64Array(realBoneCount * 16)
    this.product = new T.Matrix4()
    this.skinMatrices = new Float32Array(realBoneCount * 16)
    this.boneRev = new Uint32Array(realBoneCount)
  }

  syncBone(b) {
    const offset=b*16
    const world=this.bones[b].matrixWorld, inverse=this.inverses[b]
    const w=world.elements, v=inverse.elements
    // Compare the unrounded inputs. A sub-float difference can survive
    // multiplication by a large inverse bind translation.
    for(let i=0;i<16;i++){
      if(w[i]!==this.lastWorld[offset+i] || v[i]!==this.lastInverse[offset+i]){
        this.lastWorld.set(w,offset)
        this.lastInverse.set(v,offset)
        this.product.multiplyMatrices(world,inverse).toArray(this.skinMatrices,offset)
        this.boneRev[b]++
        break
      }
    }
    return this.boneRev[b]
  }

  copyMatrix(b, dst, dstOffset) {
    const src = this.skinMatrices
    const s = b << 4
    dst[dstOffset] = src[s]; dst[dstOffset + 1] = src[s + 1]
    dst[dstOffset + 2] = src[s + 2]; dst[dstOffset + 3] = src[s + 3]
    dst[dstOffset + 4] = src[s + 4]; dst[dstOffset + 5] = src[s + 5]
    dst[dstOffset + 6] = src[s + 6]; dst[dstOffset + 7] = src[s + 7]
    dst[dstOffset + 8] = src[s + 8]; dst[dstOffset + 9] = src[s + 9]
    dst[dstOffset + 10] = src[s + 10]; dst[dstOffset + 11] = src[s + 11]
    dst[dstOffset + 12] = src[s + 12]; dst[dstOffset + 13] = src[s + 13]
    dst[dstOffset + 14] = src[s + 14]; dst[dstOffset + 15] = src[s + 15]
  }
}

function packBucketPalettes(entries, bucketSize) {
  const ordered = entries.slice().sort((a, b) => (
    (b.bones.length - a.bones.length) || ((a.bones[0] ?? 0) - (b.bones[0] ?? 0))
  ))
  const bins = []
  for (let i = 0; i < ordered.length; i++) {
    const item = ordered[i]
    const bones = item.bones
    let bestBin = null
    let bestAdded = Infinity
    for (let k = 0; k < bins.length; k++) {
      const bin = bins[k]
      let added = 0
      for (let j = 0; j < bones.length; j++) {
        if (!bin.boneSet.has(bones[j])) {
          added++
          if (bin.boneSet.size + added > bucketSize) break
        }
      }
      if (bin.boneSet.size + added <= bucketSize && added < bestAdded) {
        bestAdded = added
        bestBin = bin
        if (added === 0) break
      }
    }
    if (bestBin) {
      for (let j = 0; j < bones.length; j++) bestBin.boneSet.add(bones[j])
      bestBin.entries.push(item)
    } else {
      const boneSet = new Set()
      for (let j = 0; j < bones.length; j++) boneSet.add(bones[j])
      if (boneSet.size === 0) boneSet.add(0)
      bins.push({boneSet, entries: [item]})
    }
  }
  return bins
}

function createCompactSubSkeleton(masterBones, masterInverses, paletteBones, bucketSize, rigCache) {
  const activeCount = paletteBones.length
  const bones = new Array(bucketSize)
  const boneInverses = new Array(bucketSize)
  for (let s = 0; s < activeCount; s++) {
    const b = paletteBones[s]
    bones[s] = masterBones[b] ?? _SHARED_PAD_BONE
    boneInverses[s] = masterInverses[b] ?? _SHARED_PAD_INV
  }
  for (let s = activeCount; s < bucketSize; s++) {
    bones[s] = _SHARED_PAD_BONE
    boneInverses[s] = _SHARED_PAD_INV
  }
  const subSkeleton = new T.Skeleton(bones, boneInverses)
  fillIdentitySlots(subSkeleton.boneMatrices, activeCount, bucketSize)
  subSkeleton.__wcCompact = true

  const slotRev = new Uint32Array(activeCount)
  subSkeleton.update = function updateCompactPaletteSkeleton() {
    const out = this.boneMatrices
    for (let s = 0; s < activeCount; s++) {
      const b = paletteBones[s]
      const rev = rigCache.syncBone(b)
      if (slotRev[s] !== rev) {
        slotRev[s] = rev
        rigCache.copyMatrix(b, out, s << 4)
      }
    }
    if (this.boneTexture !== null) {
      this.boneTexture.needsUpdate = true
    }
  }
  subSkeleton.update()
  return subSkeleton
}

function collectCandidateMeshes(target, options) {
  if (Array.isArray(options.meshes)) return options.meshes
  const seen = new Set()
  const list = []
  const add = node => {
    if (!node || !node.isMesh || seen.has(node)) return
    seen.add(node)
    list.push(node)
  }
  const rig = options.rig ?? target?.rig
  const bodyMeshes = target?.meshes
  const hasHierarchy = Boolean(rig?.children?.length)
  if (Array.isArray(bodyMeshes)) {
    for (let i = 0; i < bodyMeshes.length; i++) {
      const m = bodyMeshes[i]
      // Skip detached raw geoset placeholders if a prior same-material batcher removed them from rig.
      if (hasHierarchy && m && m.parent === null) continue
      add(m)
    }
  }
  if (rig?.traverse) {
    rig.traverse(node => {
      if (node.isSkinnedMesh) add(node)
    })
  }
  const root = options.root ?? target?.root
  if (root && root !== rig && root.children?.length) {
    root.traverse(node => {
      if (node.isSkinnedMesh) add(node)
    })
  }
  return list
}

function resolveMasterSkeleton(target, options, meshes) {
  if (options.skeleton) return options.skeleton
  if (target?.skeleton) return target.skeleton
  for (let i = 0; i < meshes.length; i++) {
    if (meshes[i]?.isSkinnedMesh && meshes[i].skeleton) return meshes[i].skeleton
  }
  return null
}

/**
 * Compacts per-primitive bone palettes on an eligible WC3 non-building field unit.
 * Safe to invoke AFTER `normalizeSkinnedRigs` and AFTER any same-material primitive merging.
 * Returns `null` and leaves the entire rig on its original path when ineligible or when no
 * primitive reduces its padded bone UBO size.
 */
export function compactBodyPalettes(target, options = {}) {
  if (!supportsCompactPalette(target, options)) return null
  if (target && _appliedRecords.has(target)) return _appliedRecords.get(target)

  const meshes = collectCandidateMeshes(target, options)
  if (!meshes.length) return null

  const masterSkeleton = resolveMasterSkeleton(target, options, meshes)
  if (!masterSkeleton) return null
  if (_appliedRecords.has(masterSkeleton)) {
    const existing = _appliedRecords.get(masterSkeleton)
    if (target) _appliedRecords.set(target, existing)
    return existing
  }

  const realBoneCount = countRealBones(masterSkeleton)
  if (realBoneCount <= 0) return null
  const fullBucket = resolveFullBucket(masterSkeleton, realBoneCount)
  const buckets = normalizeBuckets(options.buckets)
  if (fullBucket <= buckets[0]) return null

  const masterBones = masterSkeleton.bones
  const masterInverses = masterSkeleton.boneInverses
  const rootBone0 = masterBones[0]
  if (!rootBone0 || masterInverses.length < realBoneCount) return null

  const byBucket = new Map()
  let totalSkinned = 0
  let candidateCount = 0

  for (let i = 0; i < meshes.length; i++) {
    const mesh = meshes[i]
    if (!mesh?.isSkinnedMesh || mesh.isInstancedMesh || !mesh.geometry || !mesh.skeleton) continue
    if (mesh.skeleton !== masterSkeleton) continue
    totalSkinned++

    const analysis = analyzeSkinnedGeometry(mesh.geometry)
    if (!analysis.valid || analysis.maxBoneIndex >= realBoneCount) {
      continue
    }

    const activeBones = analysis.usedBones.length > 0 ? analysis.usedBones : new Uint16Array([0])
    if (activeBones.some(i=>!masterBones[i]?.matrixWorld || !masterInverses[i]))continue
    const targetBucket = selectCompactBucket(activeBones.length, buckets, fullBucket)
    if (targetBucket >= fullBucket) {
      continue
    }

    let group = byBucket.get(targetBucket)
    if (!group) {
      group = []
      byBucket.set(targetBucket, group)
    }
    group.push({mesh, sourceGeo: mesh.geometry, bones: activeBones})
    candidateCount++
  }

  if (candidateCount === 0) return null

  const rigCache = new RigBoneCache(masterBones, masterInverses, realBoneCount)
  const lutScratch = new Int32Array(realBoneCount)
  lutScratch.fill(-1)

  const subSkeletons = []
  const paletteSummaries = []
  let savedBytesPerPass = 0

  const sortedBuckets = Array.from(byBucket.keys()).sort((a, b) => a - b)
  for (let bIdx = 0; bIdx < sortedBuckets.length; bIdx++) {
    const bucketSize = sortedBuckets[bIdx]
    const bins = packBucketPalettes(byBucket.get(bucketSize), bucketSize)
    for (let k = 0; k < bins.length; k++) {
      const bin = bins[k]
      const paletteBones = Uint16Array.from(Array.from(bin.boneSet).sort((a, b) => a - b))
      for (let s = 0; s < paletteBones.length; s++) lutScratch[paletteBones[s]] = s

      const subSkeleton = createCompactSubSkeleton(
        masterBones,
        masterInverses,
        paletteBones,
        bucketSize,
        rigCache,
      )
      masters.set(subSkeleton,masterSkeleton)
      subSkeletons.push(subSkeleton)

      for (let mIdx = 0; mIdx < bin.entries.length; mIdx++) {
        const entry = bin.entries[mIdx]
        entry.mesh.geometry = getRemappedGeometry(entry.sourceGeo, paletteBones, lutScratch)
        entry.mesh.skeleton = subSkeleton
        savedBytesPerPass += (fullBucket - bucketSize) * 64
      }

      for (let s = 0; s < paletteBones.length; s++) lutScratch[paletteBones[s]] = -1
      paletteSummaries.push({
        bucket: bucketSize,
        activeBones: paletteBones.length,
        meshes: bin.entries.length,
      })
    }
  }

  let disposed = false
  const disposeAll = () => {
    if (disposed) return
    disposed = true
    for (let i = 0; i < subSkeletons.length; i++) subSkeletons[i].dispose()
    subSkeletons.length = 0
  }

  const record = Object.freeze({
    applied: true,
    realBoneCount,
    fullBucket,
    totalMeshes: totalSkinned,
    compactedMeshes: candidateCount,
    palettes: Object.freeze(paletteSummaries.map(p => Object.freeze(p))),
    savedBytesPerPass,
    dispose: disposeAll,
  })

  _appliedRecords.set(masterSkeleton, record)
  if (target && typeof target === 'object') _appliedRecords.set(target, record)
  return record
}

export const applyCompactPalettes = compactBodyPalettes

export function getCompactPaletteStats(target) {
  if (!target || typeof target !== 'object') return null
  return _appliedRecords.get(target) ?? _appliedRecords.get(target.skeleton) ?? null
}

export function disposeCompactPalettes(target) {
  const rec = getCompactPaletteStats(target)
  if (!rec) return false
  rec.dispose()
  return true
}
