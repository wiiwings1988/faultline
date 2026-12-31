// PLACEHOLDER_SC2: Universal SC2 CValidator, CEffect (Damage, Set, Switch, Persistent, EnumArea, LaunchMissile),
// 20 Hz deterministic projectile flight queue, timed multi-shot salvo scheduler, and CAbilEffectInstant executor.
import { detAtan2, detCos, detSin } from '../../units/det-math.ts'
import { sc2AutocastEnabled } from '../../units/sc2-autocast.ts'
import type { Actor } from '../actor.ts'
import { ANVIL } from '../../units/anvil.ts'
import { medicArmor } from '../medic.ts'
import { addMirrorHit, mirrorPenalty } from '../mirror-erosion.ts'
import { absorbedByMirror, directWeaponImpact } from '../mirror-armor.ts'
import { distance } from '../path.ts'
import { D, HZ, isCombatTeam, type DamageKind, type DeathType, type Pos } from '../shared.ts'
import { SC2_TERRAN_STATS, isSc2Kind } from '../../units/sc2-terran.ts'
import {
  SC2_FASTER, SC2_GAMEDATA, sc2XmlAbilityIds,
  type Sc2EffectData, type Sc2TargetFilterSpec,
} from '../../units/sc2-gamedata.generated.ts'
import {
  DT_GAME, DT_REAL, copyPos, gameSpeedToWorld, gridToWorld, wrapAngle,
  type Sc2WorldHost,
} from './state.ts'
import type { Sc2TeamCatalog } from './team-catalog.ts'

type WorldRef = Sc2WorldHost<Actor>

const EMPTY_UNITS: ReadonlySet<string> = new Set()

const anvilImpact: Sc2EffectData = {
  id: ANVIL.effect, kind: 'CEffectDamage', validators: [], damageKind: 'Melee',
  amount: ANVIL.damage, attributeBonus: {Armored: ANVIL.armoredBonus},
  deathType: 'normal', callForHelp: true,
}

export interface ActiveSc2Projectile {
  impactTick: number
  readonly impactEffect: string
  readonly attackerId: number
  readonly attackerTeam: number
  readonly attackerKind: Actor['kind']
  readonly attackerPos: Pos
  readonly targetId: number
  lastTargetPos: Pos
  targetFlying: boolean
  readonly causeOverride?: DamageKind
  readonly weaponLevel: number
  readonly rootWeaponEffect?: string
  readonly hitMarkers?: Set<number>
  readonly podAdjacency?: true
}

export interface ActiveSc2PersistentBurst {
  remainingGameSec: number
  readonly subEffectId: string
  readonly casterId: number
  readonly targetId: number
  readonly shotStyle?: string
  readonly causeOverride?: DamageKind
  readonly splashWorld?: number
  readonly weaponLevel: number
  readonly rootWeaponEffect?: string
}

export function actorAttributes(target: Actor): readonly string[] {
  if (target.sc2Data) {
    return SC2_GAMEDATA.units[target.sc2Data.unitId]?.attributes ?? []
  }
  if (isSc2Kind(target.kind)) return SC2_TERRAN_STATS[target.kind].attributes
  if (target.kind === 'firebat') return ['Armored', 'Biological']
  if (target.kind === 'medic') return ['Light', 'Biological']
  return D[target.kind].building ? ['Armored', 'Mechanical', 'Structure'] : ['Armored', 'Mechanical']
}

function lifeArmor(
  target: Actor,
  world: WorldRef,
  teamCatalogs: readonly Sc2TeamCatalog[],
): number {
  if (target.sc2Data && isCombatTeam(target.team)) {
    let arm = teamCatalogs[target.team].unitLifeArmor(target.sc2Data.unitId) + target.sc2Data.lifeArmorBonus
    if (target.armorDebuffTicks > 0) arm -= 3
    return arm
  }
  if (target.kind === 'medic') return medicArmor(target, world.upgrades)
  if (!isSc2Kind(target.kind)) return target.kind === 'firebat' ? 1 : 0
  const spec = SC2_TERRAN_STATS[target.kind]
  let arm = spec.armor
  const ups = isCombatTeam(target.team) ? world.upgrades[target.team] : undefined
  if (ups) {
    if (spec.armorGroup === 'infantry') {
      arm += (ups.has('infantry_armor_1') ? 1 : 0) + (ups.has('infantry_armor_2') ? 1 : 0) + (ups.has('infantry_armor_3') ? 1 : 0)
    } else if (spec.armorGroup === 'vehicle_ship') {
      arm += (ups.has('vehicle_plating_1') ? 1 : 0) + (ups.has('vehicle_plating_2') ? 1 : 0) + (ups.has('vehicle_plating_3') ? 1 : 0)
    } else if (spec.armorGroup === 'building' && ups.has('building_armor')) {
      arm += 2
    }
  }
  if (target.armorDebuffTicks > 0) arm -= 3
  return arm
}

