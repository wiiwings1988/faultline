import test from 'node:test'
import assert from 'node:assert/strict'
import {scHeroBuildingsFor} from '../src/units/sc-hero-catalog.ts'
import {World} from '../src/domain/world.ts'
import {Sim} from '../src/domain/sim.ts'
import {D,HZ,NEUTRAL_TEAM} from '../src/domain/shared.ts'
import {Sc2Combat} from '../src/domain/sc2-combat.ts'
import {Sc2Engine} from '../src/domain/sc2-economy.ts'
import {Movement} from '../src/domain/movement.ts'
import {controls} from '../src/application/actions.ts'
import {build} from 'esbuild'
const {outputFiles}=await build({
  entryPoints:['src/presentation/hud/controls.ts'],platform:'node',format:'esm',bundle:true,write:false,
  loader:{'.png':'empty','.webp':'empty','.svg':'empty'}
})
const {reason}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'))
import {sc2TrainList} from '../src/units/sc2-terran.ts'
import {WC3_UNIT_SPECS as spec} from '../src/units/wc3-catalog.ts'

function seats(race,rules='warcraft'){
  return [race,'zerg'].map((race,team)=>({team,side:team,race,rules,kind:'human',name:race,aiProfile:'none',slotIndex:1}))
}
function arena(race) {
  const w = new World('training','sc2','sc2',race,'zerg','04A',seats(race))
  const engine = new Sc2Engine(w,new Movement(w))
  w.money[0] = 3000
  w.gas[0] = 2000
  const add = (k,x,y)=>w.add('wc3_'+k,0,{x,y})
  const order = (a,action,opts={})=>engine.issue({ids:[a.id],action,...opts},0)
  const cast = (a,ability,target)=>order(a,'ability',{ability,target:target?.id})
  function run(ticks,...actors) {
    for(let i=0;i<ticks;i++){
      w.tick++
      w.heroes.step()
      for(const a of actors) if(a.hp>0 && a.garrisonId===undefined) engine.stepActor(a,()=>{},()=>{})
    }
  }
  return {w,engine,run,add,order,cast}
}

test('all seven altars give exactly one free hero, no cancel payout, reserve food and show the correct price',()=>{
  for(const [race,kind] of Object.entries({wc_human:'wc3_halt',wc_orc:'wc3_oalt',wc_undead:'wc3_uaod',wc_nightelf:'wc3_eate',
    terran:'terran',zerg:'zerg',protoss:'protoss'})){
    const sim = new Sim('sc2','ashes','sc2',race,'zerg','none',undefined,seats(race),'legacy',22)
    const w = sim.world
    const base = w.openingSites.get(0)
    const at = {x:base.x+180,y:base.y}
    const site = w.add(kind.startsWith('wc3_') ? kind : scHeroBuildingsFor(race)[0],0,at)
    w.add('sc2_pylon',0,{x:at.x+94,y:at.y})
    w.refresh()
    w.money[0]=w.gas[0]=0
    const frame=sim.frame()
    const ally=frame.entities.find(a=>a.id===site.id)
    const [hero] = sc2TrainList(site.kind)
    const button=controls([ally],'sc2','sc2','',frame.entities,frame.upgrades,'grid').find(c=>c.kind===hero.kind)
    assert.equal(button.badge,0,race)
    assert.equal(reason(button,frame,[ally]),'',race)
    const pop=w.population(0).pop
    const recruit=()=>sim.command({action:'train',kind:hero.kind,ids:[site.id]})
    recruit()
    assert.equal(site.factory.jobs[0],hero.kind,race)
    assert.equal(w.population(0).pop,pop+D[hero.kind].pop)
    assert.ok(w.heroes.hasHero(0))
    sim.command({action:'cancel',ids:[site.id]})
    assert.equal(w.population(0).pop,pop)
    assert.equal(w.money[0]+w.gas[0],0)
    assert.ok(!w.heroes.hasHero(0))
    recruit()
    assert.equal(site.factory.jobs[0],hero.kind)
  }
})

