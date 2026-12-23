import test from 'node:test'
import assert from 'node:assert/strict'
import {World} from '../src/domain/world.ts'
import {Observer} from '../src/domain/observer.ts'
import {Movement} from '../src/domain/movement.ts'
import {Sc2Engine} from '../src/domain/sc2-economy.ts'
import {canMedicHeal, gmAllowsUpgrade, HZ} from '../src/domain/shared.ts'
import {isRangedAttacker, isMeleeAttacker, maxWeaponRangeWorld} from '../src/domain/sc2-ai/config.ts'
import {MIRROR_ARMOR_CHANCE,sc2ResearchList} from '../src/units/sc2-terran.ts'
import {MISSILE_PODS} from '../src/units/missile-pods.ts'
import {deterministicUnitFloat} from '../src/domain/sc2-data/state.ts'

// Keep the target stationary and inspect accumulated damage before resolve.
function encounter({roster='custom', kind='sc2_marine', distance=184, shooterTeam=0, targetTeam=1, kit}={}) {
  const world=new World('training','sc2',roster,'terran','terran',kit)
  const shooter=world.add('sc2_marauder',shooterTeam,{x:640,y:640})
  const target=world.add(kind,targetTeam,{x:640+distance,y:640})
  const observer=new Observer()
  const order=command=>{
    shooter.finish(true)
    shooter.enqueue(command)
  }
  shooter.angle=shooter.hullAngle=0
  order({action:'attack',target:target.id})
  const frame=()=>{
    const {entities,fx}=observer.frame(world,0)
    return {tick:world.tick,view:entities.find(e=>e.id===shooter.id),victim:entities.find(e=>e.id===target.id),
      shots:fx.filter(f=>f.type==='shot'),hits:fx.filter(f=>f.type==='hit'),fx}
  }
  const step=(host=null)=>{
    world.tick++
    shooter.moving=false
    shooter.flash=Math.max(0,shooter.flash-1)
    world.sc2Data.stepEffects()
    if (shooter.hp>0) {
      if(host)world.sc2Data.stepGarrisoned(shooter,host)
      else world.sc2Data.stepActor(shooter)
    }
    return frame()
  }
  return {world,shooter,target,frame,order,step}
}

test('04A opens once, fires distinct tubes and stays open between continuous volleys',()=>{
  const {shooter,target,step,frame}=encounter()
  assert.equal(frame().view.podOpen,0)
  assert(isRangedAttacker(shooter))
  assert(!isMeleeAttacker(shooter))
  assert.equal(maxWeaponRangeWorld(shooter),192)
  const launches=[],arrivals=[]
  const coverage=[undefined,145,237,329,421,513,605,630]
  for(let tick=1;tick<=110;tick++){
    const {view,victim,shots,hits}=step()
    assert.equal(view.podOpen,Math.min(1,(tick-1)/8))
    assert.equal(view.podTargetId,target.id)
    assert.equal(view.anvil,undefined)
    assert.equal(view.mirrorArmor,undefined)
    assert.equal(view.marauderWalkRate,1)
    for(const s of shots) {
      assert.equal(s.shooterId,shooter.id)
      assert.equal(s.podTargetId,target.id)
      assert.equal(s.weaponEffect,'PunisherGrenadesLaunchSet')
      assert.equal(s.podAdjacency,true)
      assert.equal(s.podFlight,.4)
      assert.equal(s.podSide,launches.length%2?'right':'left')
      assert.equal(s.podCell,Math.floor(launches.length/2)%4)
      launches.push(tick)
    }
    for(const hit of hits){
      assert.equal(hit.subject.id,target.id)
      arrivals.push(tick)
    }
    // Two unmodified pairs break armour. The following rounds gain one
    // point each from negative life armour, including after the cap.
    const n=arrivals.length
    assert.equal(target.damage,n*5+Math.max(0,n-4))
    assert.equal(victim.mirrorCoverage,coverage[Math.min(n,7)])
    assert.equal(victim.mirrorBroken,n>=4?true:undefined)
    assert.equal(victim.armor,n>=4?-1:0)
  }
  assert.deepEqual(launches,[9,12,31,34,52,55,74,77,95,98])
  assert.deepEqual(arrivals,launches.map(t=>t+8))
  assert.equal(target.slowTicks,0)
})

