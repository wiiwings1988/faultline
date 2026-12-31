// PLACEHOLDER_SC2. Versus 05 is driven by the shared hangar's clock, camera
// inputs, renderer and IBL. No independent surface or frame loop.
import * as T from 'three'
import {pumpHdTextureSwaps} from '../../sc2/shared-textures.ts'
import {RoomResources} from './resources.mjs'
import {RoomDissolve} from './dissolve.mjs'
import {createRooms} from './scene.mjs'
import {projectArtanis} from './artanis.mjs'
import {projectArmory} from './raynor.mjs'
import {createRoomPrewarm} from './prewarm.mjs'
import {createCommanders} from './wc3.mjs'

const {lerp,clamp,smoothstep}=T.MathUtils

function projection(camera) {
  let centerX,centerY,width,height,span,queenSpan,queenAim,aiurGate,x=0,y=0,turn=0,attention=0
  return (args,buffer,dt,t,order,changed,race)=>{
    const {room,yaw=0,pointerX=0,pointerY=0}=args
    const ratio=buffer.width/buffer.height
    // Only the optical centre moves when the console shifts. Use a single
    // vertical scale for both axes, with a 32-unit allowance for the props.
    const rw=Math.max(.01,room.width),rh=Math.max(.01,room.height)
    const midX=room.cinema ? .5 : room.x+rw/2
    const midY=room.cinema ? .5 : room.y+rh/2
    const roomSpan=room.cinema ? 42 : clamp(32*rh/(ratio*rw),42,52)/rh
    const glide=1-Math.exp(-dt*4.8)
    centerX=lerp(centerX??midX,midX,glide)
    centerY=lerp(centerY??midY,midY,glide)
    width=lerp(width??rw,rw,glide)
    height=lerp(height??rh,rh,glide)
    span=lerp(span??roomSpan,roomSpan,glide)
    x=lerp(x,clamp(pointerX,-1,1),glide)
    y=lerp(y,clamp(pointerY,-1,1),glide)
    turn=lerp(changed?0:turn,clamp(yaw,-1.6,1.6),1-Math.exp(-dt*12))
    attention=lerp(attention,Math.abs(yaw)>.04 ? .86 : Math.max(0,.57-Math.abs(pointerX)*.42),glide)
    const cx=lerp(centerX,.5,order*.78),cy=lerp(centerY,.5,order*.78)
    if(race!=='protoss')aiurGate=undefined
    if(race==='protoss'){
      queenSpan=queenAim=undefined
      aiurGate=projectArtanis(camera,ratio,rw,rh,room.cinema,order,aiurGate,glide,turn)
    }else if(race==='zerg'){
      // Leave room below the extended toes in the full-body lobby view.
      // H keeps the tighter landscape framing at the same viewing angle.
      const queenHeight=room.cinema?21.3:clamp(22.35*rh/(ratio*rw),26.8,29.6)/rh
      const aim=room.cinema?14.22:13.15
      queenSpan=lerp(queenSpan??queenHeight,queenHeight,glide)
      queenAim=lerp(queenAim??aim,aim,glide)
      // Rest on the right oblique view in the supplied lobby shot. Ease
      // out the offset on drag to retain both original orbit limits.
      const rest=T.MathUtils.degToRad(21.5)
      const azimuth=rest*(1-smoothstep(Math.abs(turn),0,1.6))-turn*.47
      const radius=68-4*order
      camera.position.set(radius*Math.sin(azimuth)+x*.7,4.8+y*.72,radius*Math.cos(azimuth))
      camera.lookAt(0,queenAim+1.02*order,0)
      camera.fov=2*Math.atan(lerp(queenSpan,22,order)/136)*180/Math.PI
    }else if(race==='terran'){
      queenSpan=queenAim=undefined
      projectArmory(camera,turn,x,y,t,order,span)
    }else{
      queenSpan=queenAim=undefined
      camera.position.set(x*3.1+.5*Math.sin(t*.42),17.25+y*1.12-order*2.8,82-10*order)
      camera.lookAt(0,11.15+order*2.03,0)
      camera.fov=2*Math.atan(lerp(span,42,order)/164)*180/Math.PI
    }
    camera.setViewOffset(buffer.width,buffer.height,(.5-cx)*buffer.width,(.5-cy)*buffer.height,buffer.width,buffer.height)

    return {turn,attention,x,y,cx,cy,w:lerp(width,1,order*.78),h:height}
  }
}

