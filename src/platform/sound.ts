import {VoiceChannel} from './voice.ts'
import {
  clipToArrayBufferCopy,
  loadAudioClipRecord,
  readCachedPackAudioBuffers,
  writeCachedPackAudioBuffers,
  type RawAudioClip,
} from './pcm-cache.ts'
import type {ChunkLoaderPort} from '../application/contracts.ts'
import type {Frame, Sc2Race, VoiceLang} from '../domain/shared.ts'
import {WeatherAnnouncements, WEATHER_ALERT_PACK} from './weather-advisor.ts'

// PLACEHOLDER_SC2: Faction advisor alert keys (Terran Adjutant / Zerg Queen / Protoss Executor)
export type AdvisorAlertKey =
  | 'minerals'
  | 'gas'
  | 'supply'
  | 'energy'
  | 'build_error'
  | 'place_geyser'
  | 'place_rule'
  | 'base_attack'
  | 'economy_attack'
  | 'forces_attack'
  | 'upgrade_done'
  | 'research_done'
  | 'special_done'
  | 'minerals_depleted'
  | 'gas_depleted'

// All times below are in AudioContext seconds. Audio never drives the simulation.
const spacing: Record<string, number> = {
  click: .045, select: .075, move: .075, rally: .075, attack: .09, build: .22,
  ready: .38, error: .26, alarm: 3.4, mine: .48, shot: .067,
  hit: .076, blast: .145, win: 2.5, loss: 2.5, start: 1,
  anvilHit: .08, firebatFail: .16, firebatFall: .19, burnout: .23,
  uiHover: .045, uiNav: .07, uiPlay: .22, uiPopup: .10, uiScore: .25,
  uiCmd: .04, uiAction: .045, uiGroup: .05, uiSubselect: .045,
  uiIdleWorker: .06, uiMinimap: .06, uiTab: .05, uiClose: .05,
  uiChat: .06, tacticalPing: .14,
  'sc2:gauss': .036, 'sc2:grenade': .09, 'sc2:kd8': .14,
  'sc2:flame': .11, 'sc2:blue_flame': .11, 'sc2:cannon': .09,
  'sc2:firebat_attack_launch': .11, 'sc2:firebat_attack_impact': .42, 'sc2:firebat_explode': .14,
  'sc2:siege': .14, 'sc2:missile': .08, 'sc2:anti_armor': .14,
  'sc2:laser': .065, 'sc2:heal': .28, 'sc2:stimpack': .18,
  'sc2:snipe': .14, 'sc2:emp': .18, 'sc2:yamato': .22,
  'sc2:scanner': .25, 'sc2:explode': .12,
  'sc2:bullet_impact': .048, 'sc2:death_blood': .09, 'sc2:death_fire': .12,
  'sc2:death_acid': .11, 'sc2:death_eviscerate': .09, 'sc2:death_silent': .09, 'sc2:death_eat': .12,
  'sc2:scv_mine': .38, 'sc2:mule_mine': .45, 'sc2:drone_mine': .42, 'sc2:probe_mine': .42,
  'sc2:scv_weld': .34, 'sc2:gas_terran': .55, 'sc2:gas_zerg': .55, 'sc2:gas_protoss': .55,
  'sc2:terran_build_place': .16, 'sc2:terran_build_start': .25, 'sc2:terran_build_stage': .35, 'sc2:terran_build_end': .28,
  'sc2:zerg_build_place': .16, 'sc2:zerg_build_start': .25, 'sc2:zerg_build_end': .28,
  'sc2:protoss_build_place': .16, 'sc2:protoss_build_start': .25, 'sc2:protoss_build_end': .28,
  'sc2:siege_morph': .20, 'sc2:tank_morph': .20, 'sc2:viking_land': .20, 'sc2:viking_lift': .20,
  // PLACEHOLDER_SC2: Weapon, ability, warp-in, burrow, cloak & transport SFX spacing
  'sc2:thermal_lance': .10, 'sc2:colossus_attack_launch': .10, 'sc2:colossus_attack_impact': .09,
  'sc2:acid': .075, 'sc2:acid_burst': .12, 'sc2:spine': .09, 'sc2:glaive': .075, 'sc2:melee': .065,
  'sc2:wc_arrow': .085, 'sc2:wc_lob': .16, 'sc2:wc_blight': .095,
  'sc2:void_beam': .10, 'sc2:psionic_shock': .14, 'sc2:plasma': .07,
  'sc2:blink': .10, 'sc2:adept_transfer': .12, 'sc2:psi_storm': .16, 'sc2:archon_warp': .20,
  'sc2:queen_inject': .16, 'sc2:fungal_growth': .12, 'sc2:corrosive_bile': .12, 'sc2:corrosive_bile_impact': .12,
  'sc2:jump': .18, 'sc2:tactical_jump': .18, 'sc2:pod': .14, 'sc2:kd8_explode': .14,
  'sc2:warp_in': .12, 'sc2:burrow_down': .12, 'sc2:burrow_up': .12,
  'sc2:cloak_on': .14, 'sc2:cloak_off': .14,
  'sc2:transport_load': .10, 'sc2:transport_unload': .10,
  'sc2:overlord_load': .10, 'sc2:overlord_unload': .10,
  'sc2:afterburners': .16, 'sc2:medivac_heal': .36,
  'sc2:chrono_boost': .16, 'sc2:guardian_shield': .18, 'sc2:force_field': .14,
  'sc2:void_ray_swarm_damage_boost': .18, 'sc2:prismatic_alignment': .18, 'sc2:immortal_overload': .18,
  'sc2:stimpack_end': .20, 'sc2:mineral_depleted': .35, 'sc2:gas_depleted': .35,
}

