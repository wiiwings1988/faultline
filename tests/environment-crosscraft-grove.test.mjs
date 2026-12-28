import assert from 'node:assert/strict'
import test from 'node:test'
import {groveTint} from '../src/presentation/stage/wc3-harvest-trees.mjs'

test('forest tones vary between neighbours and survive reordering, blight and restoration',()=>{
  const positions=Array.from({length:16},(_,i)=>[360+(i%4)*48,480+Math.floor(i/4)*48])
  const tint=([x,z])=>groveTint(x,z).toArray()
  const normal=positions.map(tint)
  for(const [x,z] of positions){
    const c=groveTint(x,z,true)
    assert.ok(c.toArray().every(v=>v>.76 && v<1.21))
    assert.ok(Math.abs(c.r-c.b)<=Math.abs(groveTint(x,z).r-groveTint(x,z).b))
  }
  assert.deepEqual(normal,positions.slice().reverse().map(tint).reverse())
  assert.ok(new Set(normal.map(a=>a.join(','))).size>8)
})
