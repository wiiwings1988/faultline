import test from 'node:test'
import {advanceRelease} from '../scripts/wc3-release.mjs'
import assert from 'node:assert/strict'
import {World} from '../src/domain/world.ts'
import {Movement} from '../src/domain/movement.ts'
import {Sc2Engine} from '../src/domain/sc2-economy.ts'
import {HZ,CAMP_TEAM} from '../src/domain/shared.ts'
import {talent,unitAbilities} from '../src/domain/crosscraft/abilities.ts'
import {WC3_UNIT_SPECS,WC3_ABILITIES} from '../src/units/wc3-catalog.ts'

function arena(race) {
  const seats = [race,'terran'].map((race,team) => ({
    team,side:team,slotIndex:1,race,rules:'warcraft',kind:'human',name:race,aiProfile:'none',
  }))
  const w = new World('training','sc2','sc2',race,'terran','04A',seats)
  const engine = new Sc2Engine(w,new Movement(w))
  const add = (kind,x=400,y=360,team=0) => w.add(kind,team,{x,y})
  const cast = (unit,id,target) => {
    engine.issue({
      action:'ability',ability:'hero:cast:' + id,ids:[unit.id],target:target?.id,x:target?.x,y:target?.y,
    },unit.team)
    advanceRelease(w,unit,id)
  }
  const learn = (unit,id) => engine.issue({action:'ability',ability:'hero:learn:'+id,ids:[unit.id]},unit.team)
  const stop = unit => engine.issue({action:'stop',ids:[unit.id]},unit.team)
  const step = ticks => {
    for (let i=0;i<ticks;i++) {
      w.tick++
      w.heroes.step()
    }
  }
  return {w,add,cast,learn,stop,step}
}

test('melee unit active skills follow the local ability prerequisites, mana and unit auto-cast records',()=>{
  for (const unit of Object.values(WC3_UNIT_SPECS)) {
    const actions = unitAbilities(unit.id)
    for (const id of actions) {
      const source = WC3_ABILITIES[id]
      assert.equal(talent(id).mana,source.levelStats[0].manaCost,id)
      const tech = source.requires.find(t=>t.startsWith('R'))
      if (tech) assert.equal(talent(id).requires,tech,id)
    }
    if (unit.autoCast) {
      const {w,add} = arena(unit.race ?? 'wc_orc')
      const a = add(unit.id)
      const toggle = w.heroes.snapshot(a,0)?.actions.find(action=>action.name.startsWith('关闭自动'))
      assert.ok(toggle,unit.id + ' ' + unit.autoCast)
      const id = toggle.id.split(':').at(-1)
      assert.ok(actions.includes(id))
      assert.equal(WC3_ABILITIES[id].code,unit.autoCast,unit.id)
    }
  }
  assert.equal(talent('Arav').requires,'Redt')
  assert.equal(talent('Acyc').requires,'Redt_2')
})

test('human priest rejects mechanical units, and Defend toggles mitigation and the speed cost',()=>{
  const {w,add,cast} = arena('wc_human')
  const priest = add('wc3_hmpr')
  const tank = add('sc2_siege_tank',460)
  tank.hp -= 50
  const mana = priest.energy
  cast(priest,'Ahea',tank)
  assert.equal(priest.energy,mana)
  assert.equal(tank.hp,tank.maxHp - 50)
  const soldier = add('wc3_hfoo',448)
  soldier.hp -= 50
  cast(priest,'Ahea',soldier)
  assert.equal(soldier.hp,soldier.maxHp - 25)
  assert.equal(priest.energy,mana-5)
  w.upgrades[0].add('Rhde')
  cast(soldier,'Adef')
  assert.equal(soldier.speedBonus,.7)
  const attacker = add('sc2_marine',550,360,1)
  soldier.accumulateDamage(100,'impact')
  w.heroes.onHit(attacker,soldier,100,'pierce',false)
  assert.ok([0,35].includes(soldier.damage))
  soldier.abilityCds.clear()
  cast(soldier,'Adef')
  assert.equal(soldier.speedBonus,1)
})

