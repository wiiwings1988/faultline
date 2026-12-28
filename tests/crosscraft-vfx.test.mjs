import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {heroAbilities,unitAbilities,talent} from '../src/domain/crosscraft/abilities.ts'
import {WC3_UNIT_SPECS} from '../src/units/wc3-catalog.ts'
import {SC_HERO_UNIT_KINDS} from '../src/units/sc-hero-catalog.ts'
import {WarcraftEffects} from '../src/presentation/stage/wc3-effects/index.mjs'
import {spellStyle} from '../src/presentation/stage/wc3-effects/plans.mjs'

function testLayer() {
  const scene=new T.Scene()
  const actors=new Map([[3,{base:{position:new T.Vector3(24,1,19)}}],[4,{base:{position:new T.Vector3(123,7,43)}}]])
  const calls=[]
  const layer=new WarcraftEffects(scene,(x,z)=>x*.052+z*.01,{emitMuzzleFlashLight(){},pulseContinuousLight(...p){calls.push(p)}},null,actors)
  return {layer,scene,actors,calls}
}
const event={type:'spell',shooterId:3,targetId:4,x:24,y:19,tx:123,ty:43,id:1,seconds:4,radius:80,tick:20,phase:'cast'}
function checkMesh(layer,id){
  assert.ok(layer.b.light.count+layer.b.ink.count>0,id+' has no geometry')
  for(const batch of layer.b.batches){
    if(!batch.count)continue
    assert.ok(batch.count<batch.cap && batch.count%3===0,id)
    for(const attr of [batch.pos,batch.rgb]) {
      assert.ok(attr.array.subarray(0,batch.count*attr.itemSize).every(Number.isFinite),id+' invalid mesh')
    }
  }
}

test('all active seven-faction hero, neutral and unit abilities have working world geometry without the local media packs',()=>{
  const {layer,scene}=testLayer()
  const ids=new Set(['Aro1','Aro2','Aent','Ablp','Abu2','Abu3'])
  for(const kind of [...SC_HERO_UNIT_KINDS,...Object.keys(WC3_UNIT_SPECS)]){
    for(const id of [...heroAbilities(kind),...unitAbilities(kind)])if(talent(id)?.aim!=='passive')ids.add(id)
  }
  const styles=new Set()
  for(const spellId of ids){
    const plan=spellStyle(spellId)
    assert.ok(plan,spellId)
    styles.add(plan.shape)
    layer.spell({...event,spellId},1)
    layer.draw(1.16)
    checkMesh(layer,spellId)
    layer.reset()
  }
  assert.ok(styles.size>=30)
  layer.dispose()
  assert.equal(scene.children.length,0)
})

test('an event is consumed once, follows only a visible target, and stops on cancellation, reset or expiry',()=>{
  const {layer,actors}=testLayer()
  const f={...event,spellId:'Alsh'}
  layer.spell(f,1);layer.spell(f,1)
  assert.equal(layer.active.length,1)
  layer.draw(1.25)
  const before=layer.b.light.pos.array.slice(0,layer.b.light.count*3)
  layer.draw(1.25)
  assert.deepEqual(layer.b.light.pos.array.slice(0,layer.b.light.count*3),before)
  actors.get(4).base.position.x=184
  layer.draw(1.35)
  assert.equal(layer.active[0].p.x,184)
  actors.delete(4)
  layer.draw(1.4)
  assert.equal(layer.active.length,0)
  layer.spell({...f,id:2,spellId:'AHbz'},1.5)
  layer.spell({...f,id:3,spellId:'AHbz',phase:'end'},1.6)
  assert.equal(layer.active.length,0)
  layer.spell({...f,id:4,spellId:'AHfs'},1.7)
  layer.draw(6)
  assert.equal(layer.active.length,0)
  layer.dispose()
})

test('native shots preserve travel, use the actual muzzle, and do not intercept an unrelated SC projectile',()=>{
  const {layer}=testLayer()
  const start=new T.Vector3(24,24,19),end=new T.Vector3(123,26,43)
  const base={type:'shot',shooterId:3,targetId:4,style:'gauss',tick:20,id:91,travelSeconds:.8}
  assert.equal(layer.shot({...base,sourceKind:'sc2_marine'},start,end,1),false)
  assert.equal(layer.shot({...base,sourceKind:'wc3_esen',style:'wc_arrow'},start,end,1),true)
  assert.equal(layer.active[0].travel,.8)
  start.x=0
  assert.equal(layer.active[0].start.x,24)
  layer.draw(1.4)
  checkMesh(layer,'glaive')
  layer.draw(1.86)
  checkMesh(layer,'impact')
  layer.draw(2.2)
  assert.equal(layer.active.length,0)
  layer.dispose()
})

test('a wide ward or storm keeps the real boundary but confines the emblem to the caster',()=>{
  const {layer}=testLayer()
  const marks=[],edges=[]
  layer.b.ground=(_name,_p,r)=>{marks.push(r);return true}
  const arc=layer.b.arc.bind(layer.b)
  layer.b.arc=(...args)=>{edges.push(args[1]);return arc(...args)}
  for(const spellId of ['AOvd','AEtq','AEsf','AUdd','ANvc']){
    edges.length=0
    layer.spell({...event,spellId,radius:270},1)
    layer.draw(1.45)
    assert.ok(edges.includes(270),spellId)
    assert.ok(marks.at(-1)>=70 && marks.at(-1)<=100,spellId)
    layer.reset()
  }
  layer.dispose()
})
