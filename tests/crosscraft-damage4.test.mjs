import assert from 'node:assert/strict'
import {advanceRelease} from '../scripts/wc3-release.mjs'
import test from 'node:test'
import {World} from '../src/domain/world.ts'
import {Movement} from '../src/domain/movement.ts'
import {Sc2Combat} from '../src/domain/sc2-combat.ts'
import {Sc2Engine} from '../src/domain/sc2-economy.ts'
import {D} from '../src/domain/shared.ts'
import {WC3_UNIT_SPECS} from '../src/units/wc3-catalog.ts'
import {wcRoll} from '../src/domain/crosscraft/combat-weapons.ts'
import {directImpact} from '../src/domain/crosscraft/combat-impact.ts'

function arena(rules='warcraft') {
  const seats=['terran','wc_human'].map((race,team)=>({
    race,team,side:team,slotIndex:1,name:race,rules,kind:'human',aiProfile:'none',
  }))
  const w=new World('training','sc2','sc2','terran','wc_human','04A',seats)
  const move=new Movement(w), engine=new Sc2Engine(w,move), combat=new Sc2Combat(w,move)
  const add=(kind,team=0,x=320,y=280)=>w.add(kind,team,{x,y})
  const attack=(source,victim)=>{
    w.refresh()
    engine.issue({action:'attack',ids:[source.id],target:victim.id},source.team)
    combat.engage(source)
  }
  const fire=(key,source,victim,level=0)=>w.sc2Data.effects.executeEffect(key,source,victim,undefined,level,key)
  const advance=ticks=>{
    for(let i=0;i<ticks;i++){w.tick++;w.sc2Data.stepEffects();combat.stepWeapons()}
  }
  return {w,engine,add,attack,fire,advance}
}
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,actual(a,b))
function actual(a,b){return 'expected '+b+', got '+a}

test('live and future Marine and Adept vitals use identical research scaling and preserve existing wounds',()=>{
  for(const rules of ['starcraft','warcraft']){
    const {w,add}=arena(rules)
    const marine=add('sc2_marine'), adept=add('sc2_adept')
    marine.hp-=13.5
    adept.shields-=17.25
    for(const id of ['combat_shield','AdeptShieldUpgrade'])w.sc2Data.applyUpgrade(0,id)
    assert.equal(marine.maxHp,rules==='warcraft'?182:55)
    assert.equal(adept.maxShields,rules==='warcraft'?396:120)
    assert.equal(marine.maxHp,add('sc2_marine').hp)
    assert.equal(adept.maxShields,add('sc2_adept').shields)
    assert.equal(marine.maxHp-marine.hp,13.5)
    assert.equal(adept.maxShields-adept.shields,17.25)
  }
})

test('burrowing and returning to mobile mode do not erase scaling or heal remaining fractional life',()=>{
  const {w,add,engine}=arena()
  const lurker=add('sc2_lurker')
  assert.equal(lurker.maxHp,720)
  lurker.hp-=101.73
  const remainder=lurker.hp
  for(let n=0;n<3;n++)for(const ability of ['burrow_lurker','unburrow_lurker']){
    engine.issue({action:'ability',ids:[lurker.id],ability},0)
    assert.equal(lurker.kind,ability==='burrow_lurker'?'sc2_lurker_burrowed':'sc2_lurker')
    assert.equal(lurker.hp,remainder)
    assert.equal(lurker.maxHp,720)
  }
  const tank=add('sc2_siege_tank')
  tank.hp-=52.71
  const hp=tank.hp
  w.sc2Data.morph(tank,'sc2_siege_tank_sieged')
  assert.equal(tank.hp,hp)
  w.sc2Data.morph(tank,'sc2_siege_tank')
  assert.equal(tank.hp,hp)
})

test('SC XML damage retains its native anti-armor bonus exactly once under both host rules',()=>{
  for(const rules of ['warcraft','starcraft']){
    const {w,fire,add}=arena(rules)
    const shooter=add('sc2_immortal'),foot=add('wc3_hfoo',1,428)
    w.sc2Data.applyUpgrade(0,'protoss_ground_weapons_1')
    w.upgrades[1].add('Rhar')
    const level=w.sc2Data.teamCatalogs[0].weaponLevel('PhaseDisruptors')
    assert.equal(level,1)
    fire('PhaseDisruptors',shooter,foot,level)
    // 20+2 base, 30+3 against armored. Footman has 2+2 WC armour (x0.4 = 1.6 under SC rules; Immortal x0.9 single-hit under WC rules).
    close(foot.damage,rules==='warcraft'?(55*.9)/1.24:55-1.6)
  }
})

test('the WC weapon clock rolls the researched rifle against the actual SC defense upgrade',()=>{
  for(const rules of ['warcraft','starcraft']){
    const {w,add,attack,advance}=arena(rules)
    const rifle=add('wc3_hrif'),marine=add('sc2_marine',1,438)
    w.upgrades[0].add('Rhra')
    w.sc2Data.applyUpgrade(1,'infantry_armor_1')
    attack(rifle,marine)
    advance(20)
    const launch=w.events.find(f=>f.type==='shot' && f.shooterId===rifle.id)
    const raw=wcRoll(launch.tick,rifle,WC3_UNIT_SPECS.wc3_hrif.weapons[0],w.upgrades[0])
    assert.ok(raw>=19 && raw<=28)
    close(marine.damage,rules==='warcraft'?raw*.75/1.12:raw*1.25-1)
  }
})

