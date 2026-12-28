import assert from 'node:assert/strict'
import {existsSync} from 'node:fs'
import {readFile} from 'node:fs/promises'
import test from 'node:test'
import {gunzipSync} from 'node:zlib'
import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {
  GLAIVE_CUES,
  GLAIVE_LANDMARKS,
  GlaiveTrail,
  glaiveCuesFor,
  hasGlaiveRig,
  measureGlaiveCues,
  resolveGlaiveProfile,
} from '../src/presentation/models/wc3/glaive-trail.mjs'
import {createDemonHunter} from '../tools/showcase/units/demon-hunter.mjs'

function buildSyntheticHunterRig() {
  const root = new T.Group()
  root.scale.setScalar(0.04)
  const rig = new T.Group()
  const edem = new T.Group()
  edem.name = 'Edem_1'
  const w1 = new T.Bone()
  w1.name = 'weapon_01_bind_jnt'
  w1.position.set(16.269, 25.404, -0.1)
  const w2 = new T.Bone()
  w2.name = 'weapon_02_bind_jnt'
  w2.position.set(-16.269, 25.404, -0.1)
  const geo = new T.BoxGeometry(1, 1, 1)
  const mat = new T.MeshBasicMaterial()
  const m1 = new T.Mesh(geo, mat)
  m1.name = 'Illidanweapon_01_geo_4'
  const m2 = new T.Mesh(geo, mat)
  m2.name = 'Illidanweapon_02_geo_5'
  edem.add(w1, w2, m1, m2)
  rig.add(edem)
  root.add(rig)
  return {root, rig, w1, w2, m1, m2, dispose: () => { geo.dispose(); mat.dispose() }}
}

function quatValues(angles) {
  const q = new T.Quaternion()
  const e = new T.Euler()
  const out = []
  for (const [rx, ry, rz] of angles) {
    q.setFromEuler(e.set(rx, ry, rz, 'YXZ'))
    out.push(q.x, q.y, q.z, q.w)
  }
  return out
}

function buildSyntheticClips() {
  // Reforged Attack 1 (1.333s): quiet windup [0..0.19], fast left uppercut [0.20..0.38], still hold/recovery
  const reforgedAttack1 = new T.AnimationClip('Attack 1', 1.333, [
    new T.QuaternionKeyframeTrack(
      'weapon_01_bind_jnt.quaternion',
      [0, 0.19, 0.25, 0.34, 0.42, 1.333],
      quatValues([
        [0, 0, 0],
        [0.04, 0.02, 0],
        [-1.45, 0.85, 0.5],
        [-2.75, 1.55, 0.9],
        [-2.8, 1.58, 0.92],
        [-2.8, 1.58, 0.92],
      ]),
    ),
    new T.VectorKeyframeTrack(
      'weapon_01_bind_jnt.position',
      [0, 0.19, 0.26, 0.36, 1.333],
      [
        16, 25, 0,
        16, 24, 1,
        8, 36, 22,
        2, 48, 12,
        2, 48, 12,
      ],
    ),
    new T.QuaternionKeyframeTrack(
      'weapon_02_bind_jnt.quaternion',
      [0, 1.333],
      quatValues([[0, 0, 0], [0.02, 0, 0]]),
    ),
  ])

  // Classic Attack 1 (0.900s): right opener [0.125..0.255], then left cleave [0.265..0.44]
  const classicAttack1 = new T.AnimationClip('Attack', 0.9, [
    new T.QuaternionKeyframeTrack(
      'weapon_02_bind_jnt.quaternion',
      [0, 0.12, 0.17, 0.25, 0.9],
      quatValues([
        [0, 0, 0],
        [0.05, -0.1, 0],
        [-0.9, 1.65, -0.6],
        [-1.5, 2.85, -1.0],
        [-1.5, 2.85, -1.0],
      ]),
    ),
    new T.VectorKeyframeTrack(
      'weapon_02_bind_jnt.position',
      [0, 0.12, 0.18, 0.25, 0.9],
      [
        -16, 25, 0,
        -15, 26, 2,
        4, 30, 24,
        14, 28, 18,
        14, 28, 18,
      ],
    ),
    new T.QuaternionKeyframeTrack(
      'weapon_01_bind_jnt.quaternion',
      [0, 0.26, 0.31, 0.42, 0.9],
      quatValues([
        [0, 0, 0],
        [0.04, 0.05, 0],
        [-1.4, -1.35, 0.55],
        [-2.6, -2.3, 1.1],
        [-2.6, -2.3, 1.1],
      ]),
    ),
    new T.VectorKeyframeTrack(
      'weapon_01_bind_jnt.position',
      [0, 0.26, 0.32, 0.42, 0.9],
      [
        16, 25, 0,
        15, 24, 3,
        2, 38, 25,
        -6, 46, 14,
        -6, 46, 14,
      ],
    ),
  ])

  const standClip = new T.AnimationClip('Stand 1', 2.333, [
    new T.QuaternionKeyframeTrack('weapon_01_bind_jnt.quaternion', [0, 2.333], quatValues([[0, 0, 0], [0, 0, 0]])),
  ])

  const demonAttackClip = new T.AnimationClip('Attack Alternate 1', 1.067, [
    new T.VectorKeyframeTrack('Illidanweapon_01_geo_4.scale', [0, 1.067], [0, 0, 0, 0, 0, 0]),
    new T.VectorKeyframeTrack('Illidanweapon_02_geo_5.scale', [0, 1.067], [0, 0, 0, 0, 0, 0]),
  ])

  return {reforgedAttack1, classicAttack1, standClip, demonAttackClip}
}

