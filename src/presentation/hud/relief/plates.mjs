// Literal imports are required by the file:// loader. Only load the active race plate.
export const loadPlate = {
  'starcraft/terran': () => import('./starcraft/terran.mjs'),
  'starcraft/zerg': () => import('./starcraft/zerg.mjs'),
  'starcraft/protoss': () => import('./starcraft/protoss.mjs'),
}
