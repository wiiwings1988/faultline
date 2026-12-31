// PLACEHOLDER_SC2: defaults from the project's layered LotV 3.1.4 ability
// catalog. Abilities inherit their defaults until the player changes them.
const defaults = {
  repair_target: false,
  heal: true,
  medivac_heal: true,
  sentinel_missile: true,
  lock_on: true,
  sap_structure: false,
  burrow_up: false,
  charge_target: true,
  immortal_barrier: true,
  build_interceptors: true,
} as const

export type Sc2AutocastId = keyof typeof defaults
export type Sc2AutocastOverrides = Partial<Record<Sc2AutocastId, boolean>>

const burrowers = new Set([
  'sc2_baneling', 'sc2_hydralisk', 'sc2_roach', 'sc2_zergling',
  'sc2_queen', 'sc2_ultralisk', 'sc2_ravager',
])

export function sc2HasAmbushBurrow(kind: string): boolean {
  return burrowers.has(kind)
}

export function isSc2AutocastId(id: string): id is Sc2AutocastId {
  return Object.hasOwn(defaults,id)
}

export function sc2AutocastEnabled(unit: {sc2Autocast?: Sc2AutocastOverrides}, id: Sc2AutocastId): boolean {
  return unit.sc2Autocast?.[id] ?? defaults[id]
}

export function supportsSc2Autocast(
  unit: {kind: string, burrowed?: boolean}, id: Sc2AutocastId, hasCharge: boolean,
): boolean {
  const {kind, burrowed} = unit
  switch (id) {
    case 'repair_target': return kind === 'sc2_scv' || kind === 'sc2_mule'
    case 'heal': return kind === 'medic' || kind === 'sc2_camp_medic'
    case 'medivac_heal': return kind === 'sc2_medivac'
    case 'sentinel_missile': return kind === 'sc2_widow_mine' && !!burrowed
    case 'lock_on': return kind === 'sc2_cyclone'
    case 'sap_structure': return kind === 'sc2_baneling' && !burrowed
    case 'burrow_up': return sc2HasAmbushBurrow(kind) && !!burrowed
    case 'charge_target': return kind === 'sc2_zealot' && hasCharge
    case 'immortal_barrier': return kind === 'sc2_immortal'
    case 'build_interceptors': return kind === 'sc2_carrier'
  }
}

// The hangar uses production time even when its ship has no target.
export const CARRIER_HANGAR = {initial:4, capacity:8, minerals:25, gameSeconds:8} as const
