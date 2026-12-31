import type {
  ChunkLoaderPort,
  UiAudioSettings,
  MenuBattleAudioFrame,
  MenuBattleCueKind,
  MenuDefenseSessionHandlers,
  MenuDefenseSessionPort,
  MultiplayerStateSnapshot,
  RawVoiceClip,
  RoomMapRef,
  RoomSeatRole,
  RoomSetupSeat,
  SyncMode,
  TavernJukebox,
  TavernMusicPhase,
  TavernService,
} from '../../application/contracts.ts'
import type {
  AiProfile, CampaignDifficulty, HotkeyPreset, MapId, MatchSeatSpec, MatchRules, RosterMode, Scenario, SkinMode, TerrainRegion, VoiceLang,
} from '../../domain/shared.ts'
import type {ConsoleView} from '../console.ts'

export type UIPageId = 'main-menu' | 'campaign' | 'versus' | 'multiplayer' | 'battle'
export type RaceId = import('../../domain/shared.ts').Sc2Race
export type MainMenuWeather = 'clear' | 'rain' | 'snow' | 'wind' | 'sand'
export type UISoundCue =
  | 'click' | 'error' | 'hover' | 'nav' | 'play' | 'popup' | 'close' | 'tab'
  | 'confirm' | 'ready' | 'chat' | 'faction' | 'door' | 'preview'
export type AssetLoadPolicy = 'full' | 'stream'
export type SettingsTabId = 'graphics' | 'controls' | 'audio' | 'storage'

export type AssetCacheStatus = {
  readonly cachedBytes: number
  readonly totalBytes: number
  readonly persistent: boolean
  readonly fullCaching: boolean
  readonly fullCachePct: number
  readonly backgroundActive?: boolean
  readonly speedBps?: number
}

export type LocalMapSummary = {
  name: string
  summary: string
  region: TerrainRegion
  catalogId?: string
  sizeLabel?: string
  starts?: number
  minerals?: number
  vents?: number
  era?: string
  categoryLabel?: string
}

export type UISharedState = {
  selectedMap: MapId
  scenario: Scenario
  rosterMode: RosterMode
  playerRace: RaceId
  aiRace: RaceId | 'random'
  skinMode: SkinMode
  voiceLang: VoiceLang
  hotkeyPreset: HotkeyPreset
  assetLoadMode: AssetLoadPolicy
  localMap?: LocalMapSummary
  campaignRace: RaceId
  guideOpen: boolean
  settingsOpen: boolean
  settingsTab: SettingsTabId
  busy: boolean
  lobbyNotice: string
  lobbyError: boolean
  mainMenuWeather: MainMenuWeather
  mainMenuCloseup: boolean
  bgmLocked?: boolean
  /** Origin and requested opening method in the shared tavern. */
  tavernLaunch?: 'solo' | 'room' | 'match'
}

export type UILaunchConfig = {
  map: MapId
  scenario: Scenario
  rosterMode: RosterMode
  playerRace?: RaceId
  aiRace?: RaceId
  aiProfile?: Exclude<AiProfile, 'none'>
  skinMode: SkinMode
  voiceLang: VoiceLang
  hotkeyPreset?: HotkeyPreset
  mapName?: string
  seats?: readonly MatchSeatSpec[]
}

