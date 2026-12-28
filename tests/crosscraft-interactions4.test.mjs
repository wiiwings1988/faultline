import test from 'node:test'
import {advanceRelease} from '../scripts/wc3-release.mjs'
import assert from 'node:assert/strict'
import {Sim} from '../src/domain/sim.ts'
import {HZ,matchesAbilityProfile} from '../src/domain/shared.ts'

// Two actual sides with distinct allied seats. Seed local encounters on the
// normal coastal map. No fabricated player frames or manual death callbacks.
function arena(rules='warcraft',races=['wc_human','wc_undead','zerg','protoss']) {
  const seats = races.map((race,i)=>({
    team:[0,1,3,6][i],side:i%2,race,rules,kind:'human',name:race,aiProfile:'none',slotIndex:1+(i>>1),
  }))
  const sim = new Sim('sc2','coastal','sc2',races[0],races[1],'none',undefined,seats,'legacy',22)
  const w = sim.world
  const add = (kind,x=510,y=460,team=0) => w.add(kind,team,{x,y})
  const order = (a,action,fields) => sim.command({action,ids:[a.id],...fields},a.team)
  const cast = (a,ability,t={}) => order(a,'ability',{ability,x:t.x,y:t.y,target:t.id})
  const learn = (a,id) => cast(a,'hero:learn:'+id)
  // Isolate spell and targeting checks from normal attack damage. The existing
  // full Sim steps below still resolve each hit, casualty and passenger.
  const wc = (a,id,t) => {
    cast(a,'hero:cast:'+id,t)
    advanceRelease(w,a,id)
  }
  const step = n => {for(let i=0;i<n;i++) sim.step()}
  const frame = () => sim.frame(0,{preserveEvents:true})
  const snapshot = a => frame().entities.find(e=>e.id===a.id)
  const spells = id => frame().fx.filter(e=>e.type==='spell' && e.spellId===id)
  return {w,add,order,cast,learn,wc,step,frame,snapshot,spells}
}