test('human Blizzard consumes mana once, pulses by waves, and terminates on a stop order',()=>{
  const {w,add,cast,learn,stop,step} = arena('wc_human')
  const hero = add('wc3_Hamg')
  const enemy = add('sc2_marauder',560,360,1)
  learn(hero,'AHbz')
  const mana = hero.energy
  cast(hero,'AHbz',enemy)
  assert.equal(hero.energy,mana-75)
  assert.ok(w.heroes.disarmed(hero))
  step(HZ-1)
  assert.equal(enemy.damage,0)
  step(1)
  assert.equal(enemy.damage,30)
  stop(hero)
  step(2*HZ)
  assert.equal(enemy.damage,30)
  assert.equal(w.heroes.disarmed(hero),false)
})

test('night elf moon wells use actual deficits and mana burn cannot deal damage in excess of spent mana',()=>{
  const {add,cast,learn} = arena('wc_nightelf')
  const well = add('wc3_emow')
  const ally = add('wc3_edoc',460)
  ally.hp -= 80
  ally.energy = ally.maxEnergy - 15
  well.energy = 75
  cast(well,'Ambt',ally)
  assert.equal(ally.hp,ally.maxHp)
  assert.equal(ally.energy,ally.maxEnergy)
  assert.equal(well.energy,5)
  const hunter = add('wc3_Edem',430)
  const foe = add('wc3_hsor',490,300,1)
  foe.energy = 16
  learn(hunter,'AEmb')
  cast(hunter,'AEmb',foe)
  assert.equal(foe.damage,16)
  assert.equal(foe.energy,0)
})

test('night elf Immolation drains mana on half-second pulses, ignores aircraft and switches off',()=>{
  const {add,cast,learn,step} = arena('wc_nightelf')
  const hero = add('wc3_Edem')
  const enemy = add('sc2_marine',434,360,1)
  const air = add('sc2_mutalisk',410,360,1)
  learn(hero,'AEim')
  const mana = hero.energy
  cast(hero,'AEim')
  step(HZ/2)
  assert.equal(enemy.damage,6)
  assert.equal(air.damage,0)
  assert.equal(hero.energy,mana - 10 - 3.5)
  hero.abilityCds.clear()
  cast(hero,'AEim')
  step(HZ)
  assert.equal(enemy.damage,6)
})

test('orc healing waves jump with attenuation and stop at the level-specific limit',()=>{
  const {add,cast,learn} = arena('wc_orc')
  const caster = add('wc3_Oshd')
  const group = [0,1,2,3].map(i=>add('wc3_ogru',500+i*130))
  for (const member of group) member.hp-=200
  learn(caster,'AOhw')
  cast(caster,'AOhw',group[0])
  assert.deepEqual(group.map(a=>a.hp-(a.maxHp-200)),[130,97.5,73.125,0])
})

test('orc Devour leaves live prey inside the beast and releases the victim on death',()=>{
  const {w,add,cast,step} = arena('wc_orc')
  const beast = add('wc3_okod')
  const enemy = add('sc2_marine',430,350,1)
  const replacement = add('sc2_marine',435,355,1)
  const pop = w.population(1).pop
  cast(beast,'Adev',enemy)
  assert.equal(enemy.garrisonId,beast.id)
  assert.equal(w.population(1).pop,pop)
  assert.equal(w.find(enemy.id),undefined)
  cast(beast,'Adev',replacement)
  assert.equal(replacement.garrisonId,undefined)
  step(HZ)
  assert.equal(enemy.damage,5)
  w.heroes.onDeath(beast)
  assert.equal(w.find(enemy.id),enemy)
})

test('undead wagon stores excavated corpses inside until unloaded, then a single corpse raises a pair',()=>{
  const {w,add,cast,step} = arena('wc_undead')
  w.upgrades[0].add('Ruex')
  const wagon = add('wc3_umtw')
  const necro = add('wc3_unec',490)
  const mana = necro.energy
  step(15*HZ)
  cast(necro,'Arai',wagon)
  assert.equal(necro.energy,mana)
  assert.ok(w.heroes.snapshot(wagon,0).actions.some(a=>a.id==='hero:cast:Amed' && a.name.endsWith('1/8')))
  cast(wagon,'Amed')
  cast(necro,'Arai',wagon)
  assert.equal(necro.energy,mana-75)
  assert.equal(w.actors.filter(u=>u.kind==='wc3_uske').length,2)
})

