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
// disables speech and leaves all existing sound effects in place.
// PLACEHOLDER_SC1 / PLACEHOLDER_SC2: Temporary Firebat voice packs (default SC1, GM switchable to SC2).
import {placeholderSc1Firebat} from './placeholder-sc1-firebat.ts'
import {placeholderSc2Firebat} from './placeholder-sc2-firebat.ts'

export type VoicePackId = 'sc1' | 'sc2'
export const defaultVoicePack: VoicePackId = 'sc2'

export const voicePacks: Record<VoicePackId, VoiceBank> = {
  sc1: {
    firebat: placeholderSc1Firebat,
    marine: {}, // Common selection, orders, damage and death cues await original recordings.
  },
  sc2: {
    firebat: placeholderSc2Firebat,
    marine: {},
  },
}

export const voiceBank: VoiceBank = voicePacks[defaultVoicePack]
