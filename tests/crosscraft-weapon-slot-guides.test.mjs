import test from 'node:test'
import assert from 'node:assert/strict'
import {Bone,Group,Vector3} from 'three'
import {WC3_UNIT_SPECS} from '../src/units/wc3-catalog.ts'
import {Sc2Combat} from '../src/domain/sc2-combat.ts'
import {Wc3Sockets} from '../src/presentation/models/wc3/sockets.mjs'
import {weaponStyle,palette} from '../src/presentation/stage/wc3-effects/plans.mjs'
import {drawArrow} from '../src/presentation/stage/wc3-effects/weapon-ranged.mjs'
import {isWhiff} from '../src/presentation/stage/wc3-effects/weapon-shared.mjs'

test('all WC3 weapon slots keep their melee or projectile family, including dormant and neutral slots',()=>{
  let slots=0,armed=0
  for(const [kind,spec] of Object.entries(WC3_UNIT_SPECS)){
    if(spec.weaponSlots.length)armed++
    for(const w of spec.weaponSlots) {
      const style=Sc2Combat.prototype.shotStyleFor({kind},w)
      const {shape}=weaponStyle({style,sourceKind:kind,weaponSlot:w.slot,targetAir:w.target==='air',
        travelSeconds:w.weaponType!=='instant' && w.weaponType!=='normal' && w.missileSpeed>0?.4:0})
      assert.equal(['slash','cleave','claw','twin'].includes(shape),w.weaponType==='normal',w.id)
      slots++
    }
  }
  assert.equal(armed,163)
  assert.equal(slots,218)
  for(const [code,shape] of Object.entries({
    ngna:'arrow',ngnw:'arc',uobs:'arc',nfsh:'flame',nfsp:'flame',emtg:'cleave',
  }))assert.equal(weaponStyle({sourceKind:'wc3_'+code,weaponSlot:code==='emtg'?2:1,
    style:code==='emtg'?'wc_lob':'plasma'}).shape,shape,code)
})

test('ordinary arrows use one physical shaft or the supplied mesh without a luminous tracer',()=>{
  const start=new Vector3(10,45,90),to=new Vector3(10,16,290)
  for(const raw of ['Emoo','earc','ehpr','Nbrn','Nngs','ngna','hgtw','owtw']){
    for(const loaded of [true,false]){
      let shafts=0,models=0
      const brush={ink:{link(){shafts++},tri(){}}}
      const source={start,seed:5,key:'wcfx_u'+raw,travel:.5,weaponRaw:raw,arch:12,pal:palette.moon}
      drawArrow(brush,{render(key,p,dir){
        models++
        assert.ok(dir.z>0 && Math.abs(dir.x)<1e-6)
        return loaded
      }},source,to,0)
      assert.equal(models,1,raw)
      assert.equal(shafts,loaded?0:1,raw)
      drawArrow({},null,{...source,missed:true},to,.51)
    }
  }
  assert.equal(isWhiff({needsHit:true}),true)
  assert.equal(isWhiff({needsHit:true,confirmed:true}),false)
  assert.equal(isWhiff({missed:true}),true)
  assert.equal(isWhiff({}),false)
})

function fixture(code) {
  const sockets=new Wc3Sockets(),root=new Group(),rig=new Group()
  root.add(rig)
  root.position.set(10,62,80)
  root.rotation.y=.7
  rig.scale.setScalar(1.2)
  const body={root,rig,kind:'wc3_'+code,spec:WC3_UNIT_SPECS['wc3_'+code],entity:{}}
  function bind(name,x,y,z) {
    const node=new Bone()
    node.name=name
    node.position.set(x,y,z)
    rig.add(node)
    sockets.bind(node)
    return node
  }
  return {sockets,body,bind}
}

test('manual bow casts use the release grip and a collapsed helper gives way to the visible hand',()=>{
  for(const [code,spell] of [['Emoo','AHfa'],['Nbrn','ANba'],['Nngs','ANfa']]){
    const {sockets,body,bind}=fixture(code)
    body.entity.spell='Spell:'+spell
    const grip=bind('weapon_bind_jnt',6,34,11)
    const hand=bind(code==='Emoo'?'hand_right_ref':'hand_left_ref',2,30,8)
    bind('weapon_ref',20,51,4)
    const weapon=sockets.world(body,'weapon',1)
    assert.ok(weapon.distanceTo(sockets.world(body,'cast'))<1e-6)
    grip.scale.setScalar(0)
    const next=sockets.world(body,'cast')
    assert.ok(next.distanceTo(weapon)>1)
    assert.ok(next.distanceTo(hand.getWorldPosition(new Vector3()))<4)
  }
})

test('neutral poacher, rank-three hawk and towers resolve the correct world-space sockets',()=>{
  for(const [code,joint] of [['ngna','bow_bind_jnt'],['nwe3','Weapon Ref_1']]){
    const {sockets,body,bind}=fixture(code)
    bind('hand_right_ref',4,1,0)
    const muzzle=bind(joint,4,21,19)
    assert.ok(sockets.world(body,'weapon',1).distanceTo(muzzle.getWorldPosition(new Vector3()))<1e-6)
  }
  for(const [code,z] of [['hgtw',120],['unp2',260],['uzg2',120]]){
    const {sockets,body}=fixture(code)
    assert.equal(sockets.world(body,'impact').y,62+z*.375*1.2)
  }
})
