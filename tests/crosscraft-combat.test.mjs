import assert from 'node:assert/strict'
import test from 'node:test'
import {World} from '../src/domain/world.ts'
import {Sc2Engine} from '../src/domain/sc2-economy.ts'
import {Sc2Combat} from '../src/domain/sc2-combat.ts'
import {Movement} from '../src/domain/movement.ts'
import {HZ} from '../src/domain/shared.ts'
import {crossDamage, wcBonus, weaponDamage} from '../src/domain/crosscraft/battle.ts'
import {attackUpgrade, casterRegen, moveUpgrade, rangeBonus, syncTraining} from '../src/domain/crosscraft/hero-upgrades.ts'
import {wcRoll, wcWeapon} from '../src/domain/crosscraft/combat-weapons.ts'
import {WC3_UNIT_SPECS as specs} from '../src/units/wc3-catalog.ts'

function arena(rules = 'warcraft') {
  const seats = ['wc_human','wc_undead'].map((race,team)=>({
    race,team,side:team,slotIndex:1,name:race,rules,kind:'human',aiProfile:'none',
  }))
  const world = new World('training','sc2','sc2','wc_human','wc_undead','04A',seats)
  const combat = new Sc2Combat(world,new Movement(world))
  const add = (raw,x=0,y=0,team=1) => world.add('wc3_' + raw,team,{x:440+x,y:400+y})
  const shooter = raw => add(raw,0,0,0)
  const attack = (a,b)=>{
    world.refresh()
    a.finish(true)
    a.cooldown = 0
    a.enqueue({action:'attack',target:b.id})
    combat.engage(a)
  }
  const advance = n=>{ for (let i=0;i<n;i++) { world.tick++; combat.stepWeapons() } }
  return {world,combat,add,shooter,attack,advance,tech:world.upgrades[0]}
}

test('attack point is cancelable, a released arrow is not, and both pending phases enter the hash',()=>{
  const {combat,add,shooter,attack,advance} = arena()
  const archer = shooter('earc'), foot = add('hfoo',162)
  const seed = 810
  const w = specs.wc3_earc.weapons[0]
  const delay = Math.ceil(w.damagePoint*HZ)
  const flight = Math.ceil(162*HZ/w.missileSpeed)
  attack(archer,foot)
  const windup = combat.stateHash(seed)
  assert.notEqual(windup,seed)
  advance(delay-1)
  assert.equal(foot.damage,0)
  archer.finish(true)
  advance(1+flight)
  assert.equal(foot.damage,0)
  assert.equal(combat.stateHash(seed),seed)
  attack(archer,foot)
  advance(delay)
  assert.ok(archer.flash > 0)
  assert.notEqual(combat.stateHash(seed),windup)
  archer.hp = 0
  advance(flight-1)
  assert.equal(foot.damage,0)
  advance(1)
  assert.ok(foot.damage>0)
  assert.equal(combat.stateHash(seed),seed)
})

test('melee ceilings, actual dice and per-unit upgrades replace racial estimates',()=>{
  const {shooter,add,attack,advance,tech} = arena()
  const foot = shooter('hfoo'), foe = add('hpea',32)
  attack(foot,foe)
  advance(9)
  assert.equal(foe.damage,0)
  advance(1)
  assert.ok(foe.damage>=18 && foe.damage<=19.5)
  tech.add('Rhme').add('Rhme_2').add('Rhla').add('Rhar').add('Rhra')
  assert.equal(wcBonus(foot,tech,'attack'),3)
  assert.equal(wcBonus(shooter('hgry'),tech,'attack'),12)
  assert.equal(wcBonus(shooter('hmpr'),tech,'armor'),0)
  assert.equal(wcBonus(shooter('hgry'),tech,'armor'),2)
  const w = specs.wc3_hfoo.weapons[0]
  const rolls = Array.from({length:32},(_,tick)=>wcRoll(tick,foot,w,tech))
  assert.ok(new Set(rolls).size>=3)
  assert.ok(rolls.every(n=>n>=14 && n<=17))
  assert.equal(wcRoll(3,foot,w,tech),rolls[3])
})

