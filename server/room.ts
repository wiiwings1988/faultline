import {encodeRoomMessage, decodeRoomMessage} from '../src/platform/room-layout.ts'
import {createHash, randomBytes} from 'node:crypto'
import type {Sim} from '../src/domain/sim.ts'
import {makeLocalRegion, type LocalData} from '../src/domain/field-layout.ts'
import {
  HZ,
  SIDE_TEAM_IDS,
  colorForTeam,
  installLocalRegion,
  type AiProfile,
  type Frame,
  type MapId,
  type MatchSeatSpec,
  type MatchRules,
  type PlayerSide,
  type RosterMode,
  type Sc2Race,
  type Scenario,
  type TerrainRegion,
} from '../src/domain/shared.ts'
import type {
  BattleTacticalPing,
  ChatChannelScope,
  MatchmakingStateSnapshot,
  MultiplayerMatchStart,
  RoomChatEntry,
  RoomMapRef,
  RoomSetupSeat,
  RoomSeatView,
  RoomStateSnapshot,
  RoomSummary,
  SyncMode,
  TacticalPingKind,
} from '../src/application/contracts.ts'
import {
  ROOM_RACES, isMatchRules,
  LOCKSTEP_DEFAULT_DELAY_TURNS,
  LOCKSTEP_DEFAULT_STEP_TICKS,
  compareLockstepActions,
  encodeFrameDelta,
  type ClientMessage,
  type LockstepAction,
  type LockstepTurnBundle,
  type RecordedTickAction,
  type ServerMessage,
} from '../src/platform/net-protocol.ts'
import {
  applyLockstepAction,
  createMultiplayerSim,
  replayMatchToTick,
  stepMultiplayerTick,
  type MultiplayerSimBundle,
} from '../src/platform/sim-replay.ts'
import {QuickMatchPool} from './quick-match.ts'
import {backupSlot, prepareRoomMap, recruitable, SeatInvitations, slotsOnSide} from './room-setup.ts'
import {tavernMapPreview} from '../src/application/tavern.ts'
import {Tavern, type DuelSeat} from './tavern.ts'
import type {WsConnection} from './ws.ts'

const SERVER_VERSION = '0.3.0-mp-lockstep'
const LEGACY_RACES: readonly Sc2Race[] = ['terran', 'zerg', 'protoss']
const ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const TICK_MS = Math.round(1000 / HZ)
const COUNTDOWN_MS = 3000
const PUBLIC_COUNTDOWN_MS = 5000
const READY_TIMEOUT_MS = 45_000
const SWITCH_TIMEOUT_MS = 10_000
const DISCONNECT_GRACE_MS = 90_000
const MAX_CHAT_HISTORY = 60
const BACKPRESSURE_LIMIT_BYTES = 1024 * 1024

export type ClientSession = {
  lastMatchmaking?:string
  readonly playerId: string
  readonly token: string
  name: string
  tavernName?: string
  ws: WsConnection | null
  roomCode: string | null
  disconnectedAt: number | null
}

type MatchPlayerState = {
  readonly playerId: string
  readonly team: number
  readonly side: PlayerSide
  ready: boolean
  lastBaseline?: Frame
  needFullResync: boolean
}

type PendingSyncSwitch = {
  readonly toMode: SyncMode
  readonly handoffTick: number
  readonly expectedHash: number
  readonly readyPlayers: Set<string>
  readonly timer: ReturnType<typeof setTimeout>
}

function sanitizeName(raw: string | undefined, fallback: string): string {
  const clean = String(raw ?? '').replace(/[\r\n\t]/g, ' ').trim().slice(0, 18)
  return clean || fallback
}

function makeRoomCode(existing: ReadonlySet<string>): string {
  for (let attempt = 0; attempt < 64; attempt++) {
    const bytes = randomBytes(6)
    let code = ''
    for (let i = 0; i < 6; i++) code += ROOM_CHARS[bytes[i] % ROOM_CHARS.length]
    if (!existing.has(code)) return code
  }
  return randomBytes(4).toString('hex').toUpperCase()
}

function defaultMapForSize(teamSize: 1 | 2 | 3 | 4): RoomMapRef {
  if (teamSize === 1) return {mapId: 'ashes', title: '灰烬之地 · 战术训练场', starts: 2}
  return {mapId: 'storm', title: '风暴矿脊 · 四高台', starts: 4}
}

function isValidRace(r: unknown): r is Sc2Race {
  return ROOM_RACES.some(race => race === r)
}

function isValidSeatRace(r: unknown): r is Sc2Race | 'random' {
  return isValidRace(r) || r === 'random'
}

function isValidRosterMode(mode: unknown): mode is RosterMode {
  return mode === 'custom' || mode === 'sc2'
}

function isValidSyncMode(mode: unknown): mode is SyncMode {
  return mode === 'state' || mode === 'lockstep'
}

function clearSeat(seat: RoomSeatView, role: 'open' | 'empty' = 'open'): void {
  seat.role = role
  delete seat.fixedCpu
  seat.playerId = undefined
  seat.name = ''
  seat.race = 'random'
  seat.rosterMode = 'custom'
  seat.aiProfile = 'full'
  seat.ready = false
  seat.connected = false
  seat.isHost = false
}

function isValidAiProfile(p: unknown): p is Exclude<AiProfile, 'none'> {
  return p === 'full' || p === 'aggressive' || p === 'macro' || p === 'tactical'
}

function configureSlot(seat: RoomSeatView, setup?: RoomSetupSeat): void {
  clearSeat(seat)
  if (setup?.role === 'empty' || setup?.role === 'open') {
    seat.role = setup.role
    return
  }
  seat.role = 'cpu'
  seat.ready = true
  if (setup?.fixedCpu === true) seat.fixedCpu = true
  if (setup && isValidSeatRace(setup.race)) seat.race = setup.race
  if (setup && isValidRosterMode(setup.rosterMode)) seat.rosterMode = setup.rosterMode
  if (setup && isValidAiProfile(setup.aiProfile)) seat.aiProfile = setup.aiProfile
}

function isValidMapId(m: unknown): m is MapId {
  return m === 'ashes' || m === 'storm' || m === 'coastal' || m === 'training' || m === 'local'
}

function resolveRace(r: Sc2Race | 'random', rules?: MatchRules): Sc2Race {
  if (r !== 'random') return r
  const races = rules ? ROOM_RACES : LEGACY_RACES
  return races[randomBytes(1)[0] % races.length]
}

function shuffleInPlace<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = randomBytes(2).readUInt16LE(0) % (i + 1)
    const tmp = arr[i]
    arr[i] = arr[j]
    arr[j] = tmp
  }
  return arr
}

export class GameRoom {
  readonly code: string
  readonly mapBased: boolean
  readonly pendingTeams = new Set<number>()
  recruitingSince = 0
  private get publicTable(): boolean { return this.mapBased && !this.isPrivate }
  private get lockedForLaunch(): boolean { return this.publicTable && this.countdownEndsAt !== null }
  private mapRevision = 1
  private readonly invitations = new SeatInvitations()
  private readonly displaced = new Map<number, RoomSetupSeat>()
  name: string
  hostPlayerId: string
  teamSize: 1 | 2 | 3 | 4 = 2
  scenario: Scenario = 'sc2'
  private configuredRules?: MatchRules
  get rules(): MatchRules | undefined {
    if (this.configuredRules) return this.configuredRules
    const cross = this.customLayout?.crosscraft?.source === 'warcraft' ||
      this.activeSeats().some(seat => seat.race.startsWith('wc_'))
    return cross ? 'starcraft' : undefined
  }
  // Older clients read this room field. It only mirrors the host's own seat.
  get rosterMode(): RosterMode {
    return this.seatOfPlayer(this.hostPlayerId)?.rosterMode ?? 'custom'
  }
  map: RoomMapRef
  customLayout: LocalData | null = null
  private localRegion: TerrainRegion | null = null
  get tablePreview() {
    return this.map.mapId === 'local' && this.localRegion ? tavernMapPreview(this.localRegion) : undefined
  }
  isPrivate = false
  private passwordSalt = ''
  private passwordHash: string | null = null
  countdownEndsAt: number | null = null
  private countdownTimer: ReturnType<typeof setTimeout> | null = null
  status: 'lobby' | 'playing' = 'lobby'
  syncMode: SyncMode = 'state'
  readonly seats: RoomSeatView[] = []
  readonly chat: RoomChatEntry[] = []
  private chatSeq = 0
  private pingSeq = 0
  private readonly pingBuckets = new Map<string, number[]>()

  private simBundle: MultiplayerSimBundle | null = null
  private sim: Sim | null = null
  private matchSeed = 1
  private matchActionLog: RecordedTickAction[] = []
  private serverActionSeq = 0
  private lockstepStepTicks = LOCKSTEP_DEFAULT_STEP_TICKS
  private lockstepTurn = 0
  private lockstepTick = 0
  private lockstepPendingActions: LockstepAction[] = []
  private lockstepTimer: ReturnType<typeof setInterval> | null = null
  private lockstepChecksums = new Map<number, Map<number, number>>()
  private lockstepMatchOverReports = new Map<number, {tick: number; winnerSide: PlayerSide | null; hash: number}>()
  private desyncReportedTicks = new Set<number>()
  private switchPending: PendingSyncSwitch | null = null
  private matchPlayers = new Map<string, MatchPlayerState>()
  private matchStarted = false
  private recordVictory?: (winner:PlayerSide) => void
  private readyTimer: ReturnType<typeof setTimeout> | null = null
  private tickTimer: ReturnType<typeof setInterval> | null = null
  private resolvedSeats: MatchSeatSpec[] = []
  private readonly manager: RoomManager

  constructor(
    manager: RoomManager,
    code: string,
    host: ClientSession,
    opts?: {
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
    },
  ) {
    this.manager = manager
    this.code = code
    this.mapBased = opts?.mapBased === true
    this.hostPlayerId = host.playerId
    this.teamSize = opts?.teamSize && opts.teamSize >= 1 && opts.teamSize <= 4 ? opts.teamSize : 2
    this.configuredRules = isMatchRules(opts?.rules) ? opts.rules : undefined
    this.scenario = opts?.scenario === 'classic' || opts?.scenario === 'training' ? opts.scenario : 'sc2'
    this.syncMode = isValidSyncMode(opts?.syncMode) ? opts.syncMode : 'state'
    this.isPrivate = this.mapBased ? opts?.isPrivate !== false : Boolean(opts?.isPrivate)
    if (this.publicTable) this.recruitingSince = Date.now()
    this.setPassword(opts?.password)
    this.map = opts?.map && isValidMapId(opts.map.mapId) ? {...opts.map} : defaultMapForSize(this.teamSize)
    if (this.mapBased) {
      const prepared = prepareRoomMap(opts?.map ?? defaultMapForSize(1), opts?.customLayout)
      this.map = prepared.map
      this.localRegion = prepared.region
      this.customLayout = prepared.customLayout
      this.teamSize = slotsOnSide(this.map.starts, 0)
    } else if (opts?.customLayout) {
      try {
        this.localRegion = makeLocalRegion(opts.customLayout)
        this.customLayout = opts.customLayout
        this.map = {...this.map, mapId: 'local', starts: opts.customLayout.starts.length, hasCustomLayout: true}
      } catch {
        this.map = defaultMapForSize(this.teamSize)
      }
    } else if (this.map.mapId === 'local') {
      this.map = defaultMapForSize(this.teamSize)
    }
    this.name = sanitizeName(opts?.name, `${host.name} 的战区`)
    const hostRace: Sc2Race = isValidRace(opts?.race) ? opts.race : 'terran'

    const fillCpu = Boolean(opts?.fillCpu)
    const setup = Array.isArray(opts?.setupSeats) ? opts.setupSeats.slice(0, 8) : []
    for (const side of [0, 1] as const) {
      const teamIds = SIDE_TEAM_IDS[side]
      for (let i = 0; i < 4; i++) {
        const team = teamIds[i]
        const slotIndex = i + 1
        const isHostSeat = side === 0 && slotIndex === 1
        const autoCpu = !isHostSeat && fillCpu && slotIndex <= this.teamSize
        this.seats.push({
          team,
          side,
          slotIndex,
          role: isHostSeat ? 'human' : autoCpu ? 'cpu' : 'open',
          ...(isHostSeat ? {playerId: host.playerId} : {}),
          name: isHostSeat ? host.name : '',
          race: isHostSeat ? hostRace : 'random',
          rosterMode: isHostSeat && opts?.rosterMode === 'sc2' ? 'sc2' : 'custom',
          aiProfile: 'full',
          ready: isHostSeat || autoCpu,
          connected: isHostSeat,
          color: colorForTeam(team),
          isHost: isHostSeat,
        })
        if (this.mapBased && !isHostSeat) {
          configureSlot(this.seats[this.seats.length - 1], setup.find(s => s?.team === team))
        }
      }
    }
    const size = this.mapBased ? this.map.starts + ' 席' : this.teamSize + 'V' + this.teamSize
    this.addSystemChat(
      `${host.name} 创建了房间（${size} · ${this.syncMode === 'lockstep' ? '帧同步' : '状态同步'}${this.isPrivate ? ' · 私密' : ''}${this.passwordHash ? ' · 已加密' : ''}）`,
    )
  }

