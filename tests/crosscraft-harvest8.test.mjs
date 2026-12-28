import assert from 'node:assert/strict'
import test from 'node:test'
import {World} from '../src/domain/world.ts'
import {Sim} from '../src/domain/sim.ts'
import {Sc2Engine} from '../src/domain/sc2-economy.ts'
import {Movement} from '../src/domain/movement.ts'
import {HZ, NEUTRAL_TEAM} from '../src/domain/shared.ts'
import {assignGatherers} from '../src/domain/crosscraft/opponent.ts'
import {gatherCrossResource, harvestApproach, nearestResource} from '../src/domain/crosscraft/economy.ts'

function seats(race,rules) {
  return [race,'terran'].map((race,team)=>({
    race,team,side:team,slotIndex:1,name:race,rules,kind:'human',aiProfile:'none'
  }))
}

test('the original seven openings retain their worker roles, initial reserves and host wallets',()=>{
  const openings={
    wc_human:[5,4,1], wc_orc:[5,4,1], wc_undead:[4,3,1], wc_nightelf:[5,4,1],
    terran:[7,4,0], zerg:[7,4,0], protoss:[7,4,0]
  }
  for (const rules of ['starcraft','warcraft']) {
    for (const [race,[scWorkers,wcMine,scMine]] of Object.entries(openings)) {
      const sim=new Sim('sc2','training','sc2',race,'terran','none',undefined,seats(race,rules),'legacy',37,true)
      const w=sim.world, wc=rules==='warcraft'
      const workers=w.actorsForTeam(0).filter(a=>a.harvester)
      const targets=workers.map(a=>w.find(a.order?.target))
      const label=race+' '+rules
      assert.equal(workers.length,wc ? wcMine+1 : scWorkers,label)
      assert.ok(targets.every(a=>a && a.hp>0),label)
      const mines=targets.filter(a=>a.kind!=='sc2_mineral')
      assert.equal(mines.length,wc ? wcMine : scMine,label)
      for(const mine of mines) {
        const source=w.findAny(mine.hostGeyserId) ?? mine
        assert.equal(mine.geyserReserve,source.resource.capacity,label)
      }
      assert.deepEqual([w.money[0],w.gas[0]],wc?[500,150]:[300,50],label)
      if (race==='wc_undead') assert.equal(w.find(workers.find(a=>a.kind==='wc3_ugho').order.target).kind,'sc2_mineral')
    }
  }
})

// Isolate the worker decision from the production and combat planners.
// Workers take their normal engine orders and the mine still owns the stock.
function crew(race,rules='warcraft') {
  const w=new World('training','sc2','sc2',race,'terran','04A',seats(race,rules))
  const engine=new Sc2Engine(w,new Movement(w))
  const hall=w.add(({wc_human:'wc3_htow',wc_undead:'wc3_unpl',wc_nightelf:'wc3_etol'})[race],0,{x:300,y:300})
  const node=w.add('sc2_geyser',NEUTRAL_TEAM,{x:530,y:300})
  const mine=race==='wc_human'?node:w.add(race==='wc_undead'?'wc3_ugol':'wc3_egol',0,node)
  if (mine!==node) mine.hostGeyserId=node.id
  if (race==='wc_nightelf') mine.entangledBy=hall.id
  const patches=Array.from({length:6},(_,i)=>{
    const a=w.add('sc2_mineral',NEUTRAL_TEAM,{x:240+i*64,y:100})
    a.resource={id:a.id,x:a.x,y:a.y,role:rules==='warcraft'?'secondary':'primary',shape:'scatter',
      appearance:'tree',capacity:100,radius:12}
    a.hp=a.maxHp=100
    return a
  })
  const add=(kind,i)=>w.add(kind,0,{x:395,y:250+22*i})
  const balance=workers=>assignGatherers(w,engine,0,[mine,...patches],workers,[hall])
  w.tick=120*HZ
  return {w,engine,node,mine,hall,patches,add,balance}
}

