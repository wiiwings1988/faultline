import assert from 'node:assert/strict'
import test from 'node:test'
import {BoxGeometry, Group, Mesh, MeshStandardMaterial, Vector3} from 'three'
import {BuildingDebris} from '../src/presentation/models/wc3/building-site.mjs'
import {ConstructionSection, siteCoverage, siteProfile, siteProfiles} from '../src/presentation/models/wc3/construction.mjs'
import {Wc3Loss} from '../src/presentation/models/wc3/casualty.mjs'
import {WC3_UNIT_SPECS} from '../src/units/wc3-catalog.ts'
import {fieldModelScale} from '../src/presentation/models/wc3/scale.mjs'

test('field scale adjusts selected faction buildings only and retains authored unit and custom sizes',()=>{
  for(const spec of Object.values(WC3_UNIT_SPECS)){
    if(!spec.building || spec.neutral) assert.equal(fieldModelScale(spec),spec.modelScale,spec.id)
    assert.equal(fieldModelScale(spec,true),spec.modelScale,spec.id)
  }
  const scale=code=>fieldModelScale(WC3_UNIT_SPECS['wc3_'+code])
  for(const code of ['htow','ogre','unpl','etol','hbar','obar','usep','eaom','hhou']){
    assert.ok(scale(code)>WC3_UNIT_SPECS['wc3_'+code].modelScale,code)
  }
  for(const code of ['egol','ugol','etoe','hgtw','owtw','etrp']){
    assert.equal(scale(code),WC3_UNIT_SPECS['wc3_'+code].modelScale,code)
  }
  assert.ok(scale('etol')<=scale('etoa') && scale('etoa')<=scale('etoe'))
  assert.equal(scale('uzig'),scale('uzg1'))
  assert.equal(scale('uzig'),scale('uzg2'))
})

function site(race='wc_human',build=.35) {
  const root = new Group(), rig = new Group()
  const material = new MeshStandardMaterial({color:0x887761})
  const base = new Mesh(new BoxGeometry(16,20,16),material)
  const ornament = new Mesh(new BoxGeometry(2,2,2),material)
  base.position.y=10
  ornament.position.y=27
  root.add(rig)
  rig.add(base,ornament)
  const spec = {rawcode:'site',race,building:true,r:12,deathFlags:2,animationTags:[],attributes:[]}
  const bounds={minY:0,maxY:29,radius:8,halfX:8,halfZ:8}
  return {root,rig,base,ornament,material,spec,bounds,meshes:[base,ornament],
    kind:'wc3_site',entity:{id:3,build},clips:new Map(),flash:new Vector3(),
    lastFit:[0,0,0,0,(x,z)=>.05*x+.08*z]}
}

test('four site profiles preserve progress and have separate silhouettes and settling rates',()=>{
  assert.equal(new Set(Object.values(siteProfiles).map(p=>p.fall)).size,4)
  for (const profile of Object.values(siteProfiles)) {
    const values=[0,.2,.5,.8,1].map(p=>siteCoverage(p,false,profile))
    assert.ok(values.every((v,i)=>i===0 || v>values[i-1]))
    assert.ok(siteCoverage(1,false,profile)>1)
    assert.equal(siteCoverage(0,true,profile),.62)
  }
})

test('section instances mask their own models and defer elevated ornamental parts',()=>{
  const first=site('wc_human'), second=site('wc_undead')
  second.base.material=second.ornament.material=first.material
  const a=new ConstructionSection(first,first.spec,first.bounds)
  const b=new ConstructionSection(second,second.spec,second.bounds)
  a.update(.05)
  b.update(.9)
  assert.equal(first.ornament.visible,false)
  assert.equal(second.ornament.visible,true)
  assert.notEqual(first.base.material,second.base.material)
  assert.notEqual(first.base.material,first.material)
  assert.ok(first.base.material.maskNode)
  assert.ok(a.details.group.children.every(child=>child.isInstancedMesh))
  assert.equal(a.details.group.children.length,2)
  assert.equal(first.material.maskNode,undefined)
  first.root.position.set(31,8,-17)
  first.root.rotation.y=.42
  a.update(.5)
  assert.ok(new Vector3(31,8,-17).applyMatrix4(a.frame.value).length()<1e-6)
  assert.equal(b.coverage.value,siteCoverage(.9,false,siteProfile('wc_undead')))
  const initial=a.coverage.value
  a.collapse(.5,false,.7,false)
  assert.ok(a.coverage.value<initial)
  a.collapse(.5,false,1,false)
  assert.ok(a.coverage.value<0)
  a.dispose()
  b.dispose()
  assert.equal(first.root.children.length,1)
  assert.equal(first.ornament.visible,true)
  assert.equal(first.base.material,first.material)
})

test('partial site debris scales by progress and settles deterministically on relief',()=>{
  const body=site('wc_orc')
  const debris=new BuildingDebris(body,body.spec,body.bounds,.35,3)
  const profile=siteProfile(body.spec.race)
  debris.update(profile.fall,profile.fall,profile.fall+30,true)
  const settled=debris.chunks.map(c=>c.mesh.position.clone())
  debris.update(profile.fall+2,profile.fall,profile.fall+30,true)
  assert.ok(debris.chunks.length>0 && debris.chunks.length<12)
  assert.ok(debris.group.children.length<=4 && debris.group.children.every(child=>child.isInstancedMesh))
  for (let i=0;i<settled.length;i++) {
    const {mesh,radius}=debris.chunks[i]
    assert.ok(mesh.position.distanceTo(settled[i])<1e-6)
    const ground=.05*mesh.position.x+.08*mesh.position.z
    assert.ok(Math.abs(mesh.position.y-ground-radius*.62)<1e-6)
  }
  debris.dispose()
  assert.equal(body.root.children.length,1)
})

test('destroying a partially built native site holds the death snapshot pose and leaves no full wreck',()=>{
  const body=site('wc_nightelf',.16)
  body.holdConstruction=(view,p)=>{body.held=p;assert.equal(view.build,.35)}
  body.pose=()=>assert.fail('an unfinished active Birth must not return to Stand')
  const subject={id:3,kind:body.kind,build:.35}
  const loss=new Wc3Loss(body,{subject,deathType:'under_construction'},0)
  assert.equal(body.held,.35)
  assert.equal(loss.progress,.35)
  assert.equal(loss.ruin,false)
  loss.update(loss.fallTime)
  assert.equal(body.rig.visible,false)
  loss.dispose()
  assert.equal(body.root.children.length,1)
})

test('a completed death snapshot without build can retain a grounded broken foundation',()=>{
  const body=site('wc_undead',.94)
  body.clearSection=()=>body.section?.dispose()
  body.pose=()=>undefined
  body.sample=()=>{}
  body.constructionPose=(spec,view,progress)=>{
    assert.equal(view.build,1)
    body.section=new ConstructionSection(body,spec,body.bounds,true)
    body.section.update(progress)
  }
  const subject={id:3,kind:body.kind}
  const loss=new Wc3Loss(body,{subject,deathType:'normal'},0)
  assert.equal(loss.ruin,true)
  assert.equal(loss.progress,1)
  loss.update(loss.fallTime)
  assert.equal(body.section.coverage.value,siteProfile('wc_undead').ruin)
  assert.ok(loss.duration>30)
  assert.equal(body.rig.visible,true)
  loss.dispose()
  body.clearSection()
  assert.equal(body.root.children.length,1)
})
