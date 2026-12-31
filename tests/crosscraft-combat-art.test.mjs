import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Scene,Vector3} from 'three'
import {World} from '../src/domain/world.ts'
import {Observer} from '../src/domain/observer.ts'
import {Sc2Combat} from '../src/domain/sc2-combat.ts'
import {Movement} from '../src/domain/movement.ts'
import {WC3_UNIT_SPECS} from '../src/units/wc3-catalog.ts'
import {WarcraftEffects} from '../src/presentation/stage/wc3-effects/index.mjs'
import {landingCues,warcraftShotCue,warcraftCastCue} from '../src/presentation/models/wc3/weapon-cues.ts'
import {wcWeapon} from '../src/domain/crosscraft/combat-weapons.ts'
import {recordImpact} from '../src/domain/crosscraft/combat-impact.ts'

function arena(rules='warcraft'){
  const seats=['wc_human','wc_undead'].map((race,team)=>({
    race,team,side:team,slotIndex:1,name:race,rules,kind:'human',aiProfile:'none',
  }))
  return new World('training','sc2','sc2','wc_human','wc_undead','04A',seats)
}
const origin=new Vector3(440,32,400),aim=new Vector3(580,16,400)
function effects(){
  return new WarcraftEffects(new Scene(),()=>0,null,null,new Map([
    [1,{base:{position:origin.clone()}}],[2,{base:{position:aim.clone()}}],
  ]))
}
function snapshot(layer,label){
  let count=0
  for(const batch of layer.b.batches){
    assert.ok(batch.count<=batch.cap && batch.count%3===0,label)
    for(const a of [batch.pos,batch.rgb]){
      assert.ok(a.array.subarray(0,batch.count*a.itemSize).every(Number.isFinite),label)
    }
    count+=batch.count
  }
  assert.ok(count>0,label)
  return layer.b.light.pos.array.slice(0,layer.b.light.count*3)
}

test('all four rosters including conditional slots use finite repeatable geometry without loaded meshes',()=>{
  const layer=effects(),w=arena(),combat=new Sc2Combat(w,new Movement(w))
  const slots=new Set()
  let enabled=0
  for(const [kind,spec] of Object.entries(WC3_UNIT_SPECS)){
    if(spec.neutral)continue
    for(const slot of spec.weaponSlots){
      const key=kind+':'+slot.slot
      slots.add(key)
      if(slot.enabled)enabled++
      const travel=slot.missileSpeed>0 && !['instant','normal'].includes(slot.weaponType) ? .35 : 0
      const event={id:1,type:'shot',tick:20,sourceKind:kind,shooterId:1,weaponSlot:slot.slot,
        style:combat.shotStyleFor({kind},slot),hitDamage:15,travelSeconds:travel,
        targetId:slot.weaponType==='artillery'?undefined:2,targetAir:slot.target==='air',
        orb:spec.hero && !slot.enabled && slot.slot===2?'fire':undefined}
      assert.ok(layer.shot(event,origin,aim,1),key)
      assert.equal(layer.active[0].travel,travel,key)
      for(const time of travel ? [1.09,1.39] : [1.045]){
        layer.draw(time)
        const positions=snapshot(layer,key+' '+time)
        layer.draw(time)
        assert.deepEqual(snapshot(layer,key),positions,key)
      }
      layer.reset()
    }
  }
  assert.equal(slots.size,146)
  assert.equal(enabled,117)
  layer.dispose()
})

test('orb release freezes a visual, with no extra air travel and no inventory on the event',()=>{
  const w=arena(),hero=w.add('wc3_Hpal',0,{x:440,y:400}),air=w.add('wc3_ufro',1,{x:520,y:400})
  const inv=w.heroes.heroes.get(hero.id).items
  for(const [id,tone] of Object.entries({ofr2:'fire',ofir:'fire',ofro:'frost',oli2:'lightning',oven:'venom',ocor:'corruption'})){
    inv.push({id,charges:1})
    const chosen=wcWeapon(hero,air,w.upgrades[0],false,w.heroes.hasAttackOrb(hero))
    assert.equal(chosen?.slot,2)
    w.emit('shot',hero,air,'impact','plasma',undefined,undefined,undefined,0,chosen.slot)
    inv.pop()
    const shot=w.events.at(-1)
    assert.equal(shot.orb,tone)
    assert.ok(!JSON.stringify(shot).includes(id))
    assert.equal(shot.travelSeconds,0)
    assert.equal(w.heroes.hasAttackOrb(hero),false)
  }
})

