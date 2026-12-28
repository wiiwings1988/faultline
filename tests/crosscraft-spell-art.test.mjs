import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {WarcraftEffects} from '../src/presentation/stage/wc3-effects/index.mjs'

const signatures=[
  ['AHbz','wc3_Hamg'],['AHfs','wc3_Hblm'],['AHhb','wc3_Hpal'],['AHtb','wc3_Hmkg',.7],
  ['AOcl','wc3_Ofar'],['AOsh','wc3_Otch'],['AOeq','wc3_Ofar'],['AOww','wc3_Obla'],
  ['AUdc','wc3_Udea',.7],['AUfn','wc3_Ulic'],['AUdd','wc3_Ulic'],['AUcs','wc3_Udre'],
  ['AEer','wc3_Ekee'],['AEsf','wc3_Emoo'],['AEmb','wc3_Edem'],['AEfk','wc3_Ewar'],
]
const event={type:'spell',shooterId:3,targetId:4,x:24,y:19,tx:123,ty:43,
  id:1,seconds:4,radius:80,tick:20,phase:'cast'}

function stage() {
  const scene=new T.Scene()
  const actors=new Map([
    [3,{base:{position:new T.Vector3(24,2,19)}}],
    [4,{base:{position:new T.Vector3(123,7,43)}}],
  ])
  const layer=new WarcraftEffects(scene,(x,z)=>x*.052+z*.01,null,null,actors)
  return {layer,actors}
}

function frame(layer) {
  return layer.b.batches.map(b=>({
    count:b.count,
    vertices:b.pos.array.slice(0,b.count*3),
    colors:b.rgb.array.slice(0,b.count*4),
  }))
}

test('four factions have distinct spell compositions with finite deterministic geometry even without local media',()=>{
  const {layer}=stage()
  const fingerprints=new Set()
  for(const [id,sourceKind,travelSeconds] of signatures) {
    layer.spell({...event,spellId:id,sourceKind,travelSeconds},1)
    layer.draw(1.25)
    const first=frame(layer)
    let vertices=0
    for(const [i,b] of first.entries()){
      assert.ok(b.count<=layer.b.batches[i].cap && b.count%3===0,id)
      assert.ok(b.vertices.every(Number.isFinite) && b.colors.every(Number.isFinite),id)
      vertices+=b.count
    }
    assert.ok(vertices>0,id)
    const fingerprint=first.map(b=>[b.count,...b.vertices.slice(0,15),...b.colors.slice(0,12)].join(',')).join('|')
    assert.ok(!fingerprints.has(fingerprint),id+' reuses a previous composition')
    fingerprints.add(fingerprint)
    layer.draw(1.25)
    assert.deepEqual(frame(layer),first,id+' changed during pause')
    layer.reset()
  }
  layer.dispose()
})

test('blade storm and roots retain their visible actor bindings and an end event clears the storm',()=>{
  const {layer,actors}=stage()
  layer.spell({...event,spellId:'AOww',sourceKind:'wc3_Obla',targetId:3},1)
  layer.draw(1.2)
  actors.get(3).base.position.x=170
  layer.draw(1.3)
  assert.equal(layer.active[0].p.x,170)
  layer.spell({...event,id:2,spellId:'AOww',phase:'end'},1.3)
  assert.equal(layer.active.length,0)
  layer.spell({...event,id:3,spellId:'AEer',sourceKind:'wc3_Ekee'},1)
  layer.draw(1.32)
  actors.delete(4)
  layer.draw(1.35)
  assert.equal(layer.active.length,0)
  layer.dispose()
})

test('hammer and coil effects end at a confirmed fatal socket and a hidden victim cannot create a landing',()=>{
  for(const spellId of ['AHtb','AUdc']){
    const {layer,actors}=stage()
    const flight={...event,spellId,travelSeconds:.4,sourceKind:'wc3_Hmkg'}
    layer.spell(flight,1)
    layer.draw(1.2)
    assert.equal(layer.active[0].landed,false)
    // The confirmed lethal step is the only permitted landing once the
    // visible victim is removed from ActorLayer.
    layer.contact({type:'blast',id:2,subject:{id:4},x:147,y:49,hitDamage:10,tick:28},1.4,24)
    actors.delete(4)
    layer.draw(1.43)
    const landed=layer.active.find(s=>s.id===spellId)
    assert.ok(landed?.landed)
    assert.equal(landed.p.x,147)
    assert.equal(landed.p.z,49)
    assert.ok(frame(layer).some(b=>b.count>0),spellId+' landing')
    layer.reset()
    actors.set(4,{base:{position:new T.Vector3(123,7,43)}})
    layer.spell(flight,1)
    layer.draw(1.2)
    actors.delete(4)
    layer.draw(1.43)
    assert.equal(layer.active.length,0)
    layer.dispose()
  }
})
