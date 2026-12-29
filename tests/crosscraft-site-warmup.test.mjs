import assert from 'node:assert/strict'
import test from 'node:test'
import {BoxGeometry, Group, Mesh, MeshStandardMaterial} from 'three'
import {WC3_DEPENDENCIES} from '../src/units/wc3-catalog.ts'
import {ConstructionSection} from '../src/presentation/models/wc3/construction.mjs'
import {prepareSites,workerBuildings} from '../src/presentation/models/wc3/site-warmup.mjs'

test('site prewarm follows the current worker menus only',()=>{
  for (const [race,worker] of Object.entries({wc_human:'hpea',wc_orc:'opeo',wc_undead:'uaco',wc_nightelf:'ewsp'})) {
    const expected = WC3_DEPENDENCIES['wc3_'+worker].builds
    assert.deepEqual(workerBuildings(race).sort(),[...expected].sort())
  }
  assert.deepEqual(workerBuildings('terran'),[])
})

test('finished and masked materials warm together, releases survive failed compilation and retries',async()=>{
  const source = new MeshStandardMaterial()
  const mask = new MeshStandardMaterial()
  const calls = []
  const factory = {
    warmSites:new Set(), siteLayouts:new Map(),
    hasPlacementModel:kind=>kind==='wc3_hhou',
    load:async ()=>true,
    createPlacementHologram(){
      const root=new Mesh()
      root.frustumCulled=false
      return {root,dispose(){assert.equal(root.frustumCulled,false);calls.push('preview')}}
    },
    create(kind,team,entity){
      assert.equal(entity.id,undefined)
      assert.equal(team,0)
      const root=new Group(), mesh=new Mesh(new BoxGeometry(),mask)
      root.add(mesh)
      mesh.visible=false
      return {root,rig:root,meshes:[mesh],section:{saved:new Map([[mesh,source]])},
        update(){},dispose(){assert.equal(mesh.frustumCulled,true);calls.push('body')}}
    },
  }
  await assert.rejects(prepareSites(factory,'wc_human',async()=>{throw Error('compile')}),/compile/)
  assert.equal(factory.warmSites.size,0)
  await prepareSites(factory,'wc_human',async holder=>{
    const materials=[]
    holder.traverseVisible(node=>{if(node.isMesh)materials.push(node.material)})
    assert.ok(materials.includes(source) && materials.includes(mask))
  })
  await prepareSites(factory,'wc_human',()=>assert.fail('already prepared'))
  assert.deepEqual(calls,['preview','body','preview','body'])
  assert.deepEqual([...factory.warmSites],['wc3_hhou'])
})

test('parallel sites share one mask but keep their transform, progress and lifetime independent',()=>{
  const shared=new Map(), original=new MeshStandardMaterial()
  const site=(kind,x,p)=>{
    const root = new Group(), mesh=new Mesh(new BoxGeometry(),original)
    root.position.x=x
    root.add(mesh)
    const body={kind,root,meshes:[mesh]}
    const section=new ConstructionSection(body,{race:'wc_human'},{radius:1,minY:0,maxY:1},false,{shared,suppressDetails:true})
    section.update(p)
    return {mesh,section}
  }
  const a=site('wc3_hbar',22,.12), b=site('wc3_hbar',40,.9), other=site('wc3_hhou',0,.3)
  const material=a.mesh.material
  assert.equal(material,b.mesh.material)
  assert.notEqual(material,other.mesh.material)
  assert.notEqual(a.mesh.wcSite.coverage.value,b.mesh.wcSite.coverage.value)
  assert.equal(a.mesh.wcSite.frame.value.elements[12],-22)
  assert.equal(b.mesh.wcSite.frame.value.elements[12],-40)
  // Exercise the actual object callbacks in the shared shadow mask.
  const uniforms = new Set()
  material.maskNode.traverse(n=>{if (n.isUniformNode && n.updateType==='object') uniforms.add(n)})
  const checkMask = ({mesh,section})=>{
    for (const node of uniforms) node.update({object:mesh})
    assert.ok([...uniforms].some(n=>n.value===section.coverage.value))
    assert.ok([...uniforms].some(n=>n.value?.equals?.(section.frame.value)))
  }
  checkMask(a)
  checkMask(b)
  checkMask(a)
  let disposed=false
  material.addEventListener('dispose',()=>{disposed=true})
  a.section.dispose()
  assert.equal(a.mesh.material,original)
  assert.equal(a.mesh.wcSite,undefined)
  assert.equal(b.mesh.material,material)
  b.section.update(.94)
  checkMask(b)
  b.section.dispose()
  other.section.dispose()
  assert.equal(disposed,false)
  for(const group of shared.values())for(const mat of group.values())mat.dispose()
  assert.equal(disposed,true)
})
