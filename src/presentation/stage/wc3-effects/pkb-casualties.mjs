// PLACEHOLDER_WC3. Specialart is selected by the unit table. SPN is a
// spawned child with its own Birth clock, distinct from a KATV attachment.
import {Vector3} from 'three'
import {selectWc3Clip} from '../../models/wc3/animation.mjs'
import {getObjectWorldMatrix} from '../../models/wc3/pose-cache.mjs'
import {pkbGate,pkbSample} from './pkb-actors.mjs'

const sessions=new WeakMap()
const normalize=s=>s?.toLowerCase().replace(/[ _-]+/g,' ').trim().replace(/ 1$/,'')
const nativeDeath=/\bdeath(?:\s+[\w ]+)?\s*=\s*on\b/i
const spiritClip=/^dissipate\b/i
const excluded=new Set(['remove','salvage','timeout','eat','silentkill','disintegrate'])

function visible(actor){
  const e=actor?.e
  return !!e && actor.base?.visible!==false && actor.body?.root?.visible && !actor.body.disposed &&
    e.started!==false && !e.hidden && !e.heroView?.polymorph && (!(e.cloaked || e.burrowed) || e.detected)
}
function near(player,p){
  const b=player.bounds
  return !b || (p.x>=b.x-180 && p.x<=b.x+b.w+180 && p.z>=b.y-180 && p.z<=b.y+b.h+180)
}
function route(player,actor){
  const {body,e}=actor
  const row=player.bindings?.casualties?.[e.ugcRawcode?'wc3_'+e.ugcRawcode:body.kind]
  if(!row)return
  if(!e.ugcModel){
    if(!e.ugcRawcode || body.kind==='wc3_'+e.ugcRawcode ||
        player.bindings.casualties[body.kind]?.model===row.model)return row
    return
  }
  // A map-embedded replacement must never inherit its placeholder unit's
  // blood. pkbHost is assigned only to an actual stock model pack.
  const host=body.pkbHost
  if(!host)return
  const path=host.startsWith('ugc:')?host.slice(4).replaceAll('\\','/'):player.bindings.casualties[host]?.model
  if(path===row.model)return row
}
function specialFor(player,row,reason){
  if(!row?.special || !player.ready(row.special))return
  if(row.site?reason==='under_construction':reason==='blast')return row.special
}

// The actor branch already submits many native death emitters directly.
// Check the actual Death variant and KATV window before suppressing a
// generic contact burst. A later Dissipate alone never owns that contact.
function direct(player,actor,clip,active){
  const {body,e}=actor
  const binding=player.bindings?.actors[e.ugcModel?body.pkbHost:body.kind]
  if(!binding || e.ugcRawcode && e.ugcModel==null && body.kind!=='wc3_'+e.ugcRawcode)return false
  const span=binding.clips[clip]
  if(!span)return false
  for(const node of binding.nodes){
    const link=node.attachment
    if(!player.library.tracks.has(node.path) || active && !body.pkbActive?.has(link?.label??node.name))continue
    if(link){
      if(!link.label.startsWith('SPN'))continue
      if(pkbSample(link.gate,span[0],0)>0 || link.gate.keys.some(([ms,v])=>v>0 && ms>span[0] && ms<=span[1]))return true
    }else if(nativeDeath.test(node.rule) && pkbGate(node,span[0],0,clip))return true
  }
  return false
}

export function ownsPkbCasualty(player,event,actor){
  const reason=event.deathType??'normal'
  if(!player?.enabled || event.type!=='blast' || event.restored || excluded.has(reason) ||
      !visible(actor) || !actor.body.rig?.visible || event.subject?.id!==actor.e.id)return false
  const row=route(player,actor)
  if(specialFor(player,row,reason))return true
  if(reason==='under_construction' || actor.e.morphTarget && actor.body.spec.building)return false
  const clip=selectWc3Clip(actor.body.clips,actor.body.spec,'death',actor.e)
  if(!clip)return false
  if(row?.events?.some(ev=>normalize(ev.clip)===normalize(clip.name) && player.ready(ev.key)))return true
  return (reason==='normal' || actor.body.spec.building) && direct(player,actor,clip.name,false)
}

function session(player){
  let state=sessions.get(player)
  if(!state){
    state={cancels:new Map(),losses:new WeakMap()}
    sessions.set(player,state)
  }
  return state
}

