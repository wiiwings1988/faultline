import test from 'node:test'
import assert from 'node:assert/strict'
import {DoubleSide, Matrix4, Mesh, OrthographicCamera, PerspectiveCamera, Scene, Sprite, Vector3} from 'three'
import {Sc2VfxRuntime} from '../src/presentation/sc2/vfx-runtime.mjs'

const camera = new OrthographicCamera()
class Renderer {
  isWebGPURenderer = true
  target = {}
  getRenderTarget() { return this.target }
  getRenderObjectFunction() { return this.custom }
  _renderObjects(items) { return items.slice() }
}

async function battle(t, renderer = new Renderer(), scene = new Scene()) {
  const sheet = () => ({width: 256, height: 256, close() {}})
  const pack = {
    textures: {blueboom1: sheet(), smoke: sheet(), hd: sheet(), firestreak7: sheet(), gunflash1: sheet(), sparks4: sheet()},
    emitters: {
      cloud: [{texture: 'smoke'}, {texture: 'smoke', additive: true}, {texture: 'hd'}],
    },
  }
  const fx = new Sc2VfxRuntime({async loadModule(path) {
    return path.endsWith('vfx-terran.js') ? {default: pack} : {}
  }})
  t.after(() => fx.dispose())
  fx.pumpGpuPrewarm(renderer, 0, renderer.target)
  await fx.ensureLoaded()
  fx.getFrames('hd')[0].tex.userData.premultipliedHd = true
  const submit = items => renderer._renderObjects(items, camera, scene, {})
  return {fx, scene, renderer, submit}
}

function item(object) {
  return {object, material: object.material, geometry: object.geometry, renderOrder: object.renderOrder,
    groupOrder: 0, group: null, clippingContext: null}
}

function verifyBatch(run, originals) {
  const source = originals[0].material
  assert.equal(run.geometry.isInstancedBufferGeometry, true)
  assert.equal(run.geometry.instanceCount, originals.length)
  assert.notEqual(run.geometry, originals[0].geometry)
  assert.equal(run.material.map, source.map)
  assert.equal(run.material.userData.vfxMode, source.userData.vfxMode)
  for (const key of ['blending','blendEquation','blendSrc','blendDst','blendSrcAlpha','blendDstAlpha',
    'transparent','depthTest','depthWrite','toneMapped','sizeAttenuation']) {
    assert.equal(run.material[key], source[key], key)
  }
  const attrs = run.geometry.attributes
  function check(name, i, values) {
    const attribute = attrs[name]
    assert.equal(attribute.data.isInstancedInterleavedBuffer, true)
    assert.equal(attribute.itemSize, values.length)
    values.forEach((n, j) => assert.equal(attribute.getComponent(i, j), Math.fround(n), name))
  }
  originals.forEach(({object, material: m}, i) => {
    const w = object.matrixWorld.elements
    check('vfxOrigin', i, w.slice(12, 15))
    check('vfxShape', i, [Math.hypot(...w.slice(0, 3)), Math.hypot(...w.slice(4, 7)), m.rotation, m.vfxParams.x])
    check('vfxTint', i, [m.color.r, m.color.g, m.color.b, m.opacity])
    check('vfxFrame', i, m.vfxSubUv.toArray())
    check('vfxNext', i, m.vfxSubUvNext.toArray())
  })
}

test('full particle budget preserves the sorted sequence, world transform and both animated frames', async t => {
  const {fx, scene, submit} = await battle(t)
  for (let i = 0; i < 320; i++) fx.emitHeroExplosion(scene, i, i*.2, -i, 1+i/320, 'blue', i, 0)
  scene.scale.set(2, 1.25, 1)
  scene.rotation.y = .2
  scene.position.set(234, 5, -100)
  assert.equal(scene.children.length, 320)
  const items = Object.freeze(scene.children.map(item).reverse().map(entry => Object.freeze(entry)))
  let previous
  for (const time of [.05, .49, .61]) {
    fx.draw(time)
    scene.updateMatrixWorld(true)
    const list = submit(items)
    assert.equal(list.length, 1)
    verifyBatch(list[0], items)
    assert.equal(items.some(s => s.material.vfxParams.x > .001), time > .34)
    if (previous) assert.equal(list[0].geometry, previous.geometry)
    previous = list[0]
  }
  assert.equal(new Sprite().geometry.getAttribute('vfxOrigin'), undefined)
  fx.draw(2)
  assert.equal(scene.children.length, 0)
  assert.equal(submit(items).length, 320, 'returned sprites may later be used by other effects')
})

