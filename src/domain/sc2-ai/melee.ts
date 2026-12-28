// PLACEHOLDER_SC2: Strategic Melee AI (multi-base economy, full T1-T3 tech tree, upgrades, InitCounters
// composition adaptation, detection response, and Gather/Attack/Defend/Retreat wave state machine)
// ported from StarCraft II (3.1.4 LotV) MeleeAI.galaxy, MeleeWaveAI.galaxy, Terran.galaxy, Zerg.galaxy & Protoss.galaxy.
import { detAtan2, detCos, detHypot, detSin } from '../../units/det-math.ts'
import { Actor } from '../actor.ts'
import { distance, type Disk } from '../path.ts'
import type { Sc2Engine } from '../sc2-economy.ts'
import {
  D, HZ, isGasExtractorKind, isInSc2PowerMatrix, isOnSc2Creep,
  mapLayout, mapSize, military, siteAllowed,
  type Kind, type Pos,
} from '../shared.ts'
import type { World } from '../world.ts'
import {
  SC2_TERRAN_STATS, SC2_UPGRADES,
  isSc2WorkerKind, sc2PrereqMet,
  type Sc2Race, type Sc2TerranKind,
} from '../../units/sc2-terran.ts'
import {
  SC2_AI_CONFIG, attrsOf, clampToMap, collectOwnedReadyKinds,
  isArmedThreat, unitCombatValue,
} from './config.ts'

const ADDON_DX = 84
const ADDON_DY = 14

type WaveState = 'gather' | 'attack' | 'retreat'

interface SeenEnemyRecord {
  kind: Kind
  flying: boolean
  tick: number
}

interface CounterEntry {
  readonly enemy: Kind
  readonly primary: Sc2TerranKind
  readonly primaryRatio: number
  readonly secondary?: Sc2TerranKind
  readonly secondaryRatio?: number
}

/**
 * Ported from `InitCounters` in `mods/void.sc2mod/base.sc2data/triggerlibs/{terran,zerg,protoss}/*.galaxy` (L19-73).
 */
const COUNTER_TABLES: Readonly<Record<Sc2Race, readonly CounterEntry[]>> = {
  wc_human: [], wc_orc: [], wc_undead: [], wc_nightelf: [],
  terran: [
    // vs Protoss
    {enemy: 'sc2_zealot', primary: 'sc2_marauder', primaryRatio: 0.8, secondary: 'sc2_hellbat', secondaryRatio: 0.6},
    {enemy: 'sc2_stalker', primary: 'sc2_marauder', primaryRatio: 1.0, secondary: 'sc2_siege_tank', secondaryRatio: 0.25},
    {enemy: 'sc2_sentry', primary: 'sc2_marauder', primaryRatio: 1.0},
    {enemy: 'sc2_adept', primary: 'sc2_marauder', primaryRatio: 1.0},
    {enemy: 'sc2_high_templar', primary: 'sc2_ghost', primaryRatio: 1.0, secondary: 'sc2_marauder', secondaryRatio: 1.0},
    {enemy: 'sc2_dark_templar', primary: 'sc2_marauder', primaryRatio: 1.5, secondary: 'sc2_raven', secondaryRatio: 0.4},
    {enemy: 'sc2_archon', primary: 'sc2_ghost', primaryRatio: 1.0, secondary: 'sc2_marauder', secondaryRatio: 1.5},
    {enemy: 'sc2_immortal', primary: 'sc2_marine', primaryRatio: 3.5, secondary: 'sc2_ghost', secondaryRatio: 0.8},
    {enemy: 'sc2_colossus', primary: 'sc2_viking_fighter', primaryRatio: 3.0, secondary: 'sc2_siege_tank', secondaryRatio: 1.5},
    {enemy: 'sc2_disruptor', primary: 'sc2_liberator', primaryRatio: 1.0, secondary: 'sc2_marauder', secondaryRatio: 1.5},
    {enemy: 'sc2_phoenix', primary: 'sc2_marine', primaryRatio: 2.0},
    {enemy: 'sc2_void_ray', primary: 'sc2_viking_fighter', primaryRatio: 1.5, secondary: 'sc2_marine', secondaryRatio: 2.0},
    {enemy: 'sc2_oracle', primary: 'sc2_viking_fighter', primaryRatio: 1.0, secondary: 'sc2_marine', secondaryRatio: 1.5},
    {enemy: 'sc2_tempest', primary: 'sc2_viking_fighter', primaryRatio: 2.5},
    {enemy: 'sc2_carrier', primary: 'sc2_viking_fighter', primaryRatio: 3.0, secondary: 'sc2_battlecruiser', secondaryRatio: 0.6},
    {enemy: 'sc2_mothership', primary: 'sc2_viking_fighter', primaryRatio: 4.0, secondary: 'sc2_raven', secondaryRatio: 0.5},
    // vs Terran
    {enemy: 'sc2_marine', primary: 'sc2_siege_tank', primaryRatio: 0.25, secondary: 'sc2_marine', secondaryRatio: 1.0},
    {enemy: 'firebat', primary: 'sc2_marauder', primaryRatio: 1.2, secondary: 'sc2_siege_tank', secondaryRatio: 0.3},
    {enemy: 'sc2_firebat', primary: 'sc2_marauder', primaryRatio: 1.0},
    {enemy: 'sc2_marauder', primary: 'sc2_marauder', primaryRatio: 1.0, secondary: 'sc2_siege_tank', secondaryRatio: 0.3},
    {enemy: 'sc2_siege_tank', primary: 'sc2_siege_tank', primaryRatio: 1.0, secondary: 'sc2_liberator', secondaryRatio: 0.8},
    {enemy: 'sc2_siege_tank_sieged', primary: 'sc2_liberator', primaryRatio: 1.0, secondary: 'sc2_banshee', secondaryRatio: 0.8},
    {enemy: 'sc2_thor', primary: 'sc2_marauder', primaryRatio: 3.5, secondary: 'sc2_battlecruiser', secondaryRatio: 0.5},
    {enemy: 'sc2_banshee', primary: 'sc2_viking_fighter', primaryRatio: 1.0, secondary: 'sc2_raven', secondaryRatio: 0.4},
    {enemy: 'sc2_liberator', primary: 'sc2_viking_fighter', primaryRatio: 1.2},
    {enemy: 'sc2_liberator_ag', primary: 'sc2_viking_fighter', primaryRatio: 1.5},
    {enemy: 'sc2_battlecruiser', primary: 'sc2_viking_fighter', primaryRatio: 2.5},
    // vs Zerg
    {enemy: 'sc2_zergling', primary: 'sc2_hellion', primaryRatio: 0.35, secondary: 'sc2_marine', secondaryRatio: 0.6},
    {enemy: 'sc2_baneling', primary: 'sc2_marauder', primaryRatio: 0.5, secondary: 'sc2_siege_tank', secondaryRatio: 0.25},
    {enemy: 'sc2_roach', primary: 'sc2_marauder', primaryRatio: 0.9, secondary: 'sc2_siege_tank', secondaryRatio: 0.3},
    {enemy: 'sc2_ravager', primary: 'sc2_marauder', primaryRatio: 1.0, secondary: 'sc2_siege_tank', secondaryRatio: 0.3},
    {enemy: 'sc2_hydralisk', primary: 'sc2_siege_tank', primaryRatio: 0.4, secondary: 'sc2_marine', secondaryRatio: 1.8},
    {enemy: 'sc2_lurker', primary: 'sc2_siege_tank', primaryRatio: 0.8, secondary: 'sc2_raven', secondaryRatio: 0.4},
    {enemy: 'sc2_lurker_burrowed', primary: 'sc2_siege_tank', primaryRatio: 0.8, secondary: 'sc2_raven', secondaryRatio: 0.5},
    {enemy: 'sc2_mutalisk', primary: 'sc2_marine', primaryRatio: 1.6, secondary: 'sc2_thor', secondaryRatio: 0.35},
    {enemy: 'sc2_corruptor', primary: 'sc2_marine', primaryRatio: 1.2, secondary: 'sc2_viking_fighter', secondaryRatio: 0.8},
    {enemy: 'sc2_infestor', primary: 'sc2_ghost', primaryRatio: 0.8, secondary: 'sc2_siege_tank', secondaryRatio: 0.5},
    {enemy: 'sc2_viper', primary: 'sc2_viking_fighter', primaryRatio: 1.2, secondary: 'sc2_ghost', secondaryRatio: 0.8},
    {enemy: 'sc2_ultralisk', primary: 'sc2_thor', primaryRatio: 1.0, secondary: 'sc2_liberator', secondaryRatio: 1.2},
    {enemy: 'sc2_brood_lord', primary: 'sc2_viking_fighter', primaryRatio: 2.2},
  ],
  zerg: [
    // vs Terran
    {enemy: 'sc2_marine', primary: 'sc2_baneling', primaryRatio: 0.65, secondary: 'sc2_hydralisk', secondaryRatio: 0.5},
    {enemy: 'firebat', primary: 'sc2_roach', primaryRatio: 1.2, secondary: 'sc2_ravager', secondaryRatio: 0.4},
    {enemy: 'sc2_firebat', primary: 'sc2_roach', primaryRatio: 1.0},
    {enemy: 'sc2_marauder', primary: 'sc2_zergling', primaryRatio: 2.5, secondary: 'sc2_hydralisk', secondaryRatio: 0.8},
    {enemy: 'sc2_hellion', primary: 'sc2_roach', primaryRatio: 0.7},
    {enemy: 'sc2_hellbat', primary: 'sc2_roach', primaryRatio: 0.9, secondary: 'sc2_baneling', secondaryRatio: 0.6},
    {enemy: 'sc2_siege_tank', primary: 'sc2_zergling', primaryRatio: 4.0, secondary: 'sc2_ravager', secondaryRatio: 0.8},
    {enemy: 'sc2_siege_tank_sieged', primary: 'sc2_ravager', primaryRatio: 1.0, secondary: 'sc2_viper', secondaryRatio: 0.35},
    {enemy: 'sc2_thor', primary: 'sc2_zergling', primaryRatio: 5.0, secondary: 'sc2_lurker', secondaryRatio: 0.8},
    {enemy: 'sc2_viking_fighter', primary: 'sc2_mutalisk', primaryRatio: 1.1, secondary: 'sc2_hydralisk', secondaryRatio: 1.0},
    {enemy: 'sc2_banshee', primary: 'sc2_mutalisk', primaryRatio: 1.0, secondary: 'sc2_hydralisk', secondaryRatio: 1.0},
    {enemy: 'sc2_liberator', primary: 'sc2_corruptor', primaryRatio: 1.0, secondary: 'sc2_ravager', secondaryRatio: 0.7},
    {enemy: 'sc2_liberator_ag', primary: 'sc2_corruptor', primaryRatio: 1.0, secondary: 'sc2_ravager', secondaryRatio: 0.9},
    {enemy: 'sc2_battlecruiser', primary: 'sc2_corruptor', primaryRatio: 2.2},
    // vs Protoss
    {enemy: 'sc2_zealot', primary: 'sc2_roach', primaryRatio: 1.1, secondary: 'sc2_lurker', secondaryRatio: 0.3},
    {enemy: 'sc2_stalker', primary: 'sc2_zergling', primaryRatio: 2.8, secondary: 'sc2_hydralisk', secondaryRatio: 0.8},
    {enemy: 'sc2_adept', primary: 'sc2_roach', primaryRatio: 1.0},
    {enemy: 'sc2_immortal', primary: 'sc2_zergling', primaryRatio: 5.0, secondary: 'sc2_hydralisk', secondaryRatio: 1.8},
    {enemy: 'sc2_colossus', primary: 'sc2_corruptor', primaryRatio: 2.5, secondary: 'sc2_viper', secondaryRatio: 0.4},
    {enemy: 'sc2_archon', primary: 'sc2_hydralisk', primaryRatio: 1.8, secondary: 'sc2_ultralisk', secondaryRatio: 0.7},
    {enemy: 'sc2_high_templar', primary: 'sc2_roach', primaryRatio: 1.2, secondary: 'sc2_ultralisk', secondaryRatio: 0.4},
    {enemy: 'sc2_disruptor', primary: 'sc2_mutalisk', primaryRatio: 1.5, secondary: 'sc2_zergling', secondaryRatio: 3.0},
    {enemy: 'sc2_void_ray', primary: 'sc2_hydralisk', primaryRatio: 1.8, secondary: 'sc2_mutalisk', secondaryRatio: 1.5},
    {enemy: 'sc2_carrier', primary: 'sc2_corruptor', primaryRatio: 2.2, secondary: 'sc2_viper', secondaryRatio: 0.35},
    // vs Zerg
    {enemy: 'sc2_zergling', primary: 'sc2_baneling', primaryRatio: 0.35, secondary: 'sc2_roach', secondaryRatio: 0.4},
    {enemy: 'sc2_roach', primary: 'sc2_roach', primaryRatio: 1.0, secondary: 'sc2_ravager', secondaryRatio: 0.4},
    {enemy: 'sc2_hydralisk', primary: 'sc2_hydralisk', primaryRatio: 1.0, secondary: 'sc2_lurker', secondaryRatio: 0.35},
    {enemy: 'sc2_mutalisk', primary: 'sc2_hydralisk', primaryRatio: 1.2, secondary: 'sc2_infestor', secondaryRatio: 0.3},
    {enemy: 'sc2_ultralisk', primary: 'sc2_mutalisk', primaryRatio: 2.0, secondary: 'sc2_lurker', secondaryRatio: 0.8},
  ],
  protoss: [
    // vs Terran
    {enemy: 'sc2_marine', primary: 'sc2_zealot', primaryRatio: 0.5, secondary: 'sc2_colossus', secondaryRatio: 0.14},
    {enemy: 'firebat', primary: 'sc2_stalker', primaryRatio: 1.1, secondary: 'sc2_immortal', secondaryRatio: 0.35},
    {enemy: 'sc2_firebat', primary: 'sc2_stalker', primaryRatio: 1.0},
    {enemy: 'sc2_marauder', primary: 'sc2_immortal', primaryRatio: 0.45, secondary: 'sc2_zealot', secondaryRatio: 1.0},
    {enemy: 'sc2_siege_tank', primary: 'sc2_immortal', primaryRatio: 0.65, secondary: 'sc2_zealot', secondaryRatio: 1.2},
    {enemy: 'sc2_siege_tank_sieged', primary: 'sc2_immortal', primaryRatio: 0.7, secondary: 'sc2_void_ray', secondaryRatio: 0.6},
    {enemy: 'sc2_thor', primary: 'sc2_immortal', primaryRatio: 1.2, secondary: 'sc2_zealot', secondaryRatio: 3.0},
    {enemy: 'sc2_banshee', primary: 'sc2_stalker', primaryRatio: 1.4, secondary: 'sc2_phoenix', secondaryRatio: 0.8},
    {enemy: 'sc2_liberator', primary: 'sc2_stalker', primaryRatio: 1.4, secondary: 'sc2_void_ray', secondaryRatio: 0.8},
    {enemy: 'sc2_liberator_ag', primary: 'sc2_stalker', primaryRatio: 1.5, secondary: 'sc2_tempest', secondaryRatio: 0.5},
    {enemy: 'sc2_battlecruiser', primary: 'sc2_void_ray', primaryRatio: 1.8, secondary: 'sc2_tempest', secondaryRatio: 0.8},
    // vs Zerg
    {enemy: 'sc2_zergling', primary: 'sc2_zealot', primaryRatio: 0.35, secondary: 'sc2_adept', secondaryRatio: 0.3},
    {enemy: 'sc2_baneling', primary: 'sc2_stalker', primaryRatio: 0.5, secondary: 'sc2_immortal', secondaryRatio: 0.25},
    {enemy: 'sc2_roach', primary: 'sc2_immortal', primaryRatio: 0.35, secondary: 'sc2_stalker', secondaryRatio: 0.8},
    {enemy: 'sc2_ravager', primary: 'sc2_immortal', primaryRatio: 0.4, secondary: 'sc2_zealot', secondaryRatio: 1.0},
    {enemy: 'sc2_hydralisk', primary: 'sc2_colossus', primaryRatio: 0.25, secondary: 'sc2_high_templar', secondaryRatio: 0.35},
    {enemy: 'sc2_lurker', primary: 'sc2_immortal', primaryRatio: 0.6, secondary: 'sc2_disruptor', secondaryRatio: 0.5},
    {enemy: 'sc2_lurker_burrowed', primary: 'sc2_disruptor', primaryRatio: 0.6, secondary: 'sc2_observer', secondaryRatio: 0.3},
    {enemy: 'sc2_mutalisk', primary: 'sc2_phoenix', primaryRatio: 0.9, secondary: 'sc2_stalker', secondaryRatio: 1.0},
    {enemy: 'sc2_corruptor', primary: 'sc2_stalker', primaryRatio: 1.0, secondary: 'sc2_void_ray', secondaryRatio: 0.7},
    {enemy: 'sc2_ultralisk', primary: 'sc2_immortal', primaryRatio: 1.3},
    {enemy: 'sc2_brood_lord', primary: 'sc2_void_ray', primaryRatio: 1.2, secondary: 'sc2_tempest', secondaryRatio: 0.7},
    // vs Protoss
    {enemy: 'sc2_zealot', primary: 'sc2_adept', primaryRatio: 1.0, secondary: 'sc2_colossus', secondaryRatio: 0.2},
    {enemy: 'sc2_stalker', primary: 'sc2_immortal', primaryRatio: 0.4, secondary: 'sc2_stalker', secondaryRatio: 1.0},
    {enemy: 'sc2_immortal', primary: 'sc2_zealot', primaryRatio: 2.0, secondary: 'sc2_void_ray', secondaryRatio: 0.5},
    {enemy: 'sc2_colossus', primary: 'sc2_immortal', primaryRatio: 1.0, secondary: 'sc2_tempest', secondaryRatio: 0.6},
    {enemy: 'sc2_void_ray', primary: 'sc2_stalker', primaryRatio: 1.5, secondary: 'sc2_phoenix', secondaryRatio: 1.0},
    {enemy: 'sc2_carrier', primary: 'sc2_void_ray', primaryRatio: 1.8, secondary: 'sc2_tempest', secondaryRatio: 1.0},
  ],
}

