import {FIREBAT, type FirebatState} from '../units/firebat.ts'

// A visual cue only. Damage, coverage and forced venting use the original heat.
export const RED_HEAT_PERCENT = 60

// Read the same snapshot as the jet. A warm restart has less time left.
export function secondsToFull(heat: number): number {
  return Math.ceil(Math.fround((1-heat) * FIREBAT.heatSeconds * 10)) / 10
}

// A worker reply can span the one full-heat tick. Only forced venting
// proves the cap was crossed. Keep that peak visible as the jet breaks off.
const PEAK_SECONDS = .20
export function heatBar(state: FirebatState): number {
  if (state.mode !== 'vent') return state.heat
  const age = FIREBAT.ventSeconds - state.timer
  if (age <= PEAK_SECONDS + 1e-9) return 1
  if (age >= 2 * PEAK_SECONDS) return state.heat
  // Blend back to the live reading without delaying the actual cooldown.
  return 1 - (1 - state.heat) * (age / PEAK_SECONDS - 1)
}

// Round off fixed-step drift before truncating. The HUD must not show 60%
// before the bar turns red, or 100% while heat is still building.
export function heatPercent(heat: number): number {
  return Math.floor(Math.fround(heat * 100))
}

export function isRedHot(heat: number): boolean {
  return heatPercent(heat) >= RED_HEAT_PERCENT
}
