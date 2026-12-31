import {encodeRoomMessage, decodeRoomMessage} from './room-layout.ts'
import type {AiProfile, Command, MatchRules, PlayerSide, RosterMode, Sc2Race, Scenario} from '../domain/shared.ts'
import type {LocalData} from '../domain/field-layout.ts'
import type {ProductionPlanValue} from '../domain/production-plan.ts'
import type {
  BattleTacticalPing,
  ChatChannelScope,
  MatchmakingStateSnapshot,
  MultiplayerConnStatus,
  MultiplayerMatchStart,
  MultiplayerStateSnapshot,
  MultiplayerTransportMode,
  P2pHandshakeState,
  RoomChatEntry,
  RoomMapRef,
  RoomSeatRole,
  RoomSetupSeat,
  RoomStateSnapshot,
  RoomSummary,
  SyncMode,
  TacticalPingKind,
} from '../application/contracts.ts'
import type {
  ClientMessage,
  LockstepAction,
  LockstepTurnBundle,
  NetFramePatch,
  RecordedTickAction,
  ServerMessage,
} from './net-protocol.ts'
import {P2pGuestPeer, P2pRoomHost} from './p2p-transport.ts'
import {TavernClient} from './tavern-client.ts'

function resolveAppSubpath(): string {
  if (typeof location === 'undefined' || !/^https?:$/i.test(location.protocol)) return ''
  const dir = location.pathname.replace(/\/[^/]*\.html?$/i, '/').replace(/\/+$/, '')
  return dir && dir !== '/faultline' ? dir : ''
}

const APP_SUBPATH = resolveAppSubpath()
const NAME_STORAGE_KEY = 'sc3.mp.playerName'
const SERVER_STORAGE_KEY = APP_SUBPATH ? `sc3.mp.serverUrl:${APP_SUBPATH}` : 'sc3.mp.serverUrl'
const TOKEN_SESSION_KEY = APP_SUBPATH ? `sc3.mp.sessionToken:${APP_SUBPATH}` : 'sc3.mp.sessionToken'

export function defaultMultiplayerServerUrl(): string {
  try {
    const params = new URLSearchParams(location.search)
    const override = params.get('ws')?.trim()
    if (override) return normalizeWsUrl(override)
  } catch { /* ignore */ }
  try {
    const saved = localStorage.getItem(SERVER_STORAGE_KEY)?.trim()
    if (saved) return normalizeWsUrl(saved)
  } catch { /* ignore */ }
  if (typeof location !== 'undefined' && /^https?:$/i.test(location.protocol)) {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:'
    return `${proto}//${location.host}${APP_SUBPATH}/ws`
  }
  return 'ws://localhost:8787/ws'
}

