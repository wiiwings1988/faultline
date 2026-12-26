import type {
  AiDebugAction,
  AiProfile,
  CampaignDifficulty,
  CampaignMapPayload,
  Command,
  DamageKind,
  DeathType,
  Kind,
  MapId,
  MatchSeatSpec,
  Pos,
  RosterMode,
  Sc2Race,
  Scenario,
} from '../domain/shared.ts'
import type {LocalData} from '../domain/field-layout.ts'
import type {ProductionPlanValue} from '../domain/production-plan.ts'
import type {MatchPort, SyncMode} from '../application/contracts.ts'
import type {WorkerMatch} from './match.ts'
import type {RemoteMatch} from './remote-match.ts'
import type {LockstepMatch} from './lockstep-match.ts'

type RouterMode = 'local' | 'remote' | 'lockstep'

/** Seamless transport switch between local Worker, authoritative State Sync, and Lockstep Frame Sync. */
export class MatchRouter implements MatchPort {
  private active: RouterMode = 'local'

  constructor(
    readonly local: WorkerMatch,
    readonly remote: RemoteMatch,
    readonly lockstep: LockstepMatch,
  ) {}

  get isRemote(): boolean {
    return this.active !== 'local'
  }

  get syncMode(): SyncMode | undefined {
    if (this.active === 'remote') return 'state'
    if (this.active === 'lockstep') return 'lockstep'
    return undefined
  }

  useLocal(): void {
    if (this.active === 'remote') this.remote.detach()
    else if (this.active === 'lockstep') this.lockstep.detach()
    this.active = 'local'
  }

  useRemote(): void {
    if (this.active === 'local') this.local.rate(0)
    else if (this.active === 'lockstep') this.lockstep.detach()
    this.active = 'remote'
    this.remote.attach()
  }

  useLockstep(): void {
    if (this.active === 'local') this.local.rate(0)
    else if (this.active === 'remote') this.remote.detach()
    this.active = 'lockstep'
    this.lockstep.attach()
  }

  setRenderDriven(enabled: boolean): void {
    this.local.setRenderDriven(enabled)
    this.remote.setRenderDriven(enabled)
    this.lockstep.setRenderDriven(enabled)
  }

  flush(now?: number): boolean {
    if (this.active === 'remote') return this.remote.flush(now)
    if (this.active === 'lockstep') return this.lockstep.flush(now)
    return this.local.flush(now)
  }

  prepareLocal(
    layout: LocalData,
    scenario: Scenario,
    rosterMode?: RosterMode,
    playerRace?: Sc2Race,
    aiRace?: Sc2Race,
    aiProfile?: AiProfile,
    seats?: readonly MatchSeatSpec[],
  ): Promise<void> {
    this.useLocal()
    return this.local.prepareLocal(layout, scenario, rosterMode, playerRace, aiRace, aiProfile, seats)
  }

  prepareCampaign(
    missionId: string,
    difficulty: CampaignDifficulty,
    mapData: CampaignMapPayload,
    playerRace?: Sc2Race,
  ): Promise<void> {
    this.useLocal()
    return this.local.prepareCampaign(missionId, difficulty, mapData, playerRace)
  }

  clearCampaign(): void {
    this.local.clearCampaign()
  }

  reset(
    scenario: Scenario,
    map?: MapId,
    rosterMode?: RosterMode,
    playerRace?: Sc2Race,
    aiRace?: Sc2Race,
    aiProfile?: AiProfile,
    seats?: readonly MatchSeatSpec[],
  ): void {
    if (this.active === 'remote') {
      this.remote.reset(scenario, map, rosterMode, playerRace, aiRace, aiProfile, seats)
    } else if (this.active === 'lockstep') {
      this.lockstep.reset(scenario, map, rosterMode, playerRace, aiRace, aiProfile, seats)
    } else {
      this.local.reset(scenario, map, rosterMode, playerRace, aiRace, aiProfile, seats)
    }
  }

  rate(speed: number): void {
    if (this.active === 'remote') this.remote.rate(speed)
    else if (this.active === 'lockstep') this.lockstep.rate(speed)
    else this.local.rate(speed)
  }

  command(command: Command): void {
    if (this.active === 'remote') this.remote.command(command)
    else if (this.active === 'lockstep') this.lockstep.command(command)
    else this.local.command(command)
  }

  plan(value: ProductionPlanValue): void {
    if (this.active === 'remote') this.remote.plan(value)
    else if (this.active === 'lockstep') this.lockstep.plan(value)
    else this.local.plan(value)
  }

  surrender(): void {
    if (this.active === 'remote') this.remote.surrender()
    else if (this.active === 'lockstep') this.lockstep.surrender()
    else this.local.surrender()
  }

  skipCinematic(): void {
    if (this.active === 'local') this.local.skipCinematic()
  }

  callMercenary(mercId: string): void {
    if (this.active === 'local') (this.local as unknown as {callMercenary?: (id: string) => void}).callMercenary?.(mercId)
  }

  saveCheckpoint(label?: string): void {
    if (this.active === 'local') (this.local as unknown as {saveCheckpoint?: (l?: string) => void}).saveCheckpoint?.(label)
  }

  loadCheckpoint(): void {
    if (this.active === 'local') (this.local as unknown as {loadCheckpoint?: () => void}).loadCheckpoint?.()
  }

  debugDeath(ids: number[], cause: DamageKind, deathType?: DeathType): void {
    if (this.active === 'local') this.local.debugDeath(ids, cause, deathType)
  }

  debugMarine(team: 0 | 1, at: Pos, kind?: Kind, count?: number): void {
    if (this.active === 'local') this.local.debugMarine(team, at, kind, count)
  }

  debugAi(action: AiDebugAction): void {
    if (this.active === 'local') this.local.debugAi(action)
  }

  debugCheat(code: string): void {
    if (this.active === 'local') this.local.debugCheat(code)
  }

  step(ticks: number): Promise<void> {
    return this.local.step(ticks)
  }

  dispose(): void {
    this.remote.dispose()
    this.lockstep.dispose()
    this.local.dispose()
  }
}
