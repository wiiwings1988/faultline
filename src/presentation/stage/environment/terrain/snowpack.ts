import type {EnvironmentSettings} from '../state.ts'
import {saturate} from './surface.ts'

type SnowSettings=Pick<EnvironmentSettings,'weather'|'intensity'|'snowDepth'>
const fullPack=22.5,thawSeconds=40

// Integral of the Weather-02 flux. Fresh cover and the filling of tracks
// use the same snowfall, independent of frame rate or simulation speed.
const flux=(t:number)=>t+(.39/.45)*(1-Math.cos(.45*t))+(.14/1.2)*Math.sin(1.2*t)
export function snowfall(from:number,to:number,intensity:number):number{
  return Math.max(0,flux(to)-flux(from))*saturate(intensity)
}

// Presentation-only snow storage. The GM thickness multiplier never
// changes the amount already deposited, even when previewing zero depth.
export class Snowpack {
  private lastTime:number|null=null
  private amount=0
  reset(){this.lastTime=null;this.amount=0}

  update(time:number,{weather,intensity,snowDepth}:SnowSettings):number{
    if(this.lastTime!==null&&time<this.lastTime)this.reset()
    const before=this.lastTime??time
    this.lastTime=time
    if(weather==='snow'&&intensity>0){
      this.amount=Math.min(1,this.amount+snowfall(before,time,intensity)/fullPack)
    }else{
      this.amount=Math.max(0,this.amount-(time-before)/thawSeconds)
    }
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
