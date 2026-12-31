import {createCanvas, loadImage} from '@napi-rs/canvas'
import {ease} from './rail.mjs'
import {readFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'

export {clamp, ease, mix} from './rail.mjs'
export const W = 2172
export const root = new URL('../../../../assets/hud/', import.meta.url)
export const sourceDir = new URL('../20/', import.meta.url)
export const meta20 = JSON.parse(await readFile(new URL('four-holes.json', sourceDir)))
export const dark = p => (p >>> 24) > 200 && (p & 0xf0f0f0) === 0

export async function decode(url, h, dy = 0) {
  const img = await loadImage(fileURLToPath(url))
  if (img.width !== W || img.height + dy !== h) throw Error('Invalid plate ' + url)
  const ctx = createCanvas(W, h).getContext('2d')
  ctx.drawImage(img, 0, dy)
  return new Uint32Array(ctx.getImageData(0, 0, W, h).data.buffer)
}

export async function sources(race) {
  const die = meta20[race], skin = die.radarRail.asset
  const h = 724
  const v = await decode(new URL('20/' + skin + '.webp', root), h)
  const field = await readFile(new URL('20/' + skin + '.bin', root))
  const m = await decode(new URL('masters/' + (race === 'zerg' ? 'zerg-brood' : race) + '.png', sourceDir), h, 0)
  const floor = race === 'terran' ? 224 : 158
  for (let y = floor; y < h; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x
    const p = m[i], r = p & 255, g = p >>> 8 & 255, b = p >>> 16 & 255, ref = Math.max(r, b)
    const alpha = Math.round((p >>> 24) * (1 - ease((g - ref - 8) / 202)))
    m[i] = r | (Math.min(g, ref + 4) << 8) | (b << 16) | (alpha << 24)
  }
  const sacs = new Uint8Array(W * h)
  if (race === 'zerg') for (let y = 0; y < h; y++) for (let x = 0; x < W; x++) sacs[y * W + x] = field[2 * ((y >> 2) * (W / 4) + (x >> 2)) + 1]
  return {race, h, v, m, die, floor, field, sacs}
}

export function assemble(src) {
  return {pixels: src.v.slice(), sacs: src.sacs.slice(), dx: src.die.portraitShiftDx}
}
