// PLACEHOLDER_SC2: Deterministic 20 Hz Galaxy Coroutine Scheduler + Native API Runtime.
// Pure domain module: zero DOM, Worker, wall-clock or Math.random access.
import { detAtan2, detCos, detHypot, detSin } from '../../units/det-math.ts'
import type { Actor } from '../actor.ts'
import type { CampaignDriver } from '../campaign-driver.ts'
import { distance } from '../path.ts'
import type { Sc2Engine } from '../sc2-economy.ts'
import {
  D, HZ,
  type CampaignAchievementView,
  type CampaignBossBarView,
  type CampaignCameraDirective,
  type CampaignDifficulty,
  type CampaignDropPodEvent,
  type CampaignFadeView,
  type CampaignFrame,
  type CampaignMapPayload,
  type CampaignMercButtonView,
  type CampaignObjectiveView,
  type CampaignPingView,
  type CampaignRegion,
  type CampaignReticleView,
  type CampaignSfxEvent,
  type CampaignStatLine,
  type CampaignTextTagView,
  type CampaignTimerView,
  type CampaignTransmissionView,
  type Command,
  type Kind,
  type Pos,
} from '../shared.ts'
import type { World } from '../world.ts'
import { SC2_XML_UNIT_TO_KIND } from '../../units/sc2-campaign-units.ts'
import { SC2_TERRAN_STATS, isSc2Kind } from '../../units/sc2-terran.ts'
import type { GalaxyMissionModule, GalaxyRuntimeHost, GalaxyTriggerHandler } from './galaxy-host.ts'

const SC2_GRID = 32

/** Map SC2 player index (1=Human, 2=PrimaryEnemy, 0=Neutral, 3..15=Extra) to internal team index. */
export function sc2PlayerToTeam(p: number): number {
  if (p === 1) return 0
  if (p === 2) return 1
  if (p === 0) return 2
  return p
}

export function teamToSc2Player(t: number): number {
  if (t === 0) return 1
  if (t === 1) return 2
  if (t === 2) return 0
  return t
}

function difficultyIndex(d: CampaignDifficulty): number {
  return d === 'casual' ? 1 : d === 'normal' ? 2 : d === 'hard' ? 3 : 4
}

interface GalaxyPoint {
  x: number
  y: number
  angle?: number
}

interface GalaxyCameraInfo {
  x: number
  y: number
  distance: number
  pitch: number
  yaw: number
}

interface GalaxyOrder {
  abil: string
  cmdIdx: number
  targetPoint?: GalaxyPoint
  targetUnit?: Actor
}

interface GalaxyTrigger {
  readonly id: number
  readonly funcName: string
  enabled: boolean
  execCount: number
}

interface GalaxyEventBinding {
  trig: GalaxyTrigger
  kind:
    | 'map_init'
    | 'periodic'
    | 'timer'
    | 'unit_died'
    | 'unit_damaged'
    | 'unit_attacked'
    | 'unit_region'
    | 'unit_range_point'
    | 'unit_range_unit'
    | 'unit_order'
    | 'unit_cargo'
    | 'unit_construct'
    | 'unit_train'
    | 'player_prop'
    | 'unit_selected'
    | 'unit_click'
  periodTicks?: number
  nextTick?: number
  timerId?: number
  player?: number
  prop?: number
  stage?: number
  unit?: Actor | null
  refUnit?: Actor | null
  region?: CampaignRegion
  point?: GalaxyPoint
  range?: number
  state?: boolean // true=enter/in, false=leave/out
  damageFatal?: number // 0=either, 1=fatal, 2=nonfatal
  inside?: Set<number>
}

interface GalaxyThread {
  readonly id: number
  readonly trigId: number
  gen: Generator<unknown, unknown, unknown>
  waitTicks: number
  waitTransmissionSeq?: number
  waitThreadId?: number
  waitQueue?: boolean
  eventUnit?: Actor | null
  eventTarget?: Actor | null
  eventCargo?: Actor | null
  eventProgressUnit?: Actor | null
  eventPlayer?: number
  done: boolean
}

interface AiWaveDraft {
  gatherPoint?: Pos
  targetPoint?: Pos
  targetTeam?: number
  patrol?: boolean
  waypoints: Pos[]
  units: Array<{unitType: string, count: number}>
  useUnits: Actor[]
}

interface ActiveAiWave {
  id: number
  sc2Player: number
  units: Actor[]
  waypoints: Pos[]
  wpIdx: number
  targetPoint?: Pos
  targetTeam?: number
  patrol?: boolean
}

interface CampaignTimerState {
  id: number
  title: string
  remainingTicks: number
  initialTicks: number
  repeating: boolean
  paused: boolean
  running: boolean
  visible: boolean
}

interface CampaignTextTagState {
  id: number
  text: string
  x: number
  y: number
  unitId?: number
  visible: boolean
  color?: string
  expireTick?: number
}

interface CampaignCheckpoint {
  label: string
  tick: number
  money: [number, number]
  gas: [number, number]
  kills: [number, number]
  actors: Array<{
    kind: Kind
    team: number
    x: number
    y: number
    angle: number
    hullAngle: number
    hp: number
    maxHp: number
    shields: number
    energy: number
    build: number
    hidden: boolean
    invulnerable: boolean
    unselectable: boolean
    uncommandable: boolean
    paused: boolean
    hero: boolean
    burrowed: boolean
    scale: number
    customName?: string
    sc2UnitType?: string
    sc2ObjectId?: number
    molotovEnabled: boolean
    speedBonus: number
    kills: number
  }>
  objectives: Array<CampaignObjectiveView & {hidden?: boolean}>
  timers: CampaignTimerState[]
  pings: CampaignPingView[]
  revealers: Array<{id: number, x: number, y: number, r: number, team: number, enabled: boolean}>
  enabledTech: string[]
  blockedTech: string[]
  mercCooldowns: Array<[string, number]>
}

interface MercSpec {
  id: string
  nameZh: string
  nameEn: string
  costMinerals: number
  cooldownSec: number
  unitKind: Kind
  unitType: string
  count: number
}

const MERC_SPECS: readonly MercSpec[] = [
  {
    id: 'merc_war_pigs',
    nameZh: '战猪陆战队 ×4',
    nameEn: 'War Pigs ×4',
    costMinerals: 200,
    cooldownSec: 120,
    unitKind: 'sc2_camp_war_pig',
    unitType: 'WarPig',
    count: 4,
  },
  {
    id: 'merc_devil_dogs',
    nameZh: '恶魔犬火蝠 ×2',
    nameEn: 'Devil Dogs ×2',
    costMinerals: 250,
    cooldownSec: 120,
    unitKind: 'sc2_camp_devil_dog',
    unitType: 'DevilDog',
    count: 2,
  },
]

interface YieldSignal {
  readonly kind: 'wait' | 'transmission' | 'queue_enter' | 'thread'
  readonly ticks?: number
  readonly seq?: number
  readonly threadId?: number
}

function inferSpeaker(soundKey: string, lang: 'zh' | 'en'): {speaker: string; portraitKey: string} {
  // Strip SC2 mission ID prefix (e.g. "TRaynor01Adjutant00019" -> "adjutant00019") so mission name never overrides speaker!
  const low = soundKey.replace(/^(?:TV)?[TZP][a-z]+\d{2}(?:[ABS](?=[A-Z]))?(?:Briefing)?/, '').toLowerCase()
  if (low.includes('adjutant')) return {speaker: lang === 'zh' ? '副官' : 'Adjutant', portraitKey: 'adjutant'}
  if (low.includes('arcturus') || low.includes('mengsk')) return {speaker: lang === 'zh' ? '阿克图尔斯·蒙斯克' : 'Arcturus Mengsk', portraitKey: 'mengsk'}
  if (low.includes('tychus')) return {speaker: lang === 'zh' ? '泰凯斯·芬利' : 'Tychus Findlay', portraitKey: 'tychus'}
  if (low.includes('horner')) return {speaker: lang === 'zh' ? '马特·霍纳' : 'Matt Horner', portraitKey: 'adjutant'}
  if (low.includes('medic')) return {speaker: lang === 'zh' ? '医疗兵' : 'Medic', portraitKey: 'medic'}
  if (low.includes('dominion') || low.includes('officer')) return {speaker: lang === 'zh' ? '帝国士兵' : 'Dominion Trooper', portraitKey: 'dominion'}
  if (low.includes('female') || low.includes('clarice') || low.includes('woman')) return {speaker: lang === 'zh' ? '殖民地平民' : 'Mar Sara Colonist', portraitKey: 'colonist_f'}
  if (low.includes('civilian') || low.includes('colonist') || low.includes('john') || low.includes('southie')) return {speaker: lang === 'zh' ? '殖民地平民' : 'Mar Sara Colonist', portraitKey: 'colonist'}
  if (low.includes('raynor')) return {speaker: lang === 'zh' ? '吉姆·雷诺' : 'Jim Raynor', portraitKey: 'raynor'}
  if (low.includes('marine')) return {speaker: lang === 'zh' ? '突击队员' : 'Raider Marine', portraitKey: 'marine'}
  return {speaker: lang === 'zh' ? '前线通讯' : 'Transmission', portraitKey: 'adjutant'}
}

const SC2_ACHIEVEMENT_TITLES: Record<string, {zh: string; en: string}> = {
  TRaynor01_1: {zh: '解放日（完成任务）', en: 'Liberation Day'},
  TRaynor01_2: {zh: '雷诺的传奇（雷诺亲手击杀 5 名敌军）', en: 'Raynor\'s Back'},
  TRaynor01_3: {zh: '打倒蒙斯克（摧毁全部 6 座全息宣传牌）', en: 'Down with Mengsk'},
  TRaynor02_1: {zh: '亡命之徒（完成任务）', en: 'The Outlaws'},
  TRaynor02_2: {zh: '现金为王（解救叛军基地）', en: 'Cash Reward'},
  TRaynor02_3: {zh: '迅雷之势（10 分钟内完成任务）', en: 'Be Quick or Be Dead'},
  TRaynor03_1: {zh: '关键时刻（成功坚守 20 分钟撤离）', en: 'Zero Hour'},
  TRaynor03_2: {zh: '绝地救援（解救全部 3 支被困叛军小队）', en: 'Hold the Line'},
  TRaynor03_3: {zh: '最棒的防御（摧毁 4 座异虫孵化场）', en: 'The Best Defense...'},
}

const SC2_UPGRADE_NAME_MAP: Record<string, string> = {
  TerranInfantryWeaponsLevel1: 'infantry_weapons_1',
  TerranInfantryWeaponsLevel2: 'infantry_weapons_2',
  TerranInfantryWeaponsLevel3: 'infantry_weapons_3',
  TerranInfantryArmorsLevel1: 'infantry_armor_1',
  TerranInfantryArmorsLevel2: 'infantry_armor_2',
  TerranInfantryArmorsLevel3: 'infantry_armor_3',
  TerranVehicleWeaponsLevel1: 'vehicle_weapons_1',
  TerranVehicleArmorsLevel1: 'vehicle_armor_1',
  ShieldWall: 'combat_shield',
  Stimpack: 'stimpack',
  PunisherGrenades: 'concussive_shells',
}

function pointInRegion(reg: CampaignRegion | undefined | null, p: Pos): boolean {
  if (!reg) return false
  let hit = false
  for (const sh of reg.shapes) {
    let inside = false
    if (sh.type === 'circle') {
      const dx = p.x - sh.x
      const dy = p.y - sh.y
      inside = dx * dx + dy * dy <= sh.r * sh.r
    } else {
      inside = p.x >= sh.minX && p.x <= sh.maxX && p.y >= sh.minY && p.y <= sh.maxY
    }
    if (sh.neg) {
      if (inside) hit = false
    } else if (inside) {
      hit = true
    }
  }
  return hit
}

function regionCenter(reg: CampaignRegion | undefined | null): GalaxyPoint {
  if (!reg || !reg.shapes.length) return {x: 0, y: 0}
  let sx = 0, sy = 0, n = 0
  for (const sh of reg.shapes) {
    if (sh.neg) continue
    if (sh.type === 'circle') {
      sx += sh.x; sy += sh.y; n++
    } else {
      sx += (sh.minX + sh.maxX) * 0.5; sy += (sh.minY + sh.maxY) * 0.5; n++
    }
  }
  return n > 0 ? {x: sx / n, y: sy / n} : {x: 0, y: 0}
}

export class Sc2CampaignDriver implements CampaignDriver {
  readonly missionId: string
  private readonly mapData: CampaignMapPayload
  private readonly scriptMod: GalaxyMissionModule
  private readonly difficulty: CampaignDifficulty
  private readonly lang: 'zh' | 'en'

  private world!: World
  private engine!: Sc2Engine
  private rng = 0x5c201001

  private handlers: Record<string, GalaxyTriggerHandler> = {}
  private triggers = new Map<number, GalaxyTrigger>()
  private events: GalaxyEventBinding[] = []
  private threads: GalaxyThread[] = []
  private triggerQueue: number[] = []
  private queuePaused = false
  private currentThread: GalaxyThread | null = null
  private nextId = 1

  private placedByObjectId = new Map<number, Actor>()
  private lastCreatedUnit: Actor | null = null
  private lastCreatedGroup: Actor[] = []
  private lastCreatedObjectiveId = 0
  private lastCreatedPingId = 0
  private lastCreatedRevealerId = 0
  private lastTransmissionSeq = 0
  private transmissionEndTick = 0
  private activeTransmission?: CampaignTransmissionView
  private activeBanner?: {seq: number, text: string}
  private bannerSeq = 0

  private objectives = new Map<number, CampaignObjectiveView & {hidden?: boolean}>()
  private pings = new Map<number, CampaignPingView>()
  private timers = new Map<number, CampaignTimerState>()
  private timerWindowToTimer = new Map<number, number>()
  private lastCreatedTimerWindowId = 0
  private textTags = new Map<number, CampaignTextTagState>()
  private lastCreatedTextTagId = 0
  private bossBar?: CampaignBossBarView & {visible: boolean}
  private revealers = new Map<number, {id: number, x: number, y: number, r: number, team: number, enabled: boolean}>()
  private loopStack: {group: Actor[], idx: number}[] = []
  private playerLoopStack: {group: number[], idx: number}[] = []

  // Campaign AI wave scheduler + tech locks + Hyperion perks/mercs + checkpoint
  private aiCampaignPlayers = new Set<number>()
  private aiWaveDrafts = new Map<number, AiWaveDraft>()
  private stagedWaveUnits: Array<{unitType: string, count: number}> = []
  private aiPendingWaves: Array<{launchTick: number, sc2Player: number, draft: AiWaveDraft}> = []
  private aiActiveWaves = new Map<number, ActiveAiWave>()
  private unitToWave = new Map<number, number>()
  private enabledTech = new Set<string>()
  private blockedTech = new Set<string>()
  private mercCooldownUntil = new Map<string, number>()
  private lostCounts: [number, number] = [0, 0]
  private checkpoint?: CampaignCheckpoint

  private pendingTransports = new Map<number, {point: Pos, cooldown: number, afterMove?: Pos}>()
  private autoReveals: Array<{revealReg: CampaignRegion, triggerReg: CampaignRegion, team: number, triggered: boolean}> = []
  private cinematic = false
  private cinematicSkippable = false
  private skipTrigger: GalaxyTrigger | null = null
  private skippableThreadId: number | null = null
  private cameraSeq = 0
  private lastCamera?: CampaignCameraDirective
  private savedCamera?: GalaxyCameraInfo
  private outcome?: 'victory' | 'defeat'
  private storedSelection: Actor[] = []
  private allUnitsPaused = false
  private fadeSeq = 0
  private fadeState?: CampaignFadeView
  private hideResources = false
  private hideSupply = false
  private attachments = new Map<number, CampaignReticleView>()
  private lastCreatedActorHandle: {id: number, unitId?: number} | null = null
  private lastCreatedScopeHandle: {id: number, unitId?: number} | null = null
  private dropPodSeq = 0
  private activeDropPods: CampaignDropPodEvent[] = []
  private pendingDropPods: Array<{impactTick: number, pt: Pos, units: Actor[]}> = []
  private sfxSeq = 0
  private recentSfx: Array<CampaignSfxEvent & {expireTick: number}> = []
  private soundtrack?: string
  private victoryStats: CampaignStatLine[] = []
  private awardedAchievements = new Map<string, CampaignAchievementView>()
  private tipSeq = 0
  private activeTip?: {seq: number, title: string, text: string}
  private autosaveSeq = 0
  private activeAutosave?: {seq: number, label: string}
  private teamHandicap = new Map<number, number>()

