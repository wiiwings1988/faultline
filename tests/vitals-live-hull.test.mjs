import test from 'node:test'
import assert from 'node:assert/strict'
import {
  AdditiveBlending, Bone, BoxGeometry, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial,
  NormalBlending, Skeleton, SkinnedMesh, Uint16BufferAttribute, Vector3,
} from 'three'
import {createCanvas} from '@napi-rs/canvas'
import {FieldCamera} from '../src/presentation/stage/camera.mjs'
import {overhead, Vitals} from '../src/presentation/stage/vitals.mjs'

const rect = {left: 0, top: 0, width: 1120, height: 595}
const camera = () => new FieldCamera({getBoundingClientRect: () => rect})
function place(camera, ...children) {
  const root = new Group()
  root.position.set(camera.center.x, 0, camera.center.y)
  root.add(...children)
  root.updateMatrixWorld(true)
  return root
}
function checkRoof(camera, root, mesh) {
  root.updateMatrixWorld(true)
  let top = Infinity
  const point = new Vector3()
  for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
    mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld).project(camera.camera)
    top = Math.min(top, (1 - point.y) * rect.height / 2)
  }
  assert.ok(Math.abs(overhead(camera, root).y - top) < 1e-6)
}

test('the live label keeps the same mesh list through motion, and immediately tracks changes deep in the rig', () => {
  const cam = camera()
  const base = new Mesh(new BoxGeometry(14, 20, 14), new MeshBasicMaterial())
  const joint = new Bone(), branch = new Group()
  branch.add(joint)
  const root = place(cam, base, branch)
  const traverse = root.traverse.bind(root)
  let scans = 0
  root.traverse = fn => { scans++; traverse(fn) }
  checkRoof(cam, root, base)
  for (let i = 0; i < 12; i++) {
    base.rotation.y = i / 5
    cam.pan(2, 1)
    checkRoof(cam, root, base)
  }
  assert.equal(scans, 1)
  const hat = new Mesh(new BoxGeometry(10, 8, 12), new MeshBasicMaterial({transparent: true}))
  hat.position.y = 82
  branch.visible = false
  joint.add(hat)
  checkRoof(cam, root, base)
  branch.visible = true
  checkRoof(cam, root, hat)
  joint.position.y = 13
  checkRoof(cam, root, hat)
  hat.material.blending = AdditiveBlending
  checkRoof(cam, root, base)
  hat.material.blending = NormalBlending
  hat.material.opacity = .24
  checkRoof(cam, root, base)
  hat.material.opacity = .25
  checkRoof(cam, root, hat)
  assert.equal(scans, 2)
  const old = hat.geometry
  hat.geometry = new BoxGeometry(10, 60, 12)
  checkRoof(cam, root, hat)
  const next = place(cam, new Group())
  overhead(cam, next)
  next.children[0].add(branch)
  checkRoof(cam, root, base)
  checkRoof(cam, next, hat)
  joint.clear()
  assert.ok(Math.abs(overhead(cam, next).y - (rect.height / 2 - 24 * cam.scale)) < 1e-6)
  for (const resource of [old, base.geometry, base.material, hat.geometry, hat.material]) resource.dispose()
})

test('skinning and replacement joint tables are sampled at the current display pose', () => {
  const cam = camera(), geometry = new BoxGeometry(12, 22, 18)
  const count = geometry.attributes.position.count
  const weights = new Float32Array(count * 4)
  for (let i = 0; i < count; i++) weights[4*i] = 1
  geometry.setAttribute('skinIndex', new Uint16BufferAttribute(new Uint16Array(count * 4), 4))
  geometry.setAttribute('skinWeight', new Float32BufferAttribute(weights, 4))
  const body = new SkinnedMesh(geometry, new MeshBasicMaterial())
  const bone = new Bone()
  body.add(bone)
  body.bind(new Skeleton([bone]))
  body.skeleton.__sc2Padded = true
  const root = place(cam, body)
  for (const y of [0, 18, 12, -5, 6]) {
    bone.position.y = y
    checkRoof(cam, root, body)
  }
  const helmet = new Bone()
  helmet.name = 'Helmet'
  body.add(helmet)
  body.skeleton.bones = [helmet]
  for (const x of [-7, 3, 14]) {
    helmet.position.x = x
    checkRoof(cam, root, body)
    assert.ok(Math.abs(overhead(cam, root).x - (rect.width / 2 + x * cam.scale)) < 1e-6)
  }
  body.skeleton.dispose()
  geometry.dispose()
  body.material.dispose()
})

test('a selected building shares its current anchor between the worker count and health bar', () => {
  const cam = camera()
  const mesh = new Mesh(new BoxGeometry(60, 55, 60), new MeshBasicMaterial())
  const root = place(cam, mesh)
  const entity = {kind: 'hq', id: 1, team: 0, hp: 310, workers: 8, workersMax: 12}
  const labels = new Vitals(createCanvas(rect.width, rect.height))
  const cameraMatrix = cam.camera.matrixWorldInverse
  let reads = 0
  Object.defineProperty(cam.camera, 'matrixWorldInverse', {get() { reads++; return cameraMatrix }})
  for (const shift of [0, 16, -4]) {
    root.position.y = shift
    root.updateMatrixWorld(true)
    reads = 0
    labels.draw(cam, [{body: {root}, e: entity}], new Set([entity.id]))
    assert.equal(reads, 1)
    assert.equal(labels.placed.length, 1)
    assert.match(labels.lastPaintSig, /\^.+8\/12$/)
  }
  mesh.geometry.dispose()
  mesh.material.dispose()
})
