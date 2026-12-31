import {D, HZ, BLIGHT_CELL, NEUTRAL_TEAM, colorForTeam, isFactionBase, isAllyOfViewer, isEnemyOfViewer, mapSize, mapLayout, coastalWalkable, stormRegion,hasRelief,sightRadius, sideOfTeam, type Pos, type MapId,type MapLayout, type ReliefMapId, type Sc2Race} from '../../domain/shared.ts'
import {getAllyColorMode, minimapAllyColorsActive, minimapAllyHexForTeam} from '../team-palette.ts'
import type {HudView} from '../../application/contracts.ts'
import {friendlyGhost, ghostCoverage, ghostMarkers, ghostPreview} from './ghost-radar.ts'
import {QueueRadar} from './queue-radar.ts'
import {getCursorAtlasRevision, getCursorCss, resolveMinimapCursorKey, type CursorKey} from '../ui/shared/cursors.ts'

export type MapInput = (position: Pos, right: boolean, append: boolean, alt?: boolean) => void

function makeRadialBrush(innerRatio: number, innerColor: string, outerColor: string): HTMLCanvasElement {
  const size = 64
  const half = size * 0.5
  const c = document.createElement('canvas')
  c.width = c.height = size
  const ctx = c.getContext('2d')!
  const grad = ctx.createRadialGradient(half, half, half * innerRatio, half, half, half)
  grad.addColorStop(0, innerColor)
  grad.addColorStop(1, outerColor)
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, size, size)
  return c
}

let historyBrush: HTMLCanvasElement | undefined
let visionBrush: HTMLCanvasElement | undefined
let rimBrush: HTMLCanvasElement | undefined
function ensureBrushes() {
  if (!historyBrush) {
    historyBrush = makeRadialBrush(0.85 / 1.04, 'rgba(255,255,255,1)', 'rgba(255,255,255,0)')
    visionBrush = makeRadialBrush(0.74 / 1.04, 'rgba(255,255,255,1)', 'rgba(255,255,255,0)')
    rimBrush = makeRadialBrush(0.84 / 1.14, 'rgba(84, 180, 242, 0.32)', 'rgba(84, 180, 242, 0)')
  }
  return {historyBrush, visionBrush: visionBrush!, rimBrush: rimBrush!}
}

/** A static relief chart from public terrain only. Exploration and actors
 * are drawn separately on every frame and are never baked into this layer. */
function ridgeChart(map:ReliefMapId) {
  const {width,height}=mapSize(map),step=16
  const {fieldAt}=stormRegion(map)
  const canvas=document.createElement('canvas')
  canvas.width=width/step
  canvas.height=height/step
  const ctx=canvas.getContext('2d')!,image=ctx.createImageData(canvas.width,canvas.height)
  const north=new Float32Array(canvas.width)
  for(let z=0;z<canvas.height;z++){
    let west=0
    for(let x=0;x<canvas.width;x++){
      const p=fieldAt((x+.5)*step,(z+.5)*step)
      const slope=(x ? p.bed-west : 0)+(z ? p.bed-north[x] : 0)
      const light=Math.max(-16,Math.min(18,slope*.55))
      west=north[x]=p.bed
      const k=(z*canvas.width+x)*4
      const flooded=p.flooded ?? (p.bed<=p.water)
      const colour=flooded ? [19,54,78]
        : !p.walk ? [40,45,53]
        : p.ramp ? [144,112,63]
        : p.bed>44 ? [104,118,100]
        : [83-23*p.grass,94+6*p.grass,74-9*p.grass]
      image.data[k]=colour[0]+light
      image.data[k+1]=colour[1]+light
      image.data[k+2]=colour[2]+light
      image.data[k+3]=255
    }
  }
  ctx.putImageData(image,0,0)
  return canvas
}