test('human peasants walk to the original bell, return to their assignment and revert after 42.5 seconds',()=>{
  const {w,add,cast,run} = arena('wc_human')
  const hall=add('htow',400,300)
  hall.startingHall=true
  const other=add('htow',950,310)
  const peasant=add('hpea',645,310)
  const busy=add('hpea',500,250)
  busy.enqueue({action:'build',target:other.id})
  const mine=w.add('sc2_geyser',NEUTRAL_TEAM,{x:740,y:310})
  mine.geyserReserve=500
  peasant.harvester.mine=mine.id
  peasant.enqueue({action:'harvest',target:mine.id})
  w.refresh()
  assert.ok(!w.heroes.snapshot(other,0)?.actions.some(a=>a.id==='hero:cast:Amic'))
  cast(hall,'hero:cast:Amic')
  assert.equal(peasant.kind,'wc3_hpea')
  assert.equal(peasant.order.target,hall.id)
  assert.equal(busy.order.action,'build')
  run(5*HZ,peasant,hall)
  assert.equal(peasant.kind,'wc3_hmil')
  cast(hall,'back_to_work')
  run(2,peasant)
  assert.equal(peasant.kind,'wc3_hpea')
  assert.equal(peasant.order.target,mine.id)
  cast(peasant,'hero:cast:Amil')
  assert.equal(peasant.order.ability,'take_arms')
  for(let i=0;i<HZ && !peasant.militiaTicks;i++) run(1,peasant)
  assert.equal(peasant.militiaTicks,42.5*HZ)
  run(42.5*HZ,peasant)
  assert.equal(peasant.kind,'wc3_hpea')
})

test('human assistance has a real gold and lumber cost and higher build speed, repair uses the repair columns',()=>{
  const {w,add,order,run} = arena('wc_human')
  const site=add('hbla',400,310)
  const lead=add('hpea',459,330)
  const extra=add('hpea',340,300)
  site.build=.1
  site.hp=120
  lead.enqueue({action:'build',target:site.id})
  site.builderId=lead.id
  w.refresh()
  order(extra,'harvest',{target:site.id})
  run(HZ,lead,extra)
  assert.ok(Math.abs(site.build-(.1+1.6/D[site.kind].time))<1e-6)
  assert.ok(w.money[0]<3000 && w.gas[0]<2000)
  site.build=1
  site.hp=site.maxHp*.5
  const m=w.money[0],g=w.gas[0]
  order(lead,'repair',{target:site.id})
  run(HZ,lead)
  const data=spec.wc3_hbla
  assert.ok(Math.abs(m-w.money[0]-.35*data.repairCost/(1.5*data.repairTime))<1e-6)
  assert.ok(Math.abs(g-w.gas[0]-.35*data.repairLumber/(1.5*data.repairTime))<1e-6)
})

test('battle stations takes four nearby peons then restores their previous harvesting orders',()=>{
  const {w,add,cast,run}=arena('wc_orc')
  const host=add('otrb',400,300)
  const mine=w.add('sc2_geyser',NEUTRAL_TEAM,{x:690,y:300})
  mine.geyserReserve=500
  const peons=Array.from({length:5},(_,i)=>add('opeo',498+i*22,300))
  for(const p of peons) {
    p.harvester.mine=mine.id
    p.enqueue({action:'harvest',target:mine.id})
  }
  w.refresh()
  cast(host,'battle_stations')
  run(HZ*4,...peons)
  assert.equal(host.cargoIds.length,4)
  assert.equal(peons.filter(p=>p.garrisonId===host.id).length,4)
  cast(host,'burrow_exit')
  assert.equal(host.cargoIds.length,0)
  assert.ok(peons.every(p=>p.garrisonId===undefined && p.order.target===mine.id))
})

test('lumber capacity, extraction rate and nearest drop-off follow the worker and research',()=>{
  for(const [race,worker,drop,level,amount,ticks] of [
    ['wc_human','hpea','hlum',0,10,220],['wc_human','hpea','hlum',2,30,660],
    ['wc_orc','opeo','ofor',0,10,220],['wc_undead','ugho','ugrv',0,20,270]]){
    const {w,add,run,engine}=arena(race)
    const depot=add(drop,420,330)
    const unit=add(worker,486,320)
    const tree=w.add('sc2_mineral',NEUTRAL_TEAM,{x:516,y:320})
    tree.resource={id:tree.id,x:tree.x,y:tree.y,radius:12,capacity:100,appearance:'tree',shape:'scatter',role:'secondary'}
    tree.hp=tree.maxHp=100
    if(level) w.upgrades[0].add('Rhlh_2')
    w.refresh()
    engine.assignHarvest(unit,tree)
    run(ticks-1,unit)
    assert.ok(unit.harvester.gasCargo<amount)
    run(1,unit)
    assert.equal(unit.harvester.gasCargo,amount,race)
    assert.equal(tree.hp,100-amount)
    run(HZ,unit)
    assert.equal(w.gas[0],2000+amount,depot.kind)
  }
})