// All SPN origins in the catalogue are independent (parent=-1). Freeze
// the event transform once so corpse motion and the shrinking site do not
// drag the explosion under the ground.
function spawn(player,body,key,start,id,pivot){
  const matrix=getObjectWorldMatrix(body.rig),m=matrix.elements
  const point=new Vector3()
  if(pivot)point.fromArray(pivot)
  point.applyMatrix4(matrix)
  const scale=Math.hypot(m[0],m[1],m[2])
  const dir=new Vector3(m[8],0,m[10]).normalize()
  const model=player.bindings.effects[key],birth=model.clips.Birth
  const life=(birth[1]-birth[0])*.001
  let duration=life
  for(const n of model.nodes){
    const track=player.library.tracks.get(n.path)
    const end=track.loopStart<0?track.frames.length/track.fps:life+(track.frames.length-track.stop)/track.fps
    duration=Math.max(duration,end)
  }
  return {point,dir,scale,key,start,id,life,duration,tint:body.pkbTint}
}

function play(player,fx,time){
  const age=time-fx.start
  if(age<0 || age>=fx.duration || !near(player,fx.point))return false
  player.render(fx.key,fx.point,fx.dir,age,fx.life,fx.scale,fx.id,fx.tint)
  return true
}

// Only the observable scrap event precedes removal of the site. Retain
// the world transform, never the discarded actor or its hidden state.
export function queuePkbCancel(player,event,actor,time){
  if(!player?.enabled || event.type!=='ready' || event.style!=='wc_build_cancel' ||
      !visible(actor) || !actor.body.rig || actor.body.dead || actor.e.id!==event.siteId)return false
  const row=route(player,actor)
  if(!row?.site || !row.special || !player.ready(row.special))return false
  const queue=session(player).cancels
  if(!queue.has(event.siteId))queue.set(event.siteId,
    spawn(player,actor.body,row.special,time,'cancel:'+event.siteId))
  return true
}

function closeFallback(loss){
  if(loss.effects)loss.effects.visible=false
  const accent=loss.motion.art
  if(accent && !accent.luminous)accent.group.visible=false
}

function setup(player,loss){
  const {actor,motion}=loss
  const row=route(player,actor),special=specialFor(player,row,motion.reason)
  const state={pending:[],running:[],death:motion.tracks.death?.name}
  if(special)state.pending.push({key:special,start:0})
  for(const event of row?.events??[]){
    const spirit=spiritClip.test(event.clip)
    if(!spirit && (special || motion.working))continue
    const clip=spirit?motion.tracks.spirit:motion.tracks.death
    if(!clip || normalize(clip.name)!==normalize(event.clip))continue
    // Wc3Loss maps the complete Dissipate sequence to three seconds.
    const offset=event.delay*.001
    const start=spirit?motion.fallTime+offset*3/clip.duration:offset/motion.speed
    state.pending.push({key:event.key,pivot:event.pivot,start,spirit})
  }
  return state
}

export function drawPkbCasualties(player,actors,time){
  if(!player.enabled)return
  const {cancels,losses}=session(player)
  for(const [id,fx] of cancels)if(!play(player,fx,time))cancels.delete(id)
  if(!player.fallen)return
  for(const [id,loss] of player.fallen){
    const {actor,motion,event}=loss
    if(!motion?.tracks || actors.has(id) || motion.noRupture || event.restored || motion.restored ||
        !actor.body.dead || !actor.body.rig || !visible(actor) || !actor.body.kind?.startsWith('wc3_') ||
        excluded.has(motion.reason))continue
    const age=Math.max(time-loss.start,motion.age??0)
    let state=losses.get(loss)
    if(!state){
      if(!near(player,actor.base.position) || !actor.body.rig.visible || loss.opacity<=0)continue
      state=setup(player,loss)
      losses.set(loss,state)
    }
    if(state.done)continue
    if(!state.owned && age<=motion.fallTime && state.death && direct(player,actor,state.death,true)){
      state.owned=true
      closeFallback(loss)
    }
    for(let i=state.pending.length-1;i>=0;i--){
      const item=state.pending[i]
      if(age<item.start)continue
      state.pending.splice(i,1)
      // Never resurrect a past burst when the camera returns, a texture
      // arrives late, a corpse becomes visible or the timeline is sought.
      if(age-item.start>.25 || !actor.body.rig.visible || loss.opacity<=0 ||
          !player.ready(item.key) || !near(player,actor.base.position))continue
      const fx=spawn(player,actor.body,item.key,item.start,'death:'+id+':'+i,item.pivot)
      state.running.push(fx)
      if(item.spirit)state.spirit=true
      else {
        state.owned=true
        closeFallback(loss)
      }
    }
    // A hero's torso fades before the end of the native Dissipate. Let
    // that already spawned child finish while the visible loss still exists.
    if(state.spirit && motion.trail)motion.trail.root.visible=false
    for(let i=state.running.length-1;i>=0;i--){
      if(!play(player,state.running[i],age))state.running.splice(i,1)
    }
    state.done=!state.pending.length && !state.running.length && (state.owned || age>motion.fallTime)
  }
}

export function resetPkbCasualties(player){
  sessions.delete(player)
}
