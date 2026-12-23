// Lightweight out-of-game WebGPU/WebGL2 renderer + Versus Lobby hangar turntable host.
// Shares its WebGPURenderer instance cleanly with Stage once a battle starts.
import * as T from 'three'
import {LobbyHangar} from './lobby-hangar.mjs'
import {createStageRenderer} from './renderer.mjs'

export class OutOfGameHangarHost {
  static async create(canvas, chunkLoader) {
    const renderer = await createStageRenderer(canvas, {antialias: true, alpha: false})
    return new OutOfGameHangarHost(canvas, chunkLoader, renderer)
  }

  constructor(canvas, chunkLoader, renderer) {
    this.canvas = canvas
    this.renderer = renderer || new T.WebGLRenderer({canvas, antialias: true, alpha: false})
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = T.PCFShadowMap
    this.hangar = new LobbyHangar(chunkLoader)
    this.transferred = false
    this.resize()
  }

  resize() {
    if (this.transferred) return
    const width = Math.max(1, this.canvas.clientWidth || window.innerWidth || 1280)
    const height = Math.max(1, this.canvas.clientHeight || window.innerHeight || 800)
    const ratio = Math.min(1.75, window.devicePixelRatio || 1, 2400 / width)
    this.renderer.setPixelRatio(ratio)
    this.renderer.setSize(width, height, false)
  }

  draw(args) {
    if (this.transferred) return
    this.hangar.draw(this.renderer, args)
  }

  prepareRace(playerRace) {
    if (this.transferred || !this.hangar) return Promise.resolve()
    return this.hangar.prepareRace(this.renderer, playerRace)
  }

  takeHangar() {
    const h = this.hangar
    this.hangar = null
    return h
  }

  takeRenderer() {
    this.transferred = true
    this.hangar?.dispose()
    this.hangar = null
    return this.renderer
  }

  dispose() {
    this.hangar?.dispose()
    this.hangar = null
    if (!this.transferred) {
      this.renderer.dispose()
    }
  }
}
