// PLACEHOLDER_SC1 / PLACEHOLDER_SC2: Menu weather and tavern BGM controller.
// Strictly gates AudioBufferSourceNode creation on `AudioContext.state === 'running'`:
// 1. Pre-fetches the selected lazy BGM chunk immediately on load (0 KB startup overhead).
// 2. Attempts immediate AudioContext resume on boot (plays at 0.0s with zero clicks whenever
//    browser site audio permission / engagement allows autoplay).
// 3. When cold `file://` reload blocks unmuted autoplay, keeps `current` clean (never starting a
//    dead pre-gesture node) and automatically starts via `statechange` on the very first gesture.
import type {ChunkLoaderPort, TavernMusicPhase} from '../application/contracts.ts'
import {clipToArrayBufferCopy, loadAudioClipRecord} from './pcm-cache.ts'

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

// PLACEHOLDER_SC2 · Jem's Tune. The local lossless master contains the
// auditioned intro, one loop and 100 ms of lookahead for output resampling.
export const TAVERN_BGM_PACK = 'presentation/sc2/packs/bgm-tavern.js'
const tracks = {...MENU_BGM_TRACKS, tavern: {packId: TAVERN_BGM_PACK, gain: .41}}
type MenuTrackId = keyof typeof tracks
const tavernLoopStart = 586530 / 44100
const tavernLoopEnd = 5208964 / 44100

type ActiveNode = {
  track: MenuTrackId
  src: AudioBufferSourceNode
  gain: GainNode
}

export class MenuMusic {
  private readonly loader: ChunkLoaderPort
  private readonly onLockChange?: (locked: boolean) => void
  private ctx?: AudioContext
  private master?: GainNode
  private readonly rawBytes = new Map<MenuTrackId, Uint8Array>()
  private readonly rawInflight = new Map<MenuTrackId, Promise<Uint8Array | undefined>>()
  private readonly buffers = new Map<MenuTrackId, AudioBuffer>()
  private readonly decodeInflight = new Map<MenuTrackId, Promise<AudioBuffer | undefined>>()
  private current?: ActiveNode
  private startingTrack?: MenuTrackId
  private desiredTrack: MenuTrackId = 'clear'
  private fallbackWeather: MenuWeatherId = 'rain'
  private tavernPlayed = false
  private inTavern = false
  private loading = false
  private tavernAvailable: boolean
  private liftStartAt = 0
  private active = false
  private fullPresence = true
  private muted = false
  private hidden = false
  private locked = false
  private disposed = false
  private token = 0

  constructor(loader: ChunkLoaderPort, onLockChange?: (locked: boolean) => void, tavernAvailable = true) {
    this.loader = loader
    this.tavernAvailable = tavernAvailable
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
    if (this.muted || this.hidden || this.loading || !this.active) return 0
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
    if (rampSec <= 0) m.gain.setValueAtTime(target, t)
    else {
      m.gain.setValueAtTime(m.gain.value, t)
      m.gain.linearRampToValueAtTime(target, t + rampSec)
    }
  }

