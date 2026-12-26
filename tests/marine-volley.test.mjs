import assert from 'node:assert/strict'
import test from 'node:test'
import {Group} from 'three'
import {RifleFlashes, MARINE_BURST_PULSES, RIFLE_PULSES} from '../src/presentation/models/marine/flash.mjs'

test('a volley shares shaders but records each muzzle at its own pulse times', t => {
  const kit = new RifleFlashes()
  const rifle = (x, pulses) => {
    const parent = new Group()
    parent.position.x = x
    const effect = kit.create(parent, pulses)
    const mesh = parent.getObjectByName('RifleFlash')
    return {parent, effect, mesh, material: mesh.material}
  }
  const a = rifle(12, MARINE_BURST_PULSES), b = rifle(28, MARINE_BURST_PULSES), old = rifle(56, RIFLE_PULSES)
  t.after(() => {
    for (const gun of [a, b, old]) gun.effect.dispose()
    kit.dispose()
  })
  assert.notEqual(a.material, b.material)
  assert.equal(a.material.vertexNode, b.material.vertexNode)
  assert.equal(a.material.colorNode, b.material.colorNode)
  assert.notEqual(a.material.vertexNode, old.material.vertexNode)
  a.effect.update(.03, 1)
  b.effect.update(.11, 2)
  a.parent.position.x = 17
  a.effect.update(.23, 1)
  const poses = gun => gun.material.uniforms.releasePose.value.map(m => m.elements[12])
  assert.deepEqual(poses(a), [12, 17, 0])
  assert.deepEqual(poses(b), [28, 0, 0])
  assert.notEqual(a.material.uniforms.seed.value, b.material.uniforms.seed.value)
  a.effect.update(Infinity, 1)
  assert.equal(a.mesh.visible, false)
  assert.equal(b.mesh.visible, true)
  assert.equal(b.material.uniforms.age.value, .11)
})
