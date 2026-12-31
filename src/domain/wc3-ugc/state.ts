import {DET_PI, detCos, detHypot, detSin} from '../../units/det-math.ts'
import {WC3_ABILITIES, WC3_ITEMS, WC3_UNIT_SPECS, isWc3Kind, type Wc3Kind} from '../../units/wc3-catalog.ts'
import {WC3_BASE_TREES, resolveWc3RawcodeFromModelPath} from './catalog-ref.ts'
import type {HeroAction, HeroView} from '../../units/sc-hero-catalog.ts'
import type {Actor} from '../actor.ts'
import {
  D,
  HZ,
  NEUTRAL_TEAM,
  type CampaignCameraDirective,
  type CampaignFadeView,
  type CampaignObjectiveView,
  type CampaignPingView,
  type CampaignSfxEvent,
  type CampaignTextTagView,
  type CampaignTimerView,
  type Pos,
  type Wc3UgcAbilityLevelSpec,
  type Wc3UgcAbilitySpec,
  type Wc3UgcBoardView,
  type Wc3UgcDialogView,
  type Wc3UgcPayload,
} from '../shared.ts'
import type {World} from '../world.ts'
import {JASS_EVENT, WC3_PLAYER_NEUTRAL_AGGRESSIVE, WC3_PLAYER_NEUTRAL_PASSIVE} from './constants.ts'
import {fourccToInt, intToFourcc, makeJassHandle, type JassHandle, type JassValue} from './jass-ast.ts'
import type {JassEventContext, JassVm} from './jass-vm.ts'

const WORLD_SCALE = 3 / 8

/** Default bijective 16-slot mapping: WC3 Player(0..15) <-> Faultline Team(0..15). */
const BASE_WC3_TO_TEAM = [0, 3, 4, 5, 6, 7, 8, 10, 11, 1, 12, 13, 9, 14, 15, 2] as const
const BASE_TEAM_TO_WC3 = [0, 9, 15, 1, 2, 3, 4, 5, 6, 12, 7, 8, 10, 11, 13, 14] as const

export function wc3PlayerToTeam(wcPlayer: number): number {
  const norm = wcPlayer >= 24 && wcPlayer <= 27 ? wcPlayer - 12 : wcPlayer
  if (norm < 0 || norm >= BASE_WC3_TO_TEAM.length) return 2
  return BASE_WC3_TO_TEAM[norm]
}

export function teamToWc3Player(team: number): number {
  if (team < 0 || team >= BASE_TEAM_TO_WC3.length) return WC3_PLAYER_NEUTRAL_PASSIVE
  return BASE_TEAM_TO_WC3[team]
}

export type UgcRect = {
  readonly id: number
  minX: number
  minY: number
  maxX: number
  maxY: number
}

export type UgcRegion = {
  readonly id: number
  readonly rects: UgcRect[]
  readonly insideActors: Set<number>
}

export type UgcTimer = {
  readonly id: number
  dueTick: number
  periodTicks: number
  periodic: boolean
  running: boolean
  callbackFn?: string
}

export type UgcTimerDialog = {
  readonly id: number
  readonly timerId: number
  title: string
  displayed: boolean
}

export type UgcDialog = {
  readonly id: number
  title: string
  readonly buttons: {id: number, label: string, hotkey?: number}[]
  visibleTo: Set<number>
}

export type UgcMultiboard = {
  readonly id: number
  title: string
  rows: number
  cols: number
  displayed: boolean
  minimized: boolean
  cells: Map<string, {text: string, color?: string, icon?: string}>
}

export type UgcLeaderboardItem = {
  readonly wcPlayer: number
  label: string
  value: number
  color?: string
  valueColor?: string
  showLabel: boolean
  showValue: boolean
}

export type UgcLeaderboard = {
  readonly id: number
  title: string
  displayed: boolean
  readonly items: UgcLeaderboardItem[]
}

export type UgcQuest = {
  readonly id: number
  title: string
  description: string
  required: boolean
  completed: boolean
  failed: boolean
  discovered?: boolean
}

export type UgcTextTag = {
  readonly id: number
  text: string
  x: number
  y: number
  vx: number
  vy: number
  color: string
  permanent: boolean
  expireTick: number
  visible: boolean
}

export type UgcItemInstance = {
  readonly id: number
  readonly rawcode: string
  name: string
  charges: number
  life: number
  x: number
  y: number
  holderActorId?: number
  ownerWcPlayer?: number
  hidden?: boolean
  removed?: boolean
  dropCooldownUntil?: number
}

export type UgcTempBuff = {
  readonly id: string
  untilTick: number
  atkBonus?: number
  atkMul?: number
  armorBonus?: number
  speedMul?: number
  hpBonus?: number
}

export type UgcActiveBuff = {
  readonly code: string
  untilTick: number
  negative: boolean
}

export type UgcActiveMorph = {
  readonly abilityCode: string
  readonly originalRawcode: string
  readonly originalKind: Wc3Kind
  readonly originalModel?: string
  readonly originalIcon?: string
  readonly originalFlying: boolean
  readonly originalScale: number
  readonly altRawcode: string
  readonly hpBonus: number
  readonly atkBonus: number
  readonly armorBonus: number
  readonly speedMul: number
  readonly untilTick: number
}

export type UgcFogModifier = {
  readonly id: number
  wcPlayer: number
  fogState: number
  x: number
  y: number
  r: number
  enabled: boolean
}

export type UgcDestructableInstance = {
  readonly id: number
  readonly rawcode: string
  wx: number
  wy: number
  x: number
  y: number
  life: number
  maxLife: number
  isTree: boolean
  walkable: boolean
  invulnerable: boolean
  hidden: boolean
  dead: boolean
  actorId?: number
  elevatorHeight?: number
  elevatorWalls?: Record<number, boolean>
}

export type UgcSpecialEffect = {
  readonly id: number
  readonly modelPath: string
  readonly vfxId: string
  x: number
  y: number
  targetActorId?: number
  destroyed?: boolean
}

export type UgcLightning = {
  readonly id: number
  readonly code: string
  x1: number
  y1: number
  z1: number
  x2: number
  y2: number
  z2: number
  r: number
  g: number
  b: number
  a: number
  destroyed?: boolean
}

export type UgcStoredUnitSnapshot = {
  readonly rawcode: string
  readonly level: number
  readonly xp: number
  readonly str: number
  readonly agi: number
  readonly int: number
  readonly hpPct: number
  readonly mpPct: number
  readonly abilities: readonly [string, number][]
  readonly items: readonly string[]
}

export type UgcGameCache = {
  readonly name: string
  readonly ints: Map<string, number>
  readonly reals: Map<string, number>
  readonly bools: Map<string, boolean>
  readonly strings: Map<string, string>
  readonly units: Map<string, UgcStoredUnitSnapshot>
}

export type UgcUnitExtra = {
  readonly actorId: number
  rawcode: string
  level: number
  xp: number
  skillPoints: number
  str: number
  agi: number
  int: number
  bonusStr: number
  bonusAgi: number
  bonusInt: number
  bonusHpApplied: number
  bonusManaApplied: number
  tomeAtkBonus: number
  tomeHpBonus: number
  hpRegenBonus: number
  userData: number
  pointValue: number
  lastOrbProcTick: number
  readonly tempBuffs: UgcTempBuff[]
  readonly activeBuffs: Map<string, UgcActiveBuff>
  readonly abilities: Map<string, number>
  readonly heroSkills: string[]
  readonly items: (number | null)[]
  readonly sellItems: string[]
  readonly sellUnits: string[]
  readonly addedUnitTypes: Set<number>
  activeMorph?: UgcActiveMorph
  manaShield?: {readonly abilityCode: string, readonly dmgPerMana: number, readonly absorbRatio: number}
  magicImmuneUntilTick: number
  groundedUntilTick?: number
  groundedWasFlying?: boolean
  cycloneUntilTick?: number
  cyclonePrevInvuln?: boolean
}

export type UgcCorpseEntry = {
  readonly id: number
  readonly x: number
  readonly y: number
  readonly rawcode: string
  readonly maxHp: number
  readonly expireTick: number
  readonly dummyActorId?: number
}

export type UgcProductionTask = {
  readonly kind: 'construct' | 'upgrade' | 'train' | 'research'
  readonly actorId: number
  readonly code: string
  readonly label: string
  readonly team: number
  readonly wcPlayer: number
  readonly goldSpent: number
  readonly woodSpent: number
  progressTicks: number
  readonly totalTicks: number
}

export type UgcTriggerBinding =
  | {kind: 'player_unit', eventId: number, wcPlayer: number}
  | {kind: 'unit', eventId: number, actorId: number}
  | {kind: 'timer_periodic', dueTick: number, periodTicks: number}
  | {kind: 'timer_single', dueTick: number, fired?: boolean}
  | {kind: 'timer_expire', timerId: number}
  | {kind: 'enter_region', regionId: number}
  | {kind: 'leave_region', regionId: number}
  | {kind: 'unit_in_range', centerActorId: number, radiusWorld: number, insideActors: Set<number>}
  | {kind: 'chat', wcPlayer: number, match: string, exact: boolean}
  | {kind: 'dialog', dialogId: number}
  | {kind: 'dialog_button', buttonId: number}
  | {kind: 'player_event', eventId: number, wcPlayer: number}
  | {kind: 'destructable_death', destructableId: number}
  | {kind: 'unit_state', actorId: number, stateId: number, op: number, limit: number, wasTrue: boolean}
  | {kind: 'player_state', wcPlayer: number, stateId: number, op: number, limit: number, wasTrue: boolean}
  | {kind: 'time_of_day', op: number, limit: number, wasTrue: boolean}
  | {kind: 'var_limit', varName: string, op: number, limit: number, wasTrue: boolean}
  | {kind: 'game_event', eventId: number}

export type UgcTrigger = {
  readonly id: number
  enabled: boolean
  destroyed: boolean
  evalCount: number
  execCount: number
  readonly conditions: string[]
  readonly actions: string[]
  readonly bindings: UgcTriggerBinding[]
}

export class Wc3UgcRuntimeState {
  world!: World
  readonly vm: JassVm
  onSpawnField?: (field: {
    casterId: number
    unitId?: number
    x: number
    y: number
    radius: number
    dps: number
    pctMaxHpPerSec?: number
    lifesteal?: number
    untilTick: number
  }) => void
  /** Primary WC3 player index bound to local human Team 0 (0 in 守卫剑阁, 1 in 真三国无双 / DotA). */
  readonly humanWcPlayer: number
  private readonly wc3ToTeamArr: readonly number[]
  private readonly teamToWc3Arr: readonly number[]
  private nextHandle = 1000
  private rngState = 0x5eed1234
  private eventDepth = 0

  readonly locations = new Map<number, {x: number, y: number}>()
  readonly rects = new Map<number, UgcRect>()
  readonly regions = new Map<number, UgcRegion>()
  readonly groups = new Map<number, Set<number>>()
  readonly forces = new Map<number, Set<number>>()
  readonly timers = new Map<number, UgcTimer>()
  readonly timerDialogs = new Map<number, UgcTimerDialog>()
  readonly dialogs = new Map<number, UgcDialog>()
  readonly buttonToDialog = new Map<number, number>()
  readonly multiboards = new Map<number, UgcMultiboard>()
  readonly multiboardItems = new Map<number, {boardId: number, row: number, col: number}>()
  readonly leaderboards = new Map<number, UgcLeaderboard>()
  readonly playerLeaderboards = new Map<number, number>()
  readonly waygates = new Map<number, {wx: number, wy: number, active: boolean}>()
  readonly waygateCooldowns = new Map<number, number>()
  readonly itemUserData = new Map<number, number>()
  readonly itemInvulnerable = new Set<number>()
  readonly mineGoldAmounts = new Map<number, number>()
  readonly blightRects: {minX: number, minY: number, maxX: number, maxY: number}[] = []
  readonly terrainPointCols: number
  readonly terrainPointRows: number
  readonly terrainPalette: string[]
  readonly terrainTiles: Uint8Array
  /** `"cellX:cellY:pathType"` -> `true` when pathable (`IsTerrainPathable` = `false`), `false` when blocked (`IsTerrainPathable` = `true`). */
  readonly terrainPathOverrides = new Map<string, boolean>()
  cinematicMode = false
  timeOfDay = 8
  timeOfDayScale = 1
  timeOfDayActive = true
  readonly activeTasks = new Map<number, UgcProductionTask>()
  readonly transportOf = new Map<number, number>()
  readonly cargoOf = new Map<number, Set<number>>()
  readonly quests = new Map<number, UgcQuest>()
  readonly questItems = new Map<number, {questId?: number, description: string, completed: boolean}>()
  readonly textTags = new Map<number, UgcTextTag>()
  readonly triggers = new Map<number, UgcTrigger>()
  readonly boolExprs = new Map<number, string>()
  readonly hashtables = new Map<number, Map<string, JassValue>>()
  readonly gameCaches = new Map<number, UgcGameCache>()
  readonly gameCacheByName = new Map<string, number>()
  readonly unitPools = new Map<number, {code: string, weight: number}[]>()
  readonly itemPools = new Map<number, {code: string, weight: number}[]>()
  readonly sounds = new Map<number, {path: string, durationMs: number, volume: number, pitch: number, playing: boolean}>()
  readonly recentSfx: (CampaignSfxEvent & {expireTick: number})[] = []
  activeSoundtrack?: string
  private audioSeq = 1
  readonly fogModifiers = new Map<number, UgcFogModifier>()
  readonly destructables = new Map<number, UgcDestructableInstance>()
  readonly specialEffects = new Map<number, UgcSpecialEffect>()
  readonly lightnings = new Map<number, UgcLightning>()
  readonly items = new Map<number, UgcItemInstance>()
  readonly unitExtras = new Map<number, UgcUnitExtra>()
  readonly actorRegistry = new Map<number, Actor>()
  readonly removedActorIds = new Set<number>()
  readonly bountyAwardedIds = new Set<number>()
  readonly deathFiredIds = new Set<number>()
  readonly corpses: UgcCorpseEntry[] = []
  readonly preloadBuffer: string[] = []
  readonly preloadFiles = new Map<string, string>()
  gameCachesDirty = false
  private preloadSaveSeq = 1
  latestPreloadSave?: {seq: number, filename: string, content: string, loadCode?: string}
  readonly cameraSetups = new Map<number, {wx: number, wy: number, dist?: number}>()
  cameraBounds?: {minX: number, minY: number, maxX: number, maxY: number}
  fogEnabled = true
  fogMaskEnabled = true
  treeActorCount = 0

  readonly playerNames = new Map<number, string>()
  readonly playerControllers = new Map<number, number>()
  readonly playerSlotStates = new Map<number, number>()
  readonly playerForces = new Map<number, number>()
  readonly playerFoodCaps = new Map<number, number>()
  readonly playerHandicapXp = new Map<number, number>()
  readonly playerHandicapHp = new Map<number, number>()
  readonly playerStarts = new Map<number, {wx: number, wy: number}>()
  readonly playerTechMax = new Map<string, number>()
  readonly playerTechLevels = new Map<string, number>()
  readonly playerTechAtkLevel = new Map<number, number>()
  readonly playerTechArmorLevel = new Map<number, number>()
  readonly playerDisabledAbilities = new Map<number, Set<string>>()
  readonly playerSelections = new Map<number, Set<number>>()
  readonly randomDist: {id: number, weight: number}[] = []

  readonly pings: (CampaignPingView & {untilTick: number})[] = []
  pendingCamera?: CampaignCameraDirective
  private cameraSeq = 1
  readonly cameraControl = {
    lockedUnitId: null as number | null,
    offsetX: 0,
    offsetY: 0,
    inheritOrientation: false,
    targetWx: 0,
    targetWy: 0,
    distance: 1650,
    farZ: 5000,
    aoaDeg: 304,
    fovDeg: 70,
    rollDeg: 0,
    rotDeg: 90,
    zOffset: 0,
    dirty: false,
    resetRequested: false,
    durationSec: 0,
  }
  readonly cineFilter = {
    texture: '',
    blendMode: 0,
    startR: 0,
    startG: 0,
    startB: 0,
    startA: 0,
    endR: 0,
    endG: 0,
    endB: 0,
    endA: 255,
    durationSec: 0.5,
    displayed: false,
  }
  private fadeSeq = 1
  latestFade?: CampaignFadeView
  private bannerSeq = 1
  scriptSpellEffects = 0
  latestBanner?: {seq: number, text: string}
  outcome?: 'victory' | 'defeat'
  bossActorId?: number

  readonly payload: Wc3UgcPayload

