// Trial loadout of the custom barracks heavy infantry slot. Speed is in
// battlefield units per second, reach in grids, timing in simulation seconds.
export const ANVIL = Object.freeze({
  name: '铁卫',
  fullName: '铁卫·砧式 07',
  weapon: '液压动力拳',
  effect: 'AnvilStrike',
  speed: 76.8,
  // Forward travel matched by the planted soles of the unscaled Walk.
  walkClipSpeed: 73.5,
  damage: 24,
  armoredBonus: 12,
  range: 0.45,
  period: 1.25,
  windup: 0.30,
  recovery: 0.35,
})
