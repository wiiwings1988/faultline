// PLACEHOLDER_SC2: Authentic SC2 CWeaponLegacy & CTurret state machine
// (TurnToArc -> DamagePoint -> Effect / LaunchMissile / Persistent -> Cancellable Backswing).
import { detAtan2, detCos, detSin } from '../../units/det-math.ts'
import type { Actor } from '../actor.ts'
import { distance } from '../path.ts'
import { D, HZ, REAPER_AIR_RANGE, isCombatTeam, military, type DamageKind, type Pos } from '../shared.ts'
import { SC2_ACTIVE_HIDDEN_WEAPONS, SC2_SCALE } from '../../units/sc2-terran.ts'
import {CARRIER_HANGAR,sc2AutocastEnabled} from '../../units/sc2-autocast.ts'
import {
  SC2_GAMEDATA, type Sc2UnitData, type Sc2WeaponData,
} from '../../units/sc2-gamedata.generated.ts'
import { matchesTargetFilters, type Sc2EffectExecutor } from './effects.ts'
import type { Sc2Physics } from './physics.ts'
import {
  DT_GAME, deterministicUnitFloat, gridToWorld, wrapAngle,
  type Sc2WeaponSlotState, type Sc2WorldHost,
} from './state.ts'
import type { Sc2TeamCatalog } from './team-catalog.ts'
import { anvilWeapon } from './anvil.ts'
import { meleeWallReach,scSingleMelee,touchingWall } from '../crosscraft/melee-contact.ts'

type WorldRef = Sc2WorldHost<Actor>

// Flight changes the existing weapon's reach and filters against air only.
// Use one slot for the period, attack sequence and infantry damage upgrades.
// The twin cannon effect is strictly the presentation cue, not a second hit.
export const REAPER_WING_EFFECT = 'TwinGatlingCannons'
const pistol = SC2_GAMEDATA.weapons.P38ScytheGuassPistol
const wingCannon: Sc2WeaponData = {
  ...pistol,
  range: REAPER_AIR_RANGE / SC2_SCALE,
  targetFilters: {...pistol.targetFilters, layer: 'air', required: ['Air', 'Visible']},
}

function weaponForSlot(attacker: Actor, slot: Sc2WeaponSlotState, air: boolean): Sc2WeaponData {
  if (slot.weaponId === anvilWeapon.id) return anvilWeapon
  const weapon = SC2_GAMEDATA.weapons[slot.weaponId]
  return air && attacker.flying && attacker.kind === 'sc2_reaper' &&
    attacker.garrisonId === undefined && weapon === pistol ? wingCannon : weapon
}

function effectiveRange(weapon: Sc2WeaponData, cat: Sc2TeamCatalog | undefined): number {
  return weapon === wingCannon || weapon === anvilWeapon || !cat ? weapon.range : cat.weaponRange(weapon.id)
}

function targetRadiusWorld(target: Actor): number {
  if (target.sc2Data) {
    const u = SC2_GAMEDATA.units[target.sc2Data.unitId]
    if (u) {
      const xmlR = gridToWorld(u.radius)
      return D[target.kind].building ? Math.max(xmlR, D[target.kind].r) : xmlR
    }
  }
  return D[target.kind].r
}