for (const rules of ['warcraft','starcraft']) {
  test(rules+' / triage across seats, a missing shield is not a wound',()=>{
    const {w,add,cast,wc,snapshot,spells} = arena(rules)
    const priest = add('wc3_hmpr')
    const patient = add('sc2_zealot',575,460,3)
    const machine = add('sc2_siege_tank',555,425,3)
    const queen = add('sc2_queen',590,410,3)
    const footman = add('wc3_hfoo',590,550)
    const engine = add('wc3_hmtt',515,535)
    const enemy = add('wc3_ugho',568,540,1)
    w.refresh()
    for (const b of [machine,footman,engine,enemy]) b.hp-=Math.min(150,b.maxHp-1)
    patient.shields=0
    queen.energy=150
    const mana = priest.energy
    assert.equal(matchesAbilityProfile(snapshot(priest),snapshot(machine),'Ahea',true),false)
    wc(priest,'Ahea',machine)
    wc(priest,'Ahea',patient)
    wc(priest,'Ahea',enemy)
    assert.equal(priest.energy,mana)
    assert.equal(spells('Ahea').length,0)
    patient.hp-=30
    wc(priest,'Ahea',patient)
    assert.equal(patient.hp,patient.maxHp - 30 + (rules === 'starcraft' ? 8.75 : 25))
    assert.equal(patient.shields,0)
    assert.equal(priest.energy,mana-5)
    cast(queen,'transfusion',engine)
    cast(queen,'transfusion',enemy)
    assert.equal(queen.energy,150)
    cast(queen,'transfusion',footman)
    assert.equal(footman.hp,footman.maxHp)
    assert.equal(queen.energy,100)
  })

  test(rules+' / a Medivac heals a Warcraft ally on a different seat but ignores siege engines',()=>{
    const {w,add,step} = arena(rules,['terran','zerg','wc_human','wc_orc'])
    const ship = add('sc2_medivac')
    const soldier = add('wc3_hfoo',570,455,3)
    const machine = add('wc3_hmtt',590,405,3)
    soldier.hp-=60
    machine.hp-=100
    const mana = ship.energy
    w.refresh()
    step(HZ)
    assert.ok(ship.energy<mana)
    assert.ok(soldier.hp>soldier.maxHp-48)
    assert.equal(machine.hp,machine.maxHp-100)
  })

  test(rules+' / Snipe enforces hostility, biological target, detection and range before charging',()=>{
    const {w,add,cast,snapshot} = arena(rules,['terran','wc_undead','wc_human','protoss'])
    const ghost = add('sc2_ghost')
    const friend = add('wc3_hfoo',570,420,3)
    const invisible = add('wc3_ushd',555,460,1)
    const mech = add('wc3_umtw',600,460,1)
    const far = add('wc3_ugho',910,450,1)
    const near = add('wc3_ugho',635,415,1)
    add('wc3_hfoo',885,490,3)
    w.refresh()
    const mana = ghost.energy
    assert.equal(snapshot(invisible),undefined)
    assert.ok(snapshot(far))
    for (const target of [friend,invisible,mech,far]) {
      cast(ghost,'snipe',target)
      assert.equal(target.damage,0)
      assert.equal(ghost.energy,mana)
    }
    cast(ghost,'snipe',near)
    assert.ok(near.damage>0)
    assert.equal(ghost.energy,mana-50)
  })

  test(rules+' / EMP skips allied seats, while enemy spell immunity blocks Feedback',()=>{
    const {w,add,cast} = arena(rules,['terran','wc_undead','protoss','wc_human'])
    const ghost = add('sc2_ghost')
    const ally = add('sc2_high_templar',605,465,3)
    const foe = add('wc3_unec',612,437,1)
    const immune = add('wc3_hspt',631,460,6)
    w.refresh()
    const start = ally.energy
    cast(ally,'feedback',immune)
    assert.equal(ally.energy,start)
    assert.equal(immune.damage,0)
    const enemyMana = foe.energy
    assert.ok(enemyMana>0)
    cast(ghost,'emp_round',foe)
    assert.equal(ally.energy,start)
    assert.equal(ally.shields,ally.maxShields)
    assert.equal(foe.energy,0)
    assert.equal(immune.energy,0)
  })

  test(rules+' / Web ends an air-only channel, roots a Mutalisk and allied dispel restores flight',()=>{
    const {w,add,order,wc,step,spells,snapshot} = arena(rules,['wc_human','zerg','wc_undead','wc_human'])
    const hawk = add('wc3_hdhw')
    const spider = add('wc3_ucry',480,492,3)
    const ground = add('sc2_hydralisk',642,505,1)
    const air = add('sc2_mutalisk',620,470,1)
    w.upgrades[3].add('Ruwb')
    w.upgrades[6].add('Rhpt')
    const priest = add('wc3_hmpr',696,463,6)
    // This scenario orders Web *after* the air channel begins. Prevent
    // the automatic scan from webbing the flyer during the hawk's windup.
    order(spider,'ability',{ability:'hero:auto:Aweb'})
    w.refresh()
    assert.equal(matchesAbilityProfile(snapshot(spider),snapshot(ground),'Aweb',false),false)
    wc(spider,'Aweb',ground)
    assert.equal(spells('Aweb').length,0)
    wc(hawk,'Amls',air)
    assert.ok(w.heroes.casting(hawk))
    wc(spider,'Aweb',air)
    assert.equal(snapshot(air).heroView?.netted,'Aweb')
    assert.equal(air.flying,false)
    const origin=[air.x,air.y]
    order(air,'move',{x:810,y:435})
    step(4)
    assert.equal(w.heroes.casting(hawk),false)
    assert.equal(w.heroes.stunned(air),false)
    assert.deepEqual(spells('Amls').map(e=>e.phase),['cast','end'])
    assert.deepEqual([air.x,air.y],origin)
    wc(priest,'Adis',air)
    assert.equal(snapshot(air).heroView?.netted,undefined)
    assert.equal(air.flying,true)
    assert.ok(air.speedBonus>0)
  })

  test(rules+' / natural Zerg casualties can be raised once, grounded flyers and temporary summons cannot',()=>{
    const {w,add,wc,cast,step,frame} = arena(rules,['wc_undead','zerg','terran','wc_orc'])
    const necro = add('wc3_unec',450,460)
    const other = add('wc3_unec',455,505)
    const spider = add('wc3_ucry',500,505)
    const ling = add('sc2_zergling',580,460,1)
    const flyer = add('sc2_mutalisk',585,520,1)
    const ghosts = Array.from({length:4},(_,i)=>add('sc2_ghost',510,390+i*37,3))
    w.upgrades[0].add('Ruwb')
    w.refresh()
    wc(spider,'Aweb',flyer)
    assert.equal(flyer.flying,false)
    cast(ghosts[0],'snipe',ling)
    for (const g of ghosts.slice(1)) cast(g,'snipe',flyer)
    step(1)
    assert.ok(ling.hp<=0 && flyer.hp<=0)
    assert.deepEqual(frame().corpses.map(c=>c.id),[ling.id])
    const mana = other.energy
    wc(necro,'Arai',ling)
    wc(other,'Arai',ling)
    assert.equal(other.energy,mana)
    assert.equal(frame().corpses,undefined)
    assert.equal(w.heroes.corpsesFor(0).length,0)
    const skeletons = w.actors.filter(a=>a.kind==='wc3_uske')
    assert.equal(skeletons.length,2)
    assert.ok(skeletons.every(a=>a.timedLifeMax>0))
    const priest = add('wc3_hmpr',622,444,1)
    w.upgrades[1].add('Rhpt')
    w.refresh()
    wc(priest,'Adis',ling)
    step(1)
    assert.ok(skeletons.every(a=>a.hp<=0))
    assert.equal(frame().corpses,undefined)
    assert.equal(w.heroes.corpsesFor(0).length,0)
  })

  test(rules+' / Control Magic takes an actual summoned Locust without resetting its lifespan',()=>{
    const {w,add,cast,wc,step} = arena(rules,['wc_human','zerg','protoss','wc_orc'])
    const breaker = add('wc3_hspt',500,440)
    const host = add('sc2_swarm_host',622,450,1)
    w.upgrades[0].add('Rhss')
    w.refresh()
    cast(host,'spawn_locusts',breaker)
    const loc = w.actors.filter(a=>a.kind==='sc2_locust')
    assert.equal(loc.length,2)
    const energy = breaker.energy
    wc(breaker,'Acmg',host)
    assert.equal(breaker.energy,energy)
    const life = loc[0].timedLifeTicks
    wc(breaker,'Acmg',loc[0])
    assert.equal(loc[0].team,0)
    assert.equal(loc[1].team,1)
    assert.equal(breaker.energy,energy-Math.max(25,Math.ceil(loc[0].hp*.45)))
    step(1)
    assert.equal(loc[0].timedLifeTicks,life-1)
  })
}

