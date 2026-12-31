import * as T from 'three'
import {gramophoneSite as deck} from './gramophone.mjs'
import {tables,festival,level,campaignShelf} from './venue.mjs'

// World coordinates are shared by camera movement, interactive picks and
// the menu's DOM labels. Only the 14 side tables represent game rooms.
// The first room assignments should be visible without collapsing the dock.
// Map each public slot to one permanent location in the original floor plan.
const slots=[3,2,4,5,6,7,10,9,11,8,0,1,12,13]
const display = slots.length
export function physicalTable(index){return slots[index]??null}
const {sin,cos,max}=Math
const host={x:5.82,y:1.28,z:-11.19,r:1.56}
const openingZoom=1.15,openingYaw=Math.PI/12

export function createView(canvas,camera,venue,player,company) {
  const targets=slots.map(i=>tables[i]).map(({x,z,r,storey})=>({
    x,z:z+storey*venue.galleryOffset,y:level*storey+1.04,r:r+.53,topRadius:r
  }))
  targets.push({...festival,y:1.21})
  const ray=new T.Raycaster(),plane=new T.Plane(new T.Vector3(0,1,0))
  const shelf=campaignShelf
  const shelfBounds=new T.Box3().setFromCenterAndSize(
    new T.Vector3(shelf.x,shelf.y+shelf.height/2,shelf.z),
    new T.Vector3(shelf.width,shelf.height,shelf.depth))
  const deckBounds=new T.Box3().setFromCenterAndSize(
    new T.Vector3(deck.x,deck.height/2,deck.z),new T.Vector3(deck.width,deck.height,deck.depth))
  const point=new T.Vector3()
  let width=1,height=1,focus=null,blend=1,start,pose
  let approach
  const distance=camera.userData.focusDistance=41
  let zoom=openingZoom,targetZoom=openingZoom,followX=player.state.x,followZ=player.state.z
  const {clamp,lerp,smoothstep}=T.MathUtils
  function framing(x,y,z,pitch,span,follow=false){
    // In the centre, look diagonally across the tabletop towards the
    // window. Ease back to the wide frontal view at the original minimum
    // zoom and near the side walls, where the near wall can hide a guest.
    const orbit=clamp((zoom-1)/(openingZoom-1),0,1)
    const yaw=openingYaw*orbit*(1-smoothstep(Math.abs(x),4,18.35))
    const s=sin(yaw),c=cos(yaw),half=span*width/height*.5
    // The upper-left corner hits the gallery (or the side wall below it);
    // the lower-right corner hits the ground deck. Project both depths
    // onto X and Z. Only the near corner can use the dark apron beyond
    // the front rail. That extra floor stays outside walking and picking.
    const back=(span*.5-(level-y)*cos(pitch))/sin(pitch)
    const front=(span*.5-y*cos(pitch))/sin(pitch)
    const left=-19.9+c*half+s*back,right=19.9-c*half-s*front
    const rear=venue.galleryOffset-13.18+c*back+s*half
    const near=Math.min(12.14+3.8*s/sin(openingYaw),17.35-s*half)-c*front
    // Keep the compass near the lower edge at arrival. At close range
    // bring it up, and pan sideways on phones so the avatar never exits
    // the frame when following the diagonal aisle.
    const arrival=1-smoothstep(zoom,openingZoom,1.72)
    const ahead=follow?((.23+.162*arrival)*span-y*cos(pitch))/sin(pitch):0
    // Leave room for the eastern sign across from the campaign shelf.
    const offset=follow?arrival*orbit*smoothstep(half,10,16)*.94:0
    const aimX=clamp(x+offset-Math.max(0,s*ahead-half*.16),left,right)
    const aimZ=follow?z+((x-aimX)*s-ahead)/c:z
    return {x:aimX,y,z:clamp(aimZ,rear,near),pitch,yaw,span}
  }
  function goal(){
    const aspect=width/height
    if(focus!==null){
      const table=targets[focus]
      const main=focus===display
      const y=main?1.24:table.y+.64,pitch=main ? .76 : .61
      const span=Math.min(38.7/aspect,21.65,max(main?5.78:8.95,(main?8.35:11.86)/aspect))
      return framing(table.x,y,table.z,pitch,span)
    }
    // Fit the window inside the actual 40 m floor, including ultrawide
    // monitors. The command panel overlays the room without reserving a strip.
    const y=1.32
    const pitch=lerp(.545,.69,clamp((zoom-openingZoom)/(2.22-openingZoom),0,1))
    const span=Math.min(22.05,38.7/aspect)/zoom
    return framing(followX,y,followZ,pitch,span,true)
  }
  function move(){start=pose;blend=0}
  // Use the rendered pose at the click, even mid-orbit or halfway through
  // inspecting another table. Leave the normal follow/zoom state intact.
  function departurePose(){
    if(!approach)return pose
    const {origin,table,progress}=approach
    const t=progress()
    if(t===null){approach=undefined;return pose}
    const aim=smoothstep(t,0,.86)
    const zoomIn=smoothstep(t,.08,1)
    const span=table.topRadius*1.9/Math.min(1,width/height)
    return {
      x:lerp(origin.x,table.x,aim),z:lerp(origin.z,table.z,aim),
      y:lerp(origin.y,table.y+.18,aim),
      pitch:lerp(origin.pitch,1.16,zoomIn),yaw:lerp(origin.yaw,0,aim),
      span:origin.span*Math.pow(Math.min(.8,span/origin.span),zoomIn)
    }
  }
  function update(dt) {
    const ease=1-Math.exp(-9*dt)
    zoom=lerp(zoom,targetZoom,ease)
    followX=lerp(followX,player.state.x,ease)
    followZ=lerp(followZ,player.state.z,ease)
    const to=goal()
    if(start&&blend<1) {
      blend=Math.min(1,blend+dt/(focus===null?1.05:.68))
      const a=blend*blend*(3-2*blend)
      pose={}
      for(const k in to)pose[k]=T.MathUtils.lerp(start[k],to[k],a)
    }else pose=to
    const {x,y,z,pitch,yaw,span:h}=departurePose()
    player.setViewYaw(yaw)
    const w=h*width/height
    camera.left=-w/2;camera.right=w/2
    camera.top=h/2;camera.bottom=-h/2
    camera.position.set(x+distance*sin(yaw)*cos(pitch),y+distance*sin(pitch),z+distance*cos(yaw)*cos(pitch))
    camera.lookAt(x,y,z)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
  }
  function anchor(index) {
    if(index==='player'){
      if(focus!==null||!player.visible)return null
      point.set(player.state.x,0,player.state.z).project(camera)
      const feet=(1-point.y)*height*.5
      point.set(player.state.x,player.head,player.state.z).project(camera)
      return {x:(point.x+1)*width*.5,y:(1-point.y)*height*.5,feet,visible:Math.abs(point.x)<1&&Math.abs(point.y)<1}
    }
    if(index==='gramophone'){
      if(focus!==null)return null
      point.set(deck.x,deck.height,deck.z).project(camera)
      return {x:(point.x+1)*width*.5,y:(1-point.y)*height*.5,visible:Math.abs(point.x)<1&&Math.abs(point.y)<1}
    }
    if(index==='bookshelf'){
      if(focus!==null)return null
      point.set(shelf.x,shelf.y+shelf.height,shelf.z).project(camera)
      return {x:(point.x+1)*width*.5,y:(1-point.y)*height*.5,visible:Math.abs(point.x)<1&&Math.abs(point.y)<1}
    }
    const t=index==='host'?host:targets[index]
    if(!t)return null
    const lift=index==='host'?1.1:index===display?2.04:.46
    point.set(t.x,t.y+lift,t.z).project(camera)
    return {x:(point.x+1)*width*.5,y:(1-point.y)*height*.5,
      visible:Math.abs(point.x)<1&&Math.abs(point.y)<1&&Math.abs(point.z)<1}
  }
  const feetPoint=new T.Vector3(),headPoint=new T.Vector3()
  /** @returns {import('../tavern-social-heads.ts').TavernPlate[]} */
  function getNameplates(){
    const labels=[]
    company.forEachPerson((id,actor,radius,projected)=>{
      if(!actor.anchor.visible)return
      // The anchor already includes the gallery's level and rear offset.
      feetPoint.setFromMatrixPosition(actor.anchor.matrixWorld)
      headPoint.copy(feetPoint)
      headPoint.y+=actor.markerHeight+.22
      headPoint.project(camera)
      if(Math.abs(headPoint.x)>=1||Math.abs(headPoint.y)>=1||Math.abs(headPoint.z)>=1)return
      feetPoint.project(camera)
      labels.push({id,x:(headPoint.x+1)*width*.5,y:(1-headPoint.y)*height*.5,
        feet:(1-feetPoint.y)*height*.5,projected})
    })
    return labels
  }
  // A capsule follows the same body and changing stance as the label. Avoid
  // raycasting every animated triangle of every HD rig on each pointermove.
  function pickPerson(){
    let id,distance=Infinity
    company.forEachPerson((key,actor,radius)=>{
      if(!actor.anchor.visible)return
      const h=actor.markerHeight,r=Math.min(h*.49,radius*1.12)
      feetPoint.setFromMatrixPosition(actor.anchor.matrixWorld)
      headPoint.copy(feetPoint)
      feetPoint.y+=r
      headPoint.y+=h-r
      const d2=ray.ray.distanceSqToSegment(feetPoint,headPoint,point)
      if(d2>r*r)return
      const near=point.distanceTo(ray.ray.origin)-Math.sqrt(r*r-d2)
      if(near<distance){id=key;distance=near}
    })
    return {id,distance}
  }
  function inFront(distance){return point.distanceToSquared(ray.ray.origin)<distance*distance}
  function intersects(distance,t,y=t.y,r=t.r) {
    plane.constant=-y
    return ray.ray.intersectPlane(plane,point)&&Math.hypot(point.x-t.x,point.z-t.z)<=r&&inFront(distance)
  }
  /** @returns {{kind:'person',id:string}|{kind:'table',index:number}|{kind:'host'}|{kind:'bookshelf'}|{kind:'gramophone'}|{kind:'floor',x:number,z:number}|null} */
  function hitTest(clientX,clientY) {
    const rect=canvas.getBoundingClientRect()
    if(!rect.width||!rect.height)return null
    const x=(clientX-rect.left)/rect.width*2-1,y=1-(clientY-rect.top)/rect.height*2
    if(Math.abs(x)>1||Math.abs(y)>1)return null
    ray.setFromCamera({x,y},camera)
    const {id,distance}=pickPerson()
    if(focus===null&&ray.ray.intersectBox(deckBounds,point)&&inFront(distance))return {kind:'gramophone'}
    if(focus===null&&ray.ray.intersectBox(shelfBounds,point)&&inFront(distance))return {kind:'bookshelf'}
    if(intersects(distance,host)||intersects(distance,host,2.23))return {kind:'host'}
    // A gallery guest must not accidentally pick a lower-floor table.
    for(let i=display;i>=0;i--) {
      const t=targets[i]
      const raised=i===display||venue.hasProjection(physicalTable(i))
      if(intersects(distance,t)||(raised&&intersects(distance,t,t.y+(i===display?1.42:.63),t.r*.83)))
        return {kind:'table',index:i}
    }
    if(id)return {kind:'person',id}
    plane.constant=0
    if(focus===null&&ray.ray.intersectPlane(plane,point)&&Math.abs(point.x)<19.5&&point.z>-13.2&&point.z<12.3){
      return {kind:'floor',x:point.x,z:point.z}
    }
    return null
  }
  return {
    update,hitTest,getNameplates,getAnchor:anchor,
    approachTable(index,progress){
      if(pose&&targets[index]&&index!==display)approach={origin:pose,table:targets[index],progress}
    },
    zoomBy(delta){if(focus===null)targetZoom=clamp(targetZoom*Math.exp(-delta*.0012),1,2.22)},
    resize(w,h){width=w;height=h;update(0)},
    focusTable(index){
      const next=Number.isInteger(index)&&targets[index]?index:null
      if(focus!==next){focus=next;move()}
    }
  }
}
