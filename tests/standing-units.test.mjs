import assert from 'node:assert/strict'
import test from 'node:test'
import {Sim} from '../src/domain/sim.ts'
import {D,HZ} from '../src/domain/shared.ts'
import {distance} from '../src/domain/path.ts'

const point = ({x,y}) => ({x,y})
const move = (sim,unit,to) => sim.command({action:'move',ids:[unit.id],...to},unit.team)

function cross(sim,walker,guards,goal) {
  const anchors = guards.map(point)
  const start = point(walker)
  let diversion = 0
  move(sim,walker,goal)
  for (let t=0;t<8*HZ;t++) {
    sim.step()
    for (const [i,guard] of guards.entries()) {
      assert.deepEqual(point(guard),anchors[i], 'stationary centre moved on tick '+sim.tick)
      assert.equal(guard.moving,false)
      const spacing = (D[walker.kind].r+D[guard.kind].r) * (walker.team===guard.team ? .93 : 1)
      assert.ok(distance(walker,guard)>=spacing-1e-6, 'walked through a standing unit')
    }
    diversion = Math.max(diversion,Math.abs(walker.y-start.y))
  }
  assert.equal(walker.order,undefined)
  assert.ok(distance(walker,goal)<14)
  return diversion
}

test('a walker goes around idle, holding and stationary Q units without displacing any of them',()=>{
  const sim = new Sim()
  const guards = [1104,1150,1196].map(y=>sim.add('firebat',0,{x:1160,y}))
  const walker = sim.add('striker',0,{x:1000,y:1150})
  sim.command({action:'hold',ids:[guards[1].id]})
  sim.command({action:'push',ids:[guards[2].id],x:1400,y:1196})
  const grid = sim.world.nav.free.slice(), revision = sim.world.nav.version
  assert.ok(cross(sim,walker,guards,{x:1320,y:1150}) > 80)
  assert.equal(guards[1].order.action,'hold')
  assert.equal(sim.world.nav.version,revision)
  assert.deepEqual(sim.world.nav.free,grid,'unit footprints polluted building navigation')
  move(sim,guards[1],{x:910,y:1150})
  sim.step()
  assert.ok(guards[1].x<1160,'a new order must release the holder')
})

test('continuous basic fire stays planted as another unit passes, regardless of update order',()=>{
  const sim = new Sim()
  // A worker won't auto-pursue the target after completing its move.
  const walker = sim.add('worker',0,{x:1000,y:1150})
  const guard = sim.add('firebat',0,{x:1160,y:1150})
  const target = sim.add('worker',1,{x:1160,y:1080})
  sim.step()
  assert.equal(guard.firebat.mode,'basic')
  assert.ok(cross(sim,walker,[guard,target],{x:1320,y:1150}) > 35)
  assert.ok(target.hp<=0)
})

test('a stationary opponent cannot be shoved aside by a move order',()=>{
  const sim = new Sim()
  const guard = sim.add('worker',1,{x:1160,y:1150})
  const walker = sim.add('worker',0,{x:1000,y:1150})
  assert.ok(cross(sim,walker,[guard],{x:1320,y:1150}) > 29)
})

test('a stop in the middle of an existing route creates a new obstacle immediately',()=>{
  const sim = new Sim()
  const walker = sim.add('striker',0,{x:1000,y:1150})
  const guard = sim.add('firebat',0,{x:1160,y:1064})
  const goal = {x:1320,y:1150}
  move(sim,walker,goal)
  move(sim,guard,{x:1160,y:1260})
  for(let i=0;i<HZ;i++)sim.step()
  assert.equal(walker.y,1150)
  assert.ok(Math.abs(guard.y-1150)<1e-6)
  sim.command({ids:[guard.id],action:'stop'})
  const here = point(guard)
  let offset = 0
  for(let i=0;i<5*HZ;i++) {
    sim.step()
    assert.deepEqual(point(guard),here)
    offset = Math.max(offset,Math.abs(walker.y-1150))
  }
  assert.ok(offset > 35)
  assert.ok(distance(walker,goal)<14)
  assert.equal(walker.order,undefined)
})

test('a destination on a stationary unit settles next to it and a point behind remains reachable',()=>{
  const sim = new Sim()
  const guard = sim.add('firebat',0,{x:1160,y:1150})
  const walker = sim.add('striker',0,{x:1000,y:1150})
  const here = point(guard)
  move(sim,walker,here)
  for(let i=0;i<5*HZ;i++)sim.step()
  assert.deepEqual(point(guard),here)
  assert.equal(walker.order,undefined)
  assert.ok(distance(walker,guard)>=.93*(D.striker.r+D.firebat.r))
  assert.ok(distance(walker,guard)<64)
  assert.ok(cross(sim,walker,[guard],{x:1212,y:1150}) > 20)
})

test('a worker changes approach when the nearest side of its mine is occupied',()=>{
  const sim = new Sim()
  const worker = sim.world.actors.find(e=>e.team===0 && e.kind==='worker')
  const guard = sim.add('firebat',0,{x:347,y:1004})
  const here = point(guard)
  let loaded = false, delivered = false
  for(let i=0;i<12*HZ;i++) {
    sim.step()
    assert.deepEqual(point(guard),here)
    if (worker.harvester.cargo) loaded = true
    else if (loaded) delivered = true
  }
  assert.ok(delivered)
  assert.equal(worker.order.action,'harvest')
})

test('a held factory exit and identical rally point remain clear from the birth tick',()=>{
  const sim = new Sim('training')
  const bay = sim.world.actors.find(e=>e.team===0 && e.kind==='bay')
  const guard = sim.world.actors.find(e=>e.kind==='firebat')
  const exit = {x:bay.x+D.bay.r+28,y:bay.y}
  move(sim,guard,exit)
  for(let i=0;i<2*HZ;i++)sim.step()
  sim.command({action:'hold',ids:[guard.id]})
  const here = point(guard)
  assert.ok(distance(here,exit)<14)
  const initial = sim.world.actors.filter(e=>e.kind==='firebat')
  sim.command({action:'rally',ids:[bay.id],...exit})
  sim.command({action:'train',ids:[bay.id],kind:'firebat'})
  for(let i=0;i<HZ*D.firebat.time;i++)sim.step()
  const recruit = sim.world.actors.find(e=>e.kind==='firebat' && !initial.includes(e))
  assert.ok(recruit)
  for(let i=0;i<5*HZ;i++) {
    assert.deepEqual(point(guard),here)
    for(const other of initial) assert.ok(distance(recruit,other)>=.93*2*D.firebat.r-1e-6)
    sim.step()
  }
  assert.equal(recruit.order,undefined)
  assert.ok(distance(recruit,exit)<64)
})

test('a dense column clears the guards and settles even when the middle slots fill first',()=>{
  const sim=new Sim()
  const group=Array.from({length:40},(_,i)=>sim.add(i%2?'firebat':'striker',0,
    {x:856+42*(i%5),y:980+42*Math.floor(i/5)}))
  const line=Array.from({length:5},(_,i)=>sim.add('firebat',0,{x:1180,y:1010+46*i}))
  sim.refresh()
  const fixed=line.map(point),goal={x:1440,y:1150}
  sim.command({action:'move',ids:group.map(e=>e.id),...goal})
  for(let i=0;i<25*HZ;i++){
    sim.step()
    for(const [j,guard] of line.entries())assert.deepEqual(point(guard),fixed[j])
  }
  for(const e of group){
    assert.equal(e.order,undefined)
    assert.ok(e.hp>0 && e.x>1224 && distance(e,goal)<240,'walker did not cross the line')
  }
})
