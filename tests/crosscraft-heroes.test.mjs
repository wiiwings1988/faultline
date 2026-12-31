import assert from 'node:assert/strict'
import {advanceRelease} from '../scripts/wc3-release.mjs'
import test from 'node:test'
import {World} from '../src/domain/world.ts'
import {Sc2Engine} from '../src/domain/sc2-economy.ts'
import {Sc2Combat} from '../src/domain/sc2-combat.ts'
import {Movement} from '../src/domain/movement.ts'
import {D, HZ, CAMP_TEAM, NEUTRAL_TEAM} from '../src/domain/shared.ts'
import {sc2BuildList, sc2TrainList} from '../src/units/sc2-terran.ts'
import {WC3_ROSTERS, WC3_DEPENDENCIES} from '../src/units/wc3-catalog.ts'
import {scHeroBuildingsFor, SC_HERO_ALL_SPECS, SC_HERO_UNIT_KINDS} from '../src/units/sc-hero-catalog.ts'
import {talent, heroAbilities, unitAbilities} from '../src/domain/crosscraft/abilities.ts'

function arena(race = 'terran', rules = 'warcraft') {
  const seats = [
    {team:0,side:0,slotIndex:1,name:'A',race,kind:'human',rules,aiProfile:'none'},
    {team:1,side:1,slotIndex:1,name:'B',race:'wc_undead',kind:'human',rules,aiProfile:'none'},
  ]
  const world = new World('training','sc2','sc2',race,'wc_undead','04A',seats)
  world.money[0] = world.gas[0] = 4000
  const engine = new Sc2Engine(world,new Movement(world))
  const cast = (a,ability,extra = {}) => {
    engine.issue({action:'ability',ids:[a.id],ability,...extra},a.team)
    // The contested corpse test submits both orders on the very same tick.
    if (ability.startsWith('hero:cast:') && ability!=='hero:cast:Arai') advanceRelease(world,a,ability.slice(10))
  }
  const view = actor => world.heroes.snapshot(actor,0)
  return {world,engine,cast,view}
}

test('SC heroes are recruited from their own facilities, never produced by larvae, and have distinct campaign rigs',() => {
  assert.equal(new Set(SC_HERO_UNIT_KINDS.map(k => SC_HERO_ALL_SPECS[k].modelKey)).size,12)
  for (const race of ['terran','zerg','protoss']) {
    const {world,engine,view} = arena(race)
    const [altar,shop] = scHeroBuildingsFor(race)
    const list = sc2BuildList('advanced',race,'warcraft').map(a=>a.kind)
    assert.ok(list.includes(altar) && list.includes(shop))
    assert.ok(sc2BuildList('basic',race,'warcraft').some(item=>item.kind===altar))
    assert.ok(!sc2BuildList('basic',race,'starcraft').some(item=>item.kind===altar))
    assert.ok(D[altar].name.includes('祭坛'))
    assert.equal(SC_HERO_ALL_SPECS[altar].modelKey,altar)
    assert.ok(!sc2BuildList('advanced',race,'starcraft').some(a=>a.kind===altar || a.kind===shop))
    const train = sc2TrainList(altar)
    assert.equal(train.length,4)
    assert.equal(sc2TrainList(shop).length,0)
    const facility = world.add(altar,0,{x:370,y:300})
    world.add('sc2_pylon',0,{x:250,y:300})
    world.refresh()
    assert.ok(engine.enqueueTrain([facility],train[0].kind,0))
    assert.equal(world.heroes.canTrain(0,train[1].kind),false)
    for (let i=0;i < HZ * D[train[0].kind].time;i++) engine.stepActor(facility,()=>{},()=>{})
    const hero = world.actors.find(a => a.hero)
    assert.equal(hero?.kind,train[0].kind)
    assert.equal(view(hero).points,1)
    assert.equal(world.heroes.canTrain(0,hero.kind),false)
    const other = arena(race,'starcraft')
    assert.equal(other.world.heroes.canTrain(0,hero.kind),false)
  }
})

