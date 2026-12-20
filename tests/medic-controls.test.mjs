import assert from 'node:assert/strict'
import {test} from 'node:test'
import {D, MEDIC} from '../src/domain/shared.ts'
import {controls} from '../src/application/actions.ts'
import {ProductionOrders} from '../src/application/production.ts'
import {Session} from '../src/application/session.ts'
import {ConsoleInput} from '../src/presentation/console.ts'

function harness(rosterMode = 'custom') {
  const sent = []
  const match = {command(c) { sent.push(c) }, reset() {}, rate() {}}
  const camera = {look() {}, bounds: () => ({x: 0, y: 0, w: 1280, h: 720})}
  const session = new Session(match, camera, {play() {}, mute() {}})
  session.reset('sc2', 'training', rosterMode)
  const unit = (id, kind, extra) => ({
    id, kind, team: 0, x: id * 40, y: 120, angle: 0, hp: D[kind].hp, maxHp: D[kind].hp, ...extra,
  })
  const medic = unit(1, 'medic', {energy: MEDIC.energyStart, maxEnergy: MEDIC.energyMax})
  const marine = unit(2, 'sc2_marine', {hp: 12})
  const firebat = unit(3, 'firebat', {firebat: {mode: 'idle', heat: 0}})
  const barracks = unit(4, 'sc2_barracks', {queue: [], addonId: 5})
  const lab = unit(5, 'sc2_tech_lab', {parentId: 4})
  const enemy = unit(6, 'sc2_marine', {team: 1, hp: 10})
  const scv = unit(7, 'sc2_scv', {hp: 14})
  const air = unit(8, 'sc2_mutalisk', {hp: 45, flying: true})
  const entities = [medic, marine, firebat, barracks, lab, enemy, scv, air]
  session.accept({tick: 0, entities, money: 300, gas: 50, pop: 6, cap: 15, winner: null, fx: [], kills: 0, rosterMode})
  const desk = new ConsoleInput(session, new ProductionOrders(session, match))
  const action = key => desk.view(null).actions.find(a => a.key === key)
  return {session, desk, sent, action, medic, marine, firebat, barracks, enemy, scv, air}
}

test('custom Barracks and production desk share the Medic training key without changing the field selection', () => {
  const {session, desk, sent, action, barracks, medic} = harness()
  session.choose([barracks])
  const card = desk.view(null).actions
  assert.equal(new Set(card.map(a => a.key)).size, card.length)
  assert.equal(action('Y').id, 'train:medic')
  assert.equal(action('Y').label, '医疗兵')
  assert.match(action('Y').tip, /50 晶矿 · 25 瓦斯 · 19 秒 · 1 人口/)
  desk.use(action('Y').id)
  session.choose([medic])
  desk.use('production')
  assert.equal(action('Y').id, 'production:train:medic')
  desk.use(action('Y').id)
  assert.deepEqual(sent, Array.from({length: 2}, () => ({action: 'train', ids: [barracks.id], kind: 'medic'})))
  desk.use('production')
  assert.deepEqual(session.chosen, [medic])
  assert.equal(action('Y').id, 'heal')
  const original = harness('sc2')
  original.session.choose([original.barracks])
  assert.equal(original.action('Y'), undefined)
  original.desk.use('train:medic')
  original.desk.use('production')
  original.desk.use('production:train:medic')
  assert.deepEqual(original.sent, [])
})

test('mixed squads retain push and stimpack while priority healing and Shift queue select only eligible medics', () => {
  const {session, desk, sent, action, medic, marine, firebat} = harness()
  const before = structuredClone(session.frame)
  session.box([medic, marine, firebat], false, false)
  assert.equal(action('Q').id, 'push')
  assert.equal(action('T').id, 'ability:stimpack')
  assert.equal(action('Y').id, 'heal')
  desk.use(action('Y').id)
  session.target({x: marine.x, y: marine.y}, false, true, marine)
  assert.equal(session.mode, '')
  assert.equal(session.ping.kind, 'ally')
  assert.equal(session.ping.targetId, marine.id)
  session.target({x: firebat.x, y: firebat.y}, true, false, firebat)
  assert.deepEqual(sent, [
    {action: 'heal', ids: [medic.id], target: marine.id, append: true},
    {action: 'heal', ids: [medic.id], target: firebat.id, append: false},
  ])
  assert.deepEqual(session.frame, before)
  assert.equal(controls([firebat, medic], 'training').find(a => a.key === 'Y').id, 'heal')
})