test('04A focused pairs share one break, without boosting later missiles or rifles in the same tick',()=>{
  const {world,shooter,target,frame}=encounter({kind:'sc2_marauder'})
  const squad=[shooter]
  for(const y of [602,678]){
    const unit=world.add('sc2_marauder',0,{x:640,y})
    unit.angle=unit.hullAngle=Math.atan2(target.y-y,target.x-unit.x)
    unit.enqueue({action:'attack',target:target.id})
    squad.push(unit)
  }
  const rifle=world.add('sc2_marine',0,{x:690,y:650})
  const fire=()=>world.sc2Data.effects.executeEffect('GuassRifle',rifle,target,'impact',0,'GuassRifle')
  const impacts=[]
  for(let i=1;i<=20;i++){
    world.tick++
    world.sc2Data.stepEffects()
    for(const unit of squad)world.sc2Data.stepActor(unit)
    const {hits,victim}=frame()
    if(hits.length)impacts.push([i,hits.length,target.damage,victim.mirrorCoverage,victim.armor])
  }
  assert.deepEqual(impacts,[[17,3,27,329,1],[20,3,54,605,0]])
  assert.equal(frame().victim.mirrorBroken,true)
  assert.equal(world.sc2Data.armorOf(target,'damage'),1)
  fire()
  assert.equal(target.damage,59)
  world.tick++
  fire()
  assert.equal(target.damage,65)
  assert.equal(frame().victim.mirrorCoverage,605)
})

test('04A holds the last real hit for 2s, then recovers armour during the 2.8s fade even out of sight',()=>{
  const {world,shooter,target,frame,step}=encounter()
  for(let i=0;i<42;i++)step()
  const last=world.tick
  assert.equal(target.damage,20)
  assert.equal(world.sc2Data.armorOf(target),-1)
  assert.equal(world.sc2Data.armorOf(target,'damage'),0)
  shooter.finish(true)
  const after=ticks=>{
    world.tick=last+ticks
    return frame().victim
  }
  assert.equal(after(1).mirrorBroken,true)
  assert.equal(world.sc2Data.armorOf(target,'damage'),-1)
  target.armorDebuffTicks=1
  const stronger=after(2)
  assert.equal(stronger.mirrorCoverage,421)
  assert.equal(stronger.mirrorBroken,undefined)
  assert.equal(stronger.armor,-3)
  assert.equal(world.sc2Data.armorOf(target,'damage'),-3)
  target.armorDebuffTicks=0
  assert.equal(after(3).armor,-1)

  // A blocked rocket cannot top up the effect or restart its timer.
  target.barrierTicks=1
  target.barrierHp=100
  world.sc2Data.effects.executeEffect('PunisherGrenadesSet',shooter,target,'explosive',0,
    'PunisherGrenadesLaunchSet',{style:'grenade',podAdjacency:true})
  assert.equal(target.damage,20)
  assert.equal(frame().hits[0].style,'adjacency-blocked')
  assert.equal(after(40).mirrorCoverage,421)
  const above=after(47)
  assert.equal(above.mirrorCoverage,403)
  assert.equal(above.armor,-1)
  target.cloaked=true
  assert.equal(after(48),undefined)
  target.cloaked=false
  const below=frame().victim
  assert.equal(below.mirrorCoverage,398)
  assert.equal(below.mirrorBroken,undefined)
  assert.equal(below.armor,0)
  assert.equal(world.sc2Data.armorOf(target,'damage'),0)
  assert.equal(after(68).mirrorCoverage,211)
  assert.equal(after(82).mirrorCoverage,66)
  assert.equal(after(96).mirrorCoverage,undefined)
})

test('exactly 400 per mille still breaks armour on the last qualifying tick',()=>{
  const {world,target,order,frame,step}=encounter()
  for(let i=0;i<52;i++)step()
  order({action:'move',x:520,y:640}) // the fifth round is in flight, cancel the sixth
  for(let i=0;i<8;i++)step()
  assert.equal(frame().victim.mirrorCoverage,513)
  world.tick+=2*HZ+17
  const {victim}=frame()
  assert.equal(victim.mirrorCoverage,400)
  assert.equal(victim.mirrorBroken,true)
  assert.equal(world.sc2Data.armorOf(target,'damage'),-1)
  world.tick++
  assert.equal(frame().victim.mirrorBroken,undefined)
  assert.equal(world.sc2Data.armorOf(target,'damage'),0)
})