export type UIMultiplayerService = {
  serverNow?():number
  readonly tavern?: TavernService
  getState(): MultiplayerStateSnapshot
  subscribe(listener: (state: MultiplayerStateSnapshot) => void): () => void
  connect(serverUrl?: string): void
  disconnect(): void
  setServerUrl(serverUrl: string): void
  setPlayerName(name: string): void
  refreshRooms(): void
  createRoom(opts?: {
    mapBased?: boolean
    setupSeats?: readonly RoomSetupSeat[]
    name?: string
    teamSize?: 1 | 2 | 3 | 4
    map?: RoomMapRef
    syncLocalLayout?: boolean
    scenario?: Scenario
    rules?: MatchRules
    rosterMode?: RosterMode
    race?: RaceId
    password?: string
    isPrivate?: boolean
    fillCpu?: boolean
    syncMode?: SyncMode
  }): void
  joinRoom(code: string, race?: RaceId, rosterMode?: RosterMode, password?: string, invitation?: string, team?: number): void
  leaveRoom(): void
  updateRoom(patch: {
    name?: string
    teamSize?: 1 | 2 | 3 | 4
    map?: RoomMapRef
    syncLocalLayout?: boolean
    scenario?: Scenario
    rules?: MatchRules
    rosterMode?: RosterMode
    password?: string | null
    isPrivate?: boolean
    syncMode?: SyncMode
  }): void
  updateSeat(patch: {
    team: number
    role?: RoomSeatRole
    fixedCpu?: boolean
    race?: RaceId | 'random'
    rosterMode?: RosterMode
    aiProfile?: Exclude<AiProfile, 'none'>
    ready?: boolean
    takeSeat?: boolean
    kick?: boolean
    transferHost?: boolean
  }): void
  sendChat(text: string): void
  startMatch(): void
  cancelCountdown(): void
  shuffleTeams(): void
  quickJoin(opts?: {teamSize?: 1 | 2 | 3 | 4; race?: RaceId; rosterMode?: RosterMode}): void
  joinMatchmaking(opts: {
    rules?: MatchRules
    teamSize: 1 | 2 | 3 | 4
    race?: RaceId | 'random'
    rosterMode?: RosterMode
    fillCpuOnTimeout?: boolean
    timeoutSec?: number
  }): void
  leaveMatchmaking(): void
  acceptMatchmaking(proposalId: string): void
  declineMatchmaking(proposalId: string): void
  getPendingInviteRoom(): string | null
  clearPendingInviteRoom(): void
  applyRoomCustomLayout?(): Promise<LocalMapSummary | null>
  requestSyncSwitch(toMode: SyncMode): void
  createP2pRoom(opts?: {
    name?: string
    teamSize?: 1 | 2 | 3 | 4
    map?: RoomMapRef
    syncLocalLayout?: boolean
    scenario?: Scenario
    rules?: MatchRules
    rosterMode?: RosterMode
    race?: RaceId
    fillCpu?: boolean
  }): void
  createP2pInviteOffer(): Promise<string>
  acceptP2pGuestAnswer(answerCode: string): Promise<void>
  joinP2pOffer(offerCode: string): Promise<string>
  leaveP2p(): void
}

export type CampaignDlcStatusSummary = {
  readonly manifestReady: boolean
  readonly totalBytes: number
  readonly cachedBytes: number
  readonly missingBytes: number
  readonly allReady: boolean
  readonly missingCount: number
  readonly packCount: number
  readonly error?: string
}

export type CampaignDlcDownloadProgress = {
  readonly totalBytes: number
  readonly loadedBytes: number
  readonly speedBps: number
  readonly activeLabel: string
  readonly progressPct: number
}

