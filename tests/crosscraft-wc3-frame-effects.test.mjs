import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import {FrameEffectsCache} from '../src/presentation/stage/wc3-effects/frame-cache.mjs'
import {Brush} from '../src/presentation/stage/wc3-effects/brush.mjs'
import {battlePages} from '../src/presentation/stage/wc3-effects/sheets.mjs'

test('socket caches expire at the end of the draw and preserve absent targets',()=>{
  const cache=new FrameEffectsCache()
  let reads=0
  const actors=new Map([[4,{body:{impactWorld(){return new T.Vector3(++reads,2,1)}}}]])
  cache.beginDraw(actors)
  assert.equal(cache.impactPoint(4).x,1)
  assert.equal(cache.impactPoint(4).x,1)
  assert.equal(cache.castPoint(8),undefined)
  cache.endDraw()
  cache.beginDraw(actors)
  assert.equal(cache.impactPoint(4).x,2)
  cache.endDraw()
  actors.clear()
  cache.beginDraw(actors)
  assert.equal(cache.impactPoint(4),undefined)
  cache.endDraw()
})

test('simultaneous hits retain arrival order at equal priority',()=>{
  const cache=new FrameEffectsCache()
  const shots=[0,4,1,1,3,0,4,3,0,4,1].map((priority,index)=>({priority,index}))
  const expected=shots.slice().sort((a,b)=>b.priority-a.priority)
  cache.sortVisible(shots,1,s=>s.priority)
  assert.deepEqual(shots,expected)
})

test('a full ground stamp still emits all 128 triangles and resamples the next surface',t=>{
  const saved={...battlePages}
  t.after(()=>Object.assign(battlePages,saved))
  Object.assign(battlePages,{keys:['dust'],url:'local'})
  t.mock.method(T.TextureLoader.prototype,'load',(_,ready)=>{ready();return new T.Texture()})
  let calls=0,lift=0
  const brush=new Brush(new T.Scene(),(x,z)=>{calls++;return x-z+lift})
  t.after(()=>brush.dispose())
  for(const n of [0,1]){
    lift=7*n
    calls=0
    brush.reset()
    assert.ok(brush.ground('dust',new T.Vector3(5,7,8),12,0xff0000,1,0))
    assert.equal(calls,81)
    assert.equal(brush.shine.count,384)
    for(let i=0;i<384;i++){
      const positions=brush.shine.pos
      assert.equal(positions.getY(i),Math.fround(positions.getX(i)-positions.getZ(i)+lift+1.65))
    }
  }
})
