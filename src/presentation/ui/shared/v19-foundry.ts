import type {ShellCursorTheme} from './cursors.ts'

let installed = false
let foundryReadyPromise: Promise<void> | null = null
let cursorsReadyPromise: Promise<void> | null = null
let desiredShellTheme: ShellCursorTheme = 'lobby'

function ensureCursorsInstalled(): Promise<void> {
  if (!cursorsReadyPromise) {
    cursorsReadyPromise = import('./cursors.ts')
      .then(mod => {
        mod.installHdCursors()
        mod.syncShellCursorTheme(desiredShellTheme)
        return mod.whenHdCursorsReady()
      })
      .catch(() => {})
  }
  return cursorsReadyPromise
}

export function syncV19CursorTheme(theme: ShellCursorTheme): void {
  desiredShellTheme = theme
  if (!cursorsReadyPromise) return
  void import('./cursors.ts')
    .then(mod => mod.syncShellCursorTheme(desiredShellTheme))
    .catch(() => {})
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')!
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  return [c, ctx]
}

/** Bake a 100% seamless periodic 256x256 dark weathered gunmetal tile from Die 5 (`ox=1024, oy=512`)
 *  using C-infinity sinusoidal 4-quadrant toroidal cross-blending (zero grid seams, zero stretch). */
function bakeGunmetalTile(plate: HTMLImageElement): string {
  const size = 256
  const half = size >> 1
  const [, sctx] = makeCanvas(size, size)
  sctx.drawImage(plate, 1024 + 128, 512 + 128, size, size, 0, 0, size, size)
  const src = sctx.getImageData(0, 0, size, size).data

  const [c, ctx] = makeCanvas(size, size)
  const outImg = ctx.createImageData(size, size)
  const dst = outImg.data

  const w = new Float32Array(size)
  for (let i = 0; i < size; i++) {
    const s = Math.sin((Math.PI * i) / size)
    w[i] = s * s
  }

  for (let y = 0; y < size; y++) {
    const wy = w[y]
    const iwy = 1 - wy
    const yShift = (y + half) & 255
    for (let x = 0; x < size; x++) {
      const wx = w[x]
      const iwx = 1 - wx
      const xShift = (x + half) & 255

      const i00 = (y * size + x) * 4
      const i10 = (y * size + xShift) * 4
      const i01 = (yShift * size + x) * 4
      const i11 = (yShift * size + xShift) * 4

      const w00 = wx * wy
      const w10 = iwx * wy
      const w01 = wx * iwy
      const w11 = iwx * iwy

      const r = src[i00] * w00 + src[i10] * w10 + src[i01] * w01 + src[i11] * w11
      const g = src[i00 + 1] * w00 + src[i10 + 1] * w10 + src[i01 + 1] * w01 + src[i11 + 1] * w11
      const b = src[i00 + 2] * w00 + src[i10 + 2] * w10 + src[i01 + 2] * w01 + src[i11 + 2] * w11

      dst[i00] = Math.min(255, Math.round(r * 0.34 + 4))
      dst[i00 + 1] = Math.min(255, Math.round(g * 0.34 + 5))
      dst[i00 + 2] = Math.min(255, Math.round(b * 0.34 + 5))
      dst[i00 + 3] = 255
    }
  }
  ctx.putImageData(outImg, 0, 0)
  return `url(${c.toDataURL('image/webp', 0.9)})`
}

/** Extract a hollow 512x512 die frame (`0`, `1`, `2`, `4`, `5`) with center-seeded cavity removal
 *  and 8px seam cross-blending across `slice` boundaries for `border-image-repeat: round`. */
