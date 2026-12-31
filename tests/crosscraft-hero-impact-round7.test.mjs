import test from 'node:test'
import assert from 'node:assert/strict'
import {round7Spells} from './fixtures/crosscraft-round7-spells.mjs'
import {World} from '../src/domain/world.ts'
import {HZ} from '../src/domain/shared.ts'
import {talent} from '../src/domain/crosscraft/abilities.ts'
import {directImpact} from '../src/domain/crosscraft/combat-impact.ts'
import {deterministicUnitFloat} from '../src/domain/sc2-data/state.ts'

// Isolate the production hit resolver. The command/windup tests separately
// own the journey to the cast point. No fabricated view or damage callback.
function battle(){
  const seats=['wc_human','wc_undead'].map((race,team)=>({
    race,team,side:team,name:race,rules:'warcraft',kind:'human',slotIndex:1,aiProfile:'none',
  }))
  const w=new World('training','sc2','sc2','wc_human','wc_undead','04A',seats)
  const combat=w.heroes.combat
  const add=(kind,team=0,x=400,y=420)=>{
    const a=w.add(kind,team,{x,y})
    a.energy=a.maxEnergy
    return a
  }
  const cast=(a,id,b=a)=>combat.cast(a,id,talent(id)??round7Spells[id],{
    ids:[a.id],action:'ability',ability:'hero:cast:'+id,target:b.id,x:b.x,y:b.y,
  })
  const step=n=>{
    for(let i=0;i<n;i++){
      w.tick++
      combat.step()
    }
  }
  const spells=(id,phase)=>w.events.filter(f=>f.type==='spell' && f.spellId===id && f.phase===phase)
  return {w,add,combat,cast,step,spells}
}

test('StarCraft control durations are evaluated per target for both hero rosters',()=>{
  for(const [kind,id,ordinary] of [
    ['scx_hero_bastion','shockRound',2],['scx_hero_bastion','seismic',4],
    ['scx_hero_thorn','pin',5],['scx_hero_mind','spores',5],
    ['scx_hero_ram','charge',2],['scx_hero_vow','lunge',2],['scx_hero_flicker','collapse',4],
  ]){
    for(const victim of ['wc3_ogru','wc3_Hpal','scx_hero_marshal']){
      const {combat,cast,add,step}=battle()
      const source=add(kind),target=add(victim,1,470)
      assert.ok(cast(source,id,target),id+' '+victim)
      const active=()=>id==='pin'?target.speedBonus===0:id==='spores'?combat.silenced(target):combat.stunned(target)
      const ticks=HZ*ordinary/(target.hero?2:1)
      step(ticks-1)
      assert.equal(active(),true,id+' ended early on '+victim)
      step(1)
      assert.equal(active(),false,id+' persisted on '+victim)
    }
  }
})

test('one cast may apply different stun and slow clocks to heroes, soldiers and massive targets',()=>{
  for(const [source,id,normal,hero] of [
    ['wc3_Hmkg','AHtc',5,3],['scx_hero_marshal','burst',3,1.5],['scx_hero_ram','stampede',6,3],
  ]){
    const {cast,add}=battle()
    const a=add(source),soldier=add('wc3_ogru',1,452),paladin=add('wc3_Hpal',1,484)
    assert.ok(cast(a,id,soldier),id)
    assert.equal(soldier.slowTicks,HZ*normal)
    assert.equal(paladin.slowTicks,HZ*hero)
  }
  const {cast,add,combat,step}=battle()
  const source=add('wc3_Otch'),soldier=add('wc3_ogru',1,464)
  const hero=add('scx_hero_marshal',1,426,386),massive=add('sc2_ultralisk',1,446,477)
  assert.ok(cast(source,'AOws'))
  assert.equal(combat.stunned(massive),false)
  assert.ok(massive.slowTicks>0)
  step(HZ*2)
  assert.equal(combat.stunned(hero),false)
  assert.equal(combat.stunned(soldier),true)
  step(HZ)
  assert.equal(combat.stunned(soldier),false)
})

