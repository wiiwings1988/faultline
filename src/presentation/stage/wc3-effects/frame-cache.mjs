import * as T from 'three'
import {Wc3Sockets} from '../../models/wc3/sockets.mjs'
import {CombatModels} from './models.mjs'

/**
 * Per-frame socket/actor lookup deduplication, model-pack load request caching,
 * O(N) stable priority bucketing, and one-shot aura actor slice handoff for
 * WarcraftEffects. Socket caches are active strictly within draw(time, bounds),
 * where all ActorLayer poses are frozen for the current render frame.
 */
export class FrameEffectsCache {
  inDraw = false
  actorsMap = null
  actorHits = new Map()
  impacts = new Map()
  casts = new Map()
  muzzles = new Map()
  preparedKinds = new Set()
  checkedModelKeys = new Set()
  spellKeyCache = new Map()

  #vecPool = []
  #vecUsed = 0
  #lastRequestedSize = 0
  #b4 = []
  #b3 = []
  #b1 = []
  #b0 = []
  #frameAuraActors = null
  #auraView = {
    list: null,
    values() {
      return this.list.values()
    },
  }

  #allocVec() {
    const idx = this.#vecUsed++
    let v = this.#vecPool[idx]
    if (!v) {
      v = new T.Vector3()
      this.#vecPool[idx] = v
    }
    return v
  }

  beginDraw(actors) {
    this.inDraw = true
    this.actorsMap = actors
    this.#vecUsed = 0
    this.actorHits.clear()
    this.impacts.clear()
    this.casts.clear()
    this.muzzles.clear()
  }

  endDraw() {
    this.inDraw = false
    this.actorsMap = null
    this.actorHits.clear()
    this.impacts.clear()
    this.casts.clear()
    this.muzzles.clear()
    this.#frameAuraActors = null
    this.#auraView.list = null
  }

  actor(id, actors = this.actorsMap) {
    if (!actors || id == null) return undefined
    if (!this.inDraw) return actors.get(id)
    const hit = this.actorHits.get(id)
    if (hit !== undefined) return hit === null ? undefined : hit
    const a = actors.get(id)
    this.actorHits.set(id, a ?? null)
    return a
  }

  #readSocket(body, role) {
    if (!body) return undefined
    if (body.sockets instanceof Wc3Sockets) {
      return body.sockets.world(body, role, undefined, this.#allocVec())
    }
    if (role === 'impact') return body.impactWorld?.()
    if (role === 'cast') return body.castWorld?.()
    return body.muzzleWorld?.()
  }

  impactPoint(id, actors = this.actorsMap) {
    if (id == null || !actors) return undefined
    if (!this.inDraw) {
      const a = actors.get(id)
      const pt = a?.body?.impactWorld?.()
      if (pt) return pt
      if (!a?.base) return undefined
      const p = a.base.position
      return new T.Vector3(p.x, p.y + (a.flyLift ?? 0) + 16, p.z)
    }
    const hit = this.impacts.get(id)
    if (hit !== undefined) return hit === null ? undefined : hit
    const a = this.actor(id, actors)
    let pt = this.#readSocket(a?.body, 'impact')
    if (!pt && a?.base) {
      const p = a.base.position
      pt = this.#allocVec().set(p.x, p.y + (a.flyLift ?? 0) + 16, p.z)
    }
    this.impacts.set(id, pt ?? null)
    return pt
  }

  castPoint(id, actors = this.actorsMap) {
    if (id == null || !actors) return undefined
    if (!this.inDraw) return actors.get(id)?.body?.castWorld?.()
    const hit = this.casts.get(id)
    if (hit !== undefined) return hit === null ? undefined : hit
    const a = this.actor(id, actors)
    const pt = this.#readSocket(a?.body, 'cast')
    this.casts.set(id, pt ?? null)
    return pt
  }

  castOrActorPoint(id, raise = 25, actors = this.actorsMap) {
    const cast = this.castPoint(id, actors)
    if (cast) return cast
    const a = this.actor(id, actors)
    if (!a?.base) return undefined
    const p = a.base.position
    const out = this.inDraw ? this.#allocVec() : new T.Vector3()
    return out.set(p.x, p.y + (a.flyLift ?? 0) + raise, p.z)
  }

  muzzlePoint(id, actors = this.actorsMap) {
    if (id == null || !actors) return undefined
    if (!this.inDraw) return actors.get(id)?.body?.muzzleWorld?.()
    const hit = this.muzzles.get(id)
    if (hit !== undefined) return hit === null ? undefined : hit
    const a = this.actor(id, actors)
    const pt = this.#readSocket(a?.body, 'weapon')
    this.muzzles.set(id, pt ?? null)
    return pt
  }

  #syncLoaderState(models) {
    const reqSize = models?.requested?.size ?? 0
    if (reqSize < this.#lastRequestedSize) {
      this.preparedKinds.clear()
      this.checkedModelKeys.clear()
    }
    this.#lastRequestedSize = reqSize
  }

  prepareEntities(models, entities) {
    if (!models || !entities?.length) return
    if (
      !models.loader &&
      models.load === CombatModels.prototype.load &&
      models.prepare === CombatModels.prototype.prepare
    ) {
      return
    }
    if (!models.loader || models.prepare !== CombatModels.prototype.prepare) {
      models.prepare(entities)
      return
    }
    this.#syncLoaderState(models)
    let unseen = null
    for (let i = 0; i < entities.length; i++) {
      const e = entities[i]
      const kind = e.kind
      if (this.preparedKinds.has(kind)) continue
      this.preparedKinds.add(kind)
      if (kind?.startsWith('wc3_')) (unseen ??= []).push(e)
    }
    if (unseen) {
      models.prepare(unseen)
      this.#lastRequestedSize = models.requested?.size ?? 0
    }
  }

  spellKey(id) {
    let key = this.spellKeyCache.get(id)
    if (!key) {
      key = 'wcfx_s' + id
      this.spellKeyCache.set(id, key)
    }
    return key
  }

  loadModel(models, key) {
    if (!models || !key) return
    if (!models.loader && models.load === CombatModels.prototype.load) return
    if (!models.loader || models.load !== CombatModels.prototype.load) {
      models.load?.(key)
      return
    }
    this.#syncLoaderState(models)
    if (this.checkedModelKeys.has(key)) return
    this.checkedModelKeys.add(key)
    models.load(key)
    this.#lastRequestedSize = models.requested?.size ?? 0
  }

  sortVisible(visible, time, priorityFn) {
    const b4 = this.#b4, b3 = this.#b3, b1 = this.#b1, b0 = this.#b0
    b4.length = b3.length = b1.length = b0.length = 0
    for (let i = 0; i < visible.length; i++) {
      const s = visible[i]
      const r = priorityFn(s, time)
      if (r === 4) b4.push(s)
      else if (r === 3) b3.push(s)
      else if (r === 1) b1.push(s)
      else if (r === 0) b0.push(s)
      else {
        b4.length = b3.length = b1.length = b0.length = 0
        visible.sort((a, b) => priorityFn(b, time) - priorityFn(a, time))
        return
      }
    }
    let k = 0
    for (let i = 0; i < b4.length; i++) visible[k++] = b4[i]
    for (let i = 0; i < b3.length; i++) visible[k++] = b3[i]
    for (let i = 0; i < b1.length; i++) visible[k++] = b1[i]
    for (let i = 0; i < b0.length; i++) visible[k++] = b0[i]
    b4.length = b3.length = b1.length = b0.length = 0
  }

  setFrameAuraActors(actorsList) {
    this.#frameAuraActors = actorsList
  }

  consumeAuraActors(fallbackActors) {
    const list = this.#frameAuraActors
    this.#frameAuraActors = null
    if (!list) return fallbackActors
    this.#auraView.list = list
    return this.#auraView
  }

  reset() {
    this.endDraw()
  }
}