test('Holy Light, Death Coil and StarCraft field medicine observe allegiance and living type across seats',()=>{
  const {w,add,wc,learn,snapshot} = arena('warcraft',['wc_human','wc_undead','terran','zerg'])
  const paladin = add('wc3_Hpal')
  const knight = add('wc3_Udea',505,412)
  const marshal = add('scx_hero_marshal',510,512,3)
  const living = add('sc2_marine',582,433,3)
  const undead = add('wc3_ugho',602,468,3)
  const vehicle = add('wc3_umtw',598,511)
  const enemy = add('wc3_ugho',651,431,1)
  w.refresh()
  // The kit can tick between the two cast points. Leave a wound after
  // that pulse, and start the knight at full mana across the regen tick.
  for (const b of [living,undead,vehicle]) b.hp-=80
  knight.energy=knight.maxEnergy
  learn(paladin,'AHhb')
  learn(knight,'AUdc')
  learn(marshal,'fieldKit')
  const mana = [paladin.energy,knight.energy,marshal.energy]
  assert.equal(matchesAbilityProfile(snapshot(knight),snapshot(living),'AUdc',true),false)
  assert.equal(matchesAbilityProfile(snapshot(paladin),snapshot(undead),'AHhb',true),false)
  assert.equal(matchesAbilityProfile(snapshot(paladin),snapshot(enemy),'AHhb',false),true)
  wc(paladin,'AHhb',undead)
  wc(knight,'AUdc',living)
  wc(knight,'AUdc',enemy)
  wc(marshal,'fieldKit',vehicle)
  assert.deepEqual([paladin.energy,knight.energy,marshal.energy],mana)
  wc(marshal,'fieldKit',undead)
  assert.equal(marshal.energy,mana[2]-55)
  wc(paladin,'AHhb',living)
  wc(knight,'AUdc',undead)
  assert.ok(knight.abilityCds.has('hero:cast:AUdc'))
  assert.equal(living.hp,living.maxHp)
  assert.equal(undead.hp,undead.maxHp)
})

