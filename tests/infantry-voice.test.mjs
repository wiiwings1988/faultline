import assert from 'node:assert/strict'
import test from 'node:test'
import {D, HZ} from '../src/domain/shared.ts'
import {UnitVoices} from '../src/presentation/voice/index.ts'

const infantry = ['firebat', 'sc2_firebat', 'marine', 'sc2_marine', 'medic']
const unit = (kind, id = 1) => ({kind, id, team: 0, hp: D[kind].hp, x: 100, y: 200, angle: 0})
const bunker = (...passengerIds) => ({...unit('sc2_bunker', 30), passengerIds})
const loss = subject => ({type: 'blast', team: 0, x: subject.x, y: subject.y, subject, deathType: 'normal'})

// Use distinct synthetic clip IDs to catch both wrong events and wrong speakers.
function radio() {
  const played = []
  const cues = ['enterBunker', 'exitBunker', 'hurt', 'death', 'move', 'stop', 'attack',
    'skillStart', 'skillExhausted', 'skillReady', 'repeat']
  const bank = Object.fromEntries([...infantry, 'sc2_scv'].map(kind => [
    kind, Object.fromEntries(cues.map(cue => [cue, [kind + '/' + cue]])),
  ]))
  const voices = new UnitVoices(bank, {
    play(id, clip) { played.push([id, clip]); return true },
    stop() {},
  }, p => p.x >= 0)
  const frame = (tick, entities, fx = []) => voices.accept({tick, entities, fx, winner: null}, true)
  return {voices, frame, played}
}

for (const kind of infantry) {
  test(kind + ' acknowledges each confirmed change of bunker occupancy once', () => {
    const {voices, frame, played} = radio()
    const soldier = unit(kind)
    frame(0, [soldier, bunker()])
    voices.input('load', [soldier], bunker().id)
    frame(1, [{...soldier, moving: true, order: 'load'}, bunker()])
    assert.ok(played.every(([,clip]) => clip === kind + '/move'))
    played.length = 0
    frame(HZ, [bunker(soldier.id)])
    frame(2 * HZ, [bunker(soldier.id)])
    frame(3 * HZ, [bunker(), soldier])
    frame(4 * HZ, [bunker(), soldier])
    assert.deepEqual(played, [[soldier.id, kind + '/enterBunker'], [soldier.id, kind + '/exitBunker']])
  })
}

test('a mixed garrison answers once per snapshot for entry and exit', () => {
  const {frame, played} = radio()
  const squad = [unit('sc2_marine', 1), unit('firebat', 2), unit('medic', 3)]
  frame(0, [bunker(), ...squad])
  frame(1, [bunker(...squad.map(e => e.id))])
  assert.equal(played.length, 1)
  frame(2, [bunker(), ...squad])
  assert.equal(played.length, 2)
  for (const [index, event] of ['enterBunker', 'exitBunker'].entries()) {
    const [id, clip] = played[index]
    const speaker = squad.find(e => e.id === id)
    assert.ok(speaker)
    assert.equal(clip, speaker.kind + '/' + event)
  }
})

test('destroyed bunkers, transports, enemy garrisons and loss of sight do not signal bunker transitions', () => {
  const {frame, played} = radio()
  const soldier = unit('sc2_marine')
  const enemy = {...soldier, id: 2, team: 1}
  const hostile = {...bunker(), team: 1}
  const carrier = unit('sc2_medivac', 31)
  frame(0, [bunker(soldier.id)])
  frame(1, [soldier], [loss(bunker())])
  frame(2, [soldier, carrier, enemy, hostile])
  frame(3, [{...carrier, passengerIds: [soldier.id]}, {...hostile, passengerIds: [enemy.id]}])
  frame(4, [soldier, carrier, enemy, hostile])
  frame(5, [])
  frame(6, [soldier])
  assert.deepEqual(played, [])
})

for (const kind of [...infantry.filter(k => k !== 'medic'), 'sc2_scv']) {
  test(kind + ' calls for help on visible damage at most once every four seconds', () => {
    const {frame, played} = radio()
    const soldier = unit(kind)
    const hit = damage => ({...soldier, hp: soldier.hp - damage})
    frame(0, [soldier])
    frame(1, [{...hit(1), x: -1}])
    frame(2, [hit(1)])
    assert.deepEqual(played, [])
    frame(3, [hit(2)])
    frame(3 + 4 * HZ - 1, [hit(3)])
    assert.deepEqual(played, [[soldier.id, kind + '/hurt']])
    frame(3 + 4 * HZ, [hit(4)])
    assert.deepEqual(played, [[soldier.id, kind + '/hurt'], [soldier.id, kind + '/hurt']])
    frame(3 + 8 * HZ, [], [loss(soldier)])
    assert.deepEqual(played.slice(2), [[soldier.id, kind + '/death']])
  })
}

test('fatal damage outranks a simultaneous call for help', () => {
  const {frame, played} = radio()
  const marine = unit('sc2_marine'), worker = unit('sc2_scv', 2)
  frame(0, [marine, worker])
  frame(1, [{...worker, hp: worker.hp - 1}], [loss(marine)])
  assert.deepEqual(played, [[marine.id, 'sc2_marine/death']])
})

test('stopping a firebat push early does not borrow another cue when skillCancel is absent', () => {
  const {frame, played} = radio()
  const suit = mode => ({...unit('firebat'), firebat: {mode, heat: .15, yaw: 0, timer: 0}})
  frame(0, [suit('idle')])
  frame(1, [suit('push')])
  frame(2 * HZ, [suit('idle')])
  assert.deepEqual(played, [[1, 'firebat/skillStart']])
})
