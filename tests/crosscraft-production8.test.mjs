import test from 'node:test'
import assert from 'node:assert/strict'
import {World} from '../src/domain/world.ts'
import {Movement} from '../src/domain/movement.ts'
import {Sc2Engine} from '../src/domain/sc2-economy.ts'
import {Observer} from '../src/domain/observer.ts'
import {controls} from '../src/application/actions.ts'
import {D,HZ,trainingCost,trainingFood,trainingSeconds} from '../src/domain/shared.ts'
import {lineFood,productionOrder} from '../src/domain/crosscraft/opponent-production.ts'
import {stepCrossAi} from '../src/domain/crosscraft/opponent.ts'

function fixture(race,rules='warcraft'){
  const seats=[race,'terran'].map((race,team)=>({team,side:team,slotIndex:1,name:race,kind:'human',aiProfile:'none',rules,race}))
  const w=new World('training','sc2','sc2',race,'terran','04A',seats)
  const engine=new Sc2Engine(w,new Movement(w))
  const add=(k,x=360,y=360,t=0)=>w.add(k,t,{x,y})
  const card=(a,k)=>{
    const f=new Observer().frame(w,0)
    return controls(f.entities.filter(e=>e.id===a.id),'sc2','sc2','',f.entities,f.upgrades,'grid').find(c=>c.id==='train:'+k)
  }
  return {w,engine,add,card}
}

for(const [race,site,kind] of [
  ['terran','sc2_command_center','sc2_scv'],['protoss','sc2_nexus','sc2_probe'],['zerg','sc2_hatchery','sc2_drone'],
])test(race+' workers pay, reserve, refund and train on the Warcraft clock only in that preset',()=>{
  const {w,engine,add,card}=fixture(race)
  const hall=add(site), producer=race==='zerg'?add('sc2_larva',465):hall
  w.refresh()
  assert.equal(trainingCost(kind),50)
  assert.equal(trainingCost(kind,'starcraft'),50)
  assert.equal(trainingSeconds(kind,'starcraft'),D[kind].time)
  assert.equal(trainingSeconds(kind),D[kind].time)
  const tip=card(producer,kind)?.tip
  assert.ok(tip?.includes('75 黄金') && tip.includes('15 秒'),tip)
  const start=w.population(0).pop
  const train=()=>engine.issue({action:'train',ids:[producer.id],kind},0)
  w.money[0]=74
  train()
  assert.equal(w.money[0],74)
  w.money[0]=75
  train()
  assert.equal(w.money[0],0)
  assert.equal(w.population(0).pop,start+1)
  assert.equal(w.population(0,false).pop,start)
  engine.issue({action:'cancel',ids:[producer.id]},0)
  assert.equal(w.money[0],race==='zerg'?56:75)
  w.money[0]=75
  train()
  const tick=()=>{w.tick++; engine.stepActor(producer,()=>{},()=>{})}
  for(let t=1;t<15*HZ;t++)tick()
  assert.ok(!w.actors.some(a=>a.kind===kind))
  tick()
  assert.equal(w.actors.filter(a=>a.kind===kind).length,1)
  assert.equal(w.population(0).pop,start+1)
})

test('regular food excludes queued orders, hero, corpse, temporary troops and crew in transit',()=>{
  const {add}=fixture('wc_orc')
  const hero=add('wc3_Obla')
  const dead=add('wc3_ogru'),passenger=add('wc3_hfoo'),copy=add('wc3_ogru')
  dead.hp=0
  passenger.garrisonId=3
  copy.timedLifeMax=HZ
  const factory=add('wc3_obar')
  factory.factory.enqueue('wc3_ogru')
  const exclusions=[hero,dead,passenger,copy,factory,add('wc3_opeo')]
  assert.equal(lineFood(exclusions),0)
  assert.equal(lineFood([add('sc2_zergling'),add('sc2_zergling')]),1)
  assert.equal(trainingFood('sc2_zergling'),1)
  assert.equal(lineFood([add('wc3_ogru'),add('wc3_ogru'),...exclusions]),6)
})

test('composition addresses a visible air threat and protects ranged units without mass-producing artillery',()=>{
  const {add}=fixture('wc_nightelf')
  const line=['wc3_earc','wc3_esen','wc3_ebal']
  const rank=(units,foes,town=false)=>productionOrder(line,units,foes,()=>0,false,town)
  const archers=[add('wc3_earc'),add('wc3_earc')]
  const hunts=[add('wc3_esen'),add('wc3_esen'),add('wc3_esen')]
  assert.equal(rank(archers,[])[0],'wc3_esen')
  assert.equal(rank(hunts,[add('sc2_banshee',580,360,1)])[0],'wc3_earc')
  assert.ok(!rank(hunts,[]).includes('wc3_ebal'))
  assert.equal(rank(hunts,[],true)[0],'wc3_ebal')
  assert.ok(!rank([...hunts,add('wc3_ebal')],[],true).includes('wc3_ebal'))
})

test('a full opening altar under construction triggers forward food planning, preserving the first hero slot',()=>{
  const {w,add,engine}=fixture('wc_orc')
  const hall=add('wc3_ogre',600,500)
  const site=add('wc3_oalt',780,480)
  site.build=.3
  site.started=true
  for(let i=0;i<5;i++)add('wc3_opeo',500+i*28,590)
  w.money[0]=1000;w.gas[0]=500
  w.refresh()
  w.tick=HZ
  assert.equal(w.population(0).cap-w.population(0).pop,6)
  stepCrossAi(w,engine,0,'macro')
  assert.ok(w.actorsForTeam(0).some(a=>a.kind==='wc3_otrb' && !a.ready))
  assert.equal(hall.factory.jobs[0],'wc3_opeo')
  assert.equal(w.population(0).cap-w.population(0).pop,5)
})
