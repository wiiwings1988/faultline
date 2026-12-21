import type {ChunkLoaderPort} from '../../../../../application/contracts.ts'
import {v19UiArt} from '../../../shared/v19-art.ts'
import type {MainMenuWeather} from '../../../types.ts'

const SCENE_PACK_ID = 'presentation/ui/pages/main-menu/scene/packs/faultline-03-diorama.js'

export type MainMenuSceneFrameArgs = {
  weather: MainMenuWeather
  closeup: boolean
  panYaw: number
  pointerX: number
  pointerY: number
  now: number
}

type ScenePackInstance = {
  resetClock?(): void
  draw(args: MainMenuSceneFrameArgs & {width: number, height: number}): void
  dispose(): void
}

type ScenePackModule = {
  createMainMenuBattlefieldScene?: (gl: HTMLCanvasElement, fx: HTMLCanvasElement) => Promise<ScenePackInstance>
  default?: {
    createMainMenuBattlefieldScene?: (gl: HTMLCanvasElement, fx: HTMLCanvasElement) => Promise<ScenePackInstance>
  }
}

/**
 * Dedicated background scene host owned exclusively by `MainMenuPage`.
 * Mounts stacked WebGL2 + 2D FX canvases inside the Main Menu page container,
 * loads the unmodified Firebat-Field-v2 / Environment-03 two-army scene on demand,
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

  constructor(chunkLoader: ChunkLoaderPort) {
    const root = document.createElement('div')
    root.className = 'main-menu-scene-stage'
    root.setAttribute('aria-hidden', 'true')
    root.style.background = `#080c10 url(${v19UiArt.loadingMain}) center 42% / cover no-repeat`

    const glCanvas = document.createElement('canvas')
    glCanvas.className = 'main-menu-scene-gl'
    const fxCanvas = document.createElement('canvas')
    fxCanvas.className = 'main-menu-scene-fx'
    root.append(glCanvas, fxCanvas)

    this.element = root
    this.glCanvas = glCanvas
    this.fxCanvas = fxCanvas

    if (chunkLoader.loadModule) {
      this.loading = true
      this.ready = chunkLoader.loadModule<ScenePackModule>(SCENE_PACK_ID)
        .then(mod => {
          const factory = mod?.createMainMenuBattlefieldScene ?? mod?.default?.createMainMenuBattlefieldScene
          if (!factory || this.disposed) return null
          return factory(this.glCanvas, this.fxCanvas)
        })
        .then(inst => {
          if (this.disposed) {
            inst?.dispose()
            return
          }
          this.instance = inst
          this.loading = false
        })
        .catch(err => {
          console.error('Main menu scene pack failed to load:', err)
          this.failed = true
          this.loading = false
        })
    } else {
      this.ready = Promise.resolve()
    }
  }

  attach(container: HTMLElement): void {
    if (this.disposed) return
    this.active = true
    this.element.hidden = false
    this.instance?.resetClock?.()
    if (this.element.parentElement !== container) {
      container.prepend(this.element)
    }
  }

  pauseAndDetach(): void {
    this.active = false
    this.element.hidden = true
    this.element.remove()
  }

  tick(args: MainMenuSceneFrameArgs): void {
    if (!this.active || this.disposed || this.loading || this.failed || !this.instance) return
    const rect = this.element.getBoundingClientRect()
    const width = Math.max(1, rect.width || window.innerWidth || 1280)
    const height = Math.max(1, rect.height || window.innerHeight || 720)
    this.instance.draw({
      width,
      height,
      ...args,
    })
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.active = false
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
