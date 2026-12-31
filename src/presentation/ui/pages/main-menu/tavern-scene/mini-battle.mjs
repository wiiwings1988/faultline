import * as T from 'three'
import {buildMiniTerrain} from './mini-terrain.mjs'
import {createMiniFx} from './mini-fx.mjs'
import {makeMiniPaint} from './mini-paint.mjs'
import {buildMiniCommand} from './mini-command.mjs'

// All orders, targets, waves and casualties come from the existing defense
// simulation. These are drawing sizes only, in the orrery's local metres.
export const scaleX=.00318
const scaleZ=.0059
const {sin,cos,atan2,PI}=Math
const pieces={
  sc2_command_center:['command_center',.95,'Stand Work'],
  sc2_mineral:['mineral_field',.214,'Stand'],
  sc2_bunker:['bunker',.414,'Stand'],
  sc2_scv:['scv',.189],
  sc2_marine:['Marine',.194],
  firebat:['firebat',.246],
  medic:['medic',.19],
  wc3_uske:['uske',.243],
  wc3_ugho:['ugho',.255],
  wc3_uabo:['uabo',.417],
  wc3_uskm:['uskm',.279],
  sc2_zergling:['zergling',.238],
  sc2_baneling:['baneling',.217]
}

export function buildMiniBattle(kit,parent){
  const terrain=buildMiniTerrain(kit,parent)
  const toPoint=(x,y,h=0)=>{
    const px=(x-710)*scaleX,pz=(y-256)*scaleZ
    return new T.Vector3(px,terrain.heightAt(px,pz)+h,pz)
  }
  const fx=createMiniFx(parent,toPoint)
  const paint=makeMiniPaint()
  const active=new Map(),spare=new Map()
  let previousTick=-1,age=0

  function figure(id,size,clip,mobile,phase){
    if(id==='command_center'&&kit.makeMenuBase)return buildMiniCommand(kit,parent)
    const stand=clip??(id.startsWith('u')?'Stand 1':'Stand')
    const root=new T.Group()
    parent.add(root)
    const body=kit.collection.place(root,id,size,stand,{base:true,animated:mobile,phase,mini:true})
    paint(body,id)
    const footprint=Math.max(body.userData.fit[0],body.userData.fit[2])
    kit.shade(root,0,.006,0,footprint*1.29,footprint*1.09,.82)
    return {root,body,stand,pose:body.userData.pose}
  }

  // The undead skyline is a backdrop beyond the spawn lanes. It never
  // enters the worker, blocks movement or receives commands.
  if(kit.undead){
    for(const [id,clip,x,z,size,yaw] of [
      ['unp1','Stand Work Upgrade Second',1.58,-.91,1.16,-.72],
      ['uzg1','Stand Upgrade First',1.88,.91,.66,-1.04],
    ]){
      if(!kit.collection.has(id))continue
      const {root,body}=figure(id,size,clip,false,.26)
      root.position.set(x,terrain.heightAt(x,z)-.025,z)
      body.rotation.y=yaw
      kit.glow(root,0,size*.395,.015,size*.77,0x25efba,.46)
    }
  }

  function borrow(e){
    const kind=e.kind
    const [id,size,clip]=pieces[kind]
    const phase=(e.id*.61803398875)%1
    const model=spare.get(kind)?.pop()??figure(id,size,clip,!clip,phase)
    const {root,body}=model
    root.visible=true
    body.position.y=0
    // The opening offsets the visible command centre to align its west
    // hatch with the drop-off anchor (see COMMAND_CENTER_POS).
    const pos=toPoint(e.x+(model.hatchOffset??0),e.y)
    root.position.copy(pos)
    const yaw=atan2(cos(e.angle)*scaleX,sin(e.angle)*scaleZ)
    if(model.rotor){
      body.rotation.y=.21
      body.position.y=.012
    }else if(clip){
      body.rotation.y=id==='mineral_field'?phase*PI:.69
      body.position.y=id==='mineral_field'?-.008:-.021
    }else body.rotation.y=yaw
    return {kind,model,pos,from:pos.clone(),yaw,clip,phase,act:'',elapsed:0,attack:0,
      dead:0,rate:1,tick:-1}
  }

  function recycle(id,unit){
    unit.model.root.visible=false
    if(!spare.has(unit.kind))spare.set(unit.kind,[])
    spare.get(unit.kind).push(unit.model)
    active.delete(id)
  }

  // Prepare one reusable rig per kind before the camera starts moving.
  // Their shaders, textures and bounds will be ready for the first wave,
  // including enemies that may not be in the current snapshot yet.
  async function warm(yieldIfBusy){
    for(const [kind,[id,size,clip]] of Object.entries(pieces)){
      if(!kit.collection.has(id))continue
      const model=figure(id,size,clip,!clip,0)
      // Draw once beneath the opaque shelf during hidden setup. Compiling
      // alone would defer vertex, skeleton and texture binding to the lift.
      model.root.position.y=-1
      spare.set(kind,[model])
      await yieldIfBusy()
    }
    return ()=>{for(const models of spare.values())models[0].root.visible=false}
  }

  // No references to mutable screen coordinates survive the frame callback.
  function accept(frame){
    if(frame.tick===previousTick)return
    previousTick=frame.tick
    age=0
    fx.accept(frame)
    for(const e of frame.entities){
      if(!pieces[e.kind]||e.hp<=0)continue
      let u=active.get(e.id)
      if(!u){
        u=borrow(e)
        active.set(e.id,u)
      }
      u.tick=frame.tick
      if(u.clip)continue
      u.from.copy(u.model.root.position)
      u.pos.copy(toPoint(e.x,e.y))
      const facing=e.firebat?.yaw??e.angle
      u.yaw=atan2(cos(facing)*scaleX,sin(facing)*scaleZ)
      const attack=e.firing||e.attackWindup>0||e.firebat?.mode==='push'||e.firebat?.mode==='basic'
      if(attack)u.attack=.32
      const wc=e.kind.startsWith('wc3_')
      const next=e.healingTarget!=null?'Spell':
        e.gathering?'Work':u.attack>0?(wc?'Attack 1':'Attack'):
        e.moving?(wc?'Walk 1':'Walk'):u.model.stand
      if(u.act!==next){
        u.act=next
        u.elapsed=e.moving&&!attack?u.phase:0
      }
      u.rate=attack?e.attackRate||1:e.moving?e.moveRate||1:1
    }
    for(const [id,u] of active){
      if(u.tick===previousTick||u.dead>0)continue
      // Boarding a bunker or leaving sight is not a death.
      if(!u.clip&&frame.fx.some(f=>f.type==='blast'&&f.subject?.id===id)){
        u.dead=.001
        u.act=u.kind.startsWith('wc3_')?'Death 1':'Death'
        u.elapsed=0
      }else recycle(id,u)
    }
  }

  function update(t,dt){
    terrain.update(t)
    fx.update(dt)
    age+=dt
    const fraction=Math.min(1,age*20)
    for(const [id,u] of active){
      if(u.clip){
        if(u.model.rotor)u.model.rotor.rotation.y=-t*.38
        continue
      }
      const {root,body,pose}=u.model
      if(u.dead>0){
        u.dead+=dt
        if(u.dead>.68){recycle(id,u);continue}
        body.position.y=-.34*T.MathUtils.smoothstep(u.dead,.26,.68)
      }else{
        root.position.lerpVectors(u.from,u.pos,fraction)
        const turn=u.yaw-body.rotation.y
        body.rotation.y+=atan2(sin(turn),cos(turn))*(1-Math.exp(-18*dt))
      }
      u.attack=Math.max(0,u.attack-dt)
      u.elapsed+=dt*(u.dead?1.55:u.rate)
      pose(u.act||u.model.stand,u.elapsed,u.dead>0)
    }
  }
  return {accept,update,warm}
}
