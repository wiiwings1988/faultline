import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Sim} from '../src/domain/sim.ts'
import {D,HZ,installLocalRegion,isFactionBase} from '../src/domain/shared.ts'
import {makeLocalRegion} from '../src/domain/field-layout.ts'
import {stepCrossAi} from '../src/domain/crosscraft/opponent.ts'
import {localFleet,surveyIslands} from '../src/domain/crosscraft/opponent-ferry.ts'
import {heroTarget} from '../src/domain/crosscraft/opponent-tactics.ts'
import {talent} from '../src/domain/crosscraft/abilities.ts'
import {WC3_UNIT_SPECS} from '../src/units/wc3-catalog.ts'

// Deterministic three-island fixture. The left and right shelves are starts,
// the only unoccupied mine is on the centre shelf. No flight is scripted.
function islands(rules,race='wc_human'){
  const columns=192,rows=128
  const layer=()=>new Uint8Array(columns*rows)
  const walk=layer().fill(1)
  for(let i=0;i<rows;i++){
    walk.fill(0,i*columns+64,i*columns+72)
    walk.fill(0,i*columns+120,i*columns+128)
  }
  const starts=[{x:480,y:1024},{x:2592,y:1024}]
  const minerals=starts.flatMap(p=>Array.from({length:10},(_,i)=>({x:p.x-180+i*40,y:1328})))
  const vents=[{x:700,y:1024},{x:2372,y:1024},{x:1536,y:1024}]
  const crosscraft={source:'warcraft',
    goldMines:vents.map(p=>({...p,kindId:'ngol',capacity:12500,radius:44})),
    trees:minerals.map(p=>({...p,kindId:'BTtw',capacity:1000,radius:12})),
    neutrals:[{x:600,y:768,role:'service',kindId:'wc3_ngad'}]}
  installLocalRegion(makeLocalRegion({columns,rows,starts,walk,water:layer(),elevation:layer(),ramps:layer(),minerals,vents,crosscraft}))
  const seats=[race,'wc_human'].map((race,team)=>({team,side:team,slotIndex:1,name:race,race,rules,kind:'ai',aiProfile:'none'}))
  return new Sim('sc2','local','sc2',race,'wc_human','none',undefined,seats,'legacy',11)
}
function advance(sim,seconds,decision,done){
  for(let i=0;i<seconds*HZ;i++){
    sim.step()
    sim.flushEvents()
    if(sim.tick%HZ===0)decision()
    if(done())return
  }
  assert.fail('missed ferry milestone at '+sim.tick)
}
function squad(w){
  return Array.from({length:4},(_,i)=>w.add('wc3_hfoo',0,{x:492+i*36,y:856}))
}

test('an open causeway unites two shores, but a cliff cuts both land routes',()=>{
  const separated=surveyIslands(512,512,({x})=>x<200 || x>300)
  const linked=surveyIslands(512,512,({x,y})=>x<200 || x>300 || y===192)
  const a={x:64,y:64},b={x:416,y:176}
  assert.notEqual(separated(a),separated(b))
  assert.equal(linked(a),linked(b))
})

for(const rules of ['starcraft','warcraft']){
  test(rules+': lab stock, payment, boarding, flight, disembarkation and ground assault run through real commands',()=>{
    const sim=islands(rules),w=sim.world
    // Five peasants plus four footmen require 13 food. Provide a farm
    // before testing stock so the buyer is not over the town hall cap.
    w.add('wc3_hhou',0,{x:210,y:752})
    const soldiers=squad(w)
    assert.deepEqual(w.population(0),{pop:13,cap:18})
    const opening=WC3_UNIT_SPECS.wc3_nzep.stockStartSec*HZ
    const decide=()=>stepCrossAi(w,sim.sc2Engine,0,'tactical')
    const vessel=()=>w.actorsForTeam(0).find(a=>a.kind==='wc3_nzep')
    w.money[0]=D.wc3_nzep.cost
    w.gas[0]=D.wc3_nzep.gas
    w.tick=opening-HZ
    decide()
    assert.equal(vessel(),undefined)
    const offer=()=>w.heroes.snapshot(soldiers[0],0).actions.find(a=>a.id.endsWith(':wc3_nzep'))
    assert.ok(offer().cd>0)
    w.tick=opening
    assert.equal(offer().disabled,undefined)
    decide()
    const ship=vessel()
    assert.ok(ship)
    assert.equal(w.money[0],0)
    assert.equal(w.gas[0],0)
    assert.equal(w.sees(0,{x:2592,y:1024}),false)
    advance(sim,26,decide,()=>ship.cargoIds.length>=3)
    const passengers=[...ship.cargoIds]
    assert.ok(passengers.every(id=>soldiers.some(a=>a.id===id && a.garrisonId===ship.id) && !w.find(id)))
    advance(sim,65,decide,()=>ship.x>2048 && ship.cargoIds.length===0)
    assert.ok(passengers.every(id=>w.find(id)?.x>2048))
    assert.ok(soldiers.some(a=>a.order?.action==='advance' || a.focus))
  })
}