  private setPassword(raw?: string | null): void {
    const clean = typeof raw === 'string' ? raw.trim().slice(0, 32) : ''
    if (!clean) {
      this.passwordSalt = ''
      this.passwordHash = null
      return
    }
    this.passwordSalt = randomBytes(8).toString('hex')
    this.passwordHash = createHash('sha256').update(this.passwordSalt + ':' + clean).digest('hex')
  }

  private verifyPassword(raw?: string): {ok: true} | {ok: false; message: string; code: string} {
    if (!this.passwordHash) return {ok: true}
    const clean = typeof raw === 'string' ? raw.trim().slice(0, 32) : ''
    if (!clean) return {ok: false, message: '该房间已加密，请输入房间密码', code: 'PASSWORD_REQUIRED'}
    const digest = createHash('sha256').update(this.passwordSalt + ':' + clean).digest('hex')
    if (digest !== this.passwordHash) return {ok: false, message: '房间密码错误，请重试', code: 'WRONG_PASSWORD'}
    return {ok: true}
  }

  activeSeats(): RoomSeatView[] {
    if (this.mapBased) return this.seats.filter(s => s.slotIndex <= slotsOnSide(this.map.starts, s.side))
    return this.seats.filter(s => s.slotIndex <= this.teamSize)
  }

  /** Availability within the current layout. Private invitations still require a valid token. */
  canRecruit(seat: RoomSeatView): boolean {
    return this.status === 'lobby' && !this.lockedForLaunch && !this.pendingTeams.has(seat.team) &&
      seat.slotIndex <= (this.mapBased ? slotsOnSide(this.map.starts, seat.side) : this.teamSize) &&
      recruitable(seat, this.mapBased)
  }

  inviteFor(team: number): string | undefined {
    if (!this.mapBased || this.status !== 'lobby') return
    const seat = this.activeSeats().find(s => s.team === team)
    if (seat && this.canRecruit(seat)) return this.invitations.token(team)
  }

  humanSeats(): RoomSeatView[] {
    return this.activeSeats().filter(s => s.role === 'human' && Boolean(s.playerId))
  }

  seatOfPlayer(playerId: string): RoomSeatView | undefined {
    return this.seats.find(s => s.role === 'human' && s.playerId === playerId)
  }

  private movePlayer(source: RoomSeatView, dest: RoomSeatView): void {
    const replacement = this.mapBased ? backupSlot(dest) : undefined
    const isHost = source.playerId === this.hostPlayerId
    dest.role = 'human'
    delete dest.fixedCpu
    dest.playerId = source.playerId
    dest.name = source.name
    dest.race = source.race
    dest.rosterMode = source.rosterMode ?? 'custom'
    dest.connected = source.connected
    dest.isHost = isHost
    dest.ready = isHost || this.publicTable
    if (replacement) {
      this.invitations.revoke(dest.team)
      this.invitations.revoke(source.team)
      const previous = this.displaced.get(source.team)
      this.displaced.delete(source.team)
      if (previous) this.displaced.set(dest.team, previous)
      configureSlot(source, replacement)
    } else clearSeat(source)
  }

  private resetGuestReadiness(): void {
    for (const seat of this.humanSeats()) {
      if (seat.playerId !== this.hostPlayerId) seat.ready = this.publicTable && seat.connected
    }
  }

  snapshot(): RoomStateSnapshot {
    return {
      ...(this.mapBased ? {mapBased: true, mapRevision: this.mapRevision, pendingTeams: [...this.pendingTeams]} : {}),
      code: this.code,
      name: this.name,
      hostPlayerId: this.hostPlayerId,
      teamSize: this.teamSize,
      scenario: this.scenario,
      rules: this.rules,
      rosterMode: this.rosterMode,
      map: {...this.map, hasCustomLayout: Boolean(this.customLayout)},
      status: this.status,
      syncMode: this.syncMode,
      transport: 'server',
      hasPassword: Boolean(this.passwordHash),
      isPrivate: this.isPrivate,
      countdownEndsAt: this.countdownEndsAt,
      seats: this.activeSeats().map(s => ({
        ...s,
        isHost: s.playerId === this.hostPlayerId && s.role === 'human',
      })),
      chat: this.chat.slice(),
    }
  }

  summary(): RoomSummary {
    const humans = this.humanSeats()
    const maxHumans = this.activeSeats().filter(s => s.role === 'human' || this.canRecruit(s)).length
    const hostSeat = this.seatOfPlayer(this.hostPlayerId)
    return {
      ...(this.mapBased ? {mapBased: true, starts: this.map.starts, pendingTeams: [...this.pendingTeams],
        countdownEndsAt: this.countdownEndsAt} : {}),
      code: this.code,
      name: this.name,
      rules: this.rules,
      hostName: hostSeat?.name ?? '房主',
      teamSize: this.teamSize,
      humanCount: humans.length,
      maxHumans: Math.max(humans.length, maxHumans),
      mapTitle: this.map.title,
      status: this.status,
      syncMode: this.syncMode,
      hasPassword: Boolean(this.passwordHash),
      isPrivate: this.isPrivate,
    }
  }

  private addSystemChat(text: string): void {
    const entry: RoomChatEntry = {
      id: ++this.chatSeq,
      sender: '系统',
      text,
      time: Date.now(),
      system: true,
    }
    this.chat.push(entry)
    if (this.chat.length > MAX_CHAT_HISTORY) this.chat.shift()
    this.broadcast({type: 'chat', entry})
  }

  addPlayerChat(
    client: ClientSession,
    rawText: string,
    opts?: {scope?: ChatChannelScope; targetTeam?: number; matchTick?: number},
  ): void {
    const text = String(rawText ?? '').replace(/[\r\n]/g, ' ').trim().slice(0, 200)
    if (!text) return
    const seat = this.seatOfPlayer(client.playerId)
    const scope: ChatChannelScope =
      opts?.scope === 'allies' && seat
        ? 'allies'
        : opts?.scope === 'whisper' && typeof opts.targetTeam === 'number'
          ? 'whisper'
          : 'all'
    const matchTick = typeof opts?.matchTick === 'number' && Number.isFinite(opts.matchTick)
      ? Math.max(0, Math.trunc(opts.matchTick))
      : undefined

    if (scope === 'whisper') {
      const targetSeat = this.activeSeats().find(
        s => s.team === opts?.targetTeam && (s.role === 'human' || s.role === 'cpu'),
      )
      if (!targetSeat) {
        this.sendError(client, '私聊目标席位不存在')
        return
      }
      const targetName = targetSeat.role === 'human'
        ? targetSeat.name
        : `电脑 ${targetSeat.side === 0 ? '友' : '敌'}${targetSeat.slotIndex}`
      const entry: RoomChatEntry = {
        id: ++this.chatSeq,
        sender: client.name,
        senderTeam: seat?.team,
        senderPlayerId: client.playerId,
        side: seat?.side,
        color: seat?.color,
        scope: 'whisper',
        targetTeam: targetSeat.team,
        targetName,
        ...(matchTick !== undefined ? {matchTick} : {}),
        text,
        time: Date.now(),
      }
      const payload = JSON.stringify({type: 'chat', entry} satisfies ServerMessage)
      client.ws?.sendText(payload)
      if (targetSeat.role === 'human' && targetSeat.playerId && targetSeat.playerId !== client.playerId) {
        this.manager.getClient(targetSeat.playerId)?.ws?.sendText(payload)
      }
      return
    }

    const entry: RoomChatEntry = {
      id: ++this.chatSeq,
      sender: client.name,
      senderTeam: seat?.team,
      senderPlayerId: client.playerId,
      side: seat?.side,
      color: seat?.color,
      scope,
      ...(matchTick !== undefined ? {matchTick} : {}),
      text,
      time: Date.now(),
    }
    if (scope === 'allies' && seat) {
      this.broadcastToSide(seat.side, {type: 'chat', entry})
      return
    }
    this.chat.push(entry)
    if (this.chat.length > MAX_CHAT_HISTORY) this.chat.shift()
    this.broadcast({type: 'chat', entry})
  }

  onTacticalPing(client: ClientSession, msg: Extract<ClientMessage, {type: 'tactical_ping'}>): void {
    if (this.status !== 'playing') return
    const seat = this.seatOfPlayer(client.playerId)
    if (!seat || !Number.isFinite(msg.x) || !Number.isFinite(msg.y)) return
    const now = Date.now()
    const prev = (this.pingBuckets.get(client.playerId) ?? []).filter(ts => now - ts < 4000)
    if (prev.length >= 4) {
      this.sendError(client, '战术信号发送过于频繁，请稍候')
      return
    }
    prev.push(now)
    this.pingBuckets.set(client.playerId, prev)
    const kind: TacticalPingKind = msg.kind === 'attack' || msg.kind === 'defend' ? msg.kind : 'alert'
    const label = typeof msg.label === 'string' ? msg.label.replace(/[\r\n]/g, ' ').trim().slice(0, 48) : undefined
    const matchTick = typeof msg.matchTick === 'number' && Number.isFinite(msg.matchTick)
      ? Math.max(0, Math.trunc(msg.matchTick))
      : undefined
    const ping: Omit<BattleTacticalPing, 'createdAtMs'> = {
      id: ++this.pingSeq,
      sender: client.name,
      senderTeam: seat.team,
      senderPlayerId: client.playerId,
      side: seat.side,
      color: seat.color,
      x: Math.round(msg.x),
      y: Math.round(msg.y),
      kind,
      ...(label ? {label} : {}),
      ...(matchTick !== undefined ? {matchTick} : {}),
    }
    this.broadcastToSide(seat.side, {type: 'tactical_ping', ping})
  }

  broadcastToSide(side: PlayerSide, msg: ServerMessage): void {
    const payload = JSON.stringify(msg)
    for (const s of this.seats) {
      if (s.role !== 'human' || !s.playerId || s.side !== side) continue
      const c = this.manager.getClient(s.playerId)
      c?.ws?.sendText(payload)
    }
  }

  broadcast(msg: ServerMessage, includeCustomLayout = false): void {
    const message = includeCustomLayout && msg.type === 'room_state'
      ? {...msg, customLayout: this.customLayout}
      : msg
    let payload: string | undefined
    for (const s of this.seats) {
      if (s.role !== 'human' || !s.playerId) continue
      const c = this.manager.getClient(s.playerId)
      if (!c?.ws) continue
      // Never put invitation credentials into the shared snapshot.
      if (this.mapBased && message.type === 'room_state' && s.playerId === this.hostPlayerId && this.status === 'lobby') {
        const seatInvites: Record<number, string> = {}
        for (const slot of message.room.seats) {
          if (this.canRecruit(slot)) seatInvites[slot.team] = this.invitations.token(slot.team)
        }
        c.ws.sendText(encodeRoomMessage({...message, room: {...message.room, seatInvites}}))
      } else {
        payload ??= encodeRoomMessage(message)
        c.ws.sendText(payload)
      }
    }
  }

  broadcastState(includeCustomLayout = false): void {
    this.broadcast({type: 'room_state', room: this.snapshot()}, includeCustomLayout)
  }

