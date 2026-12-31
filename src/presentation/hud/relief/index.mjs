import {Mesh, OrthographicCamera, Scene, Texture, WebGLRenderer} from 'three'
import {makeRelief, reliefPieces} from './geometry.mjs'
import {surface} from './surface.mjs'
import {dieFor, headerLayout} from './layout.mjs'
import {layout as project} from './projection.mjs'
import {composeDeck} from './compose.mjs'
import {windowStyles} from './windows.mjs'
import {loadPlate} from './plates.mjs'

async function decode(url) {
  const image = new Image()
  image.src = url
  await image.decode()
  return image
}

function pixels(image, die, field) {
  if (image.width !== die.width || image.height !== die.height || field.length !== die.width * die.height / 8) {
    throw Error('HUD 21 asset size mismatch: ' + die.asset)
  }
  const canvas = document.createElement('canvas')
  canvas.width = image.width
  canvas.height = image.height
  const ctx = canvas.getContext('2d')
  ctx.drawImage(image, 0, 0)
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height)
  canvas.width = canvas.height = 0
  return new Uint32Array(data.data.buffer, data.data.byteOffset, data.data.length / 4)
}

function texture(image) {
  const atlas = new Texture(image)
  atlas.flipY = false
  atlas.needsUpdate = true
  return atlas
}

// Rasterize just the changing part, once for a viewport / panel mode.
// The GPU keeps the original UVs of the left and right sculptures.
function buildStrip(theme, fit, limit) {
  const [west, east] = fit.runs
  const width = Math.min(limit, Math.ceil(east[0] + fit.extra - west[1]))
  const data = composeDeck(theme.pixels, theme.rail, theme.die, fit, width, true)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = data.height
  const bytes = new Uint8ClampedArray(data.pixels.buffer)
  canvas.getContext('2d').putImageData(new ImageData(bytes, width, data.height), 0, 0)
  return {canvas, field: data.field, width}
}

function disposeTheme(theme) {
  if (!theme.material) return
  theme.material.uniforms.uPlate.value.dispose()
  theme.material.dispose()
}

function viewport(host, race) {
  const screenW = innerWidth, screenH = innerHeight
  const header = headerLayout(race, screenW)
  for (const [name, value] of Object.entries(header)) {
    host.style.setProperty('--helm-' + name, value + 'px')
  }
  return {screenW, screenH, ...header}
}

// One transparent, input-free HUD layer for both bezels. Does not resize,
// clear or change the stage's render targets, camera or visibility pass.
// The owning Hud ticks it; no second animation loop or wall clock.
export class Relief {
  themes = new Map()
  shapes = new Map()
  signature = ''
  windowKey = ''
  lastTime = -1
  lastPulse = -1
  failed = false
  lost = false

  constructor(host) {
    this.host = host
    this.canvas = document.createElement('canvas')
    this.canvas.className = 'hud-relief'
    this.canvas.setAttribute('aria-hidden', 'true')
    host.prepend(this.canvas)
  }

  prepare(race) {
    const die = dieFor(race)
    const key = die.asset
    if (this.themes.has(key)) return this.themes.get(key).ready
    const theme = {die}
    this.themes.set(key, theme)
    theme.ready = (async () => {
      const {color, field, rail, railField} = await loadPlate[key]()
      if (this.disposed) return
      const [image, trim] = await Promise.all([decode(color), decode(rail)])
      if (this.themes.get(key) !== theme) return
      theme.image = image
      theme.field = field
      theme.pixels = pixels(image, die, field)
      theme.rail = {width: trim.width, pixels: pixels(trim, die.rail, railField), field: railField, plateField: field}
      theme.windows = windowStyles(race, image)
      theme.material = surface(race, texture(image))
    })().catch(error => {
      console.warn('HUD 21 外壳载入失败，保留备用面板', key, error)
    })
    return theme.ready
  }

  init() {
    const canvas = this.canvas
    const context = canvas.getContext('webgl2', {alpha: true, antialias: false, depth: true})
    if (!context) throw new Error('WebGL2 unavailable for HUD')
    this.renderer = new WebGLRenderer({canvas, context, alpha: true, antialias: false})
    this.renderer.debug.onShaderError = (gl, program, vertex, fragment) => {
      throw new Error([gl.getProgramInfoLog(program), gl.getShaderInfoLog(vertex),
        gl.getShaderInfoLog(fragment)].filter(Boolean).join('\n') || 'HUD shader link failed')
    }
    this.renderer.setClearColor(0, 0)
    this.scene = new Scene()
    this.camera = new OrthographicCamera(0, 1, 0, -1, .1, 400)
    this.camera.position.z = 160
    canvas.addEventListener('webglcontextlost', () => {
      this.lost = true
      this.layout = ''
    })
    canvas.addEventListener('webglcontextrestored', () => {
      this.lost = false
      this.signature = ''
    })
  }

  hide() {
    if (this.host.hasAttribute('data-relief')) this.host.removeAttribute('data-relief')
  }

  clearShapes() {
    for (const shape of this.shapes.values()) {
      if (!shape) continue
      shape.geometry?.dispose()
      shape.texture.dispose()
    }
    this.shapes.clear()
  }

