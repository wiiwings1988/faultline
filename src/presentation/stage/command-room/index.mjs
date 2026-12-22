// PLACEHOLDER_SC2. Versus 05 is driven by the shared hangar's clock, camera
// inputs, renderer and IBL. No independent surface or frame loop.
import * as T from 'three'
import {pumpHdTextureSwaps} from '../../sc2/shared-textures.ts'
import {RoomResources} from './resources.mjs'
import {RoomDissolve} from './dissolve.mjs'
import {createRooms} from './scene.mjs'
import {createRoomPrewarm} from './prewarm.mjs'

const {lerp,clamp,smoothstep}=T.MathUtils

function projection(camera,exterior) {
  let centerX,centerY,span,x=0,y=0,turn=0,attention=0
  return (args,buffer,dt,t,p,order,changed)=>{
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
    span=lerp(span??roomSpan,roomSpan,glide)
    x=lerp(x,clamp(pointerX,-1,1),glide)
    y=lerp(y,clamp(pointerY,-1,1),glide)
    turn=lerp(changed?0:turn,clamp(yaw,-1.6,1.6),1-Math.exp(-dt*12))
    attention=lerp(attention,Math.abs(yaw)>.04 ? .86 : Math.max(0,.57-Math.abs(pointerX)*.42),glide)
    const pull=1-smoothstep(p,0,1)
    const cx=lerp(centerX,.5,order*.78),cy=lerp(centerY,.5,order*.78)
    camera.position.set(x*3.1+.5*Math.sin(t*.42),17.25+y*1.12+pull*1.6-order*2.8,82+pull*5.7-10*order)
    camera.lookAt(0,11.15+order*2.03,0)
    camera.fov=2*Math.atan(lerp(span,42,order)/164)*180/Math.PI
    camera.setViewOffset(buffer.width,buffer.height,(.5-cx)*buffer.width,(.5-cy)*buffer.height,buffer.width,buffer.height)

    const k=ratio*exterior.image.height/exterior.image.width
    const rx=Math.min(1,k),ry=Math.min(1,1/k)
    exterior.repeat.set(rx,ry)
    exterior.offset.set((1-rx)*.26,(1-ry)*.63)
    return {turn,attention}
  }
}

function createDrawing(resources,optics,library,art) {
  const scene=new T.Scene()
  resources.roots.add(scene)
  const camera=new T.PerspectiveCamera(26,1,10,232)
  const project=projection(camera,art.exterior)
  const update=createRooms(scene,library,art,resources,optics)
  const composite=new optics.LobbyHangarComposite()
  const dissolve=new RoomDissolve()
  resources.owned.add(composite)
  resources.owned.add(dissolve)
  const prewarm=createRoomPrewarm(scene,camera,update,resources,[composite,dissolve],library.finish.grain)
  const size=new T.Vector2()
  let race,replay,previous,clock=0,p=0,launchTime=0
  return (renderer,args)=>{
    if(resources.disposed||!args.room)return
    renderer.getDrawingBufferSize(size)
    if(!size.width||!size.height)return
    const {room,playerRace,now}=args
    const next=playerRace==='zerg'||playerRace==='protoss'?playerRace:'terran'
    const ready=prewarm(renderer,next,race)
    if(!race&&!ready)return false
    const changed=ready&&race!==undefined&&(race!==next||replay!==room.replay)
    const dt=previous===undefined ? .016 : clamp((now-previous)*.001,0,.067)
    previous=now
    clock+=dt
    launchTime=room.launch?Math.min(1.2,launchTime+dt):0
    const order=smoothstep(launchTime,0,.86)
    race??=next
    if(ready)replay=room.replay
    p=clamp(p+dt/1.48,0,1)
    const {turn,attention}=project(args,size,dt,clock,p,order,changed)
    update(race,clock,p,attention,order,turn,camera)

    const clipped=renderer.localClippingEnabled
    try {
      renderer.localClippingEnabled=true
      // The map and seats cover the rear bay except during the full-view
      // and launch moves. Use the measured viewport, not a fixed UI split.
      const edge=room.cinema||room.launch?1.05:room.x+room.width+.065
      composite.render(renderer,scene,camera,race==='terran'?edge:0)
      dissolve.paint(renderer,size.width,size.height,clock)
      if(changed){
        // Capture the outgoing room before the browser clears the back buffer.
        dissolve.capture(renderer,size.width,size.height,clock)
        race=next
        p=0
      }
      pumpHdTextureSwaps(renderer,dt*1000,2)
    } finally {
      renderer.localClippingEnabled=clipped
    }
    return true
  }
}

/**
 * @param {import('../../../application/contracts.ts').ChunkLoaderPort} loader
 * @param {{LobbyHangarComposite:new () => {render:(renderer:T.WebGLRenderer, scene:T.Scene, camera:T.Camera, bayEdge:number)=>void, dispose:()=>void},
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
    return {draw:createDrawing(resources,optics,library,art),dispose}
  }catch(error){
    dispose()
    throw error
  }finally{
    rejectPending=null
  }
}
