// PLACEHOLDER_SC2: Distance-filtered, tucked-under-BGM Main Menu battlefield SFX, unified English (`en`) Terran
// voices (death screams, hurt cries, tactical radio comms), Zerg swarm creature soundscape, and weather ambience mixer.
// Uses three coordinated sub-buses under `master`:
// 1. `combatBus` (85 Hz HPF -> 1950/2950 Hz LPF @ ~0.155/0.215 gain): muffled gunfire, flame wash, steam.
// 2. `zergBus`   (140 Hz HPF -> 2100 Hz chitin/creature formant -> 3650/4450 Hz LPF @ ~0.235/0.305 gain):
//    Zergling ramp-charge chittering, melee claw slashes, swarm battle shrieks, death screeches, Baneling gurgles/bursts.
// 3. `voiceBus`  (210 Hz HPF -> 1550 Hz helmet-comm presence -> 3900/4600 Hz LPF @ ~0.255/0.32 gain): monophonic
//    priority English Terran voices (`death > hurt > comm`).
import type {
  ChunkLoaderPort,
  MenuBattleAudioFrame,
  MenuBattleCueKind,
} from '../application/contracts.ts'
import {
  clipToArrayBufferCopy,
  loadAudioClipRecord,
  readCachedPackAudioBuffers,
  writeCachedPackAudioBuffers,
  type RawAudioClip,
} from './pcm-cache.ts'
import {createTavernRiftSound} from './tavern-rift-sound.ts'

const MENU_COMBAT_PACK_ID = 'presentation/sc2/packs/sfx-menu-battle.js'
const AMBIENCE_PACK_ID = 'presentation/sc2/packs/sfx-ambience.js'

type AmbLoopKey =
  | 'amb_clear'
  | 'amb_rain'
  | 'amb_snow'
  | 'amb_wind'
  | 'amb_sand'
  | 'amb_water'
  | 'amb_creep'

type ActiveLoop = {
  src: AudioBufferSourceNode
  gain: GainNode
  stopping?: boolean
}

type VoicePriority = 1 | 2 | 3 // 1 = comm, 2 = hurt, 3 = death scream

type CueProfile = {
  readonly minGap: number
  readonly jitterGap: number
  readonly gain: number
  readonly maxDuration?: number
  readonly rateMin: number
  readonly rateSpan: number
  readonly bus?: 'combat' | 'zerg'
  readonly voicePriority?: VoicePriority
}