function isTownHallKind(kind: Kind): boolean {
  return kind === 'sc2_command_center' || kind === 'sc2_orbital_command' || kind === 'sc2_planetary_fortress' ||
    kind === 'sc2_hatchery' || kind === 'sc2_lair' || kind === 'sc2_hive' ||
    kind === 'sc2_nexus'
}

function isMobileDetectorKind(kind: Kind): boolean {
  return kind === 'sc2_raven' || kind === 'sc2_overseer' || kind === 'sc2_observer'
}

function isPureEscortKind(kind: Kind): boolean {
  return isMobileDetectorKind(kind) || kind === 'sc2_medivac' || kind === 'medic'
}

function isGroundProductionStructure(kind: Kind): boolean {
  return kind === 'sc2_barracks' || kind === 'sc2_factory' ||
    kind === 'sc2_gateway' || kind === 'sc2_warpgate' || kind === 'sc2_robotics_facility'
}

function canAttachTerranAddon(kind: Kind): boolean {
  return kind === 'sc2_barracks' || kind === 'sc2_factory' || kind === 'sc2_starport'
}

function pointToSegmentDist(p: Pos, a: Pos, b: Pos): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len2 = dx * dx + dy * dy
  if (len2 <= 1) return detHypot(p.x - a.x, p.y - a.y)
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2))
  return detHypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t))
}

function pointToPolylineDist(p: Pos, pts: readonly Pos[], maxPrefixLen = Infinity): number {
  if (pts.length === 0) return Infinity
  if (pts.length === 1) return detHypot(p.x - pts[0].x, p.y - pts[0].y)
  let best = Infinity
  let walked = 0
  for (let i = 0; i < pts.length - 1 && walked < maxPrefixLen; i++) {
    const a = pts[i]
    const b = pts[i + 1]
    const segLen = detHypot(b.x - a.x, b.y - a.y)
    if (segLen <= 0.5) continue
    let end = b
    if (walked + segLen > maxPrefixLen) {
      const ratio = (maxPrefixLen - walked) / segLen
      end = {x: a.x + (b.x - a.x) * ratio, y: a.y + (b.y - a.y) * ratio}
    }
    const d = pointToSegmentDist(p, a, end)
    if (d < best) best = d
    walked += segLen
  }
  return best
}

function polylineLength(start: Pos, route: readonly Pos[]): number {
  let len = 0
  let cur = start
  for (let i = 0; i < route.length; i++) {
    len += detHypot(route[i].x - cur.x, route[i].y - cur.y)
    cur = route[i]
  }
  return len
}

// Sweep 24 angles (15° increments) starting on the left/right flanks (±60°..±120°)
// so buildings naturally line the sides of the base plaza instead of plugging the front exit (0°) or rear mineral line (π).
const FLANK_FIRST_ANGLE_OFFSETS: readonly number[] = Object.freeze([
  5, -5, 6, -6, 4, -4, 7, -7, 3, -3, 8, -8,
  9, -9, 2, -2, 10, -10, 1, -1, 11, -11, 0, 12,
].map(step => (step * Math.PI) / 12))

export class Sc2MeleeAI {
  private waveState: WaveState = 'gather'
  private wavesLaunched = 0
  private nextWaveSec: number = SC2_AI_CONFIG.firstAttackSec
  private retreatUntilSec = 0
  private startTick = 0
  private hasStarted = false
  aggressiveMode = false
  private readonly attackSquad = new Set<number>()
  private readonly gmSpawnedIds = new Set<number>()

  private scoutId?: number
  private scoutCursor = 0
  private huntCursor = 0
  private expandWorkerId?: number
  private expandTarget?: Pos
  private readonly blockedExpandSpots: Array<{x: number; y: number; untilTick: number}> = []

  private readonly knownEnemyBuildings = new Map<number, Pos>()
  private readonly seenEnemyUnits = new Map<number, SeenEnemyRecord>()
  enemyHasAir = false
  enemyCloakDanger = false

  get currentWaveState(): WaveState { return this.waveState }
  get activeSquadSize(): number { return this.attackSquad.size }
  get knownBuildingCount(): number { return this.knownEnemyBuildings.size }

  registerGmSpawn(id: number): void {
    this.gmSpawnedIds.add(id)
  }

  private aiSec(world: World): number {
    return Math.max(0, Math.floor((world.tick - this.startTick) / HZ))
  }

  activateAt(nowTick: number, aggressive = false): void {
    this.aggressiveMode = aggressive
    if (!this.hasStarted) {
      this.hasStarted = true
      this.startTick = nowTick
      this.nextWaveSec = aggressive ? 32 : SC2_AI_CONFIG.firstAttackSec
    } else if (aggressive) {
      const elapsed = Math.max(0, Math.floor((nowTick - this.startTick) / HZ))
      this.nextWaveSec = Math.min(this.nextWaveSec, elapsed + 18)
    }
  }

  forceAttack(world: World, engine: Sc2Engine, team: number = 1): void {
    this.updateIntel(world, team)
    const t = this.aiSec(world)
    const own = world.actors.filter(e => e.team === team && e.hp > 0 && e.garrisonId === undefined)
    const army = own.filter(u => u.ready && military(u))
    if (!army.length) return
    this.scoutId = undefined
    this.attackSquad.clear()
    for (const u of army) this.attackSquad.add(u.id)
    this.waveState = 'attack'
    this.wavesLaunched++
    this.nextWaveSec = t + 36
    const fighters = army.filter(u => !isPureEscortKind(u.kind))
    const ref = fighters.length ? fighters : army
    const centroid = {
      x: ref.reduce((s, u) => s + u.x, 0) / ref.length,
      y: ref.reduce((s, u) => s + u.y, 0) / ref.length,
    }
    const goal = this.selectAttackObjective(world, team, centroid)
    const ids = fighters.filter(u => !this.isUnitPinnedOrBusyFighting(u)).map(u => u.id)
    if (ids.length > 0) engine.issue({action: 'advance', x: goal.x, y: goal.y, ids}, team)
    this.escortSupportUnits(engine, team, army, goal)
  }

  forceRetreat(world: World, engine: Sc2Engine, team: number = 1): void {
    const t = this.aiSec(world)
    const own = world.actors.filter(e => e.team === team && e.hp > 0 && e.garrisonId === undefined)
    const townHalls = own.filter(e => isTownHallKind(e.kind) && e.ready && !e.flying)
    const gatherPoint = townHalls.length ? this.computeGatherPoint(world, townHalls, team) : mapLayout(world.map).homes[team]
    const army = own.filter(u => u.ready && military(u))
    if (!army.length || !gatherPoint) return
    this.attackSquad.clear()
    for (const u of army) this.attackSquad.add(u.id)
    this.waveState = 'retreat'
    this.retreatUntilSec = t + 14
    this.nextWaveSec = Math.max(this.nextWaveSec, t + 24)
    this.stepWave(world, engine, team, own, gatherPoint, t)
  }

  think(world: World, engine: Sc2Engine, team: number = 1): void {
    if (!this.hasStarted) this.activateAt(world.tick, this.aggressiveMode)
    const t = this.aiSec(world)
    const race = world.teamRaces[team] ?? 'terran'
    const own = world.actors.filter(e => e.team === team && e.hp > 0 && e.garrisonId === undefined)
    if (!own.length) return

    // 1. Fog-honest reconnaissance & enemy composition memory
    this.updateIntel(world, team)

    const townHalls = own.filter(e => isTownHallKind(e.kind) && e.ready && !e.flying)
    if (!townHalls.length) {
      // No completed town hall left: all surviving forces attack last known target
      this.stepWave(world, engine, team, own, undefined, t)
      return
    }
    const home = townHalls[0]
    const gatherPoint = this.computeGatherPoint(world, townHalls, team)

    // 2. Rally points, idle worker recovery, base worker balance & natural expansion
    this.maintainEconomyAndExpansions(world, engine, team, race, own, townHalls, gatherPoint, t)

    // 3. Race-specific tech tree, structures, upgrades & counter-weighted unit production
    const ownedReady = collectOwnedReadyKinds(world, team)
    const counterWeights = this.computeCounterDesires(race, own)
    if (race === 'zerg') {
      this.stepZergMacro(world, engine, team, own, townHalls, home, ownedReady, counterWeights, t)
    } else if (race === 'protoss') {
      this.stepProtossMacro(world, engine, team, own, townHalls, home, ownedReady, counterWeights, t)
    } else {
      this.stepTerranMacro(world, engine, team, own, townHalls, home, ownedReady, counterWeights, t)
    }

    // 4. Scouting & 4-State Wave Machine (Defend -> Retreat -> Gather -> Attack)
    this.maintainScout(world, engine, team, own, t)
    this.stepWave(world, engine, team, own, gatherPoint, t)
  }

  // ============================================================================
  //  1. FOG-HONEST INTEL & COUNTER WEIGHTS
  // ============================================================================

  private updateIntel(world: World, team: number): void {
    const now = world.tick

    for (const a of world.actors) {
      if (!world.isEnemy(team, a.team) || a.hp <= 0 || a.garrisonId !== undefined) continue
      if (!world.sees(team, a)) continue
      if (world.isCustomGhost(a) && !world.isDetected(team, a)) continue

      if (
        a.cloaked || a.burrowed || a.fieldCloakTicks > 0 ||
        a.kind === 'sc2_dark_shrine' || a.kind === 'sc2_dark_templar' ||
        a.kind === 'sc2_ghost_academy' || a.kind === 'sc2_ghost' ||
        a.kind === 'sc2_banshee' || a.kind === 'sc2_lurker_den' ||
        a.kind === 'sc2_lurker' || a.kind === 'sc2_lurker_burrowed' ||
        a.kind === 'sc2_widow_mine' || a.kind === 'sc2_mothership'
      ) {
        this.enemyCloakDanger = true
      }

      if (D[a.kind].building) {
        if (a.kind !== 'sc2_creep_tumor' && a.kind !== 'sc2_auto_turret') {
          this.knownEnemyBuildings.set(a.id, {x: a.x, y: a.y})
        }
      } else if (world.canTarget(team, a) && military(a)) {
        this.seenEnemyUnits.set(a.id, {kind: a.kind, flying: a.flying, tick: now})
      }
    }

    // Clear destroyed/relocated enemy buildings once our units have vision of their last known spot
    for (const [id, pos] of this.knownEnemyBuildings) {
      if (!world.sees(team, pos)) continue
      const stillThere = world.actors.some(
        a => a.id === id && a.hp > 0 && D[a.kind].building && distance(a, pos) <= 96,
      )
      if (!stillThere) this.knownEnemyBuildings.delete(id)
    }

    // Expire stale unit sightings older than 65s
    let anyAir = false
    for (const [id, rec] of this.seenEnemyUnits) {
      if (now - rec.tick > 65 * HZ) {
        this.seenEnemyUnits.delete(id)
      } else if (rec.flying) {
        anyAir = true
      }
    }
    this.enemyHasAir = anyAir
  }

  private computeCounterDesires(race: Sc2Race, own: readonly Actor[]): Map<Kind, number> {
    const enemyCounts = new Map<Kind, number>()
    for (const rec of this.seenEnemyUnits.values()) {
      enemyCounts.set(rec.kind, (enemyCounts.get(rec.kind) ?? 0) + 1)
    }

    const ownCounts = new Map<Kind, number>()
    for (const a of own) {
      ownCounts.set(a.kind, (ownCounts.get(a.kind) ?? 0) + 1)
      if (a.kind === 'sc2_egg' && a.eggTarget) {
        ownCounts.set(a.eggTarget, (ownCounts.get(a.eggTarget) ?? 0) + a.eggCount)
      }
      if (a.factory) {
        for (const job of a.factory.jobs) ownCounts.set(job, (ownCounts.get(job) ?? 0) + 1)
        if (a.factory.reactorJob) ownCounts.set(a.factory.reactorJob, (ownCounts.get(a.factory.reactorJob) ?? 0) + 1)
      }
    }

    const deficit = new Map<Kind, number>()
    for (const entry of COUNTER_TABLES[race]) {
      const seen = enemyCounts.get(entry.enemy) ?? 0
      if (seen <= 0) continue
      const wantPrimary = Math.ceil(seen * entry.primaryRatio)
      const curPrimary = ownCounts.get(entry.primary) ?? 0
      if (wantPrimary > curPrimary) {
        deficit.set(entry.primary, (deficit.get(entry.primary) ?? 0) + (wantPrimary - curPrimary))
      }
      if (entry.secondary && entry.secondaryRatio) {
        const wantSec = Math.ceil(seen * entry.secondaryRatio)
        const curSec = ownCounts.get(entry.secondary) ?? 0
        if (wantSec > curSec) {
          deficit.set(entry.secondary, (deficit.get(entry.secondary) ?? 0) + (wantSec - curSec))
        }
      }
    }
    return deficit
  }

