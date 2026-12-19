import type { Actor } from './actor.ts'
import { SC2_TERRAN_STATS, isSc2Kind, isSc2ProtossKind, isSc2WorkerKind, sc2RaceForKind } from '../units/sc2-terran.ts'
import { D, isGasExtractorKind, isInSc2PowerMatrix, type Entity, type Frame } from './shared.ts'
import { point, type World } from './world.ts'

/** Snapshot projection is the visibility and ownership boundary. Returned objects are detached. */
export class Observer {
  private armorOf(e: Actor, world: World): number | undefined {
    if (e.sc2Data) return world.sc2Data.armorOf(e)
    if (!isSc2Kind(e.kind)) return undefined
    const spec = SC2_TERRAN_STATS[e.kind]
    let arm = spec.armor
    const ups = (e.team === 0 || e.team === 1) ? world.upgrades[e.team] : undefined
    if (ups) {
      if (spec.armorGroup === 'infantry') {
        arm += (ups.has('infantry_armor_1') ? 1 : 0) + (ups.has('infantry_armor_2') ? 1 : 0) + (ups.has('infantry_armor_3') ? 1 : 0)
      } else if (spec.armorGroup === 'vehicle_ship') {
        arm += (ups.has('vehicle_plating_1') ? 1 : 0) + (ups.has('vehicle_plating_2') ? 1 : 0) + (ups.has('vehicle_plating_3') ? 1 : 0)
      } else if (spec.armorGroup === 'building' && ups.has('building_armor')) {
        arm += 2
      }
    }
    if (e.armorDebuffTicks > 0) arm -= 3
    return arm
  }

  private describe(e: Actor, team: number, world: World): Entity {
    const {id, kind, hp, angle, hullAngle, moving, build} = e
    const view: Entity = {
      id, kind, hp: Math.ceil(hp), angle, moving, cargo: e.harvester?.cargo, build,
      team: e.team, ...point(e), firing: e.flash > 0,
    }
    if (Math.abs(hullAngle - angle) > 1e-3) view.hullAngle = hullAngle
    if (world.scenario === 'sc2') {
      if (!e.started) view.started = false
      view.maxHp = e.maxHp
      if (e.maxShields > 0) {
        view.shields = Math.ceil(e.shields)
        view.maxShields = e.maxShields
      }
      if (
        isSc2ProtossKind(kind) &&
        SC2_TERRAN_STATS[kind].building &&
        kind !== 'sc2_nexus' && kind !== 'sc2_pylon' && kind !== 'sc2_assimilator'
      ) {
        view.powered = isInSc2PowerMatrix(e, world.actors, e.team)
      }
      if (e.harvester?.gasCargo) view.gasCargo = e.harvester.gasCargo
      if (e.harvester?.activelyWorking) view.gathering = true
      if (e.kind === 'sc2_geyser' || isGasExtractorKind(kind)) {
        view.reserve = e.geyserReserve
      }
      if (isGasExtractorKind(kind) && e.activeMinerId !== undefined) {
        view.activeGas = true
      }
      if (
        D[kind].building && e.started && build < 1 &&
        sc2RaceForKind(kind) === 'terran' &&
        kind !== 'sc2_tech_lab' && kind !== 'sc2_reactor'
      ) {
        const activeBuilder = e.builderId !== undefined ? world.find(e.builderId) : undefined
        const hasWelder = !!activeBuilder &&
          activeBuilder.order?.action === 'build' &&
          activeBuilder.order.target === e.id
        if (!hasWelder) view.halted = true
      }
      if (e.maxEnergy > 0) {
        view.energy = Math.floor(e.energy)
        view.maxEnergy = e.maxEnergy
      }
      const dataHints = world.sc2Data.describePresentation(e)
      if (dataHints) {
        view.firing = dataHints.firing
        view.armor = dataHints.armor
        if (dataHints.combatReady) view.combatReady = true
        if (dataHints.aimAir) view.aimAir = true
        if (dataHints.stimmed) view.stimmed = true
        if (dataHints.shielded) view.shielded = true
        if (dataHints.wireframeKey) view.wireframeKey = dataHints.wireframeKey
        if (Math.abs(dataHints.moveSpeedRatio - 1) > 0.02) {
          view.moveRate = Number(dataHints.moveSpeedRatio.toFixed(2))
        }
        if (Math.abs(dataHints.atkSpeedRatio - 1) > 0.02) {
          view.attackRate = Number(dataHints.atkSpeedRatio.toFixed(2))
        }
      } else {
        const arm = this.armorOf(e, world)
        if (arm !== undefined) view.armor = arm
        if (e.stimTicks > 0) view.stimmed = true
      }
      if (e.flying) view.flying = true
      if (e.cloaked || e.fieldCloakTicks > 0) view.cloaked = true
      if (e.burrowed) view.burrowed = true
      if ((e.cloaked || e.fieldCloakTicks > 0 || e.burrowed) && e.team !== team) view.detected = true
      if (e.spellAnim && e.spellTicks > 0) view.spell = e.spellAnim
      if (e.timedLifeMax > 0 && e.timedLifeTicks > 0) {
        view.lifeRatio = Math.max(0, Math.min(1, e.timedLifeTicks / e.timedLifeMax))
      }
      if (isSc2Kind(kind) && SC2_TERRAN_STATS[kind].cargoCap) {
        view.cargoCount = e.cargoIds.length
        view.cargoCap = SC2_TERRAN_STATS[kind].cargoCap
        if (e.team === team && e.cargoIds.length > 0) {
          view.passengers = e.cargoIds.map(cid => world.findAny(cid)?.kind).filter((k): k is Entity['kind'] => !!k)
        }
      }
      if (e.addonId !== undefined) view.addonId = e.addonId
      if (e.parentId !== undefined) view.parentId = e.parentId
      if (e.morphTarget && e.morphTotal > 0) {
        view.morphTarget = e.morphTarget
        view.morphProgress = Math.min(1, Math.max(0, 1 - e.morphTicks / e.morphTotal))
      }
      if (e.liberatorZone) view.liberatorZone = {...e.liberatorZone}
      if (e.tumorSpent) view.tumorSpent = true
      if (e.generatingCreep) view.generatingCreep = true
      if (e.uprooted) view.uprooted = true
    }
    if (e.firebat) {
      view.firebat = e.firebat.snapshot()
      view.firing = e.firebat.firing
    }
    if (e.team === team) {
      if (!e.started) view.started = false
      view.order = e.morphTarget ? 'morph' : (e.researchJob ? 'research' : (e.order?.action || 'idle'))
      view.target = e.focus ?? e.order?.target
      if (e.abilityCds.size > 0) {
        const cds: Record<string, number> = {}
        for (const [ab, ticks] of e.abilityCds) {
          if (ticks > 0) cds[ab] = Math.ceil(ticks / 20)
        }
        if (Object.keys(cds).length) view.cooldowns = cds
      }
      if (world.scenario === 'sc2' && e.ready && !e.flying) {
        if (isGasExtractorKind(kind)) {
          view.workers = world.actors.filter(w => w.team === team && w.hp > 0 && w.harvester?.mine === e.id).length
          view.workersMax = 3
        } else if (
          kind === 'sc2_command_center' || kind === 'sc2_orbital_command' || kind === 'sc2_planetary_fortress' ||
          kind === 'sc2_hatchery' || kind === 'sc2_lair' || kind === 'sc2_hive' ||
          kind === 'sc2_nexus'
        ) {
          const nearPatches = new Set(
            world.actors.filter(m => m.kind === 'sc2_mineral' && m.hp > 0 && (m.x - e.x) ** 2 + (m.y - e.y) ** 2 <= 420 ** 2).map(m => m.id),
          )
          view.workers = world.actors.filter(w => w.team === team && isSc2WorkerKind(w.kind) && w.hp > 0 && w.harvester?.mine !== undefined && nearPatches.has(w.harvester.mine)).length
          view.workersMax = Math.min(16, Math.max(8, nearPatches.size * 2))
        }
      }
      if (e.morphTarget && e.morphTotal > 0) {
        view.progress = Math.min(1, 1 - e.morphTicks / e.morphTotal)
      } else if (e.researchJob) {
        view.research = e.researchJob
        view.progress = e.researchProgress
      } else if (!e.mobile || e.factory) {
        view.progress = e.factory?.progress ?? 0
        const q = e.factory?.jobs.slice() ?? []
        if (e.factory?.reactorJob) {
          q.splice(1, 0, e.factory.reactorJob)
          view.reactorJob = e.factory.reactorJob
          view.reactorProgress = e.factory.reactorProgress
        }
        view.queue = q
        if (e.factory?.rally) view.rally = point(e.factory.rally)
      }
    }
    return view
  }

