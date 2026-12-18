import assert from 'node:assert/strict'
import test from 'node:test'
import {Session} from '../src/application/session.ts'
import {Sim} from '../src/domain/sim.ts'
import {D} from '../src/domain/shared.ts'

const center={x:625,y:1070}
const marines=frame=>frame.entities.filter(e=>e.kind==='marine')

test('GM riflemen deploy on a fixed step to visible clear ground only, without using the economy',()=>{
  const sim=new Sim('training')
  const opening=sim.frame()
  assert.deepEqual(marines(opening),[])
  const bay=opening.entities.find(e=>e.kind==='bay' && e.team===0)
  sim.command({ids:[bay.id],action:'train',kind:'marine'})
  assert.deepEqual(sim.frame().entities.find(e=>e.id===bay.id).queue,[])
  sim.debugMarine(0,{x:2050,y:534})
  sim.debugMarine(2,center)
  sim.debugMarine(1,{x:NaN,y:0})
  sim.step()
  const denied=sim.frame()
  assert.deepEqual(marines(denied),[])
  assert.match(denied.note,/视野/)
  sim.debugMarine(0,center)
  sim.debugMarine(0,center)
  assert.deepEqual(marines(sim.frame()),[])
  sim.step()
  const posted=sim.frame()
  assert.equal(posted.money,opening.money)
  assert.equal(posted.pop,opening.pop)
  assert.equal(marines(posted).length,2)
  for(const e of marines(posted)) {
    assert.equal(e.moving,false)
    assert.equal(e.firing,false)
    for(const other of posted.entities) if(other.id!==e.id) {
      assert.ok(Math.hypot(e.x-other.x,e.y-other.y)>=D.marine.r+D[other.kind].r)
    }
  }
})

test('GM selects the friendly rifleman, pauses deployment and uses real combat for the opposing shot',()=>{
  const sim=new Sim('training')
  const calls=[]
  const match={
    reset(){},rate(){},command(){assert.fail('GM sent a player order')},
    debugMarine(team,at){calls.push(team);sim.debugMarine(team,at)}
  }
  const camera={look(){},bounds:()=>({x:125,y:770,w:1000,h:600})}
  const session=new Session(match,camera,{play(){}})
  session.reset()
  session.debugMarine(0)
  session.accept(sim.frame())
  session.debugMarine(0)
  sim.step()
  session.accept(sim.frame())
  const [ally]=session.chosen
  assert.equal(ally.kind,'marine')
  assert.equal(ally.team,0)
  session.pause()
  session.debugMarine(1)
  assert.deepEqual(calls,[0])
  session.use('close')
  session.debugMarine(1)
  sim.step()
  const fight=sim.frame()
  session.accept(fight)
  assert.deepEqual(calls,[0,1])
  assert.equal(session.chosen[0].id,ally.id)
  const pair=marines(fight)
  assert.equal(pair.length,2)
  for(const e of pair) {
    assert.equal(e.hp,D.marine.hp-D.marine.damage)
    assert.ok(e.firing)
    const shot=fight.fx.find(f=>f.type==='shot' && f.shooterId===e.id)
    const target=pair.find(other=>other.team!==e.team)
    assert.deepEqual([shot.tx,shot.ty],[target.x,target.y])
  }
  sim.debugDeath([ally.id],'fire')
  sim.step()
  const end=sim.frame()
  assert.equal(end.fx.find(f=>f.type==='blast' && f.subject.id===ally.id).cause,'fire')
})
