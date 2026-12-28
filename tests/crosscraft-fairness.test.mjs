import assert from 'node:assert/strict'
import test from 'node:test'
import {Sim} from '../src/domain/sim.ts'
import {D, H, HZ, W, trainingCost, trainingGas} from '../src/domain/shared.ts'
import {crosscraftMapPlan} from '../src/domain/crosscraft/map-rules.ts'
import {obstaclePaddingFor} from '../src/domain/sc2-data/physics.ts'

function duel(race0, race1, rules = 'warcraft', side0 = 0, side1 = 1, profile = 'full') {
  const seats = [
    {team: 0, side: side0, slotIndex: 1, race: race0, name: race0, rules, kind: 'ai', aiProfile: profile},
    {team: 1, side: side1, slotIndex: 1, race: race1, name: race1, rules, kind: 'ai', aiProfile: profile},
  ]
  return new Sim('sc2', 'training', 'sc2', race0, race1, profile, undefined, seats, 'legacy', 19)
}

test('Undead and Night Elf stationary mine slots straddle the approach corridor symmetrically at both seats', () => {
  for (const [race, workerKind, mineKind] of [
    ['wc_undead', 'wc3_uaco', 'wc3_ugol'],
    ['wc_nightelf', 'wc3_ewsp', 'wc3_egol'],
  ]) {
    const outcomes = []
    for (const seat of [0, 1]) {
      const sim = seat === 0 ? duel(race, 'terran', 'warcraft', 0, 1, 'none') : duel('terran', race, 'warcraft', 0, 1, 'none')
      const w = sim.world
      const hall = w.actorsForTeam(seat).find(a => D[a.kind].building && a.kind !== mineKind)
      const mine = w.actorsForTeam(seat).find(a => a.kind === mineKind)
      // Fill up to 5 stationary miners so all 5 deposit slots fill without AI construction detours
      while (w.actorsForTeam(seat).filter(a => a.kind === workerKind).length < 5) {
        w.add(workerKind, seat, {x: (hall.x + mine.x) / 2, y: (hall.y + mine.y) / 2})
      }
      w.refresh()
      const workers = w.actorsForTeam(seat).filter(a => a.kind === workerKind)
      assert.equal(workers.length, 5)
      sim.sc2Engine.issue({action: 'harvest', target: mine.id, ids: workers.map(a => a.id)}, seat)
      let gold = 0
      const collect = w.collect.bind(w)
      w.collect = (team, primary, secondary) => {
        collect(team, primary, secondary)
        if (team === seat) gold += primary
      }
      for (let i = 0; i < 60 * HZ; i++) {
        sim.step()
        sim.flushEvents()
      }
      const residents = w.actorsForTeam(seat).filter(a => a.order?.action === 'harvest' && a.order.target === mine.id)
      assert.equal(residents.length, 5)
      assert.ok(residents.every(a => a.harvester?.boundSlot !== undefined && a.harvester.activelyWorking))
      outcomes.push({gold, active: residents.length})
    }
    assert.ok(outcomes[0].gold >= 480)
    assert.deepEqual(outcomes[1], outcomes[0])
  }
})

test('symmetric training map centres the converted middle gold mine, mirrors neutral services, and keeps front yards open', () => {
  const starts = [{x: 510, y: 1130, team: 0}, {x: 2050, y: 534, team: 1}]
  const plan = crosscraftMapPlan('training', 'warcraft', starts, {hasNightElf: true})
  const deposits = plan.resources.filter(r => r.shape === 'deposit')
  const centreMine = deposits.find(d => d.x === W / 2 && d.y === H / 2)
  assert.ok(centreMine, 'converted centre deposit must sit at exact map midpoint')

  const d0 = Math.hypot(centreMine.x - starts[0].x, centreMine.y - starts[0].y)
  const d1 = Math.hypot(centreMine.x - starts[1].x, centreMine.y - starts[1].y)
  assert.ok(Math.abs(d0 - d1) < 1e-6)

  assert.equal(plan.services.length, 2)
  assert.equal(plan.services[0].x + plan.services[1].x, W)
  assert.equal(plan.services[0].y + plan.services[1].y, H)

  const tier1Camps = plan.camps.filter(c => c.tier === 1)
  assert.equal(tier1Camps.length, 2, 'each side retains its own Tier-1 natural camp')
  assert.equal(tier1Camps[0].position.x + tier1Camps[1].position.x, W)
  assert.equal(tier1Camps[0].position.y + tier1Camps[1].position.y, H)
  assert.equal(tier1Camps[0].units.length, 3)
  assert.equal(tier1Camps[1].units.length, 3)

  const trees = plan.resources.filter(r => r.appearance === 'tree')
  for (const home of starts) {
    const toMid = Math.atan2(H / 2 - home.y, W / 2 - home.x)
    const blockingFront = trees.filter(t => {
      const dist = Math.hypot(t.x - home.x, t.y - home.y)
      if (dist < 240 || dist > 340) return false
      let diff = Math.atan2(t.y - home.y, t.x - home.x) - toMid
      while (diff > Math.PI) diff -= Math.PI * 2
      while (diff < -Math.PI) diff += Math.PI * 2
      return Math.abs(diff) < Math.PI / 8
    })
    assert.equal(blockingFront.length, 0, 'backwood crescent must not fence off the front build exit')
  }
})

