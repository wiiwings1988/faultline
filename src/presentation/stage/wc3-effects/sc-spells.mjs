// All inputs here are already projected for this observer. Persistent areas
// use event time and endpoints; only explicitly attached statuses follow a rig.
import {HZ,hyperionPath,mapSize} from '../../../domain/shared.ts'
import {campaignSpell} from '../../../domain/crosscraft/sc-hero-skills.ts'
import {polar,sat} from './brush.mjs'
import {campaignAnchors} from './sc-anchors.mjs'
import {spark} from './flight.mjs'
import {TAU,lift,flowBeads} from './spell-shared.mjs'
import {terranSpells} from './sc-terran.mjs'
import {zergSpells} from './sc-zerg.mjs'
import {protossSpells} from './sc-protoss.mjs'
import {detonate} from './sc-shared.mjs'

// PLACEHOLDER_SC2. Use the supplied models only for corresponding skills.
// SCX retains its own radius, rank, wind-up, attachment and impact clock.
const native={
  scx_marshal_w:'time_warp',scx_bastion_q:'kd8_charge',scx_shade_q:'snipe',
  scx_shade_e:'cloak_toggle',scx_matron_w:'transfusion',scx_matron_e:'build_creep_tumor',
  scx_ram_q:'abduct',scx_flicker_q:'blink',scx_oracle_q:'psi_storm',
  scx_oracle_w:'hallucination',scx_oracle_e:'feedback',
}
const painters={...terranSpells,...zergSpells,...protossSpells}
const impacts={nuclear:1.45,apocalypse:1.05,tunnel:.82,carrier:.78,frag:.6,artillery:.55,salvo:.45,nest:.85}
const targetOnly=new Set(['snipe','phaseGun','scatter','sever','tongue','feedback','transfusion','dominate','symbiote','evolve'])
const fieldChannels=new Set(['nuclear','tunnel','carrier','apocalypse','salvo','whirl'])
const attached=new Set(['whirl','emitter','dominate','symbiote'])
const hasMark=mark=>mark==='symbiote'||mark==='possession'||mark==='prison'

export function hasCampaignStatus(e){
  const view=e?.heroView
  return e?.kind==='scx_emitter' || view?.scRadar?.length ||
    (e?.kind==='scx_hero_weaver' && view?.spinning) || view?.effectMarks?.some(hasMark)
}

// Resolve persistent marks anew on every frame. This also handles an actor
// first seen halfway through a spin, losing a dispellable buff or disappearing.
export function drawCampaignStatus(b,e,p,t,palettes,reduced){
  const view=e.heroView
  if(e.kind==='scx_emitter')terranSpells.emitter(b,{p,pal:palettes.blood,reduced},t,0,1,false)
  if(e.kind==='scx_hero_weaver' && view?.spinning){
    protossSpells.whirl(b,{p,pal:palettes.moon,radius:72,reduced},t,0,1)
  }
  for(const mark of view?.effectMarks??[]){
    if(mark==='symbiote'){
      zergSpells.symbiote(b,{p,pal:palettes.plague,reduced},t,0,1,false)
    }else if(mark==='possession'){
      terranSpells.dominate(b,{p,start:p,pal:palettes.sky,reduced},t,0,1)
    }else if(mark==='prison'){
      const top=lift(p,51),n=reduced?3:5
      for(let i=0;i<n;i++){
        const a=TAU*i/n+t*.27
        const edge=polar(p,19,a,22)
        b.line(p,edge,1.12,palettes.night[0],.77)
        b.line(edge,top,1.15,palettes.night[1],.63)
      }
      b.glow(top,7,palettes.night[0],.85)
    }
  }
}

