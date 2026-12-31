// PLACEHOLDER_SC2. Dedicated close-ups. No campaign scene or battlefield rig
// is instantiated or modified by the radio.
import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {BattlefieldIBL} from '../stage/ibl.mjs'
import {portraitSurface} from './radio-surface.mjs'
import {needsRadioFrame} from './radio-timing.mjs'
import roles from '../../../assets/placeholder-sc2/hud-portraits/roles.json' with {type: 'json'}
export {default as radioStandby} from '../../../assets/placeholder-sc2/hud-portraits/static.png'

export function radioModel(kind, building, race) {
  // These actors inherit StaticPortrait. The original interceptor cannot
  // be selected, but local snapshots can expose it as a selected entity.
  if (kind === 'sc2_mineral' || kind === 'sc2_geyser' || kind === 'ore' || kind === 'sc2_interceptor') return
  return roles[kind.replace(/^sc2_/, '')] ?? (building ? roles[race] : undefined)
}

function release(root) {
  const resources = new Set(), bitmaps = new Set()
  root.traverse(node => {
    if (node.geometry) resources.add(node.geometry)
    if (node.skeleton) resources.add(node.skeleton)
    for (const material of [node.material].flat()) {
      if (!material || resources.has(material)) continue
      resources.add(material)
      for (const value of Object.values(material)) {
        if (!value?.isTexture) continue
        resources.add(value)
        if (value.image?.close) bitmaps.add(value.image)
      }
    }
  })
  for (const resource of resources) resource.dispose()
  for (const bitmap of bitmaps) bitmap.close()
  root.clear()
}

function light(scene, race, portrait) {
  const key = new T.DirectionalLight(0xffe5cf, 2.05)
  key.position.set(-2, 3, 4)
  const rim = new T.DirectionalLight(race === 'zerg' ? 0xff8249 : 0x70beff, 2.7)
  rim.position.set(2, 1, -2)
  // Campaign conversations normally supply their own set lights. The dark
  // chitin on these three isolated rigs needs fill under the HUD signal.
  const chitin = /^scx_hero_(mind|matron|ram)$/.test(portrait)
  const dark = chitin || /^(infestor|ravagerex2_|egg|hellionmorph|voidray|thor)portrait$/.test(portrait)
  if (chitin) {
    const facial = new T.DirectionalLight(portrait === 'scx_hero_mind' ? 0xd6ff96 : 0xffddb4,
      portrait === 'scx_hero_mind' ? 4.5 : 1.5)
    facial.position.set(0, -.25, 1)
    scene.add(facial)
  }
  scene.add(new T.HemisphereLight(0xe1efff, 0x967e88, dark ? 2.55 : 1.35), key, rim)
  const fill = new T.DirectionalLight(0xaad5ff, 0.85)
  fill.position.set(3, -1, 2)
  scene.add(fill)
  return {main: key, fill}
}

function prepare(node, key) {
  if (!node.isMesh) return
  // Unsupported volume or distortion passes have no surface. Do not turn
  // their proxy boxes into solid grey surfaces over the eyes.
  node.frustumCulled = false
  const m = node.material
  if (key === 'marineportrait' && m.transparent) node.visible = false
  // Some M3 duplicate names contain embedded NULs. Three puts the name
  // inside the shader source, where NUL would truncate both programs.
  m.name = m.name.replace(/[\x00-\x1f]/g, '')
  if (key === 'probeportrait' && m.transparent && m.name !== 'lens') {
    m.opacity = .18
    m.blending = T.AdditiveBlending
  }
  if (/^Material_\d+$/.test(m.name) && !m.map) node.visible = false
  if (m.transparent) m.depthWrite = false
  const face = m.name === 'MarineMain_matff'
  const eye = m.name === 'Marine_eye_mat'
  if (m.normalMap) m.normalScale.multiplyScalar(eye ? .18 : face ? .55 : key === 'marineportrait' ? 1 : .84)
  if (eye || face) {
    m.metalness = 0
    m.roughness = eye ? .46 : .84
    m.color.setRGB(1.08, 1.12, 1.17)
  }
  if (m.emissiveMap) m.emissiveIntensity = key === 'overlordportrait' ? .25 : .76
  if (!m.map && !m.emissiveMap) {
    if (/glass|canopy|eyeclear|swirl|spinner/i.test(m.name)) {
      m.transparent = true
      m.depthWrite = false
      m.opacity = .16
    } else if (/eyes/i.test(m.name)) {
      m.color.set(0x1f262b)
      m.roughness = .24
    } else node.visible = false
  }
}

