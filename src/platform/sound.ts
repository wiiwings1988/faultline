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

const DEFAULT_WC3_WEAPON_PACK = 'presentation/models/wc3/packs/sfx-wc3-attacks.js'
const MAX_BATTLE_VOICES = 12

const WC_SURFACE_CONTACTS: ReadonlySet<string> = new Set([
  'flesh', 'metal', 'wood', 'stone',
])

const WC_PURE_IMPACTS: ReadonlySet<string> = new Set([
  'acid', 'cannonHit', 'rocketHit', 'poisonHit', 'feedbackHit',
  'catapultHit', 'meatWagonHit', 'frostHit', 'demonChaosHit',
  'ballistaHit', 'boulderHit',
])

const WC_WEAPON_LAUNCHES: ReadonlySet<string> = new Set([
  'edem1', 'edem2', 'acidLaunch', 'blade1', 'blade2', 'axe', 'claw', 'drop',
  'glaive', 'pierce', 'hammerSwing', 'ancientSwing', 'rifle', 'gyroGun',
  'steamCannon', 'cannonLaunch', 'mortarLaunch', 'towerArrow', 'spearThrow',
  'bowArrow', 'bloodMageLaunch', 'phoenixLaunch', 'waterBolt', 'priestCast',
  'sorcLaunch', 'farseerLaunch', 'shadowHunterLaunch', 'witchDoctorLaunch',
  'wardBolt', 'batFireLaunch', 'siegeLaunch', 'frostBoltLaunch', 'frostBreath',
  'zigguratLaunch', 'cryptFiendLaunch', 'gargoyleLaunch', 'bansheeLaunch',
  'necroLaunch', 'destroyerLaunch', 'orbCorruptLaunch', 'demonChaosLaunch',
  'ballistaLaunch', 'talonLaunch', 'faerieLaunch', 'fireballLaunch', 'arcaneBolt',
])

const WC3_OPENING_CUES: ReadonlySet<string> = new Set([
  'wc3_flesh', 'wc3_metal', 'wc3_wood', 'wc3_stone',
  'wc3_acid', 'wc3_bomb', 'wc3_lightning', 'wc3_frostHit', 'wc3_fireballHit',
  'wc3_cannonHit', 'wc3_rocketHit', 'wc3_poisonHit', 'wc3_boulderHit',
  'wc3_edem1', 'wc3_edem2', 'wc3_blade1', 'wc3_blade2', 'wc3_axe', 'wc3_claw',
  'wc3_drop', 'wc3_glaive', 'wc3_pierce', 'wc3_bowArrow', 'wc3_rifle',
  'wc3_spearThrow', 'wc3_hammerSwing', 'wc3_ancientSwing', 'wc3_towerArrow',
  'wc3_frostBoltLaunch', 'wc3_arcaneBolt', 'wc3_fireballLaunch', 'wc3_waterBolt',
  'wc3_siegeLaunch', 'wc3_mortarLaunch', 'wc3_steamCannon', 'wc3_rocketLaunch',
  'wc3_necroLaunch', 'wc3_cryptFiendLaunch', 'wc3_acidLaunch',
  'wc3_heal', 'wc3_stormBoltLaunch', 'wc3_blizzardCast', 'wc3_holyLight',
  'wc3_warStomp', 'wc3_healingWave',
])

type WcCueTier = 0 | 1 | 2 | 3

type BattleVoiceSlot = {
  startedAt: number
  endAt: number
  tier: WcCueTier
  wc?: boolean
  evictableByWc?: boolean
  src?: AudioBufferSourceNode
  sources?: AudioScheduledSourceNode[]
  gain?: GainNode
  stopped?: boolean
}

