// PLACEHOLDER_WC3. Supplemental actions are addressed by the recorded spell
// or attack slot. No matching by translated name, faction or visual style.
import {Vector3} from 'three'
import {getObjectWorldMatrix} from '../../models/wc3/pose-cache.mjs'

const sessions=new WeakMap(),sockets=new WeakMap()
const at=new Vector3(),direction=new Vector3()
const outside=(p,b)=>b && (p.x<b.x-130 || p.x>b.x+b.w+130 || p.z<b.y-130 || p.z>b.y+b.h+130)

export function pkbActionKeys(bindings,keys) {
  const warm=bindings?.actions?.warm
  const result=new Set()
  if (warm)for(const key of keys){
    // HeroResources adds wcfx_s<rawcode> even when the ability lacks a
    // standalone triangle mesh, e.g. the Necromancer's Unholy Frenzy.
    const id=key.startsWith('wcfx_s')?key.slice(6):key
    for(const name of warm[id]??[])result.add(name)
  }
  return result
}

function available(player,session,key) {
  if (player.ready(key))return true
  if (!session.requested.has(key) && player.bindings.effects[key]) {
    session.requested.add(key)
    void player.prepare([key])
  }
  return false
}

function overhead(actor) {
  const {body,base}=actor
  if(body?.rig){
    let ref=sockets.get(body.rig)
    if (ref===undefined) {
      ref=null
      body.rig.traverse(n=>{
        if (!ref && !n.isMesh && n.name?.replaceAll(' ','_').toLowerCase()==='overhead_ref')ref=n
      })
      sockets.set(body.rig,ref)
    }
    if (ref)return at.setFromMatrixPosition(getObjectWorldMatrix(ref))
  }
  if (base.getWorldPosition)base.getWorldPosition(at)
  else at.copy(base.position)
  at.y+=(actor.flyLift??0)+(body?.bounds?.maxY??32)
  return at
}

function locate(actor,mount,point) {
  if (!actor?.base)return point
  if (mount==='overhead')return overhead(actor)
  if (mount==='weapon')return actor.body?.muzzleWorld?.()??point
  if (mount==='origin')return actor.base.getWorldPosition?.(at) ?? actor.base.position
  return actor.body?.impactWorld?.()??point
}

function visible(actor,bounds) {
  const e=actor?.e
  return !!(e && e.hp>0 && e.started!==false && actor.base && actor.base.visible!==false &&
    actor.body?.root?.visible!==false && !actor.body?.dead && !e.hidden &&
    (!(e.cloaked||e.burrowed)||e.detected) && !outside(actor.base.position,bounds))
}

function persistent(player,session,actor,id) {
  const role=player.bindings.actions.spells[id]?.[0]
  if (!role || !available(player,session,role.key))return
  const seed=id+'@'+actor.e.id
  let state=session.status.get(seed)
  if (!state || state.actor!==actor){
    state={actor,start:session.time}
    session.status.set(seed,state)
  }
  state.frame=player.frame
  const point=locate(actor,role.attach||'origin',actor.base.position)
  state.played=player.render(role.key,point,null,session.time-state.start,Infinity,1,seed,actor.body?.pkbTint)
}

export function drawPkbActions(player,actors,time) {
  if (!player?.enabled || !player.bindings?.actions || !actors)return
  let session=sessions.get(player)
  if (!session || time<session.time || session.actors!==actors || session.frame<player.frame-1) {
    session={actors,requested:new Set(),status:new Map(),impacts:new Map()}
    sessions.set(player,session)
  }
  session.time=time
  session.frame=player.frame
  // These are public recipient states, so a re-entry to sight can restore
  // the art without recovering or identifying the hidden original caster.
  for(const actor of actors.values()){
    const e=actor.e
    if(!e || e.ugcModel || e.ugcRawcode)continue
    const frenzy=e.heroView?.effectMarks?.includes('blood')
    if (!(frenzy || e.unsummoning) || !visible(actor,player.bounds))continue
    if (frenzy)persistent(player,session,actor,'Auhf')
    if (e.unsummoning)persistent(player,session,actor,'Auns')
  }
  for(const [id,state] of session.status)if(state.frame!==player.frame)session.status.delete(id)
  // The release event ends before these authored Birth clips. Continue
  // just the impact, frozen at contact, without extending the weapon event.
  for(const [id,hit] of session.impacts){
    const age=time-hit.start
    if (age<0 || age>=hit.life || outside(hit.at,player.bounds) ||
        hit.target!=null && !visible(actors.get(hit.target),player.bounds)){
      session.impacts.delete(id)
      continue
    }
    player.render(hit.key,hit.at,null,age,hit.life,1,id,hit.tint)
  }
}