const CUE_PROFILES: Record<MenuBattleCueKind, CueProfile> = {
  rifle:               {minGap: 0.25, jitterGap: 0.17, gain: 0.34, maxDuration: 0.185, rateMin: 0.95, rateSpan: 0.08, bus: 'combat'},
  flame_launch:        {minGap: 0.82, jitterGap: 0.24, gain: 0.45, rateMin: 0.94, rateSpan: 0.08, bus: 'combat'},
  flame_impact:        {minGap: 0.96, jitterGap: 0.30, gain: 0.34, rateMin: 0.94, rateSpan: 0.09, bus: 'combat'},
  death_fire:          {minGap: 0.56, jitterGap: 0.24, gain: 0.36, rateMin: 0.95, rateSpan: 0.08, bus: 'combat'},

  // Dedicated Zerg Swarm creature & acid cues routed through `zergBus` (preserving 2-3.6 kHz chitter/screech formants)
  zerg_swarm:          {minGap: 0.85, jitterGap: 0.55, gain: 0.44, rateMin: 0.93, rateSpan: 0.14, bus: 'zerg'},
  zerg_shriek:         {minGap: 0.72, jitterGap: 0.45, gain: 0.46, rateMin: 0.93, rateSpan: 0.14, bus: 'zerg'},
  zerg_claw:           {minGap: 0.26, jitterGap: 0.16, gain: 0.42, rateMin: 0.94, rateSpan: 0.12, bus: 'zerg'},
  zerg_death:          {minGap: 0.32, jitterGap: 0.20, gain: 0.48, rateMin: 0.93, rateSpan: 0.14, bus: 'zerg'},
  death_gore:          {minGap: 0.46, jitterGap: 0.22, gain: 0.38, rateMin: 0.95, rateSpan: 0.10, bus: 'zerg'},
  baneling_vocal:      {minGap: 1.45, jitterGap: 0.65, gain: 0.46, rateMin: 0.95, rateSpan: 0.10, bus: 'zerg'},
  baneling_burst:      {minGap: 0.38, jitterGap: 0.10, gain: 0.52, rateMin: 0.92, rateSpan: 0.10, bus: 'zerg'},

  // Unified English (`en`) Terran unit voices routed through `voiceBus`
  voice_marine_death:  {minGap: 0.90, jitterGap: 0.25, gain: 0.56, rateMin: 0.97, rateSpan: 0.06, voicePriority: 3},
  voice_firebat_death: {minGap: 0.90, jitterGap: 0.25, gain: 0.58, rateMin: 0.97, rateSpan: 0.05, voicePriority: 3},
  voice_medic_death:   {minGap: 0.90, jitterGap: 0.25, gain: 0.54, rateMin: 0.98, rateSpan: 0.04, voicePriority: 3},
  voice_marine_hurt:   {minGap: 5.20, jitterGap: 2.00, gain: 0.48, rateMin: 0.98, rateSpan: 0.04, voicePriority: 2},
  voice_firebat_hurt:  {minGap: 4.80, jitterGap: 2.00, gain: 0.50, rateMin: 0.98, rateSpan: 0.04, voicePriority: 2},
  voice_medic_hurt:    {minGap: 6.00, jitterGap: 2.00, gain: 0.46, rateMin: 0.99, rateSpan: 0.03, voicePriority: 2},
  voice_marine_comm:   {minGap: 4.20, jitterGap: 2.20, gain: 0.43, rateMin: 0.99, rateSpan: 0.02, voicePriority: 1},
  voice_firebat_comm:  {minGap: 4.20, jitterGap: 2.20, gain: 0.45, rateMin: 0.99, rateSpan: 0.02, voicePriority: 1},
  voice_medic_comm:    {minGap: 4.50, jitterGap: 2.40, gain: 0.44, rateMin: 0.99, rateSpan: 0.02, voicePriority: 1},
}

export class MenuBattleAudio {
  private readonly loader: ChunkLoaderPort
  private ctx?: AudioContext
  private master?: GainNode
  private combatBus?: GainNode
  private zergBus?: GainNode
  private voiceBus?: GainNode
  private ambienceBus?: GainNode
  private highpass?: BiquadFilterNode
  private lowpass?: BiquadFilterNode
  private zergLowpass?: BiquadFilterNode
  private voiceLowpass?: BiquadFilterNode
  private steamGain?: GainNode
  private steamSrc?: AudioBufferSourceNode
  // Undefined is armed. Null keeps an interrupted lift silent until its end.
  private rift?: ReturnType<typeof createTavernRiftSound> | null

  private muted = false
  private hidden = false
  private active = false
  private disposed = false

  private combatLoaded = false
  private combatLoading = false
  private ambienceLoaded = false
  private ambienceLoading = false

  private readonly combatSamples = new Map<string, AudioBuffer[]>()
  private readonly ambienceSamples = new Map<string, AudioBuffer[]>()
  private readonly variantCursor = new Map<string, number>()
  private readonly nextCueAt = new Map<MenuBattleCueKind, number>()
  private readonly loops = new Map<AmbLoopKey, ActiveLoop>()
  private activeCombatShots: number[] = []
  private activeZergShots: number[] = []
  private activeVoice?: {
    src: AudioBufferSourceNode
    gain: GainNode
    priority: VoicePriority
    endAt: number
  }
  private nextRadioFreeAt = 0
  private replyTimer = 0

  private prevFlash = 0
  private lastThunderAt = -99
  private thunderCursor = 0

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
        const highpass = ctx.createBiquadFilter()
        const lowpass = ctx.createBiquadFilter()
        const combatBus = ctx.createGain()
        const ambienceBus = ctx.createGain()

        highpass.type = 'highpass'
        highpass.frequency.value = 85
        highpass.Q.value = 0.6

        lowpass.type = 'lowpass'
        lowpass.frequency.value = 1950
        lowpass.Q.value = 0.58

