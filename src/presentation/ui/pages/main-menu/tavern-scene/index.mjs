// The menu owns the canvas and the clock. No autonomous RAF, document-level
// input, room service, simulation, or external scene page is created here.
import * as T from 'three'
import {pumpHdTextureSwaps} from '../../../../sc2/shared-textures.ts'
import {createKit} from './workshop.mjs'
import {makeOptics,lightRoom,motes} from './optics.mjs'
import {buildVenue} from './venue.mjs'
import {group} from './hall.mjs'
import {makeCollection,furnish} from './collection.mjs'
import {createCompany} from './guests.mjs'
import {linkPorts} from './ports.mjs'
import {dressInn} from './inn-light.mjs'
import {addInsignia} from './insignia.mjs'
import {createView,physicalTable} from './camera.mjs'
import {createLibrary,releaseGraphs} from './library.mjs'
import {createTableLift,liftDuration} from './table-lift.mjs'
import {createHallPlayer} from './hall-player.mjs'
import {prepareKeeper} from './keeper-scene.mjs'
import {storedAppearance} from '../tavern-avatars.ts'

/**
 * @param {HTMLCanvasElement} canvas
 * @param {{chunkLoader: import('../../../../../application/contracts.ts').ChunkLoaderPort}} services
 * @param {{signal?:AbortSignal,avatar?:string,undead?:boolean,firstVisit?:boolean,onMove?:()=>void,entering?:()=>boolean}} [options]
 */