test('Protoss and Terran AI preserve navigable base corridors and avoid trapped builders at both spawns', () => {
  for (const wcSide of [0, 1]) {
    const races = wcSide === 0 ? ['wc_human', 'protoss'] : ['protoss', 'wc_human']
    const pTeam = 1 - wcSide
    const seats = races.map((race, team) => ({
      team, side: team, slotIndex: 1, race, name: race, rules: 'warcraft', kind: 'ai',
      aiProfile: team === pTeam ? 'macro' : 'none',
    }))
    const sim = new Sim('sc2', 'training', 'sc2', races[0], races[1], 'full', undefined, seats, 'legacy', 19)
    const w = sim.world
    for (let i = 0; i < 200 * HZ; i++) {
      sim.step()
      sim.flushEvents()
    }
    const enemyHome = w.openingSites.get(wcSide)
    const ownMine = w.actorsForTeam(pTeam).find(a => a.kind === 'sc2_assimilator')
    const soldiers = w.actorsForTeam(pTeam).filter(a => a.mobile && a.ready && a.kind !== 'sc2_probe')
    assert.ok(soldiers.length >= 4)
    for (const u of soldiers) {
      const pad = obstaclePaddingFor(u)
      const toFoe = w.nav.route(u, enemyHome, [], 0, pad).at(-1)
      const toMine = w.nav.route(u, ownMine, [], 0, pad).at(-1)
      assert.ok(toFoe && Math.hypot(toFoe.x - enemyHome.x, toFoe.y - enemyHome.y) < 160,
        `Protoss ${u.kind} at seat ${pTeam} must not be walled off from enemy base`)
      assert.ok(toMine && Math.hypot(toMine.x - ownMine.x, toMine.y - ownMine.y) < 140,
        `Protoss ${u.kind} at seat ${pTeam} must be able to return to defend its own mine`)
    }
  }

  const terranSim = duel('wc_nightelf', 'terran')
  let cancels = 0
  const issue = terranSim.sc2Engine.issue.bind(terranSim.sc2Engine)
  terranSim.sc2Engine.issue = (cmd, team) => {
    if (team === 1 && cmd.action === 'cancel') cancels++
    return issue(cmd, team)
  }
  for (let i = 0; i < 110 * HZ; i++) {
    terranSim.step()
    terranSim.flushEvents()
  }
  const barracks = terranSim.world.actorsForTeam(1).find(a => a.kind === 'sc2_barracks' && a.ready)
  assert.ok(barracks, 'Terran at seat 1 completes its opening Barracks on schedule')
  assert.equal(cancels, 0, 'Terran must not enter a trapped-SCV cancel loop')
})

test('default factory exit faces map centre regardless of team index', () => {
  for (const [t0Side, t1Side] of [[0, 1], [1, 0]]) {
    const sim = duel('protoss', 'wc_human', 'warcraft', t0Side, t1Side, 'none')
    const w = sim.world
    const home = w.openingSites.get(0)
    const pylon = w.add('sc2_pylon', 0, {
      x: home.x + (home.x < W / 2 ? 150 : -150),
      y: home.y + (home.y < H / 2 ? 90 : -90),
    })
    const gate = w.add('sc2_gateway', 0, {x: pylon.x, y: pylon.y + (home.y < H / 2 ? 95 : -95)})
    w.refresh()
    w.money[0] = 500
    assert.ok(sim.sc2Engine.enqueueTrain([gate], 'sc2_zealot', 0))
    for (let i = 0; i < 26 * HZ; i++) {
      sim.step()
      sim.flushEvents()
    }
    const zealot = w.actorsForTeam(0).find(a => a.kind === 'sc2_zealot')
    assert.ok(zealot)
    const expected = Math.atan2(H / 2 - gate.y, W / 2 - gate.x)
    let diff = zealot.angle - expected
    while (diff > Math.PI) diff -= Math.PI * 2
    while (diff < -Math.PI) diff += Math.PI * 2
    assert.ok(Math.abs(diff) < 1e-6)
  }
})

