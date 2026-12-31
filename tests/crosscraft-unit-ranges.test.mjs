import assert from 'node:assert/strict'
import test from 'node:test'
import {World} from '../src/domain/world.ts'
import {CAMP_TEAM,D,HZ} from '../src/domain/shared.ts'
import {SC_HERO_ABILITIES,talent,unitAbilities} from '../src/domain/crosscraft/abilities.ts'
import {unitPassives} from '../src/domain/crosscraft/unit-ranges.ts'
import {WC3_ABILITIES,WC3_UNIT_SPECS} from '../src/units/wc3-catalog.ts'
import {castPreview,hoverOrder,usableSpellTarget} from '../src/presentation/models/wc3/cast-preview.ts'
import {castDetails} from '../src/presentation/stage/cast-details.mjs'

const frame={rules:'warcraft',viewerTeam:0,map:'training',entities:[]}
const caster={id:5,kind:'wc3_hfoo',team:0,hp:100,x:400,y:300}
const at={x:500,y:300}
const enemy={...caster,...at,team:1,id:6}
const action=(id,level=1)=>({...talent(id,level),id:'hero:cast:'+id,level})
function preview(id,level=1) {
  const skill=action(id,level)
  if (id==='scx_marshal_r') skill.pathLength=skill.power
  if (id==='scx_flicker_q') skill.minRange=skill.power
  return castPreview(caster,skill,frame,at,enemy)
}
function passive(id,level=1,options={},entities=[]) {
  const actor={...caster,...options,heroView:{passives:[{id,level}],actions:[]}}
  return castPreview(actor,hoverOrder('hero:passive:'+id,actor),{...frame,entities},null,undefined,true)
}

test('the complete set of 100 unit actions and 51 SCX actions resolves at every rank',()=>{
  const units=new Set(Object.keys(WC3_UNIT_SPECS).flatMap(unitAbilities))
  assert.equal(units.size,100)
  let count=0
  for (const id of units) for (const row of WC3_ABILITIES[id].levelStats) {
    count++
    assert.ok(preview(id,row.level),id)
    if (['Aclf','Adsm','Advm','ACtc','Awrs','ACrf','Adtn','Amel','Ara2','Aroa','Adis','Adcn'].includes(id)) {
      assert.equal(preview(id,row.level).circle.radius,row.area*.375,id)
    }
  }
  assert.equal(count,103)
  const sc=Object.keys(SC_HERO_ABILITIES)
  assert.equal(sc.length,51)
  count=0
  for (const id of sc) for (let rank=1;rank<=3 && talent(id,rank);rank++) {
    count++
    const t=talent(id,rank),plan=preview(id,rank)
    assert.ok(plan,id)
    if (t.aim==='self' || t.aim==='passive') assert.equal(plan.reach,id==='scx_ram_e'?80:0,id)
    else if (t.aim==='point') assert.equal(plan.reach,t.range,id)
    if (['scx_marshal_q','scx_oracle_r','scx_vow_q'].includes(id)) {
      assert.equal(plan.wave.near,t.radius)
      assert.equal(plan.wave.far,t.radius)
      assert.equal(plan.wave.reach,id==='scx_vow_q'?100:t.range)
      assert.equal(plan.lineOnly,undefined)
      assert.equal(plan.coneOnly,undefined)
    }
  }
  assert.equal(count,129)
})

test('splash bands, targeted dispels and alternate forms have distinct indicators',()=>{
  for (const id of ['Asds','Asdg','Asd2','Asd3']) {
    assert.equal(preview(id).circle.radius,93.75)
    assert.equal(preview(id).rings[0].radius,37.5)
  }
  assert.equal(preview('Afak').circle.radius,56.25)
  assert.equal(preview('Afak').rings[0].radius,28.125)
  assert.equal(castPreview(caster,action('Auco'),frame,at,{...enemy,flying:true}).circle.radius,75)
  for (const id of ['Aadm','ACd2','ACdm']) {
    assert.equal(talent(id).aim,'either')
    assert.equal(preview(id).circle,undefined)
    assert.equal(preview(id).reach,187.5+D[enemy.kind].r)
  }
  const ally={...enemy,kind:'wc3_hfoo',team:0}
  assert.equal(castPreview(caster,action('ACls'),frame,at,ally).circle.radius,60)
  assert.equal(preview('Alsh').circle.radius,60)
  for (const id of ['scx_shade_w','scx_oracle_w','scx_mind_q']) {
    const worker={...enemy,team:id==='scx_shade_w'?1:0,kind:'wc3_hpea'}
    assert.equal(usableSpellTarget(caster,action(id),id,frame,worker),false)
  }
})

