import assert from 'node:assert/strict'
import test from 'node:test'
import {Sc2Combat} from '../src/domain/sc2-combat.ts'
import {Movement} from '../src/domain/movement.ts'
import {Sim} from '../src/domain/sim.ts'
import {D, HZ, siteAllowed, trainingCost, trainingGas} from '../src/domain/shared.ts'
import {isWispBuilding, WC3_DEPENDENCIES} from '../src/units/wc3-catalog.ts'
import {wcEvolutionCost} from '../src/units/sc2-terran.ts'
import {applyFrameDelta, encodeFrameDelta} from '../src/platform/net-protocol.ts'

function match(rules='warcraft',race='wc_nightelf') {
  const seats=[race,'wc_human'].map((race,team)=>({
    race,team,side:team,slotIndex:1,name:race,rules,kind:'human',aiProfile:'none',
  }))
  const sim = new Sim('sc2','ashes','sc2',race,'wc_human','none',undefined,seats,'legacy',17,true)
  const world = sim.world
  const own = kind=>world.actorsForTeam(0).filter(a=>a.kind===kind && a.hp>0)
  const cmd = (unit,action,opts={})=>sim.command({action,ids:[unit.id],...opts})
  function advance(ticks) {
    for (let i=0;i<ticks;i++) sim.step()
  }
  return {sim,world,own,cmd,advance}
}

test('a bound mine has unique work slots, no return trips and one persistent reserve',()=>{
  const {world,own,sim,cmd,advance} = match()
  const [base] = own('wc3_etol')
  const [mine] = own('wc3_egol')
  const source = world.find(mine.hostGeyserId)
  assert.equal(base.id,mine.entangledBy)
  advance(16*HZ)
  const workers = own('wc3_ewsp')
  const tap = workers.find(e=>e.order.target!==mine.id)
  const tree = world.find(tap.order.target)
  assert.equal(tree.resource.appearance,'tree')
  const stock = tree.hp
  const [gold,wood] = [world.money[0],world.gas[0]]
  const positions = workers.map(a=>[a.x,a.y])
  advance(9*HZ)
  assert.deepEqual(workers.map(a=>[a.x,a.y]),positions)
  assert.ok(world.money[0]>gold && world.gas[0]>wood)
  assert.equal(tree.hp,stock)
  assert.equal(workers.every(e=>!e.harvester.cargo && !e.harvester.gasCargo),true)
  cmd(tap,'harvest',{target:mine.id})
  advance(16*HZ)
  assert.equal(new Set(workers.map(a=>a.harvester.boundSlot)).size,5)
  assert.ok(workers.every(a=>a.invulnerable && !world.canTarget(1,a)))
  assert.ok(workers.every(a=>!world.heroes.snapshot(a,0)?.actions?.length))
  assert.equal(sim.frame().entities.find(a=>a.id===mine.id).workers,5)
  const reserve = mine.geyserReserve
  const balance = world.money[0]
  assert.equal(source.geyserReserve,reserve)
  cmd(base,'ability',{ability:'ancient_root'})
  advance(2.5*HZ-1)
  assert.equal(base.uprooted,false)
  assert.equal(own('wc3_egol').length,1)
  advance(1)
  assert.equal(own('wc3_egol').length,0)
  assert.equal(source.geyserReserve,mine.geyserReserve)
  assert.ok(reserve-source.geyserReserve>=0)
  assert.equal(reserve-source.geyserReserve,world.money[0]-balance)
  assert.equal(base.uprooted,true)
  assert.ok(workers.every(a=>!a.harvester.activelyWorking && !a.invulnerable))
  assert.ok(sim.frame().entities.some(a=>a.id===source.id))
  cmd(base,'ability',{ability:'ancient_root'})
  advance(2.5*HZ)
  assert.ok(!base.uprooted)
  assert.equal(own('wc3_egol')[0].ready,false)
  advance(3*HZ)
  const [replacement] = own('wc3_egol')
  assert.equal(own('wc3_egol').length,1)
  assert.ok(replacement.ready)
  assert.equal(replacement.geyserReserve,mine.geyserReserve)
  assert.equal(replacement.hostGeyserId,source.id)
  cmd(tap,'harvest',{target:replacement.id})
  replacement.geyserReserve=2
  const before = world.money[0]
  advance(5*HZ)
  assert.equal(source.geyserReserve,0)
  assert.equal(world.money[0]-before,2)
  assert.equal(own('wc3_egol').length,0)
  assert.ok(!tap.harvester.activelyWorking)
})

