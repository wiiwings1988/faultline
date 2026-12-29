// PLACEHOLDER_WC3. Lossless drop-in AnimationMixer replacement for Warcraft III rigs.
// Eliminates per-frame constant-track re-evaluation (~53% of crowd tracks), shares
// immutable track plans & timeline interval seeks across same-species clones, and
// delegates any non-TRS or non-linear/discrete clip transparently to THREE.AnimationMixer.
import * as T from 'three'
import {
  MODE_DISCRETE_QUAT,
  MODE_LINEAR_QUAT,
  NODE_FLOAT_STRIDE,
  PROP_POSITION,
  PROP_QUATERNION,
  PROP_SCALE,
  bindRigInstance,
  channelBufferOffset,
  evaluateClipVariables,
  getCompiledClipPlan,
  getRigPlan,
  isConstantKeyframeTrack,
} from './clip-playback-plan.mjs'

export {
  bindRigInstance,
  evaluateClipVariables,
  getCompiledClipPlan,
  getRigPlan,
  isConstantKeyframeTrack,
}

const _controlResultBuf = new Float32Array(1)

export class Wc3ClipAction {
  constructor(mixer, clip, plan, localRoot = null, blendMode = clip?.blendMode ?? T.NormalAnimationBlendMode) {
    this._mixer = mixer
    this._clip = clip
    this._plan = plan
    this._localRoot = localRoot
    this._native = null

    this.blendMode = blendMode
    this._cachedIntervals = plan?.supported ? new Int32Array(plan.scheduleCount) : null
    this._cacheIndex = null

    this._timeScaleInterpolant = null
    this._restoreTimeScale = null
    this._weightInterpolant = null

    this.loop = T.LoopRepeat
    this._loopCount = -1
    this._startTime = null

    this._time = 0
    this._timeScale = 1
    this._effectiveTimeScale = 1

    this._weight = 1
    this._effectiveWeight = 1

    this.repetitions = Infinity
    this._paused = false
    this._enabled = true
    this._clampWhenFinished = false
    this.zeroSlopeAtStart = true
    this.zeroSlopeAtEnd = true

    this._stepActive = false
    this._stepClipTime = 0
    this._stepWeight = 0
  }

  get time() {
    return this._native ? this._native.time : this._time
  }

  set time(v) {
    if (this._native) this._native.time = v
    else this._time = v
  }

  get timeScale() {
    return this._native ? this._native.timeScale : this._timeScale
  }

  set timeScale(v) {
    if (this._native) this._native.timeScale = v
    else this._timeScale = v
  }

  get weight() {
    return this._native ? this._native.weight : this._weight
  }

  set weight(v) {
    if (this._native) this._native.weight = v
    else this._weight = v
  }

  get paused() {
    return this._native ? this._native.paused : this._paused
  }

  set paused(v) {
    if (this._native) this._native.paused = v
    else this._paused = v
  }

  get enabled() {
    return this._native ? this._native.enabled : this._enabled
  }

  set enabled(v) {
    if (this._native) this._native.enabled = v
    else this._enabled = v
  }

  get clampWhenFinished() {
    return this._native ? this._native.clampWhenFinished : this._clampWhenFinished
  }

  set clampWhenFinished(v) {
    if (this._native) this._native.clampWhenFinished = v
    else this._clampWhenFinished = v
  }

  _attachNative(nativeAction, wasScheduled) {
    nativeAction.loop = this.loop
    nativeAction.repetitions = this.repetitions
    nativeAction.clampWhenFinished = this._clampWhenFinished
    nativeAction.zeroSlopeAtStart = this.zeroSlopeAtStart
    nativeAction.zeroSlopeAtEnd = this.zeroSlopeAtEnd
    nativeAction.time = this._time
    nativeAction.timeScale = this._timeScale
    nativeAction.weight = this._weight
    nativeAction.paused = this._paused
    nativeAction.enabled = this._enabled
    nativeAction._loopCount = this._loopCount
    nativeAction._startTime = this._startTime
    this.stopFading()
    this.stopWarping()
    this._native = nativeAction
    if (wasScheduled) nativeAction.play()
  }

  play() {
    if (this._native) {
      this._native.play()
      return this
    }
    this._mixer._activateAction(this)
    return this
  }

  stop() {
    if (this._native) {
      this._native.stop()
      return this
    }
    this._mixer._deactivateAction(this)
    return this.reset()
  }

  reset() {
    if (this._native) {
      this._native.reset()
      return this
    }
    this._paused = false
    this._enabled = true
    this._time = 0
    this._loopCount = -1
    this._startTime = null
    return this.stopFading().stopWarping()
  }

  isRunning() {
    if (this._native) return this._native.isRunning()
    return (
      this._enabled &&
      !this._paused &&
      this._timeScale !== 0 &&
      this._startTime === null &&
      this._mixer._isActiveAction(this)
    )
  }

  isScheduled() {
    if (this._native) return this._native.isScheduled()
    return this._mixer._isActiveAction(this)
  }

  startAt(time) {
    if (this._native) {
      this._native.startAt(time)
      return this
    }
    this._startTime = time
    return this
  }

  setLoop(mode, repetitions) {
    if (this._native) {
      this._native.setLoop(mode, repetitions)
      return this
    }
    this.loop = mode
    this.repetitions = repetitions
    return this
  }