function stripGlbTextures(glbBuffer) {
  const jsonLen = glbBuffer.readUInt32LE(12)
  const json = JSON.parse(glbBuffer.toString('utf8', 20, 20 + jsonLen))
  delete json.images
  delete json.textures
  for (const mat of json.materials ?? []) {
    delete mat.normalTexture
    delete mat.occlusionTexture
    delete mat.emissiveTexture
    if (mat.pbrMetallicRoughness) {
      delete mat.pbrMetallicRoughness.baseColorTexture
      delete mat.pbrMetallicRoughness.metallicRoughnessTexture
    }
  }
  const jsonBytes = Buffer.from(JSON.stringify(json), 'utf8')
  const pad = (4 - (jsonBytes.length % 4)) % 4
  const paddedJson = pad ? Buffer.concat([jsonBytes, Buffer.alloc(pad, 0x20)]) : jsonBytes
  const binChunk = glbBuffer.subarray(20 + jsonLen)
  const total = 12 + 8 + paddedJson.length + binChunk.length
  const out = Buffer.alloc(total)
  out.writeUInt32LE(0x46546c67, 0)
  out.writeUInt32LE(2, 4)
  out.writeUInt32LE(total, 8)
  out.writeUInt32LE(paddedJson.length, 12)
  out.writeUInt32LE(0x4e4f534a, 16)
  paddedJson.copy(out, 20)
  binChunk.copy(out, 20 + paddedJson.length)
  return out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength)
}

test('glaive landmarks and profile resolver distinguish left/right roots and exclude non-melee clips', () => {
  assert.equal(GLAIVE_LANDMARKS.left.bone, 'weapon_01_bind_jnt')
  assert.equal(GLAIVE_LANDMARKS.right.bone, 'weapon_02_bind_jnt')
  assert.equal(GLAIVE_LANDMARKS.left.front.tip[0], -GLAIVE_LANDMARKS.right.front.tip[0])
  assert.equal(GLAIVE_LANDMARKS.left.rear.tip[0], -GLAIVE_LANDMARKS.right.rear.tip[0])

  assert.equal(resolveGlaiveProfile({name: 'Stand 1', duration: 2.33}), null)
  assert.equal(resolveGlaiveProfile({name: 'Walk 1', duration: 0.53}), null)
  assert.equal(resolveGlaiveProfile({name: 'Spell Throw 1', duration: 0.9}), null)
  assert.equal(resolveGlaiveProfile({name: 'Attack Alternate 1', duration: 1.067}), null)
  assert.equal(resolveGlaiveProfile({name: 'Morph', duration: 1.5}), null)

  const rf1 = resolveGlaiveProfile({name: 'Attack 1', duration: 1.333})
  assert.equal(rf1?.key, 'attack')
  assert.equal(rf1?.variant, 'reforged')
  const cl2 = resolveGlaiveProfile({name: 'Attack 2', duration: 0.9})
  assert.equal(cl2?.key, 'attack2')
  assert.equal(cl2?.variant, 'classic')
  assert.deepEqual(glaiveCuesFor('stand'), {classic: [], reforged: []})
  assert.deepEqual(glaiveCuesFor('attack'), {
    classic: [...GLAIVE_CUES.attack.classic],
    reforged: [...GLAIVE_CUES.attack.reforged],
  })
})

