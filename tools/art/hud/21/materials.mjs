import {W, ease, mix} from './artwork.mjs'
import {bandColumns, paintColumn} from './rail.mjs'

const strip = (x, w, blend = 0) => ({x, w, blend})
const row = (y, end, limits, edge, ground, ...ornaments) =>
  ({y, h: end - y, limits, edge, ground, ornaments})
const repeat = (step, fade, ...frames) => ({kind: 'repeat', step, fade, frames})
const focal = (fade, frame) => ({kind: 'centre', step: 0, fade, frames: [frame]})

function chain(...pieces) {
  const sections = pieces.map(([l, r]) => ({x: l, w: r - l, blend: 26}))
  return {w: sections.reduce((a, v) => a + v.w - v.blend, 0), blend: 0, sections}
}

const recipes = {
  terran: [
    row(316, 388, [796, 1190], 15, strip(834, 147, 17),
      repeat(362, 9, strip(668, 105))),
    row(604, 696, [769, 1135], 15, strip(771, 45, 11),
      repeat(336, 14, strip(825, 189), strip(1030, 242))),
  ],
  protoss: [
    row(272, 356, [653, 1014], 32, {w: 608, blend: 0, sweep: 1},
      focal(38, strip(683, 340))),
    row(608, 704, [786, 1188], 34, {w: 704, blend: 0, sweep: -1},
      focal(36, strip(882, 296))),
  ],
  zerg: [
    row(244, 368, [674, 972], 10, chain([530, 683], [1116, 1345], [553, 706], [1115, 1265]),
      focal(9, {...strip(689, 258), over: true})),
    row(620, 704, [665, 1062], 17, chain([977, 1181], [1147, 1340], [564, 725]),
      focal(24, strip(702, 315))),
  ],
}

const aligned = n => Math.ceil(n / 4) * 4

export function material(race, donor) {
  const specs = recipes[race]
  const width = aligned(Math.max(...specs.map(s => {
    const base = Array.isArray(s.ground) ? s.ground[1] : s.ground
    return aligned(base.w) + s.ornaments.flatMap(o => o.frames).reduce((n, f) => n + aligned(f.w), 0)
  })))
  const height = specs.reduce((n, r) => n + r.h, 0)
  const pixels = new Uint32Array(width * height), sacs = new Uint8Array(width * height)
  let rowY = 0
  function blade(swatch, x, y) {
    const top = swatch.sweep === 1, u = x * 2 * Math.PI / swatch.w
    const pulse = .5 - .5 * Math.cos(u * 2)
    const bend = (.65 * Math.sin(u) + .35 * Math.sin(3 * u)) * 6
    const dy = bend * ease((top ? 349 - y : y - 623) / 30)
    const tx = top ? 1002 + 18 * Math.sin(u) : 869 + 9 * Math.sin(2 * u)
    const p = (Math.floor(y + dy)) * W + Math.floor(tx), v = donor.pixels
    const rowAt = i => mix(v[i], v[i + 1], tx % 1)
    const color = mix(rowAt(p), rowAt(p + W), (y + dy) % 1)
    const sheen = .79 + .17 * pulse + .28 * Math.pow(.5 + .5 * Math.cos(u * 3 + (top ? y : -y) * .026), 9)
    let result = color & 0xff000000
    for (let c = 0; c < 24; c += 8) result |= Math.min(255, Math.round((color >>> c & 255) * sheen)) << c
    return [result, 0]
  }
  const bands = specs.map((spec, index) => {
    const {y, h, edge, ground} = spec
    let cursor = 0
    const upper = index === 0, face = upper ? 354 : 632
    const limits = new Map()
    function chitin(x, j, sy) {
      if (!limits.has(x)) {
        let e = upper ? 236 : 701
        while ((donor.pixels[e * W + x] >>> 24) < 128 && Math.abs(e - face) > 2) e += upper ? 1 : -1
        limits.set(x, e)
      }
      const target = upper ? 297 - 8 * Math.sin(sy) - 2 * Math.cos(2.5 * sy) : 691 + 2 * Math.sin(sy)
      const dy = (limits.get(x) - target) * ease((y + j - face) / (target - face))
      const k = Math.floor(dy), p = (y + j + k) * W + x
      return [mix(donor.pixels[p], donor.pixels[p + W], dy - k), donor.sacs[p]]
    }
    function sample(swatch, x, j) {
      if (swatch.sweep) return blade(swatch, x, y + j)
      if (swatch.sections) {
        let i = 0, at = x
        const ring = swatch.sections
        while (at >= ring[i].w - ring[i].blend) { at -= ring[i].w - ring[i].blend; i++ }
        const part = ring[i], prev = ring[(i + ring.length - 1) % ring.length]
        const u = 4 * Math.PI * x / swatch.w
        const [color, soft] = chitin(part.x + at, j, u)
        if (at >= part.blend) return [color, soft]
        const [base, weight] = chitin(prev.x + prev.w - prev.blend + at, j, u)
        const gain = ease((at + .5) / part.blend)
        return [mix(base, color, gain), weight * (1 - gain) + soft * gain]
      }
      const {x: s, w, blend} = swatch
      const k = x % (w - blend), i = (y + j) * W + s + k
      if (k >= blend) return [donor.pixels[i], donor.sacs[i]]
      const t = ease((k + .5) / blend), p = i + w - blend
      return [mix(donor.pixels[p], donor.pixels[i], t), donor.sacs[p] * (1 - t) + donor.sacs[i] * t]
    }
    function capture(frame) {
      const w = frame.w - frame.blend
      if (cursor + w > width) throw Error('Rail atlas overflow ' + race)
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        const k = (rowY + j) * width + cursor + i
        const [color, soft] = sample(frame, i, j)
        pixels[k] = color; sacs[k] = soft
      }
      const box = [cursor, rowY, w]
      cursor += aligned(w)
      return box
    }
    const base = capture(ground)
    const ornaments = spec.ornaments.map(({kind, step, fade, frames}) => ({
      kind, step, fade, over: !!frames[0].over, frames: frames.map(capture),
    }))
    rowY += h
    return {upper, y, h, edge, join: race === 'protoss' ? 48 : edge, base, ornaments}
  })
  return {pixels, sacs, width, height, bands, race}
}