  setEffectiveWeight(weight) {
    if (this._native) {
      this._native.setEffectiveWeight(weight)
      return this
    }
    this._weight = weight
    this._effectiveWeight = this._enabled ? weight : 0
    return this.stopFading()
  }

  getEffectiveWeight() {
    return this._native ? this._native.getEffectiveWeight() : this._effectiveWeight
  }

  fadeIn(duration) {
    if (this._native) {
      this._native.fadeIn(duration)
      return this
    }
    return this._scheduleFading(duration, 0, 1)
  }

  fadeOut(duration) {
    if (this._native) {
      this._native.fadeOut(duration)
      return this
    }
    return this._scheduleFading(duration, 1, 0)
  }

  crossFadeFrom(fadeOutAction, duration, warp = false) {
    if (this._native || fadeOutAction?._native) {
      this._mixer._ensureFallback()
      this._native.crossFadeFrom(fadeOutAction._native ?? fadeOutAction, duration, warp)
      return this
    }
    fadeOutAction.fadeOut(duration)
    this.fadeIn(duration)
    if (warp === true) {
      const fadeInDuration = this._clip.duration
      const fadeOutDuration = fadeOutAction._clip.duration
      const startEndRatio = fadeOutDuration / fadeInDuration
      const endStartRatio = fadeInDuration / fadeOutDuration
      fadeOutAction._restoreTimeScale = fadeOutAction._timeScale
      this._restoreTimeScale = this._timeScale
      fadeOutAction.warp(1.0, startEndRatio, duration)
      this.warp(endStartRatio, 1.0, duration)
    }
    return this
  }

  crossFadeTo(fadeInAction, duration, warp = false) {
    return fadeInAction.crossFadeFrom(this, duration, warp)
  }

  stopFading() {
    if (this._native) {
      this._native.stopFading()
      return this
    }
    const weightInterpolant = this._weightInterpolant
    if (weightInterpolant !== null) {
      this._weightInterpolant = null
      this._mixer._takeBackControlInterpolant(weightInterpolant)
    }
    return this
  }

  setEffectiveTimeScale(timeScale) {
    if (this._native) {
      this._native.setEffectiveTimeScale(timeScale)
      return this
    }
    this._timeScale = timeScale
    this._effectiveTimeScale = this._paused ? 0 : timeScale
    return this.stopWarping()
  }

  getEffectiveTimeScale() {
    return this._native ? this._native.getEffectiveTimeScale() : this._effectiveTimeScale
  }

  setDuration(duration) {
    if (this._native) {
      this._native.setDuration(duration)
      return this
    }
    this._timeScale = this._clip.duration / duration
    return this.stopWarping()
  }

  syncWith(action) {
    if (this._native) {
      this._native.syncWith(action._native ?? action)
      return this
    }
    this._time = action.time
    this._timeScale = action.timeScale
    return this.stopWarping()
  }

  halt(duration) {
    if (this._native) {
      this._native.halt(duration)
      return this
    }
    return this.warp(this._effectiveTimeScale, 0, duration)
  }

  warp(startTimeScale, endTimeScale, duration) {
    if (this._native) {
      this._native.warp(startTimeScale, endTimeScale, duration)
      return this
    }
    const mixer = this._mixer
    const now = mixer.time
    const timeScale = this._timeScale
    let interpolant = this._timeScaleInterpolant
    if (interpolant === null) {
      interpolant = mixer._lendControlInterpolant()
      this._timeScaleInterpolant = interpolant
    }
    const times = interpolant.parameterPositions
    const values = interpolant.sampleValues
    times[0] = now
    times[1] = now + duration
    values[0] = startTimeScale / timeScale
    values[1] = endTimeScale / timeScale
    return this
  }

  stopWarping() {
    if (this._native) {
      this._native.stopWarping()
      return this
    }
    const timeScaleInterpolant = this._timeScaleInterpolant
    if (timeScaleInterpolant !== null) {
      this._timeScaleInterpolant = null
      this._mixer._takeBackControlInterpolant(timeScaleInterpolant)
    }
    this._restoreTimeScale = null
    return this
  }

  getMixer() {
    return this._mixer
  }

  getClip() {
    return this._clip
  }

  getRoot() {
    return this._localRoot || this._mixer._root
  }

  _scheduleFading(duration, weightNow, weightThen) {
    const mixer = this._mixer
    const now = mixer.time
    let interpolant = this._weightInterpolant
    if (interpolant === null) {
      interpolant = mixer._lendControlInterpolant()
      this._weightInterpolant = interpolant
    }
    const times = interpolant.parameterPositions
    const values = interpolant.sampleValues
    times[0] = now
    values[0] = weightNow
    times[1] = now + duration
    values[1] = weightThen
    return this
  }

  _step(time, deltaTime, timeDirection) {
    if (!this._enabled) {
      this._updateWeight(time)
      this._stepActive = false
      this._stepWeight = 0
      return
    }

    const startTime = this._startTime
    if (startTime !== null) {
      const timeRunning = (time - startTime) * timeDirection
      if (timeRunning < 0 || timeDirection === 0) {
        deltaTime = 0
      } else {
        this._startTime = null
        deltaTime = timeDirection * timeRunning
      }
    }

    deltaTime *= this._updateTimeScale(time)
    const clipTime = this._updateTime(deltaTime)
    const weight = this._updateWeight(time)

    this._stepActive = weight > 0
    this._stepClipTime = clipTime
    this._stepWeight = weight
  }

