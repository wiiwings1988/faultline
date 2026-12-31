import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {HZ} from '../src/domain/shared.ts'
import {WC3_ROSTERS,WC3_DEPENDENCIES,WC3_UNIT_SPECS} from '../src/units/wc3-catalog.ts'
import {wc3ModelPacks} from '../src/presentation/models/wc3/assets.ts'
import {UnitWarmupPlan,firstTroop,tavernHeroes,usesCloak,NOW,STOCK}
  from '../src/presentation/models/wc3/unit-warmup-plan.mjs'
import {HeroWarmup} from '../src/presentation/models/wc3/hero-warmup.mjs'
import {CombatModels} from '../src/presentation/stage/wc3-effects/models.mjs'
import {learnableSpellRigs} from '../src/presentation/stage/wc3-effects/hero-spell-rigs.mjs'

const packs=Object.fromEntries(Object.keys(WC3_UNIT_SPECS).map(kind=>[kind,kind]))
const visual=e=>e.team===0?0:1
const actor=(kind,team=0,values={})=>({kind:'wc3_'+kind,team,...values})
function collect(entities,second=1,rules='warcraft',plan=new UnitWarmupPlan(packs)) {
  const rows=[]
  plan.observe({tick:second*HZ,rules,entities},visual,(kind,team,priority,effectsOnly)=>{
    rows.push({kind,team,priority,effectsOnly})
  })
  return rows
}

test('the loading pass stages one starting fighter per public race and no unrelated training tree',async()=>{
  const available=[]
  const factory={
    liveBodies:new Set(),async load(kind){available.push(kind);return {}},
    create(kind,team,entity) {
      const root=new T.Group(),rig=new T.Mesh()
      root.add(rig)
      return {factory,kind,team,entity,root,rig,clips:new Map(),dispose(){root.removeFromParent()}}
    }
  }
  const warm=new HeroWarmup(packs)
  const release=await warm.stage(factory,{
    rules:'starcraft',players:Object.keys(WC3_ROSTERS).map((race,team)=>({race,team})),
    get entities(){throw Error('not part of public race data')},
  },new T.Group(),visual)
  assert.deepEqual(available.sort(),Object.values(firstTroop).sort())
  release(true)
  warm.dispose()
})

test('all four training trees contribute non-hero jobs, with no opponent queues or menu reads',()=>{
  const owned=[],jobs=new Set()
  for (const roster of Object.values(WC3_ROSTERS)) {
    for (const kind of roster.kinds) {
      const queue=WC3_DEPENDENCIES[kind].trains
      if (!queue.length) continue
      owned.push({kind,team:0,queue})
      for (const job of queue) if (!WC3_UNIT_SPECS[job].hero) jobs.add(job)
    }
  }
  const untrusted={kind:'wc3_hbar',team:1,get queue(){throw Error('opponent production')},
    get heroView(){throw Error('opponent skills')}}
  const rows=collect([...owned,untrusted],1,'starcraft')
  assert.deepEqual(new Set(rows.filter(r=>r.priority===NOW).map(r=>r.kind)),jobs)
  assert.equal(jobs.size,47)
  for (const raw of ['edtm','edcm','ehpr','ucrm','ugrm','ubsp','ospw','hmil','uske','oeye','ohwd','otot']) {
    assert.ok(rows.some(r=>r.kind==='wc3_'+raw && r.team===0),raw)
  }
  for (const k of ['wc3_nshe','wc3_nshf']) assert.ok(rows.some(r=>r.kind===k && r.team===1))
  assert.ok(usesCloak('wc3_earc') && usesCloak('wc3_oeye') && !usesCloak('wc3_hfoo'))
})

test('Tavern stock lead is staggered and a local buy menu can promote a specific offer',()=>{
  const both=[actor('ntav',2),actor('uaod')]
  assert.equal(tavernHeroes.length,8)
  for(const entities of [[both[0]],[both[1]]]) assert.equal(collect(entities,150).length,0)
  assert.equal(collect(both,150,'starcraft').length,0)
  assert.equal(collect(both,74).length,0)
  const plan=new UnitWarmupPlan(packs)
  assert.deepEqual(collect(both,75,'warcraft',plan).map(r=>r.kind),[tavernHeroes[0]])
  const rest=collect(both,120,'warcraft',plan)
  assert.equal(rest.filter(r=>tavernHeroes.includes(r.kind)).length,7)
  for (const raw of ['ngz1','nqb1','nwe1','ndr1','nlv1','nfac','ncgb']) {
    assert.ok(rest.some(r=>r.kind==='wc3_'+raw && r.priority===STOCK),raw)
  }
  assert.deepEqual(collect(both,135,'warcraft',plan),[])
  const buyer=actor('uaco',0,{heroView:{actions:[{id:'hero:buy:9:wc3_Nbst',cd:0}]}})
  assert.ok(collect([buyer],135,'warcraft',plan).some(r=>r.kind==='wc3_Nbst' && r.priority===NOW))
})

