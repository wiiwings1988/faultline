// The simulation plane has two world axes. No camera or pixel scale enters a rule.
import { detAtan2, detCos, detHypot, detSin } from '../units/det-math.ts'
import type { MarauderKit, PodLaunch, PodSide } from '../units/missile-pods.ts'
import type { GhostView } from '../units/ghost.ts'
import { FIREBAT, type FirebatState } from '../units/firebat.ts'
import {
  SC2_SCALE, SC2_TERRAN_KINDS, SC2_TERRAN_STATS, SC2_UPGRADES, isSc2Kind, isSc2ProtossKind, isSc2ZergKind,
  type Sc2Race, type Sc2TerranKind,
} from '../units/sc2-terran.ts'

export type { Sc2Race }
export type { MatchRules } from '../units/sc2-terran.ts'
import type { MatchRules } from '../units/sc2-terran.ts'
import type { HeroLoot, HeroView } from '../units/sc-hero-catalog.ts'
import type { CrosscraftMapSource, MapResource, CampState } from '../units/crosscraft-map-types.ts'
export type {
  Wc3UgcAbilityLevelSpec,
  Wc3UgcAbilitySpec,
  Wc3UgcAssetMap,
  Wc3UgcBoardCellView,
  Wc3UgcBoardView,
  Wc3UgcBuffSpec,
  Wc3UgcCoordTransform,
  Wc3UgcDestructableSpec,
  Wc3UgcDialogButtonView,
  Wc3UgcDialogView,
  Wc3UgcItemSpec,
  Wc3UgcPayload,
  Wc3UgcPlacedDestructable,
  Wc3UgcPlacedUnit,
  Wc3UgcPlayerSlot,
  Wc3UgcSavedGameCache,
  Wc3UgcTerrainGrid,
  Wc3UgcUnitSpec,
  Wc3UgcUpgradeSpec,
} from '../units/wc3-ugc-types.ts'
import type { Wc3UgcBoardView, Wc3UgcDialogView } from '../units/wc3-ugc-types.ts'
import { WC3_FOOTPRINTS } from '../units/wc3-footprints.ts'
import { isWc3Kind, WC3_UNIT_SPECS, WC3_DEPENDENCIES, WC3_ABILITIES, type Wc3AbilityLevel } from '../units/wc3-catalog.ts'

export const W = 2560, H = 1664, HZ = 20, CREEP_CELL = 32
export const DAY_TICKS = 150 * HZ
export const DAY_CYCLE_TICKS = 240 * HZ
export const nightAt = (tick:number) => tick % DAY_CYCLE_TICKS >= DAY_TICKS
export function nightWeight(tick:number):number {
  const time = tick % DAY_CYCLE_TICKS
  const twilight = 10 * HZ
  return Math.max(0, Math.min(1, (time - DAY_TICKS + twilight/2) / twilight, (DAY_CYCLE_TICKS - time) / twilight))
}
export type DayPhase = 'morning' | 'day' | 'dusk' | 'night'
export type DayCycleState = {
  readonly phase: DayPhase
  readonly label: '清晨' | '白昼' | '黄昏' | '夜晚'
  readonly shortLabel: '晨' | '昼' | '昏' | '夜'
  readonly hour: number
  readonly minute: number
  readonly clock24: string
  readonly sunArc: number
  readonly moonArc: number
  readonly morning: number
  readonly day: number
  readonly dusk: number
  readonly night: number
}
function cycleSmooth(lo: number, hi: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - lo) / (hi - lo)))
  return t * t * (3 - 2 * t)
}
// A caller may reuse its own sample. Snapshots and GM presets stay immutable.
type DayCycleSample = {-readonly [K in keyof DayCycleState]: DayCycleState[K]}
export function dayCycleAt(tick: number, moonUntil = 0, out?: DayCycleSample): DayCycleState {
  const moonlit = moonUntil > 0 && moonUntil > tick
  const cycleTick = ((tick % DAY_CYCLE_TICKS) + DAY_CYCLE_TICKS) % DAY_CYCLE_TICKS
  const sec = cycleTick / HZ
  // Use the fractional render tick. The arcs reset on the hidden half of
  // each orbit so minute changes in the display cannot step the shadows.
  const sunArc = sec <= 150 ? (sec - 75) / 75 : sec < 195 ? 1 : -1
  const moonArc = moonlit ? 0 : Math.max(-1, Math.min(1, (sec - 195) / 45))
  const totalMin = cycleTick < DAY_TICKS
    ? 360 + Math.floor((cycleTick * 720) / DAY_TICKS)
    : (1080 + Math.floor(((cycleTick - DAY_TICKS) * 720) / (DAY_CYCLE_TICKS - DAY_TICKS))) % 1440
  const hour = Math.floor(totalMin / 60)
  const minute = totalMin % 60
  const clock24 = out && out.hour === hour && out.minute === minute
    ? out.clock24
    : String(hour).padStart(2, '0') + ':' + String(minute).padStart(2, '0')
  // Moonstone forces night lighting and sight while the match clock keeps running.
  const morning = moonlit ? 0 : sec < 34
    ? 0.76 * (1 - cycleSmooth(0, 34, sec))
    : sec >= 220
    ? 0.76 * cycleSmooth(220, 240, sec)
    : 0
  const dusk = moonlit ? 0 : sec >= 114 && sec < 144
    ? cycleSmooth(114, 144, sec)
    : sec >= 144 && sec <= 151
    ? 1
    : sec > 151 && sec < 168
    ? 1 - cycleSmooth(151, 168, sec)
    : 0
  const night = moonlit ? 1 : sec >= 146 && sec < 168
    ? cycleSmooth(146, 168, sec)
    : sec >= 168 && sec <= 220
    ? 1
    : sec > 220
    ? 1 - cycleSmooth(220, 240, sec)
    : 0
  const day = Math.max(0, 1 - Math.min(1, morning + Math.max(dusk, night)))
  const phase: DayPhase = night >= 0.52 && night >= dusk
    ? 'night'
    : dusk >= 0.24
    ? 'dusk'
    : morning >= 0.22
    ? 'morning'
    : 'day'
  const label = phase === 'night' ? '夜晚' : phase === 'dusk' ? '黄昏' : phase === 'morning' ? '清晨' : '白昼'
  const shortLabel = phase === 'night' ? '夜' : phase === 'dusk' ? '昏' : phase === 'morning' ? '晨' : '昼'
  if (!out) return {phase, label, shortLabel, hour, minute, clock24, sunArc, moonArc, morning, day, dusk, night}
  out.phase = phase
  out.label = label
  out.shortLabel = shortLabel
  out.hour = hour
  out.minute = minute
  out.clock24 = clock24
  out.sunArc = sunArc
  out.moonArc = moonArc
  out.morning = morning
  out.day = day
  out.dusk = dusk
  out.night = night
  return out
}

// Invert the clock above. Fractional ticks match the renderer's interpolated
// time, including 17:45, which falls halfway between two simulation ticks.
function dayPreset(hour: number, minute: number): DayCycleState {
  const fromDawn = ((hour + 18) % 24) * 60 + minute
  const tick = fromDawn < 720
    ? fromDawn * DAY_TICKS / 720
    : DAY_TICKS + (fromDawn - 720) * (DAY_CYCLE_TICKS - DAY_TICKS) / 720
  return Object.freeze(dayCycleAt(tick))
}
// Six selectable instants share the same four continuous lighting weights.
export const DAY_PHASE_PRESETS = Object.freeze({
  dawn: dayPreset(5, 0),
  morning: dayPreset(6, 30),
  day: dayPreset(12, 0),
  dusk: dayPreset(17, 45),
  nightfall: dayPreset(19, 30),
  night: dayPreset(0, 0),
})
export type DaytimePreset = keyof typeof DAY_PHASE_PRESETS
export function isDaytimePreset(value: string): value is DaytimePreset {
  return Object.hasOwn(DAY_PHASE_PRESETS, value)
}
export const NEUTRAL_TEAM = 2
export const CAMP_TEAM = 9
export const MAX_TEAM_SLOTS = 16 // 0..9 melee/camps (2 passive, 9 guards camps); 10..15 extended campaign/UGC script slots
export const SIDE_TEAM_IDS: readonly [readonly number[], readonly number[]] = Object.freeze([
  Object.freeze([0, 3, 4, 5]),
  Object.freeze([1, 6, 7, 8]),
])
export const PLAYER_TEAM_COLORS: Readonly<Record<number, string>> = Object.freeze({
  0: '#4ea4ff',
  3: '#22d3ee',
  4: '#34d399',
  5: '#a78bfa',
  1: '#ff5f4c',
  6: '#fb923c',
  7: '#facc15',
  8: '#f472b6',
  10: '#60a5fa',
  11: '#c084fc',
  12: '#2dd4bf',
  13: '#fb7185',
  14: '#a3e635',
  15: '#f59e0b',
})
export type PlayerSide = 0 | 1
export type MatchSeatSpec = {
  readonly team: number
  readonly side: PlayerSide
  readonly slotIndex: number
  readonly kind: 'human' | 'ai'
  readonly name: string
  readonly race: Sc2Race
  /** Omitted in older match requests, which use the match-wide default. */
  readonly rosterMode?: RosterMode
  readonly rules?: MatchRules
  readonly aiProfile: AiProfile
  readonly color?: string
}
export type MatchPlayerInfo = {
  readonly team: number
  readonly side: PlayerSide
  readonly slotIndex: number
  readonly kind: 'human' | 'ai'
  readonly name: string
  readonly race: Sc2Race
  readonly rosterMode?: RosterMode
  readonly color: string
  readonly connected?: boolean
  readonly defeated?: boolean
}
export function isCombatTeam(team: number): boolean {
  return Number.isInteger(team) && team >= 0 && team < MAX_TEAM_SLOTS && team !== NEUTRAL_TEAM && team !== CAMP_TEAM
}
export function sideOfTeam(team: number): PlayerSide {
  return SIDE_TEAM_IDS[1].includes(team) ? 1 : 0
}
export function teamIdForSlot(side: PlayerSide, slotIndex: number): number {
  const list = SIDE_TEAM_IDS[side]
  return list[Math.max(0, Math.min(list.length - 1, slotIndex - 1))]
}
export function colorForTeam(team: number): string {
  return PLAYER_TEAM_COLORS[team] ?? (sideOfTeam(team) === 1 ? '#ff5f4c' : '#4ea4ff')
}
export const REAPER_AIR_RANGE = 4 * SC2_SCALE
export const REAPER_VAULT_SPEED_SCALE = 0.55
export type Scenario = 'classic' | 'training' | 'sc2'
export type RosterMode = 'custom' | 'sc2'
export type SkinMode = 'custom' | 'sc2'
export type VoiceLang = 'zh' | 'en'
export type HotkeyPreset = 'grid' | 'standard'
export type ReliefMapId = 'ashes' | 'storm' | 'local' | 'lab'
export type MapId = 'training' | 'coastal' | ReliefMapId
export function hasRelief(map?:MapId):map is ReliefMapId{return map==='ashes'||map==='storm'||map==='local'||map==='lab'}
const standardSize=Object.freeze({width:W,height:H})
const ashesSize=Object.freeze({width:64*64,height:64*64})
const stormSize=Object.freeze({width:128*64,height:128*64})
export function mapSize(map:MapId='training'){
  if(map==='lab')return terrainLab.size
  return map==='local'?localRegion().size:map==='storm'?stormSize:map==='ashes'?ashesSize:standardSize
}
export type LegacyKind = 'worker' | 'striker' | 'ranger' | 'firebat' | 'marine' | 'medic' | 'hq' | 'bay' | 'relay' | 'turret' | 'ore'
export type Kind = LegacyKind | Sc2TerranKind
export type DebugInfantry = 'firebat' | 'medic' | 'sc2_reaper' | 'sc2_marauder' | 'sc2_ghost'
export type AiProfile = 'none' | 'full' | 'aggressive' | 'tactical' | 'macro'
export type AiDebugAction =
  | 'toggle_tactical'
  | 'toggle_macro'
  | 'fill_energy'
  | 'unlock_all_tech'
  | 'force_attack'
  | 'force_retreat'
  | `set_profile:${AiProfile}`
  | `assign_ai:${Sc2Race}:${AiProfile}`

export type Sc2AiDebugSnapshot = {
  profile: AiProfile
  aiActive: boolean
  aiRace: Sc2Race
  tacticalEnabled: boolean
  macroEnabled: boolean
  waveState: 'gather' | 'attack' | 'retreat'
  squadSize: number
  armySize: number
  enemyAirSeen: boolean
  enemyCloakSeen: boolean
  knownBases: number
  techUnlocked: number
  lastCast?: string
  lastCastTick?: number
}
export type Pos = { x: number, y: number }

// The same world-space measurements drive the command preview and the hit test.
// Unit spells reach the near edge of the target. Point spells use its centre.
export function heroCastReach(range:number,target?:{kind:Kind},id?:string) {
  const reach=range+(target ? D[target.kind].r : 0)
  return id==='Aco2' || id==='Aco3' ? Math.min(CAST_EXTENTS.rider.limit,reach) : reach
}

// Distances outside the normal talent range / radius fields, in world units.
export const CAST_EXTENTS = {
  Aent:{gold:336,gas:704,snap:76}, tree:{snap:56}, rider:{limit:110},
  Asps:{transfer:263}, Arai:{corpse:170}, Amfl:{trigger:282}, Ahwd:{heal:185},
  scx_bastion_q:{inner:36}, scx_shade_r:{inner:60}, scx_thorn_r:{inner:80},
  scx_thorn_q:{acquire:38}, scx_mind_w:{trigger:38}, scx_flicker_w:{isolation:95},
  scx_mind_q:{attack:165},
} as const
export function entangleReach(rules?:MatchRules,gold=false) {
  return rules==='warcraft' || gold ? CAST_EXTENTS.Aent.gold : CAST_EXTENTS.Aent.gas
}
export function hyperionPath(a:Pos,p:Pos,length:number,width:number,height:number) {
  const span=Math.max(1,detHypot(p.x-a.x,p.y-a.y)), dx=(p.x-a.x)/span, dy=(p.y-a.y)/span
  const end=(d:number)=>({x:Math.max(32,Math.min(width-32,p.x+dx*d/2)),y:Math.max(32,Math.min(height-32,p.y+dy*d/2))})
  return {start:end(-length),to:end(length)}
}

export function creepTumorRings(radius:number) {
  return Math.max(1,Math.round(radius/CREEP_CELL))
}

export const WC_HERO_AURA_RADIUS = 337.5
export const WC_HERO_AURAS:readonly string[] = ['AHad','AUau','AUav','AOae','AEar','AEah','AHab']
export const WC_WAVE_MIN_DISTANCE = .01
export const WC_POINT_WAVES:readonly string[] = ['AOsh','AUim','AUcs','ANbf']
// Blink uses Ebl1/Ebl2 (maximum/minimum), not the all-map Rng sentinel.
export function wcBlinkMinimum(row:Wc3AbilityLevel=WC3_ABILITIES.AEbl.levelStats[0]) {
  return Number(row.data.B)*.375
}
export function wcChannelReach(row:Wc3AbilityLevel) {
  return row.area * .375
}

export function wcWaveProfile(id:string,row:Wc3AbilityLevel) {
  // AUim.Area is the full width. The other wave rows give a radius.
  const near = row.area * .375 * (id==='AUim' ? .5 : 1)
  return {
    reach:Number(id==='AUim' ? row.data.A : row.data.C)*.375,
    near, far:id==='AUim' ? near : Number(row.data.D)*.375,
  }
}

export function impaleTravelTicks(row:Wc3AbilityLevel) {
  return Math.max(1,Math.round(Number(row.data.B)*HZ))
}

// PLACEHOLDER_WC3. MissileSpeed in the supplied race ability functions.
// Impale uses a travel time instead. Forked Lightning resolves immediately.
export function wcWaveTicks(id:string,row:Wc3AbilityLevel) {
  if(id==='AUim')return impaleTravelTicks(row)
  const speed=id==='AUcs'?1100:id==='AOsh'||id==='ANbf'?1050:0
  return speed ? Math.max(1,Math.ceil(Number(row.data.C)*HZ/speed)) : 0
}

export function wcWaveHalfWidth(profile:ReturnType<typeof wcWaveProfile>,along:number) {
  return profile.near + (profile.far-profile.near)*Math.min(1,along/profile.reach)
}
export type Rock = Pos & { r: number }
export const rocks: Rock[] = [
  [220,560,100], [345,540,80], [433,476,55], [729,514,84], [838,515,59],
  [878,788,61], [990,805,78], [1064,875,47], [1040,1400,83], [1150,1480,83], [1290,1560,88],
  [160,1470,85], [290,1530,72], [360,1590,65], [70,840,68],
].flatMap(([x,y,r]) => [{x,y,r}, {x:W-x, y:H-y, r}])
export const homes = [{x:510, y:1130}, {x:2050, y:534}]
export const bays = [{x:746, y:1050}, {x:1814, y:614}]
export const ores: Pos[] = [
  [304,970], [229,1038], [217,1135], [274,1218], [359,1280],
  [632,225], [714,188], [779,245], [1215,792], [1248,885],
].flatMap(([x,y]) => [{x,y}, {x:W-x, y:H-y}])

// Time and cooldown in seconds. Range measures distance to the target's edge.
export type Stat = {
  name: string, r: number, hp: number, cost: number, gas?: number, time: number, pop: number, cap: number,
  speed: number, range: number, damage: number, cd: number, sight: number, building: boolean
}
type Stats = Pick<Stat, 'r' | 'hp'> & Partial<Omit<Stat, 'name' | 'building' | 'r' | 'hp'>>

