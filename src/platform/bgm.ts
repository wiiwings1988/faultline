// PLACEHOLDER_SC1 / PLACEHOLDER_SC2: Menu weather and tavern BGM controller.
// Strictly gates AudioBufferSourceNode creation on `AudioContext.state === 'running'`:
// 1. Pre-fetches the selected lazy BGM chunk immediately on load (0 KB startup overhead).
// 2. Attempts immediate AudioContext resume on boot (plays at 0.0s with zero clicks whenever
//    browser site audio permission / engagement allows autoplay).
// 3. When cold `file://` reload blocks unmuted autoplay, keeps `current` clean (never starting a
//    dead pre-gesture node) and automatically starts via `statechange` on the very first gesture.
import type {ChunkLoaderPort, TavernJukebox, TavernMusicPhase} from '../application/contracts.ts'
import {clipToArrayBufferCopy, loadAudioClipRecord} from './pcm-cache.ts'
import {localRecords} from './tavern-records.mjs'
import {TavernVinyl} from './tavern-vinyl.ts'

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

// PLACEHOLDER_SC2 · Jem's Tune. Stop at the end of the recorded section,
// omitting the extra 100 ms of resampling lookahead in the local master.
export const TAVERN_BGM_PACK = 'presentation/sc2/packs/bgm-tavern.js'
// The jukebox only references music already registered in this build.
const tracks = {
  ...MENU_BGM_TRACKS,
  ...localRecords,
  tavern: {packId: TAVERN_BGM_PACK, gain: .41, title: 'Jem’s Tune', origin: '酒馆乐队'},
  // PLACEHOLDER_WC3 · local packs may contain just one recording.
  grove: {packId: 'presentation/sc2/packs/music-wc_nightelf.js', gain: .28, title:'月下林地', origin:'暗夜精灵'},
  keep: {packId: 'presentation/sc2/packs/music-wc_human.js', gain: .29, title:'城堡之夜', origin:'联盟人族'},
}
type MenuTrackId = keyof typeof tracks
const tavernIntroEnd = 586530 / 44100
const tavernEnd = 5208964 / 44100
// Keep the needle in sync with the changer. Let the groove play alone
// before starting the new recording and its gain ramp together.
const discFadeOut = .45
const needleDrop = 1
const grooveLeadIn = .5
const discFadeIn = .75
const discTail = .9
const recordMuteKey = 'wc-sc.tavern.jukebox.muted'
const recordVolumeKey = 'wc-sc.tavern.jukebox.volume'

type ActiveNode = {
  track: MenuTrackId
  src: AudioBufferSourceNode
  gain: GainNode
  startedAt: number
  offset: number
  changing: boolean
  endsAt: number
}

function fadeRecordTail(node:ActiveNode, from:number, remaining:number) {
  const end = from + remaining
  node.endsAt = end
  const tail = Math.min(discTail, remaining * .45)
  node.gain.gain.setValueAtTime(tracks[node.track].gain, end - tail)
  node.gain.gain.linearRampToValueAtTime(0, end)
}

export class MenuMusic implements TavernJukebox {
  readonly records: ReadonlyArray<{id: MenuTrackId, title: string, origin: string, sleeve: string}>
  private readonly rotation: MenuTrackId[]
  private readonly unavailable = new Set<MenuTrackId>()
  private hallTrack?: MenuTrackId
  loadedRecordId?: MenuTrackId
  private resumeAt?: number
  recordPaused = false
  recordError = ''
  private readonly loader: ChunkLoaderPort
  private readonly onLockChange?: (locked: boolean) => void
  private ctx?: AudioContext
  private master?: GainNode
  private recordBus?: GainNode
  private jukeboxMuted = false
  private jukeboxVolume = 100
  private readonly rawBytes = new Map<MenuTrackId, Uint8Array>()
  private readonly rawInflight = new Map<MenuTrackId, Promise<Uint8Array | undefined>>()
  private readonly buffers = new Map<MenuTrackId, AudioBuffer>()
  private readonly decodeInflight = new Map<MenuTrackId, Promise<AudioBuffer | undefined>>()
  private current?: ActiveNode
  private readonly fading = new Set<ActiveNode>()
  private readonly vinyl = new TavernVinyl()
  private startingTrack?: MenuTrackId
  private desiredTrack: MenuTrackId = 'clear'
  private fallbackWeather: MenuWeatherId = 'rain'
  private inTavern = false
  private loading = false
  private liftStartAt = 0
  private active = false
  private fullPresence = true
  private muted = false
  private hidden = false
  private locked = false
  private disposed = false
  private token = 0

