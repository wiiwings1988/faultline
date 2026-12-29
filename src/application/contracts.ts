import type {
  AiDebugAction, AiProfile, Command, DamageKind, DeathType, Entity, Frame, HotkeyPreset, Kind, Pos, Scenario, MapId, MatchSeatSpec, MatchRules, PlayerSide, RosterMode, SkinMode, VoiceLang, Sc2Race,
} from '../domain/shared.ts'
import type {AmbushView} from './ambush.ts'
import type {TutorialView} from './tutorial.ts'

export * as tavernFloor from './tavern-floor.mjs'
export {TavernRegulars, regularProfiles, hallGaits} from './tavern-regulars.ts'
export type * from './tavern.ts'

export type Control = {
  id: string, key: string, label: string, tip: string, kind?: Kind, iconKey?: string,
  cooldownSeconds?: number, energyShortfall?: boolean,
  slot?: number, badge?: number, disabledReason?: string,
}
export type GroupAction = boolean | 'select' | 'save' | 'append' | 'steal'
export type Rect = Pos & {w: number, h: number}
export type Modal = '' | 'pause' | 'freeze' | 'help' | 'chat-log' | 'end'
export type ChatChannelScope = 'all' | 'allies' | 'whisper'
export type TacticalPingKind = 'alert' | 'attack' | 'defend'
export type BattleTacticalPing = {
  readonly id: number
  readonly sender: string
  readonly senderTeam: number
  readonly senderPlayerId?: string
  readonly side: PlayerSide
  readonly color: string
  readonly x: number
  readonly y: number
  readonly kind: TacticalPingKind
  readonly label?: string
  readonly createdAtMs: number
  readonly ageSec?: number
  readonly matchTick?: number
}
export type SyncMode = 'state' | 'lockstep'
export type MultiplayerTransportMode = 'server' | 'p2p'
export type P2pHandshakeState = {
  readonly role: 'host' | 'guest'
  readonly localCode: string
  readonly connectedPeers: number
  readonly note?: string
}

export type HudView = {
  frame: Frame
  isRemote?: boolean
  syncMode?: SyncMode
  transport?: MultiplayerTransportMode
  canSwitchSyncMode?: boolean
  syncSwitching?: boolean
  desyncWarning?: string
  selection: Entity[]
  groups: Map<string, number[]>
  groupSubgroups?: ReadonlyMap<string, Kind>
  mode: string
  message: string
  playing: boolean
  modal: Modal
  speed: number
  muted: boolean
  view: Rect
  cursor: Pos | null
  actions: Control[]
  alarm?: Pos
  ambush?: AmbushView
  tutorial?: TutorialView
  scenario: Scenario
  rosterMode: RosterMode
  playerRace?: Sc2Race
  aiRace?: Sc2Race
  aiProfile?: AiProfile
  skinMode: SkinMode
  voiceLang: VoiceLang
  hotkeyPreset?: HotkeyPreset
  activeSubgroup?: Kind
  subgroupCount?: number
  map?: MapId
  mapName?: string
  surrendered?: boolean
  peaks?: Partial<Record<Kind, number>>
  selectSeq?: number
  chatEntries?: readonly RoomChatEntry[]
  tacticalPings?: readonly BattleTacticalPing[]
  mutedTeams?: ReadonlySet<number>
}
export interface MatchPort {
  reset(
    scenario: Scenario,
    map?: MapId,
    rosterMode?: RosterMode,
    playerRace?: Sc2Race,
    aiRace?: Sc2Race,
    aiProfile?: AiProfile,
    seats?: readonly MatchSeatSpec[],
  ): void
  command(command: Command): void
  debugDeath(ids: number[], cause: DamageKind, deathType?: DeathType): void
  debugMarine?(team: 0 | 1, at: Pos, kind?: Kind, count?: number): void
  debugAi?(action: AiDebugAction): void
  debugCheat?(code: string): void
  surrender?(): void
  skipCinematic?(): void
  callMercenary?(mercId: string): void
  saveCheckpoint?(label?: string): void
  loadCheckpoint?(): void
  rate(speed: number): void
  readonly isRemote?: boolean
  readonly syncMode?: SyncMode
}

