import assert from 'node:assert/strict'
import test from 'node:test'
import {Sim} from '../src/domain/sim.ts'
import {CAMP_TEAM,HZ,isFactionBase} from '../src/domain/shared.ts'
import {talent} from '../src/domain/crosscraft/abilities.ts'
import {FieldCommander,fieldStrength} from '../src/domain/crosscraft/opponent-field.ts'
import {heroTarget} from '../src/domain/crosscraft/opponent-tactics.ts'
import {stepCrossAi} from '../src/domain/crosscraft/opponent.ts'

function situation(rules='starcraft'){
  const seats=['wc_human','terran'].map((race,team)=>({
    team,side:team,race,rules,slotIndex:1,kind:'ai',name:race,aiProfile:'none',
  }))
  const sim=new Sim('sc2','training','sc2','wc_human','terran','none',undefined,seats,'legacy',19)
  const w=sim.world
  const home=w.actorsForTeam(0).find(a=>isFactionBase(a.kind))
  const field=new FieldCommander()
  const intel={known:new Map(),checked:new Map()}
  const add=(kind,x,y,team=0)=>w.add(kind,team,{x,y})
  function decide(second,army,enemies=[]){
    w.tick=second*HZ
    const observed=enemies.filter(a=>w.canTarget(0,a))
    field.step(w,sim.sc2Engine,0,intel,army,[home],observed,[],'full')
  }
  return {sim,w,home,add,decide,intel}
}

test('an incomplete wave sends one nonhero scout, a supplied group advances together',()=>{
  const {home,add,decide}=situation()
  const army=Array.from({length:3},(_,i)=>add('sc2_marine',home.x+100,home.y-90+i*38))
  decide(4,army)
  assert.equal(army.filter(a=>a.order?.action==='advance').length,1)
  army.push(...Array.from({length:3},(_,i)=>add('sc2_marine',home.x+148,home.y-90+i*38)))
  decide(8,army)
  assert.equal(fieldStrength(army),6)
  assert.ok(army.every(a=>a.order?.action==='advance'))
  assert.ok(army.every(a=>a.order.target===undefined))
})

test('a lone worker at the main base draws a local response without recalling all attackers',()=>{
  const {home,add,decide,w}=situation()
  const local=[add('sc2_marine',home.x+96,home.y),add('sc2_marine',home.x+128,home.y)]
  const front=[add('sc2_marine',1440,730),add('sc2_marine',1440,770)]
  const intruder=add('sc2_scv',home.x+185,home.y,1)
  assert.ok(w.canTarget(0,intruder))
  decide(1,[...local,...front],[intruder])
  assert.ok(local.every(a=>a.order?.action==='advance'))
  assert.ok(front.every(a=>!a.order))
})

test('a ranged pair splits finishing shots and preserves an ally already in its swing',()=>{
  const {add,decide}=situation()
  const guns=[add('sc2_marine',1230,780),add('sc2_marine',1230,814)]
  const archer=add('wc3_earc',1230,844)
  archer.attackWindup={due:24,slot:1,rate:1}
  const targets=[add('sc2_marine',1330,780,1),add('sc2_marine',1330,814,1)]
  for(const a of targets)a.hp=1
  decide(1,[...guns,archer],targets)
  assert.deepEqual(new Set(guns.map(a=>a.order?.target)),new Set(targets.map(a=>a.id)))
  assert.equal(archer.order,undefined)
  assert.equal(archer.attackWindup.due,24)
})

test('a wounded hero withdraws to a reachable hall and ignores the next wave command',()=>{
  const {home,add,decide}=situation('warcraft')
  const hero=add('wc3_Hamg',1300,760)
  hero.hp=hero.maxHp*.2
  const foe=add('wc3_ogru',1390,760,1)
  decide(3,[hero],[foe])
  assert.equal(hero.order.action,'move')
  const previous=hero.order
  assert.ok(Math.hypot(previous.x-home.x,previous.y-home.y)<175)
  decide(4,[hero],[foe])
  assert.equal(hero.order,previous)
})

