// Bake the keyed, unlettered masters into an albedo/coverage texture and a
// 4-pixel lattice of elevation + brood-sac weights. No UI data here.
import {createCanvas, loadImage} from '@napi-rs/canvas'
import {mkdir, writeFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {fantasyFrames, gap} from '../../../../src/presentation/hud/relief/fantasy.mjs'

const out = new URL('../../../../assets/hud/20/', import.meta.url)
const stride = 4
const clamp = (v) => Math.min(1, Math.max(0, v))
const ease = v => { const s = clamp(v); return s * s * (3 - 2 * s) }

// Local soft lobes under the fixed chitin ridges. The plate, portrait and
// button recesses are rigid. UV coordinates refer to zerg-brood.png.
const sacs = [
  [58,466,18,36,-.32],[187,308,17,13,0],[205,300,14,12,0],[314,293,69,31,-.1],
  [746,330,23,17,-.52],[773,343,12,10,0],[862,326,80,30,.09],
  [1081,349,38,17,.19],[1122,502,11,26,-.14],[1323,498,12,27,.12],
  [1481,325,27,17,.2],[1889,303,23,21,0],[1935,325,17,16,0],
  [2014,304,69,39,0],[2117,459,15,32,.22],
  [222,666,26,12,-.3],[298,662,32,15,-.55],[651,662,57,24,-.10],
  [1369,661,33,24,0],[1829,662,29,17,-.45],[1916,666,54,23,0],
].map(([cx,cy,a,b,angle]) => [cx,cy,a,b,Math.cos(angle),Math.sin(angle)])
function sacWeight(x,y) {
  let weight = 0
  for (const [cx,cy,a,b,c,s] of sacs) {
    const u = ((x-cx)*c+(y-cy)*s)/a
    const v = ((y-cy)*c-(x-cx)*s)/b
    weight = Math.max(weight, ease(1-u*u-v*v))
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

// Cut in the green space between each crown and the menu above it.
function rowBoundary(race,x) {
  if (race==='wc_undead') {
    if (x<960 || x>1410) return 172
    if (x<1150) return 113
    if (x<=1210) return 74
    if (x<1230) return 99
    if (x<1260) return 116
    if (x<=1305) return 139
    return 165
  }
  if (race==='wc_human') {
    if (x<1130 || x>1320) return 166
    if (x<1214) return 116
    if (x<1238) return 131
    if (x<1260) return 144
    return 150
  }
  return race==='wc_orc' ? 155 : 151
}

async function bake(race) {
  const master = race === 'zerg' ? 'zerg-brood' : race
  const img = await loadImage(fileURLToPath(new URL('masters/' + master + '.png', import.meta.url)))
  const w=img.width, fantasy=fantasyFrames[race]
  if (w!==2172 || img.height!==724) throw new Error('Unexpected HUD master size: '+race)
  const h=fantasy?.height ?? img.height
  const canvas = createCanvas(w,h)
  const ctx = canvas.getContext('2d')
  if (fantasy) {
    for (let x=0;x<w;) {
      const cut=rowBoundary(race,x)
      let end=x+1
      while(end<w && cut===rowBoundary(race,end)) end++
      ctx.drawImage(img,x,0,end-x,cut,x,0,end-x,cut)
      ctx.drawImage(img,x,cut,end-x,img.height-cut,x,cut+gap,end-x,img.height-cut)
      x=end
    }
  } else ctx.drawImage(img, 0, 0)
  const pixels = ctx.getImageData(0, 0, w,h)
  const rgb = pixels.data
  const edge = new Float32Array(w*h)
  for (let p = 0; p < edge.length; p++) {
    const i = p * 4
    const r = rgb[i], g = rgb[i+1], b = rgb[i+2]
    const spill = g - Math.max(r,b)
    const cover = rgb[i+3]/255 * (1 - ease((spill - 8) / 202))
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
    const activation = race === 'zerg' ? sacWeight(x+2,y+2) * ease(d/8) : 0
    // Planar milled steps for steel, compound rolled edges for the two alien materials.
    const profile = race === 'terran'
      ? .54 * ease(d/7) + .18 * ease((d-12)/6)
      : .42 * ease(d/10) + .39 * Math.sin(Math.min(1,d/42)*Math.PI/2)
    field[k++] = Math.round(255 * clamp(profile + .20*l + .18*activation))
    field[k++] = Math.round(255 * activation)
  }
  ctx.putImageData(pixels, 0, 0)
  await writeFile(new URL(race+'.webp',out),canvas.toBuffer('image/webp',96))
  await writeFile(new URL(race+'.bin',out),field)
}
await mkdir(out,{recursive:true})
for (const race of ['terran','protoss','zerg',...Object.keys(fantasyFrames)]) await bake(race)
