// Run with node tools/art/sc2_marauder/01/icon.mjs. Coordinates in 128 px HUD space.
import {createCanvas, Path2D} from '@napi-rs/canvas'
import {mkdir, writeFile} from 'node:fs/promises'

const art = createCanvas(512, 512)
const ctx = art.getContext('2d')
ctx.scale(4, 4)
ctx.lineJoin = 'round'
const stops = (paint, colors) => {
  for (const [at, color] of colors) paint.addColorStop(at, color)
  return paint
}
const linear = (x, y, a, b, colors) => stops(ctx.createLinearGradient(x, y, a, b), colors)
const radial = (x, y, r, colors) => stops(ctx.createRadialGradient(x, y, 0, x, y, r), colors)
function path(d, fill, edge, weight = 1) {
  const shape = new Path2D(d)
  if (fill) { ctx.fillStyle = fill; ctx.fill(shape) }
  if (edge) { ctx.strokeStyle = edge; ctx.lineWidth = weight; ctx.stroke(shape) }
  return shape
}

ctx.fillStyle = radial(69, 48, 76, [[0, '#60728e'], [0.6, '#1c334c'], [1, '#040913']])
ctx.fillRect(0, 0, 128, 128)
// Rolled iron lip and the recessed blue suit under a single, continuous pauldron.
path('M32 85 L54 108 L85 118 L107 101 L113 68 Z', '#091322', '#637a96', 2)
path('M49 96 L84 110 L101 93 L101 83 Z', '#225797', '#648ec7', 1.6)
path('M19 69 Q23 26 57 17 Q98 6 114 42 Q122 67 111 89 L84 108 Q42 106 21 85 Z',
  linear(19, 72, 116, 72, [[0,'#d2c2a2'], [.16,'#423830'], [.56,'#736e6d'], [.71,'#222328'], [1,'#cbc6bb']]),
  '#070e18', 3)
const shell = path('M16 74 C14 44 29 17 58 12 C96 5 124 36 115 78 Q105 94 83 99 Q41 94 16 74 Z',
  linear(66, 10, 59, 96, [[0,'#eef9ff'], [.08,'#8ca5c5'], [.26,'#d6e5fa'], [.44,'#ffffff'],
    [.52,'#9caece'], [.56,'#3b506d'], [.88,'#101b2d'], [1,'#92aad1']]), '#c7d6ed', 1.8)
ctx.save()
ctx.clip(shell)
// A curved reflected horizon makes the mirror readable even at command-card size.
path('M12 66 Q45 35 80 46 Q115 55 122 78 L122 112 H13 Z',
  linear(72, 48, 65, 111, [[0,'#0b121e'], [.34,'#1b304e'], [.78,'#5b6a85'], [1,'#e2c6a7']]))
path('M21 57 Q29 19 68 15 Q38 23 30 49 Z', '#fff8')
path('M91 14 Q119 44 99 93 L115 85 L127 28 Z', '#0f23447f')
path('M95 16 Q119 41 107 85', null, '#e8f7ffad', 2.4)
path('M14 71 Q46 93 83 96 Q103 91 119 70', null, '#efdfcd', 1.4)
// Concentric square caustics follow the local tangent of the silver surface.
ctx.translate(65, 64)
ctx.rotate(0.24)
ctx.scale(1, .83)
for (const [side, color] of [[54, '#80dfff'], [36, '#c8f4ff'], [19, '#ffffff']]) {
  ctx.beginPath()
  ctx.roundRect(-side/2, -side/2, side, side, side*.23)
  ctx.strokeStyle = '#08264ecc'
  ctx.lineWidth = 5
  ctx.stroke()
  ctx.strokeStyle = color
  ctx.lineWidth = 2.4
  ctx.stroke()
}
ctx.restore()

// The tracer terminates inside the armor. No reflected streak.
ctx.save()
ctx.translate(65, 64)
ctx.rotate(-.64)
path('M-86 -2 L-22 -7 L-22 7 L-86 2 Z',
  linear(-84, 0, -22, 0, [[0,'#ee501000'], [1,'#ff7d00']]))
path('M-80 0 L-24 -2 L-24 2 Z', '#fff6ac')
path('M-39 -7 H-19 Q-7 -6 0 0 Q-7 6 -19 7 H-39 Z',
  linear(0,-7,0,7, [[0,'#fe9a31'], [.33,'#fffce5'], [.5,'#ffdc7f'], [.79,'#dc5c05'], [1,'#8c3201']]),
  '#5e2404', 1.6)
path('M-34 -6 V6 M-31 -6 V6', null, '#743609', 1.3)
ctx.restore()
ctx.fillStyle = radial(65, 64, 15, [[0,'#fff'], [.31,'#faffff'], [1,'#78e6ff00']])
ctx.fillRect(48, 47, 34, 34)
path('M50 64 L63 62 L65 50 L67 62 L81 64 L67 66 L65 78 L63 66 Z', '#fff')

const image = createCanvas(128, 128)
const output = image.getContext('2d')
output.imageSmoothingQuality = 'high'
output.drawImage(art, 0, 0, 128, 128)
const dir = new URL('../../../../assets/units/sc2_marauder/01/', import.meta.url)
await mkdir(dir, {recursive:true})
await writeFile(new URL('mirror-armor.png', dir), image.toBuffer('image/png'))
