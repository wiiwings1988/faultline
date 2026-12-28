import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import {WC3_UNIT_SPECS as units} from '../src/units/wc3-catalog.ts'
import {attackPoint,CastPose,fieldAction,poseRemaining,selectWc3Clip} from '../src/presentation/models/wc3/animation.mjs'
import {MovingCast} from '../src/presentation/models/wc3/moving-cast.mjs'
import {Wc3Sockets} from '../src/presentation/models/wc3/sockets.mjs'
import {Wc3Loss} from '../src/presentation/models/wc3/casualty.mjs'
import {WarcraftEffects} from '../src/presentation/stage/wc3-effects/index.mjs'

// Presentation fixtures only. The simulation's order validation and delivery
// of damage are exercised separately from these pose and rendering contracts.
test('one cast clock spans preparation, committed release and the rider moving again',()=>{
  const spec=units.wc3_Udea, point=spec.castPointSec
  const clock=new CastPose()
  const e={spell:'Spell:AUdc',castWindup:point*.5}
  assert.equal(fieldAction(spec,e,true,false),'spell')
  clock.update(e,2)
  assert.equal(clock.position(point,1),point*.5)
  assert.ok(Math.abs(clock.position(point,.2)-.0995)<1e-6)
  clock.commit('AUdc',2.25,true)
  delete e.castWindup
  clock.update(e,2.25)
  assert.equal(clock.position(point,1),point)
  const rig=new T.Group(), hand=new T.Bone()
  hand.name='bone_hand_right'
  rig.add(hand)
  const track=new T.VectorKeyframeTrack('bone_hand_right.position',[0,1],[0,0,0,0,10,0])
  const clips=new Map([['spell 1',new T.AnimationClip('Spell 1',1,[track])]])
  const moving=new MovingCast(rig)
  e.moving=true
  clock.update(e,2.375)
  moving.prepare(spec,clips,fieldAction(spec,e,true,false),e)
  moving.sample(clock,point)
  assert.ok(Math.abs(hand.position.y-(point+.125)*10)<1e-5)
  moving.dispose()
  clock.update({},3)
  clock.update({spell:e.spell},4)
  assert.equal(clock.position(point,1),0)
  const morph={spell:'Spell:Abrf',castWindup:.15}
  assert.equal(fieldAction(units.wc3_edoc,morph,false,false),'spell')
  delete morph.castWindup
  assert.equal(fieldAction(units.wc3_edoc,morph,false,false),'morph')
})

test('weapon slot selects the matching attack point and clip, with legacy ground and air defaults',()=>{
  assert.equal(poseRemaining(.25,.3,0),.3)
  assert.equal(poseRemaining(.25,.3,.02),.3-.02)
  assert.equal(poseRemaining(.25,.3,.1),.25)
  assert.equal(poseRemaining(0,.03,.01),0)
  assert.equal(attackPoint(units.wc3_echm,false,1),.7)
  assert.equal(attackPoint(units.wc3_echm,false,2),.5)
  assert.equal(attackPoint(units.wc3_echm,false),.5)
  assert.equal(attackPoint(units.wc3_etrp,false,2),.6)
  assert.equal(attackPoint(units.wc3_etrp,false,1),.4)
  assert.equal(attackPoint(units.wc3_hrtt,true),.125)
  const clips=new Map([['attack 1','lightning'],['attack spell 1','acid']])
  assert.equal(selectWc3Clip(clips,units.wc3_echm,'attack',{attackSlot:1}),'acid')
  assert.equal(selectWc3Clip(clips,units.wc3_echm,'attack',{attackSlot:2}),'lightning')
})

function layer(){
  const hand=new T.Vector3(18,34,22), chest=new T.Vector3(190,28,31)
  const caster={base:new T.Group(),body:{castWorld:()=>hand.clone()},e:{id:1,kind:'wc3_Udea'}}
  caster.base.position.set(15,2,22)
  const target={base:new T.Group(),body:{impactWorld:()=>chest.clone()},e:{id:2,kind:'wc3_hfoo'}}
  target.base.position.set(190,4,31)
  const actors=new Map([[1,caster],[2,target]])
  const flashes=[]
  const pool={emitMuzzleFlashLight(...args){flashes.push(args)},pulseContinuousLight(){}}
  const fx=new WarcraftEffects(new T.Scene(),()=>4,pool,null,actors)
  return {fx,actors,caster,target,hand,chest,flashes}
}
const spell={type:'spell',id:5,phase:'cast',tick:20,spellId:'AUdc',sourceKind:'wc3_Udea',
  shooterId:1,targetId:2,x:15,y:22,tx:190,ty:31,travelSeconds:.5}

test('cancellable hand charge never draws a projectile, target marker or release light',()=>{
  const {fx,caster,flashes}=layer()
  caster.e.spell='Spell:AUdc'
  caster.e.castWindup=.3
  fx.draw(.8)
  assert.equal(fx.active.length,0)
  assert.equal(flashes.length,0)
  const b=fx.b.light
  assert.ok(b.count>0)
  for(let i=0;i<b.count;i++)assert.ok(b.pos.getX(i)<40)
  delete caster.e.spell
  delete caster.e.castWindup
  fx.draw(.85)
  assert.equal(b.count,0)
  fx.dispose()
})