function shotStyleForWeapon(weaponId: string, hasBlueFlame: boolean): {style: string; cause: DamageKind} {
  switch (weaponId) {
    case 'InfernalFlameThrower':
    case 'HellionTank':
      return {style: hasBlueFlame ? 'blue_flame' : 'flame', cause: 'fire'}
    case 'Firebat':
      return {style: 'flame', cause: 'fire'}
    case 'CrucioShockCannon':
    case 'TwinIbiksCannon':
    case 'LiberatorAGWeapon':
      return {style: 'siege', cause: 'explosive'}
    case '90mmCannons':
    case 'ThorsHammer':
      return {style: 'cannon', cause: 'explosive'}
    case 'PunisherGrenades':
      return {style: 'grenade', cause: 'explosive'}
    case 'LanzerTorpedoes':
    case 'BacklashRockets':
    case 'TyphoonMissilePod':
    case 'JavelinMissileLaunchers':
    case 'LiberatorMissileLaunchers':
    case 'LongboltMissile':
      return {style: 'missile', cause: 'explosive'}
    case 'ATSLaserBattery':
      return {style: 'laser', cause: 'fire'}
    case 'ATALaserBattery':
    case 'C10CanisterRifle':
      return {style: 'laser', cause: 'impact'}
    // Zerg
    case 'VolatileBurst':
    case 'VolatileBurstBuilding':
      return {style: 'acid_burst', cause: 'explosive'}
    case 'NeedleSpines':
    case 'AcidSpines':
    case 'TalonsMissile':
    case 'AcidSaliva':
    case 'RavagerWeapon':
    case 'AcidSpew':
    case 'LocustMP':
    case 'ParasiteSpore':
    case 'BroodlingStrike':
      return {style: 'acid', cause: 'impact'}
    case 'LurkerMP':
    case 'ImpalerTentacle':
      return {style: 'spine', cause: 'impact'}
    case 'GlaiveWurm':
      return {style: 'glaive', cause: 'impact'}
    case 'Claws':
    case 'Talons':
    case 'Spines':
    case 'RoachMelee':
    case 'HydraliskMelee':
    case 'LocustMPMelee':
    case 'NeedleClaws':
    case 'KaiserBlades':
    case 'PsiBlades':
    case 'WarpBlades':
      return {style: 'melee', cause: 'impact'}
    // Protoss
    case 'ThermalLances':
      return {style: 'thermal_lance', cause: 'fire'}
    case 'DisruptionBeam':
    case 'VoidRaySwarm':
    case 'Oracle':
    case 'ParticleBeam':
    case 'InterceptorBeam':
    case 'MothershipBeam':
      return {style: 'void_beam', cause: 'impact'}
    case 'PsionicShockwave':
      return {style: 'psionic_shock', cause: 'explosive'}
    case 'ParticleDisruptors':
    case 'PhaseDisruptors':
    case 'PhotonCannon':
    case 'IonCannons':
    case 'Adept':
    case 'Tempest':
    case 'TempestGround':
      return {style: 'plasma', cause: 'impact'}
    default: {
      const eff = SC2_GAMEDATA.effects[SC2_GAMEDATA.weapons[weaponId]?.effect ?? '']
      if (eff?.splash && eff.splash.length > 0) return {style: 'siege', cause: 'explosive'}
      return {style: 'gauss', cause: 'impact'}
    }
  }
}

function estimateSplashWorld(weapon: Sc2WeaponData): number | undefined {
  const eff = SC2_GAMEDATA.effects[weapon.effect]
  if (!eff) return undefined
  if (eff.splash?.length) return gridToWorld(eff.splash[eff.splash.length - 1].radius)
  if (eff.kind === 'CEffectSwitch') {
    for (const c of eff.cases ?? []) {
      const sub = SC2_GAMEDATA.effects[c.effect]
      if (sub?.splash?.length) return gridToWorld(sub.splash[sub.splash.length - 1].radius)
    }
  }
  return undefined
}

export class Sc2WeaponRuntime {
  private readonly world: WorldRef
  private readonly teamCatalogs: readonly Sc2TeamCatalog[]
  private readonly physics: Sc2Physics
  private readonly effects: Sc2EffectExecutor

  constructor(
    world: WorldRef,
    teamCatalogs: readonly Sc2TeamCatalog[],
    physics: Sc2Physics,
    effects: Sc2EffectExecutor,
  ) {
    this.world = world
    this.teamCatalogs = teamCatalogs
    this.physics = physics
    this.effects = effects
  }

