import type { CampaignFrame, VoiceLang } from '../../domain/shared.ts'
import type { ChunkLoaderPort } from '../../application/contracts.ts'
import { wc3UgcAssets } from '../wc3-ugc/asset-pool.ts'

export type WorldProjector = (x: number, y: number, h?: number) => {x: number, y: number, visible?: boolean} | null

/**
 * Generic in-match Campaign HUD overlay (objectives, transmission portraits + subtitles + voice,
 * countdown timers, 3D projected TextTags, BossBar, Mercenary calldown bar, Checkpoint Save/Load,
 * mission banners, tactical tips, autosave toast, full-screen cinematic fade,
 * event SFX / soundtrack, and Campaign Victory/Defeat scoreboard with achievements).
 * Activated only when `frame.campaign` is present; zero impact on melee/training matches.
 */
export class CampaignHud {
  private readonly root: HTMLElement
  private readonly fadeEl: HTMLElement
  private readonly textTagsEl: HTMLElement
  private readonly objectivesEl: HTMLElement
  private readonly checkpointBarEl: HTMLElement
  private readonly bossBarEl: HTMLElement
  private readonly timersEl: HTMLElement
  private readonly mercBarEl: HTMLElement
  private readonly bannerEl: HTMLElement
  private readonly tipEl: HTMLElement
  private readonly autosaveEl: HTMLElement
  private readonly transEl: HTMLElement
  private readonly transPortraitImg: HTMLImageElement
  private readonly transPortraitWrap: HTMLElement
  private readonly transSpeakerEl: HTMLElement
  private readonly transTextEl: HTMLElement
  private readonly cinemaTopEl: HTMLElement
  private readonly cinemaBotEl: HTMLElement
  private readonly skipBtn: HTMLButtonElement
  private readonly ugcBoardEl: HTMLElement
  private readonly ugcDialogEl: HTMLElement
  private readonly outcomeEl: HTMLElement

  private voiceBank: Record<string, string> = {}
  private portraitBank: Record<string, string> = {}
  private sfxBank: Record<string, string> = {}
  private musicBank: Record<string, string> = {}
  private mediaLoaded = false
  private loadedVoicePack = ''

  private lastTransSeq = -1
  private lastBannerSeq = -1
  private lastTipSeq = -1
  private lastAutosaveSeq = -1
  private lastFadeSeq = -1
  private lastOutcomeSig = ''
  private lastObjSig = ''
  private lastMercSig = ''
  private lastCpSig = ''
  private lastDialogSig = ''
  private lastBoardSig = ''
  private ugcOutcomeDismissed = false
  private ugcBoardExpandedOverride: boolean | null = null
  private seenSfxSeq = 0
  private currentTrack = ''

  private bannerUntil = 0
  private tipUntil = 0
  private autosaveUntil = 0

  private audioEl: HTMLAudioElement | null = null
  private musicEl: HTMLAudioElement | null = null
  private synthCtx: AudioContext | null = null
  private musicAllowed = false
  private musicTarget = .115
  private lastMusicAt = 0
  private muted = false