// All life-armour consumers share a single modifier. Shield armour and
// effects which bypass armour retain their own existing paths.
export function effectiveTargetArmor(
  target: Actor,
  world: WorldRef,
  teamCatalogs: readonly Sc2TeamCatalog[],
  phase: 'damage' | 'snapshot' = 'snapshot',
): number {
  const base = lifeArmor(target,world,teamCatalogs)
  if (phase === 'damage' && target.shields > 0) return base
  return base - mirrorPenalty(target,world.tick,phase)
}

export function tryStartImmortalBarrier(world: WorldRef, immortal: Actor): boolean {
  if (immortal.kind !== 'sc2_immortal' || immortal.hp <= 0 || !immortal.ready || immortal.barrierTicks > 0) return false
  const freeCast = immortal.team === 0 && Boolean(world.cheats?.freeCast)
  const cd = immortal.abilityCds.get('immortal_barrier') ?? immortal.abilityCds.get('barrier') ?? 0
  if (!freeCast && cd > 0) return false
  immortal.barrierTicks = Math.round(2.0 * HZ)
  immortal.barrierHp = 100
  if (!freeCast) {
    immortal.abilityCds.set('immortal_barrier', 32 * HZ)
    immortal.abilityCds.set('barrier', 32 * HZ)
  }
  return true
}

export function matchesTargetFilters(
  filters: Sc2TargetFilterSpec | undefined,
  casterTeam: number,
  target: Actor,
  world: WorldRef,
  casterId?: number,
  skipVisible = false,
): boolean {
  if (target.hp <= 0 || target.hidden || target.garrisonId !== undefined) return false
  if (!filters) return true
  if (filters.layer === 'ground' && target.flying) return false
  if (filters.layer === 'air' && !target.flying) return false
  if (filters.excluded.includes('Self') && casterId !== undefined && target.id === casterId) return false
  if (filters.excluded.includes('Invulnerable') && target.invulnerable) return false
  if (filters.excluded.includes('Player') && target.team === casterTeam) return false
  if (filters.excluded.includes('Ally') && world.isAlly(casterTeam, target.team)) return false
  if (filters.excluded.includes('Enemy') && world.isEnemy(casterTeam, target.team)) return false
  if (filters.excluded.includes('Neutral') && !world.isAlly(casterTeam, target.team) && !world.isEnemy(casterTeam, target.team)) return false
  if (filters.excluded.includes('Dead') && target.hp <= 0) return false
  if (filters.excluded.includes('Structure') && D[target.kind].building) return false
  if (filters.required.includes('Structure') && !D[target.kind].building) return false
  if (!skipVisible && filters.required.includes('Visible') && !world.canTarget(casterTeam, target)) return false
  const attrs = actorAttributes(target)
  for (const req of filters.required) {
    if (req === 'Visible' || req === 'Ground' || req === 'Air' || req === 'Structure') continue
    if (!attrs.includes(req)) return false
  }
  for (const exc of filters.excluded) {
    if (
      exc === 'Self' || exc === 'Player' || exc === 'Ally' || exc === 'Enemy' || exc === 'Neutral' ||
      exc === 'Missile' || exc === 'Stasis' || exc === 'Dead' || exc === 'Hidden' ||
      exc === 'Invulnerable' || exc === 'Air' || exc === 'Ground' || exc === 'Structure'
    ) {
      continue
    }
    if (attrs.includes(exc)) return false
  }
  return true
}

function compareNum(lhs: number, op: string, rhs: number): boolean {
  switch (op) {
    case 'GT': return lhs > rhs
    case 'GE':
    case 'GTE': return lhs >= rhs
    case 'LT': return lhs < rhs
    case 'LE':
    case 'LTE': return lhs <= rhs
    case 'NE': return lhs !== rhs
    default: return lhs === rhs
  }
}

export class Sc2EffectExecutor {
  private readonly world: WorldRef
  private readonly teamCatalogs: readonly Sc2TeamCatalog[]
  private readonly projectiles: ActiveSc2Projectile[] = []
  private readonly bursts: ActiveSc2PersistentBurst[] = []
  private readonly lastHurtAlert = new Map<number, number>()

  constructor(world: WorldRef, teamCatalogs: readonly Sc2TeamCatalog[]) {
    this.world = world
    this.teamCatalogs = teamCatalogs
  }

