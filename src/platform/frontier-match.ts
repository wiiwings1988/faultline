import type {
  FrontierArmoryMode,
  FrontierArrivalPriority,
  FrontierBuildKind,
  FrontierGatePolicy,
  FrontierHeroPerk,
  FrontierMode,
  FrontierPlacementResult,
  FrontierPoiChoice,
  FrontierPoint,
  FrontierSimulation,
  FrontierZoneId,
} from '../domain/frontier-economy.ts'

export type FrontierSnapshot = ReturnType<FrontierSimulation['snapshot']>
export type FrontierPlacement = FrontierPlacementResult
export type FrontierPlaceArgs = [kind: FrontierBuildKind, x: number, y: number]

export type FrontierRequest =
  | {type: 'frontier-reset', mode?: FrontierMode}
  | {type: 'frontier-mode', mode: FrontierMode}
  | {type: 'frontier-place', args: FrontierPlaceArgs}
  | {type: 'frontier-wall-line', from: FrontierPoint, to: FrontierPoint}
  | {type: 'frontier-upgrade', id: number}
  | {type: 'frontier-priority', priority: FrontierArrivalPriority}
  | {type: 'frontier-pause', paused: boolean}
  | {type: 'frontier-enabled', id: number, enabled: boolean}
  | {type: 'frontier-gate-policy', id: number, policy: FrontierGatePolicy}
  | {type: 'frontier-armory-mode', id: number, mode: FrontierArmoryMode}
  | {type: 'frontier-garrison-plan', targetGarrison: number, zoneTargets?: Partial<Record<FrontierZoneId, number>>}
  | {type: 'frontier-repair-all'}
  | {type: 'frontier-squad-move', x: number, y: number, attackMove?: boolean}
  | {type: 'frontier-squad-recall', zone?: FrontierZoneId}
  | {type: 'frontier-squad-skill'}
  | {type: 'frontier-choose-perk', perk: FrontierHeroPerk}
  | {type: 'frontier-resolve-poi', poiId: string, choice: FrontierPoiChoice}
  | {type: 'frontier-start-wave'}
  | {type: 'frontier-early-wave'}
  | {type: 'frontier-advance-chapter'}
  | {type: 'frontier-retry-checkpoint'}
  | {type: 'frontier-export-save'}
  | {type: 'frontier-import-save', raw: string}

export type FrontierReply =
  | {type: 'frontier-snapshot', snapshot: FrontierSnapshot, paused: boolean, placement?: FrontierPlacement}
  | {type: 'frontier-save', raw: string}
  | {type: 'frontier-error', message: string}

export type FrontierMatchHandlers = {
  snapshot: (snapshot: FrontierSnapshot, paused: boolean) => void
  placement?: (result: FrontierPlacement) => void
  saved?: (raw: string) => void
  error: (message: string) => void
}

/** Uses the existing production Worker bundle and owns its independent Frontier Defense session. */
export class FrontierMatch {
  private queuedSnapshot: {snapshot: FrontierSnapshot, paused: boolean} | null = null
  private flushRaf = 0

  private constructor(
    private readonly worker: Worker,
    private readonly source: string,
    handlers: FrontierMatchHandlers,
  ) {
    const flushQueued = () => {
      this.flushRaf = 0
      const pending = this.queuedSnapshot
      if (!pending) return
      this.queuedSnapshot = null
      handlers.snapshot(pending.snapshot, pending.paused)
    }
    worker.onmessage = ({data}: MessageEvent<FrontierReply>) => {
      if (data.type === 'frontier-error') {
        handlers.error(data.message)
        return
      }
      if (data.type === 'frontier-save') {
        handlers.saved?.(data.raw)
        return
      }
      if (data.type !== 'frontier-snapshot') return
      if (data.placement !== undefined) {
        // Deliver placement acknowledgements immediately without waiting for rAF.
        if (this.flushRaf) {
          cancelAnimationFrame(this.flushRaf)
          this.flushRaf = 0
        }
        this.queuedSnapshot = null
        handlers.snapshot(data.snapshot, data.paused)
        handlers.placement?.(data.placement)
        return
      }
      // Coalesce bursty 20 Hz ticks per animation frame while preserving any FX from intermediate snapshots.
      if (this.queuedSnapshot?.snapshot.fx?.length && data.snapshot.fx) {
        data.snapshot.fx = this.queuedSnapshot.snapshot.fx.concat(data.snapshot.fx)
      }
      this.queuedSnapshot = {snapshot: data.snapshot, paused: data.paused}
      if (!this.flushRaf) {
        this.flushRaf = requestAnimationFrame(flushQueued)
      }
    }
    worker.onerror = event => {
      event.preventDefault()
      handlers.error(event.message || '边境防线模拟线程发生错误')
    }
    this.reset('campaign')
  }