  constructor(
    host: HTMLElement,
    private readonly onSkipCinematic?: () => void,
    private readonly chunkLoader?: ChunkLoaderPort,
    private readonly onAction?: (id: string) => void,
    private readonly projectWorld?: WorldProjector,
  ) {
    const wrap = document.createElement('div')
    wrap.className = 'campaign-hud'
    wrap.hidden = true
    wrap.innerHTML = `
      <div class="camp-fade-curtain" style="opacity:0"></div>
      <div class="camp-text-tags" aria-hidden="true"></div>
      <div class="camp-cinema-bar camp-cinema-top" hidden></div>
      <div class="camp-cinema-bar camp-cinema-bot" hidden>
        <button type="button" class="camp-skip-btn" hidden>按 Esc 跳过过场</button>
      </div>
      <div class="camp-left-stack">
        <aside class="camp-objectives" aria-label="战役目标" hidden></aside>
        <div class="camp-checkpoint-bar" hidden></div>
      </div>
      <div class="camp-boss-bar" hidden></div>
      <div class="camp-timers" hidden></div>
      <div class="camp-merc-bar" aria-label="雇佣兵增援" hidden></div>
      <div class="camp-banner" role="status" hidden></div>
      <aside class="camp-tip-toast" role="note" hidden></aside>
      <div class="camp-autosave-toast" role="status" hidden></div>
      <section class="camp-transmission" aria-live="polite" hidden>
        <div class="camp-trans-portrait" hidden>
          <img class="camp-trans-img" alt="">
          <span class="camp-trans-scan"></span>
        </div>
        <div class="camp-trans-body">
          <div class="camp-trans-head">
            <span class="camp-trans-dot"></span>
            <strong class="camp-trans-speaker"></strong>
            <span class="camp-trans-wave" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
          </div>
          <p class="camp-trans-text"></p>
        </div>
      </section>
      <aside class="camp-ugc-board" aria-label="战况面板" hidden></aside>
      <div class="camp-ugc-dialog-overlay" role="dialog" aria-modal="true" hidden></div>
      <div class="camp-outcome-overlay" role="dialog" aria-modal="true" hidden></div>
    `
    host.appendChild(wrap)
    this.root = wrap
    this.fadeEl = wrap.querySelector('.camp-fade-curtain')!
    this.textTagsEl = wrap.querySelector('.camp-text-tags')!
    this.objectivesEl = wrap.querySelector('.camp-objectives')!
    this.checkpointBarEl = wrap.querySelector('.camp-checkpoint-bar')!
    this.bossBarEl = wrap.querySelector('.camp-boss-bar')!
    this.timersEl = wrap.querySelector('.camp-timers')!
    this.mercBarEl = wrap.querySelector('.camp-merc-bar')!
    this.bannerEl = wrap.querySelector('.camp-banner')!
    this.tipEl = wrap.querySelector('.camp-tip-toast')!
    this.autosaveEl = wrap.querySelector('.camp-autosave-toast')!
    this.transEl = wrap.querySelector('.camp-transmission')!
    this.transPortraitWrap = wrap.querySelector('.camp-trans-portrait')!
    this.transPortraitImg = wrap.querySelector('.camp-trans-img')!
    this.transSpeakerEl = wrap.querySelector('.camp-trans-speaker')!
    this.transTextEl = wrap.querySelector('.camp-trans-text')!
    this.cinemaTopEl = wrap.querySelector('.camp-cinema-top')!
    this.cinemaBotEl = wrap.querySelector('.camp-cinema-bot')!
    this.skipBtn = wrap.querySelector('.camp-skip-btn')!
    this.ugcBoardEl = wrap.querySelector('.camp-ugc-board')!
    this.ugcDialogEl = wrap.querySelector('.camp-ugc-dialog-overlay')!
    this.outcomeEl = wrap.querySelector('.camp-outcome-overlay')!

    this.skipBtn.addEventListener('click', e => {
      e.stopPropagation()
      this.onSkipCinematic?.()
    })
    const bindActionClick = (el: HTMLElement) => {
      el.addEventListener('pointerdown', e => {
        if ((e.target as Element).closest('[data-camp-action],[data-camp-dismiss]')) e.stopPropagation()
      })
      el.addEventListener('click', e => {
        const dismissBtn = (e.target as Element).closest<HTMLButtonElement>('[data-camp-dismiss]')
        if (dismissBtn) {
          e.stopPropagation()
          this.ugcOutcomeDismissed = true
          this.outcomeEl.hidden = true
          return
        }
        const btn = (e.target as Element).closest<HTMLButtonElement>('[data-camp-action]')
        if (!btn || btn.disabled) return
        e.stopPropagation()
        const act = btn.dataset.campAction
        if (act) this.onAction?.(act)
      })
    }
    bindActionClick(this.outcomeEl)
    bindActionClick(this.checkpointBarEl)
    bindActionClick(this.mercBarEl)
    bindActionClick(this.ugcDialogEl)
    this.ugcBoardEl.addEventListener('pointerdown', e => {
      if ((e.target as Element).closest('[data-ugc-board-toggle]')) e.stopPropagation()
    })
    this.ugcBoardEl.addEventListener('click', e => {
      if (!(e.target as Element).closest('[data-ugc-board-toggle]')) return
      e.stopPropagation()
      const currentlyHidden = !this.ugcBoardEl.querySelector('.camp-ugc-board-table')
      this.ugcBoardExpandedOverride = currentlyHidden
      this.lastBoardSig = ''
    })
  }

