import * as T from 'three'
import {MeshBasicNodeMaterial} from 'three/webgpu'
import {uniform, texture, positionLocal, screenUV, vec4} from 'three/tsl'

function makeDummyTex() {
  const tex = new T.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, T.RGBAFormat)
  tex.minFilter = tex.magFilter = T.LinearFilter
  tex.needsUpdate = true
  return tex
}

// Keep just the already graded outgoing frame on the GPU during a room change.
// Both the capture and overlay are in display space, matching the original
// command-room dissolve without reading pixels back to a second canvas.
export class RoomDissolve {
  constructor() {
    this.camera = new T.Camera()
    this.scene = new T.Scene()
    this.#dummy = makeDummyTex()
    this.#captured = null
    const frameNode = texture(this.#dummy)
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
  #captured = null

  capture(renderer, w, h, now) {
    // Rapid race changes reuse the display-sized capture. The preceding
    // composite is already on the default framebuffer when we overwrite it.
    let frame = this.#captured
    if (!frame || frame.image.width !== w || frame.image.height !== h) {
      this.clear()
      frame = this.#captured = new T.FramebufferTexture(w, h)
      this.uniforms.frame.value = frame
    }
    renderer.copyFramebufferToTexture(frame)
    this.start = now
  }

  paint(renderer, w, h, now) {
    const frame = this.#captured
    if (!frame) return
    const age = now - this.start
    if (age >= 5 || frame.image.width !== w || frame.image.height !== h) {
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
    this.#captured?.dispose()
    this.#captured = null
    this.uniforms.frame.value = this.#dummy
  }

  dispose() {
    this.clear()
    this.#dummy?.dispose()
    this.quad.geometry.dispose()
    this.quad.material.dispose()
    this.scene.clear()
  }
}
