import test from 'node:test'
import assert from 'node:assert/strict'
import {World} from '../src/domain/world.ts'
import {Movement} from '../src/domain/movement.ts'
import {Sc2Engine} from '../src/domain/sc2-economy.ts'
import {HZ} from '../src/domain/shared.ts'
import {combatOrders,heroTarget,learnChoice,spellPriority} from '../src/domain/crosscraft/opponent-tactics.ts'
import {talent} from '../src/domain/crosscraft/abilities.ts'
import {advanceRelease} from '../scripts/wc3-release.mjs'

function encounter(){
  const seats=['wc_undead','terran'].map((race,team)=>({
    team,race,side:team,slotIndex:1,name:race,kind:'human',rules:'warcraft',aiProfile:'none',
  }))
  const w=new World('training','sc2','sc2','wc_undead','terran','04A',seats)
  const engine=new Sc2Engine(w,new Movement(w))
  const add=(id,x=400,team=0)=>w.add('wc3_'+id,team,{x,y:420})
  const body=(x=446)=>{
    const a=add('hfoo',x,1)
    a.hp=0
    w.heroes.onDeath(a)
  }
  const actions=a=>w.heroes.snapshot(a,0).actions
  const cast=(a,id,target)=>engine.issue({action:'ability',ids:[a.id],ability:id,target:target?.id},0)
  const decide=(army,enemies=[],friends=army)=>combatOrders(w,engine,0,army,enemies,friends)
  const step=n=>{for(let j=0;j<n;j++){w.tick++;w.heroes.step()}}
  return {w,add,body,decide,cast,actions,step}
}

test('Death Coil opens first, aura for healthy groups, and a wounded knight can learn and cast Pact',()=>{
  const {w,add,actions,cast}=encounter()
  const dk=add('Udea'),foe=add('ogru',530,1)
  assert.equal(learnChoice(dk,actions(dk)).id,'hero:learn:AUdc')
  cast(dk,'hero:learn:AUdc')
  for(let i=0;i<4;i++){
    const victim=add('ogru',505,1)
    w.heroes.creditHit(dk,victim)
    victim.hp=0
    w.heroes.onDeath(victim)
  }
  assert.equal(w.heroes.snapshot(dk,0).level,2)
  assert.equal(learnChoice(dk,actions(dk)).id,'hero:learn:AUau')
  dk.hp=155
  assert.equal(learnChoice(dk,actions(dk)).id,'hero:learn:AUdp')
  cast(dk,'hero:learn:AUdp')
  const pact=actions(dk).find(a=>a.id==='hero:cast:AUdp')
  const coil=actions(dk).find(a=>a.id==='hero:cast:AUdc')
  assert.ok(spellPriority(dk,pact)>spellPriority(dk,coil))
  const skeleton=add('uske',480)
  skeleton.timedLifeMax=skeleton.timedLifeTicks=18*HZ
  const wounded=add('ugho',470)
  wounded.hp=110
  const target=heroTarget(w,dk,'AUdp',talent('AUdp'),[dk,wounded,skeleton],[foe],[wounded,skeleton])
  assert.equal(target,skeleton)
  const mana=dk.energy
  cast(dk,pact.id,target)
  assert.equal(dk.hp,155)
  advanceRelease(w,dk,'AUdp')
  assert.equal(dk.hp,155+skeleton.hp)
  assert.equal(dk.energy,mana-50)
  assert.ok(skeleton.noKillCredit && skeleton.damage>=skeleton.hp)
  assert.equal(wounded.damage,0)
})

test('Pact protects own workers, reserved cutters, laden ghouls, heroes, elites and active passengers',()=>{
  const {w,add}=encounter()
  const dk=add('Udea'),enemy=add('hfoo',565,1)
  const cutter=add('ugho',483),hauler=add('ugho',470),guard=add('ugho',508)
  const elite=add('uabo',487),passenger=add('ugho',490),troop=add('ugho',493)
  const candidates=[add('Ulic',422),add('uaco',433),elite,guard,passenger,hauler]
  for(const unit of [cutter,hauler,passenger,troop])unit.hp=105
  hauler.harvester.gasCargo=20
  passenger.enqueue({action:'load',target:999})
  const choose=(pool,enemies)=>heroTarget(w,dk,'AUdp',talent('AUdp'),[dk,cutter,...pool],enemies,pool)
  dk.hp=180
  assert.equal(choose(candidates,[enemy]),undefined)
  assert.equal(choose([...candidates,troop],[]),undefined)
  assert.equal(choose([...candidates,troop],[enemy]),troop)
  troop.enqueue({action:'harvest',target:999})
  assert.equal(choose([...candidates,troop],[enemy]),undefined)
  dk.hp=dk.maxHp
  assert.equal(choose([add('uske',461)],[enemy]),undefined)
})

test('researched Cannibalize consumes one visible body only when out of danger and not working',()=>{
  const {w,add,body,decide,step}=encounter()
  const ghoul=add('ugho'),enemy=add('hfoo',505,1)
  ghoul.hp=140
  body()
  decide([ghoul])
  assert.equal(w.heroes.corpsesFor(0).length,1)
  w.upgrades[0].add('Ruac')
  decide([ghoul],[enemy])
  assert.equal(w.heroes.corpsesFor(0).length,1)
  ghoul.enqueue({action:'harvest',target:888})
  decide([ghoul])
  assert.equal(ghoul.order.action,'harvest')
  assert.equal(w.heroes.corpsesFor(0).length,1)
  ghoul.finish(true)
  decide([ghoul])
  assert.equal(w.heroes.corpsesFor(0).length,0)
  assert.ok(w.heroes.casting(ghoul))
  step(HZ)
  assert.equal(ghoul.hp,156)
})

test('two necromancers do not reserve the same corpse or spend mana before a fight',()=>{
  const {w,add,decide,body}=encounter()
  const first=add('unec'),second=add('unec',420),enemy=add('hfoo',550,1)
  body(475)
  decide([first,second])
  assert.equal(first.energy,75)
  assert.ok(!w.heroes.casting(first) && !w.heroes.casting(second))
  decide([first,second],[enemy])
  assert.ok(w.heroes.preparing(first))
  assert.equal(w.heroes.preparing(second),false)
  const remaining=w.heroes.windupRemaining(first)
  decide([first,second],[enemy])
  assert.equal(w.heroes.windupRemaining(first),remaining)
  assert.equal(w.heroes.preparing(second),false)
  advanceRelease(w,first,'Arai')
  assert.equal(first.energy,0)
  assert.equal(second.energy,75)
  assert.equal(w.heroes.corpsesFor(0).length,0)
  assert.equal(w.actors.filter(a=>a.kind==='wc3_uske' && a.hp>0).length,2)
})

test('Obsidian Statue prioritizes damaged living allies before replenishing mana',()=>{
  for(const wounded of [false,true]){
    const {w,add,decide}=encounter()
    const statue=add('uobs'),mage=add('unec',466)
    if(wounded)mage.hp-=30
    const hp=mage.hp,mana=mage.energy
    decide([statue],[],[statue,mage])
    const id=wounded?'Arpl':'Arpm'
    assert.equal(statue.order?.ability,'hero:prepare:'+id)
    advanceRelease(w,statue,id)
    assert.equal(mage.hp,hp+(wounded?10:0))
    assert.equal(mage.energy,mana+(wounded?0:2))
  }
})