function extractDie(
  plate: HTMLImageElement,
  dieId: number,
  opts: {
    slice: readonly [number, number, number, number]
    brassGlow?: boolean
    bottomHazard?: boolean
    dimOuter?: number
  },
): string {
  const ox = (dieId % 3) * 512
  const oy = Math.floor(dieId / 3) * 512
  const [c, ctx] = makeCanvas(512, 512)
  ctx.drawImage(plate, ox, oy, 512, 512, 0, 0, 512, 512)

  if (opts.brassGlow) {
    // Warm tarnished amber-brass tint over the bevelled frame while preserving scratches
    ctx.save()
    ctx.globalCompositeOperation = 'color'
    const g = ctx.createLinearGradient(0, 0, 512, 512)
    g.addColorStop(0, '#f0ba5e')
    g.addColorStop(0.5, '#c98b32')
    g.addColorStop(1, '#92601d')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 512, 512)
    ctx.globalCompositeOperation = 'screen'
    ctx.fillStyle = 'rgba(255, 196, 92, 0.16)'
    ctx.fillRect(0, 0, 512, 512)
    ctx.restore()
  }

  const frameData = ctx.getImageData(0, 0, 512, 512)
  const fd = frameData.data

  if (dieId === 5) {
    // Die 5 is a solid bolted steel plate: hollow out interior inside the 4 corner-bolted bevel rails
    for (let y = 90; y < 422; y++) {
      for (let x = 90; x < 422; x++) {
        const edgeDist = Math.min(x - 89, 422 - x, y - 89, 422 - y)
        const i = (y * 512 + x) * 4
        fd[i + 3] = edgeDist >= 3 ? 0 : Math.round((255 * (3 - edgeDist)) / 3)
      }
    }
  } else {
    // Center-seeded BFS flood-fill from (256, 256) so dark pipe/vent shadows never get pinholes
    const vis = new Uint8Array(512 * 512)
    const queue = new Int32Array(512 * 512)
    let head = 0
    let tail = 0
    const start = 256 * 512 + 256
    vis[start] = 1
    queue[tail++] = start

    while (head < tail) {
      const idx = queue[head++]
      const p = idx * 4
      fd[p + 3] = 0
      const x = idx & 511
      const y = idx >> 9

      if (x > 0) {
        const n = idx - 1
        if (!vis[n] && fd[n * 4] + fd[n * 4 + 1] + fd[n * 4 + 2] <= 18) {
          vis[n] = 1
          queue[tail++] = n
        }
      }
      if (x < 511) {
        const n = idx + 1
        if (!vis[n] && fd[n * 4] + fd[n * 4 + 1] + fd[n * 4 + 2] <= 18) {
          vis[n] = 1
          queue[tail++] = n
        }
      }
      if (y > 0) {
        const n = idx - 512
        if (!vis[n] && fd[n * 4] + fd[n * 4 + 1] + fd[n * 4 + 2] <= 18) {
          vis[n] = 1
          queue[tail++] = n
        }
      }
      if (y < 511) {
        const n = idx + 512
        if (!vis[n] && fd[n * 4] + fd[n * 4 + 1] + fd[n * 4 + 2] <= 18) {
          vis[n] = 1
          queue[tail++] = n
        }
      }
    }
  }

  const dim = opts.dimOuter ?? 1
  if (dim < 1) {
    for (let i = 0; i < fd.length; i += 4) {
      if (fd[i + 3] > 0) {
        fd[i] = Math.round(fd[i] * dim)
        fd[i + 1] = Math.round(fd[i + 1] * dim)
        fd[i + 2] = Math.round(fd[i + 2] * dim)
      }
    }
  }

  // Cross-blend 8px at the 4 repeated strip ends so `border-image-repeat: round` joins invisibly
  const [st, sr, sb, sl] = opts.slice
  const blend = 8
  const xL = sl
  const xR = 512 - sr - 1
  for (let band = 0; band < 2; band++) {
    const y0 = band === 0 ? 0 : 512 - sb
    const y1 = band === 0 ? st : 512
    for (let y = y0; y < y1; y++) {
      for (let k = 0; k < blend; k++) {
        const t = 0.5 * (1 - k / blend)
        const iL = (y * 512 + (xL + k)) * 4
        const iR = (y * 512 + (xR - k)) * 4
        for (let ch = 0; ch < 4; ch++) {
          const vL = fd[iL + ch]
          const vR = fd[iR + ch]
          fd[iL + ch] = Math.round(vL * (1 - t) + vR * t)
          fd[iR + ch] = Math.round(vR * (1 - t) + vL * t)
        }
      }
    }
  }

  const yT = st
  const yB = 512 - sb - 1
  for (let band = 0; band < 2; band++) {
    const x0 = band === 0 ? 0 : 512 - sr
    const x1 = band === 0 ? sl : 512
    for (let x = x0; x < x1; x++) {
      for (let k = 0; k < blend; k++) {
        const t = 0.5 * (1 - k / blend)
        const iT = ((yT + k) * 512 + x) * 4
        const iB = ((yB - k) * 512 + x) * 4
        for (let ch = 0; ch < 4; ch++) {
          const vT = fd[iT + ch]
          const vB = fd[iB + ch]
          fd[iT + ch] = Math.round(vT * (1 - t) + vB * t)
          fd[iB + ch] = Math.round(vB * (1 - t) + vT * t)
        }
      }
    }
  }

  ctx.putImageData(frameData, 0, 0)

  if (opts.bottomHazard) {
    // Phase-periodic caution stripe (sl=128..384 -> width=256px = 8 * 32px exact periods!)
    drawCautionStrip(ctx, plate, sl, 434, 512 - sl - sr, 18, 32, false)
  }

  return `url(${c.toDataURL('image/webp', 0.92)})`
}

