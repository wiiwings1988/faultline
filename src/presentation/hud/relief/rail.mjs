export const clamp = v => Math.max(0, Math.min(1, v))
export const ease = v => { const t = clamp(v); return t * t * (3 - 2 * t) }
export function mix(p, q, t) {
  if (t <= 0) return p
  if (t >= 1) return q
  const a = (p >>> 24) * (1 - t), b = (q >>> 24) * t, alpha = a + b
  if (!alpha) return 0
  let result = Math.round(alpha) << 24
  for (let c = 0; c < 24; c += 8) result |= Math.round(((p >>> c & 255) * a + (q >>> c & 255) * b) / alpha) << c
  return result
}

// All positions are in unscaled texels relative to the left cap. The
// substrate advances in one direction. An ornament is a whole element,
// never a fractional repetition, and never reflected.
export function bandColumns(band, extra) {
  const {lo, hi, edge, base, ornaments} = band
  const end = hi + extra, span = end - lo
  if (span < 2 * edge) throw Error('Centre shorter than its two shoulders')
  const parts = []
  for (const {kind, step, fade, frames, over} of ornaments) {
    if (kind === 'centre') {
      const frame = frames[0]
      if (span < frame[2]) throw Error('Centre motif exceeds available width')
      parts.push({frame, at: lo + (span - frame[2]) / 2, alpha: 1, fade, over})
      continue
    }
    if (kind === 'course') {
      const count = Math.floor(span / step), fraction = span / step - count
      const anchor = Math.max(0, count - 5)
      const tail = count - anchor + ease((fraction - .01) / .75)
      const pitch = tail ? (span - anchor * step) / tail : step
      for (let i = 0; i <= count; i++) {
        const alpha = i < count ? 1 : ease((fraction - .71) / .25)
        if (!alpha) continue
        const centre = i < anchor ? (i + .5) * step : anchor * step + (i - anchor + .5) * pitch
        const frame = frames[i % frames.length], at = lo + centre - frame[2] / 2
        if (at < lo || at + frame[2] > end) throw Error('Incomplete ornament')
        parts.push({frame, at, alpha, fade, over})
      }
      continue
    }
    // Keep the previous pieces in place. Only the last three settle
    // slightly into the trailing gap. A new piece gains opacity over a
    // finite distance after both of its tips can fit inside the strip.
    for (let i = 0; i * step < span; i++) {
      const frame = frames[i % frames.length], w = frame[2]
      const centre = (i + .5) * step, remaining = (span - centre) / step
      const settle = over ? 0 : Math.min(.23 * step, (step - w) * .45, 54) * ease((2.6 - remaining) / 2.5)
      const at = lo + centre - w / 2 - settle
      const alpha = ease((end - at - w) / Math.min(36, .23 * step))
      if (alpha > 0 && at >= lo) parts.push({frame, at, alpha, fade, over})
    }
  }
  return {...band, base, parts, end}
}

// Point sampling plan for both the colour/coverage and relief channels.
// Half-texel coordinates prevent a wrap from borrowing the next sprite.
export function columnSamples(plan, x, mat) {
  const {base, lo, end, join, parts} = plan
  const offset = x - lo - .5
  const list = []
  function sample([left, top, w], u, alpha, wrap, over = false) {
    if (alpha <= 0) return
    const p = wrap ? ((u % w) + w) % w : Math.max(0, Math.min(w - 1, u))
    const a = Math.floor(p)
    list.push({l: left + a, r: left + (wrap ? (a + 1) % w : Math.min(w - 1, a + 1)), top, t: p - a, alpha, over})
  }
  const returnWeight = ease((join - (end - x)) / join)
  sample(base, offset, 1, true)
  sample(base, x - end - .5, returnWeight, true)
  if (returnWeight && mat) {
    const upper = plan.upper
    const edge = ({l, r, top, t}) => {
      function boundary(i) {
        for (let d = 0; d < plan.h; d++) {
          const row = upper ? d : plan.h - 1 - d
          if ((mat.pixels[(row + top) * mat.width + i] >>> 24) > 127) return row
        }
        return 0
      }
      return boundary(l) * (1 - t) + boundary(r) * t
    }
    const shift = edge(list[1]) - edge(list[0])
    list[0].dy = -shift * returnWeight
    list[1].dy = shift * (1 - returnWeight)
  }
  for (const {frame, at, fade, alpha, over} of parts) {
    const u = x - at
    if (u > 0 && u < frame[2]) sample(frame, u - .5, alpha * ease(Math.min(u, frame[2] - u) / fade), false, over)
  }
  return list
}

// Native fallback during baking; also used for screen columns in preview.
// A UV renderer can use the same sample offsets and alpha on the .bin.
export function paintColumn(plan, mat, x, put) {
  const samples = columnSamples(plan, x, mat)
  const {pixels, sacs, width, field} = mat
  for (let j = 0; j < plan.h; j++) {
    let color = 0, soft = 0, z = 0
    for (const {l, r, top, t, alpha, over, dy} of samples) {
      const y = j + (dy ? dy * ease(((plan.upper ? plan.h - j : j) - 8) / 28) : 0)
      const v = Math.floor(y), row = (v + top) * width
      let patch = v >= 0 && v < plan.h ? mix(pixels[row + l], pixels[row + r], t) : 0
      if (y !== v) patch = mix(patch, v >= -1 && v + 1 < plan.h ? mix(pixels[row + width + l], pixels[row + width + r], t) : 0, y - v)
      const amount = alpha * (over ? (patch >>> 24) / 255 : 1)
      color = mix(color, over ? patch | 0xff000000 : patch, amount)
      if (v < 0 || v >= plan.h) continue
      if (sacs) soft = soft * (1 - amount) + (sacs[row + l] * (1 - t) + sacs[row + r] * t) * amount
      if (field && (j & 3) === 0) {
        const line = ((top + v) >> 2) * (width >> 2)
        const a = 2 * (line + (l >> 2)), b = 2 * (line + (r >> 2))
        z += (field[a] * (1 - t) + field[b] * t - z) * amount
        soft += (field[a + 1] * (1 - t) + field[b + 1] * t - soft) * amount
      }
    }
    put(j, color, soft, z)
  }
}
