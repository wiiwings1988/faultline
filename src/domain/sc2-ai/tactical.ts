// PLACEHOLDER_SC2: Per-unit Tactical AI (spellcasting, mode transforms, blink/retreat micro & hazard dodging)
// ported from StarCraft II (3.1.4 LotV) TactTerrAI.galaxy, TactZergAI.galaxy, TactProtAI.galaxy,
// TacticalData.xml, TargetFindData.xml & ValidatorData.xml, plus bespoke Firebat-07 push/cease integration.
import type { Actor } from '../actor.ts'
import { ghostPriority } from '../ghost.ts'
import { distance } from '../path.ts'
import type { Sc2Engine } from '../sc2-economy.ts'
import { deterministicUnitFloat } from '../sc2-data/state.ts'
import { D, HZ, canMedicHeal, inTerranHealingLayer, isOnSc2Creep, mapSize, military, siteAllowed, type Pos } from '../shared.ts'
import type { World } from '../world.ts'
import { FIREBAT } from '../../units/firebat.ts'
import { GHOST } from '../../units/ghost.ts'
import { MISSILE_PODS } from '../../units/missile-pods.ts'
import { SC2_ABILITIES, SC2_SCALE, isSc2ZergKind } from '../../units/sc2-terran.ts'
import {
  CastMarkerBook, SC2_AI_CONFIG,
  attrsOf, canCastSc2Ability, canShootLayer, clampToMap, collectOwnedReadyKinds,
  findBestAoEPoint, inCastRange, isArmedThreat, isRangedAttacker,
  maxVitalsOf, vitalFraction, vitalsOf,
} from './config.ts'

export class Sc2TacticalAI {
  private readonly markers = new CastMarkerBook()
  private readonly dodgeUntil = new Map<number, number>()
  private lastLiberatorDeployTick = -999
  private castSeq = 0

  /** Exposed by MeleeAI when enemy cloak/burrow tech has been scouted, so Orbitals reserve 50 energy. */
  suspectCloakDanger = false
  /** Latest tactical skill / transform / dodge command recorded for GM AI telemetry. */
  lastCast?: string
  lastCastTick?: number

