import assert from 'node:assert/strict'
import test from 'node:test'
import {BoxGeometry, Group, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene} from 'three'
import {Sc2ModelFactory} from '../src/presentation/models/sc2/index.mjs'
import {getTslMeta} from '../src/presentation/models/tsl-node-material.mjs'

// Control the two GLB arrival times while keeping the real view, death rig and pool.
function tanks(t, {pending = false, deathReady = true} = {}) {
  const factory = new Sc2ModelFactory()
  factory.setDeferPrewarm(true)
  const live = {scene: new Group(), animations: []}
  live.scene.name = 'tank.live'
  const wreck = new Mesh(new BoxGeometry(), new MeshStandardMaterial())
  const death = {scene: new Group(), animations: []}
  death.scene.add(wreck)
  const load = Promise.withResolvers()
  factory.loadGltf = () => load.promise
  factory.getResolvedGltf = key => {
    if (key === 'siege_tank') return pending ? null : live
    if (key === 'siege_tank_death' && deathReady) return death
    return null
  }
  if (!pending) load.resolve(live)
  t.after(() => {
    factory.dispose()
    wreck.geometry.dispose()
    wreck.material.dispose()
  })
  return {
    create: id => factory.create('siege_tank', 'sc2_siege_tank', 1, id),
    async finishLoad() {
      load.resolve(live)
      await load.promise
    },
  }
}

for (const deathReady of [true, false]) {
  test(`late tank model mounts only on survivors (death rig ready: ${deathReady})`, async t => {
    const {create, finishLoad} = tanks(t, {pending: true, deathReady})
    const victim = create(1), survivor = create(2)
    const pose = victim.fall({subject: {id: 1}, deathType: 'normal'})
    try {
      assert.equal(Boolean(pose), deathReady)
      await finishLoad()
      assert.ok(survivor.root.getObjectByName('tank.live'))
      assert.equal(victim.root.getObjectByName('tank.live'), undefined)
      if (deathReady) assert.equal(pose.skin.parent, victim.root)
    } finally {
      pose?.dispose()
      victim.dispose()
      survivor.dispose()
    }
  })
}

test('a recycled tank sheds the entire death group on every use', t => {
  const {create} = tanks(t)
  const tank = create(1)
  for (let id = 1; id <= 3; id++) {
    if (id > 1) assert.equal(create(id), tank)
    assert.ok(tank.root.getObjectByName('tank.live').visible)
    const pose = tank.fall({subject: {id}, deathType: 'normal'})
    assert.equal(pose.skin.parent, tank.root)
    assert.equal(tank.root.getObjectByName('tank.live').visible, false)
    pose.dispose()
    tank.dispose()
    assert.equal(pose.skin.parent, null)
    assert.equal(tank.root.getObjectByName('sc2.death-group'), undefined)
  }
})

for (const decoded of [true, false]) {
  test(`tank pose promotion queues a shader even when idle decode finished: ${decoded}`, async t => {
    const bytes = Promise.withResolvers()
    let loads = 0
    const factory = new Sc2ModelFactory({
      loadLowPriorityBinary() { loads++; return bytes.promise },
    })
    t.after(() => factory.dispose())
    const key = 'siege_tank_morph'
    const first = factory.loadGltf(key, 'idle')
    bytes.resolve(new TextEncoder().encode(JSON.stringify({asset: {version: '2.0'}, scenes: [{nodes: []}]})))
    if (decoded) {
      await first
      assert.equal(factory.hasPendingLiveGpuPrewarm(), false)
    }
    assert.equal(factory.loadGltf(key, 'live'), first)
    await first
    assert.equal(loads, 1)
    assert.equal(factory.hasPendingLiveGpuPrewarm(), true)
  })
}

test('offscreen tank wrecks compile even with queued textures and restore culling before reuse', async t => {
  const factory = new Sc2ModelFactory()
  const root = new Group()
  const mesh = new Mesh(new BoxGeometry(), new MeshStandardMaterial())
  mesh.name = 'tank.hull'
  const hidden = mesh.clone()
  hidden.name = 'tank.hidden'
  hidden.visible = false
  root.add(mesh, hidden)
  const key = 'siege_tank_death', kind = 'sc2_siege_tank'
  const gltf = {scene: root, animations: []}
  t.after(() => {
    factory.dispose()
    mesh.geometry.dispose()
    mesh.material.dispose()
  })
  factory.getResolvedGltf = () => gltf
  factory.vfx.pumpGpuPrewarm = () => 1
  factory.enqueueDeathPrewarm(key, 0, kind)
  let warmed
  const renderer = {compile(group) {
    warmed = group.getObjectByName('tank.hull')
    assert.equal(warmed.frustumCulled, false)
    assert.equal(group.getObjectByName('tank.hidden').visible, false)
  }}
  for (let i = 0; i < 8 && !warmed; i++) {
    factory.pumpGpuPrewarm(renderer, new Scene(), new PerspectiveCamera(), 1)
    await Promise.resolve()
  }
  assert.ok(warmed)
  assert.equal(warmed.frustumCulled, true)
  // The factory converts both GLB surfaces to the same team material before
  // Remains temporarily substitutes the wreck shader for precompilation.
  const restored = warmed.parent.getObjectByName('tank.hidden').material
  assert.equal(restored, warmed.material)
  assert.equal(getTslMeta(restored).templateSource, mesh.material)
  assert.equal(restored.wreckParams, undefined)
  assert.equal(factory.acquireDeathRig(key, gltf, 0, kind).deathRoot.getObjectByName('tank.hull'), warmed)
})