function clearCast(layer,f,plan){
  let kept=0
  for(const s of layer.active){
    if(s.id===f.spellId && s.phase!=='hit'){
      // If fog hides the caster, only the exact observed marker can end.
      // Never terminate a different player's cast based on identity guesses.
      const byTarget=plan.mode==='follow' && f.targetId!=null
      const sameSource=s.source!=null && f.shooterId!=null
      const samePoint=Math.hypot(s.p.x-(f.tx??f.x),s.p.z-(f.ty??f.y))<1
      if((sameSource ? s.source===f.shooterId : byTarget ? s.target===f.targetId : samePoint) &&
          (!byTarget || f.phase!=='end' || s.target===f.targetId))continue
    }
    layer.active[kept++]=s
  }
  layer.active.length=kept
}

export function queueCampaignSpell(layer,f,time,plan,pal){
  const {mode,shape}=plan
  if(shape==='radar'||shape==='broadcast')return // snapshot-only, no stale pings
  const end=f.phase==='end',hit=f.phase==='hit'
  if(end || (!hit && (mode==='aura'||mode==='follow'||fieldChannels.has(shape))))clearCast(layer,f,plan)
  const born=f.tick==null?time:f.tick/HZ
  const source=f.shooterId,target=f.targetId
  const model=native[f.spellId]
  if(end && model==='cloak_toggle'){
    const at=layer.actorPoint(source,16)
    if(at)layer.campaignArt?.(model,at,at,born,{shooterId:source,style:'cloak_off'})
  }
  if(end) {
    if(f.interrupted && source!=null){
      const p=layer.actorPoint(source)
      if(p)layer.push({phase:'end',start:p,p,plan:{shape:'interrupt',mode:'flash',tone:plan.tone},
        radius:26,pal,seed:f.id??1,life:.23,born})
    }
    return
  }
  // Ignore projected-out victims. A hidden caster must never gain a
  // fabricated beam that points back into fog from a still visible victim.
  if(target==null && (f.spellArt==='recipient' || f.spellArt==='spawn' || hit && f.spellArt==='pulse' ||
      (!hit && targetOnly.has(shape))))return
  const seconds=f.seconds>0?Math.min(60,f.seconds):plan.life
  const life=f.spellArt ? seconds : hit ? (shape==='resurge'||shape==='capacitor'?seconds:impacts[shape]??.38) :
    shape==='prison'?.85:mode==='flash'||shape==='hyperion'||shape==='frag'?plan.life:seconds
  const track=f.spellArt==='recipient'||shape==='biomass'||shape==='fury'?target:hit && shape!=='resurge' && shape!=='capacitor' ? undefined :
    mode==='aura'||shape==='odin'||shape==='dragoon'?source:
      mode==='follow'||shape==='capacitor'||shape==='evolve'?target:undefined
  const detached=!hit && track==null && (mode==='aura'||mode==='follow')
  const {start,p,impact,shooter,launch}=campaignAnchors(layer,f,shape)
  const seed=f.id??target??source??1
  const base={id:f.spellId,phase:f.phase,start,p,impact,plan,pal,source,target,born,seed,
    cue:f.spellArt,fromId:f.fromId,radius:f.radius>0?Math.min(600,f.radius):26}
  if(shape==='hyperion' && !hit && source!=null){
    const {width,height}=mapSize(layer.map)
    base.route=hyperionPath(f,{x:p.x,y:p.z},campaignSpell(f.spellId).power,width,height)
  }
  if(hit && (f.spellArt==='recipient' && (shape==='dash'||shape==='charge'||shape==='leap') ||
      (shape==='scatter' || shape==='symbiote' || shape==='lead' && f.spellArt==='pulse') && f.fromId==null)){
    // A hidden host cannot anchor a ray. Keep only the public contact.
    if(target!=null)layer.push({...base,contactOnly:true,life:Math.min(life,.35)})
    return
  }
  if(launch && shape==='snipe'){
    // A rifle shot from an earlier tick is an independent attack.
    const snipes=layer.scxSnipes??=new Map()
    if(snipes.size>=64)snipes.delete(snipes.keys().next().value)
    snipes.set(source,{target,born})
    for(let i=layer.active.length-1;i>=0;i--){
      const current=layer.active[i]
      if(current.id==='shade-rifle' && current.source===source &&
          (current.born+current.life<=born || current.target===target &&
          Math.abs(current.born-born)<1e-6))layer.active.splice(i,1)
    }
  }
  if((!hit && shape!=='cliff') || shape==='resurge')shooter?.body?.spellRelease?.(f.spellId,born,false)
  // Successful recruits and echoes have their own placement events.
  // Older recordings with only a cast still get one arrival marker.
  if(!hit && (shape==='muster'||shape==='brood') && source!=null && layer.active.some(s=>
      s.cue==='spawn' && s.id===f.spellId && s.source===source && s.born===born))return
  if(model==='hallucination' && !f.spellArt)return // the original is never a copy
  if(source==null && !hit && targetOnly.has(shape)){
    layer.push({...base,contactOnly:true,life:.3})
    return
  }
  if(model && layer.campaignArt) {
    const phase=f.spellArt==='expire'?'end':model==='kd8_charge'&&!hit?'depart':hit&&!f.spellArt?'impact':undefined
    // Hallucination birth/death is tied to the copy. Pulls preserve the
    // target's original position even though the simulation has moved it.
    const aim=phase==='end'?p:impact??p
    const from=model==='blink'?layer.b.floor(start.clone(),1):start
    const options={radius:f.radius,seconds:f.seconds,shooterId:source,targetId:phase==='end'?undefined:target,
      phase,sourceKind:f.sourceKind,travelSeconds:model==='kd8_charge'?plan.life:undefined,
      fixedImpact:model==='snipe'||model==='feedback'}
    if(model==='build_creep_tumor' && layer.campaignArt(model,from,aim,born,{...options,type:'shot'})) {
      // The seed and the resulting ground birth are separate M3 clips.
      layer.campaignArt(model,from,aim,born,{...options,delay:.36})
      return
    }
    if(layer.campaignArt(model,from,aim,born,options)){
      if(model!=='kd8_charge'||hit)return
      // Preserve the warning boundaries, but not a second projectile.
      layer.push({...base,life:plan.life,nativeFlight:true})
      return
    }
  }
  if(!hit && attached.has(shape)){
    // Snapshot-owned emitter, spinning blades, crown or symbiote already
    // draw on the current actor. The cast can contribute only a transfer.
    if((shape==='symbiote' || shape==='dominate') && launch && impact && start.distanceTo(impact)>25)
      layer.push({...base,transfer:true,life:.44})
    return
  }
  if(shape==='tunnel' && !hit && shooter?.base){
    // The embarkation radius belongs to the summoner, not to the exit.
    const entrance=layer.actorPoint(source,1)
    if(entrance)layer.push({...base,p:entrance,entrance:true,life})
  }
  layer.push({...base,track,launch,hand:false,life:detached?Math.min(.5,life):life})
}

