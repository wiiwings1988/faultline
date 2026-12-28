import type {
  AiDebugAction, AiProfile, CampaignDifficulty, CampaignMapPayload, Command, CreepSnapshot, DamageKind, DeathType, Frame, Kind, Scenario, MapId, MatchSeatSpec, RosterMode, Pos, Sc2Race,
} from '../domain/shared.ts'
import type {ProductionPlanValue} from '../domain/production-plan.ts'
import type {Request, Reply, MatchPort} from '../application/contracts.ts'
import type {LocalData} from '../domain/field-layout.ts'

export type CampaignInitPayload = {
  missionId: string
  difficulty: CampaignDifficulty
  mapData: CampaignMapPayload
}

export type MatchRequest = (Request & {layout?: LocalData, campaign?: CampaignInitPayload}) | {type: 'plan', value: ProductionPlanValue}

export class WorkerMatch implements MatchPort {
  private worker?: Worker
  private layout?: LocalData
  private campaignInit?: CampaignInitPayload
  private candidate?: {
    worker: Worker, cancel: () => void, initial?: Frame,
    layout?: LocalData, campaign?: CampaignInitPayload, scenario: Scenario, rosterMode: RosterMode,
    playerRace?: Sc2Race, aiRace?: Sc2Race, aiProfile?: AiProfile, seats?: readonly MatchSeatSpec[],
  }
  private sequence = 0
  private pending = new Map<number, () => void>()
  private lastCreep?: CreepSnapshot
  private queuedFrame?: Frame
  private flushRaf = 0
  private flushTimer = 0
  private renderDriven = false
  private readonly source = URL.createObjectURL(new Blob([WORKER_CODE], {type: 'text/javascript'}))
  constructor(
    private manual: boolean,
    private accept: (frame: Frame, now?: number) => void,
    private error: (message: string) => void,
  ) {}
  setRenderDriven(enabled: boolean): void {
    this.renderDriven = enabled
  }
  flush(now?: number): boolean {
    if (!this.queuedFrame) return false
    this.cancelFlush()
    const frame = this.queuedFrame
    this.queuedFrame = undefined
    this.accept(frame, now)
    return true
  }
  private send(r: MatchRequest) { this.worker?.postMessage(r) }

  private cancelFlush() {
    if (this.flushRaf) {
      cancelAnimationFrame(this.flushRaf)
      this.flushRaf = 0
    }
    if (this.flushTimer) {
      clearTimeout(this.flushTimer)
      this.flushTimer = 0
    }
  }

  private flushQueued = () => {
    this.cancelFlush()
    const frame = this.queuedFrame
    if (!frame) return
    this.queuedFrame = undefined
    this.accept(frame)
  }

  private enqueueFrame(frame: Frame) {
    const prev = this.queuedFrame
    if (prev) {
      if (prev.fx.length) frame.fx = frame.fx.length ? prev.fx.concat(frame.fx) : prev.fx
      frame.note ??= prev.note
    }
    this.queuedFrame = frame
    // Opening frames flush immediately so match preload/first-frame waiters never stall.
    if (frame.tick === 0) {
      this.flushQueued()
      return
    }
    if (this.renderDriven) {
      // Main rAF loop drains queued frames at frame start before stage.draw(); keep a
      // low-frequency fallback timer only for hidden tabs where rAF is suspended.
      if (!this.flushTimer) {
        this.flushTimer = window.setTimeout(this.flushQueued, 100)
      }
      return
    }
    if (!this.flushRaf && !this.flushTimer) {
      if (typeof requestAnimationFrame === 'function' && (typeof document === 'undefined' || !document.hidden)) {
        this.flushRaf = requestAnimationFrame(this.flushQueued)
      }
      this.flushTimer = window.setTimeout(this.flushQueued, 64)
    }
  }

