import * as T from 'three'
import {HZ,hasRelief,mapLayout,stormRegion,terrainLab,labSiteAt} from '../../domain/shared.ts'
import {interpolatePunch} from '../models/marauder/anvil-pose.mjs'
import {ActorLayer} from './actors.mjs'
import {hasBlastWave} from '../effects/responses.mjs'
import {Vitals,buildingEllipse} from './vitals.mjs'
import {FieldCamera} from './camera.mjs'
import {Visibility} from './visibility.mjs'
import {Environment,Lighting,EnvironmentState,WindField,LiveCreep,AtlasAssets,previewDecoration} from './environment/index.mjs'
import {TerrainCatalog} from './terrain-catalog.mjs'
import {EnvironmentComposite} from './composite.mjs'
import {Range} from './range.mjs'
import {Skybox} from './skybox.mjs'
import {BattlefieldIBL} from './ibl.mjs'
import {updateBattleWeather} from '../models/weather-coat.mjs'
import {FieldDepth} from './depth.mjs'
import {EnvironmentControls} from './environment-controls.mjs'
import {Effects,Guides} from './feedback.mjs'
import {BattlefieldLightPool} from '../effects/battle-lights.mjs'
import {CrispCombatVfx} from '../effects/crisp-combat-vfx.mjs'
import {TacticalFieldVfx} from '../effects/tactical-fields.mjs'
import {LobbyHangar} from './lobby-hangar.mjs'
import {awaitAllPendingHdPacks, awaitLivePendingHdPacks, awaitPendingLocalHdPacks, hasPendingHdTextureSwaps, pumpHdTextureSwaps} from '../sc2/shared-textures.ts'
import {ReaperDesk} from '../models/reaper/desk.mjs'
import {syncStageHemiLight} from '../models/tsl-node-material.mjs'
import {createStageRenderer, getBackendLabel, isSoftwareRenderer as detectSoftwareRenderer} from './renderer.mjs'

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
  constructor(canvas,labels,chunkLoader,existingRenderer=null) {
    this.renderer=existingRenderer||new T.WebGLRenderer({canvas,antialias:true,alpha:false})
    this.renderer.shadowMap.enabled=true
    this.renderer.shadowMap.type=T.PCFShadowMap
    this.camera=new FieldCamera(canvas)
    this.skybox=new Skybox(this.scene)
    this.ibl=new BattlefieldIBL()
    this.lighting=new Lighting(this.scene)
    this.scene.environment=this.ibl.update(this.renderer,{scene:'whitebox',weather:'clear'})
    this.whitebox=new Range(this.scene)
    const environmentRoot=new T.Group()
    this.scene.add(environmentRoot)
    this.environmentRoot=environmentRoot
    this.environment=null
    this.fallbackEnvState=new EnvironmentState()
    this.fallbackWind=new WindField()
    this.fallbackLiveCreepVisible=true
    this.fallbackIsSc2Match=false
    this.fallbackTime=0
    this.fallbackCreep=null
    this.lastAcceptedFrame=null
    this.depth=new FieldDepth()
    this.composite=new EnvironmentComposite()
    this.visibility=new Visibility(this.scene)
    this.groundHeightAt=(x,z)=>this.region?.heightAt(x,z)??0
    this.surfaceHeightAt=(x,z)=>this.environment?.surfaceHeightAt(x,z)??this.groundHeightAt(x,z)
    this.battleLights=new BattlefieldLightPool(this.scene)
    this.crispVfx=new CrispCombatVfx(this.scene,this.surfaceHeightAt,this.battleLights)
    this.tacticalFields=new TacticalFieldVfx(this.scene,this.surfaceHeightAt)
    this.chunkLoader=chunkLoader
    this.actors=new ActorLayer(
      this.scene,
      (x,z,time)=>this.environment?this.environment.windAt(x,z,time):this.fallbackWind.sample(time??this.fallbackTime,[x,z]),
      this.surfaceHeightAt,
      chunkLoader,
      this.crispVfx,
    )
    this.snowTop=(x,z,r)=>this.environment?this.environment.snowTop(x,z,r):(this.fallbackCreep?.ringClearance?.(x,z,r)??0)
    this.guides=new Guides(this.scene,this.actors.sc2)
    this.effects=new Effects(
      this.scene,
      this.groundHeightAt,
      (f,startVec,endVec,t)=>this.actors.emitFieldEvent(f,startVec,endVec,t,this.groundHeightAt),
      (x,y,z,scale,t)=>this.actors.sc2.vfx.emitHeroExplosion(this.scene,x,y,z,scale,'orange',Math.round(x*7+z*13),t),
    )
    this.labels=new Vitals(labels)
    this.resize()
  }
  get creepActive(){
    return Boolean(this.environment?.creepActive||(this.fallbackCreep?.root.visible&&this.fallbackCreep?.hasData))
  }
  ensureEnvironment(){
    if(this.environment)return this.environment
    if(this.failedEnvironment)return null
    if(this.fallbackCreep){
      this.fallbackCreep.dispose()
      this.fallbackCreep=null
    }
    const env=new Environment(this.environmentRoot,{scene:this.scene})
    this.environment=env
    if(this.map)env.setMap(this.map)
    env.configure({
      ...this.fallbackEnvState.snapshot(),
      liveCreep:this.fallbackLiveCreepVisible,
    })
    if(this.lastAcceptedFrame){
      const frame=this.lastAcceptedFrame
      const fx=frame.fx.filter(f=>f.type!=='blast'||hasBlastWave(f))
      env.accept(fx.length===frame.fx.length?frame:{...frame,fx},this.fallbackTime)
    }
    this.environmentReady??=env.load().catch(error=>{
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
    pumpHdTextureSwaps(this.renderer,dtMs,2)
    this.actors.pumpLiveOnlyGpuPrewarm?.(this.renderer,this.camera.camera,dtMs,target)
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
  async settleBattlefieldBeforeReveal(view,ping,onProgress){
    this.actors.sc2?.setDeferPrewarm?.(true)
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
    onProgress?.('正在编译战场光照、阴影与迷雾管线…',0.64)
    this.previousDraw=null
    this.draw(view,ping,performance.now(),false,undefined,undefined)
    this.tacticalFields.prewarm(this.renderer,this.camera.camera,this.scene,this.composite.target)
    this.crispVfx.prewarm(this.renderer,this.camera.camera,this.scene,this.composite.target)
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
    this.tacticalFields.prewarm(this.renderer,this.camera.camera,this.scene,this.composite.target)
    this.crispVfx.prewarm(this.renderer,this.camera.camera,this.scene,this.composite.target)
    this.actors.impacts.prewarm(this.renderer,this.camera.camera,this.scene,this.composite.target)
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
  beginMapAppearance(whitebox,preferredStyle){
    this.appearanceError=null
    if(whitebox||this.map==='lab'){
      this.configureEnvironment({scene:whitebox?'whitebox':'terrain'})
      this.appearanceReady=Promise.resolve()
      this.controls?.refresh()
      return
    }
    this.configureEnvironment({scene:'terrain'})
    const style=preferredStyle||(this.map==='ashes'?'jungle':'original')
    const loading=this.setTerrainStyle(style)
    const ticket=this.appearanceRequest
    this.appearanceReady=loading.catch(error=>{
      if(this.disposed||ticket!==this.appearanceRequest)return
      this.appearanceError=error?.message||'无法加载地图地貌'
      console.warn('地图地貌加载失败，保留基础地表',error)
    }).finally(()=>{
      if(!this.disposed&&ticket===this.appearanceRequest)this.controls?.refresh()
    })
  }
  async setTerrainStyle(style){
    const ticket=++this.appearanceRequest
    const env=this.ensureEnvironment()
    if(!env)throw Error('地表初始化失败，暂时无法切换风貌。')
    if(this.environmentReady)await this.environmentReady
    if(this.disposed||env!==this.environment||ticket!==this.appearanceRequest)throw Error('地表不可用，已保留当前风貌。')
    await env.setStyle(style,this.chunkLoader)
    if(ticket!==this.appearanceRequest||this.disposed)return
    this.appearanceError=null
    this.fallbackEnvState.configure({scene:'terrain'})
    this.whitebox.root.visible=false
    this.previousDraw=null
  }
  configureEnvironment(patch){
    this.previousDraw=null
    if(patch.scene!==undefined){this.appearanceRequest++;this.appearanceError=null}
    if(patch.fogVisible!==undefined)this.visibility.mesh.visible=!!patch.fogVisible
    if(patch.upscalerMode!==undefined){this.composite.setUpscalerMode(patch.upscalerMode);this.upscalerRevision++}
    if(patch.liveCreep!==undefined)this.fallbackLiveCreepVisible=!!patch.liveCreep
    const statePatch={}
    for(const k of ['scene','weather','intensity','snowDepth','windStrength','windDirection','thunder','creep','weatherVisible','vegetation']){
      if(patch[k]!==undefined)statePatch[k]=patch[k]
    }
    const fallbackSettings=this.fallbackEnvState.configure(statePatch)
    this.fallbackWind.configure(fallbackSettings)
    if(fallbackSettings.scene==='terrain'&&!this.environment&&!this.failedEnvironment){
      this.ensureEnvironment()
    }
    if(!this.environment&&this.lastAcceptedFrame&&this.fallbackIsSc2Match){
      if(fallbackSettings.creep||(this.lastAcceptedFrame.creep?.runs?.length>0)){
        this.fallbackCreep??=new LiveCreep(this.scene)
        this.fallbackCreep.setMap(this.map??'training')
        this.fallbackCreep.accept(this.lastAcceptedFrame,fallbackSettings.creep)
      }
      if(this.fallbackCreep){
        this.fallbackCreep.root.visible=this.fallbackCreep.hasData&&this.fallbackLiveCreepVisible
      }
    }
    const settings=this.environment?.configure(patch)??this.failedEnvironment??{...fallbackSettings,style:null,map:this.map??'training'}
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
      style=>this.setTerrainStyle(style),()=>this.locateStyle())
    this.catalogAssets=new AtlasAssets(this.chunkLoader)
    this.terrainCatalog=new TerrainCatalog(this.controls.panel,this.controls.controlOptions,{
      load:id=>this.catalogAssets.item(id),
      motion:previewDecoration,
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
    return {...s,map,fogVisible:this.visibility.mesh.visible,renderBackend:getBackendLabel(this.renderer),upscaler,diagnostics:{...s.diagnostics,map,renderBackend:upscaler.backend,upscaler,rendererMemory:{...this.renderer.info.memory}}}
  }
  resize() {
    this.previousDraw=null
    this.camera.resize()
    const {width,height}=this.camera.rect
    const ratio=Math.min(1.75,devicePixelRatio,2400/width)
    this.renderer.setPixelRatio(ratio)
    this.renderer.setSize(width,height,false)
    this.labels.resize(this.camera.rect,ratio)
  }
  accept(frame,now,playAt) {
    const map=frame.map??'training'
    const region=hasRelief(map)?stormRegion(map):undefined
    this.whitebox.setReliefBlocksVisible(frame.rosterMode===undefined)
    if(this.returnView&&(frame.tick===0||map!==this.map||region!==this.region)){
      this.visibility.mesh.visible=this.returnView.fog
      this.returnView=null
    }
    if(map!==this.map||region!==this.region){
      // Suppress only the terrain veil in the drill, never the worker's
      // visibility filter on actors. Restore the previous setting on exit.
      if(map==='lab'){
        this.beforeLabFog=this.visibility.mesh.visible
        this.visibility.mesh.visible=false
      }else if(this.map==='lab')this.visibility.mesh.visible=this.beforeLabFog
      this.map=map
      this.region=region
      this.camera.setMap(map)
      this.actors.groundHeightAt=region?this.groundHeightAt:undefined
      this.whitebox.setMap(map)
      this.environment?.setMap(map)
      this.fallbackCreep?.setMap(map)
      this.controls?.refresh()
    }
    if(frame.tick===0) {
      this.pendingPreview=null
      this.controls?.reaper?.close()
      this.reaperDesk?.reset()
      this.effects.reset()
      this.crispVfx.reset()
      this.tacticalFields.reset()
      this.battleLights.reset()
      this.actors.reset()
      this.fallbackWind.reset()
      this.fallbackCreep?.reset()
      this.fallbackLiveCreepVisible=true
      this.current=[]
    }
    this.previousDraw=null
    const time=frame.tick/HZ
    // Transfer an existing pose before sync releases units removed by the snapshot.
    this.actors.respond(frame.fx,time,playAt,frame.winner!=null)
    this.actors.sync(frame.entities,frame.upgrades,time)
    for(const f of frame.fx) {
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
      if(!f.subject) this.effects.add(f,time,muzzle)
    }
    this.previous=new Map(this.current.map(e=>[e.id,e]))
    this.current=frame.entities
    if(frame.tick!==this.progressTick || frame.tick===0)this.frameProgress=0
    this.progressTick=frame.tick
    this.received=now
    this.visibility.update(frame)
    // Death is still called "blast" in the replay protocol. A charred
    // body should not generate an explosion in the weather simulation.
    this.lastAcceptedFrame=frame
    this.fallbackTime=time
    this.fallbackIsSc2Match=frame.rosterMode!==undefined
    const fx=frame.fx.filter(f=>f.type!=='blast'||hasBlastWave(f))
    if(this.environment){
      this.environment.accept(fx.length===frame.fx.length?frame:{...frame,fx},time)
    }else{
      const wantCreep=Boolean(frame.creep?.runs?.length>0||(this.fallbackEnvState.snapshot().creep&&this.fallbackIsSc2Match))
      if(wantCreep||this.fallbackCreep){
        this.fallbackCreep??=new LiveCreep(this.scene)
        this.fallbackCreep.setMap(map)
        this.fallbackCreep.accept(frame,this.fallbackEnvState.snapshot().creep)
        this.fallbackCreep.root.visible=this.fallbackCreep.hasData&&this.fallbackLiveCreepVisible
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
  hibernateOutOfGame(){
    this.pendingPreview=null
    this.controls?.reaper?.close()
    this.reaperDesk?.reset()
    this.effects.reset()
    this.crispVfx.reset()
    this.tacticalFields.reset()
    this.battleLights.reset()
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
    const activeFeedback=preview||Boolean(ping)||this.guides.hasActivePings()||this.actors.hasActiveSelectionPulses(nowSec)||(hoverId!==undefined)
    const mapRevealed=Boolean(view.frame.cheats?.mapRevealed)
    const key=[view.view.x,view.view.y,view.view.w,view.mode,view.tutorialBase?.id,
      view.mode && view.cursor?.x,view.mode && view.cursor?.y,hoverId??'',view.selectSeq??0,mapRevealed,
      this.upscalerRevision,this.composite.upscalerReady,this.environment?.revision??this.fallbackEnvState.revision,this.actors.revision,...view.selection.map(e=>e.id)].join('|')
    this.controls?.render(view.modal==='end',view)
    if(this.controls?.opened)this.terrainCatalog?.tick(now)
    else this.terrainCatalog?.suspend()
    if(!live && !activeFeedback && key===this.previousDraw) return
    this.previousDraw=live||activeFeedback?null:key
    const selected=new Set(view.selection.map(e=>e.id))
    // The browser timestamps a frame before it dispatches callbacks. A
    // snapshot can arrive in between. Never rewind an already drawn pose
    // or its effects, including when resuming or slowing down mid-tick.
    const t=live?Math.max(this.frameProgress,Math.min(1,(now-this.received)*HZ*view.speed/1000)):1
    this.frameProgress=t
    const time=Math.max(0,(view.frame.tick-1+t)/HZ)
    const poses=this.current.map(e=>{
      const prev=this.previous.get(e.id)
      if(e.ghost && prev?.ghost?.phase===e.ghost.phase && t<1){
        const from=prev.ghost, to=e.ghost, yaw=to.aim-from.aim
        // Preserve the impact frame and any cancelled aim. Between snapshots
        // only the visible gun and body pose interpolate, never the shot count.
        return {...e,ghost:{...to,
          progress:from.progress+(to.progress-from.progress)*t,
          aim:to.recoil>from.recoil?to.aim:from.aim+Math.atan2(Math.sin(yaw),Math.cos(yaw))*t,
          recoil:to.recoil>from.recoil?to.recoil:from.recoil+(to.recoil-from.recoil)*t}}
      }
      if(e.anvilSwing && prev?.anvilSwing && !e.moving && t<1)
        return {...e,anvilSwing:interpolatePunch(prev.anvilSwing,e.anvilSwing,t)}
      const deploying=prev?.podOpen!=null && e.podOpen!=null && e.podOpen!==prev.podOpen
      if(!prev || (!e.moving&&!deploying) || t===1) return e
      const pose={...e}
      if(deploying)pose.podOpen=prev.podOpen+(e.podOpen-prev.podOpen)*t
      if(!e.moving)return pose
      pose.x=prev.x+(e.x-prev.x)*t
      pose.y=prev.y+(e.y-prev.y)*t
      // Turn the shoulders at the same rate as the advancing feet.
      // Event-time aim and stationary turns still use the exact snapshot.
      const turnWithStride=(e.kind==='sc2_marauder'&&this.actors.skinMode==='custom')||
        (e.kind==='sc2_ghost'&&(e.ghostKit||this.actors.skinMode==='custom'))
      if(turnWithStride &&
          prev.kind===e.kind && prev.moving && !e.firing && !prev.firing){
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
      return pose
    })
    // Sample the planted feet after animation, then place rings and debris
    // against the updated surface, all at the same interpolated match time.
    const snow=this.environment?.snowContacts
    const surfacePoses=this.actors.animate(poses,time,selected,snow,nowSec,hoverId,view.selectSeq??0)
    if(this.environment){
      this.environment.update(time,surfacePoses,this.camera,selected)
    }else if(this.fallbackCreep){
      if(this.fallbackCreep.hasData&&this.fallbackLiveCreepVisible){
        this.fallbackCreep.update(time,{...this.fallbackEnvState.snapshot(),snowCover:0},surfacePoses,null,this.camera,selected)
      }else{
        this.fallbackCreep.root.visible=false
      }
    }
    const envSettings=this.environmentSnapshot(),flash=this.environment?.flash??0
    this.scene.environment=this.ibl.update(this.renderer,envSettings)
    updateBattleWeather(envSettings,this.environment?.snowCover??0)
    this.lighting.update(this.camera.center,envSettings,flash,this.camera.bounds())
    syncStageHemiLight(this.lighting.sky)
    this.skybox.update(this.camera,envSettings,time,flash)
    const needSurfaceLift=snow||this.creepActive
    this.actors.finish(time,playAt,view.frame.winner!=null,needSurfaceLift?this.snowTop:undefined,view.speed)
    const base=view.tutorialBase
    const onPad=base&&!this.whitebox.root.visible&&mapLayout(view.frame.map).starts.some(
      p=>Math.abs(p.x-base.x)<.5&&Math.abs(p.y-base.y)<.5)
    this.guides.showBaseGuide(onPad?base:null,this.groundHeightAt,needSurfaceLift?this.snowTop:undefined)
    this.guides.draw(view,ping,this.surfaceHeightAt,time,nowSec,poses)
    this.effects.draw(time)
    this.crispVfx.draw(time)
    this.tacticalFields.update(view.frame,time,poses,this.battleLights)
    this.battleLights.update(time)
    if(this.visibility.mesh.visible)this.visibility.draw(this.renderer,poses,view.frame,time,now)
    if(this.environment?.requiresDepth()){
      const depth=this.environment.withOpaqueScene(()=>this.depth.capture(this.renderer,this.scene,this.camera.camera))
      this.environment.setDepth(depth.texture,depth.width,depth.height)
    }
    const composition=this.environment?.composition()??null
    this.actors.withImpactMaterials(time,()=>this.composite.render(
      this.renderer,this.scene,this.camera.camera,composition,composition?this.environment.puddleCasters():null,
      this.actors,Boolean(this.whitebox?.root?.visible),this.visibility.fogState(mapRevealed),this.camera.fit?null:envSettings))
    this.labels.draw(this.camera,this.actors,selected)
    const dtMs=this.lastGpuPumpAt?Math.max(0,now-this.lastGpuPumpAt):16
    this.lastGpuPumpAt=now
    this.tacticalFields.prewarm(this.renderer,this.camera.camera,this.scene,this.composite.target)
    this.crispVfx.prewarm(this.renderer,this.camera.camera,this.scene,this.composite.target)
    this.actors.pumpGpuPrewarm(this.renderer,this.camera.camera,dtMs,this.composite.target)
  }
  dispose(){
    if(this.disposed)return;this.disposed=true
    this.lobbyHangar?.dispose()
    this.terrainCatalog?.dispose()
    this.catalogAssets?.dispose()
    this.controls?.dispose()
    this.reaperDesk?.dispose()
    this.effects.reset()
    this.crispVfx.dispose()
    this.tacticalFields.dispose()
    this.battleLights.dispose()
    this.actors.dispose()
    this.guides.dispose()
    this.fallbackCreep?.dispose()
    this.environment?.dispose()
    this.whitebox.root.removeFromParent()
    const geos=new Set(),materials=new Set(),maps=new Set()
    this.whitebox.root.traverse(n=>{if(n.geometry)geos.add(n.geometry);if(n.material){materials.add(n.material);if(n.material.map)maps.add(n.material.map)}})
    for(const map of maps)map.dispose()
    for(const material of materials)material.dispose()
    for(const geometry of geos)geometry.dispose()
    this.skybox.dispose()
    this.ibl.dispose()
    this.scene.environment=null
    this.lighting.dispose()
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
