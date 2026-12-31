// PLACEHOLDER_WC3. The actor player owns the main rig's CORN nodes and
// EntangleWisp attachments. Here only BirthLink and the water's two child
// effects have separate transforms. Never replace non-particle geometry.
import {Vector3} from 'three'
import {getObjectWorldMatrix} from '../../models/wc3/pose-cache.mjs'
import {pkbGate,pkbSample} from './pkb-actors.mjs'

const origin=new Vector3(),direction=new Vector3()
const hidden=new WeakSet(),enabledPlayers=new WeakSet()
const metre=50*.375
const forms=new Set(['nebirth','ubirth','necropolisbirth','hallsofthedeadbirth','blackcitadelbirth'])
const covered=(names,key)=>names?.has(key) || names?.has(key+'_Small') || names?.has(key+'_Large')

function drawBirth(player,body,id,halted) {
  const birth=body.birth,link=birth.link,key=link.model
  if(!forms.has(key)){
    // Human and Orc particles are on the host, not on their crew model.
    return !!(covered(body.pkbActive,'HumanBuildingBirth') || covered(body.pkbActive,'OrcBuildingBirth'))
  }
  if(halted || !link.root.visible || !player.ready(key))return false
  const binding=player.bindings.effects[key]
  const ms=birth.progress*60000
  const matrix=getObjectWorldMatrix(link.root)
  const m=matrix.elements,scale=Math.hypot(m[0],m[1],m[2])
  if(!(scale>1e-5))return false
  const yaw=Math.atan2(m[8],m[10])
  let owned=false
  // The attachment has its own 60 s normalized Birth clock. An upgrade
  // uses this clock even though the host's clip has a different start.
  for(const node of binding.nodes){
    if(body.pkbActive?.has(node.name)){owned=true;continue}
    const age=ms*.001,gate=pkbGate(node,ms,age,'Birth')
    const pivot=node.pivot
    origin.set(pivot[0]+pkbSample(node.translation,ms,age),pivot[1]+pkbSample(node.translation,ms,age,1),
      pivot[2]+pkbSample(node.translation,ms,age,2)).applyMatrix4(matrix)
    const size=scale*metre*Math.abs(pkbSample(node.scaling,ms,age,0,1))
    const played=player.play(node,'site:'+id+':'+key+':'+node.oid,origin,size,yaw,age,gate,0,1,body.pkbTint??birth.teamColor)
    owned=owned||played
  }
  return owned
}

function drawWell(player,well,id,time) {
  const matrix=getObjectWorldMatrix(well.group),m=matrix.elements
  const scale=Math.hypot(m[0],m[1],m[2])
  direction.set(m[8],m[9],m[10]).normalize()
  const backup=player.bindings?.structures?.moonFallback
  const hasPond=player.ready('moonwelltarget'),hasCast=player.ready('moonwellcasterart')
  const alternateCast=!hasCast && backup && player.ready(backup.moonwellcasterart)
  // The two building-directory alternates emit the same sprites. If both
  // ability-directory records are unavailable, play at most one alternate.
  const last=well.releases.at(-1)
  const single=!!(alternateCast && !hasPond && last && time>=last.time && time-last.time<=1.5)
  let pond=single,burst=false
  if(well.fill>0 && !single) {
    origin.set(0,well.water.position.y,0).applyMatrix4(matrix)
    if(hasPond)pond=player.render('moonwelltarget',origin,direction,time,Infinity,scale,id)
    else if(backup && player.ready(backup.moonwelltarget)){
      // The backup MDX has a 60 s construction track. Anchor its stand
      // emitter continuously at the same water height after completion.
      const key=backup.moonwelltarget
      const row=player.bindings.effects[key]
      const node=row.nodes[0],clip=row.clips['Stand 1']
      const ms=clip[0]+time*1000%(clip[1]-clip[0])
      pond=player.play(node,key+'#'+id,origin,scale*metre,Math.atan2(m[8],m[10]),time,pkbGate(node,ms,time,'Stand 1'))
    }
  }
  if(well.releases.length && (hasCast || alternateCast)){
    burst=true
    for(const event of well.releases){
      const age=time-event.time
      if(age<0 || age>1.5 || alternateCast && event!==last)continue
      // Both life and mana are delivered by one transfer. Its level is
      // sampled before lowering the water for the new reserve.
      origin.set(0,Math.max(5,event.level*well.lift),0).applyMatrix4(matrix)
      player.render(hasCast?'moonwellcasterart':backup.moonwellcasterart,origin,direction,age,1.5,scale,id+':'+event.serial)
    }
  }
  well.usePkb(time,id,pond,burst)
}

function replaceLight(light,covered) {
  if(covered && light.visible){
    light.visible=false
    hidden.add(light)
  }else if(!covered && hidden.delete(light))light.visible=true
}

export function drawPkbSites(player,actors,time) {
  if(!actors)return
  if(player.enabled)enabledPlayers.add(player)
  else if(!enabledPlayers.delete(player))return
  const bounds=player.bounds
  for(const {body,e,base} of actors.values()){
    if(!body)continue
    if(!player.enabled)body.pkbActive?.clear()
    if(body.dead || !e || e.ugcModel || !base)continue
    const birth=body.birth?.link && body.birth
    const well=body.moonWell
    if(!birth && !well && !body.wisp && !body.mine)continue
    const ready=player.enabled && body.root?.visible && body.rig?.visible && base.visible!==false &&
      e.started!==false && !e.hidden && !e.heroView?.polymorph && !(e.hp<=0) &&
      (!(e.cloaked||e.burrowed) || e.detected) && (!bounds || e.x>=bounds.x-180 && e.x<=bounds.x+bounds.w+180 &&
      e.y>=bounds.y-180 && e.y<=bounds.y+bounds.h+180)
    if(birth)birth.usePkb(!!(ready && drawBirth(player,body,e.id,e.halted)))
    if(well?.group){
      if(ready && well.group.visible && (e.build??1)>=1)drawWell(player,well,e.id,time)
      else well.usePkb(time,e.id,false,false)
    }
    if(body.wisp)replaceLight(body.wisp.root,ready && body.pkbActive?.has('Wisp'))
    if(body.mine){
      const lights=body.mine.lights
      const mask=body.mine.slots??((1<<Math.min(5,e.activeWorkers??e.workers??0))-1)
      for(let i=0;i<lights.length;i++){
        // A paused redraw may toggle PKB without another mine update.
        if((e.build??1)<1 || !(mask&(1<<i)))hidden.delete(lights[i])
        else replaceLight(lights[i],ready && body.pkbActive?.has('Wisp'+(i+1)+' Ref'))
      }
    }
  }
}
