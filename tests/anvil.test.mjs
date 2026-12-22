import test from 'node:test'
import assert from 'node:assert/strict'
import {World} from '../src/domain/world.ts'
import {Observer} from '../src/domain/observer.ts'
import {gmAllowsUpgrade,canMedicHeal} from '../src/domain/shared.ts'
import {isMeleeAttacker,isRangedAttacker} from '../src/domain/sc2-ai/config.ts'
import {sc2ResearchList} from '../src/units/sc2-terran.ts'

// The target stays still and only the attacker advances. Inspect accumulated
// damage before the normal end-of-tick resolve removes the victim.
function duel(roster='custom',kind='sc2_marine',gap=6){
  const world=new World('training','sc2',roster,'terran','terran','anvil')
  const actor=world.add('sc2_marauder',0,{x:640,y:640})
  const target=world.add(kind,1,{x:640+18+gap+(kind==='sc2_marine'?12:18),y:640})
  actor.angle=actor.hullAngle=0
  actor.enqueue({action:'attack',target:target.id})
  const observer=new Observer()
  function step(count=1){
    for(let i=0;i<count;i++){
      world.tick++
      actor.moving=false
      actor.flash=Math.max(0,actor.flash-1)
      world.sc2Data.stepEffects()
      world.sc2Data.stepActor(actor)
    }
    const frame=observer.frame(world,0)
    return {view:frame.entities.find(e=>e.id===actor.id),fx:frame.fx}
  }
  return {world,actor,target,step}
}

test('03 custom heavy alternates fists at the damage point with no per-frame or delayed damage',()=>{
  const {actor,target,step}=duel()
  assert(isMeleeAttacker(actor))
  assert(!isRangedAttacker(actor))
  const start=step()
  assert.equal(start.view.anvil,true)
  assert.deepEqual(start.view.anvilSwing,{side:'right',phase:'windup',progress:0})
  assert.equal(start.fx.length,0)
  assert.equal(step(5).fx.length,0)
  assert.equal(target.damage,0)
  const impact=step()
  assert.equal(impact.view.anvilSwing.phase,'recovery')
  assert.equal(impact.view.anvilSwing.side,'right')
  const hits=impact.fx.filter(f=>f.type==='hit'),shots=impact.fx.filter(f=>f.type==='shot')
  assert.equal(shots.length,1)
  assert.equal(hits.length,1)
  assert.equal(hits[0].subject.id,target.id)
  assert.equal(hits[0].weaponEffect,'AnvilStrike')
  assert.equal(shots[0].weaponEffect,'AnvilStrike')
  assert.equal(shots[0].style,'melee')
  assert.equal(shots[0].cause,'impact')
  assert.equal(shots[0].anvilSide,'right')
  assert.equal(target.damage,24)
  assert.equal(step(18).view.anvilSwing,undefined)
  assert.equal(step().view.anvilSwing.side,'left')
  assert.equal(target.damage,24)
  assert.equal(step(6).fx.find(f=>f.type==='shot').anvilSide,'left')
  assert.equal(target.damage,48)
  assert.equal(target.fatalCause,'impact')
  assert.equal(target.fatalDeathType,'normal')
})

test('03 single physical strike uses infantry upgrades and armor once, ignoring mirror and grenade effects',()=>{
  const {actor,target,world,step}=duel('custom','sc2_marauder')
  const nearby=world.add('sc2_marine',1,{x:target.x+18,y:target.y+4})
  world.upgrades[1].add('marauder_mirror_armor')
  world.sc2Data.applyUpgrade(0,'infantry_weapons_1')
  world.sc2Data.applyUpgrade(0,'concussive_shells')
  actor.sc2Data.applyBehavior('StimpackMarauder')
  const first=step(4)
  assert.equal(first.view.attackRate,1.5)
  assert.equal(target.damage,0)
  const {fx}=step()
  assert.equal(target.damage,24+12+2-1)
  assert.equal(nearby.damage,0)
  assert.equal(target.mirrorHitSeq,0)
  assert.equal(target.slowTicks,0)
  assert(!target.sc2Data.hasBehavior('Slow'))
  assert.equal(fx.find(f=>f.type==='shot').mirrorTargetId,undefined)
  assert.equal(fx.find(f=>f.type==='hit').subject.anvil,true)
  world.emit('blast',target)
  const loss=world.events.at(-1)
  assert.equal(loss.subject.anvil,true)
  assert.equal(loss.subject.mirrorArmor,true)
})

test('03 a move order, lost target, or separation cancels the windup, including delayed effects',()=>{
  for(const reason of ['withdraw','lost','separation']){
    const {actor,target,step}=duel()
    assert.equal(step(4).view.anvilSwing.phase,'windup')
    if(reason==='withdraw'){
      actor.finish(true)
      actor.enqueue({action:'move',x:320,y:640})
    }else if(reason==='lost')target.cloaked=true
    else target.x+=144
    const {view,fx}=step(12)
    assert.equal(view.anvilSwing,undefined)
    assert.equal(target.damage,0)
    assert(!fx.some(f=>f.type==='shot'||f.type==='hit'))
    if(reason==='separation')assert(actor.x>640)
  }
})

test('03 ground reach is 0.45 grids, airborne targets and bunker shots are excluded',()=>{
  const inRange=duel('custom','sc2_marauder',14.39)
  assert.equal(inRange.step().view.anvilSwing.phase,'windup')
  const outside=duel('custom','sc2_marauder',14.41)
  assert.equal(outside.step().view.anvilSwing,undefined)
  assert(outside.actor.moving)
  const airborne=duel('custom','sc2_medivac')
  assert.equal(airborne.step(12).fx.length,0)
  assert.equal(airborne.target.damage,0)
  const {world,actor,target}=duel()
  const medic=world.add('medic',0,{x:638,y:630})
  actor.hp-=10
  assert(canMedicHeal(medic,actor))
  const bunker=world.add('sc2_bunker',0,{x:640,y:640})
  actor.garrisonId=bunker.id
  bunker.cargoIds.push(actor.id)
  bunker.enqueue({action:'attack',target:target.id})
  for(let i=0;i<35;i++)assert(world.sc2Data.stepGarrisoned(actor,bunker))
  assert.equal(world.events.length,0)
  assert.equal(target.damage,0)
})

test('03 custom research and GM exclude shells while the original roster keeps the ranged launcher',()=>{
  for(const roster of ['custom','sc2']){
    const upgrades=sc2ResearchList('sc2_tech_lab','sc2_barracks',new Set(),roster,'anvil').map(u=>u.id)
    assert.equal(upgrades.includes('concussive_shells'),roster==='sc2')
    assert.equal(gmAllowsUpgrade('concussive_shells',roster,'anvil'),roster==='sc2')
    assert.equal(upgrades.includes('marauder_mirror_armor'),roster==='custom')
    assert(upgrades.includes('stimpack'))
  }
  const {actor,target,step}=duel('sc2','sc2_marine',120)
  const {view,fx}=step()
  assert(isRangedAttacker(actor))
  assert.equal(view.anvil,undefined)
  assert.equal(view.anvilSwing,undefined)
  assert.equal(fx.find(f=>f.type==='shot').weaponEffect,'PunisherGrenadesLaunchSet')
  assert.equal(target.damage,0)
  step(16)
  assert.equal(target.damage,10)
})
