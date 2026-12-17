import test from 'node:test'
import assert from 'node:assert/strict'
import {Sim} from '../src/domain/sim.ts'
import {World} from '../src/domain/world.ts'
import {Movement} from '../src/domain/movement.ts'
import {Economy} from '../src/domain/economy.ts'
import {D,HZ,coastalTerrain,coastalToWorld,coastalWalkable,mapLayout,military,siteAllowed} from '../src/domain/shared.ts'
const p=coastalToWorld
const length=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)

function checkSegment(a,b){
 const n=Math.ceil(length(a,b)/4)
 for(let i=0;i<=n;i++){const u=n?i/n:0;assert.ok(coastalWalkable({x:a.x+(b.x-a.x)*u,y:a.y+(b.y-a.y)*u},23.9),'route crossed water or shore clearance')}
}

test('coastal data distinguishes open sea, lagoon, permanent crossings and reserved ford',()=>{
 for(const q of [p(20,400),p(500,550),p(500,750),p(500,375)])assert.equal(coastalWalkable(q),false)
 for(const q of [p(350,330),p(500,330),p(650,330),p(500,450),p(500,680)])assert.equal(coastalWalkable(q,24),true)
 assert.equal(coastalWalkable(p(500,405)),true)
 assert.equal(coastalWalkable(p(500,405),24),false,'a centre on the bridge is not enough clearance for a body')
 assert.equal(coastalWalkable({x:NaN,y:0}),false)
 assert.equal(coastalTerrain.bridge.h*1664/800,208)
 assert.ok(coastalTerrain.dyke.h*1664/800>=130)
})

test('real Navigation keeps north, middle and south crossings while detouring around open water',()=>{
 const w=new World('coastal');w.refresh()
 for(const y of [330,450,680]){
  const a=p(350,y),b=p(650,y),route=w.nav.route(a,b)
  assert.ok(route.length)
  assert.ok(length(route.at(-1),b)<2)
  let from=a;for(const q of route){checkSegment(from,q);from=q}
 }
 const a=p(350,550),b=p(650,550)
 assert.equal(w.nav.clear(a,b),false)
 const route=w.nav.route(a,b)
 assert.ok(route.length>1,'must not collapse the lagoon into a direct segment')
 let from=a;for(const q of route){checkSegment(from,q);from=q}
 const inWater=p(500,550);w.nav.constrain(inWater)
 assert.ok(coastalWalkable(inWater,24))
})

test('coastal setup has four HQs under two existing ledgers and never changes default openings',()=>{
 assert.deepEqual(new Sim('training').frame(),new Sim('training','training').frame())
 const legacy=new Sim('training').frame()
 assert.equal(legacy.map,undefined);assert.equal(legacy.entities.length,33);assert.equal(legacy.pop,17)
 const sim=new Sim('training','coastal'),world=sim.world,frame=sim.frame()
 assert.equal(frame.map,'coastal')
 for(const team of [0,1])assert.equal(world.actors.filter(e=>e.team===team&&e.kind==='hq').length,2)
 assert.deepEqual(world.money,[240,240]);assert.equal(world.population(0).cap,44)
 for(const actor of world.actors)assert.ok(coastalWalkable(actor,D[actor.kind].r),'initial actor overlaps water '+actor.id)
 assert.equal(frame.entities.some(e=>e.team===1),false,'unscouted enemy is not exposed by the new map')
 assert.equal(mapLayout('coastal').starts.length,4)
})

test('a real moving formation crosses the lagoon by a permanent route without walking on water',()=>{
 const w=new World('coastal'),movement=new Movement(w)
 const units=Array.from({length:6},(_,i)=>w.add('striker',0,{x:p(350,550).x-(i%2)*50,y:p(350,550).y+Math.floor(i/2)*48}))
 w.refresh()
 const slots=movement.formation(units,p(650,550)),done=new Set()
 for(let tick=1;tick<=900&&done.size<units.length;tick++){
  w.tick=tick
  units.forEach((e,i)=>{e.moving=false;if(!done.has(e.id)&&movement.go(e,slots[i],10))done.add(e.id)})
  movement.separate()
  for(const e of units)assert.ok(coastalWalkable(e,23.9),'formation body crossed water on tick '+tick)
 }
 assert.equal(done.size,units.length)
})