  constructor(payload: Wc3UgcPayload, vm: JassVm) {
    this.payload = payload
    this.vm = vm
    const tg = payload.terrainGrid
    if (tg && tg.pointCols >= 2 && tg.pointRows >= 2 && tg.palette.length > 0) {
      this.terrainPointCols = tg.pointCols
      this.terrainPointRows = tg.pointRows
      this.terrainPalette = [...tg.palette]
      this.terrainTiles = tg.tiles.slice()
    } else {
      this.terrainPointCols = Math.max(2, Math.round(payload.transform.columns / 3) + 1)
      this.terrainPointRows = Math.max(2, Math.round(payload.transform.rows / 3) + 1)
      this.terrainPalette = ['Ldrt']
      this.terrainTiles = new Uint8Array(this.terrainPointCols * this.terrainPointRows)
    }
    this.hydrateSavedPersistence()
    const firstUserSlot = payload.players.find(s => s.id >= 0 && s.id < 12 && s.controller === 1)
    this.humanWcPlayer = firstUserSlot ? firstUserSlot.id : 0
    const w2t = [...BASE_WC3_TO_TEAM]
    if (this.humanWcPlayer !== 0) {
      const tAtHuman = w2t[this.humanWcPlayer]
      w2t[this.humanWcPlayer] = w2t[0]
      w2t[0] = tAtHuman
    }
    const t2w = new Array<number>(16).fill(WC3_PLAYER_NEUTRAL_PASSIVE)
    for (let p = 0; p < 16; p++) t2w[w2t[p]] = p
    this.wc3ToTeamArr = w2t
    this.teamToWc3Arr = t2w

    for (let p = 0; p < 16; p++) {
      this.playerNames.set(p, p === 12 ? '中立敌对' : p === 15 ? '中立被动' : `玩家 ${p + 1}`)
      this.playerControllers.set(p, p === this.humanWcPlayer ? 0 : 1) // 0=USER, 1=COMPUTER in common.j
      this.playerSlotStates.set(p, p === this.humanWcPlayer ? 1 : 0) // 1=PLAYING, 0=EMPTY
      this.playerForces.set(p, p < 6 ? 0 : 1)
      this.playerFoodCaps.set(p, 0)
      this.playerHandicapXp.set(p, 100)
      this.playerHandicapHp.set(p, 1)
    }
    for (const slot of payload.players) {
      this.playerNames.set(slot.id, slot.name)
      // w3i controller: 1=User, 2=Computer -> common.j: 0=USER, 1=COMPUTER
      const ctrl = slot.controller === 1 ? 0 : slot.controller === 2 ? 1 : 3
      this.playerControllers.set(slot.id, ctrl)
      // Single-player host puts primary human slot and all Computer slots in PLAYING state
      this.playerSlotStates.set(slot.id, slot.id === this.humanWcPlayer || ctrl === 1 ? 1 : 0)
      this.playerForces.set(slot.id, slot.force)
      this.playerStarts.set(slot.id, {
        wx: this.toWc3X(slot.startX),
        wy: this.toWc3Y(slot.startY),
      })
    }
    // Multiplayer-only Save/Load ORPGs (e.g. Twilight's Eve ORPG) intentionally crash/defeat 1-player rooms via `if bj_isSinglePlayer`.
    // Provision one co-op lobby companion seat when an anti-singleplayer lock is present so solo play enters the ORPG cleanly.
    if (/\bif\s*\(?\s*bj_isSinglePlayer\b[\s\S]{0,260}(?:CreateNUnits|CustomDefeatBJ|EndGame)/i.test(payload.scriptJ)) {
      const companion = payload.players.find(s => s.id !== this.humanWcPlayer && s.id >= 0 && s.id < 12 && s.controller === 1)
      if (companion) this.playerSlotStates.set(companion.id, 1)
      vm.setGlobal('bj_isSinglePlayer', false, 'boolean')
    }
  }

  wc3ToTeam(wcPlayer: number): number {
    const norm = wcPlayer >= 24 && wcPlayer <= 27 ? wcPlayer - 12 : wcPlayer
    if (norm < 0 || norm >= this.wc3ToTeamArr.length) return NEUTRAL_TEAM
    return this.wc3ToTeamArr[norm]
  }

  teamToWc3(team: number): number {
    if (team < 0 || team >= this.teamToWc3Arr.length) return WC3_PLAYER_NEUTRAL_PASSIVE
    return this.teamToWc3Arr[team]
  }

  setPlayerTechMax(wcPlayer: number, rawcode: string, max: number): void {
    this.playerTechMax.set(`${wcPlayer}:${rawcode}`, max)
  }

  evalLimitOp(val: number, op: number, limit: number, eps = 0.05): boolean {
    if (op === 0) return val < limit
    if (op === 1) return val <= limit + 1e-6
    if (op === 2) return Math.abs(val - limit) <= eps
    if (op === 3) return val >= limit - 1e-6
    if (op === 4) return val > limit
    if (op === 5) return Math.abs(val - limit) > eps
    return false
  }

  readPlayerStateValue(wcPlayer: number, stateId: number): number {
    const team = this.wc3ToTeam(wcPlayer)
    if (stateId === 1 || stateId === 15) return Math.floor(this.world.money[team] ?? 0)
    if (stateId === 2 || stateId === 16) return Math.floor(this.world.gas[team] ?? 0)
    if (stateId === 4) return this.playerFoodCaps.get(wcPlayer) ?? 100
    if (stateId === 5) return this.getPlayerFoodUsed(wcPlayer)
    if (stateId === 6) return 100
    return 0
  }

  readUnitStateValue(actor: Actor, stateId: number): number {
    if (stateId === 0) return actor.hp
    if (stateId === 1) return actor.maxHp
    if (stateId === 2) return actor.energy
    if (stateId === 3) return actor.maxEnergy
    return 0
  }

  completeProductionTask(actorId: number): void {
    const task = this.activeTasks.get(actorId)
    if (!task) return
    this.activeTasks.delete(actorId)
    const actor = this.world.findAny(actorId)
    if (!actor || actor.hp <= 0) return
    actor.ugcTask = undefined

    if (task.kind === 'construct') {
      actor.build = 1
      this.world.refresh()
      this.fireUnitEvent(actor, JASS_EVENT.PLAYER_UNIT_CONSTRUCT_FINISH, JASS_EVENT.UNIT_CONSTRUCT_FINISH, {
        triggerUnitId: actor.id,
        constructedUnitId: actor.id,
        triggerPlayerId: task.wcPlayer,
      })
      return
    }

    if (task.kind === 'upgrade') {
      const nextTower = this.replaceUnit(actor, task.code, 3)
      this.fireUnitEvent(nextTower, JASS_EVENT.PLAYER_UNIT_UPGRADE_FINISH, JASS_EVENT.UNIT_UPGRADE_FINISH, {
        triggerUnitId: nextTower.id,
        triggerPlayerId: task.wcPlayer,
      })
      return
    }

    if (task.kind === 'train') {
      const trained = this.spawnUnit(task.wcPlayer, task.code, this.toWc3X(actor.x), this.toWc3Y(actor.y) - 128, 270)
      const trTypeId = fourccToInt(task.code)
      this.fireUnitEvent(actor, JASS_EVENT.PLAYER_UNIT_TRAIN_FINISH, JASS_EVENT.UNIT_TRAIN_FINISH, {
        triggerUnitId: actor.id,
        trainedUnitId: trained.id,
        trainedUnitTypeId: trTypeId,
        triggerPlayerId: task.wcPlayer,
      })
      return
    }

    if (task.kind === 'research') {
      this.addPlayerTechResearched(task.wcPlayer, task.code, 1)
      const techId = fourccToInt(task.code)
      this.fireUnitEvent(actor, JASS_EVENT.PLAYER_UNIT_RESEARCH_FINISH, JASS_EVENT.UNIT_RESEARCH_FINISH, {
        triggerUnitId: actor.id,
        researchedTechId: techId,
        triggerPlayerId: task.wcPlayer,
      })
    }
  }

  cancelProductionTask(actorId: number): boolean {
    const task = this.activeTasks.get(actorId)
    if (!task) return false
    this.activeTasks.delete(actorId)
    const actor = this.world.findAny(actorId)
    if (actor) actor.ugcTask = undefined
    const refundMul = task.kind === 'construct' ? 0.75 : 1
    this.world.money[task.team] = (this.world.money[task.team] ?? 0) + Math.round(task.goldSpent * refundMul)
    this.world.gas[task.team] = (this.world.gas[task.team] ?? 0) + Math.round(task.woodSpent * refundMul)

    if (!actor) return true
    if (task.kind === 'construct') {
      this.fireUnitEvent(actor, JASS_EVENT.PLAYER_UNIT_CONSTRUCT_CANCEL, JASS_EVENT.UNIT_CONSTRUCT_CANCEL, {
        triggerUnitId: actor.id,
        constructedUnitId: actor.id,
        triggerPlayerId: task.wcPlayer,
      })
      actor.hp = 0
      actor.hidden = true
      actor.fatalDeathType = 'remove'
      this.removedActorIds.add(actor.id)
      this.world.refresh()
    } else if (task.kind === 'upgrade') {
      this.fireUnitEvent(actor, JASS_EVENT.PLAYER_UNIT_UPGRADE_CANCEL, JASS_EVENT.UNIT_UPGRADE_CANCEL, {
        triggerUnitId: actor.id,
        triggerPlayerId: task.wcPlayer,
      })
    } else if (task.kind === 'train') {
      this.fireUnitEvent(actor, JASS_EVENT.PLAYER_UNIT_TRAIN_CANCEL, JASS_EVENT.UNIT_TRAIN_CANCEL, {
        triggerUnitId: actor.id,
        trainedUnitTypeId: fourccToInt(task.code),
        triggerPlayerId: task.wcPlayer,
      })
    } else if (task.kind === 'research') {
      this.fireUnitEvent(actor, JASS_EVENT.PLAYER_UNIT_RESEARCH_CANCEL, JASS_EVENT.UNIT_RESEARCH_CANCEL, {
        triggerUnitId: actor.id,
        researchedTechId: fourccToInt(task.code),
        triggerPlayerId: task.wcPlayer,
      })
    }
    return true
  }

  setProductionTaskProgress(actorId: number, expectedKind: 'construct' | 'upgrade', pct: number): void {
    const task = this.activeTasks.get(actorId)
    if (!task || task.kind !== expectedKind) return
    const clamped = Math.max(0, Math.min(100, pct))
    if (clamped >= 100) {
      this.completeProductionTask(actorId)
      return
    }
    task.progressTicks = Math.round((clamped / 100) * task.totalTicks)
    const actor = this.world.findAny(actorId)
    if (actor) {
      const ratio = Math.max(0.05, clamped / 100)
      if (expectedKind === 'construct') {
        actor.build = ratio
        actor.hp = Math.max(1, Math.min(actor.maxHp, Math.round(actor.maxHp * ratio)))
      } else {
        actor.ugcTask = {name: task.label, progress: ratio}
      }
    }
  }

  isTransportUnit(actor: Actor): boolean {
    if (actor.kind === 'wc3_nzep') return true
    const raw = actor.ugcRawcode
    if (raw === 'nzep' || raw === 'hbot' || raw === 'obot' || raw === 'ubot' || raw === 'etrs') return true
    const ext = this.unitExtras.get(actor.id)
    if (!ext) return false
    for (const [abCode, rank] of ext.abilities) {
      if (rank <= 0) continue
      const base = this.payload.abilities[abCode]?.baseRawcode ?? abCode
      if (base === 'Aloa' || base === 'Sloa' || base === 'Aenc' || base === 'Adro' || base === 'Sdro' || base === 'Adri' || base === 'Abun') {
        return true
      }
    }
    return false
  }

  loadUnitIntoTransport(transport: Actor, passenger: Actor): boolean {
    if (
      transport.id === passenger.id ||
      transport.hp <= 0 ||
      passenger.hp <= 0 ||
      passenger.resource ||
      D[passenger.kind].building ||
      (passenger.ugcRawcode && this.payload.units[passenger.ugcRawcode]?.isBuilding) ||
      passenger.flying ||
      !this.world.isAlly(transport.team, passenger.team) ||
      this.transportOf.has(passenger.id)
    ) {
      return false
    }
    let cargo = this.cargoOf.get(transport.id)
    if (!cargo) {
      cargo = new Set()
      this.cargoOf.set(transport.id, cargo)
    }
    if (cargo.size >= 8) return false
    cargo.add(passenger.id)
    this.transportOf.set(passenger.id, transport.id)
    passenger.finish(true)
    passenger.hidden = true
    passenger.paused = true
    passenger.x = transport.x
    passenger.y = transport.y
    this.world.refresh()

    const ctx: JassEventContext = {
      triggerUnitId: passenger.id,
      loadedUnitId: passenger.id,
      transportUnitId: transport.id,
      triggerPlayerId: this.teamToWc3(passenger.team),
    }
    this.fireUnitEvent(passenger, JASS_EVENT.PLAYER_UNIT_LOADED, JASS_EVENT.UNIT_LOADED, ctx)
    for (const trig of this.triggers.values()) {
      if (!trig.enabled || trig.destroyed) continue
      if (trig.bindings.some(b => b.kind === 'unit' && b.eventId === JASS_EVENT.UNIT_LOADED && b.actorId === transport.id)) {
        this.fireTrigger(trig, {eventId: JASS_EVENT.UNIT_LOADED, ...ctx})
      }
    }
    return true
  }

  unloadTransport(transport: Actor, atX = transport.x, atY = transport.y): number {
    const cargo = this.cargoOf.get(transport.id)
    if (!cargo || !cargo.size) return 0
    const ids = [...cargo]
    cargo.clear()
    let unloaded = 0
    for (let i = 0; i < ids.length; i++) {
      const pid = ids[i]
      this.transportOf.delete(pid)
      const p = this.world.findAny(pid)
      if (!p || p.hp <= 0) continue
      const ang = (i * DET_PI * 2) / Math.max(1, ids.length)
      const rawDrop = {x: atX + detCos(ang) * 32, y: atY + detSin(ang) * 32}
      const spot = this.findClearSpawn(rawDrop, D[p.kind].r, false)
      p.x = spot.x
      p.y = spot.y
      p.hidden = false
      p.paused = false
      p.finish(true)
      unloaded++
    }
    if (unloaded > 0) this.world.refresh()
    return unloaded
  }

  getPlayerTechMax(wcPlayer: number, rawcode: string): number {
    return this.playerTechMax.get(`${wcPlayer}:${rawcode}`) ?? -1
  }

  setPlayerTechResearched(wcPlayer: number, rawcode: string, level: number): void {
    if (wcPlayer < 0) return
    const maxLv = this.payload.upgrades?.[rawcode]?.maxLevel ?? 99
    const clamped = Math.max(0, Math.min(maxLv, Math.trunc(level)))
    this.playerTechLevels.set(`${wcPlayer}:${rawcode}`, clamped)
    const team = this.wc3ToTeam(wcPlayer)
    if (this.world?.upgrades[team]) {
      if (clamped > 0) this.world.upgrades[team].add(rawcode)
      else this.world.upgrades[team].delete(rawcode)
    }
    // Track weapon & armor upgrade levels so troop waves (e.g. 守卫剑阁 魏军攻防升级) gain real combat stats
    let changedCombat = false
    if (/^(Rhme|Rora|Rume|Resm|Resw|Rnat|Rost|Ruwb|R00[02468])$/.test(rawcode)) {
      const prev = this.playerTechAtkLevel.get(wcPlayer) ?? 0
      if (clamped > prev) { this.playerTechAtkLevel.set(wcPlayer, clamped); changedCombat = true }
    } else if (/^(Rhar|Rhla|Rhmt|Roar|Ruar|Rema|Rerh|Rnen|R00[13579])$/.test(rawcode)) {
      const prev = this.playerTechArmorLevel.get(wcPlayer) ?? 0
      if (clamped > prev) { this.playerTechArmorLevel.set(wcPlayer, clamped); changedCombat = true }
    }
    if (changedCombat && this.world) {
      for (const u of this.world.actorsForTeam(team)) {
        if (u.hp > 0 && !u.resource) this.recomputeUnitCombatDeltas(u)
      }
    }
  }

  addPlayerTechResearched(wcPlayer: number, rawcode: string, delta: number): void {
    const cur = this.playerTechLevels.get(`${wcPlayer}:${rawcode}`) ?? 0
    this.setPlayerTechResearched(wcPlayer, rawcode, cur + delta)
  }

  getPlayerTechCount(wcPlayer: number, rawcode: string): number {
    const key = `${wcPlayer}:${rawcode}`
    if (this.playerTechLevels.has(key)) return this.playerTechLevels.get(key)!
    // Custom upgrades defined in war3map.w3q start unresearched (0) until researched or set by trigger
    if (this.payload.upgrades && Object.hasOwn(this.payload.upgrades, rawcode)) return 0
    return 0
  }

  isPlayerTechResearched(wcPlayer: number, rawcode: string): boolean {
    const key = `${wcPlayer}:${rawcode}`
    if (this.playerTechLevels.has(key)) return this.playerTechLevels.get(key)! > 0
    if (this.payload.upgrades && Object.hasOwn(this.payload.upgrades, rawcode)) return false
    const team = this.wc3ToTeam(wcPlayer)
    if (this.world?.upgrades[team]?.has(rawcode)) return true
    return false
  }

  setPlayerAbilityAvailable(wcPlayer: number, rawcode: string, available: boolean): void {
    if (wcPlayer < 0) return
    let disabled = this.playerDisabledAbilities.get(wcPlayer)
    if (!available) {
      if (!disabled) {
        disabled = new Set()
        this.playerDisabledAbilities.set(wcPlayer, disabled)
      }
      disabled.add(rawcode)
    } else {
      disabled?.delete(rawcode)
    }
  }

  isPlayerAbilityAvailable(wcPlayer: number, rawcode: string): boolean {
    return !this.playerDisabledAbilities.get(wcPlayer)?.has(rawcode)
  }

  resolveAbilityStats(code: string, rank = 1): Wc3UgcAbilityLevelSpec & {baseCode: string} {
    const aSpec: Wc3UgcAbilitySpec | undefined = this.payload.abilities[code]
    const baseCode = aSpec?.baseRawcode ?? code
    const baseAb = Object.hasOwn(WC3_ABILITIES, baseCode) ? WC3_ABILITIES[baseCode] : undefined
    const maxLv = Math.max(1, aSpec?.levels ?? baseAb?.levels ?? 1)
    const lv = Math.max(1, Math.min(maxLv, Math.trunc(rank) || 1))
    const lvSpec = aSpec?.levelData?.[lv]
    const baseLv = baseAb?.levelStats[Math.min(lv - 1, (baseAb.levelStats.length || 1) - 1)]
    return {
      baseCode,
      tip: lvSpec?.tip ?? aSpec?.tip,
      unTip: lvSpec?.unTip ?? aSpec?.unTip,
      uberTip: lvSpec?.uberTip ?? aSpec?.uberTip,
      manaCost: lvSpec?.manaCost ?? aSpec?.manaCost ?? baseLv?.manaCost,
      cooldownSec: lvSpec?.cooldownSec ?? aSpec?.cooldownSec ?? baseLv?.cooldownSec,
      castRange: lvSpec?.castRange ?? aSpec?.castRange ?? baseLv?.castRange,
      area: lvSpec?.area ?? aSpec?.area ?? baseLv?.area,
      durationSec: lvSpec?.durationSec ?? aSpec?.durationSec ?? baseLv?.durationSec,
      heroDurationSec: lvSpec?.heroDurationSec ?? aSpec?.heroDurationSec ?? baseLv?.heroDurationSec ?? lvSpec?.durationSec ?? aSpec?.durationSec,
      dataA: lvSpec?.dataA ?? aSpec?.dataA,
      dataB: lvSpec?.dataB ?? aSpec?.dataB,
      dataC: lvSpec?.dataC ?? aSpec?.dataC,
      dataD: lvSpec?.dataD ?? aSpec?.dataD,
      dataE: lvSpec?.dataE ?? aSpec?.dataE,
      dataF: lvSpec?.dataF ?? aSpec?.dataF,
      buffId: lvSpec?.buffId ?? aSpec?.buffId ?? baseLv?.buffs[0],
      summonUnit: lvSpec?.summonUnit ?? aSpec?.summonUnit ?? (baseLv?.unitId || undefined),
      morphUnit: lvSpec?.morphUnit ?? aSpec?.morphUnit ?? lvSpec?.summonUnit ?? aSpec?.summonUnit ?? (baseLv?.unitId || undefined),
    }
  }

  getPlayerFoodUsed(wcPlayer: number): number {
    const team = this.wc3ToTeam(wcPlayer)
    let used = 0
    for (const u of this.world.actorsForTeam(team)) {
      if (u.hp <= 0 || u.hidden || u.resource) continue
      const uSpec = u.ugcRawcode ? this.payload.units[u.ugcRawcode] : undefined
      if (uSpec?.foodCost !== undefined) {
        used += uSpec.foodCost
        continue
      }
      if (u.hero) {
        used += 5
        continue
      }
      if (
        D[u.kind].building ||
        uSpec?.isBuilding ||
        u.invulnerable ||
        u.unselectable ||
        (u.timedLifeMax ?? 0) > 0
      ) {
        continue
      }
      const baseKey = uSpec?.baseRawcode ? 'wc3_' + uSpec.baseRawcode : u.kind
      used += isWc3Kind(baseKey) ? (WC3_UNIT_SPECS[baseKey].pop || 1) : 1
    }
    return used
  }

  countPlayerUnitsOfCode(wcPlayer: number, rawcode: string): number {
    const team = this.wc3ToTeam(wcPlayer)
    let count = 0
    for (const u of this.world.actorsForTeam(team)) {
      if (u.hp <= 0 || u.hidden || u.resource) continue
      if (u.ugcRawcode === rawcode || u.kind === 'wc3_' + rawcode) count++
    }
    return count
  }

  hasPlayerTechUnitOrUpgraded(wcPlayer: number, reqCode: string): boolean {
    const stockUpgrades: Readonly<Record<string, readonly string[]>> = {
      htow: ['hkee', 'hcas'],
      hkee: ['hcas'],
      ogre: ['ostr', 'ofrt'],
      ostr: ['ofrt'],
      unpl: ['unp1', 'unp2'],
      unp1: ['unp2'],
      etol: ['etoa', 'etoe'],
      etoa: ['etoe'],
      net1: ['net2'],
      nbt1: ['nbt2'],
      nft1: ['nft2'],
      ndt1: ['ndt2'],
      ntt1: ['ntx2'],
    }
    const visited = new Set<string>([reqCode])
    const queue: string[] = [reqCode]
    while (queue.length > 0 && visited.size < 32) {
      const cur = queue.shift()!
      if (this.countPlayerUnitsOfCode(wcPlayer, cur) > 0) return true
      const customUps = this.payload.units[cur]?.upgradeUnits
      if (customUps) {
        for (const nxt of customUps) {
          if (nxt && nxt.length === 4 && !visited.has(nxt)) {
            visited.add(nxt)
            queue.push(nxt)
          }
        }
      }
      const stockUps = Object.hasOwn(stockUpgrades, cur) ? stockUpgrades[cur] : undefined
      if (stockUps) {
        for (const nxt of stockUps) {
          if (!visited.has(nxt)) {
            visited.add(nxt)
            queue.push(nxt)
          }
        }
      }
    }
    return false
  }

  missingTechRequirement(wcPlayer: number, reqs?: readonly string[]): string | undefined {
    if (!reqs?.length) return undefined
    for (const reqCode of reqs) {
      if (!reqCode || reqCode.length !== 4) continue
      const upSpec = this.payload.upgrades?.[reqCode]
      if (upSpec || reqCode.startsWith('R')) {
        if (!this.isPlayerTechResearched(wcPlayer, reqCode)) {
          return `需要先研究「${upSpec?.name || reqCode}」`
        }
        continue
      }
      if (!this.hasPlayerTechUnitOrUpgraded(wcPlayer, reqCode)) {
        const uSpec = this.payload.units[reqCode]
        return `需要拥有「${uSpec?.name || reqCode}」`
      }
    }
    return undefined
  }

  replaceUnit(oldActor: Actor, newRawcode: string, stateMethod = 3): Actor {
    const wcPlayer = this.teamToWc3(oldActor.team)
    const oldX = oldActor.x
    const oldY = oldActor.y
    const wx = this.toWc3X(oldX)
    const wy = this.toWc3Y(oldY)
    const facingDeg = this.toWc3AngleDeg(oldActor.angle)
    const oldHp = oldActor.hp
    const oldMaxHp = Math.max(1, oldActor.maxHp)
    const oldMp = oldActor.energy
    const oldMaxMp = Math.max(1, oldActor.maxEnergy)
    const oldExt = this.unitExtras.get(oldActor.id)
    const wasBuilding = Boolean(D[oldActor.kind].building || (oldActor.ugcRawcode && this.payload.units[oldActor.ugcRawcode]?.isBuilding))

    oldActor.hp = 0
    oldActor.hidden = true
    oldActor.fatalDeathType = 'remove'
    this.removedActorIds.add(oldActor.id)
    if (wasBuilding) this.world.refresh()

    const next = this.spawnUnit(wcPlayer, newRawcode, wx, wy, facingDeg)
    next.x = oldX
    next.y = oldY

    const nextExt = this.unitExtras.get(next.id)
    if (oldExt && nextExt) {
      nextExt.userData = oldExt.userData
      if (oldActor.hero && next.hero) {
        if (oldExt.level > nextExt.level) this.setHeroLevel(next, oldExt.level)
        nextExt.xp = oldExt.xp
      }
      for (let i = 0; i < oldExt.items.length; i++) {
        const itemId = oldExt.items[i]
        if (itemId !== null) {
          oldExt.items[i] = null
          nextExt.items[i] = itemId
          const inst = this.items.get(itemId)
          if (inst) inst.holderActorId = next.id
        }
      }
      this.recomputeUnitCombatDeltas(next, nextExt)
    }

    if (stateMethod === 0) {
      // bj_UNIT_STATE_METHOD_RELATIVE
      next.hp = Math.max(1, Math.min(next.maxHp, Math.round((oldHp / oldMaxHp) * next.maxHp)))
      if (next.maxEnergy > 0) {
        next.energy = Math.max(0, Math.min(next.maxEnergy, Math.round((oldMp / oldMaxMp) * next.maxEnergy)))
      }
    } else if (stateMethod === 1) {
      // bj_UNIT_STATE_METHOD_ABSOLUTE
      next.hp = Math.max(1, Math.min(next.maxHp, oldHp))
      next.energy = Math.max(0, Math.min(next.maxEnergy, oldMp))
    } else if (stateMethod === 3) {
      // bj_UNIT_STATE_METHOD_MAXIMUM
      next.hp = next.maxHp
      next.energy = next.maxEnergy
    }

    for (const sel of this.playerSelections.values()) {
      if (sel.delete(oldActor.id)) sel.add(next.id)
    }
    const isNextBuilding = Boolean(D[next.kind].building || this.payload.units[newRawcode]?.isBuilding)
    if (wasBuilding || isNextBuilding) this.world.refresh()
    this.vm.setGlobal('bj_lastReplacedUnit', makeJassHandle('unit', next.id), 'unit')
    return next
  }

  hasShopPatronNearby(team: number, shop: Actor): boolean {
    if (shop.team === team) return true
    const ext = this.unitExtras.get(shop.id)
    const isHeroTavern = Boolean(ext?.sellUnits.some(c => this.payload.units[c]?.isHero))
    const maxDist = isHeroTavern ? 210 : 380
    for (const u of this.world.actorsForTeam(team)) {
      if (u.hp <= 0 || u.hidden || u.resource || D[u.kind].building) continue
      if (detHypot(u.x - shop.x, u.y - shop.y) <= maxDist) return true
    }
    return false
  }

  buyUnitFromShop(team: number, shop: Actor, unitCode: string): Actor | null {
    if (!shop || shop.hp <= 0) return null
    const wcPlayer = this.teamToWc3(team)
    if (this.getPlayerTechMax(wcPlayer, unitCode) === 0) {
      if (team === 0) this.world.setNote(0, '该武将或兵种已被征召')
      return null
    }
    if (!this.hasShopPatronNearby(team, shop)) {
      if (team === 0) this.world.setNote(0, '请选己方阵营酒馆（需有选将小精灵或武将在旁）')
      return null
    }
    const uSpec = this.payload.units[unitCode]
    const gold = uSpec?.goldCost ?? 0
    const wood = uSpec?.lumberCost ?? 0
    const food = uSpec?.foodCost ?? (uSpec?.isHero ? 5 : 0)
    if ((this.world.money[team] ?? 0) < gold || (this.world.gas[team] ?? 0) < wood) {
      if (team === 0) this.world.setNote(0, '黄金或木材不足，无法征召该单位')
      return null
    }
    const foodCap = this.playerFoodCaps.get(wcPlayer) ?? 100
    if (food > 0 && foodCap > 0 && this.getPlayerFoodUsed(wcPlayer) + food > foodCap) {
      if (team === 0) this.world.setNote(0, '统御上限已满，每名玩家限选一位主将')
      return null
    }
    if (food > 0 && foodCap === 0 && uSpec?.isHero) {
      if (team === 0) this.world.setNote(0, '已选定出战主将，不可重复选将')
      return null
    }
    this.world.money[team] = Math.max(0, (this.world.money[team] ?? 0) - gold)
    this.world.gas[team] = Math.max(0, (this.world.gas[team] ?? 0) - wood)
    const spawned = this.spawnUnit(wcPlayer, unitCode, this.toWc3X(shop.x), this.toWc3Y(shop.y) - 96, 270)
    this.fireUnitEvent(shop, JASS_EVENT.PLAYER_UNIT_SELL, JASS_EVENT.UNIT_SELL, {
      triggerUnitId: shop.id,
      sellingUnitId: shop.id,
      soldUnitId: spawned.id,
      triggerPlayerId: wcPlayer,
    })
    if (team === 0) {
      const hero = (spawned.hp > 0 && !spawned.hidden && spawned.hero ? spawned : undefined) ??
        this.world.actorsForTeam(0).find(a => a.hp > 0 && !a.hidden && a.hero)
      if (hero) {
        this.panPlayerCamera(this.humanWcPlayer, this.toWc3X(hero.x), this.toWc3Y(hero.y), 0)
      }
    }
    return spawned
  }

  allocId(): number { return ++this.nextHandle }

  /** Lookup living, recently-dead, or just-removed actor so JASS metadata getters after RemoveUnit (e.g. Sell Tower GetUnitPointValue) still resolve. */
  findActor(id?: number): Actor | undefined {
    if (id === undefined || id <= 0) return undefined
    return this.world.findAny(id) ?? this.actorRegistry.get(id)
  }

  setPlayerHandicap(wcPlayer: number, fraction: number): void {
    const next = Math.max(0.1, Math.min(5, fraction))
    const prev = this.playerHandicapHp.get(wcPlayer) ?? 1
    this.playerHandicapHp.set(wcPlayer, next)
    if (Math.abs(next - prev) < 0.001) return
    const ratio = next / prev
    const team = this.wc3ToTeam(wcPlayer)
    for (const u of this.world.actorsForTeam(team)) {
      if (u.hp <= 0 || u.resource) continue
      u.maxHp = Math.max(1, Math.round(u.maxHp * ratio))
      u.hp = Math.max(1, Math.min(u.maxHp, Math.round(u.hp * ratio)))
    }
  }

  handle(kind: string, id?: number): JassHandle {
    return makeJassHandle(kind, id ?? this.allocId())
  }

  setSeed(seed: number): void {
    this.rngState = (seed | 0) || 0x5eed1234
  }

  randFloat(): number {
    let x = this.rngState | 0
    x ^= x << 13
    x ^= x >>> 17
    x ^= x << 5
    this.rngState = x | 0
    return ((x >>> 0) % 1_000_000) / 1_000_000
  }

  randInt(low: number, high: number): number {
    const lo = Math.trunc(Math.min(low, high))
    const hi = Math.trunc(Math.max(low, high))
    if (hi <= lo) return lo
    return lo + Math.floor(this.randFloat() * (hi - lo + 1))
  }

  randReal(low: number, high: number): number {
    const lo = Math.min(low, high)
    const hi = Math.max(low, high)
    return lo + this.randFloat() * (hi - lo)
  }

  toWorldX(wx: number): number {
    const {ox, columns} = this.payload.transform
    const maxW = columns * 16
    return Math.max(20, Math.min(maxW - 20, (wx - ox) * WORLD_SCALE))
  }

  toWorldY(wy: number): number {
    const {oy, rows} = this.payload.transform
    const maxH = rows * 16
    return Math.max(20, Math.min(maxH - 20, maxH - (wy - oy) * WORLD_SCALE))
  }

  toWc3X(x: number): number {
    return x / WORLD_SCALE + this.payload.transform.ox
  }

  toWc3Y(y: number): number {
    const maxH = this.payload.transform.rows * 16
    return (maxH - y) / WORLD_SCALE + this.payload.transform.oy
  }

  toWorldAngle(wcDeg: number): number {
    return -(wcDeg * DET_PI) / 180
  }

  toWc3AngleDeg(worldRad: number): number {
    return (-worldRad * 180) / DET_PI
  }

  wcBounds(): {minX: number, minY: number, maxX: number, maxY: number} {
    const {ox, oy, columns, rows} = this.payload.transform
    return {
      minX: ox,
      minY: oy,
      maxX: ox + (columns * 16) / WORLD_SCALE,
      maxY: oy + (rows * 16) / WORLD_SCALE,
    }
  }

  syncAlliancesToWorld(): void {
    for (let a = 0; a < 16; a++) {
      const ta = this.wc3ToTeam(a)
      for (let b = 0; b < 16; b++) {
        if (a === b) continue
        const tb = this.wc3ToTeam(b)
        if (a === WC3_PLAYER_NEUTRAL_PASSIVE || b === WC3_PLAYER_NEUTRAL_PASSIVE) continue
        if (a === WC3_PLAYER_NEUTRAL_AGGRESSIVE || b === WC3_PLAYER_NEUTRAL_AGGRESSIVE) {
          this.world.setDiplomacy(ta, tb, 'enemy', false)
          continue
        }
        const sameForce = this.playerForces.get(a) === this.playerForces.get(b)
        this.world.setDiplomacy(ta, tb, sameForce ? 'ally' : 'enemy', sameForce)
      }
    }
  }

  resolveBaseWc3Kind(rawcode: string): Wc3Kind {
    const spec = this.payload.units[rawcode]
    if (spec) {
      const isLocust = Boolean(spec.locust || spec.abilities?.includes('Aloc'))
      // Stationary non-locust invulnerable selector circles (e.g. CircleOfPower cloned from 'hpea') must not expose melee Peasant worker commands
      if (
        !isLocust &&
        !spec.isHero &&
        !spec.isBuilding &&
        spec.speed === 0 &&
        (spec.invulnerable || spec.abilities?.includes('Avul'))
      ) {
        return 'wc3_oeye'
      }
      // Passive custom builders / couriers (`uaen = 0`) must use a weaponless mobile base (`wc3_ewsp`) so they never auto-attack creeps
      if (!isLocust && !spec.isHero && !spec.isBuilding && spec.attacksEnabled === 0) {
        return 'wc3_ewsp'
      }
      let cand: Wc3Kind | undefined
      if (spec.modelPath) {
        const byModel = resolveWc3RawcodeFromModelPath(spec.modelPath, spec.isBuilding, spec.isHero)
        if (byModel && isWc3Kind('wc3_' + byModel)) cand = ('wc3_' + byModel) as Wc3Kind
      }
      if (!cand) {
        const base = 'wc3_' + spec.baseRawcode
        if (isWc3Kind(base) && (!spec.isHero || !WC3_UNIT_SPECS[base].worker)) cand = base
      }
      if (spec.isBuilding) {
        const hasAttack = (spec.attacksEnabled === undefined || spec.attacksEnabled > 0) && (spec.attackBase ?? 0) > 0
        if (hasAttack) {
          if (!cand || !D[cand].building || WC3_UNIT_SPECS[cand].weapons.length === 0) return 'wc3_hgtw'
          return cand
        }
        if (!cand || !D[cand].building || (spec.attacksEnabled === 0 && WC3_UNIT_SPECS[cand].weapons.length > 0)) {
          return 'wc3_hwtw'
        }
        return cand
      }
      if (cand) return cand
    }
    const direct = 'wc3_' + rawcode
    if (isWc3Kind(direct)) return direct
    if (STOCK_NEUTRAL_BUILDINGS.has(rawcode)) return 'wc3_hwtw'
    const lead = rawcode[0] ?? 'h'
    if (lead >= 'A' && lead <= 'Z') return 'wc3_Hpal'
    return 'wc3_hfoo'
  }

  spawnUnit(wcPlayer: number, rawcode: string, wx: number, wy: number, facingDeg = 270): Actor {
    const baseKind = this.resolveBaseWc3Kind(rawcode)
    const baseSpec = WC3_UNIT_SPECS[baseKind]
    const custom = this.payload.units[rawcode]
    const team = this.wc3ToTeam(wcPlayer)
    const isDummyLocust = Boolean(
      custom?.locust ||
      custom?.abilities?.includes('Aloc') ||
      custom?.modelPath === '.mdl' ||
      custom?.modelPath === 'none.mdl',
    )
    const rawPos = {x: this.toWorldX(wx), y: this.toWorldY(wy)}
    const pos = isDummyLocust
      ? rawPos
      : this.findClearSpawn(rawPos, D[baseKind].r, custom?.isBuilding ?? baseSpec.building)
    const actor = this.world.add(baseKind, team, pos)
    const rad = this.toWorldAngle(facingDeg)
    actor.angle = rad
    actor.hullAngle = rad
    actor.ugcRawcode = rawcode

    const isHero = custom?.isHero ?? baseSpec.hero
    actor.hero = isHero

    if (custom?.name) actor.customName = custom.name
    const stockNeutralModel: Readonly<Record<string, string>> = {
      nwgt: 'Buildings\\Other\\WayGate\\WayGate.mdl',
      ntav: 'Buildings\\Other\\Tavern\\Tavern.mdl',
      nfoh: 'Buildings\\Other\\FountainOfLife\\FountainOfHealth.mdl',
      nmoo: 'Buildings\\Other\\FountainOfMana\\FountainOfMana.mdl',
      ngme: 'Buildings\\Other\\Merchant\\Merchant.mdl',
      nmrk: 'Buildings\\Other\\Marketplace\\Marketplace.mdl',
    }
    const resolvedUgcModel = custom?.modelPath ?? (Object.hasOwn(stockNeutralModel, rawcode) ? stockNeutralModel[rawcode] : undefined)
    if (resolvedUgcModel) actor.ugcModel = resolvedUgcModel
    if (custom?.iconPath) actor.ugcIcon = custom.iconPath
    if (custom?.vertexColor) {
      actor.ugcTint = [custom.vertexColor[0], custom.vertexColor[1], custom.vertexColor[2]]
    }
    if (custom?.moveType === 'fly' || custom?.moveType === 'hover') {
      actor.flying = true
    } else if (custom?.moveType === 'none' || custom?.isBuilding) {
      actor.flying = false
    }
    if (custom?.scale && custom.scale > 0) {
      const baseScale = baseSpec.modelScale || 1
      actor.scale = Math.max(0.35, Math.min(3.5, custom.scale / Math.max(0.4, baseScale)))
    }
    const startLv = Math.max(1, custom?.level ?? (isHero ? 1 : baseSpec.level || 1))
    const lvUps = isHero ? Math.max(0, startLv - 1) : 0
    const sp = custom?.strPlus ?? baseSpec.heroAttributes?.strPlus ?? 2.4
    const ap = custom?.agiPlus ?? baseSpec.heroAttributes?.agiPlus ?? 2.0
    const ip = custom?.intPlus ?? baseSpec.heroAttributes?.intPlus ?? 2.0
    const str = Math.round((custom?.str ?? baseSpec.heroAttributes?.str ?? 18) + lvUps * sp)
    const agi = Math.round((custom?.agi ?? baseSpec.heroAttributes?.agi ?? 18) + lvUps * ap)
    const int = Math.round((custom?.int ?? baseSpec.heroAttributes?.int ?? 18) + lvUps * ip)

    if (isHero) {
      const heroBaseHp = custom?.hp && custom.hp > 0 ? custom.hp : 100
      actor.maxHp = Math.max(1, Math.round(heroBaseHp + str * 25))
      actor.hp = actor.maxHp
      const heroBaseMp = custom?.mana !== undefined && custom.mana >= 0 ? custom.mana : 0
      actor.maxEnergy = Math.max(0, Math.round(heroBaseMp + int * 15))
      actor.energy = custom?.manaInitial !== undefined
        ? Math.min(actor.maxEnergy, Math.round(custom.manaInitial + int * 15))
        : actor.maxEnergy
    } else {
      if (custom?.hp && custom.hp > 0) {
        actor.maxHp = Math.max(1, Math.round(custom.hp))
        actor.hp = actor.maxHp
      }
      if (custom?.mana !== undefined && custom.mana >= 0) {
        actor.maxEnergy = Math.round(custom.mana)
        actor.energy = Math.min(actor.maxEnergy, Math.round(custom.manaInitial ?? custom.mana))
      }
    }
    if (custom?.sight && custom.sight > 0) {
      actor.sight = Math.max(96, Math.round(custom.sight * WORLD_SCALE))
    }
    if (custom?.attackRange && custom.attackRange > 0) {
      actor.ugcRangeOverride = Math.max(24, Math.round(custom.attackRange * WORLD_SCALE))
      actor.sight = Math.max(actor.sight ?? D[baseKind].sight, Math.min(2400, actor.ugcRangeOverride + 96))
    }
    if (custom?.attackCooldown && custom.attackCooldown > 0) {
      actor.ugcCooldownOverride = Math.max(0.08, custom.attackCooldown)
    }
    if (custom?.speed && custom.speed > 0 && baseSpec.speed > 0) {
      actor.speedBonus = Math.max(0.25, Math.min(3.0, (custom.speed * WORLD_SCALE) / baseSpec.speed))
    }
    if (custom?.invulnerable) actor.invulnerable = true
    if (
      custom?.locust ||
      custom?.abilities?.includes('Aloc') ||
      custom?.modelPath === '.mdl' ||
      custom?.modelPath === 'none.mdl'
    ) {
      actor.hidden = true
      actor.unselectable = true
      actor.invulnerable = true
    }

    const handicap = this.playerHandicapHp.get(wcPlayer) ?? 1
    if (Math.abs(handicap - 1) > 0.001) {
      actor.maxHp = Math.max(1, Math.round(actor.maxHp * handicap))
      actor.hp = actor.maxHp
    }

    const extra: UgcUnitExtra = {
      actorId: actor.id,
      rawcode,
      level: startLv,
      xp: isHero ? 100 * (startLv - 1) * startLv : 0,
      skillPoints: isHero ? startLv : 0,
      str,
      agi,
      int,
      bonusStr: 0,
      bonusAgi: 0,
      bonusInt: 0,
      bonusHpApplied: 0,
      bonusManaApplied: 0,
      tomeAtkBonus: 0,
      tomeHpBonus: 0,
      hpRegenBonus: 0,
      userData: 0,
      pointValue: custom?.pointValue ?? 100,
      lastOrbProcTick: -999,
      tempBuffs: [],
      activeBuffs: new Map(),
      abilities: new Map(),
      heroSkills: [...(custom?.heroAbilities ?? [])],
      items: [null, null, null, null, null, null],
      sellItems: [...(custom?.sellItems ?? [])],
      sellUnits: [...(custom?.sellUnits ?? [])],
      addedUnitTypes: new Set(),
      magicImmuneUntilTick: 0,
    }
    for (const ab of custom?.abilities ?? []) extra.abilities.set(ab, 1)
    this.actorRegistry.set(actor.id, actor)
    this.unitExtras.set(actor.id, extra)
    this.recomputeUnitCombatDeltas(actor, extra)

    // Auto-detect primary defending objective (e.g. Kongming 诸葛亮 or 蜀国本阵 on allied computer slot) for HUD BossBar
    if (
      this.bossActorId === undefined &&
      wcPlayer !== this.humanWcPlayer &&
      wcPlayer !== WC3_PLAYER_NEUTRAL_PASSIVE &&
      this.playerForces.get(wcPlayer) === this.playerForces.get(this.humanWcPlayer) &&
      (actor.maxHp >= 4000 || /孔明|诸葛亮|基地|剑阁|本阵|主城/.test(actor.customName ?? ''))
    ) {
      this.bossActorId = actor.id
    }
    return actor
  }

  private findClearSpawn(target: Pos, r: number, isBuilding: boolean): Pos {
    if (isBuilding || this.world.nav.clear(target, target, [], Math.max(8, r * 0.5))) {
      return target
    }
    for (let ring = 1; ring <= 5; ring++) {
      const dist = ring * 28
      for (let k = 0; k < 8; k++) {
        const a = (k * DET_PI) / 4
        const p = {
          x: Math.max(24, Math.min(this.world.nav.width - 24, target.x + detCos(a) * dist)),
          y: Math.max(24, Math.min(this.world.nav.height - 24, target.y + detSin(a) * dist)),
        }
        if (this.world.nav.clear(p, p, [], 8)) return p
      }
    }
    return target
  }

  recomputeUnitCombatDeltas(actor: Actor, extra?: UgcUnitExtra): void {
    const ext = extra ?? this.unitExtras.get(actor.id)
    if (!ext) return
    const baseSpec = isWc3Kind(actor.kind) ? WC3_UNIT_SPECS[actor.kind] : undefined
    const custom = this.payload.units[ext.rawcode]
    const w0 = baseSpec?.weapons[0]
    const baseAtk = w0
      ? (w0.minDamage - w0.dice + (w0.dice * (w0.sides + 1)) / 2)
      : (D[actor.kind].damage ?? 10)
    const baseArm = baseSpec?.armor ?? 0

    let bStr = 0, bAgi = 0, bInt = 0
    let bHp = ext.tomeHpBonus
    let bMp = 0
    let bAtk = ext.tomeAtkBonus
    let bArm = 0
    let bRegen = Math.max(0, custom?.hpRegen ?? 0)
    let critMultGain = 0
    let atkMul = 0
    let speedMul = 1

    const wcOwner = this.teamToWc3(actor.team)
    if (!actor.hero && !D[actor.kind].building) {
      bAtk += (this.playerTechAtkLevel.get(wcOwner) ?? 0) * 6
      bArm += (this.playerTechArmorLevel.get(wcOwner) ?? 0) * 2
    }

    // Passive hero & unit abilities (`Aamk` attr bonus, `AOcr` crit, `AHad`/`Assk` armor, `AUau`/`Arel`/`AIhe` regen, `AOr2`/`AOae` speed, `Awar`/`ANca` splash atk)
    for (const [abCode, rank] of ext.abilities) {
      if (rank <= 0 || !this.isPlayerAbilityAvailable(wcOwner, abCode)) continue
      const lvStats = this.resolveAbilityStats(abCode, rank)
      const baseCode = lvStats.baseCode
      if (baseCode === 'Aamk') {
        const perLv = lvStats.dataA && lvStats.dataA > 0 ? lvStats.dataA : 3
        bStr += lvStats.dataA && this.payload.abilities[abCode]?.levelData?.[rank]?.dataA !== undefined ? lvStats.dataA : perLv * rank
        bAgi += lvStats.dataB && this.payload.abilities[abCode]?.levelData?.[rank]?.dataB !== undefined ? lvStats.dataB : perLv * rank
        bInt += lvStats.dataC && this.payload.abilities[abCode]?.levelData?.[rank]?.dataC !== undefined ? lvStats.dataC : perLv * rank
      } else if (baseCode === 'AOcr' || baseCode === 'ACct' || baseCode === 'ANdb' || baseCode === 'AHbh' || baseCode === 'Acef') {
        const hasLvA = this.payload.abilities[abCode]?.levelData?.[rank]?.dataA !== undefined
        const hasLvB = this.payload.abilities[abCode]?.levelData?.[rank]?.dataB !== undefined
        const chance = Math.min(100, hasLvA && lvStats.dataA! <= 100 ? lvStats.dataA! : ((lvStats.dataA && lvStats.dataA <= 100 ? lvStats.dataA : 15) + (rank - 1) * 5))
        const mult = Math.max(1.3, hasLvB && lvStats.dataB! > 1 ? lvStats.dataB! : ((lvStats.dataB && lvStats.dataB > 1 ? lvStats.dataB : 1.8) + (rank - 1) * 0.25))
        critMultGain = Math.max(critMultGain, (chance / 100) * (mult - 1))
      } else if (baseCode === 'AEev' || baseCode === 'ACev') {
        bArm += rank * 2
      } else if (baseCode === 'AHad' || baseCode === 'Assk') {
        if ((lvStats.dataA ?? 1) >= 0) {
          const armVal = lvStats.dataA && lvStats.dataA > 0 && lvStats.dataA <= 200 ? lvStats.dataA : rank * 2.5
          bArm += armVal
        }
      } else if (baseCode === 'ACac' || baseCode === 'Aakb' || baseCode === 'AEar') {
        if ((lvStats.dataA ?? 1) >= 0) {
          const bonus = lvStats.dataA && lvStats.dataA > 0 && lvStats.dataA <= 5 ? lvStats.dataA : 0.08 * rank
          atkMul = Math.max(atkMul, bonus)
        }
      } else if (baseCode === 'Awar' || baseCode === 'ANca') {
        bAtk += lvStats.dataA && lvStats.dataA > 1 ? lvStats.dataA : 10 * rank
      } else if (baseCode === 'AUau') {
        if ((lvStats.dataA ?? 1) >= 0) {
          bRegen += lvStats.dataB && lvStats.dataB > 0 ? lvStats.dataB : rank * 3
          const spdVal = lvStats.dataA && lvStats.dataA > 0 && lvStats.dataA <= 2 ? 1 + lvStats.dataA : 1 + 0.05 * rank
          speedMul = Math.max(speedMul, spdVal)
        }
      } else if (baseCode === 'AOr2' || baseCode === 'AOae') {
        if ((lvStats.dataA ?? 1) >= 0) {
          const spdVal = lvStats.dataA && lvStats.dataA > 0 && lvStats.dataA <= 2 ? 1 + lvStats.dataA : 1 + 0.07 * rank
          speedMul = Math.max(speedMul, spdVal)
        }
      } else if (baseCode === 'Arel') {
        bRegen += lvStats.dataA ?? (5 * rank)
      } else if (baseCode === 'AIhe') {
        const healAmt = lvStats.dataA ?? 500
        const cool = Math.max(1, lvStats.cooldownSec ?? 18)
        bRegen += healAmt / cool
      } else if (baseCode === 'AIml') {
        bHp += lvStats.dataA ?? 0
      } else if (baseCode === 'AIde') {
        bArm += lvStats.dataA ?? 0
      } else if (baseCode === 'AIat') {
        bAtk += lvStats.dataA ?? 0
      }
    }

    if (ext.activeMorph) {
      bHp += ext.activeMorph.hpBonus
      bAtk += ext.activeMorph.atkBonus
      bArm += ext.activeMorph.armorBonus
      if (ext.activeMorph.speedMul > 0) speedMul *= ext.activeMorph.speedMul
    }

    const nowTick = this.world?.tick ?? 0
    for (let i = ext.tempBuffs.length - 1; i >= 0; i--) {
      const tb = ext.tempBuffs[i]
      if (tb.untilTick <= nowTick) {
        ext.tempBuffs.splice(i, 1)
        continue
      }
      bAtk += tb.atkBonus ?? 0
      bArm += tb.armorBonus ?? 0
      bHp += tb.hpBonus ?? 0
      if (tb.atkMul) atkMul = Math.max(atkMul, tb.atkMul)
      if (tb.speedMul) speedMul = Math.max(speedMul, tb.speedMul)
    }

    for (const itemId of ext.items) {
      if (itemId === null) continue
      const inst = this.items.get(itemId)
      if (!inst) continue
      const iSpec = this.payload.items[inst.rawcode]
      const lvl = Math.max(1, iSpec?.level ?? 1)
      const hasExplicitStats = Boolean(
        iSpec?.attackBonus || iSpec?.armorBonus || iSpec?.hpBonus || iSpec?.manaBonus ||
        iSpec?.strBonus || iSpec?.agiBonus || iSpec?.intBonus || iSpec?.hpRegenBonus || iSpec?.critChance,
      )
      bAtk += iSpec?.attackBonus ?? (hasExplicitStats || iSpec?.powerup ? 0 : lvl * 8)
      bArm += iSpec?.armorBonus ?? (hasExplicitStats || iSpec?.powerup ? 0 : Math.floor(lvl * 1.5))
      bHp += iSpec?.hpBonus ?? 0
      bMp += iSpec?.manaBonus ?? 0
      bStr += iSpec?.strBonus ?? 0
      bAgi += iSpec?.agiBonus ?? 0
      bInt += iSpec?.intBonus ?? 0
      bRegen += iSpec?.hpRegenBonus ?? 0
      if (iSpec?.critChance && iSpec?.critMult && iSpec.critMult > 1) {
        critMultGain = Math.max(critMultGain, (Math.min(100, iSpec.critChance) / 100) * (iSpec.critMult - 1))
      }
    }

    ext.bonusStr = Math.round(bStr)
    ext.bonusAgi = Math.round(bAgi)
    ext.bonusInt = Math.round(bInt)
    ext.hpRegenBonus = bRegen

    const effStr = ext.str + ext.bonusStr
    const effAgi = ext.agi + ext.bonusAgi
    const effInt = ext.int + ext.bonusInt

    if (actor.hero) {
      bHp += ext.bonusStr * 25
      bMp += ext.bonusInt * 15
    }
    const hpDiff = Math.round(bHp) - ext.bonusHpApplied
    if (hpDiff !== 0) {
      ext.bonusHpApplied += hpDiff
      actor.maxHp = Math.max(1, actor.maxHp + hpDiff)
      if (actor.hp > 0) actor.hp = Math.max(1, Math.min(actor.maxHp, actor.hp + Math.max(0, hpDiff)))
    }
    const mpDiff = Math.round(bMp) - ext.bonusManaApplied
    if (mpDiff !== 0) {
      ext.bonusManaApplied += mpDiff
      actor.maxEnergy = Math.max(0, actor.maxEnergy + mpDiff)
      if (actor.hp > 0) actor.energy = Math.max(0, Math.min(actor.maxEnergy, actor.energy + Math.max(0, mpDiff)))
    }

    let targetAtk = baseAtk
    if (custom?.attackBase !== undefined) {
      const dice = custom.attackDice ?? 1
      const sides = custom.attackSides ?? 2
      targetAtk = custom.attackBase + Math.round((dice * (sides + 1)) / 2)
    }
    if (actor.hero) {
      const prim = custom?.primaryAttr ?? (baseSpec?.heroAttributes?.primary?.toUpperCase() as 'STR' | 'AGI' | 'INT' | undefined) ?? 'STR'
      const primVal = prim === 'AGI' ? effAgi : prim === 'INT' ? effInt : effStr
      targetAtk += Math.max(0, primVal - 18)
    }
    targetAtk += bAtk
    if (critMultGain > 0) {
      targetAtk = Math.round(targetAtk * (1 + critMultGain))
    }
    if (atkMul > 0) {
      targetAtk = Math.round(targetAtk * (1 + atkMul))
    }

    let targetArmor = (custom?.armor ?? baseArm) + bArm
    if (actor.hero) {
      targetArmor += Math.floor(Math.max(0, effAgi - 15) * 0.2)
    }

    if (baseSpec && baseSpec.speed > 0) {
      const rawBaseSpeed = custom?.speed && custom.speed > 0
        ? Math.max(0.25, Math.min(3.0, (custom.speed * WORLD_SCALE) / baseSpec.speed))
        : 1
      actor.speedBonus = Math.max(0.25, Math.min(3.5, rawBaseSpeed * speedMul))
    }

    actor.ugcAttackDelta = Math.round(targetAtk - baseAtk)
    actor.ugcArmorDelta = Math.round(targetArmor - baseArm)
  }

  addTempBuff(actor: Actor, id: string, durationSec: number, patch: Omit<UgcTempBuff, 'id' | 'untilTick'>, buffCode?: string, negative = false): void {
    const ext = this.unitExtras.get(actor.id)
    if (!ext) return
    const untilTick = this.world.tick + Math.max(1, Math.round(durationSec * HZ))
    const idx = ext.tempBuffs.findIndex(b => b.id === id)
    const entry: UgcTempBuff = {id, untilTick, ...patch}
    if (idx >= 0) ext.tempBuffs[idx] = entry
    else ext.tempBuffs.push(entry)
    if (buffCode && buffCode.length === 4) {
      ext.activeBuffs.set(buffCode, {code: buffCode, untilTick, negative})
    }
    this.recomputeUnitCombatDeltas(actor, ext)
  }

  applyUnitBuff(actor: Actor, buffCode: string | undefined, durationSec: number, negative = false): void {
    if (!buffCode || buffCode.length !== 4) return
    const ext = this.unitExtras.get(actor.id)
    if (!ext) return
    const untilTick = this.world.tick + Math.max(2, Math.round(Math.max(0.2, durationSec) * HZ))
    const prev = ext.activeBuffs.get(buffCode)
    if (!prev || prev.untilTick < untilTick) {
      ext.activeBuffs.set(buffCode, {code: buffCode, untilTick, negative})
    }
  }

  emitUgcSound(rawPath: string, volume = 1, pitch = 1, wx?: number, wy?: number): void {
    const trimmed = rawPath.trim()
    if (!trimmed) return
    const now = this.world?.tick ?? 0
    this.recentSfx.push({
      seq: this.audioSeq++,
      key: trimmed,
      volume: Math.max(0.05, Math.min(1, volume)),
      pitch: Math.max(0.5, Math.min(2.0, pitch)),
      ...(wx !== undefined && wy !== undefined ? {x: this.toWorldX(wx), y: this.toWorldY(wy)} : {}),
      expireTick: now + 12,
    })
    if (this.recentSfx.length > 16) this.recentSfx.splice(0, this.recentSfx.length - 16)
  }

  snapshotSfx(): CampaignSfxEvent[] | undefined {
    if (!this.recentSfx.length) return undefined
    const now = this.world?.tick ?? 0
    for (let i = this.recentSfx.length - 1; i >= 0; i--) {
      if (this.recentSfx[i].expireTick < now) this.recentSfx.splice(i, 1)
    }
    if (!this.recentSfx.length) return undefined
    return this.recentSfx.map(({seq, key, x, y, volume, pitch}) => ({seq, key, x, y, volume, pitch}))
  }

  isMagicImmune(actor?: Actor | null): boolean {
    if (!actor || actor.hp <= 0) return false
    const ext = this.unitExtras.get(actor.id)
    if (!ext) return false
    if (ext.magicImmuneUntilTick > (this.world?.tick ?? 0)) return true
    if (ext.addedUnitTypes.has(26)) return true
    for (const [abCode, rank] of ext.abilities) {
      if (rank <= 0) continue
      const base = this.payload.abilities[abCode]?.baseRawcode ?? abCode
      if (base === 'Amim' || base === 'ACmi' || base === 'AImx') return true
    }
    return false
  }

  morphUnitForm(
    actor: Actor,
    abilityCode: string,
    altRawcode: string,
    durationSec: number,
    bonuses: {hpBonus?: number, atkBonus?: number, armorBonus?: number, speedMul?: number} = {},
  ): void {
    const ext = this.unitExtras.get(actor.id)
    if (!ext || actor.hp <= 0) return
    if (ext.activeMorph) this.revertUnitMorph(actor)
    const origRaw = actor.ugcRawcode ?? ext.rawcode
    const origKind = isWc3Kind(actor.kind) ? actor.kind : this.resolveBaseWc3Kind(origRaw)
    const origModel = actor.ugcModel
    const origIcon = actor.ugcIcon
    const origFlying = actor.flying
    const origScale = actor.scale

    const validAlt = altRawcode && (this.payload.units[altRawcode] || isWc3Kind('wc3_' + altRawcode))
      ? altRawcode
      : origRaw
    const altKind = this.resolveBaseWc3Kind(validAlt)
    const altBaseSpec = WC3_UNIT_SPECS[altKind]
    const altCustom = this.payload.units[validAlt]

    actor.kind = altKind
    actor.ugcRawcode = validAlt
    ext.rawcode = validAlt
    actor.ugcModel = altCustom?.modelPath ?? undefined
    if (altCustom?.iconPath) actor.ugcIcon = altCustom.iconPath
    if (altCustom?.moveType === 'fly' || altCustom?.moveType === 'hover') actor.flying = true
    else if (altCustom?.moveType) actor.flying = false
    else actor.flying = Boolean(altBaseSpec.flying)
    if (altCustom?.scale && altCustom.scale > 0) {
      const baseScale = altBaseSpec.modelScale || 1
      actor.scale = Math.max(0.35, Math.min(3.5, altCustom.scale / Math.max(0.4, baseScale)))
    }

    ext.activeMorph = {
      abilityCode,
      originalRawcode: origRaw,
      originalKind: origKind,
      originalModel: origModel,
      originalIcon: origIcon,
      originalFlying: origFlying,
      originalScale: origScale,
      altRawcode: validAlt,
      hpBonus: bonuses.hpBonus ?? 0,
      atkBonus: bonuses.atkBonus ?? 0,
      armorBonus: bonuses.armorBonus ?? 0,
      speedMul: bonuses.speedMul ?? 1,
      untilTick: durationSec > 0 ? this.world.tick + Math.max(1, Math.round(durationSec * HZ)) : 0,
    }
    this.world.invalidateIndex()
    this.recomputeUnitCombatDeltas(actor, ext)
  }

  revertUnitMorph(actor: Actor): void {
    const ext = this.unitExtras.get(actor.id)
    const m = ext?.activeMorph
    if (!ext || !m) return
    actor.kind = m.originalKind
    actor.ugcRawcode = m.originalRawcode
    ext.rawcode = m.originalRawcode
    actor.ugcModel = m.originalModel
    actor.ugcIcon = m.originalIcon
    actor.flying = m.originalFlying
    actor.scale = m.originalScale
    ext.activeMorph = undefined
    this.world.invalidateIndex()
    this.recomputeUnitCombatDeltas(actor, ext)
  }

  toggleManaShield(actor: Actor, abilityCode: string, rank: number, forceOff = false): boolean {
    const ext = this.unitExtras.get(actor.id)
    if (!ext) return false
    if (forceOff || ext.manaShield?.abilityCode === abilityCode) {
      ext.manaShield = undefined
      ext.activeBuffs.delete('BNms')
      return false
    }
    const aSpec = this.payload.abilities[abilityCode]
    const lvRec = aSpec?.levelData?.[rank]
    const rawA = lvRec?.dataA ?? aSpec?.dataA
    const rawB = lvRec?.dataB ?? aSpec?.dataB
    // Maps that explicitly zero both Nms1=0 & Nms2=0 use ANms as a pure JASS SPELL_EFFECT toggle button
    const isZeroedTriggerDummy = rawA === 0 && (rawB === 0 || rawB === undefined)
    const lvStats = this.resolveAbilityStats(abilityCode, rank)
    const dmgPerMana = isZeroedTriggerDummy ? 1.5 : (lvStats.dataA && lvStats.dataA > 0 ? lvStats.dataA : 1.5)
    const absorbRatio = isZeroedTriggerDummy ? 0 : (lvStats.dataB && lvStats.dataB > 0 ? Math.min(1, lvStats.dataB) : 1.0)
    ext.manaShield = {abilityCode, dmgPerMana, absorbRatio}
    this.applyUnitBuff(actor, lvStats.buffId || 'BNms', 3600, false)
    return true
  }

  absorbWithManaShield(actor: Actor, incomingDamage: number): number {
    if (incomingDamage <= 0 || actor.hp <= 0 || actor.energy <= 0) return incomingDamage
    const ext = this.unitExtras.get(actor.id)
    const ms = ext?.manaShield
    if (!ext || !ms || ms.absorbRatio <= 0 || ms.dmgPerMana <= 0) return incomingDamage
    const wantAbsorb = incomingDamage * ms.absorbRatio
    const maxAbsorb = actor.energy * ms.dmgPerMana
    const absorbed = Math.min(wantAbsorb, maxAbsorb)
    if (absorbed <= 0) return incomingDamage
    actor.energy = Math.max(0, actor.energy - absorbed / ms.dmgPerMana)
    if (actor.energy < 0.5) {
      ext.manaShield = undefined
      ext.activeBuffs.delete('BNms')
    }
    return Math.max(0, incomingDamage - absorbed)
  }

  hasUnitBuff(actorId: number | undefined, buffCode: string): boolean {
    if (actorId === undefined) return false
    const ext = this.unitExtras.get(actorId)
    if (!ext) return false
    const b = ext.activeBuffs.get(buffCode)
    if (!b) return false
    if (b.untilTick <= this.world.tick) {
      ext.activeBuffs.delete(buffCode)
      return false
    }
    return true
  }

  removeUnitBuffs(actor: Actor, removePositive: boolean, removeNegative: boolean): void {
    const ext = this.unitExtras.get(actor.id)
    if (!ext) return
    let changed = false
    for (const [code, b] of [...ext.activeBuffs.entries()]) {
      if ((b.negative && removeNegative) || (!b.negative && removePositive)) {
        ext.activeBuffs.delete(code)
        changed = true
      }
    }
    if (removePositive) {
      if (ext.tempBuffs.length > 0) {
        for (let i = ext.tempBuffs.length - 1; i >= 0; i--) {
          const tb = ext.tempBuffs[i]
          const neg = (tb.armorBonus ?? 0) < 0 || (tb.atkBonus ?? 0) < 0 || ((tb.speedMul ?? 1) < 1)
          if (!neg) { ext.tempBuffs.splice(i, 1); changed = true }
        }
      }
    }
    if (removeNegative) {
      actor.slowTicks = 0
      actor.rootTicks = 0
      for (let i = ext.tempBuffs.length - 1; i >= 0; i--) {
        const tb = ext.tempBuffs[i]
        const neg = (tb.armorBonus ?? 0) < 0 || (tb.atkBonus ?? 0) < 0 || ((tb.speedMul ?? 1) < 1)
        if (neg) { ext.tempBuffs.splice(i, 1); changed = true }
      }
    }
    if (changed) this.recomputeUnitCombatDeltas(actor, ext)
  }

  /** Dynamic radius propagation of WC3 hero/unit Auras (`AHad`, `AHab`, `AOae`/`AOr2`, `AUau`, `ACac`/`Aakb`, `AEar`, `AUav`, `AEah`) to nearby allies. */
  stepAuras(): void {
    const emitters: {
      actor: Actor
      baseCode: string
      buffCode: string
      radiusWorld: number
      rank: number
      dataA?: number
      dataB?: number
    }[] = []
    for (const u of this.world.actors) {
      if (u.hp <= 0 || u.hidden || u.resource) continue
      const ext = this.unitExtras.get(u.id)
      if (!ext) continue
      const wcOwner = this.teamToWc3(u.team)
      for (const [abCode, rank] of ext.abilities) {
        if (rank <= 0 || !this.isPlayerAbilityAvailable(wcOwner, abCode)) continue
        const lvStats = this.resolveAbilityStats(abCode, rank)
        const baseCode = lvStats.baseCode
        const defaultBuff = DEFAULT_AURA_BUFF_CODES[baseCode]
        if (!defaultBuff && !(PASSIVE_WC3_BASES.has(baseCode) && lvStats.buffId && (lvStats.area ?? 0) >= 250)) continue
        const buffCode = lvStats.buffId || defaultBuff || 'BHad'
        const rawArea = lvStats.area && lvStats.area > 0 ? lvStats.area : 900
        emitters.push({
          actor: u,
          baseCode,
          buffCode,
          radiusWorld: rawArea * WORLD_SCALE,
          rank,
          dataA: lvStats.dataA,
          dataB: lvStats.dataB,
        })
      }
    }
    if (!emitters.length) return
    for (const em of emitters) {
      const isNegativeAura = (em.dataA ?? 0) < 0
      for (const unit of this.world.actors) {
        if (unit.hp <= 0 || unit.hidden || unit.resource) continue
        if (isNegativeAura) {
          if (unit.invulnerable || D[unit.kind].building || !this.world.isEnemy(em.actor.team, unit.team)) continue
          if (detHypot(unit.x - em.actor.x, unit.y - em.actor.y) > em.radiusWorld) continue
          this.applyUnitBuff(unit, em.buffCode, 2.3, true)
          if (em.baseCode === 'AHad' || em.baseCode === 'ACav') {
            this.addTempBuff(unit, 'debuff_aura:AHad', 2.3, {armorBonus: Math.max(-200, em.dataA!)})
          } else if (em.baseCode === 'AUau' || em.baseCode === 'ACua' || em.baseCode === 'AOae' || em.baseCode === 'AOr2') {
            const spd = Math.max(0.35, 1 + em.dataA!)
            unit.slowTicks = Math.max(unit.slowTicks, Math.round(2.3 * HZ))
            this.addTempBuff(unit, 'debuff_aura:speed', 2.3, {speedMul: spd})
          } else if (em.baseCode === 'ACac' || em.baseCode === 'Aakb' || em.baseCode === 'AEar' || em.baseCode === 'ACat') {
            this.addTempBuff(unit, 'debuff_aura:atk', 2.3, {atkMul: Math.max(-0.8, em.dataA!)})
          }
          continue
        }
        if (!this.world.isAlly(em.actor.team, unit.team)) continue
        if (detHypot(unit.x - em.actor.x, unit.y - em.actor.y) > em.radiusWorld) continue
        this.applyUnitBuff(unit, em.buffCode, 2.3, false)
        if (unit.id === em.actor.id) {
          if (em.baseCode === 'AHab' || em.baseCode === 'ACba') {
            const mpRegen = em.dataA && em.dataA > 0 && em.dataA < 100 ? em.dataA : 0.75 * em.rank
            if (unit.maxEnergy > 0) unit.energy = Math.min(unit.maxEnergy, unit.energy + mpRegen)
          }
          continue
        }
        if (D[unit.kind].building) continue
        if (em.baseCode === 'AHad' || em.baseCode === 'ACav') {
          const arm = em.dataA && em.dataA > 0 && em.dataA <= 200 ? em.dataA : 1.5 * em.rank
          this.addTempBuff(unit, 'aura:AHad', 2.3, {armorBonus: arm})
        } else if (em.baseCode === 'AHab' || em.baseCode === 'ACba') {
          const mpRegen = em.dataA && em.dataA > 0 && em.dataA < 100 ? em.dataA : 0.75 * em.rank
          if (unit.maxEnergy > 0) unit.energy = Math.min(unit.maxEnergy, unit.energy + mpRegen)
        } else if (em.baseCode === 'AOae' || em.baseCode === 'AOr2' || em.baseCode === 'SCae') {
          const spd = em.dataA && em.dataA > 0 && em.dataA <= 2 ? 1 + em.dataA : 1 + 0.08 * em.rank
          this.addTempBuff(unit, 'aura:AOae', 2.3, {speedMul: spd})
        } else if (em.baseCode === 'AUau' || em.baseCode === 'ACua') {
          const spd = em.dataA && em.dataA > 0 && em.dataA <= 2 ? 1 + em.dataA : 1 + 0.06 * em.rank
          const regen = em.dataB && em.dataB > 0 && em.dataB < 200 ? em.dataB : 2 * em.rank
          unit.hp = Math.min(unit.maxHp, unit.hp + regen)
          this.addTempBuff(unit, 'aura:AUau', 2.3, {speedMul: spd})
        } else if (em.baseCode === 'ACac' || em.baseCode === 'Aakb' || em.baseCode === 'AEar' || em.baseCode === 'ACat') {
          const mul = em.dataA && em.dataA > 0 && em.dataA <= 5 ? em.dataA : 0.1 * em.rank
          this.addTempBuff(unit, 'aura:ACac', 2.3, {atkMul: mul})
        }
      }
    }
  }

  syncFogModifiersToWorld(): void {
    if (!this.world) return
    this.world.campaignReveals.length = 0
    for (const fm of this.fogModifiers.values()) {
      if (!fm.enabled || (fm.fogState !== 4 && fm.fogState !== 2)) continue
      this.world.campaignReveals.push({
        id: fm.id,
        x: fm.x,
        y: fm.y,
        r: fm.r,
        team: this.wc3ToTeam(fm.wcPlayer),
      })
    }
  }

  createDestructable(
    rawcode: string,
    wx: number,
    wy: number,
    dead = false,
    existingActor?: Actor,
  ): UgcDestructableInstance {
    if (!existingActor) {
      for (const prev of this.destructables.values()) {
        if (prev.rawcode === rawcode && Math.abs(prev.wx - wx) <= 4 && Math.abs(prev.wy - wy) <= 4) {
          return prev
        }
      }
    }
    const id = existingActor?.id ?? this.allocId()
    const dSpec = this.payload.destructables?.[rawcode]
    const isTree = Boolean(dSpec?.isTree || WC3_BASE_TREES.has(rawcode))
    const walkable = Boolean(dSpec?.walkable || rawcode === 'OTip' || rawcode === 'YTpb')
    const maxLife = Math.max(1, dSpec?.hp ?? (isTree ? 50 : 250))
    const x = existingActor ? existingActor.x : this.toWorldX(wx)
    const y = existingActor ? existingActor.y : this.toWorldY(wy)
    let actor = existingActor
    if (!actor && isTree && !dead && this.treeActorCount < 2400 && this.world) {
      actor = this.world.add('sc2_mineral', NEUTRAL_TEAM, {x, y})
      actor.hp = actor.maxHp = maxLife
      actor.resource = {
        id: actor.id,
        x,
        y,
        shape: 'scatter',
        role: 'secondary',
        appearance: 'tree',
        treeStyle: 'classic',
        capacity: maxLife,
        radius: 12,
      }
      this.treeActorCount++
    }
    const inst: UgcDestructableInstance = {
      id,
      rawcode,
      wx,
      wy,
      x,
      y,
      life: dead ? 0 : maxLife,
      maxLife,
      isTree,
      walkable,
      invulnerable: false,
      hidden: false,
      dead,
      actorId: actor?.id,
    }
    this.destructables.set(id, inst)
    return inst
  }

  killDestructable(id: number): void {
    const d = this.destructables.get(id)
    if (!d) {
      const legacy = this.world?.findAny(id)
      if (legacy && legacy.resource?.appearance === 'tree' && legacy.hp > 0) {
        legacy.hp = 0
        this.world.refresh()
      }
      return
    }
    if (d.dead || d.invulnerable) return
    d.dead = true
    d.life = 0
    if (d.actorId !== undefined) {
      const a = this.world.findAny(d.actorId)
      if (a && a.hp > 0) {
        a.hp = 0
        this.world.refresh()
      }
    }
    for (const trig of this.triggers.values()) {
      if (!trig.enabled || trig.destroyed) continue
      if (trig.bindings.some(b => b.kind === 'destructable_death' && b.destructableId === id)) {
        this.fireTrigger(trig, {dyingDestructableId: id, eventId: JASS_EVENT.WIDGET_DEATH})
      }
    }
  }

  removeDestructable(id: number): void {
    const d = this.destructables.get(id)
    if (!d) return
    if (d.actorId !== undefined) {
      const a = this.world.findAny(d.actorId)
      if (a) {
        a.hp = 0
        a.hidden = true
        this.world.refresh()
      }
    }
    this.destructables.delete(id)
  }

  restoreDestructable(id: number, life: number): void {
    const d = this.destructables.get(id)
    if (!d) return
    d.life = Math.max(1, Math.min(d.maxLife, life || d.maxLife))
    const wasDead = d.dead
    d.dead = false
    if (d.actorId !== undefined) {
      const a = this.actorRegistry.get(d.actorId) ?? this.world.actors.find(x => x.id === d.actorId)
      if (a) {
        a.hp = d.life
        a.hidden = d.hidden
        if (wasDead) this.world.refresh()
      }
    }
  }

  emitScriptSpecialEffect(modelPath: string, x: number, y: number, targetActor?: Actor): UgcSpecialEffect {
    const id = this.allocId()
    const vfxId = mapWc3EffectPathToSpellId(modelPath)
    const anchor = targetActor ?? this.world.actorsForTeam(0)[0] ?? this.world.actors[0]
    if (anchor && this.world) {
      this.scriptSpellEffects++
      this.world.emitSpell(anchor, vfxId, {x, y}, 0.85, targetActor ? 40 : 64, targetActor, 'cast', {x, y})
    }
    const fx: UgcSpecialEffect = {
      id,
      modelPath,
      vfxId,
      x,
      y,
      targetActorId: targetActor?.id,
    }
    this.specialEffects.set(id, fx)
    return fx
  }

  emitLightningPulse(ln: UgcLightning): void {
    if (ln.destroyed || !this.world) return
    const anchor = this.world.actorsForTeam(0)[0] ?? this.world.actors[0]
    if (!anchor) return
    const vfxId = ln.code === 'AFOD' || ln.code === 'DRAL' || ln.code === 'DRAB'
      ? 'AUdc'
      : ln.code === 'DRAM' || ln.code === 'MBUR' || ln.code === 'SPLK'
        ? 'ANdr'
        : ln.code === 'HWSB' || ln.code === 'HWPB'
          ? 'AOhw'
          : 'AOcl'
    this.world.emitSpell(anchor, vfxId, {x: ln.x2, y: ln.y2}, 0.55, 34, undefined, 'cast', {x: ln.x1, y: ln.y1})
  }

  /** Trigger passive Reincarnation (`AOre`, e.g. 许褚-重生 A01D) before death settles, covering both basic attacks and JASS UnitDamageTarget. */
  tryTriggerReincarnation(actor: Actor): boolean {
    const ext = this.unitExtras.get(actor.id)
    if (!ext) return false
    for (const [abCode, rank] of ext.abilities) {
      if (rank <= 0) continue
      const spec = this.payload.abilities[abCode]
      if ((spec?.baseRawcode ?? abCode) !== 'AOre') continue
      const cdKey = 'ugc:cast:' + abCode
      if ((actor.abilityCds.get(cdKey) ?? 0) <= 0) {
        actor.damage = 0
        actor.hp = actor.maxHp
        actor.energy = actor.maxEnergy
        actor.rootTicks = 0
        actor.abilityCds.set(cdKey, Math.max(60 * HZ, Math.round((spec?.cooldownSec ?? (240 - 30 * rank)) * HZ)))
        this.world.emitSpell(actor, 'AOre', actor, 1.4, 52, actor, 'cast', actor)
        return true
      }
    }
    return false
  }

  resolveItemActiveAbility(iSpec?: {usable?: boolean, powerup?: boolean, abilities?: readonly string[]}): string | undefined {
    if (!iSpec || (!iSpec.usable && !iSpec.powerup) || !iSpec.abilities?.length) return undefined
    for (const abId of iSpec.abilities) {
      const abSpec = this.payload.abilities[abId]
      const baseCode = abSpec?.baseRawcode ?? abId
      if (PASSIVE_ITEM_ABILITY_BASES.has(baseCode) || PASSIVE_WC3_BASES.has(baseCode)) continue
      return abId
    }
    return undefined
  }

  setHeroLevel(actor: Actor, newLevel: number): void {
    const ext = this.unitExtras.get(actor.id)
    if (!ext) return
    const clamped = Math.max(1, Math.min(this.payload.maxHeroLevel, Math.trunc(newLevel)))
    if (clamped === ext.level) return
    const diff = clamped - ext.level
    const custom = this.payload.units[ext.rawcode]
    const baseHero = isWc3Kind(actor.kind) ? WC3_UNIT_SPECS[actor.kind].heroAttributes : null
    const sp = custom?.strPlus ?? baseHero?.strPlus ?? 2.4
    const ap = custom?.agiPlus ?? baseHero?.agiPlus ?? 2.0
    const ip = custom?.intPlus ?? baseHero?.intPlus ?? 2.0
    ext.level = clamped
    if (diff > 0) {
      ext.skillPoints += diff
      ext.str = Math.round(ext.str + diff * sp)
      ext.agi = Math.round(ext.agi + diff * ap)
      ext.int = Math.round(ext.int + diff * ip)
      const hpGain = Math.round(diff * sp * 25)
      const mpGain = Math.round(diff * ip * 15)
      actor.maxHp += hpGain
      actor.hp = Math.min(actor.maxHp, actor.hp + hpGain)
      if (actor.maxEnergy > 0 || mpGain > 0) {
        actor.maxEnergy += mpGain
        actor.energy = Math.min(actor.maxEnergy, actor.energy + mpGain)
      }
      this.world.emit('ready', actor, undefined, 'impact', 'level_up')
      this.fireUnitEvent(actor, JASS_EVENT.PLAYER_HERO_LEVEL, JASS_EVENT.UNIT_HERO_LEVEL, {triggerUnitId: actor.id})
    }
    this.recomputeUnitCombatDeltas(actor, ext)
  }

  grantHeroXp(actor: Actor, amount: number): void {
    if (amount <= 0) return
    const ext = this.unitExtras.get(actor.id)
    if (!ext || !actor.hero || ext.level >= this.payload.maxHeroLevel) return
    ext.xp += Math.round(amount)
    // Standard WC3 XP curve: level L->L+1 requires 100*L + 100 incremental XP
    let targetLevel = ext.level
    while (targetLevel < this.payload.maxHeroLevel) {
      const needed = 100 * targetLevel * (targetLevel + 1)
      if (ext.xp < needed) break
      targetLevel++
    }
    if (targetLevel > ext.level) this.setHeroLevel(actor, targetLevel)
  }

  /** Award WC3 gold/lumber bounty & hero XP and fire DEATH triggers at most once per death lifecycle. */
  notifyUnitKilled(actor: Actor, killer?: Actor, fallbackKillerTeam?: number): void {
    const task = this.activeTasks.get(actor.id)
    if (task) {
      this.activeTasks.delete(actor.id)
      actor.ugcTask = undefined
      if (task.kind === 'construct' && !this.removedActorIds.has(actor.id)) {
        this.fireUnitEvent(actor, JASS_EVENT.PLAYER_UNIT_CONSTRUCT_CANCEL, JASS_EVENT.UNIT_CONSTRUCT_CANCEL, {
          triggerUnitId: actor.id,
          constructedUnitId: actor.id,
          triggerPlayerId: task.wcPlayer,
        })
      }
    }
    if (this.cargoOf.get(actor.id)?.size) {
      this.unloadTransport(actor, actor.x, actor.y)
    }
    const trId = this.transportOf.get(actor.id)
    if (trId !== undefined) {
      this.transportOf.delete(actor.id)
      this.cargoOf.get(trId)?.delete(actor.id)
    }
    if (this.removedActorIds.has(actor.id)) return
    const killerTeam = killer?.team ?? actor.lastHitTeam ?? fallbackKillerTeam ?? (actor.team === 1 ? 0 : 1)
    if (!this.bountyAwardedIds.has(actor.id) && !actor.resource && killerTeam >= 0 && killerTeam !== NEUTRAL_TEAM && this.world.isEnemy(killerTeam, actor.team)) {
      this.bountyAwardedIds.add(actor.id)
      const ext = this.unitExtras.get(actor.id)
      const uSpec = ext ? this.payload.units[ext.rawcode] : undefined
      const lv = ext?.level ?? 1
      let bounty = Math.max(15, lv * 22)
      if (uSpec?.bountyBase !== undefined) {
        const dice = Math.max(0, uSpec.bountyDice ?? 0)
        const sides = Math.max(1, uSpec.bountySides ?? 1)
        const roll = dice > 0 ? this.randInt(dice, dice * sides) : 0
        bounty = Math.max(0, uSpec.bountyBase + roll)
      }
      const woodBounty = Math.max(0, uSpec?.lumberBounty ?? 0)
      const xp = Math.max(35, lv * 48)
      this.world.money[killerTeam] = (this.world.money[killerTeam] ?? 0) + bounty
      if (woodBounty > 0) this.world.gas[killerTeam] = (this.world.gas[killerTeam] ?? 0) + woodBounty
      if (killerTeam !== 0 && this.world.isAlly(0, killerTeam)) {
        const heroNearby = this.world.actorsForTeam(0).some(h => h.hp > 0 && h.hero && detHypot(h.x - actor.x, h.y - actor.y) <= 950)
        if (heroNearby || bounty >= 250) {
          const share = bounty >= 400 ? bounty : Math.max(1, Math.round(bounty * 0.55))
          this.world.money[0] = (this.world.money[0] ?? 0) + share
          if (woodBounty > 0) this.world.gas[0] = (this.world.gas[0] ?? 0) + woodBounty
        }
      }
      for (const h of this.world.actors) {
        if (h.hp > 0 && h.hero && this.world.isAlly(h.team, killerTeam) && detHypot(h.x - actor.x, h.y - actor.y) <= 850) {
          this.grantHeroXp(h, xp)
        }
      }
    }
    if (!this.deathFiredIds.has(actor.id)) {
      this.deathFiredIds.add(actor.id)
      if (!actor.hero && !D[actor.kind].building && !actor.scIllusion && (actor.timedLifeMax ?? 0) === 0 && !actor.resource) {
        this.recordCorpse(actor.x, actor.y, actor.ugcRawcode ?? (actor.kind.startsWith('wc3_') ? actor.kind.slice(4) : 'hfoo'), actor.maxHp)
      }
      this.fireUnitEvent(actor, JASS_EVENT.PLAYER_UNIT_DEATH, JASS_EVENT.UNIT_DEATH, {
        dyingUnitId: actor.id,
        killingUnitId: killer?.id,
      })
    }
  }

  createItem(rawcode: string, wx: number, wy: number): UgcItemInstance {
    const id = this.allocId()
    const spec = this.payload.items[rawcode]
    const baseItem = Object.hasOwn(WC3_ITEMS, rawcode) ? WC3_ITEMS[rawcode] : undefined
    const inst: UgcItemInstance = {
      id,
      rawcode,
      name: spec?.name || baseItem?.name || rawcode,
      charges: spec?.charges ?? baseItem?.uses ?? 1,
      life: 75,
      x: this.toWorldX(wx),
      y: this.toWorldY(wy),
    }
    this.items.set(id, inst)
    return inst
  }

  giveItemToActor(actor: Actor, inst: UgcItemInstance, preferredSlot?: number): boolean {
    if (inst.removed) return false
    const ext = this.unitExtras.get(actor.id)
    if (!ext) return false
    const iSpec = this.payload.items[inst.rawcode]
    const baseItem = Object.hasOwn(WC3_ITEMS, inst.rawcode) ? WC3_ITEMS[inst.rawcode] : undefined
    if (iSpec?.powerup || baseItem?.powerup) {
      // Tomes / powerups trigger PICKUP_ITEM immediately and consume without occupying a bag slot
      inst.holderActorId = actor.id
      this.applyTomeBonus(actor, ext, inst.rawcode)
      this.fireUnitEvent(actor, JASS_EVENT.PLAYER_UNIT_PICKUP_ITEM, JASS_EVENT.UNIT_PICKUP_ITEM, {
        triggerUnitId: actor.id,
        manipulatedItemId: inst.id,
      })
      inst.removed = true
      this.items.delete(inst.id)
      return true
    }
    let slot = -1
    if (preferredSlot !== undefined && preferredSlot >= 0 && preferredSlot < 6 && ext.items[preferredSlot] === null) {
      slot = preferredSlot
    } else {
      slot = ext.items.findIndex(s => s === null)
    }
    if (slot < 0) return false
    if (inst.holderActorId !== undefined) {
      const prevExt = this.unitExtras.get(inst.holderActorId)
      if (prevExt) {
        const idx = prevExt.items.indexOf(inst.id)
        if (idx >= 0) prevExt.items[idx] = null
      }
    }
    ext.items[slot] = inst.id
    inst.holderActorId = actor.id
    this.recomputeUnitCombatDeltas(actor, ext)
    this.fireUnitEvent(actor, JASS_EVENT.PLAYER_UNIT_PICKUP_ITEM, JASS_EVENT.UNIT_PICKUP_ITEM, {
      triggerUnitId: actor.id,
      manipulatedItemId: inst.id,
    })
    return true
  }

  removeItemInstance(itemId: number): void {
    const inst = this.items.get(itemId)
    if (!inst) return
    inst.removed = true
    if (inst.holderActorId !== undefined) {
      const actor = this.world.findAny(inst.holderActorId)
      const ext = this.unitExtras.get(inst.holderActorId)
      if (ext) {
        const idx = ext.items.indexOf(itemId)
        if (idx >= 0) ext.items[idx] = null
        if (actor) this.recomputeUnitCombatDeltas(actor, ext)
      }
    }
    this.items.delete(itemId)
  }

  private applyTomeBonus(actor: Actor, ext: UgcUnitExtra, rawcode: string): void {
    const iSpec = this.payload.items[rawcode]
    let matchedData = false
    for (const abId of iSpec?.abilities ?? []) {
      const ab = this.payload.abilities[abId]
      const code = ab?.baseRawcode ?? abId
      const a = ab?.dataA ?? 0, b = ab?.dataB ?? 0, c = ab?.dataC ?? 0
      if (code === 'AIem') { this.grantHeroXp(actor, a > 0 ? a : 250); matchedData = true }
      else if (code === 'AIsm') { ext.str += Math.max(1, c || a); matchedData = true }
      else if (code === 'AIam') { ext.agi += Math.max(1, a); matchedData = true }
      else if (code === 'AIim') { ext.int += Math.max(1, b || a); matchedData = true }
      else if (code === 'AIxm') {
        ext.str += Math.max(1, c || a)
        ext.agi += Math.max(1, a)
        ext.int += Math.max(1, b || a)
        matchedData = true
      } else if (code === 'AImi') {
        ext.tomeHpBonus += a > 0 ? a : 100
        matchedData = true
      } else if (code === 'AIaa') {
        ext.tomeAtkBonus += a > 0 ? a : 3
        matchedData = true
      } else if (code === 'AIlu') {
        this.world.gas[actor.team] = (this.world.gas[actor.team] ?? 0) + Math.max(1, a || 1)
        matchedData = true
      } else if (code === 'AIgo') {
        this.world.money[actor.team] = (this.world.money[actor.team] ?? 0) + Math.max(100, a || 500)
        matchedData = true
      } else if (code === 'AIh1' || code === 'AIh2' || code === 'AIhx' || code === 'AIp1' || code === 'AIp2' || code === 'AIrl' || code === 'AIhe') {
        const defaultHeal = code === 'AIhx' ? 50 : code === 'AIh1' ? 250 : 500
        const heal = a > 0 ? a : defaultHeal
        actor.hp = Math.min(actor.maxHp, actor.hp + heal)
        this.world.emitSpell(actor, 'AHhb', actor, 0.7, 36, actor, 'hit', actor)
        matchedData = true
      } else if (code === 'AIp3' || code === 'AIm1' || code === 'AIm2' || code === 'AIpr' || code === 'AIma') {
        const manaGain = (b > 0 ? b : a > 0 ? a : 500)
        actor.energy = Math.min(actor.maxEnergy, actor.energy + manaGain)
        this.world.emitSpell(actor, 'Arpm', actor, 0.7, 36, actor, 'hit', actor)
        matchedData = true
      } else if (code === 'AIrr') {
        this.addTempBuff(actor, 'powerup:AIrr', 30, {atkMul: 1.0})
        this.world.emitSpell(actor, 'Ara2', actor, 1.0, 48, actor, 'cast', actor)
        matchedData = true
      } else if (code === 'AIda') {
        this.addTempBuff(actor, 'powerup:AIda', 30, {armorBonus: a > 0 ? a : 30})
        this.world.emitSpell(actor, 'AHds', actor, 1.0, 48, actor, 'cast', actor)
        matchedData = true
      } else if (code === 'APsa' || code === 'AIsa') {
        this.addTempBuff(actor, 'powerup:APsa', 30, {speedMul: 1.8})
        this.world.emitSpell(actor, 'Ablo', actor, 1.0, 48, actor, 'cast', actor)
        matchedData = true
      }
    }
    if (!matchedData && !(iSpec?.abilities?.length)) {
      if (rawcode === 'tstr' || rawcode === 'tst2') ext.str += rawcode === 'tst2' ? 2 : 1
      else if (rawcode === 'tdex' || rawcode === 'tdx2') ext.agi += rawcode === 'tdx2' ? 2 : 1
      else if (rawcode === 'tint' || rawcode === 'tin2') ext.int += rawcode === 'tin2' ? 2 : 1
      else if (rawcode === 'tkno' || rawcode === 'tpow') { ext.str += 1; ext.agi += 1; ext.int += 1 }
      else if (rawcode === 'manh') ext.tomeHpBonus += 100
      else if (rawcode === 'texp' || rawcode === 'tgxp') this.grantHeroXp(actor, rawcode === 'tgxp' ? 300 : 150)
      else if (rawcode === 'lmbr') this.world.gas[actor.team] = (this.world.gas[actor.team] ?? 0) + 1
      else if (rawcode === 'gold') this.world.money[actor.team] = (this.world.money[actor.team] ?? 0) + 800
    }
    this.recomputeUnitCombatDeltas(actor, ext)
  }

  fireTrigger(trig: UgcTrigger, ctx: JassEventContext): void {
    if (!trig.enabled || trig.destroyed || this.eventDepth > 8) return
    this.eventDepth++
    try {
      trig.evalCount++
      const fullCtx: JassEventContext = {...ctx, triggerId: trig.id}
      for (const condFn of trig.conditions) {
        if (!this.vm.evalCondition(condFn, fullCtx)) return
      }
      trig.execCount++
      for (const actFn of trig.actions) {
        this.vm.spawnAction(actFn, fullCtx, this.world.tick)
      }
    } finally {
      this.eventDepth--
    }
  }

  fireUnitEvent(actor: Actor, playerEventId: number, unitEventId: number, ctx: JassEventContext): void {
    if (this.eventDepth > 8) return
    const wcPlayer = this.teamToWc3(actor.team)
    const baseCtx: JassEventContext = {
      triggerPlayerId: wcPlayer,
      triggerUnitId: actor.id,
      ...ctx,
    }
    const matching: {trig: UgcTrigger, eventId: number}[] = []
    for (const trig of this.triggers.values()) {
      if (!trig.enabled || trig.destroyed) continue
      let matchedEventId: number | undefined
      for (const b of trig.bindings) {
        if (b.kind === 'player_unit' && b.eventId === playerEventId && b.wcPlayer === wcPlayer) {
          matchedEventId = playerEventId
          break
        }
        if (b.kind === 'unit' && b.eventId === unitEventId && b.actorId === actor.id) {
          matchedEventId = unitEventId
          break
        }
      }
      if (matchedEventId !== undefined) matching.push({trig, eventId: matchedEventId})
    }
    for (const m of matching) {
      this.fireTrigger(m.trig, {eventId: m.eventId, ...baseCtx})
    }
  }

  fireUnitDamagedEvent(target: Actor, damage: number, source?: Actor): void {
    if (damage <= 0 || this.eventDepth > 8) return
    const wcPlayer = this.teamToWc3(target.team)
    const ctx: JassEventContext = {
      eventId: JASS_EVENT.UNIT_DAMAGED,
      triggerPlayerId: wcPlayer,
      triggerUnitId: target.id,
      eventDamage: damage,
      damageSourceId: source?.id,
      attackerUnitId: source?.id,
      attackedUnitId: target.id,
    }
    const matching = [...this.triggers.values()].filter(trig =>
      trig.enabled && !trig.destroyed && trig.bindings.some(b =>
        (b.kind === 'unit' && b.eventId === JASS_EVENT.UNIT_DAMAGED && b.actorId === target.id) ||
        (b.kind === 'player_unit' && b.eventId === JASS_EVENT.UNIT_DAMAGED && b.wcPlayer === wcPlayer),
      ),
    )
    for (const trig of matching) {
      this.fireTrigger(trig, ctx)
    }
  }

  describeHeroView(actor: Actor, viewerTeam: number, base?: HeroView): HeroView | undefined {
    const ext = this.unitExtras.get(actor.id)
    if (!ext) return base
    const isOwn = actor.team === viewerTeam
    const isFriendlyShop = (ext.sellItems.length > 0 || ext.sellUnits.length > 0) &&
      (actor.team === 2 || this.world.isAlly(viewerTeam, actor.team))

    if (!isOwn && !isFriendlyShop) {
      const viewerWc = this.teamToWc3(viewerTeam)
      if (actor.team !== viewerTeam && actor.hero) {
        const hasOwnHero = this.world.actorsForTeam(viewerTeam).some(a => a.hp > 0 && !a.hidden && a.hero)
        const isStageSlot = actor.team === 2 || !hasOwnHero
        const canSelectHero = isStageSlot && (!hasOwnHero || (this.playerFoodCaps.get(viewerWc) ?? 0) < 5) &&
          [...this.triggers.values()].some(t => t.enabled && !t.destroyed &&
            t.bindings.some(b =>
              (b.kind === 'player_unit' && b.eventId === JASS_EVENT.PLAYER_UNIT_SELECTED && b.wcPlayer === viewerWc) ||
              (b.kind === 'unit' && b.eventId === JASS_EVENT.UNIT_SELECTED && b.actorId === actor.id),
            ))
        if (canSelectHero) {
          const heroLabel = actor.customName || D[actor.kind].name
          return {
            level: ext.level,
            actions: [{
              id: `ugc:pickhero:${actor.id}`,
              name: `选择 ${heroLabel} 出战`,
              description: '确认征召该英雄进入战场（也可直接在选将台双击英雄模型）',
              icon: actor.ugcIcon || ext.rawcode,
              targeting: 'instant',
              cost: 0,
              cd: 0,
            }],
          }
        }
      }
      return actor.hero ? {level: ext.level, actions: []} : base
    }

    const actions: HeroAction[] = []
    if (isFriendlyShop) {
      const viewerWc = this.teamToWc3(viewerTeam)
      const patronNear = this.hasShopPatronNearby(viewerTeam, actor)
      const foodCap = this.playerFoodCaps.get(viewerWc) ?? 100
      const foodUsed = this.getPlayerFoodUsed(viewerWc)
      for (const unitCode of ext.sellUnits.slice(0, 12)) {
        const uSpec = this.payload.units[unitCode]
        const gold = uSpec?.goldCost ?? 0
        const wood = uSpec?.lumberCost ?? 0
        const food = uSpec?.foodCost ?? (uSpec?.isHero ? 5 : 0)
        const taken = this.getPlayerTechMax(viewerWc, unitCode) === 0 ||
          (Boolean(uSpec?.isHero) && this.world.actors.some(a => a.hp > 0 && a.ugcRawcode === unitCode))
        const disabled = !patronNear
          ? '需己方小精灵或武将在旁'
          : taken
            ? '已被征召'
            : (food > 0 && foodCap === 0 && uSpec?.isHero)
              ? '已选定主将'
              : (food > 0 && foodCap > 0 && foodUsed + food > foodCap)
                ? '统御人口已满'
                : (this.world.money[viewerTeam] < gold ? '黄金不足' : (this.world.gas[viewerTeam] < wood ? '木材不足' : undefined))
        const costParts: string[] = []
        if (gold > 0) costParts.push(`${gold} 黄金`)
        if (wood > 0) costParts.push(`${wood} 木材`)
        actions.push({
          id: `ugc:buyunit:${actor.id}:${unitCode}`,
          name: uSpec?.name || unitCode,
          description: `${costParts.length ? costParts.join(' · ') + ' — ' : ''}征召「${uSpec?.name || unitCode}」出战`,
          icon: uSpec?.iconPath ? `${uSpec.iconPath}|${uSpec.baseRawcode || unitCode}` : (uSpec?.baseRawcode || unitCode),
          targeting: 'instant',
          cost: gold,
          cd: 0,
          disabled,
        })
      }
      const remSlots = Math.max(0, 12 - actions.length)
      for (const itemCode of ext.sellItems.slice(0, remSlots)) {
        const iSpec = this.payload.items[itemCode]
        const baseItem = Object.hasOwn(WC3_ITEMS, itemCode) ? WC3_ITEMS[itemCode] : undefined
        const gold = iSpec?.goldCost ?? baseItem?.cost ?? 100
        const wood = iSpec?.lumberCost ?? baseItem?.gas ?? 0
        actions.push({
          id: `ugc:buyitem:${actor.id}:${itemCode}`,
          name: iSpec?.name || baseItem?.name || itemCode,
          description: `${gold} 黄金${wood ? ` · ${wood} 木材` : ''} — ${iSpec?.description || baseItem?.name || '购买该装备至英雄背包'}`,
          icon: iSpec?.iconPath ? `${iSpec.iconPath}|${iSpec.baseRawcode || itemCode}` : (iSpec?.baseRawcode || itemCode),
          targeting: 'instant',
          cost: gold,
          cd: 0,
          disabled: !patronNear
            ? '需己方小精灵或武将在旁'
            : this.world.money[viewerTeam] < gold
              ? '黄金不足'
              : (this.world.gas[viewerTeam] < wood ? '木材不足' : undefined),
        })
      }
      return {actions}
    }

    // Own hero / unit custom skills + learn menu
    // Native WC3 ordering: active learned Q/W/E/R skills ALWAYS stay first so leveling up mid-fight never hijacks Q/W/E/R!
    const lockedInnateActions: HeroAction[] = []
    const orderedAbilities: [string, number][] = []
    const seenCast = new Set<string>()
    for (const hs of ext.heroSkills) {
      const r = ext.abilities.get(hs) ?? 0
      if (r > 0) {
        orderedAbilities.push([hs, r])
        seenCast.add(hs)
      }
    }
    for (const [abCode, rank] of ext.abilities) {
      if (!seenCast.has(abCode)) orderedAbilities.push([abCode, rank])
    }

    const ownerWc = this.teamToWc3(actor.team)
    const ownUnitSpec = this.payload.units[ext.rawcode]
    const ownGold = this.world.money[viewerTeam] ?? 0
    const ownWood = this.world.gas[viewerTeam] ?? 0
    const ownFoodCap = this.playerFoodCaps.get(ownerWc) ?? 100
    const ownFoodUsed = this.getPlayerFoodUsed(ownerWc)
    const activeTask = this.activeTasks.get(actor.id)

    if (activeTask) {
      const pct = Math.min(99, Math.max(1, Math.round((activeTask.progressTicks / Math.max(1, activeTask.totalTicks)) * 100)))
      const refundMul = activeTask.kind === 'construct' ? 0.75 : 1
      const refGold = Math.round(activeTask.goldSpent * refundMul)
      const refWood = Math.round(activeTask.woodSpent * refundMul)
      const refText = [refGold > 0 ? `${refGold} 黄金` : '', refWood > 0 ? `${refWood} 木材` : ''].filter(Boolean).join(' · ')
      actions.push({
        id: 'ugc:cancel',
        name: `取消${activeTask.label} (${pct}%)`,
        description: refText ? `中止当前进度并退还 ${refText}` : '中止当前建造或生产进度',
        icon: 'cancel',
        targeting: 'instant',
        aim: 'self',
        cost: 0,
        cd: 0,
      })
    }

    if (this.isTransportUnit(actor)) {
      const cargoCount = this.cargoOf.get(actor.id)?.size ?? 0
      actions.push({
        id: 'ugc:load',
        name: `装载单位 (${cargoCount}/8)`,
        description: '点选己方或盟友地面单位将其装入载具舱室',
        icon: 'Amed',
        targeting: 'unit',
        aim: 'ally',
        range: 180,
        cost: 0,
        cd: 0,
        disabled: cargoCount >= 8 ? '舱室已满' : undefined,
      })
      if (cargoCount > 0) {
        actions.push({
          id: 'ugc:unload',
          name: `卸载乘员 (${cargoCount})`,
          description: '在指定落点卸载舱内全部乘员',
          icon: 'Amed',
          targeting: 'point',
          aim: 'point',
          range: 180,
          cost: 0,
          cd: 0,
        })
      }
    }

    // Custom WC3 Builder / Tower / Structure Production & Tech Menus (`ubui`, `uupt`, `utra`, `ures`)
    if (!activeTask && ownUnitSpec?.buildUnits?.length) {
      for (const buildCode of ownUnitSpec.buildUnits) {
        const maxAllowed = this.getPlayerTechMax(ownerWc, buildCode)
        if (maxAllowed === 0) continue
        const bSpec = this.payload.units[buildCode]
        const gold = bSpec?.goldCost ?? 0
        const wood = bSpec?.lumberCost ?? 0
        const food = bSpec?.foodCost ?? 0
        const curCount = maxAllowed > 0 ? this.countPlayerUnitsOfCode(ownerWc, buildCode) : 0
        const missingReq = this.missingTechRequirement(ownerWc, bSpec?.requirements)
        const disabled = maxAllowed > 0 && curCount >= maxAllowed
          ? `已达建造上限 (${maxAllowed})`
          : missingReq
            ? missingReq
            : (food > 0 && ownFoodCap > 0 && ownFoodUsed + food > ownFoodCap)
              ? '人口上限已满'
              : ownGold < gold
                ? '黄金不足'
                : (ownWood < wood ? '木材不足' : undefined)
        const costLabel = [gold > 0 ? `${gold} 黄金` : '', wood > 0 ? `${wood} 木材` : ''].filter(Boolean).join(' · ')
        actions.push({
          id: `ugc:build:${buildCode}`,
          name: `建造 ${bSpec?.name || buildCode}`,
          description: `${costLabel ? costLabel + ' — ' : ''}${bSpec?.uberTip || bSpec?.tip || `在指定位置建造「${bSpec?.name || buildCode}」`}`,
          icon: bSpec?.iconPath ? `${bSpec.iconPath}|${bSpec.baseRawcode || buildCode}` : (bSpec?.baseRawcode || buildCode),
          targeting: 'point',
          aim: 'point',
          cost: gold,
          cd: 0,
          disabled,
        })
      }
    }

    if (!activeTask && ownUnitSpec?.upgradeUnits?.length) {
      for (const upCode of ownUnitSpec.upgradeUnits) {
        const maxAllowed = this.getPlayerTechMax(ownerWc, upCode)
        if (maxAllowed === 0) continue
        const uSpec = this.payload.units[upCode]
        const gold = uSpec?.goldCost ?? 0
        const wood = uSpec?.lumberCost ?? 0
        const curCount = maxAllowed > 0 ? this.countPlayerUnitsOfCode(ownerWc, upCode) : 0
        const missingReq = this.missingTechRequirement(ownerWc, uSpec?.requirements)
        const disabled = maxAllowed > 0 && curCount >= maxAllowed
          ? `已达数量上限 (${maxAllowed})`
          : missingReq
            ? missingReq
            : ownGold < gold
              ? '黄金不足'
              : (ownWood < wood ? '木材不足' : undefined)
        const costLabel = [gold > 0 ? `${gold} 黄金` : '', wood > 0 ? `${wood} 木材` : ''].filter(Boolean).join(' · ')
        actions.push({
          id: `ugc:upgrade:${upCode}`,
          name: `升级为 ${uSpec?.name || upCode}`,
          description: `${costLabel ? costLabel + ' — ' : ''}${uSpec?.uberTip || uSpec?.tip || `将该建筑原地升级为「${uSpec?.name || upCode}」`}`,
          icon: uSpec?.iconPath ? `${uSpec.iconPath}|${uSpec.baseRawcode || upCode}` : (uSpec?.baseRawcode || upCode),
          targeting: 'instant',
          aim: 'self',
          cost: gold,
          cd: 0,
          disabled,
        })
      }
    }

    if (!activeTask && ownUnitSpec?.trainUnits?.length) {
      for (const trCode of ownUnitSpec.trainUnits) {
        const maxAllowed = this.getPlayerTechMax(ownerWc, trCode)
        if (maxAllowed === 0) continue
        const tSpec = this.payload.units[trCode]
        const gold = tSpec?.goldCost ?? 0
        const wood = tSpec?.lumberCost ?? 0
        const food = tSpec?.foodCost ?? 0
        const curCount = maxAllowed > 0 ? this.countPlayerUnitsOfCode(ownerWc, trCode) : 0
        const missingReq = this.missingTechRequirement(ownerWc, tSpec?.requirements)
        const disabled = maxAllowed > 0 && curCount >= maxAllowed
          ? `已达训练上限 (${maxAllowed})`
          : missingReq
            ? missingReq
            : (food > 0 && ownFoodCap > 0 && ownFoodUsed + food > ownFoodCap)
              ? '人口上限已满'
              : ownGold < gold
                ? '黄金不足'
                : (ownWood < wood ? '木材不足' : undefined)
        const costLabel = [gold > 0 ? `${gold} 黄金` : '', wood > 0 ? `${wood} 木材` : ''].filter(Boolean).join(' · ')
        actions.push({
          id: `ugc:train:${trCode}`,
          name: `训练 ${tSpec?.name || trCode}`,
          description: `${costLabel ? costLabel + ' — ' : ''}${tSpec?.uberTip || tSpec?.tip || `征召「${tSpec?.name || trCode}」`}`,
          icon: tSpec?.iconPath ? `${tSpec.iconPath}|${tSpec.baseRawcode || trCode}` : (tSpec?.baseRawcode || trCode),
          targeting: 'instant',
          aim: 'self',
          cost: gold,
          cd: 0,
          disabled,
        })
      }
    }

    if (!activeTask && ownUnitSpec?.researches?.length) {
      for (const resCode of ownUnitSpec.researches) {
        const maxAllowed = this.getPlayerTechMax(ownerWc, resCode)
        if (maxAllowed === 0) continue
        const upSpec = this.payload.upgrades?.[resCode]
        const curLv = this.getPlayerTechCount(ownerWc, resCode)
        const maxLv = maxAllowed > 0 ? Math.min(maxAllowed, upSpec?.maxLevel ?? 1) : (upSpec?.maxLevel ?? 1)
        if (curLv >= maxLv) continue
        const gold = (upSpec?.goldBase ?? 50) + curLv * (upSpec?.goldInc ?? 0)
        const wood = (upSpec?.lumberBase ?? 0) + curLv * (upSpec?.lumberInc ?? 0)
        const missingReq = this.missingTechRequirement(ownerWc, upSpec?.requirements)
        const disabled = missingReq
          ? missingReq
          : ownGold < gold
            ? '黄金不足'
            : (ownWood < wood ? '木材不足' : undefined)
        const costLabel = [gold > 0 ? `${gold} 黄金` : '', wood > 0 ? `${wood} 木材` : ''].filter(Boolean).join(' · ')
        actions.push({
          id: `ugc:research:${resCode}`,
          name: upSpec?.tip || upSpec?.name || `研究 ${resCode}`,
          description: `${costLabel ? costLabel + ' — ' : ''}${upSpec?.uberTip || upSpec?.name || '研究该项科技升级'}`,
          icon: upSpec?.iconPath ? `${upSpec.iconPath}|${upSpec.baseRawcode || resCode}` : (upSpec?.baseRawcode || resCode),
          targeting: 'instant',
          aim: 'self',
          cost: gold,
          cd: 0,
          level: curLv + 1,
          disabled,
        })
      }
    }

    for (const [baseSkillCode, rank] of orderedAbilities) {
      if (rank <= 0 || baseSkillCode === 'Avul' || baseSkillCode === 'Aloc' || baseSkillCode === 'AInv') continue
      const abCode = this.resolveMorphedAbility(ext, baseSkillCode)
      if (!this.isPlayerAbilityAvailable(ownerWc, baseSkillCode) || !this.isPlayerAbilityAvailable(ownerWc, abCode)) continue
      const aSpec = this.payload.abilities[abCode]
      const lvStats = this.resolveAbilityStats(abCode, rank)
      const baseCode = lvStats.baseCode
      const baseAb = Object.hasOwn(WC3_ABILITIES, baseCode) ? WC3_ABILITIES[baseCode] : undefined
      if (isPassiveWc3AbilityBase(baseCode, aSpec)) continue

      // Spell Book (`Aspb`, e.g. 诸葛亮-天变 A088): expand sub-spells once reqLevel is met; keep locked preview after learn buttons!
      if (baseCode === 'Aspb') {
        const reqLv = aSpec?.reqLevel ?? 1
        const bookCdKey = 'ugc:cast:' + abCode
        const bookCdLeft = Math.ceil((actor.abilityCds.get(bookCdKey) ?? 0) / HZ)
        const subCodes = (aSpec?.spellList?.length
          ? aSpec.spellList
          : (abCode === 'A088' ? ['A089', 'A08B', 'A082'] : []))
          .filter(sc => this.isPlayerAbilityAvailable(ownerWc, sc))
        if (ext.level < reqLv || !subCodes.length) {
          lockedInnateActions.push({
            id: bookCdKey,
            name: aSpec?.name || '法术书',
            description: lvStats.uberTip || lvStats.tip || '开启法术书子技能',
            icon: aSpec?.iconPath ? `${aSpec.iconPath}|${baseCode}` : baseCode,
            targeting: 'instant',
            aim: 'self',
            cost: 0,
            cd: bookCdLeft,
            level: rank,
            disabled: ext.level < reqLv ? `需要英雄达到 ${reqLv} 级` : (bookCdLeft > 0 ? '冷却中' : undefined),
          })
        } else {
          for (const subCode of subCodes) {
            const subSpec = this.payload.abilities[subCode]
            const subStats = this.resolveAbilityStats(subCode, 1)
            const subBase = subStats.baseCode
            const subMana = subStats.manaCost ?? 0
            const subCdLeft = Math.max(bookCdLeft, Math.ceil((actor.abilityCds.get('ugc:cast:' + subCode) ?? 0) / HZ))
            actions.push({
              id: `ugc:cast:${subCode}`,
              name: subStats.tip || subSpec?.name || subCode,
              description: subStats.uberTip || lvStats.uberTip || '施放法术书技能',
              icon: subSpec?.iconPath ? `${subSpec.iconPath}|${subBase}` : (aSpec?.iconPath ? `${aSpec.iconPath}|${baseCode}` : subBase),
              targeting: 'instant',
              aim: 'self',
              cost: subMana,
              cd: subCdLeft,
              level: 1,
              disabled: subCdLeft > 0 ? '冷却中' : (actor.energy < subMana ? '法力不足' : undefined),
            })
          }
        }
        continue
      }

      const profile = resolveUgcSpellProfile({
        baseRawcode: baseCode,
        castRange: lvStats.castRange,
        area: lvStats.area,
      }, abCode)
      const isToggleActive = ext.manaShield?.abilityCode === abCode ||
        (ext.activeMorph?.abilityCode === abCode && ext.activeMorph.untilTick === 0)
      const mana = isToggleActive ? 0 : (lvStats.manaCost ?? 0)
      const isLearnedHeroSkill = ext.heroSkills.includes(baseSkillCode)
      const reqLv = !isLearnedHeroSkill ? (aSpec?.reqLevel ?? 1) : 1
      const cdTicks = isToggleActive ? 0 : Math.max(
        actor.abilityCds.get('ugc:cast:' + baseSkillCode) ?? 0,
        actor.abilityCds.get('ugc:cast:' + abCode) ?? 0,
      )
      const cdLeft = Math.ceil(cdTicks / HZ)
      const baseDisplayName = aSpec?.name || baseAb?.nameZh || abCode
      const castEntry: HeroAction = {
        id: 'ugc:cast:' + abCode,
        name: isToggleActive ? (lvStats.unTip || `取消${baseDisplayName}`) : baseDisplayName,
        description: lvStats.uberTip || lvStats.tip || '施放技能',
        icon: aSpec?.iconPath ? `${aSpec.iconPath}|${baseCode}` : baseCode,
        targeting: profile.targeting,
        aim: profile.aim,
        range: profile.rangeWorld,
        radius: profile.radiusWorld,
        cost: mana,
        cd: cdLeft,
        level: rank,
        disabled: ext.level < reqLv
          ? `需要英雄达到 ${reqLv} 级`
          : (cdLeft > 0 ? '冷却中' : (actor.energy < mana ? '法力不足' : undefined)),
      }
      if (!isLearnedHeroSkill && ext.level < reqLv) lockedInnateActions.push(castEntry)
      else actions.push(castEntry)
    }

    if (actor.hero && ext.skillPoints > 0) {
      for (const baseSkillCode of ext.heroSkills.slice(0, 5)) {
        if (!this.isPlayerAbilityAvailable(ownerWc, baseSkillCode)) continue
        const displayCode = this.resolveMorphedAbility(ext, baseSkillCode)
        const aSpec = this.payload.abilities[displayCode] ?? this.payload.abilities[baseSkillCode]
        const baseSpec = this.payload.abilities[baseSkillCode]
        const curRank = ext.abilities.get(baseSkillCode) ?? 0
        const nextStats = this.resolveAbilityStats(displayCode, curRank + 1)
        const baseCode = nextStats.baseCode
        const baseAb = Object.hasOwn(WC3_ABILITIES, baseCode) ? WC3_ABILITIES[baseCode] : undefined
        const maxLv = baseSpec?.levels ?? aSpec?.levels ?? baseAb?.levels ?? 4
        const baseReq = baseSpec?.reqLevel ?? aSpec?.reqLevel ?? baseAb?.reqLevel ?? 1
        const reqLv = baseReq + curRank * (baseReq >= 6 ? 5 : 2)
        if (curRank < maxLv) {
          actions.push({
            id: `ugc:learn:${baseSkillCode}`,
            name: `学习 ${aSpec?.name || baseAb?.nameZh || (baseCode === 'Aamk' ? '属性加成' : baseSkillCode)}`,
            description: nextStats.uberTip || nextStats.tip || aSpec?.uberTip || aSpec?.tip || '消耗 1 点技能点学习或升级该技能',
            icon: aSpec?.iconPath ? `${aSpec.iconPath}|${baseCode}` : baseCode,
            targeting: 'instant',
            cost: 0,
            cd: 0,
            level: curRank + 1,
            disabled: ext.level < reqLv ? `需要英雄达到 ${reqLv} 级` : undefined,
          })
        }
      }
    }

    actions.push(...lockedInnateActions)

    // Nearby ground loot pickup buttons (within 480 world units)
    const nearbyGround = [...this.items.values()]
      .filter(it => it.holderActorId === undefined && !it.removed && detHypot(it.x - actor.x, it.y - actor.y) <= 480)
      .sort((a, b) => detHypot(a.x - actor.x, a.y - actor.y) - detHypot(b.x - actor.x, b.y - actor.y))
      .slice(0, 2)
    for (const gIt of nearbyGround) {
      const iSpec = this.payload.items[gIt.rawcode]
      actions.push({
        id: `ugc:pickup:${gIt.id}`,
        name: `拾取 ${gIt.name}`,
        description: iSpec?.description || `走近并拾取地面战利品「${gIt.name}」`,
        icon: iSpec?.iconPath || gIt.rawcode,
        targeting: 'instant',
        cost: 0,
        cd: 0,
      })
    }

    const bagSlots: {id: string, charges: number}[] = []
    const inventory: string[] = []
    for (const itemId of ext.items) {
      if (itemId === null) continue
      const inst = this.items.get(itemId)
      if (!inst) continue
      const iSpec = this.payload.items[inst.rawcode]
      const iconKey = iSpec?.iconPath
        ? `${iSpec.iconPath}|${iSpec.baseRawcode || inst.rawcode}`
        : (iSpec?.baseRawcode || inst.rawcode)
      const slotIdx = bagSlots.length
      bagSlots.push({id: iconKey, charges: inst.charges})
      inventory.push(inst.name + (inst.charges > 1 ? ` ×${inst.charges}` : ''))
      const actAbCode = this.resolveItemActiveAbility(iSpec)
      if (actAbCode) {
        const actSpec = this.payload.abilities[actAbCode]
        const itemProfile = resolveUgcSpellProfile(actSpec, actAbCode)
        const itemMana = actSpec?.manaCost ?? 0
        const itemCdTicks = Math.max(
          actor.abilityCds.get('ugc:item:' + inst.id) ?? 0,
          actor.abilityCds.get('ugc:itemcode:' + inst.rawcode) ?? 0,
        )
        const itemCdSec = Math.ceil(itemCdTicks / HZ)
        const usesCharges = Boolean(iSpec?.perishable || (iSpec?.charges !== undefined && iSpec.charges > 0))
        const disabled = usesCharges && inst.charges <= 0
          ? '次数已用尽'
          : itemCdSec > 0
            ? '冷却中'
            : actor.energy < itemMana
              ? '法力不足'
              : undefined
        actions.push({
          id: `hero:use:${slotIdx}:${iconKey}`,
          name: `使用 ${inst.name}`,
          description: iSpec?.description || actSpec?.uberTip || inst.name,
          icon: iconKey,
          targeting: itemProfile.targeting,
          aim: itemProfile.aim,
          range: itemProfile.rangeWorld,
          radius: itemProfile.radiusWorld,
          cost: itemMana,
          cd: itemCdSec,
          disabled,
        })
      }
      actions.push({
        id: `ugc:drop:${slotIdx}`,
        name: `丢弃 ${inst.name}`,
        description: `将「${inst.name}」放到地面（可由货运马拾取或腾出合成栏位）`,
        icon: iconKey,
        targeting: 'instant',
        cost: 0,
        cd: 0,
      })
    }
    const bag = {capacity: 6, slots: bagSlots}

    if (!actor.hero) {
      if (!D[actor.kind].building && actions.length === 0 && inventory.length === 0) {
        const viewerWc = this.teamToWc3(viewerTeam)
        const foodCap = this.playerFoodCaps.get(viewerWc) ?? 100
        const hasOwnHero = this.world.actorsForTeam(viewerTeam).some(a => a.hp > 0 && !a.hidden && a.hero)
        if (!hasOwnHero && foodCap > 0) {
          const foodUsed = this.getPlayerFoodUsed(viewerWc)
          const neutralTeam = this.wc3ToTeam(WC3_PLAYER_NEUTRAL_PASSIVE)
          const nearbyTaverns = this.world.actorsForTeam(neutralTeam)
            .filter(t => {
              if (t.hp <= 0 || detHypot(t.x - actor.x, t.y - actor.y) > 210) return false
              const tExt = this.unitExtras.get(t.id)
              return Boolean(tExt?.sellUnits.some(c => this.payload.units[c]?.isHero))
            })
            .sort((a, b) => a.id - b.id)
          for (const tav of nearbyTaverns) {
            const tExt = this.unitExtras.get(tav.id)!
            const tavLabel = tav.customName || '酒馆'
            for (const unitCode of tExt.sellUnits) {
              const uSpec = this.payload.units[unitCode]
              const gold = uSpec?.goldCost ?? 0
              const wood = uSpec?.lumberCost ?? 0
              const food = uSpec?.foodCost ?? (uSpec?.isHero ? 5 : 0)
              const taken = this.getPlayerTechMax(viewerWc, unitCode) === 0 ||
                (Boolean(uSpec?.isHero) && this.world.actors.some(a => a.hp > 0 && a.ugcRawcode === unitCode))
              const disabled = taken
                ? '已被征召'
                : (food > 0 && foodUsed + food > foodCap)
                  ? '统御人口已满'
                  : (this.world.money[viewerTeam] < gold ? '黄金不足' : (this.world.gas[viewerTeam] < wood ? '木材不足' : undefined))
              const costParts: string[] = []
              if (gold > 0) costParts.push(`${gold} 黄金`)
              if (wood > 0) costParts.push(`${wood} 木材`)
              actions.push({
                id: `ugc:buyunit:${tav.id}:${unitCode}`,
                name: uSpec?.name || unitCode,
                description: `${costParts.length ? costParts.join(' · ') + ' — ' : ''}从「${tavLabel}」征召「${uSpec?.name || unitCode}」出战`,
                icon: uSpec?.iconPath ? `${uSpec.iconPath}|${uSpec.baseRawcode || unitCode}` : (uSpec?.baseRawcode || unitCode),
                targeting: 'instant',
                cost: gold,
                cd: 0,
                disabled,
              })
            }
          }
        }
      }
      return actions.length || inventory.length ? {actions, inventory, bag} : base
    }

    return {
      level: ext.level,
      xp: ext.xp,
      levelStartXp: 100 * (ext.level - 1) * ext.level,
      nextXp: 100 * ext.level * (ext.level + 1),
      points: ext.skillPoints,
      attributes: {
        strength: ext.str + ext.bonusStr,
        agility: ext.agi + ext.bonusAgi,
        intellect: ext.int + ext.bonusInt,
      },
      inventory,
      bag,
      actions,
    }
  }

  private cleanUiText(raw: string): string {
    return raw
      .replace(/\|[cC][0-9a-fA-F]{8}/g, '')
      .replace(/\|[rR]/g, '')
      .replace(/\|[nN]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
  }

  snapshotDialog(): Wc3UgcDialogView | undefined {
    for (const d of this.dialogs.values()) {
      if (d.visibleTo.has(this.humanWcPlayer) && d.buttons.length > 0) {
        return {
          id: d.id,
          title: this.cleanUiText(d.title) || '请选择游戏模式',
          buttons: d.buttons.map(b => ({id: b.id, label: this.cleanUiText(b.label) || b.label, hotkey: b.hotkey})),
        }
      }
    }
    return undefined
  }

  snapshotBoard(): Wc3UgcBoardView | undefined {
    for (const b of this.multiboards.values()) {
      if (!b.displayed || b.rows <= 0 || b.cols <= 0) continue
      const rows: {text: string, color?: string, icon?: string}[][] = []
      const rMax = Math.min(16, b.rows)
      const cMax = Math.min(8, b.cols)
      for (let r = 0; r < rMax; r++) {
        const row: {text: string, color?: string, icon?: string}[] = []
        for (let c = 0; c < cMax; c++) {
          const cell = b.cells.get(`${r}:${c}`)
          row.push(cell ? {...cell, text: this.cleanUiText(cell.text)} : {text: ''})
        }
        rows.push(row)
      }
      return {title: this.cleanUiText(b.title) || '战况统计', minimized: b.minimized, rows}
    }
    const preferredLbId = this.playerLeaderboards.get(this.humanWcPlayer)
    const candidateLbs: UgcLeaderboard[] = []
    if (preferredLbId !== undefined && this.leaderboards.has(preferredLbId)) {
      candidateLbs.push(this.leaderboards.get(preferredLbId)!)
    }
    for (const lb of this.leaderboards.values()) {
      if (!candidateLbs.includes(lb)) candidateLbs.push(lb)
    }
    for (const lb of candidateLbs) {
      if (!lb.displayed) continue
      const rows = lb.items.slice(0, 16).map(it => [
        {text: it.showLabel ? this.cleanUiText(it.label) : '', color: it.color},
        {text: it.showValue ? String(it.value) : '', color: it.valueColor},
      ])
      return {
        title: this.cleanUiText(lb.title) || '排行榜',
        minimized: false,
        rows: rows.length ? rows : [[{text: '等待开波'}, {text: '0'}]],
      }
    }
    return undefined
  }

  snapshotTimers(): CampaignTimerView[] {
    const out: CampaignTimerView[] = []
    for (const td of this.timerDialogs.values()) {
      if (!td.displayed) continue
      const t = this.timers.get(td.timerId)
      if (!t) continue
      const remTicks = t.running ? Math.max(0, t.dueTick - this.world.tick) : 0
      out.push({
        id: td.id,
        title: this.cleanUiText(td.title) || '下一波倒计时',
        remainingSec: Math.ceil(remTicks / HZ),
      })
    }
    return out
  }

  snapshotObjectives(): CampaignObjectiveView[] {
    const out: CampaignObjectiveView[] = []
    for (const q of this.quests.values()) {
      if (!q.required && out.length >= 3) continue
      out.push({
        id: q.id,
        title: this.cleanUiText(q.title),
        description: this.cleanUiText(q.description).slice(0, 100),
        primary: q.required,
        state: q.failed ? 'failed' : q.completed ? 'completed' : 'active',
      })
      if (out.length >= 4) break
    }
    return out
  }

  snapshotTextTags(): CampaignTextTagView[] {
    const out: CampaignTextTagView[] = []
    for (const tt of this.textTags.values()) {
      if (!tt.visible || !tt.text) continue
      const cleaned = this.cleanUiText(tt.text)
      if (cleaned) out.push({id: tt.id, text: cleaned, x: tt.x, y: tt.y, color: tt.color})
    }
    for (const it of this.items.values()) {
      if (it.holderActorId !== undefined || it.removed) continue
      out.push({
        id: 900_000 + it.id,
        text: `◆ ${this.cleanUiText(it.name)}`,
        x: it.x,
        y: it.y,
        color: '#fcd34d',
      })
      if (out.length >= 28) break
    }
    return out
  }

  rectContainsWorld(rect: UgcRect, x: number, y: number): boolean {
    const wx = this.toWc3X(x)
    const wy = this.toWc3Y(y)
    return wx >= rect.minX - 16 && wx <= rect.maxX + 16 && wy >= rect.minY - 16 && wy <= rect.maxY + 16
  }

  postMessage(text: string): void {
    const cleaned = this.cleanUiText(text)
    if (!cleaned) return
    this.latestBanner = {seq: ++this.bannerSeq, text: cleaned.slice(0, 110)}
    if (!this.outcome && /游戏取得.*胜利|恭喜.*通关/.test(cleaned)) {
      for (const q of this.quests.values()) {
        if (q.required) q.completed = true
      }
      this.outcome = 'victory'
    }
  }

  panPlayerCamera(wcPlayer: number, wx: number, wy: number, durationSec = 0): void {
    if (wcPlayer !== this.humanWcPlayer) return
    this.cameraControl.targetWx = wx
    this.cameraControl.targetWy = wy
    this.pendingCamera = {
      seq: ++this.cameraSeq,
      x: this.toWorldX(wx),
      y: this.toWorldY(wy),
      durationSec: Math.max(0, durationSec),
    }
  }

  setCameraLock(actorId: number | null, offsetX = 0, offsetY = 0, inheritOrientation = false): void {
    this.cameraControl.lockedUnitId = actorId
    this.cameraControl.offsetX = offsetX
    this.cameraControl.offsetY = offsetY
    this.cameraControl.inheritOrientation = inheritOrientation
    this.cameraControl.resetRequested = false
    this.cameraControl.dirty = true
  }

  setCameraField(fieldId: number, value: number, durationSec = 0, wcPlayer = this.humanWcPlayer): void {
    if (wcPlayer !== this.humanWcPlayer) return
    const c = this.cameraControl
    if (fieldId === 0) c.distance = Math.max(250, Math.min(5000, value))
    else if (fieldId === 1) c.farZ = Math.max(100, value)
    else if (fieldId === 2) c.aoaDeg = ((value % 360) + 360) % 360
    else if (fieldId === 3) c.fovDeg = Math.max(20, Math.min(120, value))
    else if (fieldId === 4) c.rollDeg = value
    else if (fieldId === 5) c.rotDeg = ((value % 360) + 360) % 360
    else if (fieldId === 6) c.zOffset = value
    c.durationSec = Math.max(0, durationSec)
    c.resetRequested = false
    c.dirty = true
  }

  getCameraField(fieldId: number): number {
    const c = this.cameraControl
    if (fieldId === 0) return c.distance
    if (fieldId === 1) return c.farZ
    if (fieldId === 2) return c.aoaDeg
    if (fieldId === 3) return c.fovDeg
    if (fieldId === 4) return c.rollDeg
    if (fieldId === 5) return c.rotDeg
    if (fieldId === 6) return c.zOffset
    return 1650
  }

  resetGameCamera(durationSec = 0, wcPlayer = this.humanWcPlayer): void {
    if (wcPlayer !== this.humanWcPlayer) return
    const c = this.cameraControl
    c.lockedUnitId = null
    c.offsetX = 0
    c.offsetY = 0
    c.inheritOrientation = false
    c.distance = 1650
    c.farZ = 5000
    c.aoaDeg = 304
    c.fovDeg = 70
    c.rollDeg = 0
    c.rotDeg = 90
    c.zOffset = 0
    c.durationSec = Math.max(0, durationSec)
    c.resetRequested = true
    c.dirty = true
  }

  resolveCameraTargetWc3(): {wx: number, wy: number, wz: number} {
    const c = this.cameraControl
    if (c.lockedUnitId !== null) {
      const u = this.findActor(c.lockedUnitId)
      if (u && u.hp > 0) {
        return {
          wx: this.toWc3X(u.x) + c.offsetX,
          wy: this.toWc3Y(u.y) + c.offsetY,
          wz: c.zOffset,
        }
      }
    }
    return {wx: c.targetWx, wy: c.targetWy, wz: c.zOffset}
  }

  resolveCameraEyeWc3(): {wx: number, wy: number, wz: number} {
    const t = this.resolveCameraTargetWc3()
    const c = this.cameraControl
    // WC3 AoA 304 deg = -56 deg depression -> elevation above ground = 360 - aoaDeg (or 56 deg)
    const depDeg = c.aoaDeg >= 180 ? 360 - c.aoaDeg : Math.max(10, c.aoaDeg)
    const depRad = (depDeg * DET_PI) / 180
    const rotRad = (c.rotDeg * DET_PI) / 180
    const horiz = c.distance * detCos(depRad)
    return {
      wx: t.wx - detCos(rotRad) * horiz,
      wy: t.wy - detSin(rotRad) * horiz,
      wz: t.wz + c.distance * detSin(depRad),
    }
  }

  snapshotCameraDirective(): CampaignCameraDirective | undefined {
    const c = this.cameraControl
    const pan = this.pendingCamera
    this.pendingCamera = undefined
    if (c.resetRequested) {
      c.resetRequested = false
      c.dirty = false
      return {
        seq: ++this.cameraSeq,
        x: pan ? pan.x : this.toWorldX(c.targetWx),
        y: pan ? pan.y : this.toWorldY(c.targetWy),
        durationSec: c.durationSec,
        reset: true,
      }
    }
    const locked = c.lockedUnitId !== null ? this.findActor(c.lockedUnitId) : undefined
    if (!pan && !c.dirty && !(locked && locked.hp > 0)) return undefined
    c.dirty = false
    let x = pan ? pan.x : this.toWorldX(c.targetWx)
    let y = pan ? pan.y : this.toWorldY(c.targetWy)
    let yawDeg = c.rotDeg
    if (locked && locked.hp > 0) {
      const wx = this.toWc3X(locked.x) + c.offsetX
      const wy = this.toWc3Y(locked.y) + c.offsetY
      c.targetWx = wx
      c.targetWy = wy
      x = this.toWorldX(wx)
      y = this.toWorldY(wy)
      if (c.inheritOrientation) {
        yawDeg = this.toWc3AngleDeg(locked.angle)
        c.rotDeg = yawDeg
      }
    }
    const pitchDeg = c.aoaDeg >= 180 ? Math.max(16, Math.min(78, 360 - c.aoaDeg)) : Math.max(16, Math.min(78, c.aoaDeg))
    const zoomFactor = Math.max(0.65, Math.min(2.4, 1650 / Math.max(400, c.distance)))
    const hasCustomAngleOrZoom = Math.abs(c.distance - 1650) > 5 || Math.abs(c.aoaDeg - 304) > 1 || Math.abs(yawDeg - 90) > 1
    return {
      seq: locked && locked.hp > 0 ? this.cameraSeq : ++this.cameraSeq,
      x,
      y,
      durationSec: pan ? pan.durationSec : c.durationSec,
      lockUnitId: locked && locked.hp > 0 ? locked.id : undefined,
      zoomFactor: hasCustomAngleOrZoom || locked ? zoomFactor : pan?.zoomFactor,
      pitchDeg: hasCustomAngleOrZoom ? pitchDeg : undefined,
      yawDeg: hasCustomAngleOrZoom || (locked && c.inheritOrientation) ? yawDeg : undefined,
    }
  }

  private static rgbHex(r255: number, g255: number, b255: number): string {
    const h = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')
    return `#${h(r255)}${h(g255)}${h(b255)}`
  }

  emitCineFilter(displayed: boolean): void {
    const f = this.cineFilter
    f.displayed = displayed
    if (!displayed) {
      this.latestFade = {seq: ++this.fadeSeq, alpha: 0, durationSec: 0}
      return
    }
    this.latestFade = {
      seq: ++this.fadeSeq,
      startColor: Wc3UgcRuntimeState.rgbHex(f.startR, f.startG, f.startB),
      startAlpha: Math.max(0, Math.min(1, f.startA / 255)),
      color: Wc3UgcRuntimeState.rgbHex(f.endR, f.endG, f.endB),
      alpha: Math.max(0, Math.min(1, f.endA / 255)),
      durationSec: Math.max(0, f.durationSec),
    }
  }

  /** WC3 `CinematicFadeBJ(fadetype, duration, tex, red%, green%, blue%, trans%)` (`0`=FADEOUT, `1`=FADEIN, `2`=FADEOUTIN). */
  emitCinematicFade(fadeType: number, durationSec: number, rPct: number, gPct: number, bPct: number, transPct: number): void {
    const col = Wc3UgcRuntimeState.rgbHex((rPct * 255) / 100, (gPct * 255) / 100, (bPct * 255) / 100)
    const maxAlpha = Math.max(0, Math.min(1, 1 - transPct / 100))
    if (fadeType === 0) {
      // Fade out to color
      this.latestFade = {seq: ++this.fadeSeq, startColor: col, startAlpha: 0, color: col, alpha: maxAlpha, durationSec: Math.max(0, durationSec)}
    } else if (fadeType === 1) {
      // Fade in from color to clear
      this.latestFade = {seq: ++this.fadeSeq, startColor: col, startAlpha: maxAlpha, color: col, alpha: 0, durationSec: Math.max(0, durationSec)}
    } else {
      // Fade out and back in
      this.latestFade = {seq: ++this.fadeSeq, startColor: col, startAlpha: maxAlpha * 0.65, color: col, alpha: 0, durationSec: Math.max(0, durationSec)}
    }
  }

  actorDistanceWc3(a: Actor, b: Actor): number {
    return detHypot(a.x - b.x, a.y - b.y) / WORLD_SCALE
  }

  rawcodeIntOf(actor: Actor): number {
    const code = actor.ugcRawcode ?? (actor.kind.startsWith('wc3_') ? actor.kind.slice(4) : 'hfoo')
    return fourccToInt(code)
  }

  /** Read actual W3E ground tile rawcode at WC3 coordinates `(wx, wy)` (128 WC3 units per tile vertex). */
  getTerrainTypeAt(wx: number, wy: number): string {
    const {ox, oy} = this.payload.transform
    const gx = Math.max(0, Math.min(this.terrainPointCols - 1, Math.round((wx - ox) / 128)))
    const gy = Math.max(0, Math.min(this.terrainPointRows - 1, Math.round((wy - oy) / 128)))
    const idx = this.terrainTiles[gy * this.terrainPointCols + gx] ?? 0
    return this.terrainPalette[idx] ?? 'Ldrt'
  }

  /** Dynamically mutate W3E ground tile rawcode across `area` (`1` = 1x1, `2` = 3x3, ...) with circle (`shape=0`) or square (`shape=1`). */
  setTerrainTypeAt(wx: number, wy: number, code: string, area = 1, shape = 0): void {
    if (!code || code.length !== 4) return
    let pIdx = this.terrainPalette.indexOf(code)
    if (pIdx < 0) {
      this.terrainPalette.push(code)
      pIdx = this.terrainPalette.length - 1
    }
    const {ox, oy} = this.payload.transform
    const cx = Math.round((wx - ox) / 128)
    const cy = Math.round((wy - oy) / 128)
    const rad = Math.max(0, Math.min(16, Math.floor(area) - 1))
    for (let dy = -rad; dy <= rad; dy++) {
      const py = cy + dy
      if (py < 0 || py >= this.terrainPointRows) continue
      for (let dx = -rad; dx <= rad; dx++) {
        if (shape === 0 && rad > 0 && dx * dx + dy * dy > rad * rad + 0.25) continue
        const px = cx + dx
        if (px < 0 || px >= this.terrainPointCols) continue
        this.terrainTiles[py * this.terrainPointCols + px] = pIdx
      }
    }
  }

  private pathCellKey(wx: number, wy: number, pathType: number): string {
    const {ox, oy} = this.payload.transform
    const cx = Math.floor((wx - ox) / 32)
    const cy = Math.floor((wy - oy) / 32)
    return `${cx}:${cy}:${pathType}`
  }

  /** Mutate runtime pathability (`flag=true` => pathable, `flag=false` => blocked) and sync live `world.nav` walk grid. */
  setTerrainPathableAt(wx: number, wy: number, pathType: number, flag: boolean, radiusWc3 = 32): void {
    const {ox, oy} = this.payload.transform
    const span = Math.max(0, Math.floor((radiusWc3 - 1) / 32))
    const baseCx = Math.floor((wx - ox) / 32)
    const baseCy = Math.floor((wy - oy) / 32)
    const types = pathType === 0 ? [0, 1, 2, 3] : [pathType]
    for (let dy = -span; dy <= span; dy++) {
      for (let dx = -span; dx <= span; dx++) {
        for (const t of types) {
          this.terrainPathOverrides.set(`${baseCx + dx}:${baseCy + dy}:${t}`, flag)
        }
      }
    }
    if ((pathType === 0 || pathType === 1) && this.world) {
      this.world.nav.setDynamicWalkable(this.toWorldX(wx), this.toWorldY(wy), Math.max(14, radiusWc3 * WORLD_SCALE), flag)
    }
  }

  /** Query WC3 `IsTerrainPathable` (`true` = BLOCKED / NOT pathable, `false` = clear / pathable). */
  isTerrainPathableAt(wx: number, wy: number, pathType: number): boolean {
    const ov = this.terrainPathOverrides.get(this.pathCellKey(wx, wy, pathType))
      ?? this.terrainPathOverrides.get(this.pathCellKey(wx, wy, 0))
    if (ov !== undefined) return !ov
    const b = this.wcBounds()
    if (wx < b.minX || wx > b.maxX || wy < b.minY || wy > b.maxY) return true
    if (pathType === 2) return false // PATHING_TYPE_FLYABILITY
    const p = {x: this.toWorldX(wx), y: this.toWorldY(wy)}
    return !this.world.nav.clear(p, p, [], 6)
  }

  /** Mutate WC3 elevator height (`1..3`) and perimeter wall walkability (`bj_ELEVATOR_WALL_TYPE_ALL=0, EAST=1, NORTH=2, SOUTH=3, WEST=4`). */
  setElevatorHeight(destId: number, height: number): void {
    const d = this.destructables.get(destId)
    if (!d) return
    d.elevatorHeight = Math.max(1, Math.min(3, Math.round(height)))
  }

  setElevatorWalls(destId: number, wallType: number, open: boolean): void {
    const d = this.destructables.get(destId)
    if (!d) return
    if (!d.elevatorWalls) d.elevatorWalls = {1: true, 2: true, 3: true, 4: true}
    const sides = wallType === 0 ? [1, 2, 3, 4] : [wallType]
    const offsets: Readonly<Record<number, readonly [number, number]>> = {
      1: [128, 0],   // EAST
      2: [0, 128],   // NORTH
      3: [0, -128],  // SOUTH
      4: [-128, 0],  // WEST
    }
    for (const s of sides) {
      d.elevatorWalls[s] = open
      const off = offsets[s]
      if (off) {
        this.setTerrainPathableAt(d.wx + off[0], d.wy + off[1], 1, open, 64)
      }
    }
  }

  normPreloadPath(filename: string): string {
    return filename.trim().replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase()
  }

  hydrateSavedPersistence(): void {
    if (this.payload.savedPreloadFiles) {
      for (const [k, v] of Object.entries(this.payload.savedPreloadFiles)) {
        this.preloadFiles.set(this.normPreloadPath(k), v)
      }
    }
    if (this.payload.savedGameCaches) {
      for (const [name, saved] of Object.entries(this.payload.savedGameCaches)) {
        let id = this.gameCacheByName.get(name)
        let gc = id !== undefined ? this.gameCaches.get(id) : undefined
        if (!gc) {
          id = this.allocId()
          gc = {name, ints: new Map(), reals: new Map(), bools: new Map(), strings: new Map(), units: new Map()}
          this.gameCaches.set(id, gc)
          this.gameCacheByName.set(name, id)
        }
        for (const [k, v] of Object.entries(saved.ints ?? {})) gc.ints.set(k, v)
        for (const [k, v] of Object.entries(saved.reals ?? {})) gc.reals.set(k, v)
        for (const [k, v] of Object.entries(saved.bools ?? {})) gc.bools.set(k, v)
        for (const [k, v] of Object.entries(saved.strings ?? {})) gc.strings.set(k, v)
      }
    }
  }

  takeDirtyGameCacheSnapshot(): Readonly<Record<string, {
    ints: Record<string, number>
    reals: Record<string, number>
    bools: Record<string, boolean>
    strings: Record<string, string>
  }>> | undefined {
    if (!this.gameCachesDirty) return undefined
    this.gameCachesDirty = false
    const out: Record<string, {
      ints: Record<string, number>
      reals: Record<string, number>
      bools: Record<string, boolean>
      strings: Record<string, string>
    }> = {}
    for (const gc of this.gameCaches.values()) {
      out[gc.name] = {
        ints: Object.fromEntries(gc.ints),
        reals: Object.fromEntries(gc.reals),
        bools: Object.fromEntries(gc.bools),
        strings: Object.fromEntries(gc.strings),
      }
    }
    return out
  }

  preloadGenClear(): void {
    this.preloadBuffer.length = 0
  }

  preloadLine(line: string): void {
    if (this.preloadBuffer.length < 512) this.preloadBuffer.push(line)
  }

  preloadGenEnd(filename: string): void {
    const key = this.normPreloadPath(filename || 'preload.txt')
    const body = [
      'function PreloadFiles takes nothing returns nothing',
      ...this.preloadBuffer.map(line => `  call Preload("${line}")`),
      'endfunction',
    ].join('\n')
    this.preloadFiles.set(key, body)
    const joined = this.preloadBuffer.join('\n')
    const codeMatch = /-load\s+[^\s"\\|]+/i.exec(joined)
    const loadCode = codeMatch?.[0]?.trim()
    this.latestPreloadSave = {
      seq: ++this.preloadSaveSeq,
      filename: filename || 'preload.txt',
      content: body,
      loadCode,
    }
    if (loadCode) {
      this.postMessage(`存档已生成 (${filename})：${loadCode}`)
    }
  }

  recordCorpse(x: number, y: number, rawcode: string, maxHp: number, durationSec = 60, dummyActorId?: number): UgcCorpseEntry {
    const tick = this.world?.tick ?? 0
    for (let i = this.corpses.length - 1; i >= 0; i--) {
      if (this.corpses[i].expireTick <= tick) this.corpses.splice(i, 1)
    }
    if (this.corpses.length >= 96) this.corpses.shift()
    const entry: UgcCorpseEntry = {
      id: this.allocId(),
      x,
      y,
      rawcode: rawcode && rawcode.length === 4 ? rawcode : 'hfoo',
      maxHp: Math.max(120, Math.round(maxHp || 420)),
      expireTick: tick + Math.max(5, Math.round(durationSec * HZ)),
      dummyActorId,
    }
    this.corpses.push(entry)
    return entry
  }

  consumeCorpsesNear(x: number, y: number, maxRangeWorld: number, maxCount: number): UgcCorpseEntry[] {
    const tick = this.world?.tick ?? 0
    const candidates = this.corpses
      .filter(c => c.expireTick > tick && detHypot(c.x - x, c.y - y) <= maxRangeWorld)
      .sort((a, b) => detHypot(a.x - x, a.y - y) - detHypot(b.x - x, b.y - y))
      .slice(0, Math.max(1, maxCount))
    for (const picked of candidates) {
      const idx = this.corpses.findIndex(c => c.id === picked.id)
      if (idx >= 0) this.corpses.splice(idx, 1)
      if (picked.dummyActorId !== undefined) {
        const dummy = this.findActor(picked.dummyActorId)
        if (dummy) {
          dummy.hp = 0
          dummy.hidden = true
          dummy.fatalDeathType = 'remove'
        }
        this.removedActorIds.add(picked.dummyActorId)
      }
    }
    return candidates
  }

  applyAirGroundPull(target: Actor, durSec: number, buffCode = 'Bens'): void {
    if (D[target.kind].building) return
    const ticks = Math.max(1, Math.round(durSec * HZ))
    target.rootTicks = Math.max(target.rootTicks, ticks)
    this.applyUnitBuff(target, buffCode, durSec, true)
    const ext = this.unitExtras.get(target.id)
    if (ext && (target.flying || ext.groundedWasFlying)) {
      ext.groundedWasFlying = true
      ext.groundedUntilTick = Math.max(ext.groundedUntilTick ?? 0, this.world.tick + ticks)
      target.flying = false
    }
  }

  endAirGroundPull(target: Actor, ext?: UgcUnitExtra): void {
    const e = ext ?? this.unitExtras.get(target.id)
    if (!e) return
    if (e.groundedWasFlying) {
      target.flying = true
      e.groundedWasFlying = false
    }
    e.groundedUntilTick = undefined
    e.activeBuffs.delete('Bens')
    e.activeBuffs.delete('Bweb')
  }

  applyCycloneLift(target: Actor, durSec: number, buffCode = 'Bcyc'): void {
    if (D[target.kind].building) return
    const ext = this.unitExtras.get(target.id)
    const ticks = Math.max(1, Math.round(durSec * HZ))
    if (ext) {
      if (ext.cycloneUntilTick === undefined) ext.cyclonePrevInvuln = target.invulnerable
      ext.cycloneUntilTick = Math.max(ext.cycloneUntilTick ?? 0, this.world.tick + ticks)
    }
    target.invulnerable = true
    target.paused = true
    target.rootTicks = Math.max(target.rootTicks, ticks)
    target.finish(true)
    this.applyUnitBuff(target, buffCode, durSec, true)
  }

  endCycloneLift(target: Actor, ext?: UgcUnitExtra): void {
    const e = ext ?? this.unitExtras.get(target.id)
    if (!e || e.cycloneUntilTick === undefined) return
    target.invulnerable = Boolean(e.cyclonePrevInvuln)
    target.paused = false
    target.rootTicks = 0
    e.cycloneUntilTick = undefined
    e.cyclonePrevInvuln = undefined
    e.activeBuffs.delete('Bcyc')
  }

  dispelUnitMagic(caster: Actor, target: Actor, summonDamage: number): boolean {
    const ext = this.unitExtras.get(target.id)
    if (!ext || D[target.kind].building) return false
    let changed = false
    if (ext.cycloneUntilTick !== undefined) {
      this.endCycloneLift(target, ext)
      changed = true
    }
    if (this.world.isAlly(caster.team, target.team)) {
      if (ext.groundedUntilTick !== undefined) {
        this.endAirGroundPull(target, ext)
        changed = true
      }
      if (target.rootTicks > 0 || target.slowTicks > 0) {
        target.rootTicks = 0
        target.slowTicks = 0
        changed = true
      }
      if ([...ext.activeBuffs.values()].some(b => b.negative)) changed = true
      this.removeUnitBuffs(target, false, true)
    } else if (this.world.isEnemy(caster.team, target.team)) {
      if ([...ext.activeBuffs.values()].some(b => !b.negative) || ext.tempBuffs.length > 0) changed = true
      this.removeUnitBuffs(target, true, false)
      target.stimTicks = 0
      if ((target.timedLifeMax ?? 0) > 0 && summonDamage > 0 && !this.isMagicImmune(target)) {
        const dmgFn = this.vm.natives.get('UnitDamageTarget')
        if (dmgFn) dmgFn([makeJassHandle('unit', caster.id), makeJassHandle('unit', target.id), summonDamage], this.vm)
        changed = true
      }
    }
    return changed
  }

  stealOrTransferBuff(caster: Actor, target: Actor): boolean {
    const tExt = this.unitExtras.get(target.id)
    if (!tExt || D[target.kind].building) return false
    const tick = this.world.tick
    if (this.world.isEnemy(caster.team, target.team)) {
      const posBuff = [...tExt.activeBuffs.values()].find(b => !b.negative && b.untilTick > tick)
      const posTempIdx = tExt.tempBuffs.findIndex(b =>
        b.untilTick > tick && ((b.atkBonus ?? 0) > 0 || (b.atkMul ?? 0) > 0 || (b.armorBonus ?? 0) > 0 || (b.speedMul ?? 1) > 1),
      )
      if (!posBuff && posTempIdx < 0) return false
      let recipient: Actor = caster
      for (const ally of this.world.actors) {
        if (ally.hp <= 0 || ally.hidden || ally.resource || D[ally.kind].building) continue
        if (!this.world.isAlly(caster.team, ally.team) || detHypot(ally.x - caster.x, ally.y - caster.y) > 260) continue
        const aExt = this.unitExtras.get(ally.id)
        if (posBuff && aExt && !aExt.activeBuffs.has(posBuff.code)) { recipient = ally; break }
      }
      const remSec = Math.max(2, ((posBuff?.untilTick ?? tExt.tempBuffs[posTempIdx]?.untilTick ?? (tick + 10 * HZ)) - tick) / HZ)
      if (posBuff) {
        tExt.activeBuffs.delete(posBuff.code)
        this.applyUnitBuff(recipient, posBuff.code, remSec, false)
      }
      if (posTempIdx >= 0) {
        const tb = tExt.tempBuffs.splice(posTempIdx, 1)[0]
        this.recomputeUnitCombatDeltas(target, tExt)
        this.addTempBuff(recipient, 'stolen:' + tb.id, remSec, {
          atkBonus: tb.atkBonus,
          atkMul: tb.atkMul,
          armorBonus: tb.armorBonus,
          speedMul: tb.speedMul,
          hpBonus: tb.hpBonus,
        }, posBuff?.code, false)
      }
      if (target.stimTicks > 0) {
        recipient.stimTicks = Math.max(recipient.stimTicks, target.stimTicks)
        target.stimTicks = 0
      }
      return true
    }

    const negBuff = [...tExt.activeBuffs.values()].find(b => b.negative && b.untilTick > tick)
    const hadDisable = target.rootTicks > 0 || target.slowTicks > 0 || tExt.groundedUntilTick !== undefined || tExt.cycloneUntilTick !== undefined
    if (!negBuff && !hadDisable) return false
    const remSec = negBuff ? Math.max(2, (negBuff.untilTick - tick) / HZ) : 4
    const wasRoot = target.rootTicks > 0 || tExt.groundedUntilTick !== undefined
    if (negBuff) tExt.activeBuffs.delete(negBuff.code)
    if (tExt.cycloneUntilTick !== undefined) this.endCycloneLift(target, tExt)
    if (tExt.groundedUntilTick !== undefined) this.endAirGroundPull(target, tExt)
    target.rootTicks = 0
    target.slowTicks = 0

    let enemyRecipient: Actor | undefined
    let bestD = 320
    for (const foe of this.world.actors) {
      if (foe.hp <= 0 || foe.hidden || foe.resource || foe.invulnerable || D[foe.kind].building) continue
      if (!this.world.isEnemy(caster.team, foe.team) || this.isMagicImmune(foe)) continue
      const d = detHypot(foe.x - target.x, foe.y - target.y)
      if (d < bestD) { bestD = d; enemyRecipient = foe }
    }
    if (enemyRecipient) {
      this.applyUnitBuff(enemyRecipient, negBuff?.code || 'Bslo', remSec, true)
      if (wasRoot) enemyRecipient.rootTicks = Math.max(enemyRecipient.rootTicks, Math.round(remSec * HZ))
      else enemyRecipient.slowTicks = Math.max(enemyRecipient.slowTicks, Math.round(remSec * HZ))
    }
    return true
  }

  decodeRawcode(val: JassValue): string {
    if (typeof val === 'number') return intToFourcc(val)
    if (typeof val === 'string' && val.length === 4) return val
    return 'hfoo'
  }

  /** Apply active `ANeg` Engineering Upgrade morphs (e.g. 诸葛亮 A07X/A080/A07Z morphing A083 -> A07R/A07I/A07M). */
  resolveMorphedAbility(ext: {abilities: Map<string, number>}, baseCode: string): string {
    let cur = baseCode
    for (const [negCode, rank] of ext.abilities) {
      if (rank <= 0) continue
      const spec = this.payload.abilities[negCode]
      if ((spec?.baseRawcode ?? negCode) !== 'ANeg' || !spec?.upgradeMap) continue
      const mapped = spec.upgradeMap[cur]
      if (mapped && mapped !== cur) cur = mapped
    }
    return cur
  }

  /** Reverse-map a morphed `ANeg` ability back to its learned base heroSkill when sharing rank & cooldown. */
  resolveBaseAbility(ext: {abilities: Map<string, number>, heroSkills?: readonly string[]}, castCode: string): string {
    if ((ext.abilities.get(castCode) ?? 0) > 0) return castCode
    for (const hs of ext.heroSkills ?? []) {
      if ((ext.abilities.get(hs) ?? 0) > 0 && this.resolveMorphedAbility(ext, hs) === castCode) {
        return hs
      }
    }
    for (const [owned, r] of ext.abilities) {
      if (r > 0 && this.resolveMorphedAbility(ext, owned) === castCode) return owned
    }
    return castCode
  }

  getAbilityLevel(
    ext: {abilities: Map<string, number>, activeBuffs?: Map<string, UgcActiveBuff>, heroSkills?: readonly string[]} | undefined,
    queryCode: string,
  ): number {
    if (!ext) return 0
    const direct = ext.abilities.get(queryCode) ?? 0
    if (direct > 0) return direct
    if (ext.activeBuffs) {
      const bf = ext.activeBuffs.get(queryCode)
      if (bf) {
        if (bf.untilTick > (this.world?.tick ?? 0)) return 1
        ext.activeBuffs.delete(queryCode)
      }
    }
    const base = this.resolveBaseAbility(ext, queryCode)
    return base !== queryCode ? (ext.abilities.get(base) ?? 0) : 0
  }
}

const DEFAULT_AURA_BUFF_CODES: Readonly<Record<string, string>> = {
  AHad: 'BHad', ACav: 'BHad',
  AHab: 'BHab', ACba: 'BHab',
  AOae: 'BOae', AOr2: 'BOae', SCae: 'BOae',
  AUau: 'BUau', ACua: 'BUau',
  ACac: 'BCac', Aakb: 'BCac',
  AEar: 'BEar', ACat: 'BEar',
  AUav: 'BUav', ACvp: 'BUav',
  AEah: 'BEah', ACah: 'BEah',
}

export const DEFAULT_SPELL_BUFF_CODES: Readonly<Record<string, {code: string, negative: boolean}>> = {
  AHds: {code: 'BHds', negative: false},
  AHav: {code: 'BHav', negative: false},
  AEme: {code: 'BEme', negative: false},
  AOwk: {code: 'BOwk', negative: false},
  ANwk: {code: 'BOwk', negative: false},
  Afzy: {code: 'Bfzy', negative: false},
  Absk: {code: 'Bbsk', negative: false},
  Ara2: {code: 'Broa', negative: false},
  Aroa: {code: 'Broa', negative: false},
  Ainf: {code: 'Binf', negative: false},
  AUfu: {code: 'BUfa', negative: false},
  Ablo: {code: 'Bblo', negative: false},
  ACbl: {code: 'Bblo', negative: false},
  Alsh: {code: 'Blsh', negative: false},
  Aivs: {code: 'Bivs', negative: false},
  AHtb: {code: 'BPSE', negative: true},
  ACtb: {code: 'BPSE', negative: true},
  AHtc: {code: 'BHtc', negative: true},
  ACtc: {code: 'BHtc', negative: true},
  AOws: {code: 'BPSE', negative: true},
  Awrs: {code: 'BPSE', negative: true},
  Awrg: {code: 'BPSE', negative: true},
  AUim: {code: 'BUim', negative: true},
  AUfn: {code: 'Bfro', negative: true},
  AHca: {code: 'Bfro', negative: true},
  AEsh: {code: 'BEsh', negative: true},
  AEpa: {code: 'Bpoi', negative: true},
  AEer: {code: 'BEer', negative: true},
  Aens: {code: 'Bens', negative: true},
  ACen: {code: 'Bens', negative: true},
  Aweb: {code: 'Bweb', negative: true},
  AOhx: {code: 'BOhx', negative: true},
  Aply: {code: 'Bply', negative: true},
  AUsl: {code: 'BUsl', negative: true},
  Acyc: {code: 'Bcyc', negative: true},
  AIcy: {code: 'Bcyc', negative: true},
  Amls: {code: 'Bmls', negative: true},
  Afae: {code: 'Bfae', negative: true},
  Acri: {code: 'Bcri', negative: true},
  Acrs: {code: 'Bcrs', negative: true},
  Aprg: {code: 'Bprg', negative: true},
  Acdh: {code: 'Bclf', negative: true},
  ANsi: {code: 'BNsi', negative: true},
}

function mapWc3EffectPathToSpellId(modelPath: string): string {
  const p = modelPath.toLowerCase()
  if (/frost|ice|blizzard|freezing|cold/.test(p)) return 'AUfn'
  if (/lightning|thunder|bolt|purge|manaflare|manaburn/.test(p)) return 'AOcl'
  if (/infernal|meteor|starfall/.test(p)) return 'AUin'
  if (/fire|flame|lava|immolat|incinerate|doom|phoenix|breathoffire/.test(p)) return 'AHfs'
  if (/holy|heal|revive|resurrect|tranquil|rejuvenat|tome|levelup|awaken/.test(p)) return 'AHhb'
  if (/shield|devotion|divine|avatar|innerfire/.test(p)) return 'AHds'
  if (/roar|battle|howl|drum|bloodlust/.test(p)) return 'Ara2'
  if (/blink|teleport|mass|windwalk|mirror|charm/.test(p)) return 'AEbl'
  if (/tornado|cyclone|whirlwind|bladestorm/.test(p)) return 'ANto'
  if (/stomp|quake|warstomp|impale|thunderclap|dust|rock|slam/.test(p)) return 'AHtc'
  if (/poison|acid|plague|venom|disease|carrion|swarm|locust/.test(p)) return 'AEsh'
  if (/death|dark|blood|stampede|undead|coil|animate|skull|demon/.test(p)) return 'AUdc'
  return 'AHhb'
}

const PASSIVE_ITEM_ABILITY_BASES = new Set([
  'AIat', 'AIt6', 'AIt9', 'AItc', 'AItf', 'AItg', 'AIth', 'AIti', 'AItj', 'AItk', 'AItl', 'AItn', 'AItx',
  'AIde', 'AId1', 'AId2', 'AId3', 'AId4', 'AId5', 'AId7', 'AId8', 'AId0',
  'AIml', 'AIlf', 'AIl1', 'AIl2', 'AImm', 'AImz', 'AImv',
  'AIab', 'AIa1', 'AIa3', 'AIa4', 'AIa6', 'AIaz',
  'AIs1', 'AIs3', 'AIs4', 'AIs6', 'AIi1', 'AIi3', 'AIi4', 'AIi6',
  'AIx1', 'AIx2', 'AIx3', 'AIx4', 'AIx5',
  'AIsx', 'AIas', 'AIms', 'Arel', 'AIrm', 'AIsr', 'AIdd', 'Afbk',
  'AIfb', 'AIll', 'AIob', 'AIcb', 'AIgd', 'AIzb', 'AIpb', 'AIlb', 'AIsb',
])

const STOCK_NEUTRAL_BUILDINGS = new Set([
  'nwgt', 'ntav', 'ngme', 'nmer', 'nmrk', 'ngad', 'nfoh', 'nmoo', 'ngol', 'ndfl', 'nshp', 'nten', 'ncop', 'ncp2', 'ncp3',
])

const PASSIVE_WC3_BASES = new Set([
  'AInv', 'Aloc', 'Avul', 'Asph', 'ANeg', 'Apiv', 'Agho',
  'Aneu', 'Asid', 'Asud', 'Apit', 'Ahrp', 'Arpb', 'Arep', 'Ahar', 'Ahrl', 'Aion',
  'Aamk', 'AOcr', 'ACct', 'AEev', 'ACev', 'AHbh', 'ACbh', 'AHad', 'AHab', 'AOae', 'AOr2', 'AOre',
  'AUau', 'AUav', 'AEah', 'AEar', 'AOac', 'ANpi', 'ANic', 'ANth', 'AUts', 'Apxf',
  'ACua', 'ACba', 'ACav', 'ACat', 'ACvp', 'ACah', 'ACmi', 'Amim', 'ACm2', 'ACm3', 'ACrk',
  'ACac', 'AEsb', 'ANca', 'ANdb', 'Aakb', 'Aegr', 'Agyb', 'Aliq', 'Amgl', 'Amgr',
  'Assk', 'Awar', 'Acef', 'Aspo', 'Apoi', 'Afr2', 'Afra', 'Alit', 'Abof', 'Aphx', 'Acpf', 'Apsh', 'Aeth', 'ANef', 'Aexh',
  'Asal', 'Aroc', 'Abds', 'Adts', 'ANbh', 'ANb2', 'Aven', 'Aasl',
  'AIat', 'AIde', 'AIml', 'AImm', 'AIab', 'Arel', 'AIhe', 'AIas', 'AIsr', 'AIdd',
])

const UNIT_TARGET_WC3_BASES = new Set([
  'AHtb', 'ACtb', 'AEsh', 'AHhb', 'AOhw', 'ANhw', 'AUdc', 'AUfn', 'AOcl', 'ACcl',
  'ANht', 'ANso', 'ANfd', 'AHbn', 'AUsl', 'AEer', 'ANfb', 'ANch', 'Achd', 'ACch', 'Apos', 'ANtm',
  'AEmb', 'AHdr', 'ANdr', 'AOhx', 'Aply', 'Acyc', 'ACcy', 'AIcy', 'Aens', 'ACen', 'Aweb', 'Acrs', 'Acri', 'Afae', 'Afod', 'AIfz', 'Amls',
  'Aprg', 'Asps', 'Aadm', 'AHfa', 'AHca', 'AEpa', 'Ablo', 'Alsh', 'AUfu', 'Ainf',
])

const POINT_TARGET_WC3_BASES = new Set([
  'AOsh', 'AUcs', 'AUim', 'ANbf', 'ANcf', 'Acdh', 'ANcs', 'AEbl', 'AIbk', 'AHmt',
  'AHbz', 'AHfs', 'ANrf', 'ACrf', 'ANsi', 'AUdd', 'AUin', 'ANvc', 'AOeq', 'ANst', 'ANhs', 'AEst',
  'AIsw', 'AIhw', 'ANto', 'Arsp', 'AOsw', 'Ahwd', 'Asta', 'Aeye', 'AIpm', 'Adis', 'Adsm', 'AIdi', 'AIfg',
])

const INSTANT_WC3_BASES = new Set([
  'AHtc', 'ACtc', 'AOws', 'Awrs', 'Awrg', 'AEfk', 'Awrh', 'AOww',
  'AHav', 'AHds', 'Absk', 'Afzy', 'AEme', 'Abrf', 'Arav', 'Amrf', 'Arob', 'ANcr', 'ANms', 'ACmf',
  'AOwk', 'ANwk', 'Ashm', 'Aivs', 'AOmi', 'AEtq', 'AEsf', 'AUls',
  'Aroa', 'Ara2', 'Atau', 'ANta', 'AHwe', 'ANsg', 'ANsq', 'ANsw', 'Arsg', 'Aesr', 'AEfn', 'AOsf', 'Arai', 'AIrd', 'AUan', 'AUdp', 'Aspb',
  'AIh1', 'AIh2', 'AIhx', 'AIrl', 'AIpr', 'AIm1', 'AIv1', 'AIsa', 'APsa', 'AIda', 'AIdb', 'AIrr', 'AIp1', 'AIp3',
])

const DEFAULT_WC3_CAST_RANGE: Readonly<Record<string, number>> = {
  AOcl: 700, ACcl: 700, AHtb: 600, ACtb: 600, AEsh: 600, AUdc: 600, AUfn: 700,
  AHhb: 800, AOhw: 700, ANhw: 700, AEmb: 550, AEer: 600, AOhx: 550, Aply: 500, Acyc: 600, ACcy: 600, AIcy: 600,
  Afod: 650, AIfz: 650, Amls: 550, Aprg: 550, Asps: 700, Aadm: 500, Aens: 500, ACen: 500, Aweb: 400,
  ANdr: 550, AUsl: 650, Afae: 650, ANch: 550, Achd: 550, ACch: 550, Apos: 350, ANtm: 800,
  AHfa: 600, AHca: 600, AEpa: 600, Ablo: 600, Alsh: 600, AUfu: 600, Ainf: 600,
  AOsh: 700, AUcs: 700, AUim: 700, ANbf: 650, ANcf: 650, Acdh: 650, ANcs: 700, AEbl: 900, AIbk: 950, AHmt: 99999,
  AHbz: 800, AHfs: 800, ANrf: 800, ACrf: 800, ANsi: 700, AUdd: 800, AUin: 800, AOeq: 750, ANst: 800,
  AIsw: 550, AIhw: 550, ANto: 650, Arsp: 650, AOsw: 500, Ahwd: 500, Asta: 500, Aeye: 500, AIpm: 400, Adis: 650, Adsm: 650, AIdi: 650, AIfg: 650, AEst: 600,
}

const VFX_ID_FALLBACK: Readonly<Record<string, string>> = {
  ACcl: 'AOcl', ACtb: 'AHtb', ANhw: 'AOhw', Awrg: 'AUfn', Awrs: 'AOws',
  Awrh: 'AOws', AIsw: 'ANto', Arsp: 'ANto', AIhw: 'Ahwd', ANcs: 'Aroc', Afod: 'AUdc', AIfz: 'AUdc',
  AIpm: 'Asta', Aspb: 'AEtq', AIbk: 'AEbl', AIcy: 'Acyc', Aprg: 'Apg2', AIdi: 'Adis', AIfg: 'Aclf',
  AHca: 'AUfn', AEpa: 'AEsh', Arsg: 'ANsg', Aesr: 'AEfn', ANcf: 'ANbf', Acdh: 'Aclf',
  AIh1: 'AHhb', AIh2: 'AHhb', AIhx: 'AHhb', AIrl: 'AHhb', AIdb: 'AHhb', AIp1: 'AHhb',
  AIpr: 'Arpm', AIm1: 'Arpm', AIp3: 'Arpm', AIv1: 'Aivs', AIsa: 'Ablo', APsa: 'Ablo', AIda: 'AHds', AIrr: 'Ara2',
}

export type UgcSpellProfile = {
  readonly baseCode: string
  readonly targeting: 'unit' | 'point' | 'instant'
  readonly aim: 'ally' | 'either' | 'point' | 'self'
  readonly rangeWc3: number
  readonly rangeWorld?: number
  readonly radiusWorld?: number
  readonly vfxId: string
}

export function resolveUgcSpellProfile(
  aSpec: {baseRawcode?: string, castRange?: number, area?: number} | undefined,
  abCode: string,
): UgcSpellProfile {
  const baseCode = aSpec?.baseRawcode ?? abCode
  const baseAb = Object.hasOwn(WC3_ABILITIES, baseCode) ? WC3_ABILITIES[baseCode] : undefined
  let targeting: 'unit' | 'point' | 'instant'
  if (INSTANT_WC3_BASES.has(baseCode)) targeting = 'instant'
  else if (UNIT_TARGET_WC3_BASES.has(baseCode)) targeting = 'unit'
  else if (POINT_TARGET_WC3_BASES.has(baseCode)) targeting = 'point'
  else {
    const rawR = aSpec?.castRange ?? baseAb?.levelStats[0]?.castRange ?? 0
    targeting = rawR > 0 ? 'point' : 'instant'
  }
  const rawRange = aSpec?.castRange ?? baseAb?.levelStats[0]?.castRange ?? DEFAULT_WC3_CAST_RANGE[baseCode] ?? 0
  const rangeWc3 = targeting === 'instant' ? 0 : Math.max(rawRange, targeting === 'unit' || targeting === 'point' ? 500 : 0)
  const rawArea = aSpec?.area ?? baseAb?.levelStats[0]?.area ?? 0
  const allyHeal = baseCode === 'AHhb' || baseCode === 'AOhw' || baseCode === 'ANhw' ||
    baseCode === 'Ablo' || baseCode === 'AUfu' || baseCode === 'Ainf'
  return {
    baseCode,
    targeting,
    aim: targeting === 'unit' ? (allyHeal ? 'ally' : 'either') : targeting === 'point' ? 'point' : 'self',
    rangeWc3,
    rangeWorld: rangeWc3 > 0 ? rangeWc3 * WORLD_SCALE : undefined,
    radiusWorld: rawArea > 0 ? rawArea * WORLD_SCALE : undefined,
    vfxId: VFX_ID_FALLBACK[baseCode] ?? baseCode,
  }
}

function isPassiveWc3AbilityBase(
  baseCode: string,
  aSpec?: {manaCost?: number, cooldownSec?: number, castRange?: number},
): boolean {
  if (PASSIVE_WC3_BASES.has(baseCode)) return true
  if (
    aSpec &&
    !aSpec.manaCost &&
    !aSpec.cooldownSec &&
    !aSpec.castRange &&
    baseCode !== 'ANcl'
  ) {
    return PASSIVE_WC3_BASES.has(baseCode)
  }
  return false
}
