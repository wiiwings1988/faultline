// PLACEHOLDER_WC3. Immutable per-rig / per-AnimationClip track compiler,
// constant-track partitioner, shared-timeline seeker, and exact-time cohort cache.
import * as T from 'three'

export const PROP_POSITION = 0
export const PROP_QUATERNION = 1
export const PROP_SCALE = 2

export const MODE_LINEAR_VEC3 = 0
export const MODE_LINEAR_QUAT = 1
export const MODE_DISCRETE_VEC3 = 2
export const MODE_DISCRETE_QUAT = 3

export const NODE_FLOAT_STRIDE = 10
const EXACT_TIME_CACHE_SLOTS = 4

const _templateRigPlans = new WeakMap()
const _instanceRigPlans = new WeakMap()

const _seekState = {i1: 0, copyIndex: -1, alpha: 0}

export function channelBufferOffset(nodeSlot, propCode) {
  return nodeSlot * NODE_FLOAT_STRIDE + (propCode === PROP_POSITION ? 0 : propCode === PROP_QUATERNION ? 3 : 7)
}

function collectPreOrder(node, out) {
  out.push(node)
  const children = node.children
  if (children) {
    for (let i = 0, n = children.length; i < n; i++) {
      collectPreOrder(children[i], out)
    }
  }
}

function isSameFloatArray(a, b) {
  if (a === b) return true
  const len = a.length
  if (len !== b.length) return false
  if (len === 0) return true
  if (!Object.is(a[0], b[0]) || !Object.is(a[len - 1], b[len - 1])) return false
  for (let i = 1; i < len - 1; i++) {
    if (!Object.is(a[i], b[i])) return false
  }
  return true
}

function areValidMonotonicTimes(times) {
  const n = times?.length ?? 0
  if (n <= 0) return false
  let prev = times[0]
  if (typeof prev !== 'number' || !Number.isFinite(prev)) return false
  for (let i = 1; i < n; i++) {
    const cur = times[i]
    if (typeof cur !== 'number' || !Number.isFinite(cur) || cur < prev) return false
    prev = cur
  }
  return true
}

function areFiniteValues(values) {
  if (!values || typeof values.length !== 'number') return false
  for (let i = 0, n = values.length; i < n; i++) {
    const v = values[i]
    if (typeof v !== 'number' || !Number.isFinite(v)) return false
  }
  return true
}

export function isConstantTrackValues(values, stride) {
  const len = values?.length ?? 0
  if (len < stride || len % stride !== 0) return false
  for (let i = stride; i < len; i++) {
    if (!Object.is(values[i], values[i % stride])) return false
  }
  return true
}

/**
 * Checks whether a Three.js KeyframeTrack evaluates to an identical constant value
 * for every timestamp `t` under native Three.js Interpolant semantics.
 */
export function isConstantKeyframeTrack(track) {
  if (!track || typeof track.getInterpolation !== 'function' || typeof track.getValueSize !== 'function') {
    return false
  }
  const interp = track.getInterpolation()
  if (interp !== T.InterpolateLinear && interp !== T.InterpolateDiscrete) return false
  const stride = track.getValueSize()
  if (stride !== 3 && stride !== 4) return false
  const times = track.times
  const values = track.values
  if (!times || !values || times.length < 1 || values.length !== times.length * stride) return false
  if (!areValidMonotonicTimes(times) || !areFiniteValues(values)) return false
  return isConstantTrackValues(values, stride)
}

