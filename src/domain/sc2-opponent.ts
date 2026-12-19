import type { Actor } from './actor.ts'
import { distance } from './path.ts'
import type { Sc2Engine } from './sc2-economy.ts'
import { D, HZ, isGasExtractorKind, mapLayout, mapSize, military, siteAllowed, type Kind, type Pos } from './shared.ts'
import type { World } from './world.ts'

export class Sc2Opponent {
  private waves = 0
  private nextWave = 85

  private findBuildPlot(world: World, anchor: Pos, kind: Kind, worker: Actor, maxDist = 420): Pos | undefined {
    const {width, height} = mapSize(world.map)
    const toCenter = Math.atan2(height / 2 - anchor.y, width / 2 - anchor.x)
    for (const dist of [130, 185, 245, 310, 380, maxDist]) {
      for (let step = 0; step < 14; step++) {
        const ang = toCenter + (step % 2 ? 1 : -1) * Math.ceil(step / 2) * 0.42
        const cand = {
          x: Math.round(anchor.x + Math.cos(ang) * dist),
          y: Math.round(anchor.y + Math.sin(ang) * dist),
        }
        if (distance(cand, worker) > 950) continue
        if (siteAllowed(kind, cand, world.actors, 1, world.map, world.creep)) return cand
      }
    }
    return undefined
  }

  think(world: World, engine: Sc2Engine): void {
    const race = world.teamRaces[1] ?? 'terran'
    if (race === 'zerg') {
      this.thinkZerg(world, engine)
    } else if (race === 'protoss') {
      this.thinkProtoss(world, engine)
    } else {
      this.thinkTerran(world, engine)
    }
  }

  private launchWaveIfReady(world: World, engine: Sc2Engine, own: readonly Actor[], t: number, abilityBeforePush?: string): void {
    const army = own.filter(military)
    if (t >= this.nextWave && army.length >= 6 + this.waves * 2) {
      const targetHome = mapLayout(world.map).homes[0]
      const wave = army.slice(0, Math.min(army.length, 7 + this.waves * 3))
      if (abilityBeforePush) {
        engine.issue({action: 'ability', ability: abilityBeforePush, ids: wave.map(u => u.id)}, 1)
      }
      engine.issue({action: 'advance', x: targetHome.x, y: targetHome.y, ids: wave.map(u => u.id)}, 1)
      this.waves++
      this.nextWave = t + Math.max(40, 68 - this.waves * 4)
    }
  }

  private maintainGas(world: World, engine: Sc2Engine, own: readonly Actor[], home: Actor, workers: readonly Actor[], extractorKind: Kind, t: number): void {
    const idleOrMining = workers.filter(s => s.order?.action !== 'build')
    const extractors = own.filter(e => e.kind === extractorKind)
    if (extractors.length < 2 && t >= 12 && world.money[1] >= D[extractorKind].cost && idleOrMining[0]) {
      const geyser = world.actors.find(
        g => g.kind === 'sc2_geyser' && g.hp > 0 && distance(g, home) < 380 &&
          !world.actors.some(r => isGasExtractorKind(r.kind) && r.hp > 0 && distance(r, g) < 32),
      )
      if (geyser) {
        engine.issue({action: 'build', kind: extractorKind, x: geyser.x, y: geyser.y, ids: [idleOrMining[0].id]}, 1)
      }
    }
    for (const ext of extractors) {
      if (!ext.ready || ext.geyserReserve <= 0) continue
      const assigned = world.actors.filter(
        s => s.team === 1 && s.hp > 0 && (s.garrisonId === ext.id || (s.order?.action === 'harvest' && s.order.target === ext.id)),
      ).length
      if (assigned < 3) {
        const spare = idleOrMining.find(s => s.order?.target !== ext.id && s.harvester?.mine !== ext.id)
        if (spare) engine.issue({action: 'harvest', target: ext.id, ids: [spare.id]}, 1)
      }
    }
  }