test('04A reduces life armour without modifying shield armour',()=>{
  const {world,target,step,frame}=encounter({kind:'sc2_stalker'})
  world.sc2Data.applyUpgrade(1,'protoss_shields_1')
  assert.equal(world.sc2Data.teamCatalogs[1].unitShieldArmor('Stalker'),1)
  for(let i=0;i<42;i++)step()
  assert.equal(target.damage,36)
  assert.equal(frame().victim.mirrorCoverage,421)
  assert.equal(frame().victim.armor,0)
  const marine=world.add('sc2_marine',0,{x:690,y:650})
  const fire=()=>world.sc2Data.effects.executeEffect('GuassRifle',marine,target,'impact',0,'GuassRifle')
  world.tick++
  fire()
  assert.equal(target.damage,41)
  target.shields=0
  fire()
  assert.equal(target.damage,47)
})

test('04A immediately obeys move, keeps the launched missile and waits 1.5 seconds before retracting',()=>{
  const {target,shooter,order,step,frame}=encounter()
  for(let i=0;i<9;i++)step()
  order({action:'move',x:520,y:640})
  const start=shooter.x
  for(let i=1;i<=40;i++){
    const {view,shots}=step()
    if(i===1)assert(shooter.x<start)
    assert.equal(shots.length,0)
    assert.equal(view.podTargetId,undefined)
    assert(Math.abs(view.podOpen-(i<=30?1:(40-i)/10))<1e-6)
    assert.equal(frame().view.podOpen,view.podOpen,'a repeated snapshot cannot advance the hinges')
  }
  assert.equal(target.damage,5)
})

test('04A repeated focus-fire keeps the pending round but a genuine redirect consumes the pair',()=>{
  for(const change of ['repeat','queue','redirect','move','stop']){
    const {world,shooter,target,step}=encounter()
    const engine=new Sc2Engine(world,new Movement(world))
    const issue=command=>engine.issue({...command,ids:[shooter.id]},0)
    const focus=()=>issue({action:'attack',target:target.id})
    const next=world.add('sc2_marine',1,{x:810,y:686})
    for(let i=1;i<9;i++)step()
    assert.deepEqual(step().shots.map(s=>s.podSide),['left'])
    if(change==='queue')issue({action:'move',x:360,y:640,append:true})
    if(change==='redirect')issue({action:'attack',target:next.id})
    if(change==='move')issue({action:'move',x:360,y:640})
    if(change==='stop')issue({action:'stop'})
    const fired=[]
    for(let tick=10;tick<=20;tick++){
      // Even when another order is overridden within the same tick, a
      // previously cancelled right-hand launch cannot be resurrected.
      if(change!=='queue' && tick<=12)focus()
      const {shots,view}=step()
      assert.equal(view.podOpen,1)
      for(const s of shots)fired.push([tick,s.podSide,s.podTargetId])
    }
    const retained=change==='repeat'||change==='queue'
    assert.deepEqual(fired,retained?[[12,'right',target.id]]:[])
    assert.equal(target.damage,retained?10:5)
    assert.equal(next.damage,0)
  }
})

test('04A losing the eighth lift tick reverses immediately without a false deployed hold',()=>{
  for(const reason of ['move','hidden','range']){
    const {world,shooter,target,step}=encounter()
    for(let i=1;i<8;i++)step()
    assert.equal(step().view.podOpen,7/8)
    if(reason==='move'){
      new Sc2Engine(world,new Movement(world)).issue({action:'move',ids:[shooter.id],x:380,y:640},0)
    }else if(reason==='hidden')target.cloaked=true
    else target.x+=420
    for(let i=1;i<=9;i++){
      const {view,shots}=step()
      assert.equal(shots.length,0)
      assert.equal(view.podTargetId,undefined)
      assert(Math.abs(view.podOpen-Math.max(0,7/8-i/10))<1e-6)
      if(reason==='move')assert(view.moving)
    }
    assert.equal(target.damage,0)
  }
})

