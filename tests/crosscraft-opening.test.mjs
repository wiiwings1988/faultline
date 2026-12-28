import test from 'node:test'
import assert from 'node:assert/strict'
import {Sim} from '../src/domain/sim.ts'
import {Session} from '../src/application/session.ts'
import {HZ,isBlighted} from '../src/domain/shared.ts'
import {WC3_ITEMS} from '../src/units/wc3-catalog.ts'
import {controls} from '../src/application/actions.ts'

function versus(race,rules='warcraft',opponent='wc_undead',ai='none') {
  const seats=[race,opponent].map((race,team)=>({
    team,side:team,race,rules,name:race,slotIndex:1,kind:team?'ai':'human',aiProfile:team?ai:'none',
  }))
  return new Sim('sc2','ashes','sc2',race,opponent,ai,undefined,seats,'legacy',17,true)
}

const parties={
 wc_human:['htow','hpea','hpea','hpea','hpea','hpea'],
 wc_orc:['ogre','opeo','opeo','opeo','opeo','opeo'],
 wc_undead:['unpl','ugol','uaco','uaco','uaco','ugho'],
 wc_nightelf:['etol','egol','ewsp','ewsp','ewsp','ewsp','ewsp'],
}
for (const [race,expected] of Object.entries(parties)) for(const rules of ['starcraft','warcraft']) {
 test(race+' always uses its own melee start under '+rules,()=>{
   const sim=versus(race,rules,race)
   for (const team of [0,1]){
     const f=sim.frame(team,{preserveEvents:true})
     const mine=f.entities.filter(a=>a.team===team)
     assert.deepEqual(mine.map(e=>e.kind.slice(4)).sort(),[...expected].sort())
     assert.equal(f.rules,rules)
     assert.equal(f.pop,5)
     assert.deepEqual([f.money,f.gas],rules==='warcraft'?[500,150]:[300,50])
     const hall=mine.find(a=>a.kind===('wc3_'+expected[0]))
     if(race==='wc_human')assert.ok(hall.heroView.actions.some(a=>a.id==='hero:cast:Amic'))
     if(race==='wc_nightelf')assert.equal(mine.find(e=>e.kind==='wc3_egol').entangledBy,hall.id)
     if(race==='wc_undead'){
       const ghoul=mine.find(e=>e.kind==='wc3_ugho')
       const ore=mine.find(e=>e.kind==='wc3_ugol')
       assert.ok(Math.hypot(ghoul.x-hall.x,ghoul.y-hall.y)<175)
       assert.ok(isBlighted({x:ore.x+(hall.x-ore.x)*.53,y:ore.y+(hall.y-ore.y)*.53},f.blight))
       if(!team)assert.equal(f.entities.find(e=>e.id===ghoul.target).kind,'sc2_mineral')
     }
   }
   for(let i=0;i<24*HZ;i++)sim.step()
   const next=sim.frame(0)
   assert.ok(next.money>(rules==='warcraft'?500:300))
   assert.ok(next.gas>(rules==='warcraft'?150:50))
 })
}

test('a depleted tree cannot silently transfer a human lumber worker to gold',()=>{
 const sim=versus('wc_human'),w=sim.world
 const party=w.actorsForTeam(0)
 const worker=party.find(e=>w.find(e.order?.target)?.resource?.appearance==='tree')
 const tree=w.find(worker.order.target)
 tree.hp=1
 const wood=w.gas[0]
 for(let tick=0;tick<25*HZ;tick++)sim.step()
 assert.equal(tree.hp,0)
 assert.ok(w.gas[0]>wood)
 assert.equal(worker.order.action,'harvest')
 assert.notEqual(worker.order.target,tree.id)
 assert.equal(w.find(worker.order.target).resource.shape,'scatter')
})

test('the AI counts mine residents when balancing the tree line after a moon well',()=>{
 const sim=versus('wc_orc','warcraft','wc_nightelf','full')
 for(let i=0;i<245*HZ;i++){sim.step();sim.flushEvents()}
 const party=sim.world.actorsForTeam(1)
 assert.ok(party.some(e=>e.kind==='wc3_emow'&&e.ready))
 assert.ok(party.some(e=>e.kind==='wc3_earc'||e.kind==='wc3_esen'))
 assert.ok(party.some(e=>e.kind==='wc3_ewsp' && e.harvester.inEntangledMine))
 assert.ok(party.some(e=>e.kind==='wc3_ewsp' && sim.world.find(e.order?.target)?.kind==='sc2_mineral'))
})

