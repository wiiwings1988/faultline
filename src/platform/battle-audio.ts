// PLACEHOLDER_SC2: In-match victory/defeat stingers & dynamic battlefield ambience mixer (no in-match BGM).
// Keeps Main Menu boot 0 KB heavier by lazy-loading `music-<race>.js` (outcome stingers only) and `sfx-ambience.js` in battle,
// crossfading tileset/weather beds + camera-proximity world loops (Vespene Geysers, Zerg Creep, burning
// Terran structures, coastal/river water) and syncing thunderclaps to live lightning flashes.
import {D, isGasExtractorKind, type Entity, type MapId, type Sc2Race, type Scenario} from '../domain/shared.ts'
import type {ChunkLoaderPort, Rect} from '../application/contracts.ts'
import {
  clipToArrayBufferCopy,
  loadAudioClipRecord,
  readCachedPackAudioBuffers,
  writeCachedPackAudioBuffers,
  type RawAudioClip,
} from './pcm-cache.ts'

export type AmbienceWeatherId = 'clear' | 'rain' | 'snow' | 'wind' | 'sand'

export interface BattleEnvironmentAudioInput {
  readonly map: MapId
  readonly scene: 'whitebox' | 'terrain'
  readonly weather: AmbienceWeatherId
  readonly flash: number
  readonly creepActive: boolean
}

export interface BattleAudioFrameInput {
  readonly scenario: Scenario
  readonly playerRace: Sc2Race
  readonly tick: number
  readonly playing: boolean
  readonly paused: boolean
  readonly muted: boolean
  readonly winner: number | null
  readonly entities: readonly Entity[]
  readonly view: Rect
  readonly env: BattleEnvironmentAudioInput
}

type LoopKey =
  | 'amb_clear'
  | 'amb_lush'
  | 'amb_rain'
  | 'amb_snow'
  | 'amb_wind'
  | 'amb_sand'
  | 'amb_water'
  | 'amb_vespene'
  | 'amb_creep'
  | 'amb_fire'

type RunningLoop = {
  src: AudioBufferSourceNode
  gain: GainNode
  panner?: StereoPannerNode
  stopping?: boolean
  lastGain?: number
  lastPan?: number
}

