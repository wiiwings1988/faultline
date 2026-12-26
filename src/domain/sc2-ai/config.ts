// PLACEHOLDER_SC2: Shared configuration, deterministic tactical target-finding primitives (AIBestTargetPoint / AIMarker),
// and fog-honest unit queries ported from StarCraft II (3.1.4 LotV) TacticalAI.galaxy & TargetFindData.xml.
import { detHypot } from '../../units/det-math.ts'
import type { Actor } from '../actor.ts'
import { distance } from '../path.ts'
import { actorAttributes } from '../sc2-data/effects.ts'
import { gridToWorld } from '../sc2-data/state.ts'
import { ANVIL } from '../../units/anvil.ts'
import { D, HZ, mapSize, military, type Pos } from '../shared.ts'
import type { World } from '../world.ts'
import { SC2_GAMEDATA, sc2XmlAbilityIds } from '../../units/sc2-gamedata.generated.ts'
import {
  SC2_ABILITIES, SC2_ACTIVE_HIDDEN_WEAPONS, SC2_SCALE, SC2_TERRAN_STATS,
  isSc2Kind, sc2PrereqMet,
} from '../../units/sc2-terran.ts'

/** Central tuning knobs for the ported SC2 tactical & melee AI. */
export const SC2_AI_CONFIG = Object.freeze({
  /** Tactical spellcasting & micro cadence: 5 ticks = 0.25s at 20 Hz. */
  tacticalIntervalTicks: 5,
  /** Cap active spell/micro commands per 0.25s pass to prevent frame spikes and simultaneous spell dumps. */
  maxCastsPerPass: 8,
  /** Strategic macro, tech, expansion & wave cadence: 20 ticks = 1.0s at 20 Hz. */
  meleeIntervalTicks: HZ,
  /** Multiplier on SC2 CTargetFindBestPoint minimum hit count / score thresholds (1.0 = LotV standard). */
  aoeThresholdScale: 1.0,
  /** Earliest timing (seconds) for natural 2nd-base expansion and 3rd-base expansion. */
  firstExpandSec: 70,
  secondExpandSec: 185,
  /** Earliest timing (seconds) for the opening main attack wave. */
  firstAttackSec: 65,
})

interface PointMark {
  readonly ability: string
  readonly x: number
  readonly y: number
  readonly r: number
  readonly expireTick: number
}

interface UnitDamageMark {
  readonly ability: string
  readonly targetId: number
  readonly damage: number
  readonly expireTick: number
}

/**
 * Deterministic equivalent of SC2's `AIMarker` (`tacticalai.galaxy` L237):
 * prevents multiple casters from dumping duplicate lethal single-target or overlapping AoE spells
 * onto the same target before the projectile/effect lands.
 */
export class CastMarkerBook {
  private readonly unitMarks: UnitDamageMark[] = []
  private readonly pointMarks: PointMark[] = []

  prune(nowTick: number): void {
    for (let i = this.unitMarks.length - 1; i >= 0; i--) {
      if (this.unitMarks[i].expireTick <= nowTick) this.unitMarks.splice(i, 1)
    }
    for (let i = this.pointMarks.length - 1; i >= 0; i--) {
      if (this.pointMarks[i].expireTick <= nowTick) this.pointMarks.splice(i, 1)
    }
  }

  markUnit(ability: string, targetId: number, damage: number, nowTick: number, durationTicks = 2 * HZ): void {
    this.unitMarks.push({ability, targetId, damage, expireTick: nowTick + durationTicks})
  }

  hasUnitMark(ability: string, targetId: number, nowTick: number): boolean {
    return this.unitMarks.some(m => m.expireTick > nowTick && m.ability === ability && m.targetId === targetId)
  }

  markedDamageOn(targetId: number, nowTick: number): number {
    let sum = 0
    for (const m of this.unitMarks) {
      if (m.expireTick > nowTick && m.targetId === targetId) sum += m.damage
    }
    return sum
  }

  markPoint(ability: string, p: Pos, r: number, nowTick: number, durationTicks = 3 * HZ): void {
    this.pointMarks.push({ability, x: p.x, y: p.y, r, expireTick: nowTick + durationTicks})
  }

  overlapsPoint(ability: string, p: Pos, minSeparation: number, nowTick: number): boolean {
    for (const m of this.pointMarks) {
      if (m.expireTick <= nowTick || m.ability !== ability) continue
      if (detHypot(m.x - p.x, m.y - p.y) < minSeparation) return true
    }
    return false
  }
}

export function vitalsOf(e: Actor): number {
  return e.hp + e.shields
}

export function maxVitalsOf(e: Actor): number {
  return Math.max(1, e.maxHp + e.maxShields)
}

export function vitalFraction(e: Actor): number {
  return vitalsOf(e) / maxVitalsOf(e)
}

export function attrsOf(e: Actor): readonly string[] {
  return actorAttributes(e)
}

