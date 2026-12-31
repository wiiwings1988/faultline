import {ease, mix, paintColumn} from './rail.mjs'

// Compose only the requested width (the centre for WebGL, the full
// deck for a proof sheet). Height and sac weights use the same transforms
// and blend weights as the coloured surface. Never run on the frame clock.
export function composeDeck(pixels, mat, die, fit, width, centre = false) {
  const [left, , top, bottom] = die.deck
  const {pitch, bands, extra, runs, open} = fit
  const start = centre ? runs[0][1] : left
  const step = centre ? (runs[1][0] + extra - start) / width : 1 / pitch
  const dst = new Uint32Array((bottom - top) * width)
  const middle = Math.floor((bands[0].y + bands[0].h + bands[1].y) / 2)
  dst.fill(0xff000000, (bands[0].y + bands[0].h - top) * width, (bands[1].y - top) * width)
  const field = mat.field ? new Uint8Array(width * (Math.ceil(bottom / 4) - (top >> 2)) * 2) : undefined
  for (let x = 0; x < width; x++) {
    const u = start + (x + .5) * step
    for (const band of bands) {
      const dynamic = u >= band.lo && u < band.end
      const pos = u - (u < band.lo ? 0 : extra) - .5, l = Math.floor(pos)
      const blend = !dynamic ? 1 : open ? ease((u - band.end + 15) / 15) : 0
      const from = band.upper ? top : middle, to = band.upper ? middle : bottom
      function put(y, color, soft, z) {
        const k = y * die.width + l
        const dstIndex = (y - top) * width + x
        dst[dstIndex] = blend ? mix(color, mix(pixels[k], pixels[k + 1], pos - l), blend) : color
        if (!field || (y & 3) !== 0) return
        const i = 2 * (width * ((y >> 2) - (top >> 2)) + x)
        if (blend) {
          const src = 2 * ((y >> 2) * (die.width >> 2) + (l >> 2))
          z += (mat.plateField[src] - z) * blend
          soft += (mat.plateField[src + 1] - soft) * blend
        }
        field[i] = Math.round(z)
        field[i + 1] = Math.round(soft)
      }
      if (dynamic) {
        paintColumn(band, mat, u, (j, color, soft, z) => put(band.y + j, color, soft, z))
      } else {
        for (let y = from; y < to; y++) put(y, 0, 0, 0)
      }
    }
  }
  return {pixels: dst, field, width, height: bottom - top}
}

export function deckPixels(pixels, mat, die, fit, width) {
  return composeDeck(pixels, mat, die, fit, width).pixels
}
