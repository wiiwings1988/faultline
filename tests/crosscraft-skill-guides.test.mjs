import test from 'node:test'
import assert from 'node:assert/strict'
import {D,stampedeAt} from '../src/domain/shared.ts'
import {SC_HERO_ABILITIES,talent,unitAbilities} from '../src/domain/crosscraft/abilities.ts'
import {WC3_ABILITIES,WC3_DEPENDENCIES,WC3_UNIT_SPECS} from '../src/units/wc3-catalog.ts'
import {castPreview,castSkillId,pointTarget,usableSpellTarget} from '../src/presentation/models/wc3/cast-preview.ts'
import {tavernHeroes} from '../src/presentation/wc3-recruitment.ts'
import {castDetails} from '../src/presentation/stage/cast-details.mjs'

const frame={viewerTeam:0,rules:'warcraft',map:'training',entities:[]}
const actor={id:1,kind:'wc3_hfoo',team:0,hp:100,x:410,y:350}
const point={x:510,y:350}
const enemy={...actor,...point,team:1,id:2}
function action(id,level=1) {
  const t=talent(id,level)
  return {...t,id:'hero:cast:'+id,level,
    pathLength:id==='scx_marshal_r'?t.power:undefined,minRange:id==='scx_flicker_q'?t.power:undefined}
}
const plan=(id,at=point,hit)=>castPreview(actor,action(id),frame,at,hit)

test('each tavern, ordinary and SCX command resolves from the skill on any actor, in any UI skin',()=>{
  const tavern=tavernHeroes.flatMap(k=>WC3_DEPENDENCIES[k].heroAbilities)
  const ordinary=new Set(Object.keys(WC3_UNIT_SPECS).flatMap(unitAbilities))
  const sc=Object.keys(SC_HERO_ABILITIES)
  assert.equal(tavern.length,32)
  assert.equal(sc.length,51)
  assert.ok(ordinary.size>=75)
  for (const id of [...tavern,...ordinary,...sc]) {
    for (let level=1;level<=(WC3_ABILITIES[id]?.levels || 3) && talent(id,level);level++) {
      const skill=action(id,level)
      const original=castPreview(actor,skill,frame,point,enemy)
      assert.ok(original,id)
      const other={...actor,kind:'scx_hero_marshal'}
      const changed=castPreview(other,skill,{...frame,playerRace:'zerg'},point,enemy)
      const shape=p=>[p.reach,p.wave,p.circle?.radius,p.circle?.texture,p.rings?.map(r=>r.radius)]
      assert.deepEqual(shape(changed),shape(original),id)
    }
  }
  assert.equal(castSkillId('hero:use:0:ANst'),undefined)
  assert.equal(castSkillId('hero:auto:Ahea'),undefined)
  assert.equal(castPreview(actor,action('Adis'),{...frame,rules:'starcraft'},point).circle.radius,75)
})

test('wards, scans and corpse search show the rule radius, not an unrelated table field',()=>{
  for (const [id,radius] of [['Afla',675],['AHta',337.5]]) {
    assert.equal(talent(id).radius,radius)
    assert.equal(plan(id).circle.radius,radius)
    assert.equal(plan(id).reach,0)
  }
  assert.equal(plan('Arai').circle.radius,170)
  assert.equal(plan('Amfl').circle.radius,282)
  assert.equal(plan('Asta').circle.radius,150)
  assert.equal(plan('Asta').rings[0].radius,65.625)
  assert.equal(plan('Ahwd').circle.radius,185)
  assert.equal(plan('Aeye').rings[0].radius,412.5)
  const tree={...point,resource:{appearance:'tree',radius:20},hp:30,id:7}
  assert.equal(pointTarget(actor,'Aesn',point,frame),undefined)
  assert.equal(pointTarget(actor,'Aesn',{x:542,y:350},{...frame,entities:[tree]}),tree)
  assert.equal(plan('Aesn',point,tree).circle.center,tree)
  assert.equal(plan('Aesn',point,tree).rings[0].radius,337.5)
})

test('tavern direction, moving zones and upgraded rocket coverage',()=>{
  assert.deepEqual(plan('ANbf').wave,{dx:1,dy:0,reach:140.625,near:46.875,far:112.5})
  assert.equal(plan('ANfl',point,enemy).wave.reach,337.5)
  assert.equal(plan('ANfl',point,actor).wave,undefined)
  assert.deepEqual(plan('ANto').rings.map(r=>r.radius),[46.875,103.125,225])
  assert.equal(plan('ANto').circle.radius,243.75)
  const rocket={...action('ANcs'),radius:WC3_ABILITIES.ANc3.levelStats[0].area*.375}
  assert.equal(castPreview(actor,rocket,frame,point).circle.radius,108.75)
  const details=castDetails(),p=plan('ANst')
  details.draw(p,()=>6)
  const {drawRange,attributes:{position}}=details.mesh.geometry
  assert.ok(drawRange.count<=position.count)
  assert.equal(p.rings[0].radius,478.125)
  const start=stampedeAt(actor.x,actor.y,point.x,point.y,p.circle.radius,0,0)
  assert.equal(position.getX(96*6),start.x)
  details.draw(plan('ANto'),null)
  assert.equal(details.mesh.geometry.drawRange.count,3*96*6)
  details.dispose()
})

test('SCX action replacements, short charges, fixed beams, inner radii and moving flight corridor',()=>{
  assert.deepEqual(plan('scx_marshal_q').wave,{dx:1,dy:0,near:24,far:24,reach:300})
  assert.equal(plan('scx_oracle_r').wave.reach,345)
  assert.equal(plan('scx_vow_q').wave.reach,100)
  assert.equal(plan('scx_vow_q',{x:900,y:350}).wave.reach,150)
  assert.deepEqual(plan('scx_marshal_r').flight,{start:{x:270,y:350},to:{x:750,y:350},radius:165})
  assert.equal(plan('scx_matron_r').circle.center,actor)
  assert.equal(plan('scx_weaver_dw',point,enemy).circle.radius,85)
  assert.equal(plan('scx_weaver_dq',point,enemy).circle,undefined)
  assert.equal(plan('scx_weaver_dq',point,enemy).reach,255+D[enemy.kind].r)
  assert.equal(plan('scx_bastion_oq').circle.radius,82)
  assert.equal(plan('scx_bastion_oq').rings,undefined)
  for (const [id,r] of [['bastion_q',36],['shade_r',60],['thorn_r',80],['mind_w',38],['flicker_q',35]]) {
    assert.equal(plan('scx_'+id).rings[0].radius,r)
  }
  const learn={...action('scx_weaver_dw'),id:'hero:learn:scx_weaver_w',indicatorId:'scx_weaver_dw'}
  assert.equal(castPreview(actor,learn,frame,null,undefined,true).reach,225)
  const skill=action('scx_matron_r')
  const tumor={...actor,id:9,kind:'scx_tumor',lifeRatio:1,tunnelExitReady:false}
  assert.equal(usableSpellTarget(actor,skill,'scx_matron_r',frame,tumor),false)
  assert.equal(usableSpellTarget(actor,skill,'scx_matron_r',frame,{...tumor,tunnelExitReady:true}),true)
})
