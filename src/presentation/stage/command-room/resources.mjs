// PLACEHOLDER_SC2. Only packed bytes and decoded HD bitmaps belong to the
// application. Each visit owns its GLTF trees, GPU textures and animation rigs.
import * as T from 'three'
import {parseSc2Gltf} from '../../sc2/shared-textures.ts'
import {loadTextureKits} from './deck-textures.mjs'
import {loadBayOptics} from './bay-optics.mjs'
import terran from '../../../../assets/ui/versus/05/terran.webp'
import zerg from '../../../../assets/ui/versus/05/zerg.webp'
import protoss from '../../../../assets/ui/versus/05/protoss.webp'
import exterior from '../../../../assets/ui/versus/05/exterior.webp'

function collect(root, owned, environment) {
  root.traverse(node => {
    if (node.isInstancedMesh) owned.add(node)
    if (node.shadow) owned.add(node.shadow)
    if (node.skeleton) owned.add(node.skeleton)
    // Three sprites share one global quad, even across unrelated renderers.
    if (node.geometry && !node.isSprite) owned.add(node.geometry)
    const mats = Array.isArray(node.material) ? node.material : [node.material]
    for (const mat of mats) {
      if (!mat || owned.has(mat)) continue
      owned.add(mat)
      for (const texture of Object.values(mat)) {
        if (texture?.isTexture && texture !== environment) owned.add(texture)
      }
      for (const {value} of Object.values(mat.uniforms ?? {})) {
        if (value?.isTexture && value !== environment) owned.add(value)
      }
    }
  })
}

function release(owned) {
  for (const item of owned) item.dispose()
  owned.clear()
}

// A swap may already be queued on the shared loader when a player switches
// pages. Drop any late GPU upload, without touching the shared ImageBitmap.
function watchUploads() {
  let finished = false
  const textures = new Set()
  return {
    attach(root) {
      root.traverse(n => {
        for (const m of Array.isArray(n.material) ? n.material : [n.material]) {
          if (!m) continue
          for (const tex of Object.values(m)) if (tex?.isTexture) textures.add(tex)
        }
      })
    },
    afterSwap() {
      if (finished) for (const tex of textures) tex.dispose()
    },
    retire() { finished = true },
  }
}

export class RoomResources {
  owned = new Set()
  mixers = []
  roots = new Set()
  uploads = []
  disposed = false

  async loadModel(loader, name) {
    const bytes = await loader.loadBinary('presentation/sc2/packs/model-' + name + '.js')
    if (this.disposed) return
    const uploads = watchUploads()
    const gltf = await parseSc2Gltf(bytes, loader, uploads.afterSwap)
    uploads.attach(gltf.scene)
    if (this.disposed) {
      uploads.retire()
      const late = new Set()
      collect(gltf.scene,late)
      release(late)
      return
    }
    this.uploads.push(uploads)
    this.roots.add(gltf.scene)
    return gltf
  }

  async load(loader) {
    const images = new T.TextureLoader()
    const walls = Promise.all(Object.entries({terran,zerg,protoss,exterior}).map(async ([id,url]) => {
      const tex = await images.loadAsync(url)
      tex.colorSpace = T.SRGBColorSpace
      if (this.disposed) tex.dispose()
      else this.owned.add(tex)
      return [id,tex]
    }))
    // Textures belong to this room, including the grain uniform injected by
    // the Firebat shader. The cached CPU images survive a return to the lobby.
    const coating = loadBayOptics().then(textures => {
      for (const tex of Object.values(textures)) {
        if (this.disposed) tex.dispose()
        else this.owned.add(tex)
      }
      return textures
    })
    const [files,human,hydra,templar,ship,kits,finish] = await Promise.all([
      walls, this.loadModel(loader,'sm_firebat'), this.loadModel(loader,'smx1_hydralisk'),
      this.loadModel(loader,'high_templar'), this.loadModel(loader,'medivac'),
      loadTextureKits(), coating,
    ])
    this.textureKits = kits
    return {
      art:Object.fromEntries(files),
      library:{terran:human,zerg:hydra,protoss:templar,ship,finish},
    }
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    for (const jobs of this.uploads) jobs.retire()
    this.uploads.length = 0
    for (const mixer of this.mixers) {
      mixer.stopAllAction()
      mixer.uncacheRoot(mixer.getRoot())
    }
    this.mixers.length = 0
    for (const root of this.roots) {
      collect(root,this.owned,root.environment)
      if (root.isScene) {
        root.environment = null
        root.background = null
      }
      root.clear()
    }
    this.roots.clear()
    release(this.owned)
  }
}
