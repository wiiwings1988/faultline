import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {HeroWarmup} from '../src/presentation/models/wc3/hero-warmup.mjs'
import {wc3ModelPacks} from '../src/presentation/models/wc3/assets.ts'
import {WC3_ROSTERS} from '../src/units/wc3-catalog.ts'
import {CombatModels} from '../src/presentation/stage/wc3-effects/models.mjs'
import {openingSpellRigs,learnableSpellRigs} from '../src/presentation/stage/wc3-effects/hero-spell-rigs.mjs'

const packsFor=ids=>Object.fromEntries(ids.map(id=>['wc3_'+id,id]))
const opening={
  wc_human:['hwat'],wc_orc:['osw1','osp1','npig','nalb'],
  wc_nightelf:['nowl','efon'],wc_undead:['ucs1'],
}
test('the current faction receives its first rank summons and Hex targets only',()=>{
  const packs=packsFor([...Object.values(opening).flat(),'Edmm','hphx','ninf','uloc','ucs3','hwt3','osp4','osw2'])
  for (const [race,kinds] of Object.entries(opening)) {
    const heroes=new Map(WC3_ROSTERS[race].heroes.map(kind=>[kind,new Set([0])]))
    const warm=openingSpellRigs(heroes,packs)
    assert.deepEqual([...warm.keys()].sort(),kinds.map(id=>'wc3_'+id).sort())
    for (const [kind,teams] of warm) assert.deepEqual([...teams],['wc3_npig','wc3_nalb'].includes(kind)?[1]:[0])
  }
})

test('only genuine known or available menu entries schedule rank-specific and secondary forms',()=>{
  const prepared=[]
  const learn=(kind,actions)=>learnableSpellRigs({kind:'wc3_'+kind,heroView:{actions}},id=>prepared.push(id))
  learn('Hamg',[{id:'hero:learn:AHwe',level:3,disabled:'等级不足'},{id:'hero:cast:AHwe',level:2,disabled:'冷却中'}])
  learn('Ucrl',[{id:'hero:learn:AUcb',level:3},{id:'hero:cast:AUls',level:1},{id:'hero:cast:AHpx',level:1}])
  learn('Ewar',[{id:'hero:learn:AEsv',level:1}])
  learn('Hblm',[{id:'hero:learn:AHpx',level:1}])
  learn('Edem',[{id:'hero:cast:AEme',level:1}])
  learn('Udre',[{id:'hero:learn:AUin',level:1}])
  assert.deepEqual(prepared,['wc3_hwt2','wc3_ucs3','wc3_espv','wc3_even','wc3_hphx','wc3_hpxe','wc3_Edmm','wc3_ninf'])
})

test('offscreen missile preparation binds but does not start a clip or consume a game slot',t=>{
  const key='wcfx_sAEer',pack='roots',old=wc3ModelPacks[key]
  wc3ModelPacks[key]=pack
  t.after(()=>{if(old===undefined)delete wc3ModelPacks[key];else wc3ModelPacks[key]=old})
  const stage=new T.Scene(), holder=new T.Group(), models=new CombatModels(stage)
  const scene=new T.Group()
  scene.add(new T.Mesh(new T.BoxGeometry(),new T.MeshStandardMaterial()))
  const animations=['Birth','Stand 1'].map(name=>new T.AnimationClip(name,1,[]))
  const entry={key,gltf:{scene,animations},pool:[]}
  models.loaded.set(pack,entry)
  models.prepareShaders(holder)
  const {standby}=entry
  assert.notEqual(standby.root,scene)
  assert.equal(standby.root.parent,null)
  assert.equal(standby.mixer.stats.actions.inUse,0)
  assert.equal(standby.mixer.stats.actions.total,2)
  assert.equal(models.count,0)
  assert.equal(entry.pool.length,0)
  assert.ok(models.render(key,new T.Vector3(),null,.2,2))
  assert.equal(entry.pool[0],standby)
  assert.equal(standby.active,animations[0])
  models.begin()
  assert.ok(models.render(key,new T.Vector3(),null,1.2,2))
  assert.equal(standby.active,animations[1])
  assert.equal(models.count,1)
  models.dispose()
  assert.equal(stage.children.length,0)
})

test('the background queue ignores enemy menus, deduplicates texture uploads and transfers a prepared summon once',async t=>{
  const tasks=[],loaded=[],uploaded=[],compiled=[]
  const old=globalThis.requestIdleCallback
  globalThis.requestIdleCallback=fn=>tasks.push(fn)
  t.after(()=>{if(old===undefined)delete globalThis.requestIdleCallback;else globalThis.requestIdleCallback=old})
  const pool=new HeroWarmup(packsFor(['Udre','Ucrl','ucs1','ucs2','ninf']))
  const map=new T.Texture({width:1,height:1})
  const factory={
    liveBodies:new Set(),async load(k){loaded.push(k);return {}},
    create(kind,team,e){
      const root=new T.Group(),rig=new T.Mesh(new T.BoxGeometry(),new T.MeshStandardMaterial({map,aoMap:map}))
      root.add(rig)
      const body={root,rig,entity:e,clips:new Map(),factory:this,dispose(){this.factory.liveBodies.delete(this)}}
      this.liveBodies.add(body)
      return body
    },
  }
  const release=await pool.stage(factory,{playerRace:'wc_undead'},new T.Group(),()=>0,
    async holder=>compiled.push(holder.children.length),tex=>uploaded.push(tex))
  release(true)
  const frame={tick:15,viewerTeam:0,entities:[
    {kind:'wc3_Udre',team:1,hero:true,get heroView(){throw Error('enemy menu accessed')}},
    {kind:'wc3_Ucrl',team:0,hero:true,heroView:{actions:[{id:'hero:learn:AUcb',level:2}]}},
  ]}
  pool.prepareLearnable(factory,frame)
  pool.prepareLearnable(factory,{...frame,tick:16})
  assert.equal(tasks.length,1)
  const work=tasks.shift()()
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(tasks.length,1)
  tasks.shift()()
  await work
  assert.deepEqual(uploaded,[map])
  assert.deepEqual(compiled,[1])
  assert.equal(loaded.filter(k=>k==='wc3_ucs2').length,1)
  assert.ok(!loaded.includes('wc3_ninf'))
  const e={id:33,kind:'wc3_ucs2'}
  const body=pool.take(e.kind,0,e)
  assert.equal(body.entity,e)
  assert.equal(pool.take(e.kind,0,e),undefined)
  body.dispose()
  pool.dispose()
})