const sc2SfxMap: Record<string, {clip: string, gain: number}> = {
  click: {clip: 'ui_click', gain: .44},
  error: {clip: 'ui_ingame_error', gain: .52},
  select: {clip: 'order_select', gain: .42},
  move: {clip: 'order_move', gain: .46},
  rally: {clip: 'order_rally', gain: .48},
  attack: {clip: 'order_attack', gain: .50},
  uiHover: {clip: 'ui_hover', gain: .26},
  uiNav: {clip: 'ui_nav', gain: .46},
  uiPlay: {clip: 'ui_play', gain: .58},
  start: {clip: 'ui_play', gain: .54},
  uiPopup: {clip: 'ui_popup', gain: .46},
  uiScore: {clip: 'ui_score', gain: .54},
  uiCmd: {clip: 'ui_cmd', gain: .48},
  uiAction: {clip: 'ui_action', gain: .50},
  uiGroup: {clip: 'ui_group', gain: .46},
  uiSubselect: {clip: 'ui_subselect', gain: .45},
  uiIdleWorker: {clip: 'ui_idle_worker', gain: .48},
  uiMinimap: {clip: 'ui_minimap', gain: .46},
  uiTab: {clip: 'ui_tab', gain: .46},
  uiClose: {clip: 'ui_close', gain: .46},
  'sc2:gauss': {clip: 'rifle', gain: .42},
  'sc2:bullet_impact': {clip: 'bullet_impact', gain: .34},
  'sc2:death_blood': {clip: 'death_blood', gain: .46},
  'sc2:death_fire': {clip: 'death_fire', gain: .48},
  'sc2:death_acid': {clip: 'death_acid', gain: .50},
  'sc2:death_eviscerate': {clip: 'death_eviscerate', gain: .52},
  'sc2:death_silent': {clip: 'death_silent', gain: .48},
  'sc2:death_eat': {clip: 'death_eat', gain: .48},
  'sc2:grenade': {clip: 'grenade', gain: .46},
  'sc2:kd8': {clip: 'kd8_launch', gain: .52},
  'sc2:kd8_explode': {clip: 'kd8_explode', gain: .54},
  'sc2:flame': {clip: 'flame', gain: .44},
  'sc2:blue_flame': {clip: 'flame', gain: .46},
  'sc2:firebat_attack_launch': {clip: 'firebat_attack_launch', gain: .50},
  'sc2:firebat_attack_impact': {clip: 'firebat_attack_impact', gain: .44},
  'sc2:firebat_explode': {clip: 'firebat_explode', gain: .54},
  'sc2:cannon': {clip: 'tank', gain: .48},
  'sc2:siege': {clip: 'siege', gain: .58},
  'sc2:missile': {clip: 'missile', gain: .44},
  'sc2:anti_armor': {clip: 'anti_armor', gain: .52},
  'sc2:laser': {clip: 'laser', gain: .40},
  'sc2:heal': {clip: 'heal', gain: .28},
  'sc2:stimpack': {clip: 'stimpack', gain: .52},
  'sc2:snipe': {clip: 'snipe', gain: .55},
  'sc2:emp': {clip: 'emp', gain: .56},
  'sc2:yamato': {clip: 'yamato', gain: .64},
  'sc2:scanner': {clip: 'scanner', gain: .50},
  'sc2:explode': {clip: 'explode', gain: .52},
  'sc2:scv_mine': {clip: 'scv_mine', gain: .28},
  'sc2:mule_mine': {clip: 'mule_mine', gain: .30},
  'sc2:drone_mine': {clip: 'drone_mine', gain: .30},
  'sc2:probe_mine': {clip: 'probe_mine', gain: .28},
  'sc2:scv_weld': {clip: 'scv_weld', gain: .34},
  'sc2:gas_terran': {clip: 'gas_terran', gain: .32},
  'sc2:gas_zerg': {clip: 'gas_zerg', gain: .32},
  'sc2:gas_protoss': {clip: 'gas_protoss', gain: .32},
  'sc2:terran_build_place': {clip: 'terran_build_place', gain: .52},
  'sc2:terran_build_start': {clip: 'terran_build_start', gain: .48},
  'sc2:terran_build_stage': {clip: 'terran_build_stage', gain: .42},
  'sc2:terran_build_end': {clip: 'terran_build_end', gain: .54},
  'sc2:zerg_build_place': {clip: 'zerg_build_place', gain: .52},
  'sc2:zerg_build_start': {clip: 'zerg_build_start', gain: .50},
  'sc2:zerg_build_end': {clip: 'zerg_build_end', gain: .54},
  'sc2:protoss_build_place': {clip: 'protoss_build_place', gain: .52},
  'sc2:protoss_build_start': {clip: 'protoss_build_start', gain: .50},
  'sc2:protoss_build_end': {clip: 'protoss_build_end', gain: .56},
  'sc2:siege_morph': {clip: 'siege_morph_to_siege', gain: .56},
  'sc2:tank_morph': {clip: 'siege_morph_to_tank', gain: .56},
  'sc2:viking_land': {clip: 'viking_morph_to_assault', gain: .52},
  'sc2:viking_lift': {clip: 'viking_morph_to_fighter', gain: .52},
  // PLACEHOLDER_SC2: Colossus ThermalLances, Zerg/Protoss weapon styles & active ability SFX
  'sc2:thermal_lance': {clip: 'colossus_attack_launch', gain: .50},
  'sc2:colossus_attack_launch': {clip: 'colossus_attack_launch', gain: .50},
  'sc2:colossus_attack_impact': {clip: 'colossus_attack_impact', gain: .46},
  'sc2:acid': {clip: 'acid_spines_attack_launch', gain: .42},
  'sc2:acid_burst': {clip: 'fungal_growth', gain: .52},
  'sc2:spine': {clip: 'lurker_spine', gain: .48},
  'sc2:glaive': {clip: 'acid_spines_attack_impact', gain: .42},
  'sc2:melee': {clip: 'zealot_attack_impact', gain: .44},
  'sc2:wc_arrow': {clip: 'acid_spines_attack_launch', gain: .26},
  'sc2:wc_lob': {clip: 'siege', gain: .37},
  'sc2:wc_blight': {clip: 'acid_spines_attack_impact', gain: .34},
  'sc2:void_beam': {clip: 'void_beam', gain: .44},
  'sc2:psionic_shock': {clip: 'psionic_shock', gain: .54},
  'sc2:plasma': {clip: 'stalker_attack_launch', gain: .44},
  'sc2:blink': {clip: 'blink', gain: .52},
  'sc2:adept_transfer': {clip: 'adept_transfer', gain: .52},
  'sc2:psi_storm': {clip: 'psi_storm', gain: .54},
  'sc2:archon_warp': {clip: 'archon_warp', gain: .56},
  'sc2:queen_inject': {clip: 'queen_inject', gain: .50},
  'sc2:fungal_growth': {clip: 'fungal_growth', gain: .52},
  'sc2:corrosive_bile': {clip: 'corrosive_bile', gain: .52},
  'sc2:corrosive_bile_impact': {clip: 'corrosive_bile_impact', gain: .54},
  'sc2:jump': {clip: 'tactical_jump', gain: .58},
  'sc2:tactical_jump': {clip: 'tactical_jump', gain: .58},
  'sc2:pod': {clip: 'auto_turret_drop', gain: .52},
  'sc2:warp_in': {clip: 'warp_in', gain: .52},
  'sc2:burrow_down': {clip: 'burrow_down', gain: .50},
  'sc2:burrow_up': {clip: 'burrow_up', gain: .52},
  'sc2:cloak_on': {clip: 'cloak_on', gain: .52},
  'sc2:cloak_off': {clip: 'cloak_off', gain: .52},
  'sc2:transport_load': {clip: 'medivac_load', gain: .50},
  'sc2:transport_unload': {clip: 'medivac_unload', gain: .52},
  'sc2:overlord_load': {clip: 'overlord_load', gain: .50},
  'sc2:overlord_unload': {clip: 'overlord_unload', gain: .52},
  'sc2:afterburners': {clip: 'afterburners', gain: .52},
  'sc2:medivac_heal': {clip: 'medivac_heal', gain: .34},
  'sc2:chrono_boost': {clip: 'chrono_boost', gain: .52},
  'sc2:guardian_shield': {clip: 'guardian_shield', gain: .52},
  'sc2:force_field': {clip: 'force_field', gain: .52},
  'sc2:void_ray_swarm_damage_boost': {clip: 'void_beam', gain: .52},
  'sc2:prismatic_alignment': {clip: 'void_beam', gain: .52},
  'sc2:immortal_overload': {clip: 'guardian_shield', gain: .48},
  'sc2:stimpack_end': {clip: 'ui_close', gain: .28},
  'sc2:mineral_depleted': {clip: 'ui_popup', gain: .42},
  'sc2:gas_depleted': {clip: 'ui_popup', gain: .42},
}

