import {releaseDesk} from './shared/preparation.ts'
import type {StyleHandle} from '../../application/contracts.ts'
import type {
  HotkeyPreset, MapId, RosterMode, Scenario, SkinMode, VoiceLang,
} from '../../domain/shared.ts'
import type {ConsoleView} from '../console.ts'
import {stamps} from '../hud/glyphs.ts'
import {graphicsQuality, isGraphicsQualityMode, parseResolutionId} from '../quality.ts'
import {DEFAULT_UI_PAGES} from './registry.ts'
import {isUiHover, isUiLevel} from './shared/audio.ts'
import {GraphicsGuardOverlay} from './shared/graphics-guard.ts'
import {renderGuideModal} from './shared/guide-modal.ts'
import {SETTINGS_HELP_MAP, renderInspectorContent, renderSettingsModal} from './shared/settings-modal.ts'
import {installV19Foundry, syncV19CursorTheme} from './shared/v19-foundry.ts'
import type {
  AssetLoadPolicy, LocalMapSummary, MainMenuWeather, RaceId, SettingsTabId, UIPage, UIPageContext, UIPageDescriptor, UIPageId, UIPageModule, UIPageTransition, UIServices, UISharedState,
} from './types.ts'

// Automatic Main Menu entry & return-to-menu strictly default to storm rain & blizzard snow;
// wind, sand, and clear remain available exclusively via manual switching on the Main Menu dock.
const AUTO_MAIN_MENU_WEATHERS: readonly MainMenuWeather[] = ['rain', 'snow']

function pickRandomMainMenuWeather(exclude?: MainMenuWeather): MainMenuWeather {
  const filtered = exclude ? AUTO_MAIN_MENU_WEATHERS.filter(w => w !== exclude) : AUTO_MAIN_MENU_WEATHERS
  const pool = filtered.length > 0 ? filtered : AUTO_MAIN_MENU_WEATHERS
  return pool[Math.floor(Math.random() * pool.length)] ?? 'rain'
}

function resolvePageFactory(mod: UIPageModule): (() => UIPage) {
  if (typeof mod?.createPage === 'function') return mod.createPage
  if (typeof mod?.default === 'function') return mod.default
  if (mod?.default && typeof mod.default.createPage === 'function') return mod.default.createPage
  throw new Error('UI 页面模块未导出 createPage() 工厂函数')
}

export type UIManagerInit = {
  parent: HTMLElement
  services: UIServices
  initialMap?: MapId
  initialScenario?: Scenario
  initialRace?: RaceId
  firstLobbyRace?: RaceId
  initialAiRace?: RaceId
  initialSkin?: SkinMode
  initialRoster?: RosterMode
  initialLang?: VoiceLang
  initialHotkeyPreset?: HotkeyPreset
  initialAssetLoadMode?: AssetLoadPolicy
  initialMenuWeather?: MainMenuWeather
  pages?: readonly UIPageDescriptor[]
}

/**
 * Central UI System Manager:
 * - Maintains the declarative UI page registry (`main-menu`, `campaign`, `versus`, `battle`)
 * - Dynamically loads only the requested page's JS bundle & CSS stylesheet on demand
 * - Enforces single-active-page lifecycle (`mount` -> `tick` / `onStateChange` -> `unmount` / `dispose`)
 * - Isolates per-page stylesheets by disabling inactive page `<link>` tags
 */
export class UIManager {
  readonly shellRoot: HTMLElement
  private readonly pageMount: HTMLElement
  private readonly overlayMount: HTMLElement
  private readonly guardMount: HTMLElement
  private readonly graphicsGuard: GraphicsGuardOverlay
  private readonly services: UIServices
  private readonly descriptors = new Map<UIPageId, UIPageDescriptor>()
  private readonly instances = new Map<UIPageId, UIPage>()
  private readonly loadedStyles = new Map<string, StyleHandle>()
  private readonly abort = new AbortController()

