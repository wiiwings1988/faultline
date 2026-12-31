import type {MainMenuWeather, UIPage, UIPageContext} from '../../types.ts'
import {MainMenuSceneHost} from './scene/scene-host.ts'
import {renderMainMenuView} from './view.ts'
import {TavernMainMenuPage} from './tavern-page.ts'

const weatherOrder: readonly MainMenuWeather[] = ['rain', 'snow', 'wind', 'sand', 'clear']

/**
 * Independent Main Menu Page (`main-menu`):
 * - Co-locates and directly manages its own two-army peninsula clash scene (`./scene/`)
 * - Renders the Main Menu spotlight dock, quick-start CTA (`[data-action="start"]`), and mode tiles
 * - Automatically pauses & detaches its background scene when leaving the Main Menu
 */
export class MainMenuPage implements UIPage {
  readonly id = 'main-menu' as const
  private container?: HTMLElement
  private uiLayer?: HTMLElement
  private ctx?: UIPageContext
  private sceneHost?: MainMenuSceneHost
  private abort?: AbortController
  private pointerX = 0
  private pointerY = 0
  private panYaw = 0
  private dragging?: {x: number, yaw: number, id: number}
  private renderSig = ''
  private gateTimer = 0

  mount(container: HTMLElement, ctx: UIPageContext): void {
    this.container = container
    this.ctx = ctx

    // Lazily create and attach Main Menu's dedicated two-army background scene
    this.sceneHost ??= new MainMenuSceneHost(
      ctx.services.chunkLoader,
      ctx.services.createMenuDefenseSession,
      ctx.state.mainMenuWeather,
      (frame) => this.ctx?.services.syncMenuBattleAudio?.(frame),
      (kind, pan) => this.ctx?.services.emitMenuBattleCue?.(kind, pan),
    )
    this.sceneHost.attach(container)

    const uiLayer = document.createElement('div')
    uiLayer.className = 'main-menu-ui-layer'
    container.append(uiLayer)
    this.uiLayer = uiLayer

    this.render()
    this.bindEvents()
  }

  async whenSceneReady(): Promise<void> {
    const decodeJobs = Array.from(this.uiLayer?.querySelectorAll('img') ?? []).map(img =>
      img.complete ? Promise.resolve() : img.decode().catch(() => {}),
    )
    await Promise.all([
      this.sceneHost?.ready ?? Promise.resolve(),
      ...decodeJobs,
    ])
    this.tick(performance.now())
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
  }

  onStateChange(ctx: UIPageContext): void {
    this.ctx = ctx
    const sig = this.computeSig(ctx)
    if (!ctx.state.bgmLocked && this.uiLayer?.dataset.bootGate === 'locked') {
      this.dismissBootGate(false)
      if (sig === this.renderSig) return
    }
    if (sig !== this.renderSig || (!!ctx.state.bgmLocked && !ctx.services.isMuted() && !this.uiLayer?.dataset.bootGate)) {
      this.render()
    }
  }

  tick(now: number): void {
    if (!this.ctx || !this.sceneHost) return
    this.sceneHost.tick({
      weather: this.ctx.state.mainMenuWeather,
      closeup: this.ctx.state.mainMenuCloseup,
      panYaw: this.panYaw,
      pointerX: this.pointerX,
      pointerY: this.pointerY,
      now,
    })
  }

  unmount(): void {
    window.clearTimeout(this.gateTimer)
    this.gateTimer = 0
    this.abort?.abort()
    this.abort = undefined
    this.dragging = undefined
    this.renderSig = ''
    this.sceneHost?.pauseAndDetach()
    this.ctx?.services.syncMenuBattleAudio?.(null)
    this.uiLayer?.remove()
    this.uiLayer = undefined
    this.container = undefined
  }

  dispose(): void {
    this.unmount()
    this.sceneHost?.dispose()
    this.sceneHost = undefined
  }

  private computeSig(ctx: UIPageContext): string {
    return [
      ctx.state.mainMenuWeather,
      ctx.state.mainMenuCloseup,
      ctx.services.isMuted(),
      ctx.state.guideOpen,
      ctx.state.settingsOpen,
      ctx.state.hotkeyPreset,
    ].join(':')
  }

  private render(): void {
    if (!this.uiLayer || !this.ctx) return
    window.clearTimeout(this.gateTimer)
    this.gateTimer = 0
    this.renderSig = this.computeSig(this.ctx)
    const locked = !!this.ctx.state.bgmLocked && !this.ctx.services.isMuted()
    if (locked) this.uiLayer.dataset.bootGate = 'locked'
    else delete this.uiLayer.dataset.bootGate
    this.uiLayer.innerHTML = renderMainMenuView(this.ctx)
  }