test('only a viewer who saw the release can match a later anonymous impact',()=>{
  const w=arena(),viewer=new Observer(),newcomer=new Observer()
  const src=w.add('wc3_earc',0,{x:440,y:400}),victim=w.add('wc3_hfoo',1,{x:470,y:400})
  w.refresh()
  w.emit('shot',src,victim,'impact','wc_arrow',undefined,undefined,undefined,.35,1)
  const shot=viewer.frame(w,1).fx.find(e=>e.type==='shot')
  assert.ok(shot?.trackedMissile)
  w.tick+=7
  src.hp=0
  w.refresh()
  const before=victim.damage
  victim.accumulateDamage(8,'impact','normal')
  assert.ok(recordImpact(w,src,victim,before,'impact','normal',undefined,'wc_impact',{weapon:'earc:1',shot:shot.id}))
  const seen=viewer.frame(w,1,{preserveEvents:true}).fx.find(e=>e.type==='hit')
  assert.deepEqual(seen.wcContact,{shot:shot.id})
  assert.equal(seen.hitAngle,undefined)
  assert.equal(newcomer.frame(w,1).fx.find(e=>e.type==='hit').wcContact,undefined)
})

test('visible missiles stop at a missed impact, both batched and delayed hits can confirm once',()=>{
  const layer=effects()
  const shot={type:'shot',id:20,shooterId:1,sourceKind:'wc3_earc',weaponSlot:1,trackedMissile:true,
    targetId:2,style:'wc_arrow',tick:20,travelSeconds:.35}
  const hit={type:'hit',wcContact:{shot:20},hitDamage:9}
  for(const order of ['first','later','zero','different']){
    if(order==='first')layer.receiveHits([shot,hit])
    layer.shot(shot,origin,aim,1)
    layer.draw(1.1)
    snapshot(layer,'flight')
    if(order==='later')layer.receiveHits([hit])
    if(order==='zero')layer.receiveHits([{...hit,hitDamage:0}])
    if(order==='different')layer.receiveHits([{...hit,wcContact:{shot:21}}])
    layer.draw(1.395)
    if(['first','later'].includes(order))snapshot(layer,order)
    else assert.equal(layer.b.light.count+layer.b.ink.count,0)
    layer.reset()
  }
  layer.dispose()
})

test('instant, anonymous, interrupted and damaged events use the right audio phase',()=>{
  const bank={weapons:{'hgyr:1':{launch:'flak',impact:'metal'}},spells:{AHtb:{cast:'throw',hit:'hammer',end:'stop'}}}
  assert.equal(warcraftShotCue({type:'shot',sourceKind:'wc3_hgyr',weaponSlot:1},undefined,bank),'flak')
  assert.equal(warcraftShotCue({type:'shot',weaponSlot:1},undefined,bank),undefined)
  for(const phase of ['cast','end','hit']){
    assert.equal(warcraftCastCue({type:'spell',spellId:'AHtb',phase},bank),phase==='cast'?'throw':undefined)
  }
  const hit={type:'hit',subject:{id:3},wcContact:{spell:'AHtb'},hitDamage:12}
  assert.deepEqual([...landingCues([hit,hit],bank)],[[3,'hammer']])
  assert.equal(landingCues([{...hit,hitDamage:0},{...hit,type:'blast'},{...hit,type:'spell'}],bank).size,0)
  assert.equal(landingCues([{...hit,wcContact:{weapon:'hgyr:1'}}],bank).get(3),'metal')
})

test('saturation protects the released missile, spell end and principal hit without increasing capacities',()=>{
  const w=arena(),unit=w.add('wc3_earc',0,{x:440,y:400})
  w.emitSpell(unit,'AHbz',unit,0,0,undefined,'end')
  w.emit('shot',unit,unit,'impact','wc_arrow',undefined,undefined,undefined,.35,1)
  for(let i=0;i<185;i++)w.emit('mine',unit)
  assert.equal(w.events.length,150)
  assert.deepEqual(w.events.slice(0,2).map(f=>f.type),['spell','shot'])
  const layer=effects()
  layer.shot({id:500,type:'shot',sourceKind:'wc3_earc',shooterId:1,style:'wc_arrow',travelSeconds:.6},origin,aim,1)
  for(let i=0;i<180;i++)layer.spell({type:'spell',id:i,spellId:'Apts',phase:'hit',seconds:3,radius:30,x:470,y:410},1)
  assert.equal(layer.active.length,160)
  assert.ok(layer.active.some(s=>s.releaseId===500))
  layer.draw(1.15)
  snapshot(layer,'crowded')
  assert.ok(layer.visible.find(s=>s.releaseId===500).reduced)
  layer.reset()
  for(let i=0;i<2;i++)layer.spell({id:i,type:'spell',spellId:'AHbz',phase:'cast',x:360+i*90,y:340,seconds:3,radius:60},1)
  layer.spell({id:3,type:'spell',spellId:'AHbz',phase:'end',x:360,y:340},1.2)
  assert.equal(layer.active.length,2)
  layer.dispose()
})

