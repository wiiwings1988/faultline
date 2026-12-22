// PLACEHOLDER_SC1 / PLACEHOLDER_SC2: Weather-paired Main Menu & Glue screen BGM controller.
// Strictly gates AudioBufferSourceNode creation on `AudioContext.state === 'running'`:
// 1. Pre-fetches the active weather's lazy BGM chunk immediately on load (0 KB startup overhead).
// 2. Attempts immediate AudioContext resume on boot (plays at 0.0s with zero clicks whenever
//    browser site audio permission / engagement allows autoplay).
// 3. When cold `file://` reload blocks unmuted autoplay, keeps `current` clean (never starting a
//    dead pre-gesture node) and automatically starts via `statechange` on the very first gesture.
import type {ChunkLoaderPort} from '../application/contracts.ts'
import {loadAudioClipRecord} from './pcm-cache.ts'

export type MenuWeatherId = 'clear' | 'rain' | 'snow' | 'wind' | 'sand'

export interface MenuBgmInfo {
  readonly weather: MenuWeatherId
  readonly title: string
  readonly origin: string
  readonly packId: string
  readonly gain: number
}

export const MENU_BGM_TRACKS: Record<MenuWeatherId, MenuBgmInfo> = {
  clear: {
    weather: 'clear',
    title: '拓荒星穹',
    origin: 'Terran One',
    packId: 'presentation/sc2/packs/bgm-clear.js',
    gain: .34,
  },
  rain: {
    weather: 'rain',
    title: '雷霆战云',
    origin: 'Wings of Liberty',
    packId: 'presentation/sc2/packs/bgm-rain.js',
    gain: .37,
  },
  snow: {
    weather: 'snow',
    title: '凛冬孤军',
    origin: 'Terran Four',
    packId: 'presentation/sc2/packs/bgm-snow.js',
    gain: .37,
  },
  wind: {
    weather: 'wind',
    title: '疾风铁骑',
    origin: 'Terran Three',
    packId: 'presentation/sc2/packs/bgm-wind.js',
    gain: .34,
  },
  sand: {
    weather: 'sand',
    title: '荒漠游骑',
    origin: "Heaven's Devils",
    packId: 'presentation/sc2/packs/bgm-sand.js',
    gain: .36,
  },
}

type ActiveNode = {
  weather: MenuWeatherId
  src: AudioBufferSourceNode
  gain: GainNode
}

export class MenuMusic {
  private readonly loader: ChunkLoaderPort
  private readonly onLockChange?: (locked: boolean) => void
  private ctx?: AudioContext
  private master?: GainNode
  private readonly rawBytes = new Map<MenuWeatherId, Uint8Array>()
  private readonly rawInflight = new Map<MenuWeatherId, Promise<Uint8Array | undefined>>()
  private readonly buffers = new Map<MenuWeatherId, AudioBuffer>()
  private readonly decodeInflight = new Map<MenuWeatherId, Promise<AudioBuffer | undefined>>()
  private current?: ActiveNode
  private startingWeather?: MenuWeatherId
  private desiredWeather: MenuWeatherId = 'clear'
  private active = false
  private fullPresence = true
  private muted = false
  private hidden = false
  private locked = false
  private disposed = false
  private token = 0

  constructor(loader: ChunkLoaderPort, onLockChange?: (locked: boolean) => void) {
    this.loader = loader
    this.onLockChange = onLockChange
  }

  get isAutoplayLocked(): boolean {
    return this.locked
  }

  private setLocked(next: boolean): void {
    if (this.locked === next) return
    this.locked = next
    this.onLockChange?.(next)
  }

  private targetMasterGain(): number {
    if (this.muted || this.hidden || !this.active) return 0
    return this.fullPresence ? 1 : .72
  }

  private ensureContext(): AudioContext | undefined {
    if (this.disposed || typeof window === 'undefined') return undefined
    if (!this.ctx || this.ctx.state === 'closed') {
      const AudioCtor = window.AudioContext ??
        (window as Window & {webkitAudioContext?: typeof AudioContext}).webkitAudioContext
      if (!AudioCtor) return undefined
      try {
        const ctx = new AudioCtor({latencyHint: 'playback'})
        const master = ctx.createGain()
        master.gain.value = this.targetMasterGain()
        master.connect(ctx.destination)
        ctx.addEventListener('statechange', () => this.handleStateChange())
        this.ctx = ctx
        this.master = master
      } catch {
        return undefined
      }
    }
    return this.ctx
  }

