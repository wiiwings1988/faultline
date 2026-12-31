import test from 'node:test'
import assert from 'node:assert/strict'
import {Actor} from '../src/domain/actor.ts'
import {Sim} from '../src/domain/sim.ts'
import {OrderPathProjection} from '../src/domain/order-path.ts'

const point=x=>({x,y:320})
const patrol=(a,x)=>a.enqueuePatrol(point(x),point(x))
const path=a=>new OrderPathProjection(new Map()).read(a.orders)
const arrive=a=>{
  a.x=a.order.x
  a.y=a.order.y
  a.reachPatrolPoint()
}

test('patrol turns through all clicks in reverse, then restores the outgoing direction',()=>{
  const a=new Actor(1,'sc2_marine',0,point(100))
  patrol(a,300)
  patrol(a,500)
  patrol(a,700)
  assert.deepEqual(path(a).map(p=>[p.x,!!p.returning]),
    [[300,false],[500,false],[700,false],[500,true],[300,true],[100,true]])
  for (const x of [300,500,700,500,300,100,300,500,700]) {
    assert.equal(a.order.x,x)
    assert.equal(path(a)[0].x,x)
    assert.equal(a.orders.length,3)
    arrive(a)
  }
  patrol(a,900)
  assert.deepEqual(path(a).map(p=>p.x),[500,300,100,300,500,700,900])
  for (const x of [500,300,100,300,500,700,900,700]) {
    assert.equal(a.order.x,x)
    arrive(a)
  }
})

test('an explicit closing point cycles forward and a following command stops the loop',()=>{
  const a=new Actor(1,'wc3_hfoo',0,point(100))
  for (const x of [300,500,100]) patrol(a,x)
  for (const x of [300,500,100,300]) {
    assert.equal(a.order.x,x)
    assert.equal(path(a).length,3)
    assert.ok(path(a).every(p=>!p.returning))
    arrive(a)
  }
  a.enqueue({action:'move',...point(900)})
  assert.deepEqual(path(a).map(p=>p.x),[500,100,900])
  arrive(a)
  arrive(a)
  assert.equal(a.order.action,'move')
  assert.equal(a.orders.length,1)
})

test('queued patrol uses the actual start after a move and never connects across an ability or build order',()=>{
  const a=new Actor(1,'wc3_earc',0,point(100))
  a.enqueue({action:'move',...point(292),commandPoint:point(300)})
  patrol(a,600)
  assert.deepEqual(path(a).map(p=>p.x),[300,600,300])
  a.x=285
  a.finish()
  assert.equal(a.order.originX,285)
  assert.equal(path(a)[1].x,285)
  a.enqueue({action:'ability',ability:'hero:cast:Ashm'})
  a.enqueue({action:'advance',...point(900)})
  a.enqueue({action:'build',target:30})
  a.enqueue({action:'move',...point(1100)})
  assert.deepEqual(path(a).map(p=>[p.x,!!p.breakBefore]),[[600,false],[900,true],[1100,true]])
  arrive(a)
  assert.equal(a.order.action,'ability')
})

test('patrol consumes one slot per click and keeps script-issued two-point behaviour',()=>{
  const a=new Actor(1,'wc3_ogru',0,point(90))
  for (let i=1;i<=34;i++) patrol(a,90+30*i)
  assert.equal(a.orders.length,32)
  assert.equal(a.busy,true)
  for (let i=0;i<65;i++) arrive(a)
  assert.equal(a.orders.length,32)
  a.finish(true)
  a.enqueue({action:'patrol',...point(400),originX:200,originY:320})
  a.enqueue({action:'move',...point(800)})
  arrive(a)
  assert.equal(a.order.x,200)
  arrive(a)
  assert.equal(a.order.x,400)
})

function setup(kinds) {
  const actors=[]
  const seats=['terran','wc_undead'].map((race,team)=>({
    race,team,side:team,slotIndex:1,name:race,rules:'warcraft',kind:'human',aiProfile:'none',
  }))
  const driver={init(w) {
    for (let i=0;i<kinds.length;i++)actors.push(w.add(kinds[i],0,{x:480+i*36,y:440}))
    actors.push(w.add('wc3_ugho',1,{x:570,y:500}))
  },step(){},snapshot(){return {}}}
  const sim=new Sim('sc2','training','sc2','terran','wc_undead','none',driver,seats,'legacy',42,true)
  return {actors,sim}
}

test('seven factions share issued clicks, hide formation and navigation detail, and stop cleanly',()=>{
  const {actors,sim}=setup(['sc2_marine','sc2_zealot','sc2_zergling','wc3_hfoo','wc3_ogru','wc3_earc','wc3_ugho'])
  const group=actors.slice(0,-1),ids=group.map(a=>a.id)
  sim.command({ids,action:'move',...point(900)})
  sim.command({ids,action:'advance',append:true,...point(1120)})
  sim.command({ids,action:'patrol',append:true,...point(1300)})
  assert.ok(new Set(group.map(a=>a.order.x+','+a.order.y)).size>1)
  group[0].route.path.push(point(800))
  const expected=[
    {action:'move',...point(900)},{action:'advance',...point(1120)},
    {action:'patrol',...point(1300)},{action:'patrol',...point(1120),returning:true},
  ]
  for (const e of sim.frame(0).entities.filter(e=>e.team===0)) assert.deepEqual(e.orderPath,expected)
  sim.command({ids,action:'stop'})
  for (const e of sim.frame(0).entities) assert.equal(e.orderPath,undefined)
})

test('target points follow visible entities only, with viewer isolation and detached snapshots',()=>{
  const {sim,actors:[a,b]}=setup(['sc2_marine'])
  const ids=[a.id]
  sim.command({ids,action:'attack',target:b.id})
  const shown=()=>sim.frame(0).entities.find(e=>e.id===a.id)
  const before=shown()
  assert.deepEqual(before.orderPath,[{action:'attack',target:b.id,x:b.x,y:b.y}])
  b.x+=19
  assert.equal(shown().orderPath[0].x,b.x)
  assert.notEqual(before.orderPath[0].x,b.x)
  sim.command({ids,action:'move',append:true,...point(850)})
  assert.equal(sim.frame(1).entities.find(e=>e.id===a.id)?.orderPath,undefined)
  b.hidden=true
  const hidden=shown()
  assert.equal(hidden.target,undefined)
  assert.deepEqual(hidden.orderPath,[{action:'move',...point(850),breakBefore:true}])
  b.hidden=false
  b.garrisonId=99
  assert.deepEqual(shown().orderPath,hidden.orderPath)
})
