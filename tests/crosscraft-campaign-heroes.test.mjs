import test from 'node:test'
import assert from 'node:assert/strict'
import {Sim} from '../src/domain/sim.ts'
import {HZ,D} from '../src/domain/shared.ts'
import {experienceSteps,grantExperience} from '../src/domain/crosscraft/hero-state.ts'
import {SC_HERO_SPECS,SC_HERO_UNIT_KINDS,scHeroBuildingsFor} from '../src/units/sc-hero-catalog.ts'
import {sc2TrainList} from '../src/units/sc2-terran.ts'
import {controls} from '../src/application/actions.ts'

function game(race,rules='warcraft'){
  const seats=[race,'wc_human'].map((r,team)=>({race:r,team,side:team,rules,kind:'human',slotIndex:1,aiProfile:'none',name:r}))
  const sim=new Sim('sc2','training','sc2',race,'wc_human','none',undefined,seats,'legacy',22)
  const w=sim.world
  const order=(a,action,extra={})=>sim.command({ids:[a.id],action,...extra},a.team)
  const cast=(a,name,target)=>order(a,'ability',{ability:'hero:'+name,target:target?.id,x:target?.x,y:target?.y})
  const step=n=>{for(let i=0;i<n;i++){sim.step();sim.flushEvents()}}
  const view=a=>sim.frame(0,{preserveEvents:true}).entities.find(e=>e.id===a.id)
  return {sim,w,order,cast,step,view}
}

for (const race of ['terran','zerg','protoss'])test(race+' altar hotkeys, worker card, recruitment roster and rule gating',()=>{
  const [altar]=scHeroBuildingsFor(race)
  for(const rules of ['warcraft','starcraft']){
    const {sim}=game(race,rules)
    const frame=sim.frame(0,{preserveEvents:true})
    const worker=frame.entities.find(a=>a.team===0&&['sc2_scv','sc2_drone','sc2_probe'].includes(a.kind))
    for(const preset of ['grid','standard'])for(const menu of ['menu:basic','menu:advanced']){
      const actions=controls([worker],'sc2','sc2',menu,frame.entities,[],preset)
      const choice=actions.find(c=>c.id==='build:'+altar)
      assert.equal(!!choice,rules==='warcraft')
      if(!choice)continue
      assert.match(choice.label,/祭坛/)
      assert.match(choice.tip,/招募和复活/)
      assert.equal(choice.iconKey,altar)
      assert.equal(actions.filter(c=>c.key===choice.key).length,1)
      assert.equal(actions.filter(c=>c.slot===choice.slot).length,1)
      assert.equal(sc2TrainList(altar).length,4)
    }
  }
})