test('04A re-target and brief reposition cannot re-arm the missed second missile or fold the boxes',()=>{
  const {world,target,order,step}=encounter()
  const next=world.add('sc2_marine',1,{x:800,y:660})
  for(let i=0;i<9;i++)step()
  order({action:'attack',target:next.id})
  for(let i=0;i<3;i++){
    const {view,shots}=step()
    assert.equal(view.podOpen,1)
    assert.equal(view.podTargetId,next.id)
    assert.equal(shots.length,0)
  }
  order({action:'move',x:400,y:640})
  for(let i=0;i<3;i++)assert.equal(step().view.podOpen,1)
  order({action:'attack',target:next.id})
  for(let i=16;i<=31;i++){
    const {view,shots}=step()
    assert.equal(view.podOpen,1)
    if(i===31)assert.deepEqual(shots.map(s=>[s.podSide,s.podTargetId]),[['left',next.id]])
    else assert.equal(shots.length,0)
  }
  assert.equal(target.damage,5)
  assert.equal(next.damage,0)
})

test('04A reverses a partial lift or return, loses guidance on concealment and never guides on air',()=>{
  const {world,shooter,target,order,step}=encounter()
  for(let i=0;i<5;i++)step()
  target.cloaked=true
  const hidden=step()
  assert.equal(hidden.view.podTargetId,undefined)
  assert.equal(hidden.view.target,undefined)
  const lower=step().view.podOpen
  assert(lower>0&&lower<hidden.view.podOpen)
  target.cloaked=false
  order({action:'attack',target:target.id})
  const resume=step().view.podOpen
  assert(step().view.podOpen>resume)
  for(let i=0;i<10;i++)step()
  target.hp=0
  for(let i=0;i<34;i++)assert.equal(step().shots.length,0)
  const before=shooter.sc2Data.pods.open
  assert(before>0&&before<1)
  const next=world.add('sc2_marine',1,{x:780,y:640})
  order({action:'attack',target:next.id})
  assert(step().view.podOpen>0)
  for(let i=0;i<7;i++)step()
  assert.equal(shooter.sc2Data.pods.open,1)
  const air=encounter({kind:'sc2_medivac'})
  for(let i=0;i<24;i++){
    const {shots,view}=air.step()
    assert.equal(view.podOpen,0)
    assert.equal(shots.length,0)
  }
})

test('04A launch checks target visibility, side and survival before releasing the second missile',()=>{
  for(const loss of ['shooter','target','cloak','out-of-range']){
    const {target,shooter,step}=encounter()
    for(let i=0;i<9;i++)step()
    if(loss==='shooter')shooter.hp=0
    if(loss==='target')target.hp=0
    if(loss==='cloak')target.cloaked=true
    if(loss==='out-of-range')target.x+=240
    for(let i=0;i<12;i++)assert.equal(step().shots.length,0)
    assert.equal(target.damage,loss==='target'?0:5)
  }
})

test('04A keeps range, healing and attack-speed upgrades but ignores legacy slow and mirror research',()=>{
  const {world,shooter,target,step}=encounter({kind:'sc2_marauder',distance:228})
  const speed=()=>world.sc2Data.physics.effectiveMaxWorldSpeed(shooter)
  assert.equal(MISSILE_PODS.speed,100.8)
  assert(Math.abs(speed()-100.8)<1e-6)
  shooter.hp-=10
  const medic=world.add('medic',0,{x:610,y:630})
  assert(canMedicHeal(medic,shooter))
  world.sc2Data.applyUpgrade(0,'infantry_weapons_1')
  world.upgrades[0].add('concussive_shells')
  world.sc2Data.applyUpgrade(0,'concussive_shells')
  shooter.sc2Data.applyBehavior('StimpackMarauder')
  assert(Math.abs(speed()-151.2)<1e-6)
  const launch=[]
  for(let i=0;i<25;i++){
    const {shots,tick}=step()
    if(shots.length)launch.push(tick)
  }
  assert.deepEqual(launch,[9,12,24])
  assert.equal(target.damage,2*(5+1+5+1-1))
  assert.equal(target.mirrorHitSeq,0)
  assert.equal(target.slowTicks,0)
  assert(!target.sc2Data.hasBehavior('Slow'))
  const mirror=encounter({kind:'sc2_marauder'})
  mirror.world.upgrades[1].add('marauder_mirror_armor')
  for(let i=0;i<20;i++)mirror.step()
  assert.equal(mirror.world.hasMirrorArmor(mirror.target),false)
  assert.equal(mirror.frame().victim.mirrorArmor,undefined)
  assert.equal(mirror.target.mirrorHitSeq,0)
  assert.equal(mirror.target.damage,18)
  assert.equal(mirror.frame().victim.mirrorCoverage,237)
  const far=encounter({kind:'sc2_marauder',distance:230})
  const {view}=far.step()
  assert(view.moving)
  assert.equal(view.podOpen,0)
  assert.equal(view.podTargetId,undefined)
})

