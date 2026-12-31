import { detAtan2, detCos, detHypot, detSin } from '../units/det-math.ts'
import type { Actor } from './actor.ts'
import type { Movement } from './movement.ts'
import { orderHeal, stepMedic } from './medic.ts'
import { patrolCenter } from './order-path.ts'
import { orderGhostPost, stepGhostPost } from './ghost.ts'
import { distance } from './path.ts'
import { obstaclePaddingFor } from './sc2-data/physics.ts'
import { tryStartImmortalBarrier } from './sc2-data/effects.ts'
import { canMedivacHealTarget } from './sc2-combat.ts'
import { DT_GAME } from './sc2-data/state.ts'
import { CARRIER_HANGAR, isSc2AutocastId, sc2AutocastEnabled, sc2HasAmbushBurrow, supportsSc2Autocast } from '../units/sc2-autocast.ts'
import { sc2Reach, sc2Destination, sc2EffectRadius, SC2_MINE_TRIGGER, SC2_TUMOR_CLEARANCE, sc2WithinCastRange } from './sc2-targeting.ts'
import { groupPushYaw } from '../units/firebat.ts'
import { ANVIL } from '../units/anvil.ts'
import { MISSILE_PODS } from '../units/missile-pods.ts'
import {
  D, GM_TECH_ABILITIES, GM_UPGRADE_CHAINS, HZ, MEDIC, canRepairKind, findOpenGeyser, footprintTouchesSc2Creep, hasRelief, isCombatTeam, isGasExtractorKind, isInSc2PowerMatrix, isOnSc2Creep,
  gmAllowsUpgrade, mapLayout, mapSize, siteAllowed, stormRegion,
  type Command, type Kind, type Pos, type Sc2Race,
} from './shared.ts'
import {
  SC2_ABILITIES, SC2_SCALE, SC2_TERRAN_STATS, SC2_UPGRADES,
  isSc2Kind, isSc2ProtossKind, isSc2WorkerKind, isSc2ZergKind,
  sc2PrereqMet, sc2RaceForKind, sc2ResearchList, sc2TrainList,
  type Sc2TerranKind,
} from '../units/sc2-terran.ts'
import { point, type World } from './world.ts'

const ADDON_DX = 84
const ADDON_DY = 14
const BURROW_UP_RANGE: Readonly<Record<string, number>> = {sc2_baneling: 1, sc2_hydralisk: 5, sc2_queen: 5}

function cargoSize(kind: Kind): number {
  if (isSc2Kind(kind)) return SC2_TERRAN_STATS[kind].cargoSize ?? 1
  return kind === 'medic' ? 1 : 2
}

function isTownHall(kind: Kind): boolean {
  return kind === 'sc2_command_center' || kind === 'sc2_orbital_command' || kind === 'sc2_planetary_fortress' ||
    kind === 'sc2_hatchery' || kind === 'sc2_lair' || kind === 'sc2_hive' ||
    kind === 'sc2_nexus'
}

export interface ActiveHazardZone {
  readonly kind: 'psi_storm' | 'corrosive_bile' | 'purification_nova' | 'blinding_cloud'
  readonly team: number
  readonly x: number
  readonly y: number
  readonly r: number
  ticksLeft: number
  readonly totalTicks: number
}

export class Sc2Engine {
  readonly world: World
  readonly movement: Movement
  private readonly zones: ActiveHazardZone[] = []

  get hazardZones(): readonly Readonly<ActiveHazardZone>[] { return this.zones }

  constructor(world: World, movement: Movement) {
    this.world = world
    this.movement = movement
  }

  private setAmbushBurrow(e: Actor, burrowed: boolean): void {
    e.burrowed = burrowed
    e.focus = undefined
    e.sc2Data?.cancelWeaponSwing()
    e.route.reset()
    e.spellAnim = burrowed ? 'Burrow' : 'Unburrow'
    e.spellTicks = Math.round(0.7 * HZ)
    if (!burrowed) this.world.nav.constrain(e, obstaclePaddingFor(e))
    this.world.emitAbility(burrowed ? 'burrow_down' : 'burrow_up', 'ready', e, undefined, 'impact', burrowed ? 'burrow_down' : 'burrow_up')
  }

  private startInterceptor(e: Actor): boolean {
    const w = this.world
    const {initial, capacity, minerals, gameSeconds} = CARRIER_HANGAR
    if (
      e.interceptorBuildTicks ||
      (e.interceptorStock ?? initial) + e.interceptorIds.filter(id => w.find(id)).length >= capacity ||
      w.money[e.team] < minerals
    ) return false
    w.money[e.team] -= minerals
    e.interceptorBuildTicks = Math.ceil(gameSeconds / DT_GAME)
    return true
  }

  private stepSc2Autocast(e: Actor): void {
    const w = this.world
    if (!e.ready || w.defeatedTeams.has(e.team)) return
    if (e.kind === 'sc2_carrier') {
      if (e.interceptorBuildTicks > 0 && --e.interceptorBuildTicks === 0) {
        e.interceptorStock = (e.interceptorStock ?? CARRIER_HANGAR.initial) + 1
      }
      if (sc2AutocastEnabled(e, 'build_interceptors')) this.startInterceptor(e)
    }
    if ((w.tick + e.id) % (HZ / 4)) return
    if (
      (e.kind === 'sc2_scv' || e.kind === 'sc2_mule') &&
      sc2AutocastEnabled(e, 'repair_target') &&
      (!e.order || e.order.action === 'hold')
    ) {
      const target = w.actors.filter(
        a => a !== e && a.ready && a.hp < a.maxHp &&
          a.garrisonId === undefined && !a.hidden && w.isAlly(a.team, e.team) && canRepairKind(e.kind, a.kind) &&
          distance(e, a) - D[a.kind].r <= 7 * SC2_SCALE && w.sees(e.team, a),
      ).sort((a, b) => distance(a, e) - distance(b, e) || a.id - b.id)[0]
      if (target) {
        e.finish(true)
        e.enqueue({action: 'repair', ability: 'sc2:auto:repair_target', target: target.id})
      }
    }
    if (
      e.kind === 'sc2_cyclone' && sc2AutocastEnabled(e, 'lock_on') && !e.lockTicks &&
      !e.abilityCds.has('lock_on') && e.order?.action !== 'move'
    ) {
      const spec = SC2_ABILITIES.lock_on
      const ordered = e.order?.action === 'attack' ? w.find(e.order.target) : undefined
      const target = (ordered ? [ordered] : w.actors).filter(
        a => w.isEnemy(e.team, a.team) && a.ready && a.kind !== 'sc2_mineral' && a.kind !== 'sc2_geyser' && a.kind !== 'ore' &&
          a.kind !== 'sc2_interceptor' && a.kind !== 'sc2_larva' && a.kind !== 'sc2_broodling' &&
          (!D[a.kind].building || D[a.kind].damage > 0) &&
          sc2WithinCastRange(e, spec.id, spec.range, a, a) && w.canTarget(e.team, a),
      ).sort((a, b) => distance(a, e) - distance(b, e) || a.id - b.id)[0]
      if (target) this.useAbility([e], spec.id, undefined, target.id, e.team)
    }
    if (e.burrowed && sc2HasAmbushBurrow(e.kind) && sc2AutocastEnabled(e, 'burrow_up')) {
      const range = BURROW_UP_RANGE[e.kind] ?? 2
      const broadSearch = e.kind === 'sc2_hydralisk' || e.kind === 'sc2_queen'
      if (
        w.actors.some(
          a => w.isEnemy(e.team, a.team) && a.kind !== 'sc2_mineral' && a.kind !== 'sc2_geyser' && a.kind !== 'ore' &&
            (broadSearch || (!a.flying && !D[a.kind].building)) &&
            distance(e, a) - D[a.kind].r <= range * SC2_SCALE && w.canTarget(e.team, a),
        )
      ) {
        this.setAmbushBurrow(e, false)
      }
    }
  }

  private fail(team: number, message: string): false {
    if (this.world.humanTeams.has(team)) this.world.setNote(team, message)
    return false
  }

  private ownedReadyKinds(team: number): Set<string> {
    const s = new Set<string>()
    for (const e of this.world.actors) {
      if (e.team === team && e.hp > 0 && e.ready) s.add(e.kind)
    }
    return s
  }

  private addonOf(building: Actor): Actor | undefined {
    if (building.addonId === undefined) return undefined
    const a = this.world.find(building.addonId)
    if (!a || a.parentId !== building.id) {
      building.addonId = undefined
      return undefined
    }
    return a
  }

  private hasReadyTechLab(building: Actor): boolean {
    const a = this.addonOf(building)
    return !!a && a.kind === 'sc2_tech_lab' && a.ready
  }

  private hasReadyReactor(building: Actor): boolean {
    const a = this.addonOf(building)
    return !!a && a.kind === 'sc2_reactor' && a.ready
  }

  // --- Match Setup across all 4 maps ---
  setupMatch(_enemyAutoHarvest = true): void {
    const w = this.world
    const layout = mapLayout(w.map)
    for (const t of w.activeTeams) {
      w.money[t] = 400
      w.gas[t] = 150
    }

    const minerals = layout.ores.map(p => w.add('sc2_mineral', 2, p))
    const starts = layout.starts.length >= 2
      ? layout.starts
      : layout.homes.map((p, i) => ({x: p.x, y: p.y, team: i}))

    // Place Vespene Geysers: use map vents on surveyed maps, or flank each base's mineral line on built-in maps
    const relief = hasRelief(w.map) ? stormRegion(w.map) : undefined
    if (relief && relief.vents.length > 0) {
      for (const v of relief.vents) w.add('sc2_geyser', 2, v)
    } else {
      const placedGeysers: Pos[] = []
      const {width, height} = mapSize(w.map)
      for (const s of starts) {
        const nearOres = minerals
          .filter(m => distance(m, s) < 420)
          .sort((a, b) => detAtan2(a.y - s.y, a.x - s.x) - detAtan2(b.y - s.y, b.x - s.x))
        if (!nearOres.length) continue
        const meanAngle = detAtan2(
          nearOres.reduce((acc, m) => acc + (m.y - s.y), 0) / nearOres.length,
          nearOres.reduce((acc, m) => acc + (m.x - s.x), 0) / nearOres.length,
        )
        for (const sign of [-1, 1]) {
          for (const spread of [1.05, 1.25, 0.85, 1.48, 1.7, 1.95]) {
            const ang = meanAngle + sign * spread
            const cand = {x: Math.round(s.x + detCos(ang) * 230), y: Math.round(s.y + detSin(ang) * 230)}
            if (cand.x < 96 || cand.y < 96 || cand.x > width - 96 || cand.y > height - 96) continue
            if (hasRelief(w.map) && !stormRegion(w.map).buildable(cand, 56)) continue
            if (w.map === 'coastal' && !w.nav.clear(cand, cand)) continue
            if (layout.rocks.some(rk => distance(rk, cand) < rk.r + 58)) continue
            if (minerals.some(m => distance(m, cand) < 74)) continue
            if (placedGeysers.some(g => distance(g, cand) < 110)) continue
            placedGeysers.push(cand)
            w.add('sc2_geyser', 2, cand)
            break
          }
        }
      }
    }

    const assigned = this.allocateSeatStarts(starts, layout.homes)
    this.spawnTeamStarts(
      assigned,
      minerals,
      new Set(w.multiSeat && w.seats.length > 0 ? w.activeTeams : [0, 1]),
      () => false,
    )
  }

  /** Allocate exactly one map start location per participating player seat (matching Versus Lobby preview). */
  private allocateSeatStarts(
    starts: ReadonlyArray<{x: number; y: number; team: number}>,
    homes: readonly Pos[],
  ): Array<{x: number; y: number; team: number; origIdx?: number}> {
    const w = this.world
    const indexed = starts.map((s, origIdx) => ({...s, origIdx}))
    const seatOrder: Array<{team: number; side: 0 | 1; slotIndex: number}> =
      w.multiSeat && w.seats.length > 0
        ? w.seats.map(s => ({team: s.team, side: s.side, slotIndex: s.slotIndex}))
        : [
            {team: 0, side: 0, slotIndex: 1},
            {team: 1, side: 1, slotIndex: 1},
          ]
    const bySide = ([0, 1] as const).map(side =>
      seatOrder.filter(s => s.side === side).sort((a, b) => a.slotIndex - b.slotIndex),
    )
    const remaining = indexed.slice()
    const assigned: Array<{x: number; y: number; team: number; origIdx?: number}> = []
    const rounds = Math.max(bySide[0].length, bySide[1].length)
    for (let n = 0; n < rounds; n++) {
      for (const side of [0, 1] as const) {
        const seat = bySide[side][n]
        if (!seat) continue
        if (remaining.length > 0) {
          const anchor = homes[side] ?? starts.find(s => s.team === side) ?? starts[side] ?? starts[0]
          let bestIdx = 0
          let bestDist2 = Infinity
          for (let i = 0; i < remaining.length; i++) {
            const p = remaining[i]
            const d2 = (p.x - anchor.x) ** 2 + (p.y - anchor.y) ** 2
            if (d2 < bestDist2) {
              bestDist2 = d2
              bestIdx = i
            }
          }
          const picked = remaining.splice(bestIdx, 1)[0]
          assigned.push({x: picked.x, y: picked.y, team: seat.team, origIdx: picked.origIdx})
        } else {
          const anchor = homes[side] ?? starts.find(s => s.team === side) ?? starts[0] ?? {x: 600, y: 600}
          const idx = assigned.length
          const ang = idx * 1.35
          const {width, height} = mapSize(w.map)
          assigned.push({
            x: Math.max(180, Math.min(width - 180, Math.round(anchor.x + detCos(ang) * 260))),
            y: Math.max(180, Math.min(height - 180, Math.round(anchor.y + detSin(ang) * 260))),
            team: seat.team,
          })
        }
      }
    }
    return assigned
  }

  /** Replace Team 1's camp with the requested race without resetting Team 0's live game state. */
  respawnEnemyCamp(race: Sc2Race, autoHarvest: boolean): void {
    const w = this.world
    const layout = mapLayout(w.map)
    const starts = layout.starts.length >= 2
      ? layout.starts
      : layout.homes.map((p, i) => ({x: p.x, y: p.y, team: i}))
    const assigned = this.allocateSeatStarts(starts, layout.homes)
    w.actors = w.actors.filter(a => a.team !== 1)
    for (let i = w.visionRemnants.length - 1; i >= 0; i--) {
      if (w.visionRemnants[i].team === 1) w.visionRemnants.splice(i, 1)
    }
    for (const s of assigned) {
      if (s.team === 1) w.creep.clearRadius(s, 540)
    }
    w.teamRaces[1] = race
    w.money[1] = 400
    w.gas[1] = 150
    w.upgrades[1].clear()
    const minerals = w.actors.filter(a => a.kind === 'sc2_mineral' && a.hp > 0)
    this.spawnTeamStarts(assigned, minerals, new Set([1]), () => autoHarvest)
    w.creep.seedOpeningSources(w.actors)
  }

  /** Stop active movement, harvesting, and queued production for a team when AI is unassigned. */
  haltTeamOperations(team: number): void {
    const w = this.world
    const mobileIds: number[] = []
    for (const a of w.actors) {
      if (a.team !== team || a.hp <= 0) continue
      if (a.factory) {
        let guard = 0
        while ((a.factory.jobs.length > 0 || a.factory.reactorJob) && guard++ < 12) {
          this.issue({action: 'cancel', ids: [a.id]}, team)
        }
      }
      if (a.researchJob) this.issue({action: 'cancel', ids: [a.id]}, team)
      if (a.mobile && a.garrisonId === undefined) mobileIds.push(a.id)
    }
    if (mobileIds.length > 0) this.issue({action: 'stop', ids: mobileIds}, team)
  }

  private spawnTeamStarts(
    starts: ReadonlyArray<{x: number; y: number; team: number; origIdx?: number}>,
    minerals: readonly Actor[],
    teamsToSpawn: ReadonlySet<number>,
    shouldHarvest: (team: number) => boolean,
  ): void {
    const w = this.world
    // Spawn pure StarCraft melee opening per participating seat: 1 Town Hall + 5 idle workers (+1 Overlord & 3 Larvae for Zerg)
    for (let idx = 0; idx < starts.length; idx++) {
      const s = starts[idx]
      const team = s.team
      if (!teamsToSpawn.has(team)) continue
      const autoHarvest = shouldHarvest(team)
      const race = w.teamRaces[team] ?? 'terran'
      const sortedMinerals = minerals.slice().sort((a, b) => distance(a, s) - distance(b, s))
      const baseCluster = sortedMinerals[0]
        ? sortedMinerals.filter(m => distance(m, s) < 600 && distance(m, sortedMinerals[0]) < 560)
        : []
      const nearMinerals = (baseCluster.length >= 3 ? baseCluster : sortedMinerals).slice(0, 8)
      const {width, height} = mapSize(w.map)
      const toCenter = detAtan2(height / 2 - s.y, width / 2 - s.x)
      const workerCount = 5
      const autoRallyBase = autoHarvest && !w.humanTeams.has(team)

      if (race === 'zerg') {
        const hatch = w.add('sc2_hatchery', team, s)
        if (autoRallyBase && nearMinerals[0] && hatch.factory) hatch.factory.rally = point(nearMinerals[0])
        w.refresh()

        const ov = w.add('sc2_overlord', team, {
          x: Math.round(s.x + detCos(toCenter - 0.5) * 120),
          y: Math.round(s.y + detSin(toCenter - 0.5) * 120),
        })
        ov.angle = toCenter
        this.spawnLarvaeAround(hatch, 3)

        for (let j = 0; j < workerCount; j++) {
          const ore = nearMinerals[j % Math.max(1, nearMinerals.length)]
          const spawnPos = ore
            ? this.movement.spawn('sc2_drone', team, {x: (s.x + ore.x) * 0.5, y: (s.y + ore.y) * 0.5})
            : this.movement.spawn('sc2_drone', team, {x: s.x + 110, y: s.y})
          const drone = w.add('sc2_drone', team, spawnPos)
          if (ore) drone.angle = drone.hullAngle = detAtan2(ore.y - drone.y, ore.x - drone.x)
          if (ore && autoHarvest) this.assignHarvest(drone, ore)
        }
      } else if (race === 'protoss') {
        const nexus = w.add('sc2_nexus', team, s)
        if (autoRallyBase && nearMinerals[0] && nexus.factory) nexus.factory.rally = point(nearMinerals[0])
        w.refresh()

        for (let j = 0; j < workerCount; j++) {
          const ore = nearMinerals[j % Math.max(1, nearMinerals.length)]
          const spawnPos = ore
            ? this.movement.spawn('sc2_probe', team, {x: (s.x + ore.x) * 0.5, y: (s.y + ore.y) * 0.5})
            : this.movement.spawn('sc2_probe', team, {x: s.x + 110, y: s.y})
          const probe = w.add('sc2_probe', team, spawnPos)
          if (ore) probe.angle = probe.hullAngle = detAtan2(ore.y - probe.y, ore.x - probe.x)
          if (ore && autoHarvest) this.assignHarvest(probe, ore)
        }
      } else {
        const cc = w.add('sc2_command_center', team, s)
        if (autoRallyBase && nearMinerals[0] && cc.factory) cc.factory.rally = point(nearMinerals[0])
        w.refresh()

        for (let j = 0; j < workerCount; j++) {
          const ore = nearMinerals[j % Math.max(1, nearMinerals.length)]
          const spawnPos = ore
            ? this.movement.spawn('sc2_scv', team, {x: (s.x + ore.x) * 0.5, y: (s.y + ore.y) * 0.5})
            : this.movement.spawn('sc2_scv', team, {x: s.x + 110, y: s.y})
          const scv = w.add('sc2_scv', team, spawnPos)
          if (ore) scv.angle = scv.hullAngle = detAtan2(ore.y - scv.y, ore.x - scv.x)
          if (ore && autoHarvest) this.assignHarvest(scv, ore)
        }
      }
    }
    w.refresh()
  }

