import type {TavernAction,TavernEvent} from '../application/contracts.ts'
import type {
  AiProfile,
  Command,
  CreepSnapshot,
  Entity,
  FX,
  Frame,
  HazardZoneSnapshot,
  MapId,
  MatchPlayerInfo,
  MatchSeatSpec,
  MatchRules,
  PlayerSide,
  RosterMode,
  Sc2Race,
  ScannerZone,
  Scenario,
  VisionZone,
} from '../domain/shared.ts'
import type {LocalData} from '../domain/field-layout.ts'
import type {ProductionPlanValue} from '../domain/production-plan.ts'
import type {
  BattleTacticalPing,
  ChatChannelScope,
  MatchmakingStateSnapshot,
  MultiplayerMatchStart,
  RoomChatEntry,
  RoomMapRef,
  RoomSeatRole,
  RoomSetupSeat,
  RoomStateSnapshot,
  RoomSummary,
  SyncMode,
  TacticalPingKind,
} from '../application/contracts.ts'

export type LockstepAction =
  | {readonly kind: 'cmd'; readonly team: number; readonly seq: number; readonly command: Command}
  | {readonly kind: 'plan'; readonly team: number; readonly seq: number; readonly value: ProductionPlanValue}
  | {readonly kind: 'surrender'; readonly team: number; readonly seq: number}

export type RecordedTickAction = {
  readonly tick: number
  readonly action: LockstepAction
}

export type LockstepTurnBundle = {
  readonly turn: number
  readonly fromTick: number
  readonly stepTicks: number
  readonly actions: readonly LockstepAction[]
}

export const ROOM_RACES: readonly Sc2Race[] = [
  'terran', 'zerg', 'protoss', 'wc_human', 'wc_orc', 'wc_undead', 'wc_nightelf',
]

export function isMatchRules(value: unknown): value is MatchRules {
  return value === 'starcraft' || value === 'warcraft'
}

export const LOCKSTEP_DEFAULT_STEP_TICKS = 2
export const LOCKSTEP_DEFAULT_DELAY_TURNS = 2

export function compareLockstepActions(a: LockstepAction, b: LockstepAction): number {
  return (a.team - b.team) || (a.seq - b.seq)
}

export type NetEntityPatch = Partial<Entity> & {readonly id: number}

export type NetFramePatch =
  | {
      readonly kind: 'full'
      readonly frame: Frame
    }
  | {
      readonly kind: 'delta'
      readonly tick: number
      readonly added?: readonly Entity[]
      readonly changed?: readonly NetEntityPatch[]
      readonly unset?: ReadonlyArray<readonly [number, readonly string[]]>
      readonly removed?: readonly number[]
      readonly fx?: readonly FX[]
      readonly money?: number
      readonly gas?: number
      readonly pop?: number
      readonly cap?: number
      readonly kills?: number
      readonly winner?: number | null
      readonly winnerSide?: PlayerSide | null
      readonly note?: string
      readonly upgrades?: readonly string[]
      readonly sweeps?: readonly ScannerZone[] | null
      readonly hazardZones?: readonly HazardZoneSnapshot[] | null
      readonly lingeringSight?: readonly VisionZone[] | null
      readonly creep?: CreepSnapshot | null
      readonly moonUntil?: number | null
      readonly blight?: Frame['blight'] | null
      readonly blightZones?: Frame['blightZones'] | null
      readonly corpses?: Frame['corpses'] | null
      readonly heroLoot?: Frame['heroLoot'] | null
      readonly weather?: Frame['weather'] | null
      readonly players?: readonly MatchPlayerInfo[]
    }