test('stateless reconstruction produces identical geometry across pause, reverse scrub, clip switch and C toggle', () => {
  const {root, rig, dispose} = buildSyntheticHunterRig()
  const {reforgedAttack1, classicAttack1, standClip, demonAttackClip} = buildSyntheticClips()
  assert.equal(hasGlaiveRig(rig), true)
  const trail = new GlaiveTrail(rig, {parent: root})

  // Quiet during windup, recovery, end of clip, idle, and Demon Form
  for (const t of [0, 0.08, 0.18, 0.65, 1.0, 1.333]) {
    assert.equal(trail.sample(reforgedAttack1, t, {key: 'attack', classic: false}), 0)
    assert.equal(trail.mesh.visible, false)
  }
  assert.equal(trail.sample(standClip, 0.3), 0)
  assert.equal(trail.sample(demonAttackClip, 0.3), 0)

  // Forward play to t = 0.28s
  trail.sample(reforgedAttack1, 0.21, {key: 'attack', classic: false})
  trail.sample(reforgedAttack1, 0.25, {key: 'attack', classic: false})
  const countForward = trail.sample(reforgedAttack1, 0.28, {key: 'attack', classic: false})
  assert.ok(countForward > 60)
  assert.equal(trail.mesh.visible, true)
  const snapPos = trail.posAttr.array.slice(0, countForward * 3)
  const snapCol = trail.colAttr.array.slice(0, countForward * 4)

  // Pause (repeated sample at same timestamp), reverse scrub from 1.2s -> 0.28s, clip switch, and C toggle
  assert.equal(trail.sample(reforgedAttack1, 0.28, {key: 'attack', classic: false}), countForward)
  trail.sample(reforgedAttack1, 1.2, {key: 'attack', classic: false})
  assert.equal(trail.mesh.visible, false)
  assert.equal(trail.sample(reforgedAttack1, 0.28, {key: 'attack', classic: false}), countForward)
  assert.deepEqual(trail.posAttr.array.slice(0, countForward * 3), snapPos)
  assert.deepEqual(trail.colAttr.array.slice(0, countForward * 4), snapCol)

  trail.sample(standClip, 0.5)
  trail.sample(classicAttack1, 0.18, {key: 'attack', classic: true})
  assert.equal(trail.sample(reforgedAttack1, 0.28, {key: 'attack', classic: false}), countForward)
  assert.deepEqual(trail.posAttr.array.slice(0, countForward * 3), snapPos)

  // Effects toggle off clears immediately without ghosting
  assert.equal(trail.sample(reforgedAttack1, 0.28, {enabled: false, key: 'attack', classic: false}), 0)
  assert.equal(trail.mesh.visible, false)

  trail.dispose()
  dispose()
})

test('left and right glaives use distinct weapon bones and fel-jade palettes, and battlefield updateBody cleans up safely', () => {
  const a = buildSyntheticHunterRig()
  const b = buildSyntheticHunterRig()
  const {classicAttack1, reforgedAttack1} = buildSyntheticClips()
  const trailA = new GlaiveTrail(a.rig, {parent: a.root})
  const trailB = new GlaiveTrail(b.rig, {parent: b.root})

  // Classic Attack 1 at 0.18s is Right Hand (vivid fel-emerald: green >> blue)
  const nRight = trailA.sample(classicAttack1, 0.18, {key: 'attack', classic: true})
  assert.ok(nRight > 0)
  let sumBLinearRight = 0, sumGLinearRight = 0
  for (let i = 0; i < nRight; i++) {
    sumGLinearRight += trailA.colAttr.getY(i)
    sumBLinearRight += trailA.colAttr.getZ(i)
  }

  // Classic Attack 1 at 0.32s is Left Hand (cool teal-jade: higher blue/green ratio than right hand)
  const nLeft = trailA.sample(classicAttack1, 0.32, {key: 'attack', classic: true})
  assert.ok(nLeft > 0)
  let sumBLinearLeft = 0, sumGLinearLeft = 0
  for (let i = 0; i < nLeft; i++) {
    sumGLinearLeft += trailA.colAttr.getY(i)
    sumBLinearLeft += trailA.colAttr.getZ(i)
  }
  assert.ok(sumBLinearLeft / sumGLinearLeft > sumBLinearRight / sumGLinearRight + 0.15)

  // Battlefield Wc3Body adapter contract + world-space transform invariance
  b.root.scale.setScalar(1)
  b.root.position.set(140, 6, -90)
  b.root.rotation.y = 0.85
  const body = {
    root: b.root,
    rig: b.rig,
    dead: false,
    disposed: false,
    action: 'attack',
    active: reforgedAttack1,
    anim: {time: 0.27},
    phase: '',
  }
  const fullVerts = trailB.updateBody(body, true)
  assert.ok(fullVerts > 0)
  const alphaNormal = trailB.colAttr.getW(0)
  body.phase = 'cloaked'
  trailB.updateBody(body, true)
  assert.ok(trailB.colAttr.getW(0) < alphaNormal * 0.5)

  // Windup cancel / movement / death clears immediately
  body.action = 'walk'
  assert.equal(trailB.updateBody(body, true), 0)
  assert.equal(trailB.mesh.visible, false)

  // Shared material reference counting: disposing A keeps B alive
  const sharedMat = trailB.mesh.material
  trailA.dispose()
  body.action = 'attack'
  assert.ok(trailB.updateBody(body, true) > 0)
  assert.equal(trailB.mesh.material, sharedMat)
  trailB.dispose()
  a.dispose()
  b.dispose()
})