  prepareLocal(
    layout: LocalData,
    scenario: Scenario,
    rosterMode: RosterMode = 'custom',
    playerRace: Sc2Race = 'terran',
    aiRace: Sc2Race = 'terran',
    aiProfile: AiProfile = 'full',
    seats?: readonly MatchSeatSpec[],
  ): Promise<void> {
    this.candidate?.cancel()
    this.layout = layout
    const worker = new Worker(this.source)
    return new Promise((resolve, reject) => {
      const cancel = (message = '已取消打开本地地图') => {
        worker.terminate()
        if (this.candidate?.worker === worker) this.candidate = undefined
        reject(new Error(message))
      }
      this.candidate = {worker, cancel, layout, scenario, rosterMode, playerRace, aiRace, aiProfile, seats}
      worker.onerror = e => { e.preventDefault(); cancel(e.message || '地图无法开局') }
      worker.onmessage = ({data}: MessageEvent<Reply>) => {
        if (this.candidate?.worker !== worker) return
        this.candidate.initial = data.frame
        resolve()
      }
      this.sendOpening(worker, scenario, 'local', layout, rosterMode, playerRace, aiRace, aiProfile, seats)
    })
  }

  prepareCampaign(
    missionId: string,
    difficulty: CampaignDifficulty,
    mapData: CampaignMapPayload,
    playerRace: Sc2Race = 'terran',
  ): Promise<void> {
    this.candidate?.cancel()
    const worker = new Worker(this.source)
    const campaign: CampaignInitPayload = {missionId, difficulty, mapData}
    return new Promise((resolve, reject) => {
      const cancel = (message = '已取消载入战役关卡') => {
        worker.terminate()
        if (this.candidate?.worker === worker) this.candidate = undefined
        reject(new Error(message))
      }
      this.candidate = {
        worker, cancel, campaign, scenario: 'sc2', rosterMode: 'sc2',
        playerRace, aiRace: 'terran', aiProfile: 'none',
      }
      worker.onerror = e => { e.preventDefault(); cancel(e.message || '战役关卡初始化失败') }
      worker.onmessage = ({data}: MessageEvent<Reply>) => {
        if (this.candidate?.worker !== worker) return
        this.candidate.initial = data.frame
        resolve()
      }
      worker.postMessage({
        type: 'reset',
        scenario: 'sc2',
        manual: this.manual,
        map: 'local',
        rosterMode: 'sc2',
        playerRace,
        aiRace: 'terran',
        aiProfile: 'none',
        campaign,
      } satisfies MatchRequest)
    })
  }

  clearCampaign(): void {
    this.campaignInit = undefined
  }

  private sendOpening(
    worker: Worker,
    scenario: Scenario,
    map?: MapId,
    layout?: LocalData,
    rosterMode?: RosterMode,
    playerRace?: Sc2Race,
    aiRace?: Sc2Race,
    aiProfile?: AiProfile,
    seats?: readonly MatchSeatSpec[],
  ) {
    worker.postMessage({
      type: 'reset',
      scenario,
      manual: this.manual,
      ...(map ? {map} : {}),
      ...(layout ? {layout} : {}),
      ...(rosterMode ? {rosterMode} : {}),
      ...(playerRace ? {playerRace} : {}),
      ...(aiRace ? {aiRace} : {}),
      ...(aiProfile ? {aiProfile} : {}),
      ...(seats?.length ? {seats} : {}),
    } satisfies MatchRequest)
  }