  // Galaxy constants table (c_* and lib*_gv_*)
  private readonly C: Record<string, any> = {
    c_playerAny: -1,
    c_timeGame: 0,
    c_timeReal: 1,
    c_timeAI: 2,
    c_orderQueueReplace: 0,
    c_orderQueueAddToEnd: 1,
    c_orderQueueAddToFront: 2,
    c_unitCountAlive: 0,
    c_unitCountAll: 1,
    c_unitCountDead: 2,
    c_unitPropLife: 0,
    c_unitPropLifePercent: 1,
    c_unitPropLifeMax: 2,
    c_unitPropShields: 3,
    c_unitPropEnergy: 4,
    c_unitPropEnergyPercent: 5,
    c_unitPropMovementSpeed: 9,
    c_unitPropKills: 16,
    c_unitPropCurrent: true,
    c_unitPropMax: false,
    c_unitStateHidden: 1,
    c_unitStateInvulnerable: 2,
    c_unitStateSelectable: 3,
    c_unitStateTargetable: 4,
    c_unitStateTooltipable: 5,
    c_unitStatePaused: 6,
    c_unitStateHighlightable: 7,
    c_unitStateStatusBar: 8,
    c_unitStateRadarable: 9,
    c_unitStateFidget: 10,
    c_unitStateTurnSuppressed: 11,
    c_unitStateUsingSupply: 12,
    c_unitDamageEither: 0,
    c_unitDamageFatal: 1,
    c_unitDamageNonFatal: 2,
    c_unitDamageTypeAny: -1,
    c_unitCreateConstruct: 1,
    c_unitFlagMissile: 1,
    c_unitProgressStageStart: 0,
    c_unitProgressStageComplete: 1,
    c_unitAbilStageComplete: 0,
    c_unitAbilStageExecute: 1,
    c_unitAllianceAny: 0,
    c_unitAllianceAlly: 1,
    c_unitAllianceEnemy: 2,
    c_unitAllianceNeutral: 3,
    c_objectiveStateActive: 0,
    c_objectiveStateCompleted: 1,
    c_objectiveStateFailed: 2,
    c_objectiveStateHidden: 3,
    c_invalidObjectiveId: 0,
    c_invalidPingId: 0,
    c_invalidPortraitId: 0,
    c_invalidTransmissionId: 0,
    c_gameOverVictory: 0,
    c_gameOverDefeat: 1,
    c_gameResultVictory: 0,
    c_gameResultDefeat: 1,
    c_transitionDurationDefault: -1,
    c_transmissionDurationAdd: 0,
    c_transmissionDurationSet: 1,
    c_triggerQueueRemove: 0,
    c_triggerQueueRetain: 1,
    c_allianceIdPassive: 0,
    c_allianceIdVision: 1,
    c_allianceIdControl: 2,
    c_allianceIdSpend: 3,
    c_allianceIdTrade: 4,
    c_allianceIdSeekHelp: 5,
    c_allianceIdGiveHelp: 6,
    c_allianceIdChat: 7,
    c_allianceIdDefeat: 8,
    c_allianceIdPushable: 9,
    c_playerPropMinerals: 0,
    c_playerPropVespene: 1,
    c_playerPropSuppliesMade: 2,
    c_playerPropSuppliesUsed: 3,
    c_playerPropHandicap: 10,
    c_playerPropOperSetTo: 0,
    c_playerPropOperAdd: 1,
    c_playerPropOperSubtract: 2,
    c_playerStateDisplayInLeaderPanel: 0,
    c_playerStateFidgetingEnabled: 1,
    c_playerStateXPGain: 2,
    c_playerStateShowScore: 3,
    c_targetFilterGround: 0,
    c_targetFilterAir: 1,
    c_targetFilterStructure: 17,
    c_targetFilterWorker: 19,
    c_targetFilterMissile: 23,
    c_targetFilterItem: 25,
    c_targetFilterPreventDefeat: 29,
    c_targetFilterBuried: 33,
    c_targetFilterDead: 34,
    c_targetFilterCloaked: 35,
    c_targetFilterHidden: 36,
    c_targetFilterInvulnerable: 42,
    c_techCountQueuedOrBetter: 0,
    c_techCountCompleteOnly: 1,
    c_textTagNone: 0,
    c_textTagTimeDuration: 0,
    c_textTagTimePermanent: 1,
    c_timerWindowNone: 0,
    c_timerWindowColorTime: 0,
    c_creepSpeedGrowth: 0,
    c_diffRepairDamage: 1,
    c_soundCategoryDialogue: 1,
    c_soundCategoryVoice: 2,
    c_cameraValueDistance: 0,
    c_cameraValuePitch: 1,
    c_cameraValueYaw: 2,
    c_cameraPositionTarget: 0,
    c_cameraDirectionZ: 0,
    c_fadeStyleNormal: 0,
    c_backgroundFixed: 0,
    c_animFlagNonLooping: 0,
    c_animFlagPlayForever: 1,
    c_animNameDefault: 'BSD',
    c_animTimeDefault: -1,
    c_soundOffsetEnd: 1,
    c_soundtrackCategoryMusic: 0,
    c_soundtrackCueAny: -1,
    c_soundtrackIndexAny: -1,
    c_syncFrameTypeResourcePanel: 0,
    c_syncFrameTypeSupply: 1,
    c_uiModeFullscreen: 0,
    c_helpPanelPageTutorials: 0,
    libCamp_gv_campaignHintDelay: 0.5,
    libCamp_gv_campaignObjectiveDelay: 0.8,
    libCamp_ge_CampaignMessageFormatNotFormat_FormatMessage: 0,
    libCamp_ge_CampaignMessageType_MissionFailed: 1,
    libCamp_ge_DropPodRace_Terran: 0,
    libCamp_ge_DropPodRace_Zerg: 1,
    libCamp_ge_DropPodRace_Protoss: 2,
    libCamp_ge_MapID_MapTRaynor01: 1,
    libCamp_ge_MapID_MapTRaynor02: 2,
    libCamp_ge_MapID_MapTRaynor03: 3,
    libCamp_ge_MissionObjective_TRaynor03Objective1: 1,
    libCamp_ge_MissionObjective_TRaynor03Objective2: 2,
    libCamp_ge_StoryStateID_StoryStateTaurenOutHouseActivated: 1,
    libCamp_ge_StoryTechGroup_StoryTechGroupxxxReactor: 10,
    libNtve_ge_AllianceSetting_Ally: 0,
    libNtve_ge_AllianceSetting_AllyWithSharedVision: 1,
    libNtve_ge_AllianceSetting_AllyWithSharedVisionAndPushable: 3,
    libNtve_ge_AllianceSetting_Enemy: 5,
    libNtve_ge_AllianceSetting_Neutral: 7,
    libNtve_ge_AllianceSetting_NeutralWithSharedVision: 8,
    libNtve_ge_TipType_NewAbility: 0,
    libNtve_ge_TipType_NewStructure: 1,
    libNtve_ge_UnitDamageChangeOption_No: 0,
    libNtve_ge_UnitDamageTakenDealt_Damage_Take: 0,
    libNtve_ge_VolumeChannelMode_Game: 0,
    libNtve_ge_VolumeChannelMode_Speech: 1,
  }

  constructor(
    mapData: CampaignMapPayload,
    scriptMod: GalaxyMissionModule,
    difficulty: CampaignDifficulty = 'normal',
  ) {
    this.missionId = mapData.id
    this.mapData = mapData
    this.scriptMod = scriptMod
    this.difficulty = difficulty
    this.lang = mapData.lang ?? 'zh'
  }

  private rand(): number {
    let x = this.rng | 0
    x ^= x << 13
    x ^= x >>> 17
    x ^= x << 5
    this.rng = x >>> 0
    return (this.rng & 0x7fffffff) / 0x7fffffff
  }

  private resolveString(key: string): string {
    const table = this.lang === 'en' ? this.mapData.stringsEn : this.mapData.stringsZh
    return table[key] ?? this.mapData.stringsZh[key] ?? this.mapData.stringsEn[key] ?? ''
  }

  private sc2ToWorld(sx: number, sy: number): GalaxyPoint {
    return {
      x: sx * SC2_GRID,
      y: (this.mapData.terrain.sc2Height - sy) * SC2_GRID,
    }
  }

  private resolveKind(unitType: string): Kind {
    const mapped = SC2_XML_UNIT_TO_KIND[unitType]
    if (mapped && Object.hasOwn(D, mapped)) return mapped as Kind
    return 'sc2_marine'
  }

  private spawnActor(unitType: string, sc2Player: number, p: Pos, angleRad: number, objectId?: number, scale = 1): Actor {
    const team = sc2PlayerToTeam(sc2Player)
    const kind = this.resolveKind(unitType)
    const clamped: Pos = {
      x: Math.max(24, Math.min(this.world.nav.width - 24, p.x)),
      y: Math.max(24, Math.min(this.world.nav.height - 24, p.y)),
    }
    const actor = this.world.add(kind, team, clamped)
    actor.angle = angleRad
    actor.hullAngle = angleRad
    actor.sc2UnitType = unitType
    actor.scale = scale
    if (objectId !== undefined) {
      actor.sc2ObjectId = objectId
      this.placedByObjectId.set(objectId, actor)
    }
    if (kind === 'sc2_camp_raynor') {
      actor.hero = true
      actor.customName = this.lang === 'zh' ? '吉姆·雷诺' : 'Jim Raynor'
    }
    if (kind === 'sc2_camp_logistics_hq') {
      actor.customName = this.lang === 'zh' ? '帝国后勤总部' : 'Dominion Logistics HQ'
    }
    if (kind === 'sc2_camp_holoboard') {
      actor.customName = this.lang === 'zh' ? '帝国全息宣传牌' : 'Dominion Holoboard'
    }
    if (unitType === 'Food1000') {
      actor.hidden = true
      actor.invulnerable = true
      actor.unselectable = true
      actor.uncommandable = true
    }
    if (unitType.endsWith('Burrowed')) {
      actor.burrowed = true
    }
    if (kind === 'sc2_camp_beacon') {
      actor.invulnerable = true
      actor.unselectable = true
      actor.uncommandable = true
    }
    if (kind === 'sc2_camp_pallet_minerals') {
      actor.invulnerable = true
      actor.customName = this.lang === 'zh' ? '晶矿箱 (+100 晶矿)' : 'Mineral Pallet (+100)'
    }
    if (kind === 'sc2_camp_pallet_gas') {
      actor.invulnerable = true
      actor.customName = this.lang === 'zh' ? '瓦斯箱 (+100 瓦斯)' : 'Gas Pallet (+100)'
    }
    const hc = this.teamHandicap.get(team)
    if (hc !== undefined && hc !== 100 && !D[kind].building) {
      actor.maxHp = Math.max(1, Math.round(actor.maxHp * hc / 100))
      actor.hp = actor.maxHp
    }
    if (team === 0) {
      if (kind === 'sc2_marine' && this.world.upgrades[0].has('combat_shield')) {
        actor.maxHp += 10
        actor.hp += 10
      }
      if (kind === 'sc2_bunker' && this.world.upgrades[0].has('lab_fortified_bunker')) {
        actor.maxHp += 150
        actor.hp += 150
      }
      if (actor.maxEnergy > 0 && this.world.upgrades[0].has('lab_cellular_reactor')) {
        actor.energy = Math.min(actor.maxEnergy, actor.energy + 100)
      }
    }
    this.lastCreatedUnit = actor
    return actor
  }

  private syncEnabledTechToWorld(): void {
    this.world.campaignEnabledTech = [...this.enabledTech]
  }

  private computeTeamSupply(team: number): {used: number, made: number} {
    let used = 0, made = 0
    for (const a of this.world.actors) {
      if (a.team !== team || a.hp <= 0) continue
      if (a.sc2UnitType === 'Food1000') {
        made += 1000
        continue
      }
      const d = D[a.kind]
      if (!d.building || a.build >= 1) made += d.cap
      used += d.pop
      if (d.building && a.factory) {
        for (const job of a.factory.jobs) used += D[job]?.pop ?? 0
        if (a.factory.reactorJob) used += D[a.factory.reactorJob]?.pop ?? 0
      }
    }
    return {used, made: Math.min(200, made)}
  }

  private getWaveDraft(sc2Player: number): AiWaveDraft {
    let d = this.aiWaveDrafts.get(sc2Player)
    if (!d) {
      d = {waypoints: [], units: [], useUnits: []}
      this.aiWaveDrafts.set(sc2Player, d)
    }
    return d
  }

  private launchAiWave(sc2Player: number, draft: AiWaveDraft): void {
    const team = sc2PlayerToTeam(sc2Player)
    const livingBuildings = this.world.actors.filter(
      a => a.team === team && a.hp > 0 && D[a.kind].building && a.sc2UnitType !== 'Food1000' && a.kind !== 'sc2_camp_hut' && a.kind !== 'sc2_camp_beacon',
    )
    const waveUnits: Actor[] = []
    for (const u of draft.useUnits) {
      if (u && u.hp > 0 && !waveUnits.includes(u)) waveUnits.push(u)
    }
    if (draft.units.length > 0 && (livingBuildings.length > 0 || waveUnits.length > 0)) {
      const origin = draft.gatherPoint ?? (livingBuildings[0] ? {x: livingBuildings[0].x, y: livingBuildings[0].y} : {x: this.world.nav.width * 0.5, y: this.world.nav.height * 0.5})
      for (const req of draft.units) {
        const wantKind = this.resolveKind(req.unitType)
        let needed = Math.min(18, Math.max(0, req.count))
        // Prefer pulling idle standing units near gather point before spawning fresh wave reinforcements
        for (const a of this.world.actors) {
          if (needed <= 0) break
          if (a.team !== team || a.hp <= 0 || a.hidden || D[a.kind].building) continue
          if (a.kind !== wantKind) continue
          if (this.unitToWave.has(a.id) || waveUnits.includes(a)) continue
          if (distance(a, origin) <= 460) {
            waveUnits.push(a)
            needed--
          }
        }
        // Spawn remaining wave composition if AI still owns living base structures
        if (needed > 0 && livingBuildings.length > 0) {
          for (let i = 0; i < needed; i++) {
            const ang = (i / Math.max(1, needed)) * Math.PI * 2
            const r = 24 + (i % 3) * 18
            const u = this.spawnActor(req.unitType, sc2Player, {x: origin.x + detCos(ang) * r, y: origin.y + detSin(ang) * r}, 0)
            waveUnits.push(u)
          }
          this.world.invalidateIndex()
        }
      }
    }
    if (waveUnits.length === 0) return

    const waveId = this.nextId++
    const wave: ActiveAiWave = {
      id: waveId,
      sc2Player,
      units: waveUnits,
      waypoints: draft.waypoints.map(p => ({x: p.x, y: p.y})),
      wpIdx: 0,
      targetPoint: draft.targetPoint ? {x: draft.targetPoint.x, y: draft.targetPoint.y} : undefined,
      targetTeam: draft.targetTeam,
      patrol: draft.patrol,
    }
    this.aiActiveWaves.set(waveId, wave)
    for (const u of waveUnits) this.unitToWave.set(u.id, waveId)
    this.orderWaveToCurrentGoal(wave)
  }

  private resolveWaveGoal(wave: ActiveAiWave): Pos | null {
    if (wave.wpIdx < wave.waypoints.length) return wave.waypoints[wave.wpIdx]
    if (wave.targetPoint) return wave.targetPoint
    const tgtTeam = wave.targetTeam ?? 0
    const lead = wave.units.find(u => u && u.hp > 0)
    let best: Actor | null = null
    let bestD = Infinity
    for (const a of this.world.actors) {
      if (a.team !== tgtTeam || a.hp <= 0 || a.hidden || a.invulnerable) continue
      const d = lead ? distance(lead, a) : 0
      const weight = D[a.kind].building ? d * 0.85 : d
      if (weight < bestD) { bestD = weight; best = a }
    }
    return best ? {x: best.x, y: best.y} : null
  }

  private orderWaveToCurrentGoal(wave: ActiveAiWave): void {
    const goal = this.resolveWaveGoal(wave)
    if (!goal) return
    for (const u of wave.units) {
      if (!u || u.hp <= 0 || u.hidden) continue
      u.finish(true)
      if (wave.patrol && wave.wpIdx >= wave.waypoints.length) {
        u.enqueue({action: 'patrol', x: goal.x, y: goal.y, originX: u.x, originY: u.y})
      } else {
        u.enqueue({action: 'advance', x: goal.x, y: goal.y})
      }
    }
  }

  private stepAiWaves(world: World): void {
    const tick = world.tick
    // Launch any non-blocking scheduled AI attack waves
    for (let i = this.aiPendingWaves.length - 1; i >= 0; i--) {
      const pw = this.aiPendingWaves[i]
      if (tick >= pw.launchTick) {
        this.aiPendingWaves.splice(i, 1)
        this.launchAiWave(pw.sc2Player, pw.draft)
      }
    }
    // Advance active AI waves along waypoints (every 10 ticks)
    if (tick % 10 === 0 && this.aiActiveWaves.size > 0) {
      for (const [wid, wave] of this.aiActiveWaves) {
        wave.units = wave.units.filter(u => u && u.hp > 0)
        if (wave.units.length === 0) {
          this.aiActiveWaves.delete(wid)
          continue
        }
        if (wave.wpIdx < wave.waypoints.length) {
          const wp = wave.waypoints[wave.wpIdx]
          const nearCount = wave.units.filter(u => distance(u, wp) < 110).length
          if (nearCount >= Math.max(1, Math.ceil(wave.units.length * 0.5))) {
            wave.wpIdx++
            this.orderWaveToCurrentGoal(wave)
          }
        } else if (tick % 40 === 0) {
          // Re-nudge idle wave members toward target
          const goal = this.resolveWaveGoal(wave)
          if (goal) {
            for (const u of wave.units) {
              if (!u.order && distance(u, goal) > 96) {
                u.enqueue({action: 'advance', x: goal.x, y: goal.y})
              }
            }
          }
        }
      }
    }
    // Gently keep idle AI workers harvesting minerals when AICampaignStart is enabled
    if (tick % 40 === 0 && this.aiCampaignPlayers.size > 0) {
      for (const p of this.aiCampaignPlayers) {
        const team = sc2PlayerToTeam(p)
        for (const a of world.actors) {
          if (a.team !== team || a.hp <= 0 || a.order) continue
          if (a.kind !== 'sc2_scv' && a.kind !== 'sc2_drone') continue
          let nearestOre: Actor | null = null
          let bestD = 420
          for (const m of world.actors) {
            if (m.kind !== 'ore' || m.hp <= 0) continue
            const d = distance(a, m)
            if (d < bestD) { bestD = d; nearestOre = m }
          }
          if (nearestOre) a.enqueue({action: 'harvest', target: nearestOre.id})
        }
      }
    }
  }

  private stepPalletPickups(world: World): void {
    const pallets = world.actors.filter(
      a => a.hp > 0 && !a.hidden && (a.kind === 'sc2_camp_pallet_minerals' || a.kind === 'sc2_camp_pallet_gas'),
    )
    if (pallets.length === 0) return
    const p1Units = world.actors.filter(a => a.team === 0 && a.hp > 0 && !a.hidden && !D[a.kind].building)
    if (p1Units.length === 0) return
    for (const pal of pallets) {
      const picker = p1Units.find(u => distance(u, pal) <= 68)
      if (!picker) continue
      const isMin = pal.kind === 'sc2_camp_pallet_minerals'
      if (isMin) world.money[0] += 100
      else world.gas[0] += 100
      this.emitSfx('UI_ResourcePickup', {x: pal.x, y: pal.y})
      const tagId = this.nextId++
      this.textTags.set(tagId, {
        id: tagId,
        text: isMin ? (this.lang === 'zh' ? '+100 晶矿' : '+100 Minerals') : (this.lang === 'zh' ? '+100 瓦斯' : '+100 Vespene'),
        x: pal.x,
        y: pal.y,
        visible: true,
        color: isMin ? '#38bdf8' : '#4ade80',
        expireTick: world.tick + Math.round(2.6 * HZ),
      })
      pal.invulnerable = false
      pal.noKillCredit = true
      pal.fatalDeathType = 'remove'
      pal.hp = 0
      pal.hidden = true
      world.invalidateIndex()
      this.onActorKilled(pal, 0)
      this.onPlayerPropChanged(0, isMin ? 'minerals' : 'gas')
    }
  }

