import test from 'node:test'
import assert from 'node:assert/strict'
import {Group,Vector3} from 'three'
import {Sim} from '../src/domain/sim.ts'
import {ALL_DEATH_TYPES,HZ} from '../src/domain/shared.ts'
import {WC3_UNIT_SPECS as specs} from '../src/units/wc3-catalog.ts'
import {applyContact,contactColor,corpsePhase,deathTracks,newContact,syncVisibleCorpses,
  wcDeathStyle,wcImpactStyle,Wc3Loss} from '../src/presentation/models/wc3/casualty.mjs'

// Spawn reinforcements through the campaign driver. All later damage, FX,
// sight, death and corpse events come from Sim.step and Observer.frame.
function encounter() {
  const seats=['wc_human','wc_undead'].map((race,team)=>({
    race,team,side:team,slotIndex:1,name:race,rules:'warcraft',kind:'human',aiProfile:'none',
  }))
  const ids=[]
  let victim
  const scenario={
    init(w) {
      for (let i=0;i<6;i++) ids.push(w.add('wc3_hrif',0,{x:780-(i%2)*46,y:386+Math.floor(i/2)*44}).id)
      victim=w.add('wc3_ugho',1,{x:945,y:430})
    },
    step(){},snapshot(){return {}},
  }
  const sim=new Sim('sc2','training','sc2','wc_human','wc_undead','none',scenario,seats,'legacy',17,true)
  sim.command({action:'attack',ids,target:victim.id},0)
  const frames=[]
  for (let tick=0;tick<12*HZ;tick++) {
    sim.step()
    const frame=sim.frame(0)
    frames.push(frame)
    if (frame.fx.some(f=>f.type==='blast' && f.subject?.id===victim.id)) break
  }
  const fatal=frames.at(-1)
  const blast=fatal.fx.find(f=>f.type==='blast' && f.subject?.id===victim.id)
  assert.ok(blast,'combat must cause a visible loss')
  return {sim,frames,fatal,blast,ids}
}

test('visible hits recoil away from the incoming shot without moving the actor',()=>{
  const {frames,blast}=encounter()
  const hit=frames.flatMap(frame=>frame.fx).find(f=>f.type==='hit' && f.subject?.id===blast.subject.id)
  const spec=specs[hit.subject.kind]
  assert.ok(hit.hitDamage>0 && Math.cos(hit.hitAngle)<0)
  assert.equal(wcImpactStyle(spec,hit),'ichor')
  const body={spec,root:new Group(),rig:new Group(),flash:new Vector3(),entity:hit.subject,
    reaction:newContact(hit,spec,hit.tick/HZ)}
  const at=hit.tick/HZ
  applyContact(body,at+.06)
  assert.ok(body.flash.length()>0)
  assert.ok(body.rig.rotation.z<0)
  assert.equal(body.root.position.length(),0)
  applyContact(body,at+.3)
  assert.equal(body.flash.length(),0)
  assert.equal(body.reaction,undefined)
})

function retainedBody(blast) {
  const spec=specs[blast.subject.kind]
  const clips=new Map(['Death 1','Decay Flesh','Decay Bone'].map((name,i)=>
    [name.toLowerCase(),{name,duration:i?60:1.63}]))
  const body={spec,kind:spec.id,clips,entity:blast.subject,root:new Group(),rig:new Group(),flash:new Vector3(),
    pose(clip){this.active=clip;return this.anim={time:0}},sample(){}}
  const motion=new Wc3Loss(body,blast,blast.tick/HZ)
  return {event:blast,actor:{body},motion,life:motion.duration}
}