function stat(name: string, spec: Stats): Stat {
  return {
    name, building:!spec.speed, cost:0, time:0, pop:0, cap:0, speed:0,
    range:0, damage:0, cd:0, sight:0, ...spec
  }
}
const sc2StatEntries = Object.fromEntries(
  SC2_TERRAN_KINDS.map(k => {
    const s = SC2_TERRAN_STATS[k]
    const w = k === 'wc3_etrp' ? s.weapons[1] : s.weapons[0]
    return [k, {
      name: s.name, r: s.r, hp: s.hp, cost: s.cost, gas: s.gas, time: s.time,
      pop: s.pop, cap: s.cap, speed: s.speed,
      range: w ? w.range : 0, damage: w ? w.damage * w.attacks : 0, cd: w ? w.cd : 0,
      sight: s.sight, building: s.building,
    } satisfies Stat]
  }),
) as Record<Sc2TerranKind, Stat>

// Custom infantry tuning. The beam measures centre-to-centre distance and is not a weapon.
export const MEDIC = Object.freeze({
  armor: 1, energyStart: 50, energyMax: 200, energyRegen: 0.7875,
  range: 80, healingPerSecond: 12.6, hpPerEnergy: 3,
})

export const D: Record<Kind, Stat> = {
  worker: stat('采掘车', {
    r:15, hp:70, cost:50, time:5, pop:1, speed:94, range:25, damage:4, cd:1, sight:270
  }),
  striker: stat('铁卫机甲', {
    r:19, hp:195, cost:65, time:5, pop:2, speed:98, range:30, damage:24, cd:.75, sight:290
  }),
  ranger: stat('游隼战车', {
    r:17, hp:108, cost:95, time:7, pop:2, speed:87, range:178, damage:18, cd:.9, sight:325
  }),
  firebat: stat('火蝠 07', {
    r:22, hp:240, cost:100, time:8, pop:2, speed:86, sight:290, range:FIREBAT.basicReach,
    // One second of continuous fire for the shared stats display.
    damage:FIREBAT.basicDps, cd:1
  }),
  // Shield-equipped GM sample. No production slot or supply reservation.
  marine: stat('机枪兵', {
    r:14, hp:55, speed:100, sight:300, range:160, damage:6, cd:.85
  }),
  medic: stat('医疗兵', {r:13, hp:60, speed:110, sight:288, cost:50, gas:25, pop:1, time:19}),
  hq: stat('指挥中枢', {r:82, hp:1350, cost:300, time:20, cap:22, sight:520}),
  bay: stat('铸造厂', {r:65, hp:710, cost:140, time:12, sight:375}),
  relay: stat('供能塔', {r:39, hp:370, cost:85, time:7, cap:16, sight:290}),
  turret: stat('哨戒塔', {r:36, hp:455, cost:130, time:11, range:215, damage:19, cd:.65, sight:340}),
  ore: stat('辉晶矿', {r:32, hp:6000}),
  ...sc2StatEntries,
}

// These geometry queries are shared by the command preview, rules and AI.
// D[kind].r remains the combat radius, including while upgrading.
export function placementRadius(kind:Kind):number {
  return (isWc3Kind(kind) ? WC3_FOOTPRINTS[kind]?.[0] : undefined) ?? D[kind].r
}

export function wallRadius(kind:Kind):number {
  return (isWc3Kind(kind) ? WC3_FOOTPRINTS[kind]?.[1] : undefined) ?? D[kind].r
}

export function movingRadius(e:{kind:Kind,uprooted?:boolean}):number {
  if (e.uprooted && isWc3Kind(e.kind)) return WC3_FOOTPRINTS[e.kind]?.[2] ?? D[e.kind].r
  return D[e.kind].r
}

export type Action = 'move' | 'attack' | 'advance' | 'harvest' | 'return_cargo' | 'build' | 'halt_build' | 'train' |
  'stop' | 'hold' | 'rally' | 'cancel' | 'push' | 'cease' |
  'patrol' | 'research' | 'ability' | 'repair' | 'heal' | 'load'
export type Command = {
  ids: number[], action: Action, x?: number, y?: number, target?: number,
  kind?: Kind, append?: boolean, ability?: string, upgrade?: string, autocast?: boolean
}
/** Public command destinations, not a navigation mesh or a formation slot. */
export type OrderPathPoint = Pos & {
  action: 'move' | 'attack' | 'advance' | 'patrol'
  target?: number
  returning?: true
  breakBefore?: true
  patrolStart?: Pos
}
export type WorkerResource = 'gold' | 'lumber' | 'mineral' | 'gas'
// Detached snapshot. Build and progress are 0..1. Angle in radians from +x toward +y.
export type Entity = Pos & {
  resource?: MapResource
  boundSlot?: number
  entangledBy?: number
  camp?: CampState
  heroView?: HeroView
  canTargetTrees?: boolean
  tunnelExitReady?: boolean
  firstHeroFree?: boolean
  unavailableHeroes?: Kind[]
  unsummoning?: true
  factionJob?: string
  sacrificing?: true
  work?: {action:'harvest'|'build'|'repair',target:number,resource?:WorkerResource}
  militiaSeconds?: number
  autoRepair?: boolean
  sc2Autocast?: import('../units/sc2-autocast.ts').Sc2AutocastOverrides
  interceptors?: number
  preferAir?: boolean
  rules?: MatchRules
  sight?: number
  ugcRawcode?: string
  ugcModel?: string
  ugcIcon?: string
  customName?: string
  scriptAnim?: string
  scale?: number
  flyHeight?: number
  vertexAlpha?: number
  vertexTint?: readonly [number, number, number]
  invulnerable?: boolean
  unselectable?: boolean
  hero?: boolean
  id: number, kind: Kind, team: number, hp: number, maxHp?: number, angle: number, hullAngle?: number, moving?: boolean,
  /** Terran units with the same kind may use different rules and models on opposing seats. */
  rosterMode?: RosterMode,
  cargo?: number, gasCargo?: number, reserve?: number, activeGas?: boolean, halted?: boolean, gathering?: boolean,
  firing?: boolean, order?: string, target?: number, build?: number,
  orderPath?: readonly OrderPathPoint[]
  queue?: Kind[], progress?: number, reactorJob?: Kind, reactorProgress?: number, rally?: Pos, firebat?: FirebatState, started?: boolean,
  energy?: number, maxEnergy?: number, shields?: number, maxShields?: number, powered?: boolean, armor?: number, flying?: boolean,
  healingTarget?: number, medicTarget?: number,
  cloaked?: boolean, detected?: boolean, burrowed?: boolean, stimmed?: boolean,
  combatReady?: boolean, aimAir?: boolean, shielded?: boolean, mirrorArmor?: boolean, wireframeKey?: string,
  moveRate?: number, attackRate?: number, attackWindup?: number, attackSlot?: 1|2, marauderWalkRate?: number,
  /** 04A rack fraction, including closed (0). Guide IDs are visibility-filtered. */
  podOpen?: number, podTargetId?: number,
  ghostKit?: true, ghost?: GhostView,
  /** Visible 04A erosion in thousandths. Only the simulation decides whether armour is reduced. */
  mirrorCoverage?: number, mirrorBroken?: true,
  anvil?: boolean,
  anvilSwing?: {side: 'left' | 'right', phase: 'windup' | 'recovery', progress: number},
  cargoCount?: number, cargoCap?: number, passengers?: Kind[], passengerIds?: number[], addonId?: number, parentId?: number,
  research?: string, morphTarget?: Kind, morphProgress?: number, liberatorZone?: {x: number, y: number, r: number},
  spell?: string, castWindup?: number, lifeRatio?: number, cooldowns?: Record<string, number>,
  /** Remaining steps at current speed (estimate), and actual planar distance fraction. */
  cliffJumpTicks?: number,
  cliffProgress?: number,
  cliffHeights?: readonly [number, number] | readonly [number, number, number],
  workers?: number, workersMax?: number, activeWorkers?: number,
  tumorSpent?: boolean, generatingCreep?: boolean, uprooted?: boolean,
  guardianShield?: boolean, chronoBoosted?: boolean, prismatic?: boolean, fungalSlowed?: boolean,
  lockTargetId?:number, afterburning?:true, armorDebuffed?:true, injecting?:true, extraSupply?:true,
  abilityCharge?:'yamato_cannon'|'tactical_jump', barrierActive?:true,
}

type FormParticipant = {scForm?:HeroView['scForm'],heroView?:HeroView}
type MedicParticipant = Pick<Entity, 'id' | 'kind' | 'team' | 'hp' | 'flying'> & FormParticipant
function vehicleForm(target:FormParticipant){
  const form=target.scForm??target.heroView?.scForm
  return form==='odin'||form==='dragoon'
}

/** Flight research changes movement and targeting, not the Reaper pilot's eligibility for care. */
export function inTerranHealingLayer(target: Pick<Entity, 'kind' | 'flying'>): boolean {
  return !target.flying || target.kind === 'sc2_reaper'
}

/** Shared snapshot/command eligibility. A full-health ally may still be approached. */
export function canMedicHeal(healer: MedicParticipant, target: MedicParticipant, allied = false): boolean {
  if ((healer.kind !== 'medic' && healer.kind !== 'sc2_camp_medic') || healer.hp <= 0 || healer.id === target.id ||
      (!allied && healer.team !== target.team) || target.hp <= 0 || !inTerranHealingLayer(target) || D[target.kind].building) return false
  if (vehicleForm(target)) return false
  if (!isSc2Kind(target.kind)) return target.kind === 'marine' || target.kind === 'firebat' || target.kind === 'medic'
  const attrs = SC2_TERRAN_STATS[target.kind].attributes
  return attrs.includes('Biological') && !attrs.includes('Mechanical')
}

type SpellUnit = Pick<Entity,'id'|'team'|'kind'|'hero'|'flying'|'invulnerable'> & FormParticipant

/** Shared by simulated actors and visible cursor targets. Do not infer
 * unreported statuses, mana or exact health from a rounded player frame. */
export function matchesAbilityProfile(caster:SpellUnit,target:SpellUnit,id:string,ally:boolean,rank=1):boolean {
  const kind = target.kind
  const building = D[kind].building
  const organic = isSc2Kind(kind) ? !vehicleForm(target)&&SC2_TERRAN_STATS[kind].attributes.includes('Biological') :
    kind==='marine' || kind==='medic' || kind==='firebat'
  const wc = isWc3Kind(kind) ? WC3_UNIT_SPECS[kind] : undefined
  const undead = !!wc?.undead
  const flags = WC3_ABILITIES[id]?.levelStats[rank-1]?.targets
  if (target.team===NEUTRAL_TEAM || (!ally && target.invulnerable)) return false
  if (flags?.length) {
    if (flags.includes('notself') && caster.id===target.id || flags.includes('nonhero') && target.hero) return false
    if (flags.includes('organic') && !organic || flags.includes('nonancient') && wc?.ancient) return false
    if (flags.includes('player') && !flags.includes('ally') && !flags.includes('enemy') && caster.team!==target.team) return false
    if (building && !flags.includes('structure')) return false
    if (!building && flags.includes('structure') && !flags.includes('air') && !flags.includes('ground')) return false
    if (flags.includes('nonsapper') && kind==='wc3_ngsp') return false
    if (!building && (target.flying ? flags.includes('ground') && !flags.includes('air') :
        flags.includes('air') && !flags.includes('ground'))) return false
  }
  if (!ally && (flags || id==='feedback' || id==='abduct') && isWc3Kind(kind) &&
      WC3_DEPENDENCIES[kind].abilities.some(a=>a==='Amim' || a==='ACmi')) return false
  switch (id) {
    case 'AUdc': return undead===ally
    case 'AHhb': return undead!==ally
    case 'AUdr': case 'AUdp': return undead && caster.id!==target.id && !target.invulnerable
    case 'Aco2': return kind==='wc3_ehip' && caster.team===target.team
    case 'Aco3': return kind==='wc3_earc' && caster.team===target.team
    case 'Asac': return kind==='wc3_uaco'
    case 'Alam': return kind==='wc3_usap'
    case 'scx_shade_q':return !ally&&!building&&!vehicleForm(target)&&!(isSc2Kind(kind)&&SC2_TERRAN_STATS[kind].attributes.includes('Mechanical'))
    case 'scx_shade_w':return !ally&&!building&&!target.hero&&D[kind].pop>0&&D[kind].pop<=rank+1
    case 'scx_ram_q':case 'scx_flicker_w':case 'scx_weaver_q':return !ally&&!target.flying&&!building
    case 'scx_matron_w':return caster.id!==target.id&&ally&&organic&&!undead&&(!building||caster.team===target.team)
    case 'scx_matron_r':return caster.team===target.team&&(kind==='scx_tumor'||building&&isSc2ZergKind(kind)&&kind!=='sc2_creep_tumor')
    case 'scx_mind_r':return !target.hero&&!building&&isSc2ZergKind(kind)&&caster.team===target.team
    case 'scx_oracle_w':return !target.hero&&ally&&!building
    case 'scx_mind_q':return ally&&!building
    case 'scx_oracle_e':case 'scx_weaver_dq':case 'scx_weaver_dw':return !ally&&!building
    case 'transfusion': return ally && (isSc2ZergKind(kind) || organic && !building)
    case 'snipe': return !ally && organic && !building
    case 'feedback': case 'lock_on': case 'anti_armor_missile': case 'yamato_cannon': return !ally
    case 'abduct': return !building && caster.id!==target.id
    case 'spawn_larva': case 'extra_supplies': case 'chrono_boost': return caster.team===target.team
    default: return true
  }
}

export type DamageKind = 'impact' | 'fire' | 'explosive'
export type DeathType =
  | 'normal'
  | 'blast'
  | 'fire'
  | 'disintegrate'
  | 'eviscerate'
  | 'silentkill'
  | 'electrocute'
  | 'eat'
  | 'squish'
  | 'timeout'
  | 'under_construction'
  | 'salvage'
  | 'remove'

export const ALL_DEATH_TYPES: readonly DeathType[] = [
  'normal', 'blast', 'fire', 'disintegrate', 'eviscerate', 'silentkill',
  'electrocute', 'eat', 'squish', 'timeout', 'under_construction', 'salvage', 'remove',
]

export function defaultDeathTypeForCause(cause: DamageKind): DeathType {
  if (cause === 'fire') return 'fire'
  if (cause === 'explosive') return 'blast'
  return 'normal'
}

// A launch includes the physical cell. Impact events carry only the
// frozen visual cue, never the attacker's identity or launch coordinates.
export type PodCue = (PodLaunch & {podAdjacency?: true}) | {podAdjacency: true}
export type HeroArtCue = 'recipient'|'spawn'|'expire'|'pulse'
export type SpellVisualDetails = {replenishLife:number,replenishMana:number} | {impaleYaw:number} | {spellArt:HeroArtCue} | {spellLevel:number}

export type FX = Pos & {
  id?: number, tick?: number, sourceKind?: Kind, fromId?: number, targetId?: number, travelSeconds?: number, weaponSlot?: 1|2
  /** Presentation only. No item id, inventory or emitter position on contacts. */
  wcRace?: import('../units/wc3-types.ts').Wc3Race, siteId?: number
  trackedMissile?: true, releaseOnly?: true, interrupted?: true, supported?: true
  orb?: 'fire'|'frost'|'lightning'|'venom'|'corruption'
  wcContact?: {shot?: number, weapon?: string, spell?: string, attackSpellId?:string, orb?: FX['orb']}
  hitDamage?: number, hitAngle?: number, corpseUntil?: number
  hitElement?: 'frost'|'poison'|'death'|'holy'
  spellId?: string, seconds?: number, missileIndex?: number, phase?: 'cast'|'hit'|'end'|'land'
  resource?: WorkerResource, amount?: number, inPlace?: true
  replenishLife?: number, replenishMana?: number, impaleYaw?: number
  spellArt?: HeroArtCue, attackSpellId?: string, spellLevel?: number
  scAbility?:string, scPhase?:'depart'|'arrive'|'impact'
  type: 'shot' | 'hit' | 'mirror' | 'blast' | 'mine' | 'delivery' | 'ready' | 'hurt' | 'ambush' | 'spell', tx?: number, ty?: number, team: number
  /** Ambush is addressed exclusively to the victim's team. No attacker identity or exact origin. */
  bearing?: number, level?: 1 | 2 | 3, search?: Pos & {r: number}
  shooterId?: number, healTargetId?: number, readyUnitId?: number, style?: string, radius?: number, weaponEffect?: string
  // Hit and loss snapshots identify only the victim. A blast reports a
  // confirmed loss independently of the damage that caused it.
  subject?: Pick<Entity,'id'|'kind'|'angle'|'rosterMode'|'shielded'|'build'|'flying'|'mirrorArmor'|'anvil'|'podOpen'|'ghostKit'|'ghost'>
  anvilSide?: 'left' | 'right'
  podSide?: PodSide, podCell?: number, podFlight?: number, podTargetId?: number
  podAdjacency?: true
  targetAir?: boolean
  /** Only visible armored targets need the actual hit event to resolve shot visuals. */
  mirrorTargetId?: number
  cause?: DamageKind
  deathType?: DeathType
}
export type ScannerZone = { x: number, y: number, r: number, team: number, spellId?:string }
export type HazardZoneSnapshot = {
  kind: 'psi_storm' | 'corrosive_bile' | 'purification_nova' | 'blinding_cloud'
  x: number
  y: number
  r: number
  team: number
  progress: number
}
export type CreepSnapshot = {
  cols: number
  rows: number
  cell: number
  revision: number
  runs: number[]
}
export type CreepFieldLike =
  | CreepSnapshot
  | {
      hasCreepAt(x: number, y: number): boolean
      footprintTouchesCreep(p: Pos, radius: number): boolean
    }