  private withLocalRegion<T>(fn: () => T): T {
    if (this.map.mapId === 'local' && this.localRegion) {
      installLocalRegion(this.localRegion)
    }
    return fn()
  }

  private occupySeat(
    target: RoomSeatView,
    client: ClientSession,
    race: Sc2Race | 'random',
    rosterMode: RosterMode,
  ): void {
    if (this.mapBased) {
      this.displaced.set(target.team, backupSlot(target))
      this.invitations.revoke(target.team)
    }
    target.role = 'human'
    delete target.fixedCpu
    target.playerId = client.playerId
    target.name = client.name
    target.race = race
    target.rosterMode = rosterMode
    target.ready = this.publicTable
    target.connected = true
    client.roomCode = this.code
  }

  /** Validate the entire accepted match before mutating any room or session. */
  admitMatched(players: readonly {
    client: ClientSession
    team: number
    race: Sc2Race | 'random'
    rosterMode: RosterMode
  }[]): boolean {
    if (!this.publicTable || this.status !== 'lobby' || this.countdownEndsAt !== null || this.passwordHash || !players.length) return false
    const active = this.activeSeats()
    const ids = new Set(this.humanSeats().map(s => s.playerId))
    const targets = new Map<number, RoomSeatView>()
    for (const {client, team, race, rosterMode} of players) {
      const target = active.find(s => s.team === team)
      if (!target || !this.canRecruit(target) || targets.has(team) || ids.has(client.playerId) ||
          client.roomCode || !client.ws?.isOpen || this.manager.getClient(client.playerId) !== client ||
          !isValidSeatRace(race) || !isValidRosterMode(rosterMode)) return false
      ids.add(client.playerId)
      targets.set(team, target)
    }
    for (const {client, team, race, rosterMode} of players) {
      this.occupySeat(targets.get(team)!, client, race, rosterMode)
    }
    this.addSystemChat(players.map(p => p.client.name).join('、') + ' 已确认匹配并入座')
    this.broadcastState(true)
    return true
  }

  joinPlayer(
    client: ClientSession,
    preferredRace?: Sc2Race,
    rosterMode?: RosterMode,
    password?: string,
    invitation?: string,
    team?: number,
  ): {ok: true} | {ok: false; message: string; code?: string} {
    const existing = this.seatOfPlayer(client.playerId)
    if (existing) {
      existing.connected = true
      existing.name = client.name
      if (this.status === 'playing') {
        this.resumePlayerInMatch(client, existing)
      } else {
        this.broadcastState(true)
      }
      return {ok: true}
    }
    if (this.status === 'playing') {
      return {ok: false, message: '该房间已开战，无法中途加入新席位'}
    }
    const available = this.activeSeats().filter(s => this.canRecruit(s))
    let target: RoomSeatView | undefined
    if (this.mapBased && invitation !== undefined) {
      target = this.invitations.find(invitation, available)
      if (!target) return {ok: false, message: '邀请已失效，请让房主重新邀请'}
    } else if (team !== undefined) {
      if (!this.publicTable) return {ok: false, message: '仅公开招募的备战桌可以指定席位'}
      target = available.find(s => s.team === team)
      if (!target) return {ok: false, message: '所选席位暂不可用，请重新选座'}
    } else {
      if (this.mapBased && this.isPrivate) return {ok: false, message: '该桌未开启公开招募，请先取得席位邀请'}
      const side = this.manager.teammateSide(client.playerId, this)
      target = available.find(s => s.side === side) ?? available.find(s => s.side === 1) ?? available[0]
    }
    const pwCheck = this.verifyPassword(password)
    if (pwCheck.ok === false) return pwCheck
    if (!target) {
      return {ok: false, message: '房间席位已满'}
    }
    this.cancelCountdown('新玩家加入，开战倒计时已取消', false)
    if (this.mapBased) this.resetGuestReadiness()
    this.occupySeat(target, client, isValidRace(preferredRace) ? preferredRace : 'terran',
      isValidRosterMode(rosterMode) ? rosterMode : 'custom')
    this.addSystemChat(`${client.name} 加入了房间（${target.side === 0 ? '我方' : '敌方'} ${target.slotIndex}号席）`)
    this.broadcastState(true)
    return {ok: true}
  }

  removePlayer(playerId: string, reason = '离开了房间'): boolean {
    const seat = this.seatOfPlayer(playerId)
    const client = this.manager.getClient(playerId)
    if (client && client.roomCode === this.code) client.roomCode = null
    if (!seat) return this.humanSeats().length === 0

    const name = seat.name || '玩家'
    if (this.status === 'playing') {
      seat.connected = false
      const mp = this.matchPlayers.get(playerId)
      if (mp) {
        if (this.syncMode === 'state' && this.sim) {
          this.recordStateAction({kind: 'surrender', team: mp.team, seq: ++this.serverActionSeq})
          this.withLocalRegion(() => this.sim!.surrender(mp.team))
        } else if (this.syncMode === 'lockstep') {
          this.lockstepPendingActions.push({kind: 'surrender', team: mp.team, seq: ++this.serverActionSeq})
        }
        this.addSystemChat(`${name} 已退出对局并判定投降`)
      }
      const anyConnected = this.humanSeats().some(s => s.connected)
      if (!anyConnected) {
        this.stopMatch('所有玩家已断开连接')
        return true
      }
      return false
    }

    if (this.mapBased) {
      configureSlot(seat, this.displaced.get(seat.team))
      this.displaced.delete(seat.team)
      this.resetGuestReadiness()
    } else clearSeat(seat)
    this.cancelCountdown('有玩家离开，开战倒计时已取消', false)

    const remaining = this.humanSeats()
    if (remaining.length === 0) {
      this.dispose()
      return true
    }
    if (this.hostPlayerId === playerId) {
      const nextHost = remaining[0]
      this.invitations.reset()
      this.hostPlayerId = nextHost.playerId!
      nextHost.ready = true
      nextHost.isHost = true
      this.addSystemChat(`${name} ${reason}，房主已移交给 ${nextHost.name}`)
    } else {
      this.addSystemChat(`${name} ${reason}`)
    }
    this.broadcastState()
    return false
  }

  onPlayerDisconnected(playerId: string): boolean {
    const seat = this.seatOfPlayer(playerId)
    if (!seat) return false
    seat.connected = false
    if (this.status === 'playing') {
      this.addSystemChat(`${seat.name} 连接中断，等待重连（${Math.round(DISCONNECT_GRACE_MS / 1000)} 秒）…`)
      return false
    }
    return this.removePlayer(playerId, '断开了连接')
  }

  private changeSetupMap(ref: RoomMapRef, layout?: LocalData | null): void {
    const next = prepareRoomMap(ref, layout)
    const moves: [RoomSeatView, RoomSeatView][] = []
    // Plan both sides before changing the room. A failed shrink must not
    // move anyone, discard a valid layout, or change a guest's readiness.
    for (const side of [0, 1] as const) {
      const limit = slotsOnSide(next.map.starts, side)
      const group = this.seats.filter(s => s.side === side)
      const overflow = group.filter(s => s.slotIndex > limit && s.role === 'human')
      const free = group.filter(s => s.slotIndex <= limit && s.role !== 'human' && !s.fixedCpu && !this.pendingTeams.has(s.team))
        .sort((a, b) => Number(a.role === 'cpu') - Number(b.role === 'cpu'))
      if (overflow.length > free.length) throw Error('新地图无法容纳当前两队玩家，请先调整席位或换一张更大的地图')
      overflow.forEach((seat, i) => moves.push([seat, free[i]]))
    }
    for (const [source, dest] of moves) this.movePlayer(source, dest)
    this.map = next.map
    this.customLayout = next.customLayout
    this.localRegion = next.region
    this.teamSize = slotsOnSide(this.map.starts, 0)
    this.mapRevision++
    this.invitations.reset()
  }

  updateRoom(
    client: ClientSession,
    msg: Extract<ClientMessage, {type: 'update_room'}>,
  ): void {
    if (this.status !== 'lobby') {
      this.sendError(client, '对局进行中无法修改房间配置')
      return
    }
    if (client.playerId !== this.hostPlayerId) {
      this.sendError(client, '只有房主可以修改房间设置')
      return
    }
    if (this.lockedForLaunch) {
      this.sendError(client, '公开桌已进入开战倒计时，不能更改设置')
      return
    }
    if (msg.rosterMode !== undefined && !isValidRosterMode(msg.rosterMode)) {
      this.sendError(client, '无效的人族编制')
      return
    }
    if (msg.rules !== undefined && !isMatchRules(msg.rules)) {
      this.sendError(client, '对战规则无效')
      return
    }
    let layoutChanged = false
    if (this.mapBased && (msg.map || msg.customLayout !== undefined)) {
      try {
        this.changeSetupMap(msg.map ?? this.map, msg.customLayout)
        layoutChanged = true
      } catch (err) {
        this.sendError(client, err instanceof Error ? err.message : '地图校验失败')
        return
      }
    }
    this.cancelCountdown('房间设置已更改，开战倒计时已取消', false)
    if (msg.name !== undefined) {
      this.name = sanitizeName(msg.name, this.name)
    }
    if (typeof msg.isPrivate === 'boolean' && msg.isPrivate !== this.isPrivate) {
      this.isPrivate = msg.isPrivate
      if (this.mapBased) {
        this.recruitingSince = this.publicTable ? Date.now() : 0
        this.resetGuestReadiness()
      }
    }
    if (msg.password !== undefined) {
      this.invitations.reset()
      this.setPassword(msg.password)
      this.addSystemChat(this.passwordHash ? '房主已更新房间密码' : '房主已移除房间密码')
    }
    if (!this.mapBased && msg.teamSize && msg.teamSize >= 1 && msg.teamSize <= 4 && msg.teamSize !== this.teamSize) {
      // Ensure no human is stranded beyond the new teamSize: move them into open slots first.
      const stranded = this.seats.filter(s => s.slotIndex > msg.teamSize! && s.role === 'human' && s.playerId)
      const destinations = this.seats.filter(d => d.slotIndex <= msg.teamSize! && d.role !== 'human')
        .sort((a, b) => Number(a.role === 'cpu') - Number(b.role === 'cpu'))
      if (destinations.length < stranded.length) {
        this.sendError(client, `当前有 ${this.humanSeats().length} 名玩家，无法缩减为 ${msg.teamSize}V${msg.teamSize}`)
        return
      }
      stranded.forEach((s, i) => this.movePlayer(s, destinations[i]))
      this.teamSize = msg.teamSize
      this.addSystemChat(`对战规模已调整为 ${this.teamSize}V${this.teamSize}`)
    }
    if (msg.scenario && (msg.scenario === 'sc2' || msg.scenario === 'classic' || msg.scenario === 'training')) {
      this.scenario = msg.scenario
    }
    if (msg.syncMode !== undefined && isValidSyncMode(msg.syncMode) && msg.syncMode !== this.syncMode) {
      this.syncMode = msg.syncMode
      this.addSystemChat(
        `同步模式已切换为：${this.syncMode === 'lockstep' ? '帧同步（转发服 · 极省算力）' : '状态同步（权威服）'}`,
      )
    }
    // Legacy update_room requests may change the host's own choice only.
    const host = this.seatOfPlayer(client.playerId)
    if (msg.rosterMode && host) host.rosterMode = msg.rosterMode
    if (!this.mapBased && msg.map && isValidMapId(msg.map.mapId)) {
      this.map = {
        mapId: msg.map.mapId,
        title: String(msg.map.title ?? msg.map.mapId).slice(0, 64),
        starts: Math.max(2, Math.min(8, Math.trunc(msg.map.starts || 2))),
        ...(msg.map.catalogId ? {catalogId: msg.map.catalogId} : {}),
        ...(msg.map.chunkFile ? {chunkFile: msg.map.chunkFile} : {}),
        ...(msg.map.blobKey ? {blobKey: msg.map.blobKey} : {}),
      }
      if (msg.map.mapId !== 'local') {
        this.customLayout = null
        this.localRegion = null
        layoutChanged = true
      }
    }
    if (!this.mapBased && msg.customLayout !== undefined) {
      if (msg.customLayout === null) {
        this.customLayout = null
        this.localRegion = null
        layoutChanged = true
      } else {
        try {
          const region = makeLocalRegion(msg.customLayout)
          this.customLayout = msg.customLayout
          this.localRegion = region
          this.map = {
            ...this.map,
            mapId: 'local',
            starts: msg.customLayout.starts.length,
            hasCustomLayout: true,
          }
          layoutChanged = true
        } catch (err) {
          this.sendError(client, '自定义地图校验失败：' + (err instanceof Error ? err.message : String(err)))
          return
        }
      }
    }
    // Reset non-host ready flags when map or mode changes
    if (msg.rules !== undefined) this.configuredRules = msg.rules
    if (msg.rules || msg.map || (!this.mapBased && msg.teamSize) || msg.rosterMode || msg.syncMode || msg.customLayout !== undefined) {
      this.resetGuestReadiness()
    }
    this.broadcastState(layoutChanged)
  }

