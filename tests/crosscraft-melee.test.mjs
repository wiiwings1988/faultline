import test from 'node:test'
import assert from 'node:assert/strict'
import {Sim} from '../src/domain/sim.ts'
import {D,HZ,DAY_TICKS,nightAt,blightRadius,isFactionBase} from '../src/domain/shared.ts'
import {FACTIONS,sc2BuildList,sc2TrainList,isSc2WorkerKind} from '../src/units/sc2-terran.ts'
import {controls} from '../src/application/actions.ts'
import {crossDamage} from '../src/domain/crosscraft/battle.ts'
import {World} from '../src/domain/world.ts'

const seats = (race,rules) => [race,'zerg'].map((id,team)=>({
  team,side:team,race:id,rules,kind:'human',name:id,aiProfile:'none',slotIndex:1,
}))
const create = (race,rules) => new Sim('sc2','ashes','sc2',race,'zerg','none',undefined,seats(race,rules),'legacy',22)

test('each faction opens with a productive base, economy and the correct construction card on both rulesets',()=>{
  for (const rules of ['starcraft','warcraft']) for (const race of Object.keys(FACTIONS)) {
    const sim = create(race,rules)
    const frame = sim.frame()
    const own = frame.entities.filter(e=>e.team===0)
    const base = own.find(a=>isFactionBase(a.kind))
    const worker = own.find(a=>isSc2WorkerKind(a.kind))
    const label = race + ' / ' + rules
    assert.ok(base && worker,label)
    assert.equal(frame.rules,rules)
    assert.ok(sc2TrainList(base.kind).some(t=>t.kind===worker.kind),label)
    const builds = ['basic','advanced'].flatMap(page=>{
      const card = controls([worker],'sc2','sc2','menu:'+page,frame.entities,frame.upgrades,'grid')
      const list = card.filter(c=>c.kind).map(c=>c.kind)
      assert.deepEqual(list,sc2BuildList(page,race,rules).map(c=>c.kind),label)
      return list
    })
    const altars = builds.filter(k=>sc2TrainList(k).some(t=>t.kind.startsWith('scx_hero_')||/^wc3_[A-Z]/.test(t.kind)))
    // A shared SC altar now has two intentional entry points. Each page
    // must expose it once, and both must lead to exactly the same building.
    assert.equal(new Set(altars).size,rules==='warcraft'?1:0,label)
    assert.equal(altars.length,rules==='warcraft'?(race.startsWith('wc_')?1:2):0,label)
    assert.equal(frame.entities.some(e=>e.kind==='wc3_ntav'),rules==='warcraft',label)
    assert.equal(frame.entities.some(e=>e.kind==='wc3_ngme'),rules==='warcraft',label)
    for(let tick=0;tick<HZ*20;tick++) sim.step()
    const after = sim.frame()
    assert.ok(after.money>frame.money,label+' failed to return the main resource')
    if(rules==='warcraft') assert.ok(after.gas>frame.gas,label+' failed to return lumber')
    assert.equal(after.kills,0,label)
    assert.ok(!after.fx.some(f=>f.type==='hurt' && f.team===0),label+' camp attacks a starting mine')
  }
})

test('upkeep follows the living population and only primary deliveries are taxed',()=>{
  const w=new World('training','sc2','sc2','wc_human','zerg','04A',seats('wc_human','warcraft'))
  const base=w.add('wc3_htow',0,{x:300,y:300})
  w.money[0]=0
  for(let n=0;n<16;n++) w.add('wc3_hhou',0,{x:500,y:150+n*70})
  assert.equal(w.population(0).cap,100)
  for(let i=1;i<=81;i++) {
    w.add('wc3_hpea',0,{x:400,y:400})
    if(i===50) {
      base.factory.enqueue('wc3_hpea')
      w.collect(0,10,4)
      assert.equal(w.money[0],10)
      base.factory.cancel()
    }
    if(i===51) w.collect(0,10,4)
    if(i===81) w.collect(0,10,4)
  }
  assert.equal(w.money[0],21)
  assert.equal(w.gas[0],12)
})

test('cross-faction armor, independent blight and phase-driven sight use the same match clock',()=>{
  const w=new World('training','sc2','sc2','wc_undead','zerg','04A',seats('wc_undead','warcraft'))
  const base=w.add('wc3_unpl',0,{x:300,y:300})
  const ghoul=w.add('wc3_ugho',0,{x:400,y:300})
  const ling=w.add('sc2_zergling',1,{x:600,y:300})
  assert.ok(blightRadius(base)>0)
  assert.equal(blightRadius(ling),0)
  assert.ok(crossDamage(ghoul,ling,20,4)<crossDamage(ghoul,ling,20,0))
  const daytime=ling.sight
  w.tick=DAY_TICKS
  w.updateSight(ling)
  assert.ok(nightAt(w.tick))
  assert.ok(ling.sight<daytime && ling.sight>0)
  assert.equal(D[ling.kind].sight,daytime)
  assert.throws(()=>new World('ashes','sc2','sc2','wc_undead','zerg','04A',
    [seats('wc_undead','warcraft')[0],seats('wc_undead','starcraft')[1]]),/规则/)
})
