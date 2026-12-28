// PLACEHOLDER_SC2: Unified runtime coordinator for SC2 XML data-driven units (physics, weapons, effects, buffs, upgrades).
import {durability} from '../crosscraft/battle.ts'
import type { Actor } from '../actor.ts'
import { MAX_TEAM_SLOTS, REAPER_VAULT_SPEED_SCALE, isCombatTeam, type Kind, type Pos } from '../shared.ts'
import { SC2_TERRAN_STATS, isSc2Kind } from '../../units/sc2-terran.ts'
import {
  SC2_GAMEDATA, sc2DataUnitForKind,
} from '../../units/sc2-gamedata.generated.ts'
import { Sc2EffectExecutor, effectiveTargetArmor, ruleEffectiveArmor } from './effects.ts'
import { Sc2Physics } from './physics.ts'
import { ANVIL } from '../../units/anvil.ts'
import { Sc2ActorRuntimeState, gameSpeedToWorld, type Sc2WorldHost } from './state.ts'
import { Sc2TeamCatalog } from './team-catalog.ts'
import { Sc2WeaponRuntime } from './weapons.ts'

export { Sc2ActorRuntimeState } from './state.ts'

type WorldRef = Sc2WorldHost<Actor>
type Vitals = Pick<Actor,'hp'|'maxHp'|'shields'|'maxShields'>

function transfer(value:number, previousMax:number, nextMax:number) {
  if (!previousMax) return nextMax
  if (previousMax===nextMax) return Math.min(value,nextMax)
  return Math.min(nextMax,value * nextMax / previousMax)
}

export interface Sc2ActorSnapshotHints {
  readonly firing: boolean
  readonly combatReady: boolean
  readonly aimAir: boolean
  readonly stimmed: boolean
  readonly shielded: boolean
  readonly wireframeKey?: string
  readonly moveSpeedRatio: number
  readonly marauderWalkRate?: number
  readonly atkSpeedRatio: number
  readonly armor: number
}

export class Sc2DataRuntime {
  readonly teamCatalogs: readonly Sc2TeamCatalog[] = Array.from({length: MAX_TEAM_SLOTS}, () => new Sc2TeamCatalog())
  readonly physics: Sc2Physics
  readonly effects: Sc2EffectExecutor
  readonly weapons: Sc2WeaponRuntime
  private readonly world: WorldRef

  constructor(world: WorldRef) {
    this.world = world
    this.physics = new Sc2Physics(world, this.teamCatalogs)
    this.effects = new Sc2EffectExecutor(world, this.teamCatalogs)
    this.weapons = new Sc2WeaponRuntime(world, this.teamCatalogs, this.physics, this.effects)
  }

  /** Attach data-driven state & CUpgrade-modified vitals if `actor.kind` is compiled in SC2_GAMEDATA. */
  initActor(actor: Actor): void {
    const unit = sc2DataUnitForKind(actor.kind)
    if (!unit) return
    actor.sc2Data = new Sc2ActorRuntimeState(unit, this.world.rosterFor(actor.team), this.world.marauderKit)
    actor.flying = unit.plane === 'air' || (actor.kind === 'sc2_reaper' && actor.flying)
    if (unit.energyMax > 0) {
      actor.maxEnergy = unit.energyMax
      actor.energy = isCombatTeam(actor.team)
        ? Math.min(unit.energyMax, unit.energyStart + (this.teamCatalogs[actor.team].hasXmlUpgrade('BattlecruiserBehemothReactor') && unit.id === 'Battlecruiser' ? 25 : 0))
        : unit.energyStart
    }
    if (isCombatTeam(actor.team)) {
      const cat = this.teamCatalogs[actor.team]
      actor.maxHp = cat.unitLifeMax(unit.id)
      actor.hp = cat.unitLifeStart(unit.id)
      actor.maxShields = cat.unitShieldsMax(unit.id)
      actor.shields = cat.unitShieldsStart(unit.id)
    } else {
      actor.maxHp = unit.lifeMax
      actor.hp = unit.lifeStart
      actor.maxShields = unit.shieldsMax
      actor.shields = unit.shieldsStart
    }
    if (isSc2Kind(actor.kind) && SC2_TERRAN_STATS[actor.kind].permanentCloak) {
      actor.cloaked = true
    }
  }