export type ClientMessage =
  | ({type:'tavern'} & TavernAction)
  | {type: 'hello'; name: string; token?: string}
  | {type: 'set_name'; name: string}
  | {type: 'list_rooms'}
  | {
      type: 'create_room'
      mapBased?: boolean
      setupSeats?: readonly RoomSetupSeat[]
      name?: string
      teamSize?: 1 | 2 | 3 | 4
      map?: RoomMapRef
      customLayout?: LocalData | null
      scenario?: Scenario
      rules?: MatchRules
      rosterMode?: RosterMode
      race?: Sc2Race
      password?: string
      isPrivate?: boolean
      fillCpu?: boolean
      syncMode?: SyncMode
    }
  | {type: 'join_room'; code: string; race?: Sc2Race; rosterMode?: RosterMode; password?: string; invitation?: string; team?: number}
  | {type: 'leave_room'}
  | {
      type: 'update_room'
      name?: string
      teamSize?: 1 | 2 | 3 | 4
      map?: RoomMapRef
      customLayout?: LocalData | null
      scenario?: Scenario
      rules?: MatchRules
      rosterMode?: RosterMode
      password?: string | null
      isPrivate?: boolean
      syncMode?: SyncMode
    }
  | {
      type: 'update_seat'
      team: number
      role?: RoomSeatRole
      fixedCpu?: boolean
      race?: Sc2Race | 'random'
      rosterMode?: RosterMode
      aiProfile?: Exclude<AiProfile, 'none'>
      ready?: boolean
      takeSeat?: boolean
      kick?: boolean
      transferHost?: boolean
    }
  | {type: 'chat'; text: string; scope?: ChatChannelScope; targetTeam?: number; matchTick?: number}
  | {type: 'tactical_ping'; x: number; y: number; kind?: TacticalPingKind; label?: string; matchTick?: number}
  | {type: 'start_match'}
  | {type: 'cancel_countdown'}
  | {type: 'shuffle_teams'}
  | {type: 'quick_join'; teamSize?: 1 | 2 | 3 | 4; race?: Sc2Race; rosterMode?: RosterMode}
  | {
      type: 'mm_join'
      rules?: MatchRules
      teamSize: 1 | 2 | 3 | 4
      race?: Sc2Race | 'random'
      rosterMode?: RosterMode
      fillCpuOnTimeout?: boolean
      timeoutSec?: number
    }
  | {type: 'mm_leave'}
  | {type: 'mm_accept'; proposalId: string}
  | {type: 'mm_decline'; proposalId: string}
  | {type: 'match_ready'}
  | {type: 'match_cmd'; command: Command}
  | {type: 'match_plan'; value: ProductionPlanValue}
  | {type: 'match_surrender'}
  | {type: 'lockstep_input'; action: LockstepAction}
  | {type: 'lockstep_checksum'; tick: number; hash: number}
  | {type: 'lockstep_match_over'; tick: number; winnerSide: PlayerSide | null; hash: number}
  | {type: 'request_sync_switch'; toMode: SyncMode}
  | {type: 'sync_switch_ready'; handoffTick: number; hash: number}
  | {type: 'ping'; ts: number}

export type ServerMessage =
  | ({type:'tavern'} & TavernEvent)
  | {type: 'welcome'; playerId: string; token: string; name: string; serverVersion: string;
      supportsPreparation?: boolean; supportsQuickMatch?: boolean; serverNow?:number; restoringRoom?: string}
  | {type: 'room_list'; rooms: readonly RoomSummary[]}
  | {type: 'mm_state'; matchmaking: MatchmakingStateSnapshot}
  | {type: 'room_state'; room: RoomStateSnapshot; customLayout?: LocalData | null}
  | {type: 'room_closed'; code: string; reason: string}
  | {type: 'chat'; entry: RoomChatEntry}
  | {type: 'tactical_ping'; ping: Omit<BattleTacticalPing, 'createdAtMs'>}
  | {type: 'match_starting'; start: MultiplayerMatchStart; customLayout?: LocalData | null}
  | {type: 'frame'; patch: NetFramePatch}
  | {type: 'lockstep_turn'; bundle: LockstepTurnBundle}
  | {type: 'lockstep_desync'; tick: number; expectedHash: number; actualHash: number; teams: readonly number[]}
  | {
      type: 'sync_mode_switch'
      toMode: SyncMode
      handoffTick: number
      matchSeed: number
      expectedHash: number
      turnStepTicks: number
      startTurn?: number
      actionLog?: readonly RecordedTickAction[]
    }
  | {type: 'sync_mode_switched'; activeMode: SyncMode; handoffTick: number}
  | {type: 'match_ended'; winnerSide: PlayerSide | null; reason?: string}
  | {type: 'error'; message: string; code?: string}
  | {type: 'pong'; ts: number; serverNow: number}

function round1(n: number): number {
  return Math.round(n * 10) / 10
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000
}

function quantizeEntity(e: Entity): Entity {
  const out: Entity = {
    ...e,
    x: round1(e.x),
    y: round1(e.y),
    angle: round3(e.angle),
  }
  if (out.hullAngle !== undefined) out.hullAngle = round3(out.hullAngle)
  if (out.build !== undefined) out.build = round3(out.build)
  if (out.progress !== undefined) out.progress = round3(out.progress)
  if (out.reactorProgress !== undefined) out.reactorProgress = round3(out.reactorProgress)
  if (out.morphProgress !== undefined) out.morphProgress = round3(out.morphProgress)
  if (out.lifeRatio !== undefined) out.lifeRatio = round3(out.lifeRatio)
  if (out.cliffProgress !== undefined) out.cliffProgress = round3(out.cliffProgress)
  return out
}

