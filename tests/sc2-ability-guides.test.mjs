import test from 'node:test'
import assert from 'node:assert/strict'
import {D} from '../src/domain/shared.ts'
import {SC2_ABILITIES} from '../src/units/sc2-terran.ts'
import {inAbilityReach} from '../src/domain/crosscraft/hero-targets.ts'
import {sc2AbilityCaster,sc2CastPreview,sc2CastState} from '../src/presentation/models/sc2-cast/preview.ts'

const actor=(kind,patch={})=>({id:1,kind,team:3,hp:75,maxHp:100,energy:200,x:300,y:300,...patch})
const ground={x:920,y:300}
const frame={viewerTeam:3,rules:'starcraft',map:'training',playerRace:'wc_human',entities:[]}
function plan(caster,id,cursor=ground,target) {
  const entities=target?[caster,target]:[caster]
  return sc2CastPreview({
    scenario:'sc2',frame:{...frame,entities},selection:[caster],mode:'ability:'+id,
    heroPreview:{actionId:id,casterId:caster.id,hover:!cursor},cursor,
  },entities,target?.id)
}

test('SC2 command ranges use each selected caster, independent of UI skin and match rules',()=>{
  const ghost=actor('sc2_ghost'),raven=actor('sc2_raven',{id:2})
  assert.equal(sc2AbilityCaster([ghost,raven],'anti_armor_missile',frame),raven)
  assert.equal(plan(ghost,'emp_round').circle.radius,60)
  assert.equal(plan({...ghost,ghostKit:true},'emp_round').circle.radius,56)
  assert.equal(plan(actor('sc2_reaper'),'kd8_charge').circle.radius,56)
  assert.equal(plan(actor('sc2_high_templar'),'psi_storm').circle.texture,'scStorm')
  assert.equal(plan(actor('sc2_orbital_command'),'scanner_sweep').circle.texture,'scScan')
  assert.equal(plan(actor('sc2_orbital_command'),'scanner_sweep').reach,0)
  assert.equal(plan(actor('sc2_sentry'),'guardian_shield',null).circle.radius,144)
  const free={...frame,cheats:{freeTech:true}}
  const stalker=actor('sc2_stalker')
  assert.equal(sc2AbilityCaster([stalker],'blink',free),stalker)
})

test('the selected target owns anti-armor splash and the effective edge-to-edge limit',()=>{
  const raven=actor('sc2_raven')
  const marine=actor('sc2_marine',{id:2,team:1})
  const boundary=320+D.sc2_raven.r+D.sc2_marine.r
  marine.x+=boundary
  const guide=plan(raven,'anti_armor_missile',ground,marine)
  assert.equal(guide.race,'terran')
  assert.equal(guide.circle.center,marine)
  assert.equal(guide.circle.radius,64)
  assert.equal(guide.reach,boundary)
  assert.equal(guide.approach,false)
  assert.equal(sc2CastState(raven,'anti_armor_missile',frame,ground,marine).locked,true)
  marine.x++
  assert.equal(plan(raven,'anti_armor_missile',ground,marine).approach,true)
  assert.equal(plan(raven,'anti_armor_missile').circle,undefined)
  assert.equal(plan(raven,'anti_armor_missile',ground,{...marine,team:3}).circle,undefined)
})

test('visible action flags reject duplicate injections and already supplied depots',()=>{
  const at=actor('sc2_hive',{id:2,injecting:true})
  assert.equal(sc2CastState(actor('sc2_queen'),'spawn_larva',frame,ground,at).invalid,true)
  const depot=actor('sc2_supply_depot_lowered',{id:2,extraSupply:true})
  assert.equal(sc2CastState(actor('sc2_orbital_command'),'extra_supplies',frame,ground,depot).invalid,true)
})