  // Capture the actual health before Actor.morphKind sets the unscaled
  // prototype. Rounding to prototype health on every stance switch can heal
  // the same unit repeatedly or consume the last point of a shield.
  morph(actor:Actor,next:Kind):void {
    const previous=this.world.rules ? {hp:actor.hp,maxHp:actor.maxHp,shields:actor.shields,maxShields:actor.maxShields} : undefined
    actor.morphKind(next)
    this.rebindMorphedActor(actor,previous)
  }

  /** Rebind actor's compiled CUnit / CWeapon / CTurret state after a morph (Siege, Viking, Hellbat, Liberator, Orbital, Planetary, Depot). */
  rebindMorphedActor(actor: Actor, previous?:Vitals): void {
    const unit = sc2DataUnitForKind(actor.kind)
    if (!unit) {
      actor.sc2Data = undefined
      return
    }
    const prevBehaviors = actor.sc2Data?.behaviors.slice() ?? []
    const ratio = actor.maxHp > 0 ? Math.min(1, actor.hp / actor.maxHp) : 1
    const nextState = new Sc2ActorRuntimeState(unit, this.world.rosterFor(actor.team), this.world.marauderKit)
    for (const b of prevBehaviors) {
      if (b.remainingGameSec > 0 && !nextState.hasBehavior(b.id)) {
        nextState.behaviors.push({...b})
      }
    }
    if (this.world.rules) nextState.factionAttackRate = this.world.heroes?.attackRate(actor) ?? 1
    nextState.recomputeModifiers()
    actor.sc2Data = nextState
    actor.flying = unit.plane === 'air' || (actor.kind === 'sc2_reaper' && actor.flying)
    if (unit.energyMax > 0 && actor.maxEnergy === 0) {
      actor.maxEnergy = unit.energyMax
      actor.energy = unit.energyStart
    }
    const nextMax = isCombatTeam(actor.team)
      ? this.teamCatalogs[actor.team].unitLifeMax(unit.id)
      : unit.lifeMax
    const shieldRatio = actor.maxShields > 0 ? Math.min(1, actor.shields / actor.maxShields) : 1
    const nextMaxShields = isCombatTeam(actor.team)
      ? this.teamCatalogs[actor.team].unitShieldsMax(unit.id)
      : unit.shieldsMax
    if (this.world.rules) {
      // initActor is scaled by World.add. This is the single scale point
      // for an existing actor changing to a compiled SC form.
      const scale=durability(actor.kind,this.world.rules)
      const life=Math.round(nextMax*scale), shields=Math.round(nextMaxShields*scale)
      const old=previous??actor
      actor.hp=transfer(old.hp,old.maxHp,life)
      actor.shields=transfer(old.shields,old.maxShields,shields)
      actor.maxHp=life
      actor.maxShields=shields
    } else {
      actor.maxHp = nextMax
      actor.hp = Math.max(1, Math.round(nextMax * ratio))
      actor.maxShields = nextMaxShields
      actor.shields = Math.round(nextMaxShields * shieldRatio)
    }
    if (isSc2Kind(actor.kind)) {
      actor.cloaked = Boolean(SC2_TERRAN_STATS[actor.kind].permanentCloak)
    }
  }

  /** Advance all in-flight 20 Hz missiles and timed multi-shot burst effects. */
  stepEffects(): void {
    this.effects.stepActiveEffects()
  }