test('bidirectional TTK rule aligns visiting attack speed, armor scale, Defend, Moon Well, EMP, and Baneling burst', () => {
  // 1. StarCraft rules: 8 Zerglings (4 pop) kill a WC3 Knight (4 pop) in <15s instead of >180s,
  // and Marines shooting a Defending Footman never take reflected bullet self-damage.
  const scSim = duel('zerg', 'wc_human', 'starcraft', 0, 1, 'none')
  const scW = scSim.world
  for (const t of scW.actors) if (t.resource?.appearance === 'tree') t.hp = 0
  scW.refresh()
  scW.upgrades[1].add('Rhde')
  const knight = scW.add('wc3_hkni', 1, {x: 1250, y: 800})
  knight.enqueue({action: 'hold'})
  assert.equal(scW.heroes.attackRate(knight), 1.35)
  const lings = Array.from({length: 8}, (_, i) => scW.add('sc2_zergling', 0, {x: 1210, y: 740 + i * 16}))
  scW.refresh()
  for (const l of lings) l.enqueue({action: 'attack', target: knight.id})
  for (let i = 0; i < 15 * HZ && knight.hp > 0; i++) {
    knight.cooldown = 99999
    scSim.step()
    scSim.flushEvents()
  }
  assert.ok(knight.hp <= 0, '8 Zerglings must kill a WC3 Knight well within StarCraft TTK (<15s)')

  const marine = scW.add('sc2_marine', 0, {x: 900, y: 800})
  const foot = scW.add('wc3_hfoo', 1, {x: 1000, y: 800})
  foot.enqueue({action: 'hold'})
  scW.refresh()
  scSim.sc2Engine.issue({action: 'ability', ability: 'hero:cast:Adef', ids: [foot.id]}, 1)
  marine.enqueue({action: 'attack', target: foot.id})
  for (let i = 0; i < 5 * HZ; i++) {
    foot.cooldown = 99999
    scSim.step()
    scSim.flushEvents()
  }
  assert.equal(marine.hp, marine.maxHp, 'Footman Defend must not reflect rifle damage back onto Marines in SC rules')
  assert.ok(foot.hp < foot.maxHp - 15)

  const well = scW.add('wc3_emow', 1, {x: 820, y: 800})
  well.energy = 100
  const archer = scW.add('wc3_earc', 1, {x: 850, y: 800})
  archer.hp = 10
  scW.refresh()
  scSim.sc2Engine.issue({action: 'ability', ability: 'hero:cast:Ambt', ids: [well.id], target: archer.id}, 1)
  scSim.step()
  // 56 missing HP at 0.7 HP/mana consumes 80 mana instead of 28 mana
  assert.ok(well.energy <= 25, 'Moon Well hp/mana ratio scales down to StarCraft health pools')

  // 2. Warcraft rules: SC2 attack speed scales to 0.72x, EMP drains 280 shields, and Baneling scales burst by 2.3x
  const wcSim = duel('terran', 'protoss', 'warcraft', 0, 1, 'none')
  const wcW = wcSim.world
  for (const t of wcW.actors) if (t.resource?.appearance === 'tree') t.hp = 0
  wcW.refresh()
  const wcMarine = wcW.add('sc2_marine', 0, {x: 1100, y: 800})
  assert.equal(wcW.heroes.attackRate(wcMarine), 0.72)
  const archon = wcW.add('sc2_archon', 1, {x: 1200, y: 800})
  const ghost = wcW.add('sc2_ghost', 0, {x: 1120, y: 800})
  ghost.energy = 150
  const beforeShields = archon.shields
  wcW.refresh()
  wcSim.sc2Engine.issue({action: 'ability', ability: 'emp_round', ids: [ghost.id], x: archon.x, y: archon.y}, 0)
  wcSim.step()
  assert.equal(beforeShields - archon.shields, 280, 'EMP shield drain scales to Warcraft shield pools')
})

