import type {MapId, VoiceLang} from '../../../../domain/shared.ts'
import type {RaceId, UIPage, UIPageContext} from '../../types.ts'
import {drawMapPreview} from './map-preview.ts'
import {renderVersusLobbyView} from './view.ts'

export class VersusLobbyPage implements UIPage {
  readonly id = 'versus' as const
  private container?: HTMLElement
  private ctx?: UIPageContext
  private fileInput?: HTMLInputElement
  private abort?: AbortController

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
        this.ctx.patchState({playerRace, scenario: 'sc2'})
        return
      }

      const aiRace = btn.dataset.lobbyAiRace as (RaceId | 'random') | undefined
      if (aiRace === 'terran' || aiRace === 'zerg' || aiRace === 'protoss' || aiRace === 'random') {
        this.ctx.services.playSound('click')
        this.ctx.patchState({aiRace})
        return
      }

      const mode = btn.dataset.lobbyMode
      if (mode) {
        if (mode === 'sc2-custom') {
          this.ctx.services.setSkinMode('custom')
          this.ctx.patchState({scenario: 'sc2', rosterMode: 'custom', skinMode: 'custom'})
        } else if (mode === 'sc2-pure') {
          this.ctx.services.setSkinMode('sc2')
          this.ctx.patchState({scenario: 'sc2', rosterMode: 'sc2', skinMode: 'sc2'})
        } else if (mode === 'training') {
          this.ctx.services.setSkinMode('custom')
          this.ctx.patchState({scenario: 'training', rosterMode: 'custom', skinMode: 'custom'})
        }
        this.ctx.services.playSound('click')
        return
      }

      const lang = btn.dataset.lobbyLang as VoiceLang | undefined
      if (lang === 'zh' || lang === 'en') {
        this.ctx.services.setVoiceLang(lang)
        this.ctx.services.playSound('click')
        this.ctx.patchState({voiceLang: lang})
        return
      }

      const cmd = btn.dataset.lobbyCmd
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
        lobbyNotice: '本地地图未能载入：' + (error instanceof Error ? error.message : String(error)),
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
        lobbyNotice: '请先导入一张有效的本地 SCM、SCX 或 JSON 地图',
      })
      return
    }

    const resolvedAiRace: RaceId = state.aiRace === 'random'
      ? (['terran', 'zerg', 'protoss'] as const)[Math.floor(Math.random() * 3)]
      : state.aiRace
    services.playSound('play')
    this.ctx.patchState({busy: true, lobbyError: false})
    try {
      await services.launchMatch({
        map: state.selectedMap,
        scenario: state.scenario,
        rosterMode: state.rosterMode,
        playerRace: state.playerRace,
        aiRace: resolvedAiRace,
        skinMode: state.skinMode,
        voiceLang: state.voiceLang,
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
