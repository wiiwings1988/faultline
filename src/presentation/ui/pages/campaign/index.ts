import type {RaceId, UIPage, UIPageContext} from '../../types.ts'
import {renderCampaignView} from './view.ts'

export class CampaignPage implements UIPage {
  readonly id = 'campaign' as const
  private container?: HTMLElement
  private ctx?: UIPageContext
  private abort?: AbortController

  mount(container: HTMLElement, ctx: UIPageContext): void {
    this.container = container
    this.ctx = ctx
    this.render()
    this.bindEvents()
  }

  onStateChange(ctx: UIPageContext): void {
    this.ctx = ctx
    this.render()
  }

  unmount(): void {
    this.abort?.abort()
    this.abort = undefined
    this.container?.replaceChildren()
    this.container = undefined
  }

  dispose(): void {
    this.unmount()
  }

  private render(): void {
    if (!this.container || !this.ctx) return
    this.container.innerHTML = renderCampaignView(this.ctx)
  }

  private bindEvents(): void {
    this.abort?.abort()
    this.abort = new AbortController()
    const root = this.container
    if (!root) return

    root.addEventListener('click', e => {
      const btn = (e.target as Element).closest<HTMLButtonElement>('[data-campaign-race]')
      if (!btn || !this.ctx) return
      const next = btn.dataset.campaignRace as RaceId
      if (next && next !== this.ctx.state.campaignRace) {
        this.ctx.services.playSound('click')
        this.ctx.patchState({campaignRace: next})
      }
    }, {signal: this.abort.signal})
  }
}

export function createPage(): UIPage {
  return new CampaignPage()
}

export default {createPage}