  /** Step a garrisoned data-driven infantry unit firing from inside a Bunker (+1.0 SC2 grid range). */
  stepGarrisoned(soldier: Actor, bunker: Actor, bonusRangeGrids = 1.0): void {
    const state = soldier.sc2Data
    if (!state) return
    const unit = SC2_GAMEDATA.units[state.unitId]
    if (!unit) return
    state.stepBehaviorsAndCooldowns()
    soldier.x = bunker.x
    soldier.y = bunker.y
    // A passenger can take cover, but cannot punch through a firing slit.
    if (state.anvil) {
      state.cancelWeaponSwing()
      return
    }

    const explicit = bunker.order?.action === 'attack'
    let target = explicit ? this.world.find(bunker.order?.target) : undefined
    if (explicit && (!target || target.id === bunker.id || !this.world.canTarget(soldier.team, target))) {
      bunker.finish()
      target = undefined
    }
    if (target) {
      const checkPicked = this.pickWeaponSlot(soldier, target)
      if (!checkPicked) {
        target = undefined
      } else {
        const catCheck = isCombatTeam(soldier.team) ? this.teamCatalogs[soldier.team] : undefined
        const maxRange = gridToWorld(effectiveRange(checkPicked.weapon, catCheck) + bonusRangeGrids)
        const edge = distance(bunker, target) - D[bunker.kind].r - targetRadiusWorld(target)
        if (edge > maxRange) target = undefined
      }
    }
    target ??= this.acquireTarget(
      soldier,
      unit,
      bunker,
      D[bunker.kind].r,
      bonusRangeGrids,
      true,
      false,
    )
    if (!target) return
    const picked = this.pickWeaponSlot(soldier, target)
    if (!picked) return
    const {slot, weapon} = picked
    if (state.pods) {
      this.trackPods(soldier, bunker, weapon, slot, target)
      return
    }
    if (slot.cooldownGameSec > 0) return

    const atkDt = DT_GAME * state.attackSpeedMultiplier
    const cat = isCombatTeam(soldier.team) ? this.teamCatalogs[soldier.team] : undefined
    const basePeriod = cat ? cat.weaponPeriod(weapon.id) : weapon.period
    const u = deterministicUnitFloat(this.world.tick, soldier.id, ++slot.shotSeq)
    const randDelay = weapon.randomDelayMin + u * (weapon.randomDelayMax - weapon.randomDelayMin)
    slot.cooldownGameSec = Math.max(atkDt, basePeriod + randDelay)
    bunker.flash = 4
    this.fireWeapon(soldier, bunker, weapon, slot, target)
  }

  /** Opportunistic fire-while-moving pass for units with AllowedMovement === 'Moving' (e.g. Battlecruiser). */
  engageWhileMoving(e: Actor): void {
    const state = e.sc2Data
    if (!state) return
    const unit = SC2_GAMEDATA.units[state.unitId]
    if (!unit || !state.weapons.length) return
    const myRadius = gridToWorld(unit.radius)
    const cat = isCombatTeam(e.team) ? this.teamCatalogs[e.team] : undefined

    const target = this.acquireTarget(e, unit, e, myRadius, 0, true, false)
    if (!target) {
      e.focus = undefined
      return
    }
    const picked = this.pickWeaponSlot(e, target)
    if (!picked || picked.weapon.allowedMovement !== 'Moving') return
    const {slot, weapon} = picked
    e.focus = target.id
    slot.aimAir = target.flying
    slot.combatReadyGameSec = 1.4
    const desiredYaw = detAtan2(target.y - e.y, target.x - e.x)
    this.physics.turnWeaponAimToward(e, desiredYaw, false, slot.turretId)
    if (slot.cooldownGameSec > 0) return

    const atkDt = DT_GAME * state.attackSpeedMultiplier
    const carry = Math.max(-atkDt, Math.min(0, slot.cooldownGameSec))
    const u = deterministicUnitFloat(this.world.tick, e.id, ++slot.shotSeq)
    const randDelay = weapon.randomDelayMin + u * (weapon.randomDelayMax - weapon.randomDelayMin)
    const basePeriod = cat ? cat.weaponPeriod(weapon.id) : weapon.period
    slot.cooldownGameSec = Math.max(atkDt, basePeriod + randDelay + carry)
    this.fireWeapon(e, e, weapon, slot, target)
  }