export function railCut(race) {
  return Math.min(...recipes[race].map(b => b.limits[1])) - 60
}

export function mount(die, out, mat, gain = 0) {
  const bands = mat.bands.map((band, i) => {
    const [lo, hi] = recipes[mat.race][i].limits
    return {...band, lo, hi: hi + gain}
  })
  const [lo, hi] = [Math.min(...bands.map(b => b.lo)), Math.max(...bands.map(b => b.hi))]
  die.insert = [lo, hi]
  die.rail = {asset: 'rails/' + mat.race, width: mat.width, height: mat.height, bands}
  for (const b of bands) {
    const plan = bandColumns(b, 0)
    const colors = new Uint32Array(b.h), weights = new Uint8Array(b.h)
    for (let x = b.lo - b.edge; x < b.hi + b.edge; x++) {
      const outside = x < b.lo || x >= b.hi
      const fade = outside ? ease((b.edge + Math.min(x - b.lo, b.hi - 1 - x) + .5) / b.edge) : 1
      const offset = b.y * W + x
      paintColumn(plan, mat, x + .5, (j, color, weight) => {
        if (outside) { colors[j] = color; weights[j] = weight }
        else { out.pixels[offset + j * W] = color; out.sacs[offset + j * W] = weight }
      })
      if (outside) alignShoulder(out, offset, colors, weights, fade, b.upper)
    }
  }
}

function alignShoulder(out, offset, paint, weights, t, upper) {
  const n = paint.length, old = new Uint32Array(n)
  for (let i = 0; i < n; i++) old[i] = out.pixels[offset + i * W]
  const edge = a => upper ? a.findIndex(p => p >>> 24 > 127) : a.findLastIndex(p => p >>> 24 > 127)
  const delta = edge(paint) - edge(old)
  function read(a, y) {
    if (y < 0 || y > n - 1) return 0
    const i = Math.floor(y)
    return mix(a[i], a[i + 1], y - i)
  }
  for (let i = 0; i < n; i++) {
    const d = delta * ease(((upper ? n - i : i) - 10) / 32)
    const p = offset + i * W
    out.pixels[p] = mix(read(old, i - d * t), read(paint, i + d * (1 - t)), t)
    out.sacs[p] = out.sacs[p] * (1 - t) + weights[i] * t
  }
}