function createDrawing(resources,optics,library,art,loader) {
  const scene=new T.Scene()
  resources.roots.add(scene)
  const camera=new T.PerspectiveCamera(26,1,10,232)
  const project=projection(camera)
  const update=createRooms(scene,library,art,resources,optics)
  const commanderFor=createCommanders(loader,resources)
  const composite=new optics.LobbyHangarComposite()
  const dissolve=new RoomDissolve()
  resources.owned.add(composite)
  resources.owned.add(dissolve)
  const prewarm=createRoomPrewarm(scene,camera,update,resources,[composite,dissolve])
  const size=new T.Vector2()
  const lightsOnly=new T.Group()
  let race,previous,clock=0,launchTime=0
  return (renderer,args)=>{
    if(resources.disposed||!args.room)return
    renderer.getDrawingBufferSize(size)
    if(!size.width||!size.height)return
    const {room,playerRace:next,now}=args
    const requested=commanderFor(next)
    const ready=requested ? !!requested.room : prewarm(renderer,next,race)
    if(!race&&!ready)return false
    const changed=ready&&race!==undefined&&race!==next
    const dt=previous===undefined ? .016 : clamp((now-previous)*.001,0,.067)
    previous=now
    clock+=dt
    launchTime=room.launch?Math.min(1.2,launchTime+dt):0
    const order=smoothstep(launchTime,0,.86)
    race??=next
    // Capture the actual outgoing room, even on WC -> WC. Its private rig
    // stays alive until both the incoming painting and skeleton are ready.
    const commander=commanderFor(race)?.room
    const view=project(args,size,dt,clock,order,changed,race)
    const active=commander?.scene??scene
    // Three r170 submits shadows before updating the light counts. Prime the
    // active room's lights after a switch or an offscreen prewarm draw.
    if(commander){
      commander.update(renderer,camera,view,clock,order)
    }else if(update(race,clock,view.attention,order,view.turn,camera)&&!renderer.isWebGPURenderer){
      renderer.compile(lightsOnly,camera,scene)
    }

    // Cross-fade two finished views. Switching never resets the room clock
    // or runs an actor reveal, and the outgoing side is a single GPU image.
    const edge=commander||race!=='terran' ? 0 : room.cinema||room.launch?1.05:room.x+room.width+.065
    if(changed){
      const cap=dissolve.prepareCapture(size.width,size.height)
      const prevRt=renderer.getRenderTarget()
      try{
        renderer.setRenderTarget(cap)
        composite.render(renderer,active,camera,edge,race==='terran')
      }finally{
        renderer.setRenderTarget(prevRt)
      }
      dissolve.finishCapture(renderer,clock)
      race=next
    }else{
      composite.render(renderer,active,camera,edge,race==='terran')
      dissolve.paint(renderer,size.width,size.height,clock)
    }
    pumpHdTextureSwaps(renderer,dt*1000,2)
    // The last complete view stays animated while the requested room loads.
    // Only dismiss its loading notice once we paint the new one.
    return ready&&!changed
  }
}

/**
 * @param {import('../../../application/contracts.ts').ChunkLoaderPort} loader
 * @param {{LobbyHangarComposite:new () => {render:(renderer:T.WebGLRenderer, scene:T.Scene, camera:T.Camera, bayEdge:number, steelDeck:boolean)=>void, dispose:()=>void},
 *          computeLiveSkinnedBounds:(root:T.Object3D)=>T.Box3|null,
 *          makeSparkTexture:()=>T.Texture, environment:T.Texture}} optics
 * @param {AbortSignal} signal
 */
export async function createCommandRoom(loader,optics,signal) {
  signal.throwIfAborted()
  const resources=new RoomResources()
  let rejectPending
  const interrupted=new Promise((_,reject)=>{rejectPending=reject})
  function dispose(){
    signal.removeEventListener('abort',abort)
    resources.dispose()
  }
  function abort(){
    rejectPending?.(signal.reason??new DOMException('对战大厅已关闭','AbortError'))
    dispose()
  }
  signal.addEventListener('abort',abort,{once:true})
  try{
    const {library,art}=await Promise.race([resources.load(loader),interrupted])
    signal.throwIfAborted()
    return {draw:createDrawing(resources,optics,library,art,loader),dispose}
  }catch(error){
    dispose()
    throw error
  }finally{
    rejectPending=null
  }
}
