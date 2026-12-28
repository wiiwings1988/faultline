import test from 'node:test'
import assert from 'node:assert/strict'
import {FieldModelQueue} from '../src/presentation/models/sc2/field-model-queue.mjs'
import {SelectionRingKit} from '../src/presentation/stage/selection-rings.mjs'

function scheduled(t, busy) {
  const queue = new FieldModelQueue(busy)
  const frames = new Set()
  const raf = globalThis.requestAnimationFrame, cancel = globalThis.cancelAnimationFrame
  globalThis.requestAnimationFrame = f => { frames.add(f); return f }
  globalThis.cancelAnimationFrame = f => frames.delete(f)
  t.after(() => {
    queue.dispose()
    if (raf) globalThis.requestAnimationFrame = raf
    else delete globalThis.requestAnimationFrame
    if (cancel) globalThis.cancelAnimationFrame = cancel
    else delete globalThis.cancelAnimationFrame
  })
  return {queue, advance() {
    assert.equal(frames.size, 1)
    frames.values().next().value()
  }}
}

test('cold field packs start at most once per frame and do not wait for a slow download', async t => {
  const {queue, advance} = scheduled(t)
  const slow = Promise.withResolvers(), order = []
  const first = queue.enqueue('unit', false, () => { order.push('unit'); return slow.promise })
  const background = queue.enqueue('debris', true, () => order.push('debris'))
  const morph = queue.enqueue('morph', true, idle => { assert.equal(idle, false); order.push('morph') })
  const live = queue.enqueue('enemy', false, () => order.push('enemy'))
  queue.promote('morph')
  assert.deepEqual(order, ['unit'])
  advance()
  assert.deepEqual(order, ['unit','enemy'])
  advance()
  assert.deepEqual(order, ['unit','enemy','morph'])
  advance()
  await Promise.all([live, background, morph])
  assert.deepEqual(order, ['unit','enemy','morph','debris'])
  slow.resolve(42)
  assert.equal(await first, 42)
})

test('failed requests propagate errors and disposal settles pending work without loading it', async t => {
  const {queue, advance} = scheduled(t)
  const idle = queue.enqueue('later', true, () => assert.fail('stale asset'))
  const live = queue.enqueue('bad', false, () => { throw Error('invalid pack') })
  advance()
  await assert.rejects(live, /invalid pack/)
  queue.dispose()
  assert.equal(await idle, null)
  assert.equal(await queue.enqueue('another', false, () => 1), null)
})

test('first selection and first hover use the original high resolution ring on the first visible frame', t => {
  const rings = new SelectionRingKit()
  t.after(() => rings.dispose())
  const e = {id:1, kind:'sc2_marine', team:0}
  const ring = rings.createMesh(e, true)
  t.after(() => ring.geometry.dispose())
  const actor = {ring, relief:true}
  assert.equal(ring.visible, false)
  assert.equal(ring.material.map, null)
  rings.updateActorRing(actor, e, false, true)
  assert.equal(ring.visible, true)
  assert.equal(ring.material, rings.getHoverMaterial(16,0))
  rings.updateActorRing(actor, e, true, false)
  assert.equal(ring.material, rings.getSolidMaterial(16,0))
  assert.equal(ring.material.map.image.width,384)
  rings.updateActorRing(actor,e,false,false)
  assert.equal(ring.visible,false)
})

test('pending live decodes yield only speculative starts, allow promotion and bound starvation', async t => {
  let busy=true
  const {queue,advance}=scheduled(t,()=>busy)
  const order=[]
  const warm = queue.enqueue('future',true,()=>order.push('future'))
  const now = queue.enqueue('visible',true,idle=>{assert.equal(idle,false);order.push('visible')})
  advance()
  assert.deepEqual(order,[])
  queue.promote('visible')
  advance()
  assert.deepEqual(order,['visible'])
  for(let n=0;n<4;n++)advance()
  assert.deepEqual(order,['visible'])
  advance()
  await Promise.all([now,warm])
  assert.deepEqual(order,['visible','future'])
  const next=queue.enqueue('more',true,()=>order.push('more'))
  advance()
  assert.equal(order.length,2)
  busy=false
  advance()
  await next
  assert.deepEqual(order,['visible','future','more'])
})

test('field shader warm-up matches independent color, specular, normal and packed ORM inputs', async t => {
  const {Scene,OrthographicCamera,RepeatWrapping,LinearMipmapLinearFilter} = await import('three')
  const {Sc2ModelFactory} = await import('../src/presentation/models/sc2/index.mjs')
  const factory=new Sc2ModelFactory()
  const scene=new Scene(), bodies=[]
  let calls=0
  const renderer={isWebGPURenderer:true,async compileAsync(holder) {
    calls++
    holder.traverse(mesh=>{
      const m=mesh.material
      if(mesh.skeleton?.bones.length===160&&m?.specularColorMap&&m.aoMap&&m?.userData?.sc2Shared){
        bodies.push({m,uv1:!!mesh.geometry.attributes.uv1})
      }
    })
  }}
  t.after(()=>factory.dispose())
  await factory.prewarmHologramPipelines(renderer,new OrthographicCamera(),scene)
  await factory.prewarmHologramPipelines(renderer,new OrthographicCamera(),scene)
  assert.equal(calls,1)
  assert.equal(scene.children.length,0)
  assert.ok(bodies.length)
  assert.deepEqual(new Set(bodies.map(o=>o.uv1)),new Set([true,false]))
  for(const {m} of bodies){
    assert.equal(m.aoMap,m.roughnessMap)
    assert.equal(m.aoMap,m.metalnessMap)
    const channels=[m.map,m.aoMap,m.specularColorMap,m.normalMap]
    if(m.emissiveMap)channels.push(m.emissiveMap)
    assert.equal(new Set(channels).size,channels.length)
    for(const tex of channels){
      assert.equal(tex.wrapS,RepeatWrapping)
      assert.equal(tex.wrapT,RepeatWrapping)
      assert.equal(tex.minFilter,LinearMipmapLinearFilter)
    }
  }
})
