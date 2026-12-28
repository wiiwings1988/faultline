import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Session} from '../src/application/session.ts'
import {Sim} from '../src/domain/sim.ts'

function opening(scenario = 'sc2', race = 'terran') {
  const sent = []
  const session = new Session(
    {command: c => sent.push(c), rate() {}, reset() {}},
    {look() {}, bounds: () => ({x: 0, y: 0, w: 1280, h: 720})},
    {play() {}, mute() {}},
  )
  const reset = () => {
    session.reset(scenario, 'training', 'custom', false, race)
    session.accept(new Sim(scenario, 'training', 'custom', race).frame())
  }
  reset()
  const progress = () => session.view(null).tutorial
  const accept = entities => session.accept({...session.frame, tick: session.frame.tick + 1, fx: [], entities})
  return {session, sent, reset, progress, accept}
}

test('teach a full economic opening before sending the army to attack', () => {
  const {session, progress, accept} = opening()
  const owned = kind => session.frame.entities.find(e => e.kind === kind && e.team === 0)
  const update = (id, patch) => accept(session.frame.entities.map(e => e.id === id ? {...e, ...patch} : e))
  assert.ok(session.chosen.length)
  assert.equal(progress().current, 'home')
  session.use('hq')
  assert.equal(progress().current, 'mine')
  session.use('workers')
  const worker = session.chosen[0]
  const patch = session.frame.entities.find(e => e.kind === 'sc2_mineral')
  session.target(patch, true, false, patch)
  update(worker.id, {order: 'harvest', target: patch.id, cargo: 5})
  assert.equal(progress().current, 'mine')
  update(worker.id, {cargo: 0})
  assert.equal(progress().delivered, 5)
  assert.equal(progress().current, 'workers')
  update(owned('sc2_command_center').id, {queue: ['sc2_scv']})
  assert.equal(progress().current, 'gasRig')
  const well = session.frame.entities.find(e => e.kind === 'sc2_geyser')
  const rig = {...well, kind: 'sc2_refinery', team: 0, build: 0.1, id: 9250, reserve: 100}
  accept([...session.frame.entities.filter(e => e.id !== well.id), rig])
  const cc = owned('sc2_command_center')
  const site = {id: 9999, kind: 'sc2_supply_depot', team: 0, x: cc.x + 150, y: cc.y, hp: 400, build: 0, angle: 0, moving: false, firing: false}
  const barracks = {id: 9998, kind: 'sc2_barracks', team: 0, x: cc.x + 220, y: cc.y + 80, hp: 1000, build: 1, angle: 0, moving: false, firing: false, queue: []}
  const marine = {id: 9997, kind: 'sc2_marine', team: 0, x: cc.x + 260, y: cc.y + 120, hp: 45, build: 1, angle: 0, moving: false, firing: false}
  accept([...session.frame.entities, {...site, started: false}, barracks])
  assert.equal(progress().current, 'supply')
  update(site.id, {started: true, build: .05})
  session.use('bay')
  session.use('train:sc2_marine')
  assert.equal(progress().current, 'train')
  accept([...session.frame.entities.map(e => e.id === barracks.id ? {...e, queue: ['sc2_marine']} : e), marine])
  assert.equal(progress().current, 'select')
  session.use('workers')
  session.group('3', 'save')
  assert.equal(progress().status.group, undefined)
  session.use('army')
  assert.equal(progress().current, 'move')
  const squad = session.chosen.map(e => e.id)
  const withOrder = order => session.frame.entities.map(e => squad.includes(e.id) ? {...e, order} : e)
  accept(withOrder('advance'))
  assert.equal(progress().status.advance, undefined)
  session.target({x: 1040, y: 1120}, true, false)
  assert.equal(progress().current, 'move')
  accept(withOrder('move'))
  assert.equal(progress().current, 'group')
  session.group('2', 'save')
  assert.equal(progress().squad, '2')
  assert.equal(progress().current, 'gas')
  update(rig.id, {build: 1})
  session.choose([owned('sc2_scv')])
  session.target(rig, true, false, owned('sc2_refinery'))
  update(rig.id, {activeGas: true, workers: 1})
  accept(session.frame.entities.filter(e => e.id !== worker.id))
  assert.equal(progress().current, 'gas')
  session.accept({...session.frame, tick: session.frame.tick + 1, gas: session.frame.gas + 4})
  assert.equal(progress().current, 'advance')
  session.group('2', false)
  session.use('advance')
  session.target({x: 1150, y: 1050}, false, false)
  assert.equal(progress().current, 'advance')
  accept(withOrder('advance'))
  assert.equal(progress().current, undefined)
  assert.ok(progress().steps.every(s => progress().status[s] === 'done'))
  assert.equal(session.tutorialDismissed, true)
  session.reset('sc2')
  session.accept(new Sim('sc2').frame())
  assert.equal(progress(), undefined)
})