test('sacrifice reserves a single worker, can be cancelled and cannot scout before completion',()=>{
  const {w,add,cast,order,run}=arena('wc_undead')
  const pit=add('usap',410,330)
  const a=add('uaco',470,330)
  const b=add('uaco',460,370)
  w.refresh()
  cast(pit,'hero:cast:Asac',a)
  assert.equal(a.garrisonId,pit.id)
  assert.equal(w.find(a.id),undefined)
  cast(b,'hero:cast:Alam',pit)
  assert.equal(b.garrisonId,undefined)
  order(pit,'cancel')
  assert.equal(a.kind,'wc3_uaco')
  assert.equal(a.garrisonId,undefined)
  cast(b,'hero:cast:Alam',pit)
  run(15*HZ-1,pit)
  assert.equal(w.find(b.id),undefined)
  run(1,pit)
  assert.equal(w.find(b.id).kind,'wc3_ushd')
  assert.ok(b.cloaked)
})

test('unsummon loses life over time and pays half exactly once at completion',()=>{
  const {w,add,cast,run}=arena('wc_undead')
  const z=add('uzig',410,330)
  const a=add('uaco',470,330)
  const hp=z.hp
  w.refresh()
  cast(a,'hero:cast:Auns',z)
  run(HZ,z)
  assert.equal(z.hp,hp-50)
  assert.equal(w.money[0],3000)
  run(Math.ceil((hp-50)*HZ/50),z)
  assert.ok(z.damage>=z.hp)
  assert.equal(w.money[0],3075)
  assert.equal(w.gas[0],2025)
})

test('mana regeneration respects night, caster data, well spring and destroyer drain',()=>{
  const {w,add,run}=arena('wc_nightelf')
  const well=add('emow',340,400)
  const mage=add('hmpr',700,300)
  const destroyer=add('ubsp',760,300)
  destroyer.energy=50
  const [water,mana]=[well.energy,mage.energy]
  run(HZ,well,mage,destroyer)
  assert.equal(well.energy,water)
  assert.ok(Math.abs(mage.energy-mana-spec.wc3_hmpr.manaRegen)<1e-5)
  assert.ok(Math.abs(destroyer.energy-47)<1e-5)
  w.moonUntil=5000
  run(HZ,well)
  assert.ok(Math.abs(well.energy-water-1.35)<1e-5)
  w.upgrades[0].add('Rews')
  run(HZ,well)
  assert.equal(well.maxEnergy,425)
  const before=well.energy
  run(HZ,well)
  assert.ok(Math.abs(well.energy-before-1.87)<1e-5)
})

test('an occupied altar reserves supply until cancellation, tavern revival costs extra and returns half life',()=>{
  const {w,add,cast,order}=arena('wc_human')
  add('htow',300,310)
  const altar=add('halt',440,320)
  const knight=add('Hpal',480,290)
  const scout=add('hfoo',660,380)
  w.add('wc3_ntav',NEUTRAL_TEAM,{x:750,y:420})
  w.refresh()
  knight.hp=0
  w.heroes.onDeath(knight)
  const pop=w.population(0).pop
  cast(altar,'hero:revive:wc3_Hpal')
  assert.equal(w.money[0],3000-D.wc3_Hpal.cost*.4)
  assert.equal(w.population(0).pop,pop+5)
  cast(scout,'hero:awaken:wc3_Hpal')
  assert.ok(!w.actors.some(a=>a.hero && a.hp>0))
  order(altar,'cancel')
  assert.equal(w.money[0],3000)
  assert.equal(w.population(0).pop,pop)
  cast(scout,'hero:awaken:wc3_Hpal')
  const returned=w.actors.find(a=>a.hero && a.hp>0)
  assert.equal(returned.hp,Math.floor(returned.maxHp/2))
  assert.equal(returned.energy,0)
  assert.equal(w.money[0],3000-D.wc3_Hpal.cost*.8)
  assert.equal(w.gas[0],2000-D.wc3_Hpal.gas*.8)
})