function weaponRole(session,table,s) {
  if (s.source==null)return
  const actor=session.actors.get(s.source)
  const raw=s.ugcRawcode??s.weaponRaw
  const role=table.weapons[raw+':'+(s.weaponSlot??1)]
  if (!role)return
  if (s.ugcModel || s.ugcRawcode || actor?.e?.ugcRawcode || actor?.e?.ugcModel) {
    // Only exact stock prebuilt models have pkbHost. A basename or a
    // custom W3U unit that happens to use the same rig is insufficient.
    if (!s.ugcRawcode || !s.ugcModel || actor?.e?.ugcRawcode!==s.ugcRawcode ||
        actor.e.ugcModel!==s.ugcModel || actor.body?.pkbHost!==role.host)return
  } else if (!role.native)return
  return role
}

function projectile(player,s,key,to,age,seed) {
  if (!s.start || !(s.travel>0))return false
  const u=Math.min(1,age/s.travel)
  const arch=s.arch??0
  at.copy(s.start).lerp(to,u)
  at.y+=4*arch*u*(1-u)
  direction.subVectors(to,s.start)
  direction.y+=4*arch*(1-2*u)
  direction.normalize()
  return player.render(key,at,direction,age,s.travel,1,seed,s.pkbTint)
}

function instantImpact(player,session,role,s,point,age,seed) {
  if (s.pkbImpact || !s.confirmed || s.missed || !point || age<s.travel)return
  const birth=player.bindings.effects[role.key].clips.Birth
  const life=(birth[1]-birth[0])/1000
  const t=age-(s.travel??0),id='impact@'+(s.releaseId??seed)
  if (t<0 || t>=life || !player.render(role.key,point,null,t,life,1,id,s.pkbTint))return
  s.pkbImpact=true
  session.impacts.set(id,{key:role.key,start:session.time-t,life,at:point.clone(),target:s.target,tint:s.pkbTint})
}

export function playPkbAction(player,s,point,dir,age,life,seed) {
  const session=player && sessions.get(player)
  if (!session || !player.enabled || session.frame!==player.frame || !(age>=0))return false
  const table=player.bindings.actions
  if (!s.id && !s.attackSpellId) {
    if (!s.flight || !s.weaponRaw)return false
    const role=weaponRole(session,table,s)
    if (!role || !available(player,session,role.key))return false
    if (role.impact){
      // The muzzle and tracer are separate from the target's impact.
      instantImpact(player,session,role,s,point,age,seed)
      return false
    }
    if (projectile(player,s,role.key,point,age,seed))s.pkbPlayed=true
    return !!s.pkbPlayed
  }
  const id=s.attackSpellId??s.id
  const roles=table.spells[id]
  if (!roles || s.phase==='end')return false
  const source=session.actors.get(s.source),target=session.actors.get(s.target)
  if (s.ugcRawcode || s.ugcModel || source?.e?.ugcRawcode || source?.e?.ugcModel)return false
  if (id==='Auhf' || id==='Auns') {
    const active=session.status.get(id+'@'+s.target)
    if (active?.played)s.pkbAction=true
    if (s.pkbAction)return true
  }
  // No extra spell ID is derived from an item colour or an active buff.
  const travel=s.travel??0
  const flying=age<travel
  if (!flying && (s.missed || s.needsHit && !s.confirmed))return !!s.pkbAction
  let previous
  for (const role of roles){
    const key=role.key
    if (key===previous || !available(player,session,key))continue
    if (role.role==='missile') {
      if (!s.flight || !travel)continue
      if (projectile(player,s,key,point,age,seed))s.pkbAction=true
      previous=key
      continue
    }
    if (flying || role.role==='special' && s.phase!=='hit')continue
    const actor=role.role==='caster'?source:target
    if (actor && !visible(actor,player.bounds))continue
    const pos=locate(actor,role.attach,role.role==='caster'?s.start:point)
    if (!pos)continue
    if(player.render(key,pos,dir,age-travel,life-travel,1,seed,actor?.body?.pkbTint))s.pkbAction=true
    previous=key
  }
  return !!s.pkbAction
}
