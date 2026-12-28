import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import {WC3_UNIT_SPECS as units} from '../src/units/wc3-catalog.ts'
import {CastPose,fieldAction,isChannelLoop,selectWc3Clip,selectWc3HitClip} from '../src/presentation/models/wc3/animation.mjs'
import {MovingCast,upperBodyClip} from '../src/presentation/models/wc3/moving-cast.mjs'
import {applyContact,newContact,wcImpactStyle} from '../src/presentation/models/wc3/casualty.mjs'
import {Wc3PoseOffsets} from '../src/presentation/models/wc3/pose-offsets.mjs'
import {Wc3Sockets} from '../src/presentation/models/wc3/sockets.mjs'

const tracks = (...names)=>new Map(names.map(name=>[name.toLowerCase(),new T.AnimationClip(name,1,[])]))
function spell(kind,id,clips,extra={}) {
  return selectWc3Clip(clips,units['wc3_'+kind],'spell',{spell:'Spell:'+id,...extra})?.name
}

test('four factions keep their distinct cast, attack, stance and channel sequences',()=>{
  const dwarf=tracks('Stand 1','Stand Alternate 1','Spell Throw 1','Spell Slam 1',
    'Spell Alternate Throw 1','Spell Alternate Slam 1')
  assert.equal(spell('Hmkg','AHtb',dwarf),'Spell Throw 1')
  assert.equal(spell('Hmkg','AHtc',dwarf,{heroView:{avatar:true}}),'Spell Alternate Slam 1')
  assert.equal(spell('Hmkg','AHav',dwarf,{heroView:{avatar:true}}),'Stand Alternate 1')
  const orc=tracks('Stand 1','Spell 1','Spell 2')
  assert.equal(spell('odoc','Ahwd',orc),'Spell 2')
  assert.equal(spell('odoc','Asta',orc),'Spell 1')
  assert.equal(spell('oshm','Ablo',orc),'Spell 2')
  const elf=tracks('Stand 1','Spell Throw 1','Spell Slam 1','Spell 1')
  assert.equal(spell('Ewar','AEbl',elf),'Spell Throw 1')
  assert.equal(spell('Ewar','AEfk',elf),'Spell Slam 1')
  const lich=tracks('Stand 1','Spell 1','Stand Channel 1')
  const channel=selectWc3Clip(lich,units.wc3_Ulic,'channel',{spell:'Channel:AUdd'})
  assert.equal(channel.name,'Stand Channel 1')
  assert.ok(isChannelLoop(channel,'AUdd'))
  const beetle=tracks('Stand 1','Spell 1','Spell Throw 1','Spell Channel 1')
  assert.equal(spell('Ucrl','AUcb',beetle),'Spell Throw 1')
  assert.equal(spell('Ucrl','AUls',beetle),'Spell Channel 1')
  const walker=tracks('Stand 1','Attack 1','Morph Spell')
  assert.equal(spell('ospm','Aspl',walker),'Morph Spell')
  assert.equal(spell('otbr','Auco',tracks('Stand 1','Attack 1','Death Spell 1')),'Stand 1')
  const druid=tracks('Stand 1','Morph','Morph Alternate','Attack Spell Alternate 1')
  assert.equal(spell('edoc','Abrf',druid,{castWindup:.1}),'Stand 1')
  assert.equal(spell('edcm','Ara2',druid),'Attack Spell Alternate 1')
  assert.equal(fieldAction(units.wc3_earc,{moving:true,spell:'Spell:Ashm'},false,false),'walk')
})

test('a cast cue survives interpolation of the old wind-up but cannot survive a cancelled or new cast',()=>{
  const clock=new CastPose()
  const point=units.wc3_Udea.castPointSec
  const e={spell:'Spell:AUdc',castWindup:.1}
  clock.update(e,.9)
  clock.commit('AUdc',1,false)
  clock.update({...e,castWindup:.05},.95)
  assert.ok(clock.position(point,1)<point)
  clock.update({spell:e.spell},1.1)
  assert.ok(Math.abs(clock.position(point,1)-(point+.1))<1e-6)
  assert.equal(clock.position(point,.2),.199)
  assert.ok(clock.position(point,3)>point+.2)
  clock.update({},2)
  clock.update({spell:e.spell},2.1)
  assert.equal(clock.position(point,1),0)
  clock.update({spell:e.spell,castWindup:.4},2.2)
  assert.ok(clock.position(point,1)<.1)
  clock.update({},2.25)
  assert.equal(clock.spell,undefined)
})

test('moving cast masks the entire rider arm chain but preserves mounts, legs and geoset scale',()=>{
  const mk=(bone,property='position')=>new T.VectorKeyframeTrack(bone+'.'+property,[0,1],[0,0,0,1,1,1])
  const clip=new T.AnimationClip('Spell 1',1,[
    mk('L_upr_arm_bind_jnt'),mk('R_lwr_arm_twist_01_bind_jnt'),mk('bone_hand_right'),
    mk('weapon_bind_jnt'),mk('mount_bone_head'),mk('mount_neck_bind_jnt'),
    mk('mount_L_arm_01_bind_jnt'),mk('L_foreleg_shoulder_bind_jnt'),mk('bone_chest','scale')])
  assert.deepEqual(upperBodyClip(clip).tracks.map(t=>t.name),['L_upr_arm_bind_jnt.position',
    'R_lwr_arm_twist_01_bind_jnt.position','bone_hand_right.position','weapon_bind_jnt.position'])
  assert.deepEqual(upperBodyClip(clip,true).tracks.map(t=>t.name),
    ['mount_bone_head.position','mount_neck_bind_jnt.position'])
  const group=new T.Group(),arm=new T.Bone()
  arm.name='L_upr_arm_bind_jnt'
  group.add(arm)
  arm.position.set(3,4,5)
  const authored=new T.AnimationClip('Spell 1',1,[mk(arm.name)])
  const moving=new MovingCast(group)
  moving.prepare(units.wc3_Udea,new Map([['spell 1',authored]]),'walk',{spell:'Spell:AUdc'})
  moving.sample({position:()=>.5},.4)
  assert.deepEqual(arm.position.toArray(),[.5,.5,.5])
  moving.restore()
  assert.deepEqual(arm.position.toArray(),[3,4,5])
  moving.dispose()
})

