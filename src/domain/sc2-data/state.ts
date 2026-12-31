// PLACEHOLDER_SC2: Per-actor runtime state & deterministic helpers for SC2 XML data-driven units.
import type { Navigation } from '../path.ts'
import type { MatchWeather } from '../battle-weather.ts'
import { MissilePods, type MarauderKit } from '../../units/missile-pods.ts'
import { ANVIL } from '../../units/anvil.ts'
import { HZ, type CheatSnapshot, type CreepFieldLike, type DamageKind, type FX, type Kind, type MapId, type PodCue, type Pos, type RosterMode } from '../shared.ts'
import {
  SC2_FASTER, SC2_GAMEDATA, SC2_GRID_SCALE,
  type Sc2BehaviorData, type Sc2UnitData,
} from '../../units/sc2-gamedata.generated.ts'

export function copyPos(p: Pos): Pos {
  return {x: p.x, y: p.y}
}

export type CliffJump = {start: Pos, end: Pos}

/** Acyclic structural view of World consumed by sc2-data runtime modules. */
export interface Sc2WorldHost<TActor = unknown> {
  readonly rules?: 'starcraft' | 'warcraft'
  readonly heroes?: {
    attackBonus(actor:TActor):number
    armorBonus(actor:TActor):number
    onHit(attacker:TActor, target:TActor, damage:number, attackType?:string, melee?:boolean):void
    attackRate(actor:TActor):number
    disarmed(actor:TActor):boolean
    magicAllowed?(actor:TActor):boolean
    absorbSpell?(actor:TActor,damage:number):number
    ethereal?(actor:TActor):boolean
    hasWcArmorDebuff?(actor:TActor):boolean
  }
  readonly tick: number
  rosterFor(team: number): RosterMode
  readonly marauderKit: MarauderKit
  readonly map: MapId
  readonly nav: Navigation
  readonly creep: CreepFieldLike & { hasCreepAt(x: number, y: number): boolean }
  readonly weather?: MatchWeather
  readonly upgrades: readonly Set<string>[]
  readonly cheats?: Readonly<CheatSnapshot>
  actors: TActor[]
  add(kind: Kind, team: number, p: Pos): TActor
  find(id?: number): TActor | undefined
  findAny(id?: number): TActor | undefined
  canTarget(viewerTeam: number, target: TActor): boolean
  isEnemy(a: number, b: number): boolean
  isAlly(a: number, b: number): boolean
  hasMirrorArmor(unit: TActor): boolean
  emit(
    type: FX['type'],
    e: TActor,
    target?: Pos,
    cause?: DamageKind,
    style?: string,
    radius?: number,
    weaponEffect?: string,
    pod?: PodCue,
    travelSeconds?: number,
    weaponSlot?: 1|2,
    wcContact?: FX['wcContact'],
    ability?: Pick<FX,'scAbility'|'scPhase'>,
  ): void
}

/** Fixed 20 Hz real-time step (0.05 s) and corresponding SC2 Faster game-time step (0.07 game-s). */
export const DT_REAL = 1 / HZ
export const DT_GAME = DT_REAL * SC2_FASTER

export function gridToWorld(grids: number): number {
  return grids * SC2_GRID_SCALE
}

export function gameSpeedToWorld(gridsPerGameSec: number): number {
  return gridsPerGameSec * SC2_FASTER * SC2_GRID_SCALE
}

export function gameAccelToWorld(gridsPerGameSecSq: number): number {
  return gridsPerGameSecSq * SC2_FASTER * SC2_FASTER * SC2_GRID_SCALE
}

export function gameTurnToRadPerTick(degPerGameSec: number): number {
  return degPerGameSec * (Math.PI / 180) * DT_GAME
}

export function wrapAngle(rad: number): number {
  let a = rad
  while (a > Math.PI) a -= Math.PI * 2
  while (a < -Math.PI) a += Math.PI * 2
  return a
}

/** Pure deterministic [0, 1] pseudo-random float (no Math.random allowed in 20 Hz domain). */
export function deterministicUnitFloat(tick: number, actorId: number, seq: number): number {
  let h = (tick * 374761393 + actorId * 668265263 + seq * 2147483647) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  h = (h ^ (h >>> 16)) >>> 0
  return h / 4294967295
}