// Spawn the altar and supply field so that the fixture exercises each recruit
// independently. No free-training flag, simulated death hooks or tick jumps.
for (const kind of SC_HERO_UNIT_KINDS) {
  const hero=SC_HERO_SPECS[kind], [site,shop]=scHeroBuildingsFor(hero.race)
  test(hero.name+' / paid resurrection restores attributes, ranks, inventory, queue and normal form',()=>{
    const {sim,w,order,cast,step,view}=game(hero.race)
    w.money[0]=w.gas[0]=4500
    const altar=w.add(site,0,{x:680,y:680})
    const vendor=w.add(shop,0,{x:805,y:680})
    if(hero.race==='protoss')w.add('sc2_pylon',0,{x:722,y:539})
    w.refresh()
    const population=w.population(0).pop
    const active=()=>w.actorsForTeam(0).filter(u=>u.kind===kind&&u.hero&&u.hp>0)
    const train=()=>order(altar,'train',{kind})
    assert.ok(view(altar).firstHeroFree)
    train()
    assert.equal(altar.freeRecruit,kind)
    assert.equal(w.population(0).pop,population+5)
    step(55*HZ-1)
    assert.equal(active().length,0)
    step(1)
    const [a]=active()
    assert.ok(a?.ready,'first recruit '+w.note)
    assert.equal(a.energy,100)
    order(a,'hold')
    const state=w.heroes.heroes.get(a.id)
    assert.ok(state)
    // Pre-seed XP through the production level-up function. Keep a spare
    // skill point and equipment to catch a partial reset on resurrection.
    grantExperience(a,state,experienceSteps[5]+43)
    const [q,f,e,r]=hero.abilities
    for (const id of [q,f,q,e,r])cast(a,'learn:'+id)
    assert.equal(state.points,1)
    a.x=800;a.y=791
    cast(a,'buy:'+vendor.id+':prvt')
    assert.ok(state.items.some(k=>k.id==='prvt'),'purchased item')
    const old=view(a).heroView
    const attributes=[a.maxHp,a.maxShields,a.maxEnergy,w.heroes.armorBonus(a),w.heroes.attackBonus(a)]
    const ranks=Array.from(state.ranks)
    a.energy=a.maxEnergy
    if(kind==='scx_hero_bastion'||kind==='scx_hero_weaver'){
      cast(a,'cast:'+r)
      step(HZ+1)
      assert.equal(a.scForm,kind==='scx_hero_bastion'?'odin':'dragoon')
      assert.ok(view(a).heroView.actions.some(s=>s.id.endsWith(kind==='scx_hero_bastion'?'_oq':'_dq')))
    }
    const lethal=()=>{a.accumulateDamage(a.hp+a.shields+a.barrierHp+100,'impact','normal');step(1)}
    if(kind==='scx_hero_vow'){
      lethal()
      assert.equal(active()[0],a)
      assert.ok(a.invulnerable)
      step(2*HZ)
      assert.equal(a.invulnerable,false)
    }
    lethal()
    assert.equal(active().length,0)
    const due=a.abilityCds.get('hero:cast:'+r)
    const lostAt=w.tick
    assert.equal(w.population(0).pop,population)
    assert.equal(w.heroes.canTrain(0,kind),false)
    const key='revive:'+kind
    assert.ok(view(altar).heroView.actions.some(x=>x.id==='hero:'+key&&!x.disabled))
    const money=w.money[0]
    cast(altar,key)
    assert.equal(altar.revival.cost,360)
    assert.equal(w.money[0],money-360)
    assert.equal(altar.revival.end,w.tick+110*HZ)
    assert.equal(w.population(0).pop,population+5)
    order(altar,'cancel')
    assert.equal(w.money[0],money)
    assert.equal(w.population(0).pop,population)
    cast(altar,key)
    train()
    assert.equal(altar.factory.jobs.length,0)
    step(110*HZ-1)
    assert.equal(active().length,0)
    assert.ok(altar.revival)
    step(1)
    const [u]=active()
    assert.ok(u?.ready)
    assert.notEqual(u.id,a.id)
    assert.equal(active().length,1)
    assert.equal(altar.revival,undefined)
    assert.equal(u.scForm,undefined)
    assert.equal(u.scWeapon,undefined)
    assert.equal(u.hp,u.maxHp)
    assert.equal(u.shields,u.maxShields)
    assert.equal(u.energy,100)
    assert.equal(w.population(0).pop,population+5)
    const after=view(u).heroView
    for(const field of ['xp','points','level','attributes','bag','inventory'])assert.deepEqual(after[field],old[field],field)
    assert.deepEqual(Array.from(w.heroes.heroes.get(u.id).ranks),ranks)
    assert.deepEqual([u.maxHp,u.maxShields,u.maxEnergy,w.heroes.armorBonus(u),w.heroes.attackBonus(u)],attributes)
    assert.ok(after.actions.some(b=>b.id==='hero:cast:'+q&&b.level===2))
    if(due)assert.equal(u.abilityCds.get('hero:cast:'+r)??0,Math.max(0,due-(w.tick-lostAt)))
    assert.ok(!Object.values(w.cheats).some(Boolean))
  })
}

