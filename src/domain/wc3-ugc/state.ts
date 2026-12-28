import {DET_PI, detCos, detHypot, detSin} from '../../units/det-math.ts'
import {WC3_ABILITIES, WC3_ITEMS, WC3_UNIT_SPECS, isWc3Kind, type Wc3Kind} from '../../units/wc3-catalog.ts'
import type {HeroAction, HeroView} from '../../units/sc-hero-catalog.ts'
import type {Actor} from '../actor.ts'
import {
  D,
  HZ,
  type CampaignCameraDirective,
  type CampaignObjectiveView,
  type CampaignPingView,
  type CampaignTextTagView,
  type CampaignTimerView,
  type Pos,
  type Wc3UgcBoardView,
  type Wc3UgcDialogView,
  type Wc3UgcPayload,
} from '../shared.ts'
import type {World} from '../world.ts'
import {JASS_EVENT, WC3_PLAYER_NEUTRAL_AGGRESSIVE, WC3_PLAYER_NEUTRAL_PASSIVE} from './constants.ts'
import {fourccToInt, intToFourcc, makeJassHandle, type JassHandle, type JassValue} from './jass-ast.ts'
import type {JassEventContext, JassVm} from './jass-vm.ts'

const WORLD_SCALE = 3 / 8

/** Bijective 16-slot mapping: WC3 Player(0..15) <-> Faultline Team(0..15). */
const WC3_TO_TEAM = [0, 3, 4, 5, 6, 7, 8, 10, 11, 1, 12, 13, 9, 14, 15, 2] as const
const TEAM_TO_WC3 = [0, 9, 15, 1, 2, 3, 4, 5, 6, 12, 7, 8, 10, 11, 13, 14] as const

export function wc3PlayerToTeam(wcPlayer: number): number {
  if (wcPlayer < 0 || wcPlayer >= WC3_TO_TEAM.length) return 2
  return WC3_TO_TEAM[wcPlayer]
}

