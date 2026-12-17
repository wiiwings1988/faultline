import test from 'node:test'
import assert from 'node:assert/strict'
import {PuddleState} from '../src/presentation/stage/environment/wet-film.mjs'

const rain=intensity=>({weather:'rain',intensity})
const heavy=rain(.75),storm=rain(1),clear={weather:'clear',intensity:0}

test('standing water requires sustained heavy rain and forms after a delay',()=>{
 const light=new PuddleState(),pool=new PuddleState(),fast=new PuddleState()
 assert.equal(light.update(0,rain(.59)),0)
 assert.equal(light.update(120,rain(.59)),0)
 assert.equal(light.update(120,rain(.60)),0)
 assert.ok(light.update(180,rain(.60))>0)
 assert.equal(pool.update(0,heavy),0)
 assert.equal(pool.update(2,heavy),0)
 const shallow=pool.update(8,heavy),full=pool.update(20,heavy)
 assert.ok(shallow>0&&full>shallow)
 assert.equal(fast.update(0,storm),0)
 assert.ok(fast.update(8,storm)>shallow)
 assert.ok(fast.update(20,storm)>full)
})

test('weaker rain and clear skies drain existing water without snapping',()=>{
 for(const next of [heavy,rain(.25),rain(0),clear]){
  const pool=new PuddleState()
  pool.update(0,storm)
  const full=pool.update(20,storm)
  assert.equal(pool.update(20,next),full)
  const receding=pool.update(22,next)
  assert.ok(receding>0&&receding<full)
  const settled=pool.update(120,next)
  assert.ok(settled<receding)
  if(next===heavy)assert.ok(settled>0)
  else assert.equal(settled,0)
 }
})

test('paused edits preserve water, but reset and time reversal clear it',()=>{
 const pool=new PuddleState()
 pool.update(0,heavy)
 const level=pool.update(8,heavy)
 assert.ok(level>0)
 for(const next of [storm,clear,heavy])assert.equal(pool.update(8,next),level)
 assert.equal(pool.update(1,heavy),0)
 assert.ok(pool.update(12,heavy)>0)
 pool.reset()
 assert.equal(pool.update(12,heavy),0)
})

test('equal match time gives equal water levels at different sampling rates',()=>{
 function sequence(hz){
  const pool=new PuddleState()
  pool.update(0,heavy)
  for(let i=1;i<=8*hz;i++)pool.update(i/hz,heavy)
  const rising=pool.update(8,clear)
  for(let i=1;i<=2*hz;i++)pool.update(8+i/hz,clear)
  return [rising,pool.update(10,clear)]
 }
 const slow=sequence(1),fast=sequence(60)
 assert.ok(slow[0]>slow[1]&&slow[1]>0)
 slow.forEach((value,i)=>assert.ok(Math.abs(value-fast[i])<1e-9))
})