  _updateWeight(time) {
    let weight = 0
    if (this._enabled) {
      weight = this._weight
      const interpolant = this._weightInterpolant
      if (interpolant !== null) {
        const interpolantValue = interpolant.evaluate(time)[0]
        weight *= interpolantValue
        if (time > interpolant.parameterPositions[1]) {
          this.stopFading()
          if (interpolantValue === 0) {
            this._enabled = false
          }
        }
      }
    }
    this._effectiveWeight = weight
    return weight
  }

  _updateTimeScale(time) {
    let timeScale = 0
    if (!this._paused) {
      timeScale = this._timeScale
      const interpolant = this._timeScaleInterpolant
      if (interpolant !== null) {
        const interpolantValue = interpolant.evaluate(time)[0]
        timeScale *= interpolantValue
        if (time > interpolant.parameterPositions[1]) {
          if (timeScale === 0) {
            this._paused = true
          } else {
            if (this._restoreTimeScale !== null) {
              timeScale = this._restoreTimeScale
            }
            this._timeScale = timeScale
          }
          this.stopWarping()
        }
      }
    }
    this._effectiveTimeScale = timeScale
    return timeScale
  }

  _updateTime(deltaTime) {
    const duration = this._clip.duration
    const loop = this.loop
    let time = this._time + deltaTime
    let loopCount = this._loopCount
    const pingPong = loop === T.LoopPingPong

    if (deltaTime === 0) {
      if (loopCount === -1) return time
      return pingPong && (loopCount & 1) === 1 ? duration - time : time
    }

    if (loop === T.LoopOnce) {
      if (loopCount === -1) {
        this._loopCount = 0
      }

      handle_stop: {
        if (time >= duration) {
          time = duration
        } else if (time < 0) {
          time = 0
        } else {
          this._time = time
          break handle_stop
        }

        if (this._clampWhenFinished) this._paused = true
        else this._enabled = false

        this._time = time
        this._mixer.dispatchEvent({
          type: 'finished',
          action: this,
          direction: deltaTime < 0 ? -1 : 1,
        })
      }
    } else {
      if (loopCount === -1) {
        if (deltaTime >= 0) {
          loopCount = 0
        }
      }

      if (duration <= 0) {
        if (this.repetitions <= 0) {
          if (this._clampWhenFinished) this._paused = true
          else this._enabled = false
          this._time = 0
          this._mixer.dispatchEvent({
            type: 'finished',
            action: this,
            direction: deltaTime > 0 ? 1 : -1,
          })
        } else {
          this._loopCount = Math.max(0, loopCount)
          this._time = 0
        }
        return 0
      }

      if (time >= duration || time < 0) {
        const loopDelta = Math.floor(time / duration)
        time -= duration * loopDelta
        loopCount += Math.abs(loopDelta)

        const pending = this.repetitions - loopCount
        if (pending <= 0) {
          if (this._clampWhenFinished) this._paused = true
          else this._enabled = false

          time = deltaTime > 0 ? duration : 0
          this._time = time
          this._mixer.dispatchEvent({
            type: 'finished',
            action: this,
            direction: deltaTime > 0 ? 1 : -1,
          })
        } else {
          this._loopCount = loopCount
          this._time = time
          this._mixer.dispatchEvent({
            type: 'loop',
            action: this,
            loopDelta,
          })
        }
      } else {
        this._loopCount = loopCount
        this._time = time
      }

      if (pingPong && (loopCount & 1) === 1) {
        return duration - time
      }
    }

    return time
  }
}

export class Wc3ClipMixer extends T.EventDispatcher {
  #rigPlan = null
  #nodes = null
  #sharedTemplate = false
  #useCount = null
  #activeChannels = []
  #activeChannelPos = null
  #origBuf = null
  #lastBuf = null
  #accuBuf = null
  #cumWeight = null
  #actionsByClip = new Map()
  #appliedConstantOwner = null
  #lastSoleAction = null
  #lastSoleClipTime = NaN
  #fallback = null
  #fallbackForwarder = null

  constructor(root, templateOrGltf = null) {
    super()
    this._root = root
    this._time = 0
    this._timeScale = 1.0
    this._actions = []
    this._nActiveActions = 0
    this._controlInterpolants = []
    this._nActiveControlInterpolants = 0

    const templateRoot = templateOrGltf?.template ?? templateOrGltf?.scene ?? templateOrGltf ?? null
    const bound = bindRigInstance(root, templateRoot)
    if (!bound) {
      this._ensureFallback()
    } else {
      this.#rigPlan = bound.rigPlan
      this.#nodes = bound.nodes
      this.#sharedTemplate = bound.sharedTemplate
      const slotCount = bound.rigPlan.slotCount
      const channelCount = bound.rigPlan.channelCount
      this.#useCount = new Uint16Array(channelCount)
      this.#activeChannelPos = new Int32Array(channelCount)
      this.#activeChannelPos.fill(-1)
      this.#origBuf = new Float64Array(slotCount * NODE_FLOAT_STRIDE)
      this.#lastBuf = new Float64Array(slotCount * NODE_FLOAT_STRIDE)
    }

    const scope = this
    this.stats = {
      actions: {
        get total() {
          return scope.#fallback ? scope.#fallback.stats.actions.total : scope._actions.length
        },
        get inUse() {
          return scope.#fallback ? scope.#fallback.stats.actions.inUse : scope._nActiveActions
        },
      },
      bindings: {
        get total() {
          return scope.#fallback ? scope.#fallback.stats.bindings.total : scope.#activeChannels.length
        },
        get inUse() {
          return scope.#fallback ? scope.#fallback.stats.bindings.inUse : scope.#activeChannels.length
        },
      },
      controlInterpolants: {
        get total() {
          return scope.#fallback
            ? scope.#fallback.stats.controlInterpolants.total
            : scope._controlInterpolants.length
        },
        get inUse() {
          return scope.#fallback
            ? scope.#fallback.stats.controlInterpolants.inUse
            : scope._nActiveControlInterpolants
        },
      },
    }
  }

