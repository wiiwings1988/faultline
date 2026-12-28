import assert from 'node:assert/strict'
import {test} from 'node:test'
import {D} from '../src/domain/shared.ts'
import {Sim} from '../src/domain/sim.ts'

function protossSim() {
  return new Sim('sc2', 'ashes', 'sc2', 'protoss', 'terran', 'none', undefined, undefined, 'legacy')
}

function own(sim, kind) {
  return sim.frame().entities.filter(e => e.team === 0 && e.kind === kind)
}

function buildSpotNearBase(sim, dx = 150, dy = -140) {
  const nexus = own(sim, 'sc2_nexus')[0]
  assert.ok(nexus)
  return {x: Math.round(nexus.x + dx), y: Math.round(nexus.y + dy)}
}

test('Probe approaches footprint rim, channels stationary warp ignition, and stays idle beside warping structure', () => {
  const sim = protossSim()
  const spot = buildSpotNearBase(sim, 165, -155)
  const probes = own(sim, 'sc2_probe')
  assert.ok(probes.length > 0)
  const probe = probes.slice().sort((a, b) => Math.hypot(a.x - spot.x, a.y - spot.y) - Math.hypot(b.x - spot.x, b.y - spot.y))[0]

  sim.command({action: 'build', kind: 'sc2_pylon', x: spot.x, y: spot.y, ids: [probe.id]})

  let unstartedChannelTicks = 0
  let startedTicksBeforeIdle = 0
  let ignitedTick = -1
  let idleTick = -1

  for (let t = 1; t <= 220; t++) {
    sim.step()
    const f = sim.frame()
    const p = f.entities.find(e => e.id === probe.id)
    const pylons = f.entities.filter(e => e.team === 0 && e.kind === 'sc2_pylon' && Math.hypot(e.x - spot.x, e.y - spot.y) < 4)
    assert.ok(p && pylons.length === 1)
    const site = pylons[0]
    const dist = Math.hypot(p.x - site.x, p.y - site.y)

    if (site.started === false) {
      if (!p.moving && p.spell === 'Work') {
        unstartedChannelTicks++
        assert.ok(dist <= D.sc2_pylon.r + D.sc2_probe.r + 5, `expected rim contact, got ${dist}`)
      }
    } else {
      if (ignitedTick < 0) ignitedTick = t
      if (p.order === 'build') {
        startedTicksBeforeIdle++
        assert.equal(p.moving, false)
        assert.equal(p.spell, 'Work')
      } else if (idleTick < 0) {
        idleTick = t
      }
    }
  }

  assert.ok(ignitedTick > 0, 'Pylon warp rift should ignite')
  assert.ok(unstartedChannelTicks >= 12, `Probe should charge stationary warp anchor before ignition (got ${unstartedChannelTicks} ticks)`)
  assert.ok(startedTicksBeforeIdle >= 10, `Probe should stabilize warp rift after ignition (got ${startedTicksBeforeIdle} ticks)`)
  assert.ok(idleTick > ignitedTick, 'Probe should finish build order after stabilization')

  // Step another 80 ticks (4.0s) to confirm an unqueued Probe stays idle beside the warping Pylon (SC original behavior)
  let afterFrame = sim.frame()
  for (let t = 0; t < 80; t++) {
    sim.step()
    afterFrame = sim.frame()
  }
  const finalProbe = afterFrame.entities.find(e => e.id === probe.id)
  assert.ok(finalProbe)
  assert.equal(finalProbe.order, 'idle')
  assert.equal(finalProbe.moving, false)
  assert.ok(Math.hypot(finalProbe.x - spot.x, finalProbe.y - spot.y) <= D.sc2_pylon.r + D.sc2_probe.r + 6)
})

