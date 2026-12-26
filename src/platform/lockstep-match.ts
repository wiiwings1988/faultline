import type {
  AiDebugAction,
  AiProfile,
  Command,
  CreepSnapshot,
  DamageKind,
  DeathType,
  Frame,
  Kind,
  MapId,
  MatchSeatSpec,
  PlayerSide,
  Pos,
  RosterMode,
  Sc2Race,
  Scenario,
} from '../domain/shared.ts'
import type {LocalData} from '../domain/field-layout.ts'
import type {ProductionPlanValue} from '../domain/production-plan.ts'
import type {MatchPort, MultiplayerMatchStart, SyncMode} from '../application/contracts.ts'
import {
  LOCKSTEP_DEFAULT_STEP_TICKS,
  type LockstepTurnBundle,
  type RecordedTickAction,
} from './net-protocol.ts'
import type {MultiplayerClient} from './multiplayer-client.ts'

export type LockstepRequest =
  | {
      readonly type: 'lockstep-init'
      readonly scenario: Scenario
      readonly map: MapId
      readonly seats: readonly MatchSeatSpec[]
      readonly viewerTeam: number
      readonly matchSeed: number
      readonly layout?: LocalData | null
      readonly request: number
    }
  | {
      readonly type: 'lockstep-replay'
      readonly scenario: Scenario
      readonly map: MapId
      readonly seats: readonly MatchSeatSpec[]
      readonly viewerTeam: number
      readonly matchSeed: number
      readonly layout?: LocalData | null
      readonly targetTick: number
      readonly actionLog: readonly RecordedTickAction[]
      readonly request: number
    }
  | {
      readonly type: 'lockstep-turn'
      readonly bundle: LockstepTurnBundle
    }

export type LockstepFrameItem = {
  readonly frame: Frame
  readonly creepUnchanged?: boolean
}

export type LockstepReply =
  | {
      readonly type: 'lockstep-ready'
      readonly request: number
      readonly tick: number
      readonly hash: number
      readonly frame: Frame
    }
  | {
      readonly type: 'lockstep-stepped'
      readonly turn: number
      readonly tick: number
      readonly frames: readonly LockstepFrameItem[]
      readonly hash?: number
      readonly hashTick?: number
      readonly matchOver?: {readonly tick: number; readonly winnerSide: PlayerSide | null; readonly hash: number}
    }
  | {
      readonly type: 'lockstep-error'
      readonly message: string
      readonly request?: number
    }

const TICK_MS = 50 // 20 Hz

export class LockstepMatch implements MatchPort {
  readonly isRemote = true
  readonly syncMode: SyncMode = 'lockstep'

  private worker: Worker | null = null
  private workerUrl: string | null = null
  private active = false
  private initialized = false
  private viewerTeam = 0
  private seq = 0
  private requestSeq = 0
  private stepTicks = LOCKSTEP_DEFAULT_STEP_TICKS
  private expectedTurn = 0
  private pendingTurns = new Map<number, LockstepTurnBundle>()
  private pendingRequests = new Map<number, {resolve: (res: {tick: number; hash: number; frame: Frame}) => void; reject: (err: Error) => void}>()

  private startConfig: MultiplayerMatchStart | null = null
  private customLayout: LocalData | null = null
  private lastCreep?: CreepSnapshot
  private frameQueue: Frame[] = []
  private queuedFrame?: Frame
  private paceTimer = 0
  private flushRaf = 0
  private flushTimer = 0
  private renderDriven = false
  private reportedMatchOver = false

  private unbindTurn?: () => void

  constructor(
    private readonly client: MultiplayerClient,
    private readonly accept: (frame: Frame, now?: number) => void,
    private readonly onError?: (message: string) => void,
  ) {}

