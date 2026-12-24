// Unified WebGPU / WebGL2 Stage renderer factory & cross-backend compatibility helpers.
// Default path uses Three.js WebGPURenderer (WGSL on WebGPU; automatic WebGL2 fallback on
// file:// double-click, older GPUs, or ?backend=webgl).
import * as T from 'three'
import {WebGPURenderer, PMREMGenerator as WebGPUPMREMGenerator, RenderTarget} from 'three/webgpu'
import {texture as tslTexture} from 'three/tsl'

export function isWebGLForced() {
  try {
    if (typeof location === 'undefined') return false
    const params = new URLSearchParams(location.search)
    const req = params.get('backend')
    return req === 'webgl' || req === 'webgl2'
  } catch {
    return false
  }
}

export function isWebGPURenderer(renderer) {
  return Boolean(renderer?.isWebGPURenderer)
}

export function isWebGPUBackend(renderer) {
  return Boolean(renderer?.backend?.isWebGPUBackend)
}

export function getBackendLabel(renderer) {
  if (!renderer) return 'Unknown'
  if (isWebGPUBackend(renderer)) return 'WebGPU'
  if (isWebGPURenderer(renderer)) return 'WebGL2 (Fallback)'
  return 'WebGL2'
}

export function supportsHalfFloat(renderer) {
  if (!renderer) return false
  if (isWebGPUBackend(renderer)) return true
  try {
    if (renderer.extensions?.has?.('EXT_color_buffer_float')) return true
    if (renderer.backend?.hasFeature?.('EXT_color_buffer_float')) return true
    const gl = renderer.backend?.gl ?? renderer.getContext?.()
    if (gl && typeof gl.getExtension === 'function') {
      return Boolean(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'))
    }
  } catch { /* ignore */ }
  return false
}

export function getMaxSamples(renderer, cap = 4) {
  if (!renderer) return 0
  if (isWebGPUBackend(renderer)) return Math.min(4, cap)
  try {
    const capMax = renderer.capabilities?.maxSamples
    if (typeof capMax === 'number') return Math.min(cap, capMax)
    const gl = renderer.backend?.gl ?? renderer.getContext?.()
    if (gl && typeof gl.getParameter === 'function' && gl.MAX_SAMPLES !== undefined) {
      return Math.min(cap, Number(gl.getParameter(gl.MAX_SAMPLES)) || 0)
    }
  } catch { /* ignore */ }
  return 0
}

/**
 * Sample count for offscreen RenderTargets whose `depthTexture` is sampled by post-processing.
 * WebGPU has no hardware depth-attachment resolve, so an MSAA RenderTarget allocates a
 * `texture_depth_multisampled_2d` which cannot bind to single-sample `texture_depth_2d` shaders.
 */
export function getSampledDepthTargetSamples(renderer, cap = 4) {
  if (!renderer || isWebGPUBackend(renderer)) return 0
  return getMaxSamples(renderer, cap)
}

export function getMaxAnisotropy(renderer, cap = 4) {
  if (!renderer) return 1
  try {
    const val = renderer.getMaxAnisotropy?.() ?? renderer.capabilities?.getMaxAnisotropy?.() ?? 1
    return Math.min(cap, Math.max(1, Number(val) || 1))
  } catch {
    return 1
  }
}

export function isSoftwareRenderer(renderer) {
  try {
    if (isWebGPUBackend(renderer)) {
      const adapter = renderer.backend?.adapter
      const info = adapter?.info
      const desc = `${info?.vendor ?? ''} ${info?.architecture ?? ''} ${info?.device ?? ''} ${info?.description ?? ''}`
      return Boolean(adapter?.isFallbackAdapter) || /swiftshader|llvmpipe|software|warp/i.test(desc)
    }
    const gl = renderer?.backend?.gl ?? renderer?.getContext?.()
    if (!gl) return false
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    const name = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER))
    return /swiftshader|llvmpipe|software/i.test(name)
  } catch {
    return false
  }
}

