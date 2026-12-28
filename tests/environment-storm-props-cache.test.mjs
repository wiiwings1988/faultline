import assert from 'node:assert/strict'
import {registerHooks} from 'node:module'
import test from 'node:test'
import {Group,MeshStandardMaterial} from 'three'
import {mapSize,stormRegion} from '../src/domain/shared.ts'
import {beddingFor} from '../src/presentation/stage/environment/storm/natural-strata.mjs'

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

test('a moving camera gets a complete natural window before the industrial view is replaced',async t=>{
  const {props}=fixture(t)
  const original=new Map(props.blocks),rock=new MeshStandardMaterial()
  t.after(()=>rock.dispose())
  const seats=[{x:965,z:1880,radius:60}],footprints=[{x:942,z:1990,c:1,s:0,rx:32,rz:27}]
  let yields=0
  const prepared=await props.prepareWindow({bedding:beddingFor('jungle'),rock,seats,footprints},
    ()=>(yields?nextBase:home).bounds(),async()=>{
      yields++
      assert.equal(props.industrial,true)
      assert.deepEqual(props.lastView,home.bounds())
      for(const [key,part] of original){
        assert.equal(props.blocks.get(key),part)
        assert.equal(part.rocks.parent,props.root)
      }
    },()=>true)
  assert.ok(yields>2)
  const incoming=new Map(prepared.blocks)
  for(const part of incoming.values()){
    assert.equal(part.rocks.parent,null)
    assert.equal(part.plants.parent,null)
  }
  props.setIndustrial(false)
  props.setSourceCover(undefined,seats)
  props.setBiome('jungle',rock)
  props.setAftermath(footprints)
  props.installWindow(prepared)
  prepared.dispose()
  props.populate(nextBase)
  assert.equal(props.blocks.size,incoming.size)
  for(const [key,part] of props.blocks)assert.equal(part,incoming.get(key))
  const expected=props.stats()
  assert.ok(expected.outcrops>0)
  props.clearWindow()
  props.populate(nextBase)
  assert.deepEqual(props.stats(),expected)
  for(const [key,part] of props.blocks)for(const name of ['rocks','plants']){
    const reference=incoming.get(key)[name].children
    assert.equal(part[name].children.length,reference.length)
    part[name].children.forEach(({geometry,material},i)=>{
      assert.equal(material,reference[i].material)
      assert.deepEqual(geometry.index?.array,reference[i].geometry.index?.array)
      for(const [attr,a] of Object.entries(geometry.attributes))assert.deepEqual(a.array,reference[i].geometry.attributes[attr].array)
    })
  }
})

test('superseding an incoming window disposes only pending geometry, preserving the active blocks',async t=>{
  const {props}=fixture(t)
  const current=new Map(props.blocks),view=props.lastView,counts=props.stats()
  let total=0,released=0,yields=0
  const build=props.buildBlock.bind(props)
  props.buildBlock=(...args)=>{
    const part=build(...args)
    for(const group of [part.rocks,part.plants])group.traverse(node=>{
      if(node.geometry){total++;node.geometry.addEventListener('dispose',()=>released++)}
    })
    return part
  }
  await assert.rejects(props.prepareWindow({rock:props.rock},nextBase.bounds,async()=>{
    if(++yields===4)throw Error('superseded')
  },()=>true),/superseded/)
  assert.ok(total>0)
  assert.equal(released,total)
  assert.equal(props.lastView,view)
  assert.deepEqual(props.stats(),counts)
  for(const [k,part] of current)assert.equal(props.blocks.get(k),part)
})

test('slicing the industrial strata preserves every visible stone, blade and seeded vertex',async t=>{
  const {props}=fixture(t)
  let pauses=0
  const next=await props.prepareWindow(props,home.bounds,async()=>{pauses++},()=>true)
  t.after(()=>next.dispose())
  assert.ok(pauses>next.blocks.size*3)
  assert.equal(next.blocks.size,props.blocks.size)
  for(const [key,original] of props.blocks){
    const staged=next.blocks.get(key)
    assert.equal(staged.outcrops,original.outcrops)
    assert.equal(staged.scree,original.scree)
    for(const name of ['rocks','plants']){
      const a=original[name].children,b=staged[name].children
      assert.equal(a.length,b.length)
      for(let i=0;i<a.length;i++){
        assert.equal(a[i].material,b[i].material)
        assert.deepEqual(a[i].geometry.index?.array,b[i].geometry.index?.array)
        for(const [id,attr] of Object.entries(a[i].geometry.attributes)){
          assert.deepEqual(attr.array,b[i].geometry.attributes[id].array)
        }
      }
    }
  }
})
