import type { Frame } from '../domain/shared.ts'
import type { MenuDefenseSessionHandlers, MenuDefenseSessionPort } from '../application/contracts.ts'

export type MenuDefenseRequest =
  | { type: 'menu-defense-start', attackFaction?: 'undead' }
  | { type: 'menu-defense-pause', paused: boolean }
  | { type: 'menu-defense-unlock', kinds: readonly string[] }

export type MenuDefenseReply =
  | { type: 'menu-defense-frame', frame: Frame, paused: boolean }
  | { type: 'menu-defense-error', message: string }

/**
 * Dedicated Web Worker session driving the Main Menu 20 Hz real `Sim` (`MenuDefenseSimulation`).
 * Pauses at zero CPU cost whenever the user navigates away from the Main Menu and resumes cleanly on return.
 */
export class MenuDefenseMatch implements MenuDefenseSessionPort {
  private disposed = false

  private constructor(
    private readonly worker: Worker,
    private readonly source: string,
    handlers: MenuDefenseSessionHandlers,
    attackFaction?: 'undead',
  ) {
    worker.onmessage = ({ data }: MessageEvent<MenuDefenseReply>) => {
      if (this.disposed) return
      if (data.type === 'menu-defense-error') {
        handlers.error?.(data.message)
        return
      }
      if (data.type === 'menu-defense-frame') {
        handlers.frame(data.frame)
      }
    }
    worker.onerror = event => {
      event.preventDefault()
      if (!this.disposed) {
        handlers.error?.(event.message || '主菜单战场模拟线程发生错误')
      }
    }
    this.send({ type: 'menu-defense-start', attackFaction })
  }

  static async create(handlers: MenuDefenseSessionHandlers, attackFaction?: 'undead'): Promise<MenuDefenseMatch> {
    const code: unknown = await LOAD_CHUNK('platform/worker.js')
    if (typeof code !== 'string') throw new Error('主菜单战场模拟线程加载失败')
    const source = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }))
    let worker: Worker
    try {
      worker = new Worker(source)
    } catch (error) {
      URL.revokeObjectURL(source)
      throw error
    }
    return new MenuDefenseMatch(worker, source, handlers, attackFaction)
  }

  private send(request: MenuDefenseRequest): void {
    if (!this.disposed) this.worker.postMessage(request)
  }

  setPaused(paused: boolean): void {
    this.send({ type: 'menu-defense-pause', paused })
  }

  unlockKinds(kinds: readonly string[]): void {
    if (kinds.length > 0) {
      this.send({ type: 'menu-defense-unlock', kinds })
    }
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.worker.terminate()
    URL.revokeObjectURL(this.source)
  }
}
