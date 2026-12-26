import { detAtan2, detCos, detSin } from '../units/det-math.ts'
import type { Actor } from './actor.ts'
import type { Pos } from './shared.ts'
import { deterministicUnitFloat, type Sc2WorldHost } from './sc2-data/state.ts'
import { SC2_GAMEDATA, type Sc2EffectData } from '../units/sc2-gamedata.generated.ts'
import { MIRROR_ARMOR_CHANCE, SC2_SCALE, type Sc2WeaponSpec } from '../units/sc2-terran.ts'

// Some flame sweeps, chained attacks, summons and sustained beams contain a
// Ranged damage leaf. Classify the parent weapon as well as the leaf.
const indirectWeapons = new Set([
  'Firebat', 'InfernalFlameThrower', 'HellionTank', 'CrucioShockCannon',
  'GlaiveWurm', 'LurkerMP', 'ThermalLances', 'DisruptionBeam', 'VoidRaySwarm', 'Oracle',
  'BroodlingStrike', 'InterceptorLaunch',
])
const rangedAttackRoots = new Set(Object.values(SC2_GAMEDATA.weapons)
  .filter(w => w.range > 1 && !indirectWeapons.has(w.id))
  .map(w => w.effect))

export function directWeaponImpact(root: string | undefined, effect: Sc2EffectData): boolean {
  if (!root || !rangedAttackRoots.has(root)) return false
  // Each grenade has its own impact set. Its Slow precedes its damage, so
  // intercept the whole impact once and never roll on either child.
  if (root === 'PunisherGrenadesLaunchSet') return effect.id === 'PunisherGrenadesSet'
  return effect.kind === 'CEffectDamage' && effect.damageKind === 'Ranged' &&
    !effect.splash?.length && !effect.excludeOuter && !effect.killFlag
}

export function directSpecAttack(weapon: Sc2WeaponSpec): boolean {
  return weapon.range > SC2_SCALE && !indirectWeapons.has(weapon.id) && weapon.damage > 0 &&
    !weapon.splash?.length && !weapon.lineSplashWidth && !weapon.coneSplashAngle
}

/** Only actual incoming rounds reach here. Neither firing order nor weapon RNG is changed. */
export function absorbedByMirror(
  world: Sc2WorldHost<Actor>, victim: Actor, fromTeam: number, origin: Pos,
): boolean {
  if (victim.kind !== 'sc2_marauder' || !world.isEnemy(fromTeam, victim.team) ||
      victim.hp <= 0 || victim.garrisonId !== undefined || victim.godMode ||
      !world.hasMirrorArmor(victim)) return false
  // Negative, defender-local indices separate this stream from outgoing shotSeq.
  const roll = deterministicUnitFloat(world.tick, victim.id, -(++victim.mirrorHitSeq))
  if (roll >= MIRROR_ARMOR_CHANCE) return false

  // Report only the sector of the plate that caught the round. In particular
  // do not send a potentially hidden attacker's position, identity or weapon.
  const delta = detAtan2(origin.y - victim.y, origin.x - victim.x) - victim.angle
  const forward = detCos(delta), right = detSin(delta)
  const side = Math.abs(forward) >= Math.abs(right)
    ? (forward >= 0 ? 'front' : 'back')
    : (right >= 0 ? 'right' : 'left')
  victim.outOfCombatTicks = 0
  world.emit('mirror', victim, undefined, undefined, side)
  return true
}
