// Artwork recipes on the keyed, separated StarCraft 3-race plates. Coordinates
// are source pixels, half-open. Six-window masters stay available as source art.
const P = Symbol('portrait')
export const plates = {
  terran: {
    pitch: 0.715, dx: 315, portraitSrc: [1020, 1424], insert: [696, 1064], commandsInsert: [1820, 1928],
    bands: [
      [224, [873, -155, 57], [1052, P, 55], [1870, 0, 31]],
      [355, [500, 210, 23], [716, 0, 30], [875, -155, 39], [1060, P, 50], [2074, 0, 3, 1, 14]],
      [631, [867, P, 42], [1828, 0, 52]],
    ],
  },
  protoss: {
    pitch: 0.605, dx: 304, portraitSrc: [930, 1415], insert: [698, 1032], commandsInsert: [1816, 1906],
    bands: [
      [163, [850, 1699, 0, -1], [1002, P, 0], [1872, 0, 53]],
      [337, [516, 944, 17, 1, 21], [717, 0, 28, 1, 23], [852, 1703, 0, -1], [1004, P, 0], [1915, 0, 32, 1, 28]],
      [550, [521, 991, 16, 1, 14], [693, 0, 24, 1, 15], [906, 1811, 0, -1], [1058, P, 0], [1922, 0, 18, 1, 26]],
      [635, [901, 1801, 0, -1], [1053, P, 0], [1922, 0, 18, 1, 26]],
    ],
  },
  zerg: {
    pitch: 0.615, dx: 300, portraitSrc: [1008, 1392], insert: [644, 974], commandsInsert: [1700, 1750],
    bands: [
      [158, [548, 842, 22], [813, 2467, 0, -1], [1017, P, 25], [1715, 0, 19]],
      [347, [492, 953, 25], [764, 2480, 0, -1], [1056, P, 31], [1939, 0, 57]],
      [640, [734, 715, 23], [857, 2428, 0, -1], [1041, P, 26], [1774, 0, 45]],
    ],
  },
}

const W = 2172
const at = (x, cut) => cut[1] + x * (cut[3] ?? 1)
const base = [0, 0, 0]

// Radar posts sit on the fixed side of the first stretch cut. Rows are
// ping, terrain and team colours. Swatches are [rim, lining, inlay].
const posts = {
  terran: {x: 381, rows: [411, 469, 527], colors: [[337, 308], [356, 554], [490, 329]]},
  protoss: {x: 383, rows: [411, 475, 539], colors: [[177, 295], [298, 273], [370, 576]], widen: [380, 12, 330, 644]},
  zerg: {x: 417, rows: [424, 484, 544], colors: [[394, 325], [375, 283], [330, 308]], widen: [408, 28, 340, 642]},
}

function widenPost(data, [join, dx, top, bottom]) {
  const pixels = new Uint32Array(data.buffer, data.byteOffset, data.length / 4)
  const shifted = pixels.slice()
  splice(data, shifted, top, bottom, [[join, 2 * join - 1, 0, -1], [join + dx / 2, -dx, 0], [548, 0, 16, 1, 14]])
  for (let y = top; y < bottom; y++) {
    const t = Math.min(1, (y - top) / 10, (bottom - y) / 10)
    for (let x = join; x < 580; x++) {
      const p = y * W + x
      pixels[p] = t === 1 ? shifted[p] : mixPixel(pixels[p], shifted[p], t)
    }
  }
}

function bezel(race, u, v) {
  const a = Math.abs(u), b = Math.abs(v)
  switch (race) {
    case 'terran': return Math.max(a, b, (a + b) / 1.72)
    case 'protoss': return Math.max(a * .94 + .25 * b * b, b * .92 + .43 * a)
    case 'zerg': return Math.hypot(u, v) + .042 * Math.cos(5 * Math.atan2(u, v)) - .034
  }
}

