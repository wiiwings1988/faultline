// node --experimental-strip-types tests/firebat.test.mjs
import assert from 'node:assert/strict'
import {
  FIREBAT as F, makeFirebat, startPush, stopPush, stepFirebat, fireProfile, inFlame, groupPushYaw
} from '../src/units/firebat.ts'

const HZ=20
const near=(a,b)=>assert(Math.abs(a-b)<1e-8,`${a} should equal ${b}`)
// Stationary fire tracks the current target each tick. No shot cadence or heat.
for(const hz of [20,60]){
  const s=makeFirebat()
  let damage=0
  for(let i=0;i<3*hz;i++){
    const yaw=i/hz
    const amount=stepFirebat(s,1/hz,yaw)
    near(amount,14/hz)
    damage+=amount
    assert.equal(s.mode,'basic')
    assert.equal(s.yaw,yaw)
    assert.equal(s.timer,0)
    assert.deepEqual(fireProfile(s),{reach:F.basicReach,halfWidth:F.basicHalfWidth,speed:0})
    assert.equal(s.heat,0)
  }
  near(damage,3*F.dps*.35)
  for(const lost of [null,NaN,Infinity]){
    assert.equal(stepFirebat(s,1/hz,lost),0)
    assert.equal(s.mode,'idle')
    assert(!inFlame(s,15,0,0))
    near(stepFirebat(s,1/hz,0),14/hz)
    assert.equal(s.mode,'basic')
    const end=Math.sqrt(F.basicReach**2-F.basicHalfWidth**2)
    assert(inFlame(s,end,F.basicHalfWidth,0))
    assert(!inFlame(s,end+.001,F.basicHalfWidth,0))
    assert(!inFlame(s,F.basicReach,F.basicHalfWidth,0))
    assert(inFlame(s,F.basicReach,0,0))
    assert(!inFlame(s,F.basicReach+1,0,0))
  }
}

// Identical integrated damage and recovery at different simulation rates.
// The cap tick still belongs to the stream. A manual stop cannot skip vent.
for(const hz of [20,60]){
  const s=makeFirebat()
  startPush(s,Math.PI/2)
  let damage=0
  for(let i=0;i<hz*F.heatSeconds;i++){
    startPush(s,0)
    damage+=stepFirebat(s,1/hz,-1)
    assert.equal(s.yaw,Math.PI/2)
    assert.equal(s.mode,'push')
    assert.equal(fireProfile(s).speed,.75)
  }
  near(damage,270)
  assert.equal(s.heat,1)
  assert.equal(fireProfile(s).halfWidth,2*F.halfWidth)
  near(fireProfile(s).reach-22,(F.reach-22)*1.15)
  if(hz===60)stopPush(s)
  for(let i=0;i<hz*F.ventSeconds;i++){
    startPush(s,Math.PI)
    assert.equal(stepFirebat(s,1/hz,0),0)
    assert.equal(fireProfile(s).speed,1)
    if(i<hz*F.ventSeconds-1)assert.equal(s.mode,'vent')
  }
  assert.equal(s.mode,'idle')
  assert.equal(s.heat,0)
  assert(stepFirebat(s,1/hz,0)>0)
  assert.equal(s.mode,'basic')
}

{
  const s=makeFirebat()
  startPush(s,0)
  for(let i=0;i<3*HZ;i++)stepFirebat(s,1/HZ,null)
  near(s.heat,.5)
  stopPush(s)
  assert.equal(s.mode,'idle')
  assert(stepFirebat(s,1/HZ,1)>0)
  assert.equal(s.mode,'basic')
  near(s.heat,.5-1/HZ/F.coolSeconds)
  for(let i=1;i<2*HZ;i++)stepFirebat(s,1/HZ,1)
  assert.equal(s.heat,0)
  startPush(s,Math.PI)
  assert.equal(s.mode,'push')
  assert.equal(s.yaw,Math.PI)
}

// Pin nominal pose offsets and scale independently of geometry calculations.
{
  near(F.basicReach,148.5)
  near(F.basicHalfWidth,19.5)
  near((F.basicReach-18.5)/13,10)
  near(F.basicHalfWidth*2/(F.basicReach-18.5),1.2/4)
  near(F.reach,152)
  near(F.maxReach,171.5)
  near(F.halfWidth,22)
  near(F.maxHalfWidth,44)
  const s=makeFirebat()
  stepFirebat(s,1/HZ,0)
  assert(inFlame(s,48,-19.5,0))
  assert(!inFlame(s,48,19.501,0))
  assert(inFlame(s,100,24.5,5))
  assert(!inFlame(s,100,24.501,5))
  assert(inFlame(s,153.5,0,5))
  assert(!inFlame(s,153.501,0,5))
  assert(inFlame(s,-3,23.5,5))
  assert(!inFlame(s,-3.001,23.5,5))
  const end=Math.sqrt(148.5**2-19.5**2)
  assert(inFlame(s,end+3,23.5,5))
  assert(!inFlame(s,end+3.001,23.5,5))
  s.yaw=Math.PI/2
  assert(inFlame(s,19.5,end,0))
  assert(!inFlame(s,19.501,end,0))
}