export function isContextLost(renderer) {
  if (!renderer) return true
  if (renderer._isDeviceLost === true) return true
  try {
    const gl = renderer.backend?.gl ?? renderer.getContext?.()
    if (gl && typeof gl.isContextLost === 'function') return gl.isContextLost()
  } catch { /* ignore */ }
  return false
}

export function createRenderTarget(width, height, options = {}) {
  const rt = new RenderTarget(width, height, options)
  if (rt.depthTexture && !rt.depthTexture.renderTarget) {
    rt.depthTexture.renderTarget = rt
  }
  return rt
}

export function attachDepthTexture(rt, width, height, type = T.UnsignedIntType) {
  const depthTex = new T.DepthTexture(width, height, type)
  depthTex.renderTarget = rt
  rt.depthTexture = depthTex
  return depthTex
}

/**
 * Creates a TSL `TextureNode` whose `.value` may be reassigned at runtime.
 * Sets `mergeable = false` so `NodeBuilder` never merges distinct uniform slots
 * that happen to share a placeholder/dummy texture UUID at first shader compile.
 */
export function mutableTexture(tex, uvNode = null) {
  const node = uvNode !== null ? tslTexture(tex, uvNode) : tslTexture(tex)
  node.mergeable = false
  return node
}

export function createPMREMGenerator(renderer) {
  return isWebGPURenderer(renderer)
    ? new WebGPUPMREMGenerator(renderer)
    : new T.PMREMGenerator(renderer)
}

export function safeInitTexture(renderer, texture) {
  if (!renderer || !texture) return
  if (isWebGPURenderer(renderer) && typeof renderer.hasInitialized === 'function' && !renderer.hasInitialized()) {
    return
  }
  try {
    renderer.initTexture?.(texture)
  } catch { /* ignore during teardown */ }
}

// Per-renderer FIFO serialization queue for `WebGPURenderer.compileAsync()`.
// In Three.js r187, `Renderer.compileAsync` stores a single `this._precompilationState`
// and mutates `_callDepth` / `_currentRenderContext` across `await` boundaries; running
// two `compileAsync()` calls concurrently corrupts `_precompilationState` to `null` and
// permanently leaks `_callDepth`! Serializing guarantees at most one active precompile.
const _compileQueues = new WeakMap()
const _compileHooks = new WeakMap()
const _activePrewarmTargets = new WeakMap()

/**
 * Returns the active render target that a top-level fullscreen compositor should present to.
 * Guards against both self-feedback (`current === selfTarget`) and Three.js r187's `compileAsync`
 * temporarily re-binding a prewarm `fieldTarget` during `_finishPreCompile()` yields.
 */
export function getOutputRenderTarget(renderer, selfTarget = null) {
  const current = renderer?.getRenderTarget?.() ?? null
  if (!current || current === selfTarget) return null
  if (_activePrewarmTargets.get(renderer) === current) return null
  return current
}

/**
 * Registers optional before/after guards run around each serialized `safeCompile`
 * job for renderers sharing a WebGL2 context with an external engine (e.g. Main Menu diorama).
 */
export function setCompileHooks(renderer, before, after) {
  if (!renderer) return
  if (!before && !after) _compileHooks.delete(renderer)
  else _compileHooks.set(renderer, {before, after})
}

/**
 * Safely pre-compiles `object` shaders against `camera` and `targetScene` (optionally
 * targeting `fieldTarget`). Serializes `WebGPURenderer.compileAsync` per renderer and
 * always restores the active RenderTarget cleanly.
 */
