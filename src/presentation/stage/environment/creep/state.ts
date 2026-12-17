/** Presentation state for the fixed material coverage. No unit attributes. */
export class CreepState {
  time=0
  enabled=false
  weather='clear'
  intensity=0
  update(time:number,settings:{creep:boolean,weather:string,intensity:number}){
    this.time=Math.max(0,time);this.enabled=settings.creep;this.weather=settings.weather;this.intensity=settings.intensity
    return {time:this.time,colonized:this.enabled?.90:0,vigor:1,rain:this.weather==='rain'?this.intensity:0,snow:this.weather==='snow'?this.intensity:0}
  }
  reset(){this.time=0}
}
