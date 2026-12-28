import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Sim} from '../src/domain/sim.ts'
import {D, HZ, isFactionBase, military} from '../src/domain/shared.ts'
import {stepCrossAi} from '../src/domain/crosscraft/opponent.ts'

function versus(race, rules, profile) {
  const seats = [race,'zerg'].map((race,team)=>({
    race, rules, team, side:team, slotIndex:1, kind:'ai', name:race, aiProfile:team ? 'none' : profile,
  }))
  return new Sim('sc2','ashes','sc2',race,'zerg','none',undefined,seats,'legacy',1)
}

function run(sim, seconds, done) {
  for (let i = 0; i < seconds * HZ && sim.winnerSide === null; i++) {
    sim.step()
    sim.flushEvents()
    if (sim.tick % HZ === 0 && done(sim.world.actorsForTeam(0))) return
  }
  assert.fail('AI missed milestone at tick ' + sim.tick + ': ' + sim.world.actorsForTeam(0).map(a=>a.kind).join(', '))
}

test('Warcraft AI sustains both harvests while saving for a hero and advancing its main hall', () => {
  const sim = versus('wc_undead','warcraft','full')
  let learned = false, dispatched = false
  run(sim,420,own=>{
    learned ||= own.some(a=>a.hero && sim.world.heroes.snapshot(a,0)?.actions.some(action=>action.id.startsWith('hero:cast:')))
    dispatched ||= own.some(a=>military(a) && a.order?.action==='advance')
    return learned && dispatched && own.some(a=>a.kind==='wc3_unp1' || a.kind==='wc3_unp2' || a.morphTarget==='wc3_unp1')
  })
  const own = sim.world.actorsForTeam(0)
  assert.ok(own.some(a=>a.kind==='wc3_ugho' && a.order?.action==='harvest'))
  assert.ok(own.some(a=>a.kind==='wc3_uaco' && a.order?.action==='harvest'))
})

test('StarCraft AI spends real income on tech and opens a second base on a scouted site', () => {
  const sim = versus('terran','starcraft','macro')
  run(sim,490,own=>own.filter(a=>isFactionBase(a.kind) && a.ready).length>=2)
  const own = sim.world.actorsForTeam(0)
  assert.ok(own.some(a=>a.kind==='sc2_factory' && a.ready))
  assert.ok(own.every(a=>!a.hero))
  assert.ok(sim.world.gas[0]>=0 && sim.world.money[0]>=0)
})

test('a scout does not switch targets when an unobserved enemy moves behind the fog', () => {
  function destination(offset) {
    const sim = versus('terran','starcraft','none')
    const w = sim.world
    const own = w.actorsForTeam(0).find(a=>isFactionBase(a.kind))
    const enemy = w.actorsForTeam(1).find(a=>isFactionBase(a.kind))
    enemy.x += offset
    const scouts = [0,1,2].map(i=>w.add('sc2_marine',0,{x:own.x,y:own.y-D[own.kind].r-50-i*26}))
    assert.equal(w.sees(0,enemy),false)
    w.tick = 4 * HZ
    stepCrossAi(w,sim.sc2Engine,0,'tactical')
    const order = scouts.find(a=>a.order)?.order
    assert.equal(order?.action,'advance')
    assert.equal(order.target,undefined)
    return {x:order.x,y:order.y}
  }
  assert.deepEqual(destination(-170),destination(260))
})