  private spawnLarvaeAround(hatch: Actor, count: number): void {
    const existing = this.world.actors.filter(
      a => a.team === hatch.team && a.kind === 'sc2_larva' && a.hp > 0 && distance(a, hatch) < 240,
    ).length
    const allowed = Math.max(0, Math.min(count, 19 - existing))
    for (let i = 0; i < allowed; i++) {
      const idx = existing + i
      const ang = Math.PI * 0.5 + ((idx % 7) - 3) * 0.28
      const dist = D[hatch.kind].r + 20 + Math.floor(idx / 7) * 18
      const raw = {x: hatch.x + detCos(ang) * dist, y: hatch.y + detSin(ang) * dist}
      const pos = this.movement.spawn('sc2_larva', hatch.team, raw)
      this.world.add('sc2_larva', hatch.team, pos)
    }
  }

  // --- Order Issuance ---
  issue(c: Command, team: number): void {
    const w = this.world
    if (w.winner !== null || !isCombatTeam(team)) return
    const selected = (c.ids ?? []).map(id => w.find(id)).filter(
      (e): e is Actor => !!e && e.team === team && !e.uncommandable && !e.paused && !e.hidden,
    )
    const p = Number.isFinite(c.x) && Number.isFinite(c.y) ? {x: c.x!, y: c.y!} : undefined

    if (!selected.length) return

    if (c.action === 'ability' && c.ability?.startsWith('sc2:auto:')) {
      const id = c.ability.slice('sc2:auto:'.length)
      if (!isSc2AutocastId(id)) return
      const hasCharge = w.sc2Data.teamCatalogs[team]?.hasXmlUpgrade('Charge') || w.upgrades[team].has('charge')
      const eligible = selected.filter(e => e.ready && supportsSc2Autocast(e, id, hasCharge))
      const lead = eligible[0]
      if (!lead) return
      const enabled = typeof c.autocast === 'boolean' ? c.autocast : !sc2AutocastEnabled(lead, id)
      for (const e of eligible) {
        ;(e.sc2Autocast ??= {})[id] = enabled
        if (!enabled && id === 'repair_target' && e.order?.action === 'repair' && e.order.ability === 'sc2:auto:repair_target') {
          e.finish()
          if (!e.order) this.autoResumeWorkerHarvest(e)
        }
      }
      return
    }

    if (c.action === 'train' && c.kind) { this.enqueueTrain(selected, c.kind, team); return }
    if (c.action === 'research' && c.upgrade) { this.startResearch(selected, c.upgrade, team); return }
    if (c.action === 'build' && c.kind && p) { this.reserveBuild(selected, c.kind, p, team, !!c.append); return }
    if (c.action === 'ability' && c.ability) { this.useAbility(selected, c.ability, p, c.target, team); return }
    if (c.action === 'halt_build') {
      for (const e of selected) {
        if (e.kind !== 'sc2_scv' || e.order?.action !== 'build') continue
        this.detachOrReleaseBuildSite(e)
        e.finish(true)
      }
      return
    }
    if (c.action === 'return_cargo') {
      for (const u of selected) {
        if (!u.harvester || ((u.harvester.cargo ?? 0) <= 0 && u.harvester.gasCargo <= 0)) continue
        if (!c.append) {
          if (u.orders.some(o => o.action === 'build')) this.detachOrReleaseBuildSite(u)
          u.finish(true)
        }
        u.route.reset()
        u.enqueue({action: 'return_cargo', target: c.target})
      }
      return
    }
    if (c.action === 'cancel') {
      for (const e of selected) {
        e.ghost?.pack()
        this.cancelActor(e)
      }
      return
    }
    if (c.action === 'rally' && p) {
      for (const e of selected) if (e.ready && e.factory) e.factory.rally = point(p)
      return
    }
    if (c.action === 'push' && p) {
      const casters = selected.filter(e => e.firebat)
      const yaw = groupPushYaw(casters.map(e => ({x: e.x, y: e.y, firebat: {mode: e.firebat!.mode}})), p.x, p.y)
      for (const e of casters) e.firebat!.push(yaw ?? detAtan2(p.y - e.y, p.x - e.x))
      return
    }
    if (c.action === 'cease') {
      for (const e of selected) e.firebat?.cease()
      return
    }

    const canStaticFight = (e: Actor) =>
      !e.mobile && e.ready && isSc2Kind(e.kind) &&
      (SC2_TERRAN_STATS[e.kind].weapons.length > 0 || (e.kind === 'sc2_bunker' && e.cargoIds.length > 0))
    const units = selected.filter(e => e.mobile || ((c.action === 'attack' || c.action === 'stop') && canStaticFight(e)))
    if (!units.length) return

    if (c.action === 'heal') return orderHeal(units, w.find(c.target), c.append)

    if (c.action === 'repair' && c.target !== undefined) {
      const tgt = w.find(c.target)
      if (!tgt || !w.isAlly(tgt.team, team)) return
      for (const u of units) {
        if (!canRepairKind(u.kind, tgt.kind) || u === tgt || !tgt.ready || tgt.hp >= tgt.maxHp) continue
        if (!c.append) {
          if (u.orders.some(o => o.action === 'build')) this.detachOrReleaseBuildSite(u)
          u.finish(true)
        }
        u.enqueue({action: 'repair', target: tgt.id})
      }
      return
    }

    if (c.action === 'load' && c.target !== undefined) {
      const tgt = w.find(c.target)
      if (!tgt || tgt.team !== team) return
      // Either infantry right-clicked a Bunker/Medivac, or Medivac right-clicked an infantry
      if (isSc2Kind(tgt.kind) && SC2_TERRAN_STATS[tgt.kind].cargoCap) {
        for (const u of units) {
          if (u === tgt || u.flying) continue
          if (tgt.kind === 'sc2_bunker' && !this.isBunkerInfantry(u.kind)) continue
          u.ghost?.pack()
          if (!c.append) {
            if (u.orders.some(o => o.action === 'build')) this.detachOrReleaseBuildSite(u)
            u.finish(true)
          }
          u.enqueue({action: 'load', target: tgt.id})
        }
      }
      return
    }

    if (c.action === 'harvest') {
      const tgt = w.find(c.target)
      if (!tgt) return
      // Right-clicking an unfinished friendly Terran building with SCVs resumes construction!
      if (tgt.team === team && !tgt.ready && !tgt.mobile && sc2RaceForKind(tgt.kind) === 'terran') {
        if (tgt.kind === 'sc2_tech_lab' || tgt.kind === 'sc2_reactor') return
        for (const u of units) {
          if (u.kind !== 'sc2_scv') continue
          if (!c.append) {
            if (u.orders.some(o => o.action === 'build')) this.detachOrReleaseBuildSite(u)
            u.finish(true)
          }
          u.route.reset()
          u.enqueue({action: 'build', target: tgt.id})
          break
        }
        return
      }
      if (tgt.kind !== 'sc2_mineral' && tgt.kind !== 'ore' && !(isGasExtractorKind(tgt.kind) && tgt.team === team && tgt.ready)) return
      if (isGasExtractorKind(tgt.kind) && tgt.geyserReserve <= 0) {
        this.fail(team, '该瓦斯泉已经枯竭')
        return
      }
      for (const u of units) {
        if (!isSc2WorkerKind(u.kind) && u.kind !== 'sc2_mule') continue
        if (u.kind === 'sc2_mule' && isGasExtractorKind(tgt.kind)) continue
        if (!c.append && u.orders.some(o => o.action === 'build')) this.detachOrReleaseBuildSite(u)
        this.assignHarvest(u, tgt, !!c.append)
      }
      return
    }

    if (c.action === 'attack') {
      const tgt = w.find(c.target)
      if (!tgt || !w.canTarget(team, tgt)) return
    }
    if ((c.action === 'move' || c.action === 'advance' || c.action === 'patrol') && !p) return

    const allDataDriven = units.length > 0 && units.every(u => !!u.sc2Data)
    const ordered = p && (c.action === 'move' || c.action === 'advance' || c.action === 'patrol')
      ? (allDataDriven ? units : units.slice().sort((a, b) => distance(b, p) - distance(a, p)))
      : units
    const slots = p && (c.action === 'move' || c.action === 'advance' || c.action === 'patrol')
      ? (allDataDriven
        ? this.world.sc2Data.assignGroupDestinations(ordered, p)
        : this.movement.formation(ordered, p))
      : []

    const center = c.action === 'patrol' ? patrolCenter(ordered) : undefined
    ordered.forEach((e, i) => {
      if (c.action === 'attack' && (e.kind === 'medic' || e.kind === 'sc2_camp_medic' || e.id === c.target)) return
      if (c.action === 'stop' || c.action === 'move' || c.action === 'advance' ||
          c.action === 'attack' || c.action === 'hold' || c.action === 'patrol') e.ghost?.pack()
      if (c.action === 'stop') {
        if (e.orders.some(o => o.action === 'build')) this.detachOrReleaseBuildSite(e)
        e.firebat?.cease()
        e.sc2Data?.cancelWeaponSwing()
        e.finish(true)
        return
      }
      if (!c.append || e.order?.action === 'harvest') {
        if (e.orders.some(o => o.action === 'build')) this.detachOrReleaseBuildSite(e)
        if (c.action === 'move') e.sc2Data?.cancelWeaponSwing()
        e.finish(true)
      }
      if (c.action === 'hold') e.enqueue({action: 'hold'})
      else if (c.action === 'attack') e.enqueue({action: 'attack', target: c.target})
      else if (c.action === 'patrol') {
        const dest = slots[i] ?? p!
        e.enqueuePatrol(dest, p!, center)
      } else if (c.action === 'move' || c.action === 'advance') {
        const dest = slots[i] ?? p!
        e.enqueue({action: c.action, x: dest.x, y: dest.y, commandPoint: p})
      }
    })
  }

  private isBunkerInfantry(kind: Kind): boolean {
    return kind === 'sc2_marine' || kind === 'firebat' || kind === 'sc2_firebat' || kind === 'medic' ||
      kind === 'sc2_camp_medic' || kind === 'sc2_camp_war_pig' || kind === 'sc2_camp_devil_dog' ||
      kind === 'sc2_marauder' || kind === 'sc2_reaper' || kind === 'sc2_ghost'
  }

  // --- Production, Larva Morphs, Warp-Ins & Add-ons ---
  enqueueTrain(producers: readonly Actor[], kind: Kind, team: number): boolean {
    const roster = this.world.rosterFor(team)
    const owned = this.ownedReadyKinds(team)
    const gasCost = D[kind].gas ?? (kind === 'firebat' ? 25 : 0)
    const minCost = D[kind].cost
    const freeTech = team === 0 && this.world.cheats.freeTech
    const ignoreSupply = team === 0 && this.world.cheats.ignoreSupply
    const fastBuild = team === 0 && this.world.cheats.fastBuild
    const freeCast = team === 0 && this.world.cheats.freeCast

    if (isSc2Kind(kind)) {
      const spec = SC2_TERRAN_STATS[kind]
      if (!freeTech && !sc2PrereqMet(spec.prereq, owned)) return this.fail(team, '缺少前置科技建筑：' + spec.name)
    }

    // 1. Zerg Larva -> Egg -> Unit Morph (Zergling spawns 2 per Larva!)
    if (isSc2ZergKind(kind) && kind !== 'sc2_queen') {
      let larva = producers.find(e => e.kind === 'sc2_larva' && e.hp > 0 && !e.morphTarget)
      if (!larva) {
        const hatches = producers.filter(
          e => (e.kind === 'sc2_hatchery' || e.kind === 'sc2_lair' || e.kind === 'sc2_hive') && e.ready,
        )
        for (const h of hatches) {
          larva = this.world.actors.find(
            a => a.team === team && a.kind === 'sc2_larva' && a.hp > 0 && !a.morphTarget && distance(a, h) <= 300,
          )
          if (larva) break
        }
      }
      if (!larva) return this.fail(team, '缺少可用幼虫，请等待自动孵化或使用虫后孵化幼虫')

      const spawnCount = kind === 'sc2_zergling' ? 2 : 1
      const popNeed = Math.ceil(D[kind].pop * spawnCount)
      const {pop, cap} = this.world.population(team)
      if (!ignoreSupply && popNeed > 0 && pop + popNeed > cap) return this.fail(team, '补给不足，请孵化王虫')
      if (this.world.money[team] < minCost) return this.fail(team, '晶矿不足')
      if (this.world.gas[team] < gasCost) return this.fail(team, '高能瓦斯不足')

      this.world.money[team] -= minCost
      this.world.gas[team] -= gasCost
      larva.finish(true)
      larva.morphKind('sc2_egg')
      this.world.sc2Data.rebindMorphedActor(larva)
      larva.eggTarget = kind
      larva.eggCount = spawnCount
      larva.morphTarget = kind
      const rawEggTicks = Math.max(20, Math.round(D[kind].time * HZ))
      larva.morphTicks = larva.morphTotal = fastBuild ? Math.max(2, Math.round(rawEggTicks / 20)) : rawEggTicks
      return true
    }

    // 2. Protoss WarpGate Fast Psionic Warp-In
    const warpGates = producers.filter(
      e => e.kind === 'sc2_warpgate' && e.ready &&
        isInSc2PowerMatrix(e, this.world.actors, team) &&
        (freeCast || (e.abilityCds.get('warpgate_cd') ?? 0) <= 0) &&
        sc2TrainList(e.kind, roster).some(item => item.kind === kind),
    )
    if (warpGates.length > 0) {
      const wg = warpGates[0]
      const {pop, cap} = this.world.population(team)
      if (!ignoreSupply && pop + D[kind].pop > cap) return this.fail(team, '补给不足，请建造水晶塔')
      if (this.world.money[team] < minCost) return this.fail(team, '晶矿不足')
      if (this.world.gas[team] < gasCost) return this.fail(team, '高能瓦斯不足')

      this.world.money[team] -= minCost
      this.world.gas[team] -= gasCost
      const rally = wg.factory?.rally
      const anchor = rally && isInSc2PowerMatrix(rally, this.world.actors, team)
        ? rally
        : {x: wg.x, y: wg.y + D[wg.kind].r + 22}
      const pos = this.movement.spawn(kind, team, anchor)
      const warped = this.world.add(kind, team, pos)
      warped.build = 0.2
      warped.started = true
      warped.hp = Math.max(10, Math.round(warped.maxHp * 0.25))
      warped.shields = Math.round(warped.maxShields * 0.25)
      if (!freeCast) wg.abilityCds.set('warpgate_cd', fastBuild ? HZ : 20 * HZ)
      this.world.emitAbility('warp_in', 'ready', warped, undefined, 'impact', 'warp_in')
      return true
    }

    const validSites = producers.filter(e => {
      if (!e.ready || e.flying || !e.factory || e.morphTarget || e.kind === 'sc2_warpgate') return false
      if (isSc2ProtossKind(e.kind) && e.kind !== 'sc2_nexus' && !isInSc2PowerMatrix(e, this.world.actors, team)) {
        return false
      }
      const list = sc2TrainList(e.kind, roster, this.world.campaignEnabledTech)
      if (!list.some(item => item.kind === kind)) return false
      if (!freeTech && isSc2Kind(kind) && SC2_TERRAN_STATS[kind].needsTechLab && !this.hasReadyTechLab(e)) return false
      return !e.factory.full
    }).sort((a, b) => a.factory!.jobs.length - b.factory!.jobs.length)

    const site = validSites[0]
    if (!site) {
      if (!freeCast && producers.some(e => e.kind === 'sc2_warpgate' && (e.abilityCds.get('warpgate_cd') ?? 0) > 0)) {
        return this.fail(team, '折跃门正在冷却中')
      }
      if (producers.some(e => isSc2ProtossKind(e.kind) && e.kind !== 'sc2_nexus' && !isInSc2PowerMatrix(e, this.world.actors, team))) {
        return this.fail(team, '建筑失去水晶塔灵能矩阵供能')
      }
      if (!freeTech && isSc2Kind(kind) && SC2_TERRAN_STATS[kind].needsTechLab) {
        const name = (kind as Kind) === 'sc2_marauder' && roster === 'custom'
          ? (this.world.marauderKit === 'anvil' ? ANVIL.name : MISSILE_PODS.name)
          : D[kind].name
        return this.fail(team, name + ' 需要加挂科技实验室')
      }
      return this.fail(team, '生产队列已满或建筑未就绪')
    }

    const {pop, cap} = this.world.population(team)
    const supplyHint = isSc2ProtossKind(kind) ? '水晶塔' : isSc2ZergKind(kind) ? '王虫' : '补给站'
    if (!ignoreSupply && pop + D[kind].pop > cap) return this.fail(team, '补给不足，请建造' + supplyHint)
    if (this.world.money[team] < minCost) return this.fail(team, '晶矿不足')
    if (this.world.gas[team] < gasCost) return this.fail(team, '高能瓦斯不足')

    this.world.money[team] -= minCost
    this.world.gas[team] -= gasCost
    site.factory!.enqueue(kind)
    return true
  }

