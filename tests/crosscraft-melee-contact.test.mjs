import assert from 'node:assert/strict'
import test from 'node:test'
import {World} from '../src/domain/world.ts'
import {Movement} from '../src/domain/movement.ts'
import {Sc2Combat} from '../src/domain/sc2-combat.ts'
import {D,HZ,wallRadius} from '../src/domain/shared.ts'
import {obstaclePaddingFor} from '../src/domain/sc2-data/physics.ts'
import {meleeWallReach,scSingleMelee,specSingleMelee,touchingWall} from '../src/domain/crosscraft/melee-contact.ts'
import {SC2_GAMEDATA} from '../src/units/sc2-gamedata.generated.ts'
import {WC3_UNIT_SPECS} from '../src/units/wc3-catalog.ts'

function arena(kind,targetKind='wc3_hcas') {
  const seats=['wc_human','wc_human'].map((race,team)=>({race,team,side:team,slotIndex:1,name:race,
    rules:'warcraft',kind:'human',aiProfile:'none'}))
  const world=new World('training','sc2','sc2','wc_human','wc_human','04A',seats)
  const combat=new Sc2Combat(world,new Movement(world))
  const target=world.add(targetKind,1,{x:520,y:850})
  const unit=world.add(kind,0,{x:350,y:850})
  unit.x=target.x-wallRadius(targetKind)-obstaclePaddingFor(unit)
  unit.angle=unit.hullAngle=0
  world.refresh()
  unit.enqueue({action:'attack',target:target.id})
  return {world,combat,target,unit}
}

test('only direct ground melee uses contact with a larger rooted Warcraft wall',()=>{
  const {unit,target}=arena('wc3_hfoo')
  const melee=specSingleMelee(WC3_UNIT_SPECS.wc3_hfoo.weapons[0])
  assert.ok(melee)
  const reach=meleeWallReach(unit,target,melee)
  assert.equal(reach,wallRadius(target.kind)+obstaclePaddingFor(unit))
  assert.ok(touchingWall(unit,target,reach))
  unit.x-=2
  assert.equal(touchingWall(unit,target,reach),false)
  target.uprooted=true
  assert.equal(meleeWallReach(unit,target,melee),undefined)
  target.uprooted=false
  target.started=false
  assert.equal(meleeWallReach(unit,target,melee),undefined)
  assert.equal(meleeWallReach(unit,arena('wc3_hfoo','sc2_command_center').target,melee),undefined)
  assert.equal(specSingleMelee(WC3_UNIT_SPECS.wc3_earc.weapons[0]),false)
  assert.equal(scSingleMelee(SC2_GAMEDATA.weapons.Claws),true)
  assert.equal(scSingleMelee(SC2_GAMEDATA.weapons.PsiBlades),true)
  assert.equal(scSingleMelee(SC2_GAMEDATA.weapons.KaiserBlades),false)
  assert.equal(scSingleMelee(SC2_GAMEDATA.weapons.VolatileBurst),false)
})

for(const leaveWall of [false,true]) {
  test('WC footman '+(leaveWall?'cancels after leaving':'hits while touching')+' the castle wall',()=>{
    const {world,combat,target,unit}=arena('wc3_hfoo')
    assert.ok(target.x-unit.x-D[target.kind].r>WC3_UNIT_SPECS[unit.kind].weapons[0].range)
    combat.engage(unit)
    assert.ok(unit.attackWindup)
    if(leaveWall)unit.x-=8
    for(let i=0;i<HZ;i++){world.tick++;combat.stepWeapons()}
    assert.equal(target.damage>0,!leaveWall)
  })
  test('SC2 zergling '+(leaveWall?'cancels after leaving':'hits while touching')+' the castle wall',()=>{
    const {world,combat,target,unit}=arena('sc2_zergling')
    combat.engage(unit)
    assert.ok(unit.sc2Data.weapons.some(slot=>slot.phase==='preswing'))
    if(leaveWall)unit.x-=8
    world.tick++
    combat.engage(unit)
    if(leaveWall){
      assert.equal(target.damage,0)
      assert.ok(unit.sc2Data.weapons.every(slot=>slot.phase!=='preswing'))
    }else{
      for(let i=0;i<8 && !target.damage;i++){world.tick++;combat.engage(unit);world.sc2Data.stepEffects()}
      assert.ok(target.damage>0)
    }
  })
}

test('SC2 zealot begins its paired blade attack at the castle wall',()=>{
  const {world,combat,target,unit}=arena('sc2_zealot')
  combat.engage(unit)
  for(let i=0;i<HZ;i++){world.tick++;world.sc2Data.stepEffects()}
  assert.ok(target.damage>0)
})
