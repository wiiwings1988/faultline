import type {ChunkLoaderPort} from '../../application/contracts.ts'
import type {
  HotkeyPreset, MapId, RosterMode, Scenario, SkinMode, TerrainRegion, VoiceLang,
} from '../../domain/shared.ts'
import type {ConsoleView} from '../console.ts'

export type UIPageId = 'main-menu' | 'campaign' | 'versus' | 'battle'
export type RaceId = 'terran' | 'zerg' | 'protoss'
export type MainMenuWeather = 'clear' | 'rain' | 'snow' | 'wind' | 'sand'
export type UISoundCue = 'click' | 'error' | 'hover' | 'nav' | 'play' | 'popup'
export type AssetLoadPolicy = 'full' | 'stream'

export type AssetCacheStatus = {
  readonly cachedBytes: number
  readonly totalBytes: number
  readonly persistent: boolean
  readonly fullCaching: boolean
  readonly fullCachePct: number
}

export type LocalMapSummary = {
  name: string
  summary: string
  region: TerrainRegion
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
  busy: boolean
  lobbyNotice: string
  lobbyError: boolean
  mainMenuWeather: MainMenuWeather
  mainMenuCloseup: boolean
  bgmLocked?: boolean
}

export type UILaunchConfig = {
  map: MapId
  scenario: Scenario
  rosterMode: RosterMode
  playerRace?: RaceId
  aiRace?: RaceId
  skinMode: SkinMode
  voiceLang: VoiceLang
  hotkeyPreset?: HotkeyPreset
  mapName?: string
}

export type UIServices = {
  readonly chunkLoader: ChunkLoaderPort
  launchMatch(config: UILaunchConfig): Promise<void>
  quickStart(): Promise<void>
  loadLocalMap(file: File): Promise<LocalMapSummary>
  setSkinMode(mode: SkinMode): void
  setVoiceLang(lang: VoiceLang): void
  setHotkeyPreset(preset: HotkeyPreset): void
  setAssetLoadMode?(mode: AssetLoadPolicy): void
  getCacheStatus?(): AssetCacheStatus
  requestFullClientCache?(): void
  toggleMute(): void
  isMuted(): boolean
  playSound(cue: UISoundCue): void
  renderBattleHud(view: ConsoleView): void
  setBattleHudVisible(visible: boolean): void
  drawLobbyHangar?(args: {
    playerRace: RaceId
    skinMode: SkinMode
    scenario: Scenario
    yaw: number
    pointerX: number
    pointerY: number
    now: number
  }): void
  onPageChange?(pageId: UIPageId, isOutOfGame: boolean): void
  syncMenuMusic?(weather: MainMenuWeather, outOfGame: boolean, onMainMenu: boolean): void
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

export interface UIPage {
  readonly id: UIPageId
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