  /** Step full data-driven combat state machine for a mobile or static unit on the field. */
  engage(e: Actor): void {
    const state = e.sc2Data
    if (!state) return
    if ((this.world.rules && this.world.heroes?.disarmed(e)) || (e.burrowed && e.kind !== 'sc2_lurker_burrowed')) {
      state.cancelWeaponSwing()
      e.focus = undefined
      return
    }
    const unit = SC2_GAMEDATA.units[state.unitId]
    if (!unit) return

    const myRadius = gridToWorld(unit.radius)
    const atkDt = DT_GAME * state.attackSpeedMultiplier
    const cat = isCombatTeam(e.team) ? this.teamCatalogs[e.team] : undefined
    const order = e.order
    const explicit = order?.action === 'attack'
    const patrolling = order?.action === 'patrol'
    const pinned = order?.action === 'hold' || (!e.flying && unit.speed <= 0)

    if (explicit && order.target !== undefined) {
      for (const slot of state.weapons) {
        if (slot.phase !== 'idle' && slot.targetId !== undefined && slot.targetId !== order.target) {
          if (slot.phase === 'preswing') slot.cooldownGameSec = 0
          slot.phase = 'idle'
          slot.phaseGameSec = 0
        }
      }
    }

    // 1. Advance active preswing / backswing phases
    for (const slot of state.weapons) {
      const weapon = weaponForSlot(e, slot, slot.aimAir)
      if (!weapon) continue

      if (slot.phase === 'preswing') {
        const tgt = this.world.find(slot.targetId)
        const baseRange = effectiveRange(weapon, cat)
        const maxSlopWorld = gridToWorld(baseRange + weapon.rangeSlop)
        const reach = tgt && meleeWallReach(e,tgt,scSingleMelee(weapon))
        const edge = tgt ? distance(e,tgt)-myRadius-targetRadiusWorld(tgt) : Infinity
        const outOfRange = reach!==undefined && edge>gridToWorld(baseRange)
          ? !touchingWall(e,tgt!,reach) : edge>maxSlopWorld
        if (
          !tgt ||
          !matchesTargetFilters(weapon.targetFilters, e.team, tgt, this.world, e.id) ||
          outOfRange
        ) {
          slot.phase = 'idle'
          slot.phaseGameSec = 0
          slot.cooldownGameSec = 0
          slot.aimAir = false
        } else {
          e.focus = tgt.id
          slot.aimAir = tgt.flying
          slot.combatReadyGameSec = 1.4
          this.physics.turnWeaponAimToward(e, detAtan2(tgt.y - e.y, tgt.x - e.x), !e.moving, slot.turretId)
          slot.phaseGameSec -= atkDt
          if (slot.phaseGameSec <= 1e-6) {
            const over = slot.phaseGameSec
            this.fireWeapon(e, e, weapon, slot, tgt)
            const nextBack = weapon.backswing + over
            if (nextBack > 1e-5) {
              slot.phase = 'backswing'
              slot.phaseGameSec = nextBack
            } else {
              slot.phase = 'idle'
              slot.phaseGameSec = 0
            }
          } else {
            return
          }
        }
      } else if (slot.phase === 'backswing') {
        slot.phaseGameSec -= atkDt
        if (slot.phaseGameSec <= 1e-6) {
          slot.phase = 'idle'
          slot.phaseGameSec = 0
        }
      }
    }

    // 2. Acquire or validate target
    let target: Actor | undefined = explicit ? this.world.find(order.target) : undefined
    if (explicit && (!target || target.id === e.id || !this.world.canTarget(e.team, target))) {
      state.cancelWeaponSwing()
      e.finish()
      return
    }
    target ??= this.acquireTarget(
      e,
      unit,
      e,
      myRadius,
      0,
      pinned,
      order?.action === 'advance' || patrolling,
    )

    if (!target) {
      e.focus = undefined
      // Idle rotating radar turrets (Missile Turret / Auto-Turret Spin)
      if (pinned && state.weapons[0]?.turretId) {
        const tur = SC2_GAMEDATA.turrets[state.weapons[0].turretId]
        if (tur && tur.idle === 'Spin' && tur.yawIdleRate !== 0) {
          e.angle = wrapAngle(e.angle + (tur.yawIdleRate * (Math.PI / 180) * DT_GAME))
        }
      }
      if (order?.action === 'advance' && order.x !== undefined && order.y !== undefined) {
        state.cancelWeaponSwing()
        if (this.physics.stepMoveTo(e, {x: order.x, y: order.y})) e.finish()
      } else if (patrolling && order.x !== undefined && order.y !== undefined) {
        state.cancelWeaponSwing()
        if (this.physics.stepMoveTo(e, {x: order.x, y: order.y}, 14)) {
          e.reachPatrolPoint()
        }
      } else if (unit.deceleration <= 0) {
        state.currentSpeed = 0
      }
      return
    }

    // 3. Pick matching weapon & verify range (edge-to-edge)
    const tgtRadius = targetRadiusWorld(target)
    const edge = distance(e, target) - myRadius - tgtRadius
    const picked = this.pickWeaponSlot(e, target, edge)
    if (!picked) {
      if (explicit) e.finish()
      return
    }
    const {slot, weapon} = picked
    e.focus = target.id
    // Start deploying the pair on an actual air lock, even on approach.
    // Swapping back to a ground target must retract them during cooldown.
    if (e.kind === 'sc2_reaper') slot.aimAir = target.flying

    const rangeGrids = effectiveRange(weapon, cat)
    const rangeWorld = gridToWorld(rangeGrids)
    const minRangeWorld = gridToWorld(weapon.minRange)

    const wallReach = meleeWallReach(e,target,scSingleMelee(weapon))
    const beyondRange = edge>rangeWorld && !touchingWall(e,target,wallReach)
    if (beyondRange || (minRangeWorld > 0 && edge < minRangeWorld)) {
      if (!pinned && beyondRange) {
        if (slot.phase === 'backswing') {
          slot.phase = 'idle'
          slot.phaseGameSec = 0
        }
        const chaseMargin = rangeWorld <= 12
          ? Math.max(0.8, rangeWorld * 0.5)
          : Math.max(4, rangeWorld - 3)
        const approach = myRadius + tgtRadius + chaseMargin
        this.physics.stepMoveTo(e,target,Math.max(approach,wallReach??0))
      }
      return
    }

    // 4. Within weapon range: plant feet (or glide if AllowedMovement='Slowing', or fly on if 'Moving'), turn into arc, & fire
    const fireWhileMoving = weapon.allowedMovement === 'Moving'
    const fireWhileSlowing = weapon.allowedMovement === 'Slowing'
    if (!fireWhileMoving) {
      e.route.reset()
      if (!fireWhileSlowing || unit.deceleration <= 0) {
        state.currentSpeed = 0
      }
      state.stepDirX = 0
      state.stepDirY = 0
      state.settleTicks = 0
    } else if ((order?.action === 'advance' || patrolling) && order.x !== undefined && order.y !== undefined) {
      this.physics.stepMoveTo(e, {x: order.x, y: order.y}, 14)
    }

    slot.combatReadyGameSec = 1.4
    slot.aimAir = target.flying
    const desiredYaw = detAtan2(target.y - e.y, target.x - e.x)
    const shouldTurn = slot.cooldownGameSec <= 0 || weapon.faceTargetWhileInCooldown || !!slot.turretId
    const remAngle = shouldTurn
      ? this.physics.turnWeaponAimToward(e, desiredYaw, !e.moving, slot.turretId)
      : Math.abs(wrapAngle(desiredYaw - e.angle))

    const halfArcRad = ((weapon.arc * 0.5) + weapon.arcSlop) * (Math.PI / 180)
    if (remAngle > halfArcRad) return
    if (state.pods) {
      this.trackPods(e, e, weapon, slot, target)
      return
    }
    // An exact 25-tick punch must not wait another tick for roundoff.
    if (slot.cooldownGameSec > (weapon === anvilWeapon ? 1e-6 : 0)) return

    // Start new weapon cycle (AttackStart -> DamagePoint -> Backswing)
    const carry = Math.max(-atkDt, Math.min(0, slot.cooldownGameSec))
    const u = deterministicUnitFloat(this.world.tick, e.id, ++slot.shotSeq)
    const randDelay = weapon.randomDelayMin + u * (weapon.randomDelayMax - weapon.randomDelayMin)
    const basePeriod = cat && weapon !== anvilWeapon ? cat.weaponPeriod(weapon.id) : weapon.period
    const nextCd = Math.max(atkDt, basePeriod + randDelay + carry)

    slot.cooldownGameSec = nextCd
    if (weapon.linkedCooldown) {
      for (const otherSlot of state.weapons) {
        if (otherSlot !== slot && otherSlot.cooldownGameSec < nextCd) {
          otherSlot.cooldownGameSec = nextCd
        }
      }
    }
    slot.targetId = target.id
    slot.aimAir = target.flying

    // Carry fractional ticks on the period only. Every punch starts from
    // the same windup pose, including after a stimulated recovery.
    const effectivePreswing = weapon === anvilWeapon ? weapon.damagePoint : weapon.damagePoint + carry
    if (weapon.damagePoint <= 1e-5 || (carry < 0 && effectivePreswing <= 1e-6)) {
      this.fireWeapon(e, e, weapon, slot, target)
      const nextBack = weapon.backswing + Math.min(0, effectivePreswing)
      if (nextBack > 1e-5) {
        slot.phase = 'backswing'
        slot.phaseGameSec = nextBack
      } else {
        slot.phase = 'idle'
        slot.phaseGameSec = 0
      }
    } else {
      slot.phase = 'preswing'
      slot.phaseGameSec = Math.max(0.001, effectivePreswing)
    }
  }

