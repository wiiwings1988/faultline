import type {MapId} from '../../../../domain/shared.ts'
import type {RaceId, UIPage, UIPageContext} from '../../types.ts'
import {drawMapPreview} from './map-preview.ts'
import {renderVersusLobbyView} from './view.ts'

const aiCycleOrder: readonly (RaceId | 'random')[] = ['random', 'terran', 'zerg', 'protoss']

export class VersusLobbyPage implements UIPage {
  readonly id = 'versus' as const
  private container?: HTMLElement
  private ctx?: UIPageContext
  private fileInput?: HTMLInputElement
  private abort?: AbortController
  private heroYaw = 0
  private pointerX = 0
  private pointerY = 0
  private dragging?: {x: number, yaw: number, id: number}

  mount(container: HTMLElement, ctx: UIPageContext): void {
    this.container = container
    this.ctx = ctx

    if (!this.fileInput) {
      const input = document.createElement('input')
      input.type = 'file'
      input.accept = '.scm,.scx,.json,application/json'
      input.hidden = true
      document.body.append(input)
      this.fileInput = input
    }

    this.render()
    this.bindEvents()
  }

  async whenReady(): Promise<void> {
    this.resize()
    this.tick(performance.now())
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
  }

  onStateChange(ctx: UIPageContext): void {
    this.ctx = ctx
    this.render()
  }

  resize(): void {
    const canvas = this.container?.querySelector<HTMLCanvasElement>('.shell-map-canvas')
    if (canvas && this.ctx) {
      drawMapPreview(canvas, this.ctx.state.selectedMap, this.ctx.state.localMap?.region)
    }
  }

  tick(now: number): void {
    if (!this.ctx) return
    this.ctx.services.drawLobbyHangar?.({
      playerRace: this.ctx.state.playerRace,
      skinMode: this.ctx.state.skinMode,
      scenario: this.ctx.state.scenario,
      yaw: this.heroYaw,
      pointerX: this.pointerX,
      pointerY: this.pointerY,
      now,
    })
  }

  unmount(): void {
    this.abort?.abort()
    this.abort = undefined
    this.dragging = undefined
    this.container?.replaceChildren()
    this.container = undefined
  }

  dispose(): void {
    this.unmount()
    this.fileInput?.remove()
    this.fileInput = undefined
  }

  private render(): void {
    if (!this.container || !this.ctx) return
    this.container.innerHTML = renderVersusLobbyView(this.ctx)
    const canvas = this.container.querySelector<HTMLCanvasElement>('.shell-map-canvas')
    if (canvas) {
      drawMapPreview(canvas, this.ctx.state.selectedMap, this.ctx.state.localMap?.region)
    }
  }

