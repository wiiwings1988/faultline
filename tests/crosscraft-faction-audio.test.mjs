import test from 'node:test'
import assert from 'node:assert/strict'
import {World} from '../src/domain/world.ts'
import {Sc2Engine} from '../src/domain/sc2-economy.ts'
import {Movement} from '../src/domain/movement.ts'
import {wallRadius} from '../src/domain/shared.ts'
import {Observer} from '../src/domain/observer.ts'
import {wc3FactionCues} from '../src/presentation/models/wc3/assets.ts'
import {workCue,withFactionFeedback} from '../src/presentation/models/wc3/faction-cues.ts'

const races=[
  ['wc_orc','opeo','otrb'],
  ['wc_human','hpea','hhou'],
  ['wc_undead','uaco','unpl'],
  ['wc_nightelf','ewsp','emow'],
]
function arena(race,rules='warcraft'){
  const seats=[race,'terran'].map((race,team)=>({race,team,side:team,slotIndex:1,name:race,
    kind:'human',rules,aiProfile:'none'}))
  const w=new World('training','sc2','sc2',race,'terran','04A',seats)
  w.money[0]=w.gas[0]=5000
  w.cheats.freeTech=w.cheats.ignoreSupply=w.cheats.mapRevealed=true
  return {w,engine:new Sc2Engine(w,new Movement(w)),observer:new Observer()}
}
test('WC building cues begin at the occupied foundation, never in the order queue; finish once and retain the emitting race',()=>{
  for(const rules of ['warcraft','starcraft'])for(const [race,worker,kind] of races){
    const {w,engine,observer}=arena(race,rules)
    const plot={x:500,y:255}
    const peon=w.add('wc3_'+worker,0,{x:plot.x+wallRadius('wc3_'+kind)+20,y:plot.y})
    const site=engine.reserveBuild([peon],'wc3_'+kind,plot,0)
    assert.ok(site,race)
    assert.equal(w.events.some(f=>f.style==='wc_build_start'),false)
    const events=[]
    for(let i=0;i<150 && !site.ready;i++){
      w.tick++
      if(w.tick===70)w.cheats.fastBuild=true
      if(peon.hp>0 && peon.garrisonId==null)engine.stepActor(peon,()=>{},()=>{})
      if(!site.ready)engine.stepActor(site,()=>{},()=>{})
      events.push(...observer.frame(w,0).fx.filter(f=>f.siteId===site.id||f.style?.startsWith('terran_build')))
    }
    if(!site.ready){
      engine.finishActiveWork(0)
      events.push(...observer.frame(w,0).fx.filter(f=>f.siteId===site.id||f.style?.startsWith('terran_build')))
    }
    assert.equal(events.filter(e=>e.style==='wc_build_start').length,1,race)
    assert.equal(events.filter(e=>e.style==='wc_build_end').length,1,race)
    assert.ok(events.every(f=>f.wcRace===race && f.style.startsWith('wc_')),race)
    const beats=events.filter(e=>e.style==='wc_build_loop')
    assert.ok(beats.length,race)
    for(let i=1;i<beats.length;i++)assert.ok(beats[i].tick-beats[i-1].tick>=33,race)
  }
})

test('work, cancellation and feedback prefer the acting unit over room rules; enemy work is private',()=>{
  const {w,engine,observer}=arena('wc_orc')
  const plot={x:500,y:255}
  const a=w.add('wc3_opeo',0,{x:plot.x+wallRadius('wc3_otrb')+22,y:plot.y})
  const site=engine.reserveBuild([a],'wc3_otrb',plot,0)
  w.tick++
  engine.stepActor(a,()=>{},()=>{})
  assert.equal(a.garrisonId,site.id)
  engine.cancelActor(site)
  const other=observer.frame(w,1,{preserveEvents:true})
  assert.equal(other.fx.some(e=>e.siteId===site.id),false)
  const end=observer.frame(w,0).fx.find(f=>f.style==='wc_build_cancel')
  assert.equal(end.siteId,site.id)
  const calls=[]
  wc3FactionCues.wc_orc={select:'orcSelect',cancel:'scrap'}
  try{
    assert.equal(workCue(end),'wc3:scrap')
    const feedback=withFactionFeedback({play:(...args)=>calls.push(args)},()=> 'terran')
    feedback.play('wc-faction:wc_orc:select',.3)
    feedback.play('sc2:terran_build_place',.3)
    assert.deepEqual(calls,[['wc3:orcSelect',.3],['sc2:terran_build_place',.3]])
  }finally{delete wc3FactionCues.wc_orc}
})
