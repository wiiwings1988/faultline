import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {World} from '../src/domain/world.ts'
import {HZ} from '../src/domain/shared.ts'
import {unitAbilities,talent} from '../src/domain/crosscraft/abilities.ts'
import {castPreview,castSkillId,campaignSkillRace} from '../src/presentation/models/wc3/cast-preview.ts'
import {spellStyle,palette} from '../src/presentation/stage/wc3-effects/plans.mjs'
import {queueCampaignSpell} from '../src/presentation/stage/wc3-effects/sc-spells.mjs'
import {unitTrail,unitContact} from '../src/presentation/stage/wc3-effects/unit-release.mjs'

function warcraft(){
  const seats=['wc_human','terran'].map((race,team)=>({
    team,side:team,slotIndex:1,race,rules:'warcraft',kind:'human',name:race,aiProfile:'none',
  }))
  return new World('training','sc2','sc2','wc_human','terran','04A',seats)
}

test('identical fallback styles keep separate ability identities and impact coordinates',()=>{
  const w=warcraft()
  const a=w.add('sc2_high_templar',0,{x:420,y:385})
  const b=w.add('sc2_marine',1,{x:510,y:402})
  w.emitAbility('feedback','shot',a,b,'impact','psi_storm')
  const hit=w.events.at(-1)
  assert.equal(hit.scAbility,'feedback')
  assert.equal(hit.targetId,b.id)
  assert.equal(hit.shooterId,a.id)
  w.emitAbilityImpact('psi_storm',{x:520,y:388,team:0,r:56},'psi_storm')
  const zone=w.events.at(-1)
  assert.equal(zone.scAbility,'psi_storm')
  assert.equal(zone.scPhase,'impact')
  assert.equal(zone.shooterId,undefined)
  assert.deepEqual([zone.x,zone.y,zone.tx,zone.ty,zone.radius],[520,388,520,388,56])
  w.emitAbility('morph_lurker','ready',b,undefined,'impact','zerg_morph_finish',undefined,'impact')
  assert.equal(w.events.at(-1).readyUnitId,b.id)
})

test('neutral talent and service have different reach and target semantics',()=>{
  const caster={team:0,id:1,kind:'wc3_ngz3',hp:100,x:320,y:320}
  const frame={viewerTeam:0,entities:[caster],map:'training',rules:'warcraft'}
  const at={x:470,y:320}
  assert.ok(unitAbilities(caster.kind).includes('ANbl'))
  const blink=castPreview(caster,{...talent('ANbl'),id:'hero:cast:ANbl'},frame,at)
  assert.equal(blink.reach,393.75)
  assert.equal(blink.rings[0].radius,56.25)
  assert.equal(blink.circle,undefined)
  const id='hero:reveal:247:Andt'
  assert.equal(castSkillId(id),'Andt')
  const lab=castPreview(caster,{id,aim:'point',targeting:'point',radius:337.5},frame,at)
  assert.equal(lab.reach,0)
  assert.equal(lab.circle.radius,337.5)
  assert.equal(lab.approach,false)
  assert.equal(unitTrail.ACen,unitTrail.Aens)
  assert.notEqual(unitTrail.Aweb,unitTrail.Aens)
  assert.notEqual(unitContact.Arpm,unitContact.Arpl)
})

test('SCX hand grenade and storm use the cast clock and the actual impact, even on a borrowed caster',()=>{
  const events=[]
  const layer={
    b:{floor(p,y){return p.setY(y)}},actors:new Map(),active:[],
    push(s){this.active.push(s)},
    campaignArt(id,from,to,born,options){events.push({id,from,to,born,...options});return true},
    impactPoint(){return new T.Vector3(490,20,322)},
  }
  const emit=(id,phase,offset=0)=>{
    const plan=spellStyle(id),t=talent(id)
    queueCampaignSpell(layer,{spellId:id,sourceKind:'wc3_hfoo',phase,x:300,y:300,tx:490,ty:322,
      seconds:t.seconds,radius:t.radius,tick:HZ+offset,shooterId:5},1,plan,palette[plan.tone])
  }
  emit('scx_bastion_q','cast')
  assert.equal(events[0].id,'kd8_charge')
  assert.equal(events[0].phase,'depart')
  assert.equal(events[0].travelSeconds,.45)
  assert.equal(events[0].radius,72)
  emit('scx_bastion_q','hit',9)
  assert.equal(events[1].phase,'impact')
  assert.equal(events[1].born,1.45)
  emit('scx_oracle_q','cast')
  emit('scx_oracle_q','hit',10)
  assert.equal(events[2].id,'psi_storm')
  assert.equal(events[2].radius,78)
  assert.equal(events[2].seconds,3)
  assert.equal(events[3].phase,'impact')
  assert.equal(campaignSkillRace('scx_weaver_dw'),'protoss')
  assert.equal(campaignSkillRace('scx_bastion_oq'),'terran')
})