test('selection of a tree by a wisp channels under Warcraft rules, while StarCraft rules treat trees as unharvestable scenery',()=>{
  // 1) Warcraft rules: Wisp channels lumber at the tree without depleting it
  {
    const {world,cmd,own,advance,sim} = match('warcraft')
    const [base] = own('wc3_etol')
    const closest = world.actors.filter(a=>a.resource?.appearance==='tree')
      .sort((a,b)=>Math.hypot(a.x-base.x,a.y-base.y)-Math.hypot(b.x-base.x,b.y-base.y))[0]
    const [wisp] = own('wc3_ewsp')
    cmd(wisp,'harvest',{target:closest.id})
    advance(20*HZ)
    const snap = sim.frame().entities.find(e=>e.id===wisp.id)
    assert.equal(snap.target,closest.id)
    assert.equal(snap.boundSlot,0)
    assert.ok(snap.gathering)
    assert.equal(closest.hp,closest.resource.capacity)
    cmd(wisp,'move',{x:base.x,y:base.y-100})
    advance(1)
    assert.equal(wisp.harvester.boundSlot,undefined)
  }
  // 2) StarCraft rules: trees carry role='none' and yield zero minerals
  {
    const {world,cmd,own,advance,sim} = match('starcraft')
    const [base] = own('wc3_etol')
    const tree = world.actors.find(a=>a.resource?.appearance==='tree')
    assert.equal(tree.resource.role,'none')
    const [wisp] = own('wc3_ewsp')
    cmd(wisp,'hold')
    advance(1)
    cmd(wisp,'harvest',{target:tree.id})
    advance(10*HZ)
    assert.notEqual(wisp.order?.target,tree.id)
    assert.ok(/不产资源/.test(sim.frame().note ?? '') || wisp.order?.action === 'hold')
  }
})

test('losing an occupied tree keeps a wisp on nearby lumber, with no protection outside the mine',()=>{
  const {world,own,advance,cmd} = match()
  advance(16*HZ)
  const [mine] = own('wc3_egol')
  const workers = own('wc3_ewsp')
  const tap = workers.find(e=>e.harvester.boundSource==='tree')
  const old = world.find(tap.order.target)
  cmd(mine,'ability',{ability:'wisp_release'})
  assert.ok(workers.every(a=>!a.invulnerable))
  old.hp = 0
  world.refresh()
  advance(12*HZ)
  assert.notEqual(tap.order.target,old.id)
  assert.equal(world.find(tap.order.target).resource.appearance,'tree')
  assert.equal(tap.harvester.boundSource,'tree')
  assert.equal(tap.invulnerable,false)
})

test('the protector fires at ground and air when rooted, but only attacks in melee when uprooted',()=>{
  const {world,own} = match()
  const [base] = own('wc3_etol')
  const combat = new Sc2Combat(world,new Movement(world))
  const tower = world.add('wc3_etrp',0,{x:base.x+170,y:base.y})
  const foot = world.add('wc3_hfoo',1,{x:tower.x+170,y:tower.y})
  const air = world.add('sc2_overlord',1,{x:tower.x+150,y:tower.y+70})
  world.refresh()
  const strike = target=>{
    tower.finish(true)
    tower.cooldown = tower.cooldownAir = 0
    tower.enqueue({action:'attack',target:target.id})
    const previous = target.damage
    combat.engage(tower)
    assert.equal(target.damage,previous,'the swing and projectile must not resolve on command')
    for (let i=0;i<2*HZ;i++) {
      world.tick++
      combat.stepWeapons()
      if (i<6) assert.equal(target.damage,previous,'attack point not reached')
    }
    return target.damage > previous
  }
  assert.ok(strike(foot))
  assert.ok(strike(air))
  tower.uprooted = true
  assert.equal(strike(air),false)
  assert.equal(strike(foot),false)
  foot.x = tower.x + 45
  foot.y = tower.y
  assert.ok(strike(foot))
})

test('the same building investment is counted once on tier changes and research follows tier unlocks',()=>{
  const {world,cmd,advance,own} = match('warcraft','wc_human')
  const [hall] = own('wc3_htow')
  const smith = world.add('wc3_hbla',0,{x:hall.x-210,y:hall.y})
  world.money[0]=3000
  world.gas[0]=2000
  world.upgrades[0].add('Rhme')
  cmd(smith,'research',{upgrade:'Rhme_2'})
  assert.equal(smith.researchJob,undefined)
  const upgrade = wcEvolutionCost(hall.kind,'wc3_hkee','warcraft')
  assert.equal(upgrade.cost,320)
  assert.equal(upgrade.gas,210)
  cmd(hall,'ability',{ability:'evolve:wc3_hkee'})
  assert.equal(world.money[0],2680)
  assert.equal(world.gas[0],1790)
  cmd(hall,'cancel')
  assert.equal(world.money[0],2680+Math.floor(320*.75))
  assert.equal(world.gas[0],1790+Math.floor(210*.75))
  cmd(hall,'ability',{ability:'evolve:wc3_hkee'})
  advance(D.wc3_hkee.time*HZ)
  assert.equal(hall.kind,'wc3_hkee')
  cmd(smith,'research',{upgrade:'Rhme_2'})
  assert.equal(smith.researchJob,'Rhme_2')
})

test('temporary night and visible blight travel and clear with the player delta',()=>{
  const {sim,world,advance,own} = match()
  const [base] = own('wc3_etol')
  const initial = sim.frame()
  world.blightZones.push({x:base.x,y:base.y,r:150,until:35},{x:50,y:10,r:120,until:45})
  world.moonUntil=35
  advance(20)
  const active=applyFrameDelta(initial,encodeFrameDelta(initial,sim.frame()).patch)
  assert.equal(active.moonUntil,35)
  assert.equal(active.blightZones.length,1)
  advance(31)
  const day=applyFrameDelta(active,encodeFrameDelta(active,sim.frame()).patch)
  assert.equal(day.moonUntil,undefined)
  assert.equal(day.blightZones,undefined)
})