test('acolytes stay exposed on five distinct slots and keep the original mine reserve in sync',()=>{
  const {w,engine,run,add}=arena('wc_undead')
  const mine=add('ugol',385,300)
  const source=w.add('sc2_geyser',NEUTRAL_TEAM,mine)
  source.geyserReserve=mine.geyserReserve=1000
  mine.hostGeyserId=source.id
  const units=Array.from({length:6},(_,i)=>add('uaco',440,300+i*4))
  w.refresh()
  for(const a of units) engine.assignHarvest(a,mine)
  run(5*HZ,...units)
  const bound=units.filter(a=>a.harvester.boundSource==='haunted')
  assert.equal(bound.length,5)
  assert.equal(new Set(bound.map(a=>a.harvester.boundSlot)).size,5)
  assert.ok(bound.every(a=>!a.invulnerable && !a.harvester.cargo && !a.harvester.gasCargo))
  assert.equal(w.money[0],3050)
  assert.equal(source.geyserReserve,950)
  assert.equal(mine.geyserReserve,950)
})

test('magic sentry needs its upgrade and only detects up to the original radius',()=>{
  const {w,add}=arena('wc_human')
  const tower=add('hgtw',450,360)
  const shade=w.add('wc3_ushd',1,{x:535,y:360})
  w.refresh()
  assert.equal(w.canTarget(0,shade),false)
  w.upgrades[0].add('Rhse')
  assert.equal(w.canTarget(0,shade),true)
  shade.x=tower.x+338
  assert.equal(w.canTarget(0,shade),false)
})

test('night concealment, ultravision and troll regeneration follow the unit membership list',()=>{
  const {w,add,run,order}=arena('wc_nightelf')
  const bow=add('earc',400,310)
  const troll=add('odoc',600,310)
  const orc=add('ogru',750,310)
  w.moonUntil=5000
  w.upgrades[0].add('Reuv')
  w.upgrades[0].add('Rotr')
  w.updateSight(bow)
  w.updateSight(orc)
  assert.equal(bow.sight,spec.wc3_earc.sight)
  assert.equal(orc.sight,spec.wc3_ogru.sightNight)
  orc.hp=troll.hp=100
  run(2*HZ,bow,troll,orc)
  assert.ok(bow.concealed)
  assert.ok(Math.abs(troll.hp-100-2*(1+spec.wc3_odoc.regen))<1e-6)
  assert.ok(Math.abs(orc.hp-100-2*spec.wc3_ogru.regen)<1e-6)
  order(bow,'move',{x:700,y:310})
  run(3,bow)
  assert.equal(bow.concealed,false)
})

test('automatic repair is opt-in and consumes real resources only on a valid friendly target',()=>{
  const {w,add,cast,run}=arena('wc_orc')
  const workshop=add('obea',420,310)
  workshop.hp-=100
  const peon=add('opeo',480,310)
  w.refresh()
  const hp=workshop.hp
  run(10,peon)
  assert.equal(workshop.hp,hp)
  cast(peon,'auto_repair')
  run(2*HZ,peon)
  assert.ok(workshop.hp>hp && w.money[0]<3000 && w.gas[0]<2000)
})

test('pack beast research allows the kodo four items but no active item commands',()=>{
  const {w,add,cast}=arena('wc_orc')
  const beast=add('okod',400,320)
  add('ofrt',260,310)
  const shop=add('ovln',510,310)
  w.tick=1200*HZ
  w.refresh()
  const buy=id=>cast(beast,'hero:buy:'+shop.id+':'+id)
  buy('shas')
  assert.equal(w.heroes.snapshot(beast,0)?.inventory,undefined)
  w.upgrades[0].add('Ropm')
  for(const item of ['shas','hslv','plcl','phea','pman']) buy(item)
  const card=w.heroes.snapshot(beast,0)
  assert.equal(card.inventory.length,4)
  assert.ok(!card.actions.some(a=>a.id.startsWith('hero:use:')))
  assert.ok(card.actions.some(a=>a.id.endsWith(':pman') && a.disabled==='背包已满'))
})

test('gargoyle prioritizes air on request while respecting an explicit ground order',()=>{
  const {w,add,cast}=arena('wc_undead')
  const combat=new Sc2Combat(w,new Movement(w))
  const g=add('ugar',420,280)
  const low=w.add('wc3_hfoo',1,{x:463,y:280})
  const high=w.add('wc3_hgry',1,{x:586,y:280})
  w.refresh()
  g.cooldown=HZ
  combat.engage(g)
  assert.equal(g.focus,low.id)
  cast(g,'prefer_air')
  combat.engage(g)
  assert.equal(g.focus,high.id)
  g.enqueue({action:'attack',target:low.id})
  combat.engage(g)
  assert.equal(g.focus,low.id)
})