test('water build rejection is authoritative and spends no money; legal land remains buildable',()=>{
 const w=new World('coastal'),m=new Movement(w),economy=new Economy(w,m)
 const hq=w.add('hq',0,p(350,500)),worker=w.add('worker',0,p(300,490));w.refresh()
 const water=p(500,550),land=p(300,400)
 assert.ok(w.sees(0,water))
 assert.equal(siteAllowed('relay',water,[hq,worker],0,'coastal'),false)
 assert.equal(siteAllowed('relay',land,[hq,worker],0,'coastal'),true)
 const count=w.actors.length,money=w.money[0]
 assert.match(economy.reserve(0,[worker],'relay',water),/地块/)
 assert.equal(w.money[0],money);assert.equal(w.actors.length,count)
 assert.equal(economy.reserve(0,[worker],'relay',land),undefined)
 assert.equal(w.money[0],money-D.relay.cost)
})

test('coastal formation slots and crowded spawn fallback stay on usable terrain',()=>{
 const w=new World('coastal'),m=new Movement(w),centre=p(375,470)
 for(let i=0;i<14;i++){const a=i*Math.PI*2/14;w.add('firebat',0,{x:centre.x+Math.cos(a)*46,y:centre.y+Math.sin(a)*46})}
 w.add('firebat',0,centre);w.refresh()
 const spawn=m.spawn('firebat',0,{...centre})
 assert.ok(w.nav.clear(spawn,spawn));assert.ok(coastalWalkable(spawn,24))
 const movers=Array.from({length:9},(_,i)=>w.add('striker',0,{x:500+i*45,y:900}))
 const slots=m.formation(movers,p(500,550))
 for(const q of slots)assert.ok(coastalWalkable(q,24),'water command produced a wet formation slot')
})

test('coastal public frames keep harvesting and production while mobile centres remain dry',()=>{
 const sim=new Sim('training','coastal'),first=sim.frame(),bay=first.entities.find(e=>e.kind==='bay'&&e.team===0)
 sim.command({action:'train',ids:[bay.id],kind:'firebat'})
 const queued=sim.frame()
 assert.equal(queued.money,first.money-D.firebat.cost)
 assert.equal(queued.pop,first.pop+D.firebat.pop)
 for(let i=0;i<10*HZ;i++){
  sim.step()
  for(const e of sim.world.actors)if(e.mobile)assert.ok(coastalWalkable(e,23.9),'mobile unit entered water '+e.id)
 }
 const after=sim.frame()
 assert.equal(after.entities.filter(e=>e.kind==='firebat'&&e.team===0).length,4)
 assert.ok(after.money>queued.money,'workers still return harvested resources')
 assert.equal(after.map,'coastal')
})

test('coastal two-team economy and the original AI wave keep using land during a full opening',()=>{
 const sim=new Sim('training','coastal'),initial=new Map(sim.world.actors.map(e=>[e.id,{x:e.x,y:e.y}]))
 let firstWave=false,maxTravel=0,enemyProduced=false
 for(let tick=1;tick<=100*HZ;tick++){
  sim.step()
  for(const e of sim.world.actors){
   if(e.mobile)assert.ok(coastalWalkable(e,23.9),'opening entered water at tick '+tick+' actor '+e.id)
   if(e.team!==1||!military(e))continue
   const start=initial.get(e.id)
   if(!start){enemyProduced=true;continue}
   if(tick>=75*HZ&&e.order?.action==='advance')firstWave=true
   maxTravel=Math.max(maxTravel,length(e,start))
  }
 }
 assert.ok(firstWave,'the existing AI first wave must still issue its normal advance')
 assert.ok(maxTravel>600,'the original army must actually traverse the new map')
 assert.ok(enemyProduced,'the existing AI must still produce military units')
 assert.ok(sim.world.actors.some(e=>e.team===1&&e.kind==='relay'&&e.ready),'the existing AI build order must complete on land')
 assert.ok(sim.world.money[0]>240&&sim.world.money[1]>240,'both team ledgers still receive harvesting income')
})
