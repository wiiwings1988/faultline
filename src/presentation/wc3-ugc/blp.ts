import * as T from 'three'

export type DecodedUgcImage = {
  readonly url: string
  readonly revokeOnDispose: boolean
  readonly texture: T.Texture
  readonly width: number
  readonly height: number
  readonly rgba: Uint8ClampedArray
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

// ============================================================================
// Pure Baseline JPEG Decoder for Warcraft III BLP1 Type 0 (4-channel raw BGRA)
// Standard browser JPEG decoders misclassify 4-channel BLP1 JPEGs as inverted
// Adobe CMYK/YCCK, swapping R<->B, inverting colors, and dropping the 8-bit
// team-color / transparency alpha channel. Decoding raw DCT blocks directly
// preserves bit-exact BGRA -> RGBA pixels in both Browser and Node.
// ============================================================================
const ZIGZAG = new Uint8Array([
  0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5,
  12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28,
  35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51,
  58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63,
])

const IDCT_COS = (() => {
  const t = new Float32Array(64)
  for (let x = 0; x < 8; x++) {
    for (let u = 0; u < 8; u++) {
      t[x * 8 + u] = (u === 0 ? Math.SQRT1_2 : 1) * Math.cos(((2 * x + 1) * u * Math.PI) / 16) * 0.5
    }
  }
  return t
})()

type HuffTable = {
  readonly minCode: Int32Array
  readonly maxCode: Int32Array
  readonly valPtr: Int32Array
  readonly symbols: Uint8Array
}

function buildHuffTable(counts: Uint8Array, symbols: Uint8Array): HuffTable {
  const minCode = new Int32Array(17)
  const maxCode = new Int32Array(17).fill(-1)
  const valPtr = new Int32Array(17)
  let code = 0
  let symIdx = 0
  for (let bits = 1; bits <= 16; bits++) {
    const cnt = counts[bits - 1]
    if (cnt > 0) {
      valPtr[bits] = symIdx
      minCode[bits] = code
      code += cnt - 1
      maxCode[bits] = code
      symIdx += cnt
      code++
    }
    code <<= 1
  }
  return {minCode, maxCode, valPtr, symbols}
}

function idct8x8(coef: Float32Array, out: Uint8Array): void {
  const tmp = new Float32Array(64)
  for (let y = 0; y < 8; y++) {
    const row = y * 8
    for (let x = 0; x < 8; x++) {
      let s = 0
      const cOff = x * 8
      for (let u = 0; u < 8; u++) s += coef[row + u] * IDCT_COS[cOff + u]
      tmp[row + x] = s
    }
  }
  for (let x = 0; x < 8; x++) {
    for (let y = 0; y < 8; y++) {
      let s = 128
      const cOff = y * 8
      for (let v = 0; v < 8; v++) s += tmp[v * 8 + x] * IDCT_COS[cOff + v]
      out[y * 8 + x] = s <= 0 ? 0 : s >= 255 ? 255 : (s + 0.5) | 0
    }
  }
}

function decodeBlpJpegRgba(jpeg: Uint8Array, hasAlpha8: boolean): {width: number, height: number, rgba: Uint8ClampedArray} | null {
  if (jpeg.byteLength < 16 || jpeg[0] !== 0xff || jpeg[1] !== 0xd8) return null
  const quantTables: (Float32Array | undefined)[] = [undefined, undefined, undefined, undefined]
  const dcTables: (HuffTable | undefined)[] = [undefined, undefined, undefined, undefined]
  const acTables: (HuffTable | undefined)[] = [undefined, undefined, undefined, undefined]
  let width = 0, height = 0
  let comps: {id: number, h: number, v: number, qt: number, dc: number, ac: number, pred: number}[] = []
  let restartInterval = 0
  let scanStart = -1

  let pos = 2
  while (pos + 2 <= jpeg.byteLength) {
    if (jpeg[pos] !== 0xff) { pos++; continue }
    while (pos < jpeg.byteLength && jpeg[pos] === 0xff) pos++
    if (pos >= jpeg.byteLength) break
    const marker = jpeg[pos++]
    if (marker === 0xd9 || marker === 0x00) break
    if (marker >= 0xd0 && marker <= 0xd7) continue
    if (pos + 2 > jpeg.byteLength) break
    const segLen = (jpeg[pos] << 8) | jpeg[pos + 1]
    if (segLen < 2 || pos + segLen > jpeg.byteLength) break
    const segEnd = pos + segLen
    let p = pos + 2

    if (marker === 0xdb) {
      // DQT
      while (p < segEnd) {
        const info = jpeg[p++]
        const prec = info >> 4
        const id = info & 0x0f
        const qt = new Float32Array(64)
        for (let i = 0; i < 64 && p < segEnd; i++) {
          qt[ZIGZAG[i]] = prec ? ((jpeg[p++] << 8) | jpeg[p++]) : jpeg[p++]
        }
        quantTables[id] = qt
      }
    } else if (marker === 0xc4) {
      // DHT
      while (p + 17 <= segEnd) {
        const info = jpeg[p++]
        const isAc = (info >> 4) & 1
        const id = info & 0x0f
        const counts = jpeg.subarray(p, p + 16)
        p += 16
        let totalSyms = 0
        for (let i = 0; i < 16; i++) totalSyms += counts[i]
        if (p + totalSyms > segEnd) break
        const syms = jpeg.slice(p, p + totalSyms)
        p += totalSyms
        const tbl = buildHuffTable(counts, syms)
        if (isAc) acTables[id] = tbl
        else dcTables[id] = tbl
      }
    } else if (marker === 0xdd && segLen >= 4) {
      // DRI
      restartInterval = (jpeg[p] << 8) | jpeg[p + 1]
    } else if (marker === 0xc0 || marker === 0xc1) {
      // SOF0 / SOF1 Baseline/Extended Sequential DCT
      p++ // precision (8)
      height = (jpeg[p] << 8) | jpeg[p + 1]; p += 2
      width = (jpeg[p] << 8) | jpeg[p + 1]; p += 2
      const nComp = jpeg[p++]
      comps = []
      for (let i = 0; i < nComp && p + 3 <= segEnd; i++) {
        const id = jpeg[p++]
        const hv = jpeg[p++]
        const qt = jpeg[p++]
        comps.push({id, h: Math.max(1, hv >> 4), v: Math.max(1, hv & 0x0f), qt, dc: 0, ac: 0, pred: 0})
      }
    } else if (marker === 0xda) {
      // SOS
      const ns = jpeg[p++]
      for (let i = 0; i < ns && p + 2 <= segEnd; i++) {
        const cid = jpeg[p++]
        const tdta = jpeg[p++]
        const c = comps.find(x => x.id === cid) ?? comps[i]
        if (c) { c.dc = tdta >> 4; c.ac = tdta & 0x0f }
      }
      scanStart = segEnd
      break
    }
    pos = segEnd
  }

  if (scanStart < 0 || width <= 0 || height <= 0 || width > 2048 || height > 2048 || comps.length < 3) {
    return null
  }

  let maxH = 1, maxV = 1
  for (const c of comps) {
    if (c.h > maxH) maxH = c.h
    if (c.v > maxV) maxV = c.v
  }
  const mcuW = maxH * 8
  const mcuH = maxV * 8
  const mcusX = Math.ceil(width / mcuW)
  const mcusY = Math.ceil(height / mcuH)

  // Bitstream reader with 0xFF00 byte-stuffing & RSTm marker handling
  let bytePos = scanStart
  let bitBuf = 0
  let bitCnt = 0

  const resetBitReaderAtMarker = () => {
    bitBuf = 0
    bitCnt = 0
    for (const c of comps) c.pred = 0
  }

  const nextBit = (): number => {
    if (bitCnt === 0) {
      if (bytePos >= jpeg.byteLength) return 0
      let b = jpeg[bytePos++]
      if (b === 0xff) {
        while (bytePos < jpeg.byteLength && jpeg[bytePos] === 0xff) bytePos++
        if (bytePos < jpeg.byteLength) {
          const m = jpeg[bytePos++]
          if (m !== 0x00) {
            if (m >= 0xd0 && m <= 0xd7) {
              for (const c of comps) c.pred = 0
              return nextBit()
            }
            return 0
          }
        }
      }
      bitBuf = b
      bitCnt = 8
    }
    bitCnt--
    return (bitBuf >> bitCnt) & 1
  }

  const readBits = (n: number): number => {
    let val = 0
    for (let i = 0; i < n; i++) val = (val << 1) | nextBit()
    return val
  }

  const decodeHuff = (tbl: HuffTable): number => {
    let code = 0
    for (let bits = 1; bits <= 16; bits++) {
      code = (code << 1) | nextBit()
      const max = tbl.maxCode[bits]
      if (max >= 0 && code <= max) {
        return tbl.symbols[tbl.valPtr[bits] + (code - tbl.minCode[bits])] ?? 0
      }
    }
    return 0
  }

  const receiveExtend = (ssss: number): number => {
    if (ssss === 0) return 0
    const v = readBits(ssss)
    return v < (1 << (ssss - 1)) ? v + (-1 << ssss) + 1 : v
  }

  const coefBuf = new Float32Array(64)
  const blockPixels = comps.map(c => new Uint8Array(c.h * c.v * 64))
  const singleBlock = new Uint8Array(64)
  const rgba = new Uint8ClampedArray(width * height * 4)
  let mcuCounter = 0

  for (let my = 0; my < mcusY; my++) {
    for (let mx = 0; mx < mcusX; mx++) {
      if (restartInterval > 0 && mcuCounter > 0 && mcuCounter % restartInterval === 0) {
        // Consume optional pending RSTm marker if aligned on byte boundary
        if (bytePos + 1 < jpeg.byteLength && jpeg[bytePos] === 0xff && jpeg[bytePos + 1] >= 0xd0 && jpeg[bytePos + 1] <= 0xd7) {
          bytePos += 2
        }
        resetBitReaderAtMarker()
      }
      mcuCounter++

      for (let ci = 0; ci < comps.length; ci++) {
        const c = comps[ci]
        const qt = quantTables[c.qt]
        const dcT = dcTables[c.dc]
        const acT = acTables[c.ac]
        if (!qt || !dcT || !acT) return null
        const cBuf = blockPixels[ci]

        for (let by = 0; by < c.v; by++) {
          for (let bx = 0; bx < c.h; bx++) {
            coefBuf.fill(0)
            const dcLen = decodeHuff(dcT) & 0x0f
            c.pred += receiveExtend(dcLen)
            coefBuf[0] = c.pred * qt[0]

            let k = 1
            while (k < 64) {
              const rs = decodeHuff(acT)
              const r = rs >> 4
              const s = rs & 0x0f
              if (s === 0) {
                if (r === 15) { k += 16; continue }
                break
              }
              k += r
              if (k >= 64) break
              coefBuf[ZIGZAG[k]] = receiveExtend(s) * qt[ZIGZAG[k]]
              k++
            }

            idct8x8(coefBuf, singleBlock)
            const dstBlockStride = c.h * 8
            for (let py = 0; py < 8; py++) {
              const dstRow = (by * 8 + py) * dstBlockStride + bx * 8
              const srcRow = py * 8
              for (let px = 0; px < 8; px++) cBuf[dstRow + px] = singleBlock[srcRow + px]
            }
          }
        }
      }

      // Assemble MCU into RGBA (BLP1 Type 0 stores raw B=c0, G=c1, R=c2, A=c3!)
      const x0 = mx * mcuW
      const y0 = my * mcuH
      const c0 = comps[0], c1 = comps[1], c2 = comps[2], c3 = comps[3]
      const b0 = blockPixels[0], b1 = blockPixels[1], b2 = blockPixels[2], b3 = blockPixels[3]

      for (let py = 0; py < mcuH; py++) {
        const iy = y0 + py
        if (iy >= height) break
        for (let px = 0; px < mcuW; px++) {
          const ix = x0 + px
          if (ix >= width) break
          const s0 = ((py * c0.v) / maxV | 0) * (c0.h * 8) + ((px * c0.h) / maxH | 0)
          const s1 = ((py * c1.v) / maxV | 0) * (c1.h * 8) + ((px * c1.h) / maxH | 0)
          const s2 = ((py * c2.v) / maxV | 0) * (c2.h * 8) + ((px * c2.h) / maxH | 0)
          const dst = (iy * width + ix) * 4
          // BLP1 Type 0 channels: 0=Blue, 1=Green, 2=Red, 3=Alpha
          rgba[dst] = b2[s2]
          rgba[dst + 1] = b1[s1]
          rgba[dst + 2] = b0[s0]
          rgba[dst + 3] = (hasAlpha8 && c3 && b3)
            ? b3[((py * c3.v) / maxV | 0) * (c3.h * 8) + ((px * c3.h) / maxH | 0)]
            : 255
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

function makeTextureFromRgba(width: number, height: number, rgba: Uint8ClampedArray, flipY = false): T.DataTexture {
  const tex = new T.DataTexture(new Uint8Array(rgba.buffer, rgba.byteOffset, rgba.byteLength), width, height, T.RGBAFormat)
  tex.colorSpace = T.SRGBColorSpace
  tex.flipY = flipY
  tex.wrapS = T.RepeatWrapping
  tex.wrapT = T.RepeatWrapping
  tex.magFilter = T.LinearFilter
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.generateMipmaps = true
  tex.needsUpdate = true
  return tex
}

/**
 * Decode Warcraft III `BLP1` (Type 0 raw 4-channel BGRA JPEG & Type 1 256-palette) or `.tga`
 * into a DOM-usable image URL (for HUD icons), a Three.js `Texture`, and raw `RGBA` bytes.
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
      return {
        url: rgbaToDataUrl(tga.width, tga.height, tga.rgba),
        revokeOnDispose: false,
        texture: makeTextureFromRgba(tga.width, tga.height, tga.rgba, false),
        width: tga.width,
        height: tga.height,
        rgba: tga.rgba,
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
    if (bytes.byteLength < 160) return null
    const headerSize = view.getUint32(156, true)
    if (headerSize > 4096 || 160 + headerSize > bytes.byteLength) return null
    const jpeg = new Uint8Array(headerSize + mip0Size)
    jpeg.set(bytes.subarray(160, 160 + headerSize), 0)
    jpeg.set(bytes.subarray(mip0Offset, mip0Offset + mip0Size), headerSize)
    const decoded = decodeBlpJpegRgba(jpeg, alphaBits === 8)
    if (decoded) {
      return {
        url: rgbaToDataUrl(decoded.width, decoded.height, decoded.rgba),
        revokeOnDispose: false,
        texture: makeTextureFromRgba(decoded.width, decoded.height, decoded.rgba, false),
        width: decoded.width,
        height: decoded.height,
        rgba: decoded.rgba,
      }
    }
    return null
  }

  if (content === 1) {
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

    return {
      url: rgbaToDataUrl(width, height, rgba),
      revokeOnDispose: false,
      texture: makeTextureFromRgba(width, height, rgba, false),
      width,
      height,
      rgba,
    }
  }

  return null
}
