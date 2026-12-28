import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {Sim} from '../src/domain/sim.ts'
import {D,HZ,installLocalRegion,trainingCost,trainingCount,NEUTRAL_TEAM} from '../src/domain/shared.ts'
import {applyFrameDelta,encodeFrameDelta} from '../src/platform/net-protocol.ts'
import {makeLocalRegion} from '../src/domain/field-layout.ts'
import {readWarcraftLayout} from '../src/platform/wc3-map.ts'
import {crosscraftMapPlan} from '../src/domain/crosscraft/map-rules.ts'
import {WC3_UNIT_SPECS} from '../src/units/wc3-catalog.ts'
import {controls} from '../src/application/actions.ts'

function game(rules='warcraft',map='training') {
  const seats=['wc_human','zerg'].map((race,team)=>({
    race,team,side:team,slotIndex:1,name:race,kind:'human',aiProfile:'none',rules,
  }))
  const sim=new Sim('sc2',map,'sc2','wc_human','zerg','none',undefined,seats,'legacy',33)
  const w=sim.world
  const add=(kind,x=435,team=0)=>w.add(kind,team,{x,y:630})
  const ability=(a,id,b,append=false)=>sim.command({action:'ability',ids:[a.id],ability:'hero:'+id,
    target:b?.id,x:b?.x,y:b?.y,append},a.team)
  const step=n=>{for(let i=0;i<n;i++)sim.step()}
  const frame=()=>sim.frame(0,{preserveEvents:true})
  return {sim,w,add,ability,step,frame}
}

test('the same gold and food give identical single-hero XP for a pair of lings and one Marine',()=>{
  const {w,add}=game()
  const hero=add('wc3_Hpal')
  const xp=()=>w.heroes.snapshot(hero,0).xp
  const kill=kind=>{
    const u=add(kind,520,1)
    w.heroes.creditHit(hero,u)
    u.hp=0
    w.heroes.onDeath(u)
  }
  for(const kind of ['sc2_zergling','sc2_marine']) {
    assert.equal(D[kind].pop*trainingCount(kind),1)
    assert.equal(trainingCost(kind,w.rules),65)
  }
  kill('sc2_zergling')
  assert.equal(xp(),9)
  kill('sc2_zergling')
  assert.equal(xp(),19)
  kill('sc2_marine')
  assert.equal(xp(),38)
  kill('sc2_zealot')
  assert.equal(xp(),77)
})

for(const change of ['stop','move','cloak','loss of ownership','lost mana','out of range']){
  test('cancel before the cast point without paying or revealing a target / '+change,()=>{
    const {sim,w,add,ability,step,frame}=game()
    const caster=add('wc3_Hmkg'), target=add('sc2_hydralisk',600,1)
    w.refresh()
    ability(caster,'learn:AHtb')
    const before=frame()
    const mana=caster.energy
    ability(caster,'cast:AHtb',target)
    step(7)
    const preparing=frame()
    const view=f=>f.entities.find(e=>e.id===caster.id)
    assert.equal(view(preparing).castWindup,1/HZ)
    assert.equal(view(preparing).spell,'Spell:AHtb')
    assert.equal(view(applyFrameDelta(before,encodeFrameDelta(before,preparing).patch)).castWindup,1/HZ)
    assert.equal(w.heroes.disarmed(caster),true)
    assert.ok(caster.energy>=mana && !caster.abilityCds.has('hero:cast:AHtb'))
    if(change==='cloak')target.cloaked=true
    else if(change==='loss of ownership')target.team=0
    else if(change==='lost mana')caster.energy=5
    else if(change==='out of range')target.x=840
    else sim.command({ids:[caster.id],action:change,x:300,y:780})
    step(1)
    const cancelled=frame()
    assert.equal(view(applyFrameDelta(preparing,encodeFrameDelta(preparing,cancelled).patch)).castWindup,undefined)
    assert.equal(view(cancelled).spell,undefined)
    assert.ok(!w.heroes.casting(caster))
    assert.ok(!caster.abilityCds.has('hero:cast:AHtb'))
    assert.ok(caster.energy>=(change==='lost mana'?5:mana))
    assert.ok(!cancelled.fx.some(f=>f.spellId==='AHtb'))
  })
}

