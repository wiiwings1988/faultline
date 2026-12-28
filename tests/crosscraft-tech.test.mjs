import test from 'node:test'
import assert from 'node:assert/strict'
import {controls} from '../src/application/actions.ts'
import {World} from '../src/domain/world.ts'
import {Movement} from '../src/domain/movement.ts'
import {Sc2Engine} from '../src/domain/sc2-economy.ts'
import {HZ} from '../src/domain/shared.ts'
import {fieldAction,selectWc3Clip} from '../src/presentation/models/wc3/animation.mjs'
import {
  WC3_DEPENDENCIES as deps, WC3_UNIT_SPECS as specs, WC3_ROSTERS as rosters,
  WC3_ABILITIES as skills, WC3_UPGRADES as tech,
} from '../src/units/wc3-catalog.ts'
import {
  sc2BuildList, sc2TrainList, sc2ResearchList, sc2PrereqMet, missingResearch, SC2_UPGRADES, wcEvolutionCost,
  sc2UnitAbilities,
} from '../src/units/sc2-terran.ts'

// Independent melee fixtures. Each town tier trains the same worker and shares research.
const factions = {
  wc_human: {
    builds:'htow hhou hbar hbla hwtw halt harm hars hlum hgra hvlt', altar:'halt',
    tiers:'hkee hcas', extra:'hgtw hctw hatw', families:21, levels:34, lean:'insight',
    recruits:'hpea Hamg Hmkg Hpal Hblm hfoo hrif hkni hgyr hmtm hmtt hmpr hsor hspt hgry hdhw',
  },
  wc_orc: {
    builds:'ogre otrb obar ofor oalt obea osld otto owtw ovln', altar:'oalt',
    tiers:'ostr ofrt', families:19, levels:29, lean:'devotion',
    recruits:'opeo Obla Ofar Otch Oshd ogru ohun ocat orai okod owyv otbr oshm odoc otau ospm',
  },
  wc_nightelf: {
    builds:'etol emow edos eaom eate eaow eaoe edob etrp eden', altar:'eate',
    tiers:'etoa etoe', families:21, levels:31, lean:'moon_blessing',
    recruits:'ewsp Edem Ekee Emoo Ewar earc esen ebal ehip edot efdr edry edoc emtg echm',
  },
  wc_undead: {
    builds:'unpl uzig usep ugrv uaod utod uslh ubon usap ugol utom', altar:'uaod',
    tiers:'unp1 unp2', extra:'uzg1 uzg2', families:17, levels:27, lean:'march',
    recruits:'uaco Udea Ulic Udre Ucrl ugho ucry ugar umtw uabo uobs unec uban ufro',
  },
}

const kinds = raw=>raw.split(' ').map(code=>'wc3_'+code)
const presets = ['standard','grid']
function arena(race,rules) {
  const seats = [race,'zerg'].map((race,team)=>({
    race,team,side:team,slotIndex:1,rules,kind:'human',name:race,aiProfile:'none',
  }))
  const w = new World('training','sc2','sc2',race,'zerg','04A',seats)
  const engine = new Sc2Engine(w,new Movement(w))
  const add = kind=>w.add(kind,0,{x:440+180*(w.actors.length%8),y:260+165*Math.floor(w.actors.length/8)})
  w.money[0]=w.gas[0]=100000
  const complete = w.upgrades[0]
  function card(b,preset,mode='') {
    const view = a=>({id:a.id,kind:a.kind,team:0,hp:a.hp,build:1,rules,order:'idle',heroView:w.heroes.snapshot(a,0)})
    const buttons = controls([view(b)],'sc2','sc2',mode,w.actors.map(view),[...complete],preset)
    const keys = buttons.map(a=>a.key)
    assert.equal(new Set(keys).size,keys.length,b.kind+' / '+preset+' / '+keys.join(','))
    return buttons
  }
  function research(b,id) {
    const info = SC2_UPGRADES[id]
    const money=w.money[0], gas=w.gas[0]
    assert.ok(engine.startResearch([b],id,0),b.kind+' / '+id+' / '+w.noteFor(0))
    assert.deepEqual([money-w.money[0],gas-w.gas[0]],[info.cost,info.gas])
    for (let tick=1;tick<=info.time*HZ;tick++) {
      w.tick++
      engine.stepActor(b,()=>{},()=>{})
      if (tick===info.time*HZ-1) assert.ok(!complete.has(id),id+' early')
    }
    assert.ok(complete.has(id),id+' late')
  }
  return {w,engine,add,complete,card,research}
}