export type MultiplayerConnStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting'
export type RoomSeatRole = 'human' | 'cpu' | 'open' | 'empty'
export type RoomSeatView = {
  readonly team: number
  readonly side: PlayerSide
  readonly slotIndex: number
  role: RoomSeatRole
  playerId?: string
  name: string
  race: Sc2Race | 'random'
  /** Kept on the seat even when its race will be drawn at launch. */
  rosterMode?: RosterMode
  aiProfile: Exclude<AiProfile, 'none'>
  ready: boolean
  connected: boolean
  color: string
  isHost?: boolean
}
export type RoomMapRef = {
  readonly mapId: MapId
  readonly title: string
  readonly starts: number
  readonly catalogId?: string
  readonly chunkFile?: string
  readonly blobKey?: string
  readonly hasCustomLayout?: boolean
}
export type RoomSummary = {
  readonly rules?: MatchRules
  readonly code: string
  readonly name: string
  readonly hostName: string
  readonly teamSize: 1 | 2 | 3 | 4
  readonly humanCount: number
  readonly maxHumans: number
  readonly mapTitle: string
  readonly status: 'lobby' | 'playing'
  readonly syncMode?: SyncMode
  readonly hasPassword?: boolean
  readonly isPrivate?: boolean
}
export type RoomChatEntry = {
  readonly id: number
  readonly sender: string
  readonly senderTeam?: number
  readonly senderPlayerId?: string
  readonly side?: PlayerSide
  readonly color?: string
  readonly scope?: ChatChannelScope
  readonly targetTeam?: number
  readonly targetName?: string
  readonly matchTick?: number
  readonly ping?: Pos & {readonly kind?: TacticalPingKind}
  readonly text: string
  readonly time: number
  readonly system?: boolean
}
export type MatchmakingQueueCounts = {
  readonly '1': number
  readonly '2': number
  readonly '3': number
  readonly '4': number
}
export type MatchmakingTicketState = {
  readonly teamSize: 1 | 2 | 3 | 4
  readonly race: Sc2Race | 'random'
  readonly rosterMode: RosterMode
  readonly fillCpuOnTimeout: boolean
  readonly timeoutSec: number
  readonly startedAt: number
  readonly queuedCount: number
  readonly neededCount: number
}
export type MatchmakingProposalState = {
  readonly proposalId: string
  readonly teamSize: 1 | 2 | 3 | 4
  readonly mapTitle: string
  readonly expiresAt: number
  readonly acceptedCount: number
  readonly totalHumans: number
  readonly acceptedByMe: boolean
  readonly cpuFillCount: number
}
export type MatchmakingStateSnapshot = {
  readonly counts: MatchmakingQueueCounts
  readonly ticket: MatchmakingTicketState | null
  readonly proposal: MatchmakingProposalState | null
}
export type RoomStateSnapshot = {
  readonly rules?: MatchRules
  readonly code: string
  readonly name: string
  readonly hostPlayerId: string
  readonly teamSize: 1 | 2 | 3 | 4
  readonly scenario: Scenario
  /** Legacy room field. Each participant's choice lives on their seat. */
  readonly rosterMode: RosterMode
  readonly map: RoomMapRef
  readonly status: 'lobby' | 'playing'
  readonly syncMode?: SyncMode
  readonly transport?: MultiplayerTransportMode
  readonly hasPassword?: boolean
  readonly isPrivate?: boolean
  readonly countdownEndsAt?: number | null
  readonly seats: readonly RoomSeatView[]
  readonly chat: readonly RoomChatEntry[]
}
export type MultiplayerMatchStart = {
  readonly roomCode: string
  readonly mapId: MapId
  readonly mapTitle: string
  readonly catalogId?: string
  readonly chunkFile?: string
  readonly blobKey?: string
  readonly hasCustomLayout?: boolean
  readonly scenario: Scenario
  /** The receiving player's roster. Other players are described by seats. */
  readonly rosterMode: RosterMode
  readonly viewerTeam: number
  readonly viewerSide: PlayerSide
  readonly playerRace: Sc2Race
  readonly seats: readonly MatchSeatSpec[]
  readonly syncMode?: SyncMode
  readonly transport?: MultiplayerTransportMode
  readonly matchSeed?: number
  readonly turnStepTicks?: number
  readonly inputDelayTurns?: number
}
export type MultiplayerStateSnapshot = {
  readonly status: MultiplayerConnStatus
  readonly transport: MultiplayerTransportMode
  readonly activeSyncMode: SyncMode
  readonly syncSwitching?: boolean
  readonly desyncTick?: number | null
  readonly p2p?: P2pHandshakeState | null
  readonly serverUrl: string
  readonly playerId: string
  readonly playerName: string
  readonly rttMs: number
  readonly rooms: readonly RoomSummary[]
  readonly room: RoomStateSnapshot | null
  readonly matchmaking: MatchmakingStateSnapshot
  readonly error: string
  readonly errorCode?: string
  readonly inMatch: boolean
}
export type StyleHandle = {disabled: boolean}
export type RawVoiceClip = string | Uint8Array
export interface ChunkLoaderPort {
  loadBinary(packId: string): Promise<Uint8Array>
  loadLowPriorityBinary?(packId: string): Promise<Uint8Array>
  loadVoiceSet(packId: string): Promise<Partial<Record<string, readonly RawVoiceClip[]>>>
  loadModule?<T = unknown>(packId: string): Promise<T>
  loadStyle?(styleId: string): Promise<StyleHandle>
  decodeTextures?(record: Record<string, unknown>): Promise<Record<string, TexImageSource>>
  isLocalOrCached?(packId: string): boolean
}
export interface Feedback {
  play(name: string, pan?: number): void
  mute(muted: boolean): void
  advisor?(race: Sc2Race, lang: VoiceLang, key: string): void
}
/** Unit speech observes player intent and visible simulation results separately. */
export interface UnitVoicePort {
  input(action: 'select' | Command['action'], units: readonly Entity[], targetId?: number): void
  accept(frame: Frame, audible: boolean): void
  silence(): void
  setLanguage?(lang: VoiceLang): void
}
export interface CameraPort {
  look(at: Pos): void
  bounds(): Rect
}
export type MenuDefenseSessionHandlers = {
  frame(frame: Frame): void
  error?(message: string): void
}
export interface MenuDefenseSessionPort {
  setPaused(paused: boolean): void
  unlockKinds?(kinds: readonly string[]): void
  dispose(): void
}
/** Full-screen battle (preload), first crane frame, or direct hall entry. */
export type TavernMusicPhase = 'intro' | 'lifting' | 'hall'
/** The bar controls the local out-of-match player. No room messages. */
export interface TavernJukebox {
  readonly records: ReadonlyArray<{id: string, title: string, origin: string, sleeve: string}>
  readonly recordId: string
  /** Committed disc, retained during pause and while another one decodes. */
  readonly loadedRecordId?: string
  readonly recordPlaying: boolean
  readonly recordMuted: boolean
  /** Effective deck level, 0–100. Unmuting restores the last positive level. */
  readonly recordVolume: number
  readonly recordPaused: boolean
  readonly recordPending: boolean
  readonly recordChanging: boolean
  readonly recordError: string
  selectRecord(id: string): void
  setRecordMuted(muted: boolean): void
  setRecordVolume(percent: number): void
  pauseRecord(): void
}
export type MenuBattleCueKind =
  | 'rifle'
  | 'flame_launch'
  | 'flame_impact'
  | 'zerg_claw'
  | 'zerg_shriek'
  | 'zerg_swarm'
  | 'zerg_death'
  | 'baneling_vocal'
  | 'death_fire'
  | 'death_gore'
  | 'baneling_burst'
  | 'voice_marine_death'
  | 'voice_firebat_death'
  | 'voice_medic_death'
  | 'voice_marine_hurt'
  | 'voice_firebat_hurt'
  | 'voice_medic_hurt'
  | 'voice_marine_comm'
  | 'voice_firebat_comm'
  | 'voice_medic_comm'