test('an early hero only starts a nearby easy camp when the escort is assembled',()=>{
  const {w,add,decide}=situation('warcraft')
  w.setDiplomacy(0,CAMP_TEAM,'enemy')
  const hero=add('wc3_Hamg',1240,800)
  const guard=add('sc2_zergling',1390,800,CAMP_TEAM)
  guard.camp={campId:108,home:{x:guard.x,y:guard.y},tier:1,returning:false,alertUntil:0}
  const party=[hero,add('wc3_hfoo',1240,838)]
  assert.ok(w.canTarget(0,guard))
  decide(4,party,[guard])
  assert.equal(hero.order,undefined)
  party.push(add('wc3_hfoo',1240,872))
  decide(8,party,[guard])
  assert.equal(hero.order.action,'advance')
  assert.ok(Math.hypot(hero.order.x-guard.x,hero.order.y-guard.y)<135)
})

test('the first point favours an immediately controllable summon and ignores disabled ultimates',()=>{
  for(const [kind,id] of [['wc3_Hamg','AHwe'],['wc3_Obla','AOmi'],['wc3_Udea','AUdc']]){
    const {w,sim,add}=situation('warcraft')
    const hero=add(kind,660,1080)
    w.tick=HZ
    stepCrossAi(w,sim.sc2Engine,0,'tactical')
    const view=w.heroes.snapshot(hero,0)
    assert.equal(view.points,0)
    assert.ok(view.actions.some(a=>a.id==='hero:cast:'+id))
  }
})

test('mana burn ignores a closer target with no energy',()=>{
  const {w,add}=situation('warcraft')
  const hero=add('wc3_Edem',1110,720)
  const empty=add('wc3_hfoo',1160,720,1)
  const priest=add('wc3_hmpr',1200,720,1)
  priest.energy=60
  assert.equal(empty.energy,0)
  assert.equal(heroTarget(w,hero,'AEmb',talent('AEmb'),[hero],[empty]),undefined)
  assert.equal(heroTarget(w,hero,'AEmb',talent('AEmb'),[hero],[empty,priest]),priest)
})

test('summons use combat distance rather than the spawn disk and avoid erasing living images',()=>{
  const {w,add}=situation('warcraft')
  const wizard=add('wc3_Hamg',1200,800)
  const foe=add('sc2_marine',1400,800,1)
  const spell=talent('AHwe')
  assert.ok(spell.radius<200)
  assert.equal(heroTarget(w,wizard,'AHwe',spell,[wizard],[foe]),wizard)
  const swordsman=add('wc3_Obla',1230,840)
  const image=add('wc3_Obla',1260,840)
  image.timedLifeTicks=40*HZ
  assert.equal(heroTarget(w,swordsman,'AOmi',talent('AOmi'),[swordsman,image],[foe]),undefined)
})

test('after seeing a hall fall, scout its blind perimeter without knowing the last building location',()=>{
  function search(y){
    const seats=['protoss','wc_undead'].map((race,team)=>({
      team,side:team,slotIndex:1,race,rules:'warcraft',kind:'ai',name:race,aiProfile:'none',
    }))
    const scenario={init(w){
      w.add('sc2_nexus',0,{x:510,y:1130})
      w.add('wc3_unp2',1,{x:2050,y:534})
      w.add('wc3_uzig',1,{x:2441,y})
      for(let i=0;i<4;i++)w.add('sc2_stalker',0,{x:1860,y:490+i*38})
    },step(){},snapshot(){return {}}}
    const sim=new Sim('sc2','training','sc2','protoss','wc_undead','none',scenario,seats,'legacy',19)
    const w=sim.world
    const tower=w.actors.find(a=>a.kind==='wc3_uzig')
    const hall=w.actors.find(a=>a.kind==='wc3_unp2')
    assert.ok(w.canTarget(0,hall) && !w.canTarget(0,tower))
    const decide=()=>stepCrossAi(w,sim.sc2Engine,0,'tactical')
    decide()
    hall.accumulateDamage(hall.hp,'impact')
    for(let i=0;i<4*HZ;i++){sim.step();sim.flushEvents();if(w.tick%HZ===0)decide()}
    assert.ok(!w.find(hall.id) && !w.canTarget(0,tower))
    const orders=w.actorsForTeam(0).filter(a=>a.kind==='sc2_stalker').map(a=>[a.order?.action,a.order?.x,a.order?.y])
    assert.ok(orders.some(([action,x])=>action==='advance' && x>2200))
    let noticed=false
    for(let i=0;i<55*HZ && tower.hp>0;i++){
      sim.step()
      sim.flushEvents()
      if(w.canTarget(0,tower))noticed=true
      if(!noticed)assert.equal(tower.hp,tower.maxHp)
      if(w.tick%HZ===0)decide()
    }
    assert.ok(noticed && tower.hp<=0)
    return orders
  }
  assert.deepEqual(search(383),search(690))
})