export interface Sc2ActiveBehavior {
  readonly id: string
  remainingGameSec: number
  stacks: number
}

export type Sc2WeaponPhase = 'idle' | 'preswing' | 'backswing'

export interface Sc2WeaponSlotState {
  readonly weaponId: string
  readonly turretId?: string
  phase: Sc2WeaponPhase
  phaseGameSec: number
  cooldownGameSec: number
  targetId?: number
  aimAir: boolean
  shotSeq: number
  /** Remaining game-seconds of Abil.attack.Ready shouldered stance after combat frames. */
  combatReadyGameSec: number
}

export class Sc2ActorRuntimeState {
  readonly unitId: string
  readonly pods?: MissilePods
  /** Current linear movement speed in world units / real-second (driven by CUnit.Acceleration). */
  currentSpeed = 0
  /** Damped soft-separation velocity for smooth crowd push & concave firing arc fan-out. */
  pushVx = 0
  pushVy = 0
  /** Zero passive post-stop drift: stationary units remain planted per StarCraft movement rules. */
  settleTicks = 0
  /** Pre-step position and normalized voluntary step direction for the current tick. */
  preStepX = 0
  preStepY = 0
  stepDirX = 0
  stepDirY = 0
  /** Estimated remaining steps for legacy consumers. Distance owns landing. */
  cliffJumpTicks = 0
  cliffProgress = 0
  cliffJump?: CliffJump

  clearCliffJump(): void {
    this.cliffJump = undefined
    this.cliffJumpTicks = 0
    this.cliffProgress = 0
  }

  readonly behaviors: Sc2ActiveBehavior[] = []
  readonly weapons: Sc2WeaponSlotState[] = []
  readonly abilCooldownGameSec = new Map<string, number>()

  // Cached aggregated CBehaviorBuff modifiers for the current tick
  moveSpeedMultiplier = 1
  moveSpeedBonus = 0
  private behaviorAttackRate = 1
  factionAttackRate = 1
  get attackSpeedMultiplier() { return this.behaviorAttackRate * this.factionAttackRate }
  lifeArmorBonus = 0

  constructor(unit: Sc2UnitData, roster: RosterMode = 'sc2', kit: MarauderKit = '04A') {
    this.unitId = unit.id
    const customHeavy = unit.id === 'Marauder' && roster === 'custom'
    if (customHeavy && kit === '04A') this.pods = new MissilePods(HZ)
    for (const w of unit.weapons) {
      this.weapons.push({
        weaponId: customHeavy && kit === 'anvil' ? ANVIL.effect : w.weapon,
        turretId: w.turret,
        phase: 'idle',
        phaseGameSec: 0,
        cooldownGameSec: 0,
        aimAir: false,
        shotSeq: 0,
        combatReadyGameSec: 0,
      })
    }
    for (const bid of unit.behaviors) {
      this.applyBehavior(bid, 1)
    }
  }

  get anvil(): boolean {
    return this.weapons[0]?.weaponId === ANVIL.effect
  }

  hasBehavior(behaviorId: string): boolean {
    return this.behaviors.some(b => b.id === behaviorId && b.remainingGameSec > 0)
  }

  behaviorStacks(behaviorId: string): number {
    const found = this.behaviors.find(b => b.id === behaviorId && b.remainingGameSec > 0)
    return found ? found.stacks : 0
  }

  applyBehavior(behaviorId: string, count = 1): Sc2BehaviorData | undefined {
    const spec = SC2_GAMEDATA.behaviors[behaviorId]
    if (!spec) return undefined
    const duration = spec.duration > 0 ? spec.duration : 1e9
    const maxStacks = Math.max(1, spec.maxStackCount || 1)
    const existing = this.behaviors.find(b => b.id === behaviorId)
    if (existing) {
      existing.stacks = Math.min(maxStacks, existing.stacks + Math.max(1, count))
      existing.remainingGameSec = Math.max(existing.remainingGameSec, duration)
    } else {
      this.behaviors.push({
        id: behaviorId,
        remainingGameSec: duration,
        stacks: Math.min(maxStacks, Math.max(1, count)),
      })
    }
    this.recomputeModifiers()
    return spec
  }