        // Dedicated Zerg Swarm sub-bus: preserves 1.8-3.6 kHz insectoid chitter, claw slash & death-screech
        // presence from the right canyon while rolling off harshness so it never competes with Menu BGM.
        const zergBus = ctx.createGain()
        const zergHp = ctx.createBiquadFilter()
        zergHp.type = 'highpass'
        zergHp.frequency.value = 135
        zergHp.Q.value = 0.65
        const zergFormant = ctx.createBiquadFilter()
        zergFormant.type = 'peaking'
        zergFormant.frequency.value = 2100
        zergFormant.Q.value = 0.9
        zergFormant.gain.value = 1.8
        const zergLp = ctx.createBiquadFilter()
        zergLp.type = 'lowpass'
        zergLp.frequency.value = 3650
        zergLp.Q.value = 0.6

        // Dedicated English unit voice & helmet-radio sub-bus
        const voiceBus = ctx.createGain()
        const voiceHp = ctx.createBiquadFilter()
        voiceHp.type = 'highpass'
        voiceHp.frequency.value = 210
        voiceHp.Q.value = 0.7
        const voicePresence = ctx.createBiquadFilter()
        voicePresence.type = 'peaking'
        voicePresence.frequency.value = 1550
        voicePresence.Q.value = 0.95
        voicePresence.gain.value = 2.1
        const voiceLp = ctx.createBiquadFilter()
        voiceLp.type = 'lowpass'
        voiceLp.frequency.value = 3900
        voiceLp.Q.value = 0.62

        master.gain.value = 0
        combatBus.gain.value = 0.155
        zergBus.gain.value = 0.235
        voiceBus.gain.value = 0.255
        ambienceBus.gain.value = 0.85

        combatBus.connect(highpass)
        highpass.connect(lowpass)
        lowpass.connect(master)

        zergBus.connect(zergHp)
        zergHp.connect(zergFormant)
        zergFormant.connect(zergLp)
        zergLp.connect(master)

        voiceBus.connect(voiceHp)
        voiceHp.connect(voicePresence)
        voicePresence.connect(voiceLp)
        voiceLp.connect(master)

        ambienceBus.connect(master)
        master.connect(ctx.destination)

        // Continuous ultra-light procedural filtered white-noise node for Firebat chest steam venting (`activeVents`)
        const sr = ctx.sampleRate
        const noiseBuf = ctx.createBuffer(1, sr, sr)
        const ch = noiseBuf.getChannelData(0)
        let seed = 0x51a7e3
        for (let i = 0; i < sr; i++) {
          seed ^= seed << 13
          seed ^= seed >>> 17
          seed ^= seed << 5
          ch[i] = ((seed & 0xffff) / 32768) - 1
        }
        const steamFilter = ctx.createBiquadFilter()
        steamFilter.type = 'bandpass'
        steamFilter.frequency.value = 1520
        steamFilter.Q.value = 1.15
        const steamGain = ctx.createGain()
        steamGain.gain.value = 0
        const steamSrc = ctx.createBufferSource()
        steamSrc.buffer = noiseBuf
        steamSrc.loop = true
        steamSrc.connect(steamFilter)
        steamFilter.connect(steamGain)
        steamGain.connect(combatBus)
        steamSrc.start()

