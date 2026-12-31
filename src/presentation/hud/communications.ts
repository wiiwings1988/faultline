import {isScHeroKind} from '../../units/sc-hero-catalog.ts'
import {heroPortraits} from './sc-hero-art.generated.ts'
import {isWc3Kind,isWc3Race,WC3_UNIT_SPECS} from '../../units/wc3-catalog.ts'
import {portraitForm, portraitPack, wcPortraitProvider} from '../models/wc3/portrait.mjs'
import {resolveIconUrl, resolveWireframeUrl, treePortraitUrl} from './icons.ts'
import {xenoTreeSpecies} from '../models/wc3/wire-state.ts'
import {defaultWcIcon, factionHud} from './warcraft.ts'
import {presentationRace, type NativeRace} from '../../units/sc2-terran.ts'
import captain from '../../../assets/hud/19/advisor-terran.webp'
import zergAdvisorUrl from '../../../assets/hud/19/advisor-zerg.webp'
import protossAdvisorUrl from '../../../assets/hud/19/advisor-protoss.webp'
import reel from '../../../assets/hud/19/clips.json'
import {D, HZ, type Sc2Race} from '../../domain/shared.ts'
import {isSc2ProtossKind, isSc2ZergKind, sc2RaceForKind} from '../../units/sc2-terran.ts'
import type {ChunkLoaderPort, HudView} from '../../application/contracts.ts'
import {selectedHudEntity, selectedName} from './inspector.ts'
import {RadioPortraits, radioModel, radioStandby} from '../sc2/radio.mjs'
import {RadioSignal} from './radio-signal.ts'

export interface RadioOptions {
  loader: ChunkLoaderPort
  speakingOwner(): number | undefined
}

type Clip = keyof typeof reel.ranges

const ADVISOR_LABELS: Record<NativeRace, string> = {
  terran: '前线通讯',
  zerg: '虫群意志',
  protoss: '卡拉链接',
}

// Hand-timed discrete cel schedules on the 3x3 (9-frame) photorealistic CGI sheets (ZERO alpha cross-fading!):
// Row 0: [0] neutral frontal, [1] blink/meditate, [2] tactical side glance
// Row 1: [3] speech/Khala A,  [4] speech/Khala B, [5] speech/Khala C
// Row 2: [6] alert lean,      [7] fierce command, [8] full psionic/bio surge
const RACIAL_KEYS: Record<Clip, ReadonlyArray<readonly [number, number]>> = {
  idle: [
    [0.00, 0], [1.45, 1], [1.58, 0], [2.90, 2], [3.65, 0],
    [4.85, 1], [4.97, 0], [6.10, 6], [6.75, 0],
  ],
  select: [
    [0.00, 6], [0.16, 3], [0.30, 4], [0.44, 5], [0.58, 3],
    [0.74, 4], [0.90, 3], [1.08, 6], [1.30, 0],
  ],
  ready: [
    [0.00, 6], [0.14, 4], [0.28, 3], [0.42, 5], [0.56, 4],
    [0.72, 3], [0.88, 5], [1.06, 3], [1.26, 1], [1.40, 0],
  ],
  move: [
    [0.00, 2], [0.15, 3], [0.29, 5], [0.43, 4], [0.58, 3],
    [0.74, 5], [0.90, 0], [1.12, 2], [1.34, 0],
  ],
  cast: [
    [0.00, 6], [0.12, 8], [0.38, 7], [0.68, 8], [0.96, 7],
    [1.22, 4], [1.42, 6], [1.62, 0],
  ],
}

const RACIAL_DURATIONS: Record<Clip, number> = {
  idle: 7.40,
  select: 1.48,
  ready: 1.56,
  move: 1.50,
  cast: 1.78,
}

function resolveHudRace(v: HudView): NativeRace {
  if (v.scenario !== 'sc2') return 'terran'
  if (v.frame.playerRace) return presentationRace(v.frame.playerRace)
  if (v.playerRace) return presentationRace(v.playerRace)
  const selfTeam = v.frame.viewerTeam ?? 0
  const allies = v.frame.entities.filter(e => e.team === selfTeam)
  if (allies.some(e => isSc2ZergKind(e.kind))) return 'zerg'
  if (allies.some(e => isSc2ProtossKind(e.kind))) return 'protoss'
  return 'terran'
}

/**
 * V19 Racial Comms / Advisor monitor (Terran Captain, Zerg Bio-Neural Adjutant, Protoss High Executor).
 * Uses discrete frame-stepped photorealistic CGI cels (never alpha cross-fading) + damped breathing & CRT/optical pass.
 */
