import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import {Sim} from '../src/domain/sim.ts'
import {World} from '../src/domain/world.ts'
import {Sc2Combat} from '../src/domain/sc2-combat.ts'
import {Movement} from '../src/domain/movement.ts'
import {Observer} from '../src/domain/observer.ts'
import {HZ} from '../src/domain/shared.ts'
import {WarcraftEffects} from '../src/presentation/stage/wc3-effects/index.mjs'
import {palette,weaponStyle} from '../src/presentation/stage/wc3-effects/plans.mjs'
import {drawBladeTrack} from '../src/presentation/stage/wc3-effects/weapon-art.mjs'

function arena(rules='warcraft') {
  const seats=['wc_human','wc_undead'].map((race,team)=>({
    race,team,side:team,slotIndex:1,name:race,rules,kind:'human',aiProfile:'none',
  }))
  const world=new World('training','sc2','sc2','wc_human','wc_undead','04A',seats)
  const combat=new Sc2Combat(world,new Movement(world))
  const observer=new Observer()
  const add=(raw,x=0,y=0,team=1)=>world.add('wc3_'+raw,team,{x:440+x,y:400+y})
  const shooter=(raw,x=0,y=0)=>add(raw,x,y,0)
  const attack=(a,b)=>{
    world.refresh()
    a.finish(true)
    a.cooldown=0
    a.enqueue({action:'attack',target:b.id})
    combat.engage(a)
  }
  const advance=n=>{for(let i=0;i<n;i++){world.tick++;combat.stepWeapons()}}
  return {world,combat,observer,add,shooter,attack,advance,tech:world.upgrades[0]}
}

function vfxStage() {
  const scene=new T.Scene()
  const lights=[]
  const pool={
    emitMuzzleFlashLight(){},
    pulseContinuousLight(...args){lights.push(args)},
  }
  const actors=new Map([
    [1,{base:{position:new T.Vector3(440,2,400)},flyLift:62,e:{id:1,kind:'wc3_hgyr',flying:true}}],
    [2,{base:{position:new T.Vector3(472,2,400)},e:{id:2,kind:'wc3_hfoo'}}],
    [3,{base:{position:new T.Vector3(520,2,412)},e:{id:3,kind:'wc3_hfoo'}}],
  ])
  const fx=new WarcraftEffects(scene,(x,z)=>2+x*.01+z*.005,pool,null,actors)
  return {fx,scene,actors,lights}
}

function checkBatches(fx,label) {
  let total=0
  for(const batch of fx.b.batches) {
    if(!batch.count)continue
    assert.ok(batch.count<=batch.cap && batch.count%3===0,label+' triangle count')
    for(const attr of [batch.pos,batch.rgb]) {
      assert.ok(attr.array.subarray(0,batch.count*attr.itemSize).every(Number.isFinite),label+' finite')
    }
    total+=batch.count
  }
  assert.ok(total>0,label+' non-empty')
  return total
}

test('gyrocopter slot 2 bomb and locust short-range missile do not misroute into melee slash',()=>{
  const {world,shooter,add,attack,advance,tech}=arena()
  const copter=shooter('hgyr'), ground=add('hfoo',28), air=add('ugar',96)
  attack(copter,ground)
  advance(HZ)
  assert.equal(ground.damage,0)
  assert.equal(world.events.filter(f=>f.type==='shot' && f.shooterId===copter.id).length,0)

  attack(copter,air)
  advance(HZ)
  const aaShot=world.events.find(f=>f.type==='shot' && f.shooterId===copter.id)
  assert.ok(aaShot)
  assert.equal(aaShot.weaponSlot,1)
  assert.equal(aaShot.style,'gauss')
  assert.equal(aaShot.targetAir,true)
  assert.deepEqual(weaponStyle(aaShot),{shape:'bullet',tone:'iron'})

  world.events.length=0
  tech.add('Rhgb')
  attack(copter,ground)
  advance(HZ)
  const bombShot=world.events.find(f=>f.type==='shot' && f.shooterId===copter.id)
  assert.ok(bombShot)
  assert.equal(bombShot.weaponSlot,2)
  assert.notEqual(bombShot.style,'melee')
  assert.ok(bombShot.travelSeconds>0)
  assert.deepEqual(weaponStyle(bombShot),{shape:'bomb',tone:'ember'})

  world.events.length=0
  // The previous footman position (456,480) lies inside the training
  // boulder at (433,476). Keep the original 16-unit separation on open ground.
  const locust=shooter('uloc',0,260), foe=add('hfoo',16,260)
  attack(locust,foe)
  assert.equal(Math.hypot(locust.x-foe.x,locust.y-foe.y),16)
  advance(HZ)
  const locustShot=world.events.find(f=>f.type==='shot' && f.shooterId===locust.id)
  assert.ok(locustShot)
  assert.notEqual(locustShot.style,'melee')
  assert.ok(locustShot.travelSeconds>0)
  assert.deepEqual(weaponStyle(locustShot),{shape:'locust',tone:'plague'})
})