test('undead possession is interruptible and a second channel can complete after recovery',()=>{
  const {w,add,cast,stop,step} = arena('wc_undead')
  w.upgrades[0].add('Ruba').add('Ruba_2')
  add('wc3_unpl',280)
  const caster = add('wc3_uban')
  caster.energy=caster.maxEnergy
  const target = add('sc2_marine',495,355,1)
  cast(caster,'Aps2',target)
  assert.equal(w.heroes.stunned(target),true)
  stop(caster)
  assert.equal(target.team,1)
  assert.equal(w.heroes.stunned(target),false)
  caster.abilityCds.clear()
  caster.energy=caster.maxEnergy
  cast(caster,'Aps2',target)
  step(HZ*4.5-1)
  assert.equal(target.team,1)
  step(1)
  assert.equal(target.team,0)
  assert.ok(caster.damage>=caster.hp)
})

test('undead nova distinguishes direct and secondary damage and does not hit hostile machinery',()=>{
  const {add,learn,cast} = arena('wc_undead')
  const hero = add('wc3_Ulic')
  hero.energy=hero.maxEnergy
  const primary = add('sc2_marauder',540,350,1)
  const secondary = add('sc2_marine',570,350,1)
  const mech = add('sc2_siege_tank',530,370,1)
  learn(hero,'AUfn')
  cast(hero,'AUfn',primary)
  assert.equal(primary.damage,150)
  assert.equal(secondary.damage,50)
  assert.equal(mech.damage,0)
})

test('camp experience is reduced per level and reaches a hard level-five ceiling',()=>{
  const {w,add} = arena('wc_undead')
  const hero = add('wc3_Udea')
  w.setDiplomacy(0,CAMP_TEAM,'enemy')
  for(let index=0;index<23;index++) {
    const unit = add('sc2_ultralisk',530,330,CAMP_TEAM)
    unit.camp={campId:index,tier:3,home:{x:530,y:330},alertUntil:0,returning:false}
    w.heroes.creditHit(hero,unit)
    unit.hp=0
    w.heroes.onDeath(unit)
    if (index===0) assert.equal(w.heroes.snapshot(hero,0).xp,Math.floor(156*.8))
  }
  assert.equal(w.heroes.snapshot(hero,0).level,5)
  assert.equal(w.heroes.snapshot(hero,0).xp,1400)
  const enemy = add('sc2_ultralisk',590,330,1)
  w.heroes.creditHit(hero,enemy)
  enemy.hp=0
  w.heroes.onDeath(enemy)
  assert.ok(w.heroes.snapshot(hero,0).xp>1400)
})

test('neutral hire and item stock obey opening, capacity, and sequential refill times',()=>{
  const {w,add,step} = arena('wc_human')
  add('wc3_htow',250)
  const hero = add('wc3_Hamg')
  const merchant = add('wc3_ngme',470,460,2)
  const camp = add('wc3_nmer',515,280,2)
  const potion = 'hero:buy:' + merchant.id + ':stwp'
  const priest = 'hero:buy:' + camp.id + ':wc3_nfsp'
  const offer = id => w.heroes.snapshot(hero,0).actions.find(a=>a.id===id)
  const buy = id => w.heroes.issue({action:'ability',ids:[hero.id],ability:id},0)
  w.money[0]=w.gas[0]=8000
  assert.equal(offer(potion).cd,440)
  assert.equal(offer(priest).cd,120)
  buy(priest)
  buy(potion)
  assert.equal(w.money[0],8000)
  w.tick=120*HZ-1
  step(1)
  buy(priest)
  assert.equal(w.actors.filter(a=>a.kind==='wc3_nfsp').length,1)
  assert.equal(offer(priest).cd,110)
  w.tick=440*HZ-1
  step(1)
  buy(potion)
  buy(potion)
  assert.equal(offer(potion).cd,120)
  w.tick=560*HZ-1
  step(1)
  assert.equal(offer(potion).cd,0)
  buy(potion)
  assert.equal(offer(potion).cd,120)
})
