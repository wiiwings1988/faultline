import test from 'node:test'
import assert from 'node:assert/strict'
import {BufferGeometry,Float32BufferAttribute,Mesh,MeshBasicMaterial} from 'three'
import {wcWireKey} from '../src/presentation/models/wc3/wire-state.ts'
import {particleWire,prepareWireMesh} from '../scripts/wc3-wire-art.mjs'

test('WC status wire follows the visible form and returns to the base image on release',()=>{
  for(const [code,status,form] of [
    ['hfoo','defending','guard'],['Hmkg','avatar','avatar'],['Nalc','chemicalRage','rage'],['emtg','wieldingTree','club'],
  ]){
    assert.equal(wcWireKey('wc3_'+code,{heroView:{[status]:true}}),code+':'+form)
    assert.equal(wcWireKey('wc3_'+code,{heroView:{[status]:false}}),code)
  }
  assert.equal(wcWireKey('wc3_etol',{uprooted:true}),'etol:mobile')
  assert.equal(wcWireKey('wc3_etol',{uprooted:false}),'etol')
  assert.equal(wcWireKey('wc3_ewsp',{gathering:true}),'ewsp:work')
  assert.equal(wcWireKey('wc3_ewsp',{}),'ewsp')
  assert.equal(wcWireKey('ore',{resource:{appearance:'goldMine'}}),'ngol')
  assert.equal(wcWireKey('sc2_marine',{heroView:{polymorph:'wc3_nshe'}}),'nshe')
  assert.equal(wcWireKey('sc2_marine',{shielded:true}),undefined)
  assert.equal(wcWireKey('wc3_Hmkg',{heroView:{avatar:true,polymorph:'wc3_npig'}}),'npig')
})

test('wire sampling omits masked pixels, including repeated UVs, before writing depth',()=>{
  const geometry=new BufferGeometry()
  geometry.setIndex([0,1,2])
  geometry.setAttribute('uv',new Float32BufferAttribute([.1,.5,.8,.5,1.1,.5],2))
  const mesh=new Mesh(geometry,new MeshBasicMaterial())
  mesh.material.name='Wing'
  prepareWireMesh(mesh,new Map([['Wing',{w:2,h:1,alpha:[0,255],cut:128,light:[32,160]}]]))
  const sample=mesh.userData.wireSample
  assert.equal(sample(0,1,0,0),undefined)
  assert.ok(Number.isFinite(sample(0,0,1,0)))
  assert.equal(sample(0,0,0,1),undefined)
  mesh.material.dispose()
  geometry.dispose()
})

test('particle-dominant status art distinguishes an idle wisp, gathering and a tornado',()=>{
  const idle=particleWire('ewsp')
  assert.notDeepEqual(idle,particleWire('ewsp',true))
  assert.notDeepEqual(idle,particleWire('ntor'))
})