  // ============================================================================
  //  2. MULTI-BASE ECONOMY, EXPANSION, RALLY & WORKER MANAGEMENT
  // ============================================================================

  private outwardMapGoal(world: World, team: number, from: Pos): Pos {
    for (const pos of this.knownEnemyBuildings.values()) {
      if (distance(from, pos) >= 420) return pos
    }
    const layout = mapLayout(world.map)
    const mySide = world.sideOf(team)
    const enemyStarts = layout.starts.filter(s => s.team !== mySide && distance(from, s) >= 420)
    if (enemyStarts.length > 0) {
      return enemyStarts.slice().sort((a, b) => distance(from, a) - distance(from, b))[0]
    }
    const enemyHome = layout.homes[1 - mySide]
    if (enemyHome && distance(from, enemyHome) >= 420) return enemyHome
    const farStart = layout.starts.slice().sort((a, b) => distance(from, b) - distance(from, a))[0]
    if (farStart && distance(from, farStart) >= 420) return farStart
    const {width, height} = mapSize(world.map)
    return {x: width * 0.5, y: height * 0.5}
  }

  private basePerimeterPoint(world: World, base: Pos, baseR: number, preferredAng: number): Pos | undefined {
    const reach = Math.max(baseR, 80) + 34
    for (let step = 0; step < 12; step++) {
      const off = (step % 2 ? 1 : -1) * Math.ceil(step / 2) * (Math.PI / 6)
      const cand = clampToMap(world, {
        x: Math.round(base.x + detCos(preferredAng + off) * reach),
        y: Math.round(base.y + detSin(preferredAng + off) * reach),
      }, 24)
      if (world.nav.clear(cand, cand)) return cand
    }
    return undefined
  }

  private computeGatherPoint(world: World, townHalls: readonly Actor[], team = 1): Pos {
    const {width, height} = mapSize(world.map)
    const center = {x: width * 0.5, y: height * 0.5}
    const frontBase = townHalls.slice().sort((a, b) => distance(a, center) - distance(b, center))[0]
    const outward = this.outwardMapGoal(world, team, frontBase)
    const ang = detAtan2(outward.y - frontBase.y, outward.x - frontBase.x)
    const nonResourceSpot = (p: Pos) =>
      world.nav.clear(p, p) &&
      !world.actors.some(
        r => r.hp > 0 && (r.kind === 'sc2_mineral' || r.kind === 'sc2_geyser' || isGasExtractorKind(r.kind)) &&
          distance(r, p) < D[r.kind].r + 52,
      )

    // Trace the real ground exit path out of the base clearing / ramp so units never rally into tree walls or back onto the Town Hall hull
    const hub = this.basePerimeterPoint(world, frontBase, D[frontBase.kind].r, ang)
    if (hub) {
      const exitRoute = world.nav.route(hub, outward)
      if (exitRoute.length > 0) {
        const poly = [hub, ...exitRoute]
        for (const targetWalk of [270, 225, 180]) {
          let acc = 0
          for (let i = 0; i < poly.length - 1; i++) {
            const a = poly[i]
            const b = poly[i + 1]
            const seg = detHypot(b.x - a.x, b.y - a.y)
            if (seg <= 1) continue
            if (acc + seg >= targetWalk) {
              const t = (targetWalk - acc) / seg
              const cand = clampToMap(world, {
                x: Math.round(a.x + (b.x - a.x) * t),
                y: Math.round(a.y + (b.y - a.y) * t),
              }, 24)
              if (distance(cand, frontBase) >= D[frontBase.kind].r + 52 && nonResourceSpot(cand)) {
                return cand
              }
              break
            }
            acc += seg
          }
        }
      }
    }

    for (const dist of [245, 195, 155]) {
      for (let step = 0; step < 16; step++) {
        const off = (step % 2 ? 1 : -1) * Math.ceil(step / 2) * (Math.PI / 8)
        const cand = clampToMap(world, {
          x: Math.round(frontBase.x + detCos(ang + off) * dist),
          y: Math.round(frontBase.y + detSin(ang + off) * dist),
        }, 24)
        if (nonResourceSpot(cand)) return cand
      }
    }
    return hub ?? {x: frontBase.x, y: frontBase.y}
  }

  private maintainEconomyAndExpansions(
    world: World,
    engine: Sc2Engine,
    team: number,
    race: Sc2Race,
    own: readonly Actor[],
    townHalls: readonly Actor[],
    gatherPoint: Pos,
    t: number,
  ): void {
    const workerKind: Kind = race === 'zerg' ? 'sc2_drone' : race === 'protoss' ? 'sc2_probe' : 'sc2_scv'
    const extractorKind: Kind = race === 'zerg' ? 'sc2_extractor' : race === 'protoss' ? 'sc2_assimilator' : 'sc2_refinery'
    const thBuildKind: Kind = race === 'zerg' ? 'sc2_hatchery' : race === 'protoss' ? 'sc2_nexus' : 'sc2_command_center'

    // 1. Keep military production rally points pointed at the forward gather staging area
    for (const b of own) {
      if (!b.ready || !b.factory) continue
      if (isTownHallKind(b.kind)) {
        if (!b.factory.rally) {
          const nearMin = world.actors
            .filter(m => m.kind === 'sc2_mineral' && m.hp > 0 && distance(m, b) < 560)
            .sort((m1, m2) => distance(m1, b) - distance(m2, b))[0]
          if (nearMin) engine.issue({action: 'rally', x: nearMin.x, y: nearMin.y, ids: [b.id]}, team)
        }
      } else if (!b.factory.rally || distance(b.factory.rally, gatherPoint) > 90) {
        engine.issue({action: 'rally', x: gatherPoint.x, y: gatherPoint.y, ids: [b.id]}, team)
      }
    }

    const workers = own.filter(e => e.kind === workerKind)
    const availWorkers = workers.filter(
      e => e.order?.action !== 'build' && e.order?.action !== 'repair' && e.id !== this.scoutId,
    )

    // 2. Re-assign idle workers & balance oversaturated bases
    for (const w of availWorkers) {
      if (!w.order && w.id !== this.expandWorkerId) {
        const bestMin = this.findBestMineralForBases(world, townHalls, w)
        if (bestMin) engine.issue({action: 'harvest', target: bestMin.id, ids: [w.id]}, team)
      }
    }
    if (townHalls.length >= 2 && t % 6 === 0) {
      const counts = townHalls.map(th => ({
        th,
        miners: availWorkers.filter(w => w.order?.action === 'harvest' && distance(w, th) < 520),
        patches: world.actors.filter(m => m.kind === 'sc2_mineral' && m.hp > 50 && distance(m, th) < 560),
      }))
      const over = counts.find(c => c.miners.length > Math.max(12, c.patches.length * 2))
      const under = counts.find(c => c.patches.length >= 3 && c.miners.length < Math.min(12, c.patches.length * 2 - 2))
      if (over && under && over.miners[0] && under.patches[0]) {
        engine.issue({action: 'harvest', target: under.patches[0].id, ids: [over.miners[0].id]}, team)
      }
    }

    // 3. Train workers across ready bases up to optimal saturation
    const droneEggs = race === 'zerg'
      ? own.filter(e => e.kind === 'sc2_egg' && e.eggTarget === 'sc2_drone').length
      : 0
    const allTeamWorkers = world.actors.filter(a => a.team === team && a.hp > 0 && a.kind === workerKind).length + droneEggs
    const readyExtractors = own.filter(e => e.kind === extractorKind && e.ready && e.geyserReserve > 0)
    const desiredWorkers = Math.min(44, townHalls.length * 15 + readyExtractors.length * 3)
    const {pop, cap} = world.population(team)
    if (allTeamWorkers < desiredWorkers && pop + 1 <= cap && world.money[team] >= 50) {
      if (race === 'zerg') {
        const armyCount = own.filter(
          e => (military(e) && e.id !== this.scoutId) ||
            (e.kind === 'sc2_egg' && e.eggTarget && e.eggTarget !== 'sc2_drone' && e.eggTarget !== 'sc2_overlord'),
        ).length
        const needArmyFirst = allTeamWorkers >= 14 && armyCount < 8 && world.money[team] < 150
        const savingForPool = !own.some(e => e.kind === 'sc2_spawning_pool') && allTeamWorkers >= 9 && world.money[team] < 200
        if (droneEggs < townHalls.length && !needArmyFirst && !savingForPool && (t % 3 === 0 || allTeamWorkers < 15)) {
          engine.issue({action: 'train', kind: 'sc2_drone', ids: [townHalls[0].id]}, team)
        }
      } else {
        for (const th of townHalls) {
          if (th.factory && th.factory.jobs.length === 0 && !th.morphTarget && world.money[team] >= 50) {
            engine.issue({action: 'train', kind: workerKind, ids: [th.id]}, team)
            break
          }
        }
      }
    }

    // 4. Vespene gas extractors & 3-worker gas saturation across all ready bases
    const allExtractors = own.filter(e => e.kind === extractorKind)
    const maxExtractors = Math.min(6, townHalls.length * 2)
    if (allExtractors.length < maxExtractors && t >= 12 && allTeamWorkers >= 11 && world.money[team] >= D[extractorKind].cost && availWorkers[0]) {
      for (const th of townHalls) {
        const geyser = world.actors.find(
          g => g.kind === 'sc2_geyser' && g.hp > 0 && distance(g, th) < 540 &&
            !world.actors.some(r => isGasExtractorKind(r.kind) && r.hp > 0 && distance(r, g) < 36),
        )
        if (geyser) {
          if (!world.sees(team, geyser)) {
            engine.issue({action: 'move', x: geyser.x, y: geyser.y, ids: [availWorkers[0].id]}, team)
          } else {
            engine.issue({action: 'build', kind: extractorKind, x: geyser.x, y: geyser.y, ids: [availWorkers[0].id]}, team)
          }
          break
        }
      }
    }
    let gasWorkersCount = world.actors.filter(
      s => s.team === team && s.hp > 0 && isSc2WorkerKind(s.kind) &&
        (s.garrisonId !== undefined || (s.order?.action === 'harvest' && readyExtractors.some(ext => ext.id === s.order?.target))),
    ).length
    const minMineralWorkers = Math.max(8, townHalls.length * 7)
    for (const ext of readyExtractors) {
      if (allTeamWorkers - gasWorkersCount <= minMineralWorkers) break
      const assigned = world.actors.filter(
        s => s.team === team && s.hp > 0 &&
          (s.garrisonId === ext.id || (s.order?.action === 'harvest' && s.order.target === ext.id)),
      ).length
      if (assigned < 3 && allTeamWorkers >= 11) {
        const spare = availWorkers.find(
          s => s.id !== this.expandWorkerId && s.order?.target !== ext.id && s.harvester?.mine !== ext.id &&
            !readyExtractors.some(other => other.id === s.order?.target || other.id === s.harvester?.mine),
        )
        if (spare) {
          engine.issue({action: 'harvest', target: ext.id, ids: [spare.id]}, team)
          gasWorkersCount++
        }
      }
    }

    // 5. Natural & 3rd base expansion
    const allTownHalls = own.filter(e => isTownHallKind(e.kind))
    const buildingExpansion = allTownHalls.some(e => !e.ready)
    const lowLocalMinerals = townHalls.every(
      th => world.actors.filter(m => m.kind === 'sc2_mineral' && m.hp > 200 && distance(m, th) < 560).length < 3,
    )
    const desiredBases = (t >= SC2_AI_CONFIG.secondExpandSec || (lowLocalMinerals && t >= 90))
      ? 3
      : t >= SC2_AI_CONFIG.firstExpandSec
        ? 2
        : 1

    for (let i = this.blockedExpandSpots.length - 1; i >= 0; i--) {
      if (world.tick >= this.blockedExpandSpots[i].untilTick) this.blockedExpandSpots.splice(i, 1)
    }

    if (!buildingExpansion && allTownHalls.length < desiredBases && world.money[team] >= 250 && availWorkers.length > 0) {
      const expSpot = this.expandTarget && this.isExpansionSpotStillOpen(world, team, this.expandTarget)
        ? this.expandTarget
        : this.findExpansionSite(world, team, townHalls[0], thBuildKind)

      if (expSpot) {
        this.expandTarget = expSpot
        const builder = (this.expandWorkerId !== undefined ? availWorkers.find(w => w.id === this.expandWorkerId) : undefined)
          ?? availWorkers.slice().sort((a, b) => distance(a, expSpot) - distance(b, expSpot))[0]
        if (builder) {
          this.expandWorkerId = builder.id
          if (!world.sees(team, expSpot)) {
            if (builder.order?.action !== 'move' || distance(builder, expSpot) > 120) {
              engine.issue({action: 'move', x: expSpot.x, y: expSpot.y, ids: [builder.id]}, team)
            }
          } else {
            const resolved = this.refineVisibleExpansionPlot(world, team, expSpot, thBuildKind)
            if (resolved && world.money[team] >= D[thBuildKind].cost) {
              engine.issue({action: 'build', kind: thBuildKind, x: resolved.x, y: resolved.y, ids: [builder.id]}, team)
              this.expandTarget = undefined
              this.expandWorkerId = undefined
            } else if (!resolved) {
              // Spot turned out blocked once revealed; blacklist temporarily and pick next cluster
              this.blockedExpandSpots.push({x: expSpot.x, y: expSpot.y, untilTick: world.tick + 60 * HZ})
              this.expandTarget = undefined
              this.expandWorkerId = undefined
            }
          }
        }
      }
    } else if (buildingExpansion) {
      this.expandTarget = undefined
      this.expandWorkerId = undefined
    }
  }

  private findBestMineralForBases(world: World, townHalls: readonly Actor[], worker: Actor): Actor | undefined {
    let best: Actor | undefined
    let bestScore = Infinity
    for (const th of townHalls) {
      for (const m of world.actors) {
        if (m.kind !== 'sc2_mineral' || m.hp <= 0) continue
        const dBase = distance(m, th)
        if (dBase > 560) continue
        const score = distance(worker, m) + (m.activeMinerId !== undefined ? 180 : 0)
        if (score < bestScore) {
          bestScore = score
          best = m
        }
      }
    }
    return best
  }

  private isExpansionSpotStillOpen(world: World, team: number, p: Pos): boolean {
    if (this.blockedExpandSpots.some(b => detHypot(b.x - p.x, b.y - p.y) < 340)) return false
    return !world.actors.some(
      a => a.hp > 0 && isTownHallKind(a.kind) && (a.team === team || world.sees(team, a)) && distance(a, p) < 420,
    )
  }

