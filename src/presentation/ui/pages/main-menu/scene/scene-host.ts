import type {
  ChunkLoaderPort,
  MenuBattleAudioFrame,
  MenuBattleCueKind,
  MenuDefenseSessionHandlers,
  MenuDefenseSessionPort,
} from '../../../../../application/contracts.ts'
import type {MainMenuWeather} from '../../../types.ts'
import {graphicsQuality, type GraphicsQualityProfile} from '../../../../quality.ts'

const SCENE_PACK_ID = 'presentation/ui/pages/main-menu/scene/packs/faultline-03-diorama.js'
const DEFENSE_DIRECTOR_ID = 'presentation/stage/main-menu-defense.js'

export type MainMenuSceneFrameArgs = {
  weather: MainMenuWeather
  closeup: boolean
  panYaw: number
  pointerX: number
  pointerY: number
  now: number
}

type ScenePackInstance = {
  whenDefenseReady?(): Promise<void>
  resetClock?(): void
  setPaused?(paused: boolean): void
  draw(args: MainMenuSceneFrameArgs & {width: number, height: number, quality?: GraphicsQualityProfile}): void
  dispose(): void
}

type CreateMenuDefenseSession = (handlers: MenuDefenseSessionHandlers) => Promise<MenuDefenseSessionPort>

type DefenseDirectorFactory = (args: {
  gl: WebGL2RenderingContext
  glCanvas: HTMLCanvasElement
  battle3: unknown
  chunkLoader: ChunkLoaderPort
  createMenuDefenseSession?: CreateMenuDefenseSession
  initialWeather?: MainMenuWeather
  emitBattleCue?: (kind: MenuBattleCueKind, pan: number) => void
  isDisposed?: () => boolean
}) => Promise<unknown>

type DefenseDirectorModule = {
  createMainMenuDefenseDirector?: DefenseDirectorFactory
  default?: {
    createMainMenuDefenseDirector?: DefenseDirectorFactory
  }
}

type ScenePackOptions = {
  createDefenseDirector?: DefenseDirectorFactory
  chunkLoader?: ChunkLoaderPort
  createMenuDefenseSession?: CreateMenuDefenseSession
  initialWeather?: MainMenuWeather
  onFirstTerrainFrame?: () => void
  onFirstFullFrame?: () => void
  onAudioFrame?: (frame: MenuBattleAudioFrame) => void
  emitBattleCue?: (kind: MenuBattleCueKind, pan: number) => void
}

type ScenePackModule = {
  createMainMenuBattlefieldScene?: (gl: HTMLCanvasElement, fx: HTMLCanvasElement, options?: ScenePackOptions) => Promise<ScenePackInstance>
  default?: {
    createMainMenuBattlefieldScene?: (gl: HTMLCanvasElement, fx: HTMLCanvasElement, options?: ScenePackOptions) => Promise<ScenePackInstance>
  }
}

/**
 * Dedicated background scene host owned exclusively by `MainMenuPage`.
 * Mounts stacked WebGL2 + 2D FX canvases inside the Main Menu page container,
 * loads the Environment-03.3 uphill-ramp peninsula + formal Terran vs Zerg defense scene on demand,
 * and pauses cleanly with zero GPU overhead whenever Main Menu unmounts.
 */
export class MainMenuSceneHost {
  readonly element: HTMLElement
  readonly ready: Promise<void>
  private readonly glCanvas: HTMLCanvasElement
  private readonly fxCanvas: HTMLCanvasElement
  private instance: ScenePackInstance | null = null
  private loading = false
  private failed = false
  private active = false
  private disposed = false
  private cachedWidth = 0
  private cachedHeight = 0
  private lastTickAt = 0
  private resizeObserver: ResizeObserver | null = null
  private readonly onWindowResize = () => { this.measureSize() }

  private measureSize(): void {
    const rect = this.element.getBoundingClientRect()
    this.cachedWidth = Math.max(1, rect.width || window.innerWidth || 1280)
    this.cachedHeight = Math.max(1, rect.height || window.innerHeight || 720)
  }