export class Sound {
  readonly voice = new VoiceChannel()
  outcomeHandler?: (win: boolean) => boolean
  onAdvisorSpeak?: (seconds: number) => void
  private ctx?: AudioContext
  private master?: GainNode
  private bus?: BiquadFilterNode
  private noise?: AudioBuffer
  private muted = false
  private last = new Map<string, number>()
  private advisorLast = new Map<string, number>()
  private impacts: number[] = []
  private chunkLoader?: ChunkLoaderPort
  private samples = new Map<string, AudioBuffer[]>()
  private variantCursor = new Map<string, number>()
  private loadedPacks = new Set<string>()
  private pendingPacks = new Map<string, string>()
  private openingDecodes = new Map<string, Promise<void>>()
  private bgDecodeChain: Promise<void> = Promise.resolve()
  private activeBldg?: {src: AudioBufferSourceNode, gain: GainNode}
  private activeAdvisor?: {src: AudioBufferSourceNode, gain: GainNode, combat: boolean, endAt: number, weatherAlert?: boolean}
  private readonly weatherAnnouncements = new WeatherAnnouncements()
  private requestedWeatherAlert = false
  private firebatStates = new Map<number, {mode: string, nextAt: number}>()
  private readonly firebatSeenScratch = new Set<number>()
  private activeFlames: Array<{owner: number, src: AudioBufferSourceNode, gain: GainNode, endAt: number}> = []
  private activeRifleBursts = new Map<number, {src: AudioBufferSourceNode, gain: GainNode, endAt: number, fieldShooter: boolean}>()
  private lastFlameAt = -Infinity

  bindSc2Sfx(loader: ChunkLoaderPort): void {
    this.chunkLoader = loader
  }

  private stopActiveBldg(): void {
    const prev = this.activeBldg
    if (!prev) return
    this.activeBldg = undefined
    const c = this.ctx
    if (!c || c.state === 'closed') return
    try {
      const t = c.currentTime
      prev.gain.gain.cancelScheduledValues(t)
      prev.gain.gain.setTargetAtTime(0, t, .012)
      prev.src.stop(t + .045)
    } catch { /* already stopped */ }
  }

  private stopActiveAdvisor(): void {
    const prev = this.activeAdvisor
    if (!prev) return
    this.activeAdvisor = undefined
    const c = this.ctx
    if (!c || c.state === 'closed') return
    try {
      const t = c.currentTime
      prev.gain.gain.cancelScheduledValues(t)
      prev.gain.gain.setTargetAtTime(0, t, .015)
      prev.src.stop(t + .05)
    } catch { /* already stopped */ }
  }

  private static decodePriority(rawKey: string): number {
    if (
      rawKey.startsWith('wc3_') || rawKey.startsWith('ui_') || rawKey.startsWith('order_') || rawKey.startsWith('weather_') ||
      rawKey.endsWith('_mine') || rawKey === 'scv_weld' || rawKey.startsWith('gas_') ||
      rawKey === 'rifle' || rawKey === 'bullet_impact' || rawKey.endsWith('_build_place')
    ) {
      return 0
    }
    if (rawKey.startsWith('bldg_')) return 2
    return 1
  }

  private static async decodeGroupBatch(
    ctx: AudioContext,
    entries: ReadonlyArray<readonly [string, readonly RawAudioClip[]]>,
    keyPrefix: string,
    samples: Map<string, AudioBuffer[]>,
    packOut?: Record<string, AudioBuffer[]>,
    yieldMs = 0,
  ): Promise<void> {
    const CONCURRENCY = yieldMs > 0 ? 2 : 3
    for (let i = 0; i < entries.length; i += CONCURRENCY) {
      if (ctx.state === 'closed') return
      const slice = entries.slice(i, i + CONCURRENCY)
      await Promise.all(slice.map(async ([rawKey, clips]) => {
        const key = keyPrefix + rawKey
        if (!clips?.length || samples.has(key)) return
        const buffers: AudioBuffer[] = []
        for (const clip of clips) {
          if (!clip || ctx.state === 'closed') continue
          try {
            const decoded = await ctx.decodeAudioData(clipToArrayBufferCopy(clip))
            if (decoded) buffers.push(decoded)
          } catch { /* ignore */ }
        }
        if (buffers.length && !samples.has(key)) {
          samples.set(key, buffers)
          if (packOut) packOut[rawKey] = buffers
        }
      }))
      if (i + CONCURRENCY < entries.length) {
        await new Promise<void>(resolve => setTimeout(resolve, yieldMs))
      }
    }
  }