export type CheatId =
  | 'show_me_the_money'
  | 'whats_mine_is_mine'
  | 'breathe_deep'
  | 'black_sheep_wall'
  | 'operation_cwal'
  | 'power_overwhelming'
  | 'food_for_thought'
  | 'modify_the_phase_variance'
  | 'the_gathering'
  | 'something_for_nothing'
  | 'medieval_man'
  | 'staying_alive'
  | 'there_is_no_cow_level'
  | 'game_over_man'

export type CheatSnapshot = {
  mapRevealed?: boolean
  fastBuild?: boolean
  godMode?: boolean
  ignoreSupply?: boolean
  freeTech?: boolean
  freeCast?: boolean
  stayingAlive?: boolean
}

export interface CheatSpec {
  readonly id: CheatId
  readonly code: string
  readonly aliases: readonly string[]
  readonly nameZh: string
  readonly descZh: string
  readonly toggleKey?: keyof CheatSnapshot
}

export const STARCRAFT_CHEATS: readonly CheatSpec[] = [
  {
    id: 'show_me_the_money',
    code: 'show me the money',
    aliases: ['smolders', 'greedisgood'],
    nameZh: '+10000 矿气',
    descZh: '立即获得 10,000 晶矿与 10,000 高能瓦斯',
  },
  {
    id: 'whats_mine_is_mine',
    code: 'whats mine is mine',
    aliases: ["what's mine is mine", 'jaynestown'],
    nameZh: '+500 晶矿',
    descZh: '立即获得 500 晶矿 / 辉晶',
  },
  {
    id: 'breathe_deep',
    code: 'breathe deep',
    aliases: ['realmendrilldeep'],
    nameZh: '+500 瓦斯',
    descZh: '立即获得 500 高能瓦斯',
  },
  {
    id: 'black_sheep_wall',
    code: 'black sheep wall',
    aliases: ['tooktheredpill', 'took the red pill', 'iseedeadpeople'],
    nameZh: '全图视野',
    descZh: '开关全图迷雾透视与全图反隐（主画面 + 小地图 + 菌毯）',
    toggleKey: 'mapRevealed',
  },
  {
    id: 'operation_cwal',
    code: 'operation cwal',
    aliases: ['catfoodforprawnguns', 'cat food for prawn guns', 'warpten'],
    nameZh: '极速建造',
    descZh: '开关我方 20 倍极速建造、产兵、变形与科技研发',
    toggleKey: 'fastBuild',
  },
  {
    id: 'power_overwhelming',
    code: 'power overwhelming',
    aliases: ['terribleterribledamage', 'terrible terrible damage', 'whosyourdaddy'],
    nameZh: '我方无敌',
    descZh: '开关我方全体单位与建筑免疫伤害',
    toggleKey: 'godMode',
  },
  {
    id: 'food_for_thought',
    code: 'food for thought',
    aliases: ['moredotsmoredots', 'more dots more dots', 'pointbreak'],
    nameZh: '无视补给',
    descZh: '开关突破人口/补给上限限制（无需造补给站/王虫/水晶塔）',
    toggleKey: 'ignoreSupply',
  },
  {
    id: 'modify_the_phase_variance',
    code: 'modify the phase variance',
    aliases: ['sosayweall', 'so say we all', 'synergy'],
    nameZh: '无视科技树',
    descZh: '开关无视前置建筑、科技实验室与技能研发条件',
    toggleKey: 'freeTech',
  },
  {
    id: 'the_gathering',
    code: 'the gathering',
    aliases: ['hanshotfirst', 'han shot first', 'thereisnospoon'],
    nameZh: '无限能量',
    descZh: '开关我方施法不耗能量、技能零冷却并立即补满能量',
    toggleKey: 'freeCast',
  },
  {
    id: 'something_for_nothing',
    code: 'something for nothing',
    aliases: ['iamironman', 'i am iron man'],
    nameZh: '攻防护盾 +1级',
    descZh: '所有武器、护甲与护盾等级逐级 +1（Lv.1 → Lv.2 → Lv.3）',
  },
  {
    id: 'medieval_man',
    code: 'medieval man',
    aliases: ['horadriccube', 'horadric cube'],
    nameZh: '解锁全兵种技能',
    descZh: '立即解锁全部兵种主动技能与专属被动（不改攻防等级）',
  },
  {
    id: 'staying_alive',
    code: 'staying alive',
    aliases: ['nevergiveupneversurrender'],
    nameZh: '锁定不结算',
    descZh: '开关沙盒不判胜负（摧毁全部建筑后继续留在战局演练）',
    toggleKey: 'stayingAlive',
  },
  {
    id: 'there_is_no_cow_level',
    code: 'there is no cow level',
    aliases: ['tyuhasleftthegame', 'all your base are belong to us', 'allyourbasearebelongtous'],
    nameZh: '直接获胜',
    descZh: '立即判定本局战区胜利',
  },
  {
    id: 'game_over_man',
    code: 'game over man',
    aliases: ['gg', 'somebody set up us the bomb'],
    nameZh: '直接战败',
    descZh: '立即判定本局战败结算',
  },
]

