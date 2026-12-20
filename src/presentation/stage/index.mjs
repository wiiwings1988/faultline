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
import {FieldDepth} from './depth.mjs'
import {EnvironmentControls} from './environment-controls.mjs'
import {Effects,Guides} from './feedback.mjs'
import {LobbyHangar} from './lobby-hangar.mjs'

export class Stage {
  scene=new T.Scene()
  previous=new Map()
  current=[]
  received=0
  frameProgress=0
  constructor(canvas,labels,chunkLoader) {
    this.renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false})
    this.renderer.shadowMap.enabled=true
    this.renderer.shadowMap.type=T.PCFSoftShadowMap
    this.camera=new FieldCamera(canvas)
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
    this.chunkLoader=chunkLoader
    this.actors=new ActorLayer(this.scene,(x,z,time)=>this.environment?.windAt(x,z,time),this.surfaceHeightAt,chunkLoader)
    this.snowTop=(x,z,r)=>this.environment.snowTop(x,z,r)
    this.guides=new Guides(this.scene,this.actors.sc2)
    this.effects=new Effects(
      this.scene,
      this.groundHeightAt,
      (f,startVec,endVec,t)=>this.actors.emitFieldEvent(f,startVec,endVec,t,this.groundHeightAt),
    )
    this.labels=new Vitals(labels)
    this.resize()
  }
  async load(){
    await Promise.all([this.actors.load(),this.environment.load().catch(error=>{
      this.environmentError=String(error)
      this.failedEnvironment={...this.environment.snapshot(),scene:'whitebox',error:this.environmentError}
      this.environment.dispose();this.environment=null
      this.whitebox.root.visible=true;this.previousDraw=null
    })])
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
    this.actors.setSkinMode(mode)
    this.previousDraw=null
    this.controls?.refresh()
  }
  mountEnvironmentControls(parent,selectMap,debugDeath,inspectMap,gmUnits,debugMarine){
    const trigger=debugDeath && ((cause,preview,deathType)=>{
      const ids=debugDeath(cause,deathType)
      if(preview) this.actors.previewExplosion(ids,preview)
    })
    this.controls=new EnvironmentControls(parent,p=>this.configureEnvironment(p),
      ()=>this.environmentSnapshot(),selectMap,()=>this.overview(),trigger,place=>{
        this.configureEnvironment({fogVisible:false})
        this.focusStorm(place)
        this.controls.refresh()
      },inspectMap,gmUnits,debugMarine)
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
      this.effects.reset()
      this.actors.reset()
      this.current=[]
    }
    this.previousDraw=null
    const time=frame.tick/HZ
    // Transfer an existing pose before sync releases units removed by the snapshot.
    this.actors.respond(frame.fx,time,playAt,frame.winner!=null)
    this.actors.sync(frame.entities,frame.upgrades)
    for(const f of frame.fx) {
      let muzzle=null
      if(f.type==='shot' && f.shooterId!==undefined) muzzle=this.actors.fire(f.shooterId,time)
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
    this.controls?.render(outOfGame)
    this.previousDraw=null
  }
  drawLobbyHangar(args){
    this.lobbyHangar??=new LobbyHangar(this.chunkLoader)
    this.lobbyHangar.draw(this.renderer,args)
    this.previousDraw=null
  }
  draw(view,ping,now,live,playAt) {
    // UI updates do not require another GPU pass for a stationary, paused field.
    const key=[view.view.x,view.view.y,view.view.w,view.mode,
      view.mode && view.cursor?.x,view.mode && view.cursor?.y,this.environment?.revision??0,this.actors.revision,...view.selection.map(e=>e.id)].join('|')
    this.controls?.render(view.modal==='end',view)
    if(!live && !ping && key===this.previousDraw) return
    this.previousDraw=live||ping?null:key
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
      return {...e,x:prev.x+(e.x-prev.x)*t,y:prev.y+(e.y-prev.y)*t}
    })
    // Sample the planted feet after animation, then place rings and debris
    // against the updated surface, all at the same interpolated match time.
    const snow=this.environment?.snowActive
    const surfacePoses=this.actors.animate(poses,time,selected,snow)
    this.environment?.update(time,surfacePoses,this.camera)
    this.lighting.update(this.camera.center,this.environmentSnapshot(),this.environment?.flash??0,this.camera.bounds())
    const needSurfaceLift=snow||this.environment?.creepActive
    this.actors.finish(time,playAt,view.frame.winner!=null,needSurfaceLift?this.snowTop:undefined,view.speed)
    this.guides.draw(view,ping,this.surfaceHeightAt,time)
    this.effects.draw(time)
    if(this.visibility.mesh.visible)this.visibility.draw(this.renderer,poses,view.frame,time,now)
    if(this.environment?.requiresDepth()){
      const depth=this.environment.withOpaqueScene(()=>this.depth.capture(this.renderer,this.scene,this.camera.camera))
      this.environment.setDepth(depth.texture,depth.width,depth.height)
    }
    const composition=this.environment?.composition()??null
    this.composite.render(this.renderer,this.scene,this.camera.camera,composition,composition?this.environment.puddleCasters():null,this.actors,Boolean(this.whitebox?.root?.visible),this.visibility.fogState())
    this.labels.draw(this.camera,this.actors,selected)
    this.actors.pumpGpuPrewarm(this.renderer,this.camera.camera)
  }
  dispose(){
    if(this.disposed)return;this.disposed=true
    this.lobbyHangar?.dispose()
    this.effects.reset()
    this.actors.dispose()
    this.guides.dispose()
    this.controls?.dispose()
    this.environment?.dispose()
    this.whitebox.root.removeFromParent()
    const geos=new Set(),materials=new Set(),maps=new Set()
    this.whitebox.root.traverse(n=>{if(n.geometry)geos.add(n.geometry);if(n.material){materials.add(n.material);if(n.material.map)maps.add(n.material.map)}})
    for(const map of maps)map.dispose()
    for(const material of materials)material.dispose()
    for(const geometry of geos)geometry.dispose()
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
    this.renderer.dispose()
  }
}
