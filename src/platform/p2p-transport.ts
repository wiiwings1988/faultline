import {encodeRoomMessage, decodeRoomMessage} from './room-layout.ts'
import {
  HZ,
  SIDE_TEAM_IDS,
  colorForTeam,
  type AiProfile,
  type MapId,
  type MatchSeatSpec,
  type MatchRules,
  type PlayerSide,
  type RosterMode,
  type Sc2Race,
  type Scenario,
} from '../domain/shared.ts'
import type {LocalData} from '../domain/field-layout.ts'
import type {
  BattleTacticalPing,
  ChatChannelScope,
  MultiplayerMatchStart,
  RoomChatEntry,
  RoomMapRef,
  RoomSeatView,
  RoomStateSnapshot,
  TacticalPingKind,
} from '../application/contracts.ts'
import {
  ROOM_RACES, isMatchRules,
  LOCKSTEP_DEFAULT_DELAY_TURNS,
  LOCKSTEP_DEFAULT_STEP_TICKS,
  compareLockstepActions,
  type ClientMessage,
  type LockstepAction,
  type LockstepTurnBundle,
  type ServerMessage,
} from './net-protocol.ts'

const SIGNAL_PREFIX_RAW = 'SC3P2P1:'
const SIGNAL_PREFIX_GZ = 'SC3P2P1Z:'
const CHUNK_SIZE = 44_000
const ICE_GATHER_TIMEOUT_MS = 1600
const COUNTDOWN_MS = 3000
const READY_TIMEOUT_MS = 18_000
const TICK_MS = Math.round(1000 / HZ)
const MAX_CHAT_HISTORY = 60
const LEGACY_RACES: readonly Sc2Race[] = ['terran', 'zerg', 'protoss']

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    {urls: 'stun:stun.l.google.com:19302'},
    {urls: 'stun:stun1.l.google.com:19302'},
  ],
}

type SignalPayload = {
  readonly t: 'offer' | 'answer'
  readonly sdp: string
}

type ChunkEnvelope = {
  readonly __p2pChunk: number
  readonly i: number
  readonly n: number
  readonly d: string
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let bin = ''
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i])
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function base64UrlToBytes(b64u: string): Uint8Array {
  const padded = b64u.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64u.length + 3) % 4)
  const bin = atob(padded)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

async function encodeSignal(payload: SignalPayload): Promise<string> {
  const raw = new TextEncoder().encode(JSON.stringify(payload))
  if (typeof CompressionStream === 'function') {
    try {
      const cs = new CompressionStream('gzip')
      const writer = cs.writable.getWriter()
      await writer.write(raw)
      await writer.close()
      const buf = await new Response(cs.readable).arrayBuffer()
      return SIGNAL_PREFIX_GZ + bytesToBase64Url(new Uint8Array(buf))
    } catch { /* fallback to uncompressed */ }
  }
  return SIGNAL_PREFIX_RAW + bytesToBase64Url(raw)
}

async function decodeSignal(rawCode: string): Promise<SignalPayload> {
  const clean = rawCode.trim().replace(/\s+/g, '')
  let jsonText = ''
  if (clean.startsWith(SIGNAL_PREFIX_GZ)) {
    if (typeof DecompressionStream !== 'function') {
      throw new Error('当前浏览器不支持解压 P2P 握手码，请升级浏览器')
    }
    const bytes = base64UrlToBytes(clean.slice(SIGNAL_PREFIX_GZ.length))
    const ds = new DecompressionStream('gzip')
    const writer = ds.writable.getWriter()
    await writer.write(bytes as unknown as BufferSource)
    await writer.close()
    jsonText = await new Response(ds.readable).text()
  } else if (clean.startsWith(SIGNAL_PREFIX_RAW)) {
    const bytes = base64UrlToBytes(clean.slice(SIGNAL_PREFIX_RAW.length))
    jsonText = new TextDecoder().decode(bytes)
  } else {
    throw new Error('无效的 P2P 握手码格式（需以 SC3P2P1: 或 SC3P2P1Z: 开头）')
  }
  const parsed = JSON.parse(jsonText) as Partial<SignalPayload>
  if ((parsed.t !== 'offer' && parsed.t !== 'answer') || typeof parsed.sdp !== 'string' || !parsed.sdp) {
    throw new Error('P2P 握手码内容损坏或不完整')
  }
  return {t: parsed.t, sdp: parsed.sdp}
}

function waitForIceGathering(pc: RTCPeerConnection, timeoutMs = ICE_GATHER_TIMEOUT_MS): Promise<void> {
  if (pc.iceGatheringState === 'complete') return Promise.resolve()
  return new Promise(resolve => {
    let done = false
    const finish = () => {
      if (done) return
      done = true
      window.clearTimeout(timer)
      pc.removeEventListener('icegatheringstatechange', onState)
      pc.removeEventListener('icecandidate', onCand)
      resolve()
    }
    const onState = () => {
      if (pc.iceGatheringState === 'complete') finish()
    }
    const onCand = (ev: RTCPeerConnectionIceEvent) => {
      if (!ev.candidate) finish()
    }
    const timer = window.setTimeout(finish, timeoutMs)
    pc.addEventListener('icegatheringstatechange', onState)
    pc.addEventListener('icecandidate', onCand)
  })
}

class ChunkedChannel {
  private sendSeq = 0
  private readonly rxBuffers = new Map<number, {total: number; parts: string[]; count: number}>()

  constructor(
    private readonly dc: RTCDataChannel,
    private readonly onJson: (text: string) => void,
  ) {
    this.dc.onmessage = ev => {
      if (typeof ev.data !== 'string') return
      const text = ev.data
      if (text.startsWith('{"__p2pChunk":')) {
        try {
          const env = JSON.parse(text) as ChunkEnvelope
          let entry = this.rxBuffers.get(env.__p2pChunk)
          if (!entry) {
            entry = {total: env.n, parts: new Array(env.n), count: 0}
            this.rxBuffers.set(env.__p2pChunk, entry)
          }
          if (entry.parts[env.i] === undefined) {
            entry.parts[env.i] = env.d
            entry.count++
          }
          if (entry.count >= entry.total) {
            this.rxBuffers.delete(env.__p2pChunk)
            this.onJson(entry.parts.join(''))
          }
        } catch { /* ignore malformed chunk */ }
        return
      }
      this.onJson(text)
    }
  }