  updateSeat(
    client: ClientSession,
    msg: Extract<ClientMessage, {type: 'update_seat'}>,
  ): void {
    if (this.status !== 'lobby') {
      this.sendError(client, '对局进行中无法修改席位')
      return
    }
    if (this.lockedForLaunch) {
      this.sendError(client, '公开桌已进入开战倒计时，不能更改席位')
      return
    }
    const target = this.activeSeats().find(s => s.team === msg.team)
    if (!target) {
      this.sendError(client, '无效的席位编号')
      return
    }
    const isHost = client.playerId === this.hostPlayerId
    const mySeat = this.seatOfPlayer(client.playerId)
    if (!mySeat) return
    if (msg.rosterMode !== undefined && !isValidRosterMode(msg.rosterMode)) {
      this.sendError(client, '无效的人族编制')
      return
    }
    if (this.countdownEndsAt !== null) {
      this.cancelCountdown('席位或准备状态变动，开战倒计时已取消', false)
    }

    // A map-based room keeps unclaimed seats playable as computers.
    if (msg.takeSeat) {
      if (target === mySeat) return
      if (this.mapBased ? !this.canRecruit(target) : target.role !== 'open' && target.role !== 'empty') {
        this.sendError(client, '目标席位已被占用')
        return
      }
      this.movePlayer(mySeat, target)
      if (isHost || this.mapBased) this.resetGuestReadiness()
      this.broadcastState()
      return
    }

    // Kick another human (host only)
    if (msg.kick) {
      if (!isHost) {
        this.sendError(client, '只有房主可以移出玩家')
        return
      }
      if (target.role !== 'human' || !target.playerId || target.playerId === this.hostPlayerId) return
      const kickedClient = this.manager.getClient(target.playerId)
      const kickedId = target.playerId
      this.removePlayer(kickedId, '被房主移出房间')
      if (kickedClient?.ws) {
        kickedClient.ws.sendText(JSON.stringify({type: 'room_closed', code: this.code, reason: '你已被房主移出房间'} satisfies ServerMessage))
      }
      return
    }

    // Transfer host privileges to another human player (host only)
    if (msg.transferHost) {
      if (!isHost) {
        this.sendError(client, '只有房主可以移交房主权限')
        return
      }
      if (target.role !== 'human' || !target.playerId || target.playerId === this.hostPlayerId) return
      const prevHost = mySeat
      this.invitations.reset()
      this.hostPlayerId = target.playerId
      prevHost.isHost = false
      prevHost.ready = this.publicTable
      target.isHost = true
      target.ready = true
      this.addSystemChat(`${prevHost.name} 将房主权限移交给了 ${target.name}`)
      this.broadcastState()
      return
    }

    // Human choices always belong to the connected player, including the host.
    if (target === mySeat) {
      const race = isValidSeatRace(msg.race) ? msg.race : target.race
      const rosterMode = msg.rosterMode ?? target.rosterMode
      if (target.race !== race || target.rosterMode !== rosterMode) {
        target.race = race
        target.rosterMode = rosterMode
        if (isHost) this.resetGuestReadiness()
        else target.ready = this.publicTable
      } else if (typeof msg.ready === 'boolean') target.ready = this.publicTable || isHost || msg.ready
      this.broadcastState()
      return
    }

    // Host edits non-human seats (cpu / open / empty / race / aiProfile)
    if (!isHost) {
      this.sendError(client, '只有房主可以编辑其他席位')
      return
    }
    if (target.role === 'human') {
      this.sendError(client, '无法直接覆盖已就座的玩家，可先移出')
      return
    }
    if(this.pendingTeams.has(target.team)){
      this.sendError(client,'席位正在等待匹配确认，暂时不能修改')
      return
    }
    const previousRole = target.role
    if (msg.role === 'empty' || msg.role === 'open') {
      if (msg.role === 'empty') this.invitations.revoke(target.team)
      clearSeat(target, msg.role)
      if (previousRole === 'cpu') this.resetGuestReadiness()
    } else if (msg.role === 'cpu' || target.role === 'cpu') {
      const race = isValidSeatRace(msg.race) ? msg.race : target.race
      const rosterMode = msg.rosterMode ?? target.rosterMode ?? 'custom'
      const profile = isValidAiProfile(msg.aiProfile) ? msg.aiProfile : target.aiProfile
      const fixed = this.mapBased && (typeof msg.fixedCpu === 'boolean' ? msg.fixedCpu : !!target.fixedCpu)
      if (previousRole !== 'cpu' || target.race !== race || target.rosterMode !== rosterMode ||
          target.aiProfile !== profile || fixed !== !!target.fixedCpu) {
        this.resetGuestReadiness()
      }
      if (fixed) {
        this.invitations.revoke(target.team)
        target.fixedCpu = true
      } else delete target.fixedCpu
      target.role = 'cpu'
      target.ready = true
      target.race = race
      target.rosterMode = rosterMode
      target.aiProfile = profile
    }
    this.broadcastState()
  }

  cancelCountdown(reason?: string, broadcast = true): void {
    if (this.countdownTimer) {
      clearTimeout(this.countdownTimer)
      this.countdownTimer = null
    }
    if (this.countdownEndsAt === null) return
    this.countdownEndsAt = null
    if (reason) this.addSystemChat(reason)
    if (broadcast) this.broadcastState()
  }

  onCancelCountdown(client: ClientSession): void {
    if (this.status !== 'lobby' || this.countdownEndsAt === null) return
    if (this.publicTable) {
      this.sendError(client, '公开桌人齐后自动开战，离桌才会中断倒计时')
      return
    }
    if (client.playerId !== this.hostPlayerId) {
      this.sendError(client, '只有房主可以直接取消倒计时（取消准备也可中止）')
      return
    }
    this.cancelCountdown('房主已取消开战倒计时', true)
  }

  shuffleTeams(client: ClientSession): void {
    if (this.status !== 'lobby') {
      this.sendError(client, '对局进行中无法调整分队')
      return
    }
    if (client.playerId !== this.hostPlayerId) {
      this.sendError(client, '只有房主可以随机打乱分队')
      return
    }
    if (this.lockedForLaunch || this.pendingTeams.size) {
      this.sendError(client, '匹配确认或开战倒计时中，不能重排分队')
      return
    }
    const active = this.activeSeats().filter(s => !this.mapBased || (s.role !== 'empty' && !s.fixedCpu))
    const combatants = active
      .filter(s => s.role === 'human' || s.role === 'cpu')
      .map(s => ({...s}))
    if (combatants.length < 2) {
      this.sendError(client, '至少需要 2 名参战席位才能随机分队')
      return
    }
    this.cancelCountdown('房主重排分队，开战倒计时已取消', false)
    this.invitations.reset()
    this.displaced.clear()
    shuffleInPlace(combatants)

    for (const s of active) clearSeat(s, 'open')
    const side0Slots = active.filter(s => s.side === 0).sort((a, b) => a.slotIndex - b.slotIndex)
    const side1Slots = active.filter(s => s.side === 1).sort((a, b) => a.slotIndex - b.slotIndex)
    let i0 = 0
    let i1 = 0
    for (let k = 0; k < combatants.length; k++) {
      const src = combatants[k]
      const pickSide0 = (k % 2 === 0 && i0 < side0Slots.length) || i1 >= side1Slots.length
      const dst = pickSide0 ? side0Slots[i0++] : side1Slots[i1++]
      if (!dst) continue
      dst.role = src.role
      dst.playerId = src.playerId
      dst.name = src.name
      dst.race = src.race
      dst.rosterMode = src.rosterMode ?? 'custom'
      dst.aiProfile = src.aiProfile
      dst.connected = src.connected
      dst.isHost = src.role === 'human' && src.playerId === this.hostPlayerId
      dst.ready = this.publicTable || src.role === 'cpu' || dst.isHost
    }
    this.addSystemChat('房主已随机打乱阵营分队')
    this.broadcastState()
  }

  private validateMatchReady(): {ok: true; combatants: RoomSeatView[]; side0: RoomSeatView[]; side1: RoomSeatView[]} | {ok: false; message: string} {
    const active = this.activeSeats()
    const combatants = active.filter(s => s.role === 'human' || s.role === 'cpu')
    const side0 = combatants.filter(s => s.side === 0)
    const side1 = combatants.filter(s => s.side === 1)
    if (side0.length === 0 || side1.length === 0) {
      return {ok: false, message: '双方至少各需要 1 名玩家或电脑才能开战'}
    }
    if (this.publicTable) {
      if (this.pendingTeams.size || active.some(s => recruitable(s, true))) {
        return {ok: false, message: '正在等待其他玩家入座'}
      }
      const humans = combatants.filter(s => s.role === 'human')
      if (humans.length < 2 || humans.some(s => !s.connected || !s.playerId || !this.manager.getClient(s.playerId)?.ws?.isOpen)) {
        return {ok: false, message: '公开桌至少需要两名真人，且所有人都要保持连接'}
      }
    } else {
      const unready = combatants.filter(s => s.role === 'human' && s.playerId !== this.hostPlayerId && !s.ready)
      if (unready.length > 0) {
        return {ok: false, message: `尚有玩家未准备：${unready.map(u => u.name).join('、')}`}
      }
    }
    if (this.map.mapId === 'local' && !this.customLayout) {
      return {ok: false, message: '请先由房主上传或选择有效的自定义地图'}
    }
    const maxStarts = this.map.mapId === 'local' && this.customLayout
      ? this.customLayout.starts.length
      : this.map.starts
    if (combatants.length > maxStarts) {
      return {
        ok: false,
        message: `当前地图「${this.map.title}」仅有 ${maxStarts} 个出生点，无法容纳 ${combatants.length} 席开战；请从地图库切换更大地图或减少席位`,
      }
    }
    return {ok: true, combatants, side0, side1}
  }

  /** Called while publishing the room list. Only the later timer may republish it. */
  checkAutoStart(): void {
    if (!this.publicTable || this.status !== 'lobby') return
    if (!this.validateMatchReady().ok) {
      if (this.countdownEndsAt !== null) this.cancelCountdown('有人离桌，继续招募玩家')
      return
    }
    if (this.countdownEndsAt === null) this.beginCountdown()
  }

  private beginCountdown(): void {
    const delay = this.publicTable ? PUBLIC_COUNTDOWN_MS : COUNTDOWN_MS
    this.countdownEndsAt = Date.now() + delay
    this.addSystemChat(this.publicTable ? '玩家已到齐，5 秒后自动开战。' : '战区点火倒计时：3 秒后正式部署（房主可随时取消）…')
    this.broadcastState()
    this.countdownTimer = setTimeout(() => {
      this.countdownTimer = null
      this.countdownEndsAt = null
      if (this.status !== 'lobby') return
      const recheck = this.validateMatchReady()
      if (recheck.ok === false) {
        this.addSystemChat('开战条件已变更，部署已取消：' + recheck.message)
        this.broadcastState()
      } else {
        const host = this.manager.getClient(this.hostPlayerId)
        this.launchAuthoritativeMatch(recheck.combatants, recheck.side0, recheck.side1, host)
      }
      this.manager.broadcastRoomList()
    }, delay)
  }

