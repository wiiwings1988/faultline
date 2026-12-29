// PLACEHOLDER_WC3. Conservative WebGPU cross-instance SkinnedMesh batcher for
// projected opaque/cutout WC3 troop render items (`FieldProjection` pass 0/1).
// Pass 0 (main view) keeps unequal `wcImpact` hit-flash states strictly isolated;
// pass 1 (r187 PCF `ShadowMaterial` override) merges same-geometry same-stock
// WC3 materials across hit-flash states while preserving `alphaTest` cutouts,
// independent per-camera packets, capacity growth, and material-swap safety.
import {
  BufferGeometry,
  Matrix4,
  Skeleton,
  SkinnedMesh,
  Vector3,
} from 'three'
import {writeAffineProduct} from '../../stage/field-matrices.mjs'
import {
  analyzeCrowdGeometry,
  buildCrowdStreams,
  checkWcCrowdEntry,
  isZeroImpact,
  resolveCrowdPlan,
  sameImpact,
} from './crowd-geometry.mjs'
import {
  tryCopyMatchingPeerSlot,
  tryCopyPeerMemberSlice,
} from './crowd-shadow-cache.mjs'

const _offsetMatrix = new Matrix4()

function fillIdentityBoneMatrices(matrices, slotCount) {
  for (let s = 0; s < slotCount; s++) {
    const o = s << 4
    matrices[o] = 1
    matrices[o + 5] = 1
    matrices[o + 10] = 1
    matrices[o + 15] = 1
  }
}

function bindStreamAttributes(dstGeo, carrier) {
  dstGeo.setIndex(carrier.index)
  for (const key in carrier.attributes) {
    dstGeo.setAttribute(key, carrier.attributes[key])
  }
}

function createPacketMesh(src, scale, shared) {
  const geometry = new BufferGeometry()
  bindStreamAttributes(geometry, shared.carrier)
  const mesh = new SkinnedMesh(geometry, src.material)
  mesh.name = 'wc3.crowd.' + (src.name || 'part')
  mesh.isWcBatch = true
  mesh.isWcCrowdPacket = true
  mesh.wcImpact = new Vector3()
  mesh.frustumCulled = false
  mesh.matrixAutoUpdate = false
  mesh.matrixWorldAutoUpdate = false
  mesh.castShadow = src.castShadow
  mesh.receiveShadow = src.receiveShadow
  mesh.renderOrder = src.renderOrder
  mesh.layers.mask = src.layers.mask
  mesh._wcScale = scale
  const inv = 1 / scale
  mesh.matrixWorld.makeScale(scale, scale, scale)
  mesh.bindMatrixInverse.makeScale(inv, inv, inv)
  mesh.bindMatrix.copy(src.bindMatrix)

  const paletteSize = shared.plan.paletteSize
  const skeleton = new Skeleton()
  skeleton.bones.length = paletteSize
  skeleton.boneMatrices = new Float32Array(paletteSize * 16)
  fillIdentityBoneMatrices(skeleton.boneMatrices, paletteSize)
  skeleton.update = () => {}
  mesh.skeleton = skeleton
  return mesh
}

function syncPacketMesh(mesh, src, scale, ignoreImpact) {
  if (mesh.material !== src.material) {
    mesh.material = src.material
  }
  if (mesh._wcScale !== scale) {
    mesh._wcScale = scale
    const inv = 1 / scale
    mesh.matrixWorld.makeScale(scale, scale, scale)
    mesh.bindMatrixInverse.makeScale(inv, inv, inv)
  }
  if (!mesh.bindMatrix.equals(src.bindMatrix)) {
    mesh.bindMatrix.copy(src.bindMatrix)
  }
  mesh.castShadow = src.castShadow
  mesh.receiveShadow = src.receiveShadow
  mesh.renderOrder = src.renderOrder
  mesh.layers.mask = src.layers.mask
  if (ignoreImpact || !src.wcImpact) mesh.wcImpact.set(0, 0, 0)
  else mesh.wcImpact.copy(src.wcImpact)
}

