// One V19 iron finish for the entire versus page, including file://.
import plate from '../../../../../assets/ui/lobby-skins/terran.bin'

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
  // Publish all edges and key states together after the first decode.
  const ready = Promise.all([...images.values()].map(img => img.decode()))
  return {styles, ready, dispose() {
    for (const img of images.values()) URL.revokeObjectURL(img.src)
    images.clear()
  }}
}

/** Cache owned by the keep-alive lobby page, never by the HUD or document root. */
export class LobbySkin {
  async mount(root) {
    this.root = root
    const skin = this.skin ??= loadSkin(plate)
    try {
      await skin.ready
    } catch (error) {
      if (this.skin === skin) {
        this.skin = undefined
        skin.dispose()
      }
      if (root === this.root) throw error
      return
    }
    if (root !== this.root) return
    for (const [name, value] of skin.styles) root.style.setProperty(name, value)
    root.dataset.vsFoundry = 'ready'
  }

  unmount() {
    // The page removes this root. A later mount gets a new element.
    this.root = undefined
  }

  dispose() {
    this.unmount()
    this.skin?.dispose()
    this.skin = undefined
  }
}