test('all 36 heroes have four complete learnable skill definitions and enforce spell ownership and cooldown',() => {
  const {world,cast,view} = arena()
  const roster = [...SC_HERO_UNIT_KINDS,...Object.values(WC3_ROSTERS).flatMap(r=>r.heroes),
    ...WC3_DEPENDENCIES.wc3_ntav.sellUnits]
  assert.equal(roster.length,36)
  for (const kind of roster) {
    assert.equal(heroAbilities(kind).length,4)
    for (const id of heroAbilities(kind)) assert.ok(talent(id),id)
  }
  const hero = world.add('scx_hero_marshal',0,{x:420,y:280})
  const enemy = world.add('wc3_ugho',1,{x:535,y:280})
  cast(hero,'hero:learn:scx_marshal_r')
  assert.equal(view(hero).points,1)
  cast(hero,'hero:learn:scx_marshal_q')
  assert.equal(view(hero).points,0)
  const mana = hero.energy
  cast(hero,'hero:cast:scx_marshal_q',{x:hero.x,y:hero.y})
  cast(hero,'hero:cast:scx_bastion_q',{x:enemy.x,y:enemy.y})
  assert.equal(hero.energy,mana)
  const back=world.add('wc3_ugho',1,{x:630,y:280})
  const fire=()=>cast(hero,'hero:cast:scx_marshal_q',{x:enemy.x,y:enemy.y})
  fire()
  assert.equal(enemy.damage,100)
  assert.equal(back.damage,78)
  assert.equal(hero.energy,mana-75)
  fire()
  assert.equal(hero.energy,mana-75)
  assert.equal(enemy.damage,100)
  assert.deepEqual(world.heroes.snapshot(hero,1),{level:1,actions:[]})
})

test('a corpse can feed exactly one ritual even when two casters issue orders during one tick',() => {
  const {world,cast} = arena('wc_undead')
  const body = world.add('sc2_hydralisk',1,{x:535,y:280})
  body.hp=0
  world.heroes.onDeath(body)
  const casters=[0,1].map(i=>world.add('wc3_unec',0,{x:430,y:275+35*i}))
  for (const a of casters) {
    a.energy = 200
    cast(a,'hero:cast:Arai',{x:body.x,y:body.y})
  }
  assert.ok(casters.every(a=>world.heroes.preparing(a)))
  advanceRelease(world,casters[0],'Arai')
  const skeletons=world.actors.filter(a=>a.kind==='wc3_uske')
  assert.equal(skeletons.length,2)
  assert.ok(skeletons.every(a=>a.timedLifeTicks>0))
  assert.equal(casters[1].energy,200)
})

test('camp credit, inventory transactions, revival and retained level are deterministic',() => {
  const {world,cast,view} = arena()
  world.add('sc2_command_center',0,{x:255,y:250})
  const altar=world.add('scx_officer_corps',0,{x:400,y:240})
  const shop=world.add('scx_supply_post',0,{x:650,y:250})
  const hero=world.add('scx_hero_bastion',0,{x:530,y:280})
  world.setDiplomacy(0,CAMP_TEAM,'enemy')
  for(let i=0;i<2;i++){
    const enemy=world.add('sc2_ultralisk',CAMP_TEAM,{x:500,y:395})
    enemy.camp={campId:i,tier:3,alertUntil:0,returning:false,home:{x:500,y:395},drops:[{itemId:i===0?'rde1':'pman',chance:100}]}
    world.heroes.onHit(hero,enemy,1000)
    enemy.hp=0
    world.heroes.onDeath(enemy)
  }
  assert.equal(view(hero).level,2)
  assert.equal(view(hero).inventory.length,3)
  cast(hero,'hero:learn:scx_bastion_e')
  assert.equal(world.heroes.heroSplash(hero).fraction,.18)
  assert.ok(world.heroes.armorBonus(hero)>=2)
  const hp=hero.maxHp
  cast(hero,'hero:buy:'+shop.id+':prvt')
  assert.equal(hero.maxHp,hp+150)
  const inventory=view(hero).inventory
  hero.hp=0
  world.heroes.onDeath(hero)
  const key='hero:revive:'+hero.kind
  const gold=world.money[0]
  assert.equal(view(altar).actions.find(a=>a.id===key)?.disabled,undefined)
  cast(altar,key)
  assert.equal(world.money[0],gold-Math.floor(D[hero.kind].cost*.5))
  assert.ok(view(altar).actions.find(a=>a.id===key)?.disabled)
  assert.equal(altar.revival.end,Math.round(1.2*D[hero.kind].time*HZ))
  world.tick=altar.revival.end-1
  world.heroes.step()
  assert.ok(!world.actors.some(a=>a.kind===hero.kind && a.hp>0))
  world.tick++
  world.heroes.step()
  assert.equal(altar.revival,undefined)
  const revived=world.actors.find(a=>a.kind===hero.kind && a.hp>0)
  assert.equal(view(revived).level,2)
  assert.equal(revived.maxHp,hp+150)
  assert.deepEqual(view(revived).inventory,inventory)
  assert.ok(world.heroes.armorBonus(revived)>=2)
  assert.equal(world.heroes.heroSplash(revived).fraction,.18)
})

