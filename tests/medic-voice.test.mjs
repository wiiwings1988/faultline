import assert from 'node:assert/strict'
import test from 'node:test'
import {setImmediate as settle} from 'node:timers/promises'
import {Session} from '../src/application/session.ts'
import {D, HZ, MEDIC} from '../src/domain/shared.ts'
import {SC2_VOICE_PACKS} from '../src/presentation/sc2/manifest.ts'
import {UnitVoices} from '../src/presentation/voice/index.ts'
import {sc2VoiceKeyForKind} from '../src/units/sc2-terran.ts'

const medic = {
  id: 1, kind: 'medic', team: 0, x: 100, y: 200, angle: 0, order: 'idle',
  hp: D.medic.hp, energy: MEDIC.energyStart, maxEnergy: MEDIC.energyMax,
}
const patient = {
  id: 2, kind: 'sc2_marine', team: 0, x: medic.x + MEDIC.range, y: medic.y,
  hp: 10, maxHp: D.sc2_marine.hp, angle: 0, order: 'idle',
}
const cues = {
  move: ['move'], skillStart: ['heal'], skillExhausted: ['low'], death: ['death'],
}
const snapshot = (tick, entities, fx = []) => ({tick, entities, fx, winner: null})
const ready = {type: 'ready', team: 0, x: medic.x, y: medic.y, readyUnitId: medic.id}

// Observe the real dispatch path but substitute a controllable local pack loader and radio.
function radio(bank = {}, loader) {
  const played = [], stopped = []
  const voices = new UnitVoices(bank, {
    play(id, clip) { played.push([id, clip]); return true },
    stop(id) { stopped.push(id) },
  }, () => true, loader)
  return {voices, played, stopped}
}

function coldRadio() {
  const requests = []
  const pending = {zh: Promise.withResolvers(), en: Promise.withResolvers()}
  const local = radio({}, {
    loadVoiceSet(path) {
      requests.push(path)
      return pending[path === SC2_VOICE_PACKS.zh.medic ? 'zh' : 'en'].promise
    },
  })
  return {...local, requests, pending}
}

for (const lang of ['zh', 'en']) {
  test(`medic ${lang} selection joins an in-flight pack load and answers exactly once`, async () => {
    const {voices, pending, played, requests} = coldRadio()
    const key = sc2VoiceKeyForKind('medic')
    assert.equal(key, 'medic')
    const path = `presentation/sc2/packs/voice-${lang}-medic.js`
    assert.equal(SC2_VOICE_PACKS[lang][key], path)
    voices.setLanguage(lang)
    voices.accept(snapshot(1, [medic]), true)
    voices.input('select', [medic])
    assert.deepEqual(played, [])
    pending[lang].resolve({select: [lang]})
    await settle()
    assert.deepEqual(requests, [path])
    assert.deepEqual(played, [[medic.id, lang]])
  })
}

test('cold ready line belongs only to the produced medic, not a simultaneous deployment', async () => {
  const {voices, pending, played} = coldRadio()
  voices.accept(snapshot(0, []), false)
  voices.accept(snapshot(1, [{...medic, id: 9}, medic], [ready]), true)
  pending.zh.resolve({ready: ['ready']})
  await settle()
  assert.deepEqual(played, [[medic.id, 'ready']])
})

test('silence or a language switch invalidates an outstanding selection', async () => {
  for (const changeLanguage of [false, true]) {
    const {voices, played, pending} = coldRadio()
    voices.accept(snapshot(1, [medic]), true)
    voices.input('select', [medic])
    if (changeLanguage) voices.setLanguage('en')
    else voices.silence()
    pending.zh.resolve({select: ['zh']})
    await settle()
    assert.deepEqual(played, [])
    if (changeLanguage) {
      voices.input('select', [medic])
      pending.en.resolve({select: ['en']})
      await settle()
      assert.deepEqual(played, [[medic.id, 'en']])
    }
  }
})