  private stepLabPerks(world: World): void {
    const upgs = world.upgrades[0]
    if (upgs.size === 0) return
    if (world.tick % 40 === 0 && upgs.has('lab_auto_refinery')) {
      let refs = 0
      for (const a of world.actors) {
        if (a.team === 0 && a.hp > 0 && a.kind === 'sc2_refinery' && a.build >= 1) refs++
      }
      if (refs > 0) world.gas[0] += refs * 4
    }
    if (world.tick % 20 === 0 && upgs.has('lab_biosteel')) {
      for (const a of world.actors) {
        if (a.team !== 0 || a.hp <= 0 || a.hp >= a.maxHp || D[a.kind].building) continue
        const attrs = isSc2Kind(a.kind) ? SC2_TERRAN_STATS[a.kind].attributes : []
        if ((attrs as readonly string[]).includes('Mechanical')) {
          a.hp = Math.min(a.maxHp, a.hp + 2)
        }
      }
    }
  }

  private buildMercViews(): CampaignMercButtonView[] {
    if (this.hideResources) return []
    const purchased = this.mapData.purchasedUpgrades ?? []
    const hasBase = this.world.actors.some(
      a => a.team === 0 && a.hp > 0 && (a.kind === 'sc2_command_center' || a.kind === 'sc2_orbital_command' || a.kind === 'sc2_barracks'),
    )
    if (!hasBase) return []
    const out: CampaignMercButtonView[] = []
    for (const spec of MERC_SPECS) {
      if (!purchased.includes(spec.id)) continue
      const cdUntil = this.mercCooldownUntil.get(spec.id) ?? 0
      const rem = Math.max(0, Math.ceil((cdUntil - this.world.tick) / HZ))
      out.push({
        id: spec.id,
        name: this.lang === 'en' ? spec.nameEn : spec.nameZh,
        cost: spec.costMinerals,
        cooldownSec: rem,
        ready: rem === 0 && this.world.money[0] >= spec.costMinerals,
      })
    }
    return out
  }

  private emitSfx(key: string, pt?: Pos): void {
    if (!key) return
    this.recentSfx.push({
      seq: ++this.sfxSeq,
      key,
      ...(pt ? {x: pt.x, y: pt.y} : {}),
      expireTick: this.world.tick + 12,
    })
    if (this.recentSfx.length > 24) this.recentSfx.shift()
  }

  private syncRevealsToWorld(): void {
    this.world.campaignReveals.length = 0
    for (const r of this.revealers.values()) {
      if (r.enabled) this.world.campaignReveals.push({id: r.id, x: r.x, y: r.y, r: r.r, team: r.team})
    }
  }

  private matchesUnitFilter(u: Actor | null, filter: any): boolean {
    if (!u) return false
    const req1 = Number(filter?.req1 ?? 0)
    const exc1 = Number(filter?.exc1 ?? 0)
    const exc2 = Number(filter?.exc2 ?? 0)
    if (u.hp <= 0) {
      if ((exc2 & (1 << (this.C.c_targetFilterDead - 32))) !== 0) return false
      return false
    }
    // Required filter bits (req1)
    if (req1 !== 0) {
      if ((req1 & (1 << this.C.c_targetFilterPreventDefeat)) !== 0) {
        const isBaseStruct =
          D[u.kind].building &&
          !u.uncommandable &&
          u.sc2UnitType !== 'Food1000' &&
          u.kind !== 'sc2_camp_beacon' &&
          u.kind !== 'sc2_camp_pallet_minerals' &&
          u.kind !== 'sc2_camp_pallet_gas' &&
          u.kind !== 'sc2_camp_hut' &&
          u.kind !== 'sc2_camp_holoboard' &&
          u.kind !== 'sc2_reactor' &&
          u.kind !== 'sc2_tech_lab'
        if (!isBaseStruct) return false
      }
      if ((req1 & (1 << this.C.c_targetFilterStructure)) !== 0 && !D[u.kind].building) return false
      if ((req1 & (1 << this.C.c_targetFilterWorker)) !== 0 && u.kind !== 'sc2_scv' && u.kind !== 'sc2_drone' && u.kind !== 'sc2_probe') return false
      if ((req1 & (1 << this.C.c_targetFilterGround)) !== 0 && u.flying) return false
      if ((req1 & (1 << this.C.c_targetFilterAir)) !== 0 && !u.flying) return false
    }
    // Excluded filter bits (exc1 / exc2)
    if (u.hidden && (exc2 & (1 << (this.C.c_targetFilterHidden - 32))) !== 0) return false
    if (u.invulnerable && (exc2 & (1 << (this.C.c_targetFilterInvulnerable - 32))) !== 0) return false
    if (u.burrowed && (exc2 & (1 << (this.C.c_targetFilterBuried - 32))) !== 0) return false
    if (D[u.kind].building && (exc1 & (1 << this.C.c_targetFilterStructure)) !== 0) return false
    if ((exc1 & (1 << this.C.c_targetFilterPreventDefeat)) !== 0 && (u.uncommandable || u.kind === 'sc2_camp_special_ops_dropship' || u.sc2UnitType === 'Food1000')) {
      return false
    }
    return true
  }

  private defaultCameraTarget(): Pos {
    const hero = this.world.actors.find(a => a.team === 0 && a.hp > 0 && !a.hidden && a.hero)
    if (hero) return {x: hero.x, y: hero.y}
    const p1 = this.world.actors.find(a => a.team === 0 && a.hp > 0 && !a.hidden && !a.uncommandable)
    if (p1) return {x: p1.x, y: p1.y}
    if (this.lastCamera) return {x: this.lastCamera.x, y: this.lastCamera.y}
    return {x: this.world.nav.width / 2, y: this.world.nav.height / 2}
  }

  private issueUnitOrder(u: Actor, order: GalaxyOrder | null, queueMode = 0): void {
    if (!u || u.hp <= 0 || !order) return
    const append = queueMode === 1
    const ab = order.abil.toLowerCase()
    const isTransportUnload =
      ab.includes('unload') ||
      (ab.includes('transport') && (order.cmdIdx === 2 || order.cmdIdx === 3))

    if (isTransportUnload && u.cargoIds.length > 0) {
      const targetPt = order.targetPoint ?? {x: u.x, y: u.y}
      const existing = this.pendingTransports.get(u.id)
      this.pendingTransports.set(u.id, {
        point: {x: targetPt.x, y: targetPt.y},
        cooldown: 0,
        afterMove: existing?.afterMove,
      })
      if (!append) {
        u.finish(true)
        u.enqueue({action: 'move', x: targetPt.x, y: targetPt.y})
      } else if (!u.order) {
        u.enqueue({action: 'move', x: targetPt.x, y: targetPt.y})
      }
      return
    }

    // If a move order is queued AFTER a pending transport unload, defer it until unload finishes!
    if (append && ab === 'move' && order.targetPoint && this.pendingTransports.has(u.id)) {
      this.pendingTransports.get(u.id)!.afterMove = {x: order.targetPoint.x, y: order.targetPoint.y}
      return
    }

    if (!append) {
      this.pendingTransports.delete(u.id)
      u.finish(true)
    }
    if (ab === 'stop') {
      u.finish(true)
      return
    }
    if (ab === 'attack') {
      if (order.targetUnit && order.targetUnit.hp > 0) {
        u.enqueue({action: 'attack', target: order.targetUnit.id})
      } else if (order.targetPoint) {
        u.enqueue({action: 'advance', x: order.targetPoint.x, y: order.targetPoint.y})
      }
      return
    }
    if (ab === 'move') {
      if (order.cmdIdx === 2) {
        u.enqueue({action: 'hold'})
        return
      }
      if (order.targetUnit && order.targetUnit.hp > 0) {
        u.enqueue({action: 'move', x: order.targetUnit.x, y: order.targetUnit.y})
      } else if (order.targetPoint) {
        u.enqueue({action: 'move', x: order.targetPoint.x, y: order.targetPoint.y})
      }
      return
    }
    if (ab === 'patrol' && order.targetPoint) {
      u.enqueue({action: 'patrol', x: order.targetPoint.x, y: order.targetPoint.y, originX: u.x, originY: u.y})
      return
    }
    if (ab === 'fightermode' && u.kind === 'sc2_viking_assault') {
      u.morphKind('sc2_viking_fighter')
      this.world.sc2Data.rebindMorphedActor(u)
      return
    }
    if ((ab === 'assaultmode' || ab === 'vikingassault') && u.kind === 'sc2_viking_fighter') {
      u.morphKind('sc2_viking_assault')
      this.world.sc2Data.rebindMorphedActor(u)
      return
    }
    if (order.targetPoint) {
      u.enqueue({action: 'move', x: order.targetPoint.x, y: order.targetPoint.y})
    }
  }

  private fireCargoEvent(transport: Actor, passenger: Actor, loaded: boolean): void {
    for (const ev of this.events) {
      if (ev.kind !== 'unit_cargo' || !ev.trig.enabled) continue
      if (ev.state !== undefined && ev.state !== loaded) continue
      if (ev.unit && ev.unit.id !== transport.id) continue
      this.spawnThread(ev.trig, true, true, {eventUnit: transport, eventCargo: passenger})
    }
  }

  private spawnThread(
    trig: GalaxyTrigger | null | undefined,
    testConds: boolean,
    runActions: boolean,
    ctx?: {
      eventUnit?: Actor | null
      eventTarget?: Actor | null
      eventCargo?: Actor | null
      eventProgressUnit?: Actor | null
      eventPlayer?: number
    },
  ): GalaxyThread | null {
    if (!trig || !trig.enabled) return null
    const handler = this.handlers[trig.funcName]
    if (!handler) return null
    trig.execCount++
    const th: GalaxyThread = {
      id: this.nextId++,
      trigId: trig.id,
      gen: handler(testConds, runActions),
      waitTicks: 0,
      eventUnit: ctx?.eventUnit ?? null,
      eventTarget: ctx?.eventTarget ?? null,
      eventCargo: ctx?.eventCargo ?? null,
      eventProgressUnit: ctx?.eventProgressUnit ?? null,
      eventPlayer: ctx?.eventPlayer,
      done: false,
    }
    this.threads.push(th)
    this.advanceThread(th)
    return th
  }

  private advanceThread(th: GalaxyThread): void {
    if (th.done) return
    const prev = this.currentThread
    this.currentThread = th
    try {
      let guard = 0
      while (!th.done && guard++ < 64) {
        const res = th.gen.next()
        if (res.done) {
          th.done = true
          this.releaseFromQueue(th.id)
          break
        }
        const sig = res.value as YieldSignal | undefined
        if (!sig || typeof sig !== 'object') {
          th.waitTicks = 1
          break
        }
        if (sig.kind === 'wait') {
          th.waitTicks = Math.max(1, sig.ticks ?? 1)
          break
        }
        if (sig.kind === 'transmission') {
          th.waitTransmissionSeq = sig.seq ?? this.lastTransmissionSeq
          break
        }
        if (sig.kind === 'thread') {
          th.waitThreadId = sig.threadId
          break
        }
        if (sig.kind === 'queue_enter') {
          if (!this.triggerQueue.includes(th.id)) this.triggerQueue.push(th.id)
          if (!this.queuePaused && this.triggerQueue[0] === th.id) {
            continue
          }
          th.waitQueue = true
          break
        }
      }
    } catch {
      th.done = true
      this.releaseFromQueue(th.id)
    } finally {
      this.currentThread = prev
    }
  }

  private releaseFromQueue(threadId: number): void {
    const idx = this.triggerQueue.indexOf(threadId)
    if (idx !== -1) this.triggerQueue.splice(idx, 1)
  }

