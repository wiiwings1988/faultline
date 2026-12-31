import * as T from 'three'
import {HeroLootLayer} from './hero-loot.mjs'
import {DaytimePreview} from './environment/daytime-preview.ts'
import {HZ,hasRelief,mapLayout,stormRegion,terrainLab,labSiteAt} from '../../domain/shared.ts'
import {SC2_SCALE} from '../../units/sc2-terran.ts'
import {RENDER_ORDER} from '../render-order.mjs'
import {interpolatePunch} from '../models/marauder/anvil-pose.mjs'
import {progressPose} from './pose-progress.mjs'
import {ActorLayer} from './actors.mjs'
import {hasBlastWave} from '../effects/responses.mjs'
import {Vitals,buildingEllipse} from './vitals.mjs'
import {HeroRecognition} from './hero-recognition/index.mjs'
import {updateFieldMatrices} from './field-matrices.mjs'
import {FieldProjection} from './field-projection.mjs'
import {FieldCamera} from './camera.mjs'
import {Visibility} from './visibility.mjs'
import {getWarcraftScenery,prepareWarcraftScenery,Environment,Lighting,EnvironmentState,WindField,LiveCreep,Blight,WeatherBlend,AtlasAssets,previewDecoration} from './environment/index.mjs'
import {TerrainCatalog} from './terrain-catalog.mjs'
import {EnvironmentComposite} from './composite.mjs'
import {Range} from './range.mjs'
import {Skybox} from './skybox.mjs'
import {BattlefieldIBL} from './ibl.mjs'
import {updateBattleWeather} from '../models/weather-coat.mjs'
import {FieldDepth} from './depth.mjs'
import {EnvironmentControls} from './environment-controls.mjs'
import {Effects,Guides} from './feedback.mjs'
import {ActorLights} from '../effects/actor-lights.mjs'
import {BattlefieldLightPool} from '../effects/battle-lights.mjs'
import {TerranPorts} from '../effects/terran-ports.mjs'
import {integrationSites} from '../effects/integration-sites.mjs'
import {CrispCombatVfx} from '../effects/crisp-combat-vfx.mjs'
import {TacticalFieldVfx} from '../effects/tactical-fields.mjs'
import {CampaignVisuals} from './campaign-visuals.mjs'
import {LobbyHangar} from './lobby-hangar.mjs'
import {awaitAllPendingHdPacks, awaitLivePendingHdPacks, awaitPendingLocalHdPacks, hasPendingHdTextureSwaps, pumpHdTextureSwaps, setLowVramMode} from '../sc2/shared-textures.ts'
import {graphicsQuality} from '../quality.ts'
import {ReaperDesk} from '../models/reaper/desk.mjs'
import {syncStageHemiLight} from '../models/tsl-node-material.mjs'
import {createStageRenderer, getBackendLabel, isSoftwareRenderer as detectSoftwareRenderer, safeCompile, safeInitTexture} from './renderer.mjs'