function entriesCompatible(firstEntry, refScale, entry, scale, ignoreImpact) {
  const ref = firstEntry.object
  const o = entry.object
  if (!ignoreImpact && !sameImpact(ref.wcImpact, o.wcImpact)) return false
  if (
    ref.castShadow !== o.castShadow ||
    ref.receiveShadow !== o.receiveShadow ||
    ref.renderOrder !== o.renderOrder ||
    firstEntry.renderOrder !== entry.renderOrder ||
    firstEntry.groupOrder !== entry.groupOrder ||
    firstEntry.clippingContext !== entry.clippingContext ||
    ref.layers.mask !== o.layers.mask
  ) {
    return false
  }
  if (Math.abs(scale - refScale) > 1e-4 * Math.max(1, refScale)) return false
  if (!o.bindMatrix.equals(ref.bindMatrix)) return false
  return true
}

class SharedStreamPool {
  carrier = null
  copies = 0
  groups = [null, null]
  disposed = false

  constructor(sourceGeo, plan) {
    this.source = sourceGeo
    this.plan = plan
  }

  ensureCopies(needed) {
    const clamped = Math.min(this.plan.maxCapacity, Math.max(2, needed))
    if (this.carrier && this.copies >= clamped) return
    const prevCarrier = this.carrier
    const prevCopies = this.copies
    const targetCopies = prevCopies === 0
      ? clamped
      : Math.min(this.plan.maxCapacity, Math.max(clamped, prevCopies * 2))
    const nextCarrier = buildCrowdStreams(this.source, this.plan, targetCopies, prevCarrier, prevCopies)
    this.carrier = nextCarrier
    this.copies = targetCopies
    // Rebind active packet geometries in both passes without resetting either
    // pass's live `drawRange`, so a shadow-pass expansion (e.g. 2 -> 4 when a
    // flashing or off-screen 3rd unit joins pass 1) keeps an already-projected
    // pass-0 packet valid for its subsequent main-camera draw.
    for (let p = 0; p < 2; p++) {
      const grp = this.groups[p]
      if (!grp) continue
      for (let m = 0; m < grp.meshes.length; m++) {
        bindStreamAttributes(grp.meshes[m].geometry, nextCarrier)
      }
    }
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    for (let p = 0; p < 2; p++) {
      this.groups[p]?.dispose()
      this.groups[p] = null
    }
    this.carrier?.dispose()
    this.carrier = null
    this.copies = 0
  }
}

class PassGroup {
  itemIndices = []
  itemScales = []
  meshes = []
  slotIds = []
  slotCounts = []
  usedSlots = 0
  frame = -1
  peer = null
  #subBuckets = []
  #subScales = []

  constructor(shared, ignoreImpact = false) {
    this.shared = shared
    this.ignoreImpact = ignoreImpact
  }

  dispose() {
    for (let i = 0; i < this.meshes.length; i++) {
      const m = this.meshes[i]
      m.geometry.dispose()
      m.skeleton.dispose()
    }
    this.meshes.length = 0
    this.slotIds.length = 0
    this.slotCounts.length = 0
    this.itemIndices.length = 0
    this.itemScales.length = 0
    this.usedSlots = 0
    this.frame = -1
  }