function normalizeCheatKey(raw: string): string {
  return raw.trim().toLowerCase().replace(/[\s_\-:/·.']/g, '')
}

export interface GmUpgradeChainSpec {
  readonly key: string
  readonly race: Sc2Race
  readonly category: 'weapon' | 'armor' | 'shield'
  readonly nameZh: string
  readonly steps: readonly [string, string, string]
  readonly aliases: readonly string[]
}

export interface GmTechAbilitySpec {
  readonly id: string
  readonly race: Sc2Race
  readonly nameZh: string
  readonly unitZh: string
  readonly aliases: readonly string[]
}

export const GM_UPGRADE_CHAINS: readonly GmUpgradeChainSpec[] = [
  // Terran
  {
    key: 'infantry_weapons', race: 'terran', category: 'weapon', nameZh: '步兵武器',
    steps: ['infantry_weapons_1', 'infantry_weapons_2', 'infantry_weapons_3'],
    aliases: ['infantryweapons', 'bioattack', '步兵武器', '步兵攻击'],
  },
  {
    key: 'infantry_armor', race: 'terran', category: 'armor', nameZh: '步兵护甲',
    steps: ['infantry_armor_1', 'infantry_armor_2', 'infantry_armor_3'],
    aliases: ['infantryarmor', 'bioarmor', '步兵护甲', '步兵防御'],
  },
  {
    key: 'vehicle_weapons', race: 'terran', category: 'weapon', nameZh: '战车武器',
    steps: ['vehicle_weapons_1', 'vehicle_weapons_2', 'vehicle_weapons_3'],
    aliases: ['vehicleweapons', 'mechattack', '战车武器', '机械攻击'],
  },
  {
    key: 'ship_weapons', race: 'terran', category: 'weapon', nameZh: '星舰武器',
    steps: ['ship_weapons_1', 'ship_weapons_2', 'ship_weapons_3'],
    aliases: ['shipweapons', 'terranairweapons', '星舰武器', '人族空军攻击'],
  },
  {
    key: 'vehicle_plating', race: 'terran', category: 'armor', nameZh: '车舰装甲',
    steps: ['vehicle_plating_1', 'vehicle_plating_2', 'vehicle_plating_3'],
    aliases: ['vehicleplating', 'mecharmor', 'shipplating', '车舰装甲', '战车装甲'],
  },
  // Zerg
  {
    key: 'zerg_melee', race: 'zerg', category: 'weapon', nameZh: '近战攻击',
    steps: ['zerg_melee_1', 'zerg_melee_2', 'zerg_melee_3'],
    aliases: ['zergmelee', 'meleeattacks', '近战攻击', '异虫近战'],
  },
  {
    key: 'zerg_missile', race: 'zerg', category: 'weapon', nameZh: '远程攻击',
    steps: ['zerg_missile_1', 'zerg_missile_2', 'zerg_missile_3'],
    aliases: ['zergmissile', 'missileattacks', '远程攻击', '异虫远程'],
  },
  {
    key: 'zerg_carapace', race: 'zerg', category: 'armor', nameZh: '地面甲壳',
    steps: ['zerg_carapace_1', 'zerg_carapace_2', 'zerg_carapace_3'],
    aliases: ['zergcarapace', 'groundcarapace', '地面甲壳', '异虫护甲'],
  },
  {
    key: 'zerg_flyer_attack', race: 'zerg', category: 'weapon', nameZh: '飞龙空攻',
    steps: ['zerg_flyer_attack_1', 'zerg_flyer_attack_2', 'zerg_flyer_attack_3'],
    aliases: ['zergflyerattack', 'flyerattacks', '飞行攻击', '飞龙攻击', '异虫空攻'],
  },
  {
    key: 'zerg_flyer_carapace', race: 'zerg', category: 'armor', nameZh: '飞龙甲壳',
    steps: ['zerg_flyer_carapace_1', 'zerg_flyer_carapace_2', 'zerg_flyer_carapace_3'],
    aliases: ['zergflyercarapace', 'flyercarapace', '飞行甲壳', '飞龙甲壳', '异虫空防'],
  },
  // Protoss
  {
    key: 'protoss_ground_weapons', race: 'protoss', category: 'weapon', nameZh: '地面武器',
    steps: ['protoss_ground_weapons_1', 'protoss_ground_weapons_2', 'protoss_ground_weapons_3'],
    aliases: ['protossgroundweapons', '星灵地面武器', '神族地面武器', '地面武器'],
  },
  {
    key: 'protoss_ground_armor', race: 'protoss', category: 'armor', nameZh: '地面护甲',
    steps: ['protoss_ground_armor_1', 'protoss_ground_armor_2', 'protoss_ground_armor_3'],
    aliases: ['protossgroundarmor', '星灵地面护甲', '神族地面护甲', '地面护甲'],
  },
  {
    key: 'protoss_shields', race: 'protoss', category: 'shield', nameZh: '等离子护盾',
    steps: ['protoss_shields_1', 'protoss_shields_2', 'protoss_shields_3'],
    aliases: ['protossshields', 'shields', '等离子护盾', '星灵护盾', '神族护盾'],
  },
  {
    key: 'protoss_air_weapons', race: 'protoss', category: 'weapon', nameZh: '空中武器',
    steps: ['protoss_air_weapons_1', 'protoss_air_weapons_2', 'protoss_air_weapons_3'],
    aliases: ['protossairweapons', '星灵空中武器', '神族空攻', '空中武器'],
  },
  {
    key: 'protoss_air_armor', race: 'protoss', category: 'armor', nameZh: '空中护甲',
    steps: ['protoss_air_armor_1', 'protoss_air_armor_2', 'protoss_air_armor_3'],
    aliases: ['protossairarmor', '星灵空中护甲', '神族空防', '空中护甲'],
  },
]

/** GM bypasses costs and prerequisites but honors roster-only research. */
export function gmAllowsUpgrade(id: string, roster?: RosterMode, kit: MarauderKit = '04A'): boolean {
  if (id === 'concussive_shells') return roster === 'sc2'
  if (id === 'marauder_mirror_armor' && kit !== 'anvil') return false
  return !SC2_UPGRADES[id]?.customOnly || roster === 'custom'
}

export const GM_TECH_ABILITIES: readonly GmTechAbilitySpec[] = [
  // Terran
  {id: 'stimpack', race: 'terran', nameZh: '兴奋剂', unitZh: '枪兵/重步兵', aliases: ['stim', 'stimpack', '兴奋剂']},
  {id: 'combat_shield', race: 'terran', nameZh: '战斗护盾', unitZh: '枪兵+10血', aliases: ['combatshield', 'shieldwall', '战斗护盾', '盾牌']},
  {id: 'concussive_shells', race: 'terran', nameZh: '震撼弹', unitZh: '劫掠者命中减速', aliases: ['concussive', 'concussiveshells', '震撼弹']},
  {id: 'reaper_flight', race: 'terran', nameZh: '飞羽升空', unitZh: '死神升空', aliases: ['reaperflight', 'jetpack', '飞羽', '飞羽系统', '死神升空']},
  {id: 'marauder_mirror_armor', race: 'terran', nameZh: '镜面装甲', unitZh: '砧式铁卫', aliases: ['mirrorarmor', '镜面装甲', '镜甲']},
  {id: 'infernal_preigniter', race: 'terran', nameZh: '地狱预燃器', unitZh: '恶火蓝火', aliases: ['blueflame', 'preigniter', 'infernalpreigniter', '蓝火', '地狱预燃器']},
  {id: 'personal_cloaking', race: 'terran', nameZh: '单兵隐形', unitZh: '幽灵隐形', aliases: ['personalcloaking', 'ghostcloak', '单兵隐形', '幽灵隐形']},
  {id: 'cloaking_field', race: 'terran', nameZh: '隐形力场', unitZh: '女妖隐形', aliases: ['cloakingfield', 'bansheecloak', '隐形力场', '女妖隐形']},
  {id: 'weapon_refit', race: 'terran', nameZh: '大和炮改装', unitZh: '战列巡航舰', aliases: ['yamato', 'weaponrefit', '大和炮', '武器改装']},
  {id: 'hisec_autotracking', race: 'terran', nameZh: '高频追踪', unitZh: '防空射程+1', aliases: ['hisec', 'autotracking', 'hisecautotracking', '高频追踪', '高频自动追踪']},
  {id: 'building_armor', race: 'terran', nameZh: '新钢装甲', unitZh: '建筑护甲+2', aliases: ['neosteel', 'buildingarmor', '新钢装甲', '建筑护甲']},
  // Zerg
  {id: 'metabolic_boost', race: 'zerg', nameZh: '代谢加速', unitZh: '跳虫提速', aliases: ['metabolicboost', 'zerglingspeed', 'lingspeed', '代谢加速', '跳虫提速', '狗速']},
  {id: 'adrenal_glands', race: 'zerg', nameZh: '肾上腺素', unitZh: '狂狗攻速', aliases: ['adrenalglands', 'crackling', '肾上腺素', '狂狗']},
  {id: 'CentrificalHooks', race: 'zerg', nameZh: '离心钩', unitZh: '毒爆提速+血', aliases: ['centrificalhooks', 'centrifugalhooks', 'banelingspeed', '离心钩', '毒爆提速']},
  {id: 'glial_reconstitution', race: 'zerg', nameZh: '胶质重组', unitZh: '蟑螂提速', aliases: ['glialreconstitution', 'roachspeed', '胶质重组', '蟑螂提速']},
  {id: 'grooved_spines', race: 'zerg', nameZh: '沟槽脊刺', unitZh: '刺蛇射程+1', aliases: ['groovedspines', 'hydrarange', '沟槽脊刺', '刺蛇射程']},
  {id: 'muscular_augments', race: 'zerg', nameZh: '肌肉强化', unitZh: '刺蛇提速', aliases: ['muscularaugments', 'hydraspeed', '肌肉强化', '刺蛇提速', '刺蛇移速']},
  {id: 'pneumatized_carapace', race: 'zerg', nameZh: '气动甲壳', unitZh: '王虫提速', aliases: ['pneumatizedcarapace', 'overlordspeed', '气动甲壳', '王虫提速']},
  {id: 'chitinous_plating', race: 'zerg', nameZh: '几丁质甲壳', unitZh: '雷兽护甲+2', aliases: ['chitinousplating', 'ultraarmor', '几丁质甲壳', '雷兽护甲']},
  // Protoss
  {id: 'warpgate_research', race: 'protoss', nameZh: '折跃门科技', unitZh: '传送门折跃', aliases: ['warpgate', 'warpgateresearch', '折跃门', '折跃门科技']},
  {id: 'charge', race: 'protoss', nameZh: '冲锋', unitZh: '狂热者突进', aliases: ['charge', 'zealotcharge', '冲锋']},
  {id: 'blink_tech', race: 'protoss', nameZh: '闪烁', unitZh: '追猎者瞬移', aliases: ['blink', 'blinktech', '闪烁']},
  {id: 'resonating_glaives', race: 'protoss', nameZh: '共鸣之刃', unitZh: '使徒攻速', aliases: ['glaives', 'resonatingglaives', '共鸣之刃']},
  {id: 'psi_storm_tech', race: 'protoss', nameZh: '灵能风暴', unitZh: '高阶圣堂', aliases: ['psistorm', 'psistormtech', '灵能风暴', '闪电风暴']},
  {id: 'extended_thermal_lance', race: 'protoss', nameZh: '加长热能射线', unitZh: '巨像射程+2', aliases: ['thermallance', 'extendedthermallance', 'colossusrange', '加长热能射线', '热能射线', '巨像射程']},
  {id: 'ObserverGraviticBooster', race: 'protoss', nameZh: '重力助推器', unitZh: '观察者提速', aliases: ['graviticbooster', 'observerspeed', '重力助推器', '观察者提速']},
  {id: 'GraviticDrive', race: 'protoss', nameZh: '重力驱动', unitZh: '棱镜提速', aliases: ['graviticdrive', 'prismspeed', '重力驱动', '棱镜提速']},
]

export type GmTechCommand =
  | {kind: 'all'}
  | {kind: 'abilities'}
  | {kind: 'combat_step'}
  | {kind: 'combat_max'}
  | {kind: 'weapons_max'}
  | {kind: 'armor_max'}
  | {kind: 'race_all', race: Sc2Race}
  | {kind: 'finish_active'}
  | {kind: 'enemy_all'}
  | {kind: 'upgrade', id: string, nameZh: string}
  | {kind: 'chain', key: string, mode: 'step' | 'max'}

const TECH_CMD_LOOKUP: ReadonlyMap<string, GmTechCommand> = (() => {
  const m = new Map<string, GmTechCommand>()
  const bind = (aliases: readonly string[], cmd: GmTechCommand) => {
    for (const a of aliases) m.set(normalizeCheatKey(a), cmd)
  }
  bind(['tech:all', 'fulltech', 'alltech', 'maxtech', 'unlockall', '全满科技', '全科技', '解锁全科技'], {kind: 'all'})
  bind(['tech:abilities', 'allskills', 'allabilities', '全技能', '解锁全技能', '兵种技能'], {kind: 'abilities'})
  bind(['tech:combat_step', 'upgrade+1', 'upgrades+1', '攻防+1', '升攻防'], {kind: 'combat_step'})
  bind(['tech:combat_max', '3/3', '33', '333', 'maxupgrades', 'fullupgrades', '满攻防', '三攻三防'], {kind: 'combat_max'})
  bind(['tech:weapons_max', 'maxweapons', 'fullweapons', '满攻击', '满武器'], {kind: 'weapons_max'})
  bind(['tech:armor_max', 'maxarmor', 'fullarmor', '满护甲', '满防御', '满防'], {kind: 'armor_max'})
  bind(['tech:terran', 'terrantech', '人族科技', '人类科技'], {kind: 'race_all', race: 'terran'})
  bind(['tech:zerg', 'zergtech', '虫族科技', '异虫科技'], {kind: 'race_all', race: 'zerg'})
  bind(['tech:protoss', 'protosstech', '神族科技', '星灵科技'], {kind: 'race_all', race: 'protoss'})
  bind(['tech:finish_active', 'instantfinish', 'finishbuild', 'finishresearch', '秒完', '秒完在研', '秒完建造'], {kind: 'finish_active'})
  bind(['tech:enemy_all', 'enemytech', '敌方满科技', '电脑满科技'], {kind: 'enemy_all'})

  for (const ab of GM_TECH_ABILITIES) {
    const cmd: GmTechCommand = {kind: 'upgrade', id: ab.id, nameZh: ab.nameZh}
    m.set(normalizeCheatKey('tech:upgrade:' + ab.id), cmd)
    m.set(normalizeCheatKey(ab.id), cmd)
    m.set(normalizeCheatKey('tech ' + ab.id), cmd)
    for (const alias of ab.aliases) {
      m.set(normalizeCheatKey(alias), cmd)
      m.set(normalizeCheatKey('tech ' + alias), cmd)
    }
  }
  for (const ch of GM_UPGRADE_CHAINS) {
    const stepCmd: GmTechCommand = {kind: 'chain', key: ch.key, mode: 'step'}
    const maxCmd: GmTechCommand = {kind: 'chain', key: ch.key, mode: 'max'}
    m.set(normalizeCheatKey('tech:chain:' + ch.key + ':step'), stepCmd)
    m.set(normalizeCheatKey('tech:chain:' + ch.key + ':max'), maxCmd)
    m.set(normalizeCheatKey(ch.key), stepCmd)
    for (const alias of ch.aliases) {
      m.set(normalizeCheatKey(alias), stepCmd)
      m.set(normalizeCheatKey(alias + '3'), maxCmd)
      m.set(normalizeCheatKey('满' + alias), maxCmd)
    }
    ch.steps.forEach((stepId, idx) => {
      const label = `${ch.nameZh} Lv.${idx + 1}`
      m.set(normalizeCheatKey(stepId), {kind: 'upgrade', id: stepId, nameZh: label})
      m.set(normalizeCheatKey('tech:upgrade:' + stepId), {kind: 'upgrade', id: stepId, nameZh: label})
    })
  }
  return m
})()

export function parseGmTechCommand(input: string): GmTechCommand | undefined {
  if (typeof input !== 'string') return undefined
  const key = normalizeCheatKey(input)
  if (!key) return undefined
  return TECH_CMD_LOOKUP.get(key)
}

export type WeatherKind = 'clear' | 'rain' | 'snow' | 'sand' | 'wind'
export type GmSceneWeather = WeatherKind

/** Public match conditions. Times are simulation ticks, speeds are fractions,
 * wind blows toward the bearing in degrees from world +X toward +Y. */
export type BattleWeather = {
  kind: WeatherKind, startTick: number, endTick: number, next: WeatherKind,
  peak: number, nextPeak: number,
  intensity: number, thunder: number, windDirection: number, windStrength: number,
  snowCover: number, groundSlow: number, airBonus: number,
}

// The Weather-02 flux drives both the simulation's snow cover and track infill.
const snowFlux = (t: number) => t + (.39/.45)*(1-detCos(.45*t)) + (.14/1.2)*detSin(1.2*t)
export function snowfall(from: number, to: number, intensity: number): number {
  return Math.max(0, snowFlux(to) - snowFlux(from)) * Math.max(0, Math.min(1, intensity))
}
export function advanceSnowCover(level: number, from: number, to: number, snowfallIntensity: number): number {
  return snowfallIntensity > 0
    ? Math.min(1, level + snowfall(from, to, snowfallIntensity) / 22.5)
    : Math.max(0, level - (to - from) / 40)
}

export type GmSceneCommand =
  | {readonly kind: 'scene', readonly target: 'terrain' | 'whitebox' | 'toggle'}
  | {readonly kind: 'weather', readonly weather: GmSceneWeather}

const SCENE_CMD_LOOKUP: ReadonlyMap<string, GmSceneCommand> = (() => {
  const m = new Map<string, GmSceneCommand>()
  const add = (aliases: readonly string[], cmd: GmSceneCommand) => {
    for (const a of aliases) {
      const k = normalizeCheatKey(a)
      if (k) m.set(k, cmd)
    }
  }
  add(
    [
      '美术场景', '美术地形', '美术地表', '切换美术场景', '切换场景', '切换地形', '切换地表', '地形切换', '场景切换',
      'art', 'art scene', 'art terrain', 'terrain', 'toggle terrain', 'toggle scene', 'scene:toggle',
    ],
    {kind: 'scene', target: 'toggle'},
  )
  add(
    ['开启美术场景', '正式地表', '矿区地表', '风暴矿脊', '灰烬地表', 'scene:terrain', 'terrain on', 'art on'],
    {kind: 'scene', target: 'terrain'},
  )
  add(
    ['坐标白盒', '白盒', '白盒场景', '白盒地形', '切回白盒', '关闭美术场景', 'whitebox', 'grid', 'scene:whitebox', 'terrain off', 'art off'],
    {kind: 'scene', target: 'whitebox'},
  )
  add(['晴天', '天气晴', '美术晴天', 'weather clear', 'weather:clear', 'scene:clear'], {kind: 'weather', weather: 'clear'})
  add(['降雨', '雨天', '下雨', '雨景', '天气雨', '美术降雨', 'weather rain', 'weather:rain', 'scene:rain'], {kind: 'weather', weather: 'rain'})
  add(['降雪', '雪天', '雪景', '下雪', '天气雪', '美术降雪', 'weather snow', 'weather:snow', 'scene:snow'], {kind: 'weather', weather: 'snow'})
  add(['沙尘暴', '沙墙', '风沙', '美术沙尘暴', 'weather sand', 'weather:sand', 'scene:sand'], {kind: 'weather', weather: 'sand'})
  add(['阵风', '强风', '大风', '美术阵风', 'weather wind', 'weather:wind', 'scene:wind'], {kind: 'weather', weather: 'wind'})
  return m
})()

export function parseGmSceneCommand(input: string): GmSceneCommand | undefined {
  if (typeof input !== 'string') return undefined
  const key = normalizeCheatKey(input)
  if (!key) return undefined
  return SCENE_CMD_LOOKUP.get(key)
}

const CHEAT_LOOKUP: ReadonlyMap<string, CheatSpec> = (() => {
  const map = new Map<string, CheatSpec>()
  for (const spec of STARCRAFT_CHEATS) {
    map.set(normalizeCheatKey(spec.code), spec)
    map.set(normalizeCheatKey(spec.id), spec)
    for (const alias of spec.aliases) {
      map.set(normalizeCheatKey(alias), spec)
    }
  }
  return map
})()

export function parseStarCraftCheat(input: string): CheatSpec | undefined {
  if (typeof input !== 'string') return undefined
  const key = normalizeCheatKey(input)
  if (!key) return undefined
  return CHEAT_LOOKUP.get(key)
}

export const DEATH_VISION_TICKS = Math.round(2.5 * HZ)
export type VisionZone = { x: number, y: number, r: number, team: number, flying?: boolean }

export type DiplomacyStance = 'ally' | 'enemy' | 'neutral'
export type CampaignDifficulty = 'casual' | 'normal' | 'hard' | 'brutal'
export type CampaignObjectiveView = {
  id: number
  title: string
  description?: string
  primary: boolean
  state: 'active' | 'completed' | 'failed'
}
export type CampaignTransmissionView = {
  seq: number
  speaker: string
  text: string
  soundKey?: string
  portraitKey?: string
  durationSec: number
}
export type CampaignPingView = {
  id: number
  x: number
  y: number
  color: string
  tooltip?: string
  scale?: number
}
export type CampaignTimerView = {
  id: number
  title: string
  remainingSec: number
}
export type CampaignCameraDirective = {
  seq: number
  x: number
  y: number
  durationSec: number
  zoomFactor?: number
  lockUnitId?: number | null
  yawDeg?: number
  pitchDeg?: number
  reset?: boolean
}
export type CampaignRevealZone = {
  id: number
  x: number
  y: number
  r: number
  team: number
}
export type CampaignFadeView = {
  seq: number
  alpha: number
  durationSec: number
  color?: string
  startAlpha?: number
  startColor?: string
}
export type CampaignReticleView = {
  id: number
  unitId: number
  style: 'red_small' | 'red' | 'red_large' | 'talk'
}
export type CampaignDropPodEvent = {
  seq: number
  x: number
  y: number
  tick: number
}
export type CampaignSfxEvent = {
  seq: number
  key: string
  x?: number
  y?: number
  volume?: number
  pitch?: number
}
export type CampaignStatLine = {
  label: string
  value: string
}
export type CampaignAchievementView = {
  id: string
  title: string
}
export type CampaignDoodad = {
  t: string
  x: number
  y: number
  r: number
  s: number
}
export type CampaignTextTagView = {
  id: number
  x: number
  y: number
  text: string
  unitId?: number
  color?: string
}
export type CampaignBossBarView = {
  title: string
  value: number
  max: number
}
export type CampaignMercButtonView = {
  id: string
  name: string
  cost: number
  cooldownSec: number
  ready: boolean
}
export type CampaignFrame = {
  missionId: string
  title: string
  difficulty: CampaignDifficulty
  objectives: CampaignObjectiveView[]
  transmission?: CampaignTransmissionView
  pings: CampaignPingView[]
  timers: CampaignTimerView[]
  cinematic: boolean
  cinematicSkippable: boolean
  camera?: CampaignCameraDirective
  reveals?: CampaignRevealZone[]
  banner?: {seq: number, text: string}
  outcome?: 'victory' | 'defeat'
  fade?: CampaignFadeView
  hideResources?: boolean
  hideSupply?: boolean
  reticles?: CampaignReticleView[]
  dropPods?: CampaignDropPodEvent[]
  sfx?: CampaignSfxEvent[]
  soundtrack?: string
  victoryStats?: CampaignStatLine[]
  achievements?: CampaignAchievementView[]
  tip?: {seq: number, title: string, text: string}
  autosave?: {seq: number, label: string}
  textTags?: CampaignTextTagView[]
  bossBar?: CampaignBossBarView
  mercs?: CampaignMercButtonView[]
  enabledTech?: string[]
  blockedTech?: string[]
  hasCheckpoint?: boolean
  dialog?: Wc3UgcDialogView
  board?: Wc3UgcBoardView
  gameCacheSnapshot?: Readonly<Record<string, {
    ints: Record<string, number>
    reals: Record<string, number>
    bools: Record<string, boolean>
    strings: Record<string, string>
  }>>
  preloadSaveFile?: {
    seq: number
    filename: string
    content: string
    loadCode?: string
  }
}
export type CampaignTerrainPayload = {
  sc2Width: number
  sc2Height: number
  columns: number
  rows: number
  worldWidth: number
  worldHeight: number
  tileset: string
  biome: string
  walk: Uint8Array
  elevation: Uint8Array
  ramps: Uint8Array
  water: Uint8Array
  heights?: Float32Array
}
export type CampaignPlacedUnit = {
  id: number
  unitType: string
  player: number
  x: number
  y: number
  angle: number
  scale?: number
}
export type CampaignPoint = {
  id: number
  name: string
  x: number
  y: number
  angle: number
}
export type CampaignCameraInfo = {
  id: number
  name: string
  x: number
  y: number
  distance: number
  pitch: number
  yaw: number
}
export type CampaignRegionShape =
  | {type: 'circle', x: number, y: number, r: number, neg?: boolean}
  | {type: 'rect', minX: number, minY: number, maxX: number, maxY: number, neg?: boolean}
export type CampaignRegion = {
  id: number
  name: string
  shapes: CampaignRegionShape[]
}
export type CampaignMapPayload = {
  id: string
  titleZh: string
  titleEn: string
  terrain: CampaignTerrainPayload
  units: readonly CampaignPlacedUnit[]
  doodads?: readonly CampaignDoodad[]
  points: Readonly<Record<string, CampaignPoint>>
  cameras: Readonly<Record<string, CampaignCameraInfo>>
  regions: Readonly<Record<string, CampaignRegion>>
  stringsZh: Readonly<Record<string, string>>
  stringsEn: Readonly<Record<string, string>>
  voicePackZh?: string
  voicePackEn?: string
  lang?: VoiceLang
  purchasedUpgrades?: readonly string[]
}

export type Frame = {
  goldIncomeTenths?: 4 | 7 | 10
  heroLoot?: HeroLoot[]
  corpses?: (Pos & {id:number, kind:Kind, team:number, angle?:number, created:number, until:number, artificial?:boolean})[]
  moonUntil?: number
  blight?: BlightSnapshot
  blightZones?: (Pos & {r:number,until:number})[]
  rules?: MatchRules
  tick: number, entities: Entity[], money: number, gas?: number, pop: number, cap: number,
  weather?: BattleWeather,
  winner: number | null, fx: FX[], note?: string, kills: number, map?:MapId,
  upgrades?: string[], rosterMode?: RosterMode, sweeps?: ScannerZone[],
  hazardZones?: HazardZoneSnapshot[],
  lingeringSight?: VisionZone[],
  playerRace?: Sc2Race, aiRace?: Sc2Race, aiRosterMode?: RosterMode,
  creep?: CreepSnapshot,
  aiDebug?: Sc2AiDebugSnapshot,
  cheats?: CheatSnapshot,
  campaign?: CampaignFrame,
  viewerTeam?: number,
  viewerSide?: PlayerSide,
  allyTeams?: readonly number[],
  players?: readonly MatchPlayerInfo[],
  winnerSide?: PlayerSide | null,
}

export function viewerTeamOf(frame?: Pick<Frame, 'viewerTeam'>): number {
  return frame?.viewerTeam ?? 0
}
export function isOwnedByViewer(team: number, frame?: Pick<Frame, 'viewerTeam'>): boolean {
  return team === (frame?.viewerTeam ?? 0)
}
export function isAllyOfViewer(team: number, frame?: Pick<Frame, 'viewerTeam' | 'allyTeams'>): boolean {
  const viewer = frame?.viewerTeam ?? 0
  if (team === viewer) return true
  return Boolean(frame?.allyTeams?.includes(team))
}
export function isEnemyOfViewer(team: number, frame?: Pick<Frame, 'viewerTeam' | 'allyTeams'>): boolean {
  if (team === NEUTRAL_TEAM) return false
  return !isAllyOfViewer(team, frame)
}
export function didViewerWin(frame?: Pick<Frame, 'winner' | 'winnerSide' | 'viewerTeam' | 'viewerSide'>): boolean {
  if (!frame || frame.winner === null) return false
  if (frame.winnerSide !== undefined && frame.winnerSide !== null && frame.viewerSide !== undefined) {
    return frame.winnerSide === frame.viewerSide
  }
  return frame.winner === (frame.viewerTeam ?? 0)
}

export function isDeployableUnitKind(kind: unknown): kind is Kind {
  if (typeof kind !== 'string' || !Object.hasOwn(D, kind)) return false
  const k = kind as Kind
  if (D[k].building) return false
  return k !== 'ore' && k !== 'sc2_mineral' && k !== 'sc2_geyser' &&
    k !== 'sc2_egg' && k !== 'sc2_larva' && k !== 'sc2_interceptor'
}

export function canRepairKind(worker:Kind,target:Kind):boolean {
  if (target.startsWith('scx_hero_')) return false
  const restoring = worker === 'wc3_ewsp'
  if (!restoring && worker !== 'wc3_uaco' && worker !== 'wc3_hpea' && worker !== 'wc3_hmil' && worker !== 'wc3_opeo' &&
      worker !== 'sc2_scv' && worker !== 'sc2_mule') return false
  if (!isSc2Kind(target) || target === 'sc2_geyser' || target === 'sc2_mineral') return false
  if (restoring && D[target].building) return true
  return SC2_TERRAN_STATS[target].attributes.includes('Mechanical')
}

// Prices and population are per order. Host conversions never mutate the
// catalogue shared by concurrent matches, campaigns and ordinary training.
export function trainingCount(kind:Kind):number {
  return kind === 'sc2_zergling' ? 2 : 1
}

export function trainingFood(kind:Kind):number {
  return D[kind].pop * trainingCount(kind)
}

const round5 = (n:number) => Math.round(n / 5) * 5

function scHarvester(kind:Kind) {
  return kind==='sc2_scv' || kind==='sc2_drone' || kind==='sc2_probe'
}

const wcZeroGasInSc = new Set<Kind>([
  'wc3_htow', 'wc3_ogre', 'wc3_unpl', 'wc3_etol', 'wc3_ugol', 'wc3_egol',
  'wc3_hhou', 'wc3_otrb', 'wc3_uzig', 'wc3_emow',
  'wc3_hbar', 'wc3_obar', 'wc3_usep', 'wc3_eaom',
  'wc3_hbla', 'wc3_hlum', 'wc3_ofor', 'wc3_ugrv', 'wc3_edob',
  'wc3_hwtw', 'wc3_hgtw', 'wc3_owtw', 'wc3_etrp', 'wc3_uzg1', 'wc3_uzg2',
])
const wcHalfGasInSc = new Set<Kind>([
  'wc3_hctw', 'wc3_hatw', 'wc3_hvlt', 'wc3_ovln', 'wc3_utom', 'wc3_eden',
])
const scUpgradeStructures = new Set<Kind>([
  'sc2_orbital_command', 'sc2_planetary_fortress', 'sc2_tech_lab', 'sc2_reactor',
  'sc2_lair', 'sc2_hive', 'sc2_greater_spire', 'sc2_creep_tumor',
])

// Nominal seconds before chrono boost or other temporary acceleration.
// Away workers, units and foundations convert onto the host production clock.
export function trainingSeconds(kind:Kind,rules?:MatchRules):number {
  if (!rules || kind.startsWith('scx_')) return D[kind].time
  if (rules==='warcraft') {
    if (scHarvester(kind)) return 15
    return D[kind].time
  }
  if (!isWc3Kind(kind) || WC3_UNIT_SPECS[kind].hero) return D[kind].time
  if (!D[kind].building) {
    if (kind === 'wc3_ewsp') return 11
    if (WC3_UNIT_SPECS[kind].worker) return 12
    return D[kind].time / 1.12
  }
  if (kind === 'wc3_egol') return D[kind].time
  if (kind === 'wc3_ugol') return 21
  if (kind === 'wc3_hbar' || kind === 'wc3_obar' || kind === 'wc3_usep' || kind === 'wc3_eaom') return 60
  if (kind === 'wc3_htow' || kind === 'wc3_ogre' || kind === 'wc3_etol') return 75
  if (kind === 'wc3_unpl') return 65
  return Math.max(10, Math.round(D[kind].time * .72))
}

export function trainingCost(kind:Kind,rules?:MatchRules):number {
  if (!rules || kind.startsWith('scx_')) return D[kind].cost
  if (rules==='warcraft') {
    if (isWc3Kind(kind)) return D[kind].cost
    if (scHarvester(kind)) return 75
    if (kind === 'sc2_overlord') return 100
    if (!D[kind].building) return round5(D[kind].cost * 1.3)
    if (scUpgradeStructures.has(kind)) return D[kind].cost
    if (kind.startsWith('sc2_') && (
      kind === 'sc2_hatchery' || kind === 'sc2_spawning_pool' || kind === 'sc2_evolution_chamber' ||
      kind === 'sc2_roach_warren' || kind === 'sc2_baneling_nest' || kind === 'sc2_spine_crawler' ||
      kind === 'sc2_spore_crawler' || kind === 'sc2_hydralisk_den' || kind === 'sc2_lurker_den' ||
      kind === 'sc2_infestation_pit' || kind === 'sc2_spire' || kind === 'sc2_nydus_network' ||
      kind === 'sc2_ultralisk_cavern'
    )) return Math.max(25, D[kind].cost - 25)
    return D[kind].cost
  }
  if (!isWc3Kind(kind) || WC3_UNIT_SPECS[kind].hero) return D[kind].cost
  if (!D[kind].building) {
    if (kind === 'wc3_ewsp') return 45
    if (WC3_UNIT_SPECS[kind].worker) return 50
    return round5(D[kind].cost * .75)
  }
  if (kind === 'wc3_egol') return 0
  if (kind === 'wc3_ugol' || kind === 'wc3_hhou') return 75
  if (kind === 'wc3_otrb' || kind === 'wc3_uzig') return 100
  if (kind === 'wc3_emow') return 125
  if (kind === 'wc3_htow' || kind === 'wc3_ogre') return 400
  if (kind === 'wc3_etol') return 350
  if (kind === 'wc3_unpl') return 300
  if (wcZeroGasInSc.has(kind)) return round5(D[kind].cost * .85)
  return round5(D[kind].cost * .8)
}

export function trainingGas(kind:Kind,rules?:MatchRules):number {
  const base = D[kind].gas ?? (kind === 'firebat' ? 25 : 0)
  if (!rules || kind.startsWith('scx_')) return base
  if (rules==='warcraft') {
    if (isWc3Kind(kind)) return base
    if (scHarvester(kind)) return 0
    if (kind === 'sc2_overlord') return 20
    if (!D[kind].building) return round5(base * .55)
    if (isGasExtractorKind(kind) || kind === 'sc2_creep_tumor') return 0
    if (scUpgradeStructures.has(kind)) return base
    if (kind === 'sc2_command_center' || kind === 'sc2_nexus' || kind === 'sc2_hatchery') return 120
    if (kind === 'sc2_supply_depot' || kind === 'sc2_supply_depot_lowered' || kind === 'sc2_pylon') return 20
    if (kind === 'sc2_bunker' || kind === 'sc2_photon_cannon' || kind === 'sc2_spine_crawler' ||
        kind === 'sc2_spore_crawler' || kind === 'sc2_missile_turret') return 25
    return base > 0 ? round5(base * .75) : 40
  }
  if (!isWc3Kind(kind) || WC3_UNIT_SPECS[kind].hero) return base
  if (!D[kind].building) {
    if (WC3_UNIT_SPECS[kind].worker) return 0
    if (kind === 'wc3_earc') return 10
    return round5(base * 1.25)
  }
  if (wcZeroGasInSc.has(kind)) return 0
  if (wcHalfGasInSc.has(kind)) return round5(base * .5)
  return round5(base * .85)
}

export function depositSlots(rules?:MatchRules):number {
  return rules === 'warcraft' ? 5 : 3
}

export function isLumberDepot(kind:Kind):boolean {
  return kind === 'wc3_hlum' || kind === 'wc3_ofor' || kind === 'wc3_ugrv'
}

export function isLifeTree(kind:Kind):boolean {
  return kind === 'wc3_etol' || kind === 'wc3_etoa' || kind === 'wc3_etoe'
}

// The supplied ANst data emits two beasts/sec at 500 Warcraft units/sec.
// Alternating lanes span the selected circle in the direction of the cast.
export function stampedeLane(radius:number,index:number) {
  const side=(((index*3+3)%7)-3)*radius*.23
  return {side,half:Math.sqrt(Math.max(0,radius*radius-side*side))}
}
export function stampedeAt(x:number,y:number,tx:number,ty:number,radius:number,seconds:number,index:number) {
  const age=seconds-index*.5
  if (age<0) return
  const span=detHypot(tx-x,ty-y)
  const dx=span?(tx-x)/span:1, dy=span?(ty-y)/span:0
  const {side,half}=stampedeLane(radius,index)
  const along=age*187.5-half
  if (along>half) return
  return {x:tx+dx*along-dy*side,y:ty+dy*along+dx*side,yaw:detAtan2(dy,dx)}
}

export const BLIGHT_CELL = 16
export type BlightSnapshot = {cols:number, rows:number, revision:number, runs:readonly number[]}
export type BlightView = BlightSnapshot | {hasBlightAt(x:number,y:number):boolean}

export function isBlighted(p:Pos, field:BlightView):boolean {
  if ('hasBlightAt' in field) return field.hasBlightAt(p.x,p.y)
  const col=Math.floor(p.x/BLIGHT_CELL), row=Math.floor(p.y/BLIGHT_CELL)
  if(col<0 || row<0 || col>=field.cols || row>=field.rows) return false
  const at=row*field.cols+col
  let lo=0, hi=field.runs.length/2
  while(lo<hi) {
    const mid=(lo+hi)>>>1, start=field.runs[mid*2]
    if(at<start) hi=mid
    else if(at>=start+field.runs[mid*2+1]) lo=mid+1
    else return true
  }
  return false
}

export function blightRadius(e:Pick<Entity,'kind'|'build'|'hp'|'uprooted'|'started'>):number {
  if (e.hp <= 0 || e.started === false || (e.build ?? 1) < 1 || e.uprooted || !isWc3Kind(e.kind)) return 0
  const spec = WC3_UNIT_SPECS[e.kind]
  if (!spec.building || spec.race !== 'wc_undead') return 0
  const ids = WC3_DEPENDENCIES[e.kind].abilities
  const id=ids.includes('Abgl') ? 'Abgl' : ids.includes('Abgs') ? 'Abgs' : undefined
  return id ? WC3_ABILITIES[id].levelStats[0].area*.375 : 0
}

export function isFactionBase(kind:Kind):boolean {
  return ['wc3_htow','wc3_hkee','wc3_hcas','wc3_ogre','wc3_ostr','wc3_ofrt','wc3_unpl','wc3_unp1','wc3_unp2',
    'wc3_etol','wc3_etoa','wc3_etoe','sc2_command_center','sc2_orbital_command','sc2_planetary_fortress',
    'sc2_hatchery','sc2_lair','sc2_hive','sc2_nexus'].includes(kind)
}

export function military(e: Pick<Entity, 'kind'>): boolean {
  return !D[e.kind].building && !['wc3_hpea','wc3_opeo','wc3_uaco','wc3_ewsp'].includes(e.kind) &&
    e.kind !== 'worker' && e.kind !== 'sc2_scv' && e.kind !== 'sc2_mule' &&
    e.kind !== 'sc2_drone' && e.kind !== 'sc2_probe' &&
    e.kind !== 'sc2_larva' && e.kind !== 'sc2_egg' &&
    e.kind !== 'sc2_overlord' && e.kind !== 'sc2_queen' && e.kind !== 'sc2_interceptor'
}

type Footprint = Pick<Entity, 'kind' | 'x' | 'y' | 'team' | 'hp' | 'started' | 'build' | 'flying' | 'resource' | 'sight' | 'uprooted' | 'morphProgress'> & {garrisonId?: number, rootTicks?: number}
export const TREE_SIGHT_CELL = 16
const TREE_SIGHT_EMPTY = -32768
export const BASE_DEPOSIT_MIN_DIST = 272
export const BASE_MINERAL_MIN_DIST = 192
export const BASE_TREE_MIN_DIST = 192

export type TreeSightField = {
  readonly cols: number
  readonly rows: number
  readonly heights: Int16Array
  readonly empty: boolean
}

const EMPTY_TREE_SIGHT: TreeSightField = Object.freeze({
  cols: 1,
  rows: 1,
  heights: new Int16Array(0),
  empty: true,
})

export function buildTreeSightField(
  entities: readonly Pick<Footprint, 'x' | 'y' | 'hp' | 'resource'>[],
  map?: MapId,
): TreeSightField {
  const {width, height} = map ? mapSize(map) : {width: W, height: H}
  const cols = Math.max(1, Math.ceil(width / TREE_SIGHT_CELL))
  const rows = Math.max(1, Math.ceil(height / TREE_SIGHT_CELL))
  const relief = map && hasRelief(map) ? stormRegion(map) : undefined
  let heights: Int16Array | undefined
  // Stamp an r=16 canopy sight-occlusion disk per living tree so 24x48 staggered
  // brick tree walls seal diagonal sightlines without widening trunk collision.
  const rSight = 16
  const rSightSq = rSight * rSight
  for (let i = 0; i < entities.length; i++) {
    const e = entities[i]
    if (e.hp <= 0 || e.resource?.appearance !== 'tree') continue
    if (!heights) {
      heights = new Int16Array(cols * rows)
      heights.fill(TREE_SIGHT_EMPTY)
    }
    const th = relief ? Math.round(relief.heightAt(e.x, e.y)) : 0
    const minCx = Math.max(0, Math.floor((e.x - rSight) / TREE_SIGHT_CELL))
    const maxCx = Math.min(cols - 1, Math.floor((e.x + rSight) / TREE_SIGHT_CELL))
    const minCy = Math.max(0, Math.floor((e.y - rSight) / TREE_SIGHT_CELL))
    const maxCy = Math.min(rows - 1, Math.floor((e.y + rSight) / TREE_SIGHT_CELL))
    for (let cy = minCy; cy <= maxCy; cy++) {
      const py = cy * TREE_SIGHT_CELL + TREE_SIGHT_CELL * 0.5
      const dy = py - e.y
      for (let cx = minCx; cx <= maxCx; cx++) {
        const px = cx * TREE_SIGHT_CELL + TREE_SIGHT_CELL * 0.5
        const dx = px - e.x
        if (dx * dx + dy * dy <= rSightSq) {
          const idx = cy * cols + cx
          if (th > heights[idx]) heights[idx] = th
        }
      }
    }
  }
  return heights ? {cols, rows, heights, empty: false} : EMPTY_TREE_SIGHT
}

let cachedClientTreeSig = ''
let cachedClientTreeField: TreeSightField = EMPTY_TREE_SIGHT

function resolveTreeSightField(entities: readonly Footprint[], map?: MapId): TreeSightField {
  let count = 0
  let hash = 2166136261 >>> 0
  for (let i = 0; i < entities.length; i++) {
    const e = entities[i]
    if (e.hp <= 0 || e.resource?.appearance !== 'tree') continue
    count++
    hash = Math.imul(hash ^ ((e.x << 12) ^ e.y), 16777619) >>> 0
  }
  if (!count) return EMPTY_TREE_SIGHT
  const sig = `${map ?? 'training'}:${count}:${hash}`
  if (sig !== cachedClientTreeSig) {
    cachedClientTreeSig = sig
    cachedClientTreeField = buildTreeSightField(entities, map)
  }
  return cachedClientTreeField
}

export function treeBlocksSight(field: TreeSightField, from: Pos, to: Pos, viewerH: number): boolean {
  if (field.empty) return false
  const dx = to.x - from.x
  const dy = to.y - from.y
  const dist = detHypot(dx, dy)
  // Stop 22 units short of `to` so front-row tree trunks themselves remain
  // visible to target/eat/perch, while units or inner rows behind them are hidden.
  if (dist <= 42) return false
  const ux = dx / dist
  const uy = dy / dist
  const limit = dist - 22
  const {cols, rows, heights} = field
  for (let t = 20; t <= limit; t += 12) {
    const cx = Math.floor((from.x + ux * t) / TREE_SIGHT_CELL)
    const cy = Math.floor((from.y + uy * t) / TREE_SIGHT_CELL)
    if (cx < 0 || cy < 0 || cx >= cols || cy >= rows) continue
    const th = heights[cy * cols + cx]
    if (th > TREE_SIGHT_EMPTY && viewerH < th + 28) return true
  }
  return false
}

export function sightRadius(e: Footprint): number {
  if (e.hp <= 0 || e.started === false || e.garrisonId !== undefined) return 0
  return (e.build ?? 1) >= 1 ? (e.sight ?? D[e.kind].sight) : 110
}
export function visibleTo(
  team: number,
  p: Pos,
  entities: readonly Footprint[],
  map?: MapId,
  sweeps?: readonly ScannerZone[],
  lingering?: readonly VisionZone[],
  allyTeams?: readonly number[],
  treeSight?: TreeSightField,
): boolean {
  const sameSide = (t: number) => t === team || Boolean(allyTeams?.includes(t))
  if (sweeps?.some(s => sameSide(s.team) && (s.x - p.x) ** 2 + (s.y - p.y) ** 2 <= s.r ** 2)) return true
  const relief = map && hasRelief(map) && (entities.some(e => e.garrisonId === undefined && isSc2Kind(e.kind)) || Boolean(lingering?.length))
    ? stormRegion(map)
    : undefined
  const targetH = relief ? relief.heightAt(p.x, p.y) : 0
  const trees = treeSight ?? resolveTreeSightField(entities, map)
  if (lingering?.some(v => {
    if (!sameSide(v.team) || v.r <= 0 || (v.x - p.x) ** 2 + (v.y - p.y) ** 2 > v.r ** 2) return false
    if (v.flying) return true
    const viewerH = relief ? relief.heightAt(v.x, v.y) : 0
    if (relief && targetH > viewerH + 24) return false
    return !treeBlocksSight(trees, v, p, viewerH)
  })) return true
  for (let i = 0; i < entities.length; i++) {
    const e = entities[i]
    if (!sameSide(e.team) || e.garrisonId !== undefined) continue
    const radius = sightRadius(e)
    if (radius <= 0 || (e.x - p.x) ** 2 + (e.y - p.y) ** 2 > radius ** 2) continue
    const flying = e.flying ??
      (e.kind === 'wc3_nowl' || e.kind === 'wc3_now2' || e.kind === 'wc3_now3' ||
        (isSc2Kind(e.kind) ? SC2_TERRAN_STATS[e.kind].flying : false))
    if (flying) return true
    const viewerH = relief ? relief.heightAt(e.x, e.y) : 0
    if (relief && targetH > viewerH + 24) continue
    if (!treeBlocksSight(trees, e, p, viewerH)) return true
  }
  return false
}

export function isGasExtractorKind(kind: Kind): boolean {
  return kind === 'wc3_ugol' || kind === 'wc3_egol' || kind === 'sc2_refinery' || kind === 'sc2_extractor' || kind === 'sc2_assimilator'
}

export function sampleCreepSnapshotPacked(creep: CreepSnapshot, cx: number, cy: number): number {
  if (cx < 0 || cy < 0 || cx >= creep.cols || cy >= creep.rows) return 0
  const target = cy * creep.cols + cx
  const runs = creep.runs
  let i = 0
  while (i < runs.length) {
    const start = runs[i]
    const len = runs[i + 1]
    if (target < start) return 0
    if (target < start + len) return runs[i + 2 + (target - start)]
    i += 2 + len
  }
  return 0
}

export function isOnSc2Creep(p: Pos, entities: readonly Footprint[], creep?: CreepFieldLike): boolean {
  if (creep) {
    if ('hasCreepAt' in creep) return creep.hasCreepAt(p.x, p.y)
    const cx = Math.floor(p.x / creep.cell)
    const cy = Math.floor(p.y / creep.cell)
    return (sampleCreepSnapshotPacked(creep, cx, cy) & 63) >= 16
  }
  for (const e of entities) {
    if (e.hp <= 0 || e.started === false || (e.build ?? 1) < 1) continue
    if (e.kind === 'sc2_hatchery' || e.kind === 'sc2_lair' || e.kind === 'sc2_hive') {
      if ((e.x - p.x) ** 2 + (e.y - p.y) ** 2 <= 336 ** 2) return true
    } else if (e.kind === 'sc2_creep_tumor') {
      if ((e.x - p.x) ** 2 + (e.y - p.y) ** 2 <= 296 ** 2) return true
    }
  }
  return false
}

export function footprintTouchesSc2Creep(
  p: Pos,
  radius: number,
  entities: readonly Footprint[],
  creep?: CreepFieldLike,
): boolean {
  if (creep) {
    if ('footprintTouchesCreep' in creep) return creep.footprintTouchesCreep(p, radius)
    const pad = Math.max(12, radius - 6)
    const minCx = Math.max(0, Math.floor((p.x - pad) / creep.cell))
    const maxCx = Math.min(creep.cols - 1, Math.floor((p.x + pad) / creep.cell))
    const minCy = Math.max(0, Math.floor((p.y - pad) / creep.cell))
    const maxCy = Math.min(creep.rows - 1, Math.floor((p.y + pad) / creep.cell))
    const r2 = (pad + creep.cell * 0.35) ** 2
    for (let cy = minCy; cy <= maxCy; cy++) {
      const y = (cy + 0.5) * creep.cell
      for (let cx = minCx; cx <= maxCx; cx++) {
        const x = (cx + 0.5) * creep.cell
        if ((x - p.x) ** 2 + (y - p.y) ** 2 <= r2) {
          if ((sampleCreepSnapshotPacked(creep, cx, cy) & 63) >= 16) return true
        }
      }
    }
    return false
  }
  return isOnSc2Creep(p, entities)
}

export function isInSc2PowerMatrix(p: Pos, entities: readonly Footprint[], team: number): boolean {
  for (const e of entities) {
    if (e.team !== team || e.hp <= 0 || e.started === false || (e.build ?? 1) < 1) continue
    if (e.kind === 'sc2_pylon') {
      if ((e.x - p.x) ** 2 + (e.y - p.y) ** 2 <= 212 ** 2) return true
    } else if (e.kind === 'sc2_warp_prism_phasing') {
      if ((e.x - p.x) ** 2 + (e.y - p.y) ** 2 <= 132 ** 2) return true
    }
  }
  return false
}

export function findOpenGeyser(p: Pos, entities: readonly Footprint[], maxDist = 76): Footprint | undefined {
  let best: Footprint | undefined
  let bestD = maxDist
  for (const e of entities) {
    if (e.kind !== 'sc2_geyser' || e.hp <= 0) continue
    const d = detHypot(e.x - p.x, e.y - p.y)
    if (d > bestD) continue
    const taken = entities.some(
      b => isGasExtractorKind(b.kind) && b.hp > 0 && detHypot(b.x - e.x, b.y - e.y) < 32,
    )
    if (!taken) { best = e; bestD = d }
  }
  return best
}

// Walking ancients only occupy their trunk. Once rooting begins the full
// foundation is reserved, both on the simulation and on the visible preview.
export function footprintRadius(e:Pick<Footprint,'kind'|'resource'|'uprooted'|'rootTicks'|'morphProgress'>):number {
  if (e.resource?.radius!=null) return e.resource.radius
  if (e.uprooted && isWc3Kind(e.kind) && !e.rootTicks && e.morphProgress === undefined) return movingRadius(e)
  return placementRadius(e.kind)
}

// Covers snap to a fixed resource socket. Keep the original mine and its
// neighbouring map resources. Other structures cannot encroach on the ring.
export function mineCoverFits(kind:Kind, mine:Pos, entities:readonly Footprint[]):boolean {
  if (kind!=='wc3_egol' && kind!=='wc3_ugol') return true
  const r = placementRadius(kind)
  return !entities.some(e=>e.hp>0 && !e.flying && !e.resource && e.kind!=='sc2_geyser' &&
    e.kind!=='sc2_mineral' && D[e.kind].building &&
    (e.x-mine.x)**2+(e.y-mine.y)**2 < (r+footprintRadius(e)+12)**2)
}

// The preview sees only known entities. The authoritative check also sees hidden blockers.
export function siteAllowed(
  kind: Kind,
  p: Pos,
  entities: readonly Footprint[],
  team = 0,
  map: MapId = 'training',
  creep?: CreepFieldLike,
  revealAll = false,
  lingering?: readonly VisionZone[],
  allyTeams?: readonly number[],
  blightZones?: Frame['blightZones'],
  blight?: BlightView,
): boolean {
  if (!D[kind]?.building || kind === 'ore' || kind === 'sc2_mineral' || kind === 'sc2_geyser') return false
  const r = placementRadius(kind)
  if (isWc3Kind(kind) && WC3_UNIT_SPECS[kind].race === 'wc_undead' && !isGasExtractorKind(kind) &&
      !isFactionBase(kind) && (blight ? !isBlighted(p,blight) :
        !blightZones?.some(a => (a.x-p.x)**2 + (a.y-p.y)**2 < a.r**2) &&
        !entities.some(a => (a.x-p.x)**2 + (a.y-p.y)**2 < blightRadius(a)**2))) return false
  if (isGasExtractorKind(kind)) {
    const geyser = findOpenGeyser(p, entities)
    return !!geyser && mineCoverFits(kind,geyser,entities) && (revealAll || visibleTo(team, geyser, entities, map, undefined, lingering, allyTeams))
  }
  if (
    isSc2ZergKind(kind) &&
    kind !== 'sc2_hatchery' && kind !== 'sc2_extractor' && kind !== 'sc2_creep_tumor' &&
    !isOnSc2Creep(p, entities, creep)
  ) {
    return false
  }
  // SC2 CFootprint default Negative=Creep: non-Zerg structures (except gas extractors) cannot be built or landed on creep
  if (
    isSc2Kind(kind) &&
    !isSc2ZergKind(kind as string) &&
    !isGasExtractorKind(kind) && !isWc3Kind(kind) &&
    creep !== undefined &&
    footprintTouchesSc2Creep(p, r, entities, creep)
  ) {
    return false
  }
  if (
    isSc2ProtossKind(kind) &&
    kind !== 'sc2_nexus' && kind !== 'sc2_pylon' && kind !== 'sc2_assimilator' &&
    !isInSc2PowerMatrix(p, entities, team)
  ) {
    return false
  }
  // Enforce Town Hall resource exclusion rings (>=272 from deposits, >=192 from crystals and trees)
  // so expansions, lifted Command Centers, and uprooted Ancients cannot zero out harvesting walk time.
  if (isFactionBase(kind)) {
    for (let i = 0; i < entities.length; i++) {
      const e = entities[i]
      if (e.hp <= 0 || e.resource?.tightSite) continue
      if (e.resource?.appearance === 'tree') {
        if ((e.x - p.x) ** 2 + (e.y - p.y) ** 2 < BASE_TREE_MIN_DIST ** 2) return false
      } else if (e.kind === 'sc2_geyser' || isGasExtractorKind(e.kind)) {
        if ((e.x - p.x) ** 2 + (e.y - p.y) ** 2 < BASE_DEPOSIT_MIN_DIST ** 2) return false
      } else if (e.kind === 'sc2_mineral' || e.kind === 'ore') {
        if ((e.x - p.x) ** 2 + (e.y - p.y) ** 2 < BASE_MINERAL_MIN_DIST ** 2) return false
      }
    }
  }
  // A hall may immediately bind the nearby vent. Reserve its eventual
  // covering structure, not just the smaller neutral socket it replaces.
  const cover = isLifeTree(kind) ? placementRadius('wc3_egol') :
    kind==='wc3_unpl' ? placementRadius('wc3_ugol') : 0
  const blocked = (q: Pos, radius: number) => detHypot(q.x - p.x, q.y - p.y) < r + radius + 12
  const {width,height}=mapSize(map)
  const sc2Mode = isSc2Kind(kind)
  const region = hasRelief(map) ? stormRegion(map) : undefined
  const rocksToCheck = sc2Mode && region && region.vents.length > 0
    ? mapLayout(map).rocks.filter(rk => !region.vents.some(v => detHypot(v.x - rk.x, v.y - rk.y) < 16))
    : mapLayout(map).rocks
  return p.x >= r + 16 && p.y >= r + 16 && p.x <= width - r - 16 && p.y <= height - r - 16
    && (revealAll || visibleTo(team, p, entities, map, undefined, lingering, allyTeams))
    && (!region || region.buildable(p,r+12))
    && (map !== 'coastal' || coastalWalkable(p,r+12))
    && !rocksToCheck.some(b => blocked(b, b.r))
    && !entities.some(e => e.hp > 0 && !e.flying && D[e.kind].building &&
      blocked(e, e.kind==='sc2_geyser' ? Math.max(cover,footprintRadius(e)) : footprintRadius(e)))
}


// Coastal first-play map data. All rendering and terrain clearance read these
// same immutable design coordinates. Match dimensions and gameplay stats stay
// in the established world-unit scale; no art geometry determines collision.
type CoastalRect = Readonly<{x:number,y:number,w:number,h:number}>
const coastPoint=(x:number,y:number):Readonly<Pos>=>Object.freeze({x,y})
const coastPolygon=(p:number[][]):readonly Readonly<Pos>[]=>Object.freeze(p.map(([x,y])=>coastPoint(x,y)))
export function coastalToWorld(x:number,y:number):Pos{return {x:x*W/1000,y:y*H/800}}
export const coastalTerrain=Object.freeze({
  width:1000,height:800,
  island:coastPolygon([[110,45],[205,25],[280,42],[350,25],[405,45],[470,23],[530,23],[595,45],[650,25],[720,42],[795,25],[890,45],[945,120],[930,200],[950,280],[930,350],[950,430],[930,500],[945,575],[925,650],[880,715],[795,740],[720,730],[650,750],[595,730],[550,750],[450,750],[405,730],[350,750],[280,730],[205,740],[120,715],[75,650],[55,575],[70,500],[50,430],[70,350],[50,280],[70,200],[55,120]]),
  lagoon:coastPolygon([[500,365],[555,380],[580,430],[590,500],[578,555],[555,600],[525,625],[475,625],[445,600],[422,555],[410,500],[420,430],[445,380]]),
  outlet:Object.freeze({x:475,y:625,w:50,h:175}),
  bridge:Object.freeze({x:380,y:400,w:240,h:100}),
  dyke:Object.freeze({x:260,y:645,w:480,h:70}),
  bases:Object.freeze([
    Object.freeze({id:'A1',team:0,x:170,y:225}),Object.freeze({id:'A2',team:0,x:170,y:575}),
    Object.freeze({id:'B1',team:1,x:830,y:225}),Object.freeze({id:'B2',team:1,x:830,y:575})
  ]),
  startOreOffsets:coastPolygon([[-50,-78],[-17,-94],[20,-94],[52,-80]]),
  naturals:coastPolygon([[300,280],[300,520],[700,280],[700,520]]),
  expansions:coastPolygon([[360,625],[640,625]]),
  boss:Object.freeze({x:500,y:180,r:84}),
  camps:coastPolygon([[325,160],[675,160],[190,455],[810,455]]),
  pump:coastPoint(560,650),shoal:coastPoint(500,375)
})
function clippedCoast(p:readonly Readonly<Pos>[],y:number,above:boolean):readonly Pos[]{
  const out:Pos[]=[]
  for(let i=0;i<p.length;i++){
    const a=p[i],b=p[(i+1)%p.length],insideA=above?a.y<=y:a.y>=y,insideB=above?b.y<=y:b.y>=y
    if(insideA)out.push({...a})
    if(insideA!==insideB){const q=(y-a.y)/(b.y-a.y);out.push({x:a.x+(b.x-a.x)*q,y})}
  }
  return out
}
const rectangleCoast=(r:CoastalRect):readonly Pos[]=>[{x:r.x,y:r.y},{x:r.x+r.w,y:r.y},{x:r.x+r.w,y:r.y+r.h},{x:r.x,y:r.y+r.h}]
// Actual blocking water excludes the deck/dyke bands. The full water shape is
// retained above for drawing water underneath those crossings.
const coastWater=[
  clippedCoast(coastalTerrain.lagoon,coastalTerrain.bridge.y,true),
  clippedCoast(coastalTerrain.lagoon,coastalTerrain.bridge.y+coastalTerrain.bridge.h,false),
  rectangleCoast({x:475,y:625,w:50,h:20}),rectangleCoast({x:475,y:715,w:50,h:85})
].map(p=>p.map(q=>coastalToWorld(q.x,q.y)))
const coastIsland=coastalTerrain.island.map(q=>coastalToWorld(q.x,q.y))
function signedCoastDistance(p:Pos,polygon:readonly Readonly<Pos>[]):number{
  let inside=false,distance=Infinity
  for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){
    const a=polygon[j],b=polygon[i],dx=b.x-a.x,dy=b.y-a.y
    if((a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)inside=!inside
    const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy||1)))
    distance=Math.min(distance,detHypot(p.x-a.x-dx*t,p.y-a.y-dy*t))
  }
  return inside?distance:-distance
}
export function coastalWalkable(p:Pos,clearance=0):boolean{
  if(!Number.isFinite(p.x)||!Number.isFinite(p.y)||!Number.isFinite(clearance))return false
  const gap=Math.max(0,clearance)
  return signedCoastDistance(p,coastIsland)>=gap&&coastWater.every(poly=>signedCoastDistance(p,poly)<=-gap)
}
export type MapLayout=Readonly<{
  id:MapId,rocks:readonly Rock[],homes:readonly Pos[],bays:readonly Pos[],ores:readonly Pos[],
  starts:readonly Readonly<{id:string,team:number,x:number,y:number}>[],
  relaySpots:readonly Pos[],turret:Pos,patrol:readonly Pos[],workerRally:readonly Pos[]
}>
const coastalStarts=coastalTerrain.bases.map(p=>Object.freeze({...coastalToWorld(p.x,p.y),id:p.id,team:p.team}))
const coastalRocks:Rock[]=[]
for(const [x,y,r]of [[100,125,19],[330,80,22],[425,104,38],[468,94,30],[104,365,16],[362,583,16],[304,711,17],[235,410,50],[235,385,30]]){
  for(const px of [x,1000-x])coastalRocks.push({...coastalToWorld(px,y),r:r*H/800})
}
const coastalOres:Pos[]=[]
for(const base of coastalTerrain.bases){
  for(const {x:dx,y:dy}of coastalTerrain.startOreOffsets)coastalOres.push(coastalToWorld(base.x+(base.team?-dx:dx),base.y+dy))
}
for(const q of [...coastalTerrain.naturals,...coastalTerrain.expansions]){
  for(const [dx,dy]of [[-28,-10],[0,-18],[28,-10]])coastalOres.push(coastalToWorld(q.x+dx,q.y+dy))
}
const coastHomes=[coastalToWorld(170,575),coastalToWorld(830,225)]
const coastBays=[coastalToWorld(265,550),coastalToWorld(735,250)]
const coastRelay=[coastalToWorld(740,322),coastalToWorld(770,355),coastalToWorld(865,340),coastalToWorld(755,420)]
const coastPatrol=[coastalToWorld(300,520),coastalToWorld(300,280),coastalToWorld(360,625),coastalToWorld(350,330),coastHomes[0]]
const coastalLayout:MapLayout=Object.freeze({id:'coastal',rocks:Object.freeze(coastalRocks),homes:Object.freeze(coastHomes),bays:Object.freeze(coastBays),ores:Object.freeze(coastalOres),starts:Object.freeze(coastalStarts),relaySpots:Object.freeze(coastRelay),turret:coastalToWorld(700,350),patrol:Object.freeze(coastPatrol),workerRally:Object.freeze([coastalOres[4],coastalOres[8]])})
const trainingLayout:MapLayout=Object.freeze({id:'training',rocks,homes,bays,ores,starts:[],relaySpots:[[1965,385],[2170,651],[1906,746],[2020,785],[2115,365],[1790,380]].map(([x,y])=>({x,y})),turret:{x:1845,y:487},patrol:[ores[16],ores[10],ores[11],homes[0],{x:460,y:741},{x:1580,y:1250}],workerRally:[ores[4],ores[5]]})
export function mapLayout(id:MapId='training'):MapLayout{
  if(id==='lab')return labRegion().layout
  if(id==='local')return localRegion().layout
  if(id==='ashes')return ashesLayout
  return id==='storm'?stormLayout:id==='coastal'?coastalLayout:trainingLayout
}