  /** Keep tracking on every valid tick, including between launches and
   * during cooldown. There is no pending effect outside of this unit until
   * a round has really left its rack. A bunker supplies its own exit point. */
  private trackPods(
    attacker: Actor,
    host: Actor,
    weapon: Sc2WeaponData,
    slot: Sc2WeaponSlotState,
    target: Actor,
  ): void {
    const state = attacker.sc2Data!
    const pods = state.pods!
    const side = pods.track(this.world.tick, target.id, slot.cooldownGameSec <= 1e-6)
    if (!side) return
    const cat = isCombatTeam(attacker.team) ? this.teamCatalogs[attacker.team] : undefined
    // Only 04A carries these racks. Their rounds are intrinsic to the
    // launcher, even in a bunker and before defensive armour research.
    const launch = {...pods.launch(side, target.id, distance(host, target), HZ), podAdjacency:true} as const
    // Each XML child is one real missile. The parent set would fire both
    // at once, so only pass its name for sounds, impact and mirror checks.
    const effectId = side === 'left' ? 'PunisherGrenadesLMLeft' : 'PunisherGrenadesLMRight'
    const launched = this.effects.executeEffect(effectId, attacker, target, 'explosive',
      cat?.weaponLevel(weapon.id) ?? weapon.level, weapon.effect, {style:'grenade', ...launch})
    if (!launched) {
      pods.interrupt()
      return
    }
    if (side === 'left') {
      const atkDt = DT_GAME * state.attackSpeedMultiplier
      const carry = Math.max(-atkDt, Math.min(0, slot.cooldownGameSec))
      slot.cooldownGameSec = (cat?.weaponPeriod(weapon.id) ?? weapon.period) + carry
      slot.shotSeq++
    }
    slot.targetId = target.id
    host.flash = 4
    this.world.emit('shot', host, target, 'explosive', 'grenade', undefined, weapon.effect, launch)
  }

