import test from 'node:test'
import assert from 'node:assert/strict'
import {Sim} from '../src/domain/sim.ts'
import {HZ,D,trainingCost,isInSc2PowerMatrix} from '../src/domain/shared.ts'
import {controls} from '../src/application/actions.ts'
import {encodeFrameDelta,applyFrameDelta} from '../src/platform/net-protocol.ts'

function duel(race,rules='warcraft',map='training',foe='terran'){
  const seats=[race,foe].map((race,team)=>({team,side:team,slotIndex:1,name:race,rules,race,kind:'human',aiProfile:'none'}))
  return new Sim('sc2',map,'sc2',race,foe,'none',undefined,seats,'legacy',17,true)
}

test('a WC arrow has a visible windup and a stop clears it in the network delta without a hit',()=>{
  const sim=duel('wc_nightelf')
  const w=sim.world
  const bow=w.add('wc3_earc',0,{x:444,y:430})
  const enemy=w.add('sc2_scv',1,{x:590,y:430})
  w.refresh()
  sim.command({action:'attack',ids:[bow.id],target:enemy.id},0)
  sim.step()
  const read=f=>f.entities.find(a=>a.id===bow.id)
  const before=sim.frame(0)
  assert.ok(read(before).attackWindup>0)
  assert.ok(read(sim.frame(1)).attackWindup>0)
  const {baseline}=encodeFrameDelta(undefined,before)
  sim.step()
  assert.ok(read(sim.frame(0)).attackWindup<read(before).attackWindup)
  sim.command({action:'move',x:212,y:400,ids:[bow.id]},0)
  sim.step()
  const {patch}=encodeFrameDelta(baseline,sim.frame(0))
  assert.equal(read(applyFrameDelta(baseline,patch)).attackWindup,undefined)
  for(let i=0;i<12;i++)sim.step()
  assert.equal(enemy.hp,enemy.maxHp)
})

test('two roaches cannot spend the same final food when morphing and a morph does not tax reserved food',()=>{
  for(const rules of ['warcraft','starcraft']){
    const sim=duel('zerg',rules)
    const w=sim.world
    const group=[w.add('sc2_roach',0,{x:310,y:414}),w.add('sc2_roach',0,{x:346,y:414})]
    w.add('sc2_roach_warren',0,{x:550,y:350})
    w.gas[0]=300
    while(w.population(0).pop<w.population(0).cap-1)w.add('sc2_drone',0,{x:410,y:410})
    w.refresh()
    const food=w.population(0)
    assert.equal(food.pop,food.cap-1)
    for(const a of group)sim.command({action:'ability',ids:[a.id],ability:'morph_ravager'},0)
    assert.equal(group[0].morphTarget,'sc2_ravager')
    assert.equal(group[1].morphTarget,undefined)
    assert.equal(w.population(0).pop,food.cap)
    assert.equal(w.population(0,false).pop,food.pop)
    for(let i=0;i<HZ*14;i++)sim.step()
    assert.equal(group[0].kind,'sc2_ravager')
    assert.equal(w.population(0).pop,food.cap)
  }
})

test('only living food triggers upkeep, and fractional future income enters the sync hash',()=>{
  const sim=duel('wc_human'),w=sim.world
  while(w.population(0).pop<51)w.add('wc3_hpea',0,{x:340,y:460})
  const before=sim.stateHash()
  w.collect(0,1,0)
  assert.equal(w.pendingIncomeTenths(0),7)
  assert.notEqual(sim.stateHash(),before)
  const funds=w.money[0]
  for(let i=1;i<10;i++)w.collect(0,1,0)
  assert.equal(w.money[0]-funds,7)
  assert.equal(w.pendingIncomeTenths(0),0)
})

test('the WC mine exit is shared and the neutral reserve matches every refinery withdrawal',()=>{
  const sim=duel('terran','warcraft','ashes')
  const w=sim.world
  const rig=w.actorsForTeam(0).find(e=>e.kind==='sc2_refinery')
  const deposit=w.findAny(rig.hostGeyserId)
  const start=rig.geyserReserve
  for(let i=0;i<8;i++){
    const a=w.add('sc2_scv',0,{x:rig.x-65,y:rig.y+i*3})
    sim.command({action:'harvest',ids:[a.id],target:rig.id},0)
  }
  let count=0,last=-HZ,prev=start
  for(let i=0;i<20*HZ;i++){
    sim.step()
    assert.equal(rig.geyserReserve,deposit.geyserReserve)
    if(rig.geyserReserve!==prev){
      assert.equal(prev-rig.geyserReserve,10)
      assert.ok(w.tick-last>=HZ)
      prev=rig.geyserReserve;last=w.tick;count++
    }
  }
  assert.ok(count>=10 && count<=20)
  assert.equal(start-rig.geyserReserve,count*10)
})

test('StarCraft rules reserve supply at 200, turn off upkeep and grant no WC heroes',()=>{
  const sim=duel('wc_orc','starcraft'),w=sim.world
  for(let i=0;i<25;i++)w.add('wc3_otrb',0,{x:235,y:460})
  for(let i=0;i<31;i++)w.add('wc3_ogru',0,{x:310,y:500})
  assert.equal(w.population(0).cap,200)
  assert.ok(w.population(0).pop>80)
  const funds=w.money[0]
  w.collect(0,10,0)
  assert.equal(w.money[0]-funds,10)
  assert.ok(!sim.frame(0).entities.some(e=>e.hero))
})


test('both home catalogues keep original prices and each away training card charges and refunds its own price',()=>{
  for(const [race,site,kind,price] of [
    ['wc_human','wc3_hbar','wc3_hfoo',100],['wc_orc','wc3_obar','wc3_ogru',150],
    ['wc_undead','wc3_usep','wc3_ugho',90],['wc_nightelf','wc3_eaom','wc3_earc',100],
    ['terran','sc2_barracks','sc2_marine',65],['protoss','sc2_gateway','sc2_zealot',130],
    ['zerg','sc2_larva','sc2_zergling',65]
  ]){
    const rules=race.startsWith('wc_')?'starcraft':'warcraft'
    assert.equal(trainingCost(kind),D[kind].cost)
    assert.equal(trainingCost(kind,rules==='starcraft'?'warcraft':'starcraft'),D[kind].cost)
    const sim=duel(race,rules),w=sim.world
    if(race==='protoss')w.add('sc2_pylon',0,{x:330,y:500})
    if(race==='zerg')w.add('sc2_spawning_pool',0,{x:330,y:500})
    if(race==='terran')w.add('sc2_supply_depot',0,{x:330,y:500})
    const producer=w.add(site,0,{x:466,y:500})
    w.refresh()
    if(race==='protoss')assert.ok(isInSc2PowerMatrix(producer,w.actors,0))
    const f=sim.frame(0)
    const card=controls(f.entities.filter(a=>a.id===producer.id),'sc2','sc2','',f.entities,f.upgrades,'grid').find(c=>c.id==='train:'+kind)
    assert.ok(card?.tip.includes(price+(rules==='warcraft'?' 黄金':' 晶矿')),kind+' '+card?.tip)
    const train=()=>sim.command({action:'train',ids:[producer.id],kind},0)
    w.money[0]=price-1
    train()
    assert.equal(w.money[0],price-1)
    w.money[0]=price
    train()
    assert.equal(w.money[0],0,kind+' '+w.noteFor(0))
    sim.command({action:'cancel',ids:[producer.id]},0)
    assert.equal(w.money[0],race==='zerg'?Math.floor(price*.75):price,kind)
  }
})
