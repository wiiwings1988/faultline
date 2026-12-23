import {MISSILE_PODS} from '../units/missile-pods.ts'
import type {Actor} from './actor.ts'
import {HZ} from './shared.ts'
import {isSc2Kind} from '../units/sc2-terran.ts'

const {first, gain, cap, threshold, hold, dry} = MISSILE_PODS.erosion
const holdTicks = Math.round(hold * HZ)
const dryTicks = Math.round(dry * HZ)

// Absolute ticks keep the effect independent of frame rate, visibility,
// deployment, transport, and the order in which actors take their turn.
export function mirrorCoverage(target: Actor, tick: number): number {
  const state = target.mirrorErosion
  if (!state) return 0
  const elapsed = tick - state.lastHit - holdTicks
  if (elapsed <= 0) return state.peak
  if (elapsed >= dryTicks) return 0
  const u = elapsed / dryTicks
  return Math.round(state.peak * (1 - u*u*(3 - 2*u)))
}

export function addMirrorHit(target: Actor, tick: number): void {
  const current = mirrorCoverage(target,tick)
  // Simultaneous impacts use the same pre-break armour even when several
  // rockets from different shooters cross the threshold on this tick.
  const effectiveFrom = current >= threshold && target.mirrorErosion ? target.mirrorErosion.effectiveFrom : tick + 1
  target.mirrorErosion = {
    peak: current ? Math.min(cap,current+gain) : first,
    lastHit: tick,
    effectiveFrom,
  }
}

/** The stronger anti-armour missile already supplies -3. Never add -1 to it.
 * Completed frame snapshots show the armour available to the next shot. */
export function mirrorPenalty(target: Actor, tick: number, phase: 'damage' | 'snapshot' = 'damage'): 0 | 1 {
  const state = target.mirrorErosion
  if (!state) return 0
  // Legacy flat-armour bodies do not consume the Raven debuff.
  if (target.armorDebuffTicks > 0 && (target.sc2Data || target.kind === 'medic' || isSc2Kind(target.kind))) return 0
  if (phase === 'damage' && tick < state.effectiveFrom) return 0
  return mirrorCoverage(target,tick) >= threshold ? 1 : 0
}