test('defense types, fortified burrows, magic immunity and hard skin work across rules',()=>{
  const {shooter,add,tech} = arena()
  const b = add('otrb'), a = shooter('hfoo'), giant = add('emtg'), dryad = add('edry')
  assert.equal(crossDamage(a,b,100,0,'magic',tech),200)
  tech.add('Rorb').add('Rehs')
  assert.equal(crossDamage(a,b,100,0,'magic',tech),35)
  assert.equal(wcBonus(b,tech,'armor'),0)
  assert.equal(crossDamage(a,add('hgry'),100,0,'magic'),125)
  assert.equal(crossDamage(a,add('hrif'),100,0,'magic'),75)
  for (const rule of ['warcraft','starcraft']) {
    const skin = rule === 'starcraft' ? .4 : 1
    assert.equal(weaponDamage(a,dryad,25,0,rule,tech,'magic'),0)
    assert.ok(Math.abs(weaponDamage(a,giant,10,0,rule,tech,'chaos') - Math.max(3 * skin, 10 - 8 * skin)) < 1e-7)
    assert.ok(Math.abs(weaponDamage(a,giant,26,0,rule,tech,'chaos') - Math.max(3 * skin, 26 - 8 * skin)) < 1e-7)
  }
  assert.ok(Math.abs(weaponDamage(a,add('earc'),100,0,'starcraft',tech,'pierce') - 100 * 1.25 * (1 - .35 * .75)) < 1e-7)
  assert.equal(wcWeapon(shooter('hgry'),dryad,tech,false),undefined)
})

test('weapon flags distinguish buildings, ground, air, tree club and the correct siege slots',()=>{
  const {shooter,add,tech} = arena()
  const air = add('ufro'), ground = add('hfoo'), fort = add('htow')
  const mortar = shooter('hmtm'), chimaera = shooter('echm'), tank = shooter('hmtt'), copter = shooter('hgyr')
  const slot = (a,t) => wcWeapon(a,t,tech,false)?.slot
  assert.equal(slot(mortar,ground),1)
  assert.equal(slot(mortar,fort),2)
  assert.equal(slot(chimaera,fort),2)
  assert.equal(slot(tank,ground),undefined)
  assert.equal(slot(tank,air),undefined)
  assert.equal(slot(copter,ground),undefined)
  assert.equal(slot(shooter('ugho'),air),undefined)
  tech.add('Rhgb').add('Recb').add('Rhrt')
  syncTraining({upgrades:[tech],rules:'warcraft',updateSight:()=>{}},tank)
  assert.equal(slot(chimaera,fort),1)
  assert.equal(slot(chimaera,ground),2)
  assert.equal(slot(tank,air),2)
  assert.equal(slot(copter,ground),2)
  assert.equal(wcWeapon(shooter('emtg'),ground,tech,true).attackType,'siege')
  assert.ok(wcWeapon(mortar,ground,tech,false).minRange>90)
})

test('research alters real speed, per-form training, caster mana, ranged attack and ancient protection',()=>{
  const {shooter,world,tech} = arena()
  const ghoul = shooter('ugho'), ancient = shooter('etol'), moon = shooter('emow'), bear = shooter('edcm')
  const mage = shooter('hmpr'), mount = shooter('ehpr')
  tech.add('Rugf').add('Rhpt').add('Rhpt_2').add('Renb').add('Rews').add('Redc').add('Reib').add('Remk')
  assert.equal(world.heroes.attackRate(ghoul),1.35)
  assert.equal(attackUpgrade(ghoul,tech),0)
  assert.equal(moveUpgrade(ghoul,tech)*specs.wc3_ugho.speed,30)
  assert.equal(moveUpgrade(ancient,tech),1)
  assert.equal(wcBonus(ancient,tech,'armor'),5)
  assert.equal(wcBonus(shooter('etrp'),tech,'armor'),2)
  assert.equal(wcBonus(bear,tech,'attack'),3.5)
  assert.equal(rangeBonus(mount,tech),75)
  assert.equal(attackUpgrade(mount,tech),4)
  const mana = mage.maxEnergy, hp = mage.maxHp, water = moon.maxEnergy
  for (let i=0;i<2;i++) for (const actor of [mage,moon]) syncTraining(world,actor)
  assert.equal(mage.maxEnergy,mana+200)
  assert.equal(mage.maxHp,hp+80)
  assert.equal(moon.maxEnergy,water+125)
  assert.equal(casterRegen(moon,tech),.52)
})

