import type {Kind} from '../../domain/shared.ts'

// The keys describe gameplay events. Input bindings, model names and voice
// providers are deliberately absent from the asset contract.
export const priority = {
  select:1, repeat:2, ready:2, move:3, attack:3, stop:3, hold:3, build:3, harvest:3,
  skillStart:4, skillPeak:4, skillCancel:4, skillExhausted:6, skillReady:2,
  hurt:1, death:5, burnt:5, exploded:5
} as const
export type VoiceCue = keyof typeof priority
export type VoiceSet = Partial<Record<VoiceCue, readonly string[]>>
export type VoiceBank = Partial<Record<Kind, VoiceSet>>

// Import approved local clips here, one module per unit. An empty bank
// disables authored speech overrides and defers to lazy language voice packs.
export const voiceBank: VoiceBank = {
  firebat: {},
  marine: {},
}
