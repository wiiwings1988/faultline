// Local-only field and UI cues. Keep ownership separate from the room rules:
// the builder's faction owns the site, the viewer owns the adviser.
import type {FX,Sc2Race} from '../../../domain/shared.ts'
import type {Feedback} from '../../../application/contracts.ts'
import {wc3FactionCues, wc3VoicePacks} from './assets.ts'

const work:Readonly<Record<string,string>>={
  wc_build_start:'place',wc_build_loop:'build',wc_build_end:'complete',
  wc_build_cancel:'cancel',wc_upgrade_cancel:'uiCancel',wc_upgrade:'upgrade',wc_repair:'repair',
  wc_wood:'wood',wc_gold:'gold',level_up:'levelUp',
}
export function factionCue(race:string,phase:string){
  const row=wc3FactionCues?.[race]
  if(!row)return
  const key=row[phase]
  return key?'wc3:'+key:undefined
}
export function workCue(f:FX,unit?:string){
  const race=f.wcRace
  if(!race || (f.type!=='mine' && f.type!=='ready'))return
  if(f.style)return factionCue(race,work[f.style])
  // UnitVoices already has a dedicated ready line for most units.
  if(unit && f.readyUnitId!=null && !wc3VoicePacks[unit])return factionCue(race,'ready')
}

// Keep generic menus and SC-controlled units on their original buses.
// The faction sound is chosen from the object when possible. The player
// race is used only for alerts and interface feedback with no emitter.
const uiRole:Readonly<Record<string,string>>={
  error:'error',uiCmd:'click',uiAction:'click',uiClose:'uiCancel',uiChat:'chat',
  uiMinimap:'ping',tacticalPing:'ping',uiGroup:'select',uiIdleWorker:'select',
  click:'click',start:'click',
}
export function withFactionFeedback(sound:Feedback,race:()=>Sc2Race):Feedback{
  return {
    play(name,pan){
      if(name.startsWith('wc-faction:')){
        const [,owner,role]=name.split(':')
        const cue=factionCue(owner,role)
        if(cue)sound.play(cue,pan)
        return
      }
      const faction=race()
      const role=uiRole[name]
      const mapped=role && faction.startsWith('wc_') ? factionCue(faction,role) : undefined
      sound.play(mapped??name,pan)
    },
    mute(value){sound.mute(value)},
    advisor(faction,language,key){sound.advisor?.(faction,language,key)},
  }
}