export class Stage {
  static async create(canvas,labels,chunkLoader,existingRenderer=null) {
    const renderer=existingRenderer||await createStageRenderer(canvas,{antialias:true,alpha:false})
    return new Stage(canvas,labels,chunkLoader,renderer)
  }
  scene=new T.Scene()
  previous=new Map()
  current=[]
  received=0
  frameProgress=0
  upscalerRevision=0
  qualityRevision=0
  #unsubQuality=null
  #daytime=new DaytimePreview()
  #resetDaytime(){
    this.#daytime.reset()
    this.clockLighting.preview=this.clockLighting.transition=null
  }
  #selectedSet=new Set()
  #posesScratch=[]
  #lastDrawAt=0
  #lastShadowAt=0
  #lastShadowCamX=NaN
  #lastShadowCamY=NaN
  #lastShadowCamScale=NaN
  #lastShadowEnvRev=-1
  #lastLive=false
  constructor(canvas,labels,chunkLoader,existingRenderer=null) {
    this.renderer=existingRenderer||new T.WebGLRenderer({canvas,antialias:true,alpha:false})
    this.renderer.shadowMap.enabled=true
    this.renderer.shadowMap.type=T.PCFShadowMap
    this.camera=new FieldCamera(canvas)
    this.skybox=new Skybox(this.scene)
    this.ibl=new BattlefieldIBL()
    this.lighting=new Lighting(this.scene)
    // Stable colour references, read by the HUD after the light rig updates.
    this.clockLighting={sky:this.lighting.sky.color,key:this.lighting.key.color,preview:null,transition:null}
    this.heroLoot=new HeroLootLayer(this.scene)
    this.fieldProjection=new FieldProjection(this.renderer,this.scene,this.camera.camera,this.lighting.key.shadow.camera)
    this.ibl.apply(this.renderer,this.scene,{scene:'whitebox',weather:'clear'})
    this.whitebox=new Range(this.scene)
    const environmentRoot=new T.Group()
    this.scene.add(environmentRoot)
    this.environmentRoot=environmentRoot
    this.environment=null
    this.fallbackEnvState=new EnvironmentState()
    this.fallbackWeatherBlend=new WeatherBlend()
    this.fallbackWind=new WindField()
    this.fallbackLiveCreepVisible=true
    this.fallbackIsSc2Match=false
    this.fallbackTime=0
    this.fallbackCreep=null
    this.fallbackBlight=null
    this.lastAcceptedFrame=null
    this.depth=new FieldDepth()
    this.composite=new EnvironmentComposite()
    this.visibility=new Visibility(this.scene)
    this.groundHeightAt=(x,z)=>this.region?.heightAt(x,z)??0
    this.surfaceHeightAt=(x,z)=>this.environment?.surfaceHeightAt(x,z)??this.groundHeightAt(x,z)
    this.battleLights=new BattlefieldLightPool(this.scene)
    this.ports=new TerranPorts(this.scene,this.battleLights,this.surfaceHeightAt,integrationSites)
    this.actorLights=new ActorLights(this.battleLights,this.ports)
    this.battleLightsEnabled=new URLSearchParams(globalThis.location?.search??'').get('battleLights')!=='0'
    this.crispVfx=new CrispCombatVfx(this.scene,this.surfaceHeightAt,this.battleLights)
    this.tacticalFields=new TacticalFieldVfx(this.scene,this.surfaceHeightAt)
    this.chunkLoader=chunkLoader
    this.campaignVisuals=new CampaignVisuals(this.scene,chunkLoader)
    this.campaignCameraAnim=null
    this.actors=new ActorLayer(
      this.scene,
      (x,z,time)=>this.environment?this.environment.windAt(x,z,time):this.fallbackWind.sample(time??this.fallbackTime,[x,z]),
      this.surfaceHeightAt,
      chunkLoader,
      this.crispVfx,
    )
    this.snowTop=(x,z,r)=>this.environment?this.environment.snowTop(x,z,r):(this.fallbackCreep?.ringClearance?.(x,z,r)??0)
    this.guides=new Guides(this.scene,this.actors.sc2,chunkLoader,this.actors.wc3,this.actors.rings)
    this.effects=new Effects(
      this.scene,
      this.groundHeightAt,
      (f,startVec,endVec,t)=>this.actors.emitFieldEvent(f,startVec,endVec,t,this.groundHeightAt),
      (x,y,z,scale,t)=>this.actors.sc2.vfx.emitHeroExplosion(this.scene,x,y,z,scale,'orange',Math.round(x*7+z*13),t),
    )
    this.labels=new Vitals(labels)
    this.heroRecognition=new HeroRecognition(this.scene)
    this.actors.rings.heroRadius=(e,selected)=>this.heroRecognition.ringRadius(e,selected)
    const preview=new URLSearchParams(globalThis.location?.search??'').get('heroRecognition')
    if(preview!==null && /^[0-3]$/.test(preview))this.setHeroRecognitionPreview(Number(preview))
    graphicsQuality.detectDevice({renderer:this.renderer})
    this.#unsubQuality=graphicsQuality.subscribe(snap=>this.applyQuality(snap))
    this.applyQuality(graphicsQuality.snapshot())
  }
  // The review tool can pin one tier. With no override, each actor follows
  // the current selection, including multi-select and control groups.
  setHeroRecognitionPreview(level=null){
    const tier=Number.isInteger(level)&&level>=0&&level<=3?level:null
    if(this.heroRecognition.override===tier)return
    if(tier===0)this.heroRecognition.clear()
    this.heroRecognition.override=tier
    this.labels.lastPaintSig=''
    this.previousDraw=null
  }
  setBattleLightsEnabled(enabled){
    this.battleLightsEnabled=!!enabled
    this.actorLights.reset()
    this.#syncLightProfile(graphicsQuality.profile)
    this.environment?.indirect?.invalidateLocal()
    this.previousDraw=null
  }
  #syncLightProfile(p){
    this.battleLights.configure(this.battleLightsEnabled,p.tier)
    this.actors.fieldLights=this.battleLightsEnabled?this.actorLights:null
    this.actors.sc2.vfx.setFlightLights(this.battleLightsEnabled)
  }
  applyQuality(snap){
    if(this.disposed||!snap)return
    const p=snap.profile
    this.#syncLightProfile(p)
    setLowVramMode(Boolean(p.lowVram))
    this.actors.sc2?.setPoolLimits?.(p.livePoolPerKey,p.livePoolMax)
    this.lighting.setShadowQuality(p)
    this.composite.setQualityProfile(p,this.renderer)
    this.environment?.setQualityProfile?.(p)
    this.qualityRevision++
    this.upscalerRevision++
    this.resize()
    this.controls?.refresh?.()
  }
  prepareMapArt(region){
    return prepareWarcraftScenery(region,this.chunkLoader)
  }
  get creepActive(){
    return Boolean(this.environment?.creepActive||(this.fallbackCreep?.root.visible&&this.fallbackCreep?.hasData))
  }
  #ensureFallbackCreep(map){
    if(this.fallbackCreep)return this.fallbackCreep
    const creep=this.fallbackCreep=new LiveCreep(this.scene)
    creep.setMap(map)
    void creep.load().then(()=>{
      if(this.fallbackCreep===creep)this.previousDraw=null
    }).catch(error=>{
      if(this.fallbackCreep!==creep)return
      this.environmentError=String(error)
      this.previousDraw=null
      console.error('白盒菌毯加载失败',error)
    })
    return creep
  }
  #vegetationRequested=false
  ensureEnvironment(){
    if(this.environment)return this.environment
    if(this.failedEnvironment)return null
    if(this.fallbackCreep){
      this.fallbackCreep.dispose()
      this.fallbackCreep=null
    }
    this.fallbackBlight?.dispose()
    this.fallbackBlight=null
    const env=new Environment(this.environmentRoot,{scene:this.scene,map:this.map??'training',schedule:()=>this.#environmentPreparation()})
    this.environment=env
    env.weatherBlend.copyFrom(this.fallbackWeatherBlend)
    env.setQualityProfile(graphicsQuality.profile)
    env.configure({
      ...this.fallbackEnvState.snapshot(),
      // A default-on value carried across scene creation is not a manual
      // GM choice. Leave low-tier foliage and its occluders under the preset.
      vegetation:this.#vegetationRequested?this.fallbackEnvState.snapshot().vegetation:undefined,
      liveCreep:this.fallbackLiveCreepVisible,
    },false,!this.#lastLive)
    if(this.lastAcceptedFrame){
      const frame=this.lastAcceptedFrame
      const fx=frame.fx.filter(f=>f.type!=='blast'||hasBlastWave(f))
      env.accept(fx.length===frame.fx.length?frame:{...frame,fx},this.fallbackTime)
      if(!this.weatherPreview)env.syncWeather(frame.weather)
    }
    this.environmentReady??=env.load({
      loadGltf:key=>this.actors.sc2.loadGltf(key),modelScale:SC2_SCALE,order:RENDER_ORDER,
    }).catch(error=>{
      this.environmentError=String(error)
      this.failedEnvironment={...env.snapshot(),scene:'whitebox',error:this.environmentError}
      env.dispose()
      if(this.environment===env)this.environment=null
      this.whitebox.root.visible=true
      this.whitebox.setMap(this.map??'training')
      this.previousDraw=null
    })
    return env
  }
  async load(options){
    this.actors.sc2?.setDeferPrewarm?.(true)
    const jobs=[this.actors.load(options?.authoredKeys,options?.races,options?.sc2ModelKeys,options?.rosterMode)]
    if(!options?.whitebox){
      this.ensureEnvironment()
      if(this.environmentReady)jobs.push(this.environmentReady)
    }
    await Promise.all(jobs)
    pumpHdTextureSwaps(this.renderer,0,128)
  }
  flushPostRevealPrewarm(races){
    this.actors.sc2?.flushDeferredPrewarm?.(races)
  }
  hasPendingIdleOutOfGamePrewarm(){
    return !this.disposed&&Boolean(hasPendingHdTextureSwaps()||this.actors.hasPendingLiveGpuPrewarm?.())
  }
  pumpIdleOutOfGamePrewarm(dtMs=16){
    if(this.disposed||dtMs>21||!this.hasPendingIdleOutOfGamePrewarm())return
    const target=this.composite.ensureTarget(this.renderer)
    pumpHdTextureSwaps(this.renderer,0,2)
    this.actors.pumpLiveOnlyGpuPrewarm?.(this.renderer,this.camera.camera,0,target)
  }
  async flushLocalHdSwaps(){
    await awaitPendingLocalHdPacks()
    pumpHdTextureSwaps(this.renderer,0,128)
  }
  async flushLiveHdSwaps(onProgress){
    await awaitLivePendingHdPacks(onProgress)
    pumpHdTextureSwaps(this.renderer,0,512)
  }
  async flushAllHdSwaps(onProgress){
    await awaitAllPendingHdPacks(onProgress)
    pumpHdTextureSwaps(this.renderer,0,512)
  }
  isSoftwareRenderer(){
    return detectSoftwareRenderer(this.renderer)
  }
  // Terrain owns its meshes. The stage owns GPU submission and the time
  // budget for preparing a new layer while the current battle keeps drawing.
  #environmentPreparation(){
    let sliceStart=performance.now()
    return {
      compile:group=>safeCompile(this.renderer,group,this.camera.camera,this.scene,this.composite.target),
      uploadTexture:texture=>safeInitTexture(this.renderer,texture),
      shouldYield:()=>performance.now()-sliceStart>=6,
      yieldFrame:async()=>{
        await new Promise(resolve=>requestAnimationFrame(resolve))
        sliceStart=performance.now()
      },
    }
  }
  async settleBattlefieldBeforeReveal(view,ping,onProgress){
    this.actors.sc2?.setDeferPrewarm?.(true)
    this.guides.cast.prepare(view.frame,view.playerRace)
    this.guides.rally.prepare(view.frame.playerRace ?? view.playerRace)
    const scRace=view.scenario==='sc2' ? view.frame.playerRace ?? view.playerRace ?? 'terran' : undefined
    this.guides.scRally.prepare(scRace)
    const orderRace=view.frame.campaign?.missionId?.startsWith('wc3_ugc:') ? undefined : scRace
    this.guides.orders.prepare(orderRace)
    this.guides.clicks.prepare(orderRace)
    const software=this.isSoftwareRenderer()
    onProgress?.('正在解析开局建筑与参战驻军模型…',0.08)
    if(!software){
      await (this.actors.awaitLivePendingLoads?.()??this.actors.awaitPendingLoads?.())
    }
    onProgress?.('正在装载首帧高清贴图并上传显存…',0.32)
    await Promise.race([
      this.flushLiveHdSwaps((done,total)=>{
        const r=total>0?done/total:1
        onProgress?.('正在装载首帧高清贴图并上传显存…',0.32+r*0.26)
      }),
      new Promise(resolve=>setTimeout(resolve,software?60:160)),
    ])
    pumpHdTextureSwaps(this.renderer,0,256)
    await this.actors.prewarmBuildingGround?.(this.renderer,this.camera.camera,this.composite.target)
    onProgress?.('正在编译战场光照、阴影与迷雾管线…',0.64)
    this.previousDraw=null
    this.draw(view,ping,performance.now(),false,undefined,undefined)
    if(!software&&this.environment?.prewarmPipelines){
      await this.environment.prewarmPipelines(this.#environmentPreparation())
    }
    this.tacticalFields.prewarm(this.renderer,this.camera.camera,this.scene,this.composite.target)
    this.crispVfx.prewarm(this.renderer,this.camera.camera,this.scene,this.composite.target)
    this.ports.prewarm(this.renderer,this.camera.camera,this.scene,this.composite.target)
    this.actors.impacts.prewarm(this.renderer,this.camera.camera,this.scene,this.composite.target)

    const startMs=performance.now()
    const maxPrewarmMs=software?240:1600
    const sliceBudgetMs=software?10:16
    while(true){
      const sliceStart=performance.now()
      let steps=0
      while(this.actors.hasPendingLiveGpuPrewarm?.()&&performance.now()-sliceStart<sliceBudgetMs&&steps<8){
        this.actors.pumpGpuPrewarm(this.renderer,this.camera.camera,0,this.composite.target,true)
        steps++
      }
      pumpHdTextureSwaps(this.renderer,0,64)
      const elapsed=performance.now()-startMs
      const pending=Boolean(this.actors.hasPendingLiveGpuPrewarm?.())
      const pct=pending
        ?Math.min(0.96,0.66+(elapsed/maxPrewarmMs)*0.30)
        :0.99
      onProgress?.(pending?'正在批量预热兵种着色器与显存贴图…':'正在锁定战场首帧满帧渲染管线…',pct)
      if(!pending||elapsed>=maxPrewarmMs)break
      await new Promise(resolve=>requestAnimationFrame(resolve))
    }
    this.previousDraw=null
    this.draw(view,ping,performance.now(),false,undefined,undefined)
    if(!software){
      const settleEnv=this.environmentFrameSettings()
      while(this.ibl.prewarmNextWeather(this.renderer,settleEnv)){}
      await this.actors.prewarmVolume?.(this.renderer,this.camera.camera,this.composite.target)
      await this.actors.prewarmWorkers?.(this.renderer,this.camera.camera,this.composite.target)
      await this.actors.prewarmWarcraft?.(this.renderer,this.camera.camera,this.composite.target,this.lighting.key.shadow)
      await this.actors.prewarmBuildingSites?.(this.renderer,this.camera.camera,this.composite.target,this.lighting.key.shadow)
      if(this.environment?.prewarmPipelines){
        await this.environment.prewarmPipelines(this.#environmentPreparation())
      }
    }
    this.tacticalFields.prewarm(this.renderer,this.camera.camera,this.scene,this.composite.target)
    this.crispVfx.prewarm(this.renderer,this.camera.camera,this.scene,this.composite.target)
    this.actors.impacts.prewarm(this.renderer,this.camera.camera,this.scene,this.composite.target)
    await this.guides.cast.prewarm(this.renderer,this.camera.camera,this.scene,this.composite.target)
    if (scRace) await this.guides.scRally.prewarm(this.renderer,this.camera.camera,this.scene,this.composite.target,scRace)
    if (orderRace) await this.guides.orders.prewarm(this.renderer,this.camera.camera,this.scene,this.composite.target,orderRace)
    if (orderRace) await this.guides.clicks.prewarm(this.renderer,this.camera.camera,this.scene,this.composite.target,orderRace)
    if(!software) await this.guides.rally.prewarm(this.renderer,this.camera.camera,this.scene,this.composite.target,
      view.frame.playerRace ?? view.playerRace)
    if(!software){
      await this.guides.prewarm(this.renderer,this.camera.camera,this.scene,this.composite.target,view?.frame?.playerRace??'terran')
      await this.actors.sc2?.prewarmHologramPipelines?.(this.renderer,this.camera.camera,this.scene,this.composite.target)
      if(this.environment){
        this.environment.withOpaqueScene(()=>this.depth.capture(this.renderer,this.scene,this.camera.camera))
      }
    }
    onProgress?.('正在锁定战场首帧满帧渲染管线…',1)
  }
  async prepareTerrainLab(){
    const env=this.ensureEnvironment()
    if(!env)throw Error('地表初始化失败，无法加载地貌测试。')
    if(this.environmentReady)await this.environmentReady
    if(this.disposed||env!==this.environment)throw Error('地表不可用，已取消样场加载。')
    await env.prepareTerrainLab(this.chunkLoader)
  }
  appearanceRequest=0
  appearanceReady=Promise.resolve()
  // Start only after Stage.accept has installed the new survey, including
  // when two successive selections both have the logical map id "local".
  beginMapAppearance(whitebox,preferredStyle,previewWeather,focusFoundry=false,previewDaytime){
    this.appearanceError=null
    this.#resetDaytime()
    const daytime=previewDaytime??'follow'
    // A manual preview belongs to the previous match. Explicit review URLs persist.
    if(this.lastAcceptedFrame?.weather&&!previewWeather){
      this.weatherPreview=false
      this.configureEnvironment({daytime},true)
      this.fallbackWeatherBlend.snap()
      this.environment?.weatherBlend.snap()
      this.syncBattleWeather()
    }else{
      const defaults=EnvironmentState.defaultWeather
      this.configureEnvironment({...defaults,daytime,weather:this.lastAcceptedFrame?.campaign?defaults.weather:previewWeather??defaults.weather},true)
    }
    if(whitebox||this.map==='lab'){
      this.configureEnvironment({scene:whitebox?'whitebox':'terrain'},true)
      this.appearanceReady=Promise.resolve()
      this.controls?.refresh()
      return
    }
    this.configureEnvironment({scene:'terrain'},true)
    const style=preferredStyle||(this.map==='ashes'?'jungle':'original')
    const loading=this.setTerrainStyle(style)
    const ticket=this.appearanceRequest
    this.appearanceReady=loading.then(()=>{
      if(!focusFoundry||this.disposed||ticket!==this.appearanceRequest)return
      const point=this.environment?.foundryFocus()
      if(!point)throw Error('当前地图上没有可用的试点厂房。')
      this.locateStyle(point)
    }).catch(error=>{
      if(this.disposed||ticket!==this.appearanceRequest)return
      this.appearanceError=error?.message||'无法加载地图地貌'
      console.warn('地图地貌加载失败，保留基础地表',error)
    }).finally(()=>{
      if(!this.disposed&&ticket===this.appearanceRequest)this.controls?.refresh()
    })
  }
  async setTerrainStyle(style,fromControls=false){
    const ticket=++this.appearanceRequest
    if(fromControls&&style==='whitebox'){
      const region=this.region
      const current=()=>!this.disposed&&this.region===region&&ticket===this.appearanceRequest
      if(region&&this.composite.target){
        if(!await this.whitebox.prepareSurvey(region,this.#environmentPreparation(),current))return
      }
      if(current())this.configureEnvironment({scene:'whitebox'})
      return
    }
    const env=this.ensureEnvironment()
    if(!env)throw Error('地表初始化失败，暂时无法切换风貌。')
    if(this.environmentReady)await this.environmentReady
    if(this.disposed||env!==this.environment||ticket!==this.appearanceRequest)throw Error('地表不可用，已保留当前风貌。')
    // Direct arrival has a separate loading-screen prewarm. In a live
    // match prepare the next terrain while the current one still renders.
    const preparation=fromControls&&this.composite.target?this.#environmentPreparation():null
    await env.setStyle(style,this.chunkLoader,preparation)
    if(ticket!==this.appearanceRequest||this.disposed)return
    this.appearanceError=null
    this.fallbackEnvState.configure({scene:'terrain'})
    this.whitebox.root.visible=false
    this.previousDraw=null
  }
  weatherPreview=false
  syncBattleWeather(){
    const conditions=this.weatherPreview?undefined:this.lastAcceptedFrame?.weather
    if(conditions){
      const settings=this.fallbackEnvState.follow(conditions)
      if(this.fallbackTime===0){
        const blend=this.fallbackWeatherBlend.update(0,settings,conditions)
        this.fallbackWind.configure({windStrength:blend.windStrength,windDirection:blend.windDirection})
      }
    }
    this.environment?.syncWeather(conditions)
  }
  configureEnvironment(patch,forceImmediate=false){
    this.previousDraw=null
    // Changing only the time preview must not snap an in-progress weather front.
    const daytimeOnly=patch.daytime!==undefined&&Object.keys(patch).length===1
    const immediate=forceImmediate||(!this.#lastLive&&!daytimeOnly)
    if(immediate)this.fallbackWeatherBlend.snap()
    if(patch.followWeather){
      this.weatherPreview=false
      this.syncBattleWeather()
    }else if(['weather','intensity','snowDepth','windStrength','windDirection','thunder'].some(k=>patch[k]!==undefined)){
      // Entering a rain/snow preview from a calm, dry phase needs visible precipitation.
      if(!this.weatherPreview&&this.lastAcceptedFrame?.weather?.intensity===0&&patch.intensity===undefined){
        patch={...patch,intensity:EnvironmentState.defaultWeather.intensity}
      }
      this.weatherPreview=true
      this.environment?.syncWeather(undefined)
    }
    if(patch.scene!==undefined){this.appearanceRequest++;this.appearanceError=null;this.fallbackWeatherBlend.snap()}
    if(patch.fogVisible!==undefined)this.visibility.mesh.visible=!!patch.fogVisible
    if(patch.vegetation!==undefined)this.#vegetationRequested=true
    if(patch.battleLights!==undefined)this.setBattleLightsEnabled(patch.battleLights)
    if(patch.qualityMode!==undefined)graphicsQuality.setMode(patch.qualityMode)
    if(patch.upscalerMode!==undefined){this.composite.setUpscalerMode(patch.upscalerMode,true);this.upscalerRevision++;this.resize()}
    if(patch.liveCreep!==undefined)this.fallbackLiveCreepVisible=!!patch.liveCreep
    const statePatch={}
    for(const k of ['scene','daytime','weather','intensity','snowDepth','windStrength','windDirection','thunder','creep','weatherVisible','vegetation']){
      if(patch[k]!==undefined)statePatch[k]=patch[k]
    }
    const fallbackSettings=this.fallbackEnvState.configure(statePatch)
    if(immediate||this.fallbackTime===0){
      const blend=this.fallbackWeatherBlend.update(this.fallbackTime,fallbackSettings,this.weatherPreview?undefined:this.lastAcceptedFrame?.weather)
      this.fallbackWind.configure({windStrength:blend.windStrength,windDirection:blend.windDirection})
    }
    if(fallbackSettings.scene==='terrain'&&!this.environment&&!this.failedEnvironment){
      this.ensureEnvironment()
    }
    if(!this.environment&&this.lastAcceptedFrame&&this.fallbackIsSc2Match){
      if(fallbackSettings.creep||(this.lastAcceptedFrame.creep?.runs?.length>0)){
        this.#ensureFallbackCreep(this.map??'training').accept(this.lastAcceptedFrame,fallbackSettings.creep)
      }
      if(this.fallbackCreep){
        this.fallbackCreep.root.visible=this.fallbackCreep.hasData&&this.fallbackLiveCreepVisible
      }
    }
    const settings=this.environment?.configure(patch,false,immediate)??this.failedEnvironment??{...fallbackSettings,style:null,map:this.map??'training'}
    this.whitebox.root.visible=settings.scene==='whitebox'
    if(this.whitebox.root.visible)this.whitebox.setMap(this.map??'training')
    return settings
  }
  setSkinMode(mode){
    if(mode!==this.actors.skinMode){
      this.pendingPreview=null
      this.reaperDesk?.reset()
    }
    this.actors.setSkinMode(mode)
    this.previousDraw=null
    this.controls?.refresh()
  }
  requestReaperPreview(key){
    if(key&&this.actors.skinMode==='custom'){
      void this.actors.ensureAuthored('reaper')
      if(!this.reaperDesk||this.reaperDesk.clips.some(c=>c.key===key)){
        this.pendingPreview=key
      }
    }
  }
  mountEnvironmentControls(parent,selectMap,debugDeath,inspectMap,gmUnits,debugMarine,debugAi,debugCheat){
    if(this.actors.reaper){
      this.reaperDesk=new ReaperDesk(this.actors,()=>{this.previousDraw=null})
    }
    const trigger=debugDeath && ((cause,preview,deathType)=>{
      const ids=debugDeath(cause,deathType)
      if(preview) this.actors.previewExplosion(ids,preview)
    })
    this.controls=new EnvironmentControls(parent,p=>this.configureEnvironment(p),
      ()=>this.environmentSnapshot(),selectMap,()=>this.overview(),trigger,place=>{
        this.configureEnvironment({fogVisible:false})
        this.focusStorm(place)
        this.controls.refresh()
      },inspectMap,gmUnits,debugMarine,this.reaperDesk,debugAi,debugCheat,place=>this.focusLab(place),
      style=>this.setTerrainStyle(style,true),()=>this.locateStyle())
    this.catalogAssets=new AtlasAssets(this.chunkLoader)
    this.terrainCatalog=new TerrainCatalog(this.controls.panel,this.controls.controlOptions,{
      load:async id=>{
        if(!id.startsWith('W'))return this.catalogAssets.item(id)
        const env=this.ensureEnvironment()
        await this.environmentReady
        return env.aftermath.sample(id)
      },
      motion:(object,id)=>previewDecoration(object,id,this.environment?.aftermath),
      locations:()=>this.environment?.catalogLocations(),
      canReturn:()=>!!this.returnView,
      locate:point=>{
        this.locateStyle(point)
        this.controls.refresh()
      },
      renderer:this.renderer,camera:this.camera,lighting:this.lighting,
    })
    if(!this.reaperDesk){
      this.actors.onAuthoredReady('reaper',()=>{
        if(this.disposed||this.reaperDesk)return
        this.reaperDesk=new ReaperDesk(this.actors,()=>{this.previousDraw=null})
        this.controls?.attachReaperDesk(this.reaperDesk)
      })
    }
  }
  locateStyle(target){
    const camera=this.camera
    if(this.returnView&&!target){
      const {center,factor,fit,fog}=this.returnView
      this.returnView=null
      camera.fit=fit
      camera.factor=factor
      camera.resize()
      camera.look(center)
      this.visibility.mesh.visible=fog
    }else{
      const point=target??this.environment?.styleLandmark(camera.center)
      if(!point)return false
      this.returnView??={center:{...camera.center},factor:camera.factor,fit:camera.fit,fog:this.visibility.mesh.visible}
      this.visibility.mesh.visible=false
      camera.setCloseView(true,point.depth)
      camera.look(point)
    }
    this.previousDraw=null
    return true
  }
  focusLab(place){
    if(this.map!=='lab')return
    if(place==='shift'){
      this.configureEnvironment({scene:'terrain',labLight:'night',labAssembly:'foundry',labDecor:true,
        weather:'rain',weatherVisible:true,intensity:.94,windStrength:.93,windDirection:-24,thunder:.73},true)
      this.camera.setCloseView(true,500)
      this.camera.look(terrainLab.road.focus)
      this.previousDraw=null
      return
    }
    if(place==='factory'){
      const focus=this.environment?.factoryFocus()
      if(focus){
        this.configureEnvironment({scene:'terrain'})
        this.locateStyle(focus)
      }
      return
    }
    const {x,y}=this.camera.center
    let site
    if(place==='normal'||place==='near'){
      site=labSiteAt(x,y)
      this.camera.setCloseView(place==='near')
    }else if(place==='tree'||place==='road'){
      if(this.camera.fit)this.camera.reset()
      site=terrainLab[place]
    }
    if(site)this.camera.look(this.camera.factor>1.25?site.near:site.focus)
    this.previousDraw=null
  }
  focusStorm(place){
    const point=this.region?.views[place]
    if(!point)return
    this.camera.reset()
    this.camera.look(point)
    this.previousDraw=null
  }
  overview(){this.camera.overview();this.visibility.mesh.visible=false;this.previousDraw=null;this.controls?.refresh()}
  environmentFrameSettings(){
    if(this.environment)return this.environment.frameSettings()
    if(this.failedEnvironment)return this.failedEnvironment
    const fb=this.fallbackEnvState.snapshot()
    const blend=this.fallbackWeatherBlend.update(this.fallbackTime,fb,this.weatherPreview?undefined:this.lastAcceptedFrame?.weather)
    return {
      ...fb,
      windStrength:blend.windStrength,
      windDirection:blend.windDirection,
      weatherBlend:blend,
      style:null,
      map:this.map??'training',
    }
  }
  environmentSnapshot(){
    const map=this.map??this.environment?.map??'training'
    const s=this.environment?.snapshot()??this.failedEnvironment??{
      ...this.fallbackEnvState.snapshot(),
      style:null,
      map,
      revision:this.fallbackEnvState.revision,
      diagnostics:{
        map,
        time:this.fallbackTime,
        windEvents:this.fallbackWind.events.length,
        snowTracks:0,
        liveCreep:Boolean(this.fallbackCreep?.hasServerData),
        liveCreepVisible:this.fallbackLiveCreepVisible,
        sc2CreepCapable:this.fallbackIsSc2Match,
        visibility:{terrain:false,weather:false,vegetation:false,creep:false},
      },
    }
    if(this.returnView)s.returnView=true
    if(this.appearanceError)s.appearanceError=this.appearanceError
    if(map==='lab'){
      const {x,y}=this.camera.center,site=labSiteAt(x,y)
      if(site)s.labSite=site===terrainLab.road?'road':'tree'
    }
    const upscaler=this.composite.upscalerInfo(this.renderer)
    const quality=graphicsQuality.snapshot()
    return {...s,map,hasBattleWeather:!!this.lastAcceptedFrame?.weather,weatherPreview:this.weatherPreview,
      battleLights:this.battleLightsEnabled,fogVisible:this.visibility.mesh.visible,renderBackend:getBackendLabel(this.renderer),upscaler,quality,diagnostics:{...s.diagnostics,lightPool:this.battleLights.stats(),map,renderBackend:upscaler.backend,upscaler,quality,rendererMemory:{...this.renderer.info.memory}}}
  }
  resize() {
    this.previousDraw=null
    this.camera.resize()
    const {width,height}=this.camera.rect
    const p=graphicsQuality.profile
    const up=this.composite.upscalerInfo(this.renderer)
    const useScale=(!up.supported||up.mode==='off')?p.renderScale:1
    const displayRatio=Math.min(p.dprCap,devicePixelRatio,p.maxWidth/Math.max(1,width))
    const ratio=Math.max(0.3,displayRatio*useScale)
    this.renderer.setPixelRatio(ratio)
    this.renderer.setSize(width,height,false)
    this.labels.resize(this.camera.rect,Math.min(1,devicePixelRatio))
  }
  setCombatAudioClock(callback){this.onCombatFrame=callback}

  accept(frame,now,playAt) {
    const map=frame.map??'training'
    const region=hasRelief(map)?stormRegion(map):undefined
    this.whitebox.setReliefBlocksVisible(frame.rosterMode===undefined)
    if(this.returnView&&(frame.tick===0||map!==this.map||region!==this.region)){
      this.visibility.mesh.visible=this.returnView.fog
      this.returnView=null
    }
    const mapChanged=map!==this.map||region!==this.region
    if(mapChanged){
      // Suppress only the terrain veil in the drill, never the worker's
      // visibility filter on actors. Restore the previous setting on exit.
      if(map==='lab'){
        this.beforeLabFog=this.visibility.mesh.visible
        this.visibility.mesh.visible=false
      }else if(this.map==='lab')this.visibility.mesh.visible=this.beforeLabFog
      this.map=map
      this.region=region
      this.actors.treePlacements=getWarcraftScenery(region)?.trees
      this.actors.wcEffects.heroArt.pkb.world.setMap(getWarcraftScenery(region),this.surfaceHeightAt)
      this.camera.setMap(map)
      this.actors.groundHeightAt=region?this.groundHeightAt:undefined
      this.whitebox.setMap(map)
      this.environment?.setMap(map)
      this.fallbackCreep?.setMap(map)
      this.controls?.refresh()
    }
    if(frame.tick===0) {
      this.guides.cast.prepare(frame)
      this.guides.rally.prepare(frame.playerRace)
      this.guides.scRally.prepare(frame.playerRace)
      this.guides.orders.reset()
      this.guides.clicks.reset()
      if (!frame.campaign?.missionId?.startsWith('wc3_ugc:')) {
        this.guides.orders.prepare(frame.playerRace)
        this.guides.clicks.prepare(frame.playerRace)
      }
      this.#resetDaytime()
      graphicsQuality.resetWatchdog()
      this.pendingPreview=null
      this.controls?.reaper?.close()
      this.reaperDesk?.reset()
      this.effects.reset()
      this.crispVfx.reset()
      this.tacticalFields.reset()
      this.battleLights.reset();this.actorLights.reset()
      this.heroRecognition?.clear()
      this.actors.reset()
      this.fallbackWeatherBlend.reset()
      this.fallbackWind.reset()
      this.fallbackCreep?.reset()
      this.fallbackBlight?.reset()
      this.fallbackLiveCreepVisible=true
      this.current=[]
    }
    if (!frame.tick || mapChanged) this.actors.wc3?.beginGround?.(frame,getWarcraftScenery(region)?.tileset)
    this.previousDraw=null
    const time=frame.tick/HZ
    // Transfer an existing pose before sync releases units removed by the snapshot.
    this.labels.income?.accept(frame)
    this.actors.respond(frame.fx,time,playAt,frame.winner!=null)
    this.actors.sync(frame.entities,frame.upgrades,time,frame)
    this.actorLights.sync(this.actors.actors,frame)
    for(const f of frame.fx) {
      if (f.type==='delivery') continue
      if(f.type==='spell'){this.actors.emitSpell(f,time);continue}
      // Warcraft site and harvesting effects follow their visible model.
      // Never create a SCV welding torch or warp-in from a work sound.
      if(f.wcRace && (f.type==='mine'||(f.type==='ready' && f.style?.startsWith('wc_'))))continue
      // A passenger or a unit entering vision can absorb on its first visible tick.
      if(f.type==='mirror') {
        if(f.subject)this.actors.absorb(f.subject.id,time,f.style)
        continue
      }
      // MedicView owns both the hand spray and its moving contact glow.
      // Leave the audio pulse intact without adding a transport ray.
      if(f.style==='heal' && f.healTargetId!==undefined)continue
      let muzzle=null
      if(f.type==='shot' && f.shooterId!==undefined) muzzle=this.actors.fire(f.shooterId,time,f.style,f.targetAir,f.anvilSide,f)
      else if(f.type==='mine' && f.shooterId!==undefined) muzzle=this.actors.muzzle(f.shooterId)
      if(f.type==='mine'&&muzzle)this.actorLights.tool(f,this.actors.actors.get(f.shooterId),muzzle,time,this.surfaceHeightAt)
      if(!f.subject) this.effects.add(f,time,muzzle)
    }
    this.previous.clear()
    for(let i=0;i<this.current.length;i++){
      const e=this.current[i]
      this.previous.set(e.id,e)
    }
    this.current=frame.entities
    if(frame.tick!==this.progressTick || frame.tick===0)this.frameProgress=0
    this.progressTick=frame.tick
    this.received=now
    this.visibility.update(frame)
    const campCam = frame.campaign?.camera
    if (campCam && campCam.seq !== this.lastCampaignCamSeq) {
      this.lastCampaignCamSeq = campCam.seq
      const dur = Math.max(0, campCam.durationSec ?? 0)
      const targetFactor = campCam.zoomFactor && campCam.zoomFactor > 0 ? campCam.zoomFactor : 1
      if (dur > 0.05) {
        this.campaignCameraAnim = {
          fromX: this.camera.center.x,
          fromY: this.camera.center.y,
          fromFactor: this.camera.factor,
          toX: campCam.x,
          toY: campCam.y,
          toFactor: targetFactor,
          startSec: now * 0.001,
          durationSec: dur,
        }
      } else {
        this.campaignCameraAnim = null
        if (Math.abs(this.camera.factor - targetFactor) > 0.02) {
          this.camera.fit = false
          this.camera.factor = targetFactor
          this.camera.resize()
        }
        this.camera.look({x: campCam.x, y: campCam.y})
      }
    }
    if (!frame.campaign) {
      this.lastCampaignCamSeq = undefined
      this.campaignCameraAnim = null
      this.campaignVisuals.clearDoodads()
      this.campaignVisuals.resetEffects()
    }
    // Death is still called "blast" in the replay protocol. A charred
    // body should not generate an explosion in the weather simulation.
    const previous=this.lastAcceptedFrame
    this.lastAcceptedFrame=frame
    this.fallbackTime=time
    this.fallbackIsSc2Match=frame.rosterMode!==undefined
    const fx=frame.fx.filter(f=>f.type!=='blast'||hasBlastWave(f))
    if(this.environment){
      this.environment.accept(fx.length===frame.fx.length?frame:{...frame,fx},time)
    }else{
      if(frame.blight || this.fallbackBlight){
        this.fallbackBlight??=new Blight(this.scene)
        this.fallbackBlight.accept(frame,map,null)
      }
      const wantCreep=Boolean(frame.creep?.runs?.length>0||(this.fallbackEnvState.snapshot().creep&&this.fallbackIsSc2Match))
      if(wantCreep||this.fallbackCreep){
        this.#ensureFallbackCreep(map).accept(frame,this.fallbackEnvState.snapshot().creep)
        this.fallbackCreep.root.visible=this.fallbackCreep.hasData&&this.fallbackLiveCreepVisible
      }
    }
    if(frame.weather||previous?.weather){
      this.syncBattleWeather()
      if(!this.weatherPreview&&this.controls){
        if(frame.weather?.kind!==previous?.weather?.kind)this.controls.refresh()
        else if(this.controls.opened&&Math.floor(frame.tick/HZ)!==Math.floor(previous.tick/HZ)){
          this.controls.refreshWeather(this.fallbackEnvState.snapshot())
        }
      }
    }
  }
  get ventTail(){return this.actors.ventTail}
  pick(p){return this.actors.pick(p,this.camera)}
  tutorialTarget(entity){
    // ActorLayer.animate has already applied this display frame's interpolation.
    const actor=this.actors.actors.get(entity.id)
    const pose=actor?.e??entity
    const p=this.camera.project(pose.x,pose.y,8+(actor?.flyLift??0))
    return {x:p.x,y:p.y,ellipse:this.guides.padEllipse(entity.id,this.camera)??buildingEllipse(this.camera,actor)}
  }
  setOutOfGame(outOfGame){
    if(outOfGame){
      this.terrainCatalog?.suspend()
      this.pendingPreview=null
      this.reaperDesk?.reset()
    }
    this.controls?.render(outOfGame)
    this.previousDraw=null
  }
  setCampaignDoodads(doodads){
    return this.campaignVisuals.setDoodads(doodads,this.groundHeightAt)
  }
  cancelCampaignCameraAnim(){
    this.campaignCameraAnim=null
  }
  hibernateOutOfGame(){
    this.#resetDaytime()
    this.pendingPreview=null
    this.controls?.reaper?.close()
    this.reaperDesk?.reset()
    this.effects.reset()
    this.crispVfx.reset()
    this.tacticalFields.reset()
    this.battleLights.reset();this.actorLights.reset()
    this.campaignVisuals.clearDoodads()
    this.campaignVisuals.resetEffects()
    this.campaignCameraAnim=null
    this.heroRecognition?.clear()
    this.actors.reset()
    this.actors.sc2?.pruneCacheIfOverLimit?.(116)
    this.previous.clear()
    this.current=[]
    this.previousDraw=null
    this.setOutOfGame(true)
  }
  adoptLobbyHangar(hangar){
    if(!hangar||this.lobbyHangar===hangar)return
    this.lobbyHangar?.dispose()
    this.lobbyHangar=hangar
    this.previousDraw=null
  }
  releaseLobbyHangar(){
    if(this.lobbyHangar){
      this.lobbyHangar.dispose()
      this.lobbyHangar=null
      this.previousDraw=null
    }
  }
  drawLobbyHangar(args){
    this.lobbyHangar??=new LobbyHangar(this.chunkLoader)
    this.lobbyHangar.draw(this.renderer,args)
    this.previousDraw=null
  }
  prepareLobbyHangar(playerRace){
    this.lobbyHangar??=new LobbyHangar(this.chunkLoader)
    this.previousDraw=null
    return this.lobbyHangar.prepareRace(this.renderer,playerRace)
  }
  draw(view,ping,now,live,playAt,hoverId) {
    this.#lastLive=Boolean(live)
    const drawStartMs=performance.now()
    // UI updates do not require another GPU pass for a stationary, paused field.
    const nowSec=now*0.001
    // An explicit review link waits for the selected GM drop to arrive in a
    // visible snapshot. Do not start a preview on a later, unrelated unit.
    if(this.pendingPreview){
      if(view.frame.tick>2*HZ||view.frame.winner!=null)this.pendingPreview=null
      else if(this.reaperDesk&&!view.modal&&view.selection.some(e=>e.team===0&&e.kind==='sc2_reaper'&&e.hp>0)){
        this.controls.openReaper()
        this.reaperDesk.advance(view,nowSec)
        this.reaperDesk.play(this.pendingPreview)
        this.pendingPreview=null
      }
    }
    const preview=this.controls?.opened&&this.reaperDesk?.advance(view,nowSec)
    const activeFeedback=this.#daytime.interactive||preview||Boolean(ping)||view.heroPreview||view.showOrderQueue||this.guides.hasActivePings()||this.actors.hasActiveSelectionPulses(nowSec)||(hoverId!==undefined)
    const mapRevealed=Boolean(view.frame.cheats?.mapRevealed)
    this.controls?.render(view.modal==='end',view)
    if(this.controls?.opened)this.terrainCatalog?.tick(now)
    else this.terrainCatalog?.suspend()
    if(!live && !activeFeedback){
      let key=`${view.view.x}|${view.view.y}|${view.view.w}|${view.mode}|${view.tutorialBase?.id??''}|${view.mode?view.cursor?.x??'':''}|${view.mode?view.cursor?.y??'':''}|${hoverId??''}|${view.selectSeq??0}|${mapRevealed}|${this.upscalerRevision}|${this.qualityRevision}|${this.composite.upscalerReady}|${this.environment?.revision??this.fallbackEnvState.revision}|${this.fallbackBlight?.revision??0}|${this.actors.revision}`
      for(let i=0;i<view.selection.length;i++)key+=`|${view.selection[i].id}`
      if(key===this.previousDraw) return
      this.previousDraw=key
    }else{
      this.previousDraw=null
    }
    const frameDt=this.#lastDrawAt?Math.min(0.05,Math.max(0.001,(now-this.#lastDrawAt)*0.001)):1/60
    this.#lastDrawAt=now
    const selected=this.#selectedSet
    selected.clear()
    for(let i=0;i<view.selection.length;i++)selected.add(view.selection[i].id)
    // The browser timestamps a frame before it dispatches callbacks. A
    // snapshot can arrive in between. Never rewind an already drawn pose
    // or its effects, including when resuming or slowing down mid-tick.
    const t=live?Math.max(this.frameProgress,Math.min(1,(now-this.received)*HZ*view.speed/1000)):1
    this.frameProgress=t
    const time=Math.max(0,(view.frame.tick-1+t)/HZ)
    const poses=this.#posesScratch
    poses.length=this.current.length
    for(let i=0;i<this.current.length;i++){
      const current=this.current[i]
      const prev=this.previous.get(current.id)
      const e=current.build<1 || current.morphProgress!=null || current.research || current.firebat?.mode==='vent'
        ? progressPose(prev,current,t) : current
      if(e.ghost && prev?.ghost?.phase===e.ghost.phase && t<1){
        const from=prev.ghost, to=e.ghost, yaw=to.aim-from.aim
        // Preserve the impact frame and any cancelled aim. Between snapshots
        // only the visible gun and body pose interpolate, never the shot count.
        poses[i]={...e,ghost:{...to,
          progress:from.progress+(to.progress-from.progress)*t,
          aim:to.recoil>from.recoil?to.aim:from.aim+Math.atan2(Math.sin(yaw),Math.cos(yaw))*t,
          recoil:to.recoil>from.recoil?to.recoil:from.recoil+(to.recoil-from.recoil)*t}}
        continue
      }
      if(e.anvilSwing && prev?.anvilSwing && !e.moving && t<1){
        poses[i]={...e,anvilSwing:interpolatePunch(prev.anvilSwing,e.anvilSwing,t)}
        continue
      }
      const deploying=prev?.podOpen!=null && e.podOpen!=null && e.podOpen!==prev.podOpen
      const dx=prev?e.x-prev.x:0, dy=prev?e.y-prev.y:0
      const moved=prev && (dx!==0 || dy!==0) && (Math.abs(dx)+Math.abs(dy)<260)
      const canTurn=prev && prev.kind===e.kind && e.moving && prev.moving && !e.firing && !prev.firing && prev.angle!==e.angle
      if(!prev || (!e.moving && !moved && !deploying) || t===1){
        poses[i]=e
        continue
      }
      const pose={...e}
      if(deploying)pose.podOpen=prev.podOpen+(e.podOpen-prev.podOpen)*t
      if(moved){
        pose.x=prev.x+dx*t
        pose.y=prev.y+dy*t
      }
      // Smoothly turn moving non-firing units across 90 Hz frames while keeping
      // event-time firing aim and stationary turns locked to the exact snapshot.
      if(canTurn){
        const turn=e.angle-prev.angle
        pose.angle=prev.angle+Math.atan2(Math.sin(turn),Math.cos(turn))*t
      }
      // Interpolate distance rather than a countdown: the ETA can change
      // mid-flight. Preserve the fold on the last step onto the far ledge.
      if(e.kind==='sc2_reaper'&&!e.flying&&(e.cliffProgress!=null||prev.cliffProgress!=null)){
        const begin=prev.cliffProgress??0,end=e.cliffProgress??1
        pose.cliffProgress=begin+(end-begin)*t
        pose.cliffHeights=e.cliffHeights??prev.cliffHeights
      }
      poses[i]=pose
    }
    // Sample the planted feet after animation, then place rings and debris
    // against the updated surface, all at the same interpolated match time.
    const snow=this.environment?.snowContacts
    this.battleLights.setView(this.camera.bounds())
    this.actors.wcEffects.heroArt.pkb.world.feedback(view,ping,time)
    const surfacePoses=this.actors.animate(poses,time,selected,snow,nowSec,hoverId,view.selectSeq??0,this.camera.bounds(),frameDt)
    if(this.environment){
      this.environment.update(time,surfacePoses,this.camera,selected,this.renderer)
    }else{
      const fbSettings=this.fallbackEnvState.snapshot()
      const fbBlend=this.fallbackWeatherBlend.update(time,fbSettings,this.weatherPreview?undefined:this.lastAcceptedFrame?.weather)
      this.fallbackWind.configure({windStrength:fbBlend.windStrength,windDirection:fbBlend.windDirection})
      this.fallbackBlight?.update({weatherBlend:fbBlend},time)
      if(this.fallbackCreep){
        if(this.fallbackCreep.hasData&&this.fallbackLiveCreepVisible){
          this.fallbackCreep.update(time,{...fbSettings,windStrength:fbBlend.windStrength,windDirection:fbBlend.windDirection,weatherBlend:fbBlend,snowCover:0},surfacePoses,null,this.camera,selected)
        }else{
          this.fallbackCreep.root.visible=false
        }
      }
    }
    if(this.campaignCameraAnim){
      const anim=this.campaignCameraAnim
      const u=Math.max(0,Math.min(1,(nowSec-anim.startSec)/Math.max(0.001,anim.durationSec)))
      const e=u*u*(3-2*u)
      const f=anim.fromFactor+(anim.toFactor-anim.fromFactor)*e
      if(Math.abs(this.camera.factor-f)>0.005){
        this.camera.fit=false
        this.camera.factor=f
        this.camera.resize()
      }
      this.camera.look({
        x:anim.fromX+(anim.toX-anim.fromX)*e,
        y:anim.fromY+(anim.toY-anim.fromY)*e,
      })
      if(u>=1)this.campaignCameraAnim=null
    }
    const envSettings=this.environmentFrameSettings(),flash=this.environment?.flash??0
    const field=envSettings.scene!=='whitebox'&&envSettings.map!=='lab'
    if(!field)this.#resetDaytime()
    const dayCycle=field?this.#daytime.update(envSettings.daytime??'follow',time*HZ,
      view.frame.rules==='warcraft'?(view.frame.moonUntil??0):0,nowSec,!!view.frame.campaign,live):null
    envSettings.dayCycle=dayCycle
    this.clockLighting.preview=this.#daytime.preview
    this.clockLighting.transition=this.#daytime.blending?dayCycle:null
    if(this.#daytime.refreshBounce)this.environment?.indirect?.invalidateLocal()
    // Overlap lamp turn-on with sunset so openings never dim at the hand-off.
    const twilight=dayCycle?Math.min(1,dayCycle.night+dayCycle.dusk*.70):0
    this.lighting.update(this.camera.center,envSettings,flash,this.camera.bounds(),this.camera.fit,dayCycle??0)
    envSettings.keyDirection=this.lighting.direction
    envSettings.duskGlow=this.lighting.duskGlow
    envSettings.moonlight=this.lighting.moonlight
    this.ibl.apply(this.renderer,this.scene,envSettings)
    updateBattleWeather(envSettings,this.environment?.snowCover??0)
    this.heroLoot.sync(view.frame.heroLoot,this.surfaceHeightAt,time)
    syncStageHemiLight(this.lighting.sky)
    this.skybox.update(this.camera,envSettings,time,flash)
    const needSurfaceLift=snow||this.creepActive
    this.actors.finish(time,playAt,view.frame.winner!=null,needSurfaceLift?this.snowTop:undefined,view.speed)
    this.heroRecognition.update(this.actors,view.frame,selected,this.surfaceHeightAt,needSurfaceLift?this.snowTop:undefined)
    this.onCombatFrame?.(time)
    const base=view.tutorialBase
    const onPad=base&&!this.whitebox.root.visible&&mapLayout(view.frame.map).starts.some(
      p=>Math.abs(p.x-base.x)<.5&&Math.abs(p.y-base.y)<.5)
    this.guides.showBaseGuide(onPad?base:null,this.groundHeightAt,needSurfaceLift?this.snowTop:undefined)
    this.guides.draw(view,ping,this.surfaceHeightAt,time,nowSec,poses,hoverId)
    this.effects.draw(time)
    this.crispVfx.draw(time)
    this.tacticalFields.update(view.frame,time,poses,this.battleLights)
    this.campaignVisuals.update(view.frame,poses,this.surfaceHeightAt,nowSec)
    this.ports.draw(time,envSettings,this.camera.fit,twilight)
    this.battleLights.update(time)
    if(this.environment)envSettings.indirect=this.environment.updateIndirect(time,this.camera,envSettings)
    if(this.visibility.mesh.visible)this.visibility.draw(this.renderer,poses,view.frame,time,now,mapRevealed)
    // Refresh the shadow map at the active quality cadence (33/50/100 ms) or immediately on
    // any camera pan/zoom, environment change, or non-live render; skipped when shadows are off.
    const qProfile=graphicsQuality.profile
    if(qProfile.shadows){
      const envRev=this.environment?.revision??0
      const camMoved=Math.abs(this.camera.center.x-this.#lastShadowCamX)>0.5||
        Math.abs(this.camera.center.y-this.#lastShadowCamY)>0.5||
        this.camera.scale!==this.#lastShadowCamScale||
        envRev!==this.#lastShadowEnvRev
      if(!live||camMoved||this.#lastShadowAt===0||now-this.#lastShadowAt>=qProfile.shadowCadenceMs){
        this.lighting.key.shadow.needsUpdate=true
        this.#lastShadowAt=now
        this.#lastShadowCamX=this.camera.center.x
        this.#lastShadowCamY=this.camera.center.y
        this.#lastShadowCamScale=this.camera.scale
        this.#lastShadowEnvRev=envRev
      }
    }
    // Update scene world matrices ONCE per frame across depth prepass, puddle reflection, and main pass.
    updateFieldMatrices(this.scene,this.fieldProjection)
    this.heroRecognition.syncPose()
    const prevAutoMatrix=this.scene.matrixWorldAutoUpdate
    this.scene.matrixWorldAutoUpdate=false
    try{
      if(this.environment?.requiresDepth()){
        const depth=this.environment.withOpaqueScene(()=>this.depth.capture(this.renderer,this.scene,this.camera.camera))
        this.environment.setDepth(depth.texture,depth.width,depth.height)
      }
      const composition=this.environment?.composition()??null
      this.fieldProjection.begin(this.actors.wc3.crowdBatches)
      this.actors.withImpactMaterials(time,()=>this.composite.render(
        this.renderer,this.scene,this.camera.camera,composition,composition?this.environment.puddleCasters():null,
        this.actors,Boolean(this.whitebox?.root?.visible),this.visibility.fogState(mapRevealed),this.camera.fit?null:envSettings))
    }finally{
      this.fieldProjection.end()
      this.scene.matrixWorldAutoUpdate=prevAutoMatrix
    }
    this.labels.draw(this.camera,this.actors,selected,view.frame,this.heroRecognition,time)
    const dtMs=this.lastGpuPumpAt?Math.max(0,now-this.lastGpuPumpAt):16
    this.lastGpuPumpAt=now
    graphicsQuality.recordFrame(dtMs,live&&!this.disposed)
    // Gate amortized idle prewarm on actual CPU draw time (not display VSync interval) so
    // 60/75/90 Hz monitors never starve building-death shader, shrapnel & VFX texture prewarms.
    const drawWorkMs=performance.now()-drawStartMs
    if(drawWorkMs<=6.5&&dtMs<=22&&now-(this.lastPrewarmOpAt??0)>=32){
      this.lastPrewarmOpAt=now
      if(this.ibl.prewarmNextWeather(this.renderer,envSettings))return
      this.tacticalFields.prewarm(this.renderer,this.camera.camera,this.scene,this.composite.target)
      this.crispVfx.prewarm(this.renderer,this.camera.camera,this.scene,this.composite.target)
      this.actors.pumpGpuPrewarm(this.renderer,this.camera.camera,drawWorkMs,this.composite.target)
    }else if(live&&hasPendingHdTextureSwaps()&&now-(this.lastPrewarmOpAt??0)>=32){
      // Populated views can stay above the speculative warm-up budget for
      // the entire battle. Give already decoded HD maps a bounded lane of
      // their own. The uploader backs off for up to four heavy frames.
      if(pumpHdTextureSwaps(this.renderer,drawWorkMs,1))this.lastPrewarmOpAt=now
    }
  }
  dispose(){
    if(this.disposed)return;this.disposed=true
    this.#unsubQuality?.()
    this.#unsubQuality=null
    this.lobbyHangar?.dispose()
    this.terrainCatalog?.dispose()
    this.catalogAssets?.dispose()
    this.controls?.dispose()
    this.reaperDesk?.dispose()
    this.effects.reset()
    this.crispVfx.dispose()
    this.tacticalFields.dispose()
    this.campaignVisuals.dispose()
    this.fieldProjection.dispose()
    this.ports.dispose()
    this.battleLights.dispose()
    this.heroRecognition.dispose()
    this.actors.dispose()
    this.guides.dispose()
    this.fallbackCreep?.dispose()
    this.fallbackBlight?.dispose()
    this.environment?.dispose()
    this.whitebox.dispose()
    this.skybox.dispose()
    this.ibl.dispose()
    this.scene.environment=null
    this.scene.environmentNode=null
    this.lighting.dispose()
    this.heroLoot.dispose()
    this.depth.dispose()
    this.composite.dispose()
    this.visibility.dispose()
    this.scene.traverse(n=>{
      n.geometry?.dispose()
      n.material?.map?.dispose()
      n.material?.dispose()
      n.shadow?.dispose()
    })
    if(this.labels?.canvas){
      this.labels.canvas.width=0
      this.labels.canvas.height=0
    }
    this.renderer.dispose()
  }
}
