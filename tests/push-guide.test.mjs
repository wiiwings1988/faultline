import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene} from 'three'
import {makeFirebat,fireProfile,startPush,inFlame,FIREBAT} from '../src/units/firebat.ts'
import {pushLanes,PushGuide} from '../src/presentation/stage/push-guide.mjs'

const unit=(y,heat=0,mode='idle')=>({team:0,x:100,y,firebat:{...makeFirebat(),mode,heat}})
const cursor={x:250,y:100}

test('Q during continuous basic fire previews the push range and ignores ineligible casters',()=>{
  const cold=unit(70,0,'basic'),hot=unit(130,.8)
  const others=[unit(270,.7,'vent'),unit(360,.1,'push'),{...unit(540),team:1},{team:0,x:300,y:200}]
  const {yaw,lanes}=pushLanes([cold,...others,hot],cursor)
  assert.equal(yaw,0)
  assert.equal(lanes.length,2)
  assert.equal(lanes[0].reach,FIREBAT.reach)
  assert.equal(cold.firebat.mode,'basic')
  for(const [i,e] of [cold,hot].entries()){
    const state={...e.firebat}
    startPush(state,yaw)
    const {reach,halfWidth}=fireProfile(state)
    assert.deepEqual(lanes[i],{x:e.x,y:e.y,reach,halfWidth})
  }
  assert.equal(pushLanes(others,cursor),null)
  assert.equal(pushLanes([cold,hot],{x:100,y:100}),null)
})

test('the guide submits each footprint separately and tracks heat, terrain and cancellation',()=>{
  const scene=new Scene(),guide=new PushGuide(scene)
  const group=[unit(70),unit(130)]
  const draw=()=>guide.draw(group,cursor,2.25,(x,y)=>y/10)
  draw()
  const {mesh,uniforms}=guide
  const tex=uniforms.lanes.value
  const count=mesh.geometry.drawRange.count
  assert.equal(mesh.visible,true)
  assert.equal(uniforms.count.value,2)
  assert.equal(uniforms.seconds.value,2.25)
  assert.deepEqual(uniforms.axis.value.toArray(),[1,0])
  assert.ok(Math.abs(mesh.geometry.attributes.position.getY(0)-(1.45+(70-FIREBAT.halfWidth)/10))<1e-5)
  for(const heat of [0,.85]){
    for(const e of group)e.firebat.heat=heat
    draw()
    const data=tex.image.data
    assert.equal(tex,uniforms.lanes.value)
    for(let i=0;i<2;i++){
      const [x,y,reach,half]=data.slice(i*4,i*4+4)
      const state={...group[i].firebat,mode:'push'}
      assert.ok(Math.abs(reach-fireProfile(state).reach)<1e-4)
      assert.equal(x,group[i].x)
      assert.equal(y,group[i].y)
      // Midpoint of the two lanes at the far edge is clear when cold.
      assert.equal(Math.abs(y-100)<=half,heat>0)
      assert.equal(inFlame(state,fireProfile(state).reach,100-y,0),heat>0)
    }
  }
  group.pop()
  draw()
  assert.equal(mesh.geometry.drawRange.count,count/2)
  assert.equal(uniforms.count.value,1)
  guide.draw(group,null,3)
  assert.equal(mesh.visible,false)
  guide.dispose()
  assert.equal(scene.children.length,0)
})
