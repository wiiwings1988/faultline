import * as T from 'three'
import {wc3Icons} from '../models/wc3/assets.ts'

// World-space markers follow the same terrain, depth and visibility as their drops.
export class HeroLootLayer {
  #icons = new Map()
  #active = new Map()
  #root = new T.Group()
  #loader = new T.TextureLoader()
  #geometry = new T.OctahedronGeometry(8)
  #gold = new T.MeshStandardMaterial({color:0xffca57,emissive:0x915719,metalness:.6,roughness:.3})

  constructor(scene) {
    scene.add(this.#root)
  }
  sync(drops, heightAt, time) {
    if (!drops?.length && !this.#active.size) return
    const visible = new Set()
    for (const drop of drops ?? []) {
      visible.add(drop.id)
      let node = this.#active.get(drop.id)
      if (node && node.name !== drop.item) {
        node.removeFromParent()
        node = undefined
      }
      if (!node) {
        node = new T.Group()
        node.name = drop.item
        const gem = new T.Mesh(this.#geometry,this.#gold)
        gem.castShadow = true
        node.add(gem)
        if (wc3Icons[drop.item]) {
          if (!this.#icons.has(drop.item)) {
            const map = this.#loader.load(wc3Icons[drop.item])
            map.colorSpace = T.SRGBColorSpace
            this.#icons.set(drop.item,new T.SpriteMaterial({map,depthWrite:false,transparent:true}))
          }
          const icon = new T.Sprite(this.#icons.get(drop.item))
          icon.position.y = 19
          icon.scale.setScalar(19)
          node.add(icon)
        }
        this.#root.add(node)
        this.#active.set(drop.id,node)
      }
      node.position.set(drop.x,heightAt(drop.x,drop.y) + 10,drop.y)
      node.children[0].rotation.y = time * 1.8
    }
    for (const [id,node] of this.#active) {
      if (visible.has(id)) continue
      node.removeFromParent()
      this.#active.delete(id)
    }
  }
  dispose() {
    this.#root.removeFromParent()
    this.#geometry.dispose()
    this.#gold.dispose()
    for (const material of this.#icons.values()) {
      material.map.dispose()
      material.dispose()
    }
    this.#icons.clear()
    this.#active.clear()
  }
}