  private ensureSharedMedia(): void {
    if (this.mediaLoaded || !this.chunkLoader?.loadModule) return
    this.mediaLoaded = true
    const loadMap = async (path: string): Promise<Record<string, string>> => {
      try {
        const mod = await this.chunkLoader!.loadModule!<{default?: Record<string, string>}>(path)
        return mod?.default ?? (mod as unknown as Record<string, string>) ?? {}
      } catch {
        return {}
      }
    }
    void loadMap('campaign-dlc:portraits').then(m => {
      this.portraitBank = m
      const key = this.transPortraitImg.dataset.pkey
      if (key && m[key]) {
        this.transPortraitImg.src = m[key]
        this.transPortraitWrap.hidden = false
      }
    })
    void loadMap('campaign-dlc:sfx').then(m => {
      this.sfxBank = m
    })
    void loadMap('campaign-dlc:music').then(m => {
      this.musicBank = m
      if (this.currentTrack && !this.muted) this.startMusicTrack(this.currentTrack)
    })
  }

  async loadVoicePack(packPath: string | undefined): Promise<void> {
    this.ensureSharedMedia()
    if (!packPath || packPath === this.loadedVoicePack || !this.chunkLoader?.loadModule) return
    this.loadedVoicePack = packPath
    try {
      const mod = await this.chunkLoader.loadModule<{default?: Record<string, string>}>(packPath)
      this.voiceBank = mod?.default ?? (mod as unknown as Record<string, string>) ?? {}
    } catch {
      this.voiceBank = {}
    }
  }

  setVoiceBank(bank: Record<string, string>): void {
    this.voiceBank = bank
  }

  private playVoiceClip(soundKey?: string): void {
    if (this.audioEl) {
      this.audioEl.pause()
      this.audioEl = null
    }
    if (!soundKey || this.muted) return
    const url = this.voiceBank[soundKey]
    if (!url) return
    try {
      const el = new Audio(url)
      el.volume = 0.88
      this.audioEl = el
      void el.play().catch(() => {})
    } catch { /* audio autoplay guard */ }
  }

  private playEventSfx(key: string, volume = 1, pitch = 1): void {
    if (this.muted || !key) return
    const ugcUrl = wc3UgcAssets.resolveAudioUrl(key)
    const url = ugcUrl ?? this.sfxBank[key] ?? this.voiceBank[key]
    if (url) {
      try {
        const el = new Audio(url)
        el.volume = Math.max(0.05, Math.min(1, 0.68 * volume))
        if (Number.isFinite(pitch) && pitch > 0.25 && pitch < 4 && Math.abs(pitch - 1) > 0.01) {
          el.playbackRate = pitch
        }
        void el.play().catch(() => {})
      } catch { /* autoplay guard */ }
      return
    }
    this.playStandardWc3InterfaceCue(key, volume)
  }

