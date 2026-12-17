// Node only. Test the same commands and detached frames consumed by the worker.
// add/refresh are used solely to lay out reproducible contacts, as in sim.test.mjs.
import assert from 'node:assert/strict'
import test from 'node:test'
import { Sim } from '../src/domain/sim.ts'
import { D, HZ, homes, siteAllowed } from '../src/domain/shared.ts'
import { FIREBAT as F } from '../src/units/firebat.ts'

const actors = (frame, kind, team=0) => frame.entities.filter(e => e.kind === kind && e.team === team)
const squad = frame => actors(frame,'firebat')
const ids = units => units.map(e => e.id)
const near = (a,b) => assert.ok(Math.abs(a-b) < 1e-7, a + ' differs from ' + b)
function run(sim,ticks) {
  for (let i=0; i<ticks; i++) sim.step()
  return sim.frame()
}

test('only the training opening grants three extra firebats, snapshots are detached', () => {
  const old = new Sim().frame(), sim = new Sim('training'), start = sim.frame()
  assert.deepEqual(start.entities.filter(e => !e.firebat), old.entities)
  assert.equal(start.money, old.money)
  assert.equal(start.cap, old.cap)
  assert.equal(start.pop, old.pop + 3*D.firebat.pop)
  assert.equal(squad(start).length, 3)
  const unit = squad(start)[0]
  unit.x = 0
  unit.firebat.heat = 1
  actors(start,'bay')[0].queue.push('ranger')
  const fresh = sim.frame()
  assert.equal(squad(fresh)[0].firebat.heat,0)
  assert.equal(squad(fresh)[0].x,900)
  assert.deepEqual(actors(fresh,'bay')[0].queue,[])
  assert.equal(sim.frame(1).entities.some(e => e.team === 0),false)
})

test('training, cancellation, supply reservations, rally and the first active skill share one lifecycle', () => {
  const sim = new Sim('classic'), start = sim.frame()
  const bay = actors(start,'bay')[0], hq = actors(start,'hq')[0]
  const train = {action:'train',kind:'firebat',ids:[bay.id]}
  sim.command({...train,ids:[hq.id]})
  assert.equal(sim.frame().money,start.money)
  sim.command(train)
  const pending = sim.frame()
  assert.equal(pending.money,start.money-D.firebat.cost)
  assert.equal(pending.pop,start.pop+D.firebat.pop)
  sim.command({action:'cancel',ids:[bay.id]})
  assert.equal(sim.frame().money,start.money)
  assert.equal(sim.frame().pop,start.pop)
  sim.command({action:'rally',ids:[bay.id],x:1010,y:1100})
  sim.command(train)
  assert.equal(squad(run(sim,HZ*D.firebat.time-1)).length,0)
  const ready = run(sim,1)
  assert.equal(ready.pop,pending.pop)
  const unit = squad(ready)[0]
  assert.equal(unit.order,'advance')
  assert.equal(unit.firebat.mode,'idle')
  const moved = squad(run(sim,HZ*5))[0]
  assert.ok(Math.hypot(moved.x-1010,moved.y-1100) < 20)
  sim.command({action:'push',ids:[unit.id],x:1200,y:moved.y})
  assert.equal(squad(run(sim,1))[0].firebat.mode,'push')
})

test('ownership, scouting, and mixed selections cannot change the common aim', () => {
  const sim = new Sim('training'), start = sim.frame()
  const bats = squad(start), owner = ids(bats)
  const foe = actors(sim.frame(1),'hq',1)[0]
  const push = {action:'push',ids:owner,x:1200,y:1140}
  sim.command(push,1)
  sim.command({...push,x:NaN})
  sim.command({...push,x:900})
  sim.command({ids:owner,action:'attack',target:foe.id})
  assert.ok(squad(sim.frame()).every(e => e.order === 'idle' && e.firebat.mode === 'idle'))
  sim.command({...push,ids:[...owner,owner[0],actors(start,'worker')[0].id,foe.id]})
  sim.command({...push,y:1200})
  sim.command({action:'move',ids:owner,x:900,y:1300})
  const moved = squad(run(sim,HZ))
  for (const [i,e] of moved.entries()) {
    near(e.angle,0)
    near(e.firebat.yaw,0)
    near(e.y-bats[i].y,D.firebat.speed*F.pushSpeed)
    near(e.firebat.heat,1/F.heatSeconds)
  }
  sim.command({action:'stop',ids:owner})
  const stopped = squad(run(sim,HZ))
  for (const [i,e] of stopped.entries()) {
    near(e.y,moved[i].y)
    assert.equal(e.firebat.mode,'push')
  }
  sim.command({action:'cease',ids:[owner[0]]})
  const released = squad(run(sim,1))
  assert.deepEqual(released.map(e => e.firebat.mode),['idle','push','push'])
  assert.ok(released[0].firebat.heat < stopped[0].firebat.heat)
})

