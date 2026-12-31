import assert from 'node:assert/strict'
import test from 'node:test'
import {Sim} from '../src/domain/sim.ts'
import {World} from '../src/domain/world.ts'
import {Movement} from '../src/domain/movement.ts'
import {Sc2Engine} from '../src/domain/sc2-economy.ts'
import {D,HZ,NEUTRAL_TEAM} from '../src/domain/shared.ts'
import {SC_HERO_SPECS,SC_HERO_UNIT_KINDS} from '../src/units/sc-hero-catalog.ts'
import {sc2TrainList} from '../src/units/sc2-terran.ts'
import {talent} from '../src/domain/crosscraft/abilities.ts'
import {advanceRelease} from '../scripts/wc3-release.mjs'

const seats=race=>[race,'wc_orc'].map((r,team)=>({
  team,side:team,slotIndex:1,race:r,name:r,rules:'warcraft',kind:'human',aiProfile:'none',
}))

// Separate the production ledger from harvesting. All queue operations use
// the melee command handler; only the initial fixture and budget are seeded.
function setup(race='terran'){
  const w=new World('training','sc2','sc2',race,'wc_orc','04A',seats(race))
  const engine=new Sc2Engine(w,new Movement(w))
  const add=(kind,x=400,y=350,team=0)=>w.add(kind,team,{x,y})
  const cmd=(a,action,extra)=>engine.issue({action,ids:[a.id],...extra},a.team)
  const ability=(a,key,b,append=false)=>cmd(a,'ability',{ability:'hero:'+key,target:b?.id,x:b?.x,y:b?.y,append})
  const view=a=>w.heroes.snapshot(a,a.team)
  const step=n=>{for(let i=0;i<n;i++){w.tick++;w.heroes.step()}}
  const die=a=>{a.hp=0;w.heroes.onDeath(a)}
  const kill=(a,kind)=>{
    const victim=add(kind,a.x+35,a.y,1)
    w.heroes.creditHit(a,victim)
    die(victim)
  }
  return {w,engine,add,cmd,ability,view,step,kill,die}
}

const paths={
  wc_human:['wc3_halt','wc3_hkee','wc3_hcas'],
  wc_orc:['wc3_oalt','wc3_ostr','wc3_ofrt'],
  wc_undead:['wc3_uaod','wc3_unp1','wc3_unp2'],
  wc_nightelf:['wc3_eate','wc3_etoa','wc3_etoe'],
  terran:['scx_officer_corps','sc2_factory','sc2_starport'],
  zerg:['scx_brood_cradle','sc2_lair','sc2_hive'],
  protoss:['scx_memory_spire','sc2_robotics_facility','sc2_robotics_bay'],
}

for(const [race,[altar,tier2,tier3]] of Object.entries(paths)){
  test(race+' / altar, first free recruit, paid second and third heroes, cancellation and slot limits',()=>{
    const {w,engine,add,cmd,die}=setup(race)
    const site=add(altar)
    add('sc2_pylon',530)
    add('sc2_pylon',725)
    add('sc2_pylon',905)
    w.refresh()
    assert.deepEqual([D[altar].cost,D[altar].gas,D[altar].time],[180,50,60])
    const kinds=sc2TrainList(altar).map(row=>row.kind)
    assert.equal(kinds.length,4)
    for(const k of kinds)assert.deepEqual([D[k].cost,D[k].gas,D[k].pop,D[k].time],[400,100,5,55])
    const [one,two,three,four]=kinds
    const recruit=kind=>cmd(site,'train',{kind})
    w.money[0]=w.gas[0]=0
    recruit(one)
    assert.equal(site.freeRecruit,one)
    assert.deepEqual(site.factory.jobs,[one])
    assert.equal(w.heroes.canTrain(0,two),false)
    for(let i=0;i<55*HZ;i++){
      w.tick++
      engine.stepActor(site,()=>{},()=>{})
    }
    const first=w.actors.find(a=>a.hero)
    assert.equal(first.kind,one)
    assert.equal(first.energy,100)
    assert.equal(site.freeRecruit,undefined)
    assert.equal(w.heroes.canTrain(0,one),false)
    assert.equal(w.heroes.canTrain(0,two),false)
    const promote=add(tier2,895,710)
    promote.build=.9
    assert.equal(w.heroes.canTrain(0,two),false)
    promote.build=1
    assert.equal(w.heroes.canTrain(0,two),true)
    w.money[0]=800
    w.gas[0]=99
    recruit(two)
    assert.equal(site.factory.jobs.length,0)
    assert.deepEqual([w.money[0],w.gas[0]],[800,99])
    w.gas[0]=200
    recruit(two)
    assert.deepEqual(site.factory.jobs,[two])
    assert.deepEqual([w.money[0],w.gas[0]],[400,100])
    assert.equal(w.heroes.canTrain(0,three),false)
    add(tier3,1170,710)
    assert.equal(w.heroes.canTrain(0,three),true)
    recruit(three)
    assert.deepEqual(site.factory.jobs,[two,three])
    assert.deepEqual([w.money[0],w.gas[0]],[0,0])
    assert.equal(w.heroes.canTrain(0,four),false)
    die(first)
    assert.equal(w.heroes.canTrain(0,four),false,'fallen hero still occupies a slot')
    cmd(site,'cancel')
    assert.deepEqual([w.money[0],w.gas[0]],[400,100])
    assert.deepEqual(site.factory.jobs,[two])
    assert.equal(w.heroes.canTrain(0,three),true)
    assert.equal(w.heroes.canTrain(0,one),false)
  })
}