  private state: UISharedState
  private currentId?: UIPageId
  private currentPage?: UIPage
  private currentDescriptor?: UIPageDescriptor
  private activeHelpKey = ''
  private navToken = 0
  private transition?: UIPageTransition
  private firstLobbyRace?: RaceId
  private readonly lockedMenuWeather?: MainMenuWeather
  private readonly unsubQuality: () => void

  constructor(init: UIManagerInit) {
    installV19Foundry()
    this.services = init.services
    this.firstLobbyRace = init.firstLobbyRace
    this.lockedMenuWeather = init.initialMenuWeather

    const initialSkin = init.initialSkin ?? 'custom'
    this.state = {
      selectedMap: init.initialMap === 'training' || !init.initialMap ? 'ashes' : init.initialMap,
      scenario: init.initialScenario ?? 'sc2',
      rosterMode: init.initialRoster ?? (initialSkin === 'sc2' ? 'sc2' : 'custom'),
      playerRace: init.initialRace ?? 'terran',
      aiRace: init.initialAiRace ?? 'terran',
      skinMode: initialSkin,
      voiceLang: init.initialLang ?? 'en',
      hotkeyPreset: init.initialHotkeyPreset ?? 'grid',
      assetLoadMode: init.initialAssetLoadMode ?? 'stream',
      campaignRace: 'terran',
      guideOpen: false,
      settingsOpen: false,
      settingsTab: 'graphics',
      busy: false,
      lobbyNotice: '支持导入星际原版 SCM / SCX 与 JSON 地图（64–256 格，自动生成三维高台、矿点与气泉）',
      lobbyError: false,
      mainMenuWeather: init.initialMenuWeather ?? pickRandomMainMenuWeather(),
      mainMenuCloseup: false,
    }

    for (const def of init.pages ?? DEFAULT_UI_PAGES) {
      this.register(def)
    }

    this.shellRoot = document.createElement('div')
    this.shellRoot.id = 'game-shell'
    this.shellRoot.hidden = true
    this.shellRoot.setAttribute('role', 'region')
    this.shellRoot.setAttribute('aria-label', 'Craft Versus 界面系统')

    const stampsDefs = document.createElement('div')
    stampsDefs.className = 'v19-stamps-defs'
    stampsDefs.setAttribute('aria-hidden', 'true')
    stampsDefs.innerHTML = stamps

    this.pageMount = document.createElement('div')
    this.pageMount.className = 'ui-page-mount'
    this.overlayMount = document.createElement('div')
    this.overlayMount.className = 'ui-overlay-mount'
    this.guardMount = document.createElement('div')
    this.guardMount.className = 'ui-guard-mount'
    this.guardMount.hidden = true
    this.shellRoot.append(stampsDefs, this.pageMount, this.overlayMount, this.guardMount)
    init.parent.append(this.shellRoot)

    this.graphicsGuard = new GraphicsGuardOverlay({
      container: this.guardMount,
      playSound: cue => this.services.playSound(cue),
      onRefresh: () => {
        if (this.state.settingsOpen) {
          this.renderOverlays()
          this.restoreSettingsInspector()
        }
      },
    })

    this.bindGlobalShellEvents()
    this.unsubQuality = graphicsQuality.subscribe(() => {
      if (this.state.settingsOpen) this.renderOverlays()
    })
  }

  register(descriptor: UIPageDescriptor): void {
    this.descriptors.set(descriptor.id, descriptor)
  }

  get activePageId(): UIPageId | undefined {
    return this.currentId
  }

  get isOutOfGame(): boolean {
    return this.currentDescriptor?.outOfGame ?? false
  }

  get sharedState(): Readonly<UISharedState> {
    return this.state
  }

