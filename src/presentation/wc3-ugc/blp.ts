import * as T from 'three'

export type DecodedUgcImage = {
  readonly url: string
  readonly revokeOnDispose: boolean
  readonly texture: T.Texture
}

function decodeTgaRgba(bytes: Uint8Array): {width: number, height: number, rgba: Uint8ClampedArray} | null {
  if (bytes.byteLength < 18) return null
  const idLen = bytes[0]
  const colorMapType = bytes[1]
  const imgType = bytes[2]
  if (colorMapType !== 0 || (imgType !== 2 && imgType !== 10)) return null
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const width = view.getUint16(12, true)
  const height = view.getUint16(14, true)
  const bpp = bytes[16]
  const desc = bytes[17]
  if (width <= 0 || height <= 0 || width > 2048 || height > 2048 || (bpp !== 24 && bpp !== 32)) return null
  const topOrigin = Boolean(desc & 0x20)
  const step = bpp >> 3
  const rgba = new Uint8ClampedArray(width * height * 4)
  let src = 18 + idLen
  let pix = 0
  const total = width * height

  const writePixel = (idx: number, b: number, g: number, r: number, a: number) => {
    const x = idx % width
    const rawY = Math.floor(idx / width)
    const y = topOrigin ? rawY : (height - 1 - rawY)
    const dst = (y * width + x) * 4
    rgba[dst] = r
    rgba[dst + 1] = g
    rgba[dst + 2] = b
    rgba[dst + 3] = a
  }

  if (imgType === 2) {
    while (pix < total && src + step <= bytes.byteLength) {
      writePixel(pix++, bytes[src], bytes[src + 1], bytes[src + 2], step === 4 ? bytes[src + 3] : 255)
      src += step
    }
  } else {
    while (pix < total && src < bytes.byteLength) {
      const hdr = bytes[src++]
      const count = (hdr & 0x7f) + 1
      if (hdr & 0x80) {
        if (src + step > bytes.byteLength) break
        const b = bytes[src], g = bytes[src + 1], r = bytes[src + 2], a = step === 4 ? bytes[src + 3] : 255
        src += step
        for (let k = 0; k < count && pix < total; k++) writePixel(pix++, b, g, r, a)
      } else {
        for (let k = 0; k < count && pix < total && src + step <= bytes.byteLength; k++) {
          writePixel(pix++, bytes[src], bytes[src + 1], bytes[src + 2], step === 4 ? bytes[src + 3] : 255)
          src += step
        }
      }
    }
  }
  return {width, height, rgba}
}

function rgbaToDataUrl(width: number, height: number, rgba: Uint8ClampedArray): string {
  if (typeof document === 'undefined') return ''
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return ''
  const imgData = ctx.createImageData(width, height)
  imgData.data.set(rgba)
  ctx.putImageData(imgData, 0, 0)
  return canvas.toDataURL('image/png')
}

/**
 * Decode Warcraft III `BLP1` (Type 0 JPEG shared-header & Type 1 256-palette) or `.tga`
 * into both a DOM-usable image URL (for HUD icons) and a Three.js `Texture` (for 3D MDX meshes).
 */
