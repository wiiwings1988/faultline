import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3,Quaternion} from 'three'
import {projectileLayer} from '../src/presentation/stage/wc3-effects/projectile-layers.mjs'
import {projectile} from '../src/presentation/stage/wc3-effects/flight.mjs'
import {warcraftShotCue,landingCues} from '../src/presentation/models/wc3/weapon-cues.ts'

test('ordinary arrow uses one colour page from fletching to tip, with no white cross or travelling disc',()=>{
  const poses=[]
  const origin=new Vector3(11,28,55),rotation=new Quaternion()
  const actor={motion:{read(){}},age:.2,life:Infinity,scale:1,seed:1}
  const layer={style:'shaft',diameter:22,batch:{
    tail(l,frame,from,to,width,color,alpha){poses.push([from.toArray(),to.toArray(),width,color.getHex(),alpha])},
    sprite(){assert.fail('unexpected sprite in the ordinary arrow body')},
  }}
  projectileLayer({...layer,role:'body'},actor,origin,rotation)
  assert.deepEqual(poses,[[[11,28,33],[11,28,55],11,0xffffff,1]])
  projectileLayer({...layer,role:'body'},{...actor,life:.2},origin,rotation)
  assert.equal(poses.length,1)
})

test('enchanted auto attacks and manual casts share the impact clock and bypass the base weapon',()=>{
  const keys={ANba:'blackarrowmissile',ANfa:'nagacoldarrowmissile',Afak:'annihilationmissile',ANia:'lordofflamemissile'}
  for(const [id,asset] of Object.entries(keys)){
    const key='flight-'+asset
    const records=[]
    const art={enabled:true,particles:{render(k,point,dir,t,life){
      records.push([k,point.x,t,life])
      return true
    }},landing(){return true}}
    for(const cue of [{id},{attackSpellId:id}]){
      const s={...cue,projectileKey:key,start:new Vector3(),arch:0,travel:.4,plan:{shape:'arrow'}}
      const to=new Vector3(100,0,0)
      projectile(null,null,s,to,.1,art)
      projectile(null,null,s,to,.4,art)
      s.missed=true
      projectile(null,null,s,to,.45,art)
    }
    assert.deepEqual(records,[[key,25,.1,Infinity],[key,100,.4,.4],[key,25,.1,Infinity],[key,100,.4,.4]])
  }
})

test('weapon replacement owns both audio cues, even with an item orb on the unit',()=>{
  const routes={spells:{ANfa:{cast:'frostArrowLaunch',hit:'frostArrowHit'}},weapons:{'Nngs:1':{launch:'bowArrow'}}}
  const shot={type:'shot',sourceKind:'wc3_Nngs',weaponSlot:1,attackSpellId:'ANfa',orb:'frost'}
  assert.equal(warcraftShotCue(shot,undefined,routes),'frostArrowLaunch')
  const hit={type:'hit',subject:{id:9},wcContact:{weapon:'Nngs:1',attackSpellId:'ANfa',orb:'frost'},hitDamage:11}
  assert.equal(landingCues([hit],routes).get(9),'frostArrowHit')
})