test('release is sampled once, follows a visible chest during travel and fixes the landing even offscreen',()=>{
  const {fx,hand,chest,flashes}=layer()
  fx.spell(spell,1)
  fx.draw(.98)
  assert.equal(fx.b.light.count,0)
  assert.equal(flashes.length,0)
  hand.y+=4
  fx.draw(1)
  const missile=fx.active[0]
  assert.deepEqual(missile.start,hand)
  assert.equal(missile.travel,.5)
  hand.x=90
  chest.x=211
  fx.draw(1.25)
  assert.equal(missile.start.x,18)
  assert.deepEqual(missile.p,chest)
  assert.equal(flashes.length,1)
  chest.x=228
  fx.draw(1.5,{x:3000,y:3000,w:40,h:40})
  chest.x=250
  fx.draw(1.62)
  assert.equal(missile.p.x,228)
  fx.dispose()
})

test('a visible net persists exactly with the inspector state, independent of the original caster',()=>{
  const {fx,actors,target}=layer()
  const rendered=[]
  fx.models.render=(key,p)=>{rendered.push([key,p.x,p.y]);return false}
  fx.spell({...spell,spellId:'Aens',sourceKind:'wc3_orai',seconds:6},1)
  fx.draw(1.25)
  assert.deepEqual(rendered,[])
  actors.delete(1)
  target.e.heroView={netted:'Aens'}
  fx.draw(1.5)
  assert.deepEqual(rendered,[['wcfx_sAens',190,4]])
  target.base.position.x=210
  fx.draw(2)
  assert.deepEqual(rendered.at(-1),['wcfx_sAens',210,4])
  delete target.e.heroView.netted
  fx.draw(2.1)
  assert.equal(fx.b.light.count,0)
  assert.equal(rendered.length,2)
  fx.dispose()
})

test('a lobbed artillery round keeps its ground aim and the second missile slot follows the target',()=>{
  const {fx,hand,chest}=layer()
  const shot={type:'shot',sourceKind:'wc3_hmtm',style:'wc_lob',targetId:2,travelSeconds:.6}
  for(const weaponSlot of [1,2])fx.shot({...shot,weaponSlot},hand,chest,1)
  chest.x=212
  fx.draw(1.2)
  assert.equal(fx.active[0].p.x,190)
  assert.equal(fx.active[0].p.y,5)
  assert.equal(fx.active[1].p.x,212)
  fx.dispose()
})

test('corrosive and electric death rigs take local hand joints without applying flight height twice',()=>{
  const root=new T.Group(),rig=new T.Group(),sockets=new Wc3Sockets()
  root.position.set(300,62,180)
  root.rotation.y=1.7
  root.add(rig)
  const hand=new T.Bone()
  hand.name='Hand_Right_Ref'
  hand.position.set(4,27,6)
  rig.add(hand)
  sockets.bind(hand)
  const body={kind:'wc3_Obla',spec:units.wc3_Obla,entity:{},root,rig,sockets,clips:new Map(),flash:new T.Vector3()}
  assert.ok(sockets.world(body,'cast').distanceTo(hand.getWorldPosition(new T.Vector3()))<1e-6)
  body.action='spin'
  rig.rotation.y=2
  const motion=new Wc3Loss(body,{subject:{id:4},deathType:'electrocute'},0)
  assert.equal(rig.rotation.y,0)
  const anchor=motion.anchor
  const out=new T.Vector3()
  assert.ok(anchor(out,1).distanceTo(hand.position)<1e-6)
  hand.position.y=6
  assert.ok(anchor(out,1).distanceTo(hand.position)<1e-6)
  motion.dispose()
})

test('a fatal contact finishes only the missile due this tick, before the dying pose is detached',()=>{
  const {fx,actors,chest}=layer()
  fx.spell(spell,1)
  fx.spell({...spell,id:6,travelSeconds:.6},1)
  fx.draw(1.42)
  const [due,later]=fx.active
  const death={type:'blast',id:7,tick:30,x:202,y:39,hitDamage:48,hitElement:'death',
    deathType:'normal',subject:{id:2,kind:'wc3_hfoo'}}
  assert.equal(fx.contact(death,1.5,40),true)
  actors.delete(2)
  chest.set(0,0,0)
  fx.draw(1.46)
  assert.ok(fx.active.includes(due) && !fx.active.includes(later))
  assert.deepEqual(due.p,new T.Vector3(202,28,39))
  fx.draw(1.5)
  assert.ok(fx.b.light.count>0)
  assert.equal(fx.active.filter(s=>s.plan.mode==='contact').length,1)
  fx.draw(1.95)
  assert.equal(fx.active.length,0)
  fx.dispose()
})

test('a normal airborne kill preserves the flight without duplicating the generic impact',()=>{
  const {fx,actors,chest,hand,target}=layer()
  target.flyLift=62
  target.e.flying=true
  chest.y+=62
  fx.shot({type:'shot',sourceKind:'wc3_earc',tick:20,travelSeconds:.5,targetId:2,targetAir:true},
    hand,chest,1)
  fx.draw(1.3)
  const death={type:'blast',tick:30,x:203,y:42,hitDamage:14,deathType:'normal',
    subject:{id:2,kind:'wc3_hfoo',flying:true}}
  assert.equal(fx.contact(death,1.5,40),false)
  actors.delete(2)
  fx.draw(1.48)
  assert.equal(fx.active.length,1)
  assert.deepEqual(fx.active[0].p,new T.Vector3(203,90,42))
  fx.draw(1.52)
  assert.ok(fx.b.light.count+fx.b.ink.count>0)
  fx.dispose()
})

test('leaving vision has no final impact even when the next draw is past the scheduled hit',()=>{
  const {fx,actors}=layer()
  fx.spell(spell,1)
  fx.draw(1.3)
  actors.delete(2)
  fx.draw(1.55)
  assert.equal(fx.active.length,0)
  fx.dispose()
})
