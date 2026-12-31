// PLACEHOLDER_WC3. Play only CORN nodes bound to the actual visible MDX.
// All sampling is on the match/animation clock, independent of rendering FPS.
import {Quaternion,Vector3} from 'three'
import {getObjectWorldMatrix} from '../../models/wc3/pose-cache.mjs'

const clipCache=new WeakMap(),ruleCache=new WeakMap(),actorsByPlayer=new WeakMap()
const orientation=new Quaternion(),forward=new Vector3()
const metres=50*.375
const workNodes=new Set(['Acolyte_Cast1','Acolyte_Cast','Acolyte_CastRune','Wisp1','Wisp_Working'])
const bloodNames=new Set(['Air_Blood','AirBlood_Purple','AirBlood_Red','Tauren_Blood','HBlood_Medium'])
const otherBlood=new Set(['burst','spread','cut'])
const normalized=name=>name.trim().replace(/\s+/g,' ').toLowerCase()

function clipTable(binding) {
  let table=clipCache.get(binding)
  if (table)return table
  const clips=new Map()
  for (const [name,[start,end]] of Object.entries(binding.clips)){
    if (!(end>start))continue
    clips.set(normalized(name),{name,start,end,duration:(end-start)/1000,once:binding.once?.includes(name)})
  }
  function choose(prefix) {
    return clips.get(prefix) ?? clips.get(prefix+' 1') ??
      [...clips.values()].find(c=>normalized(c.name).startsWith(prefix+' '))
  }
  const birth=choose('birth'),stand=choose('stand')??choose('walk'),death=choose('death')
  table={clips,birth,stand,death}
  clipCache.set(binding,table)
  return table
}

function at(clip,age,loop) {
  if (!clip || age<0 || !loop && age>=clip.duration)return
  const local=loop?age%clip.duration:age
  return {name:clip.name,ms:clip.start+1000*local}
}

// A missile's lifetime ends at contact. When available the Death interval
// starts then, never while it is still in flight.
export function pkbClip(binding,ageSec,lifeSec=Infinity) {
  if (!binding?.clips || !(ageSec>=0))return
  const {birth,stand,death}=clipTable(binding)
  if (!birth && !stand)return at(death,ageSec,false)
  if (ageSec>=lifeSec)return at(death,ageSec-lifeSec,false)
  if (birth && ageSec<birth.duration)return at(birth,ageSec,false)
  return at(stand,ageSec-(birth?.duration??0),!stand?.once)
}

function previous(keys,t) {
  let i=0,j=keys.length-1
  while(i<j){
    const m=(i+j+1)>>1
    if(keys[m][0]>t)j=m-1
    else i=m
  }
  return i
}

// Keys contain the absolute MDX time then one or more components. GLBS
// channels instead run continuously across changes of animation.
export function pkbSample(track,ms,elapsedSec,component=0,fallback=0) {
  if (!track?.keys?.length)return fallback
  const {keys,period,mode}=track
  const t=period<0?ms:period?(elapsedSec*1000)%period:0
  const i=previous(keys,t), a=keys[i], b=keys[i+1]
  const x=a[component+1]??fallback
  if (!mode || !b || t<=a[0])return x
  return x+((b[component+1]??fallback)-x)*(t-a[0])/(b[0]-a[0])
}

function ruleGate(node,name) {
  if (!node.rule || !name)return true
  let states=ruleCache.get(node)
  if (!states)ruleCache.set(node,states=new Map())
  if (states.has(name))return states.get(name)
  const clip=' '+normalized(name)+' '
  let enabled=true,weight=-1
  for (const statement of node.rule.split(',')) {
    const [condition,mode]=statement.split('=')
    if (!condition || !mode)continue
    const key=normalized(condition)
    const priority=key==='always'||key==='allways'?0:clip.includes(' '+key+' ')?key.length:-1
    if (priority>=0 && priority>=weight) {
      enabled=normalized(mode)==='on'
      weight=priority
    }
  }
  states.set(name,enabled)
  return enabled
}

export function pkbGate(node,ms,elapsedSec,clipName) {
  const {KPPV,KPPE,KPPA}=node.gates??{}
  // Visibility keys and authored clip rules are separate restrictions.
  // KPPE often supplies just a short muzzle pulse within an Attack.
  return ruleGate(node,clipName) && pkbSample(KPPV,ms,elapsedSec,0,1)>0 &&
    pkbSample(KPPE,ms,elapsedSec,0,1)>0 && pkbSample(KPPA,ms,elapsedSec,0,1)>0
}