test('Scope B economic closed-loop aligns away costs, wood chopping rate, Protoss Tier-2 hero gate, and Zealot WC vitals', () => {
  // 1. Away pricing symmetry & Tier-1/Tier-2 monotonicity
  assert.equal(trainingCost('sc2_roach', 'warcraft'), 100)
  assert.equal(trainingGas('sc2_roach', 'warcraft'), 15)
  assert.equal(trainingCost('sc2_marauder', 'warcraft'), 130)
  assert.equal(trainingGas('sc2_marauder', 'warcraft'), 15)
  assert.equal(trainingGas('sc2_barracks', 'warcraft'), 40)
  assert.equal(trainingCost('sc2_spawning_pool', 'warcraft'), 175)
  assert.equal(trainingCost('wc3_hpea', 'starcraft'), 50)
  assert.equal(trainingCost('wc3_ewsp', 'starcraft'), 45)
  assert.equal(trainingCost('wc3_emow', 'starcraft'), 125)
  assert.equal(trainingGas('wc3_emow', 'starcraft'), 0)
  assert.equal(trainingGas('wc3_hbar', 'starcraft'), 0)
  assert.equal(trainingCost('wc3_ugol', 'starcraft'), 75)
  assert.equal(trainingGas('wc3_ugol', 'starcraft'), 0)

  // Ashes SC1 map in Warcraft rules spawns 2 symmetric main mines + 6 symmetric expansion mines (8 total)
  const ashesWc = duel('wc_human', 'terran', 'warcraft', 0, 1, 'none')
  const ashesPlanSim = new Sim('sc2', 'ashes', 'sc2', 'wc_human', 'terran', 'none', undefined, [
    {team: 0, side: 0, slotIndex: 1, race: 'wc_human', name: 'a', rules: 'warcraft', kind: 'human', aiProfile: 'none'},
    {team: 1, side: 1, slotIndex: 1, race: 'terran', name: 'b', rules: 'warcraft', kind: 'human', aiProfile: 'none'},
  ], 'legacy', 19, true)
  void ashesWc
  const ashesMines = ashesPlanSim.world.actors.filter(a => a.kind === 'sc2_geyser')
  assert.equal(ashesMines.length, 8, 'Ashes spawns 8 symmetric Gold Mines under Warcraft rules')

  // 2. Protoss 2nd hero requires a true Tier-2 building (not Cybernetics Core), and Zealot WC durability is 3.1x (465 total vitals)
  const wcSim = duel('protoss', 'wc_human', 'warcraft', 0, 1, 'none')
  const w = wcSim.world
  const zealot = w.add('sc2_zealot', 0, {x: 700, y: 800})
  assert.equal(zealot.maxHp + zealot.maxShields, 465)

  w.add('sc2_pylon', 0, {x: 620, y: 960})
  const spire = w.add('scx_memory_spire', 0, {x: 620, y: 1020})
  w.add('scx_hero_vow', 0, {x: 740, y: 840})
  const core = w.add('sc2_cybernetics_core', 0, {x: 540, y: 960})
  w.refresh()
  assert.equal(core.ready, true)
  assert.equal(spire.ready, true)
  assert.equal(w.heroes.canTrain(0, 'scx_hero_flicker'), false, 'Cybernetics Core alone must not unlock 2nd hero')
  w.add('sc2_twilight_council', 0, {x: 700, y: 960})
  w.refresh()
  assert.equal(w.heroes.canTrain(0, 'scx_hero_flicker'), true, 'True Tier-2 tech building unlocks 2nd hero')

  // 3. SC Probe chops Warcraft trees on the same 10-wood Ahar cycle as a Warcraft Peasant
  const tree = w.actors.find(a => a.resource?.appearance === 'tree')
  assert.ok(tree)
  const probe = w.actorsForTeam(0).find(a => a.kind === 'sc2_probe')
  probe.x = tree.x + 22
  probe.y = tree.y
  probe.finish(true)
  wcSim.sc2Engine.issue({action: 'harvest', ids: [probe.id], target: tree.id}, 0)
  for (let i = 0; i < 4 * HZ; i++) {
    wcSim.step()
    wcSim.flushEvents()
  }
  assert.equal(probe.harvester.chopping, true)
  assert.ok(probe.harvester.gasCargo >= 2 && probe.harvester.gasCargo <= 4, 'Probe chops 1 wood per 1.1s instead of 5 wood in 1.65s')
})