  private findExpansionSite(world: World, team: number, home: Actor, thKind: Kind): Pos | undefined {
    const knownBases = world.actors.filter(
      a => a.hp > 0 && isTownHallKind(a.kind) && (a.team === team || world.sees(team, a)),
    )
    const openMinerals = world.actors.filter(m => {
      if (m.kind !== 'sc2_mineral' || m.hp <= 250) return false
      if (knownBases.some(a => distance(a, m) < 620)) return false
      if (this.blockedExpandSpots.some(b => detHypot(b.x - m.x, b.y - m.y) < 420)) return false
      return true
    })
    if (!openMinerals.length) return undefined

    const sortedSeeds = openMinerals.slice().sort((a, b) => distance(home, a) - distance(home, b))
    const triedClusters: Pos[] = []
    const {width, height} = mapSize(world.map)
    const thR = D[thKind].r

    for (const seed of sortedSeeds) {
      if (triedClusters.some(p => distance(p, seed) < 320)) continue
      triedClusters.push(seed)
      const cluster = openMinerals.filter(m => distance(seed, m) < 280)
      const cx = cluster.reduce((s, m) => s + m.x, 0) / cluster.length
      const cy = cluster.reduce((s, m) => s + m.y, 0) / cluster.length
      const toCenter = detAtan2(height * 0.5 - cy, width * 0.5 - cx)

      for (const dist of [220, 245, 195, 275, 305]) {
        for (let step = 0; step < 16; step++) {
          const ang = toCenter + (step % 2 ? 1 : -1) * Math.ceil(step / 2) * (Math.PI / 8)
          const cand = clampToMap(world, {
            x: cx + detCos(ang) * dist,
            y: cy + detSin(ang) * dist,
          }, thR + 24)
          if (this.blockedExpandSpots.some(b => distance(b, cand) < 280)) continue
          if (!world.nav.clear(cand, cand)) continue
          const overlapsResource = world.actors.some(
            r => r.hp > 0 && (r.kind === 'sc2_mineral' || r.kind === 'sc2_geyser') &&
              distance(r, cand) < D[r.kind].r + thR + 52,
          )
          if (!overlapsResource) return cand
        }
      }
    }
    return undefined
  }

  private refineVisibleExpansionPlot(world: World, team: number, anchor: Pos, thKind: Kind): Pos | undefined {
    const clearOfResources = (p: Pos, minGap: number) => !world.actors.some(
      res => res.hp > 0 && (res.kind === 'sc2_mineral' || res.kind === 'sc2_geyser' || isGasExtractorKind(res.kind)) &&
        distance(res, p) < D[res.kind].r + D[thKind].r + minGap,
    )
    if (clearOfResources(anchor, 48) && siteAllowed(thKind, anchor, world.actors, team, world.map, world.creep)) {
      return anchor
    }
    for (const minGap of [48, 36]) {
      for (const r of [36, 72, 108, 144]) {
        for (let step = 0; step < 12; step++) {
          const ang = (step * Math.PI) / 6
          const cand = clampToMap(world, {
            x: Math.round(anchor.x + detCos(ang) * r),
            y: Math.round(anchor.y + detSin(ang) * r),
          }, D[thKind].r + 20)
          if (!clearOfResources(cand, minGap)) continue
          if (siteAllowed(thKind, cand, world.actors, team, world.map, world.creep)) return cand
        }
      }
    }
    return undefined
  }

  private findBuildPlot(
    world: World,
    team: number,
    anchor: Pos,
    kind: Kind,
    worker: Actor,
    maxDist = 520,
    reserveAddonRight = false,
  ): Pos | undefined {
    const buildR = D[kind].r
    const addonR = D.sc2_tech_lab.r
    const knownActors = world.actors.filter(
      a => a.hp > 0 && a.garrisonId === undefined &&
        (a.team === team || a.kind === 'sc2_mineral' || a.kind === 'sc2_geyser' || world.sees(team, a)),
    )
    const friendlyBases = knownActors.filter(a => a.team === team && !a.flying && isTownHallKind(a.kind))
    const refBase = friendlyBases
      .filter(b => distance(b, anchor) <= 680)
      .sort((a, b) => distance(a, anchor) - distance(b, anchor))[0]

    // 1. Collect all mineral, geyser & built gas extractor nodes plus Town-Hall-to-resource harvesting corridors
    const resources = knownActors.filter(
      r => r.kind === 'sc2_mineral' || r.kind === 'sc2_geyser' || isGasExtractorKind(r.kind),
    )
    const miningCorridors: Array<{from: Pos; to: Pos}> = []
    for (const th of friendlyBases) {
      for (const res of resources) {
        if (distance(th, res) <= 580) miningCorridors.push({from: th, to: res})
      }
    }

    // 2. Collect existing/pending buildings, reserved right-side Terran add-on bays, and production exit doorways
    const existingStructures = knownActors.filter(
      b => !b.flying && D[b.kind].building &&
        b.kind !== 'sc2_mineral' && b.kind !== 'sc2_geyser' && b.kind !== 'sc2_creep_tumor',
    )
    const reservedAddonBays: Disk[] = []
    const pendingNavDisks: Disk[] = []
    const outward = this.outwardMapGoal(world, team, refBase ?? anchor)
    const productionExits: Pos[] = []

    for (const b of existingStructures) {
      if (b.team === team && (!b.started || b.kind === 'sc2_supply_depot_lowered')) {
        pendingNavDisks.push({x: b.x, y: b.y, r: D[b.kind].r + 20})
      }
      if (b.team === team && canAttachTerranAddon(b.kind)) {
        const bayPos = {x: b.x + ADDON_DX, y: b.y + ADDON_DY}
        const occupied = existingStructures.some(
          other => other.id !== b.id && distance(other, bayPos) < D[other.kind].r + 12,
        )
        if (!occupied) {
          reservedAddonBays.push({x: bayPos.x, y: bayPos.y, r: addonR})
          pendingNavDisks.push({x: bayPos.x, y: bayPos.y, r: addonR + 18})
        }
      }
      if (b.team === team && isGroundProductionStructure(b.kind)) {
        const exitTarget = b.factory?.rally ?? outward
        const dir = detAtan2(exitTarget.y - b.y, exitTarget.x - b.x)
        productionExits.push({
          x: b.x + detCos(dir) * (D[b.kind].r + 32),
          y: b.y + detSin(dir) * (D[b.kind].r + 32),
        })
      }
    }

    // 3. Precompute baseline ground exit route & resource dock connectivity from refBase
    const toOutward = detAtan2(outward.y - (refBase ?? anchor).y, outward.x - (refBase ?? anchor).x)
    const baseHub = refBase
      ? this.basePerimeterPoint(world, refBase, D[refBase.kind].r, toOutward)
      : undefined
    let baselineExitRoute: Pos[] = []
    let baselineExitEnd: Pos | undefined
    let baselineExitLen = 0
    const validResourceDocks: Pos[] = []

    if (refBase && baseHub) {
      const rawExit = world.nav.route(baseHub, outward, pendingNavDisks)
      const rawEnd = rawExit[rawExit.length - 1]
      if (rawEnd && distance(rawEnd, outward) <= 96) {
        baselineExitRoute = rawExit
        baselineExitEnd = rawEnd
        baselineExitLen = polylineLength(baseHub, rawExit)
      }

      const localMinerals = resources
        .filter(r => r.kind === 'sc2_mineral' && distance(refBase, r) <= 560)
        .sort((a, b) =>
          detAtan2(a.y - refBase.y, a.x - refBase.x) - detAtan2(b.y - refBase.y, b.x - refBase.x),
        )
      const sampleMinerals = localMinerals.length <= 2
        ? localMinerals
        : [localMinerals[0], localMinerals[localMinerals.length - 1]]
      const localGas = resources.filter(
        r => (r.kind === 'sc2_geyser' || isGasExtractorKind(r.kind)) && distance(refBase, r) <= 560,
      )
      // Deduplicate geyser + built extractor sitting on the same spot
      const sampleResources: Actor[] = [...sampleMinerals]
      for (const g of localGas) {
        if (!sampleResources.some(s => distance(s, g) < 36)) sampleResources.push(g)
      }
      for (const res of sampleResources) {
        const toBase = detAtan2(refBase.y - res.y, refBase.x - res.x)
        const dock = {
          x: Math.round(res.x + detCos(toBase) * (D[res.kind].r + 28)),
          y: Math.round(res.y + detSin(toBase) * (D[res.kind].r + 28)),
        }
        const dockRoute = world.nav.route(baseHub, dock, pendingNavDisks)
        const dockEnd = dockRoute[dockRoute.length - 1]
        if (dockEnd && distance(dockEnd, dock) <= 36) validResourceDocks.push(dockEnd)
      }
    }

    const exitBoulevard = baseHub && baselineExitRoute.length > 0
      ? [baseHub, ...baselineExitRoute]
      : []
    const sweepForwardAng = exitBoulevard.length >= 2
      ? detAtan2(exitBoulevard[1].y - (refBase ?? anchor).y, exitBoulevard[1].x - (refBase ?? anchor).x)
      : detAtan2(outward.y - anchor.y, outward.x - anchor.x)
    const isPylonMatrixSearch = maxDist <= 212 && kind !== 'sc2_pylon'
    const anchorActor = anchor instanceof Actor
      ? anchor
      : existingStructures.find(b => distance(b, anchor) < 8)
    const anchorIsTownHall = !!anchorActor && isTownHallKind(anchorActor.kind)
    const anchorR = anchorActor ? (anchorIsTownHall ? Math.max(D[anchorActor.kind].r, 80) : D[anchorActor.kind].r) : 0

    // Two-pass layout planner:
    // - Pass 0 (Spacious SimCity): 84wu Town Hall plaza, 64wu 2-tile streets, 360° terrain breathing room & open front boulevard
    // - Pass 1 (Compact-Safe Fallback): 62wu Town Hall plaza, 46wu streets, full mining corridor & A* ground connectivity guaranteed
    const passes = [
      {
        thGap: 84, streetGap: 64, pylonSep: 185, resGap: 64, corridorPad: 68,
        exitDoorPad: 48, boulevardPad: 42, rimClear: 30, navInflate: 22, maxDetourRatio: 1.45,
      },
      {
        thGap: 62, streetGap: 46, pylonSep: 124, resGap: 52, corridorPad: 56,
        exitDoorPad: 36, boulevardPad: 0, rimClear: 0, navInflate: 18, maxDetourRatio: 1.65,
      },
    ] as const

    for (const pass of passes) {
      const rings: number[] = []
      if (isPylonMatrixSearch) {
        // Place powered Protoss structures on the spacious outer perimeter of the 212-unit Pylon power field first
        for (const d of [186, 204, 164, 144]) {
          if (d <= maxDist) rings.push(d)
        }
      } else {
        const minRing = anchorR > 0
          ? anchorR + buildR + (anchorIsTownHall ? pass.thGap : pass.streetGap)
          : Math.min(180, maxDist)
        for (let d = minRing; d <= maxDist + 4; d += 56) {
          rings.push(Math.min(maxDist, Math.round(d)))
        }
        if (rings.length === 0 || rings[rings.length - 1] < maxDist - 18) {
          if (maxDist >= minRing) rings.push(maxDist)
        }
      }

      for (const dist of rings) {
        for (const off of FLANK_FIRST_ANGLE_OFFSETS) {
          const ang = sweepForwardAng + off
          const cand = {
            x: Math.round(anchor.x + detCos(ang) * dist),
            y: Math.round(anchor.y + detSin(ang) * dist),
          }
          if (distance(cand, worker) > 1450) continue

          const footprints: Disk[] = reserveAddonRight
            ? [{x: cand.x, y: cand.y, r: buildR}, {x: cand.x + ADDON_DX, y: cand.y + ADDON_DY, r: addonR}]
            : [{x: cand.x, y: cand.y, r: buildR}]

          // A. Hard exclusion around all minerals, geysers & gas extractors, plus Town-Hall-to-resource harvesting corridors
          let blocksEconomy = false
          for (const fp of footprints) {
            for (const res of resources) {
              if (distance(res, fp) < D[res.kind].r + fp.r + pass.resGap) {
                blocksEconomy = true
                break
              }
            }
            if (blocksEconomy) break
            for (const lane of miningCorridors) {
              if (pointToSegmentDist(fp, lane.from, lane.to) < fp.r + pass.corridorPad) {
                blocksEconomy = true
                break
              }
            }
            if (blocksEconomy) break
          }
          if (blocksEconomy) continue

          // B. SimCity walkable street spacing against all buildings, Town Hall plazas, reserved add-on bays & production doors
          let crowdsStructure = false
          for (const b of existingStructures) {
            const bEffR = isTownHallKind(b.kind) ? Math.max(D[b.kind].r, 80) : D[b.kind].r
            const reqGap = isTownHallKind(b.kind) ? pass.thGap : pass.streetGap
            for (const fp of footprints) {
              if (distance(b, fp) < bEffR + fp.r + reqGap) {
                crowdsStructure = true
                break
              }
            }
            if (crowdsStructure) break
            if (kind === 'sc2_pylon' && b.team === team && b.kind === 'sc2_pylon' && distance(b, cand) < pass.pylonSep) {
              crowdsStructure = true
              break
            }
          }
          if (crowdsStructure) continue

          for (const bay of reservedAddonBays) {
            if (footprints.some(fp => distance(bay, fp) < bay.r + fp.r + pass.streetGap)) {
              crowdsStructure = true
              break
            }
          }
          if (crowdsStructure) continue

          for (const door of productionExits) {
            if (footprints.some(fp => distance(door, fp) < fp.r + pass.exitDoorPad)) {
              crowdsStructure = true
              break
            }
          }
          if (crowdsStructure) continue

          // C. Keep main base exit boulevard & new production building's own front doorway clear
          if (pass.boulevardPad > 0 && exitBoulevard.length >= 2) {
            if (footprints.some(fp => pointToPolylineDist(fp, exitBoulevard, 400) < fp.r + pass.boulevardPad)) {
              continue
            }
          }

          if (!siteAllowed(kind, cand, world.actors, team, world.map, world.creep)) continue
          if (reserveAddonRight) {
            const addonPos = footprints[1]
            // Fog-honest terrain/rock/known-obstacle check so a Barracks never places its Tech Lab bay inside trees or cliffs
            if (!siteAllowed('sc2_tech_lab', addonPos, knownActors, team, world.map, world.creep, true)) {
              continue
            }
          }

          if (isGroundProductionStructure(kind)) {
            const ownExitDir = detAtan2(outward.y - cand.y, outward.x - cand.x)
            const ownDoor = {
              x: Math.round(cand.x + detCos(ownExitDir) * (buildR + 30)),
              y: Math.round(cand.y + detSin(ownExitDir) * (buildR + 30)),
            }
            if (!world.nav.clear(ownDoor, ownDoor)) continue
          }

          // D. Pass 0 terrain/tree rim clearance so buildings don't fuse with forest walls or cliff edges
          if (pass.rimClear > 0) {
            let rimPinched = false
            for (const fp of footprints) {
              const rimR = fp.r + pass.rimClear
              for (let k = 0; k < 8; k++) {
                const ka = (k * Math.PI) / 4
                const rimPt = {x: fp.x + detCos(ka) * rimR, y: fp.y + detSin(ka) * rimR}
                if (!world.nav.clear(rimPt, rimPt)) {
                  rimPinched = true
                  break
                }
              }
              if (rimPinched) break
            }
            if (rimPinched) continue
          }

          // E. Authoritative A* ground connectivity check: never wall off the base exit or any mineral/refinery dock!
          if (baseHub && (baselineExitEnd || validResourceDocks.length > 0)) {
            const overlay: Disk[] = [
              ...pendingNavDisks,
              ...footprints.map(fp => ({x: fp.x, y: fp.y, r: fp.r + pass.navInflate})),
            ]
            if (baselineExitEnd) {
              const testExit = world.nav.route(baseHub, outward, overlay)
              const testEnd = testExit[testExit.length - 1]
              if (!testEnd || distance(testEnd, baselineExitEnd) > 32) continue
              const testLen = polylineLength(baseHub, testExit)
              if (testLen > baselineExitLen * pass.maxDetourRatio + 160) continue
            }
            let trapsDock = false
            for (const dock of validResourceDocks) {
              const testDock = world.nav.route(baseHub, dock, overlay)
              const testDockEnd = testDock[testDock.length - 1]
              if (!testDockEnd || distance(testDockEnd, dock) > 32) {
                trapsDock = true
                break
              }
            }
            if (trapsDock) continue
          }

          return cand
        }
      }
    }
    return undefined
  }