test('Chain Lightning skips tanks and allies, bounces through an opposing seat and resolves shields first',()=>{
  const {w,add,learn,wc,spells,step} = arena('warcraft',['wc_orc','terran','zerg','protoss'])
  const hero = add('wc3_Ofar')
  const one = add('sc2_marine',570,455,1)
  const tank = add('sc2_siege_tank',590,475,1)
  const ally = add('sc2_zergling',597,412,3)
  const two = add('sc2_zealot',650,455,6)
  const three = add('wc3_hfoo',725,455,1)
  const distant = add('wc3_hfoo',954,455,1)
  hero.energy = hero.maxEnergy
  w.refresh()
  learn(hero,'AOcl')
  wc(hero,'AOcl',one)
  assert.deepEqual([one.damage,two.damage,three.damage].map(n=>Math.round(n*100)),[8500,7650,6885])
  assert.deepEqual([tank.damage,ally.damage,distant.damage],[0,0,0])
  assert.deepEqual(spells('AOcl').filter(e=>e.phase==='hit').map(e=>e.targetId),[two.id,three.id])
  const before = two.shields
  step(1)
  assert.equal(two.hp,two.maxHp)
  assert.equal(two.shields,before-76.5)
})

test('automatic slow bypasses an immune unit instead of losing the whole target scan',()=>{
  const {w,add,cast,step,spells} = arena()
  const sorceress = add('wc3_hsor')
  const front = add('wc3_hspt',563,460,1)
  const next = add('sc2_mutalisk',648,460,6)
  w.refresh()
  cast(front,'hero:auto:Asps')
  step(HZ/2+9) // scan plus 0.45 s Sorceress cast point
  assert.equal(front.slowTicks,0)
  assert.ok(next.slowTicks>0)
  assert.equal(spells('Aslo')[0].shooterId,sorceress.id)
  assert.equal(spells('Aslo')[0].targetId,next.id)
})

test('a Warcraft enemy hero and a StarCraft enemy hero both reject non-hero polymorph',()=>{
  const {w,add,wc,spells} = arena()
  w.upgrades[0].add('Rhst').add('Rhst_2')
  const caster = add('wc3_hsor')
  const dk = add('wc3_Udea',618,463,1)
  const vow = add('scx_hero_vow',623,420,6)
  const normal = add('sc2_zealot',632,490,6)
  w.refresh()
  assert.ok(caster.energy>=200)
  wc(caster,'Aply',dk)
  wc(caster,'Aply',vow)
  assert.equal(spells('Aply').length,0)
  wc(caster,'Aply',normal)
  assert.equal(spells('Aply')[0].targetId,normal.id)
  assert.equal(w.heroes.stunned(normal),true)
  assert.equal(w.heroes.stunned(dk),false)
  assert.equal(w.heroes.stunned(vow),false)
})
