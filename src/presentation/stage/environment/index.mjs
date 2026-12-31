import * as T from 'three'
import {uniform} from 'three/tsl'
import {W,H,rocks,hasRelief,stormRegion} from '../../../domain/shared.ts'
import {EnvironmentState} from './state.ts'
import {WeatherBlend} from './weather-blend.ts'
export {Lighting} from './lighting.mjs'
export {fieldDaylight} from './daylight.mjs'
import {coastalSurfaceSampling,createCoastalSourceMaps} from './coastal/materials.mjs'
export {coastalSurfaceSampling}
import {Terrain} from './terrain/index.mjs'
import {Snowpack} from './terrain/snowpack.ts'
import {mineralWetSampling} from './terrain/materials.mjs'
import {PuddleState,setFilmDrift,filmUniforms} from './wet-film.mjs'
import {WindField} from './weather/wind-field.mjs'
import {Weather} from './weather/index.mjs'
import {Vegetation} from './vegetation/index.mjs'
import {loadCreepImages} from './creep/sc2-material.mjs'
import {LiveCreep} from './creep/live-creep.mjs'
import {Blight} from './blight.mjs'
import {CoastalTerrain} from './coastal/index.mjs'
import {StormTerrain} from './storm/index.mjs'
import {BelShirSurface} from './belshir/index.mjs'
import {TerrainLab} from './terrain-lab.mjs'
import {AtlasAssets} from './atlas-assets.mjs'
import {MapThemes} from './map-themes.mjs'
import {daylightDirection} from './daylight.mjs'
import {IndirectLighting} from './indirect-lighting.mjs'
import {Aftermath} from './aftermath.mjs'
import {originalInfo} from './source-layout.mjs'
import {BIOMES,isAtlasStyle} from './atlas-biomes.mjs'
import {ensureRacialEmblemAtlas,getRacialEmblemTexture} from './racial-banners.mjs'
export {BIOMES,isAtlasStyle}
export {AtlasAssets}
export {industrialSets} from './industrial-assemblies.mjs'
export {createNightFilm} from './night-shift/film.mjs'
export {rainAir} from './storm/rain-air.mjs'
export {horizonAO,resolveHorizonAO} from './horizon-ao.mjs'
export {createIndirectUniforms,syncIndirectUniforms,applyIndirectLighting} from './indirect-material.mjs'
export {previewDecoration} from './aftermath.mjs'
export {aftermathItems} from './aftermath-items.mjs'
export {stormSurfaceSampling} from './storm/ground.mjs'
export {createWetSurfaceSamplingTsl} from './wet-surface-tsl.mjs'
export {STAGE_LIGHT_UNIFORMS} from './tsl-material.mjs'
export {EnvironmentState,WindField,LiveCreep,WeatherBlend,Blight,loadCreepImages}
export {getWarcraftScenery,prepareWarcraftScenery} from './warcraft-scenery.mjs'

const EMPTY_POSES=[]