test('mixed hero groups retain order fractions, including across a death, cancellation and altar revival',()=>{
  const {w,add,kill,die,view,ability,cmd,step}=setup()
  const site=add('scx_officer_corps',355,425)
  add('sc2_command_center',560,595)
  const first=add('scx_hero_marshal',480)
  const second=add('wc3_Hpal',510)
  const far=add('wc3_Oshd',1540)
  w.money[0]=1000
  w.refresh()
  kill(first,'sc2_marine')
  assert.deepEqual([view(first).xp,view(second).xp,view(far).xp],[9,9,0])
  die(first)
  const key='revive:'+first.kind
  ability(site,key)
  assert.equal(site.revival.cost,160)
  assert.equal(site.revival.end-site.revival.start,33*HZ)
  cmd(site,'cancel')
  assert.equal(w.money[0],1000)
  ability(site,key)
  step(33*HZ)
  const back=w.actors.find(a=>a.kind===first.kind && a.hp>0)
  assert.ok(back)
  assert.equal(w.money[0],840)
  kill(back,'sc2_zergling')
  assert.deepEqual([view(back).xp,view(second).xp],[14,14])
  kill(back,'sc2_zergling')
  assert.deepEqual([view(back).xp,view(second).xp,view(far).xp],[19,19,0])
})

test('three nearby heroes eventually receive one complete share each after three pairs of Zerglings',()=>{
  const {add,kill,view}=setup()
  const party=[add('scx_hero_marshal'),add('scx_hero_bastion',490),add('wc3_Hpal',615)]
  for(let i=0;i<6;i++)kill(party[0],'sc2_zergling')
  assert.deepEqual(party.map(a=>view(a).xp),[19,19,19])
  for(let i=0;i<3;i++)kill(party[0],'sc2_marine')
  assert.deepEqual(party.map(a=>view(a).xp),[38,38,38])
})

test('a Memory Spire needs power to start and advance a paid revival, keeping level, mana cap and learned abilities',()=>{
  const {w,add,kill,die,ability,view,step}=setup('protoss')
  const altar=add('scx_memory_spire')
  add('sc2_nexus',780)
  const hero=add('scx_hero_oracle',535)
  ability(hero,'learn:scx_oracle_q')
  assert.equal(view(hero).points,0)
  for(let i=0;i<11;i++)kill(hero,'sc2_marine')
  const before=view(hero)
  assert.equal(before.level,2)
  assert.ok(hero.maxEnergy>SC_HERO_SPECS[hero.kind].energyMax)
  die(hero)
  w.money[0]=500
  const key='revive:'+hero.kind
  assert.ok(view(altar).actions.find(c=>c.id==='hero:'+key).disabled)
  ability(altar,key)
  assert.equal(w.money[0],500)
  assert.equal(altar.revival,undefined)
  const pylon=add('sc2_pylon',530)
  w.refresh()
  ability(altar,key)
  assert.equal(altar.revival.cost,200)
  assert.equal(altar.revival.end-w.tick,66*HZ)
  step(3*HZ)
  die(pylon)
  step(10*HZ)
  assert.equal(altar.revival.end-w.tick,63*HZ)
  assert.equal(w.tick-altar.revival.start,3*HZ)
  add('sc2_pylon',530)
  step(63*HZ)
  const back=w.actors.find(a=>a.kind===hero.kind && a.hp>0)
  assert.ok(back)
  assert.equal(back.energy,100)
  assert.equal(back.maxEnergy,hero.maxEnergy)
  assert.equal(view(back).xp,before.xp)
  assert.equal(view(back).points,before.points)
  assert.ok(view(back).actions.some(action=>action.id==='hero:cast:scx_oracle_q'&&action.level===1))
  assert.equal(w.money[0],300)
})