  get isOpen(): boolean {
    return this.dc.readyState === 'open'
  }

  sendText(text: string): boolean {
    if (this.dc.readyState !== 'open') return false
    try {
      if (text.length <= CHUNK_SIZE) {
        this.dc.send(text)
        return true
      }
      const id = ++this.sendSeq
      const total = Math.ceil(text.length / CHUNK_SIZE)
      for (let i = 0; i < total; i++) {
        const chunk: ChunkEnvelope = {
          __p2pChunk: id,
          i,
          n: total,
          d: text.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE),
        }
        this.dc.send(JSON.stringify(chunk))
      }
      return true
    } catch {
      return false
    }
  }

  close(): void {
    this.rxBuffers.clear()
    try { this.dc.close() } catch { /* ignore */ }
  }
}

function randomUint32(): number {
  const buf = new Uint32Array(1)
  crypto.getRandomValues(buf)
  return (buf[0] >>> 0) || 1
}

function sanitizeName(raw: string | undefined, fallback: string): string {
  const clean = String(raw ?? '').replace(/[\r\n\t]/g, ' ').trim().slice(0, 18)
  return clean || fallback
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

function isValidAiProfile(p: unknown): p is Exclude<AiProfile, 'none'> {
  return p === 'full' || p === 'aggressive' || p === 'macro' || p === 'tactical'
}

function isValidMapId(m: unknown): m is MapId {
  return m === 'ashes' || m === 'storm' || m === 'coastal' || m === 'training' || m === 'local'
}

function resolveRace(r: Sc2Race | 'random', rules?: MatchRules): Sc2Race {
  if (r !== 'random') return r
  const races = rules ? ROOM_RACES : LEGACY_RACES
  return races[randomUint32() % races.length]
}

function clearSeat(seat: RoomSeatView, role: 'open' | 'empty' = 'open'): void {
  seat.role = role
  seat.playerId = undefined
  seat.name = ''
  seat.race = 'random'
  seat.rosterMode = 'custom'
  seat.aiProfile = 'full'
  seat.ready = false
  seat.connected = false
  seat.isHost = false
}

type P2pPeerSession = {
  readonly playerId: string
  name: string
  readonly isLocalHost: boolean
  pc?: RTCPeerConnection
  channel?: ChunkedChannel
  open: boolean
}

type P2pMatchPlayer = {
  readonly playerId: string
  readonly team: number
  readonly side: PlayerSide
  ready: boolean
}

export type P2pHostOptions = {
  readonly hostPlayerId: string
  readonly hostName: string
  readonly name?: string
  readonly teamSize?: 1 | 2 | 3 | 4
  readonly map?: RoomMapRef
  readonly customLayout?: LocalData | null
  readonly scenario?: Scenario
  readonly rules?: MatchRules
  readonly rosterMode?: RosterMode
  readonly race?: Sc2Race
  readonly fillCpu?: boolean
  readonly onHostMessage: (msg: ServerMessage) => void
  readonly onPeerCountChange?: (connectedPeers: number) => void
}

/**
 * Serverless WebRTC Star-Topology Room Host.
 * Runs the identical room & lockstep turn-relay protocol in the Host's browser
 * with zero Node server required.
 */
export class P2pRoomHost {
  readonly code: string
  name: string
  readonly hostPlayerId: string
  teamSize: 1 | 2 | 3 | 4 = 2
  scenario: Scenario = 'sc2'
  private configuredRules?: MatchRules
  get rules(): MatchRules | undefined {
    if (this.configuredRules) return this.configuredRules
    const cross = this.customLayout?.crosscraft?.source === 'warcraft' ||
      this.activeSeats().some(seat => seat.race.startsWith('wc_'))
    return cross ? 'starcraft' : undefined
  }
  map: RoomMapRef
  customLayout: LocalData | null = null
  status: 'lobby' | 'playing' = 'lobby'
  countdownEndsAt: number | null = null
  private countdownTimer = 0
  private readyTimer = 0
  private lockstepTimer = 0
  readonly seats: RoomSeatView[] = []
  readonly chat: RoomChatEntry[] = []
  private chatSeq = 0
  private pingSeq = 0
  private readonly pingBuckets = new Map<string, number[]>()

  private readonly peers = new Map<string, P2pPeerSession>()
  private peerSeq = 0
  private pendingOffer: {pc: RTCPeerConnection; dc: RTCDataChannel; peerId: string} | null = null

  private matchSeed = 1
  private resolvedSeats: MatchSeatSpec[] = []
  private matchPlayers = new Map<string, P2pMatchPlayer>()
  private matchStarted = false
  private lockstepTurn = 0
  private lockstepTick = 0
  private lockstepStepTicks = LOCKSTEP_DEFAULT_STEP_TICKS
  private lockstepPendingActions: LockstepAction[] = []
  private hostActionSeq = 0
  private lockstepChecksums = new Map<number, Map<number, number>>()
  private desyncReportedTicks = new Set<number>()
  private matchOverReports = new Map<number, PlayerSide | null>()

  private readonly onHostMessage: (msg: ServerMessage) => void
  private readonly onPeerCountChange?: (connectedPeers: number) => void

  constructor(opts: P2pHostOptions) {
    this.onHostMessage = opts.onHostMessage
    this.onPeerCountChange = opts.onPeerCountChange
    this.hostPlayerId = opts.hostPlayerId
    this.code = 'P2P-' + (randomUint32() % 0xffff).toString(36).toUpperCase().padStart(4, '0')
    this.teamSize = opts.teamSize && opts.teamSize >= 1 && opts.teamSize <= 4 ? opts.teamSize : 2
    this.configuredRules = isMatchRules(opts?.rules) ? opts.rules : undefined
    this.scenario = opts.scenario === 'classic' || opts.scenario === 'training' ? opts.scenario : 'sc2'
    this.map = opts.map && isValidMapId(opts.map.mapId) ? {...opts.map} : defaultMapForSize(this.teamSize)
    if (opts.customLayout) {
      this.customLayout = opts.customLayout
      this.map = {...this.map, mapId: 'local', starts: opts.customLayout.starts.length, hasCustomLayout: true}
    } else if (this.map.mapId === 'local') {
      this.map = defaultMapForSize(this.teamSize)
    }
    this.name = sanitizeName(opts.name, `${opts.hostName} 的无服直连房`)
    const hostRace: Sc2Race = isValidRace(opts.race) ? opts.race : 'terran'
    const fillCpu = Boolean(opts.fillCpu)

    this.peers.set(this.hostPlayerId, {
      playerId: this.hostPlayerId,
      name: opts.hostName,
      isLocalHost: true,
      open: true,
    })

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
          ...(isHostSeat ? {playerId: this.hostPlayerId} : {}),
          name: isHostSeat ? opts.hostName : '',
          race: isHostSeat ? hostRace : 'random',
          rosterMode: isHostSeat && opts.rosterMode === 'sc2' ? 'sc2' : 'custom',
          aiProfile: 'full',
          ready: isHostSeat || autoCpu,
          connected: isHostSeat,
          color: colorForTeam(team),
          isHost: isHostSeat,
        })
      }
    }

    this.addSystemChat(`${opts.hostName} 创建了无服 P2P 帧同步房间（${this.teamSize}V${this.teamSize} · 无需服务器）`)
    this.broadcastState(true)
  }

  get connectedGuestCount(): number {
    let count = 0
    for (const p of this.peers.values()) {
      if (!p.isLocalHost && p.open) count++
    }
    return count
  }

  private notifyPeerCount(): void {
    this.onPeerCountChange?.(this.connectedGuestCount)
  }

  /** Creates a fresh WebRTC Offer invite code for the next guest to join. */
  async createInviteOffer(): Promise<string> {
    if (typeof RTCPeerConnection !== 'function') {
      throw new Error('当前浏览器不支持 WebRTC P2P 直连')
    }
    if (this.pendingOffer) {
      try { this.pendingOffer.dc.close() } catch { /* ignore */ }
      try { this.pendingOffer.pc.close() } catch { /* ignore */ }
      this.pendingOffer = null
    }
    const pc = new RTCPeerConnection(RTC_CONFIG)
    const dc = pc.createDataChannel('faultline-mp', {ordered: true})
    const peerId = `p2p_g${++this.peerSeq}_${(randomUint32() & 0xffff).toString(16)}`
    this.pendingOffer = {pc, dc, peerId}

    const offer = await pc.createOffer()
    await pc.setLocalDescription(offer)
    await waitForIceGathering(pc)
    const sdp = pc.localDescription?.sdp
    if (!sdp) throw new Error('无法生成 P2P 邀请码（SDP 为空）')
    return encodeSignal({t: 'offer', sdp})
  }

  /** Completes the WebRTC handshake by accepting the guest's Answer code. */
  async acceptGuestAnswer(answerCode: string): Promise<void> {
    if (!this.pendingOffer) {
      throw new Error('请先点击「生成邀请码」，再粘贴对方的应答码')
    }
    const sig = await decodeSignal(answerCode)
    if (sig.t !== 'answer') {
      throw new Error('需要粘贴访客返回的「应答码」，而非房主邀请码')
    }
    const {pc, dc, peerId} = this.pendingOffer
    this.pendingOffer = null
    const peer: P2pPeerSession = {
      playerId: peerId,
      name: `访客 ${this.peerSeq}`,
      isLocalHost: false,
      pc,
      open: false,
    }
    this.peers.set(peerId, peer)

    const bindChannel = (channel: RTCDataChannel) => {
      const wrapped = new ChunkedChannel(channel, raw => {
        try {
          const msg = decodeRoomMessage<ClientMessage>(raw)
          this.handleClientMessage(peer, msg)
        } catch { /* ignore */ }
      })
      peer.channel = wrapped
      const onOpen = () => {
        peer.open = true
        this.notifyPeerCount()
      }
      if (channel.readyState === 'open') onOpen()
      else channel.onopen = onOpen
      channel.onclose = () => this.onGuestDisconnected(peerId)
      channel.onerror = () => this.onGuestDisconnected(peerId)
    }
    bindChannel(dc)
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed' || pc.connectionState === 'disconnected') {
        if (!peer.open) return
        this.onGuestDisconnected(peerId)
      }
    }

    await pc.setRemoteDescription({type: 'answer', sdp: sig.sdp})
  }

  /** Processes a message sent locally by the Host player. */
  receiveHostMessage(msg: ClientMessage): void {
    const host = this.peers.get(this.hostPlayerId)
    if (!host) return
    this.handleClientMessage(host, msg)
  }

  private onGuestDisconnected(peerId: string): void {
    const peer = this.peers.get(peerId)
    if (!peer || peer.isLocalHost) return
    const wasOpen = peer.open
    peer.open = false
    peer.channel?.close()
    try { peer.pc?.close() } catch { /* ignore */ }
    this.peers.delete(peerId)
    if (wasOpen) this.notifyPeerCount()

    const seat = this.seatOfPlayer(peerId)
    if (!seat) return
    const name = seat.name || peer.name
    if (this.status === 'playing') {
      seat.connected = false
      const mp = this.matchPlayers.get(peerId)
      if (mp) {
        this.lockstepPendingActions.push({kind: 'surrender', team: mp.team, seq: ++this.hostActionSeq})
      }
      this.addSystemChat(`${name} P2P 连接断开并判定投降`)
      this.broadcastState()
      return
    }
    clearSeat(seat)
    this.cancelCountdown('有玩家离开，开战倒计时已取消', false)
    this.addSystemChat(`${name} 断开了 P2P 直连`)
    this.broadcastState()
  }

  private activeSeats(): RoomSeatView[] {
    return this.seats.filter(s => s.slotIndex <= this.teamSize)
  }

  private humanSeats(): RoomSeatView[] {
    return this.activeSeats().filter(s => s.role === 'human' && Boolean(s.playerId))
  }

  private seatOfPlayer(playerId: string): RoomSeatView | undefined {
    return this.seats.find(s => s.role === 'human' && s.playerId === playerId)
  }

  private get rosterMode(): RosterMode {
    return this.seatOfPlayer(this.hostPlayerId)?.rosterMode ?? 'custom'
  }

  snapshot(): RoomStateSnapshot {
    return {
      code: this.code,
      name: this.name,
      hostPlayerId: this.hostPlayerId,
      teamSize: this.teamSize,
      scenario: this.scenario,
      rules: this.rules,
      rosterMode: this.rosterMode,
      map: {...this.map, hasCustomLayout: Boolean(this.customLayout)},
      status: this.status,
      syncMode: 'lockstep',
      transport: 'p2p',
      hasPassword: false,
      isPrivate: true,
      countdownEndsAt: this.countdownEndsAt,
      seats: this.activeSeats().map(s => ({
        ...s,
        isHost: s.playerId === this.hostPlayerId && s.role === 'human',
      })),
      chat: this.chat.slice(),
    }
  }

  private sendToPeer(peer: P2pPeerSession, msg: ServerMessage): void {
    if (peer.isLocalHost) {
      this.onHostMessage(msg)
      return
    }
    if (!peer.open || !peer.channel?.isOpen) return
    peer.channel.sendText(encodeRoomMessage(msg))
  }

  private sendError(peer: P2pPeerSession, message: string): void {
    this.sendToPeer(peer, {type: 'error', message})
  }

  private broadcast(msg: ServerMessage, includeCustomLayout = false): void {
    const out: ServerMessage =
      includeCustomLayout && msg.type === 'room_state'
        ? {...msg, customLayout: this.customLayout}
        : msg
    const serialized = encodeRoomMessage(out)
    for (const peer of this.peers.values()) {
      if (peer.isLocalHost) {
        this.onHostMessage(out)
      } else if (peer.open && peer.channel?.isOpen) {
        peer.channel.sendText(serialized)
      }
    }
  }

  private broadcastToSide(side: PlayerSide, msg: ServerMessage): void {
    const serialized = JSON.stringify(msg)
    for (const s of this.seats) {
      if (s.role !== 'human' || !s.playerId || s.side !== side) continue
      const peer = this.peers.get(s.playerId)
      if (!peer) continue
      if (peer.isLocalHost) this.onHostMessage(msg)
      else if (peer.open && peer.channel?.isOpen) peer.channel.sendText(serialized)
    }
  }

  private broadcastState(includeCustomLayout = false): void {
    this.broadcast({type: 'room_state', room: this.snapshot()}, includeCustomLayout)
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

  private resetGuestReadiness(): void {
    for (const seat of this.humanSeats()) {
      if (seat.playerId !== this.hostPlayerId) seat.ready = false
    }
  }

  private movePlayer(source: RoomSeatView, dest: RoomSeatView): void {
    const isHost = source.playerId === this.hostPlayerId
    dest.role = 'human'
    dest.playerId = source.playerId
    dest.name = source.name
    dest.race = source.race
    dest.rosterMode = source.rosterMode ?? 'custom'
    dest.connected = source.connected
    dest.isHost = isHost
    dest.ready = isHost
    clearSeat(source)
  }

  private cancelCountdown(reason?: string, broadcast = true): void {
    if (this.countdownTimer) {
      window.clearTimeout(this.countdownTimer)
      this.countdownTimer = 0
    }
    if (this.countdownEndsAt === null) return
    this.countdownEndsAt = null
    if (reason) this.addSystemChat(reason)
    if (broadcast) this.broadcastState()
  }

  private handleClientMessage(peer: P2pPeerSession, msg: ClientMessage): void {
    switch (msg.type) {
      case 'ping': {
        this.sendToPeer(peer, {type: 'pong', ts: msg.ts, serverNow: Date.now()})
        return
      }
      case 'hello': {
        peer.name = sanitizeName(msg.name, peer.name)
        this.sendToPeer(peer, {
          type: 'welcome',
          playerId: peer.playerId,
          token: peer.playerId,
          name: peer.name,
          serverVersion: 'p2p-lockstep',
        })
        if (!peer.isLocalHost && !this.seatOfPlayer(peer.playerId)) {
          this.seatNewGuest(peer)
        } else {
          this.broadcastState(true)
        }
        return
      }
      case 'set_name': {
        peer.name = sanitizeName(msg.name, peer.name)
        const seat = this.seatOfPlayer(peer.playerId)
        if (seat) {
          seat.name = peer.name
          this.broadcastState()
        }
        return
      }
      case 'join_room': {
        if (!this.seatOfPlayer(peer.playerId)) {
          this.seatNewGuest(peer, msg.race, msg.rosterMode)
        } else {
          this.broadcastState(true)
        }
        return
      }
      case 'chat': {
        const text = String(msg.text ?? '').replace(/[\r\n]/g, ' ').trim().slice(0, 200)
        if (!text) return
        const seat = this.seatOfPlayer(peer.playerId)
        const scope: ChatChannelScope =
          msg.scope === 'allies' && seat
            ? 'allies'
            : msg.scope === 'whisper' && typeof msg.targetTeam === 'number'
              ? 'whisper'
              : 'all'
        const matchTick = typeof msg.matchTick === 'number' && Number.isFinite(msg.matchTick)
          ? Math.max(0, Math.trunc(msg.matchTick))
          : undefined
        if (scope === 'whisper') {
          const targetSeat = this.activeSeats().find(
            s => s.team === msg.targetTeam && (s.role === 'human' || s.role === 'cpu'),
          )
          if (!targetSeat) {
            this.sendError(peer, '私聊目标席位不存在')
            return
          }
          const targetName = targetSeat.role === 'human'
            ? targetSeat.name
            : `电脑 ${targetSeat.side === 0 ? '友' : '敌'}${targetSeat.slotIndex}`
          const entry: RoomChatEntry = {
            id: ++this.chatSeq,
            sender: peer.name,
            senderTeam: seat?.team,
            senderPlayerId: peer.playerId,
            side: seat?.side,
            color: seat?.color,
            scope: 'whisper',
            targetTeam: targetSeat.team,
            targetName,
            ...(matchTick !== undefined ? {matchTick} : {}),
            text,
            time: Date.now(),
          }
          this.sendToPeer(peer, {type: 'chat', entry})
          if (targetSeat.role === 'human' && targetSeat.playerId && targetSeat.playerId !== peer.playerId) {
            const targetPeer = this.peers.get(targetSeat.playerId)
            if (targetPeer) this.sendToPeer(targetPeer, {type: 'chat', entry})
          }
          return
        }
        const entry: RoomChatEntry = {
          id: ++this.chatSeq,
          sender: peer.name,
          senderTeam: seat?.team,
          senderPlayerId: peer.playerId,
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
        return
      }
      case 'tactical_ping': {
        if (this.status !== 'playing') return
        const seat = this.seatOfPlayer(peer.playerId)
        if (!seat || !Number.isFinite(msg.x) || !Number.isFinite(msg.y)) return
        const now = Date.now()
        const prev = (this.pingBuckets.get(peer.playerId) ?? []).filter(ts => now - ts < 4000)
        if (prev.length >= 4) {
          this.sendError(peer, '战术信号发送过于频繁，请稍候')
          return
        }
        prev.push(now)
        this.pingBuckets.set(peer.playerId, prev)
        const kind: TacticalPingKind = msg.kind === 'attack' || msg.kind === 'defend' ? msg.kind : 'alert'
        const label = typeof msg.label === 'string' ? msg.label.replace(/[\r\n]/g, ' ').trim().slice(0, 48) : undefined
        const matchTick = typeof msg.matchTick === 'number' && Number.isFinite(msg.matchTick)
          ? Math.max(0, Math.trunc(msg.matchTick))
          : undefined
        const ping: Omit<BattleTacticalPing, 'createdAtMs'> = {
          id: ++this.pingSeq,
          sender: peer.name,
          senderTeam: seat.team,
          senderPlayerId: peer.playerId,
          side: seat.side,
          color: seat.color,
          x: Math.round(msg.x),
          y: Math.round(msg.y),
          kind,
          ...(label ? {label} : {}),
          ...(matchTick !== undefined ? {matchTick} : {}),
        }
        this.broadcastToSide(seat.side, {type: 'tactical_ping', ping})
        return
      }
      case 'update_room': {
        this.handleUpdateRoom(peer, msg)
        return
      }
      case 'update_seat': {
        this.handleUpdateSeat(peer, msg)
        return
      }
      case 'shuffle_teams': {
        this.handleShuffleTeams(peer)
        return
      }
      case 'start_match': {
        this.handleStartMatch(peer)
        return
      }
      case 'cancel_countdown': {
        if (peer.playerId !== this.hostPlayerId) {
          this.sendError(peer, '只有房主可以取消倒计时')
          return
        }
        this.cancelCountdown('房主已取消开战倒计时', true)
        return
      }
      case 'match_ready': {
        this.handleMatchReady(peer)
        return
      }
      case 'lockstep_input': {
        const mp = this.matchPlayers.get(peer.playerId)
        if (!mp || this.status !== 'playing' || !this.matchStarted) return
        const a = msg.action
        const seq = Number.isFinite(a.seq) ? Math.trunc(a.seq) : ++this.hostActionSeq
        if (a.kind === 'cmd') this.lockstepPendingActions.push({kind: 'cmd', team: mp.team, seq, command: a.command})
        else if (a.kind === 'plan') this.lockstepPendingActions.push({kind: 'plan', team: mp.team, seq, value: a.value})
        else if (a.kind === 'surrender') this.lockstepPendingActions.push({kind: 'surrender', team: mp.team, seq})
        return
      }
      case 'match_surrender': {
        const mp = this.matchPlayers.get(peer.playerId)
        if (!mp || this.status !== 'playing') return
        this.lockstepPendingActions.push({kind: 'surrender', team: mp.team, seq: ++this.hostActionSeq})
        return
      }
      case 'lockstep_checksum': {
        this.handleChecksum(peer, msg.tick, msg.hash)
        return
      }
      case 'lockstep_match_over': {
        this.handleMatchOver(peer, msg.winnerSide)
        return
      }
      case 'request_sync_switch': {
        this.sendError(peer, '无服 P2P 直连模式仅运行帧同步（无独立逻辑服务器）')
        return
      }
      case 'leave_room': {
        if (!peer.isLocalHost) {
          this.onGuestDisconnected(peer.playerId)
        }
        return
      }
    }
  }

  private seatNewGuest(peer: P2pPeerSession, preferredRace?: Sc2Race, rosterMode?: RosterMode): void {
    if (this.status === 'playing') {
      this.sendError(peer, '对局已在进行中，无法中途加入')
      return
    }
    this.cancelCountdown('新玩家通过 P2P 直连加入，倒计时已取消', false)
    const active = this.activeSeats()
    const target = active.find(s => s.side === 1 && s.role === 'open') ?? active.find(s => s.role === 'open')
    if (!target) {
      this.sendError(peer, '房间席位已满')
      return
    }
    target.role = 'human'
    target.playerId = peer.playerId
    target.name = peer.name
    target.race = isValidRace(preferredRace) ? preferredRace : 'terran'
    target.rosterMode = isValidRosterMode(rosterMode) ? rosterMode : 'custom'
    target.ready = false
    target.connected = true
    this.addSystemChat(`${peer.name} 已通过无服 P2P 直连入座（${target.side === 0 ? '我方' : '敌方'} ${target.slotIndex}号席）`)
    this.broadcastState(true)
  }

  private handleUpdateRoom(peer: P2pPeerSession, msg: Extract<ClientMessage, {type: 'update_room'}>): void {
    if (this.status !== 'lobby') {
      this.sendError(peer, '对局进行中无法修改房间配置')
      return
    }
    if (peer.playerId !== this.hostPlayerId) {
      this.sendError(peer, '只有房主可以修改房间设置')
      return
    }
    if (msg.rules !== undefined && !isMatchRules(msg.rules)) {
      this.sendError(peer, '对战规则无效')
      return
    }
    this.cancelCountdown('房间设置已更改，开战倒计时已取消', false)
    let layoutChanged = false
    if (msg.name !== undefined) this.name = sanitizeName(msg.name, this.name)
    if (msg.teamSize && msg.teamSize >= 1 && msg.teamSize <= 4 && msg.teamSize !== this.teamSize) {
      const stranded = this.seats.filter(s => s.slotIndex > msg.teamSize! && s.role === 'human' && s.playerId)
      const destinations = this.seats.filter(d => d.slotIndex <= msg.teamSize! && d.role !== 'human')
        .sort((a, b) => Number(a.role === 'cpu') - Number(b.role === 'cpu'))
      if (destinations.length < stranded.length) {
        this.sendError(peer, `当前有 ${this.humanSeats().length} 名玩家，无法缩减为 ${msg.teamSize}V${msg.teamSize}`)
        return
      }
      stranded.forEach((s, i) => this.movePlayer(s, destinations[i]))
      this.teamSize = msg.teamSize
    }
    if (msg.scenario && (msg.scenario === 'sc2' || msg.scenario === 'classic' || msg.scenario === 'training')) {
      this.scenario = msg.scenario
    }
    if (msg.rosterMode && isValidRosterMode(msg.rosterMode)) {
      const hostSeat = this.seatOfPlayer(this.hostPlayerId)
      if (hostSeat) hostSeat.rosterMode = msg.rosterMode
    }
    if (msg.map && isValidMapId(msg.map.mapId)) {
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
        layoutChanged = true
      }
    }
    if (msg.customLayout !== undefined) {
      this.customLayout = msg.customLayout
      if (msg.customLayout) {
        this.map = {...this.map, mapId: 'local', starts: msg.customLayout.starts.length, hasCustomLayout: true}
      }
      layoutChanged = true
    }
    if (msg.rules !== undefined) this.configuredRules = msg.rules
    if (msg.rules || msg.map || msg.teamSize || msg.rosterMode || msg.customLayout !== undefined) {
      this.resetGuestReadiness()
    }
    this.broadcastState(layoutChanged)
  }

  private handleUpdateSeat(peer: P2pPeerSession, msg: Extract<ClientMessage, {type: 'update_seat'}>): void {
    if (this.status !== 'lobby') {
      this.sendError(peer, '对局进行中无法修改席位')
      return
    }
    const target = this.activeSeats().find(s => s.team === msg.team)
    const mySeat = this.seatOfPlayer(peer.playerId)
    if (!target || !mySeat) return
    const isHost = peer.playerId === this.hostPlayerId
    if (this.countdownEndsAt !== null) {
      this.cancelCountdown('席位或准备状态变动，开战倒计时已取消', false)
    }

    if (msg.takeSeat) {
      if (target === mySeat) return
      if (target.role !== 'open' && target.role !== 'empty') {
        this.sendError(peer, '目标席位已被占用')
        return
      }
      this.movePlayer(mySeat, target)
      if (isHost) this.resetGuestReadiness()
      this.broadcastState()
      return
    }

    if (msg.kick) {
      if (!isHost) { this.sendError(peer, '只有房主可以移出玩家'); return }
      if (target.role !== 'human' || !target.playerId || target.playerId === this.hostPlayerId) return
      const kicked = this.peers.get(target.playerId)
      if (kicked) {
        this.sendToPeer(kicked, {type: 'room_closed', code: this.code, reason: '你已被房主移出 P2P 房间'})
        this.onGuestDisconnected(kicked.playerId)
      }
      return
    }

    if (target === mySeat) {
      const race = isValidSeatRace(msg.race) ? msg.race : target.race
      const rosterMode = msg.rosterMode && isValidRosterMode(msg.rosterMode) ? msg.rosterMode : target.rosterMode
      if (target.race !== race || target.rosterMode !== rosterMode) {
        target.race = race
        target.rosterMode = rosterMode
        if (isHost) this.resetGuestReadiness()
        else target.ready = false
      } else if (typeof msg.ready === 'boolean') {
        target.ready = isHost || msg.ready
      }
      this.broadcastState()
      return
    }

    if (!isHost) { this.sendError(peer, '只有房主可以编辑其他席位'); return }
    if (target.role === 'human') { this.sendError(peer, '无法直接覆盖已就座的玩家'); return }
    const prevRole = target.role
    if (msg.role === 'empty' || msg.role === 'open') {
      clearSeat(target, msg.role)
      if (prevRole === 'cpu') this.resetGuestReadiness()
    } else if (msg.role === 'cpu' || target.role === 'cpu') {
      target.role = 'cpu'
      target.ready = true
      target.race = isValidSeatRace(msg.race) ? msg.race : target.race
      target.rosterMode = msg.rosterMode && isValidRosterMode(msg.rosterMode) ? msg.rosterMode : (target.rosterMode ?? 'custom')
      target.aiProfile = isValidAiProfile(msg.aiProfile) ? msg.aiProfile : target.aiProfile
      this.resetGuestReadiness()
    }
    this.broadcastState()
  }

  private handleShuffleTeams(peer: P2pPeerSession): void {
    if (this.status !== 'lobby' || peer.playerId !== this.hostPlayerId) return
    const active = this.activeSeats()
    const combatants = active.filter(s => s.role === 'human' || s.role === 'cpu').map(s => ({...s}))
    if (combatants.length < 2) {
      this.sendError(peer, '至少需要 2 名参战席位才能随机分队')
      return
    }
    for (let i = combatants.length - 1; i > 0; i--) {
      const j = randomUint32() % (i + 1)
      const tmp = combatants[i]; combatants[i] = combatants[j]; combatants[j] = tmp
    }
    for (const s of active) clearSeat(s, 'open')
    const s0 = active.filter(s => s.side === 0).sort((a, b) => a.slotIndex - b.slotIndex)
    const s1 = active.filter(s => s.side === 1).sort((a, b) => a.slotIndex - b.slotIndex)
    let i0 = 0, i1 = 0
    for (let k = 0; k < combatants.length; k++) {
      const src = combatants[k]
      const dst = (k % 2 === 0 && i0 < s0.length) || i1 >= s1.length ? s0[i0++] : s1[i1++]
      if (!dst) continue
      Object.assign(dst, {
        role: src.role,
        playerId: src.playerId,
        name: src.name,
        race: src.race,
        rosterMode: src.rosterMode ?? 'custom',
        aiProfile: src.aiProfile,
        connected: src.connected,
        isHost: src.role === 'human' && src.playerId === this.hostPlayerId,
        ready: src.role === 'cpu' || (src.role === 'human' && src.playerId === this.hostPlayerId),
      })
    }
    this.addSystemChat('房主已随机打乱阵营分队')
    this.broadcastState()
  }

  private validateReady(): {ok: true; combatants: RoomSeatView[]; side0: RoomSeatView[]; side1: RoomSeatView[]} | {ok: false; message: string} {
    const active = this.activeSeats()
    const combatants = active.filter(s => s.role === 'human' || s.role === 'cpu')
    const side0 = combatants.filter(s => s.side === 0)
    const side1 = combatants.filter(s => s.side === 1)
    if (side0.length === 0 || side1.length === 0) {
      return {ok: false, message: '双方至少各需要 1 名玩家或电脑才能开战'}
    }
    const unready = combatants.filter(s => s.role === 'human' && s.playerId !== this.hostPlayerId && !s.ready)
    if (unready.length > 0) {
      return {ok: false, message: `尚有玩家未准备：${unready.map(u => u.name).join('、')}`}
    }
    const maxStarts = this.map.mapId === 'local' && this.customLayout ? this.customLayout.starts.length : this.map.starts
    if (combatants.length > maxStarts) {
      return {ok: false, message: `当前地图仅有 ${maxStarts} 个出生点，无法容纳 ${combatants.length} 席开战`}
    }
    return {ok: true, combatants, side0, side1}
  }

  private handleStartMatch(peer: P2pPeerSession): void {
    if (this.status !== 'lobby') { this.sendError(peer, '对局已经在进行中'); return }
    if (peer.playerId !== this.hostPlayerId) { this.sendError(peer, '只有房主可以开始游戏'); return }
    const check = this.validateReady()
    if (check.ok === false) { this.sendError(peer, check.message); return }
    if (this.countdownEndsAt !== null) return
    this.countdownEndsAt = Date.now() + COUNTDOWN_MS
    this.addSystemChat('无服 P2P 帧同步部署倒计时：3 秒后开战…')
    this.broadcastState()
    this.countdownTimer = window.setTimeout(() => {
      this.countdownTimer = 0
      this.countdownEndsAt = null
      if (this.status !== 'lobby') return
      const recheck = this.validateReady()
      if (recheck.ok === false) {
        this.addSystemChat('开战条件已变更：' + recheck.message)
        this.broadcastState()
        return
      }
      this.launchLockstepMatch(recheck.combatants, recheck.side0, recheck.side1)
    }, COUNTDOWN_MS)
  }

  private launchLockstepMatch(combatants: RoomSeatView[], side0: RoomSeatView[], side1: RoomSeatView[]): void {
    this.matchSeed = randomUint32()
    this.lockstepTurn = 0
    this.lockstepTick = 0
    this.lockstepPendingActions = []
    this.lockstepChecksums.clear()
    this.desyncReportedTicks.clear()
    this.matchOverReports.clear()
    this.matchStarted = false
    this.status = 'playing'

    this.resolvedSeats = combatants.map(s => ({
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

    this.matchPlayers.clear()
    for (const s of combatants) {
      if (s.role !== 'human' || !s.playerId) continue
      this.matchPlayers.set(s.playerId, {
        playerId: s.playerId,
        team: s.team,
        side: s.side,
        ready: false,
      })
    }

    this.addSystemChat(`无服 P2P 战区部署开始 · ${this.map.title}（${side0.length}V${side1.length} · 帧同步）`)
    this.broadcastState()

    for (const [playerId, mp] of this.matchPlayers) {
      const peer = this.peers.get(playerId)
      const resolved = this.resolvedSeats.find(s => s.team === mp.team)
      if (!peer || !resolved) continue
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
        syncMode: 'lockstep',
        transport: 'p2p',
        matchSeed: this.matchSeed,
        turnStepTicks: this.lockstepStepTicks,
        inputDelayTurns: LOCKSTEP_DEFAULT_DELAY_TURNS,
      }
      this.sendToPeer(peer, {
        type: 'match_starting',
        start,
        ...(this.customLayout ? {customLayout: this.customLayout} : {}),
      })
    }

    if (this.readyTimer) window.clearTimeout(this.readyTimer)
    this.readyTimer = window.setTimeout(() => {
      this.readyTimer = 0
      this.beginLockstepClock()
    }, READY_TIMEOUT_MS)
  }

  private handleMatchReady(peer: P2pPeerSession): void {
    const mp = this.matchPlayers.get(peer.playerId)
    if (!mp || this.status !== 'playing') return
    mp.ready = true
    if (!this.matchStarted) {
      const allReady = Array.from(this.matchPlayers.values()).every(p => {
        const session = this.peers.get(p.playerId)
        return p.ready || !session?.open
      })
      if (allReady) {
        if (this.readyTimer) {
          window.clearTimeout(this.readyTimer)
          this.readyTimer = 0
        }
        this.beginLockstepClock()
      }
    }
  }

  private beginLockstepClock(): void {
    if (this.matchStarted || this.status !== 'playing') return
    this.matchStarted = true
    this.lockstepTimer = window.setInterval(() => this.emitTurn(), TICK_MS * this.lockstepStepTicks)
  }

  private emitTurn(): void {
    if (this.status !== 'playing') return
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
    this.lockstepTick += bundle.stepTicks
    this.broadcast({type: 'lockstep_turn', bundle})
  }

  private handleChecksum(peer: P2pPeerSession, rawTick: number, rawHash: number): void {
    const mp = this.matchPlayers.get(peer.playerId)
    if (!mp || this.status !== 'playing') return
    const tick = Math.trunc(rawTick)
    const hash = rawHash >>> 0
    let bucket = this.lockstepChecksums.get(tick)
    if (!bucket) {
      bucket = new Map()
      this.lockstepChecksums.set(tick, bucket)
    }
    bucket.set(mp.team, hash)
    if (bucket.size >= 2 && !this.desyncReportedTicks.has(tick)) {
      let expectedHash: number | undefined
      let actualHash: number | undefined
      for (const h of bucket.values()) {
        if (expectedHash === undefined) expectedHash = h
        else if (h !== expectedHash) { actualHash = h; break }
      }
      if (actualHash !== undefined && expectedHash !== undefined) {
        this.desyncReportedTicks.add(tick)
        const teams = Array.from(bucket.keys()).sort((a, b) => a - b)
        this.broadcast({type: 'lockstep_desync', tick, expectedHash, actualHash, teams})
        this.addSystemChat(`检测到无服 P2P 帧同步偏差（tick ${tick}）`)
      }
    }
  }

  private handleMatchOver(peer: P2pPeerSession, winnerSide: PlayerSide | null): void {
    const mp = this.matchPlayers.get(peer.playerId)
    if (!mp || this.status !== 'playing') return
    this.matchOverReports.set(mp.team, winnerSide)
    let connected = 0
    for (const p of this.matchPlayers.values()) {
      if (this.peers.get(p.playerId)?.open) connected++
    }
    if (this.matchOverReports.size >= Math.max(1, Math.ceil(connected / 2))) {
      this.stopMatch()
      this.broadcast({type: 'match_ended', winnerSide})
      for (const s of this.activeSeats()) {
        if (s.role === 'human') s.ready = s.playerId === this.hostPlayerId
      }
      this.broadcastState()
    }
  }

  private stopMatch(): void {
    if (this.countdownTimer) { window.clearTimeout(this.countdownTimer); this.countdownTimer = 0 }
    this.countdownEndsAt = null
    if (this.readyTimer) { window.clearTimeout(this.readyTimer); this.readyTimer = 0 }
    if (this.lockstepTimer) { window.clearInterval(this.lockstepTimer); this.lockstepTimer = 0 }
    this.matchStarted = false
    this.status = 'lobby'
    this.matchPlayers.clear()
    this.lockstepPendingActions = []
    this.lockstepChecksums.clear()
    this.desyncReportedTicks.clear()
    this.matchOverReports.clear()
  }

  dispose(): void {
    this.stopMatch()
    if (this.pendingOffer) {
      try { this.pendingOffer.dc.close() } catch { /* ignore */ }
      try { this.pendingOffer.pc.close() } catch { /* ignore */ }
      this.pendingOffer = null
    }
    for (const peer of this.peers.values()) {
      if (!peer.isLocalHost) {
        this.sendToPeer(peer, {type: 'room_closed', code: this.code, reason: '房主关闭了无服 P2P 房间'})
        peer.channel?.close()
        try { peer.pc?.close() } catch { /* ignore */ }
      }
    }
    this.peers.clear()
    this.onPeerCountChange?.(0)
  }
}

export class P2pGuestPeer {
  private pc: RTCPeerConnection | null = null
  private channel: ChunkedChannel | null = null
  private open = false
  private closed = false

  constructor(
    private readonly handlers: {
      onOpen: () => void
      onMessage: (msg: ServerMessage) => void
      onClose: (reason?: string) => void
    },
  ) {}

  get isOpen(): boolean {
    return this.open && Boolean(this.channel?.isOpen)
  }

  /** Accepts the Host's Offer code and returns the Guest's Answer code to paste back to the Host. */
  async connectWithOffer(offerCode: string): Promise<string> {
    if (typeof RTCPeerConnection !== 'function') {
      throw new Error('当前浏览器不支持 WebRTC P2P 直连')
    }
    const sig = await decodeSignal(offerCode)
    if (sig.t !== 'offer') {
      throw new Error('需要粘贴房主提供的「邀请码」，而非应答码')
    }
    const pc = new RTCPeerConnection(RTC_CONFIG)
    this.pc = pc
    pc.ondatachannel = ev => {
      const ch = new ChunkedChannel(ev.channel, raw => {
        try {
          const msg = decodeRoomMessage<ServerMessage>(raw)
          this.handlers.onMessage(msg)
        } catch { /* ignore */ }
      })
      this.channel = ch
      const markOpen = () => {
        if (this.closed || this.open) return
        this.open = true
        this.handlers.onOpen()
      }
      if (ev.channel.readyState === 'open') markOpen()
      else ev.channel.onopen = markOpen
      ev.channel.onclose = () => this.finishClose('P2P 直连通道已关闭')
      ev.channel.onerror = () => this.finishClose('P2P 直连通道异常')
    }
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed' || pc.connectionState === 'disconnected') {
        this.finishClose('与房主的 P2P 直连已断开')
      }
    }

    await pc.setRemoteDescription({type: 'offer', sdp: sig.sdp})
    const answer = await pc.createAnswer()
    await pc.setLocalDescription(answer)
    await waitForIceGathering(pc)
    const sdp = pc.localDescription?.sdp
    if (!sdp) throw new Error('无法生成 P2P 应答码（SDP 为空）')
    return encodeSignal({t: 'answer', sdp})
  }

  send(msg: ClientMessage): boolean {
    if (!this.channel?.isOpen) return false
    return this.channel.sendText(encodeRoomMessage(msg))
  }

  private finishClose(reason: string): void {
    if (this.closed) return
    this.closed = true
    this.open = false
    this.channel?.close()
    this.channel = null
    try { this.pc?.close() } catch { /* ignore */ }
    this.pc = null
    this.handlers.onClose(reason)
  }

  dispose(): void {
    this.closed = true
    this.open = false
    this.channel?.close()
    this.channel = null
    try { this.pc?.close() } catch { /* ignore */ }
    this.pc = null
  }
}
