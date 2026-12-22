import type {UIPage, UIPageContext} from '../../types.ts'
import {renderCampaignView} from './view.ts'
import {attachCampaign} from './controller.mjs'

export class CampaignPage implements UIPage {
  readonly id = 'campaign' as const
  private panel?: ReturnType<typeof attachCampaign>

  mount(container: HTMLElement, ctx: UIPageContext): void {
    this.unmount()
    container.innerHTML = renderCampaignView()
    this.panel = attachCampaign(container.querySelector<HTMLElement>('.campaign-screen')!, ctx)
  }

  onStateChange(ctx: UIPageContext): void {
    this.panel?.sync(ctx)
  }

  whenSceneReady(): Promise<void> {
    return this.panel?.ready ?? Promise.resolve()
  }

  tick(now: number): void {
    this.panel?.tick(now)
  }

  resize(): void {
    this.panel?.resize()
  }

  unmount(): void {
    this.panel?.dispose()
    this.panel = undefined
  }

  dispose(): void {
    this.unmount()
  }
}

export function createPage(): UIPage {
  return new CampaignPage()
}

export default {createPage}
