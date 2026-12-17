import {W,H,rocks,hasRelief,stormRegion} from '../../../domain/shared.ts'
import {EnvironmentState} from './state.ts'
export {Lighting} from './lighting.mjs'
import {coastalSurfaceSampling} from './coastal/materials.mjs'
export {coastalSurfaceSampling}
import {Terrain} from './terrain/index.mjs'
import {Snowpack} from './terrain/snowpack.ts'
import {mineralWetSampling} from './terrain/materials.mjs'
import {PuddleState,setFilmDrift} from './wet-film.mjs'
import {WindField} from './weather/wind-field.mjs'
import {Weather} from './weather/index.mjs'
import {Vegetation} from './vegetation/index.mjs'
import {Creep} from './creep/index.mjs'
import {CoastalTerrain} from './coastal/index.mjs'
import {StormTerrain} from './storm/index.mjs'
export {stormSurfaceSampling} from './storm/ground.mjs'

/** Composes visual scene components. It never owns the match or its rules. */
export class Environment {
  state=new EnvironmentState()
  puddles=new PuddleState()
  snowpack=new Snowpack()
  time=0
  map='training'
  constructor(root,{scene=root}={}){
    this.scene=scene;this.root=root
    this.terrain=new Terrain(root,{width:W,height:H,rocks})
    this.wind=new WindField()
    this.coastal=new CoastalTerrain(root,{wind:this.wind})
    this.weather=this.localWeather=new Weather(root,this.wind,{width:W,height:H,sourceScene:scene,
      wetSurface:{sampling:mineralWetSampling+coastalSurfaceSampling,uniforms:this.coastal.materials.uniforms,
        mask:'coastalSurface>.5?coastalWetMask(p.xz):standingWater*mineralPuddle(p.xz)'}})
    this.vegetation=new Vegetation(root,this.wind,{width:W,height:H,rocks})
    this.creep=new Creep(root,this.terrain)
    this.select()
  }
  async load(){await Promise.all([this.terrain.ready,this.coastal.ready,this.creep.load()])}
  get surface(){return hasRelief(this.map)?this.storm:this.map==='coastal'?this.coastal:this.terrain}
  setMap(map){
    const region=hasRelief(map)?stormRegion(map):undefined
    if(this.map===map&&this.storm?.ground.region===region)return
    if(region&&this.storm?.ground.region!==region){
      const old=this.storm
      this.storm=new StormTerrain(this.root,{wind:this.wind,coastal:this.coastal,scene:this.scene,map})
      old?.dispose()
    }
    this.weather.root.visible=false
    this.map=map
    this.weather=region?this.storm.weather:this.localWeather
    this.localWeather.setSurface(map==='coastal'?this.coastal.shoreMask:null,this.coastal.seaLevel)
    this.reset()
    this.select()
  }
  select(){
    const settings=this.state.snapshot(),formal=settings.scene==='terrain'
    const training=this.map==='training'
    this.root.visible=formal
    this.terrain.root.visible=formal&&training
    this.coastal.root.visible=formal&&this.map==='coastal'
    if(this.storm){
      this.storm.root.visible=formal&&hasRelief(this.map)
      this.storm.vegetationRoot.visible=settings.vegetation
    }
    this.weather.root.visible=formal&&settings.weatherVisible
    this.vegetation.root.visible=formal&&training&&settings.vegetation
    this.coastal.vegetationRoot.visible=settings.vegetation
    this.creep.root.visible=formal&&training&&settings.creep
  }
  configure(patch){
    const before=this.state.snapshot(),settings=this.state.configure(patch)
    if(before.scene!==settings.scene||before.weather!==settings.weather)this.weather.reset()
    this.wind.configure(settings)
    this.select();return settings
  }
  accept(frame,time){if(frame.tick===0)this.reset();if(this.state.snapshot().scene==='terrain')this.weather.accept(frame,time)}
  update(time,poses,camera){
    this.time=time
    const settings=this.state.snapshot(),formal=settings.scene==='terrain'
    const water=this.puddles.update(time,settings)
    // Integrate continuously. Quantise only the visual height so that
    // rebuilding a large snow mesh is independent of the render rate.
    const depth=this.snowpack.update(time,settings)
    const surfaceSettings={...settings,snowCover:Math.round(depth*240)/240}
    this.wind.configure(settings)
    if(formal){
      const uniforms=this.composition()??this.terrain.materials.uniforms
      uniforms.standingWater.value=water
      // The local rain contact shader shares its uniforms with the bay,
      // including while the active ground is the training mineral field.
      if(this.map==='training')this.coastal.materials.uniforms.standingWater.value=water
      this.surface.update(time,surfaceSettings,poses,camera)
      this.weather.update(time,settings,camera)
      if(water>0||settings.weather==='rain')setFilmDrift(uniforms,settings,this.wind.sample(time).travel)
      if(this.map==='training'){this.vegetation.update(time,settings);this.creep.update(time,surfaceSettings,poses)}
    }
  }
  get flash(){return this.root.visible&&this.weather.root.visible?this.weather.flash:0}
  composition(){
    if(!this.root.visible)return null
    return hasRelief(this.map)?this.storm.uniforms:this.map==='coastal'?this.coastal.materials.uniforms:null
  }
  puddleCasters(){
    const bay=this.coastal
    if(this.map!=='coastal'||!this.root.visible||!bay.pools.visible)return null
    return [bay.rocks,bay.decor,bay.vegetationRoot]
  }
  get revision(){return this.state.revision}
  // The grid hides terrain and weather geometry, not the air moving unit FX.
  // Only the terrain view accepts local blast events. Switching resets them.
  windAt(x,z,time=this.time){return this.wind.sample(time,[x,z])}
  get snowActive(){return this.root.visible&&(this.snowpack.covered||this.state.snapshot().weather==='snow')}
  snowTop(x,z,radius){
    const height=this.surface.snow.state.selectionHeight?.(x,z,radius)??0
    return height+(this.map==='training'?this.creep.ringClearance(x,z,radius):0)
  }
  surfaceHeightAt(x,z){return this.root.visible||hasRelief(this.map)?this.surface.surfaceHeightAt(x,z):0}
  requiresDepth(){return this.root.visible&&this.weather.root.visible&&this.weather.volume.mesh.visible&&this.weather.intensity>0}
  withOpaqueScene(draw){const visible=this.weather.root.visible;this.weather.root.visible=false;try{return draw()}finally{this.weather.root.visible=visible}}
  setDepth(texture,width,height){this.weather.setDepth(texture,width,height)}
  reset(){this.snowpack.reset();this.puddles.reset();this.wind.reset();this.weather.reset();this.terrain.reset();this.coastal.reset();this.storm?.reset();this.creep.reset();this.time=0}
  snapshot(){
    const vegetation=this.map==='training'?this.vegetation.root:this.surface.vegetationRoot
    return {...this.state.snapshot(),map:this.map,revision:this.state.revision,diagnostics:{
      map:this.map,time:this.time,windEvents:this.wind.events.length,snowTracks:this.surface.snow.state.marks.length,
      weather:this.weather.stats(),vegetation:hasRelief(this.map)?this.storm.stats():this.vegetation.stats(),
      creep:this.creep.diagnostics(),coastal:this.map==='coastal'?this.coastal.stats():undefined,
      visibility:{terrain:this.root.visible&&this.surface.root.visible,weather:this.root.visible&&this.weather.root.visible,
        vegetation:this.root.visible&&vegetation.visible,creep:this.root.visible&&this.creep.root.visible}
    }}
  }
  dispose(){
    if(this.disposed)return;this.disposed=true
    this.storm?.dispose();this.terrain.dispose();this.coastal.dispose();this.localWeather.dispose();this.vegetation.dispose();this.creep.dispose();this.root.removeFromParent()
  }
}
