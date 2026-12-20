import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {checkSpec, checkSimulation, checkModel, checkPair} from '../scripts/check-soldier.mjs'

const read = path => readFileSync(new URL('../' + path, import.meta.url))
const spec = JSON.parse(read('src/units/firebat.spec.json'))
const {model, simulation} = spec
const low = read(model.lods.Low.path)

// Mutate an in-memory copy of the shipping GLB. Preserve chunk alignment and
// length so a negative case actually reaches the intended validation step.
function changedLow(change) {
  const start = 20 + low.readUInt32LE(12)
  const g = JSON.parse(low.toString('utf8', 20, start))
  const bin = Buffer.from(low.subarray(start))
  change(g, bin.subarray(8))
  const json = Buffer.from(JSON.stringify(g))
  const length = Math.ceil(json.length / 4) * 4
  const bytes = Buffer.alloc(20 + length + bin.length, 32)
  low.copy(bytes, 0, 0, 20)
  bytes.writeUInt32LE(bytes.length, 8)
  bytes.writeUInt32LE(length, 12)
  json.copy(bytes, 20)
  bin.copy(bytes, 20 + length)
  return bytes
}

const inspect = bytes => checkModel(bytes, model, 'Low')

test('shipping soldier includes deterministic rules and matching LODs', () => {
  checkSpec(spec)
  checkSimulation(simulation, read(simulation.path).toString())
  const high = checkModel(read(model.lods.High.path), model, 'High')
  checkPair(high, inspect(low), model)
})

test('manifest catches duplicate bindings, invalid identity, axes and paths', () => {
  assert.throws(() => checkSpec({...spec, abilities: [...spec.abilities, {id: 'other', hotkey: 'Q'}]}), /hotkey/)
  assert.throws(() => checkSpec({...spec, id: ''}), /unit id/)
  assert.throws(() => checkSpec({...spec, model: {...model, faceAxis: '-Z'}}), /axes/)
  assert.throws(() => checkSpec({...spec, simulation: {...simulation, path: '../hidden.ts'}}), /project-relative/)
})

test('simulation lint ignores comments and strings, rejects ambient state and fake exports', () => {
  const parse = source => checkSimulation({path: 'test.ts', exports: ['tick']}, source)
  parse('export const tick = () => "document" // Math.random()')
  assert.throws(() => parse('export type tick = number'), /missing export/)
  assert.throws(() => parse('export default function tick() {}'), /missing export/)
  for (const expr of ['Date.now()', 'Math.random()', 'performance.now()', 'setInterval(f, 1)', 'document.body']) {
    assert.throws(() => parse('export const tick = () => ' + expr), /cannot depend/)
  }
})

test('truncated GLBs, bad indices and budget overflow fail', () => {
  assert.throws(() => inspect(low.subarray(0, -1)), /GLB 2 header/)
  assert.throws(() => inspect(changedLow((g, bin) => {
    const ix = g.accessors[g.meshes[0].primitives[0].indices]
    bin.writeUInt32LE(0xffffffff, g.bufferViews[ix.bufferView].byteOffset + (ix.byteOffset ?? 0))
  })), /triangle indices/)
  const lods = {...model.lods, Low: {...model.lods.Low, maxTriangles: 1}}
  assert.throws(() => checkModel(low, {...model, lods}, 'Low'), /triangle budget/)
})

test('world bounds use actual vertex transforms even with unchanged accessor bounds', () => {
  assert.throws(() => inspect(changedLow(g => {
    g.nodes[g.scenes[g.scene].nodes[0]].translation = [0, 1, 0]
  })), /bind bounds/)
})

test('FX anchors, named clips and real timeline durations are required', () => {
  assert.throws(() => inspect(changedLow(g => {
    g.nodes.find(n => n.name === 'Vent_L').name = 'unused'
  })), /anchor Vent_L/)
  assert.throws(() => inspect(changedLow(g => { g.animations.pop() })), /clip names/)
  assert.throws(() => inspect(changedLow((g, bin) => {
    const clip = g.animations.find(a => a.name === 'Push')
    const input = g.accessors[clip.samplers[0].input]
    const offset = g.bufferViews[input.bufferView].byteOffset + (input.byteOffset ?? 0)
    // Leave accessor metadata untouched while extending the actual track.
    bin.writeFloatLE(3, offset + 4 * (input.count - 1))
  })), /Push duration/)
})

test('team material must be used and the color, normal and metal/roughness maps must be distinct', () => {
  assert.throws(() => inspect(changedLow(g => {
    g.materials.find(m => m.name === 'team').name = 'unbound'
  })), /team channel/)
  assert.throws(() => inspect(changedLow(g => {
    g.textures[1].source = g.textures[0].source
  })), /PBR atlas/)
})

test('LOD matching includes socket orientation, not just mesh counts', () => {
  const high = checkModel(read(model.lods.High.path), model, 'High')
  const mirrored = inspect(changedLow(g => {
    g.nodes.find(n => n.name === 'Vent_L').extras.fxDirection[0] *= -1
  }))
  assert.throws(() => checkPair(high, mirrored, model), /LOD rig/)
})

test('field-only medic still requires its declared geometry, attributes, palette, motion and rules', () => {
  const medic = JSON.parse(read('src/units/medic.spec.json'))
  const m = medic.model
  checkSpec(medic)
  assert.equal(medic.runtime.geometry, m.lods.Low.path)
  checkSimulation(medic.simulation, read(medic.simulation.path).toString())
  const bytes = read(m.lods.Low.path)
  const stats = checkModel(bytes, m, 'Low')
  assert.throws(() => checkModel(bytes, {...m, anchors: ['missingEmitter']}, 'Low'), /anchor/)
  assert.throws(() => checkModel(bytes, {...m, lods: {Low: {maxTriangles: stats.triangles - 1}}}, 'Low'), /triangle budget/)
  assert.throws(() => checkSpec({...medic, model: {...m, lods: {}}}), /LOD inventory/)
  assert.throws(() => checkSpec({...medic, model: {...m, lodPolicy: undefined}}), /LOD inventory/)
  assert.throws(() => checkSpec({...spec, model: {...model, lodPolicy: 'low-only'}}), /LOD inventory/)
})