  frame(world: World, team: number): Frame {
    const coveredGeyserIds = new Set<number>()
    for (const a of world.actors) {
      if (a.hp <= 0 || (world.scenario === 'sc2' && !a.started) || !isGasExtractorKind(a.kind)) continue
      if (a.hostGeyserId !== undefined) {
        coveredGeyserIds.add(a.hostGeyserId)
      } else {
        for (const g of world.actors) {
          if (g.kind === 'sc2_geyser' && g.hp > 0 && (g.x - a.x) ** 2 + (g.y - a.y) ** 2 < 32 ** 2) {
            coveredGeyserIds.add(g.id)
          }
        }
      }
    }
    const entities: Entity[] = []
    for (const e of world.actors) {
      if (e.hp <= 0 || e.garrisonId !== undefined) continue
      if (world.scenario === 'sc2' && !e.started && e.team !== team) continue
      if (e.kind === 'sc2_geyser' && coveredGeyserIds.has(e.id)) continue
      if (e.team !== team && e.team !== 2) {
        if (!world.sees(team, e)) continue
        // Burrowed/cloaked enemies without detection remain hidden from targeting & snapshot!
        if ((e.cloaked || e.fieldCloakTicks > 0 || e.burrowed) && !world.isDetected(team, e)) continue
      }
      entities.push(this.describe(e, team, world))
    }
    const fx = world.events.filter(f => (f.team === team || world.sees(team, f)) &&
      (f.tx === undefined || world.sees(team, {x: f.tx, y: f.ty!})))
    const note = world.note
    world.events.length = 0
    world.note = undefined
    const base: Frame = {
      ...(world.map !== 'training' ? {map: world.map} : {}),
      tick: world.tick,
      entities,
      money: world.money[team],
      ...world.population(team),
      winner: world.winner,
      fx,
      note,
      kills: world.kills[team],
    }
    if (world.scenario === 'sc2') {
      base.gas = world.gas[team]
      base.upgrades = [...world.upgrades[team]]
      base.rosterMode = world.rosterMode
      base.playerRace = world.teamRaces[team === 1 ? 1 : 0]
      base.aiRace = world.teamRaces[team === 1 ? 0 : 1]
      if (world.sweeps.length) {
        base.sweeps = world.sweeps.map(s => ({x: s.x, y: s.y, r: s.r, team: s.team}))
      }
      const creepSnap = world.creep.projectForTeam(team, world.actors, world.sweeps)
      if (creepSnap) base.creep = creepSnap
    }
    return base
  }
}
