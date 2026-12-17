import test from 'node:test'
import assert from 'node:assert/strict'
import {Snowpack} from '../src/presentation/stage/environment/terrain/snowpack.ts'

const snow=(intensity,snowDepth=1)=>({weather:'snow',intensity,snowDepth})
const heavy=snow(1),light=snow(.25),clear={...heavy,weather:'clear'}

test('snow starts on bare ground and weaker snowfall continues adding to the pack',()=>{
 const a=new Snowpack(),b=new Snowpack()
 assert.equal(a.update(37,heavy),0)
 assert.equal(b.update(37,light),0)
 const deep=a.update(45,heavy),thin=b.update(45,light)
 assert.ok(deep>thin&&thin>0)
 assert.equal(a.update(45,light),deep)
 assert.ok(a.update(49,light)>deep)
})

test('sustained snowfall respects the GM depth multiplier',()=>{
 for(const limit of [0,.5,1.5]){
  const pack=new Snowpack(),settings=snow(1,limit)
  assert.equal(pack.update(0,settings),0)
  assert.equal(pack.update(180,settings),limit)
  assert.equal(pack.update(180,snow(1,0)),0)
  assert.equal(pack.update(180,heavy),1)
 }
})

test('stopping snow preserves the pack, which melts gradually and can accumulate again',()=>{
 for(const after of [snow(0),clear,{...heavy,weather:'rain'},{...heavy,weather:'wind'}]){
  const pack=new Snowpack()
  pack.update(0,heavy)
  const full=pack.update(180,heavy)
  assert.equal(pack.update(180,after),full)
  const left=pack.update(182,after)
  assert.ok(left>0&&left<full)
  assert.equal(pack.update(182,light),left)
  assert.ok(pack.update(186,light)>left)
  pack.update(186,after)
  assert.equal(pack.update(366,after),0)
 }
})

test('match seconds govern accumulation and melt across frame rates, speed and pauses',()=>{
 function sequence(hz,speed){
  const pack=new Snowpack()
  const run=(start,seconds,weather)=>{
   let depth
   for(let i=0;i<=seconds*hz/speed;i++)depth=pack.update(start+i*speed/hz,weather)
   return depth
  }
  const depth=run(0,8,heavy)
  for(const settings of [clear,light,heavy,clear])assert.equal(pack.update(8,settings),depth)
  return [depth,run(8,2,clear)]
 }
 const baseline=sequence(1,1)
 assert.ok(baseline[0]>baseline[1]&&baseline[1]>0)
 for(const values of [sequence(60,1),sequence(60,2)]){
  values.forEach((value,i)=>assert.ok(Math.abs(value-baseline[i])<1e-9))
 }
})

test('rewinding the clock or resetting clears prior snow and elapsed time',()=>{
 const pack=new Snowpack()
 pack.update(0,heavy)
 assert.ok(pack.update(8,heavy)>0)
 assert.equal(pack.update(2,heavy),0)
 assert.ok(pack.update(10,heavy)>0)
 pack.reset()
 assert.equal(pack.update(42,heavy),0)
})