type PackDecodeJob = {
  opening: Promise<void>
  full: Promise<void>
  done: boolean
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
  private gestureUnlocked = false
  private unlockResuming = false
  private unlockResumeTimer = 0
  private silentPrimed = false
  private lastAutoResumeMs = -Infinity
  private decodeEpoch = 0
  private wcPackId?: string
  private wcFaction:Readonly<Record<string,Readonly<Record<string,string>>>>={}
  bindWarcraftFactions(routes:Readonly<Record<string,Readonly<Record<string,string>>>>|undefined) {
    this.wcFaction=routes??{}
  }
  private last = new Map<string, number>()
  private advisorLast = new Map<string, number>()
  private impacts: number[] = []
  private battleVoices: BattleVoiceSlot[] = []
  private activeWcSources = new Set<AudioBufferSourceNode>()
  private chunkLoader?: ChunkLoaderPort
  private samples = new Map<string, AudioBuffer[]>()
  private prefetchedPacks = new Map<string, Promise<Partial<Record<string, readonly RawAudioClip[]>> | null>>()
  private variantCursor = new Map<string, number>()
  private loadedPacks = new Set<string>()
  private packJobs = new Map<string, PackDecodeJob>()
  private pendingPacks = new Map<string, string>()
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
    if (this.pendingPacks.size > 0) {
      this.flushPendingPacks()
    }
  }

  private static isWarcraftPack(packId: string): boolean {
    return packId.includes('/wc3/') || packId.includes('sfx-wc3')
  }

  private static loaderHasFile(packId: string): boolean {
    const loader = (globalThis as {__FAULTLINE_LOADER__?: {hasFile?: (f: string) => boolean}}).__FAULTLINE_LOADER__
    return Boolean(loader?.hasFile?.(packId))
  }

  private static classifyWcCueTier(wcKey: string): WcCueTier {
    if (wcKey.startsWith('faction_'))return /Build$|Chop|Coin|Repair/.test(wcKey)?0:2
    if (WC_SURFACE_CONTACTS.has(wcKey)) return 0
    if (WC_PURE_IMPACTS.has(wcKey)) return 1
    if (WC_WEAPON_LAUNCHES.has(wcKey)) return 2
    return 3
  }

  private clearUnlockResuming(): void {
    this.unlockResuming = false
    if (this.unlockResumeTimer) {
      clearTimeout(this.unlockResumeTimer)
      this.unlockResumeTimer = 0
    }
  }

  private clearBattleVoices(): void {
    for (const src of this.activeWcSources) {
      try { src.stop() } catch { /* already ended */ }
    }
    this.activeWcSources.clear()
    this.impacts.length = 0
    this.battleVoices.length = 0
  }

  private syncMasterGain(immediate = false): void {
    const c = this.ctx, m = this.master
    if (!c || !m || c.state === 'closed') return
    const target = this.muted ? 0 : .66
    if (immediate || c.state !== 'running' || typeof m.gain.setValueAtTime !== 'function') {
      try { m.gain.cancelScheduledValues?.(0) } catch { /* ignore */ }
      m.gain.value = target
      return
    }
    const t = c.currentTime
    m.gain.cancelScheduledValues(t)
    m.gain.setValueAtTime(m.gain.value, t)
    m.gain.setTargetAtTime(target, t, .009)
  }

  private resumeContext(fromGesture: boolean): void {
    const c = this.ctx
    if (!c || c.state === 'closed') return
    if (c.state === 'running') {
      this.clearUnlockResuming()
      this.syncMasterGain()
      return
    }
    if (fromGesture) {
      this.unlockResuming = true
      if (this.unlockResumeTimer) clearTimeout(this.unlockResumeTimer)
      this.unlockResumeTimer = setTimeout(() => {
        this.unlockResumeTimer = 0
        this.unlockResuming = false
      }, 260) as unknown as number
      if (!this.silentPrimed && typeof c.createBuffer === 'function' && typeof c.createBufferSource === 'function') {
        this.silentPrimed = true
        try {
          const silent = c.createBuffer(1, 1, c.sampleRate)
          const prime = c.createBufferSource()
          prime.buffer = silent
          prime.connect(c.destination)
          prime.onended = () => { try { prime.disconnect() } catch { /* ignore */ } }
          prime.start(0)
        } catch { /* ignore */ }
      }
    }
    if (typeof c.resume === 'function') {
      void c.resume().then(
        () => {
          if (this.ctx !== c) return
          this.clearUnlockResuming()
          this.syncMasterGain()
        },
        () => {
          if (fromGesture && this.ctx === c) this.clearUnlockResuming()
        },
      )
    }
  }

  private tryAutoResume(): void {
    if (this.muted || globalThis.document?.hidden) return
    const c = this.ctx
    if (!c || c.state === 'running' || c.state === 'closed' || typeof c.resume !== 'function') return
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now()
    const cooldownMs = this.gestureUnlocked ? 350 : 1500
    if (nowMs - this.lastAutoResumeMs < cooldownMs) return
    this.lastAutoResumeMs = nowMs
    this.resumeContext(false)
  }

  private isContextAudible(c: AudioContext | undefined): c is AudioContext {
    if (!c || c.state === 'closed') return false
    if (c.state === 'running') return true
    this.tryAutoResume()
    return false
  }

  private ensureContext(fromGesture = false): AudioContext | undefined {
    if (this.ctx && this.ctx.state !== 'closed') {
      if (fromGesture && this.ctx.state !== 'running') {
        this.resumeContext(true)
      }
      return this.ctx
    }
    if (typeof window === 'undefined') return this.ctx
    try {
      const Audio = window.AudioContext ??
        (window as Window & {webkitAudioContext?: typeof AudioContext}).webkitAudioContext
      if (!Audio) return undefined
      const ctx = new Audio({latencyHint: 'interactive'})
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
      ctx.addEventListener?.('statechange', () => {
        if (this.ctx !== ctx) return
        if (ctx.state === 'running') {
          this.clearUnlockResuming()
          this.syncMasterGain()
        }
      })

      this.ctx = ctx
      this.noise = noise
      this.bus = rolloff
      this.master = master
      this.silentPrimed = false
      this.voice.bind(ctx, master)
      this.last.clear()
      this.clearBattleVoices()
      if (!this.muted && !globalThis.document?.hidden && ctx.state !== 'running') {
        this.resumeContext(fromGesture)
      }
      return ctx
    } catch {
      return undefined
    }
  }

  private flushPendingPacks(): void {
    if (!this.chunkLoader || !this.pendingPacks.size) return
    const entries = [...this.pendingPacks.entries()]
    this.pendingPacks.clear()
    const deferred: Array<[string, string]> = []
    for (const [packId, prefix] of entries) {
      if (packId.endsWith('sfx-interaction.js') || Sound.isWarcraftPack(packId) || packId === WEATHER_ALERT_PACK) {
        void this.loadPack(packId, prefix)
      } else {
        deferred.push([packId, prefix])
      }
    }
    if (deferred.length) {
      let idx = 0
      const nextPack = () => {
        if (idx >= deferred.length) return
        const [packId, prefix] = deferred[idx++]
        void this.loadPack(packId, prefix)
        if (idx < deferred.length) setTimeout(nextPack, 120)
      }
      setTimeout(nextPack, 80)
    }
  }

  private prefetchPackRecord(
    loader: ChunkLoaderPort,
    packId: string,
  ): Promise<Partial<Record<string, readonly RawAudioClip[]>> | null> {
    const existing = this.prefetchedPacks.get(packId)
    if (existing) return existing
    const job = loadAudioClipRecord(loader, packId).catch(() => null)
    this.prefetchedPacks.set(packId, job)
    return job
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

  private static decodePriority(sampleKey: string): number {
    if (
      WC3_OPENING_CUES.has(sampleKey) ||
      /^wc3_faction_(?:buildPlace|ui[A-Z]|[a-z]+(?:Build|Complete|Attack|BaseAttack|NoGold|NoFood|NoLumber))/.test(sampleKey) ||
      sampleKey.startsWith('ui_') || sampleKey.startsWith('order_') || sampleKey.startsWith('weather_') ||
      sampleKey.endsWith('_mine') || sampleKey === 'scv_weld' || sampleKey.startsWith('gas_') ||
      sampleKey === 'rifle' || sampleKey === 'bullet_impact' || sampleKey.endsWith('_build_place')
    ) {
      return 0
    }
    if (sampleKey.startsWith('wc3_')) return 0.5
    if (sampleKey.startsWith('bldg_')) return 2
    return 1
  }

  private static async decodeGroupBatch(
    ctx: AudioContext,
    entries: ReadonlyArray<readonly [string, string, readonly RawAudioClip[]]>,
    samples: Map<string, AudioBuffer[]>,
    packOut: Record<string, AudioBuffer[]> | undefined,
    opts: {concurrency: number, yieldMs: number, timeSliceMs?: number, isCancelled?: () => boolean},
  ): Promise<{decodedGroups: number, failedGroups: number}> {
    let decodedGroups = 0
    let failedGroups = 0
    let sliceStart = typeof performance !== 'undefined' ? performance.now() : Date.now()
    const step = Math.max(1, opts.concurrency)
    for (let i = 0; i < entries.length; i += step) {
      if (ctx.state === 'closed' || opts.isCancelled?.()) break
      const slice = entries.slice(i, i + step)
      await Promise.all(slice.map(async ([rawKey, sampleKey, clips]) => {
        if (!clips?.length) return
        const existing = samples.get(sampleKey)
        if (existing?.length) {
          if (packOut) packOut[rawKey] = existing
          decodedGroups++
          return
        }
        const buffers: AudioBuffer[] = []
        for (const clip of clips) {
          if (!clip || ctx.state === 'closed' || opts.isCancelled?.()) continue
          try {
            const decoded = await ctx.decodeAudioData(clipToArrayBufferCopy(clip))
            if (decoded && decoded.length > 0) buffers.push(decoded)
          } catch { /* ignore single clip error */ }
        }
        if (buffers.length > 0) {
          const cur = samples.get(sampleKey)
          if (!cur?.length) {
            samples.set(sampleKey, buffers)
            if (packOut) packOut[rawKey] = buffers
          } else if (packOut) {
            packOut[rawKey] = cur
          }
          decodedGroups++
        } else {
          failedGroups++
        }
      }))
      if (i + step < entries.length) {
        const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now()
        if (opts.timeSliceMs !== undefined) {
          if (nowMs - sliceStart >= opts.timeSliceMs) {
            await new Promise<void>(resolve => setTimeout(resolve, opts.yieldMs))
            sliceStart = typeof performance !== 'undefined' ? performance.now() : Date.now()
          }
        } else {
          await new Promise<void>(resolve => setTimeout(resolve, opts.yieldMs))
        }
      }
    }
    return {decodedGroups, failedGroups}
  }

  private loadPack(packId: string, keyPrefix = '', onDecoded?: () => void): Promise<void> {
    if (Sound.isWarcraftPack(packId)) {
      this.wcPackId ??= packId
    }
    if (!this.chunkLoader) {
      this.pendingPacks.set(packId, keyPrefix)
      return Promise.resolve()
    }
    const loader = this.chunkLoader
    const ctx = this.ensureContext(false)
    if (!ctx || ctx.state === 'closed') {
      this.pendingPacks.set(packId, keyPrefix)
      void this.prefetchPackRecord(loader, packId)
      return Promise.resolve()
    }
    this.pendingPacks.delete(packId)

    const existingJob = this.packJobs.get(packId)
    if (existingJob) {
      if (existingJob.done) {
        onDecoded?.()
        return Promise.resolve()
      }
      if (onDecoded) {
        void existingJob.full.then(() => {
          if (this.packJobs.get(packId)?.done) onDecoded()
        })
      }
      return existingJob.opening
    }

    this.loadedPacks.add(packId)
    const samples = this.samples
    const epoch = this.decodeEpoch
    const isWcPack = Sound.isWarcraftPack(packId)
    const isCancelled = () => epoch !== this.decodeEpoch || (ctx.state as AudioContextState) === 'closed'
    const toSampleKey = (rawKey: string) =>
      keyPrefix
        ? keyPrefix + rawKey
        : isWcPack && !rawKey.startsWith('wc3_')
          ? 'wc3_' + rawKey
          : rawKey

    let resolveOpening!: () => void
    const opening = new Promise<void>(r => { resolveOpening = r })
    const jobRecord: PackDecodeJob = {opening, full: Promise.resolve(), done: false}

    const full = (async () => {
      // Fast path: restore pre-decoded 16-bit PCM directly from IndexedDB (~15-30 ms, zero MP3 decode)
      const cached = await readCachedPackAudioBuffers(ctx, packId).catch(()=>null)
      if (isCancelled()) {
        throw new Error('decode cancelled')
      }
      if (cached) {
        let restored = 0
        for (const [rawKey, buffers] of Object.entries(cached)) {
          if (!buffers.length) continue
          const key = toSampleKey(rawKey)
          if (!samples.has(key)) samples.set(key, buffers)
          restored++
        }
        if (restored > 0) {
          this.prefetchedPacks.delete(packId)
          jobRecord.done = true
          resolveOpening()
          onDecoded?.()
          return
        }
      }

      const prefetched = this.prefetchedPacks.get(packId)
      this.prefetchedPacks.delete(packId)
      const pack = (prefetched ? await prefetched : null) ?? await loadAudioClipRecord(loader, packId)
      if (isCancelled()) {
        throw new Error('decode cancelled')
      }

      const allEntries: Array<readonly [string, string, readonly RawAudioClip[]]> = []
      for (const [rawKey, clips] of Object.entries(pack)) {
        if (Array.isArray(clips) && clips.length > 0) {
          allEntries.push([rawKey, toSampleKey(rawKey), clips] as const)
        }
      }
      if (!allEntries.length) {
        throw new Error('empty audio pack ' + packId)
      }

      allEntries.sort((a, b) => Sound.decodePriority(a[1]) - Sound.decodePriority(b[1]))
      const priorityEntries = allEntries.filter(([, sampleKey]) => Sound.decodePriority(sampleKey) === 0)
      const wcWaveEntries = allEntries.filter(([, sampleKey]) => Sound.decodePriority(sampleKey) === 0.5)
      const restEntries = allEntries.filter(([, sampleKey]) => Sound.decodePriority(sampleKey) >= 1)
      const packDecoded: Record<string, AudioBuffer[]> = {}

      const priRes = await Sound.decodeGroupBatch(ctx, priorityEntries, samples, packDecoded, {
        concurrency: isWcPack ? 6 : 4,
        yieldMs: 0,
        timeSliceMs: 6,
        isCancelled,
      })
      resolveOpening()

      if (isWcPack || (!restEntries.length && wcWaveEntries.length > 0)) {
        // Decode remaining WC3 weapon & spell cues immediately in 6 ms time-sliced waves instead of
        // waiting behind 490 bulk SC2 explosion clips on `bgDecodeChain`.
        const wcRes = await Sound.decodeGroupBatch(ctx, wcWaveEntries, samples, packDecoded, {
          concurrency: 6,
          yieldMs: 0,
          timeSliceMs: 6,
          isCancelled,
        })
        const restRes = restEntries.length
          ? await Sound.decodeGroupBatch(ctx, restEntries, samples, packDecoded, {
              concurrency: 4,
              yieldMs: 4,
              timeSliceMs: 6,
              isCancelled,
            })
          : {decodedGroups: 0, failedGroups: 0}
        const totalDecoded = priRes.decodedGroups + wcRes.decodedGroups + restRes.decodedGroups
        let totalFailed = priRes.failedGroups + wcRes.failedGroups + restRes.failedGroups
        if(totalFailed && !isCancelled()){
          const retry=allEntries.filter(([,key])=>!samples.get(key)?.length)
          const recovered=await Sound.decodeGroupBatch(ctx,retry,samples,packDecoded,{
            concurrency:2,yieldMs:4,timeSliceMs:6,isCancelled,
          })
          totalFailed=recovered.failedGroups
          if(totalFailed)console.warn('本地魔兽声音缺少可播放片段',retry.filter(([,key])=>!samples.get(key)?.length).map(([,key])=>key))
        }
        if (isCancelled() || (totalDecoded <= 0 && !Object.keys(packDecoded).length)) {
          throw new Error('wc3 audio decode incomplete')
        }
        if (totalFailed === 0 && Object.keys(packDecoded).length === allEntries.length) {
          writeCachedPackAudioBuffers(packId, ctx.sampleRate, packDecoded)
        }
        jobRecord.done = true
        onDecoded?.()
        return
      }

      if (!restEntries.length) {
        if (isCancelled() || priRes.decodedGroups <= 0) {
          throw new Error('audio decode incomplete')
        }
        if (priRes.failedGroups === 0 && Object.keys(packDecoded).length === allEntries.length) {
          writeCachedPackAudioBuffers(packId, ctx.sampleRate, packDecoded)
        }
        jobRecord.done = true
        onDecoded?.()
        return
      }

      // Serialize bulk background MP3 decodes across heavy SC2 packs with frame breathing gaps so
      // unlocking AudioContext never fires 600+ concurrent decodeAudioData calls.
      let bulkRes = {decodedGroups: 0, failedGroups: 0}
      const runBulk = async () => {
        if (isCancelled()) return
        bulkRes = await Sound.decodeGroupBatch(ctx, restEntries, samples, packDecoded, {
          concurrency: 2,
          yieldMs: 20,
          isCancelled,
        })
      }
      this.bgDecodeChain = this.bgDecodeChain.then(runBulk, runBulk)
      await this.bgDecodeChain
      const totalDecoded = priRes.decodedGroups + bulkRes.decodedGroups
      const totalFailed = priRes.failedGroups + bulkRes.failedGroups
      if (isCancelled() || totalDecoded <= 0) {
        throw new Error('bulk audio decode incomplete')
      }
      if (totalFailed === 0 && Object.keys(packDecoded).length === allEntries.length) {
        writeCachedPackAudioBuffers(packId, ctx.sampleRate, packDecoded)
      }
      jobRecord.done = true
      onDecoded?.()
    })().catch(() => {
      if (this.packJobs.get(packId) === jobRecord) {
        this.packJobs.delete(packId)
        this.loadedPacks.delete(packId)
      }
      resolveOpening()
    })

    jobRecord.full = full
    this.packJobs.set(packId, jobRecord)
    return opening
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

  private ensureWarcraftSamples(): void {
    const target = this.wcPackId ?? (Sound.loaderHasFile(DEFAULT_WC3_WEAPON_PACK) ? DEFAULT_WC3_WEAPON_PACK : undefined)
    if (target) {
      void this.loadPack(target)
    }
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
    if (!packId) return Promise.resolve()
    this.wcPackId = packId
    const opening=this.loadPack(packId)
    return this.packJobs.get(packId)?.full ?? opening
  }

  warmCombatSamples(): Promise<void> {
    const jobs = [this.ensureSc2Samples(true)]
    if (this.wcPackId && !this.packJobs.get(this.wcPackId)?.done) {
      jobs.push(this.loadPack(this.wcPackId))
    }
    return Promise.all(jobs).then(() => {})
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
    this.clearBattleVoices()
    this.lastFlameAt = -Infinity
    this.voice.stop()
  }

  unloadBattleAssets(): void {
    this.decodeEpoch++
    this.suspendBattlefield()
    this.voice.clearClips()
    this.variantCursor.clear()
    this.pendingPacks.clear()
    this.prefetchedPacks.clear()
    this.packJobs.clear()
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
    if (!cue || !this.isContextAudible(c)) return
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

  /** Use the same interruption and cooldown policy for both rosters. */
  advisor(race: Sc2Race, lang: VoiceLang, rawKey: string): void {
    const c = this.ctx
    if (this.muted || globalThis.document?.hidden || !this.isContextAudible(c)) return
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

    const wc=race.startsWith('wc_')
    const prefix = wc ? 'wc3_' : `adv_${lang}_${race}_`
    const aliases:Partial<Record<AdvisorAlertKey,string>> = {
      base_attack:'baseAttack',forces_attack:'attack',economy_attack:'attack',
      upgrade_done:'upgrade',research_done:'research',special_done:'complete',
      build_error:'buildError',place_rule:'placeRule',place_geyser:'buildError',
      minerals_depleted:'mineCollapsed',gas_depleted:'mineCollapsed',
    }
    const clip=wc?this.wcFaction[race]?.[aliases[key]??key]:key
    if(!clip)return
    const sampleKey = prefix + clip
    const speakFromBuffer = (buf: AudioBuffer) => {
      if (this.muted || globalThis.document?.hidden || !this.isContextAudible(this.ctx)) return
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
    // No SC advisor fallback for a WC race. A stale warning must never be
    // replayed after returning to another battle or after a mute.
    if(wc){
      const id=this.wcPackId ?? (Sound.loaderHasFile(DEFAULT_WC3_WEAPON_PACK) ? DEFAULT_WC3_WEAPON_PACK : undefined)
      if(id)void this.prepareWarcraftSounds(id).then(()=>{
        if(this.ctx!==c || (this.wcPackId && this.wcPackId!==id) || c.currentTime-requestedAt>.75 ||
          (this.advisorLast.get(key)??-Infinity)>=requestedAt)return
        const loaded=this.samples.get(sampleKey)
        if(loaded?.length)speakFromBuffer(loaded[0])
      })
      return
    }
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
      this.gestureUnlocked = true
      const ctx = this.ensureContext(true)
      if (!ctx) return
      if (ctx.state !== 'running') {
        this.resumeContext(true)
      } else {
        this.syncMasterGain()
      }
      void this.ensureSc2Samples()
      this.flushPendingPacks()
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
    if (!active || this.muted || globalThis.document?.hidden || !this.isContextAudible(c)) {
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
    if (this.muted || !this.isContextAudible(c)) return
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
    if (!active || this.muted || globalThis.document?.hidden || !this.isContextAudible(c)) {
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
      this.clearBattleVoices()
      this.syncMasterGain()
      return
    }
    if (!this.ctx && this.gestureUnlocked) {
      this.ensureContext(false)
    }
    this.syncMasterGain()
    if (this.ctx && this.ctx.state !== 'running' && this.ctx.state !== 'closed' && !globalThis.document?.hidden) {
      this.resumeContext(this.gestureUnlocked)
    }
    this.flushPendingPacks()
  }

  private pruneBattleVoices(now: number): void {
    let write = 0
    for (let i = 0; i < this.battleVoices.length; i++) {
      const v = this.battleVoices[i]
      if (!v.stopped && v.endAt > now) {
        this.battleVoices[write++] = v
      }
    }
    this.battleVoices.length = write
  }

  private evictBattleVoice(c: AudioContext, now: number, maxTier: WcCueTier, minAgeSec = 0): boolean {
    for (let tier: WcCueTier = 0; tier <= maxTier; tier = (tier + 1) as WcCueTier) {
      let bestIdx = -1
      let oldestStart = Infinity
      for (const wcOnly of [true, false]) {
        for (let i = 0; i < this.battleVoices.length; i++) {
          const v = this.battleVoices[i]
          if (v.stopped || v.tier !== tier) continue
          if (wcOnly ? !v.wc : !v.evictableByWc) continue
          if (minAgeSec > 0 && now - v.startedAt < minAgeSec) continue
          if (v.startedAt < oldestStart) {
            oldestStart = v.startedAt
            bestIdx = i
          }
        }
        if (bestIdx >= 0) break
      }
      if (bestIdx >= 0) {
        const victim = this.battleVoices[bestIdx]
        victim.stopped = true
        this.battleVoices.splice(bestIdx, 1)
        if (c.state !== 'closed') {
          try {
            if (victim.gain) {
              victim.gain.gain.cancelScheduledValues(now)
              victim.gain.gain.setValueAtTime(victim.gain.gain.value, now)
              victim.gain.gain.linearRampToValueAtTime(0.0001, now + 0.012)
            }
            if (victim.src) {
              victim.src.stop(now + 0.016)
            }
            if (victim.sources) {
              for (const s of victim.sources) {
                try { s.stop(now + 0.016) } catch { /* already stopped */ }
              }
            }
          } catch { /* already ended */ }
        }
        return true
      }
    }
    return false
  }

  private acquireBattleVoiceSlot(
    c: AudioContext,
    now: number,
    isWcWeapon: boolean,
    wcTier: WcCueTier,
    holdDur: number,
    evictableByWc = false,
  ): BattleVoiceSlot | null {
    this.pruneBattleVoices(now)
    const count = this.battleVoices.length

    if (!isWcWeapon) {
      // Non-WC battle concurrency stays strictly unchanged at 12 slots.
      if (count >= MAX_BATTLE_VOICES) return null
      const slot: BattleVoiceSlot = {startedAt: now, endAt: now + holdDur, tier: 1, evictableByWc}
      this.battleVoices.push(slot)
      return slot
    }

    // WC3 4-race team-battle lane protection within the same 12-voice global ceiling:
    // `stage.accept()` emits surface contacts (`flesh`/`metal`/`wood`/`stone`) and death `blast`s
    // BEFORE `main.ts` dispatches `warcraftCastCue` and `warcraftShotCue` in the same 20 Hz tick.
    // Partitioning headroom and fading out lower-tier hits prevents 12-voice congestion from swallowing attacks & spells.
    if (wcTier === 0) {
      if (count >= 6) return null
    } else if (wcTier === 1) {
      if (count >= 9 && !this.evictBattleVoice(c, now, 0)) return null
    } else if (wcTier === 2) {
      let attackCount = 0
      let spellCount = 0
      for (let i = 0; i < this.battleVoices.length; i++) {
        const t = this.battleVoices[i].tier
        if (t === 2) attackCount++
        else if (t === 3) spellCount++
      }
      const maxAttacks = Math.max(2, MAX_BATTLE_VOICES - Math.max(2, spellCount))
      if (attackCount >= maxAttacks) {
        if (!this.evictBattleVoice(c, now, 2, 0.085)) return null
      } else if (this.battleVoices.length >= MAX_BATTLE_VOICES) {
        if (!this.evictBattleVoice(c, now, 1)) return null
      }
    } else {
      if (this.battleVoices.length >= MAX_BATTLE_VOICES) {
        if (!this.evictBattleVoice(c, now, 2) && !this.evictBattleVoice(c, now, 3, 0.07)) {
          return null
        }
      }
    }

    const slot: BattleVoiceSlot = {startedAt: now, endAt: now + holdDur, tier: wcTier,wc:true}
    this.battleVoices.push(slot)
    return slot
  }

  play(
    name: string,
    pan = 0,
    opts?: {rate?: number, delay?: number, offset?: number, ownerId?: number, fieldShooter?: boolean, maxDuration?: number},
  ): void {
    const isWcWeapon = name.startsWith('wc3:')
    if (this.muted) return
    const c = this.ctx ?? (this.gestureUnlocked ? this.ensureContext(false) : undefined)
    const bus = this.bus, buffer = this.noise
    if (!c || !bus || !buffer || !this.isContextAudible(c)) {
      if (isWcWeapon) this.ensureWarcraftSamples()
      return
    }

    const wcKey = isWcWeapon ? name.slice(4) : ''
    const wcSampleKey = isWcWeapon ? 'wc3_' + wcKey : ''
    const wcPool = isWcWeapon ? this.samples.get(wcSampleKey) : undefined
    // Never play a delayed weapon sample for an old shot after decoding.
    // A cache miss must not turn a sword into a synthesized rifle.
    if (isWcWeapon) {
      if (globalThis.document?.hidden) return
      if (!wcPool?.length) {
        this.ensureWarcraftSamples()
        return
      }
    }

    const wcTier: WcCueTier = isWcWeapon ? Sound.classifyWcCueTier(wcKey) : 1
    const isSc2Battle = name.startsWith('sc2:')
    const isBldg = name.startsWith('bldg:')
    const wcDefaultGap = wcKey.startsWith('faction_') && /Build$|Chop|Coin|Repair/.test(wcKey) ? .24 :
      wcTier === 3 ? .045 : wcTier === 2 ? .055 : wcTier === 1 ? .075 : .085
    const gap = spacing[name] ?? (isWcWeapon ? wcDefaultGap : isBldg ? .08 : isSc2Battle ? .065 : undefined)
    if (typeof gap !== 'number') return
    const now = c.currentTime
    if (opts?.ownerId !== undefined) this.stopRifleBursts(opts.ownerId)
    if (now - (this.last.get(name) ?? -Infinity) < gap) return
    if (name === 'select' || isBldg) this.stopActiveBldg()
    // Animation cues have independent limits. A full hit queue
    // must not silence either one, or a second failure mask a landing.
    const loss = name === 'firebatFail' || name === 'firebatFall' || name === 'burnout'
    if (loss && globalThis.document?.hidden) return
    const battle = isWcWeapon || isSc2Battle || name === 'anvilHit' || name === 'mine' || name === 'shot' || name === 'hit' || name === 'blast'
    let battleSlot: BattleVoiceSlot | null = null
    if (battle) {
      // Keep command feedback audible even with many simultaneous impacts.
      const defaultHold = name === 'blast' || name === 'sc2:explode' ? .75 : .24
      const genericFallback = name === 'blast' || name === 'hit' || name === 'mine' || name.startsWith('sc2:wc_')
      battleSlot = this.acquireBattleVoiceSlot(c, now, isWcWeapon, wcTier, defaultHold, genericFallback)
      if (!battleSlot) return
    }
    this.last.set(name, now)

    const sfxEntry = sc2SfxMap[name]
      ?? (isWcWeapon ? {clip: wcSampleKey, gain: name.startsWith('wc3:edem') ? .19 : .40} : undefined)
      ?? (isBldg ? {clip: 'bldg_' + name.slice(5), gain: .52} : undefined)
      ?? (isSc2Battle ? {clip: name.slice(4), gain: .44} : undefined)
    let pool = isWcWeapon ? wcPool : (sfxEntry ? this.samples.get(sfxEntry.clip) : undefined)
    if (!pool?.length && name === 'error') pool = this.samples.get('ui_error')
    if (!pool?.length && !isWcWeapon && (isSc2Battle || isBldg || battle)) {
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
      if (isWcWeapon) {
        this.activeWcSources.add(src)
      }
      if (battleSlot) {
        battleSlot.src = src
        battleSlot.gain = gain
        if (isWcWeapon) {
          // Account for the actual tail. A 1.5 s build sound does not give
          // its slot back after just the first impact.
          battleSlot.endAt = endAt
        }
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
        if (isWcWeapon) this.activeWcSources.delete(src)
        if (battleSlot) battleSlot.stopped = true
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
      if (battleSlot) {
        battleSlot.stopped = true
        this.pruneBattleVoices(now)
      }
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
        if (battleSlot) {
          battleSlot.stopped = true
          this.pruneBattleVoices(now)
        }
        return
      }
      if (name.startsWith('sc2:death_')) name = 'hit'
      else name = name === 'sc2:explode' || name === 'sc2:siege' || name === 'sc2:firebat_explode' ? 'blast' : 'shot'
    } else if (isBldg) {
      name = 'bldg'
    }

    const out = c.createStereoPanner ? c.createStereoPanner() : c.createGain()
    if ('pan' in out) out.pan.value = Math.max(-1, Math.min(1, pan || 0)) * .76
    const synthGain = battleSlot ? c.createGain() : undefined
    if (synthGain && battleSlot) {
      synthGain.gain.setValueAtTime(1, now)
      out.connect(synthGain)
      synthGain.connect(bus)
      battleSlot.gain = synthGain
      battleSlot.sources = []
    } else {
      out.connect(bus)
    }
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
      battleSlot?.sources?.push(source)
      active++
      source.onended = () => {
        source.disconnect()
        if (source !== input) input.disconnect()
        env.disconnect()
        if (--active === 0) {
          if (battleSlot) battleSlot.stopped = true
          out.disconnect()
          synthGain?.disconnect()
        }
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