  // --- Upgrades Research ---
  startResearch(buildings: readonly Actor[], upgradeId: string, team: number): boolean {
    const up = SC2_UPGRADES[upgradeId]
    if (!up) return false
    const roster = this.world.rosterFor(team)
    if (!gmAllowsUpgrade(upgradeId, roster, this.world.marauderKit)) {
      return this.fail(team, '当前编制无法研究「' + up.name + '」')
    }
    const freeTech = team === 0 && this.world.cheats.freeTech
    const completed = this.world.upgrades[team]
    if (completed.has(upgradeId)) return this.fail(team, '该升级已完成')
    if (!freeTech && up.prereqUpgrade && !completed.has(up.prereqUpgrade)) return this.fail(team, '需先完成上一级升级')
    const owned = this.ownedReadyKinds(team)
    if (!freeTech && up.prereqBuilding && !sc2PrereqMet([up.prereqBuilding], owned)) {
      return this.fail(team, '需要建造 ' + D[up.prereqBuilding].name)
    }
    // Prevent duplicate research across buildings
    if (this.world.actors.some(a => a.team === team && a.hp > 0 && a.researchJob === upgradeId)) {
      return this.fail(team, '该科技正在研发中')
    }

    // Can initiate research from any race's matching tech building OR via an attached Terran Tech Lab
    let researcher: Actor | undefined
    for (const b of buildings) {
      if (!b.ready || b.flying || b.morphTarget) continue
      if (isSc2ProtossKind(b.kind) && b.kind !== 'sc2_nexus' && !isInSc2PowerMatrix(b, this.world.actors, team)) continue
      const parentKind = b.parentId !== undefined ? this.world.find(b.parentId)?.kind : undefined
      if (!b.researchJob && sc2ResearchList(b.kind, parentKind, completed, roster, this.world.marauderKit).some(r => r.id === upgradeId)) {
        researcher = b
        break
      }
      const addon = this.addonOf(b)
      if (
        addon && addon.kind === 'sc2_tech_lab' && addon.ready && !addon.researchJob &&
        sc2ResearchList(addon.kind, b.kind, completed, roster, this.world.marauderKit).some(r => r.id === upgradeId)
      ) {
        researcher = addon
        break
      }
    }
    if (!researcher) return this.fail(team, '研发设施正忙、断电或缺少科技实验室')
    if (this.world.money[team] < up.cost) return this.fail(team, '晶矿不足')
    if (this.world.gas[team] < up.gas) return this.fail(team, '高能瓦斯不足')

    this.world.money[team] -= up.cost
    this.world.gas[team] -= up.gas
    researcher.researchJob = upgradeId
    researcher.researchProgress = 0
    return true
  }

  // --- Construction ---
  reserveBuild(workers: readonly Actor[], kind: Kind, p: Pos, team: number, append = false): Actor | undefined {
    const validWorkers = workers.filter(e => isSc2WorkerKind(e.kind))
    if (!validWorkers.length) { this.fail(team, '需要选中工人单位（SCV / 工蜂 / 探机）'); return }
    const freeTech = team === 0 && this.world.cheats.freeTech
    const revealAll = team === 0 && this.world.cheats.mapRevealed
    const owned = this.ownedReadyKinds(team)
    if (!freeTech && isSc2Kind(kind) && !sc2PrereqMet(SC2_TERRAN_STATS[kind].prereq, owned)) {
      this.fail(team, '缺少前置建筑，无法建造 ' + D[kind].name)
      return
    }
    const minCost = D[kind].cost
    const gasCost = isSc2Kind(kind) ? SC2_TERRAN_STATS[kind].gas : 0
    if (this.world.money[team] < minCost) { this.fail(team, '晶矿不足'); return }
    if (this.world.gas[team] < gasCost) { this.fail(team, '高能瓦斯不足'); return }
    if (!siteAllowed(kind, p, this.world.actors, team, this.world.map, this.world.creep, revealAll, this.world.visionRemnants, this.world.allyTeamsOf(team))) {
      if (isGasExtractorKind(kind)) {
        this.fail(team, '瓦斯采集建筑必须建在可见的高能瓦斯泉上')
      } else if (isSc2ZergKind(kind) && kind !== 'sc2_hatchery' && !isOnSc2Creep(p, this.world.actors, this.world.creep)) {
        this.fail(team, '异虫建筑必须建造在菌毯范围内')
      } else if (!isSc2ZergKind(kind) && !isGasExtractorKind(kind) && footprintTouchesSc2Creep(p, D[kind].r, this.world.actors, this.world.creep)) {
        this.fail(team, '无法在异虫菌毯上建造建筑')
      } else if (isSc2ProtossKind(kind) && kind !== 'sc2_nexus' && kind !== 'sc2_pylon' && !isInSc2PowerMatrix(p, this.world.actors, team)) {
        this.fail(team, '星灵建筑必须放置在水晶塔灵能矩阵内')
      } else {
        this.fail(team, '此处无法放置建筑')
      }
      return
    }

    let buildPos = p
    let hostGeyser: Actor | undefined
    if (isGasExtractorKind(kind)) {
      const geyserFp = findOpenGeyser(p, this.world.actors)
      hostGeyser = geyserFp ? this.world.actors.find(g => g.kind === 'sc2_geyser' && g.hp > 0 && g.x === geyserFp.x && g.y === geyserFp.y) : undefined
      if (!hostGeyser) { this.fail(team, '未找到空闲瓦斯泉'); return }
      buildPos = {x: hostGeyser.x, y: hostGeyser.y}
    }

    const builder = validWorkers.slice().sort((a, b) => distance(a, buildPos) - distance(b, buildPos))[0]
    this.world.money[team] -= minCost
    this.world.gas[team] -= gasCost
    const site = this.world.add(kind, team, buildPos)
    site.hp = Math.max(25, Math.round(site.maxHp * 0.10))
    site.shields = Math.round(site.maxShields * 0.10)
    site.build = 0
    site.started = false
    if (hostGeyser) {
      site.hostGeyserId = hostGeyser.id
      site.geyserReserve = hostGeyser.geyserReserve
    }
    if (builder.kind === 'sc2_scv' || builder.kind === 'sc2_probe') {
      site.builderId = builder.id
    }
    this.world.refresh()

    if (!append || builder.order?.action === 'harvest') {
      if (builder.orders.some(o => o.action === 'build')) this.detachOrReleaseBuildSite(builder)
      builder.finish(true)
    }
    if (builder.orders.length === 0) builder.route.reset()
    builder.enqueue({action: 'build', target: site.id})
    return site
  }

  private detachOrReleaseBuildSite(worker: Actor): void {
    for (const ord of worker.orders) {
      if (ord.action !== 'build') continue
      const site = this.world.find(ord.target)
      if (!site) continue
      if (!site.started && site.build === 0) {
        this.scrap(site)
      } else if (site.builderId === worker.id) {
        site.builderId = undefined
        if (isSc2ProtossKind(site.kind)) site.buildRoamTicks = 0
      }
    }
    if (worker.kind === 'sc2_probe' && worker.spellAnim === 'Work') {
      worker.spellAnim = undefined
      worker.spellTicks = 0
    }
  }

  onActorDestroyed(e: Actor): void {
    if (isGasExtractorKind(e.kind)) {
      const host = this.world.findAny(e.hostGeyserId)
      if (host) host.geyserReserve = e.geyserReserve
      for (const w of this.world.actors) {
        if (w.hp > 0 && w.garrisonId === e.id) {
          w.garrisonId = undefined
          if (w.harvester) w.harvester.gasInsideTicks = 0
          const safe = this.movement.spawn(w.kind, w.team, {x: e.x, y: e.y + D[e.kind].r + 16})
          w.x = safe.x
          w.y = safe.y
          w.route.reset()
        }
      }
      e.activeMinerId = undefined
    }
    if (isSc2WorkerKind(e.kind) && e.orders.some(o => o.action === 'build')) {
      this.detachOrReleaseBuildSite(e)
    }
    if (e.harvester) {
      for (const m of this.world.actors) {
        if (m.activeMinerId === e.id) m.activeMinerId = undefined
      }
    }
  }

  scrap(site: Actor): void {
    const refundRatio = site.started ? 0.75 : 1
    this.world.money[site.team] += Math.floor(D[site.kind].cost * refundRatio)
    if (isSc2Kind(site.kind)) {
      this.world.gas[site.team] += Math.floor(SC2_TERRAN_STATS[site.kind].gas * refundRatio)
    }
    if (isGasExtractorKind(site.kind)) {
      const host = this.world.findAny(site.hostGeyserId)
      if (host) host.geyserReserve = site.geyserReserve
    }
    const respawnDrone = site.started && isSc2ZergKind(site.kind) && D[site.kind].building && site.kind !== 'sc2_creep_tumor'
    const dronePos = {x: site.x, y: site.y}
    const team = site.team
    site.hp = 0
    this.world.actors = this.world.actors.filter(a => a.hp > 0)
    if (respawnDrone) {
      const pos = this.movement.spawn('sc2_drone', team, dronePos)
      this.world.add('sc2_drone', team, pos)
    }
    this.world.refresh()
  }

  cancelActor(e: Actor): void {
    if (!e.ready) {
      this.scrap(e)
      return
    }
    if (e.kind === 'sc2_egg' && e.eggTarget) {
      this.world.money[e.team] += Math.floor(D[e.eggTarget].cost * 0.75)
      if (isSc2Kind(e.eggTarget)) {
        this.world.gas[e.team] += Math.floor(SC2_TERRAN_STATS[e.eggTarget].gas * 0.75)
      }
      e.eggTarget = undefined
      e.eggCount = 1
      e.morphTarget = undefined
      e.morphTicks = e.morphTotal = 0
      e.morphKind('sc2_larva')
      this.world.sc2Data.rebindMorphedActor(e)
      return
    }
    if (e.morphTarget) {
      if (isSc2Kind(e.morphTarget)) {
        const paidMorphs = new Set<string>([
          'sc2_orbital_command', 'sc2_planetary_fortress',
          'sc2_baneling', 'sc2_ravager', 'sc2_lurker', 'sc2_overseer', 'sc2_brood_lord',
          'sc2_lair', 'sc2_hive', 'sc2_greater_spire',
        ])
        if (paidMorphs.has(e.morphTarget)) {
          this.world.money[e.team] += Math.floor(D[e.morphTarget].cost * 0.75)
          this.world.gas[e.team] += Math.floor(SC2_TERRAN_STATS[e.morphTarget].gas * 0.75)
        }
      }
      e.morphTarget = undefined
      e.morphTicks = e.morphTotal = 0
      return
    }
    if (e.researchJob) {
      const up = SC2_UPGRADES[e.researchJob]
      if (up) {
        this.world.money[e.team] += up.cost
        this.world.gas[e.team] += up.gas
      }
      e.researchJob = undefined
      e.researchProgress = 0
      return
    }
    if (e.factory) {
      const last = e.factory.cancel()
      if (last) {
        this.world.money[e.team] += D[last].cost
        this.world.gas[e.team] += D[last].gas ?? (last === 'firebat' ? 25 : 0)
        return
      }
    }
    const addon = this.addonOf(e)
    if (addon && !addon.ready) {
      e.addonId = undefined
      this.scrap(addon)
      return
    }
    if (addon && addon.researchJob) {
      this.cancelActor(addon)
      return
    }
    if (e.mobile) {
      if (e.orders.some(o => o.action === 'build')) this.detachOrReleaseBuildSite(e)
      e.finish(true)
    }
  }