  private handleStateChange(): void {
    if (this.disposed) return
    const c = this.ctx
    const running = c?.state === 'running'
    this.setLocked(this.active && !this.loading && !running)
    if (running && this.active && !this.loading) {
      this.syncMasterGain(.18)
      if (this.current?.track !== this.desiredTrack && this.startingTrack !== this.desiredTrack) {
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

  // Only a full loading screen interrupts the music. Keep the destination
  // while it is covered, including when an attempted launch fails.
  setLoading(visible: boolean): void {
    if (this.disposed || visible === this.loading) return
    this.loading = visible
    if (visible) {
      this.token++
      this.startingTrack = undefined
      this.setLocked(false)
      this.fadeOutCurrent(0)
      this.syncMasterGain(0)
    } else if (this.active) {
      this.handleStateChange()
    }
  }

  sync(weather: MenuWeatherId, outOfGame: boolean, onMainMenu = true, tavern?: TavernMusicPhase): void {
    if (this.disposed) return
    if (tavern === 'intro') this.inTavern = false
    else if (tavern === 'lifting' || tavern === 'hall' || (outOfGame && !onMainMenu)) this.inTavern = true
    const track = this.tavernAvailable && this.inTavern ? 'tavern' : weather
    this.fallbackWeather = weather
    if (track !== this.desiredTrack) {
      this.token++
      this.startingTrack = undefined
      this.desiredTrack = track
    }
    this.fullPresence = onMainMenu || track === 'tavern'

    if (!outOfGame) {
      this.setLocked(false)
      if (!this.active && !this.current) return
      this.active = false
      this.startingTrack = undefined
      this.token++
      this.fadeOutCurrent(0)
      this.syncMasterGain(0)
      return
    }

    const wasActive = this.active
    this.active = true

    // Pre-fetch even while the browser is waiting for an audio gesture.
    void this.loadRawBytes(track)

    const c = this.ensureContext()
    if (!c) return

    // Warm the hall during the live battle without starting an audio source.
    if (tavern === 'intro' && this.tavernAvailable) void this.decodeTrack('tavern', c)
    // The band enters at 3.32 s in the master, at the end of the 3.6 s lift.
    this.liftStartAt = tavern === 'lifting' ? c.currentTime + .28 : 0
    if (this.loading) return
    this.syncMasterGain(wasActive ? .45 : .15)

    if (c.state === 'running') {
      this.setLocked(false)
      if (this.current?.track === track || this.startingTrack === track) return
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
      if (c.state !== 'running' || fadeSec === 0) {
        prev.src.stop(c.currentTime)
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

  private loadRawBytes(track: MenuTrackId): Promise<Uint8Array | undefined> {
    if (this.buffers.has(track)) return Promise.resolve(this.rawBytes.get(track))
    const cached = this.rawBytes.get(track)
    if (cached) return Promise.resolve(cached)
    const pending = this.rawInflight.get(track)
    if (pending) return pending

    const info = tracks[track]
    const task = loadAudioClipRecord(this.loader, info.packId)
      .then(pack => {
        const clip = pack.bgm?.[0]
        if (!clip || this.disposed) return undefined
        const bytes = new Uint8Array(clipToArrayBufferCopy(clip))
        this.rawBytes.set(track, bytes)
        return bytes
      })
      .catch(error => {
        console.warn('菜单配乐载入失败', info.packId, error)
        return undefined
      })
      .finally(() => { this.rawInflight.delete(track) })

    this.rawInflight.set(track, task)
    return task
  }

  private decodeTrack(track: MenuTrackId, ctx: AudioContext): Promise<AudioBuffer | undefined> {
    const cached = this.buffers.get(track)
    if (cached) return Promise.resolve(cached)
    const pending = this.decodeInflight.get(track)
    if (pending) return pending

    const task = this.loadRawBytes(track)
      .then(async bytes => {
        if (!bytes || this.disposed || ctx.state === 'closed') return undefined
        const copy = new Uint8Array(bytes.byteLength)
        copy.set(bytes)
        const decoded = await ctx.decodeAudioData(copy.buffer)
        if (this.disposed || this.ctx !== ctx) return undefined
        if (track === 'tavern' && decoded.duration < tavernLoopEnd) {
          throw new Error('酒馆录音短于指定的循环终点')
        }
        this.buffers.set(track, decoded)
        this.rawBytes.delete(track)
        return decoded
      })
      .catch(error => {
        console.warn('菜单配乐解码失败', track, error)
        return undefined
      })
      .finally(() => { this.decodeInflight.delete(track) })

    this.decodeInflight.set(track, task)
    return task
  }

  private startDesiredOnRunningCtx(): void {
    const c = this.ctx, master = this.master
    if (!c || !master || c.state !== 'running' || !this.active || this.loading || this.disposed) return

    const track = this.desiredTrack
    if (this.current?.track === track) return

    this.startingTrack = track
    const reqToken = ++this.token

    void this.decodeTrack(track, c).then(buffer => {
      if (reqToken !== this.token || this.disposed || !this.active || this.loading) return
      this.startingTrack = undefined
      if (c.state !== 'running' || this.current?.track === track) return
      if (!buffer) {
        if (track === 'tavern') {
          console.warn('酒馆配乐不可用，保留天气配乐')
          this.tavernAvailable = false
          this.sync(this.fallbackWeather, true, this.fullPresence)
        }
        return
      }

      const hadPrev = !!this.current
      const lifting = track === 'tavern' && !this.tavernPlayed && this.liftStartAt > 0
      this.fadeOutCurrent(lifting ? 2.6 : .75)

      const info = tracks[track]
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
      if (track === 'tavern') {
        // One sample clock for the intro and every repeat. A return after
        // leaving the page goes straight to the loop, even after a match.
        src.loopStart = tavernLoopStart
        src.loopEnd = tavernLoopEnd
        const when = lifting ? Math.max(t + .004, this.liftStartAt) : t + .004
        src.start(when, this.tavernPlayed ? tavernLoopStart : 0)
        this.tavernPlayed = true
      } else {
        src.start(t + .004)
      }
      this.current = {track, src, gain}
      this.setLocked(false)
    })
  }

  /** Unloads all raw audio bytes & decoded PCM AudioBuffers when entering In-Game Battle, while keeping MenuMusic reusable on return. */
  unloadAssets(): void {
    if (this.disposed) return
    this.active = false
    this.startingTrack = undefined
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
    this.startingTrack = undefined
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
