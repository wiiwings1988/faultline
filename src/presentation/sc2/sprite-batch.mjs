import {
  DynamicDrawUsage, InstancedBufferGeometry, InstancedInterleavedBuffer,
  InstancedMesh, InterleavedBufferAttribute, Sprite,
} from 'three'
import {attribute} from 'three/tsl'

// Keep SpriteNodeMaterial's native camera-facing quad, projection and UV
// convention. One interleaved upload per run carries the changing state.
export const instanceFields = {
  position: attribute('vfxOrigin', 'vec3'),
  shape: attribute('vfxShape', 'vec4'),
  tint: attribute('vfxTint', 'vec4'),
  uv: attribute('vfxFrame', 'vec4'),
  next: attribute('vfxNext', 'vec4'),
}
const stride = 19

function makeBatch(material, capacity) {
  const object = new Sprite(material)
  // Sprite's original geometry is shared by *all* sprites in Three.
  // r187 keys multi-count Sprites by UUID. Geometry instancing draws the
  // same quads but lets all slots of a mode reuse the warmed node graph.
  const geometry = object.geometry = new InstancedBufferGeometry().copy(object.geometry)
  const data = new InstancedInterleavedBuffer(new Float32Array(stride * capacity), stride)
  data.setUsage(DynamicDrawUsage)
  geometry.setAttribute('vfxOrigin', new InterleavedBufferAttribute(data, 3, 0))
  geometry.setAttribute('vfxShape', new InterleavedBufferAttribute(data, 4, 3))
  geometry.setAttribute('vfxTint', new InterleavedBufferAttribute(data, 4, 7))
  geometry.setAttribute('vfxFrame', new InterleavedBufferAttribute(data, 4, 11))
  geometry.setAttribute('vfxNext', new InterleavedBufferAttribute(data, 4, 15))
  geometry.instanceCount = 2
  object.matrixAutoUpdate = false
  object.frustumCulled = false
  object.name = 'sc2.particles.' + material.userData.vfxMode
  return {object, geometry, material, data, group: null, clippingContext: null}
}

function fill(batch, items, first, end) {
  const {object, material, data} = batch
  const a = data.array
  for (let i = first, k = 0; i < end; i++, k += stride) {
    const {object: sprite, material: m} = items[i]
    const matrix = sprite.matrixWorld.elements
    a[k] = matrix[12]
    a[k+1] = matrix[13]
    a[k+2] = matrix[14]
    // Same lengths as SpriteNodeMaterial.setupPositionView, including any
    // world scaling. Sprite rotation lives on its material, not its matrix.
    a[k+3] = Math.sqrt(matrix[0]**2 + matrix[1]**2 + matrix[2]**2)
    a[k+4] = Math.sqrt(matrix[4]**2 + matrix[5]**2 + matrix[6]**2)
    a[k+5] = m.rotation
    a[k+6] = m.vfxParams.x
    a[k+7] = m.color.r
    a[k+8] = m.color.g
    a[k+9] = m.color.b
    a[k+10] = m.opacity
    m.vfxSubUv.toArray(a, k+11)
    m.vfxSubUvNext.toArray(a, k+15)
  }
  batch.geometry.instanceCount = end - first
  object.renderOrder = items[first].renderOrder
  material.map = items[first].material.map
  batch.clippingContext = items[first].clippingContext
  data.clearUpdateRanges()
  data.addUpdateRange(0, batch.geometry.instanceCount * stride)
  data.needsUpdate = true
}

// Only the opaque brass shares this geometry and material. Double-sided
// transparent beams must keep Three's per-object back/front pass ordering.
function casingBatch(geometry, material, capacity) {
  const object = new InstancedMesh(geometry, material, capacity)
  object.instanceMatrix.setUsage(DynamicDrawUsage)
  object.frustumCulled = false
  object.matrixAutoUpdate = false
  object.name = 'sc2.casings'
  return {object, geometry, material, group: null, clippingContext: null}
}

function fillCasings(batch, items, first, end) {
  const {object} = batch
  const head = items[first]
  for (let i = first; i < end; i++) object.setMatrixAt(i-first, items[i].object.matrixWorld)
  object.count = end - first
  object.renderOrder = head.renderOrder
  batch.clippingContext = head.clippingContext
  object.instanceMatrix.clearUpdateRanges()
  object.instanceMatrix.addUpdateRange(0, object.count * 16)
  object.instanceMatrix.needsUpdate = true
}

function release(batch) {
  if (batch.object.isInstancedMesh) batch.object.dispose()
  else {
    batch.geometry.dispose()
    batch.material.dispose()
  }
}