export type UIServices = {
  readonly chunkLoader: ChunkLoaderPort
  readonly multiplayer?: UIMultiplayerService
  createMenuDefenseSession?(handlers: MenuDefenseSessionHandlers, attackFaction?: 'undead'): Promise<MenuDefenseSessionPort>
  launchMatch(config: UILaunchConfig): Promise<void>
  launchCampaignMission?(config: {missionId: string, difficulty: CampaignDifficulty}): Promise<void>
  inspectCampaignDlc?(packIds: readonly string[]): Promise<CampaignDlcStatusSummary>
  downloadCampaignDlc?(
    packIds: readonly string[],
    onProgress?: (progress: CampaignDlcDownloadProgress) => void,
  ): Promise<void>
  clearCampaignDlc?(): Promise<void>
  quickStart(): Promise<void>
  loadLocalMap(file: File): Promise<LocalMapSummary>
  previewCatalogMap?(chunkFile: string, blobKey: string): Promise<TerrainRegion>
  selectCatalogMap?(chunkFile: string, blobKey: string, meta: Omit<LocalMapSummary, 'region'>): Promise<LocalMapSummary>
  downloadMapChunks?(
    chunkFiles: readonly string[],
    onProgress?: (pct: number, loadedBytes: number, totalBytes: number) => void,
  ): Promise<void>
  areMapChunksCached?(chunkFiles: readonly string[]): Promise<boolean>
  setSkinMode(mode: SkinMode): void
  setVoiceLang(lang: VoiceLang): void
  setHotkeyPreset(preset: HotkeyPreset): void
  setAssetLoadMode?(mode: AssetLoadPolicy): void
  getCacheStatus?(): AssetCacheStatus
  requestFullClientCache?(): void
  toggleMute(): void
  isMuted(): boolean
  readonly tavernVoice?: {
    play(clip: RawVoiceClip): boolean
    stop(): void
  }
  readonly uiAudio: UiAudioSettings
  playSound(cue: UISoundCue, race?: RaceId): void
  renderBattleHud(view: ConsoleView, frameSeconds: number): void
  setBattleHudVisible(visible: boolean): void
  drawLobbyHangar?(args: {
    playerRace: RaceId
    skinMode: SkinMode
    scenario: Scenario
    yaw: number
    pointerX: number
    pointerY: number
    now: number
    /** Hero viewport as fractions of the shared canvas. Omit to view the original pair. */
    room?: {
      x: number, y: number, width: number, height: number
      cinema: boolean, launch: boolean
      signal: AbortSignal
      onReady(error?: unknown): void
    }
  }): void
  onPageChange?(pageId: UIPageId, isOutOfGame: boolean): void
  onOutOfGameStateChange?(state: Readonly<UISharedState>): void
  readonly jukebox?: TavernJukebox
  syncMenuMusic?(weather: MainMenuWeather, outOfGame: boolean, onMainMenu: boolean, tavern?: TavernMusicPhase): void
  syncMenuBattleAudio?(frame: MenuBattleAudioFrame | null): void
  /** Live lift fraction and duration in seconds. Null ends or cancels the lift. */
  syncTavernRift?(progress: number | null, duration: number): void
  emitMenuBattleCue?(kind: MenuBattleCueKind, pan: number): void
}

export interface UIPageContext {
  readonly pageId: UIPageId
  readonly state: Readonly<UISharedState>
  readonly services: UIServices
  navigate(target: UIPageId): Promise<void>
  patchState(patch: Partial<UISharedState>): void
  toggleGuide(force?: boolean): void
  toggleSettings(force?: boolean): void
}

/** A visual handoff can outlive the outgoing page, but never its navigation. */
export interface UIPageTransition {
  readonly covered: Promise<void>
  reveal(next: UIPage): Promise<void>
  dispose(): void
}

export interface UIPage {
  readonly id: UIPageId
  /** The page owns the current cue. Skip automatic page and weather changes. */
  readonly deferMenuMusic?: boolean
  beginTransition?(target: UIPageId, host: HTMLElement): UIPageTransition | undefined
  mount(container: HTMLElement, ctx: UIPageContext): void | Promise<void>
  whenReady?(): Promise<void>
  whenSceneReady?(): Promise<void>
  onStateChange?(ctx: UIPageContext): void
  tick?(now: number, dt: number, hudView?: ConsoleView): void
  resize?(): void
  unmount(): void
  dispose(): void
}

export type UIPageModule = {
  createPage?: () => UIPage
  default?: {createPage?: () => UIPage} | (() => UIPage)
}

export type UIPageDescriptor = {
  readonly id: UIPageId
  readonly title: string
  readonly outOfGame: boolean
  readonly modulePath: string
  readonly styles: readonly string[]
  readonly keepAlive?: boolean
}