  startMatch(client: ClientSession, opts?: {immediate?: boolean}): void {
    if (this.status !== 'lobby') {
      this.sendError(client, '对局已经在进行中')
      return
    }
    if (this.publicTable) {
      this.sendError(client, '公开桌将在所有玩家入座后自动开战')
      return
    }
    if (!opts?.immediate && client.playerId !== this.hostPlayerId) {
      this.sendError(client, '只有房主可以开始游戏')
      return
    }
    const check = this.validateMatchReady()
    if (check.ok === false) {
      this.sendError(client, check.message)
      return
    }
    if (!opts?.immediate) {
      if (this.countdownEndsAt === null) this.beginCountdown()
      return
    }
    this.launchAuthoritativeMatch(check.combatants, check.side0, check.side1, client)
  }

  private closeRecruitment(): void {
    if (!this.publicTable) return
    this.isPrivate = true
    this.recruitingSince = 0
    this.resetGuestReadiness()
  }

  private recordStateAction(action: LockstepAction): void {
    if (!this.sim) return
    this.matchActionLog.push({tick: this.sim.tick, action})
  }

  private cancelPendingSwitch(): void {
    if (!this.switchPending) return
    clearTimeout(this.switchPending.timer)
    this.switchPending = null
  }

  private launchAuthoritativeMatch(
    combatants: RoomSeatView[],
    side0: RoomSeatView[],
    side1: RoomSeatView[],
    notifyClient?: ClientSession,
  ): void {
    if (this.countdownTimer) {
      clearTimeout(this.countdownTimer)
      this.countdownTimer = null
    }
    this.countdownEndsAt = null
    this.cancelPendingSwitch()

    const seats: MatchSeatSpec[] = combatants.map(s => ({
      team: s.team,
      side: s.side,
      slotIndex: s.slotIndex,
      kind: s.role === 'human' ? 'human' : 'ai',
      name: s.role === 'human' ? s.name : `电脑 ${s.side === 0 ? '友' : '敌'}${s.slotIndex}`,
      race: resolveRace(s.race, this.rules),
      ...(this.rules ? {rules: this.rules} : {}),
      rosterMode: s.rosterMode ?? 'custom',
      aiProfile: s.role === 'human' ? 'none' : s.aiProfile,
      color: s.color,
    }))
    this.resolvedSeats = seats
    this.matchSeed = (randomBytes(4).readUInt32LE(0) >>> 0) || 1
    this.matchActionLog = []
    this.serverActionSeq = 0
    this.lockstepStepTicks = LOCKSTEP_DEFAULT_STEP_TICKS
    this.lockstepTurn = 0
    this.lockstepTick = 0
    this.lockstepPendingActions = []
    this.lockstepChecksums.clear()
    this.lockstepMatchOverReports.clear()
    this.desyncReportedTicks.clear()

    if (this.syncMode === 'state') {
      try {
        this.simBundle = this.withLocalRegion(() =>
          createMultiplayerSim({
            scenario: 'sc2',
            map: this.map.mapId,
            seats,
            matchSeed: this.matchSeed,
            customLayout: this.customLayout,
          }),
        )
        this.sim = this.simBundle.sim
      } catch (err) {
        if (notifyClient) {
          this.sendError(notifyClient, '战区初始化失败：' + (err instanceof Error ? err.message : String(err)))
        }
        this.sim = null
        this.simBundle = null
        // A bad layout must not retry automatically every five seconds.
        this.closeRecruitment()
        this.broadcastState()
        return
      }
    } else {
      // Pure Lockstep Relay mode: ZERO server simulation CPU or Sim heap!
      this.sim = null
      this.simBundle = null
    }

    this.invitations.reset()
    this.status = 'playing'
    this.matchStarted = false
    this.recordVictory = this.scenario === 'training' ? undefined : this.manager.trackTavernMatch(seats,combatants)
    this.matchPlayers.clear()

    for (const s of combatants) {
      if (s.role !== 'human' || !s.playerId) continue
      this.matchPlayers.set(s.playerId, {
        playerId: s.playerId,
        team: s.team,
        side: s.side,
        ready: false,
        needFullResync: true,
      })
    }

    const modeTag = this.syncMode === 'lockstep' ? '帧同步·转发服' : '状态同步·权威服'
    this.addSystemChat(`战区部署开始 · ${this.map.title}（${side0.length}V${side1.length} · ${modeTag}）`)
    this.broadcastState()

    for (const [playerId, mp] of this.matchPlayers) {
      const c = this.manager.getClient(playerId)
      if (c?.ws) this.sendMatchStart(c.ws, mp)
    }

    // Start simulation or lockstep turn relay once all players signal match_ready or timeout expires.
    if (this.readyTimer) clearTimeout(this.readyTimer)
    this.readyTimer = setTimeout(() => {
      this.readyTimer = null
      this.beginSimulationClock()
    }, READY_TIMEOUT_MS)
  }

  onMatchReady(client: ClientSession): void {
    const mp = this.matchPlayers.get(client.playerId)
    if (!mp || this.status !== 'playing') return
    if (this.syncMode === 'state' && !this.sim) return
    mp.ready = true
    mp.needFullResync = true
    if (this.syncMode === 'state') {
      this.sendFrameToPlayer(mp, true)
    } else if (this.matchStarted && this.lockstepTick > 0) {
      // Reconnecting client in lockstep mode catches up via deterministic action log replay
      client.ws?.sendText(JSON.stringify({
        type: 'sync_mode_switch',
        toMode: 'lockstep',
        handoffTick: this.lockstepTick,
        matchSeed: this.matchSeed,
        expectedHash: 0,
        turnStepTicks: this.lockstepStepTicks,
        startTurn: this.lockstepTurn,
        actionLog: this.matchActionLog,
      } satisfies ServerMessage))
    }
    if (!this.matchStarted) {
      const allReady = Array.from(this.matchPlayers.values()).every(p => {
        const c = this.manager.getClient(p.playerId)
        return p.ready || !c?.ws?.isOpen
      })
      if (allReady) {
        if (this.readyTimer) {
          clearTimeout(this.readyTimer)
          this.readyTimer = null
        }
        this.beginSimulationClock()
      }
    }
  }

  private resumePlayerInMatch(client: ClientSession, seat: RoomSeatView): void {
    const mp = this.matchPlayers.get(client.playerId)
    if (!mp || this.status !== 'playing' || !client.ws) return
    if (this.syncMode === 'state' && !this.sim) return
    seat.connected = true
    mp.needFullResync = true
    this.sendMatchStart(client.ws, mp)
    this.addSystemChat(`${client.name} 已重新连接战区`)
  }

  private sendMatchStart(ws: WsConnection, mp: MatchPlayerState): void {
    const resolved = this.resolvedSeats.find(s => s.team === mp.team)
    if (!resolved) return
    const start: MultiplayerMatchStart = {
      roomCode: this.code,
      mapId: this.map.mapId,
      mapTitle: this.map.title,
      catalogId: this.map.catalogId,
      chunkFile: this.map.chunkFile,
      blobKey: this.map.blobKey,
      hasCustomLayout: Boolean(this.customLayout),
      scenario: 'sc2',
      rosterMode: resolved.rosterMode ?? 'custom',
      viewerTeam: mp.team,
      viewerSide: mp.side,
      playerRace: resolved.race,
      seats: this.resolvedSeats,
      syncMode: this.syncMode,
      transport: 'server',
      matchSeed: this.matchSeed,
      turnStepTicks: this.lockstepStepTicks,
      inputDelayTurns: LOCKSTEP_DEFAULT_DELAY_TURNS,
    }
    ws.sendText(encodeRoomMessage({
      type: 'match_starting',
      start,
      ...(this.customLayout ? {customLayout: this.customLayout} : {}),
    } satisfies ServerMessage))
  }

  private beginSimulationClock(): void {
    if (this.matchStarted || this.status !== 'playing') return
    if (this.syncMode === 'state') {
      if (!this.sim) return
      this.matchStarted = true
      this.sendFramesToAll(true)
      this.tickTimer = setInterval(() => this.stepTick(), TICK_MS)
      return
    }
    this.matchStarted = true
    this.lockstepTimer = setInterval(() => this.emitLockstepTurn(), TICK_MS * this.lockstepStepTicks)
  }

  onMatchCommand(client: ClientSession, msg: Extract<ClientMessage, {type: 'match_cmd'}>): void {
    const mp = this.matchPlayers.get(client.playerId)
    if (!mp || this.status !== 'playing' || !this.matchStarted || this.switchPending) return
    if (this.syncMode !== 'state' || !this.sim) return
    this.recordStateAction({kind: 'cmd', team: mp.team, seq: ++this.serverActionSeq, command: msg.command})
    this.withLocalRegion(() => {
      this.sim!.command(msg.command, mp.team)
    })
  }

  onMatchPlan(client: ClientSession, msg: Extract<ClientMessage, {type: 'match_plan'}>): void {
    const mp = this.matchPlayers.get(client.playerId)
    if (!mp || this.status !== 'playing' || this.switchPending) return
    if (this.syncMode !== 'state' || !this.simBundle) return
    const action: LockstepAction = {kind: 'plan', team: mp.team, seq: ++this.serverActionSeq, value: msg.value}
    this.recordStateAction(action)
    applyLockstepAction(this.simBundle.sim, this.simBundle.teamPlans, action)
  }

  onMatchSurrender(client: ClientSession): void {
    const mp = this.matchPlayers.get(client.playerId)
    if (!mp || this.status !== 'playing') return
    if (this.syncMode === 'lockstep') {
      this.lockstepPendingActions.push({kind: 'surrender', team: mp.team, seq: ++this.serverActionSeq})
      return
    }
    if (!this.sim) return
    this.recordStateAction({kind: 'surrender', team: mp.team, seq: ++this.serverActionSeq})
    this.withLocalRegion(() => {
      this.sim!.surrender(mp.team)
    })
    this.sendFramesToAll(false)
    if (this.sim.winner !== null) {
      this.finishMatch()
    }
  }

  onLockstepInput(client: ClientSession, msg: Extract<ClientMessage, {type: 'lockstep_input'}>): void {
    const mp = this.matchPlayers.get(client.playerId)
    if (!mp || this.status !== 'playing' || !this.matchStarted || this.syncMode !== 'lockstep' || this.switchPending) return
    const a = msg.action
    if (!a || typeof a.kind !== 'string') return
    // Always enforce server-authenticated team ownership.
    const seq = Number.isFinite(a.seq) ? Math.trunc(a.seq) : ++this.serverActionSeq
    if (a.kind === 'cmd') {
      this.lockstepPendingActions.push({kind: 'cmd', team: mp.team, seq, command: a.command})
    } else if (a.kind === 'plan') {
      this.lockstepPendingActions.push({kind: 'plan', team: mp.team, seq, value: a.value})
    } else if (a.kind === 'surrender') {
      this.lockstepPendingActions.push({kind: 'surrender', team: mp.team, seq})
    }
  }

  onLockstepChecksum(client: ClientSession, msg: Extract<ClientMessage, {type: 'lockstep_checksum'}>): void {
    const mp = this.matchPlayers.get(client.playerId)
    if (!mp || this.status !== 'playing' || this.syncMode !== 'lockstep') return
    const tick = Math.trunc(msg.tick)
    const hash = msg.hash >>> 0
    let bucket = this.lockstepChecksums.get(tick)
    if (!bucket) {
      bucket = new Map<number, number>()
      this.lockstepChecksums.set(tick, bucket)
    }
    bucket.set(mp.team, hash)
    if (bucket.size >= 2 && !this.desyncReportedTicks.has(tick)) {
      let expectedHash: number | undefined
      let actualHash: number | undefined
      for (const h of bucket.values()) {
        if (expectedHash === undefined) expectedHash = h
        else if (h !== expectedHash) {
          actualHash = h
          break
        }
      }
      if (actualHash !== undefined && expectedHash !== undefined) {
        this.desyncReportedTicks.add(tick)
        const teams = Array.from(bucket.keys()).sort((a, b) => a - b)
        this.broadcast({
          type: 'lockstep_desync',
          tick,
          expectedHash,
          actualHash,
          teams,
        })
        this.addSystemChat(`检测到帧同步偏差（tick ${tick}），房主可在暂停菜单一键切回「状态同步」纠正`)
      }
    }
    // Prune stale checksum buckets
    if (this.lockstepChecksums.size > 24) {
      const cutoff = tick - 240
      for (const k of this.lockstepChecksums.keys()) {
        if (k < cutoff) this.lockstepChecksums.delete(k)
      }
    }
  }