test('neutral recruitment checks proximity and a completed altar',() => {
  const {world,cast,view} = arena()
  world.add('sc2_command_center',0,{x:255,y:250})
  const tavern=world.add('wc3_ntav',NEUTRAL_TEAM,{x:720,y:230})
  const user=world.add('sc2_marine',0,{x:580,y:230})
  const key='hero:buy:'+tavern.id+':wc3_Nalc'
  assert.ok(view(user).actions.find(a=>a.id===key)?.disabled)
  world.add('scx_officer_corps',0,{x:400,y:230})
  assert.equal(view(user).actions.find(a=>a.id===key).cd,135)
  assert.ok(view(user).actions.find(a=>a.id===key).disabled)
  cast(user,key)
  assert.equal(world.actors.some(a=>a.kind==='wc3_Nalc'),false)
  world.tick = 135*HZ
  world.heroes.step()
  assert.equal(view(user).actions.find(a=>a.id===key).disabled,undefined)
  const money = world.money[0]
  const gas = world.gas[0]
  cast(user,key)
  assert.equal(world.money[0],money)
  assert.equal(world.gas[0],gas)
  assert.equal(world.actors.filter(a=>a.kind==='wc3_Nalc' && a.hero).length,1)
  user.x=95
  assert.equal(view(user),undefined)
})

test('night elf deposits reject a second binding, mounted forms split, acolytes are consumed once', () => {
  const {world,cast} = arena('wc_nightelf')
  const tree = world.add('wc3_etol',0,{x:340,y:220})
  const mine = world.add('sc2_geyser',NEUTRAL_TEAM,{x:600,y:220})
  cast(tree,'hero:cast:Aent',{x:mine.x,y:mine.y})
  assert.equal(world.actors.find(u=>u.kind === 'wc3_egol')?.hostGeyserId,mine.id)
  const second = world.add('wc3_etol',0,{x:780,y:220})
  cast(second,'hero:cast:Aent',{x:mine.x,y:mine.y})
  assert.equal(world.actors.filter(a=>a.kind === 'wc3_egol').length,1)
  const rider = world.add('wc3_earc',0,{x:450,y:280})
  const mount = world.add('wc3_ehip',0,{x:470,y:300})
  cast(rider,'hero:cast:Aco2',{target:mount.id})
  assert.equal(rider.kind,'wc3_ehpr')
  assert.ok(mount.damage>=mount.hp)
  cast(rider,'hero:cast:Adec')
  assert.equal(rider.kind,'wc3_ehip')
  assert.ok(world.actors.some(a=>a.kind==='wc3_earc'))
  const pit = world.add('wc3_usap',0,{x:440,y:400})
  const worker = world.add('wc3_uaco',0,{x:500,y:400})
  cast(worker,'hero:cast:Alam',{target:pit.id})
  cast(pit,'hero:cast:Asac',{target:worker.id})
  assert.equal(world.actors.filter(a=>a.kind==='wc3_ushd' && a.cloaked).length,1)
})