export function createPortrait({scene: root, animations}, race, key, ibl) {
  const scene = new T.Scene()
  const camera = root.getObjectByName('HudCamera')
  if (!camera?.isPerspectiveCamera) throw new Error('缺少头像机位')
  const idle = animations.filter(a => /^Stand( |$)/i.test(a.name) && a.duration > 0)
  const talk = animations.find(a => /^Talk( |$)/i.test(a.name) && a.duration > 0)
  if (!idle.length) throw new Error('缺少待机动作')
  scene.add(root)
  root.traverse(node => prepare(node, key))
  const {main, fill} = light(scene, race, key)
  const surface = portraitSurface(scene, root, key, main, ibl)
  const mixer = new T.AnimationMixer(root)
  const rest = mixer.clipAction(idle[0]).play()
  const look = idle[1] && mixer.clipAction(idle[1]).play()
  const reply = talk && mixer.clipAction(talk).play()
  // Visor poses only animate the rig's moving equipment. Apply them
  // after facial motion so overlapping head/console tracks don't average.
  const morph = animations.find(a => a.name === 'Morph Stand' && a.duration > 0)
  const layer = morph && new T.AnimationMixer(root)
  const visor = layer && layer.clipAction(morph)
  // The source camera covers a square. Include a little extra vertical
  // space for the tall console, with the same projection on both axes.
  camera.aspect = .8
  camera.zoom = key === 'scx_hero_mind' || key === 'scx_hero_ram' ? .76 : .86
  camera.updateProjectionMatrix()
  let last = -1, owner = -1, start = 0, talking = false, weight = 0
  return {
    prepare(renderer) {
      // Link the portrait shader without drawing over the current caller or
      // advancing the visor, speech envelope or contact transition.
      const textures=new Set()
      root.traverse(node=>{
        if (!node.isMesh) return
        for (const mat of [node.material].flat()) {
          for (const value of Object.values(mat)) if (value?.isTexture) textures.add(value)
        }
      })
      for (const tex of textures) renderer.initTexture?.(tex)
      return renderer.compileAsync?.(scene,camera)
    },
    paint(renderer, time, id, team, speaking, deployed = false, poseTime = time) {
      if (owner !== id || time < last) {
        owner = id
        weight = start = 0
        talking = false
        last = -1
      }
      const dt = last < 0 ? 1/60 : Math.min(time - last, .2)
      last = time
      if (reply) {
        if (speaking && !talking) start = time
        talking = speaking
        weight = T.MathUtils.damp(weight, speaking ? 1 : 0, 21, dt)
        reply.time = (time - start) % talk.duration
        reply.setEffectiveWeight(weight)
      }
      const local = poseTime + id * .37
      const phase = local % (9 + (idle[1]?.duration ?? 0))
      const accent = look ? .82 * T.MathUtils.smoothstep(phase, 0, .36)
        * T.MathUtils.smoothstep(idle[1].duration - phase, 0, .36) : 0
      if (look) {
        look.time = Math.min(phase, idle[1].duration)
        look.setEffectiveWeight(accent * (1 - weight))
      }
      rest.time = local % idle[0].duration
      rest.setEffectiveWeight((1 - accent) * (1 - weight))
      // The rig includes the animated camera joint. Sample it together
      // with face and shoulders before traversal, including on first use.
      if (visor?.isRunning()) visor.stop()
      mixer.update(0)
      if (visor && deployed) {
        visor.play()
        visor.time = poseTime % morph.duration
        layer.update(0)
      }
      fill.color.setHex(team === 1 ? 0xff8466 : 0xaad5ff)
      if (surface) surface.draw(renderer, camera, poseTime, team)
      else renderer.render(scene, camera)
    },
    dispose() {
      surface?.dispose()
      layer?.stopAllAction()
      layer?.uncacheRoot(root)
      mixer.stopAllAction()
      mixer.uncacheRoot(root)
      release(scene)
    },
  }
}

