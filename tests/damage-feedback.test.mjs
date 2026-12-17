import assert from 'node:assert/strict'
import test from 'node:test'
import {Sim} from '../src/domain/sim.ts'
import {World} from '../src/domain/world.ts'
import {Observer} from '../src/domain/observer.ts'
import {D} from '../src/domain/shared.ts'

// Use the existing training-field contact lane and normal combat resolution.
function contact(kind) {
  const sim=new Sim()
  const unit=sim.add(kind,0,{x:1260,y:1190})
  const target=sim.add('worker',1,{x:1330,y:1190})
  sim.refresh()
  return {sim,unit,target}
}
function step(sim,target) {
  sim.step()
  return sim.frame().fx.filter(f=>f.subject?.id===target.id)
}

test('a normal hit and loss preserve separate victim snapshots and the shot stays unchanged',()=>{
  const {sim,unit,target}=contact('ranger')
  target.hp=D.ranger.damage
  const {id,kind,angle}=target
  sim.step()
  const {fx}=sim.frame()
  const shot=fx.find(f=>f.type==='shot' && f.x===unit.x && f.y===unit.y)
  assert.ok(shot)
  assert.ok(!('subject' in shot) && !('cause' in shot))
  const events=fx.filter(f=>f.subject?.id===id)
  assert.deepEqual(events.map(f=>[f.type,f.cause]),[['hit','impact'],['blast','impact']])
  events[0].subject.angle=99
  assert.equal(target.angle,angle)
  assert.deepEqual(events[1].subject,{id,kind,angle})
  assert.equal(sim.frame().fx.length,0)
})

for(const mode of ['basic','push']) test(mode+' keeps a fire death between sampled hits',()=>{
  const {sim,unit,target}=contact('firebat')
  if(mode==='push') sim.command({action:'push',ids:[unit.id],x:target.x,y:target.y})
  for(let tick=1;tick<4;tick++) assert.deepEqual(step(sim,target),[])
  const hits=step(sim,target)
  assert.equal(unit.firebat.mode,mode)
  assert.deepEqual(hits.map(f=>[f.type,f.cause]),[['hit','fire']])
  target.hp=.1
  const losses=step(sim,target)
  assert.deepEqual(losses.map(f=>[f.type,f.cause]),[['blast','fire']])
  assert.equal(sim.frame().entities.some(e=>e.id===target.id),false)
})

test('only the first lethal crossing determines the cause within a simultaneous damage batch',()=>{
  const sim=new Sim()
  const target=sim.add('firebat',0,{x:1260,y:1190})
  target.accumulateDamage(target.hp-1,'impact')
  target.accumulateDamage(1,'fire')
  target.accumulateDamage(15,'impact')
  const losses=step(sim,target)
  assert.deepEqual(losses.map(f=>[f.type,f.cause]),[['blast','fire']])
  assert.equal(losses[0].subject.kind,'firebat')
})

test('feedback metadata follows the existing visibility boundary',()=>{
  const world=new World()
  const enemy=world.add('striker',1,{x:100,y:150})
  world.emit('hit',enemy,undefined,'fire')
  world.emit('blast',enemy)
  const frame=new Observer().frame(world,0)
  assert.deepEqual(frame.entities,[])
  assert.deepEqual(frame.fx,[])
})