/** Composes visual scene components. It never owns the match or its rules. */
export class Environment {
  state=new EnvironmentState()
  weatherBlend=new WeatherBlend()
  matchConditions=undefined
  puddles=new PuddleState()
  snowpack=new Snowpack()
  time=0
  map='training'
  original=originalInfo('training')
  following=false
  liveCreepVisible=true
  liveRevision=0
  isSc2Match=false
  lastFrame=null
  terrain=null
  coastal=null
  localWeather=null
  weather=null
  vegetation=null
  storm=null
  belShir=null
  qualityProfile=null
  #userVegetationOverride=false
  constructor(root,{scene=root,map='training',schedule}={}){
    this.indirect=new IndirectLighting(schedule,()=>{this.liveRevision++})
    this.scene=scene;this.root=root
    this.wind=new WindField()
    this.sharedCoastalMaps=createCoastalSourceMaps()
    this.localWetUniforms={
      ...filmUniforms(),
      noiseMap:this.sharedCoastalMaps.uniforms.noiseMap,
      coastalMapSize:uniform(new T.Vector2(W,H)),
      terrainTime:uniform(0),
      terrainWet:uniform(0),
      coastalSnow:uniform(0),
    }
    this.liveCreep=new LiveCreep(scene)
    this.blight=new Blight(scene)
    this.map=''
    this.setMap(map)
  }
  #ensureLocalWeather(){
    if(this.localWeather)return this.localWeather
    this.localWeather=new Weather(this.root,this.wind,{width:W,height:H,sourceScene:this.scene,
      wetSurface:{sampling:mineralWetSampling+coastalSurfaceSampling,uniforms:this.localWetUniforms,
        mask:'coastalSurface>.5?coastalWetMask(p.xz):standingWater*mineralPuddle(p.xz)'}})
    if(this.qualityProfile)this.localWeather.setQualityProfile(this.qualityProfile)
    return this.localWeather
  }
  setQualityProfile(profile){
    if(!profile)return
    const prevTracks=this.qualityProfile?.snowTracks!==false
    this.qualityProfile=profile
    this.localWeather?.setQualityProfile?.(profile)
    this.storm?.weather?.setQualityProfile?.(profile)
    this.weather?.setQualityProfile?.(profile)
    if(prevTracks&&profile.snowTracks===false){
      this.storm?.snow?.reset?.()
    }
    this.liveRevision++
    this.select()
  }
  #syncBanners(frame=this.lastFrame){
    this.storm?.props?.syncBanners?.(frame)
    this.coastal?.plants?.syncBanners?.(frame)
    this.vegetation?.syncBanners?.(frame)
  }
  #ensureTraining(){
    if(!this.terrain){
      this.terrain=new Terrain(this.root,{width:W,height:H,rocks})
      this.vegetation=new Vegetation(this.root,this.wind,{width:W,height:H,rocks})
      this.liveCreep.coverFoliage(this.vegetation.material,{rootAttr:'anchor',kindAttr:'vegetationKind'})
      this.blight.coverFoliage(this.vegetation.material,{rootAttr:'anchor',kindAttr:'vegetationKind'})
      this.#syncBanners()
    }
    this.#ensureLocalWeather()
    return this.terrain
  }
  #ensureCoastal(){
    if(!this.coastal){
      this.coastal=new CoastalTerrain(this.root,{wind:this.wind,sharedMaps:this.sharedCoastalMaps})
      this.liveCreep.coverLandingPad(this.coastal.padMaterial)
      this.liveCreep.coverFoliage(this.coastal.plants.material,{rootAttr:'shoreAnchor',kindAttr:'shoreKind'})
      this.blight.coverFoliage(this.coastal.plants.material,{rootAttr:'shoreAnchor',kindAttr:'shoreKind'})
      const cu=this.coastal.materials.uniforms
      this.localWetUniforms.apronMap=cu.apronMap
      this.localWetUniforms.coastalLayout=cu.coastalLayout
      this.localWetUniforms.bayDepth=cu.bayDepth
      this.#syncBanners()
    }
    this.#ensureLocalWeather()
    return this.coastal
  }
  async load({loadGltf,modelScale,order}={}){
    const jobs=[this.sharedCoastalMaps.ready,ensureRacialEmblemAtlas()]
    if(loadGltf&&!this.aftermath){
      const layer=this.aftermath=new Aftermath(this.root,this.wind,order)
      jobs.push(layer.load(loadGltf,modelScale).catch(error=>{
        if(!this.disposed){
          layer.dispose()
          this.aftermath=null
          console.error('战争遗迹加载失败，保留原有地貌',error)
        }
      }))
    }
    if(this.terrain)jobs.push(this.terrain.ready)
    if(this.coastal)jobs.push(this.coastal.ready)
    jobs.push(this.liveCreep.load().then(()=>{this.liveRevision++}))
    await Promise.all(jobs)
  }
  async prepareTerrainLab(loader){
    if(this.lab)return
    const lab=await TerrainLab.load(loader,new AtlasAssets(loader))
    if(this.disposed){lab.dispose();throw Error('战场已关闭。')}
    this.lab=lab
  }
  async setStyle(choice,loader,preparation){
    const follow=choice==='original'
    const style=follow?this.original.style:choice==='terrain'?null:choice
    if(this.map==='lab'||(!follow&&!isAtlasStyle(choice)&&!['road','tree','terrain'].includes(choice)))throw Error('请选择当前地图支持的风貌。')
    const request=++this.styleRequest
    if(follow&&this.belShir){
      this.themes?.set(null)
      this.aftermath?.clear()
      this.following=true
      this.liveRevision++
      this.configure({scene:'terrain'},true)
      return
    }
    const themes=style||preparation?(this.themes??=new MapThemes(this)):this.themes
    let prepared
    try{
      const check=()=>{
        if(this.disposed||this.themes!==themes||request!==this.styleRequest)throw Error('场景已改变，请重新选择风貌。')
      }
      const yieldFrame=preparation?async()=>{
        await preparation.yieldFrame()
        check()
      }:null
      if(style){
        await themes.prepare(style,loader,follow?this.original.art:null,yieldFrame,preparation?.shouldYield)
        if(preparation)await themes.warm(style,follow,preparation.compile,preparation.uploadTexture,yieldFrame,
          this.viewCamera?.bounds?.(),preparation.shouldYield)
      }
      if(preparation){
        check()
        prepared=await themes.stageWindow(style,follow&&!!style,this.aftermath,
          ()=>this.viewCamera?.bounds?.()??this.storm?.props.lastView,yieldFrame,preparation.shouldYield)
      }
      check()
      themes?.set(style,follow&&!!style,prepared)
      this.following=follow
      this.liveRevision++
      this.configure({scene:'terrain'},true)
      // Relic packs can finish loading during preparation. Never install
      // geometry built without the now-known exclusion footprints.
      if(prepared&&(prepared.arrangement||!this.aftermath?.ready)){
        this.aftermath?.arrange(this,prepared.arrangement)
        this.storm.props.installWindow(prepared.window)
      }
    }finally{
      // On cancellation release only detached buffers. A successful
      // install transfers their ownership and empties this staging map.
      prepared?.window.dispose()
      prepared?.arrangement?.dispose()
      prepared?.fit?.disposePending()
    }
  }
  styleRequest=0
  styleLandmark(center){return this.themes?.landmark(center)}
  foundryFocus(){return this.themes?.active?.foundry?.focus}
  catalogLocations(){
    if(!this.root.visible)return
    if(this.map==='lab')return this.lab.catalogLocations()
    const base=this.themes?.catalogLocations()
    return this.aftermath?.catalog(base)??base
  }
  factoryFocus(){return this.map==='lab'?this.lab.factoryFocus:null}
  get surface(){return hasRelief(this.map)?this.storm:this.map==='coastal'?this.#ensureCoastal():this.#ensureTraining()}
  setMap(map){
    const region=hasRelief(map)?stormRegion(map):undefined
    if(this.map===map&&(!region||this.storm?.ground.region===region))return
    this.styleRequest++
    this.indirect.clear()
    this.original=region?.belShir?{name:'贝尔石 · 丛林欢迎你'}:originalInfo(map,region)
    this.belShir?.dispose()
    this.belShir=null
    this.aftermath?.clear()
    this.following=false
    this.themes?.dispose()
    this.themes=null
    if(this.map==='lab'&&map!=='lab'){
      this.lab?.dispose()
      this.lab=null
      this.storm?.dispose()
      this.storm=null
    }
    if(region&&this.storm?.ground.region!==region){
      const old=this.storm
      const stormCoastalProxy=this.coastal??{materials:{uniforms:this.sharedCoastalMaps.uniforms}}
      this.storm=new StormTerrain(this.root,{wind:this.wind,coastal:stormCoastalProxy,scene:this.scene,map})
      this.liveCreep.coverLandingPad(this.storm.metal)
      this.liveCreep.coverFoliage(this.storm.props.mats.low.colour,{rootAttr:'plantRoot'})
      this.blight.coverFoliage(this.storm.props.mats.low.colour,{rootAttr:'plantRoot'})
      this.liveCreep.coverFoliage(this.storm.props.mats.high.colour,{rootAttr:'plantRoot'})
      this.blight.coverFoliage(this.storm.props.mats.high.colour,{rootAttr:'plantRoot'})
      this.#syncBanners()
      if(map==='lab'&&this.lab)this.lab.attach(this.storm)
      old?.dispose()
    }else if(map==='coastal'){
      this.#ensureCoastal()
    }else if(!region){
      this.#ensureTraining()
    }
    if(this.weather)this.weather.root.visible=false
    this.map=map
    if(region?.belShir){
      this.belShir=new BelShirSurface(this.root,region.belShir,this.storm.ground)
      this.following=true
    }
    this.liveCreep.setMap(map)
    this.weather=region?this.storm.weather:this.#ensureLocalWeather()
    if(this.qualityProfile)this.weather?.setQualityProfile?.(this.qualityProfile)
    if(!region){
      this.localWeather.setSurface(map==='coastal'?this.coastal.shoreMask:null,this.coastal?.seaLevel??-60)
    }
    this.reset()
    this.select()
  }
  select(){
    const settings=this.state.snapshot(),formal=settings.scene==='terrain'
    const style=this.themes?.style
    const vegAllowed=this.#userVegetationOverride?settings.vegetation:(settings.vegetation&&(this.qualityProfile?.vegetation??true))
    const plants=vegAllowed&&(style!=='road'||this.map==='storm')&&(!isAtlasStyle(style)||BIOMES[style].plants===true)
    this.themes?.showPlants(vegAllowed)
    if(formal&&this.map!=='lab')this.indirect.request(this,vegAllowed)
    else this.indirect.suspend()
    const training=this.map==='training'
    this.root.visible=formal
    if(this.terrain)this.terrain.root.visible=formal&&training
    if(this.coastal){
      this.coastal.root.visible=formal&&this.map==='coastal'
      this.coastal.vegetationRoot.visible=plants
    }
    const native=!!this.belShir&&this.following
    if(this.belShir){
      this.belShir.root.visible=formal&&native
      this.belShir.plants.visible=vegAllowed
      const shore=native?this.belShir.charts.shore:this.storm.ground.shoreMask
      if(this.weather.relief!==shore)this.weather.setRelief(shore,this.storm.seaLevel,native)
    }
    if(this.storm){
      this.storm.root.visible=formal&&hasRelief(this.map)&&!native
      this.storm.selectSiteLights(this.map==='storm',formal)
      // In roster matches the actor layer owns both open and occupied vents.
      // Keep the survey markers only in scenarios without resource actors.
      this.storm.wells?.setVisible(!this.isSc2Match)
      this.storm.vegetationRoot.visible=plants
      if(this.map==='lab'&&this.lab){
        this.lab.show(vegAllowed)
        this.storm.props.root.visible=this.lab.settings.labDecor
      }
    }
    if(this.weather)this.weather.root.visible=formal&&settings.weatherVisible
    if(this.vegetation)this.vegetation.root.visible=formal&&training&&plants
    this.liveCreep.root.visible=this.liveCreep.hasData&&this.liveCreepVisible
  }
  configure(patch,applyingStyle=false,immediate=false){
    if(patch.foundryDetail!==undefined&&this.themes?.active?.foundry){
      this.themes.active.foundry.configure(patch.foundryDetail)
      this.liveRevision++
    }
    if(patch.vegetation!==undefined)this.#userVegetationOverride=true
    if(!applyingStyle&&patch.scene!==undefined){
      this.styleRequest++
      this.following=false
      if(this.themes?.style){this.themes.set(null);this.liveRevision++}
    }
    if(this.map==='lab'&&this.lab&&(patch.labDecor!==undefined||patch.labLight!==undefined||patch.labAssembly!==undefined)){
      this.lab.configure(patch)
      this.liveRevision++
    }
    if(patch.liveCreep!==undefined&&this.liveCreepVisible!==!!patch.liveCreep){
      this.liveCreepVisible=!!patch.liveCreep
      this.liveRevision++
    }
    const before=this.state.snapshot(),settings=this.state.configure(patch)
    if(before.scene!==settings.scene){
      this.weather?.reset()
      this.weatherBlend.snap()
    }else if(immediate){
      this.weatherBlend.snap()
    }
    if(immediate||before.scene!==settings.scene||this.time===0){
      const blend=this.weatherBlend.update(this.time,settings,this.matchConditions)
      this.wind.configure({windStrength:blend.windStrength,windDirection:blend.windDirection})
    }
    if(this.lastFrame)this.#syncCreep(this.lastFrame,settings)
    this.indirect.invalidateLocal()
    this.select();return settings
  }
  // Keep weather transitions independent of terrain selection and local blast history.
  syncWeather(conditions){
    this.matchConditions=conditions
    this.matchSnow=conditions?.snowCover
    if(conditions){
      const settings=this.state.follow(conditions)
      if(this.time===0){
        const blend=this.weatherBlend.update(0,settings,conditions)
        this.wind.configure({windStrength:blend.windStrength,windDirection:blend.windDirection})
      }
    }
  }
  #syncCreep(frame,settings){
    const preview=settings.creep&&(this.isSc2Match||(this.map==='training'&&settings.scene==='terrain'))
    this.liveCreep.accept(frame,preview)
  }
  accept(frame,time){
    if(frame.tick===0)this.reset()
    this.lastFrame=frame
    this.isSc2Match=frame.rosterMode!==undefined
    this.#syncBanners(frame)
    this.#syncCreep(frame,this.state.snapshot())
    this.blight.accept(frame,this.map,hasRelief(this.map)?this.storm:this.coastal,this.root.visible?this.themes?.active?.relief?.heightAt:undefined)
    this.select()
    if(this.state.snapshot().scene==='terrain'){
      this.weather?.accept(frame,time)
      if(this.map==='storm'&&this.themes?.style==='road')this.storm.ground.marks?.accept(frame)
    }
  }
  update(time,poses,camera,selected=null,renderer=null){
    this.viewCamera=camera
    this.time=time
    const settings=this.state.snapshot(),formal=settings.scene==='terrain'
    const blend=this.weatherBlend.update(time,settings,this.matchConditions)
    this.wind.configure({windStrength:blend.windStrength,windDirection:blend.windDirection})
    const blendedSettings={...settings,windStrength:blend.windStrength,windDirection:blend.windDirection,weatherBlend:blend}
    const water=this.puddles.update(time,blendedSettings)
    // Integrate continuously. Quantise only the visual height so that
    // rebuilding a large snow mesh is independent of the render rate.
    const snowSettings=this.matchSnow===undefined
      ?{...settings,weather:blend.snow>.001?'snow':(settings.weather==='snow'?'clear':settings.weather),intensity:blend.snow}
      :settings
    const depth=this.snowpack.update(time,snowSettings,this.matchSnow)
    const snowBed=this.themes?.active?.snowBed
    // Flat fields already have a separate deformable snow surface. Relief
    // maps evaluate the perennial layer locally in the terrain shader.
    const cover=snowBed&&!hasRelief(this.map) ? .47+.78*depth : depth
    const surfaceSettings={...blendedSettings,snowBed,snowStored:this.snowpack.covered,snowCover:Math.round(cover*240)/240}
    const relief=formal?this.themes?.active?.relief?.heightAt:undefined
    if(this.lastFrame?.blight && this.blight.heightFn!==relief)this.blight.accept(this.lastFrame,this.map,this.surface,relief)
    this.blight.snowSurface=formal && !hasRelief(this.map) ? this.surface : null
    this.blight.update(surfaceSettings,time)
    const style=this.themes?.style
    const vegAllowed=this.#userVegetationOverride?settings.vegetation:(settings.vegetation&&(this.qualityProfile?.vegetation??true))
    if(!vegAllowed||(style==='road'&&this.map!=='storm')||(isAtlasStyle(style)&&!BIOMES[style].plants))surfaceSettings.vegetation=false
    if(this.liveCreep.hasData&&this.liveCreepVisible){
      this.liveCreep.update(time,surfaceSettings,poses,this.surface,camera,selected)
    }else{
      this.liveCreep.root.visible=false
    }
    if(formal){
      const surface=this.surface
      const uniforms=this.composition()??this.terrain?.materials.uniforms
      if(uniforms)uniforms.standingWater.value=water
      // Keep local rain contact shader uniforms synchronized without forcing CoastalTerrain instantiation on training.
      if(!hasRelief(this.map)){
        this.localWetUniforms.standingWater.value=water
        this.localWetUniforms.terrainTime.value=time
        if(this.map==='coastal'&&this.coastal){
          const cu=this.coastal.materials.uniforms
          this.localWetUniforms.terrainWet.value=cu.terrainWet.value
          this.localWetUniforms.coastalSnow.value=cu.coastalSnow.value
          this.localWetUniforms.filmDrift.value.copy(cu.filmDrift.value)
        }
      }
      const trackPoses=this.qualityProfile?.snowTracks===false?EMPTY_POSES:poses
      const native=this.belShir&&this.following
      if(native){
        // Share snow tracks, wetness, gusts and weather time. Only draw
        // the study meshes, with no procedural props or generic wrecks.
        surface.ground.update(time,surfaceSettings,trackPoses,camera)
      }else{
        this.aftermath?.arrange(this)
        surface.update(time,surfaceSettings,trackPoses,camera)
      }
      surface.snow?.flushUploads(renderer)
      if(!native){
        this.themes?.update(time,surfaceSettings,camera,this.qualityProfile,poses)
        this.aftermath?.update(this,time,surfaceSettings,poses,camera)
      }
      this.weather.update(time,{...blendedSettings,industrial:this.map==='storm'&&style==='road'},camera)
      if(this.map==='lab')this.lab?.update(time,this.flash,this.qualityProfile?.shadows!==false,poses)
      if(uniforms&&(water>0||blend.surfaceWet>.001))setFilmDrift(uniforms,blendedSettings,this.wind.sample(time).travel)
      if(this.map==='training'){
        this.vegetation?.update(time,blendedSettings)
      }
    }
  }
  updateIndirect(time,camera,settings){
    if(!this.root.visible||this.map==='lab')return null
    return this.indirect.update(time,camera,this.scene.children,this.lastFrame?.entities??EMPTY_POSES,settings)
  }
  get flash(){return this.root.visible&&this.weather?.root.visible?this.weather.flash:0}
  composition(){
    if(!this.root.visible)return null
    return hasRelief(this.map)?this.storm?.uniforms??null:this.map==='coastal'?this.coastal?.materials.uniforms??null:null
  }
  puddleCasters(){
    if(this.map==='lab'&&this.root.visible)return this.lab?.shift?.casters()??null
    const bay=this.coastal
    if(this.map!=='coastal'||!this.root.visible||!bay?.pools.visible)return null
    return [bay.rocks,bay.decor,bay.vegetationRoot]
  }
  get revision(){return this.state.revision+this.liveRevision+this.blight.revision}
  // The grid hides terrain and weather geometry, not the air moving unit FX.
  // Only the terrain view accepts local blast events. Switching resets them.
  windAt(x,z,time=this.time){return this.wind.sample(time,[x,z])}
  get snowContacts(){
    if(!this.root.visible)return false
    const settings=this.state.snapshot()
    const fallingSnow=this.weatherBlend.snapshot().snow
    if(settings.snowDepth>0&&(this.snowpack.covered||fallingSnow>0.002||settings.weather==='snow'&&settings.intensity>0))return true
    return this.themes?.active?.snowBed??false
  }
  get snowActive(){return !!this.snowContacts}
  get snowCover(){
    if(!this.root.visible)return 0
    const settings=this.state.snapshot()
    const fresh=Math.min(1,this.snowpack.level*(settings.snowDepth??1))
    const permanent=this.themes?.active?.snowBed?.45:0
    return Math.max(fresh,permanent)
  }
  get creepActive(){return this.liveCreep.root.visible&&this.liveCreep.hasData&&this.liveCreep.material.visible}
  snowTop(x,z,radius){
    const height=this.snowActive?(this.surface?.snow?.state.selectionHeight?.(x,z,radius)??0):0
    return height+this.liveCreep.ringClearance(x,z,radius)
  }
  surfaceHeightAt(x,z){
    if(this.root.visible&&this.themes?.active?.relief?.heightAt)return this.themes.active.relief.heightAt(x,z)
    return this.root.visible||hasRelief(this.map)?(this.surface?.surfaceHeightAt(x,z)??0):0
  }
  requiresDepth(){return this.root.visible&&Boolean(this.weather?.root.visible&&this.weather.volume.mesh.visible)}
  withOpaqueScene(draw){if(!this.weather)return draw();const visible=this.weather.root.visible;this.weather.root.visible=false;try{return draw()}finally{this.weather.root.visible=visible}}
  setDepth(texture,width,height){this.weather?.setDepth(texture,width,height)}
  async prewarmPipelines({compile,uploadTexture}){
    if(!this.root)return
    this.liveCreep?.prewarmShore?.(this.lastFrame)
    const weatherVol=this.weather?.volume?.mesh
    const prevVolVis=weatherVol?weatherVol.visible:false
    const prevWeatherVis=this.weather?this.weather.root.visible:false
    const prevRootVis=this.root.visible
    let decorHolder=null
    let creepPrewarmMesh=null
    const savedCull=[]
    const savedWeatherVis=[]
    const uploadedTex=new Set()
    const emblemTex=getRacialEmblemTexture()
    if(emblemTex){
      uploadedTex.add(emblemTex)
      uploadTexture(emblemTex)
    }
    const uploadMaterialTextures=mat=>{
      if(!mat)return
      for(const k of ['map','normalMap','roughnessMap','metalnessMap','emissiveMap','aoMap','alphaMap']){
        const tex=mat[k]
        if(tex?.isTexture&&!uploadedTex.has(tex)){
          uploadedTex.add(tex)
          uploadTexture(tex)
        }
      }
    }
    const geoSig=geo=>{
      if(!geo?.attributes)return ''
      const keys=Object.keys(geo.attributes).sort()
      let sig=''
      for(let i=0;i<keys.length;i++){
        const k=keys[i],a=geo.attributes[k]
        sig+=(i?',':'')+k+':'+(a?.array?.constructor?.name??'')+(a?.normalized?'N':'')
      }
      return sig
    }
    try{
      this.root.visible=true
      if(this.weather){
        this.weather.root.visible=true
        if(weatherVol)weatherVol.visible=true
        // Un-hide rain/snow/sand/splash sub-meshes during prewarm so switching weather mid-match
        // never triggers synchronous WebGPU pipeline compiles (32 pipelines / 100 ms hitch).
        this.weather.root.traverse(node=>{
          if(!node.visible){
            savedWeatherVis.push(node)
            node.visible=true
          }
        })
      }
      // WebGPURenderer.compileAsync() skips `visible === false` subtrees and frustum-culls meshes
      // outside the initial camera view. On `ashes`, `map-themes.update()` hides off-screen jungle props
      // on Frame 0 before prewarm runs, leaving quantized GLB props (`unorm16x2` / `float32x2`) uncompiled
      // until the player first pans to the enemy base (~400 ms hitch). Temporarily un-hide and un-cull
      // one representative mesh per unique `(material, vertex layout, receiveShadow)` across the map!
      const seenVariant=new Set()
      const collectReps=(tree,forceUncull=false,unhideHidden=false)=>{
        tree.traverse(node=>{
          if(!node.isMesh||!node.material)return
          const mats=Array.isArray(node.material)?node.material:[node.material]
          const gsig=geoSig(node.geometry)
          let hasNew=forceUncull
          for(const m of mats){
            uploadMaterialTextures(m)
            if(m){
              const vk=`${m.id}|${gsig}|${node.receiveShadow?1:0}`
              if(!seenVariant.has(vk)){
                seenVariant.add(vk)
                hasNew=true
              }
            }
          }
          if(hasNew){
            if(node.frustumCulled){
              savedCull.push(node)
              node.frustumCulled=false
            }
            if(unhideHidden){
              for(let cur=node;cur&&cur!==tree;cur=cur.parent){
                if(!cur.visible){
                  savedWeatherVis.push(cur)
                  cur.visible=true
                }
              }
            }
          }
        })
      }
      collectReps(this.root)
      const activeThemeRoot=this.themes?.active?.root
      if(activeThemeRoot){
        collectReps(activeThemeRoot,false,true)
      }
      await compile(this.root)
      const decor=this.themes?.active?.decor
      if(decor?.buildPrewarmGroup){
        decorHolder=decor.buildPrewarmGroup()
        if(decorHolder.children.length>0){
          collectReps(decorHolder,true)
          await compile(decorHolder)
        }
      }
      if(this.liveCreep?.buildPrewarmMesh){
        await this.liveCreep.load()
        for(const map of this.liveCreep.maps)uploadTexture(map)
        creepPrewarmMesh=this.liveCreep.buildPrewarmMesh()
        await compile(creepPrewarmMesh)
      }
    }finally{
      for(const n of savedWeatherVis)n.visible=false
      for(const n of savedCull)n.frustumCulled=true
      if(creepPrewarmMesh){
        creepPrewarmMesh.geometry?.dispose()
        creepPrewarmMesh=null
      }
      if(decorHolder)decorHolder.clear()
      if(weatherVol)weatherVol.visible=prevVolVis
      if(this.weather)this.weather.root.visible=prevWeatherVis
      this.root.visible=prevRootVis
    }
  }
  reset(){this.weatherBlend.reset();this.matchConditions=undefined;this.matchSnow=undefined;this.snowpack.reset();this.puddles.reset();this.wind.reset();this.weather?.reset();this.terrain?.reset();this.coastal?.reset();this.storm?.reset();this.liveCreep.reset();this.blight.reset();this.liveCreepVisible=true;this.lastFrame=null;this.time=0}
  frameSettings(){
    const s=this.state.snapshot()
    const style=this.belShir&&this.following?'jungle':this.themes?.style??null
    const blend=this.weatherBlend.update(this.time,s,this.matchConditions)
    return {
      ...s,
      windStrength:blend.windStrength,
      windDirection:blend.windDirection,
      weatherBlend:blend,
      ...(this.map==='lab'&&this.lab?{labLight:this.lab.settings.labLight,labDecor:this.lab.settings.labDecor,labFlash:this.flash}:{}),
      style,
      daylight:daylightDirection(style),
      map:this.map,
    }
  }
  snapshot(){
    const vegetation=this.map==='training'?this.vegetation?.root:this.surface?.vegetationRoot
    const settings=this.state.snapshot()
    return {...settings,...(this.map==='lab'&&this.lab?this.lab.settings:{}),style:this.themes?.style??null,
      vegetation:settings.vegetation&&(this.#userVegetationOverride||this.qualityProfile?.vegetation!==false),
      foundryDetail:this.themes?.active?.foundry?.enabled,
      following:this.following,originalName:this.original.name,originalStats:this.themes?.active?.layout?.stats,
      permanentSnow:!!this.themes?.active?.snowBed,
      map:this.map,revision:this.state.revision,diagnostics:{
      map:this.map,time:this.time,windEvents:this.wind.events.length,snowTracks:this.surface?.snow?.state.marks.length??0,
      standingWater:this.puddles.level,industrialMarks:this.storm?.ground?.marks?.count,
      indirect:this.indirect.stats(),aftermath:this.aftermath?.items.length??0,
      blight:{tiles:this.blight.tiles.size,revision:this.blight.mask?.revision},
      weather:this.weather?.stats(),vegetation:hasRelief(this.map)?this.storm?.stats():this.vegetation?.stats(),
      creep:{enabled:this.creepActive,preview:!this.liveCreep.hasServerData&&this.creepActive,loaded:this.liveCreep.material.visible},liveCreep:this.liveCreep.hasServerData,liveCreepVisible:this.liveCreepVisible,sc2CreepCapable:this.isSc2Match,
      coastal:this.map==='coastal'?this.coastal?.stats():undefined,
      visibility:{terrain:this.root.visible&&Boolean(this.surface?.root.visible),weather:this.root.visible&&Boolean(this.weather?.root.visible),
        vegetation:this.root.visible&&Boolean(vegetation?.visible)&&(this.map!=='lab'||Boolean(this.lab?.settings.labDecor)),creep:this.root.visible&&this.creepActive}
    }}
  }
  dispose(){
    if(this.disposed)return;this.disposed=true
    this.indirect.clear()
    this.aftermath?.dispose()
    this.belShir?.dispose()
    this.blight.dispose()
    this.themes?.dispose()
    this.lab?.dispose()
    this.storm?.dispose();this.terrain?.dispose();this.coastal?.dispose();this.localWeather?.dispose();this.vegetation?.dispose();this.liveCreep.dispose();this.sharedCoastalMaps?.dispose();this.root.removeFromParent()
  }
}
