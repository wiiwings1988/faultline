// PLACEHOLDER_WC3. Per-instance transform cache and immutable clip metadata.
// Never shares mutable bone transforms or mixer state across distinct units.
import {Matrix4} from 'three'

const NON_MELEE_CLIP = /\b(?:birth|death|decay|dissipate|walk|stand|ready|spell|throw|channel|morph|spin|lumber|gold|work|hit|portrait|cinematic)\b/i

const nodeEntries = new WeakMap()
const clipTrackCache = new WeakMap()
const altClipCache = new WeakMap()
const nonMeleeClipCache = new WeakMap()

class NodeTransformEntry {
  constructor(node) {
    this.node = node
  }
  px = NaN
  py = NaN
  pz = NaN
  qx = NaN
  qy = NaN
  qz = NaN
  qw = NaN
  sx = NaN
  sy = NaN
  sz = NaN
  localMat = new Matrix4()
  localRev = 0

  relRoot = null
  relParentRef = null
  relParentRev = -1
  relSelfLocalRev = -1
  relMat = new Matrix4()
  relRev = 0

  worldParentRef = undefined
  worldParentRev = -1
  worldSelfLocalRev = -1
  worldMat = new Matrix4()
  worldRev = 0

  invWorldMat = null
  invWorldRev = -1
}

function getEntry(node) {
  let entry = nodeEntries.get(node)
  if (!entry) {
    entry = new NodeTransformEntry(node)
    nodeEntries.set(node, entry)
  }
  return entry
}

function syncLocal(entry) {
  const node = entry.node
  // Ordinary bones have no pivot. For an authored offset, let Three
  // compose the pivot-adjusted matrix and compare its actual elements.
  if (node.matrixAutoUpdate && node.pivot!=null)node.updateMatrix()
  if (node.matrixAutoUpdate && node.pivot==null) {
    const p = node.position, q = node.quaternion, s = node.scale
    const px = p.x, py = p.y, pz = p.z
    const qx = q._x, qy = q._y, qz = q._z, qw = q._w
    const sx = s.x, sy = s.y, sz = s.z
    if (
      px !== entry.px || py !== entry.py || pz !== entry.pz ||
      qx !== entry.qx || qy !== entry.qy || qz !== entry.qz || qw !== entry.qw ||
      sx !== entry.sx || sy !== entry.sy || sz !== entry.sz
    ) {
      entry.px = px; entry.py = py; entry.pz = pz
      entry.qx = qx; entry.qy = qy; entry.qz = qz; entry.qw = qw
      entry.sx = sx; entry.sy = sy; entry.sz = sz
      entry.localMat.compose(p, q, s)
      entry.localRev++
    }
  } else {
    const src = node.matrix.elements
    const dst = entry.localMat.elements
    let diff = entry.localRev === 0
    if (!diff) {
      for (let i = 0; i < 16; i++) {
        if (src[i] !== dst[i]) {
          diff = true
          break
        }
      }
    }
    if (diff) {
      entry.localMat.copy(node.matrix)
      entry.px = NaN
      entry.localRev++
    }
  }
  return entry.localRev
}

function syncWorld(node) {
  const entry = getEntry(node)
  if(node.matrixWorldAutoUpdate===false){
    if(entry.worldParentRef!==entry || !entry.worldMat.equals(node.matrixWorld)){
      entry.worldParentRef=entry
      entry.worldMat.copy(node.matrixWorld)
      entry.worldRev++
    }
    return entry
  }
  const selfRev = syncLocal(entry)
  const parent = node.parent
  if (parent === null) {
    if (entry.worldParentRef !== null || entry.worldSelfLocalRev !== selfRev || entry.worldRev === 0) {
      entry.worldMat.copy(entry.localMat)
      entry.worldParentRef = null
      entry.worldParentRev = -1
      entry.worldSelfLocalRev = selfRev
      entry.worldRev++
    }
    return entry
  }
  const pEntry = syncWorld(parent)
  if (
    entry.worldParentRef !== parent ||
    entry.worldParentRev !== pEntry.worldRev ||
    entry.worldSelfLocalRev !== selfRev ||
    entry.worldRev === 0
  ) {
    entry.worldMat.multiplyMatrices(pEntry.worldMat, entry.localMat)
    entry.worldParentRef = parent
    entry.worldParentRev = pEntry.worldRev
    entry.worldSelfLocalRev = selfRev
    entry.worldRev++
  }
  return entry
}

