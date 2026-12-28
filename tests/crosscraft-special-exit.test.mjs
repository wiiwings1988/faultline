import assert from 'node:assert/strict'
import test from 'node:test'
import {World} from '../src/domain/world.ts'
import {Movement} from '../src/domain/movement.ts'
import {Sc2Engine} from '../src/domain/sc2-economy.ts'
import {D, HZ, NEUTRAL_TEAM, wallRadius} from '../src/domain/shared.ts'
import {distance} from '../src/domain/path.ts'
import {WC3_ROSTERS} from '../src/units/wc3-catalog.ts'

function arena(race) {
  const seats = [race,'zerg'].map((race,team)=>({team,side:team,race,rules:'warcraft',kind:'human',name:race,aiProfile:'none',slotIndex:1}))
  const w = new World('training','sc2','sc2',race,'zerg','04A',seats)
  const engine = new Sc2Engine(w,new Movement(w))
  w.money[0] = w.gas[0] = 1000
  const add = (kind,x,team=0)=>w.add(kind,team,{x,y:240})
  const cast = (a,ability,target)=>engine.issue({action:'ability',ids:[a.id],ability,target:target?.id},0)
  // Block every doorway. Open land beyond this ring must stay out of reach.
  const seal = site=>w.nav.reset([...w.nav.obstacles,{x:site.x,y:site.y,r:wallRadius(site.kind)+35}])
  const tick = unit=>{ w.tick++; engine.stepActor(unit,()=>{},()=>{}) }
  const hall = add(WC3_ROSTERS[race].base,320)
  return {w,engine,add,cast,seal,tick,hall}
}

function outside(w,site,unit) {
  assert.ok(unit && unit.garrisonId === undefined)
  assert.ok(distance(unit,site) >= wallRadius(site.kind) + D[unit.kind].r)
  assert.ok(w.nav.clear(unit,unit,[],D[unit.kind].r))
}

test('all four altars keep a blocked revival and release the hero without charging again',()=>{
  for (const [race,kind] of Object.entries({wc_human:'wc3_halt',wc_orc:'wc3_oalt',wc_undead:'wc3_uaod',wc_nightelf:'wc3_eate'})) {
    const {w,add,cast,seal} = arena(race)
    const altar = add(kind,680)
    const hero = add(WC3_ROSTERS[race].heroes[0],960)
    w.refresh()
    hero.hp = 0
    w.heroes.onDeath(hero)
    cast(altar,'hero:revive:'+hero.kind)
    const paid = w.money[0]
    assert.ok(paid < 1000)
    seal(altar)
    w.tick = altar.revival.end
    w.heroes.step()
    assert.equal(altar.revival?.kind,hero.kind)
    assert.equal(w.actors.some(a=>a.hero && a.hp>0),false)
    w.refresh()
    w.tick++
    w.heroes.step()
    outside(w,altar,w.actors.find(a=>a.hero && a.hp>0))
    assert.equal(altar.revival,undefined)
    assert.equal(w.money[0],paid)
  }
})

test('blocked tavern hire and awakening can retry without losing gold, lumber or the hero',()=>{
  const {w,add,cast,seal} = arena('wc_human')
  add('wc3_halt',560)
  const tavern = add('wc3_ntav',950,NEUTRAL_TEAM)
  const buyer = add('wc3_hfoo',800)
  w.refresh()
  w.tick = 135*HZ
  for (const action of ['hero:buy:'+tavern.id+':wc3_Nalc','hero:awaken:wc3_Nalc']) {
    const balance = [w.money[0],w.gas[0]]
    seal(tavern)
    cast(buyer,action)
    assert.deepEqual([w.money[0],w.gas[0]],balance)
    assert.equal(w.actors.some(a=>a.hero && a.hp>0),false)
    w.refresh()
    cast(buyer,action)
    const hero = w.actors.find(a=>a.hero && a.hp>0)
    outside(w,tavern,hero)
    assert.equal(hero.kind,'wc3_Nalc')
    if (action.startsWith('hero:buy:')) {
      hero.hp = 0
      w.heroes.onDeath(hero)
    } else assert.equal(hero.hp,Math.floor(hero.maxHp/2))
  }
})

test('a sealed pit holds the same unit until a shade or cancelled acolyte can exit',()=>{
  for (const cancel of [false,true]) {
    const {w,add,cast,seal,engine,tick} = arena('wc_undead')
    const pit = add('wc3_usap',680)
    const worker = add('wc3_uaco',940)
    w.refresh()
    cast(worker,'hero:cast:Alam',pit)
    for (let i=0;i<5*HZ && !worker.garrisonId;i++) tick(worker)
    assert.equal(worker.garrisonId,pit.id)
    seal(pit)
    if (cancel) engine.issue({action:'cancel',ids:[pit.id]},0)
    else for (let i=0;i<15*HZ;i++) tick(pit)
    tick(pit)
    assert.equal(pit.sacrificeTicks,0)
    assert.equal(w.find(worker.id),undefined)
    w.refresh()
    tick(pit)
    assert.equal(pit.sacrificeId,undefined)
    assert.equal(worker.kind,cancel?'wc3_uaco':'wc3_ushd')
    outside(w,pit,worker)
  }
})

test('militia can take arms and return to work at the castle wall',()=>{
  const {w,add,cast,hall,tick} = arena('wc_human')
  hall.morphKind('wc3_hcas')
  const worker = add('wc3_hpea',550)
  w.refresh()
  cast(worker,'hero:cast:Amil')
  for (let i=0;i<4*HZ && worker.kind==='wc3_hpea';i++) tick(worker)
  assert.equal(worker.kind,'wc3_hmil')
  outside(w,hall,worker)
  cast(hall,'back_to_work')
  tick(worker)
  assert.equal(worker.kind,'wc3_hpea')
})

test('the entangled mine keeps the 43-unit station and the five-second channel',()=>{
  const {w,add,hall,tick,engine} = arena('wc_nightelf')
  const deposit = add('sc2_geyser',570,NEUTRAL_TEAM)
  const mine = add('wc3_egol',570)
  mine.hostGeyserId = deposit.id
  mine.entangledBy = hall.id
  mine.geyserReserve = deposit.geyserReserve = 500
  const wisp = add('wc3_ewsp',470)
  w.refresh()
  engine.assignHarvest(wisp,mine)
  for (let i=0;i<2*HZ && !wisp.harvester.inEntangledMine;i++) tick(wisp)
  assert.equal(wisp.harvester.inEntangledMine,true)
  w.refresh()
  outside(w,mine,wisp)
  assert.ok(Math.abs(distance(wisp,mine)-43)<.01)
  for (let i=0;i<5*HZ-2;i++) tick(wisp)
  assert.equal(w.money[0],1000)
  tick(wisp)
  assert.equal(w.money[0],1010)
  assert.equal(deposit.geyserReserve,490)
})