/** One on-demand WebGL surface per console. Limit both decoded rigs and
 * in-flight work. A late load can never replace a newer selection. */
export class RadioPortraits {
  warmQueue=new Map()
  warmSeen=new Set()
  disposed=false
  constructor(host, loader, receiver) {
    this.loader = loader
    this.receiver = receiver
    this.canvas = document.createElement('canvas')
    // Leave the monitor's standby texture uncovered until the first real
    // frame. No command icon or previous actor between two connections.
    this.canvas.hidden = true
    host.append(this.canvas)
    this.cache = new Map()
    this.ibl = new BattlefieldIBL()
    this.pending = new Set()
    this.lost = () => {
      this.unavailable = true
      this.receiver.clear()
      this.canvas.hidden = true
    }
    this.restored = () => {
      this.ibl.dispose()
      this.unavailable = false
      this.lastFrame = undefined
      // Three restores its own context in a later listener on this event.
      queueMicrotask(() => this.draw())
    }
    this.canvas.addEventListener('webglcontextlost', this.lost)
    this.canvas.addEventListener('webglcontextrestored', this.restored)
  }

  initRenderer() {
    if (this.renderer) return
    try {
      this.renderer = new T.WebGLRenderer({canvas: this.canvas, alpha: true, antialias: true})
      this.renderer.setSize(192, 240, false)
      this.renderer.toneMapping = T.ACESFilmicToneMapping
      this.renderer.toneMappingExposure = 1.14
    } catch (error) {
      this.unavailable = true
      throw error
    }
  }

  // Only public starting roles and our own training jobs enter this queue.
  // Leave a second request slot available for a real selection at all times.
  prepare(key,race) {
    if (!key || this.disposed || this.unavailable || this.warmSeen.has(key)) return
    this.warmSeen.add(key)
    if (this.cache.has(key) || this.pending.has(key)) return
    this.warmQueue.set(key,race)
    this.warmNext()
  }

  warmNext() {
    if (this.warming || this.disposed || this.unavailable || !this.warmQueue.size || this.pending.size) return
    this.warming=true
    const run=async()=>{
      try {
        if (this.disposed || this.unavailable || this.pending.size) return
        const [key,race]=this.warmQueue.entries().next().value
        this.warmQueue.delete(key)
        if (!this.cache.has(key)) await this.request(key,race,undefined,true)
      } finally {
        this.warming=false
        this.warmNext()
      }
    }
    if (globalThis.requestIdleCallback) globalThis.requestIdleCallback(run,{timeout:400})
    else setTimeout(run,16)
  }

