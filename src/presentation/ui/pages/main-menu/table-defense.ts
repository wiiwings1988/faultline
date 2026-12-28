import type {MenuDefenseSessionHandlers, MenuDefenseSessionPort} from '../../../../application/contracts.ts'
import type {UIServices} from '../../types.ts'
import {wc3ModelPacks} from '../../../models/wc3/assets.ts'

// The page, not either renderer, owns the local exhibition match. The
// full-screen view receives a lease, so releasing WebGL never resets combat.
export class TableDefense {
  readonly faction = ['uske', 'ugho', 'uabo', 'uskm'].every(id => wc3ModelPacks['wc3_' + id])
    ? 'undead' as const : undefined
  private job?: Promise<MenuDefenseSessionPort>
  private session?: MenuDefenseSessionPort
  private screen?: MenuDefenseSessionHandlers
  private inHall = false
  private disposed = false

  constructor(private readonly services: UIServices, private readonly miniature: MenuDefenseSessionHandlers) {}

  private start() {
    if (!this.services.createMenuDefenseSession) throw new Error('观战模拟不可用')
    return this.job ??= this.services.createMenuDefenseSession({
      frame: frame => {
        if (this.disposed) return
        // Consume the unmodified player snapshot synchronously. The screen
        // renderer converts Y to its own local coordinates after this call.
        this.miniature.frame(frame)
        this.screen?.frame(frame)
      },
      error: message => {
        if (this.disposed) return
        if (this.screen) this.screen.error?.(message)
        else this.miniature.error?.(message)
      },
    }, this.faction).then(session => {
      if (this.disposed) session.dispose()
      else this.session = session
      return session
    }).catch(error => {
      this.job = undefined
      throw error
    })
  }

  readonly openScreen = async (handlers: MenuDefenseSessionHandlers): Promise<MenuDefenseSessionPort> => {
    if (this.inHall || this.disposed) throw new DOMException('观战已结束', 'AbortError')
    this.screen = handlers
    const session = await this.start()
    return {
      setPaused: paused => { if (this.screen === handlers) session.setPaused(paused) },
      unlockKinds: kinds => { if (this.screen === handlers) session.unlockKinds?.(kinds) },
      dispose: () => {
        if (this.screen !== handlers) return
        this.screen = undefined
        // A failed lift can leave the page waiting on a retry.
        if (!this.inHall) session.setPaused(true)
      },
    }
  }

  async showTable() {
    if (this.disposed) return
    this.screen = undefined
    this.inHall = true
    await this.start()
    this.syncVisibility()
  }

  readonly syncVisibility = () => {
    if (this.inHall && !this.disposed) this.session?.setPaused(document.hidden)
  }

  dispose() {
    this.disposed = true
    this.screen = undefined
    this.session?.dispose()
    this.session = undefined
  }
}