test('Probe supports pre-ignition full-refund cancel, post-ignition instant micro, and Shift-queued multi-build + harvest', () => {
  const sim = protossSim()
  const spot1 = buildSpotNearBase(sim, 175, -160)
  const spot2 = buildSpotNearBase(sim, 255, -160)
  const probe = own(sim, 'sc2_probe')
    .slice()
    .sort((a, b) => Math.hypot(a.x - spot1.x, a.y - spot1.y) - Math.hypot(b.x - spot1.x, b.y - spot1.y))[0]
  const mineral = sim.frame().entities.find(e => e.kind === 'sc2_mineral')
  assert.ok(probe && mineral)

  const startMoney = sim.frame().money
  sim.command({action: 'build', kind: 'sc2_pylon', x: spot1.x, y: spot1.y, ids: [probe.id]})
  sim.step()
  assert.equal(sim.frame().money, startMoney - D.sc2_pylon.cost)

  // Interrupting before warp rift ignites refunds 100% and removes the unstarted hologram
  sim.command({action: 'stop', ids: [probe.id]})
  sim.step()
  const refunded = sim.frame()
  assert.equal(refunded.money, startMoney)
  assert.equal(
    refunded.entities.some(e => e.kind === 'sc2_pylon' && Math.hypot(e.x - spot1.x, e.y - spot1.y) < 4),
    false,
  )

  // Shift-queue 2 Pylons followed by mineral harvest
  sim.command({action: 'build', kind: 'sc2_pylon', x: spot1.x, y: spot1.y, ids: [probe.id]})
  sim.command({action: 'build', kind: 'sc2_pylon', x: spot2.x, y: spot2.y, ids: [probe.id], append: true})
  sim.command({action: 'harvest', target: mineral.id, ids: [probe.id], append: true})

  let f = sim.frame()
  for (let t = 0; t < 260; t++) {
    sim.step()
    f = sim.frame()
    const p = f.entities.find(e => e.id === probe.id)
    if (p?.order === 'harvest') break
  }
  const site1 = f.entities.find(e => e.kind === 'sc2_pylon' && Math.hypot(e.x - spot1.x, e.y - spot1.y) < 4)
  const site2 = f.entities.find(e => e.kind === 'sc2_pylon' && Math.hypot(e.x - spot2.x, e.y - spot2.y) < 4)
  const finalProbe = f.entities.find(e => e.id === probe.id)
  assert.ok(site1 && site1.started !== false)
  assert.ok(site2 && site2.started !== false)
  assert.equal(finalProbe?.order, 'harvest')
})

test('multi-start maps spawn only 1 base per player seat with 5 idle workers and no auto-mining', () => {
  for (const [race, hallKind, workerKind] of [
    ['terran', 'sc2_command_center', 'sc2_scv'],
    ['protoss', 'sc2_nexus', 'sc2_probe'],
    ['zerg', 'sc2_hatchery', 'sc2_drone'],
  ]) {
    const sim = new Sim('sc2', 'storm', 'sc2', race, 'protoss', 'none', undefined, undefined, 'legacy')
    const halls0 = sim.world.actors.filter(a => a.team === 0 && a.kind === hallKind)
    const halls1 = sim.world.actors.filter(a => a.team === 1 && a.kind === 'sc2_nexus')
    const workers0 = sim.world.actors.filter(a => a.team === 0 && a.kind === workerKind)
    const workers1 = sim.world.actors.filter(a => a.team === 1 && a.kind === 'sc2_probe')

    assert.equal(halls0.length, 1, `${race} player should spawn exactly 1 main base on 4-start storm map`)
    assert.equal(halls1.length, 1, 'opponent should spawn exactly 1 main base on 4-start storm map')
    assert.equal(workers0.length, 5, `${race} should start with 5 workers`)
    assert.equal(workers1.length, 5, 'opponent should start with 5 workers')
    const allowedTeam0 = race === 'zerg'
      ? new Set([hallKind, workerKind, 'sc2_overlord', 'sc2_larva'])
      : new Set([hallKind, workerKind])
    assert.ok(
      sim.world.actors.filter(a => a.team === 0).every(a => allowedTeam0.has(a.kind)),
      `${race} default opening must not pre-spawn barracks, supply structures, or combat soldiers`,
    )
    assert.ok(workers0.every(w => !w.order), `${race} opening workers must start idle`)

    for (let t = 0; t < 100; t++) sim.step()
    const frame = sim.frame()
    const afterWorkers = frame.entities.filter(e => e.team === 0 && e.kind === workerKind)
    assert.equal(afterWorkers.length, 5)
    assert.ok(afterWorkers.every(w => w.order === 'idle' && !w.moving), `${race} idle opening workers must not auto-mine`)
    assert.equal(frame.money, 400)
  }
})