function shallowEqualValue(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false
    for (let i = 0; i < a.length; i++) {
      if (!shallowEqualValue(a[i], b[i])) return false
    }
    return true
  }
  const ao = a as Record<string, unknown>
  const bo = b as Record<string, unknown>
  const ak = Object.keys(ao)
  const bk = Object.keys(bo)
  if (ak.length !== bk.length) return false
  for (let i = 0; i < ak.length; i++) {
    const k = ak[i]
    if (!Object.hasOwn(bo, k) || !shallowEqualValue(ao[k], bo[k])) return false
  }
  return true
}

export function quantizeFrame(frame: Frame): Frame {
  return {
    ...frame,
    entities: frame.entities.map(quantizeEntity),
  }
}

export function encodeFrameDelta(prev: Frame | undefined, rawNext: Frame): {patch: NetFramePatch; baseline: Frame} {
  const next = quantizeFrame(rawNext)
  if (!prev || next.tick === 0 || prev.map !== next.map || prev.viewerTeam !== next.viewerTeam ||
      prev.rules !== next.rules || prev.rosterMode !== next.rosterMode || prev.aiRosterMode !== next.aiRosterMode) {
    return {
      patch: {kind: 'full', frame: next},
      baseline: next,
    }
  }

  const prevById = new Map<number, Entity>()
  for (let i = 0; i < prev.entities.length; i++) {
    prevById.set(prev.entities[i].id, prev.entities[i])
  }

  const added: Entity[] = []
  const changed: NetEntityPatch[] = []
  const unset: Array<readonly [number, readonly string[]]> = []
  const seenIds = new Set<number>()

  for (let i = 0; i < next.entities.length; i++) {
    const cur = next.entities[i]
    seenIds.add(cur.id)
    const old = prevById.get(cur.id)
    if (!old) {
      added.push(cur)
      continue
    }
    const curRec = cur as unknown as Record<string, unknown>
    const oldRec = old as unknown as Record<string, unknown>
    let diff: Record<string, unknown> | undefined
    const removedKeys: string[] = []

    for (const k of Object.keys(curRec)) {
      const nv = curRec[k]
      if (nv === undefined) continue
      if (!shallowEqualValue(oldRec[k], nv)) {
        diff ??= {id: cur.id}
        diff[k] = nv
      }
    }
    for (const k of Object.keys(oldRec)) {
      if (oldRec[k] !== undefined && curRec[k] === undefined) {
        removedKeys.push(k)
      }
    }
    if (diff) changed.push(diff as NetEntityPatch)
    if (removedKeys.length) unset.push([cur.id, removedKeys])
  }

  const removed: number[] = []
  for (let i = 0; i < prev.entities.length; i++) {
    const id = prev.entities[i].id
    if (!seenIds.has(id)) removed.push(id)
  }

  const patch: {
    kind: 'delta'
    tick: number
    added?: Entity[]
    changed?: NetEntityPatch[]
    unset?: Array<readonly [number, readonly string[]]>
    removed?: number[]
    fx?: FX[]
    money?: number
    gas?: number
    pop?: number
    cap?: number
    kills?: number
    winner?: number | null
    winnerSide?: PlayerSide | null
    note?: string
    upgrades?: string[]
    sweeps?: ScannerZone[] | null
    hazardZones?: HazardZoneSnapshot[] | null
    lingeringSight?: VisionZone[] | null
    creep?: CreepSnapshot | null
    moonUntil?: number | null
    blight?: Frame['blight'] | null
    blightZones?: Frame['blightZones'] | null
    corpses?: Frame['corpses'] | null
    heroLoot?: Frame['heroLoot'] | null
    weather?: Frame['weather'] | null
    players?: readonly MatchPlayerInfo[]
  } = {
    kind: 'delta',
    tick: next.tick,
  }

  if (added.length) patch.added = added
  if (changed.length) patch.changed = changed
  if (unset.length) patch.unset = unset
  if (removed.length) patch.removed = removed
  if (next.fx.length) patch.fx = next.fx
  if (next.money !== prev.money) patch.money = next.money
  if (next.gas !== prev.gas) patch.gas = next.gas
  if (next.pop !== prev.pop) patch.pop = next.pop
  if (next.cap !== prev.cap) patch.cap = next.cap
  if (next.kills !== prev.kills) patch.kills = next.kills
  if (next.winner !== prev.winner) patch.winner = next.winner
  if (next.winnerSide !== prev.winnerSide) patch.winnerSide = next.winnerSide
  if (next.note) patch.note = next.note
  if (!shallowEqualValue(prev.upgrades, next.upgrades)) patch.upgrades = next.upgrades ?? []
  if (!shallowEqualValue(prev.sweeps, next.sweeps)) patch.sweeps = next.sweeps ?? null
  if (!shallowEqualValue(prev.hazardZones, next.hazardZones)) patch.hazardZones = next.hazardZones ?? null
  if (!shallowEqualValue(prev.lingeringSight, next.lingeringSight)) patch.lingeringSight = next.lingeringSight ?? null
  if ((prev.creep?.revision ?? -1) !== (next.creep?.revision ?? -1)) {
    patch.creep = next.creep ?? null
  }
  if (prev.moonUntil !== next.moonUntil) patch.moonUntil = next.moonUntil ?? null
  if (prev.blight?.revision !== next.blight?.revision) patch.blight = next.blight ?? null
  if (!shallowEqualValue(prev.blightZones,next.blightZones)) patch.blightZones = next.blightZones ?? null
  if (!shallowEqualValue(prev.corpses, next.corpses)) patch.corpses = next.corpses ?? null
  if (!shallowEqualValue(prev.heroLoot, next.heroLoot)) patch.heroLoot = next.heroLoot ?? null
  if (!shallowEqualValue(prev.weather, next.weather)) patch.weather = next.weather ?? null
  if (!shallowEqualValue(prev.players, next.players)) patch.players = next.players

  return {patch, baseline: next}
}