test('native hit clips never replace a different live form or interrupted attack and cast',()=>{
  const clips=tracks('Stand 1','Stand Hit 1','Stand Alternate 1')
  assert.equal(selectWc3HitClip(clips,units.wc3_Hpal,{})?.name,'Stand Hit 1')
  assert.equal(selectWc3HitClip(clips,units.wc3_Hmkg,{heroView:{avatar:true}}),undefined)
  assert.equal(selectWc3HitClip(clips,units.wc3_hfoo,{heroView:{defending:true}}),undefined)
  assert.equal(fieldAction(units.wc3_Hpal,{attackWindup:.15},false,false),'attack')
  assert.equal(fieldAction(units.wc3_Hpal,{spell:'Spell:AHhb',castWindup:.15},false,false),'spell')
  assert.equal(fieldAction(units.wc3_Hpal,{moving:true},false,false),'walk')
})

test('contact stays on real pose joints, restores the baseline and respects hidden direction',()=>{
  const root=new T.Group(),rig=new T.Group(),chest=new T.Bone(),sockets=new Wc3Sockets()
  chest.name='bone_chest'
  root.add(rig)
  rig.add(chest)
  sockets.bind(chest)
  const offsets=new Wc3PoseOffsets(),body={spec:units.wc3_Hpal,root,rig,sockets,
    poseOffsets:offsets,entity:{},flash:new T.Vector3(),action:'attack'}
  const hit={cause:'impact',hitDamage:80,hitAngle:Math.PI}
  body.reaction=newContact(hit,body.spec,1)
  applyContact(body,1.08)
  assert.ok(chest.quaternion.z<0)
  assert.ok(body.flash.length()>0)
  assert.equal(root.position.length(),0)
  offsets.restore()
  assert.ok(chest.quaternion.angleTo(new T.Quaternion())<1e-6)
  body.reaction=newContact({...hit,hitAngle:undefined},body.spec,2)
  applyContact(body,2.08)
  assert.ok(Math.abs(chest.quaternion.z)<1e-6)
  offsets.restore()
  applyContact(body,2.3)
  assert.equal(body.reaction,undefined)
  assert.equal(body.flash.length(),0)
})

test('material and impact cause determine contact style without bleeding stone, wood or spirit',()=>{
  const hit={cause:'impact',hitDamage:50}
  for(const kind of ['wc3_emtg','wc3_efon','wc3_ewsp','wc3_ufro','wc3_hwat','wc3_ospm','wc3_hgyr']) {
    assert.equal(wcImpactStyle(units[kind],hit),'sparks',kind)
  }
  assert.equal(wcImpactStyle(units.wc3_Hpal,hit),'blood')
  assert.equal(wcImpactStyle(units.wc3_ugho,hit),'ichor')
  assert.equal(wcImpactStyle(units.wc3_efon,{cause:'fire'}),'singe')
  const plain=newContact(hit,units.wc3_hfoo,0)
  const magic=newContact({...hit,hitElement:'frost'},units.wc3_hfoo,0)
  const blast=newContact({...hit,cause:'explosive'},units.wc3_hfoo,0)
  assert.ok(blast.duration>plain.duration && blast.impulse>plain.impulse)
  assert.ok(magic.duration>plain.duration && magic.impulse<plain.impulse)
  assert.equal(newContact({...hit,hitDamage:0},units.wc3_hfoo,0),undefined)
})

test('active alternate and mounted cast sockets are resolved in the visible rig once',()=>{
  const root=new T.Group(),rig=new T.Group(),sockets=new Wc3Sockets()
  root.position.set(20,62,30)
  root.rotation.y=1.1
  root.add(rig)
  const joint=(name,x,y,z)=>{
    const node=new T.Bone()
    node.name=name
    node.position.set(x,y,z)
    rig.add(node)
    sockets.bind(node)
    return node
  }
  joint('Hand_Right_Ref',4,20,10)
  const alt=joint('Hand_Right_Alternate_Ref',5,24,12)
  const mouth=joint('Head_Mount_Ref',0,18,25)
  const body={root,rig,spec:units.wc3_edcm,active:{name:'Attack Spell Alternate 1'},entity:{spell:'Spell:Ara2'}}
  assert.ok(sockets.world(body,'cast').distanceTo(alt.getWorldPosition(new T.Vector3()))<1e-6)
  body.active={name:'Spell Slam 1'}
  body.entity.spell='Spell:Adev'
  assert.ok(sockets.world(body,'cast').distanceTo(mouth.getWorldPosition(new T.Vector3()))<1e-6)
})