export function maxWeaponRangeWorld(e: Actor): number {
  if (e.kind === 'firebat') return D.firebat.range
  if (e.kind === 'sc2_lurker') return gridToWorld(9)
  if (e.sc2Data?.anvil) return gridToWorld(ANVIL.range)
  if (e.sc2Data) {
    const u = SC2_GAMEDATA.units[e.sc2Data.unitId]
    if (u && u.weapons.length > 0) {
      let best = 0
      for (const link of u.weapons) {
        const w = SC2_GAMEDATA.weapons[link.weapon]
        if (w && (!w.hidden || SC2_ACTIVE_HIDDEN_WEAPONS.has(w.id))) {
          best = Math.max(best, gridToWorld(w.range))
        }
      }
      if (best > 0) return best
    }
  }
  if (isSc2Kind(e.kind)) {
    let best = 0
    for (const w of SC2_TERRAN_STATS[e.kind].weapons) best = Math.max(best, w.range)
    return best
  }
  return D[e.kind].range
}

export function canShootLayer(e: Actor, flying: boolean): boolean {
  if (e.kind === 'firebat' || e.kind === 'sc2_lurker') return !flying
  // The compiled ground loadout stays unchanged after the flight upgrade.
  if (e.kind === 'sc2_reaper') return !flying || e.flying
  if (e.kind === 'sc2_widow_mine') return true
  if (e.sc2Data) {
    const u = SC2_GAMEDATA.units[e.sc2Data.unitId]
    if (u) {
      for (const link of u.weapons) {
        const w = SC2_GAMEDATA.weapons[link.weapon]
        if (!w || (w.hidden && !SC2_ACTIVE_HIDDEN_WEAPONS.has(w.id))) continue
        if (w.targetFilters.layer === 'both') return true
        if (w.targetFilters.layer === (flying ? 'air' : 'ground')) return true
      }
    }
  }
  if (isSc2Kind(e.kind)) {
    for (const w of SC2_TERRAN_STATS[e.kind].weapons) {
      if (w.target === 'both' || w.target === (flying ? 'air' : 'ground')) return true
    }
  }
  return !flying && D[e.kind].damage > 0
}

export function isRangedAttacker(e: Actor): boolean {
  return maxWeaponRangeWorld(e) > 2.2 * SC2_SCALE
}

export function isMeleeAttacker(e: Actor): boolean {
  const r = maxWeaponRangeWorld(e)
  return !D[e.kind].building && r > 0 && r <= 2.2 * SC2_SCALE
}

export function isArmedThreat(e: Actor): boolean {
  if (e.kind === 'sc2_scv' || e.kind === 'sc2_drone' || e.kind === 'sc2_probe') return false
  return maxWeaponRangeWorld(e) > 0 ||
    e.kind === 'sc2_bunker' || e.kind === 'sc2_widow_mine' ||
    e.kind === 'sc2_high_templar' || e.kind === 'sc2_disruptor' ||
    e.kind === 'sc2_infestor' || e.kind === 'sc2_viper' ||
    e.kind === 'sc2_raven' || e.kind === 'sc2_ghost' || e.kind === 'sc2_swarm_host'
}

/** Combat value estimate mirroring `AIUnitGroupStrength` for wave Attack/Retreat decisions. */
export function unitCombatValue(e: Actor): number {
  if (e.hp <= 0) return 0
  if (e.kind === 'sc2_bunker') return (150 + e.cargoIds.length * 75) * (0.4 + 0.6 * vitalFraction(e))
  if (!military(e) && !D[e.kind].building) return 0
  if (D[e.kind].building && !isArmedThreat(e)) return 0
  const m = Math.max(50, D[e.kind].cost)
  const g = D[e.kind].gas ?? (isSc2Kind(e.kind) ? SC2_TERRAN_STATS[e.kind].gas : 0)
  return (m + g * 1.6) * (0.35 + 0.65 * vitalFraction(e))
}

export function collectOwnedReadyKinds(world: World, team: number): Set<string> {
  const s = new Set<string>()
  for (const e of world.actors) {
    if (e.team === team && e.hp > 0 && e.ready) s.add(e.kind)
  }
  return s
}

/** Fog-honest check whether an ability can be fired right now by `caster`. */
export function canCastSc2Ability(
  caster: Actor,
  abilityId: string,
  world: World,
  team: number,
  ownedReady: ReadonlySet<string>,
): boolean {
  if (!caster.ready || caster.hp <= 0 || caster.garrisonId !== undefined) return false
  if (caster.morphTarget || caster.castAbility) return false
  const spec = SC2_ABILITIES[abilityId]
  if (!spec) return false
  if ((caster.abilityCds.get(abilityId) ?? 0) > 0) return false
  if (spec.energy && caster.energy < spec.energy) return false
  if (spec.reqUpgrade && !world.upgrades[team].has(spec.reqUpgrade)) return false
  if (spec.reqBuilding && !sc2PrereqMet([spec.reqBuilding], ownedReady)) return false
  if (caster.sc2Data) {
    const xmlIds = SC2_GAMEDATA.abilities[abilityId] ? [abilityId] : sc2XmlAbilityIds(abilityId)
    for (const xid of xmlIds) {
      if ((caster.sc2Data.abilCooldownGameSec.get(xid) ?? 0) > 0) return false
    }
  }
  return true
}

