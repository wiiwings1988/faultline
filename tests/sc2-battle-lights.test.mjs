import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene,Group} from 'three'
import {BattlefieldLightPool} from '../src/presentation/effects/battle-lights.mjs'
import {ActorLights} from '../src/presentation/effects/actor-lights.mjs'
import {TacticalFieldVfx} from '../src/presentation/effects/tactical-fields.mjs'
import {BODY_LIGHTS,FLIGHT_LIGHTS,WEAPON_SOCKETS,HAZARD_LIGHTS,MORPH_LIGHTS} from '../src/presentation/effects/field-light-catalog.mjs'

function setup(t){
  const scene=new Scene(),pool=new BattlefieldLightPool(scene)
  pool.configure(true,'high')
  pool.setView({x:-100,y:-100,w:200,h:200})
  t.after(()=>pool.dispose())
  return {scene,pool,actors:new ActorLights(pool)}
}
test('actor lights reuse eight point lights through tier changes, view culling and the legacy switch',t=>{
  const {scene,pool}=setup(t),original=scene.children.slice()
  assert.equal(original.length,8)
  for(const [tier,max] of Object.entries({low:1,medium:2,high:4,ultra:6,cinematic:8})){
    pool.configure(true,tier)
    for(let i=0;i<32;i++)pool.offer(i,5,6,0xffffff,1,42,'combat',i)
    pool.offer(2000,50,1000,0xff0000,10,30,'combat',900)
    pool.update(1)
    assert.equal(pool.stats().active,max)
    assert.equal(pool.stats().culled,1)
    assert.equal(scene.children.filter(l=>l.intensity>0).length,max)
  }
  pool.configure(false,'high')
  pool.offer(0,0,0,0xff0000,3,50,'base',1)
  pool.pulseFrame(9,2,7,0xff0000,1,30)
  pool.update(2)
  assert.equal(pool.stats().active,1)
  pool.update(2.01)
  assert.equal(pool.stats().active,0)
  assert.ok(scene.children.every((l,i)=>l===original[i]&&l.visible&&!l.castShadow))
})
test('salvos preserve a continuous beam and a visible zone before decorative lights',t=>{
  const {pool}=setup(t)
  for(let i=0;i<25;i++){
    pool.flash(i,1,0,0xff4422,2,84,1)
    pool.offer(i,0,0,0xffeeee,5,80,'base',i)
  }
  const beam={}
  pool.offer(1,0,1,0xffeeee,2,62,'combat',beam)
  pool.offer(2,0,1,0xffeeee,3,62,'combat',beam)
  pool.pulseFrame(2,6,1,0x2266bb,.65,72,'hazard',{})
  pool.pulseFrame(2,7,1,0xffffff,2,33)
  pool.update(1.03)
  const groups=pool.stats().groups
  assert.equal(groups.length,8)
  assert.equal(groups.filter(g=>g==='combat').length,1)
  assert.ok(groups.includes('action')&&groups.includes('hazard')&&!groups.includes('base'))
  pool.update(1.5)
  assert.equal(pool.stats().active,0)
})
test('storm and nova submit exactly one light per current visible zone, not per cast or victim',t=>{
  const {scene,pool}=setup(t)
  const fields=new TacticalFieldVfx(scene,()=>11)
  t.after(()=>fields.dispose())
  const hazardZones=['psi_storm','purification_nova','corrosive_bile'].map((kind,i)=>({kind,x:10*i,y:4,r:30,progress:.45,team:0}))
  fields.update({hazardZones,entities:[]},2,[],pool)
  pool.update(2)
  assert.deepEqual(pool.stats().groups,['hazard','hazard'])
  const points=scene.children.filter(x=>x.isPointLight&&x.intensity).sort((a,b)=>a.position.x-b.position.x)
  assert.deepEqual(points.map(l=>l.position.toArray()),[[0,37,4],[10,31,4]])
  assert.deepEqual(points.map(l=>l.distance),[66,66])
  fields.update({entities:[]},2.05,[],pool)
  pool.update(2.05)
  assert.equal(pool.stats().active,0)
})
test('restoration requires contiguous visible snapshots, no flash on warp, new sight, morph or paused redraw',t=>{
  const {actors,pool}=setup(t)
  const e={x:25,y:0,id:5,kind:'sc2_forge',powered:true,hp:1},a={modelTag:'sc2:forge',base:new Group(),body:{root:new Group(),lightAnchor(ns,p){p.set(25,12,0);return ns[0]===38}}}
  const map=new Map([[5,a]])
  const emit=(tick,on)=>{
    e.powered=on
    actors.sync(map,{tick,entities:[e]})
    actors.sample(a,e,tick/20+.03)
    pool.update(tick/20+.03)
    return pool.stats().active
  }
  assert.equal(emit(1,true),0)
  assert.equal(emit(2,false),0)
  assert.equal(emit(8,true),0)
  e.build=.9
  assert.equal(emit(9,false),0)
  e.build=1
  assert.equal(emit(10,true),0)
  assert.equal(emit(11,false),0)
  assert.equal(emit(12,true),1)
  assert.equal(emit(12,true),1)
  e.morphTarget='new'
  assert.equal(emit(13,true),0)
})
test('engine handoff follows current form, consumes no stale light while the morph streams',t=>{
  const {actors,pool}=setup(t)
  const e={x:0,y:0,id:4,kind:'sc2_viking_fighter',hp:10,flying:true,moving:true}
  const a={modelTag:'sc2:viking_fighter',base:new Group(),body:{root:new Group(),lightAnchor(ns,out){out.set(0,12,0);return true}}}
  const run=()=>{actors.sample(a,e,3);pool.update(3);return pool.stats().active}
  assert.equal(run(),1)
  e.morphTarget='sc2_viking_assault';e.morphProgress=.32
  assert.equal(run(),0)
  a.modelTag='sc2:viking_morph'
  assert.equal(run(),1)
  e.cloaked=true
  assert.equal(run(),0)
  e.cloaked=false;e.morphProgress=.98
  assert.equal(run(),0)
  delete e.morphTarget
  assert.equal(run(),0)
})
test('SC primary catalog keeps foreign cohorts out and covers distinct launch and hazard families',()=>{
  const families=new Set([...Object.keys(BODY_LIGHTS).filter(k=>k.startsWith('sc2_')),
    ...Object.values(FLIGHT_LIGHTS).flatMap(r=>r.keys),
    ...Object.keys(WEAPON_SOCKETS).map(k=>'sc2_'+k),'sc2_high_templar','sc2_disruptor'])
  assert.equal(families.size,64)
  assert.ok([...families].every(k=>k.startsWith('sc2_')))
  assert.equal(Object.keys(MORPH_LIGHTS).length,3)
  assert.deepEqual(Object.keys(HAZARD_LIGHTS).sort(),['psi_storm','purification_nova'])
})
