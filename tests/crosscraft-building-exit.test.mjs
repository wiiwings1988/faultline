import test from 'node:test'
import assert from 'node:assert/strict'
import {World} from '../src/domain/world.ts'
import {Movement} from '../src/domain/movement.ts'
import {Sc2Engine} from '../src/domain/sc2-economy.ts'
import {D, wallRadius} from '../src/domain/shared.ts'
import {distance} from '../src/domain/path.ts'

const plot = {x: 500, y: 255}

function arena(race, rules = 'warcraft') {
  const seats = [race, 'zerg'].map((race, team) => ({
    team, side: team, race, rules, kind: 'human', name: race, aiProfile: 'none', slotIndex: 1,
  }))
  const w = new World('training', 'sc2', 'sc2', race, 'zerg', '04A', seats)
  const engine = new Sc2Engine(w, new Movement(w))
  w.money[0] = w.gas[0] = 5000
  w.cheats.freeTech = w.cheats.ignoreSupply = w.cheats.mapRevealed = true
  function step(actor) {
    w.tick++
    engine.stepActor(actor, () => {}, () => {})
  }
  return {w, engine, step}
}

// Solid ring, clear ground beyond it. A wider spawn search would let a
// production queue tunnel through the ring instead of waiting for a door.
function closeExits(w, site) {
  const r = wallRadius(site.kind) + 38
  const ring = Array.from({length: 24}, (_, i) => ({
    x: site.x + r * Math.cos(i * Math.PI / 12),
    y: site.y + r * Math.sin(i * Math.PI / 12),
    r: 26,
  }))
  w.nav.reset([...w.nav.obstacles, ...ring])
}

function outside(w, site, unit) {
  assert.ok(distance(site, unit) >= wallRadius(site.kind) + D[unit.kind].r)
  assert.ok(w.nav.clear(unit, unit, [], D[unit.kind].r))
}

for (const rules of ['warcraft', 'starcraft']) {
  for (const [race, producer, kind] of [
    ['wc_human', 'wc3_hbar', 'wc3_hfoo'],
    ['wc_orc', 'wc3_obar', 'wc3_ogru'],
    ['wc_undead', 'wc3_usep', 'wc3_ugho'],
    ['wc_nightelf', 'wc3_eaom', 'wc3_earc'],
  ]) {
    test(rules + ' ' + race + ' retains paid jobs at a blocked exit, including GM completion', () => {
      const {w, engine, step} = arena(race, rules)
      const site = w.add(producer, 0, plot)
      w.refresh()
      engine.issue({action: 'rally', ids: [site.id], x: 180, y: site.y}, 0)
      for (let i = 0; i < 2; i++) assert.ok(engine.enqueueTrain([site], kind, 0))
      const balance = [w.money[0], w.gas[0], w.population(0).pop]
      const trained = () => w.actors.filter(a => a.kind === kind)
      closeExits(w, site)
      site.factory.progress = .999999
      step(site)
      assert.equal(engine.finishActiveWork(0), 0)
      assert.equal(trained().length, 0)
      assert.deepEqual(site.factory.jobs, [kind, kind])
      assert.equal(site.factory.progress, 1)
      w.refresh()
      step(site)
      const [first] = trained()
      outside(w, site, first)
      assert.ok(first.x < site.x && Math.abs(first.y - site.y) < 1)
      assert.ok(first.order.x < site.x)
      assert.equal(engine.finishActiveWork(0), 1)
      const [, second] = trained()
      outside(w, site, second)
      assert.ok(distance(first, second) >= D[kind].r * 2)
      assert.equal(site.factory.jobs.length, 0)
      assert.deepEqual([w.money[0], w.gas[0], w.population(0).pop], balance)
    })
  }
}

test('blocked free hero remains cancellable without creating a refund', () => {
  const {w, engine} = arena('wc_human')
  const altar = w.add('wc3_halt', 0, plot)
  w.refresh()
  w.money[0] = w.gas[0] = 0
  assert.ok(engine.enqueueTrain([altar], 'wc3_Hamg', 0))
  closeExits(w, altar)
  assert.equal(engine.finishActiveWork(0), 0)
  assert.equal(altar.freeRecruit, 'wc3_Hamg')
  engine.cancelActor(altar)
  assert.equal(w.money[0] + w.gas[0], 0)
  assert.equal(w.population(0).pop, 0)
  assert.equal(altar.freeRecruit, undefined)
  assert.ok(!w.heroes.hasHero(0))
})

test('ground walls do not hold up a flying unit', () => {
  const {w, engine} = arena('wc_human')
  const aviary = w.add('wc3_hgra', 0, plot)
  w.refresh()
  closeExits(w, aviary)
  assert.ok(engine.enqueueTrain([aviary], 'wc3_hgry', 0))
  assert.equal(engine.finishActiveWork(0), 1)
  assert.ok(w.actors.find(a => a.kind === 'wc3_hgry')?.flying)
})

test('construction clears the floor, releases its peon on GM completion and retries blocked unloading', () => {
  const {w, engine, step} = arena('wc_orc')
  const peon = w.add('wc3_opeo', 0, {x: plot.x + wallRadius('wc3_otrb') + 22, y: plot.y})
  const other = w.add('wc3_ogru', 0, plot)
  const site = engine.reserveBuild([peon], 'wc3_otrb', plot, 0)
  step(peon)
  assert.equal(peon.garrisonId, site.id)
  outside(w, site, other)
  assert.equal(engine.finishActiveWork(0), 1)
  assert.equal(peon.garrisonId, undefined)
  outside(w, site, peon)
  assert.ok(distance(peon, other) >= D[peon.kind].r + D[other.kind].r)
  engine.issue({action: 'load', ids: [peon.id], target: site.id}, 0)
  step(peon)
  assert.deepEqual(site.cargoIds, [peon.id])
  closeExits(w, site)
  engine.issue({action: 'ability', ids: [site.id], ability: 'burrow_exit'}, 0)
  assert.equal(peon.garrisonId, site.id)
  assert.deepEqual(site.cargoIds, [peon.id])
  w.refresh()
  step(site)
  assert.equal(peon.garrisonId, undefined)
  assert.equal(site.cargoIds.length, 0)
  outside(w, site, peon)
})

test('expanding the keep clears units only at completion and updates the wall immediately', () => {
  const {w, engine, step} = arena('wc_human')
  const site = w.add('wc3_hkee', 0, plot)
  w.add('wc3_halt', 0, {x: 830, y: 255})
  const at = {x: site.x + wallRadius(site.kind) + D.wc3_hpea.r + 1, y: site.y}
  const worker = w.add('wc3_hpea', 0, at)
  w.refresh()
  engine.issue({action: 'ability', ids: [site.id], ability: 'evolve:wc3_hcas'}, 0)
  assert.equal(site.morphTarget, 'wc3_hcas')
  assert.equal(worker.x, at.x)
  assert.ok(w.nav.clear(at, at, [], D[worker.kind].r))
  site.morphTicks = 1
  step(site)
  assert.equal(site.kind, 'wc3_hcas')
  assert.ok(!w.nav.clear(at, at, [], D[worker.kind].r))
  outside(w, site, worker)
})
