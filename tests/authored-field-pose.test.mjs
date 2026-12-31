import assert from 'node:assert/strict'
import test from 'node:test'
import {AnimationClip,Bone,BoxGeometry,Group,MeshStandardMaterial,Skeleton} from 'three'
import {poseSampleDue} from '../src/presentation/models/field-pose.mjs'
import {MarineView} from '../src/presentation/models/marine/view.mjs'

test('authored rigs follow each interpolated match time, preserving offscreen, pause and rewind',()=>{
  for (const interval of [.016,.032,.085]) {
    assert.equal(poseSampleDue(0,-Infinity,false,interval),true)
    assert.equal(poseSampleDue(.004,0,false,interval),false)
    assert.equal(poseSampleDue(.004,0,true,interval),true)
    assert.equal(poseSampleDue(.004,.004,true,interval),false)
    assert.equal(poseSampleDue(.002,.004,false,interval),true)
    assert.equal(poseSampleDue(interval,0,false,interval),true)
  }
})

for (const native of [false,true]) {
  test('Marine '+(native ? 'native' : 'legacy')+' samples idle, gait and attack above 120 Hz',t=>{
    const rig=new Group(),muzzle=new Bone()
    muzzle.name='Muzzle'
    rig.add(muzzle)
    const suit=new MeshStandardMaterial(),geometry=new BoxGeometry()
    const asset={
      rig,geometry,palette:()=>({suit}),
      clips:['Idle','Walk','Basic','Fall'].map(name=>new AnimationClip(name,1,[])),
      bindNative:native ? root=>({skin:new Skeleton([root.children[0]])}) : undefined,
    }
    const view=new MarineView(asset,{create:()=>({update(){},dispose(){}})},0)
    t.after(()=>{view.dispose();suit.dispose();geometry.dispose()})
    const samples=t.mock.method(view,'sample')
    const e={id:5,x:0,y:0}
    view.update(e,0)
    view.update(e,.005)
    view.update({...e,x:1,moving:true},.010)
    view.fire(.011)
    view.update(e,.016)
    view.update(e,.021)
    assert.equal(samples.mock.callCount(),5)
    view.update(e,.021)
    view.update(e,.025,null,false,false)
    assert.equal(samples.mock.callCount(),5)
    view.update(e,.025,null,false,true)
    assert.equal(samples.mock.callCount(),6)
  })
}
