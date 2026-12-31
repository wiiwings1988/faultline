import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import {BuildingGround,updateGround} from '../src/presentation/models/wc3/foundations.mjs'
import {WC3_UNIT_SPECS} from '../src/units/wc3-catalog.ts'
import {fieldModelScale} from '../src/presentation/models/wc3/scale.mjs'
import {createGroundSplat,GroundSplats} from '../src/presentation/models/sc2/ground-splats.mjs'

test('the red pixel locates the shadow independently of the centred ground texture',async()=>{
  const bank=new BuildingGround(null)
  const kind='wc3_emow'
  bank.data={
    atlas:{rects:{ShadowMoonWell:{x:2,y:2,w:9,h:9,origin:[1,7]}}},
    forms:{[kind]:{shadow:'ShadowMoonWell',sheet:'NightElfUberSplat',radius:41.25,birth:1}},
    tiles:{L:{NightElfUberSplat:'well'}},
  }
  const material=new T.MeshBasicMaterial()
  bank.jobs.set('well',Promise.resolve({material}))
  await bank.prepare(kind)
  const a=bank.create(kind),b=bank.create(kind)
  assert.equal(a.castShadow,false)
  assert.equal(a.receiveShadow,true)
  assert.notEqual(a.geometry,b.geometry)
  assert.equal(a.material,b.material)
  const {uv,wcShadow,position}=a.geometry.attributes
  const factor=fieldModelScale(WC3_UNIT_SPECS[kind])
  for(let i=0;i<position.count;i++) {
    const x=position.getX(i)/factor,z=position.getZ(i)/factor
    assert.ok(Math.abs(wcShadow.getX(i)-x/12-1.5)<1e-5)
    assert.ok(Math.abs(wcShadow.getY(i)-z/12-7.5)<1e-5)
    assert.ok(Math.abs(uv.getX(i)-.5-x/82.5)<1e-5)
    assert.ok(Math.abs(uv.getY(i)-.5+z/82.5)<1e-5)
  }
  updateGround(a,{started:false},WC3_UNIT_SPECS[kind])
  assert.equal(a.visible,false)
  updateGround(a,{build:.5/WC3_UNIT_SPECS[kind].time},WC3_UNIT_SPECS[kind])
  assert.ok(Math.abs(a.wcFade-.5)<1e-6)
  assert.equal(b.wcFade,1)
  a.geometry.dispose()
  b.geometry.dispose()
  material.dispose()
  bank.dispose()
})

test('ancients crossfade to their mobile shadow, with no duplicate building decal',()=>{
  const site={wcForm:{birth:5,mobile:[150,150,56.25,56.25]}}
  const spec=WC3_UNIT_SPECS.wc3_eaoe
  updateGround(site,{uprooted:false},spec,true,.25)
  assert.equal(site.wcRooted,.75)
  updateGround(site,{uprooted:true},spec,false,1)
  assert.equal(site.wcRooted,0)
  assert.equal(site.visible,true)
  updateGround(site,{uprooted:true},spec,true,.25)
  assert.equal(site.wcRooted,.25)
  updateGround(site,{uprooted:false},spec,false,1)
  assert.equal(site.wcRooted,1)
  updateGround(site,{flying:true},spec,false,1)
  assert.equal(site.visible,false)
})

test('SC2 projection pages are shared and never exposed before decode',async()=>{
  const bank=new GroundSplats()
  const texture=new T.Texture()
  let decoded=0,loaded=0
  texture.image={decode:async()=>{decoded++}}
  const source={tex:'page',w:90,d:112,strength:.82,rect:[.01,.25,.2,.2],additive:true}
  const job=bank.prepare({sc2_pylon:source,sc2_gateway:{...source,additive:false}},
    {loadAsync:async()=>{loaded++;return texture}},()=>{})
  assert.equal(bank.find('sc2_pylon',1),null)
  await job
  assert.equal(loaded,1)
  assert.equal(decoded,1)
  const pad=createGroundSplat(bank.find('sc2_pylon',1),'pylon')
  assert.equal(pad.material.blending,T.AdditiveBlending)
  assert.equal(pad.groundStrength,.82)
  assert.equal(pad.castShadow,false)
  assert.equal(pad.material.depthWrite,false)
  pad.geometry.dispose()
  pad.material.dispose()
  bank.dispose()
})
