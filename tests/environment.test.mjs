import test from 'node:test'
import assert from 'node:assert/strict'
import {EnvironmentState} from '../src/presentation/stage/environment/state.ts'

test('visual scene settings return detached values and invalidate only real changes',()=>{
  const state=new EnvironmentState(),first=state.snapshot()
  first.scene='terrain'
  assert.equal(state.snapshot().scene,'whitebox')
  assert.equal(state.revision,0)
  state.configure({scene:'whitebox'})
  assert.equal(state.revision,0)
  const configured=state.configure({scene:'terrain',weather:'snow',creep:true})
  assert.equal(state.revision,1)
  assert.equal(configured.scene,'terrain')
  assert.equal(configured.weather,'snow')
  configured.intensity=0
  assert.equal(state.snapshot().intensity,.75)
})

test('invalid visual patches fail atomically and do not introduce gameplay fields',()=>{
  const state=new EnvironmentState(),before=state.snapshot()
  for(const patch of [{scene:'archive'},{weather:'aurora'},{weather:'rain',intensity:NaN},{windStrength:Infinity}]){
    assert.throws(()=>state.configure(patch),/Unknown|Invalid/)
    assert.deepEqual(state.snapshot(),before)
    assert.equal(state.revision,0)
  }
  const result=state.configure({damage:99,speed:0,windStrength:9,intensity:-1,thunder:8,windDirection:720})
  assert.equal(result.windStrength,3)
  assert.equal(result.intensity,0)
  assert.equal(result.thunder,1)
  assert.equal(result.windDirection,180)
  assert.equal('damage' in result,false)
  assert.equal('speed' in result,false)
})

test('GM visibility and wind direction are detached presentation settings',()=>{
  const state=new EnvironmentState()
  assert.equal(state.snapshot().scene,'whitebox')
  assert.equal(state.snapshot().weatherVisible,true)
  assert.equal(state.snapshot().vegetation,true)
  const shown=state.configure({scene:'terrain',weather:'snow',weatherVisible:false,vegetation:false,creep:true,windDirection:120})
  assert.equal(shown.weather,'snow')
  assert.equal(shown.weatherVisible,false)
  assert.equal(shown.vegetation,false)
  assert.equal(shown.creep,true)
  assert.equal(shown.windDirection,120)
  state.configure({scene:'whitebox'})
  assert.equal(state.snapshot().weather,'snow')
  assert.equal(state.snapshot().weatherVisible,false)
  shown.vegetation=true
  assert.equal(state.snapshot().vegetation,false)
})