function drawCautionStrip(
  ctx: CanvasRenderingContext2D,
  plate: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
  fixedStep?: number,
  borderLeftRight = true,
): void {
  ctx.save()
  ctx.beginPath()
  ctx.rect(x, y, w, h)
  ctx.clip()
  ctx.fillStyle = '#14140f'
  ctx.fillRect(x, y, w, h)
  ctx.fillStyle = '#b99342'
  const step = fixedStep ?? Math.max(14, Math.round(h * 1.35))
  for (let j = x - step * 2; j < x + w + step * 2; j += step) {
    ctx.beginPath()
    ctx.moveTo(j, y + h)
    ctx.lineTo(j + h * 0.9, y)
    ctx.lineTo(j + h * 0.9 + step * 0.46, y)
    ctx.lineTo(j + step * 0.46, y + h)
    ctx.closePath()
    ctx.fill()
  }
  // Overlay real metal wear & grime from Die 5
  ctx.globalAlpha = 0.28
  ctx.drawImage(plate, 1152, 640, 256, 48, x, y, w, h)
  ctx.globalAlpha = 1
  ctx.strokeStyle = '#050605'
  ctx.lineWidth = 2
  if (borderLeftRight) {
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1)
  } else {
    ctx.beginPath()
    ctx.moveTo(x, y + 0.5)
    ctx.lineTo(x + w, y + 0.5)
    ctx.moveTo(x, y + h - 0.5)
    ctx.lineTo(x + w, y + h - 0.5)
    ctx.stroke()
  }
  ctx.strokeStyle = 'rgba(226, 204, 148, 0.28)'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(x, y + 1.5)
  ctx.lineTo(x + w, y + 1.5)
  ctx.stroke()
  ctx.restore()
}