test('chimaera corrosive breath on slot 1 separates cleanly from slot 2 lightning against the same building',()=>{
  const {world,shooter,add,attack,advance,tech}=arena()
  const chimaera=shooter('echm'), keep=add('htow',135), infantry=add('hfoo',120,30)
  attack(chimaera,keep)
  advance(HZ)
  const beforeUpgrade=world.events.find(f=>f.type==='shot' && f.shooterId===chimaera.id)
  assert.ok(beforeUpgrade)
  assert.equal(beforeUpgrade.weaponSlot,2)
  assert.deepEqual(weaponStyle(beforeUpgrade),{shape:'arc',tone:'storm'})

  world.events.length=0
  tech.add('Recb')
  attack(chimaera,keep)
  advance(HZ)
  const corrosive=world.events.find(f=>f.type==='shot' && f.shooterId===chimaera.id)
  assert.ok(corrosive)
  assert.equal(corrosive.weaponSlot,1)
  assert.deepEqual(weaponStyle(corrosive),{shape:'acid',tone:'plague'})

  world.events.length=0
  attack(chimaera,infantry)
  advance(HZ)
  const vsGround=world.events.find(f=>f.type==='shot' && f.shooterId===chimaera.id)
  assert.ok(vsGround)
  assert.equal(vsGround.weaponSlot,2)
  assert.deepEqual(weaponStyle(vsGround),{shape:'arc',tone:'storm'})
})

test('artillery locks to the ground launch aim while slot 2 missiles and siege engine rockets split cleanly',()=>{
  const {world,shooter,add,attack,advance}=arena()
  const mortar=shooter('hmtm'), troop=add('hfoo',220), tower=add('htow',230,50)
  attack(mortar,troop)
  advance(HZ)
  const lob=world.events.find(f=>f.type==='shot' && f.shooterId===mortar.id)
  assert.equal(lob.weaponSlot,1)
  assert.equal(lob.targetId,undefined)

  world.events.length=0
  attack(mortar,tower)
  advance(HZ)
  const guided=world.events.find(f=>f.type==='shot' && f.shooterId===mortar.id)
  assert.equal(guided.weaponSlot,2)
  assert.equal(guided.targetId,tower.id)

  const {fx}=vfxStage()
  const start=new T.Vector3(440,24,400), end=new T.Vector3(510,20,400)
  fx.shot({type:'shot',id:11,tick:20,sourceKind:'wc3_hrtt',weaponSlot:1,style:'wc_lob',travelSeconds:0},start,end,1)
  fx.shot({type:'shot',id:12,tick:20,sourceKind:'wc3_hrtt',weaponSlot:2,style:'wc_arrow',targetAir:true,travelSeconds:.4},start,end,1)
  assert.equal(fx.active[0].plan.shape,'cannon')
  assert.equal(fx.active[0].key,undefined)
  assert.equal(fx.active[1].plan.shape,'flame')
  assert.equal(fx.active[1].key,'wcfx_uhrtt')
  fx.dispose()
})