export function drawCampaignSpell(b,s,t){
  const u=sat(t/s.life),f=sat((s.life-t)*6)
  if(s.contactOnly){
    spark(b,s.impact??lift(s.p,16),s.pal,u,13,s.seed,s.reduced?3:6)
    return
  }
  if(s.transfer){
    flowBeads(b,s.start,s.impact,t,s.pal,f,4,18,2)
    return
  }
  if(s.cue==='expire'){
    // A clone dissipates or a form is shed; it must not replay activation.
    const q=lift(s.p,12+25*u)
    b.arc(q,24*(1-u),0,TAU,.95,s.pal[1],f*.65)
    b.glow(q,22*(1-u),s.pal[0],f*.56)
    return
  }
  if(s.entrance){
    b.arc(s.p,s.radius,0,TAU,1.12,s.pal[0],.67*f,1,true)
    b.arc(s.p,Math.max(1,s.radius*(1-u)),0,TAU,.88,s.pal[1],.58*f,2,true)
    return
  }
  if(s.plan.shape==='whirl'){
    b.arc(s.p,s.radius*(.78+.22*u),0,TAU,1.2,s.pal[1],(1-u)*.56,2,true)
    return
  }
  const paint=painters[s.plan.shape]
  if(paint)paint(b,s,t,u,f,s.phase==='hit')
  else detonate(b,s,u,22)
}
