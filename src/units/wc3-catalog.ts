// PLACEHOLDER_WC3. Runtime-facing, deterministic projections of local Reforged records.
import { WC3_DEPENDENCIES, WC3_UNIT_SPECS } from './wc3-data.generated.ts'
import type { Wc3Kind } from './wc3-ids.generated.ts'
import { WC3_RACES, type Wc3Race } from './wc3-types.ts'
export * from './wc3-data.generated.ts'
export * from './wc3-types.ts'
export * from './wc3-ids.generated.ts'

export function isWc3Kind(value: string): value is Wc3Kind {
  return Object.hasOwn(WC3_UNIT_SPECS, value)
}
// Direct Wisp construction only. Entangling a mine and upgrading a living
// tree are separate orders with no worker to consume or return.
export function isWispBuilding(kind: string): boolean {
  return isWc3Kind(kind) && WC3_DEPENDENCIES.wc3_ewsp.builds.includes(kind)
}
export function isWc3Race(value: string): value is Wc3Race {
  return WC3_RACES.some(race => race === value)
}