  private buildHost(): GalaxyRuntimeHost {
    const drv = this

    const fnImpl: Record<string, (...args: any[]) => any> = {
      // --- Library Init (no-op: handled natively by this host) ---
      libNtve_InitLib: () => {},
      libLbty_InitLib: () => {},
      libCamp_InitLib: () => {},

      // --- Triggers & Events ---
      TriggerCreate: (funcName: string): GalaxyTrigger => {
        const t: GalaxyTrigger = {id: drv.nextId++, funcName, enabled: true, execCount: 0}
        drv.triggers.set(t.id, t)
        return t
      },
      TriggerEnable: (t: GalaxyTrigger | null, enable: boolean) => { if (t) t.enabled = Boolean(enable) },
      TriggerIsEnabled: (t: GalaxyTrigger | null) => Boolean(t?.enabled),
      TriggerGetCurrent: () => {
        const id = drv.currentThread?.trigId
        return id ? drv.triggers.get(id) ?? null : null
      },
      TriggerGetExecCount: (t: GalaxyTrigger | null) => t?.execCount ?? 0,
      TriggerStop: (t: GalaxyTrigger | null) => {
        if (!t) return
        for (const th of drv.threads) {
          if (th.trigId === t.id) {
            th.done = true
            drv.releaseFromQueue(th.id)
          }
        }
      },
      TriggerExecute: (t: GalaxyTrigger | null, testConds = true, _wait = false) => {
        if (!t) return false
        drv.spawnThread(t, Boolean(testConds), true)
        return true
      },
      TriggerQueueExit: () => {
        if (drv.currentThread) drv.releaseFromQueue(drv.currentThread.id)
      },
      TriggerQueueClear: (_mode?: number) => {
        drv.triggerQueue.length = 0
      },
      TriggerQueuePause: (pause: boolean) => { drv.queuePaused = Boolean(pause) },
      TriggerQueueIsEmpty: () => drv.triggerQueue.length === 0,
      TriggerSkippableBegin: (_players: any, _count: number, skipTrig: GalaxyTrigger | null) => {
        drv.cinematicSkippable = true
        drv.skipTrigger = skipTrig ?? null
        drv.skippableThreadId = drv.currentThread?.id ?? null
      },
      TriggerSkippableEnd: () => {
        drv.cinematicSkippable = false
        drv.skipTrigger = null
        drv.skippableThreadId = null
      },
      TriggerAddEventMapInit: (trig: GalaxyTrigger) => {
        drv.events.push({trig, kind: 'map_init'})
      },
      TriggerAddEventTimePeriodic: (trig: GalaxyTrigger, sec: number, timeType = 0) => {
        const ticks = Math.max(1, Math.round(sec * HZ / (timeType === 0 ? 1.4 : 1)))
        drv.events.push({trig, kind: 'periodic', periodTicks: ticks, nextTick: drv.world.tick + ticks})
      },
      TriggerAddEventUnitDied: (trig: GalaxyTrigger, unitRef: Actor | null) => {
        drv.events.push({trig, kind: 'unit_died', unit: unitRef})
      },
      TriggerAddEventUnitDamaged: (trig: GalaxyTrigger, unitRef: Actor | null, _dmgType = -1, fatal = 0) => {
        drv.events.push({trig, kind: 'unit_damaged', unit: unitRef, damageFatal: Number(fatal ?? 0)})
      },
      TriggerAddEventUnitAttacked: (trig: GalaxyTrigger, unitRef: Actor | null) => {
        drv.events.push({trig, kind: 'unit_attacked', unit: unitRef})
      },
      TriggerAddEventUnitRegion: (trig: GalaxyTrigger, unitRef: Actor | null, reg: CampaignRegion, state: boolean) => {
        drv.events.push({trig, kind: 'unit_region', unit: unitRef, region: reg, state: Boolean(state), inside: new Set()})
      },
      TriggerAddEventUnitRangePoint: (trig: GalaxyTrigger, unitRef: Actor | null, pt: GalaxyPoint, rangeGrids: number, state: boolean) => {
        drv.events.push({trig, kind: 'unit_range_point', unit: unitRef, point: pt, range: rangeGrids * SC2_GRID, state: Boolean(state), inside: new Set()})
      },
      TriggerAddEventUnitRange: (trig: GalaxyTrigger, unitRef: Actor | null, refUnit: Actor | null, rangeGrids: number, state: boolean) => {
        drv.events.push({trig, kind: 'unit_range_unit', unit: unitRef, refUnit, range: rangeGrids * SC2_GRID, state: Boolean(state), inside: new Set()})
      },
      TriggerAddEventUnitOrder: (trig: GalaxyTrigger, unitRef: Actor | null) => {
        drv.events.push({trig, kind: 'unit_order', unit: unitRef})
      },
      TriggerAddEventUnitCargo: (trig: GalaxyTrigger, unitRef: Actor | null, loaded: boolean) => {
        drv.events.push({trig, kind: 'unit_cargo', unit: unitRef, state: Boolean(loaded)})
      },
      TriggerAddEventTimer: (trig: GalaxyTrigger, timerId: number) => {
        drv.events.push({trig, kind: 'timer', timerId: Number(timerId)})
      },
      TriggerAddEventUnitConstructProgress: (trig: GalaxyTrigger, unitRef: Actor | null, stage = 1) => {
        drv.events.push({trig, kind: 'unit_construct', unit: unitRef, stage: Number(stage)})
      },
      TriggerAddEventUnitTrainProgress: (trig: GalaxyTrigger, unitRef: Actor | null, stage = 1) => {
        drv.events.push({trig, kind: 'unit_train', unit: unitRef, stage: Number(stage)})
      },
      TriggerAddEventPlayerPropChange: (trig: GalaxyTrigger, sc2Player: number, prop: number) => {
        drv.events.push({trig, kind: 'player_prop', player: Number(sc2Player), prop: Number(prop)})
      },
      TriggerAddEventUnitStartedAttack: (trig: GalaxyTrigger, unitRef: Actor | null) => {
        drv.events.push({trig, kind: 'unit_attacked', unit: unitRef})
      },
      TriggerAddEventUnitSelected: (trig: GalaxyTrigger, unitRef: Actor | null) => {
        drv.events.push({trig, kind: 'unit_selected', unit: unitRef})
      },
      TriggerAddEventUnitClick: (trig: GalaxyTrigger, unitRef: Actor | null) => {
        drv.events.push({trig, kind: 'unit_click', unit: unitRef})
      },
      TriggerAddEventUnitAbility: () => {},
      TriggerAddEventButtonPressed: () => {},
      TriggerAddEventPlayerLeft: () => {},
      TriggerGetEvalCount: (t: GalaxyTrigger | null) => t?.execCount ?? 0,
      EventUnit: () => drv.currentThread?.eventUnit ?? null,
      EventUnitTarget: () => drv.currentThread?.eventTarget ?? null,
      EventUnitCargo: () => drv.currentThread?.eventCargo ?? null,
      EventUnitProgressUnit: () => drv.currentThread?.eventProgressUnit ?? drv.currentThread?.eventUnit ?? null,
      EventUnitRegion: () => null,
      EventPlayer: () => drv.currentThread?.eventPlayer ?? 1,

      // --- Points & Regions ---
      Point: (sx: number, sy: number): GalaxyPoint => drv.sc2ToWorld(sx, sy),
      PointFromId: (id: number): GalaxyPoint => {
        const pt = drv.mapData.points[String(id)]
        return pt ? {x: pt.x, y: pt.y, angle: pt.angle} : {x: drv.world.nav.width / 2, y: drv.world.nav.height / 2}
      },
      PointGetX: (pt: GalaxyPoint | null) => pt ? pt.x / SC2_GRID : 0,
      PointGetY: (pt: GalaxyPoint | null) => pt ? drv.mapData.terrain.sc2Height - pt.y / SC2_GRID : 0,
      PointGetFacing: (pt: GalaxyPoint | null) => pt?.angle !== undefined ? -pt.angle * 180 / Math.PI : 90,
      PointWithOffset: (pt: GalaxyPoint | null, dxGrids: number, dyGrids: number): GalaxyPoint => {
        const base = pt ?? {x: 0, y: 0}
        return {x: base.x + dxGrids * SC2_GRID, y: base.y - dyGrids * SC2_GRID}
      },
      PointWithOffsetPolar: (pt: GalaxyPoint | null, distGrids: number, deg: number): GalaxyPoint => {
        const base = pt ?? {x: 0, y: 0}
        const rad = -deg * Math.PI / 180
        return {x: base.x + detCos(rad) * distGrids * SC2_GRID, y: base.y + detSin(rad) * distGrids * SC2_GRID}
      },
      libNtve_gf_PointOffsetTowardsPoint: (src: GalaxyPoint | null, distGrids: number, dst: GalaxyPoint | null): GalaxyPoint => {
        const a = src ?? {x: 0, y: 0}
        const b = dst ?? a
        const dx = b.x - a.x
        const dy = b.y - a.y
        const len = detHypot(dx, dy) || 1
        return {x: a.x + (dx / len) * distGrids * SC2_GRID, y: a.y + (dy / len) * distGrids * SC2_GRID}
      },
      RegionFromId: (id: number): CampaignRegion => {
        return drv.mapData.regions[String(id)] ?? {id, name: '', shapes: []}
      },
      RegionCircle: (pt: GalaxyPoint, radiusGrids: number): CampaignRegion => ({
        id: -1, name: 'circle', shapes: [{type: 'circle', x: pt.x, y: pt.y, r: radiusGrids * SC2_GRID}],
      }),
      RegionEntireMap: (): CampaignRegion => ({
        id: -2, name: 'entire', shapes: [{type: 'rect', minX: 0, minY: 0, maxX: drv.world.nav.width, maxY: drv.world.nav.height}],
      }),
      RegionPlayableMap: (): CampaignRegion => ({
        id: -3, name: 'playable', shapes: [{type: 'rect', minX: 0, minY: 0, maxX: drv.world.nav.width, maxY: drv.world.nav.height}],
      }),
      RegionGetCenter: (reg: CampaignRegion | null) => regionCenter(reg),
      RegionGetBoundsMin: (reg: CampaignRegion | null): GalaxyPoint => {
        if (!reg || !reg.shapes.length) return {x: 0, y: 0}
        let minX = Infinity, minY = Infinity
        for (const sh of reg.shapes) {
          if (sh.type === 'circle') { minX = Math.min(minX, sh.x - sh.r); minY = Math.min(minY, sh.y - sh.r) }
          else { minX = Math.min(minX, sh.minX); minY = Math.min(minY, sh.minY) }
        }
        return {x: Number.isFinite(minX) ? minX : 0, y: Number.isFinite(minY) ? minY : 0}
      },
      RegionGetBoundsMax: (reg: CampaignRegion | null): GalaxyPoint => {
        if (!reg || !reg.shapes.length) return {x: drv.world.nav.width, y: drv.world.nav.height}
        let maxX = -Infinity, maxY = -Infinity
        for (const sh of reg.shapes) {
          if (sh.type === 'circle') { maxX = Math.max(maxX, sh.x + sh.r); maxY = Math.max(maxY, sh.y + sh.r) }
          else { maxX = Math.max(maxX, sh.maxX); maxY = Math.max(maxY, sh.maxY) }
        }
        return {x: Number.isFinite(maxX) ? maxX : drv.world.nav.width, y: Number.isFinite(maxY) ? maxY : drv.world.nav.height}
      },
      RegionContainsPoint: (reg: CampaignRegion | null, pt: GalaxyPoint | null) => Boolean(pt && pointInRegion(reg, pt)),
      RegionRandomPoint: (reg: CampaignRegion | null): GalaxyPoint => {
        if (!reg || !reg.shapes.length) return {x: 0, y: 0}
        const sh = reg.shapes[0]
        if (sh.type === 'circle') {
          const ang = drv.rand() * Math.PI * 2
          const r = Math.sqrt(drv.rand()) * sh.r
          return {x: sh.x + detCos(ang) * r, y: sh.y + detSin(ang) * r}
        }
        return {
          x: sh.minX + drv.rand() * (sh.maxX - sh.minX),
          y: sh.minY + drv.rand() * (sh.maxY - sh.minY),
        }
      },

      // --- Units & UnitGroups ---
      UnitFromId: (id: number) => drv.placedByObjectId.get(id) ?? null,
      UnitRefFromUnit: (u: Actor | null) => u,
      UnitCreate: (count: number, unitType: string, _flags: number, sc2Player: number, pt: GalaxyPoint, facingDeg: number) => {
        const created: Actor[] = []
        const ang = -(facingDeg ?? 270) * Math.PI / 180
        for (let i = 0; i < count; i++) {
          const ox = count > 1 ? ((i % 4) - 1.5) * 26 : 0
          const oy = count > 1 ? (Math.floor(i / 4) - 0.5) * 26 : 0
          created.push(drv.spawnActor(unitType, sc2Player, {x: pt.x + ox, y: pt.y + oy}, ang))
        }
        drv.lastCreatedGroup = created
        return created
      },
      libNtve_gf_CreateUnitsAtPoint2: (count: number, unitType: string, flags: number, sc2Player: number, pt: GalaxyPoint) => {
        return fnImpl.UnitCreate(count, unitType, flags, sc2Player, pt, 90)
      },
      libNtve_gf_CreateUnitsWithDefaultFacing: (count: number, unitType: string, flags: number, sc2Player: number, pt: GalaxyPoint) => {
        return fnImpl.UnitCreate(count, unitType, flags, sc2Player, pt, 270)
      },
      libNtve_gf_UnitCreateFacingPoint: (count: number, unitType: string, flags: number, sc2Player: number, pt: GalaxyPoint, facePt: GalaxyPoint) => {
        const deg = pt && facePt ? -detAtan2(facePt.y - pt.y, facePt.x - pt.x) * 180 / Math.PI : 270
        return fnImpl.UnitCreate(count, unitType, flags, sc2Player, pt, deg)
      },
      libNtve_gf_RescueUnit: (u: Actor | null, sc2Player: number) => {
        if (!u || u.hp <= 0) return
        u.team = sc2PlayerToTeam(sc2Player)
        u.uncommandable = false
        u.unselectable = false
        u.paused = false
        drv.world.invalidateIndex()
        drv.emitSfx('UI_ObjectiveComplete', {x: u.x, y: u.y})
      },
      libNtve_gf_UnitInRegion: (u: Actor | null, reg: CampaignRegion | null) => Boolean(u && u.hp > 0 && reg && pointInRegion(reg, u)),
      libNtve_gf_UnitIsUnderConstruction: (u: Actor | null) => Boolean(u && D[u.kind].building && u.build < 1),
      UnitTypeTestFlag: (_unitType: string, flag: number) => {
        if (flag === drv.C.c_unitFlagMissile) return false
        return false
      },
      UnitClearInfoText: (u: Actor | null) => { if (u) u.customName = undefined },
      UnitSelect: () => {},
      UnitFlashSelection: () => {},
      UnitLastCreated: () => drv.lastCreatedUnit,
      UnitLastCreatedGroup: () => drv.lastCreatedGroup.slice(),
      UnitCargoCreate: (transport: Actor | null, unitType: string, count: number) => {
        if (!transport) return []
        const created: Actor[] = []
        for (let i = 0; i < count; i++) {
          const u = drv.spawnActor(unitType, teamToSc2Player(transport.team), {x: transport.x, y: transport.y}, transport.angle)
          u.garrisonId = transport.id
          u.hidden = true
          transport.cargoIds.push(u.id)
          created.push(u)
        }
        drv.lastCreatedGroup = created
        drv.world.invalidateIndex()
        return created
      },
      UnitCargoLastCreated: () => drv.lastCreatedUnit,
      UnitCargoLastCreatedGroup: () => drv.lastCreatedGroup.slice(),
      UnitCargoGroup: (transport: Actor | null) => {
        if (!transport) return []
        return transport.cargoIds.map(id => drv.world.findAny(id)).filter((a): a is Actor => Boolean(a))
      },
      UnitIsAlive: (u: Actor | null) => Boolean(u && u.hp > 0),
      UnitGetType: (u: Actor | null) => u?.sc2UnitType ?? u?.kind ?? '',
      UnitGetOwner: (u: Actor | null) => u ? teamToSc2Player(u.team) : 0,
      UnitGetPosition: (u: Actor | null): GalaxyPoint => u ? {x: u.x, y: u.y, angle: u.angle} : {x: 0, y: 0},
      UnitSetPosition: (u: Actor | null, pt: GalaxyPoint | null) => {
        if (!u || !pt) return
        u.x = Math.max(24, Math.min(drv.world.nav.width - 24, pt.x))
        u.y = Math.max(24, Math.min(drv.world.nav.height - 24, pt.y))
        u.route.reset()
      },
      UnitSetFacing: (u: Actor | null, deg: number) => {
        if (!u) return
        u.angle = u.hullAngle = -deg * Math.PI / 180
      },
      libNtve_gf_MakeUnitFacePoint: (u: Actor | null, pt: GalaxyPoint | null) => {
        if (!u || !pt) return
        u.angle = u.hullAngle = detAtan2(pt.y - u.y, pt.x - u.x)
      },
      UnitSetOwner: (u: Actor | null, sc2Player: number) => {
        if (!u) return
        u.team = sc2PlayerToTeam(sc2Player)
        drv.world.invalidateIndex()
      },
      UnitKill: (u: Actor | null) => {
        if (!u || u.hp <= 0) return
        u.invulnerable = false
        u.accumulateDamage(u.hp + u.shields + 10, 'explosive', 'blast', true)
      },
      UnitRemove: (u: Actor | null) => {
        if (!u) return
        u.noKillCredit = true
        u.fatalDeathType = 'remove'
        u.hp = 0
        u.hidden = true
      },
      UnitSetScale: (u: Actor | null, xPct: number) => {
        if (u && xPct > 0) u.scale = xPct / 100
      },
      UnitSetState: (u: Actor | null, state: number, val: boolean) => {
        if (!u) return
        if (state === drv.C.c_unitStateHidden) u.hidden = Boolean(val)
        else if (state === drv.C.c_unitStateInvulnerable) u.invulnerable = Boolean(val)
        else if (state === drv.C.c_unitStateTargetable) u.invulnerable = !val
        else if (state === drv.C.c_unitStateSelectable) u.unselectable = !val
        else if (state === drv.C.c_unitStatePaused) u.paused = Boolean(val)
      },
      UnitSetPropertyFixed: (u: Actor | null, prop: number, val: number) => {
        if (!u) return
        if (prop === drv.C.c_unitPropLife) u.hp = Math.min(u.maxHp, val)
        else if (prop === drv.C.c_unitPropLifeMax) { u.maxHp = val; u.hp = Math.min(u.hp, val) }
        else if (prop === drv.C.c_unitPropLifePercent) u.hp = Math.max(1, u.maxHp * val / 100)
      },
      UnitGetPropertyFixed: (u: Actor | null, prop: number) => {
        if (!u) return 0
        if (prop === drv.C.c_unitPropLife) return u.hp
        if (prop === drv.C.c_unitPropLifeMax) return u.maxHp
        if (prop === drv.C.c_unitPropLifePercent) return u.maxHp > 0 ? (u.hp / u.maxHp) * 100 : 0
        if (prop === drv.C.c_unitPropKills) return u.kills
        return 0
      },
      libNtve_gf_UnitGetPropertyKills: (u: Actor | null) => u?.kills ?? 0,
      libNtve_gf_MakeUnitInvulnerable: (u: Actor | null, invul: boolean) => { if (u) u.invulnerable = Boolean(invul) },
      libNtve_gf_MakeUnitUncommandable: (u: Actor | null, v: boolean) => { if (u) u.uncommandable = Boolean(v) },
      libNtve_gf_PauseUnit: (u: Actor | null, pause: boolean) => { if (u) u.paused = Boolean(pause) },
      libNtve_gf_ShowHideUnit: (u: Actor | null, show: boolean) => { if (u) u.hidden = !show },
      UnitPauseAll: (pause: boolean) => {
        drv.allUnitsPaused = Boolean(pause)
        for (const a of drv.world.actors) a.paused = drv.allUnitsPaused
      },
      UnitSetInfoText: (u: Actor | null, name: string) => {
        if (u && name) u.customName = String(name)
      },
      UnitSetTeamColorIndex: () => {},
      UnitBehaviorAdd: (u: Actor | null, behavior: string) => {
        if (!u || !behavior) return
        const b = String(behavior)
        if (b === 'CivilianEnableWeapon') u.molotovEnabled = true
        else if (b === 'Run') u.speedBonus = 1.65
      },
      UnitBehaviorRemove: (u: Actor | null, behavior: string) => {
        if (!u || !behavior) return
        const b = String(behavior)
        if (b === 'CivilianEnableWeapon') u.molotovEnabled = false
        else if (b === 'Run') u.speedBonus = 1
      },
      UnitClearSelection: () => {},
      libNtve_gf_StoreUnitSelection: () => { drv.storedSelection = [] },
      libNtve_gf_RestoreUnitSelection: () => { void drv.storedSelection },
      libNtve_gf_ChangeUnitDamage: () => {},
      libNtve_gf_UnitSetVariation: () => {},
      libNtve_gf_ShareVisionofUnit: () => {},

      // --- UnitGroups ---
      UnitGroup: (unitType: string | null, sc2Player: number, reg: CampaignRegion | null, filter: any, maxCount = 0): Actor[] => {
        const wantTeam = sc2Player === -1 ? null : sc2PlayerToTeam(sc2Player)
        const out: Actor[] = []
        for (const a of drv.world.actors) {
          if (a.hp <= 0 || a.garrisonId !== undefined) continue
          if (wantTeam !== null && a.team !== wantTeam) continue
          if (unitType) {
            if (a.sc2UnitType) {
              if (a.sc2UnitType !== unitType) continue
            } else if (a.kind !== drv.resolveKind(unitType)) {
              continue
            }
          }
          if (filter && !drv.matchesUnitFilter(a, filter)) continue
          if (reg && !pointInRegion(reg, a)) continue
          out.push(a)
          if (maxCount > 0 && out.length >= maxCount) break
        }
        return out
      },
      UnitGroupEmpty: (): Actor[] => [],
      UnitGroupClear: (g: Actor[] | null) => { if (g) g.length = 0 },
      UnitGroupUnit: (g: Actor[] | null, index1Based: number) => {
        if (!g || index1Based < 1 || index1Based > g.length) return null
        return g[index1Based - 1] ?? null
      },
      UnitGroupAlliance: (sc2Player: number, allianceConst: number, reg: CampaignRegion | null, filter: any, maxCount = 0): Actor[] => {
        const t = sc2PlayerToTeam(sc2Player)
        const out: Actor[] = []
        for (const a of drv.world.actors) {
          if (a.hp <= 0 || a.garrisonId !== undefined) continue
          if (allianceConst === drv.C.c_unitAllianceAlly) {
            if (a.team !== t && !drv.world.isAlly(t, a.team)) continue
          } else if (allianceConst === drv.C.c_unitAllianceEnemy) {
            if (!drv.world.isEnemy(t, a.team)) continue
          } else if (allianceConst === drv.C.c_unitAllianceNeutral) {
            if (a.team === t || drv.world.isAlly(t, a.team) || drv.world.isEnemy(t, a.team)) continue
          }
          if (filter && !drv.matchesUnitFilter(a, filter)) continue
          if (reg && !pointInRegion(reg, a)) continue
          out.push(a)
          if (maxCount > 0 && out.length >= maxCount) break
        }
        return out
      },
      libNtve_gf_UnitGroupIsDead: (g: Actor[] | null) => !g || g.every(u => !u || u.hp <= 0),
      OrderTargetingUnitGroup: (cmd: {abil: string, cmdIdx: number}, g: Actor[] | null): GalaxyOrder => {
        const first = g?.find(u => u && u.hp > 0)
        if (first) return {abil: cmd?.abil ?? 'attack', cmdIdx: cmd?.cmdIdx ?? 0, targetUnit: first}
        return {abil: cmd?.abil ?? 'stop', cmdIdx: cmd?.cmdIdx ?? 0}
      },
      UnitGroupAdd: (g: Actor[] | null, u: Actor | null) => {
        if (g && u && !g.includes(u)) g.push(u)
      },
      UnitGroupRemove: (g: Actor[] | null, u: Actor | null) => {
        if (!g || !u) return
        const idx = g.indexOf(u)
        if (idx !== -1) g.splice(idx, 1)
      },
      UnitGroupHasUnit: (g: Actor[] | null, u: Actor | null) => Boolean(g && u && g.includes(u)),
      UnitGroupCount: (g: Actor[] | null, type = 0) => {
        if (!g) return 0
        if (type === 0) return g.filter(u => u && u.hp > 0).length
        return g.length
      },
      UnitGroupFilterPlayer: (g: Actor[] | null, sc2Player: number, maxCount = 0) => {
        if (!g) return []
        const t = sc2PlayerToTeam(sc2Player)
        const res = g.filter(u => u && u.hp > 0 && (sc2Player === -1 || u.team === t))
        return maxCount > 0 ? res.slice(0, maxCount) : res
      },
      UnitGroupFilter: (unitType: string | null, sc2Player: number, g: Actor[] | null, _filter: any, maxCount = 0) => {
        if (!g) return []
        const t = sc2Player === -1 ? null : sc2PlayerToTeam(sc2Player)
        const res = g.filter(u => {
          if (!u || u.hp <= 0) return false
          if (t !== null && u.team !== t) return false
          if (unitType && u.sc2UnitType !== unitType && u.kind !== drv.resolveKind(unitType)) return false
          return true
        })
        return maxCount > 0 ? res.slice(0, maxCount) : res
      },
      UnitGroupRandomUnit: (g: Actor[] | null, type = 0) => {
        if (!g) return null
        const pool = type === 0 ? g.filter(u => u && u.hp > 0) : g
        if (!pool.length) return null
        return pool[Math.floor(drv.rand() * pool.length)]
      },
      libNtve_gf_AddUnitGroupToUnitGroup: (src: Actor[] | null, dst: Actor[] | null) => {
        if (!src || !dst) return
        for (const u of src) if (u && !dst.includes(u)) dst.push(u)
      },
      libNtve_gf_ClosestUnitToPoint: (pt: GalaxyPoint | null, g: Actor[] | null) => {
        if (!pt || !g || !g.length) return null
        let best: Actor | null = null
        let bestD = Infinity
        for (const u of g) {
          if (!u || u.hp <= 0) continue
          const d = distance(pt, u)
          if (d < bestD) { bestD = d; best = u }
        }
        return best
      },
      UnitGroupLoopBegin: (g: Actor[] | null) => {
        drv.loopStack.push({group: g ? g.slice() : [], idx: 0})
      },
      UnitGroupLoopDone: () => {
        const top = drv.loopStack[drv.loopStack.length - 1]
        return !top || top.idx >= top.group.length
      },
      UnitGroupLoopCurrent: () => {
        const top = drv.loopStack[drv.loopStack.length - 1]
        return top && top.idx < top.group.length ? top.group[top.idx] : null
      },
      UnitGroupLoopStep: () => {
        const top = drv.loopStack[drv.loopStack.length - 1]
        if (top) top.idx++
      },
      UnitGroupLoopEnd: () => { drv.loopStack.pop() },
      UnitFilter: (req1 = 0, req2 = 0, exc1 = 0, exc2 = 0) => ({req1, req2, exc1, exc2}),
      UnitFilterMatch: (u: Actor | null, _player?: number, filter?: any) => drv.matchesUnitFilter(u, filter),

      // --- Orders ---
      AbilityCommand: (abil: string, cmdIdx = 0) => ({abil, cmdIdx}),
      Order: (cmd: {abil: string, cmdIdx: number}): GalaxyOrder => ({abil: cmd?.abil ?? 'stop', cmdIdx: cmd?.cmdIdx ?? 0}),
      OrderTargetingPoint: (cmd: {abil: string, cmdIdx: number}, pt: GalaxyPoint): GalaxyOrder => ({
        abil: cmd?.abil ?? 'move', cmdIdx: cmd?.cmdIdx ?? 0, targetPoint: pt,
      }),
      OrderTargetingUnit: (cmd: {abil: string, cmdIdx: number}, u: Actor): GalaxyOrder => ({
        abil: cmd?.abil ?? 'attack', cmdIdx: cmd?.cmdIdx ?? 0, targetUnit: u,
      }),
      UnitIssueOrder: (u: Actor | null, order: GalaxyOrder | null, queueMode = 0) => {
        if (u) drv.issueUnitOrder(u, order, queueMode)
      },
      UnitGroupIssueOrder: (g: Actor[] | null, order: GalaxyOrder | null, queueMode = 0) => {
        if (!g) return
        for (const u of g) drv.issueUnitOrder(u, order, queueMode)
      },

      // --- Players & Diplomacy ---
      PlayerGroupAll: () => [1],
      PlayerGroupActive: () => [1, 2, 3, 4, 5, 6],
      PlayerGroupEmpty: (): number[] => [],
      PlayerGroupSingle: (p: number) => [Number(p)],
      PlayerGroupAdd: (g: number[] | null, p: number) => {
        if (g && !g.includes(Number(p))) g.push(Number(p))
      },
      PlayerGroupLoopBegin: (g: number[] | null) => {
        drv.playerLoopStack.push({group: Array.isArray(g) ? g.slice() : [], idx: 0})
      },
      PlayerGroupLoopDone: () => {
        const top = drv.playerLoopStack[drv.playerLoopStack.length - 1]
        return !top || top.idx >= top.group.length
      },
      PlayerGroupLoopCurrent: () => {
        const top = drv.playerLoopStack[drv.playerLoopStack.length - 1]
        return top && top.idx < top.group.length ? top.group[top.idx] : 0
      },
      PlayerGroupLoopStep: () => {
        const top = drv.playerLoopStack[drv.playerLoopStack.length - 1]
        if (top) top.idx++
      },
      PlayerGroupLoopEnd: () => { drv.playerLoopStack.pop() },
      PlayerDifficulty: () => difficultyIndex(drv.difficulty),
      libNtve_gf_DifficultyValueInt: (casual: number, normal: number, hard: number, brutal: number) => {
        const idx = difficultyIndex(drv.difficulty)
        return idx === 1 ? casual : idx === 2 ? normal : idx === 3 ? hard : brutal
      },
      libNtve_gf_DifficultyValueFixed: (casual: number, normal: number, hard: number, brutal: number) => {
        const idx = difficultyIndex(drv.difficulty)
        return idx === 1 ? casual : idx === 2 ? normal : idx === 3 ? hard : brutal
      },
      libNtve_gf_DifficultyValueUnitType: (casual: string, normal: string, hard: string, brutal: string) => {
        const idx = difficultyIndex(drv.difficulty)
        return idx === 1 ? casual : idx === 2 ? normal : idx === 3 ? hard : brutal
      },
      PlayerGetPropertyInt: (p: number, prop: number) => {
        const t = sc2PlayerToTeam(p)
        if (prop === drv.C.c_playerPropMinerals) return t === 0 || t === 1 ? Math.floor(drv.world.money[t]) : 1000
        if (prop === drv.C.c_playerPropVespene) return t === 0 || t === 1 ? Math.floor(drv.world.gas[t]) : 1000
        if (prop === drv.C.c_playerPropSuppliesMade) return drv.computeTeamSupply(t).made
        if (prop === drv.C.c_playerPropSuppliesUsed) return drv.computeTeamSupply(t).used
        return 0
      },
      PlayerScoreValueEnable: () => {},
      PlayerScoreValueGetAsInt: (_p: number, key: string) => {
        const k = String(key || '').toLowerCase()
        if (k.includes('kill')) return drv.world.kills[0]
        if (k.includes('lost')) return drv.lostCounts[0]
        return 0
      },
      PlayerSetColorIndex: () => {},
      PlayerSetAlliance: (p1: number, aspect: number, p2: number, val: boolean) => {
        const t1 = sc2PlayerToTeam(p1)
        const t2 = sc2PlayerToTeam(p2)
        if (aspect === drv.C.c_allianceIdVision) {
          const stance = drv.world.isEnemy(t1, t2) ? 'enemy' : drv.world.isAlly(t1, t2) ? 'ally' : 'neutral'
          drv.world.setDiplomacy(t1, t2, stance, Boolean(val))
        }
      },
      libNtve_gf_SetAllianceOneWay: (p1: number, p2: number, preset: number) => {
        const t1 = sc2PlayerToTeam(p1)
        const t2 = sc2PlayerToTeam(p2)
        // Exact SC2 nativelib_h.galaxy enum:
        // 0..4 = Ally (1..4 with vision), 5 = Enemy, 6 = EnemyWithSharedVision,
        // 7 = Neutral, 8 = NeutralWithSharedVision, 9 = NeutralWithSharedVisionAndPushable
        const stance = preset <= 4 ? 'ally' : preset <= 6 ? 'enemy' : 'neutral'
        const vision = (preset >= 1 && preset <= 4) || preset === 6 || preset >= 8
        drv.world.setDiplomacy(t1, t2, stance, vision)
      },
      libNtve_gf_SetAlliance: (p1: number, p2: number, preset: number) => {
        fnImpl.libNtve_gf_SetAllianceOneWay(p1, p2, preset)
        fnImpl.libNtve_gf_SetAllianceOneWay(p2, p1, preset)
      },
      PlayerModifyPropertyInt: (p: number, prop: number, op: number, val: number) => {
        const t = sc2PlayerToTeam(p)
        if (prop === drv.C.c_playerPropHandicap) {
          const prev = drv.teamHandicap.get(t) ?? 100
          const next = Math.max(10, Math.min(200, op === 0 ? val : op === 1 ? prev + val : prev - val))
          drv.teamHandicap.set(t, next)
          const ratio = next / prev
          if (Math.abs(ratio - 1) > 0.01) {
            for (const a of drv.world.actors) {
              if (a.team === t && a.hp > 0 && !D[a.kind].building) {
                a.maxHp = Math.max(1, Math.round(a.maxHp * ratio))
                a.hp = Math.max(1, Math.min(a.maxHp, Math.round(a.hp * ratio)))
              }
            }
          }
          return
        }
        if (t !== 0 && t !== 1) return
        if (prop === 0) {
          drv.world.money[t] = op === 0 ? val : op === 1 ? drv.world.money[t] + val : Math.max(0, drv.world.money[t] - val)
        } else if (prop === 1) {
          drv.world.gas[t] = op === 0 ? val : op === 1 ? drv.world.gas[t] + val : Math.max(0, drv.world.gas[t] - val)
        }
      },
      PlayerSetState: () => {},
      TechTreeUpgradeAddLevel: (p: number, upgName: string, delta = 1) => {
        if (!delta || delta <= 0) return
        const t = sc2PlayerToTeam(p)
        if (t !== 0 && t !== 1) return
        const mapped = SC2_UPGRADE_NAME_MAP[String(upgName || '')]
        if (mapped) drv.world.upgrades[t].add(mapped)
      },
      TechTreeUnitAllow: (p: number, unitType: string, allow: boolean) => {
        if (sc2PlayerToTeam(p) !== 0) return
        const k = String(unitType || '')
        const resolved = SC2_XML_UNIT_TO_KIND[k] ?? k
        if (allow) {
          drv.enabledTech.add(resolved)
          drv.enabledTech.add(k)
          drv.blockedTech.delete(resolved)
          drv.blockedTech.delete(k)
        } else {
          drv.blockedTech.add(resolved)
          drv.blockedTech.add(k)
        }
        drv.syncEnabledTechToWorld()
      },
      TechTreeAbilityAllow: (_p: number, abil: {abil?: string, cmdIdx?: number} | null, allow: boolean) => {
        if (!abil?.abil) return
        const key = `${abil.abil}:${abil.cmdIdx ?? 0}`
        if (allow) drv.blockedTech.delete(key)
        else drv.blockedTech.add(key)
      },
      TechTreeUnitCount: (p: number, unitType: string, countType = 0) => {
        const t = sc2PlayerToTeam(p)
        const wantKind = SC2_XML_UNIT_TO_KIND[unitType] ?? drv.resolveKind(unitType)
        let n = 0
        for (const a of drv.world.actors) {
          if (a.team !== t || a.hp <= 0) continue
          const match = a.sc2UnitType === unitType || a.kind === wantKind
          if (match) {
            if (countType === drv.C.c_techCountCompleteOnly && D[a.kind].building && a.build < 1) continue
            n++
          }
          if (countType === drv.C.c_techCountQueuedOrBetter && D[a.kind].building && a.factory) {
            for (const job of a.factory.jobs) if (job === wantKind) n++
            if (a.factory.reactorJob === wantKind) n++
          }
        }
        return n
      },
      libCamp_gf_EnableCampaignTechUnit: (enable: boolean, techId: number, sc2Player = 1) => {
        if (sc2PlayerToTeam(sc2Player) !== 0) return
        // SC2 WoL StoryTechUnit index 6 = Medic; index 10 = BarracksReactor
        const mapped = techId === 6 ? 'sc2_camp_medic' : techId === 10 ? 'sc2_reactor' : `tech_${techId}`
        if (enable) {
          drv.enabledTech.add(mapped)
          drv.blockedTech.delete(mapped)
        } else {
          drv.enabledTech.delete(mapped)
          drv.blockedTech.add(mapped)
        }
        drv.syncEnabledTechToWorld()
      },

      // --- Campaign AI & Attack Waves ---
      AICampaignStart: (sc2Player: number) => {
        drv.aiCampaignPlayers.add(Number(sc2Player))
      },
      AISetDifficulty: () => {},
      AISetUnitScriptControlled: () => {},
      AISetUnitSuicide: () => {},
      AISetGroupSuicide: () => {},
      AIToggleBulliesInRegion: () => {},
      AIAttackWaveSetGatherPoint: (sc2Player: number, pt: GalaxyPoint | null) => {
        if (pt) drv.getWaveDraft(Number(sc2Player)).gatherPoint = {x: pt.x, y: pt.y}
      },
      AIAttackWaveSetTargetPoint: (sc2Player: number, pt: GalaxyPoint | null) => {
        const d = drv.getWaveDraft(Number(sc2Player))
        d.targetPoint = pt ? {x: pt.x, y: pt.y} : undefined
        d.targetTeam = undefined
        d.patrol = false
      },
      AIAttackWaveSetTargetPlayer: (sc2Player: number, players: number[] | null) => {
        const d = drv.getWaveDraft(Number(sc2Player))
        const first = Array.isArray(players) && players.length > 0 ? players[0] : 1
        d.targetTeam = sc2PlayerToTeam(first)
        d.targetPoint = undefined
        d.patrol = false
      },
      AIAttackWaveSetTargetPatrol: (sc2Player: number) => {
        drv.getWaveDraft(Number(sc2Player)).patrol = true
      },
      AIAttackWaveAddWaypoint: (sc2Player: number, pt: GalaxyPoint | null, clear = false) => {
        const d = drv.getWaveDraft(Number(sc2Player))
        if (clear) d.waypoints = []
        if (pt) d.waypoints.push({x: pt.x, y: pt.y})
      },
      AIAttackWaveAddUnits4: (c: number, n: number, h: number, b: number, unitType: string) => {
        const idx = difficultyIndex(drv.difficulty)
        const count = idx === 1 ? c : idx === 2 ? n : idx === 3 ? h : b
        if (count > 0 && unitType) drv.stagedWaveUnits.push({unitType: String(unitType), count: Math.round(count)})
      },
      AIAttackWaveUseGroup: (sc2Player: number, g: Actor[] | null) => {
        if (!g) return
        const d = drv.getWaveDraft(Number(sc2Player))
        for (const u of g) if (u && u.hp > 0 && !d.useUnits.includes(u)) d.useUnits.push(u)
      },
      AIAttackWaveUseUnit: (sc2Player: number, u: Actor | null) => {
        if (!u || u.hp <= 0) return
        const d = drv.getWaveDraft(Number(sc2Player))
        if (!d.useUnits.includes(u)) d.useUnits.push(u)
      },
      AIAttackWaveCancel: (sc2Player: number) => {
        drv.stagedWaveUnits.length = 0
        const d = drv.aiWaveDrafts.get(Number(sc2Player))
        if (d) { d.units = []; d.useUnits = []; d.waypoints = [] }
      },
      AIAttackWaveSend: (sc2Player: number, timeSec = 0) => {
        const p = Number(sc2Player)
        const base = drv.getWaveDraft(p)
        const snap: AiWaveDraft = {
          gatherPoint: base.gatherPoint ? {...base.gatherPoint} : undefined,
          targetPoint: base.targetPoint ? {...base.targetPoint} : undefined,
          targetTeam: base.targetTeam,
          patrol: base.patrol,
          waypoints: base.waypoints.map(pt => ({...pt})),
          units: drv.stagedWaveUnits.splice(0),
          useUnits: base.useUnits.splice(0),
        }
        base.waypoints = []
        const delayTicks = Math.max(0, Math.round(Number(timeSec || 0) * HZ / 1.4))
        if (delayTicks === 0) drv.launchAiWave(p, snap)
        else drv.aiPendingWaves.push({launchTick: drv.world.tick + delayTicks, sc2Player: p, draft: snap})
      },
      AIUnitGetWave: (u: Actor | null) => (u ? drv.unitToWave.get(u.id) ?? 0 : 0),
      AIWaveGetUnits: (waveId: number) => {
        const w = drv.aiActiveWaves.get(Number(waveId))
        return w ? w.units.filter(u => u && u.hp > 0) : []
      },

      // --- Timers & TimerWindows ---
      TimerCreate: () => {
        const id = drv.nextId++
        drv.timers.set(id, {
          id,
          title: drv.lang === 'zh' ? '任务倒计时' : 'Mission Timer',
          remainingTicks: 0,
          initialTicks: 0,
          repeating: false,
          paused: false,
          running: false,
          visible: false,
        })
        return id
      },
      TimerStart: (timerId: number, durSec: number, repeating = false, timeType = 0) => {
        const tm = drv.timers.get(Number(timerId))
        if (!tm) return
        const speed = timeType === drv.C.c_timeReal ? 1 : 1.4
        const ticks = Math.max(1, Math.round(Number(durSec || 0) * HZ / speed))
        tm.initialTicks = ticks
        tm.remainingTicks = ticks
        tm.repeating = Boolean(repeating)
        tm.paused = false
        tm.running = true
      },
      TimerPause: (timerId: number, pause: boolean) => {
        const tm = drv.timers.get(Number(timerId))
        if (tm) tm.paused = Boolean(pause)
      },
      TimerGetRemaining: (timerId: number) => {
        const tm = drv.timers.get(Number(timerId))
        return tm ? tm.remainingTicks / HZ : 0
      },
      TimerWindowCreate: (timerId: number, title: string, visible = true) => {
        const wid = drv.nextId++
        const tm = drv.timers.get(Number(timerId))
        if (tm) {
          if (title) tm.title = String(title)
          tm.visible = Boolean(visible)
          drv.timerWindowToTimer.set(wid, tm.id)
        }
        drv.lastCreatedTimerWindowId = wid
        return wid
      },
      TimerWindowLastCreated: () => drv.lastCreatedTimerWindowId,
      TimerWindowSetTitle: (wid: number, title: string) => {
        const tid = drv.timerWindowToTimer.get(Number(wid))
        const tm = tid ? drv.timers.get(tid) : undefined
        if (tm && title) tm.title = String(title)
      },
      TimerWindowSetColor: () => {},
      TimerWindowSetFormat: () => {},
      TimerWindowDestroy: (wid: number) => {
        const tid = drv.timerWindowToTimer.get(Number(wid))
        const tm = tid ? drv.timers.get(tid) : undefined
        if (tm) tm.visible = false
        drv.timerWindowToTimer.delete(Number(wid))
      },

      // --- 3D World TextTags & BossBar ---
      TextTagCreate: (text: string, _fontSize: number, pt: GalaxyPoint | null, _heightOffset = 1, visible = true) => {
        const id = drv.nextId++
        drv.textTags.set(id, {
          id,
          text: String(text || '').replace(/<[^>]+>/g, '').trim(),
          x: pt?.x ?? drv.world.nav.width * 0.5,
          y: pt?.y ?? drv.world.nav.height * 0.5,
          visible: Boolean(visible),
        })
        drv.lastCreatedTextTagId = id
        return id
      },
      TextTagLastCreated: () => drv.lastCreatedTextTagId,
      TextTagAttachToUnit: (id: number, u: Actor | null) => {
        const t = drv.textTags.get(Number(id))
        if (t && u) { t.unitId = u.id; t.x = u.x; t.y = u.y }
      },
      TextTagShow: (id: number, _players: any, visible: boolean) => {
        const t = drv.textTags.get(Number(id))
        if (t) t.visible = Boolean(visible)
      },
      TextTagDestroy: (id: number) => { drv.textTags.delete(Number(id)) },
      TextTagSetTime: (id: number, timeType: number, sec: number) => {
        const t = drv.textTags.get(Number(id))
        if (t && timeType === drv.C.c_textTagTimeDuration && sec > 0) {
          t.expireTick = drv.world.tick + Math.round(sec * HZ)
        }
      },
      TextTagShowBackground: () => {},
      TextTagSetBackgroundBorderSize: () => {},
      TextTagSetBackgroundImage: () => {},
      TextTagSetVelocity: () => {},
      BossBarCreate: (_id: number, title: string, maxValue = 100) => {
        drv.bossBar = {title: String(title || ''), value: 0, max: Math.max(1, Number(maxValue || 100)), visible: true}
      },
      BossBarSetCurrentValue: (_id: number, v: number) => {
        if (drv.bossBar) drv.bossBar.value = Number(v || 0)
      },
      BossBarSetMaximumValue: (_id: number, v: number) => {
        if (drv.bossBar) drv.bossBar.max = Math.max(1, Number(v || 100))
      },
      BossBarShow: (_id: number, show: boolean) => {
        if (drv.bossBar) drv.bossBar.visible = Boolean(show)
      },

      // --- Vision & Reveal ---
      VisRevealArea: (sc2Player: number, reg: CampaignRegion | null, durationSec = 0) => {
        if (!reg) return
        const c = regionCenter(reg)
        let maxR = 260
        for (const sh of reg.shapes) {
          if (sh.type === 'circle') maxR = Math.max(maxR, sh.r)
          else maxR = Math.max(maxR, detHypot(sh.maxX - sh.minX, sh.maxY - sh.minY) * 0.55)
        }
        const id = drv.nextId++
        const team = sc2PlayerToTeam(sc2Player)
        drv.revealers.set(id, {id, x: c.x, y: c.y, r: maxR, team, enabled: true})
        drv.lastCreatedRevealerId = id
        drv.syncRevealsToWorld()
        if (durationSec > 0) {
          const expireTick = drv.world.tick + Math.max(1, Math.round(durationSec * HZ))
          drv.events.push({
            trig: {id: -id, funcName: '__expire_reveal', enabled: true, execCount: 0},
            kind: 'periodic',
            periodTicks: 999999,
            nextTick: expireTick,
            range: id,
          })
        }
      },
      VisRevealerCreate: (sc2Player: number, reg: CampaignRegion | null) => {
        fnImpl.VisRevealArea(sc2Player, reg, 0)
        return drv.lastCreatedRevealerId
      },
      VisRevealerLastCreated: () => drv.lastCreatedRevealerId,
      VisRevealerEnable: (id: number, enable: boolean) => {
        const r = drv.revealers.get(Number(id))
        if (r) {
          r.enabled = Boolean(enable)
          drv.syncRevealsToWorld()
        }
      },
      VisRevealerDestroy: (id: number) => {
        drv.revealers.delete(id)
        drv.syncRevealsToWorld()
      },
      VisExploreArea: () => {},
      libLbty_gf_AutoRevealRegion: (revealReg: CampaignRegion | null, triggerReg: CampaignRegion | null, sc2Player: number) => {
        if (!revealReg) return
        const trig = triggerReg ?? revealReg
        drv.autoReveals.push({
          revealReg,
          triggerReg: trig,
          team: sc2PlayerToTeam(sc2Player),
          triggered: false,
        })
      },

      // --- Objectives, Pings, Camera, Cinematics, Transmissions ---
      ObjectiveCreate: (name: string, desc: string, state = 0, primary = true) => {
        const id = drv.nextId++
        const st = state === 1 ? 'completed' : state === 2 ? 'failed' : 'active'
        drv.objectives.set(id, {
          id,
          title: String(name || '任务目标'),
          description: desc ? String(desc) : undefined,
          primary: Boolean(primary),
          state: st,
        })
        drv.lastCreatedObjectiveId = id
        return id
      },
      ObjectiveLastCreated: () => drv.lastCreatedObjectiveId,
      ObjectiveSetName: (id: number, name: string) => {
        const o = drv.objectives.get(id)
        if (o) o.title = String(name)
      },
      ObjectiveSetState: (id: number, state: number) => {
        const o = drv.objectives.get(id)
        if (o) o.state = state === 1 ? 'completed' : state === 2 ? 'failed' : 'active'
      },
      ObjectiveGetState: (id: number) => {
        const o = drv.objectives.get(id)
        if (!o) return 0
        return o.state === 'completed' ? 1 : o.state === 'failed' ? 2 : 0
      },
      ObjectiveShow: (id: number, _players: any, show: boolean) => {
        const o = drv.objectives.get(Number(id))
        if (o) o.hidden = !show
      },
      libCamp_gf_RegisterMissionObjective: (id: number) => id,

      PingLastCreated: () => drv.lastCreatedPingId,
      PingSetScale: (id: number, s: number) => {
        const p = drv.pings.get(id)
        if (p) p.scale = s
      },
      PingSetTooltip: (id: number, tip: string) => {
        const p = drv.pings.get(id)
        if (p) p.tooltip = String(tip)
      },
      PingDestroy: (id: number) => { drv.pings.delete(id) },
      libNtve_gf_CreatePingFacingAngle: (_players: any, _model: string, pt: GalaxyPoint, color: string, durationSec: number) => {
        const id = drv.nextId++
        drv.pings.set(id, {id, x: pt.x, y: pt.y, color: typeof color === 'string' ? color : '#fbbf24'})
        drv.lastCreatedPingId = id
        void durationSec
        return id
      },
      MinimapPing: (_players: any, pt: GalaxyPoint, _dur: number, color: string) => {
        const id = drv.nextId++
        drv.pings.set(id, {id, x: pt.x, y: pt.y, color: typeof color === 'string' ? color : '#38bdf8'})
        drv.lastCreatedPingId = id
      },
      UIAlertPoint: (_alert: string, _p: number, _msg: string, _snd: string, pt: GalaxyPoint) => {
        if (pt) fnImpl.MinimapPing(null, pt, 3, '#f59e0b')
      },
      UIAlertUnit: (_alert: string, _p: number, _msg: string, _snd: string, u: Actor | null) => {
        if (u) fnImpl.MinimapPing(null, {x: u.x, y: u.y}, 3, '#f59e0b')
      },

      CameraInfoFromId: (id: number): GalaxyCameraInfo => {
        const c = drv.mapData.cameras[String(id)]
        return c
          ? {x: c.x, y: c.y, distance: c.distance, pitch: c.pitch, yaw: c.yaw}
          : {x: drv.world.nav.width / 2, y: drv.world.nav.height / 2, distance: 34, pitch: 56, yaw: 90}
      },
      CameraInfoDefault: (): GalaxyCameraInfo => {
        const pt = drv.defaultCameraTarget()
        return {x: pt.x, y: pt.y, distance: 34, pitch: 56, yaw: 90}
      },
      CameraInfoGetTarget: (c: GalaxyCameraInfo) => ({x: c?.x ?? 0, y: c?.y ?? 0}),
      CameraInfoGetValue: (c: GalaxyCameraInfo, val: number) => val === 0 ? (c?.distance ?? 34) : (c?.pitch ?? 56),
      CameraGetTarget: () => drv.lastCamera ? {x: drv.lastCamera.x, y: drv.lastCamera.y} : drv.defaultCameraTarget(),
      CameraApplyInfo: (_p: number, cam: GalaxyCameraInfo, durSec = 0, _vel = -1, _decel = 10, includeTarget = true) => {
        if (!cam) return
        const keepTarget = includeTarget === false
        const basePt = keepTarget ? drv.defaultCameraTarget() : {x: cam.x, y: cam.y}
        drv.lastCamera = {
          seq: ++drv.cameraSeq,
          x: keepTarget && drv.lastCamera ? drv.lastCamera.x : basePt.x,
          y: keepTarget && drv.lastCamera ? drv.lastCamera.y : basePt.y,
          durationSec: Math.max(0, durSec),
          zoomFactor: keepTarget ? 1 : (cam.distance > 0 ? Math.max(1, Math.min(1.85, 34 / cam.distance)) : 1),
        }
      },
      CameraPan: (_p: number, pt: GalaxyPoint, durSec = 0) => {
        if (!pt) return
        drv.lastCamera = {seq: ++drv.cameraSeq, x: pt.x, y: pt.y, durationSec: Math.max(0, durSec)}
      },
      CameraSave: () => {
        if (drv.lastCamera) drv.savedCamera = {x: drv.lastCamera.x, y: drv.lastCamera.y, distance: 34, pitch: 56, yaw: 90}
      },
      CameraRestore: (_p: number, durSec = 0) => {
        if (drv.savedCamera) fnImpl.CameraApplyInfo(_p, drv.savedCamera, durSec)
      },
      CameraLockInput: () => {},
      CameraShakeStart: () => {},
      libNtve_gf_SwooshCamera: (_p: number, _d1: number, _d2: number, pt: GalaxyPoint, durSec: number) => {
        fnImpl.CameraPan(_p, pt, durSec)
      },
      libNtve_gf_CinematicMode: (on: boolean) => {
        drv.cinematic = Boolean(on)
        if (!on) {
          drv.cinematicSkippable = false
          drv.skipTrigger = null
        }
      },
      libNtve_gf_GlobalCinematicSetting: () => {},
      CinematicFade: (fadeIn: boolean, durSec = 0, _style = 0, _color?: any, transparency = 0) => {
        const alpha = fadeIn ? 0 : Math.max(0, Math.min(1, 1 - Number(transparency || 0) / 100))
        drv.fadeState = {
          seq: ++drv.fadeSeq,
          alpha,
          durationSec: Math.max(0, Number(durSec || 0)),
        }
      },

      // --- Strings, Colors, Sounds, Transmissions ---
      StringExternal: (key: string) => drv.resolveString(key),
      StringToText: (s: string) => String(s ?? ''),
      IntToText: (n: number) => String(Math.trunc(n)),
      IntToFixed: (n: number) => Number(n || 0),
      AbsF: (n: number) => Math.abs(Number(n || 0)),
      libNtve_gf_RandomAngle: () => drv.rand() * 360,
      libNtve_gf_RandomPercent: () => drv.rand() * 100,
      libNtve_InitVariables: () => {},
      CreepModify: () => {},
      CreepSetSpeed: () => {},
      GameSetLighting: () => {},
      GameSetToDLighting: () => {},
      GameTimeOfDaySetLength: () => {},
      SoundChannelSetVolume: () => {},
      libNtve_gf_SetAllSoundChannelVolumes: () => {},
      libCamp_gf_ChangeAmbience: () => {},
      libCamp_gf_SetStoryState: () => {},
      PortraitSetVisible: () => {},
      libNtve_gf_CinematicPortrait: () => 0,
      UISetButtonHighlighted: () => {},
      ActorFrom: () => null,
      ActorSend: () => {},
      libNtve_gf_CreateModelAtPoint: () => null,
      libNtve_gf_SendActorMessageToGameRegion: () => {},
      libNtve_gf_SetAnimationTimeScale: () => {},
      Color: (r: number, g: number, b: number) => `rgb(${Math.round(r * 2.55)},${Math.round(g * 2.55)},${Math.round(b * 2.55)})`,
      ColorWithAlpha: (r: number, g: number, b: number) => `rgb(${Math.round(r * 2.55)},${Math.round(g * 2.55)},${Math.round(b * 2.55)})`,
      SoundLink: (id: string) => id,
      SoundLengthSync: () => 3.5,
      SoundLastPlayed: () => 0,
      SoundPlay: (soundLink: string) => { drv.emitSfx(String(soundLink || '')) },
      SoundPlayAtPoint: (soundLink: string, _players: any, pt: GalaxyPoint | null) => {
        drv.emitSfx(String(soundLink || ''), pt ? {x: pt.x, y: pt.y} : undefined)
      },
      SoundPlayOnUnit: (soundLink: string, _players: any, u: Actor | null) => {
        drv.emitSfx(String(soundLink || ''), u ? {x: u.x, y: u.y} : undefined)
      },
      SoundStop: () => {},
      SoundtrackPlay: (_players: any, _cat: number, trackName: string) => {
        const tn = String(trackName || '').toLowerCase()
        if (tn.includes('outro') || tn.includes('victory')) drv.soundtrack = 'terran_victory'
        else if (tn.includes('defeat')) drv.soundtrack = 'terran_defeat'
        else drv.soundtrack = 'terran_main'
      },
      SoundtrackDefault: () => { drv.soundtrack = 'terran_main' },
      SoundtrackPause: () => {},
      libLbty_gf_PlayTransmissionCueSound: () => {},
      TransmissionSourceFromModel: (m: string) => m,
      TransmissionLastSent: () => drv.lastTransmissionSeq,
      TransmissionClear: () => { drv.activeTransmission = undefined; drv.transmissionEndTick = drv.world.tick },
      TransmissionClearAll: () => { drv.activeTransmission = undefined; drv.transmissionEndTick = drv.world.tick },

      // --- Drop Pods, Messages, Victory/Defeat ---
      libCamp_gf_CreateDropPod: (_race: number, pt: GalaxyPoint, units: Actor[] | null) => {
        if (!pt) return
        const pos = {x: pt.x, y: pt.y}
        drv.activeDropPods.push({seq: ++drv.dropPodSeq, x: pos.x, y: pos.y, tick: drv.world.tick})
        if (drv.activeDropPods.length > 16) drv.activeDropPods.shift()
        drv.emitSfx('DropPod_Drop', pos)
        const list = units ? units.filter((u): u is Actor => Boolean(u && u.hp > 0)) : []
        for (const u of list) {
          u.x = pos.x
          u.y = pos.y
          u.hidden = true
          u.garrisonId = undefined
        }
        drv.pendingDropPods.push({impactTick: drv.world.tick + 14, pt: pos, units: list})
        drv.world.invalidateIndex()
        fnImpl.MinimapPing(null, pt, 3, '#ef4444')
      },
      libCamp_gf_DisplayCampaignMessage: (_players: any, _type: number, text: string) => {
        if (text) drv.activeBanner = {seq: ++drv.bannerSeq, text: String(text)}
      },
      libCamp_gf_EndCampaignMission: (_p: number, result: number) => {
        const win = result === drv.C.c_gameResultVictory || result === 0
        drv.outcome = win ? 'victory' : 'defeat'
        drv.world.winner = win ? 0 : 1
      },
      libCamp_gf_RunMissionVictorySequence: (victoryTrig?: GalaxyTrigger | null) => {
        if (victoryTrig) {
          drv.triggerQueue.length = 0
          drv.spawnThread(victoryTrig, true, true)
        } else {
          drv.outcome = 'victory'
          drv.world.winner = 0
        }
      },
      libCamp_gf_LoadCampaignData: () => {},
      libCamp_gf_PurchaseStorymodeTech: () => {},
      libCamp_gf_SetTechRestrictionsCallback: () => {},
      libCamp_gf_CreateStorymodeTips: () => {},
      libCamp_gf_CreateTipFromConversationState: () => {},
      libCamp_gf_CreateCampaignTutorial: () => {},
      libCamp_gf_CreateMissionAutosavePoint: (label: string) => {
        const clean = String(label || '').trim() || (drv.lang === 'zh' ? '任务检查点' : 'Checkpoint')
        drv.saveCheckpoint(clean)
      },
      libCamp_gf_RegisterFootageRecording: () => {},
      libCamp_gf_SetAllSoundChannelVolumesCampaign: () => {},
      libCamp_gf_AddUnitTypeToUnitHelpPanel: () => {},

      // --- Deterministic Random ---
      RandomInt: (lo: number, hi: number) => lo + Math.floor(drv.rand() * (hi - lo + 1)),
      RandomFixed: (lo: number, hi: number) => lo + drv.rand() * (hi - lo),

      // --- Cosmetic / HUD / Achievements / Attachments ---
      AITimePause: () => {},
      AchievementAward: (_p: number, id: string) => {
        const key = String(id || '')
        if (!key) return
        const meta = SC2_ACHIEVEMENT_TITLES[key]
        const title = meta ? (drv.lang === 'en' ? meta.en : meta.zh) : key
        drv.awardedAchievements.set(key, {id: key, title})
      },
      MovieStartRecording: () => {},
      MovieStopRecording: () => {},
      GameSetBackground: () => {},
      GameTimeOfDaySet: () => {},
      GameTimeOfDayPause: () => {},
      UISetFrameVisible: (_players: any, frameType: number, visible: boolean) => {
        if (frameType === drv.C.c_syncFrameTypeResourcePanel) drv.hideResources = !visible
        else if (frameType === drv.C.c_syncFrameTypeSupply) drv.hideSupply = !visible
      },
      UISetMode: () => {},
      HelpPanelAddTip: (_players: any, title: string, text: string) => {
        const t = String(title || '').trim()
        const body = String(text || '').trim()
        if (t || body) {
          drv.activeTip = {seq: ++drv.tipSeq, title: t || (drv.lang === 'zh' ? '战术提示' : 'Tactical Tip'), text: body}
        }
      },
      HelpPanelDisplayPage: () => {},
      HelpPanelEnableTechTreeButton: () => {},
      VictoryPanelAddAchievement: () => {},
      VictoryPanelAddCustomStatisticLine: (label: string, value: string) => {
        const l = String(label || '').trim()
        const v = String(value || '').trim()
        if (!l && !v) return
        const idx = drv.victoryStats.findIndex(s => s.label === l)
        if (idx >= 0) drv.victoryStats[idx] = {label: l, value: v}
        else drv.victoryStats.push({label: l, value: v})
      },
      VictoryPanelAddTrackedStatistic: () => {},
      ActorScopeKill: (handle: {id?: number} | null) => {
        if (handle && typeof handle.id === 'number') drv.attachments.delete(handle.id)
      },
      libNtve_gf_AttachActorToUnit: (u: Actor | null, actorName: string) => {
        if (!u) return null
        const id = drv.nextId++
        const low = String(actorName || '').toLowerCase()
        const style: CampaignReticleView['style'] = low.includes('talk')
          ? 'talk'
          : low.includes('large')
            ? 'red_large'
            : low.includes('small')
              ? 'red_small'
              : 'red'
        drv.attachments.set(id, {id, unitId: u.id, style})
        const h = {id, unitId: u.id}
        drv.lastCreatedActorHandle = h
        drv.lastCreatedScopeHandle = h
        return h
      },
      libNtve_gf_AttachModelToUnit: (u: Actor | null, modelName: string) => {
        return fnImpl.libNtve_gf_AttachActorToUnit(u, modelName)
      },
      libNtve_gf_ActorLastCreated: () => drv.lastCreatedActorHandle,
      libNtve_gf_ActorScopeLastCreated: () => drv.lastCreatedScopeHandle,
      libNtve_gf_MainActorofUnit: (u: Actor | null) => (u ? {unit: u} : null),
      libNtve_gf_KillModel: (handle: {id?: number} | null) => {
        if (handle && typeof handle.id === 'number') drv.attachments.delete(handle.id)
      },
      libNtve_gf_ClearAnimation: (actorHandle: {unit?: Actor} | null) => {
        if (actorHandle?.unit) actorHandle.unit.scriptAnim = undefined
      },
      libNtve_gf_PlayAnimation: (actorHandle: {unit?: Actor} | null, _animKey: string, animName: string) => {
        if (actorHandle?.unit && animName) actorHandle.unit.scriptAnim = String(animName)
      },
      libNtve_gf_PlayAnimationOnDoodadsInRegion: () => {},
      libNtve_gf_SendActorMessageToUnit: () => {},
      libNtve_gf_FormatTipTitle: (t: string) => t,
      Kills: () => drv.world.kills[0],
    }

    const genImpl: Record<string, (...args: any[]) => Generator<unknown, any, unknown>> = {
      Wait: function* (sec: number, timeType = 0) {
        const ticks = Math.max(1, Math.round(Number(sec || 0) * HZ / (timeType === 0 ? 1.4 : 1)))
        yield {kind: 'wait', ticks} satisfies YieldSignal
      },
      TriggerQueueEnter: function* () {
        yield {kind: 'queue_enter'} satisfies YieldSignal
      },
      TransmissionWait: function* (seq: number, _offsetSec = 0) {
        if (seq > 0 && drv.world.tick < drv.transmissionEndTick) {
          yield {kind: 'transmission', seq} satisfies YieldSignal
        }
      },
      SoundWait: function* () {
        yield {kind: 'wait', ticks: 10} satisfies YieldSignal
      },
      libCamp_gf_SendTransmissionCampaign: function* (
        _unit: Actor | null,
        soundLink: string,
        _durType: number,
        durOffset = 0,
        wait = true,
      ) {
        const key = String(soundLink || '')
        const {speaker, portraitKey} = inferSpeaker(key, drv.lang)
        const subtitle = drv.resolveString(key) || (drv.lang === 'zh' ? `${speaker} 正在通讯…` : `${speaker} transmitting…`)
        const durationSec = Math.max(2.2, Math.min(7.5, 3.2 + Number(durOffset || 0)))
        const seq = ++drv.lastTransmissionSeq
        drv.activeTransmission = {seq, speaker, text: subtitle, soundKey: key, portraitKey, durationSec}
        drv.transmissionEndTick = drv.world.tick + Math.round(durationSec * HZ)
        if (wait) {
          yield {kind: 'transmission', seq} satisfies YieldSignal
        }
        return seq
      },
      libNtve_gf_SendTransmissionSimple: function* (
        _src: any,
        _target: any,
        soundLink: string,
        _dur: number,
        _durType: number,
        wait = true,
      ) {
        return yield* genImpl.libCamp_gf_SendTransmissionCampaign(null, soundLink, 0, 0, wait)
      },
      libCamp_gf_RunMissionVictorySequence: function* (victoryTrig?: GalaxyTrigger | null) {
        fnImpl.libCamp_gf_RunMissionVictorySequence(victoryTrig)
        yield {kind: 'wait', ticks: 1} satisfies YieldSignal
      },
      libCamp_gf_EndCampaignMission: function* (_p: number, result: number) {
        fnImpl.libCamp_gf_EndCampaignMission(_p, result)
        yield {kind: 'wait', ticks: 1} satisfies YieldSignal
      },
      AIAttackWaveSend: function* (sc2Player: number, timeSec = 0, wait = false) {
        const p = Number(sc2Player)
        const base = drv.getWaveDraft(p)
        const snap: AiWaveDraft = {
          gatherPoint: base.gatherPoint ? {...base.gatherPoint} : undefined,
          targetPoint: base.targetPoint ? {...base.targetPoint} : undefined,
          targetTeam: base.targetTeam,
          patrol: base.patrol,
          waypoints: base.waypoints.map(pt => ({...pt})),
          units: drv.stagedWaveUnits.splice(0),
          useUnits: base.useUnits.splice(0),
        }
        base.waypoints = []
        const delayTicks = Math.max(0, Math.round(Number(timeSec || 0) * HZ / 1.4))
        if (wait) {
          if (delayTicks > 0) yield {kind: 'wait', ticks: delayTicks} satisfies YieldSignal
          drv.launchAiWave(p, snap)
        } else if (delayTicks === 0) {
          drv.launchAiWave(p, snap)
        } else {
          drv.aiPendingWaves.push({launchTick: drv.world.tick + delayTicks, sc2Player: p, draft: snap})
        }
      },
    }

    // Resilient proxy so cold/future SC2 natives never throw at runtime
    const fnProxy = new Proxy(fnImpl, {
      get(target, prop: string) {
        if (prop in target) return target[prop]
        return () => null
      },
    })
    const genProxy = new Proxy(genImpl, {
      get(target, prop: string) {
        if (prop in target) return target[prop]
        return function* (...args: any[]) {
          return fnProxy[prop]?.(...args)
        }
      },
    })

    return {
      C: new Proxy(this.C, {
        get(target, prop: string) {
          return prop in target ? target[prop] : 0
        },
      }),
      fn: fnProxy,
      gen: genProxy,
      eq(a: unknown, b: unknown): boolean {
        if (a === b) return true
        if (a && b && typeof a === 'object' && typeof b === 'object' && 'id' in a && 'id' in b) {
          return (a as {id: number}).id === (b as {id: number}).id
        }
        return false
      },
      registerHandlers(handlers: Record<string, GalaxyTriggerHandler>) {
        drv.handlers = handlers
      },
      *TriggerExecuteWait(trig: unknown, testConds = true, wait = true) {
        const t = trig as GalaxyTrigger | null
        if (!t) return false
        const th = drv.spawnThread(t, Boolean(testConds), true)
        if (wait && th && !th.done) {
          yield {kind: 'thread', threadId: th.id} satisfies YieldSignal
        }
        return true
      },
    }
  }