test('huntress bounces are nearest-first at half damage and gain only one victim from moon glaive',()=>{
  for (const improved of [false,true]) {
    const {add,shooter,tech,attack,advance} = arena()
    const hunt = shooter('esen')
    const [first,second,third,last] = [70,105,140,172].map(x=>add('hfoo',x))
    if (improved) tech.add('Remg')
    attack(hunt,first)
    advance(2*HZ)
    assert.ok(first.damage>0)
    assert.equal(second.damage,first.damage/2)
    assert.equal(third.damage,improved ? first.damage/4 : 0)
    assert.equal(last.damage,0)
  }
})

test('storm hammers only pierce behind a ground target after research, not across a circle',()=>{
  for (const improved of [false,true]) {
    const {add,shooter,tech,attack,advance} = arena()
    const gryphon = shooter('hgry')
    const first = add('hfoo',105), behind = add('hfoo',160), side = add('hfoo',105,48)
    if (improved) tech.add('Rhhb')
    attack(gryphon,first)
    advance(2*HZ)
    assert.ok(first.damage>0)
    assert.ok(Math.abs(behind.damage-(improved ? first.damage*.8 : 0)) < 1e-6)
    assert.equal(side.damage,0)
  }
})

test('siege shells miss moving targets, respect minimum range, damage friends and can fell real trees',()=>{
  const {world,shooter,add,attack,advance,tech} = arena()
  const thrower = shooter('ebal')
  const foe = add('hfoo',38), ally = add('hfoo',228,0,0)
  const tree = world.add('sc2_mineral',2,{x:640,y:411})
  tree.resource = {id:tree.id,x:tree.x,y:tree.y,shape:'scatter',role:'secondary',appearance:'tree',capacity:50,radius:10}
  tree.invulnerable = true
  tree.hp = tree.maxHp = 50
  attack(thrower,foe)
  advance(HZ)
  assert.equal(foe.damage,0)
  assert.equal(thrower.cooldown,0)
  tech.add('Repb')
  foe.x = 640
  attack(thrower,foe)
  advance(2)
  foe.y += 170
  advance(HZ)
  assert.equal(foe.damage,0)
  assert.ok(ally.damage>0)
  assert.equal(tree.hp,0)
})

test('wind rider poison persists, and researched disease spreads to living enemies but spares undead',()=>{
  const {shooter,add,attack,advance,tech} = arena()
  const rider = shooter('owyv'), foe = add('hfoo',86), ghoul = add('ugho',78,12)
  tech.add('Rovs')
  attack(rider,foe)
  advance(HZ)
  const direct = foe.damage
  assert.ok(direct>0)
  advance(HZ)
  assert.equal(foe.damage,direct+4)
  const abomination = shooter('uabo')
  abomination.x += 70
  tech.add('Rupc')
  advance(HZ)
  abomination.x += 300
  const infected = foe.damage
  advance(2*HZ)
  assert.equal(ghoul.damage,0)
  assert.equal(foe.damage,infected+12)
})

test('only artillery with an enabled tree flag accepts an explicit order against a visible living tree',()=>{
  const {world,combat,shooter,tech,attack,advance} = arena()
  const engine = new Sc2Engine(world,new Movement(world))
  const thrower = shooter('ebal')
  const tree = world.add('sc2_mineral',2,{x:630,y:410})
  tree.resource = {id:tree.id,x:tree.x,y:tree.y,shape:'scatter',role:'secondary',appearance:'tree',capacity:50,radius:10}
  tree.invulnerable = true
  tree.hp = tree.maxHp = 50
  attack(thrower,tree)
  assert.equal(thrower.cooldown,0)
  tech.add('Repb')
  engine.issue({action:'attack',ids:[thrower.id],target:tree.id},0)
  assert.equal(thrower.order.target,tree.id)
  combat.engage(thrower)
  assert.ok(thrower.cooldown>0)
  advance(1)
  assert.equal(tree.hp,50)
  advance(HZ)
  assert.equal(tree.hp,0)
  tree.hp = 50
  tree.resource.appearance = 'mineral'
  attack(thrower,tree)
  assert.equal(thrower.cooldown,0)
})