// 04A now ships with offensive erosion. The old slow belongs to the SC2
// roster, and only the historical Anvil kit can research defensive plates.
test('04A leaves the original ranged roster and historical Anvil isolated',()=>{
  for(const roster of ['custom','sc2']){
    const ups=sc2ResearchList('sc2_tech_lab','sc2_barracks',new Set(),roster)
    assert.equal(ups.some(u=>u.id==='concussive_shells'),roster==='sc2')
    assert.equal(gmAllowsUpgrade('concussive_shells',roster),roster==='sc2')
    assert.equal(ups.some(u=>u.id==='marauder_mirror_armor'),false)
    assert.equal(gmAllowsUpgrade('marauder_mirror_armor',roster),false)
    assert.equal(gmAllowsUpgrade('marauder_mirror_armor',roster,'anvil'),roster==='custom')
    const {world}=encounter({roster})
    const gm=new Sc2Engine(world,new Movement(world))
    const barracks=world.add('sc2_barracks',0,{x:300,y:300})
    const lab=world.add('sc2_tech_lab',0,{x:380,y:300})
    lab.parentId=barracks.id
    barracks.addonId=lab.id
    world.money[0]=world.gas[0]=500
    assert.equal(gm.startResearch([lab],'marauder_mirror_armor',0),false)
    assert.equal(gm.startResearch([lab],'concussive_shells',0),roster==='sc2')
    assert.equal(gm.unlockUpgradeById(0,'concussive_shells'),roster==='sc2')
    assert.equal(gm.unlockUpgradeById(0,'marauder_mirror_armor'),false)
  }
  const original=encounter({roster:'sc2'})
  const first=original.step()
  assert.equal(first.view.podOpen,undefined)
  assert.equal(first.view.anvil,undefined)
  assert.equal(first.shots[0].podSide,undefined)
  assert.equal(first.shots[0].podAdjacency,undefined)
  assert.equal(first.shots[0].weaponEffect,'PunisherGrenadesLaunchSet')
  const hits=[]
  for(let i=0;i<10;i++)hits.push(...original.step().hits)
  assert.deepEqual(hits.map(h=>h.podAdjacency),[undefined,undefined])
  assert.equal(original.target.damage,10)
  assert.equal(original.target.slowTicks,0)
  assert.equal(original.frame().victim.mirrorCoverage,undefined)

  const shells=encounter({roster:'sc2'})
  const gm=new Sc2Engine(shells.world,new Movement(shells.world))
  assert(gm.unlockUpgradeById(0,'concussive_shells'))
  for(let i=0;i<11;i++)shells.step()
  assert.equal(shells.target.damage,10)
  assert(shells.target.slowTicks>0)
  assert(shells.target.sc2Data.hasBehavior('Slow'))
  assert.equal(shells.frame().victim.mirrorCoverage,undefined)

  const anvil=encounter({kit:'anvil',distance:36})
  anvil.world.upgrades[0].add('marauder_mirror_armor')
  const fist=anvil.step().view
  assert.equal(fist.anvil,true)
  assert.equal(fist.mirrorArmor,true)
  assert.equal(fist.podOpen,undefined)
  const events=[]
  for(let i=0;i<6;i++)events.push(...anvil.step().fx)
  assert.deepEqual(events.map(f=>[f.type,f.weaponEffect,f.podAdjacency]),[
    ['shot','AnvilStrike',undefined],['hit','AnvilStrike',undefined],
  ])
  assert.equal(anvil.target.damage,24)
})

test('04A casualty carries rack pose without exposing hidden target identifiers',()=>{
  const {world,shooter,target,step,frame}=encounter()
  for(let i=0;i<5;i++)step()
  world.emit('blast',shooter)
  target.cloaked=true
  const snap=frame()
  assert.equal(snap.view.podTargetId,undefined)
  assert.equal(snap.fx[0].subject.podOpen,.5)
  assert.equal(snap.fx[0].subject.anvil,undefined)
  assert.equal(HZ,20)
})

