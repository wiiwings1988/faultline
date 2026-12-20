// Logical 5-tier asset pack planner + 3-Level Predictive Tech-Tree Stream Director.
// Default mode is 'stream' (Silky-Smooth Mip-Streaming + Predictive Tech-Tree Prefetch);
// 'full' (Upfront Full Faction Preload) remains selectable in Settings.
import type {
  AiProfile, DebugInfantry, Frame, MapId, RosterMode, Sc2Race, Scenario, SkinMode, VoiceLang,
} from '../domain/shared.ts'
import {runtimeAssetLoader} from './chunk-loader.ts'

export type AssetLoadMode = 'stream' | 'full'
export type AuthoredUnitKey = 'firebat' | 'marine' | 'scv' | 'medic' | 'reaper'

const LOAD_MODE_STORAGE_KEY = 'sc3.assetLoadMode.v2'

export function readStoredAssetLoadMode(urlOverride?: string | null): AssetLoadMode {
  if (urlOverride === 'stream' || urlOverride === 'full') return urlOverride
  try {
    const saved = localStorage.getItem(LOAD_MODE_STORAGE_KEY)
    if (saved === 'stream' || saved === 'full') return saved
  } catch { /* restricted storage */ }
  return 'stream'
}

export function writeStoredAssetLoadMode(mode: AssetLoadMode): void {
  try { localStorage.setItem(LOAD_MODE_STORAGE_KEY, mode) } catch { /* restricted storage */ }
}

export const BATTLE_CORE_TARGETS: readonly string[] = [
  'presentation/stage/index.js',
  'presentation/hud/index.js',
  'platform/match.js',
  'application/session.js',
  'application/production.js',
  'presentation/console.js',
  'presentation/input.js',
  'presentation/voice/index.js',
  'presentation/voice/bank.js',
  'platform/heat.js',
  'units/sc2-gamedata.generated.js',
  'presentation/ui/pages/battle-hud/index.js',
  'presentation/ui/pages/battle-hud/style.css',
]

const AUTHORED_PACK_BY_KEY: Record<AuthoredUnitKey, string> = {
  firebat: 'presentation/models/firebat/index.js',
  marine: 'presentation/models/marine/index.js',
  scv: 'presentation/models/scv/index.js',
  medic: 'presentation/models/medic/index.js',
  reaper: 'presentation/models/reaper/index.js',
}

// Tech-tree building -> unlocked unit/morph model stems (30-50s early foundation prefetch)
const TECH_BUILDING_UNLOCKS: Readonly<Record<string, readonly string[]>> = {
  sc2_command_center: ['scv', 'mule', 'orbital_command', 'planetary_fortress', 'supply_depot', 'refinery', 'barracks'],
  sc2_barracks: ['marine', 'firebat', 'medic', 'marauder', 'reaper', 'ghost', 'bunker', 'tech_lab', 'reactor'],
  sc2_engineering_bay: ['missile_turret', 'sensor_tower', 'planetary_fortress'],
  sc2_ghost_academy: ['ghost'],
  sc2_factory: ['hellion', 'hellbat', 'hellion_morph', 'widow_mine', 'siege_tank', 'siege_tank_sieged', 'siege_tank_morph', 'cyclone', 'thor', 'armory'],
  sc2_armory: ['thor', 'hellbat'],
  sc2_starport: ['viking_fighter', 'viking_assault', 'viking_morph', 'medivac', 'liberator', 'liberator_ag', 'raven', 'auto_turret', 'banshee', 'battlecruiser', 'fusion_core'],
  sc2_fusion_core: ['battlecruiser'],

  sc2_hatchery: ['drone', 'overlord', 'larva', 'egg', 'queen', 'zergling', 'spawning_pool', 'extractor', 'creep_tumor', 'lair'],
  sc2_spawning_pool: ['zergling', 'queen', 'spine_crawler', 'spore_crawler', 'baneling_nest', 'roach_warren'],
  sc2_baneling_nest: ['baneling'],
  sc2_roach_warren: ['roach', 'ravager'],
  sc2_lair: ['overseer', 'hydralisk_den', 'spire', 'infestation_pit', 'nydus_network', 'nydus_canal'],
  sc2_hydralisk_den: ['hydralisk', 'lurker', 'lurker_den'],
  sc2_spire: ['mutalisk', 'corruptor', 'greater_spire'],
  sc2_infestation_pit: ['infestor', 'swarm_host', 'locust', 'hive'],
  sc2_hive: ['viper', 'ultralisk_cavern', 'greater_spire'],
  sc2_greater_spire: ['brood_lord', 'broodling'],
  sc2_ultralisk_cavern: ['ultralisk'],

  sc2_nexus: ['probe', 'pylon', 'gateway', 'assimilator', 'forge'],
  sc2_gateway: ['zealot', 'stalker', 'sentry', 'adept', 'warp_gate', 'cybernetics_core'],
  sc2_warp_gate: ['zealot', 'stalker', 'sentry', 'adept', 'high_templar', 'dark_templar'],
  sc2_forge: ['photon_cannon', 'shield_battery'],
  sc2_cybernetics_core: ['stalker', 'sentry', 'adept', 'twilight_council', 'stargate', 'robotics_facility'],
  sc2_twilight_council: ['templar_archives', 'dark_shrine', 'archon'],
  sc2_templar_archives: ['high_templar', 'archon'],
  sc2_dark_shrine: ['dark_templar', 'archon'],
  sc2_robotics_facility: ['observer', 'warp_prism', 'immortal', 'robotics_bay'],
  sc2_robotics_bay: ['colossus', 'disruptor'],
  sc2_stargate: ['phoenix', 'oracle', 'void_ray', 'fleet_beacon'],
  sc2_fleet_beacon: ['carrier', 'interceptor', 'tempest', 'mothership'],
}