// Edge, near end, sloped side, rounded corner, behind and rotated checks.
{
  const s=makeFirebat()
  assert(!inFlame(s,10,0,1))
  startPush(s,0)
  assert(inFlame(s,0,11,0))
  assert(inFlame(s,0,12,0))
  assert(inFlame(s,0,20,0))
  assert(!inFlame(s,0,20.001,0))
  assert(inFlame(s,65,-16.5,0))
  assert(inFlame(s,65,17,0))
  assert(inFlame(s,76,-21,0))
  assert(!inFlame(s,76,21.001,0))
  const tangent=21+5*Math.hypot(1,2/152)
  assert(inFlame(s,76,tangent,5))
  assert(!inFlame(s,76,tangent+.001,5))
  assert(inFlame(s,152+3,22+4,5))
  assert(!inFlame(s,152+4,22+4,5))
  assert(!inFlame(s,-12,0,11))
  s.yaw=Math.PI/2
  assert(inFlame(s,20,130,0))
  assert(!inFlame(s,130,0,0))
}

// Only eligible casters determine the parallel direction. Translating a unit
// during a push changes its origin, never the yaw of the existing stream.
{
  const a={x:-5,y:0,firebat:makeFirebat()}
  const b={x:5,y:0,firebat:makeFirebat()}
  const v={x:-35,y:30,firebat:{...makeFirebat(),mode:'vent',heat:1,timer:F.ventSeconds}}
  const group=[a,b,v,{x:2,y:-12}]
  assert.equal(groupPushYaw(group,0,0),null)
  assert.equal(groupPushYaw(group,NaN,1),null)
  const yaw=groupPushYaw(group,0,10)
  near(yaw,Math.PI/2)
  for(const u of group)if(u.firebat)startPush(u.firebat,yaw)
  assert.equal(groupPushYaw(group,10,10),null)
  assert.equal(v.firebat.mode,'vent')
  a.x+=40
  b.y-=20
  for(const u of [a,b]){
    startPush(u.firebat,0)
    stepFirebat(u.firebat,1/HZ,0)
    near(u.firebat.yaw,Math.PI/2)
    assert(inFlame(u.firebat,0,120,1))
    assert(!inFlame(u.firebat,120,0,1))
  }
}

// Preheating empty ground expands the footprint. Cooling resumes on stop,
// and a second push keeps residual heat.
{
  const s=makeFirebat()
  startPush(s,0)
  assert(inFlame(s,140,0,0))
  assert(!inFlame(s,162,0,0))
  assert(!inFlame(s,120,32,0))
  for(let i=0;i<5*HZ;i++)stepFirebat(s,1/HZ,null)
  assert(inFlame(s,140,0,0))
  assert(inFlame(s,162,0,0))
  assert(inFlame(s,120,-32,0))
  stopPush(s)
  assert.equal(fireProfile(s).speed,1)
  assert(!inFlame(s,120,0,0))
  for(let i=0;i<HZ;i++)stepFirebat(s,1/HZ,null)
  near(s.heat,5/6-.25)
  startPush(s,1)
  near(s.heat,5/6-.25)
  near(s.yaw,1)
  const snapshot={...s}
  for(const dt of [0,-1,NaN,Infinity]){
    assert.equal(stepFirebat(s,dt,1),0)
    assert.deepEqual(s,snapshot)
  }
}

// Residual heat can leave less than one tick before cap. Never apply more
// than the remaining stream time or allow a re-cast to bypass the lockout.
{
  const s=makeFirebat()
  s.heat=1-.01/F.heatSeconds
  startPush(s,0)
  const damage=stepFirebat(s,1/HZ,null)
  assert(damage>0&&damage<=.01*F.maxDps)
  assert.equal(s.heat,1)
  stopPush(s)
  startPush(s,Math.PI)
  assert.equal(s.mode,'vent')
  assert(!inFlame(s,15,0,0))
  assert.equal(stepFirebat(s,1/HZ,0),0)
  near(s.timer,F.ventSeconds-1/HZ)
}
console.log('Firebat: continuous fire, parallel lock, heat, movement cost, area, vent and recovery passed.')