// Storm Ridge. Two pairs of opposing headlands face a braided channel.
// World units, public to both the fixed-step world and the Three.js stage.
const span=stormSize.width, pitch=16, edge=span/pitch, stride=edge+1, tide=-36
const westSites=[{x:1536,y:6592},{x:1120,y:2048}]
const opposite=(p:Pos)=>({x:span-p.x,y:span-p.y})
const paired=(points:Pos[])=>points.flatMap(p=>[p,opposite(p)])
const stormStarts=paired(westSites).map((p,i)=>Object.freeze({...p,team:i%2,id:'headland-'+i}))
const stormBays=stormStarts.map(p=>({x:p.x+(p.team?-234:234),y:p.y+(p.team?18:-18)}))
const mineArc=[[-205,-56],[-163,-129],[-99,-181],[-20,-198],[60,-188],[133,-169],[200,-128]]
const stormOres=stormStarts.flatMap(p=>mineArc.map(([dx,dy])=>({
  x:p.x+(p.team?-dx:dx),y:p.y+(p.team?-dy:dy)
})))
const stormExpansions=paired([{x:2660,y:6350},{x:2272,y:1888},{x:1060,y:3360},{x:2980,y:4080},{x:2340,y:786}])
stormExpansions.forEach((p,i)=>{
  for(const [dx,dy] of mineArc.slice(1,6))stormOres.push({x:p.x+dx,y:p.y+(i%2?-dy:dy)})
})
const stormLayout:MapLayout=Object.freeze({
  id:'storm',starts:Object.freeze(stormStarts),homes:Object.freeze(stormStarts.slice(0,2)),rocks:Object.freeze([]),
  bays:Object.freeze(stormBays),ores:Object.freeze(stormOres),
  relaySpots:Object.freeze([[0,186],[126,172],[-134,165],[232,171],[-248,148]].map(([x,y])=>opposite({x:1536+x,y:6592+y}))),
  turret:opposite({x:1940,y:6688}),workerRally:[stormOres[3],stormOres[10]],
  patrol:paired([{x:2720,y:6430},{x:3000,y:4070},{x:2250,y:2010}]).concat(stormStarts[0])
})
export const stormLandmarks=Object.freeze({
  flags:paired([{x:1240,y:6760},{x:1910,y:6728},{x:2048,y:6336},{x:2350,y:6616},
    {x:1090,y:1590},{x:1620,y:2050},{x:1790,y:2310},{x:1360,y:2440},
    {x:2296,y:3120},{x:3070,y:1690},{x:3396,y:3856},{x:3640,y:4250},
    {x:3480,y:6260},{x:2980,y:5070},{x:520,y:4910}])
})