test('an island expansion keeps its worker aboard, then uses the normal hall construction order',()=>{
  const sim=islands('starcraft'),w=sim.world
  squad(w)
  const ship=w.add('wc3_nzep',0,{x:480,y:808})
  w.money[0]=3500;w.gas[0]=1000
  w.tick=150*HZ
  const decide=()=>stepCrossAi(w,sim.sc2Engine,0,'macro')
  decide()
  advance(sim,30,decide,()=>ship.cargoIds.some(id=>w.findAny(id)?.kind==='wc3_hpea'))
  const worker=ship.cargoIds.map(id=>w.findAny(id)).find(a=>a.kind==='wc3_hpea')
  assert.ok(worker && !w.find(worker.id))
  advance(sim,60,decide,()=>w.actorsForTeam(0).some(a=>isFactionBase(a.kind) && a.x>1152 && a.x<1920))
  assert.equal(worker.garrisonId,undefined)
  assert.ok(worker.x>1152 && worker.x<1920)
})

test('a timed out expansion does not keep reserving the same isolated mine',()=>{
  const sim=islands('starcraft'),w=sim.world
  squad(w)
  const ship=w.add('wc3_nzep',0,{x:480,y:808})
  w.money[0]=5000;w.gas[0]=1000
  const decide=()=>stepCrossAi(w,sim.sc2Engine,0,'macro')
  w.tick=150*HZ
  decide()
  // Advance decision time without advancing travel. The worker reservation
  // must enter the same 90-second cooldown as an interrupted expedition.
  w.tick+=181*HZ
  decide()
  const fleet=localFleet(w)
  assert.ok(fleet.across(ship,{x:1536,y:1024}))
  assert.equal(w.sees(0,{x:2592,y:1024}),false)
  for(let i=0;i<8;i++){w.tick+=HZ;decide()}
  assert.equal(ship.order,undefined)
  assert.ok(!w.actorsForTeam(0).some(a=>a.order?.action==='load'))
})

test('a Terran starport fits its own tech lab and a fighter can land against a ground-only opponent',()=>{
  const sim=islands('starcraft','terran'),w=sim.world
  const port=w.add('sc2_starport',0,{x:220,y:1008})
  squad(w)
  w.money[0]=2000;w.gas[0]=600
  w.tick=8*HZ
  stepCrossAi(w,sim.sc2Engine,0,'macro')
  const addon=w.find(port.addonId)
  assert.equal(addon?.kind,'sc2_tech_lab')
  assert.equal(addon.parentId,port.id)
  const fighter=w.add('sc2_viking_fighter',0,{x:2368,y:880})
  w.add('wc3_hfoo',1,{x:2420,y:880})
  stepCrossAi(w,sim.sc2Engine,0,'tactical')
  assert.equal(fighter.morphTarget,'sc2_viking_assault')
})

test('Holy Light skips a closer wounded undead ally for an eligible patient',()=>{
  const w=islands('warcraft').world
  const caster=w.add('wc3_Hpal',0,{x:600,y:880})
  const undead=w.add('wc3_ugho',0,{x:630,y:880})
  const hurt=w.add('wc3_hfoo',0,{x:680,y:880})
  undead.hp=hurt.hp=10
  assert.equal(heroTarget(w,caster,'AHhb',talent('AHhb',1),[caster,undead,hurt],[]),hurt)
})