  private thinkZerg(world: World, engine: Sc2Engine): void {
    const t = Math.floor(world.tick / HZ)
    const own = world.actors.filter(e => e.team === 1 && e.hp > 0 && e.garrisonId === undefined)
    const hatches = own.filter(
      e => (e.kind === 'sc2_hatchery' || e.kind === 'sc2_lair' || e.kind === 'sc2_hive') && e.ready,
    )
    if (!hatches.length) return
    const home = hatches[0]
    const drones = own.filter(e => e.kind === 'sc2_drone')
    const availDrones = drones.filter(e => e.order?.action !== 'build')
    const {pop, cap} = world.population(1)

    // 1. Overlord supply
    const eggOverlords = own.some(e => e.kind === 'sc2_egg' && e.eggTarget === 'sc2_overlord')
    if (pop >= cap - 4 && cap < 200 && !eggOverlords && world.money[1] >= 100) {
      engine.issue({action: 'train', kind: 'sc2_overlord', ids: [home.id]}, 1)
    }

    // 2. Drones & Queen Spawn Larva
    const totalDrones = world.actors.filter(e => e.team === 1 && e.hp > 0 && e.kind === 'sc2_drone').length
    if (totalDrones < 15 && pop + 1 <= cap && world.money[1] >= 50 && t % 3 === 0) {
      engine.issue({action: 'train', kind: 'sc2_drone', ids: [home.id]}, 1)
    }
    const queens = own.filter(e => e.kind === 'sc2_queen' && e.ready)
    const tumors = own.filter(e => e.kind === 'sc2_creep_tumor')
    for (const q of queens) {
      if (q.energy >= 25 && home.injectTicks <= 0) {
        engine.issue({action: 'ability', ability: 'spawn_larva', target: home.id, ids: [q.id]}, 1)
      } else if (q.energy >= 50 && tumors.length < 6) {
        const {width, height} = mapSize(world.map)
        const dir = Math.atan2(height / 2 - home.y, width / 2 - home.x)
        const spot = {
          x: Math.round(home.x + Math.cos(dir) * 260),
          y: Math.round(home.y + Math.sin(dir) * 260),
        }
        if (world.creep.hasCreepAt(spot.x, spot.y) && world.nav.clear(spot, spot)) {
          engine.issue({action: 'ability', ability: 'build_creep_tumor', x: spot.x, y: spot.y, ids: [q.id]}, 1)
        }
      }
    }
    const activeTumor = tumors.find(tm => tm.ready && !tm.tumorSpent)
    if (activeTumor && tumors.length < 8) {
      const {width, height} = mapSize(world.map)
      const dir = Math.atan2(height / 2 - activeTumor.y, width / 2 - activeTumor.x)
      for (const dist of [270, 210, 150]) {
        const nextSpot = {
          x: Math.round(activeTumor.x + Math.cos(dir) * dist),
          y: Math.round(activeTumor.y + Math.sin(dir) * dist),
        }
        if (world.creep.hasCreepAt(nextSpot.x, nextSpot.y) && world.sees(1, nextSpot) && world.nav.clear(nextSpot, nextSpot)) {
          engine.issue({action: 'ability', ability: 'spread_creep_tumor', x: nextSpot.x, y: nextSpot.y, ids: [activeTumor.id]}, 1)
          break
        }
      }
    }

    // 3. Extractors
    this.maintainGas(world, engine, own, home, drones, 'sc2_extractor', t)

    // 4. Tech buildings: Roach Warren -> Lair -> Hydralisk Den -> Spire
    const hasRoachWarren = own.some(e => e.kind === 'sc2_roach_warren')
    if (!hasRoachWarren && t >= 24 && world.money[1] >= 150 && availDrones[0]) {
      const plot = this.findBuildPlot(world, home, 'sc2_roach_warren', availDrones[0], 290)
      if (plot) engine.issue({action: 'build', kind: 'sc2_roach_warren', x: plot.x, y: plot.y, ids: [availDrones[0].id]}, 1)
    }
    if (home.kind === 'sc2_hatchery' && !home.morphTarget && t >= 48 && world.money[1] >= 150 && world.gas[1] >= 100) {
      engine.issue({action: 'ability', ability: 'morph_lair', ids: [home.id]}, 1)
    }
    const hasLair = own.some(e => (e.kind === 'sc2_lair' || e.kind === 'sc2_hive') && e.ready)
    const hasHydraDen = own.some(e => e.kind === 'sc2_hydralisk_den')
    if (hasLair && !hasHydraDen && world.money[1] >= 100 && world.gas[1] >= 100 && availDrones[0]) {
      const plot = this.findBuildPlot(world, home, 'sc2_hydralisk_den', availDrones[0], 290)
      if (plot) engine.issue({action: 'build', kind: 'sc2_hydralisk_den', x: plot.x, y: plot.y, ids: [availDrones[0].id]}, 1)
    }
    const pool = own.find(e => e.kind === 'sc2_spawning_pool' && e.ready)
    if (pool && !world.upgrades[1].has('metabolic_boost') && world.money[1] >= 100 && world.gas[1] >= 100) {
      engine.issue({action: 'research', upgrade: 'metabolic_boost', ids: [pool.id]}, 1)
    }

    // 5. Morph Zerg army from Larvae
    const army = own.filter(military)
    if (army.length < 38 && pop + 2 <= cap) {
      const pick: Kind = (hasHydraDen && own.some(e => e.kind === 'sc2_hydralisk_den' && e.ready) && world.gas[1] >= 50 && t % 3 === 0)
        ? 'sc2_hydralisk'
        : (own.some(e => e.kind === 'sc2_roach_warren' && e.ready) && world.gas[1] >= 25 && t % 2 === 0)
          ? 'sc2_roach'
          : 'sc2_zergling'
      if (world.money[1] >= D[pick].cost) {
        engine.issue({action: 'train', kind: pick, ids: [home.id]}, 1)
      }
    }

    // Morph a couple Roaches into Ravagers when gas is plentiful
    const roaches = own.filter(e => e.kind === 'sc2_roach' && e.ready && !e.morphTarget)
    if (roaches[0] && own.filter(e => e.kind === 'sc2_ravager').length < 3 && world.money[1] >= 75 && world.gas[1] >= 125) {
      engine.issue({action: 'ability', ability: 'morph_ravager', ids: [roaches[0].id]}, 1)
    }

    this.launchWaveIfReady(world, engine, own, t)
  }