const ZERG_PACK_PATTERN = /(?:model|placement|voice-(?:zh|en))-(?:hatchery|lair|hive|spawning_pool|roach|hydralisk|mutalisk|zergling|baneling|ultralisk|queen|drone|overlord|overseer|corruptor|brood_lord|infestor|infestation|viper|swarm_host|lurker|ravager|spine_crawler|spore_crawler|nydus|extractor|evolution_chamber|spire|greater_spire|creep_tumor|larva|egg|cocoon|broodling|locust|zerg)/i

const PROTOSS_PACK_PATTERN = /(?:model|placement|voice-(?:zh|en))-(?:nexus|pylon|gateway|warp_gate|cybernetics|forge|photon_cannon|shield_battery|twilight|templar|dark_shrine|stargate|robotics|fleet_beacon|probe|zealot|stalker|sentry|adept|high_templar|dark_templar|archon|immortal|colossus|disruptor|observer|warp_prism|phoenix|void_ray|oracle|carrier|tempest|mothership|interceptor|assimilator|protoss)/i

const STORYMODE_HERO_PATTERN = /model-sm(?:_|x\d_)/i

function classifyPackRace(file: string): Sc2Race | 'common' | 'ignore' {
  if (STORYMODE_HERO_PATTERN.test(file) || file.includes('faultline-03-diorama')) return 'ignore'
  if (ZERG_PACK_PATTERN.test(file)) return 'zerg'
  if (PROTOSS_PACK_PATTERN.test(file)) return 'protoss'
  if (file.startsWith('presentation/sc2/packs/model-mineral_field') ||
      file.startsWith('presentation/sc2/packs/model-vespene_geyser') ||
      file.startsWith('presentation/sc2/packs/building-splats') ||
      file.startsWith('presentation/sc2/packs/building-death-vfx') ||
      file.startsWith('presentation/sc2/packs/vfx-') ||
      file.startsWith('presentation/sc2/packs/sfx-')) {
    return 'common'
  }
  if (file.startsWith('presentation/sc2/packs/model-') ||
      file.startsWith('presentation/sc2/packs/placement-') ||
      file.startsWith('presentation/sc2/packs/voice-')) {
    return 'terran'
  }
  return 'ignore'
}

function filterExisting(candidates: Iterable<string>): string[] {
  const out = new Set<string>()
  for (const c of candidates) {
    if (runtimeAssetLoader.hasFile(c)) out.add(c)
  }
  return [...out]
}

export type MatchPlanInput = {
  readonly quickSandbox: boolean
  readonly map: MapId
  readonly scenario: Scenario
  readonly rosterMode: RosterMode
  readonly skinMode: SkinMode
  readonly voiceLang: VoiceLang
  readonly playerRace: Sc2Race
  readonly aiRace: Sc2Race
  readonly aiProfile: AiProfile
  readonly previewDrop?: DebugInfantry
}