/** A chart of the snapshot, not another simulation. It never retains enemy actors. */
export class Radar {
  private readonly queue=new QueueRadar()
  private canvas: HTMLCanvasElement
  private host: HTMLElement
  private ink: CanvasRenderingContext2D
  private history = document.createElement('canvas')
  private fog = document.createElement('canvas')
  private baseChart = document.createElement('canvas')
  private tactical = document.createElement('canvas')
  private historyCtx!: CanvasRenderingContext2D
  private fogCtx!: CanvasRenderingContext2D
  private baseCtx!: CanvasRenderingContext2D
  private tacticalCtx!: CanvasRenderingContext2D
  private tick = -1
  private fogTick = -1
  private tacticalKey = ''
  private last = ''
  private dragging = false
  private pressing = false
  private clickPulseTimer = 0
  private deployCursor?: Pos
  private lastRace: Sc2Race = 'terran'
  private lastMode = ''
  private lastCursorKey?: CursorKey
  private lastCursorRev = -1
  private showTerrainLayer = true
  private map:MapId='training'
  private water?:HTMLCanvasElement
  private ridge?:HTMLCanvasElement
  private layout?:MapLayout
  private cachedClientW = 0
  private readonly resizeObs?: ResizeObserver

  constructor(canvas: HTMLCanvasElement, input: MapInput, onJumpClick?: () => void) {
    this.canvas = canvas
    this.host = canvas.parentElement ?? canvas
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObs = new ResizeObserver(entries => {
        const w = entries[0]?.contentRect?.width
        if (w && w > 0) this.cachedClientW = w
      })
      this.resizeObs.observe(canvas)
    }
    const {width:W,height:H}=mapSize()
    this.tactical.width = this.baseChart.width = this.fog.width = this.history.width = canvas.width = W / 5
    this.tactical.height = this.baseChart.height = this.fog.height = this.history.height = canvas.height = Math.round(H / 5)
    this.syncAspect(W, H)
    this.ink = this.context(canvas)
    this.historyCtx = this.context(this.history)
    this.fogCtx = this.context(this.fog)
    this.baseCtx = this.context(this.baseChart)
    this.tacticalCtx = this.context(this.tactical)
    const host = this.host
    const mapPoint = (e: PointerEvent): Pos | undefined => {
      const {width:W,height:H}=mapSize(this.map)
      const bounds = canvas.getBoundingClientRect()
      if (!bounds.width || !bounds.height) return
      const x = Math.max(0, Math.min(W, (e.clientX - bounds.left) * W / bounds.width))
      const y = Math.max(0, Math.min(H, (e.clientY - bounds.top) * H / bounds.height))
      return {x,y}
    }
    const send = (e: PointerEvent) => {
      const p = mapPoint(e)
      if (p) input(p, e.button === 2, e.shiftKey, e.altKey)
    }
    const armClickPulse = () => {
      this.pressing = true
      if (this.clickPulseTimer) window.clearTimeout(this.clickPulseTimer)
      this.clickPulseTimer = window.setTimeout(() => {
        this.clickPulseTimer = 0
        if (!this.pressing) this.syncCursor()
      }, 115)
    }
    host.onpointerdown = e => {
      if (e.button !== 0 && e.button !== 2) return
      // The new glass extends past the playable plot. Never issue an order
      // from a decorative edge. Captured drags still clamp at the map limits.
      if (e.target !== canvas && this.host.closest('[data-relief]')) return
      e.preventDefault()
      armClickPulse()
      if (e.altKey) {
        this.dragging = false
        this.syncCursor()
        send(e)
        return
      }
      this.dragging = e.button === 0 && (!this.lastMode || this.lastMode.startsWith('menu:'))
      if (this.dragging) {
        host.setPointerCapture(e.pointerId)
        onJumpClick?.()
      }
      this.syncCursor()
      send(e)
    }
    host.onpointermove = e => {
      if (this.dragging) send(e)
      else if (this.lastMode === 'ability:ghost_deploy') {
        this.deployCursor = e.target === canvas ? mapPoint(e) : undefined
      }
    }
    host.onpointerleave = () => { this.deployCursor = undefined }
    host.onlostpointercapture = host.onpointerup = host.onpointercancel = () => {
      this.dragging = false
      this.pressing = false
      this.syncCursor()
    }
  }

  private syncCursor(): void {
    const key = resolveMinimapCursorKey(
      this.lastRace,
      this.lastMode,
      this.dragging,
      this.pressing || this.clickPulseTimer !== 0,
    )
    const rev = getCursorAtlasRevision()
    if (key === this.lastCursorKey && rev === this.lastCursorRev) return
    this.lastCursorKey = key
    this.lastCursorRev = rev
    this.host.style.cursor = getCursorCss(key)
  }

  private syncAspect(W: number, H: number): void {
    // V21 has a square plot. Fit rectangular terrain within that square
    // and use the actual drawn canvas rectangle for camera and orders.
    const wide = W / Math.max(1, H) >= 162 / 164
    this.canvas.style.aspectRatio = `${W} / ${H}`
    this.host.style.setProperty('--map-width', 100 * W / Math.max(W,H) + '%')
    this.host.style.setProperty('--map-height', 100 * H / Math.max(W,H) + '%')
    this.canvas.style.setProperty('--legacy-map-width', wide ? '100%' : 'auto')
    this.canvas.style.setProperty('--legacy-map-height', wide ? 'auto' : '100%')
  }

  private context(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
    const {width:W,height:H}=mapSize(this.map)
    const c = canvas.getContext('2d')!
    c.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0)
    return c
  }

  get terrainVisible(): boolean { return this.showTerrainLayer }
  toggleTerrain(): boolean {
    this.showTerrainLayer = !this.showTerrainLayer
    this.tacticalKey = ''
    this.last = ''
    return this.showTerrainLayer
  }
  invalidateColors(): void {
    this.tacticalKey = ''
    this.last = ''
  }

  render({frame, view, selection, alarm, ambush, mode, cursor, scenario, playerRace, tacticalPings, showOrderQueue}: HudView): void {
    this.lastRace = scenario === 'sc2' ? (frame.playerRace ?? playerRace ?? 'terran') : 'terran'
    this.lastMode = mode
    this.syncCursor()
    const map=frame.map??'training',layout=mapLayout(map)
    const {width:W,height:H}=mapSize(map),storm=hasRelief(map)
    const mapRevealed = Boolean(frame.cheats?.mapRevealed)
    const selKey = selection.length ? selection.map(e => e.id).join(',') : ''
    const ambushKey = ambush?.searches.length ? ambush.searches.map(s => `${s.x},${s.y},${s.r},${s.until}`).join(';') : ''
    const pingKey = tacticalPings?.length
      ? tacticalPings.map(p => `${p.id}:${Math.floor((p.ageSec ?? 0) * 28)}`).join(';')
      : ''
    if (mode !== 'ability:ghost_deploy' || this.layout !== layout) this.deployCursor = undefined
    const aim = mode === 'ability:ghost_deploy' ? this.deployCursor ?? cursor : null
    const aimKey = aim ? `${aim.x},${aim.y}` : ''
    const allyMode = getAllyColorMode()
    const queueVisible=!!showOrderQueue && scenario==='sc2' && !frame.campaign?.missionId?.startsWith('wc3_ugc:')
    const key = `${map}|${frame.tick}|${mapRevealed?1:0}|${this.showTerrainLayer?1:0}|${allyMode}|${view.x}|${view.y}|${view.w}|${view.h}|${alarm?.x??''},${alarm?.y??''}|${ambushKey}|${pingKey}|${selKey}|${aimKey}|${queueVisible}`
    if (this.last === key && this.layout === layout) return
    this.last = key
    const mapChanged = this.map !== map || this.layout !== layout
    if (mapChanged) {
      this.layout = layout
      this.ridge = undefined
      this.map = map
      this.tick = -1
      this.fogTick = -1
      this.tacticalKey = ''
      const scale = storm ? 16 : 5
      const cw = Math.round(W / scale), ch = Math.round(H / scale)
      this.tactical.width = this.baseChart.width = this.fog.width = this.history.width = this.canvas.width = cw
      this.tactical.height = this.baseChart.height = this.fog.height = this.history.height = this.canvas.height = ch
      this.syncAspect(W, H)
      this.ink = this.context(this.canvas)
      this.historyCtx = this.context(this.history)
      this.fogCtx = this.context(this.fog)
      this.baseCtx = this.context(this.baseChart)
      this.tacticalCtx = this.context(this.tactical)

      // 1. Static base terrain & tactical chart (cached per map/layout)
      const b = this.baseCtx
      if (storm) {
        this.ridge ??= ridgeChart(map)
        b.drawImage(this.ridge, 0, 0, W, H)
      } else {
        b.fillStyle = '#25393b'
        b.fillRect(0, 0, W, H)
      }
      if (map === 'coastal') {
        if (!this.water) {
          this.water = document.createElement('canvas'); this.water.width = cw; this.water.height = ch
          const chart = this.context(this.water); chart.fillStyle = '#0f2c3c'
          for (let y = 0; y < H; y += 16) for (let x = 0; x < W; x += 16) if (!coastalWalkable({x: x + 8, y: y + 8})) chart.fillRect(x, y, 17, 17)
        }
        b.drawImage(this.water, 0, 0, W, H)
      }
      const grid = storm ? 1024 : 256
      b.strokeStyle = '#9ac2b22a'
      b.lineWidth = storm ? 18 : 5
      b.beginPath()
      for (let x = 0; x < W; x += grid) { b.moveTo(x, 0); b.lineTo(x, H) }
      for (let y = 0; y < H; y += grid) { b.moveTo(0, y); b.lineTo(W, y) }
      b.stroke()
      b.fillStyle = '#586c6ea8'
      for (const r of layout.rocks) {
        b.beginPath()
        b.arc(r.x, r.y, r.r, 0, 2 * Math.PI)
        b.fill()
      }
    }
    const c = this.ink
    const history = this.historyCtx
    const fog = this.fogCtx
    const tickChanged = this.tick !== frame.tick
    const resetHistory = frame.tick < this.tick || frame.tick === 0
    if (resetHistory) history.clearRect(0, 0, W, H)

    // 2. Feathered 3-tier Fog of War overlay — rebuild only on simulation tick change (never on camera pan)
    if (tickChanged || resetHistory || mapChanged || this.fogTick !== frame.tick) {
      const brushes = ensureBrushes()
      const stampBrush = (ctx: CanvasRenderingContext2D, x: number, y: number, r: number, scale: number, brush: HTMLCanvasElement) => {
        if (!(r > 0)) return
        const d = r * scale
        ctx.drawImage(brush, x - d, y - d, d * 2, d * 2)
      }
      if (tickChanged || resetHistory) {
        for (const e of frame.entities) {
          if (!isAllyOfViewer(e.team, frame)) continue
          stampBrush(history, e.x, e.y, sightRadius(e), 1.04, brushes.historyBrush)
        }
        if (frame.lingeringSight) {
          for (const v of frame.lingeringSight) {
            if (isAllyOfViewer(v.team, frame)) stampBrush(history, v.x, v.y, v.r, 1.04, brushes.historyBrush)
          }
        }
        if (frame.sweeps) {
          for (const s of frame.sweeps) {
            if (isAllyOfViewer(s.team, frame)) stampBrush(history, s.x, s.y, s.r, 1.04, brushes.historyBrush)
          }
        }
        if (frame.campaign?.reveals) {
          for (const rv of frame.campaign.reveals) {
            if (isAllyOfViewer(rv.team, frame)) stampBrush(history, rv.x, rv.y, rv.r, 1.04, brushes.historyBrush)
          }
        }
      }
      this.tick = frame.tick
      this.fogTick = frame.tick

      if (!mapRevealed) {
        fog.globalCompositeOperation = 'source-over'
        fog.clearRect(0, 0, W, H)
        // Public terrain stays readable under unexplored and explored fog.
        fog.fillStyle = 'rgba(5, 10, 20, 0.60)'
        fog.fillRect(0, 0, W, H)
        fog.globalCompositeOperation = 'destination-out'
        fog.globalAlpha = 0.44
        fog.drawImage(this.history, 0, 0, W, H)
        fog.globalAlpha = 1
        // Clear fog where the player currently has vision.
        for (const e of frame.entities) {
          if (!isAllyOfViewer(e.team, frame)) continue
          stampBrush(fog, e.x, e.y, sightRadius(e), 1.04, brushes.visionBrush)
        }
        if (frame.lingeringSight) {
          for (const v of frame.lingeringSight) {
            if (isAllyOfViewer(v.team, frame)) stampBrush(fog, v.x, v.y, v.r, 1.04, brushes.visionBrush)
          }
        }
        if (frame.sweeps) {
          for (const s of frame.sweeps) {
            if (isAllyOfViewer(s.team, frame)) stampBrush(fog, s.x, s.y, s.r, 1.04, brushes.visionBrush)
          }
        }
        if (frame.campaign?.reveals) {
          for (const rv of frame.campaign.reveals) {
            if (isAllyOfViewer(rv.team, frame)) stampBrush(fog, rv.x, rv.y, rv.r, 1.04, brushes.visionBrush)
          }
        }
        // Subtle cyan-blue mist rim strictly on the outer union boundary of active vision
        fog.globalCompositeOperation = 'source-atop'
        for (const e of frame.entities) {
          if (!isAllyOfViewer(e.team, frame)) continue
          stampBrush(fog, e.x, e.y, sightRadius(e), 1.14, brushes.rimBrush)
        }
        if (frame.lingeringSight) {
          for (const v of frame.lingeringSight) {
            if (isAllyOfViewer(v.team, frame)) stampBrush(fog, v.x, v.y, v.r, 1.14, brushes.rimBrush)
          }
        }
        if (frame.sweeps) {
          for (const s of frame.sweeps) {
            if (isAllyOfViewer(s.team, frame)) stampBrush(fog, s.x, s.y, s.r, 1.14, brushes.rimBrush)
          }
        }
        fog.globalCompositeOperation = 'source-over'
      } else {
        this.fogTick = -1
      }
    }

    // 3. Cached tactical composite (terrain + fog + units + sweeps + starts) — skips full redraw on pure camera pan
    const allyColors = minimapAllyColorsActive()
    const tKey = `${map}|${frame.tick}|${mapRevealed?1:0}|${this.showTerrainLayer?1:0}|${allyColors?1:0}|${selKey}`
    const marker = storm ? 2.3 : 1
    if (this.tacticalKey !== tKey) {
      this.tacticalKey = tKey
      const t = this.tacticalCtx
      if (this.showTerrainLayer) {
        t.drawImage(this.baseChart, 0, 0, W, H)
        if (frame.blight) {
          const {cols,runs}=frame.blight
          t.fillStyle='rgba(74,137,82,.75)'
          for (let i=0;i<runs.length;i+=2) {
            const row=Math.floor(runs[i]/cols),col=runs[i]%cols
            t.fillRect(col*BLIGHT_CELL,row*BLIGHT_CELL,runs[i+1]*BLIGHT_CELL,BLIGHT_CELL+1)
          }
        }
        t.fillStyle = '#54804b'
        for (const e of frame.entities) {
          if (e.resource?.appearance === 'tree') t.fillRect(e.x - 11, e.y - 11, 22, 22)
        }
      } else {
        t.fillStyle = '#070d14'
        t.fillRect(0, 0, W, H)
      }
      if (!mapRevealed) t.drawImage(this.fog, 0, 0, W, H)
      const selectedSet = selection.length ? new Set(selection.map(s => s.id)) : null
      const selfTeam = frame.viewerTeam ?? 0
      const ghosts = frame.entities.filter(e => friendlyGhost(e, selfTeam))
      const clientW = this.cachedClientW || (this.cachedClientW = this.canvas.clientWidth || this.canvas.width)
      const px = ghosts.length ? W / clientW : 1
      ghostCoverage(t, ghosts, px)
      for (const e of frame.entities) {
        if (e.resource?.appearance === 'tree' || friendlyGhost(e, selfTeam)) continue
        const isTown = e.kind === 'hq' || isFactionBase(e.kind)
        const isRes = e.kind === 'ore' || e.kind === 'sc2_mineral' || e.kind === 'sc2_geyser'
        const size = (isTown ? 86 : D[e.kind].building ? 52 : 36) * (storm ? (isRes ? 1.6 : 2.6) : 1)
        const multi = Boolean(frame.players?.length)
        const isSel = Boolean(selectedSet?.has(e.id))
        t.fillStyle = e.resource?.appearance === 'goldMine' ? '#f6ce66'
          : e.camp ? ['#a1da68', '#ffbf50', '#ff835f'][e.camp.tier-1]
          : e.kind === 'sc2_geyser' ? '#48e582'
          : e.kind === 'sc2_camp_holoboard' ? '#fb923c'
          : e.team === NEUTRAL_TEAM ? '#52d9f7'
          : allyColors ? minimapAllyHexForTeam(e.team, frame)
          : isSel ? '#fff9d4'
          : multi ? colorForTeam(e.team)
          : isEnemyOfViewer(e.team, frame) ? '#ff5f4c'
          : e.team >= 3 ? '#facc15'
          : '#87acff'
        t.fillRect(e.x - size / 2, e.y - size / 2, size, size)
        if (allyColors && isSel) {
          t.strokeStyle = '#fff9d4'
          t.lineWidth = Math.max(8, 10 * marker)
          t.strokeRect(e.x - size / 2, e.y - size / 2, size, size)
        }
      }
      if (frame.sweeps) {
        t.strokeStyle = '#52f2c4'
        t.lineWidth = 10 * (storm ? 2.2 : 1)
        for (const s of frame.sweeps) {
          if (!isAllyOfViewer(s.team, frame)) continue
          t.beginPath()
          t.arc(s.x, s.y, s.r, 0, Math.PI * 2)
          t.stroke()
        }
      }
      if (!frame.campaign) {
        t.lineWidth = 16 * marker
        const starts = layout.starts.length ? layout.starts : layout.homes.map((home, team) => ({...home, team}))
        const mySide = frame.viewerSide ?? sideOfTeam(selfTeam)
        starts.forEach(home => {
          t.save()
          t.translate(home.x, home.y)
          t.rotate(Math.PI / 4)
          t.strokeStyle = allyColors
            ? (home.team === mySide ? '#10e8b2' : '#ff3b30')
            : (home.team === mySide ? '#84aef7' : '#f27162')
          t.strokeRect(-71 * marker, -71 * marker, 142 * marker, 142 * marker)
          t.restore()
        })
      }
      ghostMarkers(t, ghosts, selectedSet, px)
      // Radar reports approximate points only. Keep them out of the actual
      // entity list, exploration buffer and all sweep/vision calculations.
      for (const e of frame.entities) {
        const signals = e.heroView?.scRadar
        if (!signals?.length || !isAllyOfViewer(e.team, frame)) continue
        const unit = W / clientW
        const phase = (frame.tick % HZ) / HZ
        t.save()
        t.strokeStyle = '#ffbf58'
        t.lineWidth = unit * 1.3
        for (const pos of signals) {
          if (pos.x < 0 || pos.y < 0 || pos.x > W || pos.y > H) continue
          t.globalAlpha = 1 - phase
          t.beginPath()
          t.arc(pos.x, pos.y, unit * (3 + phase * 6), 0, Math.PI * 2)
          t.stroke()
          t.globalAlpha = 1
          t.beginPath()
          t.arc(pos.x, pos.y, unit * 2.2, 0, Math.PI * 2)
          t.stroke()
        }
        t.restore()
      }
    }

    // 4. Per-frame dynamic overlay (blit cached tactical layer + alarm + viewport frame + ambush)
    c.drawImage(this.tactical, 0, 0, W, H)
    if (queueVisible) this.queue.draw(c,frame,selection,this.lastRace,W,H)
    else this.queue.reset()
    if (aim) {
      const clientW = this.cachedClientW || (this.cachedClientW = this.canvas.clientWidth || this.canvas.width)
      ghostPreview(c, selection, aim, W / clientW, frame.viewerTeam)
    }
    if (alarm) {
      c.strokeStyle = '#ff6935'
      c.beginPath()
      c.arc(alarm.x,alarm.y,95*marker,0,Math.PI*2)
      c.stroke()
    }
    if (frame.campaign?.pings?.length) {
      const pulse = 0.55 + 0.45 * Math.sin(frame.tick * 0.28)
      c.save()
      c.lineWidth = 18 * marker
      for (const pg of frame.campaign.pings) {
        c.strokeStyle = pg.color || '#facc15'
        c.globalAlpha = 0.65 + 0.35 * pulse
        c.beginPath()
        c.arc(pg.x, pg.y, (68 + 42 * pulse) * marker, 0, Math.PI * 2)
        c.stroke()
      }
      c.restore()
    }
    if (tacticalPings?.length) {
      c.save()
      for (const tp of tacticalPings) {
        const age = tp.ageSec ?? 0
        const fade = age < 4.2 ? 1 : Math.max(0, 1 - (age - 4.2) / 1.3)
        if (fade <= 0.01) continue
        const tone = tp.kind === 'attack' ? '#ff4d42' : tp.kind === 'defend' ? '#38e8b0' : '#facc15'
        for (const offset of [0, 0.5]) {
          const phase = (age * 1.3 + offset) % 1
          const r = (34 + phase * 145) * marker
          c.strokeStyle = tone
          c.lineWidth = (16 - phase * 7) * marker
          c.globalAlpha = fade * (1 - phase) * 0.92
          c.beginPath()
          c.arc(tp.x, tp.y, r, 0, Math.PI * 2)
          c.stroke()
        }
        // Crisp StarCraft crosshair ticks + sender color core
        const tickIn = 34 * marker
        const tickOut = 66 * marker
        c.strokeStyle = tone
        c.lineWidth = 13 * marker
        c.globalAlpha = fade * 0.95
        c.beginPath()
        c.moveTo(tp.x - tickOut, tp.y); c.lineTo(tp.x - tickIn, tp.y)
        c.moveTo(tp.x + tickIn, tp.y); c.lineTo(tp.x + tickOut, tp.y)
        c.moveTo(tp.x, tp.y - tickOut); c.lineTo(tp.x, tp.y - tickIn)
        c.moveTo(tp.x, tp.y + tickIn); c.lineTo(tp.x, tp.y + tickOut)
        c.stroke()

        c.fillStyle = tp.color || tone
        c.globalAlpha = fade
        c.beginPath()
        c.arc(tp.x, tp.y, 21 * marker, 0, Math.PI * 2)
        c.fill()
      }
      c.restore()
    }
    c.lineWidth = storm?38:12
    c.strokeStyle = '#ffdf9b'
    const inset=storm?32:8
    const x = Math.max(inset,view.x), y = Math.max(inset,view.y)
    c.strokeRect(x,y,Math.min(W-inset,view.x+view.w)-x,Math.min(H-inset,view.y+view.h)-y)
    if (ambush?.searches.length) {
      // This overlay never writes to the fog/exploration layers. Keep the
      // surveyed radius in world units even on a rectangular chart.
      const px = W / Math.max(1, this.canvas.clientWidth)
      c.save()
      c.strokeStyle = '#ff3838'
      c.fillStyle = 'rgba(255,38,38,.20)'
      c.lineWidth = 1.7 * px
      for (const s of ambush.searches) {
        c.globalAlpha = Math.min(1,(s.until-frame.tick) / HZ)
        const dash = Math.PI * s.r / Math.max(4, Math.round(Math.PI * s.r / (3.6 * px)))
        c.setLineDash([dash*1.27,dash*.73])
        c.beginPath()
        c.arc(s.x,s.y,s.r,0,Math.PI*2)
        c.fill()
        c.stroke()
      }
      c.restore()
    }
  }

  dispose(): void {
    this.dragging = false
    this.host.onpointerdown = null
    this.host.onpointermove = null
    this.host.onpointerleave = null
    this.host.onlostpointercapture = null
    this.host.onpointerup = null
    this.host.onpointercancel = null
    this.canvas.width = this.canvas.height = 0
    this.fog.width = this.fog.height = 0
    this.history.width = this.history.height = 0
    this.baseChart.width = this.baseChart.height = 0
    this.tactical.width = this.tactical.height = 0
    if (this.water) {
      this.water.width = this.water.height = 0
      this.water = undefined
    }
    if (this.ridge) {
      this.ridge.width = this.ridge.height = 0
      this.ridge = undefined
    }
  }
}
