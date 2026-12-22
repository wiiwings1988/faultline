import type {FrontierEconomy} from '../domain/frontier-economy.ts'

export type FrontierSnapshot = ReturnType<FrontierEconomy['snapshot']>
export type FrontierPlacement = ReturnType<FrontierEconomy['place']>
export type FrontierPlaceArgs = Parameters<FrontierEconomy['place']>
export type FrontierArrivalPriority = Parameters<FrontierEconomy['setArrivalPriority']>[0]

export type FrontierRequest =
  | {type: 'frontier-reset'}
  | {type: 'frontier-place', args: FrontierPlaceArgs}
  | {type: 'frontier-priority', priority: FrontierArrivalPriority}
  | {type: 'frontier-pause', paused: boolean}
  | {type: 'frontier-enabled', id: number, enabled: boolean}

export type FrontierReply =
  | {type: 'frontier-snapshot', snapshot: FrontierSnapshot, paused: boolean, placement?: FrontierPlacement}
  | {type: 'frontier-error', message: string}

export type FrontierMatchHandlers = {
  snapshot: (snapshot: FrontierSnapshot, paused: boolean) => void
  placement?: (result: FrontierPlacement) => void
  error: (message: string) => void
}

/** Uses the existing production Worker bundle and owns its independent A0 session. */
export class FrontierMatch {
  private constructor(
    private readonly worker: Worker,
    private readonly source: string,
    handlers: FrontierMatchHandlers,
  ) {
    worker.onmessage = ({data}: MessageEvent<FrontierReply>) => {
      if (data.type === 'frontier-error') {
        handlers.error(data.message)
        return
      }
      if (data.type !== 'frontier-snapshot') return
      handlers.snapshot(data.snapshot, data.paused)
      if (data.placement !== undefined) handlers.placement?.(data.placement)
    }
    worker.onerror = event => {
      event.preventDefault()
      handlers.error(event.message || '边境防线经营线程发生错误')
    }
    this.reset()
  }

  static async create(handlers: FrontierMatchHandlers): Promise<FrontierMatch> {
    const code: unknown = await LOAD_CHUNK('platform/worker.js')
    if (typeof code !== 'string') throw new Error('边境防线经营线程加载失败')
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
  setArrivalPriority(priority: FrontierArrivalPriority) { this.send({type: 'frontier-priority', priority}) }
  setEnabled(id: number, enabled: boolean) { this.send({type: 'frontier-enabled', id, enabled}) }
  pause(paused: boolean) { this.send({type: 'frontier-pause', paused}) }
  reset() { this.send({type: 'frontier-reset'}) }
  dispose() {
    this.worker.terminate()
    URL.revokeObjectURL(this.source)
  }
}