  private thinkProtoss(world: World, engine: Sc2Engine): void {
    const t = Math.floor(world.tick / HZ)
    const own = world.actors.filter(e => e.team === 1 && e.hp > 0 && e.garrisonId === undefined)
    const nexuses = own.filter(e => e.kind === 'sc2_nexus' && e.ready)
    if (!nexuses.length) return
    const home = nexuses[0]
    const probes = own.filter(e => e.kind === 'sc2_probe')
    const availProbes = probes.filter(e => e.order?.action !== 'build')
    const {pop, cap} = world.population(1)

    // 1. Probes & Chrono Boost
    const totalProbes = world.actors.filter(e => e.team === 1 && e.hp > 0 && e.kind === 'sc2_probe').length
    if (totalProbes < 16 && home.factory && home.factory.jobs.length === 0 && pop + 1 <= cap && world.money[1] >= 50) {
      engine.issue({action: 'train', kind: 'sc2_probe', ids: [home.id]}, 1)
    }

    // 2. Pylons for supply & power matrix
    const pylons = own.filter(e => e.kind === 'sc2_pylon')
    const pylonsBuilding = pylons.some(e => !e.ready)
    if ((pop >= cap - 4 || pylons.length < 2) && cap < 200 && !pylonsBuilding && world.money[1] >= 100 && availProbes[0]) {
      const plot = this.findBuildPlot(world, home, 'sc2_pylon', availProbes[0])
      if (plot) engine.issue({action: 'build', kind: 'sc2_pylon', x: plot.x, y: plot.y, ids: [availProbes[0].id]}, 1)
    }

    // 3. Assimilators
    this.maintainGas(world, engine, own, home, probes, 'sc2_assimilator', t)

    // 4. Tech tree: Cybernetics Core -> 2nd Gateway -> Robotics Facility -> Twilight Council
    const readyPylon = pylons.find(p => p.ready) ?? home
    const cyberCores = own.filter(e => e.kind === 'sc2_cybernetics_core')
    if (!cyberCores.length && t >= 18 && world.money[1] >= 150 && availProbes[0]) {
      const plot = this.findBuildPlot(world, readyPylon, 'sc2_cybernetics_core', availProbes[0], 190)
      if (plot) engine.issue({action: 'build', kind: 'sc2_cybernetics_core', x: plot.x, y: plot.y, ids: [availProbes[0].id]}, 1)
    }
    const gateways = own.filter(e => e.kind === 'sc2_gateway' || e.kind === 'sc2_warpgate')
    if (gateways.length < 2 && t >= 35 && world.money[1] >= 150 && availProbes[0]) {
      const plot = this.findBuildPlot(world, readyPylon, 'sc2_gateway', availProbes[0], 190)
      if (plot) engine.issue({action: 'build', kind: 'sc2_gateway', x: plot.x, y: plot.y, ids: [availProbes[0].id]}, 1)
    }
    const robos = own.filter(e => e.kind === 'sc2_robotics_facility')
    if (cyberCores.some(c => c.ready) && !robos.length && t >= 55 && world.money[1] >= 200 && world.gas[1] >= 100 && availProbes[0]) {
      const plot = this.findBuildPlot(world, readyPylon, 'sc2_robotics_facility', availProbes[0], 190)
      if (plot) engine.issue({action: 'build', kind: 'sc2_robotics_facility', x: plot.x, y: plot.y, ids: [availProbes[0].id]}, 1)
    }
    const twilights = own.filter(e => e.kind === 'sc2_twilight_council')
    if (cyberCores.some(c => c.ready) && !twilights.length && t >= 75 && world.money[1] >= 150 && world.gas[1] >= 100 && availProbes[0]) {
      const plot = this.findBuildPlot(world, readyPylon, 'sc2_twilight_council', availProbes[0], 190)
      if (plot) engine.issue({action: 'build', kind: 'sc2_twilight_council', x: plot.x, y: plot.y, ids: [availProbes[0].id]}, 1)
    }
    if (twilights[0]?.ready && !world.upgrades[1].has('charge') && world.money[1] >= 100 && world.gas[1] >= 100) {
      engine.issue({action: 'research', upgrade: 'charge', ids: [twilights[0].id]}, 1)
    }

    // Chrono Boost busy production/tech facility
    if (home.energy >= 50) {
      const busy = [...robos, ...gateways].find(b => b.ready && b.chronoTicks <= 0 && (b.factory?.jobs.length ?? 0) > 0)
      if (busy) engine.issue({action: 'ability', ability: 'chrono_boost', target: busy.id, ids: [home.id]}, 1)
    }

    // 5. Train Protoss combined-arms army (Zealot, Stalker, Adept, Immortal)
    const army = own.filter(military)
    if (army.length < 32) {
      const hasCyber = cyberCores.some(c => c.ready)
      for (const gw of gateways) {
        if (gw.ready && gw.factory && gw.factory.jobs.length < 2) {
          const pick: Kind = (hasCyber && world.gas[1] >= 50 && t % 2 === 0)
            ? 'sc2_stalker'
            : (hasCyber && world.gas[1] >= 25 && t % 3 === 0)
              ? 'sc2_adept'
              : 'sc2_zealot'
          if (world.money[1] >= D[pick].cost) {
            engine.issue({action: 'train', kind: pick, ids: [gw.id]}, 1)
          }
        }
      }
      for (const rb of robos) {
        if (rb.ready && rb.factory && rb.factory.jobs.length === 0 && world.money[1] >= 250 && world.gas[1] >= 100) {
          engine.issue({action: 'train', kind: 'sc2_immortal', ids: [rb.id]}, 1)
        }
      }
    }

    this.launchWaveIfReady(world, engine, own, t)
  }