  private fireWeapon(
    attacker: Actor,
    origin: Actor,
    weapon: Sc2WeaponData,
    slot: Sc2WeaponSlotState,
    target: Actor,
  ): void {
    const cat = isCombatTeam(attacker.team) ? this.teamCatalogs[attacker.team] : undefined
    attacker.flash = 4
    slot.targetId = target.id
    slot.aimAir = target.flying
    if (weapon === anvilWeapon) {
      this.world.emit('shot', attacker, target, 'impact', 'melee', undefined, weapon.effect)
      this.effects.strikeAnvil(attacker, target, cat?.weaponLevel('PunisherGrenades') ?? 0)
      return
    }

    // Protoss Carrier magazine weapon: launches & directs up to 8 autonomous Interceptors without firing hull tracers!
    if (weapon.id === 'InterceptorLaunch') {
      for (let i = attacker.interceptorIds.length - 1; i >= 0; i--) {
        if (!this.world.find(attacker.interceptorIds[i])) attacker.interceptorIds.splice(i, 1)
      }
      const stock = attacker.interceptorStock ?? CARRIER_HANGAR.initial
      if (stock > 0 && attacker.interceptorIds.length < CARRIER_HANGAR.capacity) {
        const ang = (attacker.interceptorIds.length * Math.PI) / 4
        const ic = this.world.add('sc2_interceptor', attacker.team, {
          x: attacker.x + detCos(ang) * 26,
          y: attacker.y + detSin(ang) * 26,
        })
        ic.parentId = attacker.id
        attacker.interceptorIds.push(ic.id)
        attacker.interceptorStock = stock - 1
      }
      for (const iid of attacker.interceptorIds) {
        const ic = this.world.find(iid)
        if (ic && ic.order?.target !== target.id) {
          ic.finish(true)
          ic.enqueue({action: 'attack', target: target.id})
        }
      }
      return
    }

    const wLevel = cat ? cat.weaponLevel(weapon.id) : weapon.level
    const hasBlueFlame = !!cat && cat.hasXmlUpgrade('HighCapacityBarrels')
    const {style, cause} = shotStyleForWeapon(weapon.id, hasBlueFlame)
    const splashWorld = estimateSplashWorld(weapon)
    const visualEffect = weapon === wingCannon ? REAPER_WING_EFFECT : weapon.effect
    this.world.emit('shot', origin, target, cause, style, splashWorld, visualEffect)

    // Brood Lord magazine weapon: spawns 2 timed-life Broodlings alongside BroodlingStrike impact!
    if (weapon.id === 'BroodlingStrike') {
      for (const offset of [-18, 18]) {
        const ang = detAtan2(target.y - attacker.y, target.x - attacker.x) + Math.PI * 0.5
        const bx = target.x + detCos(ang) * offset
        const by = target.y + detSin(ang) * offset
        const b = this.world.add('sc2_broodling', attacker.team, {x: bx, y: by})
        b.timedLifeTicks = b.timedLifeMax = Math.round(5.7 * HZ)
        b.enqueue({action: 'attack', target: target.id})
      }
    }

    this.effects.executeEffect(
      weapon.effect,
      attacker,
      target,
      cause,
      wLevel,
      visualEffect,
      {style, splashWorld},
    )
  }