function buildRigPlan(root, isTemplate) {
  if (!root || root.skeleton) return null
  const nodes = []
  collectPreOrder(root, nodes)
  const slotCount = nodes.length
  const slotNames = new Array(slotCount)
  const slotIsObject3D = new Uint8Array(slotCount)
  const firstSlotByName = new Map()
  const firstSlotByUuid = new Map()

  for (let i = 0; i < slotCount; i++) {
    const node = nodes[i]
    const name = node.name || ''
    slotNames[i] = name
    slotIsObject3D[i] = node.isObject3D === true ? 1 : 0
    if (name && !firstSlotByName.has(name)) firstSlotByName.set(name, i)
    if (node.uuid && !firstSlotByUuid.has(node.uuid)) firstSlotByUuid.set(node.uuid, i)
  }

  return {
    isTemplate,
    slotCount,
    channelCount: slotCount * 3,
    channelWordCount: Math.max(1, Math.ceil((slotCount * 3) / 32)),
    slotNames,
    slotIsObject3D,
    firstSlotByName,
    firstSlotByUuid,
    clipPlans: new WeakMap(),
    nodes: isTemplate ? null : nodes,
  }
}

export function getRigPlan(root, isTemplate = false) {
  if (!root || root.skeleton) return null
  const store = isTemplate ? _templateRigPlans : _instanceRigPlans
  let plan = store.get(root)
  if (plan === undefined) {
    plan = buildRigPlan(root, isTemplate)
    store.set(root, plan)
  }
  return plan
}

/**
 * Binds a cloned rig instance against an optional shared `gltf.scene` template.
 * Shares the template's RigPlan and all compiled AnimationClip plans whenever the
 * pre-order hierarchy matches 1:1; otherwise builds an instance-local RigPlan.
 */
export function bindRigInstance(rig, templateRoot = null) {
  if (!rig || rig.skeleton) return null
  const templateScene = templateRoot?.scene ?? templateRoot
  if (templateScene && templateScene !== rig && !templateScene.skeleton) {
    const templatePlan = getRigPlan(templateScene, true)
    if (templatePlan) {
      const nodes = []
      collectPreOrder(rig, nodes)
      if (nodes.length === templatePlan.slotCount) {
        let matched = true
        const expectedNames = templatePlan.slotNames
        const expectedObj = templatePlan.slotIsObject3D
        for (let i = 0; i < nodes.length; i++) {
          const n = nodes[i]
          if ((n.name || '') !== expectedNames[i] || (n.isObject3D === true ? 1 : 0) !== expectedObj[i]) {
            matched = false
            break
          }
        }
        if (matched) return {rigPlan: templatePlan, nodes, sharedTemplate: true}
      }
    }
  }
  const instancePlan = getRigPlan(rig, false)
  if (!instancePlan) return null
  return {rigPlan: instancePlan, nodes: instancePlan.nodes, sharedTemplate: false}
}

function unsupportedPlan(reason) {
  return Object.freeze({supported: false, reason})
}

/**
 * Compiles and caches an immutable execution plan for `(rigPlan, clip)`.
 * Partitions 100%-constant tracks from time-varying tracks and deduplicates
 * keyframe timestamp schedules across variable tracks.
 */