export class Communications {
  private terranAtlas = new Image()
  private zergAtlas?: HTMLImageElement
  private protossAtlas?: HTMLImageElement
  private index = -1
  private since = 0
  private clip: Clip = 'idle'
  private last = ''
  private signal = ''
  private lastRace: Sc2Race = 'terran'
  private lastRacialTime = -1
  private ctx: CanvasRenderingContext2D

  private readoutEl: HTMLElement | null
  private portraits?: RadioPortraits
  private insetArt = ''
  private previousTick = -1
  private displayTime = 0
  private poseTime = 0

  constructor(canvas: HTMLCanvasElement, private readonly radio?: RadioOptions) {
    canvas.width = canvas.height = reel.S
    this.ctx = canvas.getContext('2d')!
    this.readoutEl = canvas.closest('.radio')?.querySelector<HTMLElement>('.readout') ?? null
    this.terranAtlas.src = captain
  }

  private ensureRacialAtlas(race: 'zerg' | 'protoss'): HTMLImageElement {
    if (race === 'zerg') {
      if (!this.zergAtlas) {
        this.zergAtlas = new Image()
        this.zergAtlas.onload = () => { this.lastRacialTime = -1 }
        this.zergAtlas.src = zergAdvisorUrl
      }
      return this.zergAtlas
    }
    if (!this.protossAtlas) {
      this.protossAtlas = new Image()
      this.protossAtlas.onload = () => { this.lastRacialTime = -1 }
      this.protossAtlas.src = protossAdvisorUrl
    }
    return this.protossAtlas
  }

  render(v: HudView, frameSeconds?: number): void {
    const newSnapshot = v.frame.tick !== this.previousTick
    if (v.scenario === 'sc2') {
      // The HUD gets every display frame, including frames that share a
      // snapshot. Keep spoken replies at playback speed even in fast games.
      const tick = v.frame.tick
      if (frameSeconds === undefined || tick < this.previousTick || this.previousTick < 0) {
        // Manual stepping and the pre-reveal paint have no display delta.
        this.displayTime = this.poseTime = tick / HZ
      } else if (v.playing && !v.modal && v.frame.winner === null && !document.hidden) {
        this.displayTime += frameSeconds
        this.poseTime += frameSeconds * v.speed
      }
      this.previousTick = tick
      if (this.radio) {
        this.renderSelection(v, this.radio)
        if (newSnapshot && (tick===0 || tick%5===0)) this.prepareTraining(v,this.radio)
        return
      }
      const unit = selectedHudEntity(v)
      if (unit ? isWc3Kind(unit.kind) || isScHeroKind(unit.kind) : defaultWcIcon(v.frame.playerRace ?? v.playerRace ?? 'terran')) {
        this.renderSelection(v)
        return
      }
    } else this.previousTick = -1
    if (this.ctx.canvas.hidden) {
      this.insetArt = ''
      delete this.ctx.canvas.parentElement!.dataset.fantasyPortrait
      if (this.readoutEl) delete this.readoutEl.dataset.tip
      this.portraits?.render(undefined)
      this.ctx.canvas.hidden = false
      this.ctx.canvas.parentElement!.style.removeProperty('background-image')
      this.index = this.lastRacialTime = -1
    }
    const {frame, selection} = v
    const race = resolveHudRace(v)
    if (race !== this.lastRace) {
      this.lastRace = race
      this.index = -1
      this.lastRacialTime = -1
    }
    const label = ADVISOR_LABELS[race]
    if (this.readoutEl && this.readoutEl.textContent !== label) {
      this.readoutEl.textContent = label
    }

    // In the atlas fallback, advance breathing and lens response between
    // snapshots. Keep authored cel holds and the training timeline intact.
    const tick = v.scenario === 'sc2' && frameSeconds !== undefined ? this.poseTime * HZ : frame.tick
    const ids = selection.map(e => e.id).join(',')
    const signal = selection.some(e => !e.team && (e.firebat?.mode === 'push' || e.stimmed || e.order === 'attack'))
      ? 'cast'
      : selection.some(e => !e.team && (e.moving || e.order === 'harvest'))
        ? 'move'
        : ''
    const clip = ids !== this.last
      ? 'select'
      : signal !== this.signal && signal
        ? signal
        : newSnapshot && frame.fx.some(event => !event.team && event.type === 'ready')
          ? 'ready'
          : undefined

    if (!tick || this.since > tick) {
      this.since = 0
      this.clip = 'idle'
    } else if (clip && (clip !== 'ready' || tick - this.since >= HZ)) {
      this.clip = clip
      this.since = tick
      this.lastRacialTime = -1
    }
    this.last = ids
    this.signal = signal

    if (race !== 'terran') {
      this.renderRacialAdvisor(race, tick)
      return
    }

    let [base, count] = reel.ranges[this.clip]
    let offset = Math.floor((tick - this.since) * reel.fps / HZ)
    if (this.clip !== 'idle' && offset >= count) {
      this.since += count * HZ / reel.fps
      offset -= count
      this.clip = 'idle'
      ;[base, count] = reel.ranges.idle
    }
    const i = base + offset % count
    if (i === this.index || !this.terranAtlas.naturalWidth) return
    this.index = i
    const {S, cols} = reel
    this.ctx.drawImage(this.terranAtlas, i % cols * S + 1, Math.floor(i / cols) * S + 1, S - 2, S - 2, 0, 0, S, S)
  }