for (const [race,f] of Object.entries(factions)) for (const rules of ['warcraft','starcraft']) {
  test(race+' / '+rules+' reachable build, training and research menus',()=>{
    const {w,engine,add,complete,card,research} = arena(race,rules)
    const roster = rosters[race]
    const worker = add(roster.worker)
    const wc = rules==='warcraft'
    const expected = kinds(f.builds).filter(k=>wc || k!=='wc3_'+f.altar)
    const pages = ['basic','advanced']
    assert.deepEqual(pages.flatMap(p=>sc2BuildList(p,race,rules).map(b=>b.kind)),expected)
    for (const preset of presets) {
      const menu = pages.flatMap(page=>card(worker,preset,'menu:'+page))
      assert.deepEqual(menu.filter(a=>a.id.startsWith('build:')).map(a=>a.kind),expected)
    }
    // Resolve the graph starting with one town. Do not let a circular
    // prerequisite pass just because every building was added to the world.
    const owned = new Set([roster.base,'rule:'+rules])
    const all = new Map([[roster.base,add(roster.base)]])
    for (let round=0;round<10;round++) {
      const size = all.size
      const next = [...expected,...[...all.keys()].flatMap(kind=>deps[kind].upgradesTo)]
      for (const kind of next) if (!owned.has(kind) && sc2PrereqMet(specs[kind].prereq,owned)) {
        all.set(kind,add(kind))
        owned.add(kind)
      }
      if (all.size===size) break
    }
    assert.deepEqual(new Set(all.keys()),new Set([...expected,...kinds(f.tiers),...(f.extra?kinds(f.extra):[])]))
    const trained = new Set(), families = new Set()
    for (const [kind,b] of all) {
      const train = sc2TrainList(kind)
      for (const preset of presets) {
        const ids = new Set(card(b,preset).map(a=>a.id))
        for (const unit of train) assert.ok(ids.has('train:'+unit.kind),kind+' / '+unit.kind)
        for (const up of sc2ResearchList(kind,undefined,complete)) assert.ok(ids.has('research:'+up.id),kind+' / '+up.id)
        for (const target of deps[kind].upgradesTo) assert.ok(ids.has('ability:evolve:'+target),kind+' / '+target)
      }
      for (const {kind} of train) {
        assert.ok(engine.enqueueTrain([b],kind,0),b.kind+' / '+kind+' / '+w.noteFor(0))
        assert.equal(b.factory.cancel(),kind)
        trained.add(kind)
      }
      for (const id of deps[kind].researches) families.add(id)
    }
    assert.deepEqual(trained,new Set(kinds(f.recruits).filter(k=>wc || !specs[k].hero)))
    assert.equal(families.size,f.families)
    const pending = new Set([...families].flatMap(id=>Array.from({length:tech[id].maxLevel},
      (_,i)=>i?id+'_'+(i+1):id)))
    assert.equal(pending.size,f.levels)
    if (!wc) {
      pending.add(f.lean)
      if (race==='wc_orc') {
        pending.delete('Rorb')
        const forge = all.get('wc3_ofor')
        assert.ok(!card(forge,'grid').some(a=>a.id==='research:Rorb'))
        assert.equal(engine.startResearch([forge],'Rorb',0),false)
      }
    }
    for (let round=0;round<6 && pending.size;round++) {
      const before = pending.size
      for (const [kind,b] of all) for (const up of sc2ResearchList(kind,undefined,complete)) {
        if (missingResearch(up,owned,complete)) continue
        assert.ok(pending.delete(up.id),up.id)
        research(b,up.id)
      }
      if (before===pending.size) break
    }
    assert.deepEqual([...pending],[])
    for (const kind of all.keys()) assert.deepEqual(sc2ResearchList(kind,undefined,complete),[])
  })
}