export function inCastRange(caster: Actor, targetPos: Pos, targetRadius: number, abilityId: string, bonus = 6): boolean {
  const range = SC2_ABILITIES[abilityId]?.range
  if (!range) return true
  const edge = distance(caster, targetPos) - D[caster.kind].r - targetRadius
  return edge <= range + bonus
}

export function clampToMap(world: World, p: Pos, pad = 48): Pos {
  const {width, height} = mapSize(world.map)
  return {
    x: Math.max(pad, Math.min(width - pad, Math.round(p.x))),
    y: Math.max(pad, Math.min(height - pad, Math.round(p.y))),
  }
}

export interface AoESearchOptions {
  readonly caster: Actor
  readonly candidates: readonly Actor[]
  readonly allies?: readonly Actor[]
  readonly castRange: number
  readonly radius: number
  readonly minHits: number
  readonly damageBase: number
  readonly minScore: number
  readonly bonusAttr?: string
  readonly friendlyFirePenalty?: number
  readonly customTargetScore?: (foe: Actor) => number
  readonly markers?: CastMarkerBook
  readonly markerAbility?: string
  readonly nowTick?: number
}

/**
 * Deterministic port of SC2's `AIBestTargetPoint` / `CTargetFindBestPoint` (`tactterrai.galaxy` L1350, `TargetFindData.xml`):
 * Evaluates candidate enemy positions and pairwise cluster midpoints within `castRange` of `caster`.
 * Each hit enemy contributes `clamp(vitals / damageBase, 0, 1)` (+ up to `1.0` if `bonusAttr` matches),
 * minus `friendlyFirePenalty` for any allied unit caught in the blast radius.
 */
export function findBestAoEPoint(opts: AoESearchOptions): Pos | undefined {
  const {
    caster, candidates, allies, castRange, radius,
    damageBase, bonusAttr, friendlyFirePenalty = 0,
    customTargetScore, markers, markerAbility, nowTick = 0,
  } = opts
  const scale = SC2_AI_CONFIG.aoeThresholdScale
  const minHits = Math.max(1, Math.round(opts.minHits * scale))
  const minScore = opts.minScore * scale

  const reachable = candidates.filter(
    f => distance(caster, f) - D[caster.kind].r - D[f.kind].r <= castRange + radius * 0.65,
  )
  if (reachable.length < minHits) return undefined

  const testPoints: Pos[] = []
  for (let i = 0; i < reachable.length; i++) {
    const a = reachable[i]
    if (distance(caster, a) - D[caster.kind].r <= castRange) {
      testPoints.push({x: a.x, y: a.y})
    }
    for (let j = i + 1; j < reachable.length && testPoints.length < 48; j++) {
      const b = reachable[j]
      if (distance(a, b) <= radius * 1.85) {
        const mx = (a.x + b.x) * 0.5
        const my = (a.y + b.y) * 0.5
        if (detHypot(mx - caster.x, my - caster.y) - D[caster.kind].r <= castRange) {
          testPoints.push({x: Math.round(mx), y: Math.round(my)})
        }
      }
    }
  }

  let bestPoint: Pos | undefined
  let bestScore = -Infinity

  for (const pt of testPoints) {
    if (markers && markerAbility && markers.overlapsPoint(markerAbility, pt, radius * 1.15, nowTick)) {
      continue
    }
    let hits = 0
    let score = 0
    for (const foe of reachable) {
      if (distance(pt, foe) <= radius + D[foe.kind].r * 0.55) {
        hits++
        if (customTargetScore) {
          score += customTargetScore(foe)
        } else {
          const base = Math.min(1, vitalsOf(foe) / Math.max(1, damageBase))
          const bonus = bonusAttr && attrsOf(foe).includes(bonusAttr) ? base : 0
          score += base + bonus
        }
      }
    }
    if (hits < minHits) continue

    if (friendlyFirePenalty > 0 && allies) {
      let friendlyHits = 0
      for (const ally of allies) {
        if (D[ally.kind].building) continue
        if (distance(pt, ally) <= radius + D[ally.kind].r * 0.5) {
          friendlyHits++
          score -= friendlyFirePenalty
        }
      }
      // Never drop lethal friendly-fire AoE onto an equal or larger group of own troops
      if (friendlyHits >= hits) continue
    }

    if (score >= minScore && score > bestScore) {
      bestScore = score
      bestPoint = pt
    }
  }

  return bestPoint
}