test('researched and newly trained casters have the same stats and spells, including form-specific powers',() => {
  const {world,cast,view} = arena('wc_undead')
  world.add('wc3_unpl',0,{x:280,y:280})
  const statue = world.add('wc3_uobs',0,{x:380,y:280})
  const shaman = world.add('wc3_oshm',0,{x:460,y:280})
  const maxMana = shaman.maxEnergy
  cast(statue,'hero:cast:Aave')
  assert.equal(statue.kind,'wc3_uobs')
  world.upgrades[0].add('Rusp').add('Rost').add('Rost_2')
  world.tick = HZ
  world.heroes.step()
  const second = world.add('wc3_oshm',0,{x:520,y:220})
  assert.ok(shaman.maxEnergy>maxMana)
  assert.equal(shaman.maxEnergy,second.maxEnergy)
  assert.equal(shaman.maxHp,second.maxHp)
  cast(shaman,'hero:cast:Ablo',{target:second.id})
  assert.ok(second.stimTicks>0)
  cast(statue,'hero:cast:Aave')
  assert.equal(statue.kind,'wc3_ubsp')
  assert.ok(statue.flying)
  assert.ok(!view(statue).actions.some(i=>i.id==='hero:cast:Aave'))
  cast(statue,'hero:cast:Aabs',{target:second.id})
  assert.ok(statue.energy>0)
  assert.equal(second.energy,0)
  assert.ok(unitAbilities('wc3_ubsp').includes('Advm'))
  for (const [kind,dependency] of Object.entries(WC3_DEPENDENCIES)) {
    for (const id of unitAbilities(kind)) {
      assert.ok(dependency.abilities.includes(id))
      const spec = talent(id)
      assert.ok(spec?.name && spec?.effect && Number.isFinite(spec?.mana),kind + ' ' + id)
    }
  }
})

test('satchel research allows retrieval and transfer, ground loot obeys fog and expires',() => {
  const {world,cast,view} = arena('wc_human')
  const hero = world.add('wc3_Hpal',0,{x:400,y:300})
  const footman = world.add('wc3_hfoo',0,{x:450,y:300})
  world.add('wc3_ogru',1,{x:2200,y:1550})
  cast(hero,'hero:drop:0:stwp')
  const [drop] = world.heroes.lootFor(0)
  assert.equal(drop.item,'stwp')
  assert.equal(world.heroes.lootFor(1).length,0)
  drop.x = 999
  assert.equal(world.heroes.lootFor(0)[0].x,hero.x)
  cast(footman,'hero:loot:'+drop.id)
  assert.equal(world.heroes.lootFor(0).length,1)
  world.upgrades[0].add('Rhpm')
  cast(footman,'hero:loot:'+drop.id)
  assert.equal(world.heroes.lootFor(0).length,0)
  assert.equal(view(footman).inventory.length,1)
  assert.ok(!view(footman).actions.some(a=>a.id.startsWith('hero:use:')))
  cast(footman,'hero:give:0:stwp',{target:hero.id})
  assert.equal(view(hero).inventory.length,1)
  cast(hero,'hero:drop:0:stwp')
  world.tick = HZ * 121
  world.heroes.step()
  assert.equal(world.heroes.lootFor(0).length,0)
})

test('ordinary autocast can be paused and resumed without cancelling movement or bypassing research',() => {
  const {world,cast,view} = arena('wc_human')
  const priest = world.add('wc3_hmpr',0,{x:420,y:280})
  const ally = world.add('sc2_marine',0,{x:445,y:275})
  const enemy = world.add('sc2_hydralisk',1,{x:450,y:270})
  ally.hp -= 60
  enemy.hp -= 50
  const hurt = ally.hp
  const foeHp = enemy.hp
  const tick = () => { world.tick++; world.heroes.step() }
  const run = () => { for (let n=0;n<HZ;n++) tick() }
  assert.ok(view(priest).actions.find(x=>x.id==='hero:auto:Ahea'))
  cast(priest,'hero:auto:Ahea')
  run()
  assert.equal(ally.hp,hurt)
  cast(priest,'hero:auto:Ahea')
  priest.enqueue({action:'move',x:550,y:380})
  run()
  assert.equal(ally.hp,hurt)
  assert.equal(priest.order.action,'move')
  priest.finish(true)
  run()
  assert.equal(ally.hp,hurt+25)
  assert.equal(enemy.hp,foeHp)
  cast(priest,'hero:auto:Ainf')
  ally.focus = enemy.id
  run()
  assert.equal(world.heroes.armorBonus(ally),0)
  world.upgrades[0].add('Rhpt').add('Rhpt_2')
  run()
  assert.equal(world.heroes.armorBonus(ally),5)
})