  private thinkTerran(world: World, engine: Sc2Engine): void {
    const t = Math.floor(world.tick / HZ)
    const own = world.actors.filter(e => e.team === 1 && e.hp > 0 && e.garrisonId === undefined)
    const townHalls = own.filter(
      e => (e.kind === 'sc2_command_center' || e.kind === 'sc2_orbital_command' || e.kind === 'sc2_planetary_fortress') && e.ready,
    )
    if (!townHalls.length) return
    const home = townHalls[0]
    const scvs = own.filter(e => e.kind === 'sc2_scv')
    const idleOrMiningScvs = scvs.filter(e => e.order?.action !== 'build')
    const {pop, cap} = world.population(1)

    const totalScvs = world.actors.filter(e => e.team === 1 && e.hp > 0 && e.kind === 'sc2_scv').length
    if (totalScvs < 16 && home.factory && home.factory.jobs.length === 0 && pop + 1 <= cap && world.money[1] >= 50) {
      engine.issue({action: 'train', kind: 'sc2_scv', ids: [home.id]}, 1)
    }

    const haltedSite = own.find(
      b => D[b.kind].building && b.started && !b.ready &&
        b.kind !== 'sc2_tech_lab' && b.kind !== 'sc2_reactor' &&
        (b.builderId === undefined || !world.find(b.builderId)),
    )
    if (haltedSite && idleOrMiningScvs[0]) {
      engine.issue({action: 'harvest', target: haltedSite.id, ids: [idleOrMiningScvs[0].id]}, 1)
    }

    const depotsBuilding = own.some(e => e.kind === 'sc2_supply_depot' && !e.ready)
    if (pop >= cap - 4 && cap < 200 && !depotsBuilding && world.money[1] >= 100 && idleOrMiningScvs[0]) {
      const plot = this.findBuildPlot(world, home, 'sc2_supply_depot', idleOrMiningScvs[0])
      if (plot) engine.issue({action: 'build', kind: 'sc2_supply_depot', x: plot.x, y: plot.y, ids: [idleOrMiningScvs[0].id]}, 1)
    }

    this.maintainGas(world, engine, own, home, scvs, 'sc2_refinery', t)

    const barracks = own.filter(e => e.kind === 'sc2_barracks' && e.ready)
    if (home.kind === 'sc2_command_center' && !home.morphTarget && barracks.length > 0 && t >= 35 && world.money[1] >= 200) {
      engine.issue({action: 'ability', ability: 'morph_orbital', ids: [home.id]}, 1)
    }
    if (home.kind === 'sc2_orbital_command' && home.energy >= 50) {
      const nearMin = world.actors.find(m => m.kind === 'sc2_mineral' && m.hp > 0 && distance(m, home) < 360)
      if (nearMin) engine.issue({action: 'ability', ability: 'calldown_mule', x: nearMin.x, y: nearMin.y, ids: [home.id]}, 1)
    }

    for (const rax of barracks) {
      if (!rax.addonId && world.money[1] >= 50 && world.gas[1] >= 25 && t >= 25) {
        engine.issue({action: 'ability', ability: 'build_tech_lab', ids: [rax.id]}, 1)
      }
    }
    const factories = own.filter(e => e.kind === 'sc2_factory')
    if (barracks.length > 0 && factories.length === 0 && t >= 45 && world.money[1] >= 150 && world.gas[1] >= 100 && idleOrMiningScvs[0]) {
      const plot = this.findBuildPlot(world, home, 'sc2_factory', idleOrMiningScvs[0])
      if (plot) engine.issue({action: 'build', kind: 'sc2_factory', x: plot.x, y: plot.y, ids: [idleOrMiningScvs[0].id]}, 1)
    }
    for (const fac of factories) {
      if (fac.ready && !fac.addonId && world.money[1] >= 50 && world.gas[1] >= 25) {
        engine.issue({action: 'ability', ability: 'build_tech_lab', ids: [fac.id]}, 1)
      }
    }
    const starports = own.filter(e => e.kind === 'sc2_starport')
    if (factories.some(f => f.ready) && starports.length === 0 && t >= 85 && world.money[1] >= 150 && world.gas[1] >= 100 && idleOrMiningScvs[0]) {
      const plot = this.findBuildPlot(world, home, 'sc2_starport', idleOrMiningScvs[0])
      if (plot) engine.issue({action: 'build', kind: 'sc2_starport', x: plot.x, y: plot.y, ids: [idleOrMiningScvs[0].id]}, 1)
    }

    if (!world.upgrades[1].has('stimpack') && barracks[0] && world.money[1] >= 150 && world.gas[1] >= 100) {
      engine.issue({action: 'research', upgrade: 'stimpack', ids: [barracks[0].id]}, 1)
    } else if (!world.upgrades[1].has('combat_shield') && barracks[0] && world.money[1] >= 150 && world.gas[1] >= 100) {
      engine.issue({action: 'research', upgrade: 'combat_shield', ids: [barracks[0].id]}, 1)
    }

    const army = own.filter(military)
    if (army.length < 34) {
      for (const rax of barracks) {
        if (rax.factory && rax.factory.jobs.length < 2) {
          const fbKind: Kind = world.rosterMode === 'custom' ? 'firebat' : 'sc2_firebat'
          const pick: Kind = (t % 5 === 0 && world.gas[1] >= 25)
            ? 'sc2_marauder'
            : (t % 4 === 0 && world.gas[1] >= 25)
              ? fbKind
              : 'sc2_marine'
          if (world.money[1] >= D[pick].cost) {
            engine.issue({action: 'train', kind: pick, ids: [rax.id]}, 1)
          }
        }
      }
      for (const fac of factories) {
        if (fac.ready && fac.factory && fac.factory.jobs.length === 0) {
          const pick: Kind = world.gas[1] >= 125 ? 'sc2_siege_tank' : 'sc2_hellion'
          if (world.money[1] >= D[pick].cost) {
            engine.issue({action: 'train', kind: pick, ids: [fac.id]}, 1)
          }
        }
      }
      for (const sp of starports) {
        if (sp.ready && sp.factory && sp.factory.jobs.length === 0 && world.money[1] >= 150 && world.gas[1] >= 100) {
          const pick: Kind = own.some(u => u.kind === 'sc2_medivac') ? 'sc2_viking_fighter' : 'sc2_medivac'
          engine.issue({action: 'train', kind: pick, ids: [sp.id]}, 1)
        }
      }
    }

    this.launchWaveIfReady(world, engine, own, t, world.upgrades[1].has('stimpack') ? 'stimpack' : undefined)
  }
}
