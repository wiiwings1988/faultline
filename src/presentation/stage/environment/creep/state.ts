import type {BlendedWeather} from '../weather-blend.ts'

/** Presentation state for the fixed material coverage. No unit attributes. */
export class CreepState {
  time=0
  enabled=false
  weather='clear'
  intensity=0
  private lastFall=-Infinity
  private patchSnow=0
  update(time:number,settings:{creep:boolean,weather:string,intensity:number,weatherBlend?:BlendedWeather}){
    if(time<this.time)this.reset()
    this.time=Math.max(0,time);this.enabled=settings.creep;this.weather=settings.weather;this.intensity=settings.intensity
    const blend=settings.weatherBlend
    const snowFall=blend?blend.snow:(this.weather==='snow'?this.intensity:0)
    const rainFall=blend?Math.max(blend.rain,blend.surfaceWet*.38):(this.weather==='rain'?this.intensity:0)
    if(snowFall>0.02){
      this.lastFall=this.time
      this.patchSnow=snowFall
    }
    // The living surface clears each attached flake on its existing short
    // melt cycle. Do not spawn fresh patches after the snowfall ends.
    const sinceFall=Math.min(5.35,this.time-this.lastFall)
    return {time:this.time,colonized:this.enabled?.90:0,vigor:1,rain:rainFall,
      snow:sinceFall<5.35?this.patchSnow:0,sinceFall}
  }
  reset(){this.time=0;this.lastFall=-Infinity;this.patchSnow=0}
}