export function mountRadarRail(race, data, relief) {
  const {x, rows, colors, widen} = posts[race]
  const pitch = plates[race].pitch
  const sample = ([sx, sy]) => {
    const rgb = [0, 0, 0]
    for (let j = sy - 2; j <= sy + 2; j++) for (let i = sx - 2; i <= sx + 2; i++) {
      for (let c = 0; c < 3; c++) rgb[c] += data[(j * W + i) * 4 + c] / 25
    }
    return rgb
  }
  const [rim, lining, inlay] = colors.map(sample)
  if (widen) widenPost(data, widen)
  const half = Math.round(14 / pitch), radius = half + 2
  const slots = {}
  const keys = ['ping', 'terrain', 'allies']
  const stud = race === 'terran' ? .74 : 0
  for (const [index, y] of rows.entries()) {
    slots[keys[index]] = [x - half, y - half, x + half, y + half]
    for (let j = -radius - 3; j < radius + 3; j++) for (let i = -radius - 3; i < radius + 3; i++) {
      const u = (i + .5) / radius, v = (j + .5) / radius
      const d = radius * (1 - bezel(race, u, v))
      if (d <= -3.5) continue
      const p = ((y + j) * W + x + i) * 4
      const light = -(u * .55 + v * .83)
      const grain = (data[p] + data[p + 1] + data[p + 2]) / 765
      const edge = .79 + light * .63 + grain * .48
      if (d >= 0 && (x + i) % 4 === 2 && (y + j) % 4 === 2) {
        const k = 2 * (Math.floor((y + j) / 4) * (W / 4) + Math.floor((x + i) / 4))
        relief[k] = d < 2 ? 128 : d < 6 ? 194 : d < 8 ? 118 : 83
      }
      const value = [0, 0, 0]
      for (let iy = 0; iy < 3; iy++) for (let ix = 0; ix < 3; ix++) {
        const sx = u + (ix - 1) / (3 * radius), sy = v + (iy - 1) / (3 * radius)
        const z = radius * (1 - bezel(race, sx, sy))
        const bolt = stud && Math.hypot(Math.abs(sx) - stud, Math.abs(sy) - stud) * radius
        const glint = 1.15 + Math.cos(12 * Math.atan2(sy, sx)) * .21
        for (let c = 0; c < 3; c++) {
          const face = lining[c] * .35 + rim[c] * (.075 + grain * .062)
          const metal = rim[c] * edge
          value[c] += stud && bolt < 2.3 ? rim[c] * (bolt < 1.6 ? 1.25 - .5 * sy : .23)
            : z < 0 ? data[p + c] * Math.min(1, .22 - .26 * z)
            : z < 1 ? metal * .24
            : z < 2.4 ? metal * glint
            : z < 4.4 ? metal * .75
            : z < 5.7 ? rim[c] * (.39 - light * .33)
            : z < 6.8 ? inlay[c] * (.51 - light * .36)
            : face * (.47 + Math.min(1, (z - 6.8) / 6) * .53 + v * .19)
        }
      }
      for (let c = 0; c < 3; c++) data[p + c] = value[c] / 9
      data[p + 3] = 255
    }
  }
  return {asset: race + '-radar', slots, iconSize: Math.round(17 / pitch)}
}

function trace(src, top, bottom, left, right) {
  const [center, , radius] = right
  const path = new Int32Array(bottom - top)
  if (!radius) return path.fill(center)
  const size = radius * 2 + 1
  const back = new Int8Array(size * path.length)
  let prev = new Float64Array(size), next = prev.slice()
  for (let row = 0; row < path.length; row++) {
    for (let k = 0; k < size; k++) {
      const x = center + k - radius
      const a = ((top + row) * W + at(x, left)) * 4, b = ((top + row) * W + at(x, right)) * 4
      const value = (Math.abs(src[a] - src[b]) + Math.abs(src[a + 1] - src[b + 1]) + Math.abs(src[a + 2] - src[b + 2])) / 3
      const alpha = Math.abs(src[a + 3] - src[b + 3])
      let dir = 0, price = prev[k]
      if (k > 0 && prev[k - 1] + 1.1 < price) { dir = -1; price = prev[k - 1] + 1.1 }
      if (k + 1 < size && prev[k + 1] + 1.1 < price) { dir = 1; price = prev[k + 1] + 1.1 }
      next[k] = price + value + 2 * alpha + .17 * ((k - radius) / radius) ** 2
      back[row * size + k] = dir
    }
    ;[prev, next] = [next, prev]
  }
  let best = prev.indexOf(Math.min(...prev))
  for (let row = path.length - 1; row >= 0; row--) {
    path[row] = center + best - radius
    best += back[row * size + best]
  }
  return path
}

function mixPixel(a, b, t) {
  const wa = (a >>> 24) * (1 - t), wb = (b >>> 24) * t, alpha = wa + wb
  let px = Math.round(alpha) << 24
  if (alpha > 0) for (let n = 0; n < 24; n += 8) px |= Math.round(((a >>> n & 255) * wa + (b >>> n & 255) * wb) / alpha) << n
  return px
}

function splice(data, out, top, bottom, cuts) {
  const src = new Uint32Array(data.buffer, data.byteOffset, data.length / 4)
  const paths = cuts.map((cut, i) => trace(data, top, bottom, cuts[i - 1] ?? base, cut))
  for (let y = top; y < bottom; y++) {
    const row = y * W
    for (let j = 0; j < cuts.length; j++) {
      const cut = cuts[j], x0 = paths[j][y - top], x1 = paths[j + 1]?.[y - top] ?? x0
      for (let x = x0; x < x1; x++) out[row + x] = src[row + at(x, cut)]
      const feather = cut[4] ?? (cut[2] ? 2 : 0)
      if (!feather) continue
      const old = cuts[j - 1] ?? base
      for (let x = x0 - feather; x < x0 + feather; x++) {
        const a = src[row + at(x, old)], b = src[row + at(x, cut)], t = (x - x0 + feather + .5) / (2 * feather)
        out[row + x] = mixPixel(a, b, t)
      }
    }
  }
}

