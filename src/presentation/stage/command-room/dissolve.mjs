import * as T from 'three'

// Keep just the already graded outgoing frame on the GPU during a room change.
// Both the capture and overlay are in display space, matching the original
// command-room dissolve without reading pixels back to a second canvas.
export class RoomDissolve {
  constructor() {
    this.camera = new T.Camera()
    this.scene = new T.Scene()
    this.uniforms = {frame: {value:null}, opacity: {value:0}}
    this.quad = new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
      uniforms:this.uniforms,
      vertexShader:'varying vec2 st;void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader:'uniform sampler2D frame;uniform float opacity;varying vec2 st;void main(){gl_FragColor=vec4(texture2D(frame,st).rgb,opacity);}',
      transparent:true, depthTest:false, depthWrite:false, toneMapped:false,
    }))
    this.quad.frustumCulled = false
    this.scene.add(this.quad)
  }

  capture(renderer,w,h,now) {
    // Rapid race changes reuse the display-sized capture. The preceding
    // composite is already on the default framebuffer when we overwrite it.
    let frame = this.uniforms.frame.value
    if (!frame || frame.image.width!==w || frame.image.height!==h) {
      this.clear()
      frame = this.uniforms.frame.value = new T.FramebufferTexture(w,h)
    }
    renderer.copyFramebufferToTexture(frame)
    this.start = now
  }

  paint(renderer,w,h,now) {
    const frame = this.uniforms.frame.value
    if (!frame) return
    const age = now-this.start
    if (age>=5 || frame.image.width!==w || frame.image.height!==h) {
      this.clear()
      return
    }
    const phase = age/.39
    if (phase>=1) return
    this.uniforms.opacity.value = 1-T.MathUtils.smoothstep(phase,0,1)
    const clear = renderer.autoClear
    try {
      renderer.autoClear = false
      renderer.render(this.scene,this.camera)
    } finally {
      renderer.autoClear = clear
    }
  }

  clear() {
    this.uniforms.frame.value?.dispose()
    this.uniforms.frame.value = null
  }

  dispose() {
    this.clear()
    this.quad.geometry.dispose()
    this.quad.material.dispose()
    this.scene.clear()
  }
}
