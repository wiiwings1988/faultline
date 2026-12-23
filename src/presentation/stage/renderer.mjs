// Unified WebGPU / WebGL2 Stage renderer factory & cross-backend compatibility helpers.
// Default path uses Three.js WebGPURenderer (WGSL on WebGPU; automatic WebGL2 fallback on
// file:// double-click, older GPUs, or ?backend=webgl).
import * as T from 'three'
import {WebGPURenderer, PMREMGenerator as WebGPUPMREMGenerator, RenderTarget} from 'three/webgpu'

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
  return new RenderTarget(width, height, options)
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

export function safeCompile(renderer, object, camera, targetScene) {
  if (!renderer || !object || !camera) return
  if (isWebGPURenderer(renderer)) {
    if (typeof renderer.compileAsync === 'function' && object.isObject3D) {
      return renderer.compileAsync(object, camera, targetScene).catch(() => {})
    }
    return
  }
  return renderer.compile?.(object, camera, targetScene)
}

/**
 * Create and asynchronously initialize the shared stage WebGPURenderer.
 * Automatically falls back to WebGL2 backend if WebGPU is unavailable or ?backend=webgl is set.
 */
export async function createStageRenderer(canvas, options = {}) {
  const forceWebGL = Boolean(options.forceWebGL) || isWebGLForced()
  const antialias = options.antialias ?? true
  const alpha = options.alpha ?? false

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