test('army quick-select leaves working ghouls behind, but can still command them directly',()=>{
 const sim=versus('wc_undead')
 const w=sim.world
 const ghoul=w.actorsForTeam(0).find(e=>e.kind==='wc3_ugho')
 const guard=w.add('wc3_ugho',0,{x:ghoul.x+65,y:ghoul.y+50})
 const game=new Session({rate(){},command(c){sim.command(c)}},{look(){},bounds(){return {x:0,y:0,w:4000,h:4000}}},{play(){},mute(){}},undefined,'sc2')
 game.accept(sim.frame(0))
 game.use('army')
 assert.deepEqual(game.chosen.map(e=>e.id),[guard.id])
 game.choose(game.frame.entities.filter(e=>e.id===ghoul.id))
 assert.deepEqual(game.chosen.map(e=>e.id),[ghoul.id])
})

test('a second selected caster can provide a cast when the first caster has no mana',()=>{
 const sim=versus('wc_human')
 const a=sim.world.add('wc3_hmpr',0,{x:3000,y:3616})
 const b=sim.world.add('wc3_hmpr',0,{x:3000,y:3680})
 a.energy=0
 b.energy=b.maxEnergy
 const frame=sim.frame(0)
 const chosen=frame.entities.filter(e=>e.id===a.id || e.id===b.id)
 const c=controls(chosen,'sc2','sc2','',frame.entities,frame.upgrades,'grid').find(item=>item.id==='ability:hero:cast:Ahea')
 assert.ok(c)
 assert.equal(c.disabledReason,undefined)
 const orders=[]
 const game=new Session({rate(){},command(c){orders.push(c)}},{look(){},bounds(){return {x:0,y:0,w:4000,h:4000}}},{play(){},mute(){}},undefined,'sc2')
 game.accept(frame)
 game.choose(chosen)
 game.use(c.id)
 game.target(a,false,true,chosen[0])
 assert.deepEqual(orders.at(-1).ids,[b.id])
 assert.equal(orders.at(-1).append,true)
})

test('a Shift-clicked mana potion waits for Blizzard to finish before consuming a charge',()=>{
 const sim=versus('wc_human'), w=sim.world
 for(let i=0;i<WC3_ITEMS.pman.stockStartSec*HZ;i++){sim.step();sim.flushEvents()}
 const mage=w.add('wc3_Hamg',0,{x:3000,y:3616})
 const shop=w.add('wc3_hvlt',0,{x:2920,y:3616})
 w.refresh()
 const cast=(ability,fields={})=>sim.command({action:'ability',ids:[mage.id],ability:'hero:'+ability,...fields},0)
 cast('buy:'+shop.id+':pman')
 cast('learn:AHbz')
 cast('cast:AHbz',{x:2850,y:3510})
 assert.ok(w.heroes.casting(mage))
 const game=new Session({rate(){},command(c){sim.command(c,0)}},{look(){},bounds(){return {x:0,y:0,w:4000,h:4000}}},{play(){},mute(){}},undefined,'sc2')
 const frame=sim.frame(0)
 game.accept(frame)
 const actor=frame.entities.find(e=>e.id===mage.id)
 game.choose([actor])
 const use=actor.heroView.actions.find(a=>a.id.startsWith('hero:use:') && a.id.endsWith(':pman'))
 assert.ok(use)
 assert.equal(w.heroes.windupRemaining(mage),.3)
 for(let i=0;i<6;i++)sim.step()
 const spent=mage.energy
 game.use('ability:'+use.id,true)
 assert.equal(mage.energy,spent)
 assert.equal(mage.orders.at(-1)?.ability,use.id)
 for(let i=0;i<6*HZ-1;i++)sim.step()
 assert.ok(w.heroes.casting(mage))
 assert.ok(!mage.abilityCds.has('item:pman'))
 for(let i=0;i<2*HZ;i++)sim.step()
 assert.ok(!w.heroes.casting(mage))
 assert.ok(mage.energy>spent+50)
 assert.ok(mage.abilityCds.has('item:pman'))
 assert.ok(!sim.frame(0).entities.find(e=>e.id===mage.id).heroView.actions.some(a=>a.id===use.id))
})

test('a repeated group spell picks an idle priest, Shift keeps it behind the first cast',()=>{
 const sim=versus('wc_human'),w=sim.world
 const first=w.add('wc3_hmpr',0,{x:3000,y:3616})
 const second=w.add('wc3_hmpr',0,{x:3000,y:3680})
 const patient=w.add('wc3_hfoo',0,{x:3040,y:3620})
 patient.hp-=75
 w.refresh()
 sim.command({action:'ability',ability:'hero:cast:Ahea',ids:[first.id],target:patient.id},0)
 const frame=sim.frame(0)
 const orders=[]
 const session=new Session({rate(){},command(c){orders.push(c)}},{look(){},bounds(){return {x:0,y:0,w:4096,h:4096}}},{play(){},mute(){}},undefined,'sc2')
 session.accept(frame)
 session.choose(frame.entities.filter(a=>a.id===first.id || a.id===second.id))
 const target=frame.entities.find(a=>a.id===patient.id)
 for(const append of [false,true]){
   session.use('ability:hero:cast:Ahea')
   session.target(patient,false,append,target)
   assert.deepEqual(orders.at(-1).ids,[append?first.id:second.id])
 }
})