  dispose() {
    this.disposed = this.lost = true
    this.flat?.remove()
    this.hide()
    if (this.mesh && this.scene) {
      this.scene.remove(this.mesh)
      this.mesh = null
    }
    this.clearShapes()
    for (const theme of this.themes.values()) disposeTheme(theme)
    this.themes.clear()
    if (this.renderer) {
      this.renderer.dispose()
      this.renderer = null
    }
    if (this.canvas) {
      try {
        const gl = this.canvas.getContext('webgl2') || this.canvas.getContext('webgl')
        gl?.getExtension('WEBGL_lose_context')?.loseContext()
      } catch { /* ignore */ }
      this.canvas.width = 0
      this.canvas.height = 0
      this.canvas.remove()
    }
    this.scene = null
    this.camera = null
  }

  // If WebGL is unavailable, use the same split locations, masks and
  // input rectangles. Losing the relief must never move a hotkey target.
  drawFlat(theme, shape, width, scale, open) {
    if (!this.flat) {
      this.flat = document.createElement('canvas')
      this.flat.className = 'hud-relief'
      this.flat.setAttribute('aria-hidden', 'true')
      this.host.prepend(this.flat)
    }
    const {screenW, screenH} = this.viewport
    this.flat.width = screenW
    this.flat.height = screenH
    const ctx = this.flat.getContext('2d')
    for (const {columns, rows, centre} of reliefPieces(this.race, this.viewport, width, scale, open, shape.fit)) {
      const [a, x] = columns[0], [b, right] = columns.at(-1), [t, y] = rows[0], [bottom, end] = rows.at(-1)
      ctx.save()
      ctx.translate(a > b ? right : x, y)
      if (a > b) ctx.scale(-1, 1)
      if (centre) ctx.drawImage(shape.texture.image, 0, 0, right - x, end - y)
      else ctx.drawImage(theme.image, Math.min(a, b), t, Math.abs(b - a), bottom - t, 0, 0, right - x, end - y)
      ctx.restore()
    }
    this.canvas.style.display = 'none'
    this.flat.style.display = ''
  }

  render(race, width, scale, open, seconds, pulse) {
    if (this.disposed) return
    const die = dieFor(race)
    const key = die.asset, theme = this.themes.get(key)
    if (!theme) this.prepare(race)
    if (!theme?.material) {
      this.hide()
      this.signature = ''
      return
    }
    const signature = [key, innerWidth, innerHeight, devicePixelRatio, scale].join()
    const mode = open ? (width * scale < innerWidth - 1 ? 'drawer' : 'quick') : 'combat'
    if (signature !== this.signature) {
      this.clearShapes()
      this.race = race
      this.viewport = viewport(this.host, race)
      this.signature = signature
      this.layout = ''
      this.themes.delete(key)
      this.themes.set(key, theme)
      for (const [id, old] of this.themes) {
        if (this.themes.size <= 2) break
        if (id === key || !old.material) continue
        disposeTheme(old)
        this.themes.delete(id)
      }
    }
    const changed = mode !== this.layout
    if (!changed && (this.failed || this.lost)) return
    if (!changed && this.lastTime >= 0 && Math.abs(seconds - this.lastTime) < .066 &&
      Math.abs(pulse - this.lastPulse) < .015) return
    let shape = this.shapes.get(mode)
    if (shape === undefined) {
      try {
        const fit = project(die, width * scale, innerHeight, scale, open)
        const strip = buildStrip(theme, fit, 4096)
        shape = {fit, strip, texture: texture(strip.canvas)}
      } catch (error) {
        console.warn('HUD 中段合成失败，暂用备用面板', key, mode, error)
        shape = null
      }
      this.shapes.set(mode, shape)
    }
    if (!shape) {
      this.hide()
      this.layout = ''
      return
    }
    if (!this.failed && !this.lost) {
      try {
        if (!this.renderer) this.init()
        if (changed) {
          const ratio = Math.min(devicePixelRatio, 1.25, Math.sqrt(2000000 / (innerWidth * innerHeight)))
          const w = Math.round(innerWidth * ratio), h = Math.round(innerHeight * ratio)
          if (this.canvas.width !== w || this.canvas.height !== h) this.renderer.setSize(w, h, false)
          this.camera.right = innerWidth
          this.camera.bottom = -innerHeight
          this.camera.updateProjectionMatrix()
          shape.geometry ??= makeRelief(race, theme.field, this.viewport, width, scale, open, shape.fit, shape.strip)
          if (this.mesh) {
            this.mesh.geometry = shape.geometry
            this.mesh.material = theme.material
          } else {
            this.mesh = new Mesh(shape.geometry, theme.material)
            this.scene.add(this.mesh)
          }
          theme.material.uniforms.uRail.value = shape.texture
          this.canvas.style.display = ''
          if (this.flat) this.flat.style.display = 'none'
        }
        const {uTime, uScale, uPulse} = theme.material.uniforms
        uScale.value = scale
        uTime.value = this.lastTime = seconds
        uPulse.value = this.lastPulse = pulse
        this.renderer.render(this.scene, this.camera)
      } catch (error) {
        this.failed = true
        this.renderer?.dispose()
        this.renderer = null
        console.warn('HUD 三维层未能启用，使用同版二维外壳', error)
      }
    }
    if (this.failed || this.lost) this.drawFlat(theme, shape, width, scale, open)
    if (this.windowKey !== key || this.host.dataset.relief !== race) {
      for (const [name, value] of Object.entries(theme.windows)) this.host.style.setProperty(name, value)
      this.host.dataset.relief = race
      this.windowKey = key
    }
    this.layout = mode
  }
}
