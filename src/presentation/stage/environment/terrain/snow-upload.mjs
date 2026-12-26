// SnowField and the paged relief atlas both own CPU-side RGBA8 textures.
// A pending patch belongs to a single version of one texture on one frame.
export class SnowUpload {
  #pending = null

  clear() {
    this.#pending = null
  }

  // Half-open pixel bounds, in the final texture's coordinates.
  mark(texture, left, top, right, bottom, full = false) {
    if (left >= right || top >= bottom) return
    texture.needsUpdate = true
    const {width, height} = texture.image
    this.#pending = full || (right - left) * (bottom - top) >= width * height * .5
      ? null
      : {texture, version: texture.version, left, top, right, bottom}
  }

  flush(renderer, texture) {
    const patch = this.#pending
    this.clear()
    const backend = renderer?.backend
    if (!patch || !backend?.isWebGPUBackend || renderer._isDeviceLost ||
        !renderer.initTexture || renderer.hasInitialized?.() === false) return
    const {version, left, top, right, bottom} = patch
    if (texture !== patch.texture || texture.version !== version || !texture.source.dataReady ||
        texture.flipY || texture.generateMipmaps) return
    // Three r187 does not consume DataTexture updateRanges on WebGPU. Only
    // patch the previous resident version. A missing backend, a skipped draw
    // or a texture replacement leaves the normal full upload in place.
    const state = renderer._textures?.get?.(texture)
    if (!state?.initialized || state.isDefaultTexture || state.version !== version - 1) return
    const gpu = backend.get?.(texture)?.texture, queue = backend.device?.queue
    const {width, height, data} = texture.image
    if (!queue?.writeTexture || gpu?.format !== 'rgba8unorm' || gpu.width !== width || gpu.height !== height ||
        ![left, top, right, bottom].every(Number.isInteger) || left < 0 || top < 0 || right > width || bottom > height) return
    const start = (top * width + left) * 4, end = ((bottom - 1) * width + right) * 4
    queue.writeTexture({texture: gpu, origin: {x: left, y: top}}, data.subarray(start, end),
      {bytesPerRow: width * 4}, {width: right - left, height: bottom - top})
    // Let Three synchronously acknowledge needsUpdate without a second,
    // whole-image transfer. Never modify its version or binding cache directly.
    texture.source.dataReady = false
    try { renderer.initTexture(texture) }
    finally { texture.source.dataReady = true }
  }
}
