// Literal imports are required by the file:// loader. The two variants
// share a rail module, while only five-hole variants include a cover.
export const loadPlate={
  'starcraft/terran':()=>import('./starcraft/terran.mjs'),
  'starcraft/zerg':()=>import('./starcraft/zerg.mjs'),
  'starcraft/protoss':()=>import('./starcraft/protoss.mjs'),
  'starcraft/wc_human':()=>import('./starcraft/wc_human.mjs'),
  'starcraft/wc_orc':()=>import('./starcraft/wc_orc.mjs'),
  'starcraft/wc_nightelf':()=>import('./starcraft/wc_nightelf.mjs'),
  'starcraft/wc_undead':()=>import('./starcraft/wc_undead.mjs'),
  'warcraft/terran':()=>import('./warcraft/terran.mjs'),
  'warcraft/zerg':()=>import('./warcraft/zerg.mjs'),
  'warcraft/protoss':()=>import('./warcraft/protoss.mjs'),
  'warcraft/wc_human':()=>import('./warcraft/wc_human.mjs'),
  'warcraft/wc_orc':()=>import('./warcraft/wc_orc.mjs'),
  'warcraft/wc_nightelf':()=>import('./warcraft/wc_nightelf.mjs'),
  'warcraft/wc_undead':()=>import('./warcraft/wc_undead.mjs'),
}