export function teamToWc3Player(team: number): number {
  if (team < 0 || team >= TEAM_TO_WC3.length) return WC3_PLAYER_NEUTRAL_PASSIVE
  return TEAM_TO_WC3[team]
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

export type UgcQuest = {
  readonly id: number
  title: string
  description: string
  required: boolean
  completed: boolean
  failed: boolean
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
  removed?: boolean
  dropCooldownUntil?: number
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
  readonly abilities: Map<string, number>
  readonly heroSkills: string[]
  readonly items: (number | null)[]
  readonly sellItems: string[]
  readonly sellUnits: string[]
}

export type UgcTriggerBinding =
  | {kind: 'player_unit', eventId: number, wcPlayer: number}
  | {kind: 'unit', eventId: number, actorId: number}
  | {kind: 'timer_periodic', dueTick: number, periodTicks: number}
  | {kind: 'timer_single', dueTick: number, fired?: boolean}
  | {kind: 'timer_expire', timerId: number}
  | {kind: 'enter_region', regionId: number}
  | {kind: 'unit_in_range', centerActorId: number, radiusWorld: number, insideActors: Set<number>}
  | {kind: 'chat', wcPlayer: number, match: string, exact: boolean}
  | {kind: 'dialog', dialogId: number}
  | {kind: 'dialog_button', buttonId: number}
  | {kind: 'player_event', eventId: number, wcPlayer: number}

export type UgcTrigger = {
  readonly id: number
  enabled: boolean
  destroyed: boolean
  execCount: number
  readonly conditions: string[]
  readonly actions: string[]
  readonly bindings: UgcTriggerBinding[]
}

export class Wc3UgcRuntimeState {
  world!: World
  readonly vm: JassVm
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
  readonly quests = new Map<number, UgcQuest>()
  readonly textTags = new Map<number, UgcTextTag>()
  readonly triggers = new Map<number, UgcTrigger>()
  readonly boolExprs = new Map<number, string>()
  readonly hashtables = new Map<number, Map<string, JassValue>>()
  readonly items = new Map<number, UgcItemInstance>()
  readonly unitExtras = new Map<number, UgcUnitExtra>()
  readonly actorRegistry = new Map<number, Actor>()
  readonly removedActorIds = new Set<number>()
  readonly bountyAwardedIds = new Set<number>()
  readonly deathFiredIds = new Set<number>()
  readonly cameraSetups = new Map<number, {wx: number, wy: number, dist?: number}>()

  readonly playerNames = new Map<number, string>()
  readonly playerControllers = new Map<number, number>()
  readonly playerSlotStates = new Map<number, number>()
  readonly playerForces = new Map<number, number>()
  readonly playerFoodCaps = new Map<number, number>()
  readonly playerHandicapXp = new Map<number, number>()
  readonly playerHandicapHp = new Map<number, number>()
  readonly playerStarts = new Map<number, {wx: number, wy: number}>()
  readonly randomDist: {id: number, weight: number}[] = []

  readonly pings: (CampaignPingView & {untilTick: number})[] = []
  pendingCamera?: CampaignCameraDirective
  private cameraSeq = 1
  private bannerSeq = 1
  scriptSpellEffects = 0
  latestBanner?: {seq: number, text: string}
  outcome?: 'victory' | 'defeat'
  bossActorId?: number

  constructor(readonly payload: Wc3UgcPayload, vm: JassVm) {
    this.vm = vm
    for (let p = 0; p < 16; p++) {
      this.playerNames.set(p, p === 12 ? '中立敌对' : p === 15 ? '中立被动' : `玩家 ${p + 1}`)
      this.playerControllers.set(p, p === 0 ? 0 : 1) // 0=USER, 1=COMPUTER in common.j
      this.playerSlotStates.set(p, p === 0 ? 1 : 0) // 1=PLAYING, 0=EMPTY
      this.playerForces.set(p, p < 9 ? 0 : 1)
      this.playerFoodCaps.set(p, 0)
      this.playerHandicapXp.set(p, 100)
      this.playerHandicapHp.set(p, 1)
    }
    for (const slot of payload.players) {
      this.playerNames.set(slot.id, slot.name)
      // w3i controller: 1=User, 2=Computer -> common.j: 0=USER, 1=COMPUTER
      const ctrl = slot.controller === 1 ? 0 : slot.controller === 2 ? 1 : 3
      this.playerControllers.set(slot.id, ctrl)
      // Single-player host puts Player(0) and all Computer slots in PLAYING state; other human slots start EMPTY so RPG wave scalers count 1 human player accurately!
      this.playerSlotStates.set(slot.id, slot.id === 0 || ctrl === 1 ? 1 : 0)
      this.playerForces.set(slot.id, slot.force)
      this.playerStarts.set(slot.id, {
        wx: this.toWc3X(slot.startX),
        wy: this.toWc3Y(slot.startY),
      })
    }
  }

  allocId(): number { return ++this.nextHandle }

  /** Lookup living OR recently-dead actor (unless explicitly RemoveUnit'd) so DEATH & ReviveHero triggers work. */
  findActor(id?: number): Actor | undefined {
    if (id === undefined || id <= 0 || this.removedActorIds.has(id)) return undefined
    return this.world.findAny(id) ?? this.actorRegistry.get(id)
  }

  setPlayerHandicap(wcPlayer: number, fraction: number): void {
    const next = Math.max(0.1, Math.min(5, fraction))
    const prev = this.playerHandicapHp.get(wcPlayer) ?? 1
    this.playerHandicapHp.set(wcPlayer, next)
    if (Math.abs(next - prev) < 0.001) return
    const ratio = next / prev
    const team = wc3PlayerToTeam(wcPlayer)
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
      const ta = wc3PlayerToTeam(a)
      for (let b = 0; b < 16; b++) {
        if (a === b) continue
        const tb = wc3PlayerToTeam(b)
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
    const direct = 'wc3_' + rawcode
    if (isWc3Kind(direct)) return direct
    const spec = this.payload.units[rawcode]
    if (spec) {
      const base = 'wc3_' + spec.baseRawcode
      if (isWc3Kind(base)) return base
    }
    const lead = rawcode[0] ?? 'h'
    if (lead >= 'A' && lead <= 'Z') return 'wc3_Hpal'
    return 'wc3_hfoo'
  }

  spawnUnit(wcPlayer: number, rawcode: string, wx: number, wy: number, facingDeg = 270): Actor {
    const baseKind = this.resolveBaseWc3Kind(rawcode)
    const baseSpec = WC3_UNIT_SPECS[baseKind]
    const custom = this.payload.units[rawcode]
    const team = wc3PlayerToTeam(wcPlayer)
    const pos = this.findClearSpawn({x: this.toWorldX(wx), y: this.toWorldY(wy)}, D[baseKind].r, custom?.isBuilding ?? baseSpec.building)
    const actor = this.world.add(baseKind, team, pos)
    const rad = this.toWorldAngle(facingDeg)
    actor.angle = rad
    actor.hullAngle = rad
    actor.ugcRawcode = rawcode

    const isHero = custom?.isHero ?? baseSpec.hero
    actor.hero = isHero

    if (custom?.name) actor.customName = custom.name
    if (custom?.modelPath) actor.ugcModel = custom.modelPath
    if (custom?.iconPath) actor.ugcIcon = custom.iconPath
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
    if (custom?.speed && custom.speed > 0 && baseSpec.speed > 0) {
      actor.speedBonus = Math.max(0.25, Math.min(3.0, (custom.speed * WORLD_SCALE) / baseSpec.speed))
    }
    if (custom?.invulnerable) actor.invulnerable = true
    if (custom?.locust) {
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
      abilities: new Map(),
      heroSkills: [...(custom?.heroAbilities ?? [])],
      items: [null, null, null, null, null, null],
      sellItems: [...(custom?.sellItems ?? [])],
      sellUnits: [...(custom?.sellUnits ?? [])],
    }
    for (const ab of custom?.abilities ?? []) extra.abilities.set(ab, 1)
    this.actorRegistry.set(actor.id, actor)
    this.unitExtras.set(actor.id, extra)
    this.recomputeUnitCombatDeltas(actor, extra)

    // Auto-detect primary defending objective (e.g. Kongming 诸葛亮 on allied computer slot) for HUD BossBar
    if (
      this.bossActorId === undefined &&
      wcPlayer !== 0 &&
      wcPlayer !== WC3_PLAYER_NEUTRAL_PASSIVE &&
      this.playerForces.get(wcPlayer) === this.playerForces.get(0) &&
      (actor.maxHp >= 4000 || /孔明|诸葛亮|基地|剑阁/.test(actor.customName ?? ''))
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
    const baseAtk = baseSpec?.weapons[0]?.minDamage ?? D[actor.kind].damage ?? 10
    const baseArm = baseSpec?.armor ?? 0

    let bStr = 0, bAgi = 0, bInt = 0
    let bHp = ext.tomeHpBonus
    let bMp = 0
    let bAtk = ext.tomeAtkBonus
    let bArm = 0
    let bRegen = Math.max(0, custom?.hpRegen ?? 0)
    let critMultGain = 0

    // Passive hero & unit abilities (`Aamk` attr bonus, `AOcr` crit, `AHad` armor, `AUau`/`Arel`/`AIhe` regen, `AIml` HP, `AIde` armor, `AIat` atk)
    for (const [abCode, rank] of ext.abilities) {
      if (rank <= 0) continue
      const aSpec = this.payload.abilities[abCode]
      const baseCode = aSpec?.baseRawcode ?? abCode
      if (baseCode === 'Aamk') {
        const perLv = aSpec?.dataA && aSpec.dataA > 0 ? aSpec.dataA : 3
        bStr += perLv * rank
        bAgi += perLv * rank
        bInt += perLv * rank
      } else if (baseCode === 'AOcr' || baseCode === 'ACct') {
        const chance = Math.min(100, (aSpec?.dataA ?? 15) + (rank - 1) * 5)
        const mult = Math.max(1.5, (aSpec?.dataB ?? 2) + (rank - 1) * 0.4)
        critMultGain = Math.max(critMultGain, (chance / 100) * (mult - 1))
      } else if (baseCode === 'AHad') {
        bArm += rank * 2
      } else if (baseCode === 'AUau') {
        bRegen += rank * 3
      } else if (baseCode === 'Arel') {
        bRegen += (aSpec?.dataA ?? 5) * rank
      } else if (baseCode === 'AIhe') {
        const healAmt = aSpec?.dataA ?? 500
        const cool = Math.max(1, aSpec?.cooldownSec ?? 18)
        bRegen += healAmt / cool
      } else if (baseCode === 'AIml') {
        bHp += (aSpec?.dataA ?? 0) * rank
      } else if (baseCode === 'AIde') {
        bArm += (aSpec?.dataA ?? 0) * rank
      } else if (baseCode === 'AIat') {
        bAtk += (aSpec?.dataA ?? 0) * rank
      }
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

    let targetArmor = (custom?.armor ?? baseArm) + bArm
    if (actor.hero) {
      targetArmor += Math.floor(Math.max(0, effAgi - 15) * 0.2)
    }

    actor.ugcAttackDelta = Math.round(targetAtk - baseAtk)
    actor.ugcArmorDelta = Math.round(targetArmor - baseArm)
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
    if (this.removedActorIds.has(actor.id)) return
    const killerTeam = killer?.team ?? actor.lastHitTeam ?? fallbackKillerTeam ?? (actor.team === 1 ? 0 : 1)
    if (!this.bountyAwardedIds.has(actor.id) && !actor.resource && this.world.isEnemy(0, actor.team)) {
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
      if (killerTeam === 0 || this.world.isAlly(0, killerTeam)) {
        const share = killerTeam === 0 || bounty >= 400 ? bounty : Math.max(1, Math.round(bounty * 0.75))
        this.world.money[0] = (this.world.money[0] ?? 0) + share
        if (woodBounty > 0) this.world.gas[0] = (this.world.gas[0] ?? 0) + woodBounty
      }
      for (const h of this.world.actors) {
        if (h.hp > 0 && h.hero && this.world.isAlly(h.team, killerTeam) && detHypot(h.x - actor.x, h.y - actor.y) <= 850) {
          this.grantHeroXp(h, xp)
        }
      }
    }
    if (!this.deathFiredIds.has(actor.id)) {
      this.deathFiredIds.add(actor.id)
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
      if (!ab) continue
      const code = ab.baseRawcode
      const a = ab.dataA ?? 0, b = ab.dataB ?? 0, c = ab.dataC ?? 0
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
      }
    }
    if (!matchedData) {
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
    const wcPlayer = teamToWc3Player(actor.team)
    const fullCtx: JassEventContext = {
      triggerPlayerId: wcPlayer,
      triggerUnitId: actor.id,
      ...ctx,
    }
    for (const trig of this.triggers.values()) {
      if (!trig.enabled || trig.destroyed) continue
      let matched = false
      for (const b of trig.bindings) {
        if (b.kind === 'player_unit' && b.eventId === playerEventId && b.wcPlayer === wcPlayer) {
          matched = true
          break
        }
        if (b.kind === 'unit' && b.eventId === unitEventId && b.actorId === actor.id) {
          matched = true
          break
        }
      }
      if (matched) this.fireTrigger(trig, fullCtx)
    }
  }

  describeHeroView(actor: Actor, viewerTeam: number, base?: HeroView): HeroView | undefined {
    const ext = this.unitExtras.get(actor.id)
    if (!ext) return base
    const isOwn = actor.team === viewerTeam
    const isFriendlyShop = (ext.sellItems.length > 0 || ext.sellUnits.length > 0) &&
      (actor.team === 2 || this.world.isAlly(viewerTeam, actor.team))

    if (!isOwn && !isFriendlyShop) {
      if (actor.team === 2 && actor.hero) {
        const canSelectHero = (this.playerFoodCaps.get(0) ?? 0) < 5 &&
          [...this.triggers.values()].some(t => t.enabled && !t.destroyed &&
            t.bindings.some(b => b.kind === 'player_unit' && b.eventId === JASS_EVENT.PLAYER_UNIT_SELECTED && b.wcPlayer === 0))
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
      for (const itemCode of ext.sellItems.slice(0, 12)) {
        const iSpec = this.payload.items[itemCode]
        const baseItem = Object.hasOwn(WC3_ITEMS, itemCode) ? WC3_ITEMS[itemCode] : undefined
        const gold = iSpec?.goldCost ?? baseItem?.cost ?? 100
        const wood = iSpec?.lumberCost ?? baseItem?.gas ?? 0
        actions.push({
          id: `ugc:buyitem:${actor.id}:${itemCode}`,
          name: iSpec?.name || baseItem?.name || itemCode,
          description: `${gold} 黄金${wood ? ` · ${wood} 木材` : ''} — ${iSpec?.description || baseItem?.name || '购买该装备至附近英雄背包'}`,
          icon: iSpec?.iconPath || itemCode,
          targeting: 'instant',
          cost: gold,
          cd: 0,
          disabled: this.world.money[viewerTeam] < gold ? '黄金不足' : (this.world.gas[viewerTeam] < wood ? '木材不足' : undefined),
        })
      }
      for (const unitCode of ext.sellUnits.slice(0, 8)) {
        const uSpec = this.payload.units[unitCode]
        actions.push({
          id: `ugc:buyunit:${actor.id}:${unitCode}`,
          name: uSpec?.name || unitCode,
          description: '征召该单位加入麾下',
          icon: uSpec?.iconPath || unitCode,
          targeting: 'instant',
          cost: 0,
          cd: 0,
        })
      }
      return {actions}
    }

    // Own hero / unit custom skills + learn menu
    if (actor.hero && ext.skillPoints > 0) {
      for (const abCode of ext.heroSkills.slice(0, 5)) {
        const aSpec = this.payload.abilities[abCode]
        const baseAb = Object.hasOwn(WC3_ABILITIES, abCode) ? WC3_ABILITIES[abCode] : undefined
        const curRank = ext.abilities.get(abCode) ?? 0
        const maxLv = aSpec?.levels ?? baseAb?.levels ?? 4
        const reqLv = (aSpec?.reqLevel ?? baseAb?.reqLevel ?? 1) + curRank * 2
        if (curRank < maxLv) {
          actions.push({
            id: `ugc:learn:${abCode}`,
            name: `学习 ${aSpec?.name || baseAb?.nameZh || abCode}`,
            description: aSpec?.uberTip || aSpec?.tip || '消耗 1 点技能点学习或升级该技能',
            icon: aSpec?.iconPath || abCode,
            targeting: 'instant',
            cost: 0,
            cd: 0,
            level: curRank + 1,
            disabled: ext.level < reqLv ? `需要英雄达到 ${reqLv} 级` : undefined,
          })
        }
      }
    }

    for (const [abCode, rank] of ext.abilities) {
      if (rank <= 0 || abCode === 'Avul' || abCode === 'Aloc' || abCode === 'AInv') continue
      const aSpec = this.payload.abilities[abCode]
      const baseAb = Object.hasOwn(WC3_ABILITIES, abCode) ? WC3_ABILITIES[abCode] : undefined
      const baseCode = aSpec?.baseRawcode ?? abCode
      if (isPassiveWc3AbilityBase(baseCode, aSpec)) continue
      const mana = aSpec?.manaCost ?? baseAb?.levelStats[0]?.manaCost ?? 0
      const range = aSpec?.castRange ?? baseAb?.levelStats[0]?.castRange ?? 0
      const targeting = classifyWc3AbilityTargeting(baseCode, range)
      const cdKey = 'ugc:cast:' + abCode
      const cdLeft = Math.ceil((actor.abilityCds.get(cdKey) ?? 0) / HZ)
      actions.push({
        id: cdKey,
        name: aSpec?.name || baseAb?.nameZh || abCode,
        description: aSpec?.uberTip || aSpec?.tip || '施放技能',
        icon: aSpec?.iconPath || abCode,
        targeting,
        aim: targeting === 'unit'
          ? ((baseCode === 'AHhb' || baseCode === 'AOhw' || baseCode === 'ANhw') ? 'ally' : 'either')
          : targeting === 'point' ? 'point' : 'self',
        range: range > 0 ? range * WORLD_SCALE : undefined,
        cost: mana,
        cd: cdLeft,
        level: rank,
        disabled: cdLeft > 0 ? '冷却中' : (actor.energy < mana ? '法力不足' : undefined),
      })
    }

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
      const iconKey = iSpec?.iconPath || inst.rawcode
      const slotIdx = bagSlots.length
      bagSlots.push({id: iconKey, charges: inst.charges})
      inventory.push(inst.name + (inst.charges > 1 ? ` ×${inst.charges}` : ''))
      if (iSpec?.usable) {
        actions.push({
          id: `hero:use:${slotIdx}:${iconKey}`,
          name: `使用 ${inst.name}`,
          description: iSpec?.description || inst.name,
          icon: iconKey,
          targeting: 'instant',
          cost: 0,
          cd: 0,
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
      if (d.visibleTo.has(0) && d.buttons.length > 0) {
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
    if (wcPlayer !== 0) return
    this.pendingCamera = {
      seq: ++this.cameraSeq,
      x: this.toWorldX(wx),
      y: this.toWorldY(wy),
      durationSec: Math.max(0, durationSec),
    }
  }

  actorDistanceWc3(a: Actor, b: Actor): number {
    return detHypot(a.x - b.x, a.y - b.y) / WORLD_SCALE
  }

  rawcodeIntOf(actor: Actor): number {
    const code = actor.ugcRawcode ?? (actor.kind.startsWith('wc3_') ? actor.kind.slice(4) : 'hfoo')
    return fourccToInt(code)
  }

  decodeRawcode(val: JassValue): string {
    if (typeof val === 'number') return intToFourcc(val)
    if (typeof val === 'string' && val.length === 4) return val
    return 'hfoo'
  }
}

const PASSIVE_WC3_BASES = new Set([
  'Aamk', 'AOcr', 'ACct', 'AEev', 'ACev', 'AHbh', 'AHad', 'AHab', 'AOae',
  'AUau', 'AUav', 'AEah', 'AEar', 'AOac', 'ANpi', 'ANic', 'ANth', 'AUts', 'Apxf',
  'AIat', 'AIde', 'AIml', 'AImm', 'AIab', 'Arel', 'AIhe', 'AIas', 'AIsr', 'AIdd',
])

const UNIT_TARGET_WC3_BASES = new Set([
  'AHtb', 'ACtb', 'AEsh', 'AHhb', 'AOhw', 'AUdc', 'AUfn', 'AOcl', 'ACcl',
  'ANht', 'ANso', 'ANfd', 'AHbn', 'AUsl', 'AEer', 'ANfb', 'ANch', 'AOre',
])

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

function classifyWc3AbilityTargeting(baseCode: string, range: number): 'unit' | 'point' | 'instant' {
  if (UNIT_TARGET_WC3_BASES.has(baseCode)) return 'unit'
  if (range > 0) return 'point'
  return 'instant'
}
