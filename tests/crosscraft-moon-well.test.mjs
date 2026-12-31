import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import {MoonWell,moonWellFill,moonWaterFrame} from '../src/presentation/models/wc3/moon-well.mjs'
import {moonWellReplenish} from '../src/presentation/stage/wc3-effects/moon-well-replenish.mjs'

test('moon well presentation reads capacity, construction and actual resource from the current snapshot',()=>{
  assert.equal(moonWellFill({started:false,energy:150,maxEnergy:300}),0)
  assert.equal(moonWellFill({build:.99,energy:150,maxEnergy:300}),0)
  assert.equal(moonWellFill({build:1,energy:100,maxEnergy:300}),1/3)
  assert.equal(moonWellFill({energy:100,maxEnergy:425}),100/425)
  assert.equal(moonWellFill({energy:500,maxEnergy:425}),1)
  assert.equal(moonWellFill({energy:0,maxEnergy:300}),0)
  const keys=[0,33,67,100]
  assert.equal(moonWaterFrame(keys,100,.032),0)
  assert.equal(moonWaterFrame(keys,100,.067),2)
  assert.equal(moonWaterFrame(keys,100,.100),0)
  assert.equal(moonWaterFrame(keys,100,.145),1)
})

test('water, light and caster pulses follow a single visible well, independent of the shared material',()=>{
  const plane=new T.Mesh(new T.PlaneGeometry(1,1).rotateX(-Math.PI/2),new T.MeshBasicMaterial())
  const config={pages:['beam','spark','ring','corona','glow','wave'],
    idle:{rate:4,life:1.5,width:22.5,speed:.75,split:.4,size:[2,7,15],alpha:[.5,.25,0]},
    cast:{rate:100,life:3,width:22.5,speed:45,variance:.4,spread:.26,split:.3,size:[11,3,1],alpha:[1,1,0],start:.034,end:.5}}
  const assets={water:plane,rim:plane,glow:plane.material,prepare(){},sample(){},particles:config}
  const root=new T.Group(),out=new T.Vector3()
  root.position.set(20,12,18)
  root.scale.setScalar(2)
  const a=new MoonWell(assets),b=new MoonWell(assets)
  a.mount(root)
  b.mount(root)
  const full={id:3,energy:300,maxEnergy:300},empty={...full,energy:0}
  a.update({...full,build:.3},0)
  assert.equal(a.lightAnchor(out),false)
  a.warmup()
  assert.equal(a.releases.length,0)
  a.update(full,1)
  b.update(full,1)
  assert.equal(a.lightAnchor(out),true)
  assert.ok(Math.abs(out.y-(12+2*11.25))<1e-5)
  assert.equal(a.water.material,b.water.material)
  a.replenish(1.1,0,0)
  assert.equal(a.releases.length,0)
  a.replenish(1.1,50,10)
  assert.equal(a.releases.length,1)
  a.update(empty,1.1)
  a.update(empty,1.2)
  const partial=a.fill
  assert.ok(partial>0&&partial<1)
  a.update(empty,1.2)
  assert.equal(a.fill,partial)
  a.update(empty,1.4)
  assert.equal(a.lightAnchor(out),false)
  assert.equal(b.lightAnchor(out),true)
  assert.equal(b.releases.length,0)
  a.update(full,1.5)
  a.update(full,1.8)
  assert.equal(a.fill,1)
  a.update(full,0)
  assert.equal(a.releases.length,0)
  a.dispose()
  b.dispose()
  assert.equal(root.children.length,0)
  plane.material.dispose()
  plane.geometry.dispose()
})

test('one confirmed replenish event produces one recipient effect, zero gains produce none',()=>{
  const flashes=[]
  const brush={glow:(center,r,tint)=>flashes.push(tint)}
  const target=new T.Vector3(1,2,3)
  const cast=(life,mana)=>moonWellReplenish(brush,{replenishLife:life,replenishMana:mana},target,target,.2,1)
  cast(0,0)
  assert.equal(flashes.length,0)
  cast(40,0)
  cast(0,20)
  cast(20,15)
  assert.equal(flashes.length,3)
  assert.equal(new Set(flashes).size,3)
})