  private loadPack(packId: string, keyPrefix = '', onDecoded?: () => void): Promise<void> {
    if (!this.chunkLoader || !this.ctx || this.ctx.state === 'closed') {
      this.pendingPacks.set(packId, keyPrefix)
      return Promise.resolve()
    }
    this.pendingPacks.delete(packId)
    if (this.loadedPacks.has(packId)) {
      const inflightOpening = this.openingDecodes.get(packId)
      if (!inflightOpening) onDecoded?.()
      return inflightOpening ?? Promise.resolve()
    }
    this.loadedPacks.add(packId)
    const loader = this.chunkLoader
    const ctx = this.ctx
    const samples = this.samples
    let resolveOpening!: () => void
    const openingReady = new Promise<void>(r => { resolveOpening = r })
    this.openingDecodes.set(packId, openingReady)

    ;(async () => {
      // Fast path: restore pre-decoded 16-bit PCM directly from IndexedDB (~15-30 ms, zero MP3 decode)
      const cached = await readCachedPackAudioBuffers(ctx, packId)
      if (cached) {
        for (const [rawKey, buffers] of Object.entries(cached)) {
          const key = keyPrefix + rawKey
          if (buffers.length && !samples.has(key)) samples.set(key, buffers)
        }
        this.openingDecodes.delete(packId)
        resolveOpening()
        onDecoded?.()
        return
      }

      const pack = await loadAudioClipRecord(loader, packId)
      const allEntries = Object.entries(pack).filter((e): e is [string, readonly RawAudioClip[]] => Array.isArray(e[1]))
      allEntries.sort((a, b) => Sound.decodePriority(a[0]) - Sound.decodePriority(b[0]))
      const priorityEntries = allEntries.filter(([k]) => Sound.decodePriority(k) === 0)
      const restEntries = allEntries.filter(([k]) => Sound.decodePriority(k) !== 0)
      const packDecoded: Record<string, AudioBuffer[]> = {}

      await Sound.decodeGroupBatch(ctx, priorityEntries, keyPrefix, samples, packDecoded, 4)
      resolveOpening()
      // Serialize bulk background MP3 decodes across packs with 20 ms frame breathing gaps so
      // unlocking AudioContext on the player's first click never fires 600+ concurrent decodeAudioData calls.
      const runBulk = async () => {
        if (ctx.state === 'closed') return
        await Sound.decodeGroupBatch(ctx, restEntries, keyPrefix, samples, packDecoded, 20)
        writeCachedPackAudioBuffers(packId, ctx.sampleRate, packDecoded)
        this.openingDecodes.delete(packId)
        onDecoded?.()
      }
      this.bgDecodeChain = this.bgDecodeChain.then(runBulk, runBulk)
      await this.bgDecodeChain
    })().catch(() => {
      this.loadedPacks.delete(packId)
      this.openingDecodes.delete(packId)
      resolveOpening()
    })
    return openingReady
  }

  private ensureSc2Samples(includeBattle = false): Promise<void> {
    // Load small tactical UI interaction pack first so initial menu clicks decode immediately
    const jobs = [this.loadPack('presentation/sc2/packs/sfx-interaction.js')]
    if (includeBattle) {
      jobs.push(this.loadPack('presentation/sc2/packs/sfx-terran.js'))
      jobs.push(this.loadPack('presentation/sc2/packs/sfx-abilities.js'))
    }
    return Promise.all(jobs).then(() => {})
  }

  prepareBattlePacks(packIds: readonly string[]): Promise<void> {
    const jobs = [this.ensureSc2Samples(false)]
    for (const packId of packIds) {
      if (packId.includes('/sfx-')) {
        jobs.push(this.loadPack(packId))
        continue
      }
      const advMatch = /\/advisor-(zh|en)-(terran|zerg|protoss)\.js$/.exec(packId)
      if (advMatch) {
        void this.loadPack(packId, `adv_${advMatch[1]}_${advMatch[2]}_`)
      }
    }
    return Promise.all(jobs).then(() => {})
  }

  prepareWarcraftSounds(packId?: string): Promise<void> {
    return packId ? this.loadPack(packId) : Promise.resolve()
  }

  warmCombatSamples(): Promise<void> {
    return this.ensureSc2Samples(true)
  }

  /** Stops active in-match sound loops while keeping decoded AudioBuffers warm in memory for instant match re-entry. */
  suspendBattlefield(): void {
    this.resetWeatherAlert()
    this.stopActiveBldg()
    this.stopActiveAdvisor()
    this.stopFlames()
    this.stopRifleBursts()
    this.firebatStates.clear()
    this.advisorLast.clear()
    this.impacts.length = 0
    this.lastFlameAt = -Infinity
    this.voice.stop()
  }

  unloadBattleAssets(): void {
    this.suspendBattlefield()
    this.voice.clearClips()
    this.variantCursor.clear()
    this.pendingPacks.clear()
    this.openingDecodes.clear()
    for (const key of [...this.samples.keys()]) {
      if (!key.startsWith('ui_')) this.samples.delete(key)
    }
    this.loadedPacks.clear()
  }

  private playAdvisorBuffer(buf: AudioBuffer, combat: boolean, weatherAlert?: boolean): void {
    const c = this.ctx!
    const t = c.currentTime + .01
    const gain = c.createGain()
    gain.gain.setValueAtTime(.64, t)
    const src = c.createBufferSource()
    src.buffer = buf
    src.connect(gain)
    gain.connect(this.master ?? this.bus!)
    const entry = {src, gain, combat, endAt: t + buf.duration, weatherAlert}
    this.activeAdvisor = entry
    if (!weatherAlert) this.onAdvisorSpeak?.(Math.max(2.4, buf.duration))
    src.onended = () => {
      if (this.activeAdvisor === entry) this.activeAdvisor = undefined
      src.disconnect()
      gain.disconnect()
    }
    src.start(t)
  }

  stopWeatherAlert(): void {
    if (this.activeAdvisor?.weatherAlert) this.stopActiveAdvisor()
  }

  resetWeatherAlert(): void {
    this.stopWeatherAlert()
    this.requestedWeatherAlert = false
    this.weatherAnnouncements.reset()
  }

  syncWeatherAlert(frame: Frame, running: boolean): void {
    const cue = this.weatherAnnouncements.update(frame, this.muted)
    if (!running || this.muted || globalThis.document?.hidden || frame.winner !== null || !frame.weather) {
      this.stopWeatherAlert()
      return
    }
    const c = this.ctx
    if (!cue || !c || c.state !== 'running') return
    const buf = this.samples.get('weather_alert')?.[0]
    if (!buf) {
      if (!this.requestedWeatherAlert) {
        this.requestedWeatherAlert = true
        void this.loadPack(WEATHER_ALERT_PACK)
      }
      return
    }
    // The short chime waits for speech and yields to any new tactical call.
    if (this.activeAdvisor && this.activeAdvisor.endAt > c.currentTime) return
    this.playAdvisorBuffer(buf, false, true)
    this.weatherAnnouncements.consume()
  }