  private ensureWorker(): Worker {
    if (this.worker) return this.worker
    if (typeof WORKER_CODE !== 'string' || !WORKER_CODE.length) {
      throw new Error('帧同步工作线程代码未就绪')
    }
    if (!this.workerUrl) {
      this.workerUrl = URL.createObjectURL(new Blob([WORKER_CODE], {type: 'text/javascript'}))
    }
    const w = new Worker(this.workerUrl)
    w.onmessage = ({data}: MessageEvent<LockstepReply>) => {
      if (this.worker !== w || !data || typeof data.type !== 'string') return
      this.handleWorkerReply(data)
    }
    w.onerror = e => {
      e.preventDefault()
      const msg = e.message || '帧同步工作线程异常'
      for (const p of this.pendingRequests.values()) p.reject(new Error(msg))
      this.pendingRequests.clear()
      this.onError?.(msg)
    }
    this.worker = w
    return w
  }

  private terminateWorker(): void {
    if (this.worker) {
      this.worker.terminate()
      this.worker = null
    }
    for (const p of this.pendingRequests.values()) p.reject(new Error('帧同步已停止'))
    this.pendingRequests.clear()
  }

  /** Stores match parameters for fresh Lockstep start; actual Worker init runs in reset(). */
  prepareMatch(start: MultiplayerMatchStart, customLayout?: LocalData | null): void {
    this.startConfig = start
    this.customLayout = customLayout ?? null
    this.viewerTeam = start.viewerTeam
    this.stepTicks = start.turnStepTicks ?? LOCKSTEP_DEFAULT_STEP_TICKS
    this.expectedTurn = 0
    this.pendingTurns.clear()
    this.seq = 0
    this.reportedMatchOver = false
    this.initialized = false
  }

  /**
   * Hot-switch entry (`state -> lockstep`): deterministically replays `actionLog`
   * from tick 0 to `targetTick` in the Worker, returns `{tick, hash, frame}` for
   * server hash verification, and attaches turn delivery starting at `targetTick`.
   */
  async catchUpFromStateSync(
    start: MultiplayerMatchStart,
    customLayout: LocalData | null | undefined,
    targetTick: number,
    actionLog: readonly RecordedTickAction[],
    turnStepTicks = LOCKSTEP_DEFAULT_STEP_TICKS,
    startTurn = 0,
  ): Promise<{tick: number; hash: number; frame: Frame}> {
    this.detach()
    this.startConfig = start
    this.customLayout = customLayout ?? null
    this.viewerTeam = start.viewerTeam
    this.stepTicks = turnStepTicks
    this.expectedTurn = startTurn
    this.pendingTurns.clear()
    this.frameQueue = []
    this.queuedFrame = undefined
    this.lastCreep = undefined
    this.reportedMatchOver = false
    this.active = true
    this.initialized = false
    this.bindTurnListener()

    const w = this.ensureWorker()
    const request = ++this.requestSeq
    const res = await new Promise<{tick: number; hash: number; frame: Frame}>((resolve, reject) => {
      this.pendingRequests.set(request, {resolve, reject})
      w.postMessage({
        type: 'lockstep-replay',
        scenario: start.scenario,
        map: start.mapId,
        seats: start.seats,
        viewerTeam: start.viewerTeam,
        matchSeed: start.matchSeed ?? 1,
        layout: this.customLayout,
        targetTick,
        actionLog,
        request,
      } satisfies LockstepRequest)
    })

    if (!this.active) return res
    this.initialized = true
    this.lastCreep = res.frame.creep
    this.accept(res.frame)
    this.drainPendingTurns()
    return res
  }

  attach(): void {
    this.active = true
    this.bindTurnListener()
  }

  detach(): void {
    this.active = false
    this.initialized = false
    this.cancelTimers()
    this.frameQueue = []
    this.queuedFrame = undefined
    this.lastCreep = undefined
    this.pendingTurns.clear()
    this.unbindTurn?.()
    this.unbindTurn = undefined
    this.terminateWorker()
  }