export type MatchAssetPlan = {
  readonly playableTargets: readonly string[]
  readonly liveMeshWaveTargets: readonly string[]
  readonly optimalTargets: readonly string[]
  readonly playableAuthoredKeys: readonly AuthoredUnitKey[]
  readonly optimalAuthoredKeys: readonly AuthoredUnitKey[]
  readonly races: readonly Sc2Race[]
}

export function resolveMatchAssetPlan(input: MatchPlanInput): MatchAssetPlan {
  const racesSet = new Set<Sc2Race>()
  if (input.scenario === 'sc2') {
    racesSet.add(input.playerRace)
    if (input.aiProfile !== 'none') racesSet.add(input.aiRace)
  } else {
    racesSet.add('terran')
  }
  const races = [...racesSet]

  const playable = new Set<string>(BATTLE_CORE_TARGETS)
  const playableAuthored = new Set<AuthoredUnitKey>()
  const optimalAuthored = new Set<AuthoredUnitKey>()

  // Frame-0 opening field resources (with embedded 64px micro-mips, ~1.1 MiB total!)
  for (const commonPack of [
    'presentation/sc2/packs/model-mineral_field.js',
    'presentation/sc2/packs/model-vespene_geyser.js',
    'presentation/sc2/packs/sfx-interaction.js',
  ]) {
    playable.add(commonPack)
  }

  if (input.scenario === 'training') {
    playableAuthored.add('firebat')
    optimalAuthored.add('firebat')
    playable.add(AUTHORED_PACK_BY_KEY.firebat)
  } else if (input.scenario === 'classic') {
    // Procedural industrial rigs only
  } else {
    for (const race of races) {
      if (race === 'terran') {
        if (input.skinMode === 'custom') {
          playableAuthored.add('scv')
          playable.add(AUTHORED_PACK_BY_KEY.scv)
          if (input.previewDrop === 'medic') {
            playableAuthored.add('medic')
            playable.add(AUTHORED_PACK_BY_KEY.medic)
          } else if (input.previewDrop === 'sc2_reaper') {
            playableAuthored.add('reaper')
            playable.add(AUTHORED_PACK_BY_KEY.reaper)
          }
          for (const k of ['scv', 'marine', 'firebat', 'medic', 'reaper'] as const) {
            optimalAuthored.add(k)
          }
        } else {
          playable.add('presentation/sc2/packs/model-scv.js')
        }
        playable.add('presentation/sc2/packs/model-command_center.js')
        playable.add('presentation/sc2/packs/model-terran_build.js')
        playable.add(`presentation/sc2/packs/voice-${input.voiceLang}-scv.js`)
      } else if (race === 'zerg') {
        for (const p of [
          'presentation/sc2/packs/model-drone.js',
          'presentation/sc2/packs/model-hatchery.js',
          'presentation/sc2/packs/model-overlord.js',
          'presentation/sc2/packs/model-larva.js',
          'presentation/sc2/packs/model-egg.js',
          'presentation/sc2/packs/model-zerg_build.js',
          `presentation/sc2/packs/voice-${input.voiceLang}-drone.js`,
          `presentation/sc2/packs/voice-${input.voiceLang}-overlord.js`,
        ]) playable.add(p)
      } else if (race === 'protoss') {
        for (const p of [
          'presentation/sc2/packs/model-probe.js',
          'presentation/sc2/packs/model-nexus.js',
          'presentation/sc2/packs/model-protoss_build.js',
          `presentation/sc2/packs/voice-${input.voiceLang}-probe.js`,
        ]) playable.add(p)
      }
    }
  }

  // Wave 1 (Live Mesh + Micro-Mip Tech Tree): all non-death live unit/building 3D rigs of participating races!
  // Averages ~500 KB per model, so the ENTIRE 2-race tech tree's live 3D bodies stream in seconds during early mining.
  const liveMeshWave = new Set<string>(playable)
  for (const k of optimalAuthored) liveMeshWave.add(AUTHORED_PACK_BY_KEY[k])
  if (optimalAuthored.size > 0) liveMeshWave.add('presentation/models/human-enamel-hd.js')
  liveMeshWave.add('presentation/sc2/packs/vfx-terran.js')
  liveMeshWave.add('presentation/sc2/packs/sfx-terran.js')
  liveMeshWave.add('presentation/sc2/packs/building-splats.js')

  const optimal = new Set<string>(liveMeshWave)
  const {allLazyFiles} = runtimeAssetLoader.getCacheSummary()
  const wrongVoicePrefix = `presentation/sc2/packs/voice-${input.voiceLang === 'zh' ? 'en' : 'zh'}-`

  if (input.scenario === 'sc2') {
    for (const file of allLazyFiles) {
      if (file.startsWith(wrongVoicePrefix)) continue
      if (file.startsWith('presentation/effects/packs/')) {
        optimal.add(file)
        continue
      }
      if (file.startsWith('presentation/sc2/packs/shared-tex-')) {
        if (!input.quickSandbox) optimal.add(file)
        continue
      }
      const cls = classifyPackRace(file)
      if (cls === 'common' || (cls !== 'ignore' && racesSet.has(cls))) {
        const isDeath = file.includes('_death')
        if (!isDeath && file.startsWith('presentation/sc2/packs/model-')) {
          liveMeshWave.add(file)
        }
        if (!input.quickSandbox || !isDeath) {
          optimal.add(file)
        }
      }
    }
  } else {
    optimal.add('presentation/effects/packs/flipbooks-explosion-01.js')
    optimal.add('presentation/effects/packs/flipbooks-fire-smoke-01.js')
  }

  return {
    playableTargets: filterExisting(playable),
    liveMeshWaveTargets: filterExisting(liveMeshWave),
    optimalTargets: filterExisting(optimal),
    playableAuthoredKeys: [...playableAuthored],
    optimalAuthoredKeys: [...optimalAuthored],
    races,
  }
}

