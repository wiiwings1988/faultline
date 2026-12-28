import assert from 'node:assert/strict'
import test from 'node:test'
import { Sim } from '../src/domain/sim.ts'
import { D, HZ, MEDIC, canMedicHeal } from '../src/domain/shared.ts'
import { actorAttributes, effectiveTargetArmor } from '../src/domain/sc2-data/effects.ts'
import { sc2TrainList } from '../src/units/sc2-terran.ts'

const view = (frame, actor) => frame.entities.find(e => e.id === actor.id)
const owned = (frame, kind) => frame.entities.filter(e => e.team === 0 && e.kind === kind)
const near = (value, expected) => assert.ok(Math.abs(value - expected) < 1e-7, value + ' != ' + expected)
function run(sim, ticks = 1) {
  for (let i = 0; i < ticks; i++) sim.step()
  return sim.frame()
}

test('custom barracks train, refund and rally a medic through the standard queue', () => {
  assert.equal(sc2TrainList('sc2_barracks', 'custom').find(u => u.kind === 'medic').key, 'Y')
  assert.ok(!sc2TrainList('sc2_barracks', 'sc2').some(u => u.kind === 'medic'))
  for (const [scenario, roster] of [['classic', 'custom'], ['sc2', 'sc2'], ['sc2', 'custom']]) {
    const sim = new Sim(scenario, 'training', roster)
    if (scenario === 'sc2') sim.add('sc2_barracks', 0, {x: 820, y: 1120})
    const start = sim.frame()
    const [barracks] = owned(start, scenario === 'classic' ? 'bay' : 'sc2_barracks')
    const ids = [barracks.id]
    const train = {action:'train', kind:'medic', ids}
    sim.command(train)
    const paid = sim.frame()
    if (scenario !== 'sc2' || roster !== 'custom') {
      assert.deepEqual(view(paid, barracks).queue, [])
      assert.equal(paid.money, start.money)
      assert.equal(paid.gas, start.gas)
      continue
    }
    assert.deepEqual(view(paid, barracks).queue, ['medic'])
    assert.deepEqual([paid.money, paid.gas, paid.pop], [start.money - 50, start.gas - 25, start.pop + 1])
    sim.command({action:'cancel', ids})
    const refund = sim.frame()
    assert.deepEqual([refund.money, refund.gas, refund.pop], [start.money, start.gas, start.pop])
    sim.world.gas[0] = 24
    sim.command(train)
    assert.deepEqual(view(sim.frame(), barracks).queue, [])
    sim.world.gas[0] = 25
    sim.command({action:'rally', ids, x:1100, y:1200})
    sim.command(train)
    assert.equal(owned(run(sim, 19 * HZ - 1), 'medic').length, 0)
    const [medic] = owned(run(sim), 'medic')
    assert.deepEqual([medic.hp, medic.armor, medic.energy, medic.maxEnergy, medic.order], [60, 1, 50, 200, 'advance'])
    assert.equal(view(run(sim), medic).moving, true)
  }
})

test('one automatic beam heals a wounded ground ally over 20 steps and spends only restored HP', () => {
  const sim = new Sim('sc2')
  const medic = sim.add('medic', 0, {x:1260, y:1190})
  const patient = sim.add('sc2_marine', 0, {x:1310, y:1190})
  patient.hp = 10
  const frame = run(sim, HZ)
  near(patient.hp, 10 + MEDIC.healingPerSecond)
  near(medic.energy, 50 + MEDIC.energyRegen - MEDIC.healingPerSecond / MEDIC.hpPerEnergy)
  assert.equal(view(frame, medic).healingTarget, patient.id)
  assert.ok(!view(frame, medic).firing)
  assert.ok(frame.fx.some(f => f.style === 'heal' && f.shooterId === medic.id && f.healTargetId === patient.id))
  patient.hp = patient.maxHp - 0.12
  const energy = medic.energy
  run(sim)
  near(patient.hp, patient.maxHp)
  near(medic.energy, energy + MEDIC.energyRegen / HZ - 0.04)
  assert.equal(view(run(sim), medic).healingTarget, undefined)
})

test('manual priority follows, then returns to triage without replacing other squad orders', () => {
  const sim = new Sim('training')
  const medic = sim.add('medic', 0, {x:1260, y:1190})
  const nearAlly = sim.add('marine', 0, {x:1310, y:1190})
  const distant = sim.add('firebat', 0, {x:1260, y:1310})
  nearAlly.hp = 10
  distant.hp -= 1
  sim.command({action:'hold', ids:[nearAlly.id]})
  sim.command({action:'heal', ids:[medic.id, nearAlly.id], target:distant.id})
  const start = run(sim)
  assert.equal(view(start, nearAlly).order, 'hold')
  assert.equal(view(start, medic).medicTarget, distant.id)
  assert.equal(view(start, medic).moving, true)
  assert.equal(view(start, medic).healingTarget, undefined)
  const next = run(sim, HZ)
  assert.equal(distant.hp, distant.maxHp)
  assert.equal(view(next, medic).medicTarget, undefined)
  assert.equal(view(next, medic).healingTarget, nearAlly.id)
  assert.ok(nearAlly.hp > 10)
})

