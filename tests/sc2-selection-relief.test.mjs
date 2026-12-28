import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {D} from '../src/domain/shared.ts'
import {ActorLayer} from '../src/presentation/stage/actors.mjs'
import {SelectionRingKit} from '../src/presentation/stage/selection-rings.mjs'

const height = (x,z) => x*.09 + z*.23 + Math.sin(x*.021)

function checkRelief(actor) {
  const {ring,ringScale,base,e} = actor
  const steps = Math.max(4, Math.min(20, Math.ceil(D[e.kind].r/5)))
  const pos = ring.geometry.attributes.position
  assert.equal(pos.count, (steps+1)**2)
  assert.equal(ring.geometry.index.count, 6*steps*steps)
  for (let i = 0; i < pos.count; i++) {
    const y = height(base.position.x + pos.getX(i)*ringScale, base.position.z + pos.getZ(i)*ringScale)
    assert.equal(pos.getY(i), Math.fround(y - base.position.y))
  }
}

test('first hover or selection fits the original grid, without modifying the shared flat ring', () => {
  const rings = new SelectionRingKit()
  const flat = rings.createMesh({kind:'sc2_marine'}, false)
  const template = flat.geometry.attributes.position.array.slice()
  let freed = 0
  rings.flatPlane.addEventListener('dispose', () => freed++)
  for (const kind of ['sc2_marine','sc2_siege_tank','sc2_command_center']) {
    const e = {kind,team:0,id:1}
    const ring = rings.createMesh(e, true)
    const actor = {e,ring,relief:true,base:{position:new T.Vector3(7,height(7,20),20)},ringScale:rings.ringScaleFor(kind)}
    assert.equal(ring.geometry, flat.geometry)
    rings.beginFrame(new Set([e.id]), 1)
    rings.updateActorRing(actor, e, true, true)
    rings.fitRelief(ring, actor.base.position, actor.ringScale, height)
    assert.ok(ring.scale.x > actor.ringScale)
    assert.equal(ring.scale.y, 1)
    checkRelief(actor)
    let released = 0
    ring.geometry.addEventListener('dispose', () => released++)
    rings.releaseRelief(ring)
    rings.releaseRelief(ring)
    assert.equal(released, 1)
    assert.equal(freed, 0)
  }
  assert.deepEqual(flat.geometry.attributes.position.array, template)
  rings.dispose()
  assert.equal(freed, 1)
})

test('actor admission shares inactive planes, preserves viewer colors, refits on movement and releases each grid once', t => {
  const doc = globalThis.document
  globalThis.document = {createElement: () => ({getContext: () => ({
    createRadialGradient: () => ({addColorStop() {}}), fillRect() {},
  })})}
  t.after(() => {
    if (doc === undefined) delete globalThis.document
    else globalThis.document = doc
  })
  const layer = new ActorLayer(new T.Scene(), null, height)
  t.after(() => layer.dispose())
  layer.groundHeightAt = height
  layer.skinMode = 'sc2'
  layer.sc2.create = () => ({root:new T.Group(),contactDecal:false,update(){},dispose(){}})
  const units = Array.from({length:200}, (_,i) => ({
    id:i+1, kind:'sc2_marine', team:i%2, x:10+i*4, y:13, angle:0,
  }))
  const flat = layer.rings.flatPlane
  let freed = 0
  flat.addEventListener('dispose', () => freed++)
  layer.sync(units, [], 0, {viewerTeam:1})
  // No one should enumerate the entire snapshot to pass an alternate team.
  Object.defineProperty(units[0], 'extra', {enumerable:true,get:() => assert.fail('copied snapshot')})
  layer.animate(units, 0, new Set(), false)
  assert.ok([...layer.actors.values()].every(a => a.ring.geometry === flat && !a.ring.visible))
  const first = layer.actors.get(1), second = layer.actors.get(2)
  layer.animate(units, .02, new Set([1]), false, .02, 2)
  assert.equal(first.ring.material, layer.rings.getSolidMaterial(D.sc2_marine.r, 1))
  assert.equal(second.ring.material, layer.rings.getHoverMaterial(D.sc2_marine.r, 0))
  assert.notEqual(first.ring.geometry, second.ring.geometry)
  checkRelief(first)
  checkRelief(second)
  const own = first.ring.geometry
  let released = 0
  own.addEventListener('dispose', () => released++)
  units[0].x += 11
  layer.animate(units, .04, new Set([1]), false)
  assert.equal(first.ring.geometry, own)
  checkRelief(first)
  layer.remove(1)
  layer.reset()
  assert.equal(released, 1)
  assert.equal(freed, 0)
})
