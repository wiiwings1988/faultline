import {coastalWalkable, hasRelief, mapLayout, mapSize, stormRegion, type MapId, type TerrainRegion} from '../../domain/shared.ts'

/** Renders a proportional 2D tactical preview from public map geometry only. */
export function drawMapPreview(canvas: HTMLCanvasElement, map: MapId, local?: TerrainRegion): void {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const region = map === 'local' ? local : hasRelief(map) ? stormRegion(map) : undefined
  if (map === 'local' && !region) {
    ctx.fillStyle = '#091114'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    return
  }
  const size = map === 'local' && region ? region.size : mapSize(map)
  const layout = map === 'local' && region ? region.layout : mapLayout(map)
  const cw = canvas.width, ch = canvas.height
  ctx.clearRect(0, 0, cw, ch)
  ctx.fillStyle = '#070d10'
  ctx.fillRect(0, 0, cw, ch)

  const pad = 10
  const scale = Math.min((cw - pad * 2) / size.width, (ch - pad * 2) / size.height)
  const mw = Math.max(1, Math.round(size.width * scale))
  const mh = Math.max(1, Math.round(size.height * scale))
  const ox = Math.floor((cw - mw) / 2)
  const oy = Math.floor((ch - mh) / 2)

  const img = ctx.createImageData(mw, mh)
  const north = new Float32Array(mw)
  for (let py = 0; py < mh; py++) {
    const wz = ((py + .5) / mh) * size.height
    let west = 0
    for (let px = 0; px < mw; px++) {
      const wx = ((px + .5) / mw) * size.width
      const k = (py * mw + px) * 4
      let r = 34, g = 47, b = 45
      if (region) {
        const p = region.fieldAt(wx, wz)
        const light = Math.max(-16, Math.min(18, (p.bed * 2 - west - north[px]) * .45))
        west = north[px] = p.bed
        const base = p.bed <= p.water ? [11, 52, 72]
          : !p.walk ? [26, 31, 37]
          : p.ramp ? [142, 111, 63]
          : p.bed > 44 ? [82, 102, 97]
          : [45 - 10 * p.grass, 60 + 6 * p.grass, 52 - 5 * p.grass]
        r = base[0] + light
        g = base[1] + light
        b = base[2] + light
      } else if (map === 'coastal') {
        const dry = coastalWalkable({x: wx, y: wz})
        if (!dry) { r = 13; g = 50; b = 68 }
        else { r = 52; g = 68; b = 60 }
      } else {
        const grid = (Math.floor(wx / 256) + Math.floor(wz / 256)) % 2 === 0 ? 3 : 0
        r = 35 + grid; g = 48 + grid; b = 49 + grid
      }
      img.data[k] = Math.max(0, Math.min(255, r))
      img.data[k + 1] = Math.max(0, Math.min(255, g))
      img.data[k + 2] = Math.max(0, Math.min(255, b))
      img.data[k + 3] = 255
    }
  }
  ctx.putImageData(img, ox, oy)

  ctx.save()
  ctx.beginPath()
  ctx.rect(ox, oy, mw, mh)
  ctx.clip()

  // Tactical grid overlay
  const step = (region ? 1024 : 256) * scale
  if (step >= 12) {
    ctx.strokeStyle = '#9ac0b31f'
    ctx.lineWidth = 1
    ctx.beginPath()
    for (let x = ox + step; x < ox + mw; x += step) { ctx.moveTo(x, oy); ctx.lineTo(x, oy + mh) }
    for (let y = oy + step; y < oy + mh; y += step) { ctx.moveTo(ox, y); ctx.lineTo(ox + mw, y) }
    ctx.stroke()
  }

  // Rock blockers
  ctx.fillStyle = '#607276b8'
  for (const rock of layout.rocks) {
    ctx.beginPath()
    ctx.arc(ox + rock.x * scale, oy + rock.y * scale, Math.max(2, rock.r * scale), 0, Math.PI * 2)
    ctx.fill()
  }

  // Gas vents on imported local maps
  if (region?.vents.length) {
    ctx.fillStyle = '#6be09b'
    for (const v of region.vents) {
      ctx.fillRect(ox + v.x * scale - 2.5, oy + v.y * scale - 2.5, 5, 5)
    }
  }

  // Crystal mineral patches
  ctx.fillStyle = '#55dcf9'
  for (const ore of layout.ores) {
    ctx.fillRect(ox + ore.x * scale - 1.8, oy + ore.y * scale - 1.8, 3.6, 3.6)
  }

  // Base start locations
  const starts = layout.starts.length ? layout.starts : layout.homes.map((home, team) => ({...home, id: String(team), team}))
  for (const home of starts) {
    const x = ox + home.x * scale
    const y = oy + home.y * scale
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(Math.PI / 4)
    ctx.fillStyle = home.team === 0 ? '#1b3d6e' : '#63221c'
    ctx.strokeStyle = home.team === 0 ? '#89b6ff' : '#ff7763'
    ctx.lineWidth = 2
    ctx.fillRect(-5.5, -5.5, 11, 11)
    ctx.strokeRect(-5.5, -5.5, 11, 11)
    ctx.restore()
  }
  ctx.restore()

  ctx.strokeStyle = '#65746e'
  ctx.lineWidth = 1
  ctx.strokeRect(ox + .5, oy + .5, mw - 1, mh - 1)
}