test('the last hot tick cannot bypass vent, a cooling unit may move and cannot recast', () => {
  const sim = new Sim('training'), start = squad(sim.frame())[0]
  const caster = [start.id], push = {ids:caster, action:'push', x:1080, y:1080}
  sim.command(push)
  const hot = squad(run(sim,HZ*F.heatSeconds))[0]
  assert.equal(hot.firebat.heat,1)
  sim.command({ids:caster,action:'cease'})
  sim.command(push)
  sim.command({ids:caster,action:'move',x:1100,y:1080})
  const cooling = squad(run(sim,HZ))[0]
  assert.equal(cooling.firebat.mode,'vent')
  near(cooling.x-hot.x,D.firebat.speed)
  sim.command(push)
  const cold = squad(run(sim,HZ*(F.ventSeconds-1)))[0]
  assert.equal(cold.firebat.mode,'idle')
  assert.equal(cold.firebat.heat,0)
})

test('a direct move cuts fire on the first step, staying quiet until stopped', () => {
  const sim = new Sim()
  const unit = sim.add('firebat',0,{x:1260,y:1190})
  const enemy = sim.add('worker',1,{x:1330,y:1190})
  sim.refresh()
  for (let i=1; i<=2*HZ+1; i++) {
    const active = squad(run(sim,1))[0]
    assert.equal(active.firebat.mode,'basic')
    assert.equal(active.firing,true)
    assert.equal(active.moving,false)
    assert.equal(active.firebat.heat,0)
    near(enemy.hp,D.worker.hp-i*F.basicDps/HZ)
  }
  const hp = enemy.hp
  sim.command({ids:[unit.id],action:'move',x:1260,y:1380})
  for (let i=1; i<=HZ/2; i++) {
    const moving = squad(run(sim,1))[0]
    near(moving.y,1190+i*D.firebat.speed/HZ)
    assert.ok(Math.hypot(enemy.x-moving.x,enemy.y-moving.y)<F.basicReach+D.worker.r)
    assert.equal(moving.moving,true)
    assert.equal(moving.firebat.mode,'idle')
    assert.equal(moving.firing,false)
    assert.equal(moving.firebat.heat,0)
    assert.equal(enemy.hp,hp)
  }
  sim.command({ids:[unit.id],action:'stop'})
  const resumed = squad(run(sim,1))[0]
  assert.equal(resumed.moving,false)
  assert.equal(resumed.firebat.mode,'basic')
  near(resumed.angle,Math.atan2(enemy.y-unit.y,enemy.x-unit.x))
  near(enemy.hp,hp-F.basicDps/HZ)
})

test('stationary fire tracks a moving target and stops at its edge without chasing', () => {
  const sim = new Sim()
  const enemy = sim.add('worker',1,{x:1330,y:1190})
  const unit = sim.add('firebat',0,{x:1260,y:1190})
  sim.refresh()
  sim.command({ids:[enemy.id],action:'move',x:1330,y:1390},1)
  // The worker is still in the longer stream at one second. Follow it
  // through the first out-of-range tick and keep checking for tail damage.
  for (let i=0; i<2*HZ; i++) {
    const hp = enemy.hp
    const e = squad(run(sim,1))[0]
    const inRange = Math.hypot(enemy.x-unit.x,enemy.y-unit.y)<=F.basicReach+D.worker.r
    assert.equal(e.firing,inRange)
    if(i===HZ-1)assert.equal(e.firebat.mode,'basic')
    if (inRange) near(e.angle,Math.atan2(enemy.y-unit.y,enemy.x-unit.x))
    near(enemy.hp,hp-(inRange?F.basicDps/HZ:0))
    assert.equal(e.x,1260)
    assert.equal(e.y,1190)
  }
  assert.ok(enemy.hp < D.worker.hp)
  assert.equal(unit.firebat.mode,'idle')
})