export function safeCompile(renderer, object, camera, targetScene = null, fieldTarget = null) {
  if (!renderer || !object || !camera) return Promise.resolve()
  if (isWebGPURenderer(renderer)) {
    if (typeof renderer.compileAsync !== 'function' || !object.isObject3D) {
      return Promise.resolve()
    }
    if (typeof renderer.hasInitialized === 'function' && !renderer.hasInitialized()) {
      return Promise.resolve()
    }
    const prevQueue = _compileQueues.get(renderer) ?? Promise.resolve()
    const job = prevQueue.then(async () => {
      if (renderer._isDeviceLost === true) return
      const hooks = _compileHooks.get(renderer)
      hooks?.before?.()
      const prevTarget = fieldTarget ? getOutputRenderTarget(renderer, fieldTarget) : null
      if (fieldTarget) _activePrewarmTargets.set(renderer, fieldTarget)
      let compilePromise
      try {
        if (fieldTarget) renderer.setRenderTarget(fieldTarget)
        // `WebGPURenderer.compileAsync` snapshots `this._renderTarget` synchronously before
        // its first scheduler yield. Restore `prevTarget` and external GL hooks immediately
        // so concurrent rAF draws while yielded never observe `fieldTarget` still bound.
        compilePromise = renderer.compileAsync(object, camera, targetScene)
      } catch {
        compilePromise = null
      } finally {
        if (fieldTarget) renderer.setRenderTarget(prevTarget)
        hooks?.after?.()
      }
      if (!compilePromise) {
        if (fieldTarget && _activePrewarmTargets.get(renderer) === fieldTarget) {
          _activePrewarmTargets.delete(renderer)
        }
        return
      }
      try {
        await compilePromise
      } catch {
        // Three.js r187 compileAsync has no try/finally around _beginPreCompile/_finishPreCompile.
        // If any item throws mid-precompile, unwind _precompilationState so _currentRenderContext
        // and _callDepth never stay permanently leaked onto the prewarm target.
        if (renderer._precompilationState && typeof renderer._finishPreCompile === 'function') {
          try { renderer._finishPreCompile() } catch { /* ignore */ }
        }
      } finally {
        if (fieldTarget) {
          if (_activePrewarmTargets.get(renderer) === fieldTarget) {
            _activePrewarmTargets.delete(renderer)
          }
          if (renderer.getRenderTarget() === fieldTarget) {
            renderer.setRenderTarget(prevTarget)
          }
        }
        hooks?.after?.()
      }
    })
    _compileQueues.set(renderer, job.catch(() => {}))
    return job
  }
  const prevTarget = fieldTarget ? renderer.getRenderTarget() : null
  try {
    if (fieldTarget) renderer.setRenderTarget(fieldTarget)
    return Promise.resolve(renderer.compile?.(object, camera, targetScene))
  } finally {
    if (fieldTarget) renderer.setRenderTarget(prevTarget)
  }
}

/**
 * Create and asynchronously initialize the shared stage WebGPURenderer.
 * Automatically falls back to WebGL2 backend if WebGPU is unavailable or ?backend=webgl is set.
 */
export async function createStageRenderer(canvas, options = {}) {
  const forceWebGL = Boolean(options.forceWebGL) || isWebGLForced()
  const antialias = options.antialias ?? true
  const alpha = options.alpha ?? false

  // WebGPURenderer already provides built-in `getFallback` -> `WebGLBackend` when `forceWebGL: false`.
  let renderer = null
  if (!forceWebGL) {
    try {
      const candidate = new WebGPURenderer({canvas, antialias, alpha, forceWebGL: false})
      await candidate.init()
      renderer = candidate
    } catch (err) {
      console.warn('[StageRenderer] WebGPU initialization failed, falling back to WebGL2:', err)
    }
  }

  if (!renderer) {
    const fallback = new WebGPURenderer({canvas, antialias, alpha, forceWebGL: true})
    await fallback.init()
    renderer = fallback
  }

  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  renderer.userData = {
    ...(renderer.userData ?? {}),
    backend: isWebGPUBackend(renderer) ? 'webgpu' : 'webgl2',
    requestedBackend: forceWebGL ? 'webgl2' : 'auto',
  }
  return renderer
}