  private tryResearchList(
    world: World,
    engine: Sc2Engine,
    team: number,
    facilities: readonly Actor[],
    upgradeChain: readonly string[],
    ownedReady: ReadonlySet<string>,
  ): boolean {
    if (!facilities.length) return false
    const completed = world.upgrades[team]
    const activeJobs = new Set<string>()
    for (const a of world.actors) {
      if (a.team === team && a.hp > 0 && a.researchJob) activeJobs.add(a.researchJob)
    }

    for (const upId of upgradeChain) {
      if (completed.has(upId) || activeJobs.has(upId)) continue
      const spec = SC2_UPGRADES[upId]
      if (!spec) continue
      if (spec.prereqUpgrade && !completed.has(spec.prereqUpgrade)) continue
      if (spec.prereqBuilding && !sc2PrereqMet([spec.prereqBuilding], ownedReady)) continue
      if (world.money[team] < spec.cost || world.gas[team] < spec.gas) return false
      engine.issue({action: 'research', upgrade: upId, ids: facilities.map(f => f.id)}, team)
      return true
    }
    return false
  }

  // ============================================================================
  //  3A. TERRAN FULL TECH TREE, UPGRADES, REPAIR & COMBINED-ARMS PRODUCTION
  // ============================================================================

  private stepTerranMacro(
    world: World,
    engine: Sc2Engine,
    team: number,
    own: readonly Actor[],
    townHalls: readonly Actor[],
    home: Actor,
    ownedReady: ReadonlySet<string>,
    counters: ReadonlyMap<Kind, number>,
    t: number,
  ): void {
    const scvs = own.filter(e => e.kind === 'sc2_scv')
    const availScvs = scvs.filter(e => e.order?.action !== 'build' && e.order?.action !== 'repair' && e.id !== this.expandWorkerId)
    const {pop, cap} = world.population(team)
    const findTerranYardPlot = (
      kind: Kind,
      builder: Actor,
      preferredBase: Actor,
      maxDist = 580,
      reserveAddon = false,
    ): Pos | undefined => {
      const anchors: Pos[] = [
        preferredBase,
        ...townHalls.filter(th => th.id !== preferredBase.id),
      ]
      for (const base of anchors) {
        const plot = this.findBuildPlot(world, team, base, kind, builder, maxDist, reserveAddon)
        if (plot) return plot
      }
      // Spill out into an outpost yard near the forward gather staging point when tight forest clearings fill up
      const forwardYard = this.computeGatherPoint(world, townHalls, team)
      return this.findBuildPlot(world, team, forwardYard, kind, builder, 420, reserveAddon)
    }

    // 1. Resume halted Terran construction & auto-repair damaged bases / mech
    const haltedSite = own.find(
      b => D[b.kind].building && b.started && !b.ready &&
        b.kind !== 'sc2_tech_lab' && b.kind !== 'sc2_reactor' &&
        (b.builderId === undefined || !world.find(b.builderId)),
    )
    if (haltedSite && availScvs[0]) {
      const worker = availScvs.shift()!
      engine.issue({action: 'harvest', target: haltedSite.id, ids: [worker.id]}, team)
    }

    const activeRepairers = scvs.filter(s => s.order?.action === 'repair').length
    if (activeRepairers < 2 && world.money[team] >= 60 && availScvs[0]) {
      const damagedAsset = own.find(a => {
        if (!a.ready || a.hp >= a.maxHp * 0.78) return false
        if (!attrsOf(a).includes('Mechanical')) return false
        return D[a.kind].building || townHalls.some(th => distance(a, th) < 380)
      })
      if (damagedAsset) {
        const worker = availScvs.shift()!
        engine.issue({action: 'repair', target: damagedAsset.id, ids: [worker.id]}, team)
      }
    }

    // 2. Supply Depots
    const depotsBuilding = own.filter(e => e.kind === 'sc2_supply_depot' && !e.ready).length
    const supplyBuffer = t > 110 ? 8 : 4
    if (
      (pop >= cap - supplyBuffer || !own.some(e => e.kind === 'sc2_supply_depot' || e.kind === 'sc2_supply_depot_lowered')) &&
      cap < 200 && depotsBuilding < (t > 140 ? 2 : 1) && world.money[team] >= 100 && availScvs[0]
    ) {
      const plot = findTerranYardPlot('sc2_supply_depot', availScvs[0], home, 560)
      if (plot) {
        const worker = availScvs.shift()!
        engine.issue({action: 'build', kind: 'sc2_supply_depot', x: plot.x, y: plot.y, ids: [worker.id]}, team)
      }
    }

    // 3. Upgrade Command Centers to Orbital Command (or Planetary Fortress on 3rd base)
    const allBarracks = own.filter(e => e.kind === 'sc2_barracks')
    const readyBarracks = allBarracks.filter(e => e.ready)
    for (let idx = 0; idx < townHalls.length; idx++) {
      const th = townHalls[idx]
      if (th.kind !== 'sc2_command_center' || th.morphTarget || (th.factory?.jobs.length ?? 0) > 0) continue
      if (idx >= 2 && ownedReady.has('sc2_engineering_bay') && world.money[team] >= 150 && world.gas[team] >= 150) {
        engine.issue({action: 'ability', ability: 'morph_planetary', ids: [th.id]}, team)
      } else if (readyBarracks.length > 0 && t >= 28 && world.money[team] >= 150) {
        engine.issue({action: 'ability', ability: 'morph_orbital', ids: [th.id]}, team)
      }
    }

    // 4. Rebuild / scale Barracks, Engineering Bay, Turrets, Factory, Armory, Starport, Ghost Academy, Fusion Core
    const buildTerran = (kind: Sc2TerranKind, reserveAddon = false): boolean => {
      if (!availScvs[0]) return false
      const spec = SC2_TERRAN_STATS[kind]
      if (world.money[team] < spec.cost || world.gas[team] < spec.gas) return false
      if (!sc2PrereqMet(spec.prereq, ownedReady)) return false
      const anchor = townHalls[allBarracks.length % townHalls.length] ?? home
      const plot = findTerranYardPlot(kind, availScvs[0], anchor, 580, reserveAddon)
      if (!plot) return false
      const worker = availScvs.shift()!
      engine.issue({action: 'build', kind, x: plot.x, y: plot.y, ids: [worker.id]}, team)
      return true
    }

    const desiredBarracks = townHalls.length >= 2 && t >= 95 ? 3 : t >= 55 ? 2 : 1
    if (allBarracks.length < desiredBarracks) {
      buildTerran('sc2_barracks', true)
    }

    const factories = own.filter(e => e.kind === 'sc2_factory')
    if (readyBarracks.length > 0 && factories.length === 0 && t >= 38) {
      buildTerran('sc2_factory', true)
    } else if (townHalls.length >= 2 && factories.length < 2 && t >= 150 && world.gas[team] >= 150) {
      buildTerran('sc2_factory', true)
    }

    const ebays = own.filter(e => e.kind === 'sc2_engineering_bay')
    if (ebays.length === 0 && (t >= 60 || this.enemyCloakDanger || this.enemyHasAir)) {
      buildTerran('sc2_engineering_bay')
    }

    const turrets = own.filter(e => e.kind === 'sc2_missile_turret')
    if (ownedReady.has('sc2_engineering_bay') && (this.enemyCloakDanger || this.enemyHasAir) && turrets.length < townHalls.length) {
      const unprotectedBase = townHalls.find(th => !turrets.some(tr => distance(tr, th) < 320))
      if (unprotectedBase && availScvs[0] && world.money[team] >= 100) {
        const plot = this.findBuildPlot(world, team, unprotectedBase, 'sc2_missile_turret', availScvs[0], 300)
        if (plot) {
          const worker = availScvs.shift()!
          engine.issue({action: 'build', kind: 'sc2_missile_turret', x: plot.x, y: plot.y, ids: [worker.id]}, team)
        }
      }
    }

    const starports = own.filter(e => e.kind === 'sc2_starport')
    if (ownedReady.has('sc2_factory') && starports.length === 0 && t >= 68) {
      buildTerran('sc2_starport', true)
    } else if (townHalls.length >= 2 && starports.length < 2 && (this.enemyHasAir || t >= 175)) {
      buildTerran('sc2_starport', true)
    }

    const armories = own.filter(e => e.kind === 'sc2_armory')
    if (ownedReady.has('sc2_factory') && armories.length === 0 && t >= 95) {
      buildTerran('sc2_armory')
    }

    const ghostAcademies = own.filter(e => e.kind === 'sc2_ghost_academy')
    if (
      readyBarracks.length >= 2 && ghostAcademies.length === 0 &&
      (t >= 120 || (counters.get('sc2_ghost') ?? 0) > 0)
    ) {
      buildTerran('sc2_ghost_academy')
    }

    const fusionCores = own.filter(e => e.kind === 'sc2_fusion_core')
    if (ownedReady.has('sc2_starport') && townHalls.length >= 2 && fusionCores.length === 0 && t >= 185) {
      buildTerran('sc2_fusion_core')
    }

    // 5. Attach Tech Labs & Reactors (1st & 3rd Barracks get Tech Lab, 2nd Barracks gets Reactor for Marine double-pump!)
    for (let i = 0; i < readyBarracks.length; i++) {
      const rax = readyBarracks[i]
      if (!rax.addonId && (rax.factory?.jobs.length ?? 0) === 0 && t >= 20) {
        const addonAbil = i === 1 ? 'build_reactor' : 'build_tech_lab'
        const gasNeed = addonAbil === 'build_reactor' ? 50 : 25
        if (world.money[team] >= 50 && world.gas[team] >= gasNeed) {
          engine.issue({action: 'ability', ability: addonAbil, ids: [rax.id]}, team)
        }
      }
    }
    for (const fac of factories) {
      if (fac.ready && !fac.addonId && (fac.factory?.jobs.length ?? 0) === 0 && world.money[team] >= 50 && world.gas[team] >= 25) {
        engine.issue({action: 'ability', ability: 'build_tech_lab', ids: [fac.id]}, team)
      }
    }
    for (let i = 0; i < starports.length; i++) {
      const sp = starports[i]
      if (sp.ready && !sp.addonId && (sp.factory?.jobs.length ?? 0) === 0 && t >= 82) {
        const wantTech = i === 0 && (this.enemyCloakDanger || t >= 120)
        const abil = wantTech ? 'build_tech_lab' : 'build_reactor'
        if (world.money[team] >= 50 && world.gas[team] >= (wantTech ? 25 : 50)) {
          engine.issue({action: 'ability', ability: abil, ids: [sp.id]}, team)
        }
      }
    }

    // 6. Research Upgrades across Barracks Tech Lab, Engineering Bay, Armory, Ghost Academy, Fusion Core
    const isCustom = world.rosterFor(team) === 'custom'
    this.tryResearchList(world, engine, team, readyBarracks,
      ['stimpack', 'combat_shield',
        ...(isCustom && world.marauderKit === 'anvil' ? ['marauder_mirror_armor'] : []),
        isCustom ? 'reaper_flight' : 'concussive_shells'], ownedReady)
    this.tryResearchList(
      world, engine, team, ebays.filter(e => e.ready),
      ['infantry_weapons_1', 'infantry_armor_1', 'infantry_weapons_2', 'infantry_armor_2', 'infantry_weapons_3', 'infantry_armor_3', 'hisec_autotracking'],
      ownedReady,
    )
    this.tryResearchList(
      world, engine, team, armories.filter(e => e.ready),
      ['vehicle_weapons_1', 'vehicle_plating_1', 'ship_weapons_1', 'vehicle_weapons_2', 'vehicle_plating_2', 'vehicle_weapons_3'],
      ownedReady,
    )
    this.tryResearchList(world, engine, team, factories.filter(f => f.ready), ['infernal_preigniter'], ownedReady)
    if (own.some(u => u.kind === 'sc2_ghost')) {
      this.tryResearchList(world, engine, team, ghostAcademies.filter(g => g.ready), ['personal_cloaking'], ownedReady)
    }
    if (own.some(u => u.kind === 'sc2_banshee')) {
      this.tryResearchList(world, engine, team, starports.filter(s => s.ready), ['cloaking_field'], ownedReady)
    }
    if (ownedReady.has('sc2_fusion_core')) {
      this.tryResearchList(world, engine, team, fusionCores.filter(f => f.ready), ['weapon_refit'], ownedReady)
    }

    // 7. Train combined-arms & counter-weighted Terran army
    if (pop >= 198) return
    const fbKind: Kind = isCustom ? 'firebat' : 'sc2_firebat'
    const hasAddon = (b: Actor, kind: 'sc2_tech_lab' | 'sc2_reactor') => {
      const a = b.addonId !== undefined ? world.find(b.addonId) : undefined
      return !!a && a.ready && a.kind === kind
    }

    for (const rax of readyBarracks) {
      if (!rax.factory) continue
      const maxQ = hasAddon(rax, 'sc2_reactor') ? 2 : 1
      if (rax.factory.jobs.length >= maxQ) continue
      const techLab = hasAddon(rax, 'sc2_tech_lab')
      const fbCount = own.filter(u => u.kind === fbKind).length
      const marauderCount = own.filter(u => u.kind === 'sc2_marauder').length
      const reaperCount = own.filter(u => u.kind === 'sc2_reaper').length
      const medicCount = own.filter(u => u.kind === 'medic').length
      const bioCount = own.filter(u =>
        u.kind === 'sc2_marine' || u.kind === fbKind || u.kind === 'sc2_marauder' || u.kind === 'sc2_reaper',
      ).length
      let pick: Kind = 'sc2_marine'

      if (techLab) {
        const ghostCount = own.filter(u => u.kind === 'sc2_ghost').length
        const wantGhost = ownedReady.has('sc2_ghost_academy') && ghostCount < 4 &&
          ((counters.get('sc2_ghost') ?? 0) > 0 || (t >= 135 && world.gas[team] >= 150))
        const wantCustomFirebat = isCustom && fbCount < 6 && fbCount * 2 < marauderCount + 2
        const wantMarauder = !wantCustomFirebat && ((counters.get('sc2_marauder') ?? 0) > 0 || t % 3 !== 0)
        if (wantGhost && world.money[team] >= 150 && world.gas[team] >= 125) {
          pick = 'sc2_ghost'
        } else if (wantMarauder && world.gas[team] >= 25) {
          pick = 'sc2_marauder'
        } else if (world.gas[team] >= 25 && fbCount < (isCustom ? 6 : 4)) {
          pick = fbKind
        } else if (isCustom && medicCount < Math.min(3, Math.floor(bioCount / 4)) && world.gas[team] >= 25) {
          pick = 'medic'
        }
      } else if (
        reaperCount < (isCustom ? 2 : 1) &&
        (t < 55 || (isCustom && world.upgrades[team].has('reaper_flight'))) &&
        world.gas[team] >= 50
      ) {
        pick = 'sc2_reaper'
      } else if (isCustom && medicCount < Math.min(3, Math.max(1, Math.floor(bioCount / 4))) && world.gas[team] >= 25) {
        pick = 'medic'
      } else if ((isCustom ? t % 2 === 0 : t % 4 === 0) && world.gas[team] >= 25 && fbCount < (isCustom ? 6 : 4)) {
        pick = fbKind
      }

      if (world.money[team] >= D[pick].cost && world.gas[team] >= (D[pick].gas ?? (pick === 'firebat' ? 25 : 0))) {
        engine.issue({action: 'train', kind: pick, ids: [rax.id]}, team)
      }
    }

    for (const fac of factories) {
      if (!fac.ready || !fac.factory || fac.factory.jobs.length > 0) continue
      const techLab = hasAddon(fac, 'sc2_tech_lab')
      let pick: Kind = 'sc2_hellion'

      if (techLab) {
        const tankCount = own.filter(u => u.kind === 'sc2_siege_tank' || u.kind === 'sc2_siege_tank_sieged').length
        const thorCount = own.filter(u => u.kind === 'sc2_thor').length
        const cycloneCount = own.filter(u => u.kind === 'sc2_cyclone').length
        if (
          ownedReady.has('sc2_armory') && thorCount < 2 &&
          ((counters.get('sc2_thor') ?? 0) > 0 || (this.enemyHasAir && t >= 150)) &&
          world.money[team] >= 300 && world.gas[team] >= 200
        ) {
          pick = 'sc2_thor'
        } else if (tankCount < 5 && world.gas[team] >= 125 && (t % 4 !== 0 || (counters.get('sc2_siege_tank') ?? 0) > 0)) {
          pick = 'sc2_siege_tank'
        } else if (cycloneCount < 2 && world.gas[team] >= 100) {
          pick = 'sc2_cyclone'
        } else if (own.filter(u => u.kind === 'sc2_widow_mine').length < 3 && world.gas[team] >= 25) {
          pick = 'sc2_widow_mine'
        }
      } else if (own.filter(u => u.kind === 'sc2_widow_mine').length < 2 && world.gas[team] >= 25 && t % 2 === 0) {
        pick = 'sc2_widow_mine'
      } else if (ownedReady.has('sc2_armory') && (counters.get('sc2_hellbat') ?? 0) > 0) {
        pick = 'sc2_hellbat'
      }

      if (world.money[team] >= D[pick].cost && world.gas[team] >= (D[pick].gas ?? 0)) {
        engine.issue({action: 'train', kind: pick, ids: [fac.id]}, team)
      }
    }

    for (const sp of starports) {
      if (!sp.ready || !sp.factory || sp.factory.jobs.length > 0) continue
      const techLab = hasAddon(sp, 'sc2_tech_lab')
      const medivacCount = own.filter(u => u.kind === 'sc2_medivac').length
      const ravenCount = own.filter(u => u.kind === 'sc2_raven').length
      const libCount = own.filter(u => u.kind === 'sc2_liberator' || u.kind === 'sc2_liberator_ag').length
      const bcCount = own.filter(u => u.kind === 'sc2_battlecruiser').length

      let pick: Kind = 'sc2_medivac'
      if (techLab && ravenCount === 0 && (this.enemyCloakDanger || t >= 115) && world.gas[team] >= 150) {
        pick = 'sc2_raven'
      } else if (medivacCount < 2 && world.gas[team] >= 100) {
        pick = 'sc2_medivac'
      } else if (techLab && ownedReady.has('sc2_fusion_core') && bcCount < 2 && world.money[team] >= 400 && world.gas[team] >= 300) {
        pick = 'sc2_battlecruiser'
      } else if ((counters.get('sc2_viking_fighter') ?? 0) > 0 || this.enemyHasAir) {
        pick = 'sc2_viking_fighter'
      } else if (libCount < 3 && world.gas[team] >= 125 && ((counters.get('sc2_liberator') ?? 0) > 0 || t >= 110)) {
        pick = 'sc2_liberator'
      } else if (techLab && own.filter(u => u.kind === 'sc2_banshee').length < 2 && world.gas[team] >= 100) {
        pick = 'sc2_banshee'
      } else if (medivacCount < 4) {
        pick = 'sc2_medivac'
      } else {
        pick = 'sc2_viking_fighter'
      }

      if (world.money[team] >= D[pick].cost && world.gas[team] >= (D[pick].gas ?? 0)) {
        engine.issue({action: 'train', kind: pick, ids: [sp.id]}, team)
      }
    }
  }

