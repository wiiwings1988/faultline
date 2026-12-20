import {SC2_SCALE, SC2_TERRAN_KINDS, SC2_TERRAN_STATS} from '../../units/sc2-terran.ts'
import {SC2_MODEL_PACKS} from '../sc2/manifest.ts'

// Register a surface and visible height once per unit. Each pair is the
// non-lethal contact followed by its terminal response. A blast snapshot
// means a loss, not necessarily explosive damage.
const sc2Profiles = Object.fromEntries(
  SC2_TERRAN_KINDS.map(k => {
    const spec = SC2_TERRAN_STATS[k]
    const pack = SC2_MODEL_PACKS[spec.modelKey]
    const rawH = pack ? Math.max(18, Math.round(pack.maxY * SC2_SCALE)) : Math.max(24, spec.r * 2)
    const isResource = k === 'sc2_mineral' || k === 'sc2_geyser'
    const isBioInfantry = spec.attributes.includes('Biological') && !spec.attributes.includes('Mechanical')
    return [k, {
      surface: isResource ? 'mineral' : isBioInfantry ? 'armour' : 'machine',
      height: rawH,
    }]
  }),
)

export const profiles = {
  firebat: {surface: 'armour', height: 42},
  marine: {surface: 'armour', height: 33},
  medic: {surface: 'armour', height: 31},
  worker: {surface: 'machine', height: 19},
  striker: {surface: 'machine', height: 38},
  ranger: {surface: 'machine', height: 27},
  hq: {surface: 'machine', height: 107},
  bay: {surface: 'machine', height: 89},
  turret: {surface: 'machine', height: 70},
  relay: {surface: 'machine', height: 78},
  ore: {surface: 'mineral', height: 48},
  ...sc2Profiles,
}

const matrix = {
  armour:  {impact: ['sparks', 'collapse'], fire: ['singe', 'char'], explosive: ['sparks', 'explode']},
  machine: {impact: ['sparks', 'explode'],  fire: ['singe', 'char'], explosive: ['sparks', 'explode']},
  flesh:   {impact: ['blood', 'collapse'],  fire: ['singe', 'char'], explosive: ['blood', 'rupture']},
  chitin:  {impact: ['ichor', 'collapse'],  fire: ['singe', 'char'], explosive: ['ichor', 'shatter']},
}

export function response(surface, cause, lethal, deathType) {
  if (lethal && deathType) {
    if (deathType === 'timeout' || deathType === 'salvage' || deathType === 'silentkill' || deathType === 'eat') {
      return 'collapse'
    }
    if (deathType === 'under_construction') return 'collapse'
    if (deathType === 'disintegrate' || deathType === 'eviscerate' || deathType === 'electrocute' || deathType === 'squish') {
      return 'collapse'
    }
    if (deathType === 'fire') return 'char'
    if (deathType === 'blast') {
      const row = matrix[surface] ?? matrix.machine
      return row.explosive[1]
    }
  }
  const row = matrix[surface] ?? matrix.machine
  return (row[cause] ?? row.impact)[lethal ? 1 : 0]
}

export function hasBlastWave(event) {
  if(event.subject?.kind==='sc2_reaper'&&event.deathType==='normal')return false
  if (
    event.deathType === 'timeout' ||
    event.deathType === 'salvage' ||
    event.deathType === 'under_construction' ||
    event.deathType === 'silentkill'
  ) {
    return false
  }
  if (!event.subject) return true
  const prof = profiles[event.subject.kind]
  const style = response(prof?.surface ?? 'machine', event.cause, true, event.deathType)
  return style === 'explode' || style === 'rupture' || style === 'shatter'
}