function decodeDataUrlBytes(dataUrl: string): Uint8Array {
  const comma = dataUrl.indexOf(',')
  const b64 = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl
  const bin = atob(b64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return bytes
}

function isTerranBuildingKind(kind: Entity['kind']): boolean {
  if (!D[kind]?.building) return false
  return (
    kind === 'hq' || kind === 'bay' || kind === 'relay' || kind === 'turret' ||
    kind === 'sc2_command_center' || kind === 'sc2_orbital_command' || kind === 'sc2_planetary_fortress' ||
    kind === 'sc2_supply_depot' || kind === 'sc2_supply_depot_lowered' || kind === 'sc2_refinery' ||
    kind === 'sc2_barracks' || kind === 'sc2_engineering_bay' || kind === 'sc2_bunker' ||
    kind === 'sc2_missile_turret' || kind === 'sc2_sensor_tower' || kind === 'sc2_ghost_academy' ||
    kind === 'sc2_factory' || kind === 'sc2_armory' || kind === 'sc2_starport' ||
    kind === 'sc2_fusion_core' || kind === 'sc2_tech_lab' || kind === 'sc2_reactor' ||
    kind === 'sc2_auto_turret'
  )
}

function isZergCreepEmitterKind(kind: Entity['kind']): boolean {
  return (
    kind === 'sc2_hatchery' || kind === 'sc2_lair' || kind === 'sc2_hive' ||
    kind === 'sc2_creep_tumor' || kind === 'sc2_spawning_pool' || kind === 'sc2_evolution_chamber' ||
    kind === 'sc2_roach_warren' || kind === 'sc2_baneling_nest' || kind === 'sc2_hydralisk_den' ||
    kind === 'sc2_lurker_den' || kind === 'sc2_infestation_pit' || kind === 'sc2_spire' ||
    kind === 'sc2_greater_spire' || kind === 'sc2_nydus_network' || kind === 'sc2_ultralisk_cavern' ||
    kind === 'sc2_spine_crawler' || kind === 'sc2_spore_crawler'
  )
}

export class BattleAudio {
  private readonly loader: ChunkLoaderPort
  private ctx?: AudioContext
  private master?: GainNode
  private musicBus?: GainNode
  private ambienceBus?: GainNode

  private muted = false
  private hidden = false
  private active = false
  private disposed = false

  // Racial music & stingers
  private readonly musicPacks = new Map<Sc2Race, {
    tracks: AudioBuffer[]
    victory: AudioBuffer[]
    defeat: AudioBuffer[]
  }>()
  private readonly musicLoading = new Set<Sc2Race>()
  private readonly musicJobs = new Map<Sc2Race, Promise<void>>()
  private desiredRace: Sc2Race = 'terran'
  private activeMusic?: {
    race: Sc2Race
    trackIdx: number
    src: AudioBufferSourceNode
    gain: GainNode
  }
  private trackCursor: Record<Sc2Race, number> = {terran: 0, zerg: 0, protoss: 0}
  private activeStinger?: {src: AudioBufferSourceNode; gain: GainNode}
  private announcedWinner: number | null = null
  private duckUntil = 0

  // Ambience & proximity world loops
  private ambienceLoaded = false
  private ambienceLoading = false
  private ambienceJob?: Promise<void>
  private readonly ambienceBuffers = new Map<string, AudioBuffer[]>()
  private readonly runningLoops = new Map<LoopKey, RunningLoop>()
  private thunderCursor = 0
  private prevFlash = 0
  private lastThunderAt = -99
  private lastAmbScale = -1

  // Throttled proximity scan cache (~10 Hz)
  private lastScanMs = -999
  private proxVespene = 0
  private proxVespenePan = 0
  private proxCreep = 0
  private proxFire = 0
  private proxFirePan = 0
  private proxWater = 0

  constructor(loader: ChunkLoaderPort) {
    this.loader = loader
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
        const musicBus = ctx.createGain()
        const ambienceBus = ctx.createGain()
        master.gain.value = this.muted || this.hidden ? 0 : 1
        musicBus.gain.value = 1
        ambienceBus.gain.value = 1
        musicBus.connect(master)
        ambienceBus.connect(master)
        master.connect(ctx.destination)
        this.ctx = ctx
        this.master = master
        this.musicBus = musicBus
        this.ambienceBus = ambienceBus
      } catch {
        return undefined
      }
    }
    return this.ctx
  }

  unlock(): void {
    if (this.disposed) return
    const c = this.ensureContext()
    if (c && c.state !== 'running') {
      void c.resume().catch(() => {})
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
    this.syncMasterGain(hidden ? .10 : .30)
    if (!hidden && this.active && this.ctx && this.ctx.state !== 'running') {
      void this.ctx.resume().catch(() => {})
    }
  }

  /** Briefly ducks in-match music when tactical advisor VO speaks. */
  duckMusic(durationSec = 2.4): void {
    const c = this.ctx
    if (!c || c.state !== 'running') return
    this.duckUntil = Math.max(this.duckUntil, c.currentTime + durationSec)
  }

  private syncMasterGain(rampSec = .2): void {
    const c = this.ctx, m = this.master
    if (!c || !m || c.state === 'closed') return
    const target = this.muted || this.hidden || !this.active ? 0 : 1
    if (c.state !== 'running') {
      m.gain.value = target
      return
    }
    const t = c.currentTime
    m.gain.cancelScheduledValues(t)
    m.gain.setValueAtTime(m.gain.value, t)
    m.gain.linearRampToValueAtTime(target, t + rampSec)
  }

  private ensureMusicPack(race: Sc2Race): Promise<void> {
    if (this.musicPacks.has(race)) return Promise.resolve()
    const existing = this.musicJobs.get(race)
    if (existing) return existing
    const c = this.ensureContext()
    if (!c || c.state === 'closed') return Promise.resolve()
    this.musicLoading.add(race)
    const packId = `presentation/sc2/packs/music-${race}.js`
    const job = (async () => {
      const cached = await readCachedPackAudioBuffers(c, packId)
      if (cached) {
        if (!this.disposed) {
          this.musicPacks.set(race, {
            tracks: [],
            victory: cached.victory ?? [],
            defeat: cached.defeat ?? [],
          })
        }
        return
      }
      const raw = await loadAudioClipRecord(this.loader, packId)
      if (this.disposed || !this.ctx || this.ctx.state === 'closed') return
      const decodeGroup = async (clips?: readonly RawAudioClip[]): Promise<AudioBuffer[]> => {
        if (!clips?.length) return []
        const res = await Promise.all(clips.map(async clip => {
          if (!clip || this.disposed || !this.ctx || (this.ctx.state as AudioContextState) === 'closed') return null
          try {
            return await c.decodeAudioData(clipToArrayBufferCopy(clip))
          } catch {
            return null
          }
        }))
        return res.filter((b): b is AudioBuffer => Boolean(b))
      }
      const [victory, defeat] = await Promise.all([
        decodeGroup(raw.victory),
        decodeGroup(raw.defeat),
      ])
      if (!this.disposed && (victory.length || defeat.length)) {
        this.musicPacks.set(race, {tracks: [], victory, defeat})
        writeCachedPackAudioBuffers(packId, c.sampleRate, {victory, defeat})
      }
    })().catch(() => {}).finally(() => {
      this.musicLoading.delete(race)
      this.musicJobs.delete(race)
    })
    this.musicJobs.set(race, job)
    return job
  }

  private ensureAmbiencePack(): Promise<void> {
    if (this.ambienceLoaded) return Promise.resolve()
    if (this.ambienceJob) return this.ambienceJob
    const c = this.ensureContext()
    if (!c || c.state === 'closed') return Promise.resolve()
    this.ambienceLoading = true
    const packId = 'presentation/sc2/packs/sfx-ambience.js'
    const job = (async () => {
      const cached = await readCachedPackAudioBuffers(c, packId)
      if (cached) {
        if (!this.disposed) {
          for (const [key, buffers] of Object.entries(cached)) {
            if (buffers.length) this.ambienceBuffers.set(key, buffers)
          }
          this.ambienceLoaded = true
        }
        return
      }
      const raw = await loadAudioClipRecord(this.loader, packId)
      if (this.disposed || !this.ctx || this.ctx.state === 'closed') return
      const entries = Object.entries(raw).filter((e): e is [string, readonly RawAudioClip[]] => Boolean(e[1]?.length))
      for (const [key, clips] of entries) {
        if (this.disposed || !this.ctx || (this.ctx.state as AudioContextState) === 'closed') return
        if (this.ambienceBuffers.has(key)) continue
        const decoded: AudioBuffer[] = []
        for (const clip of clips) {
          if (!clip || this.disposed || !this.ctx || (this.ctx.state as AudioContextState) === 'closed') return
          try {
            const buf = await c.decodeAudioData(clipToArrayBufferCopy(clip))
            if (buf) decoded.push(buf)
          } catch { /* ignore */ }
        }
        if (decoded.length) this.ambienceBuffers.set(key, decoded)
        await new Promise<void>(resolve => setTimeout(resolve, 0))
      }
      this.ambienceLoaded = true
      writeCachedPackAudioBuffers(packId, c.sampleRate, this.ambienceBuffers)
    })().catch(() => {}).finally(() => {
      this.ambienceLoading = false
      this.ambienceJob = undefined
    })
    this.ambienceJob = job
    return job
  }

  /** Pre-warms racial stingers & battlefield ambience (instant when warm or cached in IndexedDB; capped so progress bar never stalls). */
  async prepareForMatch(scenario: Scenario, playerRace: Sc2Race, maxWaitMs = 120): Promise<void> {
    if (this.disposed) return
    this.ensureContext()
    const jobs: Promise<void>[] = [this.ensureAmbiencePack()]
    if (scenario === 'sc2') {
      jobs.push(this.ensureMusicPack(playerRace))
    }
    await Promise.race([
      Promise.allSettled(jobs).then(() => {}),
      new Promise<void>(resolve => window.setTimeout(resolve, maxWaitMs)),
    ])
  }

  private stopActiveMusic(fadeSec = .5): void {
    const prev = this.activeMusic
    if (!prev) return
    this.activeMusic = undefined
    const c = this.ctx
    if (!c || c.state === 'closed') return
    try {
      prev.src.onended = null
      if (c.state !== 'running' || fadeSec <= .02) {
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
      window.setTimeout(() => {
        try { prev.src.disconnect(); prev.gain.disconnect() } catch { /* ignore */ }
      }, Math.ceil((fadeSec + .1) * 1000))
    } catch { /* already stopped */ }
  }

  private stopStinger(): void {
    const prev = this.activeStinger
    if (!prev) return
    this.activeStinger = undefined
    try {
      prev.src.onended = null
      prev.src.stop()
      prev.src.disconnect()
      prev.gain.disconnect()
    } catch { /* ignore */ }
  }

  /** Plays authentic racial Victory / Defeat stinger; returns true if decoded stinger was ready and played. */
  playOutcomeStinger(race: Sc2Race, win: boolean): boolean {
    const c = this.ensureContext()
    if (!c || !this.musicBus || this.muted || c.state !== 'running') return false
    const pack = this.musicPacks.get(race)
    const pool = win ? pack?.victory : pack?.defeat
    if (!pool?.length) {
      this.ensureMusicPack(race)
      return false
    }
    this.stopActiveMusic(.45)
    this.stopStinger()
    const buf = pool[0]
    const gain = c.createGain()
    const src = c.createBufferSource()
    const t = c.currentTime
    src.buffer = buf
    gain.gain.setValueAtTime(.48, t)
    src.connect(gain)
    gain.connect(this.musicBus)
    const entry = {src, gain}
    this.activeStinger = entry
    src.onended = () => {
      if (this.activeStinger === entry) this.activeStinger = undefined
      try { src.disconnect(); gain.disconnect() } catch { /* ignore */ }
    }
    src.start(t + .01)
    return true
  }

  private pumpMusic(race: Sc2Race, _paused: boolean, winner: number | null): void {
    const c = this.ctx, bus = this.musicBus
    if (!c || !bus || c.state !== 'running' || !this.active) return

    if (this.activeMusic) {
      this.stopActiveMusic(.25)
    }

    if (winner !== null) {
      if (this.announcedWinner !== winner) {
        this.announcedWinner = winner
        this.playOutcomeStinger(race, winner === 0)
      }
      return
    }
    if (this.announcedWinner !== null) {
      this.announcedWinner = null
      this.stopStinger()
    }

    // Pre-decode lightweight Victory/Defeat stingers only; in-match continuous BGM is disabled by producer decision.
    this.desiredRace = race
    void this.ensureMusicPack(race)
  }

  private setLoopTarget(key: LoopKey, targetGain: number, pan = 0): void {
    const c = this.ctx, bus = this.ambienceBus
    if (!c || !bus || c.state !== 'running') return
    const existing = this.runningLoops.get(key)
    const now = c.currentTime

    if (targetGain <= .0025) {
      if (existing && !existing.stopping) {
        existing.stopping = true
        existing.gain.gain.cancelScheduledValues(now)
        existing.gain.gain.setTargetAtTime(.0001, now, .18)
        try { existing.src.stop(now + .75) } catch { /* ignore */ }
      }
      return
    }

    const clampedPan = Math.max(-1, Math.min(1, pan)) * .65
    if (existing && !existing.stopping) {
      if (Math.abs(targetGain - (existing.lastGain ?? -1)) >= .002) {
        existing.gain.gain.setTargetAtTime(targetGain, now, .22)
        existing.lastGain = targetGain
      }
      if (existing.panner && Math.abs(clampedPan - (existing.lastPan ?? 99)) >= .005) {
        existing.panner.pan.setTargetAtTime(clampedPan, now, .22)
        existing.lastPan = clampedPan
      }
      return
    }

    const buf = this.ambienceBuffers.get(key)?.[0]
    if (!buf) return

    const gain = c.createGain()
    gain.gain.setValueAtTime(.0001, now)
    gain.gain.setTargetAtTime(targetGain, now, .28)
    const panner = c.createStereoPanner ? c.createStereoPanner() : undefined
    if (panner) panner.pan.setValueAtTime(clampedPan, now)

    const src = c.createBufferSource()
    src.buffer = buf
    src.loop = true
    src.connect(gain)
    if (panner) {
      gain.connect(panner)
      panner.connect(bus)
    } else {
      gain.connect(bus)
    }
    const entry: RunningLoop = {src, gain, panner, lastGain: targetGain, lastPan: clampedPan}
    this.runningLoops.set(key, entry)
    src.onended = () => {
      if (this.runningLoops.get(key) === entry) this.runningLoops.delete(key)
      try {
        src.disconnect()
        gain.disconnect()
        panner?.disconnect()
      } catch { /* ignore */ }
    }
    // Stagger initial loop offset slightly so layered beds feel organic
    const offset = buf.duration > 2 ? (Math.random() * buf.duration * .6) : 0
    src.start(now + .01, offset)
  }

  private maybePlayThunder(flash: number): void {
    const c = this.ctx, bus = this.ambienceBus
    const prev = this.prevFlash
    this.prevFlash = flash
    if (!c || !bus || c.state !== 'running' || this.muted || this.hidden) return
    if (!(flash >= .42 && prev < .30)) return
    const now = c.currentTime
    if (now - this.lastThunderAt < 2.2) return
    const pool = this.ambienceBuffers.get('thunder')
    if (!pool?.length) return

    this.lastThunderAt = now
    const buf = pool[this.thunderCursor % pool.length]
    this.thunderCursor = (this.thunderCursor + 1) % pool.length

    const gain = c.createGain()
    const panner = c.createStereoPanner ? c.createStereoPanner() : undefined
    if (panner) panner.pan.value = (Math.random() * 2 - 1) * .55
    const delay = .16 + Math.random() * .26
    const startAt = now + delay
    gain.gain.setValueAtTime(.34 + Math.min(.14, flash * .12), startAt)

    const src = c.createBufferSource()
    src.buffer = buf
    src.playbackRate.value = .94 + Math.random() * .12
    src.connect(gain)
    if (panner) {
      gain.connect(panner)
      panner.connect(bus)
    } else {
      gain.connect(bus)
    }
    src.onended = () => {
      try { src.disconnect(); gain.disconnect(); panner?.disconnect() } catch { /* ignore */ }
    }
    src.start(startAt)
  }

  private scanViewportProximity(nowMs: number, input: BattleAudioFrameInput): void {
    if (nowMs - this.lastScanMs < 110) return
    this.lastScanMs = nowMs

    const {view, entities, env} = input
    const cx = view.x + view.w * .5
    const cy = view.y + view.h * .5
    const halfW = Math.max(120, view.w * .58)
    const halfH = Math.max(100, view.h * .58)

    let vespWeight = 0
    let vespPanAcc = 0
    let creepCount = 0
    let fireWeight = 0
    let firePanAcc = 0

    for (const e of entities) {
      if (e.hp <= 0) continue
      const dx = e.x - cx
      const dy = e.y - cy
      if (Math.abs(dx) > halfW || Math.abs(dy) > halfH) continue
      const normDist = Math.hypot(dx / halfW, dy / halfH)
      if (normDist > 1.15) continue
      const closeness = Math.max(0, 1 - normDist * .78)
      const pan = Math.max(-1, Math.min(1, dx / Math.max(1, view.w * .5)))

      if (e.kind === 'sc2_geyser' || isGasExtractorKind(e.kind)) {
        if ((e.reserve ?? 1) > 0) {
          vespWeight += closeness
          vespPanAcc += pan * closeness
        }
      }
      if (isZergCreepEmitterKind(e.kind)) {
        creepCount += closeness
      }
      const maxHp = e.maxHp ?? D[e.kind]?.hp ?? 0
      if (isTerranBuildingKind(e.kind) && (e.build ?? 1) >= 1 && maxHp > 0 && e.hp < maxHp * .55) {
        const dmgSeverity = 1 - e.hp / Math.max(1, maxHp * .55)
        const w = closeness * (.55 + .45 * dmgSeverity)
        fireWeight += w
        firePanAcc += pan * w
      }
    }

    this.proxVespene = Math.min(1, vespWeight * .62)
    this.proxVespenePan = vespWeight > .01 ? vespPanAcc / vespWeight : 0
    this.proxCreep = env.creepActive
      ? Math.min(1, Math.max(.22, creepCount * .45))
      : Math.min(1, creepCount * .42)
    this.proxFire = Math.min(1, fireWeight * .85)
    this.proxFirePan = fireWeight > .01 ? firePanAcc / fireWeight : 0
    this.proxWater = env.scene === 'terrain' && (env.map === 'coastal' || env.map === 'storm')
      ? (env.map === 'coastal' ? .85 : .55)
      : 0
  }

  /** Called when battle is hidden behind an out-of-game overlay; stops active loops while retaining decoded AudioBuffers. */
  suspendBattlefield(): void {
    this.active = false
    this.announcedWinner = null
    this.prevFlash = 0
    this.lastAmbScale = -1
    this.stopActiveMusic(.15)
    this.stopStinger()
    for (const loop of this.runningLoops.values()) {
      try {
        loop.src.onended = null
        loop.src.stop()
        loop.src.disconnect()
        loop.gain.disconnect()
        loop.panner?.disconnect()
      } catch { /* ignore */ }
    }
    this.runningLoops.clear()
    this.syncMasterGain(.15)
  }

  /** Called every render frame while in an active battle view. */
  update(nowMs: number, input: BattleAudioFrameInput): void {
    if (this.disposed) return
    this.mute(input.muted)
    if (!this.active) {
      this.active = true
      this.syncMasterGain(.25)
    }

    const c = this.ensureContext()
    if (!c) return
    this.ensureAmbiencePack()
    if (input.scenario === 'sc2') {
      this.ensureMusicPack(input.playerRace)
    }
    if (c.state !== 'running') return

    // 1. Racial BGM & Victory/Defeat Stingers
    if (input.scenario === 'sc2') {
      this.pumpMusic(input.playerRace, input.paused, input.winner)
    } else {
      this.stopActiveMusic(.4)
    }

    // 2. Battlefield Tileset, Weather, Thunder & Proximity Loops
    const ambScale = input.paused ? .30 : (input.winner !== null ? .45 : 1.0)
    if (this.ambienceBus && Math.abs(ambScale - this.lastAmbScale) >= .002) {
      this.ambienceBus.gain.setTargetAtTime(ambScale, c.currentTime, .20)
      this.lastAmbScale = ambScale
    }
    if (!this.ambienceLoaded) return

    if (!input.paused) {
      this.maybePlayThunder(input.env.flash)
    }
    this.scanViewportProximity(nowMs, input)

    const {map, scene, weather} = input.env
    const lushMap = map === 'coastal' || map === 'storm' || map === 'local'
    const baseGain = scene === 'terrain'
      ? (weather === 'clear' ? .14 : .065)
      : .075

    this.setLoopTarget('amb_clear', lushMap ? 0 : baseGain)
    this.setLoopTarget('amb_lush', lushMap ? baseGain : 0)
    this.setLoopTarget('amb_rain', scene === 'terrain' && weather === 'rain' ? .23 : 0)
    this.setLoopTarget('amb_snow', scene === 'terrain' && weather === 'snow' ? .18 : 0)
    this.setLoopTarget(
      'amb_wind',
      scene === 'terrain'
        ? (weather === 'wind' ? .21 : weather === 'sand' ? .10 : weather === 'snow' ? .06 : 0)
        : 0,
    )
    this.setLoopTarget('amb_sand', scene === 'terrain' && weather === 'sand' ? .24 : 0)

    this.setLoopTarget('amb_water', this.proxWater * .12)
    this.setLoopTarget('amb_vespene', this.proxVespene * .14, this.proxVespenePan)
    this.setLoopTarget('amb_creep', this.proxCreep * .13)
    this.setLoopTarget('amb_fire', this.proxFire * .19, this.proxFirePan)
  }

  /** Frees 100% of decoded PCM buffers and running sources when unloading In-Game Realm. */
  unloadAssets(): void {
    if (this.disposed) return
    this.active = false
    this.announcedWinner = null
    this.prevFlash = 0
    this.lastAmbScale = -1
    this.stopActiveMusic(.02)
    this.stopStinger()
    for (const loop of this.runningLoops.values()) {
      try {
        loop.src.onended = null
        loop.src.stop()
        loop.src.disconnect()
        loop.gain.disconnect()
        loop.panner?.disconnect()
      } catch { /* ignore */ }
    }
    this.runningLoops.clear()
    this.musicPacks.clear()
    this.musicLoading.clear()
    this.musicJobs.clear()
    this.ambienceBuffers.clear()
    this.ambienceLoaded = false
    this.ambienceLoading = false
    this.ambienceJob = undefined
    if (this.ctx && this.ctx.state === 'running') {
      void this.ctx.suspend().catch(() => {})
    }
  }

  dispose(): void {
    if (this.disposed) return
    this.unloadAssets()
    this.disposed = true
    if (this.ctx && this.ctx.state !== 'closed') {
      void this.ctx.close().catch(() => {})
    }
  }
}