  reset(
    scenario: Scenario,
    map?: MapId,
    rosterMode?: RosterMode,
    playerRace?: Sc2Race,
    aiRace?: Sc2Race,
    aiProfile?: AiProfile,
    seats?: readonly MatchSeatSpec[],
  ) {
    const rm = rosterMode ?? 'custom'
    const pr = playerRace ?? 'terran'
    const ar = aiRace ?? 'terran'
    const ap = aiProfile ?? 'full'
    const seatSig = (list?: readonly MatchSeatSpec[]) => list ? JSON.stringify(list) : ''
    const isPreparedUgc = map === 'local' &&
      this.candidate?.initial &&
      this.candidate.layout?.crosscraft?.mode === 'ugc_scripted'
    const next = isPreparedUgc
      ? this.candidate
      : map === 'local' &&
        this.candidate?.scenario === scenario &&
        this.candidate.rosterMode === rm &&
        (this.candidate.playerRace ?? 'terran') === pr &&
        (this.candidate.aiRace ?? 'terran') === ar &&
        (this.candidate.aiProfile ?? 'full') === ap &&
        seatSig(this.candidate.seats) === seatSig(seats) &&
        this.candidate.initial
        ? this.candidate
        : undefined
    if (!next) this.candidate?.cancel()
    if (next) {
      this.layout = next.layout
      this.campaignInit = next.campaign
    } else if (map !== 'local') {
      this.campaignInit = undefined
    }
    this.candidate = undefined
    this.cancelFlush()
    this.queuedFrame = undefined
    this.lastCreep = undefined
    this.worker?.terminate()
    for (const resolve of this.pending.values()) resolve()
    this.pending.clear()
    const current = this.worker = next?.worker ?? new Worker(this.source)
    current.onmessage = ({data}: MessageEvent<Reply>) => {
      if (current !== this.worker) return
      if (data.creepUnchanged) data.frame.creep = this.lastCreep
      else this.lastCreep = data.frame.creep
      if (this.manual || data.request !== undefined) {
        this.flushQueued()
        this.accept(data.frame)
        if (data.request !== undefined) {
          this.pending.get(data.request)?.()
          this.pending.delete(data.request)
        }
      } else {
        this.enqueueFrame(data.frame)
      }
    }
    current.onerror = e => this.error(e.message)
    if (next?.initial) {
      this.lastCreep = next.initial.creep
      this.accept(next.initial)
    } else if (map === 'local' && this.campaignInit) {
      current.postMessage({
        type: 'reset',
        scenario: 'sc2',
        manual: this.manual,
        map: 'local',
        rosterMode: 'sc2',
        playerRace: pr,
        aiRace: 'terran',
        aiProfile: 'none',
        campaign: this.campaignInit,
      } satisfies MatchRequest)
    } else this.sendOpening(current, scenario, map, map === 'local' ? this.layout : undefined, rosterMode, playerRace, aiRace, aiProfile, seats)
  }
  rate(speed: number) { this.send({type: 'rate', speed}) }
  command(command: Command) { this.send({type: 'command', command}) }
  debugDeath(ids: number[], cause: DamageKind, deathType?: DeathType) {
    this.send({type: 'debug-death', ids, cause, ...(deathType ? {deathType} : {})})
  }
  debugMarine(team: 0 | 1, at: Pos, kind?: Kind, count?: number) {
    this.send({
      type: 'debug-marine',
      team,
      at,
      ...(kind === undefined ? {} : {kind}),
      ...(count === undefined || count === 1 ? {} : {count}),
    })
  }
  debugAi(action: AiDebugAction) {
    this.send({type: 'debug-ai', action})
  }
  debugCheat(code: string) {
    this.send({type: 'debug-cheat', code})
  }
  surrender() { this.send({type: 'surrender'}) }
  skipCinematic() { this.send({type: 'skip-cinematic'}) }
  callMercenary(mercId: string) { this.send({type: 'call-merc', mercId}) }
  saveCheckpoint(label?: string) { this.send({type: 'save-checkpoint', ...(label ? {label} : {})}) }
  loadCheckpoint() { this.send({type: 'load-checkpoint'}) }
  plan(value: ProductionPlanValue) { this.send({type: 'plan', value}) }
  step(ticks: number) {
    return new Promise<void>(resolve => {
      const request = ++this.sequence
      this.pending.set(request, resolve)
      this.send({type: 'step', ticks, request})
    })
  }
  dispose() { this.cancelFlush(); this.queuedFrame = undefined; this.lastCreep = undefined; this.candidate?.cancel(); this.worker?.terminate(); URL.revokeObjectURL(this.source) }
}
