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
function encounter({roster='custom', kind='sc2_marine', distance=184}={}) {
  const world=new World('training','sc2',roster)
  const shooter=world.add('sc2_marauder',0,{x:640,y:640})
  const target=world.add(kind,1,{x:640+distance,y:640})
  const observer=new Observer()
  const order=command=>{
    shooter.finish(true)
    shooter.enqueue(command)
  }
  shooter.angle=shooter.hullAngle=0
  order({action:'attack',target:target.id})
  const frame=()=>{
    const {entities,fx}=observer.frame(world,0)
    return {tick:world.tick,view:entities.find(e=>e.id===shooter.id),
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
  for(let tick=1;tick<=110;tick++){
    const {view,shots,hits}=step()
    assert.equal(view.podOpen,Math.min(1,(tick-1)/8))
    assert.equal(view.podTargetId,target.id)
    assert.equal(view.anvil,undefined)
    assert.equal(view.marauderWalkRate,1)
    for(const s of shots) {
      assert.equal(s.shooterId,shooter.id)
      assert.equal(s.podTargetId,target.id)
      assert.equal(s.weaponEffect,'PunisherGrenadesLaunchSet')
      assert.equal(s.podFlight,.4)
      assert.equal(s.podSide,launches.length%2?'right':'left')
      assert.equal(s.podCell,Math.floor(launches.length/2)%4)
      launches.push(tick)
    }
    for(const hit of hits){
      assert.equal(hit.subject.id,target.id)
      arrivals.push(tick)
    }
    assert.equal(target.damage,arrivals.length*5)
  }
  assert.deepEqual(launches,[9,12,31,34,52,55,74,77,95,98])
  assert.deepEqual(arrivals,launches.map(t=>t+8))
  assert.equal(target.slowTicks,0)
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

test('04A range and armor, research, healing, attack-speed upgrades and per-shot mirror resolution',()=>{
  const {world,shooter,target,step}=encounter({kind:'sc2_marauder',distance:228})
  const speed=()=>world.sc2Data.physics.effectiveMaxWorldSpeed(shooter)
  assert.equal(MISSILE_PODS.speed,100.8)
  assert(Math.abs(speed()-100.8)<1e-6)
  shooter.hp-=10
  const medic=world.add('medic',0,{x:610,y:630})
  assert(canMedicHeal(medic,shooter))
  world.sc2Data.applyUpgrade(0,'infantry_weapons_1')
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
  assert(target.sc2Data.hasBehavior('Slow'))
  const mirror=encounter({kind:'sc2_marauder'})
  mirror.world.upgrades[1].add('marauder_mirror_armor')
  for(let i=0;i<20;i++)mirror.step()
  assert.equal(mirror.target.mirrorHitSeq,2)
  const far=encounter({kind:'sc2_marauder',distance:230})
  const {view}=far.step()
  assert(view.moving)
  assert.equal(view.podOpen,0)
  assert.equal(view.podTargetId,undefined)
})

test('04A uses the bunker as launch origin and leaves the old roster and historical Anvil isolated',()=>{
  const {world,shooter,target,step}=encounter()
  const bunker=world.add('sc2_bunker',0,{x:658,y:640})
  shooter.garrisonId=bunker.id
  bunker.cargoIds.push(shooter.id)
  bunker.enqueue({action:'attack',target:target.id})
  const shots=[]
  for(let i=0;i<23;i++)shots.push(...step(bunker).shots)
  assert.deepEqual(shots.map(s=>s.shooterId),[bunker.id,bunker.id])
  assert.equal(target.damage,10)
  for(const roster of ['custom','sc2']){
    const ups=sc2ResearchList('sc2_tech_lab','sc2_barracks',new Set(),roster)
    assert(ups.some(u=>u.id==='concussive_shells'))
    assert(gmAllowsUpgrade('concussive_shells',roster))
    assert.equal(ups.some(u=>u.id==='marauder_mirror_armor'),roster==='custom')
  }
  const original=encounter({roster:'sc2'})
  const first=original.step()
  assert.equal(first.view.podOpen,undefined)
  assert.equal(first.view.anvil,undefined)
  assert.equal(first.shots[0].podSide,undefined)
  assert.equal(first.shots[0].weaponEffect,'PunisherGrenadesLaunchSet')
  for(let i=0;i<10;i++)original.step()
  assert.equal(original.target.damage,10)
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
      const {fx,view}=step()
      assert.equal(view.podTargetId,undefined)
      assert.equal(view.target,undefined)
      assert(!fx.some(f=>f.type==='shot'||f.type==='hit'||f.subject?.id===target.id))
    }
    assert.equal(target.damage,5)
    target[hidden]=false
    world.emit('hit',target,undefined,'explosive',undefined,undefined,'PunisherGrenadesLaunchSet')
    assert.equal(frame().hits[0].subject.id,target.id)
    target.hp=0
    world.emit('blast',target,undefined,'explosive',undefined,undefined,'PunisherGrenadesLaunchSet')
    assert.equal(frame().fx.find(f=>f.type==='blast').subject.id,target.id)
  }
})

test('04A adjacency freezes each round on release, even if research finishes between missiles',()=>{
  const {world,shooter,target,step}=encounter()
  const tech=new Sc2Engine(world,new Movement(world))
  // Keep the victim visible to the player after the firing unit dies.
  world.add('sc2_marine',0,{x:700,y:680})
  const shots=[],hits=[]
  for(let tick=1;tick<=22;tick++){
    if(tick===10)assert(tech.unlockUpgradeById(0,'marauder_mirror_armor'))
    if(tick===13)shooter.hp=0
    const frame=step()
    for(const s of frame.shots)shots.push([tick,s.podSide,s.podFlight,s.podAdjacency])
    for(const h of frame.hits){
      assert.equal(h.shooterId,undefined)
      assert.equal(h.podTargetId,undefined)
      assert.equal(h.podSide,undefined)
      hits.push([tick,h.subject.id,h.podAdjacency,target.damage])
    }
  }
  assert.deepEqual(shots,[[9,'left',.4,undefined],[12,'right',.4,true]])
  assert.deepEqual(hits,[[17,target.id,undefined,5],[20,target.id,true,10]])
})

test('04A adjacency uses the bunker passenger and never adds a damage event',()=>{
  const {world,shooter,target,step}=encounter()
  world.upgrades[0].add('marauder_mirror_armor')
  const bunker=world.add('sc2_bunker',0,{x:658,y:640})
  shooter.garrisonId=bunker.id
  bunker.cargoIds.push(shooter.id)
  bunker.enqueue({action:'attack',target:target.id})
  const result=[]
  for(let i=0;i<23;i++)result.push(...step(bunker).fx)
  const shots=result.filter(f=>f.type==='shot')
  assert.deepEqual(shots.map(s=>[s.shooterId,s.podAdjacency]),[[bunker.id,true],[bunker.id,true]])
  assert.deepEqual(result.filter(f=>f.type==='hit').map(h=>h.podAdjacency),[true,true])
  assert.equal(target.damage,10)
})

test('04A adjacency never produces a hit after mirror absorption, full shielding, disappearance or loss of detection',()=>{
  for(const reason of ['mirror','barrier','gone','cloaked']){
    const {world,target,step}=encounter({kind:'sc2_marauder'})
    world.upgrades[0].add('marauder_mirror_armor')
    for(let tick=1;tick<=8;tick++)step()
    const [shot]=step().shots
    assert.equal(shot.podAdjacency,true)
    const delay=Math.round(shot.podFlight*HZ)
    if(reason==='mirror'){
      world.upgrades[1].add('marauder_mirror_armor')
      const n=Array.from({length:128},(_,i)=>i+1)
        .find(seq=>deterministicUnitFloat(world.tick+delay,target.id,-seq)<MIRROR_ARMOR_CHANCE)
      assert(n)
      target.mirrorHitSeq=n-1
    }
    if(reason==='barrier'){target.barrierTicks=30;target.barrierHp=100}
    if(reason==='gone')target.hp=0
    if(reason==='cloaked')target.cloaked=true
    let arrival
    for(let i=0;i<delay;i++)arrival=step()
    assert.equal(arrival.fx.some(f=>f.podAdjacency),false)
    assert.equal(arrival.fx.filter(f=>f.type==='mirror').length,reason==='mirror'?1:0)
    assert.equal(target.damage,reason==='cloaked'?9:0)
  }
})

test('04A only the first lethal crossing can mark the visible blast, without a duplicate hit',()=>{
  for(const prior of [false,true]){
    const {world,target,step,frame}=encounter()
    world.upgrades[0].add('marauder_mirror_armor')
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