test('neutral hero ranks include the Tinker pair, Panda split, beast ranks and death spawns',()=>{
  const planned=[]
  for(const [hero,id,level] of [['Ntin','ANsy',3],['Ntin','ANrg',1],['Npbm','ANef',1],
    ['Nbst','ANsg',2],['Nbst','ANsw',3],['Nbrn','ANba',2],['Nplh','ANdo',1],
    ['Nngs','ANto',1],['Nfir','ANlm',3],['Nalc','ANcr',1]]) {
    learnableSpellRigs(actor(hero,0,{heroView:{actions:[{id:'hero:cast:'+id,level}]}}),k=>planned.push(k))
  }
  assert.deepEqual(planned,['nfa2','ncg2','Nrob','npn1','npn2','npn3','ngz2','nwe3','ndr2','nba2','ntor','nlv3'].map(k=>'wc3_'+k))
})

test('late weapon preparation targets only the caster packages and keeps projectiles off the battlefield',async t=>{
  const old={...wc3ModelPacks}
  const keys=['wcfx_sANvc','wcfx_sANvm','wcfx_sANst','wcfx_sAply','wcfx_uhrtt']
  for(const key of keys)wc3ModelPacks[key]=key
  t.after(()=>{for(const key of keys)delete wc3ModelPacks[key]; Object.assign(wc3ModelPacks,old)})
  const models=new CombatModels(new T.Scene())
  for (const key of keys) {
    const scene=new T.Group()
    scene.add(new T.Mesh())
    models.loaded.set(key,{gltf:{scene,animations:[]},key,pool:[]})
  }
  const holder=new T.Group()
  const first=await models.stageKind('wc3_Nfir',holder)
  assert.deepEqual(first.map(e=>e.key),['wcfx_sANvc','wcfx_sANvm'])
  for (const e of first)e.warmed=true
  assert.equal(models.needsWarmup('wc3_Nfir'),false)
  assert.deepEqual((await models.stageKind('wc3_Nbst',holder)).map(e=>e.key),['wcfx_sANst'])
  assert.deepEqual((await models.stageKind('wc3_hsor',holder)).map(e=>e.key),['wcfx_sAply'])
  assert.deepEqual((await models.stageKind('wc3_hmtt',holder)).map(e=>e.key),['wcfx_uhrtt'])
  assert.equal(models.count,0)
  assert.equal(models.scene.children.length,0)
  models.dispose()
})

test('only owned jobs and tavern availability prepare recruitment and order clips, without playing them',async t=>{
  const {UnitVoices}=await import('../src/presentation/voice/index.ts')
  const {wc3VoicePacks}=await import('../src/presentation/models/wc3/assets.ts')
  const prior={...wc3VoicePacks}
  const [neutral,next]=tavernHeroes
  const ids=[neutral,next,'wc3_hsor','wc3_orai']
  for (const id of ids) wc3VoicePacks[id]=id
  t.after(()=>{
    for (const id of ids) delete wc3VoicePacks[id]
    Object.assign(wc3VoicePacks,prior)
  })
  const prepared=[],loaded=[]
  const radio=new UnitVoices({},{
    prepare:clips=>prepared.push(...clips),play:()=>assert.fail('preparation spoke'),stop(){},
  },()=>true,{async loadVoiceSet(id){
    loaded.push(id)
    return {ready:[id+'/ready'],attack:[id+'/attack']}
  }})
  t.after(()=>radio.dispose())
  const entities=[
    actor('hars',0,{id:1,hp:500,queue:['wc3_hsor']}),
    actor('obea',1,{id:2,hp:500,queue:['wc3_orai']}),
    actor('ntav',2,{id:3,hp:500}),actor('halt',0,{id:4,hp:500}),
  ]
  for (const tick of [74*HZ,75*HZ,75*HZ+1]) radio.accept({tick,rules:'warcraft',entities,fx:[]},false)
  await new Promise(resolve=>setImmediate(resolve))
  assert.deepEqual(loaded,['wc3_hsor',neutral])
  assert.deepEqual(prepared.sort(),[neutral+'/ready',neutral+'/attack','wc3_hsor/ready','wc3_hsor/attack'].sort())
})
