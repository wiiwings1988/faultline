import test from 'node:test'
import assert from 'node:assert/strict'
import {Group,Matrix4,Vector3} from 'three'
import {ALL_DEATH_TYPES,HZ} from '../src/domain/shared.ts'
import {WC3_UNIT_SPECS as specs} from '../src/units/wc3-catalog.ts'
import {deathArtProfile,deathArtPose,DeathAccent,wcDeathMaterial} from '../src/presentation/models/wc3/death-art.mjs'
import {Wc3Loss} from '../src/presentation/models/wc3/casualty.mjs'

function fixture(spec,reason,air=false,restored=false) {
  const root=new Group(),rig=new Group()
  root.add(rig)
  root.position.y=air?62:0
  rig.scale.setScalar(.8);rig.position.y=2
  const clips=new Map(['Death 1','Decay Flesh','Decay Bone'].map((name,i)=>[
    name.toLowerCase(),{name,duration:i?60:1.5},
  ]))
  const event={subject:{id:17,kind:spec.id,flying:air},deathType:reason,restored}
  const body={kind:spec.id,spec,entity:event.subject,clips,root,rig,flash:new Vector3(),
    pose(clip){this.active=clip;return {time:0}},sample(){},needsSection(){return false}}
  return {body,event}
}

const pose=(reason,age,air=false)=>deathArtPose(reason,deathArtProfile(specs.wc3_hfoo,reason,air),
  age,1,air,air?62:0,true,1)

test('all death categories use finite transforms, with distinct crush, tear, shock and lifecycle motion',()=>{
  for (const reason of ALL_DEATH_TYPES) {
    assert.ok(Object.values(pose(reason,.15)).every(Number.isFinite),reason)
    assert.ok(pose(reason,.15).coverage>=0 && pose(reason,.15).coverage<=1,reason)
  }
  assert.equal(pose('normal',.2).sy,1)
  assert.ok(pose('squish',.2).sy<.4 && pose('squish',.2).sx>1)
  assert.ok(pose('eviscerate',.2).x>.4)
  assert.notEqual(pose('electrocute',.15).x,pose('electrocute',.18).x)
  assert.equal(pose('eat',.57).coverage,0)
  assert.ok(pose('timeout',.55).sy>1 && pose('salvage',.55).sy<1)
  assert.equal(pose('disintegrate',1.1).coverage,0)
  assert.equal(pose('remove',.1).coverage,0)
})

test('airborne physical losses descend and bank; magical expiry and corrosion stay local',()=>{
  assert.ok(pose('normal',.45,true).altitude<62)
  assert.ok(Math.abs(pose('normal',.45,true).z)>.05)
  assert.equal(pose('blast',1,true).altitude,0)
  assert.equal(pose('timeout',.7,true).altitude,62)
  assert.equal(pose('disintegrate',.7,true).altitude,62)
})

test('death debris respects the actual surface, and each faction has its own expiry light',()=>{
  const expected={hfoo:'blood',ugho:'ichor',hmtt:'metal',emtg:'stone',efon:'wood',ufro:'bone',ewsp:'spirit'}
  for (const [code,material] of Object.entries(expected)) assert.equal(wcDeathMaterial(specs['wc3_'+code]),material)
  const expire=['hfoo','ogru','ugho','earc'].map(code=>deathArtProfile(specs['wc3_'+code],'timeout',false).accent.color)
  assert.equal(new Set(expire).size,4)
  assert.equal(deathArtProfile(specs.wc3_ewsp,'blast',false).accent.kind,'ascend')
  assert.equal(deathArtProfile(specs.wc3_hbar,'under_construction',false).accent,undefined)
  assert.equal(deathArtProfile(specs.wc3_hfoo,'remove',false).accent,undefined)
})

test('ballistic accent fragments settle before they fade even after an airborne loss',()=>{
  const {body,event}=fixture(specs.wc3_hgry,'blast',true)
  const art=new DeathAccent(body,event,deathArtProfile(body.spec,'blast',true),new Vector3(0,25,0),62)
  body.root.position.y=0
  art.update(art.plan.life*.8)
  const matrix=new Matrix4(),p=new Vector3()
  for (let i=0;i<art.plan.count;i++) {
    art.mesh.getMatrixAt(i,matrix)
    p.setFromMatrixPosition(matrix)
    assert.ok(p.y>0 && p.y<5,'fragment is near its ground contact')
  }
  art.update(art.plan.life)
  assert.equal(art.group.parent,null)
  art.dispose()
})

test('a second-order crush never distorts a retained or restored corpse',()=>{
  const record={created:0,until:90*HZ}
  const {body,event}=fixture(specs.wc3_hfoo,'squish')
  const loss=new Wc3Loss(body,event,0)
  loss.bindCorpse(record)
  loss.update(.2)
  assert.ok(body.rig.scale.y<.4)
  loss.update(1)
  assert.equal(body.active.name,'Decay Flesh')
  assert.equal(body.rig.scale.y,.8)
  assert.equal(loss.coverage,1)
  loss.dispose()
  const restored=fixture(specs.wc3_hfoo,'blast',false,true)
  const recovered=new Wc3Loss(restored.body,restored.event,0)
  assert.equal(recovered.art,undefined)
  recovered.bindCorpse(record)
  recovered.update(10)
  assert.equal(restored.body.active.name,'Decay Bone')
  assert.equal(restored.body.rig.scale.y,.8)
})

test('fatal slashes use the same surface as debris while elemental contact takes priority',async()=>{
  const {WarcraftEffects}=await import('../src/presentation/stage/wc3-effects/index.mjs')
  const {palette}=await import('../src/presentation/stage/wc3-effects/plans.mjs')
  const fx=Object.assign(Object.create(WarcraftEffects.prototype),{
    actors:new Map(),active:[],b:{floor:p=>p},
  })
  const cut=(code,hitElement)=>{
    fx.contact({subject:{id:1,kind:'wc3_'+code},x:0,y:0,type:'blast',deathType:'eviscerate',hitElement},1,24)
    return fx.active.at(-1).pal
  }
  assert.equal(cut('hfoo'),palette.blood)
  assert.equal(cut('ugho'),palette.plague)
  assert.equal(cut('ewsp'),palette.soul)
  assert.equal(cut('uske'),palette.iron)
  assert.equal(cut('hmtt'),palette.iron)
  assert.equal(cut('emtg'),palette.earth)
  assert.equal(cut('emtg','frost'),palette.ice)
})

test('a consumed hero cannot restart its Dissipate clip after disappearing',()=>{
  const {body,event}=fixture(specs.wc3_Obla,'timeout')
  body.clips.set('dissipate',{name:'Dissipate',duration:3})
  const loss=new Wc3Loss(body,event,0)
  loss.update(1.02)
  assert.equal(loss.coverage,0)
  assert.equal(loss.trail,undefined)
  loss.dispose()
})