  private bindTurnListener(): void {
    this.unbindTurn?.()
    this.unbindTurn = this.client.onLockstepTurn(bundle => this.onTurnBundle(bundle))
  }

  setRenderDriven(enabled: boolean): void {
    this.renderDriven = enabled
  }

  flush(now?: number): boolean {
    if (!this.queuedFrame) {
      if (this.frameQueue.length > 0 && !this.paceTimer) {
        this.queuedFrame = this.frameQueue.shift()
        if (this.frameQueue.length > 0) this.schedulePace()
      }
    }
    if (!this.queuedFrame) return false
    this.cancelFlush()
    const frame = this.queuedFrame
    this.queuedFrame = undefined
    this.accept(frame, now)
    return true
  }

  private cancelFlush(): void {
    if (this.flushRaf) {
      cancelAnimationFrame(this.flushRaf)
      this.flushRaf = 0
    }
    if (this.flushTimer) {
      clearTimeout(this.flushTimer)
      this.flushTimer = 0
    }
  }

  private cancelTimers(): void {
    this.cancelFlush()
    if (this.paceTimer) {
      clearTimeout(this.paceTimer)
      this.paceTimer = 0
    }
  }

  private flushQueued = () => {
    this.cancelFlush()
    const frame = this.queuedFrame
    if (!frame) return
    this.queuedFrame = undefined
    this.accept(frame)
  }