for (const [race,facility,base,upgrade,raw,form,cost,gas,seconds] of [
  ['wc_human','harm','hcas','Rhrt','hmtt','hrtt',195,60,55],
  ['wc_orc','obar','ofrt','Robk','ohun','otbk',140,20,22],
]) {
  test(upgrade+' replaces the producer slot and queues the upgraded form at the native price',()=>{
    const {w,engine,add,complete,card,research} = arena(race,'warcraft')
    const site = add('wc3_'+facility)
    add(race==='wc_human'?'wc3_hbla':'wc3_ofor')
    assert.equal(engine.startResearch([site],upgrade,0),false)
    add('wc3_'+base)
    const oldKind = 'wc3_'+raw, newKind='wc3_'+form
    assert.equal(engine.enqueueTrain([site],newKind,0),false)
    const before = presets.map(p=>card(site,p).find(c=>c.kind===oldKind).key)
    research(site,upgrade)
    assert.equal(sc2TrainList(site.kind,'sc2',[],complete).some(u=>u.kind===oldKind),false)
    assert.deepEqual(presets.map(p=>card(site,p).find(c=>c.kind===newKind).key),before)
    for (const kind of [oldKind,newKind]) {
      const money=w.money[0], gasPaid=w.gas[0]
      assert.ok(engine.enqueueTrain([site],kind,0))
      assert.deepEqual([money-w.money[0],gasPaid-w.gas[0]],[cost,gas])
      assert.deepEqual(site.factory.jobs,[newKind])
      for (let i=1;i<seconds*HZ;i++) assert.equal(site.factory.step(),undefined)
      assert.equal(site.factory.step(),newKind)
    }
  })
}

test('rank-specific requirements, actor alternatives, town and tower costs',()=>{
  const missing = (key,structures,done)=>!!missingResearch(SC2_UPGRADES[key],new Set(structures),new Set(done))
  assert.ok(missing('Reeb',[],['Redc']))
  assert.ok(!missing('Reeb',[],['Redc_2']))
  assert.ok(!missing('Reec',[],['Redt']))
  assert.deepEqual(skills.Arav.requires,['Redt'])
  assert.deepEqual(skills.Acyc.requires,['Redt_2'])
  for (const [skill,upgrade] of Object.entries({Aihn:'Rhpm',Aion:'Ropm',Aien:'Repm',Aiun:'Rupm'})) {
    assert.deepEqual(skills[skill].requires,[upgrade])
  }
  assert.ok(missing('Rhme_2',['wc3_htow'],['Rhme']))
  assert.ok(!missing('Rhme_2',['wc3_hcas'],['Rhme']))
  assert.ok(missing('Rhme_3',['wc3_hcas'],['Rhme']))
  assert.deepEqual(['Rhme','Rhme_2','Rhme_3'].map(k=>SC2_UPGRADES[k].name),['钢铁铸剑','精钢铸剑','秘银铸剑'])
  assert.ok(sc2PrereqMet(['wc3_ohun'],new Set(['wc3_otbk'])))
  assert.ok(!sc2PrereqMet(['wc3_ohun'],new Set(['wc3_obar'])))
  for (const [race,f] of Object.entries(factions)) {
    const [t2,t3]=kinds(f.tiers)
    assert.ok(sc2PrereqMet([rosters[race].base,t2],new Set([t3])))
    assert.ok(!sc2PrereqMet(specs[t3].prereq,new Set([t2,'rule:warcraft'])))
    assert.ok(sc2PrereqMet(specs[t3].prereq,new Set([t2,'rule:starcraft'])))
    for (const hero of rosters[race].heroes) assert.deepEqual(deps[hero].heroRequirements,[[],[t2],[t3]])
  }
  for (const [source,target,cost,gas,time] of [
    ['htow','hkee',320,210,140],['hkee','hcas',320,210,140],
    ['hwtw','hgtw',70,50,50],['hwtw','hatw',70,50,50],['hwtw','hctw',120,100,65],
    ['ogre','ostr',315,190,140],['ostr','ofrt',325,190,140],
    ['etol','etoa',320,180,140],['etoa','etoe',330,200,140],
    ['unpl','unp1',320,210,140],['unp1','unp2',325,230,140],
    ['uzig','uzg1',145,40,35],['uzig','uzg2',100,20,30],
  ]) assert.deepEqual(wcEvolutionCost('wc3_'+source,'wc3_'+target,'warcraft'),{cost,gas,time},target)
})