  // ============================================================================
  //  3B. ZERG FULL TECH TREE, MORPHS, UPGRADES & SWARM PRODUCTION
  // ============================================================================

  private stepZergMacro(
    world: World,
    engine: Sc2Engine,
    team: number,
    own: readonly Actor[],
    townHalls: readonly Actor[],
    home: Actor,
    ownedReady: ReadonlySet<string>,
    counters: ReadonlyMap<Kind, number>,
    t: number,
  ): void {
    const drones = own.filter(e => e.kind === 'sc2_drone' && e.order?.action !== 'build' && e.id !== this.expandWorkerId)
    const {pop, cap} = world.population(team)

    // 1. Overlord supply management
    const eggOverlords = own.filter(e => e.kind === 'sc2_egg' && e.eggTarget === 'sc2_overlord').length
    const supplyBuffer = t > 90 ? 8 : 4
    if (pop >= cap - supplyBuffer && cap < 200 && eggOverlords < (t > 130 ? 2 : 1) && world.money[team] >= 100) {
      engine.issue({action: 'train', kind: 'sc2_overlord', ids: [home.id]}, team)
    }

    // 2. Queens (up to 1 per base, plus 1 creep Queen once Roach Warren is down, max 3)
    const queens = own.filter(e => e.kind === 'sc2_queen')
    const hasWarren = own.some(e => e.kind === 'sc2_roach_warren')
    const desiredQueens = Math.min(3, townHalls.length + (hasWarren ? 1 : 0))
    if (ownedReady.has('sc2_spawning_pool') && queens.length < desiredQueens && pop + 2 <= cap && world.money[team] >= 150) {
      const idleHatch = townHalls.find(h => (h.factory?.jobs.length ?? 0) === 0 && !h.morphTarget)
      if (idleHatch) engine.issue({action: 'train', kind: 'sc2_queen', ids: [idleHatch.id]}, team)
    }

    // 3. Tech progression: Pool -> Roach Warren + Baneling Nest + Evo -> Lair -> Hydra Den + Spire + Infestation Pit + Lurker Den -> Hive -> Ultralisk / Greater Spire
    const buildZerg = (kind: Sc2TerranKind, anchor: Actor = home): boolean => {
      if (!drones[0]) return false
      const spec = SC2_TERRAN_STATS[kind]
      if (world.money[team] < spec.cost || world.gas[team] < spec.gas) return false
      if (!sc2PrereqMet(spec.prereq, ownedReady)) return false
      const creepAnchors = [
        anchor,
        ...townHalls.filter(h => h.id !== anchor.id),
        ...own.filter(t => t.kind === 'sc2_creep_tumor' && t.ready),
      ]
      for (const candAnchor of creepAnchors) {
        const plot = this.findBuildPlot(world, team, candAnchor, kind, drones[0], 420)
        if (plot) {
          const worker = drones.shift()!
          engine.issue({action: 'build', kind, x: plot.x, y: plot.y, ids: [worker.id]}, team)
          return true
        }
      }
      return false
    }

    if (!own.some(e => e.kind === 'sc2_spawning_pool')) {
      buildZerg('sc2_spawning_pool')
    }
    if (ownedReady.has('sc2_spawning_pool')) {
      if (!own.some(e => e.kind === 'sc2_roach_warren') && t >= 22) buildZerg('sc2_roach_warren')
      if (own.some(e => e.kind === 'sc2_roach_warren')) {
        if (!own.some(e => e.kind === 'sc2_baneling_nest') && (t >= 46 || (counters.get('sc2_baneling') ?? 0) > 0)) {
          buildZerg('sc2_baneling_nest')
        }
        if (!own.some(e => e.kind === 'sc2_evolution_chamber') && t >= 62) buildZerg('sc2_evolution_chamber')
      }

      if ((this.enemyCloakDanger || this.enemyHasAir) && own.filter(e => e.kind === 'sc2_spore_crawler').length < townHalls.length) {
        const unprotected = townHalls.find(th => !own.some(sp => sp.kind === 'sc2_spore_crawler' && distance(sp, th) < 280))
        if (unprotected) buildZerg('sc2_spore_crawler', unprotected)
      }
    }

    const hasLairOrMorph = own.some(
      e => e.kind === 'sc2_lair' || e.kind === 'sc2_hive' || e.morphTarget === 'sc2_lair' || e.morphTarget === 'sc2_hive',
    )
    if (!hasLairOrMorph && ownedReady.has('sc2_spawning_pool') && t >= 48 && world.money[team] >= 150 && world.gas[team] >= 100) {
      const hatch = townHalls.find(h => h.kind === 'sc2_hatchery' && !h.morphTarget)
      if (hatch) engine.issue({action: 'ability', ability: 'morph_lair', ids: [hatch.id]}, team)
    }

    const hasReadyLair = ownedReady.has('sc2_lair') || ownedReady.has('sc2_hive')
    if (hasReadyLair) {
      if (!own.some(e => e.kind === 'sc2_hydralisk_den')) buildZerg('sc2_hydralisk_den')
      if (!own.some(e => e.kind === 'sc2_infestation_pit') && t >= 98) buildZerg('sc2_infestation_pit')
      if (!own.some(e => e.kind === 'sc2_spire' || e.kind === 'sc2_greater_spire') && (t >= 110 || this.enemyHasAir)) {
        buildZerg('sc2_spire')
      }
      if (ownedReady.has('sc2_hydralisk_den') && !own.some(e => e.kind === 'sc2_lurker_den') && t >= 125) {
        buildZerg('sc2_lurker_den')
      }

      // Overseer detection morph
      const overseers = own.filter(e => e.kind === 'sc2_overseer' || e.morphTarget === 'sc2_overseer').length
      const wantOverseers = this.enemyCloakDanger ? 2 : 1
      if (overseers < wantOverseers && world.money[team] >= 50 && world.gas[team] >= 50) {
        const ov = own.find(e => e.kind === 'sc2_overlord' && e.ready && !e.morphTarget)
        if (ov) engine.issue({action: 'ability', ability: 'morph_overseer', ids: [ov.id]}, team)
      }
    }

    const hasHiveOrMorph = own.some(e => e.kind === 'sc2_hive' || e.morphTarget === 'sc2_hive')
    if (!hasHiveOrMorph && ownedReady.has('sc2_infestation_pit') && t >= 155 && world.money[team] >= 200 && world.gas[team] >= 150) {
      const lair = townHalls.find(h => h.kind === 'sc2_lair' && !h.morphTarget)
      if (lair) engine.issue({action: 'ability', ability: 'morph_hive', ids: [lair.id]}, team)
    }

    if (ownedReady.has('sc2_hive')) {
      if (!own.some(e => e.kind === 'sc2_ultralisk_cavern') && t >= 185) buildZerg('sc2_ultralisk_cavern')
      const spire = own.find(e => e.kind === 'sc2_spire' && e.ready && !e.morphTarget)
      if (spire && t >= 210 && world.money[team] >= 100 && world.gas[team] >= 150) {
        engine.issue({action: 'ability', ability: 'morph_greater_spire', ids: [spire.id]}, team)
      }
    }

    // 4. Morph Zerg army from Larvae across all Hatcheries FIRST (before dumping gas into secondary upgrades!)
    const underBaseAttack = Boolean(this.findBaseDefenseThreat(world, team, own))
    let zergReserve = 0
    if (!underBaseAttack) {
      const wantWarren = ownedReady.has('sc2_spawning_pool') && !own.some(e => e.kind === 'sc2_roach_warren') && t >= 22
      const wantLair = ownedReady.has('sc2_spawning_pool') && !hasLairOrMorph && t >= 48 && world.gas[team] >= 80
      const allTH = own.filter(e => isTownHallKind(e.kind))
      const wantExpand = allTH.length < (t >= SC2_AI_CONFIG.firstExpandSec ? 2 : 1) && !allTH.some(e => !e.ready)
      const waveReadyArmy = own.filter(u => u.ready && military(u) && u.id !== this.scoutId).length
      if ((wantWarren || wantLair) && world.money[team] < 150) zergReserve = 150
      else if (wantExpand && waveReadyArmy >= 8 && world.money[team] < 300) zergReserve = 300
    }
    if (pop < 196 && world.money[team] > zergReserve) {
      for (const th of townHalls) {
        if (pop + 2 > cap || world.money[team] <= zergReserve) break
        const pick = this.pickZergUnit(world, team, own, ownedReady, counters, t, zergReserve)
        if (!pick) break
        const gasNeed = D[pick].gas ?? 0
        if (world.money[team] - zergReserve >= D[pick].cost && world.gas[team] >= gasNeed) {
          engine.issue({action: 'train', kind: pick, ids: [th.id]}, team)
        }
      }
    }

    // 5. Research Zerg Upgrades once active army threshold is healthy
    const zergArmySize = own.filter(military).length
    if (zergArmySize >= 6) {
      this.tryResearchList(
        world, engine, team, own.filter(e => e.kind === 'sc2_spawning_pool' && e.ready),
        ['metabolic_boost', 'adrenal_glands'],
        ownedReady,
      )
    }
    if (zergArmySize >= 9) {
      this.tryResearchList(
        world, engine, team, own.filter(e => e.kind === 'sc2_roach_warren' && e.ready),
        ['glial_reconstitution'],
        ownedReady,
      )
      this.tryResearchList(
        world, engine, team, own.filter(e => e.kind === 'sc2_baneling_nest' && e.ready),
        ['CentrificalHooks'],
        ownedReady,
      )
      this.tryResearchList(
        world, engine, team, own.filter(e => e.kind === 'sc2_hydralisk_den' && e.ready),
        ['grooved_spines', 'muscular_augments'],
        ownedReady,
      )
      this.tryResearchList(
        world, engine, team, own.filter(e => e.kind === 'sc2_evolution_chamber' && e.ready),
        ['zerg_missile_1', 'zerg_carapace_1', 'zerg_melee_1', 'zerg_missile_2', 'zerg_carapace_2', 'zerg_melee_2', 'zerg_missile_3', 'zerg_carapace_3'],
        ownedReady,
      )
      this.tryResearchList(
        world, engine, team, own.filter(e => (e.kind === 'sc2_spire' || e.kind === 'sc2_greater_spire') && e.ready),
        ['zerg_flyer_attack_1', 'zerg_flyer_carapace_1', 'zerg_flyer_attack_2'],
        ownedReady,
      )
      this.tryResearchList(
        world, engine, team, own.filter(e => e.kind === 'sc2_ultralisk_cavern' && e.ready),
        ['chitinous_plating'],
        ownedReady,
      )
    }

    // 6. Field Morphs: Zergling -> Baneling, Roach -> Ravager, Hydralisk -> Lurker, Corruptor -> Brood Lord
    if (ownedReady.has('sc2_baneling_nest') && world.money[team] >= 25 && world.gas[team] >= 25) {
      const banelings = own.filter(e => e.kind === 'sc2_baneling' || e.morphTarget === 'sc2_baneling').length
      const wantBane = Math.min(10, Math.max(2, counters.get('sc2_baneling') ?? 0))
      if (banelings < wantBane) {
        const ling = own.find(e => e.kind === 'sc2_zergling' && e.ready && !e.morphTarget && e.outOfCombatTicks > 2 * HZ && e.id !== this.scoutId)
        if (ling) engine.issue({action: 'ability', ability: 'morph_baneling', ids: [ling.id]}, team)
      }
    }
    const ravagers = own.filter(e => e.kind === 'sc2_ravager' || e.morphTarget === 'sc2_ravager').length
    const wantRavagers = Math.min(5, Math.max(2, counters.get('sc2_ravager') ?? 2))
    if (ravagers < wantRavagers && world.money[team] >= 25 && world.gas[team] >= 75) {
      const roach = own.find(e => e.kind === 'sc2_roach' && e.ready && !e.morphTarget && e.outOfCombatTicks > 2 * HZ)
      if (roach) engine.issue({action: 'ability', ability: 'morph_ravager', ids: [roach.id]}, team)
    }
    if (ownedReady.has('sc2_lurker_den') && world.money[team] >= 50 && world.gas[team] >= 100) {
      const lurkers = own.filter(e => e.kind === 'sc2_lurker' || e.kind === 'sc2_lurker_burrowed' || e.morphTarget === 'sc2_lurker').length
      if (lurkers < 4) {
        const hydra = own.find(e => e.kind === 'sc2_hydralisk' && e.ready && !e.morphTarget && e.outOfCombatTicks > 2 * HZ)
        if (hydra) engine.issue({action: 'ability', ability: 'morph_lurker', ids: [hydra.id]}, team)
      }
    }
    if (ownedReady.has('sc2_greater_spire') && world.money[team] >= 150 && world.gas[team] >= 150) {
      const broods = own.filter(e => e.kind === 'sc2_brood_lord' || e.morphTarget === 'sc2_brood_lord').length
      if (broods < 3 && own.filter(e => e.kind === 'sc2_corruptor').length >= 2) {
        const corr = own.find(e => e.kind === 'sc2_corruptor' && e.ready && !e.morphTarget && e.outOfCombatTicks > 2 * HZ)
        if (corr) engine.issue({action: 'ability', ability: 'morph_brood_lord', ids: [corr.id]}, team)
      }
    }
  }