  onLockstepMatchOver(client: ClientSession, msg: Extract<ClientMessage, {type: 'lockstep_match_over'}>): void {
    const mp = this.matchPlayers.get(client.playerId)
    if (!mp || this.status !== 'playing' || this.syncMode !== 'lockstep') return
    this.lockstepMatchOverReports.set(mp.team, {
      tick: Math.trunc(msg.tick),
      winnerSide: msg.winnerSide,
      hash: msg.hash >>> 0,
    })
    let connectedHumans = 0
    for (const p of this.matchPlayers.values()) {
      if (this.manager.getClient(p.playerId)?.ws?.isOpen) connectedHumans++
    }
    const needed = Math.max(1, Math.ceil(connectedHumans / 2))
    if (this.lockstepMatchOverReports.size >= needed) {
      this.finishMatch(msg.winnerSide)
    }
  }

  onRequestSyncSwitch(client: ClientSession, msg: Extract<ClientMessage, {type: 'request_sync_switch'}>): void {
    if (this.status !== 'playing' || !this.matchStarted) {
      this.sendError(client, '仅在对局进行中可热切换同步模式')
      return
    }
    if (client.playerId !== this.hostPlayerId) {
      this.sendError(client, '只有房主可以切换对局同步模式')
      return
    }
    if (!isValidSyncMode(msg.toMode)) {
      this.sendError(client, '无效的同步模式')
      return
    }
    if (this.switchPending) {
      this.sendError(client, '正在切换同步模式，请稍候…')
      return
    }
    if (msg.toMode === this.syncMode) return

    if (msg.toMode === 'lockstep') {
      // State Sync -> Lockstep Relay: freeze server Sim, send action log + expected hash, wait for client catch-up.
      if (!this.sim) return
      if (this.tickTimer) {
        clearInterval(this.tickTimer)
        this.tickTimer = null
      }
      const handoffTick = this.sim.tick
      const expectedHash = this.sim.stateHash()
      const timer = setTimeout(() => {
        this.finalizeStateToLockstep()
      }, SWITCH_TIMEOUT_MS)
      this.switchPending = {
        toMode: 'lockstep',
        handoffTick,
        expectedHash,
        readyPlayers: new Set(),
        timer,
      }
      this.broadcast({
        type: 'sync_mode_switch',
        toMode: 'lockstep',
        handoffTick,
        matchSeed: this.matchSeed,
        expectedHash,
        turnStepTicks: this.lockstepStepTicks,
        startTurn: 0,
        actionLog: this.matchActionLog,
      })
      return
    }

    // Lockstep Relay -> State Sync: pause turn relay, deterministically rebuild server Sim to handoffTick!
    if (this.lockstepTimer) {
      clearInterval(this.lockstepTimer)
      this.lockstepTimer = null
    }
    const handoffTick = this.lockstepTick
    let bundle: MultiplayerSimBundle
    let expectedHash = 0
    try {
      bundle = this.withLocalRegion(() =>
        createMultiplayerSim({
          scenario: 'sc2',
          map: this.map.mapId,
          seats: this.resolvedSeats,
          matchSeed: this.matchSeed,
          customLayout: this.customLayout,
        }),
      )
      expectedHash = this.withLocalRegion(() =>
        replayMatchToTick(bundle, this.matchActionLog, handoffTick),
      )
    } catch (err) {
      this.sendError(client, '切回状态同步失败：' + (err instanceof Error ? err.message : String(err)))
      this.lockstepTimer = setInterval(() => this.emitLockstepTurn(), TICK_MS * this.lockstepStepTicks)
      return
    }
    this.simBundle = bundle
    this.sim = bundle.sim
    this.syncMode = 'state'
    this.desyncReportedTicks.clear()
    this.lockstepChecksums.clear()
    this.lockstepMatchOverReports.clear()
    for (const mp of this.matchPlayers.values()) {
      mp.lastBaseline = undefined
      mp.needFullResync = true
    }
    this.broadcast({
      type: 'sync_mode_switch',
      toMode: 'state',
      handoffTick,
      matchSeed: this.matchSeed,
      expectedHash,
      turnStepTicks: this.lockstepStepTicks,
    })
    this.broadcast({
      type: 'sync_mode_switched',
      activeMode: 'state',
      handoffTick,
    })
    this.addSystemChat(`房主已将对局切换为「状态同步（权威服）」（tick ${handoffTick}）`)
    this.broadcastState()
    this.sendFramesToAll(true)
    this.tickTimer = setInterval(() => this.stepTick(), TICK_MS)
  }

  onSyncSwitchReady(client: ClientSession, msg: Extract<ClientMessage, {type: 'sync_switch_ready'}>): void {
    const pending = this.switchPending
    if (!pending) {
      // Late-join or mid-match reconnect catch-up in lockstep mode:
      // acknowledge completion to this client so it clears `syncSwitching`.
      if (this.status === 'playing' && this.syncMode === 'lockstep' && this.matchPlayers.has(client.playerId)) {
        client.ws?.sendText(JSON.stringify({
          type: 'sync_mode_switched',
          activeMode: 'lockstep',
          handoffTick: msg.handoffTick,
        } satisfies ServerMessage))
      }
      return
    }
    if (pending.toMode !== 'lockstep') return
    if (!this.matchPlayers.has(client.playerId)) return
    if (msg.handoffTick !== pending.handoffTick) return

    if (pending.expectedHash !== 0 && (msg.hash >>> 0) !== (pending.expectedHash >>> 0)) {
      // Abort switch safely and keep authoritative server Sim running if any client hash mismatched!
      this.cancelPendingSwitch()
      this.addSystemChat(`切换帧同步校验未通过（${client.name} 哈希不一致），已保持「状态同步」继续对局`)
      this.broadcast({
        type: 'sync_mode_switched',
        activeMode: 'state',
        handoffTick: pending.handoffTick,
      })
      if (this.sim && !this.tickTimer) {
        this.sendFramesToAll(true)
        this.tickTimer = setInterval(() => this.stepTick(), TICK_MS)
      }
      return
    }

    pending.readyPlayers.add(client.playerId)
    const allReady = Array.from(this.matchPlayers.values()).every(p => {
      const c = this.manager.getClient(p.playerId)
      return pending.readyPlayers.has(p.playerId) || !c?.ws?.isOpen
    })
    if (allReady) {
      this.finalizeStateToLockstep()
    }
  }

  private finalizeStateToLockstep(): void {
    const pending = this.switchPending
    if (!pending || pending.toMode !== 'lockstep') return
    this.cancelPendingSwitch()
    // Free authoritative Sim on server immediately!
    this.sim = null
    this.simBundle = null
    this.syncMode = 'lockstep'
    this.lockstepTurn = 0
    this.lockstepTick = pending.handoffTick
    this.lockstepPendingActions = []
    this.lockstepChecksums.clear()
    this.lockstepMatchOverReports.clear()
    this.desyncReportedTicks.clear()
    this.broadcast({
      type: 'sync_mode_switched',
      activeMode: 'lockstep',
      handoffTick: pending.handoffTick,
    })
    this.addSystemChat(`房主已将对局热切换为「帧同步（转发服）」，服务器已释放逻辑算力（tick ${pending.handoffTick}）`)
    this.broadcastState()
    this.lockstepTimer = setInterval(() => this.emitLockstepTurn(), TICK_MS * this.lockstepStepTicks)
  }

  private emitLockstepTurn(): void {
    if (this.status !== 'playing' || this.syncMode !== 'lockstep' || this.switchPending) return
    const now = Date.now()
    let anyConnected = false
    let allAbandoned = true
    for (const mp of this.matchPlayers.values()) {
      const c = this.manager.getClient(mp.playerId)
      if (c?.ws?.isOpen) {
        anyConnected = true
        allAbandoned = false
      } else if (c && c.disconnectedAt && now - c.disconnectedAt <= DISCONNECT_GRACE_MS) {
        allAbandoned = false
      } else if (c && !c.ws?.isOpen && c.disconnectedAt && now - c.disconnectedAt > DISCONNECT_GRACE_MS) {
        this.lockstepPendingActions.push({kind: 'surrender', team: mp.team, seq: ++this.serverActionSeq})
        c.disconnectedAt = null
      }
    }
    if (!anyConnected && allAbandoned) {
      this.stopMatch('所有玩家长时间掉线，对局已自动关闭')
      this.manager.pruneEmptyRoom(this.code)
      return
    }

    const actions = this.lockstepPendingActions.length > 1
      ? this.lockstepPendingActions.slice().sort(compareLockstepActions)
      : this.lockstepPendingActions.slice()
    this.lockstepPendingActions.length = 0

    const bundle: LockstepTurnBundle = {
      turn: this.lockstepTurn++,
      fromTick: this.lockstepTick,
      stepTicks: this.lockstepStepTicks,
      actions,
    }
    for (let i = 0; i < actions.length; i++) {
      this.matchActionLog.push({tick: bundle.fromTick, action: actions[i]})
    }
    this.lockstepTick += bundle.stepTicks
    this.broadcast({type: 'lockstep_turn', bundle})
  }

  private connectedTeamsSet(): Set<number> {
    const set = new Set<number>()
    for (const mp of this.matchPlayers.values()) {
      const c = this.manager.getClient(mp.playerId)
      if (c?.ws?.isOpen) set.add(mp.team)
    }
    return set
  }

  private sendFrameToPlayer(mp: MatchPlayerState, forceFull: boolean): void {
    if (!this.sim) return
    const client = this.manager.getClient(mp.playerId)
    if (!client?.ws?.isOpen) return
    if (client.ws.bufferedAmount > BACKPRESSURE_LIMIT_BYTES) {
      mp.needFullResync = true
      return
    }
    const connectedTeams = this.connectedTeamsSet()
    const frame = this.withLocalRegion(() =>
      this.sim!.frame(mp.team, {preserveEvents: true, connectedTeams}),
    )
    const {patch, baseline} = encodeFrameDelta(
      forceFull || mp.needFullResync ? undefined : mp.lastBaseline,
      frame,
    )
    mp.lastBaseline = baseline
    mp.needFullResync = false
    client.ws.sendText(JSON.stringify({type: 'frame', patch} satisfies ServerMessage))
  }

  private sendFramesToAll(forceFull: boolean): void {
    if (!this.sim) return
    for (const mp of this.matchPlayers.values()) {
      this.sendFrameToPlayer(mp, forceFull)
    }
    this.sim.flushEvents()
  }

  private stepTick(): void {
    if (!this.sim || !this.simBundle || this.status !== 'playing' || this.syncMode !== 'state' || this.switchPending) return
    const t0 = performance.now()
    const now = Date.now()

    // Check prolonged disconnects during match
    let anyConnected = false
    let allAbandoned = true
    for (const mp of this.matchPlayers.values()) {
      const c = this.manager.getClient(mp.playerId)
      if (c?.ws?.isOpen) {
        anyConnected = true
        allAbandoned = false
      } else if (c && c.disconnectedAt && now - c.disconnectedAt <= DISCONNECT_GRACE_MS) {
        allAbandoned = false
      } else if (c && !c.ws?.isOpen && c.disconnectedAt && now - c.disconnectedAt > DISCONNECT_GRACE_MS) {
        this.recordStateAction({kind: 'surrender', team: mp.team, seq: ++this.serverActionSeq})
        this.withLocalRegion(() => this.sim!.surrender(mp.team))
        c.disconnectedAt = null
      }
    }
    if (!anyConnected && allAbandoned) {
      this.stopMatch('所有玩家长时间掉线，对局已自动关闭')
      this.manager.pruneEmptyRoom(this.code)
      return
    }

    this.withLocalRegion(() => {
      const {sim, teamPlans, sortedTeams} = this.simBundle!
      stepMultiplayerTick(sim, teamPlans, sortedTeams, this.connectedTeamsSet())
    })

    this.sendFramesToAll(false)

    const elapsed = performance.now() - t0
    this.manager.recordTickMs(elapsed)

    if (this.sim.winner !== null) {
      this.finishMatch()
    }
  }