test('mixed squads only acknowledge movement for an out-of-range priority heal', () => {
  for (const far of [false, true]) {
    const {voices, played} = radio({medic: cues, sc2_marine: {move: ['wrong speaker']}})
    const sent = []
    const session = new Session(
      {command(c) { sent.push(c) }, rate() {}, reset() {}}, {look() {}},
      {play() {}, mute() {}}, voices, 'sc2',
    )
    const ally = {...patient, x: patient.x + Number(far)}
    session.reset('sc2', 'training', 'custom')
    session.accept(snapshot(0, [ally, medic]))
    session.use('start')
    session.choose([ally, medic])
    if (!far) session.use('heal')
    session.target(ally, far, false, ally)
    assert.deepEqual(sent, [{ids: [medic.id], action: 'heal', target: ally.id, append: false}])
    const expected = far ? [[medic.id, 'move']] : []
    assert.deepEqual(played, expected)
    const treating = {...medic, x: ally.x - MEDIC.range, order: 'heal', healingTarget: ally.id, medicTarget: ally.id}
    for (let t = HZ; t <= 3 * HZ; t++) {
      const pulse = {type: 'shot', team: 0, style: 'heal', shooterId: medic.id, healTargetId: ally.id}
      session.accept(snapshot(t, [ally, treating], t % 4 ? [] : [pulse]))
    }
    assert.deepEqual(played, [...expected, [medic.id, 'heal']])
  }
})

test('an exhausted treatment only reports low energy once while waiting', () => {
  const {voices, played} = radio({medic: cues})
  const treating = {...medic, order: 'heal', medicTarget: patient.id}
  voices.accept(snapshot(1, [{...treating, energy: 1, healingTarget: patient.id}, patient]), true)
  // Energy is spent after a successful heal. The arm can still be active on
  // the first snapshot displaying zero, then waits without losing its order.
  voices.accept(snapshot(2, [{...treating, energy: 0, healingTarget: patient.id}, patient]), true)
  for (let t = 3; t <= HZ * 2; t++) {
    voices.accept(snapshot(t, [{...treating, energy: 0}, patient]), true)
  }
  assert.deepEqual(played, [[medic.id, 'low']])
})

test('medic loss interrupts speech without a cry on silent kills and lifecycle removal', () => {
  for (const deathType of ['normal', 'silentkill', 'remove', 'salvage', 'under_construction', 'timeout']) {
    const {voices, played, stopped} = radio({medic: cues})
    voices.accept(snapshot(1, [medic]), true)
    const loss = {type: 'blast', team: 0, x: medic.x, y: medic.y, subject: medic, cause: 'impact', deathType}
    voices.accept(snapshot(2, [], [loss]), true)
    assert.ok(stopped.includes(medic.id))
    assert.deepEqual(played, deathType === 'normal' ? [[medic.id, 'death']] : [])
  }
})

test('the same ground medic speaks on confirmed bunker entry and exit, not loss of sight', () => {
  const {voices, played} = radio({medic: {enterBunker: ['in'], exitBunker: ['out'], ready: ['ready']}})
  const bunker = {id: 4, team: 0, kind: 'sc2_bunker', hp: 300}
  const occupied = {...bunker, passengerIds: [medic.id]}
  voices.accept(snapshot(0, [medic, bunker]), false)
  voices.accept(snapshot(1, [occupied]), true)
  voices.accept(snapshot(2, [occupied]), true)
  voices.accept(snapshot(3, [medic, bunker], [{type:'ready',team:0,style:'stimpack'}]), true)
  voices.accept(snapshot(4, []), true)
  voices.accept(snapshot(5, [medic]), true)
  assert.deepEqual(played, [[medic.id,'in'],[medic.id,'out']])
})

test('a single visible top-up gives a treatment cue even if its order already finished', () => {
  const {voices, played} = radio({medic: cues})
  voices.accept(snapshot(0, [medic, patient]), false)
  const pulse = {type:'shot',team:0,style:'heal',shooterId:medic.id,healTargetId:patient.id}
  voices.accept(snapshot(1, [medic,{...patient,hp:patient.maxHp}], [pulse]), true)
  assert.deepEqual(played, [[medic.id,'heal']])
})

test('repeated fractional regeneration does not alternate low energy and healing lines', () => {
  const {voices, played} = radio({medic: cues})
  const spent = {...medic, energy:0, healingTarget:patient.id}
  voices.accept(snapshot(0, [{...spent, energy:1},patient]), false)
  voices.accept(snapshot(1, [spent,patient]), true)
  for (let i=2; i<14*HZ; i++) {
    voices.accept(snapshot(i, [i%6===0?spent:{...medic,energy:0},patient]), true)
  }
  voices.accept(snapshot(15*HZ, [{...medic,energy:8},patient]), true)
  voices.accept(snapshot(16*HZ, [{...medic,energy:7,healingTarget:patient.id},patient]), true)
  assert.deepEqual(played, [[medic.id,'low'],[medic.id,'heal']])
})