  private prepareTraining(v: HudView,radio: RadioOptions) {
    const frame=v.frame
    const race=frame.playerRace ?? v.playerRace
    if (!race || isWc3Race(race) || frame.campaign?.missionId?.startsWith('wc3_ugc:')) return
    const host=this.ctx.canvas.parentElement!
    const screen=this.portraits ??= new RadioPortraits(host,radio.loader,new RadioSignal(host))
    screen.prepare(radioModel('',true,race),race)
    const worker=race==='terran'?'sc2_scv':race==='zerg'?'sc2_drone':'sc2_probe'
    screen.prepare(radioModel(worker,false,race),race)
    for (const entity of frame.entities) {
      if (entity.team!==(frame.viewerTeam ?? 0) || entity.ugcModel || (!entity.queue?.length && !entity.reactorJob)) continue
      for (const kind of [entity.queue?.[0],entity.reactorJob]) {
        if (!kind?.startsWith('sc2_')) continue
        const faction=sc2RaceForKind(kind)
        screen.prepare(radioModel(kind,false,faction),faction)
      }
    }
  }

  private renderSelection(v: HudView, radio?: RadioOptions): void {
    const canvas = this.ctx.canvas
    const host = canvas.parentElement!
    const e = selectedHudEntity(v)
    const viewer = v.frame.viewerTeam ?? 0
    const faction = v.frame.playerRace ?? v.playerRace ?? 'terran'
    const kind = e ? (e.heroView?.polymorph ?? (e.resource?.appearance === 'goldMine' ? 'wc3_ngol' : e.kind))
      : defaultWcIcon(faction)
    const wc = kind && isWc3Kind(kind) ? kind : undefined
    const race = wc ? WC3_UNIT_SPECS[wc].race ?? (isWc3Race(faction) ? faction : 'wc_human')
      : e ? sc2RaceForKind(e.kind) : faction
    const officer = kind && isScHeroKind(kind) ? kind : undefined
    const key = wc ? portraitPack(wc) : officer ?? (e && radioModel(e.kind, D[e.kind].building, race))
    const roster = v.frame.rosterMode ?? v.rosterMode
    const label = e ? selectedName(e, roster) : factionHud(faction)?.hall ?? ''
    if (this.readoutEl && this.readoutEl.textContent !== label) {
      this.readoutEl.textContent = label
      if (label) this.readoutEl.dataset.tip = label
      else delete this.readoutEl.dataset.tip
    }
    // Retain the correct unit's art during asynchronous loading or if local
    // media is absent. The live receiver completely covers it on first paint.
    const treeArt = treePortraitUrl(e)
    const treeIdentity = treeArt && e
      ? `tree:${e.resource?.treeStyle ?? 'classic'}:${xenoTreeSpecies(e, 3)}`
      : undefined
    const identity = treeIdentity ?? wc ?? officer ?? 'standby'
    if (!canvas.hidden || this.insetArt !== identity) {
      canvas.hidden = true
      this.insetArt = identity
      const art = treeArt ?? (wc ? resolveIconUrl(wc) ?? resolveWireframeUrl(wc) : officer ? heroPortraits[officer] : radioStandby)
      host.style.backgroundImage = art ? 'url(' + art + ')' : 'none'
      host.toggleAttribute('data-fantasy-portrait', !!(wc || treeArt))
    }
    if (!radio || !key) {
      this.portraits?.render(undefined)
      return
    }
    const owner = radio.speakingOwner()
    const speaking = !!e && owner !== undefined && e.team === viewer && !v.muted &&
      (e.id === owner || v.selection.some(u => u.id === owner && u.kind === e.kind && u.team === e.team))
    const screen = this.portraits ??= new RadioPortraits(host, radio.loader, new RadioSignal(host))
    screen.render({
      key, race, label, id: e?.id ?? -1, team: e?.team ?? viewer, speaking,
      time: this.displayTime, poseTime: this.poseTime,
      followDisplay:!wc || (!!e && WC3_UNIT_SPECS[wc].building),
      kind: wc, form: wc ? portraitForm(wc,e) : undefined, provider: wc ? wcPortraitProvider : undefined,
      visor: e?.kind === 'sc2_viking_fighter' || e?.kind === 'sc2_hellbat' ||
        e?.kind === 'sc2_liberator_ag' || (e?.kind === 'sc2_banshee' && e.cloaked),
    })
  }

