// Logical 5-tier asset pack planner supporting Mode 2 (Default Full Faction Preload)
// and Mode 1 (Streaming Playable-Mark Early Entry).
import type {AiProfile, DebugInfantry, MapId, RosterMode, Sc2Race, Scenario, SkinMode, VoiceLang} from '../domain/shared.ts'
import {runtimeAssetLoader} from './chunk-loader.ts'

export type AssetLoadMode = 'full' | 'stream'
export type AuthoredUnitKey = 'firebat' | 'marine' | 'scv' | 'medic' | 'reaper'

const LOAD_MODE_STORAGE_KEY = 'sc3.assetLoadMode'

export function readStoredAssetLoadMode(urlOverride?: string | null): AssetLoadMode {
  if (urlOverride === 'stream' || urlOverride === 'full') return urlOverride
  try {
    const saved = localStorage.getItem(LOAD_MODE_STORAGE_KEY)
    if (saved === 'stream' || saved === 'full') return saved
  } catch { /* restricted storage */ }
  return 'full'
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

const ZERG_PACK_PATTERN = /(?:model|placement|voice-(?:zh|en))-(?:hatchery|lair|hive|spawning_pool|roach|hydralisk|mutalisk|zergling|baneling|ultralisk|queen|drone|overlord|overseer|corruptor|brood_lord|infestor|infestation|viper|swarm_host|lurker|ravager|spine_crawler|spore_crawler|nydus|extractor|evolution_chamber|spire|greater_spire|creep_tumor|larva|egg|cocoon|broodling|locust|zerg)/i

const PROTOSS_PACK_PATTERN = /(?:model|placement|voice-(?:zh|en))-(?:nexus|pylon|gateway|warp_gate|cybernetics|forge|photon_cannon|shield_battery|twilight|templar|dark_shrine|stargate|robotics|fleet_beacon|probe|zealot|stalker|sentry|adept|high_templar|dark_templar|archon|immortal|colossus|disruptor|observer|warp_prism|phoenix|void_ray|oracle|carrier|tempest|mothership|interceptor|assimilator|protoss)/i

const STORYMODE_HERO_PATTERN = /model-sm(?:_|x\d_)/i

function classifyPackRace(file: string): Sc2Race | 'common' | 'ignore' {
  if (STORYMODE_HERO_PATTERN.test(file) || file.includes('faultline-03-diorama')) return 'ignore'
  if (file.startsWith('presentation/sc2/packs/shared-tex-')) return 'ignore' // pulled automatically via GLB dep graph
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

  // Opening field resources & UI click SFX for tick=0 readiness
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
    // Legacy industrial procedural rigs require 0 external GLB packs
  } else {
    // SC2 3-race scenario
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
          for (const k of ['scv', 'marine', 'firebat', 'medic'] as const) {
            optimalAuthored.add(k)
          }
          if (!input.quickSandbox || input.previewDrop === 'sc2_reaper') {
            optimalAuthored.add('reaper')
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

  const optimal = new Set<string>(playable)
  for (const p of [
    'presentation/sc2/packs/building-splats.js',
    'presentation/sc2/packs/vfx-terran.js',
    'presentation/sc2/packs/sfx-terran.js',
  ]) optimal.add(p)
  for (const k of optimalAuthored) optimal.add(AUTHORED_PACK_BY_KEY[k])

  const {allLazyFiles} = runtimeAssetLoader.getCacheSummary()
  const wrongVoicePrefix = `presentation/sc2/packs/voice-${input.voiceLang === 'zh' ? 'en' : 'zh'}-`

  if (input.quickSandbox && input.scenario === 'sc2') {
    // Quick-Start micro-pack (~25-30 MiB Gzip): fast starter kit for immediate hands-on combat
    const quickStems = input.playerRace === 'terran'
      ? ['scv', 'marine', 'firebat', 'medic', 'marauder', 'command_center', 'orbital_command',
         'supply_depot', 'supply_depot_lowered', 'refinery', 'barracks', 'bunker', 'engineering_bay',
         'missile_turret', 'tech_lab', 'reactor', 'terran_build']
      : input.playerRace === 'zerg'
      ? ['drone', 'overlord', 'larva', 'egg', 'zergling', 'baneling', 'queen', 'roach',
         'hatchery', 'spawning_pool', 'extractor', 'evolution_chamber', 'spine_crawler', 'creep_tumor', 'zerg_build']
      : ['probe', 'zealot', 'stalker', 'sentry', 'adept', 'nexus', 'pylon', 'gateway', 'warp_gate',
         'assimilator', 'cybernetics_core', 'forge', 'photon_cannon', 'shield_battery', 'protoss_build']

    optimal.add('presentation/sc2/packs/building-death-vfx.js')
    optimal.add('presentation/effects/packs/flipbooks-explosion-01.js')
    optimal.add('presentation/effects/packs/flipbooks-fire-smoke-01.js')
    for (const stem of quickStems) {
      optimal.add(`presentation/sc2/packs/model-${stem}.js`)
      optimal.add(`presentation/sc2/packs/model-${stem}_death.js`)
      optimal.add(`presentation/sc2/packs/voice-${input.voiceLang}-${stem}.js`)
    }
  } else if (input.scenario === 'sc2') {
    // Full Faction Pack (Mode 2 Default): 100% of participating races' tech trees, deaths, VFX & active-language voices
    for (const file of allLazyFiles) {
      if (file.startsWith(wrongVoicePrefix)) continue
      if (file.startsWith('presentation/effects/packs/')) {
        optimal.add(file)
        continue
      }
      const cls = classifyPackRace(file)
      if (cls === 'common' || (cls !== 'ignore' && racesSet.has(cls))) {
        optimal.add(file)
      }
    }
  } else {
    // Classic / Training scenario optimal set
    optimal.add('presentation/effects/packs/flipbooks-explosion-01.js')
    optimal.add('presentation/effects/packs/flipbooks-fire-smoke-01.js')
  }

  return {
    playableTargets: filterExisting(playable),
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
  for (const file of allLazyFiles) {
    if (file.startsWith(wrongVoicePrefix)) continue
    targets.add(file)
  }
  return filterExisting(targets)
}
