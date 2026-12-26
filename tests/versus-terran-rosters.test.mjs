import assert from 'node:assert/strict'
import {test} from 'node:test'
import {controls} from '../src/application/actions.ts'
import {Session} from '../src/application/session.ts'
import {Movement} from '../src/domain/movement.ts'
import {Observer} from '../src/domain/observer.ts'
import {Sc2Engine} from '../src/domain/sc2-economy.ts'
import {Sim} from '../src/domain/sim.ts'
import {World} from '../src/domain/world.ts'
import {skinForRoster} from '../src/presentation/roster.ts'
import {Lineup} from '../src/presentation/ui/pages/versus-lobby/lineup.ts'

function duel(player, opponent) {
  const lineup = new Lineup()
  lineup.sync({playerRace: 'terran', aiRace: 'terran', rosterMode: player})
  lineup.opponent.rosterMode = opponent
  return lineup.toOfflineSeats()
}

test('offline duel preserves both picks on restart and clears them for an unrelated game', () => {
  assert.equal(duel('sc2', 'sc2'), undefined)
  const seats = duel('sc2', 'custom')
  assert.deepEqual(seats.map(s => s.rosterMode), ['sc2', 'custom'])
  const calls = []
  const session = new Session({reset(...args) { calls.push(args) }}, {look() {}}, {play() {}})
  session.launch('sc2', 'ashes', '', 'sc2', 'terran', 'terran', 'full', seats)
  session.use('restart')
  assert.deepEqual(calls[1], calls[0])
  session.launch('sc2', 'ashes', '', 'custom', 'terran', 'terran', 'none')
  assert.equal(calls[2][6], undefined)
})

test('mixed duel keeps normal starts and each command card follows its owner', () => {
  const baseline = new Sim('sc2', 'storm')
  const workers = frame => frame.entities.filter(e => e.kind === 'sc2_scv' && e.team === 0).length
  for (const [player, cpu] of [['sc2', 'custom'], ['custom', 'sc2']]) {
    const seats = duel(player, cpu)
    const sim = new Sim('sc2', 'storm', player, 'terran', 'terran', 'full', undefined, seats, 'dynamic', 11, true)
    assert.equal(sim.multiSeat, false)
    assert.equal(workers(sim.frame()), workers(baseline.frame()))
    for (const seat of seats) {
      const frame = sim.frame(seat.team)
      assert.equal(frame.rosterMode, seat.rosterMode)
      assert.equal(frame.aiRosterMode, seats[1 - seat.team].rosterMode)
      const own = frame.entities.filter(e => e.team === seat.team)
      const custom = seat.rosterMode === 'custom'
      assert.equal(own.filter(e => e.kind === (custom ? 'firebat' : 'sc2_firebat')).length, 2)
      const site = own.find(e => e.kind === 'sc2_barracks')
      const card = controls([site], 'sc2', frame.rosterMode, '', own, [], 'grid', undefined, undefined, undefined, seat.team)
      assert.equal(card.some(a => a.id === 'train:medic'), custom)
      assert.equal(card.find(a => a.kind === 'sc2_marauder')?.label, custom ? '啄木鸟' : '劫掠者')
    }
  }
})

test('visible enemy units, upgrades, stances and production retain the owning roster', () => {
  const world = new World('training', 'sc2', 'custom', 'terran', 'terran', '04A', duel('sc2', 'custom'))
  const engine = new Sc2Engine(world, new Movement(world))
  for (const team of [0, 1]) {
    const x = 660 + team * 110
    world.add('sc2_command_center', team, {x, y: 350})
    const barracks = world.add('sc2_barracks', team, {x, y: 490})
    world.add('sc2_marauder', team, {x, y: 630})
    const ghost = world.add('sc2_ghost', team, {x, y: 695})
    world.money[team] = world.gas[team] = 500
    world.refresh()
    assert.equal(engine.enqueueTrain([barracks], 'medic', team), team === 1)
    assert.equal(engine.unlockUpgradeById(team, 'concussive_shells'), team === 0)
    assert.equal(engine.unlockUpgradeById(team, 'reaper_flight'), team === 1)
    assert.equal(engine.useAbility([ghost], 'ghost_deploy', {x: 900, y: 695}, undefined, team), team === 1)
  }
  for (const viewer of [0, 1]) {
    const frame = new Observer().frame(world, viewer)
    for (const team of [0, 1]) {
      const unit = frame.entities.find(e => e.team === team && e.kind === 'sc2_marauder')
      const expected = team === 0 ? 'sc2' : 'custom'
      assert.equal(unit.rosterMode, expected)
      assert.equal(unit.podOpen !== undefined, team === 1)
      assert.equal(skinForRoster(unit.rosterMode, frame.rosterMode, frame.rosterMode), expected)
    }
  }
})