  private renderRacialAdvisor(race: 'zerg' | 'protoss', tick: number): void {
    const img = this.ensureRacialAtlas(race)
    if (!img.naturalWidth) return

    let age = (tick - this.since) / HZ
    if (this.clip !== 'idle' && age >= RACIAL_DURATIONS[this.clip]) {
      this.clip = 'idle'
      this.since = tick
      age = 0
    }
    if (tick === this.lastRacialTime) return
    this.lastRacialTime = tick

    const localT = this.clip === 'idle' ? age % RACIAL_DURATIONS.idle : age
    const schedule = RACIAL_KEYS[this.clip]
    let cel = schedule[0][1]
    for (let i = 0; i < schedule.length; i++) {
      if (localT >= schedule[i][0]) cel = schedule[i][1]
      else break
    }

    const S = reel.S // 160
    const cellW = img.naturalWidth / 3
    const cellH = img.naturalHeight / 3
    const cx = (cel % 3) * cellW
    const cy = Math.floor(cel / 3) * cellH

    // Fixed focal plane with tiny overscan breathing (matching V19 `comms-painter.mjs`)
    const clock = tick / HZ
    const breathing = Math.sin(clock * 2.42 - 0.68) + 0.22 * Math.sin(clock * 4.84)
    const kick = this.clip === 'cast' ? Math.exp(-(((age - 0.14) / 0.09) ** 2)) : 0
    const ox = 0.85 * Math.sin(2.9 * clock) - kick * 1.8
    const oy = 1.35 * breathing + kick * 1.6
    const pad = cellW * 0.032

    const ctx = this.ctx
    ctx.save()
    ctx.fillStyle = race === 'zerg' ? '#050303' : '#02060b'
    ctx.fillRect(0, 0, S, S)

    ctx.drawImage(
      img,
      cx + pad - ox,
      cy + pad - oy,
      cellW - pad * 2,
      cellH - pad * 2,
      0,
      0,
      S,
      S,
    )

    // Subtle console-monitor optical lens pass (ties portrait cleanly into `.radio .glass`)
    const isActive = this.clip !== 'idle'
    ctx.globalCompositeOperation = 'screen'
    if (race === 'zerg') {
      const glow = (this.clip === 'cast' ? 0.20 : isActive ? 0.11 : 0.05) + 0.025 * Math.sin(clock * 3.2)
      const g = ctx.createRadialGradient(S * 0.5, S * 0.44, 6, S * 0.5, S * 0.5, S * 0.62)
      g.addColorStop(0, `rgba(232, 142, 56, ${glow})`)
      g.addColorStop(1, 'rgba(20, 6, 4, 0)')
      ctx.fillStyle = g
      ctx.fillRect(0, 0, S, S)
    } else {
      const glow = (this.clip === 'cast' ? 0.22 : isActive ? 0.12 : 0.05) + 0.025 * Math.sin(clock * 3.6)
      const g = ctx.createRadialGradient(S * 0.5, S * 0.42, 6, S * 0.5, S * 0.5, S * 0.62)
      g.addColorStop(0, `rgba(116, 214, 248, ${glow})`)
      g.addColorStop(1, 'rgba(4, 14, 26, 0)')
      ctx.fillStyle = g
      ctx.fillRect(0, 0, S, S)
    }

    // Recessed monitor corner falloff & subtle 3px micro-scanline matching Terran `captain.jpg` monitor feel
    ctx.globalCompositeOperation = 'source-over'
    ctx.fillStyle = 'rgba(2, 5, 7, 0.14)'
    for (let y = 1; y < S; y += 3) ctx.fillRect(0, y, S, 1)

    const falloff = ctx.createRadialGradient(S * 0.5, S * 0.46, S * 0.30, S * 0.5, S * 0.5, S * 0.76)
    falloff.addColorStop(0, 'rgba(0, 0, 0, 0)')
    falloff.addColorStop(1, race === 'zerg' ? 'rgba(8, 3, 4, 0.64)' : 'rgba(2, 6, 13, 0.62)')
    ctx.fillStyle = falloff
    ctx.fillRect(0, 0, S, S)

    ctx.restore()
  }

  dispose(): void {
    this.portraits?.dispose()
    this.terranAtlas.src = ''
    if (this.zergAtlas) {
      this.zergAtlas.src = ''
      this.zergAtlas = undefined
    }
    if (this.protossAtlas) {
      this.protossAtlas.src = ''
      this.protossAtlas = undefined
    }
    this.ctx.canvas.width = 0
    this.ctx.canvas.height = 0
  }
}
