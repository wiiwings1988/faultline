import { ANVIL } from '../../units/anvil.ts'
import { SC2_FASTER, SC2_GAMEDATA, type Sc2WeaponData } from '../../units/sc2-gamedata.generated.ts'
import type { Entity } from '../shared.ts'
import type { Sc2WeaponSlotState } from './state.ts'

// Retain the barracks slot's ground/visibility filters and infantry upgrade
// track. The custom weapon never enters the XML grenade or missile chain.
export const anvilWeapon: Sc2WeaponData = {
  ...SC2_GAMEDATA.weapons.PunisherGrenades,
  id: ANVIL.effect, nameZh: ANVIL.weapon, nameEn: 'Hydraulic Fist',
  range: ANVIL.range, rangeSlop: 0, minScanRange: 3,
  period: ANVIL.period * SC2_FASTER,
  damagePoint: ANVIL.windup * SC2_FASTER,
  backswing: ANVIL.recovery * SC2_FASTER,
  randomDelayMin: 0, randomDelayMax: 0, displayAttackCount: 1,
  effect: ANVIL.effect,
}

export function anvilSide(slot: Sc2WeaponSlotState): 'left' | 'right' {
  return slot.shotSeq % 2 ? 'right' : 'left'
}

// First tick of a swing is zero. Only the damage point emits an impact.
// A cancelled swing leaves no pending event or target in the snapshot.
export function anvilSwing(slot: Sc2WeaponSlotState): Entity['anvilSwing'] {
  if (slot.phase === 'idle') return undefined
  const winding = slot.phase === 'preswing'
  const duration = winding ? anvilWeapon.damagePoint : anvilWeapon.backswing
  return {
    side: anvilSide(slot),
    phase: winding ? 'windup' : 'recovery',
    progress: Math.max(0, Math.min(1, 1 - slot.phaseGameSec / duration)),
  }
}