  constructor(loader: ChunkLoaderPort, onLockChange?: (locked: boolean) => void, tavernAvailable = true,
    hasPack: (packId:string) => boolean = () => false) {
    this.loader = loader
    this.onLockChange = onLockChange
    try {
      this.jukeboxMuted = window.localStorage.getItem(recordMuteKey) === '1'
      const volume = Number(window.localStorage.getItem(recordVolumeKey))
      if (Number.isInteger(volume) && volume >= 1 && volume <= 100) this.jukeboxVolume = volume
    }
    catch { /* Storage may be unavailable for a local file. */ }
    const available = (id:MenuTrackId) => id === 'tavern' ? tavernAvailable : hasPack(tracks[id].packId)
    const standard: MenuTrackId[] = ['tavern','sand','grove','clear','keep','rain','wind','snow']
    const automatic: [string,MenuTrackId[]][] = [
      ['酒馆乐队',['tavern','rumble','dimlights','scribblin','terranupthenight','zergshotgunyou']],
      ['公路金曲',['sweethomealabama','freebird','rawpower','suspiciousminds','americantrilogy','sand']],
    ]
    const expanded = Object.values(localRecords).some(r=>hasPack(r.packId))
    const sleeves: [string,MenuTrackId[]][] = expanded ? [
      ...automatic,
      ['两界原声',['comradeship','bloodelftheme','grove','keep','clear','rain']],
    ] : [['酒馆精选',standard.filter(available).slice(0,6)]]
    this.records = sleeves.flatMap(([sleeve,ids]) => ids.filter(available)
      .map(id => ({id, title:tracks[id].title, origin:tracks[id].origin, sleeve})))
    // Draw once before prefetch and again on natural completion, never
    // on a menu refresh. Manual choices may be from any sleeve.
    this.rotation = automatic.flatMap(([,ids])=>ids.filter(available))
    this.hallTrack = expanded ? this.drawRecord() : tavernAvailable ? 'tavern' : undefined
  }

  private drawRecord(exclude?: MenuTrackId) {
    const pool = this.rotation.filter(id => id !== exclude && !this.unavailable.has(id))
    return pool.length ? pool[Math.floor(Math.random() * pool.length)] : undefined
  }

  private advanceRecord() {
    const next = this.drawRecord(this.loadedRecordId)
    this.resumeAt = undefined
    if (!next) {
      // A partial installation may have no second playable disc.
      this.recordPaused = true
      this.recordError = '暂无其他可自动播放的唱片'
      return
    }
    this.selectRecord(next)
  }

  get recordId() { return this.hallTrack ?? this.fallbackWeather }
  get recordMuted() { return this.jukeboxMuted }
  get recordVolume() { return this.jukeboxMuted ? 0 : this.jukeboxVolume }
  get recordPending() { return this.inTavern && !!this.startingTrack }
  get recordChanging() {
    return !!this.current?.changing && !!this.ctx && this.ctx.currentTime < this.current.startedAt
  }
  get recordPlaying() {
    return this.inTavern && this.active && !!this.current && this.ctx?.state === 'running' &&
      !this.loading && !this.hidden && !this.muted && !this.recordPaused
  }

  selectRecord(id: string) {
    const next = this.records.find(record => record.id === id)
    if (!next || !this.inTavern || !this.active || this.loading || this.disposed) return
    this.unavailable.delete(next.id)
    if (next.id !== this.hallTrack) {
      this.resumeAt = undefined
      // Don't let a cancelled disc land while a later choice decodes.
      // A song already audible keeps playing until the replacement is ready.
      this.vinyl.stop()
      if (this.current && this.recordChanging) {
        this.stopNode(this.current)
        this.current = undefined
      }
    }
    this.hallTrack = next.id
    this.recordPaused = false
    this.recordError = ''
    this.sync(this.fallbackWeather, true, true, 'hall')
  }

  // Zero and a click on the speaker both silence the deck while retaining
  // its last non-zero setting. Neither operation changes the playhead.
  setRecordMuted(muted: boolean): void {
    this.applyRecordLevel(muted ? 0 : this.jukeboxVolume, muted ? .06 : .18)
  }

  setRecordVolume(percent: number): void {
    if (!Number.isFinite(percent)) return
    this.applyRecordLevel(Math.round(Math.max(0,Math.min(100,percent))), .025)
  }

  private applyRecordLevel(percent: number, ramp: number): void {
    if (this.disposed || percent === this.recordVolume) return
    const wasMuted = this.jukeboxMuted
    this.jukeboxMuted = percent === 0
    if (this.jukeboxMuted) this.vinyl.stop()
    else this.jukeboxVolume = percent
    try {
      if (percent) window.localStorage.setItem(recordVolumeKey,String(percent))
      if (wasMuted !== this.jukeboxMuted) window.localStorage.setItem(recordMuteKey,this.jukeboxMuted ? '1' : '0')
    }
    catch { /* Keep the setting in memory for this session. */ }
    const c = this.ctx, level = this.recordBus?.gain
    if (!level || !c || c.state === 'closed') return
    const t = c.currentTime, target = percent / 100, current = level.value
    level.cancelScheduledValues(t)
    if (c.state !== 'running') level.setValueAtTime(target,t)
    else {
      level.setValueAtTime(current,t)
      level.linearRampToValueAtTime(target,t + ramp)
    }
  }