test('an immediate tavern awakening charges the same level-one budget to Warcraft and StarCraft racial heroes',()=>{
  for(const kind of ['wc3_Hpal','scx_hero_marshal']){
    const {w,add,die,ability}=setup()
    add('sc2_command_center',880)
    add('wc3_ntav',510,400,NEUTRAL_TEAM)
    const buyer=add('sc2_marine',426,442)
    const a=add(kind,700)
    die(a)
    w.refresh()
    w.money[0]=320
    w.gas[0]=80
    ability(buyer,'awaken:'+kind)
    assert.deepEqual([w.money[0],w.gas[0]],[0,0])
    const back=w.actors.find(other=>other.kind===kind && other.hp>0)
    assert.equal(back.hp,Math.floor(back.maxHp*.5))
    assert.equal(back.energy,0)
  }
})

test('all twelve campaign heroes release on the approved per-hero tick with their own model pose',()=>{
  const firstWindups={marshal:11,bastion:7,shade:16,cinder:10,thorn:5,matron:8,mind:7,ram:9,vow:6,flicker:3,oracle:10,weaver:6}
  for(const kind of SC_HERO_UNIT_KINDS){
    const spec=SC_HERO_SPECS[kind]
    const {w,add,view,ability}=setup(spec.race)
    const a=add(kind)
    const id=spec.abilities[0]
    const t=talent(id)
    const b=add('wc3_ogru',kind==='scx_hero_cinder'?468:536,350,t.aim==='ally'?0:1)
    b.hp-=160
    w.refresh()
    assert.equal(a.energy,100)
    ability(a,'learn:'+id)
    ability(a,'cast:'+id,b)
    const ticks=firstWindups[kind.slice('scx_hero_'.length)]
    assert.equal(view(a).castWindup,ticks/HZ,kind)
    assert.equal(a.spellAnim,'Spell:'+id)
    assert.equal(w.heroes.disarmed(a),true)
    advanceRelease(w,a,id)
    assert.equal(w.tick,ticks,kind)
    assert.equal(a.energy,100-t.mana,kind)
    assert.ok(a.abilityCds.has('hero:cast:'+id))
    assert.equal(w.heroes.preparing(a),false)
  }
})

test('StarCraft manual cast can be stopped then repeated without starving release, Shift move waits and energy regenerates once',()=>{
  const sim=new Sim('sc2','training','sc2','terran','wc_orc','none',undefined,seats('terran'),'legacy',8)
  const w=sim.world
  const a=w.add('scx_hero_marshal',0,{x:400,y:610})
  const enemy=w.add('wc3_ogru',1,{x:530,y:610})
  w.refresh()
  sim.command({action:'hold',ids:[enemy.id]},1)
  const key='hero:cast:scx_marshal_q'
  const order=()=>sim.command({action:'ability',ability:key,ids:[a.id],x:530,y:610})
  sim.command({action:'ability',ability:'hero:learn:scx_marshal_q',ids:[a.id]})
  order()
  for(let i=0;i<4;i++)sim.step()
  sim.command({action:'stop',ids:[a.id]})
  assert.equal(a.energy,100)
  assert.equal(a.abilityCds.has(key),false)
  order()
  sim.command({action:'move',ids:[a.id],x:290,y:730,append:true})
  for(let i=0;i<10;i++){order();sim.step()}
  const waiting=sim.frame(0,{preserveEvents:true}).entities.find(u=>u.id===a.id)
  assert.equal(waiting.spell,'Spell:scx_marshal_q')
  assert.equal(waiting.castWindup,1/HZ)
  assert.equal(waiting.heroView.castWindup,1/HZ)
  assert.equal(a.energy,100)
  sim.step()
  assert.equal(a.energy,25)
  assert.equal(a.order.action,'move')
  assert.equal(w.events.filter(e=>e.spellId==='scx_marshal_q' && e.phase==='cast').length,1)
  for(let i=0;i<5;i++)sim.step()
  assert.equal(w.tick,HZ)
  assert.ok(Math.abs(a.energy-25.81)<1e-6)
})