export function decodeWc3Image(bytes: Uint8Array, extHint = 'blp'): DecodedUgcImage | null {
  if (bytes.byteLength < 28) return null
  const isBlp1 =
    bytes[0] === 0x42 && bytes[1] === 0x4c &&
    bytes[2] === 0x50 && bytes[3] === 0x31

  if (!isBlp1) {
    if (extHint.toLowerCase().endsWith('tga')) {
      const tga = decodeTgaRgba(bytes)
      if (!tga) return null
      const tex = new T.DataTexture(new Uint8Array(tga.rgba.buffer), tga.width, tga.height, T.RGBAFormat)
      tex.colorSpace = T.SRGBColorSpace
      tex.flipY = true
      tex.wrapS = T.RepeatWrapping
      tex.wrapT = T.RepeatWrapping
      tex.needsUpdate = true
      return {
        url: rgbaToDataUrl(tga.width, tga.height, tga.rgba),
        revokeOnDispose: false,
        texture: tex,
      }
    }
    return null
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const content = view.getUint32(4, true) // 0 = JPEG, 1 = Paletted
  const alphaBits = view.getUint32(8, true)
  const width = view.getUint32(12, true)
  const height = view.getUint32(16, true)
  if (width <= 0 || height <= 0 || width > 2048 || height > 2048) return null
  if (bytes.byteLength < 156) return null
  const mip0Offset = view.getUint32(28, true)
  const mip0Size = view.getUint32(28 + 64, true)
  if (!mip0Offset || !mip0Size || mip0Offset + mip0Size > bytes.byteLength) return null

  if (content === 0) {
    // BLP1 Type 0: shared JPEG header at byte 156 (u32 headerSize + headerBytes) + mip0 JPEG body
    if (bytes.byteLength < 160) return null
    const headerSize = view.getUint32(156, true)
    if (headerSize > 4096 || 160 + headerSize > bytes.byteLength) return null
    const jpeg = new Uint8Array(headerSize + mip0Size)
    jpeg.set(bytes.subarray(160, 160 + headerSize), 0)
    jpeg.set(bytes.subarray(mip0Offset, mip0Offset + mip0Size), headerSize)
    const blob = new Blob([jpeg], {type: 'image/jpeg'})
    const url = typeof URL !== 'undefined' && URL.createObjectURL ? URL.createObjectURL(blob) : ''
    const tex = url ? new T.TextureLoader().load(url) : new T.Texture()
    tex.colorSpace = T.SRGBColorSpace
    tex.flipY = false
    tex.wrapS = T.RepeatWrapping
    tex.wrapT = T.RepeatWrapping
    return {url, revokeOnDispose: Boolean(url), texture: tex}
  }

  if (content === 1) {
    // BLP1 Type 1: 256-entry BGRA palette at byte 156 (1024 bytes), followed by mip0 indices + optional alpha
    if (bytes.byteLength < 156 + 1024) return null
    const total = width * height
    if (mip0Offset + total > bytes.byteLength) return null
    const paletteOffset = 156
    const rgba = new Uint8ClampedArray(total * 4)
    const alphaOffset = mip0Offset + total

    for (let i = 0; i < total; i++) {
      const idx = bytes[mip0Offset + i]
      const p = paletteOffset + idx * 4
      const b = bytes[p]
      const g = bytes[p + 1]
      const r = bytes[p + 2]
      let a = 255
      if (alphaBits === 8 && alphaOffset + i < bytes.byteLength) {
        a = bytes[alphaOffset + i]
      } else if (alphaBits === 4 && alphaOffset + (i >> 1) < bytes.byteLength) {
        const byte = bytes[alphaOffset + (i >> 1)]
        const nib = (i & 1) ? (byte >> 4) : (byte & 0x0f)
        a = nib * 17
      } else if (alphaBits === 1 && alphaOffset + (i >> 3) < bytes.byteLength) {
        const byte = bytes[alphaOffset + (i >> 3)]
        a = ((byte >> (i & 7)) & 1) ? 255 : 0
      }
      const dst = i * 4
      rgba[dst] = r
      rgba[dst + 1] = g
      rgba[dst + 2] = b
      rgba[dst + 3] = a
    }

    const tex = new T.DataTexture(new Uint8Array(rgba.buffer), width, height, T.RGBAFormat)
    tex.colorSpace = T.SRGBColorSpace
    tex.flipY = false
    tex.wrapS = T.RepeatWrapping
    tex.wrapT = T.RepeatWrapping
    tex.needsUpdate = true
    return {
      url: rgbaToDataUrl(width, height, rgba),
      revokeOnDispose: false,
      texture: tex,
    }
  }

  return null
}