  #writeMemberBones(meshObj, joints, target, out) {
    const {bones, boneInverses} = meshObj.skeleton
    const jointLen = joints.length
    for (let j = 0; j < jointLen; j++) {
      const joint = joints[j]
      const world = bones[joint].matrixWorld
      const inverse = boneInverses[joint]
      if (!writeAffineProduct(world, inverse, target, out)) {
        _offsetMatrix.multiplyMatrices(world, inverse).toArray(target, out)
      }
      out += 16
    }
  }

  #emitBatch(renderItems, indices, refScale, start, count, slot, frame) {
    const shared = this.shared
    const {joints, indexCount} = shared.plan
    shared.ensureCopies(count)

    const firstIdx = indices[start]
    const firstEntry = renderItems[firstIdx]
    const sourceMesh = firstEntry.object
    const mesh = (this.meshes[slot] ??= createPacketMesh(sourceMesh, refScale, shared))
    syncPacketMesh(mesh, sourceMesh, refScale, this.ignoreImpact)

    const ids = (this.slotIds[slot] ??= [])
    ids.length = count
    for (let k = 0; k < count; k++) {
      ids[k] = renderItems[indices[start + k]].object.id
    }
    this.slotCounts[slot] = count

    const target = mesh.skeleton.boneMatrices
    const jointStride = joints.length * 16
    const peer = this.peer

    if (tryCopyMatchingPeerSlot(peer, frame, slot, ids, count, target)) {
      for (let k = 1; k < count; k++) {
        renderItems[indices[start + k]] = null
      }
    } else {
      const canProbePeer = Boolean(peer && peer.frame === frame && peer.usedSlots > 0)
      let out = 0
      for (let k = 0; k < count; k++) {
        const idx = indices[start + k]
        const obj = renderItems[idx].object
        if (!canProbePeer || !tryCopyPeerMemberSlice(peer, frame, ids[k], jointStride, target, out)) {
          this.#writeMemberBones(obj, joints, target, out)
        }
        out += jointStride
        if (k > 0) renderItems[idx] = null
      }
    }

    mesh.geometry.setDrawRange(0, count * indexCount)
    firstEntry.object = mesh
    firstEntry.geometry = mesh.geometry
    firstEntry.material = mesh.material
  }

  #canKeepWarmSingleton(slot, entry) {
    return (
      this.meshes.length > 0 &&
      slot < this.meshes.length &&
      (this.ignoreImpact || isZeroImpact(entry.object.wcImpact))
    )
  }

  #flushEquivalenceBucket(renderItems, indices, refScale, slot, frame) {
    const {maxCapacity} = this.shared.plan
    const total = indices.length

    if (total < 2) {
      if (total === 1) {
        const entry = renderItems[indices[0]]
        // Keep an already-warmed packet alive for a single survivor so a
        // casualty never triggers a cold shader; in pass 0, non-zero hit-flash
        // singletons split out to draw natively, while pass 1 keeps the shadow
        // packet warm even during hit flashes.
        if (this.#canKeepWarmSingleton(slot, entry)) {
          this.#emitBatch(renderItems, indices, refScale, 0, 1, slot, frame)
          return slot + 1
        }
      }
      return slot
    }

    for (let start = 0; start < total; start += maxCapacity) {
      const count = Math.min(maxCapacity, total - start)
      if (count === 1) {
        const entry = renderItems[indices[start]]
        if (this.#canKeepWarmSingleton(slot, entry)) {
          this.#emitBatch(renderItems, indices, refScale, start, 1, slot, frame)
          slot++
        }
        break
      }
      this.#emitBatch(renderItems, indices, refScale, start, count, slot, frame)
      slot++
    }
    return slot
  }

  flush(renderItems, frame) {
    const {itemIndices, itemScales, ignoreImpact} = this
    const n = itemIndices.length
    this.usedSlots = 0
    if (n === 0) return
    if (n === 1 && this.meshes.length === 0) {
      itemIndices.length = 0
      itemScales.length = 0
      return
    }

    const firstEntry = renderItems[itemIndices[0]]
    const firstScale = itemScales[0]
    let uniformBucket = true
    for (let i = 1; i < n; i++) {
      if (!entriesCompatible(firstEntry, firstScale, renderItems[itemIndices[i]], itemScales[i], ignoreImpact)) {
        uniformBucket = false
        break
      }
    }

    let slot = 0
    if (uniformBucket) {
      slot = this.#flushEquivalenceBucket(renderItems, itemIndices, firstScale, 0, frame)
    } else {
      let bucketCount = 0
      for (let i = 0; i < n; i++) {
        const idx = itemIndices[i]
        const scale = itemScales[i]
        const entry = renderItems[idx]
        let placed = false
        for (let b = 0; b < bucketCount; b++) {
          const bList = this.#subBuckets[b]
          const refEntry = renderItems[bList[0]]
          if (entriesCompatible(refEntry, this.#subScales[b], entry, scale, ignoreImpact)) {
            bList.push(idx)
            placed = true
            break
          }
        }
        if (!placed) {
          const bList = (this.#subBuckets[bucketCount] ??= [])
          bList.length = 0
          bList.push(idx)
          this.#subScales[bucketCount] = scale
          bucketCount++
        }
      }
      for (let b = 0; b < bucketCount; b++) {
        const bList = this.#subBuckets[b]
        slot = this.#flushEquivalenceBucket(renderItems, bList, this.#subScales[b], slot, frame)
        bList.length = 0
      }
    }

    this.usedSlots = slot
    this.frame = slot > 0 ? frame : -1
    itemIndices.length = 0
    itemScales.length = 0
  }
}

export class WcCrowdBatches {
  groups = new Map()
  layouts = new WeakMap()
  active = []
  frame = 0
  #passSeenMask = 0
  begin() {
    this.frame++
    this.#passSeenMask = 0
  }

  #getOrCreatePool(geom, mat, baseBones) {
    let layout = this.layouts.get(geom)
    if (layout === undefined) {
      layout = analyzeCrowdGeometry(geom)
      this.layouts.set(geom, layout)
    }
    if (!layout) return null

    let byMaterial = this.groups.get(geom)
    if (!byMaterial) {
      byMaterial = new Map()
      const matReleases = new Map()
      const release = () => {
        geom.removeEventListener('dispose', release)
        for (const [mKey, onMatDispose] of matReleases) {
          mKey.removeEventListener?.('dispose', onMatDispose)
        }
        matReleases.clear()
        for (const byBones of byMaterial.values()) {
          for (const shared of byBones.values()) shared?.dispose()
          byBones.clear()
        }
        byMaterial.clear()
        this.groups.delete(geom)
        this.layouts.delete(geom)
      }
      byMaterial.release = release
      byMaterial.matReleases = matReleases
      geom.addEventListener('dispose', release)
      this.groups.set(geom, byMaterial)
    }

    let byBones = byMaterial.get(mat)
    if (!byBones) {
      byBones = new Map()
      byMaterial.set(mat, byBones)
      if (typeof mat.addEventListener === 'function') {
        const onMatDispose = () => {
          mat.removeEventListener('dispose', onMatDispose)
          byMaterial.matReleases.delete(mat)
          const entry = byMaterial.get(mat)
          if (!entry) return
          for (const shared of entry.values()) shared?.dispose()
          entry.clear()
          byMaterial.delete(mat)
        }
        byMaterial.matReleases.set(mat, onMatDispose)
        mat.addEventListener('dispose', onMatDispose)
      }
    }

    let shared = byBones.get(baseBones)
    if (shared === undefined) {
      const plan = resolveCrowdPlan(layout, baseBones)
      if (!plan) {
        byBones.set(baseBones, null)
        return null
      }
      shared = new SharedStreamPool(geom, plan)
      const g0 = new PassGroup(shared, false)
      const g1 = new PassGroup(shared, true)
      g0.peer = g1
      g1.peer = g0
      shared.groups[0] = g0
      shared.groups[1] = g1
      byBones.set(baseBones, shared)
    }
    return shared
  }

  compact(list, pass = 0) {
    const items = list?.opaque
    if (!items?.length) return
    const passIdx = pass === 1 ? 1 : 0
    const bit = 1 << passIdx
    if (this.frame === 0 || (this.#passSeenMask & bit) !== 0) {
      this.frame++
      this.#passSeenMask = 0
    }
    this.#passSeenMask |= bit

    const active = this.active
    for (let i = 0; i < items.length; i++) {
      const entry = items[i]
      if (!entry) continue
      if (passIdx === 1 && !entry.object?.castShadow) continue

      const scale = checkWcCrowdEntry(entry)
      if (!(scale > 0)) continue
      const obj = entry.object
      const pool = this.#getOrCreatePool(obj.geometry, obj.material, obj.skeleton.bones.length)
      if (!pool) continue
      const group = pool.groups[passIdx]
      if (group.itemIndices.length === 0) active.push(group)
      group.itemIndices.push(i)
      group.itemScales.push(scale)
    }

    if (!active.length) return
    for (let i = 0; i < active.length; i++) {
      active[i].flush(items, this.frame)
    }
    active.length = 0

    let length = 0
    for (let i = 0; i < items.length; i++) {
      if (items[i] !== null) items[length++] = items[i]
    }
    items.length = length
  }

  dispose() {
    for (const byMaterial of this.groups.values()) {
      byMaterial.release()
    }
    this.groups.clear()
    this.active.length = 0
  }
}