function syncRelativeToRoot(root, node) {
  if (!node || !root || node === root || node.matrixWorldAutoUpdate===false) return null
  const parent = node.parent
  if (!parent) return null
  const entry = getEntry(node)
  const selfRev = syncLocal(entry)
  if (parent === root) {
    if (
      entry.relRoot !== root ||
      entry.relParentRef !== root ||
      entry.relSelfLocalRev !== selfRev ||
      entry.relRev === 0
    ) {
      entry.relMat.copy(entry.localMat)
      entry.relRoot = root
      entry.relParentRef = root
      entry.relParentRev = 0
      entry.relSelfLocalRev = selfRev
      entry.relRev++
    }
    return entry
  }
  const pEntry = syncRelativeToRoot(root, parent)
  if (!pEntry) return null
  if (
    entry.relRoot !== root ||
    entry.relParentRef !== parent ||
    entry.relParentRev !== pEntry.relRev ||
    entry.relSelfLocalRev !== selfRev ||
    entry.relRev === 0
  ) {
    entry.relMat.multiplyMatrices(pEntry.relMat, entry.localMat)
    entry.relRoot = root
    entry.relParentRef = parent
    entry.relParentRev = pEntry.relRev
    entry.relSelfLocalRev = selfRev
    entry.relRev++
  }
  return entry
}

export function getObjectWorldMatrix(node, out = null) {
  const entry = syncWorld(node)
  return out ? out.copy(entry.worldMat) : entry.worldMat
}

export function getObjectWorldRevision(node) {
  return node ? syncWorld(node).worldRev : 0
}

export function getInverseObjectWorldMatrix(node, out = null) {
  const entry = syncWorld(node)
  if (!entry.invWorldMat) entry.invWorldMat = new Matrix4()
  if (entry.invWorldRev !== entry.worldRev) {
    entry.invWorldMat.copy(entry.worldMat).invert()
    entry.invWorldRev = entry.worldRev
  }
  return out ? out.copy(entry.invWorldMat) : entry.invWorldMat
}

export function nodePositionInRoot(root, node, out) {
  if (!node || !root) return null
  if (node === root) return out.set(0, 0, 0)
  const entry = syncRelativeToRoot(root, node)
  if (entry) {
    const e = entry.relMat.elements
    return out.set(e[12], e[13], e[14])
  }
  return root.worldToLocal(node.getWorldPosition(out))
}

export function rigPointToRoot(root, rig, x, y, z, out) {
  if (!rig || !root || rig === root) return out.set(x, y, z)
  const entry = syncRelativeToRoot(root, rig)
  if (entry) return out.set(x, y, z).applyMatrix4(entry.relMat)
  rig.updateWorldMatrix(true, false)
  return root.worldToLocal(rig.localToWorld(out.set(x, y, z)))
}

export function rootPointToWorld(root, out) {
  if (!root) return out
  return out.applyMatrix4(syncWorld(root).worldMat)
}

// Immutable per-AnimationClip track index: parses track names once so per-unit
// weapon/glaive samplers only instantiate Interpolants for their own arm chains.
export function getClipTrackMap(clip) {
  if (!clip) return null
  let map = clipTrackCache.get(clip)
  if (!map) {
    map = new Map()
    for (const track of clip.tracks ?? []) {
      const dot = track.name.lastIndexOf('.')
      if (dot < 0) continue
      const target = track.name.slice(0, dot)
      const prop = track.name.slice(dot + 1)
      let bucket = map.get(target)
      if (!bucket) {
        bucket = {position: null, quaternion: null, scale: null}
        map.set(target, bucket)
      }
      if (prop === 'position' || prop === 'quaternion' || prop === 'scale') {
        bucket[prop] = track
      }
    }
    clipTrackCache.set(clip, map)
  }
  return map
}

export function isAlternateClip(clip) {
  if (!clip || typeof clip !== 'object') return false
  const name = clip.name ?? ''
  const hit = altClipCache.get(clip)
  if (hit && hit.name === name) return hit.value
  const value = /\balternate\b/i.test(name)
  altClipCache.set(clip, {name, value})
  return value
}

export function isNonMeleeClip(clip) {
  if (!clip || typeof clip !== 'object') return true
  const name = clip.name ?? ''
  const hit = nonMeleeClipCache.get(clip)
  if (hit && hit.name === name) return hit.value
  const value = NON_MELEE_CLIP.test(name)
  nonMeleeClipCache.set(clip, {name, value})
  return value
}