// Place with the same footprint checks as a player. Keep other workers
// stationary so passive resource income cannot hide a refund error.
function construction(rules,kind) {
  const game=match(rules)
  const {world,own,cmd}=game
  const [worker]=own('wc3_ewsp')
  for(const unit of own('wc3_ewsp')) cmd(unit,'hold')
  world.money[0]=world.gas[0]=5000
  world.cheats.mapRevealed=true
  world.cheats.freeTech=true
  const [hall]=own('wc3_etol')
  function freePlot() {
    for(let r=180;r<=640;r+=40) for(let i=0;i<24;i++){
      const p={x:hall.x+Math.cos(i*Math.PI/12)*r,y:hall.y+Math.sin(i*Math.PI/12)*r}
      if(siteAllowed(kind,p,world.actors,0,world.map,world.creep,true) &&
          world.nav.clear(p,{x:p.x+45,y:p.y},[],12) &&
          !world.actors.some(a=>a.mobile && Math.hypot(a.x-p.x,a.y-p.y)<90))return p
    }
    assert.fail('no open plot for '+kind)
  }
  const p=freePlot()
  worker.x=p.x+44
  worker.y=p.y
  const pop=world.population(0).pop
  const before=own('wc3_ewsp').length
  cmd(worker,'build',{kind,...p})
  const site=world.find(worker.order?.target)
  assert.equal(site?.kind,kind)
  return {...game,worker,site,freePlot,pop,before}
}

for(const rules of ['warcraft','starcraft']) {
  for(const kind of ['wc3_emow','wc3_eaom']) {
    test(rules+' '+kind+' absorbs its wisp inside the footprint and keeps it after completion',()=>{
      const {world,sim,worker,site,pop,own,before,advance}=construction(rules,kind)
      advance(1)
      assert.equal(site.started,false)
      assert.equal(world.find(worker.id),worker)
      assert.equal(world.population(0).pop,pop)
      advance(2*HZ)
      assert.ok(site.started && site.build>0 && site.build<1)
      assert.equal(world.findAny(worker.id),undefined)
      assert.equal(own('wc3_ewsp').length,before-1)
      assert.equal(world.population(0).pop,pop-1)
      assert.equal(worker.fatalDeathType,'remove')
      assert.equal(world.kills[1],0)
      assert.ok(!sim.frame().entities.some(e=>e.id===worker.id))
      site.build=.99999
      advance(1)
      assert.ok(site.ready)
      assert.equal(own('wc3_ewsp').length,before-1)
    })
  }
  test(rules+' returns exactly one wisp only on cancellation of an absorbed foundation',()=>{
    const {world,worker,site,own,cmd,advance,before}=construction(rules,'wc3_emow')
    advance(2*HZ)
    assert.ok(site.started)
    const gold=world.money[0],wood=world.gas[0]
    cmd(site,'cancel')
    cmd(site,'cancel')
    assert.equal(own('wc3_ewsp').length,before)
    assert.equal(world.findAny(worker.id),undefined)
    assert.equal(world.money[0],gold+Math.floor(trainingCost(site.kind,rules)*.75))
    assert.equal(world.gas[0],wood+Math.floor(trainingGas(site.kind,rules)*.75))
  })
}

test('wisp orders cannot reserve two paid sites, and stopping in transit retains the original worker',()=>{
  const {worker,site,world,freePlot,before,cmd,own,advance}=construction('warcraft','wc3_eate')
  const funds=[world.money[0],world.gas[0]]
  cmd(worker,'build',{kind:'wc3_eate',...freePlot(),append:true})
  assert.equal(own('wc3_eate').length,1)
  assert.deepEqual([world.money[0],world.gas[0]],funds)
  cmd(worker,'stop')
  advance(1)
  assert.equal(world.find(site.id),undefined)
  assert.equal(world.find(worker.id),worker)
  assert.equal(own('wc3_ewsp').length,before)
  assert.deepEqual([world.money[0],world.gas[0]],[5000,5000])
})

test('enemy destruction cannot release a merged wisp, and tree upgrades and entanglement never absorb one',()=>{
  const {own,site,advance,before}=construction('warcraft','wc3_emow')
  advance(2*HZ)
  assert.ok(site.started)
  site.accumulateDamage(site.maxHp+1,'explosive','blast')
  advance(1)
  assert.equal(own('wc3_ewsp').length,before-1)
  assert.equal(WC3_DEPENDENCIES.wc3_ewsp.builds.length,10)
  for(const k of WC3_DEPENDENCIES.wc3_ewsp.builds) assert.ok(isWispBuilding(k))
  for(const k of ['wc3_egol','wc3_etoa','wc3_etoe','wc3_halt']) assert.equal(isWispBuilding(k),false)
})
