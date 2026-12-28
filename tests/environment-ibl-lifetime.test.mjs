import test from 'node:test'
import assert from 'node:assert/strict'
import {CubeTexture, Scene} from 'three'
import {PMREMGenerator} from 'three/webgpu'
import {BattlefieldIBL} from '../src/presentation/stage/ibl.mjs'

function fixture(t, webgpu) {
  const live = new Set(), copies = []
  const widths = [256, 128, 64, 32, 16, 8]
  const bake = t.mock.method(PMREMGenerator.prototype, 'fromScene', () => {
    const texture = new CubeTexture()
    texture.isPMREMTexture = true
    texture.mipmaps = widths.map(width => ({width, height: width}))
    live.add(texture)
    return {texture, dispose() { assert.ok(live.delete(texture), 'double release') }}
  })
  const renderer = {
    isWebGPURenderer: true, backend: {isWebGPUBackend: webgpu},
    copyTextureToTexture(source, target, box, offset, srcMip, dstMip) {
      assert.ok(webgpu)
      assert.ok(live.has(source) && live.has(target))
      assert.notEqual(source, target)
      assert.equal(srcMip, dstMip)
      assert.deepEqual(box.min.toArray(), [0, 0, 0])
      assert.deepEqual(box.max.toArray(), [widths[srcMip], widths[srcMip], 6])
      copies.push({source, target, srcMip})
    },
  }
  const ibl = new BattlefieldIBL(), scene = new Scene()
  t.after(() => {
    ibl.dispose()
    assert.equal(live.size, 0)
  })
  const apply = (style, weather) => ibl.apply(renderer, scene, {style, weather})
  function warm(style) {
    const n = copies.length
    for (let i = 0; i <= 3; i++) {
      const more = ibl.prewarmNextWeather(renderer, {style, weather: 'clear'})
      assert.ok(live.size <= 12)
      assert.equal(copies.length, n, 'idle baking changed the live sky')
      if (!more) return
    }
    assert.fail('weather warm-up did not drain')
  }
  return {apply, warm, scene, live, copies, bake}
}

test('WebGPU retains one sampled PMREM cube through biome eviction and copies all prefiltered mips', t => {
  const {apply, warm, scene, live, copies, bake} = fixture(t, true)
  const cube = apply('tree', 'clear')
  const node = scene.environmentNode
  for (const style of ['road', 'jungle', 'badlands', 'orbital', 'facility', 'desert', 'glacier', 'twilight', 'road']) {
    assert.equal(apply(style, 'clear'), cube)
    warm(style)
    const before = bake.mock.callCount()
    copies.length = 0
    assert.equal(apply(style, 'rain'), cube)
    assert.equal(apply(style, 'rain'), cube)
    assert.equal(bake.mock.callCount(), before)
    assert.equal(scene.environmentNode, node)
    assert.ok(live.has(cube))
    assert.deepEqual(copies.map(c => c.srcMip), [0, 1, 2, 3, 4, 5])
    assert.ok(copies.every(c => c.source === copies[0].source && c.target === cube))
  }
  assert.ok(bake.mock.callCount() > 12)
})

test('WebGL fallback retains its current texture and bounds idle weather bakes', t => {
  const {apply, warm, live} = fixture(t, false)
  const first = apply('tree', 'clear')
  for (const style of ['road', 'jungle', 'badlands', 'orbital', 'facility', 'volcanic', 'glacier']) warm(style)
  assert.ok(live.has(first))
  assert.notEqual(apply('glacier', 'snow'), first)
})