test('Searing Arrows autocast spends mana at weapon release and follows the shot to impact',() => {
  const {world,engine,cast,view} = arena('wc_nightelf')
  const priestess = world.add('wc3_Emoo',0,{x:420,y:280})
  const target = world.add('wc3_ogru',1,{x:570,y:280})
  const combat = new Sc2Combat(world,new Movement(world))
  const auto = 'hero:auto:AHfa'
  const toggle = () => view(priestess).actions.find(action=>action.id===auto)
  const tick = () => { world.tick++; combat.stepWeapons() }
  const release = () => {
    priestess.cooldown = 0
    combat.engage(priestess)
    while (priestess.attackWindup) tick()
    const shot = world.events.findLast(event=>event.type==='shot' && event.shooterId===priestess.id)
    assert.ok(shot?.travelSeconds > 0)
    return shot
  }
  const land = shot => {
    const due = shot.tick + Math.round(shot.travelSeconds * HZ)
    while (world.tick < due) tick()
  }
  const arrowHits = () => world.events.filter(event=>event.wcContact?.spell==='AHfa').length

  cast(priestess,auto)
  assert.equal(toggle(),undefined)
  cast(priestess,'hero:learn:AHfa')
  assert.match(toggle().name,/^自动/)
  engine.issue({action:'attack',ids:[priestess.id],target:target.id},0)
  const attack = priestess.order
  const mana = priestess.energy
  land(release())
  assert.equal(priestess.energy,mana)
  assert.equal(arrowHits(),0)

  cast(priestess,auto)
  assert.match(toggle().name,/^关闭自动/)
  assert.equal(priestess.order,attack)
  const arrow = release()
  assert.equal(arrow.orb,'fire')
  assert.equal(priestess.energy,mana - talent('AHfa').mana)
  assert.equal(arrowHits(),0)
  cast(priestess,auto)
  land(arrow)
  assert.equal(arrowHits(),1)
  land(release())
  assert.equal(arrowHits(),1)

  priestess.energy = 0
  cast(priestess,auto)
  const normal = release()
  assert.equal(normal.orb,undefined)
  land(normal)
  assert.equal(arrowHits(),1)
  assert.equal(priestess.energy,0)
  assert.equal(priestess.order,attack)
})

function grove(w, x, y, appearance = 'tree') {
  const tree = w.add('sc2_mineral',NEUTRAL_TEAM,{x,y})
  tree.resource = {id:tree.id,x,y,shape:'scatter',role:'secondary',appearance,capacity:50,radius:10}
  tree.invulnerable = true
  tree.hp = tree.maxHp = tree.resource.capacity
  return tree
}

test('tree spells require living trees, remove collision, and lose a perched owl with its tree', () => {
  const {world,engine,cast} = arena('wc_nightelf')
  const keeper = world.add('wc3_Ekee',0,{x:300,y:300})
  const huntress = world.add('wc3_esen',0,{x:310,y:365})
  const giant = world.add('wc3_emtg',0,{x:490,y:330})
  const ancient = world.add('wc3_eaom',0,{x:490,y:530})
  const mineral = grove(world,400,345,'mineral')
  const trees = [grove(world,385,220),grove(world,422,214),grove(world,420,410),grove(world,410,490)]
  world.upgrades[0].add('Resc')
  world.refresh()
  cast(keeper,'hero:learn:AEfn')
  const mana = keeper.energy = keeper.maxEnergy
  const at = o => ({x:o.x,y:o.y})
  ancient.hp -= 400
  cast(keeper,'hero:cast:AEfn',at(mineral))
  cast(huntress,'hero:cast:Aesn',at(mineral))
  cast(giant,'hero:cast:Agra',at(mineral))
  assert.equal(keeper.energy,mana)
  assert.equal(mineral.hp,50)
  assert.ok(!huntress.abilityCds.size && !giant.abilityCds.size)
  assert.ok(!world.nav.clear(trees[0],trees[0]))
  cast(keeper,'hero:cast:AEfn',at(trees[0]))
  assert.equal(world.actors.filter(a=>a.kind==='wc3_efon').length,2)
  assert.equal(trees[0].hp + trees[1].hp,0)
  assert.ok(world.nav.clear(trees[0],trees[0]))
  cast(huntress,'hero:cast:Aesn',at(trees[2]))
  const owl = world.actors.find(a => a.kind==='wc3_nowl')
  assert.ok(owl?.hp && owl.uncommandable && owl.x === trees[2].x)
  cast(giant,'hero:cast:Agra',at(trees[2]))
  assert.ok(world.heroes.attackBonus(giant)>0)
  assert.equal(trees[2].hp,0)
  assert.equal(owl.hp,0)
  cast(ancient,'hero:cast:Aeat',at(trees[3]))
  assert.equal(trees[3].hp,50,'the ancient must uproot before eating')
  cast(ancient,'ancient_root')
  for(let i=0;i<2.5*HZ;i++) engine.stepActor(ancient,()=>{},()=>{})
  assert.ok(ancient.uprooted)
  cast(ancient,'hero:cast:Aeat',at(trees[3]))
  assert.equal(ancient.hp,ancient.maxHp-400)
  for(let i=0;i<30*HZ;i++) engine.stepActor(ancient,()=>{},()=>{})
  assert.equal(ancient.hp,ancient.maxHp)
  assert.equal(ancient.eatTreeTicks,0)
  assert.equal(trees[3].hp,0)
  assert.equal(mineral.hp,50)
})