  constructor(
    chunkLoader: ChunkLoaderPort,
    createMenuDefenseSession?: CreateMenuDefenseSession,
    initialWeather: MainMenuWeather = 'rain',
    onAudioFrame?: (frame: MenuBattleAudioFrame) => void,
    emitBattleCue?: (kind: MenuBattleCueKind, pan: number) => void,
  ) {
    const root = document.createElement('div')
    root.className = 'main-menu-scene-stage'
    root.dataset.ready = 'false'
    root.setAttribute('aria-hidden', 'true')
    root.style.background = '#080c10'

    const glCanvas = document.createElement('canvas')
    glCanvas.className = 'main-menu-scene-gl'
    const fxCanvas = document.createElement('canvas')
    fxCanvas.className = 'main-menu-scene-fx'
    root.append(glCanvas, fxCanvas)

    this.element = root
    this.glCanvas = glCanvas
    this.fxCanvas = fxCanvas

    const revealStage = () => {
      if (this.disposed || root.dataset.ready === 'true') return
      requestAnimationFrame(() => {
        if (!this.disposed) root.dataset.ready = 'true'
      })
    }

    if (chunkLoader.loadModule) {
      const loadMod = chunkLoader.loadModule.bind(chunkLoader)
      this.loading = true
      this.ready = Promise.all([
        loadMod<ScenePackModule>(SCENE_PACK_ID),
        loadMod<DefenseDirectorModule>(DEFENSE_DIRECTOR_ID),
      ])
        .then(([mod, defMod]) => {
          const factory = mod?.createMainMenuBattlefieldScene ?? mod?.default?.createMainMenuBattlefieldScene
          const createDefenseDirector =
            defMod?.createMainMenuDefenseDirector ?? defMod?.default?.createMainMenuDefenseDirector
          if (!factory || this.disposed) return null
          return factory(this.glCanvas, this.fxCanvas, {
            createDefenseDirector,
            chunkLoader,
            createMenuDefenseSession,
            initialWeather,
            onFirstFullFrame: revealStage,
            onAudioFrame,
            emitBattleCue,
          })
        })
        .then(async inst => {
          if (this.disposed) {
            inst?.dispose()
            return
          }
          this.instance = inst
          this.instance?.setPaused?.(!this.active)
          this.loading = false
          await inst?.whenDefenseReady?.()
        })
        .catch(err => {
          console.error('Main menu scene pack failed to load:', err)
          this.failed = true
          this.loading = false
          revealStage()
        })
    } else {
      root.dataset.ready = 'true'
      this.ready = Promise.resolve()
    }
  }

  attach(container: HTMLElement): void {
    if (this.disposed) return
    this.active = true
    this.lastTickAt = 0
    graphicsQuality.resetWatchdog(4200)
    this.element.hidden = false
    this.instance?.setPaused?.(false)
    this.instance?.resetClock?.()
    if (this.element.parentElement !== container) {
      container.prepend(this.element)
    }
    this.measureSize()
    window.addEventListener('resize', this.onWindowResize)
    if (!this.resizeObserver && typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.measureSize())
      this.resizeObserver.observe(this.element)
    }
  }

  pauseAndDetach(): void {
    this.active = false
    this.lastTickAt = 0
    window.removeEventListener('resize', this.onWindowResize)
    this.resizeObserver?.disconnect()
    this.resizeObserver = null
    this.instance?.setPaused?.(true)
    this.element.hidden = true
    this.element.remove()
  }

  tick(args: MainMenuSceneFrameArgs): void {
    if (!this.active || this.disposed || this.loading || this.failed || !this.instance) return
    if (this.cachedWidth <= 0 || this.cachedHeight <= 0) this.measureSize()
    if (this.lastTickAt > 0 && args.now > this.lastTickAt) {
      graphicsQuality.recordFrame(args.now - this.lastTickAt, this.element.dataset.ready === 'true', false)
    }
    this.lastTickAt = args.now
    this.instance.draw({
      width: this.cachedWidth,
      height: this.cachedHeight,
      quality: graphicsQuality.profile,
      ...args,
    })
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.active = false
    window.removeEventListener('resize', this.onWindowResize)
    this.resizeObserver?.disconnect()
    this.resizeObserver = null
    this.instance?.dispose()
    this.instance = null
    try {
      const gl = this.glCanvas.getContext('webgl2') ?? this.glCanvas.getContext('webgl')
      gl?.getExtension('WEBGL_lose_context')?.loseContext()
    } catch { /* ignore context teardown error */ }
    this.glCanvas.width = 0
    this.glCanvas.height = 0
    this.fxCanvas.width = 0
    this.fxCanvas.height = 0
    this.element.remove()
  }
}