test('only contiguous runs with matching blend, texture, grouping and clip state can coalesce', async t => {
  const {fx, scene, submit} = await battle(t)
  fx.emitM3Group(scene, 'cloud', 0, 0, 0, 1, 0)
  fx.emitM3Group(scene, 'cloud', 2, 4, 6, 2, 0)
  fx.draw(.1)
  scene.updateMatrixWorld(true)
  const byMode = mode => scene.children.filter(s => s.material.userData.vfxMode === mode).map(item)
  const a = byMode('normal'), b = byMode('additive'), c = byMode('premult')
  assert.deepEqual([a.length, b.length, c.length], [6, 6, 6])
  const beam = item(new Mesh())
  const list = submit([...a.slice(0, 2), beam, ...a.slice(2), ...b, ...c])
  assert.equal(list.length, 5)
  assert.equal(list[1], beam)
  verifyBatch(list[0], a.slice(0, 2))
  verifyBatch(list[2], a.slice(2))
  verifyBatch(list[3], b)
  verifyBatch(list[4], c)
  for (const barrier of [{renderOrder: 333}, {groupOrder: 23}, {clippingContext: {}}, {group: {}}]) {
    const changed = {...a[1], ...barrier}
    const out = submit([a[0], changed, ...a.slice(2)])
    assert.equal(out.length, 3)
    assert.equal(out[0], a[0])
    assert.equal(out[1], changed)
    verifyBatch(out[2], a.slice(2))
  }
  a[1].material.map = c[0].material.map
  const out = submit(a)
  assert.equal(out.length, 3)
  assert.equal(out[1], a[1])
  a[2].object.center.x = 0
  assert.equal(submit(a)[2], a[2])
})

test('hooks stay local to each battle and restore the renderer after the last client leaves', async t => {
  const {fx, renderer, scene, submit} = await battle(t)
  const other = await battle(t, renderer, scene)
  const separate = new Renderer()
  assert.equal(separate._renderObjects, Renderer.prototype._renderObjects)
  for (const field of [fx, other.fx]) {
    for (let i = 0; i < 2; i++) field.emitHeroExplosion(scene, i, 0, 0, 1, 'blue', i, 0)
    field.draw(.1)
  }
  scene.updateMatrixWorld(true)
  const items = scene.children.map(item)
  const grouped = submit(items)
  assert.equal(grouped.length, 2)
  verifyBatch(grouped[0], items.slice(0, 2))
  verifyBatch(grouped[1], items.slice(2))
  assert.equal(renderer._renderObjects(items, new PerspectiveCamera(), scene).length, 4)
  assert.equal(renderer._renderObjects(items, camera, new Scene()).length, 4)
  assert.equal(renderer._renderObjects(items, camera, scene, {}, 'backSide').length, 4)
  const target = renderer.target
  renderer.target = {}
  assert.equal(submit(items).length, 4)
  renderer.target = target
  scene.overrideMaterial = {}
  assert.equal(submit(items).length, 4)
  scene.overrideMaterial = null
  renderer.custom = () => {}
  assert.equal(submit(items).length, 4)
  renderer.custom = null
  renderer._precompilationState = {}
  assert.equal(submit(items).length, 4)
  renderer._precompilationState = null
  let disposed = 0
  grouped[0].geometry.addEventListener('dispose', () => disposed++)
  fx.dispose()
  assert.equal(disposed, 1)
  assert.equal(submit(items).length, 3)
  other.fx.dispose()
  assert.equal(Object.hasOwn(renderer, '_renderObjects'), false)
  assert.equal(submit(items).length, 4)
})