export function getCompiledClipPlan(rigPlan, clip) {
  if (!rigPlan || !clip || !Array.isArray(clip.tracks)) return unsupportedPlan('invalid-input')
  const cached = rigPlan.clipPlans.get(clip)
  if (cached !== undefined) return cached

  const tracks = clip.tracks
  const channelMask = new Uint32Array(rigPlan.channelWordCount)
  const allChannelsList = []

  const constItems = []
  const schedules = []
  const varBuckets = []

  for (let i = 0; i < tracks.length; i++) {
    const track = tracks[i]
    if (!track || typeof track.getInterpolation !== 'function' || typeof track.getValueSize !== 'function') {
      const plan = unsupportedPlan('custom-track')
      rigPlan.clipPlans.set(clip, plan)
      return plan
    }

    const interp = track.getInterpolation()
    if (interp !== T.InterpolateLinear && interp !== T.InterpolateDiscrete) {
      const plan = unsupportedPlan('unsupported-interpolation')
      rigPlan.clipPlans.set(clip, plan)
      return plan
    }

    let parsed
    try {
      parsed = T.PropertyBinding.parseTrackName(track.name)
    } catch {
      const plan = unsupportedPlan('unparseable-track-name')
      rigPlan.clipPlans.set(clip, plan)
      return plan
    }

    if (
      parsed.objectName !== undefined ||
      parsed.objectIndex !== undefined ||
      parsed.propertyIndex !== undefined
    ) {
      const plan = unsupportedPlan('nested-property-path')
      rigPlan.clipPlans.set(clip, plan)
      return plan
    }

    let propCode = -1
    if (parsed.propertyName === 'position') propCode = PROP_POSITION
    else if (parsed.propertyName === 'quaternion') propCode = PROP_QUATERNION
    else if (parsed.propertyName === 'scale') propCode = PROP_SCALE
    else {
      const plan = unsupportedPlan('unsupported-property')
      rigPlan.clipPlans.set(clip, plan)
      return plan
    }

    const expectedStride = propCode === PROP_QUATERNION ? 4 : 3
    const stride = track.getValueSize()
    if (stride !== expectedStride) {
      const plan = unsupportedPlan('unexpected-stride')
      rigPlan.clipPlans.set(clip, plan)
      return plan
    }

    const typeName = track.ValueTypeName
    if (propCode === PROP_QUATERNION) {
      if (typeName !== 'quaternion') {
        const plan = unsupportedPlan('non-quaternion-track-on-quaternion')
        rigPlan.clipPlans.set(clip, plan)
        return plan
      }
    } else if (typeName === 'quaternion' || typeName === 'string' || typeName === 'bool') {
      const plan = unsupportedPlan('incompatible-value-type')
      rigPlan.clipPlans.set(clip, plan)
      return plan
    }

    const times = track.times
    const values = track.values
    if (
      !times ||
      !values ||
      !(times instanceof Float32Array || times instanceof Float64Array) ||
      !(values instanceof Float32Array || values instanceof Float64Array) ||
      times.length < 1 ||
      values.length !== times.length * stride ||
      !areValidMonotonicTimes(times) ||
      !areFiniteValues(values)
    ) {
      const plan = unsupportedPlan('invalid-track-buffers')
      rigPlan.clipPlans.set(clip, plan)
      return plan
    }

    const nodeName = parsed.nodeName
    let nodeSlot = -1
    if (nodeName === undefined || nodeName === '' || nodeName === '.' || nodeName === -1) {
      nodeSlot = 0
    } else {
      const byName = rigPlan.firstSlotByName.get(nodeName)
      if (byName !== undefined) {
        nodeSlot = byName
      } else if (!rigPlan.isTemplate) {
        const byUuid = rigPlan.firstSlotByUuid.get(nodeName)
        if (byUuid !== undefined) nodeSlot = byUuid
      } else if (rigPlan.firstSlotByUuid.has(nodeName) || /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(String(nodeName))) {
        const plan = unsupportedPlan('uuid-target-on-shared-template')
        rigPlan.clipPlans.set(clip, plan)
        return plan
      }
    }

    // Missing target nodes behave as unbound no-op PropertyBindings in Three.js.
    if (nodeSlot < 0) continue

    if (rigPlan.slotIsObject3D[nodeSlot] !== 1) {
      const plan = unsupportedPlan('non-object3d-target')
      rigPlan.clipPlans.set(clip, plan)
      return plan
    }

    const ch = nodeSlot * 3 + propCode
    const word = ch >>> 5
    const bit = 1 << (ch & 31)
    if ((channelMask[word] & bit) !== 0) {
      const plan = unsupportedPlan('duplicate-channel-in-clip')
      rigPlan.clipPlans.set(clip, plan)
      return plan
    }
    channelMask[word] |= bit
    allChannelsList.push(ch)

    const bufOffset = channelBufferOffset(nodeSlot, propCode)
    if (isConstantTrackValues(values, stride)) {
      constItems.push({
        nodeSlot,
        propCode,
        ch,
        bufOffset,
        c0: values[0],
        c1: values[1],
        c2: values[2],
        c3: stride === 4 ? values[3] : 0,
      })
    } else {
      let schedIdx = -1
      for (let s = 0; s < schedules.length; s++) {
        if (isSameFloatArray(schedules[s], times)) {
          schedIdx = s
          break
        }
      }
      if (schedIdx < 0) {
        schedIdx = schedules.length
        schedules.push(times)
        varBuckets.push([])
      }
      const mode = interp === T.InterpolateDiscrete
        ? (propCode === PROP_QUATERNION ? MODE_DISCRETE_QUAT : MODE_DISCRETE_VEC3)
        : (propCode === PROP_QUATERNION ? MODE_LINEAR_QUAT : MODE_LINEAR_VEC3)
      varBuckets[schedIdx].push({
        nodeSlot,
        propCode,
        mode,
        stride,
        ch,
        bufOffset,
        values,
      })
    }
  }

  const constCount = constItems.length
  const constNodeSlots = new Int32Array(constCount)
  const constPropCodes = new Uint8Array(constCount)
  const constChannels = new Int32Array(constCount)
  const constBufOffsets = new Int32Array(constCount)
  const constValues = new Float64Array(constCount * 4)

  for (let i = 0; i < constCount; i++) {
    const item = constItems[i]
    constNodeSlots[i] = item.nodeSlot
    constPropCodes[i] = item.propCode
    constChannels[i] = item.ch
    constBufOffsets[i] = item.bufOffset
    const o = i * 4
    constValues[o] = item.c0
    constValues[o + 1] = item.c1
    constValues[o + 2] = item.c2
    constValues[o + 3] = item.c3
  }

  const scheduleCount = schedules.length
  const scheduleStart = new Int32Array(scheduleCount)
  const scheduleEnd = new Int32Array(scheduleCount)
  let varCount = 0
  for (let s = 0; s < scheduleCount; s++) {
    varCount += varBuckets[s].length
  }

  const varNodeSlots = new Int32Array(varCount)
  const varPropCodes = new Uint8Array(varCount)
  const varModes = new Uint8Array(varCount)
  const varChannels = new Int32Array(varCount)
  const varBufOffsets = new Int32Array(varCount)
  const varEvalOffsets = new Int32Array(varCount)
  const varValues = new Array(varCount)

  let cursor = 0
  let evalTotalFloats = 0
  for (let s = 0; s < scheduleCount; s++) {
    scheduleStart[s] = cursor
    const bucket = varBuckets[s]
    for (let k = 0; k < bucket.length; k++) {
      const item = bucket[k]
      varNodeSlots[cursor] = item.nodeSlot
      varPropCodes[cursor] = item.propCode
      varModes[cursor] = item.mode
      varChannels[cursor] = item.ch
      varBufOffsets[cursor] = item.bufOffset
      varEvalOffsets[cursor] = evalTotalFloats
      varValues[cursor] = item.values
      evalTotalFloats += item.stride
      cursor++
    }
    scheduleEnd[s] = cursor
  }

  const cacheTimes = new Float64Array(EXACT_TIME_CACHE_SLOTS)
  cacheTimes.fill(NaN)
  const cacheBuffers = new Array(EXACT_TIME_CACHE_SLOTS).fill(null)

  const plan = {
    supported: true,
    allChannels: Int32Array.from(allChannelsList),
    channelMask,
    constCount,
    constNodeSlots,
    constPropCodes,
    constChannels,
    constBufOffsets,
    constValues,
    scheduleCount,
    schedules,
    scheduleStart,
    scheduleEnd,
    varCount,
    varNodeSlots,
    varPropCodes,
    varModes,
    varChannels,
    varBufOffsets,
    varEvalOffsets,
    varValues,
    evalTotalFloats,
    cacheTimes,
    cacheBuffers,
    cacheCursor: 0,
  }

  rigPlan.clipPlans.set(clip, plan)
  return plan
}