test('basic fire has no lingering hit after the ordered target dies', () => {
  const sim = new Sim()
  const unit = sim.add('firebat',0,{x:1260,y:1190})
  const enemy = sim.add('worker',1,{x:1330,y:1190})
  enemy.hp = F.basicDps/HZ
  sim.refresh()
  sim.command({ids:[unit.id],action:'attack',target:enemy.id})
  assert.equal(run(sim,1).kills,1)
  const settled = squad(run(sim,1))[0]
  assert.equal(settled.firing,false)
  assert.equal(settled.firebat.mode,'idle')
  assert.equal(settled.target,undefined)
})

test('push takes over a live basic stream and keeps its own aim while moving', () => {
  const sim = new Sim()
  const unit = sim.add('firebat',0,{x:1260,y:1190})
  const enemy = sim.add('worker',1,{x:1330,y:1190})
  sim.refresh()
  const caster = [unit.id]
  const active = squad(run(sim,1))[0]
  assert.equal(active.firebat.mode,'basic')
  near(active.angle,0)
  const hp = enemy.hp
  sim.command({ids:caster,action:'push',x:1260,y:1380})
  sim.command({ids:caster,action:'move',x:1100,y:1190})
  const push = squad(run(sim,1))[0]
  assert.equal(push.firebat.mode,'push')
  assert.equal(push.moving,true)
  near(push.angle,Math.PI/2)
  near(push.x,1260-D.firebat.speed*F.pushSpeed/HZ)
  near(push.firebat.heat,1/(HZ*F.heatSeconds))
  assert.equal(enemy.hp,hp)
  sim.command({ids:caster,action:'cease'})
  const moving = squad(run(sim,1))[0]
  assert.equal(moving.firing,false)
  near(moving.x,push.x-D.firebat.speed/HZ)
  assert.equal(enemy.hp,hp)
  sim.command({ids:caster,action:'stop'})
  const back = squad(run(sim,1))[0]
  assert.equal(back.firebat.mode,'basic')
  near(back.angle,0)
  near(enemy.hp,hp-F.basicDps/HZ)
})

test('a push hits each enemy once per tick, never allies or targets behind the caster', () => {
  const sim = new Sim()
  const unit = sim.add('firebat',0,{x:1260,y:1190})
  const victims = [1330,1380].map(x => sim.add('worker',1,{x,y:1190}))
  const ally = sim.add('worker',0,{x:1298,y:1190})
  const behind = sim.add('worker',1,{x:1210,y:1190})
  sim.refresh()
  sim.command({ids:[unit.id],action:'push',x:1450,y:1190})
  run(sim,HZ)
  const damage = F.dps + (F.maxDps-F.dps)/(2*F.heatSeconds)
  for (const e of victims) near(e.hp,D.worker.hp-damage)
  assert.equal(ally.hp,D.worker.hp)
  assert.equal(behind.hp,D.worker.hp)
  assert.equal(run(sim,HZ).kills,2)
  assert.equal(run(sim,HZ).kills,2)
})

test('two mortally hit firebats both act, then are removed from supply and targeting', () => {
  const sim = new Sim()
  const a = sim.add('firebat',0,{x:1260,y:1190})
  const b = sim.add('firebat',1,{x:1350,y:1190})
  a.hp = b.hp = 1
  sim.refresh()
  sim.command({action:'push',ids:[a.id],x:b.x,y:b.y})
  sim.command({action:'push',ids:[b.id],x:a.x,y:a.y},1)
  const f = run(sim,1)
  assert.equal(f.kills,1)
  assert.equal(sim.frame(1).kills,1)
  assert.equal(f.pop,11)
  assert.equal(f.entities.some(e => e.firebat),false)
})

test('placement preview and authoritative selection agree on obstructions and scouting', () => {
  for (const [p,ok] of [[homes[0],false],[homes[1],false],[{x:540,y:1310},true]]) {
    const sim = new Sim('training'), start = sim.frame()
    const worker = actors(start,'worker')[0]
    assert.equal(siteAllowed('relay',p,start.entities),ok)
    sim.command({ids:[worker.id], action:'build',kind:'relay',...p})
    const f = sim.frame()
    assert.equal(actors(f,'relay').length,Number(ok))
    assert.equal(f.money,start.money-(ok ? D.relay.cost : 0))
    if (ok) assert.equal(siteAllowed('relay',p,f.entities),false)
  }
})
