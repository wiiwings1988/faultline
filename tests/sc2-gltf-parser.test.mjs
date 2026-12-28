import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {embeddedImages} from '../src/presentation/sc2/embedded-images.mjs'
import {denseAnimationAccessors} from '../src/presentation/sc2/dense-animation.mjs'
import {
  parseSc2Gltf, awaitLivePendingHdPacks, pumpHdTextureSwaps, purgeHdTextureCache,
} from '../src/presentation/sc2/shared-textures.ts'

function bitmapLoader(t) {
  // Node lacks the browser decoder. Keep the real loader, material bindings
  // and GLB bytes; stub only the native bitmap output.
  for (const [name, value] of Object.entries({
    self: globalThis, createImageBitmap: async () => ({width: 64, height: 64, close(){}}),
  })) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, name)
    Object.defineProperty(globalThis, name, {configurable: true, value})
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, name, previous)
      else delete globalThis[name]
    })
  }
}

test('field GLBs keep every clip, target, interpolant and sample from the stock Three loader', async t => {
  bitmapLoader(t)
  const stock = new GLTFLoader().register(embeddedImages)
  const units = ['marine', 'zealot', 'stalker', 'immortal', 'marauder', 'viking_assault',
    'viking_fighter', 'void_ray', 'roach', 'hydralisk', 'ravager', 'mutalisk']
  for (const unit of units) {
    const bytes = new Uint8Array(readFileSync(new URL('../assets/placeholder-sc2/terran/models/'+unit+'.glb', import.meta.url)))
    const expected = await stock.parseAsync(bytes.buffer, '')
    const parsed = await parseSc2Gltf(bytes)
    assert.equal(parsed.animations.length, expected.animations.length, unit)
    assert.ok(parsed.animations.length > 0, unit)
    expected.animations.forEach((clip, idx) => {
      const actual = parsed.animations[idx]
      assert.equal(actual.name, clip.name, unit)
      assert.equal(actual.duration, clip.duration, unit)
      assert.equal(actual.tracks.length, clip.tracks.length, unit)
      clip.tracks.forEach((source, i) => {
        const track = actual.tracks[i]
        assert.equal(track.name, source.name, unit)
        assert.equal(track.constructor, source.constructor, unit)
        assert.equal(track.getInterpolation(), source.getInterpolation(), unit)
        assert.deepEqual(track.times, source.times, unit)
        assert.deepEqual(track.values, source.values, unit)
      })
    })
  }
})

test('the accessor shortcut only reads dedicated dense float views and never aliases the binary body', async () => {
  function fixture(change = () => {}) {
    const body = new Float32Array([-1, 1, 2, 3]).buffer
    const view = {buffer: 0, byteOffset: 4, byteLength: 12}
    const def = {type: 'VEC3', componentType: 5126, bufferView: 0, count: 1}
    const json = {
      buffers: [{}], bufferViews: [view], accessors: [def, def],
      animations: [{samplers: [{output: 0}]}],
    }
    const parser = {
      json, extensions: {KHR_binary_glTF: {body}},
      loadAccessor(i) { assert.equal(this, parser); return 'stock:'+i },
    }
    change(def, view, json)
    denseAnimationAccessors(parser).beforeRoot()
    return {parser, body}
  }
  const {parser, body} = fixture()
  const result = await parser.loadAccessor(0)
  assert.deepEqual(result.array, new Float32Array([1, 2, 3]))
  assert.equal(result.itemSize, 3)
  assert.notEqual(result.array.buffer, body)
  assert.equal(parser.loadAccessor(1), 'stock:1')
  for (const change of [
    d => d.sparse = {}, d => d.normalized = true, d => d.componentType = 5123,
    d => d.byteOffset = 4, d => d.count = 2, d => d.extensions = {},
    (d,v) => v.byteStride = 16, (d,v) => v.extensions = {EXT_meshopt_compression: {}},
    (d,v) => v.byteOffset = 3, (d,v) => v.byteOffset = 8, (d,v) => v.target = 34962,
    (d,v,j) => j.buffers[0].uri = 'external.bin',
  ]) assert.equal(fixture(change).parser.loadAccessor(0), 'stock:0')
})

