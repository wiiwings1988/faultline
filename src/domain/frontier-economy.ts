// Frontier Defense domain entrypoint. Re-exports unified F0–F5 simulation,
// placement helpers, and map constants while preserving A0 symbol names.
export * from './frontier/types.ts'
export {
  canPlaceFrontier,
  snapBuildPoint,
  wallLinePoints,
  DEFENSE_ZONES,
  HQ_SITE,
  LANDING_PAD_SITE,
  METAL_SITE,
  POI_SITES,
  ROCK_SITE,
  SPAWN_SITES,
  WAREHOUSE_SITE,
  WATER_SITE,
  WIND_RIDGE_SITE,
} from './frontier/map.ts'
export {FrontierSimulation, FrontierSimulation as FrontierEconomy} from './frontier/simulation.ts'