  private pickWeaponSlot(
    attacker: Actor,
    target: Actor,
    edgeWorld?: number,
    bonusRangeGrids = 0,
    skipVisible = false,
  ): {slot: Sc2WeaponSlotState; weapon: Sc2WeaponData} | undefined {
    const state = attacker.sc2Data
    if (!state || (this.world.rules && this.world.heroes?.ethereal?.(target))) return undefined
    const cat = isCombatTeam(attacker.team) ? this.teamCatalogs[attacker.team] : undefined
    let bestInBand: {slot: Sc2WeaponSlotState; weapon: Sc2WeaponData; range: number} | undefined
    let bestFallback: {slot: Sc2WeaponSlotState; weapon: Sc2WeaponData; range: number} | undefined

    for (const slot of state.weapons) {
      const weapon = weaponForSlot(attacker, slot, target.flying)
      if (!weapon) continue
      if (weapon.hidden && !SC2_ACTIVE_HIDDEN_WEAPONS.has(weapon.id) && weapon.id !== 'VolatileBurstBuilding') continue
      if (weapon.id === 'VolatileBurstBuilding' && !D[target.kind].building) continue
      if (weapon.id === 'VolatileBurst' && D[target.kind].building && state.weapons.some(s => s.weaponId === 'VolatileBurstBuilding')) continue
      if (!matchesTargetFilters(weapon.targetFilters, attacker.team, target, this.world, attacker.id, skipVisible)) continue

      const maxR = gridToWorld(effectiveRange(weapon, cat) + bonusRangeGrids)
      const minR = weapon.minRange > 0 ? gridToWorld(weapon.minRange) : -Infinity
      if (edgeWorld !== undefined && edgeWorld >= minR && edgeWorld <= maxR) {
        if (!bestInBand || (!weapon.hidden && bestInBand.weapon.hidden) || maxR > bestInBand.range) {
          bestInBand = {slot, weapon, range: maxR}
        }
      }
      if (edgeWorld === undefined || edgeWorld >= minR) {
        if (!bestFallback || maxR > bestFallback.range) {
          bestFallback = {slot, weapon, range: maxR}
        }
      }
    }
    if (bestInBand) return {slot: bestInBand.slot, weapon: bestInBand.weapon}
    if (bestFallback) return {slot: bestFallback.slot, weapon: bestFallback.weapon}
    return undefined
  }