test('a researched flak barrage damages nearby air only, and a melee hero needs an orb to shoot up',()=>{
  const {add,shooter,tech,attack,advance} = arena()
  const copter = shooter('hgyr'), air = add('ugar',90), second = add('ugar',104), ground = add('hfoo',99)
  const hero = shooter('Obla')
  assert.equal(wcWeapon(hero,air,tech,false),undefined)
  assert.equal(wcWeapon(hero,air,tech,false,true).slot,2)
  assert.equal(wcWeapon(hero,ground,tech,false,true).slot,1)
  attack(copter,air)
  advance(HZ)
  assert.ok(air.damage>0)
  assert.equal(second.damage,0)
  tech.add('Rhfc')
  attack(copter,air)
  advance(HZ)
  assert.equal(second.damage,7)
  assert.equal(ground.damage,0)
})

test('an ancient can strike at collision contact and has heavy armor when uprooted',()=>{
  const {add,shooter,attack,advance,tech} = arena()
  const hall = shooter('etol'), foe = add('hfoo',specs.wc3_etol.r + specs.wc3_hfoo.r + 1)
  attack(hall,foe)
  advance(HZ)
  assert.ok(foe.damage>0)
  assert.equal(crossDamage(foe,hall,100,0,'siege',tech),150)
  hall.uprooted = true
  assert.equal(crossDamage(foe,hall,100,0,'siege',tech),100)
})

test('liquid fire burns a building over time and ground oil persists after the demolisher leaves',()=>{
  const {add,shooter,attack,advance,tech} = arena()
  const bat = shooter('otbr'), hall = add('htow',70), cat = shooter('ocat'), foot = add('hfoo',202)
  tech.add('Rolf').add('Robf')
  attack(bat,hall)
  attack(cat,foot)
  advance(HZ)
  const direct = hall.damage, ground = foot.damage
  assert.ok(direct>0 && ground>0)
  cat.hp=0
  advance(HZ)
  assert.equal(hall.damage,direct+8)
  assert.ok(foot.damage>=ground+6)
})

test('training and transformations do not compound adjusted health under starcraft rules',()=>{
  const {world,shooter,tech} = arena('starcraft')
  const hunter = shooter('ohun')
  hunter.hp = hunter.maxHp/2
  tech.add('Robk')
  syncTraining(world,hunter)
  const limit = Math.round(specs.wc3_otbk.hp * .26)
  assert.equal(hunter.kind,'wc3_otbk')
  assert.equal(hunter.maxHp,limit)
  assert.ok(Math.abs(hunter.hp-limit/2)<=1)
  syncTraining(world,hunter)
  assert.equal(hunter.maxHp,limit)
})

test('a second shell from a meat wagon spreads disease without infecting undead neighbors',()=>{
  const {shooter,add,attack,advance,tech} = arena()
  const wagon = shooter('umtw'), target = add('hfoo',208), living = add('hfoo',208,79), ghoul = add('ugho',208,-79)
  tech.add('Rupc')
  attack(wagon,target)
  advance(3*HZ)
  assert.ok(target.damage>0)
  assert.equal(living.damage,2)
  assert.equal(ghoul.damage,0)
  living.x += 165
  advance(3*HZ)
  assert.equal(living.damage,8)
})

test('pulverize has a baseline proc and an upgraded damage tier at the identical replay tick',()=>{
  function trial(improved) {
    const {world,shooter,add,attack,advance,tech} = arena()
    const tauren = shooter('otau'), target = add('hfoo',34), nearby = add('hfoo',50,25)
    if (improved) tech.add('Rows')
    for (let i=0;i<20 && !nearby.damage;i++) {
      attack(tauren,target)
      advance(HZ)
    }
    return [world.tick,nearby.damage]
  }
  const first=trial(false), upgraded=trial(true)
  assert.equal(first[0],upgraded[0])
  assert.equal(first[1],20)
  assert.equal(upgraded[1],60)
})

test('WC projectiles respect Protoss guardian shield and immortal barrier in a shared fight',()=>{
  function trial(guarded) {
    const {world,shooter,attack,advance} = arena('starcraft')
    const archer = shooter('earc')
    const marine = world.add('sc2_marine',1,{x:560,y:400})
    const sentry = world.add('sc2_sentry',1,{x:580,y:410})
    if (guarded) sentry.guardianShieldTicks = HZ
    attack(archer,marine)
    advance(2*HZ)
    const immortal = world.add('sc2_immortal',1,{x:565,y:414})
    attack(archer,immortal)
    advance(2*HZ)
    assert.equal(immortal.damage,0)
    assert.ok(immortal.barrierHp>0 && immortal.barrierHp<100)
    return marine.damage
  }
  assert.equal(trial(false)-trial(true),2)
})
