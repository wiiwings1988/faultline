import test from 'node:test'
import assert from 'node:assert/strict'
import {World} from '../src/domain/world.ts'
import {Movement} from '../src/domain/movement.ts'
import {Observer} from '../src/domain/observer.ts'
import {Sc2Engine} from '../src/domain/sc2-economy.ts'
import {Sc2Combat} from '../src/domain/sc2-combat.ts'
import {GHOST,inGhostSector} from '../src/units/ghost.ts'
import {sc2UnitAbilities} from '../src/units/sc2-terran.ts'
import {controls} from '../src/application/actions.ts'
import stride from '../assets/units/sc2_ghost/01/Run-09-Long.json' with {type:'json'}
import spec from '../src/units/ghost.spec.json' with {type:'json'}

// As in the missile-pod fixture, advance the firing units and leave targets
// stationary. Inspect damage before resolve. Observer.frame consumes events.
function scene(roster='custom',team=0){
  const world=new World('training','sc2',roster)
  const movement=new Movement(world)
  const engine=new Sc2Engine(world,movement)
  const combat=new Sc2Combat(world,movement)
  const observer=new Observer()
  const ghost=world.add('sc2_ghost',team,{x:661,y:629})
  const shooters=[ghost]
  const add=(kind,dx,dy=0)=>world.add(kind,1-team,{x:ghost.x+dx,y:ghost.y+dy})
  const issue=c=>engine.issue({ids:shooters.map(e=>e.id),...c},team)
  const deploy=()=>issue({action:'ability',ability:'ghost_deploy',x:ghost.x+240,y:ghost.y})
  const pack=()=>issue({action:'ability',ability:'ghost_pack'})
  const frame=(viewer=team)=>observer.frame(world,viewer)
  function step(n=1){
    for(let i=0;i<n;i++){
      world.tick++
      engine.stepTimers()
      for(const e of shooters)engine.stepActor(e,a=>combat.engage(a),a=>combat.stepSpecialPassives(a))
    }
  }
  const view=(viewer=team)=>frame(viewer).entities.find(e=>e.id===ghost.id)
  const abilities=()=>sc2UnitAbilities(ghost.kind,false,false,false,0,world.upgrades[team],
    {rosterMode:roster,ghost:ghost.ghost}).map(a=>a.id)
  return {world,engine,ghost,shooters,add,issue,deploy,pack,step,frame,view,abilities}
}

test('01A keeps the 1.68 m step and 160 steps/min without changing the original roster',()=>{
  assert.equal(stride.metres,3.36)
  assert.equal(stride.duration,.75)
  assert.equal(GHOST.speed,89.6)
  assert.ok(Math.abs(stride.metres*spec.runtime.unitsPerMetre/stride.duration-GHOST.speed)<1e-6)
  for(const [roster,expected] of [['custom',89.6],['sc2',126]]){
    const {world,ghost}=scene(roster)
    assert.ok(Math.abs(world.sc2Data.physics.effectiveMaxWorldSpeed(ghost)-expected)<1e-6)
  }
})

test('01A authentic SC2 Row-2 layout keeps the stance button on slot 13 (B/V) before and after research and deployment',()=>{
  const standing=scene().view()
  const prone={...standing,id:standing.id+1,ghost:{phase:'prone'}}
  function card(selection,upgrades=[],preset='grid'){
    const items=controls(selection,'sc2','custom','',selection,upgrades,preset)
    return items.filter(a=>a.id.startsWith('ability:')).map(a=>[a.id.slice(8),a.key,a.slot])
  }
  const tech=['personal_cloaking']
  const base=[['snipe','Z',10],['emp_round','C',11]]
  const deploy=['ghost_deploy','B',13]
  const all=[...base,['cloak_toggle','V',12],deploy]
  assert.deepEqual(card([standing]),[...base,deploy])
  assert.deepEqual(card([standing],tech),all)
  assert.deepEqual(card([prone],tech),[['ghost_pack','B',13]])
  for(const selection of [[standing,prone],[prone,standing]]){
    assert.deepEqual(card(selection,tech),[['ghost_pack','Shift+B',8],...all])
    assert.deepEqual(card(selection,tech,'standard').map(a=>a[1]),['Z','R','E','C','V'])
  }
})