function fade(a:number,b:number,d:number){
  const t=Math.max(0,Math.min(1,(d-a)/(b-a)))
  return t*t*(3-2*t)
}
function stoneNoise(x:number,z:number,scale:number,seed:number){
  x/=scale;z/=scale
  const i=Math.floor(x),j=Math.floor(z),u=fade(0,1,x-i),v=fade(0,1,z-j)
  const at=(a:number,b:number)=>{
    let n=Math.imul(a,0x45d9f3b)^Math.imul(b,0x27d4eb2d)^seed
    n=Math.imul(n^(n>>>16),0x7feb352d)
    n=Math.imul(n^(n>>>15),0x846ca68b)
    return ((n^(n>>>16))>>>0)/4294967296-.5
  }
  return (at(i,j)*(1-u)+at(i+1,j)*u)*(1-v)+(at(i,j+1)*(1-u)+at(i+1,j+1)*u)*v
}
export type StormPoint=Readonly<{bed:number,water:number,flooded?:boolean,flowX:number,flowZ:number,grass:number,rock:number,walk:boolean,ramp:boolean}>
// The source tileset or JSON legend identifies a map before art is stripped
// for the worker. A source tile spans 4x4 navigation cells.
export type FieldArt=Readonly<{
  era?:number,width:number,height:number,walk:Uint8Array,water?:Uint8Array,elevation?:Uint8Array,
  tiles?:Uint16Array,labels?:readonly string[],cells?:Uint8Array,
  doodads:readonly Readonly<{code:number,x:number,z:number,sprite?:boolean,id?:string}>[]
}>
const fieldBiomes=['badlands','orbital','facility','volcanic','jungle','desert','glacier','twilight'] as const
export type FieldBiome=typeof fieldBiomes[number]
export type WeatherTerrain=Readonly<{biome:FieldBiome,water:number,highland:number}>
const surfaceLabels:readonly [RegExp,string][]=[
  [/magma|岩浆|流动熔岩/,'G15-01'],[/lava|ash|cinder|volcanic|火山|灰烬|熔岩/,'G16-01'],[/tar|焦油/,'G24-01'],
  [/water|river|sea|lake|水域|湖泊|河流/,'G03-01'],[/snow|雪/,'G26-01'],[/ice|glacier|arctic|冰/,'G25-01'],
  [/sand|dune|沙漠|沙丘/,'G22-01'],[/desert|干泥/,'G21-01'],[/jungle|forest|丛林|密叶|雨林/,'G18-01'],
  [/grass|草/,'G04-01'],[/mud|泥/,'G02-01'],[/temple|神庙/,'G20-01'],[/ruins|遗迹/,'G19-01'],
  [/rock|stone|gravel|碎石|岩地/,'G05-01'],[/dirt|soil|裸土/,'G01-01'],
  [/space|orbital|太空/,'G08-01'],[/pit|facility|室内设施|深井/,'G14-01'],[/twilight|暮光|裂隙/,'G27-01'],
]
export function fieldSurfaceId(label:string):string|undefined{
  if(typeof label!=='string'||!label)return
  if(/^G\d{2}-\d{2}$/i.test(label))return label.toUpperCase()
  const text=label.toLowerCase()
  return surfaceLabels.find(([pattern])=>pattern.test(text))?.[1]
}
export function fieldBiome(art?:FieldArt):FieldBiome|undefined{
  if(!art)return
  if(art.era!==undefined&&Number.isInteger(art.era)&&fieldBiomes[art.era])return fieldBiomes[art.era]
  // Vote only with tiles actually present. Unused JSON legend entries carry no weight.
  const votes=new Map<FieldBiome,number>()
  const byGroup:Record<string,FieldBiome>={G08:'orbital',G14:'facility',G15:'volcanic',G16:'volcanic',G18:'jungle',
    G19:'jungle',G20:'jungle',G21:'desert',G22:'desert',G24:'desert',
    G25:'glacier',G26:'glacier',G27:'twilight',G28:'twilight'}
  const kinds=art.labels?.map(fieldSurfaceId)
  let available=art.doodads.some(entry=>entry.id)
  for(const cell of art.cells??[]){
    const id=kinds?.[cell]
    if(!id)continue
    available=true
    const style=byGroup[id.slice(0,3)]
    if(style)votes.set(style,(votes.get(style)??0)+1)
  }
  return [...votes].sort((a,b)=>b[1]-a[1])[0]?.[0]??(available?'badlands':undefined)
}
export type TerrainRegion=Readonly<{
  verticalRange?:Readonly<{minY:number,maxY:number}>,
  crosscraft?: CrosscraftMapSource,
  art?:FieldArt,
  weatherTerrain?:WeatherTerrain,
  size:Readonly<{width:number,height:number}>,
  layout:MapLayout,flags:readonly Pos[],vents:readonly Pos[],
  fieldAt:(x:number,z:number)=>StormPoint,heightAt:(x:number,z:number)=>number,
  walkable:(p:Pos,padding?:number)=>boolean,buildable:(p:Pos,r:number)=>boolean,
  views:Readonly<{base:Pos,pass?:Pos,river?:Pos,ford:Pos}>
}>
const ridge:TerrainRegion=Object.freeze({
  size:stormSize,layout:stormLayout,flags:stormLandmarks.flags,vents:[],fieldAt:stormFieldAt,heightAt:stormHeightAt,
  walkable:stormWalkable,buildable:stormBuildable,
  views:{base:{x:1642,y:6607},pass:{x:2072,y:6517},river:{x:4240,y:5320},ford:{x:4096,y:4096}}
})
// A page and each match worker own separate copies. A new selection becomes
// current only when the application explicitly starts its new match.
let activeRegion:TerrainRegion|undefined
export function installLocalRegion(region:TerrainRegion){activeRegion=region}
function localRegion(){
  if(!activeRegion)throw Error('请先选择本地地图文件')
  return activeRegion
}
export function stormRegion(map:ReliefMapId):TerrainRegion{
  if(map==='lab')return labRegion()
  return map==='local'?localRegion():map==='ashes'?ashesRegion():ridge
}
export function localHeightAt(x:number,z:number){return localRegion().heightAt(x,z)}
export function localWalkable(p:Pos,padding=0){return localRegion().walkable(p,padding)}
// The ridges flank the approaches and split the high and low routes. The two
// slopes of each shelf are cut into its rim, never added over a blocked cell.
const buttresses=[
  [1050,6200,470,122,-.33],[1630,6150,240,95,.14],[560,7140,314,122,.62],
  [630,1660,290,138,-.92],[1480,1520,385,132,.2],[760,2480,254,82,.45],
  [2670,2750,614,168,-.52],[3190,3250,280,145,.73],[1820,3860,464,153,.32],
  [1680,5300,640,161,-.22],[2900,5700,384,115,.62],[3220,7190,648,205,-.76],
  [3260,900,368,206,.54],[560,860,390,190,-.36],[520,5690,460,224,1.13],
  [3310,4570,386,106,.77],[3450,3610,242,112,-.45],[2160,996,245,88,.12]
].map(([x,z,a,b,t])=>({x,z,a,b,c:detCos(t),s:detSin(t)}))
function stormVertex(x:number,z:number):StormPoint {
  // Opposite sides share broad clearances. Erosion, scree and foliage vary
  // independently in world space, so moving between bases reveals new ground.
  const east=x>span/2,u=east?span-x:x,v=east?span-z:z
  const coarse=stoneNoise(x,z,185,173),mid=stoneNoise(x,z,57,618),chips=stoneNoise(x,z,21,408)
  const fracture=coarse*98+mid*46+chips*22
  const bend=(z-span*.5)
  const channel=span*.5+392*detSin(bend*.00185)-106*detSin(bend*.0047)
  const slope=.7252*detCos(bend*.00185)-.4982*detCos(bend*.0047)
  const breadth=312+117*detCos(bend*.0028)+76*detSin(bend*.0062)+coarse*106
  // Three natural stone causeways. Their dry tops and their gaps come from
  // the very same signed shoreline as navigation and the river mesh.
  const causeway=Math.min(Math.abs(z-1792)-146,Math.abs(z-4096)-250,Math.abs(z-6400)-146)
  const river=Math.max(Math.abs(x-channel)-breadth+mid*52+chips*20, -causeway+fracture*.38)
  const inlet=6896+108*detSin((u-1536)*.0032)+49*detSin((u-1536)*.009)
  const estuary=Math.max(inlet-v+fracture, u-2680+detSin(v*.005)*116+fracture)
  const sideBranch=4300+227*detSin(u*.0026)+120*detSin(u*.005)
  const branch=Math.max(Math.abs(v-sideBranch)-Math.max(95,434-.171*u)+fracture, u-2112+fracture)
  const sea=Math.min(river,estuary,branch)
  let fx=slope,fz=1
  if(sea!==river){
    fx=east?1:-1
    fz=fx*(sea===branch?.59*detCos(u*.0026)+.60*detCos(u*.005):.35*detCos((u-1536)*.0032))
  }
  const velocity=detHypot(fx,fz)
  const home=v>4096?westSites[0]:westSites[1]
  const dx=u-home.x,dz=v-home.y
  // The exits lead east to the nearby ore field, and along the other flank
  // toward the transverse inlet. Ramp grade is independent of surface noise.
  const south=home===westSites[0],lateral=dz-(south?-68:128)
  const longitudinal=(south?-1:1)*dz,secondAxis=dx-(south?-268:94)
  const radius=detHypot(dx, dz*1.07)
  const lip=radius-608+fracture+49*detSin((dx+dz)*.008)
  const rampA=Math.max(Math.abs(lateral)-112,342-dx,dx-825)
  const rampB=Math.max(Math.abs(secondAxis)-83,298-longitudinal,longitudinal-830)
  const cut=Math.min(rampA,rampB)
  const shoulder=1-fade(-4,63,cut)
  const t=rampA<rampB?fade(386,775,dx):fade(334,766,longitudinal)
  const shelf=1-fade(-65,48,lip)
  const lift=shelf*(1-shoulder)+(1-t)*shoulder
  const cliff=(1-fade(46,92,Math.abs(lip+10)))*(1-shoulder)
  let spine=Math.min(x,z,span-x,span-z)-88+fracture*.48
  for(const r of buttresses){
    const a=u-r.x,b=v-r.z
    if(Math.abs(a)>r.a+125||Math.abs(b)>r.a+125)continue
    const d=detHypot((a*r.c+b*r.s)/r.a,(b*r.c-a*r.s)/r.b)
    spine=Math.min(spine,(d-1)*r.b+fracture*.64)
  }
  // Carve through the ridge at the ramp rather than leaving an invisible
  // obstacle or a rock slab in its path. Keep the industrial pads level.
  spine=Math.max(spine,62-cut,342-radius)
  const crag=1-fade(-126,29,spine)
  const rock=Math.max(1-fade(6,98,spine),cliff,1-fade(24,78,sea))
  const ramp=cut<=0&&t>.001&&t<.999
  const baseDistance=Math.min(radius-294,detHypot(dx-234,dz+18)-103)
  const detail=fade(0,124,baseDistance)*(1-shoulder)
  const ripple=(coarse*7+mid*3+chips*.92)*detail
  const peak=crag*(80+coarse*46+mid*55+chips*42)
  const weathering=cliff*(coarse*15+mid*30+chips*22)*detail
  const land=Math.min(200,88*lift+ripple+peak+weathering)
  const depth=fade(-62,48,sea)
  const bed=land*depth+(-67+mid*13+chips*8)*(1-depth)
  const walk=sea>52&&spine>24&&(Math.abs(lip+10)>77||cut<0)&&
    (shoulder<.04||cut<0||Math.abs(t-(1-shelf))<.07)
  const soil=.43*stoneNoise(x,z,372,913)+.36*stoneNoise(x,z,126,701)+.21*stoneNoise(x,z,34,191)
  const grass=fade(-.038,.062,soil+.07*coarse+.045*chips+.06*(1-fade(62,206,sea)))*
    (1-rock)*(1-shoulder*.9)*fade(-58,82,baseDistance)
  return {bed,water:tide,flooded:bed<=tide,flowX:fx/velocity,flowZ:fz/velocity,grass,rock,walk,ramp}
}