export function normalizeWsUrl(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed) return 'ws://localhost:8787/ws'
  if (/^wss?:\/\//i.test(trimmed)) return trimmed
  if (/^https?:\/\//i.test(trimmed)) return trimmed.replace(/^http/i, 'ws')
  const proto = typeof location !== 'undefined' && location.protocol === 'https:' ? 'wss://' : 'ws://'
  return trimmed.includes('/') ? `${proto}${trimmed}` : `${proto}${trimmed}/ws`
}

function readStoredName(): string {
  try {
    const saved = localStorage.getItem(NAME_STORAGE_KEY)?.trim()
    if (saved) return saved.slice(0, 18)
  } catch { /* ignore */ }
  const suffix = Math.floor(100 + Math.random() * 900)
  return `指挥官${suffix}`
}

function readSessionToken(url:string): string | undefined {
  try {
    return sessionStorage.getItem(TOKEN_SESSION_KEY+':'+url) ?? undefined
  } catch {
    return undefined
  }
}

function writeSessionToken(url:string,token: string): void {
  try {
    sessionStorage.setItem(TOKEN_SESSION_KEY+':'+url, token)
  } catch { /* ignore */ }
}

export type MatchStartEvent = {
  readonly start: MultiplayerMatchStart
  readonly customLayout?: LocalData | null
}

export type SyncModeSwitchEvent = {
  readonly toMode: SyncMode
  readonly handoffTick: number
  readonly matchSeed: number
  readonly expectedHash: number
  readonly turnStepTicks: number
  readonly startTurn?: number
  readonly actionLog?: readonly RecordedTickAction[]
}

export type LockstepDesyncEvent = {
  readonly tick: number
  readonly expectedHash: number
  readonly actualHash: number
  readonly teams: readonly number[]
}

function emptyMatchmaking(): MatchmakingStateSnapshot {
  return {
    counts: {'1': 0, '2': 0, '3': 0, '4': 0},
    ticket: null,
    proposal: null,
  }
}

export class MultiplayerClient {
  private readonly hasCrosscraftPacks: boolean

  constructor(hasCrosscraftPacks = true) {
    this.hasCrosscraftPacks = hasCrosscraftPacks
  }

  private ws: WebSocket | null = null
  private p2pHost: P2pRoomHost | null = null
  private p2pGuest: P2pGuestPeer | null = null
  private transport: MultiplayerTransportMode = 'server'
  private activeSyncMode: SyncMode = 'state'
  private syncSwitching = false
  private desyncTick: number | null = null
  private p2pState: P2pHandshakeState | null = null
  private status: MultiplayerConnStatus = 'disconnected'
  private supportsPreparation = false
  private supportsQuickMatch = false
  private serverEpoch?:number
  serverNow():number {
    return this.transport==='server' && this.serverEpoch!==undefined ? this.serverEpoch+performance.now() : Date.now()
  }
  private serverUrl = defaultMultiplayerServerUrl()
  private playerId = ''
  private playerName = readStoredName()
  private rttMs = 0
  private rooms: RoomSummary[] = []
  private room: RoomStateSnapshot | null = null
  private matchmaking: MatchmakingStateSnapshot = emptyMatchmaking()
  private roomCustomLayout: LocalData | null = null
  private error = ''
  private errorCode = ''
  private inMatch = false
  private wantConnected = false
  private reconnectTimer = 0
  private reconnectAttempt = 0
  private pingTimer = 0
  private pendingJoin: Extract<ClientMessage, {type: 'join_room'}> | null = null
  readonly tavern=new TavernClient({
    endpoint:()=>this.ws?.url??this.serverUrl,
    ready:()=>this.transport==='server' && this.status==='connected' && this.ws?.readyState===WebSocket.OPEN,
    direct:()=>this.transport==='p2p',
    connect:()=>this.connect(),
    push:action=>{
      if(this.transport!=='server')return false
      if(!this.supportsPreparation && (action.action==='prepare'||action.action==='end_prepare'))return true
      if(action.action==='move' && (this.ws?.bufferedAmount??0)>65536)return true
      return this.send({type:'tavern',...action})
    },
    identify:name=>{
      if(name===this.playerName)return
      this.playerName=name
      try{localStorage.setItem(NAME_STORAGE_KEY,name)}catch{ /* Local storage may be disabled. */ }
      this.emitState()
    },
  })

  private readonly stateListeners = new Set<(state: MultiplayerStateSnapshot) => void>()
  private readonly matchStartListeners = new Set<(ev: MatchStartEvent) => void>()
  private readonly frameListeners = new Set<(patch: NetFramePatch) => void>()
  private readonly lockstepTurnListeners = new Set<(bundle: LockstepTurnBundle) => void>()
  private readonly syncSwitchListeners = new Set<(ev: SyncModeSwitchEvent) => void>()
  private readonly syncSwitchedListeners = new Set<(activeMode: SyncMode, handoffTick: number) => void>()
  private readonly desyncListeners = new Set<(ev: LockstepDesyncEvent) => void>()
  private readonly matchEndListeners = new Set<(winnerSide: PlayerSide | null, reason?: string) => void>()
  private readonly chatListeners = new Set<(entry: RoomChatEntry) => void>()
  private readonly tacticalPingListeners = new Set<(ping: Omit<BattleTacticalPing, 'createdAtMs'>) => void>()
  private readonly errorListeners = new Set<(message: string) => void>()

  get snapshot(): MultiplayerStateSnapshot {
    return {
      status: this.status,
      supportsPreparation: this.supportsPreparation,
      supportsQuickMatch: this.supportsQuickMatch,
      transport: this.transport,
      activeSyncMode: this.activeSyncMode,
      syncSwitching: this.syncSwitching,
      desyncTick: this.desyncTick,
      p2p: this.p2pState,
      serverUrl: this.serverUrl,
      playerId: this.playerId,
      playerName: this.playerName,
      rttMs: this.rttMs,
      rooms: this.rooms,
      room: this.room,
      matchmaking: this.matchmaking,
      error: this.error,
      ...(this.errorCode ? {errorCode: this.errorCode} : {}),
      inMatch: this.inMatch,
    }
  }

  get currentCustomLayout(): LocalData | null {
    return this.roomCustomLayout
  }

  onState(cb: (state: MultiplayerStateSnapshot) => void): () => void {
    this.stateListeners.add(cb)
    return () => { this.stateListeners.delete(cb) }
  }

  onMatchStart(cb: (ev: MatchStartEvent) => void): () => void {
    this.matchStartListeners.add(cb)
    return () => { this.matchStartListeners.delete(cb) }
  }

  onFramePatch(cb: (patch: NetFramePatch) => void): () => void {
    this.frameListeners.add(cb)
    return () => { this.frameListeners.delete(cb) }
  }

  onLockstepTurn(cb: (bundle: LockstepTurnBundle) => void): () => void {
    this.lockstepTurnListeners.add(cb)
    return () => { this.lockstepTurnListeners.delete(cb) }
  }

  onSyncModeSwitch(cb: (ev: SyncModeSwitchEvent) => void): () => void {
    this.syncSwitchListeners.add(cb)
    return () => { this.syncSwitchListeners.delete(cb) }
  }

  onSyncModeSwitched(cb: (activeMode: SyncMode, handoffTick: number) => void): () => void {
    this.syncSwitchedListeners.add(cb)
    return () => { this.syncSwitchedListeners.delete(cb) }
  }

  onDesync(cb: (ev: LockstepDesyncEvent) => void): () => void {
    this.desyncListeners.add(cb)
    return () => { this.desyncListeners.delete(cb) }
  }

  onMatchEnd(cb: (winnerSide: PlayerSide | null, reason?: string) => void): () => void {
    this.matchEndListeners.add(cb)
    return () => { this.matchEndListeners.delete(cb) }
  }

  onChat(cb: (entry: RoomChatEntry) => void): () => void {
    this.chatListeners.add(cb)
    return () => { this.chatListeners.delete(cb) }
  }

  onTacticalPing(cb: (ping: Omit<BattleTacticalPing, 'createdAtMs'>) => void): () => void {
    this.tacticalPingListeners.add(cb)
    return () => { this.tacticalPingListeners.delete(cb) }
  }

  onError(cb: (message: string) => void): () => void {
    this.errorListeners.add(cb)
    return () => { this.errorListeners.delete(cb) }
  }

  private emitState(): void {
    const snap = this.snapshot
    for (const cb of this.stateListeners) cb(snap)
  }

  setPlayerName(name: string): void {
    const clean = name.trim().slice(0, 18)
    if (!clean) return
    this.playerName = clean
    try { localStorage.setItem(NAME_STORAGE_KEY, clean) } catch { /* ignore */ }
    if (this.status === 'connected') this.send({type: 'set_name', name: clean})
    if (this.transport==='server') this.tavern.renameLocal(clean)
    this.emitState()
  }

  setServerUrl(url: string, reconnect = true): void {
    const normalized = normalizeWsUrl(url)
    this.serverUrl = normalized
    try { localStorage.setItem(SERVER_STORAGE_KEY, normalized) } catch { /* ignore */ }
    if (reconnect && (this.wantConnected || this.status !== 'disconnected')) {
      this.disconnect()
      this.connect(normalized)
    } else {
      this.emitState()
    }
  }

  connect(url?: string): void {
    if (this.transport === 'p2p') this.teardownP2p(false)
    if (url) {
      this.serverUrl = normalizeWsUrl(url)
      try { localStorage.setItem(SERVER_STORAGE_KEY, this.serverUrl) } catch { /* ignore */ }
    }
    this.wantConnected = true
    window.clearTimeout(this.reconnectTimer)
    this.reconnectTimer = 0
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return
    }
    this.error = ''
    this.errorCode = ''
    this.supportsQuickMatch = false
    this.supportsPreparation = false
    this.status = this.reconnectAttempt > 0 ? 'reconnecting' : 'connecting'
    this.emitState()

    let socket: WebSocket
    try {
      socket = new WebSocket(this.serverUrl)
    } catch (err) {
      this.status = 'disconnected'
      this.tavern.onDisconnect()
      this.error = '联机服务器地址无效：' + (err instanceof Error ? err.message : String(err))
      this.emitState()
      return
    }
    this.ws = socket

    socket.onopen = () => {
      if (this.ws !== socket) return
      this.reconnectAttempt = 0
      this.error = ''
      const token=readSessionToken(socket.url)
      this.send({type: 'hello', name: this.playerName, ...(token ? {token} : {})})
      this.startPingLoop()
    }

    socket.onmessage = ev => {
      if (this.ws !== socket || typeof ev.data !== 'string') return
      let msg: ServerMessage
      try {
        msg = decodeRoomMessage<ServerMessage>(ev.data)
      } catch {
        return
      }
      this.handleMessage(msg)
    }

    socket.onerror = () => {
      if (this.ws !== socket) return
      this.error = `无法连接联机服（${this.serverUrl}）`
      this.emitState()
    }

    socket.onclose = event => {
      if (this.ws !== socket) return
      this.ws = null
      this.supportsQuickMatch = false
      this.matchmaking=emptyMatchmaking()
      this.supportsPreparation = false
      if (this.room?.seatInvites) this.room = {...this.room, seatInvites: undefined}
      this.stopPingLoop()
      this.tavern.onDisconnect()
      if(event.code===1000 && event.reason==='replaced by new session'){
        this.wantConnected=false
        this.error='当前会话已在另一窗口打开'
      }
      if (!this.wantConnected) {
        this.status = 'disconnected'
        this.emitState()
        return
      }
      this.status = 'reconnecting'
      this.reconnectAttempt++
      const delay = Math.min(8000, 800 * Math.pow(1.5, Math.min(6, this.reconnectAttempt - 1)))
      if (!this.error) this.error = `连接已断开，${Math.ceil(delay / 1000)} 秒后重试…`
      this.emitState()
      this.reconnectTimer = window.setTimeout(() => {
        this.reconnectTimer = 0
        if (this.wantConnected) this.connect()
      }, delay)
    }
  }

  disconnect(): void {
    this.supportsQuickMatch = false
    this.supportsPreparation = false
    this.tavern.onDisconnect()
    this.teardownP2p(false)
    this.wantConnected = false
    this.pendingJoin = null
    window.clearTimeout(this.reconnectTimer)
    this.reconnectTimer = 0
    this.stopPingLoop()
    const socket = this.ws
    this.ws = null
    if (socket) {
      try { socket.close(1000, 'client disconnect') } catch { /* ignore */ }
    }
    this.status = 'disconnected'
    this.transport = 'server'
    this.activeSyncMode = 'state'
    this.syncSwitching = false
    this.desyncTick = null
    this.room = null
    this.roomCustomLayout = null
    this.matchmaking = emptyMatchmaking()
    this.inMatch = false
    this.rttMs = 0
    this.emitState()
  }

  private teardownP2p(emit = true): void {
    this.stopPingLoop()
    this.p2pHost?.dispose()
    this.p2pHost = null
    this.p2pGuest?.dispose()
    this.p2pGuest = null
    this.p2pState = null
    if (this.transport === 'p2p') {
      this.transport = 'server'
      this.activeSyncMode = 'state'
      this.syncSwitching = false
      this.desyncTick = null
      this.room = null
      this.roomCustomLayout = null
      this.inMatch = false
      this.rttMs = 0
      this.status = this.ws?.readyState === WebSocket.OPEN ? 'connected' : 'disconnected'
      if (emit) this.emitState()
    }
  }

  /** Creates a zero-server WebRTC P2P Lockstep room directly in this browser. */
  createP2pRoom(opts?: {
    name?: string
    teamSize?: 1 | 2 | 3 | 4
    map?: RoomMapRef
    customLayout?: LocalData | null
    scenario?: Scenario
    rules?: MatchRules
    rosterMode?: RosterMode
    race?: Sc2Race
    fillCpu?: boolean
  }): void {
    // Pause any WS session while hosting a serverless P2P room
    this.supportsQuickMatch = false
    this.supportsPreparation = false
    this.pendingJoin = null
    this.wantConnected = false
    window.clearTimeout(this.reconnectTimer)
    this.reconnectTimer = 0
    if (this.ws) {
      const sock = this.ws
      this.ws = null
      try { sock.close(1000, 'switch to p2p') } catch { /* ignore */ }
    }
    this.teardownP2p(false)

    const hostId = this.playerId || `p2p_host_${Math.floor(1000 + Math.random() * 9000)}`
    this.playerId = hostId
    this.transport = 'p2p'
    this.activeSyncMode = 'lockstep'
    this.syncSwitching = false
    this.desyncTick = null
    this.status = 'connected'
    this.rttMs = 1
    this.error = ''
    this.errorCode = ''
    if (opts?.customLayout !== undefined) this.roomCustomLayout = opts.customLayout
    this.p2pState = {
      role: 'host',
      localCode: '',
      connectedPeers: 0,
      note: '无服 P2P 房已就绪：点击「邀请直连」生成邀请码发给好友，或直接添加电脑开战',
    }
    this.p2pHost = new P2pRoomHost({
      hostPlayerId: hostId,
      hostName: this.playerName,
      name: opts?.name,
      teamSize: opts?.teamSize,
      map: opts?.map,
      customLayout: opts?.customLayout,
      scenario: opts?.scenario,
      rules: opts?.rules,
      rosterMode: opts?.rosterMode,
      race: opts?.race,
      fillCpu: opts?.fillCpu,
      onHostMessage: msg => this.handleMessage(msg),
      onPeerCountChange: count => {
        if (this.p2pState) {
          this.p2pState = {...this.p2pState, connectedPeers: count}
          this.emitState()
        }
      },
    })
    this.emitState()
  }

  /** Generates a WebRTC Offer code for a guest to paste in their browser. */
  async createP2pInviteOffer(): Promise<string> {
    if (!this.p2pHost) throw new Error('尚未创建无服 P2P 房间')
    const code = await this.p2pHost.createInviteOffer()
    this.p2pState = {
      role: 'host',
      localCode: code,
      connectedPeers: this.p2pHost.connectedGuestCount,
      note: '已生成直连邀请码，请复制发给好友，然后粘贴对方的应答码完成连接',
    }
    this.emitState()
    return code
  }

  /** Accepts a guest's WebRTC Answer code on the Host to open the P2P DataChannel. */
  async acceptP2pGuestAnswer(answerCode: string): Promise<void> {
    if (!this.p2pHost) throw new Error('尚未创建无服 P2P 房间')
    await this.p2pHost.acceptGuestAnswer(answerCode)
    this.p2pState = {
      role: 'host',
      localCode: '',
      connectedPeers: this.p2pHost.connectedGuestCount,
      note: '已接受访客应答码，正在建立 WebRTC P2P 直连通道…',
    }
    this.emitState()
  }

  /** Joins a Host's serverless P2P room using their Offer code; returns Answer code to copy back. */
  async joinP2pOffer(offerCode: string): Promise<string> {
    this.supportsQuickMatch = false
    this.supportsPreparation = false
    this.pendingJoin = null
    this.wantConnected = false
    window.clearTimeout(this.reconnectTimer)
    this.reconnectTimer = 0
    if (this.ws) {
      const sock = this.ws
      this.ws = null
      try { sock.close(1000, 'switch to p2p') } catch { /* ignore */ }
    }
    this.teardownP2p(false)

    this.transport = 'p2p'
    this.activeSyncMode = 'lockstep'
    this.syncSwitching = false
    this.desyncTick = null
    this.status = 'connecting'
    this.error = ''
    this.errorCode = ''
    this.emitState()

    const guest = new P2pGuestPeer({
      onOpen: () => {
        if (this.p2pGuest !== guest) return
        this.status = 'connected'
        this.error = ''
        this.p2pState = {
          role: 'guest',
          localCode: this.p2pState?.localCode ?? '',
          connectedPeers: 1,
          note: '已与房主建立 WebRTC P2P 直连',
        }
        this.send({type: 'hello', name: this.playerName})
        this.startPingLoop()
        this.emitState()
      },
      onMessage: msg => {
        if (this.p2pGuest !== guest) return
        this.handleMessage(msg)
      },
      onClose: reason => {
        if (this.p2pGuest !== guest) return
        this.error = reason || 'P2P 直连已断开'
        this.teardownP2p(true)
      },
    })
    this.p2pGuest = guest
    try {
      const answerCode = await guest.connectWithOffer(offerCode)
      this.p2pState = {
        role: 'guest',
        localCode: answerCode,
        connectedPeers: 0,
        note: '已生成应答码！请复制发给房主粘贴，房主确认后将自动进入房间',
      }
      this.emitState()
      return answerCode
    } catch (err) {
      this.teardownP2p(false)
      this.error = err instanceof Error ? err.message : String(err)
      this.emitState()
      throw err
    }
  }

  leaveP2p(): void {
    this.teardownP2p(true)
  }

  private startPingLoop(): void {
    this.stopPingLoop()
    this.send({type: 'ping', ts: performance.now()})
    this.pingTimer = window.setInterval(() => {
      if (this.transport === 'p2p') {
        if (this.p2pGuest?.isOpen) this.send({type: 'ping', ts: performance.now()})
      } else if (this.ws?.readyState === WebSocket.OPEN) {
        this.send({type: 'ping', ts: performance.now()})
      }
    }, 3000)
  }

  private stopPingLoop(): void {
    if (this.pingTimer) {
      window.clearInterval(this.pingTimer)
      this.pingTimer = 0
    }
  }

  private send(msg: ClientMessage): boolean {
    // Older servers ignore mapBased and accept plain room numbers even
    // for hidden rooms. Never downgrade a private table or send its key.
    if (!this.supportsPreparation && ((msg.type === 'create_room' && msg.mapBased) ||
        (msg.type === 'join_room' && msg.invitation !== undefined))) {
      this.error = '当前房间服不支持备战邀请，请连接新版房间服'
      this.errorCode = 'PREPARATION_UNSUPPORTED'
      this.emitState()
      return false
    }
    if (this.transport === 'p2p') {
      if (this.p2pHost) {
        this.p2pHost.receiveHostMessage(msg)
        return true
      }
      if (this.p2pGuest?.isOpen) {
        return this.p2pGuest.send(msg)
      }
      return false
    }
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false
    try {
      this.ws.send(encodeRoomMessage(msg))
      return true
    } catch {
      return false
    }
  }

  private handleMessage(msg: ServerMessage): void {
    if (!this.hasCrosscraftPacks && (msg.type === 'room_state' || msg.type === 'match_starting')) {
      const unsupported = msg.type === 'room_state'
        ? msg.room.rules || msg.room.seats.some(s => s.race.startsWith('wc_'))
        : msg.start.seats.some(s => s.rules || s.race.startsWith('wc_'))
      if (unsupported || msg.customLayout?.crosscraft?.source === 'warcraft') {
        this.leaveRoom()
        this.error = '当前版本缺少 WC3 本地资源包，无法加入七族对战房间'
        this.errorCode = 'MISSING_WC3_PACKS'
        this.emitState()
        for (const cb of this.errorListeners) cb(this.error)
        return
      }
    }
    switch (msg.type) {
      case 'tavern': {
        if(this.transport==='server')this.tavern.receive(msg)
        return
      }
      case 'welcome': {
        this.status = 'connected'
        this.serverEpoch=msg.serverNow===undefined?undefined:msg.serverNow-performance.now()
        this.supportsQuickMatch = this.transport==='server' && msg.supportsQuickMatch===true
        this.supportsPreparation = this.transport === 'server' && msg.supportsPreparation === true
        // Unstarted rooms release disconnected seats. A new handshake must
        // not present that old room as confirmed or resurrect invitations.
        if (this.room?.mapBased && this.room.code !== msg.restoringRoom) {
          this.room = null
          this.roomCustomLayout = null
          this.inMatch = false
          this.syncSwitching = false
          this.desyncTick = null
        }
        this.playerId = msg.playerId
        if(this.transport==='server'&&this.ws)writeSessionToken(this.ws.url,msg.token)
        this.playerName = msg.name
        this.error = ''
        this.tavern.onConnected()
        this.emitState()
        if (this.pendingJoin) {
          const pending = this.pendingJoin
          this.pendingJoin = null
          this.send(pending)
        }
        return
      }
      case 'pong': {
        const now=performance.now()
        this.rttMs = Math.max(1, Math.round(now - msg.ts))
        // Ignore long suspension samples. Offer and battle clocks share the room server epoch.
        if (this.transport==='server' && this.rttMs<1500 && Number.isFinite(msg.serverNow))
          this.serverEpoch=msg.serverNow+this.rttMs/2-now
        this.emitState()
        return
      }
      case 'room_list': {
        this.rooms = [...msg.rooms]
        this.emitState()
        return
      }
      case 'mm_state': {
        this.matchmaking = msg.matchmaking
        this.emitState()
        return
      }
      case 'room_state': {
        this.room = msg.room
        this.inMatch = msg.room.status === 'playing'
        if (msg.room.syncMode) this.activeSyncMode = msg.room.syncMode
        if (this.matchmaking.ticket || this.matchmaking.proposal) {
          this.matchmaking = {...this.matchmaking, ticket: null, proposal: null}
        }
        if (msg.customLayout !== undefined) {
          this.roomCustomLayout = msg.customLayout
        } else if (msg.room.map.mapId !== 'local') {
          this.roomCustomLayout = null
        }
        this.error = ''
        this.errorCode = ''
        this.emitState()
        return
      }
      case 'room_closed': {
        this.room = null
        this.roomCustomLayout = null
        this.inMatch = false
        this.syncSwitching = false
        this.desyncTick = null
        this.error = msg.reason || '房间已关闭'
        this.errorCode = ''
        if (this.transport === 'p2p') {
          this.teardownP2p(true)
          return
        }
        this.emitState()
        this.send({type: 'list_rooms'})
        return
      }
      case 'chat': {
        if (this.room) {
          this.room = {
            ...this.room,
            chat: [...this.room.chat.slice(-59), msg.entry],
          }
          this.emitState()
        }
        for (const cb of this.chatListeners) cb(msg.entry)
        return
      }
      case 'tactical_ping': {
        for (const cb of this.tacticalPingListeners) cb(msg.ping)
        return
      }
      case 'match_starting': {
        this.inMatch = true
        this.syncSwitching = false
        this.desyncTick = null
        this.activeSyncMode = msg.start.syncMode ?? 'state'
        if (msg.customLayout !== undefined) this.roomCustomLayout = msg.customLayout
        this.emitState()
        for (const cb of this.matchStartListeners) {
          cb({start: msg.start, customLayout: msg.customLayout ?? this.roomCustomLayout})
        }
        return
      }
      case 'frame': {
        for (const cb of this.frameListeners) cb(msg.patch)
        return
      }
      case 'lockstep_turn': {
        for (const cb of this.lockstepTurnListeners) cb(msg.bundle)
        return
      }
      case 'lockstep_desync': {
        this.desyncTick = msg.tick
        this.emitState()
        for (const cb of this.desyncListeners) {
          cb({tick: msg.tick, expectedHash: msg.expectedHash, actualHash: msg.actualHash, teams: msg.teams})
        }
        return
      }
      case 'sync_mode_switch': {
        this.syncSwitching = true
        this.emitState()
        for (const cb of this.syncSwitchListeners) {
          cb({
            toMode: msg.toMode,
            handoffTick: msg.handoffTick,
            matchSeed: msg.matchSeed,
            expectedHash: msg.expectedHash,
            turnStepTicks: msg.turnStepTicks,
            startTurn: msg.startTurn,
            actionLog: msg.actionLog,
          })
        }
        return
      }
      case 'sync_mode_switched': {
        this.syncSwitching = false
        this.activeSyncMode = msg.activeMode
        if (msg.activeMode === 'state') this.desyncTick = null
        this.emitState()
        for (const cb of this.syncSwitchedListeners) cb(msg.activeMode, msg.handoffTick)
        return
      }
      case 'match_ended': {
        this.inMatch = false
        this.syncSwitching = false
        this.emitState()
        for (const cb of this.matchEndListeners) cb(msg.winnerSide, msg.reason)
        return
      }
      case 'error': {
        this.error = msg.message
        this.errorCode = msg.code ?? ''
        this.emitState()
        for (const cb of this.errorListeners) cb(msg.message)
        return
      }
    }
  }

  refreshRooms(): void {
    this.send({type: 'list_rooms'})
  }

  createRoom(opts?: {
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
  }): void {
    if (this.status !== 'connected' || this.transport !== 'server') {
      this.error = '尚未连接到联机服务器（也可使用「无服 P2P 直连」免服务器联机）'
      this.errorCode = ''
      this.emitState()
      return
    }
    this.error = ''
    this.errorCode = ''
    if (!opts?.mapBased && opts?.customLayout !== undefined) this.roomCustomLayout = opts.customLayout
    this.send({type: 'create_room', ...opts})
  }

  joinRoom(code: string, race?: Sc2Race, rosterMode?: RosterMode, password?: string, invitation?: string, team?: number): void {
    const clean = code.trim().toUpperCase()
    if (!clean) return
    this.error = ''
    this.errorCode = ''
    const msg = {
      type: 'join_room',
      code: clean,
      race,
      rosterMode,
      ...(password !== undefined ? {password} : {}),
      ...(invitation !== undefined ? {invitation} : {}),
      ...(team !== undefined ? {team} : {}),
    } as const
    if (this.status !== 'connected') {
      this.pendingJoin = msg
      this.connect()
      return
    }
    this.send(msg)
  }

  leaveRoom(): void {
    if (this.transport === 'p2p') {
      if (this.p2pGuest?.isOpen) this.send({type: 'leave_room'})
      this.teardownP2p(true)
      return
    }
    this.room = null
    this.roomCustomLayout = null
    this.inMatch = false
    this.syncSwitching = false
    this.desyncTick = null
    this.error = ''
    this.errorCode = ''
    this.send({type: 'leave_room'})
    this.emitState()
  }

  updateRoom(patch: {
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
  }): void {
    // Map-based rooms can reject a smaller map with occupied slots. Keep
    // the last accepted layout until the server confirms its replacement.
    if (!this.room?.mapBased && patch.customLayout !== undefined) this.roomCustomLayout = patch.customLayout
    this.send({type: 'update_room', ...patch})
  }

  updateSeat(patch: {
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
  }): void {
    this.send({type: 'update_seat', ...patch})
  }

  sendChat(
    text: string,
    opts?: {scope?: ChatChannelScope; targetTeam?: number; matchTick?: number},
  ): void {
    const trimmed = text.trim()
    if (!trimmed) return
    this.send({
      type: 'chat',
      text: trimmed,
      ...(opts?.scope ? {scope: opts.scope} : {}),
      ...(opts?.targetTeam !== undefined ? {targetTeam: opts.targetTeam} : {}),
      ...(opts?.matchTick !== undefined ? {matchTick: opts.matchTick} : {}),
    })
  }

  sendTacticalPing(opts: {
    x: number
    y: number
    kind?: TacticalPingKind
    label?: string
    matchTick?: number
  }): void {
    if (!Number.isFinite(opts.x) || !Number.isFinite(opts.y)) return
    this.send({
      type: 'tactical_ping',
      x: Math.round(opts.x),
      y: Math.round(opts.y),
      ...(opts.kind ? {kind: opts.kind} : {}),
      ...(opts.label ? {label: opts.label.slice(0, 48)} : {}),
      ...(opts.matchTick !== undefined ? {matchTick: opts.matchTick} : {}),
    })
  }

  startMatch(): void {
    this.send({type: 'start_match'})
  }

  cancelCountdown(): void {
    this.send({type: 'cancel_countdown'})
  }

  shuffleTeams(): void {
    this.send({type: 'shuffle_teams'})
  }

  quickJoin(opts?: {teamSize?: 1 | 2 | 3 | 4; race?: Sc2Race; rosterMode?: RosterMode}): void {
    if (this.status !== 'connected') {
      this.error = '尚未连接到联机服务器'
      this.errorCode = ''
      this.emitState()
      return
    }
    this.error = ''
    this.errorCode = ''
    this.send({type: 'quick_join', ...opts})
  }

  joinMatchmaking(opts: {
    rules?: MatchRules
    teamSize: 1 | 2 | 3 | 4
    race?: Sc2Race | 'random'
    rosterMode?: RosterMode
    fillCpuOnTimeout?: boolean
    timeoutSec?: number
  }): void {
    if (this.status !== 'connected') {
      this.error = '尚未连接到联机服务器'
      this.errorCode = ''
      this.emitState()
      return
    }
    this.error = ''
    this.errorCode = ''
    if(!this.supportsQuickMatch){
      this.error='当前房间服不支持真人快速匹配，请连接新版房间服'
      this.emitState()
      return
    }
    this.send({type: 'mm_join', ...opts, fillCpuOnTimeout:false,timeoutSec:0})
  }

  leaveMatchmaking(): void {
    this.send({type: 'mm_leave'})
  }

  acceptMatchmaking(proposalId: string): void {
    this.send({type: 'mm_accept', proposalId})
  }

  declineMatchmaking(proposalId: string): void {
    this.send({type: 'mm_decline', proposalId})
  }

  sendMatchReady(): void {
    this.send({type: 'match_ready'})
  }

  sendCommand(command: Command): void {
    this.send({type: 'match_cmd', command})
  }

  sendPlan(value: ProductionPlanValue): void {
    this.send({type: 'match_plan', value})
  }

  sendSurrender(): void {
    this.send({type: 'match_surrender'})
  }

  sendLockstepInput(action: LockstepAction): void {
    this.send({type: 'lockstep_input', action})
  }

  sendLockstepChecksum(tick: number, hash: number): void {
    this.send({type: 'lockstep_checksum', tick, hash})
  }

  sendLockstepMatchOver(tick: number, winnerSide: PlayerSide | null, hash: number): void {
    this.send({type: 'lockstep_match_over', tick, winnerSide, hash})
  }

  requestSyncSwitch(toMode: SyncMode): void {
    if (this.transport !== 'server') {
      this.error = '无服 P2P 模式不支持切换至权威服务器状态同步'
      this.emitState()
      return
    }
    this.send({type: 'request_sync_switch', toMode})
  }

  sendSyncSwitchReady(handoffTick: number, hash: number): void {
    this.send({type: 'sync_switch_ready', handoffTick, hash})
  }
}
