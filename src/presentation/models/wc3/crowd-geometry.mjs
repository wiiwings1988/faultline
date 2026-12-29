// PLACEHOLDER_WC3. Shared geometry layout analysis, compact-palette bucket
// alignment, incremental stream replication, and troop eligibility checks for
// cross-instance WC3 WebGPU batching. Never mutates source geometries/materials.
import {
  AttachedBindMode,
  BufferAttribute,
  BufferGeometry,
  NormalBlending,
  Object3D,
} from 'three'

export const CROWD_PALETTE_BUCKETS = Object.freeze([16, 64, 160, 256, 512])
export const MAX_CROWD_BATCH = 8
const MAX_SOURCE_VERTICES = 48000

/**
 * Checks whether `matrix` is an affine orthogonal transform with positive
 * uniform scale (`det > 0`). Returns the uniform scale factor `s > 0`, or `0`
 * when non-uniform, mirrored, singular, or non-affine.
 */
export function uniformRigidScale(matrix) {
  const m = matrix?.elements
  if (!m) return 0
  if (m[3] !== 0 || m[7] !== 0 || m[11] !== 0 || m[15] !== 1) return 0
  if (!Number.isFinite(m[12] + m[13] + m[14])) return 0
  const m0 = m[0], m1 = m[1], m2 = m[2]
  const m4 = m[4], m5 = m[5], m6 = m[6]
  const m8 = m[8], m9 = m[9], m10 = m[10]
  const s2 = m0 * m0 + m1 * m1 + m2 * m2
  if (!(s2 > 1e-8) || !Number.isFinite(s2)) return 0
  const eps = s2 * 1e-3
  if (
    Math.abs(s2 - (m4 * m4 + m5 * m5 + m6 * m6)) > eps ||
    Math.abs(s2 - (m8 * m8 + m9 * m9 + m10 * m10)) > eps ||
    Math.abs(m0 * m4 + m1 * m5 + m2 * m6) > eps ||
    Math.abs(m0 * m8 + m1 * m9 + m2 * m10) > eps ||
    Math.abs(m4 * m8 + m5 * m9 + m6 * m10) > eps
  ) {
    return 0
  }
  const det3 =
    m0 * (m5 * m10 - m6 * m9) -
    m4 * (m1 * m10 - m2 * m9) +
    m8 * (m1 * m6 - m2 * m5)
  if (!(det3 > 0)) return 0
  return Math.sqrt(s2)
}

export function isZeroImpact(v) {
  return !v || (v.x === 0 && v.y === 0 && v.z === 0)
}

export function sameImpact(a, b) {
  const ax = a ? a.x : 0, ay = a ? a.y : 0, az = a ? a.z : 0
  const bx = b ? b.x : 0, by = b ? b.y : 0, bz = b ? b.z : 0
  return ax === bx && ay === by && az === bz
}

/**
 * Validates dynamic mesh, material, skeleton, and local GEOA scale invariants
 * before checking or consulting a cached world rigid scale.
 * Returns the validated `SkinnedMesh` when eligible, or `null` otherwise.
 */
export function checkWcCrowdFlags(entry) {
  const o = entry?.object
  if (!o || !o.isSkinnedMesh || o.isWcCrowdPacket) return null
  if (!o.wcCrowdPackable || o.material !== o.wcCrowdPackable) return null
  if (!o.wcImpact || o.fieldPackable || entry.group) return null
  const mat = o.material
  if (!mat || Array.isArray(mat) || entry.material !== mat) return null
  if (mat.allowOverride === false || mat.userData?.sc2Shared) return null
  if (
    mat.transparent ||
    mat.depthWrite === false ||
    mat.depthTest === false ||
    mat.visible === false ||
    (mat.blending ?? NormalBlending) !== NormalBlending ||
    mat.alphaHash ||
    mat.alphaTestNode ||
    mat.displacementMap ||
    mat.wreckParams ||
    mat.maskNode ||
    mat.maskShadowNode ||
    mat.positionNode ||
    mat.opacityNode ||
    mat.vertexNode ||
    mat.castShadowNode ||
    mat.castShadowPositionNode ||
    mat.depthNode
  ) {
    return null
  }
  if (mat.bwParams && mat.bwParams.w !== 0) return null
  if (
    o.isInstancedMesh ||
    o.morphTargetInfluences ||
    o.bindMode !== AttachedBindMode ||
    o.customDepthMaterial ||
    o.customDistanceMaterial ||
    o.onBeforeRender !== Object3D.prototype.onBeforeRender ||
    o.onAfterRender !== Object3D.prototype.onAfterRender ||
    o.onBeforeShadow !== Object3D.prototype.onBeforeShadow ||
    o.onAfterShadow !== Object3D.prototype.onAfterShadow
  ) {
    return null
  }
  const s = o.scale
  if (
    Math.abs(s.x - 1) > 1e-4 ||
    Math.abs(s.y - 1) > 1e-4 ||
    Math.abs(s.z - 1) > 1e-4
  ) {
    return null
  }
  const sk = o.skeleton
  const boneLen = sk?.bones?.length ?? 0
  if (boneLen <= 0 || !sk.boneInverses || sk.boneInverses.length < boneLen) return null
  return o
}

