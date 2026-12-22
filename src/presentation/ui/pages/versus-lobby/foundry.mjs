// Pre-stamped with the original V19 dies by tools/art/lobby-skins/bake.mjs.
// The lazy lobby module contains the compressed packs, including for file://.
import terran from '../../../../../assets/ui/lobby-skins/terran.bin'
import zerg from '../../../../../assets/ui/lobby-skins/zerg.bin'
import protoss from '../../../../../assets/ui/lobby-skins/protoss.bin'

const packs = {terran, zerg, protoss}

function loadSkin(bytes) {
  const size = new DataView(bytes.buffer, bytes.byteOffset).getUint32(0, true)
  const start = 4 + size
  const entries = JSON.parse(new TextDecoder().decode(bytes.subarray(4, start)))
  const images = new Map()
  const styles = new Map()
  for (const [key, offset, length, type] of entries) {
    let img = images.get(offset)
    if (!img) {
      const pos = start + offset
      img = new Image()
      img.src = URL.createObjectURL(new Blob([bytes.subarray(pos, pos + length)], {type}))
      images.set(offset, img)
    }
    styles.set('--v19-' + key, 'url("' + img.src + '")')
  }
  // Publish all edges and key states together. No canvas reads, WebP encoding
  // or large data URLs in CSS variables during a race change.
  const ready = Promise.all([...images.values()].map(img => img.decode()))
  return {styles, ready, dispose() {
    for (const img of images.values()) URL.revokeObjectURL(img.src)
    images.clear()
  }}
}

/** Cache owned by the keep-alive lobby page, never by the HUD or document root. */
export class LobbySkin {
  cache = new Map()
  previous = new Map()
  revision = 0

  mount(root) {
    this.root = root
    this.initialRace = root.dataset.race
  }

  async set(race) {
    const root = this.root
    if (!root) return
    if (!Object.hasOwn(packs, race)) race = 'terran'
    const request = ++this.revision
    if (race === this.current) return
    let skin = this.cache.get(race)
    if (!skin) {
      skin = loadSkin(packs[race])
      this.cache.set(race, skin)
    }
    try {
      await skin.ready
    } catch (error) {
      if (this.cache.get(race) === skin) {
        this.cache.delete(race)
        skin.dispose()
      }
      if (request === this.revision) throw error
      return
    }
    if (request !== this.revision) return
    for (const [name, value] of skin.styles) {
      if (!this.previous.has(name)) this.previous.set(name, root.style.getPropertyValue(name))
      root.style.setProperty(name, value)
    }
    root.dataset.race = this.current = race
    root.dataset.vsFoundry = 'ready'
  }

  unmount() {
    const root = this.root
    if (!root) return
    this.revision++
    for (const [name, value] of this.previous) {
      if (value) root.style.setProperty(name, value)
      else root.style.removeProperty(name)
    }
    if (this.initialRace == null) delete root.dataset.race
    else root.dataset.race = this.initialRace
    delete root.dataset.vsFoundry
    this.previous.clear()
    this.current = this.root = undefined
  }

  dispose() {
    this.unmount()
    for (const skin of this.cache.values()) skin.dispose()
    this.cache.clear()
  }
}