/**
 * Exact interval search isomorphic to `THREE.Interpolant.prototype.evaluate(t)`.
 */
export function seekTimeline(pp, t, cachedI1, state) {
  let i1 = cachedI1
  let t1 = pp[i1]
  let t0 = pp[i1 - 1]

  validate_interval: {
    seek: {
      let right
      linear_scan: {
        forward_scan: if (!(t < t1)) {
          for (let giveUpAt = i1 + 2; ;) {
            if (t1 === undefined) {
              if (t < t0) break forward_scan
              i1 = pp.length
              state.i1 = i1
              state.copyIndex = i1 - 1
              state.alpha = 0
              return
            }
            if (i1 === giveUpAt) break
            t0 = t1
            t1 = pp[++i1]
            if (t < t1) break seek
          }
          right = pp.length
          break linear_scan
        }

        if (!(t >= t0)) {
          const t1global = pp[1]
          if (t < t1global) {
            i1 = 2
            t0 = t1global
          }
          for (let giveUpAt = i1 - 2; ;) {
            if (t0 === undefined) {
              state.i1 = 0
              state.copyIndex = 0
              state.alpha = 0
              return
            }
            if (i1 === giveUpAt) break
            t1 = t0
            t0 = pp[--i1 - 1]
            if (t >= t0) break seek
          }
          right = i1
          i1 = 0
          break linear_scan
        }

        break validate_interval
      }

      while (i1 < right) {
        const mid = (i1 + right) >>> 1
        if (t < pp[mid]) right = mid
        else i1 = mid + 1
      }

      t1 = pp[i1]
      t0 = pp[i1 - 1]

      if (t0 === undefined) {
        state.i1 = 0
        state.copyIndex = 0
        state.alpha = 0
        return
      }

      if (t1 === undefined) {
        i1 = pp.length
        state.i1 = i1
        state.copyIndex = i1 - 1
        state.alpha = 0
        return
      }
    }
  }

  state.i1 = i1
  state.copyIndex = -1
  state.alpha = (t - t0) / (t1 - t0)
}