test('huntress bounces and gryphon pierces omit shooterId, do not leak fogged shooters or endpoints, and preserve lethal landings',()=>{
  const seats=['wc_nightelf','wc_human'].map((race,team)=>({
    team,side:team,race,rules:'warcraft',kind:'human',name:race,aiProfile:'none',slotIndex:1,
  }))
  const sim=new Sim('sc2','training','sc2','wc_nightelf','wc_human','none',undefined,seats,'legacy',31)
  const w=sim.world
  w.upgrades[0].add('Remg').add('Rhhb')
  // Translate the entire formation south of the obstacle belt. Assert
  // visibility and spacing before release so navigation cannot hide a hop.
  const hunt=w.add('wc3_esen',0,{x:420,y:660})
  const f1=w.add('wc3_hfoo',1,{x:490,y:660})
  const f2=w.add('wc3_hfoo',1,{x:532,y:672})
  const f3=w.add('wc3_hfoo',1,{x:574,y:658})
  f2.hp=1
  w.refresh()
  assert.deepEqual([f1,f2,f3].map(e=>[e.x-hunt.x,e.y-hunt.y]),[[70,0],[112,12],[154,-2]])
  assert.ok([f1,f2,f3].every(e=>w.canTarget(0,e)))
  sim.command({action:'attack',ids:[hunt.id],target:f1.id},0)
  let frame0,frame1
  for(let i=0;i<40;i++) {
    sim.step()
    const a=sim.frame(0,{preserveEvents:true})
    if(a.fx.some(e=>e.style==='wc_bounce')) {
      frame0=a
      frame1=sim.frame(1)
      break
    }
    w.events.length=0
  }
  assert.ok(frame0 && frame1)
  const bounces=frame0.fx.filter(e=>e.type==='shot' && e.style==='wc_bounce')
  assert.equal(bounces.length,2)
  assert.ok(bounces.every(b=>b.shooterId===undefined && b.sourceKind===undefined))
  assert.equal(bounces[0].fromId,f1.id)
  assert.equal(bounces[0].targetId,f2.id)
  assert.equal(bounces[1].fromId,f2.id)
  assert.equal(bounces[1].targetId,f3.id)

  // Verify a lethal bounce target removed before shot registration still renders cleanly at its fatal socket.
  const {fx,actors}=vfxStage()
  actors.set(f1.id,{base:{position:new T.Vector3(f1.x,2,f1.y)},e:{id:f1.id,kind:f1.kind}})
  actors.set(f2.id,{base:{position:new T.Vector3(f2.x,2,f2.y)},body:{impactWorld:()=>new T.Vector3(f2.x,21,f2.y)},e:{id:f2.id,kind:f2.kind}})
  const loss=frame0.fx.find(e=>e.type==='blast' && e.subject?.id===f2.id)
  assert.ok(loss)
  const tSec=loss.tick/HZ
  fx.contact(loss,tSec,32)
  actors.delete(f2.id)
  assert.equal(fx.shot(bounces[0],new T.Vector3(f1.x,20,f1.y),new T.Vector3(f2.x,16,f2.y),tSec),true)
  assert.equal(fx.active.at(-1).p.y,21)
  fx.draw(tSec+.04)
  checkBatches(fx,'lethal bounce')
  fx.dispose()

  // Fog check: hidden Gryphon pierces two visible defenders without revealing Gryphon,
  // and a bounce starting inside fog is withheld from the viewer who cannot see its origin.
  const fogArena=arena()
  fogArena.tech.add('Rhhb')
  const gryphon=fogArena.shooter('hgry',0,0)
  const spotter=fogArena.shooter('ewsp',135,0)
  spotter.fieldCloakTicks=3*HZ
  assert.equal(spotter.concealed,true)
  const front=fogArena.add('hfoo',150,0)
  const back=fogArena.add('hfoo',205,0)
  front.sight=90
  back.sight=90
  assert.equal(fogArena.world.sees(1,gryphon),false)
  assert.equal(fogArena.world.sees(1,front),true)
  fogArena.attack(gryphon,front)
  fogArena.advance(2*HZ)
  assert.ok(back.damage>0)
  const defenderView=fogArena.observer.frame(fogArena.world,1,{preserveEvents:true})
  assert.equal(defenderView.fx.some(e=>e.shooterId===gryphon.id || e.x===gryphon.x),false)
  const pierce=defenderView.fx.find(e=>e.style==='wc_pierce')
  assert.ok(pierce)
  assert.equal(pierce.shooterId,undefined)
  assert.equal(pierce.sourceKind,undefined)
  assert.equal(pierce.x,front.x)
  assert.equal(pierce.tx,back.x)

  // If the attacker lost vision of the primary victim before impact, do not leak the fogged start point.
  spotter.hp=0
  gryphon.sight=40
  assert.equal(fogArena.world.sees(0,front),false)
  const attackerBlindView=fogArena.observer.frame(fogArena.world,0)
  assert.equal(attackerBlindView.fx.some(e=>e.style==='wc_pierce'),false)
})