// Independent v1 workbook inputs. L1 already includes the starting stats.
const v1=[
  ["雷诺","人族","AGI",18,19,16,2.1,1.7,2.2,550,0,3.7,22,30,2.25,210,112.5,0.3],
  ["泰凯斯","人族","STR",23,12,15,2.9,1.6,1.5,675,0,2,18,24,1.6,135,108.75,0.25],
  ["诺娃","人族","AGI",15,20,18,1.8,1.8,2.4,475,0,3,23,31,2.4,225,116.25,0.4],
  ["蒙斯克","人族","INT",17,13,21,2,1.1,2.9,500,0,2.9,21,27,2.15,187.5,105,0.35],
  ["凯瑞甘","虫族","AGI",19,21,15,2.35,1.7,1.95,575,0,3.3,24,40,1.85,42,120,0.3],
  ["扎加拉","虫族","INT",17,14,20,2.1,1.1,2.8,525,0,2.2,21,27,2.15,187.5,112.5,0.35],
  ["阿巴瑟","虫族","INT",16,14,21,1.9,1,3.1,500,0,2.2,20,26,2.2,187.5,108.75,0.45],
  ["德哈卡","虫族","STR",25,11,15,3.1,1.4,1.5,725,0,2.3,26,36,2.1,48,108.75,0.4],
  ["阿塔尼斯","星灵","STR",22,13,17,2.7,1.5,1.8,500,125,2.9,24,34,2.1,37.5,112.5,0.35],
  ["泽拉图","星灵","AGI",17,22,16,2,1.8,2.2,425,100,3.6,24,42,1.85,37.5,120,0.3],
  ["塔萨达尔","星灵","INT",14,16,21,1.8,1,3.2,350,100,2.8,23,29,2.25,225,112.5,0.45],
  ["菲尼克斯","星灵","STR",23,14,14,2.9,1.6,1.5,500,150,2.2,25,35,2.05,37.5,112.5,0.35]
]
test('12 campaign heroes x 10 levels / SC attribute, attack, armor and shield budgets',()=>{
  assert.equal(SC_HERO_UNIT_KINDS.length,v1.length)
  for(let i=0;i<v1.length;i++){
    const [name,,primary,str,agi,int,ds,da,di,life,shield,armor,low,high,period,range,speed,wind]=v1[i]
    const kind=SC_HERO_UNIT_KINDS[i],spec=SC_HERO_SPECS[kind]
    assert.equal(spec.name,name)
    assert.deepEqual([spec.heroAttributes.primary,spec.minDamage,spec.maxDamage,spec.cd,D[kind].range,D[kind].speed,spec.damagePoint],[primary,low,high,period,range,speed,wind])
    const {w,view}=game(spec.race)
    const a=w.add(kind,0,{x:500,y:600}),state=w.heroes.heroes.get(a.id)
    for(let l=0;l<10;l++){
      grantExperience(a,state,experienceSteps[l]-state.xp)
      const [s,g,j]=[ds,da,di].map(x=>Math.floor(l*x+1e-8))
      const visible=view(a).heroView
      assert.equal(visible.level,l+1)
      assert.deepEqual(visible.attributes,{strength:str+s,agility:agi+g,intellect:int+j})
      assert.equal(a.maxHp,life+(shield?20:25)*s)
      assert.equal(a.maxShields,shield+(shield?5:0)*s)
      assert.equal(a.maxEnergy,(int+j)*15)
      assert.equal(D[kind].damage+w.heroes.attackBonus(a),(low+high)*.5+({AGI:g,INT:j,STR:s})[primary])
      assert.ok(Math.abs(w.heroes.attackRate(a)-(1+.02*(agi+g)))<1e-8)
      for(const phase of ['damage','snapshot'])assert.ok(Math.abs(w.sc2Data.armorOf(a,phase)-(armor+.3*g))<1e-8)
    }
  }
})