test('one field prewarm uses live lighting and camera without mounting representatives or changing culling', async t => {
  const {fx, renderer, scene} = await battle(t)
  const cam = new OrthographicCamera()
  cam.position.set(750, 500, 302)
  const calls = []
  renderer.setRenderTarget = rt => { renderer.target = rt }
  renderer.compileAsync = async (holder, eye, targetScene) => {
    calls.push({holder, eye, targetScene, rt: renderer.target, items: [...holder.children]})
  }
  const rt = renderer.target
  renderer.target = null
  fx.pumpGpuPrewarm(renderer, 1, rt, scene, cam)
  fx.pumpGpuPrewarm(renderer, 1, rt, scene, cam)
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(calls.length, 1)
  const warm = calls[0]
  assert.equal(warm.eye, cam)
  assert.equal(warm.targetScene, scene)
  assert.equal(warm.rt, rt)
  assert.equal(renderer.target, null)
  assert.equal(warm.holder.isGroup, true)
  assert.equal(warm.holder.children.length, 0)
  assert.equal(scene.children.length, 0)
  assert.deepEqual(cam.position.toArray(), [750, 500, 302])
  assert.equal(warm.items.filter(o => o.geometry.isInstancedBufferGeometry).length, 4)
  const casingBatches = warm.items.filter(o => o.isInstancedMesh)
  assert.equal(casingBatches.length, 1)
  assert.equal(casingBatches[0].name, 'sc2.casings')
  fx.emitHeroExplosion(scene, 1, 2, 3, 1, 'blue', 1, 0)
  assert.ok(warm.items.includes(scene.children[0]))
  assert.equal(scene.children[0].frustumCulled, true)
})

test('brass retains each matrix and double-sided cones and streaks keep their per-object pass order', async t => {
  const {fx, scene, submit} = await battle(t)
  for (let i = 0; i < 6; i++) {
    assert.equal(fx.emitLaunch(scene, new Vector3(15, 36, 8*i), new Vector3(200, 10, i), 'GuassRifle', i+3, 0), true)
  }
  fx.draw(.03)
  scene.updateMatrixWorld(true)
  const casings = scene.children.filter(o => o.isMesh).map(item)
  const groups = scene.children.filter(o => o.isGroup)
  assert.equal(casings.length, 6)
  assert.equal(groups.length, 12)
  const beam = (i, j) => groups.filter((_, idx) => idx%2 === i).map(g => item(g.children[j]))
  const a = beam(0, 0), b = beam(0, 1), c = beam(1, 0), d = beam(1, 1)
  const marker = item(new Mesh())
  function verify(run, input) {
    assert.equal(run.object.count, input.length)
    assert.equal(run.geometry, input[0].geometry)
    input.forEach(({object, material}, i) => {
      const matrix = new Matrix4()
      run.object.getMatrixAt(i, matrix)
      assert.deepEqual(matrix.elements, object.matrixWorld.elements.map(Math.fround))
      for (const key of ['map','side','opacity','blending','depthWrite','toneMapped']) {
        assert.equal(run.material[key], material[key])
      }
      assert.ok(run.material.color.equals(material.color))
    })
  }
  const opaque = submit([...casings.slice(0,2), marker, ...casings.slice(3)])
  assert.equal(opaque.length, 3)
  assert.equal(opaque[1], marker)
  assert.equal(opaque[0].material, casings[0].material)
  verify(opaque[0], casings.slice(0,2))
  verify(opaque[2], casings.slice(3))
  const sorted = [...a, ...c, marker, ...b, ...d]
  const transparent = submit(sorted)
  assert.equal(transparent.length, sorted.length)
  sorted.forEach((entry, i) => {
    assert.equal(transparent[i], entry)
    if (entry === marker) return
    assert.equal(entry.material.side, DoubleSide)
    assert.equal(entry.material.forceSinglePass, false)
  })
  fx.draw(.22)
  scene.updateMatrixWorld(true)
  assert.equal(scene.children.length, 6)
  verify(submit(casings)[0], casings)
  fx.draw(.8)
  assert.equal(scene.children.length, 0)
})
