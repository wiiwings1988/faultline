// PLACEHOLDER_SC2. All three actors are private to the command room.
import {createArmory} from './raynor.mjs'
import {createQueenRoom} from './kerrigan.mjs'
import {createArtanisRoom} from './artanis.mjs'

export const factions={
  terran:  {unit:'吉姆·雷诺',createRoom:createArmory},
  zerg:    {unit:'凯瑞甘',createRoom:createQueenRoom},
  protoss: {unit:'阿塔尼斯',createRoom:createArtanisRoom},
}