  private playStandardWc3InterfaceCue(key: string, volume = 1): void {
    if (typeof AudioContext === 'undefined') return
    const lower = key.toLowerCase()
    let notes: readonly number[] | undefined
    if (lower.includes('questcompleted') || lower.includes('goodjob') || lower.includes('rescue')) {
      notes = [523.25, 659.25, 783.99]
    } else if (lower.includes('questnew') || lower.includes('questdiscovered') || lower.includes('questlog')) {
      notes = [440, 554.37]
    } else if (lower.includes('questfailed') || lower.includes('warning') || lower.includes('error')) {
      notes = [311.13, 233.08]
    } else if (lower.includes('hint') || lower.includes('secret') || lower.includes('itemreceived')) {
      notes = [587.33, 880]
    }
    if (!notes) return
    try {
      this.synthCtx ??= new AudioContext()
      const ctx = this.synthCtx
      if (ctx.state === 'suspended') void ctx.resume().catch(() => {})
      if (ctx.state !== 'running') return
      const t0 = ctx.currentTime
      const peak = Math.max(0.02, Math.min(0.16, 0.11 * volume))
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator()
        const gain = ctx.createGain()
        osc.type = 'triangle'
        osc.frequency.setValueAtTime(freq, t0 + idx * 0.085)
        gain.gain.setValueAtTime(0.0001, t0 + idx * 0.085)
        gain.gain.exponentialRampToValueAtTime(peak, t0 + idx * 0.085 + 0.015)
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + idx * 0.085 + 0.24)
        osc.connect(gain)
        gain.connect(ctx.destination)
        osc.start(t0 + idx * 0.085)
        osc.stop(t0 + idx * 0.085 + 0.25)
      })
    } catch { /* ignore headless/locked WebAudio */ }
  }

  private startMusicTrack(track: string): void {
    if (this.musicEl) {
      this.musicEl.pause()
      this.musicEl = null
    }
    if (!track || track === '__stop__' || this.muted || !this.musicAllowed) return
    const ugcUrl = wc3UgcAssets.resolveAudioUrl(track)
    const url = ugcUrl ?? this.musicBank[track]
    if (!url) return
    try {
      const el = new Audio(url)
      el.loop = Boolean(ugcUrl) || track === 'terran_main'
      el.volume = 0
      this.musicEl = el
      void el.play().catch(() => {
        // A rejected or unavailable mission cue leaves space for the
        // normal race soundtrack. A newer cue may already own the player.
        if (this.musicEl === el) this.musicEl = null
      })
    } catch { /* autoplay guard */ }
  }

  get hasMusic(): boolean { return !!this.musicEl }

  /** A campaign can render several HUD frames while the loader still covers
   * the stage. Only the revealed, active battlefield can start its score. */
  setMusicPlayback(allowed: boolean, ducked = false): void {
    const enable = allowed && !this.muted
    if (!enable) {
      this.musicAllowed = false
      this.musicEl?.pause()
      this.musicEl = null
      return
    }
    const now = performance.now()
    if (!this.musicAllowed) {
      this.musicAllowed = true
      this.lastMusicAt = now
      if (this.currentTrack) this.startMusicTrack(this.currentTrack)
    }
    this.musicTarget = ducked ? .045 : .115
    if (this.musicEl) {
      const decay = Math.exp(-(now - this.lastMusicAt) / (ducked ? 45 : 430))
      this.musicEl.volume = this.musicTarget + (this.musicEl.volume - this.musicTarget) * decay
    }
    this.lastMusicAt = now
  }

  private stopAllAudio(): void {
    if (this.audioEl) {
      this.audioEl.pause()
      this.audioEl = null
    }
    if (this.musicEl) {
      this.musicEl.pause()
      this.musicEl = null
    }
  }

  render(camp: CampaignFrame | undefined, muted: boolean, _lang?: VoiceLang): void {
    this.muted = muted
    if (muted) {
      this.stopAllAudio()
    }
    if (!camp) {
      if (!this.root.hidden) {
        this.root.hidden = true
        this.stopAllAudio()
        this.lastTransSeq = -1
        this.lastBannerSeq = -1
        this.lastTipSeq = -1
        this.lastAutosaveSeq = -1
        this.lastFadeSeq = -1
        this.lastOutcomeSig = ''
        this.lastObjSig = ''
        this.lastMercSig = ''
        this.lastCpSig = ''
        this.lastDialogSig = ''
        this.lastBoardSig = ''
        this.ugcOutcomeDismissed = false
        this.ugcBoardExpandedOverride = null
        this.seenSfxSeq = 0
        this.currentTrack = ''
        this.mediaLoaded = false
        this.loadedVoicePack = ''
        this.textTagsEl.replaceChildren()
        this.fadeEl.style.transitionDuration = '0s'
        this.fadeEl.style.opacity = '0'
        this.ugcBoardEl.hidden = true
        this.ugcDialogEl.hidden = true
        this.outcomeEl.hidden = true
      }
      return
    }
    this.ensureSharedMedia()
    if (this.root.hidden) this.root.hidden = false
    const now = performance.now()

    // 0. Full-screen CinematicFade / WC3 CineFilter curtain
    if (camp.fade && camp.fade.seq !== this.lastFadeSeq) {
      this.lastFadeSeq = camp.fade.seq
      const targetColor = camp.fade.color || '#000000'
      if (camp.fade.startAlpha !== undefined) {
        this.fadeEl.style.transitionDuration = '0s'
        this.fadeEl.style.backgroundColor = camp.fade.startColor || targetColor
        this.fadeEl.style.opacity = String(Math.max(0, Math.min(1, camp.fade.startAlpha)))
        void this.fadeEl.offsetHeight
      }
      this.fadeEl.style.backgroundColor = targetColor
      this.fadeEl.style.transitionDuration = `${Math.max(0, camp.fade.durationSec).toFixed(2)}s`
      this.fadeEl.style.opacity = String(Math.max(0, Math.min(1, camp.fade.alpha)))
    }

    // 1. Cinematic letterbox
    this.cinemaTopEl.hidden = !camp.cinematic
    this.cinemaBotEl.hidden = !camp.cinematic
    this.skipBtn.hidden = !(camp.cinematic && camp.cinematicSkippable)

    // 2. Objectives panel
    const objSig = camp.objectives.map(o => `${o.id}:${o.state}:${o.primary ? 1 : 0}:${o.title}`).join('|')
    if (objSig !== this.lastObjSig) {
      this.lastObjSig = objSig
      if (camp.objectives.length === 0) {
        this.objectivesEl.hidden = true
      } else {
        this.objectivesEl.hidden = false
        const prim = camp.objectives.filter(o => o.primary)
        const bonus = camp.objectives.filter(o => !o.primary)
        const renderItem = (o: CampaignFrame['objectives'][number]) => {
          const icon = o.state === 'completed' ? '✓' : o.state === 'failed' ? '✕' : '◆'
          const cls = `camp-obj-item camp-obj-${o.state}`
          return `<div class="${cls}"><span class="camp-obj-mark">${icon}</span><span>${escapeHtml(o.title)}</span></div>`
        }
        let html = `<div class="camp-obj-head">${escapeHtml(camp.title)}</div>`
        if (prim.length) {
          html += `<div class="camp-obj-sec">主要目标</div>` + prim.map(renderItem).join('')
        }
        if (bonus.length) {
          html += `<div class="camp-obj-sec bonus">奖励目标</div>` + bonus.map(renderItem).join('')
        }
        this.objectivesEl.innerHTML = html
      }
    }

    // 3. Countdown timers & BossBar & Checkpoint bar & Mercenary Calldown
    if (camp.timers.length === 0) {
      this.timersEl.hidden = true
    } else {
      this.timersEl.hidden = false
      this.timersEl.innerHTML = camp.timers.map(t => {
        const m = Math.floor(t.remainingSec / 60)
        const s = String(t.remainingSec % 60).padStart(2, '0')
        return `<div class="camp-timer-pill"><span>${escapeHtml(t.title)}</span><b>${m}:${s}</b></div>`
      }).join('')
    }

    if (camp.bossBar) {
      const pct = Math.max(0, Math.min(100, Math.round((camp.bossBar.value / Math.max(1, camp.bossBar.max)) * 100)))
      this.bossBarEl.hidden = false
      this.bossBarEl.innerHTML = `<div class="camp-boss-head"><span>${escapeHtml(camp.bossBar.title)}</span><b>${pct}%</b></div><div class="camp-boss-track"><i style="width:${pct}%"></i></div>`
    } else {
      this.bossBarEl.hidden = true
    }

    const isWc3Ugc = camp.missionId.startsWith('wc3_ugc:')
    const cpSig = `${isWc3Ugc ? 1 : 0}:${camp.cinematic ? 1 : 0}:${camp.hasCheckpoint ? 1 : 0}`
    if (cpSig !== this.lastCpSig) {
      this.lastCpSig = cpSig
      if (camp.cinematic || isWc3Ugc) {
        this.checkpointBarEl.hidden = true
      } else {
        this.checkpointBarEl.hidden = false
        this.checkpointBarEl.innerHTML =
          `<button type="button" class="camp-cp-btn" data-camp-action="camp-save">保存检查点</button>` +
          (camp.hasCheckpoint ? `<button type="button" class="camp-cp-btn" data-camp-action="camp-load">读取检查点</button>` : '')
      }
    }

    // 3a. Warcraft III UGC Modal Dialog & Multiboard
    const dlg = camp.dialog
    const dlgSig = dlg ? `${dlg.id}:${dlg.title}:${dlg.buttons.map(b => `${b.id}:${b.label}`).join('|')}` : ''
    if (dlgSig !== this.lastDialogSig) {
      this.lastDialogSig = dlgSig
      if (!dlg) {
        this.ugcDialogEl.hidden = true
      } else {
        this.ugcDialogEl.hidden = false
        this.ugcDialogEl.innerHTML = `
          <div class="camp-ugc-dialog">
            <div class="camp-ugc-dialog-title">${formatWc3Text(dlg.title)}</div>
            <div class="camp-ugc-dialog-buttons">
              ${dlg.buttons.map(b => `<button type="button" class="camp-ugc-dialog-btn" data-camp-action="camp-merc:ugc:dialog:${dlg.id}:${b.id}">${formatWc3Text(b.label)}</button>`).join('')}
            </div>
          </div>
        `
      }
    }

    const brd = camp.board
    const effectiveMin = brd
      ? (this.ugcBoardExpandedOverride !== null ? !this.ugcBoardExpandedOverride : Boolean(brd.minimized))
      : true
    const brdSig = brd ? `${brd.title}:${effectiveMin ? 1 : 0}:${brd.rows.map(r => r.map(c => c.text).join('\t')).join('\n')}` : ''
    if (brdSig !== this.lastBoardSig) {
      this.lastBoardSig = brdSig
      if (!brd || !brd.rows.length) {
        this.ugcBoardEl.hidden = true
      } else {
        this.ugcBoardEl.hidden = false
        const bodyHtml = effectiveMin ? '' : `<table class="camp-ugc-board-table"><tbody>${
          brd.rows.map(row => `<tr>${row.map(c => `<td>${formatWc3Text(c.text)}</td>`).join('')}</tr>`).join('')
        }</tbody></table>`
        const toggleHint = effectiveMin ? ' ▾' : ' ▴'
        this.ugcBoardEl.innerHTML = `<div class="camp-ugc-board-head" data-ugc-board-toggle="1" style="cursor:pointer" title="点击展开或收起战况统计板">${formatWc3Text(brd.title)}${toggleHint}</div>${bodyHtml}`
      }
    }

    const mercs = camp.mercs ?? []
    const mercSig = camp.cinematic ? '' : mercs.map(m => `${m.id}:${m.cooldownSec}:${m.ready ? 1 : 0}`).join('|')
    if (mercSig !== this.lastMercSig) {
      this.lastMercSig = mercSig
      if (!mercs.length || camp.cinematic) {
        this.mercBarEl.hidden = true
      } else {
        this.mercBarEl.hidden = false
        this.mercBarEl.innerHTML = `<div class="camp-merc-title">雇佣兵空投</div>` + mercs.map(m => {
          const sub = m.cooldownSec > 0 ? `冷却 ${m.cooldownSec}s` : `${m.cost} 晶矿`
          return `<button type="button" class="camp-merc-btn" data-camp-action="camp-merc:${escapeHtml(m.id)}" ${m.ready ? '' : 'disabled'}><strong>${escapeHtml(m.name)}</strong><span>${sub}</span></button>`
        }).join('')
      }
    }

    // 3b. 3D World TextTags projected onto screen
    if (camp.textTags?.length && this.projectWorld && !camp.cinematic) {
      const vw = window.innerWidth || 1280
      const vh = window.innerHeight || 720
      const parts: string[] = []
      for (const tag of camp.textTags) {
        const pt = this.projectWorld(tag.x, tag.y, 38)
        if (!pt || pt.visible === false || pt.x < -80 || pt.x > vw + 80 || pt.y < -40 || pt.y > vh + 40) continue
        const style = `left:${Math.round(pt.x)}px;top:${Math.round(pt.y)}px${tag.color ? `;border-color:${tag.color};color:${tag.color}` : ''}`
        parts.push(`<div class="camp-world-tag" style="${style}">${escapeHtml(tag.text)}</div>`)
      }
      this.textTagsEl.innerHTML = parts.join('')
    } else if (this.textTagsEl.childElementCount > 0) {
      this.textTagsEl.replaceChildren()
    }

    // 4. Banner toast
    if (camp.banner && camp.banner.seq !== this.lastBannerSeq) {
      this.lastBannerSeq = camp.banner.seq
      this.bannerEl.textContent = camp.banner.text
      this.bannerEl.hidden = false
      this.bannerUntil = now + 4500
    } else if (!this.bannerEl.hidden && now > this.bannerUntil) {
      this.bannerEl.hidden = true
    }

    // 4b. Tactical tip toast
    if (camp.tip && camp.tip.seq !== this.lastTipSeq) {
      this.lastTipSeq = camp.tip.seq
      this.tipEl.innerHTML = `<div class="camp-tip-title">◆ ${escapeHtml(camp.tip.title)}</div><p>${escapeHtml(camp.tip.text)}</p>`
      this.tipEl.hidden = false
      this.tipUntil = now + 7200
    } else if (!this.tipEl.hidden && now > this.tipUntil) {
      this.tipEl.hidden = true
    }

    // 4c. Autosave checkpoint toast
    if (camp.autosave && camp.autosave.seq !== this.lastAutosaveSeq) {
      this.lastAutosaveSeq = camp.autosave.seq
      this.autosaveEl.textContent = `● 已保存检查点 · ${camp.autosave.label}`
      this.autosaveEl.hidden = false
      this.autosaveUntil = now + 3600
    } else if (!this.autosaveEl.hidden && now > this.autosaveUntil) {
      this.autosaveEl.hidden = true
    }

    // 5. Transmission portrait + subtitle bar + voice audio
    if (camp.transmission) {
      this.transEl.hidden = false
      if (camp.transmission.seq !== this.lastTransSeq) {
        this.lastTransSeq = camp.transmission.seq
        this.transSpeakerEl.textContent = camp.transmission.speaker
        this.transTextEl.textContent = camp.transmission.text
        const pkey = camp.transmission.portraitKey ?? 'adjutant'
        this.transPortraitImg.dataset.pkey = pkey
        const pUrl = this.portraitBank[pkey] ?? this.portraitBank.adjutant
        if (pUrl) {
          this.transPortraitImg.src = pUrl
          this.transPortraitWrap.hidden = false
        } else {
          this.transPortraitWrap.hidden = true
        }
        this.playVoiceClip(camp.transmission.soundKey)
      }
    } else {
      this.transEl.hidden = true
    }

    // 6. Event SFX & Soundtrack
    if (camp.sfx?.length) {
      for (const s of camp.sfx) {
        if (s.seq > this.seenSfxSeq) {
          this.seenSfxSeq = s.seq
          this.playEventSfx(s.key, s.volume, s.pitch)
        }
      }
    }
    if (camp.soundtrack !== undefined && camp.soundtrack !== this.currentTrack) {
      this.currentTrack = camp.soundtrack
      this.startMusicTrack(camp.soundtrack)
    }

    // 7. Campaign Victory / Defeat Scoreboard Overlay
    if (camp.outcome) {
      const statsSig = (camp.victoryStats ?? []).map(s => `${s.label}=${s.value}`).join('|')
      const achSig = (camp.achievements ?? []).map(a => a.id).join(',')
      const oSig = `${camp.outcome}|${statsSig}|${achSig}`
      if (oSig !== this.lastOutcomeSig) {
        this.lastOutcomeSig = oSig
        const win = camp.outcome === 'victory'
        const diffLabel =
          camp.difficulty === 'casual' ? '休闲'
          : camp.difficulty === 'hard' ? '困难'
          : camp.difficulty === 'brutal' ? '残酷'
          : '普通'
        const statsHtml = (camp.victoryStats ?? []).length
          ? `<div class="camp-out-section"><h4>战场统计</h4><dl class="camp-out-stats">${
              camp.victoryStats!.map(s => `<dt>${escapeHtml(s.label)}</dt><dd>${escapeHtml(s.value)}</dd>`).join('')
            }</dl></div>`
          : ''
        const achHtml = (camp.achievements ?? []).length
          ? `<div class="camp-out-section"><h4>已解锁成就</h4><div class="camp-out-achs">${
              camp.achievements!.map(a => `<span class="camp-ach-badge">★ ${escapeHtml(a.title)}</span>`).join('')
            }</div></div>`
          : ''
        const kicker = isWc3Ugc
          ? `魔兽自定义地图 · ${escapeHtml(camp.title)}`
          : `自由之翼 · ${escapeHtml(camp.title)} · ${diffLabel}难度`
        const heading = isWc3Ugc
          ? (win ? '成功守卫 · 战役通关' : '城池失守 · 挑战失败')
          : (win ? '任务完成 · 战区解放' : '任务失败 · 阵线失守')
        const actionsHtml = isWc3Ugc
          ? (win
              ? `<button type="button" class="camp-out-btn" data-camp-dismiss="1">继续游览战场</button>` +
                `<button type="button" class="camp-out-btn primary" data-camp-action="lobby">返回选图大厅</button>`
              : `<button type="button" class="camp-out-btn primary" data-camp-action="lobby">返回选图大厅</button>` +
                `<button type="button" class="camp-out-btn" data-camp-action="restart">重新挑战</button>`)
          : `<button type="button" class="camp-out-btn primary" data-camp-action="campaign-lobby">${win ? '返回休伯利安号' : '返回战役大厅'}</button>` +
            `${!win && camp.hasCheckpoint ? '<button type="button" class="camp-out-btn" data-camp-action="camp-load">读取检查点</button>' : ''}` +
            `<button type="button" class="camp-out-btn" data-camp-action="campaign-replay">重玩本关</button>`
        this.outcomeEl.innerHTML = `
          <div class="camp-out-card ${win ? 'is-win' : 'is-loss'}">
            <div class="camp-out-kicker">${kicker}</div>
            <h2>${heading}</h2>
            ${statsHtml}
            ${achHtml}
            <div class="camp-out-actions">
              ${actionsHtml}
            </div>
          </div>
        `
      }
      this.outcomeEl.hidden = Boolean(isWc3Ugc && this.ugcOutcomeDismissed)
    } else if (!this.outcomeEl.hidden || this.ugcOutcomeDismissed) {
      this.outcomeEl.hidden = true
      this.lastOutcomeSig = ''
      this.ugcOutcomeDismissed = false
    }
  }

  dispose(): void {
    this.musicAllowed = false
    this.stopAllAudio()
    this.root.remove()
  }
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, ch => (
    ch === '&' ? '&amp;' : ch === '<' ? '&lt;' : ch === '>' ? '&gt;' : ch === '"' ? '&quot;' : '&#39;'
  ))
}

function formatWc3Text(raw: string): string {
  const plain = raw.replace(/\|[cC][0-9a-fA-F]{8}/g, '').replace(/\|[rR]/g, '').replace(/\|[nN]/g, ' ')
  return escapeHtml(plain.trim())
}