test('source auras use the learned level, impact circles require an actual visible target',()=>{
  assert.equal(passive('scx_marshal_e',3).circle.radius,450)
  assert.equal(passive('scx_ram_e',2).reach,80)
  assert.equal(passive('scx_bastion_e',2).circle,undefined)
  const attack={order:'attack',target:enemy.id}
  assert.equal(passive('scx_bastion_e',2,attack).circle,undefined)
  const splash=passive('scx_bastion_e',2,attack,[enemy])
  assert.equal(splash.circle.center,enemy)
  assert.equal(splash.circle.radius,48)
  const shell=passive('Afsh',1,attack,[enemy])
  assert.deepEqual(shell.rings.map(x=>x.radius),[37.5,84.375])
  assert.equal(shell.circle.radius,103.125)
  assert.equal(unitPassives('wc3_hmtm',new Set()),undefined)
  assert.deepEqual(unitPassives('wc3_hmtm',new Set(['Rhfs'])).map(p=>p.id),['Afsh'])
  assert.equal(passive('Aoar').circle.radius,185)
  assert.equal(passive('Apig').circle.radius,82.5)
  assert.equal(passive('Apxf').circle.radius,225)
  assert.equal(passive('Atdg').rings[0].radius,46.875)
  const detail=castDetails(),flight=preview('scx_marshal_r')
  detail.draw(flight,null)
  const all=detail.mesh.geometry.drawRange.count
  detail.draw(flight,null,true)
  assert.equal(all-detail.mesh.geometry.drawRange.count,26*6)
  detail.dispose()
})

function arena() {
  const seats=['wc_human','terran'].map((race,team)=>({
    team,side:team,slotIndex:1,race,rules:'warcraft',kind:'human',name:race,aiProfile:'none',
  }))
  const w=new World('training','sc2','sc2','wc_human','terran','04A',seats)
  const add=(kind,d=0,team=0)=>w.add(kind,team,{x:400+d,y:360})
  const step=n=>{for (let i=0;i<n;i++) {w.tick++;w.heroes.step()}}
  return {w,add,step}
}

test('Phoenix Fire picks one air or ground unit, ignores buildings and waits for flight',()=>{
  const {w,add,step}=arena()
  const source=add('wc3_hphx'),building=add('sc2_supply_depot',55,1)
  const first=add('sc2_marine',135,1),second=add('sc2_marine',160,1)
  step(HZ/2)
  const events=w.events.filter(f=>f.spellId==='Apxf' && f.spellArt==='pulse')
  assert.equal(events.length,1)
  assert.equal(events[0].shooterId,source.id)
  assert.equal(events[0].targetId,first.id)
  assert.equal(events[0].seconds,.4)
  assert.equal(first.damage,0)
  step(8)
  assert.ok(first.damage>0)
  assert.equal(building.damage,0)
  assert.equal(second.damage,0)
})

test('auto-healing reaches the same near edge as manual targeting',()=>{
  const {add,step}=arena()
  const source=add('wc3_hmpr')
  const ally=add('wc3_hfoo',talent('Ahea').range+D.wc3_hfoo.r-.1)
  source.energy=100
  ally.hp-=60
  const before=ally.hp
  step(2*HZ)
  assert.ok(ally.hp>before)
})

test('neutral Command and Trueshot use their own melee/ranged flags, one shared ceiling and no hidden orders',()=>{
  const {w,add,step}=arena()
  const command=add('wc3_ngnv',0,CAMP_TEAM)
  const archer=add('wc3_earc',210,CAMP_TEAM)
  const footman=add('wc3_hfoo',75,CAMP_TEAM)
  const other=add('wc3_hfoo',338,CAMP_TEAM)
  const hostile=add('wc3_hfoo',100,1)
  const trueshot=add('wc3_nftk',-10,CAMP_TEAM)
  step(HZ)
  assert.equal(w.heroes.attackBonus(archer),D[archer.kind].damage*.1)
  assert.equal(w.heroes.attackBonus(footman),D[footman.kind].damage*.1)
  assert.equal(w.heroes.attackBonus(other),0)
  assert.equal(w.heroes.attackBonus(hostile),0)
  assert.deepEqual(w.heroes.snapshot(command,0).auraIds,['ACac'])
  assert.deepEqual(w.heroes.snapshot(trueshot,0).auraIds,['ACat'])
  assert.deepEqual(w.heroes.snapshot(archer,0).actions,[])
  assert.equal(w.heroes.snapshot(archer,0).auraRecipient,true)
  command.x+=800
  step(HZ)
  assert.equal(w.heroes.attackBonus(archer),D[archer.kind].damage*.1)
  assert.equal(w.heroes.attackBonus(footman),0)
  for (const kind of ['wc3_ngnv','wc3_nftk']) {
    const [skill]=unitPassives(kind,new Set())
    assert.equal(passive(skill.id).circle.radius,337.5)
  }
})
