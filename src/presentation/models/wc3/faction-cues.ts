// Local-only field and UI cues. Keep ownership separate from the room rules:
// the builder's faction owns the site, the viewer owns the adviser.
import type {FX} from '../../../domain/shared.ts'
import {wc3FactionCues, wc3VoicePacks} from './assets.ts'

const work:Readonly<Record<string,string>>={
  wc_build_start:'place',wc_build_loop:'build',wc_build_end:'complete',
  wc_build_cancel:'cancel',wc_upgrade:'upgrade',wc_repair:'build',
  wc_wood:'wood',wc_gold:'gold',level_up:'levelUp',jump:'teleport',heal:'heal',
}
export function factionCue(race:string,phase:string){
  const row=wc3FactionCues?.[race]
  if(!row)return
  const key=row[phase] ?? (phase==='select'?row.buildingSelect:undefined)
  return key?'wc3:'+key:undefined
}
export function workCue(f:FX,unit?:string){
  const race=f.wcRace
  if(!race || (f.type!=='mine' && f.type!=='ready'))return
  if(f.style)return factionCue(race,work[f.style])
  // UnitVoices already has a dedicated ready line for most units.
  if(unit && f.readyUnitId!=null && !wc3VoicePacks[unit])return factionCue(race,'ready')
}