test('invalid targets leave healing armed, right click or clear cancels and a casualty disarms the squad', () => {
  const {session, sent, medic, marine, enemy, scv, air, barracks} = harness()
  session.choose([medic])
  session.use('heal')
  for (const hit of [undefined, medic, enemy, scv, air, barracks]) {
    session.target({x: 0, y: 0}, false, false, hit)
    assert.match(session.view(null).message, /友方地面生物/)
    assert.equal(session.mode, 'heal')
  }
  session.target({x: 0, y: 0}, true, false, marine)
  assert.equal(session.mode, '')
  session.use('heal')
  session.use('clear')
  assert.equal(session.mode, '')
  session.target({x: 0, y: 0}, true, false, enemy)
  assert.match(session.view(null).message, /无法攻击/)
  session.choose([medic, marine])
  session.use('heal')
  session.accept({...session.frame, tick: 1, entities: [marine]})
  assert.equal(session.mode, '')
  assert.deepEqual(sent, [])
})

test('support movement, stop and hold remain available alongside automatic healing', () => {
  const {session, sent, action, medic} = harness()
  session.choose([medic])
  assert.deepEqual(['A', 'M', 'G'].map(k => action(k).id), ['advance', 'move', 'patrol'])
  session.use(action('D').id)
  session.use(action('S').id)
  assert.deepEqual(sent, [{action: 'hold', ids: [medic.id]}, {action: 'stop', ids: [medic.id]}])
})

test('mixed SCVs still repair damaged mechanical targets and a medic cannot treat itself', () => {
  const {session, sent, medic, scv} = harness()
  const other = {...medic, id: 11, hp: 42}
  const worker = {...scv, id: 12, hp: scv.maxHp}
  session.accept({...session.frame, tick: 1, entities: [...session.frame.entities, other, worker]})
  session.choose([medic, other, worker])
  session.target({x: scv.x, y: scv.y}, true, false, scv)
  assert.equal(sent[0].action, 'repair')
  session.target({x: other.x, y: other.y}, true, false, other)
  assert.deepEqual(sent[1], {action: 'heal', ids: [medic.id], target: other.id, append: false})
})

test('healers cannot supply another caster’s energy or hide a cooldown in a mixed command card', () => {
  const {session, sent, medic} = harness()
  const ghost = {...medic, id: 13, kind: 'sc2_ghost', energy: 49}
  const ghost2 = {...ghost, id: 14, energy: 80, cooldowns: {snipe: 7}}
  const show = (a, b) => {
    const squad = [medic, a, b]
    session.accept({...session.frame, tick: session.frame.tick + 1, entities: squad})
    session.choose(squad)
    const actions = session.view(null).actions
    assert.equal(actions.find(a => a.key === 'Y').id, 'heal')
    assert.equal(actions.filter(a => a.id === 'ability:snipe').length, 1)
    return actions.find(a => a.id === 'ability:snipe')
  }
  const empty = show(ghost, ghost2)
  assert.equal(empty.energyShortfall, true)
  session.use(empty.id)
  assert.equal(session.mode, '')
  assert.equal(session.view(null).message, '能量不足')
  const cooling = show({...ghost, cooldowns: {snipe: 3}}, ghost2)
  assert.equal(cooling.cooldownSeconds, 3)
  session.use(cooling.id)
  assert.equal(session.mode, '')
  assert.equal(session.view(null).message, '技能冷却中')
  const ready = show(ghost, {...ghost2, cooldowns: {}})
  assert.equal(ready.cooldownSeconds, undefined)
  assert.equal(ready.energyShortfall, undefined)
  session.use(ready.id)
  assert.equal(session.mode, ready.id)
  assert.deepEqual(sent, [])
})