  static async create(handlers: FrontierMatchHandlers): Promise<FrontierMatch> {
    const code: unknown = await LOAD_CHUNK('platform/worker.js')
    if (typeof code !== 'string') throw new Error('边境防线模拟线程加载失败')
    const source = URL.createObjectURL(new Blob([code], {type: 'text/javascript'}))
    let worker: Worker
    try {
      worker = new Worker(source)
    } catch (error) {
      URL.revokeObjectURL(source)
      throw error
    }
    return new FrontierMatch(worker, source, handlers)
  }

  private send(request: FrontierRequest) { this.worker.postMessage(request) }

  place(...args: FrontierPlaceArgs) { this.send({type: 'frontier-place', args}) }
  placeWallLine(from: FrontierPoint, to: FrontierPoint) { this.send({type: 'frontier-wall-line', from, to}) }
  upgradeBuilding(id: number) { this.send({type: 'frontier-upgrade', id}) }
  setArrivalPriority(priority: FrontierArrivalPriority) { this.send({type: 'frontier-priority', priority}) }
  setEnabled(id: number, enabled: boolean) { this.send({type: 'frontier-enabled', id, enabled}) }
  setGatePolicy(id: number, policy: FrontierGatePolicy) { this.send({type: 'frontier-gate-policy', id, policy}) }
  setArmoryMode(id: number, mode: FrontierArmoryMode) { this.send({type: 'frontier-armory-mode', id, mode}) }
  setGarrisonPlan(targetGarrison: number, zoneTargets?: Partial<Record<FrontierZoneId, number>>) {
    this.send({type: 'frontier-garrison-plan', targetGarrison, zoneTargets})
  }
  repairAll() { this.send({type: 'frontier-repair-all'}) }
  squadMove(x: number, y: number, attackMove = false) { this.send({type: 'frontier-squad-move', x, y, attackMove}) }
  squadRecall(zone?: FrontierZoneId) { this.send({type: 'frontier-squad-recall', zone}) }
  squadSkill() { this.send({type: 'frontier-squad-skill'}) }
  choosePerk(perk: FrontierHeroPerk) { this.send({type: 'frontier-choose-perk', perk}) }
  resolvePoi(poiId: string, choice: FrontierPoiChoice) { this.send({type: 'frontier-resolve-poi', poiId, choice}) }
  startWave() { this.send({type: 'frontier-start-wave'}) }
  triggerEarlyWave() { this.send({type: 'frontier-early-wave'}) }
  advanceChapter() { this.send({type: 'frontier-advance-chapter'}) }
  retryCheckpoint() { this.send({type: 'frontier-retry-checkpoint'}) }
  setMode(mode: FrontierMode) { this.send({type: 'frontier-mode', mode}) }
  exportSave() { this.send({type: 'frontier-export-save'}) }
  importSave(raw: string) { this.send({type: 'frontier-import-save', raw}) }
  pause(paused: boolean) { this.send({type: 'frontier-pause', paused}) }
  reset(mode?: FrontierMode) { this.send({type: 'frontier-reset', mode}) }
  dispose() {
    if (this.flushRaf) {
      cancelAnimationFrame(this.flushRaf)
      this.flushRaf = 0
    }
    this.queuedSnapshot = null
    this.worker.terminate()
    URL.revokeObjectURL(this.source)
  }
}