  init(world: World, engine: Sc2Engine): void {
    this.world = world
    this.engine = engine

    // Default campaign diplomacy: Player 1 (team 0) vs Dominion Player 2 (team 1); Neutral/Colonists friendly-neutral
    world.setDiplomacy(0, 1, 'enemy', false)
    world.setDiplomacy(1, 0, 'enemy', false)
    for (const extra of [2, 3, 4, 5, 6, 7]) {
      world.setDiplomacy(0, extra, extra === 4 ? 'ally' : 'neutral', extra === 4)
      world.setDiplomacy(extra, 0, extra === 4 ? 'ally' : 'neutral', extra === 4)
      world.setDiplomacy(1, extra, 'neutral', false)
      world.setDiplomacy(extra, 1, 'neutral', false)
    }

    // Pre-unlock Medic for TRaynor03 (carried over from TRaynor02 in Wings of Liberty)
    if (this.missionId === 'TRaynor03') {
      this.enabledTech.add('sc2_camp_medic')
      this.syncEnabledTechToWorld()
    }

    // Apply purchased Hyperion Armory/Lab upgrades for Player 1 before spawning units
    if (this.mapData.purchasedUpgrades?.length) {
      for (const upg of this.mapData.purchasedUpgrades) {
        world.upgrades[0].add(upg)
      }
    }

    // Spawn all pre-placed SC2 map objects
    for (const u of this.mapData.units) {
      this.spawnActor(u.unitType, u.player, {x: u.x, y: u.y}, u.angle, u.id, u.scale ?? 1)
    }
    // Auto-link pre-placed Terran Addons (TechLab / Reactor) to their adjacent Barracks / Factory / Starport
    for (const addon of world.actors) {
      if (addon.kind !== 'sc2_tech_lab' && addon.kind !== 'sc2_reactor') continue
      let bestHost: Actor | undefined
      let bestD = 150
      for (const host of world.actors) {
        if (host.team !== addon.team || host.addonId !== undefined) continue
        if (host.kind !== 'sc2_barracks' && host.kind !== 'sc2_factory' && host.kind !== 'sc2_starport') continue
        const d = distance(host, addon)
        if (d < bestD) { bestD = d; bestHost = host }
      }
      if (bestHost) {
        bestHost.addonId = addon.id
        addon.parentId = bestHost.id
      }
    }
    world.invalidateIndex()

    // Mount transpiled Galaxy script and execute InitMap()
    const host = this.buildHost()
    const mounted = this.scriptMod.mount(host)
    mounted.initMap()

    // Fire all MapInit triggers
    for (const ev of this.events) {
      if (ev.kind === 'map_init' && ev.trig.enabled) {
        this.spawnThread(ev.trig, true, true)
      }
    }

    // Fallback only if mission script neither spawned nor loaded any player unit at all
    const hasAnyPlayerUnit = this.world.actors.some(a => a.team === 0 && a.hp > 0)
    if (!hasAnyPlayerUnit) {
      const startPt = this.mapData.points['505'] ?? this.mapData.points['1'] ?? {
        x: this.world.nav.width * 0.28,
        y: this.world.nav.height * 0.84,
      }
      this.spawnActor('Raynor01', 1, startPt, -Math.PI / 2)
      for (let i = 0; i < 5; i++) {
        this.spawnActor('Marine', 1, {x: startPt.x + (i - 2) * 30, y: startPt.y + 38}, -Math.PI / 2)
      }
      this.lastCamera = {seq: ++this.cameraSeq, x: startPt.x, y: startPt.y, durationSec: 0}
      this.world.invalidateIndex()
    }

    // Capture initial checkpoint silently so Load Checkpoint is always available even before first autosave trigger
    if (!this.checkpoint) {
      this.captureCheckpointSnapshot(this.lang === 'zh' ? '任务开局' : 'Mission Start')
    }
  }

