import assert from 'node:assert/strict'
import {registerHooks} from 'node:module'
import test from 'node:test'
import {Group,MeshStandardMaterial} from 'three'
import {mapSize,stormRegion} from '../src/domain/shared.ts'

// The banner module imports the emblem URL even on industrial terrain.
const assets=registerHooks({
  load(url,context,next){
    if(url.endsWith('/emblems.webp'))return {format:'module',shortCircuit:true,source:'export default '+JSON.stringify(url)}
    return next(url,context)
  }
})
const {StormProps}=await import('../src/presentation/stage/environment/storm/props.mjs')
assets.deregister()

const view=(x,y)=>({bounds:()=>({x:x-530,y:y-514,w:1060,h:1028})})
const home=view(1536,6592),nextBase=view(1120,2048)
const frame={viewerTeam:1,entities:[
  {team:0,x:6500,y:1200,hp:100,kind:'sc2_command_center'},
  {team:1,x:1536,y:6592,hp:500,kind:'sc2_command_center'},
  {team:1,x:1120,y:2048,hp:200,kind:'sc2_orbital_command'}
]}

function fixture(t){
  const pending=new Map()
  const {requestIdleCallback,cancelIdleCallback}=globalThis
  globalThis.requestIdleCallback=cb=>{pending.set(1,cb);return 1}
  globalThis.cancelIdleCallback=id=>pending.delete(id)
  const rockMaterial=new MeshStandardMaterial()
  const ground={rockMaterial,uniforms:{terrainWet:{value:0},coastalSnow:{value:0}}}
  const props=new StormProps(new Group(),{region:{...stormRegion('storm'),flags:[]},size:mapSize('storm'),ground})
  t.after(()=>{
    props.dispose()
    rockMaterial.dispose()
    if(requestIdleCallback)globalThis.requestIdleCallback=requestIdleCallback
    else delete globalThis.requestIdleCallback
    if(cancelIdleCallback)globalThis.cancelIdleCallback=cancelIdleCallback
    else delete globalThis.cancelIdleCallback
  })
  props.setIndustrial(true)
  props.populate(home)
  const flush=(time=12)=>{
    const fn=pending.get(1)
    pending.delete(1)
    fn?.({timeRemaining:()=>time})
  }
  return {props,pending,flush}
}

test('industrial base jump reuses detached geometry at the same seed and density',t=>{
  const {props,flush}=fixture(t)
  const counts=props.stats()
  props.syncBanners(frame)
  flush(1)
  assert.equal(props.prepared.size,0)
  for(let i=0;i<18;i++){
    props.syncBanners(frame)
    flush()
    assert.ok(props.prepared.size<=i+1)
  }
  assert.deepEqual(props.stats(),counts)
  const warm=new Map(props.prepared)
  assert.ok(warm.size>0&&warm.size<=16)
  for(const part of warm.values()){
    assert.equal(part.rocks.parent,null)
    assert.equal(part.plants.parent,null)
  }
  props.populate(nextBase)
  assert.equal(props.prepared.size,0)
  assert.equal(props.blocks.size,warm.size)
  for(const [k,part] of props.blocks)assert.equal(part,warm.get(k))
  const expected=props.stats()
  assert.ok(expected.outcrops>0)
  props.clearWindow()
  props.populate(nextBase)
  assert.deepEqual(props.stats(),expected)
  for(const [k,part] of props.blocks){
    for(const group of ['rocks','plants']){
      const reference=warm.get(k)[group].children
      assert.equal(part[group].children.length,reference.length)
      part[group].children.forEach(({geometry},i)=>{
        assert.deepEqual(geometry.index?.array,reference[i].geometry.index?.array)
        for(const [name,attr] of Object.entries(geometry.attributes)){
          assert.deepEqual(attr.array,reference[i].geometry.attributes[name].array)
        }
      })
    }
  }
})

test('changing style cancels pending work and frees detached storm geometry',t=>{
  const {props,pending,flush}=fixture(t)
  props.syncBanners({...frame,entities:frame.entities.slice(0,2)})
  assert.equal(pending.size,0)
  let released=0,total=0
  for(let i=0;i<5;i++){props.syncBanners(frame);flush()}
  for(const block of props.prepared.values()){
    for(const group of [block.rocks,block.plants])group.traverse(node=>{
      if(node.geometry){total++;node.geometry.addEventListener('dispose',()=>released++)}
    })
  }
  assert.ok(total>0)
  props.syncBanners(frame)
  assert.equal(pending.size,1)
  props.setIndustrial(false)
  assert.equal(pending.size,0)
  assert.equal(props.prepared.size,0)
  assert.equal(released,total)
  props.syncBanners(frame)
  assert.equal(pending.size,0)
})