const hasLocalEdem =
  existsSync('.work/wc3/models/Edem.glb.gz') &&
  existsSync('.work/edem-motion/classic.json')

test('local HD Edem GLB and classic motion pack produce aligned Attack 1/2 cues and showcase sampling', {skip: !hasLocalEdem}, async () => {
  const [gz, classicRaw] = await Promise.all([
    readFile('.work/wc3/models/Edem.glb.gz'),
    readFile('.work/edem-motion/classic.json', 'utf8'),
  ])
  const pack = JSON.parse(classicRaw)
  const buffer = stripGlbTextures(gunzipSync(gz))
  const gltf = await new GLTFLoader().parseAsync(buffer, '')
  const asset = await createDemonHunter(gltf, pack.clips)
  try {
    assert.equal(asset.pairs.length, pack.clips.length)
    for (const pair of asset.pairs) {
      assert.ok(Array.isArray(pair.cues?.classic))
      assert.ok(Array.isArray(pair.cues?.reforged))
      if (pair.key === 'attack') {
        assert.equal(pair.cues.classic.length, 2)
        assert.equal(pair.cues.reforged.length, 1)
      } else if (pair.key === 'attack2') {
        assert.equal(pair.cues.classic.length, 2)
        assert.equal(pair.cues.reforged.length, 2)
      } else {
        assert.equal(pair.cues.classic.length, 0)
        assert.equal(pair.cues.reforged.length, 0)
      }
      for (const mode of ['classic', 'reforged']) {
        const list = pair.cues[mode]
        const dur = pair[mode].duration
        for (let i = 0; i < list.length; i++) {
          assert.ok(list[i] > 0.05 && list[i] < dur - 0.1)
          if (i > 0) assert.ok(list[i] - list[i - 1] >= 0.08)
        }
      }
    }

    const inst = asset.create()
    const trailMesh = inst.root.getObjectByName('Wc3GlaiveTrail')
    assert.ok(trailMesh)

    // F key 0.30s hit frame is active in both Classic and Reforged for Attack 1 & Attack 2
    for (const idx of [0, 1]) {
      for (const classic of [true, false]) {
        inst.sample(idx, 0.3, classic)
        assert.equal(trailMesh.visible, true)
        assert.ok(trailMesh.geometry.drawRange.count > 0)
        inst.sample(idx, 0.3, classic, false)
        assert.equal(trailMesh.visible, false)
        assert.equal(trailMesh.geometry.drawRange.count, 0)
      }
    }

    // Stand clip and Demon Form Attack Alternate stay dark
    const standIdx = asset.pairs.findIndex(p => p.key === 'stand')
    const altIdx = asset.pairs.findIndex(p => p.key === 'attack-alt')
    inst.sample(standIdx, 0.3, true, true)
    assert.equal(trailMesh.visible, false)
    inst.sample(altIdx, 0.3, false, true)
    assert.equal(trailMesh.visible, false)

    // Direct measureGlaiveCues matches asset.pairs[0].cues
    assert.deepEqual(
      measureGlaiveCues(gltf.scene, 'attack', asset.pairs[0].classic, asset.pairs[0].reforged),
      asset.pairs[0].cues,
    )
    inst.dispose()
  } finally {
    asset.dispose()
  }
})