test('an airborne bolt survives stop and caster death, yet a new immunity blocks the hit',()=>{
  for(const immune of [false,true]){
    const {w,sim,add,ability,step,frame}=game()
    const king=add('wc3_Hmkg'),foe=add('wc3_ogru',610,1)
    w.refresh()
    sim.command({ids:[foe.id],action:'hold'},1)
    ability(king,'learn:AHtb')
    ability(king,'cast:AHtb',foe)
    step(8)
    const fx=frame().fx.find(f=>f.spellId==='AHtb')
    assert.equal(fx.tick,8)
    assert.equal(fx.travelSeconds,Math.ceil(175*HZ/375)/HZ)
    assert.ok(king.abilityCds.has('hero:cast:AHtb'))
    sim.command({ids:[king.id],action:'stop'})
    king.accumulateDamage(king.hp,'impact')
    foe.invulnerable=immune
    step(9)
    assert.equal(foe.hp,foe.maxHp)
    assert.ok(!w.find(king.id))
    step(1)
    assert.equal(w.heroes.stunned(foe),!immune)
    assert.equal(foe.hp,foe.maxHp-(immune?0:100))
    assert.equal(frame().fx.filter(f=>f.spellId==='AHtb').length,1)
  }
})

test('Desert Strife keeps only authored transport sellers on SC, with fog, shared stock and a real command card',async()=>{
  const file='map/wc3/02-冰封王座官方/(4)desertstrife.w3x'
  const data=await readWarcraftLayout(await readFile(file))
  installLocalRegion(makeLocalRegion(data))
  const labs=data.crosscraft.neutrals.filter(n=>n.role==='service' && n.kindId==='wc3_ngad')
  const sc=crosscraftMapPlan('local','starcraft')
  assert.ok(labs.length>=4)
  assert.deepEqual(sc.services,labs)
  assert.deepEqual(sc.camps,[])
  assert.ok(crosscraftMapPlan('local','warcraft').services.some(a=>a.kindId==='wc3_ntav'))
  const {w,frame,ability}=game('starcraft','local')
  const lab=w.actorsForTeam(NEUTRAL_TEAM).find(a=>a.kind==='wc3_ngad' && a.x===504 && a.y===3312)
  const pilot=w.add('wc3_hfoo',0,{x:620,y:3330})
  const other=w.add('sc2_marine',1,{x:622,y:3320})
  w.money[0]=w.money[1]=1000
  w.gas[0]=w.gas[1]=500
  w.tick=WC3_UNIT_SPECS.wc3_nzep.stockStartSec*HZ
  w.refresh()
  const f=frame()
  const e=f.entities.find(u=>u.id===pilot.id)
  const sale='buy:'+lab.id+':wc3_nzep'
  const deck=controls([e],'sc2','sc2','',f.entities,f.upgrades,'grid')
  assert.deepEqual(deck.filter(c=>c.id.startsWith('ability:hero:buy:')).map(c=>c.id),['ability:hero:'+sale])
  ability(pilot,'buy:'+lab.id+':wc3_ngir')
  assert.equal(w.money[0],1000)
  ability(pilot,sale)
  assert.equal(w.money[0],1000-D.wc3_nzep.cost)
  assert.equal(w.gas[0],500-D.wc3_nzep.gas)
  assert.ok(w.actorsForTeam(0).some(a=>a.kind==='wc3_nzep'))
  const offer=w.heroes.snapshot(other,1).actions.find(a=>a.id==='hero:'+sale)
  assert.ok(offer.cd>0)
  ability(other,sale)
  assert.equal(w.money[1],1000)
  assert.ok(!w.actors.some(a=>a.camp || a.hero))
})