// r187 supplies these lists *after* all opaque and transparent objects,
// including other systems' smoke and shields, are sorted and frustum culled.
// Compact only adjacent runs and leave the renderer-owned list untouched.
const installed = new WeakMap()
function hook(renderer) {
  const original = renderer._renderObjects
  const own = Object.hasOwn(renderer, '_renderObjects')
  const clients = new Set()
  function submit(items, camera, scene, lights, passId) {
    if (items.length > 1 && passId == null && !scene.overrideMaterial && !this._precompilationState &&
        camera.isOrthographicCamera && !camera.isArrayCamera && !this.getRenderObjectFunction?.()) {
      const target = this.getRenderTarget()
      for (const client of clients) {
        if (client.target === target && client.scene === scene) items = client.compact(items)
      }
    }
    return original.call(this, items, camera, scene, lights, passId)
  }
  renderer._renderObjects = submit
  const link = {clients, detach(client) {
    clients.delete(client)
    if (clients.size) return
    if (renderer._renderObjects === submit) {
      if (own) renderer._renderObjects = original
      else delete renderer._renderObjects
    }
    installed.delete(renderer)
  }}
  installed.set(renderer, link)
  return link
}

export class SpriteBatches {
  sprites = new WeakSet()
  buckets = new Map()
  output = []
  warmups = []

  constructor(makeMaterial, casing, brass) {
    this.makeMaterial = makeMaterial
    this.casing = casing
    this.brass = brass
  }

  attach(renderer, target) {
    if (!target || !renderer?.isWebGPURenderer || typeof renderer.getRenderTarget !== 'function' ||
        typeof renderer._renderObjects !== 'function') return
    this.target = target
    if (this.renderer === renderer) return
    this.link?.detach(this)
    this.renderer = renderer
    this.link = installed.get(renderer) ?? hook(renderer)
    this.link.clients.add(this)
  }

  mount(scene, object) {
    this.scene = scene
    if (object.isSprite) this.sprites.add(object)
    scene.add(object)
  }

  untrack(sprite) {
    this.sprites.delete(sprite)
  }

  reset() {
    this.scene = null
    this.output.length = 0
  }

  eligible(item) {
    const sp = item.object
    return this.sprites.has(sp) && !item.group && item.material === sp.material &&
      sp.count === 1 && sp.center.x === .5 && sp.center.y === .5 && item.geometry === sp.geometry
  }

  isCasing({object, geometry, material, group}) {
    return geometry === this.casing && material === this.brass && !material.transparent &&
      !group && !object.isInstancedMesh && object.material === material && object.geometry === geometry &&
      !object.castShadow && !object.receiveShadow
  }

  // Retain the pipeline references while the game is running. The warmup
  // drawables are not reused for live runs while async compilation is pending.
  warm(mode, map) {
    const batch = makeBatch(this.makeMaterial(mode), 2)
    batch.material.map = map
    this.warmups.push(batch)
    return batch.object
  }

  warmCasings() {
    const batch = casingBatch(this.casing, this.brass, 2)
    this.warmups.push(batch)
    return batch.object
  }

  releaseWarm() {
    for (const batch of this.warmups) batch.object.removeFromParent()
  }

  take(mode, length) {
    let capacity = 4
    while (capacity < length) capacity *= 2
    const key = mode + capacity
    let bucket = this.buckets.get(key)
    if (!bucket) {
      bucket = {used: 0, items: []}
      this.buckets.set(key, bucket)
    }
    const slot = bucket.used++
    return bucket.items[slot] ??= mode === 'brass'
      ? casingBatch(this.casing, this.brass, capacity)
      : makeBatch(this.makeMaterial(mode), capacity)
  }

  compact(items) {
    const result = this.output
    result.length = 0
    for (const bucket of this.buckets.values()) bucket.used = 0
    for (let i = 0; i < items.length;) {
      const head = items[i], material = head.material
      const casing = this.isCasing(head)
      if (!casing && (!this.eligible(head) || !material.map)) {
        result.push(head)
        i++
        continue
      }
      const mode = casing ? 'brass' : material.userData.vfxMode
      let end = i + 1
      while (end < items.length) {
        const next = items[end]
        if (next.material.map !== material.map || next.renderOrder !== head.renderOrder ||
            next.groupOrder !== head.groupOrder || next.clippingContext !== head.clippingContext) break
        if (casing ? !this.isCasing(next) : !this.eligible(next) || next.material.userData.vfxMode !== mode) break
        end++
      }
      if (end === i + 1) result.push(head)
      else {
        const batch = this.take(mode, end-i)
        if (casing) fillCasings(batch, items, i, end)
        else fill(batch, items, i, end)
        result.push(batch)
      }
      i = end
    }
    return result
  }

  dispose() {
    this.link?.detach(this)
    this.renderer = this.link = this.scene = this.target = null
    this.output.length = 0
    this.releaseWarm()
    for (const batch of this.warmups) release(batch)
    this.warmups.length = 0
    for (const bucket of this.buckets.values()) for (const batch of bucket.items) release(batch)
    this.buckets.clear()
  }
}