  private syncMasterGain(rampSec = .35): void {
    const c = this.ctx, m = this.master
    if (!c || !m || c.state === 'closed') return
    const target = this.targetMasterGain()
    if (c.state !== 'running') {
      m.gain.value = target
      return
    }
    const t = c.currentTime
    m.gain.cancelScheduledValues(t)
    m.gain.setValueAtTime(m.gain.value, t)
    m.gain.linearRampToValueAtTime(target, t + rampSec)
  }

  private handleStateChange(): void {
    if (this.disposed) return
    const c = this.ctx
    const running = c?.state === 'running'
    this.setLocked(this.active && !running)
    if (running && this.active) {
      this.syncMasterGain(.18)
      if (this.current?.weather !== this.desiredWeather && this.startingWeather !== this.desiredWeather) {
        this.startDesiredOnRunningCtx()
      }
    }
  }

  /** Call synchronously inside any user gesture event to unlock Web Audio immediately. */
  unlock(): void {
    if (this.disposed) return
    const c = this.ensureContext()
    if (!c) return
    if (c.state !== 'running') {
      void c.resume().then(() => this.handleStateChange()).catch(() => {})
    } else {
      this.handleStateChange()
    }
  }

  mute(muted: boolean): void {
    if (this.muted === muted) return
    this.muted = muted
    this.syncMasterGain(.08)
  }

  setHidden(hidden: boolean): void {
    if (this.hidden === hidden) return
    this.hidden = hidden
    this.syncMasterGain(hidden ? .12 : .4)
    if (!hidden && this.active && this.ctx && this.ctx.state !== 'running') {
      void this.ctx.resume().then(() => this.handleStateChange()).catch(() => {})
    }
  }

  sync(weather: MenuWeatherId, outOfGame: boolean, onMainMenu = true): void {
    if (this.disposed) return
    this.desiredWeather = weather
    this.fullPresence = onMainMenu

    if (!outOfGame) {
      this.setLocked(false)
      if (!this.active && !this.current) return
      this.active = false
      this.startingWeather = undefined
      this.token++
      this.fadeOutCurrent(.75)
      return
    }

    const wasActive = this.active
    this.active = true

    // Always pre-fetch the active weather's raw MP3 chunk immediately (even before AudioContext unlocks)
    void this.loadRawBytes(weather)

    const c = this.ensureContext()
    if (!c) return

    this.syncMasterGain(wasActive ? .45 : .15)

    if (c.state === 'running') {
      this.setLocked(false)
      if (this.current?.weather === weather || this.startingWeather === weather) return
      this.startDesiredOnRunningCtx()
    } else {
      // Try automatic resume right away (succeeds when site audio permission / engagement allows)
      this.setLocked(true)
      void c.resume().then(() => this.handleStateChange()).catch(() => {})
    }
  }

  private fadeOutCurrent(fadeSec = .7): void {
    const prev = this.current
    if (!prev) return
    this.current = undefined
    const c = this.ctx
    if (!c || c.state === 'closed') return
    try {
      if (c.state !== 'running') {
        prev.src.stop()
        prev.src.disconnect()
        prev.gain.disconnect()
        return
      }
      const t = c.currentTime
      prev.gain.gain.cancelScheduledValues(t)
      prev.gain.gain.setValueAtTime(prev.gain.gain.value, t)
      prev.gain.gain.linearRampToValueAtTime(.0001, t + fadeSec)
      prev.src.stop(t + fadeSec + .04)
    } catch { /* already stopped */ }
  }