/**
 * Validates that a projected `RenderList.opaque` entry belongs to an active,
 * opaque/cutout, live ordinary WC3 troop `SkinnedMesh` opted in via
 * `mesh.wcCrowdPackable === mesh.material` with unit local GEOA scale and
 * positive uniform orthogonal world transform. Returns world scale or `0`.
 */
export function checkWcCrowdEntry(entry) {
  const o = checkWcCrowdFlags(entry)
  return o ? uniformRigidScale(o.matrixWorld) : 0
}

/**
 * Lossless non-zero-weight joint scan (`w !== 0`) for a source or
 * compact-palette-remapped `BufferGeometry`.
 */
export function analyzeCrowdGeometry(g) {
  if (!g?.isBufferGeometry || !g.index || g.groups.length > 0) return null
  const {skinIndex, skinWeight, position} = g.attributes
  if (
    !skinIndex ||
    !skinWeight ||
    !position ||
    skinIndex.itemSize !== 4 ||
    skinWeight.itemSize !== 4 ||
    position.count <= 0 ||
    position.count > MAX_SOURCE_VERTICES ||
    g.drawRange.start !== 0 ||
    g.drawRange.count < g.index.count ||
    g.index.isInterleavedBufferAttribute ||
    !g.index.array ||
    g.index.count <= 0 ||
    Object.keys(g.morphAttributes).length > 0 ||
    g.getAttribute('skinIndex1') ||
    g.getAttribute('skinWeight1') ||
    g.getAttribute('JOINTS_1') ||
    g.getAttribute('WEIGHTS_1')
  ) {
    return null
  }
  for (const attr of Object.values(g.attributes)) {
    if (
      !attr ||
      attr.isInterleavedBufferAttribute ||
      attr.isInstancedBufferAttribute ||
      attr.isFloat16BufferAttribute ||
      attr.count !== position.count ||
      !attr.array
    ) {
      return null
    }
  }

  const vertCount = position.count
  const joints = []
  const lut = new Map()
  const packed = new Uint16Array(vertCount * 4)

  if (!skinIndex.normalized) {
    const idxArr = skinIndex.array
    const wArr = skinWeight.array
    const total = vertCount * 4
    for (let i = 0; i < total; i++) {
      const w = wArr[i]
      if (!Number.isFinite(w)) return null
      if (w === 0) continue
      const bone = idxArr[i]
      if (!Number.isInteger(bone) || bone < 0 || bone > 65534) return null
      let slot = lut.get(bone)
      if (slot === undefined) {
        slot = joints.length
        lut.set(bone, slot)
        joints.push(bone)
      }
      packed[i] = slot
    }
  } else {
    for (let v = 0; v < vertCount; v++) {
      for (let c = 0; c < 4; c++) {
        const w = skinWeight.getComponent(v, c)
        if (!Number.isFinite(w)) return null
        if (w === 0) continue
        const bone = skinIndex.getComponent(v, c)
        if (!Number.isInteger(bone) || bone < 0 || bone > 65534) return null
        let slot = lut.get(bone)
        if (slot === undefined) {
          slot = joints.length
          lut.set(bone, slot)
          joints.push(bone)
        }
        packed[v * 4 + c] = slot
      }
    }
  }

  if (joints.length === 0) joints.push(0)
  let maxBone = 0
  for (let i = 0; i < joints.length; i++) {
    if (joints[i] > maxBone) maxBone = joints[i]
  }
  const maxBucket = CROWD_PALETTE_BUCKETS[CROWD_PALETTE_BUCKETS.length - 1]
  if (joints.length * 2 > maxBucket) return null

  return Object.freeze({
    joints: Uint16Array.from(joints),
    maxBone,
    packed,
    vertexCount: vertCount,
    indexCount: g.index.count,
    srcSkinU8: skinIndex.array instanceof Uint8Array,
    srcIndexU32: g.index.array instanceof Uint32Array,
  })
}