/** Press-mould a 9-sliced mechanical key from Die 3 (`0, 512, 512, 512`), matching V19 `housing.mjs`. */
function bakeMechanicalKey(
  plate: HTMLImageElement,
  variant: 'iron' | 'iron-hi' | 'iron-down' | 'amber' | 'amber-hi' | 'amber-down',
  squareRim = false,
): string {
  // The lobby paints the centre separately. Keep its die at a uniform 1:2
  // scale so the relief is never squeezed into the legacy 260×96 key.
  const cw = squareRim ? 256 : 260, ch = squareRim ? 256 : 96
  const [c, ctx] = makeCanvas(cw, ch)
  const xx = squareRim ? [0, 512] : [0, 89, 422, 512]
  const yy = squareRim ? [0, 512] : [0, 82, 421, 512]
  const bx = 28, by = 24
  const dx = squareRim ? [0, cw] : [0, bx, cw - bx, cw]
  const dy = squareRim ? [0, ch] : [0, by, ch - by, ch]

  ctx.fillStyle = '#060707'
  ctx.fillRect(0, 0, cw, ch)
  for (let i = 0; i < xx.length - 1; i++) {
    for (let j = 0; j < yy.length - 1; j++) {
      ctx.drawImage(
        plate,
        xx[i], 512 + yy[j], xx[i + 1] - xx[i], yy[j + 1] - yy[j],
        dx[i], dy[j], dx[i + 1] - dx[i], dy[j + 1] - dy[j],
      )
    }
  }

  if (variant.startsWith('amber')) {
    ctx.save()
    ctx.globalCompositeOperation = 'color'
    const cg = ctx.createLinearGradient(0, 0, 0, ch)
    cg.addColorStop(0, '#f3be65')
    cg.addColorStop(0.48, '#cc8930')
    cg.addColorStop(1, '#8c5517')
    ctx.fillStyle = cg
    ctx.fillRect(4, 4, cw - 8, ch - 8)

    ctx.globalCompositeOperation = 'overlay'
    const og = ctx.createLinearGradient(0, 8, 0, ch - 8)
    og.addColorStop(0, variant === 'amber-hi' ? '#ffd98f' : '#e6a84c')
    og.addColorStop(0.55, variant === 'amber-down' ? '#7a4914' : '#b27322')
    og.addColorStop(1, '#58330d')
    ctx.fillStyle = og
    ctx.fillRect(6, 6, cw - 12, ch - 12)

    if (variant !== 'amber-down' && !squareRim) {
      ctx.globalCompositeOperation = 'screen'
      const rg = ctx.createRadialGradient(cw * 0.5, ch * 0.45, 6, cw * 0.5, ch * 0.5, cw * 0.52)
      rg.addColorStop(0, variant === 'amber-hi' ? 'rgba(255, 214, 126, 0.38)' : 'rgba(255, 190, 86, 0.22)')
      rg.addColorStop(1, 'rgba(255, 168, 52, 0)')
      ctx.fillStyle = rg
      ctx.fillRect(8, 8, cw - 16, ch - 16)
    }
    ctx.restore()

    // Inner bevel brass rim highlight
    ctx.strokeStyle = variant === 'amber-hi' ? 'rgba(255, 238, 184, 0.72)' : 'rgba(245, 206, 130, 0.48)'
    ctx.lineWidth = 1.5
    ctx.strokeRect(10.5, 10.5, cw - 21, ch - 21)
  } else if (variant === 'iron-hi') {
    ctx.save()
    ctx.globalCompositeOperation = 'screen'
    ctx.fillStyle = 'rgba(218, 196, 148, 0.14)'
    ctx.fillRect(6, 6, cw - 12, ch - 12)
    ctx.restore()
    ctx.strokeStyle = 'rgba(222, 188, 122, 0.42)'
    ctx.lineWidth = 1.25
    ctx.strokeRect(10.5, 10.5, cw - 21, ch - 21)
  } else if (variant === 'iron-down') {
    ctx.fillStyle = 'rgba(3, 5, 5, 0.34)'
    ctx.fillRect(6, 6, cw - 12, ch - 12)
  }

  return `url(${c.toDataURL('image/webp', 0.92)})`
}

/** Bake the seamless V19 top cast-iron & ribbed-hydraulic-conduit navigation bar tile. */
function bakeTopRail(plate: HTMLImageElement, uniform = false): string {
  const w = 512, h = 64
  const [c, ctx] = makeCanvas(w, h)
  ctx.fillStyle = '#0b0d0d'
  ctx.fillRect(0, 0, w, h)

  // Weathered dark iron body from Die 5
  ctx.drawImage(plate, 1024 + 66, 512 + 66, 380, uniform ? 380 * (h - 8) / w : 120, 0, 2, w, h - 8)
  ctx.fillStyle = 'rgba(8, 10, 10, 0.56)'
  ctx.fillRect(0, 0, w, h)

  // Upper & lower heavy riveted trim strips from plate atlas
  const repeats = uniform ? 5 : 1
  const run = w / repeats
  for (let i = 0; i < repeats; i++) {
    ctx.drawImage(plate, 1026, 948, 504, uniform ? 504 * 15 / run : 74, i * run, h - 15, run, 15)
  }

  // Ribbed hydraulic conduit running across upper-mid rail
  const pipeY = 18, pipeD = 9
  const pg = ctx.createLinearGradient(0, pipeY, 0, pipeY + pipeD)
  pg.addColorStop(0, '#080a0a')
  pg.addColorStop(0.22, '#4f504a')
  pg.addColorStop(0.36, '#9c9682')
  pg.addColorStop(0.55, '#59584e')
  pg.addColorStop(0.88, '#171918')
  pg.addColorStop(1, '#070909')
  ctx.fillStyle = pg
  ctx.fillRect(0, pipeY, w, pipeD)
  for (let k = 0; k < w; k += 5) {
    ctx.fillStyle = 'rgba(9, 11, 12, 0.72)'
    ctx.fillRect(k, pipeY, 1.8, pipeD)
    ctx.fillStyle = 'rgba(214, 206, 178, 0.25)'
    ctx.fillRect(k + 1.8, pipeY + 1, 0.9, pipeD - 2)
  }
  // Periodic bolted pipe clamp brackets
  const clampWidth = uniform ? 216 * 15 / 66 : 64
  for (const cx of [128, 384]) {
    ctx.drawImage(plate, 147, 3, 216, 66, cx - clampWidth / 2, pipeY - 3, clampWidth, 15)
  }

  // Top & bottom crisp bevel lines
  ctx.fillStyle = 'rgba(186, 178, 156, 0.24)'
  ctx.fillRect(0, 1, w, 1)
  ctx.fillStyle = '#040505'
  ctx.fillRect(0, h - 2, w, 2)

  return `url(${c.toDataURL('image/webp', 0.9)})`
}