        this.ctx = ctx
        this.master = master
        this.combatBus = combatBus
        this.zergBus = zergBus
        this.voiceBus = voiceBus
        this.ambienceBus = ambienceBus
        this.highpass = highpass
        this.lowpass = lowpass
        this.zergLowpass = zergLp
        this.voiceLowpass = voiceLp
        this.steamGain = steamGain
        this.steamSrc = steamSrc
      } catch {
        return undefined
      }
    }
    return this.ctx
  }

  unlock(): void {
    if (this.disposed || this.muted || this.hidden || !this.active) return
    const ctx = this.ensureContext()
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => {})
    }
  }

  mute(nextMuted: boolean): void {
    if (this.muted === nextMuted) return
    this.muted = nextMuted
    if (nextMuted) {
      if (this.rift) this.stopTavernRift()
      window.clearTimeout(this.replyTimer)
      this.replyTimer = 0
      this.stopActiveVoice()
    }
    this.syncMasterGain(0.14)
  }

  setHidden(nextHidden: boolean): void {
    if (this.hidden === nextHidden) return
    this.hidden = nextHidden
    if (nextHidden) {
      if (this.rift) this.stopTavernRift()
      window.clearTimeout(this.replyTimer)
      this.replyTimer = 0
    }
    this.syncMasterGain(0.16)
  }

  private stopTavernRift(rearm = false): void {
    this.rift?.stop()
    this.rift = rearm ? undefined : null
  }

  syncTavernRift(progress: number | null, duration = 2.4): void {
    if (this.disposed) return
    if (progress === null) return this.stopTavernRift(true)
    if (this.rift === null) return
    const ctx = this.ctx, master = this.master, noise = this.steamSrc?.buffer
    if (!this.active || this.muted || this.hidden || !Number.isFinite(progress) ||
        progress < 0 || progress >= 1 || !Number.isFinite(duration) || duration <= 0 ||
        ctx?.state !== 'running' || !master || !noise) {
      return this.stopTavernRift()
    }
    try {
      this.rift ??= createTavernRiftSound(ctx, master, noise)
      this.rift.sync(progress, duration)
    } catch (error) {
      this.stopTavernRift()
      console.warn('酒馆穿梭音效已停用', error)
    }
  }

  private stopActiveVoice(): void {
    const cur = this.activeVoice
    if (!cur) return
    this.activeVoice = undefined
    const c = this.ctx
    if (!c || c.state === 'closed') return
    try {
      const t = c.currentTime
      cur.gain.gain.cancelScheduledValues(t)
      cur.gain.gain.setTargetAtTime(0, t, 0.014)
      cur.src.stop(t + 0.045)
    } catch { /* already ended */ }
  }

  private syncMasterGain(rampSec = 0.22): void {
    const c = this.ctx, m = this.master
    if (!c || !m || c.state === 'closed') return
    const target = !this.active || this.muted || this.hidden ? 0 : 1
    if (c.state !== 'running') {
      m.gain.value = target
      return
    }
    const t = c.currentTime
    m.gain.cancelScheduledValues(t)
    m.gain.setValueAtTime(m.gain.value, t)
    m.gain.linearRampToValueAtTime(target, t + rampSec)
  }

  private async decodePack(
    packId: string,
    targetMap: Map<string, AudioBuffer[]>,
  ): Promise<void> {
    const ctx = this.ensureContext()
    if (!ctx || ctx.state === 'closed') return
    const cached = await readCachedPackAudioBuffers(ctx, packId)
    if (cached) {
      for (const [k, bufs] of Object.entries(cached)) {
        if (bufs.length && !targetMap.has(k)) targetMap.set(k, bufs)
      }
      return
    }
    const pack = await loadAudioClipRecord(this.loader, packId)
    const out: Record<string, AudioBuffer[]> = {}
    for (const [k, rawClips] of Object.entries(pack)) {
      if (!Array.isArray(rawClips) || targetMap.has(k)) continue
      const decoded = (
        await Promise.all(
          (rawClips as readonly RawAudioClip[]).map(async clip => {
            try {
              return await ctx.decodeAudioData(clipToArrayBufferCopy(clip))
            } catch {
              return undefined
            }
          }),
        )
      ).filter((b): b is AudioBuffer => Boolean(b))
      if (decoded.length) {
        targetMap.set(k, decoded)
        out[k] = decoded
      }
    }
    writeCachedPackAudioBuffers(packId, ctx.sampleRate, out)
  }

  private ensurePacksLoaded(): void {
    if (!this.combatLoaded && !this.combatLoading) {
      this.combatLoading = true
      void this.decodePack(MENU_COMBAT_PACK_ID, this.combatSamples)
        .then(() => { this.combatLoaded = true })
        .catch(() => {})
        .finally(() => { this.combatLoading = false })
    }
    if (!this.ambienceLoaded && !this.ambienceLoading) {
      this.ambienceLoading = true
      void this.decodePack(AMBIENCE_PACK_ID, this.ambienceSamples)
        .then(() => { this.ambienceLoaded = true })
        .catch(() => {})
        .finally(() => { this.ambienceLoading = false })
    }
  }

  private setLoopGain(key: AmbLoopKey, targetGain: number): void {
    const c = this.ctx, bus = this.ambienceBus
    if (!c || !bus || c.state !== 'running') return
    const existing = this.loops.get(key)
    const now = c.currentTime

    if (targetGain <= 0.001) {
      if (existing && !existing.stopping) {
        existing.stopping = true
        existing.gain.gain.cancelScheduledValues(now)
        existing.gain.gain.setTargetAtTime(0, now, 0.18)
        const ref = existing
        window.setTimeout(() => {
          if (this.loops.get(key) === ref) {
            this.loops.delete(key)
            try { ref.src.stop(); ref.src.disconnect(); ref.gain.disconnect() } catch { /* ignore */ }
          }
        }, 650)
      }
      return
    }

    if (existing && !existing.stopping) {
      existing.gain.gain.setTargetAtTime(targetGain, now, 0.25)
      return
    }

    const pool = this.ambienceSamples.get(key)
    if (!pool?.length) return
    if (existing) {
      this.loops.delete(key)
      try { existing.src.stop(); existing.src.disconnect(); existing.gain.disconnect() } catch { /* ignore */ }
    }

    const src = c.createBufferSource()
    src.buffer = pool[0]
    src.loop = true
    const gain = c.createGain()
    gain.gain.setValueAtTime(0, now)
    gain.gain.setTargetAtTime(targetGain, now, 0.32)
    src.connect(gain)
    gain.connect(bus)
    src.start(now, Math.random() * Math.max(0, pool[0].duration * 0.6))
    this.loops.set(key, {src, gain})
  }

  private stopAllLoopsImmediate(): void {
    window.clearTimeout(this.replyTimer)
    this.replyTimer = 0
    this.stopActiveVoice()
    for (const entry of this.loops.values()) {
      try { entry.src.stop(); entry.src.disconnect(); entry.gain.disconnect() } catch { /* ignore */ }
    }
    this.loops.clear()
    if (this.steamGain && this.ctx && this.ctx.state !== 'closed') {
      this.steamGain.gain.setValueAtTime(0, this.ctx.currentTime)
    }
  }

  private triggerThunder(): void {
    const c = this.ctx, bus = this.ambienceBus
    if (!c || !bus || c.state !== 'running') return
    const pool = this.ambienceSamples.get('thunder')
    if (!pool?.length) return
    const now = c.currentTime
    if (now - this.lastThunderAt < 4.5) return
    this.lastThunderAt = now
    const buf = pool[this.thunderCursor++ % pool.length]
    const src = c.createBufferSource()
    src.buffer = buf
    src.playbackRate.value = 0.94 + Math.random() * 0.10
    const lp = c.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 2150
    const gain = c.createGain()
    gain.gain.setValueAtTime(0.26, now + 0.06)
    src.connect(lp)
    lp.connect(gain)
    gain.connect(bus)
    src.onended = () => {
      src.disconnect(); lp.disconnect(); gain.disconnect()
    }
    src.start(now + 0.08)
  }

  sync(frame: MenuBattleAudioFrame | null): void {
    if (this.disposed) return
    if (!frame) {
      this.stopTavernRift(true)
      if (!this.active) return
      this.active = false
      this.prevFlash = 0
      window.clearTimeout(this.replyTimer)
      this.replyTimer = 0
      this.syncMasterGain(0.18)
      window.setTimeout(() => {
        if (!this.active) this.stopAllLoopsImmediate()
      }, 240)
      return
    }

    const wasActive = this.active
    this.active = true
    if (this.muted || this.hidden) {
      this.syncMasterGain(0.16)
      return
    }

    const ctx = this.ensureContext()
    if (!ctx) return
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {})
    }
    if (ctx.state !== 'running') return

    if (!wasActive) {
      this.syncMasterGain(0.45)
    } else if ((this.master?.gain.value ?? 0) < 0.95) {
      this.syncMasterGain(0.35)
    }

    this.ensurePacksLoaded()

    const now = ctx.currentTime
    const closeup = frame.closeup
    if (this.combatBus && this.lowpass) {
      this.combatBus.gain.setTargetAtTime(closeup ? 0.215 : 0.155, now, 0.22)
      this.lowpass.frequency.setTargetAtTime(closeup ? 2950 : 1950, now, 0.22)
    }
    if (this.zergBus && this.zergLowpass) {
      this.zergBus.gain.setTargetAtTime(closeup ? 0.305 : 0.235, now, 0.22)
      this.zergLowpass.frequency.setTargetAtTime(closeup ? 4450 : 3650, now, 0.22)
    }
    if (this.voiceBus && this.voiceLowpass) {
      this.voiceBus.gain.setTargetAtTime(closeup ? 0.32 : 0.255, now, 0.22)
      this.voiceLowpass.frequency.setTargetAtTime(closeup ? 4600 : 3900, now, 0.22)
    }

    // Pneumatic steam pressure release during Firebat 2s overheat venting
    if (this.steamGain) {
      const ventTarget = Math.min(2, frame.activeVents) * 0.046
      this.steamGain.gain.setTargetAtTime(ventTarget, now, 0.12)
    }

    if (this.ambienceLoaded) {
      const w = frame.weather
      const prox = closeup ? 1.18 : 1.0
      this.setLoopGain('amb_clear', w === 'clear' ? 0.065 * prox : 0)
      this.setLoopGain('amb_rain', w === 'rain' ? 0.175 * prox : 0)
      this.setLoopGain('amb_snow', w === 'snow' ? 0.135 * prox : 0)
      this.setLoopGain('amb_wind', w === 'wind' ? 0.160 * prox : 0)
      this.setLoopGain('amb_sand', w === 'sand' ? 0.165 * prox : 0)
      this.setLoopGain('amb_water', (w === 'rain' ? 0.068 : 0.048) * (closeup ? 0.85 : 1.0))
      this.setLoopGain('amb_creep', 0.048 * prox)

      if (w === 'rain' && frame.flash > 0.45 && this.prevFlash <= 0.45) {
        this.triggerThunder()
      }
      this.prevFlash = frame.flash
    }
  }

  private emitVoiceCue(kind: MenuBattleCueKind, profile: CueProfile, pan: number): void {
    const c = this.ctx, bus = this.voiceBus
    if (!c || !bus || c.state !== 'running') return
    const now = c.currentTime
    const priority = profile.voicePriority!
    if (now < (this.nextCueAt.get(kind) ?? -Infinity)) return

    if (this.activeVoice && this.activeVoice.endAt <= now) {
      this.activeVoice = undefined
    }

    if (priority === 3) {
      if (this.activeVoice && this.activeVoice.priority >= 3) return
      window.clearTimeout(this.replyTimer)
      this.replyTimer = 0
      this.stopActiveVoice()
    } else {
      if (this.activeVoice || now < this.nextRadioFreeAt) return
    }

    const pool = this.combatSamples.get(kind)
    if (!pool?.length) return

    this.nextCueAt.set(kind, now + profile.minGap + Math.random() * profile.jitterGap)
    const prevIdx = this.variantCursor.get(kind) ?? -1
    const nextIdx = pool.length === 1
      ? 0
      : (prevIdx + 1 + Math.floor(Math.random() * (pool.length - 1))) % pool.length
    this.variantCursor.set(kind, nextIdx)
    const buf = pool[nextIdx]

    const src = c.createBufferSource()
    src.buffer = buf
    const rate = profile.rateMin + Math.random() * profile.rateSpan
    src.playbackRate.value = rate

    const gain = c.createGain()
    const startAt = now + 0.003
    gain.gain.setValueAtTime(profile.gain, startAt)

    const panner = c.createStereoPanner ? c.createStereoPanner() : c.createGain()
    if ('pan' in panner) {
      panner.pan.value = Math.max(-0.75, Math.min(0.75, pan * 0.65))
    }

    const dur = buf.duration / Math.max(0.25, rate)
    const endAt = startAt + dur
    const cooldownAfter = priority === 3 ? 1.35 : priority === 2 ? 1.15 : 2.6 + Math.random() * 1.4
    this.nextRadioFreeAt = endAt + cooldownAfter

    const voiceRef = {src, gain, priority, endAt}
    this.activeVoice = voiceRef

    src.connect(gain)
    gain.connect(panner)
    panner.connect(bus)
    src.onended = () => {
      if (this.activeVoice === voiceRef) this.activeVoice = undefined
      src.disconnect(); gain.disconnect(); panner.disconnect()
    }
    src.start(startAt)

    if (priority === 2 && (kind === 'voice_firebat_hurt' || kind === 'voice_marine_hurt') && !this.replyTimer) {
      const replyDelayMs = Math.round((dur + 0.35) * 1000)
      this.replyTimer = window.setTimeout(() => {
        this.replyTimer = 0
        if (!this.active || this.muted || this.hidden || this.disposed) return
        if (!this.activeVoice && this.ctx) {
          this.nextRadioFreeAt = Math.min(this.nextRadioFreeAt, this.ctx.currentTime)
          this.nextCueAt.delete('voice_medic_comm')
          this.emitCue('voice_medic_comm', Math.max(-0.5, pan - 0.12))
        }
      }, replyDelayMs)
    }
  }

  emitCue(kind: MenuBattleCueKind, pan = 0): void {
    if (this.disposed || !this.active || this.muted || this.hidden || !this.combatLoaded) return
    const profile = CUE_PROFILES[kind]
    if (!profile) return

    if (profile.voicePriority !== undefined) {
      this.emitVoiceCue(kind, profile, pan)
      return
    }

    const isZerg = profile.bus === 'zerg'
    const c = this.ctx
    const bus = isZerg ? this.zergBus : this.combatBus
    if (!c || !bus || c.state !== 'running') return
    const now = c.currentTime
    if (now < (this.nextCueAt.get(kind) ?? -Infinity)) return

    if (isZerg) {
      this.activeZergShots = this.activeZergShots.filter(endAt => endAt > now)
      if (this.activeZergShots.length >= 4 && kind !== 'baneling_burst' && kind !== 'zerg_death') return
    } else {
      this.activeCombatShots = this.activeCombatShots.filter(endAt => endAt > now)
      if (this.activeCombatShots.length >= 4) return
    }

    const pool = this.combatSamples.get(kind)
    if (!pool?.length) return

    this.nextCueAt.set(kind, now + profile.minGap + Math.random() * profile.jitterGap)
    const prevIdx = this.variantCursor.get(kind) ?? -1
    const nextIdx = pool.length === 1
      ? 0
      : (prevIdx + 1 + Math.floor(Math.random() * (pool.length - 1))) % pool.length
    this.variantCursor.set(kind, nextIdx)
    const buf = pool[nextIdx]

    const src = c.createBufferSource()
    src.buffer = buf
    const rate = profile.rateMin + Math.random() * profile.rateSpan
    src.playbackRate.value = rate

    const gain = c.createGain()
    const startAt = now + 0.003
    gain.gain.setValueAtTime(profile.gain, startAt)

    const panner = c.createStereoPanner ? c.createStereoPanner() : c.createGain()
    if ('pan' in panner) {
      panner.pan.value = Math.max(-0.78, Math.min(0.78, pan * 0.72))
    }

    const naturalDur = buf.duration / Math.max(0.25, rate)
    let stopAt = startAt + naturalDur
    if (profile.maxDuration !== undefined && profile.maxDuration + 0.035 < naturalDur) {
      const holdUntil = startAt + profile.maxDuration
      gain.gain.setValueAtTime(profile.gain, holdUntil)
      gain.gain.linearRampToValueAtTime(0.0001, holdUntil + 0.032)
      stopAt = holdUntil + 0.036
    }

    src.connect(gain)
    gain.connect(panner)
    panner.connect(bus)
    if (isZerg) this.activeZergShots.push(stopAt)
    else this.activeCombatShots.push(stopAt)

    src.onended = () => {
      src.disconnect(); gain.disconnect(); panner.disconnect()
    }
    src.start(startAt)
    if (stopAt < startAt + naturalDur) {
      src.stop(stopAt)
    }
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.active = false
    this.stopTavernRift()
    this.stopAllLoopsImmediate()
    try { this.steamSrc?.stop(); this.steamSrc?.disconnect() } catch { /* ignore */ }
    const c = this.ctx
    this.ctx = undefined
    if (c && c.state !== 'closed') {
      void c.close().catch(() => {})
    }
  }
}