  private finishMatch(explicitWinnerSide?: PlayerSide | null): void {
    const winnerSide = explicitWinnerSide !== undefined ? explicitWinnerSide : (this.sim?.winnerSide ?? null)
    // A relay can end on client reports. Only the authoritative simulator
    // may award persistent results, including after a switch back to state.
    if (this.matchStarted && this.syncMode === 'state' && this.sim && this.sim.winnerSide !== null) {
      this.recordVictory?.(this.sim.winnerSide)
    }
    this.stopMatch()
    this.broadcast({type: 'match_ended', winnerSide})
    // Reset seats back to lobby state for rematch
    for (const s of this.activeSeats()) {
      if (s.role === 'human') {
        const c = s.playerId ? this.manager.getClient(s.playerId) : undefined
        s.connected = Boolean(c?.ws?.isOpen)
        s.ready = s.playerId === this.hostPlayerId
      }
    }
    this.broadcastState()
    this.manager.broadcastRoomList()
  }

  stopMatch(reason?: string): void {
    if (this.countdownTimer) {
      clearTimeout(this.countdownTimer)
      this.countdownTimer = null
    }
    this.countdownEndsAt = null
    this.cancelPendingSwitch()
    if (this.readyTimer) {
      clearTimeout(this.readyTimer)
      this.readyTimer = null
    }
    if (this.tickTimer) {
      clearInterval(this.tickTimer)
      this.tickTimer = null
    }
    if (this.lockstepTimer) {
      clearInterval(this.lockstepTimer)
      this.lockstepTimer = null
    }
    this.matchStarted = false
    this.recordVictory = undefined
    // Preserve the roster for a rematch without starting an endless loop.
    if (this.status === 'playing') this.closeRecruitment()
    this.status = 'lobby'
    this.sim = null
    this.simBundle = null
    this.matchActionLog = []
    this.lockstepPendingActions = []
    this.lockstepChecksums.clear()
    this.lockstepMatchOverReports.clear()
    this.desyncReportedTicks.clear()
    this.matchPlayers.clear()
    if (reason) this.addSystemChat(reason)
  }

  dispose(): void {
    this.stopMatch()
  }

  private sendError(client: ClientSession, message: string): void {
    client.ws?.sendText(JSON.stringify({type: 'error', message} satisfies ServerMessage))
  }
}

export class RoomManager {
  private readonly clients = new Map<string, ClientSession>()
  private readonly tokens = new Map<string, string>() // token -> playerId
  private readonly rooms = new Map<string, GameRoom>()
  private readonly tavern = new Tavern(this.rooms, {
    available: id => !!this.freePlayer(id),
    valid: (race,rosterMode) => isValidRace(race) && isValidRosterMode(rosterMode),
    open: (host,guest) => this.openDuel(host,guest),
  })
  private readonly quick = new QuickMatchPool({
    rooms:this.rooms,
    client:id=>this.clients.get(id),
    party:id=>this.tavern.matchParty(id),
    publish:created=>this.broadcastRoomList(created),
    notify:(id,message)=>this.clients.get(id)?.ws?.sendText(JSON.stringify({type:'error',message} satisfies ServerMessage)),
    create:(map,rules,picks)=>{
      const host=picks.find(e=>e.team===SIDE_TEAM_IDS[0][0])!
      const first=this.clients.get(host.playerId)!
      const code=makeRoomCode(new Set(this.rooms.keys()))
      const room=new GameRoom(this,code,first,{
        mapBased:true, isPrivate:false, name:'快速匹配 · '+picks.length+' 人桌',
        map:map.map,customLayout:map.customLayout,rules,scenario:'sc2',rosterMode:host.rosterMode,
        race:host.race==='random'?'terran':host.race,
      })
      room.seatOfPlayer(first.playerId)!.race=host.race
      const guests=picks.filter(e=>e!==host).map(e=>({...e,client:this.clients.get(e.playerId)!}))
      if(room.map.starts!==picks.length || !room.admitMatched(guests)){
        room.dispose()
        return
      }
      this.rooms.set(code,room)
      first.roomCode=code
      return room
    },
  })
  private mmSweepTimer: ReturnType<typeof setInterval> | null = null
  private playerSeq = 0
  private tickSamples = 0
  private tickSumMs = 0
  private tickMaxMs = 0
  private readonly startedAt = Date.now()

  constructor() {
    this.mmSweepTimer = setInterval(() => this.sweepMatchmakingTimeouts(), 1000)
    this.mmSweepTimer.unref?.()
  }

  getClient(playerId: string): ClientSession | undefined {
    return this.clients.get(playerId)
  }

  teammateSide(playerId:string,room:GameRoom) {
    return this.tavern.teammateSide(playerId,room)
  }

  trackTavernMatch(seats:readonly MatchSeatSpec[], combatants:readonly RoomSeatView[]) {
    return this.tavern.trackMatch(seats,combatants)
  }

  private freePlayer(playerId:string): ClientSession | undefined {
    const client = this.clients.get(playerId)
    if (!client?.ws?.isOpen || client.roomCode || this.quick.has(playerId)) return
    return client
  }

  private openDuel(host:DuelSeat, guest:DuelSeat): GameRoom | undefined {
    const first = this.freePlayer(host.playerId)
    const second = this.freePlayer(guest.playerId)
    if (!first || !second || first === second) return
    const code = makeRoomCode(new Set(this.rooms.keys()))
    const room = new GameRoom(this,code,first,{
      name:'酒馆约战 · 1V1', teamSize:1, isPrivate:true, scenario:'sc2', rules:'starcraft',
      syncMode:'state', race:host.race, rosterMode:host.rosterMode,
    })
    this.rooms.set(code,room)
    first.roomCode = code
    // Normal admission sends the complete room to both players and leaves
    // the guest unready. A challenge never cancels matchmaking or starts play.
    const joined = room.joinPlayer(second,guest.race,guest.rosterMode)
    if (joined.ok) return room
    first.roomCode = null
    this.rooms.delete(code)
    room.dispose()
  }

  pruneEmptyRoom(code: string): void {
    const room = this.rooms.get(code)
    if (!room) return
    if (!room.humanSeats().some(s => s.connected)) {
      room.dispose()
      this.rooms.delete(code)
      this.broadcastRoomList()
    }
  }

  recordTickMs(ms: number): void {
    this.tickSamples++
    this.tickSumMs += ms
    if (ms > this.tickMaxMs) this.tickMaxMs = ms
    if (this.tickSamples >= 600) {
      this.tickSumMs = (this.tickSumMs / this.tickSamples) * 100
      this.tickSamples = 100
      this.tickMaxMs *= 0.85
    }
  }

  healthSnapshot() {
    let playingRooms = 0
    let stateSyncRooms = 0
    let lockstepRooms = 0
    for (const r of this.rooms.values()) {
      if (r.status === 'playing') {
        playingRooms++
        if (r.syncMode === 'lockstep') lockstepRooms++
        else stateSyncRooms++
      }
    }
    let connectedPlayers = 0
    for (const c of this.clients.values()) {
      if (c.ws?.isOpen) connectedPlayers++
    }
    const queuedPlayers = this.quick.size
    const mem = process.memoryUsage()
    return {
      ok: true,
      version: SERVER_VERSION,
      uptimeSec: Math.round((Date.now() - this.startedAt) / 1000),
      rooms: this.rooms.size,
      playingRooms,
      stateSyncRooms,
      lockstepRooms,
      connectedPlayers,
      queuedPlayers,
      tavern: this.tavern.healthSnapshot(),
      avgTickMs: this.tickSamples ? Number((this.tickSumMs / this.tickSamples).toFixed(2)) : 0,
      maxTickMs: Number(this.tickMaxMs.toFixed(2)),
      heapUsedMB: Number((mem.heapUsed / 1048576).toFixed(1)),
      rssMB: Number((mem.rss / 1048576).toFixed(1)),
    }
  }

  roomSummaries(): RoomSummary[] {
    return Array.from(this.rooms.values()).filter(r => !r.isPrivate).map(r => r.summary())
  }

  broadcastRoomList(created?: GameRoom): void {
    this.quick.refresh()
    for (const room of this.rooms.values()) room.checkAutoStart()
    const payload = JSON.stringify({type: 'room_list', rooms: this.roomSummaries()} satisfies ServerMessage)
    for (const c of this.clients.values()) {
      if (c.ws?.isOpen && (!c.roomCode || this.tavern.present(c.playerId))) {
        c.ws.sendText(payload)
      }
    }
    this.tavern.roomsChanged(created,this.quick.views())
    this.broadcastMatchmakingState()
  }

  attachConnection(ws: WsConnection): void {
    let boundClient: ClientSession | null = null

    ws.setHandlers({
      onMessage: raw => {
        let msg: ClientMessage
        try {
          msg = decodeRoomMessage<ClientMessage>(raw)
        } catch {
          ws.sendText(JSON.stringify({type: 'error', message: '无效的消息格式'} satisfies ServerMessage))
          return
        }
        if (!msg || typeof msg.type !== 'string') return

        if (msg.type === 'ping') {
          ws.sendText(JSON.stringify({type: 'pong', ts: msg.ts, serverNow: Date.now()} satisfies ServerMessage))
          return
        }

        if (msg.type === 'hello') {
          if (boundClient) return
          const existingId = msg.token ? this.tokens.get(msg.token) : undefined
          const existing = existingId ? this.clients.get(existingId) : undefined
          if (existing) {
            if (existing.ws && existing.ws !== ws) {
              // A room reconnect token never authorizes the new socket to act
              // as the previous tavern account, even if close is asynchronous.
              this.quick.leave(existing.playerId)
              this.tavern.disconnect(existing.playerId)
              existing.ws.close(1000, 'replaced by new session')
            }
            existing.ws = ws
            existing.disconnectedAt = null
            if (existing.tavernName) existing.name = existing.tavernName
            else if (msg.name) existing.name = sanitizeName(msg.name, existing.name)
            boundClient = existing
          } else {
            const playerId = 'p_' + (++this.playerSeq).toString(36) + '_' + randomBytes(2).toString('hex')
            const token = randomBytes(16).toString('hex')
            const name = sanitizeName(msg.name, `指挥官 ${this.playerSeq}`)
            boundClient = {playerId, token, name, ws, roomCode: null, disconnectedAt: null}
            this.clients.set(playerId, boundClient)
            this.tokens.set(token, playerId)
          }

          boundClient.lastMatchmaking=undefined
          const restoring = boundClient.roomCode ? this.rooms.get(boundClient.roomCode) : undefined
          ws.sendText(JSON.stringify({
            type: 'welcome',
            playerId: boundClient.playerId,
            token: boundClient.token,
            name: boundClient.name,
            serverVersion: SERVER_VERSION,
            supportsPreparation: true, supportsQuickMatch: true, serverNow:Date.now(),
            restoringRoom: restoring?.code,
          } satisfies ServerMessage))

          // If player was in an active room/match, restore it immediately
          if (restoring) {
            restoring.joinPlayer(boundClient)
            return
          }
          boundClient.roomCode = null
          ws.sendText(JSON.stringify({type: 'room_list', rooms: this.roomSummaries()} satisfies ServerMessage))
          ws.sendText(JSON.stringify({type: 'mm_state', matchmaking: this.matchmakingSnapshotFor(boundClient.playerId)} satisfies ServerMessage))
          return
        }

        if (!boundClient || boundClient.ws !== ws) {
          ws.sendText(JSON.stringify({type: 'error', message: '请先完成连接握手'} satisfies ServerMessage))
          return
        }

        this.handleClientMessage(boundClient, msg)
      },
      onClose: () => {
        if (!boundClient || boundClient.ws !== ws) return
        boundClient.ws = null
        boundClient.disconnectedAt = Date.now()
        this.tavern.disconnect(boundClient.playerId)
        this.quick.leave(boundClient.playerId)
        if (boundClient.roomCode) {
          const room = this.rooms.get(boundClient.roomCode)
          if (room) {
            const empty = room.onPlayerDisconnected(boundClient.playerId)
            if (empty) this.rooms.delete(room.code)
            this.broadcastRoomList()
          }
        }
      },
    })
  }