test('01A deploys only on a valid bearing, conceals at completion and packs before moving',()=>{
  const {ghost,issue,deploy,step,view,abilities}=scene()
  const {x,y}=ghost
  assert.equal(view().ghostKit,true)
  assert(abilities().includes('ghost_deploy'))
  issue({action:'ability',ability:'ghost_deploy',x,y})
  assert.equal(ghost.ghost,undefined)
  deploy()
  assert.deepEqual(abilities(),['ghost_pack'])
  step(GHOST.deployTicks-1)
  const before=view()
  assert.equal(before.ghost.phase,'deploy')
  assert.equal(before.ghost.direction,0)
  assert.equal(before.ghost.progress,(GHOST.deployTicks-1)/GHOST.deployTicks)
  assert(!before.cloaked)
  step()
  const ready=view()
  assert.equal(ready.ghost.phase,'prone')
  assert.equal(ready.ghost.progress,1)
  assert.equal(ready.cloaked,true)
  assert.equal(before.ghost.phase,'deploy','old frame must remain detached')
  issue({action:'move',x:x+180,y})
  assert.equal(ghost.order.action,'move')
  assert(!view().cloaked)
  step(GHOST.packTicks-1)
  assert.equal(view().ghost.phase,'pack')
  step()
  assert.equal(view().ghost,undefined)
  assert.deepEqual([ghost.x,ghost.y],[x,y])
  step(10)
  assert(ghost.x>x,'the deferred move must survive the recovery')
})

test('01A cancels partial deployment proportionally and discards an unfinished aim on withdrawal',()=>{
  const {ghost,add,deploy,pack,step,view,frame}=scene()
  const victim=add('sc2_ultralisk',176)
  deploy()
  step(GHOST.deployTicks/2)
  pack()
  assert.equal(view().ghost.phase,'pack')
  step(GHOST.packTicks/2)
  assert.equal(ghost.ghost,undefined)
  deploy()
  step(GHOST.deployTicks+GHOST.aimTicks-1)
  assert.equal(view().ghost.focus,(GHOST.aimTicks-1)/GHOST.aimTicks)
  pack()
  assert.equal(view().ghost.focus,0)
  step(GHOST.packTicks)
  assert.equal(victim.damage,0)
  assert.equal(ghost.ghost,undefined)
  assert(!frame(1).fx.some(f=>f.type==='ambush'))
})

test('01A rejects the near blind zone, off-axis, mechanical, unseen and over-range targets',()=>{
  const {world,ghost,add,deploy,step,view}=scene()
  const near=add('sc2_marine',GHOST.minRange)
  const flank=add('sc2_marine',145,126)
  const machine=add('sc2_siege_tank',165)
  const hidden=add('sc2_dark_templar',210,-36)
  const far=add('sc2_marine',GHOST.range+1)
  world.add('sc2_marine',0,{x:far.x,y:far.y+50})
  assert(world.canTarget(0,far),'the far target must fail on distance, not fog')
  assert(!world.canTarget(0,hidden))
  deploy()
  step(GHOST.deployTicks+GHOST.periodTicks)
  assert.equal(view().ghost.shots,0)
  assert.equal(view(1).detected,true,'a mobile unit in the blind zone reveals the shooter')
  for(const e of [near,flank,machine,hidden,far])assert.equal(e.damage,0)
  near.x+=1
  assert.equal(view(1),undefined)
  step(GHOST.aimTicks)
  assert.equal(near.damage,GHOST.damage)
  assert.equal(near.fatalDeathType,'silentkill')
  assert.equal(view().ghost.shots,1)
  const theta=GHOST.halfAngle
  const edge=a=>({x:ghost.x+200*Math.cos(a),y:ghost.y+200*Math.sin(a)})
  for(const side of [-1,1]){
    assert(inGhostSector(ghost,0,edge(side*theta)))
    assert(!inGhostSector(ghost,0,edge(side*(theta+.001))))
  }
  assert(inGhostSector(ghost,0,{x:ghost.x+GHOST.range,y:ghost.y}))
})

