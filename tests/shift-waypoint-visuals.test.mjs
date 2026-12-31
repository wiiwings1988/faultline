import {test} from 'node:test'
import assert from 'node:assert/strict'
import {collectWaypoints,orderWaypoints} from '../src/presentation/order-waypoints.ts'
import {Session} from '../src/application/session.ts'
import {D} from '../src/domain/shared.ts'

const unit=(id,team=0)=>({id,team,kind:'sc2_marine',x:id*30,y:128,hp:D.sc2_marine.hp,angle:0})
const step=(action,x,extra)=>({action,x,y:128,...extra})

test('shared formation clicks use a single tail and independent first legs',()=>{
  const actors=[unit(1),unit(2)]
  for (const e of actors) e.orderPath=[step('move',200),step('advance',300),step('patrol',400)]
  const frame={entities:actors}
  const plan=orderWaypoints(frame,actors)
  assert.equal(orderWaypoints(frame,[...actors]),plan)
  assert.deepEqual(plan.points.map(p=>p.style),['move','attack','patrol'])
  assert.equal(plan.links.length,4)
  assert.deepEqual(plan.links.filter(l=>l.sharedStart).map(l=>l.from.follow),[1,2])
  assert.equal(orderWaypoints(frame,[actors[0]]).links.length,3)
  assert.equal(orderWaypoints(frame,[]).points.length,0)
})

test('no phantom target, line through a missing order, or opponent queue',()=>{
  const actor=unit(1),enemy=unit(5,1)
  actor.orderPath=[step('move',90),step('attack',123,{target:enemy.id}),step('advance',380),step('move',420,{breakBefore:true})]
  enemy.orderPath=[step('attack',77)]
  const visible=collectWaypoints({entities:[actor,enemy]},[actor,enemy])
  assert.equal(visible.points[1].x,enemy.x)
  assert.equal(visible.points[1].follow,enemy.id)
  const hidden=collectWaypoints({entities:[actor]},[actor])
  assert.deepEqual(hidden.links.map(l=>l.to.x),[90])
  assert.deepEqual(hidden.points.map(p=>p.x),[90,380,420])
  assert.deepEqual(collectWaypoints({entities:[actor,enemy]},[enemy]),{points:[],links:[]})
})

test('a patrol in either direction does not overlay opposite arrows',()=>{
  for (const returning of [true,false]) {
    const actor=unit(1)
    actor.orderPath=[step('patrol',300,{patrolStart:{x:100,y:128},returning}),
      step('patrol',500,{returning}),step('patrol',300,{returning:!returning}),step('patrol',100,{returning:!returning})]
    const plan=collectWaypoints({entities:[actor]},[actor])
    assert.deepEqual(plan.links.map(l=>[l.from.x,l.to.x]),[[100,300],[300,500]])
    assert.equal(plan.points.length,3)
  }
})

test('Shift repeat works on the field and radar, and releasing exits only the targeting mode',()=>{
  const commands=[]
  const match={reset(){},rate(){},command(c){commands.push(c)}}
  const camera={look(){},bounds:()=>({x:0,y:0,w:1200,h:800})}
  const session=new Session(match,camera,{play(){},mute(){}})
  session.reset('sc2','training','sc2')
  const actor=unit(1),enemy=unit(2,1)
  session.accept({tick:0,entities:[actor,enemy],money:250,gas:0,pop:1,cap:15,winner:null,fx:[],kills:0,rosterMode:'sc2'})
  session.choose([actor])
  session.use('advance',true)
  session.target(enemy,false,true,enemy)
  assert.equal(session.mode,'advance')
  session.use('advance',true)
  session.target({x:400,y:200},false,true)
  session.use('patrol',true)
  session.map({x:480,y:220},false,true)
  session.map({x:600,y:250},false,true)
  assert.equal(session.mode,'patrol')
  session.releaseQueuedTarget()
  assert.equal(session.mode,'')
  assert.deepEqual(commands.map(c=>c.action),['attack','advance','patrol','patrol'])
  assert.ok(commands.every(c=>c.append))
})
