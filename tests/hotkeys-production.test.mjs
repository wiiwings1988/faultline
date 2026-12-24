import assert from 'node:assert/strict'
import {test} from 'node:test'
import {ProductionOrders} from '../src/application/production.ts'
import {Session} from '../src/application/session.ts'
import {ConsoleInput} from '../src/presentation/console.ts'
import {D} from '../src/domain/shared.ts'

function unit(id, kind, extra = {}) {
  return {id, kind, team: 0, hp: D[kind].hp, x: id * 40, y: 120, angle: 0, ...extra}
}

function deskFor(playerRace, preset, entities, rosterMode = 'custom') {
  const sent = []
  const match = {command(c) { sent.push(c) }, reset() {}, rate() {}}
  const camera = {look() {}, bounds: () => ({x: 0, y: 0, w: 1280, h: 720})}
  const session = new Session(match, camera, {play() {}, mute() {}})
  session.reset('sc2', 'training', rosterMode, false, playerRace)
  session.setHotkeyPreset(preset)
  session.accept({
    tick: 0, playerRace, rosterMode, entities, upgrades: [], money: 1000, gas: 500,
    pop: 5, cap: 100, winner: null, fx: [], kills: 0,
  })
  const desk = new ConsoleInput(session, new ProductionOrders(session, match))
  const card = () => desk.view(null).actions
  const keyFor = id => card().find(a => a.id === id)?.key
  const press = key => {
    const matches = card().filter(a => a.key === key)
    assert.equal(matches.length, 1, 'expected one visible command on ' + key)
    desk.use(matches[0].id)
  }
  return {desk, session, sent, card, keyFor, press}
}

for (const preset of ['grid', 'standard']) {
  test(preset + ' production preserves field training keys when adding a build shortcut', () => {
    for (const [race, worker, producers] of [
      ['terran', 'sc2_scv', ['sc2_barracks', 'sc2_factory', 'sc2_starport', 'sc2_orbital_command']],
      ['protoss', 'sc2_probe', ['sc2_warpgate', 'sc2_robotics_facility', 'sc2_stargate', 'sc2_nexus']],
    ]) {
      for (const kind of producers) {
        const site = unit(1, kind)
        const {session, desk, card, keyFor} = deskFor(race, preset, [site, unit(2, worker)])
        session.choose([site])
        const orders = card().filter(a => a.id.startsWith('train:'))
        assert.ok(orders.length, kind)
        desk.use('production')
        assert.equal(new Set(card().map(a => a.key)).size, card().length, kind)
        for (const order of orders) assert.equal(keyFor('production:' + order.id), order.key, order.id)
        assert.ok(card().some(a => a.id.startsWith('production:build:')))
      }
    }
  })

  test(preset + ' brood drawer keeps every larva key and adds a separate queen', () => {
    const larva = unit(1, 'sc2_larva')
    const {session, desk, card, keyFor, press, sent} = deskFor('zerg', preset,
      [larva, unit(2, 'sc2_lair'), unit(3, 'sc2_hive'), unit(4, 'sc2_drone')])
    session.choose([larva])
    const morphs = card().filter(a => a.id.startsWith('train:'))
    assert.ok(morphs.length)
    desk.pressProduction(100)
    assert.equal(desk.view(null).production.tab, 'sc2_larva')
    for (const a of morphs) assert.equal(keyFor('production:' + a.id), a.key)
    desk.group('1', 'select', false)
    assert.equal(desk.view(null).production.tab, 'sc2_hatchery')
    assert.equal(new Set(card().map(a => a.key)).size, card().length)
    for (const a of morphs) assert.equal(keyFor('production:' + a.id), a.key, a.id)
    press(preset === 'grid' ? 'W' : 'V')
    press(preset === 'grid' ? 'C' : 'Q')
    assert.deepEqual(sent, [
      {action: 'train', kind: 'sc2_overlord', ids: [2, 3]},
      {action: 'train', kind: 'sc2_queen', ids: [2, 3]},
    ])
    desk.releaseProduction(210)
    assert.equal(desk.open, false)
    assert.deepEqual(session.chosen, [larva])
  })

  test(preset + ' add-site enters placement through the correct worker build page', () => {
    for (const [race, worker, tab, kind, prerequisite] of [
      ['terran', 'sc2_scv', '2', 'sc2_factory', 'sc2_barracks'],
      ['zerg', 'sc2_drone', '3', 'sc2_spawning_pool', 'sc2_hatchery'],
      ['protoss', 'sc2_probe', '1', 'sc2_gateway', 'sc2_pylon'],
    ]) {
      const {desk, session, keyFor, press, sent} = deskFor(race, preset, [unit(1, worker), unit(2, prerequisite)])
      desk.use('production')
      desk.group(tab, 'select', false)
      press(keyFor('production:build:' + kind))
      assert.equal(session.mode, 'build:' + kind)
      assert.equal(desk.open, false)
      assert.equal(session.chosen[0].kind, worker)
      assert.deepEqual(sent, [])
    }
  })
}

test('a blocked add-site keeps the drawer open without leaving a build submenu active', () => {
  const scv = unit(1, 'sc2_scv')
  const marine = unit(2, 'sc2_marine')
  const {desk, session, keyFor, press, sent} = deskFor('terran', 'grid', [scv, marine])
  session.choose([marine])
  desk.use('production')
  desk.group('2', 'select', false)
  const build = keyFor('production:build:sc2_factory')
  session.accept({...session.frame, tick: 1, gas: 0})
  press(build)
  assert.deepEqual(session.chosen, [marine])
  assert.equal(session.mode, '')
  session.accept({...session.frame, tick: 2, gas: 500}) // Barracks still missing.
  press(build)
  assert.equal(session.mode, '')
  assert.equal(desk.open, true)
  assert.deepEqual(sent, [])
})

test('drawer X only cancels the first eligible queue, never a research or a morph', () => {
  const entities = [
    unit(1, 'sc2_hatchery', {order: 'morph', morphTarget: 'sc2_lair'}),
    unit(2, 'sc2_lair', {research: 'pneumatized_carapace'}),
    unit(3, 'sc2_hatchery', {team: 1, queue: ['sc2_queen']}),
    unit(4, 'sc2_lair', {queue: ['sc2_queen']}),
    unit(5, 'sc2_hive', {queue: ['sc2_queen']}),
  ]
  const {desk, session, sent, keyFor, press} = deskFor('zerg', 'grid', entities)
  desk.use('production')
  press('X')
  assert.deepEqual(sent, [{action: 'cancel', ids: [4]}])
  session.accept({...session.frame, tick: 1, entities: entities.slice(0, 3)})
  assert.equal(keyFor('production:cancel'), undefined)
  desk.use('production:cancel')
  assert.equal(sent.length, 1)
})