export interface MenuBattleAudioFrame {
  readonly weather: 'clear' | 'rain' | 'snow' | 'wind' | 'sand'
  readonly closeup: boolean
  readonly flash: number
  readonly activeFlames: number
  readonly activeVents: number
}
export type Request =
  | {type: 'reset', scenario: Scenario, manual: boolean, map?: MapId, rosterMode?: RosterMode, playerRace?: Sc2Race, aiRace?: Sc2Race, aiProfile?: AiProfile, seats?: readonly MatchSeatSpec[]}
  | {type: 'command', command: Command}
  | {type: 'debug-death', ids: number[], cause: DamageKind, deathType?: DeathType}
  | {type: 'debug-marine', team: 0 | 1, at: Pos, kind?: Kind, count?: number}
  | {type: 'debug-ai', action: AiDebugAction}
  | {type: 'debug-cheat', code: string}
  | {type: 'surrender'}
  | {type: 'skip-cinematic'}
  | {type: 'call-merc', mercId: string}
  | {type: 'save-checkpoint', label?: string}
  | {type: 'load-checkpoint'}
  | {type: 'rate', speed: number}
  | {type: 'step', ticks: number, request: number}
export type Reply = {frame: Frame, request?: number, creepUnchanged?: boolean}
export interface InputPort {
  readonly frame: Frame
  readonly scenario: Scenario
  readonly rosterMode: RosterMode
  readonly playerRace?: Sc2Race
  readonly hotkeyPreset?: HotkeyPreset
  readonly mode: string
  readonly modal: Modal
  readonly playing?: boolean
  readonly ready: boolean
  readonly chosen: Entity[]
  use(id: string, append?: boolean): void
  debugCheat?(code: string): void
  sendChat?(text: string, scope: ChatChannelScope, targetTeam?: number): void
  sendTacticalPing?(pos: Pos, kind?: TacticalPingKind, hit?: Entity): void
  toggleMuteTeam?(team: number): void
  choose(items: Entity[], append: boolean): void
  group(key: string, save: GroupAction, double: boolean): void
  cycleSubgroup?(reverse?: boolean): boolean | void
  box(items: Entity[], append: boolean, workers: boolean): void
  target(p: Pos, right: boolean, append: boolean, hit?: Entity): void
  view(cursor: Pos | null): HudView
  pause(): void
  selectMap(map: MapId): void
  launch?(
    scenario: Scenario,
    map: MapId,
    mapName?: string,
    rosterMode?: RosterMode,
    playerRace?: Sc2Race,
    aiRace?: Sc2Race,
    aiProfile?: AiProfile,
    seats?: readonly MatchSeatSpec[],
  ): void
  leave?(): void
}
