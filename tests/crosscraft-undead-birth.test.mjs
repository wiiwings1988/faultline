import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import {Wc3ModelFactory} from '../src/presentation/models/wc3/field.mjs'
import {birthValue} from '../src/presentation/models/wc3/building-birth.mjs'
import {workerBuildings,buildingUpgrades,prepareSites} from '../src/presentation/models/wc3/site-warmup.mjs'
import {wc3ModelPacks} from '../src/presentation/models/wc3/assets.ts'

test('the acolyte menu and both upgrade trees cover every Undead form',()=>{
  assert.deepEqual(workerBuildings('wc_undead').sort(),
    'uaod ubon ugol ugrv unpl usap usep uslh utod utom uzig'.split(' ').map(id=>'wc3_'+id))
  assert.deepEqual(buildingUpgrades('wc_undead').sort(),['wc3_unp1','wc3_unp2','wc3_uzg1','wc3_uzg2'])
})

test('birth keys seek by clip time, including exact steps and repeated UV wraps',()=>{
  const alpha={keys:[0,0,41000,.1,58467,1,60000,1]}
  assert.equal(birthValue(alpha,41000),.1)
  assert.equal(birthValue({...alpha,step:true},40999),0)
  assert.equal(birthValue(alpha,60000),1)
  assert.equal(birthValue({keys:[0,0,60000,63]},30000),31.5)
  assert.equal(birthValue(.5,15000),.5)
})

// No local archive required. In the host the shell disappears completely
// during an upgrade. The independent BirthLink supplies the entire pose.
function mockSite(t) {
  const factory=new Wc3ModelFactory(null)
  const scene=new T.Group(),anchor=new T.Bone()
  anchor.name='BirthLink'
  anchor.scale.setScalar(.81)
  const part=()=>{
    const mesh=new T.Mesh(new T.BoxGeometry(20,20,20),new T.MeshStandardMaterial())
    mesh.name='shell_0'
    return mesh
  }
  scene.add(part(),anchor)
  const clip=(name,scale)=>new T.AnimationClip(name,60,[
    new T.VectorKeyframeTrack('shell_0.scale',[0,60],Array(6).fill(scale)),
  ])
  const host={scene,animations:[clip('Stand 1',1),clip('Birth',0),clip('Stand Upgrade First',1),
    clip('Birth Upgrade First',0),clip('Stand Upgrade Second',1),clip('Birth Upgrade Second',0)]}
  const child=new T.Group()
  child.add(part())
  const layer={mode:1,alpha:{keys:[0,0,60000,1]},light:1}
  const data={forms:{},rigs:{summon:{0:layer}}}
  for (const [rawcode,suffix] of [['unpl',''],['unp1',' Upgrade First'],['unp2',' Upgrade Second']]) {
    data.forms[rawcode]={clip:'Birth'+suffix,anchor:'BirthLink',model:'summon',layers:{0:layer}}
    wc3ModelPacks['wc3_'+rawcode]='hall'
  }
  factory.rigs.set('hall',host)
  factory.birthAssets.data=data
  factory.birthAssets.models.set('summon',{scene:child,animations:[clip('Birth',1)]})
  t.after(()=>{
    for(const body of [...factory.liveBodies])body.dispose()
    factory.dispose()
    for(const code of Object.keys(data.forms))delete wc3ModelPacks['wc3_'+code]
  })
  return factory
}

test('one cached material serves distinct summon clocks and cancellation releases its child',async t=>{
  const factory=mockSite(t)
  const site=build=>factory.create('wc3_unpl',0,{kind:'wc3_unpl',started:true,build})
  const a=site(.25), b=site(.75)
  await Promise.all([a.ready,b.ready])
  assert.ok(!a.section && !b.section)
  assert.equal(a.meshes[0].visible,false)
  const first=a.birth.link, second=b.birth.link
  assert.equal(first.root.parent.scale.x,.81)
  assert.notEqual(first,second)
  assert.equal(first.parts[0].mesh.material,second.parts[0].mesh.material)
  assert.equal(first.parts[0].mesh.wcBirthAlpha,.25)
  assert.equal(second.parts[0].mesh.wcBirthAlpha,.75)
  a.dispose()
  assert.equal(first.root.parent,null)
  assert.equal(second.anim.time,45)
  const done={kind:'wc3_unpl',started:true,build:1}
  b.update(done,4,null,false,true)
  assert.equal(second.root.parent,null)
  assert.equal(b.meshes[0].visible,true)
  assert.equal(b.birth.code,null)
})

test('offscreen preparation keeps upgrade rigs hot through cancel, retry and in-place completion',async t=>{
  const factory=mockSite(t)
  const compiled=new Set()
  await prepareSites(factory,'terran',async holder=>{
    for(const body of factory.liveBodies) {
      assert.equal(body.birth.link.root.parent.name,'BirthLink')
      assert.equal(body.birth.link.parts[0].mesh.frustumCulled,false)
      compiled.add(body.birth.link)
    }
    assert.ok(holder.children.length)
  },[{race:'wc_undead',team:0}])
  const done={kind:'wc3_unpl',started:true,build:1}
  const body=factory.create(done.kind,0,done)
  await body.ready
  const {rig,mixer}=body
  const upgrading={...done,morphTarget:'wc3_unp1',morphProgress:.42}
  body.update(upgrading,2,null,false,true)
  const link=body.birth.link
  assert.ok(compiled.has(link))
  assert.equal(body.active.name,'Birth Upgrade First')
  assert.equal(body.meshes[0].visible,false)
  assert.ok(!body.section)
  body.update(done,3,null,false,true)
  assert.equal(link.root.parent,null)
  assert.equal(body.meshes[0].visible,true)
  body.update(upgrading,4,null,false,true)
  assert.equal(body.birth.link,link)
  assert.ok(body.retargetBuilding('wc3_unp1',{...done,kind:'wc3_unp1'}))
  assert.equal(body.rig,rig)
  assert.equal(body.mixer,mixer)
  assert.equal(body.active.name,'Stand Upgrade First')
  assert.equal(link.root.parent,null)
})

test('losing an unfinished summon keeps its pose until collapse and never exposes the finished shell',async t=>{
  const factory=mockSite(t)
  const entity={id:7,kind:'wc3_unpl',build:.34,started:true}
  const body=factory.create(entity.kind,0,entity)
  await body.ready
  const loss=body.fall({subject:entity,deathType:'under_construction'},2)
  assert.ok(Math.abs(body.birth.link.anim.time-20.4)<.00001)
  assert.equal(body.meshes[0].visible,false)
  loss.update(loss.fallTime)
  assert.equal(body.birth.link,null)
  assert.equal(body.rig.visible,false)
  loss.dispose()
  body.dispose()
})