test('all faction shops sell their real inventory, with timed night and blight and deployable kits',() => {
  const {world,cast,view} = arena('wc_undead')
  const hero = world.add('wc3_Udea',0,{x:445,y:300})
  const shopIds = ['wc3_eden','wc3_utom','wc3_hvlt','wc3_ovln']
  const shops = shopIds.map((kind,i)=>world.add(kind,0,{x:360+i*74,y:184}))
  world.refresh()
  const actions = view(hero).actions.map(x=>x.id)
  for (const shop of shops) {
    for (const id of WC3_DEPENDENCIES[shop.kind].makeItems) {
      assert.ok(actions.includes('hero:buy:'+shop.id+':'+id),id)
    }
  }
  for (const [index,id] of ['moon','skul','tsct','tgrh'].entries()) {
    cast(hero,'hero:buy:'+shops[index].id+':'+id)
    assert.equal(view(hero).inventory.length,2)
    if (index >= 2) {
      cast(hero,'hero:use:1:'+id,{x:shops[0].x,y:shops[0].y})
      assert.equal(view(hero).inventory.length,2)
    }
    cast(hero,'hero:use:1:'+id,{x:index===3?590:345,y:355})
    assert.equal(view(hero).inventory.length,1)
  }
  assert.ok(world.isNight())
  assert.equal(world.blightZones.length,1)
  world.tick = 31*HZ
  world.heroes.step()
  assert.ok(!world.isNight())
  assert.ok(world.actors.find(a=>a.kind==='wc3_hwtw')?.ready)
  assert.ok(world.actors.find(a=>a.kind==='wc3_ogre')?.ready)
  world.tick = 182*HZ
  world.heroes.step()
  assert.equal(world.blightZones.length,0)
})

test('group teleport moves a squad, dispel affects a point, and three ranks improve their actual effects', () => {
  const {world,cast} = arena('wc_human')
  const wizard = world.add('wc3_Hamg',0,{x:280,y:200})
  const ally = world.add('sc2_marine',0,{x:325,y:280})
  const base = world.add('sc2_command_center',0,{x:1200,y:850})
  const spirit = world.add('wc3_ospw',0,{x:600,y:240})
  const target = world.add('wc3_hwat',1,{x:740,y:180})
  target.timedLifeMax = target.timedLifeTicks = 60 * HZ
  world.upgrades[0].add('Rowt')
  spirit.energy=250
  cast(spirit,'hero:cast:Adcn',{x:target.x,y:target.y})
  assert.equal(target.damage,250)
  world.refresh()
  for (let i=0;i<30;i++) {
    const victim = world.add('sc2_ultralisk',1,{x:240,y:220})
    world.heroes.onHit(wizard,victim,victim.hp)
    victim.hp=0
    world.heroes.onDeath(victim)
  }
  cast(wizard,'hero:learn:AHmt')
  cast(wizard,'hero:cast:AHmt',{target:base.id})
  assert.ok(wizard.x > 900 && ally.x > 900 && spirit.x < 900)
  assert.deepEqual([1,2,3].map(rank=>talent('AUfu',rank).power),[3,5,7])
  assert.deepEqual([1,2,3].map(rank=>talent('AUdp',rank).power),[1,2,3])
  assert.deepEqual([1,2,3].map(rank=>talent('nest',rank).power),[2,3,4])
  assert.ok(talent('phaseStep',3).range>talent('phaseStep',1).range)
  assert.ok(talent('cleanBurn',3).power>talent('cleanBurn',1).power)
})