  /** Choose and dynamically load a registered UI page by ID. */
  async open(
    pageId: UIPageId,
    sync?: {scenario?: Scenario, map?: MapId},
  ): Promise<void> {
    if (pageId==='multiplayer' && this.services.multiplayer?.getState().room?.mapBased) {
      if(this.currentId==='versus')return
      pageId='versus'
    }
    const descriptor = this.descriptors.get(pageId)
    if (!descriptor) throw new Error('未注册的 UI 页面：' + pageId)

    if (pageId === 'battle' && this.currentId === 'battle' && !sync) {
      return
    }

    if (sync?.scenario) this.state.scenario = sync.scenario
    if (sync?.map && (sync.map !== 'local' || this.state.localMap)) {
      this.state.selectedMap = sync.map === 'training' ? 'ashes' : sync.map
    }
    if (pageId === 'main-menu' && this.currentId && this.currentId !== 'main-menu' && !this.lockedMenuWeather) {
      this.state.mainMenuWeather = pickRandomMainMenuWeather(this.state.mainMenuWeather)
    }
    this.graphicsGuard.cancelAndRevertIfActive()
    this.state.guideOpen = false
    this.state.settingsOpen = false
    this.state.busy = false

    const token = this.interruptNavigation()
    const transition = this.transition = this.currentPage?.beginTransition?.(pageId, this.shellRoot)
    try {
      // Fetch the next page while the live outgoing scene is still visible.
      const [page] = await Promise.all([
        this.ensurePageInstance(descriptor),
        this.loadPageStyles(descriptor.styles),
        transition?.covered,
      ])
      if (token !== this.navToken) return
      for (const [path, link] of this.loadedStyles) link.disabled = !descriptor.styles.includes(path)
      await this.mountPage(descriptor, page)
      if (transition && token === this.navToken) await transition.reveal(page)
    } finally {
      if (transition && this.transition === transition) {
        transition.dispose()
        this.transition = undefined
      }
    }
  }

  private interruptNavigation(): number {
    this.transition?.dispose()
    this.transition = undefined
    return ++this.navToken
  }

  private async mountPage(descriptor: UIPageDescriptor, page: UIPage) {
    const pageId = descriptor.id
    if (pageId!=='main-menu' && (pageId!=='versus' || this.state.tavernLaunch==='match')) releaseDesk(this.services,true)
    // Unmount previous active page before mounting the next one
    if (this.currentPage) {
      const prevPage = this.currentPage
      const prevDef = this.currentDescriptor
      prevPage.unmount()
      if (prevDef && !prevDef.keepAlive) {
        prevPage.dispose()
        this.instances.delete(prevDef.id)
      }
    }

    this.pageMount.replaceChildren()
    this.renderOverlays()

    this.currentId = pageId
    this.currentDescriptor = descriptor
    this.currentPage = page

    // Apply the menu default once, before the hangar or room form reads
    // the selection. Direct training starts and restored seats own theirs.
    if (this.firstLobbyRace && (pageId === 'versus' || pageId === 'multiplayer')) {
      const lobby = this.services.multiplayer?.getState()
      if (!lobby?.room && !lobby?.matchmaking.ticket && !lobby?.matchmaking.proposal) {
        this.state.playerRace = this.firstLobbyRace
        this.services.onOutOfGameStateChange?.(this.state)
      }
      this.firstLobbyRace = undefined
    }

    this.shellRoot.hidden = !descriptor.outOfGame
    this.shellRoot.dataset.uiPage = pageId
    document.documentElement.classList.toggle('shell-active', descriptor.outOfGame)
    this.syncPageCursorTheme()
    this.services.onPageChange?.(pageId, descriptor.outOfGame)
    if (!page.deferMenuMusic) {
      this.services.syncMenuMusic?.(this.state.mainMenuWeather, descriptor.outOfGame, pageId === 'main-menu')
    }

    const ctx = this.createContext(pageId)
    await page.mount(this.pageMount, ctx)
    await page.whenReady?.()
  }

  whenCurrentPageReady(): Promise<void> {
    return this.currentPage?.whenReady?.() ?? Promise.resolve()
  }

  async whenCurrentPageSceneReady(): Promise<void> {
    await (this.currentPage?.whenSceneReady?.() ?? this.currentPage?.whenReady?.() ?? Promise.resolve())
  }