test('leech receives only actual life behind barriers, shields, earlier damage, hero resistance and overkill',()=>{
  for(const [kind,life,shield,barrier,before,gain] of [
    ['sc2_zealot',180,80,30,0,0],
    ['sc2_zealot',180,60,20,0,30],
    ['sc2_zealot',50,90,0,70,50],
    ['wc3_Hpal',200,0,0,0,77],
    ['wc3_ogru',22,0,0,17,5],
  ]){
    const {cast,add}=battle()
    const mind=add('scx_hero_mind'),target=add(kind,1,510)
    mind.hp-=200
    const hp=mind.hp
    target.hp=life
    target.shields=shield
    if(before)target.accumulateDamage(before,'impact')
    if(barrier) {
      target.barrierHp=barrier
      target.barrierTicks=HZ
    }
    assert.ok(cast(mind,'leech',target))
    assert.ok(Math.abs(mind.hp-hp-gain)<1e-6,kind+' gained '+(mind.hp-hp))
    if(target.damage>=life+shield){
      const other=add('scx_hero_mind',0,430)
      other.hp-=100
      const mana=other.energy
      assert.equal(cast(other,'leech',target),false)
      assert.equal(other.energy,mana)
      assert.equal(other.hp,other.maxHp-100)
    }
  }
})

test('anti-magic shell is shared by leech, High Templar Feedback and subsequent storm pulses',()=>{
  const {w,add,cast}=battle()
  const mind=add('scx_hero_mind'),target=add('wc3_ogru',1,500)
  const support=add('wc3_uban',1,525),templar=add('sc2_high_templar')
  mind.hp-=180
  assert.ok(cast(support,'Aam2',target))
  assert.ok(cast(mind,'leech',target))
  assert.equal(mind.hp,mind.maxHp-180)
  assert.equal(target.damage,0)
  directImpact(w,templar,target,80,'impact','electrocute')
  const storm={team:0,kind:'psi_storm',x:500,y:420}
  directImpact(w,storm,target,230,'explosive','electrocute')
  assert.equal(target.damage,0)
  directImpact(w,storm,target,7,'explosive','electrocute')
  assert.equal(target.damage,7)
})

test('Drain Life counts only the unshielded portion of successive damage and breaks on lost vision',()=>{
  const {add,combat,cast,step,spells}=battle()
  const ranger=add('wc3_Nbrn'),control=add('wc3_Nbrn',0,340)
  ranger.hp-=150
  control.hp-=150
  const target=add('sc2_zealot',1,520)
  target.shields=40
  assert.ok(cast(ranger,'ANdr',target))
  step(HZ)
  assert.equal(target.damage,30)
  assert.equal(ranger.hp,control.hp)
  step(HZ)
  assert.equal(target.damage,60)
  assert.ok(Math.abs((ranger.hp-control.hp)-20)<1e-6)
  target.cloaked=true
  step(HZ)
  assert.equal(target.damage,60)
  assert.equal(combat.channeling(ranger),false)
  const ends=spells('ANdr','end')
  assert.equal(ends.length,1)
  assert.equal(ends[0].targetId,undefined)
  assert.equal(ends[0].tx,ranger.x)
})

test('Vampiric Aura excludes shield damage and damage exceeding remaining life',()=>{
  const {add,w,combat,step}=battle()
  const dread=add('wc3_Udre'),grunt=add('wc3_ogru',0,440),target=add('sc2_zealot',1,480)
  w.heroes.issue({ids:[dread.id],action:'ability',ability:'hero:learn:AUav'},0)
  step(HZ)
  grunt.hp-=100
  const before=grunt.hp
  target.hp=20
  target.shields=60
  target.accumulateDamage(50,'impact')
  combat.onHit(grunt,target,50,'normal',true)
  assert.equal(grunt.hp,before)
  target.accumulateDamage(80,'impact')
  combat.onHit(grunt,target,80,'normal',true)
  assert.equal(grunt.hp,before+4)
})

test('curse misses do not spend an anti-magic shell or erase earlier damage in the same tick',()=>{
  const {w,add,cast,combat}=battle()
  const caster=add('wc3_uban',1,470),striker=add('wc3_hmpr'),victim=add('wc3_ogru',1,505)
  assert.ok(cast(caster,'Acrs',striker))
  assert.ok(cast(caster,'Aam2',victim))
  const tick=Array.from({length:128},(_,i)=>i).find(i=>deterministicUnitFloat(i,striker.id,victim.id)<.33)
  assert.notEqual(tick,undefined)
  w.tick=tick
  victim.accumulateDamage(13,'impact')
  victim.accumulateDamage(50,'impact')
  combat.onHit(striker,victim,50,'magic',false)
  assert.equal(victim.damage,13)
  assert.equal(combat.absorbSpell(victim,420),0)
})

