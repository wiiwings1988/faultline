import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Sim} from '../src/domain/sim.ts'
import {Session} from '../src/application/session.ts'
import {ProductionOrders} from '../src/application/production.ts'
import {ConsoleInput} from '../src/presentation/console.ts'

function harness(){
  const sent=[]
  const match={command(c){sent.push(c)},rate(){},reset(){}}
  const camera={look(){},bounds(){return {x:0,y:0,w:1200,h:800}}}
  const session=new Session(match,camera,{play(){},mute(){}})
  session.reset()
  session.accept(new Sim('training').frame())
  const desk=new ConsoleInput(session,new ProductionOrders(session,match))
  return {session,desk,sent}
}
test('the same keys operate on the visible panel without changing combat selection or groups',()=>{
  const {session,desk,sent}=harness()
  const before=structuredClone(session.frame)
  const squad=session.chosen
  const control=k=>desk.view(null).actions.find(a=>a.key===k)?.id
  desk.group('2',true,false)
  assert.equal(control('Q'),'push')
  desk.use('push')
  desk.use('production')
  assert.equal(session.mode,'')
  assert.equal(control('E'),'production:train:firebat')
  desk.use(control('E'))
  const bay=before.entities.find(e=>e.team===0&&e.kind==='bay')
  assert.deepEqual(sent,[{action:'train',ids:[bay.id],kind:'firebat'}])
  desk.group('2',false,true)
  assert.equal(desk.view(null).production.tab,'hq')
  assert.equal(control('Q'),'production:train:worker')
  desk.use('production:train:firebat')
  assert.equal(sent.length,1,'a stale action cannot enqueue through the wrong tab')
  desk.use(control('Q'))
  assert.equal(sent[1].kind,'worker')
  desk.use('pause')
  desk.use(control('Q'))
  assert.equal(sent.length,2)
  desk.use('close')
  desk.use('production')
  assert.deepEqual(session.chosen,squad)
  assert.deepEqual(session.frame,before)
  desk.use('workers')
  desk.group('2',false,false)
  assert.deepEqual(session.chosen,squad)
  assert.equal(control('Q'),'push')
})
test('construction and cancellation use eligible actors from the latest snapshot',()=>{
  const {session,desk,sent}=harness()
  const bay=session.frame.entities.find(e=>e.team===0&&e.kind==='bay')
  const underConstruction={...bay,id:76,build:.5}
  const enemy={...bay,id:77,team:1,queue:['ranger']}
  const busy={...bay,id:78,queue:['worker']}
  session.accept({...session.frame,tick:1,entities:[...session.frame.entities,underConstruction,enemy,busy]})
  desk.use('production')
  desk.use('production:cancel')
  assert.deepEqual(sent,[{action:'cancel',ids:[busy.id]}])
  desk.use('production:train:firebat')
  assert.deepEqual(sent[1].ids,[bay.id,busy.id])
  desk.group('3',false,false)
  desk.use('production:build:relay')
  assert.equal(desk.open,false)
  assert.equal(session.chosen[0].kind,'worker')
  assert.equal(session.mode,'build:relay')
  desk.use('production')
  desk.use('restart')
  assert.equal(desk.open,false)
})