  get time() {
    return this.#fallback ? this.#fallback.time : this._time
  }

  set time(v) {
    if (this.#fallback) this.#fallback.time = v
    else this._time = v
  }

  get timeScale() {
    return this.#fallback ? this.#fallback.timeScale : this._timeScale
  }

  set timeScale(v) {
    if (this.#fallback) this.#fallback.timeScale = v
    else this._timeScale = v
  }

  _ensureFallback() {
    if (this.#fallback) return this.#fallback

    const prevActions = this._actions.slice()
    const prevActiveCount = this._nActiveActions

    // Restore original rest states on all active fast channels before the native
    // AnimationMixer snapshots its own original states.
    for (let i = 0; i < this.#activeChannels.length; i++) {
      this.#restoreChannelOriginal(this.#activeChannels[i])
    }
    this.#activeChannels.length = 0
    if (this.#useCount) this.#useCount.fill(0)
    if (this.#activeChannelPos) this.#activeChannelPos.fill(-1)
    this._nActiveActions = 0
    this.#invalidateSoleCache()

    const fb = new T.AnimationMixer(this._root)
    fb.time = this._time
    fb.timeScale = this._timeScale
    this.#fallbackForwarder = e => this.dispatchEvent(e)
    fb.addEventListener('loop', this.#fallbackForwarder)
    fb.addEventListener('finished', this.#fallbackForwarder)
    this.#fallback = fb

    for (let i = 0; i < prevActions.length; i++) {
      const act = prevActions[i]
      const wasActive = i < prevActiveCount
      const nativeAct = fb.clipAction(act._clip, act._localRoot || undefined, act.blendMode)
      act._attachNative(nativeAct, wasActive)
    }

    return fb
  }

  #invalidateSoleCache() {
    this.#appliedConstantOwner = null
    this.#lastSoleAction = null
    this.#lastSoleClipTime = NaN
  }

  _isActiveAction(action) {
    const index = action._cacheIndex
    return index !== null && index < this._nActiveActions
  }

  _lendControlInterpolant() {
    const interpolants = this._controlInterpolants
    const lastActiveIndex = this._nActiveControlInterpolants++
    let interpolant = interpolants[lastActiveIndex]
    if (interpolant === undefined) {
      interpolant = new T.LinearInterpolant(
        new Float32Array(2),
        new Float32Array(2),
        1,
        _controlResultBuf,
      )
      interpolant.__cacheIndex = lastActiveIndex
      interpolants[lastActiveIndex] = interpolant
    }
    return interpolant
  }

  _takeBackControlInterpolant(interpolant) {
    const interpolants = this._controlInterpolants
    const prevIndex = interpolant.__cacheIndex
    const firstInactiveIndex = --this._nActiveControlInterpolants
    const lastActiveInterpolant = interpolants[firstInactiveIndex]
    interpolant.__cacheIndex = firstInactiveIndex
    interpolants[firstInactiveIndex] = interpolant
    lastActiveInterpolant.__cacheIndex = prevIndex
    interpolants[prevIndex] = lastActiveInterpolant
  }

  #saveChannelOriginal(ch) {
    const nodeSlot = (ch / 3) | 0
    const propCode = ch - nodeSlot * 3
    const node = this.#nodes[nodeSlot]
    const base = channelBufferOffset(nodeSlot, propCode)
    const orig = this.#origBuf
    const last = this.#lastBuf

    if (propCode === PROP_POSITION) {
      const p = node.position
      orig[base] = last[base] = p.x
      orig[base + 1] = last[base + 1] = p.y
      orig[base + 2] = last[base + 2] = p.z
    } else if (propCode === PROP_QUATERNION) {
      const q = node.quaternion
      orig[base] = last[base] = q._x
      orig[base + 1] = last[base + 1] = q._y
      orig[base + 2] = last[base + 2] = q._z
      orig[base + 3] = last[base + 3] = q._w
    } else {
      const s = node.scale
      orig[base] = last[base] = s.x
      orig[base + 1] = last[base + 1] = s.y
      orig[base + 2] = last[base + 2] = s.z
    }
  }

  #restoreChannelOriginal(ch) {
    const nodeSlot = (ch / 3) | 0
    const propCode = ch - nodeSlot * 3
    const node = this.#nodes[nodeSlot]
    const base = channelBufferOffset(nodeSlot, propCode)
    const orig = this.#origBuf
    const last = this.#lastBuf

    if (propCode === PROP_POSITION) {
      const x = orig[base], y = orig[base + 1], z = orig[base + 2]
      last[base] = x; last[base + 1] = y; last[base + 2] = z
      const p = node.position
      p.x = x; p.y = y; p.z = z
      node.matrixWorldNeedsUpdate = true
    } else if (propCode === PROP_QUATERNION) {
      const x = orig[base], y = orig[base + 1], z = orig[base + 2], w = orig[base + 3]
      last[base] = x; last[base + 1] = y; last[base + 2] = z; last[base + 3] = w
      const q = node.quaternion
      q._x = x; q._y = y; q._z = z; q._w = w
      q._onChangeCallback()
      node.matrixWorldNeedsUpdate = true
    } else {
      const x = orig[base], y = orig[base + 1], z = orig[base + 2]
      last[base] = x; last[base + 1] = y; last[base + 2] = z
      const s = node.scale
      s.x = x; s.y = y; s.z = z
      node.matrixWorldNeedsUpdate = true
    }
  }

  #restoreChannelIfChanged(ch) {
    const nodeSlot = (ch / 3) | 0
    const propCode = ch - nodeSlot * 3
    const base = channelBufferOffset(nodeSlot, propCode)
    const orig = this.#origBuf
    const last = this.#lastBuf

    if (propCode === PROP_QUATERNION) {
      const x = orig[base], y = orig[base + 1], z = orig[base + 2], w = orig[base + 3]
      if (x !== last[base] || y !== last[base + 1] || z !== last[base + 2] || w !== last[base + 3]) {
        last[base] = x; last[base + 1] = y; last[base + 2] = z; last[base + 3] = w
        const node = this.#nodes[nodeSlot]
        const q = node.quaternion
        q._x = x; q._y = y; q._z = z; q._w = w
        q._onChangeCallback()
        node.matrixWorldNeedsUpdate = true
      }
    } else {
      const x = orig[base], y = orig[base + 1], z = orig[base + 2]
      if (x !== last[base] || y !== last[base + 1] || z !== last[base + 2]) {
        last[base] = x; last[base + 1] = y; last[base + 2] = z
        const node = this.#nodes[nodeSlot]
        const target = propCode === PROP_POSITION ? node.position : node.scale
        target.x = x; target.y = y; target.z = z
        node.matrixWorldNeedsUpdate = true
      }
    }
  }

  _activateAction(action) {
    if (this._isActiveAction(action)) return

    if (action._cacheIndex === null) {
      action._cacheIndex = this._actions.length
      this._actions.push(action)
      this.#actionsByClip.set(action._clip, action)
    }

    const channels = action._plan.allChannels
    const useCount = this.#useCount
    const activeList = this.#activeChannels
    const activePos = this.#activeChannelPos

    for (let i = 0, n = channels.length; i < n; i++) {
      const ch = channels[i]
      if (useCount[ch]++ === 0) {
        activePos[ch] = activeList.length
        activeList.push(ch)
        this.#saveChannelOriginal(ch)
      }
    }

    const actions = this._actions
    const prevIndex = action._cacheIndex
    const lastActiveIndex = this._nActiveActions++
    const firstInactive = actions[lastActiveIndex]
    action._cacheIndex = lastActiveIndex
    actions[lastActiveIndex] = action
    firstInactive._cacheIndex = prevIndex
    actions[prevIndex] = firstInactive

    this.#invalidateSoleCache()
  }

  _deactivateAction(action) {
    if (!this._isActiveAction(action)) return

    const channels = action._plan.allChannels
    const useCount = this.#useCount
    const activeList = this.#activeChannels
    const activePos = this.#activeChannelPos

    for (let i = 0, n = channels.length; i < n; i++) {
      const ch = channels[i]
      if (--useCount[ch] === 0) {
        this.#restoreChannelOriginal(ch)
        const idx = activePos[ch]
        const tail = activeList.pop()
        if (idx < activeList.length) {
          activeList[idx] = tail
          activePos[tail] = idx
        }
        activePos[ch] = -1
      }
    }

    const actions = this._actions
    const prevIndex = action._cacheIndex
    const firstInactiveIndex = --this._nActiveActions
    const lastActive = actions[firstInactiveIndex]
    action._cacheIndex = firstInactiveIndex
    actions[firstInactiveIndex] = action
    lastActive._cacheIndex = prevIndex
    actions[prevIndex] = lastActive

    this.#invalidateSoleCache()
  }

  clipAction(clip, optionalRoot, blendMode) {
    if (this.#fallback) {
      return this.#fallback.clipAction(clip, optionalRoot, blendMode)
    }

    if (optionalRoot !== undefined && optionalRoot !== null && optionalRoot !== this._root) {
      return this._ensureFallback().clipAction(clip, optionalRoot, blendMode)
    }

    let clipObject = typeof clip === 'string' ? T.AnimationClip.findByName(this._root, clip) : clip
    if (!clipObject) {
      if (typeof clip === 'string') {
        for (const known of this.#actionsByClip.keys()) {
          if (known.name === clip) {
            clipObject = known
            break
          }
        }
      }
      if (!clipObject) return null
    }

    const resolvedBlend = blendMode === undefined ? (clipObject.blendMode ?? T.NormalAnimationBlendMode) : blendMode
    if (resolvedBlend !== T.NormalAnimationBlendMode) {
      return this._ensureFallback().clipAction(clipObject, optionalRoot, resolvedBlend)
    }

    const existing = this.#actionsByClip.get(clipObject)
    if (existing !== undefined && existing.blendMode === resolvedBlend) {
      return existing
    }

    let plan = getCompiledClipPlan(this.#rigPlan, clipObject)
    if (!plan.supported && plan.reason === 'uuid-target-on-shared-template' && this.#sharedTemplate && this._actions.length === 0) {
      const localPlan = getRigPlan(this._root, false)
      if (localPlan) {
        this.#rigPlan = localPlan
        this.#sharedTemplate = false
        plan = getCompiledClipPlan(localPlan, clipObject)
      }
    }

    if (!plan.supported) {
      return this._ensureFallback().clipAction(clipObject, optionalRoot, resolvedBlend)
    }

    const action = new Wc3ClipAction(this, clipObject, plan, null, resolvedBlend)
    action._cacheIndex = this._actions.length
    this._actions.push(action)
    this.#actionsByClip.set(clipObject, action)
    return action
  }

  existingAction(clip, optionalRoot) {
    if (this.#fallback) {
      return this.#fallback.existingAction(clip, optionalRoot)
    }
    if (optionalRoot !== undefined && optionalRoot !== null && optionalRoot !== this._root) {
      return null
    }
    const clipObject = typeof clip === 'string' ? T.AnimationClip.findByName(this._root, clip) : clip
    if (!clipObject) return null
    return this.#actionsByClip.get(clipObject) ?? null
  }

  stopAllAction() {
    if (this.#fallback) {
      this.#fallback.stopAllAction()
      return this
    }
    const actions = this._actions
    for (let i = this._nActiveActions - 1; i >= 0; --i) {
      actions[i].stop()
    }
    return this
  }

  #applyConstantTracksDirect(plan) {
    const count = plan.constCount
    if (count === 0) return
    const nodes = this.#nodes
    const last = this.#lastBuf
    const nodeSlots = plan.constNodeSlots
    const propCodes = plan.constPropCodes
    const bufOffsets = plan.constBufOffsets
    const vals = plan.constValues

    for (let i = 0; i < count; i++) {
      const propCode = propCodes[i]
      const base = bufOffsets[i]
      const vOff = i << 2

      if (propCode === PROP_QUATERNION) {
        const x = vals[vOff], y = vals[vOff + 1], z = vals[vOff + 2], w = vals[vOff + 3]
        if (x !== last[base] || y !== last[base + 1] || z !== last[base + 2] || w !== last[base + 3]) {
          last[base] = x; last[base + 1] = y; last[base + 2] = z; last[base + 3] = w
          const node = nodes[nodeSlots[i]]
          const q = node.quaternion
          q._x = x; q._y = y; q._z = z; q._w = w
          q._onChangeCallback()
          node.matrixWorldNeedsUpdate = true
        }
      } else {
        const x = vals[vOff], y = vals[vOff + 1], z = vals[vOff + 2]
        if (x !== last[base] || y !== last[base + 1] || z !== last[base + 2]) {
          last[base] = x; last[base + 1] = y; last[base + 2] = z
          const node = nodes[nodeSlots[i]]
          const target = propCode === PROP_POSITION ? node.position : node.scale
          target.x = x; target.y = y; target.z = z
          node.matrixWorldNeedsUpdate = true
        }
      }
    }
  }

  #applyVariableTracksDirect(plan, varVals) {
    const count = plan.varCount
    if (count === 0 || !varVals) return
    const nodes = this.#nodes
    const last = this.#lastBuf
    const nodeSlots = plan.varNodeSlots
    const propCodes = plan.varPropCodes
    const bufOffsets = plan.varBufOffsets
    const evalOffsets = plan.varEvalOffsets

    for (let i = 0; i < count; i++) {
      const propCode = propCodes[i]
      const base = bufOffsets[i]
      const src = evalOffsets[i]

      if (propCode === PROP_QUATERNION) {
        const x = varVals[src], y = varVals[src + 1], z = varVals[src + 2], w = varVals[src + 3]
        if (x !== last[base] || y !== last[base + 1] || z !== last[base + 2] || w !== last[base + 3]) {
          last[base] = x; last[base + 1] = y; last[base + 2] = z; last[base + 3] = w
          const node = nodes[nodeSlots[i]]
          const q = node.quaternion
          q._x = x; q._y = y; q._z = z; q._w = w
          q._onChangeCallback()
          node.matrixWorldNeedsUpdate = true
        }
      } else {
        const x = varVals[src], y = varVals[src + 1], z = varVals[src + 2]
        if (x !== last[base] || y !== last[base + 1] || z !== last[base + 2]) {
          last[base] = x; last[base + 1] = y; last[base + 2] = z
          const node = nodes[nodeSlots[i]]
          const target = propCode === PROP_POSITION ? node.position : node.scale
          target.x = x; target.y = y; target.z = z
          node.matrixWorldNeedsUpdate = true
        }
      }
    }
  }

  #applySoleWeightOneAction(action, clipTime, hasOtherScheduledActions) {
    if (
      this.#appliedConstantOwner === action &&
      this.#lastSoleAction === action &&
      Object.is(this.#lastSoleClipTime, clipTime)
    ) {
      return
    }

    const plan = action._plan
    if (this.#appliedConstantOwner !== action) {
      if (hasOtherScheduledActions) {
        const mask = plan.channelMask
        const activeList = this.#activeChannels
        for (let i = 0, n = activeList.length; i < n; i++) {
          const ch = activeList[i]
          if ((mask[ch >>> 5] & (1 << (ch & 31))) === 0) {
            this.#restoreChannelIfChanged(ch)
          }
        }
      }
      this.#applyConstantTracksDirect(plan)
      this.#appliedConstantOwner = action
    }

    const varVals = evaluateClipVariables(plan, clipTime, action._cachedIntervals)
    this.#applyVariableTracksDirect(plan, varVals)
    this.#lastSoleAction = action
    this.#lastSoleClipTime = clipTime
  }

  #accumulateAction(action, weight) {
    const plan = action._plan
    const accu = this.#accuBuf
    const cumWeight = this.#cumWeight

    const constCount = plan.constCount
    const constPropCodes = plan.constPropCodes
    const constChannels = plan.constChannels
    const constBufOffsets = plan.constBufOffsets
    const constVals = plan.constValues

    for (let i = 0; i < constCount; i++) {
      const ch = constChannels[i]
      const base = constBufOffsets[i]
      const vOff = i << 2
      const cw = cumWeight[ch]

      if (constPropCodes[i] === PROP_QUATERNION) {
        if (cw === 0) {
          accu[base] = constVals[vOff]
          accu[base + 1] = constVals[vOff + 1]
          accu[base + 2] = constVals[vOff + 2]
          accu[base + 3] = constVals[vOff + 3]
          cumWeight[ch] = weight
        } else {
          const nextW = cw + weight
          cumWeight[ch] = nextW
          T.Quaternion.slerpFlat(accu, base, accu, base, constVals, vOff, weight / nextW)
        }
      } else if (cw === 0) {
        accu[base] = constVals[vOff]
        accu[base + 1] = constVals[vOff + 1]
        accu[base + 2] = constVals[vOff + 2]
        cumWeight[ch] = weight
      } else {
        const nextW = cw + weight
        cumWeight[ch] = nextW
        const mix = weight / nextW
        const s = 1 - mix
        accu[base] = accu[base] * s + constVals[vOff] * mix
        accu[base + 1] = accu[base + 1] * s + constVals[vOff + 1] * mix
        accu[base + 2] = accu[base + 2] * s + constVals[vOff + 2] * mix
      }
    }

    const varCount = plan.varCount
    if (varCount === 0) return
    const varVals = evaluateClipVariables(plan, action._stepClipTime, action._cachedIntervals)
    if (!varVals) return

    const varModes = plan.varModes
    const varChannels = plan.varChannels
    const varBufOffsets = plan.varBufOffsets
    const varEvalOffsets = plan.varEvalOffsets

    for (let i = 0; i < varCount; i++) {
      const ch = varChannels[i]
      const base = varBufOffsets[i]
      const src = varEvalOffsets[i]
      const cw = cumWeight[ch]
      const mode = varModes[i]
      const isQuat = mode === MODE_LINEAR_QUAT || mode === MODE_DISCRETE_QUAT

      if (isQuat) {
        if (cw === 0) {
          accu[base] = varVals[src]
          accu[base + 1] = varVals[src + 1]
          accu[base + 2] = varVals[src + 2]
          accu[base + 3] = varVals[src + 3]
          cumWeight[ch] = weight
        } else {
          const nextW = cw + weight
          cumWeight[ch] = nextW
          T.Quaternion.slerpFlat(accu, base, accu, base, varVals, src, weight / nextW)
        }
      } else if (cw === 0) {
        accu[base] = varVals[src]
        accu[base + 1] = varVals[src + 1]
        accu[base + 2] = varVals[src + 2]
        cumWeight[ch] = weight
      } else {
        const nextW = cw + weight
        cumWeight[ch] = nextW
        const mix = weight / nextW
        const s = 1 - mix
        accu[base] = accu[base] * s + varVals[src] * mix
        accu[base + 1] = accu[base + 1] * s + varVals[src + 1] * mix
        accu[base + 2] = accu[base + 2] * s + varVals[src + 2] * mix
      }
    }
  }

  #applyBlendedChannels(steppedActions, count) {
    this.#invalidateSoleCache()
    if (!this.#accuBuf) {
      this.#accuBuf = new Float64Array(this.#rigPlan.slotCount * NODE_FLOAT_STRIDE)
      this.#cumWeight = new Float64Array(this.#rigPlan.channelCount)
    }

    const activeList = this.#activeChannels
    const nActiveChannels = activeList.length
    if (nActiveChannels === 0) return

    const cumWeight = this.#cumWeight
    for (let i = 0; i < nActiveChannels; i++) {
      cumWeight[activeList[i]] = 0
    }

    for (let i = 0; i < count; i++) {
      const act = steppedActions[i]
      if (act._stepActive) {
        this.#accumulateAction(act, act._stepWeight)
      }
    }

    const accu = this.#accuBuf
    const orig = this.#origBuf
    const last = this.#lastBuf
    const nodes = this.#nodes

    for (let i = 0; i < nActiveChannels; i++) {
      const ch = activeList[i]
      const w = cumWeight[ch]
      if (w === 0) {
        this.#restoreChannelIfChanged(ch)
        continue
      }

      const nodeSlot = (ch / 3) | 0
      const propCode = ch - nodeSlot * 3
      const base = channelBufferOffset(nodeSlot, propCode)

      if (propCode === PROP_QUATERNION) {
        if (w < 1) {
          T.Quaternion.slerpFlat(accu, base, accu, base, orig, base, 1 - w)
        }
        const x = accu[base], y = accu[base + 1], z = accu[base + 2], qw = accu[base + 3]
        if (x !== last[base] || y !== last[base + 1] || z !== last[base + 2] || qw !== last[base + 3]) {
          last[base] = x; last[base + 1] = y; last[base + 2] = z; last[base + 3] = qw
          const node = nodes[nodeSlot]
          const q = node.quaternion
          q._x = x; q._y = y; q._z = z; q._w = qw
          q._onChangeCallback()
          node.matrixWorldNeedsUpdate = true
        }
      } else {
        let x = accu[base], y = accu[base + 1], z = accu[base + 2]
        if (w < 1) {
          const t = 1 - w
          const s = 1 - t
          x = x * s + orig[base] * t
          y = y * s + orig[base + 1] * t
          z = z * s + orig[base + 2] * t
        }
        if (x !== last[base] || y !== last[base + 1] || z !== last[base + 2]) {
          last[base] = x; last[base + 1] = y; last[base + 2] = z
          const node = nodes[nodeSlot]
          const target = propCode === PROP_POSITION ? node.position : node.scale
          target.x = x; target.y = y; target.z = z
          node.matrixWorldNeedsUpdate = true
        }
      }
    }
  }

