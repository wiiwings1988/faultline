import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {projectile} from '../src/presentation/stage/wc3-effects/flight.mjs'
import {searingLayer} from '../src/presentation/stage/wc3-effects/searing-arrow.mjs'
import {landingCues,warcraftShotCue} from '../src/presentation/models/wc3/weapon-cues.ts'

test('a committed manual or automatic fire arrow has one trajectory and one impact clock',()=>{
  for(const source of [{id:'AHfa'},{attackSpellId:'AHfa',weaponRaw:'Emoo'}]){
    const samples=[]
    const art={enabled:true,particles:{render(key,p,dir,t,life){
      samples.push([key,p.x,p.y,p.z,t,life])
      return true
    }}}
    const start=new Vector3(0,50,10),end=new Vector3(200,25,80)
    const s={...source,start,travel:.4,seed:7,plan:{shape:source.id?'bolt':'arrow'}}
    // No brush or weapon mesh is needed on the loaded path.
    projectile(null,null,s,end,.2,art)
    projectile(null,null,s,end,.4,art)
    assert.deepEqual(samples,[
      ['searingarrowmissile',100,37.5,45,.2,Infinity],
      ['searingarrowmissile',200,25,80,.4,.4],
    ])
    s.missed=true
    projectile(null,null,s,end,.41,art)
    assert.equal(samples.length,2)
  }
})

test('fire stops spawning at impact and the ring is local to the hit',()=>{
  const p=new Vector3(),sprites=[]
  const batch={sprite(layer,frame,at){sprites.push(at.x)}}
  const actor={seed:4,life:.4,scale:1,age:.2,motion:{read(t){p.x=Math.min(t,.4)*500}}}
  const layer={style:'arrowHit',diameter:33,gain:.8,batch}
  searingLayer(layer,actor,p)
  assert.deepEqual(sprites,[])
  actor.age=.45
  searingLayer(layer,actor,p)
  assert.deepEqual(sprites,[200])
  actor.age=.65
  searingLayer({...layer,style:'arrowFire',rows:8,cols:8},actor,p)
  searingLayer(layer,actor,p)
  assert.deepEqual(sprites,[200])
})

test('a fire orb alone cannot select the priestess skill sound',()=>{
  const routes={spells:{AHfa:{cast:'searingArrow',hit:'searingArrowHit'}},weapons:{'Emoo:1':{launch:'bowArrow'}}}
  const f={type:'shot',sourceKind:'wc3_Emoo',weaponSlot:1,orb:'fire'}
  assert.equal(warcraftShotCue(f,undefined,routes),'bowArrow')
  assert.equal(warcraftShotCue({...f,attackSpellId:'AHfa'},undefined,routes),'searingArrow')
  const hit={type:'hit',subject:{id:13},hitDamage:10,wcContact:{spell:'AHfa'}}
  assert.equal(landingCues([hit],routes).get(13),'searingArrowHit')
  assert.equal(landingCues([{...hit,hitDamage:0}],routes).size,0)
})