test('move and stop interrupt priority, hold and advance can heal, and depleted energy pauses the beam', () => {
  const sim = new Sim('sc2')
  const medic = sim.add('medic', 0, {x:1260, y:1190})
  const ally = sim.add('firebat', 0, {x:1310, y:1190})
  ally.hp = 100
  const ids = [medic.id]
  sim.command({action:'heal', ids, target:ally.id})
  assert.equal(view(run(sim), medic).healingTarget, ally.id)
  sim.command({action:'move', ids, x:1160, y:1190})
  const moving = view(run(sim), medic)
  assert.ok(moving.moving && !moving.healingTarget && !moving.medicTarget)
  sim.command({action:'stop', ids})
  assert.equal(view(run(sim), medic).order, 'idle')
  for (const action of ['hold', 'advance']) {
    sim.command({action, ids, x:1160, y:1190})
    const healing = view(run(sim), medic)
    assert.equal(healing.healingTarget, ally.id)
    assert.ok(!healing.moving)
  }
  sim.command({action:'heal', ids, target:ally.id})
  medic.energy = 0
  const hp = ally.hp
  assert.equal(view(run(sim), medic).healingTarget, undefined)
  assert.equal(ally.hp, hp)
  assert.ok(!view(run(sim, 2 * HZ), medic).moving)
  assert.ok(ally.hp > hp && medic.energy >= 0)
})

test('priority healing follows a Reaper through flight research and can be reassigned in the air', () => {
  const sim = new Sim('sc2')
  const medic = sim.add('medic', 0, {x:1260, y:1190})
  const pilot = sim.add('sc2_reaper', 0, {x:1310, y:1190})
  pilot.hp = 20
  pilot.outOfCombatTicks = 0
  const order = {action:'heal', ids:[medic.id], target:pilot.id}
  sim.command(order)
  assert.equal(view(run(sim), medic).healingTarget, pilot.id)
  sim.debugAi('unlock_all_tech')
  const before = pilot.hp
  const frame = run(sim)
  assert.equal(view(frame, pilot).flying, true)
  assert.equal(view(frame, medic).medicTarget, pilot.id)
  assert.equal(view(frame, medic).healingTarget, pilot.id)
  near(pilot.hp - before, MEDIC.healingPerSecond / HZ)
  sim.command({action:'stop', ids:[medic.id]})
  sim.command(order)
  assert.equal(view(run(sim), medic).medicTarget, pilot.id)
})

for (const healer of ['medic','sc2_medivac']) {
  test(healer + ' can automatically heal a flying Reaper but skips other biological air units', () => {
    const sim = new Sim('sc2')
    sim.debugAi('unlock_all_tech')
    const unit = sim.add(healer, 0, {x:1260, y:1190})
    const pilot = sim.add('sc2_reaper', 0, {x:1310, y:1190})
    const other = sim.add('sc2_mutalisk', 0, {x:1260, y:1240})
    unit.energy = 30
    pilot.hp = 20
    pilot.outOfCombatTicks = 0
    other.hp = 1
    assert.equal(pilot.flying, true)
    const frame = run(sim,4)
    near(pilot.hp - 20, 4 * MEDIC.healingPerSecond / HZ)
    assert.ok(frame.fx.some(f=>f.shooterId===unit.id && f.style==='heal' && f.targetAir))
  })
}

test('self, mechanical, structures, air, enemies, passengers and lethal targets cannot receive a beam', () => {
  const sim = new Sim('sc2')
  const medic = sim.add('medic', 0, {x:1260, y:1190})
  medic.hp = 20
  const add = (kind, team = 0) => sim.add(kind, team, {x:1310, y:1190})
  const enemy = add('medic', 1)
  const targets = [medic, enemy, add('sc2_scv'), add('sc2_hellbat'), add('sc2_barracks'), add('sc2_mutalisk')]
  const passenger = add('sc2_marine'), dying = add('sc2_marine')
  passenger.garrisonId = 100000
  dying.accumulateDamage(dying.hp, 'impact')
  for (const e of targets) assert.equal(canMedicHeal(medic, e), false)
  sim.command({action:'hold', ids:[medic.id]})
  for (const e of [...targets, passenger, dying]) {
    e.hp -= 1
    sim.command({action:'heal', ids:[medic.id], target:e.id})
    assert.equal(medic.order.action, 'hold')
  }
  sim.command({action:'attack', ids:[medic.id], target:enemy.id})
  const frame = run(sim)
  assert.equal(view(frame, medic).order, 'hold')
  assert.equal(view(frame, medic).healingTarget, undefined)
  assert.ok(!frame.fx.some(f => f.shooterId === medic.id))
  assert.equal(view(frame, dying), undefined)
})

test('enemy snapshots and effects never reveal an undetected patient', () => {
  const sim = new Sim('sc2')
  const medic = sim.add('medic', 1, {x:1260, y:1190})
  const patient = sim.add('medic', 1, {x:1310, y:1190})
  sim.add('medic', 0, {x:1210, y:1190})
  patient.hp = 30
  patient.fieldCloakTicks = 50
  sim.command({action:'heal', ids:[medic.id], target:patient.id}, 1)
  const frame = run(sim)
  assert.equal(view(frame, patient), undefined)
  assert.equal(view(frame, medic).medicTarget, undefined)
  assert.equal(view(frame, medic).healingTarget, undefined)
  assert.ok(!frame.fx.some(f => f.shooterId === medic.id))
  assert.equal(view(sim.frame(1), medic).healingTarget, patient.id)
})

test('infantry armor and damage classifications agree with the player snapshot', () => {
  const sim = new Sim('sc2')
  const medic = sim.add('medic', 0, {x:1260, y:1190})
  assert.deepEqual(actorAttributes(medic), ['Light', 'Biological'])
  sim.world.upgrades[0].add('infantry_armor_1')
  assert.equal(view(sim.frame(), medic).armor, 2)
  medic.armorDebuffTicks = HZ
  assert.equal(effectiveTargetArmor(medic, sim.world, sim.world.sc2Data.teamCatalogs), -1)
  assert.equal(view(sim.frame(), medic).armor, -1)
  assert.equal(D.medic.damage, 0)
})
