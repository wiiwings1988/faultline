import type {
  AiDebugAction, AiProfile, Command, DamageKind, DeathType, Entity, Frame, HotkeyPreset, Kind, Pos, Scenario, MapId, RosterMode, SkinMode, VoiceLang, Sc2Race,
} from '../domain/shared.ts'
import type {AmbushView} from './ambush.ts'
import type {TutorialView} from './tutorial.ts'

export type Control = {
  id: string, key: string, label: string, tip: string, kind?: Kind, iconKey?: string,
  cooldownSeconds?: number, energyShortfall?: boolean,
  slot?: number, badge?: number, disabledReason?: string,
}
export type GroupAction = boolean | 'select' | 'save' | 'append' | 'steal'
export type Rect = Pos & {w: number, h: number}
export type Modal = '' | 'pause' | 'freeze' | 'help' | 'end'
export type HudView = {
  frame: Frame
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
}
export interface MatchPort {
  reset(scenario: Scenario, map?: MapId, rosterMode?: RosterMode, playerRace?: Sc2Race, aiRace?: Sc2Race, aiProfile?: AiProfile): void
  command(command: Command): void
  debugDeath(ids: number[], cause: DamageKind, deathType?: DeathType): void
  debugMarine?(team: 0 | 1, at: Pos, kind?: Kind, count?: number): void
  debugAi?(action: AiDebugAction): void
  debugCheat?(code: string): void
  surrender?(): void
  rate(speed: number): void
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
  | {type: 'reset', scenario: Scenario, manual: boolean, map?: MapId, rosterMode?: RosterMode, playerRace?: Sc2Race, aiRace?: Sc2Race, aiProfile?: AiProfile}
  | {type: 'command', command: Command}
  | {type: 'debug-death', ids: number[], cause: DamageKind, deathType?: DeathType}
  | {type: 'debug-marine', team: 0 | 1, at: Pos, kind?: Kind, count?: number}
  | {type: 'debug-ai', action: AiDebugAction}
  | {type: 'debug-cheat', code: string}
  | {type: 'surrender'}
  | {type: 'rate', speed: number}
  | {type: 'step', ticks: number, request: number}
export type Reply = {frame: Frame, request?: number, creepUnchanged?: boolean}
export interface InputPort {
  readonly frame: Frame
  readonly scenario: Scenario
  readonly rosterMode: RosterMode
  readonly hotkeyPreset?: HotkeyPreset
  readonly mode: string
  readonly modal: Modal
  readonly playing?: boolean
  readonly ready: boolean
  readonly chosen: Entity[]
  use(id: string): void
  debugCheat?(code: string): void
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
  ): void
  leave?(): void
}