test('01A reacquires from zero if its target leaves the sector on the last aim step',()=>{
  const {add,deploy,step,view}=scene()
  const caster=add('sc2_high_templar',215,-35)
  const other=add('sc2_marine',155,45)
  deploy()
  step(GHOST.deployTicks+GHOST.aimTicks-1)
  assert(view().ghost.aim<0,'prefer the more distant caster')
  caster.y-=200
  step()
  const reacquired=view().ghost
  assert(reacquired.aim>0)
  assert.equal(reacquired.focus,1/GHOST.aimTicks)
  assert.equal(other.damage,0)
  step(GHOST.aimTicks-1)
  assert.equal(caster.damage,0)
  assert.equal(other.damage,GHOST.damage)
})

test('01A warns the victim on each shot, revealing only a stable coarse area from shot three',()=>{
  const {world,ghost,add,deploy,step,frame}=scene('custom',1)
  const victim=add('sc2_ultralisk',180,-23)
  assert(world.sees(0,ghost),'terrain is visible even when its occupant is hidden')
  ghost.energy=0
  deploy()
  step(GHOST.deployTicks)
  assert(!world.canTarget(0,ghost))
  let zone
  for(let shot=1;shot<=4;shot++){
    step((shot===1?GHOST.aimTicks:GHOST.periodTicks)-1)
    assert.equal(victim.damage,(shot-1)*GHOST.damage)
    assert(!frame(0).fx.some(f=>f.type==='ambush'))
    step()
    assert.equal(victim.damage,shot*GHOST.damage)
    const {entities,fx}=frame(0)
    assert(!entities.some(e=>e.id===ghost.id))
    assert(!fx.some(f=>f.type==='shot'||f.shooterId===ghost.id||f.subject?.id===ghost.id))
    assert(!fx.some(f=>f.x===ghost.x&&f.y===ghost.y||f.tx===ghost.x&&f.ty===ghost.y))
    const warnings=fx.filter(f=>f.type==='ambush')
    assert.equal(warnings.length,1)
    const cue=warnings[0]
    if(shot===3){
      const {x,y,r}=cue.search
      const distance=Math.hypot(ghost.x-x,ghost.y-y)
      assert(distance>0&&distance<=r,'the search covers the position without pinpointing it')
      assert.equal(r,GHOST.searchRadius)
      zone={x,y,r}
    }
    // Exact public shape rules out leaking a target, origin, weapon ID, or precise vector.
    assert.deepEqual(cue,{type:'ambush',team:0,x:victim.x,y:victim.y,bearing:Math.PI,
      level:Math.min(shot,3),...(zone?{search:zone}:{})})
    assert.equal(ghost.concealed,true)
  }
})

test('01A does not reset site history or weapon cooldown when redeploying on the same spot',()=>{
  const {ghost,add,deploy,pack,step,frame,view}=scene()
  const victim=add('sc2_ultralisk',185)
  deploy()
  step(GHOST.deployTicks+GHOST.aimTicks)
  const own=frame()
  assert(!own.fx.some(f=>f.type==='ambush'))
  assert(own.fx.some(f=>f.style==='snipe'&&f.shooterId===ghost.id))
  pack()
  step(GHOST.packTicks)
  deploy()
  step(GHOST.deployTicks)
  assert.equal(view().ghost.shots,1)
  step(GHOST.periodTicks-GHOST.packTicks-GHOST.deployTicks-1)
  assert.equal(victim.damage,GHOST.damage)
  step()
  assert.equal(frame(1).fx.find(f=>f.type==='ambush').level,2)
  pack()
  step(GHOST.packTicks)
  ghost.x-=GHOST.refreshDistance
  deploy()
  step(GHOST.deployTicks)
  assert.equal(view().ghost.shots,0)
  step(GHOST.periodTicks-GHOST.packTicks-GHOST.deployTicks)
  assert.equal(frame(1).fx.find(f=>f.type==='ambush').level,1)
})

test('01A friends reserve separate lethal shots and never publish the hidden firing origin',()=>{
  const {world,ghost,shooters,add,deploy,step,frame}=scene()
  shooters.push(world.add('sc2_ghost',0,{x:ghost.x,y:ghost.y+42}))
  const a=add('sc2_marine',184,22)
  const b=add('sc2_marine',220,-11)
  deploy()
  step(GHOST.deployTicks+GHOST.aimTicks)
  assert.deepEqual([a.damage,b.damage],[GHOST.damage,GHOST.damage])
  const enemy=frame(1)
  assert.deepEqual(enemy.fx.filter(f=>f.type==='ambush').map(f=>f.level),[1,1])
  assert(!enemy.entities.some(e=>e.kind==='sc2_ghost'))
})

