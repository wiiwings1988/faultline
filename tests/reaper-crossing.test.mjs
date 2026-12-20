import assert from 'node:assert/strict'
import test from 'node:test'
import {World} from '../src/domain/world.ts'
import {D,HZ,REAPER_VAULT_SPEED_SCALE} from '../src/domain/shared.ts'

// Isolate traversal from map-specific ledge selection. Distances in the
// gameplay plane are independent of the wing pose and terrain height.
// Per 2026-12-20 producer spec, cliff/ridge vaulting travels at 55% of
// ground speed (168 -> 92.4 u/s) to enforce tactical cost and airborne time.
function crossing(span){
  const world=new World('training','sc2','custom')
  const start={x:640,y:640},end={x:start.x+span,y:start.y}
  const pilot=world.add('sc2_reaper',0,start)
  const state=pilot.sc2Data
  state.currentSpeed=D.sc2_reaper.speed
  state.cliffJump={start,end}
  return {pilot,state,start,end,step:()=>world.sc2Data.physics.advanceCliffJump(pilot)}
}

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} vs ${b}`)
const stride=D.sc2_reaper.speed*REAPER_VAULT_SPEED_SCALE/HZ

for(const span of [80,208,320]){
  test(`Reaper crosses ${span} world units at scaled vault speed and folds on the far side`,()=>{
    const {pilot,state,start,end,step}=crossing(span)
    const expected=Math.ceil(span/stride)
    for(let i=1;i<=expected;i++){
      step()
      near(pilot.x-start.x,Math.min(span,i*stride))
      assert.equal(pilot.flying,false)
      if(i<expected)near(state.cliffProgress,i*stride/span)
    }
    near(pilot.x,end.x)
    near(state.currentSpeed,D.sc2_reaper.speed)
    assert.equal(state.cliffJump,undefined)
    assert.equal(state.cliffJumpTicks,0)
  })
}

test('a slow during a crossing changes only subsequent travel, not prior progress',()=>{
  const {pilot,state,start,step}=crossing(208)
  step()
  pilot.slowTicks=10
  step()
  near(pilot.x-start.x,1.5*stride)
  near(state.cliffProgress,1.5*stride/208)
  pilot.slowTicks=0
  step()
  near(pilot.x-start.x,2.5*stride)
})

test('a continued move uses the remaining ground step after reaching a free landing',()=>{
  const {pilot,state,start,step}=crossing(80)
  pilot.enqueue({action:'move',x:980,y:start.y})
  const steps=Math.ceil(80/stride)
  for(let i=0;i<steps;i++)step()
  assert.equal(state.cliffJump,undefined)
  const expectedPostLanding=(steps*stride-80)/REAPER_VAULT_SPEED_SCALE
  near(pilot.x-start.x,80+expectedPostLanding)
  near(state.currentSpeed,D.sc2_reaper.speed)
})