  /** Plays 3-Race bilingual tactical advisor VO (Adjutant / Queen / Executor) with per-category cooldowns. */
  advisor(race: Sc2Race, lang: VoiceLang, rawKey: string): void {
    const c = this.ctx
    if (!c || this.muted || c.state !== 'running' || globalThis.document?.hidden) return
    const key = rawKey as AdvisorAlertKey
    const isCombat = key === 'base_attack' || key === 'economy_attack' || key === 'forces_attack'
    const isDoneOrDepleted =
      key === 'upgrade_done' || key === 'research_done' || key === 'special_done' ||
      key === 'minerals_depleted' || key === 'gas_depleted'
    const cooldown = isCombat ? 11.5 : isDoneOrDepleted ? 2.4 : 4.2
    const now = c.currentTime
    if (now - (this.advisorLast.get(key) ?? -Infinity) < cooldown) return
    // Never let a resource-error click interrupt an active under-attack warning
    if (this.activeAdvisor && this.activeAdvisor.endAt > now && this.activeAdvisor.combat && !isCombat) {
      return
    }

    const prefix = `adv_${lang}_${race}_`
    const sampleKey = prefix + key
    const speakFromBuffer = (buf: AudioBuffer) => {
      if (this.muted || !this.ctx || this.ctx.state !== 'running' || globalThis.document?.hidden) return
      const t = this.ctx.currentTime
      if (this.activeAdvisor && this.activeAdvisor.endAt > t) {
        if (this.activeAdvisor.combat && !isCombat) return
        this.stopActiveAdvisor()
      }
      this.advisorLast.set(key, t)
      this.playAdvisorBuffer(buf, isCombat)
    }

    const pool = this.samples.get(sampleKey)
    if (pool?.length) {
      speakFromBuffer(pool[0])
      return
    }
    const requestedAt = now
    this.loadPack(`presentation/sc2/packs/advisor-${lang}-${race}.js`, prefix, () => {
      if (!this.ctx || this.ctx.currentTime - requestedAt > .95) return
      const loaded = this.samples.get(sampleKey)
      if (loaded?.length) speakFromBuffer(loaded[0])
    })
  }