  private handleClientMessage(client: ClientSession, msg: ClientMessage): void {
    switch (msg.type) {
      case 'tavern':
      case 'set_name': {
        const previous = client.name
        if (msg.type === 'tavern') {
          this.tavern.handle(client, msg)
          if (this.quick.active && ['enter','join_party','leave_party'].includes(msg.action)) this.broadcastRoomList()
          if (msg.action === 'enter' && client.roomCode && this.tavern.present(client.playerId)) {
            client.ws?.sendText(JSON.stringify({type: 'room_list', rooms: this.roomSummaries()} satisfies ServerMessage))
          }
        } else if (!this.tavern.rename(client, msg.name)) {
          client.name = sanitizeName(msg.name, client.name)
        }
        if (client.roomCode && previous !== client.name) {
          const room = this.rooms.get(client.roomCode)
          const seat = room?.seatOfPlayer(client.playerId)
          if (seat && room) {
            seat.name = client.name
            room.broadcastState()
            this.broadcastRoomList()
          }
        }
        return
      }
      case 'list_rooms': {
        client.ws?.sendText(JSON.stringify({type: 'room_list', rooms: this.roomSummaries()} satisfies ServerMessage))
        client.ws?.sendText(JSON.stringify({type: 'mm_state', matchmaking: this.matchmakingSnapshotFor(client.playerId)} satisfies ServerMessage))
        return
      }
      case 'create_room': {
        if (msg.rules !== undefined && !isMatchRules(msg.rules)) {
          client.ws?.sendText(JSON.stringify({type: 'error', message: '对战规则无效'} satisfies ServerMessage))
          return
        }
        if (msg.mapBased && !this.freePlayer(client.playerId)) {
          client.ws?.sendText(JSON.stringify({type: 'error', message: '请先退出当前房间或匹配'} satisfies ServerMessage))
          return
        }
        this.quick.leave(client.playerId)
        if (client.roomCode) this.leaveCurrentRoom(client)
        const code = makeRoomCode(new Set(this.rooms.keys()))
        let room: GameRoom
        try {
          room = new GameRoom(this, code, client, msg)
        } catch (err) {
          const message = err instanceof Error ? err.message : '房间设置无效'
          client.ws?.sendText(JSON.stringify({type: 'error', message} satisfies ServerMessage))
          return
        }
        this.rooms.set(code, room)
        client.roomCode = code
        room.broadcastState(true)
        this.broadcastRoomList(room)
        return
      }
      case 'join_room': {
        const code = String(msg.code ?? '').trim().toUpperCase()
        const room = this.rooms.get(code)
        if (!room) {
          client.ws?.sendText(JSON.stringify({type: 'error', message: `未找到房间 ${code}`} satisfies ServerMessage))
          return
        }
        if (room.mapBased && client.roomCode !== code && !this.freePlayer(client.playerId)) {
          client.ws?.sendText(JSON.stringify({type: 'error', message: '请先退出当前房间或匹配'} satisfies ServerMessage))
          return
        }
        if (msg.invitation !== undefined && (!room.mapBased || typeof msg.invitation !== 'string')) {
          client.ws?.sendText(JSON.stringify({type: 'error', message: '邀请已失效'} satisfies ServerMessage))
          return
        }
        if (client.roomCode && client.roomCode !== code) this.leaveCurrentRoom(client)
        this.quick.leave(client.playerId)
        const invitation = msg.invitation === undefined ? undefined
          : this.tavern.resolveInvite(client.playerId, code, msg.invitation) ?? msg.invitation
        const res = room.joinPlayer(client, msg.race, msg.rosterMode, msg.password, invitation, msg.team)
        if (res.ok === false) {
          client.ws?.sendText(JSON.stringify({
            type: 'error',
            message: res.message,
            ...(res.code ? {code: res.code} : {}),
          } satisfies ServerMessage))
          return
        }
        if (msg.invitation) this.tavern.completeInvite(client.playerId,msg.invitation)
        this.broadcastRoomList()
        return
      }
      case 'leave_room': {
        this.leaveCurrentRoom(client)
        client.ws?.sendText(JSON.stringify({type: 'room_list', rooms: this.roomSummaries()} satisfies ServerMessage))
        client.ws?.sendText(JSON.stringify({type: 'mm_state', matchmaking: this.matchmakingSnapshotFor(client.playerId)} satisfies ServerMessage))
        return
      }
      case 'update_room': {
        const room = client.roomCode ? this.rooms.get(client.roomCode) : undefined
        if (!room) return
        room.updateRoom(client, msg)
        this.broadcastRoomList()
        return
      }
      case 'update_seat': {
        const room = client.roomCode ? this.rooms.get(client.roomCode) : undefined
        if (!room) return
        room.updateSeat(client, msg)
        this.broadcastRoomList()
        return
      }
      case 'chat': {
        const room = client.roomCode ? this.rooms.get(client.roomCode) : undefined
        if (!room) return
        room.addPlayerChat(client, msg.text, {
          scope: msg.scope,
          targetTeam: msg.targetTeam,
          matchTick: msg.matchTick,
        })
        return
      }
      case 'tactical_ping': {
        const room = client.roomCode ? this.rooms.get(client.roomCode) : undefined
        if (!room) return
        room.onTacticalPing(client, msg)
        return
      }
      case 'start_match': {
        const room = client.roomCode ? this.rooms.get(client.roomCode) : undefined
        if (!room) return
        room.startMatch(client)
        this.broadcastRoomList()
        return
      }
      case 'cancel_countdown': {
        const room = client.roomCode ? this.rooms.get(client.roomCode) : undefined
        if (!room) return
        room.onCancelCountdown(client)
        this.broadcastRoomList()
        return
      }
      case 'shuffle_teams': {
        const room = client.roomCode ? this.rooms.get(client.roomCode) : undefined
        if (!room) return
        room.shuffleTeams(client)
        this.broadcastRoomList()
        return
      }
      case 'quick_join': {
        this.quickJoinRoom(client, msg)
        return
      }
      case 'mm_join': {
        this.joinMatchmaking(client, msg)
        return
      }
      case 'mm_leave': {
        this.quick.leave(client.playerId)
        return
      }
      case 'mm_accept': {
        this.quick.accept(client.playerId, msg.proposalId)
        return
      }
      case 'mm_decline': {
        this.quick.decline(client.playerId, msg.proposalId)
        return
      }
      case 'match_ready': {
        const room = client.roomCode ? this.rooms.get(client.roomCode) : undefined
        room?.onMatchReady(client)
        return
      }
      case 'match_cmd': {
        const room = client.roomCode ? this.rooms.get(client.roomCode) : undefined
        room?.onMatchCommand(client, msg)
        return
      }
      case 'match_plan': {
        const room = client.roomCode ? this.rooms.get(client.roomCode) : undefined
        room?.onMatchPlan(client, msg)
        return
      }
      case 'match_surrender': {
        const room = client.roomCode ? this.rooms.get(client.roomCode) : undefined
        room?.onMatchSurrender(client)
        return
      }
      case 'lockstep_input': {
        const room = client.roomCode ? this.rooms.get(client.roomCode) : undefined
        room?.onLockstepInput(client, msg)
        return
      }
      case 'lockstep_checksum': {
        const room = client.roomCode ? this.rooms.get(client.roomCode) : undefined
        room?.onLockstepChecksum(client, msg)
        return
      }
      case 'lockstep_match_over': {
        const room = client.roomCode ? this.rooms.get(client.roomCode) : undefined
        room?.onLockstepMatchOver(client, msg)
        return
      }
      case 'request_sync_switch': {
        const room = client.roomCode ? this.rooms.get(client.roomCode) : undefined
        room?.onRequestSyncSwitch(client, msg)
        return
      }
      case 'sync_switch_ready': {
        const room = client.roomCode ? this.rooms.get(client.roomCode) : undefined
        room?.onSyncSwitchReady(client, msg)
        return
      }
    }
  }

  matchmakingSnapshotFor(playerId:string):MatchmakingStateSnapshot {
    return this.quick.snapshot(playerId)
  }

  private broadcastMatchmakingState():void {
    for(const client of this.clients.values()){
      if(!client.ws?.isOpen || client.roomCode){client.lastMatchmaking=undefined;continue}
      const payload=JSON.stringify({type:'mm_state',matchmaking:this.quick.snapshot(client.playerId)} satisfies ServerMessage)
      if(payload===client.lastMatchmaking)continue
      client.lastMatchmaking=payload
      client.ws.sendText(payload)
    }
  }

  private quickJoinRoom(client: ClientSession, msg: Extract<ClientMessage, {type: 'quick_join'}>): void {
    if(client.roomCode || this.quick.has(client.playerId)){
      client.ws?.sendText(JSON.stringify({type:'error',message:'请先离开当前对局或取消匹配'} satisfies ServerMessage))
      return
    }

    const candidates = Array.from(this.rooms.values()).filter(r => {
      if (r.status !== 'lobby' || r.isPrivate || r.summary().hasPassword) return false
      if (msg.teamSize && r.teamSize !== msg.teamSize) return false
      return r.activeSeats().some(s => r.canRecruit(s))
    })

    if (!candidates.length) {
      client.ws?.sendText(JSON.stringify({
        type: 'error',
        code: 'NO_OPEN_ROOM',
        message: msg.teamSize
          ? '当前筛选范围没有可加入的公开桌，请调整人数筛选。'
          : '当前暂无可加入的公开房间，可发起自动匹配或创建房间',
      } satisfies ServerMessage))
      return
    }

    candidates.sort((a, b) => {
      const ha = a.humanSeats().length
      const hb = b.humanSeats().length
      if (hb !== ha) return hb - ha
      const oa = a.activeSeats().filter(s => a.canRecruit(s)).length
      const ob = b.activeSeats().filter(s => b.canRecruit(s)).length
      return oa - ob
    })

    const target = candidates[0]
    const res = target.joinPlayer(client, msg.race, msg.rosterMode)
    if (res.ok === false) {
      client.ws?.sendText(JSON.stringify({
        type: 'error',
        message: res.message,
        ...(res.code ? {code: res.code} : {}),
      } satisfies ServerMessage))
      return
    }
    this.broadcastRoomList()
  }

  private joinMatchmaking(client:ClientSession,msg:Extract<ClientMessage,{type:'mm_join'}>):void {
    if(client.roomCode || (msg.rules!==undefined && !isMatchRules(msg.rules))){
      client.ws?.sendText(JSON.stringify({type:'error',message:client.roomCode?'请先离开当前桌位':'请选择有效的对战规则'} satisfies ServerMessage))
      return
    }
    this.quick.join({
      playerId:client.playerId,rules:msg.rules??'starcraft',
      teamSize:msg.teamSize===2||msg.teamSize===3||msg.teamSize===4?msg.teamSize:1,
      race:isValidSeatRace(msg.race)?msg.race:'terran',
      rosterMode:isValidRosterMode(msg.rosterMode)?msg.rosterMode:'custom',
      startedAt:Date.now(),
    })
    this.tavern.sweep(Date.now())
  }

  private sweepMatchmakingTimeouts(): void {
    const now = Date.now()
    this.tavern.sweep(now)
    // Never remove a disconnected participant before the simulation or
    // lockstep relay has handled its own reconnect grace and surrender.
    for (const [id,client] of this.clients) {
      if (client.ws || (client.disconnectedAt !== null && now-client.disconnectedAt <= DISCONNECT_GRACE_MS)) continue
      if (client.roomCode && this.rooms.get(client.roomCode)?.status === 'playing') continue
      if (client.roomCode) this.leaveCurrentRoom(client)
      this.tokens.delete(client.token)
      this.clients.delete(id)
    }
    // A party may have changed during the disconnect grace period.
    if(this.quick.active)this.quick.sweep()
  }

  private leaveCurrentRoom(client: ClientSession): void {
    if (!client.roomCode) return
    const code = client.roomCode
    const room = this.rooms.get(code)
    client.roomCode = null
    if (!room) return
    const empty = room.removePlayer(client.playerId)
    if (empty) this.rooms.delete(code)
    this.broadcastRoomList()
  }

  disposeAll(): void {
    this.tavern.dispose()
    if (this.mmSweepTimer) {
      clearInterval(this.mmSweepTimer)
      this.mmSweepTimer = null
    }
    this.quick.dispose()
    for (const r of this.rooms.values()) r.dispose()
    this.rooms.clear()
  }
}