  /** Tick behaviors & weapon cooldowns for static structures (Planetary Fortress, Missile Turret, Auto-Turret). */
  stepStaticStructure(e: Actor): void {
    const state = e.sc2Data
    if (!state) return
    if (this.world.rules) state.factionAttackRate = this.world.heroes?.attackRate(e) ?? 1
    state.stepBehaviorsAndCooldowns()
    if (state.weapons.length > 0) {
      this.weapons.engage(e)
    }
  }

  applyUpgrade(team: number, upgradeId: string): void {
    if (!isCombatTeam(team)) return
    const teamActors = this.world.actors.filter(a => a.team === team && a.hp > 0)
    this.teamCatalogs[team].applyUpgrade(upgradeId, teamActors, this.world.rules)
  }

  castInstantAbility(
    casters: readonly Actor[],
    abilityId: string,
    team: number,
  ): {handled: boolean; fired: boolean; errorNote?: string} {
    if (!isCombatTeam(team)) return {handled: false, fired: false}
    const ownedXmlUnits = new Set<string>()
    for (const a of this.world.actors) {
      if (a.team === team && a.hp > 0 && a.ready) {
        if (a.sc2Data) ownedXmlUnits.add(a.sc2Data.unitId)
        else {
          const mapped = sc2DataUnitForKind(a.kind)
          if (mapped) ownedXmlUnits.add(mapped.id)
        }
      }
    }
    return this.effects.castInstantAbility(casters, abilityId, team, ownedXmlUnits)
  }

  assignGroupDestinations(group: readonly Actor[], target: Pos): Pos[] {
    return this.physics.assignGroupDestinations(group, target)
  }

  stepActor(e: Actor): boolean {
    const state = e.sc2Data
    if (!state) return false
    const handled = this.stepActorOrder(e, state)
    state.pods?.finishTick(this.world.tick)
    return handled
  }

  private stepActorOrder(e: Actor, state: Sc2ActorRuntimeState): boolean {
    if (e.helpTicks > 0 && --e.helpTicks <= 0) e.helpTargetId = undefined
    if (this.world.rules) state.factionAttackRate = this.world.heroes?.attackRate(e) ?? 1
    const expired = state.stepBehaviorsAndCooldowns()
    if (expired.includes('Stimpack') || expired.includes('StimpackMarauder')) {
      this.world.emit('ready', e, undefined, 'impact', 'stimpack_end')
    }

    // New orders, target loss and entering weapon range cannot strand a
    // ground unit between the two ledges. Cooldowns still tick in flight.
    if (state.cliffJump) {
      this.physics.advanceCliffJump(e)
      return true
    }

    const ord = e.order
    // Uprooted Zerg Spine / Spore Crawlers walk using their uprooted speed without firing rooted tentacles/spores
    if (e.uprooted) {
      state.cancelWeaponSwing()
      e.focus = undefined
      if (ord?.action === 'ability' && ord.ability === 'root_crawler') return false
      if ((ord?.action === 'move' || ord?.action === 'advance' || ord?.action === 'patrol') && ord.x !== undefined && ord.y !== undefined) {
        if (this.physics.stepMoveTo(e, {x: ord.x, y: ord.y})) {
          if (ord.action === 'patrol' && ord.originX !== undefined && ord.originY !== undefined) {
            const ox = ord.originX, oy = ord.originY
            ord.originX = ord.x; ord.originY = ord.y
            ord.x = ox; ord.y = oy
          } else {
            e.finish()
          }
        }
      }
      return true
    }
    // Delegate economic & transport orders back to Sc2Engine while keeping CUnit buffs/cooldowns updated
    if (
      ord?.action === 'harvest' || ord?.action === 'return_cargo' ||
      ord?.action === 'build' || ord?.action === 'repair' || ord?.action === 'load'
    ) {
      state.cancelWeaponSwing()
      return false
    }

    if (ord?.action === 'move') {
      const unit = SC2_GAMEDATA.units[state.unitId]
      const canShootWhileMoving = unit?.weapons.some(
        w => SC2_GAMEDATA.weapons[w.weapon]?.allowedMovement === 'Moving',
      ) ?? false
      if (!canShootWhileMoving) {
        state.cancelWeaponSwing()
        e.focus = undefined
      }
      if (ord.x !== undefined && ord.y !== undefined) {
        if (this.physics.stepMoveTo(e, {x: ord.x, y: ord.y})) e.finish()
      } else {
        e.finish()
      }
      if (canShootWhileMoving) {
        this.weapons.engageWhileMoving(e)
      }
      return true
    }

    this.weapons.engage(e)
    return true
  }

