import plateUrl from '../../../../assets/hud/19/plate.png'

let installed = false

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')!
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  return [c, ctx]
}

/** Punch out the pure `#000000` inner window of a 512x512 hollow die (`0`, `1`, `2`, `4`),
 *  optionally back-filling with darkened weathered gunmetal from Die `5`. */
function extractDie(
  plate: HTMLImageElement,
  dieId: number,
  opts: {
    mode: 'hollow' | 'iron-fill' | 'crt-fill'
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

  // Prepare optional backing surface (Die 5 weathered gunmetal or deep CRT recess)
  let bgData: Uint8ClampedArray | null = null
  if (opts.mode !== 'hollow') {
    const [, bctx] = makeCanvas(512, 512)
    if (opts.mode === 'iron-fill') {
      // Tile central scratched gunmetal from Die 5 (avoiding Die 5's own corner bolts)
      bctx.drawImage(plate, 1024 + 84, 512 + 84, 344, 344, 0, 0, 512, 512)
      bctx.fillStyle = 'rgba(7, 9, 9, 0.62)'
      bctx.fillRect(0, 0, 512, 512)
    } else {
      const g = bctx.createLinearGradient(0, 64, 0, 448)
      g.addColorStop(0, '#040906')
      g.addColorStop(0.5, '#08120c')
      g.addColorStop(1, '#040806')
      bctx.fillStyle = g
      bctx.fillRect(0, 0, 512, 512)
    }
    // Deep recessed inner cavity vignette
    bctx.strokeStyle = '#010202'
    bctx.lineWidth = 18
    bctx.strokeRect(86, 72, 340, 356)
    bgData = bctx.getImageData(0, 0, 512, 512).data
  }

  const dim = opts.dimOuter ?? 1
  for (let y = 0; y < 512; y++) {
    const inY = y >= 58 && y <= 452
    for (let x = 0; x < 512; x++) {
      const i = (y * 512 + x) * 4
      const inWindow = inY && x >= 62 && x <= 450
      const sum = fd[i] + fd[i + 1] + fd[i + 2]
      if (inWindow && sum <= 15) {
        if (opts.mode === 'hollow') {
          fd[i + 3] = 0
        } else if (bgData) {
          const t = sum <= 3 ? 0 : (sum - 3) / 12
          fd[i] = Math.round(bgData[i] * (1 - t) + fd[i] * t)
          fd[i + 1] = Math.round(bgData[i + 1] * (1 - t) + fd[i + 1] * t)
          fd[i + 2] = Math.round(bgData[i + 2] * (1 - t) + fd[i + 2] * t)
          fd[i + 3] = 255
        }
      } else if (dim < 1) {
        fd[i] = Math.round(fd[i] * dim)
        fd[i + 1] = Math.round(fd[i + 1] * dim)
        fd[i + 2] = Math.round(fd[i + 2] * dim)
      }
    }
  }
  ctx.putImageData(frameData, 0, 0)

  if (opts.bottomHazard) {
    // Weathered black-and-amber caution stripe inlaid along the lower boiler beam (y: 432..456)
    drawCautionStrip(ctx, plate, 108, 434, 304, 18)
  }

  return `url(${c.toDataURL('image/webp', 0.9)})`
}

function drawCautionStrip(
  ctx: CanvasRenderingContext2D,
  plate: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  ctx.save()
  ctx.beginPath()
  ctx.rect(x, y, w, h)
  ctx.clip()
  ctx.fillStyle = '#14140f'
  ctx.fillRect(x, y, w, h)
  ctx.fillStyle = '#b99342'
  const step = Math.max(14, Math.round(h * 1.35))
  for (let j = x - h * 2; j < x + w + h; j += step) {
    ctx.beginPath()
    ctx.moveTo(j, y + h)
    ctx.lineTo(j + h * 0.9, y)
    ctx.lineTo(j + h * 0.9 + step * 0.46, y)
    ctx.lineTo(j + step * 0.46, y + h)
    ctx.closePath()
    ctx.fill()
  }
  // Overlay real metal wear & grime from Die 5
  ctx.globalAlpha = 0.34
  ctx.drawImage(plate, 1072, 560, 396, 65, x, y, w, h)
  ctx.globalAlpha = 1
  ctx.strokeStyle = '#050605'
  ctx.lineWidth = 2
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1)
  ctx.strokeStyle = 'rgba(226, 204, 148, 0.28)'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(x + 1, y + 1.5)
  ctx.lineTo(x + w - 1, y + 1.5)
  ctx.stroke()
  ctx.restore()
}