test('a wood shortage adds a lumber worker, preserving existing harvesting orders and a minimum mine crew',()=>{
  const {w,engine,mine,patches,add,balance}=crew('wc_human')
  const workers=Array.from({length:5},(_,i)=>add('wc3_hpea',i))
  w.refresh()
  for(const [i,u] of workers.entries())engine.assignHarvest(u,i===4?patches[0]:mine)
  const existing=workers[4].order
  w.money[0]=710
  w.gas[0]=95
  balance(workers)
  assert.equal(workers.filter(a=>a.order?.target===mine.id).length,3)
  assert.equal(workers[4].order,existing)
  assert.equal(new Set(workers.map(a=>a.order.target)).size,3)
  const orders=workers.map(a=>a.order)
  balance(workers)
  workers.forEach((a,i)=>assert.equal(a.order,orders[i]))
  assert.deepEqual([w.money[0],w.gas[0]],[710,95])
})

test('a working ghoul frees a third acolyte for gas, and a partial final load requires just one resident',()=>{
  const {w,mine,node,add,balance}=crew('wc_undead','starcraft')
  const acolytes=Array.from({length:5},(_,i)=>add('wc3_uaco',i))
  const ghoul=add('wc3_ugho',5)
  const all=[...acolytes,ghoul]
  w.refresh()
  w.money[0]=848
  w.gas[0]=6
  const atMine=()=>acolytes.filter(a=>a.order?.target===mine.id)
  balance(all)
  assert.equal(atMine().length,3)
  assert.equal(w.find(ghoul.order.target).kind,'sc2_mineral')
  node.geyserReserve=mine.geyserReserve=3
  balance(all)
  assert.equal(atMine().length,1)
  const miner=atMine()[0]
  for(let i=0;i<Math.round(5.2*HZ);i++)gatherCrossResource(w,miner,mine,()=>true)
  assert.deepEqual([mine.geyserReserve,node.geyserReserve,w.money[0],w.gas[0]],[0,0,848,9])
})

test('an idle wisp cannot claim an already occupied tree ahead of the bound worker',()=>{
  const {w,engine,mine,add,patches,balance}=crew('wc_nightelf')
  const workers=Array.from({length:7},(_,i)=>add('wc3_ewsp',i))
  const idle=workers[0],bound=workers[6]
  w.refresh()
  for(const u of workers.slice(1,6))engine.assignHarvest(u,mine)
  const nearest=patches[0]
  idle.x=bound.x=nearest.x
  idle.y=bound.y=nearest.y-26
  engine.assignHarvest(bound,nearest)
  gatherCrossResource(w,bound,nearest,()=>true)
  const held=bound.order
  balance(workers)
  assert.equal(bound.order,held)
  assert.equal(bound.harvester.boundSource,'tree')
  assert.equal(w.find(idle.order.target).kind,'sc2_mineral')
  assert.notEqual(idle.order.target,nearest.id)
})

test('a blocked work rim and a short route are skipped without replacing a queued order',()=>{
  const {w,engine,add,patches}=crew('wc_human')
  const unit=add('wc3_hpea',0)
  const [sealed,partial,open]=patches
  w.refresh()
  unit.x=sealed.x
  unit.y=sealed.y+110
  w.nav.reset([...w.nav.obstacles,{x:sealed.x,y:sealed.y,r:57}])
  assert.equal(harvestApproach(w,unit,sealed),false)
  unit.route.goal={x:partial.x,y:partial.y}
  unit.route.revision=w.nav.version
  unit.route.path=[{x:partial.x,y:partial.y-74}]
  assert.equal(harvestApproach(w,unit,partial),false)
  assert.equal(nearestResource(w,unit,0,false),open)
  engine.assignHarvest(unit,sealed)
  unit.enqueue({action:'move',x:290,y:410})
  for (let i=0;i<2*HZ;i++)gatherCrossResource(w,unit,sealed,()=>false)
  assert.equal(unit.order.target,sealed.id)
  assert.equal(unit.orders[1].action,'move')
})