export function applyFrameDelta(prev: Frame | undefined, patch: NetFramePatch): Frame {
  if (patch.kind === 'full') {
    return {
      ...patch.frame,
      entities: patch.frame.entities.map(e => ({...e})),
      fx: patch.frame.fx ? patch.frame.fx.slice() : [],
    }
  }
  if (!prev) {
    throw new Error('Cannot apply delta frame without full baseline')
  }

  const byId = new Map<number, Entity>()
  for (let i = 0; i < prev.entities.length; i++) {
    byId.set(prev.entities[i].id, {...prev.entities[i]})
  }
  if (patch.removed) {
    for (let i = 0; i < patch.removed.length; i++) {
      byId.delete(patch.removed[i])
    }
  }
  if (patch.changed) {
    for (let i = 0; i < patch.changed.length; i++) {
      const diff = patch.changed[i]
      const target = byId.get(diff.id)
      if (target) Object.assign(target, diff)
    }
  }
  if (patch.unset) {
    for (let i = 0; i < patch.unset.length; i++) {
      const [id, keys] = patch.unset[i]
      const target = byId.get(id) as unknown as Record<string, unknown> | undefined
      if (!target) continue
      for (let k = 0; k < keys.length; k++) delete target[keys[k]]
    }
  }
  if (patch.added) {
    for (let i = 0; i < patch.added.length; i++) {
      const e = patch.added[i]
      byId.set(e.id, {...e})
    }
  }

  const next: Frame = {
    ...prev,
    tick: patch.tick,
    entities: Array.from(byId.values()),
    fx: patch.fx ? patch.fx.slice() : [],
    note: patch.note,
  }
  if (patch.money !== undefined) next.money = patch.money
  if (patch.gas !== undefined) next.gas = patch.gas
  if (patch.pop !== undefined) next.pop = patch.pop
  if (patch.cap !== undefined) next.cap = patch.cap
  if (patch.kills !== undefined) next.kills = patch.kills
  if (patch.winner !== undefined) next.winner = patch.winner
  if (patch.winnerSide !== undefined) next.winnerSide = patch.winnerSide
  if (patch.upgrades !== undefined) next.upgrades = patch.upgrades.slice()
  if (patch.sweeps !== undefined) {
    if (patch.sweeps === null) delete next.sweeps
    else next.sweeps = patch.sweeps.slice()
  }
  if (patch.hazardZones !== undefined) {
    if (patch.hazardZones === null) delete next.hazardZones
    else next.hazardZones = patch.hazardZones.slice()
  }
  if (patch.lingeringSight !== undefined) {
    if (patch.lingeringSight === null) delete next.lingeringSight
    else next.lingeringSight = patch.lingeringSight.slice()
  }
  if (patch.creep !== undefined) {
    if (patch.creep === null) delete next.creep
    else next.creep = patch.creep
  }
  if (patch.moonUntil === null) delete next.moonUntil
  else if (patch.moonUntil !== undefined) next.moonUntil = patch.moonUntil
  if (patch.blight === null) delete next.blight
  else if (patch.blight) next.blight = patch.blight
  if (patch.blightZones === null) delete next.blightZones
  else if (patch.blightZones) next.blightZones = patch.blightZones.map(zone=>({...zone}))
  if (patch.corpses === null) delete next.corpses
  else if (patch.corpses) next.corpses=patch.corpses.map(body=>({...body}))
  if (patch.heroLoot !== undefined) {
    if (patch.heroLoot === null) delete next.heroLoot
    else next.heroLoot = patch.heroLoot.map(item => ({...item}))
  }
  if (patch.weather !== undefined) {
    if (patch.weather === null) delete next.weather
    else next.weather = patch.weather
  }
  if (patch.players !== undefined) next.players = patch.players.slice()
  return next
}