test('point casts share body-aware reach with commands, while movement clamps its destination',()=>{
  for (const [kind,id,range] of [['sc2_queen','build_creep_tumor',320],['sc2_raven','auto_turret',96],
      ['sc2_ravager','corrosive_bile',288],['sc2_high_templar','psi_storm',288]]) {
    const caster=actor(kind)
    const reach=range+D[kind].r
    const edge={x:caster.x+reach,y:caster.y}
    assert.equal(plan(caster,id,null).reach,reach,id)
    assert.ok(inAbilityReach(caster,id,SC2_ABILITIES[id].range,edge),id)
    assert.ok(!inAbilityReach(caster,id,SC2_ABILITIES[id].range,{...edge,x:edge.x+.1}),id)
  }
  const liberator=plan(actor('sc2_liberator'),'liberator_ag_mode')
  assert.deepEqual(liberator.circle,{center:{x:588,y:300},radius:160,texture:'scLiberator'})
  assert.equal(liberator.approach,false)
  assert.deepEqual(plan(actor('sc2_stalker'),'blink').circle.center,{x:556,y:300})
  assert.deepEqual(plan(actor('sc2_adept'),'psionic_transfer').circle.center,{x:588,y:300})
  assert.deepEqual(plan(actor('sc2_battlecruiser'),'tactical_jump',{x:0,y:0}).circle.center,{x:60,y:60})
  assert.equal(plan(actor('sc2_creep_tumor'),'spread_creep_tumor',null).reach,340)
  assert.equal(plan(actor('sc2_swarm_host'),'spawn_locusts').reach,0)
})

test('Zealot Charge uses the 26–144 centre band, including enemy buildings but not flyers',()=>{
  const zealot=actor('sc2_zealot')
  const aim=plan(zealot,'charge_target',null)
  assert.equal(aim.reach,144)
  assert.equal(aim.rings[0].radius,26)
  for (const dist of [25,26,144,145]) {
    const target=actor('sc2_pylon',{id:2,x:zealot.x+dist,team:1})
    const state=sc2CastState(zealot,'charge_target',frame,ground,target)
    assert.equal(state.locked,dist>=26 && dist<=144)
    assert.equal(sc2CastState(zealot,'charge_target',frame,ground,{...target,flying:true}).invalid,true)
  }
})

test('Sentinel Missile accepts air targets, counts target radius only and marks splash on that unit',()=>{
  const mine=actor('sc2_widow_mine',{burrowed:true})
  const target=actor('sc2_medivac',{id:2,team:1,x:mine.x+160+D.sc2_medivac.r,flying:true})
  const aim=plan(mine,'sentinel_missile',ground,target)
  assert.equal(aim.reach,160+D.sc2_medivac.r)
  assert.equal(aim.circle.radius,56)
  assert.equal(aim.circle.center,target)
  assert.equal(aim.approach,false)
  assert.equal(plan(mine,'sentinel_missile',ground,{...target,x:target.x+1}).approach,true)
  assert.equal(plan(mine,'sentinel_missile',ground,{...target,kind:'sc2_bunker'}).circle,undefined)
})

test('Medivac may travel to a distant biological patient, including a flying Reaper',()=>{
  const medivac=actor('sc2_medivac')
  const patient=actor('sc2_reaper',{id:2,x:900,flying:true})
  assert.equal(plan(medivac,'medivac_heal',null).reach,144)
  assert.equal(sc2CastState(medivac,'medivac_heal',frame,ground,patient).locked,true)
  for (const patch of [{hp:100},{kind:'sc2_mutalisk'},{team:1},{kind:'sc2_siege_tank',flying:false}]) {
    assert.equal(sc2CastState(medivac,'medivac_heal',frame,ground,{...patient,...patch}).invalid,true)
  }
})

test('Baneling manual sap may chase structures. Automatic emergence depends on species',()=>{
  const baneling=actor('sc2_baneling')
  const building=actor('sc2_bunker',{id:2,team:1,x:1000})
  const manual=plan(baneling,'sap_structure',ground,building)
  assert.equal(manual.reach,0)
  assert.equal(manual.circle,undefined)
  assert.equal(sc2CastState(baneling,'sap_structure',frame,ground,building).locked,true)
  assert.equal(sc2CastState(baneling,'sap_structure',frame,ground,{...building,flying:true}).locked,false)
  const preview=plan(baneling,'sap_structure',null)
  assert.equal(preview.reach,172)
  assert.equal(preview.rings[0].center,baneling)
  assert.ok(Math.abs(preview.rings[0].radius-82.4)<1e-6)
  for (const [kind,radius] of [['sc2_baneling',32],['sc2_hydralisk',160],['sc2_queen',160],['sc2_roach',64]]) {
    const unit=actor(kind,{burrowed:true})
    assert.equal(sc2AbilityCaster([unit],'burrow_up',frame),unit)
    assert.equal(plan(unit,'burrow_up',null).reach,radius)
  }
  for (const [kind,id] of [['sc2_roach','burrow_down'],['sc2_immortal','immortal_barrier'],['sc2_carrier','build_interceptors']]) {
    const preview=plan(actor(kind),id,null)
    assert.equal(preview.reach,0)
    assert.equal(preview.circle,undefined)
  }
})