export function compose(race, data) {
  const {bands, dx} = plates[race]
  const src = new Uint32Array(data.buffer, data.byteOffset, data.length / 4)
  const out = src.slice()
  for (let i = 0; i < bands.length; i++) {
    const [top, ...rails] = bands[i]
    const cuts = rails.map(([x, offset, ...rest]) => [x, offset === P ? -dx : offset, ...rest])
    splice(data, out, top, bands[i + 1]?.[0] ?? data.length / 4 / W, cuts)
  }
  if (race === 'protoss') {
    for (let y = 634; y < 699; y++) {
      const tip = Math.max(1813, 1980 - (y - 634) * 3.27)
      for (let x = 1770; x < 1989; x++) {
        const p = y * W + x
        const t = Math.max(0, Math.min(1, (x - tip + 7) / 14))
        out[p] = mixPixel(src[p - dx], src[p], t)
      }
    }
  }
  if (race === 'zerg') {
    for (let x = 1734; x < 1840; x++) {
      const tip = 348 + 17 * Math.max(0, 1 - Math.abs(x - 1788) / 51)
      for (let y = 347; y < tip; y++) {
        const p = y * W + x
        out[p] = mixPixel(out[p], src[p], Math.min(1, (tip - y) / 4))
      }
    }
  }
  data.set(new Uint8ClampedArray(out.buffer))
}

export function cleanWells(race, rgba, sourceField, tag = new Uint8Array(rgba.length / 4)) {
  const total = rgba.length / 4, q = new Int32Array(total)
  const {pitch, dx, portraitSrc, insert, commandsInsert} = plates[race]
  const result = {pitch, portraitShiftDx: dx, portraitSrc, insert, commandsInsert}
  for (let i = 0, p = 0; i < total; i++, p += 4) {
    if (rgba[p + 3] > 200 && Math.max(rgba[p], rgba[p + 1], rgba[p + 2]) < 16) tag[i] = 1
  }
  const wells = {radar: 215, inspector: 850, radio: 1210 + dx, commands: 1890}
  for (const [name, cx] of Object.entries(wells)) {
    let head = 0, end = 0, l = W, t = total / W, r = 0, b = 0
    const seed = Math.floor(total / W * .69) * W + cx
    function take(i) {
      if (tag[i] === 1) { tag[i] = 2; q[end++] = i }
    }
    take(seed)
    while (head < end) {
      const p = q[head++], x = p % W, y = Math.floor(p / W)
      l = Math.min(l, x); r = Math.max(r, x + 1); t = Math.min(t, y); b = Math.max(b, y + 1)
      take(p - W); take(p + W); take(p - 1); take(p + 1)
    }
    if (end < 10000 || !l || !t || r >= W || b >= total / W) throw Error(race + ' invalid ' + name)
    result[name] = [l, t, r, b]
    head = end = 0
    function exterior(p) {
      if (tag[p] < 2) { tag[p] = 3; q[end++] = p }
    }
    exterior((t - 1) * W + l - 1)
    while (head < end) {
      const p = q[head++], x = p % W, y = Math.floor(p / W)
      if (x > l - 1) exterior(p - 1)
      if (x < r) exterior(p + 1)
      if (y > t - 1) exterior(p - W)
      if (y < b) exterior(p + W)
    }
    for (let y = t; y < b; y++) for (let x = l; x < r; x++) {
      const i = y * W + x
      if (tag[i] !== 3) {
        const k = i * 4
        rgba[k] = rgba[k + 1] = rgba[k + 2] = 0
        rgba[k + 3] = 255
        tag[i] = 2
      }
    }
  }
  if (race === 'terran') {
    for (let y = 655; y < 690; y++) for (let x = 115; x < 2000; x++) {
      if (x >= dx + portraitSrc[0] && x < dx + portraitSrc[1]) continue
      const p = (y * W + x) * 4
      if (x < 401 && (x >= 280 || sourceField[2 * ((y >> 2) * (W / 4) + (x >> 2))] !== 0)) continue
      if (rgba[p + 3] !== 255) continue
      const bright = Math.max(rgba[p], rgba[p + 1], rgba[p + 2])
      if (bright >= 16) continue
      const bounce = 20 - Math.min(bright, rgba[p + 2])
      rgba[p] += Math.round(.66 * bounce)
      rgba[p + 1] += Math.round(.88 * bounce)
      rgba[p + 2] += bounce
    }
  }
  return result
}