test('validated spell arrival consumes its exact flight and creates no second cast or hit',()=>{
  const world=arena()
  const caster=world.add('wc3_Hmkg',0,{x:440,y:400})
  const target=world.add('wc3_ugho',1,{x:480,y:400})
  const observer=new Observer()
  world.refresh()
  world.tick=20
  world.emitSpell(caster,'AHtb',target,2,0,target,'cast',caster,undefined,.4)
  const launch=observer.frame(world,0).fx.find(f=>f.spellId==='AHtb')
  const layer=effects()
  layer.actors.set(target.id,{base:{position:aim.clone()}})
  layer.spell(launch,1)
  layer.draw(1.23)
  snapshot(layer,'hammer')
  world.tick=28
  world.spellLanded(target,'AHtb')
  const arrived=observer.frame(world,0,{preserveEvents:true}).fx.find(f=>f.phase==='land')
  assert.ok(arrived)
  assert.equal(arrived.shooterId,undefined)
  assert.equal(arrived.sourceKind,undefined)
  assert.equal(new Observer().frame(world,0).fx.some(f=>f.phase==='land'),false)
  layer.spell(arrived,1.4)
  layer.draw(1.43)
  assert.equal(layer.active.length,1)
  assert.equal(layer.active[0].confirmed,true)
  snapshot(layer,'arrival')
  layer.reset()
  layer.spell(launch,1)
  layer.draw(1.43)
  assert.equal(layer.b.light.count+layer.b.ink.count,0)
  layer.dispose()
})

test('Impale emits native clusters along the cast and puts a separate hit rig at the contact',()=>{
  const fx=effects(),clusters=[],hits=[]
  fx.impale.miss=(...args)=>clusters.push(args)
  fx.impale.hit=(...args)=>hits.push(args)
  const event={type:'spell',spellId:'AUim',x:440,y:400,tx:450,ty:400,phase:'cast',shooterId:1,tick:20,id:33}
  fx.spell(event,1)
  fx.spell(event,1)
  assert.deepEqual(clusters.map(c=>c[0]),[462.5,507.5,552.5,597.5,642.5])
  assert.ok(clusters.every(([x,z,angle,born])=>z===400 && angle===0 && born>1 && born<1.3))
  fx.spell({...event,id:34,phase:'hit',targetId:2,tx:520,ty:426,impaleYaw:0,seconds:1,tick:22},1.1)
  assert.deepEqual(hits[0].slice(0,4),[520,426,0,1.1])
  assert.equal(clusters.length,5)
  assert.equal(fx.actors.get(2).impaleLift.duration,1)
  fx.dispose()
})

test('waves use a planar bearing, tethers follow the source, and dispels and breaks retire the right effects',()=>{
  const fx=effects()
  const cast={type:'spell',x:440,y:400,tx:450,ty:400,phase:'cast',seconds:4,radius:20,shooterId:1,tick:20}
  for(const [spellId,reach,near,far] of [['AUim',225,46.875,46.875],['ANbf',140.625,46.875,112.5],['AOsh',300,46.875,46.875],['AUcs',300,37.5,112.5]]){
    fx.spell({...cast,spellId},1)
    assert.deepEqual(fx.active[0].wave,{reach,near,far})
    assert.equal(fx.active[0].p.x,440+reach)
    fx.draw(1.24)
    snapshot(fx,spellId)
    fx.reset()
  }
  fx.spell({...cast,spellId:'Amls',targetId:2},1)
  fx.draw(1.1)
  fx.actors.get(1).base.position=new Vector3(460,23,398)
  fx.draw(1.16)
  assert.equal(fx.active[0].start.x,460)
  fx.spell({...cast,spellId:'Amls',targetId:2,tick:24,phase:'end',interrupted:true},1.2)
  fx.draw(1.28)
  assert.deepEqual(fx.active.map(s=>s.plan.shape),['interrupt'])
  snapshot(fx,'interrupt')
  fx.draw(1.5)
  assert.equal(fx.active.length,0)
  fx.actors.get(2).e={id:2,kind:'wc3_hfoo',heroView:{effectMarks:['sleep']}}
  fx.spell({...cast,spellId:'AUsl',targetId:2},1)
  fx.draw(1.2)
  assert.equal(fx.active.length,1)
  delete fx.actors.get(2).e.heroView
  fx.draw(1.25)
  assert.equal(fx.active.length,0)
  fx.dispose()
})

test('passive reactions, actual revival countdown and spirit reunion have finite geometry',()=>{
  const fx=effects()
  for(const spellId of ['Aspi','Afbk','Afbt','Asal','Aven','Aspo','Aliq','Afrz','AOre','AIrc','ANef']){
    fx.spell({type:'spell',spellId,phase:spellId==='ANef'?'end':'hit',x:490,y:400,seconds:5,radius:33},1)
    fx.draw(1.13)
    snapshot(fx,spellId)
    if(spellId==='AOre'||spellId==='AIrc')assert.equal(fx.active[0].life,5)
    fx.reset()
  }
  fx.dispose()
})
