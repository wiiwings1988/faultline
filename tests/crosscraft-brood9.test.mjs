import assert from 'node:assert/strict'
import test from 'node:test'
import {HZ,D} from '../src/domain/shared.ts'
import {World} from '../src/domain/world.ts'
import {Sc2Engine} from '../src/domain/sc2-economy.ts'
import {Movement} from '../src/domain/movement.ts'
import {tendBrood} from '../src/domain/crosscraft/opponent-brood.ts'
import {escortRecruit} from '../src/domain/crosscraft/opponent-production.ts'
import {stepCrossAi} from '../src/domain/crosscraft/opponent.ts'

function colony(rules='starcraft',race='zerg'){
  const seats=[race,'wc_human'].map((race,team)=>({team,side:team,race,rules,slotIndex:1,name:race,kind:'human',aiProfile:'none'}))
  const w=new World('training','sc2','sc2',race,'wc_human','04A',seats)
  const engine=new Sc2Engine(w,new Movement(w))
  const add=(k,x=540,y=500,t=0)=>w.add(k,t,{x,y})
  const tick=(a,n)=>{for(let i=0;i<n;i++){w.tick++;engine.stepActor(a,()=>{},()=>{})}}
  const cast=(a,ability,b)=>engine.issue({action:'ability',ids:[a.id],ability,target:b?.id},a.team)
  const larvae=()=>w.actors.filter(a=>a.kind==='sc2_larva' && a.hp>0)
  return {w,engine,add,tick,cast,larvae}
}
for(const rules of ['starcraft','warcraft']){
  test(rules+' / one paid injection delivers exactly three after 18 seconds while the base upgrades',()=>{
    const {w,add,tick,cast,larvae}=colony(rules)
    const hall=add('sc2_hatchery'),queen=add('sc2_queen',647)
    add('sc2_spawning_pool',380)
    w.money[0]=w.gas[0]=400
    queen.energy=100
    w.refresh()
    cast(hall,'morph_lair')
    assert.equal(hall.morphTarget,'sc2_lair')
    cast(queen,'spawn_larva',hall)
    assert.equal(queen.energy,75)
    assert.equal(larvae().length,0)
    tick(hall,6*HZ)
    assert.equal(larvae().length,1)
    cast(queen,'spawn_larva',hall)
    assert.equal(queen.energy,75)
    assert.equal(hall.injectTicks,12*HZ)
    tick(hall,12*HZ-1)
    assert.equal(larvae().length,2)
    tick(hall,1)
    assert.equal(larvae().length,5)
    assert.equal(hall.injectTicks,0)
    tick(hall,D.sc2_lair.time*HZ-18*HZ)
    assert.equal(hall.kind,'sc2_lair')
    assert.equal(larvae().length,5)
  })
}
test('a distant queen cannot pay remotely, and a defender can receive Transfusion before inject',()=>{
  const {w,engine,add,cast}=colony()
  const hall=add('sc2_hatchery'),queen=add('sc2_queen',1080)
  const roach=add('sc2_roach',582,600)
  const foe=add('wc3_hfoo',655,580,1)
  queen.energy=100
  w.refresh()
  cast(queen,'spawn_larva',hall)
  assert.equal(queen.energy,100)
  assert.equal(hall.injectTicks,0)
  queen.x=670
  roach.hp=15
  w.refresh()
  tendBrood(w,engine,0,[hall],[queen,hall,roach],[foe])
  assert.equal(roach.hp,140)
  assert.equal(queen.energy,50)
  assert.equal(hall.injectTicks,0)
  tendBrood(w,engine,0,[hall],[queen,hall,roach],[])
  assert.equal(hall.injectTicks,18*HZ)
  assert.equal(queen.energy,25)
})
test('a missing support facility does not reserve funds, and completed escorts switch to anti-air',()=>{
  const count=k=>({wc3_ugho:2,wc3_ucry:2,sc2_zergling:4,sc2_roach:1})[k]??0
  assert.equal(escortRecruit('wc3_usep',count,()=>false,false,false),undefined)
  assert.equal(escortRecruit('wc3_usep',count,()=>true,false,false),'wc3_uobs')
  assert.equal(escortRecruit('sc2_spawning_pool',count,()=>true,false,false),'sc2_roach')
  assert.equal(escortRecruit('sc2_spawning_pool',count,()=>true,true,false),'sc2_hydralisk')
})
for(const wc of [false,true])test('the next delivery completes a real ranged order instead of another cheap melee purchase / '+(wc?'undead':'zerg'),()=>{
  const {w,add,engine}=colony(wc?'warcraft':'starcraft',wc?'wc_undead':'zerg')
  const base=add(wc?'wc3_unpl':'sc2_hatchery')
  const line=add(wc?'wc3_usep':'sc2_spawning_pool',730)
  add(wc?'wc3_ugrv':'sc2_roach_warren',380)
  for(let i=0;i<3;i++)add(wc?'wc3_uzig':'sc2_overlord',275,450+i*70)
  if(wc){add('wc3_uaod',430,690);add('wc3_Udea',440,610)}
  else add('sc2_extractor',700,745)
  for(let i=0;i<(wc?5:11);i++)add(wc?'wc3_uaco':'sc2_drone',220+i*37,330)
  for(let i=0;i<2;i++)add(wc?'wc3_ugho':'sc2_zergling',550+i*24,610)
  const producer=wc?line:add('sc2_larva',591,614)
  w.refresh()
  const unit=wc?'wc3_ucry':'sc2_roach'
  w.money[0]=D[unit].cost-1
  w.gas[0]=200
  w.tick=101*HZ
  const decide=()=>stepCrossAi(w,engine,0,'macro')
  decide()
  assert.equal(w.money[0],D[unit].cost-1)
  w.collect(0,1,0)
  w.tick+=HZ
  decide()
  assert.equal(w.money[0],0)
  assert.equal(wc?producer.factory.jobs[0]:producer.eggTarget,unit)
  assert.ok(base.ready)
})