  private acquireTarget(
    attacker: Actor,
    unit: Sc2UnitData,
    origin: Pos,
    originRadiusWorld: number,
    bonusRangeGrids: number,
    pinned: boolean,
    advancing: boolean,
  ): Actor | undefined {
    if (!unit.weapons.length) return undefined

    // Workers (SCV / Drone / Probe) only auto-engage when explicitly advancing/attacking or defending against immediate threat
    if ((unit.id === 'SCV' || unit.id === 'Drone' || unit.id === 'Probe') && !advancing) {
      if (attacker.helpTicks <= 0) return undefined
    }

    // Liberator Defender Mode (LiberatorAG) ONLY acquires non-structure ground enemies inside its deployed circle!
    if (unit.id === 'LiberatorAG') {
      const zone = attacker.liberatorZone
      if (!zone) return undefined
      let best: Actor | undefined
      let bestD = Infinity
      for (const foe of this.world.actors) {
        if (!this.world.isEnemy(attacker.team, foe.team) || foe.hp <= 0 || foe.garrisonId !== undefined || foe.flying || D[foe.kind].building) continue
        const dZone = distance(zone, foe)
        if (dZone >= bestD || dZone > zone.r + targetRadiusWorld(foe) * 0.5) continue
        if (!this.world.canTarget(attacker.team, foe)) continue
        bestD = dZone
        best = foe
      }
      return best
    }

    const cat = isCombatTeam(attacker.team) ? this.teamCatalogs[attacker.team] : undefined
    const sightWorld = attacker.sight ?? gridToWorld(unit.sight)
    let maxCenterDist = sightWorld
    const state = attacker.sc2Data
    if (state) {
      for (const slot of state.weapons) {
        const wGround = weaponForSlot(attacker, slot, false)
        if (wGround) {
          const lim = gridToWorld(effectiveRange(wGround, cat) + bonusRangeGrids) + 40
          if (lim > maxCenterDist) maxCenterDist = lim
        }
        const wAir = weaponForSlot(attacker, slot, true)
        if (wAir && wAir !== wGround) {
          const lim = gridToWorld(effectiveRange(wAir, cat) + bonusRangeGrids) + 40
          if (lim > maxCenterDist) maxCenterDist = lim
        }
      }
    }
    const maxCenterDistSq = maxCenterDist * maxCenterDist
    let best: Actor | undefined
    let bestScore = Infinity

    for (const foe of this.world.actors) {
      if (!this.world.isEnemy(attacker.team, foe.team) || foe.hp <= 0 || foe.garrisonId !== undefined) continue
      const dx = origin.x - foe.x
      const dy = origin.y - foe.y
      const distSq = dx * dx + dy * dy
      if (distSq > maxCenterDistSq) continue
      const centerDist = Math.sqrt(distSq)
      const edge = centerDist - originRadiusWorld - targetRadiusWorld(foe)
      const banelingStructure = unit.id === 'Baneling' && D[foe.kind].building
      if (banelingStructure && !sc2AutocastEnabled(attacker,'sap_structure')) continue
      const picked = this.pickWeaponSlot(attacker, foe, edge, bonusRangeGrids, true)
      if (!picked) continue
      const {weapon} = picked
      const rangeGrids = effectiveRange(weapon, cat) + bonusRangeGrids
      const rangeWorld = gridToWorld(rangeGrids)
      const minRangeWorld = gridToWorld(weapon.minRange)
      const scanGrids = Math.max(rangeGrids, weapon.minScanRange)
      const helpingOnFoe = !pinned && attacker.helpTicks > 0 && attacker.helpTargetId === foe.id
      const scanWorld = pinned
        ? rangeWorld
        : banelingStructure ? gridToWorld(5)
        : (advancing || helpingOnFoe)
          ? Math.max(gridToWorld(scanGrids), sightWorld * 0.92)
          : ((unit.id === 'SCV' || unit.id === 'Drone' || unit.id === 'Probe') ? gridToWorld(1.8) : gridToWorld(scanGrids))

      if (minRangeWorld > 0 && edge < minRangeWorld) continue
      if (centerDist > Math.max(sightWorld, rangeWorld + 40) || edge > scanWorld) continue

      const foeAttackPrio = foe.sc2Data
        ? (SC2_GAMEDATA.units[foe.sc2Data.unitId]?.attackTargetPriority ?? 20)
        : (military(foe) || D[foe.kind].damage > 0 ? 20 : !D[foe.kind].building ? 14 : 11)
      let priority = Math.max(0, (20 - foeAttackPrio) * 14)
      if (banelingStructure) priority -= gridToWorld(5)
      const stickyBonus = attacker.focus === foe.id ? 24 : (helpingOnFoe ? 16 : 0)
      const score = edge - stickyBonus + priority
      if (score >= bestScore) continue
      if (!this.world.canTarget(attacker.team, foe)) continue
      bestScore = score
      best = foe
    }
    return best
  }
}