test('01A conceals hit, death, healing and old focus data until detection',()=>{
  const {world,ghost,add,deploy,step,view,frame}=scene()
  const observer=add('sc2_marine',190)
  const medic=world.add('medic',0,{x:ghost.x+40,y:ghost.y+20})
  deploy()
  step(GHOST.deployTicks)
  observer.enqueue({action:'attack',target:ghost.id})
  world.emit('shot',medic,ghost,'impact','heal')
  world.emit('hit',ghost)
  const hidden=frame(1)
  assert(!hidden.entities.some(e=>e.id===ghost.id||e.target===ghost.id))
  assert(!hidden.fx.some(f=>f.subject?.id===ghost.id||f.healTargetId===ghost.id||f.tx===ghost.x&&f.ty===ghost.y))
  world.sweeps.push({team:1,x:ghost.x,y:ghost.y,r:50,ticksLeft:2})
  assert.equal(view(1).detected,true)
  step(2)
  assert.equal(view(1),undefined)
  ghost.hp=0
  world.emit('blast',ghost)
  world.actors=world.actors.filter(e=>e.id!==ghost.id)
  assert(!frame(1).fx.some(f=>f.type==='blast'||f.subject?.id===ghost.id))
})

test('01A cannot cast EMP while prone but enemy EMP can still reveal the post',()=>{
  const {engine,ghost,add,deploy,issue,step,view}=scene()
  const enemy=add('sc2_ghost',170)
  deploy()
  step(GHOST.deployTicks)
  assert.equal(view(1),undefined)
  const energy=ghost.energy
  issue({action:'ability',ability:'emp_round',x:enemy.x,y:enemy.y})
  assert.equal(ghost.energy,energy)
  assert.equal(enemy.empRevealTicks,0)
  const freshEnemyEnergy=enemy.energy
  engine.issue({action:'ability',ability:'emp_round',ids:[enemy.id],x:ghost.x,y:ghost.y},1)
  assert.equal(enemy.energy,freshEnemyEnergy-75)
  assert.equal(ghost.energy,0)
  assert.equal(view(1).detected,true)
  assert.equal(ghost.ghost.phase,'prone')
})

test('original roster keeps manual snipe and rejects 01A deployment even via direct commands',()=>{
  const {world,ghost,add,deploy,pack,issue,abilities,view,frame}=scene('sc2')
  const target=add('sc2_ultralisk',200)
  assert.equal(view().ghostKit,undefined)
  assert.deepEqual(abilities(),['snipe','emp_round'])
  world.upgrades[0].add('personal_cloaking')
  assert.deepEqual(abilities(),['snipe','emp_round','cloak_toggle'])
  deploy()
  assert.equal(ghost.ghost,undefined)
  pack()
  assert.equal(ghost.ghostSite,undefined)
  const energy=ghost.energy
  issue({action:'ability',ability:'snipe',target:target.id})
  assert.equal(target.damage,170)
  assert.equal(ghost.energy,energy-50)
  const fx=frame(1).fx
  assert(fx.some(f=>f.style==='snipe'&&f.shooterId===ghost.id))
  assert(!fx.some(f=>f.type==='ambush'))
})

test('a dense volley does not evict a confirmed ambush warning',()=>{
  const {world,ghost,add,deploy,step,frame}=scene('custom',1)
  const victim=add('sc2_ultralisk',190)
  deploy()
  step(GHOST.deployTicks+GHOST.aimTicks)
  for(let i=0;i<180;i++)world.emit('hit',victim,undefined,'impact')
  const batch=frame(0).fx
  assert.equal(batch.filter(f=>f.type==='ambush').length,1)
  assert(!batch.some(f=>f.shooterId===ghost.id))
})

test('stationary custom skills reject distant targets before spending energy',()=>{
  const {world,ghost,add,issue}=scene()
  const target=add('sc2_ultralisk',460)
  world.add('sc2_marine',0,{x:target.x,y:target.y+50})
  assert(world.canTarget(0,target))
  const before=ghost.energy
  issue({action:'ability',ability:'snipe',target:target.id})
  issue({action:'ability',ability:'emp_round',x:target.x,y:target.y})
  assert.equal(target.damage,0)
  assert.equal(target.empRevealTicks,0)
  assert.equal(ghost.energy,before)
})