test('04A in-flight hits still resolve behind cloak or burrow without identifying the victim',()=>{
  for(const hidden of ['cloaked','burrowed']){
    const {world,target,step,frame}=encounter()
    for(let i=0;i<8;i++)step()
    const [left]=step().shots
    assert.equal(left.podSide,'left')
    target[hidden]=true
    assert(world.sees(0,target))
    assert(!world.canTarget(0,target))
    for(let i=0;i<Math.round(left.podFlight*HZ);i++){
      const {fx,view,victim}=step()
      assert.equal(victim,undefined)
      assert.equal(view.podTargetId,undefined)
      assert.equal(view.target,undefined)
      assert(!fx.some(f=>f.type==='shot'||f.type==='hit'||f.subject?.id===target.id))
    }
    assert.equal(target.damage,5)
    target[hidden]=false
    assert.equal(frame().victim.mirrorCoverage,145)
    world.emit('hit',target,undefined,'explosive',undefined,undefined,'PunisherGrenadesLaunchSet')
    assert.equal(frame().hits[0].subject.id,target.id)
    target.hp=0
    world.emit('blast',target,undefined,'explosive',undefined,undefined,'PunisherGrenadesLaunchSet')
    assert.equal(frame().fx.find(f=>f.type==='blast').subject.id,target.id)
  }
})

test('04A retains both intrinsic rounds through a stale armour grant and shooter death',()=>{
  const {world,shooter,target,step}=encounter()
  const tech=new Sc2Engine(world,new Movement(world))
  // Keep the victim visible to the player after the firing unit dies.
  world.add('sc2_marine',0,{x:700,y:680})
  const shots=[],hits=[]
  for(let tick=1;tick<=22;tick++){
    if(tick===10){
      assert.equal(tech.unlockUpgradeById(0,'marauder_mirror_armor'),false)
      world.upgrades[0].add('marauder_mirror_armor')
      assert.equal(world.hasMirrorArmor(shooter),false)
    }
    if(tick===13)shooter.hp=0
    const frame=step()
    for(const s of frame.shots)shots.push([tick,s.podSide,s.podFlight,s.podAdjacency,frame.view.mirrorArmor])
    for(const h of frame.hits){
      assert.equal(h.shooterId,undefined)
      assert.equal(h.podTargetId,undefined)
      assert.equal(h.podSide,undefined)
      hits.push([tick,h.subject.id,h.podAdjacency,target.damage])
    }
  }
  assert.deepEqual(shots,[[9,'left',.4,true,undefined],[12,'right',.4,true,undefined]])
  assert.deepEqual(hits,[[17,target.id,true,5],[20,target.id,true,10]])
})

test('04A bunker rounds use the host origin and ignore stale armour research',()=>{
  for(const team of [0,1])for(const upgraded of [false,true]){
    const {world,shooter,target,step,frame}=encounter({shooterTeam:team,targetTeam:1-team})
    if(upgraded)world.upgrades[team].add('marauder_mirror_armor')
    assert.equal(world.hasMirrorArmor(shooter),false)
    const bunker=world.add('sc2_bunker',team,{x:658,y:640})
    shooter.garrisonId=bunker.id
    bunker.cargoIds.push(shooter.id)
    bunker.enqueue({action:'attack',target:target.id})
    const launches=[],hits=[]
    for(let i=0;i<23;i++){
      const frame=step(bunker)
      for(const s of frame.shots)launches.push([frame.tick,s.shooterId,s.podSide,s.podFlight,s.podAdjacency])
      for(const h of frame.hits)hits.push([frame.tick,h.subject.id,h.podAdjacency])
    }
    assert.deepEqual(launches,[[9,bunker.id,'left',.35,true],[12,bunker.id,'right',.35,true]])
    assert.deepEqual(hits,[[16,target.id,true],[19,target.id,true]])
    assert.equal(target.damage,10)
    assert.equal(frame().victim.mirrorCoverage,237)
  }
})

