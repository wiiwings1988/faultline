import assert from 'node:assert/strict'
import test from 'node:test'
import {World} from '../src/domain/world.ts'
import {Observer} from '../src/domain/observer.ts'
import {HZ,NEUTRAL_TEAM} from '../src/domain/shared.ts'
import {ResourceIncome} from '../src/presentation/stage/resource-income.mjs'

function arena(rules='warcraft') {
  const seats=['wc_human','terran'].map((race,team)=>({
    race,team,side:team,slotIndex:1,name:race,rules,kind:'human',aiProfile:'none',
  }))
  const w=new World('training','sc2','sc2','wc_human','terran','04A',seats)
  const worker=w.add('wc3_hpea',0,{x:300,y:300})
  const hall=w.add('wc3_htow',0,{x:210,y:300})
  const node=w.add('sc2_geyser',NEUTRAL_TEAM,{x:370,y:300})
  w.add('sc2_marine',1,{x:332,y:340})
  w.tick=HZ
  w.refresh()
  return {w,worker,hall,node,viewer:new Observer()}
}

test('visible work counts occupants only after arrival and retires with the endpoint',()=>{
  const {w,worker,node,viewer}=arena()
  worker.enqueue({action:'harvest',target:node.id})
  const read=id=>viewer.frame(w,0).entities.find(e=>e.id===id)
  assert.equal(read(worker.id).work,undefined)
  assert.equal(read(node.id).activeWorkers,0)
  worker.harvester.activelyWorking=true
  assert.deepEqual(read(worker.id).work,{action:'harvest',target:node.id,resource:'gold'})
  assert.equal(read(node.id).activeWorkers,1)
  node.hidden=true
  assert.equal(read(worker.id).work,undefined)
})

test('a delivery displays net income once and never shares the amount with another viewer',()=>{
  const {w,worker,hall,viewer}=arena()
  const before=w.money[0]
  w.collect(0,10,0,worker,hall)
  const other=viewer.frame(w,1,{preserveEvents:true})
  assert.equal(other.fx.find(f=>f.type==='delivery')?.amount,undefined)
  const own=viewer.frame(w,0)
  const event=own.fx.find(f=>f.type==='delivery')
  assert.equal(event.amount,w.money[0]-before)
  assert.equal(event.targetId,hall.id)
  assert.equal(event.resource,'gold')
  const tags=new ResourceIncome()
  tags.accept(own)
  tags.accept(own)
  assert.equal(tags.active.length,1)
  const camera={rect:{width:800,height:600},project:()=>({x:200,y:200})}
  assert.equal(tags.layout(camera,2.5),1)
  assert.equal(tags.active[0].opacity,.5)
  assert.equal(tags.layout(camera,3),0)
  tags.accept({...own,tick:0,fx:[]})
  assert.equal(tags.active.length,0)
})

test('the cargo skin follows the actor while the credited resource follows the rules',()=>{
  for (const rules of ['warcraft','starcraft']) {
    const {w,hall,viewer}=arena(rules)
    const worker=w.add('sc2_probe',0,{x:300,y:340})
    w.collect(0,0,4,worker,hall)
    const event=viewer.frame(w,0).fx.find(f=>f.type==='delivery')
    assert.equal(event.style,'sc2_drop_gas')
    assert.equal(event.resource,rules==='warcraft'?'lumber':'gas')
  }
})
