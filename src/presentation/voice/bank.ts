import type {Kind} from '../../domain/shared.ts'

import type {VoiceCue} from './events.ts'
export {priority, type VoiceCue} from './events.ts'

export type VoiceClip = string | Uint8Array
export type VoiceSet = Partial<Record<VoiceCue, readonly VoiceClip[]>>
export type VoiceBank = Partial<Record<Kind, VoiceSet>>

// Import approved local clips here, one module per unit. An empty bank
// disables authored speech overrides and defers to lazy language voice packs.
export const voiceBank: VoiceBank = {
  firebat: {},
  marine: {},
  medic: {},
}