  pauseRecord() {
    if (!this.inTavern || !this.active || this.loading || this.disposed) return
    if (this.recordPaused) { this.selectRecord(this.recordId); return }
    const node = this.current
    if (!node || !this.ctx || this.recordPending || !node.src.buffer) return
    const pos = node.offset + Math.max(0, this.ctx.currentTime - node.startedAt)
    const end = node.track === 'tavern' ? tavernEnd : node.src.buffer.duration
    this.resumeAt = Math.min(pos, end - .001)
    this.recordPaused = true
    this.fadeOutCurrent(.12)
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
        const recordBus = ctx.createGain()
        recordBus.gain.value = this.recordVolume / 100
        recordBus.connect(master)
        this.recordBus = recordBus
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
    if (muted) this.vinyl.stop()
    this.syncMasterGain(.08)
  }

  setHidden(hidden: boolean): void {
    if (this.hidden === hidden) return
    this.hidden = hidden
    if (hidden) this.vinyl.stop()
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
    const track = this.inTavern ? this.hallTrack ?? weather : weather
    this.fallbackWeather = weather
    if (track !== this.desiredTrack) {
      this.token++
      this.startingTrack = undefined
      this.desiredTrack = track
    }
    this.fullPresence = onMainMenu || (this.inTavern && !!this.hallTrack)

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
    if (this.inTavern && this.recordPaused) return
    if (this.current?.track === track) {
      // The weather track may itself be the first requested disc.
      const duration = this.current.src.buffer?.duration
      if (this.inTavern && this.current.src.loop && duration && this.ctx) {
        const now = Math.max(this.current.startedAt, this.ctx.currentTime)
        const pos = (this.current.offset + now - this.current.startedAt) % duration
        fadeRecordTail(this.current, now, duration - pos)
      }
      const loop = !this.inTavern
      if (this.current.src.loop !== loop && this.master && this.recordBus) {
        // When the opening and the first disc share a recording, move
        // the existing voice to the deck without restarting its playhead.
        this.current.gain.disconnect()
        this.current.gain.connect(loop ? this.master : this.recordBus)
      }
      this.current.src.loop = loop
      if (this.inTavern) this.loadedRecordId = track
    }

    // Pre-fetch even while the browser is waiting for an audio gesture.
    void this.loadRawBytes(track)

    const c = this.ensureContext()
    if (!c) return

    // Warm the hall during the live battle without starting an audio source.
    if (tavern === 'intro' && this.hallTrack) void this.decodeTrack(this.hallTrack, c)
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

  private stopNode(node:ActiveNode):void {
    try { node.src.stop(this.ctx?.currentTime) } catch { /* already stopped */ }
    node.src.disconnect()
    node.gain.disconnect()
  }

  private fadeOutCurrent(fadeSec = .7): void {
    this.vinyl.stop()
    // A loading screen or battle can arrive between ejection and drop.
    // Stop the outgoing disc too, before the context can be suspended.
    if (fadeSec === 0) {
      for (const node of this.fading) this.stopNode(node)
      this.fading.clear()
    }
    const prev = this.current
    if (!prev) return
    this.current = undefined
    const c = this.ctx
    if (!c || c.state === 'closed') return
    const t = c.currentTime
    const end = Math.min(t + fadeSec, prev.endsAt)
    if (c.state !== 'running' || end <= t || (prev.changing && t <= prev.startedAt)) {
      this.stopNode(prev)
      return
    }
    const level = prev.gain.gain
    const value = level.value
    if (typeof level.cancelAndHoldAtTime === 'function') level.cancelAndHoldAtTime(t)
    else level.cancelScheduledValues(t)
    // Anchor the ramp at this instant even on a long, constant plateau.
    level.setValueAtTime(value,t)
    level.linearRampToValueAtTime(0,end)
    this.fading.add(prev)
    prev.src.stop(end)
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
        const clip = track === 'grove' ? pack.tracks?.[1] ?? pack.tracks?.[0] :
          track === 'keep' ? pack.tracks?.[0] : pack.bgm?.[0]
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
        if (this.desiredTrack !== track && this.hallTrack !== track) {
          this.rawBytes.delete(track)
          return undefined
        }
        const copy = new Uint8Array(bytes.byteLength)
        copy.set(bytes)
        const decoded = await ctx.decodeAudioData(copy.buffer)
        if (this.disposed || this.ctx !== ctx) return undefined
        if (track === 'tavern' && decoded.duration < tavernEnd) {
          throw new Error('酒馆录音短于指定的播放终点')
        }
        // Switching between long records must not pin the whole catalog in PCM.
        if (this.desiredTrack !== track && this.hallTrack !== track) {
          this.rawBytes.delete(track)
          return undefined
        }
        for (const id of this.buffers.keys()) {
          if (id !== this.desiredTrack && id !== this.hallTrack) this.buffers.delete(id)
        }
        this.buffers.set(track, decoded)
        this.rawBytes.delete(track)
        return decoded
      })
      .catch(error => {
        console.warn('菜单配乐解码失败', track, error)
        this.rawBytes.delete(track)
        return undefined
      })
      .finally(() => { this.decodeInflight.delete(track) })

