import * as T from 'three'
import {MeshBasicNodeMaterial} from 'three/webgpu'
import {uniform, positionLocal, screenUV, vec4} from 'three/tsl'
import {createRenderTarget, mutableTexture} from '../renderer.mjs'

function makeDummyTex() {
  const tex = new T.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, T.RGBAFormat)
  tex.minFilter = tex.magFilter = T.LinearFilter
  tex.needsUpdate = true
  return tex
}

// Keep just the already graded outgoing frame on the GPU during a room change.
// Uses a standard offscreen RenderTarget instead of `copyFramebufferToTexture`
// so WebGPU (BGRA8Unorm swapchain) and WebGL2 share one zero-copy crossfade path.
export class RoomDissolve {
  constructor() {
    this.camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
    this.scene = new T.Scene()
    this.#dummy = makeDummyTex()
    this.#captureTarget = null
    this.#hasCapture = false
    const frameNode = mutableTexture(this.#dummy)
    const opacityU = uniform(0)
    this.uniforms = {frame: frameNode, opacity: opacityU}
    const mat = new MeshBasicNodeMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    })
    mat.vertexNode = vec4(positionLocal.xy, 0.0, 1.0)
    mat.colorNode = frameNode.sample(screenUV).rgb
    mat.opacityNode = opacityU
    this.quad = new T.Mesh(new T.PlaneGeometry(2, 2), mat)
    this.quad.frustumCulled = false
    this.scene.add(this.quad)
  }

  #dummy = null
  #captureTarget = null
  #hasCapture = false

  prepareCapture(w, h) {
    if (!this.#captureTarget) {
      this.#captureTarget = createRenderTarget(w, h, {
        minFilter: T.LinearFilter,
        magFilter: T.LinearFilter,
        depthBuffer: false,
        stencilBuffer: false,
      })
    } else if (this.#captureTarget.width !== w || this.#captureTarget.height !== h) {
      this.#captureTarget.setSize(w, h)
    }
    this.#hasCapture = false
    this.uniforms.frame.value = this.#dummy
    return this.#captureTarget
  }

  finishCapture(renderer, now) {
    if (!this.#captureTarget) return
    this.#hasCapture = true
    this.start = now
    this.uniforms.frame.value = this.#captureTarget.texture
    this.uniforms.opacity.value = 1
    const clear = renderer.autoClear
    try {
      renderer.autoClear = false
      renderer.render(this.scene, this.camera)
    } finally {
      renderer.autoClear = clear
    }
  }

  paint(renderer, w, h, now) {
    if (!this.#hasCapture || !this.#captureTarget) return
    const age = now - this.start
    if (age >= 5 || this.#captureTarget.width !== w || this.#captureTarget.height !== h) {
      this.clear()
      return
    }
    const phase = age / 0.18
    if (phase >= 1) return
    this.uniforms.opacity.value = 1 - T.MathUtils.smoothstep(phase, 0, 1)
    const clear = renderer.autoClear
    try {
      renderer.autoClear = false
      renderer.render(this.scene, this.camera)
    } finally {
      renderer.autoClear = clear
    }
  }

  clear() {
    this.#hasCapture = false
    this.uniforms.frame.value = this.#dummy
    this.#captureTarget?.dispose()
    this.#captureTarget = null
  }

  dispose() {
    this.clear()
    this.#dummy?.dispose()
    this.quad.geometry.dispose()
    this.quad.material.dispose()
    this.scene.clear()
  }
}