  // --- Active Abilities ---
  useAbility(casters: readonly Actor[], abilityId: string, p: Pos | undefined, targetId: number | undefined, team: number): boolean {
    const spec = SC2_ABILITIES[abilityId]
    if (!spec) return false
    if (abilityId === 'ghost_deploy' || abilityId === 'ghost_pack') {
      return orderGhostPost(this.world, casters.filter(e => e.team === team), p, abilityId === 'ghost_pack')
    }
    if (spec.targeting === 'unit') {
      const target = this.world.find(targetId)
      if (target && target.team !== team && this.world.isCustomGhost(target) && !this.world.canTarget(team, target)) return false
    }
    // Mixed selections may still contain an independently capable standing Ghost.
    if (casters.some(e => e.ghost)) casters = casters.filter(e => !e.ghost)
    if (!casters.length) return false
    let fired = false
    // Pairwise Archon merge (consumes 2 selected High/Dark Templars per Archon!)
    if (abilityId === 'archon_warp') {
      const templars = casters.filter(
        e => e.ready && (e.kind === 'sc2_high_templar' || e.kind === 'sc2_dark_templar') && !e.morphTarget,
      )
      if (templars.length < 2) {
        return this.fail(team, '需要至少同时选中 2 名圣堂武士合体召唤执政官')
      }
      for (let i = 0; i + 1 < templars.length; i += 2) {
        const a = templars[i]
        const b = templars[i + 1]
        const mx = (a.x + b.x) * 0.5
        const my = (a.y + b.y) * 0.5
        b.noKillCredit = true
        b.fatalDeathType = 'remove'
        b.hp = 0
        b.shields = 0
        a.x = mx
        a.y = my
        a.finish(true)
        a.morphTarget = 'sc2_archon'
        a.morphTicks = a.morphTotal = Math.round(4.5 * HZ)
        this.world.emitAbility(abilityId, 'ready', a, undefined, 'impact', 'archon_warp')
        fired = true
      }
      this.world.actors = this.world.actors.filter(a => a.hp > 0)
      return fired
    }

    let dataHandled = false
    const dataCasters = casters.filter(e => !!e.sc2Data)
    const fallbackCasters = casters.filter(e => !e.sc2Data)
    if (dataCasters.length > 0) {
      const dataRes = this.world.sc2Data.castInstantAbility(dataCasters, abilityId, team)
      if (dataRes.handled) {
        dataHandled = true
        if (dataRes.errorNote && fallbackCasters.length === 0) {
          return this.fail(team, dataRes.errorNote)
        }
        if (dataRes.fired) fired = true
      }
    }

    const remainingCasters = dataHandled ? fallbackCasters : casters
    const freeTech = team === 0 && this.world.cheats.freeTech
    const freeCast = team === 0 && this.world.cheats.freeCast
    const ignoreSupply = team === 0 && this.world.cheats.ignoreSupply
    const godMode = team === 0 && this.world.cheats.godMode
    const revealAll = team === 0 && this.world.cheats.mapRevealed
    const ups = this.world.upgrades[team]
    const owned = this.ownedReadyKinds(team)
    if (remainingCasters.length > 0) {
      if (!freeTech && spec.reqUpgrade && !ups.has(spec.reqUpgrade)) {
        return fired || this.fail(team, '需先研发：' + (SC2_UPGRADES[spec.reqUpgrade]?.name ?? spec.reqUpgrade))
      }
      if (!freeTech && spec.reqBuilding && !sc2PrereqMet([spec.reqBuilding], owned)) {
        return fired || this.fail(team, '需要前置建筑：' + D[spec.reqBuilding].name)
      }
    }

    let distantGhost = false, beyondReach = false
    for (const e of remainingCasters) {
      if (!e.ready) continue
      const cdLeft = e.abilityCds.get(abilityId) ?? 0
      if (!freeCast && cdLeft > 0) continue
      if (!freeCast && spec.energy && e.energy < spec.energy) continue

      switch (abilityId) {
        case 'stimpack': {
          if (e.kind !== 'sc2_firebat' && e.kind !== 'sc2_marauder') break
          const hpCost = e.kind === 'sc2_marauder' ? 20 : 10
          if (!godMode && e.hp <= hpCost) break
          if (!godMode) e.hp -= hpCost
          e.stimTicks = Math.round(11 * HZ)
          this.world.emitAbility(abilityId, 'ready', e, undefined, 'impact', 'stimpack')
          fired = true
          break
        }
        case 'kd8_charge': {
          if (e.kind !== 'sc2_reaper' || !p) break
          e.abilityCds.set(abilityId, 14 * HZ)
          e.spellAnim = 'Spell'; e.spellTicks = 12
          this.world.emitAbility(abilityId, 'shot', e, p, 'explosive', 'kd8', 56)
          for (const foe of this.world.actors) {
            if (foe.team === e.team || foe.team === 2 || foe.hp <= 0 || foe.flying || D[foe.kind].building || foe.garrisonId !== undefined) continue
            const d = distance(p, foe)
            if (d <= 56 + D[foe.kind].r) {
              foe.accumulateDamage(12, 'explosive', 'blast')
              if (foe.sc2Data?.cliffJumpTicks) foe.sc2Data.clearCliffJump()
              const ang = detAtan2(foe.y - p.y, foe.x - p.x)
              foe.x += detCos(ang) * 26
              foe.y += detSin(ang) * 26
              foe.ghost?.pack()
              this.world.nav.constrain(foe)
            }
          }
          fired = true
          break
        }
        case 'snipe': {
          const tgt = this.world.find(targetId)
          if (e.kind !== 'sc2_ghost' || !tgt || tgt.team === e.team || D[tgt.kind].building) break
          if (this.world.isCustomGhost(e) && !this.world.canTarget(team, tgt)) break
          if (this.world.isCustomGhost(e) && spec.range &&
              distance(e, tgt) > spec.range + D[e.kind].r + D[tgt.kind].r) {
            distantGhost = true
            break
          }
          const attrs = isSc2Kind(tgt.kind) ? SC2_TERRAN_STATS[tgt.kind].attributes : ['Biological']
          if (!attrs.includes('Biological')) { this.fail(team, '精准狙击仅对生物单位有效'); break }
          e.energy -= 50
          e.angle = detAtan2(tgt.y - e.y, tgt.x - e.x)
          e.spellAnim = 'Spell A'; e.spellTicks = 14
          this.world.emitAbility(abilityId, 'shot', e, tgt, 'impact', 'snipe')
          tgt.accumulateDamage(170, 'impact', 'silentkill')
          this.world.emit('hit', tgt, undefined, 'impact')
          fired = true
          break
        }
        case 'emp_round': {
          if (e.kind !== 'sc2_ghost' || !p) break
          if (this.world.isCustomGhost(e) && spec.range && distance(e, p) > spec.range + D[e.kind].r) {
            distantGhost = true
            break
          }
          const radius = sc2EffectRadius(abilityId, this.world.isCustomGhost(e))
          e.energy -= 75
          e.angle = detAtan2(p.y - e.y, p.x - e.x)
          e.spellAnim = 'Spell B'; e.spellTicks = 14
          this.world.emitAbility(abilityId, 'shot', e, p, 'explosive', 'emp', radius)
          for (const foe of this.world.actors) {
            if (foe.team === e.team || foe.team === 2 || foe.hp <= 0 || foe.garrisonId !== undefined) continue
            if (distance(p, foe) <= radius + D[foe.kind].r) {
              foe.energy = Math.max(0, foe.energy - 100)
              foe.shields = Math.max(0, foe.shields - 100)
              foe.outOfCombatTicks = 0
              if (!isSc2Kind(foe.kind) || !SC2_TERRAN_STATS[foe.kind].permanentCloak) {
                foe.cloaked = false
              }
              foe.empRevealTicks = Math.max(foe.empRevealTicks, 10 * HZ)
            }
          }
          fired = true
          break
        }
        case 'cloak_toggle': {
          if (e.kind !== 'sc2_ghost' && e.kind !== 'sc2_banshee') break
          if (this.world.isCustomGhost(e) && !e.cloaked &&
              !freeTech && !ups.has('personal_cloaking')) break
          if (e.cloaked) {
            e.cloaked = false
            this.world.emitAbility(abilityId, 'ready', e, undefined, 'impact', 'cloak_off')
            fired = true
          } else if (freeCast || e.energy >= 25) {
            if (!freeCast) e.energy -= 25
            e.cloaked = true
            this.world.emitAbility(abilityId, 'ready', e, undefined, 'impact', 'cloak_on')
            fired = true
          }
          break
        }
        case 'morph_hellbat':
          if (e.kind === 'sc2_hellion' && !e.morphTarget) {
            e.morphTarget = 'sc2_hellbat'; e.morphTicks = e.morphTotal = 2 * HZ; e.finish(true); fired = true
          }
          break
        case 'morph_hellion':
          if (e.kind === 'sc2_hellbat' && !e.morphTarget) {
            e.morphTarget = 'sc2_hellion'; e.morphTicks = e.morphTotal = 2 * HZ; e.finish(true); fired = true
          }
          break
        case 'burrow_mine':
          if (e.kind === 'sc2_widow_mine') {
            e.burrowed = true; e.finish(true)
            this.world.emitAbility(abilityId, 'ready', e, undefined, 'impact', 'burrow_down')
            fired = true
          }
          break
        case 'unburrow_mine':
          if (e.kind === 'sc2_widow_mine') {
            e.burrowed = false
            this.world.emitAbility(abilityId, 'ready', e, undefined, 'impact', 'burrow_up')
            fired = true
          }
          break
        case 'siege_mode':
          if (e.kind === 'sc2_siege_tank' && !e.morphTarget) {
            e.morphTarget = 'sc2_siege_tank_sieged'; e.morphTicks = e.morphTotal = Math.round(2.2 * HZ); e.finish(true); fired = true
          }
          break
        case 'tank_mode':
          if (e.kind === 'sc2_siege_tank_sieged' && !e.morphTarget) {
            e.morphTarget = 'sc2_siege_tank'; e.morphTicks = e.morphTotal = Math.round(2.0 * HZ); fired = true
          }
          break
        case 'lock_on': {
          const tgt = this.world.find(targetId)
          if (e.kind !== 'sc2_cyclone' || e.lockTicks > 0 || !tgt ||
              !this.world.isEnemy(e.team, tgt.team) || !this.world.canTarget(e.team, tgt) ||
              !sc2WithinCastRange(e, abilityId, spec.range, tgt, tgt)) break
          e.abilityCds.set(abilityId, 6 * HZ)
          e.lockTargetId = tgt.id
          e.lockTicks = 14 * HZ
          fired = true
          break
        }
        case 'medivac_heal': {
          const tgt = this.world.find(targetId)
          if (e.kind !== 'sc2_medivac' || !tgt || !canMedivacHealTarget(this.world, e, tgt)) break
          e.finish(true)
          e.enqueue({action: 'heal', target: tgt.id})
          fired = true
          break
        }
        case 'sentinel_missile': {
          const tgt = this.world.find(targetId)
          if (e.kind !== 'sc2_widow_mine' || !e.burrowed || !tgt ||
              !this.world.isEnemy(e.team, tgt.team) || !this.world.canTarget(e.team, tgt) || D[tgt.kind].building ||
              distance(e, tgt) - D[tgt.kind].r > SC2_MINE_TRIGGER) break
          e.finish(true)
          e.enqueue({action: 'ability', ability: abilityId, target: tgt.id})
          fired = true
          break
        }
        case 'charge_target': {
          const tgt = this.world.find(targetId)
          if (!tgt || !this.world.sc2Data.physics.startZealotCharge(e, tgt)) break
          e.finish(true)
          e.focus = tgt.id
          e.enqueue({action: 'attack', target: tgt.id})
          fired = true
          break
        }
        case 'immortal_barrier':
          fired = tryStartImmortalBarrier(this.world, e) || fired
          break
        case 'build_interceptors':
          if (e.kind === 'sc2_carrier') fired = this.startInterceptor(e) || fired
          break
        case 'sap_structure': {
          const tgt = this.world.find(targetId)
          if (e.kind !== 'sc2_baneling' || e.burrowed || !tgt || !D[tgt.kind].building || tgt.flying ||
              !this.world.isEnemy(e.team, tgt.team) || !this.world.canTarget(e.team, tgt)) break
          e.finish(true)
          e.enqueue({action: 'attack', target: tgt.id})
          fired = true
          break
        }
        case 'burrow_down':
        case 'burrow_up': {
          const burrowed = abilityId === 'burrow_down'
          if (!sc2HasAmbushBurrow(e.kind) || e.burrowed === burrowed) break
          e.finish(true)
          this.setAmbushBurrow(e, burrowed)
          fired = true
          break
        }
        case 'assault_mode':
          if (e.kind === 'sc2_viking_fighter' && !e.morphTarget) {
            if (!this.world.nav.clear(e, e)) { this.fail(team, '下方地形不可降落'); break }
            e.morphTarget = 'sc2_viking_assault'; e.morphTicks = e.morphTotal = Math.round(1.8 * HZ); e.finish(true); fired = true
          }
          break
        case 'fighter_mode':
          if (e.kind === 'sc2_viking_assault' && !e.morphTarget) {
            e.morphTarget = 'sc2_viking_fighter'; e.morphTicks = e.morphTotal = Math.round(1.8 * HZ); e.finish(true); fired = true
          }
          break
        case 'afterburners':
          if (e.kind === 'sc2_medivac') {
            e.abilityCds.set(abilityId, 14 * HZ)
            e.afterburnerTicks = 6 * HZ
            this.world.emitAbility(abilityId, 'ready', e, undefined, 'impact', 'afterburners')
            fired = true
          }
          break
        case 'unload_all':
          if (e.cargoIds.length > 0) {
            this.unloadAllCargo(e)
            fired = true
          }
          break
        case 'liberator_ag_mode':
          if (e.kind === 'sc2_liberator' && p && !e.morphTarget) {
            const {x: zx, y: zy} = sc2Destination(e, abilityId, p)
            e.liberatorZone = {x: zx, y: zy, r: spec.radius!}
            e.angle = detAtan2(zy - e.y, zx - e.x)
            e.morphTarget = 'sc2_liberator_ag'; e.morphTicks = e.morphTotal = Math.round(2.0 * HZ); e.finish(true); fired = true
          }
          break
        case 'liberator_aa_mode':
          if (e.kind === 'sc2_liberator_ag' && !e.morphTarget) {
            e.liberatorZone = undefined
            e.morphTarget = 'sc2_liberator'; e.morphTicks = e.morphTotal = Math.round(1.5 * HZ); fired = true
          }
          break
        case 'auto_turret':
          if (e.kind === 'sc2_raven' && p) {
            if (!this.world.nav.clear(p, p)) { this.fail(team, '此处无法部署机炮台'); break }
            e.energy -= 50
            e.spellAnim = 'Spell'; e.spellTicks = 14
            const turret = this.world.add('sc2_auto_turret', team, p)
            turret.timedLifeTicks = turret.timedLifeMax = 10 * HZ
            this.world.refresh()
            this.world.emitAbility(abilityId, 'ready', turret, undefined, 'impact', 'pod')
            fired = true
          }
          break
        case 'anti_armor_missile': {
          const tgt = this.world.find(targetId)
          if (e.kind !== 'sc2_raven' || !tgt || tgt.team === e.team || tgt.team === 2) break
          e.energy -= 75
          e.spellAnim = 'Spell'; e.spellTicks = 14
          this.world.emitAbility(abilityId, 'shot', e, tgt, 'explosive', 'anti_armor', 64)
          for (const foe of this.world.actors) {
            if (foe.team === e.team || foe.team === 2 || foe.hp <= 0 || foe.garrisonId !== undefined) continue
            if (distance(tgt, foe) <= 64 + D[foe.kind].r) {
              foe.armorDebuffTicks = 15 * HZ
              foe.antiArmorUntil = this.world.tick + foe.armorDebuffTicks
              foe.accumulateDamage(5, 'explosive', 'blast')
            }
          }
          fired = true
          break
        }
        case 'yamato_cannon': {
          const tgt = this.world.find(targetId)
          if (e.kind !== 'sc2_battlecruiser' || !tgt || tgt.team === e.team || tgt.team === 2) break
          e.abilityCds.set(abilityId, 71 * HZ)
          e.castAbility = 'yamato_cannon'
          e.castTargetId = tgt.id
          e.castTicks = Math.round(1.4 * HZ)
          e.spellAnim = 'Spell A'; e.spellTicks = e.castTicks + 12
          e.angle = detAtan2(tgt.y - e.y, tgt.x - e.x)
          fired = true
          break
        }
        case 'tactical_jump':
          if (e.kind === 'sc2_battlecruiser' && p) {
            const {x: tx, y: ty} = sc2Destination(e, abilityId, p, this.world.map)
            e.abilityCds.set(abilityId, 71 * HZ)
            e.castAbility = 'tactical_jump'
            e.castPoint = {x: tx, y: ty}
            e.castTicks = Math.round(1.0 * HZ)
            e.finish(true)
            fired = true
          }
          break
        case 'morph_orbital':
          if (e.kind === 'sc2_command_center' && !e.flying && !e.morphTarget && (!e.factory || e.factory.jobs.length === 0)) {
            if (this.world.money[team] < 150) { this.fail(team, '升级星轨指挥总部需要 150 晶矿'); break }
            this.world.money[team] -= 150
            e.morphTarget = 'sc2_orbital_command'; e.morphTicks = e.morphTotal = 25 * HZ
            fired = true
          }
          break
        case 'morph_planetary':
          if (e.kind === 'sc2_command_center' && !e.flying && !e.morphTarget && (!e.factory || e.factory.jobs.length === 0)) {
            if (this.world.money[team] < 150 || this.world.gas[team] < 150) {
              this.fail(team, '升级行星要塞需要 150 晶矿与 150 瓦斯'); break
            }
            this.world.money[team] -= 150; this.world.gas[team] -= 150
            e.morphTarget = 'sc2_planetary_fortress'; e.morphTicks = e.morphTotal = 36 * HZ
            fired = true
          }
          break
        case 'calldown_mule':
          if (e.kind === 'sc2_orbital_command' && !e.flying && p) {
            e.energy -= 50
            const spawn = this.movement.spawn('sc2_mule', team, p)
            const mule = this.world.add('sc2_mule', team, spawn)
            mule.timedLifeTicks = mule.timedLifeMax = 64 * HZ
            const nearMin = this.nearestMineral(spawn)
            if (nearMin) this.assignHarvest(mule, nearMin)
            this.world.emitAbility(abilityId, 'ready', mule, undefined, 'impact', 'pod')
            fired = true
          }
          break
        case 'scanner_sweep':
          if (e.kind === 'sc2_orbital_command' && !e.flying && p) {
            e.energy -= 50
            const r = spec.radius!
            this.world.sweeps.push({x: p.x, y: p.y, r, team, ticksLeft: 12 * HZ})
            this.world.emitAbility(abilityId, 'ready', e, p, 'impact', 'scanner', r)
            fired = true
          }
          break
        case 'extra_supplies': {
          const tgt = this.world.find(targetId)
          if (e.kind !== 'sc2_orbital_command' || !tgt || tgt.team !== team) break
          if ((tgt.kind !== 'sc2_supply_depot' && tgt.kind !== 'sc2_supply_depot_lowered') || tgt.extraSupply) {
            this.fail(team, '请选择未强化的己方补给站'); break
          }
          e.energy -= 50
          tgt.extraSupply = true
          this.world.emitAbility(abilityId, 'ready', tgt, undefined, 'impact', 'pod')
          fired = true
          break
        }
        case 'lower_depot':
          if (e.kind === 'sc2_supply_depot') {
            e.morphKind('sc2_supply_depot_lowered')
            this.world.sc2Data.rebindMorphedActor(e)
            this.world.refresh()
            fired = true
          }
          break
        case 'raise_depot':
          if (e.kind === 'sc2_supply_depot_lowered') {
            const blocked = this.world.actors.some(
              u => u !== e && u.mobile && !u.flying && u.team !== e.team && distance(u, e) < D[u.kind].r + e.maxHp * 0 + 38,
            )
            if (blocked) { this.fail(team, '补给站上方有敌军阻挡'); break }
            e.morphKind('sc2_supply_depot')
            this.world.sc2Data.rebindMorphedActor(e)
            this.world.refresh()
            fired = true
          }
          break
        case 'salvage_bunker':
          if (e.kind === 'sc2_bunker') {
            this.unloadAllCargo(e)
            this.world.money[team] += 75
            e.noKillCredit = true
            e.fatalCause = 'impact'
            e.fatalDeathType = 'salvage'
            this.world.emit('blast', e)
            e.hp = 0
            this.world.actors = this.world.actors.filter(a => a.hp > 0)
            this.world.refresh()
            fired = true
          }
          break
        case 'build_tech_lab':
        case 'build_reactor': {
          if ((e.kind !== 'sc2_barracks' && e.kind !== 'sc2_factory' && e.kind !== 'sc2_starport') || e.flying || this.addonOf(e)) break
          const addonKind: Sc2TerranKind = abilityId === 'build_tech_lab' ? 'sc2_tech_lab' : 'sc2_reactor'
          const mCost = D[addonKind].cost, gCost = SC2_TERRAN_STATS[addonKind].gas
          if (this.world.money[team] < mCost || this.world.gas[team] < gCost) {
            this.fail(team, '资源不足，无法建造挂件'); break
          }
          const addonPos = {x: e.x + ADDON_DX, y: e.y + ADDON_DY}
          if (!siteAllowed(addonKind, addonPos, this.world.actors.filter(a => a !== e), team, this.world.map, this.world.creep, revealAll, this.world.visionRemnants)) {
            this.fail(team, '建筑右侧空间不足或受菌毯阻挡，可先起飞换位再降落'); break
          }
          this.world.money[team] -= mCost
          this.world.gas[team] -= gCost
          const addon = this.world.add(addonKind, team, addonPos)
          addon.hp = Math.round(addon.maxHp * 0.2)
          addon.build = 0
          addon.started = true
          addon.parentId = e.id
          e.addonId = addon.id
          this.world.refresh()
          fired = true
          break
        }
        case 'lift_off': {
          if (!isSc2Kind(e.kind) || !SC2_TERRAN_STATS[e.kind].canLift || e.flying || e.morphTarget) break
          if (e.factory && (e.factory.jobs.length > 0 || e.factory.reactorJob)) {
            this.fail(team, '请先清空生产队列再起飞'); break
          }
          const addon = this.addonOf(e)
          if (addon) {
            addon.parentId = undefined
            e.addonId = undefined
          }
          e.flying = true
          e.finish(true)
          this.world.refresh()
          fired = true
          break
        }
        case 'land_building': {
          if (!e.flying || !p) break
          e.finish(true)
          e.enqueue({action: 'ability', ability: 'land_building', x: p.x, y: p.y})
          fired = true
          break
        }
        case 'repair_target': {
          const tgt = this.world.find(targetId)
          if ((e.kind !== 'sc2_scv' && e.kind !== 'sc2_mule') || !tgt || !this.world.isAlly(tgt.team, team) || !canRepairKind(e.kind, tgt.kind)) break
          e.finish(true)
          e.enqueue({action: 'repair', target: tgt.id})
          fired = true
          break
        }

        // --- Zerg Abilities & Morphs ---
        case 'morph_baneling':
        case 'morph_ravager':
        case 'morph_lurker':
        case 'morph_overseer':
        case 'morph_brood_lord':
        case 'morph_lair':
        case 'morph_hive':
        case 'morph_greater_spire': {
          const targetMap: Readonly<Record<string, [Kind, Sc2TerranKind]>> = {
            morph_baneling: ['sc2_zergling', 'sc2_baneling'],
            morph_ravager: ['sc2_roach', 'sc2_ravager'],
            morph_lurker: ['sc2_hydralisk', 'sc2_lurker'],
            morph_overseer: ['sc2_overlord', 'sc2_overseer'],
            morph_brood_lord: ['sc2_corruptor', 'sc2_brood_lord'],
            morph_lair: ['sc2_hatchery', 'sc2_lair'],
            morph_hive: ['sc2_lair', 'sc2_hive'],
            morph_greater_spire: ['sc2_spire', 'sc2_greater_spire'],
          }
          const pair = targetMap[abilityId]
          if (!pair || e.kind !== pair[0] || e.morphTarget) break
          const nextKind = pair[1]
          const mCost = D[nextKind].cost
          const gCost = SC2_TERRAN_STATS[nextKind].gas
          const popDelta = Math.max(0, Math.ceil(D[nextKind].pop - D[e.kind].pop))
          const {pop, cap} = this.world.population(team)
          if (!ignoreSupply && popDelta > 0 && pop + popDelta > cap) {
            this.fail(team, '补给不足，请孵化王虫'); break
          }
          if (this.world.money[team] < mCost || this.world.gas[team] < gCost) {
            this.fail(team, '晶矿或瓦斯不足，无法变异 ' + D[nextKind].name); break
          }
          this.world.money[team] -= mCost
          this.world.gas[team] -= gCost
          e.finish(true)
          e.morphTarget = nextKind
          e.morphTicks = e.morphTotal = Math.max(24, Math.round(D[nextKind].time * HZ))
          fired = true
          break
        }
        case 'burrow_lurker':
          if (e.kind === 'sc2_lurker' && !e.morphTarget) {
            e.finish(true)
            e.burrowed = true
            e.morphKind('sc2_lurker_burrowed')
            this.world.sc2Data.rebindMorphedActor(e)
            this.world.emitAbility(abilityId, 'ready', e, undefined, 'impact', 'burrow_down')
            fired = true
          }
          break
        case 'unburrow_lurker':
          if (e.kind === 'sc2_lurker_burrowed' && !e.morphTarget) {
            e.burrowed = false
            e.morphKind('sc2_lurker')
            this.world.sc2Data.rebindMorphedActor(e)
            this.world.emitAbility(abilityId, 'ready', e, undefined, 'impact', 'burrow_up')
            fired = true
          }
          break
        case 'spawn_larva': {
          const tgt = this.world.find(targetId) ?? this.world.actors.find(
            h => h.team === team && h.ready && distance(h, e) <= 220 &&
              (h.kind === 'sc2_hatchery' || h.kind === 'sc2_lair' || h.kind === 'sc2_hive'),
          )
          if (
            e.kind !== 'sc2_queen' || !tgt || tgt.team !== team || !tgt.ready ||
            (tgt.kind !== 'sc2_hatchery' && tgt.kind !== 'sc2_lair' && tgt.kind !== 'sc2_hive')
          ) {
            this.fail(team, '请选择己方孵化场 / 虫穴 / 虫巢'); break
          }
          if (tgt.injectTicks > 0) {
            this.fail(team, '这座基地已有幼虫正在孵化')
            break
          }
          if (distance(e, tgt) > sc2Reach(e, abilityId, spec.range, tgt)) {
            beyondReach = true
            break
          }
          if (!freeCast) e.energy -= 25
          e.spellAnim = 'Spell'; e.spellTicks = 16
          tgt.injectTicks = 18 * HZ
          this.world.emitAbility(abilityId, 'ready', tgt, undefined, 'impact', 'queen_inject')
          fired = true
          break
        }
        case 'transfusion': {
          const tgt = this.world.find(targetId)
          if (e.kind !== 'sc2_queen' || !tgt || tgt.team !== team || tgt.hp >= tgt.maxHp) break
          const attrs = isSc2Kind(tgt.kind) ? SC2_TERRAN_STATS[tgt.kind].attributes : ['Biological']
          if (!attrs.includes('Biological') && !isSc2ZergKind(tgt.kind)) {
            this.fail(team, '输血仅对生物单位与异虫建筑有效'); break
          }
          e.energy -= 50
          e.spellAnim = 'Spell'; e.spellTicks = 14
          tgt.hp = Math.min(tgt.maxHp, tgt.hp + 125)
          this.world.emitAbility(abilityId, 'shot', e, tgt, 'impact', 'heal')
          fired = true
          break
        }
        case 'build_creep_tumor': {
          if (e.kind !== 'sc2_queen' || !p) break
          if (!this.world.sees(team, p)) {
            this.fail(team, '需要在己方视野内铺设菌毯肿瘤'); break
          }
          if (!isOnSc2Creep(p, this.world.actors, this.world.creep)) {
            this.fail(team, '菌毯肿瘤必须铺设在已有菌毯上'); break
          }
          if (!this.world.nav.clear(p, p) || this.world.actors.some(a => a.hp > 0 && !a.flying && D[a.kind].building && distance(a, p) < D[a.kind].r + SC2_TUMOR_CLEARANCE)) {
            this.fail(team, '此处地形受阻'); break
          }
          e.energy -= 25
          e.spellAnim = 'Spell'; e.spellTicks = 14
          const tumor = this.world.add('sc2_creep_tumor', team, p)
          tumor.hp = 50
          tumor.build = 0
          tumor.started = true
          tumor.burrowed = true
          tumor.cloaked = true
          this.world.emitAbility(abilityId, 'shot', e, p, 'impact', 'acid')
          this.world.emitAbility(abilityId, 'ready', tumor, undefined, 'impact', 'acid')
          fired = true
          break
        }
        case 'spread_creep_tumor': {
          if (e.kind !== 'sc2_creep_tumor' || !e.ready || e.tumorSpent || !p) break
          if (distance(e, p) > sc2Reach(e, abilityId, spec.range)) {
            this.fail(team, '超出菌毯肿瘤繁殖射程'); break
          }
          if (!this.world.sees(team, p)) {
            this.fail(team, '只能在当前视野内繁殖子菌毯肿瘤'); break
          }
          if (!isOnSc2Creep(p, this.world.actors, this.world.creep)) {
            this.fail(team, '子菌毯肿瘤必须落在已有菌毯上'); break
          }
          if (!this.world.nav.clear(p, p) || this.world.actors.some(a => a.hp > 0 && !a.flying && D[a.kind].building && distance(a, p) < D[a.kind].r + SC2_TUMOR_CLEARANCE)) {
            this.fail(team, '目标位置受阻'); break
          }
          e.tumorSpent = true
          e.spellAnim = 'Cover Spell'; e.spellTicks = 16
          const daughter = this.world.add('sc2_creep_tumor', team, p)
          daughter.hp = 50
          daughter.build = 0
          daughter.started = true
          daughter.burrowed = true
          daughter.cloaked = true
          this.world.emitAbility(abilityId, 'shot', e, p, 'impact', 'acid')
          this.world.emitAbility(abilityId, 'ready', daughter, undefined, 'impact', 'acid')
          fired = true
          break
        }
        case 'generate_creep': {
          if (e.kind !== 'sc2_overlord' && e.kind !== 'sc2_overseer') break
          e.generatingCreep = true
          fired = true
          break
        }
        case 'stop_generate_creep': {
          if (e.kind !== 'sc2_overlord' && e.kind !== 'sc2_overseer') break
          e.generatingCreep = false
          e.creepRings = 0
          e.creepTickAcc = 0
          fired = true
          break
        }
        case 'uproot_crawler': {
          if ((e.kind !== 'sc2_spine_crawler' && e.kind !== 'sc2_spore_crawler') || !e.ready || e.uprooted) break
          e.uprooted = true
          e.offCreepTicks = 0
          e.spellAnim = 'Unburrow'; e.spellTicks = Math.round(1.6 * HZ)
          e.finish(true)
          this.world.emitAbility(abilityId, 'ready', e, undefined, 'impact', 'burrow_up')
          this.world.refresh()
          fired = true
          break
        }
        case 'root_crawler': {
          if ((e.kind !== 'sc2_spine_crawler' && e.kind !== 'sc2_spore_crawler') || !e.uprooted || !p) break
          e.finish(true)
          e.enqueue({action: 'ability', ability: 'root_crawler', x: p.x, y: p.y})
          fired = true
          break
        }
        case 'corrosive_bile': {
          if (e.kind !== 'sc2_ravager' || !p) break
          e.abilityCds.set(abilityId, 7 * HZ)
          e.spellAnim = 'Spell'; e.spellTicks = 12
          e.angle = detAtan2(p.y - e.y, p.x - e.x)
          const ticks = Math.round(1.7 * HZ)
          this.zones.push({kind: 'corrosive_bile', team, x: p.x, y: p.y, r: spec.radius!, ticksLeft: ticks, totalTicks: ticks})
          this.world.emitAbility(abilityId, 'shot', e, p, 'explosive', 'corrosive_bile', 34)
          fired = true
          break
        }
        case 'spawn_locusts': {
          if (e.kind !== 'sc2_swarm_host' || !p) break
          e.abilityCds.set(abilityId, 28 * HZ)
          e.spellAnim = 'Spell'; e.spellTicks = 16
          for (const off of [-20, 20]) {
            const spawn = this.movement.spawn('sc2_locust', team, {x: e.x + off, y: e.y + 18})
            const loc = this.world.add('sc2_locust', team, spawn)
            loc.timedLifeTicks = loc.timedLifeMax = Math.round(18 * HZ)
            loc.enqueue({action: 'advance', x: p.x, y: p.y})
          }
          this.world.emitAbility(abilityId, 'ready', e, undefined, 'impact', 'acid')
          fired = true
          break
        }
        case 'fungal_growth': {
          if (e.kind !== 'sc2_infestor' || !p) break
          e.energy -= 75
          e.spellAnim = 'Spell'; e.spellTicks = 14
          this.world.emitAbility(abilityId, 'shot', e, p, 'explosive', 'acid_burst', 72)
          for (const foe of this.world.actors) {
            if (foe.team === e.team || foe.team === 2 || foe.hp <= 0 || D[foe.kind].building || foe.garrisonId !== undefined) continue
            if (distance(p, foe) <= 72 + D[foe.kind].r) {
              foe.slowTicks = Math.max(foe.slowTicks, 4 * HZ)
              foe.fungalUntil = this.world.tick + 4 * HZ
              foe.empRevealTicks = Math.max(foe.empRevealTicks, 4 * HZ)
              foe.accumulateDamage(30, 'explosive', 'disintegrate')
            }
          }
          fired = true
          break
        }
        case 'abduct': {
          const tgt = this.world.find(targetId)
          if (e.kind !== 'sc2_viper' || !tgt || D[tgt.kind].building || tgt === e) break
          e.energy -= 75
          e.spellAnim = 'Spell'; e.spellTicks = 14
          this.world.emitAbility(abilityId, 'shot', e, tgt, 'impact', 'acid')
          const pullPos = tgt.flying ? {x: e.x, y: e.y} : this.movement.spawn(tgt.kind, tgt.team, {x: e.x, y: e.y})
          if (tgt.sc2Data?.cliffJumpTicks) tgt.sc2Data.clearCliffJump()
          tgt.x = pullPos.x
          tgt.y = pullPos.y
          tgt.route.reset()
          fired = true
          break
        }
        case 'blinding_cloud': {
          if (e.kind !== 'sc2_viper' || !p) break
          e.energy -= 100
          e.spellAnim = 'Spell'; e.spellTicks = 14
          const ticks = 6 * HZ
          this.zones.push({kind: 'blinding_cloud', team, x: p.x, y: p.y, r: spec.radius!, ticksLeft: ticks, totalTicks: ticks})
          this.world.emitAbility(abilityId, 'shot', e, p, 'impact', 'acid_burst', 64)
          fired = true
          break
        }

        // --- Protoss Abilities & Morphs ---
        case 'chrono_boost': {
          const tgt = this.world.find(targetId)
          if (e.kind !== 'sc2_nexus' || !tgt || tgt.team !== team || !tgt.ready || !D[tgt.kind].building) {
            this.fail(team, '请选择己方建筑释放星空加速'); break
          }
          e.energy -= 50
          tgt.chronoTicks = 20 * HZ
          this.world.emitAbility(abilityId, 'ready', tgt, undefined, 'impact', 'chrono_boost')
          fired = true
          break
        }
        case 'morph_warpgate':
          if (e.kind === 'sc2_gateway' && !e.morphTarget && (!e.factory || e.factory.jobs.length === 0)) {
            e.morphTarget = 'sc2_warpgate'; e.morphTicks = e.morphTotal = Math.round(7 * HZ); fired = true
          }
          break
        case 'morph_gateway':
          if (e.kind === 'sc2_warpgate' && !e.morphTarget) {
            e.morphTarget = 'sc2_gateway'; e.morphTicks = e.morphTotal = Math.round(7 * HZ); fired = true
          }
          break
        case 'warp_prism_phasing_mode':
          if (e.kind === 'sc2_warp_prism' && !e.morphTarget) {
            e.finish(true)
            e.morphTarget = 'sc2_warp_prism_phasing'; e.morphTicks = e.morphTotal = Math.round(1.5 * HZ); fired = true
          }
          break
        case 'warp_prism_transport_mode':
          if (e.kind === 'sc2_warp_prism_phasing' && !e.morphTarget) {
            e.morphTarget = 'sc2_warp_prism'; e.morphTicks = e.morphTotal = Math.round(1.5 * HZ); fired = true
          }
          break
        case 'blink':
        case 'psionic_transfer': {
          if ((e.kind !== 'sc2_stalker' && e.kind !== 'sc2_adept') || !p) break
          const cand = sc2Destination(e, abilityId, p)
          const dest = this.movement.spawn(e.kind, team, cand)
          if (!this.world.nav.clear(dest, dest)) {
            this.fail(team, '目标位置地形不可通行'); break
          }
          const transferStyle = abilityId === 'psionic_transfer' ? 'adept_transfer' : 'blink'
          e.abilityCds.set(abilityId, Math.round((abilityId === 'blink' ? 7.1 : 11) * HZ))
          this.world.emitAbility(abilityId, 'ready', e, undefined, 'impact', transferStyle, undefined, 'depart')
          e.x = dest.x
          e.y = dest.y
          e.route.reset()
          this.world.emitAbility(abilityId, 'ready', e, undefined, 'impact', transferStyle, undefined, 'arrive')
          fired = true
          break
        }
        case 'guardian_shield':
          if (e.kind === 'sc2_sentry') {
            e.energy -= 75
            e.guardianShieldTicks = 11 * HZ
            this.world.emitAbility(abilityId, 'ready', e, undefined, 'impact', 'guardian_shield', Math.round(4.5 * SC2_SCALE))
            fired = true
          }
          break
        case 'psi_storm': {
          if (e.kind !== 'sc2_high_templar' || !p) break
          e.energy -= 75
          e.spellAnim = 'Spell'; e.spellTicks = 16
          e.angle = detAtan2(p.y - e.y, p.x - e.x)
          const ticks = Math.round(2.85 * HZ)
          this.zones.push({kind: 'psi_storm', team, x: p.x, y: p.y, r: spec.radius!, ticksLeft: ticks, totalTicks: ticks})
          this.world.emitAbility(abilityId, 'shot', e, p, 'explosive', 'psi_storm', 56)
          fired = true
          break
        }
        case 'feedback': {
          const tgt = this.world.find(targetId)
          if (e.kind !== 'sc2_high_templar' || !tgt || tgt.team === e.team || tgt.maxEnergy <= 0 || tgt.energy < 1) {
            this.fail(team, '反馈需要拥有能量的敌方施法单位'); break
          }
          e.energy -= 50
          e.spellAnim = 'Spell'; e.spellTicks = 14
          const drained = tgt.energy
          tgt.energy = 0
          this.world.emitAbility(abilityId, 'shot', e, tgt, 'impact', 'psi_storm')
          tgt.accumulateDamage(drained, 'impact', 'electrocute')
          this.world.emit('hit', tgt, undefined, 'impact')
          fired = true
          break
        }
        case 'purification_nova': {
          if (e.kind !== 'sc2_disruptor' || !p) break
          e.abilityCds.set(abilityId, 21 * HZ)
          e.spellAnim = 'Spell'; e.spellTicks = 28
          const ticks = Math.round(1.5 * HZ)
          this.zones.push({kind: 'purification_nova', team, x: p.x, y: p.y, r: spec.radius!, ticksLeft: ticks, totalTicks: ticks})
          this.world.emitAbility(abilityId, 'shot', e, p, 'explosive', 'psionic_shock', 52)
          fired = true
          break
        }
        case 'prismatic_alignment':
          if (e.kind === 'sc2_void_ray') {
            e.abilityCds.set(abilityId, 43 * HZ)
            e.prismaticTicks = 14 * HZ
            this.world.emitAbility(abilityId, 'ready', e, undefined, 'impact', 'void_beam')
            fired = true
          }
          break
      }
      if (freeCast) {
        if (e.maxEnergy > 0) e.energy = e.maxEnergy
        e.abilityCds.delete(abilityId)
      }
    }
    if (beyondReach && !fired) return this.fail(team, '目标超出施法距离')
    if (distantGhost && !fired) return this.fail(team, '目标超出幽灵施法距离')
    return fired
  }