  stepGarrisoned(soldier: Actor, bunker: Actor): boolean {
    if (!soldier.sc2Data) return false
    if (this.world.rules) soldier.sc2Data.factionAttackRate = this.world.heroes?.attackRate(soldier) ?? 1
    this.weapons.stepGarrisoned(soldier, bunker, 1.0)
    soldier.sc2Data.pods?.finishTick(this.world.tick)
    return true
  }

  stepCrowdSeparation(): void {
    this.physics.stepCrowdSeparation()
  }

  armorOf(e: Actor, phase: 'damage' | 'snapshot' = 'snapshot'): number {
    if (this.world.rules) return Number(ruleEffectiveArmor(e, this.world, this.teamCatalogs, phase).toFixed(2))
    return effectiveTargetArmor(e, this.world, this.teamCatalogs, phase)
  }

  describePresentation(e: Actor): Sc2ActorSnapshotHints | undefined {
    const state = e.sc2Data
    if (!state) return undefined
    const unit = SC2_GAMEDATA.units[state.unitId]
    const actorSpec = SC2_GAMEDATA.actors[state.unitId]
    const cat = isCombatTeam(e.team) ? this.teamCatalogs[e.team] : undefined

    const baseWalkSpeed = gameSpeedToWorld(actorSpec?.walkAnimMoveSpeed || unit?.speed || 2.25)
    const curWalkSpeed = e.moving && state.currentSpeed > 0
      ? state.currentSpeed * (e.kind === 'sc2_reaper' && state.cliffJump ? REAPER_VAULT_SPEED_SCALE : 1)
      : this.physics.effectiveMaxWorldSpeed(e)
    const moveSpeedRatio = baseWalkSpeed > 1 ? Math.max(0.4, Math.min(2.4, curWalkSpeed / baseWalkSpeed)) : 1
    // The original skin still uses the XML walk speed. For the wearable
    // suit, normalise before the generic 0.4 floor or slows lose their effect.
    const marauderWalkRate = e.kind === 'sc2_marauder' && this.world.rosterFor(e.team) === 'custom'
      ? curWalkSpeed / (state.anvil ? ANVIL.speed : baseWalkSpeed)
      : undefined

    const firing = !e.moving && (state.isSwinging || e.flash > 0)
    // The custom Reaper can hold a ready pose across short pursuit steps.
    // Its air lock follows the current engagement, not the source animation
    // flags or a stale shot while the pilot has been ordered to retreat.
    const reaper = e.kind === 'sc2_reaper'
    const combatReady = state.isCombatReady && (reaper || (!e.moving && Boolean(actorSpec?.hasReadyStance)))
    const aimAir = reaper
      ? e.flying && e.focus !== undefined && state.weapons.some(slot => slot.aimAir)
      : !e.moving && Boolean(actorSpec?.hasElevationAttack) && state.isAimingAir
    const stimmed = state.hasBehavior('Stimpack') || state.hasBehavior('StimpackMarauder') || e.stimTicks > 0
    const shielded = cat ? cat.actorCoverCleared(state.unitId) : false
    const wireframeKey = cat ? cat.actorWireframe(state.unitId) : actorSpec?.wireframe
    const armor = this.armorOf(e)

    return {
      firing,
      combatReady,
      aimAir,
      stimmed,
      shielded,
      wireframeKey,
      moveSpeedRatio,
      marauderWalkRate,
      atkSpeedRatio: state.attackSpeedMultiplier,
      armor,
    }
  }
}