test('an actual ghoul loss transfers to flesh and bones, then a raise command removes the same body',()=>{
  const {sim,fatal,blast}=encounter()
  const record=fatal.corpses.find(c=>c.id===blast.subject.id)
  assert.equal(record.created,blast.tick)
  assert.equal(record.until,blast.corpseUntil)
  assert.equal(record.until-record.created,90*HZ)
  const loss=retainedBody(blast), fallen=new Map([[record.id,loss]])
  const sync=frame=>syncVisibleCorpses(frame,fallen,()=>assert.fail('must reuse the dead actor'),id=>fallen.delete(id))
  sync(fatal)
  assert.equal(loss.life,90)
  for (const [at,clip] of [[.5,'Death 1'],[1.95,'Decay Flesh'],[4.5,'Decay Bone']]) {
    while (sim.world.tick<record.created+at*HZ) sim.step()
    const frame=sim.frame(0)
    sync(frame)
    loss.motion.update(frame.tick/HZ-loss.motion.start)
    assert.equal(loss.actor.body.active.name,clip)
  }
  const necro=sim.world.add('wc3_unec',0,{x:record.x-45,y:record.y})
  sim.world.refresh()
  sim.command({ids:[necro.id],action:'ability',ability:'hero:cast:Arai',x:record.x,y:record.y})
  assert.equal(sim.world.heroes.windupRemaining(necro),.5)
  for(let i=0;i<10;i++)sim.step()
  const after=sim.frame(0)
  sync(after)
  assert.ok(after.entities.some(e=>e.kind==='wc3_uske'))
  assert.equal(fallen.size,0)
})

test('a real move into fog removes the visible body, returning restores it until its original expiry',()=>{
  const {sim,ids,fatal,blast}=encounter()
  const fallen=new Map()
  const restore=record=>{
    const loss=retainedBody(blast)
    loss.motion.restored=true
    fallen.set(record.id,loss)
    return loss
  }
  const sync=frame=>syncVisibleCorpses(frame,fallen,restore,id=>fallen.delete(id))
  sync(fatal)
  const id=blast.subject.id
  assert.equal(fallen.size,1)
  const moveTo=x=>{
    sim.command({action:'move',ids,x,y:430},0)
    for(let i=0;i<10*HZ;i++) sim.step()
    const view=sim.frame(0)
    sync(view)
    return view
  }
  moveTo(200)
  assert.equal(fallen.size,0)
  const revealed=moveTo(780)
  assert.ok(!revealed.fx.some(e=>e.type==='blast' && e.subject.id===id))
  const loss=fallen.get(id)
  loss.motion.update(revealed.tick/HZ-loss.motion.start)
  assert.equal(loss.actor.body.active.name,'Decay Bone')
  assert.equal(corpsePhase(loss.motion.corpse,blast.corpseUntil/HZ-.01).name,'bones')
  while (sim.world.tick<blast.corpseUntil-1) sim.step()
  sync(sim.frame(0))
  assert.equal(fallen.size,1)
  sim.step()
  sync(sim.frame(0))
  assert.equal(fallen.size,0)
})

test('hero and alternate endings preserve the original form and avoid idle resurrection',()=>{
  const clips=new Map(['Death 1','Death Alternate 1','Dissipate','Dissipate Alternate'].map(name=>[name.toLowerCase(),{name}]))
  const hero=deathTracks(clips,specs.wc3_Edmm,{})
  assert.equal(hero.death.name,'Death Alternate 1')
  assert.equal(hero.spirit.name,'Dissipate Alternate')
  assert.equal(deathTracks(clips,specs.wc3_Edem,{}).spirit.name,'Dissipate')
  assert.equal(deathTracks(new Map([['stand 1',{name:'Stand 1'}]]),specs.wc3_npn1,{}).death,undefined)
})

test('cause-specific styles cover every death category and four spell elements',()=>{
  const unit=specs.wc3_hfoo
  for (const deathType of ALL_DEATH_TYPES) {
    const expected=deathType==='fire'?'char':['blast','under_construction'].includes(deathType)?'explode':'collapse'
    assert.equal(wcDeathStyle(unit,{deathType}),expected,deathType)
  }
  assert.equal(wcDeathStyle(specs.wc3_hbar,{deathType:'normal'}),'explode')
  const elements=['frost','poison','death','holy'].map(hitElement=>contactColor({hitElement}).join(','))
  assert.equal(new Set(elements).size,4)
})