test('a rising balance, existing cargo and an interrupted trip cannot teach mining', () => {
  const {session, progress, accept} = opening('classic')
  assert.ok(!progress().steps.includes('gas'))
  session.use('hq')
  session.use('workers')
  const id = session.chosen[0].id
  const patch = session.frame.entities.find(e => e.kind === 'ore')
  const cargo = value => accept(session.frame.entities.map(e => e.id === id ? {...e, cargo: value} : e))
  cargo(8)
  session.accept({...session.frame, tick: 2, money: 555})
  assert.equal(progress().current, 'mine')
  session.target(patch, true, false, patch)
  cargo(0)
  assert.equal(progress().current, 'mine')
  cargo(8)
  accept(session.frame.entities.filter(e => e.id !== id))
  assert.equal(progress().miner, undefined)
  assert.equal(progress().current, 'mine')
})

test('Zerg eggs count on morph, while old supply and enemy queues never count', () => {
  const {session, progress, accept} = opening('sc2', 'zerg')
  const larvae = session.frame.entities.filter(e => e.kind === 'sc2_larva' && e.team === 0)
  const egg = (e, morphTarget) => ({...e, kind: 'sc2_egg', morphTarget})
  accept([...session.frame.entities, {...egg(larvae[0], 'sc2_zergling'), team: 1, id: 9999}])
  assert.deepEqual(progress().status, {})
  accept(session.frame.entities.map(e => e === larvae[0] ? egg(e, 'sc2_zergling')
    : e === larvae[1] ? egg(e, 'sc2_overlord') : e))
  assert.deepEqual(progress().status, {train: 'done', supply: 'done'})
  session.use('tutorial:replay')
  accept(session.frame.entities)
  assert.deepEqual(progress().status, {})
})

test('no available geyser omits gas, a completed extractor keeps the gathering lesson', () => {
  const {session, progress, accept} = opening('sc2', 'zerg')
  accept(session.frame.entities.filter(e => e.kind !== 'sc2_geyser'))
  session.use('tutorial:replay')
  assert.ok(!progress().steps.includes('gasRig') && !progress().steps.includes('gas'))
  const hatch = session.frame.entities.find(e => e.kind === 'sc2_hatchery' && e.team === 0)
  accept([...session.frame.entities, {...hatch, id: 9999, kind: 'sc2_extractor', reserve: 100}])
  session.use('tutorial:replay')
  assert.equal(progress().status.gasRig, 'done')
  assert.ok(progress().steps.includes('gas'))
  assert.equal(progress().status.gas, undefined)
})

test('warp-in without a queue counts once, and replay ignores the existing warp-in', () => {
  const {session, progress, accept} = opening('sc2', 'protoss')
  const nexus = session.frame.entities.find(e => e.team === 0 && e.kind === 'sc2_nexus')
  const warped = {id: 9999, kind: 'sc2_zealot', team: 0, x: nexus.x + 120, y: nexus.y, hp: 100, angle: 0, moving: false, firing: false, build: .2, started: true}
  accept([...session.frame.entities, warped])
  assert.equal(progress().status.train, 'done')
  session.use('tutorial:replay')
  accept(session.frame.entities.map(e => e.id === warped.id ? {...e, build: .5} : e))
  assert.equal(progress().status.train, undefined)
})

test('skip, replay and reset leave gameplay alone across openings', () => {
  for (const [scenario, race, unit] of [
    ['sc2', 'protoss', 'sc2_zealot'], ['training', 'terran', 'striker'], ['classic', 'terran', 'striker'],
  ]) {
    const {session, sent, progress, reset} = opening(scenario, race)
    const initial = structuredClone(session.frame)
    assert.equal(progress().unit, unit)
    let saves = 0
    session.onTutorialDismissed = () => saves++
    session.use('tutorial:toggle')
    assert.equal(progress().collapsed, true)
    reset()
    assert.equal(progress().collapsed, false)
    assert.equal(saves, 0)
    session.use('tutorial:skip')
    session.use('tutorial:skip')
    assert.equal(progress(), undefined)
    assert.equal(saves, 1)
    reset()
    assert.equal(progress(), undefined)
    session.use('cheat:重看新手引导')
    assert.equal(progress().current, 'home')
    assert.equal(session.playing, false)
    assert.deepEqual(session.frame, initial)
    assert.deepEqual(sent, [])
    session.use('army')
    reset()
    assert.equal(progress(), undefined)
  }
})

test('GM visibility commands stay local and ignore whitespace and letter case', () => {
  const changes = [], forwarded = []
  const session = new Session({reset() {}, rate() {}, debugCheat(code) { forwarded.push(code) }},
    {look() {}}, {play() {}})
  session.reset()
  session.accept(new Sim('training').frame())
  session.onGmPanel = show => changes.push(show)
  session.use('cheat:显示 GM 面板')
  session.use('cheat:隐藏gm面板')
  assert.deepEqual(changes, [true, false])
  assert.equal(session.playing, false)
  session.debugCheat('show me the money')
  assert.deepEqual(forwarded, ['show me the money'])
})
