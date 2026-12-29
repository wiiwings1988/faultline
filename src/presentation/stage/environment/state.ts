import {isDaytimePreset,type BattleWeather,type DaytimePreset,type WeatherKind} from '../../../domain/shared.ts'
export type {WeatherKind}

/** Visual configuration only. No gameplay attributes or hidden match state. */
export type EnvironmentScene='whitebox'|'terrain'
export type DaytimeMode='follow'|DaytimePreset
export type EnvironmentSettings={
  scene:EnvironmentScene,daytime:DaytimeMode,weather:WeatherKind,intensity:number,snowDepth:number,windStrength:number,
  windDirection:number,thunder:number,creep:boolean,weatherVisible:boolean,vegetation:boolean
}
const clamp=(n:number,a:number,b:number)=>Math.max(a,Math.min(b,n))
export class EnvironmentState {
  static readonly defaultWeather=Object.freeze({weather:'clear',intensity:.75,snowDepth:1,windStrength:.75,windDirection:-18,thunder:0} as const)
  private value:EnvironmentSettings={scene:'whitebox',daytime:'follow',...EnvironmentState.defaultWeather,creep:false,weatherVisible:true,vegetation:true}
  revision=0
  follow({kind,intensity,windDirection,windStrength,thunder}:BattleWeather):Readonly<EnvironmentSettings>{
    return this.configure({weather:kind,intensity,windDirection,windStrength,thunder,snowDepth:1})
  }
  configure(patch:Partial<EnvironmentSettings>):Readonly<EnvironmentSettings>{
    const next={...this.value}
    if(patch.scene!==undefined){if(!['whitebox','terrain'].includes(patch.scene))throw Error('Unknown environment scene');next.scene=patch.scene}
    if(patch.daytime!==undefined){if(patch.daytime!=='follow'&&!isDaytimePreset(patch.daytime))throw Error('Unknown daytime mode');next.daytime=patch.daytime}
    if(patch.weather!==undefined){if(!['clear','rain','snow','sand','wind'].includes(patch.weather))throw Error('Unknown weather');next.weather=patch.weather}
    for(const [key,a,b] of [['intensity',0,1],['snowDepth',0,1.5],['windStrength',0,3],['windDirection',-180,180],['thunder',0,1]] as const){
      const v=patch[key];if(v!==undefined){if(!Number.isFinite(v))throw Error('Invalid environment number');next[key]=clamp(v,a,b)}
    }
    if(patch.creep!==undefined)next.creep=!!patch.creep
    if(patch.weatherVisible!==undefined)next.weatherVisible=!!patch.weatherVisible
    if(patch.vegetation!==undefined)next.vegetation=!!patch.vegetation
    if(Object.keys(next).some(key=>next[key as keyof EnvironmentSettings]!==this.value[key as keyof EnvironmentSettings])){this.value=next;this.revision++}
    return this.snapshot()
  }
  snapshot():Readonly<EnvironmentSettings>{return {...this.value}}
}
