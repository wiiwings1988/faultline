import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {HZ} from '../src/domain/shared.ts'
import {campaignSpell,SC_HERO_ABILITIES} from '../src/domain/crosscraft/sc-hero-skills.ts'
import {palette,spellStyle} from '../src/presentation/stage/wc3-effects/plans.mjs'
import {queueCampaignSpell} from '../src/presentation/stage/wc3-effects/sc-spells.mjs'

function scene(native=false) {
  const calls=[]
  const source={base:{position:new Vector3(300,3,400)},body:{
    muzzleWorld:()=>({x:309,y:40,z:410}),castWorld:()=>new Vector3(305,25,403),
  }}
  const victim={base:{position:new Vector3(510,3,414)},body:{impactWorld:()=>new Vector3(513,66,419)}}
  const host={base:{position:new Vector3(408,3,414)},body:{impactWorld:()=>new Vector3(410,80,420)}}
  const layer={
    map:'training',active:[],calls,actors:new Map([[1,source],[2,victim],[3,host]]),
    b:{height:()=>3,floor:(p,y=1)=>p.setY(3+y)},
    push(s){this.active.push(s)},
    actorPoint(id,h){const p=this.actors.get(id)?.base.position;return p&&p.clone().add(new Vector3(0,h,0))},
    impactPoint(id){return this.actors.get(id)?.body.impactWorld?.()},
  }
  if(native)layer.campaignArt=(model,from,to,born,o)=>{calls.push({model,from,to,born,...o});return true}
  layer.send=(id,override={})=>{
    const t=campaignSpell(id),plan=spellStyle(id)
    const f={spellId:id,tick:HZ,phase:'cast',shooterId:1,sourceKind:'scx_hero_weaver',targetId:2,
      x:320,y:419,tx:515,ty:414,radius:t.radius,seconds:t.seconds,...override}
    queueCampaignSpell(layer,f,f.tick/HZ,plan,palette[plan.tone])
  }
  return layer
}

test('each of the 48 base slots and three replacement IDs has a dedicated SCX routing plan',()=>{
  const ids=Object.keys(SC_HERO_ABILITIES)
  assert.equal(ids.length,51)
  for(const id of ids){
    const plan=spellStyle(id)
    assert.equal(plan.sc,true,id)
    assert.ok(palette[plan.tone],id)
  }
})

test('Nova samples the gun once, retires stale and matching rifle shots, and keeps independent shots',()=>{
  const fx=scene(true)
  const tracer={id:'shade-rifle',source:1,target:2,born:1,life:.18}
  const other={...tracer,target:3},earlier={...tracer,born:.95}
  fx.active.push(tracer,other,earlier,{...tracer,born:.6})
  fx.send('scx_shade_q')
  assert.deepEqual(fx.active,[other,earlier])
  assert.equal(fx.calls.length,1)
  assert.equal(fx.calls[0].fixedImpact,true)
  assert.deepEqual(fx.calls[0].from.toArray(),[329,40,429])
  assert.deepEqual(fx.calls[0].to.toArray(),[518,66,419])
  assert.equal(fx.scxSnipes.get(1).target,2)
})

test('scatter, lead and symbiote secondary fire comes from the first actor including its flying height',()=>{
  for(const id of ['scx_weaver_dw','scx_bastion_e','scx_mind_q']){
    const fx=scene()
    const hit={phase:'hit',spellArt:'pulse',fromId:3,x:408,y:414,seconds:.3}
    fx.send(id,hit)
    const ray=fx.active[0]
    assert.deepEqual(ray.start.toArray(),[410,80,420])
    assert.deepEqual(ray.impact.toArray(),[518,66,419])
    assert.equal(ray.hand,false)
    fx.send(id,{...hit,fromId:undefined})
    assert.equal(fx.active[1].contactOnly,true)
    fx.send(id,{...hit,targetId:undefined})
    assert.equal(fx.active.length,2)
  }
  const legacy=scene()
  legacy.send('scx_bastion_e',{phase:'hit'})
  assert.equal(legacy.active[0].plan.shape,'lead')
})

test('the grenade warning has one projectile and the creep birth starts at seed arrival',()=>{
  const fx=scene(true)
  fx.send('scx_bastion_q',{targetId:undefined})
  assert.equal(fx.calls[0].phase,'depart')
  assert.equal(fx.calls[0].travelSeconds,.45)
  assert.deepEqual(fx.calls[0].from.toArray(),[329,40,429])
  assert.equal(fx.active[0].nativeFlight,true)
  fx.send('scx_matron_e',{targetId:undefined})
  assert.equal(fx.calls[1].type,'shot')
  assert.equal(fx.calls[2].delay,.36)
  assert.deepEqual(fx.calls[1].from.toArray(),[325,25,422])
  assert.equal(fx.active.length,1)
})

test('tunnel gathering and arrival stay separate, and interruption clears both without an arrival',()=>{
  const fx=scene()
  fx.send('scx_matron_r',{x:515,y:414})
  assert.equal(fx.active.length,2)
  assert.equal(fx.active[0].entrance,true)
  assert.equal(fx.active[0].p.x,300)
  assert.equal(fx.active[1].p.x,515)
  fx.send('scx_matron_r',{phase:'end',interrupted:true,tick:HZ+2})
  assert.deepEqual(fx.active.map(s=>s.plan.shape),['interrupt'])
})

test('summon placement and confirmed victim cues never duplicate a cast or a persistent status',()=>{
  const fx=scene()
  fx.send('scx_cinder_q',{phase:'hit',spellArt:'spawn',seconds:.56})
  fx.send('scx_cinder_q',{targetId:undefined})
  assert.deepEqual(fx.active.map(s=>s.cue),['spawn'])
  fx.send('scx_weaver_w',{targetId:undefined})
  fx.send('scx_cinder_r',{targetId:undefined})
  assert.equal(fx.active.length,1)
  fx.send('scx_vow_q',{phase:'hit',spellArt:'recipient',seconds:.28})
  assert.equal(fx.active[1].contactOnly,true)
  fx.send('scx_marshal_r',{targetId:undefined,x:400,y:400,tx:500,ty:400})
  assert.equal(fx.active[2].life,2)
  assert.deepEqual(fx.active[2].route,{start:{x:260,y:400},to:{x:740,y:400}})
})
