import assert from 'node:assert/strict'
import test from 'node:test'
import { Sim } from '../src/domain/sim.ts'
import { D, HZ, isGasExtractorKind, mapLayout } from '../src/domain/shared.ts'
import { distance } from '../src/domain/path.ts'

function pointToSegmentDist(p, a, b) {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len2 = dx * dx + dy * dy
  if (len2 <= 1) return Math.hypot(p.x - a.x, p.y - a.y)
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2))
  return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t))
}

function isTownHallKind(kind) {
  return kind === 'sc2_command_center' || kind === 'sc2_orbital_command' || kind === 'sc2_planetary_fortress' ||
    kind === 'sc2_hatchery' || kind === 'sc2_lair' || kind === 'sc2_hive' ||
    kind === 'sc2_nexus'
}

for (const aiRace of ['terran', 'protoss', 'zerg']) {
  test(`SC2 ${aiRace} AI builds SimCity-spaced structures without blocking mining corridors or base exits`, () => {
    const sim = new Sim('sc2', 'storm', 'sc2', 'terran', aiRace)
    sim.world.money[1] = 4000
    sim.world.gas[1] = 2500

    // Advance 95s so AI constructs supply, gas extractors, multiple production facilities, add-ons, and tech structures
    for (let tick = 0; tick < 95 * HZ; tick++) {
      sim.world.money[1] = Math.max(sim.world.money[1], 2500)
      sim.world.gas[1] = Math.max(sim.world.gas[1], 1500)
      sim.step()
    }

    const aiBuildings = sim.world.actors.filter(
      a => a.team === 1 && a.hp > 0 && !a.flying && D[a.kind].building && a.kind !== 'sc2_creep_tumor',
    )
    const nonBaseNonGas = aiBuildings.filter(b => !isTownHallKind(b.kind) && !isGasExtractorKind(b.kind))
    assert.ok(nonBaseNonGas.length >= 4, `expected ${aiRace} AI to construct >= 4 base structures, got ${nonBaseNonGas.length}`)

    const townHalls = aiBuildings.filter(b => isTownHallKind(b.kind))
    assert.ok(townHalls.length >= 1)
    const home = townHalls[0]

    // 1. Every pair of non-addon-parent AI structures maintains walkable street clearance (>= 44 wu edge-to-edge)
    for (let i = 0; i < aiBuildings.length; i++) {
      for (let j = i + 1; j < aiBuildings.length; j++) {
        const a = aiBuildings[i]
        const b = aiBuildings[j]
        if (a.parentId === b.id || b.parentId === a.id || a.addonId === b.id || b.addonId === a.id) continue
        if (isGasExtractorKind(a.kind) && isGasExtractorKind(b.kind)) continue
        const edgeGap = distance(a, b) - D[a.kind].r - D[b.kind].r
        const minExpected = (isTownHallKind(a.kind) || isTownHallKind(b.kind)) && !isGasExtractorKind(a.kind) && !isGasExtractorKind(b.kind)
          ? 58
          : 44
        assert.ok(
          edgeGap >= minExpected,
          `${aiRace} placed ${a.kind} and ${b.kind} too densely (edge gap ${edgeGap.toFixed(1)} < ${minExpected})`,
        )
      }
    }

    // 2. No non-extractor structure encroaches on home's mineral or refinery harvesting corridors
    const homeResources = sim.world.actors.filter(
      r => r.hp > 0 && (r.kind === 'sc2_mineral' || r.kind === 'sc2_geyser' || isGasExtractorKind(r.kind)) &&
        distance(home, r) <= 560,
    )
    for (const b of nonBaseNonGas) {
      for (const res of homeResources) {
        const segDist = pointToSegmentDist(b, home, res)
        assert.ok(
          segDist >= D[b.kind].r + 52,
          `${aiRace} structure ${b.kind} encroached on ${res.kind} mining corridor (dist ${segDist.toFixed(1)})`,
        )
      }
    }

    // 3. Authoritative ground path from home perimeter still reaches enemy base AND every local extractor/mineral dock
    const enemyStart = mapLayout(sim.world.map).homes[0]
    const outAng = Math.atan2(enemyStart.y - home.y, enemyStart.x - home.x)
    const hub = {
      x: Math.round(home.x + Math.cos(outAng) * (D[home.kind].r + 36)),
      y: Math.round(home.y + Math.sin(outAng) * (D[home.kind].r + 36)),
    }
    const exitRoute = sim.world.nav.route(hub, enemyStart)
    const exitEnd = exitRoute[exitRoute.length - 1]
    assert.ok(exitEnd && distance(exitEnd, enemyStart) <= 96, `${aiRace} AI walled off its own ground exit route`)

    for (const ext of aiBuildings.filter(b => isGasExtractorKind(b.kind) && distance(home, b) <= 560)) {
      const toHome = Math.atan2(home.y - ext.y, home.x - ext.x)
      const dock = {
        x: Math.round(ext.x + Math.cos(toHome) * (D[ext.kind].r + 28)),
        y: Math.round(ext.y + Math.sin(toHome) * (D[ext.kind].r + 28)),
      }
      const gasRoute = sim.world.nav.route(hub, dock)
      const gasEnd = gasRoute[gasRoute.length - 1]
      assert.ok(gasEnd && distance(gasEnd, dock) <= 36, `${aiRace} AI blocked its own gas extractor worker route`)
    }
  })
}