export function resolveLobbyIdlePrefetchTargets(
  playerRace: Sc2Race,
  skinMode: SkinMode,
  voiceLang: VoiceLang,
): readonly string[] {
  const plan = resolveMatchAssetPlan({
    quickSandbox: true,
    map: 'ashes',
    scenario: 'sc2',
    rosterMode: skinMode === 'sc2' ? 'sc2' : 'custom',
    skinMode,
    voiceLang,
    playerRace,
    aiRace: playerRace,
    aiProfile: 'none',
  })
  return plan.playableTargets
}

export function resolveFullClientTargets(voiceLang: VoiceLang): readonly string[] {
  const {allLazyFiles} = runtimeAssetLoader.getCacheSummary()
  const wrongVoicePrefix = `presentation/sc2/packs/voice-${voiceLang === 'zh' ? 'en' : 'zh'}-`
  const targets = new Set<string>(BATTLE_CORE_TARGETS)
  for (const key of Object.keys(AUTHORED_PACK_BY_KEY) as AuthoredUnitKey[]) {
    targets.add(AUTHORED_PACK_BY_KEY[key])
  }
  targets.add('presentation/models/human-enamel-hd.js')
  for (const file of allLazyFiles) {
    if (file.startsWith(wrongVoicePrefix)) continue
    targets.add(file)
  }
  return filterExisting(targets)
}

/**
 * 3-Level Predictive Tech-Tree Stream Director:
 * Observes live read-only `Frame` snapshots once per second and pre-streams
 * unlocked units, voices, HD textures, and shaders 15-50s BEFORE units finish training.
 */
export class TechTreeStreamDirector {
  private readonly seenTechStructures = new Set<string>()
  private readonly seenUnitStems = new Set<string>()
  private lastSampleTick = -999
  private abort = new AbortController()

  reset(): void {
    this.abort.abort()
    this.abort = new AbortController()
    this.seenTechStructures.clear()
    this.seenUnitStems.clear()
    this.lastSampleTick = -999
  }

  dispose(): void {
    this.abort.abort()
  }