function bakeHazardTile(plate: HTMLImageElement): string {
  const [c, ctx] = makeCanvas(256, 22)
  drawCautionStrip(ctx, plate, 0, 0, 256, 22, 32, false)
  return `url(${c.toDataURL('image/webp', 0.9)})`
}

/** Decode `assets/hud/19/plate-terran.webp` once and publish V19 cast-iron & brass CSS variables on `:root`. */
export function installV19Foundry(): void {
  if (installed) return
  installed = true

  const rootStyle = document.documentElement.style

  const img = new Image()
  img.onload = () => {
    // Seamless periodic dark weathered gunmetal interior plate
    rootStyle.setProperty('--v19-gunmetal-tile', bakeGunmetalTile(img))

    // Hollow 512x512 die frames with exact anatomical slices & seamless edge cross-blending
    rootStyle.setProperty('--v19-frame-radar', extractDie(img, 0, {slice: [116, 126, 138, 126]}))
    rootStyle.setProperty('--v19-die-radar', extractDie(img, 0, {slice: [116, 126, 138, 126]}))
    rootStyle.setProperty('--v19-die-hydraulic', extractDie(img, 1, {slice: [110, 122, 126, 122]}))
    rootStyle.setProperty('--v19-frame-plaque', extractDie(img, 2, {slice: [114, 114, 124, 114], dimOuter: 0.82}))
    rootStyle.setProperty('--v19-frame-plaque-lit', extractDie(img, 2, {slice: [114, 114, 124, 114], brassGlow: true}))
    rootStyle.setProperty('--v19-die-boiler', extractDie(img, 4, {slice: [100, 128, 132, 128]}))
    rootStyle.setProperty('--v19-die-boiler-hazard', extractDie(img, 4, {slice: [100, 128, 132, 128], bottomHazard: true}))
    rootStyle.setProperty('--v19-die-plate', extractDie(img, 5, {slice: [92, 92, 92, 92], dimOuter: 0.74}))

    // Pressed Die-3 mechanical keys
    rootStyle.setProperty('--v19-key-iron', bakeMechanicalKey(img, 'iron'))
    rootStyle.setProperty('--v19-key-iron-hi', bakeMechanicalKey(img, 'iron-hi'))
    rootStyle.setProperty('--v19-key-iron-down', bakeMechanicalKey(img, 'iron-down'))
    rootStyle.setProperty('--v19-key-amber', bakeMechanicalKey(img, 'amber'))
    rootStyle.setProperty('--v19-key-amber-hi', bakeMechanicalKey(img, 'amber-hi'))
    rootStyle.setProperty('--v19-key-amber-down', bakeMechanicalKey(img, 'amber-down'))

    // Structural top rail & hazard caution trim
    rootStyle.setProperty('--v19-rail-top', bakeTopRail(img))
    rootStyle.setProperty('--v19-hazard-strip', bakeHazardTile(img))
    resolveReady()
    window.setTimeout(() => { void ensureCursorsInstalled() }, 60)
  }
  img.onerror = () => {
    resolveReady()
    window.setTimeout(() => { void ensureCursorsInstalled() }, 60)
  }
  let resolveReady!: () => void
  foundryReadyPromise = new Promise<void>(resolve => { resolveReady = resolve })
  void import('./terran-plate.ts').then(
    mod => { img.src = mod.terranPlateUrl },
    () => { resolveReady() },
  )
}

export async function whenV19PlatesReady(): Promise<void> {
  installV19Foundry()
  await (foundryReadyPromise ?? Promise.resolve())
}

export async function whenV19FoundryReady(): Promise<void> {
  installV19Foundry()
  await Promise.all([
    foundryReadyPromise ?? Promise.resolve(),
    ensureCursorsInstalled(),
  ])
}

// Page-scoped themes share these pure bakers without publishing root variables.
export {bakeGunmetalTile, extractDie, bakeMechanicalKey, bakeTopRail, bakeHazardTile}