export async function createTavernScene(canvas,services,options={}) {
  const {signal}=options
  let disposed=false
  function check() {
    if(disposed||signal?.aborted)throw new DOMException('酒馆页面已关闭','AbortError')
  }
  let slice=performance.now()
  async function yieldIfBusy(){
    check()
    if(performance.now()-slice<(options.entering?.()?9:5))return
    // Let the active menu present its frame before the next preparation batch.
    await new Promise(resolve=>requestAnimationFrame(()=>setTimeout(resolve,0)))
    check()
    slice=performance.now()
  }
  check()
  const library=createLibrary(services.chunkLoader,check)
  const scene=new T.Scene(),camera=new T.OrthographicCamera(-12,12,7,-7,.5,98)
  const stage=new T.Group()
  scene.background=new T.Color(0x0a0c16)
  scene.add(stage)
  let renderer,kit,venue,company,film,view,windows,probe,illuminate,player
  let journey,previous=0,time=2.27
  let hoverTable=null,localTable=null
  let keeper,keeperJob,cue,shade=0
  let selected=options.avatar
  function setAvatar(id){
    if(disposed)return
    const model=storedAppearance(id)?.model
    if(!model)return
    selected=id
    if(library.people.has(model))company.setAvatar(id)
    else library.avatar(model).then(()=>{
      if(!disposed&&selected===id)company.setAvatar(id)
    }).catch(error=>{if(!disposed)console.error('酒馆角色载入失败',error)})
  }
  function loadKeeper(){
    return keeperJob??=prepareKeeper(library,kit,scene.environment,check).then(host=>{
      keeper=host
      if(cue)keeper.say(cue)
    }).catch(error=>{
      keeperJob=undefined
      if(!disposed)console.error('刺蛇老板特写未能加载',error)
    })
  }
  function welcome(next){
    if(disposed)return
    cue=next
    if(keeper)keeper.say(cue)
    else if(cue)void loadKeeper()
  }
  const dust=[]
  let width=0,height=0,pixelRatio=0
  function resize() {
    if(disposed||!view)return
    const w=Math.max(1,canvas.clientWidth),h=Math.max(1,canvas.clientHeight)
    const ratio=Math.min(globalThis.devicePixelRatio||1,1.65,Math.sqrt(3100000/(w*h)))
    if(w===width&&h===height&&pixelRatio===ratio)return
    width=w;height=h;pixelRatio=ratio
    renderer.setSize(Math.ceil(w*ratio),Math.ceil(h*ratio),false)
    film.resize(canvas.width,canvas.height)
    if(journey)journey.roomTime=undefined
    view.resize(w,h)
  }
  function paint(dt) {
    player.update(time,dt)
    view.update(dt)
    const active=journey
    const eye=active?active.path.frame(dt,width,height,camera):camera
    if(active?.path.covered)return
    if(active){
      // Stagger the two 3D passes during the short overlap. On a field
      // frame we can reuse fresh room buffers, never the previous spiral.
      const reuse=active.path.drewField && active.roomTime!=null && time-active.roomTime<.040
      if(active.path.progress<.26||reuse){
        film.drawRift(active.path.rift,eye)
        return
      }
      active.roomTime=time
    }
    kit.collection.update(time)
    venue.updateDesks(time,hoverTable,company.occupiedTables,localTable)
    venue.update(time,eye,false,false)
    // The bar figure and the close-up represent the same innkeeper.
    company.showKeeperCloseup(!!keeper&&!!cue?.viewport.isConnected)
    company.update(time,!!active,eye)
    for(const step of dust)step(time)
    // All window-depth strips, the main shadow map and the colour pass
    // consume exactly the same poses. Traverse the indoor rigs once.
    scene.updateMatrixWorld()
    illuminate.update(time,!!active)
    windows.update(time,eye)
    pumpHdTextureSwaps(renderer,dt*1000,1)
    const dim=cue?1:0
    shade=dim===shade?dim:T.MathUtils.clamp(shade+(dim?1:-1)*dt*4,0,1)
    film.draw(scene,eye,shade,active?.path.rift)
    if(cue)keeper?.draw(renderer,dt)
    if(active?.path.finished && active===journey){
      journey=undefined
      active.path.dispose()
      active.resolve()
    }
  }
  function tick(now) {
    if(disposed||!view)return
    if(renderer.getContext().isContextLost()) { contextLost(); return }
    const dt=previous?Math.min(.09,Math.max(0,now-previous)/1000):0
    previous=now
    time+=dt
    try { paint(dt) }
    catch(error) {
      if(!journey)throw error
      failEntrance(error)
    }
  }
  function failEntrance(error) {
    const active=journey
    if(!active)return
    journey=undefined
    active.path.dispose()
    active.reject(error)
  }
  function contextLost() {
    previous=0
    failEntrance(new Error('进入酒馆期间图形上下文丢失，请重试'))
  }

  /**
   * The full-size battle stays visible until the moving table takes over.
   * @param {HTMLElement} field
   * @param {(scale:number,pitch:number,center:number)=>boolean} draw
   * @returns {Promise<void>}
   */
  function liftFromTable(field,draw) {
    check()
    if(journey)return journey.completion
    if(renderer.getContext().isContextLost())throw new Error('酒馆图形上下文暂不可用')
    const path=createTableLift(venue.atlas,field,draw)
    previous=0
    const completion=new Promise((resolve,reject)=>{
      journey={path,resolve,reject}
    })
    journey.completion=completion
    return completion
  }
  function dispose() {
    if(disposed)return
    disposed=true
    failEntrance(new DOMException('酒馆页面已关闭','AbortError'))
    journey=undefined
    signal?.removeEventListener('abort',dispose)
    canvas.removeEventListener('webglcontextlost',contextLost)
    canvas.removeEventListener('webglcontextrestored',restore)
    company?.dispose()
    keeper?.dispose()
    kit?.collection?.dispose()
    const roots=[scene,...Array.from(library.files.values(),file=>file.scene)]
    if(keeper)roots.push(keeper.scene)
    if(windows)roots.push(windows.scene)
    releaseGraphs(roots)
    library.files.clear()
    scene.clear()
    windows?.dispose()
    illuminate?.dispose?.()
    film?.dispose()
    probe?.dispose()
    renderer?.dispose()
    // The page replaces rather than reuses its canvas after unmount/retry.
    // Release only this renderer's private context, never the match renderer.
    if(signal?.aborted)renderer?.forceContextLoss()
  }
  function restore(){
    if(disposed)return
    illuminate?.reset?.()
    renderer.shadowMap.needsUpdate=true
    previous=0
    width=0
    resize()
  }
  async function setupRoom(){
    await library.opening()
    const makeMenuBase=await library.battle(options.undead)
    check()
    kit=createKit(stage)
    kit.makeMenuBase=makeMenuBase
    kit.collection=makeCollection(library.files)
    kit.undead=options.undead
    windows=kit.ports=linkPorts(kit,renderer,scene)
    // Decode the independent hall figures during the furniture batches.
    const [room]=await Promise.all([
      buildVenue(kit,renderer,true,yieldIfBusy),
      library.hall(options.avatar),
    ])
    venue=room
    probe=lightRoom(renderer,scene,{extent:33,practicals:[]})
    dust.push(motes(group(stage,-9.45,0,2)),motes(group(stage,9.45,0,2)),
      motes(group(stage,0,4.8,-8+venue.galleryOffset)))
    illuminate=dressInn(kit,venue,scene,renderer)
    company=createCompany(kit,venue,library,renderer,illuminate.guestPass)
    company.setHall(true)
    if(options.avatar)company.setAvatar(options.avatar)
    film=makeOptics(renderer,camera)
    player=createHallPlayer(stage,venue,company,()=>{
      // A fast selection can precede the arrival of the new rig.
      if(company.playerModel===storedAppearance(selected)?.model)options.onMove?.()
    })
    view=createView(canvas,camera,venue,player,company)
    resize()
  }
  signal?.addEventListener('abort',dispose,{once:true})
  try{
    renderer=new T.WebGLRenderer({canvas,powerPreference:'high-performance',alpha:false})
    canvas.addEventListener('webglcontextlost',contextLost)
    canvas.addEventListener('webglcontextrestored',restore)
    await setupRoom()
    check()
    if(options.firstVisit)await loadKeeper()
    check()
    await addInsignia(kit,venue,check,yieldIfBusy)
    check()
    furnish(kit,venue)
    await yieldIfBusy()
    windows.populate()
    await yieldIfBusy()
    await company.fill(yieldIfBusy)
    await yieldIfBusy()
    illuminate.register?.()
    scene.matrixWorldAutoUpdate=false
    const hideSpares=await venue.atlas.warm(yieldIfBusy)
    await film.prepare(scene,windows.scene,yieldIfBusy,keeper)
    await yieldIfBusy()
    company.update(time)
    scene.updateMatrixWorld()
    await illuminate.prepare?.(time,yieldIfBusy)
    await yieldIfBusy()
    renderer.shadowMap.needsUpdate=true
    // Compile the complete, furnished room behind the live battlefield.
    paint(0)
    hideSpares()
    // Finish the hidden draw and let the live field present a frame before
    // starting the lift clock, even when the second click came immediately.
    await yieldIfBusy()
    check()
    return {
      tick,resize,liftFromTable,liftDuration,dispose,welcome,
      acceptBattleFrame(frame){if(!disposed)venue.atlas.accept(frame)},
      get liftProgress(){return journey?.path.progress??1},
      setAvatar,
      /** @param {import('../../../../../application/contracts.ts').TavernSnapshot|null} state */
      setTavern(state){if(!disposed)company.setTavern(state)},
      /** @param {number} x @param {number} z @param {number} [yaw] */
      placeGuest(x,z,yaw){if(!disposed)player.place(x,z,yaw)},
      /** @returns {import('../../../../../application/contracts.ts').TavernPose} */
      getHallPose(){
        const {x,z,yaw}=player.state
        return {x,z,yaw}
      },
      /** @returns {import('../tavern-social-heads.ts').TavernPlate[]} */
      getNameplates(){return disposed||journey?[]:view.getNameplates()},
      enterHall(){if(!disposed)player.enable()},
      steer(x,z){if(!disposed)player.steer(x,z)},
      walkTo(point){if(!disposed)player.walkTo(point)},
      stopMoving(){if(!disposed)player.stop()},
      zoomBy(delta){if(!disposed)view.zoomBy(delta)},
      /** @param {number|null} slot
       * @param {{mapId?:import('../../../../../domain/shared.ts').MapId,region?:import('../../../../../domain/shared.ts').TerrainRegion,status?:'lobby'|'playing'}|null} seat */
      setLocalTable(slot,seat){
        const index=physicalTable(slot)
        localTable=seat&&index!==null?{...seat,index}:null
      },
      /** @param {number|null} slot */
      highlightTable(slot){hoverTable=physicalTable(slot)},
      /** @param {number} slot @param {()=>number|null} progress */
      approachTable(slot,progress){
        if(!disposed&&!journey)view.approachTable(slot,progress)
      },
      focusTable(index){
        if(disposed||journey||!view)return
        view.focusTable(index)
        player.focus(index!==null)
        company.focus(physicalTable(index))
      },
      hitTest(x,y){return disposed||journey||!view?null:view.hitTest(x,y)},
      setRecordPlaying(active,id){
        if(disposed)return
        venue.gramophone.setRecord(id)
        venue.gramophone.setPlaying(active)
      },
      highlightGramophone(active){if(!disposed)venue.gramophone.highlight(active)},
      highlightShelf(active){if(!disposed)venue.highlightShelf(active)},
      getAnchor(index){return disposed||journey||!view?null:view.getAnchor(index)}
    }
  }catch(error){
    dispose()
    throw error
  }
}
