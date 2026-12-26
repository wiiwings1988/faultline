import type {DeathType, Kind} from '../../domain/shared.ts'

// The keys describe gameplay events. Input bindings, model names and voice
// providers are deliberately absent from the asset contract.
export const priority = {
  select:1, repeat:2, ready:2, move:3, attack:3, stop:3, hold:3, build:3, harvest:3,
  skillStart:4, skillPeak:4, skillCancel:4, skillExhausted:6, skillReady:2,
  enterBunker:3, exitBunker:3, hurt:1, death:5, burnt:5, exploded:5
} as const
export type VoiceCue = keyof typeof priority

// One set of routing rules for the runtime and the offline voice check.
export const voiceFallback: Partial<Record<VoiceCue, VoiceCue>> = {
  harvest:'move', build:'move', burnt:'death', exploded:'death',
}
export const silentDeaths: ReadonlySet<DeathType> = new Set<DeathType>([
  'silentkill', 'timeout', 'salvage', 'remove', 'under_construction',
])

// Voice routing only. Transport eligibility is decided by the simulation.
export const bunkerSpeakers: ReadonlySet<Kind> = new Set<Kind>([
  'medic', 'sc2_camp_medic', 'firebat', 'sc2_firebat', 'sc2_camp_devil_dog',
  'marine', 'sc2_marine', 'sc2_camp_raynor', 'sc2_camp_war_pig',
])
