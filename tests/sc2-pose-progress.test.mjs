import test from 'node:test'
import assert from 'node:assert/strict'
import {progressPose} from '../src/presentation/stage/pose-progress.mjs'
import {Scene,Texture} from 'three'
import {Sc2RallyPoints,pulseAt} from '../src/presentation/stage/sc2-rally.mjs'
import {rallyPath} from '../src/presentation/stage/sc2-rally-path.mjs'

test('construction, warp-in and upgrades follow fractional display time without editing either snapshot',()=>{
  for (const kind of ['sc2_barracks','sc2_hatchery','sc2_pylon','sc2_zealot']) {
    const a=Object.freeze({kind,id:1,build:.25})
    const b=Object.freeze({...a,build:.5})
    const seen=new Set()
    for(let i=0;i<6;i++) seen.add(progressPose(a,b,i/6).build)
    assert.equal(seen.size,6)
    assert.equal(progressPose(a,b,.5).build,.375)
    assert.equal(progressPose(a,b,1),b)
    assert.equal(a.build,.25)
    assert.equal(b.build,.5)
  }
  for (const [kind,morphTarget] of [
    ['sc2_command_center','sc2_orbital_command'],['sc2_spire','sc2_greater_spire'],
    ['sc2_hatchery','sc2_lair'],['sc2_gateway','sc2_warpgate'],['sc2_warpgate','sc2_gateway'],
  ]) {
    const a={kind,morphTarget,morphProgress:.25,progress:.25,build:1}
    const b={...a,morphProgress:.5,progress:.5}
    const mid=progressPose(a,b,.5)
    assert.equal(mid.morphProgress,.375)
    assert.equal(mid.progress,.375)
    assert.equal(mid.kind,kind)
    assert.equal(mid.morphTarget,morphTarget)
    const cancelled={kind,build:1}
    assert.equal(progressPose(b,cancelled,.5),cancelled)
  }
})

test('completion, replacement, regressions, halt and resume keep the exact current pose',()=>{
  const prev={kind:'sc2_barracks',build:.4}
  for(const change of [{build:1},{build:.1},{kind:'sc2_factory'},{started:false},{halted:true}]) {
    const next={...prev,build:.5,...change}
    assert.equal(progressPose(prev,next,.25),next)
  }
  const resumed={...prev,build:.6}
  assert.equal(progressPose({...prev,halted:true},resumed,.5),resumed)
  const vent={kind:'sc2_firebat',firebat:{mode:'vent',timer:1}}
  assert.equal(progressPose({...vent,firebat:{mode:'vent',timer:1.25}},vent,.5).firebat.timer,1.125)
  assert.equal(progressPose({...vent,firebat:{mode:'push',timer:0}},vent,.5),vent)
})

test('M3 Star2Part rally pulses overlap at the authored rate and do not depend on frame count',()=>{
  const emitter={rate:4,life:.4,sizes:[.05,1.11,1.11],sizeMiddle:.996,alphaMiddle:.5,alpha:[1,1,0]}
  assert.equal(pulseAt(emitter,0,0).size,.05)
  assert.equal(pulseAt(emitter,0,1).age,.25)
  assert.equal(pulseAt(emitter,.16,1),undefined)
  assert.deepEqual(pulseAt(emitter,.125,0),pulseAt(emitter,30.125,0))
  assert.ok(pulseAt(emitter,.125,1).alpha<.2)
  assert.ok(pulseAt(emitter,.125,1).size>pulseAt(emitter,.125,0).size)
})

test('rally arrows move toward the endpoint without rebuilding stationary route geometry',()=>{
  for (const [race,kind] of [['terran','sc2_barracks'],['protoss','sc2_gateway'],['zerg','sc2_hatchery']]) {
    const points=new Sc2RallyPoints(new Scene())
    const pathMap=new Texture()
    const route={width:.15,length:.8,colors:{Rally:[255,200,200,200]}}
    const path=rallyPath(pathMap,route)
    const rally={x:500,y:100}
    const marker={root:{position:{x:rally.x,z:rally.y}},dispose(){}}
    points.pools.set(race,{pathMap,route,paths:[path],markers:[marker],channels:[],layers:[]})
    const draw=time=>{
      points.begin()
      for (const y of [100,300]) points.place({kind,x:100,y,rally},race,time,null)
      points.end()
      return path.mesh.material.map.offset.y
    }
    assert.equal(draw(1.125),-.125)
    const {position,uv}=path.mesh.geometry.attributes
    const version=position.version
    assert.ok(position.getX(2)>position.getX(0) && uv.getY(2)>uv.getY(0))
    assert.equal(draw(1.25),-.25)
    assert.equal(draw(1.25),-.25)
    assert.equal(draw(2.125),-.125)
    assert.equal(position.version,version)
    points.dispose()
  }
})