test('a dispel releases air shackles and cannot cancel separate immunity when grounding a cyclone',()=>{
  const {add,cast,combat,step,spells}=battle()
  const hawk=add('wc3_hdhw'),air=add('sc2_mutalisk',1,525),priest=add('wc3_hmpr',1,555)
  assert.ok(cast(hawk,'Amls',air))
  assert.ok(combat.stunned(air) && combat.channeling(hawk))
  assert.ok(cast(priest,'Adis',air))
  assert.ok(!combat.stunned(air) && !combat.channeling(hawk))
  step(HZ)
  assert.equal(air.damage,0)
  assert.equal(spells('Amls','end').length,1)
  const druid=add('wc3_edot'),ground=add('wc3_ogru',1,510,370)
  assert.ok(cast(druid,'Acyc',ground))
  assert.ok(ground.flying && ground.invulnerable)
  combat.immunity(ground,3)
  assert.ok(cast(add('wc3_hmpr',1,550,390),'Adis',ground))
  assert.ok(!ground.flying && ground.invulnerable && !combat.stunned(ground))
  step(3*HZ)
  assert.equal(ground.invulnerable,false)
})

test('dispelling Polymorph keeps the short grace period but does not immunize the entire remaining minute',()=>{
  const {add,cast,step,combat}=battle()
  const target=add('wc3_ogru',1,510)
  const sorceress=add('wc3_hsor')
  assert.ok(cast(sorceress,'Aply',target))
  assert.ok(combat.stunned(target))
  assert.ok(cast(add('wc3_hmpr',1,530),'Adis',target))
  assert.ok(!combat.stunned(target))
  const shadow=add('wc3_Oshd')
  const before=shadow.energy
  assert.equal(cast(shadow,'AOhx',target),false)
  assert.equal(shadow.energy,before)
  step(HZ)
  assert.ok(cast(shadow,'AOhx',target))
  assert.ok(combat.stunned(target))
})

test('conversion terminates enemy drain and healing over time from the former team',()=>{
  const {add,cast,step,combat}=battle()
  add('wc3_htow',0,760)
  add('wc3_hhou',0,850)
  const ranger=add('wc3_Nbrn'),mind=add('scx_hero_mind',0,430)
  const target=add('wc3_ogru',1,525),druid=add('wc3_edoc',1,555)
  target.hp-=200
  assert.ok(cast(druid,'Arej',target))
  assert.ok(cast(ranger,'ANdr',target))
  assert.ok(cast(mind,'hiveMind',target))
  assert.equal(target.team,0)
  assert.equal(combat.channeling(ranger),false)
  const hp=target.hp
  step(2*HZ)
  assert.equal(target.hp,hp)
  assert.equal(target.damage,0)
})

test('a morph that invalidates a host interrupts Possession before the owner switch',()=>{
  const {add,cast,step,combat}=battle()
  add('wc3_unpl',0,740)
  const banshee=add('wc3_uban'),ling=add('sc2_zergling',1,474)
  assert.ok(cast(banshee,'Aps2',ling))
  assert.ok(combat.stunned(ling))
  ling.morphTarget='sc2_baneling'
  step(1)
  assert.ok(!combat.channeling(banshee) && !combat.stunned(ling))
  assert.equal(ling.team,1)
  assert.equal(banshee.damage,0)
})

test('Chain Lightning, Healing Wave and Arc emit one hit per actual jump, with no excess visual target',()=>{
  for(const [kind,id,limit] of [['wc3_Ofar','AOcl',4],['wc3_Oshd','AOhw',3],['scx_hero_oracle','arc',4]]){
    const {w,add,cast,spells}=battle()
    const healer=id==='AOhw'
    const source=add(kind)
    // Arc was retired with the former Oracle. Keep the historical
    // four-target hit test isolated from the live Tassadar skill slots.
    if(id==='arc'){
      assert.equal(talent(id),undefined)
      w.heroes.heroes.get(source.id).ranks.set(id,1)
    }else w.heroes.issue({ids:[source.id],action:'ability',ability:'hero:learn:'+id},0)
    const line=Array.from({length:limit+2},(_,i)=>add('wc3_ogru',healer?0:1,462+i*43))
    for(const u of line)u.hp-=180
    const immune=add(healer?'sc2_siege_tank':'wc3_hspt',healer?0:1,467,441)
    immune.hp-=50
    const originalHP=immune.hp
    assert.ok(cast(source,id,line[0]))
    assert.deepEqual(spells(id,'hit').map(e=>e.targetId),line.slice(1,limit).map(a=>a.id))
    assert.equal(immune.hp,originalHP)
    assert.equal(immune.damage,0)
    for(const [i,u] of line.entries()){
      assert.equal(healer ? u.hp>u.maxHp-180 : u.damage>0,i<limit,id+' at '+i)
    }
  }
})