test('a mixed bunker counts only 04A missiles toward erosion and retains rifle damage',()=>{
  const {world,shooter,target,frame}=encounter()
  const marine=world.add('sc2_marine',0,{x:640,y:625})
  const bunker=world.add('sc2_bunker',0,{x:658,y:640})
  for(const unit of [marine,shooter]){
    unit.garrisonId=bunker.id
    bunker.cargoIds.push(unit.id)
  }
  bunker.enqueue({action:'attack',target:target.id})
  const rockets=[]
  let rifleHits=0
  for(let tick=1;tick<=20;tick++){
    world.tick++
    world.sc2Data.stepEffects()
    for(const unit of [marine,shooter])world.sc2Data.stepGarrisoned(unit,bunker)
    const {hits,victim}=frame()
    for(const hit of hits){
      assert.equal(hit.subject.id,target.id)
      if(hit.weaponEffect==='GuassRifle'){
        assert.equal(hit.podAdjacency,undefined)
        rifleHits++
      }else{
        assert.equal(hit.podAdjacency,true)
        rockets.push(tick)
      }
    }
    assert.equal(victim.mirrorCoverage,[undefined,145,237][rockets.length])
    assert.equal(victim.mirrorBroken,undefined)
    assert.equal(target.damage,rifleHits*6+rockets.length*5)
  }
  assert.deepEqual(rockets,[16,19])
  assert.equal(rifleHits,2)
})

test('04A mirror erosion marks hostile and forced friendly hits, excluding neutrals, even on partial barriers and kills',()=>{
  const cases=[[0,1,true],[1,0,true],[0,0,true],[0,2,undefined]]
  for(const upgraded of [false,true])for(const [shooterTeam,targetTeam,mark] of cases){
    const {world,target,step,frame}=encounter({shooterTeam,targetTeam})
    if(upgraded)world.upgrades[shooterTeam].add('marauder_mirror_armor')
    target.hp=8
    target.barrierTicks=30
    target.barrierHp=2
    const shots=[]
    for(let i=0;i<16;i++)shots.push(...step().shots)
    assert.deepEqual(shots.map(s=>s.podAdjacency),[true,true])
    const {hits,victim}=step()
    assert.equal(target.barrierHp,0)
    assert.equal(target.damage,3)
    assert.equal(victim.mirrorCoverage,mark?145:undefined)
    assert.deepEqual(hits.map(f=>[f.subject.id,f.podAdjacency,f.style]),[[target.id,mark,undefined]])
    step()
    step()
    world.tick++
    world.sc2Data.stepEffects()
    assert.equal(target.damage,8)
    assert.equal(target.noKillCredit,shooterTeam===targetTeam)
    target.hp=0
    world.emit('blast',target)
    const death=frame()
    assert.equal(death.hits.length,0)
    assert.deepEqual(death.fx.filter(f=>f.type==='blast').map(f=>[f.subject.id,f.podAdjacency]),[[target.id,mark]])
  }
})

test('04A needs an explicit order for friendly units and buildings, with or without research',()=>{
  for(const techTeam of [undefined,0,1])for(const kind of ['sc2_marine','sc2_barracks','sc2_command_center']){
    const {world,shooter,target,step,frame}=encounter({targetTeam:0,kind})
    shooter.finish(true)
    const engine=new Sc2Engine(world,new Movement(world))
    if(techTeam!==undefined){
      assert.equal(engine.unlockUpgradeById(techTeam,'marauder_mirror_armor'),false)
      world.upgrades[techTeam].add('marauder_mirror_armor')
    }
    assert.equal(world.hasMirrorArmor(shooter),false)
    for(let tick=0;tick<22;tick++)assert.equal(step().shots.length,0)
    assert.equal(target.damage,0)
    engine.issue({action:'attack',ids:[shooter.id],target:target.id},0)
    const hits=[]
    for(let tick=0;tick<22;tick++)hits.push(...step().hits)
    assert.deepEqual(hits.map(h=>[h.subject.id,h.podAdjacency]),[[target.id,true],[target.id,true]])
    assert.equal(target.damage,kind==='sc2_marine'?10:18)
    assert.equal(frame().victim.mirrorCoverage,237)
    for(let tick=0;tick<20;tick++)step()
    assert.equal(target.damage,kind==='sc2_marine'?20:36)
    const {victim}=frame()
    assert.equal(victim.mirrorCoverage,421)
    assert.equal(victim.mirrorBroken,true)
    assert.equal(victim.armor,kind==='sc2_marine'?-1:0)
  }
})

