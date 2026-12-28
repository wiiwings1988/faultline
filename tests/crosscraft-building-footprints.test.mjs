import test from 'node:test'
import assert from 'node:assert/strict'
import {WC3_UNIT_SPECS,WC3_DEPENDENCIES} from '../src/units/wc3-catalog.ts'
import {WC3_FOOTPRINTS} from '../src/units/wc3-footprints.ts'
import {D,wallRadius,placementRadius,footprintRadius,movingRadius,siteAllowed} from '../src/domain/shared.ts'
import {World} from '../src/domain/world.ts'
import {obstaclePaddingFor} from '../src/domain/sc2-data/physics.ts'
import {evolve,rootAncient,stepRoot,rootDuration} from '../src/domain/crosscraft/economy.ts'
import {openingHallPoint} from '../src/domain/crosscraft/opening.ts'

function arena(race='wc_nightelf') {
  const seats=[race,'zerg'].map((race,team)=>({team,side:team,race,rules:'warcraft',kind:'human',aiProfile:'none',slotIndex:1}))
  return new World('training','sc2','sc2',race,'zerg','04A',seats)
}
const origin={x:500,y:250}
const point=d=>({x:origin.x+d,y:origin.y})
const site=(kind,p=origin)=>({kind,team:0,hp:100,build:1,...p})

test('all four WC building rosters keep the original combat data and reserve each upgrade chain',()=>{
  const buildings=Object.values(WC3_UNIT_SPECS).filter(s=>s.building && !s.neutral)
  assert.equal(buildings.length,56)
  assert.deepEqual(Object.keys(WC3_FOOTPRINTS).sort(),buildings.map(s=>s.id).sort())
  for(const s of buildings){
    assert.equal(D[s.id].r,s.r,s.id)
    assert.ok(placementRadius(s.id)>=wallRadius(s.id) && wallRadius(s.id)>0,s.id)
    assert.equal(!!WC3_FOOTPRINTS[s.id][2],s.ancient,s.id)
    for(const next of WC3_DEPENDENCIES[s.id].upgradesTo)
      assert.equal(placementRadius(s.id),placementRadius(next),s.id+' to '+next)
  }
  for(const k of ['sc2_hatchery','sc2_command_center','sc2_nexus','wc3_hfoo','wc3_ngol']){
    assert.equal(wallRadius(k),D[k].r)
    assert.equal(placementRadius(k),D[k].r)
  }
})

test('the same spacing gates a preview, a reserved site, and mixed SC/WC neighbours',()=>{
  const a=site('wc3_ogre')
  const allowed=(kind,d)=>siteAllowed(kind,point(d),[a],0,'training',undefined,true)
  assert.equal(D.wc3_ogre.r,66)
  assert.equal(allowed(a.kind,144),false)
  for(const k of [a.kind,'wc3_hhou','wc3_eaom','sc2_supply_depot']){
    const gap=placementRadius(k)+placementRadius(a.kind)+12
    a.started=false
    assert.equal(allowed(k,gap-1),false)
    assert.equal(allowed(k,gap),true)
    a.started=true
    assert.equal(allowed(k,gap-1),false)
  }
})

test('only started walls block walking and the grade above a unit is not treated as a wall',()=>{
  const w=arena('wc_human')
  const b=w.add('wc3_htow',0,origin)
  b.started=false
  w.refresh()
  assert.ok(w.nav.clear(origin,origin,[],0))
  b.started=true
  w.refresh()
  const pad=8
  const close=point(wallRadius(b.kind)+pad-1)
  const lane=point(wallRadius(b.kind)+pad+1)
  assert.ok(!w.nav.clear(close,close,[],pad))
  assert.ok(w.nav.clear(lane,lane,[],pad))
  assert.ok(!siteAllowed('wc3_hhou',lane,w.actors,0,'training',undefined,true))
})

test('a blocked tier increase cannot debit resources or overwrite the lower form',()=>{
  const w=arena('wc_human')
  const keep=w.add('wc3_hkee',0,origin)
  w.add('wc3_halt',0,point(290))
  const obstruction=w.add('wc3_hhou',0,point(116))
  w.money[0]=w.gas[0]=3000
  w.refresh()
  assert.equal(evolve(w,keep,'wc3_hcas'),false)
  assert.deepEqual([w.money[0],w.gas[0]],[3000,3000])
  assert.equal(keep.morphTarget,undefined)
  obstruction.hp=0
  w.refresh()
  assert.ok(evolve(w,keep,'wc3_hcas'))
})

test('walking ancients free the foundation, reserve again at root start and recheck on completion',()=>{
  const w=arena()
  const tree=w.add('wc3_eaom',0,origin)
  w.refresh()
  const finish=()=>{for(let i=0;i<rootDuration;i++)stepRoot(w,tree)}
  assert.ok(rootAncient(w,tree))
  finish()
  assert.equal(tree.uprooted,true)
  assert.equal(obstaclePaddingFor(tree),movingRadius(tree))
  assert.equal(footprintRadius(tree),movingRadius(tree))
  assert.ok(w.nav.clear(origin,origin,[],0))
  assert.ok(rootAncient(w,tree))
  assert.equal(footprintRadius(tree),placementRadius(tree.kind))
  assert.equal(footprintRadius({...site(tree.kind),uprooted:true,morphProgress:0}),placementRadius(tree.kind))
  const soldier=w.add('wc3_hfoo',1,point(48))
  finish()
  assert.equal(tree.uprooted,true)
  assert.equal(soldier.x,point(48).x)
  soldier.x+=150
  assert.ok(rootAncient(w,tree))
  finish()
  assert.equal(tree.uprooted,false)
  assert.ok(!w.nav.clear(origin,origin,[],0))
})

test('a tight spawn retains the mine coordinates and leaves space for future rooted tiers',()=>{
  const w=arena()
  const start={...origin,team:0}
  const mine=w.add('sc2_geyser',2,point(145))
  mine.resource={openingFor:0,shape:'deposit',appearance:'goldMine',radius:44}
  const p=openingHallPoint(w,start,'wc3_etol','wc3_egol',[start])
  assert.equal(mine.x,point(145).x)
  assert.ok(Math.hypot(p.x-mine.x,p.y-mine.y)>=placementRadius('wc3_etoe')+placementRadius('wc3_egol')+12)
})