  private stepPendingTransports(world: World): void {
    for (const [tid, entry] of this.pendingTransports) {
      const u = world.find(tid)
      if (!u || u.hp <= 0) {
        this.pendingTransports.delete(tid)
        continue
      }
      if (u.cargoIds.length === 0) {
        this.pendingTransports.delete(tid)
        if (entry.afterMove) {
          u.finish(true)
          u.enqueue({action: 'move', x: entry.afterMove.x, y: entry.afterMove.y})
        }
        continue
      }
      if (distance(u, entry.point) > 52) {
        if (!u.order || u.order.action !== 'move') {
          u.enqueue({action: 'move', x: entry.point.x, y: entry.point.y})
        }
        continue
      }
      u.finish(true)
      if (entry.cooldown > 0) {
        entry.cooldown--
        continue
      }
      const cid = u.cargoIds.shift()
      const p = cid !== undefined ? world.findAny(cid) : undefined
      if (p) {
        p.garrisonId = undefined
        p.hidden = false
        p.paused = false
        const idx = u.cargoIds.length
        const ang = (idx / 6) * Math.PI * 2
        const rad = 22 + (idx % 2) * 14
        p.x = Math.max(32, Math.min(world.nav.width - 32, entry.point.x + detCos(ang) * rad))
        p.y = Math.max(32, Math.min(world.nav.height - 32, entry.point.y + detSin(ang) * rad))
        world.invalidateIndex()
        this.fireCargoEvent(u, p, false)
      }
      entry.cooldown = 4
      if (u.cargoIds.length === 0) {
        this.pendingTransports.delete(tid)
        if (entry.afterMove) {
          u.finish(true)
          u.enqueue({action: 'move', x: entry.afterMove.x, y: entry.afterMove.y})
        }
      }
    }
  }