// Lazily materialise the survey only for this map. Each query reads the
// same triangle as the stage, including along a ramp and at a shoreline.
class StormSurvey {
  readonly vertices:StormPoint[]=[]
  readonly clearance=new Float32Array(stride*stride)
  constructor(){
    const gap=this.clearance
    for(let j=0;j<=edge;j++) for(let i=0;i<=edge;i++){
      const v=stormVertex(i*pitch,j*pitch)
      this.vertices.push(v)
      gap[j*stride+i]=v.walk?Infinity:0
    }
    // Chamfer distances are conservative after subtracting the cell radius.
    for(const step of [1,-1]){
      for(let z=step>0?1:edge-1;z>0&&z<edge;z+=step){
        for(let x=step>0?1:edge-1;x>0&&x<edge;x+=step){
          const i=z*stride+x,k=i-stride*step
          gap[i]=Math.min(gap[i],gap[i-step]+pitch,gap[k]+pitch,gap[k-1]+22.62,gap[k+1]+22.62)
        }
      }
    }
  }
  sample(x:number,z:number,field:'bed'|'rock'|'grass'|'flowX'|'flowZ'|'clearance'){
    const u=Math.max(0,Math.min(edge,x/pitch)),v=Math.max(0,Math.min(edge,z/pitch))
    const col=Math.min(edge-1,Math.floor(u)),row=Math.min(edge-1,Math.floor(v))
    const i=row*stride+col,s=u-col,t=v-row
    const a=(index:number)=>field==='clearance'?this.clearance[index]:this.vertices[index][field]
    return s+t<=1?a(i)*(1-s-t)+a(i+1)*s+a(i+stride)*t:
      a(i+stride+1)*(s+t-1)+a(i+1)*(1-t)+a(i+stride)*(1-s)
  }
}
let survey:StormSurvey|undefined
const stormSurvey=()=>survey??=new StormSurvey()
export function stormHeightAt(x:number,z:number){
  return Math.max(tide,stormSurvey().sample(x,z,'bed'))
}
export function stormFieldAt(x:number,z:number):StormPoint {
  const grid=stormSurvey()
  const ix=Math.max(0,Math.min(edge,Math.round(x/pitch))),iz=Math.max(0,Math.min(edge,Math.round(z/pitch)))
  const point=grid.vertices[iz*stride+ix]
  if(x===ix*pitch&&z===iz*pitch)return point
  const bed=grid.sample(x,z,'bed')
  return {bed,water:tide,flooded:bed<=tide,rock:grid.sample(x,z,'rock'),grass:grid.sample(x,z,'grass'),
    flowX:grid.sample(x,z,'flowX'),flowZ:grid.sample(x,z,'flowZ'),walk:grid.sample(x,z,'clearance')>8,ramp:point.ramp}
}
export function stormWalkable(p:Pos,padding=0){
  return p.x>=padding&&p.y>=padding&&p.x<=span-padding&&p.y<=span-padding&&
    stormSurvey().sample(p.x,p.y,'clearance')>=Math.max(8,padding+8)
}
function stormBuildable(p:Pos,r:number){
  if(!stormWalkable(p,r)||stormFieldAt(p.x,p.y).ramp)return false
  const h=stormHeightAt(p.x,p.y)
  for(let i=0;i<12;i++){
    const a=i*Math.PI/6,x=p.x+r*detCos(a),z=p.y+r*detSin(a)
    if(stormFieldAt(x,z).ramp||Math.abs(stormHeightAt(x,z)-h)>4)return false
  }
  return true
}

