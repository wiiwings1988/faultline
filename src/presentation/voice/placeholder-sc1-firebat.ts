// PLACEHOLDER_SC1: Temporary development voice adapter for StarCraft 1 Firebat.
// Replace with original assets/units/firebat/07/voice/zh-CN/ clips before release.
import ready01 from '../../../assets/placeholder-sc1/units/firebat/voice/en/ready-01.mp3'
import select01 from '../../../assets/placeholder-sc1/units/firebat/voice/en/select-01.mp3'
import select02 from '../../../assets/placeholder-sc1/units/firebat/voice/en/select-02.mp3'
import select03 from '../../../assets/placeholder-sc1/units/firebat/voice/en/select-03.mp3'
import select04 from '../../../assets/placeholder-sc1/units/firebat/voice/en/select-04.mp3'
import repeat01 from '../../../assets/placeholder-sc1/units/firebat/voice/en/repeat-01.mp3'
import repeat02 from '../../../assets/placeholder-sc1/units/firebat/voice/en/repeat-02.mp3'
import repeat03 from '../../../assets/placeholder-sc1/units/firebat/voice/en/repeat-03.mp3'
import repeat04 from '../../../assets/placeholder-sc1/units/firebat/voice/en/repeat-04.mp3'
import move01 from '../../../assets/placeholder-sc1/units/firebat/voice/en/move-01.mp3'
import move02 from '../../../assets/placeholder-sc1/units/firebat/voice/en/move-02.mp3'
import move03 from '../../../assets/placeholder-sc1/units/firebat/voice/en/move-03.mp3'
import attack01 from '../../../assets/placeholder-sc1/units/firebat/voice/en/attack-01.mp3'
import skillPeak01 from '../../../assets/placeholder-sc1/units/firebat/voice/en/skillPeak-01.mp3'
import skillExhausted01 from '../../../assets/placeholder-sc1/units/firebat/voice/en/skillExhausted-01.mp3'
import skillReady01 from '../../../assets/placeholder-sc1/units/firebat/voice/en/skillReady-01.mp3'
import death01 from '../../../assets/placeholder-sc1/units/firebat/voice/en/death-01.mp3'
import death02 from '../../../assets/placeholder-sc1/units/firebat/voice/en/death-02.mp3'
import burnt01 from '../../../assets/placeholder-sc1/units/firebat/voice/en/burnt-01.mp3'
import type {VoiceSet} from './bank.ts'

export const placeholderSc1Firebat = {
  ready: [ready01],
  select: [select01, select02, select03, select04],
  repeat: [repeat01, repeat02, repeat03, repeat04],
  move: [move01, move02, move03],
  stop: [move01],
  hold: [select02],
  attack: [attack01, select03, move03],
  skillStart: [attack01, select04],
  skillPeak: [skillPeak01],
  skillExhausted: [skillExhausted01],
  skillReady: [skillReady01],
  death: [death01, death02],
  burnt: [burnt01],
  exploded: [death02],
} satisfies VoiceSet