  step(world: World, _engine: Sc2Engine): void {
    const tick = world.tick

    // 0. Step queued dropship/transport unloads & incoming Drop Pods
    if (this.pendingTransports.size > 0) {
      this.stepPendingTransports(world)
    }
    if (this.pendingDropPods.length > 0) {
      for (let i = this.pendingDropPods.length - 1; i >= 0; i--) {
        const dp = this.pendingDropPods[i]
        if (tick < dp.impactTick) continue
        this.pendingDropPods.splice(i, 1)
        this.emitSfx('DropPod_Impact', dp.pt)
        for (let k = 0; k < dp.units.length; k++) {
          const u = dp.units[k]
          if (!u || u.hp <= 0) continue
          const ang = (k / Math.max(1, dp.units.length)) * Math.PI * 2
          u.x = Math.max(24, Math.min(world.nav.width - 24, dp.pt.x + detCos(ang) * 28))
          u.y = Math.max(24, Math.min(world.nav.height - 24, dp.pt.y + detSin(ang) * 28))
          u.hidden = false
          u.paused = false
          u.garrisonId = undefined
        }
        world.invalidateIndex()
      }
    }
    if (this.activeDropPods.length > 0) {
      this.activeDropPods = this.activeDropPods.filter(dp => tick - dp.tick < 80)
    }
    if (this.recentSfx.length > 0) {
      this.recentSfx = this.recentSfx.filter(s => tick < s.expireTick)
    }

    // Clear expired transmission & floating text tags
    if (this.activeTransmission && tick >= this.transmissionEndTick) {
      this.activeTransmission = undefined
    }
    if (this.textTags.size > 0) {
      for (const [tid, tag] of this.textTags) {
        if (tag.expireTick !== undefined && tick >= tag.expireTick) {
          this.textTags.delete(tid)
        }
      }
    }

    // Step Campaign AI Attack Waves, Hyperion Lab Perks, and Resource Pallet pickups
    this.stepAiWaves(world)
    this.stepLabPerks(world)

    // 1. Evaluate periodic & spatial events (throttled to every 4 ticks = 5 Hz for regions/range)
    const checkSpatial = tick % 4 === 0
    if (checkSpatial) {
      this.stepPalletPickups(world)
    }
    if (checkSpatial && this.autoReveals.length > 0) {
      for (const ar of this.autoReveals) {
        if (ar.triggered) continue
        const entered = world.actors.some(
          a => a.hp > 0 && !a.hidden && a.garrisonId === undefined && a.team === ar.team && pointInRegion(ar.triggerReg, a),
        )
        if (entered) {
          ar.triggered = true
          const c = regionCenter(ar.revealReg)
          let maxR = 260
          for (const sh of ar.revealReg.shapes) {
            if (sh.type === 'circle') maxR = Math.max(maxR, sh.r)
            else maxR = Math.max(maxR, detHypot(sh.maxX - sh.minX, sh.maxY - sh.minY) * 0.55)
          }
          const id = this.nextId++
          this.revealers.set(id, {id, x: c.x, y: c.y, r: maxR, team: ar.team, enabled: true})
          this.syncRevealsToWorld()
        }
      }
    }
    for (let i = this.events.length - 1; i >= 0; i--) {
      const ev = this.events[i]
      if (!ev.trig.enabled) continue
      if (ev.kind === 'periodic' && ev.nextTick !== undefined && tick >= ev.nextTick) {
        if (ev.trig.funcName === '__expire_reveal' && ev.range !== undefined) {
          this.revealers.delete(ev.range)
          this.syncRevealsToWorld()
          this.events.splice(i, 1)
          continue
        }
        ev.nextTick = tick + (ev.periodTicks ?? HZ)
        this.spawnThread(ev.trig, true, true)
      } else if (checkSpatial && ev.kind === 'unit_region' && ev.region && ev.inside) {
        const candidates = ev.unit ? [ev.unit] : world.actors
        for (const a of candidates) {
          if (!a || a.hp <= 0 || a.hidden || a.garrisonId !== undefined) continue
          const nowIn = pointInRegion(ev.region, a)
          const wasIn = ev.inside.has(a.id)
          if (nowIn && !wasIn) {
            ev.inside.add(a.id)
            if (ev.state) this.spawnThread(ev.trig, true, true, {eventUnit: a})
          } else if (!nowIn && wasIn) {
            ev.inside.delete(a.id)
            if (!ev.state) this.spawnThread(ev.trig, true, true, {eventUnit: a})
          }
        }
      } else if (checkSpatial && ev.kind === 'unit_range_point' && ev.point && ev.range && ev.inside) {
        const candidates = ev.unit ? [ev.unit] : world.actors
        for (const a of candidates) {
          if (!a || a.hp <= 0 || a.hidden || a.garrisonId !== undefined) continue
          const nowIn = distance(a, ev.point) <= ev.range
          const wasIn = ev.inside.has(a.id)
          if (nowIn && !wasIn) {
            ev.inside.add(a.id)
            if (ev.state) this.spawnThread(ev.trig, true, true, {eventUnit: a})
          } else if (!nowIn && wasIn) {
            ev.inside.delete(a.id)
            if (!ev.state) this.spawnThread(ev.trig, true, true, {eventUnit: a})
          }
        }
      } else if (checkSpatial && ev.kind === 'unit_range_unit' && ev.refUnit && ev.range && ev.inside) {
        if (ev.refUnit.hp <= 0) continue
        const candidates = ev.unit ? [ev.unit] : world.actors
        for (const a of candidates) {
          if (!a || a.hp <= 0 || a.id === ev.refUnit.id || a.hidden) continue
          const nowIn = distance(a, ev.refUnit) <= ev.range
          const wasIn = ev.inside.has(a.id)
          if (nowIn && !wasIn) {
            ev.inside.add(a.id)
            if (ev.state) this.spawnThread(ev.trig, true, true, {eventUnit: a})
          } else if (!nowIn && wasIn) {
            ev.inside.delete(a.id)
            if (!ev.state) this.spawnThread(ev.trig, true, true, {eventUnit: a})
          }
        }
      }
    }

    // 2. Step timers and fire TriggerAddEventTimer on expiration
    for (const tm of this.timers.values()) {
      if (!tm.running || tm.paused) continue
      if (tm.remainingTicks > 0) tm.remainingTicks--
      if (tm.remainingTicks <= 0) {
        if (tm.repeating && tm.initialTicks > 0) {
          tm.remainingTicks = tm.initialTicks
        } else {
          tm.running = false
        }
        for (const ev of this.events) {
          if (ev.kind === 'timer' && ev.trig.enabled && ev.timerId === tm.id) {
            this.spawnThread(ev.trig, true, true)
          }
        }
      }
    }

    // 3. Advance active Galaxy coroutines
    const liveIds = new Set(this.threads.filter(t => !t.done).map(t => t.id))
    for (const th of this.threads.slice()) {
      if (th.done) continue
      if (th.waitQueue) {
        if (!this.queuePaused && this.triggerQueue[0] === th.id) {
          th.waitQueue = false
          this.advanceThread(th)
        }
        continue
      }
      if (th.waitThreadId !== undefined) {
        if (!liveIds.has(th.waitThreadId)) {
          th.waitThreadId = undefined
          this.advanceThread(th)
        }
        continue
      }
      if (th.waitTransmissionSeq !== undefined) {
        if (tick >= this.transmissionEndTick || this.lastTransmissionSeq > th.waitTransmissionSeq) {
          th.waitTransmissionSeq = undefined
          this.advanceThread(th)
        }
        continue
      }
      if (th.waitTicks > 0) {
        th.waitTicks--
        if (th.waitTicks <= 0) this.advanceThread(th)
      }
    }

    // Clean completed threads
    if (this.threads.length > 64) {
      this.threads = this.threads.filter(t => !t.done)
    }
  }

