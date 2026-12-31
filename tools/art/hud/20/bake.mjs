// Bake the keyed, unlettered StarCraft 3-race masters into 4-hole radar-rail
// plates (`*-radar.{webp,bin}`) while keeping original `*.{webp,bin}` intact.
import {createCanvas, loadImage} from '@napi-rs/canvas'
import {mkdir, writeFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {cleanWells, compose, mountRadarRail, plates} from './recompose.mjs'

const out = new URL('../../../../assets/hud/20/', import.meta.url)
const stride = 4
const clamp = v => Math.min(1, Math.max(0, v))
const ease = v => { const s = clamp(v); return s * s * (3 - 2 * s) }

const zdx = plates.zerg.dx
const sacs = [
  [58, 466, 18, 36, -.32], [187, 308, 17, 13, 0], [205, 300, 14, 12, 0], [314, 293, 69, 31, -.1],
  [639, 325, 27, 17, .2],
  [746 + zdx, 330, 23, 17, -.52], [773 + zdx, 343, 12, 10, 0], [862 + zdx, 326, 80, 30, .09],
  [1081 + zdx, 349, 38, 17, .19], [1122 + zdx, 502, 11, 26, -.14], [1323 + zdx, 498, 12, 27, .12],
  [1889, 303, 23, 21, 0], [1935, 325, 17, 16, 0],
  [2014, 304, 69, 39, 0], [2117, 459, 15, 32, .22],
  [222, 666, 26, 12, -.3], [298, 662, 32, 15, -.55], [651, 662, 57, 24, -.10],
  [856, 662, 65, 23, 0], [1369 + zdx, 661, 33, 24, 0], [1829, 662, 29, 17, -.45], [1916, 666, 54, 23, 0],
].map(([cx, cy, a, b, angle]) => [cx, cy, a, b, Math.cos(angle), Math.sin(angle)])

function sacWeight(x, y) {
  let weight = 0
  for (const [cx, cy, a, b, c, s] of sacs) {
    const u = ((x - cx) * c + (y - cy) * s) / a
    const v = ((y - cy) * c - (x - cx) * s) / b
    weight = Math.max(weight, ease(1 - u * u - v * v))
  }
  return weight
}

function distanceToEdge(d, w, h) {
  const diagonal = Math.SQRT2
  for (const dir of [1, -1]) {
    for (let j = 1; j < h - 1; j++) {
      const row = (dir === 1 ? j : h - j - 1) * w
      for (let i = 1; i < w - 1; i++) {
        const k = row + (dir === 1 ? i : w - i - 1)
        const above = k - dir * w
        d[k] = Math.min(d[k], d[k - dir] + 1, d[above] + 1,
          d[above - 1] + diagonal, d[above + 1] + diagonal)
      }
    }
  }
}

function heightField(race, w, h, rgb, edges) {
  const edge = edges.slice()
  distanceToEdge(edge, w, h)
  const field = new Uint8Array((w / stride) * (h / stride) * 2)
  let k = 0
  for (let y = 0; y < h; y += stride) for (let x = 0; x < w; x += stride) {
    let ridge = 0, luminance = 0
    for (let dy = 0; dy < stride; dy++) for (let dx = 0; dx < stride; dx++) {
      const p = (y + dy) * w + x + dx
      ridge += edge[p]
      luminance += (rgb[p * 4] + rgb[p * 4 + 1] + rgb[p * 4 + 2]) / 765
    }
    const d = ridge / (stride * stride)
    const l = luminance / (stride * stride)
    const activation = race === 'zerg' ? sacWeight(x + 2, y + 2) * ease(d / 8) : 0
    const profile = race === 'terran'
      ? .54 * ease(d / 7) + .18 * ease((d - 12) / 6)
      : .42 * ease(d / 10) + .39 * Math.sin(Math.min(1, d / 42) * Math.PI / 2)
    field[k++] = Math.round(255 * clamp(profile + .20 * l + .18 * activation))
    field[k++] = Math.round(255 * activation)
  }
  return field
}

async function bake(race) {
  const master = race === 'zerg' ? 'zerg-brood' : race
  const img = await loadImage(fileURLToPath(new URL('masters/' + master + '.png', import.meta.url)))
  const w = img.width, h = img.height
  if (w !== 2172 || h !== 724) throw new Error('Unexpected HUD master size: ' + race)
  const canvas = createCanvas(w, h)
  const ctx = canvas.getContext('2d')
  ctx.drawImage(img, 0, 0)
  const pixels = ctx.getImageData(0, 0, w, h)
  const rgb = pixels.data
  const edge = new Float32Array(w * h)
  for (let p = 0; p < edge.length; p++) {
    const i = p * 4
    const r = rgb[i], g = rgb[i + 1], b = rgb[i + 2]
    const spill = g - Math.max(r, b)
    const cover = rgb[i + 3] / 255 * (1 - ease((spill - 8) / 202))
    rgb[i + 1] = Math.min(g, Math.max(r, b) + 4)
    rgb[i + 3] = 255 * cover
    if (cover > .48 && Math.max(r, rgb[i + 1], b) > 15) edge[p] = 80
  }
  ctx.putImageData(pixels, 0, 0)
  const keyed = await loadImage(canvas.toBuffer('image/webp', 96))
  ctx.clearRect(0, 0, w, h)
  ctx.drawImage(keyed, 0, 0)
  const colour = ctx.getImageData(0, 0, w, h)
  compose(race, colour.data)
  const original = heightField(race, w, h, rgb, edge)
  const coordinates = cleanWells(race, colour.data.slice(), original)
  const sockets = new Uint8Array(original.length)
  const radarRail = mountRadarRail(race, colour.data, sockets)
  const variant = cleanWells(race, colour.data, original)
  coordinates.radarRail = {...radarRail, inspector: variant.inspector}
  const start = plates[race].bands[0][0]
  const leftAt = y => race === 'protoss' && y >= 328 && y < 644 ? 380 : 400
  const right = 2100
  const a = colour.data
  for (let y = start; y < h; y++) for (let x = leftAt(y); x < right; x++) {
    const i = y * w + x, p = i * 4
    const r = rgb[p] = a[p], g = rgb[p + 1] = a[p + 1], b = rgb[p + 2] = a[p + 2]
    edge[i] = a[p + 3] > 122 && Math.max(r, g, b) > 15 ? 80 : 0
  }
  const field = heightField(race, w, h, rgb, edge)
  const fw = w / stride * 2, startY = Math.floor(start / stride)
  for (let y = 0; y < h / stride; y++) {
    field.set(original.subarray(y * fw, y * fw + (y < startY ? fw : leftAt(y * stride) / stride * 2)), y * fw)
    field.set(original.subarray(y * fw + right / stride * 2, (y + 1) * fw), y * fw + right / stride * 2)
  }
  for (let k = 0; k < sockets.length; k += 2) if (sockets[k]) field[k] = sockets[k]
  ctx.putImageData(colour, 0, 0)
  await writeFile(new URL(radarRail.asset + '.webp', out), canvas.toBuffer('image/webp', 100))
  await writeFile(new URL(radarRail.asset + '.bin', out), field)
  return coordinates
}

await mkdir(out, {recursive: true})
const metadata = new URL('four-holes.json', import.meta.url)
const windows = {}
for (const race of Object.keys(plates)) windows[race] = await bake(race)
await writeFile(metadata,
  JSON.stringify(windows, null, 2).replace(/\[\s+([0-9.,\s]+?)\s+\]/g, (_, list) => '[' + list.replace(/\s+/g, ' ') + ']') + '\n')
