import {v19UiArt} from './v19-art.ts'
import type {RaceId} from '../types.ts'

/** Unified V19 die-cast metallic relief emblems shared across lobby seats, multiplayer, loading overlay and score crown. */
export const raceCrests: Readonly<Record<RaceId,string>> = {
  wc_human:v19UiArt.crestWcHuman,
  wc_orc:v19UiArt.crestWcOrc,
  wc_undead:v19UiArt.crestWcUndead,
  wc_nightelf:v19UiArt.crestWcNightelf,
  terran:v19UiArt.crestTerran,
  zerg:v19UiArt.crestZerg,
  protoss:v19UiArt.crestProtoss,
}
