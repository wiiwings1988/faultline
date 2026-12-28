import assert from 'node:assert/strict'
import test from 'node:test'
import {fieldAction,clipRate,selectWc3Clip} from '../src/presentation/models/wc3/animation.mjs'
import {WC3_ABILITIES as abilities,WC3_UNIT_SPECS as units} from '../src/units/wc3-catalog.ts'

const clipMap = text=>new Map(text.split('|').map(n=>[n,n]))
function pose(code,options,names) {
  const unit=units['wc3_'+code]
  return selectWc3Clip(clipMap(names),unit,fieldAction(unit,options,options.firing,options.tree),options)
}

test('spell tags distinguish wind-up, area attacks, alternate form and sustained channels',()=>{
  const king='stand 1|spell throw 1|spell slam 1|spell alternate throw 1|spell alternate slam 1'
  assert.deepEqual(abilities.AHtb.animationNames,['spell','throw'])
  assert.equal(pose('Hmkg',{spell:'Spell:AHtb'},king),'spell throw 1')
  assert.equal(pose('Hmkg',{spell:'Spell:AHtc'},king),'spell slam 1')
  assert.equal(pose('Hmkg',{spell:'Spell:AHtb',heroView:{avatar:true}},king),'spell alternate throw 1')
  assert.equal(pose('Ofar',{spell:'Spell:AOcl'},'spell 1|spell chain lightning 1'),'spell chain lightning 1')
  assert.equal(pose('Hamg',{spell:'Channel:AHbz'},'spell 1|stand channel 1'),'stand channel 1')
  assert.equal(pose('Hblm',{spell:'Channel:AHdr'},'spell 1|spell channel 1'),'spell channel 1')
  assert.equal(pose('Nalc',{spell:'Spell:ANab'},'spell channel 1|attack spell two'),'attack spell two')
  assert.equal(pose('Udre',{spell:'Spell:AUcs'},'spell 1|spell slam 1'),'spell slam 1')
})

test('battle stances stay attached to the moving actor',()=>{
  const defend='walk defend 1|stand defend 1|attack defend 1|walk 1|stand 1|attack 1'
  for (const [flags,stance] of [[{},'stand'],[{moving:true,firing:true},'walk'],[{firing:true},'attack']]) {
    assert.equal(pose('hfoo',{...flags,heroView:{defending:true}},defend),stance+' defend 1')
  }
  assert.equal(pose('Obla',{moving:true,heroView:{spinning:true}},'stand 1|attack walk stand spin 1'),'attack walk stand spin 1')
  assert.equal(pose('emtg',{firing:true,heroView:{wieldingTree:true}},'attack 1|attack upgrade 1'),'attack upgrade 1')
  assert.equal(pose('Nrob',{spell:'Spell:ANcs'},'spell one|spell alternate one'),'spell alternate one')
  assert.equal(pose('edcm',{spell:'Spell:Abrf'},'stand alternate 1|morph|morph alternate'),'morph')
  assert.equal(pose('edoc',{spell:'Spell:Abrf'},'stand 1|morph|morph alternate'),'morph alternate')
  assert.equal(pose('Nrob',{spell:'Spell:ANrg'},'stand alternate 1|morph|morph alternate'),'morph')
  assert.equal(pose('nshe',{firing:true,heroView:{polymorph:'wc3_nshe'}},'attack 1|stand 1'),'stand 1')
})

test('movement overrides the last shot and follows authored locomotion and cargo speeds',()=>{
  assert.equal(fieldAction(units.wc3_hfoo,{moving:true},true),'walk')
  assert.equal(pose('okod',{moving:true},'walk fast 1|walk 1'),'walk fast 1')
  assert.equal(pose('Nplh',{moving:true,moveRate:.4},'walk fast 1|walk 1'),'walk 1')
  assert.equal(clipRate(units.wc3_hpea,{moveRate:.6},'walk lumber','Walk Lumber 1'),.6)
  assert.equal(clipRate(units.wc3_ogru,{moveRate:0},'walk','Walk 1'),0)
  assert.equal(clipRate(units.wc3_okod,{},'walk','Walk Fast 1'),220/309)
  for (const code of ['hpea','opeo']) {
    const spec=units['wc3_'+code]
    assert.equal(fieldAction(spec,{order:'repair',gathering:true},false),'stand work')
    assert.equal(fieldAction(spec,{order:'harvest',gathering:true},false,true),'attack lumber')
    assert.equal(fieldAction(spec,{moving:true,rules:'warcraft',gasCargo:10},false),'walk lumber')
    assert.equal(fieldAction(spec,{moving:true,rules:'starcraft',gasCargo:10},false),'walk gold')
  }
  assert.equal(pose('uaco',{order:'repair'},'stand 1|stand work gold 1'),'stand work gold 1')
})

test('source hover offsets and native elemental units survive projection',()=>{
  assert.equal(units.wc3_uban.hoverHeight,18.75)
  assert.equal(units.wc3_Ulic.hoverHeight,11.25)
  assert.equal(units.wc3_ushd.hoverHeight,11.25)
  for (const code of ['npn1','npn2','npn3','ncgb','ncg1','ncg2','ntor']) {
    assert.ok(units['wc3_'+code].attributes.includes('Summoned'))
  }
  assert.equal(selectWc3Clip(clipMap('birth|stand 1'),units.wc3_npn1,'death',{}),undefined)
})
