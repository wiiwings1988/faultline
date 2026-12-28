import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import {Sc2ModelFactory} from '../src/presentation/models/sc2/index.mjs'
import {updateFieldMatrices} from '../src/presentation/stage/field-matrices.mjs'

function setup(t) {
  const factory = new Sc2ModelFactory()
  factory.setDeferPrewarm(true)
  const scene = new T.Scene()
  const joint = new T.Bone(), hull = new T.Mesh(new T.BoxGeometry(), new T.MeshStandardMaterial())
  joint.name = 'joint'
  hull.name = 'hull'
  const live = {scene: new T.Group().add(joint), animations: []}
  const track = new T.NumberKeyframeTrack('hull.position[y]', [0,1], [0,.5])
  const death = {scene: new T.Group().add(hull), animations: [new T.AnimationClip('Death', 1, [track])]}
  factory.getResolvedGltf = key => key === 'siege_tank' ? live : key === 'siege_tank_death' ? death : null
  factory.loadGltf = async key => factory.getResolvedGltf(key)
  const views = new Set()
  t.after(() => {
    for (const view of views) view.hardDispose()
    factory.dispose()
    hull.geometry.dispose()
    hull.material.dispose()
  })
  function create(id) {
    const view = factory.create('siege_tank','sc2_siege_tank',1,id)
    scene.add(view.root)
    views.add(view)
    return view
  }
  return {scene, create}
}

test('only the hidden source rests while the independent wreck animates, then the same rig resumes on reuse', t => {
  const {scene,create} = setup(t)
  const view = create(1)
  const joint = view.root.getObjectByName('joint'), original = joint.parent
  const initialOrder = view.root.children.slice()
  view.root.position.x = 12
  updateFieldMatrices(scene)
  assert.equal(joint.matrixWorld.elements[12], 12)
  const pose = view.fall({subject:{id:1}, deathType:'normal'})
  const hull = pose.skin.getObjectByName('hull')
  assert.equal(original.parent, view.root)
  assert.equal(original.visible, false)
  view.root.position.x = 74
  updateFieldMatrices(scene)
  const y = hull.matrixWorld.elements[13]
  pose.update(.5)
  updateFieldMatrices(scene)
  assert.equal(joint.matrixWorld.elements[12], 12)
  assert.equal(hull.matrixWorld.elements[12], 74)
  assert.ok(hull.matrixWorld.elements[13] > y)
  pose.dispose()
  view.dispose()

  assert.equal(create(2), view)
  assert.deepEqual(view.root.children, initialOrder)
  assert.ok(original.visible)
  view.root.position.x = 125
  updateFieldMatrices(scene)
  assert.equal(joint.matrixWorld.elements[12], 125)
  // A later unrelated visibility toggle must still update the same bones.
  original.visible = false
  view.root.position.x = 151
  updateFieldMatrices(scene)
  assert.equal(joint.matrixWorld.elements[12], 151)
})

test('morphing actors and in-place dismantling retain normal hidden matrix updates', t => {
  const {scene,create} = setup(t)
  for (const [id,deathType] of [[1,'normal'], [2,'timeout']]) {
    const view = create(id), joint = view.root.getObjectByName('joint')
    const subject = {id, morphTarget: id === 1 ? 'sc2_siege_tank_sieged' : undefined}
    const pose = view.fall({subject,deathType})
    joint.parent.visible = false
    view.root.position.x = 45
    updateFieldMatrices(scene)
    assert.equal(joint.matrixWorld.elements[12], 45)
    pose.dispose?.()
    view.dispose()
  }
})