  /** Advance all in-flight 20 Hz projectiles and staggered multi-shot bursts. */
  stepActiveEffects(): void {
    // 1. Staggered CEffectCreatePersistent bursts (Reaper dual pistols, Thor twin cannons / 4x AA, Viking, Banshee, Missile Turret)
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i]
      b.remainingGameSec -= DT_GAME
      if (b.remainingGameSec > 1e-6) continue
      this.bursts.splice(i, 1)
      const caster = this.world.findAny(b.casterId)
      const target = this.world.find(b.targetId)
      if (!caster || caster.hp <= 0 || !target || target.hp <= 0) continue
      caster.flash = 4
      if (b.shotStyle) {
        this.world.emit('shot', caster, target, b.causeOverride ?? 'impact', b.shotStyle, b.splashWorld, b.rootWeaponEffect)
      }
      this.executeEffect(b.subEffectId, caster, target, b.causeOverride, b.weaponLevel, b.rootWeaponEffect)
    }

    // 2. In-flight 20 Hz CMoverMissile projectiles (detonate on arrival even if shooter died in flight!)
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i]
      const liveTarget = this.world.find(p.targetId)
      if (liveTarget) {
        p.lastTargetPos = copyPos(liveTarget)
        p.targetFlying = liveTarget.flying
      }
      if (this.world.tick < p.impactTick) continue
      this.projectiles.splice(i, 1)
      if (!liveTarget || liveTarget.hp <= 0) continue
      const liveCaster = this.world.findAny(p.attackerId)
      // If caster died while missile was in flight, synthesize a lightweight proxy reference for team/catalog credit
      const proxyCaster = liveCaster ?? ({
        id: p.attackerId,
        kind: p.attackerKind,
        team: p.attackerTeam,
        x: p.attackerPos.x,
        y: p.attackerPos.y,
        hp: 0,
      } as Actor)
      this.executeEffect(
        p.impactEffect,
        proxyCaster,
        liveTarget,
        p.causeOverride,
        p.weaponLevel,
        p.rootWeaponEffect,
        p.podAdjacency ? {style:'grenade', podAdjacency:true} : undefined,
        p.hitMarkers,
        undefined,
        p.attackerPos,
      )
    }
  }

  checkValidator(validatorId: string, caster: Actor, target: Actor): boolean {
    if (validatorId === 'FriendlyTarget') return caster.team === target.team
    if (validatorId === 'IsStructure') return D[target.kind].building
    const val = SC2_GAMEDATA.validators[validatorId]
    if (!val) return true
    switch (val.kind) {
      case 'CValidatorUnitFilters':
        return matchesTargetFilters(val.filters, caster.team, target, this.world, caster.id)
      case 'CValidatorUnitCompareVital': {
        const cur = val.vital === 'Energy'
          ? target.energy
          : val.vital === 'Shields'
            ? target.shields
            : target.hp
        const max = val.vital === 'Energy'
          ? Math.max(1, target.maxEnergy)
          : val.vital === 'Shields'
            ? Math.max(1, target.maxShields)
            : Math.max(1, target.maxHp)
        const lhs = val.type === 'Fraction' ? cur / max : cur
        return compareNum(lhs, val.compare ?? 'GT', val.value ?? 0)
      }
      case 'CValidatorUnitCompareBehaviorCount': {
        const subject = val.whichUnit === 'Caster' ? caster : target
        const cnt = subject.sc2Data && val.behavior ? subject.sc2Data.behaviorStacks(val.behavior) : 0
        return compareNum(cnt, val.compare ?? 'Eq', val.value ?? 0)
      }
      case 'CValidatorUnitCompareField': {
        const tRadiusGrids = target.sc2Data
          ? (SC2_GAMEDATA.units[target.sc2Data.unitId]?.radius ?? (D[target.kind].r / 32))
          : (D[target.kind].r / 32)
        const lhs = val.field === 'Radius' ? tRadiusGrids : 0
        return compareNum(lhs, val.compare ?? 'LT', val.value ?? 0)
      }
      case 'CValidatorUnitType': {
        const tUnitId = target.sc2Data?.unitId ?? ''
        const match = tUnitId === val.unitValue
        return val.find === false ? !match : match
      }
      case 'CValidatorPlayerRequirement': {
        if (!isCombatTeam(caster.team)) return false
        const ok = this.teamCatalogs[caster.team].evalRequirement(val.requirementValue ?? null, EMPTY_UNITS).allowed
        return val.find === false ? !ok : ok
      }
      case 'CValidatorCombine': {
        const kids = val.children ?? []
        if (val.combineType === 'Or') return kids.some(k => this.checkValidator(k, caster, target))
        return kids.every(k => this.checkValidator(k, caster, target))
      }
      default:
        return true
    }
  }

  executeEffect(
    effectId: string,
    caster: Actor,
    target: Actor,
    causeOverride?: DamageKind,
    weaponLevel = 0,
    rootWeaponEffect?: string,
    shotMeta?: {style: string; splashWorld?: number; podFlight?: number; podAdjacency?: true},
    hitMarkers?: Set<number>,
    samplePoint?: Pos,
    launchOrigin?: Pos,
  ): boolean {
    const eff: Sc2EffectData | undefined = SC2_GAMEDATA.effects[effectId]
    if (!eff) return false
    // Ignore stale research on the old Slow child without changing either
    // the original roster's grenade set or its damage and validator order.
    if (eff.id === 'PunisherGrenadesSlow' && this.world.rosterFor(caster.team) === 'custom') return false
    for (const vid of eff.validators) {
      if (!this.checkValidator(vid, caster, target)) return false
    }

    if (target.kind === 'sc2_marauder' && !hitMarkers?.has(target.id) &&
        directWeaponImpact(rootWeaponEffect, eff) &&
        absorbedByMirror(this.world, target, caster.team, launchOrigin ?? caster)) {
      hitMarkers?.add(target.id)
      return false // Shot fired, but the impact and its payload were consumed.
    }

    switch (eff.kind) {
      case 'CEffectDamage': {
        if (hitMarkers && hitMarkers.has(target.id)) return false
        if (hitMarkers) hitMarkers.add(target.id)
        this.applyDamageEffect(eff, caster, target, causeOverride, weaponLevel, rootWeaponEffect, hitMarkers, shotMeta?.podAdjacency)
        return true
      }
      case 'CEffectApplyBehavior': {
        const recipient = eff.whichUnit === 'Caster' ? caster : target
        if (!recipient.sc2Data || !eff.behavior) return false
        const applied = recipient.sc2Data.applyBehavior(eff.behavior, eff.count ?? 1)
        if (!applied) return false
        if (eff.behavior === 'Stimpack' || eff.behavior === 'StimpackMarauder') {
          recipient.stimTicks = Math.max(
            recipient.stimTicks,
            Math.round((applied.duration / SC2_FASTER) * HZ),
          )
        } else if (eff.behavior === 'MedivacSpeedBoost') {
          recipient.afterburnerTicks = Math.max(
            recipient.afterburnerTicks,
            Math.round((applied.duration / SC2_FASTER) * HZ),
          )
        } else if (eff.behavior === 'Slow') {
          recipient.slowTicks = Math.max(
            recipient.slowTicks,
            Math.round((applied.duration / SC2_FASTER) * HZ),
          )
        }
        return true
      }
      case 'CEffectRemoveBehavior': {
        const recipient = eff.whichUnit === 'Caster' ? caster : target
        if (recipient.sc2Data && eff.behaviorLink) {
          recipient.sc2Data.removeBehavior(eff.behaviorLink, eff.count ?? 0)
          return true
        }
        return false
      }
      case 'CEffectSet': {
        const markers = hitMarkers ?? (
          eff.id !== 'ThermalLances' &&
          (eff.effects ?? []).some(subId => SC2_GAMEDATA.effects[subId]?.noMarkers || SC2_GAMEDATA.effects[subId]?.periodicOffsets?.length)
            ? new Set<number>()
            : undefined
        )
        let any = false
        for (const sub of eff.effects ?? []) {
          if (this.executeEffect(sub, caster, target, causeOverride, weaponLevel, rootWeaponEffect, shotMeta, markers, samplePoint)) {
            any = true
          }
        }
        return any
      }
      case 'CEffectSwitch': {
        for (const c of eff.cases ?? []) {
          if (!c.validator || this.checkValidator(c.validator, caster, target)) {
            return this.executeEffect(c.effect, caster, target, causeOverride, weaponLevel, rootWeaponEffect, shotMeta, hitMarkers, samplePoint)
          }
        }
        if (eff.defaultEffect) {
          return this.executeEffect(eff.defaultEffect, caster, target, causeOverride, weaponLevel, rootWeaponEffect, shotMeta, hitMarkers, samplePoint)
        }
        return false
      }
      case 'CEffectCreatePersistent': {
        const list = eff.periodicEffects ?? []
        const count = eff.periodCount ?? (list.length || 1)
        const periods = eff.periodicPeriods ?? []
        const offsets = eff.periodicOffsets

        // Case A: Spatial offset sweep (Hellion 25-point linear flame jet / SC2 Firebat 4-point flame cone / Lurker spines / Colossus transverse Thermal Lances)
        if (offsets && offsets.length > 0) {
          const markers = hitMarkers ?? new Set<number>()
          const targetAnchored = eff.id.startsWith('ThermalLances') || offsets.every(o => o[1] === 0 && o[0] !== 0)
          const sweepAnchor: Pos = targetAnchored ? target : caster
          let any = false
          if (eff.initialEffect) {
            if (this.executeEffect(eff.initialEffect, caster, target, causeOverride, weaponLevel, rootWeaponEffect, shotMeta, markers)) {
              any = true
            }
          }
          const yaw = detAtan2(target.y - caster.y, target.x - caster.x)
          const fwdX = detCos(yaw)
          const fwdY = detSin(yaw)
          const rightX = -fwdY
          const rightY = fwdX
          for (let i = 0; i < count; i++) {
            const sub = list[i % Math.max(1, list.length)]
            const off = offsets[Math.min(i, offsets.length - 1)]
            if (!sub || !off) continue
            // In SC2 local offset coordinates (ox, oy), -oy is forward along caster -> target
            const lateralWorld = gridToWorld(off[0])
            const forwardWorld = gridToWorld(-off[1])
            const pt: Pos = {
              x: sweepAnchor.x + fwdX * forwardWorld + rightX * lateralWorld,
              y: sweepAnchor.y + fwdY * forwardWorld + rightY * lateralWorld,
            }
            if (this.executeEffect(sub, caster, target, causeOverride, weaponLevel, rootWeaponEffect, shotMeta, markers, pt)) {
              any = true
            }
          }
          if (eff.finalEffect) {
            if (this.executeEffect(eff.finalEffect, caster, target, causeOverride, weaponLevel, rootWeaponEffect, shotMeta, markers)) {
              any = true
            }
          }
          return any
        }

        // Case B: Timed multi-shot burst salvo (Reaper dual pistols, Thor 2x/4x, Viking 2x, Banshee 2x, Missile Turret 2x, Colossus)
        let any = false
        if (eff.initialEffect) {
          if (this.executeEffect(eff.initialEffect, caster, target, causeOverride, weaponLevel, rootWeaponEffect, shotMeta, hitMarkers)) {
            any = true
          }
        }
        let cumulativeDelay = 0
        for (let i = 0; i < count; i++) {
          const sub = list[i % Math.max(1, list.length)]
          if (!sub) continue
          if (i === 0) {
            if (this.executeEffect(sub, caster, target, causeOverride, weaponLevel, rootWeaponEffect, shotMeta, hitMarkers)) {
              any = true
            }
          } else {
            const stepDelay = periods.length > 0 ? periods[(i - 1) % periods.length] : 0
            cumulativeDelay += stepDelay
            if (cumulativeDelay <= 0.03) {
              if (this.executeEffect(sub, caster, target, causeOverride, weaponLevel, rootWeaponEffect, shotMeta, hitMarkers)) {
                any = true
              }
            } else {
              this.bursts.push({
                remainingGameSec: cumulativeDelay,
                subEffectId: sub,
                casterId: caster.id,
                targetId: target.id,
                shotStyle: shotMeta?.style,
                causeOverride,
                splashWorld: shotMeta?.splashWorld,
                weaponLevel,
                rootWeaponEffect,
              })
              any = true
            }
          }
        }
        if (eff.finalEffect) {
          if (this.executeEffect(eff.finalEffect, caster, target, causeOverride, weaponLevel, rootWeaponEffect, shotMeta, hitMarkers)) {
            any = true
          }
        }
        return any
      }
      case 'CEffectEnumArea': {
        const origin: Pos = eff.impactLocation === 'Source' ? caster : (samplePoint ?? target)
        const aimYaw = detAtan2(target.y - caster.y, target.x - caster.x)
        const casterRadius = caster.sc2Data
          ? gridToWorld(SC2_GAMEDATA.units[caster.sc2Data.unitId]?.radius ?? 0.5)
          : D[caster.kind].r
        const markers = hitMarkers ?? (eff.maxCount ? new Set<number>([target.id]) : undefined)
        let maxAreaWorld = 0
        for (const area of eff.areas ?? []) {
          const aw = gridToWorld(area.radius)
          if (aw > maxAreaWorld) maxAreaWorld = aw
        }
        const candidates: Array<{other: Actor; edge: number; rawDist: number}> = []
        for (const other of this.world.actors) {
          if (other.hp <= 0 || other.team === 2 || other.garrisonId !== undefined) continue
          if (eff.excludeTarget && samplePoint === undefined && other.id === target.id) continue
          if (markers && markers.has(other.id)) continue
          const otherRadius = other.sc2Data
            ? gridToWorld(SC2_GAMEDATA.units[other.sc2Data.unitId]?.radius ?? 0.5)
            : D[other.kind].r
          const rawDist = distance(origin, other)
          const edge = eff.impactLocation === 'Source'
            ? Math.max(0, rawDist - casterRadius - otherRadius)
            : Math.max(0, rawDist - otherRadius)
          if (edge > maxAreaWorld) continue
          if (!matchesTargetFilters(eff.searchFilters, caster.team, other, this.world, caster.id)) continue
          candidates.push({other, edge, rawDist})
        }
        if (eff.maxCount) candidates.sort((a, b) => a.edge - b.edge)
        let any = false
        let appliedCount = 0
        const maxHits = eff.maxCount && eff.maxCount > 0 ? eff.maxCount : Infinity
        for (const {other, edge, rawDist} of candidates) {
          if (appliedCount >= maxHits) break
          for (const area of eff.areas ?? []) {
            if (edge > gridToWorld(area.radius)) continue
            if (area.arc < 359.9 && rawDist > 1) {
              const ang = detAtan2(other.y - origin.y, other.x - origin.x)
              if (Math.abs(wrapAngle(ang - aimYaw)) > (area.arc * 0.5) * (Math.PI / 180)) continue
            }
            if (area.effect) {
              if (this.executeEffect(area.effect, caster, other, causeOverride, weaponLevel, rootWeaponEffect, undefined, markers)) {
                any = true
                appliedCount++
              }
            }
            break
          }
        }
        return any
      }
      case 'CEffectLaunchMissile': {
        if (!eff.impactEffect) return false
        const distWorld = distance(caster, target)
        const speedWorldPerTick = Math.max(14, gameSpeedToWorld(eff.missileSpeed || 20) * DT_REAL)
        const ticksToImpact = shotMeta?.podFlight !== undefined
          ? Math.max(1, Math.round(shotMeta.podFlight * HZ))
          : Math.max(1, Math.min(36, Math.round(distWorld / speedWorldPerTick)))
        this.projectiles.push({
          impactTick: this.world.tick + ticksToImpact,
          impactEffect: eff.impactEffect,
          attackerId: caster.id,
          attackerTeam: caster.team,
          attackerKind: caster.kind,
          attackerPos: copyPos(caster),
          targetId: target.id,
          lastTargetPos: copyPos(target),
          targetFlying: target.flying,
          causeOverride,
          weaponLevel,
          rootWeaponEffect,
          hitMarkers,
          podAdjacency: shotMeta?.podAdjacency,
        })
        return true
      }
      default:
        return false
    }
  }

  /** Execute a data-driven CAbilEffectInstant (e.g. Stimpack + StimpackMarauder, MedivacSpeedBoost) across a mixed selection. */
  castInstantAbility(
    casters: readonly Actor[],
    engineAbilityId: string,
    team: number,
    ownedXmlUnits: ReadonlySet<string>,
  ): {handled: boolean; fired: boolean; errorNote?: string} {
    const xmlAbilIds = SC2_GAMEDATA.abilities[engineAbilityId]
      ? [engineAbilityId]
      : sc2XmlAbilityIds(engineAbilityId)
    if (!xmlAbilIds.length) return {handled: false, fired: false}

    const instantPairs: Array<{caster: Actor; abilId: string}> = []
    for (const e of casters) {
      if (!e.ready || !e.sc2Data) continue
      const uAbils = SC2_GAMEDATA.units[e.sc2Data.unitId]?.abilities ?? []
      const matchId = xmlAbilIds.find(
        aid => uAbils.includes(aid) && SC2_GAMEDATA.abilities[aid]?.kind === 'CAbilEffectInstant',
      )
      if (matchId) instantPairs.push({caster: e, abilId: matchId})
    }
    if (!instantPairs.length) return {handled: false, fired: false}

    const freeTech = team === 0 && Boolean(this.world.cheats?.freeTech)
    const freeCast = team === 0 && Boolean(this.world.cheats?.freeCast)
    const godMode = team === 0 && Boolean(this.world.cheats?.godMode)
    const firstAbil = SC2_GAMEDATA.abilities[instantPairs[0].abilId]!
    const reqCheck = this.teamCatalogs[team].evalRequirement(firstAbil.requirement, ownedXmlUnits)
    if (!freeTech && !reqCheck.allowed) {
      return {
        handled: true,
        fired: false,
        errorNote: '需先研发：' + (reqCheck.missingUpgradeNameZh ?? firstAbil.nameZh),
      }
    }

    let fired = false
    for (const {caster, abilId} of instantPairs) {
      const abil = SC2_GAMEDATA.abilities[abilId]!
      const state = caster.sc2Data!
      if (!freeCast && (state.abilCooldownGameSec.get(abilId) ?? 0) > 0) continue
      // SC2 Vital.Life costs are strictly non-lethal (hp must remain > 0)
      if (!godMode && abil.costLife > 0 && caster.hp <= abil.costLife) continue
      if (!freeCast && abil.costEnergy > 0 && caster.energy < abil.costEnergy) continue

      if (!godMode && abil.costLife > 0) caster.hp -= abil.costLife
      if (!freeCast && abil.costEnergy > 0) caster.energy -= abil.costEnergy
      if (!freeCast && abil.cooldown > 0) {
        state.abilCooldownGameSec.set(abilId, abil.cooldown)
        caster.abilityCds.set(abil.engineKey, Math.round((abil.cooldown / SC2_FASTER) * HZ))
      }

      if (!abil.transient) {
        state.cancelWeaponSwing()
        caster.finish(true)
      }

      if (abil.effect) {
        this.executeEffect(abil.effect, caster, caster)
      }
      if (abil.engineKey === 'guardian_shield') {
        caster.guardianShieldTicks = 11 * HZ
      } else if (abil.engineKey === 'prismatic_alignment') {
        caster.prismaticTicks = Math.round((20 / SC2_FASTER) * HZ)
      }
      this.world.emit('ready', caster, undefined, 'impact', abil.engineKey, undefined, undefined, undefined, {scAbility: abil.engineKey})
      fired = true
    }

    return {handled: true, fired}
  }

  /** Single contact, no projectile, mirror roll, slow or splash. Use the
   * normal armor, shield, barrier, threat, and fatal hit pipeline below. */
  strikeAnvil(attacker: Actor, target: Actor, infantryLevel: number): void {
    this.applyDamageEffect(anvilImpact, attacker, target, 'impact', infantryLevel, ANVIL.effect)
  }

  private applyDamageEffect(
    eff: Sc2EffectData,
    attacker: Actor,
    primary: Actor,
    causeOverride: DamageKind | undefined,
    weaponLevel: number,
    rootWeaponEffect?: string,
    hitMarkers?: Set<number>,
    podAdjacency?: true,
  ): void {
    // Self-sacrifice kill effect (e.g. Baneling Suicide: Flags.Kill=1, Flags.NoKillCredit=1, ImpactLocation=SourceUnit)
    if (eff.killFlag) {
      const selfVictim = eff.impactLocation === 'Source' ? attacker : primary
      if (selfVictim.hp > 0) {
        if (eff.noKillCredit) selfVictim.noKillCredit = true
        selfVictim.barrierTicks = 0
        selfVictim.barrierHp = 0
        selfVictim.accumulateDamage(selfVictim.hp + selfVictim.shields + 999, 'explosive', eff.deathType ?? 'disintegrate', true)
      }
      return
    }

    // The fist has no XML effect. Infantry upgrades contribute one point
    // per rank here and a further point against armored targets below.
    const cat = eff !== anvilImpact && isCombatTeam(attacker.team)
      ? this.teamCatalogs[attacker.team] : undefined
    const baseAmount = cat ? cat.effectDamageAmount(eff.id)
      : (eff.amount ?? 0) + (eff === anvilImpact ? weaponLevel : 0)
    const deathType: DeathType = eff.deathType ?? 'normal'
    const cause: DamageKind = causeOverride ??
      (deathType === 'fire' ? 'fire' : (deathType === 'blast' || deathType === 'disintegrate' || (eff.splash && eff.splash.length > 0)) ? 'explosive' : 'impact')
    const armorScale = eff.armorReduction ?? 1

    const hitSingle = (victim: Actor, fraction: number) => {
      const attrs = actorAttributes(victim)
      let raw = baseAmount
      for (const a of attrs) {
        const bonus = cat ? cat.effectAttributeBonus(eff.id, a) : (eff.attributeBonus?.[a] ?? 0)
        if (bonus) raw += bonus + weaponLevel
      }
      if (attacker.prismaticTicks > 0 && eff.id.startsWith('VoidRaySwarm') && attrs.includes('Armored')) {
        raw += 6
      }
      if (attacker.spellAnim === 'Charge' && attacker.spellTicks > 0 && eff.id === 'PsiBlades' && victim === primary) {
        raw += 4 // +4 on each of twin PsiBlades = +8 Charge impact damage
        attacker.spellTicks = 0
        attacker.spellAnim = undefined
      }
      const victimArmor = victim.shields > 0 && victim.sc2Data && isCombatTeam(victim.team)
        ? this.teamCatalogs[victim.team].unitShieldArmor(victim.sc2Data.unitId)
        : effectiveTargetArmor(victim, this.world, this.teamCatalogs, 'damage')
      let finalDmg = Math.max(0.5, raw * fraction - victimArmor * armorScale)

      // Sentry Guardian Shield (-2 ranged damage within 4.5 grids)
      const isRanged = eff !== anvilImpact && distance(attacker, victim) > D[attacker.kind].r + D[victim.kind].r + 36
      if (isRanged) {
        const guarded = this.world.actors.some(
          s => this.world.isAlly(s.team, victim.team) && s.hp > 0 && s.guardianShieldTicks > 0 && distance(s, victim) <= gridToWorld(4.5),
        )
        if (guarded) finalDmg = Math.max(0.5, finalDmg - 2)
      }

      // Protoss Immortal passive Barrier (triggers on first hit when off cooldown and autocast enabled, absorbs up to 100 damage for 2s)
      if (victim.kind === 'sc2_immortal' && sc2AutocastEnabled(victim, 'immortal_barrier')) {
        tryStartImmortalBarrier(this.world, victim)
      }

      const prevDmg = victim.damage
      const totalVitals = victim.hp + victim.shields
      victim.accumulateDamage(finalDmg, cause, deathType)
      if (this.world.isAlly(attacker.team, victim.team) && prevDmg < totalVitals && victim.damage >= totalVitals) {
        victim.noKillCredit = true
      }
      if (isCombatTeam(victim.team) && this.world.isEnemy(attacker.team, victim.team) && !victim.godMode) {
        const last = this.lastHurtAlert.get(victim.team) ?? -999
        if (this.world.tick - last > 7 * HZ) {
          this.world.emit('hurt', victim)
          this.lastHurtAlert.set(victim.team, this.world.tick)
        }
      }
    }

    if (!eff.excludeOuter) {
      const before = primary.damage
      hitSingle(primary, 1)
      // A blocked round or a late hit on an already defeated target cannot
      // claim the impact or the lethal cue.
      const vitals = primary.hp + primary.shields
      const landed = podAdjacency && primary.damage > before && before < vitals
      // The same round leaves the same surface effect on a forced friendly
      // hit. Neutral targets, acquisition and kill attribution are unchanged.
      const erosionHit = landed && primary.team !== 2
      if (erosionHit) {
        if (primary.damage >= vitals) primary.fatalPodAdjacencyTick = this.world.tick
        else addMirrorHit(primary,this.world.tick)
      }
      // A fully blocked round preserves the original event and audio.
      const style = podAdjacency && !landed ? 'adjacency-blocked' : undefined
      this.world.emit('hit', primary, undefined, cause, style, undefined, rootWeaponEffect ?? eff.id,
        erosionHit ? {podAdjacency:true} : undefined)
    }

    if (eff.callForHelp && attacker.team !== primary.team && primary.team !== 2 && attacker.hp > 0) {
      const helpRadius = gridToWorld(3.0)
      for (const ally of this.world.actors) {
        if (ally === primary || ally.team !== primary.team || ally.hp <= 0 || !ally.ready || ally.garrisonId !== undefined) continue
        if (ally.order?.action === 'move' || ally.order?.action === 'hold') continue
        if (distance(primary, ally) <= helpRadius) {
          ally.helpTargetId = attacker.id
          ally.helpTicks = 3 * HZ
        }
      }
    }

    if (eff.splash && eff.splash.length > 0) {
      const splashCenter: Actor = eff.impactLocation === 'Source' ? attacker : primary
      const centerRadius = splashCenter.sc2Data
        ? gridToWorld(SC2_GAMEDATA.units[splashCenter.sc2Data.unitId]?.radius ?? 0.5)
        : D[splashCenter.kind].r
      const offsetRadius = eff.splashOffsetByUnitRadius ? centerRadius : 0
      const outerWorld = gridToWorld(eff.splash[eff.splash.length - 1].radius) + offsetRadius
      const cleaveAimYaw = detAtan2(primary.y - attacker.y, primary.x - attacker.x)
      // Friendly splash applies ONLY to Crucio Shock Cannon (Sieged Tank) in SC2!
      const friendlySplash = eff.id.startsWith('CrucioShockCannon')
      for (const other of this.world.actors) {
        if ((!eff.excludeOuter && other === primary) || other.hp <= 0 || other.team === 2 || other.garrisonId !== undefined) continue
        if (!friendlySplash && other.team === attacker.team && other !== primary) continue
        if (!eff.searchFilters && other.flying !== primary.flying) continue
        if (hitMarkers && other !== primary && hitMarkers.has(other.id)) continue
        const otherRadius = other.sc2Data
          ? gridToWorld(SC2_GAMEDATA.units[other.sc2Data.unitId]?.radius ?? 0.5)
          : D[other.kind].r
        const rawDist = distance(splashCenter, other)
        const edge = Math.max(0, rawDist - otherRadius - offsetRadius)
        if (edge > outerWorld - offsetRadius) continue
        if (eff.searchFilters) {
          const filtersToCheck = other === primary && eff.excludeOuter
            ? {...eff.searchFilters, excluded: eff.searchFilters.excluded.filter(x => x !== 'Player' && x !== 'Ally')}
            : eff.searchFilters
          if (!matchesTargetFilters(filtersToCheck, attacker.team, other, this.world, attacker.id)) continue
        }
        let frac = 0
        for (const area of eff.splash) {
          if (edge <= gridToWorld(area.radius)) {
            if (area.arc !== undefined && area.arc < 359.9 && rawDist > 1) {
              const ang = detAtan2(other.y - attacker.y, other.x - attacker.x)
              if (Math.abs(wrapAngle(ang - cleaveAimYaw)) > (area.arc * 0.5) * (Math.PI / 180)) continue
            }
            frac = area.fraction
            break
          }
        }
        if (frac > 0) {
          if (hitMarkers) hitMarkers.add(other.id)
          hitSingle(other, frac)
          if (eff.excludeOuter && other === primary) {
            this.world.emit('hit', primary, undefined, cause, undefined, undefined, rootWeaponEffect ?? eff.id)
          }
        }
      }
    }
  }
}