  update(deltaTime) {
    if (this.#fallback) {
      this.#fallback.update(deltaTime)
      return this
    }

    deltaTime *= this._timeScale
    const time = (this._time += deltaTime)
    const timeDirection = Math.sign(deltaTime)

    const actions = this._actions
    const nActions = this._nActiveActions
    if (nActions === 0) return this

    if (nActions === 1) {
      const sole = actions[0]
      sole._step(time, deltaTime, timeDirection)
      if (this._nActiveActions === 1 && actions[0] === sole && sole._stepWeight === 1) {
        this.#applySoleWeightOneAction(sole, sole._stepClipTime, false)
        return this
      }
      this.#applyBlendedChannels(actions, this._nActiveActions)
      return this
    }

    let effectiveCount = 0
    let soleAction = null
    for (let i = 0; i < nActions; i++) {
      const act = actions[i]
      act._step(time, deltaTime, timeDirection)
      if (act._stepActive) {
        effectiveCount++
        soleAction = act
      }
    }

    if (effectiveCount === 1 && soleAction._stepWeight === 1 && this._nActiveActions === nActions) {
      this.#applySoleWeightOneAction(soleAction, soleAction._stepClipTime, true)
      return this
    }

    this.#applyBlendedChannels(actions, this._nActiveActions)
    return this
  }