/**
 * Evaluates all variable tracks of `plan` at exact `clipTime` (zero time quantization).
 * Reuses the evaluated Float64 sample slice across same-species units only when
 * `Object.is(cachedTime, clipTime)` holds.
 */
export function evaluateClipVariables(plan, clipTime, cachedIntervals) {
  if (plan.varCount === 0) return null

  const cacheTimes = plan.cacheTimes
  for (let c = 0; c < EXACT_TIME_CACHE_SLOTS; c++) {
    if (Object.is(cacheTimes[c], clipTime)) {
      return plan.cacheBuffers[c]
    }
  }

  const slot = plan.cacheCursor & (EXACT_TIME_CACHE_SLOTS - 1)
  plan.cacheCursor = (slot + 1) & (EXACT_TIME_CACHE_SLOTS - 1)
  let out = plan.cacheBuffers[slot]
  if (!out) {
    out = new Float64Array(plan.evalTotalFloats)
    plan.cacheBuffers[slot] = out
  }
  cacheTimes[slot] = clipTime

  const schedules = plan.schedules
  const scheduleStart = plan.scheduleStart
  const scheduleEnd = plan.scheduleEnd
  const varModes = plan.varModes
  const varValues = plan.varValues
  const varEvalOffsets = plan.varEvalOffsets
  const scheduleCount = plan.scheduleCount

  for (let s = 0; s < scheduleCount; s++) {
    seekTimeline(schedules[s], clipTime, cachedIntervals[s], _seekState)
    const i1 = _seekState.i1
    cachedIntervals[s] = i1
    const copyIndex = _seekState.copyIndex
    const alpha = _seekState.alpha
    const w0 = 1 - alpha
    const start = scheduleStart[s]
    const end = scheduleEnd[s]

    if (copyIndex >= 0) {
      for (let tIdx = start; tIdx < end; tIdx++) {
        const vals = varValues[tIdx]
        const dst = varEvalOffsets[tIdx]
        const mode = varModes[tIdx]
        if (mode === MODE_LINEAR_QUAT || mode === MODE_DISCRETE_QUAT) {
          const src = copyIndex << 2
          out[dst] = vals[src]
          out[dst + 1] = vals[src + 1]
          out[dst + 2] = vals[src + 2]
          out[dst + 3] = vals[src + 3]
        } else {
          const src = copyIndex * 3
          out[dst] = vals[src]
          out[dst + 1] = vals[src + 1]
          out[dst + 2] = vals[src + 2]
        }
      }
      continue
    }

    const prevIndex = i1 - 1
    for (let tIdx = start; tIdx < end; tIdx++) {
      const vals = varValues[tIdx]
      const dst = varEvalOffsets[tIdx]
      const mode = varModes[tIdx]

      if (mode === MODE_LINEAR_VEC3) {
        const o1 = i1 * 3
        const o0 = o1 - 3
        const x0 = vals[o0], x1 = vals[o1]
        const y0 = vals[o0 + 1], y1 = vals[o1 + 1]
        const z0 = vals[o0 + 2], z1 = vals[o1 + 2]
        out[dst] = x0 === x1 ? x0 : x0 * w0 + x1 * alpha
        out[dst + 1] = y0 === y1 ? y0 : y0 * w0 + y1 * alpha
        out[dst + 2] = z0 === z1 ? z0 : z0 * w0 + z1 * alpha
      } else if (mode === MODE_LINEAR_QUAT) {
        const o1 = i1 << 2
        const o0 = o1 - 4
        let x0 = vals[o0], y0 = vals[o0 + 1], z0 = vals[o0 + 2], w0q = vals[o0 + 3]
        let x1 = vals[o1], y1 = vals[o1 + 1], z1 = vals[o1 + 2], w1q = vals[o1 + 3]

        if (w0q !== w1q || x0 !== x1 || y0 !== y1 || z0 !== z1) {
          let dot = x0 * x1 + y0 * y1 + z0 * z1 + w0q * w1q
          if (dot < 0) {
            x1 = -x1
            y1 = -y1
            z1 = -z1
            w1q = -w1q
            dot = -dot
          }
          let s0 = w0
          let s1 = alpha
          if (dot < 0.9995) {
            const theta = Math.acos(dot)
            const sin = Math.sin(theta)
            s0 = Math.sin(s0 * theta) / sin
            s1 = Math.sin(s1 * theta) / sin
            x0 = x0 * s0 + x1 * s1
            y0 = y0 * s0 + y1 * s1
            z0 = z0 * s0 + z1 * s1
            w0q = w0q * s0 + w1q * s1
          } else {
            x0 = x0 * s0 + x1 * s1
            y0 = y0 * s0 + y1 * s1
            z0 = z0 * s0 + z1 * s1
            w0q = w0q * s0 + w1q * s1
            const f = 1 / Math.sqrt(x0 * x0 + y0 * y0 + z0 * z0 + w0q * w0q)
            x0 *= f
            y0 *= f
            z0 *= f
            w0q *= f
          }
        }

        out[dst] = x0
        out[dst + 1] = y0
        out[dst + 2] = z0
        out[dst + 3] = w0q
      } else if (mode === MODE_DISCRETE_VEC3) {
        const src = prevIndex * 3
        out[dst] = vals[src]
        out[dst + 1] = vals[src + 1]
        out[dst + 2] = vals[src + 2]
      } else {
        const src = prevIndex << 2
        out[dst] = vals[src]
        out[dst + 1] = vals[src + 1]
        out[dst + 2] = vals[src + 2]
        out[dst + 3] = vals[src + 3]
      }
    }
  }

  return out
}
