import { Group } from 'three'
import { Finishes, Foundry } from './foundry.mjs'
import { worker, striker, ranger } from './vehicles.mjs'
import { hq, bay, turret, relay } from './structures.mjs'
import { ore } from './ore.mjs'

const blueprints = {worker,striker,ranger,hq,bay,turret,relay,ore}

// Clones share immutable geometry. Only local joints and visibility vary by actor.
class Blueprint {
  #parts = []
  constructor(kind,team,finishes) {
    this.kind = kind
    blueprints[kind]((name,make,animate) => {
      const shop = new Foundry(team)
      make(shop)
      this.#parts.push({part:shop.build(name,finishes),animate})
    })
  }

  spawn() {
    const root = new Group()
    root.name = 'industrial.'+this.kind
    const animators = []
    for (const {part,animate} of this.#parts) {
      const node = part.clone()
      root.add(node)
      if (animate) animators.push({node,animate})
    }
    return {
      root,
      update(entity,timeSeconds) {
        for (const {node,animate} of animators) animate(node,entity,timeSeconds)
      },
      dispose() {
        root.removeFromParent()
        root.clear()
        animators.length = 0
      }
    }
  }

  dispose() {
    for (const {part} of this.#parts) {
      for (const mesh of part.children) mesh.geometry.dispose()
    }
    this.#parts.length = 0
  }
}

export class IndustrialFactory {
  #cache = new Map()
  #finishes = new Finishes()

  create(kind,team) {
    if (!Object.hasOwn(blueprints,kind)) throw new RangeError('Unknown industrial model '+kind)
    const color = kind !== 'ore' && team === 1 ? 1 : 0
    const key = kind+'/'+color
    if (!this.#cache.has(key)) {
      this.#cache.set(key,new Blueprint(kind,color,this.#finishes))
    }
    return this.#cache.get(key).spawn()
  }

  dispose() {
    for (const blueprint of this.#cache.values()) blueprint.dispose()
    this.#cache.clear()
    this.#finishes.dispose()
  }
}