function enabled(node,clip,ms,elapsed,previousMs) {
  if (pkbGate(node,ms,elapsed,clip.name))return true
  // A short emission pulse may begin and end between two displayed poses.
  // Pick it up once, without replaying an earlier clip, pause or seek.
  const rate=node.gates?.KPPE
  if (!rate || rate.period>=0 || !(ms>previousMs && ms-previousMs<=250))return false
  const keys=rate.keys
  for (let i=previous(keys,previousMs)+1;i<keys.length && keys[i][0]<ms;i++) {
    if(keys[i][1]>0 && pkbGate(node,keys[i][0],elapsed,clip.name))return true
  }
  return false
}

function tail(player,body,node,state,time) {
  if (!state)return
  // Close emission at the last valid pose. The player owns the residual
  // particles, and reclaims them when submission stops on loss of sight.
  state.open=false
  player.play(node,state.key,state.point,state.scale,state.yaw,time-state.born,false,0,1,body.pkbTint)
}

function playNode(player,actor,node,owner,clip,ms,time,slot,loss) {
  const {body,e}=actor
  const spin=body.kind==='wc3_Obla' && node.name==='BladeStorm'
  const elapsed=time-owner.start, link=node.attachment
  let state=owner.nodes[slot],open=false
  if (link) {
    // KATV belongs to the host's sequence. A child has its own clock and
    // KPPE/KPPV gates, never the host's absolute milliseconds.
    let active=pkbSample(link.gate,ms,elapsed)>0
    if (link.wisp!=null) {
      const occupied=body.mine?.slots
      active=active && !loss && (e.build??1)>=1 && (occupied==null || !!(occupied & (1<<link.wisp)))
    } else {
      // The linked SPN records are one-shot death attachments. A restored
      // corpse must not bleed again, nor can two hosts own the same burst.
      active=active && !!loss && !owner.blood && !loss.motion?.splatter &&
        !(loss.motion?.reason!=='normal' && otherBlood.has(loss.motion?.artProfile?.accent?.kind))
    }
    if (active) {
      const start=owner.links[slot]??=time
      const child=pkbClip(link,time-start)
      if (child) {
        ms=child.ms
        open=pkbGate(node,ms,time-start,child.name)
      }
    } else owner.links[slot]=undefined
  } else {
    const stopped=e.halted && /^(Human|Orc)BuildingBirth(?:_|$)/.test(node.name)
    // The close-up Wisp1 node has the same name as a field work node,
    // but its own Portrait clip is continuously active.
    const worker=body.kind==='wc3_ewsp' || body.kind==='wc3_uaco'
    const working=!worker || !workNodes.has(node.name) || !!e.work && !e.moving
    const covered=loss && bloodNames.has(node.name) &&
      (loss.motion?.splatter || loss.motion?.reason!=='normal' && otherBlood.has(loss.motion?.artProfile?.accent?.kind))
    open=!stopped && working && !covered && (!spin || body.action==='spin') &&
      enabled(node,clip,ms,elapsed,owner.clip===clip?owner.ms:undefined)
  }
  if (!open)return tail(player,body,node,state,time)
  const parent=link ? body.skeleton?.bones[link.joint] :
    node.parent>=0 ? body.skeleton?.bones[node.joint] : body.rig
  if (!parent)return
  const matrix=getObjectWorldMatrix(parent)
  const m=matrix.elements
  const scale=metres*Math.hypot(m[0],m[1],m[2])*Math.abs(pkbSample(node.scaling,ms,elapsed,0,1))
  if (!(scale>1e-5))return tail(player,body,node,state,time)
  if (!state) {
    const id=link ? link.oid+'.'+node.oid : node.oid
    state=owner.nodes[slot]={key:'actor:'+e.id+':'+body.kind+':'+id,point:new Vector3()}
  }
  const point=state.point.fromArray(node.pivot)
  if (link?.motion) {
    // EntangleWisp's CORN node shares the child bone's pivot. Preserve
    // its local motion relative to the animated host attachment.
    point.x+=pkbSample(link.motion,ms,elapsed)
    point.y+=pkbSample(link.motion,ms,elapsed,1)
    point.z+=pkbSample(link.motion,ms,elapsed,2)
  } else if (!link && node.parentPivot){
    point.x-=node.parentPivot[0]
    point.y-=node.parentPivot[1]
    point.z-=node.parentPivot[2]
  }
  point.x+=pkbSample(node.translation,ms,elapsed)
  point.y+=pkbSample(node.translation,ms,elapsed,1)
  point.z+=pkbSample(node.translation,ms,elapsed,2)
  point.applyMatrix4(matrix)
  forward.set(0,0,1)
  const rotation=link?.rotation??node.rotation
  if (rotation) {
    orientation.set(pkbSample(rotation,ms,elapsed),pkbSample(rotation,ms,elapsed,1),
      pkbSample(rotation,ms,elapsed,2),pkbSample(rotation,ms,elapsed,3,1)).normalize()
    forward.applyQuaternion(orientation)
  }
  forward.transformDirection(matrix)
  // The spin rig has a procedural yaw added to its visible mesh. The
  // graph already rotates its blades and uses only the actor's heading.
  state.yaw=spin?body.root.rotation.y:Math.atan2(forward.x,forward.z)
  state.scale=scale
  if (!state.open)state.born=spin && body.spinStart!=null?Math.min(time,body.spinStart):time
  state.open=true
  const played=player.play(node,state.key,point,scale,state.yaw,time-state.born,true,0,1,body.pkbTint)
  if (played) {
    body.pkbActive.add(link?.label??node.name)
    if (spin)player.activeActors?.add(e.id)
    if (loss && !link && bloodNames.has(node.name))owner.blood=true
  }
}

