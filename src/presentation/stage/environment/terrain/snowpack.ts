import type {EnvironmentSettings} from '../state.ts'
import {advanceSnowCover, snowfall} from '../../../../domain/shared.ts'
export {snowfall}

type SnowSettings=Pick<EnvironmentSettings,'weather'|'intensity'|'snowDepth'>

// A late join or return from a GM preview restores authoritative snow immediately.
// Standalone previews still integrate their own visual snow on the match clock.
export class Snowpack {
  private lastTime:number|null=null
  private amount=0
  reset(){this.lastTime=null;this.amount=0}

  update(time:number,{weather,intensity,snowDepth}:SnowSettings,matchCover?:number):number{
    if(this.lastTime!==null&&time<this.lastTime)this.reset()
    const before=this.lastTime??time
    this.lastTime=time
    this.amount=matchCover??advanceSnowCover(this.amount,before,time,weather==='snow'?intensity:0)
    return this.amount*snowDepth
  }

  get covered(){return this.amount>0}
  get level(){return this.amount}
}

// Isolated component previews that don't supply a match clock still use
// their configured static depth. In play, zero is a valid bare surface.
export function groundSnow(settings:{weather?:string,snowDepth?:number,snowCover?:number}):number{
  return settings.snowCover??(settings.weather==='snow'?(settings.snowDepth??1):0)
}