  unloadAllCargo(host: Actor): void {
    const ids = host.cargoIds.splice(0, host.cargoIds.length)
    let unloaded = 0
    for (const cid of ids) {
      const passenger = this.world.findAny(cid)
      if (!passenger) continue
      const fly = passenger.kind === 'sc2_reaper' && this.world.spawnsFlying(passenger.kind, passenger.team)
      const drop = fly
        ? this.world.airSpawn(passenger.kind, host)
        : this.movement.spawn(passenger.kind, passenger.team, {x: host.x, y: host.y + D[host.kind].r + 18})
      passenger.garrisonId = undefined
      passenger.sc2Data?.pods?.stow()
      if (fly) passenger.liftReaper()
      passenger.x = drop.x
      passenger.y = drop.y
      passenger.route.reset()
      unloaded++
    }
    if (unloaded > 0) {
      const style = host.kind === 'sc2_overlord' || host.kind === 'sc2_overseer'
        ? 'overlord_unload'
        : 'transport_unload'
      this.world.emitAbility('unload_all', 'ready', host, undefined, 'impact', style)
    }
  }

  assignHarvest(worker: Actor, resource: Actor, append = false): void {
    if (!worker.harvester) return
    if (!append) worker.finish(true)
    worker.harvester.reset()
    worker.harvester.idleTicks = 0
    worker.harvester.activelyWorking = false
    worker.harvester.mine = resource.id
    if (worker.orders.length === 0) worker.route.reset()
    worker.enqueue({action: 'harvest', target: resource.id})
  }