  private pickZergUnit(
    world: World,
    team: number,
    own: readonly Actor[],
    ownedReady: ReadonlySet<string>,
    counters: ReadonlyMap<Kind, number>,
    t: number,
    reserveMinerals = 0,
  ): Kind | undefined {
    const gas = world.gas[team]
    const money = Math.max(0, world.money[team] - reserveMinerals)
    const hasSpire = ownedReady.has('sc2_spire') || ownedReady.has('sc2_greater_spire')

    if (ownedReady.has('sc2_hive') && own.filter(u => u.kind === 'sc2_viper').length < 2 && gas >= 200) {
      return money >= 100 ? 'sc2_viper' : undefined
    }
    if (ownedReady.has('sc2_ultralisk_cavern') && own.filter(u => u.kind === 'sc2_ultralisk').length < 3 && gas >= 200) {
      return money >= 300 ? 'sc2_ultralisk' : undefined
    }
    if (ownedReady.has('sc2_infestation_pit') && own.filter(u => u.kind === 'sc2_infestor').length < 2 && gas >= 150 && t % 4 === 0) {
      return money >= 100 ? 'sc2_infestor' : undefined
    }
    if (hasSpire && ((counters.get('sc2_corruptor') ?? 0) > 0 || (this.enemyHasAir && t % 2 === 0)) && gas >= 100) {
      return money >= 150 ? 'sc2_corruptor' : undefined
    }
    if (hasSpire && ((counters.get('sc2_mutalisk') ?? 0) > 0 || (t % 5 === 0 && own.filter(u => u.kind === 'sc2_mutalisk').length < 5)) && gas >= 100) {
      return money >= 100 ? 'sc2_mutalisk' : undefined
    }
    if (ownedReady.has('sc2_hydralisk_den') && gas >= 50 && (t % 2 === 0 || this.enemyHasAir || (counters.get('sc2_hydralisk') ?? 0) > 0)) {
      return money >= 100 ? 'sc2_hydralisk' : undefined
    }
    if (ownedReady.has('sc2_roach_warren') && gas >= 25 && (t % 3 !== 0 || (counters.get('sc2_roach') ?? 0) > 0)) {
      return money >= 75 ? 'sc2_roach' : undefined
    }
    if (ownedReady.has('sc2_spawning_pool') && money >= 50) {
      return 'sc2_zergling'
    }
    return undefined
  }

  // ============================================================================
  //  3C. PROTOSS FULL TECH TREE, WARPGATES, UPGRADES & COMBINED-ARMS PRODUCTION
  // ============================================================================

  private stepProtossMacro(
    world: World,
    engine: Sc2Engine,
    team: number,
    own: readonly Actor[],
    townHalls: readonly Actor[],
    home: Actor,
    ownedReady: ReadonlySet<string>,
    counters: ReadonlyMap<Kind, number>,
    t: number,
  ): void {
    const probes = own.filter(e => e.kind === 'sc2_probe' && e.order?.action !== 'build' && e.id !== this.expandWorkerId)
    const {pop, cap} = world.population(team)

    // 1. Pylons for supply & psionic power matrix across bases
    const pylons = own.filter(e => e.kind === 'sc2_pylon')
    const readyPylons = pylons.filter(p => p.ready)
    let pylonsBuilding = pylons.filter(p => !p.ready).length
    const unpoweredBase = townHalls.find(th => !pylons.some(p => distance(p, th) < 320))
    const supplyBuffer = t > 100 ? 8 : 4

    if (
      (pop >= cap - supplyBuffer || pylons.length < 2 || !!unpoweredBase) &&
      cap < 200 && pylonsBuilding < (t > 130 ? 2 : 1) && world.money[team] >= 100 && probes[0]
    ) {
      const pylonAnchors = [
        ...(unpoweredBase ? [unpoweredBase] : []),
        ...townHalls,
        ...readyPylons,
      ]
      for (const anchor of pylonAnchors) {
        const plot = this.findBuildPlot(world, team, anchor, 'sc2_pylon', probes[0], 520)
        if (plot) {
          const worker = probes.shift()!
          engine.issue({action: 'build', kind: 'sc2_pylon', x: plot.x, y: plot.y, ids: [worker.id]}, team)
          pylonsBuilding++
          break
        }
      }
    }

    // Helper: find powered plot around any ready Pylon; if all Pylons are full, drop a new Pylon!
    const buildProtoss = (kind: Sc2TerranKind): boolean => {
      if (!probes[0] || !readyPylons.length) return false
      const spec = SC2_TERRAN_STATS[kind]
      if (world.money[team] < spec.cost || world.gas[team] < spec.gas) return false
      if (!sc2PrereqMet(spec.prereq, ownedReady)) return false
      for (const py of readyPylons) {
        const plot = this.findBuildPlot(world, team, py, kind, probes[0], 206)
        if (plot) {
          const worker = probes.shift()!
          engine.issue({action: 'build', kind, x: plot.x, y: plot.y, ids: [worker.id]}, team)
          return true
        }
      }
      if (pylonsBuilding === 0 && world.money[team] >= 100) {
        for (const anchor of [...townHalls.slice().reverse(), ...readyPylons]) {
          const pyPlot = this.findBuildPlot(world, team, anchor, 'sc2_pylon', probes[0], 520)
          if (pyPlot) {
            const worker = probes.shift()!
            engine.issue({action: 'build', kind: 'sc2_pylon', x: pyPlot.x, y: pyPlot.y, ids: [worker.id]}, team)
            pylonsBuilding++
            break
          }
        }
      }
      return false
    }

    // 2. Tech tree: Gateway -> Cyber Core -> Forge / Robotics / Twilight / Stargate -> Robo Bay / Templar Archive / Fleet Beacon
    const gateways = own.filter(e => e.kind === 'sc2_gateway' || e.kind === 'sc2_warpgate')
    if (gateways.length === 0) {
      buildProtoss('sc2_gateway')
    }

    const cyberCores = own.filter(e => e.kind === 'sc2_cybernetics_core')
    if (ownedReady.has('sc2_gateway') || ownedReady.has('sc2_warpgate')) {
      if (cyberCores.length === 0 && t >= 16) buildProtoss('sc2_cybernetics_core')
    }

    const desiredGates = townHalls.length >= 2 && t >= 105 ? 4 : t >= 42 ? 2 : 1
    if (gateways.length < desiredGates && cyberCores.length > 0) {
      buildProtoss('sc2_gateway')
    }

    if (ownedReady.has('sc2_cybernetics_core')) {
      const robos = own.filter(e => e.kind === 'sc2_robotics_facility')
      if (robos.length === 0 && (t >= 48 || this.enemyCloakDanger)) buildProtoss('sc2_robotics_facility')

      const twilights = own.filter(e => e.kind === 'sc2_twilight_council')
      if (twilights.length === 0 && t >= 68) buildProtoss('sc2_twilight_council')

      const forges = own.filter(e => e.kind === 'sc2_forge')
      if (forges.length === 0 && (t >= 80 || this.enemyCloakDanger)) buildProtoss('sc2_forge')

      if (ownedReady.has('sc2_forge') && (this.enemyCloakDanger || this.enemyHasAir)) {
        const cannons = own.filter(e => e.kind === 'sc2_photon_cannon')
        if (cannons.length < townHalls.length) {
          buildProtoss('sc2_photon_cannon')
        }
      }

      const stargates = own.filter(e => e.kind === 'sc2_stargate')
      if (stargates.length === 0 && (this.enemyHasAir || t >= 105)) buildProtoss('sc2_stargate')

      if (ownedReady.has('sc2_robotics_facility') && !own.some(e => e.kind === 'sc2_robotics_bay') && t >= 115) {
        buildProtoss('sc2_robotics_bay')
      }
      if (ownedReady.has('sc2_twilight_council') && !own.some(e => e.kind === 'sc2_templar_archive') && t >= 125) {
        buildProtoss('sc2_templar_archive')
      }
      if (ownedReady.has('sc2_stargate') && townHalls.length >= 2 && !own.some(e => e.kind === 'sc2_fleet_beacon') && t >= 185) {
        buildProtoss('sc2_fleet_beacon')
      }
    }

    // 3. Protoss Upgrades
    this.tryResearchList(
      world, engine, team, cyberCores.filter(c => c.ready),
      ['warpgate_research', 'protoss_air_weapons_1', 'protoss_air_armor_1', 'protoss_air_weapons_2'],
      ownedReady,
    )
    this.tryResearchList(
      world, engine, team, own.filter(e => e.kind === 'sc2_twilight_council' && e.ready),
      ['blink_tech', 'charge', 'resonating_glaives'],
      ownedReady,
    )
    this.tryResearchList(
      world, engine, team, own.filter(e => e.kind === 'sc2_templar_archive' && e.ready),
      ['psi_storm_tech'],
      ownedReady,
    )
    this.tryResearchList(
      world, engine, team, own.filter(e => e.kind === 'sc2_robotics_bay' && e.ready),
      ['extended_thermal_lance', 'ObserverGraviticBooster'],
      ownedReady,
    )
    this.tryResearchList(
      world, engine, team, own.filter(e => e.kind === 'sc2_forge' && e.ready),
      ['protoss_ground_weapons_1', 'protoss_ground_armor_1', 'protoss_shields_1', 'protoss_ground_weapons_2', 'protoss_ground_armor_2', 'protoss_ground_weapons_3'],
      ownedReady,
    )

    // 4. Train / Warp-In Protoss combined-arms army
    if (pop >= 198) return
    const hasCyber = ownedReady.has('sc2_cybernetics_core')

    for (const gw of gateways) {
      if (!gw.ready || !isInSc2PowerMatrix(gw, world.actors, team)) continue
      if (gw.kind === 'sc2_warpgate' && (gw.abilityCds.get('warpgate_cd') ?? 0) > 0) continue
      if (gw.kind === 'sc2_gateway' && gw.factory && gw.factory.jobs.length > 0) continue

      const htCount = own.filter(u => u.kind === 'sc2_high_templar').length
      const sentryCount = own.filter(u => u.kind === 'sc2_sentry').length
      let pick: Kind = 'sc2_zealot'

      if (
        ownedReady.has('sc2_templar_archive') && world.upgrades[team].has('psi_storm_tech') &&
        htCount < 4 && world.money[team] >= 50 && world.gas[team] >= 150
      ) {
        pick = 'sc2_high_templar'
      } else if (hasCyber && sentryCount < 2 && world.gas[team] >= 100 && own.filter(military).length >= 5) {
        pick = 'sc2_sentry'
      } else if (hasCyber && (this.enemyHasAir || (counters.get('sc2_stalker') ?? 0) > 0 || t % 2 === 0) && world.gas[team] >= 50) {
        pick = 'sc2_stalker'
      } else if (hasCyber && t % 3 === 0 && world.gas[team] >= 25) {
        pick = 'sc2_adept'
      }

      if (world.money[team] >= D[pick].cost && world.gas[team] >= (D[pick].gas ?? 0)) {
        engine.issue({action: 'train', kind: pick, ids: [gw.id]}, team)
      }
    }

    for (const rb of own.filter(e => e.kind === 'sc2_robotics_facility' && e.ready)) {
      if (!rb.factory || rb.factory.jobs.length > 0 || !isInSc2PowerMatrix(rb, world.actors, team)) continue
      const obsCount = own.filter(u => u.kind === 'sc2_observer').length
      const colCount = own.filter(u => u.kind === 'sc2_colossus').length
      const disCount = own.filter(u => u.kind === 'sc2_disruptor').length

      let pick: Kind = 'sc2_immortal'
      if (obsCount < (this.enemyCloakDanger ? 2 : 1) && world.gas[team] >= 75) {
        pick = 'sc2_observer'
      } else if (ownedReady.has('sc2_robotics_bay') && disCount < 2 && ((counters.get('sc2_disruptor') ?? 0) > 0 || t % 5 === 0) && world.gas[team] >= 150) {
        pick = 'sc2_disruptor'
      } else if (ownedReady.has('sc2_robotics_bay') && colCount < 2 && world.money[team] >= 300 && world.gas[team] >= 200) {
        pick = 'sc2_colossus'
      }

      if (world.money[team] >= D[pick].cost && world.gas[team] >= (D[pick].gas ?? 0)) {
        engine.issue({action: 'train', kind: pick, ids: [rb.id]}, team)
      }
    }

    for (const sg of own.filter(e => e.kind === 'sc2_stargate' && e.ready)) {
      if (!sg.factory || sg.factory.jobs.length > 0 || !isInSc2PowerMatrix(sg, world.actors, team)) continue
      let pick: Kind = 'sc2_void_ray'
      if (ownedReady.has('sc2_fleet_beacon') && world.money[team] >= 350 && world.gas[team] >= 250) {
        pick = (counters.get('sc2_tempest') ?? 0) > 0 ? 'sc2_tempest' : 'sc2_carrier'
      } else if ((counters.get('sc2_phoenix') ?? 0) > 0) {
        pick = 'sc2_phoenix'
      }
      if (world.money[team] >= D[pick].cost && world.gas[team] >= (D[pick].gas ?? 0)) {
        engine.issue({action: 'train', kind: pick, ids: [sg.id]}, team)
      }
    }
  }