  // Call from a user gesture. A missing or blocked audio device must not stop play.
  unlock(): void {
    if (typeof window === 'undefined') return
    try {
      if (!this.ctx || this.ctx.state === 'closed') {
        const Audio = window.AudioContext ??
          (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
        if (!Audio) return
        const ctx = new Audio({ latencyHint: 'interactive' })
        const bus = ctx.createDynamicsCompressor()
        bus.threshold.value = -19
        bus.knee.value = 9
        bus.ratio.value = 5
        bus.attack.value = .004
        bus.release.value = .16
        const master = ctx.createGain()
        master.gain.value = this.muted ? 0 : .66
        const rolloff = ctx.createBiquadFilter()
        rolloff.type = 'lowpass'
        rolloff.frequency.value = Math.min(6500, ctx.sampleRate * .42)
        rolloff.Q.value = -.8
        rolloff.connect(bus)
        bus.connect(master)
        master.connect(ctx.destination)

        const noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 1.6), ctx.sampleRate)
        const samples = noise.getChannelData(0)
        for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
        this.ctx = ctx
        this.noise = noise
        this.bus = rolloff
        this.master = master
        this.voice.bind(ctx, master)
        this.last.clear()
        this.impacts.length = 0
      }
      if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => {})
      void this.ensureSc2Samples()
      // Stagger pending heavy SFX packs behind the initial UI interaction pack so the first click stays < 10 ms.
      const deferred = [...this.pendingPacks.entries()].filter(([id]) => !id.endsWith('sfx-interaction.js'))
      this.pendingPacks.clear()
      if (deferred.length) {
        let idx = 0
        const nextPack = () => {
          if (!this.ctx || this.ctx.state === 'closed' || idx >= deferred.length) return
          const [packId, prefix] = deferred[idx++]
          void this.loadPack(packId, prefix)
          if (idx < deferred.length) setTimeout(nextPack, 180)
        }
        setTimeout(nextPack, 120)
      }
    } catch { /* silent fallback */ }
  }

  private stopFlames(owner?: number): void {
    if (!this.activeFlames.length) return
    const c = this.ctx
    const keep: typeof this.activeFlames = []
    for (const f of this.activeFlames) {
      if (owner !== undefined && f.owner !== owner) {
        keep.push(f)
        continue
      }
      if (c && c.state !== 'closed') {
        try {
          const t = c.currentTime
          f.gain.gain.cancelScheduledValues(t)
          f.gain.gain.setTargetAtTime(0, t, .038)
          f.src.stop(t + .16)
        } catch { /* already ended */ }
      }
    }
    this.activeFlames = keep
  }

  private stopRifleBursts(ownerId?: number): void {
    if (!this.activeRifleBursts.size) return
    const c = this.ctx
    const stopEntry = (entry: {src: AudioBufferSourceNode, gain: GainNode}) => {
      if (c && c.state !== 'closed') {
        try {
          const t = c.currentTime
          entry.gain.gain.cancelScheduledValues(t)
          entry.gain.gain.setTargetAtTime(0, t, .010)
          entry.src.stop(t + .038)
        } catch { /* already ended */ }
      }
    }
    if (ownerId !== undefined) {
      const prev = this.activeRifleBursts.get(ownerId)
      if (prev) {
        this.activeRifleBursts.delete(ownerId)
        stopEntry(prev)
      }
      return
    }
    for (const entry of this.activeRifleBursts.values()) stopEntry(entry)
    this.activeRifleBursts.clear()
  }

  syncRifleShooters(
    entities: ReadonlyArray<{id: number, hp: number, moving?: boolean}>,
    active: boolean,
  ): void {
    const c = this.ctx
    if (!active || this.muted || !c || c.state !== 'running' || globalThis.document?.hidden) {
      this.stopRifleBursts()
      return
    }
    if (!this.activeRifleBursts.size) return
    const now = c.currentTime
    let toStop: number[] | undefined
    for (const [ownerId, entry] of this.activeRifleBursts) {
      if (entry.endAt <= now) {
        this.activeRifleBursts.delete(ownerId)
        continue
      }
      if (!entry.fieldShooter) continue
      let live: {id: number, hp: number, moving?: boolean} | undefined
      for (let i = 0; i < entities.length; i++) {
        const e = entities[i]
        if (e.id === ownerId && e.hp > 0) { live = e; break }
      }
      if (!live || live.moving) {
        if (!toStop) toStop = []
        toStop.push(ownerId)
      }
    }
    if (toStop) {
      for (let i = 0; i < toStop.length; i++) {
        this.stopRifleBursts(toStop[i])
      }
    }
  }

  private spawnFirebatFlame(owner: number, mode: string, heat: number, pan: number): void {
    const c = this.ctx
    if (!c || this.muted || c.state !== 'running') return
    const now = c.currentTime
    if (now - this.lastFlameAt < .045) return
    this.activeFlames = this.activeFlames.filter(f => f.endAt > now)
    if (this.activeFlames.length >= 4) return

    const pool = this.samples.get('firebat_attack_launch') ?? this.samples.get('flame')
    if (!pool || !pool.length) {
      this.ensureSc2Samples(true)
      return
    }
    this.lastFlameAt = now
    const prevIdx = this.variantCursor.get('firebat_attack_launch') ?? -1
    const nextIdx = pool.length === 1 ? 0 : (prevIdx + 1) % pool.length
    this.variantCursor.set('firebat_attack_launch', nextIdx)
    const buf = pool[nextIdx]

    const out = c.createStereoPanner ? c.createStereoPanner() : c.createGain()
    if ('pan' in out) out.pan.value = Math.max(-1, Math.min(1, pan || 0)) * .76
    const gain = c.createGain()
    const targetGain = mode === 'push' ? .48 + .10 * Math.max(0, Math.min(1, heat)) : .44
    gain.gain.setValueAtTime(targetGain, now)

    const src = c.createBufferSource()
    src.buffer = buf
    src.playbackRate.value = mode === 'push'
      ? .97 + .07 * Math.max(0, Math.min(1, heat)) + .03 * Math.random()
      : .97 + .06 * Math.random()

    src.connect(gain)
    gain.connect(out)
    out.connect(this.master ?? this.bus!)
    const entry = {owner, src, gain, endAt: now + buf.duration / src.playbackRate.value}
    this.activeFlames.push(entry)
    src.onended = () => {
      const idx = this.activeFlames.indexOf(entry)
      if (idx >= 0) this.activeFlames.splice(idx, 1)
      src.disconnect(); gain.disconnect(); out.disconnect()
    }
    src.start(now + .002)
  }

  /**
   * Drives custom Firebat 07's basic attack and continuous `Q` (`push`) skill
   * using authentic original StarCraft Firebat flamethrower samples (`firebat_attack_launch`),
   * overlapping seamlessly while spraying and fading out in 150ms when flames stop.
   */
  updateFirebats(
    units: ReadonlyArray<{id: number, x: number, y: number, mode: string, heat: number}>,
    active: boolean,
    bounds: {x: number, y: number, w: number, h: number},
  ): void {
    const c = this.ctx
    if (!active || this.muted || !c || c.state !== 'running' || globalThis.document?.hidden) {
      if (this.firebatStates.size) this.firebatStates.clear()
      this.stopFlames()
      return
    }
    if (!units.length && !this.firebatStates.size) return
    const now = c.currentTime
    const margin = 160
    const seen = this.firebatSeenScratch
    seen.clear()

    for (const u of units) {
      const firing = u.mode === 'push' || u.mode === 'basic'
      const audible = u.x >= bounds.x - margin && u.x <= bounds.x + bounds.w + margin &&
        u.y >= bounds.y - margin && u.y <= bounds.y + bounds.h + margin
      if (!firing || !audible) {
        if (this.firebatStates.delete(u.id)) this.stopFlames(u.id)
        continue
      }
      seen.add(u.id)
      const pan = bounds.w > 0 ? (u.x - bounds.x) * 2 / bounds.w - 1 : 0
      const prev = this.firebatStates.get(u.id)
      const interval = (u.mode === 'push' ? .86 : 1.06) + Math.random() * .07
      if (!prev || prev.mode !== u.mode) {
        if (prev && prev.mode !== u.mode) this.stopFlames(u.id)
        this.spawnFirebatFlame(u.id, u.mode, u.heat, pan)
        this.firebatStates.set(u.id, {mode: u.mode, nextAt: now + interval})
      } else if (now >= prev.nextAt) {
        this.spawnFirebatFlame(u.id, u.mode, u.heat, pan)
        prev.nextAt = now + interval
      }
    }

    if (this.firebatStates.size > seen.size) {
      for (const id of this.firebatStates.keys()) {
        if (!seen.has(id)) {
          this.firebatStates.delete(id)
          this.stopFlames(id)
        }
      }
    }
  }

  mute(muted: boolean): void {
    this.muted = muted
    this.voice.mute(muted)
    if (muted) {
      this.stopActiveBldg()
      this.stopActiveAdvisor()
      this.stopFlames()
      this.stopRifleBursts()
    }
    if (!this.master || !this.ctx || this.ctx.state === 'closed') return
    const t = this.ctx.currentTime
    this.master.gain.cancelScheduledValues(t)
    this.master.gain.setTargetAtTime(muted ? 0 : .66, t, .009)
  }

  play(
    name: string,
    pan = 0,
    opts?: {rate?: number, delay?: number, offset?: number, ownerId?: number, fieldShooter?: boolean, maxDuration?: number},
  ): void {
    const c = this.ctx, bus = this.bus, buffer = this.noise
    if (!c || !bus || !buffer || this.muted || c.state === 'closed') return
    const isWcWeapon = name.startsWith('wc3:')
    // Never play a delayed weapon sample for an old shot after decoding.
    // A cache miss must not turn a sword into a synthesized rifle.
    if (isWcWeapon && (c.state !== 'running' || globalThis.document?.hidden ||
        !this.samples.get('wc3_'+name.slice(4))?.length)) return
    const isSc2Battle = name.startsWith('sc2:')
    const isBldg = name.startsWith('bldg:')
    const gap = spacing[name] ?? (isWcWeapon ? .085 : isBldg ? .08 : isSc2Battle ? .065 : undefined)
    if (typeof gap !== 'number') return
    const now = c.currentTime
    if (opts?.ownerId !== undefined) this.stopRifleBursts(opts.ownerId)
    if (now - (this.last.get(name) ?? -Infinity) < gap) return
    if (name === 'select' || isBldg) this.stopActiveBldg()
    // Animation cues have independent limits. A full hit queue
    // must not silence either one, or a second failure mask a landing.
    const loss = name === 'firebatFail' || name === 'firebatFall' || name === 'burnout'
    if (loss && (c.state !== 'running' || globalThis.document?.hidden)) return
    const battle = isWcWeapon || isSc2Battle || name === 'anvilHit' || name === 'mine' || name === 'shot' || name === 'hit' || name === 'blast'
    if (battle) {
      // Keep command feedback audible even with many simultaneous impacts.
      this.impacts = this.impacts.filter(end => end > now)
      if (this.impacts.length >= 12) return
      this.impacts.push(now + (name === 'blast' || name === 'sc2:explode' ? .75 : .24))
    }
    this.last.set(name, now)

    const sfxEntry = sc2SfxMap[name]
      ?? (isWcWeapon ? {clip:'wc3_'+name.slice(4), gain:name.startsWith('wc3:edem') ? .19 : .40} : undefined)
      ?? (isBldg ? {clip: 'bldg_' + name.slice(5), gain: .52} : undefined)
      ?? (isSc2Battle ? {clip: name.slice(4), gain: .44} : undefined)
    let pool = sfxEntry ? this.samples.get(sfxEntry.clip) : undefined
    if (!pool?.length && name === 'error') pool = this.samples.get('ui_error')
    if (!pool?.length && (isSc2Battle || isBldg || battle)) {
      this.ensureSc2Samples(true)
    }
    if (pool && pool.length > 0) {
      const prevIdx = this.variantCursor.get(sfxEntry!.clip) ?? -1
      const nextIdx = pool.length === 1
        ? 0
        : (prevIdx + 1 + Math.floor(Math.random() * (pool.length - 1))) % pool.length
      this.variantCursor.set(sfxEntry!.clip, nextIdx)
      const sampleBuf = pool[nextIdx]
      const out = c.createStereoPanner ? c.createStereoPanner() : c.createGain()
      if ('pan' in out) out.pan.value = Math.max(-1, Math.min(1, pan || 0)) * .76
      const gain = c.createGain()
      const startAt = now + Math.max(.002, opts?.delay ?? .002)
      gain.gain.setValueAtTime(sfxEntry!.gain, startAt)
      const src = c.createBufferSource()
      src.buffer = sampleBuf
      if (opts?.rate !== undefined) {
        src.playbackRate.value = opts.rate * (.98 + .04 * Math.random())
      } else if (isSc2Battle) {
        src.playbackRate.value = .96 + .08 * Math.random()
      }
      src.connect(gain)
      gain.connect(out)
      out.connect(this.master ?? bus)
      if (isBldg) this.activeBldg = {src, gain}
      const rawOffset = Math.max(0, Math.min(opts?.offset ?? 0, Math.max(0, sampleBuf.duration - 0.05)))
      const naturalDur = (sampleBuf.duration - rawOffset) / Math.max(0.25, src.playbackRate.value)
      let endAt = startAt + naturalDur
      if (opts?.maxDuration !== undefined && opts.maxDuration > 0.045 && opts.maxDuration + 0.04 < naturalDur) {
        const holdUntil = startAt + opts.maxDuration
        gain.gain.setValueAtTime(sfxEntry!.gain, holdUntil)
        gain.gain.linearRampToValueAtTime(0.0001, holdUntil + 0.036)
        endAt = holdUntil + 0.040
      }
      if (opts?.ownerId !== undefined) {
        this.activeRifleBursts.set(opts.ownerId, {
          src,
          gain,
          endAt,
          fieldShooter: Boolean(opts.fieldShooter),
        })
      }
      src.onended = () => {
        if (this.activeBldg?.src === src) this.activeBldg = undefined
        if (opts?.ownerId !== undefined && this.activeRifleBursts.get(opts.ownerId)?.src === src) {
          this.activeRifleBursts.delete(opts.ownerId)
        }
        src.disconnect(); gain.disconnect(); out.disconnect()
      }
      src.start(startAt, rawOffset)
      if (endAt < startAt + naturalDur) {
        src.stop(endAt)
      }
      return
    }
    if ((name === 'win' || name === 'loss') && this.outcomeHandler?.(name === 'win')) {
      return
    }
    if (isSc2Battle) {
      // Death previews, economy mining/construction, and utility cues can fire before
      // the full sample pool has decoded. Never substitute a synth gunshot for them.
      if (
        name === 'sc2:death_silent' || name === 'sc2:heal' || name === 'sc2:medivac_heal' ||
        name.endsWith('_mine') || name === 'sc2:scv_weld' || name.startsWith('sc2:gas_') ||
        name.includes('_build_') ||
        name.endsWith('_morph') || name.startsWith('sc2:viking_') ||
        name === 'sc2:warp_in' || name === 'sc2:cloak_on' || name === 'sc2:cloak_off' ||
        name === 'sc2:burrow_down' || name === 'sc2:burrow_up' ||
        name === 'sc2:transport_load' || name === 'sc2:transport_unload' ||
        name === 'sc2:overlord_load' || name === 'sc2:overlord_unload' ||
        name === 'sc2:chrono_boost' || name === 'sc2:guardian_shield' ||
        name === 'sc2:force_field' || name === 'sc2:immortal_overload' ||
        name === 'sc2:prismatic_alignment' || name === 'sc2:void_ray_swarm_damage_boost' ||
        name === 'sc2:scanner' || name === 'sc2:queen_inject' || name === 'sc2:stimpack' ||
        name === 'sc2:blink' || name === 'sc2:adept_transfer' || name === 'sc2:archon_warp' ||
        name === 'sc2:pod' || name === 'sc2:jump' || name === 'sc2:tactical_jump' ||
        name === 'sc2:afterburners' || name === 'sc2:stimpack_end' ||
        name === 'sc2:mineral_depleted' || name === 'sc2:gas_depleted'
      ) {
        return
      }
      if (name.startsWith('sc2:death_')) name = 'hit'
      else name = name === 'sc2:explode' || name === 'sc2:siege' || name === 'sc2:firebat_explode' ? 'blast' : 'shot'
    } else if (isBldg) {
      name = 'bldg'
    }

    const out = c.createStereoPanner ? c.createStereoPanner() : c.createGain()
    if ('pan' in out) out.pan.value = Math.max(-1, Math.min(1, pan || 0)) * .76
    out.connect(bus)
    const jitter = battle || loss ? .93 + .14 * Math.random() : 1
    const t = now + .003
    let active = 0

    // All sources in one cue share its stereo position. No interval or looping node.
    function voice(source: AudioScheduledSourceNode, input: AudioNode, at: number,
                   duration: number, gain: number, attack: number) {
      const env = c!.createGain()
      env.gain.setValueAtTime(0, at)
      env.gain.linearRampToValueAtTime(gain, at + attack)
      env.gain.exponentialRampToValueAtTime(.0001, at + duration)
      env.gain.linearRampToValueAtTime(0, at + duration + .005)
      input.connect(env)
      env.connect(out)
      active++
      source.onended = () => {
        source.disconnect()
        if (source !== input) input.disconnect()
        env.disconnect()
        if (--active === 0) out.disconnect()
      }
      source.stop(at + duration + .01)
    }
    const tone = (wave: OscillatorType, from: number, to: number, delay: number,
                  duration: number, gain: number, rise = .004) => {
      const at = t + delay, osc = c.createOscillator()
      osc.type = wave
      osc.frequency.setValueAtTime(from * jitter, at)
      osc.frequency.exponentialRampToValueAtTime(to * jitter, at + duration * .82)
      osc.start(at)
      voice(osc, osc, at, duration, gain, rise)
    }
    const air = (from: number, to: number, delay: number, duration: number,
                 gain: number, q = 1.5, low = false, rise = .003) => {
      const at = t + delay, src = c.createBufferSource(), f = c.createBiquadFilter()
      src.buffer = buffer
      f.type = low ? 'lowpass' : 'bandpass'
      f.Q.value = q
      f.frequency.setValueAtTime(from * jitter, at)
      f.frequency.exponentialRampToValueAtTime(to * jitter, at + duration * .75)
      src.connect(f)
      src.start(at, Math.random() * .45)
      voice(src, f, at, duration, gain, rise)
    }
    const bell = (hz: number, delay: number, gain = .095, length = .4) => {
      tone('sine', hz, hz, delay, length, gain, .007)
      tone('sine', hz * 2.015, hz * 2, delay, length * .38, gain * .23)
    }

    switch (name) {
      case 'click':
      case 'uiCmd':
      case 'uiSubselect':
      case 'uiMinimap':
        air(2800, 1350, 0, .047, .14)
        tone('triangle', 1010, 640, 0, .055, .065)
        break
      case 'uiHover':
        tone('sine', 1420, 1680, 0, .028, .035, .002)
        break
      case 'uiAction':
      case 'uiGroup':
      case 'uiIdleWorker':
        air(2600, 1200, 0, .052, .15)
        tone('triangle', 740, 980, 0, .068, .085)
        break
      case 'uiNav':
      case 'uiTab':
        air(2100, 950, 0, .065, .13)
        tone('sine', 520, 780, 0, .078, .075)
        break
      case 'uiPopup':
        air(1750, 880, 0, .095, .14)
        tone('triangle', 392, 587.33, 0, .11, .095)
        break
      case 'uiClose':
        air(1900, 720, 0, .062, .13)
        tone('triangle', 587.33, 370, 0, .075, .085)
        break
      case 'uiChat':
        tone('sine', 660, 880, 0, .065, .075, .004)
        tone('sine', 990, 1188, .048, .085, .058, .004)
        break
      case 'tacticalPing':
        bell(1046.5, 0, .095, .24)
        bell(1318.5, .11, .088, .32)
        air(2400, 1600, 0, .07, .08, 3.2)
        break
      case 'uiPlay':
      case 'uiScore':
        bell(440, 0, .085, .28)
        bell(659.25, .07, .095, .36)
        break
      case 'bldg':
        air(980, 320, 0, .24, .18, .9, true)
        tone('triangle', 132, 98, 0, .28, .14, .012)
        tone('sine', 264, 330, .04, .22, .07, .015)
        break
      case 'select':
        air(1650, 810, 0, .105, .19)
        tone('triangle', 201, 142, 0, .115, .135)
        tone('sine', 494, 588, .038, .122, .076)
        break
      case 'move':
      case 'rally':
        tone('triangle', 314, 423, 0, .079, .106)
        tone('sine', 587, 586, .051, .101, .068)
        break
      case 'attack':
        tone('triangle', 441, 271, 0, .142, .15)
        tone('triangle', 221, 164, .068, .146, .13)
        air(2140, 690, .058, .095, .135)
        break
      case 'build':
        for (const at of [0, .092, .168]) {
          air(1850, 390, at, .162, .22)
          tone('triangle', 180, 78, at, .19, .129)
        }
        tone('sine', 196, 582, .16, .37, .075, .04)
        break
      case 'ready':
        bell(440, 0, .08, .25)
        bell(659.25, .095)
        bell(880, .18, .06, .55)
        break
      case 'error':
        for (const at of [0, .116]) tone('triangle', 230, 172, at, .125, .166)
        break
      case 'alarm':
        for (const at of [0, .23, .46]) {
          tone('triangle', 466, 550, at, .2, .145, .025)
          tone('sine', 621, 734, at, .184, .044, .025)
        }
        break
      case 'mine':
        air(2240, 1890, 0, .145, .073, 4)
        bell(1174.66, .026, .026, .22)
        break
      case 'shot':
        tone('triangle', 970, 98, 0, .185, .111)
        tone('sine', 240, 60, 0, .14, .112)
        air(3080, 690, 0, .134, .192)
        break
      case 'hit':
        air(2400, 520, 0, .165, .3, .7)
        tone('sine', 135, 46, 0, .22, .23)
        tone('sine', 563, 507, .003, .18, .068)
        tone('sine', 867, 820, .006, .145, .043)
        break
      case 'burnout':
        air(1240, 350, 0, .57, .24, .42, true, .018)
        air(3350, 870, .032, .61, .15, .82, false, .035)
        for (const at of [.08,.19,.33,.41]) air(2700, 920, at, .074, .12)
        break
      case 'anvilHit':
        // A short piston bottom-out, then two decaying steel overtones.
        tone('sine', 141, 39, 0, .225, .31)
        tone('triangle', 338, 71, .003, .124, .16)
        air(2750, 380, 0, .093, .22, .61)
        tone('sine', 718, 631, .009, .155, .071)
        tone('sine', 1240, 1190, .012, .084, .035)
        air(1700, 570, .084, .123, .094, 1.1)
        break
      case 'firebatFail':
        // A coupling snaps, the drive winds down and pressure escapes.
        air(3660, 970, 0, .095, .43, .65)
        tone('triangle', 318, 121, 0, .15, .155)
        tone('sine', 1350, 1160, .012, .16, .065)
        tone('triangle', 587, 62, .014, .54, .107, .018)
        air(3980, 630, .022, .85, .32, .83, false, .035)
        break
      case 'firebatFall':
        // The shell lands first. Loose plates strike and ring out of tune.
        air(1650, 125, 0, .44, .63, .3, true)
        tone('sine', 99, 42, 0, .56, .35)
        tone('triangle', 177, 90, .008, .34, .16)
        tone('sine', 329, 318, .011, .53, .105)
        air(2470, 590, .053, .21, .32, .72)
        tone('sine', 763, 737, .054, .42, .076)
        tone('sine', 1108, 1091, .062, .27, .043)
        air(1620, 380, .137, .21, .19, .88)
        break
      case 'blast':
        air(3500, 150, 0, .4, .38, .05, true)
        air(940, 88, .038, .96, .62, .2, true)
        tone('sine', 170, 36, 0, .55, .34)
        tone('triangle', 77, 39, .054, .76, .24)
        air(2270, 630, .132, .22, .125)
        break
      case 'start':
        tone('triangle', 73.42, 146.83, 0, .95, .16, .075)
        ;[293.66, 440, 587.33].forEach((hz, i) => bell(hz, .12 * i, .08, .73))
        break
      case 'win':
      case 'loss': {
        const win = name === 'win'
        const notes = win ? [293.66, 440, 587.33, 739.99, 880] : [440, 349.23, 329.63, 293.66]
        const chord = win ? [146.83, 220, 369.99] : [73.42, 110, 174.61]
        notes.forEach((hz, i) => bell(hz, i * (win ? .15 : .235), .095, 1.2))
        chord.forEach(hz => tone('triangle', hz, hz, .54, 2.02, .093, .16))
        air(630, 160, .54, .85, .15, .7)
        break
      }
    }
  }
}