  private dismissBootGate(playChime: boolean): void {
    const layer = this.uiLayer
    if (!layer || layer.dataset.bootGate !== 'locked') return
    layer.dataset.bootGate = 'opening'
    if (playChime) this.ctx?.services.playSound('nav')
    window.clearTimeout(this.gateTimer)
    this.gateTimer = window.setTimeout(() => {
      layer.querySelector('.home-boot-gate')?.remove()
      if (layer.dataset.bootGate === 'opening') delete layer.dataset.bootGate
      this.gateTimer = 0
    }, 280)
  }

  private bindEvents(): void {
    this.abort?.abort()
    this.abort = new AbortController()
    const layer = this.uiLayer
    if (!layer) return
    const opts = {signal: this.abort.signal}

    layer.addEventListener('click', e => {
      const gate = (e.target as Element).closest<HTMLElement>('.home-boot-gate')
      if (gate) {
        e.preventDefault()
        e.stopPropagation()
        this.dismissBootGate(true)
        return
      }
      if (layer.dataset.bootGate === 'locked') {
        e.preventDefault()
        e.stopPropagation()
        this.dismissBootGate(true)
        return
      }

      const btn = (e.target as Element).closest<HTMLButtonElement>('button:not(:disabled)')
      if (!btn || !this.ctx || this.ctx.state.busy) return

      if (btn.dataset.action === 'start') {
        this.ctx.patchState({busy: true})
        this.ctx.services.playSound('play')
        void this.ctx.services.quickStart()
          .then(() => this.ctx?.navigate('battle'))
          .finally(() => this.ctx?.patchState({busy: false}))
        return
      }
      if (btn.dataset.action === 'frontier') {
        const url = new URL(location.href)
        this.ctx.services.playSound('nav')
        url.search = '?mode=frontier-defense'
        if (this.ctx.services.isMuted()) url.searchParams.set('muted','1')
        location.href = url.href
        return
      }

      const cmd = btn.dataset.menuCmd
      if (cmd === 'cycle-weather') {
        const cur = this.ctx.state.mainMenuWeather
        const next = weatherOrder[(weatherOrder.indexOf(cur) + 1) % weatherOrder.length]
        this.ctx.services.playSound('click')
        this.ctx.patchState({mainMenuWeather: next})
        return
      }
      if (cmd === 'random-weather') {
        const cur = this.ctx.state.mainMenuWeather
        const pool = weatherOrder.filter(w => w !== cur)
        const next = pool[Math.floor(Math.random() * pool.length)] ?? 'rain'
        this.ctx.services.playSound('click')
        this.ctx.patchState({mainMenuWeather: next})
        return
      }
      if (cmd === 'toggle-camera') {
        this.ctx.services.playSound('click')
        this.ctx.patchState({mainMenuCloseup: !this.ctx.state.mainMenuCloseup})
      }
    }, opts)

    window.addEventListener('keydown', e => {
      if (layer.dataset.bootGate !== 'locked' || e.isComposing) return
      if (e.metaKey || e.ctrlKey || e.altKey || /^F\d+$/i.test(e.key)) return
      if (e.key === 'Meta' || e.key === 'Control' || e.key === 'Alt' || e.key === 'Shift') return
      e.preventDefault()
      e.stopPropagation()
      this.dismissBootGate(true)
    }, {...opts, capture: true})

    layer.addEventListener('pointerdown', e => {
      if (layer.dataset.bootGate === 'locked') return
      const viewport = (e.target as Element).closest<HTMLElement>('.home-stage-viewport')
      if (!viewport || (e.target as Element).closest('button')) return
      e.preventDefault()
      viewport.setPointerCapture(e.pointerId)
      viewport.dataset.dragging = 'true'
      this.dragging = {x: e.clientX, yaw: this.panYaw, id: e.pointerId}
    }, opts)

    layer.addEventListener('pointermove', e => {
      this.pointerX = Math.max(-1, Math.min(1, (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1))
      this.pointerY = Math.max(-1, Math.min(1, 1 - (e.clientY / Math.max(1, window.innerHeight)) * 2))
      if (this.dragging && e.pointerId === this.dragging.id) {
        this.panYaw = this.dragging.yaw + (e.clientX - this.dragging.x) * 0.011
      }
    }, opts)

    const stopDrag = (e: PointerEvent) => {
      if (!this.dragging || e.pointerId !== this.dragging.id) return
      this.dragging = undefined
      const viewport = layer.querySelector<HTMLElement>('.home-stage-viewport[data-dragging="true"]')
      if (viewport) delete viewport.dataset.dragging
    }
    layer.addEventListener('pointerup', stopDrag, opts)
    layer.addEventListener('pointercancel', stopDrag, opts)
  }
}

export function createPage(): UIPage {
  return new URLSearchParams(location.search).has('legacyMenu')
    ? new MainMenuPage()
    : new TavernMainMenuPage()
}

export default {createPage}