/** Press-mould a 9-sliced mechanical key from Die 3 (`0, 512, 512, 512`), matching V19 `housing.mjs`. */
function bakeMechanicalKey(
  plate: HTMLImageElement,
  variant: 'iron' | 'iron-hi' | 'iron-down' | 'amber' | 'amber-hi' | 'amber-down',
): string {
  const cw = 260, ch = 96
  const [c, ctx] = makeCanvas(cw, ch)
  const xx = [0, 89, 422, 512]
  const yy = [0, 82, 421, 512]
  const bx = 26, by = 24
  const dx = [0, bx, cw - bx, cw]
  const dy = [0, by, ch - by, ch]

  ctx.fillStyle = '#060707'
  ctx.fillRect(0, 0, cw, ch)
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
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

    if (variant !== 'amber-down') {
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
function bakeTopRail(plate: HTMLImageElement): string {
  const w = 512, h = 64
  const [c, ctx] = makeCanvas(w, h)
  ctx.fillStyle = '#0b0d0d'
  ctx.fillRect(0, 0, w, h)

  // Weathered dark iron body from Die 5
  ctx.drawImage(plate, 1024 + 66, 512 + 66, 380, 120, 0, 2, w, h - 8)
  ctx.fillStyle = 'rgba(8, 10, 10, 0.56)'
  ctx.fillRect(0, 0, w, h)

  // Upper & lower heavy riveted trim strips from plate atlas
  ctx.drawImage(plate, 1026, 948, 504, 74, 0, h - 15, w, 15)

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
  for (const cx of [128, 384]) {
    ctx.drawImage(plate, 147, 3, 216, 66, cx - 32, pipeY - 3, 64, 15)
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
  drawCautionStrip(ctx, plate, 0, 0, 256, 22)
  return `url(${c.toDataURL('image/webp', 0.9)})`
}

/** Custom cast-steel & amber-tip RTS tactical gauntlet arrow cursor (32x32). */
function bakeTacticalCursor(active: boolean): string {
  const [c, ctx] = makeCanvas(32, 32)
  ctx.save()
  ctx.shadowColor = 'rgba(0,0,0,0.85)'
  ctx.shadowBlur = 3
  ctx.shadowOffsetX = 1
  ctx.shadowOffsetY = 2

  // Outer heavy gunmetal arrowhead
  ctx.beginPath()
  ctx.moveTo(2.5, 2)
  ctx.lineTo(25, 13.2)
  ctx.lineTo(15.2, 16.2)
  ctx.lineTo(19.6, 25.5)
  ctx.lineTo(15.2, 27.6)
  ctx.lineTo(10.8, 18.2)
  ctx.lineTo(5.2, 24)
  ctx.closePath()

  const g = ctx.createLinearGradient(2, 2, 22, 26)
  if (active) {
    g.addColorStop(0, '#ffe3a1')
    g.addColorStop(0.45, '#d69438')
    g.addColorStop(1, '#6f4614')
  } else {
    g.addColorStop(0, '#dfd8c3')
    g.addColorStop(0.38, '#8a8677')
    g.addColorStop(1, '#30322e')
  }
  ctx.fillStyle = g
  ctx.fill()
  ctx.lineWidth = 1.4
  ctx.strokeStyle = '#090a09'
  ctx.stroke()

  // Glowing amber tip facet
  ctx.shadowColor = 'transparent'
  ctx.beginPath()
  ctx.moveTo(3.8, 3.6)
  ctx.lineTo(14.5, 9)
  ctx.lineTo(9.5, 11.2)
  ctx.lineTo(4.6, 13.8)
  ctx.closePath()
  ctx.fillStyle = active ? '#fff1c4' : '#f0be67'
  ctx.fill()
  ctx.restore()

  return `url(${c.toDataURL()}) 3 2, default`
}

/** Decode `assets/hud/19/plate.png` once and publish V19 cast-iron & brass CSS variables on `:root`. */
export function installV19Foundry(): void {
  if (installed) return
  installed = true

  const rootStyle = document.documentElement.style
  rootStyle.setProperty('--v19-cursor', bakeTacticalCursor(false))
  rootStyle.setProperty('--v19-cursor-hi', bakeTacticalCursor(true))

  const img = new Image()
  img.onload = () => {
    // Full 512x512 die housings & hollow frames
    rootStyle.setProperty('--v19-frame-radar', extractDie(img, 0, {mode: 'hollow'}))
    rootStyle.setProperty('--v19-die-radar', extractDie(img, 0, {mode: 'crt-fill'}))
    rootStyle.setProperty('--v19-die-hydraulic', extractDie(img, 1, {mode: 'iron-fill'}))
    rootStyle.setProperty('--v19-frame-plaque', extractDie(img, 2, {mode: 'hollow', dimOuter: 0.78}))
    rootStyle.setProperty('--v19-frame-plaque-lit', extractDie(img, 2, {mode: 'hollow', brassGlow: true}))
    rootStyle.setProperty('--v19-die-boiler', extractDie(img, 4, {mode: 'iron-fill'}))
    rootStyle.setProperty('--v19-die-boiler-hazard', extractDie(img, 4, {mode: 'iron-fill', bottomHazard: true}))

    // Solid bolted iron backing plate (Die 5)
    const [pc, pctx] = makeCanvas(512, 512)
    pctx.drawImage(img, 1024, 512, 512, 512, 0, 0, 512, 512)
    pctx.fillStyle = 'rgba(8, 10, 10, 0.38)'
    pctx.fillRect(0, 0, 512, 512)
    rootStyle.setProperty('--v19-die-plate', `url(${pc.toDataURL('image/webp', 0.88)})`)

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
  }
  img.src = plateUrl
}