  /** Pauses and detaches active Out-of-Game page DOM & 3D scenes without disposing cached page instances. */
  suspendOutOfGamePages(): void {
    releaseDesk(this.services,true)
    this.interruptNavigation()
    this.graphicsGuard.cancelAndRevertIfActive()
    this.state.guideOpen = false
    this.state.settingsOpen = false
    this.state.busy = false
    if (this.currentPage && this.currentDescriptor?.outOfGame) {
      this.currentPage.unmount()
      this.currentPage = undefined
      this.currentId = undefined
      this.currentDescriptor = undefined
    }
    this.pageMount.replaceChildren()
    this.overlayMount.replaceChildren()
    this.shellRoot.hidden = true
  }

  /** Completely disposes and unregisters all Out-of-Game page instances & scenes before entering In-Game Battle. */
  unloadOutOfGamePages(): void {
    releaseDesk(this.services,true)
    this.interruptNavigation()
    this.graphicsGuard.cancelAndRevertIfActive()
    this.state.guideOpen = false
    this.state.settingsOpen = false
    this.state.busy = false
    if (this.currentPage && this.currentDescriptor?.outOfGame) {
      this.currentPage.unmount()
      this.currentPage = undefined
      this.currentId = undefined
      this.currentDescriptor = undefined
    }
    this.pageMount.replaceChildren()
    this.overlayMount.replaceChildren()
    this.shellRoot.hidden = true
    for (const [id, page] of [...this.instances.entries()]) {
      const def = this.descriptors.get(id)
      if (def?.outOfGame) {
        page.dispose()
        this.instances.delete(id)
      }
    }
  }

  /** Completely disposes and unregisters all In-Game page instances before returning to Out-of-Game. */
  unloadInGamePages(): void {
    this.interruptNavigation()
    if (this.currentPage && !this.currentDescriptor?.outOfGame) {
      this.currentPage.unmount()
      this.currentPage = undefined
      this.currentId = undefined
      this.currentDescriptor = undefined
    }
    this.pageMount.replaceChildren()
    for (const [id, page] of [...this.instances.entries()]) {
      const def = this.descriptors.get(id)
      if (def && !def.outOfGame) {
        page.dispose()
        this.instances.delete(id)
      }
    }
  }

  patchState(patch: Partial<UISharedState>): void {
    if (patch.playerRace !== undefined) this.firstLobbyRace = undefined
    const prevWeather = this.state.mainMenuWeather
    const prevWarmKey = `${this.state.selectedMap}|${this.state.scenario}|${this.state.rosterMode}|${this.state.playerRace}|${this.state.aiRace}|${this.state.skinMode}|${this.state.voiceLang}`
    Object.assign(this.state, patch)
    this.syncPageCursorTheme()
    if (this.state.mainMenuWeather !== prevWeather && this.currentDescriptor && !this.currentPage?.deferMenuMusic) {
      this.services.syncMenuMusic?.(this.state.mainMenuWeather, this.isOutOfGame, this.currentId === 'main-menu')
    }
    const nextWarmKey = `${this.state.selectedMap}|${this.state.scenario}|${this.state.rosterMode}|${this.state.playerRace}|${this.state.aiRace}|${this.state.skinMode}|${this.state.voiceLang}`
    if (this.isOutOfGame && nextWarmKey !== prevWarmKey) {
      this.services.onOutOfGameStateChange?.(this.state)
    }
    this.renderOverlays()
    if (this.currentPage && this.currentId) {
      this.currentPage.onStateChange?.(this.createContext(this.currentId))
    }
  }

  syncLocalMap(local: LocalMapSummary): void {
    this.patchState({
      localMap: local,
      lobbyNotice: local.summary,
      lobbyError: false,
    })
  }

  syncPrefs(
    skinMode: SkinMode,
    voiceLang: VoiceLang,
    scenario?: Scenario,
    rosterMode?: RosterMode,
    playerRace?: RaceId,
    aiRace?: RaceId,
    hotkeyPreset?: HotkeyPreset,
  ): void {
    const patch: Partial<UISharedState> = {skinMode, voiceLang}
    if (scenario) patch.scenario = scenario
    if (rosterMode) patch.rosterMode = rosterMode
    if (playerRace) patch.playerRace = playerRace
    if (aiRace) patch.aiRace = aiRace
    if (hotkeyPreset) patch.hotkeyPreset = hotkeyPreset
    this.patchState(patch)
  }