  setTime(time) {
    if (this.#fallback) {
      this.#fallback.setTime(time)
      return this
    }
    this._time = 0
    for (let i = 0; i < this._actions.length; i++) {
      this._actions[i].time = 0
    }
    return this.update(time)
  }

  getRoot() {
    return this._root
  }

  uncacheClip(clip) {
    if (this.#fallback) {
      this.#fallback.uncacheClip(clip)
      return
    }
    const action = this.#actionsByClip.get(clip)
    if (!action) return
    this._deactivateAction(action)
    const cacheIndex = action._cacheIndex
    const lastIdx = this._actions.length - 1
    const lastAction = this._actions[lastIdx]
    if (cacheIndex !== null && cacheIndex < lastIdx) {
      lastAction._cacheIndex = cacheIndex
      this._actions[cacheIndex] = lastAction
    }
    this._actions.pop()
    action._cacheIndex = null
    this.#actionsByClip.delete(clip)
  }

  uncacheRoot(root) {
    if (this.#fallback) {
      this.#fallback.uncacheRoot(root)
      return
    }
    if (root && root !== this._root) return
    this.stopAllAction()
    for (let i = 0; i < this._actions.length; i++) {
      this._actions[i]._cacheIndex = null
    }
    this._actions.length = 0
    this.#actionsByClip.clear()
    this.#activeChannels.length = 0
    if (this.#useCount) this.#useCount.fill(0)
    if (this.#activeChannelPos) this.#activeChannelPos.fill(-1)
    this.#invalidateSoleCache()
  }

  uncacheAction(clip, optionalRoot) {
    if (this.#fallback) {
      this.#fallback.uncacheAction(clip, optionalRoot)
      return
    }
    if (optionalRoot !== undefined && optionalRoot !== null && optionalRoot !== this._root) return
    const action = this.existingAction(clip)
    if (action) this.uncacheClip(action._clip)
  }
}

/**
 * Precompiles a shared `gltf` model pack's rig hierarchy and all of its AnimationClips
 * once into WeakMap caches. Optional eager warmup; lazy compilation happens automatically.
 */
export function precompileWc3RigClips(gltf) {
  const scene = gltf?.scene
  if (!scene) return null
  const rigPlan = getRigPlan(scene, true)
  if (!rigPlan) return null
  const animations = gltf.animations
  if (Array.isArray(animations)) {
    for (let i = 0; i < animations.length; i++) {
      if (animations[i]) getCompiledClipPlan(rigPlan, animations[i])
    }
  }
  return rigPlan
}

/**
 * Drop-in factory for `new THREE.AnimationMixer(rig)` in `Wc3Body` / `createPlacementHologram`.
 * Passing `gltf` (or `gltf.scene`) enables cross-instance template & track-plan sharing.
 */
export function createWc3ClipMixer(rig, gltf = null) {
  return new Wc3ClipMixer(rig, gltf)
}