  private findSmartWorkResource(worker: Actor): Actor | undefined {
    const assignedTo = (resId: number) => this.world.actors.filter(
      w => w.team === worker.team && w.hp > 0 && w.id !== worker.id && isSc2WorkerKind(w.kind) &&
        ((w.order?.action === 'harvest' && w.order.target === resId) || w.harvester?.mine === resId || w.garrisonId === resId),
    ).length

    const bases = this.world.actors
      .filter(a => a.team === worker.team && a.hp > 0 && a.ready && !a.flying && isTownHall(a.kind))
      .sort((a, b) => distance(a, worker) - distance(b, worker))

    for (const base of bases) {
      const localMinerals = this.world.actors.filter(
        m => (m.kind === 'sc2_mineral' || m.kind === 'ore') && m.hp > 0 && distance(m, base) <= 560,
      )
      const localGas = this.world.actors.filter(
        g => isGasExtractorKind(g.kind) && g.team === worker.team && g.hp > 0 && g.ready && g.geyserReserve > 0 && distance(g, base) <= 560,
      )
      const localMiners = localMinerals.reduce((sum, m) => sum + assignedTo(m.id), 0)
      if (localMiners >= 6 && localGas.length) {
        const needyGas = localGas
          .map(g => ({g, count: assignedTo(g.id)}))
          .filter(x => x.count < 3)
          .sort((a, b) => a.count - b.count || distance(a.g, worker) - distance(b.g, worker))[0]
        if (needyGas) return needyGas.g
      }
      if (localMinerals.length) {
        let best: Actor | undefined
        let bestScore = Infinity
        for (const m of localMinerals) {
          const count = assignedTo(m.id)
          const busy = Boolean(this.activeMineralWorker(m))
          const score = count * 420 + (busy ? 180 : 0) + distance(worker, m)
          if (score < bestScore) {
            bestScore = score
            best = m
          }
        }
        if (best && assignedTo(best.id) < 3) return best
        if (localGas.length) {
          const needyGas = localGas.find(g => assignedTo(g.id) < 3)
          if (needyGas) return needyGas
        }
        if (best) return best
      }
    }
    return this.nearestMineral(worker)
  }

  private autoResumeWorkerHarvest(worker: Actor): boolean {
    const h = worker.harvester
    if (!h || !isSc2WorkerKind(worker.kind) || worker.hp <= 0 || !worker.ready || worker.garrisonId !== undefined || worker.morphTarget) {
      return false
    }
    if ((h.cargo ?? 0) > 0 || h.gasCargo > 0) {
      const hasBase = this.world.actors.some(a => a.team === worker.team && a.hp > 0 && a.ready && !a.flying && isTownHall(a.kind))
      if (hasBase) {
        worker.route.reset()
        worker.enqueue({action: 'return_cargo'})
        return true
      }
    }
    if (h.mine !== undefined) {
      const prev = this.world.find(h.mine)
      if (prev && (prev.kind === 'sc2_mineral' || prev.kind === 'ore') && prev.hp > 0) {
        const chosen = this.findBetterClusterMineral(worker, prev) ?? prev
        this.assignHarvest(worker, chosen)
        return true
      }
      if (prev && isGasExtractorKind(prev.kind) && prev.team === worker.team && prev.ready && prev.geyserReserve > 0) {
        const gasCount = this.world.actors.filter(
          w => w.team === worker.team && w.hp > 0 && w.id !== worker.id &&
            ((w.order?.action === 'harvest' && w.order.target === prev.id) || w.garrisonId === prev.id),
        ).length
        if (gasCount < 3) {
          this.assignHarvest(worker, prev)
          return true
        }
      }
    }
    const target = this.findSmartWorkResource(worker)
    if (!target) return false
    this.assignHarvest(worker, target)
    return true
  }

  private nearestMineral(from: Pos): Actor | undefined {
    let best: Actor | undefined
    let bestD = Infinity
    for (const a of this.world.actors) {
      if ((a.kind !== 'sc2_mineral' && a.kind !== 'ore') || a.hp <= 0) continue
      const d = distance(from, a)
      if (d < bestD) { bestD = d; best = a }
    }
    return best
  }

  // --- Per-Tick Stepping ---
  stepTimers(): void {
    for (let i = this.world.sweeps.length - 1; i >= 0; i--) {
      if (--this.world.sweeps[i].ticksLeft <= 0) this.world.sweeps.splice(i, 1)
    }
    for (let i = this.zones.length - 1; i >= 0; i--) {
      const z = this.zones[i]
      z.ticksLeft--
      if (z.kind === 'psi_storm') {
        const dmgPerTick = 80 / Math.max(1, z.totalTicks)
        for (const u of this.world.actors) {
          if (u.hp <= 0 || u.team === 2 || D[u.kind].building || u.garrisonId !== undefined) continue
          if (distance(z, u) <= z.r + D[u.kind].r * 0.5) {
            u.accumulateDamage(dmgPerTick, 'explosive', 'electrocute')
          }
        }
        if (z.ticksLeft > 0 && z.ticksLeft % 9 === 0) {
          this.world.emitAbilityImpact(z.kind, z, 'psi_storm')
        }
      } else if (z.kind === 'blinding_cloud') {
        for (const u of this.world.actors) {
          if (u.hp <= 0 || u.team === z.team || u.team === 2 || u.flying || D[u.kind].building || u.garrisonId !== undefined) continue
          if (distance(z, u) <= z.r) u.slowTicks = Math.max(u.slowTicks, 4)
        }
      } else if (z.ticksLeft <= 0 && z.kind === 'corrosive_bile') {
        this.world.emitAbilityImpact(z.kind, z, 'corrosive_bile_impact')
        for (const u of this.world.actors) {
          if (u.hp <= 0 || u.team === 2 || u.garrisonId !== undefined) continue
          if (distance(z, u) <= z.r + D[u.kind].r * 0.5) {
            u.accumulateDamage(60, 'explosive', 'disintegrate')
          }
        }
      } else if (z.ticksLeft <= 0 && z.kind === 'purification_nova') {
        this.world.emitAbilityImpact(z.kind, z, 'psionic_shock')
        for (const u of this.world.actors) {
          if (u.hp <= 0 || u.team === 2 || u.flying || D[u.kind].building || u.garrisonId !== undefined) continue
          if (distance(z, u) <= z.r + D[u.kind].r * 0.5) {
            const dmg = 145 + (u.maxShields > 0 ? 55 : 0)
            u.accumulateDamage(dmg, 'explosive', 'electrocute')
          }
        }
      }
      if (z.ticksLeft <= 0) this.zones.splice(i, 1)
    }
    this.world.sc2Data.stepEffects()
  }

  stepActor(e: Actor, stepCombat: (a: Actor) => void, stepPassives: (a: Actor) => void): void {
    e.moving = false
    if (e.harvester) e.harvester.activelyWorking = false
    e.flash = Math.max(0, e.flash - 1)
    e.cooldown = Math.max(0, e.cooldown - 1)
    e.cooldownAir = Math.max(0, e.cooldownAir - 1)
    e.outOfCombatTicks++
    if (e.stimTicks > 0 && --e.stimTicks === 0 && !e.sc2Data) {
      this.world.emitAbility('stimpack', 'ready', e, undefined, 'impact', 'stimpack_end')
    }
    if (e.afterburnerTicks > 0) e.afterburnerTicks--
    if (e.slowTicks > 0) e.slowTicks--
    if (e.armorDebuffTicks > 0) e.armorDebuffTicks--
    if (e.empRevealTicks > 0) e.empRevealTicks--
    if (e.fieldCloakTicks > 0) e.fieldCloakTicks--
    if (e.chronoTicks > 0) e.chronoTicks--
    if (e.guardianShieldTicks > 0) e.guardianShieldTicks--
    if (e.prismaticTicks > 0) e.prismaticTicks--
    if (e.barrierTicks > 0 && --e.barrierTicks <= 0) e.barrierHp = 0
    if (e.spellTicks > 0 && --e.spellTicks <= 0) e.spellAnim = undefined
    if (e.timedLifeTicks > 0 && --e.timedLifeTicks <= 0) {
      e.noKillCredit = true
      e.accumulateDamage(e.hp + e.shields + 999, 'impact', 'timeout')
      return
    }
    const fastMult = e.team === 0 && this.world.cheats.fastBuild ? 20 : 1
    const freeCast = e.team === 0 && this.world.cheats.freeCast
    if (freeCast) {
      if (e.maxEnergy > 0) e.energy = e.maxEnergy
      if (e.abilityCds.size > 0) e.abilityCds.clear()
      if (e.sc2Data && e.sc2Data.abilCooldownGameSec.size > 0) e.sc2Data.abilCooldownGameSec.clear()
    } else {
      const cdStep = e.chronoTicks > 0 ? 1.5 : 1
      for (const [k, v] of e.abilityCds) {
        const step = k === 'warpgate_cd' ? cdStep : 1
        if (v <= step) e.abilityCds.delete(k)
        else e.abilityCds.set(k, v - step)
      }
    }

    // Energy regeneration & cloak upkeep (Dark Templar / Observer / Creep Tumor permanentCloak costs 0 energy!)
    if (e.maxEnergy > 0 && e.ready && !freeCast) {
      const permCloak = isSc2Kind(e.kind) && Boolean(SC2_TERRAN_STATS[e.kind].permanentCloak)
      if (e.cloaked && !permCloak) {
        e.energy -= 1.1 / HZ
        if (e.energy <= 0) { e.energy = 0; e.cloaked = false }
      } else {
        const regen = (e.kind === 'medic' || e.kind === 'sc2_camp_medic') ? MEDIC.energyRegen : 0.7875
        e.energy = Math.min(e.maxEnergy, e.energy + regen / HZ)
      }
    }

    // Cast windups (Yamato Cannon / Tactical Jump)
    if (e.castAbility) {
      if (--e.castTicks <= 0) {
        const ab = e.castAbility
        e.castAbility = undefined
        if (ab === 'yamato_cannon') {
          const tgt = this.world.find(e.castTargetId)
          if (tgt) {
            this.world.emitAbility(ab, 'shot', e, tgt, 'explosive', 'yamato')
            tgt.accumulateDamage(240, 'explosive', 'blast')
            this.world.emit('hit', tgt, undefined, 'explosive')
          }
        } else if (ab === 'tactical_jump' && e.castPoint) {
          this.world.emitAbility(ab, 'ready', e, undefined, 'impact', 'jump', undefined, 'depart')
          e.x = e.castPoint.x
          e.y = e.castPoint.y
          this.world.emitAbility(ab, 'ready', e, undefined, 'impact', 'jump', undefined, 'arrive')
        }
      }
      return
    }

    // Unfinished buildings / warping-in units:
    // - Terran Add-ons self-build while attached
    // - Zerg buildings self-morph once Drone consumes itself (started = true)
    // - Protoss buildings & WarpGate units self-warp once Probe / WarpGate places warp beacon (started = true)
    if (!e.ready) {
      if (e.kind === 'sc2_tech_lab' || e.kind === 'sc2_reactor') {
        const parent = this.world.find(e.parentId)
        if (parent && parent.ready && !parent.flying) {
          this.advanceBuild(e)
        }
      } else if (e.started && (isSc2ZergKind(e.kind) || isSc2ProtossKind(e.kind))) {
        const fastWarpUnit = !D[e.kind].building
        this.advanceBuild(e, fastWarpUnit ? 3.6 : undefined)
      }
      return
    }

    // Zerg Hatchery / Lair / Hive automatic Larva spawning (up to 3 natural Larva every 11s + Queen inject pop)
    // Bases continue producing larvae while the same structure upgrades.
    if (e.kind === 'sc2_hatchery' || e.kind === 'sc2_lair' || e.kind === 'sc2_hive') {
      if (e.injectTicks > 0 && --e.injectTicks <= 0) {
        this.spawnLarvaeAround(e, 3)
      }
      if (--e.larvaTicks <= 0) {
        e.larvaTicks = 11 * HZ
        const nearbyLarvae = this.world.actors.filter(
          a => a.team === e.team && a.kind === 'sc2_larva' && a.hp > 0 && distance(a, e) < 240,
        ).length
        if (nearbyLarvae < 3) this.spawnLarvaeAround(e, 1)
      }
    }

    // Active morphs (Orbital, Planetary, Siege, Viking, Hellbat, Liberator, Zerg Egg -> Unit, Baneling/Ravager/Lurker/BroodLord/Lair/Hive, WarpGate/Archon)
    if (e.morphTarget) {
      e.morphTicks -= fastMult
      if (e.morphTicks <= 0) {
        const next = e.morphTarget
        const wasEgg = e.kind === 'sc2_egg'
        const wasMobile = e.mobile
        const extraCount = wasEgg ? Math.max(1, e.eggCount) - 1 : 0
        e.morphTarget = undefined
        e.morphTotal = 0
        e.eggTarget = undefined
        e.eggCount = 1
        e.morphKind(next)
        this.world.sc2Data.rebindMorphedActor(e)
        if (wasEgg || next === 'sc2_archon') {
          e.hp = e.maxHp
          e.shields = e.maxShields
        }
        if (wasEgg) {
          this.rallyHatchedZergUnit(e)
          for (let c = 0; c < extraCount; c++) {
            const twinPos = this.movement.spawn(next, e.team, {x: e.x + 22, y: e.y})
            const twin = this.world.add(next, e.team, twinPos)
            twin.angle = e.angle
            this.rallyHatchedZergUnit(twin)
          }
        }
        if (!wasMobile || !e.mobile) this.world.refresh()
        else if (!e.flying) this.world.nav.constrain(e, obstaclePaddingFor(e))
        if (
          !wasEgg &&
          (next === 'sc2_baneling' || next === 'sc2_ravager' || next === 'sc2_lurker' ||
            next === 'sc2_overseer' || next === 'sc2_brood_lord')
        ) {
          this.world.emitAbility('morph_' + next.slice(4), 'ready', e, undefined, 'impact', 'zerg_morph_finish', undefined, 'impact')
        } else {
          this.world.emit('ready', e)
        }
      }
      return
    }

    const powered = !isSc2ProtossKind(e.kind) || !D[e.kind].building ||
      e.kind === 'sc2_nexus' || e.kind === 'sc2_pylon' || e.kind === 'sc2_assimilator' ||
      isInSc2PowerMatrix(e, this.world.actors, e.team)
    const chronoRate = e.chronoTicks > 0 ? 1.5 : 1

    // Active research (paused if Protoss building loses Pylon power!)
    if (e.researchJob && powered) {
      const up = SC2_UPGRADES[e.researchJob]
      if (up) {
        e.researchProgress = Math.min(1, e.researchProgress + (chronoRate * fastMult) / (Math.max(1, up.time) * HZ))
        if (e.researchProgress >= 0.999999) {
          const finished = e.researchJob
          e.researchJob = undefined
          e.researchProgress = 0
          this.completeUpgrade(e.team, finished)
          this.world.emit('ready', e)
        }
      }
    }

    this.stepSc2Autocast(e)
    stepPassives(e)
    if (e.ghost) {
      stepGhostPost(this.world, e, e.ghost)
      return
    }

    // Flying lifted-off building executing land_building order
    if (!D[e.kind].speed && e.flying && e.kind !== 'sc2_warp_prism_phasing') {
      const ord = e.order
      if (ord?.action === 'ability' && ord.ability === 'land_building' && ord.x !== undefined && ord.y !== undefined) {
        const dest = {x: ord.x, y: ord.y}
        if (this.movement.go(e, dest, 10, 1)) {
          const others = this.world.actors.filter(a => a !== e)
          if (siteAllowed(e.kind, dest, others, e.team, this.world.map, this.world.creep, e.team === 0 && this.world.cheats.mapRevealed, this.world.visionRemnants, this.world.allyTeamsOf(e.team))) {
            e.x = dest.x; e.y = dest.y
            e.flying = false
            e.finish(true)
            this.attachNearbyAddon(e)
            this.world.refresh()
          } else {
            const onCreep = footprintTouchesSc2Creep(dest, D[e.kind].r, others, this.world.creep)
            this.fail(e.team, onCreep ? '异虫菌毯阻挡，无法降落建筑' : '降落点受阻，无法降落')
            e.finish(true)
          }
        }
      } else if (ord?.action === 'move' && ord.x !== undefined && ord.y !== undefined) {
        this.movement.moveToOrder(e, 1)
      }
      return
    }

    // Ground / Static structures
    if (!e.mobile) {
      // SC2 Zerg off-creep building bleed (~3 HP/s when all supporting creep beneath a non-townhall structure decays)
      if (
        e.ready &&
        isSc2ZergKind(e.kind) &&
        D[e.kind].building &&
        e.kind !== 'sc2_hatchery' && e.kind !== 'sc2_lair' && e.kind !== 'sc2_hive' &&
        e.kind !== 'sc2_extractor' && e.kind !== 'sc2_creep_tumor' && e.kind !== 'sc2_nydus_network'
      ) {
        if (!this.world.creep.footprintTouchesCreep(e, D[e.kind].r)) {
          e.offCreepTicks++
          if (e.offCreepTicks > HZ) {
            e.accumulateDamage(3 / HZ, 'impact', 'normal')
          }
        } else {
          e.offCreepTicks = 0
        }
      }
      if (isGasExtractorKind(e.kind) && e.ready) {
        this.stepGasChamber(e)
      }
      if (e.factory && powered) this.produce(e, chronoRate * fastMult)
      if (!powered) return
      if (e.sc2Data) {
        this.world.sc2Data.stepStaticStructure(e)
      } else if (isSc2Kind(e.kind) && SC2_TERRAN_STATS[e.kind].weapons.length > 0) {
        stepCombat(e)
      }
      return
    }

    // Mobile unit orders: data-driven SC2 XML units step through Sc2DataRuntime
    const action = e.order?.action
    if (e.uprooted && action === 'ability' && e.order?.ability === 'root_crawler' && e.order.x !== undefined && e.order.y !== undefined) {
      const dest = {x: e.order.x, y: e.order.y}
      const creepMult = this.world.creep.hasCreepAt(e.x, e.y) ? 2.5 : 1.0
      if (distance(e, dest) <= 10 || (e.sc2Data ? this.world.sc2Data.physics.stepMoveTo(e, dest) : this.movement.go(e, dest, 10, creepMult))) {
        const others = this.world.actors.filter(a => a !== e)
        if (isOnSc2Creep(dest, others, this.world.creep) && siteAllowed(e.kind, dest, others, e.team, this.world.map, this.world.creep, e.team === 0 && this.world.cheats.mapRevealed, this.world.visionRemnants, this.world.allyTeamsOf(e.team))) {
          e.x = dest.x
          e.y = dest.y
          e.uprooted = false
          e.offCreepTicks = 0
          e.spellAnim = 'Burrow'
          e.spellTicks = Math.round(1.8 * HZ)
          e.finish(true)
          this.world.emitAbility('root_crawler', 'ready', e, undefined, 'impact', 'burrow_down')
          this.world.refresh()
        } else {
          this.fail(e.team, !isOnSc2Creep(dest, others, this.world.creep) ? '爬虫必须在异虫菌毯上扎根' : '目标点受阻，无法扎根')
          e.finish(true)
        }
      }
      return
    }
    if (e.sc2Data && this.world.sc2Data.stepActor(e)) return
    if (action === 'harvest' || action === 'return_cargo' || action === 'build') { this.stepWorker(e); return }
    if (action === 'repair') { this.stepRepair(e); return }
    if (action === 'load') {
      this.stepLoad(e)
      return
    }
    if (action === 'move' && !e.firebat) {
      const spd = (e.stimTicks > 0 ? 1.5 : 1) * (e.afterburnerTicks > 0 ? 1.7 : 1) * (e.slowTicks > 0 ? 0.5 : 1)
      this.movement.moveToOrder(e, spd)
      return
    }
    if (e.kind === 'medic' || e.kind === 'sc2_camp_medic') return stepMedic(e, this.world, this.movement)
    stepCombat(e)
  }

