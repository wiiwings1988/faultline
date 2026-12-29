// Focused coverage for the Warcraft load curtain. No fake combat events.
import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {CombatModels} from '../src/presentation/stage/wc3-effects/models.mjs'
import {prepareHalls} from '../src/presentation/models/wc3/hall-warmup.mjs'
import {startingParty} from '../src/domain/crosscraft/opening.ts'

test('projectile warmup covers birth-only geosets without mutating a hidden template or pool',()=>{
  const stage=new T.Scene(), models=new CombatModels(stage), holder=new T.Group()
  const scene=new T.Group(), hidden=new T.Group()
  const part=new T.SkinnedMesh(new T.BoxGeometry(),new T.MeshStandardMaterial())
  part.bind(new T.Skeleton([new T.Bone()]),new T.Matrix4())
  part.visible=hidden.visible=false
  hidden.add(part)
  scene.add(hidden)
  const entry={gltf:{scene},pool:[]}
  models.loaded.set('missile',entry)
  assert.deepEqual(models.prepareShaders(holder),[entry])
  assert.equal(holder.children.length,1)
  const proxy=holder.children[0]
  assert.notEqual(part,proxy)
  assert.equal(proxy.geometry,part.geometry)
  assert.equal(proxy.material,part.material)
  assert.equal(proxy.skeleton,part.skeleton)
  assert.equal(proxy.visible,true)
  assert.equal(proxy.frustumCulled,false)
  assert.equal(scene.parent,null)
  assert.equal(part.parent,hidden)
  assert.equal(part.visible,false)
  assert.equal(part.frustumCulled,true)
  entry.warmed=true
  assert.deepEqual(models.prepareShaders(holder),[])
  assert.deepEqual([stage.children.length,models.count,entry.pool.length],[0,0,0])
})

test('preload only the distinct public starting halls, preserve fog, and release temporary bodies',async()=>{
  const prepared=[], disposed=[], holder=new T.Group()
  const factory={
    bounds:new Map([['wc3_ogre',{}]]),
    hasPlacementModel:()=>true,
    load:async kind=>({kind}),
    create(kind,team,e){
      assert.equal(e.id,undefined)
      assert.equal(e.build,1)
      prepared.push(kind)
      const root=new T.Group(),rig=new T.Mesh()
      root.add(rig)
      return {root,rig,dispose(){root.removeFromParent();disposed.push(kind)}}
    },
  }
  const players=Object.keys(startingParty).map((race,team)=>({team,race}))
  const release=await prepareHalls(factory,[...players,players[0],{race:'random'},{race:'terran'}],holder,p=>p.team===0?0:1)
  const want=Object.values(startingParty).map(p=>p.hall).filter(k=>!factory.bounds.has(k)).sort()
  assert.deepEqual(prepared.sort(),want)
  assert.equal(holder.children.length,want.length)
  for(const root of holder.children)assert.equal(root.children[0].frustumCulled,false)
  release()
  assert.equal(holder.children.length,0)
  assert.deepEqual(disposed.sort(),want)
  factory.disposed=true
  const noOp=await prepareHalls(factory,players,holder,()=>1)
  noOp()
  assert.equal(prepared.length,want.length)
})

test('mixed combat ignores resources and coalesces only identical visible death variants',async()=>{
  const {collectGuardLossTargets}=await import('../src/presentation/models/wc3/guard-loss-targets.mjs')
  const rifle={id:3,kind:'sc2_marine',team:2,camp:true}
  const targets=collectGuardLossTargets({
    actors:new Map([[3,{e:rifle,modelTag:'native:marine'}]]),
    viewerFrame:{rules:'warcraft',entities:[rifle,{...rifle,id:4},{id:5,kind:'sc2_mineral'},{kind:'wc3_hfoo',id:6}]},
  }, e=>{assert.equal(e.id,4);return 'native:marine'})
  assert.equal(targets.nativeUnits.length,1)
  assert.equal(targets.nativeUnits[0].vTeam,2)
  assert.equal(targets.sc2Deaths.length,0)
})

test('worker prefetch uses only public races and cannot spawn units or access fog',async()=>{
  const {prepareWorkerRigs}=await import('../src/presentation/models/wc3/hall-warmup.mjs')
  const seen=[],packs={}
  const players=Object.keys(startingParty).map(race=>({race}))
  for(const {worker} of Object.values(startingParty))packs[worker]=worker+'.glb'
  const factory={
    bounds:new Map([['wc3_opeo',{}]]),
    load:async kind=>{seen.push(kind);return {scene:new T.Group(),animations:[]}},
    create(){assert.fail('prefetch spawned an actor')},
  }
  await prepareWorkerRigs(factory,[...players,...players,{race:'random'},{race:'zerg'}],packs)
  const want=Object.values(startingParty).map(x=>x.worker).filter(k=>!factory.bounds.has(k)).sort()
  assert.deepEqual(seen.sort(),want)
  factory.disposed=true
  await prepareWorkerRigs(factory,players,packs)
  assert.equal(seen.length,want.length)
})