// PLACEHOLDER_SC1: Built-in 2-player 64x64 small training ground terrain decoded
// offline from map/03-对战合集/2起点/BWMapDB/(2)Ashes to Ashes.scm
// (SHA-256: e4a98edb3731143e81d4f0ef298a44a1d73a31fa9aa50b90ededf87b4c89159f).
// Only numeric terrain cells and resource coordinates are retained; replace with
// an authored original whitebox map when retiring SC1 placeholders.
const ashesStarts=Object.freeze([
  Object.freeze({x:3072,y:3616,id:'site-0',team:0}),
  Object.freeze({x:896,y:416,id:'site-1',team:1}),
])
const ashesBays=Object.freeze([{x:2944,y:3424},{x:1024,y:608}])
const ashesOres:readonly Pos[]=Object.freeze([
  [2880,96],[3008,96],[3136,96],[576,96],[704,96],[832,96],[2752,160],[512,160],[1408,160],
  [384,224],[1472,224],[320,288],[1536,288],[2624,1312],[2240,1376],[1408,1504],[832,1696],
  [768,1760],[3072,1952],[704,1952],[3136,2016],[832,2016],[3072,2272],[2944,2336],[2368,2464],
  [1856,2784],[1472,2912],[3328,3296],[3456,3360],[3456,3424],[3584,3808],[3456,3872],[3072,3936],
  [3328,3936],[1088,3936],[1408,3936],[3200,4000],[2944,4000],[1280,4000],
].map(([x,y])=>Object.freeze({x,y})))
const ashesVents:readonly Pos[]=Object.freeze([
  [1024,64],[1280,64],[2432,1280],[832,1856],[3008,2112],[1664,2816],[3712,3520],[3712,3648],
].map(([x,y])=>Object.freeze({x,y})))
const ashesRocks:readonly Rock[]=Object.freeze(ashesVents.map(p=>Object.freeze({x:p.x,y:p.y,r:48})))
const ashesLayout:MapLayout=Object.freeze({
  id:'ashes',
  starts:ashesStarts,
  homes:ashesStarts,
  bays:ashesBays,
  ores:ashesOres,
  rocks:ashesRocks,
  relaySpots:Object.freeze([[1088,448],[848,608],[1056,304],[736,512],[928,224]].map(([x,y])=>Object.freeze({x,y}))),
  turret:Object.freeze({x:1200,y:544}),
  workerRally:Object.freeze([{x:3072,y:3936},{x:832,y:96}]),
  patrol:Object.freeze([{x:2552,y:904},{x:2048,y:2048},ashesStarts[0]]),
})
const ashesFlags:readonly Pos[]=Object.freeze([
  {x:3273.525432638166,y:3817.525432638166},
  {x:896.0000465682728,y:700.9999999999961},
  {x:2395.6537899430014,y:858.3688228686698},
  {x:1051.6537719345101,y:3317.6312206076846},
])
const ASHES_RLE=[
  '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',
].join('')

function buildAshesRegion():TerrainRegion {
  const columns=256,rows=256,cellStep=16,levelH=72,waterLevel=-36,rowStride=columns+1
  const count=columns*rows,vertices=rowStride*(rows+1)
  const walk=new Uint8Array(count),levels=new Uint8Array(count),ramps=new Uint8Array(count)
  let pos=0
  for(let i=0;i<ASHES_RLE.length;){
    const code=ASHES_RLE.charCodeAt(i++)-65
    let digits=''
    while(i<ASHES_RLE.length){
      const c=ASHES_RLE.charCodeAt(i)
      if((c>=48&&c<=57)||(c>=97&&c<=122))digits+=ASHES_RLE[i++]
      else break
    }
    const len=digits?parseInt(digits,36):1
    for(let k=0;k<len;k++,pos++){
      walk[pos]=code&1
      levels[pos]=(code>>1)&3
      ramps[pos]=walk[pos]?((code>>3)&1):0
    }
  }
  const bed=new Float32Array(vertices),grass=new Float32Array(vertices)
  const rock=new Float32Array(vertices),direction=new Float32Array(vertices)
  const edges=new Uint8Array(vertices),free:number[]=[]
  const clampN=(n:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,n))
  const cellOf=(p:number,maxCount:number)=>clampN(Math.floor(p/cellStep),0,maxCount-1)
  const smoothT=(t:number)=>t*t*(3-2*t)
  for(let i=0;i<count;i++){
    if(!ramps[i])continue
    const k=i+Math.floor(i/columns)
    edges[k]|=2|8;edges[k+1]|=1|8
    edges[k+rowStride]|=2|4;edges[k+rowStride+1]|=1|4
  }
  for(let z=0;z<=rows;z++)for(let x=0;x<=columns;x++){
    const k=z*rowStride+x,X=x*cellStep,Z=z*cellStep
    let dry=0,fixed=0,floor=0,rockHeight=0,rockCount=0
    for(let j=Math.max(0,z-1);j<=Math.min(rows-1,z);j++){
      for(let i=Math.max(0,x-1);i<=Math.min(columns-1,x);i++){
        const c=j*columns+i,h=levels[c]*levelH
        if(walk[c]){
          dry++
          if(!ramps[c]){fixed++;floor+=h}
        }else{rockHeight+=h;rockCount++}
      }
    }
    const broad=stoneNoise(X,Z,310,1167),shelf=stoneNoise(X,Z,90,389),chips=stoneNoise(X,Z,25,477)
    const broken=.50*broad+.30*shelf+.20*chips
    if(fixed)bed[k]=floor/fixed
    else if(edges[k]){
      bed[k]=levels[cellOf(Z,rows)*columns+cellOf(X,columns)]*levelH
      free.push(k)
    }else{
      const ridgeH=31+57*broad+44*shelf+34*chips
      bed[k]=Math.min(200,rockHeight/rockCount+Math.max(5,ridgeH))
    }
    const boundary=rockCount/(dry+rockCount)
    rock[k]=edges[k]?0:Math.min(1,boundary*1.45)
    grass[k]=smoothT(clampN((broken+.06)*6,0,1))*(1-rock[k])*(edges[k]?.08:1)
  }
  for(let pass=0;pass<96;pass++){
    let change=0
    for(const i of free){
      const e=edges[i]
      let total=0,n=0
      if(e&1){total+=bed[i-1];n++}
      if(e&2){total+=bed[i+1];n++}
      if(e&4){total+=bed[i-rowStride];n++}
      if(e&8){total+=bed[i+rowStride];n++}
      const next=total/n
      change=Math.max(change,Math.abs(next-bed[i]))
      bed[i]=next
    }
    if(change<.005)break
  }
  for(let z=0;z<=rows;z++)for(let x=0;x<=columns;x++){
    direction[z*rowStride+x]=detAtan2(1,.55+.38*detSin(z*.049+x*.017))
  }
  const sample=(layer:Float32Array,x:number,z:number)=>{
    const i=cellOf(x,columns),j=cellOf(z,rows),k=j*rowStride+i
    const a=clampN(x/cellStep-i,0,1),b=clampN(z/cellStep-j,0,1)
    if(a+b<=1)return layer[k]*(1-a-b)+layer[k+1]*a+layer[k+rowStride]*b
    return layer[k+rowStride+1]*(a+b-1)+layer[k+1]*(1-b)+layer[k+rowStride]*(1-a)
  }
  const heightAt=(x:number,z:number)=>Math.max(waterLevel,sample(bed,x,z))
  const fieldAt=(x:number,z:number):StormPoint=>{
    const i=cellOf(z,rows)*columns+cellOf(x,columns),a=sample(direction,x,z)
    return {bed:sample(bed,x,z),water:waterLevel,flooded:false,flowX:detCos(a),flowZ:detSin(a),
      rock:sample(rock,x,z),grass:sample(grass,x,z),walk:!!walk[i],ramp:!!ramps[i]}
  }
  const fits=(p:Pos,r:number,building:boolean)=>{
    const {x,y}=p,{width,height}=ashesSize
    if(!(r>=0&&x>=r&&x<width&&x<=width-r&&y>=r&&y<height&&y<=height-r))return false
    const i=cellOf(y,rows)*columns+cellOf(x,columns),level=levels[i]
    if(!walk[i]||building&&ramps[i])return false
    if(!r)return true
    const right=cellOf(x+r,columns),bottom=cellOf(y+r,rows)
    for(let j=cellOf(y-r,rows);j<=bottom;j++){
      const dz=Math.max(j*cellStep-y,y-(j+1)*cellStep,0)
      for(let a=cellOf(x-r,columns);a<=right;a++){
        const c=j*columns+a
        if(walk[c]&&(!building||!ramps[c]&&levels[c]===level))continue
        const dx=Math.max(a*cellStep-x,x-(a+1)*cellStep,0)
        if(dx*dx+dz*dz<r*r)return false
      }
    }
    return true
  }
  return Object.freeze({
    layout:ashesLayout,
    size:ashesSize,
    flags:ashesFlags,
    vents:ashesVents,
    walkable:(p:Pos,padding=0)=>fits(p,padding,false),
    buildable:(p:Pos,r:number)=>fits(p,r,true),
    heightAt,
    fieldAt,
    views:Object.freeze({base:ashesStarts[0],pass:{x:1096,y:3336},river:undefined,ford:{x:2048,y:2048}}),
  })
}
let cachedAshesRegion:TerrainRegion|undefined
function ashesRegion():TerrainRegion{return cachedAshesRegion??=buildAshesRegion()}

// 地貌测试. Survey units are shared by the worker, picking, the radar and both
// surfaces. The two sites are landmarks in one match, never alternate maps.
const labTree = Object.freeze({
  x: 1088, y: 2112, scale: 1.6,
  focus: {x: 1088, y: 1992}, near: {x: 1088, y: 2112}, worker: {x: 1088, y: 2240},
  drops: [{x: 1180, y: 2244}, {x: 996, y: 2244}] as const,
})
const azimuth = 36.5 * Math.PI / 180
const labRoad = Object.freeze({
  x: 2976, y: 2048, scale: 2.7, angle: azimuth, halfWidth: 229, halfLength: 224,
  focus: {x: 2976, y: 2048}, near: {x: 2976, y: 2048}, worker: {x: 3030, y: 2088},
  drops: [{x: 2920, y: 2124}, {x: 3032, y: 1972}] as const,
})
export const terrainLab = Object.freeze({
  size: Object.freeze({width: 4096, height: 4096}), tree: labTree, road: labRoad,
})
export function labSiteAt(x:number,z:number) {
  return [labTree,labRoad].find(site => [site.focus,site.near].some(p => detHypot(x-p.x,z-p.y)<1))
}
const roadCos = detCos(azimuth), roadSin = detSin(azimuth)
export function labRoadCoordinates(x: number, z: number) {
  const dx = (x - labRoad.x) / labRoad.scale, dz = (z - labRoad.y) / labRoad.scale
  const u = dx * roadCos + dz * roadSin, v = dz * roadCos - dx * roadSin
  return {u, v, inset: Math.min(labRoad.halfWidth - Math.abs(u), labRoad.halfLength - Math.abs(v))}
}

// D52-02 + E03, surveyed across the three mating pieces in 10-unit stations.
// Each column supplies the top edge, the height at that lip and the outer toe.
const labLip = [-24,-24,-24,-26,-26,-28,-25,-24,-18,-16,-13,-14,-14,-14,-14,-19,-22,-20,-18,-19,-22,-19,-14,-14,-14,-10,-12,-12,-10,-13,-16,-22,-25,-28,-26,-25,-20,-22,-24,-30,-34,-36]
const labCrest = [73,73,72,72,74,74,78,79,82,82,78,72,71,75,71,76,79,81,80,77,77,77,78,75,75,71,72,79,84,79,74,70,65,66,67,71,72,70,68,60,56,54]
const labToe = [43,45,45,43,43,38,40,48,50,53,52,45,42,51,49,45,45,50,52,50,49,45,47,54,56,44,44,56,57,55,49,42,41,39,42,47,47,44,41,38,32,26]
function labSection(profile: readonly number[], u: number) {
  const f = Math.max(0, Math.min(profile.length - 1, (u + 170) / 10))
  const i = Math.min(profile.length - 2, Math.floor(f))
  return profile[i] + (profile[i+1] - profile[i]) * (f-i)
}
function labRoadBlocked(u: number, v: number, r: number) {
  // Chamfered shaft and the footprint of the foundry, including its pipework.
  const dx = Math.abs(u-94), dz = Math.abs(v-10)
  const shaft = dx <= 26+r && dz <= 31+r && dx+dz <= 48+Math.SQRT2*r
  const foundry = u >= -168-r && u <= -62.45+r && v >= -86-r && v <= 43.55+r
    && u+v <= -40.15+Math.SQRT2*r && .474*u-v <= 51.4+1.107*r
  return shaft || foundry
}
function labWalkable(p: Pos, radius = 0) {
  const {width,height} = terrainLab.size
  if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(radius) || radius<0) return false
  if (p.x < radius || p.y < radius || p.x > width-radius || p.y > height-radius) return false
  if (p.x > 1936) {
    const {u,v} = labRoadCoordinates(p.x,p.y)
    return !labRoadBlocked(u,v,radius/labRoad.scale)
  }
  const u = (p.x-labTree.x)/labTree.scale, v = (p.y-labTree.y)/labTree.scale, r = radius/labTree.scale
  if (u < -250-r || u > 314+r || v < -520-r || v > 61+r) return true
  // The exposed flanks are steep. Walk around them to the broad north ramp.
  if (v>=-415-r && v<=18+r &&
      ((u>=-243-r && u<=-179+r) || (u>=243-r && u<=307+r))) return false
  if (u < -202-r || u > 266+r || v < -74-r) return true
  // A unit may skirt the irregular toe, but it must clear the full width
  // of its footprint, including the end caps and the projecting root tips.
  const lo = Math.max(-202,u-r), hi = Math.min(266,u+r)
  const steps=Math.ceil((hi-lo)/5)
  for (let i=0;i<=steps;i++) {
    const a=Math.min(hi,lo+i*5)
    const span = Math.sqrt(Math.max(0,r*r-(a-u)**2))
    if (v >= labSection(labLip,a)-8-span && v <= labSection(labToe,a)+3+span) return false
  }
  return true
}
function labVertex(x: number, z: number) {
  if (x > 1936) {
    const {u,v,inset} = labRoadCoordinates(x,z)
    if (inset<=0 || Math.abs(u)<=37.65 || (u>=52 && v>=-121 && v<=52) ||
        (u>=37.65 && v>=-121 && v<=17) || (u>=81 && v>=-203 && v<=-121)) return 0
    // Outside the armour the wind-sculpted surface sits just below the kerb.
    return -1.34*labRoad.scale*fade(0,13,inset)*fade(37.65,49,Math.abs(u))
  }
  const u = (x-labTree.x)/labTree.scale, v = (z-labTree.y)/labTree.scale
  if (u < -250 || u > 314 || v < -520 || v > 20) return 0
  const lip = labSection(labLip,u)
  const end = Math.max(-176-u,u-240,0)
  const top = labSection(labCrest,u)-2
  // The high bench has a long, traversable north ramp. The lateral cuts
  // close the two ends without extruding the art all around the plateau.
  const bench = top + (76-top)*fade(0,96,lip-v)
  return labTree.scale*bench*fade(-520,-220,v)*(1-fade(0,74,end))*(1-fade(lip-3,lip+23,v))
}
function makeLabRegion(): TerrainRegion {
  const starts = [{id:'south',team:0,x:768,y:3264},{id:'north',team:1,x:3328,y:832}]
  const bays = starts.map(p=>({x:p.x+(p.team?-128:128),y:p.y+(p.team?-208:208)}))
  const siteOres = starts.flatMap(p=>mineArc.map(([dx,dz])=>({x:p.x+(p.team?-dx:dx),y:p.y+(p.team?-dz:dz)})))
  const layout: MapLayout = Object.freeze({
    id:'lab', starts, homes:starts, bays, ores:siteOres, rocks:[],
    workerRally:[siteOres[3],siteOres[10]], relaySpots:[{x:3536,y:704},{x:3456,y:624},{x:3140,y:612}],
    turret:{x:3264,y:634}, patrol:[labRoad.worker,labTree.worker,starts[0]],
  })
  const {width,height} = terrainLab.size, stride = width/pitch+1
  const heights = new Float32Array(stride*(height/pitch+1))
  for (let j=0;j<=height/pitch;j++) for (let i=0;i<stride;i++) heights[j*stride+i] = labVertex(i*pitch,j*pitch)
  function heightAt(x:number,z:number) {
    const a=Math.max(0,Math.min(width,x))/pitch,b=Math.max(0,Math.min(height,z))/pitch
    const i=Math.min(stride-2,Math.floor(a)),j=Math.min(height/pitch-1,Math.floor(b))
    const k=j*stride+i,u=a-i,v=b-j
    return u+v<=1 ? heights[k]*(1-u-v)+heights[k+1]*u+heights[k+stride]*v
      : heights[k+1+stride]*(u+v-1)+heights[k+1]*(1-v)+heights[k+stride]*(1-u)
  }
  function buildable(p:Pos,r:number) {
    if (!labWalkable(p,r)) return false
    const h=heightAt(p.x,p.y)
    for (let i=0;i<8;i++) {
      const a=i*Math.PI/4
      if (Math.abs(heightAt(p.x+r*detCos(a),p.y+r*detSin(a))-h)>5) return false
    }
    return true
  }
  function fieldAt(x:number,z:number):StormPoint {
    const walk=labWalkable({x,y:z}), bed=heightAt(x,z)
    const apron=labRoadCoordinates(x,z).inset
    const trail=Math.abs(z-labTree.y-141-16*detSin((x-labTree.x)*.017))
    const cover=.69+.42*stoneNoise(x,z,164,72)+.34*stoneNoise(x,z,58,87)
    const grass=cover*fade(21,77,trail)*(1-fade(-56,0,apron))
    return {bed,walk,water:tide,flowX:0,flowZ:0,grass,rock:walk ? .14 : .82,
      ramp:walk && bed>0 && bed<120 && !buildable({x,y:z},20)}
  }
  return Object.freeze({layout,size:terrainLab.size,flags:[],vents:[],fieldAt,heightAt,
    walkable:labWalkable,buildable,views:{base:starts[0],pass:labTree.focus,ford:labRoad.focus}})
}
let cachedLabRegion:TerrainRegion|undefined
function labRegion():TerrainRegion {return cachedLabRegion??=makeLabRegion()}
