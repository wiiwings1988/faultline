import type {
  Command, DamageKind, DeathType, Entity, Frame, Kind, Pos, Scenario, MapId, RosterMode, SkinMode, VoiceLang, Sc2Race,
} from '../domain/shared.ts'

export type Control = {id: string, key: string, label: string, tip: string, kind?: Kind, iconKey?: string}
export type Rect = Pos & {w: number, h: number}
export type Modal = '' | 'pause' | 'help' | 'end'
export type HudView = {
  frame: Frame
  selection: Entity[]
  groups: Map<string, number[]>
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
  scenario: Scenario
  rosterMode: RosterMode
  playerRace?: Sc2Race
  aiRace?: Sc2Race
  skinMode: SkinMode
  voiceLang: VoiceLang
  map?: MapId
  mapName?: string
  surrendered?: boolean
  peaks?: Partial<Record<Kind, number>>
}
export interface MatchPort {
  reset(scenario: Scenario, map?: MapId, rosterMode?: RosterMode, playerRace?: Sc2Race, aiRace?: Sc2Race): void
  command(command: Command): void
  debugDeath(ids: number[], cause: DamageKind, deathType?: DeathType): void
  debugMarine?(team: 0 | 1, at: Pos, kind?: 'firebat'): void
  surrender?(): void
  rate(speed: number): void
}
export type StyleHandle = {disabled: boolean}
export interface ChunkLoaderPort {
  loadBinary(packId: string): Promise<Uint8Array>
  loadVoiceSet(packId: string): Promise<Partial<Record<string, readonly string[]>>>
  loadModule?<T = unknown>(packId: string): Promise<T>
  loadStyle?(styleId: string): Promise<StyleHandle>
}
export interface Feedback {
  play(name: string, pan?: number): void
  mute(muted: boolean): void
}
/** Unit speech observes player intent and visible simulation results separately. */
export interface UnitVoicePort {
  input(action: 'select' | Command['action'], units: readonly Entity[]): void
  accept(frame: Frame, audible: boolean): void
  silence(): void
  setLanguage?(lang: VoiceLang): void
}
export interface CameraPort {
  look(at: Pos): void
  bounds(): Rect
}
export type Request =
  | {type: 'reset', scenario: Scenario, manual: boolean, map?: MapId, rosterMode?: RosterMode, playerRace?: Sc2Race, aiRace?: Sc2Race}
  | {type: 'command', command: Command}
  | {type: 'debug-death', ids: number[], cause: DamageKind, deathType?: DeathType}
  | {type: 'debug-marine', team: 0 | 1, at: Pos, kind?: 'firebat'}
  | {type: 'surrender'}
  | {type: 'rate', speed: number}
  | {type: 'step', ticks: number, request: number}
export type Reply = {frame: Frame, request?: number}
export interface InputPort {
  readonly frame: Frame
  readonly scenario: Scenario
  readonly rosterMode: RosterMode
  readonly mode: string
  readonly modal: Modal
  readonly ready: boolean
  readonly chosen: Entity[]
  use(id: string): void
  choose(items: Entity[], append: boolean): void
  group(key: string, save: boolean, double: boolean): void
  box(items: Entity[], append: boolean, workers: boolean): void
  target(p: Pos, right: boolean, append: boolean, hit?: Entity): void
  view(cursor: Pos | null): HudView
  pause(): void
  selectMap(map: MapId): void
  launch?(scenario: Scenario, map: MapId, mapName?: string, rosterMode?: RosterMode, playerRace?: Sc2Race, aiRace?: Sc2Race): void
  leave?(): void
}
