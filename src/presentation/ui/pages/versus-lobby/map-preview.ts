import {
  coastalWalkable, hasRelief, mapLayout, mapSize, stormRegion,
  type MapId, type TerrainRegion,
} from '../../../../domain/shared.ts'

/** Renders a proportional V19 olive-green CRT phosphor contour radar preview from public map geometry. */
export function drawMapPreview(canvas: HTMLCanvasElement, map: MapId, local?: TerrainRegion): void {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const rect = canvas.getBoundingClientRect()
  if (rect.width >= 40 && rect.height >= 40) {
    const rw = Math.round(rect.width)
    const rh = Math.round(rect.height)
    if (canvas.width !== rw || canvas.height !== rh) {
      canvas.width = rw
      canvas.height = rh
    }
  }
  const region = map === 'local' ? local : hasRelief(map) ? stormRegion(map) : undefined
  const cw = canvas.width, ch = canvas.height
  ctx.clearRect(0, 0, cw, ch)
  ctx.fillStyle = '#040a06'
  ctx.fillRect(0, 0, cw, ch)

  if (map === 'local' && !region) return

  const size = map === 'local' && region ? region.size : mapSize(map)
  const layout = map === 'local' && region ? region.layout : mapLayout(map)

  const pad = 8
  const scale = Math.min((cw - pad * 2) / size.width, (ch - pad * 2) / size.height)
  const mw = Math.max(1, Math.round(size.width * scale))
  const mh = Math.max(1, Math.round(size.height * scale))
  const ox = Math.floor((cw - mw) / 2)
  const oy = Math.floor((ch - mh) / 2)

  const img = ctx.createImageData(mw, mh)
  const north = new Float32Array(mw)
  const bandPrev = new Int8Array(mw)

  for (let py = 0; py < mh; py++) {
    const wz = ((py + 0.5) / mh) * size.height
    let west = 0
    let westBand = 0
    for (let px = 0; px < mw; px++) {
      const wx = ((px + 0.5) / mw) * size.width
      const k = (py * mw + px) * 4
      let r = 16, g = 42, b = 24

      if (region) {
        const p = region.fieldAt(wx, wz)
        const slope = Math.max(-18, Math.min(22, (p.bed * 2 - west - north[px]) * 0.55))
        west = north[px] = p.bed
        const band = p.bed <= p.water ? 0 : !p.walk ? 1 : p.bed > 52 ? 4 : p.bed > 22 ? 3 : 2
        const contourEdge = (px > 0 && band !== westBand) || (py > 0 && band !== bandPrev[px])
        westBand = bandPrev[px] = band

        if (band === 0) {
          r = 7; g = 24; b = 15
        } else if (band === 1) {
          r = 14 + slope * 0.4; g = 34 + slope * 0.6; b = 20 + slope * 0.4
        } else if (p.ramp) {
          r = 76 + slope; g = 128 + slope; b = 78 + slope
        } else if (band >= 3) {
          r = 54 + slope; g = 104 + slope * 1.2; b = 60 + slope
        } else {
          r = 30 + p.grass * 8 + slope; g = 68 + p.grass * 16 + slope * 1.1; b = 37 + p.grass * 8 + slope
        }
        if (contourEdge) {
          r += 42; g += 74; b += 44
        }
      } else if (map === 'coastal') {
        const dry = coastalWalkable({x: wx, y: wz})
        const band = dry ? 2 : 0
        const contourEdge = (px > 0 && band !== westBand) || (py > 0 && band !== bandPrev[px])
        westBand = bandPrev[px] = band
        if (!dry) { r = 8; g = 25; b = 16 }
        else { r = 36; g = 78; b = 44 }
        if (contourEdge) { r = 98; g = 168; b = 104 }
      } else {
        const checker = (Math.floor(wx / 256) + Math.floor(wz / 256)) % 2 === 0 ? 5 : 0
        r = 22 + checker; g = 54 + checker * 1.4; b = 30 + checker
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

  // Subtle military radar grid reticle
  const step = Math.max(26, Math.round(mw / 6))
  ctx.strokeStyle = 'rgba(156, 214, 148, 0.13)'
  ctx.lineWidth = 1
  ctx.beginPath()
  for (let x = ox + step; x < ox + mw; x += step) { ctx.moveTo(x + 0.5, oy); ctx.lineTo(x + 0.5, oy + mh) }
  for (let y = oy + step; y < oy + mh; y += step) { ctx.moveTo(ox, y + 0.5); ctx.lineTo(ox + mw, y + 0.5) }
  ctx.stroke()

  ctx.fillStyle = 'rgba(116, 162, 118, 0.55)'
  for (const rock of layout.rocks) {
    ctx.beginPath()
    ctx.arc(ox + rock.x * scale, oy + rock.y * scale, Math.max(2, rock.r * scale), 0, Math.PI * 2)
    ctx.fill()
  }

  if (region?.vents.length) {
    ctx.fillStyle = '#a2f09c'
    for (const v of region.vents) {
      ctx.fillRect(ox + v.x * scale - 2.2, oy + v.y * scale - 2.2, 4.4, 4.4)
    }
  }

  ctx.fillStyle = '#9cf5d2'
  for (const ore of layout.ores) {
    ctx.fillRect(ox + ore.x * scale - 1.7, oy + ore.y * scale - 1.7, 3.4, 3.4)
  }

  const starts = layout.starts.length ? layout.starts : layout.homes.map((home, team) => ({...home, id: String(team), team}))
  for (const home of starts) {
    const x = ox + home.x * scale
    const y = oy + home.y * scale
    ctx.save()
    ctx.translate(x, y)
    ctx.fillStyle = home.team === 0 ? '#e6f8c8' : '#ebc586'
    ctx.strokeStyle = '#07120a'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.arc(0, 0, 4.4, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
    ctx.strokeStyle = home.team === 0 ? 'rgba(202,245,176,0.55)' : 'rgba(235,197,134,0.55)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.arc(0, 0, 8, 0, Math.PI * 2)
    ctx.stroke()
    ctx.restore()
  }
  ctx.restore()

  ctx.strokeStyle = 'rgba(138, 184, 128, 0.42)'
  ctx.lineWidth = 1
  ctx.strokeRect(ox + 0.5, oy + 0.5, mw - 1, mh - 1)
}