    this.decodeInflight.set(track, task)
    return task
  }

  private startDesiredOnRunningCtx(): void {
    const c = this.ctx, master = this.master, recordBus = this.recordBus
    if (!c || !master || !recordBus || c.state !== 'running' || !this.active || this.loading || this.disposed) return

    if (this.inTavern && this.recordPaused) return
    const track = this.desiredTrack
    if (this.current?.track === track) return

    this.startingTrack = track
    const reqToken = ++this.token

    void this.decodeTrack(track, c).then(buffer => {
      if (reqToken !== this.token || this.disposed || !this.active || this.loading) return
      this.startingTrack = undefined
      if (c.state !== 'running' || this.current?.track === track) return
      if (!buffer) {
        if (this.inTavern && this.hallTrack === track) {
          this.unavailable.add(track)
          if (!this.current) {
            this.advanceRecord()
            return
          }
          this.recordError = '唱片暂时无法播放，请另选一首'
          this.hallTrack = this.current.track
          this.resumeAt = undefined
          this.sync(this.fallbackWeather, true, this.fullPresence)
        }
        return
      }

      const hadPrev = !!this.current
      const lifting = track === 'tavern' && this.loadedRecordId !== track && this.liftStartAt > 0
      // A natural end has already cleared current. The committed label
      // still identifies a disc change, unlike pause/resume and first entry.
      const changing = this.inTavern && !lifting && !!this.loadedRecordId && this.loadedRecordId !== track
      this.fadeOutCurrent(lifting ? 2.6 : changing ? discFadeOut : .75)

      const info = tracks[track]
      const gain = c.createGain()
      const src = c.createBufferSource()
      src.buffer = buffer
      src.loop = !this.inTavern

      const t = c.currentTime
      const dropAt = t + (changing && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
        ? discFadeOut : needleDrop)
      const when = lifting ? Math.max(t + .004, this.liftStartAt) : changing ? dropAt + grooveLeadIn : t + .004
      const offset = (this.inTavern ? this.resumeAt : undefined) ??
        (track === 'tavern' && this.loadedRecordId === track ? tavernIntroEnd : 0)
      const remaining = (track === 'tavern' ? tavernEnd : buffer.duration) - offset
      const node:ActiveNode = {track,src,gain,startedAt:when,offset,changing,endsAt:Infinity}
      const fadeStart = changing ? when : t
      const fadeIn = !changing && hadPrev ? .9 : discFadeIn
      gain.gain.setValueAtTime(0,fadeStart)
      gain.gain.linearRampToValueAtTime(info.gain,fadeStart + Math.min(fadeIn, remaining * .45))
      if (!src.loop) fadeRecordTail(node,when,remaining)

      src.connect(gain)
      gain.connect(this.inTavern ? recordBus : master)
      src.onended = () => {
        this.fading.delete(node)
        src.disconnect()
        gain.disconnect()
        // stop() also dispatches ended. A pause, skip, loading screen or
        // battle removes the old node from current before stopping it.
        if (this.current?.src !== src) return
        this.current = undefined
        if (this.inTavern && this.active && !this.disposed && !this.loading &&
            !this.recordPaused && !this.startingTrack && this.desiredTrack === track) {
          this.advanceRecord()
        }
      }
      if (track === 'tavern') src.start(when, offset, remaining)
      else src.start(when, offset)
      this.current = node
      if (this.inTavern) {
        this.resumeAt = undefined
        this.loadedRecordId = track
        if (changing && !this.jukeboxMuted && !this.muted && !this.hidden) this.vinyl.play(c,recordBus,t,dropAt)
      }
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
    this.fadeOutCurrent(0)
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
    this.fadeOutCurrent(0)
    if (this.ctx && this.ctx.state !== 'closed') {
      void this.ctx.close().catch(() => {})
    }
    this.rawBytes.clear()
    this.rawInflight.clear()
    this.buffers.clear()
    this.decodeInflight.clear()
  }
}