  removeBehavior(behaviorId: string, count = 0): void {
    const idx = this.behaviors.findIndex(b => b.id === behaviorId)
    if (idx < 0) return
    if (count <= 0 || this.behaviors[idx].stacks <= count) {
      this.behaviors.splice(idx, 1)
    } else {
      this.behaviors[idx].stacks -= count
    }
    this.recomputeModifiers()
  }

  stepBehaviorsAndCooldowns(): string[] {
    let changed = false
    const expired: string[] = []
    for (let i = this.behaviors.length - 1; i >= 0; i--) {
      const b = this.behaviors[i]
      if (b.remainingGameSec < 1e8) {
        b.remainingGameSec -= DT_GAME
        if (b.remainingGameSec <= 0) {
          expired.push(b.id)
          this.behaviors.splice(i, 1)
          changed = true
        }
      }
    }
    if (changed) this.recomputeModifiers()

    for (const [aid, cd] of this.abilCooldownGameSec) {
      const next = cd - DT_GAME
      if (next <= 0) this.abilCooldownGameSec.delete(aid)
      else this.abilCooldownGameSec.set(aid, next)
    }

    const atkDt = DT_GAME * this.attackSpeedMultiplier
    for (const slot of this.weapons) {
      if (slot.cooldownGameSec > 0) {
        slot.cooldownGameSec -= atkDt
        // Only hold sub-tick negative remainder while actively standing in combat engagement;
        // clamp to 0 when idle/walking so long walks never bank extra fire-rate credit.
        if (slot.cooldownGameSec < 0 && slot.phase === 'idle' && slot.combatReadyGameSec <= 0) {
          slot.cooldownGameSec = 0
        }
      } else if (slot.cooldownGameSec < -atkDt) {
        slot.cooldownGameSec = -atkDt
      }
      if (slot.combatReadyGameSec > 0) {
        slot.combatReadyGameSec = Math.max(0, slot.combatReadyGameSec - DT_GAME)
      }
    }
    return expired
  }

  recomputeModifiers(): void {
    let moveMult = 1
    let moveAdd = 0
    let atkMult = 1
    let armorAdd = 0
    for (const active of this.behaviors) {
      const spec = SC2_GAMEDATA.behaviors[active.id]
      if (!spec) continue
      for (let s = 0; s < active.stacks; s++) {
        moveMult *= spec.moveSpeedMultiplier
        moveAdd += spec.moveSpeedBonus
        atkMult *= spec.attackSpeedMultiplier
        armorAdd += spec.lifeArmorBonus
      }
    }
    this.moveSpeedMultiplier = moveMult
    this.moveSpeedBonus = moveAdd
    this.behaviorAttackRate = atkMult
    this.lifeArmorBonus = armorAdd
  }

  /** Cancel active preswing/backswing immediately when a move command overrides combat stance. */
  cancelWeaponSwing(): void {
    this.pods?.interrupt()
    for (const slot of this.weapons) {
      if (slot.phase === 'preswing') {
        // Shot had not reached DamagePoint yet -> abort without spending weapon Period!
        slot.phase = 'idle'
        slot.phaseGameSec = 0
        slot.cooldownGameSec = 0
      } else if (slot.phase === 'backswing') {
        // Shot already fired at DamagePoint -> cancel Backswing lock immediately, keep Period ticking!
        slot.phase = 'idle'
        slot.phaseGameSec = 0
      }
      slot.aimAir = false
    }
  }

  get isSwinging(): boolean {
    return this.weapons.some(w => w.phase === 'preswing' || w.phase === 'backswing')
  }

  get isCombatReady(): boolean {
    return this.weapons.some(w => w.combatReadyGameSec > 0 || w.phase !== 'idle')
  }

  get isAimingAir(): boolean {
    return this.weapons.some(w => w.phase !== 'idle' && w.aimAir)
  }
}
