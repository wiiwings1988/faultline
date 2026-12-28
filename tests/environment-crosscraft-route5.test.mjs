import assert from 'node:assert/strict'
import test from 'node:test'
import {readFile} from 'node:fs/promises'
import {readWarcraftLayout} from '../src/platform/wc3-map.ts'
import {makeLocalRegion} from '../src/domain/field-layout.ts'
import {installLocalRegion} from '../src/domain/shared.ts'
import {Sim} from '../src/domain/sim.ts'
import {Navigation,distance} from '../src/domain/path.ts'
import {obstaclePaddingFor} from '../src/domain/sc2-data/physics.ts'

async function encounter(file,position) {
  const source = new URL('../map/wc3/02-冰封王座官方/'+file+'.w3x',import.meta.url)
  const region = makeLocalRegion(await readWarcraftLayout(await readFile(source)))
  installLocalRegion(region)
  const seats = ['wc_nightelf','terran'].map((race,team)=>({
    team,side:team,slotIndex:1,name:race,race,rules:'starcraft',
    kind:team?'ai':'human',aiProfile:team?'macro':'none',
  }))
  const sim = new Sim('sc2','local','sc2','wc_nightelf','terran','macro',undefined,seats,'legacy',1,true)
  const w=sim.world
  const scout=w.add('wc3_ewsp',0,position)
  w.refresh()
  sim.debugCheat('power overwhelming')
  sim.debugCheat('black sheep wall')
  assert.equal(distance(position,scout),0)
  const pad=obstaclePaddingFor(scout)
  assert.equal(pad,6)
  const walk=(x,y,limit)=>{
    const target={x,y}
    sim.command({action:'move',ids:[scout.id],x,y})
    assert.equal(scout.order?.action,'move')
    for(let i=0;i<limit && scout.order?.action==='move';i++){
      sim.step()
      sim.flushEvents()
      assert.ok(region.walkable(scout,16),'entered blocked WPM terrain')
      assert.ok(w.nav.clear(scout,scout,[],pad),'overlapped an obstacle')
    }
    assert.equal(scout.order,undefined)
    assert.ok(distance(scout,target)<22,JSON.stringify({target,actual:[scout.x,scout.y]}))
  }
  return {walk,nav:w.nav,region,pad,scout}
}

test('Bandit Ridge: walk out of the reproducing pocket, reach the west mine and cross back toward base',async()=>{
  const start={x:2592,y:4176}
  const {walk,nav,region,pad}=await encounter('(2)banditridge',start)
  const goal={x:1730,y:4200}
  const legacy=new Navigation(nav.width,nav.height,region.walkable)
  legacy.reset(nav.obstacles)
  assert.ok(distance(legacy.route(start,goal,[],0,pad).at(-1),goal)>800)
  const route=nav.route(start,goal,[],0,pad)
  assert.deepEqual(route.at(-1),goal)
  let previous=start
  for (const point of route) {
    assert.ok(nav.clear(previous,point,[],pad))
    previous=point
  }
  for(const clearance of [16,24]){
    assert.deepEqual(nav.route(start,goal,[],0,clearance),legacy.route(start,goal,[],0,clearance))
  }
  walk(1730,4200,450)
  walk(2080,3256,350)
  walk(2360,3368,160)
  walk(1680,1680,700)
})

test('Twisted Meadows: reach the original west shore but do not route onto the two WPM islands',async()=>{
  const {walk,nav,pad}=await encounter('(4)twistedmeadows',{x:2288,y:2656})
  walk(2179,2744,260)
  walk(1470,3050,500)
  for(const [a,b] of [[{x:5392,y:4528},{x:5359,y:4698}],[{x:4768,y:1792},{x:4930,y:1944}]]){
    assert.ok(nav.clear(a,a,[],16))
    const route=nav.route(a,b,[],0,pad)
    assert.ok(distance(route.at(-1),b)>65,'cannot cross a water gap')
  }
})

test('the opt-in retry reuses only static clearances and invalidates them with each obstacle revision',()=>{
  const start={x:32,y:64},goal={x:224,y:64}
  const trees=[24,72,120,168].map(y=>({x:128,y,r:12}))
  const block={x:128,y:96,r:82}
  const nav=new Navigation(256,192,undefined,true)
  nav.reset(trees)
  const reaches=(pad,occupied=[])=>distance(nav.route(start,goal,occupied,0,pad).at(-1),goal)<1
  assert.equal(reaches(6),true)
  assert.equal(reaches(16),false)
  assert.equal(reaches(6,[block]),false)
  assert.equal(reaches(6),true)
  nav.reset([...trees,block])
  assert.equal(reaches(6),false)
  nav.reset(trees)
  assert.equal(reaches(6),true)
  nav.reset(trees.filter(t=>t.y!==72))
  assert.equal(reaches(16),true)
})