  // ============================================================================
  //  4. SCOUTING & 4-STATE WAVE MACHINE (DEFEND / RETREAT / GATHER / ATTACK)
  // ============================================================================

  private buildReconWaypoints(world: World, team = 1): Pos[] {
    const layout = mapLayout(world.map)
    const enemySide = 1 - world.sideOf(team)
    const pts: Pos[] = []
    const pushUnique = (p: Pos) => {
      if (!pts.some(q => detHypot(q.x - p.x, q.y - p.y) < 180)) {
        pts.push({x: Math.round(p.x), y: Math.round(p.y)})
      }
    }
    if (layout.homes[enemySide]) pushUnique(layout.homes[enemySide])
    for (const s of layout.starts) {
      if (s.team === enemySide) pushUnique(s)
    }
    for (const p of layout.patrol) pushUnique(p)
    for (const m of world.actors) {
      if (m.kind === 'sc2_mineral' && m.hp > 0) pushUnique(m)
    }
    return pts
  }

  private maintainScout(world: World, engine: Sc2Engine, team: number, own: readonly Actor[], t: number): void {
    if (t < 38 && this.knownEnemyBuildings.size > 0) return

    const cur = this.scoutId !== undefined ? own.find(a => a.id === this.scoutId) : undefined
    if (!cur) {
      this.scoutId = undefined
      const eligible = own.filter(u => u.ready && !this.gmSpawnedIds.has(u.id))
      const scoutCand =
        eligible.find(u => u.kind === 'sc2_reaper' || u.kind === 'sc2_observer' || u.kind === 'sc2_overseer') ??
        eligible.find(u => u.kind === 'sc2_zergling' || u.kind === 'sc2_adept' || u.kind === 'sc2_hellion') ??
        (this.knownEnemyBuildings.size === 0 && t >= 75
          ? eligible.find(u => isSc2WorkerKind(u.kind) && u.id !== this.expandWorkerId)
          : undefined)
      if (!scoutCand) return
      this.scoutId = scoutCand.id
      this.attackSquad.delete(scoutCand.id)
    }

    const scout = own.find(a => a.id === this.scoutId)
    if (!scout) return

    // Pull fast scout back if taking heavy fire after already finding enemy structures
    if (this.knownEnemyBuildings.size > 0 && scout.outOfCombatTicks <= HZ && scout.hp < scout.maxHp * 0.65) {
      const home = own.find(b => isTownHallKind(b.kind) && b.ready)
      if (home && distance(scout, home) > 300) {
        engine.issue({action: 'move', x: home.x, y: home.y, ids: [scout.id]}, team)
        return
      }
    }

    const waypoints = this.buildReconWaypoints(world, team)
    if (!waypoints.length) return
    const target = waypoints[this.scoutCursor % waypoints.length]
    if (world.sees(team, target) || distance(scout, target) < 130) {
      this.scoutCursor = (this.scoutCursor + 1) % waypoints.length
    }
    const nextWp = waypoints[this.scoutCursor % waypoints.length]
    if (!scout.order || distance(scout, nextWp) > 160 && scout.order.action !== 'move' && scout.order.action !== 'advance') {
      const action = this.knownEnemyBuildings.size === 0 && isArmedThreat(scout) ? 'advance' : 'move'
      engine.issue({action, x: nextWp.x, y: nextWp.y, ids: [scout.id]}, team)
    }
  }

  private findBaseDefenseThreat(world: World, team: number, own: readonly Actor[]): {pos: Pos; strength: number} | undefined {
    const structuresAndWorkers = own.filter(a => D[a.kind].building || isSc2WorkerKind(a.kind))
    if (!structuresAndWorkers.length) return undefined

    let primaryIntruder: Actor | undefined
    let bestDist = Infinity
    let totalStrength = 0

    for (const foe of world.actors) {
      if (!world.isEnemy(team, foe.team) || foe.hp <= 0 || foe.garrisonId !== undefined) continue
      if (D[foe.kind].building) continue
      if (world.isCustomGhost(foe) && !world.isDetected(team, foe)) continue
      if (!world.canTarget(team, foe) && !world.sees(team, foe)) continue

      let nearAssetDist = Infinity
      for (const asset of structuresAndWorkers) {
        if (asset.kind === 'sc2_creep_tumor' || asset.kind === 'sc2_auto_turret') continue
        const d = distance(foe, asset)
        if (d < nearAssetDist) nearAssetDist = d
      }
      if (nearAssetDist <= 430) {
        totalStrength += Math.max(40, unitCombatValue(foe))
        if (nearAssetDist < bestDist) {
          bestDist = nearAssetDist
          primaryIntruder = foe
        }
      }
    }

    return primaryIntruder ? {pos: {x: primaryIntruder.x, y: primaryIntruder.y}, strength: totalStrength} : undefined
  }

  private isUnitPinnedOrBusyFighting(u: Actor): boolean {
    if (u.ghost) return true
    if (u.focus !== undefined) return true
    if (u.castAbility !== undefined || u.morphTarget !== undefined) return true
    if (u.burrowed) return true
    if (u.kind === 'sc2_siege_tank_sieged' || u.kind === 'sc2_liberator_ag' || u.kind === 'sc2_warp_prism_phasing') return true
    if (u.firebat && u.firebat.mode === 'push') return true
    return false
  }

  private stepWave(
    world: World,
    engine: Sc2Engine,
    team: number,
    own: readonly Actor[],
    gatherPoint: Pos | undefined,
    t: number,
  ): void {
    const ownById = new Map<number, Actor>()
    for (const a of own) ownById.set(a.id, a)

    // Prune dead units from active attack squad
    for (const id of [...this.attackSquad]) {
      const u = ownById.get(id)
      if (!u || !military(u)) this.attackSquad.delete(id)
    }

    const army = own.filter(u => u.ready && military(u) && u.id !== this.scoutId)
    if (!army.length) return

    // 1. DEFEND STATE: immediate response to enemies attacking our bases / workers
    const threat = this.findBaseDefenseThreat(world, team, own)
    if (threat) {
      const nearbyQueens = own.filter(
        u => u.ready && u.kind === 'sc2_queen' && distance(u, threat.pos) <= 460,
      )
      const homeDefenders = [
        ...army.filter(u => !this.attackSquad.has(u.id) || this.waveState !== 'attack'),
        ...nearbyQueens,
      ]
      const defenderPower = homeDefenders.reduce((s, u) => s + Math.max(90, unitCombatValue(u)), 0)
      const respondents = (defenderPower >= threat.strength * 0.85 && homeDefenders.length > 0)
        ? homeDefenders
        : [...army, ...nearbyQueens] // Major base assault -> recall entire army to defend!

      const toOrder = respondents.filter(u => !this.isUnitPinnedOrBusyFighting(u) && !isPureEscortKind(u.kind))
      if (toOrder.length > 0) {
        engine.issue({action: 'advance', x: threat.pos.x, y: threat.pos.y, ids: toOrder.map(u => u.id)}, team)
      }
      this.escortSupportUnits(engine, team, respondents, threat.pos)
      return
    }

    // 2. RETREAT STATE: regroup at `gatherPoint` when frontline wave is heavily outgunned
    if (this.waveState === 'retreat') {
      if (t >= this.retreatUntilSec || !gatherPoint || this.attackSquad.size === 0) {
        this.waveState = 'gather'
        this.attackSquad.clear()
      } else {
        const retreating: number[] = []
        for (const id of this.attackSquad) {
          const u = ownById.get(id)
          if (!u) continue
          if (distance(u, gatherPoint) <= 170) continue
          if (u.kind === 'sc2_siege_tank_sieged' && !u.morphTarget) {
            engine.issue({action: 'ability', ability: 'tank_mode', ids: [u.id]}, team)
            continue
          }
          if (u.kind === 'sc2_liberator_ag' && !u.morphTarget) {
            engine.issue({action: 'ability', ability: 'liberator_aa_mode', ids: [u.id]}, team)
            continue
          }
          if (u.kind === 'sc2_lurker_burrowed' && !u.morphTarget) {
            engine.issue({action: 'ability', ability: 'unburrow_lurker', ids: [u.id]}, team)
            continue
          }
          if (u.kind === 'sc2_widow_mine' && u.burrowed) {
            engine.issue({action: 'ability', ability: 'unburrow_mine', ids: [u.id]}, team)
            continue
          }
          if (u.order?.action !== 'move') retreating.push(u.id)
        }
        if (retreating.length > 0) {
          engine.issue({action: 'move', x: gatherPoint.x, y: gatherPoint.y, ids: retreating}, team)
        }
        return
      }
    }

    // 3. GATHER -> ATTACK transition & squad reinforcement
    const {pop} = world.population(team)
    const armedCount = army.filter(u => !isPureEscortKind(u.kind)).length
    const minWaveUnits = Math.min(18, 7 + this.wavesLaunched * 2)

    if (this.waveState === 'gather') {
      if ((t >= this.nextWaveSec && armedCount >= minWaveUnits) || pop >= 180 || !gatherPoint) {
        this.attackSquad.clear()
        for (const u of army) this.attackSquad.add(u.id)
        this.waveState = 'attack'
        this.wavesLaunched++
        this.nextWaveSec = t + 36
      } else if (gatherPoint) {
        const stragglers = army.filter(
          u => !this.gmSpawnedIds.has(u.id) && !u.order && !this.isUnitPinnedOrBusyFighting(u) && distance(u, gatherPoint) > 165,
        )
        if (stragglers.length > 0) {
          engine.issue({action: 'advance', x: gatherPoint.x, y: gatherPoint.y, ids: stragglers.map(u => u.id)}, team)
        }
        return
      }
    }

    // 4. ATTACK STATE: evaluate local strength ratio, reinforce in waves, & hunt remaining enemy structures
    if (this.waveState === 'attack') {
      const reserves = army.filter(u => !this.attackSquad.has(u.id))
      if (reserves.length >= 4 || reserves.some(u => isPureEscortKind(u.kind))) {
        for (const r of reserves) this.attackSquad.add(r.id)
      }

      const squadUnits = [...this.attackSquad].map(id => ownById.get(id)).filter((u): u is Actor => !!u)
      const fighters = squadUnits.filter(u => !isPureEscortKind(u.kind))
      if (!fighters.length) {
        this.waveState = 'gather'
        this.attackSquad.clear()
        this.nextWaveSec = Math.max(this.nextWaveSec, t + 20)
        return
      }

      const cx = fighters.reduce((s, u) => s + u.x, 0) / fighters.length
      const cy = fighters.reduce((s, u) => s + u.y, 0) / fighters.length
      const centroid = {x: cx, y: cy}

      // Check MeleeWaveAI retreat trigger when fighting far from home and badly outnumbered
      const ownBases = own.filter(b => isTownHallKind(b.kind) && b.ready)
      const farFromHome = ownBases.every(b => distance(b, centroid) > 520)
      if (farFromHome && pop < 170) {
        const localAllyPower = fighters
          .filter(u => distance(u, centroid) <= 420)
          .reduce((s, u) => s + unitCombatValue(u), 0)
        const localFoePower = world.actors
          .filter(f => world.isEnemy(team, f.team) && f.hp > 0 && world.canTarget(team, f) && distance(f, centroid) <= 420)
          .reduce((s, f) => s + unitCombatValue(f), 0)

        if (localFoePower >= 260 && localAllyPower < localFoePower * 0.48) {
          this.waveState = 'retreat'
          this.retreatUntilSec = t + 11
          this.nextWaveSec = Math.max(this.nextWaveSec, t + 24)
          return
        }
      }

      const goal = this.selectAttackObjective(world, team, centroid)
      const marchers = fighters.filter(u => {
        if (this.isUnitPinnedOrBusyFighting(u)) return false
        if (!u.order) return true
        if (u.order.action === 'advance' && u.order.x !== undefined && u.order.y !== undefined) {
          return u.outOfCombatTicks > 2 * HZ && detHypot(u.order.x - goal.x, u.order.y - goal.y) > 220
        }
        return false
      })
      if (marchers.length > 0) {
        engine.issue({action: 'advance', x: goal.x, y: goal.y, ids: marchers.map(u => u.id)}, team)
      }

      this.escortSupportUnits(engine, team, squadUnits, goal)
    }
  }

  private selectAttackObjective(world: World, team: number, from: Pos): Pos {
    // 1. Closest known enemy structure
    let bestBuilding: Pos | undefined
    let bestDist = Infinity
    for (const pos of this.knownEnemyBuildings.values()) {
      const d = distance(from, pos)
      if (d < bestDist) {
        bestDist = d
        bestBuilding = pos
      }
    }
    if (bestBuilding) return bestBuilding

    // 2. Visible enemy combat unit if no structures are currently known
    const visibleEnemy = world.actors.find(a => world.isEnemy(team, a.team) && a.hp > 0 && world.canTarget(team, a))
    if (visibleEnemy) return {x: visibleEnemy.x, y: visibleEnemy.y}

    // 3. Sweep all map start locations, mineral lines & patrol points so empty main bases never stall the match
    const waypoints = this.buildReconWaypoints(world, team)
    if (!waypoints.length) return mapLayout(world.map).homes[0] ?? from

    for (let tries = 0; tries < waypoints.length; tries++) {
      const wp = waypoints[this.huntCursor % waypoints.length]
      if (!world.sees(team, wp)) return wp
      this.huntCursor = (this.huntCursor + 1) % waypoints.length
    }
    return waypoints[this.huntCursor % waypoints.length]
  }

  /** Keep Medivacs, Observers, Overseers & Ravens accompanying the vanguard combat unit instead of flying solo into AA. */
  private escortSupportUnits(
    engine: Sc2Engine,
    team: number,
    group: readonly Actor[],
    objective: Pos,
  ): void {
    const supports = group.filter(u => isPureEscortKind(u.kind) && !u.castAbility && !u.morphTarget)
    if (!supports.length) return
    const fighters = group.filter(u => !isPureEscortKind(u.kind))
    if (!fighters.length) return

    const vanguard = fighters.slice().sort((a, b) => distance(a, objective) - distance(b, objective))[0]
    const anchor = {
      x: Math.round(vanguard.x - detCos(vanguard.angle) * 42),
      y: Math.round(vanguard.y - detSin(vanguard.angle) * 42),
    }
    const needFollow = supports.filter(s => distance(s, vanguard) > 135 && s.outOfCombatTicks > HZ)
    if (needFollow.length > 0) {
      engine.issue({action: 'move', x: anchor.x, y: anchor.y, ids: needFollow.map(s => s.id)}, team)
    }
  }
}