function textureFixture() {
  const document = {
    asset: {version: '2.0', generator: 'field-parser-single-decode'},
    scenes: [{nodes: [0]}], nodes: [{mesh: 0}],
    meshes: [{primitives: [{attributes: {POSITION: 0}, material: 0}]}],
    accessors: [{bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0,0,0], max: [1,1,0]}],
    materials: [{pbrMetallicRoughness: {baseColorTexture: {index: 0}}, emissiveTexture: {index: 0, texCoord: 1}}],
    textures: [{source: 1}],
    images: ['unused','unit'].map(name => ({
      bufferView: 1, mimeType: 'image/png', extras: {hdUri: name+'.webp', hdPack: name+'.js'},
    })),
    buffers: [{byteLength: 40}],
    bufferViews: [{buffer: 0, byteLength: 36}, {buffer: 0, byteOffset: 36, byteLength: 4}],
  }
  const json = JSON.stringify(document)
  const n = (json.length+3) & ~3
  const size = 28+n+40
  const bytes = Buffer.alloc(size+32).subarray(16, 16+size)
  bytes.write('glTF')
  bytes.writeUInt32LE(2,4)
  bytes.writeUInt32LE(size,8)
  bytes.writeUInt32LE(n,12)
  bytes.write('JSON',16)
  bytes.write(json.padEnd(n),20)
  bytes.writeUInt32LE(40,20+n)
  bytes.write('BIN',24+n)
  bytes.writeFloatLE(1,28+n+12)
  bytes.writeFloatLE(1,28+n+28)
  return bytes
}

test('one JSON parse keeps GLB texture source associations, UV1 clone upgrades and frame budgets', async t => {
  bitmapLoader(t)
  t.after(purgeHdTextureCache)
  const src = textureFixture(), parse = JSON.parse, packs = []
  let documents = 0, upgrades = 0
  t.mock.method(JSON, 'parse', (text, ...args) => {
    if (text.includes('field-parser-single-decode')) documents++
    return parse(text, ...args)
  })
  const hd = {width: 1024, height: 1024, close(){}}
  const model = await parseSc2Gltf(src, {
    async loadModule(pack) {
      packs.push(pack)
      return {default: {'unit.webp': hd}}
    },
  }, () => upgrades++)
  assert.equal(documents, 1)
  await awaitLivePendingHdPacks()
  assert.deepEqual(packs, ['unit.js'])
  const {map, emissiveMap} = model.scene.children[0].material
  assert.equal(map.channel, 0)
  assert.equal(emissiveMap.channel, 1)
  assert.equal(map.image.width, 64)
  assert.equal(emissiveMap.image.width, 64)
  assert.equal(pumpHdTextureSwaps({}, 1, 1), 1)
  assert.equal(upgrades, 1)
  assert.equal(pumpHdTextureSwaps({}, 1, 1), 1)
  assert.equal(upgrades, 2)
  assert.equal(map.image, hd)
  assert.equal(emissiveMap.image, hd)
  assert.equal(pumpHdTextureSwaps({}, 1, 1), 0)
})

test('plain TRS clips request only nodes, keep the shared time axis and use Three interpolation',async()=>{
  const values = new Float32Array([0,1, 0,0,0,1, 0,0,1,0, 0,0,0, 2,4,6])
  const source = {
    buffers:[{}],
    bufferViews:[[0,8],[8,32],[40,24]].map(([byteOffset,byteLength])=>({buffer:0,byteOffset,byteLength})),
    accessors:['SCALAR','VEC4','VEC3'].map((type,bufferView)=>({type,bufferView,count:2,componentType:5126})),
    animations:[{
      channels:['rotation','translation'].map((path,sampler)=>({sampler,target:{node:0,path}})),
      samplers:[{input:0,output:1,interpolation:'STEP'},{input:0,output:2}],
    }],
  }
  const gltf = await new GLTFLoader().parseAsync(JSON.stringify({asset:{version:'2.0'},scenes:[{nodes:[0]}],nodes:[{name:'bone'}]}),'')
  const {parser}=gltf, node=gltf.scene.children[0]
  const requests=[]
  parser.json=source
  parser.extensions.KHR_binary_glTF={body:values.buffer}
  const load=parser.getDependency.bind(parser)
  parser.getDependency=(type,i)=>{requests.push([type,i]);return load(type,i)}
  const decoder=denseAnimationAccessors(parser)
  decoder.beforeRoot()
  const clip=await decoder.loadAnimation(0)
  assert.equal(clip.name,'animation_0')
  assert.deepEqual(requests,[['node',0],['node',0]])
  const [r,t]=clip.tracks
  assert.equal(r.name,node.name+'.quaternion')
  assert.equal(t.name,node.name+'.position')
  assert.equal(r.times,t.times)
  assert.equal((await parser.getDependency('accessor',0)).array,r.times)
  assert.notEqual(r.times.buffer,values.buffer)
  assert.deepEqual(Array.from(r.createInterpolant().evaluate(.5)),[0,0,0,1])
  assert.deepEqual(Array.from(t.createInterpolant().evaluate(.5)),[1,2,3])
  for(const mutate of [
    c=>c.extras={type:'custom'}, c=>c.extras=false, c=>c.parameters={},
    c=>c.channels[1].target.extensions={extra:{}}, c=>c.channels[1].target.path='weights',
    c=>c.samplers[1].interpolation='CUBICSPLINE', c=>delete c.channels[1].target.node,
  ]){
    const copy=structuredClone(source.animations[0])
    mutate(copy)
    source.animations.push(copy)
    requests.length=0
    assert.equal(decoder.loadAnimation(source.animations.length-1),null)
    assert.deepEqual(requests,[])
  }
})