  private enqueueDisplayFrame(frame: Frame): void {
    const prev = this.queuedFrame
    if (prev) {
      if (prev.fx.length) frame.fx = frame.fx.length ? prev.fx.concat(frame.fx) : prev.fx
      frame.note ??= prev.note
    }
    this.queuedFrame = frame
    if (frame.tick === 0) {
      this.flushQueued()
      return
    }
    if (this.renderDriven) {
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

  private schedulePace(): void {
    if (this.paceTimer || !this.active || this.frameQueue.length === 0) return
    // If backlog grows past 1 turn (burst recovery), drain faster; otherwise pace at 50ms (20 Hz).
    const delay = this.frameQueue.length > this.stepTicks ? 16 : TICK_MS
    this.paceTimer = window.setTimeout(() => {
      this.paceTimer = 0
      if (!this.active || this.frameQueue.length === 0) return
      const next = this.frameQueue.shift()!
      this.enqueueDisplayFrame(next)
      if (this.frameQueue.length > 0) this.schedulePace()
    }, delay)
  }

  private onTurnBundle(bundle: LockstepTurnBundle): void {
    if (!this.active) return
    if (bundle.turn < this.expectedTurn) return
    this.pendingTurns.set(bundle.turn, bundle)
    if (this.initialized) this.drainPendingTurns()
  }

  private drainPendingTurns(): void {
    if (!this.worker || !this.initialized) return
    while (this.pendingTurns.has(this.expectedTurn)) {
      const bundle = this.pendingTurns.get(this.expectedTurn)!
      this.pendingTurns.delete(this.expectedTurn)
      this.expectedTurn++
      this.worker.postMessage({type: 'lockstep-turn', bundle} satisfies LockstepRequest)
    }
  }

  private handleWorkerReply(data: LockstepReply): void {
    if (data.type === 'lockstep-error') {
      if (data.request !== undefined) {
        const pending = this.pendingRequests.get(data.request)
        if (pending) {
          this.pendingRequests.delete(data.request)
          pending.reject(new Error(data.message))
        }
      }
      this.onError?.(data.message)
      return
    }
    if (data.type === 'lockstep-ready') {
      const pending = this.pendingRequests.get(data.request)
      if (pending) {
        this.pendingRequests.delete(data.request)
        pending.resolve({tick: data.tick, hash: data.hash, frame: data.frame})
        return
      }
      if (!this.active) return
      this.initialized = true
      this.lastCreep = data.frame.creep
      this.accept(data.frame)
      this.client.sendMatchReady()
      this.drainPendingTurns()
      return
    }
    if (data.type === 'lockstep-stepped') {
      if (!this.active) return
      for (let i = 0; i < data.frames.length; i++) {
        const item = data.frames[i]
        const frame = item.frame
        if (item.creepUnchanged) frame.creep = this.lastCreep
        else this.lastCreep = frame.creep
        if (i === 0 && this.frameQueue.length === 0 && !this.paceTimer) {
          this.enqueueDisplayFrame(frame)
        } else {
          this.frameQueue.push(frame)
        }
      }
      const maxQueue = Math.max(1, this.stepTicks)
      if (this.frameQueue.length > maxQueue) {
        const dropCount = this.frameQueue.length - maxQueue
        const excess = this.frameQueue.splice(0, dropCount)
        if (dropCount <= 4) {
          for (const f of excess) this.enqueueDisplayFrame(f)
        } else {
          this.queuedFrame = undefined
          this.enqueueDisplayFrame(excess[excess.length - 1])
        }
      }
      if (this.frameQueue.length > 0 && !this.paceTimer) {
        this.schedulePace()
      }
      if (data.hash !== undefined && data.hashTick !== undefined) {
        this.client.sendLockstepChecksum(data.hashTick, data.hash)
      }
      if (data.matchOver && !this.reportedMatchOver) {
        this.reportedMatchOver = true
        this.client.sendLockstepMatchOver(data.matchOver.tick, data.matchOver.winnerSide, data.matchOver.hash)
      }
    }
  }

  reset(
    _scenario: Scenario,
    _map?: MapId,
    _rosterMode?: RosterMode,
    _playerRace?: Sc2Race,
    _aiRace?: Sc2Race,
    _aiProfile?: AiProfile,
    _seats?: readonly MatchSeatSpec[],
  ): void {
    const start = this.startConfig
    if (!start) {
      this.onError?.('帧同步初始化缺少对局配置')
      return
    }
    this.cancelTimers()
    this.frameQueue = []
    this.queuedFrame = undefined
    this.lastCreep = undefined
    this.expectedTurn = 0
    this.pendingTurns.clear()
    this.seq = 0
    this.reportedMatchOver = false
    this.initialized = false
    this.active = true
    this.bindTurnListener()

    this.terminateWorker()
    const w = this.ensureWorker()
    const request = ++this.requestSeq
    w.postMessage({
      type: 'lockstep-init',
      scenario: start.scenario,
      map: start.mapId,
      seats: start.seats,
      viewerTeam: start.viewerTeam,
      matchSeed: start.matchSeed ?? 1,
      layout: this.customLayout,
      request,
    } satisfies LockstepRequest)
  }

  command(command: Command): void {
    if (!this.active) return
    this.client.sendLockstepInput({
      kind: 'cmd',
      team: this.viewerTeam,
      seq: ++this.seq,
      command,
    })
  }

  plan(value: ProductionPlanValue): void {
    if (!this.active) return
    this.client.sendLockstepInput({
      kind: 'plan',
      team: this.viewerTeam,
      seq: ++this.seq,
      value,
    })
  }

  surrender(): void {
    if (!this.active) return
    this.client.sendLockstepInput({
      kind: 'surrender',
      team: this.viewerTeam,
      seq: ++this.seq,
    })
  }

  rate(_speed: number): void {
    // Shared lockstep clock is paced by turn bundles from the relay/host.
  }

  debugDeath(_ids: number[], _cause: DamageKind, _deathType?: DeathType): void {}
  debugMarine(_team: 0 | 1, _at: Pos, _kind?: Kind, _count?: number): void {}
  debugAi(_action: AiDebugAction): void {}
  debugCheat(_code: string): void {}
  skipCinematic(): void {}

  dispose(): void {
    this.detach()
    if (this.workerUrl) {
      URL.revokeObjectURL(this.workerUrl)
      this.workerUrl = null
    }
  }
}