  private bindEvents(): void {
    this.abort?.abort()
    this.abort = new AbortController()
    const root = this.container
    if (!root) return
    const opts = {signal: this.abort.signal}

    this.fileInput?.addEventListener('change', () => void this.handleFileSelect(), opts)

    root.addEventListener('pointerdown', e => {
      const viewport = (e.target as Element).closest<HTMLElement>('.versus-hero-viewport')
      if (!viewport || (e.target as Element).closest('button')) return
      e.preventDefault()
      viewport.setPointerCapture(e.pointerId)
      viewport.dataset.dragging = 'true'
      this.dragging = {x: e.clientX, yaw: this.heroYaw, id: e.pointerId}
    }, opts)

    root.addEventListener('pointermove', e => {
      this.pointerX = Math.max(-1, Math.min(1, (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1))
      this.pointerY = Math.max(-1, Math.min(1, 1 - (e.clientY / Math.max(1, window.innerHeight)) * 2))
      if (this.dragging && e.pointerId === this.dragging.id) {
        this.heroYaw = this.dragging.yaw + (e.clientX - this.dragging.x) * 0.01
      }
    }, opts)

    const stopDrag = (e: PointerEvent) => {
      if (this.dragging && e.pointerId === this.dragging.id) {
        this.dragging = undefined
        const viewport = root.querySelector<HTMLElement>('.versus-hero-viewport[data-dragging="true"]')
        if (viewport) delete viewport.dataset.dragging
      }
    }
    root.addEventListener('pointerup', stopDrag, opts)
    root.addEventListener('pointercancel', stopDrag, opts)

    root.addEventListener('click', e => {
      const btn = (e.target as Element).closest<HTMLButtonElement>('button:not(:disabled)')
      if (!btn || !this.ctx || this.ctx.state.busy) return

      const mapId = btn.dataset.lobbyMap as MapId | undefined
      if (mapId) {
        if (mapId === 'local' && !this.ctx.state.localMap) return
        this.ctx.services.playSound('click')
        this.ctx.patchState({selectedMap: mapId, lobbyError: false})
        return
      }

      const playerRace = btn.dataset.lobbyRace as RaceId | undefined
      if (playerRace === 'terran' || playerRace === 'zerg' || playerRace === 'protoss') {
        this.ctx.services.playSound('click')
        this.heroYaw = 0
        if (playerRace !== 'terran' && this.ctx.state.scenario !== 'sc2') {
          this.ctx.patchState({playerRace, scenario: 'sc2'})
        } else {
          this.ctx.patchState({playerRace})
        }
        return
      }

      const cmd = btn.dataset.lobbyCmd
      if (cmd === 'cycle-roster' && this.ctx.state.playerRace === 'terran') {
        const {scenario, rosterMode} = this.ctx.state
        if (scenario === 'sc2' && rosterMode === 'custom') {
          this.ctx.services.setSkinMode('sc2')
          this.ctx.patchState({scenario: 'sc2', rosterMode: 'sc2', skinMode: 'sc2'})
        } else if (scenario === 'sc2' && rosterMode === 'sc2') {
          this.ctx.services.setSkinMode('custom')
          this.ctx.patchState({scenario: 'training', rosterMode: 'custom', skinMode: 'custom'})
        } else {
          this.ctx.services.setSkinMode('custom')
          this.ctx.patchState({scenario: 'sc2', rosterMode: 'custom', skinMode: 'custom'})
        }
        this.ctx.services.playSound('click')
        return
      }

      if (cmd === 'cycle-lang') {
        const nextLang = this.ctx.state.voiceLang === 'zh' ? 'en' : 'zh'
        this.ctx.services.setVoiceLang(nextLang)
        this.ctx.services.playSound('click')
        this.ctx.patchState({voiceLang: nextLang})
        return
      }

      if (cmd === 'cycle-ai') {
        const idx = aiCycleOrder.indexOf(this.ctx.state.aiRace)
        const nextAi = aiCycleOrder[(idx + 1) % aiCycleOrder.length]
        this.ctx.services.playSound('click')
        this.ctx.patchState({aiRace: nextAi})
        return
      }

      if (cmd === 'load-map') {
        this.ctx.services.playSound('popup')
        this.fileInput?.click()
        return
      }

      if (cmd === 'launch-match') {
        void this.handleLaunch()
      }
    }, opts)
  }

  private async handleFileSelect(): Promise<void> {
    const file = this.fileInput?.files?.[0]
    if (this.fileInput) this.fileInput.value = ''
    if (!file || !this.ctx || this.ctx.state.busy) return

    this.ctx.patchState({
      busy: true,
      lobbyError: false,
      lobbyNotice: '正在解析本地地图 ' + file.name + '…',
    })
    try {
      const loaded = await this.ctx.services.loadLocalMap(file)
      this.ctx.services.playSound('click')
      this.ctx.patchState({
        busy: false,
        localMap: loaded,
        selectedMap: 'local',
        lobbyNotice: loaded.summary,
        lobbyError: false,
      })
    } catch (error) {
      this.ctx.services.playSound('error')
      this.ctx.patchState({
        busy: false,
        lobbyError: true,
        lobbyNotice: '本地地图载入失败：' + (error instanceof Error ? error.message : String(error)),
      })
    }
  }

  private async handleLaunch(): Promise<void> {
    if (!this.ctx) return
    const {state, services} = this.ctx
    if (state.selectedMap === 'local' && !state.localMap) {
      services.playSound('error')
      this.ctx.patchState({
        lobbyError: true,
        lobbyNotice: '请先导入一张有效的 SCM / SCX / JSON 地图',
      })
      return
    }

    const resolvedAiRace: RaceId = state.aiRace === 'random'
      ? (['terran', 'zerg', 'protoss'] as const)[Math.floor(Math.random() * 3)]
      : state.aiRace
    const launchScenario = state.playerRace !== 'terran' ? 'sc2' : state.scenario
    const launchRoster = state.playerRace !== 'terran' ? 'sc2' : state.rosterMode
    const launchSkin = state.playerRace !== 'terran' ? 'sc2' : state.skinMode
    services.playSound('play')
    this.ctx.patchState({busy: true, lobbyError: false})
    try {
      await services.launchMatch({
        map: state.selectedMap,
        scenario: launchScenario,
        rosterMode: launchRoster,
        playerRace: state.playerRace,
        aiRace: resolvedAiRace,
        skinMode: launchSkin,
        voiceLang: state.voiceLang,
        hotkeyPreset: state.hotkeyPreset,
        mapName: state.selectedMap === 'local' && state.localMap ? '本地 · ' + state.localMap.name : undefined,
      })
      await this.ctx.navigate('battle')
    } catch (error) {
      services.playSound('error')
      this.ctx.patchState({
        busy: false,
        lobbyError: true,
        lobbyNotice: error instanceof Error ? error.message : String(error),
      })
    }
  }
}

export function createPage(): UIPage {
  return new VersusLobbyPage()
}

export default {createPage}