  step(world: World, engine: Sc2Engine, team: 0 | 1 = 1): void {
    const now = world.tick
    this.markers.prune(now)

    const enemyTeam = (1 - team) as 0 | 1
    const own: Actor[] = []
    const visibleFoes: Actor[] = []
    const cloakedShimmers: Actor[] = []

    for (const a of world.actors) {
      if (a.hp <= 0 || a.garrisonId !== undefined) continue
      if (a.team === team) {
        own.push(a)
      } else if (a.team === enemyTeam) {
        if (world.canTarget(team, a)) {
          visibleFoes.push(a)
        } else if (!(world.rosterMode === 'custom' && a.kind === 'sc2_ghost') && world.sees(team, a)) {
          // Inside own sight radius, but cloaked/burrowed without local detection
          cloakedShimmers.push(a)
        }
      }
    }

    if (!own.length) return

    const trackedEngine = new Proxy(engine, {
      get: (target, prop, receiver) => {
        if (prop !== 'issue') return Reflect.get(target, prop, receiver)
        return (cmd: Parameters<Sc2Engine['issue']>[0], t?: number) => {
          const first = cmd.ids?.length ? world.find(cmd.ids[0]) : undefined
          if (first) {
            const unitLabel = first.sc2Data?.pods ? MISSILE_PODS.name : D[first.kind]?.name ?? first.kind
            let actLabel = ''
            if (cmd.action === 'ability' && cmd.ability) {
              const raw = SC2_ABILITIES[cmd.ability]?.name ?? cmd.ability
              actLabel = raw.split(/[（(]/)[0].trim()
            } else if (cmd.action === 'push') {
              actLabel = '推进喷射'
            } else if (cmd.action === 'cease') {
              actLabel = '停火散热'
            } else if (cmd.action === 'move') {
              actLabel = '走位规避'
            }
            if (actLabel) {
              this.lastCast = `${unitLabel} → ${actLabel}`
              this.lastCastTick = now
            }
          }
          return target.issue(cmd, t ?? team)
        }
      },
    })

    // 1. Dodge active visible ground/air AoE hazard zones (Corrosive Bile, Psi Storm, Purification Nova, Blinding Cloud)
    this.evadeHazardZones(world, trackedEngine, team, own)

    // 2. Evaluate tactical unit abilities up to `maxCastsPerPass` commands per 0.25s slice
    const ownedReady = collectOwnedReadyKinds(world, team)
    let budget = SC2_AI_CONFIG.maxCastsPerPass

    // Pairwise Archon merge check before individual loops
    if (budget > 0 && this.tryArchonMerge(trackedEngine, team, own, visibleFoes)) {
      budget--
    }

    // Rotate starting offset deterministically across passes so every caster gets fair priority
    const startIdx = own.length > 0 ? (Math.floor(now / SC2_AI_CONFIG.tacticalIntervalTicks) * 7) % own.length : 0
    for (let k = 0; k < own.length && budget > 0; k++) {
      const unit = own[(startIdx + k) % own.length]
      if (!unit.ready || unit.hp <= 0) continue
      if ((this.dodgeUntil.get(unit.id) ?? 0) > now) continue
      if (this.thinkUnit(unit, world, trackedEngine, team, own, visibleFoes, cloakedShimmers, ownedReady)) {
        budget--
      }
    }
  }

  private evadeHazardZones(world: World, engine: Sc2Engine, team: 0 | 1, own: readonly Actor[]): void {
    const zones = engine.hazardZones
    if (!zones.length) return
    const now = world.tick

    for (const z of zones) {
      if (z.ticksLeft <= 2) continue
      if (!world.sees(team, z)) continue
      // Blinding cloud only affects enemies of the caster; storm/bile/nova damage everyone!
      if (z.kind === 'blinding_cloud' && z.team === team) continue

      for (const u of own) {
        if (!u.ready || !u.mobile || u.burrowed || u.morphTarget || u.castAbility) continue
        if (u.kind === 'sc2_siege_tank_sieged' || u.kind === 'sc2_liberator_ag' || u.kind === 'sc2_warp_prism_phasing') continue
        if (u.order?.action === 'build') continue
        if ((z.kind === 'purification_nova' || z.kind === 'blinding_cloud') && u.flying) continue
        if ((this.dodgeUntil.get(u.id) ?? 0) > now) continue

        const dangerR = z.r + D[u.kind].r + 10
        const d = distance(u, z)
        if (d > dangerR) continue

        const ang = d > 2
          ? Math.atan2(u.y - z.y, u.x - z.x)
          : deterministicUnitFloat(now, u.id, ++this.castSeq) * Math.PI * 2
        const escapeDist = z.r + D[u.kind].r + 36
        const dest = clampToMap(world, {
          x: z.x + Math.cos(ang) * escapeDist,
          y: z.y + Math.sin(ang) * escapeDist,
        })
        if (!u.flying && !world.nav.clear(dest, dest)) {
          const alt = clampToMap(world, {
            x: z.x + Math.cos(ang + 1.2) * escapeDist,
            y: z.y + Math.sin(ang + 1.2) * escapeDist,
          })
          if (world.nav.clear(alt, alt)) {
            engine.issue({action: 'move', x: alt.x, y: alt.y, ids: [u.id]}, team)
            this.dodgeUntil.set(u.id, now + 12)
          }
          continue
        }
        engine.issue({action: 'move', x: dest.x, y: dest.y, ids: [u.id]}, team)
        this.dodgeUntil.set(u.id, now + 12)
      }
    }
  }

  private tryArchonMerge(
    engine: Sc2Engine,
    team: 0 | 1,
    own: readonly Actor[],
    visibleFoes: readonly Actor[],
  ): boolean {
    // Ported from TactProtAI.galaxy `MergeToSurvive` + depleted High Templar merge
    const candidates = own.filter(e => {
      if (!e.ready || e.morphTarget || e.castAbility) return false
      if (e.kind === 'sc2_high_templar') {
        const lowEnergy = e.energy < 50
        const lowVitUnderFire = vitalFraction(e) < 0.45 && e.outOfCombatTicks <= 2 * HZ
        return lowEnergy || lowVitUnderFire
      }
      if (e.kind === 'sc2_dark_templar') {
        return vitalFraction(e) < 0.35 && e.outOfCombatTicks <= HZ
      }
      return false
    })
    if (candidates.length < 2) return false

    for (let i = 0; i < candidates.length; i++) {
      const a = candidates[i]
      // Only merge when enemies are nearby or energy is exhausted in the field
      const nearCombat = visibleFoes.some(f => distance(a, f) <= 12 * SC2_SCALE)
      if (!nearCombat && a.energy >= 35) continue
      for (let j = i + 1; j < candidates.length; j++) {
        const b = candidates[j]
        if (distance(a, b) <= 6 * SC2_SCALE) {
          engine.issue({action: 'ability', ability: 'archon_warp', ids: [a.id, b.id]}, team)
          return true
        }
      }
    }
    return false
  }

  private thinkUnit(
    e: Actor,
    world: World,
    engine: Sc2Engine,
    team: 0 | 1,
    own: readonly Actor[],
    visibleFoes: readonly Actor[],
    cloakedShimmers: readonly Actor[],
    ownedReady: ReadonlySet<string>,
  ): boolean {
    switch (e.kind) {
      // --- Bespoke / Custom Terran Units ---
      case 'firebat':
        return this.thinkCustomFirebat(e, engine, team, visibleFoes)
      case 'medic':
        return this.thinkCustomMedic(e, engine, team, own)

      // --- SC2 Terran ---
      case 'sc2_marine':
      case 'sc2_marauder':
      case 'sc2_firebat':
        return this.thinkStimInfantry(e, world, engine, team, own, visibleFoes, ownedReady)
      case 'sc2_reaper':
        return this.thinkReaper(e, world, engine, team, visibleFoes, ownedReady)
      case 'sc2_ghost':
        return this.thinkGhost(e, world, engine, team, own, visibleFoes, cloakedShimmers, ownedReady)
      case 'sc2_hellion':
        return this.thinkHellion(e, world, engine, team, visibleFoes, ownedReady)
      case 'sc2_widow_mine':
        return this.thinkWidowMine(e, world, engine, team, visibleFoes, ownedReady)
      case 'sc2_siege_tank':
        return this.thinkSiegeTank(e, world, engine, team, visibleFoes, ownedReady)
      case 'sc2_siege_tank_sieged':
        return this.thinkSiegeTankSieged(e, world, engine, team, visibleFoes, ownedReady)
      case 'sc2_cyclone':
        return this.thinkCyclone(e, world, engine, team, visibleFoes, ownedReady)
      case 'sc2_viking_fighter':
        return this.thinkVikingFighter(e, world, engine, team, visibleFoes, ownedReady)
      case 'sc2_viking_assault':
        return this.thinkVikingAssault(e, world, engine, team, visibleFoes, ownedReady)
      case 'sc2_medivac':
        return this.thinkMedivac(e, world, engine, team, own, visibleFoes, ownedReady)
      case 'sc2_liberator':
        return this.thinkLiberator(e, world, engine, team, visibleFoes, ownedReady)
      case 'sc2_liberator_ag':
        return this.thinkLiberatorAG(e, world, engine, team, visibleFoes, ownedReady)
      case 'sc2_raven':
        return this.thinkRaven(e, world, engine, team, own, visibleFoes, ownedReady)
      case 'sc2_banshee':
        return this.thinkBanshee(e, world, engine, team, visibleFoes, ownedReady)
      case 'sc2_battlecruiser':
        return this.thinkBattlecruiser(e, world, engine, team, own, visibleFoes, ownedReady)
      case 'sc2_orbital_command':
        return this.thinkOrbitalCommand(e, world, engine, team, own, cloakedShimmers, ownedReady)

      // --- SC2 Zerg ---
      case 'sc2_queen':
        return this.thinkQueen(e, world, engine, team, own, ownedReady)
      case 'sc2_creep_tumor':
        return this.thinkCreepTumor(e, world, engine, team, own, ownedReady)
      case 'sc2_ravager':
        return this.thinkRavager(e, world, engine, team, own, visibleFoes, cloakedShimmers, ownedReady)
      case 'sc2_lurker':
        return this.thinkLurker(e, world, engine, team, visibleFoes, ownedReady)
      case 'sc2_lurker_burrowed':
        return this.thinkLurkerBurrowed(e, world, engine, team, visibleFoes, ownedReady)
      case 'sc2_swarm_host':
        return this.thinkSwarmHost(e, world, engine, team, visibleFoes, ownedReady)
      case 'sc2_infestor':
        return this.thinkInfestor(e, world, engine, team, own, visibleFoes, cloakedShimmers, ownedReady)
      case 'sc2_viper':
        return this.thinkViper(e, world, engine, team, own, visibleFoes, ownedReady)
      case 'sc2_spine_crawler':
      case 'sc2_spore_crawler':
        return this.thinkCrawler(e, world, engine, team, own, visibleFoes, ownedReady)

      // --- SC2 Protoss ---
      case 'sc2_nexus':
        return this.thinkNexus(e, world, engine, team, own, ownedReady)
      case 'sc2_gateway':
        return this.thinkGateway(e, world, engine, team, ownedReady)
      case 'sc2_stalker':
        return this.thinkStalker(e, world, engine, team, own, visibleFoes, ownedReady)
      case 'sc2_sentry':
        return this.thinkSentry(e, world, engine, team, own, visibleFoes, ownedReady)
      case 'sc2_adept':
        return this.thinkAdept(e, world, engine, team, visibleFoes, ownedReady)
      case 'sc2_high_templar':
        return this.thinkHighTemplar(e, world, engine, team, own, visibleFoes, cloakedShimmers, ownedReady)
      case 'sc2_disruptor':
        return this.thinkDisruptor(e, world, engine, team, own, visibleFoes, ownedReady)
      case 'sc2_void_ray':
        return this.thinkVoidRay(e, world, engine, team, visibleFoes, ownedReady)

      default:
        return false
    }
  }

  // ============================================================================
  //  TERRAN & CUSTOM INFANTRY TACTICAL AI
  // ============================================================================

  /** Custom Firebat-07: activate twin-nozzle Q `push` when closing on ground cluster; `cease` when contact ends. */
  private thinkCustomFirebat(
    e: Actor,
    engine: Sc2Engine,
    team: 0 | 1,
    visibleFoes: readonly Actor[],
  ): boolean {
    const fb = e.firebat
    if (!fb || fb.mode === 'vent') return false

    const groundNear = visibleFoes.filter(
      f => !f.flying && distance(e, f) - D[f.kind].r <= FIREBAT.maxReach + 42,
    )
    if (fb.mode === 'push') {
      const anyKeep = visibleFoes.some(
        f => !f.flying && distance(e, f) - D[f.kind].r <= FIREBAT.maxReach + 82,
      )
      if (!anyKeep) {
        engine.issue({action: 'cease', ids: [e.id]}, team)
        return true
      }
      return false
    }

    if (fb.snapshot().heat > 0.72 || e.order?.action === 'move') return false
    const totalVitals = groundNear.reduce((acc, f) => acc + vitalsOf(f), 0)
    if (groundNear.length >= 2 || (groundNear.length === 1 && totalVitals >= 85)) {
      let cx = 0, cy = 0
      for (const f of groundNear) { cx += f.x; cy += f.y }
      cx /= groundNear.length
      cy /= groundNear.length
      engine.issue({action: 'push', x: Math.round(cx), y: Math.round(cy), ids: [e.id]}, team)
      return true
    }
    return false
  }

  /** Custom Medic: approach wounded biological allies within squad radius when idle and not already healing. */
  private thinkCustomMedic(
    e: Actor,
    engine: Sc2Engine,
    team: 0 | 1,
    own: readonly Actor[],
  ): boolean {
    if (e.energy < 8 || e.healingTarget !== undefined) return false
    if (e.order && e.order.action !== 'advance') return false

    let patient: Actor | undefined
    let worstRatio = 0.92
    for (const ally of own) {
      if (!canMedicHeal(e, ally) || ally.hp >= ally.maxHp || ally.garrisonId !== undefined) continue
      const d = distance(e, ally)
      if (d <= 78 || d > 280) continue
      const ratio = ally.hp / Math.max(1, ally.maxHp)
      if (ratio < worstRatio) {
        worstRatio = ratio
        patient = ally
      }
    }
    if (!patient) return false
    engine.issue({action: 'heal', target: patient.id, ids: [e.id]}, team)
    return true
  }

  /** Ported from ValidatorData.xml `TacticalStimpack` (L1949-1991). */
  private thinkStimInfantry(
    e: Actor,
    world: World,
    engine: Sc2Engine,
    team: 0 | 1,
    own: readonly Actor[],
    visibleFoes: readonly Actor[],
    ownedReady: ReadonlySet<string>,
  ): boolean {
    if (!canCastSc2Ability(e, 'stimpack', world, team, ownedReady)) return false
    if (e.stimTicks > 0) return false
    if (e.sc2Data && (e.sc2Data.hasBehavior('Stimpack') || e.sc2Data.hasBehavior('StimpackMarauder'))) return false
    if (e.order?.action === 'move') return false

    const minSafeHp = e.kind === 'sc2_marauder' ? 45 : 24
    if (e.hp <= minSafeHp) return false

    const scanR = 7 * SC2_SCALE
    let armedCount = 0
    let foeVitals = 0
    for (const f of visibleFoes) {
      if (!canShootLayer(e, f.flying)) continue
      if (distance(e, f) - D[f.kind].r <= scanR) {
        if (isArmedThreat(f)) armedCount++
        foeVitals += vitalsOf(f)
      }
    }
    if (armedCount === 0 && foeVitals < 260) return false

    const hasHealer = own.some(
      a => (a.kind === 'sc2_medivac' || a.kind === 'medic') &&
        a.ready && a.energy >= 12 && distance(e, a) <= 5 * SC2_SCALE,
    )
    if (armedCount >= 4 || (hasHealer && armedCount >= 2) || foeVitals >= 240) {
      engine.issue({action: 'ability', ability: 'stimpack', ids: [e.id]}, team)
      return true
    }
    return false
  }

  /** Ported from TacticalData.xml `Reaper` + TargetFindData.xml `TacticalD8ChargeTarget`. */
  private thinkReaper(
    e: Actor,
    world: World,
    engine: Sc2Engine,
    team: 0 | 1,
    visibleFoes: readonly Actor[],
    ownedReady: ReadonlySet<string>,
  ): boolean {
    if (!canCastSc2Ability(e, 'kd8_charge', world, team, ownedReady)) return false
    const groundUnits = visibleFoes.filter(f => !f.flying && !D[f.kind].building)
    if (!groundUnits.length) return false

    const lowHp = vitalFraction(e) < 0.6
    const pt = findBestAoEPoint({
      caster: e,
      candidates: groundUnits,
      castRange: SC2_ABILITIES.kd8_charge.range ?? 5 * SC2_SCALE,
      radius: SC2_ABILITIES.kd8_charge.radius ?? 52,
      minHits: lowHp ? 1 : 2,
      damageBase: 35,
      minScore: lowHp ? 0.4 : 1.1,
      markers: this.markers,
      markerAbility: 'kd8_charge',
      nowTick: world.tick,
    }) ?? (lowHp ? groundUnits.find(f => inCastRange(e, f, D[f.kind].r, 'kd8_charge')) : undefined)

    if (!pt) return false
    this.markers.markPoint('kd8_charge', pt, 52, world.tick, 2 * HZ)
    engine.issue({action: 'ability', ability: 'kd8_charge', x: pt.x, y: pt.y, ids: [e.id]}, team)
    return true
  }

  /** Ported from TactTerrAI.galaxy `AIThinkGhost` (Cloak + EMP + Snipe / Steady Targeting). */
  private thinkGhost(
    e: Actor,
    world: World,
    engine: Sc2Engine,
    team: 0 | 1,
    own: readonly Actor[],
    visibleFoes: readonly Actor[],
    cloakedShimmers: readonly Actor[],
    ownedReady: ReadonlySet<string>,
  ): boolean {
    const now = world.tick
    const nearThreat = visibleFoes.some(f => isArmedThreat(f) && distance(e, f) <= 11 * SC2_SCALE)
    if (e.ghost) {
      // Don't let macro advance orders repeatedly interrupt the deployment or aim clock.
      if (e.ghost.phase === 'prone' && (
        now - e.ghost.lastOpportunity > GHOST.periodTicks + HZ ||
        visibleFoes.some(f => isArmedThreat(f) && distance(f, e) <= GHOST.minRange)
      )) {
        engine.issue({action: 'ability', ability: 'ghost_pack', ids: [e.id]}, team)
        return true
      }
      return false
    }

    // 1. Tactical Cloak / Decloak
    if (world.upgrades[team].has('personal_cloaking')) {
      if (!e.cloaked && e.energy >= 60 && (nearThreat || e.outOfCombatTicks <= 2 * HZ)) {
        engine.issue({action: 'ability', ability: 'cloak_toggle', ids: [e.id]}, team)
        return true
      }
      if (e.cloaked && !nearThreat && e.outOfCombatTicks >= 5 * HZ) {
        engine.issue({action: 'ability', ability: 'cloak_toggle', ids: [e.id]}, team)
        return true
      }
    }

    // 2. EMP Round against Protoss shields, energy casters, or nearby cloaked shimmers
    if (canCastSc2Ability(e, 'emp_round', world, team, ownedReady)) {
      const empTargets = [
        ...visibleFoes.filter(f => !D[f.kind].building && (f.shields >= 25 || f.energy >= 45 || f.cloaked)),
        ...cloakedShimmers.filter(f => !D[f.kind].building),
      ]
      if (empTargets.length > 0) {
        const pt = findBestAoEPoint({
          caster: e,
          candidates: empTargets,
          allies: own,
          castRange: SC2_ABILITIES.emp_round.range ?? 10 * SC2_SCALE,
          radius: SC2_ABILITIES.emp_round.radius ?? 56,
          minHits: empTargets.some(f => f.cloaked) ? 1 : 2,
          damageBase: 100,
          minScore: empTargets.some(f => f.cloaked) ? 0.8 : 1.4,
          friendlyFirePenalty: 0,
          customTargetScore: foe => (Math.min(100, foe.shields) + Math.min(100, foe.energy) + (foe.cloaked ? 90 : 0)) / 100,
          markers: this.markers,
          markerAbility: 'emp_round',
          nowTick: now,
        })
        if (pt) {
          this.markers.markPoint('emp_round', pt, 56, now, 2 * HZ)
          engine.issue({action: 'ability', ability: 'emp_round', x: pt.x, y: pt.y, ids: [e.id]}, team)
          return true
        }
      }
    }

    // A retreating Ghost keeps moving. Choose a direction from visible targets only.
    if (world.rosterMode === 'custom' && e.order?.action !== 'move' &&
        !visibleFoes.some(f => isArmedThreat(f) && distance(f, e) <= GHOST.minRange) &&
        canCastSc2Ability(e, 'ghost_deploy', world, team, ownedReady)) {
      let target: Actor | undefined
      let best = -Infinity
      for (const f of visibleFoes) {
        const d = distance(e, f)
        if (d <= GHOST.minRange || d > GHOST.range || D[f.kind].building || !attrsOf(f).includes('Biological')) continue
        const rank = ghostPriority(e, f)
        if (rank > best) { target = f; best = rank }
      }
      if (target) {
        engine.issue({action: 'ability', ability: 'ghost_deploy', ids: [e.id], x: target.x, y: target.y}, team)
        return true
      }
    }

    // 3. Snipe high-value Biological non-building enemies (Psionic casters & heavy bio prioritized)
    if (canCastSc2Ability(e, 'snipe', world, team, ownedReady)) {
      let best: Actor | undefined
      let bestScore = -Infinity
      for (const f of visibleFoes) {
        if (D[f.kind].building || !inCastRange(e, f, D[f.kind].r, 'snipe')) continue
        const attrs = attrsOf(f)
        if (!attrs.includes('Biological')) continue
        const remVitals = vitalsOf(f) - this.markers.markedDamageOn(f.id, now)
        if (remVitals < 55) continue
        const psionicBonus = attrs.includes('Psionic') || f.maxEnergy > 0 ? 110 : 0
        // Prefer targets with remaining vitals closest to 170 snipe damage
        const fit = 170 - Math.min(150, Math.abs(remVitals - 170))
        const score = fit + psionicBonus
        if (score > bestScore) {
          bestScore = score
          best = f
        }
      }
      if (best) {
        this.markers.markUnit('snipe', best.id, 170, now, HZ)
        engine.issue({action: 'ability', ability: 'snipe', target: best.id, ids: [e.id]}, team)
        return true
      }
    }
    return false
  }

  /** Ported from TactTerrAI.galaxy `AIThinkHellion` (L1451). */
  private thinkHellion(
    e: Actor,
    world: World,
    engine: Sc2Engine,
    team: 0 | 1,
    visibleFoes: readonly Actor[],
    ownedReady: ReadonlySet<string>,
  ): boolean {
    if (!canCastSc2Ability(e, 'morph_hellbat', world, team, ownedReady)) return false
    if (e.order?.action === 'move') return false
    const closeGround = visibleFoes.some(f => !f.flying && distance(e, f) <= 6.5 * SC2_SCALE)
    if (!closeGround) return false
    engine.issue({action: 'ability', ability: 'morph_hellbat', ids: [e.id]}, team)
    return true
  }

  /** Ported from TactTerrAI.galaxy `AIThinkWidowMine` & `AIThinkWidowMineBurrowed` (L1493-1555). */
  private thinkWidowMine(
    e: Actor,
    world: World,
    engine: Sc2Engine,
    team: 0 | 1,
    visibleFoes: readonly Actor[],
    ownedReady: ReadonlySet<string>,
  ): boolean {
    const foesNear = visibleFoes.some(
      f => !D[f.kind].building && distance(e, f) - D[f.kind].r <= 6.5 * SC2_SCALE,
    )
    if (!e.burrowed) {
      if (e.order?.action === 'move') return false
      if (foesNear && canCastSc2Ability(e, 'burrow_mine', world, team, ownedReady)) {
        engine.issue({action: 'ability', ability: 'burrow_mine', ids: [e.id]}, team)
        return true
      }
      return false
    }

    const anyWithinGuard = visibleFoes.some(
      f => !D[f.kind].building && distance(e, f) - D[f.kind].r <= 9 * SC2_SCALE,
    )
    if (!anyWithinGuard && e.outOfCombatTicks >= 3 * HZ && canCastSc2Ability(e, 'unburrow_mine', world, team, ownedReady)) {
      engine.issue({action: 'ability', ability: 'unburrow_mine', ids: [e.id]}, team)
      return true
    }
    return false
  }

  /** Ported from TacticalData.xml & ValidatorData.xml `TacticalSiegeTankSeige` (L2109-2140). */
  private thinkSiegeTank(
    e: Actor,
    world: World,
    engine: Sc2Engine,
    team: 0 | 1,
    visibleFoes: readonly Actor[],
    ownedReady: ReadonlySet<string>,
  ): boolean {
    if (!canCastSc2Ability(e, 'siege_mode', world, team, ownedReady)) return false
    if (e.order?.action === 'move') return false

    let inSiegeBand = 0
    let inDeadZone = 0
    let highValueTarget = false
    for (const f of visibleFoes) {
      if (f.flying) continue
      const edge = distance(e, f) - D[e.kind].r - D[f.kind].r
      if (edge < 2.2 * SC2_SCALE) {
        inDeadZone++
      } else if (edge <= 13.2 * SC2_SCALE) {
        inSiegeBand++
        if (D[f.kind].building || vitalsOf(f) >= 125 || attrsOf(f).includes('Armored')) {
          highValueTarget = true
        }
      }
    }

    if (inSiegeBand === 0) return false
    if (inDeadZone >= 2 && inSiegeBand < 2) return false
    if (inSiegeBand >= 2 || highValueTarget) {
      engine.issue({action: 'ability', ability: 'siege_mode', ids: [e.id]}, team)
      return true
    }
    return false
  }

  /** Ported from ValidatorData.xml `TacticalSiegeTankUnsiege` (L2141-2153). */
  private thinkSiegeTankSieged(
    e: Actor,
    world: World,
    engine: Sc2Engine,
    team: 0 | 1,
    visibleFoes: readonly Actor[],
    ownedReady: ReadonlySet<string>,
  ): boolean {
    if (!canCastSc2Ability(e, 'tank_mode', world, team, ownedReady)) return false

    let inSiegeBand = 0
    let inDeadZone = 0
    for (const f of visibleFoes) {
      if (f.flying) continue
      const edge = distance(e, f) - D[e.kind].r - D[f.kind].r
      if (edge < 2.0 * SC2_SCALE) inDeadZone++
      else if (edge <= 14.2 * SC2_SCALE) inSiegeBand++
    }

    const trappedInMeleeOnly = inDeadZone > 0 && inSiegeBand === 0
    const areaClear = inSiegeBand === 0 && inDeadZone === 0 && e.outOfCombatTicks >= Math.round(2.5 * HZ)
    if (trappedInMeleeOnly || areaClear) {
      engine.issue({action: 'ability', ability: 'tank_mode', ids: [e.id]}, team)
      return true
    }
    return false
  }

  /** Ported from TactTerrAI.galaxy `AIThinkCyclone` (L1588-1663). */
  private thinkCyclone(
    e: Actor,
    world: World,
    engine: Sc2Engine,
    team: 0 | 1,
    visibleFoes: readonly Actor[],
    ownedReady: ReadonlySet<string>,
  ): boolean {
    if (e.lockTicks > 0) return false
    if (!canCastSc2Ability(e, 'lock_on', world, team, ownedReady)) return false

    let best: Actor | undefined
    let bestScore = -Infinity
    for (const f of visibleFoes) {
      if (!inCastRange(e, f, D[f.kind].r, 'lock_on')) continue
      if (!f.flying && vitalsOf(f) < 70) continue
      const attrs = attrsOf(f)
      const score = (f.flying ? 180 : 0) +
        (attrs.includes('Armored') || attrs.includes('Mechanical') ? 90 : 0) +
        Math.min(240, vitalsOf(f)) -
        (this.markers.hasUnitMark('lock_on', f.id, world.tick) ? 140 : 0)
      if (score > bestScore) {
        bestScore = score
        best = f
      }
    }
    if (!best) return false
    this.markers.markUnit('lock_on', best.id, 140, world.tick, 3 * HZ)
    engine.issue({action: 'ability', ability: 'lock_on', target: best.id, ids: [e.id]}, team)
    return true
  }

  /** Ported from TactTerrAI.galaxy `AIThinkVikingFighter` (L735-753). */
  private thinkVikingFighter(
    e: Actor,
    world: World,
    engine: Sc2Engine,
    team: 0 | 1,
    visibleFoes: readonly Actor[],
    ownedReady: ReadonlySet<string>,
  ): boolean {
    if (!canCastSc2Ability(e, 'assault_mode', world, team, ownedReady)) return false
    if (e.order?.action === 'move' || !world.nav.clear(e, e)) return false

    const anyAirFoe = visibleFoes.some(f => f.flying && distance(e, f) <= 15 * SC2_SCALE)
    if (anyAirFoe) return false

    const groundTargets = visibleFoes.filter(f => !f.flying && distance(e, f) <= 9 * SC2_SCALE)
    if (!groundTargets.length) return false

    // Land to fight ground forces or finish enemy structures when skies are completely clear
    engine.issue({action: 'ability', ability: 'assault_mode', ids: [e.id]}, team)
    return true
  }

  /** Ported from TactTerrAI.galaxy `AIThinkVikingAssault` (L698-730). */
  private thinkVikingAssault(
    e: Actor,
    world: World,
    engine: Sc2Engine,
    team: 0 | 1,
    visibleFoes: readonly Actor[],
    ownedReady: ReadonlySet<string>,
  ): boolean {
    if (!canCastSc2Ability(e, 'fighter_mode', world, team, ownedReady)) return false

    const airNear = visibleFoes.some(f => f.flying && distance(e, f) <= 14 * SC2_SCALE)
    const groundNear = visibleFoes.some(f => !f.flying && distance(e, f) <= 10.5 * SC2_SCALE)
    if (airNear || (!groundNear && e.outOfCombatTicks >= 3 * HZ)) {
      engine.issue({action: 'ability', ability: 'fighter_mode', ids: [e.id]}, team)
      return true
    }
    return false
  }

  /** Ported from TactTerrAI.galaxy `AIThinkMedivac` (L1560-1580). */
  private thinkMedivac(
    e: Actor,
    world: World,
    engine: Sc2Engine,
    team: 0 | 1,
    own: readonly Actor[],
    visibleFoes: readonly Actor[],
    ownedReady: ReadonlySet<string>,
  ): boolean {
    if (e.cargoIds.length > 0 && visibleFoes.some(f => distance(e, f) <= 9 * SC2_SCALE) && world.nav.clear(e, e)) {
      engine.issue({action: 'ability', ability: 'unload_all', ids: [e.id]}, team)
      return true
    }
    if (e.afterburnerTicks > 0 || !canCastSc2Ability(e, 'afterburners', world, team, ownedReady)) return false

    const underFire = e.outOfCombatTicks <= 3 * HZ && visibleFoes.some(f => distance(e, f) <= 11 * SC2_SCALE)
    const rushingToPatient = own.some(
      a => inTerranHealingLayer(a) && !D[a.kind].building && attrsOf(a).includes('Biological') &&
        vitalFraction(a) < 0.5 && distance(e, a) > 5 * SC2_SCALE && distance(e, a) <= 12 * SC2_SCALE,
    )
    if (underFire || rushingToPatient) {
      engine.issue({action: 'ability', ability: 'afterburners', ids: [e.id]}, team)
      return true
    }
    return false
  }

  /** Ported from TactTerrAI.galaxy `AIThinkLiberator` (L1717-1815). */
  private thinkLiberator(
    e: Actor,
    world: World,
    engine: Sc2Engine,
    team: 0 | 1,
    visibleFoes: readonly Actor[],
    ownedReady: ReadonlySet<string>,
  ): boolean {
    if (!canCastSc2Ability(e, 'liberator_ag_mode', world, team, ownedReady)) return false
    if (e.order?.action === 'move') return false
    // Stagger Liberator deployments by 2.0s so multiple Liberators spread their defender circles
    if (world.tick - this.lastLiberatorDeployTick < 2 * HZ) return false

    const airThreats = visibleFoes.filter(f => f.flying && distance(e, f) <= 11 * SC2_SCALE)
    const groundUnits = visibleFoes.filter(f => !f.flying && !D[f.kind].building && distance(e, f) <= 13 * SC2_SCALE)
    if (!groundUnits.length || airThreats.length > groundUnits.length) return false

    const pt = findBestAoEPoint({
      caster: e,
      candidates: groundUnits,
      castRange: SC2_ABILITIES.liberator_ag_mode.range ?? 9 * SC2_SCALE,
      radius: SC2_ABILITIES.liberator_ag_mode.radius ?? 5 * SC2_SCALE,
      minHits: 1,
      damageBase: 75,
      minScore: 0.7,
      markers: this.markers,
      markerAbility: 'liberator_ag_mode',
      nowTick: world.tick,
    })
    if (!pt) return false

    this.lastLiberatorDeployTick = world.tick
    this.markers.markPoint('liberator_ag_mode', pt, 4 * SC2_SCALE, world.tick, 4 * HZ)
    engine.issue({action: 'ability', ability: 'liberator_ag_mode', x: pt.x, y: pt.y, ids: [e.id]}, team)
    return true
  }

  /** Ported from TactTerrAI.galaxy `AIThinkLiberatorAG` (L1668-1707). */
  private thinkLiberatorAG(
    e: Actor,
    world: World,
    engine: Sc2Engine,
    team: 0 | 1,
    visibleFoes: readonly Actor[],
    ownedReady: ReadonlySet<string>,
  ): boolean {
    if (!canCastSc2Ability(e, 'liberator_aa_mode', world, team, ownedReady)) return false
    const zone = e.liberatorZone
    const anyInZone = !!zone && visibleFoes.some(
      f => !f.flying && !D[f.kind].building && distance(zone, f) <= zone.r + D[f.kind].r + 24,
    )
    if (anyInZone) return false

    const underAirAttack = e.outOfCombatTicks <= HZ && visibleFoes.some(f => f.flying && distance(e, f) <= 10 * SC2_SCALE)
    if (underAirAttack || e.outOfCombatTicks >= Math.round(2.5 * HZ)) {
      engine.issue({action: 'ability', ability: 'liberator_aa_mode', ids: [e.id]}, team)
      return true
    }
    return false
  }

  /** Ported from TactTerrAI.galaxy `AIThinkRaven` (Anti-Armor Missile + Auto-Turret). */
  private thinkRaven(
    e: Actor,
    world: World,
    engine: Sc2Engine,
    team: 0 | 1,
    own: readonly Actor[],
    visibleFoes: readonly Actor[],
    ownedReady: ReadonlySet<string>,
  ): boolean {
    const lowVit = vitalFraction(e) < 0.65
    const alliedAttackersNear = own.filter(
      a => a.id !== e.id && military(a) && isArmedThreat(a) && distance(e, a) <= 10 * SC2_SCALE,
    ).length

    // 1. Anti-Armor Missile (-3 armor splash) on un-debuffed enemy clumps when allies can follow up
    if (alliedAttackersNear >= 2 && canCastSc2Ability(e, 'anti_armor_missile', world, team, ownedReady)) {
      const freshFoes = visibleFoes.filter(
        f => !D[f.kind].building && f.armorDebuffTicks <= 2 * HZ && inCastRange(e, f, D[f.kind].r, 'anti_armor_missile'),
      )
      if (freshFoes.length >= 3) {
        let bestTarget: Actor | undefined
        let bestNeighbors = 2
        for (const cand of freshFoes) {
          let cnt = 0
          for (const other of freshFoes) {
            if (distance(cand, other) <= 64 + D[other.kind].r) cnt++
          }
          if (cnt > bestNeighbors) {
            bestNeighbors = cnt
            bestTarget = cand
          }
        }
        if (bestTarget) {
          engine.issue({action: 'ability', ability: 'anti_armor_missile', target: bestTarget.id, ids: [e.id]}, team)
          return true
        }
      }
    }

    // 2. Auto-Turret placement on clear ground within 3 grids toward enemy threats
    if (canCastSc2Ability(e, 'auto_turret', world, team, ownedReady)) {
      if (!lowVit && e.energy < 110 && visibleFoes.length >= 5 && alliedAttackersNear >= 3) {
        // Save energy for Anti-Armor Missile unless nearly capped or in danger
        return false
      }
      const nearFoes = visibleFoes.filter(f => distance(e, f) <= 8.5 * SC2_SCALE)
      if (nearFoes.length >= (lowVit ? 1 : 2)) {
        const target = nearFoes[0]
        const ang = Math.atan2(target.y - e.y, target.x - e.x)
        const maxR = SC2_ABILITIES.auto_turret.range ?? 3 * SC2_SCALE
        for (const dist of [maxR - 8, maxR * 0.65, 42]) {
          const spot = clampToMap(world, {
            x: e.x + Math.cos(ang) * dist,
            y: e.y + Math.sin(ang) * dist,
          })
          if (
            world.nav.clear(spot, spot) &&
            !world.actors.some(a => a.hp > 0 && !a.flying && distance(a, spot) < D[a.kind].r + 22)
          ) {
            engine.issue({action: 'ability', ability: 'auto_turret', x: spot.x, y: spot.y, ids: [e.id]}, team)
            return true
          }
        }
      }
    }
    return false
  }

  /** Ported from TacticalData.xml `Banshee` Cloak / Decloak (L166-182). */
  private thinkBanshee(
    e: Actor,
    world: World,
    engine: Sc2Engine,
    team: 0 | 1,
    visibleFoes: readonly Actor[],
    ownedReady: ReadonlySet<string>,
  ): boolean {
    if (!world.upgrades[team].has('cloaking_field')) return false
    if (!canCastSc2Ability(e, 'cloak_toggle', world, team, ownedReady)) return false

    const dangerNear = visibleFoes.some(f => distance(e, f) <= 11 * SC2_SCALE)
    if (!e.cloaked && e.energy >= 45 && (dangerNear || e.outOfCombatTicks <= 2 * HZ)) {
      engine.issue({action: 'ability', ability: 'cloak_toggle', ids: [e.id]}, team)
      return true
    }
    if (e.cloaked && !dangerNear && e.outOfCombatTicks >= 5 * HZ) {
      engine.issue({action: 'ability', ability: 'cloak_toggle', ids: [e.id]}, team)
      return true
    }
    return false
  }

  /** Ported from TactTerrAI.galaxy `AIThinkBattleCruiser` (Yamato Cannon + Emergency Tactical Jump). */
  private thinkBattlecruiser(
    e: Actor,
    world: World,
    engine: Sc2Engine,
    team: 0 | 1,
    own: readonly Actor[],
    visibleFoes: readonly Actor[],
    ownedReady: ReadonlySet<string>,
  ): boolean {
    const now = world.tick

    // 1. Emergency Tactical Jump back to main base when critically wounded under fire
    if (vitalFraction(e) < 0.28 && e.outOfCombatTicks <= 2 * HZ && canCastSc2Ability(e, 'tactical_jump', world, team, ownedReady)) {
      const safeBase = own.find(
        b => b.ready && (b.kind === 'sc2_command_center' || b.kind === 'sc2_orbital_command' || b.kind === 'sc2_planetary_fortress') &&
          distance(e, b) > 15 * SC2_SCALE,
      )
      if (safeBase) {
        engine.issue({action: 'ability', ability: 'tactical_jump', x: safeBase.x, y: safeBase.y, ids: [e.id]}, team)
        return true
      }
    }

    // 2. Yamato Cannon (240 damage) on high-HP threats / static defense
    if (canCastSc2Ability(e, 'yamato_cannon', world, team, ownedReady)) {
      let best: Actor | undefined
      let bestScore = -Infinity
      for (const f of visibleFoes) {
        if (!inCastRange(e, f, D[f.kind].r, 'yamato_cannon')) continue
        const rem = vitalsOf(f) - this.markers.markedDamageOn(f.id, now)
        if (rem < 135) continue
        if (D[f.kind].building && !isArmedThreat(f)) continue
        const fit = 240 - Math.min(200, Math.abs(rem - 240))
        const aaBonus = f.flying || isArmedThreat(f) ? 80 : 0
        const score = fit + aaBonus
        if (score > bestScore) {
          bestScore = score
          best = f
        }
      }
      if (best) {
        this.markers.markUnit('yamato_cannon', best.id, 240, now, 2 * HZ)
        engine.issue({action: 'ability', ability: 'yamato_cannon', target: best.id, ids: [e.id]}, team)
        return true
      }
    }
    return false
  }

  /** Ported from TactTerrAI.galaxy `AIThinkOrbitalCommand` (Scanner Sweep -> Save for Detection -> MULE / Extra Supplies). */
  private thinkOrbitalCommand(
    e: Actor,
    world: World,
    engine: Sc2Engine,
    team: 0 | 1,
    own: readonly Actor[],
    cloakedShimmers: readonly Actor[],
    ownedReady: ReadonlySet<string>,
  ): boolean {
    if (e.flying || e.energy < 50) return false

    const report = world.lastAmbush.get(team)
    if (report && report.until > world.tick && canCastSc2Ability(e, 'scanner_sweep', world, team, ownedReady) &&
        !world.sweeps.some(s => s.team === team && distance(s, report) + report.r <= s.r)) {
      engine.issue({action: 'ability', ability: 'scanner_sweep', x: report.x, y: report.y, ids: [e.id]}, team)
      world.lastAmbush.delete(team)
      return true
    }

    // 1. Scanner Sweep on cloaked/burrowed attackers in vision when friendly armed units can hit them
    if (cloakedShimmers.length > 0 && canCastSc2Ability(e, 'scanner_sweep', world, team, ownedReady)) {
      for (const hidden of cloakedShimmers) {
        if (hidden.kind === 'sc2_creep_tumor') continue
        const alreadyScanned = world.sweeps.some(s => s.team === team && distance(s, hidden) <= s.r * 0.8)
        if (alreadyScanned) continue
        const alliesReady = own.some(a =>
          isArmedThreat(a) && (a.kind !== 'sc2_reaper' || canShootLayer(a, hidden.flying)) &&
          distance(a, hidden) <= 10.5 * SC2_SCALE,
        )
        if (alliesReady) {
          engine.issue({action: 'ability', ability: 'scanner_sweep', x: hidden.x, y: hidden.y, ids: [e.id]}, team)
          return true
        }
      }
    }

    // Reserve 50 energy for Scanner Sweep when enemy cloak/burrow tech is active unless we have >= 100 energy
    if (this.suspectCloakDanger && e.energy < 100) return false

    // 2. Emergency Calldown Extra Supplies if supply-blocked during mid/late production
    const {pop, cap} = world.population(team)
    if (pop >= cap && cap < 200 && world.money[team] >= 250 && canCastSc2Ability(e, 'extra_supplies', world, team, ownedReady)) {
      const depot = own.find(
        d => d.ready && !d.extraSupply && (d.kind === 'sc2_supply_depot' || d.kind === 'sc2_supply_depot_lowered'),
      )
      if (depot) {
        engine.issue({action: 'ability', ability: 'extra_supplies', target: depot.id, ids: [e.id]}, team)
        return true
      }
    }

    // 3. Calldown MULE on nearest high-yield mineral patch
    if (canCastSc2Ability(e, 'calldown_mule', world, team, ownedReady)) {
      let bestMineral: Actor | undefined
      let bestDist = 420
      for (const m of world.actors) {
        if (m.kind !== 'sc2_mineral' || m.hp <= 150) continue
        const d = distance(e, m)
        if (d < bestDist) {
          bestDist = d
          bestMineral = m
        }
      }
      if (bestMineral) {
        engine.issue({action: 'ability', ability: 'calldown_mule', x: bestMineral.x, y: bestMineral.y, ids: [e.id]}, team)
        return true
      }
    }
    return false
  }

  // ============================================================================
  //  ZERG TACTICAL AI
  // ============================================================================

  /** Ported from TactZergAI.galaxy `AIThinkQueen` (Transfusion -> Spawn Larva -> Build Creep Tumor). */
  private thinkQueen(
    e: Actor,
    world: World,
    engine: Sc2Engine,
    team: 0 | 1,
    own: readonly Actor[],
    ownedReady: ReadonlySet<string>,
  ): boolean {
    // 1. Transfusion (+125 HP) on wounded biological allies or Zerg structures
    if (canCastSc2Ability(e, 'transfusion', world, team, ownedReady)) {
      let patient: Actor | undefined
      let mostLost = 85
      for (const ally of own) {
        if (!ally.ready || ally.hp >= ally.maxHp) continue
        if (!inCastRange(e, ally, D[ally.kind].r, 'transfusion')) continue
        const attrs = attrsOf(ally)
        if (!attrs.includes('Biological') && !isSc2ZergKind(ally.kind)) continue
        if (this.markers.hasUnitMark('transfusion', ally.id, world.tick)) continue
        const lost = ally.maxHp - ally.hp
        const urgent = ally.maxHp >= 120 && ally.hp / ally.maxHp < 0.42 ? 40 : 0
        if (lost + urgent > mostLost) {
          mostLost = lost + urgent
          patient = ally
        }
      }
      if (patient) {
        this.markers.markUnit('transfusion', patient.id, 125, world.tick, Math.round(0.8 * HZ))
        engine.issue({action: 'ability', ability: 'transfusion', target: patient.id, ids: [e.id]}, team)
        return true
      }
    }

    // 2. Spawn Mutant Larva on nearby un-injected Hatchery / Lair / Hive
    if (canCastSc2Ability(e, 'spawn_larva', world, team, ownedReady)) {
      const totalLarvae = own.filter(a => a.kind === 'sc2_larva').length
      if (totalLarvae < 18) {
        const hatch = own
          .filter(
            h => h.ready && h.injectTicks <= 0 &&
              (h.kind === 'sc2_hatchery' || h.kind === 'sc2_lair' || h.kind === 'sc2_hive') &&
              distance(e, h) <= 220,
          )
          .sort((a, b) => distance(e, a) - distance(e, b))[0]
        if (hatch) {
          engine.issue({action: 'ability', ability: 'spawn_larva', target: hatch.id, ids: [e.id]}, team)
          return true
        }
      }
    }

    // 3. Build Creep Tumor (save 25 energy for Spawn Larva unless 0 tumors exist)
    const tumors = own.filter(t => t.kind === 'sc2_creep_tumor')
    if (
      tumors.length < 12 &&
      (e.energy >= 50 || (tumors.length === 0 && e.energy >= 25)) &&
      canCastSc2Ability(e, 'build_creep_tumor', world, team, ownedReady)
    ) {
      const spot = this.findCreepAdvanceSpot(e, world, team, own, SC2_ABILITIES.build_creep_tumor.range ?? 320)
      if (spot) {
        engine.issue({action: 'ability', ability: 'build_creep_tumor', x: spot.x, y: spot.y, ids: [e.id]}, team)
        return true
      }
    }
    return false
  }

  /** Ported from TactZergAI.galaxy `AIThinkCreepTumor` (L150-181). */
  private thinkCreepTumor(
    e: Actor,
    world: World,
    engine: Sc2Engine,
    team: 0 | 1,
    own: readonly Actor[],
    ownedReady: ReadonlySet<string>,
  ): boolean {
    if (e.tumorSpent || !canCastSc2Ability(e, 'spread_creep_tumor', world, team, ownedReady)) return false
    const tumorCount = own.filter(t => t.kind === 'sc2_creep_tumor').length
    if (tumorCount >= 18) return false

    const spot = this.findCreepAdvanceSpot(e, world, team, own, SC2_ABILITIES.spread_creep_tumor.range ?? 320)
    if (!spot) return false
    engine.issue({action: 'ability', ability: 'spread_creep_tumor', x: spot.x, y: spot.y, ids: [e.id]}, team)
    return true
  }

  private findCreepAdvanceSpot(
    origin: Actor,
    world: World,
    team: 0 | 1,
    own: readonly Actor[],
    maxRange: number,
  ): Pos | undefined {
    const {width, height} = mapSize(world.map)
    const baseDir = Math.atan2(height * 0.5 - origin.y, width * 0.5 - origin.x)
    const angles = [0, 0.45, -0.45, 0.9, -0.9, 1.4, -1.4]
    const dists = [maxRange - 24, maxRange * 0.72, maxRange * 0.5]

    for (const dist of dists) {
      for (const offset of angles) {
        const ang = baseDir + offset
        const cand = clampToMap(world, {
          x: origin.x + Math.cos(ang) * dist,
          y: origin.y + Math.sin(ang) * dist,
        })
        if (!world.sees(team, cand)) continue
        if (!isOnSc2Creep(cand, world.actors, world.creep)) continue
        if (!world.nav.clear(cand, cand)) continue
        const tooCloseToTumorOrBuilding = own.some(
          a => !a.flying && D[a.kind].building &&
            distance(a, cand) < (
              a.kind === 'sc2_creep_tumor'
                ? 155
                : (a.kind === 'sc2_hatchery' || a.kind === 'sc2_lair' || a.kind === 'sc2_hive')
                  ? 215
                  : D[a.kind].r + 28
            ),
        )
        if (!tooCloseToTumorOrBuilding) return cand
      }
    }
    return undefined
  }

  /** Ported from TactZergAI.galaxy `AIThinkRavager` / `RavagerCorrosiveBile` (L1281-1359). */
  private thinkRavager(
    e: Actor,
    world: World,
    engine: Sc2Engine,
    team: 0 | 1,
    own: readonly Actor[],
    visibleFoes: readonly Actor[],
    cloakedShimmers: readonly Actor[],
    ownedReady: ReadonlySet<string>,
  ): boolean {
    if (!canCastSc2Ability(e, 'corrosive_bile', world, team, ownedReady)) return false
    const now = world.tick
    const range = SC2_ABILITIES.corrosive_bile.range ?? 9 * SC2_SCALE

    // Priority 1: Immobile high-value targets (Sieged Tanks, Liberator AG, Bunkers, Static Defense, Pylons, Burrowed/Slowed units)
    let bestImmobile: Pos | undefined
    let bestPrio = 0
    for (const f of [...visibleFoes, ...cloakedShimmers]) {
      if (!inCastRange(e, f, D[f.kind].r, 'corrosive_bile')) continue
      if (this.markers.overlapsPoint('corrosive_bile', f, 30, now)) continue
      let prio = 0
      if (f.kind === 'sc2_siege_tank_sieged' || f.kind === 'sc2_liberator_ag' || f.kind === 'sc2_lurker_burrowed') prio = 5
      else if (f.kind === 'sc2_bunker' || f.kind === 'sc2_photon_cannon' || f.kind === 'sc2_missile_turret' || f.kind === 'sc2_spine_crawler') prio = 4
      else if (f.slowTicks > HZ || f.burrowed) prio = 3
      else if (f.kind === 'sc2_pylon' || f.kind === 'sc2_supply_depot') prio = 2
      if (prio > bestPrio) {
        bestPrio = prio
        bestImmobile = {x: Math.round(f.x), y: Math.round(f.y)}
      }
    }
    if (bestImmobile) {
      this.markers.markPoint('corrosive_bile', bestImmobile, 34, now, Math.round(1.7 * HZ))
      engine.issue({action: 'ability', ability: 'corrosive_bile', x: bestImmobile.x, y: bestImmobile.y, ids: [e.id]}, team)
      return true
    }

    // Priority 2: Best cluster or lead-predicted active combat target
    const clusterPt = findBestAoEPoint({
      caster: e,
      candidates: visibleFoes,
      allies: own,
      castRange: range,
      radius: 34,
      minHits: 1,
      damageBase: 60,
      minScore: 0.75,
      friendlyFirePenalty: 1.2,
      markers: this.markers,
      markerAbility: 'corrosive_bile',
      nowTick: now,
    })
    if (!clusterPt) return false

    this.markers.markPoint('corrosive_bile', clusterPt, 34, now, Math.round(1.7 * HZ))
    engine.issue({action: 'ability', ability: 'corrosive_bile', x: clusterPt.x, y: clusterPt.y, ids: [e.id]}, team)
    return true
  }

  /** Ported from TacticalData.xml `Lurker` / `LurkerBurrowed` (L213-220). */
  private thinkLurker(
    e: Actor,
    world: World,
    engine: Sc2Engine,
    team: 0 | 1,
    visibleFoes: readonly Actor[],
    ownedReady: ReadonlySet<string>,
  ): boolean {
    if (!canCastSc2Ability(e, 'burrow_lurker', world, team, ownedReady)) return false
    if (e.order?.action === 'move') return false

    const groundInRange = visibleFoes.some(
      f => !f.flying && distance(e, f) - D[e.kind].r - D[f.kind].r <= 8.6 * SC2_SCALE,
    )
    if (!groundInRange) return false
    engine.issue({action: 'ability', ability: 'burrow_lurker', ids: [e.id]}, team)
    return true
  }

  private thinkLurkerBurrowed(
    e: Actor,
    world: World,
    engine: Sc2Engine,
    team: 0 | 1,
    visibleFoes: readonly Actor[],
    ownedReady: ReadonlySet<string>,
  ): boolean {
    if (!canCastSc2Ability(e, 'unburrow_lurker', world, team, ownedReady)) return false
    const groundNear = visibleFoes.some(
      f => !f.flying && distance(e, f) - D[e.kind].r - D[f.kind].r <= 10.2 * SC2_SCALE,
    )
    if (!groundNear && e.outOfCombatTicks >= Math.round(2.5 * HZ)) {
      engine.issue({action: 'ability', ability: 'unburrow_lurker', ids: [e.id]}, team)
      return true
    }
    return false
  }

  /** Ported from TactZergAI.galaxy `AIThinkSwarmHostMP` (L1365-1403). */
  private thinkSwarmHost(
    e: Actor,
    world: World,
    engine: Sc2Engine,
    team: 0 | 1,
    visibleFoes: readonly Actor[],
    ownedReady: ReadonlySet<string>,
  ): boolean {
    if (!canCastSc2Ability(e, 'spawn_locusts', world, team, ownedReady)) return false
    const maxR = (SC2_ABILITIES.spawn_locusts.range ?? 14 * SC2_SCALE) + 32
    const groundTarget = visibleFoes
      .filter(f => !f.flying && distance(e, f) <= maxR)
      .sort((a, b) => distance(e, a) - distance(e, b))[0]
    if (!groundTarget) return false

    engine.issue({
      action: 'ability',
      ability: 'spawn_locusts',
      x: Math.round(groundTarget.x),
      y: Math.round(groundTarget.y),
      ids: [e.id],
    }, team)
    return true
  }

  /** Ported from TactZergAI.galaxy `AIThinkInfestor` (Fungal Growth). */
  private thinkInfestor(
    e: Actor,
    world: World,
    engine: Sc2Engine,
    team: 0 | 1,
    own: readonly Actor[],
    visibleFoes: readonly Actor[],
    cloakedShimmers: readonly Actor[],
    ownedReady: ReadonlySet<string>,
  ): boolean {
    if (!canCastSc2Ability(e, 'fungal_growth', world, team, ownedReady)) return false
    const lowVit = vitalFraction(e) < 0.55
    const candidates = [
      ...visibleFoes.filter(f => !D[f.kind].building && f.slowTicks <= HZ),
      ...cloakedShimmers.filter(f => !D[f.kind].building),
    ]
    if (!candidates.length) return false

    const pt = findBestAoEPoint({
      caster: e,
      candidates,
      allies: own,
      castRange: SC2_ABILITIES.fungal_growth.range ?? 10 * SC2_SCALE,
      radius: SC2_ABILITIES.fungal_growth.radius ?? 72,
      minHits: lowVit || cloakedShimmers.length > 0 ? 1 : 3,
      damageBase: 45,
      minScore: lowVit || cloakedShimmers.length > 0 ? 0.7 : 2.1,
      markers: this.markers,
      markerAbility: 'fungal_growth',
      nowTick: world.tick,
    })
    if (!pt) return false

    this.markers.markPoint('fungal_growth', pt, 72, world.tick, 3 * HZ)
    engine.issue({action: 'ability', ability: 'fungal_growth', x: pt.x, y: pt.y, ids: [e.id]}, team)
    return true
  }

  /** Ported from TactZergAI.galaxy `AIThinkViper` (Abduct high-value/massive/sieged + Blinding Cloud on ranged). */
  private thinkViper(
    e: Actor,
    world: World,
    engine: Sc2Engine,
    team: 0 | 1,
    own: readonly Actor[],
    visibleFoes: readonly Actor[],
    ownedReady: ReadonlySet<string>,
  ): boolean {
    const now = world.tick

    // 1. Abduct Massive / Sieged / High-cost enemy units into our nearby army
    if (canCastSc2Ability(e, 'abduct', world, team, ownedReady)) {
      const alliesNearViper = own.filter(
        a => a.id !== e.id && military(a) && isArmedThreat(a) && distance(e, a) <= 6 * SC2_SCALE,
      ).length
      if (alliesNearViper >= 2) {
        let bestPull: Actor | undefined
        let bestScore = -Infinity
        for (const f of visibleFoes) {
          if (D[f.kind].building || !inCastRange(e, f, D[f.kind].r, 'abduct')) continue
          if (distance(e, f) < 4.8 * SC2_SCALE) continue // already close enough
          if (this.markers.hasUnitMark('abduct', f.id, now)) continue
          const attrs = attrsOf(f)
          const highPriority =
            attrs.includes('Massive') ||
            f.kind === 'sc2_siege_tank' || f.kind === 'sc2_siege_tank_sieged' ||
            f.kind === 'sc2_immortal' || f.kind === 'sc2_disruptor' || f.kind === 'sc2_liberator_ag'
          if (!highPriority) continue
          const score = vitalsOf(f) + (f.kind === 'sc2_siege_tank_sieged' ? 160 : 0)
          if (score > bestScore) {
            bestScore = score
            bestPull = f
          }
        }
        if (bestPull) {
          this.markers.markUnit('abduct', bestPull.id, 0, now, 3 * HZ)
          engine.issue({action: 'ability', ability: 'abduct', target: bestPull.id, ids: [e.id]}, team)
          return true
        }
      }
    }

    // 2. Blinding Cloud on a clump of ranged ground units
    if (canCastSc2Ability(e, 'blinding_cloud', world, team, ownedReady)) {
      const rangedGround = visibleFoes.filter(f => !f.flying && !D[f.kind].building && isRangedAttacker(f))
      if (rangedGround.length >= 2) {
        const hasSiege = rangedGround.some(f => f.kind === 'sc2_siege_tank_sieged')
        const pt = findBestAoEPoint({
          caster: e,
          candidates: rangedGround,
          castRange: SC2_ABILITIES.blinding_cloud.range ?? 11 * SC2_SCALE,
          radius: SC2_ABILITIES.blinding_cloud.radius ?? 64,
          minHits: hasSiege ? 2 : 3,
          damageBase: 60,
          minScore: hasSiege ? 1.5 : 2.5,
          markers: this.markers,
          markerAbility: 'blinding_cloud',
          nowTick: now,
        })
        if (pt) {
          this.markers.markPoint('blinding_cloud', pt, 64, now, 4 * HZ)
          engine.issue({action: 'ability', ability: 'blinding_cloud', x: pt.x, y: pt.y, ids: [e.id]}, team)
          return true
        }
      }
    }
    return false
  }

  /** Ported from TactZergAI.galaxy `AIThinkCrawler` & `AIThinkCrawlerUprooted` (L1138-1209). */
  private thinkCrawler(
    e: Actor,
    world: World,
    engine: Sc2Engine,
    team: 0 | 1,
    own: readonly Actor[],
    visibleFoes: readonly Actor[],
    ownedReady: ReadonlySet<string>,
  ): boolean {
    if (!e.uprooted) {
      if (world.creep.footprintTouchesCreep(e, D[e.kind].r)) return false
      const fighting = visibleFoes.some(f => distance(e, f) <= 8 * SC2_SCALE)
      if (!fighting && canCastSc2Ability(e, 'uproot_crawler', world, team, ownedReady)) {
        engine.issue({action: 'ability', ability: 'uproot_crawler', ids: [e.id]}, team)
        return true
      }
      return false
    }

    if (e.order?.action === 'ability' && e.order.ability === 'root_crawler') return false
    const hatch = own
      .filter(h => h.ready && (h.kind === 'sc2_hatchery' || h.kind === 'sc2_lair' || h.kind === 'sc2_hive'))
      .sort((a, b) => distance(e, a) - distance(e, b))[0]
    if (!hatch) return false

    const {width, height} = mapSize(world.map)
    const toCenter = Math.atan2(height * 0.5 - hatch.y, width * 0.5 - hatch.x)
    for (let step = 0; step < 10; step++) {
      const ang = toCenter + (step % 2 ? 1 : -1) * Math.ceil(step / 2) * 0.38
      const cand = clampToMap(world, {
        x: hatch.x + Math.cos(ang) * 165,
        y: hatch.y + Math.sin(ang) * 165,
      })
      if (isOnSc2Creep(cand, world.actors, world.creep) && siteAllowed(e.kind, cand, world.actors.filter(a => a !== e), team, world.map, world.creep)) {
        engine.issue({action: 'ability', ability: 'root_crawler', x: cand.x, y: cand.y, ids: [e.id]}, team)
        return true
      }
    }
    return false
  }

  // ============================================================================
  //  PROTOSS TACTICAL AI
  // ============================================================================

  /** Ported from TactProtAI.galaxy `AIThinkNexus` (Chrono Boost active research or production). */
  private thinkNexus(
    e: Actor,
    world: World,
    engine: Sc2Engine,
    team: 0 | 1,
    own: readonly Actor[],
    ownedReady: ReadonlySet<string>,
  ): boolean {
    if (!canCastSc2Ability(e, 'chrono_boost', world, team, ownedReady)) return false
    if (!ownedReady.has('sc2_pylon')) return false

    // Prioritize active tech research, then Robotics/Stargate/Gateway/WarpGate production, then worker Nexus
    const target =
      own.find(b => b.ready && D[b.kind].building && b.chronoTicks <= 0 && !!b.researchJob) ??
      own.find(
        b => b.ready && b.chronoTicks <= 0 &&
          (b.kind === 'sc2_robotics_facility' || b.kind === 'sc2_stargate' || b.kind === 'sc2_gateway') &&
          (b.factory?.jobs.length ?? 0) > 0,
      ) ??
      own.find(
        b => b.ready && b.chronoTicks <= 0 && b.kind === 'sc2_warpgate' && (b.abilityCds.get('warpgate_cd') ?? 0) > 5 * HZ,
      ) ??
      (e.chronoTicks <= 0 && (e.factory?.jobs.length ?? 0) > 0 ? e : undefined)

    if (!target) return false
    engine.issue({action: 'ability', ability: 'chrono_boost', target: target.id, ids: [e.id]}, team)
    return true
  }

  /** Ported from TactProtAI.galaxy `AIThinkGateway` (L934-960): auto-upgrade idle Gateways to WarpGates. */
  private thinkGateway(
    e: Actor,
    world: World,
    engine: Sc2Engine,
    team: 0 | 1,
    ownedReady: ReadonlySet<string>,
  ): boolean {
    if (!canCastSc2Ability(e, 'morph_warpgate', world, team, ownedReady)) return false
    if (e.factory && e.factory.jobs.length > 0) return false
    engine.issue({action: 'ability', ability: 'morph_warpgate', ids: [e.id]}, team)
    return true
  }

  /** Ported from TargetFindData.xml `Blink` (`BlinkRetreat` <55% vitals & `BlinkAttack` >78% vitals). */
  private thinkStalker(
    e: Actor,
    world: World,
    engine: Sc2Engine,
    team: 0 | 1,
    own: readonly Actor[],
    visibleFoes: readonly Actor[],
    ownedReady: ReadonlySet<string>,
  ): boolean {
    if (!canCastSc2Ability(e, 'blink', world, team, ownedReady)) return false
    const maxBlink = SC2_ABILITIES.blink.range ?? 8 * SC2_SCALE
    const vf = vitalFraction(e)

    // 1. BlinkRetreat: low shields/hull while actively taking fire -> blink directly away from nearest threat
    if (vf < 0.56 && e.outOfCombatTicks <= Math.round(1.2 * HZ)) {
      const threat = visibleFoes
        .filter(f => isArmedThreat(f) && distance(e, f) <= 8.5 * SC2_SCALE)
        .sort((a, b) => distance(e, a) - distance(e, b))[0]
      if (threat) {
        const home = own.find(b => b.kind === 'sc2_nexus' && b.ready)
        const awayAng = home
          ? Math.atan2(home.y - e.y, home.x - e.x)
          : Math.atan2(e.y - threat.y, e.x - threat.x)
        const dest = clampToMap(world, {
          x: e.x + Math.cos(awayAng) * maxBlink,
          y: e.y + Math.sin(awayAng) * maxBlink,
        })
        if (world.nav.clear(dest, dest)) {
          engine.issue({action: 'ability', ability: 'blink', x: dest.x, y: dest.y, ids: [e.id]}, team)
          return true
        }
      }
    }

    // 2. BlinkAttack: healthy Stalker closing onto out-of-range high-value air/siege target with local numerical advantage
    if (vf > 0.78 && e.order?.action !== 'move') {
      const chaseTarget = visibleFoes.find(f => {
        const d = distance(e, f)
        if (d < 7 * SC2_SCALE || d > 12 * SC2_SCALE) return false
        return f.flying || f.kind === 'sc2_siege_tank_sieged' || f.maxEnergy > 0
      })
      if (chaseTarget) {
        const localAllies = own.filter(a => military(a) && distance(a, chaseTarget) <= 12 * SC2_SCALE).length
        const localFoes = visibleFoes.filter(f => isArmedThreat(f) && distance(f, chaseTarget) <= 8 * SC2_SCALE).length
        if (localAllies > localFoes + 1) {
          const ang = Math.atan2(chaseTarget.y - e.y, chaseTarget.x - e.x)
          const stepDist = Math.min(maxBlink, Math.max(96, distance(e, chaseTarget) - 5 * SC2_SCALE))
          const dest = clampToMap(world, {
            x: e.x + Math.cos(ang) * stepDist,
            y: e.y + Math.sin(ang) * stepDist,
          })
          if (world.nav.clear(dest, dest)) {
            engine.issue({action: 'ability', ability: 'blink', x: dest.x, y: dest.y, ids: [e.id]}, team)
            return true
          }
        }
      }
    }
    return false
  }

  /** Ported from TactProtAI.galaxy `AIThinkSentry` / `GuardianShield` (L240-264). */
  private thinkSentry(
    e: Actor,
    world: World,
    engine: Sc2Engine,
    team: 0 | 1,
    own: readonly Actor[],
    visibleFoes: readonly Actor[],
    ownedReady: ReadonlySet<string>,
  ): boolean {
    if (e.guardianShieldTicks > 0) return false
    if (!canCastSc2Ability(e, 'guardian_shield', world, team, ownedReady)) return false

    const rangedEnemies = visibleFoes.filter(
      f => isRangedAttacker(f) && distance(e, f) <= 9.5 * SC2_SCALE,
    ).length
    if (rangedEnemies < 2) return false

    const alliesGuarded = own.filter(
      a => a.id !== e.id && military(a) && !a.flying && distance(e, a) <= 4.8 * SC2_SCALE,
    ).length
    if (alliesGuarded < 1 && e.outOfCombatTicks > HZ) return false

    engine.issue({action: 'ability', ability: 'guardian_shield', ids: [e.id]}, team)
    return true
  }

  /** Ported from TactProtAI.galaxy `AIThinkAdept` (L1476-1532): Psionic Transfer escape when retreating. */
  private thinkAdept(
    e: Actor,
    world: World,
    engine: Sc2Engine,
    team: 0 | 1,
    visibleFoes: readonly Actor[],
    ownedReady: ReadonlySet<string>,
  ): boolean {
    if (!canCastSc2Ability(e, 'psionic_transfer', world, team, ownedReady)) return false
    if (e.order?.action === 'move' && e.order.x !== undefined && e.order.y !== undefined) {
      const dest = {x: e.order.x, y: e.order.y}
      if (distance(e, dest) >= 8.5 * SC2_SCALE && visibleFoes.some(f => distance(e, f) <= 8 * SC2_SCALE)) {
        engine.issue({action: 'ability', ability: 'psionic_transfer', x: dest.x, y: dest.y, ids: [e.id]}, team)
        return true
      }
    }
    return false
  }

  /** Ported from TactProtAI.galaxy `AIThinkHighTemplar` + TargetFindData.xml `PsiStorm` (Psi Storm + Feedback). */
  private thinkHighTemplar(
    e: Actor,
    world: World,
    engine: Sc2Engine,
    team: 0 | 1,
    own: readonly Actor[],
    visibleFoes: readonly Actor[],
    cloakedShimmers: readonly Actor[],
    ownedReady: ReadonlySet<string>,
  ): boolean {
    const now = world.tick
    const lowVit = vitalFraction(e) < 0.45

    // 1. Psionic Storm (avoiding active storms & friendly clusters!)
    if (canCastSc2Ability(e, 'psi_storm', world, team, ownedReady)) {
      const stormCandidates = [
        ...visibleFoes.filter(f => !D[f.kind].building),
        ...cloakedShimmers.filter(f => !D[f.kind].building),
      ].filter(f => !engine.hazardZones.some(z => z.kind === 'psi_storm' && distance(z, f) <= z.r * 0.85))

      if (stormCandidates.length > 0) {
        const pt = findBestAoEPoint({
          caster: e,
          candidates: stormCandidates,
          allies: own,
          castRange: SC2_ABILITIES.psi_storm.range ?? 9 * SC2_SCALE,
          radius: SC2_ABILITIES.psi_storm.radius ?? 56,
          minHits: lowVit ? 1 : 3,
          damageBase: lowVit ? 35 : 50,
          minScore: lowVit ? 0.6 : 2.3,
          friendlyFirePenalty: 1.4,
          markers: this.markers,
          markerAbility: 'psi_storm',
          nowTick: now,
        })
        if (pt) {
          this.markers.markPoint('psi_storm', pt, 64, now, Math.round(2.8 * HZ))
          engine.issue({action: 'ability', ability: 'psi_storm', x: pt.x, y: pt.y, ids: [e.id]}, team)
          return true
        }
      }
    }

    // 2. Feedback on high-energy enemy spellcasters / Medivacs
    if (canCastSc2Ability(e, 'feedback', world, team, ownedReady)) {
      const minEnergy = lowVit ? 50 : 85
      let bestCaster: Actor | undefined
      let mostEnergy = minEnergy
      for (const f of visibleFoes) {
        if (D[f.kind].building || f.maxEnergy <= 0 || f.energy < minEnergy) continue
        if (!inCastRange(e, f, D[f.kind].r, 'feedback')) continue
        if (this.markers.hasUnitMark('feedback', f.id, now)) continue
        if (f.energy > mostEnergy) {
          mostEnergy = f.energy
          bestCaster = f
        }
      }
      if (bestCaster) {
        this.markers.markUnit('feedback', bestCaster.id, bestCaster.energy, now, HZ)
        engine.issue({action: 'ability', ability: 'feedback', target: bestCaster.id, ids: [e.id]}, team)
        return true
      }
    }
    return false
  }

  /** Ported from TactProtAI.galaxy `AIThinkDisruptor` (Purification Nova). */
  private thinkDisruptor(
    e: Actor,
    world: World,
    engine: Sc2Engine,
    team: 0 | 1,
    own: readonly Actor[],
    visibleFoes: readonly Actor[],
    ownedReady: ReadonlySet<string>,
  ): boolean {
    if (!canCastSc2Ability(e, 'purification_nova', world, team, ownedReady)) return false
    const groundUnits = visibleFoes.filter(f => !f.flying && !D[f.kind].building)
    if (!groundUnits.length) return false

    const pt = findBestAoEPoint({
      caster: e,
      candidates: groundUnits,
      allies: own.filter(a => !a.flying),
      castRange: SC2_ABILITIES.purification_nova.range ?? 11 * SC2_SCALE,
      radius: SC2_ABILITIES.purification_nova.radius ?? 52,
      minHits: 2,
      damageBase: 110,
      minScore: 1.35,
      friendlyFirePenalty: 2.0,
      markers: this.markers,
      markerAbility: 'purification_nova',
      nowTick: world.tick,
    })
    if (!pt) return false

    this.markers.markPoint('purification_nova', pt, 56, world.tick, 2 * HZ)
    engine.issue({action: 'ability', ability: 'purification_nova', x: pt.x, y: pt.y, ids: [e.id]}, team)
    return true
  }

  /** Ported from TactProtAI.galaxy `AIThinkVoidRay` (Prismatic Alignment vs Armored / heavy structures). */
  private thinkVoidRay(
    e: Actor,
    world: World,
    engine: Sc2Engine,
    team: 0 | 1,
    visibleFoes: readonly Actor[],
    ownedReady: ReadonlySet<string>,
  ): boolean {
    if (e.prismaticTicks > 0) return false
    if (!canCastSc2Ability(e, 'prismatic_alignment', world, team, ownedReady)) return false

    const armoredInRange = visibleFoes.some(
      f => distance(e, f) - D[e.kind].r - D[f.kind].r <= 6.3 * SC2_SCALE &&
        (attrsOf(f).includes('Armored') || (D[f.kind].building && maxVitalsOf(f) >= 300)),
    )
    if (!armoredInRange) return false
    engine.issue({action: 'ability', ability: 'prismatic_alignment', ids: [e.id]}, team)
    return true
  }
}