  startMatchWaves(
    plan: MatchAssetPlan,
    hooks: {
      ensureAuthored: (key: AuthoredUnitKey) => void
      onProgress?: (loaded: number, total: number, done: boolean) => void
    },
  ): void {
    this.reset()
    const signal = this.abort.signal

    // Immediately warm authored infantry micro-mip rigs in background
    for (const key of plan.optimalAuthoredKeys) {
      hooks.ensureAuthored(key)
    }

    // Wave 1: All live non-death 3D meshes + micro-mips of participating races (concurrency 2)
    // Wave 2: Quiet idle sweep of HD flipbooks, voices & casualty death rigs (concurrency 1)
    void (async () => {
      await runtimeAssetLoader.preloadGroup(plan.liveMeshWaveTargets, {
        priority: 'predictive',
        concurrency: 2,
        signal,
        onProgress: hooks.onProgress
          ? () => {
              const s = runtimeAssetLoader.inspectGroup(plan.optimalTargets)
              hooks.onProgress!(s.loadedBytes, s.totalBytes, s.doneFiles >= s.totalFiles)
            }
          : undefined,
      })
      if (signal.aborted) return
      await runtimeAssetLoader.preloadGroup(plan.optimalTargets, {
        priority: 'idle',
        concurrency: 1,
        signal,
        onProgress: hooks.onProgress
          ? snap => hooks.onProgress!(snap.loadedBytes, snap.totalBytes, snap.doneFiles >= snap.totalFiles)
          : undefined,
      })
      if (!signal.aborted) hooks.onProgress?.(1, 1, true)
    })().catch(() => {})
  }

  observeFrame(
    frame: Frame,
    voiceLang: VoiceLang,
    skinMode: SkinMode,
    hooks: {
      ensureAuthored: (key: AuthoredUnitKey) => void
      prewarmSc2Kind: (kind: string, team: number) => void
    },
  ): void {
    // Sample every 20 ticks (1.0 second at 20 Hz)
    if (frame.tick >= this.lastSampleTick && frame.tick - this.lastSampleTick < 20) return
    this.lastSampleTick = frame.tick

    const urgentPacks: string[] = []
    const enqueueStem = (stem: string, includeDeath: boolean, team: number) => {
      const key = `${stem}:${includeDeath ? 'full' : 'live'}`
      if (this.seenUnitStems.has(key)) return
      this.seenUnitStems.add(key)

      if (skinMode === 'custom') {
        if (stem === 'marine') hooks.ensureAuthored('marine')
        else if (stem === 'firebat') hooks.ensureAuthored('firebat')
        else if (stem === 'medic') hooks.ensureAuthored('medic')
        else if (stem === 'reaper') hooks.ensureAuthored('reaper')
        else if (stem === 'scv') hooks.ensureAuthored('scv')
      }

      urgentPacks.push(`presentation/sc2/packs/model-${stem}.js`)
      urgentPacks.push(`presentation/sc2/packs/voice-${voiceLang}-${stem}.js`)
      if (includeDeath) {
        urgentPacks.push(`presentation/sc2/packs/model-${stem}_death.js`)
      }
      hooks.prewarmSc2Kind('sc2_' + stem, team)
    }

    for (const e of frame.entities) {
      // Signal 1: Building foundation placed or enemy structure scouted -> 30-50s early unlock prefetch!
      const unlocked = TECH_BUILDING_UNLOCKS[e.kind]
      if (unlocked && !this.seenTechStructures.has(e.kind)) {
        this.seenTechStructures.add(e.kind)
        for (const stem of unlocked) enqueueStem(stem, false, e.team)
      }

      // Signal 2: Active production queue or unit morph -> 12-25s urgent prefetch incl. voice & death!
      const queue = (e as {queue?: ReadonlyArray<{kind?: string}>}).queue
      if (Array.isArray(queue)) {
        for (const item of queue) {
          if (typeof item?.kind === 'string') {
            const stem = item.kind.startsWith('sc2_') ? item.kind.slice(4) : item.kind
            enqueueStem(stem, true, e.team)
          }
        }
      }
      if (typeof e.morphTarget === 'string' && e.morphTarget.length > 0) {
        const stem = e.morphTarget.startsWith('sc2_') ? e.morphTarget.slice(4) : e.morphTarget
        enqueueStem(stem, true, e.team)
      }
    }

    const validUrgent = filterExisting(urgentPacks).filter(f => !runtimeAssetLoader.isLoaded(f))
    if (validUrgent.length > 0) {
      void runtimeAssetLoader.preloadGroup(validUrgent, {
        priority: 'predictive',
        concurrency: 3,
        signal: this.abort.signal,
      }).catch(() => {})
    }
  }
}
