import assert from 'node:assert/strict'
import test from 'node:test'
import {Session} from '../src/application/session.ts'
import {Sim} from '../src/domain/sim.ts'

test('GM takes the current selection, starts silently and never issues player orders',()=>{
  const sent=[]
  const match={
    reset(){},rate:n=>sent.push(n),command:()=>assert.fail('unexpected player order'),
    debugDeath:(ids,cause)=>sent.push({ids,cause})
  }
  const session=new Session(match,{look(){}},{play:name=>sent.push(name)})
  const sim=new Sim('training')
  session.reset()
  assert.deepEqual(session.debugDeath('impact'),[])
  session.accept(sim.frame())
  const group=session.chosen
  assert.equal(group.length,3)
  session.choose([group[1]])
  sent.length=0
  const ids=[group[1].id]
  assert.deepEqual(session.debugDeath('fire'),ids)
  assert.deepEqual(sent,[1,{ids,cause:'fire'}])
  session.pause()
  assert.deepEqual(session.debugDeath('explosive'),[])
  session.use('close')
  session.choose([])
  assert.deepEqual(session.debugDeath('impact'),[])
  session.choose(session.frame.entities.filter(e=>e.team===2))
  assert.deepEqual(session.debugDeath('fire'),[])
  assert.equal(sent.filter(s=>s?.cause).length,1)
})

test('GM casualties resolve once in the first fixed step, without exposing hidden targets',()=>{
  const sim=new Sim('training')
  const group=sim.frame().entities.filter(e=>e.firebat)
  const hidden=sim.frame(1).entities.find(e=>e.team===1 && e.kind==='hq')
  const ore=sim.frame().entities.find(e=>e.kind==='ore')
  const ids=group.slice(1).map(e=>e.id)
  sim.debugDeath([...ids,...ids,hidden.id,ore.id],'fire')
  sim.debugDeath(ids,'explosive')
  assert.equal(sim.tick,0)
  assert.ok(!sim.frame().fx.length)
  sim.step()
  const frame=sim.frame()
  const deaths=frame.fx.filter(f=>f.type==='blast')
  assert.deepEqual(deaths.map(f=>[f.subject.id,f.cause]),ids.map(id=>[id,'fire']))
  assert.deepEqual(frame.entities.filter(e=>e.firebat).map(e=>e.id),[group[0].id])
  assert.ok(frame.entities.some(e=>e.id===ore.id))
  assert.ok(sim.frame(1).entities.some(e=>e.id===hidden.id))
  sim.step()
  assert.ok(!sim.frame().fx.some(f=>f.type==='blast'))
})