test('source-only slots, detector research and model forms survive catalog projection',()=>{
  for (const [raw,active] of [['hgyr',1],['hmtt',1],['echm',2]]) {
    const spec = specs['wc3_'+raw]
    assert.deepEqual(spec.weaponSlots.map(s=>s.slot),[1,2])
    assert.deepEqual(spec.weapons.map(s=>s.slot),[active])
  }
  const castle = specs.wc3_hcas
  assert.deepEqual([castle.repairCost,castle.repairLumber,castle.repairTime],[1065,625,120])
  assert.equal(specs.wc3_oeye.detectorRange,412.5)
  for (const kind of kinds('hwtw hctw hatw hgtw')) {
    assert.equal(specs[kind].detectorRange,337.5)
    assert.equal(specs[kind].detectorUpgrade,'Rhse')
  }
  const clip = (raw,uprooted=false)=>selectWc3Clip(clips,specs['wc3_'+raw],'stand',{uprooted})
  const clips = new Map(['stand','stand alternate 1','stand upgrade first','stand upgrade second',
    'stand upgrade third attack ready','stand upgrade alternate second'].map(n=>[n,n]))
  for (const raw of ['hrtt','otbk','edcm','ubsp','ugrm']) assert.equal(clip(raw),'stand alternate 1')
  assert.equal(clip('etoe'),'stand upgrade alternate second')
  assert.equal(clip('etoe',true),'stand upgrade second')
  assert.equal(clip('hatw'),'stand upgrade third attack ready')
  assert.equal(clip('uzg1'),'stand upgrade first')
})

test('root transitions leave the correct form and shared meshes select the right weapon',()=>{
  const clips = new Map(['birth','stand alternate 1','morph','morph alternate','morph upgrade alternate second',
    'morph upgrade second','attack one','attack two','attack alternate one','attack alternate two',
    'attack spell alternate two'].map(n=>[n,n]))
  const clip = (raw,e,fire=false)=>selectWc3Clip(clips,specs['wc3_'+raw],
    fieldAction(specs['wc3_'+raw],e,fire,false),e)
  assert.equal(clip('eaom',{build:.5}),'birth')
  assert.equal(clip('eaom',{spell:'Morph'}),'morph alternate')
  assert.equal(clip('etoe',{spell:'Morph'}),'morph upgrade alternate second')
  assert.equal(clip('etoe',{uprooted:true,spell:'Morph Alternate'}),'morph upgrade second')
  assert.equal(clip('hgyr',{aimAir:true},true),'attack one')
  assert.equal(clip('hgyr',{},true),'attack two')
  assert.equal(clip('hrtt',{aimAir:true},true),'attack alternate two')
  assert.equal(clip('hrtt',{},true),'attack alternate one')
  assert.equal(clip('Nalc',{heroView:{chemicalRage:true}}),'stand alternate 1')
  assert.equal(clip('Nalc',{heroView:{chemicalRage:true},aimAir:true},true),'attack spell alternate two')
})

test('Goblin Laboratory stock and eight-space Zeppelin use the original transport data',()=>{
  const {w,engine,complete} = arena('wc_human','warcraft')
  assert.deepEqual(deps.wc3_ngad.sellUnits,kinds('ngsp nzep ngir'))
  const unit = specs.wc3_nzep
  assert.deepEqual([unit.stockMax,unit.stockInitial,unit.stockStartSec,unit.stockRegenSec],[1,1,440,30])
  assert.equal(unit.cargoCap,8)
  const ship = w.add('wc3_nzep',0,{x:520,y:400})
  const cargo = kinds('hmtt hmtt hfoo').map(kind=>w.add(kind,0,{x:530,y:400}))
  w.refresh()
  engine.issue({action:'load',target:ship.id,ids:cargo.map(a=>a.id)},0)
  for (const a of cargo) engine.stepActor(a,()=>{},()=>{})
  assert.deepEqual(ship.cargoIds,cargo.slice(0,2).map(a=>a.id))
  const [unload] = sc2UnitAbilities(ship.kind,true,false,false,ship.cargoIds.length,complete)
  assert.equal(unload.id,'unload_all')
  engine.issue({action:'ability',ability:unload.id,ids:[ship.id]},0)
  assert.ok(cargo.every(a=>a.garrisonId===undefined))
  assert.deepEqual(ship.cargoIds,[])
})
