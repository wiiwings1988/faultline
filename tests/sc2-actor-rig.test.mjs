import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {clone} from 'three/addons/utils/SkeletonUtils.js'
import {cloneActorRig} from '../src/presentation/models/sc2/actor-rig.mjs'

const flatten = root => {
  const list = []
  root.traverse(node => list.push(node))
  return list
}

test('cached actor topology matches Three cloning and animation on the field lineup', async () => {
  const loader = new GLTFLoader().register(parser => ({
    name: 'GeometryOnly', beforeRoot() {
      for (const mesh of parser.json.meshes) for (const p of mesh.primitives) delete p.material
    },
  }))
  for (const kind of ['zealot','marine','marauder','stalker','immortal','viking_assault','viking_fighter',
    'void_ray','roach','hydralisk','ravager','mutalisk']) {
    const bytes = readFileSync(new URL('../assets/placeholder-sc2/terran/models/'+kind+'.glb', import.meta.url))
    const {scene, animations} = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset+bytes.byteLength), '')
    const reference = clone(scene), first = cloneActorRig(scene, () => {}), second = cloneActorRig(scene, () => {})
    assert.ok(first && second, kind)
    const clip = animations.find(c => /^walk$/i.test(c.name)) ?? animations[0]
    for (const root of [reference, second]) {
      const mixer = new T.AnimationMixer(root)
      mixer.clipAction(clip).play()
      mixer.update(.231)
      root.updateMatrixWorld(true)
    }
    const a = flatten(reference), b = flatten(second), c = flatten(first), original = flatten(scene)
    assert.equal(a.length, b.length)
    for (let i=0; i<a.length; i++) {
      assert.equal(b[i].name, a[i].name)
      assert.notEqual(b[i], c[i])
      assert.deepEqual(b[i].matrixWorld.elements, a[i].matrixWorld.elements)
      assert.deepEqual(c[i].matrix.elements, original[i].matrix.elements)
      if (!a[i].isSkinnedMesh) continue
      assert.equal(b[i].geometry, a[i].geometry)
      assert.equal(b[i].material, a[i].material)
      assert.notEqual(b[i].skeleton, c[i].skeleton)
      assert.deepEqual(b[i].bindMatrixInverse.elements, a[i].bindMatrixInverse.elements)
      b[i].skeleton.update()
      a[i].skeleton.update()
      assert.deepEqual(b[i].skeleton.boneMatrices, a[i].skeleton.boneMatrices)
    }
    for (const node of original) {
      node.geometry?.dispose()
      node.material?.dispose()
    }
  }
})

test('morph targets and user data stay independent, and custom nodes keep their own clone path', () => {
  const source = new T.Group(), joint = new T.Bone(), geo = new T.BoxGeometry()
  geo.morphAttributes.position = [geo.attributes.position.clone()]
  const skin = new T.Skeleton([joint]), body = new T.SkinnedMesh(geo, new T.MeshBasicMaterial())
  body.bind(skin, new T.Matrix4())
  body.userData.socket = {offset: [1,2,3]}
  source.add(joint, body, body.clone())
  let palettes = 0
  const copy = cloneActorRig(source, () => palettes++)
  assert.equal(palettes, 1)
  copy.children[1].userData.socket.offset[0] = 9
  copy.children[1].morphTargetInfluences[0] = .5
  assert.equal(body.userData.socket.offset[0], 1)
  assert.equal(body.morphTargetInfluences[0], 0)
  assert.equal(copy.children[2].morphTargetInfluences[0], 0)
  class CustomBone extends T.Bone {}
  assert.equal(cloneActorRig(new T.Group().add(new CustomBone(), source), () => {}), null)
  body.material.dispose()
  geo.dispose()
})