test('shield armor is used only while shield remains, even for two hits pending on the same step',()=>{
  const {w,add,fire}=arena('starcraft')
  const marine=add('sc2_marine'),zealot=add('sc2_zealot',1,338)
  zealot.shields=2
  fire('GuassRifle',marine,zealot)
  assert.equal(zealot.damage,6)
  fire('GuassRifle',marine,zealot)
  assert.equal(zealot.damage,11)
  const shielded=add('sc2_zealot',1,365)
  w.sc2Data.applyUpgrade(1,'protoss_shields_1')
  fire('GuassRifle',marine,shielded)
  assert.equal(shielded.damage,5)
  const sentry=add('sc2_sentry',1,352)
  sentry.guardianShieldTicks=10
  fire('GuassRifle',marine,shielded)
  assert.equal(shielded.damage,8)
})

test('Zealot charge delivers two physical hits, each reduced independently by armor, only for this swing',()=>{
  const {w,add,fire,advance}=arena('starcraft')
  const zealot=add('sc2_zealot'), victim=add('wc3_hfoo',1,390)
  w.sc2Data.applyUpgrade(0,'charge')
  zealot.focus=victim.id
  w.sc2Data.physics.effectiveMaxWorldSpeed(zealot,true)
  assert.equal(zealot.spellAnim,'Charge')
  fire('PsiBladesBurst',zealot,victim)
  close(victim.damage,11.2)
  advance(3)
  close(victim.damage,11.2)
  advance(1)
  close(victim.damage,22.4)
  fire('PsiBladesBurst',zealot,victim)
  advance(4)
  close(victim.damage,36.8)
})

test('a researched concussive shell slows WC and SC targets once and respects massive exclusions',()=>{
  const {w,add,fire}=arena('starcraft')
  const shooter=add('sc2_marauder'), foot=add('wc3_hfoo',1,380)
  const giant=add('wc3_emtg',1,400), marine=add('sc2_marine',1,420)
  const speed=w.sc2Data.physics.effectiveMaxWorldSpeed(marine)
  fire('PunisherGrenadesSet',shooter,foot)
  assert.equal(foot.slowTicks,0)
  w.sc2Data.applyUpgrade(0,'concussive_shells')
  for(const t of [foot,giant,marine])fire('PunisherGrenadesSet',shooter,t)
  assert.equal(foot.slowTicks,21)
  assert.equal(giant.slowTicks,0)
  close(w.sc2Data.physics.effectiveMaxWorldSpeed(marine),speed*.5)
})

test('physical splash does not consume an ethereal unit’s barrier and magic damage honors immunity',()=>{
  const {w,add,attack,advance}=arena()
  const siege=add('wc3_hmtm'), target=add('wc3_hfoo',1,524), shade=add('wc3_ospm',1,537)
  shade.barrierTicks=30
  shade.barrierHp=75
  attack(siege,target)
  advance(50)
  assert.ok(target.damage>0)
  assert.equal(shade.damage,0)
  assert.equal(shade.barrierHp,75)
  const caster=add('sc2_high_templar'),immune=add('wc3_edry',1)
  directImpact(w,caster,immune,88,'impact','electrocute')
  assert.equal(immune.damage,0)
  const caster2=add('wc3_hgry',0,440)
  attack(caster2,immune)
  assert.equal(caster2.cooldown,0)
  assert.equal(immune.damage,0)
})

test('the WC spell column applies to heroes from either game, independently of normal armor',()=>{
  for(const kind of ['wc3_Hpal','scx_hero_bastion']){
    const {w,engine,add}=arena()
    const mage=add('wc3_Hmkg'), enemy=add(kind,1,420)
    w.refresh()
    for(const op of ['learn','cast'])engine.issue({action:'ability',ability:'hero:'+op+':AHtb',ids:[mage.id],target:enemy.id},0)
    advanceRelease(w,mage,'AHtb')
    assert.equal(enemy.damage,70)
    directImpact(w,add('sc2_high_templar'),enemy,100,'impact','electrocute')
    assert.equal(enemy.damage,140)
  }
})

test('an enlarged melee hero can connect at physical contact and its projectile sibling respects the barrier',()=>{
  const {add,attack,advance}=arena()
  const hero=add('scx_hero_ram'), foe=add('wc3_hfoo',1,320+D.scx_hero_ram.r+D.wc3_hfoo.r+1)
  attack(hero,foe)
  assert.equal(foe.damage,0)
  assert.equal(hero.attackWindup.due,7)
  advance(7)
  assert.ok(foe.damage>0)
  const shooter=add('scx_hero_marshal'), immortal=add('sc2_immortal',1,446)
  attack(shooter,immortal)
  assert.equal(shooter.attackWindup.due,12)
  advance(5)
  assert.equal(immortal.damage,0)
  assert.ok(immortal.barrierHp>0 && immortal.barrierHp<230)
})