  tick(now: number, dt: number, hudView?: ConsoleView): void {
    this.currentPage?.tick?.(now, dt, hudView)
  }

  resize(): void {
    this.currentPage?.resize?.()
  }

  dispose(): void {
    releaseDesk(this.services,true)
    this.interruptNavigation()
    this.unsubQuality()
    this.graphicsGuard.dispose()
    this.currentPage?.unmount()
    for (const page of this.instances.values()) {
      page.dispose()
    }
    this.instances.clear()
    document.documentElement.classList.remove('shell-active')
    this.abort.abort()
    this.shellRoot.remove()
  }

  private syncPageCursorTheme(): void {
    if (this.currentId === 'multiplayer') {
      syncV19CursorTheme(this.state.playerRace)
    } else if (this.currentId === 'campaign') {
      syncV19CursorTheme(this.state.campaignRace)
    } else if (this.currentId === 'main-menu' || this.currentId === 'versus') {
      syncV19CursorTheme('lobby')
    }
  }

  private createContext(pageId: UIPageId): UIPageContext {
    return {
      pageId,
      state: this.state,
      services: this.services,
      navigate: target => this.open(target),
      patchState: patch => this.patchState(patch),
      toggleGuide: force => {
        const next = force ?? !this.state.guideOpen
        this.services.playSound(next ? 'popup' : 'close')
        this.patchState({guideOpen: next, ...(next ? {settingsOpen: false} : {})})
      },
      toggleSettings: force => {
        const next = force ?? !this.state.settingsOpen
        this.services.playSound(next ? 'popup' : 'close')
        this.patchState({settingsOpen: next, ...(next ? {guideOpen: false} : {})})
      },
    }
  }

  private async ensurePageInstance(descriptor: UIPageDescriptor): Promise<UIPage> {
    const cached = this.instances.get(descriptor.id)
    if (cached) return cached
    if (!this.services.chunkLoader.loadModule) {
      throw new Error('ChunkLoaderPort 未实现 loadModule，无法按需加载 UI 页面 ' + descriptor.id)
    }
    const mod = await this.services.chunkLoader.loadModule<UIPageModule>(descriptor.modulePath)
    const factory = resolvePageFactory(mod)
    const instance = factory()
    this.instances.set(descriptor.id, instance)
    return instance
  }

  private async loadPageStyles(wantedStyles: readonly string[]): Promise<void> {
    const loader = this.services.chunkLoader.loadStyle
    if (!loader) return
    await Promise.all(wantedStyles.map(async stylePath => {
      if (this.loadedStyles.has(stylePath)) return
      const link = await loader(stylePath)
      this.loadedStyles.set(stylePath, link)
    }))
  }

  private updateSettingsInspector(helpKey?: string): void {
    if (!helpKey || helpKey === this.activeHelpKey) return
    const spec = SETTINGS_HELP_MAP[helpKey]
    if (!spec) return
    this.activeHelpKey = helpKey
    const box = this.overlayMount.querySelector<HTMLElement>('#settings-inspector-card')
    if (box) box.innerHTML = renderInspectorContent(spec)
  }

  private restoreSettingsInspector(): void {
    if (!this.activeHelpKey) return
    const spec = SETTINGS_HELP_MAP[this.activeHelpKey]
    const box = this.overlayMount.querySelector<HTMLElement>('#settings-inspector-card')
    if (spec && box) box.innerHTML = renderInspectorContent(spec)
  }