  private attachNearbyAddon(building: Actor): void {
    if (!isSc2Kind(building.kind) || !SC2_TERRAN_STATS[building.kind].canHaveAddon) return
    const expected = {x: building.x + ADDON_DX, y: building.y + ADDON_DY}
    for (const a of this.world.actors) {
      if (a.team !== building.team || a.hp <= 0 || !a.ready) continue
      if (a.kind !== 'sc2_tech_lab' && a.kind !== 'sc2_reactor') continue
      if (a.parentId !== undefined && this.world.find(a.parentId)) continue
      if (distance(a, expected) <= 36) {
        a.parentId = building.id
        building.addonId = a.id
        return
      }
    }
  }

  private completeUpgrade(team: number, upgradeId: string): void {
    if (!isCombatTeam(team)) return
    // Old queued research must follow the same loadout restrictions as new orders.
    const roster = this.world.rosterFor(team)
    if (!gmAllowsUpgrade(upgradeId, roster, this.world.marauderKit)) return
    this.world.upgrades[team].add(upgradeId)
    for (const b of this.world.actors) {
      if (b.team === team && b.hp > 0 && b.researchJob === upgradeId) {
        const up = SC2_UPGRADES[upgradeId]
        if (up) {
          this.world.money[team] += up.cost
          this.world.gas[team] += up.gas
        }
        b.researchJob = undefined
        b.researchProgress = 0
      }
    }
    if (upgradeId === 'reaper_flight') {
      for (const unit of this.world.actors) {
        if (unit.team === team && unit.kind === 'sc2_reaper') unit.liftReaper()
      }
      return
    }
    this.world.sc2Data.applyUpgrade(team, upgradeId)
  }

  /** GM debug helper: unlocks a single upgrade (auto-completing prior chain steps if needed). */
  unlockUpgradeById(team: 0 | 1, upgradeId: string): boolean {
    if (!SC2_UPGRADES[upgradeId] || !gmAllowsUpgrade(upgradeId, this.world.rosterFor(team), this.world.marauderKit)) return false
    const chain = GM_UPGRADE_CHAINS.find(c => (c.steps as readonly string[]).includes(upgradeId))
    let changed = false
    if (chain) {
      const targetIdx = chain.steps.indexOf(upgradeId)
      for (let i = 0; i <= targetIdx; i++) {
        const stepId = chain.steps[i]
        if (!this.world.upgrades[team].has(stepId)) {
          this.completeUpgrade(team, stepId)
          changed = true
        }
      }
      return changed
    }
    if (this.world.upgrades[team].has(upgradeId)) return false
    this.completeUpgrade(team, upgradeId)
    return true
  }

  /** GM debug helper: unlocks all unit abilities & tactical passives without altering weapon/armor levels. */
  unlockUnitAbilities(team: 0 | 1, race?: Sc2Race): number {
    let added = 0
    const roster = this.world.rosterFor(team)
    for (const item of GM_TECH_ABILITIES) {
      if (race && item.race !== race) continue
      if (!gmAllowsUpgrade(item.id, roster, this.world.marauderKit)) continue
      if (!this.world.upgrades[team].has(item.id)) {
        this.completeUpgrade(team, item.id)
        added++
      }
    }
    return added
  }

  /** GM debug helper: steps weapon/armor/shield chains by +1 tier (authentic SC1/SC2) or straight to Lv.3. */
  stepUpgradeChains(
    team: 0 | 1,
    opts?: {category?: 'weapon' | 'defense'; max?: boolean; race?: Sc2Race},
  ): {unlocked: number; maxTier: number} {
    let unlocked = 0
    let maxTier = 0
    for (const ch of GM_UPGRADE_CHAINS) {
      if (opts?.race && ch.race !== opts.race) continue
      if (opts?.category === 'weapon' && ch.category !== 'weapon') continue
      if (opts?.category === 'defense' && ch.category === 'weapon') continue
      if (opts?.max) {
        for (const stepId of ch.steps) {
          if (!this.world.upgrades[team].has(stepId)) {
            this.completeUpgrade(team, stepId)
            unlocked++
          }
        }
        maxTier = 3
      } else {
        let level = 0
        for (let i = 0; i < ch.steps.length; i++) {
          const stepId = ch.steps[i]
          if (this.world.upgrades[team].has(stepId)) {
            level = i + 1
          } else {
            this.completeUpgrade(team, stepId)
            unlocked++
            level = i + 1
            break
          }
        }
        if (level > maxTier) maxTier = level
      }
    }
    return {unlocked, maxTier}
  }

  /** GM debug helper: steps or maxes one specific weapon/armor/shield chain. */
  stepSingleChain(
    team: 0 | 1,
    chainKey: string,
    max = false,
  ): {nameZh: string; level: number; newlyUnlocked: boolean} | undefined {
    const ch = GM_UPGRADE_CHAINS.find(c => c.key === chainKey)
    if (!ch) return undefined
    let newlyUnlocked = false
    let level = 0
    if (max) {
      for (const stepId of ch.steps) {
        if (!this.world.upgrades[team].has(stepId)) {
          this.completeUpgrade(team, stepId)
          newlyUnlocked = true
        }
      }
      level = 3
    } else {
      for (let i = 0; i < ch.steps.length; i++) {
        const stepId = ch.steps[i]
        if (this.world.upgrades[team].has(stepId)) {
          level = i + 1
        } else {
          this.completeUpgrade(team, stepId)
          newlyUnlocked = true
          level = i + 1
          break
        }
      }
    }
    return {nameZh: ch.nameZh, level, newlyUnlocked}
  }

  /** GM debug helper: unlocks all SC2 unit abilities & Lv.3 stat upgrades (in ascending chain order) immediately. */
  unlockAllUpgrades(team: 0 | 1, race?: Sc2Race): number {
    let added = 0
    added += this.unlockUnitAbilities(team, race)
    added += this.stepUpgradeChains(team, {max: true, race}).unlocked
    return added
  }

  /** GM debug helper: instantly completes active constructions, research jobs, morphs, and queued training for a team. */
  finishActiveWork(team: 0 | 1): number {
    let count = 0
    let refreshNeeded = false
    for (const a of this.world.actors.slice()) {
      if (a.team !== team || a.hp <= 0) continue
      if (!a.ready) {
        if (!a.started) {
          this.startFoundation(a, a)
          for (const w of this.world.actors) {
            if (w.team === team && w.hp > 0 && w.order?.action === 'build' && w.order.target === a.id) {
              if (w.kind === 'sc2_drone') {
                w.finish(true)
                w.noKillCredit = true
                w.fatalDeathType = 'remove'
                w.accumulateDamage(w.hp + 999, 'impact', 'remove', true)
              } else {
                w.finish()
              }
            }
          }
        }
        a.build = 1
        a.builderId = undefined
        a.hp = a.maxHp
        if (a.maxShields > 0) a.shields = a.maxShields
        for (const w of this.world.actors) {
          if (w.team === team && w.hp > 0 && w.order?.action === 'build' && w.order.target === a.id) {
            w.finish()
          }
        }
        refreshNeeded = true
        count++
      }
      if (a.researchJob) {
        const job = a.researchJob
        a.researchJob = undefined
        a.researchProgress = 0
        this.unlockUpgradeById(team, job)
        count++
      }
      if (a.morphTarget) {
        const next = a.morphTarget
        const wasEgg = a.kind === 'sc2_egg'
        const extraCount = wasEgg ? Math.max(1, a.eggCount) - 1 : 0
        a.morphTarget = undefined
        a.morphTicks = 0
        a.morphTotal = 0
        a.eggTarget = undefined
        a.eggCount = 1
        a.morphKind(next)
        this.world.sc2Data.rebindMorphedActor(a)
        if (wasEgg || next === 'sc2_archon') {
          a.hp = a.maxHp
          a.shields = a.maxShields
        }
        if (wasEgg) {
          this.rallyHatchedZergUnit(a)
          for (let c = 0; c < extraCount; c++) {
            const twinPos = this.movement.spawn(next, a.team, {x: a.x + 22, y: a.y})
            const twin = this.world.add(next, a.team, twinPos)
            twin.angle = a.angle
            this.rallyHatchedZergUnit(twin)
          }
        }
        refreshNeeded = true
        count++
      }
      if (a.factory && (a.factory.jobs.length > 0 || a.factory.reactorJob)) {
        let guard = 0
        while ((a.factory.jobs.length > 0 || a.factory.reactorJob) && guard++ < 12) {
          this.produce(a, 99999)
          count++
        }
      }
    }
    if (refreshNeeded) this.world.refresh()
    return count
  }

  private rallyHatchedZergUnit(unit: Actor): void {
    const hatch = this.world.actors
      .filter(a => a.team === unit.team && a.ready && (a.kind === 'sc2_hatchery' || a.kind === 'sc2_lair' || a.kind === 'sc2_hive'))
      .sort((a, b) => distance(a, unit) - distance(b, unit))[0]
    const rally = hatch?.factory?.rally
    if (unit.kind === 'sc2_drone') {
      if (rally) {
        const hitResource = this.world.actors.find(
          a => a.hp > 0 && distance(a, rally) < 58 &&
            (a.kind === 'sc2_mineral' || (isGasExtractorKind(a.kind) && a.team === unit.team && a.ready)),
        )
        if (hitResource) { this.assignHarvest(unit, hitResource); return }
        const dest = this.movement.rallySlot(unit.kind, unit.team, rally)
        unit.enqueue({action: 'move', x: dest.x, y: dest.y})
        return
      }
      if (!this.world.humanTeams.has(unit.team)) {
        const nearMin = this.nearestMineral(hatch ?? unit)
        if (nearMin) this.assignHarvest(unit, nearMin)
      }
    } else if (rally && unit.kind !== 'sc2_overlord') {
      const dest = unit.flying ? rally : this.movement.rallySlot(unit.kind, unit.team, rally)
      unit.enqueue({action: 'advance', x: dest.x, y: dest.y})
    }
  }

  private advanceBuild(site: Actor, customDurationSec?: number): boolean {
    const prevBuild = site.build
    const fastMult = site.team === 0 && this.world.cheats.fastBuild ? 20 : 1
    const durationTicks = Math.max(16, (customDurationSec ?? D[site.kind].time) * HZ)
    site.build = Math.min(1, site.build + fastMult / durationTicks)
    site.hp = Math.min(site.maxHp, site.hp + site.maxHp * 0.90 * fastMult / durationTicks)
    if (site.maxShields > 0) {
      site.shields = Math.min(site.maxShields, site.shields + site.maxShields * 0.90 * fastMult / durationTicks)
    }
    if (
      D[site.kind].building && !isSc2ZergKind(site.kind) && !isSc2ProtossKind(site.kind) &&
      ((prevBuild < 0.34 && site.build >= 0.34) || (prevBuild < 0.68 && site.build >= 0.68))
    ) {
      this.world.emit('ready', site, undefined, 'impact', 'terran_build_stage', D[site.kind].r)
    }
    if (site.build >= 0.999999) {
      site.build = 1
      site.builderId = undefined
      site.hp = Math.min(site.maxHp, Math.round(site.hp))
      if (site.maxShields > 0) site.shields = Math.min(site.maxShields, Math.round(site.shields))
      const endStyle = D[site.kind].building
        ? (isSc2ZergKind(site.kind) ? 'zerg_build_end' : isSc2ProtossKind(site.kind) ? 'protoss_build_end' : 'terran_build_end')
        : undefined
      this.world.emit('ready', site, undefined, 'impact', endStyle, D[site.kind].r)
      this.world.campaignHooks?.onUnitConstructed?.(site)
      return true
    }
    return false
  }

  private startFoundation(site: Actor, builder: Actor): void {
    if (site.started) return
    site.started = true
    const clearR = D[site.kind].r + 16
    for (const u of this.world.actors) {
      if (u.hp <= 0 || !u.mobile || u.flying || u.garrisonId !== undefined) continue
      if (builder.kind === 'sc2_drone' && u.id === builder.id) continue
      if (u.sc2Data?.cliffJumpTicks) continue
      const minDist = u.id === builder.id && builder.kind === 'sc2_probe'
        ? D[site.kind].r + D[u.kind].r
        : D[site.kind].r + D[u.kind].r + 6
      const dx = u.x - site.x
      const dy = u.y - site.y
      const d = detHypot(dx, dy)
      if (d < minDist) {
        const ang = d > 1 ? detAtan2(dy, dx) : (u.id * 1.618)
        const targetPos = {x: site.x + detCos(ang) * clearR, y: site.y + detSin(ang) * clearR}
        const safe = this.movement.spawn(u.kind, u.team, targetPos)
        u.x = safe.x
        u.y = safe.y
        u.route.reset()
      }
    }
    this.world.refresh()
  }

  private activeMineralWorker(mineral: Actor): Actor | undefined {
    if (mineral.activeMinerId === undefined) return undefined
    const cur = this.world.find(mineral.activeMinerId)
    if (
      !cur || cur.kind === 'sc2_mule' ||
      cur.order?.action !== 'harvest' || cur.order.target !== mineral.id ||
      (cur.harvester?.cargo ?? 0) > 0 || (cur.harvester?.gasCargo ?? 0) > 0 ||
      distance(cur, mineral) > D[mineral.kind].r + 38
    ) {
      mineral.activeMinerId = undefined
      return undefined
    }
    return cur
  }

  private findBetterClusterMineral(worker: Actor, busyMineral: Actor): Actor | undefined {
    const cluster = this.world.actors.filter(
      m => m.kind === 'sc2_mineral' && m.hp > 0 && m.id !== busyMineral.id && distance(m, busyMineral) <= 225,
    )
    if (!cluster.length) return undefined
    const assignedCount = (patchId: number) => this.world.actors.filter(
      w => w.team === worker.team && w.hp > 0 && isSc2WorkerKind(w.kind) &&
        ((w.order?.action === 'harvest' && w.order.target === patchId) || w.harvester?.mine === patchId),
    ).length
    const curAssigned = assignedCount(busyMineral.id)

    let best: Actor | undefined
    let bestScore = Infinity
    for (const m of cluster) {
      const busy = !!this.activeMineralWorker(m)
      const count = assignedCount(m.id)
      // Always pair onto an empty 0-worker patch; if current patch has >2 workers, spill onto any <2-worker patch
      const eligible = (!busy && count === 0) || (curAssigned > 2 && count < 2)
      if (!eligible) continue
      const score = count * 400 + (busy ? 220 : 0) + distance(worker, m)
      if (score < bestScore) {
        bestScore = score
        best = m
      }
    }
    return best
  }

  private activeGasWorker(extractor: Actor): Actor | undefined {
    if (extractor.activeMinerId === undefined) return undefined
    const cur = this.world.findAny(extractor.activeMinerId)
    if (!cur || cur.hp <= 0 || cur.garrisonId !== extractor.id) {
      extractor.activeMinerId = undefined
      return undefined
    }
    return cur
  }

  private stepGasChamber(extractor: Actor): void {
    const miner = this.activeGasWorker(extractor)
    if (!miner || !miner.harvester) {
      extractor.activeMinerId = undefined
      return
    }
    if (--miner.harvester.gasInsideTicks > 0) return

    const prevReserve = extractor.geyserReserve
    const yieldGas = Math.min(4, extractor.geyserReserve)
    miner.harvester.gasCargo = yieldGas
    extractor.geyserReserve = Math.max(0, extractor.geyserReserve - yieldGas)
    const host = this.world.findAny(extractor.hostGeyserId)
    if (host) host.geyserReserve = extractor.geyserReserve
    if (prevReserve > 0 && extractor.geyserReserve <= 0) {
      this.world.emit('ready', extractor, undefined, 'impact', 'gas_depleted', D[extractor.kind].r)
    }

    const base = this.world.actors
      .filter(a => a.team === miner.team && a.ready && !a.flying && isTownHall(a.kind))
      .sort((a, b) => distance(a, extractor) - distance(b, extractor))[0]
    const exitAng = base
      ? detAtan2(base.y - extractor.y, base.x - extractor.x)
      : (miner.team ? 2.5 : -0.64)
    const rawExit = {
      x: extractor.x + detCos(exitAng) * (D[extractor.kind].r + D[miner.kind].r + 8),
      y: extractor.y + detSin(exitAng) * (D[extractor.kind].r + D[miner.kind].r + 8),
    }
    const exitPos = this.movement.spawn(miner.kind, miner.team, rawExit)
    miner.garrisonId = undefined
    extractor.activeMinerId = undefined
    miner.x = exitPos.x
    miner.y = exitPos.y
    miner.angle = miner.hullAngle = exitAng
    miner.route.reset()
    const gasStyle = extractor.kind === 'sc2_extractor'
      ? 'gas_zerg'
      : extractor.kind === 'sc2_assimilator'
        ? 'gas_protoss'
        : 'gas_terran'
    this.world.emit('ready', extractor, miner, 'impact', gasStyle, D[extractor.kind].r)
  }

