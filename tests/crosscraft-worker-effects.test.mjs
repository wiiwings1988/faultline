import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import {WC3_UNIT_SPECS as units} from '../src/units/wc3-catalog.ts'
import {fieldAction,selectWc3Clip} from '../src/presentation/models/wc3/animation.mjs'
import {WorkerBatch} from '../src/presentation/stage/wc3-worker-batch.mjs'
import {Wc3WorkerEffects} from '../src/presentation/stage/wc3-worker-effects.mjs'

const action=(kind,e)=>fieldAction(units['wc3_'+kind],{id:1,rules:'warcraft',...e},false)
const lumber={action:'harvest',target:3,resource:'lumber'}
const gold={action:'harvest',target:3,resource:'gold'}
const repair={action:'repair',target:3}

test('a command, a missing endpoint or the tail of a repair sound cannot start work',()=>{
  for (const code of ['hpea','opeo','hmil','uaco','ewsp','ugho']) {
    assert.equal(action(code,{order:'repair',spell:'Work'}),'stand')
    assert.equal(action(code,{order:'build'}),'stand')
    assert.equal(action(code,{order:'harvest',gathering:true}),'stand')
    assert.equal(action(code,{work:{action:'repair'}}),'stand')
    assert.equal(action(code,{moving:true,work:repair}),'walk')
  }
  assert.equal(action('hpea',{work:{action:'build',target:3}}),'stand work')
  assert.equal(action('ewsp',{work:lumber}),'stand lumber')
  assert.equal(action('ewsp',{work:repair}),'stand work')
  assert.equal(action('uaco',{work:gold}),'stand work gold')
  assert.equal(action('usap',{sacrificing:true}),'stand work')
  assert.equal(action('usap',{sacrificing:false}),'stand')
})

test('the first swing, carrying, switching rules and unloading choose the matching geoset',()=>{
  const clips=new Map([['attack 1','empty'],['attack lumber 1','packed']])
  for (const code of ['hpea','opeo','ugho']) {
    const spec=units['wc3_'+code],cut=action(code,{work:lumber})
    assert.equal(cut,'attack lumber')
    assert.equal(selectWc3Clip(clips,spec,cut,{work:lumber}),'empty')
    assert.equal(selectWc3Clip(clips,spec,cut,{work:lumber,gasCargo:2}),'packed')
    assert.equal(action(code,{gasCargo:10,moving:true}),'walk lumber')
    assert.equal(action(code,{gasCargo:10}),'stand lumber')
    assert.equal(action(code,{gasCargo:0}),'stand')
  }
  assert.equal(action('opeo',{work:gold}),'stand work')
  assert.equal(action('opeo',{work:repair,cargo:10}),'stand work gold')
  assert.equal(action('opeo',{rules:'starcraft',gasCargo:4,moving:true}),'walk gold')
  assert.equal(action('hpea',{rules:'starcraft',cargo:7,moving:true}),'walk lumber')
})

test('a mine uses active visible channels, including zero, even with five assigned workers',()=>{
  const clips=new Map([['stand 1','idle'],['stand work first','one'],['stand work fifth','five']])
  for (const [activeWorkers,name] of [[0,'idle'],[1,'one'],[5,'five'],[undefined,'five']]) {
    const e={workers:5,activeWorkers}
    assert.equal(selectWc3Clip(clips,units.wc3_egol,action('egol',e),e),name)
    assert.equal(action('ngol',e),activeWorkers===0 ? 'stand' : 'stand work')
  }
})

test('the contact follows the visible tool, stays in world space and is removed on loss of the endpoint',()=>{
  const scene=new T.Scene(),fx=new Wc3WorkerEffects(scene)
  const pages=Object.fromEntries(['cross','metal','lit','dust'].map(k=>[k,[0,0,8,8,1,1]]))
  fx.data={width:8,height:8,pages,contacts:{hpea:{'Stand Work 1':.334}}}
  fx.glow=new WorkerBatch(scene,fx.data,null,true)
  fx.debris=new WorkerBatch(scene,fx.data,null,false)
  const e={id:1,kind:'wc3_hpea',work:repair}
  const weapon=new T.Group(),root=new T.Group(),rig=new T.Group()
  root.add(rig)
  rig.add(weapon)
  weapon.position.set(28,15,4)
  const body={kind:e.kind,root,rig,spec:units[e.kind],sockets:{weapon},action:'stand work',
    anim:{time:.31},active:{name:'Stand Work 1',duration:.6}}
  const hall={id:3,kind:'wc3_htow'}
  const actors=new Map([[1,{e,body,base:root}],[3,{e:hall,wcKind:hall.kind,body:{spec:units[hall.kind]}}]])
  fx.sync({rules:'warcraft',tick:20,entities:[e,hall]})
  fx.draw(actors,null,1)
  assert.equal(fx.glow.mesh.visible,false)
  body.anim.time=.34
  fx.draw(actors,null,1.03)
  assert.equal(fx.glow.mesh.visible,true)
  assert.equal(fx.debris.mesh.visible,true)
  weapon.position.x=10
  fx.draw(actors,null,1.03)
  assert.equal(fx.contacts.get(e.id).point.x,28)
  actors.delete(hall.id)
  fx.draw(actors,null,1.05)
  assert.equal(fx.glow.mesh.visible,false)
  assert.equal(fx.debris.mesh.visible,false)
  fx.sync({rules:'warcraft',tick:21,entities:[{...e,work:undefined}]})
  assert.equal(fx.contacts.size,0)
  fx.dispose()
  assert.equal(scene.children.length,0)
})
