import * as T from 'three'
import {HZ,hasRelief,stormRegion} from '../../domain/shared.ts'
import {ActorLayer} from './actors.mjs'
import {hasBlastWave} from '../effects/responses.mjs'
import {Vitals} from './vitals.mjs'
import {FieldCamera} from './camera.mjs'
import {Visibility} from './visibility.mjs'
import {Environment,Lighting} from './environment/index.mjs'
import {EnvironmentComposite} from './composite.mjs'
import {Range} from './range.mjs'
import {Skybox} from './skybox.mjs'
import {FieldDepth} from './depth.mjs'
import {EnvironmentControls} from './environment-controls.mjs'
import {Effects,Guides} from './feedback.mjs'
import {BattlefieldLightPool} from '../effects/battle-lights.mjs'
import {CrispCombatVfx} from '../effects/crisp-combat-vfx.mjs'
import {LobbyHangar} from './lobby-hangar.mjs'
import {awaitAllPendingHdPacks, awaitPendingLocalHdPacks, pumpHdTextureSwaps} from '../sc2/shared-textures.ts'
import {ReaperDesk} from '../models/reaper/desk.mjs'

export class Stage {
  scene=new T.Scene()
  previous=new Map()
  current=[]
  received=0
  frameProgress=0
  constructor(canvas,labels,chunkLoader,existingRenderer=null) {
    this.renderer=existingRenderer||new T.WebGLRenderer({canvas,antialias:true,alpha:false})
    this.renderer.shadowMap.enabled=true
    this.renderer.shadowMap.type=T.PCFSoftShadowMap
    this.camera=new FieldCamera(canvas)
    this.skybox=new Skybox(this.scene)
    this.lighting=new Lighting(this.scene)
    this.whitebox=new Range(this.scene)
    const environmentRoot=new T.Group()
    this.scene.add(environmentRoot)
    this.environment=new Environment(environmentRoot,{scene:this.scene})
    this.depth=new FieldDepth()
    this.composite=new EnvironmentComposite()
    this.visibility=new Visibility(this.scene)
    this.groundHeightAt=(x,z)=>this.region?.heightAt(x,z)??0
    this.surfaceHeightAt=(x,z)=>this.environment?.surfaceHeightAt(x,z)??this.groundHeightAt(x,z)
    this.battleLights=new BattlefieldLightPool(this.scene)
    this.crispVfx=new CrispCombatVfx(this.scene,this.surfaceHeightAt,this.battleLights)
    this.chunkLoader=chunkLoader
    this.actors=new ActorLayer(this.scene,(x,z,time)=>this.environment?.windAt(x,z,time),this.surfaceHeightAt,chunkLoader,this.crispVfx)
    this.snowTop=(x,z,r)=>this.environment.snowTop(x,z,r)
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
  async load(options){
    await Promise.all([this.actors.load(options?.authoredKeys,options?.races,options?.sc2ModelKeys),this.environment.load().catch(error=>{
      this.environmentError=String(error)
      this.failedEnvironment={...this.environment.snapshot(),scene:'whitebox',error:this.environmentError}
      this.environment.dispose();this.environment=null
      this.whitebox.root.visible=true;this.previousDraw=null
    })])
    pumpHdTextureSwaps(this.renderer,0,128)
  }
  async flushLocalHdSwaps(){
    await awaitPendingLocalHdPacks()
    pumpHdTextureSwaps(this.renderer,0,128)
  }
  async flushAllHdSwaps(onProgress){
    await awaitAllPendingHdPacks(onProgress)
    pumpHdTextureSwaps(this.renderer,0,512)
  }
  configureEnvironment(patch){
    this.previousDraw=null
    if(patch.fogVisible!==undefined)this.visibility.mesh.visible=!!patch.fogVisible
    const settings=this.environment?.configure(patch)??this.failedEnvironment
    this.whitebox.root.visible=settings.scene==='whitebox'
    if(this.whitebox.root.visible&&this.region)this.whitebox.setMap(this.map)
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
      },inspectMap,gmUnits,debugMarine,this.reaperDesk,debugAi,debugCheat)
    if(!this.reaperDesk){
      this.actors.onAuthoredReady('reaper',()=>{
        if(this.disposed||this.reaperDesk)return
        this.reaperDesk=new ReaperDesk(this.actors,()=>{this.previousDraw=null})
        this.controls?.attachReaperDesk(this.reaperDesk)
      })
    }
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
    const s=this.environment?.snapshot()??this.failedEnvironment
    const map=this.map??s.map??'training'
    return {...s,map,fogVisible:this.visibility.mesh.visible,diagnostics:{...s.diagnostics,map,rendererMemory:{...this.renderer.info.memory}}}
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
    if(map!==this.map||region!==this.region){
      this.map=map
      this.region=region
      this.camera.setMap(map)
      this.actors.groundHeightAt=region?this.groundHeightAt:undefined
      this.whitebox.setMap(map)
      this.environment?.setMap(map)
      this.controls?.refresh()
    }
    if(frame.tick===0) {
      this.pendingPreview=null
      this.controls?.reaper?.close()
      this.reaperDesk?.reset()
      this.effects.reset()
      this.crispVfx.reset()
      this.battleLights.reset()
      this.actors.reset()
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
      if(f.type==='shot' && f.shooterId!==undefined) muzzle=this.actors.fire(f.shooterId,time,f.style,f.targetAir)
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
    const fx=frame.fx.filter(f=>f.type!=='blast'||hasBlastWave(f))
    this.environment?.accept(fx.length===frame.fx.length?frame:{...frame,fx},time)
  }
  get ventTail(){return this.actors.ventTail}
  pick(p){return this.actors.pick(p,this.camera)}
  setOutOfGame(outOfGame){
    if(outOfGame){
      this.pendingPreview=null
      this.reaperDesk?.reset()
    }
    this.controls?.render(outOfGame)
    this.previousDraw=null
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
    const key=[view.view.x,view.view.y,view.view.w,view.mode,
      view.mode && view.cursor?.x,view.mode && view.cursor?.y,hoverId??'',view.selectSeq??0,mapRevealed,
      this.environment?.revision??0,this.actors.revision,...view.selection.map(e=>e.id)].join('|')
    this.controls?.render(view.modal==='end',view)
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
      if(!prev || !e.moving || t===1) return e
      const pose={...e,x:prev.x+(e.x-prev.x)*t,y:prev.y+(e.y-prev.y)*t}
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
    const snow=this.environment?.snowActive
    const surfacePoses=this.actors.animate(poses,time,selected,snow,nowSec,hoverId,view.selectSeq??0)
    this.environment?.update(time,surfacePoses,this.camera)
    const envSettings=this.environmentSnapshot(),flash=this.environment?.flash??0
    this.lighting.update(this.camera.center,envSettings,flash,this.camera.bounds())
    this.skybox.update(this.camera,envSettings,time,flash)
    const needSurfaceLift=snow||this.environment?.creepActive
    this.actors.finish(time,playAt,view.frame.winner!=null,needSurfaceLift?this.snowTop:undefined,view.speed)
    this.guides.draw(view,ping,this.surfaceHeightAt,time,nowSec,poses)
    this.effects.draw(time)
    this.crispVfx.draw(time)
    this.battleLights.update(time)
    if(this.visibility.mesh.visible)this.visibility.draw(this.renderer,poses,view.frame,time,now)
    if(this.environment?.requiresDepth()){
      const depth=this.environment.withOpaqueScene(()=>this.depth.capture(this.renderer,this.scene,this.camera.camera))
      this.environment.setDepth(depth.texture,depth.width,depth.height)
    }
    const composition=this.environment?.composition()??null
    this.composite.render(this.renderer,this.scene,this.camera.camera,composition,composition?this.environment.puddleCasters():null,this.actors,Boolean(this.whitebox?.root?.visible),this.visibility.fogState(mapRevealed))
    this.labels.draw(this.camera,this.actors,selected)
    const dtMs=this.lastGpuPumpAt?Math.max(0,now-this.lastGpuPumpAt):16
    this.lastGpuPumpAt=now
    this.actors.pumpGpuPrewarm(this.renderer,this.camera.camera,dtMs,this.composite.target)
  }
  dispose(){
    if(this.disposed)return;this.disposed=true
    this.lobbyHangar?.dispose()
    this.controls?.dispose()
    this.reaperDesk?.dispose()
    this.effects.reset()
    this.crispVfx.dispose()
    this.battleLights.dispose()
    this.actors.dispose()
    this.guides.dispose()
    this.environment?.dispose()
    this.whitebox.root.removeFromParent()
    const geos=new Set(),materials=new Set(),maps=new Set()
    this.whitebox.root.traverse(n=>{if(n.geometry)geos.add(n.geometry);if(n.material){materials.add(n.material);if(n.material.map)maps.add(n.material.map)}})
    for(const map of maps)map.dispose()
    for(const material of materials)material.dispose()
    for(const geometry of geos)geometry.dispose()
    this.skybox.dispose()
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
