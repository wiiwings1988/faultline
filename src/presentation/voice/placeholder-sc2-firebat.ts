// PLACEHOLDER_SC2: Temporary development voice adapter for Firebat.
// Replace with original assets/units/firebat/07/voice/zh-CN/ clips before release.
import ready01 from '../../../assets/placeholder-sc2/units/firebat/voice/zh/ready-01.mp3'
import select01 from '../../../assets/placeholder-sc2/units/firebat/voice/zh/select-01.mp3'
import select02 from '../../../assets/placeholder-sc2/units/firebat/voice/zh/select-02.mp3'
import select03 from '../../../assets/placeholder-sc2/units/firebat/voice/zh/select-03.mp3'
import select04 from '../../../assets/placeholder-sc2/units/firebat/voice/zh/select-04.mp3'
import repeat01 from '../../../assets/placeholder-sc2/units/firebat/voice/zh/repeat-01.mp3'
import repeat02 from '../../../assets/placeholder-sc2/units/firebat/voice/zh/repeat-02.mp3'
import move01 from '../../../assets/placeholder-sc2/units/firebat/voice/zh/move-01.mp3'
import move02 from '../../../assets/placeholder-sc2/units/firebat/voice/zh/move-02.mp3'
import move03 from '../../../assets/placeholder-sc2/units/firebat/voice/zh/move-03.mp3'
import move04 from '../../../assets/placeholder-sc2/units/firebat/voice/zh/move-04.mp3'
import hold01 from '../../../assets/placeholder-sc2/units/firebat/voice/zh/hold-01.mp3'
import attack01 from '../../../assets/placeholder-sc2/units/firebat/voice/zh/attack-01.mp3'
import attack02 from '../../../assets/placeholder-sc2/units/firebat/voice/zh/attack-02.mp3'
import attack03 from '../../../assets/placeholder-sc2/units/firebat/voice/zh/attack-03.mp3'
import attack04 from '../../../assets/placeholder-sc2/units/firebat/voice/zh/attack-04.mp3'
import skillStart01 from '../../../assets/placeholder-sc2/units/firebat/voice/zh/skillStart-01.mp3'
import skillStart02 from '../../../assets/placeholder-sc2/units/firebat/voice/zh/skillStart-02.mp3'
import skillStart03 from '../../../assets/placeholder-sc2/units/firebat/voice/zh/skillStart-03.mp3'
import skillPeak01 from '../../../assets/placeholder-sc2/units/firebat/voice/zh/skillPeak-01.mp3'
import skillExhausted01 from '../../../assets/placeholder-sc2/units/firebat/voice/zh/skillExhausted-01.mp3'
import skillReady01 from '../../../assets/placeholder-sc2/units/firebat/voice/zh/skillReady-01.mp3'
import death01 from '../../../assets/placeholder-sc2/units/firebat/voice/zh/death-01.mp3'
import death02 from '../../../assets/placeholder-sc2/units/firebat/voice/zh/death-02.mp3'
import burnt01 from '../../../assets/placeholder-sc2/units/firebat/voice/zh/burnt-01.mp3'
import burnt02 from '../../../assets/placeholder-sc2/units/firebat/voice/zh/burnt-02.mp3'
import exploded01 from '../../../assets/placeholder-sc2/units/firebat/voice/zh/exploded-01.mp3'
import type {VoiceSet} from './bank.ts'

export const placeholderSc2Firebat = {
  ready: [ready01],
  select: [select01, select02, select03, select04],
  repeat: [repeat01, repeat02],
  move: [move01, move02, move03, move04],
  stop: [select02],
  hold: [hold01],
  attack: [attack01, attack02, attack03, attack04],
  skillStart: [skillStart01, skillStart02, skillStart03],
  skillPeak: [skillPeak01],
  skillExhausted: [skillExhausted01],
  skillReady: [skillReady01],
  death: [death01, death02],
  burnt: [burnt01, burnt02],
  exploded: [exploded01],
} satisfies VoiceSet