function actorPose(player,frame,actor,time,loss) {
  const {body,e,base}=actor
  if(e?.ugcRawcode && !e.ugcModel && body?.kind!=='wc3_'+e.ugcRawcode)return
  const binding=body && frame.bindings[e?.ugcModel?body.pkbHost:body.kind]
  if (!binding?.nodes.length || !e || !base || !body.rig?.visible || !body.root?.visible ||
      base.visible===false || e.started===false || e.hidden || e.heroView?.polymorph ||
      (e.cloaked || e.burrowed) && !e.detected || !body.active?.name || !body.anim)return
  if (!loss && (body.dead || e.hp<=0))return
  if (loss && (!body.dead || loss.motion?.noRupture || loss.event?.restored || loss.motion?.restored || loss.motion?.coverage===0 ||
      loss.opacity<=0 || !/^death(?: |$)/i.test(body.active.name)))return
  const bounds=player.bounds,p=base.position
  if (bounds && (p.x<bounds.x-180 || p.x>bounds.x+bounds.w+180 ||
      p.z<bounds.y-180 || p.z>bounds.y+bounds.h+180))return
  const clip=clipTable(binding).clips.get(normalized(body.active.name))
  if (!clip)return
  let owner=frame.owners.get(e.id)
  if (!owner || owner.binding!==binding || owner.rig!==body.rig || owner.loss!==loss) {
    body.pkbActive??=new Set()
    owner={binding,rig:body.rig,body,start:time,loss,nodes:[],links:[]}
    frame.owners.set(e.id,owner)
  }
  owner.revision=frame.revision
  const ms=Math.min(clip.end,clip.start+Math.max(0,body.anim.time)*1000)
  for(let i=0;i<binding.nodes.length;i++)playNode(player,actor,binding.nodes[i],owner,clip,ms,time,i,loss)
  owner.clip=clip
  owner.ms=ms
}

export function drawPkbActors(player,actors,time) {
  const bindings=player?.portrait?player.bindings?.effects:player?.bindings?.actors
  if (!bindings || !actors)return
  let frame=actorsByPlayer.get(player)
  if (frame)for(const owner of frame.owners.values())owner.body.pkbActive?.clear()
  if (!frame || frame.bindings!==bindings || time<frame.time) {
    frame={bindings,owners:new Map(),revision:0}
    actorsByPlayer.set(player,frame)
  }
  frame.time=time
  frame.revision++
  for(const actor of actors.values())actorPose(player,frame,actor,time)
  if (player.fallen)for (const [id,loss] of player.fallen) {
    if (loss.actor && !actors.has(id))actorPose(player,frame,loss.actor,time,loss)
  }
  for(const [id,owner] of frame.owners)if(owner.revision!==frame.revision)frame.owners.delete(id)
}