/**
 * Picks the smallest standard palette bucket `[16, 64, 160, 256, 512]` that is
 * `>= baseBones` (reusing the mesh's existing compact-palette shader whenever
 * `2 * J <= baseBones`) and fits at least 2 instances (`>= 2 * J`).
 */
export function resolveCrowdPlan(layout, baseBones) {
  if (!layout || layout.maxBone >= baseBones) return null
  const jointCount = layout.joints.length
  const minNeeded = Math.max(baseBones, jointCount * 2)
  let paletteSize = 0
  for (let i = 0; i < CROWD_PALETTE_BUCKETS.length; i++) {
    if (CROWD_PALETTE_BUCKETS[i] >= minNeeded) {
      paletteSize = CROWD_PALETTE_BUCKETS[i]
      break
    }
  }
  if (!paletteSize) return null
  const maxCapacity = Math.min(MAX_CROWD_BATCH, Math.floor(paletteSize / jointCount))
  if (maxCapacity < 2) return null
  const skinIndexU8 = layout.srcSkinU8 && paletteSize <= 256
  const indexU32 = layout.srcIndexU32 || layout.vertexCount * maxCapacity > 65535
  return {
    joints: layout.joints,
    packed: layout.packed,
    vertexCount: layout.vertexCount,
    indexCount: layout.indexCount,
    baseBones,
    paletteSize,
    maxCapacity,
    skinIndexU8,
    indexU32,
  }
}

/**
 * Replicates vertex/index streams for `copies` (`2 <= copies <= plan.maxCapacity`)
 * instances on demand, reusing the `0 .. prevCopies` prefix from `prevCarrier`
 * during capacity expansion (`2 -> 4 -> 8`) so prior slices are never rebuilt.
 * Preserves exact attribute insertion order and `Uint8`/`Uint16` `skinIndex` format
 * so WebGPU vertex-buffer layout pipeline keys match native meshes.
 */
export function buildCrowdStreams(src, plan, copies, prevCarrier = null, prevCopies = 0) {
  const carrier = new BufferGeometry()
  const jointCount = plan.joints.length
  const SkinArray = plan.skinIndexU8 ? Uint8Array : Uint16Array
  const reuse = prevCarrier && prevCopies > 0 && prevCopies < copies ? prevCopies : 0

  for (const [name, attr] of Object.entries(src.attributes)) {
    const prevAttr = reuse > 0 ? prevCarrier.getAttribute(name) : null
    if (name === 'skinIndex') {
      const base = plan.packed
      const len = base.length
      const stream = new SkinArray(len * copies)
      let startCopy = 0
      if (prevAttr && prevAttr.array instanceof SkinArray && prevAttr.array.length === len * reuse) {
        stream.set(prevAttr.array, 0)
        startCopy = reuse
      }
      for (let c = startCopy; c < copies; c++) {
        const dstOff = c * len
        const boneOff = c * jointCount
        for (let k = 0; k < len; k++) {
          stream[dstOff + k] = base[k] + boneOff
        }
      }
      const copy = new BufferAttribute(stream, attr.itemSize, attr.normalized)
      copy.gpuType = attr.gpuType
      carrier.setAttribute(name, copy)
    } else {
      const arr = attr.array
      const len = arr.length
      const stream = new arr.constructor(len * copies)
      let startCopy = 0
      if (prevAttr && prevAttr.array?.constructor === arr.constructor && prevAttr.array.length === len * reuse) {
        stream.set(prevAttr.array, 0)
        startCopy = reuse
      }
      for (let c = startCopy; c < copies; c++) {
        stream.set(arr, c * len)
      }
      const copy = new BufferAttribute(stream, attr.itemSize, attr.normalized)
      copy.gpuType = attr.gpuType
      carrier.setAttribute(name, copy)
    }
  }

  const n = plan.vertexCount
  const srcIndices = src.index.array
  const iLen = srcIndices.length
  const IndexArray = plan.indexU32 || n * copies > 65535 ? Uint32Array : Uint16Array
  const indexStream = new IndexArray(iLen * copies)
  let startIdxCopy = 0
  const prevIndex = reuse > 0 ? prevCarrier.index : null
  if (prevIndex && prevIndex.array instanceof IndexArray && prevIndex.array.length === iLen * reuse) {
    indexStream.set(prevIndex.array, 0)
    startIdxCopy = reuse
  }
  for (let c = startIdxCopy; c < copies; c++) {
    const dstOff = c * iLen
    const vertOff = c * n
    for (let j = 0; j < iLen; j++) {
      indexStream[dstOff + j] = srcIndices[j] + vertOff
    }
  }
  carrier.setIndex(new BufferAttribute(indexStream, 1))
  return carrier
}
