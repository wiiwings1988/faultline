import assert from 'node:assert/strict'
import test from 'node:test'
import {gzipSync} from 'node:zlib'
import * as T from 'three'
import {buildingUpgrades,prepareSites,workerBuildings} from '../src/presentation/models/wc3/site-warmup.mjs'
import {BuildingBirth} from '../src/presentation/models/wc3/building-birth.mjs'
import {loadWc3Pack} from '../src/presentation/models/wc3/load.mjs'
import {WC3_UNIT_SPECS} from '../src/units/wc3-catalog.ts'
import {fieldModelScale} from '../src/presentation/models/wc3/scale.mjs'

test('all living faction halls and towers are warmed outside the placement menu',async()=>{
  const goals={
    wc_human:['hatw','hcas','hctw','hgtw','hkee'],
    wc_orc:['ofrt','ostr'],
    wc_nightelf:['etoa','etoe'],
  }
  for (const [race,codes] of Object.entries(goals)) {
    const upgrades=buildingUpgrades(race).sort()
    assert.deepEqual(upgrades,codes.map(code=>'wc3_'+code))
    const built=workerBuildings(race)
    const previews=[],warmed=[]
    const factory={
      warmSites:new Set(),siteLayouts:new Map(),
      hasPlacementModel:()=>true,load:async()=>true,
      createPlacementHologram:kind=>{previews.push(kind)},
      create(kind,team){
        const root=new T.Group()
        return {root,rig:root,meshes:[],update(){},dispose(){},birth:{warmup(){warmed.push([kind,team])}}}
      },
    }
    await prepareSites(factory,race,holder=>assert.ok(holder.children.length<=3),[{race,team:1},{race,team:1}])
    const expected=Object.values(WC3_UNIT_SPECS).filter(s=>s.race===race && s.building && !s.neutral)
    assert.deepEqual(warmed.filter(([,team])=>!team).map(([kind])=>kind).sort(),expected.map(s=>s.id).sort())
    assert.deepEqual(warmed.filter(([,team])=>team).map(([kind])=>kind).sort(),upgrades)
    assert.deepEqual(previews.sort(),built.sort())
  }
})

test('a rooted tree grows to the next size and cancellation restores the old size and shell',()=>{
  const spec=WC3_UNIT_SPECS.wc3_etoa, target=WC3_UNIT_SPECS.wc3_etoe
  const rig=new T.Group(), mesh=new T.Mesh()
  mesh.name='tree_0'
  const anchor=new T.Bone()
  anchor.name='BirthLink'
  rig.add(mesh,anchor)
  const link={root:new T.Group(),sample(p){this.progress=p}}
  const form={clip:'Birth Upgrade Alternate Second',anchor:'BirthLink',model:'nebirth',layers:{0:{alpha:0}}}
  const library={data:{forms:{etoe:form}},take:()=>link,release(item){item.root.removeFromParent()}}
  const body={spec,rig,meshes:[mesh],clips:new Map(),team:0}
  const birth=body.birth=new BuildingBirth(body,library,new T.Color())
  birth.update(target,.5,4)
  assert.equal(link.root.parent,anchor)
  assert.equal(link.progress,.5)
  assert.equal(mesh.visible,false)
  assert.equal(rig.scale.x,(fieldModelScale(spec)+fieldModelScale(target))/2)
  birth.clear()
  assert.equal(rig.scale.x,fieldModelScale(spec))
  assert.equal(mesh.visible,true)
  assert.equal(link.root.parent,null)
})

test('construction textures resolve to the original host or shared GLB, without image fetches',async()=>{
  const doc={asset:{version:'2.0'},scene:0,scenes:[{nodes:[]}],nodes:[],
    images:[{uri:'host-4.png',extras:{pool:'host',slot:4}},{uri:'sheet-3.png',extras:{pool:'sheet',slot:3}}],
    textures:[{source:0},{source:1}]}
  const loader={loadModule:async()=>({default:gzipSync(JSON.stringify(doc)).toString('base64')})}
  const source=(expected,texture)=>({parser:{getDependency(type,index){
    assert.equal(type,'texture')
    assert.equal(index,expected)
    return Promise.resolve(texture)
  }}})
  const a=new T.Texture(), b=new T.Texture()
  const rig=await loadWc3Pack(loader,'test',{host:source(4,a),sheet:source(3,b)})
  assert.equal(await rig.parser.getDependency('texture',0),a)
  assert.equal(await rig.parser.getDependency('texture',1),b)
  a.dispose()
  b.dispose()
})
