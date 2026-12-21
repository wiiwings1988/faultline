// Bake the keyed, unlettered masters into an albedo/coverage texture and a
// 4-pixel lattice of elevation + contractile tissue weights. No UI data here.
import {createCanvas, loadImage} from '@napi-rs/canvas'
import {mkdir, writeFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'

const out = new URL('../../../../assets/hud/20/', import.meta.url)
const stride = 4
const clamp = (v) => Math.min(1, Math.max(0, v))
const ease = v => { const s = clamp(v); return s * s * (3 - 2 * s) }

// Each muscle is anchored by two tendons. Along the long axis the envelope
// falls to zero before the lip of an instrument or an overlapping hard plate.
const fascicles = [
  [182, 293, 70, 19, -.18], [318, 288, 76, 27, .23],
  [805, 324, 144, 34, .06], [1121, 481, 128, 17, 1.53],
  [1321, 438, 106, 18, 1.57], [1435, 323, 133, 29, .02],
  [1946, 302, 128, 34, -.10], [1690, 661, 222, 29, .05],
  [2002, 655, 157, 24, -.04], [650, 660, 153, 21, -.02],
  [326, 122, 203, 10, 0], [1846, 122, 203, 10, 0],
].map(([cx, cy, a, b, angle]) => [cx, cy, a, b, Math.cos(angle), Math.sin(angle)])
function muscleAt(x, y) {
  let weight = 0
  for (const [cx, cy, a, b, c, s] of fascicles) {
    const u = ((x - cx) * c + (y - cy) * s) / a
    const v = ((y - cy) * c - (x - cx) * s) / b
    weight = Math.max(weight, ease(1 - u*u - v*v))
  }
  return weight
}

// Distance to either the exterior or an inset. Diagonals keep the shape of
// the rounded crowns instead of putting stair steps along their ridges.
function distanceToEdge(d, w, h) {
  const diagonal = Math.SQRT2
  for (const dir of [1, -1]) {
    for (let j = 1; j < h - 1; j++) {
      const row = (dir === 1 ? j : h - j - 1) * w
      for (let i = 1; i < w - 1; i++) {
        const k = row + (dir === 1 ? i : w - i - 1)
        const above = k - dir*w
        d[k] = Math.min(d[k], d[k-dir]+1, d[above]+1,
          d[above-1]+diagonal, d[above+1]+diagonal)
      }
    }
  }
}

async function bake(race) {
  const img = await loadImage(fileURLToPath(new URL('masters/' + race + '.png', import.meta.url)))
  const {width: w, height: h} = img
  const canvas = createCanvas(w,h)
  const ctx = canvas.getContext('2d')
  ctx.drawImage(img, 0, 0)
  const pixels = ctx.getImageData(0, 0, w,h)
  const rgb = pixels.data
  const edge = new Float32Array(w*h)
  for (let p = 0; p < edge.length; p++) {
    const i = p * 4
    const r = rgb[i], g = rgb[i+1], b = rgb[i+2]
    const spill = g - Math.max(r,b)
    const cover = 1 - ease((spill - 8) / 202)
    rgb[i+1] = Math.min(g, Math.max(r,b)+4)
    rgb[i+3] = 255 * cover
    if (cover > .48 && Math.max(r,rgb[i+1],b) > 15) edge[p] = 80
  }
  distanceToEdge(edge, w, h)
  const field = new Uint8Array((w/stride) * (h/stride) * 2)
  let k=0
  for (let y=0; y<h; y+=stride) for (let x=0; x<w; x+=stride) {
    let ridge=0, luminance=0
    for(let dy=0; dy<stride; dy++) for(let dx=0; dx<stride; dx++){
      const p = (y+dy)*w+x+dx
      ridge += edge[p]
      luminance += (rgb[p*4]+rgb[p*4+1]+rgb[p*4+2])/765
    }
    const d = ridge / (stride*stride)
    const l = luminance / (stride*stride)
    const activation = race === 'zerg' ? muscleAt(x+2,y+2) * ease(d/8) : 0
    // Planar milled steps for steel, compound rolled edges for the two alien materials.
    const profile = race === 'terran'
      ? .54 * ease(d/7) + .18 * ease((d-12)/6)
      : .42 * ease(d/10) + .39 * Math.sin(Math.min(1,d/42)*Math.PI/2)
    field[k++] = Math.round(255 * clamp(profile + .20*l + .10*activation))
    field[k++] = Math.round(255 * activation)
  }
  ctx.putImageData(pixels, 0, 0)
  await writeFile(new URL(race+'.webp',out),canvas.toBuffer('image/webp',96))
  await writeFile(new URL(race+'.bin',out),field)
}
await mkdir(out,{recursive:true})
for (const race of ['terran','protoss','zerg']) await bake(race)
