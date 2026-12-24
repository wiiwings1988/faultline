import type {ConsoleView} from '../../../console.ts'
import type {UIPage, UIPageContext} from '../../types.ts'

/**
 * In-Game Battle HUD Page (`battle`) managed by `UIManager`.
 * Controls `#hud` visibility lifecycle and forwards match frames to `Hud.render()`.
 */
export class BattleHudPage implements UIPage {
  readonly id = 'battle' as const
  private ctx?: UIPageContext

  mount(_container: HTMLElement, ctx: UIPageContext): void {
    this.ctx = ctx
    ctx.services.setBattleHudVisible(true)
  }

  tick(_now: number, dt: number, hudView?: ConsoleView): void {
    if (hudView && this.ctx) {
      this.ctx.services.renderBattleHud(hudView, dt)
    }
  }

  unmount(): void {
    this.ctx?.services.setBattleHudVisible(false)
    this.ctx = undefined
  }

  dispose(): void {
    this.unmount()
  }
}

export function createPage(): UIPage {
  return new BattleHudPage()
}

export default {createPage}