  private loadRawBytes(weather: MenuWeatherId): Promise<Uint8Array | undefined> {
    if (this.buffers.has(weather)) return Promise.resolve(this.rawBytes.get(weather))
    const cached = this.rawBytes.get(weather)
    if (cached) return Promise.resolve(cached)
    const pending = this.rawInflight.get(weather)
    if (pending) return pending

    const info = MENU_BGM_TRACKS[weather]
    const task = loadAudioClipRecord(this.loader, info.packId)
      .then(pack => {
        const clip = pack.bgm?.[0]
        if (!clip || this.disposed) return undefined
        if (clip instanceof Uint8Array) {
          const copy = new Uint8Array(clip.byteLength)
          copy.set(clip)
          this.rawBytes.set(weather, copy)
          return copy
        }
        const comma = clip.indexOf(',')
        const b64 = comma >= 0 ? clip.slice(comma + 1) : clip
        const bin = atob(b64)
        const bytes = new Uint8Array(bin.length)
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
        this.rawBytes.set(weather, bytes)
        return bytes
      })
      .catch(() => undefined)
      .finally(() => { this.rawInflight.delete(weather) })

    this.rawInflight.set(weather, task)
    return task
  }

  private decodeTrack(weather: MenuWeatherId, ctx: AudioContext): Promise<AudioBuffer | undefined> {
    const cached = this.buffers.get(weather)
    if (cached) return Promise.resolve(cached)
    const pending = this.decodeInflight.get(weather)
    if (pending) return pending

    const task = this.loadRawBytes(weather)
      .then(async bytes => {
        if (!bytes || this.disposed || ctx.state !== 'running') return undefined
        const copy = new Uint8Array(bytes.byteLength)
        copy.set(bytes)
        const decoded = await ctx.decodeAudioData(copy.buffer)
        this.buffers.set(weather, decoded)
        this.rawBytes.delete(weather)
        return decoded
      })
      .catch(() => undefined)
      .finally(() => { this.decodeInflight.delete(weather) })

    this.decodeInflight.set(weather, task)
    return task
  }

  private startDesiredOnRunningCtx(): void {
    const c = this.ctx, master = this.master
    if (!c || !master || c.state !== 'running' || !this.active || this.disposed) return

    const weather = this.desiredWeather
    if (this.current?.weather === weather) return

    this.startingWeather = weather
    const reqToken = ++this.token

    void this.decodeTrack(weather, c).then(buffer => {
      if (this.startingWeather === weather) this.startingWeather = undefined
      if (!buffer || this.disposed || !this.active || reqToken !== this.token || c.state !== 'running') return
      if (this.current?.weather === weather) return

      const hadPrev = !!this.current
      this.fadeOutCurrent(hadPrev ? .75 : .2)

      const info = MENU_BGM_TRACKS[weather]
      const gain = c.createGain()
      const src = c.createBufferSource()
      src.buffer = buffer
      src.loop = true

      const t = c.currentTime
      gain.gain.setValueAtTime(.0001, t)
      gain.gain.linearRampToValueAtTime(info.gain, t + (hadPrev ? .9 : .75))

      src.connect(gain)
      gain.connect(master)
      src.onended = () => {
        if (this.current?.src === src) this.current = undefined
        src.disconnect()
        gain.disconnect()
      }
      src.start(t + .004)
      this.current = {weather, src, gain}
      this.setLocked(false)
    })
  }

  /** Unloads all raw MP3 bytes & decoded PCM AudioBuffers when entering In-Game Battle, while keeping MenuMusic reusable on return. */
  unloadAssets(): void {
    if (this.disposed) return
    this.active = false
    this.startingWeather = undefined
    this.setLocked(false)
    this.token++
    const prev = this.current
    this.current = undefined
    if (prev) {
      try {
        prev.src.onended = null
        prev.src.stop()
      } catch { /* already stopped */ }
      try { prev.src.disconnect() } catch { /* ignore */ }
      try { prev.gain.disconnect() } catch { /* ignore */ }
    }
    this.rawBytes.clear()
    this.rawInflight.clear()
    this.buffers.clear()
    this.decodeInflight.clear()
    if (this.ctx && this.ctx.state === 'running') {
      void this.ctx.suspend().catch(() => {})
    }
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.active = false
    this.startingWeather = undefined
    this.token++
    this.fadeOutCurrent(.04)
    if (this.ctx && this.ctx.state !== 'closed') {
      void this.ctx.close().catch(() => {})
    }
    this.rawBytes.clear()
    this.rawInflight.clear()
    this.buffers.clear()
    this.decodeInflight.clear()
  }
}