  private renderOverlays(): void {
    if (!this.state.settingsOpen) this.activeHelpKey = ''
    this.overlayMount.innerHTML =
      renderSettingsModal(
        this.state.settingsOpen,
        this.state.hotkeyPreset,
        this.state.voiceLang,
        this.services.isMuted(),
        this.state.assetLoadMode,
        this.state.settingsOpen ? this.services.getCacheStatus?.() : undefined,
        this.state.settingsOpen ? graphicsQuality.snapshot() : undefined,
        this.state.settingsTab,
        this.services.uiAudio?.level,
      ) +
      renderGuideModal(this.state.guideOpen, this.state.hotkeyPreset, this.state.rosterMode)
    if (this.state.settingsOpen) this.restoreSettingsInspector()
  }

  private bindGlobalShellEvents(): void {
    const opts = {signal: this.abort.signal}

    this.shellRoot.addEventListener('pointerover', e => {
      const target = e.target as Element
      const helpRow = target.closest<HTMLElement>('[data-setting-help]')
      if (helpRow) this.updateSettingsInspector(helpRow.dataset.settingHelp)
      if (!this.state.busy && isUiHover(e)) this.services.playSound('hover')
    }, opts)

    this.shellRoot.addEventListener('focusin', e => {
      const helpRow = (e.target as Element).closest<HTMLElement>('[data-setting-help]')
      if (helpRow) this.updateSettingsInspector(helpRow.dataset.settingHelp)
    }, opts)

    this.shellRoot.addEventListener('change', e => {
      const sel = (e.target as Element).closest<HTMLSelectElement>('select[data-ui-cmd]')
      if (!sel || this.state.busy) return
      if (sel.dataset.uiCmd === 'set-graphics-resolution') {
        const parsed = parseResolutionId(sel.value)
        if (!parsed) return
        this.graphicsGuard.requestChange({
          kind: 'override',
          key: 'resolution',
          value: `${parsed.width}x${parsed.height}`,
        })
      }
    }, opts)

    this.shellRoot.addEventListener('click', e => {
      const target = e.target as Element
      if (target.closest('.ui-guard-mount')) return
      if (target.classList.contains('shell-guide-backdrop') && !this.state.busy) {
        this.graphicsGuard.cancelAndRevertIfActive()
        this.services.playSound('close')
        this.patchState({guideOpen: false, settingsOpen: false})
        return
      }
      const btn = target.closest<HTMLButtonElement>('button:not(:disabled)')
      if (!btn || this.state.busy) return

      const navTarget = btn.dataset.uiNav as UIPageId | undefined
      if (navTarget && this.descriptors.has(navTarget)) {
        if (navTarget !== this.currentId) {
          const st=this.services.multiplayer?.getState()
          // Both these pages own an acceptance card. Don't strand a live
          // queue on a campaign or preparation page without a response path.
          if ((st?.matchmaking.ticket || st?.matchmaking.proposal) && navTarget!=='main-menu' && navTarget!=='multiplayer') {
            this.services.playSound('nav')
            void this.open('main-menu')
            return
          }
          if (navTarget==='versus') this.state.tavernLaunch=st?.room?'room':'solo'
          this.services.playSound('nav')
          void this.open(navTarget)
        }
        return
      }

      const cmd = btn.dataset.uiCmd
      if (cmd === 'toggle-guide') {
        const next = !this.state.guideOpen
        this.services.playSound(next ? 'popup' : 'close')
        this.patchState({guideOpen: next, ...(next ? {settingsOpen: false} : {})})
        return
      }
      if (cmd === 'toggle-settings') {
        const next = !this.state.settingsOpen
        if (!next) this.graphicsGuard.cancelAndRevertIfActive()
        this.services.playSound(next ? 'popup' : 'close')
        this.patchState({settingsOpen: next, ...(next ? {guideOpen: false} : {})})
        return
      }
      if (cmd === 'set-settings-tab') {
        const raw = btn.dataset.tab
        const nextTab: SettingsTabId =
          raw === 'controls' || raw === 'audio' || raw === 'storage' ? raw : 'graphics'
        if (nextTab !== this.state.settingsTab) {
          this.activeHelpKey = ''
          this.services.playSound('tab')
          this.patchState({settingsTab: nextTab})
        }
        return
      }
      if (cmd === 'set-graphics-quality') {
        const raw = btn.dataset.quality
        if (isGraphicsQualityMode(raw)) this.graphicsGuard.requestChange({kind: 'mode', mode: raw})
        return
      }
      if (cmd === 'set-graphics-override') {
        const key = btn.dataset.key
        const val = btn.dataset.val
        if (key === 'shadows' || key === 'lowVram' || key === 'weatherLite') {
          this.graphicsGuard.requestChange({kind: 'override', key, value: val === 'true'})
        } else if (key === 'postDetail') {
          this.graphicsGuard.requestChange({kind: 'override', key: 'postDetail', value: val === '0' ? 0 : 1})
        }
        return
      }
      if (cmd === 'reset-graphics-default' || cmd === 'reset-graphics-overrides') {
        this.graphicsGuard.requestChange({kind: 'mode', mode: 'auto'})
        return
      }
      if (cmd === 'set-ui-volume') {
        const level = btn.dataset.level
        if (!isUiLevel(level)) return
        this.services.uiAudio.setLevel(level)
        this.services.playSound('click')
        this.renderOverlays()
        return
      }
      if (cmd === 'set-mute') {
        const wantMuted = btn.dataset.muted === 'true'
        if (wantMuted !== this.services.isMuted()) {
          this.services.toggleMute()
        }
        this.services.playSound('click')
        this.renderOverlays()
        this.restoreSettingsInspector()
        if (this.currentPage && this.currentId) {
          this.currentPage.onStateChange?.(this.createContext(this.currentId))
        }
        return
      }
      if (cmd === 'set-voice-lang') {
        const nextLang: VoiceLang = btn.dataset.lang === 'zh' ? 'zh' : 'en'
        if (nextLang !== this.state.voiceLang) {
          this.services.setVoiceLang(nextLang)
          this.patchState({voiceLang: nextLang})
          this.restoreSettingsInspector()
        }
        this.services.playSound('click')
        return
      }
      if (cmd === 'set-hotkey-preset') {
        const nextPreset: HotkeyPreset = btn.dataset.preset === 'standard' ? 'standard' : 'grid'
        this.services.setHotkeyPreset(nextPreset)
        this.services.playSound('click')
        this.patchState({hotkeyPreset: nextPreset})
        return
      }
      if (cmd === 'set-asset-load-mode') {
        const nextMode: AssetLoadPolicy = btn.dataset.loadMode === 'full' ? 'full' : 'stream'
        this.services.setAssetLoadMode?.(nextMode)
        this.services.playSound('click')
        this.patchState({assetLoadMode: nextMode})
        return
      }
      if (cmd === 'cache-full-client') {
        this.services.playSound('click')
        this.services.requestFullClientCache?.()
        this.renderOverlays()
        return
      }
      if (cmd === 'toggle-voice-lang') {
        const nextLang: VoiceLang = this.state.voiceLang === 'zh' ? 'en' : 'zh'
        this.services.setVoiceLang(nextLang)
        this.services.playSound('click')
        this.patchState({voiceLang: nextLang})
        return
      }
      if (cmd === 'toggle-mute') {
        this.services.toggleMute()
        this.services.playSound('click')
        this.renderOverlays()
        if (this.currentPage && this.currentId) {
          this.currentPage.onStateChange?.(this.createContext(this.currentId))
        }
      }
    }, opts)

    window.addEventListener('keydown', e => {
      if (!this.isOutOfGame || e.isComposing) return
      if (e.key === 'Escape') {
        if (this.graphicsGuard.cancelAndRevertIfActive()) {
          e.preventDefault()
          this.services.playSound('close')
          return
        }
        if (this.state.settingsOpen || this.state.guideOpen) {
          e.preventDefault()
          this.services.playSound('close')
          this.patchState({guideOpen: false, settingsOpen: false})
        } else if (this.currentId && this.currentId !== 'main-menu' && !this.state.busy) {
          e.preventDefault()
          this.services.playSound('nav')
          void this.open('main-menu')
        }
      }
    }, opts)
  }
}