  async request(key, race, provider, warm=false) {
    this.pending.add(key)
    try {
      let asset
      if (provider) {
        this.initRenderer()
        asset = await provider.load(this.loader,key)
      } else {
        const path='presentation/sc2/packs/radio-' + key + '.js'
        const bytes = await (warm && this.loader.loadLowPriorityBinary ?
          this.loader.loadLowPriorityBinary(path) : this.loader.loadBinary(path))
        if (this.disposed || !warm && this.current?.key !== key) return
        // Avoid creating a second GL context synchronously on selection or
        // for a stale request. Start it before decoding the first live rig.
        this.initRenderer()
        const data = bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
          ? bytes.buffer : bytes.slice().buffer
        asset = await new GLTFLoader().parseAsync(data, '')
      }
      const discard = () => provider ? provider.release(asset) : release(asset.scene)
      if (this.disposed || !warm && this.current?.key !== key) {
        discard()
        return
      }
      try {
        const actor = provider ? provider.create(asset, this.ibl) : createPortrait(asset, race, key, this.ibl)
        actor.provider = provider
        this.cache.set(key, actor)
      } catch (error) {
        discard()
        throw error
      }
      // Keep heavy LOD0 head textures bounded even when cycling armies.
      if (provider) {
        const matching = [...this.cache.entries()].filter(([,a]) => a.provider === provider)
        if (matching.length > provider.limit) {
          const [oldest,actor] = matching[0]
          actor.dispose()
          this.cache.delete(oldest)
        }
      }
      if (this.cache.size > 24) {
        const oldest = [...this.cache.keys()].find(id=>id!==this.current?.key)
        this.cache.get(oldest).dispose()
        this.cache.delete(oldest)
      }
      if (warm && this.current?.key!==key) {
        try {
          await this.cache.get(key)?.prepare?.(this.renderer)
        } catch (error) {
          console.warn('通讯头像预热未完成，保留正常绘制',key,error)
        }
      }
    } catch (error) {
      console.warn('通讯头像载入失败，保留待机底图', key, error)
      if (this.current?.key === key) this.failed = key
    } finally {
      this.pending.delete(key)
      this.draw()
      this.warmNext()
    }
  }

  draw() {
    const state = this.current
    if (!state || this.unavailable || this.failed === state.key) return
    const {key, race, time, id, team, speaking} = state
    const actor = this.cache.get(key)
    if (!actor) {
      // One slow request must not block the next selected unit. Avoid a
      // backlog of decodes if the player cycles several groups quickly.
      if (this.pending.size < 2 && !this.pending.has(key)) void this.request(key, race, state.provider)
      return
    }
    // A completed request can call draw() twice within one display frame.
    // Paused clocks likewise keep the last image until a real state change.
    if (!needsRadioFrame(state, this.lastFrame, this.receiver.dirty)) return
    this.lastFrame = state
    try {
      this.receiver.present(this.renderer, state, () =>
        actor.paint(this.renderer, time, id, team, speaking, state.visor, state.poseTime, state))
      if (this.canvas.hidden) this.canvas.hidden = false
    } catch (error) {
      this.failed = key
      this.receiver.clear()
      this.canvas.hidden = true
      console.warn('通讯头像绘制失败，保留待机底图', key, error)
    }
  }

  render(state) {
    if (!state || state.key !== this.current?.key) this.receiver.clear()
    const changed = state?.key !== this.current?.key || state?.id !== this.current?.id ||
      state?.label !== this.current?.label || state?.visor !== this.current?.visor ||
      state?.team !== this.current?.team || state?.form !== this.current?.form || state?.race !== this.current?.race
    this.current = state
    if (changed) {
      this.failed = this.lastFrame = undefined
      this.canvas.setAttribute('aria-label', state ? state.label + '三维通讯头像' : '通讯头像')
      this.canvas.hidden = true
      const actor = this.cache.get(state?.key)
      if (actor) {
        this.cache.delete(state.key)
        this.cache.set(state.key, actor)
      }
    }
    this.draw()
  }

  dispose() {
    this.disposed=true
    this.warmQueue.clear()
    this.current = undefined
    this.canvas.removeEventListener('webglcontextlost', this.lost)
    this.canvas.removeEventListener('webglcontextrestored', this.restored)
    for (const actor of this.cache.values()) actor.dispose()
    this.cache.clear()
    this.ibl.dispose()
    this.receiver.dispose()
    this.renderer?.dispose()
    this.renderer?.forceContextLoss()
    this.canvas.remove()
  }
}