  onActorDamaged(actor: Actor, _amount: number, attacker?: Actor): void {
    const isFatal = actor.hp <= 0
    for (const ev of this.events) {
      if ((ev.kind !== 'unit_damaged' && ev.kind !== 'unit_attacked') || !ev.trig.enabled) continue
      if (ev.unit && ev.unit.id !== actor.id) continue
      if (ev.kind === 'unit_damaged') {
        if (ev.damageFatal === this.C.c_unitDamageFatal && !isFatal) continue
        if (ev.damageFatal === this.C.c_unitDamageNonFatal && isFatal) continue
      }
      this.spawnThread(ev.trig, true, true, {eventUnit: actor, eventTarget: attacker ?? null})
    }
  }

  onActorKilled(actor: Actor, _killerTeam: number): void {
    if (actor.team === 0 || actor.team === 1) this.lostCounts[actor.team]++
    if (actor.kind === 'sc2_camp_logistics_hq') {
      this.emitSfx('TRaynor01RadioTower_Death', {x: actor.x, y: actor.y})
    }
    for (const [aid, att] of this.attachments) {
      if (att.unitId === actor.id) this.attachments.delete(aid)
    }
    for (const ev of this.events) {
      if (ev.kind !== 'unit_died' || !ev.trig.enabled) continue
      if (ev.unit && ev.unit.id !== actor.id) continue
      this.spawnThread(ev.trig, true, true, {eventUnit: actor})
    }
  }

  onActorOrder(actor: Actor, _cmd: Command): void {
    for (const ev of this.events) {
      if (ev.kind !== 'unit_order' || !ev.trig.enabled) continue
      if (ev.unit && ev.unit.id !== actor.id) continue
      this.spawnThread(ev.trig, true, true, {eventUnit: actor})
    }
  }

  onUnitConstructed(actor: Actor): void {
    if (actor.team === 0 && actor.kind === 'sc2_bunker' && this.world.upgrades[0].has('lab_fortified_bunker')) {
      actor.maxHp += 150
      actor.hp = Math.min(actor.maxHp, actor.hp + 150)
    }
    for (const ev of this.events) {
      if (ev.kind !== 'unit_construct' || !ev.trig.enabled) continue
      if (ev.unit && ev.unit.id !== actor.id) continue
      this.spawnThread(ev.trig, true, true, {eventUnit: actor, eventProgressUnit: actor, eventPlayer: teamToSc2Player(actor.team)})
    }
    this.firePlayerPropEvent(actor.team, this.C.c_playerPropSuppliesMade)
  }

  onUnitTrained(unit: Actor, building?: Actor): void {
    if (unit.team === 0 && unit.maxEnergy > 0 && this.world.upgrades[0].has('lab_cellular_reactor')) {
      unit.energy = Math.min(unit.maxEnergy, unit.energy + 100)
    }
    for (const ev of this.events) {
      if (ev.kind !== 'unit_train' || !ev.trig.enabled) continue
      if (ev.unit && building && ev.unit.id !== building.id) continue
      this.spawnThread(ev.trig, true, true, {eventUnit: building ?? unit, eventProgressUnit: unit, eventPlayer: teamToSc2Player(unit.team)})
    }
    this.firePlayerPropEvent(unit.team, this.C.c_playerPropSuppliesUsed)
  }

  private firePlayerPropEvent(team: number, propNum: number): void {
    const sc2P = teamToSc2Player(team)
    for (const ev of this.events) {
      if (ev.kind !== 'player_prop' || !ev.trig.enabled) continue
      if (ev.player !== undefined && ev.player !== -1 && ev.player !== sc2P) continue
      if (ev.prop !== undefined && ev.prop !== propNum) continue
      this.spawnThread(ev.trig, true, true, {eventPlayer: sc2P})
    }
  }

  onPlayerPropChanged(team: number, prop: 'minerals' | 'gas'): void {
    this.firePlayerPropEvent(team, prop === 'minerals' ? this.C.c_playerPropMinerals : this.C.c_playerPropVespene)
  }

  onCallMercenary(mercId: string): boolean {
    const spec = MERC_SPECS.find(m => m.id === mercId)
    if (!spec) return false
    const purchased = this.mapData.purchasedUpgrades ?? []
    if (!purchased.includes(spec.id)) return false
    const cdUntil = this.mercCooldownUntil.get(spec.id) ?? 0
    if (this.world.tick < cdUntil) return false
    if (this.world.money[0] < spec.costMinerals) return false
    const anchor =
      this.world.actors.find(a => a.team === 0 && a.hp > 0 && (a.kind === 'sc2_barracks' || a.kind === 'sc2_command_center' || a.kind === 'sc2_orbital_command')) ??
      this.world.actors.find(a => a.team === 0 && a.hp > 0 && !a.hidden)
    if (!anchor) return false

    this.world.money[0] -= spec.costMinerals
    this.mercCooldownUntil.set(spec.id, this.world.tick + Math.round(spec.cooldownSec * HZ))
    const dropPt: Pos = {
      x: Math.max(48, Math.min(this.world.nav.width - 48, anchor.x + 76)),
      y: Math.max(48, Math.min(this.world.nav.height - 48, anchor.y + 68)),
    }
    const spawned: Actor[] = []
    for (let i = 0; i < spec.count; i++) {
      const u = this.spawnActor(spec.unitType, 1, dropPt, -Math.PI / 2)
      u.hidden = true
      spawned.push(u)
    }
    this.activeDropPods.push({seq: ++this.dropPodSeq, x: dropPt.x, y: dropPt.y, tick: this.world.tick})
    if (this.activeDropPods.length > 16) this.activeDropPods.shift()
    this.pendingDropPods.push({impactTick: this.world.tick + 14, pt: dropPt, units: spawned})
    this.emitSfx('DropPod_Drop', dropPt)
    const tagId = this.nextId++
    this.textTags.set(tagId, {
      id: tagId,
      text: this.lang === 'zh' ? `${spec.nameZh} 空降增援！` : `${spec.nameEn} Drop Pod!`,
      x: dropPt.x,
      y: dropPt.y,
      visible: true,
      color: '#fbbf24',
      expireTick: this.world.tick + Math.round(3.0 * HZ),
    })
    this.world.invalidateIndex()
    return true
  }

  private captureCheckpointSnapshot(label: string): void {
    this.checkpoint = {
      label,
      tick: this.world.tick,
      money: [this.world.money[0], this.world.money[1]],
      gas: [this.world.gas[0], this.world.gas[1]],
      kills: [this.world.kills[0], this.world.kills[1]],
      actors: this.world.actors
        .filter(a => a.hp > 0 && a.garrisonId === undefined)
        .map(a => ({
          kind: a.kind,
          team: a.team,
          x: a.x,
          y: a.y,
          angle: a.angle,
          hullAngle: a.hullAngle,
          hp: a.hp,
          maxHp: a.maxHp,
          shields: a.shields,
          energy: a.energy,
          build: a.build,
          hidden: a.hidden,
          invulnerable: a.invulnerable,
          unselectable: a.unselectable,
          uncommandable: a.uncommandable,
          paused: a.paused,
          hero: a.hero,
          burrowed: a.burrowed,
          scale: a.scale,
          customName: a.customName,
          sc2UnitType: a.sc2UnitType,
          sc2ObjectId: a.sc2ObjectId,
          molotovEnabled: a.molotovEnabled,
          speedBonus: a.speedBonus,
          kills: a.kills,
        })),
      objectives: [...this.objectives.values()].map(o => ({...o})),
      timers: [...this.timers.values()].map(t => ({...t})),
      pings: [...this.pings.values()].map(p => ({...p})),
      revealers: [...this.revealers.values()].map(r => ({...r})),
      enabledTech: [...this.enabledTech],
      blockedTech: [...this.blockedTech],
      mercCooldowns: [...this.mercCooldownUntil.entries()],
    }
  }

  saveCheckpoint(label?: string): boolean {
    const clean = (label && label.trim()) || (this.lang === 'zh' ? '任务检查点' : 'Checkpoint')
    this.captureCheckpointSnapshot(clean)
    this.activeAutosave = {seq: ++this.autosaveSeq, label: clean}
    return true
  }

  loadCheckpoint(): boolean {
    const cp = this.checkpoint
    if (!cp) return false
    // Clear existing actors and rebuild from checkpoint snapshot
    this.world.actors.length = 0
    this.placedByObjectId.clear()
    this.pendingTransports.clear()
    this.pendingDropPods.length = 0
    this.aiActiveWaves.clear()
    this.unitToWave.clear()

    this.world.tick = cp.tick
    this.world.money[0] = cp.money[0]
    this.world.money[1] = cp.money[1]
    this.world.gas[0] = cp.gas[0]
    this.world.gas[1] = cp.gas[1]
    this.world.kills[0] = cp.kills[0]
    this.world.kills[1] = cp.kills[1]
    this.world.winner = null
    this.outcome = undefined

    for (const s of cp.actors) {
      const a = this.world.add(s.kind, s.team, {x: s.x, y: s.y})
      a.angle = s.angle
      a.hullAngle = s.hullAngle
      a.hp = s.hp
      a.maxHp = s.maxHp
      a.shields = s.shields
      a.energy = s.energy
      a.build = s.build
      a.hidden = s.hidden
      a.invulnerable = s.invulnerable
      a.unselectable = s.unselectable
      a.uncommandable = s.uncommandable
      a.paused = s.paused
      a.hero = s.hero
      a.burrowed = s.burrowed
      a.scale = s.scale
      a.customName = s.customName
      a.sc2UnitType = s.sc2UnitType
      a.sc2ObjectId = s.sc2ObjectId
      a.molotovEnabled = s.molotovEnabled
      a.speedBonus = s.speedBonus
      a.kills = s.kills
      if (s.sc2ObjectId !== undefined) this.placedByObjectId.set(s.sc2ObjectId, a)
    }
    this.world.invalidateIndex()

    this.objectives.clear()
    for (const o of cp.objectives) this.objectives.set(o.id, {...o})
    this.timers.clear()
    for (const t of cp.timers) this.timers.set(t.id, {...t})
    this.pings.clear()
    for (const p of cp.pings) this.pings.set(p.id, {...p})
    this.revealers.clear()
    for (const r of cp.revealers) this.revealers.set(r.id, {...r})
    this.syncRevealsToWorld()

    this.enabledTech = new Set(cp.enabledTech)
    this.blockedTech = new Set(cp.blockedTech)
    this.syncEnabledTechToWorld()
    this.mercCooldownUntil = new Map(cp.mercCooldowns)
    this.activeBanner = {
      seq: ++this.bannerSeq,
      text: this.lang === 'zh' ? `已读取检查点：${cp.label}` : `Loaded checkpoint: ${cp.label}`,
    }
    return true
  }

  onSkipCinematic(): void {
    if (!this.cinematic && !this.skippableThreadId && !this.skipTrigger) return
    this.cinematicSkippable = false
    this.activeTransmission = undefined
    this.transmissionEndTick = this.world.tick
    this.pendingTransports.clear()

    const skip = this.skipTrigger
    this.skipTrigger = null
    const sid = this.skippableThreadId
    this.skippableThreadId = null

    let wokeParent = false
    if (sid !== null) {
      for (const th of this.threads) {
        if (th.id === sid && !th.done) {
          th.done = true
          this.releaseFromQueue(th.id)
        }
      }
      // Immediately resume parent TriggerExecuteWait (e.g. gt_IntroQ -> gt_IntroCinematicEnd -> gt_IntroCleanupEscape)
      for (const th of this.threads.slice()) {
        if (!th.done && th.waitThreadId === sid) {
          th.waitThreadId = undefined
          wokeParent = true
          this.advanceThread(th)
        }
      }
    }

    if (skip) {
      this.spawnThread(skip, true, true)
    } else if (!wokeParent) {
      this.cinematic = false
      if (this.allUnitsPaused) {
        this.allUnitsPaused = false
        for (const a of this.world.actors) a.paused = false
      }
    }
    // Always ensure the screen is unfaded after skipping a cutscene
    if (this.fadeState && this.fadeState.alpha > 0.01) {
      this.fadeState = {seq: ++this.fadeSeq, alpha: 0, durationSec: 0.35}
    }
  }

  snapshot(): CampaignFrame {
    const timers: CampaignTimerView[] = []
    for (const tm of this.timers.values()) {
      if (tm.visible && tm.running) {
        timers.push({id: tm.id, title: tm.title, remainingSec: Math.ceil(tm.remainingTicks / HZ)})
      }
    }
    const reticles: CampaignReticleView[] = []
    for (const [aid, att] of this.attachments) {
      const u = this.world.find(att.unitId)
      if (!u || u.hp <= 0 || u.hidden) {
        if (!u || u.hp <= 0) this.attachments.delete(aid)
        continue
      }
      reticles.push({...att})
    }
    const textTags: CampaignTextTagView[] = []
    for (const [tid, tag] of this.textTags) {
      if (!tag.visible || !tag.text) continue
      let x = tag.x, y = tag.y
      if (tag.unitId !== undefined) {
        const u = this.world.find(tag.unitId)
        if (!u || u.hp <= 0) {
          this.textTags.delete(tid)
          continue
        }
        if (u.hidden) continue
        x = u.x
        y = u.y
      }
      textTags.push({
        id: tag.id,
        text: tag.text,
        x,
        y,
        ...(tag.unitId !== undefined ? {unitId: tag.unitId} : {}),
        ...(tag.color ? {color: tag.color} : {}),
      })
    }
    const activeReveals = [...this.revealers.values()].filter(r => r.enabled).map(({id, x, y, r, team}) => ({id, x, y, r, team}))
    const mercs = this.buildMercViews()
    return {
      missionId: this.missionId,
      title: this.lang === 'en' ? this.mapData.titleEn : this.mapData.titleZh,
      difficulty: this.difficulty,
      objectives: [...this.objectives.values()].filter(o => !o.hidden).map(({id, title, description, primary, state}) => ({
        id, title, ...(description ? {description} : {}), primary, state,
      })),
      ...(this.activeTransmission ? {transmission: {...this.activeTransmission}} : {}),
      pings: [...this.pings.values()].map(p => ({...p})),
      timers,
      cinematic: this.cinematic,
      cinematicSkippable: this.cinematicSkippable,
      ...(this.lastCamera ? {camera: {...this.lastCamera}} : {}),
      ...(activeReveals.length ? {reveals: activeReveals} : {}),
      ...(this.activeBanner ? {banner: {...this.activeBanner}} : {}),
      ...(this.outcome ? {outcome: this.outcome} : {}),
      ...(this.fadeState ? {fade: {...this.fadeState}} : {}),
      ...(this.hideResources ? {hideResources: true} : {}),
      ...(this.hideSupply ? {hideSupply: true} : {}),
      ...(reticles.length ? {reticles} : {}),
      ...(this.activeDropPods.length ? {dropPods: this.activeDropPods.map(d => ({...d}))} : {}),
      ...(this.recentSfx.length ? {sfx: this.recentSfx.map(({seq, key, x, y}) => ({seq, key, ...(x !== undefined ? {x, y} : {})}))} : {}),
      ...(this.soundtrack ? {soundtrack: this.soundtrack} : {}),
      ...(this.victoryStats.length ? {victoryStats: this.victoryStats.map(s => ({...s}))} : {}),
      ...(this.awardedAchievements.size ? {achievements: [...this.awardedAchievements.values()]} : {}),
      ...(this.activeTip ? {tip: {...this.activeTip}} : {}),
      ...(this.activeAutosave ? {autosave: {...this.activeAutosave}} : {}),
      ...(textTags.length ? {textTags} : {}),
      ...(this.bossBar?.visible ? {bossBar: {title: this.bossBar.title, value: this.bossBar.value, max: this.bossBar.max}} : {}),
      ...(mercs.length ? {mercs} : {}),
      ...(this.enabledTech.size ? {enabledTech: [...this.enabledTech]} : {}),
      ...(this.blockedTech.size ? {blockedTech: [...this.blockedTech]} : {}),
      ...(this.checkpoint ? {hasCheckpoint: true} : {}),
    }
  }
}