test('manual abilities move into range, cancel on stop or loss of sight, and spend mana only on impact', () => {
  const {world,engine,cast} = arena('wc_human')
  const mage = world.add('wc3_Hmkg',0,{x:340,y:285})
  const enemy = world.add('sc2_hydralisk',1,{x:740,y:285})
  mage.energy = mage.maxEnergy
  const startMana = mage.energy
  world.refresh()
  cast(mage,'hero:learn:AHtb')
  cast(mage,'hero:cast:AHtb',{target:enemy.id})
  assert.equal(mage.order.action,'move')
  assert.equal(mage.energy,startMana)
  engine.issue({action:'stop',ids:[mage.id]},0)
  world.heroes.step()
  assert.equal(mage.order,undefined)
  cast(mage,'hero:cast:AHtb',{target:enemy.id})
  enemy.cloaked = true
  world.heroes.step()
  assert.equal(mage.order,undefined)
  assert.equal(mage.energy,startMana)
  enemy.cloaked = false
  cast(mage,'hero:cast:AHtb',{target:enemy.id})
  let manaAtRelease
  for (let n = 0; n < HZ*4 && !enemy.damage; n++) {
    world.tick++
    world.heroes.step()
    if (mage.abilityCds.has('hero:cast:AHtb') && manaAtRelease===undefined) {
      manaAtRelease=mage.energy
      assert.equal(enemy.damage,0)
    }
    if (!enemy.damage) engine.stepActor(mage,()=>{},()=>{})
  }
  assert.ok(mage.x>340)
  assert.equal(enemy.damage,100)
  assert.equal(manaAtRelease,startMana-75)
  assert.ok(mage.energy>manaAtRelease)
  assert.ok(world.heroes.stunned(enemy))
})

test('rider transformation and devour reserve a target immediately and cannot reuse it', () => {
  const {world,cast} = arena('wc_nightelf')
  const actors = [0,1].map(i=>world.add('wc3_earc',0,{x:440,y:285+35*i}))
  const mount = world.add('wc3_ehip',0,{x:470,y:300})
  mount.barrierHp=100
  mount.barrierTicks=200
  for (const archer of actors) cast(archer,'hero:cast:Aco2',{target:mount.id})
  assert.equal(actors.filter(a=>a.kind==='wc3_ehpr').length,1)
  assert.ok(mount.damage>=mount.hp)
  const carrier = world.add('wc3_okod',0,{x:430,y:440})
  const target = world.add('sc2_hydralisk',1,{x:450,y:440})
  cast(carrier,'hero:cast:Adev',{target:target.id})
  assert.equal(target.garrisonId,carrier.id)
  assert.equal(target.damage,0)
  assert.equal(world.find(target.id),undefined)
  const other = world.add('sc2_hydralisk',1,{x:455,y:455})
  cast(carrier,'hero:cast:Adev',{target:other.id})
  assert.equal(other.garrisonId,undefined)
  assert.equal(target.garrisonId,carrier.id)
  world.tick += HZ
  world.heroes.step()
  assert.equal(target.damage,5)
  world.heroes.onDeath(carrier)
  assert.equal(target.garrisonId,undefined)
  assert.equal(world.find(target.id),target)
  assert.ok(target.hp > target.damage)
  const second = world.add('wc3_okod',0,{x:430,y:458})
  other.hp=5
  cast(second,'hero:cast:Adev',{target:other.id})
  world.tick += HZ
  world.heroes.step()
  assert.ok(other.damage>=other.hp)
  assert.equal(second.abilityCds.get('hero:cast:Adev'),5*HZ)
})
