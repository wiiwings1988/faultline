import type {
  ChunkLoaderPort,
  MenuBattleAudioFrame,
  MenuBattleCueKind,
  MenuDefenseSessionHandlers,
  MenuDefenseSessionPort,
} from '../../../../../application/contracts.ts'
import type {MainMenuWeather} from '../../../types.ts'
import {graphicsQuality, type GraphicsQualityProfile} from '../../../../quality.ts'

export const SCENE_PACK_ID = 'presentation/ui/pages/main-menu/scene/packs/faultline-03-diorama.js'
const DEFENSE_DIRECTOR_ID = 'presentation/stage/main-menu-defense.js'

export type MainMenuSceneFrameArgs = {
  weather: MainMenuWeather
  closeup: boolean
  panYaw: number
  pointerX: number
  pointerY: number
  now: number
  tableView?: {scale: number, pitch: number}
}

type ScenePackInstance = {
  whenDefenseReady?(): Promise<void>
  resetClock?(): void
  setPaused?(paused: boolean): void
  draw(args: MainMenuSceneFrameArgs & {width: number, height: number, quality?: GraphicsQualityProfile}): void
  dispose(): void
}

type CreateMenuDefenseSession = (handlers: MenuDefenseSessionHandlers, attackFaction?: 'undead') => Promise<MenuDefenseSessionPort>

type DefenseDirectorFactory = (args: {
  attackFaction?: 'undead'
  gl: WebGL2RenderingContext
  glCanvas: HTMLCanvasElement
  battle3: unknown
  chunkLoader: ChunkLoaderPort
  createMenuDefenseSession?: CreateMenuDefenseSession
  initialWeather?: MainMenuWeather
  emitBattleCue?: (kind: MenuBattleCueKind, pan: number) => void
  isDisposed?: () => boolean
}) => Promise<{releaseActorsSlice?(): boolean} | null>

type CreepLoader = () => Promise<Record<string, HTMLImageElement>>

type DefenseDirectorModule = {
  loadCreepImages: CreepLoader
  createMainMenuDefenseDirector?: DefenseDirectorFactory
  default?: {
    createMainMenuDefenseDirector?: DefenseDirectorFactory
  }
}

type ScenePackOptions = {
  loadCreepImages?: CreepLoader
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
 * Common battlefield for the opening and the original menu.
 * Mounts stacked WebGL2 + 2D FX canvases inside the Main Menu page container,
 * loads the Environment-03.3 peninsula and a dedicated combat simulation,
 * and pauses cleanly with zero GPU overhead whenever Main Menu unmounts.
 */
export class MainMenuSceneHost {
  readonly element: HTMLElement
  readonly ready: Promise<void>
  private resolveFirstFrame!: () => void
  /** Resolves on the first presented frame or on teardown / failure.
   * Unlike ready, this does not fire while a successfully preloaded host is detached. */
  readonly firstFrame = new Promise<void>(resolve => { this.resolveFirstFrame = resolve })
  private readonly glCanvas: HTMLCanvasElement
  private readonly fxCanvas: HTMLCanvasElement
  private instance: ScenePackInstance | null = null
  private releaseActors?: () => boolean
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
    // A pullback transforms the entire layer. Keep its render size independent
    // of the transformed bounding box, including during window resizes.
    this.cachedWidth = Math.max(1, this.element.clientWidth || window.innerWidth || 1280)
    this.cachedHeight = Math.max(1, this.element.clientHeight || window.innerHeight || 720)
  }

  constructor(
    chunkLoader: ChunkLoaderPort,
    createMenuDefenseSession?: CreateMenuDefenseSession,
    initialWeather: MainMenuWeather = 'rain',
    onAudioFrame?: (frame: MenuBattleAudioFrame) => void,
    emitBattleCue?: (kind: MenuBattleCueKind, pan: number) => void,
    options: {attackFaction?: 'undead', onFailure?: (error: unknown) => void} = {},
  ) {
    const root = document.createElement('div')
    root.className = 'main-menu-scene-stage'
    root.dataset.ready = 'false'
    root.setAttribute('aria-hidden', 'true')
    root.style.backgroundColor = '#000'

    const glCanvas = document.createElement('canvas')
    glCanvas.className = 'main-menu-scene-gl'
    const fxCanvas = document.createElement('canvas')
    fxCanvas.className = 'main-menu-scene-fx'
    root.append(glCanvas, fxCanvas)

    this.element = root
    this.glCanvas = glCanvas
    this.fxCanvas = fxCanvas
    glCanvas.addEventListener('webglcontextlost', () => {
      if (this.disposed) return
      this.failed = true
      this.resolveFirstFrame()
      options.onFailure?.(new Error('开场战场图形上下文丢失'))
    })

    const revealStage = () => {
      if (this.disposed || root.dataset.ready === 'true') return
      requestAnimationFrame(() => {
        if (this.disposed) return
        root.dataset.ready = 'true'
        this.resolveFirstFrame()
        if (this.active) this.instance?.setPaused?.(false)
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
          if (this.disposed) return null
          if (!factory || !createDefenseDirector) throw new Error('主菜单战场模块不可用')
          const {attackFaction} = options
          return factory(this.glCanvas, this.fxCanvas, {
            loadCreepImages: attackFaction === 'undead' ? undefined : defMod.loadCreepImages,
            createDefenseDirector: args => createDefenseDirector({...args, attackFaction})
              .then(director => {
                if (!this.disposed) this.releaseActors = director?.releaseActorsSlice?.bind(director)
                return director
              })
              .catch(error => {
                if (!this.disposed) options.onFailure?.(error)
                throw error
              }),
            chunkLoader,
            createMenuDefenseSession: createMenuDefenseSession && (async handlers => {
              const session = await createMenuDefenseSession({
                ...handlers,
                error: message => {
                  handlers.error?.(message)
                  if (!this.disposed) options.onFailure?.(message)
                },
              }, attackFaction).catch(error => {
                if (!this.disposed) options.onFailure?.(error)
                throw error
              })
              if (this.disposed) session.dispose()
              return session
            }),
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
          // Preload the meshes and render the mining base while the
          // simulation waits for revealStage, even on very slow devices.
          this.instance?.setPaused?.(true)
          this.loading = false
          await inst?.whenDefenseReady?.()
        })
        .catch(err => {
          if (this.disposed) return
          console.error('Main menu scene pack failed to load:', err)
          this.failed = true
          this.loading = false
          options.onFailure?.(err)
          revealStage()
        })
    } else {
      root.dataset.ready = 'true'
      this.resolveFirstFrame()
      this.ready = Promise.resolve()
    }
  }

  attach(container: HTMLElement): void {
    if (this.disposed) return
    this.active = true
    this.lastTickAt = 0
    graphicsQuality.resetWatchdog(4200)
    this.element.hidden = false
    this.instance?.setPaused?.(this.element.dataset.ready !== 'true')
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

  releaseDetachedActors(): boolean {
    return this.active || this.disposed || (this.releaseActors?.() ?? true)
  }

  tick(args: MainMenuSceneFrameArgs): void {
    if (!this.active || this.disposed || this.loading || this.failed || !this.instance) return
    if (this.cachedWidth <= 0 || this.cachedHeight <= 0) this.measureSize()
    if (!args.tableView && this.lastTickAt > 0 && args.now > this.lastTickAt) {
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
    this.resolveFirstFrame()
    this.active = false
    window.removeEventListener('resize', this.onWindowResize)
    this.resizeObserver?.disconnect()
    this.resizeObserver = null
    this.instance?.dispose()
    this.releaseActors = undefined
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