  private produce(building: Actor, rate = 1): void {
    if (!building.factory) return
    const finished = building.factory.stepWithReactor(this.hasReadyReactor(building), rate)
    for (const unitKind of finished) {
      const rally = building.factory.rally
      const dir = rally ? detAtan2(rally.y - building.y, rally.x - building.x) : (building.team ? 2.5 : -0.64)
      const r = D[building.kind].r + D[unitKind].r + 14
      const raw = {x: building.x + detCos(dir) * r, y: building.y + detSin(dir) * r}
      const pos = this.world.spawnsFlying(unitKind, building.team)
        ? (unitKind === 'sc2_reaper' ? this.world.airSpawn(unitKind, raw) : raw)
        : this.movement.spawn(unitKind, building.team, raw)
      const unit = this.world.add(unitKind, building.team, pos)
      unit.angle = dir
      this.world.emit('ready', unit)
      this.world.campaignHooks?.onUnitTrained?.(unit, building)

      if (isSc2WorkerKind(unitKind)) {
        if (rally) {
          const hitResource = this.world.actors.find(
            a => a.hp > 0 && distance(a, rally) < 58 &&
              (a.kind === 'sc2_mineral' || (isGasExtractorKind(a.kind) && a.team === building.team && a.ready)),
          )
          if (hitResource) { this.assignHarvest(unit, hitResource); continue }
          const dest = this.movement.rallySlot(unit.kind, unit.team, rally)
          unit.enqueue({action: 'move', x: dest.x, y: dest.y})
        } else if (!this.world.humanTeams.has(building.team)) {
          const nearMin = this.nearestMineral(building)
          if (nearMin) this.assignHarvest(unit, nearMin)
        }
      } else if (rally) {
        const dest = unit.flying ? rally : this.movement.rallySlot(unit.kind, unit.team, rally)
        unit.enqueue({action: 'advance', x: dest.x, y: dest.y})
      }
    }
  }

  private moveActorTo(e: Actor, target: Pos, reach: number): boolean {
    return e.sc2Data
      ? this.world.sc2Data.physics.stepMoveTo(e, target, reach)
      : this.movement.go(e, target, reach)
  }

  private stepWorker(e: Actor): void {
    const order = e.order
    const harvest = e.harvester
    if (!order || !harvest) return

    // Race-authentic StarCraft 3-Race construction:
    // - Protoss Probe: approaches footprint rim, halts facing the warp anchor to channel & ignite the Khalai psionic rift,
    //   and then waits idle beside the warping structure unless follow-up orders were Shift-queued!
    // - Zerg Drone: walks into center of buildPos and morphs its own body into the ZergBuild biological cocoon!
    // - Terran SCV: 1 SCV per site, roams 6 perimeter welding points around TerranBuild scaffolding; supports Halt & Resume!
    if (order.action === 'build') {
      const site = this.world.find(order.target)
      const probeFollowThrough = e.kind === 'sc2_probe' && !!site && site.started && !site.ready &&
        site.builderId === e.id && site.buildRoamTicks > 0
      if (!site || site.ready || (e.kind === 'sc2_probe' && site.started && !probeFollowThrough)) {
        e.finish()
        if (e.orders.length === 0) {
          if (site && isGasExtractorKind(site.kind) && site.ready && site.team === e.team && site.geyserReserve > 0) {
            this.assignHarvest(e, site)
          } else if (e.kind !== 'sc2_probe' || !this.world.humanTeams.has(e.team)) {
            this.autoResumeWorkerHarvest(e)
          }
        }
        return
      }

      if (e.kind === 'sc2_drone') {
        const droneReach = isGasExtractorKind(site.kind) ? D[site.kind].r + 22 : 16
        if (!this.moveActorTo(e, site, droneReach)) return
        this.startFoundation(site, e)
        this.world.emit('ready', site, undefined, 'impact', 'zerg_build_start', D[site.kind].r)
        e.finish(true)
        e.noKillCredit = true
        e.fatalDeathType = 'remove'
        e.accumulateDamage(e.hp + 999, 'impact', 'remove')
        return
      }

      if (e.kind === 'sc2_probe') {
        const fastBuild = e.team === 0 && this.world.cheats.fastBuild
        const minEdge = D[site.kind].r + D[e.kind].r + 1
        const edgeReach = D[site.kind].r + D[e.kind].r + 3

        if (!site.started) {
          const dist = distance(e, site)
          if (dist < minEdge && e.route.stuck <= 12) {
            const baseAng = dist > 1 ? detAtan2(e.y - site.y, e.x - site.x) : (e.angle + Math.PI)
            const obsPad = obstaclePaddingFor(e)
            let rimPos: Pos | undefined
            for (const off of [0, 0.7854, -0.7854, 1.5708, -1.5708, 2.3562, -2.3562, Math.PI]) {
              const cand = {
                x: site.x + detCos(baseAng + off) * edgeReach,
                y: site.y + detSin(baseAng + off) * edgeReach,
              }
              if (this.world.nav.clear(cand, cand, undefined, obsPad)) {
                rimPos = cand
                break
              }
            }
            if (rimPos && !this.moveActorTo(e, rimPos, 3)) {
              site.buildSpotIdx = 0
              return
            }
          } else if (dist > edgeReach + 1 && !this.moveActorTo(e, site, edgeReach)) {
            site.buildSpotIdx = 0
            return
          }

          e.moving = false
          if (e.sc2Data) e.sc2Data.currentSpeed = 0
          const desiredYaw = detAtan2(site.y - e.y, site.x - e.x)
          const turnErr = e.sc2Data
            ? this.world.sc2Data.physics.turnToward(e, desiredYaw, true)
            : ((e.angle = e.hullAngle = desiredYaw), 0)
          if (turnErr > 0.14) {
            site.buildSpotIdx = 0
            return
          }

          // Phase 1: Stationary pincer-open warp-anchor charge (~0.65s = 13 ticks at 20 Hz)
          site.builderId = e.id
          harvest.activelyWorking = true
          e.spellAnim = 'Work'
          e.spellTicks = 6
          if (site.buildSpotIdx === 0 || site.buildSpotIdx === 7) {
            this.world.emit('mine', e, site, 'impact', 'probe_mine')
          }
          site.buildSpotIdx++
          const chargeTicks = fastBuild ? 2 : 13
          if (site.buildSpotIdx < chargeTicks) return

          // Ignite the Khalai psionic singularity (`ProtossBuildingBirth` Stand Build Start)
          this.startFoundation(site, e)
          this.world.emit('mine', e, site, 'impact', 'probe_mine')
          this.world.emit('ready', site, undefined, 'impact', 'protoss_build_start', D[site.kind].r)
          site.builderId = e.id
          site.buildRoamTicks = fastBuild ? 1 : 11
          e.spellAnim = 'Work'
          e.spellTicks = site.buildRoamTicks + 2
          return
        }

        // Phase 2: Post-ignition warp stabilization (~0.55s = 11 ticks) while singularity blooms
        e.moving = false
        if (e.sc2Data) e.sc2Data.currentSpeed = 0
        const desiredYaw = detAtan2(site.y - e.y, site.x - e.x)
        if (e.sc2Data) this.world.sc2Data.physics.turnToward(e, desiredYaw, true)
        else e.angle = e.hullAngle = desiredYaw
        harvest.activelyWorking = true
        e.spellAnim = 'Work'
        e.spellTicks = Math.max(2, site.buildRoamTicks)
        if (--site.buildRoamTicks <= 0) {
          site.builderId = undefined
          e.spellAnim = undefined
          e.spellTicks = 0
          e.finish()
          if (e.orders.length === 0) {
            if (this.world.humanTeams.has(e.team)) {
              harvest.mine = undefined
            } else {
              this.autoResumeWorkerHarvest(e)
            }
          }
        }
        return
      }

      // Terran SCV construction (1 active welder per structure)
      if (site.builderId !== undefined && site.builderId !== e.id) {
        const other = this.world.find(site.builderId)
        if (other && other.order?.action === 'build' && other.order.target === site.id) {
          e.finish()
          return
        }
      }
      site.builderId = e.id

      if (!site.started) {
        if (!this.moveActorTo(e, site, D[site.kind].r + 22)) return
        this.startFoundation(site, e)
        this.world.emit('ready', site, undefined, 'impact', 'terran_build_start', D[site.kind].r)
        site.buildSpotIdx = site.id % 6
        site.buildRoamTicks = Math.round(3.2 * HZ)
      }

      if (--site.buildRoamTicks <= 0) {
        site.buildSpotIdx = (site.buildSpotIdx + 1 + (site.id % 2)) % 6
        site.buildRoamTicks = Math.round(3.4 * HZ)
        e.route.reset()
      }
      const spotAngles = [0.35, 1.42, 2.48, 3.55, 4.62, 5.52]
      const ang = spotAngles[site.buildSpotIdx % spotAngles.length]
      const weldR = D[site.kind].r + 20
      const spot = {x: site.x + detCos(ang) * weldR, y: site.y + detSin(ang) * weldR}
      const distToSite = distance(e, site)

      if (distToSite > D[site.kind].r + 38) {
        this.moveActorTo(e, site, D[site.kind].r + 23)
        return
      }
      if (distance(e, spot) > 15 && this.world.nav.clear(spot, spot)) {
        this.moveActorTo(e, spot, 11)
      } else {
        e.angle = e.hullAngle = detAtan2(site.y - e.y, site.x - e.x)
        harvest.activelyWorking = true
        if (this.world.tick % 8 === 0) this.world.emit('mine', e, site, 'impact', 'scv_weld')
      }
      if (this.advanceBuild(site)) {
        e.finish()
        if (e.orders.length === 0) {
          if (isGasExtractorKind(site.kind) && site.geyserReserve > 0) this.assignHarvest(e, site)
          else if (!this.world.humanTeams.has(e.team)) this.autoResumeWorkerHarvest(e)
        }
      }
      return
    }

    // Deliver carried minerals or gas to nearest ready Town Hall (harvest return leg OR explicit return_cargo)
    if (order.action === 'return_cargo' || (harvest.cargo ?? 0) > 0 || harvest.gasCargo > 0) {
      if ((harvest.cargo ?? 0) <= 0 && harvest.gasCargo <= 0) {
        e.finish()
        return
      }
      const bases = this.world.actors
        .filter(a => a.team === e.team && a.ready && !a.flying && isTownHall(a.kind))
        .sort((a, b) => distance(a, e) - distance(b, e))
      const base = (order.action === 'return_cargo' && bases.find(a => a.id === order.target)) || bases[0]
      if (!base) return
      if (this.moveActorTo(e, base, D[base.kind].r + 24)) {
        if ((harvest.cargo ?? 0) > 0) {
          this.world.money[e.team] += harvest.unload()
          this.world.campaignHooks?.onPlayerPropChanged?.(e.team, 'minerals')
        }
        if (harvest.gasCargo > 0) {
          this.world.gas[e.team] += harvest.unloadGas()
          this.world.campaignHooks?.onPlayerPropChanged?.(e.team, 'gas')
        }
        e.route.reset()
        if (order.action === 'return_cargo') {
          e.finish()
          if (e.orders.length === 0) {
            this.autoResumeWorkerHarvest(e)
          }
        }
      }
      return
    }

    // Gather from Mineral Field or Vespene Gas Building
    let target = this.world.find(order.target)
    if (!target) {
      e.finish()
      if (e.orders.length === 0) this.autoResumeWorkerHarvest(e)
      return
    }
    if (isGasExtractorKind(target.kind)) {
      if (!target.ready || target.geyserReserve <= 0 || target.team !== e.team) {
        e.finish()
        if (e.orders.length === 0) this.autoResumeWorkerHarvest(e)
        return
      }
      if (!this.moveActorTo(e, target, D[target.kind].r + 23)) return
      e.angle = e.hullAngle = detAtan2(target.y - e.y, target.x - e.x)
      if (this.activeGasWorker(target)) {
        // Wait right outside the Refinery entrance while another worker is inside the chamber
        e.moving = false
        return
      }
      // Step inside the Refinery / Extractor / Assimilator chamber for ~2.0s Faster!
      target.activeMinerId = e.id
      e.garrisonId = target.id
      e.moving = false
      harvest.gasInsideTicks = Math.round(1.98 * HZ)
      e.route.reset()
      return
    }

    if (target.kind !== 'sc2_mineral' && target.kind !== 'ore') { e.finish(); return }

    // 1-Worker-Per-Mineral-Patch lock & Smart Neighbor Auto-Pairing (MULE bypasses queue per SC2 XML!)
    if (e.kind !== 'sc2_mule' && distance(e, target) <= 96) {
      const occupant = this.activeMineralWorker(target)
      if (occupant && occupant.id !== e.id) {
        const better = this.findBetterClusterMineral(e, target)
        if (better) {
          order.target = harvest.mine = better.id
          harvest.reset()
          e.route.reset()
          target = better
        } else {
          // Paired 2nd worker waits calmly right outside the active miner's collision disk until crystal slot opens
          const waitReach = e.kind === 'sc2_probe' ? D[target.kind].r + 52 : D[target.kind].r + 48
          if (distance(e, target) > waitReach + 2) {
            this.moveActorTo(e, target, waitReach)
          } else {
            e.moving = false
            e.angle = e.hullAngle = detAtan2(target.y - e.y, target.x - e.x)
          }
          return
        }
      }
    }

    const mineReach = e.kind === 'sc2_probe' ? D[target.kind].r + 26 : D[target.kind].r + 22
    if (!this.moveActorTo(e, target, mineReach)) return
    if (e.kind !== 'sc2_mule') {
      const occupant = this.activeMineralWorker(target)
      if (occupant && occupant.id !== e.id) {
        e.moving = false
        e.angle = e.hullAngle = detAtan2(target.y - e.y, target.x - e.x)
        return
      }
      target.activeMinerId = e.id
    }
    e.angle = e.hullAngle = detAtan2(target.y - e.y, target.x - e.x)
    harvest.activelyWorking = true
    const yieldAmt = e.kind === 'sc2_mule' ? 25 : 5
    const cycleSec = e.kind === 'sc2_mule' ? 2.0 : 1.98
    const mineStyle = e.kind === 'sc2_mule'
      ? 'mule_mine'
      : e.kind === 'sc2_drone'
        ? 'drone_mine'
        : e.kind === 'sc2_probe'
          ? 'probe_mine'
          : 'scv_mine'
    const prevPatchHp = target.hp
    if (harvest.extract(target, yieldAmt, cycleSec)) this.world.emit('mine', e, target, 'impact', mineStyle)
    if (prevPatchHp > 0 && target.hp <= 0) {
      this.world.emit('ready', e, target, 'impact', 'mineral_depleted')
    }
    if ((harvest.cargo ?? 0) > 0) {
      if (target.activeMinerId === e.id) target.activeMinerId = undefined
      e.route.reset()
    }
  }

  private stepRepair(e: Actor): void {
    const tgt = this.world.find(e.order?.target)
    if (!tgt || tgt.kind === 'medic' || !this.world.isAlly(tgt.team, e.team) || !tgt.ready || tgt.hp >= tgt.maxHp) {
      e.finish()
      if (e.orders.length === 0) this.autoResumeWorkerHarvest(e)
      return
    }
    if (!canRepairKind(e.kind, tgt.kind)) {
      e.finish()
      if (e.orders.length === 0) this.autoResumeWorkerHarvest(e)
      return
    }
    if (!this.moveActorTo(e, tgt, D[tgt.kind].r + 24)) return
    e.angle = e.hullAngle = detAtan2(tgt.y - e.y, tgt.x - e.x)
    if (e.harvester) e.harvester.activelyWorking = true
    const heal = Math.min(tgt.maxHp - tgt.hp, 24 / HZ)
    const frac = heal / Math.max(1, tgt.maxHp)
    const mCost = D[tgt.kind].cost * 0.25 * frac
    const gCost = (isSc2Kind(tgt.kind) ? SC2_TERRAN_STATS[tgt.kind].gas : 0) * 0.25 * frac
    if (this.world.money[e.team] < mCost || this.world.gas[e.team] < gCost) {
      e.finish()
      if (e.orders.length === 0) this.autoResumeWorkerHarvest(e)
      return
    }
    this.world.money[e.team] = Math.max(0, this.world.money[e.team] - mCost)
    this.world.gas[e.team] = Math.max(0, this.world.gas[e.team] - gCost)
    tgt.hp = Math.min(tgt.maxHp, tgt.hp + heal)
    if (this.world.tick % 10 === 0) this.world.emit('mine', e, tgt, 'impact', 'scv_weld')
    if (tgt.hp >= tgt.maxHp) {
      e.finish()
      if (e.orders.length === 0) this.autoResumeWorkerHarvest(e)
    }
  }

  private stepLoad(e: Actor): void {
    const host = this.world.find(e.order?.target)
    if (e.flying || !host || host.team !== e.team || !host.ready || !isSc2Kind(host.kind)) {
      e.finish()
      return
    }
    const cap = SC2_TERRAN_STATS[host.kind].cargoCap ?? 0
    const used = host.cargoIds.reduce((sum, cid) => {
      const p = this.world.findAny(cid)
      return sum + (p ? cargoSize(p.kind) : 0)
    }, 0)
    const size = cargoSize(e.kind)
    if (host.kind === 'sc2_bunker' ? host.cargoIds.length >= cap : used + size > cap) {
      e.finish()
      return
    }
    const reached = e.sc2Data
      ? this.world.sc2Data.physics.stepMoveTo(e, host, D[host.kind].r + 26)
      : this.movement.go(e, host, D[host.kind].r + 26)
    if (!reached) return
    e.finish(true)
    e.sc2Data?.pods?.stow()
    e.garrisonId = host.id
    host.cargoIds.push(e.id)
    const loadStyle = host.kind === 'sc2_overlord' || host.kind === 'sc2_overseer'
      ? 'overlord_load'
      : 'transport_load'
    this.world.emit('ready', host, undefined, 'impact', loadStyle)
  }
}