test('P0 world-space weapons, melee whiff vs hit, hidden-source safe styles and blade tracks are deterministic',()=>{
  const {fx,lights}=vfxStage()
  const start=new T.Vector3(440,68,400), end=new T.Vector3(482,18,408)
  const samples=[
    [{type:'shot',id:1,tick:20,sourceKind:'wc3_hgyr',weaponSlot:2,style:'wc_lob',travelSeconds:.2,radius:28},1.08],
    [{type:'shot',id:2,tick:20,sourceKind:'wc3_echm',weaponSlot:1,style:'wc_lob',travelSeconds:.3},1.12],
    [{type:'shot',id:3,tick:20,sourceKind:'wc3_uloc',weaponSlot:1,style:'wc_blight',travelSeconds:.15},1.06],
    [{type:'shot',id:4,tick:20,sourceKind:'wc3_esen',weaponSlot:1,style:'wc_arrow',travelSeconds:.25},1.1],
    [{type:'shot',id:5,tick:20,style:'wc_bounce',travelSeconds:0,missileIndex:1},1.05],
    [{type:'shot',id:6,tick:20,style:'wc_pierce',travelSeconds:0},1.04],
    [{type:'shot',id:7,tick:20,sourceKind:'wc3_ogru',style:'melee',hitDamage:19},1.06],
    [{type:'shot',id:8,tick:20,sourceKind:'wc3_ugho',style:'melee',hitDamage:12},1.05],
    [{type:'shot',id:9,tick:20,sourceKind:'wc3_Edem',style:'melee',hitDamage:24},1.05],
    [{type:'shot',id:10,tick:20,style:'wc_acid',travelSeconds:.3},1.12],
  ]
  const signatures=new Set()
  for(const [event,drawAt] of samples) {
    assert.equal(fx.shot(event,start,end,1),true)
    fx.draw(drawAt)
    const count=checkBatches(fx,event.sourceKind ?? event.style)
    const snap=fx.b.light.pos.array.slice(0,Math.min(24,fx.b.light.count*3)).join(',')
    if(event.id!==10) {
      assert.ok(!signatures.has(count+':'+snap),(event.sourceKind ?? event.style)+' distinct geometry')
      signatures.add(count+':'+snap)
    }
    const paused=fx.b.light.pos.array.slice(0,fx.b.light.count*3)
    fx.draw(drawAt)
    assert.deepEqual(fx.b.light.pos.array.slice(0,fx.b.light.count*3),paused)
    fx.reset()
  }

  // Melee whiff draws only the blade sweep, while a confirmed hit adds contact sparks and pulse light.
  lights.length=0
  fx.shot({type:'shot',id:21,tick:20,sourceKind:'wc3_ogru',style:'melee',hitDamage:0},end,end.clone().setX(506),1)
  fx.draw(1.06)
  const whiffVerts=checkBatches(fx,'cleave whiff')
  assert.equal(lights.length,0)
  fx.reset()
  fx.shot({type:'shot',id:22,tick:20,sourceKind:'wc3_ogru',style:'melee',hitDamage:20},end,end.clone().setX(506),1)
  fx.draw(1.06)
  const hitVerts=checkBatches(fx,'cleave hit')
  assert.ok(hitVerts>whiffVerts && lights.length>0)
  fx.reset()

  // Slow wind-up blade frames stay dark; fast swing frames emit thin razor geometry and scrub deterministically.
  const makeTrack=(speedFactor,scale=1)=>Array.from({length:5},(_,i)=>{
    const t=1+i*.015
    const ang=i*.03*speedFactor
    return {
      t,
      root:new T.Vector3(Math.cos(ang)*8*scale,20*scale,Math.sin(ang)*8*scale),
      tip:new T.Vector3(Math.cos(ang)*22*scale,20*scale,Math.sin(ang)*22*scale),
    }
  })
  fx.b.reset()
  assert.equal(drawBladeTrack(fx.b,makeTrack(1),palette.moon,{time:1.06}),false)
  assert.equal(fx.b.light.count,0)
  assert.equal(drawBladeTrack(fx.b,makeTrack(12,.04),palette.moon,{time:1.06}),true)
  const showcaseCount=fx.b.light.count
  assert.ok(showcaseCount>0)
  fx.b.reset()
  assert.equal(drawBladeTrack(fx.b,makeTrack(12,1),palette.moon,{time:1.06}),true)
  assert.equal(fx.b.light.count,showcaseCount)
  fx.dispose()
})