test('04A blocks erosion on full barriers, invulnerability and death, and hides concealed contacts',()=>{
  for(const upgraded of [false,true])for(const reason of ['barrier','god','gone','cloaked']){
    const {world,target,step}=encounter({kind:'sc2_marauder'})
    if(upgraded)world.upgrades[0].add('marauder_mirror_armor')
    assert.equal(world.hasMirrorArmor(target),false)
    for(let tick=1;tick<=8;tick++)step()
    const [shot]=step().shots
    assert.equal(shot.podAdjacency,true)
    assert.equal(shot.mirrorTargetId,undefined)
    const delay=Math.round(shot.podFlight*HZ)
    if(reason==='barrier'){target.barrierTicks=30;target.barrierHp=100}
    if(reason==='god')target.godMode=true
    if(reason==='gone')target.hp=0
    if(reason==='cloaked')target.cloaked=true
    let arrival
    for(let i=0;i<delay;i++)arrival=step()
    assert.equal(arrival.fx.some(f=>f.podAdjacency),false)
    if(reason==='barrier'||reason==='god')assert.deepEqual(arrival.hits.map(f=>f.style),['adjacency-blocked'])
    else assert.equal(arrival.hits.length,0)
    assert.equal(arrival.victim?.mirrorCoverage,undefined)
    assert.equal(arrival.fx.filter(f=>f.type==='mirror').length,0)
    assert.equal(target.mirrorHitSeq,0)
    assert.equal(target.damage,reason==='cloaked'?9:0)
  }
})

test('a guaranteed mirror roll is ignored on 04A, but still absorbs an incoming round on historical Anvil',()=>{
  for(const kit of ['04A','anvil']){
    const {world,target,step,frame}=encounter({kit,kind:'sc2_marauder'})
    const marine=world.add('sc2_marine',0,{x:690,y:650})
    if(kit==='04A'){
      for(let i=1;i<9;i++)step()
      assert.equal(step().shots[0].podFlight,.4)
    }
    // Simulate a legacy grant arriving after launch. An actual intercept
    // used to be expected here, but 04A no longer has a defensive plate.
    world.upgrades[1].add('marauder_mirror_armor')
    const n=Array.from({length:128},(_,i)=>i+1)
      .find(seq=>deterministicUnitFloat(17,target.id,-seq)<MIRROR_ARMOR_CHANCE)
    assert(n)
    target.mirrorHitSeq=n-1
    world.tick=17
    if(kit==='04A')world.sc2Data.stepEffects()
    else world.sc2Data.effects.executeEffect('GuassRifle',marine,target,'impact',0,'GuassRifle')
    const {victim,fx,hits}=frame()
    const absorbs=kit==='anvil'
    assert.equal(world.hasMirrorArmor(target),absorbs)
    assert.equal(victim.mirrorArmor,absorbs?true:undefined)
    assert.equal(target.mirrorHitSeq,absorbs?n:n-1)
    assert.equal(fx.filter(f=>f.type==='mirror').length,absorbs?1:0)
    assert.deepEqual(hits.map(h=>h.podAdjacency),absorbs?[]:[true])
    assert.equal(target.damage,absorbs?0:9)
    assert.equal(victim.mirrorCoverage,absorbs?undefined:145)
  }
})

test('04A only the first lethal crossing can mark the visible blast, without a duplicate hit',()=>{
  for(const upgraded of [false,true])for(const prior of [false,true]){
    const {world,target,step,frame}=encounter()
    if(upgraded)world.upgrades[0].add('marauder_mirror_armor')
    target.hp=5
    for(let i=0;i<16;i++)step()
    world.tick++
    if(prior)target.accumulateDamage(5,'impact','normal')
    world.sc2Data.stepEffects()
    if(!prior)target.accumulateDamage(5,'impact','normal')
    assert.equal(target.damage,10)
    target.hp=0
    world.emit('blast',target)
    const snap=frame()
    assert.equal(snap.hits.length,0)
    const death=snap.fx.find(f=>f.type==='blast')
    assert.equal(death.podAdjacency,prior?undefined:true)
    assert.equal(death.deathType,prior?'normal':'blast')
    assert.equal(death.shooterId,undefined)
  }
})
